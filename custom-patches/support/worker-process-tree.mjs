import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { win32 } from 'node:path';
import { fileURLToPath } from 'node:url';

const JOB_SCRIPT = fileURLToPath(new URL('./worker-job.ps1', import.meta.url));
const GROUP_SCRIPT = fileURLToPath(new URL('./worker-group.mjs', import.meta.url));
const GROUP_STOP_TIMEOUT_MS = 4000;
const GROUP_RELEASE_WAIT_MS = 1500;
const JOB_START_TIMEOUT_MS = 15_000;
const JOB_STOP_TIMEOUT_MS = 5000;
const newCleanupError = cause => Object.assign(new Error('Could not confirm worker process tree cleanup', { cause }), { code: 'worker-tree-cleanup-failed' });

export function destroyWorkerStdio(child) {
  child.stdin?.destroy();
  child.stdout?.destroy();
  child.stderr?.destroy();
}

function powershellPath() {
  const root = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
  return win32.join(win32.isAbsolute(root) ? root : 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

const jobArgs = mode => ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', JOB_SCRIPT, '-Mode', mode];

function quoteWindowsArg(value) {
  const arg = String(value);
  if (arg && !/[\s"]/.test(arg)) return arg;
  return `"${arg.replace(/(\\*)"/g, '$1$1\\"').replace(/\\+$/, '$&$&')}"`;
}

function openWindowsJob() {
  const name = `Local\\agy-worker-${randomUUID()}`;
  const holder = spawn(powershellPath(), jobArgs('hold'), {
    env: { ...process.env, _AGY_WORKER_JOB: name, _AGY_WORKER_LAUNCH: '' }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']
  });
  holder.stdin.on('error', () => {});
  holder.stdout.setEncoding('utf8');
  holder.stderr.setEncoding('utf8');
  let diagnostics = '', output = '', stop;
  holder.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-1024); });
  const exited = new Promise(resolve => {
    holder.once('error', err => resolve({ err }));
    holder.once('close', code => resolve({ code }));
  });
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      try { holder.kill('SIGKILL'); } catch {}
      reject(new Error('Windows worker job startup timed out'));
    }, JOB_START_TIMEOUT_MS);
    const listen = chunk => {
      output += chunk;
      if (!/(?:^|\n)ready\r?\n/.test(output)) return;
      holder.stdout.off('data', listen);
      clearTimeout(timer);
      resolve();
    };
    holder.stdout.on('data', listen);
    void exited.then(({ err }) => { clearTimeout(timer); reject(err || new Error(diagnostics || 'Windows worker job failed to start')); });
  });
  return {
    ready,
    pid: holder.pid,
    spawn(executable, args, options) {
      if (holder.exitCode !== null) throw newCleanupError(new Error('Windows worker job is not active'));
      return spawn(powershellPath(), jobArgs('launch'), { ...options, detached: false,
        env: { ...(options.env || process.env), _AGY_WORKER_JOB: name,
          _AGY_WORKER_LAUNCH: JSON.stringify({ executable, arguments: args.map(quoteWindowsArg).join(' ') }) } });
    },
    close() {
      return stop ??= (async () => {
        holder.stdin.end();
        let timer;
        try {
          const result = await Promise.race([exited, new Promise(resolve => {
            timer = setTimeout(() => resolve({ timeout: true }), JOB_STOP_TIMEOUT_MS);
          })]);
          if (result.code === 0) return;
          if (result.timeout) { try { holder.kill('SIGKILL'); } catch {} }
          throw newCleanupError(result.err || new Error(diagnostics || 'Windows worker job was not cleanly drained'));
        } finally { clearTimeout(timer); }
      })();
    }
  };
}

function launchPosixGroup(command, args, options, spawnSupervisor, onCleaned) {
  const supervisor = spawnSupervisor(process.execPath, [GROUP_SCRIPT, 'run', command, ...args], {
    ...options, detached: true, stdio: [...options.stdio, 'pipe']
  });
  const control = supervisor.stdio?.[3];
  const child = Object.assign(new EventEmitter(), { stdin: supervisor.stdin, stdout: supervisor.stdout, stderr: supervisor.stderr,
    exitCode: null, signalCode: null });
  const outputs = [child.stdout, child.stderr].filter(Boolean);
  let exited = false;
  let outputClosed = false;
  let stopRequested = false;
  let stopConfirmed = false;
  let releaseRequested = false;
  let releaseConfirmed = false;
  let releaseTimer;
  let cleanupError;
  let stop;
  let lines = '';
  const closeWhenDrained = () => {
    if (!exited || outputClosed || releaseTimer || outputs.some(stream => !stream.closed)) return;
    // 管道关闭后询问组长，只有确认组内没有工作进程才释放。
    if (!stopRequested && !releaseRequested && !cleanupError && control?.writable) {
      releaseRequested = true;
      releaseTimer = setTimeout(finishReleaseCheck, GROUP_RELEASE_WAIT_MS);
      control.write('release-if-empty\n');
      return;
    }
    outputClosed = true;
    child.emit('close', child.exitCode, child.signalCode);
  };
  function finishReleaseCheck() {
    clearTimeout(releaseTimer);
    releaseTimer = undefined;
    closeWhenDrained();
  }
  const reportExit = (code, signal) => {
    if (exited) return;
    exited = true;
    child.exitCode = code;
    child.signalCode = signal;
    child.emit('exit', code, signal);
    closeWhenDrained();
  };
  const reportError = err => {
    if (exited) return;
    exited = true;
    child.emit('error', err);
    closeWhenDrained();
  };
  function failCleanup(cause) {
    if (!cleanupError) {
      cleanupError = newCleanupError(cause);
      control?.destroy();
      destroyWorkerStdio(child);
      if (!exited) reportError(cleanupError);
      else if (!stopRequested && !outputClosed && child.listenerCount('error')) child.emit('error', cleanupError);
      finishReleaseCheck();
    }
    return cleanupError;
  }
  for (const stream of outputs) stream.once('close', closeWhenDrained);
  const controlDrained = control ? new Promise(resolve => {
    control.once('end', resolve);
    control.once('close', resolve);
  }) : Promise.resolve();
  const supervisorExited = new Promise(resolve => {
    supervisor.once('error', err => resolve(failCleanup(err)));
    supervisor.once('exit', async (code, signal) => {
      const killed = stopRequested && signal === 'SIGKILL';
      const released = releaseRequested && code === 0;
      // 组长可能单独被杀，只有组内已无存活成员的确认才算完成。
      if (killed || released) await controlDrained;
      if (!cleanupError && ((killed && stopConfirmed) || (released && releaseConfirmed))) {
        onCleaned(terminate);
        reportExit(null, signal);
        finishReleaseCheck();
        resolve(null);
      } else {
        resolve(failCleanup(new Error('Worker group supervisor did not confirm cleanup')));
      }
    });
  });
  control?.setEncoding('utf8');
  control?.on('error', () => {});
  control?.on('data', chunk => {
    lines += chunk;
    const packets = lines.split('\n');
    lines = packets.pop();
    for (const packet of packets) {
      let message;
      try { message = JSON.parse(packet); } catch { continue; }
      if (message.type === 'stopped' && stopRequested) stopConfirmed = true;
      if (message.type === 'retained' && releaseRequested) finishReleaseCheck();
      if (message.type === 'released' && releaseRequested) {
        releaseConfirmed = true;
        if (!control.writableEnded) control.end();
      }
      if (message.type === 'exit') reportExit(message.code, message.signal);
      if (message.type === 'error') reportError(Object.assign(new Error(message.message), { code: message.code }));
    }
  });
  function terminate() {
    return stop ??= (async () => {
      stopRequested = true;
      // 只通过专用管道通知组长。断管或超时也不能用旧 PID 对进程组发信号。
      control?.end();
      let timer;
      try {
        const error = await Promise.race([supervisorExited, new Promise(resolve => {
          timer = setTimeout(() => {
            supervisor.unref?.();
            resolve(failCleanup(new Error('Worker group supervisor did not confirm cleanup before the deadline')));
          }, GROUP_STOP_TIMEOUT_MS);
        })]);
        if (error) throw error;
      } finally { clearTimeout(timer); }
    })();
  }
  return { child, terminate };
}

function injectedTreeTerminator(child, platform) {
  let pending;
  return () => pending ??= Promise.resolve().then(async () => {
    if (child.exitCode != null || child.signalCode != null) return;
    const pid = child.pid;
    if (platform !== 'win32' || !Number.isInteger(pid) || pid <= 0) {
      try { child.kill('SIGTERM'); } catch {}
      return;
    }
    // 注入的测试适配器未加入原生 Job，仅对仍在运行的子进程尝试树清理。
    const killed = await new Promise(resolve => {
      let killer;
      try { killer = spawn(win32.join(win32.dirname(powershellPath()), '..', '..', 'taskkill.exe'),
        ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); }
      catch { resolve(false); return; }
      killer.once('error', () => resolve(false));
      killer.once('close', code => resolve(code === 0));
    });
    if (!killed) { try { child.kill('SIGKILL'); } catch {} throw newCleanupError(); }
  });
}

export function createWorkerProcessScope({ platform = process.platform, spawnFn = spawn, openJob = openWindowsJob,
  spawnSupervisor = spawn } = {}) {
  const resources = new Set();
  let closing;
  let windowsJob;
  let ready;
  let stopping;
  function prepare() {
    if (platform !== 'win32' || spawnFn !== spawn || (process.platform !== 'win32' && openJob === openWindowsJob)) return null;
    if (closing) throw newCleanupError(new Error('Worker process scope is closed'));
    if (stopping) return stopping.then(() => prepare());
    // 连续工具调用复用同一个 Job；只有超时清理了整个 Job 才创建新的 holder。
    if (ready) return ready;
    const job = windowsJob = openJob();
    resources.add(job.close);
    ready = job.ready.then(() => job, async err => {
      try { await job.close(); } catch {}
      finally {
        resources.delete(job.close);
        windowsJob = undefined;
        ready = undefined;
      }
      throw err;
    });
    return ready;
  }
  function start(command, args, options, job) {
    if (closing) throw newCleanupError(new Error('Worker process scope is closed'));
    if (job) {
      if (windowsJob !== job || stopping) throw newCleanupError(new Error('Windows worker job is not active'));
      const child = job.spawn(command, args, options);
      const terminate = () => {
        if (windowsJob !== job) return job.close();
        return stopping ??= job.close().then(() => {
          resources.delete(job.close);
          windowsJob = undefined;
          ready = undefined;
          stopping = undefined;
        });
      };
      return { child, terminate };
    }
    if (platform !== 'win32' && spawnFn === spawn) {
      const tracked = launchPosixGroup(command, args, options, spawnSupervisor, terminate => resources.delete(terminate));
      resources.add(tracked.terminate);
      return tracked;
    }
    const child = spawnFn(command, args, options);
    return { child, terminate: injectedTreeTerminator(child, platform) };
  }
  function close() {
    return closing ??= (async () => {
      const results = await Promise.allSettled([...resources].map(terminate => terminate()));
      resources.clear();
      const failure = results.find(result => result.status === 'rejected');
      if (failure) throw failure.reason;
    })();
  }
  return { prepare, start, close };
}

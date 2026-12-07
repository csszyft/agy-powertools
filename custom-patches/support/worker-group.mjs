import { execFile, spawn } from 'node:child_process';
import { closeSync, writeSync } from 'node:fs';
import { Socket } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

const [mode, command, ...args] = process.argv.slice(2);
const self = String(process.pid);
const packet = type => `${JSON.stringify({ type })}\n`;

function groupIsEmpty(group, fromLeader) {
  return new Promise(resolve => {
    const probe = execFile('/bin/ps', ['-A', '-o', 'pid=', '-o', 'pgid=', '-o', 'stat='], {
      env: { LC_ALL: 'C' }, timeout: 1000, killSignal: 'SIGKILL'
    }, (err, stdout) => {
      const rows = err ? [] : stdout.trim().split('\n').map(line => /^\s*(\d+)\s+(\d+)\s+(\S+)\s*$/.exec(line));
      resolve(rows.some(row => row?.[1] === self && (row[2] === group) === fromLeader)
        && rows.every(row => row && (row[2] !== group || row[3].startsWith('Z')
          || (fromLeader && (row[1] === self || Number(row[1]) === probe.pid)))));
    });
  });
}

if (mode === 'verify-stop') {
  // 组长会随进程组被杀。组外的核验进程只读进程表，确认没有存活成员后才回执。
  if (!/^[1-9]\d*$/.test(command)) process.exit(1);
  const deadline = performance.now() + 1500;
  setTimeout(() => process.exit(1), 2500).unref();
  do {
    if (await groupIsEmpty(command, false)) {
      try { writeSync(3, packet('stopped')); } catch { process.exit(1); }
      process.exit(0);
    }
    await delay(25);
  } while (performance.now() < deadline);
  process.exit(1);
}

const owner = new Socket({ fd: 3, allowHalfOpen: true });
const report = payload => owner.write(`${JSON.stringify(payload)}\n`);
let stopping = false;
let targetExited = false;

async function releaseIfEmpty() {
  if (stopping || !targetExited) return;
  // 管道 EOF 不代表没有后代。由仍持有组号的组长核对成员，无法确认时保留进程组。
  const empty = await groupIsEmpty(self, true);
  if (stopping) return;
  if (!empty) {
    report({ type: 'retained' });
    return;
  }
  stopping = true;
  owner.end(packet('released'), () => owner.destroy());
}

const stopGroup = () => {
  if (stopping) return;
  stopping = true;
  // 由仍存活的组长发信号。即使子进程已经退出，也不会使用历史 PGID。
  if (!owner.destroyed) report({ type: 'stopping' });
  try { process.kill(-process.pid, 'SIGTERM'); } catch {}
  setTimeout(() => {
    if (!owner.destroyed) {
      try {
        const verifier = spawn(process.execPath, [process.argv[1], 'verify-stop', self], {
          detached: true, stdio: ['ignore', 'ignore', 'ignore', 3], env: {}
        });
        verifier.on('error', () => {});
      } catch {}
    }
    process.kill(-process.pid, 'SIGKILL');
  }, 250);
};
process.on('SIGTERM', () => {});
owner.once('end', stopGroup);
owner.once('error', stopGroup);
owner.once('close', stopGroup);
owner.setEncoding('utf8');
let request = '';
owner.on('data', chunk => {
  request = (request + chunk).slice(0, 32);
  if (request === 'release-if-empty\n') {
    request = '';
    releaseIfEmpty();
  }
});

const reportTerminal = payload => {
  targetExited = true;
  report(payload);
};
try {
  const child = spawn(command, args, { stdio: ['inherit', 'inherit', 'inherit'], shell: false });
  child.once('error', err => reportTerminal({ type: 'error', code: err.code, message: err.message }));
  child.once('exit', (code, signal) => reportTerminal({ type: 'exit', code, signal }));
} catch (err) {
  reportTerminal({ type: 'error', code: err.code, message: err.message });
} finally {
  // 让上层只看到命令及其后代的管道，组长不额外持有命令的标准流。
  for (const fd of [0, 1, 2]) { try { closeSync(fd); } catch {} }
}

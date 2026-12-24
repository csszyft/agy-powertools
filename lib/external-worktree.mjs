import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  chmodSync,
  closeSync,
  copyFileSync,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  readSync,
  realpathSync,
  rmSync,
  rmdirSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { atomicWriteJson } from './atomic-fs.mjs';

export const SAFE_SESSION_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{3,127}$/;
export const WORKTREE_BRANCH_PREFIX = 'agy-worker/';
export const DEFAULT_GIT_CMD_TIMEOUT_MS = 15_000;
export const DEFAULT_DIFF_MAX_CHARS = 60_000;
export const DEFAULT_MAX_BUFFER_BYTES = 20 * 1024 * 1024;
export const PATCH_MAX_BUFFER_BYTES = 40 * 1024 * 1024;

const MIN_GIT_CMD_TIMEOUT_MS = 1_000;
const MAX_GIT_CMD_TIMEOUT_MS = 120_000;
const MAX_DIFF_MAX_CHARS = 500_000;
const MIN_DIFF_MAX_CHARS = 512;
const UNTRACKED_SNIFF_BYTES = 4096;
const UNTRACKED_READ_BYTES = 256 * 1024;
const UNTRACKED_MAX_LINES = 300;
const WORKER_GIT_IDENTITY_ARGS = Object.freeze([
  '-c',
  'user.name=Agy Powertools Worker',
  '-c',
  'user.email=agy-worker@local',
  '-c',
  'commit.gpgsign=false'
]);
const OPERATION_MARKERS = Object.freeze([
  'MERGE_HEAD',
  'rebase-merge',
  'rebase-apply',
  'CHERRY_PICK_HEAD',
  'REVERT_HEAD'
]);
const WINDOWS_DEVICE_RE = /^(?:\\\\|\/\/)[.?](?:\\|\/)/;
const RETRYABLE_UNLINK_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);
const RETRYABLE_RMDIR_CODES = new Set(['EPERM', 'EACCES', 'EBUSY', 'ENOTEMPTY']);
const REPOSITORY_LOCK_STALE_MS = 10 * 60_000;
const REPOSITORY_LOCK_GRACE_MS = 2_000;
const REPOSITORY_LOCK_POLL_MS = 50;
const REPOSITORY_LOCK_UNLINK_RETRIES = 6;
const REPOSITORY_LOCK_UNLINK_RETRY_DELAY_MS = 30;
const REPOSITORY_LOCK_OPEN_RETRIES = 5;
const REPOSITORY_LOCK_OPEN_RETRY_DELAY_MS = 30;
const activeRepositoryLockTokens = new Set();
const SLEEP_BUFFER = new Int32Array(new SharedArrayBuffer(4));

function makeWorktreeError(code, message, extra = {}) {
  const err = new Error(message);
  err.code = code;
  Object.assign(err, extra);
  return err;
}

function sleepSyncMs(ms) {
  if (!(ms > 0)) return;
  try {
    Atomics.wait(SLEEP_BUFFER, 0, 0, ms);
  } catch {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
      // Atomics.wait is unavailable in some embeddings; spin briefly instead.
    }
  }
}

function retrySync(fn, codes, maxRetries = 6, retryDelayMs = 40) {
  for (let attempt = 0; ; attempt++) {
    try {
      return fn();
    } catch (err) {
      if (attempt >= maxRetries || !codes.has(err?.code)) throw err;
      sleepSyncMs(retryDelayMs);
    }
  }
}

function clampGitTimeoutMs(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return DEFAULT_GIT_CMD_TIMEOUT_MS;
  return Math.min(MAX_GIT_CMD_TIMEOUT_MS, Math.max(MIN_GIT_CMD_TIMEOUT_MS, Math.floor(num)));
}

function gitEnv(indexPath) {
  return { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C', ...(indexPath ? { GIT_INDEX_FILE: indexPath } : {}) };
}

function gitCommand(args) {
  return ['-c', 'core.quotepath=false', ...args];
}

function summarizeGitError(stderr, fallback = '') {
  const lines = String(stderr || '')
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);
  const preferred = lines.find(line => /^(?:error|fatal):/i.test(line)) || lines[0] || fallback || 'Git command failed';
  const cleaned = preferred.replace(/^(?:error|fatal):\s*/i, '').replace(/\s+/g, ' ').trim();
  return cleaned.length > 260 ? `${cleaned.slice(0, 257)}...` : cleaned;
}

function gitFailureCode(error) {
  if (error?.killed === true || error?.signal === 'SIGTERM' || error?.signal === 'SIGKILL' || error?.code === 'ETIMEDOUT') {
    return 'TIMEOUT';
  }
  if (error?.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return 'MAX_BUFFER';
  if (error?.code === 'ENOENT') return 'GIT_UNAVAILABLE';
  if (typeof error?.code === 'string') return error.code;
  return 'git-failed';
}

async function runGit(args, cwd, { timeoutMs } = {}) {
  const effectiveTimeoutMs = clampGitTimeoutMs(timeoutMs);
  return await new Promise((resolvePromise, rejectPromise) => {
    execFile('git', gitCommand(args), {
      cwd,
      shell: false,
      windowsHide: true,
      timeout: effectiveTimeoutMs,
      maxBuffer: DEFAULT_MAX_BUFFER_BYTES,
      encoding: 'utf8',
      env: gitEnv()
    }, (error, stdout = '', stderr = '') => {
      if (!error) {
        resolvePromise({ stdout: String(stdout), stderr: String(stderr) });
        return;
      }
      const code = gitFailureCode(error);
      rejectPromise(makeWorktreeError(
        code === 'TIMEOUT' ? 'TIMEOUT' : code,
        code === 'TIMEOUT'
          ? `git ${args[0] || ''} timed out after ${effectiveTimeoutMs}ms`
          : summarizeGitError(stderr, error.message),
        { stdout: String(stdout), stderr: String(stderr), command: args[0] || '' }
      ));
    });
  });
}

async function runGitBuffer(args, cwd, { timeoutMs } = {}) {
  const effectiveTimeoutMs = clampGitTimeoutMs(timeoutMs);
  return await new Promise((resolvePromise, rejectPromise) => {
    execFile('git', gitCommand(args), {
      cwd,
      shell: false,
      windowsHide: true,
      timeout: effectiveTimeoutMs,
      maxBuffer: PATCH_MAX_BUFFER_BYTES,
      encoding: 'buffer',
      env: gitEnv()
    }, (error, stdout, stderr) => {
      if (!error) {
        const out = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout ?? '');
        resolvePromise(out);
        return;
      }
      const text = Buffer.isBuffer(stderr) ? stderr.toString('utf8') : String(stderr || '');
      const code = gitFailureCode(error);
      rejectPromise(makeWorktreeError(
        code,
        code === 'TIMEOUT'
          ? `git ${args[0] || ''} timed out after ${effectiveTimeoutMs}ms`
          : summarizeGitError(text, error.message),
        { stderr: text, command: args[0] || '' }
      ));
    });
  });
}

function runGitWithStdin(args, cwd, stdinData, { timeoutMs, indexPath } = {}) {
  const effectiveTimeoutMs = clampGitTimeoutMs(timeoutMs);
  return new Promise((resolvePromise, rejectPromise) => {
    let child;
    try {
      child = spawn('git', gitCommand(args), {
        cwd,
        shell: false,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: gitEnv(indexPath)
      });
    } catch (err) {
      rejectPromise(makeWorktreeError(err?.code || 'git-failed', err?.message || String(err), { command: args[0] || '' }));
      return;
    }

    const outChunks = [];
    const errChunks = [];
    let outBytes = 0;
    let errBytes = 0;
    let settled = false;
    let killTimer;
    let terminationError;

    const settle = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      fn(value);
    };
    const terminate = error => {
      if (terminationError) return;
      terminationError = error;
      if (child.exitCode !== null || child.signalCode !== null) {
        settle(rejectPromise, error);
        return;
      }
      try { child.kill('SIGTERM'); } catch {}
      killTimer = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch {}
      }, 1500);
      if (typeof killTimer.unref === 'function') killTimer.unref();
    };

    const timer = setTimeout(() => {
      terminate(makeWorktreeError(
        'TIMEOUT',
        `git ${args[0] || ''} timed out after ${effectiveTimeoutMs}ms`,
        { command: args[0] || '' }
      ));
    }, effectiveTimeoutMs);

    const onOverflow = () => {
      terminate(makeWorktreeError(
        'MAX_BUFFER',
        `git ${args[0] || ''} exceeded the ${DEFAULT_MAX_BUFFER_BYTES}-byte output cap`,
        { command: args[0] || '' }
      ));
    };

    child.on('error', err => {
      if (!terminationError) {
        settle(rejectPromise, makeWorktreeError(err?.code || 'git-failed', err?.message || String(err), { command: args[0] || '' }));
      }
    });
    child.stdout?.on('data', chunk => {
      if (settled || terminationError) return;
      outBytes += chunk.length;
      if (outBytes + errBytes > DEFAULT_MAX_BUFFER_BYTES) {
        onOverflow();
        return;
      }
      outChunks.push(chunk);
    });
    child.stderr?.on('data', chunk => {
      if (settled || terminationError) return;
      errBytes += chunk.length;
      if (outBytes + errBytes > DEFAULT_MAX_BUFFER_BYTES) {
        onOverflow();
        return;
      }
      errChunks.push(chunk);
    });
    child.on('exit', () => {
      // Roll back only after Git has stopped writing. A filter may still hold its pipes open.
      if (terminationError) {
        child.stdout.destroy();
        child.stderr.destroy();
        settle(rejectPromise, terminationError);
      }
    });
    child.on('close', code => {
      settle(resolvePromise, {
        code: typeof code === 'number' ? code : 1,
        stdout: Buffer.concat(outChunks).toString('utf8'),
        stderr: Buffer.concat(errChunks).toString('utf8')
      });
    });

    // Git may exit before consuming stdin (e.g. docker-less `git apply --check`); swallow the EPIPE we cause.
    child.stdin.on('error', () => {});
    try {
      child.stdin.end(stdinData);
    } catch {}
  });
}

export function canonicalizePath(targetPath) {
  const absPath = path.resolve(String(targetPath ?? ''));
  let realPath = absPath;
  try {
    realPath = typeof realpathSync.native === 'function' ? realpathSync.native(absPath) : realpathSync(absPath);
  } catch {
    try {
      realPath = realpathSync(absPath);
    } catch {
      realPath = absPath;
    }
  }
  return path.normalize(realPath).normalize('NFC');
}

function hasUnsafePathPrefix(rawPath) {
  if (typeof rawPath !== 'string' || !rawPath) return true;
  if (rawPath.includes('\0')) return true;
  if (WINDOWS_DEVICE_RE.test(rawPath)) return true;
  // Windows UNC paths (\\server\share) and POSIX double-slash roots are never valid worktree roots.
  if (rawPath.startsWith('\\\\')) return true;
  if (rawPath.startsWith('//')) return true;
  return false;
}

export function isPathInsideRoot(rootDir, targetPath, { platform = process.platform, strict = false } = {}) {
  if (typeof rootDir !== 'string' || typeof targetPath !== 'string') return false;
  if (!rootDir || !targetPath) return false;
  if (hasUnsafePathPrefix(rootDir) || hasUnsafePathPrefix(targetPath)) return false;
  const pathMod = platform === 'win32' ? path.win32 : path.posix;
  const fold = value => (platform === 'win32' ? value.toLowerCase() : value);
  let normRoot;
  let normTarget;
  try {
    normRoot = fold(pathMod.resolve(rootDir).normalize('NFC'));
    normTarget = fold(pathMod.resolve(targetPath).normalize('NFC'));
  } catch {
    return false;
  }
  const rel = pathMod.relative(normRoot, normTarget);
  const inside = rel !== '..' && !rel.startsWith(`..${pathMod.sep}`) && !pathMod.isAbsolute(rel);
  return inside && (!strict || rel !== '');
}

function canonicalizeNearestExisting(targetAbs) {
  let current = targetAbs;
  const missingTail = [];
  for (let depth = 0; depth < 64; depth++) {
    if (existsSync(current)) {
      let realAncestor;
      try {
        realAncestor = realpathSync.native(current);
      } catch {
        realAncestor = realpathSync(current);
      }
      realAncestor = path.normalize(realAncestor).normalize('NFC');
      return missingTail.length ? path.join(realAncestor, ...missingTail.slice().reverse()) : realAncestor;
    }
    const parent = path.dirname(current);
    if (!parent || parent === current) break;
    missingTail.push(path.basename(current));
    current = parent;
  }
  return path.resolve(targetAbs);
}

function assertNoSymlinkComponents(walkBase, walkTarget) {
  const rel = path.relative(walkBase, walkTarget);
  if (!rel || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return;
  let current = walkBase;
  for (const part of rel.split(path.sep)) {
    current = path.join(current, part);
    let stat = null;
    try {
      stat = lstatSync(current);
    } catch (err) {
      if (err?.code === 'ENOENT' || err?.code === 'ENOTDIR') continue;
      throw err;
    }
    if (stat?.isSymbolicLink()) {
      throw makeWorktreeError('symlink-rejected', `Refusing to operate on symbolic link path: ${current}`);
    }
  }
}

export function assertContainedWorktreePath(worktreePath, worktreeBaseDir) {
  if (typeof worktreePath !== 'string' || hasUnsafePathPrefix(worktreePath.trim())) {
    throw makeWorktreeError('invalid-worktree-path', `Invalid worktree path: ${String(worktreePath)}`);
  }
  if (typeof worktreeBaseDir !== 'string' || hasUnsafePathPrefix(worktreeBaseDir.trim())) {
    throw makeWorktreeError('invalid-worktree-base', 'worktreeBaseDir must be a non-empty path');
  }

  const absTarget = path.resolve(worktreePath);
  const absBase = path.resolve(worktreeBaseDir);
  const realBase = canonicalizeNearestExisting(absBase);
  const resolvedTarget = canonicalizeNearestExisting(absTarget);

  if (!isPathInsideRoot(realBase, resolvedTarget, { strict: true })) {
    throw makeWorktreeError('worktree-path-escape', `Refusing to operate on worktree outside base directory: ${absTarget}`);
  }

  // Walk the caller-visible path so symlinked components are rejected even though canonicalization resolves them away.
  if (isPathInsideRoot(absBase, absTarget, { strict: true })) {
    assertNoSymlinkComponents(absBase, absTarget);
  } else if (isPathInsideRoot(realBase, absTarget, { strict: true })) {
    assertNoSymlinkComponents(realBase, absTarget);
  } else {
    // The path can use an OS alias above the managed base, such as macOS /var or Windows short temp names.
    // Walk up absTarget until finding the non-symlink ancestor whose canonical path equals realBase,
    // regardless of how many levels a symlinked component inside absTarget might skip or add.
    const fold = value => (process.platform === 'win32' ? value.toLowerCase() : value);
    const foldedRealBase = fold(realBase);
    let apparentBase = null;
    let cur = path.dirname(absTarget);
    for (let depth = 0; depth < 64 && cur; depth++) {
      if (fold(canonicalizeNearestExisting(cur)) === foldedRealBase) {
        if (!safeLstatEntry(cur)?.isSymbolicLink()) apparentBase = cur;
        break;
      }
      const next = path.dirname(cur);
      if (!next || next === cur) break;
      cur = next;
    }
    if (!apparentBase) {
      throw makeWorktreeError('worktree-path-escape', `Refusing to operate through an alias outside the base directory: ${absTarget}`);
    }
    assertNoSymlinkComponents(apparentBase, absTarget);
  }
  return resolvedTarget;
}

function repoBucketName(repoRoot) {
  const realRoot = canonicalizePath(repoRoot);
  const hashedRoot = process.platform === 'win32' ? realRoot.toLowerCase() : realRoot;
  return createHash('sha256').update(hashedRoot).digest('hex').slice(0, 12);
}

export function assertManagedWorkerWorktree(info, sessionId, worktreeBaseDir) {
  const cleanId = assertSafeSessionId(sessionId);
  if (hasUnsafePathPrefix(worktreeBaseDir)) {
    throw makeWorktreeError('invalid-worktree-base', 'worktreeBaseDir must be a non-empty path');
  }
  const absBase = path.resolve(worktreeBaseDir);
  if (safeLstatEntry(absBase)?.isSymbolicLink()) {
    throw makeWorktreeError('symlink-rejected', `Refusing to operate under a symbolic link worktree base: ${absBase}`);
  }
  const bucket = assertContainedWorktreePath(path.join(absBase, repoBucketName(info.repoRoot)), absBase);
  const target = assertContainedWorktreePath(info.worktreePath, absBase);
  if (path.relative(path.join(bucket, cleanId), target) !== '') {
    throw makeWorktreeError('worktree-path-escape', `Worktree is outside its assigned repository bucket or session directory: ${target}`);
  }
  const cwd = info.effectiveCwd || info.worktreePath;
  if (path.relative(info.worktreePath, cwd) === '' || path.relative(target, cwd) === '') {
    return target;
  }
  return assertContainedWorktreePath(cwd, info.worktreePath);
}

export function removeDirectoryPrimitives(targetPath, worktreeBaseDir) {
  const resolvedTarget = assertContainedWorktreePath(targetPath, worktreeBaseDir);
  const removeEntry = entryPath => {
    let stat = null;
    try {
      stat = lstatSync(entryPath);
    } catch (err) {
      if (err?.code === 'ENOENT') return;
      throw err;
    }
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      retrySync(() => {
        try {
          unlinkSync(entryPath);
        } catch (err) {
          if (err?.code === 'ENOENT') return;
          if (process.platform === 'win32' && RETRYABLE_UNLINK_CODES.has(err?.code)) {
            try { chmodSync(entryPath, 0o666); } catch {}
          }
          throw err;
        }
      }, RETRYABLE_UNLINK_CODES);
      return;
    }
    let names = [];
    try {
      names = readdirSync(entryPath);
    } catch (err) {
      if (err?.code === 'ENOENT') return;
      throw err;
    }
    for (const name of names) removeEntry(path.join(entryPath, name));
    retrySync(() => {
      try {
        rmdirSync(entryPath);
      } catch (err) {
        if (err?.code === 'ENOENT') return;
        throw err;
      }
    }, RETRYABLE_RMDIR_CODES);
  };
  removeEntry(resolvedTarget);
  return resolvedTarget;
}

function assertSafeSessionId(sessionId) {
  const clean = typeof sessionId === 'string' ? sessionId.trim() : '';
  if (!SAFE_SESSION_ID_RE.test(clean)) {
    throw makeWorktreeError('invalid-session-id', `Invalid worktree sessionId: ${String(sessionId)}`);
  }
  return clean;
}

export async function detectGitContext(cwd, { timeoutMs } = {}) {
  const absCwd = path.resolve(String(cwd ?? ''));
  let dirStat = null;
  try {
    dirStat = statSync(absCwd);
  } catch {
    return { isGitRepo: false, reason: `Directory does not exist: ${absCwd}` };
  }
  if (!dirStat.isDirectory()) {
    return { isGitRepo: false, reason: `Not a directory: ${absCwd}` };
  }
  const realCwd = canonicalizePath(absCwd);

  let insideWorkTree = '';
  try {
    const res = await runGit(['rev-parse', '--is-inside-work-tree'], realCwd, { timeoutMs });
    insideWorkTree = res.stdout.trim();
  } catch (err) {
    if (err?.code === 'ENOENT' || err?.code === 'GIT_UNAVAILABLE') {
      return { isGitRepo: false, reason: 'Git is not installed or not available on PATH.' };
    }
    return { isGitRepo: false, reason: 'Target directory is not inside a Git repository.' };
  }
  if (insideWorkTree !== 'true') {
    return { isGitRepo: false, reason: 'Target directory is not inside a Git repository.' };
  }

  let repoRoot = '';
  try {
    const topLevel = await runGit(['rev-parse', '--show-toplevel'], realCwd, { timeoutMs });
    repoRoot = canonicalizePath(topLevel.stdout.trim());
  } catch (err) {
    return { isGitRepo: false, reason: summarizeGitError(err?.stderr, err?.message) };
  }
  if (!repoRoot) return { isGitRepo: false, reason: 'Target directory is not inside a Git repository.' };

  let baseSha = '';
  try {
    const head = await runGit(['rev-parse', '--verify', 'HEAD'], repoRoot, { timeoutMs });
    baseSha = head.stdout.trim();
  } catch {
    return { isGitRepo: false, repoRoot, reason: 'Git repository has an unborn HEAD (no commits yet).' };
  }
  if (!baseSha) {
    return { isGitRepo: false, repoRoot, reason: 'Git repository has an unborn HEAD (no commits yet).' };
  }

  let baseBranch = 'HEAD';
  try {
    const branch = await runGit(['rev-parse', '--abbrev-ref', 'HEAD'], repoRoot, { timeoutMs });
    baseBranch = branch.stdout.trim() || 'HEAD';
  } catch {}
  let baseDirty = false;
  try {
    const status = await runGit(['status', '--porcelain=v1'], repoRoot, { timeoutMs });
    baseDirty = status.stdout.trim().length > 0;
  } catch {}

  const rawRel = path.relative(repoRoot, realCwd);
  const subdirRel = rawRel && rawRel !== '.' && !rawRel.startsWith('..') && !path.isAbsolute(rawRel)
    ? rawRel
    : '';

  return { isGitRepo: true, repoRoot, realCwd, subdirRel, baseSha, baseBranch, baseDirty };
}

export async function createWorkerWorktree({
  cwd,
  sessionId,
  worktreeBaseDir,
  ephemeral = false,
  strictGit = false,
  timeoutMs
} = {}) {
  if (ephemeral === true) {
    throw makeWorktreeError('ephemeral-worktree-conflict', 'isolateWorktree cannot be combined with ephemeral: true.');
  }
  const cleanSessionId = assertSafeSessionId(sessionId);
  if (typeof worktreeBaseDir !== 'string' || hasUnsafePathPrefix(worktreeBaseDir.trim())) {
    throw makeWorktreeError('invalid-worktree-base', 'worktreeBaseDir must be a non-empty path');
  }

  const requestedCwd = path.resolve(String(cwd ?? ''));
  const ctx = await detectGitContext(requestedCwd, { timeoutMs });
  if (!ctx.isGitRepo || !ctx.repoRoot || !ctx.baseSha) {
    if (strictGit) {
      throw makeWorktreeError('git-unavailable', ctx.reason || 'Git worktree isolation is unavailable for this directory.');
    }
    return {
      isolated: false,
      requestedCwd,
      effectiveCwd: requestedCwd,
      fallbackReason: ctx.reason || 'Not a Git repository',
      worktree: null
    };
  }

  const absBaseDir = path.resolve(worktreeBaseDir);
  const worktreePath = path.join(absBaseDir, repoBucketName(ctx.repoRoot), cleanSessionId);
  const branch = `${WORKTREE_BRANCH_PREFIX}${cleanSessionId}`;
  const info = { repoRoot: ctx.repoRoot, worktreePath, branch };
  assertManagedWorkerWorktree(info, cleanSessionId, absBaseDir);
  await mkdir(absBaseDir, { recursive: true, mode: 0o700 });
  const target = assertManagedWorkerWorktree(info, cleanSessionId, absBaseDir);
  await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
  assertManagedWorkerWorktree(info, cleanSessionId, absBaseDir);
  if (safeLstatEntry(target)) {
    throw makeWorktreeError('worktree-exists', `Worktree directory already exists: ${target}`);
  }

  let added = false;
  let effectiveCwd;
  try {
    await runGit(['worktree', 'add', '-b', branch, target, ctx.baseSha], ctx.repoRoot, { timeoutMs });
    added = true;
    effectiveCwd = assertManagedWorkerWorktree({
      ...info,
      effectiveCwd: path.join(target, ctx.subdirRel)
    }, cleanSessionId, absBaseDir);
    await mkdir(effectiveCwd, { recursive: true });
    atomicWriteJson(`${target}.meta.json`, {
      version: 1,
      sessionId: cleanSessionId,
      ...info,
      worktreePath: target,
      baseSha: ctx.baseSha,
      createdAt: Date.now()
    }, { mode: 0o600 });
  } catch (err) {
    try {
      if (added) {
        await removeWorkerWorktree({ ...info, worktreePath: target }, {
          worktreeBaseDir: absBaseDir, timeoutMs, removeMetadata: false
        });
      } else if (safeLstatEntry(target)) {
        removeDirectoryPrimitives(target, absBaseDir);
        await runGit(['worktree', 'prune', '--expire', 'now'], ctx.repoRoot, { timeoutMs });
      }
    } catch (cleanupError) {
      throw makeWorktreeError('worktree-create-cleanup-failed',
        `Worktree creation failed: ${err.message}. Cleanup failed at ${target}: ${cleanupError.message}`);
    }
    throw makeWorktreeError(
      ['symlink-rejected', 'worktree-path-escape'].includes(err.code) ? err.code : 'worktree-create-failed',
      `Failed to create Git worktree at ${target}: ${summarizeGitError(err?.stderr, err?.message)}`
    );
  }

  return {
    isolated: true,
    requestedCwd,
    effectiveCwd,
    worktree: {
      isolated: true,
      status: 'active',
      repoRoot: ctx.repoRoot,
      worktreePath: target,
      effectiveCwd,
      requestedCwd,
      subdirRel: ctx.subdirRel || '',
      branch,
      baseSha: ctx.baseSha,
      baseBranch: ctx.baseBranch,
      baseDirty: ctx.baseDirty
    }
  };
}

function normalizeFileFilter(file, worktreePath) {
  if (file === undefined || file === null) return '';
  if (typeof file !== 'string') {
    throw makeWorktreeError('invalid-file-filter', 'file must be a repository-relative path string');
  }
  const trimmed = file.trim();
  if (!trimmed) return '';
  if (trimmed.includes('\0')) throw makeWorktreeError('invalid-file-filter', 'file filter must not contain NUL bytes');
  if (trimmed.startsWith('-')) throw makeWorktreeError('invalid-file-filter', 'file filter must not start with "-"');
  const slashed = trimmed.replace(/\\/g, '/');
  if (slashed.startsWith('/') || /^[a-zA-Z]:/.test(slashed) || path.isAbsolute(trimmed) || path.win32.isAbsolute(trimmed)) {
    throw makeWorktreeError('invalid-file-filter', `file filter must be repository-relative: ${trimmed}`);
  }
  if (slashed.split('/').some(part => part === '..')) {
    throw makeWorktreeError('invalid-file-filter', `file filter must not escape the worktree: ${trimmed}`);
  }
  const absFile = path.resolve(worktreePath, slashed);
  if (!isPathInsideRoot(worktreePath, absFile, { strict: true })) {
    throw makeWorktreeError('invalid-file-filter', `file filter escapes the worktree: ${trimmed}`);
  }
  return slashed;
}

function mapPorcelainStatus(xy) {
  if (xy === '??') return 'untracked';
  if (xy.includes('R') || xy.includes('C')) return 'renamed';
  if (xy.includes('A')) return 'added';
  if (xy.includes('D')) return 'deleted';
  if (xy.includes('M')) return 'modified';
  return 'unknown';
}

function mapNameStatus(code) {
  if (code === 'A') return 'added';
  if (code === 'D') return 'deleted';
  if (code === 'R') return 'renamed';
  if (code === 'C') return 'added';
  return 'modified';
}

function readBoundedBytes(absPath, maxBytes) {
  const stat = statSync(absPath);
  const cap = Math.max(0, Math.min(Number(maxBytes) || 0, Number(stat.size) || 0));
  const buffer = Buffer.allocUnsafe(cap);
  let fd = null;
  let total = 0;
  try {
    fd = openSync(absPath, 'r');
    while (total < cap) {
      const bytesRead = readSync(fd, buffer, total, cap - total, total);
      if (bytesRead <= 0) break;
      total += bytesRead;
    }
  } finally {
    if (fd !== null) {
      try { closeSync(fd); } catch {}
    }
  }
  return { buffer: buffer.subarray(0, total), size: Number(stat.size) || total };
}

function buildUntrackedPreview(absFile, entryPath) {
  let stat;
  try {
    stat = lstatSync(absFile);
  } catch {
    return `--- /dev/null\n+++ b/${entryPath}\n(unable to read untracked file)`;
  }
  if (stat.isSymbolicLink()) {
    let target = '';
    try { target = readlinkSync(absFile); } catch {}
    return `--- /dev/null\n+++ b/${entryPath}\nSymbolic link -> ${target}`;
  }
  if (!stat.isFile()) {
    return `--- /dev/null\n+++ b/${entryPath}\n(unable to read untracked file)`;
  }
  let sniff;
  try {
    sniff = readBoundedBytes(absFile, Math.min(UNTRACKED_SNIFF_BYTES, Number(stat.size) || 0));
  } catch {
    return `--- /dev/null\n+++ b/${entryPath}\n(unable to read untracked file)`;
  }
  if (sniff.buffer.includes(0)) {
    return `--- /dev/null\n+++ b/${entryPath}\nBinary file (${sniff.size} bytes)`;
  }
  let text = '';
  try {
    const bounded = readBoundedBytes(absFile, UNTRACKED_READ_BYTES);
    text = bounded.buffer.toString('utf8');
  } catch {
    return `--- /dev/null\n+++ b/${entryPath}\n(unable to read untracked file)`;
  }
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  const capped = lines.slice(0, UNTRACKED_MAX_LINES);
  const body = capped.map(line => `+${line}`).join('\n');
  return `--- /dev/null\n+++ b/${entryPath}\n@@ -0,0 +1,${capped.length} @@\n${body}`;
}

export async function inspectWorkerWorktreeDiff(worktreePath, {
  baseSha = 'HEAD',
  file,
  maxChars = DEFAULT_DIFF_MAX_CHARS,
  timeoutMs
} = {}) {
  if (typeof worktreePath !== 'string' || !worktreePath.trim()) {
    throw makeWorktreeError('invalid-worktree-path', 'worktreePath must be a non-empty path');
  }
  const safeMaxChars = Math.min(
    MAX_DIFF_MAX_CHARS,
    Math.max(MIN_DIFF_MAX_CHARS, Math.floor(Number(maxChars) || DEFAULT_DIFF_MAX_CHARS))
  );
  const absWorktree = path.resolve(worktreePath);
  const cleanFile = normalizeFileFilter(file, absWorktree);
  const fileArgs = cleanFile ? ['--', cleanFile] : [];
  const baseRef = typeof baseSha === 'string' && baseSha.trim() ? baseSha.trim() : 'HEAD';
  const baseForCommitDiff = typeof baseSha === 'string' ? baseSha.trim() : '';

  const changedFiles = [];
  const seenPaths = new Set();
  const pushEntry = (entryPath, status) => {
    if (!entryPath || seenPaths.has(entryPath)) return;
    seenPaths.add(entryPath);
    changedFiles.push({ path: entryPath, status });
  };

  const statusRes = await runGit(['status', '--porcelain=v1', '-uall', '-z', ...fileArgs], absWorktree, { timeoutMs });
  const hasUncommitted = statusRes.stdout.length > 0;
  const statusTokens = statusRes.stdout.split('\0');
  for (let i = 0; i < statusTokens.length; i++) {
    const token = statusTokens[i];
    if (!token) continue;
    const xy = token.slice(0, 2);
    const entryPath = token.slice(3);
    if (xy.includes('R') || xy.includes('C')) i += 1; // The next NUL token holds the original path.
    pushEntry(entryPath, mapPorcelainStatus(xy));
  }

  if (baseForCommitDiff) {
    try {
      const committed = await runGit(['diff', '--name-status', '-z', baseForCommitDiff, 'HEAD', ...fileArgs], absWorktree, { timeoutMs });
      const tokens = committed.stdout.split('\0');
      for (let i = 0; i < tokens.length; i++) {
        const statusToken = tokens[i];
        if (!statusToken) continue;
        const code = statusToken[0] || 'M';
        const firstPath = tokens[++i] || '';
        const isTwoPath = code === 'R' || code === 'C';
        const secondPath = isTwoPath ? (tokens[++i] || '') : '';
        pushEntry(isTwoPath ? (secondPath || firstPath) : firstPath, mapNameStatus(code));
      }
    } catch {
      // A base commit that cannot be diffed (shallow clone, rewritten history) must not fail the whole inspection.
    }
  }

  let aheadCommits = 0;
  if (baseForCommitDiff) {
    try {
      const revList = await runGit(['rev-list', '--count', `${baseForCommitDiff}..HEAD`], absWorktree, { timeoutMs });
      const parsed = Number.parseInt(revList.stdout.trim(), 10);
      aheadCommits = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      aheadCommits = 0;
    }
  }

  const statRes = await runGit(['diff', '--stat', baseRef, ...fileArgs], absWorktree, { timeoutMs });
  const trackedDiffRes = await runGit(['diff', baseRef, ...fileArgs], absWorktree, { timeoutMs });

  const parts = [];
  if (trackedDiffRes.stdout.trim()) parts.push(trackedDiffRes.stdout.trimEnd());

  const untrackedFiles = changedFiles.filter(entry => entry.status === 'untracked');
  for (const entry of untrackedFiles) {
    if (parts.join('\n\n').length >= safeMaxChars) break;
    const absFile = path.resolve(absWorktree, entry.path);
    if (!isPathInsideRoot(absWorktree, absFile, { strict: true })) continue;
    parts.push(buildUntrackedPreview(absFile, entry.path));
  }

  let diffPreview = parts.join('\n\n');
  let truncated = false;
  if (diffPreview.length > safeMaxChars) {
    diffPreview = `${diffPreview.slice(0, safeMaxChars)}\n... [diff truncated at ${safeMaxChars} chars]`;
    truncated = true;
  }

  const statText = [
    statRes.stdout.trim(),
    untrackedFiles.length > 0 ? `${untrackedFiles.length} untracked file(s)` : ''
  ].filter(Boolean).join('\n');

  return {
    changedFiles,
    aheadCommits,
    hasUncommitted,
    statText: statText || (changedFiles.length === 0 ? 'No changes.' : `${changedFiles.length} file(s) changed`),
    diffPreview,
    truncated
  };
}

async function listPatchPaths(patchBuffer, cwd, timeoutMs) {
  const res = await runGitWithStdin(['apply', '--numstat', '-z', '-'], cwd, patchBuffer, { timeoutMs });
  if (res.code !== 0) throw makeWorktreeError('worktree-diff-failed', summarizeGitError(res.stderr));
  const paths = [];
  const tokens = res.stdout.split('\0');
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token) continue;
    const parts = token.split('\t');
    if (parts.length < 3) {
      paths.push(token);
      continue;
    }
    const directPath = parts.slice(2).join('\t');
    if (directPath) {
      paths.push(directPath);
    } else {
      // Renames/copies emit an empty path followed by the old and new path as separate NUL tokens.
      const oldPath = tokens[++i] || '';
      const newPath = tokens[++i] || '';
      if (oldPath) paths.push(oldPath);
      if (newPath) paths.push(newPath);
    }
  }
  if (!paths.length) throw makeWorktreeError('worktree-diff-failed', 'Could not determine the paths affected by the patch.');
  return [...new Set(paths.filter(Boolean))];
}

function capturePatchTargets(paths, cwd, backupDir) {
  const entries = new Map();
  for (const relPath of paths) {
    const absPath = path.resolve(cwd, relPath);
    const parts = path.relative(cwd, absPath).split(path.sep);
    if (!isPathInsideRoot(cwd, absPath, { strict: true }) || parts[0].toLowerCase() === '.git') {
      throw makeWorktreeError('worktree-path-escape', `Patch path is outside the working tree: ${relPath}`);
    }
    let current = cwd;
    for (const [index, part] of parts.entries()) {
      current = path.join(current, part);
      if (!entries.has(current)) {
        const stat = safeLstatEntry(current);
        const entry = { path: current, kind: 'missing' };
        if (stat?.isFile()) {
          entry.kind = 'file';
          entry.backup = path.join(backupDir, `file-${entries.size}`);
          entry.mode = stat.mode & 0o777;
          copyFileSync(current, entry.backup);
        } else if (stat?.isSymbolicLink()) {
          entry.kind = 'symlink';
          entry.link = readlinkSync(current);
        } else if (stat?.isDirectory()) {
          entry.kind = 'directory';
          entry.mode = stat.mode & 0o777;
        } else if (stat) {
          throw makeWorktreeError('worktree-backup-failed', `Cannot back up patch target: ${current}`);
        }
        entries.set(current, entry);
      }
      if (index < parts.length - 1 && entries.get(current).kind === 'symlink') {
        throw makeWorktreeError('symlink-rejected', `Patch traverses a symbolic link: ${current}`);
      }
    }
  }
  return [...entries.values()];
}

function restorePatchTargets(entries, cwd) {
  for (const entry of entries.slice().reverse()) {
    let parent = path.dirname(entry.path);
    while (parent !== cwd && safeLstatEntry(parent)?.isDirectory()) parent = path.dirname(parent);
    if (parent !== cwd) continue;
    const current = safeLstatEntry(entry.path);
    if (!current) continue;
    if (current.isDirectory()) {
      if (entry.kind !== 'directory') rmdirSync(entry.path);
    } else {
      unlinkSync(entry.path);
    }
  }
  for (const entry of entries) {
    if (entry.kind === 'directory' && !safeLstatEntry(entry.path)) mkdirSync(entry.path, { mode: entry.mode });
    if (entry.kind === 'file') {
      copyFileSync(entry.backup, entry.path);
      chmodSync(entry.path, entry.mode);
    }
    if (entry.kind === 'symlink') symlinkSync(entry.link, entry.path);
  }
}

function resolveMainGitDir(repoRoot, timeoutMs) {
  return runGit(['rev-parse', '--git-dir'], repoRoot, { timeoutMs })
    .then(res => path.resolve(repoRoot, res.stdout.trim() || '.git'))
    .catch(() => path.resolve(repoRoot, '.git'));
}

function readRepositoryLock(lockPath) {
  let fd;
  try {
    fd = openSync(lockPath, 'r');
  } catch (err) {
    if (err?.code === 'ENOENT') return null;
    if (RETRYABLE_UNLINK_CODES.has(err?.code)) return { unreadable: true };
    throw err;
  }
  try {
    const stat = fstatSync(fd, { bigint: true });
    const text = readFileSync(fd, 'utf8');
    let meta = null;
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) meta = parsed;
    } catch {}
    return {
      meta,
      mtimeMs: Number(stat.mtimeMs),
      identity: `${stat.dev}:${stat.ino}:${stat.birthtimeNs}:${stat.mtimeNs}:${stat.size}`
    };
  } catch (err) {
    if (RETRYABLE_UNLINK_CODES.has(err?.code)) return { unreadable: true };
    throw err;
  } finally {
    closeSync(fd);
  }
}

async function readRepositoryLockWithRetry(lockPath) {
  let info = readRepositoryLock(lockPath);
  for (let attempt = 0; info?.unreadable && attempt < REPOSITORY_LOCK_UNLINK_RETRIES; attempt++) {
    await delay(REPOSITORY_LOCK_UNLINK_RETRY_DELAY_MS);
    info = readRepositoryLock(lockPath);
  }
  return info;
}

function isStaleRepositoryLock(lockInfo) {
  if (!lockInfo || lockInfo.unreadable) return false;
  const pid = lockInfo.meta?.pid;
  if (!Number.isInteger(pid) || pid <= 0 || pid > 0x7fffffff) {
    return Date.now() - lockInfo.mtimeMs >= REPOSITORY_LOCK_GRACE_MS;
  }
  if (pid === process.pid) {
    const token = lockInfo.meta?.token;
    return typeof token !== 'string' || !token || !activeRepositoryLockTokens.has(token);
  }
  try {
    process.kill(pid, 0);
  } catch (err) {
    // EPERM means the process exists but belongs to another user; only ESRCH proves it is gone.
    if (err?.code === 'ESRCH') return true;
  }
  const createdAt = Number.isFinite(lockInfo.meta?.createdAt) ? lockInfo.meta.createdAt : lockInfo.mtimeMs;
  return Date.now() - createdAt > REPOSITORY_LOCK_STALE_MS;
}

async function createRepositoryLockFile(filePath, token) {
  let fd;
  for (let attempt = 1; fd === undefined; attempt++) {
    try {
      fd = openSync(filePath, 'wx', 0o600);
    } catch (err) {
      if (process.platform === 'win32' && RETRYABLE_UNLINK_CODES.has(err?.code) &&
          attempt < REPOSITORY_LOCK_OPEN_RETRIES) {
        await delay(REPOSITORY_LOCK_OPEN_RETRY_DELAY_MS);
        continue;
      }
      throw err;
    }
  }
  let failure;
  try {
    writeFileSync(fd, JSON.stringify({ pid: process.pid, createdAt: Date.now(), token }));
  } catch (err) {
    failure = err;
  } finally {
    try {
      closeSync(fd);
    } catch (err) {
      failure ||= err;
    }
  }
  if (failure) {
    try { await unlinkLockWithRetry(filePath); } catch {}
    throw failure;
  }
}

async function unlinkLockWithRetry(filePath) {
  for (let attempt = 0; ; attempt++) {
    try {
      unlinkSync(filePath);
      return;
    } catch (err) {
      if (err?.code === 'ENOENT') return;
      if (!RETRYABLE_UNLINK_CODES.has(err?.code) || attempt >= REPOSITORY_LOCK_UNLINK_RETRIES) throw err;
      await delay(REPOSITORY_LOCK_UNLINK_RETRY_DELAY_MS);
    }
  }
}

function isSameRepositoryLock(current, previous) {
  const token = previous?.meta?.token;
  if (typeof token === 'string' && token) return current?.meta?.token === token;
  return current?.identity === previous?.identity;
}

async function reapStaleRepositoryLock(lockPath, staleInfo) {
  const guardPath = `${lockPath}.reap`;
  const guardToken = randomUUID();
  let guardAcquired = false;
  for (let attempt = 0; attempt < 2 && !guardAcquired; attempt++) {
    activeRepositoryLockTokens.add(guardToken);
    try {
      await createRepositoryLockFile(guardPath, guardToken);
      guardAcquired = true;
    } catch (err) {
      activeRepositoryLockTokens.delete(guardToken);
      if (err?.code !== 'EEXIST') return false;
      try {
        const guardInfo = readRepositoryLock(guardPath);
        if (!isStaleRepositoryLock(guardInfo)) return false;
        await unlinkLockWithRetry(guardPath);
      } catch {
        return false;
      }
    }
  }
  if (!guardAcquired) return false;
  try {
    const current = readRepositoryLock(lockPath);
    if (current === null) return true;
    if (!isStaleRepositoryLock(current) || !isSameRepositoryLock(current, staleInfo)) return false;
    await unlinkLockWithRetry(lockPath);
    return true;
  } catch {
    return false;
  } finally {
    try {
      await releaseRepositoryLock(guardPath, guardToken);
    } finally {
      activeRepositoryLockTokens.delete(guardToken);
    }
  }
}

async function releaseRepositoryLock(lockPath, token) {
  try {
    const current = await readRepositoryLockWithRetry(lockPath);
    if (current?.meta?.token !== token) return;
    await unlinkLockWithRetry(lockPath);
  } catch {}
}

async function withRepositoryLock(repoRoot, timeoutMs, operation) {
  const { stdout } = await runGit(['rev-parse', '--git-common-dir'], repoRoot, { timeoutMs });
  const lockPath = path.resolve(repoRoot, stdout.trim(), 'agy-worker-operation.lock');
  const deadline = performance.now() + clampGitTimeoutMs(timeoutMs);
  const token = randomUUID();
  for (;;) {
    let acquired = false;
    activeRepositoryLockTokens.add(token);
    try {
      await createRepositoryLockFile(lockPath, token);
      acquired = true;
    } catch (err) {
      activeRepositoryLockTokens.delete(token);
      if (err?.code !== 'EEXIST') throw err;
    }
    if (acquired) break;

    const lockInfo = readRepositoryLock(lockPath);
    if (lockInfo === null) {
      if (performance.now() < deadline) continue;
    } else if (isStaleRepositoryLock(lockInfo)) {
      const reaped = await reapStaleRepositoryLock(lockPath, lockInfo);
      if (reaped && performance.now() < deadline) continue;
    }
    if (performance.now() >= deadline) {
      throw makeWorktreeError('worktree-repository-busy', `Timed out waiting for repository lock: ${lockPath}`);
    }
    await delay(REPOSITORY_LOCK_POLL_MS);
  }
  try {
    return await operation();
  } finally {
    try {
      await releaseRepositoryLock(lockPath, token);
    } finally {
      activeRepositoryLockTokens.delete(token);
    }
  }
}

export async function mergeWorkerWorktree(info, options = {}) {
  const run = async () => {
    options.beforeWrite?.();
    const result = await applyWorkerWorktree(info, options);
    options.afterWrite?.(result);
    return result;
  };
  const repoRoot = info?.repoRoot;
  return typeof repoRoot === 'string' && existsSync(repoRoot)
    ? await withRepositoryLock(repoRoot, options.timeoutMs, run)
    : await run();
}

async function applyWorkerWorktree(info, { strategy = 'apply', worktreeBaseDir, timeoutMs } = {}) {
  const worktreePath = typeof info?.worktreePath === 'string' ? info.worktreePath.trim() : '';
  const repoRoot = typeof info?.repoRoot === 'string' ? info.repoRoot.trim() : '';
  const branch = typeof info?.branch === 'string' ? info.branch.trim() : '';
  const baseResult = (code, error, extra = {}) => ({
    ok: false,
    merged: false,
    conflict: false,
    code,
    worktreePath,
    branch,
    changedFiles: [],
    error,
    ...extra
  });

  if (!worktreePath || !repoRoot) {
    return baseResult('worktree-missing', 'Both worktreePath and repoRoot are required to merge a worker worktree.');
  }
  // Without the recorded base commit a merge cannot tell "nothing to do" apart from "everything is new",
  // and silently discarding the worktree would drop the worker's commits.
  if (typeof info?.baseSha !== 'string' || !info.baseSha.trim()) {
    return baseResult('worktree-base-unknown', 'info.baseSha is required to merge a worker worktree.');
  }
  if (!existsSync(worktreePath)) {
    return baseResult('worktree-missing', `Worktree directory does not exist: ${worktreePath}`);
  }
  if (!existsSync(repoRoot)) {
    return baseResult('worktree-missing', `Repository root does not exist: ${repoRoot}`);
  }
  const discardBase = worktreeBaseDir || path.dirname(path.resolve(worktreePath));
  if (worktreeBaseDir) {
    try {
      assertContainedWorktreePath(worktreePath, worktreeBaseDir);
    } catch (err) {
      return baseResult(err?.code || 'worktree-path-escape', err?.message || String(err));
    }
  }

  const finishMerge = async (changedFiles, note, applied) => {
    try {
      await removeWorkerWorktree(info, { worktreeBaseDir: discardBase, timeoutMs });
    } catch (err) {
      return baseResult('worktree-cleanup-failed',
        `${applied ? 'Worker changes were merged. ' : ''}Worktree cleanup failed at ${worktreePath}: ${err.message}`,
        { merged: applied, changedFiles, cleanupPending: applied });
    }
    return { ok: true, merged: true, conflict: false, changedFiles, note };
  };

  const mainGitDir = await resolveMainGitDir(repoRoot, timeoutMs);
  for (const marker of OPERATION_MARKERS) {
    if (existsSync(path.join(mainGitDir, marker))) {
      return baseResult(
        'operation-in-progress',
        `Repository ${repoRoot} has an in-progress Git operation (${marker}); finish or abort it before merging.`
      );
    }
  }

  const statusRes = await runGit(['status', '--porcelain=v1', '-z'], worktreePath, { timeoutMs });
  const hasUncommitted = statusRes.stdout.length > 0;
  let worktreeHead = '';
  try {
    worktreeHead = (await runGit(['rev-parse', 'HEAD'], worktreePath, { timeoutMs })).stdout.trim();
  } catch {}

  // An unreadable HEAD means the worktree is corrupt or raced away; never discard it as "nothing to merge".
  if (!worktreeHead) {
    return baseResult('worktree-head-unreadable', `Unable to resolve HEAD in worktree: ${worktreePath}`);
  }

  if (!hasUncommitted && worktreeHead === info.baseSha) {
    return await finishMerge([], 'No changes to merge; worktree cleaned up.', false);
  }

  const preDiff = await inspectWorkerWorktreeDiff(worktreePath, {
    baseSha: info.baseSha || 'HEAD',
    maxChars: 8000,
    timeoutMs
  });

  if (hasUncommitted) {
    try {
      await runGit(['add', '-A'], worktreePath, { timeoutMs });
      await runGit([
        ...WORKER_GIT_IDENTITY_ARGS,
        'commit',
        '--no-verify',
        '-m',
        `agy-worker: ${path.basename(worktreePath)}`
      ], worktreePath, { timeoutMs });
    } catch (err) {
      return {
        ok: false,
        merged: false,
        conflict: false,
        code: 'worktree-commit-failed',
        worktreePath,
        branch,
        changedFiles: preDiff.changedFiles,
        error: `Failed to commit worker changes in ${worktreePath}: ${summarizeGitError(err?.stderr, err?.message)}`
      };
    }
  }

  const changedFiles = preDiff.changedFiles;

  if (strategy === 'merge_commit') {
    const stagedCheck = await runGitWithStdin(['diff', '--cached', '--quiet'], repoRoot, Buffer.alloc(0), { timeoutMs });
    if (stagedCheck.code !== 0) {
      return {
        ok: false,
        merged: false,
        conflict: false,
        code: 'main-workspace-dirty',
        worktreePath,
        branch,
        changedFiles,
        error: `Repository ${repoRoot} has staged changes; commit or unstage them before merging.`
      };
    }

    let mergeFailure;
    try {
      const mergeRes = await runGitWithStdin([
        ...WORKER_GIT_IDENTITY_ARGS,
        'merge',
        '--no-ff',
        branch,
        '-m',
        `Merge ${branch}`
      ], repoRoot, Buffer.alloc(0), { timeoutMs });
      if (mergeRes.code !== 0) mergeFailure = makeWorktreeError('merge-conflict', summarizeGitError(mergeRes.stderr));
    } catch (err) {
      mergeFailure = err;
    }
    if (mergeFailure) {
      let aborted = false;
      if (existsSync(path.join(mainGitDir, 'MERGE_HEAD'))) {
        try {
          await runGit(['merge', '--abort'], repoRoot, { timeoutMs });
          aborted = true;
        } catch (err) {
          return baseResult('worktree-rollback-failed',
            `Merge failed: ${mergeFailure.message}. Could not abort the merge: ${err.message}`,
            { conflict: true, changedFiles, aborted });
        }
      }
      return {
        ok: false,
        merged: false,
        conflict: true,
        code: mergeFailure.code || 'merge-conflict',
        worktreePath,
        branch,
        changedFiles,
        aborted,
        error: `Merge failed; worktree preserved at ${worktreePath}: ${mergeFailure.message}`
      };
    }

    return await finishMerge(changedFiles, `Merged ${branch} into ${repoRoot} and removed the worker worktree.`, true);
  }

  let patchBuffer;
  try {
    patchBuffer = await runGitBuffer(['diff', '--binary', '--no-renames', info.baseSha, 'HEAD'], worktreePath, { timeoutMs });
  } catch (err) {
    return {
      ok: false,
      merged: false,
      conflict: false,
      code: 'worktree-diff-failed',
      worktreePath,
      branch,
      changedFiles,
      error: `Failed to produce a patch for ${branch}: ${err?.message || String(err)}`
    };
  }
  if (patchBuffer.length === 0) {
    return await finishMerge([], 'Empty diff; worktree cleaned up.', false);
  }

  const conflictResult = (detail, extra = {}) => ({
    ok: false,
    merged: false,
    conflict: true,
    code: 'merge-conflict',
    worktreePath,
    branch,
    changedFiles,
    error: `Patch conflict; main workspace left untouched and worktree preserved at ${worktreePath}.\n${detail}`,
    ...extra
  });

  let checkRes = await runGitWithStdin(['apply', '--check', '-'], repoRoot, patchBuffer, { timeoutMs });
  let applyArgs = ['apply', '-'];
  if (checkRes.code !== 0) {
    const check3 = await runGitWithStdin(['apply', '--check', '--3way', '-'], repoRoot, patchBuffer, { timeoutMs });
    // `git apply --check --3way` exits 0 even when the merge produces conflicts, so the marker text is the
    // only signal that applying would leave the main workspace conflicted.
    if (check3.code !== 0 || /with conflicts/i.test(check3.stderr)) {
      return conflictResult(check3.stderr.trim() || checkRes.stderr.trim());
    }
    applyArgs = ['apply', '--3way', '-'];
  }

  const patchPaths = await listPatchPaths(patchBuffer, repoRoot, timeoutMs);
  const backupDir = mkdtempSync(path.join(tmpdir(), 'agy-worker-apply-'));
  try {
    const patchTargets = capturePatchTargets(patchPaths, repoRoot, backupDir);
    let indexPath;
    if (applyArgs.includes('--3way')) {
      const { stdout } = await runGit(['rev-parse', '--git-path', 'index'], repoRoot, { timeoutMs });
      indexPath = path.join(backupDir, 'index');
      // Three-way apply implies --index. Give Git a copy so even a partial apply cannot stage changes.
      copyFileSync(path.resolve(repoRoot, stdout.trimEnd()), indexPath);
    }
    try {
      const applyRes = await runGitWithStdin(applyArgs, repoRoot, patchBuffer, { timeoutMs, indexPath });
      if (applyRes.code !== 0 || /with conflicts/i.test(applyRes.stderr)) {
        throw makeWorktreeError('merge-conflict', summarizeGitError(applyRes.stderr));
      }
    } catch (err) {
      try {
        restorePatchTargets(patchTargets, repoRoot);
      } catch (restoreError) {
        return baseResult('worktree-rollback-failed',
          `Patch failed: ${err.message}. Rollback failed: ${restoreError.message}`,
          { changedFiles, restored: false });
      }
      return conflictResult(err.message, { code: err.code, restored: true });
    }
  } finally {
    rmSync(backupDir, { recursive: true, force: true, maxRetries: 3 });
  }
  return await finishMerge(changedFiles, `Applied changes from ${branch} into ${repoRoot} and cleaned up the worker worktree.`, true);
}

function safeLstatEntry(targetPath) {
  try {
    return lstatSync(targetPath);
  } catch (err) {
    if (err?.code === 'ENOENT' || err?.code === 'ENOTDIR') return null;
    throw err;
  }
}

export async function discardWorkerWorktree(info, options = {}) {
  const run = async () => {
    options.beforeWrite?.();
    const result = await removeWorkerWorktree(info, options);
    options.afterWrite?.(result);
    return result;
  };
  const repoRoot = info?.repoRoot;
  return typeof repoRoot === 'string' && existsSync(repoRoot)
    ? await withRepositoryLock(repoRoot, options.timeoutMs, run)
    : await run();
}

async function removeWorkerWorktree(info, { worktreeBaseDir, timeoutMs, removeMetadata = true } = {}) {
  const targetPath = assertContainedWorktreePath(info?.worktreePath, worktreeBaseDir);
  const branch = typeof info?.branch === 'string' ? info.branch.trim() : '';
  const repoRoot = typeof info?.repoRoot === 'string' ? info.repoRoot.trim() : '';
  let branchDeleted = false;
  let manualCleanup = false;

  if (repoRoot && existsSync(repoRoot)) {
    try {
      await runGit(['worktree', 'remove', '--force', targetPath], repoRoot, { timeoutMs });
    } catch (err) {
      if (err.code === 'TIMEOUT' || /locked/i.test(err.stderr || '')) throw err;
      // The checkout may already be gone (manually deleted); `git worktree prune` must still run so the
      // stale admin entry stops marking agy-worker/<id> as "checked out" before we delete the branch.
      manualCleanup = true;
      if (existsSync(targetPath)) {
        removeDirectoryPrimitives(targetPath, worktreeBaseDir);
      }
    }
    if (existsSync(targetPath)) {
      removeDirectoryPrimitives(targetPath, worktreeBaseDir);
      manualCleanup = true;
    }
    if (manualCleanup) {
      await runGit(['worktree', 'prune', '--expire', 'now'], repoRoot, { timeoutMs });
    }
    if (branch.startsWith(WORKTREE_BRANCH_PREFIX)) {
      try {
        await runGit(['branch', '-D', branch], repoRoot, { timeoutMs });
        branchDeleted = true;
      } catch (err) {
        const { stdout } = await runGit(['branch', '--list', '--format=%(refname:short)', branch], repoRoot, { timeoutMs });
        if (stdout.trim()) throw err;
      }
    }
  } else if (existsSync(targetPath)) {
    removeDirectoryPrimitives(targetPath, worktreeBaseDir);
  }

  const realBase = canonicalizePath(worktreeBaseDir);
  const metaPath = `${targetPath}.meta.json`;
  if (removeMetadata && isPathInsideRoot(realBase, metaPath, { strict: true })) {
    try {
      unlinkSync(metaPath);
    } catch (err) {
      if (err?.code !== 'ENOENT') throw err;
    }
  }
  // Drop the per-repository bucket directory once the last worktree in it is gone.
  try {
    const bucketDir = path.dirname(targetPath);
    if (isPathInsideRoot(realBase, bucketDir, { strict: true })) rmdirSync(bucketDir);
  } catch (err) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(err.code)) throw err;
  }

  return {
    ok: true,
    discarded: true,
    branchDeleted,
    worktreePath: targetPath,
    branch,
    note: branchDeleted
      ? `Removed worktree ${targetPath} and deleted branch ${branch}.`
      : `Removed worktree ${targetPath}.`
  };
}

async function resolveRepoRootFromGitFile(worktreeDir) {
  const dotGit = path.join(worktreeDir, '.git');
  const stat = safeLstatEntry(dotGit);
  if (!stat?.isFile()) return '';
  let text = '';
  try {
    const bounded = readBoundedBytes(dotGit, 2048);
    text = bounded.buffer.toString('utf8');
  } catch {
    return '';
  }
  const match = /^gitdir:\s*(.+)$/im.exec(text);
  if (!match?.[1]) return '';
  const gitDir = path.resolve(worktreeDir, match[1].trim());
  let commonDir = gitDir;
  try {
    const commonFile = path.join(gitDir, 'commondir');
    if (safeLstatEntry(commonFile)?.isFile()) {
      const rel = readBoundedBytes(commonFile, 1024).buffer.toString('utf8').split(/\r?\n/)[0]?.trim() || '';
      if (rel) commonDir = path.resolve(gitDir, rel);
    }
  } catch {}
  const parent = path.basename(commonDir) === '.git' ? path.dirname(commonDir) : commonDir;
  return parent;
}

function readWorktreeMeta(metaPath) {
  if (!safeLstatEntry(metaPath)?.isFile()) return null;
  try {
    const parsed = JSON.parse(readFileSync(metaPath, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function pruneStaleWorkerWorktrees({
  worktreeBaseDir,
  activeSessionIds = [],
  maxAgeMs = 24 * 60 * 60 * 1000,
  now = () => Date.now(),
  timeoutMs
} = {}) {
  const empty = { removed: [], removedSessionIds: [], prunedBranches: [] };
  if (typeof worktreeBaseDir !== 'string' || !worktreeBaseDir.trim() || !existsSync(worktreeBaseDir)) return empty;

  let realBase = '';
  try {
    realBase = canonicalizePath(worktreeBaseDir);
  } catch {
    return empty;
  }
  const activeSet = new Set((Array.isArray(activeSessionIds) ? activeSessionIds : []).filter(id => typeof id === 'string'));
  const maxAge = Number.isFinite(Number(maxAgeMs)) && Number(maxAgeMs) >= 0 ? Number(maxAgeMs) : 24 * 60 * 60 * 1000;
  const nowMs = typeof now === 'function' ? (Number(now()) || Date.now()) : Date.now();
  const removed = [];
  const removedSessionIds = [];
  const prunedBranches = [];

  let repoEntries = [];
  try {
    repoEntries = readdirSync(realBase, { withFileTypes: true });
  } catch {
    return empty;
  }

  for (const repoEntry of repoEntries) {
    if (!repoEntry.isDirectory() || repoEntry.isSymbolicLink()) continue;
    const repoDir = path.join(realBase, repoEntry.name);
    if (!isPathInsideRoot(realBase, repoDir, { strict: true })) continue;
    let sessionEntries = [];
    try {
      sessionEntries = readdirSync(repoDir, { withFileTypes: true });
    } catch {
      continue;
    }

    const candidates = new Map();
    for (const entry of sessionEntries) {
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        candidates.set(entry.name, path.join(repoDir, entry.name));
      } else if (entry.isFile() && entry.name.endsWith('.meta.json')) {
        const sessionId = entry.name.slice(0, -'.meta.json'.length);
        if (!candidates.has(sessionId)) candidates.set(sessionId, path.join(repoDir, sessionId));
      }
    }

    let hadCandidate = false;
    for (const [sessionId, wtDir] of candidates) {
      if (!SAFE_SESSION_ID_RE.test(sessionId)) continue;
      if (activeSet.has(sessionId)) continue;
      const metaPath = `${wtDir}.meta.json`;
      const stat = safeLstatEntry(wtDir) || safeLstatEntry(metaPath);
      if (!stat) continue;
      hadCandidate = true;
      if (nowMs - stat.mtimeMs < maxAge) continue;

      const meta = readWorktreeMeta(metaPath);
      let repoRoot = typeof meta?.repoRoot === 'string' ? meta.repoRoot.trim() : '';
      if (!repoRoot) {
        try {
          repoRoot = await resolveRepoRootFromGitFile(wtDir);
        } catch {
          repoRoot = '';
        }
      }
      const branch = typeof meta?.branch === 'string' && meta.branch.trim()
        ? meta.branch.trim()
        : `${WORKTREE_BRANCH_PREFIX}${sessionId}`;

      try {
        const res = await discardWorkerWorktree(
          { repoRoot, worktreePath: wtDir, branch },
          { worktreeBaseDir: realBase, timeoutMs }
        );
        if (res?.branchDeleted) prunedBranches.push(branch);
        removed.push(wtDir);
        removedSessionIds.push(sessionId);
      } catch {
        // A single unreadable or racing worktree must never abort the sweep.
      }
    }

    if (hadCandidate) {
      try {
        rmdirSync(repoDir);
      } catch {}
    }
  }

  return { removed, removedSessionIds, prunedBranches };
}

import { execFile, spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { win32 } from 'node:path';

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ORCA_CLI_TIMEOUT_MS = 3000;
const TOTAL_TIMEOUT_MS = 6000;

export function orcaSyncDisabled(env = process.env) {
  return Boolean(env.AGY_DISABLE_ORCA_ACCOUNT_SYNC === '1' || env.SSH_CONNECTION || env.SSH_CLIENT || env.SSH_TTY);
}

export function resolveOrcaCliCandidates({ env = process.env, platform = process.platform } = {}) {
  const configured = env.ORCA_CLI_COMMAND;
  if (typeof configured === 'string' && configured.trim() && !CONTROL_CHARS_RE.test(configured)) {
    return [configured.trim()];
  }
  // Probe absolute install locations directly via execFile/spawnSync before PATH.
  if (platform === 'win32') {
    const local = env.LOCALAPPDATA || win32.join(homedir(), 'AppData', 'Local');
    const roots = [win32.join(local, 'Programs'), env.ProgramFiles, env['ProgramFiles(x86)']];
    const paths = roots.filter(Boolean).map(root => win32.join(root, 'orca', 'resources', 'bin', 'orca.exe'));
    // Resolve PATH explicitly to avoid Windows implicitly searching the working directory.
    for (const dir of (env.Path || env.PATH || '').split(';')) {
      if (win32.isAbsolute(dir)) paths.push(win32.join(dir, 'orca.exe'));
    }
    return [...new Set(paths.filter(path => win32.isAbsolute(path)))];
  }
  if (platform === 'darwin') return ['/Applications/Orca.app/Contents/Resources/bin/orca', 'orca'];
  // On Linux the command named orca may be the GNOME screen reader.
  return ['/usr/local/bin/orca-ide', '/usr/bin/orca-ide', 'orca-ide'];
}

const CLI_ENV_KEYS = new Set([
  'HOME', 'USER', 'LOGNAME', 'USERPROFILE', 'USERNAME', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA',
  'SYSTEMROOT', 'WINDIR', 'PATH', 'PATHEXT', 'TMP', 'TEMP', 'TMPDIR', 'LANG', 'LC_ALL',
  'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS',
  'DISPLAY', 'WAYLAND_DISPLAY', 'ORCA_ANTIGRAVITY_DATA_DIR'
]);

function createCliOptions(env, timeoutMs, totalTimeoutMs, now) {
  const deadline = now() + totalTimeoutMs;
  const cleanEnv = Object.fromEntries(Object.entries(env).filter(([key]) => CLI_ENV_KEYS.has(key.toUpperCase())));
  return (select = false) => {
    const remaining = Math.floor(deadline - now());
    if (remaining <= 0) return null;
    return {
      timeout: Math.min(remaining, select ? Math.max(timeoutMs, 5000) : timeoutMs),
      killSignal: 'SIGKILL', windowsHide: true, encoding: 'utf8', maxBuffer: 512 * 1024, env: cleanEnv
    };
  };
}

function validateSyncEmail(targetEmail) {
  const cleanEmail = String(targetEmail || '').trim().toLowerCase();
  if (!cleanEmail || CONTROL_CHARS_RE.test(cleanEmail) || !EMAIL_RE.test(cleanEmail)) {
    return '';
  }
  return cleanEmail;
}

function resolveMatchedOrcaAccount(stdout, cleanEmail) {
  if (typeof stdout !== 'string' || !stdout.trim()) return { valid: false };
  let parsed;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return { valid: false };
  }
  if (parsed?.ok === false) return { valid: false };

  const ag = parsed?.result?.antigravity || parsed?.antigravity || null;
  const accounts = Array.isArray(ag?.accounts) ? ag.accounts : [];
  const matches = accounts.filter(acct => {
    const email = typeof acct?.email === 'string' ? acct.email.trim().toLowerCase() : '';
    return Boolean(email && email === cleanEmail);
  });
  if (matches.length === 0) {
    return { valid: true, done: { ok: true, status: 'not-in-orca' } };
  }
  if (matches.length > 1) {
    return { valid: true, done: { ok: false, status: 'ambiguous-email' } };
  }
  const matchedId = String(matches[0]?.id || matches[0]?.accountId || '').trim();
  if (!matchedId) {
    return { valid: true, done: { ok: true, status: 'not-in-orca' } };
  }
  const currentSelectedId = String(ag?.selectedAccountId || ag?.activeAccountId || '').trim();
  if (currentSelectedId && currentSelectedId === matchedId) {
    return { valid: true, done: { ok: true, status: 'already-selected', accountId: matchedId } };
  }
  return { valid: true, matchedId };
}

function parseSelectResult(stdout, status, error, matchedId) {
  if (error || status !== 0) {
    return { ok: false, status: 'select-failed', accountId: matchedId };
  }
  if (typeof stdout === 'string' && stdout.trim()) {
    try {
      const parsed = JSON.parse(stdout);
      if (parsed?.ok === false) {
        return { ok: false, status: 'select-failed', accountId: matchedId };
      }
    } catch {
      return { ok: false, status: 'select-failed', accountId: matchedId };
    }
  }
  return { ok: true, status: 'synced', accountId: matchedId };
}

function execFileAsync(execFn, cmd, args, opts) {
  return new Promise(resolvePromise => {
    try {
      execFn(cmd, args, opts, (error, stdout) => {
        resolvePromise({
          error: error || null,
          status: error ? (typeof error.code === 'number' ? error.code : 1) : 0,
          stdout: typeof stdout === 'string' ? stdout : String(stdout || '')
        });
      });
    } catch (err) {
      resolvePromise({ error: err, status: 1, stdout: '' });
    }
  });
}

/**
 * Synchronous best-effort sync for short-lived worker subprocesses (`relaunch-worker.mjs`).
 * Never throws and never invokes `orca open`.
 */
export function syncOrcaAntigravitySelection(
  targetEmail,
  { env = process.env, platform = process.platform, spawnFn = spawnSync, timeoutMs = ORCA_CLI_TIMEOUT_MS,
    totalTimeoutMs = TOTAL_TIMEOUT_MS, now = () => performance.now() } = {}
) {
  if (orcaSyncDisabled(env)) return { ok: true, status: 'disabled' };
  const cleanEmail = validateSyncEmail(targetEmail);
  if (!cleanEmail) return { ok: false, status: 'invalid-email' };

  const options = createCliOptions(env, timeoutMs, totalTimeoutMs, now);
  let candidates;
  try {
    candidates = resolveOrcaCliCandidates({ env, platform });
  } catch {
    return { ok: false, status: 'orca-unavailable' };
  }

  for (const cmd of candidates) {
    const listOptions = options();
    if (!listOptions) return { ok: false, status: 'timeout' };
    let listRes;
    try {
      listRes = spawnFn(cmd, ['account', 'list', '--json'], listOptions);
    } catch {
      continue;
    }
    if (listRes?.error || listRes?.status !== 0) continue;

    const match = resolveMatchedOrcaAccount(listRes.stdout, cleanEmail);
    if (!match.valid) continue;
    if (match.done) return match.done;
    const selectOptions = options(true);
    if (!selectOptions) return { ok: false, status: 'timeout' };

    try {
      const selectRes = spawnFn(
        cmd,
        ['account', 'select', '--agent', 'antigravity', '--account', match.matchedId, '--json'],
        selectOptions
      );
      return parseSelectResult(selectRes?.stdout, selectRes?.status, selectRes?.error, match.matchedId);
    } catch {
      return { ok: false, status: 'select-failed', accountId: match.matchedId };
    }
  }

  return { ok: false, status: 'orca-unavailable' };
}

/**
 * Non-blocking async sync for long-lived sidecar processes (`accounts.mjs` / `native-host.mjs`).
 * Never throws and never blocks the event loop.
 */
export async function syncOrcaAntigravitySelectionAsync(
  targetEmail,
  { env = process.env, platform = process.platform, execFileFn = execFile, isCurrent = () => true,
    timeoutMs = ORCA_CLI_TIMEOUT_MS,
    totalTimeoutMs = TOTAL_TIMEOUT_MS, now = () => performance.now() } = {}
) {
  if (orcaSyncDisabled(env)) return { ok: true, status: 'disabled' };
  const cleanEmail = validateSyncEmail(targetEmail);
  if (!cleanEmail) return { ok: false, status: 'invalid-email' };

  const options = createCliOptions(env, timeoutMs, totalTimeoutMs, now);
  let candidates;
  try {
    candidates = resolveOrcaCliCandidates({ env, platform });
  } catch {
    return { ok: false, status: 'orca-unavailable' };
  }

  for (const cmd of candidates) {
    if (!isCurrent()) return { ok: true, status: 'superseded' };
    const listOptions = options();
    if (!listOptions) return { ok: false, status: 'timeout' };
    const listRes = await execFileAsync(execFileFn, cmd, ['account', 'list', '--json'], listOptions);
    if (listRes.error || listRes.status !== 0) continue;

    const match = resolveMatchedOrcaAccount(listRes.stdout, cleanEmail);
    if (!match.valid) continue;
    if (match.done) return match.done;
    const selectOptions = options(true);
    if (!selectOptions) return { ok: false, status: 'timeout' };

    if (!isCurrent()) return { ok: true, status: 'superseded' };
    const selectRes = await execFileAsync(
      execFileFn,
      cmd,
      ['account', 'select', '--agent', 'antigravity', '--account', match.matchedId, '--json'],
      selectOptions
    );
    return parseSelectResult(selectRes.stdout, selectRes.status, selectRes.error, match.matchedId);
  }

  return { ok: false, status: 'orca-unavailable' };
}

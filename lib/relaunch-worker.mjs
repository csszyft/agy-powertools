import {
  appendFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { basename, dirname, isAbsolute, join, parse as parsePath, relative, resolve, win32 } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const NONCE_RE = /^[a-f0-9-]{16,64}$/i;
const JOB_TTL_MS = 60_000;
const ELEVATED_JOB_TTL_EXTENSION_MS = 35_000;
const TARGET_BASENAME_RE = /^antigravity\.exe$/i;
const ELEVATION_NODE_BASENAME_RE = /^(?:node|agy-node)\.exe$/i;
const ACCESS_DENIED_MSG_RE = /\bEPERM\b|\bEACCES\b|access is denied|拒绝访问|存取被拒|アクセスが拒否/i;
const ALLOWED_ARG_PATTERNS = [
  /^--remote-debugging-port=0$/,
  /^--wsl-distro=[A-Za-z0-9](?:[A-Za-z0-9._ -]{0,62}[A-Za-z0-9._-])?$/,
  /^--proxy-server=(?:https?|socks5):\/\/[^\x00-\x1f\x7f\s'"`\\;$|&<>]{1,256}$/,
  /^--proxy-bypass-list=[^\x00-\x1f\x7f'"`\\$|&<>]{1,512}$/
];
const ALLOWED_PROXY_ENV_KEYS = new Set([
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'ALL_PROXY',
  'http_proxy',
  'https_proxy',
  'all_proxy',
  'NO_PROXY',
  'no_proxy',
  'AGY_POWERTOOLS_PROXY_SPEC',
  'GODEBUG'
]);
const PROXY_URL_VALUE_RE = /^(?:https?|socks5h?):\/\/[^\x00-\x1f\x7f\s'"`\\;$|&<>]{1,256}$/;
const NO_PROXY_VALUE_RE = /^[^\x00-\x1f\x7f'"`\\$|&<>]{0,512}$/;
const PROXY_SPEC_VALUE_RE = /^[^\x00-\x1f\x7f'"`\\$&<>]{1,768}$/;
const SAFE_EMAIL_RE = /^[^\s@"'`\\;|$<>]{1,120}@[^\s@"'`\\;|$<>]{1,120}\.[^\s@"'`\\;|$<>]{1,63}$/;
const SAFE_ACCOUNT_ID_RE = /^[a-z0-9_-]{1,64}$/i;
const SAFE_SHORT_HASH_RE = /^[0-9a-f]{12}$/i;
const SAFE_SWITCH_ID_RE = /^[0-9a-f-]{36}$/i;
const ALLOWED_CRED_SWITCH_KEYS = new Set(['accountId', 'expectedEmail', 'expectedHash', 'switchId']);
const CLEAR_SCOPE_BASENAME_RE = /^credential-user-scope$/i;
const CREDENTIAL_WRITER_IMAGE_RE = /^(?:antigravity|language_server(?:[\w.-]*)?|agy)\.exe$/i;
const LANGUAGE_SERVER_IMAGE_RE = /^language_server(?:[\w.-]*)?\.exe$/i;
const SCRUB_ENV_EXACT = new Set([
  'ELECTRON_RUN_AS_NODE',
  'AGY_RELAUNCH_FROM_CMD',
  'AGY_RELAUNCH_DETACH_SELF',
  'AGY_ELEV_BIN',
  'AGY_ELEV_ARGS',
  'AGY_UPDATE_FROM_CMD',
  'AGY_UPDATE_DETACH_SELF',
  'NODE_OPTIONS',
  'ANTIGRAVITY_LS_ADDRESS',
  'ANTIGRAVITY_CSRF_TOKEN',
  'ANTIGRAVITY_AGENTAPI_EXE'
]);
const CLEAR_PROXY_ENV_UPPER = new Set([
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'ALL_PROXY',
  'NO_PROXY',
  'AGY_POWERTOOLS_PROXY_SPEC'
]);

function sleep(ms) {
  return new Promise(resolvePromise => setTimeout(resolvePromise, Math.max(0, ms)));
}

export function samePath(a, b) {
  const ra = resolve(a);
  const rb = resolve(b);
  return process.platform === 'win32' ? ra.toLowerCase() === rb.toLowerCase() : ra === rb;
}

function isLocalAbsolutePath(p) {
  return typeof p === 'string' && p.length > 0 && p.length <= 512 && isAbsolute(p) &&
    !/^[\\/]{2}|[\x00-\x1f\x7f]/.test(p) &&
    (process.platform !== 'win32' || /^[A-Za-z]:[\\/]/.test(p)) &&
    !p.split(/[\\/]/).includes('..') &&
    (process.platform !== 'win32' || p.slice(3).split(/[\\/]/).every(part => !/[<>:"|?*]|[. ]$/.test(part)));
}

export function verifiedSwitchProfileDir(dirPath) {
  if (isLocalAbsolutePath(dirPath)) {
    try {
      const dir = realpathSync.native(dirPath);
      if (isLocalAbsolutePath(dir) && dir !== parsePath(dir).root && statSync(dir).isDirectory()) return dir;
    } catch {}
  }
  throw new Error('invalid-switch-profile');
}

function resolveProfileFile(profileDir, candidate, name) {
  if (!isLocalAbsolutePath(candidate)) throw new Error('invalid-switch-profile-file');
  const path = join(verifiedSwitchProfileDir(profileDir), name);
  const parent = verifiedSwitchProfileDir(dirname(candidate));
  if (!samePath(path, join(parent, basename(candidate)))) throw new Error('invalid-switch-profile-file');
  return path;
}

export function resolveSwitchScopePath(profileDir, candidate = join(profileDir, 'credential-user-scope')) {
  try { return resolveProfileFile(profileDir, candidate, 'credential-user-scope'); }
  catch { throw new Error('invalid-switch-scope'); }
}

function localFileExists(path) {
  try {
    // No reparse point or directory is safe for these leaf files.
    if (!lstatSync(path).isFile()) throw new Error('not-a-regular-file');
    return true;
  } catch (error) {
    if (error?.code === 'ENOENT') return false;
    throw error;
  }
}

function isInsideDir(baseDir, candidatePath, wslMode) {
  const isWslUnc = wslMode && typeof candidatePath === 'string' && candidatePath.length <= 512 &&
    /^\\\\wsl(?:\.localhost|\$)\\[^\\/]+\\/i.test(candidatePath) && !/[\x00-\x1f\x7f]/.test(candidatePath) &&
    !candidatePath.split(/[\\/]/).includes('..');
  if (!isLocalAbsolutePath(candidatePath) && !isWslUnc) return false;
  try {
    const base = realpathSync.native(baseDir);
    const parent = realpathSync.native(dirname(candidatePath));
    const rel = relative(base, parent);
    if (isAbsolute(rel) || rel === '..' || rel.split(/[\\/]/).includes('..')) return false;
    localFileExists(candidatePath);
    return true;
  } catch {
    return false;
  }
}

function validReceiptPath(jobPath, path, wslMode) {
  // An invalid job can report diagnostics, but never write over its own request
  // or the adjacent accounts state through a spoofed output path.
  if (!isInsideDir(dirname(resolve(jobPath)), path, wslMode) || /^accounts\.json$/i.test(basename(path))) return false;
  try {
    const parent = realpathSync.native(dirname(path));
    const jobDir = realpathSync.native(dirname(resolve(jobPath)));
    return !samePath(join(jobDir, basename(jobPath)), join(parent, basename(path)));
  } catch { return false; }
}

const RETRYABLE_RENAME_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const SLEEP_BUFFER = new Int32Array(new SharedArrayBuffer(4));

function atomicWriteStandalone(filePath, content, opts = {}) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  let renamed = false;
  try {
    writeFileSync(tmpPath, content, { encoding: 'utf8', flag: 'wx', ...opts });
    const maxAttempts = process.platform === 'win32' ? 4 : 1;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        renameSync(tmpPath, filePath);
        renamed = true;
        break;
      } catch (err) {
        if (attempt < maxAttempts && RETRYABLE_RENAME_CODES.has(err?.code)) {
          try { Atomics.wait(SLEEP_BUFFER, 0, 0, 15 * attempt); } catch {}
          continue;
        }
        throw err;
      }
    }
  } finally {
    if (!renamed) {
      try { unlinkSync(tmpPath); } catch {}
    }
  }
}

function atomicWriteJson(filePath, value) {
  atomicWriteStandalone(filePath, JSON.stringify(value) + '\n', { mode: 0o600 });
}

function formatTimestamp(date = new Date()) {
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

export function validateRelaunchJob(
  job,
  { jobPath = '', now = Date.now, exists = existsSync, allowAnyTargetForTest = false, elevated = false } = {}
) {
  if (!job || typeof job !== 'object' || Array.isArray(job)) {
    return { valid: false, reason: 'invalid-job-object' };
  }
  if (job.format !== 1) {
    return { valid: false, reason: 'invalid-format' };
  }
  if (typeof job.nonce !== 'string' || !NONCE_RE.test(job.nonce)) {
    return { valid: false, reason: 'invalid-nonce' };
  }
  const nowMs = typeof now === 'function' ? now() : Number(now);
  const ageMs = nowMs - job.requestedAt;
  const maxAgeMs = elevated ? JOB_TTL_MS + ELEVATED_JOB_TTL_EXTENSION_MS : JOB_TTL_MS;
  if (!Number.isFinite(job.requestedAt) || !Number.isFinite(nowMs) || ageMs > maxAgeMs || ageMs < -JOB_TTL_MS) {
    return { valid: false, reason: 'expired-job' };
  }
  if (typeof job.target !== 'string' || !job.target.trim() || job.target.length > 512 || /[\x00-\x1f\x7f]/.test(job.target)) {
    return { valid: false, reason: 'invalid-target' };
  }
  if (!allowAnyTargetForTest && !TARGET_BASENAME_RE.test(win32.basename(job.target))) {
    return { valid: false, reason: 'disallowed-target' };
  }
  if (!exists(job.target)) {
    return { valid: false, reason: 'target-not-found' };
  }
  if (!Array.isArray(job.args) || job.args.length > 10) {
    return { valid: false, reason: 'invalid-args' };
  }
  for (const arg of job.args) {
    if (typeof arg !== 'string' || !ALLOWED_ARG_PATTERNS.some(re => re.test(arg))) {
      return { valid: false, reason: 'disallowed-arg' };
    }
  }
  if (job.proxyEnv !== undefined && job.proxyEnv !== null) {
    if (typeof job.proxyEnv !== 'object' || Array.isArray(job.proxyEnv)) {
      return { valid: false, reason: 'invalid-proxy-env' };
    }
    for (const [key, value] of Object.entries(job.proxyEnv)) {
      if (!ALLOWED_PROXY_ENV_KEYS.has(key)) {
        return { valid: false, reason: 'disallowed-env-key' };
      }
      if (typeof value !== 'string' || /[\x00-\x1f\x7f]/.test(value)) {
        return { valid: false, reason: 'invalid-env-value' };
      }
      if (key === 'GODEBUG') {
        if (value !== 'http2client=0') return { valid: false, reason: 'disallowed-godebug' };
      } else if (key === 'NO_PROXY' || key === 'no_proxy') {
        if (!NO_PROXY_VALUE_RE.test(value)) return { valid: false, reason: 'invalid-no-proxy' };
      } else if (key === 'AGY_POWERTOOLS_PROXY_SPEC') {
        if (!PROXY_SPEC_VALUE_RE.test(value)) return { valid: false, reason: 'invalid-proxy-spec' };
      } else {
        if (!PROXY_URL_VALUE_RE.test(value)) return { valid: false, reason: 'invalid-proxy-url' };
      }
    }
  }
  if (job.wslMode !== undefined && typeof job.wslMode !== 'boolean') {
    return { valid: false, reason: 'invalid-wsl-mode' };
  }
  if (typeof job.ackPath !== 'string' || !job.ackPath.trim()) {
    return { valid: false, reason: 'invalid-ack-path' };
  }
  if (jobPath && !validReceiptPath(jobPath, job.ackPath, job.wslMode)) {
    return { valid: false, reason: 'ack-path-traversal' };
  }
  if (job.logPath !== undefined && job.logPath !== null && job.logPath !== '') {
    if (typeof job.logPath !== 'string' || (jobPath && !validReceiptPath(jobPath, job.logPath, job.wslMode))) {
      return { valid: false, reason: 'log-path-traversal' };
    }
  }
  if (job.onboardingSync !== undefined && job.onboardingSync !== null) {
    const sync = job.onboardingSync;
    if (typeof sync !== 'object' || Array.isArray(sync)) {
      return { valid: false, reason: 'invalid-onboarding-sync' };
    }
    if (typeof sync.email !== 'string' || !SAFE_EMAIL_RE.test(sync.email.trim())) {
      return { valid: false, reason: 'invalid-onboarding-email' };
    }
    if (sync.isGcpTos !== null && sync.isGcpTos !== undefined && typeof sync.isGcpTos !== 'boolean') {
      return { valid: false, reason: 'invalid-onboarding-tos' };
    }
    if (typeof sync.appStoragePath !== 'string' || !/^app_storage\.json$/i.test(win32.basename(sync.appStoragePath))) {
      return { valid: false, reason: 'invalid-onboarding-storage' };
    }
  }
  if (job.credentialSwitch !== undefined && job.credentialSwitch !== null) {
    const cs = job.credentialSwitch;
    if (typeof cs !== 'object' || Array.isArray(cs)) {
      return { valid: false, reason: 'invalid-credential-switch' };
    }
    for (const key of Object.keys(cs)) {
      if (!ALLOWED_CRED_SWITCH_KEYS.has(key)) {
        return { valid: false, reason: 'invalid-credential-switch' };
      }
    }
    if (typeof cs.accountId !== 'string' || !SAFE_ACCOUNT_ID_RE.test(cs.accountId)) {
      return { valid: false, reason: 'invalid-credential-switch-account' };
    }
    if (typeof cs.expectedEmail !== 'string' || !SAFE_EMAIL_RE.test(cs.expectedEmail.trim())) {
      return { valid: false, reason: 'invalid-credential-switch-email' };
    }
    if (cs.expectedHash !== undefined && (typeof cs.expectedHash !== 'string' || !SAFE_SHORT_HASH_RE.test(cs.expectedHash))) {
      return { valid: false, reason: 'invalid-credential-switch' };
    }
    if (cs.switchId !== undefined && (typeof cs.switchId !== 'string' || !SAFE_SWITCH_ID_RE.test(cs.switchId))) {
      return { valid: false, reason: 'invalid-credential-switch' };
    }
    if (cs.switchId !== undefined && (!isLocalAbsolutePath(job.profileDir) || !cs.expectedHash)) {
      return { valid: false, reason: 'invalid-switch-profile' };
    }
    if (job.onboardingSync && job.onboardingSync.email.trim().toLowerCase() !== cs.expectedEmail.trim().toLowerCase()) {
      return { valid: false, reason: 'invalid-onboarding-email' };
    }
  }
  if (job.profileDir !== undefined && job.profileDir !== null && job.profileDir !== '') {
    if (!isLocalAbsolutePath(job.profileDir) || resolve(job.profileDir) === parsePath(resolve(job.profileDir)).root) {
      return { valid: false, reason: 'invalid-switch-profile' };
    }
    try {
      if (job.onboardingSync?.appStoragePath) resolveProfileFile(job.profileDir, job.onboardingSync.appStoragePath, 'app_storage.json');
      if (job.clearScopePath) resolveSwitchScopePath(job.profileDir, job.clearScopePath);
    } catch {
      return { valid: false, reason: 'invalid-switch-profile' };
    }
  }
  if (job.clearScopePath !== undefined && job.clearScopePath !== null && job.clearScopePath !== '') {
    if (
      typeof job.clearScopePath !== 'string' ||
      job.clearScopePath.length > 512 ||
      /[\x00-\x1f\x7f]/.test(job.clearScopePath) ||
      !CLEAR_SCOPE_BASENAME_RE.test(win32.basename(job.clearScopePath))
    ) {
      return { valid: false, reason: 'invalid-clear-scope-path' };
    }
  }
  if (job.ownerUser !== undefined && job.ownerUser !== null && job.ownerUser !== '') {
    if (!normalizeWindowsUserIdentity(job.ownerUser)) {
      return { valid: false, reason: 'invalid-owner-user' };
    }
  }
  return { valid: true };
}

export function parseTasklistPids(stdout, { excludePids = new Set(), imageNames = ['antigravity.exe'] } = {}) {
  const allowed = new Set(
    (Array.isArray(imageNames) ? imageNames : [imageNames])
      .map(name => String(name || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const pids = [];
  const seen = new Set();
  for (const rawLine of String(stdout || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    const match = line.match(/^"([^"]+)","(\d+)"/);
    if (!match || !allowed.has(match[1].toLowerCase())) continue;
    const pid = Number(match[2]);
    if (!Number.isInteger(pid) || pid <= 0 || excludePids.has(pid) || seen.has(pid)) continue;
    seen.add(pid);
    pids.push(pid);
  }
  return pids;
}

// Strict unfiltered CSV parser: any error, localized diagnostic, empty output,
// or truncated row fails closed instead of looking like "0 running processes".
export function parseCredentialWriterEntries(stdout, excludeOrSelfPid = new Set()) {
  const text = String(stdout || '').trim();
  if (!text) throw new Error('process-list-unavailable');
  let excludePids;
  let pattern = CREDENTIAL_WRITER_IMAGE_RE;
  if (typeof excludeOrSelfPid === 'number') {
    excludePids = new Set([excludeOrSelfPid]);
  } else if (excludeOrSelfPid instanceof Set) {
    excludePids = excludeOrSelfPid;
  } else if (excludeOrSelfPid && typeof excludeOrSelfPid === 'object') {
    excludePids = excludeOrSelfPid.excludePids instanceof Set
      ? excludeOrSelfPid.excludePids
      : new Set(excludeOrSelfPid.excludePids || []);
    if (excludeOrSelfPid.pattern instanceof RegExp) pattern = excludeOrSelfPid.pattern;
  } else {
    excludePids = new Set();
  }
  const pids = [];
  const seen = new Set();
  const imageNames = [];
  const pidsByImage = new Map();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    const match = /^"([^"]+)","(\d+)","[^"]*","\d+","[^"]*"$/.exec(line);
    if (!match) throw new Error('process-list-unavailable');
    const imageName = match[1];
    const pid = Number(match[2]);
    if (!Number.isInteger(pid) || pid < 0) throw new Error('process-list-unavailable');
    if (pid === 0) {
      if (pattern.test(imageName)) throw new Error('process-list-unavailable');
      continue;
    }
    if (pattern.test(imageName) && !excludePids.has(pid) && !seen.has(pid)) {
      seen.add(pid);
      pids.push(pid);
      const lowerKey = imageName.toLowerCase();
      let bucket = pidsByImage.get(lowerKey);
      if (!bucket) {
        bucket = { imageName, pids: [] };
        pidsByImage.set(lowerKey, bucket);
        imageNames.push(imageName);
      }
      bucket.pids.push(pid);
    }
  }
  return { pids, imageNames, pidsByImage };
}

export function parseCredentialWriterPids(stdout, excludeOrSelfPid = new Set()) {
  return parseCredentialWriterEntries(stdout, excludeOrSelfPid).pids;
}

function updateWslEnvForProxy(env, job, { hasPluginProxySpec = false, clearedGodebug = false } = {}) {
  if (!job?.wslMode) return;
  const wslEnvKeys = Object.keys(env).filter(k => k.toUpperCase() === 'WSLENV');
  const wslEnvKey = wslEnvKeys[0] || 'WSLENV';
  const rawExisting = wslEnvKeys.map(k => String(env[k] || '')).filter(Boolean).join(':');
  for (const extraKey of wslEnvKeys.slice(1)) delete env[extraKey];

  const entries = [];
  const seenNames = new Set();
  for (const rawEntry of rawExisting.split(':')) {
    const trimmed = rawEntry.trim();
    if (!trimmed) continue;
    const varName = trimmed.split('/')[0];
    if (!varName || seenNames.has(varName)) continue;
    seenNames.add(varName);
    entries.push(trimmed);
  }

  let nextEntries = entries;
  if (job.proxyEnabled) {
    if (!job.forceHttp1 && clearedGodebug) {
      nextEntries = nextEntries.filter(entry => entry.split('/')[0].toUpperCase() !== 'GODEBUG');
    }
    const presentNames = new Set(nextEntries.map(entry => entry.split('/')[0]));
    if (job.proxyEnv && typeof job.proxyEnv === 'object') {
      for (const [key, value] of Object.entries(job.proxyEnv)) {
        if (typeof value !== 'string') continue;
        if (!ALLOWED_PROXY_ENV_KEYS.has(key)) continue;
        if (key === 'GODEBUG' && !job.forceHttp1) continue;
        if (!presentNames.has(key)) {
          presentNames.add(key);
          nextEntries.push(`${key}/u`);
        }
      }
    }
  } else {
    const hasRemainingUserGodebug = Object.keys(env).some(
      k => k.toUpperCase() === 'GODEBUG' && Boolean(env[k])
    );
    nextEntries = nextEntries.filter(entry => {
      const upper = entry.split('/')[0].toUpperCase();
      if (upper === 'AGY_POWERTOOLS_PROXY_SPEC') return false;
      if (hasPluginProxySpec) {
        if (CLEAR_PROXY_ENV_UPPER.has(upper)) return false;
        if (upper === 'GODEBUG' && !hasRemainingUserGodebug) return false;
      }
      return true;
    });
  }

  if (nextEntries.length) {
    env[wslEnvKey] = nextEntries.join(':');
  } else if (wslEnvKeys.length) {
    delete env[wslEnvKey];
  }
}

export function buildCleanTargetEnv(baseEnv, job) {
  const env = { ...(baseEnv || {}) };
  for (const key of Object.keys(env)) {
    const upper = key.toUpperCase();
    if (SCRUB_ENV_EXACT.has(upper) || upper.startsWith('ANTIGRAVITY_SIDECAR_') || (job?.profileDir && upper === 'ANTIGRAVITY_USER_DATA_DIR')) {
      delete env[key];
    }
  }
  if (job?.profileDir) {
    env.ANTIGRAVITY_USER_DATA_DIR = job.profileDir;
  }
  let hasPluginProxySpec = false;
  let clearedGodebug = false;
  if (job?.proxyEnabled) {
    for (const key of Object.keys(env)) {
      const upper = key.toUpperCase();
      if (CLEAR_PROXY_ENV_UPPER.has(upper) || (job.forceHttp1 && upper === 'GODEBUG')) {
        delete env[key];
      }
    }
    if (job.proxyEnv && typeof job.proxyEnv === 'object') {
      for (const [key, value] of Object.entries(job.proxyEnv)) {
        if (typeof value === 'string') env[key] = value;
      }
    }
    if (!job.forceHttp1) {
      for (const key of Object.keys(env)) {
        if (key.toUpperCase() === 'GODEBUG' && env[key] === 'http2client=0') {
          delete env[key];
          clearedGodebug = true;
        }
      }
    }
  } else {
    hasPluginProxySpec = Object.keys(env).some(
      key => key.toUpperCase() === 'AGY_POWERTOOLS_PROXY_SPEC' && Boolean(env[key])
    );
    if (hasPluginProxySpec) {
      for (const key of Object.keys(env)) {
        const upper = key.toUpperCase();
        if (CLEAR_PROXY_ENV_UPPER.has(upper) || (upper === 'GODEBUG' && env[key] === 'http2client=0')) {
          delete env[key];
        }
      }
    }
  }
  updateWslEnvForProxy(env, job, { hasPluginProxySpec, clearedGodebug });
  return env;
}

// Allows Unicode letters/digits and halfwidth/fullwidth parentheses so CJK Windows usernames work,
// while still rejecting quotes, commas and shell/filter metacharacters that would break tasklist /FI syntax.
const SAFE_WINDOWS_USERNAME_RE = /^[\p{L}\p{N}_ .@()（）-]{1,64}$/u;

export function listWindowsImagePids(imageName, { excludePids = new Set(), env = process.env, runCommand = spawnSync } = {}) {
  const runTasklist = username => {
    const args = ['/FI', `IMAGENAME eq ${imageName}`];
    if (username) args.push('/FI', `USERNAME eq ${username}`);
    args.push('/FO', 'CSV', '/NH');
    return runCommand('tasklist.exe', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
      timeout: 8000
    });
  };
  const rawUser = typeof env?.USERNAME === 'string' ? env.USERNAME.trim() : '';
  const safeUser = SAFE_WINDOWS_USERNAME_RE.test(rawUser) ? rawUser : '';
  if (safeUser) {
    const filtered = runTasklist(safeUser);
    if (!filtered?.error && filtered?.status === 0 && String(filtered.stdout || '').trim()) {
      return parseTasklistPids(filtered.stdout, { excludePids, imageNames: [imageName.toLowerCase()] });
    }
  }
  const res = runTasklist('');
  if (!res || res.error || res.status !== 0) return [];
  return parseTasklistPids(res.stdout, { excludePids, imageNames: [imageName.toLowerCase()] });
}

export function listWindowsCredentialWriters({
  excludePids = new Set(),
  env = process.env,
  runCommand = spawnSync,
  pattern = CREDENTIAL_WRITER_IMAGE_RE,
  requireUser = false
} = {}) {
  const excludeSet = excludePids instanceof Set ? excludePids : new Set(excludePids || []);
  const execTasklist = args => runCommand('tasklist.exe', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    windowsHide: true,
    timeout: 8000
  });
  // Step A: Unfiltered CSV query first (fast; never run USERNAME-only filter without IMAGENAME)
  const res = execTasklist(['/FO', 'CSV', '/NH']);
  if (!res || res.error || res.status !== 0) throw new Error('process-list-unavailable');

  // Step B: Strict 5-column CSV parse (skips non-matching PID 0 like System Idle Process)
  const { pids: unfilteredPids, imageNames, pidsByImage } = parseCredentialWriterEntries(res.stdout, {
    excludePids: excludeSet,
    pattern
  });

  // Step C: Fast path when no candidate writers are running
  if (unfilteredPids.length === 0) return [];

  // Step D: Narrow per matched imageName using both IMAGENAME and USERNAME filters
  const rawUser = typeof env?.USERNAME === 'string' ? env.USERNAME.trim() : '';
  const strictUserPart = value => typeof value === 'string' && SAFE_WINDOWS_USERNAME_RE.test(value);
  const domain = typeof env?.USERDOMAIN === 'string' ? env.USERDOMAIN.trim() : '';
  const safeUser = requireUser
    ? (strictUserPart(rawUser) ? (strictUserPart(domain) ? domain + '\\' + rawUser : rawUser) : '')
    : (SAFE_WINDOWS_USERNAME_RE.test(rawUser) ? rawUser : '');
  if (!safeUser) {
    if (requireUser) throw new Error('process-list-unavailable');
    return unfilteredPids;
  }

  const narrowed = [];
  const seen = new Set();
  for (const imgName of imageNames) {
    const lowerImg = imgName.toLowerCase();
    const fallbackPids = pidsByImage.get(lowerImg)?.pids || [];
    const filtered = execTasklist(['/FI', `IMAGENAME eq ${imgName}`, '/FI', `USERNAME eq ${safeUser}`, '/FO', 'CSV', '/NH']);
    const out = String(filtered?.stdout || '').trim();
    const queryFailed = !filtered || filtered.error || filtered.status !== 0 || !out;
    let matchedPids;
    if (requireUser) {
      if (queryFailed) throw new Error('process-list-unavailable');
      // Tasklist reports a localized, single-line informational message for no matches.
      if (/^[^"\r\n:：]+[:：][^\r\n]+$/.test(out)) continue;
      matchedPids = parseCredentialWriterPids(out, { excludePids: excludeSet, pattern });
    } else {
      matchedPids = queryFailed ? fallbackPids : parseTasklistPids(out, { excludePids: excludeSet, imageNames: [lowerImg] });
    }
    for (const pid of matchedPids) {
      if (!seen.has(pid)) {
        seen.add(pid);
        narrowed.push(pid);
      }
    }
  }
  return narrowed;
}

function defaultListAntigravityPids(excludePids, env = process.env) {
  return listWindowsImagePids('Antigravity.exe', { excludePids, env });
}

function defaultListLanguageServerPids(excludePids, env = process.env) {
  try {
    return listWindowsCredentialWriters({ excludePids, env, pattern: LANGUAGE_SERVER_IMAGE_RE });
  } catch {
    return listWindowsImagePids('language_server.exe', { excludePids, env });
  }
}

function isAccessDeniedError(err) {
  if (!err) return false;
  const code = typeof err.code === 'string' ? err.code.toUpperCase() : '';
  if (code === 'EPERM' || code === 'EACCES') return true;
  const msg = typeof err.message === 'string' ? err.message : '';
  return Boolean(msg && ACCESS_DENIED_MSG_RE.test(msg));
}

function getEnvValue(env, name) {
  if (!env || typeof env !== 'object') return '';
  if (typeof env[name] === 'string') return env[name];
  const upper = name.toUpperCase();
  for (const key of Object.keys(env)) {
    if (key.toUpperCase() === upper && typeof env[key] === 'string') {
      return env[key];
    }
  }
  return '';
}

function normalizeWindowsUserIdentity(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 130) return '';
  const parts = trimmed.split('\\');
  if (parts.length === 1) {
    return SAFE_WINDOWS_USERNAME_RE.test(parts[0]) ? parts[0] : '';
  }
  if (parts.length === 2) {
    const [domain, user] = parts;
    if (SAFE_WINDOWS_USERNAME_RE.test(domain) && SAFE_WINDOWS_USERNAME_RE.test(user)) {
      return `${domain}\\${user}`;
    }
  }
  return '';
}

export function resolveWindowsUserIdentity(env = process.env) {
  const username = getEnvValue(env, 'USERNAME').trim();
  if (!username || !SAFE_WINDOWS_USERNAME_RE.test(username)) return '';
  const domain = getEnvValue(env, 'USERDOMAIN').trim();
  if (domain && SAFE_WINDOWS_USERNAME_RE.test(domain)) {
    return `${domain}\\${username}`;
  }
  return username;
}

function defaultGracefulClosePids(pids) {
  if (!pids?.length) return { ok: true, accessDenied: false };
  try {
    const res = spawnSync('taskkill.exe', pids.flatMap(pid => ['/PID', String(pid)]), {
      encoding: 'utf8',
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
      timeout: 5000
    });
    if (res?.error) {
      return { ok: false, accessDenied: isAccessDeniedError(res.error) };
    }
    const stderr = String(res?.stderr || '');
    const accessDenied = res?.status !== 0 && ACCESS_DENIED_MSG_RE.test(stderr);
    return { ok: res?.status === 0, accessDenied };
  } catch (err) {
    return { ok: false, accessDenied: isAccessDeniedError(err) };
  }
}

function defaultGracefulClosePid(pid) {
  return defaultGracefulClosePids([pid]);
}

function defaultForceKillPid(pid) {
  try {
    process.kill(pid);
    return { ok: true, accessDenied: false };
  } catch (err) {
    return { ok: false, accessDenied: isAccessDeniedError(err), code: err?.code || '' };
  }
}

function defaultProbePidAccessDenied(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return false;
  } catch (err) {
    return isAccessDeniedError(err);
  }
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

const cliPath = fileURLToPath(import.meta.url);

function isWindowsLocalPath(p) {
  return typeof p === 'string' && p.length > 0 && p.length <= 512 &&
    /^[A-Za-z]:[\\/]/.test(p) &&
    !/[\x00-\x1f\x7f]/.test(p) &&
    !p.split(/[\\/]/).includes('..') &&
    p.slice(3).split(/[\\/]/).every(part => !/[<>:"|?*]|[. ]$/.test(part));
}

function isRegularLocalWindowsFile(candidate, lstat = lstatSync) {
  if (!isWindowsLocalPath(candidate)) return false;
  try {
    const st = lstat(candidate);
    return Boolean(st && typeof st.isFile === 'function' && st.isFile() && !(typeof st.isSymbolicLink === 'function' && st.isSymbolicLink()));
  } catch {
    return false;
  }
}

function normalizeWinDirForCompare(dirPath) {
  if (!isWindowsLocalPath(dirPath)) return '';
  const normalized = win32.normalize(dirPath).replace(/[\\/]+$/, '');
  return (normalized.length === 2 && normalized[1] === ':' ? `${normalized}\\` : normalized).toLowerCase();
}

function isSameOrInsideAnyDir(dirNorm, blockedDirs) {
  if (!dirNorm) return true;
  for (const blocked of blockedDirs) {
    if (dirNorm === blocked) return true;
    const prefix = blocked.endsWith('\\') ? blocked : `${blocked}\\`;
    if (dirNorm.startsWith(prefix)) return true;
  }
  return false;
}

function quoteWindowsArg(arg) {
  return `"${String(arg).replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;
}

export function resolveElevationNodePath({
  execPath = process.execPath,
  env = process.env,
  lstat = lstatSync,
  cwd = () => process.cwd()
} = {}) {
  const blockedExactDirs = new Set();
  const blockedSubtreeDirs = new Set();
  const addDir = (set, rawDir) => {
    const norm = normalizeWinDirForCompare(rawDir);
    if (!norm) return;
    set.add(norm);
    if (lstat === lstatSync) {
      try {
        const real = normalizeWinDirForCompare(realpathSync.native(rawDir));
        if (real) set.add(real);
      } catch {}
    }
  };
  let rawCwd = '';
  try { rawCwd = typeof cwd === 'function' ? cwd() : cwd; } catch {}
  addDir(blockedExactDirs, rawCwd);
  addDir(blockedSubtreeDirs, getEnvValue(env, 'TEMP').trim());
  addDir(blockedSubtreeDirs, getEnvValue(env, 'TMP').trim());

  const isTrustedNodeBinary = candidate => {
    if (!isWindowsLocalPath(candidate)) return false;
    if (!ELEVATION_NODE_BASENAME_RE.test(win32.basename(candidate))) return false;
    const parentDir = normalizeWinDirForCompare(win32.dirname(candidate));
    if (!parentDir || blockedExactDirs.has(parentDir) || isSameOrInsideAnyDir(parentDir, blockedSubtreeDirs)) {
      return false;
    }
    return isRegularLocalWindowsFile(candidate, lstat);
  };

  if (isTrustedNodeBinary(execPath)) {
    return execPath;
  }

  const trustedCandidates = [];
  const appData = getEnvValue(env, 'APPDATA').trim();
  if (isWindowsLocalPath(appData)) {
    trustedCandidates.push(win32.join(appData, 'Antigravity', 'bin', 'agy-node.exe'));
  }
  const programFiles = getEnvValue(env, 'ProgramFiles').trim();
  if (isWindowsLocalPath(programFiles)) {
    trustedCandidates.push(win32.join(programFiles, 'nodejs', 'node.exe'));
  }
  const programFilesX86 = getEnvValue(env, 'ProgramFiles(x86)').trim();
  if (isWindowsLocalPath(programFilesX86)) {
    trustedCandidates.push(win32.join(programFilesX86, 'nodejs', 'node.exe'));
  }
  const localAppData = getEnvValue(env, 'LOCALAPPDATA').trim();
  if (isWindowsLocalPath(localAppData)) {
    trustedCandidates.push(win32.join(localAppData, 'Programs', 'nodejs', 'node.exe'));
  }
  for (const candidate of trustedCandidates) {
    if (isTrustedNodeBinary(candidate)) return candidate;
  }

  const rawPath = getEnvValue(env, 'PATH');
  if (rawPath) {
    for (const rawEntry of rawPath.split(';')) {
      const trimmed = rawEntry.trim();
      if (!trimmed) continue;
      const entry = trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')
        ? trimmed.slice(1, -1).trim()
        : trimmed;
      if (!isWindowsLocalPath(entry)) continue;
      const normEntry = normalizeWinDirForCompare(entry);
      if (!normEntry || blockedExactDirs.has(normEntry) || isSameOrInsideAnyDir(normEntry, blockedSubtreeDirs)) {
        continue;
      }
      for (const binName of ['node.exe', 'agy-node.exe']) {
        const candidate = win32.join(entry, binName);
        if (isTrustedNodeBinary(candidate)) return candidate;
      }
    }
  }
  return '';
}

export function elevateWindowsRelaunchWorker({
  scriptPath = cliPath,
  jobPath,
  execPath = process.execPath,
  env = process.env,
  lstat = lstatSync,
  cwd = () => process.cwd(),
  expectedUser = '',
  runCommand = spawnSync,
  timeoutMs = 30000
} = {}) {
  if (!isWindowsLocalPath(scriptPath) || !isWindowsLocalPath(jobPath)) return false;
  const resolvedExpectedUser = normalizeWindowsUserIdentity(
    typeof expectedUser === 'string' && expectedUser.trim()
      ? expectedUser
      : resolveWindowsUserIdentity(env)
  );
  if (!resolvedExpectedUser) return false;
  const nodeBin = resolveElevationNodePath({ execPath, env, lstat, cwd });
  if (!nodeBin) return false;
  const rawSysRoot = (getEnvValue(env, 'SystemRoot') || getEnvValue(env, 'WINDIR')).trim();
  if (!isWindowsLocalPath(rawSysRoot)) return false;
  const psExe = win32.join(rawSysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  if (!isRegularLocalWindowsFile(psExe, lstat)) return false;
  const argList = [
    scriptPath,
    jobPath,
    '--elevated',
    `--expected-user=${resolvedExpectedUser}`
  ].map(quoteWindowsArg).join(' ');
  try {
    const res = runCommand(psExe, [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      'Start-Process -FilePath $env:AGY_ELEV_BIN -ArgumentList $env:AGY_ELEV_ARGS -Verb RunAs -WindowStyle Hidden'
    ], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: timeoutMs,
      env: {
        ...env,
        AGY_ELEV_BIN: nodeBin,
        AGY_ELEV_ARGS: argList
      }
    });
    return Boolean(res && !res.error && res.status === 0);
  } catch {
    return false;
  }
}

export async function runRelaunchJob(jobPath, deps = {}) {
  if (!jobPath || typeof jobPath !== 'string') {
    return { ok: false, reason: 'job-not-found' };
  }
  let job;
  try {
    jobPath = join(realpathSync.native(dirname(resolve(jobPath))), basename(jobPath));
    if (!localFileExists(jobPath)) return { ok: false, reason: 'job-not-found' };
    job = JSON.parse(readFileSync(jobPath, 'utf8'));
  } catch {
    return { ok: false, reason: 'job-parse-error' };
  }

  const now = deps.now || Date.now;
  const exists = deps.exists || existsSync;
  const allowAnyTargetForTest = Boolean(deps.allowAnyTargetForTest);
  const elevated = Boolean(deps.elevated);
  const validation = validateRelaunchJob(job, { jobPath, now, exists, allowAnyTargetForTest, elevated });
  if (!validation.valid) {
    if (typeof job?.nonce === 'string' && NONCE_RE.test(job.nonce) && typeof job.ackPath === 'string' &&
        /^(?:agy-powertools-)?relaunch-ack\.json$/i.test(basename(job.ackPath)) && validReceiptPath(jobPath, job.ackPath, job.wslMode === true)) {
      try {
        atomicWriteJson(job.ackPath, {
          nonce: job.nonce,
          pid: process.pid,
          ...(elevated ? { elevated: true } : {}),
          state: 'failed',
          ok: false,
          ...(typeof job?.credentialSwitch?.switchId === 'string' && SAFE_SWITCH_ID_RE.test(job.credentialSwitch.switchId)
            ? { failedSwitchId: job.credentialSwitch.switchId }
            : {}),
          reason: validation.reason,
          at: Date.now()
        });
      } catch {}
    }
    return { ok: false, reason: validation.reason };
  }

  // Explorer may launch late and more than one transport can pick up the same job.
  // Canonicalize before claiming so the short path and the junction share the lock.
  const claimPath = join(dirname(jobPath), `.${basename(jobPath).toLowerCase()}.${job.nonce}.claim`);
  const stillCurrentJob = () => {
    try { return JSON.parse(readFileSync(jobPath, 'utf8')).nonce === job.nonce; } catch { return false; }
  };
  const claimRetryTimeoutMs = deps.claimRetryTimeoutMs ?? 3000;
  const claimRetryPollMs = deps.claimRetryPollMs ?? 50;
  const claimDeadline = elevated ? Date.now() + Math.max(0, claimRetryTimeoutMs) : 0;
  while (true) {
    try {
      mkdirSync(claimPath);
      break;
    } catch (error) {
      if (error?.code !== 'EEXIST') {
        return { ok: false, reason: 'job-claim-failed' };
      }
      if (!elevated || Date.now() >= claimDeadline || !stillCurrentJob()) {
        return { ok: false, reason: !stillCurrentJob() ? 'job-cancelled' : 'job-already-claimed' };
      }
      await sleep(Math.max(1, claimRetryPollMs));
    }
  }
  let claimReleased = false;
  const releaseClaim = () => {
    if (claimReleased) return;
    claimReleased = true;
    try { rmdirSync(claimPath); } catch {}
  };
  const reacquireClaim = () => {
    if (!claimReleased) return true;
    try {
      mkdirSync(claimPath);
      claimReleased = false;
      return true;
    } catch {
      return false;
    }
  };
  try {
    if (!stillCurrentJob()) return { ok: false, reason: 'job-cancelled' };
    for (const key of ['ackPath', 'logPath']) {
      if (job[key]) job[key] = join(realpathSync.native(dirname(job[key])), basename(job[key]));
    }
    return await executeRelaunchJob(job, jobPath, deps, stillCurrentJob, { releaseClaim, reacquireClaim });
  } finally {
    releaseClaim();
  }
}

async function executeRelaunchJob(job, jobPath, deps, stillCurrentJob, claimControls = {}) {
  const releaseClaim = typeof claimControls === 'function' ? claimControls : (claimControls.releaseClaim || (() => {}));
  const reacquireClaim = typeof claimControls === 'object' && typeof claimControls.reacquireClaim === 'function'
    ? claimControls.reacquireClaim
    : (() => false);
  const allowAnyTargetForTest = Boolean(deps.allowAnyTargetForTest);
  const excludePids = new Set([process.pid, process.ppid].filter(n => Number.isInteger(n) && n > 0));
  const baseEnv = deps.env || process.env;
  const sw = job.credentialSwitch || null;
  const listOwned = pattern => listWindowsCredentialWriters({ excludePids, env: baseEnv, pattern, requireUser: true });
  const listTargetPids = deps.listTargetPids || (sw ? () => listOwned(/^antigravity\.exe$/i) : () => defaultListAntigravityPids(excludePids, baseEnv));
  const listLanguageServerPids = deps.listLanguageServerPids || (deps.listTargetPids ? () => []
    : sw ? () => listOwned(LANGUAGE_SERVER_IMAGE_RE) : () => defaultListLanguageServerPids(excludePids, baseEnv));
  const listWriterPids = deps.listWriterPids || (deps.listTargetPids || deps.listLanguageServerPids ? null : () => listOwned(CREDENTIAL_WRITER_IMAGE_RE));
  const gracefulClosePid = deps.gracefulClosePid || defaultGracefulClosePid;
  const forceKillPid = deps.forceKillPid || defaultForceKillPid;
  const probePidAccessDenied = typeof deps.probePidAccessDenied === 'function'
    ? deps.probePidAccessDenied
    : (!deps.forceKillPid ? defaultProbePidAccessDenied : null);
  const spawnProcess = deps.spawnProcess || spawn;
  const settleMs = deps.settleMs ?? 350;
  const gracefulTimeoutMs = deps.gracefulTimeoutMs ?? 3000;
  const forceTimeoutMs = deps.forceTimeoutMs ?? 6000;
  const writerTimeoutMs = deps.writerTimeoutMs ?? 5000;
  const postExitSettleMs = deps.postExitSettleMs ?? 450;
  const verifyDelayMs = deps.verifyDelayMs ?? 1200;
  const pollMs = deps.pollMs ?? 250;
  const handoffVerifyTimeoutMs = deps.handoffVerifyTimeoutMs ?? 7000;
  const handoffVerifyPollMs = deps.handoffVerifyPollMs ?? 150;
  const leadingArgsForTest = Array.isArray(deps.leadingArgsForTest) ? deps.leadingArgsForTest : [];
  const platform = deps.platform || process.platform;
  const elevated = Boolean(deps.elevated);
  const canAutoElevate = platform === 'win32' && !elevated &&
    (typeof deps.elevateSelf === 'function' || (!deps.listTargetPids && !deps.listLanguageServerPids && !deps.forceKillPid));
  const elevateSelf = typeof deps.elevateSelf === 'function'
    ? deps.elevateSelf
    : (canAutoElevate ? ({ expectedUser } = {}) => elevateWindowsRelaunchWorker({
        scriptPath: deps.scriptPath || cliPath,
        jobPath,
        execPath: deps.execPath || process.execPath,
        env: baseEnv,
        lstat: deps.lstat || lstatSync,
        cwd: deps.cwd || process.cwd,
        expectedUser,
        runCommand: deps.runCommand || spawnSync
      }) : null);

  const appendLog = message => {
    if (!job.logPath) return;
    try {
      mkdirSync(dirname(job.logPath), { recursive: true });
      appendFileSync(job.logPath, `${formatTimestamp()} ${message}\n`, 'utf8');
    } catch {}
  };

  const cleanupOwnJobFile = () => {
    try { if (stillCurrentJob()) unlinkSync(jobPath); } catch {}
  };

  const finishFailed = (reason, { preClose = false } = {}) => {
    try {
      atomicWriteJson(job.ackPath, {
        nonce: job.nonce,
        pid: process.pid,
        ...(elevated ? { elevated: true } : {}),
        childPid: null,
        state: preClose ? 'failed' : 'launched',
        ok: false,
        ...(sw?.switchId ? { failedSwitchId: sw.switchId } : {}),
        reason,
        at: Date.now()
      });
    } catch {}
    cleanupOwnJobFile();
    return { ok: false, childPid: null, verified: false, reason };
  };

  if (elevated) {
    const hasExpectedArg = deps.expectedUser !== undefined && deps.expectedUser !== null && deps.expectedUser !== '';
    const expectedFromArg = hasExpectedArg ? normalizeWindowsUserIdentity(deps.expectedUser) : '';
    const expectedFromJob = job.ownerUser ? normalizeWindowsUserIdentity(job.ownerUser) : '';
    const currentUser = resolveWindowsUserIdentity(baseEnv);
    const expectedMismatch =
      (!expectedFromArg && !expectedFromJob) ||
      (hasExpectedArg && !expectedFromArg) ||
      (Boolean(job.ownerUser) && !expectedFromJob) ||
      !currentUser ||
      (expectedFromArg && currentUser.toLowerCase() !== expectedFromArg.toLowerCase()) ||
      (expectedFromJob && currentUser.toLowerCase() !== expectedFromJob.toLowerCase());
    if (expectedMismatch) {
      appendLog(`elevated-user-mismatch current=${currentUser || '<unknown>'} expected=${expectedFromArg || expectedFromJob || '<missing>'}`);
      return finishFailed('elevated-user-mismatch', { preClose: true });
    }
  }

  const readAccountFile = sw?.switchId && (await import('./account-file.mjs')).readAccountFile;
  const stillRequested = () => {
    if (!stillCurrentJob()) return false;
    if (!sw?.switchId) return true;
    const state = readAccountFile(join(dirname(jobPath), 'accounts.json'));
    const target = state?.accounts.find(a => a.id === sw.accountId);
    if (!target || target.disabled || target.quarantined || target.hasCredential === false) return false;
    if (state.pendingSwitch?.switchId !== sw.switchId || state.pendingSwitch?.targetId !== sw.accountId) return false;
    if (job.profileDir && (!state.pendingSwitch.profileDir ||
        !samePath(verifiedSwitchProfileDir(state.pendingSwitch.profileDir), job.profileDir))) return false;
    if (String(target.email || '').trim().toLowerCase() !== sw.expectedEmail.trim().toLowerCase()) return false;
    if (sw.expectedHash && String(target.credHash || '').toUpperCase() !== sw.expectedHash.toUpperCase()) return false;
    return true;
  };

  const verifiedProfile = () => {
    if (!job.profileDir) return true;
    try {
      return samePath(verifiedSwitchProfileDir(job.profileDir), job.profileDir);
    } catch {
      return false;
    }
  };

  function prepareProfileFiles() {
    const scope = job.profileDir ? resolveSwitchScopePath(job.profileDir, job.clearScopePath || undefined) : job.clearScopePath;
    if (scope) localFileExists(scope);
    const storageCandidate = job.onboardingSync?.appStoragePath;
    const storage = storageCandidate && job.profileDir
      ? resolveProfileFile(job.profileDir, storageCandidate, 'app_storage.json')
      : storageCandidate;
    let updatedOnboarding;
    if (storage && localFileExists(storage)) {
      const obj = JSON.parse(readFileSync(storage, 'utf8').replace(/^\uFEFF/, ''));
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('invalid-onboarding-storage');
      obj['agy.onboarding.lastLoginUsername'] = job.onboardingSync.email.trim();
      if (typeof job.onboardingSync.isGcpTos === 'boolean') {
        obj['agy.onboarding.lastLoginIsGcpTos'] = String(job.onboardingSync.isGcpTos);
      }
      updatedOnboarding = { storage, obj };
    }
    return { scope, updatedOnboarding };
  }

  // Validate the intended profile and known cache paths before closing the app.
  // Re-read their contents after exit, when the desktop can no longer overwrite them.
  if (job.profileDir && !verifiedProfile()) {
    appendLog('invalid-switch-profile');
    return finishFailed('invalid-switch-profile', { preClose: true });
  }
  if (sw) {
    try { prepareProfileFiles(); } catch {
      appendLog('invalid-switch-profile-files');
      return finishFailed('invalid-switch-profile-files', { preClose: true });
    }
  }
  if (sw?.switchId) {
    try {
      if (!stillRequested()) {
        appendLog('switch-cancelled');
        return finishFailed('switch-cancelled', { preClose: true });
      }
    } catch {
      appendLog('switch-cancelled');
      return finishFailed('switch-cancelled', { preClose: true });
    }
  }

  // 1. Immediately write ACK JSON atomically so the caller confirms AV/EDR did not block launch
  try {
    atomicWriteJson(job.ackPath, {
      nonce: job.nonce,
      pid: process.pid,
      ...(elevated ? { elevated: true } : {}),
      state: 'ready',
      ...(sw?.switchId ? { switchId: sw.switchId } : {}),
      at: Date.now()
    });
  } catch {
    appendLog('ack-write-failed');
    return finishFailed('ack-write-failed', { preClose: true });
  }
  appendLog(`worker started pid=${process.pid} ppid=${process.ppid}${elevated ? ' elevated=true' : ''}`);

  // 2. Brief settle pause so caller reads ACK before Antigravity begins closing
  await sleep(settleMs);
  if (!stillCurrentJob()) return { ok: false, reason: 'job-cancelled' };
  if (sw?.switchId) {
    try {
      if (!stillRequested()) {
        appendLog('switch-cancelled');
        return finishFailed('switch-cancelled', { preClose: true });
      }
    } catch {
      appendLog('switch-cancelled');
      return finishFailed('switch-cancelled', { preClose: true });
    }
  }

  const recordAccessDenied = (res, err) => {
    if (isAccessDeniedError(err)) return true;
    if (res && typeof res === 'object') {
      if (res.accessDenied === true) return true;
      if (isAccessDeniedError(res)) return true;
    }
    return false;
  };

  let appCloseAttempted = false;
  async function stopProcesses(list, graceMs, label) {
    const current = () => list().filter(pid => !excludePids.has(pid));
    const wait = async timeout => {
      let pids = current();
      const deadline = Date.now() + timeout;
      while (pids.length && Date.now() < deadline) {
        await sleep(pollMs);
        pids = current();
      }
      return pids;
    };
    let pids = current();
    if (!pids.length) return { pids, accessDenied: false };
    let accessDenied = false;
    if (label === 'Antigravity') appCloseAttempted = true;
    appendLog('graceful close ' + label + ' pids=' + pids.join(','));
    if (deps.gracefulClosePid) {
      for (const pid of pids) {
        try {
          const res = gracefulClosePid(pid);
          if (recordAccessDenied(res, null)) accessDenied = true;
        } catch (err) {
          if (recordAccessDenied(null, err)) accessDenied = true;
        }
      }
    } else {
      const res = defaultGracefulClosePids(pids);
      if (recordAccessDenied(res, null)) accessDenied = true;
    }
    pids = await wait(graceMs);
    if (!pids.length) return { pids, accessDenied: false };
    appendLog('force kill ' + label + ' pids=' + pids.join(','));
    for (const pid of pids) {
      try {
        const res = forceKillPid(pid);
        if (recordAccessDenied(res, null)) accessDenied = true;
      } catch (err) {
        if (recordAccessDenied(null, err)) accessDenied = true;
      }
    }
    pids = await wait(forceTimeoutMs);
    if (!pids.length) return { pids, accessDenied: false };
    if (!accessDenied && probePidAccessDenied) {
      for (const pid of pids) {
        try {
          if (probePidAccessDenied(pid)) {
            accessDenied = true;
            break;
          }
        } catch (err) {
          if (recordAccessDenied(null, err)) {
            accessDenied = true;
            break;
          }
        }
      }
    }
    return { pids, accessDenied };
  }

  const hasElevatedTakeover = () => {
    try {
      const ack = JSON.parse(readFileSync(job.ackPath, 'utf8'));
      if (!ack || ack.nonce !== job.nonce) return false;
      return ack.elevated === true ||
        (Number.isInteger(ack.pid) && ack.pid !== process.pid) ||
        ack.state !== 'ready';
    } catch {
      return false;
    }
  };

  const tryElevateHandoff = async (label, pids) => {
    if (elevated || !elevateSelf || !stillCurrentJob()) return 'failed';
    const expectedUser = job.ownerUser || resolveWindowsUserIdentity(baseEnv);
    appendLog(`elevated ${label} running pids=${pids.join(',')}; requesting UAC elevation`);
    // Keep .claim held across the blocking UAC dialog so no concurrent transport claims the job.
    let handedOff = false;
    try {
      handedOff = Boolean(await elevateSelf({ jobPath, label, pids, expectedUser }));
    } catch {
      handedOff = false;
    }
    if (!handedOff) {
      appendLog('UAC elevation declined or unavailable');
      return 'failed';
    }
    // Release .claim only after elevateSelf succeeds so the elevated worker can acquire it.
    releaseClaim();
    appendLog('elevated worker launched via UAC; waiting for takeover ACK');
    const pollInterval = Math.max(1, handoffVerifyPollMs);
    const deadline = Date.now() + Math.max(0, handoffVerifyTimeoutMs);
    while (true) {
      if (hasElevatedTakeover()) {
        appendLog('elevated worker takeover confirmed');
        return 'handed-off';
      }
      if (!stillCurrentJob()) {
        appendLog('job no longer current while waiting for elevated takeover');
        return 'cancelled';
      }
      if (Date.now() >= deadline) break;
      await sleep(pollInterval);
    }
    if (hasElevatedTakeover()) {
      appendLog('elevated worker takeover confirmed');
      return 'handed-off';
    }
    if (!stillCurrentJob()) {
      appendLog('job no longer current while waiting for elevated takeover');
      return 'cancelled';
    }
    if (!reacquireClaim()) {
      // Another worker (likely the elevated worker) holds .claim right at the deadline; give one brief grace check.
      const graceDeadline = Date.now() + Math.min(500, Math.max(pollInterval * 2, 100));
      while (Date.now() < graceDeadline) {
        if (hasElevatedTakeover()) {
          appendLog('elevated worker takeover confirmed');
          return 'handed-off';
        }
        if (!stillCurrentJob()) {
          appendLog('job no longer current while waiting for elevated takeover');
          return 'cancelled';
        }
        await sleep(pollInterval);
      }
      if (hasElevatedTakeover()) {
        appendLog('elevated worker takeover confirmed');
        return 'handed-off';
      }
      if (!stillCurrentJob()) {
        appendLog('job no longer current while waiting for elevated takeover');
        return 'cancelled';
      }
    }
    appendLog('elevated worker failed to take over before timeout');
    return 'failed';
  };

  let appExited = false;
  let restoreFailed = false;
  let restoreFailReason = '';
  try {
    const stuckApp = await stopProcesses(listTargetPids, gracefulTimeoutMs, 'Antigravity');
    if (stuckApp.pids.length) {
      if (stuckApp.accessDenied) {
        const handoff = await tryElevateHandoff('Antigravity', stuckApp.pids);
        if (handoff === 'handed-off') {
          return { ok: true, elevatedHandoff: true, childPid: null, verified: false };
        }
        if (handoff === 'cancelled') {
          return { ok: false, reason: 'job-cancelled' };
        }
      }
      return finishFailed('elevated-process-running');
    }
    appExited = true;
    const stuckLs = await stopProcesses(listLanguageServerPids, Math.min(gracefulTimeoutMs, 1500), 'language_server');
    if (stuckLs.pids.length) {
      if (sw && stuckLs.accessDenied) {
        const handoff = await tryElevateHandoff('language_server', stuckLs.pids);
        if (handoff === 'handed-off') {
          return { ok: true, elevatedHandoff: true, childPid: null, verified: false };
        }
        if (handoff === 'cancelled') {
          return { ok: false, reason: 'job-cancelled' };
        }
      }
      appendLog('warn: elevated language_server running; reopen Antigravity without applying the switch');
      restoreFailed = Boolean(sw);
      restoreFailReason = 'elevated-process-running';
    }
  } catch {
    appendLog('process-list-unavailable');
    if (!appExited && !appCloseAttempted) return finishFailed('process-list-unavailable', { preClose: true });
    restoreFailed = Boolean(sw);
    restoreFailReason = 'process-list-unavailable';
  }

  await sleep(postExitSettleMs);

  // 5d. Fail-closed credential writer check before restore (observes Antigravity.exe, language_server*.exe, and agy.exe).
  if (sw && !restoreFailed && listWriterPids) {
    const writerDeadline = Date.now() + writerTimeoutMs;
    while (true) {
      let writerPids;
      try {
        writerPids = listWriterPids().filter(pid => !excludePids.has(pid));
      } catch {
        restoreFailed = true;
        restoreFailReason = 'process-list-unavailable';
        appendLog('process-list-unavailable; continuing launch to avoid stranding IDE');
        break;
      }
      if (writerPids.length === 0) break;
      if (Date.now() >= writerDeadline) {
        restoreFailed = true;
        restoreFailReason = 'credential-writers-still-running';
        appendLog(`restore err: credential writers still running pids=${writerPids.join(',')}; continuing launch to avoid stranding IDE`);
        break;
      }
      await sleep(pollMs);
    }
  }

  // After all known credential writers have stopped, verify the actual active
  // Credential Manager entry before updating the profile and acknowledging restore.
  const failRestore = reason => {
    restoreFailed = true;
    restoreFailReason = reason;
    appendLog('restore failed: ' + reason);
  };
  let profileFiles;
  if (!restoreFailed) {
    try {
      if (sw && (!stillRequested() || !verifiedProfile())) failRestore('switch-cancelled');
      else profileFiles = prepareProfileFiles();
    } catch {
      if (sw) failRestore('invalid-switch-profile-files');
      else appendLog('profile cleanup skipped');
    }
  }
  if (sw && !restoreFailed) {
    try {
      const vault = deps.vault || (!deps.restoreCredential && (await import('./credential-vault.mjs')).createCredentialVault({ env: baseEnv }));
      if (vault?.backend && vault.backend !== 'win32-credman') {
        failRestore('unsupported-credential-backend');
      } else {
        const restoreOpts = { expectedEmail: sw.expectedEmail, ...(sw.expectedHash ? { expectedHash: sw.expectedHash } : {}) };
        const restored = deps.restoreCredential ? await deps.restoreCredential(sw) : vault.restoreToActive(sw.accountId, restoreOpts);
        if (!restored?.ok) {
          failRestore(restored?.mismatch ? 'credential-mismatch' : 'credential-switch-failed');
        } else if (sw.switchId || vault?.inspectActive) {
          const observed = vault?.inspectActive?.();
          if (!observed?.exists || observed?.unavailable ||
              String(observed.email || '').trim().toLowerCase() !== sw.expectedEmail.trim().toLowerCase() ||
              (sw.expectedHash && String(observed.hash || '').toUpperCase() !== sw.expectedHash.toUpperCase())) {
            failRestore('credential-readback-mismatch');
          }
        }
      }
    } catch {
      failRestore('credential-switch-failed');
    }
  }
  if (sw && !restoreFailed && job.clearDictationToken === true) {
    try {
      const { clearStandaloneDictationToken } = await import('./credential-vault.mjs');
      (deps.clearDictation || clearStandaloneDictationToken)();
    } catch {
      failRestore('dictation-token-cleanup-failed');
    }
  }
  if (sw && !restoreFailed && deps.skipOrcaSync !== true && !job.wslMode) {
    try {
      const hasInjectedTestDeps = Boolean(
        deps.restoreCredential || deps.vault || deps.spawnProcess || deps.listTargetPids || deps.allowAnyTargetForTest
      );
      const injected = typeof deps.syncOrcaSelection === 'function';
      if (injected || !hasInjectedTestDeps) {
        const orca = await import('./orca-account-sync.mjs');
        const syncFn = injected ? deps.syncOrcaSelection : orca.syncOrcaAntigravitySelection;
        const orcaRes = orca.orcaSyncDisabled(baseEnv)
          ? { status: 'disabled' }
          : await syncFn(sw.expectedEmail, { env: baseEnv });
        const status = orcaRes?.status;
        const known = ['synced', 'already-selected', 'not-in-orca', 'ambiguous-email', 'invalid-email',
          'disabled', 'timeout', 'orca-unavailable', 'select-failed'];
        appendLog('orca-sync=' + (known.includes(status) ? status : 'error'));
      }
    } catch {
      appendLog('orca-sync=error');
    }
  }
  if (profileFiles && !restoreFailed) {
    try {
      if (job.profileDir && !verifiedProfile()) throw new Error('invalid-switch-profile');
      if (profileFiles.scope && localFileExists(profileFiles.scope)) {
        unlinkSync(profileFiles.scope);
        appendLog('cleared credential-user-scope');
      }
      if (profileFiles.updatedOnboarding) {
        const { storage, obj } = profileFiles.updatedOnboarding;
        if (!localFileExists(storage)) throw new Error('onboarding-storage-disappeared');
        atomicWriteStandalone(storage, JSON.stringify(obj, null, 2), { mode: 0o600 });
        appendLog('synced onboarding app_storage');
      }
    } catch {
      if (sw) failRestore('profile-cleanup-failed');
      else appendLog('profile cleanup skipped');
    }
  }

  if (sw?.switchId && !restoreFailed) {
    try {
      atomicWriteJson(job.ackPath, {
        nonce: job.nonce,
        pid: process.pid,
        ...(elevated ? { elevated: true } : {}),
        state: 'restored',
        appliedSwitchId: sw.switchId,
        at: Date.now()
      });
    } catch {
      failRestore('ack-write-failed');
    }
  }

  // 7. Build clean target env (scrubbing Electron/sidecar vars, preserving profileDir, and applying/clearing proxy vars)
  const launchProfile = job.profileDir && verifiedProfile() ? job.profileDir : '';
  const targetEnv = buildCleanTargetEnv(baseEnv, { ...job, profileDir: launchProfile });

  // 8. Spawn Antigravity.exe detached with NUL stdio so Windows Terminal / ConPTY never attaches
  const spawnArgs = [...leadingArgsForTest, ...job.args, ...(launchProfile ? ['--user-data-dir=' + launchProfile] : [])];
  appendLog('starting Antigravity');
  let child = null;
  let spawnError = null;
  try {
    child = spawnProcess(job.target, spawnArgs, {
      cwd: dirname(job.target),
      env: targetEnv,
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    });
    child?.on?.('error', err => { spawnError = err; });
    child?.unref?.();
  } catch (err) {
    spawnError = err;
  }

  // 9. Verify launch, write final ACK JSON, append log, and delete ONLY our relaunch-job.json
  await sleep(verifyDelayMs);
  let verified = false;
  if (!spawnError) {
    if (child?.pid && isPidAlive(child.pid)) {
      verified = true;
    } else if (!allowAnyTargetForTest) {
      try { verified = listTargetPids().some(pid => !excludePids.has(pid)); } catch {}
    } else if (child?.pid) {
      verified = true;
    }
  }

  const reason = restoreFailed ? restoreFailReason : (verified ? '' : 'launch-failed');
  try {
    if (stillCurrentJob()) atomicWriteJson(job.ackPath, {
      nonce: job.nonce,
      pid: process.pid,
      ...(elevated ? { elevated: true } : {}),
      childPid: child?.pid || null,
      state: 'launched',
      ok: verified,
      ...(sw?.switchId && !restoreFailed ? { appliedSwitchId: sw.switchId } : {}),
      ...(sw?.switchId && restoreFailed ? { failedSwitchId: sw.switchId } : {}),
      ...(restoreFailed ? { restoreFailed: true } : {}),
      ...(reason ? { reason } : {}),
      at: Date.now()
    });
  } catch {}
  appendLog('done verified=' + verified + (reason ? ' reason=' + reason : ''));

  cleanupOwnJobFile();

  return {
    ok: verified,
    childPid: child?.pid || null,
    verified,
    ...(sw?.switchId && !restoreFailed ? { appliedSwitchId: sw.switchId } : {}),
    ...(sw?.switchId && restoreFailed ? { failedSwitchId: sw.switchId } : {}),
    ...(restoreFailed ? { restoreFailed: true } : {}),
    ...(reason ? { reason } : {})
  };
}

export function isSameModulePath(a, b) {
  if (!a || !b) return false;
  let ra = resolve(a);
  let rb = resolve(b);
  try { ra = realpathSync.native(ra); } catch {}
  try { rb = realpathSync.native(rb); } catch {}
  return process.platform === 'win32' ? ra.toLowerCase() === rb.toLowerCase() : ra === rb;
}

export async function runRelaunchWorkerCli(scriptPath, {
  jobPath = process.argv[2],
  argv = process.argv.slice(2),
  platform = process.platform,
  env = process.env,
  execPath = process.execPath,
  spawnProcess = spawn,
  runJob = runRelaunchJob,
  exitProcess = process.exit
} = {}) {
  const elevated = Array.isArray(argv) && argv.includes('--elevated');
  const expectedUserArg = Array.isArray(argv)
    ? argv.find(a => typeof a === 'string' && a.startsWith('--expected-user='))
    : undefined;
  const expectedUser = expectedUserArg ? expectedUserArg.slice('--expected-user='.length) : '';
  if (platform === 'win32' && (env.AGY_RELAUNCH_FROM_CMD === '1' || env.AGY_RELAUNCH_DETACH_SELF === '1') && jobPath) {
    const childEnv = { ...env };
    delete childEnv.AGY_RELAUNCH_FROM_CMD;
    delete childEnv.AGY_RELAUNCH_DETACH_SELF;
    let child;
    try {
      // Detach into a grandchild so cmd's console closes and Antigravity 2.38+ taskkill /T /F cannot kill the worker mid-relaunch.
      const childArgs = [
        scriptPath,
        jobPath,
        ...(elevated ? ['--elevated'] : []),
        ...(expectedUserArg ? [expectedUserArg] : [])
      ];
      child = spawnProcess(execPath, childArgs, {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
        env: childEnv
      });
    } catch {}
    child?.once?.('error', () => {}); // A failed spawn can report its error after returning without a PID.
    if (child?.pid > 0) {
      child.unref?.();
      return exitProcess(0);
    }
  }

  try {
    const jobDeps = {};
    if (elevated) jobDeps.elevated = true;
    if (expectedUser) jobDeps.expectedUser = expectedUser;
    const result = await (Object.keys(jobDeps).length ? runJob(jobPath, jobDeps) : runJob(jobPath));
    return result?.ok ? 0 : 1;
  } catch {
    return 1;
  }
}

if (isSameModulePath(process.argv[1], cliPath)) {
  runRelaunchWorkerCli(cliPath).then(code => { process.exitCode = code; });
}

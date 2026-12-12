import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, posix, resolve, win32 } from 'node:path';
import { atomicWriteJson } from './atomic-fs.mjs';
import { extractOAuthMeta } from './ssh-account.mjs';

export const EXTERNAL_ACP_SOURCES = new Set(['t3', 'orca', 'acp']);

const CLI_APP_DIR_NAME = 'antigravity-cli';
const DESKTOP_APP_DIR_NAME = 'antigravity';
const GEMINI_DIR_NAME = '.gemini';
const T3_DIR_NAME = '.t3';
const T3_ACP_DIR_NAME = 'antigravity-acp';
const ORCA_APP_DIR_NAME = 'orca';
const ORCA_ACP_REL_PARTS = ['antigravity-chat', 'antigravity-acp'];
const ORCA_SESSIONS_DIR_NAME = 'agy-sessions';

const PROCESS_SCAN_TTL_MS = 60_000;
const PROCESS_SCAN_TIMEOUT_MS = 3_000;
const PROCESS_SCAN_MAX_BUFFER = 2 * 1024 * 1024;
const MAX_TOKEN_FILE_BYTES = 64 * 1024;
const MAX_EMAIL_CACHE_ENTRIES = 128;
const ORCA_EMAIL_CACHE_TTL_MS = 300_000;
const ORCA_EMAIL_FAIL_CACHE_TTL_MS = 15_000;
const ORCA_CLI_TIMEOUT_MS = 8_000;
const MAX_REGISTRY_ENTRIES = 32;
const MAX_REGISTRY_BYTES = 256 * 1024;
const MAX_EXTRA_ACP_DIRS = 16;

const TOKEN_FILE_NAMES = ['antigravity-oauth-token', 'acp_token.json'];
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;
const WIN_DEV_NS_RE = /^[\\/]{2}[.?](?:[\\/]|$)/;
const WIN_ABS_PATH_RE = /^(?:[a-zA-Z]:[\\/]|\\\\[^\\/]+[\\/][^\\/]+)/;
const HEX_HASH_RE = /^[0-9a-f]{8,}$/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const KNOWN_ACP_CLIENT_LABELS = new Map([
  ['zed', 'Zed'],
  ['opencode', 'OpenCode'],
  ['conductor', 'Conductor'],
  ['cursor', 'Cursor'],
  ['windsurf', 'Windsurf'],
  ['cline', 'Cline'],
  ['roo', 'Roo Code'],
  ['roo-code', 'Roo Code'],
  ['roocode', 'Roo Code'],
  ['codex', 'Codex'],
  ['claude', 'Claude'],
  ['neovim', 'Neovim'],
  ['nvim', 'Neovim'],
  ['emacs', 'Emacs'],
  ['jetbrains', 'JetBrains'],
  ['vscode', 'VS Code'],
  ['vs-code', 'VS Code'],
  ['kiro', 'Kiro'],
  ['amp', 'Amp'],
  ['goose', 'Goose'],
  ['aider', 'Aider'],
  ['continue', 'Continue'],
  ['trae', 'Trae'],
  ['warp', 'Warp'],
  ['void', 'Void'],
  ['pearai', 'PearAI'],
  ['kilocode', 'Kilo Code'],
  ['kilo-code', 'Kilo Code']
]);

const GENERIC_PATH_SEGMENTS = new Set([
  'antigravity-acp', 'antigravity', 'antigravity-chat', 'antigravity-cli',
  'acp', 'acp-data', 'acp-home', 'acp-dir', 'agy', 'agy-acp',
  'gemini', '.gemini',
  'userdata', 'user-data', 'data', 'appdata', 'roaming', 'local', '.local',
  'localappdata', 'share', 'state', 'cache', '.cache', 'caches',
  'config', '.config', 'configs', 'library', 'application support', 'preferences',
  'providers', 'provider', 'profiles', 'profile', 'conversations', 'plugin_data',
  'plugins', 'plugin', 'extensions', 'agents', 'agent', 'clients', 'client',
  'users', 'user', 'home', 'var', 'folders', 'private', 'tmp', 'temp', 't',
  'opt', 'etc', 'usr', 'mnt', 'volumes', 'programdata', 'program files', 'program files (x86)',
  'default', 'main', 'custom', 'external', 'work', 'workspace', 'workspaces', 'run', 'runs'
]);

let processScanCache = null;
let orcaEmailCache = null;
const emailFileCache = new Map();

export function isExternalAcpSource(source) {
  return EXTERNAL_ACP_SOURCES.has(source);
}

export function usageDirKey(dataDir, platform = process.platform) {
  const clean = typeof dataDir === 'string' ? dataDir : '';
  return platform === 'win32' ? clean.toLowerCase() : clean;
}

export function canonicalPathIdentity(targetPath) {
  let canonPath = '';
  try {
    const resolvedReal = typeof realpathSync.native === 'function'
      ? realpathSync.native(targetPath)
      : realpathSync(targetPath);
    canonPath = usageDirKey(resolvedReal);
  } catch {
    canonPath = usageDirKey(resolve(targetPath));
  }
  let devIno = '';
  let isFile = false;
  let isDirectory = false;
  try {
    const st = statSync(targetPath, { bigint: true });
    isFile = st.isFile();
    isDirectory = st.isDirectory();
    if (st.ino !== 0n) devIno = `${st.dev}:${st.ino}`;
  } catch { /* Missing or inaccessible path falls back to canonical path string. */ }
  return { canonPath, devIno, isFile, isDirectory };
}

function expandLeadingTilde(rawPath, home = homedir(), pathMod = null) {
  const clean = typeof rawPath === 'string' ? rawPath : '';
  if (!clean) return '';
  if (clean === '~') return home;
  if (clean.startsWith('~/') || clean.startsWith('~\\')) {
    return pathMod ? pathMod.join(home, clean.slice(2)) : join(home, clean.slice(2));
  }
  return clean;
}

function isPlatformAbsolute(rawPath, platform = process.platform) {
  if (typeof rawPath !== 'string' || !rawPath) return false;
  if (platform === 'win32') return WIN_ABS_PATH_RE.test(rawPath);
  return posix.isAbsolute(rawPath);
}

function isPathInsideDir(childPath, parentDir, platform = process.platform) {
  if (!childPath || !parentDir) return false;
  const norm = p => {
    const s = usageDirKey(p, platform).replace(/\\/g, '/');
    return s.length > 1 ? s.replace(/\/+$/, '') : s;
  };
  const child = norm(childPath);
  const parent = norm(parentDir);
  if (!child || !parent) return false;
  if (child === parent) return true;
  return child.startsWith(parent.endsWith('/') ? parent : `${parent}/`);
}

function stableAcpSourceId(canonPath) {
  return `acp-${createHash('sha256').update(String(canonPath || '')).digest('hex').slice(0, 12)}`;
}

const STOP_ANCESTOR_SEGMENTS = new Set([
  'users', 'home', 'tmp', 'temp', 't', 'folders', 'var', 'private',
  'appdata', 'roaming', 'localappdata', 'application support', 'library',
  'programdata', 'program files', 'program files (x86)'
]);

export function classifyAcpClient(dataDir) {
  const raw = String(dataDir || '').trim();
  if (!raw) return { source: 'acp', label: 'Antigravity ACP' };
  const parts = raw.split(/[\\/]+/).filter(Boolean);
  if (parts.length && /^[a-zA-Z]:$/.test(parts[0])) parts.shift();
  for (let i = parts.length - 1; i >= 0; i--) {
    const seg = parts[i];
    const segLower = seg.toLowerCase();
    const prev = i > 0 ? parts[i - 1].toLowerCase() : '';
    const prev2 = i > 1 ? parts[i - 2].toLowerCase() : '';
    if (STOP_ANCESTOR_SEGMENTS.has(segLower)) break;
    if (segLower === '.t3' || segLower === 't3code' || segLower === '.t3code') {
      return { source: 't3', label: 'T3 Code' };
    }
    if (segLower === 'orca' || segLower === '.orca') {
      return { source: 'orca', label: 'Orca' };
    }
    if (prev === 'users' || prev === 'home' || prev === 'tmp' || prev === 'temp' || prev === 't' || prev === 'folders' || prev2 === 'folders') {
      break;
    }
    // Profile directory immediately under providers/antigravity/<profile> or t3code/<p1>
    if (prev === 'antigravity' && (prev2 === 'providers' || prev2 === 'provider')) {
      continue;
    }
    if ((prev === '.t3' || prev === 't3code' || prev === '.t3code' || prev === 'orca' || prev === '.orca') && /^(?:p\d+|profile[-_]?\w*|default|main)$/i.test(seg)) {
      continue;
    }
    const stripped = seg.replace(/^\.+/, '').trim();
    if (!stripped || stripped.length < 2) continue;
    const lower = stripped.toLowerCase();
    if (KNOWN_ACP_CLIENT_LABELS.has(lower)) {
      return { source: 'acp', label: KNOWN_ACP_CLIENT_LABELS.get(lower) };
    }
    if (GENERIC_PATH_SEGMENTS.has(segLower) || GENERIC_PATH_SEGMENTS.has(lower)) {
      continue;
    }
    if (HEX_HASH_RE.test(stripped) || UUID_RE.test(stripped)) {
      continue;
    }
    if (/^(?:profile|hash|session|run|agy-)[-_a-z0-9]{4,}$/i.test(stripped) && /[-_]/.test(stripped)) {
      continue;
    }
    const cleaned = stripped.replace(CONTROL_CHARS_RE, '').trim();
    if (!cleaned) continue;
    const formatted = /[A-Z]/.test(cleaned)
      ? cleaned
      : cleaned.split(/[-_.\s]+/).filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
    return { source: 'acp', label: formatted.slice(0, 32) || 'Antigravity ACP' };
  }
  return { source: 'acp', label: 'Antigravity ACP' };
}

function tokenizeCommandLine(cmdLine, platform = process.platform) {
  const tokens = [];
  let cur = '';
  let inToken = false;
  let hasQuote = false;
  let quote = '';
  const isWin = platform === 'win32';
  for (let i = 0; i < cmdLine.length; i++) {
    const ch = cmdLine[i];
    if (quote === "'") {
      if (ch === "'") {
        quote = '';
      } else {
        cur += ch;
        inToken = true;
      }
      continue;
    }
    if (quote === '"') {
      if (ch === '\\' && i + 1 < cmdLine.length) {
        const next = cmdLine[i + 1];
        if (next === '"' || (!isWin && (next === '\\' || next === '$' || next === '`'))) {
          cur += next;
          inToken = true;
          i++;
          continue;
        }
      }
      if (ch === '"') {
        quote = '';
      } else {
        cur += ch;
        inToken = true;
      }
      continue;
    }
    if (!isWin && ch === '\\' && i + 1 < cmdLine.length) {
      cur += cmdLine[i + 1];
      inToken = true;
      hasQuote = true;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      inToken = true;
      hasQuote = true;
      continue;
    }
    if (/\s/.test(ch)) {
      if (inToken) {
        tokens.push({ value: cur, quoted: hasQuote });
        cur = '';
        inToken = false;
        hasQuote = false;
      }
      continue;
    }
    cur += ch;
    inToken = true;
  }
  if (inToken) tokens.push({ value: cur, quoted: hasQuote });
  return tokens;
}

function extractExecutableName(rawExec) {
  const clean = String(rawExec || '').trim();
  if (!clean) return '';
  const base = clean.split(/[\\/]+/).pop() || '';
  return base.toLowerCase().replace(/\.(?:exe|cmd|bat)$/i, '');
}

function classifyExecutableName(execName) {
  const isAgyCli = execName === 'agy' || execName === 'antigravity' || execName === 'agy-cli' || execName === 'antigravity-cli';
  const isLangServer = execName === 'language_server' || execName.startsWith('language_server_') || execName.startsWith('language_server-');
  return { isAgyCli, isLangServer };
}

function isUnquotedPathContinuation(tok, platform) {
  if (!tok || tok.quoted) return false;
  const v = tok.value;
  if (!v || v.startsWith('-') || v.startsWith('/') || v.toLowerCase() === 'acp') return false;
  if (platform === 'win32' && WIN_ABS_PATH_RE.test(v)) return false;
  return true;
}

export function parseAcpProcessCommandLine(cmdLine, { home = homedir(), platform = process.platform } = {}) {
  if (typeof cmdLine !== 'string' || !cmdLine.trim()) return null;
  const tokens = tokenizeCommandLine(cmdLine, platform);
  if (tokens.length < 2) return null;

  let argStartIdx = 1;
  let { isAgyCli, isLangServer } = classifyExecutableName(extractExecutableName(tokens[0].value));
  if (!isAgyCli && !isLangServer && platform !== 'win32' && !tokens[0].quoted && tokens[0].value.startsWith('/')) {
    let combined = tokens[0].value;
    for (let k = 1; k < Math.min(tokens.length, 6); k++) {
      if (!isUnquotedPathContinuation(tokens[k], platform)) break;
      combined += ` ${tokens[k].value}`;
      const match = classifyExecutableName(extractExecutableName(combined));
      if (match.isAgyCli || match.isLangServer) {
        isAgyCli = match.isAgyCli;
        isLangServer = match.isLangServer;
        argStartIdx = k + 1;
        break;
      }
    }
  }
  if (!isAgyCli && !isLangServer) return null;

  let geminiDir = '';
  let appDataDir = '';
  let hasAcpSubcommand = false;
  let hasAcpFlag = false;
  let pastDoubleDash = false;

  const consumeFlagValue = (startIndex, initialVal, wasQuoted) => {
    let val = initialVal;
    let idx = startIndex;
    if (!wasQuoted && platform !== 'win32' && val) {
      while (idx + 1 < tokens.length && isUnquotedPathContinuation(tokens[idx + 1], platform)) {
        val += ` ${tokens[++idx].value}`;
      }
    }
    return { val: val.trim(), nextIndex: idx };
  };

  for (let i = argStartIdx; i < tokens.length; i++) {
    const tokObj = tokens[i];
    const tok = tokObj.value;
    if (tok === '--') {
      pastDoubleDash = true;
      continue;
    }
    if (!pastDoubleDash && !tok.startsWith('-')) {
      if (tok.toLowerCase() === 'acp') hasAcpSubcommand = true;
      continue;
    }
    if (pastDoubleDash) continue;

    const eqIdx = tok.indexOf('=');
    const flag = (eqIdx >= 0 ? tok.slice(0, eqIdx) : tok).toLowerCase();
    const inlineVal = eqIdx >= 0 ? tok.slice(eqIdx + 1) : null;

    if (flag === '--acp' || (eqIdx >= 0 && (flag === '--mode' || flag === '--transport' || flag === '--protocol') && inlineVal?.toLowerCase() === 'acp')) {
      hasAcpFlag = true;
      continue;
    }
    if (flag === '--mode' || flag === '--transport' || flag === '--protocol') {
      if (i + 1 < tokens.length && tokens[i + 1].value.toLowerCase() === 'acp') {
        hasAcpFlag = true;
        i++;
      }
      continue;
    }

    if (flag === '--gemini-dir' || flag === '--gemini_dir') {
      if (inlineVal !== null) {
        const res = consumeFlagValue(i, inlineVal, tokObj.quoted);
        geminiDir = res.val;
        i = res.nextIndex;
      } else if (i + 1 < tokens.length && !tokens[i + 1].value.startsWith('-')) {
        const nextTok = tokens[++i];
        const res = consumeFlagValue(i, nextTok.value, nextTok.quoted);
        geminiDir = res.val;
        i = res.nextIndex;
      }
      continue;
    }

    if (flag === '--app-data-dir' || flag === '--app_data_dir') {
      if (inlineVal !== null) {
        const res = consumeFlagValue(i, inlineVal, tokObj.quoted);
        appDataDir = res.val;
        i = res.nextIndex;
      } else if (i + 1 < tokens.length && !tokens[i + 1].value.startsWith('-')) {
        const nextTok = tokens[++i];
        const res = consumeFlagValue(i, nextTok.value, nextTok.quoted);
        appDataDir = res.val;
        i = res.nextIndex;
      }
      continue;
    }
  }

  const hasAcpHint = hasAcpSubcommand || hasAcpFlag || /(?:^|[\\/_.-])acp(?:$|[\\/_.-])/i.test(appDataDir);
  if (isAgyCli && !hasAcpSubcommand) return null;
  if (isLangServer && !hasAcpHint && !(geminiDir && appDataDir)) return null;
  if (!appDataDir) return null;
  if (CONTROL_CHARS_RE.test(appDataDir) || WIN_DEV_NS_RE.test(appDataDir)) return null;
  if (geminiDir && (CONTROL_CHARS_RE.test(geminiDir) || WIN_DEV_NS_RE.test(geminiDir))) return null;

  const pathMod = platform === 'win32' ? win32 : posix;
  const expandedAppDataDir = expandLeadingTilde(appDataDir, home, pathMod);
  const expandedGeminiDir = geminiDir ? expandLeadingTilde(geminiDir, home, pathMod) : '';

  let dataDir = '';
  if (isPlatformAbsolute(expandedAppDataDir, platform)) {
    dataDir = pathMod.resolve(expandedAppDataDir);
  } else if (expandedGeminiDir && isPlatformAbsolute(expandedGeminiDir, platform)) {
    dataDir = pathMod.resolve(expandedGeminiDir, expandedAppDataDir);
  }
  if (!dataDir) return null;

  const { source, label } = classifyAcpClient(dataDir);
  return { dataDir, source, label };
}

export function scanRunningAcpProcesses({
  platform = process.platform,
  home = homedir(),
  execFileFn = null,
  now = Date.now(),
  force = false
} = {}) {
  const runner = typeof execFileFn === 'function' ? execFileFn : execFileSync;
  const nowMs = Number.isFinite(now) ? now : Date.now();
  if (
    !force &&
    processScanCache &&
    processScanCache.platform === platform &&
    processScanCache.home === home &&
    processScanCache.runner === runner &&
    nowMs >= processScanCache.at &&
    nowMs - processScanCache.at < PROCESS_SCAN_TTL_MS
  ) {
    return processScanCache.results.map(item => ({ ...item }));
  }

  let output = '';
  try {
    const file = platform === 'win32' ? 'powershell.exe' : '/bin/ps';
    const args = platform === 'win32'
      ? [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          "Get-CimInstance Win32_Process -Filter \"CommandLine LIKE '%agy%' OR CommandLine LIKE '%antigravity%' OR CommandLine LIKE '%language_server%'\" | ForEach-Object { $_.CommandLine }"
        ]
      : ['-axww', '-o', 'args='];
    const raw = runner(file, args, {
      encoding: 'utf8',
      timeout: PROCESS_SCAN_TIMEOUT_MS,
      maxBuffer: PROCESS_SCAN_MAX_BUFFER,
      windowsHide: true,
      shell: false
    });
    output = Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw || '');
  } catch {
    output = '';
  }

  const seen = new Set();
  const results = [];
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parsed = parseAcpProcessCommandLine(trimmed, { home, platform });
    if (!parsed) continue;
    const key = usageDirKey(parsed.dataDir, platform);
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(parsed);
  }

  processScanCache = { at: nowMs, platform, home, runner, results };
  return results.map(item => ({ ...item }));
}

function rememberEmailCache(key, entry) {
  emailFileCache.delete(key);
  if (emailFileCache.size >= MAX_EMAIL_CACHE_ENTRIES) {
    emailFileCache.delete(emailFileCache.keys().next().value);
  }
  emailFileCache.set(key, entry);
}

export function readExternalAcpEmail(acpDir, { force = false } = {}) {
  if (typeof acpDir !== 'string' || !acpDir.trim()) return '';
  const resolvedDir = resolve(acpDir.trim());
  const dirCanon = canonicalPathIdentity(resolvedDir).canonPath;

  for (const fileName of TOKEN_FILE_NAMES) {
    const tokenPath = join(resolvedDir, fileName);
    let st;
    try {
      st = lstatSync(tokenPath);
    } catch {
      continue;
    }
    if (!st || !st.isFile() || st.isSymbolicLink() || st.size <= 0 || st.size > MAX_TOKEN_FILE_BYTES) {
      continue;
    }

    const cacheKey = `${dirCanon}\0${fileName}`;
    const cached = !force ? emailFileCache.get(cacheKey) : null;
    if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
      if (cached.email) return cached.email;
      continue;
    }

    let email = '';
    let buf = null;
    try {
      buf = readFileSync(tokenPath);
      if (Buffer.isBuffer(buf) && buf.length > 0 && buf.length <= MAX_TOKEN_FILE_BYTES) {
        const meta = extractOAuthMeta(buf);
        email = typeof meta?.email === 'string' ? meta.email : '';
      }
    } catch {
      email = '';
    } finally {
      if (Buffer.isBuffer(buf)) buf.fill(0);
    }

    rememberEmailCache(cacheKey, { mtimeMs: st.mtimeMs, size: st.size, email });
    if (email) return email;
  }

  return '';
}

export function readOrcaAntigravityEmail({ force = false, env = process.env, platform = process.platform, spawnFn = spawnSync } = {}) {
  const now = Date.now();
  const configuredCmd = typeof env?.ORCA_CLI_COMMAND === 'string' && env.ORCA_CLI_COMMAND.trim() && !CONTROL_CHARS_RE.test(env.ORCA_CLI_COMMAND)
    ? env.ORCA_CLI_COMMAND.trim()
    : '';
  const cmds = configuredCmd
    ? [configuredCmd]
    : [
        platform === 'linux' ? 'orca-ide' : 'orca',
        ...(platform === 'win32'
          ? [join(env?.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'Programs', 'orca', 'resources', 'bin', 'orca.exe')]
          : []),
        ...(platform === 'darwin'
          ? [posix.join('/', 'Applications', 'Orca.app', 'Contents', 'Resources', 'bin', 'orca')]
          : [])
      ];
  const cmdKey = JSON.stringify([platform, cmds, env?.PATH ?? env?.Path, env?.ORCA_ANTIGRAVITY_DATA_DIR,
    env?.HOME, env?.USERPROFILE, env?.APPDATA, env?.XDG_CONFIG_HOME]);
  const cacheTtl = orcaEmailCache?.email ? ORCA_EMAIL_CACHE_TTL_MS : ORCA_EMAIL_FAIL_CACHE_TTL_MS;
  if (!force && orcaEmailCache?.spawnFn === spawnFn && orcaEmailCache.cmdKey === cmdKey && now - orcaEmailCache.at < cacheTtl) {
    return orcaEmailCache.email;
  }
  let email = '';
  for (const cmd of cmds) {
    try {
      const res = spawnFn(cmd, ['account', 'list', '--json'], {
        timeout: ORCA_CLI_TIMEOUT_MS,
        windowsHide: true,
        encoding: 'utf8',
        maxBuffer: 512 * 1024,
        env
      });
      if (res?.error?.code === 'ENOENT') continue;
      if (res?.error || res?.status !== 0) break;
      if (typeof res.stdout === 'string' && res.stdout.trim()) {
        const parsed = JSON.parse(res.stdout);
        const ag = parsed?.result?.antigravity || parsed?.antigravity || null;
        let rawEmail = ag?.currentAccount?.email;
        if (!rawEmail && Array.isArray(ag?.accounts) && ag.accounts.length > 0) {
          const activeId = ag.activeAccountId || ag.selectedAccountId || '';
          const matched = activeId
            ? ag.accounts.find(a => a && (a.id === activeId || a.accountId === activeId))
            : ag.accounts.find(a => a && (a.active === true || a.isActive === true));
          rawEmail = matched?.email || (ag.accounts.length === 1 ? ag.accounts[0]?.email : '');
        }
        const clean = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
        if (clean && clean.includes('@') && !/\s/.test(clean) && !CONTROL_CHARS_RE.test(clean)) {
          email = clean;
        }
      }
      break;
    } catch {
      email = '';
      break;
    }
  }
  orcaEmailCache = { at: Date.now(), email, cmdKey, spawnFn };
  return email;
}

function resolveRegistryFilePath(primaryDataDir) {
  if (typeof primaryDataDir !== 'string' || !primaryDataDir.trim()) return '';
  const resolved = resolve(primaryDataDir.trim());
  if (
    basename(resolved).toLowerCase() === 'agy-powertools' &&
    basename(dirname(resolved)).toLowerCase() === 'plugin_data'
  ) {
    return join(resolved, 'discovered-acp-dirs.json');
  }
  return join(resolved, 'plugin_data', 'agy-powertools', 'discovered-acp-dirs.json');
}

function sanitizeRegistryEntries(rawEntries, { home = homedir() } = {}) {
  if (!Array.isArray(rawEntries)) return [];
  const byKey = new Map();
  for (const item of rawEntries) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rawDir = typeof item.dataDir === 'string' ? item.dataDir.trim() : '';
    if (!rawDir || rawDir.length > 512 || CONTROL_CHARS_RE.test(rawDir) || WIN_DEV_NS_RE.test(rawDir)) continue;
    const expanded = expandLeadingTilde(rawDir, home);
    if (!isAbsolute(expanded)) continue;
    const dataDir = resolve(expanded);
    const classified = classifyAcpClient(dataDir);
    const source = isExternalAcpSource(item.source) ? item.source : classified.source;
    const rawLabel = typeof item.label === 'string' ? item.label.replace(CONTROL_CHARS_RE, '').trim().slice(0, 64) : '';
    const label = rawLabel || classified.label;
    const discoveredAtMs = Number.isFinite(item.discoveredAtMs) && item.discoveredAtMs > 0 ? Math.floor(item.discoveredAtMs) : 0;
    const lastSeenAtMs = Number.isFinite(item.lastSeenAtMs) && item.lastSeenAtMs > 0 ? Math.floor(item.lastSeenAtMs) : discoveredAtMs;
    const key = usageDirKey(dataDir);
    const existing = byKey.get(key);
    if (!existing || lastSeenAtMs >= existing.lastSeenAtMs) {
      byKey.set(key, {
        dataDir,
        source,
        label,
        discoveredAtMs: existing?.discoveredAtMs ? Math.min(existing.discoveredAtMs, discoveredAtMs || existing.discoveredAtMs) : discoveredAtMs,
        lastSeenAtMs
      });
    }
  }
  return [...byKey.values()]
    .sort((a, b) => (b.lastSeenAtMs || 0) - (a.lastSeenAtMs || 0) || a.dataDir.localeCompare(b.dataDir))
    .slice(0, MAX_REGISTRY_ENTRIES);
}

export function loadDiscoveredAcpRegistry(primaryDataDir) {
  const filePath = resolveRegistryFilePath(primaryDataDir);
  if (!filePath) return [];
  try {
    const st = lstatSync(filePath);
    if (!st.isFile() || st.isSymbolicLink() || st.size <= 0 || st.size > MAX_REGISTRY_BYTES) return [];
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    const rawEntries = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.entries) ? parsed.entries : []);
    return sanitizeRegistryEntries(rawEntries);
  } catch {
    return [];
  }
}

export function saveDiscoveredAcpRegistry(primaryDataDir, entries = []) {
  const filePath = resolveRegistryFilePath(primaryDataDir);
  const clean = sanitizeRegistryEntries(entries);
  if (!filePath) return clean;
  try {
    atomicWriteJson(filePath, { version: 1, entries: clean }, { mode: 0o600, dirMode: 0o700 });
  } catch { /* Read-only primary dir stays non-fatal. */ }
  return clean;
}

export function isT3AcpEnabled(options = {}) {
  const enabled = options?.includeExternalAcp === true ||
    options?.includeT3Acp === true ||
    (options?.includeT3Acp === undefined && options?.includeT3 === true);
  if (!enabled) return false;
  if (options?.t3Home === false || options?.t3Home === null) return false;
  if (typeof options?.t3Home === 'string') return Boolean(options.t3Home.trim());
  const env = options?.env || process.env;
  if (typeof env?.T3CODE_HOME === 'string') return Boolean(env.T3CODE_HOME.trim());
  return true;
}

export function isOrcaAcpEnabled(options = {}) {
  const enabled = options?.includeExternalAcp === true ||
    options?.includeOrcaAcp === true ||
    (options?.includeOrcaAcp === undefined && options?.includeOrca === true);
  if (!enabled) return false;
  if (options?.orcaDataDir === false || options?.orcaDataDir === null) return false;
  if (typeof options?.orcaDataDir === 'string') return Boolean(options.orcaDataDir.trim());
  const env = options?.env || process.env;
  if (typeof env?.ORCA_ANTIGRAVITY_DATA_DIR === 'string') return Boolean(env.ORCA_ANTIGRAVITY_DATA_DIR.trim());
  return true;
}

function discoverT3PresetDirs(resolvedPrimaryDir, options = {}) {
  if (!isT3AcpEnabled(options)) return [];
  const env = options?.env || process.env;
  const home = options?.home || homedir();
  let t3Home = '';
  if (typeof options?.t3Home === 'string') {
    t3Home = options.t3Home.trim();
  } else if (typeof env?.T3CODE_HOME === 'string') {
    t3Home = env.T3CODE_HOME.trim();
  } else if (
    basename(resolvedPrimaryDir).toLowerCase() === DESKTOP_APP_DIR_NAME &&
    basename(dirname(resolvedPrimaryDir)).toLowerCase() === GEMINI_DIR_NAME
  ) {
    t3Home = join(dirname(dirname(resolvedPrimaryDir)), T3_DIR_NAME);
  }
  if (!t3Home) return [];
  const profilesDir = join(resolve(expandLeadingTilde(t3Home, home)), 'userdata', 'providers', 'antigravity');
  let entries = [];
  try {
    entries = readdirSync(profilesDir, { withFileTypes: true });
  } catch {
    return [];
  }
  const discovered = [];
  const seenCanon = new Set();
  const seenDevIno = new Set();
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const profileDir = join(profilesDir, entry.name);
    const acpDir = resolve(join(profileDir, T3_ACP_DIR_NAME));
    const convDir = join(acpDir, 'conversations');
    const acpId = canonicalPathIdentity(acpDir);
    if (!acpId.isDirectory) continue;
    const convId = canonicalPathIdentity(convDir);
    if (!convId.isDirectory) continue;
    if (seenCanon.has(acpId.canonPath) || (acpId.devIno && seenDevIno.has(acpId.devIno))) continue;
    seenCanon.add(acpId.canonPath);
    if (acpId.devIno) seenDevIno.add(acpId.devIno);
    discovered.push(acpDir);
  }
  return discovered;
}

function discoverOrcaPresetDirs(resolvedPrimaryDir, options = {}, legacyOnly = false) {
  if (!isOrcaAcpEnabled(options)) return [];
  const env = options?.env || process.env;
  const home = options?.home || homedir();
  let explicitCandidate = '';
  let orcaBaseDir = '';
  if (typeof options?.orcaDataDir === 'string') {
    explicitCandidate = options.orcaDataDir.trim();
  } else if (typeof env?.ORCA_ANTIGRAVITY_DATA_DIR === 'string') {
    explicitCandidate = env.ORCA_ANTIGRAVITY_DATA_DIR.trim();
  } else if (
    basename(resolvedPrimaryDir).toLowerCase() === DESKTOP_APP_DIR_NAME &&
    basename(dirname(resolvedPrimaryDir)).toLowerCase() === GEMINI_DIR_NAME
  ) {
    const inferredHome = dirname(dirname(resolvedPrimaryDir));
    const platform = options?.platform || process.platform;
    const sameAsRealHome = usageDirKey(resolve(inferredHome)) === usageDirKey(resolve(home));
    const base = platform === 'win32'
      ? ((sameAsRealHome && env?.APPDATA) || join(inferredHome, 'AppData', 'Roaming'))
      : platform === 'darwin'
        ? join(inferredHome, 'Library', 'Application Support')
        : ((sameAsRealHome && env?.XDG_CONFIG_HOME) || join(inferredHome, '.config'));
    orcaBaseDir = join(base, ORCA_APP_DIR_NAME);
  }
  const candidates = [];
  if (explicitCandidate) {
    candidates.push(resolve(expandLeadingTilde(explicitCandidate, home)));
  } else if (orcaBaseDir) {
    candidates.push(resolve(join(orcaBaseDir, ...ORCA_ACP_REL_PARTS)));
    const sessionsRoot = resolve(join(orcaBaseDir, ORCA_SESSIONS_DIR_NAME));
    try {
      const entries = !legacyOnly && lstatSync(sessionsRoot).isDirectory() ? readdirSync(sessionsRoot, { withFileTypes: true }) : [];
      for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
        if (!entry.isDirectory() || !/^[a-f0-9]{32}$/i.test(entry.name)) continue;
        const session = join(sessionsRoot, entry.name);
        try {
          if (lstatSync(join(session, 'conversations')).isDirectory()) candidates.push(session);
        } catch { continue; }
      }
    } catch { /* Missing modern Orca agy-sessions directory is non-fatal. */ }
  }
  const discovered = [];
  const seenCanon = new Set();
  const seenDevIno = new Set();
  for (const acpDir of candidates) {
    const acpId = canonicalPathIdentity(acpDir);
    if (!acpId.isDirectory) continue;
    const convId = canonicalPathIdentity(join(acpDir, 'conversations'));
    if (!convId.isDirectory) continue;
    if (seenCanon.has(acpId.canonPath) || (acpId.devIno && seenDevIno.has(acpId.devIno))) continue;
    seenCanon.add(acpId.canonPath);
    if (acpId.devIno) seenDevIno.add(acpId.devIno);
    discovered.push(acpDir);
  }
  return discovered;
}

function resolveExcludedIdentities(resolvedPrimaryDir, options = {}) {
  const env = options?.env || process.env;
  const excludedCanon = new Set();
  const excludedDevIno = new Set();
  const addExclude = dirPath => {
    if (!dirPath) return;
    const ident = canonicalPathIdentity(dirPath);
    if (ident.canonPath) excludedCanon.add(ident.canonPath);
    if (ident.devIno) excludedDevIno.add(ident.devIno);
  };
  addExclude(resolvedPrimaryDir);
  const configuredCliDir = typeof options?.cliDataDir === 'string' ? options.cliDataDir : env?.ANTIGRAVITY_CLI_DATA_DIR;
  const cliDir = typeof configuredCliDir === 'string'
    ? (configuredCliDir.trim() ? resolve(configuredCliDir.trim()) : '')
    : (basename(resolvedPrimaryDir).toLowerCase() === DESKTOP_APP_DIR_NAME
        ? join(dirname(resolvedPrimaryDir), CLI_APP_DIR_NAME)
        : '');
  if (cliDir) addExclude(cliDir);
  return { excludedCanon, excludedDevIno };
}

function validateAcpDirectory(rawDir, { home = homedir(), rejectTraversal = false } = {}) {
  if (typeof rawDir !== 'string') return null;
  const trimmed = rawDir.trim();
  if (!trimmed || trimmed.length > 512 || CONTROL_CHARS_RE.test(trimmed) || WIN_DEV_NS_RE.test(trimmed)) return null;
  if (rejectTraversal && trimmed.split(/[\\/]+/).includes('..')) return null;
  const expanded = expandLeadingTilde(trimmed, home);
  if (!isAbsolute(expanded)) return null;
  const resolvedDir = resolve(expanded);
  const acpId = canonicalPathIdentity(resolvedDir);
  if (!acpId.isDirectory) return null;
  const convId = canonicalPathIdentity(join(resolvedDir, 'conversations'));
  if (!convId.isDirectory) return null;
  return { dataDir: resolvedDir, ident: acpId };
}

export function discoverExternalAcpSources(primaryAppDataDir, options = {}) {
  const resolvedPrimaryDir = typeof primaryAppDataDir === 'string' && primaryAppDataDir.trim()
    ? resolve(primaryAppDataDir.trim())
    : '';
  const includeExternalAcp = options?.includeExternalAcp === true;
  const t3Enabled = isT3AcpEnabled(options);
  const orcaEnabled = isOrcaAcpEnabled(options);
  const rawExtraDirs = Array.isArray(options?.extraAcpDirs) ? options.extraAcpDirs.slice(0, MAX_EXTRA_ACP_DIRS) : [];
  const hasExtraDirs = rawExtraDirs.length > 0;

  if (!includeExternalAcp && !t3Enabled && !orcaEnabled && !hasExtraDirs) {
    return [];
  }

  const env = options?.env || process.env;
  const platform = options?.platform || process.platform;
  const home = options?.home || homedir();
  const nowMs = Number.isFinite(options?.now) ? options.now : Date.now();
  const { excludedCanon, excludedDevIno } = resolvedPrimaryDir
    ? resolveExcludedIdentities(resolvedPrimaryDir, options)
    : { excludedCanon: new Set(), excludedDevIno: new Set() };
  const isExcluded = ident => excludedCanon.has(ident.canonPath) || (ident.devIno && excludedDevIno.has(ident.devIno));
  const realHome = resolve(homedir());
  const realTmp = resolve(tmpdir());
  const realTmpCanon = canonicalPathIdentity(realTmp).canonPath;
  const primaryCanon = resolvedPrimaryDir ? canonicalPathIdentity(resolvedPrimaryDir).canonPath : '';
  const primaryUnderRealHome = Boolean(
    resolvedPrimaryDir &&
    isPathInsideDir(resolvedPrimaryDir, realHome, platform) &&
    !isPathInsideDir(resolvedPrimaryDir, realTmp, platform) &&
    (!realTmpCanon || !isPathInsideDir(primaryCanon, realTmpCanon, platform))
  );

  const candidates = [];

  // Layer 1: Running process discovery + persisted registry (only when includeExternalAcp is enabled).
  let registryEntries = [];
  if (includeExternalAcp) {
    registryEntries = resolvedPrimaryDir ? loadDiscoveredAcpRegistry(resolvedPrimaryDir) : [];
    const hasInjectedExec = typeof options?.execFileFn === 'function';
    const shouldScanProcesses = options?.scanProcesses === true ||
      (options?.scanProcesses !== false && (hasInjectedExec || primaryUnderRealHome));

    if (shouldScanProcesses) {
      const procHits = scanRunningAcpProcesses({
        platform,
        home,
        execFileFn: options?.execFileFn,
        now: nowMs,
        force: options?.forceProcessScan === true
      });
      const registryByCanon = new Map(registryEntries.map(entry => [canonicalPathIdentity(entry.dataDir).canonPath, entry]));
      let registryDirty = false;
      for (const hit of procHits) {
        const validated = validateAcpDirectory(hit.dataDir, { home });
        if (!validated || isExcluded(validated.ident)) continue;
        candidates.push({
          dataDir: validated.dataDir,
          ident: validated.ident,
          source: hit.source,
          label: hit.label,
          origin: 'process'
        });
        const canonKey = validated.ident.canonPath;
        const existing = registryByCanon.get(canonKey);
        if (!existing || existing.source !== hit.source || existing.label !== hit.label) {
          registryByCanon.set(canonKey, {
            dataDir: validated.dataDir,
            source: hit.source,
            label: hit.label,
            discoveredAtMs: existing?.discoveredAtMs || nowMs,
            lastSeenAtMs: nowMs
          });
          registryDirty = true;
        }
      }
      if (registryDirty && resolvedPrimaryDir && options?.persistRegistry !== false) {
        registryEntries = saveDiscoveredAcpRegistry(resolvedPrimaryDir, [...registryByCanon.values()]);
      }
    }
  }

  // Layer 2: Built-in presets (T3 Code & Orca).
  if (t3Enabled && resolvedPrimaryDir) {
    for (const t3Dir of discoverT3PresetDirs(resolvedPrimaryDir, options)) {
      const ident = canonicalPathIdentity(t3Dir);
      candidates.push({
        dataDir: t3Dir,
        ident,
        source: 't3',
        label: 'T3 Code',
        origin: 'preset'
      });
    }
  }
  if (orcaEnabled && resolvedPrimaryDir) {
    for (const orcaDir of discoverOrcaPresetDirs(resolvedPrimaryDir, options)) {
      const ident = canonicalPathIdentity(orcaDir);
      candidates.push({
        dataDir: orcaDir,
        ident,
        source: 'orca',
        label: 'Orca',
        origin: 'preset'
      });
    }
  }

  // Persisted registry entries (remembered after external ACP clients exit).
  if (includeExternalAcp) {
    for (const entry of registryEntries) {
      const validated = validateAcpDirectory(entry.dataDir, { home });
      if (!validated) continue;
      candidates.push({
        dataDir: validated.dataDir,
        ident: validated.ident,
        source: entry.source,
        label: entry.label,
        origin: 'registry'
      });
    }
  }

  // Layer 3: User-added extraAcpDirs.
  if (includeExternalAcp || hasExtraDirs) {
    for (const rawDir of rawExtraDirs) {
      const validated = validateAcpDirectory(rawDir, { home, rejectTraversal: true });
      if (!validated) continue;
      const classified = classifyAcpClient(validated.dataDir);
      candidates.push({
        dataDir: validated.dataDir,
        ident: validated.ident,
        source: classified.source,
        label: classified.label,
        origin: 'manual'
      });
    }
  }

  const disabledIds = new Set(
    Array.isArray(options?.disabledAcpSourceIds)
      ? options.disabledAcpSourceIds.map(id => (typeof id === 'string' ? id.trim() : '')).filter(Boolean)
      : []
  );
  const quotaEmailsMap = options?.externalAcpQuotaEmails && typeof options.externalAcpQuotaEmails === 'object' && !Array.isArray(options.externalAcpQuotaEmails)
    ? options.externalAcpQuotaEmails
    : {};
  const shouldReadEmail = options?.readExternalAcpEmail !== false;
  const forceEmailRead = options?.force === true;
  const orcaEmailFn = typeof options?.orcaEmailFn === 'function' ? options.orcaEmailFn : null;
  const allowHostOrcaCli = options?.readOrcaCliEmail !== false && Boolean(
    orcaEmailFn ||
    options?.readOrcaCliEmail === true ||
    (typeof env?.ORCA_CLI_COMMAND === 'string' && env.ORCA_CLI_COMMAND.trim()) ||
    primaryUnderRealHome
  );
  const [hostOrcaDir] = allowHostOrcaCli && shouldReadEmail && candidates.some(candidate => candidate.source === 'orca')
    ? discoverOrcaPresetDirs(join(home, GEMINI_DIR_NAME, DESKTOP_APP_DIR_NAME), {
        ...options, orcaDataDir: undefined, includeOrcaAcp: true
      }, true)
    : [];
  const hostOrcaId = hostOrcaDir && basename(dirname(hostOrcaDir)) !== ORCA_SESSIONS_DIR_NAME
    ? canonicalPathIdentity(hostOrcaDir) : null;

  const seenCanon = new Set();
  const seenDevIno = new Set();
  const results = [];

  for (const candidate of candidates) {
    const { dataDir, ident, source, label, origin } = candidate;
    if (!ident?.isDirectory || isExcluded(ident)) continue;
    if (seenCanon.has(ident.canonPath) || (ident.devIno && seenDevIno.has(ident.devIno))) continue;
    seenCanon.add(ident.canonPath);
    if (ident.devIno) seenDevIno.add(ident.devIno);

    const id = stableAcpSourceId(ident.canonPath);
    const enabled = !disabledIds.has(id);
    let detectedEmail = shouldReadEmail ? readExternalAcpEmail(dataDir, { force: forceEmailRead }) : '';
    const matchesHostOrca = source === 'orca' && hostOrcaId &&
      (ident.canonPath === hostOrcaId.canonPath || (ident.devIno && ident.devIno === hostOrcaId.devIno));
    if (!detectedEmail && matchesHostOrca) {
      detectedEmail = orcaEmailFn
        ? String(orcaEmailFn({ dataDir, force: forceEmailRead, env, platform }) || '').trim().toLowerCase()
        : readOrcaAntigravityEmail({ force: forceEmailRead, env, platform });
    }
    const rawOverride = typeof quotaEmailsMap[id] === 'string' ? quotaEmailsMap[id].trim().toLowerCase() : '';
    const quotaOverride = rawOverride === '__none__'
      ? '__none__'
      : (rawOverride && rawOverride.includes('@') && !/\s/.test(rawOverride) && !CONTROL_CHARS_RE.test(rawOverride) ? rawOverride : '');
    const accountEmail = quotaOverride === '__none__' ? '' : (quotaOverride || detectedEmail);

    results.push({
      id,
      dataDir,
      canonPath: ident.canonPath,
      source,
      label,
      origin,
      detectedEmail,
      accountEmail,
      quotaOverride,
      enabled
    });
  }

  return results;
}

export function clearAcpDiscoveryCaches() {
  processScanCache = null;
  orcaEmailCache = null;
  emailFileCache.clear();
}

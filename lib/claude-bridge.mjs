import { spawn, execFile } from 'node:child_process';
import { accessSync, constants, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { estimateModelContextWindow, parseContextWindowInput } from './model-context.mjs';
import { consumePendingSteeringMessages, STEER_WAIT_POLL_MS } from './external-steering.mjs';
import { resolveChildProxyEnv } from './proxy.mjs';
import { manageWorkerTermination } from './worker-process.mjs';

const execFileAsync = promisify(execFile);

export const CLAUDE_BINARY_CACHE_TTL_MS = 120_000;
export const CLAUDE_MIN_PERMISSION_PROMPTS_VERSION = '2.1.259';
export const CLAUDE_EFFORTS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
export const MAX_NDJSON_LINE = 16 * 1024 * 1024;

const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u;
const SEMVER_CAPTURE_RE = /\bv?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?\b/;
const PERMISSION_RANK = Object.freeze({
  'read-only': 0,
  'workspace-write': 1,
  'workspace-exec': 2,
  'full-access': 3
});
const PERMISSION_ARGS = Object.freeze({
  'read-only': ['--permission-mode', 'plan', '--disallowedTools', 'Bash', 'Edit', 'Write', 'NotebookEdit'],
  'workspace-write': ['--permission-mode', 'acceptEdits', '--disallowedTools', 'Bash'],
  'workspace-exec': ['--permission-mode', 'acceptEdits', '--permission-prompts', 'none'],
  'full-access': ['--dangerously-skip-permissions']
});
const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
const CLAUDE_MAX_THINKING_CHARS = 24 * 1024;
const CLAUDE_MAX_STEP_TEXT_CHARS = 64 * 1024;
const CLAUDE_MAX_TOOL_OUTPUT_CHARS = 12 * 1024;
const CLAUDE_MAX_TOOL_ARG_CHARS = 4096;
const MAX_DIAGNOSTIC = 4000;
const STEER_RESULT_GRACE_MS = 1500;
const PROBE_TIMEOUT_MS = 2500;
const MIN_PERMISSION_PROMPTS_SEMVER = parseClaudeSemver(CLAUDE_MIN_PERMISSION_PROMPTS_VERSION);

let binaryCache;

export function parseClaudeSemver(raw) {
  if (typeof raw !== 'string') return null;
  const match = SEMVER_CAPTURE_RE.exec(raw);
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) {
    return null;
  }
  const prerelease = match[4] || '';
  const version = prerelease ? `${major}.${minor}.${patch}-${prerelease}` : `${major}.${minor}.${patch}`;
  return { major, minor, patch, prerelease, version };
}

function comparePrerelease(a, b) {
  if (a === b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  const aParts = a.split('.');
  const bParts = b.split('.');
  const len = Math.max(aParts.length, bParts.length);
  for (let i = 0; i < len; i++) {
    if (i >= aParts.length) return -1;
    if (i >= bParts.length) return 1;
    const ap = aParts[i];
    const bp = bParts[i];
    if (ap === bp) continue;
    const aNum = /^\d+$/.test(ap);
    const bNum = /^\d+$/.test(bp);
    if (aNum && bNum) return Number(ap) < Number(bp) ? -1 : 1;
    if (aNum) return -1;
    if (bNum) return 1;
    return ap < bp ? -1 : 1;
  }
  return 0;
}

export function compareClaudeSemver(a, b) {
  const pa = typeof a === 'object' && a !== null ? a : parseClaudeSemver(a);
  const pb = typeof b === 'object' && b !== null ? b : parseClaudeSemver(b);
  if (!pa || !pb) return null;
  if (pa.major !== pb.major) return pa.major < pb.major ? -1 : 1;
  if (pa.minor !== pb.minor) return pa.minor < pb.minor ? -1 : 1;
  if (pa.patch !== pb.patch) return pa.patch < pb.patch ? -1 : 1;
  return comparePrerelease(pa.prerelease, pb.prerelease);
}

export function supportsClaudePermissionPromptsNone(version) {
  const cmp = compareClaudeSemver(version, MIN_PERMISSION_PROMPTS_SEMVER);
  return cmp !== null && cmp >= 0;
}

export function isValidClaudeModel(model) {
  return typeof model === 'string' && model.length <= 200 && Boolean(model.trim())
    && !model.trimStart().startsWith('-') && !CONTROL_CHARS.test(model);
}

export function isValidClaudeEffort(effort) {
  return typeof effort === 'string' && CLAUDE_EFFORTS.includes(effort.trim());
}

export function isValidClaudeSessionId(sessionId) {
  return typeof sessionId === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(sessionId)
    && !CONTROL_CHARS.test(sessionId);
}

export function buildClaudeChildEnv(baseEnv = process.env) {
  const env = {};
  for (const [key, value] of Object.entries(baseEnv || {})) {
    if (value === undefined || value === null) continue;
    const upper = key.toUpperCase();
    if (upper === 'CLAUDECODE' || upper === 'CLAUDE_CODE_ENTRYPOINT' || upper === 'NO_COLOR') continue;
    env[key] = String(value);
  }
  env.NO_COLOR = '1';
  return env;
}

export function clearClaudeCaches() {
  binaryCache = undefined;
}

function defaultIsRunnable(file) {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

function defaultIsExistingFile(file) {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

function claudeInvocation(binPath, env, {
  platform = process.platform,
  isRunnableFn = defaultIsRunnable,
  isExistingFileFn = defaultIsExistingFile
} = {}) {
  if (platform !== 'win32' || !/\.cmd$/i.test(binPath)) {
    return { command: binPath, prefixArgs: [], env };
  }
  // npm's batch shim points to a native executable in current packages and
  // cli.js in older packages. Run the entry directly with shell disabled.
  const npmPackage = join(dirname(binPath), 'node_modules', '@anthropic-ai', 'claude-code');
  const executable = join(npmPackage, 'bin', 'claude.exe');
  if (isRunnableFn(executable)) return { command: executable, prefixArgs: [], env };
  const cliJs = join(npmPackage, 'cli.js');
  if (isExistingFileFn(cliJs)) {
    return {
      command: process.execPath,
      prefixArgs: [cliJs],
      env: { ...env, ELECTRON_RUN_AS_NODE: '1' }
    };
  }
  return {
    command: process.execPath,
    prefixArgs: [cliJs],
    env: { ...env, ELECTRON_RUN_AS_NODE: '1' }
  };
}

function makeUnavailableResult() {
  return {
    available: false,
    path: '',
    version: '',
    source: '',
    fromPath: false,
    capabilities: { permissionPromptsNone: false }
  };
}

async function probeBinaryVersion(binPath, env, {
  platform = process.platform,
  execFileFn = execFileAsync,
  isRunnableFn = defaultIsRunnable,
  isExistingFileFn = defaultIsExistingFile,
  timeout = PROBE_TIMEOUT_MS
} = {}) {
  const { command, prefixArgs, env: invocationEnv } = claudeInvocation(binPath, env, {
    platform,
    isRunnableFn,
    isExistingFileFn
  });
  const res = await execFileFn(command, [...prefixArgs, '--version'], {
    shell: false,
    windowsHide: true,
    env: invocationEnv,
    timeout,
    maxBuffer: 64 * 1024
  });
  const stdout = typeof res === 'string' ? res : `${res?.stdout || ''}\n${res?.stderr || ''}`;
  const parsed = parseClaudeSemver(stdout);
  return parsed ? parsed.version : '';
}

export async function detectClaudeBinary({
  home = homedir(),
  env = process.env,
  force = false,
  platform = process.platform,
  isRunnableFn = defaultIsRunnable,
  isExistingFileFn = defaultIsExistingFile,
  execFileFn = execFileAsync,
  now = () => Date.now()
} = {}) {
  const windows = platform === 'win32';
  const pathEnv = env?.PATH ?? (windows ? Object.entries(env || {}).find(([key]) => key.toUpperCase() === 'PATH')?.[1] : '') ?? '';
  const appLocal = env?.LOCALAPPDATA || join(home, 'AppData', 'Local');
  const appRoaming = env?.APPDATA || join(home, 'AppData', 'Roaming');
  const candidates = new Map();
  const pathDelimiter = windows ? ';' : delimiter;
  const addDirectory = (dir, fromPath) => {
    const cleanDir = typeof dir === 'string' ? dir.trim() : '';
    if (!cleanDir) return;
    for (const name of (windows ? ['claude.exe', 'claude.cmd'] : ['claude'])) {
      const file = resolve(cleanDir, name);
      const dedupKey = windows ? file.toLowerCase() : file;
      if (!candidates.has(dedupKey)) candidates.set(dedupKey, { file, fromPath });
    }
  };
  for (const directory of String(pathEnv).split(pathDelimiter).filter(Boolean)) addDirectory(directory, true);
  addDirectory(join(home, '.local', 'bin'), false);
  if (windows) {
    addDirectory(join(appLocal, 'Microsoft', 'WinGet', 'Links'), false);
    addDirectory(join(appLocal, 'Programs', 'Claude'), false);
    addDirectory(join(appLocal, 'Claude'), false);
    addDirectory(appLocal, false);
    addDirectory(join(appRoaming, 'npm'), false);
    if (env?.npm_config_prefix) addDirectory(env.npm_config_prefix, false);
  } else {
    addDirectory('/opt/homebrew/bin', false);
    addDirectory('/usr/local/bin', false);
  }

  const key = JSON.stringify([platform, [...candidates.keys()]]);
  if (!force && binaryCache?.key === key && now() < binaryCache.expiresAt) {
    const cached = await binaryCache.result;
    return { ...cached, capabilities: { ...cached.capabilities } };
  }
  const cache = { key, expiresAt: now() + CLAUDE_BINARY_CACHE_TTL_MS };
  cache.result = (async () => {
    const childEnv = buildClaudeChildEnv(env);
    for (const { file, fromPath } of candidates.values()) {
      if (!isRunnableFn(file)) continue;
      try {
        const version = await probeBinaryVersion(file, childEnv, {
          platform,
          execFileFn,
          isRunnableFn,
          isExistingFileFn
        });
        if (version) {
          return {
            available: true,
            path: file,
            version,
            source: 'claude-cli',
            fromPath,
            capabilities: {
              permissionPromptsNone: supportsClaudePermissionPromptsNone(version)
            }
          };
        }
      } catch {
        // A stale shim or nonworking installation can precede a usable binary.
      }
    }
    return makeUnavailableResult();
  })();
  binaryCache = cache;
  const resolved = await cache.result;
  return { ...resolved, capabilities: { ...resolved.capabilities } };
}

const MIN_CLAUDE_COMPACT_WINDOW = 100_000;

function readBooleanEnv(raw) {
  const value = String(raw ?? '').trim().toLowerCase();
  if (value === '1' || value === 'true') return true;
  return value === '0' || value === 'false' ? false : null;
}

// Newer Claude models have a 1M window without the [1m] suffix, unless the user turned it off.
function estimateClaudeContextWindow(model, env) {
  if (readBooleanEnv(env?.CLAUDE_CODE_DISABLE_1M_CONTEXT)) return 200_000;
  const match = /^claude-(fable|opus|sonnet|haiku)-(\d+)(?:-(\d+))?$/.exec(normalizeClaudeModelKey(model));
  if (match) {
    const [, family, major, minor] = match, version = Number(major) * 100 + Number(minor || 0);
    if (version >= { fable: 0, opus: 407, sonnet: 500, haiku: 505 }[family]) return 1_000_000;
  }
  return estimateModelContextWindow(model);
}

const CLAUDE_FAMILY_ALIASES = Object.freeze(['fable', 'opus', 'sonnet', 'haiku']);

function normalizeClaudeModelKey(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/\[[0-9]+[km]\]$/i, '')
    .replace(/-\d{8}$/, '');
}

function parsePositiveCompactWindow(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw === 'number') {
    return Number.isSafeInteger(raw) && raw >= 1024 && raw <= 100_000_000 ? raw : null;
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '0') return null;
  const parsed = parseContextWindowInput(trimmed);
  if (parsed?.mode === 'override' && Number.isSafeInteger(parsed.tokens) && parsed.tokens <= 100_000_000) {
    return parsed.tokens;
  }
  return null;
}

function findClaudeModelFamily(raw) {
  const norm = normalizeClaudeModelKey(raw);
  if (!norm) return '';
  return CLAUDE_FAMILY_ALIASES.find(family => norm === family || norm.includes(`-${family}-`) || norm.endsWith(`-${family}`) || norm.startsWith(`${family}-`)) || '';
}

function matchClaudeModelKey(map, candidates = []) {
  if (!map || typeof map !== 'object') return null;
  const entries = Object.entries(map).filter(([k, v]) => Boolean(k) && v !== undefined && v !== null);
  if (!entries.length) return null;
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || !candidate.trim() || candidate.trim() === 'default') continue;
    const raw = candidate.trim();
    if (Object.hasOwn(map, raw)) return { key: raw, value: map[raw] };
    const lower = raw.toLowerCase();
    const ci = entries.find(([k]) => k.toLowerCase() === lower);
    if (ci) return { key: ci[0], value: ci[1] };
    const norm = normalizeClaudeModelKey(raw);
    if (norm) {
      const nm = entries.find(([k]) => normalizeClaudeModelKey(k) === norm);
      if (nm) return { key: nm[0], value: nm[1] };
    }
    // Only an alias such as "opus" may match by family; a full model ID names one version.
    const family = CLAUDE_FAMILY_ALIASES.find(alias => alias === norm);
    if (family) {
      const famMatches = entries.filter(([k]) => findClaudeModelFamily(k) === family);
      if (famMatches.length === 1) return { key: famMatches[0][0], value: famMatches[0][1] };
    }
  }
  return null;
}

export function readClaudeSettingsPreferences({
  home = homedir(),
  env = process.env,
  readFileFn = readFileSync
} = {}) {
  const prefs = {
    defaultModel: '',
    defaultEffort: '',
    autoCompactEnabled: true,
    autoCompactWindow: null,
    modelSettings: Object.create(null)
  };
  try {
    // Only project non-secret model and auto-compact preferences. Never open authentication files.
    const configDir = (typeof env?.CLAUDE_CONFIG_DIR === 'string' && env.CLAUDE_CONFIG_DIR.trim())
      ? env.CLAUDE_CONFIG_DIR.trim()
      : join(home, '.claude');
    const raw = JSON.parse(String(readFileFn(join(configDir, 'settings.json'), 'utf8') || ''));
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      if (isValidClaudeModel(raw.model)) prefs.defaultModel = raw.model.trim();
      if (isValidClaudeEffort(raw.effortLevel)) prefs.defaultEffort = raw.effortLevel.trim();
      if (raw.autoCompactEnabled === false) prefs.autoCompactEnabled = false;
      prefs.autoCompactWindow = parsePositiveCompactWindow(raw.autoCompactWindow);
      if (raw.modelSettings && typeof raw.modelSettings === 'object' && !Array.isArray(raw.modelSettings)) {
        for (const [modelId, cfg] of Object.entries(raw.modelSettings)) {
          if (!isValidClaudeModel(modelId) || !cfg || typeof cfg !== 'object' || Array.isArray(cfg)) continue;
          const entry = {};
          if (isValidClaudeEffort(cfg.effortLevel)) entry.effortLevel = cfg.effortLevel.trim();
          const win = parsePositiveCompactWindow(cfg.autoCompactWindow);
          if (win !== null) entry.autoCompactWindow = win;
          if (Object.keys(entry).length > 0) prefs.modelSettings[modelId.trim()] = entry;
        }
      }
    }
  } catch {
    // Settings are optional, and Claude may be replacing the file.
  }
  return { ...prefs, modelSettings: { ...prefs.modelSettings } };
}

export function resolveClaudeAutoCompactConfig({
  activeModel = '',
  requestedModel = '',
  maxTokens = 0,
  env = process.env,
  preferences = null
} = {}) {
  // DISABLE_AUTO_COMPACT overrides autoCompactEnabled; DISABLE_COMPACT turns off every kind of compaction.
  const autoFlag = readBooleanEnv(env?.DISABLE_AUTO_COMPACT);
  if (readBooleanEnv(env?.DISABLE_COMPACT) || autoFlag || (autoFlag === null && preferences?.autoCompactEnabled === false)) {
    return { autoCompactTokens: null, autoCompactDisabled: true };
  }
  const envWindow = parsePositiveCompactWindow(env?.CLAUDE_CODE_AUTO_COMPACT_WINDOW);
  // A saved window belongs to one model version, so never borrow it from another model.
  const matched = matchClaudeModelKey(preferences?.modelSettings, [activeModel || requestedModel || preferences?.defaultModel]);
  const configured = envWindow ?? matched?.value?.autoCompactWindow ?? preferences?.autoCompactWindow ?? null;
  // Claude Code treats smaller windows as 100K and caps the window at the model's context window.
  const window = configured === null ? null
    : Math.min(Math.max(configured, MIN_CLAUDE_COMPACT_WINDOW), maxTokens > 0 ? Math.max(maxTokens, 1024) : Infinity);
  const pct = Number(typeof env?.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE === 'string' ? env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE.trim() : '');
  const base = window ?? (maxTokens > 0 ? maxTokens : null);
  // The override is a percentage of the auto-compact window, not of the model's full context.
  if (base !== null && Number.isFinite(pct) && pct > 0 && pct <= 100) {
    const tokens = Math.floor(base * pct / 100);
    if (tokens >= 1024) return { autoCompactTokens: tokens, configuredWindow: configured, autoCompactDisabled: false };
  }
  return { autoCompactTokens: window, configuredWindow: configured, autoCompactDisabled: false };
}

export function resolveClaudeModelUsageWindow(modelUsage, activeModel = '', requestedModel = '') {
  if (!modelUsage || typeof modelUsage !== 'object' || Array.isArray(modelUsage)) return null;
  const validEntries = Object.entries(modelUsage).filter(([, info]) => {
    const cw = info?.contextWindow;
    return Number.isSafeInteger(cw) && cw >= 1024;
  });
  if (!validEntries.length) return null;
  const validMap = Object.fromEntries(validEntries);
  const matched = matchClaudeModelKey(validMap, [activeModel, requestedModel]);
  if (matched) return matched.value.contextWindow;
  if (validEntries.length === 1) return validEntries[0][1].contextWindow;
  // Multi-model fallback (e.g. main model ran a nested subagent): prefer non-haiku entries
  // and select the one with the highest input traffic, breaking ties by largest window.
  const nonHaiku = validEntries.filter(([k]) => findClaudeModelFamily(k) !== 'haiku');
  const pool = nonHaiku.length ? nonHaiku : validEntries;
  let best = null;
  let bestTraffic = -1;
  let bestWindow = -1;
  for (const [, info] of pool) {
    const traffic = toSafeCount(info?.inputTokens)
      + toSafeCount(info?.cacheReadInputTokens)
      + toSafeCount(info?.cacheCreationInputTokens);
    const win = info.contextWindow;
    if (traffic > bestTraffic || (traffic === bestTraffic && win > bestWindow)) {
      best = info;
      bestTraffic = traffic;
      bestWindow = win;
    }
  }
  return best?.contextWindow ?? null;
}

export async function listClaudeModels({
  home = homedir(),
  env = process.env,
  force = false,
  platform = process.platform,
  isRunnableFn = defaultIsRunnable,
  isExistingFileFn = defaultIsExistingFile,
  execFileFn = execFileAsync,
  readFileFn = readFileSync,
  now = () => Date.now()
} = {}) {
  const binary = await detectClaudeBinary({
    home,
    env,
    force,
    platform,
    isRunnableFn,
    isExistingFileFn,
    execFileFn,
    now
  });
  if (!binary.available) {
    return { ...binary, defaultModel: '', defaultEffort: '', autoCompactEnabled: true, models: [] };
  }
  const preferences = readClaudeSettingsPreferences({ home, env, readFileFn });
  const defaultModelIds = ['default', 'opus', 'sonnet', 'haiku'];
  if (preferences.defaultModel && !defaultModelIds.includes(preferences.defaultModel)) {
    defaultModelIds.push(preferences.defaultModel);
  }
  for (const modelId of Object.keys(preferences.modelSettings || {})) {
    if (!defaultModelIds.includes(modelId)) defaultModelIds.push(modelId);
  }
  const models = defaultModelIds.map(model => {
    const ms = Object.hasOwn(preferences.modelSettings, model) ? preferences.modelSettings[model] : null;
    return {
      model,
      isDefault: model === 'default',
      supportedReasoningEfforts: [...CLAUDE_EFFORTS],
      ...(ms?.effortLevel ? { defaultEffort: ms.effortLevel } : {}),
      ...(ms?.autoCompactWindow ? { autoCompactWindow: ms.autoCompactWindow } : {})
    };
  });
  return {
    ...binary,
    defaultModel: preferences.defaultModel,
    defaultEffort: preferences.defaultEffort,
    autoCompactEnabled: preferences.autoCompactEnabled,
    models
  };
}

export function buildClaudeResumeCommand(sessionId, { binPath, fromPath = true, platform = process.platform } = {}) {
  if (!isValidClaudeSessionId(sessionId)) return '';
  if (fromPath || !binPath || CONTROL_CHARS.test(binPath)) return `claude --resume ${sessionId}`;
  const command = platform === 'win32'
    ? `& '${binPath.replaceAll("'", "''")}'`
    : `'${binPath.replaceAll("'", "'\"'\"'")}'`;
  return `${command} --resume ${sessionId}`;
}

function claudeError(code, message, extra = {}) {
  return Object.assign(new Error(message), { code, ...extra });
}

function createAbortError(message = 'Claude execution aborted') {
  return claudeError('ABORT_ERR', message, { name: 'AbortError' });
}

function createTimeoutError(message = 'Claude execution timed out') {
  return claudeError('TIMEOUT', message, { name: 'TimeoutError' });
}

function toSafeCount(value) {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
}

function normalizeClaudeToolPath(cwd, rawPath) {
  if (typeof rawPath !== 'string' || !rawPath.trim() || CONTROL_CHARS.test(rawPath)) return '';
  try {
    return relative(cwd, resolve(cwd, rawPath.trim()));
  } catch {
    return '';
  }
}

function countClaudeLines(str) {
  if (typeof str !== 'string' || !str) return 0;
  const parts = str.replace(/\r\n?/g, '\n').split('\n');
  if (parts.length > 0 && parts[parts.length - 1] === '') parts.pop();
  return parts.length;
}

function diffClaudeSnippetLines(oldStr, newStr) {
  const oldLines = (typeof oldStr === 'string' && oldStr) ? oldStr.replace(/\r\n?/g, '\n').split('\n') : [];
  const newLines = (typeof newStr === 'string' && newStr) ? newStr.replace(/\r\n?/g, '\n').split('\n') : [];
  if (oldLines.length > 0 && oldLines[oldLines.length - 1] === '') oldLines.pop();
  if (newLines.length > 0 && newLines[newLines.length - 1] === '') newLines.pop();
  let prefix = 0;
  while (prefix < oldLines.length && prefix < newLines.length && oldLines[prefix] === newLines[prefix]) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < oldLines.length - prefix
    && suffix < newLines.length - prefix
    && oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  return {
    removed: Math.max(0, oldLines.length - prefix - suffix),
    added: Math.max(0, newLines.length - prefix - suffix)
  };
}

function estimateClaudeEditDiff(name, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { added: 0, removed: 0 };
  if (name === 'Edit') {
    return diffClaudeSnippetLines(input.old_string, input.new_string);
  }
  if (name === 'MultiEdit' && Array.isArray(input.edits)) {
    let added = 0;
    let removed = 0;
    for (const edit of input.edits) {
      if (!edit || typeof edit !== 'object') continue;
      const d = diffClaudeSnippetLines(edit.old_string, edit.new_string);
      added += d.added;
      removed += d.removed;
    }
    return { added, removed };
  }
  if (name === 'Write') {
    return { added: countClaudeLines(input.content), removed: 0 };
  }
  if (name === 'NotebookEdit') {
    return { added: countClaudeLines(input.new_source), removed: 0 };
  }
  return { added: 0, removed: 0 };
}

// The result of an edit carries the real patch. Line counts from the tool input are only an estimate.
function countStructuredPatch(result, path, cwd) {
  if (!result || typeof result !== 'object' || !Array.isArray(result.structuredPatch) || result.structuredPatch.length === 0) return null;
  if (!path || normalizeClaudeToolPath(cwd, result.filePath) !== path) return null;
  let added = 0;
  let removed = 0;
  for (const hunk of result.structuredPatch) {
    if (!Array.isArray(hunk?.lines)) return null;
    for (const line of hunk.lines) {
      if (typeof line !== 'string') continue;
      if (line[0] === '+') added += 1;
      else if (line[0] === '-') removed += 1;
    }
  }
  return { added, removed };
}

function buildClaudeToolPreview(name, input, cwd) {
  const obj = (input && typeof input === 'object' && !Array.isArray(input)) ? input : {};
  const toolName = typeof name === 'string' && name.trim() ? name.trim() : 'tool';
  const relPath = normalizeClaudeToolPath(cwd, obj.file_path || obj.notebook_path || obj.path);
  const clip = (val, limit) => (typeof val === 'string' ? val.slice(0, limit) : '');

  if (EDIT_TOOLS.has(toolName)) {
    const diff = estimateClaudeEditDiff(toolName, obj);
    return {
      path: relPath,
      args: relPath ? { path: relPath } : {},
      summary: (relPath || toolName).slice(0, 160),
      added: diff.added,
      removed: diff.removed
    };
  }
  if (toolName === 'Read') {
    const args = {};
    if (relPath) args.path = relPath;
    if (Number.isInteger(obj.offset) && obj.offset > 0) args.offset = obj.offset;
    if (Number.isInteger(obj.limit) && obj.limit > 0) args.limit = obj.limit;
    return {
      path: relPath,
      args,
      summary: (relPath || toolName).slice(0, 160),
      added: 0,
      removed: 0
    };
  }
  if (toolName === 'Grep' || toolName === 'Glob') {
    const args = {};
    if (typeof obj.pattern === 'string' && obj.pattern) args.pattern = clip(obj.pattern, 512);
    if (relPath) args.path = relPath;
    if (typeof obj.glob === 'string' && obj.glob) args.glob = clip(obj.glob, 256);
    return {
      path: relPath,
      args,
      summary: (args.pattern || relPath || toolName).slice(0, 160),
      added: 0,
      removed: 0
    };
  }
  if (toolName === 'Bash') {
    const args = {};
    if (typeof obj.command === 'string' && obj.command) args.command = clip(obj.command, CLAUDE_MAX_TOOL_ARG_CHARS);
    if (typeof obj.description === 'string' && obj.description.trim()) args.description = clip(obj.description.trim(), 200);
    return {
      path: '',
      args,
      summary: (args.description || (args.command ? args.command.slice(0, 120) : '') || toolName).slice(0, 160),
      added: 0,
      removed: 0
    };
  }
  if (toolName === 'WebSearch' || toolName === 'WebFetch') {
    const args = {};
    if (typeof obj.query === 'string' && obj.query.trim()) args.query = clip(obj.query.trim(), CLAUDE_MAX_TOOL_ARG_CHARS);
    if (typeof obj.url === 'string' && obj.url.trim()) args.url = clip(obj.url.trim(), CLAUDE_MAX_TOOL_ARG_CHARS);
    return {
      path: '',
      args,
      summary: (args.query || args.url || toolName).slice(0, 160),
      added: 0,
      removed: 0
    };
  }

  const args = {};
  let keys = 0;
  for (const [k, v] of Object.entries(obj)) {
    if (keys >= 8) break;
    if (typeof v === 'string') {
      if (v.length <= 512) {
        args[k] = v;
        keys += 1;
      }
    } else if (typeof v === 'number' || typeof v === 'boolean') {
      args[k] = v;
      keys += 1;
    }
  }
  const summaryCandidate = [obj.description, obj.prompt, obj.query, obj.subagent_type, relPath, toolName]
    .find(val => typeof val === 'string' && val.trim());
  return {
    path: relPath,
    args,
    summary: String(summaryCandidate || toolName).trim().slice(0, 160),
    added: 0,
    removed: 0
  };
}

function extractClaudeToolResultText(content) {
  if (typeof content === 'string') return content.slice(0, CLAUDE_MAX_TOOL_OUTPUT_CHARS);
  if (Array.isArray(content)) {
    const parts = [];
    for (const item of content) {
      if (typeof item === 'string') {
        parts.push(item);
      } else if (item && typeof item === 'object' && item.type === 'text' && typeof item.text === 'string') {
        parts.push(item.text);
      }
    }
    return parts.join('\n').slice(0, CLAUDE_MAX_TOOL_OUTPUT_CHARS);
  }
  return '';
}

function claudeUsageEntry(raw) {
  const rawInputTokens = toSafeCount(raw?.input_tokens);
  const cachedInputTokens = toSafeCount(raw?.cache_read_input_tokens);
  const cacheCreationInputTokens = toSafeCount(raw?.cache_creation_input_tokens);
  const inputTokens = rawInputTokens + cachedInputTokens + cacheCreationInputTokens;
  const outputTokens = toSafeCount(raw?.output_tokens);
  return {
    rawInputTokens,
    inputTokens,
    outputTokens,
    cachedInputTokens,
    cacheCreationInputTokens,
    totalTokens: inputTokens + outputTokens
  };
}

function toPublicUsage(entry) {
  return {
    inputTokens: entry?.inputTokens || 0,
    outputTokens: entry?.outputTokens || 0,
    cachedInputTokens: entry?.cachedInputTokens || 0,
    cacheCreationInputTokens: entry?.cacheCreationInputTokens || 0,
    totalTokens: entry?.totalTokens || 0
  };
}

function combineClaudeUsage(entries) {
  const total = toPublicUsage();
  for (const entry of entries) {
    total.inputTokens += entry.inputTokens || 0;
    total.outputTokens += entry.outputTokens || 0;
    total.cachedInputTokens += entry.cachedInputTokens || 0;
    total.cacheCreationInputTokens += entry.cacheCreationInputTokens || 0;
    total.totalTokens += entry.totalTokens || 0;
  }
  return total;
}

function mergeDeltaUsage(prevEntry, rawDelta) {
  const merged = {
    input_tokens: prevEntry ? prevEntry.rawInputTokens : 0,
    cache_read_input_tokens: prevEntry ? prevEntry.cachedInputTokens : 0,
    cache_creation_input_tokens: prevEntry ? prevEntry.cacheCreationInputTokens : 0,
    output_tokens: prevEntry ? prevEntry.outputTokens : 0
  };
  if (rawDelta && typeof rawDelta === 'object') {
    for (const key of ['input_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens', 'output_tokens']) {
      if (rawDelta[key] !== undefined && rawDelta[key] !== null) {
        merged[key] = rawDelta[key];
      }
    }
  }
  return merged;
}

const CLAUDE_IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

function normalizeClaudeImages(rawImages) {
  if (rawImages === undefined || rawImages === null) return [];
  if (!Array.isArray(rawImages)) {
    throw claudeError('invalid-image', 'images must be an array');
  }
  const out = [];
  for (const item of rawImages) {
    if (!item || typeof item !== 'object') {
      throw claudeError('invalid-image', 'Each Claude image attachment must be an object with mimeType and data');
    }
    const mimeType = typeof item.mimeType === 'string' ? item.mimeType.trim().toLowerCase() : '';
    const data = typeof item.data === 'string' ? item.data.trim() : '';
    if (!CLAUDE_IMAGE_MIME_TYPES.has(mimeType) || !data) {
      throw claudeError('invalid-image', `Unsupported or empty Claude image attachment: ${mimeType || 'unknown'}`);
    }
    out.push({ mimeType, data });
  }
  return out;
}

export async function runClaudeExec({
  binPath,
  fromPath = true,
  cliVersion = '',
  prompt,
  images = [],
  cwd = process.cwd(),
  permission = 'read-only',
  permissionCeiling = 'read-only',
  model = '',
  reasoningEffort = '',
  sessionId = '',
  ephemeral = false,
  timeoutMs = 120_000,
  idleTimeoutMs = 90_000,
  maxLineBytes = MAX_NDJSON_LINE,
  signal,
  home = homedir(),
  env = process.env,
  proxySettings,
  readSystemProxies,
  platform = process.platform,
  now = Date.now,
  spawnFn = spawn,
  execFileFn = execFileAsync,
  isRunnableFn = defaultIsRunnable,
  isExistingFileFn = defaultIsExistingFile,
  commsDataDir = '',
  workerSessionId = '',
  workerRunId = '',
  steeringPollMs = STEER_WAIT_POLL_MS,
  readFileFn = readFileSync,
  knownContextWindow = null,
  knownContextWindowSource = '',
  priorCompactionCount = 0,
  onProgress
} = {}) {
  if (typeof binPath !== 'string' || !binPath.trim() || CONTROL_CHARS.test(binPath)) {
    throw claudeError('claude-unavailable', 'Claude Code CLI path is required');
  }
  if (typeof prompt !== 'string' || !prompt.trim()) {
    throw claudeError('prompt-required', 'Prompt is required');
  }
  if (model !== '' && !isValidClaudeModel(model)) {
    throw claudeError('invalid-model', 'Invalid Claude model');
  }
  const cleanEffort = typeof reasoningEffort === 'string' ? reasoningEffort.trim() : '';
  if (cleanEffort !== '' && !isValidClaudeEffort(cleanEffort)) {
    throw claudeError('invalid-reasoning-effort', 'Invalid Claude reasoning effort');
  }
  if (sessionId !== '' && !isValidClaudeSessionId(sessionId)) {
    throw claudeError('invalid-session-id', 'Invalid Claude session ID');
  }
  if (typeof ephemeral !== 'boolean') {
    throw claudeError('invalid-ephemeral', 'ephemeral must be a boolean');
  }
  const normalizedImages = normalizeClaudeImages(images);
  if (!Object.hasOwn(PERMISSION_RANK, permission)
      || !Object.hasOwn(PERMISSION_RANK, permissionCeiling)
      || PERMISSION_RANK[permission] > PERMISSION_RANK[permissionCeiling]) {
    throw claudeError('unsupported-permission', 'Claude permission exceeds the permitted access');
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || !Number.isFinite(idleTimeoutMs) || idleTimeoutMs <= 0) {
    throw claudeError('invalid-timeout', 'Claude timeouts must be positive numbers');
  }
  const lineCap = Number.isFinite(maxLineBytes) && maxLineBytes > 0 ? Math.floor(maxLineBytes) : MAX_NDJSON_LINE;
  if (signal?.aborted) throw createAbortError();

  const childBaseEnv = buildClaudeChildEnv(
    await resolveChildProxyEnv(env, { home, proxySettings, readSystemProxies })
  );
  const claudePreferences = readClaudeSettingsPreferences({ home, env: childBaseEnv, readFileFn });
  if (signal?.aborted) throw createAbortError();
  let effectiveVersion = typeof cliVersion === 'string' ? cliVersion.trim() : '';
  if (permission === 'workspace-exec') {
    if (!effectiveVersion) {
      try {
        effectiveVersion = await probeBinaryVersion(binPath, childBaseEnv, {
          platform,
          execFileFn,
          isRunnableFn,
          isExistingFileFn
        });
      } catch {
        effectiveVersion = '';
      }
      if (signal?.aborted) throw createAbortError();
    }
    if (!supportsClaudePermissionPromptsNone(effectiveVersion)) {
      const detail = effectiveVersion
        ? `Claude Code CLI ${effectiveVersion} does not support --permission-prompts none (requires >= ${CLAUDE_MIN_PERMISSION_PROMPTS_VERSION}). Upgrade Claude Code CLI or switch to workspace-write / read-only.`
        : `Could not verify Claude Code CLI version for --permission-prompts none (requires >= ${CLAUDE_MIN_PERMISSION_PROMPTS_VERSION}). Upgrade Claude Code CLI or switch to workspace-write / read-only.`;
      throw claudeError('claude-version-unsupported', detail, {
        requiredVersion: CLAUDE_MIN_PERMISSION_PROMPTS_VERSION,
        detectedVersion: effectiveVersion
      });
    }
  }

  const steeringEnabled = Boolean(commsDataDir && workerSessionId && workerRunId);
  const effectiveSteeringPollMs = Number.isFinite(Number(steeringPollMs)) && Number(steeringPollMs) > 0
    ? Math.max(25, Math.min(2000, Math.floor(Number(steeringPollMs))))
    : STEER_WAIT_POLL_MS;
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', ...PERMISSION_ARGS[permission]];
  if (normalizedImages.length > 0 || steeringEnabled) args.push('--input-format', 'stream-json');
  if (model && model !== 'default') args.push('--model', model);
  if (cleanEffort) args.push('--effort', cleanEffort);
  if (sessionId) args.push('--resume', sessionId);
  if (ephemeral) args.push('--no-session-persistence');

  const { command, prefixArgs, env: childEnv } = claudeInvocation(binPath, childBaseEnv, {
    platform,
    isRunnableFn,
    isExistingFileFn
  });
  const startedAt = now();
  const child = spawnFn(command, [...prefixArgs, ...args], {
    cwd,
    env: childEnv,
    shell: false,
    windowsHide: true,
    detached: platform !== 'win32',
    stdio: ['pipe', 'pipe', 'pipe']
  });

  return await new Promise((resolveExec, rejectExec) => {
    let buffer = '';
    let stderr = '';
    let failure;
    let finished = false;
    let result;
    let activeModel = model;
    let claudeSessionId = ephemeral ? '' : sessionId;
    let lastUsage = toPublicUsage();
    let aggregateUsage = toPublicUsage();
    let hasMainMessageUsage = false;
    let partialOutputTokens = 0;
    let text = '';
    let firstOutputAt;
    let partialChars = 0;
    let nextPartialUpdateAt = startedAt;
    let compactionCount = Math.max(0, Math.floor(Number(priorCompactionCount) || 0));
    const streamStateByScope = new Map();
    const messageUsageByKey = new Map();
    const steps = [];
    const tools = new Map();
    const touched = new Map();
    let idleTimer;
    let stdinOpen = steeringEnabled;
    let steeringPollTimer = null;
    let closeTimer = null;
    let steersSinceResult = 0;

    const writeStdinLine = obj => {
      if (!stdinOpen || finished || failure || !child.stdin || child.stdin.destroyed || !child.stdin.writable) return false;
      try {
        child.stdin.write(`${JSON.stringify(obj)}\n`, 'utf8');
        return true;
      } catch {
        return false;
      }
    };

    const closeStdin = () => {
      if (!stdinOpen) return;
      stdinOpen = false;
      try {
        if (child.stdin && !child.stdin.destroyed) child.stdin.end();
      } catch {}
    };

    const cancelClose = () => {
      clearTimeout(closeTimer);
      closeTimer = null;
    };

    const clearSteeringPoll = () => {
      cancelClose();
      if (steeringPollTimer) {
        clearInterval(steeringPollTimer);
        steeringPollTimer = null;
      }
    };

    const getScopeState = scopeKey => {
      let state = streamStateByScope.get(scopeKey);
      if (!state) {
        state = {
          activeMessageId: '',
          liveBlocks: new Map(),
          committedBlocksByMsg: new Map()
        };
        streamStateByScope.set(scopeKey, state);
      }
      return state;
    };

    const getMsgCommitBucket = (scopeState, msgId) => {
      const key = msgId || '__anon__';
      let bucket = scopeState.committedBlocksByMsg.get(key);
      if (!bucket) {
        bucket = { thinking: [], text: [], committed: new Set() };
        scopeState.committedBlocksByMsg.set(key, bucket);
      }
      return bucket;
    };

    const snapshot = (phase, eventType) => {
      const runtimeWindow = resolveClaudeModelUsageWindow(result?.modelUsage, activeModel, model);
      const inheritedRuntimeWindow = (!runtimeWindow
        && knownContextWindowSource === 'runtime'
        && Number.isSafeInteger(knownContextWindow)
        && knownContextWindow >= 1024)
        ? knownContextWindow
        : null;
      const effectiveModelHint = activeModel || model || claudePreferences.defaultModel;
      const estimatedWindow = estimateClaudeContextWindow(effectiveModelHint, childBaseEnv);
      let maxTokens = runtimeWindow || inheritedRuntimeWindow || estimatedWindow;
      let maxSource = (runtimeWindow || inheritedRuntimeWindow) ? 'runtime' : 'estimate';
      const provisionalCompact = resolveClaudeAutoCompactConfig({
        activeModel,
        requestedModel: model,
        maxTokens,
        env: childBaseEnv,
        preferences: claudePreferences
      });
      if (!runtimeWindow && !inheritedRuntimeWindow
        && findClaudeModelFamily(effectiveModelHint) !== 'haiku'
        && provisionalCompact.configuredWindow > estimatedWindow
        && readBooleanEnv(childBaseEnv.CLAUDE_CODE_DISABLE_1M_CONTEXT) !== true
        && estimatedWindow <= 200_000) {
        maxTokens = 1_000_000;
        maxSource = 'config';
      }
      const compactCfg = resolveClaudeAutoCompactConfig({
        activeModel,
        requestedModel: model,
        maxTokens,
        env: childBaseEnv,
        preferences: claudePreferences
      });
      const autoCompactTokens = (compactCfg.autoCompactTokens !== null && compactCfg.autoCompactTokens < maxTokens)
        ? compactCfg.autoCompactTokens
        : null;
      const usedTokens = lastUsage.inputTokens;
      const durationMs = result?.duration_ms ?? Math.max(0, now() - startedAt);
      const outputDuration = Math.max(0, now() - (firstOutputAt ?? startedAt));
      const speedDuration = result?.duration_api_ms || outputDuration || durationMs;
      const speedTokens = result ? aggregateUsage.outputTokens : Math.max(aggregateUsage.outputTokens, partialOutputTokens);
      const effectiveSessionId = ephemeral ? '' : claudeSessionId;
      return {
        phase,
        eventType,
        step: steps.length,
        steps: steps.map(step => ({
          ...step,
          toolCalls: step.toolCalls?.map(call => ({ ...call })),
          ...(step.steering ? { steering: { ...step.steering } } : {})
        })),
        text,
        model: activeModel,
        sessionId: effectiveSessionId,
        claudeSessionId: effectiveSessionId,
        ...(ephemeral ? { ephemeral: true, resumable: false } : {}),
        resumeCommand: ephemeral ? '' : buildClaudeResumeCommand(effectiveSessionId, { binPath, fromPath, platform }),
        usage: { ...aggregateUsage },
        lastUsage: { ...lastUsage },
        durationMs,
        touchedFiles: [...touched.values()].map(entry => ({ ...entry })),
        contextWindow: {
          usedTokens,
          maxTokens,
          cachedTokens: lastUsage.cachedInputTokens,
          usedPercent: Math.min(100, Math.round(usedTokens / maxTokens * 1000) / 10),
          maxSource,
          usageSource: 'reported',
          ...(autoCompactTokens !== null ? { autoCompactTokens } : {}),
          ...(compactCfg.autoCompactDisabled ? { autoCompactDisabled: true } : {}),
          ...(compactionCount > 0 ? { compactionCount } : {})
        },
        speedTps: speedDuration > 0 && speedTokens > 0 ? Math.round(speedTokens * 10_000 / speedDuration) / 10 : null
      };
    };

    const appendStep = step => {
      const created = { index: steps.length + 1, startedAt: now(), ...step };
      steps.push(created);
      return created;
    };

    // Claude Code usually sends one assistant event per content block, all with the same message id.
    // Match each block to the step it was streamed into, so blocks never overwrite each other.
    const claimLiveStep = (bucket, kind, value) => {
      const list = bucket[kind];
      const step = list.find(s => !bucket.committed.has(s) && s[kind] === value)
        || list.find(s => bucket.committed.has(s) && s[kind] === value)
        || list.find(s => !bucket.committed.has(s));
      if (step) bucket.committed.add(step);
      return step;
    };

    const removeEmptyPlaceholderStep = targetStep => {
      const idx = steps.indexOf(targetStep);
      if (idx < 0) return;
      const s = steps[idx];
      const hasCalls = Array.isArray(s.toolCalls) && s.toolCalls.length > 0;
      if (hasCalls || String(s.text || '').length > 0 || String(s.thinking || '').length > 0) return;
      steps.splice(idx, 1);
      for (let i = idx; i < steps.length; i++) steps[i].index = i + 1;
    };

    const drainSteering = () => {
      if (!steeringEnabled || !stdinOpen || finished || failure) return 0;
      let consumed;
      try {
        consumed = consumePendingSteeringMessages({
          dataDir: commsDataDir,
          sessionId: workerSessionId,
          runId: workerRunId,
          now
        });
      } catch {
        return 0;
      }
      if (!consumed?.ok || !Array.isArray(consumed.messages) || consumed.messages.length === 0) return 0;
      let sent = 0;
      for (const msg of consumed.messages) {
        const label = msg.sender === 'user' ? '[User Guidance]' : '[Parent Guidance]';
        const written = writeStdinLine({
          type: 'user',
          message: {
            role: 'user',
            content: [{ type: 'text', text: `${label}\n${msg.body}` }]
          }
        });
        if (written) {
          sent += 1;
          appendStep({
            steering: {
              id: msg.id,
              sender: msg.sender || 'parent',
              body: msg.body,
              createdAt: msg.createdAt || now()
            }
          });
          resetIdleTimer();
        }
      }
      if (sent > 0) {
        steersSinceResult += sent;
        if (closeTimer) {
          // The message starts another turn, so the result received before it is not the final one.
          cancelClose();
          result = undefined;
        }
        onProgress?.(snapshot('thinking', 'steer'));
      }
      return sent;
    };

    const updateMessageUsage = (scopeKey, messageId, rawUsage, isMainSession) => {
      if (!messageId) return;
      const compositeKey = `${scopeKey}\0${messageId}`;
      const entry = claudeUsageEntry(rawUsage);
      messageUsageByKey.set(compositeKey, entry);
      if (isMainSession) {
        hasMainMessageUsage = true;
        lastUsage = toPublicUsage(entry);
      }
      aggregateUsage = combineClaudeUsage(messageUsageByKey.values());
    };

    const readEvent = line => {
      let event;
      try { event = JSON.parse(line); } catch { return; } // Stream may include non-JSON diagnostics.
      if (!event || typeof event !== 'object') return;
      const scopeKey = typeof event.parent_tool_use_id === 'string' && event.parent_tool_use_id.trim()
        ? event.parent_tool_use_id.trim()
        : '__main__';
      const isMainSession = scopeKey === '__main__';
      if (!ephemeral && isMainSession && isValidClaudeSessionId(event.session_id)) {
        claudeSessionId = event.session_id;
      }
      let phase = isMainSession ? 'thinking' : 'tool';
      let bypassStreamThrottle = false;

      if (closeTimer && isMainSession && (event.type === 'assistant' || event.type === 'stream_event' || (event.type === 'system' && event.subtype === 'init'))) {
        cancelClose();
      }

      if (event.type === 'system' && event.subtype === 'init') {
        if (isMainSession && isValidClaudeModel(event.model)) activeModel = event.model;
        phase = 'starting';
      } else if (event.type === 'system' && event.subtype === 'compact_boundary') {
        if (isMainSession) compactionCount += 1;
        phase = 'compacting';
      } else if (event.type === 'system' && event.subtype === 'status' && event.status === 'compacting') {
        phase = 'compacting';
      } else if (event.type === 'stream_event') {
        const partial = event.event;
        const scopeState = getScopeState(scopeKey);
        if (partial?.type === 'message_start') {
          scopeState.liveBlocks.clear();
          const msgId = typeof partial.message?.id === 'string' ? partial.message.id : '';
          scopeState.activeMessageId = msgId;
          if (isMainSession && isValidClaudeModel(partial.message?.model)) {
            activeModel = partial.message.model;
          }
          if (msgId && partial.message?.usage) {
            updateMessageUsage(scopeKey, msgId, partial.message.usage, isMainSession);
          }
        } else if (partial?.type === 'content_block_start') {
          const blockIdx = Number.isInteger(partial.index) ? partial.index : scopeState.liveBlocks.size;
          const block = partial.content_block && typeof partial.content_block === 'object' ? partial.content_block : {};
          if (block.type === 'thinking' && isMainSession) {
            firstOutputAt ??= now();
            const step = appendStep({ thinking: String(block.thinking ?? '').slice(0, CLAUDE_MAX_THINKING_CHARS), thinkingDurationMs: 0 });
            scopeState.liveBlocks.set(blockIdx, { type: 'thinking', step });
            getMsgCommitBucket(scopeState, scopeState.activeMessageId).thinking.push(step);
            phase = 'thinking';
          } else if (block.type === 'text' && isMainSession) {
            firstOutputAt ??= now();
            const step = appendStep({ text: String(block.text ?? '').slice(0, CLAUDE_MAX_STEP_TEXT_CHARS) });
            scopeState.liveBlocks.set(blockIdx, { type: 'text', step });
            getMsgCommitBucket(scopeState, scopeState.activeMessageId).text.push(step);
            phase = 'answering';
          } else if (block.type === 'tool_use' && block.id && !tools.has(block.id)) {
            phase = 'tool';
            const toolName = typeof block.name === 'string' && block.name.trim() ? block.name.trim() : 'tool';
            const tool = {
              id: block.id,
              name: toolName,
              startedAt: now(),
              status: 'running',
              ok: null,
              summary: toolName.slice(0, 160)
            };
            tools.set(block.id, tool);
            const step = appendStep({ toolCalls: [tool] });
            scopeState.liveBlocks.set(blockIdx, { type: 'tool_use', step, tool });
            bypassStreamThrottle = true;
          }
        } else if (partial?.type === 'content_block_delta') {
          const blockIdx = Number.isInteger(partial.index) ? partial.index : 0;
          if (isMainSession) {
            firstOutputAt ??= now();
            if (partial.delta?.type === 'text_delta') {
              const chunk = typeof partial.delta.text === 'string' ? partial.delta.text : '';
              partialChars += chunk.length;
              if (chunk) {
                let live = scopeState.liveBlocks.get(blockIdx);
                if (!live || live.type !== 'text') {
                  const step = appendStep({ text: '' });
                  live = { type: 'text', step };
                  scopeState.liveBlocks.set(blockIdx, live);
                  getMsgCommitBucket(scopeState, scopeState.activeMessageId).text.push(step);
                }
                live.step.text = (String(live.step.text || '') + chunk).slice(0, CLAUDE_MAX_STEP_TEXT_CHARS);
              }
              phase = 'answering';
            } else if (partial.delta?.type === 'thinking_delta') {
              const chunk = typeof partial.delta.thinking === 'string' ? partial.delta.thinking : '';
              partialChars += chunk.length;
              if (chunk) {
                let live = scopeState.liveBlocks.get(blockIdx);
                if (!live || live.type !== 'thinking') {
                  const step = appendStep({ thinking: '', thinkingDurationMs: 0 });
                  live = { type: 'thinking', step };
                  scopeState.liveBlocks.set(blockIdx, live);
                  getMsgCommitBucket(scopeState, scopeState.activeMessageId).thinking.push(step);
                }
                live.step.thinking = (String(live.step.thinking || '') + chunk).slice(0, CLAUDE_MAX_THINKING_CHARS);
                live.step.thinkingDurationMs = Math.max(0, now() - (live.step.startedAt || now()));
              }
              phase = 'thinking';
            }
            partialOutputTokens = Math.ceil(partialChars / 4);
          } else {
            phase = 'tool';
          }
        } else if (partial?.type === 'content_block_stop') {
          const blockIdx = Number.isInteger(partial.index) ? partial.index : -1;
          const live = scopeState.liveBlocks.get(blockIdx);
          if (live?.type === 'thinking' && live.step) {
            live.step.thinkingDurationMs = Math.max(live.step.thinkingDurationMs || 0, Math.max(0, now() - (live.step.startedAt || now())));
          }
        } else if (partial?.type === 'message_delta') {
          const msgId = scopeState.activeMessageId;
          if (msgId && partial.usage) {
            const prevEntry = messageUsageByKey.get(`${scopeKey}\0${msgId}`);
            updateMessageUsage(scopeKey, msgId, mergeDeltaUsage(prevEntry, partial.usage), isMainSession);
          }
        } else if (partial?.type === 'message_stop') {
          scopeState.liveBlocks.clear();
          scopeState.activeMessageId = '';
        }
      } else if (event.type === 'assistant') {
        const message = event.message;
        const scopeState = getScopeState(scopeKey);
        if (isMainSession && isValidClaudeModel(message?.model)) {
          activeModel = message.model;
        }
        const msgId = (typeof message?.id === 'string' && message.id)
          ? message.id
          : (scopeState.activeMessageId || `anon_${steps.length}`);
        if (message?.usage) {
          updateMessageUsage(scopeKey, msgId, message.usage, isMainSession);
        }
        const bucket = getMsgCommitBucket(scopeState, msgId);
        for (const block of Array.isArray(message?.content) ? message.content : []) {
          if (block.type === 'text' && typeof block.text === 'string') {
            if (isMainSession) {
              firstOutputAt ??= now();
              text += (text ? '\n' : '') + block.text;
              phase = 'answering';
              const cleanText = block.text.slice(0, CLAUDE_MAX_STEP_TEXT_CHARS);
              const existingStep = claimLiveStep(bucket, 'text', cleanText);
              if (existingStep) {
                existingStep.text = cleanText;
              } else {
                const created = appendStep({ text: cleanText });
                bucket.text.push(created);
                bucket.committed.add(created);
              }
            }
          } else if (block.type === 'thinking') {
            if (isMainSession) {
              firstOutputAt ??= now();
              const cleanThinking = String(block.thinking ?? '').slice(0, CLAUDE_MAX_THINKING_CHARS);
              const existingStep = claimLiveStep(bucket, 'thinking', cleanThinking);
              if (existingStep) {
                existingStep.thinking = cleanThinking;
                existingStep.thinkingDurationMs = Math.max(
                  existingStep.thinkingDurationMs || 0,
                  existingStep.startedAt ? Math.max(0, now() - existingStep.startedAt) : 0
                );
              } else if (cleanThinking.trim()) {
                const created = appendStep({ thinking: cleanThinking, thinkingDurationMs: 0 });
                bucket.thinking.push(created);
                bucket.committed.add(created);
              }
            }
          } else if (block.type === 'tool_use' && block.id) {
            phase = 'tool';
            const preview = buildClaudeToolPreview(block.name, block.input, cwd);
            const existingTool = tools.get(block.id);
            if (existingTool) {
              if (typeof block.name === 'string' && block.name.trim()) existingTool.name = block.name.trim();
              if (preview.path) existingTool.path = preview.path;
              if (Object.keys(preview.args).length > 0) existingTool.args = preview.args;
              if (preview.summary) existingTool.summary = preview.summary;
              if (preview.added > 0 || preview.removed > 0) {
                existingTool.added = preview.added;
                existingTool.removed = preview.removed;
              }
            } else {
              const tool = {
                id: block.id,
                name: block.name,
                startedAt: now(),
                status: 'running',
                ok: null,
                ...(preview.path ? { path: preview.path } : {}),
                ...(Object.keys(preview.args).length > 0 ? { args: preview.args } : {}),
                ...(preview.summary ? { summary: preview.summary } : {}),
                ...(preview.added > 0 || preview.removed > 0 ? { added: preview.added, removed: preview.removed } : {})
              };
              tools.set(block.id, tool);
              appendStep({ toolCalls: [tool] });
            }
          }
        }
        // Finished blocks without content, such as omitted thinking, leave no step. Blocks still streaming are kept.
        const streaming = new Set([...scopeState.liveBlocks.values()].map(live => live.step));
        for (const step of [...bucket.thinking, ...bucket.text]) {
          if (bucket.committed.has(step) || !streaming.has(step)) removeEmptyPlaceholderStep(step);
        }
      } else if (event.type === 'user') {
        phase = 'tool';
        for (const block of Array.isArray(event.message?.content) ? event.message.content : []) {
          if (block.type !== 'tool_result') continue;
          const tool = tools.get(block.tool_use_id);
          if (!tool) continue;
          tool.status = block.is_error ? 'failed' : 'completed';
          tool.ok = !block.is_error;
          tool.durationMs = Math.max(0, now() - tool.startedAt);
          const exactDiff = EDIT_TOOLS.has(tool.name) ? countStructuredPatch(event.tool_use_result, tool.path, cwd) : null;
          if (exactDiff) {
            tool.added = exactDiff.added;
            tool.removed = exactDiff.removed;
          }
          const resultText = extractClaudeToolResultText(block.content);
          if (resultText) {
            tool.output = resultText;
          }
          if (tool.ok && tool.path && EDIT_TOOLS.has(tool.name)) {
            const prev = touched.get(tool.path) || { path: tool.path, added: 0, removed: 0 };
            prev.added += Number(tool.added) || 0;
            prev.removed += Number(tool.removed) || 0;
            touched.set(tool.path, prev);
          }
        }
      } else if (event.type === 'tool_progress') {
        phase = 'tool';
        const tool = typeof event.tool_use_id === 'string' ? tools.get(event.tool_use_id) : null;
        if (tool) {
          const elapsedSec = Number(event.elapsed_time_seconds);
          tool.durationMs = Number.isFinite(elapsedSec) && elapsedSec > 0
            ? Math.round(elapsedSec * 1000)
            : Math.max(0, now() - tool.startedAt);
        }
      } else if (event.type === 'result') {
        result = event;
        if (event.usage) aggregateUsage = toPublicUsage(claudeUsageEntry(event.usage));
        if (!hasMainMessageUsage) lastUsage = { ...aggregateUsage };
        if (!event.is_error && typeof event.result === 'string') text = event.result;
        if (steeringEnabled) {
          if (event.is_error) {
            closeStdin();
            phase = 'finishing';
          } else if (drainSteering() > 0) {
            // New steering turn injected before EOF; keep stdin open until the subsequent result arrives.
            result = undefined;
            steersSinceResult = 0;
            phase = 'thinking';
          } else if (steersSinceResult > 0) {
            // Claude Code can run a message sent earlier as another turn. Keep the input open until that is clear.
            steersSinceResult = 0;
            cancelClose();
            closeTimer = setTimeout(closeStdin, STEER_RESULT_GRACE_MS);
            phase = 'finishing';
          } else {
            closeStdin();
            phase = 'finishing';
          }
        } else {
          phase = 'finishing';
        }
      } else {
        return;
      }

      if (event.type === 'stream_event' && !bypassStreamThrottle) {
        const ts = now();
        if (ts < nextPartialUpdateAt) return;
        nextPartialUpdateAt = ts + 250;
      }
      onProgress?.(snapshot(phase, event.type));
    };

    const completeChild = code => {
      if (finished) return;
      if (!failure && buffer.trim()) {
        if (Buffer.byteLength(buffer, 'utf8') > lineCap) {
          failure = claudeError('claude-output-too-large', 'Claude output line is too large');
        } else {
          try { readEvent(buffer); } catch (err) { failure = err; }
        }
      }
      finished = true;
      stdinOpen = false;
      clearSteeringPoll();
      clearTimeout(timeoutTimer);
      clearTimeout(idleTimer);
      signal?.removeEventListener('abort', onAbort);
      termination.dispose();
      if (failure) return rejectExec(failure);
      if (result?.is_error || (result && result.subtype && result.subtype !== 'success')) {
        const detail = (Array.isArray(result.errors) ? result.errors.join('\n') : '') || result.result || result.subtype;
        return rejectExec(claudeError('claude-error', String(detail).slice(0, MAX_DIAGNOSTIC)));
      }
      if (code !== 0 || !result) {
        return rejectExec(claudeError('claude-exit', stderr.trim() || `Claude exited with code ${code} without a successful result`));
      }
      resolveExec(snapshot('completed', 'result'));
    };

    const termination = manageWorkerTermination(child, completeChild, { settleAfterExit: true });
    const fail = error => {
      if (failure || finished) return;
      failure = error;
      clearSteeringPoll();
      closeStdin();
      termination.terminate();
    };
    const onAbort = () => fail(createAbortError());
    const timeoutTimer = setTimeout(() => fail(createTimeoutError('Claude execution timed out')), timeoutMs);
    const resetIdleTimer = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => fail(createTimeoutError('Claude execution stopped producing output')), idleTimeoutMs);
    };
    resetIdleTimer();
    signal?.addEventListener('abort', onAbort, { once: true });

    child.once('error', err => {
      if (finished) return;
      failure ??= claudeError(
        err?.code || 'claude-spawn-failed',
        `Claude process error: ${err?.message || err}`
      );
      completeChild(null);
    });
    child.once('close', completeChild);
    child.stdout.setEncoding('utf8').on('data', chunk => {
      if (failure) return;
      resetIdleTimer();
      buffer += chunk;
      let newline;
      try {
        while (!failure && (newline = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, newline);
          buffer = buffer.slice(newline + 1);
          if (Buffer.byteLength(line, 'utf8') > lineCap) {
            throw claudeError('claude-output-too-large', 'Claude output line is too large');
          }
          readEvent(line);
        }
        if (Buffer.byteLength(buffer, 'utf8') > lineCap) {
          throw claudeError('claude-output-too-large', 'Claude output line is too large');
        }
      } catch (err) {
        fail(err);
      }
    });
    child.stderr.setEncoding('utf8').on('data', chunk => {
      if (!failure) resetIdleTimer();
      stderr = (stderr + chunk).slice(-MAX_DIAGNOSTIC);
    });
    child.stdin.on('error', err => {
      if (err.code === 'EPIPE' || err.code === 'ERR_STREAM_WRITE_AFTER_END' || err.code === 'ERR_STREAM_DESTROYED') {
        stdinOpen = false;
        return;
      }
      fail(err);
    });
    if (steeringEnabled) {
      const content = [
        ...normalizedImages.map(img => ({
          type: 'image',
          source: { type: 'base64', media_type: img.mimeType, data: img.data }
        })),
        { type: 'text', text: prompt }
      ];
      writeStdinLine({
        type: 'user',
        message: { role: 'user', content }
      });
      steeringPollTimer = setInterval(drainSteering, effectiveSteeringPollMs);
      if (typeof steeringPollTimer.unref === 'function') steeringPollTimer.unref();
      drainSteering();
    } else if (normalizedImages.length > 0) {
      const content = [
        ...normalizedImages.map(img => ({
          type: 'image',
          source: { type: 'base64', media_type: img.mimeType, data: img.data }
        })),
        { type: 'text', text: prompt }
      ];
      child.stdin.end(`${JSON.stringify({
        type: 'user',
        message: { role: 'user', content }
      })}\n`, 'utf8');
    } else {
      child.stdin.end(prompt, 'utf8');
    }
    if (signal?.aborted) onAbort();
  });
}

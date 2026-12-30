import { randomBytes } from 'node:crypto';
import {
  existsSync,
  copyFileSync,
  chmodSync,
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { atomicWriteJson } from './atomic-fs.mjs';

export const REMOTE_MCP_SERVER_KEY = 'agy-powertools_external';
export const REMOTE_WAKEUP_HOOK_KEY = 'agy-powertools/external-wakeup';
export const REMOTE_WAKEUP_MATCHER = '^(call_mcp_tool|mcp_tool|(.*[_:/. -])?external_(worker_run|wait_workers|stop_worker|steer_worker|worktree_action))$';
export const REMOTE_MANAGED_MARKER_FILE = '.agy-powertools-managed.json';
export const REMOTE_MANAGED_BY = 'agy-powertools-ssh-remote';
export const REMOTE_WAKEUP_PLUGIN_DIR_NAME = 'agy-powertools-wakeup';
export const REMOTE_WAKEUP_SIDECAR_ID = 'wakeup';
export const REMOTE_WAKEUP_SIDECAR_MODE = 'ssh-remote-wakeup';

const VALID_PERMISSIONS = new Set(['read-only', 'workspace-write', 'workspace-exec', 'full-access']);
const VALID_EFFORTS = new Set(['', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent']);
const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/;
const SAFE_SERVICE_TIER_RE = /^[a-zA-Z0-9_-]{0,32}$/;
const MAX_BUNDLE_FILES = 300;
const MAX_BUNDLE_BYTES = 16 * 1024 * 1024;
const MAX_BUNDLE_JSON_BYTES = 26 * 1024 * 1024;
const MAX_BUNDLE_BASE64_CHARS = 24 * 1024 * 1024;
const REQUIRED_BUNDLE_FILES = [
  'package.json',
  'lib/external-agent.mjs',
  'scripts/external-agent-mcp.mjs',
  'scripts/external-worker-hook.mjs',
  'scripts/external-wakeup-sidecar.mjs',
  'skills/external-subagent/SKILL.md'
];

const REMOTE_BUNDLE_ROOTS = [
  'package.json',
  'lib',
  'scripts/external-agent-mcp.mjs',
  'scripts/external-worker-hook.mjs',
  'scripts/external-wakeup-sidecar.mjs',
  'skills/external-subagent'
];

export const DEFAULT_REMOTE_EXTERNAL_SETTINGS = Object.freeze({
  enabled: true,
  externalSubagents: false,
  externalNativeWakeup: true,
  externalWorkerTarget: '',
  externalPermission: 'read-only',
  externalForcePermission: false,
  externalStepTimeoutMinutes: 0,
  externalAllowModelOverride: false,
  externalWorkerEffort: '',
  externalCodexEffort: '',
  externalClaudeEffort: '',
  externalCodexServiceTier: ''
});

const isStepTimeoutMinutes = value => Number.isInteger(value) && value >= 0 && value <= 120;

export function shellQuotePosix(value) {
  const str = String(value || '');
  if (/^[A-Za-z0-9_./:-]+$/.test(str)) return str;
  return `'${str.replaceAll("'", "'\"'\"'")}'`;
}

export function isSafeBundleRelPath(relPath) {
  if (typeof relPath !== 'string' || !relPath || relPath.length >= 240) return false;
  if (relPath.startsWith('/') || relPath.includes('\\') || relPath.includes(':') || CONTROL_CHARS_RE.test(relPath)) return false;
  const parts = relPath.split('/');
  if (!parts[0] || parts[0].startsWith('.')) return false;
  return parts.every(part => part && part !== '.' && part !== '..' && !/[ .]$/.test(part) && !/[<>:"|?*]/.test(part));
}

export function remoteExternalPaths({ home = homedir(), dataDir = '', appDataDir = '' } = {}) {
  const resolvedHome = resolve(home);
  const configDir = join(resolvedHome, '.gemini', 'config');
  const standaloneDataDir = join(resolvedHome, '.local', 'share', 'agy-powertools-data');
  const resolvedAppDataDir = appDataDir && String(appDataDir).trim()
    ? resolve(String(appDataDir).trim())
    : join(resolvedHome, '.gemini', 'antigravity');
  const legacyPluginDataDir = join(resolvedAppDataDir, 'plugin_data', 'agy-powertools');
  const resolvedDataDir = dataDir && String(dataDir).trim() ? resolve(String(dataDir).trim()) : standaloneDataDir;
  return {
    home: resolvedHome,
    configDir,
    dataDir: resolvedDataDir,
    standaloneDataDir,
    legacyPluginDataDir,
    standaloneRuntimeDir: join(resolvedHome, '.local', 'share', 'agy-powertools-mcp'),
    pluginDir: join(configDir, 'plugins', 'agy-powertools'),
    wakeupPluginDir: join(configDir, 'plugins', REMOTE_WAKEUP_PLUGIN_DIR_NAME),
    wakeupSidecarConfigPath: join(configDir, 'plugins', REMOTE_WAKEUP_PLUGIN_DIR_NAME, 'sidecars', REMOTE_WAKEUP_SIDECAR_ID, 'sidecar.json'),
    mcpConfigPath: join(configDir, 'mcp_config.json'),
    hooksConfigPath: join(configDir, 'hooks.json'),
    skillDir: join(configDir, 'skills', 'external-subagent'),
    settingsPath: join(resolvedDataDir, 'settings.json')
  };
}

export function resolveRemoteExternalDataDir({ home = homedir(), dataDir = '', appDataDir = '', env = process.env } = {}) {
  if (typeof dataDir === 'string' && dataDir.trim()) return resolve(dataDir.trim());
  const fromEnv = String(env?.AGY_POWERTOOLS_DATA_DIR || env?.PLUGIN_DATA || '').trim();
  if (fromEnv) return resolve(fromEnv);
  const resolvedHome = resolve(home);
  const paths = remoteExternalPaths({ home: resolvedHome, appDataDir });
  const mcpRes = readOptionalJsonObject(paths.mcpConfigPath);
  const mcpEntry = mcpRes.ok ? mcpRes.data?.mcpServers?.[REMOTE_MCP_SERVER_KEY] : null;
  const standaloneConfigured = isManagedMcpEntry(mcpEntry, paths.standaloneRuntimeDir);
  const configuredDataDir = mcpEntry?.env?.AGY_POWERTOOLS_DATA_DIR;
  if (standaloneConfigured && typeof configuredDataDir === 'string' && configuredDataDir.trim()) {
    return resolve(configuredDataDir.trim());
  }
  const pluginRoot = isVerifiedPowertoolsRoot(paths.pluginDir);
  const pluginHasMcp = Boolean(pluginRoot && existsSync(join(pluginRoot, 'mcp_config.json')));
  if (pluginHasMcp && !standaloneConfigured) {
    return paths.legacyPluginDataDir;
  }
  return paths.standaloneDataDir;
}

export function resolveRemoteExternalInstallDataDir({ home = homedir(), dataDir = '', appDataDir = '', env = process.env } = {}) {
  if (typeof dataDir === 'string' && dataDir.trim()) return resolve(dataDir.trim());
  const fromEnv = String(env?.AGY_POWERTOOLS_DATA_DIR || env?.PLUGIN_DATA || '').trim();
  if (fromEnv) return resolve(fromEnv);
  const resolvedHome = resolve(home);
  const paths = remoteExternalPaths({ home: resolvedHome, appDataDir });
  const mcpRes = readOptionalJsonObject(paths.mcpConfigPath);
  const mcpEntry = mcpRes.ok ? mcpRes.data?.mcpServers?.[REMOTE_MCP_SERVER_KEY] : null;
  if (isManagedMcpEntry(mcpEntry, paths.standaloneRuntimeDir)) {
    const configuredDataDir = mcpEntry?.env?.AGY_POWERTOOLS_DATA_DIR;
    if (typeof configuredDataDir === 'string' && configuredDataDir.trim()) return resolve(configuredDataDir.trim());
  }
  return paths.standaloneDataDir;
}

function copyLegacyExternalWorkers(sourceDir, destinationDir) {
  try {
    const st = lstatSync(sourceDir);
    if (st.isSymbolicLink() || !st.isDirectory()) return;
    mkdirSync(destinationDir, { recursive: true, mode: 0o700 });
    chmodSync(destinationDir, 0o700);
    for (const name of readdirSync(sourceDir)) {
      const source = join(sourceDir, name);
      const dest = join(destinationDir, name);
      let child;
      try { child = lstatSync(source); } catch { continue; }
      if (child.isSymbolicLink()) continue;
      if (child.isDirectory()) copyLegacyExternalWorkers(source, dest);
      else if (child.isFile()) {
        try {
          mkdirSync(dirname(dest), { recursive: true, mode: 0o700 });
          copyFileSync(source, dest);
          chmodSync(dest, (child.mode & 0o111) ? 0o700 : 0o600);
        } catch {}
      }
    }
  } catch {}
}

function migrateLegacyAiProviders(sourcePath, destinationPath) {
  let sourceStat;
  try { sourceStat = lstatSync(sourcePath); } catch { return false; }
  if (sourceStat.isSymbolicLink() || !sourceStat.isFile()) return false;
  try { lstatSync(destinationPath); return false; } catch (error) {
    if (error?.code !== 'ENOENT') return false;
  }

  let sourceFd;
  try {
    const noFollow = constants.O_NOFOLLOW || 0;
    sourceFd = openSync(sourcePath, constants.O_RDONLY | noFollow);
    const openedStat = fstatSync(sourceFd);
    const currentPathStat = lstatSync(sourcePath);
    if (currentPathStat.isSymbolicLink() || !currentPathStat.isFile()) return false;
    if (!openedStat.isFile() || (sourceStat.ino && openedStat.ino && sourceStat.ino !== openedStat.ino)
      || (sourceStat.dev && openedStat.dev && sourceStat.dev !== openedStat.dev)
      || (currentPathStat.ino && openedStat.ino && currentPathStat.ino !== openedStat.ino)
      || (currentPathStat.dev && openedStat.dev && currentPathStat.dev !== openedStat.dev)) return false;
    const content = readFileSync(sourceFd);
    mkdirSync(dirname(destinationPath), { recursive: true, mode: 0o700 });
    writeFileSync(destinationPath, content, { flag: 'wx', mode: 0o600 });
    if (process.platform !== 'win32') chmodSync(destinationPath, 0o600);
    return true;
  } catch {
    return false;
  } finally {
    if (sourceFd !== undefined) {
      try { closeSync(sourceFd); } catch {}
    }
  }
}

function readOptionalJsonObject(filePath) {
  if (!existsSync(filePath)) return { ok: true, exists: false, data: {} };
  let raw = '';
  try {
    raw = readFileSync(filePath, 'utf8');
  } catch (err) {
    return { ok: false, exists: true, error: err?.message || `Failed to read ${filePath}` };
  }
  if (!raw.trim()) return { ok: true, exists: true, data: {} };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, exists: true, error: `Expected a JSON object in ${filePath}` };
    }
    return { ok: true, exists: true, data: parsed };
  } catch (err) {
    return { ok: false, exists: true, error: `Invalid JSON in ${filePath}: ${err?.message || 'parse error'}` };
  }
}

function readPackageVersion(dir) {
  try {
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    if (pkg?.name === 'agy-powertools' && typeof pkg.version === 'string') return pkg.version.trim();
  } catch {}
  return '';
}

function isVerifiedPowertoolsRoot(dir) {
  if (typeof dir !== 'string' || !dir.trim()) return '';
  try {
    const real = realpathSync(dir.trim());
    const pkgPath = join(real, 'package.json');
    const agentPath = join(real, 'lib', 'external-agent.mjs');
    if (!statSync(pkgPath).isFile() || !statSync(agentPath).isFile()) return '';
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    return pkg?.name === 'agy-powertools' ? real : '';
  } catch {
    return '';
  }
}

function hasManagedMarker(dir) {
  if (typeof dir !== 'string' || !dir.trim()) return false;
  try {
    const markerPath = join(dir, REMOTE_MANAGED_MARKER_FILE);
    if (!lstatSync(markerPath).isFile()) return false;
    const parsed = JSON.parse(readFileSync(markerPath, 'utf8'));
    return parsed?.managedBy === REMOTE_MANAGED_BY;
  } catch {
    return false;
  }
}

function isSafeToManageRuntimeDir(dir) {
  if (!existsSync(dir)) return true;
  try {
    const st = lstatSync(dir);
    if (st.isSymbolicLink() || !st.isDirectory()) return false;
    return hasManagedMarker(dir) || Boolean(isVerifiedPowertoolsRoot(dir));
  } catch {
    return false;
  }
}

function isSafeToManageSkillDir(dir) {
  if (!existsSync(dir)) return true;
  try {
    const st = lstatSync(dir);
    if (st.isSymbolicLink() || !st.isDirectory()) return false;
    if (hasManagedMarker(dir)) return true;
    const entries = readdirSync(dir);
    if (entries.length === 0) return true;
    if (!entries.every(name => name === 'SKILL.md' || name === REMOTE_MANAGED_MARKER_FILE)) return false;
    const skillFile = join(dir, 'SKILL.md');
    if (!lstatSync(skillFile).isFile()) return false;
    const content = readFileSync(skillFile, 'utf8');
    return content.includes('agy-powertools_external') || /^name:\s*external-subagent\b/m.test(content);
  } catch {
    return false;
  }
}

export function isSafeToManageWakeupPluginDir(dir) {
  let st;
  try {
    st = lstatSync(dir);
  } catch (err) {
    return err?.code === 'ENOENT';
  }
  if (st.isSymbolicLink() || !st.isDirectory()) return false;
  return hasManagedMarker(dir);
}

function candidateDirVariants(dir) {
  const variants = new Set([resolve(dir)]);
  try {
    if (existsSync(dir)) variants.add(realpathSync(dir));
  } catch {}
  return [...variants];
}

function isPlainNodePath(exePath) {
  return /^(?:node)(?:\d+(?:\.\d+)*)?(?:\.exe)?$/i.test(basename(String(exePath || '').trim()));
}

function hasElectronNodeEnvPrefix(entry) {
  for (const rule of (Array.isArray(entry?.PreToolUse) ? entry.PreToolUse : [])) {
    for (const hook of (Array.isArray(rule?.hooks) ? rule.hooks : [])) {
      const cmd = typeof hook?.command === 'string' ? hook.command.trim() : '';
      if (cmd && /(?:^|\s)ELECTRON_RUN_AS_NODE=1\s+/.test(cmd)) return true;
    }
  }
  return false;
}

function isManagedMcpEntry(entry, standaloneRuntimeDir) {
  if (!Array.isArray(entry?.args) || entry.args.length !== 1 || entry.url || entry.serverUrl) return false;
  const expectedScripts = new Set(
    candidateDirVariants(standaloneRuntimeDir).map(base => join(base, 'scripts', 'external-agent-mcp.mjs'))
  );
  const [script] = entry.args;
  if (typeof script !== 'string' || !script.trim()) return false;
  if (expectedScripts.has(resolve(script))) return true;
  try {
    return expectedScripts.has(realpathSync(script));
  } catch {}
  return false;
}

function isManagedHookEntry(entry, standaloneRuntimeDir) {
  if (!entry || !Array.isArray(entry.PreToolUse)) return false;
  if (entry.PreToolUse.length !== 1) return false;
  if (Object.entries(entry).some(([key, value]) => key !== 'PreToolUse' && Array.isArray(value) && value.some(rule => rule?.hooks))) return false;
  const [rule] = entry.PreToolUse;
  if (!Array.isArray(rule?.hooks) || rule.hooks.length !== 1) return false;
  const [hook] = rule.hooks;
  if (hook?.type !== 'command' || typeof hook.command !== 'string') return false;
  return candidateDirVariants(standaloneRuntimeDir).some(base => {
    const script = shellQuotePosix(join(base, 'scripts', 'external-worker-hook.mjs'));
    const command = hook.command.trim();
    if (!command.endsWith(' ' + script)) return false;
    // Accept only the environment assignments and single executable we emit.
    const prefix = command.slice(0, -script.length - 1);
    return /^(?:AGY_POWERTOOLS_DATA_DIR=(?:[A-Za-z0-9_./:-]+|'(?:[^']|'"'"')*') )?(?:ELECTRON_RUN_AS_NODE=1 )?(?:[A-Za-z0-9_./:-]+|'(?:[^']|'"'"')*')$/.test(prefix);
  });
}

function replaceDirectoryAtomically(targetDir, populateFn) {
  const parentDir = dirname(targetDir);
  mkdirSync(parentDir, { recursive: true, mode: 0o700 });
  const suffix = `${process.pid}-${randomBytes(4).toString('hex')}`;
  const stageDir = `${targetDir}.stage-${suffix}`;
  const backupDir = `${targetDir}.bak-${suffix}`;
  let movedExisting = false;
  try {
    mkdirSync(stageDir, { recursive: true, mode: 0o700 });
    populateFn(stageDir);
    if (existsSync(targetDir)) {
      renameSync(targetDir, backupDir);
      movedExisting = true;
    }
    renameSync(stageDir, targetDir);
  } catch (err) {
    try { rmSync(stageDir, { recursive: true, force: true }); } catch {}
    if (movedExisting && !existsSync(targetDir) && existsSync(backupDir)) {
      try { renameSync(backupDir, targetDir); } catch {}
    }
    throw err;
  }
  if (movedExisting) {
    try { rmSync(backupDir, { recursive: true, force: true }); } catch {}
  }
}

export function sanitizeRemoteExternalSettings(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const permission = typeof src.externalPermission === 'string' && VALID_PERMISSIONS.has(src.externalPermission.trim())
    ? src.externalPermission.trim()
    : DEFAULT_REMOTE_EXTERNAL_SETTINGS.externalPermission;
  const cleanStr = (val, maxLen = 240) => {
    if (typeof val !== 'string' || CONTROL_CHARS_RE.test(val)) return '';
    return val.trim().slice(0, maxLen);
  };
  const cleanEffort = val => {
    const s = cleanStr(val, 32).toLowerCase();
    return VALID_EFFORTS.has(s) ? s : '';
  };
  const rawTier = cleanStr(src.externalCodexServiceTier, 32);
  const serviceTier = SAFE_SERVICE_TIER_RE.test(rawTier) ? rawTier : '';
  return {
    enabled: src.enabled !== false,
    externalSubagents: src.externalSubagents === true,
    externalNativeWakeup: src.externalNativeWakeup !== false,
    externalWorkerTarget: cleanStr(src.externalWorkerTarget, 240),
    externalPermission: permission,
    externalForcePermission: src.externalForcePermission === true,
    externalStepTimeoutMinutes: isStepTimeoutMinutes(src.externalStepTimeoutMinutes) ? src.externalStepTimeoutMinutes : 0,
    externalAllowModelOverride: src.externalAllowModelOverride === true,
    externalWorkerEffort: cleanEffort(src.externalWorkerEffort),
    externalCodexEffort: cleanEffort(src.externalCodexEffort),
    externalClaudeEffort: cleanEffort(src.externalClaudeEffort),
    externalCodexServiceTier: serviceTier
  };
}

export function readRemoteExternalSettings({ home = homedir(), dataDir = '' } = {}) {
  const paths = remoteExternalPaths({ home, dataDir });
  const parsed = readOptionalJsonObject(paths.settingsPath);
  return sanitizeRemoteExternalSettings(parsed.ok ? parsed.data : {});
}

export function updateRemoteExternalSettings({ home = homedir(), dataDir = '', patch = {} } = {}) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return { ok: false, code: 'invalid-patch', error: 'Settings patch must be an object' };
  }
  const paths = remoteExternalPaths({ home, dataDir });
  const existingRes = readOptionalJsonObject(paths.settingsPath);
  if (!existingRes.ok) {
    return { ok: false, code: 'settings-read-failed', error: existingRes.error };
  }
  const next = { ...existingRes.data };
  if (next.enabled === undefined) next.enabled = true;

  if (Object.hasOwn(patch, 'externalSubagents')) {
    next.externalSubagents = Boolean(patch.externalSubagents);
  }
  if (Object.hasOwn(patch, 'externalNativeWakeup')) {
    next.externalNativeWakeup = Boolean(patch.externalNativeWakeup);
  }
  if (Object.hasOwn(patch, 'externalAllowModelOverride')) {
    next.externalAllowModelOverride = Boolean(patch.externalAllowModelOverride);
  }
  if (Object.hasOwn(patch, 'externalForcePermission')) {
    next.externalForcePermission = Boolean(patch.externalForcePermission);
  }
  if (Object.hasOwn(patch, 'externalStepTimeoutMinutes')) {
    if (!isStepTimeoutMinutes(patch.externalStepTimeoutMinutes)) {
      return { ok: false, code: 'invalid-step-timeout', error: 'Invalid step time limit' };
    }
    next.externalStepTimeoutMinutes = patch.externalStepTimeoutMinutes;
  }
  if (Object.hasOwn(patch, 'externalPermission')) {
    const perm = typeof patch.externalPermission === 'string' ? patch.externalPermission.trim() : '';
    if (!VALID_PERMISSIONS.has(perm)) {
      return { ok: false, code: 'invalid-permission', error: `Invalid permission: ${perm}` };
    }
    next.externalPermission = perm;
  }
  if (Object.hasOwn(patch, 'externalWorkerTarget')) {
    const val = typeof patch.externalWorkerTarget === 'string' ? patch.externalWorkerTarget.trim() : '';
    if (CONTROL_CHARS_RE.test(val) || val.length > 240) {
      return { ok: false, code: 'invalid-target', error: 'Invalid worker target' };
    }
    next.externalWorkerTarget = val;
  }
  for (const key of ['externalWorkerEffort', 'externalCodexEffort', 'externalClaudeEffort']) {
    if (Object.hasOwn(patch, key)) {
      const val = typeof patch[key] === 'string' ? patch[key].trim().toLowerCase() : '';
      if (!VALID_EFFORTS.has(val)) {
        return { ok: false, code: 'invalid-effort', error: `Invalid effort for ${key}` };
      }
      next[key] = val;
    }
  }
  if (Object.hasOwn(patch, 'externalCodexServiceTier')) {
    const val = typeof patch.externalCodexServiceTier === 'string' ? patch.externalCodexServiceTier.trim() : '';
    if (CONTROL_CHARS_RE.test(val) || !SAFE_SERVICE_TIER_RE.test(val)) {
      return { ok: false, code: 'invalid-service-tier', error: 'Invalid service tier' };
    }
    next.externalCodexServiceTier = val;
  }

  atomicWriteJson(paths.settingsPath, next, { mode: 0o600, dirMode: 0o700 });
  return { ok: true, settings: sanitizeRemoteExternalSettings(next) };
}

export function inspectRemoteExternalSetup({ home = homedir(), dataDir = '', appDataDir = '', nodePath = process.execPath } = {}) {
  const paths = remoteExternalPaths({ home, dataDir, appDataDir });
  const hasExplicitDataDir = Boolean(dataDir && String(dataDir).trim());
  const mcpRes = readOptionalJsonObject(paths.mcpConfigPath);
  const hooksRes = readOptionalJsonObject(paths.hooksConfigPath);
  const mcpEntry = mcpRes.ok ? mcpRes.data?.mcpServers?.[REMOTE_MCP_SERVER_KEY] : null;
  let mcpRuntimeDir = '';
  if (Array.isArray(mcpEntry?.args)) {
    for (const arg of mcpEntry.args) {
      if (typeof arg === 'string' && /(?:^|[\\/])scripts[\\/]external-agent-mcp\.mjs$/.test(arg.trim())) {
        mcpRuntimeDir = dirname(dirname(arg.trim()));
        break;
      }
    }
  }

  const pluginRoot = isVerifiedPowertoolsRoot(paths.pluginDir);
  const pluginHasMcp = Boolean(pluginRoot && existsSync(join(pluginRoot, 'mcp_config.json')));
  const standaloneRoot = isVerifiedPowertoolsRoot(mcpRuntimeDir || paths.standaloneRuntimeDir);

  let installMode = 'none';
  let runtimeDir = '';
  if (mcpEntry && standaloneRoot) {
    installMode = 'standalone';
    runtimeDir = standaloneRoot;
  } else if (pluginHasMcp) {
    installMode = 'plugin';
    runtimeDir = pluginRoot;
  } else if (standaloneRoot) {
    runtimeDir = standaloneRoot;
  } else if (pluginRoot) {
    runtimeDir = pluginRoot;
  }
  if (installMode === 'plugin' && !hasExplicitDataDir) {
    paths.dataDir = paths.legacyPluginDataDir;
    paths.settingsPath = join(paths.dataDir, 'settings.json');
  }

  const mcpConfigured = installMode === 'plugin'
    ? pluginHasMcp
    : Boolean(mcpEntry && standaloneRoot && existsSync(join(standaloneRoot, 'scripts', 'external-agent-mcp.mjs')));

  const globalHookEntry = hooksRes.ok ? hooksRes.data?.[REMOTE_WAKEUP_HOOK_KEY] : null;
  const globalHookConfigured = Boolean(
    globalHookEntry && globalHookEntry.enabled !== false && Array.isArray(globalHookEntry.PreToolUse) && globalHookEntry.PreToolUse.length > 0
  );
  let pluginHookConfigured = false;
  if (installMode === 'plugin' && pluginRoot) {
    const pHooks = readOptionalJsonObject(join(pluginRoot, 'hooks.json'));
    const entry = pHooks.ok ? pHooks.data?.[REMOTE_WAKEUP_HOOK_KEY] : null;
    pluginHookConfigured = Boolean(entry && entry.enabled !== false && Array.isArray(entry.PreToolUse) && entry.PreToolUse.length > 0);
  }
  const effectiveNode = String(nodePath || process.execPath).trim();
  const hookNeedsElectronEnv = !isPlainNodePath(effectiveNode);
  const hookConfigured = installMode === 'plugin'
    ? (pluginHookConfigured || globalHookConfigured)
    : Boolean(globalHookConfigured && (!hookNeedsElectronEnv || hasElectronNodeEnvPrefix(globalHookEntry)));

  const skillConfigured = installMode === 'plugin'
    ? Boolean(pluginRoot && existsSync(join(pluginRoot, 'skills', 'external-subagent', 'SKILL.md')))
    : existsSync(join(paths.skillDir, 'SKILL.md'));

  let wakeupSidecarConfigured = false;
  const validDataDirs = new Set(candidateDirVariants(paths.dataDir));
  const mcpDataDir = mcpEntry?.env?.AGY_POWERTOOLS_DATA_DIR;
  const mcpDataDirConfigured = typeof mcpDataDir === 'string' && validDataDirs.has(resolve(mcpDataDir));
  const hookDataDirConfigured = installMode === 'plugin' || (Array.isArray(globalHookEntry?.PreToolUse) && globalHookEntry.PreToolUse.some(rule =>
    (Array.isArray(rule?.hooks) ? rule.hooks : []).some(hook => {
      const command = typeof hook?.command === 'string' ? hook.command : '';
      return [...validDataDirs].some(dir => command.includes(`AGY_POWERTOOLS_DATA_DIR=${shellQuotePosix(dir)}`));
    })
  ));
  if (installMode === 'plugin') {
    const pluginSidecar = Boolean(pluginRoot && existsSync(join(pluginRoot, 'sidecars', 'inspector', 'sidecar.json')));
    let managedWakeup = false;
    try {
      const plugin = JSON.parse(readFileSync(join(paths.wakeupPluginDir, 'plugin.json'), 'utf8'));
      const sidecar = JSON.parse(readFileSync(paths.wakeupSidecarConfigPath, 'utf8'));
      managedWakeup = plugin?.name === REMOTE_WAKEUP_PLUGIN_DIR_NAME
        && hasManagedMarker(paths.wakeupPluginDir)
        && Array.isArray(sidecar?.args)
        && sidecar.args.some(arg => typeof arg === 'string' && /external-wakeup-sidecar\.mjs$/.test(arg));
    } catch {}
    wakeupSidecarConfigured = pluginSidecar || managedWakeup;
  } else if (installMode === 'standalone' && runtimeDir) {
    const expectedScript = join(runtimeDir, 'scripts', 'external-wakeup-sidecar.mjs');
    const validScripts = new Set(candidateDirVariants(expectedScript));
    try {
      const plugin = JSON.parse(readFileSync(join(paths.wakeupPluginDir, 'plugin.json'), 'utf8'));
      const sidecar = JSON.parse(readFileSync(paths.wakeupSidecarConfigPath, 'utf8'));
      const scriptMatches = Array.isArray(sidecar?.args) && sidecar.args.some(arg => {
        if (typeof arg !== 'string' || !arg.trim()) return false;
        const value = arg.trim();
        if (validScripts.has(resolve(value))) return true;
        try { return existsSync(value) && validScripts.has(realpathSync(value)); } catch { return false; }
      });
      const nodeEnvMatches = isPlainNodePath(effectiveNode) || sidecar?.env?.ELECTRON_RUN_AS_NODE === '1';
      const configuredDataDir = sidecar?.env?.AGY_POWERTOOLS_DATA_DIR;
      const dataDirMatches = typeof configuredDataDir === 'string' && validDataDirs.has(resolve(configuredDataDir));
      wakeupSidecarConfigured = Boolean(
        existsSync(expectedScript)
        && plugin?.name === REMOTE_WAKEUP_PLUGIN_DIR_NAME
        && scriptMatches
        && nodeEnvMatches
        && dataDirMatches
      );
    } catch {}
  }

  const runtimeVersion = runtimeDir ? readPackageVersion(runtimeDir) : '';
  const installed = Boolean(runtimeDir && mcpConfigured && skillConfigured);
  const dataDirConfigured = installMode === 'plugin'
    ? true
    : installMode === 'standalone' && mcpDataDirConfigured && hookDataDirConfigured && wakeupSidecarConfigured;
  const standaloneHookConfigured = installMode !== 'standalone' || hookDataDirConfigured;
  const effectiveHookConfigured = hookConfigured && standaloneHookConfigured;
  const hookMissing = Boolean(installed && !effectiveHookConfigured);
  const wakeupSidecarMissing = Boolean(installed && !wakeupSidecarConfigured);

  return {
    installed,
    installMode,
    runtimeDir,
    runtimeVersion,
    mcpConfigured,
    hookConfigured: effectiveHookConfigured,
    hookMissing,
    dataDirConfigured,
    wakeupSidecarConfigured,
    wakeupSidecarMissing,
    skillConfigured,
    nodePath: String(nodePath || ''),
    nodeVersion: process.versions.node,
    settings: readRemoteExternalSettings({ home, dataDir: paths.dataDir }),
    paths: {
      runtimeDir: paths.standaloneRuntimeDir,
      dataDir: paths.dataDir,
      mcpConfigPath: paths.mcpConfigPath,
      hooksConfigPath: paths.hooksConfigPath,
      skillDir: paths.skillDir,
      wakeupPluginDir: paths.wakeupPluginDir,
      settingsPath: paths.settingsPath
    }
  };
}

export function buildRemoteExternalBundle(sourcePluginDir) {
  const root = isVerifiedPowertoolsRoot(sourcePluginDir);
  if (!root) {
    throw new Error('Source agy-powertools directory is invalid');
  }
  const version = readPackageVersion(root);
  const files = [];
  let totalBytes = 0;

  function visit(absPath) {
    const st = lstatSync(absPath);
    if (st.isSymbolicLink()) return;
    if (st.isDirectory()) {
      for (const name of readdirSync(absPath).sort()) {
        visit(join(absPath, name));
      }
      return;
    }
    if (!st.isFile()) return;
    const rel = relative(root, absPath).replaceAll('\\', '/');
    if (!isSafeBundleRelPath(rel)) throw new Error(`Invalid bundle path: ${rel}`);
    // Skip browser-only UI bundles that are never imported by the remote MCP/agent runtime.
    if (rel.startsWith('lib/native-') || rel === 'lib/office-preview-vendor.js' || rel === 'lib/calendar-vendor.js') return;
    const bytes = readFileSync(absPath);
    totalBytes += bytes.length;
    if (totalBytes > MAX_BUNDLE_BYTES || files.length >= MAX_BUNDLE_FILES) {
      throw new Error('Remote external subagent bundle exceeds size limit');
    }
    files.push({ path: rel, data: bytes.toString('base64') });
  }

  for (const item of REMOTE_BUNDLE_ROOTS) {
    const target = join(root, item);
    if (!existsSync(target)) continue;
    visit(target);
  }

  const payload = { format: 1, id: 'agy-powertools-remote-mcp', version, files };
  return {
    version,
    fileCount: files.length,
    bundleBase64: gzipSync(Buffer.from(JSON.stringify(payload), 'utf8')).toString('base64')
  };
}

export function applyRemoteExternalBundle({
  home = homedir(),
  dataDir = '',
  appDataDir = '',
  bundleBase64 = '',
  nodePath = process.execPath,
  initialSettings = {}
} = {}) {
  if (typeof bundleBase64 !== 'string' || !bundleBase64.trim()) {
    return { ok: false, code: 'invalid-bundle', error: 'Remote bundle payload is required' };
  }
  const cleanB64 = bundleBase64.trim();
  if (cleanB64.length > MAX_BUNDLE_BASE64_CHARS) {
    return { ok: false, code: 'bundle-too-large', error: 'Remote bundle exceeds maximum allowed size' };
  }
  let bundle;
  try {
    const rawJson = gunzipSync(Buffer.from(cleanB64, 'base64'), { maxOutputLength: MAX_BUNDLE_JSON_BYTES }).toString('utf8');
    bundle = JSON.parse(rawJson);
  } catch (err) {
    if (err?.code === 'ERR_BUFFER_TOO_LARGE' || /maxOutputLength/i.test(String(err?.message || ''))) {
      return { ok: false, code: 'bundle-too-large', error: 'Remote bundle exceeds maximum allowed size' };
    }
    return { ok: false, code: 'invalid-bundle', error: `Failed to decode remote bundle: ${err?.message || 'parse error'}` };
  }
  if (bundle?.format !== 1 || bundle.id !== 'agy-powertools-remote-mcp' || !Array.isArray(bundle.files) || bundle.files.length === 0 || bundle.files.length > MAX_BUNDLE_FILES) {
    return { ok: false, code: 'invalid-bundle', error: 'Remote bundle schema is invalid' };
  }

  let totalBytes = 0;
  const seenPaths = new Set();
  const decodedFiles = [];
  let pkgBuf = null;
  for (const entry of bundle.files) {
    if (!entry || !isSafeBundleRelPath(entry.path) || typeof entry.data !== 'string') {
      return { ok: false, code: 'invalid-bundle', error: `Invalid file entry in remote bundle: ${String(entry?.path || '')}` };
    }
    if (seenPaths.has(entry.path)) {
      return { ok: false, code: 'invalid-bundle', error: `Duplicate file entry in remote bundle: ${entry.path}` };
    }
    seenPaths.add(entry.path);
    const buf = Buffer.from(entry.data, 'base64');
    totalBytes += buf.length;
    if (totalBytes > MAX_BUNDLE_BYTES) {
      return { ok: false, code: 'bundle-too-large', error: 'Remote bundle exceeds maximum allowed size' };
    }
    if (entry.path === 'package.json') pkgBuf = buf;
    decodedFiles.push({ path: entry.path, buf });
  }

  for (const requiredRel of REQUIRED_BUNDLE_FILES) {
    if (!seenPaths.has(requiredRel)) {
      return { ok: false, code: 'incomplete-bundle', error: `Remote bundle is missing required file: ${requiredRel}` };
    }
  }
  let bundleVersion = '';
  try {
    const pkg = JSON.parse(pkgBuf.toString('utf8'));
    if (pkg?.name !== 'agy-powertools' || typeof pkg?.version !== 'string' || !pkg.version.trim()) {
      return { ok: false, code: 'invalid-bundle', error: 'Remote bundle package.json is invalid' };
    }
    bundleVersion = pkg.version.trim();
  } catch {
    return { ok: false, code: 'invalid-bundle', error: 'Remote bundle package.json is unreadable' };
  }

  const paths = remoteExternalPaths({ home, dataDir, appDataDir });
  // Refuse to clobber malformed user config files or unmanaged directories before writing anything.
  const mcpRes = readOptionalJsonObject(paths.mcpConfigPath);
  if (!mcpRes.ok) return { ok: false, code: 'mcp-config-invalid', error: mcpRes.error };
  const hooksRes = readOptionalJsonObject(paths.hooksConfigPath);
  if (!hooksRes.ok) return { ok: false, code: 'hooks-config-invalid', error: hooksRes.error };
  const { mcpServers: existingServers = {} } = mcpRes.data;
  if (!existingServers || typeof existingServers !== 'object' || Array.isArray(existingServers)) {
    return { ok: false, code: 'mcp-config-invalid', error: 'Configuration conflict: mcpServers must be an object' };
  }
  const existingMcp = existingServers[REMOTE_MCP_SERVER_KEY];
  if (Object.hasOwn(existingServers, REMOTE_MCP_SERVER_KEY) && !isManagedMcpEntry(existingMcp, paths.standaloneRuntimeDir)) {
    return { ok: false, code: 'mcp-entry-conflict', error: 'MCP conflict: unmanaged entry ' + REMOTE_MCP_SERVER_KEY };
  }
  const existingHook = hooksRes.data[REMOTE_WAKEUP_HOOK_KEY];
  if (Object.hasOwn(hooksRes.data, REMOTE_WAKEUP_HOOK_KEY) && !isManagedHookEntry(existingHook, paths.standaloneRuntimeDir)) {
    return { ok: false, code: 'hook-entry-conflict', error: 'Hook conflict: unmanaged entry ' + REMOTE_WAKEUP_HOOK_KEY };
  }
  const existingEnv = { ...existingMcp?.env };
  delete existingEnv.ELECTRON_RUN_AS_NODE;
  const settingsRes = readOptionalJsonObject(paths.settingsPath);
  if (!settingsRes.ok) return { ok: false, code: 'settings-invalid', error: settingsRes.error };
  let settingsForDeployment = settingsRes.data;
  const migratingLegacyData = resolve(paths.dataDir) !== resolve(paths.legacyPluginDataDir);
  if (!settingsRes.exists && migratingLegacyData) {
    const legacySettings = readOptionalJsonObject(join(paths.legacyPluginDataDir, 'settings.json'));
    if (legacySettings.ok && legacySettings.exists) settingsForDeployment = legacySettings.data;
  }
  if (!isSafeToManageRuntimeDir(paths.standaloneRuntimeDir)) {
    return { ok: false, code: 'unmanaged-runtime-dir', error: `Refusing to overwrite unmanaged directory: ${paths.standaloneRuntimeDir}` };
  }
  if (!isSafeToManageSkillDir(paths.skillDir)) {
    return { ok: false, code: 'unmanaged-skill-dir', error: `Refusing to overwrite unmanaged skill directory: ${paths.skillDir}` };
  }
  if (!isSafeToManageWakeupPluginDir(paths.wakeupPluginDir)) {
    return { ok: false, code: 'unmanaged-wakeup-plugin-dir', error: `Refusing to overwrite unmanaged wakeup plugin directory: ${paths.wakeupPluginDir}` };
  }
  if (migratingLegacyData && !existsSync(join(paths.dataDir, 'external-workers'))) {
    copyLegacyExternalWorkers(
      join(paths.legacyPluginDataDir, 'external-workers'),
      join(paths.dataDir, 'external-workers')
    );
  }
  if (migratingLegacyData) {
    migrateLegacyAiProviders(
      join(paths.legacyPluginDataDir, 'ai-providers.json'),
      join(paths.dataDir, 'ai-providers.json')
    );
  }

  const runtimeDir = paths.standaloneRuntimeDir;
  const effectiveNode = String(nodePath || process.execPath).trim();
  const isPlainNodeBinary = isPlainNodePath(effectiveNode);
  const mcpScriptPath = join(runtimeDir, 'scripts', 'external-agent-mcp.mjs');
  const hookScriptPath = join(runtimeDir, 'scripts', 'external-worker-hook.mjs');
  const wakeupScriptPath = join(runtimeDir, 'scripts', 'external-wakeup-sidecar.mjs');

  const existingRule = existingHook?.PreToolUse[0];
  const hookEntry = {
    enabled: true,
    ...existingHook,
    PreToolUse: [
      {
        ...existingRule,
        matcher: REMOTE_WAKEUP_MATCHER,
        hooks: [
          {
            timeout: 5,
            ...existingRule?.hooks[0],
            type: 'command',
            command: `AGY_POWERTOOLS_DATA_DIR=${shellQuotePosix(paths.dataDir)} ${isPlainNodeBinary ? '' : 'ELECTRON_RUN_AS_NODE=1 '}${shellQuotePosix(effectiveNode)} ${shellQuotePosix(hookScriptPath)}`
          }
        ]
      }
    ]
  };
  const managedMarker = {
    format: 1,
    managedBy: REMOTE_MANAGED_BY,
    version: bundleVersion
  };

  replaceDirectoryAtomically(runtimeDir, stageDir => {
    for (const file of decodedFiles) {
      const dest = join(stageDir, file.path);
      mkdirSync(dirname(dest), { recursive: true, mode: 0o700 });
      writeFileSync(dest, file.buf);
    }
    // Write runtime-local hooks.json so isPreToolHookConfigured(pluginRoot) sees it.
    atomicWriteJson(join(stageDir, 'hooks.json'), {
      [REMOTE_WAKEUP_HOOK_KEY]: hookEntry
    }, { mode: 0o600, dirMode: 0o700 });
    atomicWriteJson(join(stageDir, REMOTE_MANAGED_MARKER_FILE), managedMarker, { mode: 0o600, dirMode: 0o700 });
  });

  // Install skill files atomically to ~/.gemini/config/skills/external-subagent/
  replaceDirectoryAtomically(paths.skillDir, stageDir => {
    for (const file of decodedFiles) {
      if (!file.path.startsWith('skills/external-subagent/')) continue;
      const rel = file.path.slice('skills/external-subagent/'.length);
      const dest = join(stageDir, rel);
      mkdirSync(dirname(dest), { recursive: true, mode: 0o700 });
      writeFileSync(dest, file.buf);
    }
    atomicWriteJson(join(stageDir, REMOTE_MANAGED_MARKER_FILE), managedMarker, { mode: 0o600, dirMode: 0o700 });
  });

  const sidecarEnv = {
    AGY_POWERTOOLS_VERSION: bundleVersion,
    AGY_POWERTOOLS_DATA_DIR: paths.dataDir,
    NODE_USE_ENV_PROXY: '0',
    ...(isPlainNodeBinary ? {} : { ELECTRON_RUN_AS_NODE: '1' })
  };
  replaceDirectoryAtomically(paths.wakeupPluginDir, stageDir => {
    atomicWriteJson(join(stageDir, 'plugin.json'), {
      name: REMOTE_WAKEUP_PLUGIN_DIR_NAME,
      displayName: 'Agy Powertools Remote Wakeup',
      version: bundleVersion,
      description: 'Lightweight headless wakeup bridge for Agy Powertools remote external subagents.'
    }, { mode: 0o600, dirMode: 0o700 });
    atomicWriteJson(join(stageDir, 'sidecars', REMOTE_WAKEUP_SIDECAR_ID, 'sidecar.json'), {
      command: effectiveNode,
      args: [wakeupScriptPath],
      env: sidecarEnv,
      restart_policy: 'always',
      display_name: 'Powertools Remote Wakeup',
      description: 'Delivers native reactive wakeup notifications for remote Powertools external subagents.',
      has_web_ui: false,
      agent_permissions: { allows_user_interactions: false }
    }, { mode: 0o600, dirMode: 0o700 });
    atomicWriteJson(join(stageDir, REMOTE_MANAGED_MARKER_FILE), managedMarker, { mode: 0o600, dirMode: 0o700 });
  });

  // Merge non-destructively into ~/.gemini/config/hooks.json.
  const nextHooks = { ...hooksRes.data, [REMOTE_WAKEUP_HOOK_KEY]: hookEntry };
  atomicWriteJson(paths.hooksConfigPath, nextHooks, { mode: 0o600, dirMode: 0o700 });

  // Merge non-destructively into ~/.gemini/config/mcp_config.json.
  const nextMcp = {
    ...mcpRes.data,
    mcpServers: {
      ...existingServers,
      [REMOTE_MCP_SERVER_KEY]: {
        ...existingMcp,
        command: effectiveNode,
        args: [mcpScriptPath],
        env: {
          ...existingEnv,
          NODE_USE_ENV_PROXY: '0',
          AGY_POWERTOOLS_DATA_DIR: paths.dataDir,
          ...(isPlainNodeBinary ? {} : { ELECTRON_RUN_AS_NODE: '1' })
        }
      }
    }
  };
  atomicWriteJson(paths.mcpConfigPath, nextMcp, { mode: 0o600, dirMode: 0o700 });

  // Initialize remote settings.json without overwriting existing user-configured remote values.
  const seed = sanitizeRemoteExternalSettings(initialSettings);
  const nextSettings = { ...settingsForDeployment };
  if (nextSettings.enabled === undefined) nextSettings.enabled = true;
  nextSettings.externalSubagents = true;
  if (nextSettings.externalNativeWakeup === undefined) nextSettings.externalNativeWakeup = seed.externalNativeWakeup;
  if (nextSettings.externalWorkerTarget === undefined && seed.externalWorkerTarget) nextSettings.externalWorkerTarget = seed.externalWorkerTarget;
  if (nextSettings.externalPermission === undefined) nextSettings.externalPermission = 'read-only';
  if (nextSettings.externalAllowModelOverride === undefined) nextSettings.externalAllowModelOverride = false;
  if (nextSettings.externalWorkerEffort === undefined && seed.externalWorkerEffort) nextSettings.externalWorkerEffort = seed.externalWorkerEffort;
  if (nextSettings.externalCodexEffort === undefined && seed.externalCodexEffort) nextSettings.externalCodexEffort = seed.externalCodexEffort;
  if (nextSettings.externalClaudeEffort === undefined && seed.externalClaudeEffort) nextSettings.externalClaudeEffort = seed.externalClaudeEffort;
  if (nextSettings.externalCodexServiceTier === undefined && seed.externalCodexServiceTier) nextSettings.externalCodexServiceTier = seed.externalCodexServiceTier;
  atomicWriteJson(paths.settingsPath, nextSettings, { mode: 0o600, dirMode: 0o700 });

  return {
    ok: true,
    reconnectRequired: true,
    setup: inspectRemoteExternalSetup({ home, dataDir, appDataDir, nodePath: effectiveNode })
  };
}

export function removeRemoteExternalSetup({ home = homedir(), dataDir = '', appDataDir = '', nodePath = process.execPath } = {}) {
  const paths = remoteExternalPaths({ home, dataDir, appDataDir });
  const removed = { mcp: false, hook: false, skill: false, runtime: false, wakeupSidecar: false };
  const mcpRes = readOptionalJsonObject(paths.mcpConfigPath);
  if (
    mcpRes.ok
    && mcpRes.exists
    && mcpRes.data?.mcpServers
    && Object.hasOwn(mcpRes.data.mcpServers, REMOTE_MCP_SERVER_KEY)
    && isManagedMcpEntry(mcpRes.data.mcpServers[REMOTE_MCP_SERVER_KEY], paths.standaloneRuntimeDir)
  ) {
    const nextServers = { ...mcpRes.data.mcpServers };
    delete nextServers[REMOTE_MCP_SERVER_KEY];
    atomicWriteJson(paths.mcpConfigPath, { ...mcpRes.data, mcpServers: nextServers }, { mode: 0o600, dirMode: 0o700 });
    removed.mcp = true;
  }
  const hooksRes = readOptionalJsonObject(paths.hooksConfigPath);
  if (
    hooksRes.ok
    && hooksRes.exists
    && Object.hasOwn(hooksRes.data, REMOTE_WAKEUP_HOOK_KEY)
    && isManagedHookEntry(hooksRes.data[REMOTE_WAKEUP_HOOK_KEY], paths.standaloneRuntimeDir)
  ) {
    const nextHooks = { ...hooksRes.data };
    delete nextHooks[REMOTE_WAKEUP_HOOK_KEY];
    atomicWriteJson(paths.hooksConfigPath, nextHooks, { mode: 0o600, dirMode: 0o700 });
    removed.hook = true;
  }
  if (existsSync(paths.skillDir) && isSafeToManageSkillDir(paths.skillDir)) {
    rmSync(paths.skillDir, { recursive: true, force: true });
    removed.skill = true;
  }
  if (existsSync(paths.standaloneRuntimeDir) && isSafeToManageRuntimeDir(paths.standaloneRuntimeDir)) {
    rmSync(paths.standaloneRuntimeDir, { recursive: true, force: true });
    removed.runtime = true;
  }
  if (existsSync(paths.wakeupPluginDir) && isSafeToManageWakeupPluginDir(paths.wakeupPluginDir)) {
    rmSync(paths.wakeupPluginDir, { recursive: true, force: true });
    removed.wakeupSidecar = true;
  }

  const settingsRes = readOptionalJsonObject(paths.settingsPath);
  if (settingsRes.ok && settingsRes.exists && (removed.mcp || removed.runtime)) {
    atomicWriteJson(paths.settingsPath, { ...settingsRes.data, externalSubagents: false }, { mode: 0o600, dirMode: 0o700 });
  }

  return {
    ok: true,
    reconnectRequired: true,
    removed,
    setup: inspectRemoteExternalSetup({ home, dataDir, appDataDir, nodePath })
  };
}

export async function stopRemoteWakeupSidecars({ dataDir = '', extraDataDirs = [], home = homedir(), fetchFn = globalThis.fetch } = {}) {
  const suppliedDataDirs = Array.isArray(dataDir) ? dataDir : [dataDir];
  const dataDirs = [...new Set([...(suppliedDataDirs.filter(value => typeof value === 'string' && value.trim()).length ? suppliedDataDirs : [join(resolve(home), '.gemini', 'antigravity', 'plugin_data', 'agy-powertools')]), ...(Array.isArray(extraDataDirs) ? extraDataDirs : [])]
    .filter(value => typeof value === 'string' && value.trim()).map(value => resolve(value)))];
  const stopped = [];
  if (typeof fetchFn !== 'function') return { stopped };
  for (const baseDir of dataDirs) {
    const runtimeDir = join(baseDir, 'runtime');
    if (!existsSync(runtimeDir)) continue;
    for (const name of readdirSync(runtimeDir)) {
      const match = /^([1-9]\d*)-[\da-f-]+\.json$/i.exec(name);
      if (!match) continue;
      const pid = Number(match[1]);
      const file = join(runtimeDir, name);
      let record;
      try { record = JSON.parse(readFileSync(file, 'utf8')); } catch { continue; }
      if (record?.id !== 'agy-powertools' || !Number.isInteger(record.port) || record.port < 1 || record.port > 65535 || !/^[a-f\d]{48}$/i.test(record.token || '')) continue;
      const url = `http://127.0.0.1:${record.port}`;
      let healthResponse;
      try {
        healthResponse = await fetchFn(`${url}/health`, {
          headers: { authorization: `Bearer ${record.token}` },
          signal: AbortSignal.timeout(1500)
        });
      } catch (error) {
        const code = error?.cause?.code || error?.code || '';
        if (code === 'ECONNREFUSED') {
          let alive = true;
          try { process.kill(pid, 0); } catch (pidError) { alive = pidError?.code !== 'ESRCH'; }
          if (!alive) { try { rmSync(file, { force: true }); } catch {} }
        }
        continue;
      }
      if (!healthResponse?.ok) continue;
      let body;
      try { body = await healthResponse.json(); } catch { continue; }
      if (body?.id !== 'agy-powertools' || body?.mode !== REMOTE_WAKEUP_SIDECAR_MODE) continue;
      try {
        const response = await fetchFn(`${url}/stop`, {
          method: 'POST',
          headers: { authorization: `Bearer ${record.token}` },
          signal: AbortSignal.timeout(4000)
        });
        if (!response?.ok) continue;
        if (existsSync(file)) rmSync(file, { force: true });
        stopped.push(name);
      } catch {}
    }
  }
  return { stopped };
}

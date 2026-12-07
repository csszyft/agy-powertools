import { existsSync, lstatSync, mkdirSync, openSync, closeSync, fstatSync, readSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

export const PLUGIN_ID = 'agy-powertools-mods-custom-ui';
export const PLUGIN_VERSION = '1.2.0';
export const EXTRA_JS_MAX_BYTES = 256 * 1024;

export const DEFAULT_MOD_CONFIG = Object.freeze({
  enabled: true,
  modules: Object.freeze({
    independentPopoverQuotaFilter: true,
    quickEffortPicker: true,
    composerCacheTtl: true,
    firstTurnZhTitle: true,
    customTextTweaks: true,
    account5hCountdown: true,
    telemetryReminder: true
  })
});

function resolveRealIfLink(targetPath) {
  try {
    const st = lstatSync(targetPath);
    if (st.isSymbolicLink()) {
      const real = typeof realpathSync.native === 'function' ? realpathSync.native(targetPath) : realpathSync(targetPath);
      if (statSync(real).isDirectory()) return real;
    }
  } catch {}
  return targetPath;
}

export function resolveModPaths(home = homedir(), env = process.env) {
  const resolvedHome = resolve(home);
  const geminiRoot = resolveRealIfLink(join(resolvedHome, '.gemini'));
  const appRoot = env.ANTIGRAVITY_APP_DATA_DIR
    ? resolve(env.ANTIGRAVITY_APP_DATA_DIR)
    : resolveRealIfLink(join(geminiRoot, 'antigravity'));
  const pluginDir = join(geminiRoot, 'config', 'plugins', PLUGIN_ID);
  const dataDir = join(appRoot, 'plugin_data', PLUGIN_ID);
  const powertoolsDataDir = join(appRoot, 'plugin_data', 'agy-powertools');
  return {
    home: resolvedHome,
    geminiRoot,
    appRoot,
    configFile: join(geminiRoot, 'config', 'config.json'),
    pluginDir,
    dataDir,
    configPath: join(dataDir, 'config.json'),
    extraJsPath: join(dataDir, 'extra.js'),
    runtimePath: join(dataDir, 'runtime.json'),
    powertoolsDataDir
  };
}

export function resolveDevToolsPortFile({ platform = process.platform, env = process.env, home = homedir() } = {}) {
  if (env.AGY_DEVTOOLS_PORT_FILE) return resolve(env.AGY_DEVTOOLS_PORT_FILE);
  if (platform === 'win32') {
    const appData = env.APPDATA || join(home, 'AppData', 'Roaming');
    return join(appData, 'Antigravity', 'DevToolsActivePort');
  }
  if (platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort');
  }
  const xdgConfig = env.XDG_CONFIG_HOME || join(home, '.config');
  return join(xdgConfig, 'Antigravity', 'DevToolsActivePort');
}

export function sanitizeModConfig(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const rawMods = src.modules && typeof src.modules === 'object' && !Array.isArray(src.modules) ? src.modules : {};
  return {
    enabled: src.enabled !== false,
    modules: {
      independentPopoverQuotaFilter: rawMods.independentPopoverQuotaFilter !== false,
      quickEffortPicker: rawMods.quickEffortPicker !== false,
      composerCacheTtl: rawMods.composerCacheTtl !== false,
      firstTurnZhTitle: rawMods.firstTurnZhTitle !== false,
      customTextTweaks: rawMods.customTextTweaks !== false,
      account5hCountdown: rawMods.account5hCountdown !== false,
      telemetryReminder: rawMods.telemetryReminder !== false
    }
  };
}

export function atomicWriteJson(filePath, data) {
  const dir = dirname(filePath);
  mkdirSync(dir, { recursive: true });
  const tmp = join(dir, `.ptmod-${randomUUID()}.tmp`);
  try {
    writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
    renameSync(tmp, filePath);
  } finally {
    try { if (existsSync(tmp)) unlinkSync(tmp); } catch {}
  }
}

export function loadOrInitModConfig(dataDir) {
  mkdirSync(dataDir, { recursive: true });
  const configPath = join(dataDir, 'config.json');
  if (!existsSync(configPath)) {
    const initial = sanitizeModConfig(DEFAULT_MOD_CONFIG);
    try { atomicWriteJson(configPath, initial); } catch {}
    return initial;
  }
  try {
    const parsed = JSON.parse(readFileSync(configPath, 'utf8'));
    return sanitizeModConfig(parsed);
  } catch {
    return sanitizeModConfig(DEFAULT_MOD_CONFIG);
  }
}

export function statStamp(filePath) {
  try {
    const st = statSync(filePath);
    return st.isFile() ? `${st.mtimeMs}:${st.size}` : '';
  } catch {
    return '';
  }
}

export function loadBoundedTextFile(filePath, maxBytes = EXTRA_JS_MAX_BYTES) {
  let fd;
  try {
    fd = openSync(filePath, 'r');
    const st = fstatSync(fd);
    if (!st.isFile() || st.size === 0 || st.size > maxBytes) return '';
    const buf = Buffer.alloc(maxBytes + 1);
    let total = 0;
    while (total < buf.length) {
      const n = readSync(fd, buf, total, buf.length - total, null);
      if (!n) break;
      total += n;
    }
    if (total <= maxBytes) {
      return buf.toString('utf8', 0, total).replace(/^\uFEFF/, '');
    }
  } catch {} finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch {}
    }
  }
  return '';
}

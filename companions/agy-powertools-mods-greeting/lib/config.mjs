import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

export const PLUGIN_ID = 'agy-powertools-mods-greeting';
export const PLUGIN_VERSION = '1.0.3';
export const MAX_HONORIFIC_LENGTH = 24;

// 默认留空：不替换原生欢迎语中的账户名称，用户在外观设置填写后才生效
export const DEFAULT_MOD_CONFIG = Object.freeze({
  enabled: true,
  honorific: ''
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
  return {
    home: resolvedHome,
    geminiRoot,
    appRoot,
    configFile: join(geminiRoot, 'config', 'config.json'),
    pluginDir,
    dataDir,
    configPath: join(dataDir, 'config.json'),
    runtimePath: join(dataDir, 'runtime.json')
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

export function sanitizeHonorific(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\r\n\u0000-\u001f\u00b7\u2022\u2027\u30fb]/g, '')
    .trim()
    .slice(0, MAX_HONORIFIC_LENGTH);
}

export function sanitizeModConfig(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    enabled: src.enabled !== false,
    honorific: sanitizeHonorific(src.honorific)
  };
}

export function atomicWriteJson(filePath, data) {
  const dir = dirname(filePath);
  mkdirSync(dir, { recursive: true });
  const tmp = join(dir, `.ptmod-greeting-${randomUUID()}.tmp`);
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

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, platform as osPlatform } from 'node:os';
import { dirname, join, resolve } from 'node:path';

export const PLUGIN_ID = 'agy-powertools-mods-rt-login';
export const PLUGIN_VERSION = '1.2.1';

export function normalizeEmail(raw) {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return /^[^\s@"\\]+@[^\s@"\\]+\.[^\s@"\\]+$/.test(s) ? s : '';
}

export function resolveModPaths(customHome, env = process.env, platform = osPlatform()) {
  const home = resolve(customHome || env.HOME || env.USERPROFILE || homedir());
  const geminiRoot = join(home, '.gemini');
  const appRoot = env.ANTIGRAVITY_APP_DATA_DIR
    ? resolve(env.ANTIGRAVITY_APP_DATA_DIR)
    : join(geminiRoot, 'antigravity');
  const pluginDir = join(geminiRoot, 'config', 'plugins', PLUGIN_ID);
  const dataDir = join(appRoot, 'plugin_data', PLUGIN_ID);
  const powertoolsDataDir = join(appRoot, 'plugin_data', 'agy-powertools');
  return {
    home,
    platform,
    pluginDir,
    dataDir,
    statePath: join(dataDir, 'state.json'),
    runtimePath: join(dataDir, 'runtime-status.json'),
    powertoolsDataDir,
    powertoolsAccountsPath: join(powertoolsDataDir, 'accounts.json'),
    powertoolsTimelinePath: join(powertoolsDataDir, 'account-timeline.json')
  };
}

export function resolveDevToolsPortFile(customHome, env = process.env, platform = osPlatform()) {
  if (env.AGY_DEVTOOLS_PORT_FILE) return resolve(env.AGY_DEVTOOLS_PORT_FILE);
  const home = resolve(customHome || env.HOME || env.USERPROFILE || homedir());
  if (platform === 'win32') {
    const appData = env.APPDATA || join(home, 'AppData', 'Roaming');
    return join(appData, 'Antigravity', 'DevToolsActivePort');
  }
  if (platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort');
  }
  const configHome = env.XDG_CONFIG_HOME || join(home, '.config');
  return join(configHome, 'Antigravity', 'DevToolsActivePort');
}

export function atomicWriteJson(filePath, data) {
  const dir = dirname(filePath);
  mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
    renameSync(tmp, filePath);
  } catch (err) {
    try { rmSync(tmp, { force: true }); } catch {}
    throw err;
  }
}

export function statStamp(filePath) {
  try {
    const st = statSync(filePath);
    return `${st.size}:${Math.floor(st.mtimeMs)}`;
  } catch {
    return '';
  }
}

export function sanitizeRtState(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const rawAccounts = src.accounts && typeof src.accounts === 'object' && !Array.isArray(src.accounts) ? src.accounts : {};
  const accounts = {};
  for (const [k, v] of Object.entries(rawAccounts)) {
    const email = normalizeEmail(k || v?.email);
    if (!email || !v || typeof v !== 'object') continue;
    const loginMethod = v.loginMethod === 'rt' ? 'rt' : (v.loginMethod === 'oauth' ? 'oauth' : '');
    if (!loginMethod) continue;
    const missingAiCodeScope = typeof v.missingAiCodeScope === 'boolean' ? v.missingAiCodeScope : null;
    const pendingSwitchSinceMs = Number.isFinite(v.pendingSwitchSinceMs) && v.pendingSwitchSinceMs > 0 ? v.pendingSwitchSinceMs : null;
    accounts[email] = {
      email,
      loginMethod,
      missingAiCodeScope,
      pendingSwitchSinceMs,
      updatedAtMs: Number.isFinite(v.updatedAtMs) ? v.updatedAtMs : Date.now()
    };
  }
  return {
    version: 1,
    enabled: src.enabled !== false,
    migratedFromAccountsJson: Boolean(src.migratedFromAccountsJson),
    accounts
  };
}

export function loadOrInitRtState(paths = resolveModPaths()) {
  mkdirSync(paths.dataDir, { recursive: true });
  let state = sanitizeRtState({});
  let dirty = false;
  if (existsSync(paths.statePath)) {
    try {
      state = sanitizeRtState(JSON.parse(readFileSync(paths.statePath, 'utf8')));
    } catch {
      dirty = true;
    }
  } else {
    dirty = true;
  }

  // 自动从旧版 accounts.json 一次性迁移已有的 RT 账号标记与本地语音权限识别结果
  if (!state.migratedFromAccountsJson && existsSync(paths.powertoolsAccountsPath)) {
    try {
      const pt = JSON.parse(readFileSync(paths.powertoolsAccountsPath, 'utf8'));
      for (const acct of Array.isArray(pt?.accounts) ? pt.accounts : []) {
        const email = normalizeEmail(acct?.email);
        if (!email) continue;
        if (acct.loginMethod === 'rt' && !state.accounts[email]) {
          state.accounts[email] = {
            email,
            loginMethod: 'rt',
            missingAiCodeScope: typeof acct.missingAiCodeScope === 'boolean' ? acct.missingAiCodeScope : null,
            pendingSwitchSinceMs: null,
            updatedAtMs: Date.now()
          };
          dirty = true;
        }
      }
      state.migratedFromAccountsJson = true;
      dirty = true;
    } catch {}
  }

  if (dirty) {
    try { atomicWriteJson(paths.statePath, state); } catch {}
  }
  return state;
}

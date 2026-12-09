import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLUGIN_ID, PLUGIN_VERSION, atomicWriteJson, loadOrInitModConfig, resolveModPaths } from '../lib/config.mjs';

function hasNonAscii(value) {
  return typeof value === 'string' && /[^\x00-\x7f]/.test(value);
}

function isAsciiNodeExe(value) {
  return typeof value === 'string' && value.length > 0 && !/[^\x20-\x7e]/.test(value) && /(?:^|[\\/])node\.exe$/i.test(value);
}

function resolveWindowsNodeCommand(home, env = process.env) {
  if (process.platform !== 'win32') return 'node';
  const appData = env.APPDATA || '';
  const userProfile = env.USERPROFILE || '';
  const nonAscii = [home, userProfile, appData].some(hasNonAscii);
  if (!nonAscii) return 'node';
  const candidates = [];
  if (isAsciiNodeExe(process.execPath)) candidates.push(process.execPath);
  const whereRes = spawnSync('where.exe', ['node'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
  if (whereRes.status === 0 && whereRes.stdout) {
    for (const line of whereRes.stdout.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (isAsciiNodeExe(trimmed)) candidates.push(trimmed);
    }
  }
  for (const cand of candidates) {
    const check = spawnSync(cand, ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
    if (check.status === 0 && /v(?:2[2-9]|[3-9]\d)\./i.test(`${check.stdout || ''}`)) {
      return cand;
    }
  }
  return 'node';
}

const sourceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const homeIdx = args.indexOf('--home');
const customHome = homeIdx >= 0 ? args[homeIdx + 1] : undefined;
const paths = resolveModPaths(customHome);

let sameDir = false;
try {
  if (existsSync(paths.pluginDir)) {
    sameDir = !relative(realpathSync(sourceRoot), realpathSync(paths.pluginDir));
  }
} catch {}

if (!sameDir) {
  if (existsSync(paths.pluginDir)) {
    if (lstatSync(paths.pluginDir).isSymbolicLink()) {
      throw new Error('Refusing to overwrite symlink target directory');
    }
    try {
      rmSync(paths.pluginDir, { recursive: true, force: true });
    } catch (err) {
      if (err?.code !== 'EPERM' && err?.code !== 'EBUSY') throw err;
    }
  }
  mkdirSync(dirname(paths.pluginDir), { recursive: true });
  cpSync(sourceRoot, paths.pluginDir, { recursive: true, force: true });
}

const nodeCmd = resolveWindowsNodeCommand(paths.home);
if (nodeCmd !== 'node') {
  const sidecarJsonPath = join(paths.pluginDir, 'sidecars', 'injector', 'sidecar.json');
  const spec = JSON.parse(readFileSync(sidecarJsonPath, 'utf8'));
  spec.command = nodeCmd;
  writeFileSync(sidecarJsonPath, JSON.stringify(spec, null, 2) + '\n', 'utf8');
}

const cfg = loadOrInitModConfig(paths.dataDir);
if (existsSync(paths.runtimePath)) {
  try {
    const cur = JSON.parse(readFileSync(paths.runtimePath, 'utf8'));
    if (cur && typeof cur === 'object' && cur.instanceId) {
      atomicWriteJson(paths.runtimePath, { ...cur, reloadRequestedAt: Date.now() });
    }
  } catch {}
}
console.log(`[完成] 已安装 ${PLUGIN_ID} v${PLUGIN_VERSION}`);
console.log(`       插件目录：${paths.pluginDir}`);
console.log(`       配置文件：${paths.configPath}（当前称谓：${cfg.honorific ? `"${cfg.honorific}"` : '默认留空不替换'}）`);
console.log('       使用说明：打开「Powertools -> 设置 -> 常规与外观」即可自由设置或恢复默认首页欢迎语称谓。');

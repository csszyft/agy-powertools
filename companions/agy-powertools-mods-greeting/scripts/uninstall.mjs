import { existsSync, lstatSync, readFileSync, rmSync } from 'node:fs';
import { PLUGIN_ID, resolveModPaths } from '../lib/config.mjs';

const args = process.argv.slice(2);
const homeIdx = args.indexOf('--home');
const customHome = homeIdx >= 0 ? args[homeIdx + 1] : undefined;
const purgeData = args.includes('--purge-data');
const paths = resolveModPaths(customHome);

if (existsSync(paths.runtimePath)) {
  try {
    const rt = JSON.parse(readFileSync(paths.runtimePath, 'utf8'));
    if (Number.isInteger(rt?.pid) && rt.pid > 1 && rt.pid !== process.pid) {
      try { process.kill(rt.pid, 'SIGTERM'); } catch {}
    }
  } catch {}
}

if (existsSync(paths.pluginDir)) {
  if (lstatSync(paths.pluginDir).isSymbolicLink()) {
    throw new Error('Refusing to remove symlink plugin directory');
  }
  rmSync(paths.pluginDir, { recursive: true, force: true });
}

if (purgeData && existsSync(paths.dataDir)) {
  rmSync(paths.dataDir, { recursive: true, force: true });
}

console.log(`[OK] Uninstalled ${PLUGIN_ID}`);
if (!purgeData) {
  console.log(`     Preserved user config in: ${paths.dataDir} (pass --purge-data to remove)`);
}

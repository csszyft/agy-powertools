import { existsSync, rmSync } from 'node:fs';
import { PLUGIN_ID, resolveModPaths } from '../lib/config.mjs';

const args = process.argv.slice(2);
const homeIdx = args.indexOf('--home');
const customHome = homeIdx >= 0 ? args[homeIdx + 1] : undefined;
const purgeData = args.includes('--purge-data');
const paths = resolveModPaths(customHome);

if (existsSync(paths.pluginDir)) {
  rmSync(paths.pluginDir, { recursive: true, force: true });
  console.log(`[完成] 已移除插件目录：${paths.pluginDir}`);
} else {
  console.log(`[提示] 未找到插件目录：${paths.pluginDir}`);
}

if (purgeData && existsSync(paths.dataDir)) {
  rmSync(paths.dataDir, { recursive: true, force: true });
  console.log(`[完成] 已清理插件数据目录：${paths.dataDir}`);
} else {
  console.log(`[保留] 插件私有状态文件已保留：${paths.statePath}`);
}
console.log(`[提示] 已完成卸载 ${PLUGIN_ID}。`);

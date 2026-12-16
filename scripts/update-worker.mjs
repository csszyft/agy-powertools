import { fileURLToPath } from 'node:url';

const [major, minor] = String(process.versions.node || '').split('.').map(Number);
if (!(major > 22 || (major === 22 && minor >= 13))) {
  process.exit(72);
}

const { runUpdateWorkerCli } = await import('../lib/update-manager.mjs');
// The preferred cmd candidate must distinguish a confirmed handoff from a GUI
// executable that silently exits 0 without entering Node mode.
const preferred = process.env.AGY_UPDATE_FROM_CMD === '1' && process.env.AGY_UPDATE_PREFERRED === '1';
delete process.env.AGY_UPDATE_PREFERRED;
const exitCode = await runUpdateWorkerCli(fileURLToPath(import.meta.url), {
  exitProcess: code => process.exit(preferred && code === 0 ? 73 : code)
});
if (exitCode !== 0) process.exitCode = exitCode;

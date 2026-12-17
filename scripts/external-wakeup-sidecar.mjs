import { readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import packageJson from '../package.json' with { type: 'json' };
import { serveRuntime } from '../lib/runtime-control.mjs';
import { defaultDataDir, handleSidecarExternalWake, isAgentApiWakeAvailable, reconcileDeadWorkerBatches } from '../lib/external-wakeup.mjs';

export async function startRemoteWakeupSidecar({
  dataDir = '',
  runtimeDir = '',
  version = packageJson.version,
  env = process.env,
  reconcileIntervalMs = 15_000,
  onError = error => console.error('[remote-wakeup]', error?.message || String(error)),
  serveRuntimeFn = serveRuntime,
  reconcileFn = reconcileDeadWorkerBatches,
  externalWakeFn = handleSidecarExternalWake
} = {}) {
  const effectiveDataDir = dataDir || env?.AGY_POWERTOOLS_DATA_DIR || env?.PLUGIN_DATA || defaultDataDir();
  const effectiveRuntimeDir = runtimeDir || join(effectiveDataDir, 'runtime');
  let shuttingDown = false;
  let reconciling = false;
  let closeRuntime;
  const reportError = error => { try { onError(error); } catch {} };
  const stop = async () => {
    shuttingDown = true;
    if (watchdog) clearInterval(watchdog);
  };
  const health = () => ({
    healthy: true,
    mode: 'ssh-remote-wakeup',
    externalWakeCapable: isAgentApiWakeAvailable(env)
  });
  const watchdog = setInterval(() => {
    if (shuttingDown || reconciling) return;
    let settings;
    try {
      settings = JSON.parse(readFileSync(join(effectiveDataDir, 'settings.json'), 'utf8'));
    } catch (error) {
      if (error?.code !== 'ENOENT') reportError(error);
      return;
    }
    if (!settings || typeof settings !== 'object' || Array.isArray(settings) || settings.enabled === false || settings.externalSubagents !== true) return;
    reconciling = true;
    Promise.resolve()
      .then(() => reconcileFn({ dataDir: effectiveDataDir, env, canContinue: () => !shuttingDown }))
      .catch(reportError)
      .finally(() => { reconciling = false; });
  }, Math.max(1, Number(reconcileIntervalMs) || 15_000));
  watchdog.unref?.();

  try {
    closeRuntime = await serveRuntimeFn({
      directory: effectiveRuntimeDir,
      version,
      stop,
      health,
      onExternalWake: ({ batchId, generation, wakeToken }) => externalWakeFn({
        dataDir: effectiveDataDir,
        batchId,
        generation,
        wakeToken,
        env
      })
    });
  } catch (error) {
    shuttingDown = true;
    clearInterval(watchdog);
    throw error;
  }

  return async () => {
    if (shuttingDown) return;
    await stop();
    try { await closeRuntime?.(); } catch (error) { reportError(error); }
  };
}

const isDirectRun = Boolean(process.argv[1] && basename(resolve(process.argv[1])) === 'external-wakeup-sidecar.mjs');

if (isDirectRun) {
  let close;
  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    try { await close?.(); } catch {}
    process.exit(0);
  };
  try {
    close = await startRemoteWakeupSidecar();
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  } catch (error) {
    console.error('[remote-wakeup]', error?.message || String(error));
    process.exit(1);
  }
}

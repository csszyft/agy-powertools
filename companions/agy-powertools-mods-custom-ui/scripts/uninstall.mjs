import { existsSync, readFileSync, rmSync } from 'node:fs';
import { PLUGIN_ID, resolveDevToolsPortFile, resolveModPaths } from '../lib/config.mjs';
import { buildDisposePayload } from '../lib/ui-payload.mjs';

const args = process.argv.slice(2);
const purge = args.includes('--purge');
const homeIdx = args.indexOf('--home');
const customHome = homeIdx >= 0 ? args[homeIdx + 1] : undefined;
const paths = resolveModPaths(customHome);

async function detachLiveRenderers() {
  try {
    const portFile = resolveDevToolsPortFile({ home: paths.home });
    if (!existsSync(portFile)) return;
    const port = Number(readFileSync(portFile, 'utf8').split(/\r?\n/)[0]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return;
    const res = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return;
    const targets = await res.json();
    const expr = buildDisposePayload();
    for (const t of Array.isArray(targets) ? targets : []) {
      if (t?.type !== 'page' || !t.webSocketDebuggerUrl) continue;
      await new Promise(resolve => {
        const ws = new WebSocket(t.webSocketDebuggerUrl);
        const timer = setTimeout(() => { try { ws.close(); } catch {} resolve(); }, 1500);
        ws.addEventListener('open', () => {
          ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr } }));
        });
        ws.addEventListener('message', () => {
          clearTimeout(timer);
          try { ws.close(); } catch {}
          resolve();
        });
        ws.addEventListener('error', () => { clearTimeout(timer); resolve(); });
      });
    }
  } catch {}
}

await detachLiveRenderers();

if (existsSync(paths.runtimePath)) {
  try {
    const rt = JSON.parse(readFileSync(paths.runtimePath, 'utf8'));
    if (Number.isInteger(rt?.pid) && rt.pid > 0 && rt.pid !== process.pid) {
      try { process.kill(rt.pid, 'SIGTERM'); } catch {}
    }
  } catch {}
}

if (existsSync(paths.pluginDir)) {
  rmSync(paths.pluginDir, { recursive: true, force: true });
}
if (purge && existsSync(paths.dataDir)) {
  rmSync(paths.dataDir, { recursive: true, force: true });
}

console.log(`[OK] Uninstalled ${PLUGIN_ID}`);
if (!purge) {
  console.log(`     Preserved user config at: ${paths.dataDir} (pass --purge to remove)`);
}

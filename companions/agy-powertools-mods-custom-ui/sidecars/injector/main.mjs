import { existsSync, readFileSync, realpathSync, watch } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  PLUGIN_ID,
  PLUGIN_VERSION,
  atomicWriteJson,
  loadBoundedTextFile,
  loadOrInitModConfig,
  resolveDevToolsPortFile,
  resolveModPaths,
  statStamp
} from '../../lib/config.mjs';
import { buildCustomUiPayload, buildDisposePayload } from '../../lib/ui-payload.mjs';

const LOOPBACK_HTTPS_RE = /^https:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d+\//i;

function isHubPageTarget(target) {
  if (!target || target.type !== 'page') return false;
  const url = String(target.url || '');
  return LOOPBACK_HTTPS_RE.test(url);
}

function connectCdpSocket(url, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    let socket;
    try {
      socket = new WebSocket(url);
    } catch (err) {
      reject(err);
      return;
    }
    const pending = new Map();
    const listeners = new Set();
    let seq = 0;
    const timer = setTimeout(() => {
      try { socket.close(); } catch {}
      reject(new Error('CDP socket connect timeout'));
    }, timeoutMs);

    const failAll = () => {
      for (const p of pending.values()) {
        clearTimeout(p.timer);
        p.reject(new Error('CDP socket closed'));
      }
      pending.clear();
    };

    socket.addEventListener('error', () => {
      clearTimeout(timer);
      reject(new Error('CDP socket unavailable'));
    });
    socket.addEventListener('close', failAll);
    socket.addEventListener('message', event => {
      let msg;
      try { msg = JSON.parse(String(event.data || '')); } catch { return; }
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.error) p.reject(new Error(msg.error.message || 'CDP error'));
        else p.resolve(msg.result);
      } else {
        for (const fn of listeners) {
          try { fn(msg); } catch {}
        }
      }
    });
    socket.addEventListener('open', () => {
      clearTimeout(timer);
      resolve({
        socket,
        onEvent(fn) { listeners.add(fn); },
        send(method, params = {}) {
          if (socket.readyState !== WebSocket.OPEN) {
            return Promise.reject(new Error('CDP socket not open'));
          }
          return new Promise((res, rej) => {
            const id = ++seq;
            const callTimer = setTimeout(() => {
              pending.delete(id);
              rej(new Error(`${method} timeout`));
            }, method === 'Runtime.evaluate' ? 10000 : 5000);
            pending.set(id, { resolve: res, reject: rej, timer: callTimer });
            socket.send(JSON.stringify({ id, method, params }));
          });
        }
      });
    });
  });
}

function readDevToolsEndpoint(portFile) {
  try {
    if (!existsSync(portFile)) return null;
    const lines = readFileSync(portFile, 'utf8').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const port = Number(lines[0]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    const browserPath = lines[1] && lines[1].startsWith('/') ? lines[1] : '';
    return {
      port,
      browserWsUrl: browserPath ? `ws://127.0.0.1:${port}${browserPath}` : '',
      listUrl: `http://127.0.0.1:${port}/json/list`
    };
  } catch {
    return null;
  }
}

export function startCustomUiInjector({ paths = resolveModPaths(), portFile = resolveDevToolsPortFile() } = {}) {
  const startedAt = Date.now();
  const instanceId = `${process.pid}-${startedAt}`;
  const isHostManaged = Boolean(
    process.execArgv?.some(a => String(a).includes('sidecar_sdk')) ||
    process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN ||
    process.env.ANTIGRAVITY_SIDECAR_WEB_PORT
  );

  let stopped = false;
  let passiveStandby = false;
  let revision = 1;
  let currentConfig = loadOrInitModConfig(paths.dataDir);
  let currentExtraJs = loadBoundedTextFile(paths.extraJsPath);
  let configStamp = statStamp(paths.configPath);
  let extraStamp = statStamp(paths.extraJsPath);

  const clients = new Map();
  const attachingIds = new Set();
  let browserClient = null;
  let browserEndpointUrl = '';
  let browserConnecting = false;
  let activePort = 0;

  function readRuntimeMeta() {
    try {
      if (!existsSync(paths.runtimePath)) return null;
      return JSON.parse(readFileSync(paths.runtimePath, 'utf8'));
    } catch {
      return null;
    }
  }

  function isPidAlive(pid) {
    if (!Number.isInteger(pid) || pid <= 1) return false;
    try {
      process.kill(pid, 0);
      return true;
    } catch (err) {
      return err?.code === 'EPERM';
    }
  }

  function evaluateLeadership() {
    const cur = readRuntimeMeta();
    if (!cur || typeof cur !== 'object') return 'leader';
    if (Number(cur.reloadRequestedAt || 0) > startedAt && cur.instanceId === instanceId) {
      return 'graceful-exit';
    }
    const otherPid = Number(cur.pid);
    const otherInstance = String(cur.instanceId || '');
    const otherFresh = Date.now() - Number(cur.updatedAt || 0) < 15000 && isPidAlive(otherPid);
    if (otherInstance && otherInstance !== instanceId && otherFresh) {
      if (!isHostManaged && cur.hostManaged) return 'graceful-exit';
      if (isHostManaged && cur.hostManaged && otherPid !== process.pid && Number(cur.startedAt || 0) <= startedAt) {
        return 'standby';
      }
    }
    return 'leader';
  }

  function writeHeartbeat() {
    if (stopped || passiveStandby) return;
    try {
      atomicWriteJson(paths.runtimePath, {
        plugin: PLUGIN_ID,
        version: PLUGIN_VERSION,
        pid: process.pid,
        instanceId,
        startedAt,
        hostManaged: isHostManaged,
        activePort,
        browserWsConnected: Boolean(browserClient && browserClient.socket.readyState === WebSocket.OPEN),
        connectedTargets: clients.size,
        revision,
        enabled: currentConfig.enabled,
        updatedAt: Date.now()
      });
    } catch {}
  }

  async function syncClientPayload(client) {
    if (stopped || !client || client.syncing) return;
    client.syncing = true;
    try {
      while (!stopped && client.appliedRevision !== revision) {
        const targetRev = revision;
        const source = buildCustomUiPayload({
          origin: client.origin,
          config: currentConfig,
          extraJs: currentExtraJs,
          revision: targetRev
        });
        if (client.scriptId) {
          await client.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: client.scriptId }).catch(() => {});
          client.scriptId = '';
        }
        if (currentConfig.enabled) {
          const added = await client.send('Page.addScriptToEvaluateOnNewDocument', { source });
          client.scriptId = added?.identifier || '';
        }
        await client.send('Runtime.evaluate', { expression: source });
        client.appliedRevision = targetRev;
      }
    } catch {
      try { client.socket.close(); } catch {}
      clients.delete(client.targetId);
      writeHeartbeat();
    } finally {
      client.syncing = false;
    }
  }

  async function attachPageTarget(targetInfo, port) {
    const targetId = String(targetInfo?.targetId || targetInfo?.id || '');
    if (!targetId || stopped || clients.has(targetId) || attachingIds.has(targetId)) return;
    if (!isHubPageTarget(targetInfo)) return;

    const wsUrl = targetInfo.webSocketDebuggerUrl || `ws://127.0.0.1:${port}/devtools/page/${targetId}`;
    let origin = '';
    try { origin = new URL(targetInfo.url).origin; } catch { return; }

    attachingIds.add(targetId);
    try {
      const conn = await connectCdpSocket(wsUrl);
      if (stopped) {
        conn.socket.close();
        return;
      }
      await conn.send('Page.enable');
      await conn.send('Runtime.enable');
      const client = {
        targetId,
        origin,
        endpoint: wsUrl,
        socket: conn.socket,
        send: conn.send,
        scriptId: '',
        appliedRevision: 0,
        syncing: false
      };
      conn.socket.addEventListener('close', () => {
        if (clients.get(targetId) === client) {
          clients.delete(targetId);
          writeHeartbeat();
        }
      });
      clients.set(targetId, client);
      await syncClientPayload(client);
      writeHeartbeat();
    } catch {} finally {
      attachingIds.delete(targetId);
    }
  }

  async function ensureBrowserDiscovery() {
    if (stopped || browserConnecting) return;
    const ep = readDevToolsEndpoint(portFile);
    if (!ep) {
      activePort = 0;
      return;
    }
    activePort = ep.port;

    if (ep.browserWsUrl) {
      if (browserClient && browserClient.socket.readyState === WebSocket.OPEN && browserEndpointUrl === ep.browserWsUrl) {
        return;
      }
      browserConnecting = true;
      try {
        if (browserClient) {
          try { browserClient.socket.close(); } catch {}
          browserClient = null;
        }
        const conn = await connectCdpSocket(ep.browserWsUrl);
        if (stopped) {
          conn.socket.close();
          return;
        }
        browserClient = conn;
        browserEndpointUrl = ep.browserWsUrl;
        conn.socket.addEventListener('close', () => {
          if (browserClient === conn) {
            browserClient = null;
            browserEndpointUrl = '';
            writeHeartbeat();
          }
        });
        conn.onEvent(msg => {
          if (stopped) return;
          if (msg.method === 'Target.targetCreated' || msg.method === 'Target.targetInfoChanged') {
            const info = msg.params?.targetInfo;
            if (info && isHubPageTarget(info)) {
              const existing = clients.get(info.targetId);
              if (existing) {
                let nextOrigin = '';
                try { nextOrigin = new URL(info.url).origin; } catch {}
                if (nextOrigin && nextOrigin !== existing.origin) {
                  existing.origin = nextOrigin;
                  existing.appliedRevision = 0;
                  void syncClientPayload(existing);
                }
              } else {
                void attachPageTarget(info, ep.port);
              }
            }
          } else if (msg.method === 'Target.targetDestroyed') {
            const tid = msg.params?.targetId;
            const c = tid ? clients.get(tid) : null;
            if (c) {
              try { c.socket.close(); } catch {}
              clients.delete(tid);
              writeHeartbeat();
            }
          }
        });
        await conn.send('Target.setDiscoverTargets', { discover: true });
        writeHeartbeat();
        return;
      } catch {
        browserClient = null;
        browserEndpointUrl = '';
      } finally {
        browserConnecting = false;
      }
    }

    // 兜底：当 Browser 级 WebSocket 不可用时，回退至低频 /json/list 探测
    try {
      const res = await fetch(ep.listUrl, { signal: AbortSignal.timeout(3000) });
      if (!res.ok) return;
      const list = await res.json();
      if (!Array.isArray(list)) return;
      for (const item of list) {
        if (isHubPageTarget(item)) void attachPageTarget(item, ep.port);
      }
    } catch {}
  }

  function checkConfigHotReload() {
    if (stopped) return;
    const nextCfgStamp = statStamp(paths.configPath);
    const nextExtraStamp = statStamp(paths.extraJsPath);
    if (nextCfgStamp === configStamp && nextExtraStamp === extraStamp) return;
    configStamp = nextCfgStamp;
    extraStamp = nextExtraStamp;
    currentConfig = loadOrInitModConfig(paths.dataDir);
    currentExtraJs = loadBoundedTextFile(paths.extraJsPath);
    revision += 1;
    for (const client of clients.values()) {
      void syncClientPayload(client);
    }
    writeHeartbeat();
  }

  async function healthCheckMountedClients() {
    if (stopped) return;
    const role = evaluateLeadership();
    if (role === 'graceful-exit') {
      void stop().finally(() => process.exit(0));
      return;
    }
    if (role === 'standby') {
      if (!passiveStandby) {
        passiveStandby = true;
        for (const c of clients.values()) { try { c.socket.close(); } catch {} }
        clients.clear();
        try { browserClient?.socket?.close?.(); } catch {}
        browserClient = null;
      }
      return;
    }
    passiveStandby = false;
    checkConfigHotReload();
    await ensureBrowserDiscovery();
    writeHeartbeat();
    if (!currentConfig.enabled || clients.size === 0) return;
    for (const client of clients.values()) {
      if (client.syncing) continue;
      try {
        const res = await client.send('Runtime.evaluate', {
          expression: `Boolean(window === window.top && location.origin === ${JSON.stringify(client.origin)} && document.readyState !== 'loading' && (!globalThis.__ptmodCustomUi || globalThis.__ptmodCustomUi.revision !== ${JSON.stringify(revision)}))`,
          returnByValue: true
        });
        if (res?.result?.value === true) {
          client.appliedRevision = 0;
          void syncClientPayload(client);
        }
      } catch {
        try { client.socket.close(); } catch {}
        clients.delete(client.targetId);
      }
    }
  }

  let fsWatcher = null;
  let watchDebounce = null;
  try {
    fsWatcher = watch(paths.dataDir, (_ev, filename) => {
      if (filename && /runtime/i.test(String(filename))) {
        const cur = readRuntimeMeta();
        if (cur && Number(cur.reloadRequestedAt || 0) > startedAt && cur.instanceId === instanceId) {
          void stop().finally(() => process.exit(0));
        }
        return;
      }
      if (watchDebounce) clearTimeout(watchDebounce);
      watchDebounce = setTimeout(() => {
        watchDebounce = null;
        checkConfigHotReload();
      }, 120);
    });
    fsWatcher.unref?.();
  } catch {}

  void healthCheckMountedClients();
  const maintenanceTimer = setInterval(() => {
    void healthCheckMountedClients();
  }, 5000);
  maintenanceTimer.unref?.();

  async function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(maintenanceTimer);
    if (watchDebounce) clearTimeout(watchDebounce);
    try { fsWatcher?.close?.(); } catch {}
    if (browserClient) {
      try { browserClient.socket.close(); } catch {}
      browserClient = null;
    }
    const disposeExpr = buildDisposePayload();
    for (const client of clients.values()) {
      try {
        if (client.scriptId) {
          await client.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: client.scriptId }).catch(() => {});
        }
        await client.send('Runtime.evaluate', { expression: disposeExpr }).catch(() => {});
      } catch {}
      try { client.socket.close(); } catch {}
    }
    clients.clear();
  }

  return stop;
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  const norm = p => {
    let resolved = p;
    try { resolved = realpathSync(p); } catch {}
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  };
  return norm(fileURLToPath(import.meta.url)) === norm(process.argv[1]);
})();

if (isDirectRun) {
  const stop = startCustomUiInjector();
  let shuttingDown = false;
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, async () => {
      if (shuttingDown) return;
      shuttingDown = true;
      try { await stop(); } finally { process.exit(0); }
    });
  }
}

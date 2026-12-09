import { existsSync, readFileSync, realpathSync, watch } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  PLUGIN_ID,
  PLUGIN_VERSION,
  atomicWriteJson,
  loadOrInitModConfig,
  resolveDevToolsPortFile,
  resolveModPaths,
  sanitizeModConfig,
  statStamp
} from '../../lib/config.mjs';
import { buildDisposePayload, buildGreetingPayload } from '../../lib/ui-payload.mjs';

const LOOPBACK_HTTPS_RE = /^https:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d+\//i;
const SAVE_BINDING_NAME = '__ptmodGreetingSave';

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

export function startGreetingInjector({ paths = resolveModPaths(), portFile = resolveDevToolsPortFile() } = {}) {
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
  let configStamp = statStamp(paths.configPath);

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
        honorific: currentConfig.honorific,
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
        const source = buildGreetingPayload({
          origin: client.origin,
          config: currentConfig,
          revision: targetRev
        });
        if (client.scriptId) {
          await client.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: client.scriptId }).catch(() => {});
          client.scriptId = '';
        }
        if (currentConfig.enabled && currentConfig.honorific) {
          // 仅在设置了非空称谓时注册首屏 0ms 预执行脚本；默认空值保持零预启动脚本注入
          const added = await client.send('Page.addScriptToEvaluateOnNewDocument', { source });
          client.scriptId = added?.identifier || '';
        } else if (currentConfig.enabled) {
          // 仍注册设置页 UI 挂载脚本，确保打开外观设置即可配置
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

  function handleSaveFromUi(rawPayload) {
    if (stopped) return;
    let parsed;
    try { parsed = JSON.parse(String(rawPayload || '{}')); } catch { return; }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    const nextConfig = sanitizeModConfig({
      ...currentConfig,
      ...(Object.hasOwn(parsed, 'honorific') ? { honorific: parsed.honorific } : {}),
      ...(Object.hasOwn(parsed, 'enabled') ? { enabled: parsed.enabled } : {})
    });
    const unchanged = nextConfig.enabled === currentConfig.enabled && nextConfig.honorific === currentConfig.honorific;
    currentConfig = nextConfig;
    try {
      atomicWriteJson(paths.configPath, nextConfig);
      configStamp = statStamp(paths.configPath);
    } catch {}
    if (!unchanged) {
      revision += 1;
      for (const client of clients.values()) {
        void syncClientPayload(client);
      }
    }
    writeHeartbeat();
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
      await conn.send('Runtime.addBinding', { name: SAVE_BINDING_NAME }).catch(() => {});
      conn.onEvent(msg => {
        if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === SAVE_BINDING_NAME) {
          handleSaveFromUi(msg.params.payload);
        }
      });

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
    const nextStamp = statStamp(paths.configPath);
    if (nextStamp === configStamp) return;
    configStamp = nextStamp;
    const loaded = loadOrInitModConfig(paths.dataDir);
    if (loaded.enabled === currentConfig.enabled && loaded.honorific === currentConfig.honorific) return;
    currentConfig = loaded;
    revision += 1;
    for (const client of clients.values()) {
      void syncClientPayload(client);
    }
    writeHeartbeat();
  }

  let dataWatcher = null;
  let watchDebounce = null;
  try {
    dataWatcher = watch(paths.dataDir, (_ev, filename) => {
      if (filename && /runtime/i.test(String(filename))) {
        const cur = readRuntimeMeta();
        if (cur && Number(cur.reloadRequestedAt || 0) > startedAt && cur.instanceId === instanceId) {
          void shutdown().finally(() => process.exit(0));
        }
        return;
      }
      if (watchDebounce) clearTimeout(watchDebounce);
      watchDebounce = setTimeout(checkConfigHotReload, 120);
    });
    dataWatcher.unref?.();
  } catch {}

  const pollCycle = () => {
    if (stopped) return;
    const role = evaluateLeadership();
    if (role === 'graceful-exit') {
      void shutdown().finally(() => process.exit(0));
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
    void ensureBrowserDiscovery().finally(() => writeHeartbeat());
  };

  const discoveryTimer = setInterval(pollCycle, 5000);
  discoveryTimer.unref?.();

  pollCycle();

  async function shutdown() {
    if (stopped) return;
    stopped = true;
    clearInterval(discoveryTimer);
    if (watchDebounce) clearTimeout(watchDebounce);
    try { dataWatcher?.close(); } catch {}
    const disposeExpr = buildDisposePayload();
    await Promise.allSettled([...clients.values()].map(async c => {
      if (c.scriptId) {
        await c.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: c.scriptId }).catch(() => {});
      }
      await c.send('Runtime.evaluate', { expression: disposeExpr }).catch(() => {});
      try { c.socket.close(); } catch {}
    }));
    clients.clear();
    try { browserClient?.socket?.close(); } catch {}
    browserClient = null;
  }

  return { stop: shutdown };
}

const isDirectEntry = (() => {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isDirectEntry) {
  const instance = startGreetingInjector();
  const handleExit = () => {
    void instance.stop().finally(() => process.exit(0));
  };
  process.on('SIGINT', handleExit);
  process.on('SIGTERM', handleExit);
}

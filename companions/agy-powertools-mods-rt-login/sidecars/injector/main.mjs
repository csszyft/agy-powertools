import { existsSync, readFileSync, realpathSync, watch } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  PLUGIN_ID,
  PLUGIN_VERSION,
  atomicWriteJson,
  loadOrInitRtState,
  resolveDevToolsPortFile,
  resolveModPaths,
  sanitizeRtState,
  statStamp
} from '../../lib/config.mjs';
import { importRtAccountToStore, inspectActiveVaultMeta, syncActiveAccountFromRenderer } from '../../lib/rt-vault.mjs';
import { checkSwitchEnvironment } from '../../lib/switch-guard.mjs';
import { buildRtLoginDisposePayload, buildRtLoginPayload } from '../../lib/ui-payload.mjs';

const LOOPBACK_HTTPS_RE = /^https:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d+\//i;
const BINDING_NAME = '__ptmodRtLoginSend';
const RECEIVE_FN_NAME = '__ptmodRtLoginReceive';

function isHubPageTarget(target) {
  if (!target || target.type !== 'page') return false;
  return LOOPBACK_HTTPS_RE.test(String(target.url || ''));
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
            }, method === 'Runtime.evaluate' ? 12000 : 5000);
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

export function startRtLoginInjector({ paths = resolveModPaths(), portFile = resolveDevToolsPortFile() } = {}) {
  // 零 exit-1 协作式单实例与热重载机制：
  // 绝不调用 process.kill(oldPid)（Windows 下 TerminateProcess 会导致宿主 sidecar_manager.go 记录 exit status 1 报错并触发 1s 重试循环）。
  // 改用 runtime.json 中的 instanceId + reloadRequestedAt 协作退场（process.exit(0) 正常退出码 0），并支持多 LS 并发共存时旧非托管进程主动礼让、次级实例静默待命。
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
  let rtState = loadOrInitRtState(paths);
  let stateStamp = statStamp(paths.statePath);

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
    // 收到外部显式零报错热重载信号：由当前主实例自行优雅清理并以退出码 0 交由宿主重启
    if (Number(cur.reloadRequestedAt || 0) > startedAt && cur.instanceId === instanceId) {
      return 'graceful-exit';
    }
    const otherPid = Number(cur.pid);
    const otherInstance = String(cur.instanceId || '');
    const otherFresh = Date.now() - Number(cur.updatedAt || 0) < 12000 && isPidAlive(otherPid);
    if (otherInstance && otherInstance !== instanceId && otherFresh) {
      // 若本进程为手动/脚本临时拉起的非托管进程，而宿主托管实例已接管，则以 0 状态码干净退出
      if (!isHostManaged && cur.hostManaged) {
        return 'graceful-exit';
      }
      // 若已有同版本或更新版本的托管主实例在线，本实例进入零轮询静默待命（既不退出触发宿主重启循环，也不争抢 CDP）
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
        enabled: rtState.enabled !== false,
        rtAccountsCount: Object.keys(rtState.accounts || {}).length,
        updatedAt: Date.now()
      });
    } catch {}
  }

  async function pushStateToClients() {
    stateStamp = statStamp(paths.statePath);
    const expr = `globalThis.${RECEIVE_FN_NAME}?.(${JSON.stringify({ type: 'state', state: rtState })});`;
    for (const client of clients.values()) {
      await client.send('Runtime.evaluate', { expression: expr }).catch(() => {});
    }
  }

  async function syncClientPayload(client) {
    if (stopped || !client || client.syncing) return;
    client.syncing = true;
    try {
      while (!stopped && client.appliedRevision !== revision) {
        const targetRev = revision;
        const source = buildRtLoginPayload({
          origin: client.origin,
          state: rtState,
          revision: targetRev
        });
        if (client.scriptId) {
          await client.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: client.scriptId }).catch(() => {});
          client.scriptId = '';
        }
        if (rtState.enabled !== false) {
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

  async function replyToClient(client, id, payload) {
    if (!client || stopped) return;
    const expr = `globalThis.${RECEIVE_FN_NAME}?.(${JSON.stringify({ id, ...payload })});`;
    await client.send('Runtime.evaluate', { expression: expr }).catch(() => {});
  }

  async function handleRpcFromUi(client, rawPayload) {
    if (stopped) return;
    let req;
    try { req = JSON.parse(String(rawPayload || '{}')); } catch { return; }
    if (!req || typeof req !== 'object' || !req.id) return;
    const { id, method, params = {} } = req;

    try {
      if (method === 'getState') {
        await replyToClient(client, id, { result: { state: rtState } });
        return;
      }
      if (method === 'importRt') {
        const imported = importRtAccountToStore({
          paths,
          rtState,
          credentialInput: params.credentialInput,
          email: params.email,
          alias: params.alias,
          switchNow: params.switchNow === true
        });
        stateStamp = statStamp(paths.statePath);
        revision += 1;
        await replyToClient(client, id, { result: { ...imported, state: rtState } });
        await pushStateToClients();
        writeHeartbeat();
        return;
      }
      if (method === 'syncActive') {
        const synced = syncActiveAccountFromRenderer({
          paths,
          rtState,
          snapshot: params
        });
        if (synced.changedState) {
          stateStamp = statStamp(paths.statePath);
          revision += 1;
          await pushStateToClients();
        }
        await replyToClient(client, id, { result: { ...synced, state: rtState } });
        writeHeartbeat();
        return;
      }
      if (method === 'checkSwitchConflicts') {
        const report = await checkSwitchEnvironment({
          paths,
          rendererEmail: typeof params.rendererEmail === 'string' ? params.rendererEmail : '',
          force: params.force === true,
          readActiveVault: () => inspectActiveVaultMeta(paths.platform)
        });
        await replyToClient(client, id, { result: report });
        return;
      }
      await replyToClient(client, id, { error: `Unknown method: ${method}` });
    } catch (err) {
      await replyToClient(client, id, { error: err?.message || '处理 RT 请求失败' });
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
      await conn.send('Runtime.addBinding', { name: BINDING_NAME }).catch(() => {});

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
      conn.onEvent(msg => {
        if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === BINDING_NAME) {
          void handleRpcFromUi(client, msg.params.payload);
        }
      });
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
    if (!ep) return;
    activePort = ep.port;
    if (!ep.browserWsUrl) return;
    if (browserClient && browserClient.socket.readyState === WebSocket.OPEN && browserEndpointUrl === ep.browserWsUrl) {
      return;
    }

    browserConnecting = true;
    try { browserClient?.socket?.close?.(); } catch {}
    browserClient = null;
    try {
      const conn = await connectCdpSocket(ep.browserWsUrl, 3500);
      if (stopped) {
        conn.socket.close();
        return;
      }
      browserClient = conn;
      browserEndpointUrl = ep.browserWsUrl;
      conn.onEvent(msg => {
        if (msg.method === 'Target.targetCreated' || msg.method === 'Target.targetInfoChanged') {
          const info = msg.params?.targetInfo;
          if (isHubPageTarget(info)) {
            void attachPageTarget(info, ep.port);
          }
        }
      });
      conn.socket.addEventListener('close', () => {
        if (browserClient === conn) {
          browserClient = null;
          browserEndpointUrl = '';
          writeHeartbeat();
        }
      });
      await conn.send('Target.setDiscoverTargets', { discover: true });
      writeHeartbeat();
    } catch {} finally {
      browserConnecting = false;
    }
  }

  let polling = false;
  async function pollTargets() {
    if (stopped || polling) return;
    const role = evaluateLeadership();
    if (role === 'graceful-exit') {
      void stop().finally(() => process.exit(0));
      return;
    }
    if (role === 'standby') {
      if (!passiveStandby) {
        passiveStandby = true;
        for (const client of clients.values()) {
          try { client.socket.close(); } catch {}
        }
        clients.clear();
        try { browserClient?.socket?.close?.(); } catch {}
        browserClient = null;
      }
      return;
    }
    passiveStandby = false;
    polling = true;
    try {
      const nextStamp = statStamp(paths.statePath);
      if (nextStamp && nextStamp !== stateStamp) {
        stateStamp = nextStamp;
        try {
          const reloaded = sanitizeRtState(JSON.parse(readFileSync(paths.statePath, 'utf8')));
          rtState = reloaded;
          revision += 1;
          for (const client of clients.values()) {
            void syncClientPayload(client);
          }
        } catch {}
      }

      await ensureBrowserDiscovery();
      const ep = readDevToolsEndpoint(portFile);
      if (!ep) {
        writeHeartbeat();
        return;
      }
      activePort = ep.port;
      if (browserClient && browserClient.socket.readyState === WebSocket.OPEN && clients.size > 0) {
        writeHeartbeat();
        return;
      }

      const controller = new AbortController();
      const abortTimer = setTimeout(() => controller.abort(), 2500);
      let targets = [];
      try {
        const res = await fetch(ep.listUrl, { signal: controller.signal });
        if (res.ok) targets = await res.json();
      } catch {} finally {
        clearTimeout(abortTimer);
      }

      if (Array.isArray(targets)) {
        for (const t of targets) {
          if (isHubPageTarget(t)) {
            await attachPageTarget(t, ep.port);
          }
        }
      }
      writeHeartbeat();
    } finally {
      polling = false;
    }
  }

  let fsWatcher = null;
  try {
    fsWatcher = watch(paths.dataDir, (_event, filename) => {
      const lower = String(filename || '').toLowerCase();
      if (!lower || lower.includes('state.json') || lower.includes('runtime-status.json')) {
        if (lower.includes('runtime-status.json')) {
          const cur = readRuntimeMeta();
          if (cur && Number(cur.reloadRequestedAt || 0) > startedAt && cur.instanceId === instanceId) {
            void stop().finally(() => process.exit(0));
            return;
          }
        }
        void pollTargets();
      }
    });
  } catch {}

  const pollTimer = setInterval(() => {
    void pollTargets();
  }, 3500);

  let burstCount = 0;
  const burstTimer = setInterval(() => {
    burstCount += 1;
    if (stopped || clients.size > 0 || burstCount > 20) {
      clearInterval(burstTimer);
      return;
    }
    void pollTargets();
  }, 250);

  void pollTargets();

  async function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(pollTimer);
    clearInterval(burstTimer);
    try { fsWatcher?.close?.(); } catch {}
    const disposeExpr = buildRtLoginDisposePayload();
    for (const client of clients.values()) {
      try {
        if (client.scriptId) {
          await client.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: client.scriptId }).catch(() => {});
        }
        await client.send('Runtime.evaluate', { expression: disposeExpr }).catch(() => {});
        client.socket.close();
      } catch {}
    }
    clients.clear();
    try { browserClient?.socket?.close?.(); } catch {}
  }

  return { stop };
}

const isMain = (() => {
  try {
    return Boolean(process.argv[1]) && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
  } catch {
    return false;
  }
})();

if (isMain) {
  const runtime = startRtLoginInjector();
  const shutdown = () => {
    void runtime.stop().finally(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

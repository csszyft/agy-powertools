(() => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  // 若先前已注入过旧版桥接脚本，先执行幂等清理再重新挂载
  try { globalThis.__agySwarmBridgeDispose?.(); } catch {}
  try { globalThis.__agySwarmBridge?.dispose?.(); } catch {}

  const STYLE_ID = 'agy-swarm-bridge-style';
  const MODAL_ID = 'agy-swarm-add-modal';
  const MENU_ID = 'agy-swarm-model-menu';
  const MEMBER_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,23}$/;
  const PERMISSION_VALUES = ['read-only', 'workspace-write', 'workspace-exec', 'full-access'];

  // 内联多语言判断（简中 / 繁中 / 英文），零触碰 lib/native-i18n.js
  const getLang = () => {
    const raw = String(
      globalThis.__agyLocalization?.language ||
      globalThis.__agyInitialSettings?.language ||
      document.documentElement?.lang ||
      navigator?.language ||
      'en'
    );
    if (raw === 'zh-TW' || /^zh[-_](?:tw|hk|mo|hant)/i.test(raw)) return 'zh-TW';
    if (raw === 'zh-CN' || /^zh/i.test(raw)) return 'zh-CN';
    return 'en';
  };
  const toTw = s => (typeof globalThis.__agyToZhTw === 'function' ? globalThis.__agyToZhTw(s) : s);
  const tr = (zh, en) => {
    const lang = getLang();
    if (lang === 'zh-TW') return toTw(zh);
    if (lang === 'zh-CN') return zh;
    return en;
  };
  const stripZero = s => String(s).replace(/\.0+$|(\.\d*[1-9])0+$/, '$1');

  let disposed = false;
  let rpcSeq = 0;
  const pendingRpc = new Map();
  let syncRaf = 0;
  let initRetryTimer = 0;
  let swarmPollTimer = 0;
  let catalogLoadedAt = 0;
  let modalEl = null;
  let modelMenuEl = null;
  let modelMenuAnchor = null;
  let modelMenuMember = '';
  let toastTimer = 0;
  let toastEl = null;

  const state = {
    swarmId: '',
    conversationId: '',
    hasSwarm: false,
    title: '',
    head: 0,
    membersByName: new Map(),
    membersByLower: new Map(),
    catalog: null,
    modelOptions: [],
    modelGroups: [],
    busyMembers: new Set()
  };

  // ==================== 样式注入（贴合 Swarm UI 原生明暗主题变量） ====================
  const BRIDGE_CSS = `
    .agy-sw-add-btn {
      all: unset;
      box-sizing: border-box;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      height: 26px;
      padding: 0 9px;
      border-radius: var(--r-md, 6px);
      font-family: var(--sw-font, inherit);
      font-size: var(--text-xs, 12px);
      font-weight: 500;
      line-height: 1;
      white-space: nowrap;
      flex: none;
      cursor: pointer;
      color: var(--sw-fg-2, var(--foreground, #3d4348));
      background: var(--sw-secondary, var(--secondary, #e6e7e9));
      border: 1px solid var(--sw-border, rgba(0, 0, 0, 0.08));
      transition: background-color 0.12s ease, color 0.12s ease, border-color 0.12s ease;
    }
    .agy-sw-add-btn:hover {
      color: var(--sw-fg, var(--foreground, #1d1f21));
      background: color-mix(in srgb, var(--sw-primary, #007acc) 12%, var(--sw-secondary, #e6e7e9));
      border-color: color-mix(in srgb, var(--sw-primary, #007acc) 32%, var(--sw-border, rgba(0, 0, 0, 0.08)));
    }
    .agy-sw-add-btn:focus-visible {
      outline: 2px solid var(--sw-ring, var(--sw-primary, #007acc));
      outline-offset: 1px;
    }
    .agy-sw-add-btn.in-members {
      height: 32px;
      padding: 0 11px;
      border-radius: var(--r-lg, 8px);
    }
    .agy-sw-add-plus {
      font-size: 14px;
      line-height: 1;
      font-weight: 600;
    }

    /* 成员卡片外部增强行 */
    .agy-sw-ext-bar {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 5px 6px;
      margin-top: 4px;
      min-width: 0;
    }
    .agy-sw-ext-meta {
      display: inline-flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px;
      min-width: 0;
    }
    .agy-sw-badge {
      display: inline-flex;
      align-items: center;
      height: 18px;
      padding: 0 6px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 600;
      line-height: 1;
      letter-spacing: 0.01em;
      white-space: nowrap;
      flex: none;
    }
    .agy-sw-badge.api {
      color: var(--sw-primary, #007acc);
      background: color-mix(in srgb, var(--sw-primary, #007acc) 13%, transparent);
      border: 1px solid color-mix(in srgb, var(--sw-primary, #007acc) 26%, transparent);
    }
    .agy-sw-badge.codex {
      color: var(--sw-success, #63984f);
      background: color-mix(in srgb, var(--sw-success, #63984f) 14%, transparent);
      border: 1px solid color-mix(in srgb, var(--sw-success, #63984f) 28%, transparent);
    }
    .agy-sw-metric {
      display: inline-flex;
      align-items: center;
      height: 18px;
      padding: 0 6px;
      border-radius: 999px;
      font-family: var(--sw-mono, monospace);
      font-size: 10.5px;
      line-height: 1;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      color: var(--sw-fg-muted, #5d676f);
      background: color-mix(in srgb, var(--sw-secondary, #e6e7e9) 72%, transparent);
    }
    .agy-sw-metric.warn {
      color: var(--sw-warning, #bca136);
      background: color-mix(in srgb, var(--sw-warning, #bca136) 14%, transparent);
    }
    .agy-sw-metric.bad {
      color: var(--sw-error, #cb3d3d);
      background: color-mix(in srgb, var(--sw-error, #cb3d3d) 14%, transparent);
    }
    .agy-sw-actions {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      margin-left: auto;
      flex: none;
    }
    .agy-sw-act-btn {
      all: unset;
      box-sizing: border-box;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 21px;
      padding: 0 7px;
      border-radius: var(--r-sm, 4px);
      font-family: var(--sw-font, inherit);
      font-size: 11px;
      font-weight: 500;
      line-height: 1;
      white-space: nowrap;
      cursor: pointer;
      color: var(--sw-fg-2, #3d4348);
      background: color-mix(in srgb, var(--sw-secondary, #e6e7e9) 78%, transparent);
      border: 1px solid var(--sw-border, rgba(0, 0, 0, 0.08));
      transition: background-color 0.12s ease, color 0.12s ease, border-color 0.12s ease, opacity 0.12s ease;
    }
    .agy-sw-act-btn:hover:not(:disabled) {
      color: var(--sw-fg, #1d1f21);
      background: var(--sw-secondary, #e6e7e9);
      border-color: var(--sw-card-border, rgba(0, 0, 0, 0.14));
    }
    .agy-sw-act-btn.danger:hover:not(:disabled) {
      color: var(--sw-error, #cb3d3d);
      background: color-mix(in srgb, var(--sw-error, #cb3d3d) 12%, transparent);
      border-color: color-mix(in srgb, var(--sw-error, #cb3d3d) 32%, transparent);
    }
    .agy-sw-act-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
    .agy-sw-act-btn:focus-visible {
      outline: 2px solid var(--sw-ring, var(--sw-primary, #007acc));
      outline-offset: 1px;
    }
    .agy-sw-ext-act {
      margin-top: 3px;
      font-size: 12px;
      line-height: 1.4;
      color: var(--sw-fg-muted, #5d676f);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .agy-sw-ext-act.running {
      color: var(--sw-primary, #007acc);
    }

    /* 留言板作者轻量外部标签 */
    .agy-sw-msg-badge {
      display: inline-flex;
      align-items: center;
      height: 16px;
      padding: 0 5px;
      margin-left: 4px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 600;
      line-height: 1;
      vertical-align: middle;
      white-space: nowrap;
    }
    .agy-sw-msg-badge.api {
      color: var(--sw-primary, #007acc);
      background: color-mix(in srgb, var(--sw-primary, #007acc) 13%, transparent);
      border: 1px solid color-mix(in srgb, var(--sw-primary, #007acc) 24%, transparent);
    }
    .agy-sw-msg-badge.codex {
      color: var(--sw-success, #63984f);
      background: color-mix(in srgb, var(--sw-success, #63984f) 14%, transparent);
      border: 1px solid color-mix(in srgb, var(--sw-success, #63984f) 26%, transparent);
    }

    /* 切模型下拉浮层 */
    .agy-sw-model-menu {
      position: fixed;
      z-index: 1200;
      min-width: 220px;
      max-width: min(310px, calc(100vw - 16px));
      max-height: min(320px, calc(100vh - 24px));
      overflow-y: auto;
      padding: 5px;
      border-radius: var(--r-lg, 8px);
      background: var(--sw-card, #ffffff);
      color: var(--sw-fg, #1d1f21);
      border: 1px solid var(--sw-card-border, rgba(0, 0, 0, 0.14));
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
      font-family: var(--sw-font, inherit);
    }
    .agy-sw-menu-group {
      padding: 5px 8px 3px;
      font-size: 10.5px;
      font-weight: 600;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      color: var(--sw-fg-muted, #5d676f);
    }
    .agy-sw-menu-item {
      all: unset;
      box-sizing: border-box;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      width: 100%;
      min-height: 28px;
      padding: 4px 8px;
      border-radius: var(--r-md, 6px);
      font-size: 12px;
      color: var(--sw-fg, #1d1f21);
      cursor: pointer;
    }
    .agy-sw-menu-item:hover {
      background: var(--sw-hover, rgba(0, 0, 0, 0.06));
    }
    .agy-sw-menu-item.current {
      background: color-mix(in srgb, var(--sw-primary, #007acc) 12%, transparent);
      color: var(--sw-primary, #007acc);
      font-weight: 600;
    }
    .agy-sw-menu-label {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .agy-sw-menu-tag {
      flex: none;
      font-size: 10.5px;
      color: var(--sw-fg-muted, #5d676f);
    }
    .agy-sw-menu-empty {
      padding: 10px 8px;
      font-size: 12px;
      color: var(--sw-fg-muted, #5d676f);
      text-align: center;
    }

    /* 添加外部成员浮层弹窗 */
    .agy-sw-backdrop {
      position: fixed;
      inset: 0;
      z-index: 1150;
      display: grid;
      place-items: center;
      padding: 12px;
      background: rgba(0, 0, 0, 0.42);
      backdrop-filter: blur(2px);
      font-family: var(--sw-font, inherit);
    }
    .agy-sw-modal {
      width: min(420px, 100%);
      max-height: calc(100vh - 24px);
      overflow-y: auto;
      border-radius: 10px;
      background: var(--sw-card, #ffffff);
      color: var(--sw-fg, #1d1f21);
      border: 1px solid var(--sw-card-border, rgba(0, 0, 0, 0.14));
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.24);
      padding: 14px 16px 16px;
      display: flex;
      flex-direction: column;
      gap: 11px;
    }
    .agy-sw-modal-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .agy-sw-modal-title {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
      color: var(--sw-fg, #1d1f21);
    }
    .agy-sw-modal-close {
      all: unset;
      box-sizing: border-box;
      width: 26px;
      height: 26px;
      display: grid;
      place-items: center;
      border-radius: var(--r-md, 6px);
      font-size: 16px;
      line-height: 1;
      color: var(--sw-fg-muted, #5d676f);
      cursor: pointer;
    }
    .agy-sw-modal-close:hover {
      background: var(--sw-hover, rgba(0, 0, 0, 0.06));
      color: var(--sw-fg, #1d1f21);
    }
    .agy-sw-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .agy-sw-label {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 12px;
      font-weight: 500;
      color: var(--sw-fg-2, #3d4348);
    }
    .agy-sw-hint {
      font-size: 11px;
      font-weight: 400;
      color: var(--sw-fg-muted, #5d676f);
    }
    .agy-sw-input,
    .agy-sw-select,
    .agy-sw-textarea {
      width: 100%;
      box-sizing: border-box;
      border-radius: var(--r-md, 6px);
      border: 1px solid var(--sw-card-border, rgba(0, 0, 0, 0.14));
      background: var(--sw-field, rgba(127, 127, 127, 0.08));
      color: var(--sw-fg, #1d1f21);
      font-family: var(--sw-font, inherit);
      font-size: 12.5px;
      padding: 6px 9px;
      outline: none;
      transition: border-color 0.12s ease;
    }
    .agy-sw-select {
      background-color: var(--sw-card, #ffffff);
    }
    .agy-sw-input:focus,
    .agy-sw-select:focus,
    .agy-sw-textarea:focus {
      border-color: var(--sw-primary, #007acc);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--sw-primary, #007acc) 22%, transparent);
    }
    .agy-sw-textarea {
      min-height: 76px;
      resize: vertical;
      line-height: 1.45;
    }
    .agy-sw-err {
      padding: 7px 9px;
      border-radius: var(--r-md, 6px);
      font-size: 12px;
      line-height: 1.4;
      color: var(--sw-error, #cb3d3d);
      background: color-mix(in srgb, var(--sw-error, #cb3d3d) 10%, transparent);
      border: 1px solid color-mix(in srgb, var(--sw-error, #cb3d3d) 28%, transparent);
    }
    .agy-sw-modal-foot {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
      margin-top: 2px;
    }
    .agy-sw-btn {
      all: unset;
      box-sizing: border-box;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 30px;
      padding: 0 12px;
      border-radius: var(--r-md, 6px);
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      transition: background-color 0.12s ease, opacity 0.12s ease;
    }
    .agy-sw-btn.secondary {
      background: var(--sw-secondary, #e6e7e9);
      color: var(--sw-fg-2, #3d4348);
    }
    .agy-sw-btn.secondary:hover {
      color: var(--sw-fg, #1d1f21);
    }
    .agy-sw-btn.primary {
      background: var(--sw-primary, #007acc);
      color: var(--sw-primary-fg, #ffffff);
    }
    .agy-sw-btn.primary:hover:not(:disabled) {
      filter: brightness(1.06);
    }
    .agy-sw-btn:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .agy-sw-toast {
      position: fixed;
      left: 50%;
      bottom: 18px;
      transform: translateX(-50%);
      z-index: 1250;
      max-width: min(360px, calc(100vw - 24px));
      padding: 7px 12px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 500;
      background: var(--sw-fg, #1d1f21);
      color: var(--sw-bg, #f7f7f8);
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.22);
      pointer-events: none;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  `;

  function ensureStyle() {
    if (!document.head) return;
    let el = document.getElementById(STYLE_ID);
    if (!el) {
      el = document.createElement('style');
      el.id = STYLE_ID;
      el.setAttribute('data-agy-sw-bridge', '1');
      document.head.appendChild(el);
    }
    if (el.textContent !== BRIDGE_CSS) el.textContent = BRIDGE_CSS;
  }

  function showToast(msg) {
    if (disposed || !document.body) return;
    const text = String(msg || '').trim();
    if (!text) return;
    if (!toastEl || !toastEl.isConnected) {
      toastEl = document.createElement('div');
      toastEl.className = 'agy-sw-toast';
      toastEl.setAttribute('data-agy-sw-bridge', '1');
      toastEl.setAttribute('role', 'status');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl?.remove();
      toastEl = null;
    }, 2600);
  }

  // ==================== RPC 通信与宿主实时推送 ====================
  function callRpc(method, params = {}, timeoutMs = 20000) {
    return new Promise((resolve, reject) => {
      if (disposed) {
        reject(new Error('Swarm bridge disposed'));
        return;
      }
      const invoke = window.__agySwarmRpc;
      if (typeof invoke !== 'function') {
        reject(new Error(tr('蜂群宿主通道尚未就绪', 'Swarm host bridge is not ready')));
        return;
      }
      const id = `swrpc_${++rpcSeq}_${Date.now()}`;
      const timer = setTimeout(() => {
        pendingRpc.delete(id);
        reject(new Error(tr('请求超时', 'Request timed out')));
      }, timeoutMs);
      pendingRpc.set(id, { resolve, reject, timer });
      try {
        invoke(JSON.stringify({ id, method, params }));
      } catch (err) {
        clearTimeout(timer);
        pendingRpc.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  const onRpcResolve = (id, result, error) => {
    const entry = pendingRpc.get(id);
    if (!entry) return;
    pendingRpc.delete(id);
    clearTimeout(entry.timer);
    if (error) {
      const msg = typeof error === 'string' ? error : (error?.message || String(error));
      entry.reject(new Error(msg));
    } else {
      entry.resolve(result);
    }
  };
  window.__agySwarmRpcResolve = onRpcResolve;

  function resolveUrlConvId() {
    try {
      const sidecarId = typeof window.sidecar?.conversationId === 'string' ? window.sidecar.conversationId.trim() : '';
      if (sidecarId) return sidecarId;
      const search = new URLSearchParams(location.search);
      const qp = search.get('conversationId') || search.get('swarmId') || search.get('swarm') || '';
      return typeof qp === 'string' ? qp.trim() : '';
    } catch {
      return '';
    }
  }

  function resolveActiveConversationId() {
    return state.swarmId || state.conversationId || resolveUrlConvId();
  }

  async function detectSwarmFromPage() {
    const conv = resolveUrlConvId();
    if (conv) state.conversationId = conv;
    try {
      const fetcher = typeof window.sidecar?.fetch === 'function'
        ? window.sidecar.fetch.bind(window.sidecar)
        : (typeof fetch === 'function' ? fetch : null);
      if (!fetcher) return;
      const q = new URLSearchParams({ omitRaw: '1', tail: '1' });
      if (conv) q.set('conversationId', conv);
      const res = await fetcher(`/api/swarm?${q.toString()}`, { method: 'GET' });
      if (!res?.ok) return;
      const data = await res.json();
      const detectedConv = typeof data?.conversationId === 'string' ? data.conversationId.trim() : '';
      const detectedSwarm = typeof data?.swarm === 'string' ? data.swarm.trim() : '';
      if (detectedConv) state.conversationId = detectedConv;
      const authoritativeId = detectedSwarm || detectedConv;
      if (authoritativeId && state.swarmId && state.swarmId !== authoritativeId) {
        state.swarmId = authoritativeId;
        state.membersByName = new Map();
        state.membersByLower = new Map();
        state.hasSwarm = false;
        scheduleSync();
      } else if (detectedSwarm) {
        state.swarmId = detectedSwarm;
      }
    } catch { /* 页面尚未挂载或非 sidecar 路由时静默忽略 */ }
  }

  function normalizeMember(rawName, raw) {
    if (!raw || typeof raw !== 'object') return null;
    const name = String(raw.name || rawName || '').trim();
    if (!name) return null;
    const target = String(raw.target || '').trim();
    const backendRaw = String(raw.backend || '').trim().toLowerCase();
    const backend = backendRaw === 'codex' || target.toLowerCase().startsWith('codex::') || target.toLowerCase() === 'codex'
      ? 'codex'
      : 'api';
    const tpsNum = Number(raw.tps ?? raw.speedTps);
    const ctxUsed = Number(raw.contextUsed);
    const ctxMax = Number(raw.contextMax);
    let ctxPct = raw.contextPercent != null ? Number(raw.contextPercent) : NaN;
    if (!Number.isFinite(ctxPct) && Number.isFinite(ctxUsed) && Number.isFinite(ctxMax) && ctxMax > 0) {
      ctxPct = (ctxUsed / ctxMax) * 100;
    }
    const stepNum = Number(raw.stepCount ?? raw.step);
    return {
      name,
      target,
      backend,
      providerLabel: String(raw.providerLabel || raw.providerName || (backend === 'codex' ? 'OpenAI Codex' : '')).trim(),
      modelLabel: String(raw.modelLabel || raw.model || '').trim(),
      permission: String(raw.permission || '').trim(),
      sessionId: String(raw.sessionId || '').trim(),
      status: String(raw.status || '').trim(),
      tps: Number.isFinite(tpsNum) && tpsNum > 0 ? tpsNum : null,
      contextUsed: Number.isFinite(ctxUsed) && ctxUsed >= 0 ? ctxUsed : null,
      contextMax: Number.isFinite(ctxMax) && ctxMax > 0 ? ctxMax : null,
      contextPercent: Number.isFinite(ctxPct) ? Math.min(100, Math.max(0, ctxPct)) : null,
      stepCount: Number.isFinite(stepNum) && stepNum > 0 ? Math.floor(stepNum) : 0,
      lastActivity: String(raw.lastActivity || '').trim(),
      killed: Boolean(raw.killed)
    };
  }

  function applyExternalSnapshot(rawSnapshot) {
    if (!rawSnapshot || typeof rawSnapshot !== 'object') return;
    const snap = (rawSnapshot.members && typeof rawSnapshot.members === 'object')
      ? rawSnapshot
      : (rawSnapshot.snapshot && typeof rawSnapshot.snapshot === 'object' ? rawSnapshot.snapshot : rawSnapshot);

    const incomingSwarmId = typeof snap.swarmId === 'string' ? snap.swarmId.trim() : '';
    const pageBoundId = state.swarmId || state.conversationId || resolveUrlConvId();
    // 若当前页面已通过上下文或 URL 锁定所属会话/蜂群，则忽略不匹配的跨窗口广播快照
    if (pageBoundId && (!incomingSwarmId || incomingSwarmId !== pageBoundId)) {
      return;
    }
    if (incomingSwarmId && !state.swarmId) {
      state.swarmId = incomingSwarmId;
    }
    if (typeof snap.hasSwarm === 'boolean') state.hasSwarm = snap.hasSwarm;
    if (typeof snap.title === 'string') state.title = snap.title;
    if (Number.isFinite(Number(snap.head))) state.head = Number(snap.head);

    const nextByName = new Map();
    const nextByLower = new Map();
    const rawMembers = snap.members;
    if (Array.isArray(rawMembers)) {
      for (const item of rawMembers) {
        const norm = normalizeMember('', item);
        if (!norm) continue;
        nextByName.set(norm.name, norm);
        nextByLower.set(norm.name.toLowerCase(), norm);
      }
    } else if (rawMembers && typeof rawMembers === 'object') {
      for (const [key, val] of Object.entries(rawMembers)) {
        const norm = normalizeMember(key, val);
        if (!norm) continue;
        nextByName.set(norm.name, norm);
        nextByLower.set(norm.name.toLowerCase(), norm);
      }
    }
    state.membersByName = nextByName;
    state.membersByLower = nextByLower;
    scheduleSync();
  }

  const onExternalUpdate = snapshot => {
    if (disposed) return;
    applyExternalSnapshot(snapshot);
  };
  window.__agySwarmExternalUpdate = onExternalUpdate;

  function lookupExternalMember(name) {
    const clean = String(name || '').trim().replace(/^@+/, '');
    if (!clean) return null;
    return state.membersByName.get(clean) || state.membersByLower.get(clean.toLowerCase()) || null;
  }

  // ==================== 外部模型目录解析 ====================
  function parseWorkersCatalog(res) {
    if (!res || typeof res !== 'object') return;
    state.catalog = res;
    catalogLoadedAt = Date.now();
    const groups = [];
    const options = [];
    const seen = new Set();

    const codex = res.codex && typeof res.codex === 'object' ? res.codex : null;
    const configuredTarget = String(res.configured?.target || res.settings?.externalWorkerTarget || '').trim();
    if (codex?.available || configuredTarget.startsWith('codex::')) {
      const codexItems = [];
      const defaultTag = typeof codex?.defaultModel === 'string' && codex.defaultModel.trim()
        ? codex.defaultModel.trim()
        : 'default';
      const defEntry = {
        target: 'codex::default',
        backend: 'codex',
        label: tr('Codex 默认', 'Codex default'),
        tag: defaultTag,
        providerLabel: 'OpenAI Codex'
      };
      codexItems.push(defEntry);
      options.push(defEntry);
      seen.add(defEntry.target);

      const rawCodexModels = Array.isArray(codex?.models) ? codex.models : [];
      for (const m of rawCodexModels) {
        const slug = String(typeof m === 'string' ? m : (m?.model || m?.slug || '')).trim();
        if (!slug) continue;
        const target = `codex::${slug}`;
        if (seen.has(target)) continue;
        seen.add(target);
        const entry = {
          target,
          backend: 'codex',
          label: slug,
          tag: 'Codex',
          providerLabel: 'OpenAI Codex'
        };
        codexItems.push(entry);
        options.push(entry);
      }
      groups.push({ id: 'codex', label: 'OpenAI Codex', items: codexItems });
    }

    const providers = Array.isArray(res.providers) ? res.providers : [];
    for (const p of providers) {
      if (!p || typeof p !== 'object') continue;
      const pId = String(p.id || '').trim();
      if (!pId) continue;
      const pName = String(p.name || pId).trim();
      const models = Array.isArray(p.models) ? p.models : [];
      const items = [];
      for (const m of models) {
        const clean = String(m || '').trim();
        if (!clean) continue;
        const target = `${pId}::${clean}`;
        if (seen.has(target)) continue;
        seen.add(target);
        const entry = {
          target,
          backend: 'api',
          label: clean,
          tag: pName,
          providerLabel: pName
        };
        items.push(entry);
        options.push(entry);
      }
      if (items.length) {
        groups.push({ id: pId, label: pName, items });
      }
    }

    state.modelGroups = groups;
    state.modelOptions = options;
  }

  function collectExistingMemberNames() {
    const names = new Set();
    for (const key of state.membersByLower.keys()) names.add(key);
    document.querySelectorAll('#members article.o2-mrow[data-open-member]').forEach(el => {
      const n = String(el.getAttribute('data-open-member') || '').trim().toLowerCase();
      if (n) names.add(n);
    });
    return names;
  }

  function suggestMemberName(target) {
    const raw = String(target || '').trim();
    let slug = 'worker';
    if (!raw || raw === 'codex::default' || raw.toLowerCase() === 'codex') {
      const defModel = String(state.catalog?.codex?.defaultModel || '').trim();
      slug = defModel ? `codex-${defModel}` : 'codex-worker';
    } else if (raw.startsWith('codex::')) {
      slug = `codex-${raw.slice('codex::'.length)}`;
    } else if (raw.includes('::')) {
      slug = raw.slice(raw.indexOf('::') + 2);
    } else {
      slug = raw;
    }
    let base = slug
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/-{2,}/g, '-')
      .replace(/^[^a-z0-9]+/, '')
      .replace(/[-_]+$/, '');
    if (!base || base === 'all' || base === 'coordinator' || base.startsWith('coordinator-')) {
      base = 'ext-worker';
    }
    base = base.slice(0, 20).replace(/[-_]+$/, '') || 'ext-worker';
    const existing = collectExistingMemberNames();
    if (!existing.has(base)) return base;
    for (let i = 2; i < 100; i++) {
      const suffix = `-${i}`;
      const candidate = `${base.slice(0, 24 - suffix.length).replace(/[-_]+$/, '')}${suffix}`;
      if (!existing.has(candidate)) return candidate;
    }
    return base;
  }

  function validateMemberName(rawName) {
    const clean = String(rawName || '').trim().toLowerCase();
    if (!clean) return { ok: false, error: tr('请输入成员名', 'Member name is required') };
    if (!MEMBER_NAME_RE.test(clean)) {
      return {
        ok: false,
        error: tr('成员名需以小写字母或数字开头，仅含 a-z / 0-9 / - / _，最多 24 字符', 'Use 1-24 lowercase chars (a-z, 0-9, -, _), starting with a letter or digit')
      };
    }
    if (clean === 'all' || clean === 'coordinator' || clean.startsWith('coordinator-')) {
      return { ok: false, error: tr('不能使用保留名称 all 或 coordinator', 'Reserved name: all / coordinator') };
    }
    return { ok: true, value: clean };
  }

  // ==================== 权限文案 ====================
  function permissionLabel(value) {
    switch (value) {
      case 'read-only':
        return tr('只读 (read-only)', 'Read-only (read-only)');
      case 'workspace-write':
        return tr('工作区写入 (workspace-write)', 'Workspace write (workspace-write)');
      case 'workspace-exec':
        return tr('工作区执行 (workspace-exec)', 'Workspace exec (workspace-exec)');
      case 'full-access':
        return tr('完全访问 (full-access)', 'Full access (full-access)');
      default:
        return value;
    }
  }

  // ==================== 添加外部成员弹窗 ====================
  function closeAddModal() {
    if (modalEl) {
      modalEl.remove();
      modalEl = null;
    }
  }

  async function refreshCatalog(force = false) {
    if (!force && state.modelOptions.length > 0 && Date.now() - catalogLoadedAt < 30000) {
      return state.catalog;
    }
    try {
      const res = await callRpc('external.workers.list', {}, 15000);
      if (res) parseWorkersCatalog(res);
      return res;
    } catch {
      return state.catalog;
    }
  }

  async function refreshStatus() {
    await detectSwarmFromPage();
    try {
      const convId = resolveActiveConversationId();
      const res = await callRpc('external.swarm.status', convId ? { conversationId: convId } : {}, 15000);
      if (res) applyExternalSnapshot(res);
      return res;
    } catch {
      return null;
    }
  }

  function populateTargetSelect(selectEl, preferredTarget) {
    selectEl.textContent = '';
    if (!state.modelGroups.length) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = tr('未检测到可用外部模型（请在 Powertools 设置中配置）', 'No external models available (configure in Powertools Settings)');
      selectEl.appendChild(opt);
      return '';
    }
    let chosen = '';
    for (const grp of state.modelGroups) {
      const optGroup = document.createElement('optgroup');
      optGroup.label = grp.label;
      for (const item of grp.items) {
        const opt = document.createElement('option');
        opt.value = item.target;
        opt.textContent = item.backend === 'codex'
          ? (item.target === 'codex::default' ? `${item.label} (${item.tag})` : `${item.label} [Codex]`)
          : item.label;
        if (preferredTarget && item.target === preferredTarget) {
          opt.selected = true;
          chosen = item.target;
        }
        optGroup.appendChild(opt);
      }
      selectEl.appendChild(optGroup);
    }
    if (!chosen && state.modelOptions.length) {
      chosen = state.modelOptions[0].target;
      selectEl.value = chosen;
    }
    return chosen;
  }

  function openAddModal() {
    if (disposed || !document.body) return;
    closeModelMenu();
    closeAddModal();

    const backdrop = document.createElement('div');
    backdrop.id = MODAL_ID;
    backdrop.className = 'agy-sw-backdrop';
    backdrop.setAttribute('data-agy-sw-bridge', '1');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', tr('添加外部成员', 'Add External Member'));

    const modal = document.createElement('form');
    modal.className = 'agy-sw-modal';
    modal.noValidate = true;

    const head = document.createElement('div');
    head.className = 'agy-sw-modal-head';
    const title = document.createElement('h3');
    title.className = 'agy-sw-modal-title';
    title.textContent = tr('添加外部成员', 'Add External Member');
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'agy-sw-modal-close';
    closeBtn.setAttribute('aria-label', tr('关闭', 'Close'));
    closeBtn.textContent = '\u00d7';
    closeBtn.addEventListener('click', closeAddModal);
    head.append(title, closeBtn);

    // 字段 1：外部模型
    const targetField = document.createElement('div');
    targetField.className = 'agy-sw-field';
    const targetLabel = document.createElement('label');
    targetLabel.className = 'agy-sw-label';
    targetLabel.textContent = tr('外部模型', 'External Model');
    const targetSelect = document.createElement('select');
    targetSelect.className = 'agy-sw-select';
    targetSelect.setAttribute('data-testid', 'agy-sw-add-target');
    targetField.append(targetLabel, targetSelect);

    // 字段 2：成员名
    const nameField = document.createElement('div');
    nameField.className = 'agy-sw-field';
    const nameLabel = document.createElement('label');
    nameLabel.className = 'agy-sw-label';
    const nameLabelTxt = document.createElement('span');
    nameLabelTxt.textContent = tr('成员名', 'Member Name');
    const nameHint = document.createElement('span');
    nameHint.className = 'agy-sw-hint';
    nameHint.textContent = tr('小写字母 / 数字 / - / _', 'lowercase / digits / - / _');
    nameLabel.append(nameLabelTxt, nameHint);
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'agy-sw-input';
    nameInput.maxLength = 24;
    nameInput.autocomplete = 'off';
    nameInput.placeholder = 'deepseek-v4';
    nameInput.setAttribute('data-testid', 'agy-sw-add-name');
    nameField.append(nameLabel, nameInput);

    // 字段 3：工作区权限
    const permField = document.createElement('div');
    permField.className = 'agy-sw-field';
    const permLabel = document.createElement('label');
    permLabel.className = 'agy-sw-label';
    permLabel.textContent = tr('权限级别', 'Permission');
    const permSelect = document.createElement('select');
    permSelect.className = 'agy-sw-select';
    permSelect.setAttribute('data-testid', 'agy-sw-add-permission');
    for (const p of PERMISSION_VALUES) {
      const opt = document.createElement('option');
      opt.value = p;
      opt.textContent = permissionLabel(p);
      permSelect.appendChild(opt);
    }
    const defaultPerm = String(state.catalog?.settings?.externalPermission || 'read-only').trim();
    permSelect.value = PERMISSION_VALUES.includes(defaultPerm) ? defaultPerm : 'read-only';
    permField.append(permLabel, permSelect);

    // 字段 4：任务简报
    const briefField = document.createElement('div');
    briefField.className = 'agy-sw-field';
    const briefLabel = document.createElement('label');
    briefLabel.className = 'agy-sw-label';
    briefLabel.textContent = tr('任务简报', 'Task Brief');
    const briefInput = document.createElement('textarea');
    briefInput.className = 'agy-sw-textarea';
    briefInput.rows = 3;
    briefInput.placeholder = tr('描述该成员负责的职责与完成标准（完成后会在留言板回报）', 'Describe what this member owns and what done looks like');
    briefInput.setAttribute('data-testid', 'agy-sw-add-brief');
    briefField.append(briefLabel, briefInput);

    // 错误提示
    const errBox = document.createElement('div');
    errBox.className = 'agy-sw-err';
    errBox.style.display = 'none';
    const setErr = msg => {
      if (!msg) {
        errBox.style.display = 'none';
        errBox.textContent = '';
      } else {
        errBox.style.display = '';
        errBox.textContent = String(msg);
      }
    };

    // 底部按钮
    const foot = document.createElement('div');
    foot.className = 'agy-sw-modal-foot';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'agy-sw-btn secondary';
    cancelBtn.textContent = tr('取消', 'Cancel');
    cancelBtn.addEventListener('click', closeAddModal);
    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'agy-sw-btn primary';
    submitBtn.textContent = tr('加入蜂群', 'Add to Swarm');
    submitBtn.setAttribute('data-testid', 'agy-sw-add-submit');
    foot.append(cancelBtn, submitBtn);

    modal.append(head, targetField, nameField, permField, briefField, errBox, foot);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);
    modalEl = backdrop;

    let nameDirty = false;
    const syncSuggestedName = () => {
      if (!nameDirty && targetSelect.value) {
        nameInput.value = suggestMemberName(targetSelect.value);
      }
    };

    const preferredTarget = String(state.catalog?.configured?.target || state.catalog?.settings?.externalWorkerTarget || '').trim();
    populateTargetSelect(targetSelect, preferredTarget);
    syncSuggestedName();

    targetSelect.addEventListener('change', () => {
      setErr('');
      syncSuggestedName();
    });
    nameInput.addEventListener('input', () => {
      nameDirty = Boolean(nameInput.value.trim());
      setErr('');
    });
    briefInput.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        modal.requestSubmit();
      }
    });
    backdrop.addEventListener('click', e => {
      if (e.target === backdrop) closeAddModal();
    });

    let submitting = false;
    modal.addEventListener('submit', async e => {
      e.preventDefault();
      if (submitting) return;
      const target = String(targetSelect.value || '').trim();
      if (!target) {
        setErr(tr('请先选择外部模型', 'Please select an external model'));
        return;
      }
      const checkedName = validateMemberName(nameInput.value);
      if (!checkedName.ok) {
        setErr(checkedName.error);
        nameInput.focus();
        return;
      }
      const brief = String(briefInput.value || '').trim();
      if (!brief) {
        setErr(tr('请输入任务简报', 'Please enter a task brief'));
        briefInput.focus();
        return;
      }
      const permission = PERMISSION_VALUES.includes(permSelect.value) ? permSelect.value : 'read-only';

      submitting = true;
      setErr('');
      submitBtn.disabled = true;
      submitBtn.textContent = tr('添加中...', 'Adding...');
      try {
        await detectSwarmFromPage();
        const convId = resolveActiveConversationId();
        const res = await callRpc('external.swarm.add', {
          ...(convId ? { conversationId: convId } : {}),
          ...(state.swarmId ? { swarmId: state.swarmId } : {}),
          name: checkedName.value,
          target,
          permission,
          brief
        }, 30000);
        if (res?.ok === false) {
          throw new Error(res.error || tr('添加外部成员失败', 'Failed to add external member'));
        }
        closeAddModal();
        showToast(tr(`已加入外部成员 @${checkedName.value}`, `Added external member @${checkedName.value}`));
        void refreshStatus();
      } catch (err) {
        setErr(err?.message || tr('添加外部成员失败', 'Failed to add external member'));
      } finally {
        submitting = false;
        if (submitBtn.isConnected) {
          submitBtn.disabled = false;
          submitBtn.textContent = tr('加入蜂群', 'Add to Swarm');
        }
      }
    });

    // 若目录尚未加载或已过期，异步刷新模型列表并同步选项
    void refreshCatalog(state.modelOptions.length === 0).then(() => {
      if (!modalEl || modalEl !== backdrop || !targetSelect.isConnected) return;
      const prevVal = targetSelect.value;
      const pref = prevVal || String(state.catalog?.configured?.target || state.catalog?.settings?.externalWorkerTarget || '').trim();
      populateTargetSelect(targetSelect, pref);
      syncSuggestedName();
      const nextDefPerm = String(state.catalog?.settings?.externalPermission || '').trim();
      if (!permSelect.dataset.userChanged && PERMISSION_VALUES.includes(nextDefPerm)) {
        permSelect.value = nextDefPerm;
      }
    });
    permSelect.addEventListener('change', () => {
      permSelect.dataset.userChanged = '1';
    });

    setTimeout(() => {
      if (briefInput.isConnected) briefInput.focus();
    }, 20);
  }

  // ==================== 快捷切模型下拉菜单 ====================
  function closeModelMenu() {
    if (modelMenuEl) {
      modelMenuEl.remove();
      modelMenuEl = null;
    }
    modelMenuAnchor = null;
    modelMenuMember = '';
  }

  function positionModelMenu(menu, anchor) {
    if (!menu || !anchor || !anchor.isConnected) return;
    const rect = anchor.getBoundingClientRect();
    const vw = window.innerWidth || 400;
    const vh = window.innerHeight || 600;
    const mw = Math.min(310, Math.max(220, menu.offsetWidth || 240));
    const mh = Math.min(320, menu.offsetHeight || 220);
    let left = rect.right - mw;
    if (left < 8) left = Math.max(8, rect.left);
    if (left + mw > vw - 8) left = Math.max(8, vw - mw - 8);
    let top = rect.bottom + 4;
    if (top + mh > vh - 8 && rect.top - mh - 4 >= 8) {
      top = rect.top - mh - 4;
    }
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
  }

  async function handleSwitchModel(memberName, nextTarget) {
    closeModelMenu();
    if (!memberName || !nextTarget) return;
    state.busyMembers.add(memberName);
    scheduleSync();
    try {
      await detectSwarmFromPage();
      const convId = resolveActiveConversationId();
      const res = await callRpc('external.swarm.model', {
        ...(convId ? { conversationId: convId } : {}),
        ...(state.swarmId ? { swarmId: state.swarmId } : {}),
        name: memberName,
        target: nextTarget
      }, 20000);
      if (res?.ok === false) {
        throw new Error(res.error || tr('切换模型失败', 'Failed to switch model'));
      }
      showToast(tr(`@${memberName} 已切换模型`, `Switched model for @${memberName}`));
      await refreshStatus();
    } catch (err) {
      showToast(err?.message || tr('切换模型失败', 'Failed to switch model'));
    } finally {
      state.busyMembers.delete(memberName);
      scheduleSync();
    }
  }

  function openModelMenu(anchor, member) {
    if (disposed || !document.body || !anchor || !member) return;
    if (modelMenuEl && modelMenuMember === member.name && modelMenuAnchor === anchor) {
      closeModelMenu();
      return;
    }
    closeModelMenu();

    const menu = document.createElement('div');
    menu.id = MENU_ID;
    menu.className = 'agy-sw-model-menu';
    menu.setAttribute('data-agy-sw-bridge', '1');
    menu.setAttribute('role', 'menu');

    const renderMenuItems = () => {
      menu.textContent = '';
      if (!state.modelGroups.length) {
        const empty = document.createElement('div');
        empty.className = 'agy-sw-menu-empty';
        empty.textContent = tr('暂无可切换的外部模型', 'No external models available');
        menu.appendChild(empty);
        return;
      }
      for (const grp of state.modelGroups) {
        const heading = document.createElement('div');
        heading.className = 'agy-sw-menu-group';
        heading.textContent = grp.label;
        menu.appendChild(heading);
        for (const item of grp.items) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `agy-sw-menu-item${item.target === member.target ? ' current' : ''}`;
          btn.setAttribute('role', 'menuitem');
          const lbl = document.createElement('span');
          lbl.className = 'agy-sw-menu-label';
          lbl.textContent = item.label;
          const tag = document.createElement('span');
          tag.className = 'agy-sw-menu-tag';
          tag.textContent = item.target === member.target ? tr('当前', 'Current') : item.tag;
          btn.append(lbl, tag);
          btn.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            void handleSwitchModel(member.name, item.target);
          });
          menu.appendChild(btn);
        }
      }
      positionModelMenu(menu, anchor);
    };

    document.body.appendChild(menu);
    modelMenuEl = menu;
    modelMenuAnchor = anchor;
    modelMenuMember = member.name;
    renderMenuItems();
    positionModelMenu(menu, anchor);

    if (!state.modelGroups.length) {
      void refreshCatalog(true).then(() => {
        if (modelMenuEl === menu && menu.isConnected) renderMenuItems();
      });
    }
  }

  async function handleOpenMemberDetail(member) {
    if (!member) return;
    try {
      await detectSwarmFromPage();
      const res = await callRpc('external.swarm.openMember', {
        sessionId: member.sessionId || '',
        swarmId: state.swarmId || state.conversationId || '',
        name: member.name
      }, 15000);
      if (res?.ok === false) {
        showToast(res.error || tr('暂无法打开子代理详情', 'Unable to open worker details'));
      }
    } catch (err) {
      showToast(err?.message || tr('打开子代理详情失败', 'Failed to open worker details'));
    }
  }

  async function handleKillMember(member) {
    if (!member || member.killed) return;
    state.busyMembers.add(member.name);
    scheduleSync();
    try {
      await detectSwarmFromPage();
      const convId = resolveActiveConversationId();
      const res = await callRpc('external.swarm.kill', {
        ...(convId ? { conversationId: convId } : {}),
        ...(state.swarmId ? { swarmId: state.swarmId } : {}),
        name: member.name
      }, 20000);
      if (res?.ok === false) {
        throw new Error(res.error || tr('停止成员失败', 'Failed to stop member'));
      }
      showToast(tr(`已停止 @${member.name}`, `Stopped @${member.name}`));
      await refreshStatus();
    } catch (err) {
      showToast(err?.message || tr('停止成员失败', 'Failed to stop member'));
    } finally {
      state.busyMembers.delete(member.name);
      scheduleSync();
    }
  }

  // ==================== DOM 幂等增强（对抗 hive.js / app.js 重绘） ====================
  function createAddButton(slot) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `agy-sw-add-btn${slot === 'members' ? ' in-members' : ''}`;
    btn.setAttribute('data-agy-sw-bridge', '1');
    btn.setAttribute('data-agy-sw-add-btn', slot);
    btn.setAttribute('data-testid', `agy-swarm-add-external-${slot}`);
    btn.title = tr('添加外部 API 或 Codex 成员到当前蜂群', 'Add an external API or Codex member to this swarm');
    const plus = document.createElement('span');
    plus.className = 'agy-sw-add-plus';
    plus.setAttribute('aria-hidden', 'true');
    plus.textContent = '+';
    const lbl = document.createElement('span');
    lbl.textContent = tr('外部成员', 'External');
    btn.append(plus, lbl);
    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      openAddModal();
    });
    return btn;
  }

  function syncAddButtons() {
    const labelText = tr('外部成员', 'External');
    // (a1) 顶栏 header.header > .header-row，位于 #live 左侧
    const headerRow = document.querySelector('header.header > .header-row');
    if (headerRow) {
      const liveEl = headerRow.querySelector('#live');
      let btn = headerRow.querySelector('[data-agy-sw-add-btn="header"]');
      if (!btn) {
        btn = createAddButton('header');
        if (liveEl) headerRow.insertBefore(btn, liveEl);
        else headerRow.appendChild(btn);
      } else {
        const span = btn.lastElementChild;
        if (span && span.textContent !== labelText) span.textContent = labelText;
        if (liveEl && btn.nextElementSibling !== liveEl) {
          headerRow.insertBefore(btn, liveEl);
        }
      }
    }

    // (a2) Members 视图 .o2-mtop 搜索框右侧
    const mtop = document.querySelector('#members .o2-mtop');
    if (mtop) {
      let btn = mtop.querySelector('[data-agy-sw-add-btn="members"]');
      if (!btn) {
        btn = createAddButton('members');
        mtop.appendChild(btn);
      } else {
        const span = btn.lastElementChild;
        if (span && span.textContent !== labelText) span.textContent = labelText;
      }
    }
  }

  function syncMemberCards() {
    const rows = document.querySelectorAll('#members article.o2-mrow[data-open-member]');
    if (!rows.length) return;
    const lang = getLang();

    for (const row of rows) {
      const memberName = String(row.getAttribute('data-open-member') || '').trim();
      const ext = lookupExternalMember(memberName);
      const col = row.querySelector('.o2-mcol') || row;
      const existingBar = col.querySelector('[data-agy-sw-ext-bar="1"]');
      const existingAct = col.querySelector('[data-agy-sw-ext-act="1"]');

      if (!ext) {
        existingBar?.remove();
        existingAct?.remove();
        continue;
      }

      const busy = state.busyMembers.has(ext.name);
      const tpsStr = ext.tps != null ? `${stripZero(ext.tps.toFixed(1))} tok/s` : '';
      const ctxStr = ext.contextPercent != null ? `${stripZero(ext.contextPercent.toFixed(1))}%` : '';
      const nativeActText = String(col.querySelector('[data-testid="swarm-member-activity"]')?.textContent || '').trim();
      const showAct = Boolean(!ext.killed && ext.lastActivity && ext.lastActivity !== nativeActText);
      const sig = [
        lang,
        ext.backend,
        ext.providerLabel,
        ext.modelLabel,
        ext.target,
        ext.permission,
        ext.sessionId,
        ext.status,
        ext.killed ? '1' : '0',
        tpsStr,
        ctxStr,
        String(ext.stepCount || 0),
        busy ? '1' : '0'
      ].join('|');

      if (!existingBar || existingBar.getAttribute('data-agy-sig') !== sig) {
        const bar = existingBar || document.createElement('div');
        bar.className = 'agy-sw-ext-bar';
        bar.setAttribute('data-agy-sw-bridge', '1');
        bar.setAttribute('data-agy-sw-ext-bar', '1');
        bar.setAttribute('data-agy-sig', sig);
        bar.textContent = '';

        const metaWrap = document.createElement('div');
        metaWrap.className = 'agy-sw-ext-meta';

        const badge = document.createElement('span');
        badge.className = `agy-sw-badge ${ext.backend}`;
        badge.textContent = ext.backend === 'codex' ? 'Codex' : 'API';
        const tipParts = [ext.providerLabel, ext.modelLabel, ext.permission].filter(Boolean);
        if (tipParts.length) badge.title = tipParts.join(' / ');
        metaWrap.appendChild(badge);

        if (tpsStr) {
          const speedEl = document.createElement('span');
          speedEl.className = 'agy-sw-metric';
          speedEl.textContent = tpsStr;
          speedEl.title = tr('实时解码速率', 'Live decode speed');
          metaWrap.appendChild(speedEl);
        }

        if (ctxStr) {
          const ctxEl = document.createElement('span');
          const tone = ext.contextPercent >= 90 ? ' bad' : (ext.contextPercent >= 75 ? ' warn' : '');
          ctxEl.className = `agy-sw-metric${tone}`;
          ctxEl.textContent = ctxStr;
          ctxEl.title = ext.contextMax
            ? `${tr('上下文占比', 'Context usage')}: ${ext.contextUsed ?? 0} / ${ext.contextMax} (${ctxStr})`
            : `${tr('上下文占比', 'Context usage')}: ${ctxStr}`;
          metaWrap.appendChild(ctxEl);
        }

        const actionsWrap = document.createElement('div');
        actionsWrap.className = 'agy-sw-actions';

        // 按钮 1：详情（hive.js:801 放行内部 <button> 点击）
        const detailBtn = document.createElement('button');
        detailBtn.type = 'button';
        detailBtn.className = 'agy-sw-act-btn';
        detailBtn.textContent = tr('详情', 'Details');
        detailBtn.disabled = !ext.sessionId;
        detailBtn.title = ext.sessionId
          ? tr('在 Powertools 子代理面板中查看实时详情', 'Open live details in Powertools subagent panel')
          : tr('该成员尚未开始执行会话', 'No active worker session yet');
        detailBtn.setAttribute('data-testid', `agy-sw-member-detail-${ext.name}`);
        detailBtn.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          void handleOpenMemberDetail(ext);
        });
        actionsWrap.appendChild(detailBtn);

        // 按钮 2：切模型
        const modelBtn = document.createElement('button');
        modelBtn.type = 'button';
        modelBtn.className = 'agy-sw-act-btn';
        modelBtn.textContent = tr('切模型', 'Model');
        modelBtn.disabled = busy || ext.killed;
        modelBtn.title = tr('切换外部模型', 'Switch external model');
        modelBtn.setAttribute('data-testid', `agy-sw-member-model-${ext.name}`);
        modelBtn.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          openModelMenu(modelBtn, ext);
        });
        actionsWrap.appendChild(modelBtn);

        // 按钮 3：停止
        if (!ext.killed) {
          const stopBtn = document.createElement('button');
          stopBtn.type = 'button';
          stopBtn.className = 'agy-sw-act-btn danger';
          stopBtn.textContent = busy ? tr('处理中', 'Busy') : tr('停止', 'Stop');
          stopBtn.disabled = busy;
          stopBtn.title = tr('停止并移除该外部成员', 'Stop and retire this external member');
          stopBtn.setAttribute('data-testid', `agy-sw-member-stop-${ext.name}`);
          stopBtn.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            void handleKillMember(ext);
          });
          actionsWrap.appendChild(stopBtn);
        }

        bar.append(metaWrap, actionsWrap);
        if (!existingBar) {
          const insertBefore = col.querySelector('.o2-mnow');
          if (insertBefore) col.insertBefore(bar, insertBefore);
          else col.appendChild(bar);
        }
      }

      // 当前步骤摘要
      if (showAct) {
        const isRunning = ext.status === 'running' || ext.status === 'working';
        const actSig = `${isRunning ? '1' : '0'}|${ext.lastActivity}`;
        if (!existingAct || existingAct.getAttribute('data-agy-sig') !== actSig) {
          const actEl = existingAct || document.createElement('div');
          actEl.className = `agy-sw-ext-act${isRunning ? ' running' : ''}`;
          actEl.setAttribute('data-agy-sw-bridge', '1');
          actEl.setAttribute('data-agy-sw-ext-act', '1');
          actEl.setAttribute('data-agy-sig', actSig);
          actEl.textContent = ext.lastActivity;
          actEl.title = ext.lastActivity;
          if (!existingAct) {
            const barNode = col.querySelector('[data-agy-sw-ext-bar="1"]');
            if (barNode && barNode.nextSibling) col.insertBefore(actEl, barNode.nextSibling);
            else col.appendChild(actEl);
          }
        }
      } else {
        existingAct?.remove();
      }
    }
  }

  function syncFeedBadges() {
    const msgs = document.querySelectorAll('#feed article.msg');
    if (!msgs.length) return;
    for (const msg of msgs) {
      const authorEl = msg.querySelector('.msg-author');
      if (!authorEl) continue;
      const authorName = String(authorEl.textContent || '').trim().replace(/^@+/, '');
      const ext = lookupExternalMember(authorName);
      const who = authorEl.parentElement;
      if (!who) continue;
      const existing = who.querySelector('[data-agy-sw-ext-author-badge="1"]');
      if (!ext) {
        existing?.remove();
        continue;
      }
      const label = ext.backend === 'codex' ? 'Codex' : 'API';
      const tip = [ext.providerLabel, ext.modelLabel].filter(Boolean).join(' / ') || label;
      const sig = `${ext.backend}|${tip}`;
      if (existing && existing.getAttribute('data-agy-sig') === sig) continue;
      const badge = existing || document.createElement('span');
      badge.className = `agy-sw-msg-badge ${ext.backend}`;
      badge.setAttribute('data-agy-sw-bridge', '1');
      badge.setAttribute('data-agy-sw-ext-author-badge', '1');
      badge.setAttribute('data-agy-sig', sig);
      badge.textContent = label;
      badge.title = tip;
      if (!existing) {
        if (authorEl.nextSibling) who.insertBefore(badge, authorEl.nextSibling);
        else who.appendChild(badge);
      }
    }
  }

  function syncDom() {
    syncRaf = 0;
    if (disposed) return;
    ensureStyle();
    syncAddButtons();
    syncMemberCards();
    syncFeedBadges();
  }

  function scheduleSync() {
    if (disposed || syncRaf) return;
    if (typeof requestAnimationFrame === 'function') {
      syncRaf = requestAnimationFrame(syncDom);
    } else {
      syncRaf = setTimeout(syncDom, 16);
    }
  }

  // ==================== 全局事件与 MutationObserver ====================
  const onDocClick = e => {
    if (!modelMenuEl) return;
    const target = e.target;
    if (modelMenuEl.contains(target) || (modelMenuAnchor && modelMenuAnchor.contains(target))) return;
    closeModelMenu();
  };

  const onDocKeyDown = e => {
    if (e.key === 'Escape') {
      if (modelMenuEl) {
        e.preventDefault();
        closeModelMenu();
      } else if (modalEl) {
        e.preventDefault();
        closeAddModal();
      }
    }
  };

  const onWindowScrollOrResize = () => {
    if (modelMenuEl && modelMenuAnchor) {
      if (!modelMenuAnchor.isConnected) closeModelMenu();
      else positionModelMenu(modelMenuEl, modelMenuAnchor);
    }
  };

  document.addEventListener('click', onDocClick, true);
  document.addEventListener('keydown', onDocKeyDown, true);
  window.addEventListener('resize', onWindowScrollOrResize, { passive: true });
  window.addEventListener('scroll', onWindowScrollOrResize, { passive: true, capture: true });

  const isOwnNode = node => node?.nodeType === 1 && (
    node.hasAttribute('data-agy-sw-bridge') ||
    Boolean(node.closest?.('[data-agy-sw-bridge="1"]'))
  );

  const observer = new MutationObserver(records => {
    if (disposed) return;
    for (const r of records) {
      if (isOwnNode(r.target)) continue;
      if (r.type === 'childList') {
        const changed = [...(r.addedNodes || []), ...(r.removedNodes || [])];
        if (changed.length > 0 && changed.every(isOwnNode)) continue;
      }
      scheduleSync();
      return;
    }
  });

  function startObserver() {
    if (disposed || !document.body) return;
    observer.observe(document.body, { childList: true, subtree: true });
    scheduleSync();
  }

  let initAttempts = 0;
  async function initData() {
    if (disposed) return;
    await detectSwarmFromPage();
    if (typeof window.__agySwarmRpc !== 'function') {
      if (initAttempts < 8) {
        initAttempts += 1;
        initRetryTimer = setTimeout(() => { void initData(); }, 300);
      }
      return;
    }
    await Promise.all([
      refreshStatus(),
      refreshCatalog(false)
    ]);
    scheduleSync();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      ensureStyle();
      startObserver();
      void initData();
    }, { once: true });
  } else {
    ensureStyle();
    startObserver();
    void initData();
  }

  // 低频兜底检测当前 iframe 是否切换了蜂群会话
  swarmPollTimer = setInterval(() => {
    if (disposed || document.hidden) return;
    const prevSwarm = state.swarmId;
    const prevConv = state.conversationId;
    void detectSwarmFromPage().then(() => {
      if (disposed) return;
      if ((state.swarmId && state.swarmId !== prevSwarm) || (state.conversationId && state.conversationId !== prevConv)) {
        void refreshStatus();
      }
    });
  }, 4000);

  function dispose() {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    if (syncRaf) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(syncRaf);
      else clearTimeout(syncRaf);
      syncRaf = 0;
    }
    clearTimeout(initRetryTimer);
    clearInterval(swarmPollTimer);
    clearTimeout(toastTimer);
    closeAddModal();
    closeModelMenu();
    toastEl?.remove();
    toastEl = null;
    document.removeEventListener('click', onDocClick, true);
    document.removeEventListener('keydown', onDocKeyDown, true);
    window.removeEventListener('resize', onWindowScrollOrResize);
    window.removeEventListener('scroll', onWindowScrollOrResize, true);
    document.querySelectorAll('[data-agy-sw-bridge="1"]').forEach(el => el.remove());
    for (const entry of pendingRpc.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error('Swarm bridge disposed'));
    }
    pendingRpc.clear();
    if (window.__agySwarmRpcResolve === onRpcResolve) delete window.__agySwarmRpcResolve;
    if (window.__agySwarmExternalUpdate === onExternalUpdate) delete window.__agySwarmExternalUpdate;
    if (globalThis.__agySwarmBridgeDispose === dispose) delete globalThis.__agySwarmBridgeDispose;
    if (globalThis.__agySwarmBridge?.dispose === dispose) delete globalThis.__agySwarmBridge;
  }

  globalThis.__agySwarmBridgeDispose = dispose;
  globalThis.__agySwarmBridge = {
    version: 1,
    refresh: () => Promise.all([refreshStatus(), refreshCatalog(true)]),
    openAddModal,
    dispose
  };
})();

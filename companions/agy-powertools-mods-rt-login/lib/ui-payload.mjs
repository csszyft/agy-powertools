import { PLUGIN_VERSION, sanitizeRtState } from './config.mjs';

function ptmodRtLoginRunner(expectedOrigin, initialState, revision, pluginVersion = '1.3.3') {
  if (typeof window !== 'object' || window !== window.top) return;
  if (expectedOrigin && location.origin !== expectedOrigin) return;

  let prevDialogRtActive = false;
  let prevDialogCredValue = '';
  try {
    const prevRtTab = document.querySelector('[data-testid="agy-add-account-dialog"] [data-testid="agy-add-account-tab-rt"]');
    const prevInput = document.querySelector('[data-testid="agy-add-account-dialog"] [data-testid="agy-add-account-rt-input"]');
    prevDialogRtActive = prevRtTab?.getAttribute('aria-selected') === 'true';
    prevDialogCredValue = typeof prevInput?.value === 'string' ? prevInput.value : '';
  } catch {}

  try { globalThis.__ptmodRtLogin?.dispose?.(); } catch {}

  const BINDING_NAME = '__ptmodRtLoginSend';
  const RECEIVE_FN_NAME = '__ptmodRtLoginReceive';
  const STYLE_ID = 'ptmod-rt-login-style';

  let modState = initialState && typeof initialState === 'object' ? initialState : { enabled: true, accounts: {} };
  if (modState.enabled === false) {
    globalThis.__ptmodRtLogin = { version: pluginVersion, revision, active: false, dispose() {} };
    return;
  }

  let disposed = false;
  let rpcSeq = 0;
  const pendingRpc = new Map();
  const abortController = new AbortController();
  const { signal } = abortController;
  const cleanups = [];

  function onCleanup(fn) {
    if (typeof fn === 'function') cleanups.push(fn);
  }

  function isZhLang() {
    const lang = String(globalThis.__agyPowertools?.settings?.language || globalThis.__agyInitialSettings?.language || navigator?.language || 'zh-CN');
    return /^zh/i.test(lang);
  }

  function uiText(zh, en) {
    return isZhLang() ? zh : en;
  }

  function normalizeEmail(raw) {
    const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    return /^[^\s@"\\]+@[^\s@"\\]+\.[^\s@"\\]+$/.test(s) ? s : '';
  }

  // Sidecar 双向桥接 RPC
  globalThis[RECEIVE_FN_NAME] = payload => {
    if (!payload || typeof payload !== 'object') return;
    if (payload.type === 'state' && payload.state) {
      modState = payload.state;
      scheduleDomSync();
      return;
    }
    if (payload.id && pendingRpc.has(payload.id)) {
      const entry = pendingRpc.get(payload.id);
      pendingRpc.delete(payload.id);
      clearTimeout(entry.timer);
      if (payload.error) entry.reject(new Error(payload.error));
      else entry.resolve(payload.result);
    }
  };
  onCleanup(() => {
    for (const p of pendingRpc.values()) {
      clearTimeout(p.timer);
      p.reject(new Error('RT mod disposed'));
    }
    pendingRpc.clear();
    if (globalThis[RECEIVE_FN_NAME]) delete globalThis[RECEIVE_FN_NAME];
  });

  function callSidecar(method, params = {}, timeoutMs = 25000) {
    return new Promise((resolve, reject) => {
      const sendFn = globalThis[BINDING_NAME];
      if (typeof sendFn !== 'function') {
        reject(new Error(uiText('RT 伴生服务尚未就绪，请稍候重试', 'RT companion service is not ready yet')));
        return;
      }
      const id = `rt-${Date.now()}-${++rpcSeq}`;
      const timer = setTimeout(() => {
        pendingRpc.delete(id);
        reject(new Error(uiText('RT 伴生服务响应超时', 'RT companion service timed out')));
      }, timeoutMs);
      pendingRpc.set(id, { resolve, reject, timer });
      try {
        sendFn(JSON.stringify({ id, method, params }));
      } catch (err) {
        clearTimeout(timer);
        pendingRpc.delete(id);
        reject(err);
      }
    });
  }

  // 1. 共享无环 __agyPowertoolsReceive 分发器与轻量负整数 __agyPowertoolsHost 通道
  function registerSharedPtReceiveHandler(pluginKey, handlerFn) {
    let bridge = globalThis.__ptmodHostBridge;
    if (!bridge || typeof bridge !== 'object' || !(bridge.handlers instanceof Map)) {
      bridge = { handlers: new Map() };
      globalThis.__ptmodHostBridge = bridge;
    }
    bridge.handlers.set(pluginKey, handlerFn);
    const ensureAttached = () => {
      const cur = globalThis.__agyPowertoolsReceive;
      if (typeof cur !== 'function' || cur.__ptmodSharedDispatcher) return;
      const prev = cur; // 局部不可变 const，绝不修改
      const dispatcher = function ptmodSharedDispatcher(id, reply) {
        for (const fn of bridge.handlers.values()) {
          try {
            if (fn(id, reply) === true) return;
          } catch {}
        }
        return prev.call(this, id, reply);
      };
      dispatcher.__ptmodSharedDispatcher = true;
      dispatcher.__ptmodPrev = prev;
      globalThis.__agyPowertoolsReceive = dispatcher;
    };
    ensureAttached();
    return {
      ensureAttached,
      unregister() { bridge.handlers.delete(pluginKey); }
    };
  }

  let ptNegSeq = -200000;
  const ptNegPending = new Map();
  const receiveBridge = registerSharedPtReceiveHandler('rt-login', (id, reply) => {
    if (typeof id === 'number' && id <= -200000 && ptNegPending.has(id)) {
      const p = ptNegPending.get(id);
      ptNegPending.delete(id);
      clearTimeout(p.timer);
      if (reply?.error && reply.ok !== false) p.reject(new Error(reply.error));
      else p.resolve(reply);
      return true;
    }
    return false;
  });
  onCleanup(() => {
    receiveBridge.unregister();
    for (const p of ptNegPending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error('RT mod disposed'));
    }
    ptNegPending.clear();
  });

  function callPowertoolsHost(method, payload = {}, timeoutMs = 30000) {
    receiveBridge.ensureAttached();
    const hostFn = globalThis.__agyPowertoolsHost;
    if (typeof hostFn !== 'function') return Promise.resolve(null);
    return new Promise((resolve, reject) => {
      const id = --ptNegSeq;
      const timer = setTimeout(() => {
        ptNegPending.delete(id);
        reject(new Error(`${method} timeout`));
      }, timeoutMs);
      ptNegPending.set(id, { resolve, reject, timer });
      try {
        hostFn(JSON.stringify({ id, method, ...payload }));
      } catch (err) {
        clearTimeout(timer);
        ptNegPending.delete(id);
        reject(err);
      }
    });
  }

  async function refreshPowertoolsAccountsAndUi({ refreshQuota = false, refreshDashboard = false } = {}) {
    const env = globalThis.__ptmodPanelsEnv;
    if (env?.loadAccounts) {
      await Promise.resolve(env.loadAccounts()).catch(() => {});
    } else {
      await callPowertoolsHost('accounts.list').catch(() => {});
      const refreshBtn = document.querySelector('[data-testid="agy-accounts-refresh"]');
      if (refreshBtn instanceof HTMLElement && !refreshBtn.hasAttribute('disabled')) {
        try { refreshBtn.click(); } catch {}
      }
    }
    if (refreshQuota && env?.refreshAccountQuotas) {
      void Promise.resolve(env.refreshAccountQuotas()).catch(() => {});
    }
    if (refreshDashboard && env?.loadDashboard) {
      void Promise.resolve(env.loadDashboard(true)).catch(() => {});
    }
    scheduleDomSync();
  }

  async function triggerPowertoolsSwitch(accountId) {
    const env = globalThis.__ptmodPanelsEnv;
    if (env?.switchAccount) {
      return await env.switchAccount(accountId);
    }
    return await callPowertoolsHost('accounts.switch', { accountId, relaunch: true }, 90000);
  }

  function showPowertoolsToast(title, message, tag = 'ptmod-rt-login') {
    const env = globalThis.__ptmodPanelsEnv;
    if (typeof env?.notify === 'function') {
      env.notify({ title, message, tag });
    }
  }

  // 2. 超长 Base64 头像离屏 96x96 WebP 缩略（防止 708KB 头像撑爆 Powertools 512KB 通道）
  const compactAvatarCache = new Map();
  const pendingAvatarJobs = new Set();

  function readLocalGrantedScopes() {
    try {
      const auth = globalThis.__agyNativeAdapter?.authService?.();
      const raw = auth?._authState?.context?.grantedScopes ?? auth?._authState?.context?.scopes;
      return Array.isArray(raw) ? raw.filter(v => typeof v === 'string' && v.trim()) : undefined;
    } catch {
      return undefined;
    }
  }

  function resolveCompactAvatar(email, rawUrl) {
    const raw = typeof rawUrl === 'string' ? rawUrl.trim() : '';
    if (!raw) return '';
    if (raw.length <= 45000) return raw;
    if (!raw.startsWith('data:image/') || typeof Image !== 'function' || typeof document?.createElement !== 'function') return '';
    const key = `${normalizeEmail(email)}|${raw.length}|${raw.slice(-32)}`;
    if (compactAvatarCache.has(key)) return compactAvatarCache.get(key) || '';
    if (!pendingAvatarJobs.has(key)) {
      pendingAvatarJobs.add(key);
      const img = new Image();
      img.onload = () => {
        pendingAvatarJobs.delete(key);
        let out = '';
        try {
          const size = 96;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext?.('2d');
          if (ctx) {
            const sw = img.naturalWidth || size;
            const sh = img.naturalHeight || size;
            const side = Math.min(sw, sh);
            const sx = Math.max(0, Math.floor((sw - side) / 2));
            const sy = Math.max(0, Math.floor((sh - side) / 2));
            ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
            out = canvas.toDataURL('image/webp', 0.86);
            if (!out || out.length > 45000 || !out.startsWith('data:image/webp')) {
              out = canvas.toDataURL('image/jpeg', 0.82);
            }
            if (out.length > 45000) out = '';
          }
        } catch {}
        if (compactAvatarCache.size >= 16) compactAvatarCache.delete(compactAvatarCache.keys().next().value);
        compactAvatarCache.set(key, out);
        if (out && !disposed) {
          void syncActiveIdentityToSidecar(true);
        }
      };
      img.onerror = () => {
        pendingAvatarJobs.delete(key);
        compactAvatarCache.set(key, '');
      };
      img.src = raw;
    }
    return '';
  }

  function wrapNativeAdapter(adapter) {
    if (!adapter || typeof adapter !== 'object' || typeof adapter.capabilities !== 'function' || adapter.capabilities.__ptmodAvatarWrapped) {
      return adapter;
    }
    const origCaps = adapter.capabilities.bind(adapter);
    const wrappedCaps = function (...args) {
      const cap = origCaps(...args);
      if (cap && typeof cap === 'object' && typeof cap.avatarUrl === 'string' && cap.avatarUrl.length > 45000) {
        return { ...cap, avatarUrl: resolveCompactAvatar(cap.email, cap.avatarUrl) };
      }
      return cap;
    };
    wrappedCaps.__ptmodAvatarWrapped = true;
    try { adapter.capabilities = wrappedCaps; } catch {}
    return adapter;
  }

  function installAdapterHook() {
    if (globalThis.__agyNativeAdapter) wrapNativeAdapter(globalThis.__agyNativeAdapter);
  }
  installAdapterHook();

  // 3. 实时同步当前活跃账号本地语音权限（aicode）与自动解锁挂起切换
  let lastSyncedSig = '';
  let syncingIdentity = false;
  async function syncActiveIdentityToSidecar(force = false) {
    if (disposed || syncingIdentity) return;
    receiveBridge.ensureAttached();
    if (globalThis.__agyNativeAdapter) wrapNativeAdapter(globalThis.__agyNativeAdapter);
    const cap = globalThis.__agyNativeAdapter?.capabilities?.() || {};
    const email = normalizeEmail(cap.email);
    if (!email) return;
    const scopes = readLocalGrantedScopes();
    const avatarUrl = typeof cap.avatarUrl === 'string' && cap.avatarUrl.length > 45000
      ? resolveCompactAvatar(email, cap.avatarUrl)
      : (cap.avatarUrl || '');
    const switchPending = Boolean(globalThis.__agyPowertools?.accounts?.switchPending);
    const tierUpgradeSig = cap.tier?.upgradeSubscriptionText || cap.tier?.upgradeSubscriptionUri || '';
    const sig = `${email}|${cap.name || ''}|${cap.planId || ''}|${tierUpgradeSig}|${avatarUrl.length}|${Array.isArray(scopes) ? scopes.join(',') : ''}|${switchPending}`;
    if (!force && sig === lastSyncedSig) return;

    syncingIdentity = true;
    try {
      const res = await callSidecar('syncActive', {
        email,
        name: cap.name || '',
        planId: cap.planId || '',
        plan: cap.plan || '',
        ...(cap.tier && typeof cap.tier === 'object' ? { tier: cap.tier } : {}),
        avatarUrl,
        grantedScopes: scopes
      }, 10000);
      lastSyncedSig = sig;
      if (res?.state) {
        modState = res.state;
        scheduleDomSync();
      }
      if (res?.recoveredSwitch || res?.updatedAvatarOrProfile) {
        await refreshPowertoolsAccountsAndUi({
          refreshQuota: Boolean(res.recoveredSwitch),
          refreshDashboard: Boolean(res.recoveredSwitch)
        });
      }
    } catch {} finally {
      syncingIdentity = false;
    }
  }

  // 4. 注入样式：OAuth / RT 三态语音分类标签 + 添加账号弹窗 RT 页签
  function injectStyle() {
    if (!document.head) return;
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      document.head.appendChild(style);
    }
    style.textContent = [
      '.ptmod-rt-method-badge{display:inline-flex;align-items:center;flex-shrink:0;font-size:10px;line-height:16px;padding:0 6px;border-radius:9999px;font-weight:var(--agy-fw-medium,500);white-space:nowrap;border:1px solid var(--border);background:color-mix(in srgb,var(--secondary) 72%,transparent);color:var(--muted-foreground)}',
      '.ptmod-rt-method-badge[data-method="rt"]{border-color:color-mix(in srgb,var(--primary,#2563eb) 36%,var(--border));background:color-mix(in srgb,var(--primary,#3b82f6) 11%,transparent);color:var(--primary,#1d4ed8)}',
      '.dark .ptmod-rt-method-badge[data-method="rt"]{border-color:color-mix(in srgb,var(--primary,#60a5fa) 42%,var(--border));background:color-mix(in srgb,var(--primary,#60a5fa) 15%,transparent);color:#93c5fd}',
      '.ptmod-rt-method-badge[data-method="rt-audio"]{border-color:color-mix(in srgb,var(--success,#16a34a) 42%,var(--border));background:color-mix(in srgb,var(--success,#10b981) 12%,transparent);color:var(--success,#15803d)}',
      '.dark .ptmod-rt-method-badge[data-method="rt-audio"]{border-color:color-mix(in srgb,var(--success,#34d399) 45%,var(--border));background:color-mix(in srgb,var(--success,#10b981) 16%,transparent);color:#6ee7b7}',
      '.ptmod-rt-method-badge[data-method="rt-novoice"]{border-color:color-mix(in srgb,var(--warning,#d97706) 45%,var(--border));background:color-mix(in srgb,var(--warning,#f59e0b) 12%,transparent);color:var(--warning,#b45309)}',
      '.dark .ptmod-rt-method-badge[data-method="rt-novoice"]{border-color:color-mix(in srgb,var(--warning,#f59e0b) 50%,var(--border));background:color-mix(in srgb,var(--warning,#f59e0b) 16%,transparent);color:#fcd34d}',
      '.ptmod-rt-mode-tabs{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:3px;border-radius:9px;border:1px solid var(--border);background:color-mix(in srgb,var(--secondary) 45%,transparent);margin-bottom:2px}',
      '.ptmod-rt-mode-tab{height:30px;padding:0 10px;border:0;border-radius:6px;background:transparent;color:var(--muted-foreground);font:inherit;font-size:12px;font-weight:var(--agy-fw-medium,500);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;transition:background-color 120ms ease,color 120ms ease}',
      '.ptmod-rt-mode-tab:hover:not(:disabled){color:var(--foreground)}',
      '.ptmod-rt-mode-tab[aria-selected="true"]{background:var(--card);color:var(--foreground);box-shadow:0 1px 2px rgba(0,0,0,.08)}',
      '.ptmod-rt-mode-tab:disabled{opacity:.55;cursor:not-allowed}',
      '.ptmod-rt-panel{display:flex;flex-direction:column;gap:12px}',
      '.ptmod-rt-field{display:flex;flex-direction:column;gap:6px}',
      '.ptmod-rt-label{font-size:12px;font-weight:var(--agy-fw-medium,500);color:var(--foreground)}',
      '.ptmod-rt-input,.ptmod-rt-textarea{width:100%;padding:8px 10px;border-radius:8px;border:1px solid var(--border);background:var(--background);color:var(--foreground);font-size:12.5px;line-height:1.45;box-sizing:border-box;outline:none}',
      '.ptmod-rt-textarea{min-height:76px;font-family:var(--font-mono,ui-monospace,monospace);font-size:12px;resize:vertical}',
      '.ptmod-rt-input:focus,.ptmod-rt-textarea:focus{border-color:var(--primary)}',
      '.ptmod-rt-ok-box{padding:9px 12px;border-radius:8px;border:1px solid color-mix(in srgb,var(--success,#10b981) 40%,var(--border));background:color-mix(in srgb,var(--success,#10b981) 10%,transparent);color:var(--foreground);font-size:12px;line-height:1.5}',
      '.ptmod-rt-warn-box{padding:9px 12px;border-radius:8px;border:1px solid color-mix(in srgb,var(--warning,#f59e0b) 45%,var(--border));background:color-mix(in srgb,var(--warning,#f59e0b) 12%,transparent);color:var(--foreground);font-size:12px;line-height:1.5}',
      '.ptmod-rt-err-box{padding:9px 12px;border-radius:8px;border:1px solid color-mix(in srgb,var(--destructive,#ef4444) 45%,var(--border));background:color-mix(in srgb,var(--destructive,#ef4444) 12%,transparent);color:var(--destructive,#ef4444);font-size:12px;line-height:1.5}',
      '.ptmod-rt-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-top:4px}',
      '.ptmod-rt-btn{height:32px;padding:0 12px;border-radius:7px;font:inherit;font-size:12.5px;font-weight:var(--agy-fw-medium,500);cursor:pointer;border:1px solid var(--border);background:var(--secondary);color:var(--foreground);display:inline-flex;align-items:center;justify-content:center;gap:6px}',
      '.ptmod-rt-btn[data-primary="true"]{background:var(--primary);color:var(--primary-foreground,#fff);border-color:transparent}',
      '.ptmod-rt-btn:disabled{opacity:.55;cursor:not-allowed}',
      '.ptmod-rt-guard-btn{position:relative}',
      '.ptmod-rt-guard-btn[data-conflict="true"]{border-color:color-mix(in srgb,var(--warning,#f59e0b) 65%,var(--border)) !important;color:var(--warning,#d97706) !important;background:color-mix(in srgb,var(--warning,#f59e0b) 14%,transparent) !important}',
      '.ptmod-rt-guard-btn[data-busy="true"] svg{animation:ptmod-rt-spin .9s linear infinite}',
      '@keyframes ptmod-rt-spin{to{transform:rotate(360deg)}}',
      '.ptmod-rt-guard-box{margin:4px 6px;padding:7px 9px;border-radius:8px;font-size:11.5px;line-height:1.45;display:flex;flex-direction:column;gap:5px;border:1px solid color-mix(in srgb,var(--warning,#f59e0b) 48%,var(--border));background:color-mix(in srgb,var(--warning,#f59e0b) 11%,transparent);color:var(--foreground)}',
      '.ptmod-rt-guard-box[data-wide="true"]{margin:0;padding:9px 12px;font-size:12px}',
      '.ptmod-rt-guard-box[data-healthy="true"]{border-color:color-mix(in srgb,var(--success,#10b981) 42%,var(--border));background:color-mix(in srgb,var(--success,#10b981) 10%,transparent)}',
      '.ptmod-rt-guard-box[data-checking="true"]{border-color:var(--border);background:color-mix(in srgb,var(--secondary) 52%,transparent);color:var(--muted-foreground)}',
      '.ptmod-rt-guard-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-weight:var(--agy-fw-medium,500)}',
      '.ptmod-rt-guard-list{margin:0;padding-left:15px;display:flex;flex-direction:column;gap:3px}',
      '.ptmod-rt-guard-hint{font-size:11px;line-height:1.4;color:var(--muted-foreground)}',
      '.ptmod-rt-guard-mini-btn{height:22px;padding:0 7px;border-radius:5px;border:1px solid var(--border);background:var(--card);color:var(--foreground);font:inherit;font-size:11px;cursor:pointer;flex-shrink:0}',
      '.ptmod-rt-guard-mini-btn:hover:not(:disabled){border-color:var(--primary)}'
    ].join('\n');
    onCleanup(() => {
      try { style?.remove?.(); } catch {}
    });
  }

  // 5. 纯本地 JSON / 数组 / 自由文本凭据邮箱、备注、标签与语音权限即时解析
  function decodeUtf8Base64(b64) {
    try {
      const raw = String(b64 || '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
      if (!raw || raw.length % 4 === 1 || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw) || typeof atob !== 'function') return '';
      const unpadded = raw.replace(/=+$/, '');
      if (unpadded.length % 4 === 1) return '';
      const padded = unpadded + '='.repeat((4 - (unpadded.length % 4)) % 4);
      const bin = atob(padded);
      if (typeof TextDecoder === 'function') {
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
        return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      }
      return bin;
    } catch {
      return '';
    }
  }

  function decodeLocalJwtEmail(jwt) {
    if (typeof jwt !== 'string' || !jwt.includes('.')) return '';
    const parts = jwt.trim().split('.');
    if (parts.length < 2) return '';
    try {
      const payload = JSON.parse(decodeUtf8Base64(parts[1]));
      return normalizeEmail(payload?.email);
    } catch {
      return '';
    }
  }

  function extractLocalRtHints(rawText, _depth = 0) {
    const empty = { count: 0, email: '', emails: [], alias: '', tags: [], tierLabel: '', missingAiCodeScope: null };
    if (_depth > 3) return empty;
    let candidate = String(rawText || '').trim();
    if (!candidate) return empty;

    const fenceMatch = candidate.match(/^```(?:json|jsonc|jsonl|txt|text)?\s*([\s\S]*?)\s*```$/i);
    if (fenceMatch?.[1]) candidate = fenceMatch[1].trim();
    if (!candidate.startsWith('{') && !candidate.startsWith('[') && (
      (candidate.startsWith('"') && candidate.endsWith('"')) ||
      (candidate.startsWith("'") && candidate.endsWith("'"))
    )) {
      candidate = candidate.slice(1, -1).trim();
    }
    if (!candidate) return empty;

    if (/^go-keyring-base64:/i.test(candidate)) {
      const decoded = decodeUtf8Base64(candidate.slice('go-keyring-base64:'.length));
      return decoded ? extractLocalRtHints(decoded, _depth + 1) : empty;
    }

    const parseJsonLenient = src => {
      try {
        return { ok: true, value: JSON.parse(src) };
      } catch {
        if (src.startsWith('{') || src.startsWith('[')) {
          try { return { ok: true, value: JSON.parse(src.replace(/,\s*([}\]])/g, '$1')) }; } catch {}
        }
        return { ok: false, value: null };
      }
    };

    const isValidRt = val => {
      const s = typeof val === 'string' ? val.trim() : '';
      return Boolean(s && s.length >= 10 && s.length <= 4096 && !/[@\s\x00-\x1f\x7f]/.test(s));
    };

    const parseOneObj = obj => {
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
      let nested = null;
      if (typeof obj.envelope === 'string' && obj.envelope.trim()) {
        const sub = extractLocalRtHints(obj.envelope, _depth + 1);
        if (sub.count > 0) nested = sub;
      } else if (obj.envelope && typeof obj.envelope === 'object' && !Array.isArray(obj.envelope)) {
        nested = parseOneObj(obj.envelope);
      }
      let innerWsl = null;
      if (typeof obj.token === 'string' && obj.token.trim()) {
        const dec = decodeUtf8Base64(obj.token);
        if (dec && (dec.trim().startsWith('{') || dec.trim().startsWith('['))) {
          const sub = extractLocalRtHints(dec, _depth + 1);
          if (sub.count > 0) innerWsl = sub;
        }
      }
      const tokenObj = obj.token && typeof obj.token === 'object' && !Array.isArray(obj.token) ? obj.token : null;
      const credsObj = obj.credentials && typeof obj.credentials === 'object' && !Array.isArray(obj.credentials) ? obj.credentials : null;
      const credsTokenObj = credsObj?.token && typeof credsObj.token === 'object' && !Array.isArray(credsObj.token) ? credsObj.token : null;
      const acctObj = obj.account && typeof obj.account === 'object' && !Array.isArray(obj.account) ? obj.account : null;

      const rtCandidates = [
        tokenObj?.refresh_token, tokenObj?.refreshToken,
        obj.refresh_token, obj.refreshToken, obj.rt, obj.refresh,
        credsTokenObj?.refresh_token, credsTokenObj?.refreshToken,
        credsObj?.refresh_token, credsObj?.refreshToken
      ];
      const hasRt = rtCandidates.some(isValidRt) || Boolean(innerWsl?.count) || Boolean(nested?.count);
      if (!hasRt) return null;

      const emailCandidates = [
        obj.id_token_email, obj.email, obj.user_email, obj.mail,
        acctObj?.email, credsObj?.id_token_email, credsObj?.email,
        tokenObj?.id_token_email, tokenObj?.email,
        innerWsl?.email, nested?.email
      ];
      let email = '';
      for (const c of emailCandidates) {
        const clean = normalizeEmail(c);
        if (clean) { email = clean; break; }
      }
      if (!email) {
        email = decodeLocalJwtEmail(obj.id_token)
          || decodeLocalJwtEmail(tokenObj?.id_token)
          || decodeLocalJwtEmail(credsObj?.id_token)
          || decodeLocalJwtEmail(credsTokenObj?.id_token)
          || '';
      }

      const aliasCandidates = [
        acctObj?.alias, obj.alias, acctObj?.note, obj.note, obj.remark, obj.comment,
        innerWsl?.alias, nested?.alias
      ];
      let alias = '';
      for (const c of aliasCandidates) {
        if (typeof c === 'string' && c.trim()) { alias = c.trim().slice(0, 40); break; }
      }

      const rawTags = obj.tags ?? acctObj?.tags ?? obj.tag;
      const tags = (Array.isArray(rawTags) ? rawTags : (typeof rawTags === 'string' ? rawTags.split(/[,，]+/) : []))
        .map(t => String(t ?? '').trim().slice(0, 32))
        .filter(Boolean)
        .slice(0, 8);

      const rawTier = obj.tier ?? acctObj?.tier ?? obj.plan ?? acctObj?.plan;
      let tierLabel = '';
      if (rawTier && typeof rawTier === 'object' && !Array.isArray(rawTier) && (rawTier.id || rawTier.name)) {
        const rawT = `${rawTier.id || ''} ${rawTier.name || ''}`;
        if (/ultra/i.test(rawT)) {
          tierLabel = rawTier.multiplier === 20 ? 'Ultra 20x' : (rawTier.multiplier === 5 ? 'Ultra 5x' : 'Ultra');
        } else if (/pro/i.test(rawT)) tierLabel = 'Pro';
        else if (/plus/i.test(rawT)) tierLabel = 'Plus';
        else if (/free/i.test(rawT)) tierLabel = 'Free';
      } else {
        const tierTokens = [
          ...(typeof rawTier === 'string' ? [rawTier] : []),
          ...tags
        ].map(s => String(s || '').trim().toLowerCase()).filter(Boolean);
        const hasTok = re => tierTokens.some(t => re.test(t));
        const hasUltra = hasTok(/^(?:google[\s_-]*ai[\s_-]*)?ultra(?:[\s_-]*(?:5x|20x|tier|plan))?$|^g1-ultra-tier$/i);
        if (hasTok(/^(?:google[\s_-]*ai[\s_-]*)?ultra[\s_-]*20x$/i) || (hasUltra && hasTok(/^20x$/i))) tierLabel = 'Ultra 20x';
        else if (hasTok(/^(?:google[\s_-]*ai[\s_-]*)?ultra[\s_-]*5x$/i) || (hasUltra && hasTok(/^5x$/i))) tierLabel = 'Ultra 5x';
        else if (hasUltra) tierLabel = 'Ultra';
        else if (hasTok(/^(?:(?:google[\s_-]*)?ai[\s_-]*)?pro(?:[\s_-]*(?:tier|plan))?$|^g1-pro-tier$/i)) tierLabel = 'Pro';
        else if (hasTok(/^(?:(?:google[\s_-]*)?ai[\s_-]*)?plus(?:[\s_-]*(?:tier|plan))?$|^g1-plus-tier$/i)) tierLabel = 'Plus';
        else if (hasTok(/^(?:(?:google[\s_-]*)?ai[\s_-]*)?free(?:[\s_-]*(?:tier|plan))?$|^free-tier$/i)) tierLabel = 'Free';
      }

      const parseScopeArr = v => Array.isArray(v)
        ? v.map(s => String(s || '').trim()).filter(Boolean)
        : (typeof v === 'string' && v.trim() ? v.trim().split(/[\s,]+/).filter(Boolean) : null);
      const scopes = parseScopeArr(obj.grantedScopes) || parseScopeArr(obj.granted_scopes) || parseScopeArr(obj.scopes)
        || parseScopeArr(obj.scope) || parseScopeArr(tokenObj?.grantedScopes) || parseScopeArr(tokenObj?.scopes) || parseScopeArr(tokenObj?.scope)
        || parseScopeArr(credsObj?.grantedScopes) || parseScopeArr(credsObj?.scopes) || parseScopeArr(credsObj?.scope) || null;
      const missingAiCodeScope = scopes && scopes.length
        ? !scopes.some(s => s === 'https://www.googleapis.com/auth/aicode' || /(?:^|\/)aicode$/i.test(s))
        : (innerWsl?.missingAiCodeScope ?? nested?.missingAiCodeScope ?? null);

      return { email, alias, tags, tierLabel, missingAiCodeScope };
    };

    const summarizeItems = items => {
      if (!items.length) return empty;
      const first = items[0];
      return {
        count: items.length,
        email: first.email || '',
        emails: [...new Set(items.map(x => x.email).filter(Boolean))],
        alias: first.alias || '',
        tags: first.tags || [],
        tierLabel: first.tierLabel || '',
        missingAiCodeScope: first.missingAiCodeScope ?? null
      };
    };

    if (candidate.startsWith('[')) {
      const res = parseJsonLenient(candidate);
      if (!res.ok || !Array.isArray(res.value)) return empty;
      const items = [];
      for (const entry of res.value) {
        if (typeof entry === 'string') {
          const sub = extractLocalRtHints(entry, _depth + 1);
          if (sub.count > 0) {
            if (sub.emails.length > 1) {
              for (const em of sub.emails) {
                items.push({ email: em, alias: sub.alias, tags: sub.tags, tierLabel: sub.tierLabel, missingAiCodeScope: sub.missingAiCodeScope });
              }
            } else {
              for (let k = 0; k < sub.count; k += 1) {
                items.push({ email: k === 0 ? sub.email : '', alias: sub.alias, tags: sub.tags, tierLabel: sub.tierLabel, missingAiCodeScope: sub.missingAiCodeScope });
              }
            }
          }
        } else {
          const one = parseOneObj(entry);
          if (one) items.push(one);
        }
      }
      return summarizeItems(items);
    }

    if (candidate.startsWith('{')) {
      const res = parseJsonLenient(candidate);
      if (res.ok && res.value && typeof res.value === 'object' && !Array.isArray(res.value)) {
        const one = parseOneObj(res.value);
        if (one) return summarizeItems([one]);
        const listField = [res.value.accounts, res.value.items, res.value.list, res.value.data, res.value.credentials]
          .find(v => Array.isArray(v) && v.length > 0);
        if (listField) {
          return extractLocalRtHints(JSON.stringify(listField), _depth + 1);
        }
        return empty;
      }
      const multiRes = parseJsonLenient(`[${candidate.replace(/}\s*\r?\n\s*{/g, '},{')}]`);
      if (multiRes.ok && Array.isArray(multiRes.value)) {
        return extractLocalRtHints(JSON.stringify(multiRes.value), _depth + 1);
      }
      return empty;
    }

    if (isValidRt(candidate)) {
      return { count: 1, email: '', emails: [], alias: '', tags: [], tierLabel: '', missingAiCodeScope: null };
    }

    const extractAfterEmailStrip = src => {
      const preSplit = src.replace(/-{2,}|[|,;\t]+/g, ' ');
      const emails = [...new Set([...preSplit.matchAll(/([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g)].map(m => normalizeEmail(m[1])).filter(Boolean))];
      const stripped = preSplit
        .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, ' ')
        .replace(/:/g, ' ');
      const rts = [...stripped.matchAll(/(1\/\/[A-Za-z0-9_-]{20,4000})/g)]
        .map(m => m[1].replace(/-+$/, ''))
        .filter(isValidRt);
      return { emails, rts };
    };

    const lines = candidate.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length > 1) {
      const lineItems = [];
      let allOk = true;
      for (const line of lines) {
        const { emails, rts } = extractAfterEmailStrip(line);
        if (rts.length === 1 && emails.length === 1) {
          lineItems.push({ email: emails[0], alias: '', tags: [], tierLabel: '', missingAiCodeScope: null });
        } else {
          allOk = false;
          break;
        }
      }
      if (allOk && lineItems.length > 0) return summarizeItems(lineItems);
    }

    const { emails, rts } = extractAfterEmailStrip(candidate);
    if (rts.length === 1 && emails.length <= 1) {
      return { count: 1, email: emails[0] || '', emails, alias: '', tags: [], tierLabel: '', missingAiCodeScope: null };
    }

    return empty;
  }

  // 6. 账号列表与侧栏切号浮窗：挂载 OAuth / RT 三态语音权限徽章
  function resolveBadgeSpec(acct) {
    if (!acct) return null;
    const email = normalizeEmail(acct.email);
    const rtEntry = email ? modState.accounts?.[email] : null;
    const isRt = rtEntry?.loginMethod === 'rt' || acct.loginMethod === 'rt';
    if (!isRt && !acct.hasCredential) return null;

    if (isRt) {
      const missingVoice = typeof rtEntry?.missingAiCodeScope === 'boolean'
        ? rtEntry.missingAiCodeScope
        : (typeof acct.missingAiCodeScope === 'boolean' ? acct.missingAiCodeScope : null);
      if (missingVoice === false) {
        return {
          method: 'rt-audio',
          label: 'RT',
          tip: uiText('通过 Refresh Token 登录（已具备完整权限，含原生语音输入）', 'Signed in via Refresh Token (full permissions including voice dictation)')
        };
      }
      if (missingVoice === true) {
        return {
          method: 'rt-novoice',
          label: uiText('RT 无语音', 'RT no-voice'),
          tip: uiText('通过 Refresh Token 登录（未包含语音权限 aicode，如需原生语音输入可通过浏览器重新登录）', 'Signed in via Refresh Token (missing voice scope aicode; sign in via browser if voice dictation is needed)')
        };
      }
      return {
        method: 'rt',
        label: 'RT',
        tip: uiText('通过 Refresh Token 导入（切换到该账号后将自动本地识别语音权限）', 'Imported via Refresh Token (voice permission is detected locally after switching)')
      };
    }

    return {
      method: 'oauth',
      label: 'OAuth',
      tip: uiText('通过 Google OAuth 登录', 'Signed in via Google OAuth')
    };
  }

  function syncAccountMethodBadges() {
    const accounts = globalThis.__agyPowertools?.accounts?.accounts;
    if (!Array.isArray(accounts) || !accounts.length) return;
    const byId = new Map();
    const byEmail = new Map();
    for (const acct of accounts) {
      if (typeof acct?.id === 'string' && acct.id) byId.set(acct.id, acct);
      const em = normalizeEmail(acct?.email);
      if (em) byEmail.set(em, acct);
    }

    const planBadges = document.querySelectorAll('.pt-acct-plan-mini');
    for (const planEl of planBadges) {
      // 跳过侧栏底部常驻按钮本身（仅在浮窗列表、账号表格和账号卡片内展示登录方式徽章）
      if (planEl.closest('[data-testid="agy-account-switcher-trigger"]')) continue;
      // 若宿主仍有原生同款徽章则跳过避免重复
      const parent = planEl.parentElement;
      if (!parent || parent.querySelector('[data-testid="agy-account-login-method"]:not([data-ptmod-rt-badge="1"])')) continue;

      const row = planEl.closest('[data-testid^="agy-account-card-"], [data-testid^="agy-account-row-"], tr, .pt-acct-pop-item') || parent.parentElement?.parentElement;
      if (!row) continue;

      let matchedAcct = null;
      const tid = row.getAttribute?.('data-testid') || '';
      const idMatch = tid.match(/^agy-account-(?:row|card)-(.+)$/);
      if (idMatch?.[1] && byId.has(idMatch[1])) {
        matchedAcct = byId.get(idMatch[1]);
      } else {
        const rowEmails = String(row.textContent || '').toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g) || [];
        for (const em of rowEmails) {
          if (byEmail.has(em)) {
            matchedAcct = byEmail.get(em);
            break;
          }
        }
      }
      const spec = resolveBadgeSpec(matchedAcct);
      let badge = parent.querySelector('[data-ptmod-rt-badge="1"]');
      if (!spec) {
        if (badge) badge.remove();
        continue;
      }
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'ptmod-rt-method-badge';
        badge.setAttribute('data-ptmod-rt-badge', '1');
        badge.setAttribute('data-testid', 'agy-account-login-method');
        planEl.insertAdjacentElement('afterend', badge);
      }
      if (badge.getAttribute('data-method') !== spec.method) badge.setAttribute('data-method', spec.method);
      if (badge.getAttribute('data-pt-tip') !== spec.tip) badge.setAttribute('data-pt-tip', spec.tip);
      if (badge.getAttribute('title') !== spec.tip) badge.setAttribute('title', spec.tip);
      if (badge.textContent !== spec.label) badge.textContent = spec.label;
    }
  }

  onCleanup(() => {
    for (const el of document.querySelectorAll('[data-ptmod-rt-badge="1"]')) {
      try { el.remove(); } catch {}
    }
  });

  // 7. 添加账号弹窗（[data-testid="agy-add-account-dialog"]）无侵入挂载 RT 导入面板
  function mountAddAccountRtTabs() {
    const dialog = document.querySelector('[data-testid="agy-add-account-dialog"]');
    if (!dialog) return;
    if (globalThis.__agyPowertools?.accounts?.isRemoteSsh) return;
    // 若存在内建页签则跳过，避免重复渲染
    if (dialog.querySelector('[data-testid="agy-add-account-mode-tabs"]:not([data-ptmod-rt-tabs="1"])')) return;
    if (dialog.querySelector('[data-ptmod-rt-tabs="1"]')) return;

    // OAuth and native import replace each other's form without replacing the dialog.
    const form = dialog.querySelector('[data-testid="agy-add-account-submit"]')?.closest('form');
    if (!form || !dialog.contains(form) || form.querySelector('[data-testid="agy-account-import-input"]')) return;

    const tabsWrap = document.createElement('div');
    tabsWrap.className = 'ptmod-rt-mode-tabs';
    tabsWrap.setAttribute('role', 'tablist');
    tabsWrap.setAttribute('data-ptmod-rt-tabs', '1');
    tabsWrap.setAttribute('data-testid', 'agy-add-account-mode-tabs');

    const oauthTab = document.createElement('button');
    oauthTab.type = 'button';
    oauthTab.role = 'tab';
    oauthTab.className = 'ptmod-rt-mode-tab';
    oauthTab.setAttribute('aria-selected', 'true');
    oauthTab.setAttribute('data-testid', 'agy-add-account-tab-oauth');
    oauthTab.textContent = uiText('Google 浏览器登录', 'Google browser sign-in');

    const rtTab = document.createElement('button');
    rtTab.type = 'button';
    rtTab.role = 'tab';
    rtTab.className = 'ptmod-rt-mode-tab';
    rtTab.setAttribute('aria-selected', 'false');
    rtTab.setAttribute('data-testid', 'agy-add-account-tab-rt');
    rtTab.textContent = uiText('RT 凭据导入', 'Import RT credentials');

    tabsWrap.append(oauthTab, rtTab);

    const rtPanel = document.createElement('div');
    rtPanel.className = 'ptmod-rt-panel';
    rtPanel.setAttribute('data-ptmod-rt-panel', '1');
    rtPanel.setAttribute('data-testid', 'agy-add-account-rt-panel');
    rtPanel.style.display = 'none';

    const scopeNotice = document.createElement('div');
    scopeNotice.style.display = 'none';

    const rtGuardWrap = document.createElement('div');
    rtGuardWrap.style.display = 'none';

    const errorBox = document.createElement('div');
    errorBox.className = 'ptmod-rt-err-box';
    errorBox.style.display = 'none';

    const credField = document.createElement('label');
    credField.className = 'ptmod-rt-field';
    const credLabel = document.createElement('span');
    credLabel.className = 'ptmod-rt-label';
    credLabel.textContent = uiText('Refresh Token 或凭据 JSON', 'Refresh Token or credential JSON');
    const credTextarea = document.createElement('textarea');
    credTextarea.className = 'ptmod-rt-textarea';
    credTextarea.rows = 3;
    credTextarea.spellcheck = false;
    credTextarea.autocomplete = 'off';
    credTextarea.setAttribute('data-testid', 'agy-add-account-rt-input');
    credTextarea.placeholder = uiText(
      '粘贴 1//... 裸 Refresh Token、凭据 JSON 对象或 [...] 凭据数组',
      'Paste a raw 1//... Refresh Token, credential JSON object, or [...] JSON array'
    );
    credField.append(credLabel, credTextarea);

    const emailField = document.createElement('label');
    emailField.className = 'ptmod-rt-field';
    const emailLabel = document.createElement('span');
    emailLabel.className = 'ptmod-rt-label';
    emailLabel.textContent = uiText('账号邮箱（粘贴裸 RT 时必填，JSON 自动提取）', 'Account email (required for raw RT, auto-extracted from JSON)');
    const emailInput = document.createElement('input');
    emailInput.type = 'text';
    emailInput.inputMode = 'email';
    emailInput.className = 'ptmod-rt-input';
    emailInput.autocomplete = 'off';
    emailInput.setAttribute('data-testid', 'agy-add-account-rt-email');
    emailInput.placeholder = 'example@gmail.com';
    emailField.append(emailLabel, emailInput);

    const aliasField = document.createElement('label');
    aliasField.className = 'ptmod-rt-field';
    const aliasLabel = document.createElement('span');
    aliasLabel.className = 'ptmod-rt-label';
    aliasLabel.textContent = uiText('账号备注（可选）', 'Account alias (optional)');
    const aliasInput = document.createElement('input');
    aliasInput.type = 'text';
    aliasInput.className = 'ptmod-rt-input';
    aliasInput.maxLength = 40;
    aliasInput.setAttribute('data-testid', 'agy-add-account-rt-alias');
    aliasInput.placeholder = uiText('例如：主力号 / 备用号', 'e.g. Work / Personal');
    aliasField.append(aliasLabel, aliasInput);

    const actions = document.createElement('div');
    actions.className = 'ptmod-rt-actions';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'ptmod-rt-btn';
    cancelBtn.textContent = uiText('取消', 'Cancel');

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'ptmod-rt-btn';
    saveBtn.setAttribute('data-testid', 'agy-add-account-rt-save');
    saveBtn.textContent = uiText('仅保存账号', 'Save only');

    const switchBtn = document.createElement('button');
    switchBtn.type = 'button';
    switchBtn.className = 'ptmod-rt-btn';
    switchBtn.setAttribute('data-primary', 'true');
    switchBtn.setAttribute('data-testid', 'agy-add-account-rt-switch');
    switchBtn.textContent = uiText('导入并立即切换', 'Import & switch now');

    actions.append(cancelBtn, saveBtn, switchBtn);
    rtPanel.append(scopeNotice, credField, emailField, aliasField, rtGuardWrap, errorBox, actions);

    let mode = 'oauth';
    let submitting = false;
    let lastAutoEmail = '';
    let lastAutoAlias = '';
    let emailManuallyEdited = false;
    let aliasManuallyEdited = false;
    const defaultSaveText = () => uiText('仅保存账号', 'Save only');
    const defaultSwitchText = () => uiText('导入并立即切换', 'Import & switch now');

    const setOAuthChildrenVisible = visible => {
      for (const child of Array.from(form.children)) {
        if (child === tabsWrap || child === rtPanel) continue;
        if (child instanceof HTMLElement) {
          if (!visible) {
            if (!child.hasAttribute('data-ptmod-prev-display')) {
              child.setAttribute('data-ptmod-prev-display', child.style.display || '');
            }
            child.style.display = 'none';
          } else {
            const prev = child.getAttribute('data-ptmod-prev-display') || '';
            child.style.display = prev;
            child.removeAttribute('data-ptmod-prev-display');
          }
        }
      }
    };

    const syncModeUi = nextMode => {
      mode = nextMode;
      oauthTab.setAttribute('aria-selected', String(mode === 'oauth'));
      rtTab.setAttribute('aria-selected', String(mode === 'rt'));
      setOAuthChildrenVisible(mode === 'oauth');
      rtPanel.style.display = mode === 'rt' ? 'flex' : 'none';
    };

    const updateHints = () => {
      const rawVal = credTextarea.value;
      const hints = extractLocalRtHints(rawVal);

      if (hints.count > 1) {
        const preview = hints.emails.length > 0
          ? (hints.emails.length <= 2
            ? hints.emails.join(', ')
            : `${hints.emails.slice(0, 2).join(', ')} 等 ${hints.count} 个账号`)
          : uiText(`共 ${hints.count} 个账号凭据`, `${hints.count} account credentials`);
        emailInput.readOnly = true;
        emailInput.value = preview;
        lastAutoEmail = preview;
        if (!aliasManuallyEdited && aliasInput.value.trim() === lastAutoAlias) {
          aliasInput.value = '';
          lastAutoAlias = '';
        }
        saveBtn.textContent = uiText(`批量保存 (${hints.count})`, `Save all (${hints.count})`);
        switchBtn.textContent = uiText(`导入全部并切至首号`, `Import all & switch to 1st`);
      } else {
        if (emailInput.readOnly) {
          emailInput.readOnly = false;
          if (emailInput.value === lastAutoEmail) {
            emailInput.value = '';
            lastAutoEmail = '';
          }
        }
        saveBtn.textContent = defaultSaveText();
        switchBtn.textContent = defaultSwitchText();

        if (hints.email) {
          if (!emailManuallyEdited || !emailInput.value.trim() || emailInput.value.trim() === lastAutoEmail) {
            emailInput.value = hints.email;
            lastAutoEmail = hints.email;
            emailManuallyEdited = false;
          }
        } else if (!emailManuallyEdited && emailInput.value.trim() === lastAutoEmail) {
          emailInput.value = '';
          lastAutoEmail = '';
        }

        if (hints.alias) {
          if (!aliasManuallyEdited || !aliasInput.value.trim() || aliasInput.value.trim() === lastAutoAlias) {
            aliasInput.value = hints.alias;
            lastAutoAlias = hints.alias;
            aliasManuallyEdited = false;
          }
        } else if (!aliasManuallyEdited && aliasInput.value.trim() === lastAutoAlias) {
          aliasInput.value = '';
          lastAutoAlias = '';
        }
      }

      if (hints.count > 1) {
        scopeNotice.className = 'ptmod-rt-ok-box';
        scopeNotice.style.display = 'block';
        scopeNotice.textContent = uiText(
          `已自动识别 ${hints.count} 个账号凭据数组，可一键批量保存或导入后切至首个账号。`,
          `Auto-detected ${hints.count} account credentials in JSON array; ready for batch import.`
        );
      } else if (hints.missingAiCodeScope === true) {
        scopeNotice.className = 'ptmod-rt-warn-box';
        scopeNotice.style.display = 'block';
        const prefix = hints.email
          ? uiText(`已识别账号 ${hints.email} · `, `Detected ${hints.email} · `)
          : '';
        scopeNotice.textContent = prefix + uiText(
          '检测到该凭据未包含语音专属权限（aicode），对话与配额正常，原生语音输入不可用。',
          'Note: This token lacks the voice dictation scope (aicode); chat and quota work normally.'
        );
      } else if (hints.missingAiCodeScope === false) {
        scopeNotice.className = 'ptmod-rt-ok-box';
        scopeNotice.style.display = 'block';
        const prefix = hints.email
          ? uiText(`已自动识别 ${hints.email} · `, `Auto-detected ${hints.email} · `)
          : '';
        scopeNotice.textContent = prefix + uiText(
          '已本地确认该凭据包含原生语音权限（aicode），切换后与常规授权完全一致。',
          'Verified locally: this credential includes native voice dictation scope (aicode).'
        );
      } else if (hints.count === 1 && (hints.email || hints.tags.length > 0 || hints.tierLabel)) {
        scopeNotice.className = 'ptmod-rt-ok-box';
        scopeNotice.style.display = 'block';
        const parts = [];
        if (hints.email) parts.push(uiText(`已自动识别邮箱：${hints.email}`, `Email: ${hints.email}`));
        if (hints.tags.length > 0) parts.push(uiText(`标签：${hints.tags.join(', ')}`, `Tags: ${hints.tags.join(', ')}`));
        if (hints.tierLabel) parts.push(uiText(`预设等级：${hints.tierLabel}`, `Preset tier: ${hints.tierLabel}`));
        scopeNotice.textContent = parts.join(' · ');
      } else {
        scopeNotice.style.display = 'none';
        scopeNotice.textContent = '';
      }
    };

    const closeNativeModal = () => {
      const closeTrigger = dialog.querySelector('button[aria-label="关闭"], button[aria-label="Close"], .pt-modal-head button');
      if (closeTrigger instanceof HTMLElement) {
        closeTrigger.click();
        return;
      }
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    };

    const renderRtSwitchConflictBox = conflicts => {
      rtGuardWrap.replaceChildren();
      if (!Array.isArray(conflicts) || conflicts.length === 0) {
        rtGuardWrap.style.display = 'none';
        return;
      }
      const box = document.createElement('div');
      box.className = 'ptmod-rt-guard-box';
      box.setAttribute('data-wide', 'true');
      box.setAttribute('data-testid', 'agy-rt-import-switch-guard-box');

      const head = document.createElement('div');
      head.className = 'ptmod-rt-guard-head';
      const titleSpan = document.createElement('span');
      titleSpan.textContent = uiText(
        `⚠️ 检测到 ${conflicts.length} 项切号占用冲突，已暂停切换`,
        `⚠️ Detected ${conflicts.length} switch conflict(s); switch paused`
      );
      const btnGroup = document.createElement('div');
      btnGroup.style.cssText = 'display:inline-flex;align-items:center;gap:4px;flex-shrink:0;';

      const recheckBtn = document.createElement('button');
      recheckBtn.type = 'button';
      recheckBtn.className = 'ptmod-rt-guard-mini-btn';
      recheckBtn.textContent = uiText('重新检测', 'Re-check');
      recheckBtn.addEventListener('click', () => {
        if (submitting) return;
        recheckBtn.disabled = true;
        recheckBtn.textContent = uiText('检测中...', 'Checking...');
        void runSwitchGuardCheck({ force: true, manual: false }).then(rep => {
          const nextConflicts = Array.isArray(rep?.conflicts) ? rep.conflicts : [];
          if (nextConflicts.length === 0) {
            rtGuardWrap.replaceChildren();
            const okBox = document.createElement('div');
            okBox.className = 'ptmod-rt-guard-box';
            okBox.setAttribute('data-wide', 'true');
            okBox.setAttribute('data-healthy', 'true');
            okBox.textContent = uiText(
              '✓ 占用冲突已解除，再次点击「导入并立即切换」即可继续。',
              '✓ Conflicts resolved — click Import & switch now to continue.'
            );
            rtGuardWrap.appendChild(okBox);
            rtGuardWrap.style.display = 'block';
          } else {
            renderRtSwitchConflictBox(nextConflicts);
          }
        });
      });

      const forceBtn = document.createElement('button');
      forceBtn.type = 'button';
      forceBtn.className = 'ptmod-rt-guard-mini-btn';
      forceBtn.textContent = uiText('强制切换', 'Switch anyway');
      forceBtn.title = uiText('忽略占用冲突并继续导入切号', 'Ignore conflicts and import & switch anyway');
      forceBtn.addEventListener('click', () => {
        void runImport(true, { forceSwitch: true });
      });

      btnGroup.append(recheckBtn, forceBtn);
      head.append(titleSpan, btnGroup);
      box.appendChild(head);

      const ul = document.createElement('ul');
      ul.className = 'ptmod-rt-guard-list';
      for (const c of conflicts) {
        const line = uiText(c.summaryZh || '', c.summaryEn || '');
        if (!line) continue;
        const li = document.createElement('li');
        li.textContent = line;
        ul.appendChild(li);
      }
      box.appendChild(ul);

      const hint = document.createElement('div');
      hint.className = 'ptmod-rt-guard-hint';
      hint.textContent = uiText(
        '可先退出冲突进程后再次点击「导入并立即切换」，或先点击「仅保存账号」。',
        'Exit the conflicting process(es) and click Import & switch again, or click Save only.'
      );
      box.appendChild(hint);

      rtGuardWrap.appendChild(box);
      rtGuardWrap.style.display = 'block';
    };

    const runImport = async (switchNow, { forceSwitch = false } = {}) => {
      if (submitting) return;
      const rawInput = credTextarea.value.trim();
      if (!rawInput) {
        errorBox.textContent = uiText('请先粘贴 Refresh Token 或凭据 JSON', 'Please paste a Refresh Token or credential JSON first');
        errorBox.style.display = 'block';
        return;
      }
      errorBox.style.display = 'none';
      submitting = true;
      oauthTab.disabled = true;
      rtTab.disabled = true;
      credTextarea.disabled = true;
      emailInput.disabled = true;
      aliasInput.disabled = true;
      cancelBtn.disabled = true;
      saveBtn.disabled = true;
      switchBtn.disabled = true;
      const origSaveLabel = saveBtn.textContent;
      const origSwitchLabel = switchBtn.textContent;

      try {
        if (switchNow && !forceSwitch && !globalThis.__agyPowertools?.accounts?.isRemoteSsh) {
          switchBtn.textContent = uiText('正在检测切号环境...', 'Checking environment...');
          const guardRep = await callSidecar('checkSwitchConflicts', {
            rendererEmail: normalizeEmail(globalThis.__agyNativeAdapter?.capabilities?.()?.email || ''),
            force: true
          }, 7000).catch(() => null);
          if (guardRep && typeof guardRep === 'object') {
            lastGuardReport = guardRep;
          }
          const conflicts = Array.isArray(guardRep?.conflicts) ? guardRep.conflicts : [];
          if (conflicts.length > 0) {
            renderRtSwitchConflictBox(conflicts);
            return;
          }
        }
        rtGuardWrap.style.display = 'none';
        rtGuardWrap.replaceChildren();
        if (switchNow) switchBtn.textContent = uiText('正在导入并切换...', 'Importing & switching...');
        else saveBtn.textContent = uiText('正在保存...', 'Saving...');
        const res = await callSidecar('importRt', {
          credentialInput: rawInput,
          email: emailInput.readOnly ? '' : emailInput.value.trim(),
          alias: aliasInput.value.trim(),
          switchNow: Boolean(switchNow)
        }, 30000);
        if (res?.state) modState = res.state;
        await refreshPowertoolsAccountsAndUi({ refreshQuota: false, refreshDashboard: false });
        closeNativeModal();

        const importedCount = Number(res?.importedCount) || 1;
        const label = res?.alias ? `${res.alias} (${res.email})` : (res?.email || (emailInput.readOnly ? '' : emailInput.value.trim()));
        if (switchNow && res?.accountId) {
          if (importedCount > 1) {
            showPowertoolsToast(
              uiText('批量导入账号', 'Batch import accounts'),
              uiText(`已批量导入 ${importedCount} 个账号，正在切换至 ${label}...`, `Imported ${importedCount} accounts; switching to ${label}...`)
            );
          }
          await triggerPowertoolsSwitch(res.accountId);
        } else if (importedCount > 1) {
          showPowertoolsToast(
            uiText('批量导入账号', 'Batch import accounts'),
            uiText(
              `已批量导入 ${importedCount} 个 RT 账号（新增 ${res?.createdCount ?? 0}，更新 ${res?.updatedCount ?? 0}）`,
              `Imported ${importedCount} RT accounts (${res?.createdCount ?? 0} added, ${res?.updatedCount ?? 0} updated)`
            )
          );
        } else {
          const baseToast = res?.activeNeedsRelaunch
            ? uiText(`已更新当前账号 ${label} 的 RT 凭据，重启客户端后生效`, `Updated RT credentials for ${label}; restart to apply`)
            : res?.updated
              ? uiText(`已更新账号 ${label} 的 RT 凭据`, `Updated RT credentials for ${label}`)
              : uiText(`已保存账号 ${label} 的 RT 凭据`, `Saved RT credentials for ${label}`);
          showPowertoolsToast(uiText('添加账号', 'Add account'), baseToast);
        }
      } catch (err) {
        errorBox.textContent = err?.message || uiText('导入 RT 凭据失败', 'Failed to import RT credentials');
        errorBox.style.display = 'block';
      } finally {
        submitting = false;
        oauthTab.disabled = false;
        rtTab.disabled = false;
        credTextarea.disabled = false;
        emailInput.disabled = false;
        aliasInput.disabled = false;
        cancelBtn.disabled = false;
        saveBtn.disabled = false;
        switchBtn.disabled = false;
        saveBtn.textContent = origSaveLabel;
        switchBtn.textContent = origSwitchLabel;
      }
    };

    oauthTab.addEventListener('click', () => { if (!submitting) syncModeUi('oauth'); });
    rtTab.addEventListener('click', () => { if (!submitting) syncModeUi('rt'); });
    emailInput.addEventListener('input', () => {
      if (emailInput.readOnly) return;
      const cur = emailInput.value.trim();
      emailManuallyEdited = Boolean(cur && cur !== lastAutoEmail);
    });
    aliasInput.addEventListener('input', () => {
      const cur = aliasInput.value.trim();
      aliasManuallyEdited = Boolean(cur && cur !== lastAutoAlias);
    });
    const onCredChanged = () => {
      if (errorBox.style.display !== 'none') errorBox.style.display = 'none';
      updateHints();
    };
    credTextarea.addEventListener('paste', () => {
      emailManuallyEdited = false;
      aliasManuallyEdited = false;
      setTimeout(onCredChanged, 0);
    });
    credTextarea.addEventListener('input', onCredChanged);
    credTextarea.addEventListener('change', onCredChanged);
    cancelBtn.addEventListener('click', () => { if (!submitting) closeNativeModal(); });
    saveBtn.addEventListener('click', () => { void runImport(false); });
    switchBtn.addEventListener('click', () => { void runImport(true); });

    form.insertBefore(rtPanel, form.firstChild);
    form.insertBefore(tabsWrap, form.firstChild);

    if (prevDialogRtActive) {
      prevDialogRtActive = false;
      syncModeUi('rt');
      if (prevDialogCredValue) {
        credTextarea.value = prevDialogCredValue;
        prevDialogCredValue = '';
        updateHints();
      }
    }
  }

  onCleanup(() => {
    for (const form of document.querySelectorAll('[data-testid="agy-add-account-dialog"] form')) {
      for (const child of Array.from(form.children)) {
        if (child.hasAttribute('data-ptmod-rt-tabs') || child.hasAttribute('data-ptmod-rt-panel')) {
          child.remove();
        } else if (child instanceof HTMLElement && child.hasAttribute('data-ptmod-prev-display')) {
          child.style.display = child.getAttribute('data-ptmod-prev-display') || '';
          child.removeAttribute('data-ptmod-prev-display');
        }
      }
    }
  });

  // 7b. 切号 JSON 文件占用与 VS Code 插件 / CLI 冲突按需检测（确认切号时拦截提示 + 工具栏手动诊断）
  let lastGuardReport = null;
  let guardScanning = false;
  let manualGuardVisible = false;
  let switchDialogChecking = false;
  let switchDialogPrompted = false;
  let bypassSwitchConfirmOnce = false;

  function maskGuardEmail(raw) {
    const clean = String(raw || '').trim();
    if (!clean) return '';
    const isPrivacy = Boolean(globalThis.__agyPowertools?.settings?.accountPrivacyMode || globalThis.__agyInitialSettings?.accountPrivacyMode);
    if (!isPrivacy) return clean;
    const at = clean.indexOf('@');
    if (at <= 0) return '***';
    const local = clean.slice(0, at);
    const domain = clean.slice(at);
    const keep = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
    return `${keep}***${domain}`;
  }

  function createShieldRadarSvg(size = 14) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    const p1 = document.createElementNS(ns, 'path');
    p1.setAttribute('d', 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z');
    const p2 = document.createElementNS(ns, 'path');
    p2.setAttribute('d', 'M9 12l2 2 4-4');
    svg.append(p1, p2);
    return svg;
  }

  async function runSwitchGuardCheck({ force = false, manual = false } = {}) {
    if (disposed) return null;
    if (manual) manualGuardVisible = true;
    if (guardScanning && !force) return lastGuardReport;
    guardScanning = true;
    renderSwitchGuardUi();
    try {
      const cap = globalThis.__agyNativeAdapter?.capabilities?.() || {};
      const report = await callSidecar('checkSwitchConflicts', {
        rendererEmail: normalizeEmail(cap.email || ''),
        force: Boolean(force)
      }, 12000);
      if (report && typeof report === 'object') {
        lastGuardReport = report;
      }
      return lastGuardReport;
    } catch {
      return lastGuardReport;
    } finally {
      guardScanning = false;
      renderSwitchGuardUi();
    }
  }

  function buildGuardBoxNode({ wide = false } = {}) {
    if (!manualGuardVisible) return null;
    const report = lastGuardReport;
    if (!report) {
      if (!guardScanning) return null;
      const loadingBox = document.createElement('div');
      loadingBox.className = 'ptmod-rt-guard-box';
      loadingBox.setAttribute('data-ptmod-switch-guard-box', '1');
      loadingBox.setAttribute('data-checking', 'true');
      loadingBox.setAttribute('data-testid', wide ? 'agy-accounts-switch-guard-box' : 'agy-popover-switch-guard-box');
      if (wide) loadingBox.setAttribute('data-wide', 'true');
      loadingBox.textContent = uiText('正在检测切号 JSON 与 CLI / 插件进程占用…', 'Checking switch JSON locks and active CLI / extension processes…');
      return loadingBox;
    }
    const conflicts = Array.isArray(report.conflicts) ? report.conflicts : [];
    const drift = report.authDrift || null;
    const lastFail = report.lastFailure || null;
    const hasProblem = conflicts.length > 0 || Boolean(drift);

    const box = document.createElement('div');
    box.className = 'ptmod-rt-guard-box';
    box.setAttribute('data-ptmod-switch-guard-box', '1');
    box.setAttribute('data-testid', wide ? 'agy-accounts-switch-guard-box' : 'agy-popover-switch-guard-box');
    if (wide) box.setAttribute('data-wide', 'true');
    if (!hasProblem) box.setAttribute('data-healthy', 'true');

    const head = document.createElement('div');
    head.className = 'ptmod-rt-guard-head';
    const titleSpan = document.createElement('span');
    if (hasProblem) {
      titleSpan.textContent = uiText(
        `⚠️ 检测到 ${conflicts.length + (drift ? 1 : 0)} 项切号 JSON / 进程占用冲突`,
        `⚠️ Detected ${conflicts.length + (drift ? 1 : 0)} account-switch lock / process conflict(s)`
      );
    } else {
      titleSpan.textContent = uiText(
        '✓ 切号环境正常：JSON 与系统凭据无 VS Code 插件或 CLI 外部占用',
        '✓ Switch environment clean: JSONs and vault are free of external locks'
      );
    }

    const btnGroup = document.createElement('div');
    btnGroup.style.cssText = 'display:inline-flex;align-items:center;gap:4px;flex-shrink:0;';

    const recheckBtn = document.createElement('button');
    recheckBtn.type = 'button';
    recheckBtn.className = 'ptmod-rt-guard-mini-btn';
    recheckBtn.disabled = guardScanning;
    recheckBtn.textContent = guardScanning
      ? uiText('检测中...', 'Checking...')
      : uiText('重新检测', 'Re-check');
    recheckBtn.addEventListener('click', ev => {
      ev.stopPropagation();
      void runSwitchGuardCheck({ force: true, manual: true });
    });
    btnGroup.appendChild(recheckBtn);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ptmod-rt-guard-mini-btn';
    closeBtn.textContent = '×';
    closeBtn.title = uiText('收起', 'Dismiss');
    closeBtn.addEventListener('click', ev => {
      ev.stopPropagation();
      manualGuardVisible = false;
      renderSwitchGuardUi();
    });
    btnGroup.appendChild(closeBtn);

    head.append(titleSpan, btnGroup);
    box.appendChild(head);

    const items = [];
    for (const c of conflicts) {
      items.push(uiText(c.summaryZh || '', c.summaryEn || ''));
    }
    if (drift) {
      const vMail = maskGuardEmail(drift.vaultEmail);
      const rMail = maskGuardEmail(drift.rendererEmail);
      const sMail = maskGuardEmail(drift.storageEmail);
      const detail = drift.type === 'vault-vs-renderer'
        ? ` (Vault: ${vMail} ≠ Window: ${rMail})`
        : ` (Vault: ${vMail} ≠ app_storage.json: ${sMail})`;
      items.push(uiText(drift.summaryZh, drift.summaryEn) + detail);
    }
    if (lastFail && hasProblem) {
      items.push(uiText(`上次切号日志诊断：${lastFail.summaryZh}`, `Last switch log: ${lastFail.summaryEn}`));
    }

    if (items.length > 0) {
      const ul = document.createElement('ul');
      ul.className = 'ptmod-rt-guard-list';
      for (const textLine of items) {
        if (!textLine) continue;
        const li = document.createElement('li');
        li.textContent = textLine;
        ul.appendChild(li);
      }
      box.appendChild(ul);
    }

    return box;
  }

  function renderSwitchDialogGuard(dialogArg = null, confirmBtnArg = null) {
    const dialog = dialogArg || document.querySelector('[data-testid="agy-account-switch-dialog"]');
    if (!dialog || !dialog.isConnected) {
      switchDialogChecking = false;
      switchDialogPrompted = false;
      return;
    }
    const confirmBtn = confirmBtnArg || dialog.querySelector('[data-testid="agy-switch-confirm"]');
    const footerRow = confirmBtn?.parentElement || null;
    const stack = footerRow?.parentElement || null;
    const existing = dialog.querySelector('[data-ptmod-switch-dialog-guard="1"]');

    if (!switchDialogChecking && !switchDialogPrompted) {
      if (existing) existing.remove();
      return;
    }

    const box = document.createElement('div');
    box.className = 'ptmod-rt-guard-box';
    box.setAttribute('data-wide', 'true');
    box.setAttribute('data-ptmod-switch-dialog-guard', '1');
    box.setAttribute('data-testid', 'agy-switch-dialog-guard-box');

    if (switchDialogChecking && !switchDialogPrompted) {
      box.setAttribute('data-checking', 'true');
      box.textContent = uiText(
        '正在检测切号环境（JSON 文件锁与 CLI / 插件进程占用）…',
        'Checking switch environment (JSON file locks & active CLI / extension processes)…'
      );
    } else {
      const conflicts = Array.isArray(lastGuardReport?.conflicts) ? lastGuardReport.conflicts : [];
      if (conflicts.length === 0) {
        box.setAttribute('data-healthy', 'true');
        box.textContent = uiText(
          '✓ 占用冲突已解除，点击下方「确认切换」即可继续切号。',
          '✓ Conflicts resolved — click Confirm switch below to proceed.'
        );
      } else {
        const head = document.createElement('div');
        head.className = 'ptmod-rt-guard-head';
        const titleSpan = document.createElement('span');
        titleSpan.textContent = uiText(
          `⚠️ 检测到 ${conflicts.length} 项切号占用冲突，已暂停切号`,
          `⚠️ Detected ${conflicts.length} switch conflict(s); switch paused`
        );

        const btnGroup = document.createElement('div');
        btnGroup.style.cssText = 'display:inline-flex;align-items:center;gap:4px;flex-shrink:0;';

        const recheckBtn = document.createElement('button');
        recheckBtn.type = 'button';
        recheckBtn.className = 'ptmod-rt-guard-mini-btn';
        recheckBtn.disabled = switchDialogChecking;
        recheckBtn.textContent = switchDialogChecking
          ? uiText('检测中...', 'Checking...')
          : uiText('重新检测', 'Re-check');
        recheckBtn.addEventListener('click', ev => {
          ev.stopPropagation();
          if (switchDialogChecking) return;
          switchDialogChecking = true;
          renderSwitchDialogGuard(dialog, confirmBtn);
          void callSidecar('checkSwitchConflicts', {
            rendererEmail: normalizeEmail(globalThis.__agyNativeAdapter?.capabilities?.()?.email || ''),
            force: true
          }, 7000)
            .then(rep => {
              if (rep && typeof rep === 'object') lastGuardReport = rep;
            })
            .catch(() => {})
            .finally(() => {
              switchDialogChecking = false;
              renderSwitchDialogGuard(dialog, confirmBtn);
            });
        });

        const forceBtn = document.createElement('button');
        forceBtn.type = 'button';
        forceBtn.className = 'ptmod-rt-guard-mini-btn';
        forceBtn.disabled = switchDialogChecking;
        forceBtn.textContent = uiText('强制切换', 'Switch anyway');
        forceBtn.title = uiText(
          '忽略占用提示并继续执行重启切号（若 agy CLI 仍存活，切号器可能会中止凭据覆盖）',
          'Ignore warning and proceed with switch anyway'
        );
        forceBtn.addEventListener('click', ev => {
          ev.stopPropagation();
          if (switchDialogChecking || !(confirmBtn instanceof HTMLButtonElement) || confirmBtn.disabled) return;
          switchDialogPrompted = false;
          renderSwitchDialogGuard(dialog, confirmBtn);
          bypassSwitchConfirmOnce = true;
          try {
            confirmBtn.click();
          } finally {
            bypassSwitchConfirmOnce = false;
          }
        });

        btnGroup.append(recheckBtn, forceBtn);
        head.append(titleSpan, btnGroup);
        box.appendChild(head);

        const ul = document.createElement('ul');
        ul.className = 'ptmod-rt-guard-list';
        for (const c of conflicts) {
          const textLine = uiText(c.summaryZh || '', c.summaryEn || '');
          if (!textLine) continue;
          const li = document.createElement('li');
          li.textContent = textLine;
          ul.appendChild(li);
        }
        box.appendChild(ul);

        const hint = document.createElement('div');
        hint.className = 'ptmod-rt-guard-hint';
        hint.textContent = uiText(
          '退出上述冲突进程后，直接再次点击下方「确认切换」即可自动重检并继续。',
          'Exit the conflicting process(es) above, then click Confirm switch again to continue.'
        );
        box.appendChild(hint);
      }
    }

    if (existing) {
      existing.replaceWith(box);
    } else if (stack && footerRow && footerRow.parentElement === stack) {
      stack.insertBefore(box, footerRow);
    } else {
      dialog.appendChild(box);
    }
  }

  function installSwitchConfirmInterceptor() {
    document.addEventListener('click', ev => {
      if (disposed || bypassSwitchConfirmOnce) return;
      if (globalThis.__agyPowertools?.accounts?.isRemoteSsh) return;
      const targetEl = ev.target instanceof Element ? ev.target : null;
      if (!targetEl) return;
      const confirmBtn = targetEl.closest('[data-testid="agy-switch-confirm"]');
      if (!(confirmBtn instanceof HTMLButtonElement) || confirmBtn.disabled) return;
      const dialog = confirmBtn.closest('[data-testid="agy-account-switch-dialog"]');
      if (!dialog) return;

      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation();
      if (switchDialogChecking) return;

      void (async () => {
        switchDialogChecking = true;
        confirmBtn.style.opacity = '0.65';
        confirmBtn.style.cursor = 'wait';
        renderSwitchDialogGuard(dialog, confirmBtn);
        let report = null;
        try {
          report = await callSidecar('checkSwitchConflicts', {
            rendererEmail: normalizeEmail(globalThis.__agyNativeAdapter?.capabilities?.()?.email || ''),
            force: true
          }, 7000);
          if (report && typeof report === 'object') {
            lastGuardReport = report;
          }
        } catch {
          // 伴生检测不可达时放行，避免阻塞原生切号
          report = null;
        } finally {
          switchDialogChecking = false;
          if (confirmBtn.isConnected) {
            confirmBtn.style.opacity = '';
            confirmBtn.style.cursor = '';
          }
        }

        if (disposed || !dialog.isConnected || !confirmBtn.isConnected) return;
        const conflicts = Array.isArray(report?.conflicts) ? report.conflicts : [];
        if (conflicts.length === 0) {
          switchDialogPrompted = false;
          renderSwitchDialogGuard(dialog, confirmBtn);
          bypassSwitchConfirmOnce = true;
          try {
            confirmBtn.click();
          } finally {
            bypassSwitchConfirmOnce = false;
          }
          return;
        }

        switchDialogPrompted = true;
        renderSwitchDialogGuard(dialog, confirmBtn);
      })();
    }, { capture: true, signal });
  }

  function renderSwitchGuardUi() {
    if (disposed || globalThis.__agyPowertools?.accounts?.isRemoteSsh) return;
    const popover = document.querySelector('[data-testid="agy-account-popover"]');
    const overview = document.querySelector('[data-testid="agy-accounts-overview"]');
    if (!popover && !overview && manualGuardVisible) {
      manualGuardVisible = false;
    }

    const hasConflict = Boolean(
      manualGuardVisible &&
      lastGuardReport &&
      ((Array.isArray(lastGuardReport.conflicts) && lastGuardReport.conflicts.length > 0) || lastGuardReport.authDrift)
    );
    const btnTip = hasConflict
      ? uiText('检测到切号 JSON 或凭据存在外部 VS Code 插件 / CLI 冲突（点击重新检测）', 'External VS Code extension / CLI switch conflict detected (click to re-check)')
      : uiText('手动检测切号 JSON (app_storage.json 等) 是否被 VS Code 插件或 CLI 占用', 'Manually check if switch JSON files are locked by VS Code extensions or CLI');

    // 1) 左下角账号切换浮窗（默认安静不自动扫描、不弹横幅，仅保留手动诊断按钮）
    if (popover) {
      const popPrivacyBtn = popover.querySelector('[data-testid="agy-popover-privacy-toggle"]');
      if (popPrivacyBtn?.parentElement) {
        let btn = popover.querySelector('[data-testid="agy-popover-switch-guard-btn"]');
        if (!btn) {
          btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'pt-acct-privacy-btn ptmod-rt-guard-btn';
          btn.setAttribute('data-compact', 'true');
          btn.setAttribute('data-ptmod-switch-guard-btn', '1');
          btn.setAttribute('data-testid', 'agy-popover-switch-guard-btn');
          btn.appendChild(createShieldRadarSvg(14));
          btn.addEventListener('click', ev => {
            ev.stopPropagation();
            if (manualGuardVisible && !guardScanning) {
              manualGuardVisible = false;
              renderSwitchGuardUi();
              return;
            }
            void runSwitchGuardCheck({ force: true, manual: true });
          });
          popPrivacyBtn.insertAdjacentElement('afterend', btn);
        }
        btn.setAttribute('data-conflict', String(hasConflict));
        btn.setAttribute('data-busy', String(guardScanning));
        btn.setAttribute('aria-label', btnTip);
        btn.setAttribute('data-pt-tip', btnTip);
        btn.title = btnTip;
      }

      const prevBox = popover.querySelector('[data-testid="agy-popover-switch-guard-box"]');
      if (prevBox) prevBox.remove();
      const nextBox = buildGuardBoxNode({ wide: false });
      if (nextBox) {
        const innerWrap = popover.querySelector('.pt-acct-popover') || popover;
        const popMismatch = popover.querySelector('[data-testid="agy-popover-credential-mismatch"]');
        const popList = innerWrap.querySelector('.pt-acct-pop-list');
        if (popMismatch?.parentElement === innerWrap) {
          popMismatch.insertAdjacentElement('afterend', nextBox);
        } else if (popList?.parentElement === innerWrap) {
          innerWrap.insertBefore(nextBox, popList);
        } else {
          innerWrap.appendChild(nextBox);
        }
      }
    }

    // 2) 「账号与额度」主页面（默认安静不自动扫描、不弹横幅，仅保留手动诊断按钮）
    if (overview) {
      const pagePrivacyBtn = overview.querySelector('[data-testid="agy-account-privacy-toggle"]');
      if (pagePrivacyBtn?.parentElement) {
        let btn = overview.querySelector('[data-testid="agy-accounts-switch-guard-btn"]');
        if (!btn) {
          btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'pt-acct-privacy-btn ptmod-rt-guard-btn';
          btn.setAttribute('data-ptmod-switch-guard-btn', '1');
          btn.setAttribute('data-testid', 'agy-accounts-switch-guard-btn');
          btn.appendChild(createShieldRadarSvg(15));
          btn.addEventListener('click', ev => {
            ev.stopPropagation();
            if (manualGuardVisible && !guardScanning) {
              manualGuardVisible = false;
              renderSwitchGuardUi();
              return;
            }
            void runSwitchGuardCheck({ force: true, manual: true });
          });
          pagePrivacyBtn.insertAdjacentElement('afterend', btn);
        }
        btn.setAttribute('data-conflict', String(hasConflict));
        btn.setAttribute('data-busy', String(guardScanning));
        btn.setAttribute('aria-label', btnTip);
        btn.setAttribute('data-pt-tip', btnTip);
        btn.title = btnTip;
      }

      const prevBox = overview.querySelector('[data-testid="agy-accounts-switch-guard-box"]');
      if (prevBox) prevBox.remove();
      const nextBox = buildGuardBoxNode({ wide: true });
      if (nextBox) {
        const pageMismatch = overview.querySelector('[data-testid="agy-credential-mismatch"]');
        const toolbar = overview.querySelector('.pt-acct-toolbar');
        if (pageMismatch?.parentElement === overview) {
          pageMismatch.insertAdjacentElement('afterend', nextBox);
        } else if (toolbar?.parentElement === overview) {
          overview.insertBefore(nextBox, toolbar);
        } else {
          overview.appendChild(nextBox);
        }
      }
    }

    // 3) 切号确认弹窗（仅在点击「确认切换」发现冲突后展示，弹窗关闭自动归零）
    renderSwitchDialogGuard();
  }

  onCleanup(() => {
    for (const el of document.querySelectorAll('[data-ptmod-switch-guard-btn="1"], [data-ptmod-switch-guard-box="1"], [data-ptmod-switch-dialog-guard="1"]')) {
      try { el.remove(); } catch {}
    }
    for (const el of document.querySelectorAll('[data-ptmod-guard-probed="1"]')) {
      try { el.removeAttribute('data-ptmod-guard-probed'); } catch {}
    }
  });

  // 8. 合并节流观察器与心跳轮询
  let syncRaf = 0;
  function scheduleDomSync() {
    if (disposed || syncRaf) return;
    syncRaf = requestAnimationFrame(() => {
      syncRaf = 0;
      if (disposed) return;
      receiveBridge.ensureAttached();
      if (globalThis.__agyNativeAdapter) wrapNativeAdapter(globalThis.__agyNativeAdapter);
      syncAccountMethodBadges();
      mountAddAccountRtTabs();
      renderSwitchGuardUi();
    });
  }
  onCleanup(() => {
    if (syncRaf) cancelAnimationFrame(syncRaf);
  });

  function startRuntime() {
    injectStyle();
    installSwitchConfirmInterceptor();
    scheduleDomSync();
    void syncActiveIdentityToSidecar(true);

    // 仅在新增节点实际包含账号徽章或添加账号弹窗时才排队刷新，聊天流式输出与设置页切换 0 开销
    const observer = new MutationObserver(records => {
      let relevant = false;
      for (const rec of records) {
        if ((switchDialogPrompted || switchDialogChecking || manualGuardVisible) && rec.removedNodes?.length) {
          for (const rn of rec.removedNodes) {
            if (rn.nodeType !== Node.ELEMENT_NODE) continue;
            const rtid = rn.getAttribute?.('data-testid') || '';
            if (
              rtid === 'agy-account-switch-dialog' ||
              rtid === 'agy-account-popover' ||
              rtid === 'agy-accounts-overview' ||
              rn.querySelector?.('[data-testid="agy-account-switch-dialog"], [data-testid="agy-account-popover"], [data-testid="agy-accounts-overview"]')
            ) {
              relevant = true;
              break;
            }
          }
          if (relevant) break;
        }
        if (!rec.addedNodes?.length) continue;
        for (const n of rec.addedNodes) {
          if (n.nodeType !== Node.ELEMENT_NODE) continue;
          const tid = n.getAttribute?.('data-testid') || '';
          if (
            tid === 'agy-add-account-dialog' ||
            tid === 'agy-add-account-submit' ||
            tid === 'agy-account-switch-dialog' ||
            tid === 'agy-account-popover' ||
            tid === 'agy-accounts-overview' ||
            tid === 'agy-popover-privacy-toggle' ||
            tid === 'agy-account-privacy-toggle' ||
            n.classList?.contains('pt-acct-plan-mini') ||
            n.querySelector?.('.pt-acct-plan-mini, [data-testid="agy-account-popover"], [data-testid="agy-account-switch-dialog"], [data-testid="agy-popover-privacy-toggle"], [data-testid="agy-account-privacy-toggle"], [data-testid="agy-add-account-dialog"], [data-testid="agy-add-account-submit"], [data-testid="agy-accounts-overview"]')
          ) {
            relevant = true;
            break;
          }
        }
        if (relevant) break;
      }
      if (relevant) scheduleDomSync();
    });
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
    onCleanup(() => observer.disconnect());

    let unsubAuth = null;
    let storeDebounceTimer = null;
    const scheduleIdentitySync = () => {
      if (disposed) return;
      if (storeDebounceTimer) clearTimeout(storeDebounceTimer);
      storeDebounceTimer = setTimeout(() => {
        storeDebounceTimer = null;
        if (!disposed) void syncActiveIdentityToSidecar(false);
      }, 1500);
    };
    const ensureAuthSub = () => {
      if (!unsubAuth && typeof globalThis.__agyNativeAdapter?.subscribeStore === 'function') {
        const unsub = globalThis.__agyNativeAdapter.subscribeStore(() => {
          scheduleIdentitySync();
        });
        if (typeof unsub === 'function') unsubAuth = unsub;
      }
    };
    ensureAuthSub();
    onCleanup(() => {
      if (storeDebounceTimer) {
        clearTimeout(storeDebounceTimer);
        storeDebounceTimer = null;
      }
      try { unsubAuth?.(); } catch {}
    });

    // 冷启动早于 native-ui.js 时，高频轻量引导轮询（150ms * 45 ≈ 6.7s）就绪即停
    let bootAttempts = 0;
    let bootTimer = null;
    if (!globalThis.__agyNativeAdapter || typeof globalThis.__agyPowertoolsReceive !== 'function') {
      bootTimer = setInterval(() => {
        if (disposed) {
          clearInterval(bootTimer);
          bootTimer = null;
          return;
        }
        bootAttempts += 1;
        const adapterReady = Boolean(globalThis.__agyNativeAdapter);
        const recvReady = typeof globalThis.__agyPowertoolsReceive === 'function';
        if (adapterReady) {
          wrapNativeAdapter(globalThis.__agyNativeAdapter);
          ensureAuthSub();
        }
        if (recvReady) {
          receiveBridge.ensureAttached();
        }
        if ((adapterReady && recvReady) || bootAttempts >= 45) {
          clearInterval(bootTimer);
          bootTimer = null;
          if (adapterReady) void syncActiveIdentityToSidecar(true);
        }
      }, 150);
    }
    onCleanup(() => {
      if (bootTimer) {
        clearInterval(bootTimer);
        bootTimer = null;
      }
    });

    const timer = setInterval(() => {
      if (disposed) return;
      receiveBridge.ensureAttached();
      if (globalThis.__agyNativeAdapter) wrapNativeAdapter(globalThis.__agyNativeAdapter);
      ensureAuthSub();
      void syncActiveIdentityToSidecar(false);
    }, 25000);
    onCleanup(() => clearInterval(timer));
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startRuntime, { once: true, signal });
  } else {
    startRuntime();
  }

  globalThis.__ptmodRtLogin = {
    version: pluginVersion,
    revision,
    active: true,
    extractHints: raw => extractLocalRtHints(raw),
    checkSwitchConflicts: (force = false) => runSwitchGuardCheck({ force: Boolean(force), manual: false }),
    get lastGuardReport() { return lastGuardReport; },
    get state() { return modState; },
    syncNow: () => syncActiveIdentityToSidecar(true),
    dispose() {
      if (disposed) return;
      disposed = true;
      abortController.abort();
      while (cleanups.length) {
        const fn = cleanups.pop();
        try { fn(); } catch {}
      }
      if (globalThis.__ptmodRtLogin === this) {
        delete globalThis.__ptmodRtLogin;
      }
    }
  };
}

export function buildRtLoginPayload({ origin = '', state = {}, revision = 1 } = {}) {
  const cleanState = sanitizeRtState(state);
  return `(${ptmodRtLoginRunner.toString()})(${JSON.stringify(String(origin || ''))},${JSON.stringify(cleanState)},${Number(revision) || 1},${JSON.stringify(PLUGIN_VERSION)});`;
}

export function buildRtLoginDisposePayload() {
  return '(()=>{try{globalThis.__ptmodRtLogin?.dispose?.();}catch{}delete globalThis.__ptmodRtLogin;})();';
}

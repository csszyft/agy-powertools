import { PLUGIN_VERSION, sanitizeRtState } from './config.mjs';

function ptmodRtLoginRunner(expectedOrigin, initialState, revision) {
  if (typeof window !== 'object' || window !== window.top) return;
  if (expectedOrigin && location.origin !== expectedOrigin) return;

  try { globalThis.__ptmodRtLogin?.dispose?.(); } catch {}

  const BINDING_NAME = '__ptmodRtLoginSend';
  const RECEIVE_FN_NAME = '__ptmodRtLoginReceive';
  const STYLE_ID = 'ptmod-rt-login-style';

  let modState = initialState && typeof initialState === 'object' ? initialState : { enabled: true, accounts: {} };
  if (modState.enabled === false) {
    globalThis.__ptmodRtLogin = { version: '1.1.0', revision, active: false, dispose() {} };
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
      '.ptmod-rt-btn:disabled{opacity:.55;cursor:not-allowed}'
    ].join('\n');
    onCleanup(() => {
      try { style?.remove?.(); } catch {}
    });
  }

  // 5. 纯本地 JSON 凭据邮箱、备注与语音权限提示解析
  function extractLocalRtHints(rawText) {
    const trimmed = String(rawText || '').trim();
    if (!trimmed) return { email: '', alias: '', missingAiCodeScope: null };
    let candidate = trimmed;
    if (/^go-keyring-base64:/i.test(candidate)) {
      const b64 = candidate.slice('go-keyring-base64:'.length).trim();
      try { if (typeof atob === 'function') candidate = atob(b64).trim(); } catch { return { email: '', alias: '', missingAiCodeScope: null }; }
    }
    if (!candidate.startsWith('{')) return { email: '', alias: '', missingAiCodeScope: null };
    let obj;
    try { obj = JSON.parse(candidate); } catch { return { email: '', alias: '', missingAiCodeScope: null }; }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { email: '', alias: '', missingAiCodeScope: null };
    const emailCandidates = [
      obj.id_token_email, obj.email, obj.account?.email,
      obj.credentials?.id_token_email, obj.credentials?.email,
      obj.envelope?.id_token_email, obj.envelope?.email, obj.token?.id_token_email
    ];
    let email = '';
    for (const c of emailCandidates) {
      const clean = normalizeEmail(c);
      if (clean) { email = clean; break; }
    }
    const aliasCandidates = [obj.account?.alias, obj.alias, obj.account?.name];
    let alias = '';
    for (const c of aliasCandidates) {
      if (typeof c === 'string' && c.trim()) { alias = c.trim().slice(0, 40); break; }
    }
    const parseScopeArr = v => Array.isArray(v)
      ? v.map(s => String(s || '').trim()).filter(Boolean)
      : (typeof v === 'string' && v.trim() ? v.trim().split(/[\s,]+/).filter(Boolean) : null);
    const scopes = parseScopeArr(obj.grantedScopes) || parseScopeArr(obj.granted_scopes) || parseScopeArr(obj.scopes)
      || parseScopeArr(obj.scope) || parseScopeArr(obj.token?.scopes) || parseScopeArr(obj.token?.scope)
      || parseScopeArr(obj.credentials?.scopes) || parseScopeArr(obj.credentials?.scope) || null;
    const missingAiCodeScope = scopes && scopes.length
      ? !scopes.some(s => s === 'https://www.googleapis.com/auth/aicode' || /(?:^|\/)aicode$/i.test(s))
      : null;
    return { email, alias, missingAiCodeScope };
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
    const byEmail = new Map();
    for (const acct of accounts) {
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

      const row = planEl.closest('tr, .pt-acct-pop-item, [data-testid^="agy-account-card-"], [data-testid^="agy-account-row-"]') || parent.parentElement?.parentElement;
      if (!row) continue;

      let matchedAcct = null;
      const rowText = String(row.textContent || '').toLowerCase();
      for (const [em, acct] of byEmail.entries()) {
        if (rowText.includes(em)) {
          matchedAcct = acct;
          break;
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

    const form = dialog.querySelector('form');
    if (!form) return;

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
    credTextarea.placeholder = uiText('粘贴 1//... 裸 Refresh Token 或包含 refresh_token 的 JSON', 'Paste a raw 1//... Refresh Token or JSON containing refresh_token');
    credField.append(credLabel, credTextarea);

    const emailField = document.createElement('label');
    emailField.className = 'ptmod-rt-field';
    const emailLabel = document.createElement('span');
    emailLabel.className = 'ptmod-rt-label';
    emailLabel.textContent = uiText('账号邮箱（粘贴裸 RT 时必填，JSON 自动提取）', 'Account email (required for raw RT, auto-extracted from JSON)');
    const emailInput = document.createElement('input');
    emailInput.type = 'email';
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
    rtPanel.append(scopeNotice, credField, emailField, aliasField, errorBox, actions);

    let mode = 'oauth';
    let submitting = false;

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
      const hints = extractLocalRtHints(credTextarea.value);
      if (hints.email && !emailInput.value.trim()) emailInput.value = hints.email;
      if (hints.alias && !aliasInput.value.trim()) aliasInput.value = hints.alias;
      if (hints.missingAiCodeScope === false) {
        scopeNotice.className = 'ptmod-rt-ok-box';
        scopeNotice.style.display = 'block';
        scopeNotice.textContent = uiText(
          '已本地识别该凭据包含原生语音权限（aicode），切换后与常规授权完全一致。',
          'Verified locally: this credential includes native voice dictation scope (aicode).'
        );
      } else if (hints.missingAiCodeScope === true) {
        scopeNotice.className = 'ptmod-rt-warn-box';
        scopeNotice.style.display = 'block';
        scopeNotice.textContent = uiText(
          '提示：检测到该凭据未包含语音专属权限（aicode），对话与配额正常，原生语音输入不可用。',
          'Note: This token lacks the voice dictation scope (aicode); chat and quota work normally.'
        );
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

    const runImport = async switchNow => {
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
      if (switchNow) switchBtn.textContent = uiText('正在导入并切换...', 'Importing & switching...');
      else saveBtn.textContent = uiText('正在保存...', 'Saving...');

      try {
        const res = await callSidecar('importRt', {
          credentialInput: rawInput,
          email: emailInput.value.trim(),
          alias: aliasInput.value.trim(),
          switchNow: Boolean(switchNow)
        }, 30000);
        if (res?.state) modState = res.state;
        await refreshPowertoolsAccountsAndUi({ refreshQuota: false, refreshDashboard: false });
        closeNativeModal();

        const label = res?.alias ? `${res.alias} (${res.email})` : (res?.email || emailInput.value.trim());
        if (switchNow && res?.accountId) {
          await triggerPowertoolsSwitch(res.accountId);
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
    credTextarea.addEventListener('input', () => {
      if (errorBox.style.display !== 'none') errorBox.style.display = 'none';
      updateHints();
    });
    cancelBtn.addEventListener('click', () => { if (!submitting) closeNativeModal(); });
    saveBtn.addEventListener('click', () => { void runImport(false); });
    switchBtn.addEventListener('click', () => { void runImport(true); });

    form.insertBefore(rtPanel, form.firstChild);
    form.insertBefore(tabsWrap, form.firstChild);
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
    });
  }
  onCleanup(() => {
    if (syncRaf) cancelAnimationFrame(syncRaf);
  });

  function startRuntime() {
    injectStyle();
    scheduleDomSync();
    void syncActiveIdentityToSidecar(true);

    // 仅在新增节点实际包含账号徽章或添加账号弹窗时才排队刷新，聊天流式输出与设置页切换 0 开销
    const observer = new MutationObserver(records => {
      let relevant = false;
      for (const rec of records) {
        if (!rec.addedNodes?.length) continue;
        for (const n of rec.addedNodes) {
          if (n.nodeType !== Node.ELEMENT_NODE) continue;
          const tid = n.getAttribute?.('data-testid') || '';
          if (
            tid === 'agy-add-account-dialog' ||
            tid === 'agy-account-popover' ||
            n.classList?.contains('pt-acct-plan-mini') ||
            n.querySelector?.('.pt-acct-plan-mini, [data-testid="agy-add-account-dialog"]')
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
    version: '1.1.0',
    revision,
    active: true,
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
  return `(${ptmodRtLoginRunner.toString()})(${JSON.stringify(String(origin || ''))},${JSON.stringify(cleanState)},${Number(revision) || 1});`;
}

export function buildRtLoginDisposePayload() {
  return '(()=>{try{globalThis.__ptmodRtLogin?.dispose?.();}catch{}delete globalThis.__ptmodRtLogin;})();';
}

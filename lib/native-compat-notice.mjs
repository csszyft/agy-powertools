import { getLocalePack } from './locales/index.mjs';
import { toZhTw } from './zh-tw.mjs';

const ZH_CN_COPY = {
  title: 'Powertools 暂不兼容当前版本',
  titleFallback: 'Powertools 暂不兼容当前版本',
  desc: '主界面增强已暂停，可在下方更新或打开 Plugins -> Powertools。',
  details: '诊断详情',
  close: '关闭',
  copyDiag: '复制诊断信息',
  copiedDiag: '已复制诊断信息',
  checkUpdate: '检查插件更新',
  checkingUpdate: '正在检查更新…',
  installUpdate: '立即更新到 v{version}',
  installUpdateEmpty: '立即更新',
  updating: '正在更新…',
  openDownload: '打开下载页',
  upToDateCompat: '已是当前最新版本（如刚升级 Antigravity，请稍候作者发布适配版后再次检查）',
  available: '发现适配新版 v{version}，点击下方按钮即可一键校验更新。',
  availableEmpty: '发现适配新版，点击下方按钮即可一键校验更新。',
  checkFailed: '检查更新失败，请检查网络连接或稍后重试。',
  rateLimited: '检查次数过多，请稍后重试。',
  noRelease: '暂未检测到可用正式版本。',
  pollDisconnected: '更新服务连接中断，请重试。',
  progress: {
    preparing: '正在准备更新…',
    downloading: '正在下载安装包…',
    verifying: '正在校验 SHA-256…',
    installing: '正在安装并启动新版本…',
    completed: '更新完成，插件正在重新接入窗口…',
    'rolled-back': '更新启动失败，已自动回滚至旧版本。',
    failed: '更新失败，请稍后重试。'
  }
};

const EN_COPY = {
  title: 'Powertools needs an update',
  titleFallback: 'Powertools needs an update',
  desc: 'Main window UI paused. Update below or open Plugins -> Powertools.',
  details: 'Diagnostic details',
  close: 'Close',
  copyDiag: 'Copy diagnostic',
  copiedDiag: 'Diagnostic copied',
  checkUpdate: 'Check for plugin updates',
  checkingUpdate: 'Checking for updates…',
  installUpdate: 'Install v{version}',
  installUpdateEmpty: 'Install update',
  updating: 'Updating…',
  openDownload: 'Open download page',
  upToDateCompat: 'Already on the latest release (if Antigravity just updated, check again once a compatibility release is published).',
  available: 'Version v{version} is available. Click below to verify and install.',
  availableEmpty: 'A compatible update is available. Click below to verify and install.',
  checkFailed: 'Update check failed. Check your network and try again.',
  rateLimited: 'Too many checks. Try again later.',
  noRelease: 'No published release found.',
  pollDisconnected: 'Lost connection to update service. Please retry.',
  progress: {
    preparing: 'Preparing update…',
    downloading: 'Downloading package…',
    verifying: 'Verifying SHA-256…',
    installing: 'Installing and restarting runtime…',
    completed: 'Update completed. Reattaching to Antigravity…',
    'rolled-back': 'Update failed to start. Previous version restored.',
    failed: 'Update failed. Try again later.'
  }
};

const COMPAT_EXTRA_COPY = {
  fr: {
    title: 'Mise à jour Powertools requise',
    titleFallback: 'Mise à jour Powertools requise',
    desc: 'L’interface principale est en pause. Mettez à jour ci-dessous ou ouvrez Plugins -> Powertools.',
    details: 'Détails du diagnostic',
    close: 'Fermer',
    pollDisconnected: 'Connexion au service de mise à jour interrompue. Veuillez réessayer.'
  },
  ja: {
    title: 'Powertools の更新が必要です',
    titleFallback: 'Powertools の更新が必要です',
    desc: 'メイン画面の拡張は一時停止中です。下から更新するか Plugins -> Powertools を開いてください。',
    details: '診断の詳細',
    close: '閉じる',
    pollDisconnected: '更新サービスへの接続が切断されました。もう一度お試しください。'
  },
  ko: {
    title: 'Powertools 업데이트가 필요합니다',
    titleFallback: 'Powertools 업데이트가 필요합니다',
    desc: '기본 창 UI가 일시 중지되었습니다. 아래에서 업데이트하거나 Plugins -> Powertools를 여세요.',
    details: '진단 세부 정보',
    close: '닫기',
    pollDisconnected: '업데이트 서비스와의 연결이 끊어졌습니다. 다시 시도하세요.'
  },
  de: {
    title: 'Powertools-Update erforderlich',
    titleFallback: 'Powertools-Update erforderlich',
    desc: 'Hauptfenster-UI pausiert. Unten aktualisieren oder Plugins -> Powertools öffnen.',
    details: 'Diagnosedetails',
    close: 'Schließen',
    pollDisconnected: 'Verbindung zum Update-Dienst unterbrochen. Bitte erneut versuchen.'
  },
  es: {
    title: 'Actualización de Powertools requerida',
    titleFallback: 'Actualización de Powertools requerida',
    desc: 'Interfaz principal en pausa. Actualiza abajo o abre Plugins -> Powertools.',
    details: 'Detalles de diagnóstico',
    close: 'Cerrar',
    pollDisconnected: 'Se perdió la conexión con el servicio de actualización. Inténtalo de nuevo.'
  },
  ru: {
    title: 'Требуется обновление Powertools',
    titleFallback: 'Требуется обновление Powertools',
    desc: 'Интерфейс основного окна приостановлен. Обновите ниже или откройте Plugins -> Powertools.',
    details: 'Подробности диагностики',
    close: 'Закрыть',
    pollDisconnected: 'Соединение со службой обновления прервано. Повторите попытку.'
  },
  vi: {
    title: 'Cần cập nhật Powertools',
    titleFallback: 'Cần cập nhật Powertools',
    desc: 'Giao diện cửa sổ chính đã tạm dừng. Cập nhật bên dưới hoặc mở Plugins -> Powertools.',
    details: 'Chi tiết chẩn đoán',
    close: 'Đóng',
    pollDisconnected: 'Mất kết nối với dịch vụ cập nhật. Vui lòng thử lại.'
  },
  'pt-BR': {
    title: 'Atualização do Powertools necessária',
    titleFallback: 'Atualização do Powertools necessária',
    desc: 'Interface principal pausada. Atualize abaixo ou abra Plugins -> Powertools.',
    details: 'Detalhes do diagnóstico',
    close: 'Fechar',
    pollDisconnected: 'Conexão com o serviço de atualização perdida. Tente novamente.'
  },
  tr: {
    title: 'Powertools güncellemesi gerekli',
    titleFallback: 'Powertools güncellemesi gerekli',
    desc: 'Ana pencere arayüzü duraklatıldı. Aşağıdan güncelleyin veya Plugins -> Powertools bölümünü açın.',
    details: 'Tanılama ayrıntıları',
    close: 'Kapat',
    pollDisconnected: 'Güncelleme hizmetiyle bağlantı kesildi. Lütfen tekrar deneyin.'
  },
  th: {
    title: 'ต้องอัปเดต Powertools',
    titleFallback: 'ต้องอัปเดต Powertools',
    desc: 'ส่วนขยายหน้าต่างหลักหยุดชั่วคราว อัปเดตด้านล่างหรือเปิด Plugins -> Powertools',
    details: 'รายละเอียดการวินิจฉัย',
    close: 'ปิด',
    pollDisconnected: 'การเชื่อมต่อกับบริการอัปเดตขาดหายไป โปรดลองอีกครั้ง'
  }
};

const copyClone = source => ({ ...source, progress: { ...source.progress } });
const copyZhTw = source => ({
  ...source,
  title: toZhTw(source.title),
  titleFallback: toZhTw(source.titleFallback),
  desc: toZhTw(source.desc),
  details: toZhTw(source.details),
  close: toZhTw(source.close),
  copyDiag: toZhTw(source.copyDiag),
  copiedDiag: toZhTw(source.copiedDiag),
  checkUpdate: toZhTw(source.checkUpdate),
  checkingUpdate: toZhTw(source.checkingUpdate),
  installUpdate: toZhTw(source.installUpdate),
  installUpdateEmpty: toZhTw(source.installUpdateEmpty),
  updating: toZhTw(source.updating),
  openDownload: toZhTw(source.openDownload),
  upToDateCompat: toZhTw(source.upToDateCompat),
  available: toZhTw(source.available),
  availableEmpty: toZhTw(source.availableEmpty),
  checkFailed: toZhTw(source.checkFailed),
  rateLimited: toZhTw(source.rateLimited),
  noRelease: toZhTw(source.noRelease),
  pollDisconnected: toZhTw(source.pollDisconnected),
  progress: Object.fromEntries(Object.entries(source.progress).map(([key, value]) => [key, toZhTw(value)]))
});

const ZH_TW_COPY = copyZhTw(ZH_CN_COPY);

function localizedPackCopy(language) {
  const sidecar = getLocalePack(language)?.sidecar;
  const extra = COMPAT_EXTRA_COPY[language];
  if (!sidecar || !extra) return null;
  const pick = key => (typeof sidecar[key] === 'string' && sidecar[key].trim() ? sidecar[key] : EN_COPY[key]);
  const progress = sidecar.progress && typeof sidecar.progress === 'object' ? sidecar.progress : {};
  const progressText = key => (typeof progress[key] === 'string' && progress[key].trim() ? progress[key] : EN_COPY.progress[key]);
  return {
    title: extra.title,
    titleFallback: extra.titleFallback,
    desc: extra.desc,
    details: extra.details || EN_COPY.details,
    close: extra.close,
    copyDiag: pick('copyDiag'),
    copiedDiag: pick('copiedDiag'),
    checkUpdate: pick('checkUpdate'),
    checkingUpdate: pick('checkingUpdate'),
    installUpdate: pick('installUpdate'),
    installUpdateEmpty: pick('installUpdateEmpty'),
    updating: pick('updating'),
    openDownload: pick('openDownload'),
    upToDateCompat: pick('upToDateCompat'),
    available: pick('available'),
    availableEmpty: pick('availableEmpty'),
    checkFailed: pick('checkFailed'),
    rateLimited: pick('rateLimited'),
    noRelease: pick('noRelease'),
    pollDisconnected: extra.pollDisconnected || EN_COPY.pollDisconnected,
    progress: {
      preparing: progressText('preparing'),
      downloading: progressText('downloading'),
      verifying: progressText('verifying'),
      installing: progressText('installing'),
      completed: progressText('completed'),
      'rolled-back': progressText('rolled-back'),
      failed: progressText('failed')
    }
  };
}

export function buildCompatNoticeCopy(language) {
  if (language === 'zh-TW') return copyClone(ZH_TW_COPY);
  if (language === 'zh-CN') return copyClone(ZH_CN_COPY);
  if (language === 'en') return copyClone(EN_COPY);
  return copyClone(localizedPackCopy(language) || EN_COPY);
}

function attachLocalizedCopy(payload) {
  if (!payload || typeof payload !== 'object') return payload === undefined ? null : payload;
  if (payload.copy && typeof payload.copy === 'object' && typeof payload.copy.desc === 'string') return payload;
  const language = typeof payload.language === 'string' && payload.language
    ? payload.language
    : (typeof payload.lang === 'string' && payload.lang ? payload.lang : 'en');
  return { ...payload, copy: buildCompatNoticeCopy(language) };
}

// Serialized into the renderer. Keep this function self-contained and free of
// React, router, or native binding dependencies so it works when the main app fails to boot.
function createCompatNoticeRuntime(INITIAL_COPY) {
  const fallbackCopy = INITIAL_COPY && typeof INITIAL_COPY === 'object' ? INITIAL_COPY : {};
  const MAX_STATUS_POLL_FAILURES = 10;
  const pluginVersionFallback = '';
  const state = {
    pluginVersion: pluginVersionFallback,
    clientVersion: '',
    compatibilityError: '',
    language: 'en',
    updateCheck: null,
    updateState: null,
    checkResult: null,
    checkResultAt: 0,
    installState: null,
    checking: false,
    installBusy: false,
    copyDiagLabel: 'copyDiag',
    detailsOpen: false,
    copyOverride: null
  };
  let disposed = false;
  let mounted = false;
  let hostEl = null;
  let els = null;
  let lastRenderKey = '';
  let pollTimer = null;
  let statusPollInFlight = false;
  let statusPollFailures = 0;
  let copyResetTimer = null;
  let requestSeq = -Math.floor(Math.random() * 1e9 + 1);
  const pending = new Map();
  const chunks = new Map();
  let prevReceive = null;
  let prevReceiveChunk = null;
  let installedReceive = false;
  let installedReceiveChunk = false;
  let controller = null;

  const HOST_STYLE = 'position:fixed;right:20px;bottom:20px;z-index:9150;width:416px;max-width:calc(100vw - 36px);padding:16px;border-radius:14px;border:1px solid color-mix(in srgb,var(--border, rgba(127,127,127,0.28)) 90%,transparent);background:var(--card, #1e1e1e);color:var(--foreground, #f3f4f6);box-shadow:0 12px 32px rgba(0,0,0,.14),0 2px 6px rgba(0,0,0,.06);display:flex;flex-direction:column;gap:12px;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-size:12px;-webkit-font-smoothing:antialiased;-webkit-app-region:no-drag;app-region:no-drag;--agy-compat-muted:var(--muted-foreground, #9ca3af);--agy-compat-secondary:var(--secondary, rgba(127,127,127,0.16));--agy-compat-primary:var(--primary, #2563eb);--agy-compat-primary-fg:var(--primary-foreground, #ffffff);--agy-compat-error:var(--error, #dc2626);--agy-compat-success:var(--success, #16a34a)';
  const HEAD_STYLE = 'display:flex;align-items:flex-start;justify-content:space-between;gap:10px';
  const HEAD_LEFT_STYLE = 'display:flex;align-items:flex-start;gap:10px;min-width:0;flex:1';
  const BADGE_STYLE = 'display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:8px;flex:none;margin-top:1px;background:color-mix(in srgb,var(--error, #dc2626) 12%,transparent)';
  const DOT_STYLE = 'width:8px;height:8px;border-radius:9999px;flex:none;background:var(--error, #dc2626)';
  const TITLE_COL_STYLE = 'display:flex;flex-direction:column;gap:5px;min-width:0;flex:1';
  const TITLE_STYLE = 'font-weight:var(--agy-fw-semibold,600);font-size:13.5px;line-height:1.3;letter-spacing:-0.01em;color:var(--foreground, #f3f4f6);white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
  const META_ROW_STYLE = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-variant-numeric:tabular-nums';
  const META_CHIP_STYLE = 'display:inline-flex;align-items:center;padding:1px 7px;border-radius:5px;background:color-mix(in srgb,var(--secondary, rgba(127,127,127,0.16)) 80%,transparent);color:var(--muted-foreground, #9ca3af);font-size:11px;line-height:1.45;font-weight:500;white-space:nowrap';
  const CLOSE_BTN_STYLE = 'display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;margin:-2px -4px 0 0;border-radius:7px;border:1px solid transparent;background:transparent;color:var(--muted-foreground, #9ca3af);cursor:pointer;font:inherit;font-size:16px;line-height:1;flex:none';
  const DESC_STYLE = 'margin:0;font-size:12px;line-height:1.5;color:var(--muted-foreground, #9ca3af);word-break:break-word';
  const FEEDBACK_BASE_STYLE = 'padding:8px 10px;border-radius:9px;font-size:12px;line-height:1.45;font-weight:500;word-break:break-word';
  const DIAG_WRAP_STYLE = 'border-radius:9px;border:1px solid color-mix(in srgb,var(--border, rgba(127,127,127,0.28)) 65%,transparent);background:color-mix(in srgb,var(--secondary, rgba(127,127,127,0.16)) 45%,transparent);overflow:hidden';
  const DIAG_BAR_STYLE = 'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px';
  const DIAG_TOGGLE_STYLE = 'display:inline-flex;align-items:center;gap:5px;padding:0;border:none;background:transparent;color:var(--muted-foreground, #9ca3af);cursor:pointer;font:inherit;font-size:11.5px;font-weight:500;line-height:1.4;white-space:nowrap';
  const ERROR_BOX_STYLE = 'padding:7px 10px;border-top:1px solid color-mix(in srgb,var(--border, rgba(127,127,127,0.28)) 55%,transparent);color:var(--muted-foreground, #9ca3af);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:1.45;word-break:break-word;white-space:pre-wrap;max-height:88px;overflow:auto';
  const ACTIONS_STYLE = 'display:flex;align-items:center;justify-content:flex-end;gap:8px;padding-top:10px;border-top:1px solid color-mix(in srgb,var(--border, rgba(127,127,127,0.28)) 65%,transparent)';
  const BTN_PRIMARY_STYLE = 'display:inline-flex;align-items:center;justify-content:center;height:30px;padding:0 13px;border-radius:8px;border:1px solid transparent;background:var(--primary, #2563eb);color:var(--primary-foreground, #ffffff);cursor:pointer;font:inherit;font-size:12px;font-weight:var(--agy-fw-medium,500);line-height:1;white-space:nowrap';
  const BTN_SECONDARY_STYLE = 'display:inline-flex;align-items:center;justify-content:center;height:30px;padding:0 12px;border-radius:8px;border:1px solid color-mix(in srgb,var(--border, rgba(127,127,127,0.28)) 90%,transparent);background:color-mix(in srgb,var(--secondary, rgba(127,127,127,0.16)) 70%,transparent);color:var(--foreground, #f3f4f6);cursor:pointer;font:inherit;font-size:12px;font-weight:var(--agy-fw-medium,500);line-height:1;white-space:nowrap';
  const BTN_GHOST_STYLE = 'display:inline-flex;align-items:center;justify-content:center;padding:2px 6px;border-radius:6px;border:1px solid transparent;background:transparent;color:var(--muted-foreground, #9ca3af);cursor:pointer;font:inherit;font-size:11.5px;font-weight:500;line-height:1.4;white-space:nowrap';

  function getWindow() {
    return typeof window !== 'undefined' && window ? window : null;
  }
  function getBody() {
    if (typeof document === 'undefined' || !document) return null;
    return document.body || null;
  }
  function setTimer(fn, ms, repeat) {
    try {
      if (repeat) {
        if (typeof setInterval !== 'function') return null;
        const id = setInterval(fn, ms);
        try { if (id && typeof id.unref === 'function') id.unref(); } catch {}
        return id;
      }
      if (typeof setTimeout !== 'function') return null;
      const id = setTimeout(fn, ms);
      try { if (id && typeof id.unref === 'function') id.unref(); } catch {}
      return id;
    } catch {
      return null;
    }
  }
  function clearTimer(id, repeat) {
    if (id === null || id === undefined) return;
    try {
      if (repeat) {
        if (typeof clearInterval === 'function') clearInterval(id);
      } else if (typeof clearTimeout === 'function') {
        clearTimeout(id);
      }
    } catch {}
  }

  function applyStyle(el, style) {
    if (!el) return;
    const text = String(style || '');
    if (typeof el.setAttribute === 'function') el.setAttribute('style', text);
    const st = el.style;
    if (!st || typeof st !== 'object') return;
    try { st.display = ''; st.cssText = text; } catch {}
    for (const part of text.split(';')) {
      const idx = part.indexOf(':');
      if (idx <= 0) continue;
      const prop = part.slice(0, idx).trim();
      const value = part.slice(idx + 1).trim();
      if (!prop || !value || prop.charAt(0) === '-') continue;
      const camel = prop.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      try { st[camel] = value; } catch {}
    }
  }
  function createEl(tag, style, attrs) {
    const el = document.createElement(tag);
    if (style) applyStyle(el, style);
    if (attrs) {
      for (const key of Object.keys(attrs)) {
        if (typeof el.setAttribute === 'function') el.setAttribute(key, attrs[key]);
      }
    }
    return el;
  }
  function clearChildren(node) {
    if (!node) return;
    try {
      if (node.firstChild && typeof node.removeChild === 'function') {
        while (node.firstChild) node.removeChild(node.firstChild);
        return;
      }
    } catch {}
    try {
      if ('textContent' in node) node.textContent = '';
    } catch {}
    try {
      if (Array.isArray(node.childNodes)) node.childNodes.length = 0;
    } catch {}
    try {
      if (Array.isArray(node.children)) node.children.length = 0;
    } catch {}
  }

  function copyFor() {
    if (!state.copyOverride) return fallbackCopy;
    return {
      ...fallbackCopy,
      ...state.copyOverride,
      progress: { ...(fallbackCopy.progress || {}), ...(state.copyOverride.progress || {}) }
    };
  }
  function formatText(template, vars) {
    let out = String(template === undefined || template === null ? '' : template);
    if (vars) {
      for (const key of Object.keys(vars)) {
        out = out.split('{' + key + '}').join(String(vars[key]));
      }
    }
    return out;
  }
  function parseVersion(value) {
    if (typeof value !== 'string') return null;
    const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(value.trim());
    if (match && match[4] && match[4].split('.').some(id => /^0\d+$/.test(id))) return null;
    return match;
  }
  function compareNumeric(a, b) {
    if (a.length !== b.length) return a.length > b.length ? 1 : -1;
    return a === b ? 0 : (a > b ? 1 : -1);
  }
  function compareVersions(a, b) {
    const x = parseVersion(a);
    const y = parseVersion(b);
    if (!x || !y) return null;
    for (let i = 1; i <= 3; i++) {
      const order = compareNumeric(x[i], y[i]);
      if (order) return order;
    }
    if (!x[4] && !y[4]) return 0;
    if (!x[4]) return 1;
    if (!y[4]) return -1;
    const left = x[4].split('.');
    const right = y[4].split('.');
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
      if (left[i] === undefined) return -1;
      if (right[i] === undefined) return 1;
      if (left[i] === right[i]) continue;
      const ln = /^\d+$/.test(left[i]);
      const rn = /^\d+$/.test(right[i]);
      if (ln && rn) return compareNumeric(left[i], right[i]);
      if (ln !== rn) return ln ? -1 : 1;
      return left[i] > right[i] ? 1 : -1;
    }
    return 0;
  }
  function isNewerVersion(candidate, base) {
    const cleanCandidate = String(candidate || '').trim();
    const cleanBase = String(base || '').trim();
    if (!cleanCandidate || !cleanBase) return false;
    return compareVersions(cleanCandidate, cleanBase) === 1;
  }

  function normalizeAvailable(info) {
    if (!info || typeof info !== 'object') return null;
    if (info.status !== 'available') return null;
    const version = String(info.version || '').trim();
    if (!version || !isNewerVersion(version, state.pluginVersion)) return null;
    return {
      status: 'available',
      version,
      canInstall: info.canInstall === true,
      releaseUrl: typeof info.releaseUrl === 'string' ? info.releaseUrl : ''
    };
  }
  function currentAvailable() {
    if (state.checkResult && typeof state.checkResult === 'object') {
      if (state.checkResult.status === 'available') return normalizeAvailable(state.checkResult);
      if (state.checkResult.suppressAvailable === true) return null;
    }
    const fromSnap = normalizeAvailable(state.updateCheck);
    if (fromSnap) return fromSnap;
    const targetSources = [state.installState, state.updateState];
    for (const src of targetSources) {
      if (!src || typeof src !== 'object') continue;
      const version = String(src.version || '').trim();
      if (!isNewerVersion(version, state.pluginVersion)) continue;
      const snap = state.updateCheck && typeof state.updateCheck === 'object' ? state.updateCheck : {};
      const sameSnapVersion = String(snap.version || '').trim() === version;
      return {
        status: 'available',
        version,
        canInstall: sameSnapVersion && snap.canInstall === true,
        releaseUrl: typeof snap.releaseUrl === 'string' ? snap.releaseUrl : ''
      };
    }
    return null;
  }
  function currentAvailableVersion() {
    const avail = currentAvailable();
    if (avail && avail.version) return avail.version;
    const fromSnap = normalizeAvailable(state.updateCheck);
    if (fromSnap) return fromSnap.version;
    if (state.checkResult && typeof state.checkResult === 'object') {
      const version = String(state.checkResult.version || '').trim();
      if (state.checkResult.status === 'available' && isNewerVersion(version, state.pluginVersion)) return version;
    }
    for (const src of [state.installState, state.updateState]) {
      if (!src || typeof src !== 'object') continue;
      const version = String(src.version || '').trim();
      if (isNewerVersion(version, state.pluginVersion)) return version;
    }
    return '';
  }
  function safeHttpsUrl(raw) {
    const value = String(raw || '').trim();
    if (!value) return '';
    if (typeof URL === 'function') {
      try {
        const parsed = new URL(value);
        return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? parsed.href : '';
      } catch {
        return '';
      }
    }
    if (!/^https:\/\//i.test(value)) return '';
    const authority = value.replace(/^https:\/\//i, '').split(/[/?#]/, 1)[0];
    if (!authority || authority.includes('@')) return '';
    return value;
  }
  function openExternalUrl(url) {
    const safeUrl = safeHttpsUrl(url);
    if (!safeUrl) return;
    const win = getWindow();
    const openViaWindow = () => {
      try {
        if (win && typeof win.open === 'function') win.open(safeUrl, '_blank', 'noopener,noreferrer');
      } catch {}
    };
    const native = globalThis.electronNative;
    if (native && typeof native.openExternal === 'function') {
      try {
        const result = native.openExternal(safeUrl);
        if (result && typeof result.then === 'function') {
          result.catch(() => { openViaWindow(); });
        }
        return;
      } catch {}
    }
    openViaWindow();
  }

  function isRateLimitedPayload(reply, error) {
    const text = String((reply && reply.error) || (error && error.message) || '');
    return Boolean(
      (reply && (reply.code === 'RATE_LIMITED' || reply.errorCode === 'RATE_LIMITED' || reply.status === 'rate-limited')) ||
      (error && error.code === 'RATE_LIMITED') ||
      /检查次数过多|rate[\s-]*limit|too many checks/i.test(text)
    );
  }
  function isVersionChangedPayload(reply, error) {
    const text = String((reply && reply.error) || (error && error.message) || '');
    return Boolean(
      (reply && (reply.code === 'VERSION_CHANGED' || reply.errorCode === 'VERSION_CHANGED' || (reply.status === 'failed' && /版本信息已变化/.test(text)))) ||
      /版本信息已变化/.test(text)
    );
  }
  function normalizeCheckReply(reply) {
    if (!reply || typeof reply !== 'object') return { status: 'error' };
    if (isRateLimitedPayload(reply, null)) return { ...reply, status: 'rate-limited', suppressAvailable: true };
    const status = String(reply.status || '');
    if (status === 'available') {
      const version = String(reply.version || '').trim();
      if (version && isNewerVersion(version, state.pluginVersion)) {
        return {
          ...reply,
          status: 'available',
          version,
          canInstall: reply.canInstall === true,
          releaseUrl: typeof reply.releaseUrl === 'string' ? reply.releaseUrl : ''
        };
      }
      return { ...reply, status: 'current', suppressAvailable: true };
    }
    if (status === 'current') return { ...reply, status: 'current', suppressAvailable: true };
    if (status === 'no-release') return { ...reply, status: 'no-release', suppressAvailable: true };
    if (status === 'error' || status === 'idle' || !status || reply.error) return { ...reply, status: 'error', suppressAvailable: true };
    return { ...reply, status: 'error', suppressAvailable: true };
  }

  function stateRank(status) {
    return { preparing: 1, downloading: 2, verifying: 3, installing: 4 }[status] || 0;
  }
  function isInProgressStatus(status) {
    return ['preparing', 'downloading', 'verifying', 'installing'].includes(status);
  }
  function isInstallBusy() {
    const status = state.installState && typeof state.installState === 'object' ? state.installState.status : '';
    return Boolean(state.installBusy || isInProgressStatus(status));
  }
  function stopStatusPoll() {
    if (pollTimer !== null) {
      clearTimer(pollTimer, true);
      pollTimer = null;
    }
    statusPollFailures = 0;
  }
  function startStatusPoll() {
    if (disposed) return;
    if (pollTimer !== null) return;
    if (typeof setInterval !== 'function' || typeof globalThis.__agyPowertoolsHost !== 'function') return;
    statusPollFailures = 0;
    pollTimer = setTimer(() => { void pollStatus(); }, 900, true);
    if (pollTimer !== null) void pollStatus();
  }
  function applyStatusReply(reply) {
    if (!reply || typeof reply !== 'object') return false;
    const status = String(reply.status || '');
    const version = String(reply.version || (state.installState && state.installState.version) || '');
    if (status === 'completed') {
      stopStatusPoll();
      state.installBusy = false;
      state.installState = { status: 'completed', version, error: '' };
      render();
      return true;
    }
    if (status === 'failed' || status === 'rolled-back') {
      stopStatusPoll();
      state.installBusy = false;
      state.installState = { status, version, error: String(reply.error || '') };
      render();
      return true;
    }
    if (isInProgressStatus(status)) {
      state.installBusy = true;
      state.installState = { status, version, error: String(reply.error || '') };
      render();
      return true;
    }
    if (status === 'idle') {
      stopStatusPoll();
      state.installBusy = false;
      if (state.installState && isInProgressStatus(state.installState.status)) state.installState = null;
      render();
      return true;
    }
    return false;
  }
  async function pollStatus() {
    if (disposed || statusPollInFlight) return;
    statusPollInFlight = true;
    let failed = false;
    try {
      const reply = await callHost('update.status', {}, 12000);
      if (disposed) return;
      if (applyStatusReply(reply)) {
        statusPollFailures = 0;
      } else {
        failed = true;
      }
    } catch {
      failed = true;
    } finally {
      statusPollInFlight = false;
    }
    if (failed && !disposed) {
      statusPollFailures += 1;
      if (statusPollFailures >= MAX_STATUS_POLL_FAILURES) {
        stopStatusPoll();
        state.installBusy = false;
        const prevVersion = (state.installState && state.installState.version) || currentAvailableVersion() || '';
        state.installState = { status: 'failed', version: prevVersion, error: '', disconnected: true };
        render();
      }
    }
  }

  function applyHostUpdateState(incoming) {
    if (!incoming || typeof incoming !== 'object') return;
    const status = String(incoming.status || '');
    const version = String(incoming.version || '');
    if (!status || status === 'idle') return;
    const inProgress = isInProgressStatus(status);
    const terminal = status === 'completed' || status === 'failed' || status === 'rolled-back';
    if (!inProgress && !terminal) return;
    if (version && state.pluginVersion && !isNewerVersion(version, state.pluginVersion)) return;
    const cur = state.installState && typeof state.installState === 'object' ? state.installState : null;
    const curStatus = cur ? String(cur.status || '') : '';
    const curVersion = cur ? String(cur.version || '') : '';
    if (cur && curVersion && version && curVersion !== version && !isNewerVersion(version, curVersion)) return;
    if (inProgress) {
      if (curStatus === 'completed') return;
      if (isInProgressStatus(curStatus) && stateRank(status) < stateRank(curStatus)) return;
      state.checkResult = null;
      state.checkResultAt = 0;
      state.installBusy = true;
      state.installState = { status, version: version || curVersion || '', error: String(incoming.error || '') };
      startStatusPoll();
      return;
    }
    if (curStatus === 'completed' && status !== 'completed') return;
    stopStatusPoll();
    state.installBusy = false;
    state.installState = { status, version: version || curVersion || '', error: String(incoming.error || '') };
  }

  function installReceivers() {
    if (!installedReceive) {
      prevReceive = globalThis.__agyPowertoolsReceive;
      installedReceive = true;
      globalThis.__agyPowertoolsReceive = receive;
    }
    if (!installedReceiveChunk) {
      prevReceiveChunk = globalThis.__agyPowertoolsReceiveChunk;
      installedReceiveChunk = true;
      globalThis.__agyPowertoolsReceiveChunk = receiveChunk;
    }
  }
  function restoreReceivers() {
    if (installedReceive) {
      if (globalThis.__agyPowertoolsReceive === receive) {
        if (typeof prevReceive === 'function') globalThis.__agyPowertoolsReceive = prevReceive;
        else { try { delete globalThis.__agyPowertoolsReceive; } catch { globalThis.__agyPowertoolsReceive = undefined; } }
      }
      installedReceive = false;
    }
    if (installedReceiveChunk) {
      if (globalThis.__agyPowertoolsReceiveChunk === receiveChunk) {
        if (typeof prevReceiveChunk === 'function') globalThis.__agyPowertoolsReceiveChunk = prevReceiveChunk;
        else { try { delete globalThis.__agyPowertoolsReceiveChunk; } catch { globalThis.__agyPowertoolsReceiveChunk = undefined; } }
      }
      installedReceiveChunk = false;
    }
  }
  function settleReply(id, payload) {
    const entry = pending.get(id);
    if (!entry) return false;
    clearTimer(entry.timer, false);
    pending.delete(id);
    chunks.delete(id);
    entry.resolve(payload);
    return true;
  }
  function receive(id, payload) {
    if (settleReply(id, payload)) return;
    if (typeof prevReceive === 'function') {
      try { prevReceive(id, payload); } catch {}
    }
  }
  function receiveChunk(id, index, total, chunk) {
    const entry = pending.get(id);
    if (!entry) {
      chunks.delete(id);
      if (typeof prevReceiveChunk === 'function') {
        try { return prevReceiveChunk(id, index, total, chunk); } catch { return 'abort'; }
      }
      return 'abort';
    }
    if (index < 0) {
      chunks.delete(id);
      clearTimer(entry.timer, false);
      pending.delete(id);
      entry.reject(new Error('chunk aborted'));
      return 'abort';
    }
    if (!Number.isInteger(index) || !Number.isInteger(total) || total <= 0 || total > 512 || index >= total || typeof chunk !== 'string') {
      chunks.delete(id);
      clearTimer(entry.timer, false);
      pending.delete(id);
      entry.reject(new Error('invalid chunk'));
      return 'abort';
    }
    let slot = chunks.get(id);
    if (!slot || slot.total !== total) {
      slot = { total, received: 0, parts: new Array(total) };
      chunks.set(id, slot);
    }
    if (slot.parts[index] === undefined) slot.received += 1;
    slot.parts[index] = chunk;
    if (slot.received < total) return 'ok';
    chunks.delete(id);
    let parsed;
    try {
      parsed = JSON.parse(slot.parts.join(''));
    } catch {
      clearTimer(entry.timer, false);
      pending.delete(id);
      entry.reject(new Error('invalid chunk payload'));
      return 'abort';
    }
    settleReply(id, parsed);
    return 'ok';
  }
  function callHost(method, fields, timeoutMs) {
    return new Promise((resolve, reject) => {
      if (disposed) { reject(new Error('disposed')); return; }
      if (typeof globalThis.__agyPowertoolsHost !== 'function') { reject(new Error('host unavailable')); return; }
      if (globalThis.__agyPowertoolsReceive !== receive) {
        const current = globalThis.__agyPowertoolsReceive;
        if (typeof current !== 'function' || current === prevReceive) {
          globalThis.__agyPowertoolsReceive = receive;
          installedReceive = true;
        }
      }
      if (globalThis.__agyPowertoolsReceiveChunk !== receiveChunk) {
        const currentChunk = globalThis.__agyPowertoolsReceiveChunk;
        if (typeof currentChunk !== 'function' || currentChunk === prevReceiveChunk) {
          globalThis.__agyPowertoolsReceiveChunk = receiveChunk;
          installedReceiveChunk = true;
        }
      }
      const id = --requestSeq;
      const entry = { resolve, reject, timer: null };
      const ms = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 15000;
      entry.timer = setTimer(() => {
        if (pending.get(id) === entry) {
          pending.delete(id);
          chunks.delete(id);
          reject(new Error(method + ' timeout'));
        }
      }, ms, false);
      pending.set(id, entry);
      try {
        globalThis.__agyPowertoolsHost(JSON.stringify({ id, method, ...fields }));
      } catch (error) {
        if (pending.get(id) === entry) {
          clearTimer(entry.timer, false);
          pending.delete(id);
          reject(error);
        }
      }
    });
  }

  function feedbackInfo(copy) {
    const st = state.installState;
    if (st && typeof st === 'object') {
      const status = String(st.status || '');
      const progress = copy.progress || {};
      if (isInProgressStatus(status)) {
        return { text: progress[status] || copy.updating || '', kind: status };
      }
      if (status === 'completed') {
        return { text: progress.completed || '', kind: 'completed' };
      }
      if (status === 'failed' || status === 'rolled-back') {
        const base = progress[status] || progress.failed || '';
        const detail = st.disconnected ? (copy.pollDisconnected || '') : (st.error ? String(st.error) : '');
        return { text: detail ? base + ' (' + detail + ')' : base, kind: status };
      }
    }
    if (state.checking) return { text: copy.checkingUpdate || '', kind: 'checking' };
    const cr = state.checkResult;
    if (cr && typeof cr === 'object') {
      switch (cr.status) {
        case 'available': {
          const version = String(cr.version || '');
          return {
            text: version ? formatText(copy.available || copy.availableEmpty || '', { version }) : (copy.availableEmpty || ''),
            kind: 'available'
          };
        }
        case 'rate-limited':
          return { text: copy.rateLimited || '', kind: 'rate-limited' };
        case 'no-release':
          return { text: copy.noRelease || '', kind: 'no-release' };
        case 'current':
          return { text: copy.upToDateCompat || '', kind: 'current' };
        default:
          return { text: copy.checkFailed || '', kind: 'error' };
      }
    }
    const uc = state.updateCheck;
    if (uc && typeof uc === 'object') {
      const avail = normalizeAvailable(uc);
      if (avail) {
        return {
          text: formatText(copy.available || copy.availableEmpty || '', { version: avail.version }),
          kind: 'available'
        };
      }
      if (uc.status === 'rate-limited') return { text: copy.rateLimited || '', kind: 'rate-limited' };
      if (uc.status === 'no-release') return { text: copy.noRelease || '', kind: 'no-release' };
      if (uc.status === 'error') return { text: copy.checkFailed || '', kind: 'error' };
      if (uc.status === 'current' || (Number(uc.checkedAtMs) > 0 && uc.status !== 'idle')) {
        return { text: copy.upToDateCompat || '', kind: 'current' };
      }
    }
    return { text: '', kind: '' };
  }
  function dotColorValue() {
    const status = state.installState && typeof state.installState === 'object' ? state.installState.status : '';
    if (status === 'completed') return 'var(--success, #16a34a)';
    if (isInProgressStatus(status)) return 'var(--warning, #f59e0b)';
    return 'var(--error, #dc2626)';
  }
  function titleText(copy) {
    const clientVersion = String(state.clientVersion || '').trim();
    const pluginVersion = String(state.pluginVersion || '').trim();
    const template = clientVersion
      ? (copy.title || copy.titleFallback || '')
      : (copy.titleFallback || copy.title || '');
    return formatText(template, { clientVersion, pluginVersion });
  }

  function feedbackStyleFor(kind) {
    if (kind === 'available') {
      return FEEDBACK_BASE_STYLE + ';background:color-mix(in srgb,var(--primary, #2563eb) 9%,transparent);border:1px solid color-mix(in srgb,var(--primary, #2563eb) 22%,transparent);color:var(--foreground, #f3f4f6)';
    }
    if (kind === 'completed') {
      return FEEDBACK_BASE_STYLE + ';background:color-mix(in srgb,var(--success, #16a34a) 10%,transparent);border:1px solid color-mix(in srgb,var(--success, #16a34a) 24%,transparent);color:var(--foreground, #f3f4f6)';
    }
    if (kind === 'failed' || kind === 'rolled-back' || kind === 'error' || kind === 'rate-limited') {
      return FEEDBACK_BASE_STYLE + ';background:color-mix(in srgb,var(--error, #dc2626) 9%,transparent);border:1px solid color-mix(in srgb,var(--error, #dc2626) 22%,transparent);color:var(--foreground, #f3f4f6)';
    }
    if (kind === 'checking' || isInProgressStatus(kind)) {
      return FEEDBACK_BASE_STYLE + ';background:color-mix(in srgb,var(--warning, #f59e0b) 10%,transparent);border:1px solid color-mix(in srgb,var(--warning, #f59e0b) 24%,transparent);color:var(--foreground, #f3f4f6)';
    }
    return FEEDBACK_BASE_STYLE + ';background:color-mix(in srgb,var(--secondary, rgba(127,127,127,0.16)) 65%,transparent);border:1px solid color-mix(in srgb,var(--border, rgba(127,127,127,0.28)) 65%,transparent);color:var(--muted-foreground, #9ca3af)';
  }

  function buildDom() {
    const host = createEl('div', HOST_STYLE, {
      'data-agy-powertools-root': 'compat-fallback-notice',
      'data-testid': 'agy-compat-fallback-notice',
      'role': 'status'
    });
    const head = createEl('div', HEAD_STYLE);
    const headLeft = createEl('div', HEAD_LEFT_STYLE);
    const badge = createEl('span', BADGE_STYLE);
    const dot = createEl('span', DOT_STYLE);
    badge.appendChild(dot);
    const titleCol = createEl('div', TITLE_COL_STYLE);
    const title = createEl('span', TITLE_STYLE, { 'data-testid': 'agy-compat-notice-title' });
    const metaRow = createEl('div', META_ROW_STYLE, { 'data-testid': 'agy-compat-notice-meta' });
    titleCol.appendChild(title);
    titleCol.appendChild(metaRow);
    headLeft.appendChild(badge);
    headLeft.appendChild(titleCol);
    const closeBtn = createEl('button', CLOSE_BTN_STYLE, {
      type: 'button',
      'data-testid': 'agy-compat-notice-close'
    });
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => { dismiss(); });
    head.appendChild(headLeft);
    head.appendChild(closeBtn);
    const desc = createEl('p', DESC_STYLE, { 'data-testid': 'agy-compat-notice-desc' });
    const feedback = createEl('div', FEEDBACK_BASE_STYLE, { 'data-testid': 'agy-compat-notice-feedback' });
    const diagWrap = createEl('div', DIAG_WRAP_STYLE, { 'data-testid': 'agy-compat-notice-diag' });
    const diagBar = createEl('div', DIAG_BAR_STYLE);
    const diagToggle = createEl('button', DIAG_TOGGLE_STYLE, {
      type: 'button',
      'data-testid': 'agy-compat-notice-diag-toggle',
      'aria-expanded': 'false'
    });
    diagToggle.addEventListener('click', () => {
      state.detailsOpen = !state.detailsOpen;
      render();
    });
    const copyBtn = makeButton('', 'ghost', 'agy-compat-notice-copy-diag', () => { void copyDiagnostic(); }, false);
    diagBar.appendChild(diagToggle);
    diagBar.appendChild(copyBtn);
    const errorBox = createEl('div', ERROR_BOX_STYLE, { 'data-testid': 'agy-compat-notice-error' });
    diagWrap.appendChild(diagBar);
    diagWrap.appendChild(errorBox);
    const actions = createEl('div', ACTIONS_STYLE, { 'data-testid': 'agy-compat-notice-actions' });
    host.appendChild(head);
    host.appendChild(desc);
    host.appendChild(feedback);
    host.appendChild(diagWrap);
    host.appendChild(actions);
    return { host, badge, dot, title, metaRow, closeBtn, desc, feedback, diagWrap, diagToggle, copyBtn, errorBox, actions };
  }
  function ensureMounted() {
    if (disposed) return false;
    if (!els) els = buildDom();
    const body = getBody();
    if (!body || typeof body.appendChild !== 'function') return false;
    const parent = els.host.parentNode || els.host.parentElement;
    if (parent !== body) {
      if (parent && typeof parent.removeChild === 'function') {
        try { parent.removeChild(els.host); } catch {}
      }
      body.appendChild(els.host);
    }
    hostEl = els.host;
    mounted = true;
    return true;
  }
  function detachHost() {
    if (hostEl) {
      const parent = hostEl.parentNode || hostEl.parentElement;
      try {
        if (parent && typeof parent.removeChild === 'function') parent.removeChild(hostEl);
        else if (typeof hostEl.remove === 'function') hostEl.remove();
      } catch {}
    }
    mounted = false;
    lastRenderKey = '';
  }
  function makeButton(label, variant, testId, onClick, disabled) {
    const baseStyle = variant === 'primary' ? BTN_PRIMARY_STYLE : (variant === 'secondary' ? BTN_SECONDARY_STYLE : BTN_GHOST_STYLE);
    const btn = createEl('button', disabled ? baseStyle + ';opacity:.6;cursor:default' : baseStyle, {
      type: 'button',
      'data-testid': testId
    });
    btn.textContent = label;
    btn.disabled = Boolean(disabled);
    if (disabled) {
      if (typeof btn.setAttribute === 'function') btn.setAttribute('disabled', '');
    } else if (typeof btn.removeAttribute === 'function') {
      btn.removeAttribute('disabled');
    }
    btn.addEventListener('click', onClick);
    return btn;
  }
  function render() {
    if (disposed || !mounted || !els) return false;
    const copy = copyFor(state.language);
    const feedback = feedbackInfo(copy);
    const avail = currentAvailable();
    const releaseUrl = (avail && avail.releaseUrl) ||
      (state.updateCheck && state.updateCheck.releaseUrl) ||
      (state.checkResult && state.checkResult.releaseUrl) || '';
    const safeRelease = safeHttpsUrl(releaseUrl);
    const installing = isInstallBusy();
    const installStatus = state.installState && state.installState.status;
    const installVisible = Boolean(avail && avail.version && avail.canInstall && installStatus !== 'completed');
    const failedInstall = installStatus === 'failed' || installStatus === 'rolled-back';
    const downloadVisible = Boolean(safeRelease && ((avail && avail.version && !avail.canInstall) || failedInstall));
    const dotColor = dotColorValue();
    const renderKey = JSON.stringify([
      state.pluginVersion,
      state.clientVersion,
      state.compatibilityError,
      state.language,
      state.checking,
      installing,
      state.copyDiagLabel,
      state.detailsOpen,
      feedback.text,
      feedback.kind,
      dotColor,
      installVisible,
      downloadVisible,
      safeRelease,
      avail && avail.version,
      avail && avail.canInstall,
      installStatus,
      state.installState && state.installState.error,
      Boolean(state.installState && state.installState.disconnected),
      copy.title,
      copy.titleFallback,
      copy.desc,
      copy.details,
      copy.close,
      copy.copyDiag,
      copy.copiedDiag,
      copy.checkUpdate,
      copy.checkingUpdate,
      copy.installUpdate,
      copy.installUpdateEmpty,
      copy.updating,
      copy.openDownload,
      copy.pollDisconnected
    ]);
    if (renderKey === lastRenderKey) return true;
    lastRenderKey = renderKey;
    applyStyle(els.badge, BADGE_STYLE.replace('var(--error, #dc2626)', dotColor));
    applyStyle(els.dot, DOT_STYLE.replace('background:var(--error, #dc2626)', 'background:' + dotColor));
    els.title.textContent = titleText(copy);
    clearChildren(els.metaRow);
    const clientVer = String(state.clientVersion || '').trim();
    const pluginVer = String(state.pluginVersion || '').trim();
    if (clientVer) {
      const chip = createEl('span', META_CHIP_STYLE);
      chip.textContent = 'Antigravity ' + clientVer;
      els.metaRow.appendChild(chip);
    }
    if (pluginVer) {
      const chip = createEl('span', META_CHIP_STYLE);
      chip.textContent = 'Powertools v' + pluginVer;
      els.metaRow.appendChild(chip);
    }
    applyStyle(els.metaRow, (clientVer || pluginVer) ? META_ROW_STYLE : META_ROW_STYLE + ';display:none');
    const closeLabel = copy.close || 'Close';
    els.closeBtn.setAttribute('aria-label', closeLabel);
    els.closeBtn.setAttribute('title', closeLabel);
    els.closeBtn.textContent = '×';
    els.desc.textContent = copy.desc || '';
    if (feedback.text) {
      els.feedback.textContent = feedback.text;
      els.feedback.hidden = false;
      applyStyle(els.feedback, feedbackStyleFor(feedback.kind));
    } else {
      els.feedback.textContent = '';
      els.feedback.hidden = true;
      applyStyle(els.feedback, FEEDBACK_BASE_STYLE + ';display:none');
    }
    const hasError = Boolean(state.compatibilityError);
    const detailsLabel = copy.details || 'Diagnostic details';
    els.diagToggle.textContent = (state.detailsOpen ? '▾ ' : '▸ ') + detailsLabel;
    els.diagToggle.setAttribute('aria-expanded', state.detailsOpen ? 'true' : 'false');
    applyStyle(els.diagToggle, hasError ? DIAG_TOGGLE_STYLE : DIAG_TOGGLE_STYLE + ';display:none');
    const copyLabel = state.copyDiagLabel === 'copiedDiag'
      ? (copy.copiedDiag || copy.copyDiag || '')
      : (copy.copyDiag || '');
    els.copyBtn.textContent = copyLabel;
    els.errorBox.textContent = state.compatibilityError || '';
    els.errorBox.hidden = !(hasError && state.detailsOpen);
    applyStyle(els.errorBox, hasError && state.detailsOpen ? ERROR_BOX_STYLE : ERROR_BOX_STYLE + ';display:none');
    clearChildren(els.actions);
    const hasPrimaryAction = installVisible || downloadVisible;
    const checkLabel = state.checking ? (copy.checkingUpdate || copy.checkUpdate || '') : (copy.checkUpdate || '');
    els.actions.appendChild(makeButton(
      checkLabel,
      hasPrimaryAction ? 'secondary' : 'primary',
      'agy-compat-notice-check',
      () => { void runCheck(); },
      state.checking || installing
    ));
    if (downloadVisible) {
      els.actions.appendChild(makeButton(
        copy.openDownload || '',
        'primary',
        'agy-compat-notice-download',
        () => { openExternalUrl(safeRelease); },
        false
      ));
    }
    if (installVisible) {
      const label = installing
        ? (copy.updating || '')
        : (formatText(copy.installUpdate || copy.installUpdateEmpty || '', { version: avail.version }) || copy.installUpdateEmpty || '');
      els.actions.appendChild(makeButton(
        label,
        'primary',
        'agy-compat-notice-install',
        () => { void runInstall(); },
        installing || state.checking
      ));
    }
    return true;
  }

  async function copyDiagnostic() {
    if (disposed) return;
    const text = 'Powertools v' + state.pluginVersion + ' / Antigravity ' + (state.clientVersion || 'unknown') + ' / ' + state.compatibilityError;
    let copied = false;
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
      try {
        await nav.clipboard.writeText(text);
        copied = true;
      } catch {}
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        if (typeof ta.setAttribute === 'function') {
          ta.setAttribute('readonly', '');
          applyStyle(ta, 'position:fixed;top:-1000px;left:-1000px;opacity:0');
        }
        const body = getBody();
        if (body && typeof body.appendChild === 'function') {
          body.appendChild(ta);
          try {
            if (typeof ta.select === 'function') ta.select();
            else if (typeof ta.setSelectionRange === 'function') ta.setSelectionRange(0, text.length);
          } catch {}
          try {
            if (typeof document.execCommand === 'function') copied = Boolean(document.execCommand('copy'));
          } catch {}
          const parent = ta.parentNode || ta.parentElement;
          if (parent && typeof parent.removeChild === 'function') {
            try { parent.removeChild(ta); } catch {}
          } else if (typeof ta.remove === 'function') {
            try { ta.remove(); } catch {}
          }
        }
      } catch {
        copied = false;
      }
    }
    if (!copied || disposed) return;
    state.copyDiagLabel = 'copiedDiag';
    if (copyResetTimer !== null) clearTimer(copyResetTimer, false);
    copyResetTimer = setTimer(() => {
      copyResetTimer = null;
      if (disposed) return;
      state.copyDiagLabel = 'copyDiag';
      render();
    }, 1600, false);
    render();
  }

  async function refreshUpdateCheck() {
    if (disposed) return;
    try {
      const reply = await callHost('update.check', { clientVersion: state.clientVersion || '' }, 20000);
      if (disposed) return;
      if (reply && typeof reply === 'object' && reply.error && !reply.status) {
        state.checkResult = isRateLimitedPayload(reply, null)
          ? { status: 'rate-limited', suppressAvailable: true, error: String(reply.error || '') }
          : { status: 'error', suppressAvailable: true, error: String(reply.error || '') };
      } else {
        state.checkResult = normalizeCheckReply(reply);
      }
      state.checkResultAt = Date.now();
    } catch (error) {
      if (disposed) return;
      state.checkResult = isRateLimitedPayload(null, error)
        ? { status: 'rate-limited', suppressAvailable: true, error: String(error && error.message || '') }
        : { status: 'error', suppressAvailable: true, error: String(error && error.message || '') };
      state.checkResultAt = Date.now();
    }
  }
  async function runCheck() {
    if (disposed || state.checking || isInstallBusy()) return;
    state.checking = true;
    state.checkResult = null;
    state.checkResultAt = 0;
    render();
    try {
      await refreshUpdateCheck();
    } finally {
      if (!disposed) {
        state.checking = false;
        render();
      }
    }
  }
  async function runInstall() {
    if (disposed) return;
    const avail = currentAvailable();
    if (!avail || !avail.canInstall || avail.status !== 'available') return;
    if (isInstallBusy() || state.checking) return;
    const targetVersion = avail.version;
    state.checkResult = null;
    state.checkResultAt = 0;
    state.installBusy = true;
    state.installState = { status: 'preparing', version: targetVersion, error: '' };
    render();
    try {
      const reply = await callHost('update.install', {
        version: targetVersion,
        clientVersion: state.clientVersion || ''
      }, 30000);
      if (disposed) return;
      if (isVersionChangedPayload(reply, null)) {
        state.installBusy = false;
        state.installState = null;
        stopStatusPoll();
        const latest = reply && typeof reply === 'object' ? reply.latest : null;
        if (latest && typeof latest === 'object') {
          const normalized = normalizeCheckReply(latest);
          if (normalized.status === 'available' || normalized.status === 'current') {
            state.checkResult = normalized;
            state.checkResultAt = Date.now();
          } else {
            await refreshUpdateCheck();
          }
        } else {
          await refreshUpdateCheck();
        }
        render();
        return;
      }
      if (isRateLimitedPayload(reply, null)) {
        state.installBusy = false;
        state.installState = null;
        stopStatusPoll();
        state.checkResult = { status: 'rate-limited', error: String(reply && reply.error || '') };
        state.checkResultAt = Date.now();
        render();
        return;
      }
      if (reply && typeof reply === 'object' && reply.error && !reply.status) {
        state.installBusy = false;
        state.installState = { status: 'failed', version: targetVersion, error: String(reply.error || '') };
        stopStatusPoll();
        render();
        return;
      }
      const status = String(reply && reply.status || '');
      const version = String(reply && reply.version || targetVersion);
      if (status === 'completed') {
        state.installBusy = false;
        state.installState = { status: 'completed', version, error: '' };
        stopStatusPoll();
        render();
        return;
      }
      if (status === 'failed' || status === 'rolled-back') {
        state.installBusy = false;
        state.installState = { status, version, error: String(reply && reply.error || '') };
        stopStatusPoll();
        render();
        return;
      }
      if (status === 'skipped') {
        state.installBusy = false;
        state.installState = null;
        stopStatusPoll();
        render();
        return;
      }
      if (isInProgressStatus(status)) {
        state.installBusy = true;
        state.installState = { status, version, error: '' };
        render();
        startStatusPoll();
        return;
      }
      state.installBusy = true;
      state.installState = { status: 'preparing', version: targetVersion, error: '' };
      render();
      startStatusPoll();
    } catch (error) {
      if (disposed) return;
      state.installBusy = false;
      if (isVersionChangedPayload(null, error)) {
        state.installState = null;
        stopStatusPoll();
        await refreshUpdateCheck();
        render();
        return;
      }
      if (isRateLimitedPayload(null, error)) {
        state.installState = null;
        stopStatusPoll();
        state.checkResult = { status: 'rate-limited', error: String(error && error.message || '') };
        state.checkResultAt = Date.now();
        render();
        return;
      }
      state.installState = { status: 'failed', version: targetVersion, error: String(error && error.message || error || '') };
      stopStatusPoll();
      render();
    }
  }

  function baseKey() {
    return state.pluginVersion + '|' + state.clientVersion + '|' + state.compatibilityError;
  }
  function dismissalRecord() {
    const dismissed = globalThis.__agyCompatNoticeDismissed;
    return dismissed && typeof dismissed === 'object' && typeof dismissed.baseKey === 'string' ? dismissed : null;
  }
  function shouldStayDismissed() {
    const dismissed = dismissalRecord();
    if (!dismissed || dismissed.baseKey !== baseKey()) return false;
    const availableVersion = currentAvailableVersion();
    const bannerDismissedVersion = state.updateCheck && typeof state.updateCheck === 'object'
      ? String(state.updateCheck.dismissedVersion || '')
      : '';
    if (availableVersion && availableVersion !== String(dismissed.availableVersion || '') && availableVersion !== bannerDismissedVersion) {
      return false;
    }
    return true;
  }
  function dismiss() {
    if (disposed) return;
    globalThis.__agyCompatNoticeDismissed = {
      baseKey: baseKey(),
      availableVersion: currentAvailableVersion()
    };
    detachHost();
  }
  function sync(payload) {
    if (disposed) return false;
    const p = payload && typeof payload === 'object' ? payload : {};
    if (typeof p.pluginVersion === 'string') state.pluginVersion = p.pluginVersion;
    else if (typeof p.version === 'string' && !state.pluginVersion) state.pluginVersion = p.version;
    if (typeof p.clientVersion === 'string') state.clientVersion = p.clientVersion;
    if (typeof p.compatibilityError === 'string') state.compatibilityError = p.compatibilityError;
    else if (typeof p.compatError === 'string') state.compatibilityError = p.compatError;
    else if (typeof p.error === 'string') state.compatibilityError = p.error;
    if (typeof p.language === 'string' && p.language) state.language = p.language;
    else if (typeof p.lang === 'string' && p.lang) state.language = p.lang;
    if (p.copy && typeof p.copy === 'object' && typeof p.copy.desc === 'string') state.copyOverride = p.copy;
    const incomingCheck = p.updateCheck && typeof p.updateCheck === 'object'
      ? p.updateCheck
      : (p.update && typeof p.update === 'object' ? p.update : null);
    if (incomingCheck) {
      state.updateCheck = incomingCheck;
      const snapshotCheckedAt = Number(incomingCheck.checkedAtMs) || 0;
      if (state.checkResult && snapshotCheckedAt > (Number(state.checkResultAt) || 0)) {
        state.checkResult = null;
        state.checkResultAt = 0;
      }
    }
    const incomingState = p.updateState && typeof p.updateState === 'object' ? p.updateState : null;
    if (incomingState) {
      state.updateState = incomingState;
      applyHostUpdateState(incomingState);
    }
    if (shouldStayDismissed()) {
      detachHost();
      return false;
    }
    if (!ensureMounted()) return false;
    render();
    return true;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    stopStatusPoll();
    if (copyResetTimer !== null) {
      clearTimer(copyResetTimer, false);
      copyResetTimer = null;
    }
    for (const [id, entry] of [...pending.entries()]) {
      clearTimer(entry.timer, false);
      try { entry.reject(new Error('disposed')); } catch {}
      pending.delete(id);
    }
    chunks.clear();
    detachHost();
    hostEl = null;
    els = null;
    restoreReceivers();
    if (globalThis.__agyCompatNotice === controller) {
      try { delete globalThis.__agyCompatNotice; } catch { globalThis.__agyCompatNotice = undefined; }
    }
  }
  function isMounted() {
    if (disposed || !mounted || !hostEl) return false;
    if (typeof hostEl.isConnected === 'boolean') return hostEl.isConnected;
    return true;
  }
  function isDismissed() {
    if (disposed) return false;
    return shouldStayDismissed();
  }

  controller = {
    sync,
    dispose,
    isMounted,
    isDismissed
  };
  installReceivers();
  return controller;
}

export function compatNoticeExpression(payload, { origin } = {}) {
  const enriched = attachLocalizedCopy(payload);
  const payloadJson = JSON.stringify(enriched === undefined ? null : enriched);
  const fallbackCopyJson = enriched && enriched.copy ? 'null' : JSON.stringify(EN_COPY);
  const originCheck = typeof origin === 'string' && origin
    ? `if (typeof location !== 'object' || !location || location.origin !== ${JSON.stringify(origin)}) return false;\n    `
    : '';
  return `(() => {
  try {
    if (typeof window === 'undefined' || !window) return false;
    ${originCheck}let winTop;
    try { winTop = window.top; } catch { return false; }
    if (winTop !== undefined && winTop !== window) return false;
    if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') return false;
    const body = document.body;
    if (!body || typeof body.appendChild !== 'function') return false;
    const PAYLOAD = ${payloadJson};
    const existing = globalThis.__agyCompatNotice;
    if (existing && typeof existing.sync === 'function' && typeof existing.dispose === 'function') {
      return existing.sync(PAYLOAD);
    }
    const createCompatNotice = ${createCompatNoticeRuntime.toString()};
    const notice = createCompatNotice((PAYLOAD && PAYLOAD.copy) || ${fallbackCopyJson});
    globalThis.__agyCompatNotice = notice;
    try {
      return notice.sync(PAYLOAD);
    } catch (error) {
      try { notice.dispose(); } catch {}
      return false;
    }
  } catch (error) {
    return false;
  }
})()`;
}

export function compatNoticeSyncExpression(payload, { origin } = {}) {
  const enriched = attachLocalizedCopy(payload);
  const payloadJson = JSON.stringify(enriched === undefined ? null : enriched);
  const originCheck = typeof origin === 'string' && origin
    ? `if (typeof location !== 'object' || !location || location.origin !== ${JSON.stringify(origin)}) return false;\n    `
    : '';
  return `(() => {
  try {
    ${originCheck}const PAYLOAD = ${payloadJson};
    return globalThis.__agyCompatNotice?.sync?.(PAYLOAD);
  } catch {
    return undefined;
  }
})()`;
}

export function disposeCompatNoticeExpression({ origin } = {}) {
  const originCheck = typeof origin === 'string' && origin
    ? `if (typeof location !== 'object' || !location || location.origin !== ${JSON.stringify(origin)}) return; `
    : '';
  return `(() => { try { ${originCheck}globalThis.__agyCompatNotice?.dispose?.(); } catch {} })()`;
}

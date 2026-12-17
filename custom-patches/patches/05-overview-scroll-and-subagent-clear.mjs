import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyAnchorEdits, applyModule } from '../lib/patch-utils.mjs';

// 每条记录依次为锚点名、旧代码、新代码。
const panelEdits = [
  ['section-header', /    const renderOverviewSection=[\s\S]+?(?=    function Progress\()/, block => block
    .replace('onToggle,extraProps', 'onToggle,action,extraProps')
    .replace("=>h('section',{'data-testid':testId,className:'pt-ov-sec',...extraProps},\n      h('button'", "=>{\n      const toggle=h('button'")
    .replace("'aria-hidden':true})),", "'aria-hidden':true}));\n      return h('section',{'data-testid':testId,className:'pt-ov-sec',...extraProps},\n        action?h('div',{style:{display:'flex',alignItems:'center'}},h('div',{style:{flex:1,minWidth:0}},toggle),action):toggle,")
    .replace('...children));','...children));\n    };')],
  ['overview-state', '    function OverviewExternalWorkers(){', `    function OverviewExternalWorkers(){
      const [clearing,setClearing]=R.useState(false);
      const [clearError,setClearError]=R.useState('');
      const clearVersion=R.useRef(0);`],
  ['overview-poll', '              if(!cancelled&&res?.ok){\n                setStatusData({', '              if(!cancelled&&res?.ok&&epoch===clearVersion.current){\n                setStatusData({'],
  ['overview-poll-origin', /              const res=await env.getExternalWorkerStatus\(\);(?=\n              if\(!cancelled)/, '              const epoch=clearVersion.current;\n              const res=await env.getExternalWorkerStatus();'],
  ['overview-action', "        bodyClass:'pt-ov-body pt-ext-ov-list',", `        action:(recent.length>0||active.some(item=>item.status==='stale'))&&typeof env.clearExternalWorkers==='function'&&h('button',{
          type:'button',className:'pt-ov-toggle',style:{width:28,flexShrink:0},disabled:clearing,
          'data-testid':'agy-external-overview-clear',
          'aria-label':text('清空已完成','Clear completed'),title:clearError||text('清空已完成','Clear completed'),
          onClick:async()=>{
            if(clearing)return;
            setClearing(true);setClearError('');clearVersion.current++;
            try{
              const res=await env.clearExternalWorkers();
              if(!res?.ok)throw new Error(res?.error||text('清理失败','Clear failed'));
              clearVersion.current++;
              setStatusData(prev=>({active:res.active??prev.active,recent:res.recent??[]}));
            }catch(err){setClearError(err.message);}
            finally{setClearing(false);}
          }
        },icon('cleaning_services',15,{'aria-hidden':true})),
        bodyClass:'pt-ov-body pt-ext-ov-list',`],
  ['workbench-guard', 'if(clearing||anyActive||typeof env.clearExternalWorkers', 'if(clearing||typeof env.clearExternalWorkers'],
  ['workbench-group', "            recentItems.length>0&&h('div',{className:'pt-subws-side-group','data-testid':'agy-subws-group-recent'},", "            (recentItems.length>0||activeItems.some(item=>item.status==='stale'))&&h('div',{className:'pt-subws-side-group','data-testid':'agy-subws-group-recent'},"],
  ['workbench-button', "                !anyActive&&h('button',{", "                typeof env.clearExternalWorkers==='function'&&h('button',{"],
  ['workbench-refresh', 'setListData(prev=>({active:Array.isArray(prev?.active)?prev.active:[],recent:[]}));', 'setListData(prev=>({active:res.active??prev.active,recent:res.recent??[]}));']
];

const clearEdits = [
  ['strict-snapshot', 'function readLiveStatusSnapshot(dataDir) {', 'function readLiveStatusSnapshot(dataDir, { strict = false } = {}) {\n  if (strict) {\n    const snap = JSON.parse(readFileSync(liveStatusFilePath(dataDir), \'utf8\'));\n    if (!Array.isArray(snap?.active) || !Array.isArray(snap?.recent) || [...snap.active, ...snap.recent].some(r => !isValidSessionId(r?.sessionId))) throw new Error(\'Invalid live status snapshot\');\n    return snap;\n  }'],
  ['clear-snapshot', /  function clearRecentWorkers\([^)]*\) \{[\s\S]*?(?=\n  function deleteSession\()/, `  function clearRecentWorkers({ conversationId = '' } = {}) {
    let snap;
    try { snap = readLiveStatusSnapshot(dataDir, { strict: true }); }
    catch (err) { return { ok: false, code: 'live-status-unavailable', error: err.message }; }
    const filterConvId = typeof normalizeConversationId === 'function' ? normalizeConversationId(conversationId) : '';
    const matchesConv = record => !filterConvId || normalizeConversationId(record?.parentConversationId) === filterConvId;
    const controlled = record => activeControllers.has(record.runId) || activeControllers.has(record.sessionId);
    const notConfirmedDead = record => {
      if (controlled(record) || !Number.isInteger(record.pid) || record.pid <= 0 || record.pid > 0x7fffffff) return true;
      try { process.kill(record.pid, 0); return true; }
      catch (err) { return err?.code !== 'ESRCH'; }
    };
    const active = snap.active.filter(r => !matchesConv(r) || notConfirmedDead(r));
    const recent = snap.recent.filter(r => !matchesConv(r) || controlled(r) || (['stale', 'running'].includes(r.status) && notConfirmedDead(r)));
    const retainedIds = new Set([...active, ...recent].map(r => r.sessionId));
    const clearedIds = new Set([...snap.recent, ...snap.active].filter(matchesConv).map(r => r.sessionId).filter(id => !retainedIds.has(id)));
    const clearedCount = clearedIds.size;
    if (clearedCount > 0 || active.length !== snap.active.length || recent.length !== snap.recent.length) {
      writeLiveStatusSnapshot(dataDir, { ...snap, active, recent });
    }
    let deletedFiles = 0;
    const dir = sessionsDirPath(dataDir);
    if (existsSync(dir)) {
      try {
        for (const name of readdirSync(dir)) {
          if (!name.endsWith('.json')) continue;
          const sid = name.slice(0, -5);
          if (retainedIds.has(sid)) continue;
          let shouldDelete = clearedIds.has(sid);
          if (!shouldDelete && filterConvId) {
            const rec = readSessionRecord(dataDir, sid);
            if (rec && normalizeConversationId(rec.parentConversationId) === filterConvId) shouldDelete = true;
          }
          if (!shouldDelete) continue;
          try {
            unlinkSync(join(dir, name));
            deletedFiles += 1;
          } catch {}
        }
      } catch {}
    }
    return {
      ok: true,
      ...(filterConvId ? { conversationId: filterConvId } : {}),
      clearedCount,
      deletedFiles,
      active: filterConvId ? active.filter(matchesConv) : active,
      recent: filterConvId ? recent.filter(matchesConv) : recent
    };
  }
`],
  ['lock-import', /^import (?=\{ spawn \} from 'node:child_process')/m, "import { withWorkerStatusLock } from './agy-worker-status-lock.mjs';\nimport "],
  ...['upsertLiveActive(record)', 'finalizeLiveRecord(record)', "clearRecentWorkers({ conversationId = '' } = {})", 'deleteSession({ sessionId } = {})', "markSessionError({ sessionId, error = 'Subagent execution failed' } = {})"].map(signature => {
    const fnName = signature.split('(')[0];
    const callArg = signature.includes('record')
      ? 'record'
      : signature.includes('error =')
        ? '{ sessionId, error }'
        : signature.includes('conversationId')
          ? '{ conversationId }'
          : '{ sessionId }';
    return [fnName + '-lock', `  function ${signature} {`, `  function ${signature} {
    try { return withWorkerStatusLock(dataDir, () => ${fnName}Locked(${callArg})); }
    catch (err) { ${signature.includes('record') ? 'throw err;' : "return { ok: false, code: 'worker-status-unavailable', error: err.message };"} }
  }
  function ${signature.replace('(', 'Locked(')} {`];
  }),
  ['reserve-running', '    upsertLiveActive(liveRecord);\n\n    const pollTimer', `    try {
      withWorkerStatusLock(dataDir, () => {
        const existing = readLiveStatusSnapshot(dataDir).active.find(r => r.sessionId === currentSessionId);
        if (existing && (!existing.pid || isPidAlive(existing.pid))) throw makeCodedError('session-busy', 'Session is already active');
        if (resumeSession) {
          const latest = readSessionRecord(dataDir, currentSessionId);
          if (!latest) throw makeCodedError('session-not-found', 'Session was cleared before resuming');
          if (JSON.stringify(latest) !== JSON.stringify(resumeSession)) {
            throw makeCodedError('session-version-conflict', 'Session changed before resuming; retry with the latest history');
          }
        }
        upsertLiveActiveLocked(liveRecord);
      });
    } catch (err) {
      activeControllers.delete(runId);
      activeControllers.delete(currentSessionId);
      signal?.removeEventListener('abort', onParentAbort);
      return { ok: false, code: err.code || 'worker-status-unavailable', error: err.message };
    }

    const pollTimer`]
];

const specs = [
  ["lib/native-ui.js", [
    ["data-agy-ov-flex-1", `        html[data-agy-pin-overview] [data-testid="overview-panel-host-sibling"]{width:clamp(220px,28vw,320px)!important;max-width:clamp(220px,28vw,320px)!important}
      }
      .agy-overview-pin-btn{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;margin-right:2px;border:0;border-radius:6px;background:transparent;color:var(--muted-foreground);opacity:.55;cursor:pointer;transition:background-color 140ms ease,color 140ms ease,opacity 140ms ease;outline:none}
      .agy-overview-pin-btn:hover{background:color-mix(in srgb,var(--foreground) 8%,transparent);color:var(--foreground)!important;opacity:1!important}`, `        html[data-agy-pin-overview] [data-testid="overview-panel-host-sibling"]{width:clamp(220px,28vw,320px)!important;max-width:clamp(220px,28vw,320px)!important}
      }
      [data-agy-ov-flex]{min-height:0!important}
      [data-agy-ov-native-scroll]{flex:1 1 auto;min-height:0!important;overscroll-behavior:contain}
      [data-agy-ov-scroll]{flex:1 1 auto;min-height:0!important;overflow-y:auto!important;overscroll-behavior:contain}
      [data-agy-ov-floating]{max-block-size:calc(100vh - var(--pt-ov-top,72px) - 16px)}
      [data-agy-ov-toolbar]{position:sticky;top:0;z-index:2;background:inherit;flex-shrink:0}
      .agy-overview-pin-btn{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;margin-right:2px;border:0;border-radius:6px;background:transparent;color:var(--muted-foreground);opacity:.55;cursor:pointer;transition:background-color 140ms ease,color 140ms ease,opacity 140ms ease;outline:none}
      .agy-overview-pin-btn:hover{background:color-mix(in srgb,var(--foreground) 8%,transparent);color:var(--foreground)!important;opacity:1!important}`],

    ["updateOverviewLimit-2", `    }
    const onOverviewPinResize = () => {
      if (disposed || !options.enabled || !options.pinOverview) return;
      const now = Date.now();`, `    }
    const onOverviewPinResize = () => {
      updateOverviewLimit();
      if (disposed || !options.enabled || !options.pinOverview) return;
      const now = Date.now();`],

    ["overviewLayoutMarks-3", `    }

    function turnFor(response) {
      for (let f = adapter.fiber(response); f; f = f.return) {`, `    }

    let overviewLayoutMarks = [];
    let floatingOverview = null;
    function updateOverviewLimit() {
      const top = floatingOverview?.getBoundingClientRect?.().top;
      if (Number.isFinite(top)) {
        const value = \`\${Math.max(0, top)}px\`;
        if (floatingOverview.style?.getPropertyValue?.('--pt-ov-top') !== value) {
          floatingOverview.style?.setProperty?.('--pt-ov-top', value);
        }
      }
    }

    function resolveOverviewHost(panel) {
      const marks = [];
      const mark = (node, attr) => marks.push([node, \`data-agy-ov-\${attr}\`]);
      const customize = '[data-testid="overview-panel-customize-trigger"]';
      const row = '[data-testid^="overview-panel-row-"], [data-testid="subagent-group-collapsible"]';
      const handle = '[role="separator"], [data-testid*="sash"], [data-testid*="resize-handle"], [data-testid*="drag-handle"]';
      const trigger = panel?.querySelector?.(customize);
      const rows = [...(panel?.querySelectorAll?.(row) || [])];
      const computed = el => typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
      let contentHost = panel;
      let floating = null;
      if (panel) {
        // 按原生滚动样式而非当前高度判定，以兼容短列表。
        const isNativeScroll = node => !(trigger && node.contains?.(trigger)) && !node.querySelector?.(handle)
          && (/^(auto|scroll|overlay)$/.test(computed(node)?.overflowY || '')
            || /(?:^|\\s)overflow(?:-y)?-(?:auto|scroll)(?:\\s|$)/.test(node.className || ''));
        let toolbar = null;
        if (rows.length) {
          for (let node = rows[0].parentElement; node && node !== panel; node = node.parentElement) {
            if (rows.every(item => node.contains?.(item)) && isNativeScroll(node)) contentHost = node;
          }
        } else {
          const findBody = node => {
            if (node.matches?.(handle) || node.dataset?.agyPowertoolsRoot || node === trigger) return null;
            if (isNativeScroll(node)) return node;
            for (const child of node.children || []) {
              const body = findBody(child);
              if (body) return body;
            }
            return null;
          };
          for (const child of panel.children || []) {
            const body = findBody(child);
            if (body) { contentHost = body; break; }
          }
        }
        if (contentHost === panel) {
          mark(panel, 'scroll');
          for (let node = trigger?.parentElement; node && node !== panel; node = node.parentElement) {
            if (rows.some(item => node.contains?.(item)) || node.querySelector?.(\`\${row}, \${handle}\`)) break;
            toolbar = node;
          }
          if (toolbar) mark(toolbar, 'toolbar');
        } else mark(contentHost, 'native-scroll');
        const overlayHost = panel.closest?.('[data-testid="overview-panel-host-overlay"]');
        const dockHost = panel.closest?.('[data-testid="overview-panel-host"]');
        const presentation = adapter.overview?.();
        if (overlayHost || presentation?.presentation === 'dropdown' || (!dockHost && presentation?.overlayOpen)) {
          mark(panel, 'floating');
          floating = panel;
        }
        for (let node = contentHost.parentElement; node && (panel.contains?.(node) ||
          (overlayHost || dockHost)?.contains?.(node)); node = node.parentElement) {
          const css = computed(node);
          if ((css?.display?.includes('flex') && css.flexDirection?.startsWith('column')) ||
              /(?:^|\\s)flex-col(?:\\s|$)/.test(node.className || '')) mark(node, 'flex');
        }
      }
      for (const [node, attr] of overviewLayoutMarks) {
        if (!marks.some(([next, name]) => next === node && name === attr)) node.removeAttribute?.(attr);
      }
      for (const [node, attr] of marks) if (!node.hasAttribute?.(attr)) node.setAttribute?.(attr, '');
      overviewLayoutMarks = marks;
      if (floatingOverview !== floating) floatingOverview?.style?.removeProperty?.('--pt-ov-top');
      floatingOverview = floating;
      updateOverviewLimit();
      return { panel, contentHost };
    }
    function turnFor(response) {
      for (let f = adapter.fiber(response); f; f = f.return) {`],

    ["resolveOverviewHost-4", `        restoreLabels();
        clearAuxPaneHostLayout();
        for(const [key,entry]of roots)if(entry.kind!=='management'){entry.root.unmount();entry.mount.remove();roots.delete(key);}
      }`, `        restoreLabels();
        clearAuxPaneHostLayout();
        resolveOverviewHost(null);
        for(const [key,entry]of roots)if(entry.kind!=='management'){entry.root.unmount();entry.mount.remove();roots.delete(key);}
      }`],

    ["panel-5", `      }
      if (!data) return;
      const overview = document.querySelector('[data-testid="overview-panel"]');
      if (overview && panels?.OverviewQuota && options.overviewQuota) renderRoot('overview-quota',overview,null,overview,h(panels.OverviewQuota),'overview-quota','mounted');
      const quotaEntry = options.overviewQuota ? roots.get('overview-quota') : null;
      const beforeQuota = quotaEntry?.parent === overview && quotaEntry.mount.isConnected ? quotaEntry.mount : null;
      if (overview && panels?.OverviewExternalWorkers && options.externalSubagents) {
        renderRoot('overview-external-workers',overview,beforeQuota,overview,h(panels.OverviewExternalWorkers),'overview-external-workers','mounted');
      }
      if (overview && panels && options.progress) {
        const extEntry = options.externalSubagents ? roots.get('overview-external-workers') : null;
        const progressBefore = (extEntry?.parent === overview && extEntry.mount.isConnected ? extEntry.mount : null) || beforeQuota;
        renderRoot(overview,overview,progressBefore,overview,h(panels.Progress),'progress','mounted');
      }
      const view = document.querySelector('[data-testid="conversation-view"]');`, `      }
      if (!data) return;
      const { panel: overview, contentHost } = resolveOverviewHost(
        panels && (options.progress || options.externalSubagents || options.overviewQuota) ? overviewHostPanel : null);
      for (const kind of ['progress','overview-external-workers','overview-quota']) {
        const entry = roots.get(kind);
        if (entry && entry.source !== overview) {
          entry.root.unmount(); entry.mount.remove(); roots.delete(kind);
        }
      }
      if (contentHost && panels?.OverviewQuota && options.overviewQuota) renderRoot('overview-quota',contentHost,null,overview,h(panels.OverviewQuota),'overview-quota','mounted');
      const quotaEntry = options.overviewQuota ? roots.get('overview-quota') : null;
      const beforeQuota = quotaEntry?.parent === contentHost && quotaEntry.mount.isConnected ? quotaEntry.mount : null;
      if (contentHost && panels?.OverviewExternalWorkers && options.externalSubagents) {
        renderRoot('overview-external-workers',contentHost,beforeQuota,overview,h(panels.OverviewExternalWorkers),'overview-external-workers','mounted');
      }
      if (contentHost && panels?.Progress && options.progress) {
        const extEntry = options.externalSubagents ? roots.get('overview-external-workers') : null;
        const progressBefore = (extEntry?.parent === contentHost && extEntry.mount.isConnected ? extEntry.mount : null) || beforeQuota;
        renderRoot('progress',contentHost,progressBefore,overview,h(panels.Progress),'progress','mounted');
      }
      const view = document.querySelector('[data-testid="conversation-view"]');`],

    ['dispose-overview', '        for (const entry of roots.values()) { entry.root.unmount(); entry.mount.remove(); } roots.clear();', match => '        resolveOverviewHost(null);\n' + match],
  ]],
  ['lib/native-panels.js', panelEdits],
  ['lib/external-agent.mjs', clearEdits],
];

const marker = '/* __AGY_OVERVIEW_SCROLL_CLEAR_V1__ */';

function hasNativeLiveStatusLock(text) {
  return text.includes('export function withLiveStatusLock(')
    || text.includes('function liveStatusDirPath(')
    || (text.includes("from './external-worker-store.mjs'") && text.includes('liveStatusDirPath'));
}

function patchWithNativeGuard(file, edits) {
  return text => {
    if (text.includes(marker)) return { status: 'already-present' };
    if (file === 'lib/native-ui.js' && text.includes('function resolveOverviewHost(panel)') && text.includes('[data-agy-ov-flex]')) {
      return { status: 'superseded', reason: '原生已实现概览浮层与固定滚动容器' };
    }
    if (file === 'lib/native-panels.js' && text.includes('clearCompletedExternalWorkers') && text.includes('agy-external-overview-clear')) {
      return { status: 'superseded', reason: '原生已实现概览与工作台清空已完成按钮' };
    }
    if (file === 'lib/external-agent.mjs' && hasNativeLiveStatusLock(text)) {
      return { status: 'superseded', reason: '原生已内置纯 node:fs 跨进程状态锁与死 PID 自动收敛' };
    }
    return applyAnchorEdits(text, {
      marker,
      edits: [...edits, ['file-marker', /^(?:\s*import |\s*\(\(\)|\/\*)/, match => `${marker}\n${match}`]]
    });
  };
}

export function apply(dir) {
  const eaPath = join(dir, 'lib/external-agent.mjs');
  const nativeLock = existsSync(eaPath) && hasNativeLiveStatusLock(readFileSync(eaPath, 'utf8'));
  const support = nativeLock ? [] : [['lib/agy-worker-status-lock.mjs', fileURLToPath(new URL('../support/worker-status-lock.mjs', import.meta.url))]];
  return applyModule(dir, specs.map(([file, edits]) => [file, patchWithNativeGuard(file, edits)]), support);
}

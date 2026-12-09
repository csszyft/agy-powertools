import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { applyAnchorEdits, applyModule } from '../lib/patch-utils.mjs';
import { superseded } from '../support/patch-scopes.mjs';

const marker = '/* __AGY_CRASH_AND_PERF_BOOST_V3__ */';
const edited = (text, edits) => applyAnchorEdits(text, { edits });

// 1. 修复 native-i18n.js：阻断 Radix Portal 外壳穿透进入 [data-agy-powertools-root] 导致的 2,500+ 节点无效遍历翻译
function patchNativeI18n(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('powertoolsExcluded))return NodeFilter.FILTER_REJECT')) {
    return superseded('PR #423 portal i18n exclusion already upstreamed');
  }
  const target = `        acceptNode(node){
          if(node.nodeType!==1)return NodeFilter.FILTER_ACCEPT;
          if(node.matches(hardAttrExcluded))return NodeFilter.FILTER_REJECT;`;
  if (!text.includes(target)) return superseded('native-i18n TreeWalker acceptNode changed');
  return edited(text, [
    ['i18n-reject-powertools-portal-subtree',
      target,
      `        acceptNode(node){
          ${marker}
          if(node.nodeType!==1)return NodeFilter.FILTER_ACCEPT;
          if(node.matches(powertoolsExcluded))return NodeFilter.FILTER_REJECT;
          if(node.matches(hardAttrExcluded))return NodeFilter.FILTER_REJECT;`]
  ]);
}

// 2. 修复 Overview 冷启动 React #310 崩溃、稳定化切片引用、记忆化 Heatmap 371 单元格、惰性挂载关闭态 QuickPopover 并消除悬停后点击重复 RPC
function patchNativePanels(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  const earlyIdx = text.indexOf('if(!dashboard)return h(OverviewSkeleton);');
  const memoIdx = text.indexOf('const modelVariantsById=useMemo(');
  const edits = [];

  const heatmapOld = `      let cells=[],ticks=[];
      if(spanDays>=365){`;
  const heatmapTailOld = `          return showTime?fmtTime(d):fmtDate(d);
        });
      }
      return card('用量热力图'`;
  if (text.includes(heatmapOld) && text.includes(heatmapTailOld)) {
    edits.push(
      ['panels-heatmap-memo-head',
        heatmapOld,
        `      const curCode=activeCurrency();
      const rangeStartSec=Math.floor(rangeStart/1000),rangeEndSec=Math.floor(rangeEnd/1000);
      const {cells,ticks}=useMemo(()=>{
      let cells=[],ticks=[];
      if(spanDays>=365){`],
      ['panels-heatmap-memo-tail',
        heatmapTailOld,
        `          return showTime?fmtTime(d):fmtDate(d);
        });
      }
      return {cells,ticks};
      },[requests,rangeStartSec,rangeEndSec,metric,curCode]);
      return card('用量热力图'`]
    );
  }

  const overviewFnAnchor = '    function Overview({dashboard,viewState:externalViewState=null,onViewStateChange=null,onDrillDown=null}){';
  if (text.includes(overviewFnAnchor) && !text.includes('__agyOverviewReqMetaCache')) {
    edits.push(['panels-overview-stable-meta-cache',
      overviewFnAnchor,
      `    ${marker}
    const __agyOverviewReqMetaCache = new WeakMap();
    function __agyGetOverviewReqMeta(dashboard, allRequests, activeEmail, opts) {
      if (!dashboard || !Array.isArray(allRequests)) {
        return { sourceItems: [], accountEmails: [], hasUnattributed: false, hasActiveRows: false, devices: [], scopedSlices: null };
      }
      let entry = __agyOverviewReqMetaCache.get(allRequests);
      if (!entry) {
        let hasUnattributed = false;
        const emailSet = new Set();
        for (let i = 0; i < allRequests.length; i++) {
          const em = String(allRequests[i]?.accountEmail || '').trim().toLowerCase();
          if (!em) hasUnattributed = true;
          else emailSet.add(em);
        }
        entry = {
          hasUnattributed,
          emailSet,
          devices: collectDevices(dashboard, allRequests),
          sourceByKey: new Map(),
          emailsByActive: new Map(),
          scopedSlices: new Map()
        };
        __agyOverviewReqMetaCache.set(allRequests, entry);
      }
      const srcKey = \`\${opts.includeSafetyMonitor ? 1 : 0}:\${opts.includeT3Acp ? 1 : 0}:\${opts.includeOrcaAcp ? 1 : 0}:\${opts.language || ''}\`;
      let sourceItems = entry.sourceByKey.get(srcKey);
      if (!sourceItems) {
        sourceItems = usageSourceItems(allRequests);
        entry.sourceByKey.set(srcKey, sourceItems);
      }
      const emailKey = \`\${dashboard?.isRemoteSsh ? 1 : 0}:\${activeEmail}\`;
      let accountEmails = entry.emailsByActive.get(emailKey);
      if (!accountEmails) {
        accountEmails = collectAccountEmails(dashboard, allRequests, activeEmail);
        entry.emailsByActive.set(emailKey, accountEmails);
      }
      const hasActiveRows = Boolean(activeEmail && entry.emailSet.has(activeEmail));
      return { sourceItems, accountEmails, hasUnattributed: entry.hasUnattributed, hasActiveRows, devices: entry.devices, scopedSlices: entry.scopedSlices };
    }
    function __agyGetScopedRequests(dashboard, allRequests, effectiveAccountFilter, effectiveDeviceFilter, scopedSlices) {
      if (!dashboard || (effectiveAccountFilter === 'all' && effectiveDeviceFilter === 'all')) return allRequests;
      const key = \`\${effectiveAccountFilter}\\0\${effectiveDeviceFilter}\`;
      if (scopedSlices?.has(key)) return scopedSlices.get(key);
      const filtered = allRequests.filter(r => {
        const reqEmail = String(r?.accountEmail || '').trim().toLowerCase();
        const accountOk = effectiveAccountFilter === 'all' || (effectiveAccountFilter === '__unattributed__' ? !reqEmail : reqEmail === effectiveAccountFilter);
        const deviceOk = effectiveDeviceFilter === 'all' || r?.deviceId === effectiveDeviceFilter;
        return accountOk && deviceOk;
      });
      if (scopedSlices && scopedSlices.size < 16) scopedSlices.set(key, filtered);
      return filtered;
    }
${overviewFnAnchor}`]);
  }

  const hasOrca = text.includes('opts.includeOrcaAcp');
  const metaBlockOld = `      const sourceItems=useMemo(()=>usageSourceItems(allRequests),[allRequests,opts.includeSafetyMonitor,opts.includeT3Acp${hasOrca ? ',opts.includeOrcaAcp' : ''},opts.language]);
      const isRemoteSsh=Boolean(dashboard?.isRemoteSsh);
      const accountEmails=collectAccountEmails(dashboard,allRequests,activeEmail);
      const hasUnattributed=allRequests.some(r=>!String(r?.accountEmail||'').trim());
      const showAccountFilter=isRemoteSsh?(accountEmails.length>1||(accountEmails.length>=1&&hasUnattributed)):(accountEmails.length>1||(Boolean(opts.multiAccount)&&accountEmails.length>=1&&hasUnattributed));
      const hasActiveRows=Boolean(activeEmail&&allRequests.some(r=>String(r?.accountEmail||'').trim().toLowerCase()===activeEmail));
      const defaultAllAccounts=Boolean(opts.syncSharedQuotaPool)&&accountEmails.length>1;
      const autoAccountFilter=(!isRemoteSsh&&!defaultAllAccounts&&showAccountFilter&&hasActiveRows&&activeEmail)?activeEmail:'all';
      const accountFilter=viewState.userPickedAccount?(viewState.accountFilter??'all'):autoAccountFilter;
      const devices=collectDevices(dashboard,allRequests);
      const showDeviceFilter=!isRemoteSsh&&devices.length>1;
      const validAccountFilter=accountFilter==='all'||(accountFilter==='__unattributed__'&&hasUnattributed)||accountEmails.includes(accountFilter);
      const effectiveAccountFilter=showAccountFilter&&validAccountFilter?accountFilter:'all';
      const effectiveDeviceFilter=showDeviceFilter&&devices.some(d=>d.deviceId===deviceFilter)?deviceFilter:'all';
      const effectiveSourceFilter=sourceItems.some(([key])=>key===sourceFilter)?sourceFilter:'all';
      const baseScopedRequests=useMemo(()=>!dashboard||(effectiveAccountFilter==='all'&&effectiveDeviceFilter==='all')?allRequests:allRequests.filter(r=>{
        const reqEmail=String(r?.accountEmail||'').trim().toLowerCase();
        const accountOk=effectiveAccountFilter==='all'||(effectiveAccountFilter==='__unattributed__'?!reqEmail:reqEmail===effectiveAccountFilter);
        const deviceOk=effectiveDeviceFilter==='all'||r?.deviceId===effectiveDeviceFilter;
        return accountOk&&deviceOk;
      }),[allRequests,effectiveAccountFilter,effectiveDeviceFilter]);`;

  if (text.includes(metaBlockOld)) {
    edits.push(['panels-overview-use-stable-meta',
      metaBlockOld,
      `      const {sourceItems,accountEmails,hasUnattributed,hasActiveRows,devices,scopedSlices}=__agyGetOverviewReqMeta(dashboard,allRequests,activeEmail,opts);
      const isRemoteSsh=Boolean(dashboard?.isRemoteSsh);
      const showAccountFilter=isRemoteSsh?(accountEmails.length>1||(accountEmails.length>=1&&hasUnattributed)):(accountEmails.length>1||(Boolean(opts.multiAccount)&&accountEmails.length>=1&&hasUnattributed));
      const defaultAllAccounts=Boolean(opts.syncSharedQuotaPool)&&accountEmails.length>1;
      const autoAccountFilter=(!isRemoteSsh&&!defaultAllAccounts&&showAccountFilter&&hasActiveRows&&activeEmail)?activeEmail:'all';
      const accountFilter=viewState.userPickedAccount?(viewState.accountFilter??'all'):autoAccountFilter;
      const showDeviceFilter=!isRemoteSsh&&devices.length>1;
      const validAccountFilter=accountFilter==='all'||(accountFilter==='__unattributed__'&&hasUnattributed)||accountEmails.includes(accountFilter);
      const effectiveAccountFilter=showAccountFilter&&validAccountFilter?accountFilter:'all';
      const effectiveDeviceFilter=showDeviceFilter&&devices.some(d=>d.deviceId===deviceFilter)?deviceFilter:'all';
      const effectiveSourceFilter=sourceItems.some(([key])=>key===sourceFilter)?sourceFilter:'all';
      const baseScopedRequests=useMemo(()=>__agyGetScopedRequests(dashboard,allRequests,effectiveAccountFilter,effectiveDeviceFilter,scopedSlices),[dashboard,allRequests,effectiveAccountFilter,effectiveDeviceFilter,scopedSlices]);`]);
  }

  if (earlyIdx !== -1 && memoIdx !== -1 && memoIdx > earlyIdx) {
    edits.push(
      ['panels-overview-hook-before-return',
        '      if(!dashboard)return h(OverviewSkeleton);',
        `      const modelVariantsById=useMemo(()=>modelSummary?.requests&&typeof D.summarizeModelVariants==='function'?D.summarizeModelVariants(modelSummary.requests):new Map(),[modelSummary?.requests]);\n      if(!dashboard)return h(OverviewSkeleton);`],
      ['panels-overview-remove-late-hook',
        /\n[ \t]*const modelVariantsById=useMemo\(\(\)=>typeof D\.summarizeModelVariants==='function'\?D\.summarizeModelVariants\(modelSummary\.requests\):new Map\(\),\[modelSummary\.requests\]\);/,
        '']
    );
  }

  const qpOpenReloadOld = `        if(next){
          const nowMs=Date.now();
          if(!env.dashboard?.()||nowMs-loadMeta.at>30000){
            loadMeta.at=nowMs;
            void Promise.resolve(env.loadDashboard?.(false)).catch(()=>{});
          }`;
  if (text.includes(qpOpenReloadOld)) {
    edits.push(['panels-quick-popover-reuse-fresh-warm',
      qpOpenReloadOld,
      `        if(next){
          const nowMs=Date.now();
          const curDash=env.dashboard?.();
          const dashFresh=Boolean(curDash&&(nowMs-(curDash.updatedAtMs||0)<=30000||nowMs-loadMeta.at<=30000));
          if(!dashFresh){
            loadMeta.at=nowMs;
            void Promise.resolve(env.loadDashboard?.(false)).catch(()=>{});
          }`]);
  }

  const quickPopoverEager = "h(JC,{className:'pt-qp-pop pt-popover-card','data-testid':'agy-quick-popover','aria-label':triggerLabel,role:'dialog',style:popoverStyle},renderContent())";
  const exitBoxOld = `      const [exitingAlert,setExitingAlert]=R.useState('');
      const [exitTimerBox]=R.useState(()=>({id:0,kind:''}));
      const triggerTipId=R.useId();
      R.useEffect(()=>()=>{if(exitTimerBox.id){clearTimeout(exitTimerBox.id);exitTimerBox.id=0;}},[]);`;
  const openChangeOld = `        if(next){
          if(exitTimerBox.id)flushExit();
          syncPopoverWidth();
        }
        setOpen(next);`;
  if (text.includes(quickPopoverEager) && text.includes(exitBoxOld) && text.includes(openChangeOld)) {
    edits.push(
      ['panels-quick-popover-exit-box',
        exitBoxOld,
        `      const [exitingAlert,setExitingAlert]=R.useState('');
      const [contentMounted,setContentMounted]=R.useState(false);
      const [exitTimerBox]=R.useState(()=>({id:0,kind:'',closeId:0}));
      const triggerTipId=R.useId();
      R.useEffect(()=>()=>{if(exitTimerBox.id){clearTimeout(exitTimerBox.id);exitTimerBox.id=0;}if(exitTimerBox.closeId){clearTimeout(exitTimerBox.closeId);exitTimerBox.closeId=0;}},[]);`],
      ['panels-quick-popover-open-change-mount',
        openChangeOld,
        `        if(next){
          if(exitTimerBox.closeId){clearTimeout(exitTimerBox.closeId);exitTimerBox.closeId=0;}
          if(exitTimerBox.id)flushExit();
          syncPopoverWidth();
          setContentMounted(true);
        }else if(open||contentMounted){
          if(exitTimerBox.closeId)clearTimeout(exitTimerBox.closeId);
          exitTimerBox.closeId=setTimeout(()=>{exitTimerBox.closeId=0;setContentMounted(false);},220);
          exitTimerBox.closeId?.unref?.();
        }
        setOpen(next);`],
      ['panels-quick-popover-lazy-when-closed',
        quickPopoverEager,
        "h(JC,{className:'pt-qp-pop pt-popover-card','data-testid':'agy-quick-popover','aria-label':triggerLabel,role:'dialog',style:popoverStyle},(open||contentMounted)?renderContent():null)"]
    );
  }

  const providerLoadOld = `        providerLoad.current??=Promise.resolve().then(async()=>{
          const result=typeof env.betaProvidersList==='function'?await env.betaProvidersList():await env.listExternalWorkers?.();
          return result?.ok&&Array.isArray(result.providers)?result.providers:null;
        }).catch(()=>null);
        providerLoad.current.then(list=>{
          if(!active)return;
          if(list)setProviderCatalog(current=>current.revision===0?{...current,providers:list}:current);
          else providerLoad.current=null;
        });`;
  if (text.includes(providerLoadOld)) {
    edits.push(['panels-settings-provider-load-reset',
      providerLoadOld,
      `        const req=providerLoad.current??=Promise.resolve().then(async()=>{
          const result=typeof env.betaProvidersList==='function'?await env.betaProvidersList():await env.listExternalWorkers?.();
          return result?.ok&&Array.isArray(result.providers)?result.providers:null;
        }).catch(()=>null);
        req.then(list=>{
          if(!list&&providerLoad.current===req)providerLoad.current=null;
          if(!active)return;
          if(list)setProviderCatalog(current=>current.revision===0?{...current,providers:list}:current);
        });`]);
  }

  if (!edits.length) return superseded('Overview optimizations already upstreamed or changed');
  return edited(text, edits);
}

// 3. 优化 dashboard.mjs：消除 decodeCompactRows 中的 delete 触发 V8 慢速字典模式退化，并对全部聚合纯函数做 WeakMap 记忆化
function patchDashboard(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  const edits = [];
  const modelHead = `export function modelIdentity(label='') {
  const raw=String(label||'').trim();`;
  if (text.includes(modelHead) && !text.includes('modelIdentityCache')) {
    edits.push(
      ['dashboard-memo-model-identity',
        modelHead,
        `${marker}
const _agyModelIdMemo = new Map();
export function modelIdentity(label='') {
  const raw=String(label||'').trim();
  const hit=_agyModelIdMemo.get(raw);
  if(hit!==undefined)return {id:hit.id,effort:hit.effort};
  const computed=(()=>{`],
      ['dashboard-memo-model-identity-tail',
        `  id=id.replace(/(claude-(?:opus|sonnet|haiku)-\\d+)\\.(\\d+)/,'$1-$2');
  return {id,effort:depth};
}`,
        `  id=id.replace(/(claude-(?:opus|sonnet|haiku)-\\d+)\\.(\\d+)/,'$1-$2');
  return {id,effort:depth};
  })();
  if(_agyModelIdMemo.size>=512)_agyModelIdMemo.delete(_agyModelIdMemo.keys().next().value);
  _agyModelIdMemo.set(raw,computed);
  return {id:computed.id,effort:computed.effort};
}`]
    );
  }
  edits.push(
    ['dashboard-memo-summarize-requests-head',
      `export function summarizeRequests(requests,range,catalog=[],{ source = 'all' } = {}) {`,
      `${edits.length ? '' : marker + '\n'}const _agyReqSummaryMemo = new WeakMap();
export function summarizeRequests(requests,range,catalog=[],{ source = 'all' } = {}) {
  let _memoMap = null, _memoKey = '';
  if (Array.isArray(requests) && range && Number.isFinite(range.start) && Number.isFinite(range.end)) {
    _memoMap = _agyReqSummaryMemo.get(requests);
    if (!_memoMap) { _memoMap = new Map(); _agyReqSummaryMemo.set(requests, _memoMap); }
    const catSig = Array.isArray(catalog) && catalog.length ? catalog.map(m => m?.modelId || m?.label || '').join('\\x01') : '';
    _memoKey = \`\${overviewSummaryRangeKey(requests, range)}|\${source}|\${catSig}\`;
    const cached = _memoMap.get(_memoKey);
    if (cached) return cached;
  }`],
    ['dashboard-memo-summarize-requests-return',
      `  return{
    requests:selected,tokens,inputTokens,cacheReadTokens,outputTokens,thinkingTokens,cacheHitPercent,
    ...summarizeTtftBucket(overallTtfts),
    cost:priced?cost:selected.length?null:0,priced,success,errors,recorded,retryErrorCount,points,
    models:[...models.values()].map(m=>{
      const mIn=m.inputTokens+m.cacheReadTokens;
      const rows=modelRows.get(m.id);
      return{...m,...summarizeAverageSpeed(rows),...summarizeTtftBucket(modelTtfts.get(m.id)),peakTps:rows?robustPeakTps(rows):null,cacheHitPercent:mIn>0?Number((m.cacheReadTokens/mIn*100).toFixed(1)):null,cost:m.priced?m.cost:null};
    }).sort((a,b)=>b.tokens-a.tokens||a.id.localeCompare(b.id))
  };
}`,
      `  const _res = {
    requests:selected,tokens,inputTokens,cacheReadTokens,outputTokens,thinkingTokens,cacheHitPercent,
    ...summarizeTtftBucket(overallTtfts),
    cost:priced?cost:selected.length?null:0,priced,success,errors,recorded,retryErrorCount,points,
    models:[...models.values()].map(m=>{
      const mIn=m.inputTokens+m.cacheReadTokens;
      const rows=modelRows.get(m.id);
      return{...m,...summarizeAverageSpeed(rows),...summarizeTtftBucket(modelTtfts.get(m.id)),peakTps:rows?robustPeakTps(rows):null,cacheHitPercent:mIn>0?Number((m.cacheReadTokens/mIn*100).toFixed(1)):null,cost:m.priced?m.cost:null};
    }).sort((a,b)=>b.tokens-a.tokens||a.id.localeCompare(b.id))
  };
  if (_memoMap && _memoKey) {
    if (_memoMap.size >= 8) _memoMap.delete(_memoMap.keys().next().value);
    _memoMap.set(_memoKey, _res);
  }
  return _res;
}`],
    ['dashboard-memo-summarize-devices-head',
      'export function summarizeDevices(requests = [], devices = []) {',
      `const _agyDeviceSummaryMemo = new WeakMap();
export function summarizeDevices(requests = [], devices = []) {
  let _devMap = null, _devKey = '';
  if (Array.isArray(requests)) {
    _devMap = _agyDeviceSummaryMemo.get(requests);
    if (!_devMap) { _devMap = new Map(); _agyDeviceSummaryMemo.set(requests, _devMap); }
    _devKey = Array.isArray(devices) && devices.length ? devices.map(d => \`\${d?.deviceId || ''}:\${d?.deviceName || ''}:\${d?.isLocal ? 1 : 0}\`).join('\\x01') : '';
    const hit = _devMap.get(_devKey);
    if (hit) return hit;
  }`],
    ['dashboard-memo-summarize-devices-return',
      `  return [...byDevice.values()].map(d => {
    const totalIn = d.inputTokens + d.cacheReadTokens;
    const rows = deviceRows.get(d.id);
    return {
      ...d,
      ...summarizeAverageSpeed(rows),
      peakTps: rows ? robustPeakTps(rows) : null,
      cacheHitPercent: totalIn > 0 ? Number((d.cacheReadTokens / totalIn * 100).toFixed(1)) : null,
      cost: d.priced ? d.cost : null
    };
  }).sort((a, b) => b.tokens - a.tokens || b.requests - a.requests || a.name.localeCompare(b.name));
}`,
      `  const _devOut = [...byDevice.values()].map(d => {
    const totalIn = d.inputTokens + d.cacheReadTokens;
    const rows = deviceRows.get(d.id);
    return {
      ...d,
      ...summarizeAverageSpeed(rows),
      peakTps: rows ? robustPeakTps(rows) : null,
      cacheHitPercent: totalIn > 0 ? Number((d.cacheReadTokens / totalIn * 100).toFixed(1)) : null,
      cost: d.priced ? d.cost : null
    };
  }).sort((a, b) => b.tokens - a.tokens || b.requests - a.requests || a.name.localeCompare(b.name));
  if (_devMap) {
    if (_devMap.size >= 4) _devMap.delete(_devMap.keys().next().value);
    _devMap.set(_devKey, _devOut);
  }
  return _devOut;
}`],
    ['dashboard-memo-summarize-projects-head',
      'export function summarizeProjects(requests = []) {',
      `const _agyProjectSummaryMemo = new WeakMap();
export function summarizeProjects(requests = []) {
  if (Array.isArray(requests)) {
    const hit = _agyProjectSummaryMemo.get(requests);
    if (hit) return hit;
  }`],
    ['dashboard-memo-summarize-projects-return',
      '  return list.map(entry => {',
      '  const _projOut = list.map(entry => {'],
    ['dashboard-memo-summarize-projects-end',
      `  }).sort((a, b) => b.tokens - a.tokens || b.requests - a.requests || (b.cost || 0) - (a.cost || 0) || a.displayName.localeCompare(b.displayName));
}`,
      `  }).sort((a, b) => b.tokens - a.tokens || b.requests - a.requests || (b.cost || 0) - (a.cost || 0) || a.displayName.localeCompare(b.displayName));
  if (Array.isArray(requests)) _agyProjectSummaryMemo.set(requests, _projOut);
  return _projOut;
}`],
    ...(text.includes('delete rows[omit[j]][key]') ? [['dashboard-decode-compact-no-delete',
      `    if (mode === 0) {
      const vals = col[2];
      const omit = col[3];
      for (let i = 0; i < n; i++) rows[i][key] = vals[i];
      if (Array.isArray(omit)) for (let j = 0; j < omit.length; j++) delete rows[omit[j]][key];
    } else if (mode === 1) {
      const idxs = col[2];
      const omit = col[3];
      for (let i = 0; i < n; i++) {
        const idx = idxs[i];
        rows[i][key] = idx < 0 ? null : dict[idx];
      }
      if (Array.isArray(omit)) for (let j = 0; j < omit.length; j++) delete rows[omit[j]][key];
    }`,
      `    if (mode === 0) {
      const vals = col[2];
      const omit = col[3];
      if (Array.isArray(omit) && omit.length > 0) {
        let sorted = true, prev = -1;
        for (let j = 0; j < omit.length; j++) { const idx = omit[j]; if (!Number.isInteger(idx) || idx <= prev || idx >= n) { sorted = false; break; } prev = idx; }
        if (sorted) {
          let start = 0;
          for (let j = 0; j < omit.length; j++) { const end = omit[j]; for (let i = start; i < end; i++) rows[i][key] = vals[i]; start = end + 1; }
          for (let i = start; i < n; i++) rows[i][key] = vals[i];
        } else {
          const skip = new Uint8Array(n);
          for (let j = 0; j < omit.length; j++) if (omit[j] >= 0 && omit[j] < n) skip[omit[j]] = 1;
          for (let i = 0; i < n; i++) if (!skip[i]) rows[i][key] = vals[i];
        }
      } else {
        for (let i = 0; i < n; i++) rows[i][key] = vals[i];
      }
    } else if (mode === 1) {
      const idxs = col[2];
      const omit = col[3];
      if (Array.isArray(omit) && omit.length > 0) {
        let sorted = true, prev = -1;
        for (let j = 0; j < omit.length; j++) { const idx = omit[j]; if (!Number.isInteger(idx) || idx <= prev || idx >= n) { sorted = false; break; } prev = idx; }
        if (sorted) {
          let start = 0;
          for (let j = 0; j < omit.length; j++) {
            const end = omit[j];
            for (let i = start; i < end; i++) { const idx = idxs[i]; rows[i][key] = idx < 0 ? null : dict[idx]; }
            start = end + 1;
          }
          for (let i = start; i < n; i++) { const idx = idxs[i]; rows[i][key] = idx < 0 ? null : dict[idx]; }
        } else {
          const skip = new Uint8Array(n);
          for (let j = 0; j < omit.length; j++) if (omit[j] >= 0 && omit[j] < n) skip[omit[j]] = 1;
          for (let i = 0; i < n; i++) { if (!skip[i]) { const idx = idxs[i]; rows[i][key] = idx < 0 ? null : dict[idx]; } }
        }
      } else {
        for (let i = 0; i < n; i++) {
          const idx = idxs[i];
          rows[i][key] = idx < 0 ? null : dict[idx];
        }
      }
    }`]] : []),
    ['dashboard-memo-summarize-variants-head',
      'export function summarizeModelVariants(requests = []) {',
      `const _agyVariantSummaryMemo = new WeakMap();
export function summarizeModelVariants(requests = []) {
  if (Array.isArray(requests)) {
    const hit = _agyVariantSummaryMemo.get(requests);
    if (hit) return hit;
  }`],
    ['dashboard-memo-summarize-variants-tail',
      `    result.set(modelId, { variantCount: realBuckets.length, totalRequests: modelGroup.totalRequests, variants });
  }
  return result;
}`,
      `    result.set(modelId, { variantCount: realBuckets.length, totalRequests: modelGroup.totalRequests, variants });
  }
  if (Array.isArray(requests)) _agyVariantSummaryMemo.set(requests, result);
  return result;
}`]
  );

  return edited(text, edits);
}

// 4. 缓存原生组件顶层符号名（加入 bundleHash 命名空间与旧缓存自动淘汰）
function patchNativeBindings(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  const edits = [];
  const convActionsAnchor = "    findOptional('convActions',s=>s.includes('forceStopCascadeTree:')&&s.includes('deleteCascadeTrajectory:')&&s.includes('handleMarkAsRead:')&&s.includes('handleMarkAsUnread:')&&s.includes('handleUnpin:'));";
  const namesLineOld = "    bindings.names={resolve:names.resolve,segment:names.segment,menu:names.menu,sidebarItems:names.sidebarItems};";
  if (!text.includes("findOptional('nativeContextMenu'") && text.includes(convActionsAnchor) && text.includes(namesLineOld)) {
    edits.push(
      ['bindings-find-native-context-menu',
        convActionsAnchor,
        `${marker}\n${convActionsAnchor}\n    findOptional('nativeContextMenu',s=>s.includes('showContextMenu')&&s.includes('Failed to display native context menu')&&s.length<600);`],
      ['bindings-expose-native-context-menu-name',
        namesLineOld,
        "    bindings.names={resolve:names.resolve,segment:names.segment,menu:names.menu,sidebarItems:names.sidebarItems,nativeContextMenu:names.nativeContextMenu};"]
    );
  }
  const targetHead = `  globalThis.__agyResolveNativeBindings = function (declaredNames=[]) {
    const entries=Object.entries(Object.getOwnPropertyDescriptors(globalThis)).filter(([,d])=>'value' in d).map(([name,d])=>({name,value:d.value}));
    const seen=new Set(entries.map(e=>e.name));
    for(const name of declaredNames)if(/^[A-Za-z_$][\\w$]*$/.test(name)&&!seen.has(name)){
      try{entries.push({name,value:(0,eval)(name)});seen.add(name);}catch{}
    }`;
  if (text.includes(targetHead)) {
    edits.push(
      ['bindings-fast-cache-head',
        targetHead,
        `  ${marker}
  function __agyRunResolve(candidateNames, useOriginalMap, candidateOnly) {
    const origMap = useOriginalMap && globalThis.__agyOriginalFnMap instanceof Map ? globalThis.__agyOriginalFnMap : null;
    const entries = candidateOnly
      ? []
      : Object.entries(Object.getOwnPropertyDescriptors(globalThis)).filter(([,d])=>'value' in d).map(([name,d])=>({name,value:origMap?.has(name)?origMap.get(name):d.value}));
    const seen=new Set(entries.map(e=>e.name));
    for(const name of candidateNames)if(/^[A-Za-z_$][\\w$]*$/.test(name)&&!seen.has(name)){
      try{
        const v = origMap?.has(name) ? origMap.get(name) : (Object.prototype.hasOwnProperty.call(globalThis, name) ? globalThis[name] : (0,eval)(name));
        entries.push({name,value:v});
        seen.add(name);
      }catch{}
    }`],
      ['bindings-fast-cache-tail',
        `    return {bindings,names};
  };`,
        `    const extraNames=[schemas[0]?.name,annSchemas[0]?.name,clone?.[1],...Object.values(names)].filter(Boolean);
    return {bindings,names,extraNames};
  }
  globalThis.__agyResolveNativeBindings = function (declaredNames=[]) {
    const list = Array.isArray(declaredNames) ? declaredNames : [];
    let cacheKey = '';
    if (list.length > 128) {
      let h = 2166136261;
      const step = Math.max(1, (list.length / 64) | 0);
      for (let i = 0; i < list.length; i += step) {
        const s = list[i] || '';
        for (let j = 0; j < s.length; j++) h = Math.imul(h ^ s.charCodeAt(j), 16777619) >>> 0;
      }
      const bHash = String(globalThis.__agyBundleHash || 'v2');
      cacheKey = '__agyBindFastV2:' + bHash + ':' + list.length + ':' + h.toString(36);
      try {
        const raw = globalThis.localStorage?.getItem?.(cacheKey);
        if (raw) {
          const shortNames = JSON.parse(raw);
          if (Array.isArray(shortNames) && shortNames.length >= 16 && shortNames.length <= 160) {
            const fast = __agyRunResolve(shortNames, true, true);
            return { bindings: fast.bindings, names: fast.names };
          }
        }
      } catch {}
    }
    let full;
    try {
      full = __agyRunResolve(list, false);
    } catch (firstErr) {
      if (globalThis.__agyOriginalFnMap instanceof Map && globalThis.__agyOriginalFnMap.size > 0) {
        full = __agyRunResolve(list, true);
      } else {
        throw firstErr;
      }
    }
    try {
      const origMap = globalThis.__agyOriginalFnMap instanceof Map ? globalThis.__agyOriginalFnMap : new Map();
      for (const k of ['menu','resolve','segment','sidebarItems','nativeContextMenu']) {
        const idName = full.names[k];
        const fnVal = full.bindings[k];
        if (idName && fnVal && !origMap.has(idName)) origMap.set(idName, fnVal);
      }
      globalThis.__agyOriginalFnMap = origMap;
    } catch {}
    if (cacheKey && full.extraNames?.length) {
      try {
        const ls = globalThis.localStorage;
        if (ls) {
          for (let i = ls.length - 1; i >= 0; i--) {
            const k = ls.key(i);
            if (k && k.startsWith('__agyBindFast') && k !== cacheKey) ls.removeItem(k);
          }
          ls.setItem(cacheKey, JSON.stringify([...new Set(full.extraNames)]));
        }
      } catch {}
    }
    return { bindings: full.bindings, names: full.names };
  };`]
    );
  }
  if (!edits.length) return superseded('native-bindings already includes nativeContextMenu');
  return edited(text, edits);
}

// 5. 优化 database.mjs：读取 SQLite 原生 -shm WalIndexHdr 全局累积校验和（96B readSync = 0.04ms，零连接开销、覆盖整库任意页原地改写，无 LIMIT 32 盲区）
function patchDatabase(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  const readAnchor = `export function readDatabase(appDataDir, conversationId, {
  force = false,
  walStamp: observedWalStamp,`;
  if (!text.includes(readAnchor)) return superseded('database.mjs readDatabase signature changed');
  return edited(text, [
    ['database-import-crc32',
      "import { createRequire } from 'node:module';",
      `${marker}\nimport { createRequire } from 'node:module';\nimport { crc32 } from 'node:zlib';`],
    ['database-shm-wal-commit-token',
      readAnchor,
      `// 读取 SQLite 官方 WAL-Index 头 (WalIndexHdr 双副本 96B + WAL 头 32B)：覆盖全库任意数据页的每一次 COMMIT（包括预分配页内同字节原地改写），耗时 ~0.04ms 且无需打开 DatabaseSync
function readSqliteWalCommitToken(dbPath) {
  let walFd, shmFd;
  try {
    walFd = openSync(\`\${dbPath}-wal\`, 'r');
    const walBuf = Buffer.allocUnsafe(32);
    if (readSync(walFd, walBuf, 0, 32, 0) < 32) return null;
    shmFd = openSync(\`\${dbPath}-shm\`, 'r');
    const shmBuf = Buffer.allocUnsafe(96);
    if (readSync(shmFd, shmBuf, 0, 96, 0) < 96) return null;
    const hdr1 = shmBuf.subarray(0, 48);
    const hdr2 = shmBuf.subarray(48, 96);
    // 仅当双副本完全一致 (无并发写半帧)、isInit===1 且 WAL salt 与 SHM aSalt 一致时采信
    if (hdr1[12] !== 1 || !hdr1.equals(hdr2)) return null;
    if (!walBuf.subarray(16, 24).equals(hdr1.subarray(32, 40))) return null;
    const c = crc32(hdr1, crc32(walBuf, 0)) >>> 0;
    const iChange = hdr1.readUInt32LE(8);
    const mxFrame = hdr1.readUInt32LE(16);
    return \`\${iChange}:\${mxFrame}:\${c}\`;
  } catch {
    return null;
  } finally {
    if (walFd !== undefined) { try { closeSync(walFd); } catch {} }
    if (shmFd !== undefined) { try { closeSync(shmFd); } catch {} }
  }
}

export function readDatabase(appDataDir, conversationId, {
  force = false,
  recheck = false,
  walStamp: observedWalStamp,`],
    ['database-recheck-fast-shm-hit',
      /  const cached = cache\.get\(path\);\r?\n  if \(!force && stamp !== null && cached\?\.stamp === stamp(&&\r?\n      toolCallOwnerStepIndices\.every\(index => cached\.value\.plannerToolCallIds\.has\(index\)\)| &&\r?\n      toolCallOwnerStepIndices\.every\(index => cached\.value\.plannerToolCallIds\.has\(index\)\))?\) \{\r?\n    cache\.delete\(path\);\r?\n    cache\.set\(path, cached\);\r?\n    return cached\.value;\r?\n  \}/,
      (_m, ownerCheck) => {
        const hasOwnerGuard = Boolean(ownerCheck);
        const ownerLine = hasOwnerGuard
          ? '  const hasToolOwners = cached ? toolCallOwnerStepIndices.every(index => cached.value.plannerToolCallIds.has(index)) : false;\n'
          : '';
        const guardExpr = hasOwnerGuard ? ' && hasToolOwners' : '';
        return `  const cached = cache.get(path);
${ownerLine}  if (!force && !recheck && stamp !== null && cached?.stamp === stamp${guardExpr}) {
    cache.delete(path);
    cache.set(path, cached);
    return cached.value;
  }
  if (!force && recheck && !noSidecarWrites && cached && mainStamp && cached.mainStamp === mainStamp${guardExpr}) {
    if (!walStamp) {
      if (cached.stamp === stamp) {
        cache.delete(path);
        cache.set(path, cached);
        return cached.value;
      }
    } else if (cached.walToken) {
      const liveToken = readSqliteWalCommitToken(path);
      if (liveToken !== null && liveToken === cached.walToken) {
        if (stamp !== null) cached.stamp = stamp;
        cache.delete(path);
        cache.set(path, cached);
        return cached.value;
      }
    }
  }`;
      }],
    ['database-store-wal-token',
      /      const value = parseOpenDatabase\(db(, toolCallOwnerStepIndices)?\);\r?\n      if \(verifyConsistent && !verifyConsistent\(\)\) \{\r?\n        continue;\r?\n      \}\r?\n      Object\.defineProperty\(value, 'snapshotStamp', \{ value: snapshotStamp \}\);\r?\n      if \(snapshotStamp !== null\) \{\r?\n        cache\.delete\(path\);\r?\n        if \(cache\.size >= DATABASE_CACHE_LIMIT\) cache\.delete\(cache\.keys\(\)\.next\(\)\.value\);\r?\n        cache\.set\(path, \{ stamp: snapshotStamp, value \}\);\r?\n      \}\r?\n      return value;/,
      (_m, parseArg = '') => `      const walTokenBefore = !noSidecarWrites && attemptWalStamp ? readSqliteWalCommitToken(path) : null;
      const value = parseOpenDatabase(db${parseArg});
      if (verifyConsistent && !verifyConsistent()) {
        continue;
      }
      const walTokenAfter = walTokenBefore !== null ? readSqliteWalCommitToken(path) : null;
      const stableWalToken = walTokenBefore !== null && walTokenBefore === walTokenAfter ? walTokenAfter : null;
      Object.defineProperty(value, 'snapshotStamp', { value: snapshotStamp, configurable: true });
      if (snapshotStamp !== null) {
        cache.delete(path);
        if (cache.size >= DATABASE_CACHE_LIMIT) cache.delete(cache.keys().next().value);
        cache.set(path, { stamp: snapshotStamp, mainStamp, walToken: stableWalToken, value });
      }
      return value;`]
  ]);
}

// 6. 优化 analytics.mjs：目录级单次 realpath + 活跃 SHM/WAL 零连接校验 + 修复 includeT3Acp 默认开启下的全量无变更短路直返
function patchAnalytics(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('function sameCachedEvents(')) {
    return superseded('PR #429 analytics refresh cache guards already upstreamed');
  }
  if (!text.includes('const refreshDb = refreshActive && (Boolean(walStamp) || Number.parseFloat(mainStamp) >= activeCutoff);')) {
    return superseded('analytics.mjs scan loop changed upstream');
  }
  return edited(text, [
    ['analytics-skip-live-archive-normalize',
      `      if (Array.isArray(records)) archived = records.filter(r => r && typeof r.id === 'string' &&
        typeof r.conversationId === 'string' && Array.isArray(r.retryErrors)).map(r => normalizeArchivedEvent(r, source));`,
      `      const preCutoff = now - ARCHIVE_RETENTION_MS;
      if (Array.isArray(records)) archived = records.filter(r => r && typeof r.id === 'string' &&
        typeof r.conversationId === 'string' && !parsedIds.has(r.conversationId) &&
        (typeof r.timestampMs !== 'number' || r.timestampMs >= preCutoff) && Array.isArray(r.retryErrors)).map(r => normalizeArchivedEvent(r, source));`],
    ['analytics-async-cold-archive',
      '  const mustSyncWrite = force || !currentStamp || dirDeleted || loadedFromDisk;',
      `  ${marker}\n  const mustSyncWrite = force || !currentStamp || dirDeleted;`],
    ['analytics-track-unchanged-flag',
      '  const seenDbDevInos = new Set();',
      '  const seenDbDevInos = new Set();\n  let anyDataChanged = false;'],
    ['analytics-fast-dir-scan-exact-wal',
      /    let entries = \[\];\r?\n    try \{ entries = readdirSync\(convDir\); \} catch \{\}\r?\n    const files = entries\.filter\(name => DB_FILE_NAME_RE\.test\(name\)\);[\s\S]*?        \} else if \(force \|\| cacheMiss\) continue;\r?\n      \}/,
      match => {
        const hasOrca = match.includes("source === 'orca'");
        return `    let entries = [];
    try { entries = readdirSync(convDir); } catch {}
    const entrySet = new Set(entries);
    let convCanonDir = '';
    try {
      const resolvedReal = typeof realpathSync.native === 'function' ? realpathSync.native(convDir) : realpathSync(convDir);
      convCanonDir = usageDirKey(resolvedReal);
    } catch {
      convCanonDir = usageDirKey(resolve(convDir));
    }
    const scanNowMs = Date.now();
    const files = entries.filter(name => DB_FILE_NAME_RE.test(name));
    const cacheableFiles = [];
    let dirChanged = false, dirParsedCount = 0;
    const dirActiveFiles = new Set();
    for (const file of files) {
      const databasePath = join(convDir, file);
      let lst = null;
      try { lst = lstatSync(databasePath); } catch { continue; }
      let dbId, mainStamp;
      if (lst.isSymbolicLink()) {
        dbId = canonicalPathIdentity(databasePath);
        if (!dbId.isFile) continue;
        mainStamp = fileStamp(databasePath);
      } else {
        if (!lst.isFile()) continue;
        const canonPath = convCanonDir + sep + usageDirKey(file);
        const devIno = lst.ino ? \`\${lst.dev}:\${lst.ino}\` : '';
        dbId = { canonPath, devIno, isFile: true, isDirectory: false };
        mainStamp = \`\${lst.mtimeMs}:\${lst.size}\`;
      }
      if (seenDbCanonPaths.has(dbId.canonPath) || (dbId.devIno && seenDbDevInos.has(dbId.devIno))) {
        continue;
      }
      seenDbCanonPaths.add(dbId.canonPath);
      if (dbId.devIno) seenDbDevInos.add(dbId.devIno);

      activeFiles.add(databasePath);
      dirActiveFiles.add(databasePath);
      const id = file.slice(0, -3);
      const walStamp = (entrySet.has(\`\${file}-wal\`) || lst.mtimeMs >= scanNowMs - 10000)
        ? walFileStamp(\`\${databasePath}-wal\`)
        : '';
      const stamp = walStamp === null ? null : \`\${mainStamp}|\${walStamp}\`;
      const cached = fileEventsCache.get(databasePath);
      const walActive = Boolean(walStamp) && (
        Boolean(cached?.dbRef) ||
        Number.parseFloat(walStamp) >= scanNowMs - 60000 ||
        lst.mtimeMs >= scanNowMs - 60000 ||
        entrySet.has(\`\${file}-shm\`)
      );
      const refreshDb = refreshActive && (walActive || lst.mtimeMs >= scanNowMs - 5000);
      const cacheMiss = stamp === null || cached?.stamp !== stamp;
      let events = cached?.events;
      let effectiveStamp = stamp;
      if (force || cacheMiss || refreshDb) {
        const db = readDatabase(dataDir, id, {
          force: force || stamp === null,
          recheck: !force && refreshDb,
          walStamp,
          noSidecarWrites: readOnly,
          ...(readOnly ? { maxStageBytes, stageBudget } : {})
        });
        if (db) {
          effectiveStamp = 'snapshotStamp' in db ? db.snapshotStamp : stamp;
          if (!force && cached?.dbRef === db && Array.isArray(cached.events)) {
            events = cached.events;
            if (effectiveStamp !== null && cached.stamp !== effectiveStamp) {
              cached.stamp = effectiveStamp;
            }
          } else {
            ${hasOrca ? `const isExternal = source === 't3' || source === 'orca';
            events = requestEvents(db, id, undefined, undefined, { source }).map(event => (
              isExternal
                ? { ...event, source, ...(!event.accountEmail ? { unattributedExternal: true } : {}) }
                : { ...event, source }
            ));` : `events = requestEvents(db, id).map(event => (
              source === 't3'
                ? { ...event, source: 't3', ...(!event.accountEmail ? { unattributedExternal: true } : {}) }
                : { ...event, source }
            ));`}
            const prevEv = cached?.events;
            const prevLast = prevEv?.[events.length - 1];
            const nextLast = events[events.length - 1];
            const sameEvents = !force && Array.isArray(prevEv) && prevEv.length === events.length &&
              (events.length === 0 || (
                prevLast?.id === nextLast?.id &&
                prevLast?.outputTokens === nextLast?.outputTokens &&
                prevLast?.durationMs === nextLast?.durationMs &&
                prevLast?.cacheReadTokens === nextLast?.cacheReadTokens &&
                prevLast?.retries === nextLast?.retries
              ));
            if (effectiveStamp !== null) {
              const nextCacheEntry = { stamp: effectiveStamp, events: sameEvents ? prevEv : events };
              Object.defineProperty(nextCacheEntry, 'dbRef', { value: db, configurable: true });
              fileEventsCache.set(databasePath, nextCacheEntry);
              if (!sameEvents) {
                dirChanged = true;
                dirParsedCount++;
              }
            }
            if (sameEvents) events = prevEv;
          }
        } else if (force || cacheMiss) continue;
      }`;
      }],
    ['analytics-mark-any-changed',
      '    if (dirChanged) markDbCacheDirty(dataDir);',
      '    if (dirChanged) { anyDataChanged = true; markDbCacheDirty(dataDir); }'],
    ['analytics-archive-changed-flag',
      '    } else {\n      dirArchived = mergeUsageArchive(dataDir, source, parsedIds, liveEvents, nowMs, {',
      '    } else {\n      anyDataChanged = true;\n      dirArchived = mergeUsageArchive(dataDir, source, parsedIds, liveEvents, nowMs, {'],
    ['analytics-fast-return-unchanged-with-t3',
      /  if \(includeT3Acp( \|\| includeOrcaAcp)?\) \{\r?\n    appendEvents\(archivedEvents, loadOrphanedExternalArchives\(primaryDir, activeExternalCacheDirs, Date\.now\(\), force(, \{ includeT3Acp, includeOrcaAcp \})?\)\);\r?\n  \}\r?\n  for \(const event of archivedEvents\) \{\r?\n    const sourceSet = parsedConversations\[event\.source \|\| 'app'\];\r?\n    if \(\(!sourceSet \|\| !sourceSet\.has\(event\.conversationId\)\) && !unique\.has\(event\.id\)\) unique\.set\(event\.id, event\);\r?\n  \}\r?\n  for \(const cachedPath of fileEventsCache\.keys\(\)\) \{\r?\n    if \(!activeFiles\.has\(cachedPath\)\) fileEventsCache\.delete\(cachedPath\);\r?\n  \}\r?\n  const requests = \[\.\.\.unique\.values\(\)\]\.sort\(\(a,b\) => \(b\.timestampMs \|\| 0\) - \(a\.timestampMs \|\| 0\)\);/,
      (_m, orcaCond = '', orcaArg = '') => `  let orphanEvents = [];
  if (includeT3Acp${orcaCond}) {
    orphanEvents = loadOrphanedExternalArchives(primaryDir, activeExternalCacheDirs, Date.now(), force${orcaArg});
    appendEvents(archivedEvents, orphanEvents);
  }
  const orphanSig = orphanEvents.length ? \`\${orphanEvents.length}:\${orphanEvents[0]?.id || ''}:\${orphanEvents[orphanEvents.length - 1]?.id || ''}\` : '0';
  for (const cachedPath of fileEventsCache.keys()) {
    if (!activeFiles.has(cachedPath)) { fileEventsCache.delete(cachedPath); anyDataChanged = true; }
  }
  if (!force && !anyDataChanged && cache?.dir === cacheKey && cache?.orphanSig === orphanSig) {
    cache.at = Date.now();
    return cache.value;
  }
  for (const event of archivedEvents) {
    const sourceSet = parsedConversations[event.source || 'app'];
    if ((!sourceSet || !sourceSet.has(event.conversationId)) && !unique.has(event.id)) unique.set(event.id, event);
  }
  const requests = [...unique.values()].sort((a,b) => (b.timestampMs || 0) - (a.timestampMs || 0));`],
    ['analytics-store-orphan-sig',
      '  cache = { dir: cacheKey, at: Date.now(), value }; return value;',
      '  cache = { dir: cacheKey, at: Date.now(), orphanSig, value }; return value;']
  ]);
}

// 7. 优化 native-host.mjs：合入 PR #411 subagentStatsCache 扩容与快照直读（已移除 2200ms 同步阻塞预热定时器，改为仅前端悬停按需预热）
function patchNativeHost(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  const hasPeek = text.includes('function peekSessionSnapshot(');
  const edits = [];
  const hookVarsOld = 'const hookVars=[resolved.names.resolve,resolved.names.segment,resolved.names.menu,resolved.names.sidebarItems].filter(Boolean);';
  if (text.includes(hookVarsOld)) {
    edits.push([
      'host-hook-native-context-menu',
      hookVarsOld,
      `${marker}const hookVars=[resolved.names.resolve,resolved.names.segment,resolved.names.menu,resolved.names.sidebarItems,resolved.names.nativeContextMenu].filter(Boolean);`
    ]);
  }
  if (!hasPeek && text.includes('  const sessionFileSnapshots = new Map();\n  const sessionReads = new Map();') && text.includes('if (subagentStatsCache.size >= 128)')) {
    edits.push(
      ['host-peek-session-snapshot',
        '  const sessionFileSnapshots = new Map();\n  const sessionReads = new Map();',
        `  ${marker}\n  const sessionFileSnapshots = new Map();\n  const sessionReads = new Map();\n  function peekSessionSnapshot(id, stamp, appDataDir = getAppDataDir()) {\n    if (!stamp || parseSessionData !== defaultParseSessionData) return null;\n    const cached = sessionFileSnapshots.get(JSON.stringify([appDataDir, id]));\n    return cached?.stamp === stamp ? cached.resolve : null;\n  }`],
      ['host-subagent-cache-1024',
        `                    const resolve = await loadSessionSnapshot(id, stamp !== '0:0|0:0|0:0|0:0|0:0|0:0' ? stamp : null, appDataDir);
                    const parsed = resolve();
                    summary = summarizeSubagentSession(parsed, rates, { pricingMode });
                    if (summary && stamp !== '0:0|0:0|0:0|0:0|0:0|0:0') {
                      if (subagentStatsCache.size >= 128) subagentStatsCache.delete(subagentStatsCache.keys().next().value);
                      subagentStatsCache.set(cacheKey, { stamp, pricingStamp, summary });
                    }`,
        `                    const hasRealFiles = Boolean(stamp && stamp !== '0:0|0:0|0:0|0:0|0:0|0:0');
                    const warmResolve = hasRealFiles ? peekSessionSnapshot(id, stamp, appDataDir) : null;
                    const parsed = warmResolve
                      ? warmResolve()
                      : parseSessionData(id, { includeSessions: false, strict: true, appDataDir });
                    summary = summarizeSubagentSession(parsed, rates, { pricingMode });
                    if (summary && hasRealFiles) {
                      if (subagentStatsCache.size >= 1024) subagentStatsCache.delete(subagentStatsCache.keys().next().value);
                      subagentStatsCache.set(cacheKey, { stamp, pricingStamp, summary });
                    }`]
    );
  }
  if (!edits.length) return superseded('native-host anchors not applicable on this baseline');
  return edited(text, edits);
}

// 8. 优化 native-ui.js：Boundary 自愈重试防锁死、PR #411 >400 子智能体防自驱逐死循环、按需悬停/聚焦意图预加载
function patchNativeUi(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  const edits = [];

  const boundaryOld = `    let renderError='';
    const Boundary=R.Component?class extends R.Component{
      constructor(props){super(props);this.state={failed:false};}
      static getDerivedStateFromError(){return{failed:true};}
      componentDidCatch(error){renderError=error?.message||String(error||'');try{console.error('[agy-powertools] render error:',error);}catch{}}
      render(){return this.state.failed?(this.props.page?h('div',{role:'alert',className:'p-6 text-muted-foreground'},uiText('Powertools 需要更新','Powertools needs an update')):null):this.props.children;}
    }:null;`;

  if (text.includes(boundaryOld) && !text.includes('agy-boundary-retry')) {
    edits.push(['ui-boundary-self-heal', boundaryOld, `    ${marker}
    let renderError='';
    const Boundary=R.Component?class extends R.Component{
      constructor(props){super(props);this.state={failed:false,pathKey:typeof location==='object'?\`\${location.pathname}\${location.search}\`:''};}
      static getDerivedStateFromError(){return{failed:true};}
      componentDidCatch(error){if(this.props?.page)renderError=error?.message||String(error||'');try{console.error('[agy-powertools] render error:',error);}catch{}}
      componentDidUpdate(){
        if(!this.state.failed)return;
        const curKey=typeof location==='object'?\`\${location.pathname}\${location.search}\`:'';
        if(curKey!==this.state.pathKey){if(this.props?.page)renderError='';this.setState({failed:false,pathKey:curKey});}
      }
      render(){
        if(!this.state.failed)return this.props.children;
        if(!this.props.page)return null;
        return h('div',{role:'alert',className:'p-6 text-muted-foreground',style:{display:'flex',alignItems:'center',gap:12}},
          h('span',null,uiText('Powertools 页面渲染异常，可点击重试恢复','Powertools encountered a render error')),
          h('button',{type:'button','data-testid':'agy-boundary-retry',onClick:()=>{renderError='';this.setState({failed:false,pathKey:typeof location==='object'?\`\${location.pathname}\${location.search}\`:''});},style:{padding:'4px 10px',borderRadius:6,border:'1px solid var(--border)',background:'var(--secondary)',color:'var(--foreground)',fontSize:12,cursor:'pointer'}},uiText('重试加载','Retry')));
      }
    }:null;`]);
  }

  if (!text.includes('SUBAGENT_MAX_TRACKED') && text.includes('if (subagentFetchedSig.size > 400) {')) {
    edits.push(
      ['ui-subagent-ordered-cap',
        `      const activeIds = byNewest.filter(s => s.status === 'running' || s.status === 'stopping').map(s => s.id);
      const orderedIds = [...new Set([...extraFetchIds, ...visibleDomIds, ...activeIds, ...byNewest.map(s => s.id)])];
      if (!orderedIds.length) return;`,
        `      const SUBAGENT_MAX_TRACKED = 4096;
      const SUBAGENT_CACHE_BASE_LIMIT = 400;
      const SUBAGENT_CACHE_TRIM_TARGET = 320;
      const activeIds = byNewest.filter(s => s.status === 'running' || s.status === 'stopping').map(s => s.id);
      const orderedIds = [...new Set([...extraFetchIds, ...visibleDomIds, ...activeIds, ...byNewest.map(s => s.id)])].slice(0, SUBAGENT_MAX_TRACKED);
      if (!orderedIds.length) return;
      const currentOrderedSet = new Set(orderedIds);`],
      ['ui-subagent-lru-preserve',
        `        for (const id of batch) subagentFetchedSig.set(id, batchSigs.get(id));
        if (subagentFetchedSig.size > 400) {
          for (const oldKey of subagentFetchedSig.keys()) {
            subagentFetchedSig.delete(oldKey);
            if (subagentFetchedSig.size <= 320) break;
          }
        }
        for (const [id, item] of Object.entries(res.items)) {
          subagentStats.set(id, item);
          updated = true;
        }
        if (updated) emit();
        if (hasMoreBackfill && !disposed) {
          subagentBatchTimer = setTimeout(() => {
            subagentBatchTimer = null;
            if (!disposed) syncSubagents(conversationId);
          }, 120);
        }`,
        `        for (const id of batch) {
          subagentFetchedSig.delete(id);
          subagentFetchedSig.set(id, batchSigs.get(id));
        }
        const sigLimit = Math.max(SUBAGENT_CACHE_BASE_LIMIT, currentOrderedSet.size + 64);
        const trimTarget = Math.max(SUBAGENT_CACHE_TRIM_TARGET, currentOrderedSet.size);
        if (subagentFetchedSig.size > sigLimit) {
          for (const oldKey of subagentFetchedSig.keys()) {
            if (currentOrderedSet.has(oldKey)) continue;
            subagentFetchedSig.delete(oldKey);
            subagentStats.delete(oldKey);
            if (subagentFetchedSig.size <= trimTarget) break;
          }
        }
        for (const [id, item] of Object.entries(res.items)) {
          subagentStats.set(id, item);
          updated = true;
        }
        if (updated) emit();
        if (hasMoreBackfill && !disposed && conversationId === currentId()) {
          subagentBatchTimer = setTimeout(() => {
            subagentBatchTimer = null;
            if (!disposed && conversationId === currentId()) syncSubagents(conversationId);
          }, 120);
        }`]
    );
  }

  if (text.includes('    mount(); void refresh();\n    setTimeout(restorePendingComposerDrafts, 600);')) {
    edits.push([
      'ui-hover-intent-preload',
      '    mount(); void refresh();\n    setTimeout(restorePendingComposerDrafts, 600);',
      `    mount(); void refresh();
    const warmDashboardOnIntent = e => {
      if (disposed || !options.enabled || dashboard || loadingDashboard) return;
      const hit = e?.target?.closest?.('[data-testid="agy-titlebar-quick-trigger"],[data-testid="agy-management-trigger"],a[href="/powertools"]');
      if (hit) void loadDashboard(false, { refreshQuota: false }).catch(() => {});
    };
    document.addEventListener?.('pointerover', warmDashboardOnIntent, { capture: true, passive: true, signal: signalController.signal });
    document.addEventListener?.('focusin', warmDashboardOnIntent, { capture: true, passive: true, signal: signalController.signal });
    if (typeof location === 'object' && location.pathname === '/powertools' && options.enabled && !dashboard && !loadingDashboard) {
      void loadDashboard(false, { refreshQuota: false }).catch(() => {});
    }
    setTimeout(restorePendingComposerDrafts, 600);`
    ]);
  }

  // 修复侧栏「未读 / 进行中」浮窗右键子菜单（复制会话 ID / 会话名称 / 项目名称 / 分支 / 拆分视图）：
  // 1) 阻止子菜单 mousedown 导致 Base UI Popover focus-out 提前卸载 DOM（此前点击在 mouseup 前就被销毁导致 onClick 永不执行）
  // 2) 为处于 [data-agy-powertools-root="conv-menu"] 内的非 Portal 子菜单显式补齐 __agyI18n.t 多语言翻译
  // 3) 对齐原生侧栏运行中会话同时显示「停止」与「归档」，并为 copyText 补充 execCommand('copy') 剪贴板兜底
  const copyTextOld = `    async function copyText(value) {
      try {
        await navigator.clipboard.writeText(value);
        notify?.({ title: uiText('已复制', 'Copied'), message: value, tag: 'agy-conv-copy-ok' });
      } catch {}
    }`;
  if (text.includes(copyTextOld)) {
    edits.push([
      'ui-copy-text-fallback',
      copyTextOld,
      `    ${marker}
    async function copyText(value) {
      let copied = false;
      try {
        await navigator.clipboard.writeText(value);
        copied = true;
      } catch {
        try {
          const ta = document.createElement('textarea');
          ta.value = String(value ?? '');
          ta.setAttribute('readonly', '');
          ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
          document.body?.appendChild(ta);
          ta.select();
          copied = Boolean(document.execCommand?.('copy'));
          ta.remove();
        } catch {}
      }
      if (copied) notify?.({ title: uiText('已复制', 'Copied'), message: value, tag: 'agy-conv-copy-ok' });
    }`
    ]);
  }

  const convMenuListHead = '    function ConversationMenuList({ items, onClose, onOpenSub, onCloseSub, activeSubKey, afterAction }) {\n      const rendered = [];';
  if (text.includes(convMenuListHead) && !text.includes('localizeConvMenuLabel')) {
    edits.push(
      [
        'ui-conv-menu-localize-helper',
        convMenuListHead,
        `    const localizeConvMenuLabel = label => {
      if (typeof label !== 'string' || !label) return label;
      if (!options.enabled || options.localizeHostUi === false) return label;
      if (typeof globalThis.__agyI18n?.t === 'function') {
        const tr = globalThis.__agyI18n.t(label, options.language);
        if (typeof tr === 'string' && tr) return tr;
      }
      return t(label);
    };
${convMenuListHead}`
      ],
      [
        'ui-conv-menu-list-labels',
        `          }, entry.label));
          continue;
        }
        const subItems = Array.isArray(entry.items) ? entry.items : (Array.isArray(entry.subItems) ? entry.subItems : null);
        if (entry.type === 'submenu' && subItems && subItems.length > 0) {
          const itemKey = entry.id || \`sub-\${i}\`;
          const isOpenSub = activeSubKey === itemKey;
          rendered.push(h('div', {
            key: itemKey,
            'data-agy-sub-active': isOpenSub ? 'true' : undefined,
            style: isOpenSub ? { background: 'var(--secondary)', borderRadius: 6 } : undefined,
            onMouseEnter: e => onOpenSub(itemKey, subItems, e.currentTarget),
            onMouseLeave: () => onCloseSub()
          }, h(GC, {
            icon: entry.icon || h(dq, { name: 'chevron_right', size: 16, className: 'shrink-0 text-secondary-foreground' }),
            disabled: Boolean(entry.disabled),
            'data-testid': entry.testId || \`agy-conv-sub-\${itemKey}\`,
            onClick: e => { e.preventDefault?.(); e.stopPropagation?.(); onOpenSub(itemKey, subItems, e.currentTarget); }
          }, h('span', { style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 12 } },
            h('span', null, entry.label),`,
        `          }, localizeConvMenuLabel(entry.label)));
          continue;
        }
        const subItems = Array.isArray(entry.items) ? entry.items : (Array.isArray(entry.subItems) ? entry.subItems : null);
        if (entry.type === 'submenu' && subItems && subItems.length > 0) {
          const itemKey = entry.id || \`sub-\${i}\`;
          const isOpenSub = activeSubKey === itemKey;
          rendered.push(h('div', {
            key: itemKey,
            'data-agy-sub-active': isOpenSub ? 'true' : undefined,
            style: isOpenSub ? { background: 'var(--secondary)', borderRadius: 6 } : undefined,
            onMouseEnter: e => onOpenSub(itemKey, subItems, e.currentTarget),
            onMouseLeave: () => onCloseSub()
          }, h(GC, {
            icon: entry.icon || h(dq, { name: 'chevron_right', size: 16, className: 'shrink-0 text-secondary-foreground' }),
            disabled: Boolean(entry.disabled),
            'data-testid': entry.testId || \`agy-conv-sub-\${itemKey}\`,
            onClick: e => { e.preventDefault?.(); e.stopPropagation?.(); onOpenSub(itemKey, subItems, e.currentTarget); }
          }, h('span', { style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 12 } },
            h('span', null, localizeConvMenuLabel(entry.label)),`
      ],
      [
        'ui-conv-menu-item-label',
        "          h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, entry.label),",
        "          h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, localizeConvMenuLabel(entry.label)),"
      ],
      [
        'ui-conv-menu-running-archive-parity',
        '        onArchiveClick: (!isArchived && !isRunning) ? (e => { void onArchiveToggle(true, nativeActions, e); }) : undefined,',
        '        onArchiveClick: !isArchived ? (e => { void onArchiveToggle(true, nativeActions, e); }) : undefined,'
      ],
      [
        'ui-conv-menu-fallback-running-archive',
        `              isRunning
                ? { id: 'stop', label: uiText('停止', 'Stop'), icon: h(dq, { name: 'stop_circle', size: 16, className: 'shrink-0 text-secondary-foreground' }), onClick: () => { void onStop(null); } }
                : { id: 'archive', label: uiText('归档', 'Archive'), icon: h(dq, { name: 'archive', size: 16, className: 'shrink-0 text-secondary-foreground' }), onClick: () => { void onArchiveToggle(true, null); } },`,
        `              ...(isRunning ? [{ id: 'stop', label: uiText('停止', 'Stop'), icon: h(dq, { name: 'stop_circle', size: 16, className: 'shrink-0 text-secondary-foreground' }), onClick: () => { void onStop(null); } }] : []),
              { id: 'archive', label: uiText('归档', 'Archive'), icon: h(dq, { name: 'archive', size: 16, className: 'shrink-0 text-secondary-foreground' }), onClick: () => { void onArchiveToggle(true, null); } },`
      ],
      [
        'ui-conv-submenu-focus-and-click-fix',
        `      return h(R.Fragment, null,
        h(HC, { open, onOpenChange: next => { if (!next) onClose(); }, disableMobileSheet: true },
          h(IC, { asChild: true }, h('span', { style: { position: 'fixed', left: x, top: y, width: 1, height: 1, pointerEvents: 'none' } })),
          h(JC, { side: 'bottom', align: 'start', sideOffset: 2, className: 'min-w-[200px] p-1', 'data-testid': 'agy-conv-context-menu' },
            h(ConvMenuBoundary, { fallback: renderFallback },
              h(NativeConversationMenuItems, {
                conversationId, summary, isUnread, isRunning, isArchived,
                onClose, onOpenRename, onOpenDelete, onToggleUnread, onTogglePin, onArchiveToggle, onStop,
                onOpenSub: openSub, onCloseSub: closeSub, activeSubKey: subState?.key || '', afterAction,
                fallback: renderFallback
              })))),
        subState && h('div', {
          'data-testid': 'agy-conv-context-submenu',
          onMouseEnter: () => { subHoverRef.current = true; clearTimeout(subTimerRef.current); },
          onMouseLeave: () => { subHoverRef.current = false; closeSub(); },
          onMouseDown: e => e.stopPropagation(),
          style: {
            position: 'fixed', left: subState.left, top: subState.top, zIndex: 99960,
            minWidth: 180, maxWidth: 240, maxHeight: 320, overflowY: 'auto',
            padding: 4, borderRadius: 10, border: '1px solid var(--border)',
            background: 'var(--card)', color: 'var(--foreground)',
            boxShadow: '0 10px 28px rgba(0,0,0,0.18), 0 2px 8px rgba(0,0,0,0.08)'
          }
        }, ...subState.items.map((sub, idx) => {
          if (!sub) return null;
          if (sub.type === 'separator') return h('div', { key: \`ssep-\${idx}\`, style: { height: 1, margin: '4px 6px', background: 'var(--border)' } });
          if (sub.type === 'label') return h('div', { key: \`slabel-\${idx}\`, style: { padding: '4px 8px', fontSize: 12, color: 'var(--muted-foreground)' } }, sub.label);
          const subHandler = typeof sub.onClick === 'function' ? sub.onClick : (typeof sub.action === 'function' ? sub.action : null);
          const subDisabled = Boolean(sub.disabled || !subHandler);
          const subDestructive = Boolean(sub.destructive);
          return h('button', {
            key: sub.id || \`subitem-\${idx}\`,
            type: 'button',
            disabled: subDisabled,
            'data-testid': sub.testId,
            onClick: e => {
              if (subDisabled) return;
              onClose();
              try { subHandler(e); } catch {}
              afterAction();
            },
            style: {
              display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '6px 8px',
              borderRadius: 6, border: 'none', background: 'transparent',
              color: subDestructive ? 'var(--destructive, var(--error, #ef4444))' : 'var(--foreground)',
              fontSize: 13, textAlign: 'left', cursor: subDisabled ? 'default' : 'pointer',
              opacity: subDisabled ? 0.5 : 1
            }
          }, sub.icon, h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, sub.label));
        })));`,
        `      const keepSub = () => { subHoverRef.current = true; clearTimeout(subTimerRef.current); };
      return h(R.Fragment, null,
        h(HC, {
          open,
          onOpenChange: (next, details) => {
            if (!next) {
              if (subHoverRef.current) { details?.cancel?.(); return; }
              onClose();
            }
          },
          disableMobileSheet: true
        },
          h(IC, { asChild: true }, h('span', { style: { position: 'fixed', left: x, top: y, width: 1, height: 1, pointerEvents: 'none' } })),
          h(JC, { side: 'bottom', align: 'start', sideOffset: 2, className: 'min-w-[200px] p-1', 'data-testid': 'agy-conv-context-menu' },
            h(ConvMenuBoundary, { fallback: renderFallback },
              h(NativeConversationMenuItems, {
                conversationId, summary, isUnread, isRunning, isArchived,
                onClose, onOpenRename, onOpenDelete, onToggleUnread, onTogglePin, onArchiveToggle, onStop,
                onOpenSub: openSub, onCloseSub: closeSub, activeSubKey: subState?.key || '', afterAction,
                fallback: renderFallback
              })))),
        subState && h('div', {
          role: 'menu',
          'data-testid': 'agy-conv-context-submenu',
          onMouseEnter: keepSub,
          onPointerEnter: keepSub,
          onPointerDown: e => { keepSub(); e.stopPropagation?.(); },
          onMouseLeave: () => { subHoverRef.current = false; closeSub(); },
          onMouseDown: e => { keepSub(); e.preventDefault?.(); e.stopPropagation?.(); },
          style: {
            position: 'fixed', left: subState.left, top: subState.top, zIndex: 99960,
            minWidth: 180, maxWidth: 240, maxHeight: 320, overflowY: 'auto',
            padding: 4, borderRadius: 10, border: '1px solid var(--border)',
            background: 'var(--card)', color: 'var(--foreground)',
            boxShadow: '0 10px 28px rgba(0,0,0,0.18), 0 2px 8px rgba(0,0,0,0.08)'
          }
        }, ...subState.items.map((sub, idx) => {
          if (!sub) return null;
          if (sub.type === 'separator') return h('div', { key: \`ssep-\${idx}\`, style: { height: 1, margin: '4px 6px', background: 'var(--border)' } });
          if (sub.type === 'label') return h('div', { key: \`slabel-\${idx}\`, style: { padding: '4px 8px', fontSize: 12, color: 'var(--muted-foreground)' } }, localizeConvMenuLabel(sub.label));
          const subHandler = typeof sub.onClick === 'function' ? sub.onClick : (typeof sub.action === 'function' ? sub.action : null);
          const subDisabled = Boolean(sub.disabled || !subHandler);
          const subDestructive = Boolean(sub.destructive);
          return h('button', {
            key: sub.id || \`subitem-\${idx}\`,
            type: 'button',
            role: 'menuitem',
            disabled: subDisabled,
            'data-testid': sub.testId || (sub.id ? \`agy-conv-subitem-\${sub.id}\` : undefined),
            onMouseDown: e => { keepSub(); e.preventDefault?.(); e.stopPropagation?.(); },
            onMouseEnter: e => { if (!subDisabled && e?.currentTarget?.style) e.currentTarget.style.background = 'var(--secondary)'; },
            onMouseLeave: e => { if (e?.currentTarget?.style) e.currentTarget.style.background = 'transparent'; },
            onClick: e => {
              if (subDisabled) return;
              subHoverRef.current = false;
              let res;
              try { res = subHandler(e); } catch {}
              Promise.resolve(res).catch(() => {}).finally(() => {
                onClose();
                afterAction();
              });
            },
            style: {
              display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '6px 8px',
              borderRadius: 6, border: 'none', background: 'transparent',
              color: subDestructive ? 'var(--destructive, var(--error, #ef4444))' : 'var(--foreground)',
              fontSize: 13, textAlign: 'left', cursor: subDisabled ? 'default' : 'pointer',
              opacity: subDisabled ? 0.5 : 1
            }
          }, sub.icon, h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, localizeConvMenuLabel(sub.label)));
        })));`
      ]
    );
  }

  // 修复 Antigravity 2.39.0 原生系统右键菜单（window.electronNative.showContextMenu -> Menu.buildFromTemplate）未汉化问题
  const menuHookAnchor = '    if (typeof originalMenu === \'function\') writeNativeHook(menuName, extendedMenu);';
  const menuDisposeAnchor = '        if (readNativeHook(menuName) === extendedMenu) writeNativeHook(menuName, originalMenu);';
  if (!text.includes('localizeNativeMenuItems') && text.includes(menuHookAnchor) && text.includes(menuDisposeAnchor)) {
    edits.push(
      [
        'ui-native-os-context-menu-i18n',
        menuHookAnchor,
        `${menuHookAnchor}
    ${marker}
    const nativeContextMenuName = globalThis.__agyNativeBindings?.names?.nativeContextMenu || '';
    const originalNativeContextMenu = readNativeHook(nativeContextMenuName);
    const localizeNativeMenuItems = list => {
      if (!Array.isArray(list) || !list.length) return list;
      if (!options.enabled || options.localizeHostUi === false || options.language === 'en') return list;
      const translate = globalThis.__agyI18n?.t;
      if (typeof translate !== 'function') return list;
      let changed = false;
      const mapped = list.map(entry => {
        if (!entry || typeof entry !== 'object') return entry;
        let next = entry;
        if (typeof entry.label === 'string' && entry.label) {
          const tr = translate(entry.label, options.language);
          if (typeof tr === 'string' && tr && tr !== entry.label) {
            const safeLabel = (!entry.label.includes('&') && tr.includes('&')) ? tr.replaceAll('&', '&&') : tr;
            next = { ...next, label: safeLabel };
            changed = true;
          }
        }
        if (Array.isArray(entry.items) && entry.items.length) {
          const sub = localizeNativeMenuItems(entry.items);
          if (sub !== entry.items) {
            next = next === entry ? { ...entry, items: sub } : { ...next, items: sub };
            changed = true;
          }
        }
        if (Array.isArray(entry.submenu) && entry.submenu.length) {
          const sub = localizeNativeMenuItems(entry.submenu);
          if (sub !== entry.submenu) {
            next = next === entry ? { ...entry, submenu: sub } : { ...next, submenu: sub };
            changed = true;
          }
        }
        return next;
      });
      return changed ? mapped : list;
    };
    const localizedNativeContextMenu = function (items, ...rest) {
      return originalNativeContextMenu.call(this, localizeNativeMenuItems(items), ...rest);
    };
    if (typeof originalNativeContextMenu === 'function') writeNativeHook(nativeContextMenuName, localizedNativeContextMenu);`
      ],
      [
        'ui-native-os-context-menu-dispose',
        menuDisposeAnchor,
        `${menuDisposeAnchor}
        if (nativeContextMenuName && readNativeHook(nativeContextMenuName) === localizedNativeContextMenu) writeNativeHook(nativeContextMenuName, originalNativeContextMenu);`
      ]
    );
  }

  if (!edits.length) return superseded('native-ui optimizations not applicable on this baseline');
  return edited(text, edits);
}

function patchExternalCompaction(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  const edits = [];
  if (text.includes('  onStart,\n  onCommit,\n  now,')) {
    edits.push([
      'compaction-default-callbacks',
      '  onStart,\n  onCommit,\n  now,',
      `  ${marker}\n  onStart = () => {},\n  onCommit = () => {},\n  now = () => Date.now(),`
    ]);
  }
  if (/^[ \t]*candidate\.summary = notes\[0\];/m.test(text) && !text.includes('CONTEXT_COMPACTION_FAILED')) {
    edits.push([
      'compaction-reject-blank-summary',
      /^([ \t]*)candidate\.summary = notes\[0\];/m,
      (_m, indent) => `${indent}if (typeof notes[0] !== 'string' || !notes[0].trim()) {\n${indent}  throw Object.assign(new Error('No compaction summary'), { code: 'CONTEXT_COMPACTION_FAILED' });\n${indent}}\n${indent}candidate.summary = notes[0].trim();`
    ]);
  }
  if (!edits.length) return superseded('external-compaction already hardened');
  return edited(text, edits);
}

function patchSidecarUi(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  const pollOld = `      async function poll() {
        const requestId = ++nextUpdateRequest;
        statusPollInFlight++;
        try {
          const res = await fetch(authUrl('/api/status'), { headers: authHeaders(false) });
          if (!res.ok) return;
          const data = await res.json();
          if (requestId < lastAppliedStatusRequest) return;
          lastAppliedStatusRequest = requestId;
          applyStatus(data, requestId);
        } catch {} finally {
          statusPollInFlight--;
        }
      }`;
  const timerOld = `      applyStatus({ healthy: false, enabled: true, language: currentLang });
      void poll();
      setInterval(poll, 3000);`;
  if (!text.includes(pollOld) || !text.includes(timerOld)) {
    return superseded('sidecar-ui poll loop already throttled');
  }
  return edited(text, [
    ...(text.includes('          if (fromUpdatePoll && !statusPollInFlight) void poll();') ? [[
      'sidecar-ui-from-update-poll-force',
      '          if (fromUpdatePoll && !statusPollInFlight) void poll();',
      '          if (fromUpdatePoll && !statusPollInFlight) void poll(true);'
    ]] : []),
    ...(text.includes(`          clearInterval(updatePollTimer);
          updatePollTimer = setInterval(async () => {
            const requestId = ++nextUpdateRequest;
            try {
              const sr = await fetch(authUrl('/api/update/status'), { headers: authHeaders(false) });
              if (sr.ok) applyUpdateProgress(await sr.json(), requestId, { fromUpdatePoll: true });
            } catch {}
          }, 900);`) ? [[
      'sidecar-ui-update-poll-deadport-backoff',
      `          clearInterval(updatePollTimer);
          updatePollTimer = setInterval(async () => {
            const requestId = ++nextUpdateRequest;
            try {
              const sr = await fetch(authUrl('/api/update/status'), { headers: authHeaders(false) });
              if (sr.ok) applyUpdateProgress(await sr.json(), requestId, { fromUpdatePoll: true });
            } catch {}
          }, 900);`,
      `          clearInterval(updatePollTimer);
          let updatePollErrors = 0;
          updatePollTimer = setInterval(async () => {
            if (typeof document !== 'undefined' && document.hidden === true) return;
            const requestId = ++nextUpdateRequest;
            try {
              const sr = await fetch(authUrl('/api/update/status'), { headers: authHeaders(false) });
              if (sr.ok) {
                updatePollErrors = 0;
                applyUpdateProgress(await sr.json(), requestId, { fromUpdatePoll: true });
              } else if (++updatePollErrors >= 3 && updatePollTimer) {
                clearInterval(updatePollTimer);
                updatePollTimer = null;
              }
            } catch {
              if (++updatePollErrors >= 3 && updatePollTimer) {
                clearInterval(updatePollTimer);
                updatePollTimer = null;
              }
            }
          }, 900);`
    ]] : []),
    [
      'sidecar-ui-poll-visibility-and-deadport-backoff',
      pollOld,
      `      ${marker}
      let consecutivePollErrors = 0;
      async function poll(force = false) {
        if (!force && typeof document !== 'undefined' && document.hidden === true) return;
        if (!force && consecutivePollErrors >= 3) return;
        const requestId = ++nextUpdateRequest;
        statusPollInFlight++;
        try {
          const res = await fetch(authUrl('/api/status'), { headers: authHeaders(false) });
          if (!res.ok) { consecutivePollErrors++; return; }
          consecutivePollErrors = 0;
          const data = await res.json();
          if (requestId < lastAppliedStatusRequest) return;
          lastAppliedStatusRequest = requestId;
          applyStatus(data, requestId);
        } catch {
          consecutivePollErrors++;
        } finally {
          statusPollInFlight--;
        }
      }`
    ],
    ...(text.includes('          lastAppliedStatusRequest = nextUpdateRequest + 1;\n          await poll();') ? [[
      'sidecar-ui-reenable-force-poll',
      '          lastAppliedStatusRequest = nextUpdateRequest + 1;\n          await poll();',
      '          lastAppliedStatusRequest = nextUpdateRequest + 1;\n          consecutivePollErrors = 0;\n          await poll(true);'
    ]] : []),
    [
      'sidecar-ui-visibility-listener',
      timerOld,
      `      applyStatus({ healthy: false, enabled: true, language: currentLang });
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', () => {
          if (document.hidden !== true) {
            consecutivePollErrors = 0;
            void poll(true);
          }
        });
      }
      void poll(true);
      setInterval(() => poll(false), 3000);`
    ]
  ]);
}

export function apply(dir) {
  const targets = [
    ['lib/native-i18n.js', patchNativeI18n],
    ['lib/native-panels.js', patchNativePanels],
    ['lib/dashboard.mjs', patchDashboard],
    ['lib/native-bindings.js', patchNativeBindings],
    ['lib/database.mjs', patchDatabase],
    ['lib/analytics.mjs', patchAnalytics],
    ['lib/native-host.mjs', patchNativeHost],
    ['lib/native-ui.js', patchNativeUi]
  ];
  if (existsSync(join(dir, 'lib', 'sidecar-ui.mjs'))) {
    targets.push(['lib/sidecar-ui.mjs', patchSidecarUi]);
  }
  if (existsSync(join(dir, 'lib', 'external-compaction.mjs'))) {
    targets.push(['lib/external-compaction.mjs', patchExternalCompaction]);
  }
  return applyModule(dir, targets);
}

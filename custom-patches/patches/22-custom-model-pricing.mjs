import { applyAnchorEdits, applyModule } from '../lib/patch-utils.mjs';
import { superseded } from '../support/patch-scopes.mjs';

const marker = '/* __AGY_CUSTOM_MODEL_PRICING_V1__ */';

// 1. lib/pricing.mjs: 内置 Antigravity 实测扣额度倍率（Carbon 3×），并持久化 pricing-overrides.json 支持手动改价，refresh() 不丢失覆盖
function patchPricingMjs(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('pricing-overrides.json') && text.includes('setOverride')) {
    return superseded('Upstream pricing store already supports custom model pricing overrides');
  }

  const target = `  const snapshot = { rates: defaults, checkedAt: verifiedAt, source: SOURCE, status: 'snapshot' };
  const file = cachedJsonFile(path, data => {
    if (!Array.isArray(data?.rates)) return null;
    return { ...data, rates: [...data.rates, ...defaults.filter(r => !data.rates.some(p => p.model === r.model))] };
  });
  const get = () => file.read() ?? snapshot;
  return {get,async refresh(){
    const doFetch=fetcher||createProxyFetcher({...(home!==undefined?{home}:{}),...(env!==undefined?{env}:{})});
    const [mainRes,partnerRes]=await Promise.allSettled([
      doFetch(SOURCE,{headers:{Accept:'text/markdown'},signal:AbortSignal.timeout(10000),timeoutMs:10000}),
      doFetch(PARTNER_SOURCE,{signal:AbortSignal.timeout(8000),timeoutMs:8000})
    ]);
    if(mainRes.status!=='fulfilled'||!mainRes.value.ok)throw Error(\`价格查询失败 (\${mainRes.status==='fulfilled'?mainRes.value.status:'network'})\`);
    const rates=parseOfficialPricing(await mainRes.value.text());
    if(!rates.length)throw Error('官方价格页面格式已变化');
    let partnerRates=[];
    try{
      if(partnerRes.status==='fulfilled'&&partnerRes.value.ok){
        partnerRates=parsePartnerPricing(await partnerRes.value.text());
      }
    }catch{}
    const merged=[...rates,...(partnerRates.length?partnerRates:get().rates.filter(r=>r.model.startsWith('claude-')))];
    const data={rates:[...merged,...defaults.filter(r=>!merged.some(p=>p.model===r.model))],checkedAt:new Date().toISOString(),source:SOURCE,status:'live'};
    atomicWriteJson(path,data);
    file.invalidate();
    return data;
  }};`;

  const replacement = `  ${marker}
  const overridesPath = join(directory, 'pricing-overrides.json');
  const snapshot = { rates: defaults, checkedAt: verifiedAt, source: SOURCE, status: 'snapshot' };
  const roundPrice = v => Number(Number(v).toFixed(6));
  const parsePriceField = (val, { allowZero = true, max = 100000 } = {}) => {
    if (val === undefined || val === null || val === '') return undefined;
    const num = Number(val);
    if (!Number.isFinite(num)) return null;
    if (allowZero ? num < 0 : num <= 0) return null;
    if (num > max) return null;
    return roundPrice(num);
  };
  const sanitizeOverride = (raw, { strict = false } = {}) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      if (strict) throw Error('自定义价格参数无效');
      return null;
    }
    const multiplier = parsePriceField(raw.multiplier, { allowZero: false, max: 100 });
    const input = parsePriceField(raw.input);
    const output = parsePriceField(raw.output);
    const cache = parsePriceField(raw.cache);
    const cacheWrite = parsePriceField(raw.cacheWrite);
    if (multiplier === null) {
      if (strict) throw Error('计费倍率必须为 (0, 100] 之间的有效数字');
      return null;
    }
    if ([input, output, cache, cacheWrite].some(v => v === null)) {
      if (strict) throw Error('自定义单价必须为不小于 0 的有效数字');
      return null;
    }
    const entry = {};
    if (multiplier !== undefined) entry.multiplier = multiplier;
    if (input !== undefined) entry.input = input;
    if (output !== undefined) entry.output = output;
    if (cache !== undefined) entry.cache = cache;
    if (cacheWrite !== undefined) entry.cacheWrite = cacheWrite;
    if (!Object.keys(entry).length) {
      if (strict) throw Error('请至少提供计费倍率或一项自定义单价');
      return null;
    }
    entry.updatedAt = typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date().toISOString();
    return entry;
  };
  // Antigravity 实测扣额度倍率：Carbon 按官方 API 价 3 倍扣额度，其余模型按官方价（本机配额快照回归确认）
  const builtinQuotaWeights = Object.freeze({ 'gemini-4-carbon': Object.freeze({ multiplier: 3, builtin: true }) });
  const sameAsBuiltin = (key, entry) => {
    const b = builtinQuotaWeights[key];
    if (!b || !entry) return false;
    const keys = Object.keys(entry).filter(k => k !== 'updatedAt');
    return keys.length === 1 && keys[0] === 'multiplier' && entry.multiplier === b.multiplier;
  };
  const emptyOverrides = Object.freeze({});
  const overridesFile = cachedJsonFile(overridesPath, data => {
    const rawMap = data && typeof data === 'object' && !Array.isArray(data)
      ? (data.overrides && typeof data.overrides === 'object' && !Array.isArray(data.overrides) ? data.overrides : data)
      : null;
    if (!rawMap) return emptyOverrides;
    const clean = {};
    for (const [rawModel, rawEntry] of Object.entries(rawMap)) {
      const key = modelKey(rawModel);
      if (!key) continue;
      const entry = sanitizeOverride(rawEntry);
      if (entry && !sameAsBuiltin(key, entry)) clean[key] = entry;
    }
    return clean;
  });
  const file = cachedJsonFile(path, data => {
    if (!Array.isArray(data?.rates)) return null;
    return { ...data, rates: [...data.rates, ...defaults.filter(r => !data.rates.some(p => p.model === r.model))] };
  });
  const getBase = () => file.read() ?? snapshot;
  const readOverrides = () => overridesFile.read() ?? emptyOverrides;
  const applyOverrideToRate = (baseRate, ov) => {
    const scale = v => (ov.multiplier != null && Number.isFinite(v) ? roundPrice(v * ov.multiplier) : v);
    const input = ov.input !== undefined ? ov.input : scale(baseRate.input);
    const output = ov.output !== undefined ? ov.output : scale(baseRate.output);
    const cache = ov.cache !== undefined ? ov.cache : scale(baseRate.cache);
    const hasCacheWrite = ov.cacheWrite !== undefined || baseRate.cacheWrite != null;
    const cacheWrite = ov.cacheWrite !== undefined ? ov.cacheWrite : (baseRate.cacheWrite != null ? scale(baseRate.cacheWrite) : undefined);
    const nextRate = baseRate.next && typeof baseRate.next === 'object'
      ? {
          ...baseRate.next,
          input: ov.input !== undefined ? ov.input : scale(baseRate.next.input),
          output: ov.output !== undefined ? ov.output : scale(baseRate.next.output),
          cache: ov.cache !== undefined ? ov.cache : scale(baseRate.next.cache),
          ...(ov.cacheWrite !== undefined || baseRate.next.cacheWrite != null
            ? { cacheWrite: ov.cacheWrite !== undefined ? ov.cacheWrite : scale(baseRate.next.cacheWrite) }
            : {}),
          officialInput: baseRate.next.input,
          officialOutput: baseRate.next.output,
          officialCache: baseRate.next.cache,
          ...(baseRate.next.cacheWrite != null ? { officialCacheWrite: baseRate.next.cacheWrite } : {})
        }
      : undefined;
    return {
      ...baseRate,
      input,
      output,
      cache,
      ...(hasCacheWrite ? { cacheWrite, ...(baseRate.cacheWriteTtl ? {} : { cacheWriteTtl: '5m' }) } : {}),
      ...(nextRate ? { next: nextRate } : {}),
      ...(ov.builtin ? { quotaDefault: true } : { custom: true }),
      ...(ov.multiplier != null ? { multiplier: ov.multiplier } : {}),
      officialInput: baseRate.input,
      officialOutput: baseRate.output,
      officialCache: baseRate.cache,
      ...(baseRate.cacheWrite != null ? { officialCacheWrite: baseRate.cacheWrite } : {})
    };
  };
  const applyOverridesToData = (base, overrides) => {
    const effective = { ...builtinQuotaWeights, ...overrides };
    const seen = new Set();
    const mergedRates = base.rates.map(rate => {
      const key = modelKey(rate.model);
      seen.add(key);
      const ov = effective[key];
      return ov ? applyOverrideToRate(rate, ov) : rate;
    });
    for (const [model, ov] of Object.entries(overrides)) {
      if (seen.has(model)) continue;
      if (ov.input !== undefined && ov.output !== undefined && ov.cache !== undefined) {
        mergedRates.push({
          model,
          input: ov.input,
          output: ov.output,
          cache: ov.cache,
          ...(ov.cacheWrite !== undefined ? { cacheWrite: ov.cacheWrite, cacheWriteTtl: '5m' } : {}),
          verifiedAt: String(ov.updatedAt || verifiedAt).slice(0, 10),
          custom: true,
          ...(ov.multiplier != null ? { multiplier: ov.multiplier } : {}),
          officialInput: null,
          officialOutput: null,
          officialCache: null
        });
      }
    }
    return { ...base, rates: mergedRates };
  };
  let mergedCache = null;
  const get = () => {
    const base = getBase();
    const overrides = readOverrides();
    if (mergedCache && mergedCache.base === base && mergedCache.overrides === overrides) {
      return mergedCache.value;
    }
    const value = applyOverridesToData(base, overrides);
    mergedCache = { base, overrides, value };
    return value;
  };
  const getOverrides = () => Object.fromEntries(
    Object.entries(readOverrides()).map(([k, v]) => [k, { ...v }])
  );
  const writeOverrides = next => {
    atomicWriteJson(overridesPath, { overrides: next });
    overridesFile.invalidate();
    mergedCache = null;
    return get();
  };
  const clearOverride = model => {
    if (!model || model === '*') return writeOverrides({});
    const key = modelKey(model);
    if (!key) return get();
    const next = getOverrides();
    delete next[key];
    return writeOverrides(next);
  };
  const setOverride = (model, patch) => {
    const key = modelKey(model);
    if (!key) throw Error('模型名称无效');
    if (patch == null) return clearOverride(key);
    const entry = sanitizeOverride(patch, { strict: true });
    if (sameAsBuiltin(key, entry)) return clearOverride(key);
    entry.updatedAt = new Date().toISOString();
    const existsInBase = getBase().rates.some(r => modelKey(r.model) === key);
    if (!existsInBase && (entry.input === undefined || entry.output === undefined || entry.cache === undefined)) {
      throw Error('自定义新模型必须提供输入、输出与缓存单价');
    }
    const next = getOverrides();
    next[key] = entry;
    return writeOverrides(next);
  };
  return {get,getOverrides,setOverride,clearOverride,async refresh(){
    const doFetch=fetcher||createProxyFetcher({...(home!==undefined?{home}:{}),...(env!==undefined?{env}:{})});
    const [mainRes,partnerRes]=await Promise.allSettled([
      doFetch(SOURCE,{headers:{Accept:'text/markdown'},signal:AbortSignal.timeout(10000),timeoutMs:10000}),
      doFetch(PARTNER_SOURCE,{signal:AbortSignal.timeout(8000),timeoutMs:8000})
    ]);
    if(mainRes.status!=='fulfilled'||!mainRes.value.ok)throw Error(\`价格查询失败 (\${mainRes.status==='fulfilled'?mainRes.value.status:'network'})\`);
    const rates=parseOfficialPricing(await mainRes.value.text());
    if(!rates.length)throw Error('官方价格页面格式已变化');
    let partnerRates=[];
    try{
      if(partnerRes.status==='fulfilled'&&partnerRes.value.ok){
        partnerRates=parsePartnerPricing(await partnerRes.value.text());
      }
    }catch{}
    const merged=[...rates,...(partnerRates.length?partnerRates:getBase().rates.filter(r=>r.model.startsWith('claude-')))];
    const data={rates:[...merged,...defaults.filter(r=>!merged.some(p=>p.model===r.model))],checkedAt:new Date().toISOString(),source:SOURCE,status:'live'};
    atomicWriteJson(path,data);
    file.invalidate();
    mergedCache = null;
    return applyOverridesToData(data, readOverrides());
  }};`;

  return applyAnchorEdits(text, {
    marker,
    edits: [['pricing-store-overrides', target, replacement]]
  });
}

// 2. lib/quota.mjs: 为 checkpoint 附加轻量 priceBasis 签名，改价时自动重算并在历史回退时防混减
function patchQuotaMjs(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('priceBasis')) {
    return superseded('Upstream quota tracker already tracks checkpoint priceBasis');
  }

  const helperAnchor = 'export function createQuotaTracker(directory) {';
  const helperInsert = `${marker}
function poolPriceBasis(rates, poolKey, hasArgonPool, pricingMode, refMs) {
  if (!poolKey || !Array.isArray(rates) || !rates.length) return '';
  const parts = [];
  for (const rate of rates) {
    if (!rate || typeof rate.model !== 'string') continue;
    if (requestQuotaPoolKey(rate.model, hasArgonPool) !== poolKey) continue;
    const untilMs = rate.until ? Date.parse(rate.until) : NaN;
    const expired = Boolean(rate.next && Number.isFinite(untilMs) && Number.isFinite(refMs) && refMs >= untilMs);
    const useNext = Boolean(rate.until && rate.next && (pricingMode === 'standard' || expired));
    const eff = useNext ? rate.next : rate;
    const i = Number.isFinite(eff?.input) ? eff.input : '';
    const c = Number.isFinite(eff?.cache) ? eff.cache : '';
    const o = Number.isFinite(eff?.output) ? eff.output : '';
    const sched = (!useNext && rate.until && rate.next)
      ? \`@\${rate.until}:\${rate.next.input}/\${rate.next.cache}/\${rate.next.output}\`
      : '';
    parts.push(\`\${rate.model}=\${i}/\${c}/\${o}\${sched}\`);
  }
  if (!parts.length) return '';
  parts.sort();
  return parts.join(',');
}

export function createQuotaTracker(directory) {`;

  // Beta 基线（v2.21.0-beta.2+）：具备 hasMatchingPriceBasis 与新版 recoverCheckpoint
  if (text.includes('const hasMatchingPriceBasis = cp =>')) {
    return applyAnchorEdits(text, {
      marker,
      edits: [
        ['quota-price-basis-helper', helperAnchor, helperInsert],
        [
          'quota-current-cp-price-basis',
          `          const currentCp = {
            atMs: now,
            fraction,
            observedCost,
            observedTokens,
            observedRequests: count,
            unpricedRequests,
            unpricedTokens,
            pricingMode,
            ...(sharedQuotaPool ? { sharedQuotaPool: true } : {})
          };`,
          `          const currentPriceBasis = poolPriceBasis(rates, poolKey, hasArgonPool, pricingMode, earliestRequestMs);
          const currentCp = {
            atMs: now,
            fraction,
            observedCost,
            observedTokens,
            observedRequests: count,
            unpricedRequests,
            unpricedTokens,
            pricingMode,
            ...(currentPriceBasis ? { priceBasis: currentPriceBasis } : {}),
            ...(sharedQuotaPool ? { sharedQuotaPool: true } : {})
          };`
        ],
        [
          'quota-recover-cp-price-basis',
          `              if (recomputed.observedTokens >= cp.observedTokens && recomputed.observedRequests >= cp.observedRequests) {
                return { ...cp, ...recomputed, pricingMode, ...(sharedQuotaPool ? { sharedQuotaPool: true } : {}) };
              }`,
          `              if (recomputed.observedTokens >= cp.observedTokens && recomputed.observedRequests >= cp.observedRequests) {
                return { ...cp, ...recomputed, pricingMode, ...(currentPriceBasis ? { priceBasis: currentPriceBasis } : {}), ...(sharedQuotaPool ? { sharedQuotaPool: true } : {}) };
              }`
        ],
        [
          'quota-match-price-basis',
          `            const hasMatchingPriceBasis = cp => !modesCanDiffer || (cp.pricingMode || 'promo') === pricingMode;`,
          `            const hasMatchingPriceBasis = cp => (!modesCanDiffer || (cp.pricingMode || 'promo') === pricingMode) && (!cp.priceBasis || !currentPriceBasis || cp.priceBasis === currentPriceBasis);`
        ]
      ]
    });
  }

  // Main 基线（v2.20.0+）：使用 segCostComplete 与旧版/新版 recoverCheckpoint
  const mainRecoverV1 = `              const recovered = recomputed.observedTokens >= cp.observedTokens && (
                recomputed.observedRequests > cp.observedRequests ||
                (recomputed.observedRequests === cp.observedRequests && (
                  Math.abs(recomputed.observedCost - cp.observedCost) > 1e-9 ||
                  recomputed.unpricedRequests !== (cp.unpricedRequests ?? 0)
                ))
              );
              return recovered
                ? { ...cp, ...recomputed, ...(sharedQuotaPool ? { sharedQuotaPool: true } : {}) }
                : cp;`;
  const mainRecoverV1Replacement = `              const recovered = recomputed.observedTokens >= cp.observedTokens && (
                recomputed.observedRequests > cp.observedRequests ||
                (recomputed.observedRequests === cp.observedRequests && (
                  Math.abs(recomputed.observedCost - cp.observedCost) > 1e-9 ||
                  recomputed.unpricedRequests !== (cp.unpricedRequests ?? 0) ||
                  (currentPriceBasis && cp.priceBasis !== currentPriceBasis)
                ))
              );
              return recovered
                ? { ...cp, ...recomputed, ...(currentPriceBasis ? { priceBasis: currentPriceBasis } : {}), ...(sharedQuotaPool ? { sharedQuotaPool: true } : {}) }
                : cp;`;
  const mainRecoverV2 = `              const recovered = recomputed.observedRequests > cp.observedRequests ||
                Math.abs(recomputed.observedCost - cp.observedCost) > 1e-9 ||
                recomputed.unpricedRequests !== (cp.unpricedRequests ?? 0);
              return recovered
                ? { ...cp, ...recomputed, ...(sharedQuotaPool ? { sharedQuotaPool: true } : {}) }
                : cp;`;
  const mainRecoverV2Replacement = `              const recovered = recomputed.observedRequests > cp.observedRequests ||
                Math.abs(recomputed.observedCost - cp.observedCost) > 1e-9 ||
                recomputed.unpricedRequests !== (cp.unpricedRequests ?? 0) ||
                (currentPriceBasis && cp.priceBasis !== currentPriceBasis);
              return recovered
                ? { ...cp, ...recomputed, ...(currentPriceBasis ? { priceBasis: currentPriceBasis } : {}), ...(sharedQuotaPool ? { sharedQuotaPool: true } : {}) }
                : cp;`;
  const [mainRecoverTarget, mainRecoverReplacement] = text.includes(mainRecoverV2)
    ? [mainRecoverV2, mainRecoverV2Replacement]
    : [mainRecoverV1, mainRecoverV1Replacement];

  return applyAnchorEdits(text, {
    marker,
    edits: [
      ['quota-price-basis-helper', helperAnchor, helperInsert],
      [
        'quota-main-current-cp-price-basis',
        `          const currentCp = {
            atMs: now,
            fraction,
            observedCost,
            observedTokens,
            observedRequests: count,
            unpricedRequests,
            pricingMode,
            ...(sharedQuotaPool ? { sharedQuotaPool: true } : {})
          };`,
        `          const currentPriceBasis = poolPriceBasis(rates, poolKey, hasArgonPool, pricingMode, cycleStartMs);
          const currentCp = {
            atMs: now,
            fraction,
            observedCost,
            observedTokens,
            observedRequests: count,
            unpricedRequests,
            pricingMode,
            ...(currentPriceBasis ? { priceBasis: currentPriceBasis } : {}),
            ...(sharedQuotaPool ? { sharedQuotaPool: true } : {})
          };`
      ],
      [
        'quota-main-recover-cp-price-basis',
        mainRecoverTarget,
        mainRecoverReplacement
      ],
      [
        'quota-main-match-price-basis',
        `            let segCostComplete = true;
            // Preserve the measured prefix when a later scan loses local history (without a known remote gap).
            if (historyRegressed && !hasRemoteGap && points[0].observedRequests > 0) {
              segDelta = 1 - points[0].fraction;
              segCost = points[0].observedCost;
              segTokens = points[0].observedTokens;
              segReqs = points[0].observedRequests;
              segCostComplete = (points[0].unpricedRequests ?? 0) === 0;
            }
            let runStart = points[0];
            for (let i = 1; i <= points.length; i++) {
              const runEnd = points[i - 1], next = points[i];
              // Split on history regression and every zero-request drop, including known remote gaps.
              if (next && next.observedRequests >= runEnd.observedRequests && next.observedTokens >= runEnd.observedTokens &&
                (next.observedRequests > runEnd.observedRequests || next.fraction >= runEnd.fraction)) continue;

              // Net the whole run so intermediate bounces cancel and local spend stays included.
              const dFrac = runStart.fraction - runEnd.fraction;
              const dCost = runEnd.observedCost - runStart.observedCost;
              const dTok = runEnd.observedTokens - runStart.observedTokens;
              const dReqs = runEnd.observedRequests - runStart.observedRequests;
              if (dFrac > 0 && dReqs > 0 && dTok > 0) {
                segDelta += dFrac;
                segCost += dCost;
                segTokens += dTok;
                segReqs += dReqs;
                // A change in pricing coverage makes the cost delta unsafe to extrapolate.
                const dUnpriced = (runEnd.unpricedRequests ?? 0) - (runStart.unpricedRequests ?? 0);
                if (dUnpriced !== 0 || dCost < 0) segCostComplete = false;
              }
              runStart = next;
            }`,
        `            let segCostComplete = true;
            const hasMatchingPriceBasis = cp => !cp.priceBasis || !currentPriceBasis || cp.priceBasis === currentPriceBasis;
            // Preserve the measured prefix when a later scan loses local history (without a known remote gap).
            if (historyRegressed && !hasRemoteGap && points[0].observedRequests > 0) {
              segDelta = 1 - points[0].fraction;
              const matchingPriceBasis = hasMatchingPriceBasis(points[0]);
              segCost = matchingPriceBasis ? points[0].observedCost : 0;
              segTokens = points[0].observedTokens;
              segReqs = points[0].observedRequests;
              segCostComplete = matchingPriceBasis && (points[0].unpricedRequests ?? 0) === 0;
            }
            let runStart = points[0];
            for (let i = 1; i <= points.length; i++) {
              const runEnd = points[i - 1], next = points[i];
              // Split on history regression and every zero-request drop, including known remote gaps.
              if (next && next.observedRequests >= runEnd.observedRequests && next.observedTokens >= runEnd.observedTokens &&
                (next.observedRequests > runEnd.observedRequests || next.fraction >= runEnd.fraction)) continue;

              // Net the whole run so intermediate bounces cancel and local spend stays included.
              const dFrac = runStart.fraction - runEnd.fraction;
              const matchingPriceBasis = hasMatchingPriceBasis(runStart) && hasMatchingPriceBasis(runEnd);
              const dCost = matchingPriceBasis ? runEnd.observedCost - runStart.observedCost : 0;
              const dTok = runEnd.observedTokens - runStart.observedTokens;
              const dReqs = runEnd.observedRequests - runStart.observedRequests;
              if (dFrac > 0 && dReqs > 0 && dTok > 0) {
                segDelta += dFrac;
                segCost += dCost;
                segTokens += dTok;
                segReqs += dReqs;
                // A change in pricing coverage makes the cost delta unsafe to extrapolate.
                const dUnpriced = (runEnd.unpricedRequests ?? 0) - (runStart.unpricedRequests ?? 0);
                if (!matchingPriceBasis || dUnpriced !== 0 || dCost < 0) segCostComplete = false;
              }
              runStart = next;
            }`
      ]
    ]
  });
}

// 3. lib/native-host.mjs: 新增 pricing.setOverride 与 pricing.clearOverride RPC 分支
function patchNativeHostMjs(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes("request.method === 'pricing.setOverride'")) {
    return superseded('Upstream native-host already handles pricing.setOverride RPC');
  }

  return applyAnchorEdits(text, {
    marker,
    edits: [
      [
        'host-pricing-override-rpc',
        `        else if (request.method === 'pricing.refresh') {
          reply = await pricing.refresh();
          triggerFxRefresh({ force: true });
        }`,
        `        else if (request.method === 'pricing.refresh') {
          reply = await pricing.refresh();
          triggerFxRefresh({ force: true });
        }
        ${marker}
        else if (request.method === 'pricing.setOverride') {
          const p = (request.params && typeof request.params === 'object') ? request.params : request;
          const model = typeof p.model === 'string' ? p.model : '';
          const patch = (p.override && typeof p.override === 'object') ? p.override : p;
          reply = pricing.setOverride(model, patch);
        }
        else if (request.method === 'pricing.clearOverride') {
          const p = (request.params && typeof request.params === 'object') ? request.params : request;
          const model = typeof p.model === 'string' ? p.model : '*';
          reply = pricing.clearOverride(model);
        }`
      ]
    ]
  });
}

// 4. lib/native-panels.js: Pricing 面板显示 Antigravity 实际扣额度单价说明、额度倍率标签、行内倍率与 USD 单价编辑
function patchNativePanelsJs(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('agy-price-quota-note') || (
    text.includes('agy-price-edit-save') &&
    text.includes("env.request(method,params)") &&
    text.includes("updatePricing('pricing.setOverride'") &&
    text.includes("updatePricing('pricing.clearOverride'")
  )) {
    return superseded('Upstream Pricing panel already includes custom price editing');
  }

  return applyAnchorEdits(text, {
    marker,
    edits: [
      [
        'panels-pricing-custom-css',
        '.pt-price-controls{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap}',
        `.pt-price-controls{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap}
      .pt-price-model-row{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}
      .pt-price-custom-tag{display:inline-flex;align-items:center;font-size:10.5px;line-height:16px;padding:0 6px;border-radius:4px;font-weight:var(--agy-fw-semibold,600);white-space:nowrap;border:1px solid color-mix(in srgb,var(--primary) 36%,var(--border));background:color-mix(in srgb,var(--primary) 14%,transparent);color:var(--primary)}
      .pt-price-orig{display:block;font-size:10.5px;line-height:1.2;margin-top:1px;color:var(--muted-foreground);text-decoration:line-through;opacity:.78}
      .pt-price-actions{display:inline-flex;align-items:center;justify-content:flex-end;gap:2px}
      .pt-price-edit-row,.pt-price-edit-row td{height:auto!important}
      .pt-price-edit-row td{padding:10px 11px!important;background:color-mix(in srgb,var(--secondary) 36%,transparent)}
      .pt-price-edit-box{display:flex;flex-direction:column;gap:8px}
      .pt-price-edit-grid{display:grid;grid-template-columns:repeat(5,minmax(78px,1fr));gap:8px;align-items:end}
      .pt-price-edit-field{display:flex;flex-direction:column;gap:3px;min-width:0}
      .pt-price-edit-field label{font-size:11px;color:var(--muted-foreground);white-space:nowrap}
      .pt-price-edit-field .pt-acct-input{height:28px;padding:0 8px;font-size:12px;border-radius:6px}
      .pt-price-edit-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}`
      ],
      [
        'panels-pricing-state-hooks',
        `    function Pricing({dashboard}){
      const [busy,setBusy]=R.useState(false),[error,setError]=R.useState('');`,
        `    function Pricing({dashboard}){
      ${marker}
      const [busy,setBusy]=R.useState(false),[error,setError]=R.useState('');
      const [editingModel,setEditingModel]=R.useState('');
      const [draft,setDraft]=R.useState({multiplier:'',input:'',output:'',cache:'',cacheWrite:''});`
      ],
      [
        'panels-pricing-handlers',
        `      const refresh=async()=>{setBusy(true);setError('');try{await env.request('pricing.refresh');await Promise.all([env.refreshState?.(),env.loadDashboard(true,{refreshQuota:false})]);}catch(e){setError(e.message);}finally{setBusy(false);}};`,
        `      const reloadPricing=async()=>{await Promise.all([env.refreshState?.(),env.loadDashboard(true,{refreshQuota:true,replacePending:true})]);};
      const refresh=async()=>{setBusy(true);setError('');try{await env.request('pricing.refresh');await reloadPricing();}catch(e){setError(e.message);}finally{setBusy(false);}};
      const applyOverride=async(model,patch)=>{setBusy(true);setError('');try{await env.request('pricing.setOverride',{model,...patch});setEditingModel('');await reloadPricing();}catch(e){setError(e?.message||String(e));}finally{setBusy(false);}};
      const resetOverride=async model=>{setBusy(true);setError('');try{await env.request('pricing.clearOverride',{model});if(model==='*'||editingModel===model)setEditingModel('');await reloadPricing();}catch(e){setError(e?.message||String(e));}finally{setBusy(false);}};
      const fmtDraftNum=v=>v==null||!Number.isFinite(Number(v))?'':String(Number(Number(v).toFixed(6)));
      const officialOf=(rate,active)=>({
        input:active?.officialInput??rate?.officialInput??active?.input??rate?.input??null,
        output:active?.officialOutput??rate?.officialOutput??active?.output??rate?.output??null,
        cache:active?.officialCache??rate?.officialCache??active?.cache??rate?.cache??null,
        cacheWrite:active?.officialCacheWrite??rate?.officialCacheWrite??active?.cacheWrite??rate?.cacheWrite??null
      });
      const openEditor=(id,rate,active)=>{
        if(editingModel===id){setEditingModel('');return;}
        setError('');
        setEditingModel(id);
        setDraft({
          multiplier:rate?.multiplier!=null?fmtDraftNum(rate.multiplier):'',
          input:fmtDraftNum(active?.input??rate?.input),
          output:fmtDraftNum(active?.output??rate?.output),
          cache:fmtDraftNum(active?.cache??rate?.cache),
          cacheWrite:fmtDraftNum(active?.cacheWrite??rate?.cacheWrite)
        });
      };
      const onMultiplierInput=(val,off)=>{
        const m=Number(val);
        if(val.trim()!==''&&Number.isFinite(m)&&m>0&&m<=100){
          setDraft(prev=>({
            ...prev,
            multiplier:val,
            input:off.input!=null?fmtDraftNum(off.input*m):prev.input,
            output:off.output!=null?fmtDraftNum(off.output*m):prev.output,
            cache:off.cache!=null?fmtDraftNum(off.cache*m):prev.cache,
            cacheWrite:off.cacheWrite!=null?fmtDraftNum(off.cacheWrite*m):prev.cacheWrite
          }));
        }else{
          setDraft(prev=>({...prev,multiplier:val}));
        }
      };
      const saveEditor=async id=>{
        const mRaw=String(draft.multiplier||'').trim();
        if(mRaw!==''){
          const m=Number(mRaw);
          if(!Number.isFinite(m)||m<=0||m>100){setError(text('倍率需在 0 到 100 之间','Multiplier must be between 0 and 100'));return;}
          await applyOverride(id,{multiplier:m});
          return;
        }
        const patch={};
        for(const k of ['input','output','cache','cacheWrite']){
          const raw=String(draft[k]||'').trim();
          if(raw==='')continue;
          const num=Number(raw);
          if(!Number.isFinite(num)||num<0){setError(text('请输入有效的非负 USD 单价','Enter valid non-negative USD prices'));return;}
          patch[k]=num;
        }
        if(!Object.keys(patch).length){setError(text('请填写倍率或至少一项单价','Enter a multiplier or at least one price'));return;}
        await applyOverride(id,patch);
      };`
      ],
      [
        'panels-pricing-toolbar-controls',
        `            h(Uy,{variant:'secondary',size:'sm',onClick:()=>{void refresh();},disabled:busy,'data-testid':'agy-price-refresh'},text(busy?'正在拉取…':'重新拉取价格',busy?'Fetching…':'Fetch prices again')))),`,
        `            h(Uy,{variant:'secondary',size:'sm',onClick:()=>{void refresh();},disabled:busy,'data-testid':'agy-price-refresh'},text(busy?'正在拉取…':'重新拉取价格',busy?'Fetching…':'Fetch prices again')))),
        h('div',{className:'pt-muted','data-testid':'agy-price-quota-note',style:{fontSize:'12px',lineHeight:1.5}},text('表中是 Antigravity 实际扣额度用的单价：Carbon 按官方 API 价的 3 倍扣，其余模型按官方价；带删除线的是官方原价。','Prices below are what Antigravity actually charges against your quota: Carbon at 3x its official API price, other models at official price. Struck-through values are official list prices.')),`
      ],
      [
        'panels-pricing-row-model-badge',
        `              return h('tr',{key:id,'data-model':id},
                h('td',null,
                  h('div',{className:'pt-price-model'},id),`,
        `              const off=officialOf(rate,active);
              const isEditing=!isOrchestrator&&editingModel===id;
              return h(R.Fragment,{key:id},
                h('tr',{'data-model':id},
                h('td',null,
                  h('div',{className:'pt-price-model pt-price-model-row'},
                    h('span',null,id),
                    !isOrchestrator&&(rate?.custom||rate?.quotaDefault)&&h('span',{
                      className:'pt-price-custom-tag',
                      'data-testid':\`agy-price-custom-badge-\${id}\`,
                      'data-pt-tip':rate.quotaDefault
                        ?text(\`Antigravity 按官方价 \${rate.multiplier} 倍扣这个模型的额度\`,\`Antigravity charges \${rate.multiplier}x official price against quota\`)
                        :rate.multiplier!=null
                          ?text(\`你手动设为官方价 \${rate.multiplier} 倍\`,\`Manually set to \${rate.multiplier}x official price\`)
                          :text('你手动修改过单价','Manually edited price')
                    },rate.quotaDefault?text(\`额度 \${rate.multiplier}×\`,\`Quota \${rate.multiplier}×\`):rate.multiplier!=null?\`\${rate.multiplier}×\`:text('自定义','Custom'))),`
      ],
      [
        'panels-pricing-row-actions-and-editor',
        `                isOrchestrator
                  ?h('td',{colSpan:5,className:'numeric pt-muted'},text('按实际规划 / 执行模型计价','Priced by underlying planner / execution model'))
                  :h(R.Fragment,null,
                    ...[active?.input,active?.output,active?.cache,active?.cacheWrite].map((value,index)=>h('td',{key:index,className:'numeric','data-pt-tip':index===3&&active?.cacheWriteTtl?text('5 分钟缓存写入','5-minute cache write'):undefined},formatUnitRate(value))),
                    h('td',{className:'numeric'},rate?.source&&h('a',{href:rate.source,target:'_blank',rel:'noopener noreferrer','aria-label':t('官方价格'),className:'text-muted-foreground hover:text-foreground'},icon('open_in_new')))));`,
        `                isOrchestrator
                  ?h('td',{colSpan:5,className:'numeric pt-muted'},text('按实际规划 / 执行模型计价','Priced by underlying planner / execution model'))
                  :h(R.Fragment,null,
                    ...[active?.input,active?.output,active?.cache,active?.cacheWrite].map((value,index)=>{
                      const origVal=[off.input,off.output,off.cache,off.cacheWrite][index];
                      const showOrig=Boolean((rate?.custom||rate?.quotaDefault)&&origVal!=null&&value!=null&&Math.abs(Number(origVal)-Number(value))>1e-9);
                      return h('td',{key:index,className:'numeric','data-pt-tip':index===3&&active?.cacheWriteTtl?text('5 分钟缓存写入','5-minute cache write'):undefined},
                        formatUnitRate(value),
                        showOrig&&h('span',{className:'pt-price-orig'},formatUnitRate(origVal)));
                    }),
                    h('td',{className:'numeric'},
                      h('div',{className:'pt-price-actions'},
                        h(Uy,{variant:'ghost',size:'icon',type:'button',className:'h-7 w-7',disabled:busy,tooltip:text('编辑价格','Edit price'),'aria-label':text('编辑价格','Edit price'),'data-testid':\`agy-price-edit-\${id}\`,onClick:()=>openEditor(id,rate,active)},icon('edit',14)),
                        rate?.custom&&h(Uy,{variant:'ghost',size:'icon',type:'button',className:'h-7 w-7',disabled:busy,tooltip:text('恢复默认','Reset to default'),'aria-label':text('恢复默认','Reset to default'),'data-testid':\`agy-price-reset-\${id}\`,onClick:()=>{void resetOverride(id);}},icon('refresh',14)),
                        /^https?:\\/\\//i.test(rate?.source||'')&&h('a',{href:rate.source,target:'_blank',rel:'noopener noreferrer','aria-label':t('官方价格'),className:'text-muted-foreground hover:text-foreground inline-flex items-center justify-center h-7 w-7'},icon('open_in_new',14)))))),
                isEditing&&h('tr',{className:'pt-price-edit-row','data-edit-model':id},
                  h('td',{colSpan:6},
                    h('div',{className:'pt-price-edit-box',onKeyDown:e=>{if(e.key==='Enter'){e.preventDefault();void saveEditor(id);}else if(e.key==='Escape'){e.preventDefault();setEditingModel('');}}},
                      h('div',{className:'pt-price-edit-grid'},
                        h('div',{className:'pt-price-edit-field'},
                          h('label',null,text('倍率 (×)','Multiplier (×)')),
                          h('input',{className:'pt-acct-input tabular-nums',type:'number',step:'any',min:'0.01',max:'100',disabled:busy||off.input==null,placeholder:'3',value:draft.multiplier,onChange:e=>onMultiplierInput(e.target.value,off),'data-testid':'agy-price-edit-multiplier','aria-label':text('计费倍率','Price multiplier')})),
                        h('div',{className:'pt-price-edit-field'},
                          h('label',null,text('输入 (USD)','Input (USD)')),
                          h('input',{className:'pt-acct-input tabular-nums',type:'number',step:'any',min:'0',disabled:busy,value:draft.input,onChange:e=>setDraft(prev=>({...prev,multiplier:'',input:e.target.value})),'data-testid':'agy-price-edit-input','aria-label':text('输入单价 (USD)','Input price (USD)')})),
                        h('div',{className:'pt-price-edit-field'},
                          h('label',null,text('输出 (USD)','Output (USD)')),
                          h('input',{className:'pt-acct-input tabular-nums',type:'number',step:'any',min:'0',disabled:busy,value:draft.output,onChange:e=>setDraft(prev=>({...prev,multiplier:'',output:e.target.value})),'data-testid':'agy-price-edit-output','aria-label':text('输出单价 (USD)','Output price (USD)')})),
                        h('div',{className:'pt-price-edit-field'},
                          h('label',null,text('缓存读取 (USD)','Cache read (USD)')),
                          h('input',{className:'pt-acct-input tabular-nums',type:'number',step:'any',min:'0',disabled:busy,value:draft.cache,onChange:e=>setDraft(prev=>({...prev,multiplier:'',cache:e.target.value})),'data-testid':'agy-price-edit-cache','aria-label':text('缓存读取单价 (USD)','Cache read price (USD)')})),
                        h('div',{className:'pt-price-edit-field'},
                          h('label',null,text('缓存写入 (USD)','Cache write (USD)')),
                          h('input',{className:'pt-acct-input tabular-nums',type:'number',step:'any',min:'0',disabled:busy,placeholder:text('可选','Optional'),value:draft.cacheWrite,onChange:e=>setDraft(prev=>({...prev,multiplier:'',cacheWrite:e.target.value})),'data-testid':'agy-price-edit-cache-write','aria-label':text('缓存写入单价 (USD)','Cache write price (USD)')}))),
                      h('div',{className:'pt-price-edit-foot'},
                        h('span',{className:'pt-muted'},text('按 USD / 1M tokens 编辑保存（输入倍率可按官方价联动换算）','Edit in USD / 1M tokens (multiplier auto-scales official rates)')),
                        h('div',{className:'pt-price-controls'},
                          h(Uy,{variant:'ghost',size:'sm',type:'button',disabled:busy,onClick:()=>setEditingModel(''),'data-testid':'agy-price-edit-cancel'},text('取消','Cancel')),
                          h(Uy,{variant:'primary',size:'sm',type:'button',disabled:busy,onClick:()=>{void saveEditor(id);},'data-testid':'agy-price-edit-save'},text('保存','Save'))))))));`
      ]
    ]
  });
}

export function apply(dir) {
  return applyModule(dir, [
    ['lib/pricing.mjs', patchPricingMjs],
    ['lib/quota.mjs', patchQuotaMjs],
    ['lib/native-host.mjs', patchNativeHostMjs],
    ['lib/native-panels.js', patchNativePanelsJs]
  ]);
}

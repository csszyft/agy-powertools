import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { atomicWriteJson } from './atomic-fs.mjs';
import { createProxyFetcher } from './proxy.mjs';
const SOURCE = 'https://aistudio.google.com/docs/pricing';
const verifiedAt = '2026-11-19';
// Official Standard API prices, USD per million tokens. Output includes thinking.
const baseline = [
  { model: 'gemini-carbon', input:4, cache:.2, output:20 },
  { model: 'gemini-argon', input:4, cache:.2, output:20 },
  { model: 'gemini-neon', input:3, cache:.15, output:15 },
  { model: 'gemini-hydrogen', input:1.5, cache:.075, output:7.5 },
  { model: 'gemini-helium', input:1.5, cache:.075, output:7.5, verifiedAt: '2026-12-19' }
].map(r=>({source:SOURCE,verifiedAt,...r}));
const flashBaseline = [
  { model: 'gemini-3.5-flash', input:1.5, cache:.15, output:9 },
  { model: 'gemini-3.5-flash-lite', input:.3, cache:.03, output:2.5 },
  { model: 'gemini-3.7-flash', input:1.5, cache:.15, output:7.5 }
].map(rate => ({ ...rate, source: 'https://ai.google.dev/gemini-api/docs/pricing', verifiedAt: '2026-12-09' }));
const PARTNER_SOURCE='https://cloud.google.com/model-garden/partner-models/pricing';
const partnerBaseline=[{model:'claude-opus-5-5',input:4,output:20,cache:.2,cacheWrite:5,cacheWriteTtl:'5m'},{model:'claude-sonnet-5-5',input:2,output:10,cache:.1,cacheWrite:2.5,cacheWriteTtl:'5m'}].map(r=>({...r,source:PARTNER_SOURCE,verifiedAt}));
export function modelKey(label) { return String(label||'').toLowerCase().replace(/\([^)]*\)/g,'').trim().replace(/\s+/g,'-').replace(/(claude-(?:opus|sonnet|haiku)-\d+)\.(\d+)/,'$1-$2'); }
function pricingKey(request) {
  const raw = String(request?.model || '').trim();
  if (/orchestrator/i.test(raw)) {
    if (request?.role === 'execution' && /^orchestrator\b/i.test(raw)) return 'gemini-hydrogen';
    const claude = raw.match(/claude[\s-]*(opus|sonnet|haiku)[\s-]*(\d+)[.-](\d+)/i);
    if (claude) return `claude-${claude[1].toLowerCase()}-${claude[2]}-${claude[3]}`;
    const gFlash = raw.match(/gemini[\s-]*(\d+(?:\.\d+)?)[\s-]*flash(?<lite>[\s-]+lite)?/i);
    if (gFlash) return `gemini-${gFlash[1]}-flash${gFlash.groups.lite ? '-lite' : ''}`;
    if (/helium/i.test(raw)) return 'gemini-helium';
    if (/hydrogen/i.test(raw)) return 'gemini-hydrogen';
    if (/neon/i.test(raw)) return 'gemini-neon';
    if (/argon/i.test(raw)) return 'gemini-argon';
    if (/carbon/i.test(raw)) return 'gemini-carbon';
    if (request?.role === 'execution') return 'gemini-hydrogen';
    return 'gemini-carbon';
  }
  return modelKey(raw);
}
export function resolveRate(rate, { pricingMode = 'promo', date } = {}) {
  if (!rate) return null;
  const day = date || new Date().toISOString().slice(0, 10);
  const hasScheduled = Boolean(rate.until && rate.next);
  const standard = hasScheduled ? rate.next : rate;
  const promoActive = Boolean(hasScheduled && day < rate.until);
  const active = pricingMode === 'standard' ? standard : (hasScheduled && day >= rate.until ? rate.next : rate);
  return { active, standard, promo: hasScheduled ? rate : null, hasScheduled, promoActive, until: rate.until || null };
}
// Legacy "gemini-4-neon" and official "gemini-neon" are the same model.
export function canonicalRateModel(model) { return String(model || '').replace(/^gemini-4-(?=[a-z])/, 'gemini-'); }
function findRateByKey(key, rates) {
  let rate = rates.find(candidate => key === candidate.model);
  if (!rate) {
    for (const candidate of rates) {
      if (key.startsWith(`${candidate.model}-`) && (!rate || candidate.model.length > rate.model.length)) {
        // Flash Lite can have a different price from Flash.
        if (candidate.model.endsWith('-flash') && key.startsWith(`${candidate.model}-lite`)) continue;
        rate = candidate;
      }
    }
  }
  return rate || null;
}
function resolveActiveRate(request, rates, options = {}) {
  if (!request || !Array.isArray(rates) || !rates.length) return null;
  const key = pricingKey(request);
  let rate = findRateByKey(key, rates);
  if (!rate) {
    if (/^gemini-4-[a-z]/.test(key)) {
      rate = findRateByKey(`gemini-${key.slice('gemini-4-'.length)}`, rates);
    } else if (/^gemini-(?!\d)[a-z]/.test(key)) {
      rate = findRateByKey(`gemini-4-${key.slice('gemini-'.length)}`, rates);
    }
  }
  if (!rate) return null;
  const date = request.timestampMs ? new Date(request.timestampMs).toISOString().slice(0, 10) : options?.date;
  const pricingMode = options?.pricingMode === 'standard' ? 'standard' : 'promo';
  return resolveRate(rate, { pricingMode, date })?.active || null;
}
export function estimateCost(request, rates, options = {}) {
  const active = resolveActiveRate(request, rates, options);
  if (!active) return null;
  const finiteTokens = value => Number.isFinite(value) ? value : 0;
  const cost = (
    finiteTokens(request.inputTokens) * active.input +
    finiteTokens(request.cacheReadTokens) * active.cache +
    (options.includeCacheWrite ? finiteTokens(request.cacheWriteTokens) * (active.cacheWrite ?? 0) : 0) +
    finiteTokens(request.outputTokens) * active.output
  ) / 1e6;
  return Number.isFinite(cost) ? cost : null;
}
export function estimateCacheSavingsUsd(requests = [], rates = [], options = {}) {
  const list = Array.isArray(requests) ? requests : [];
  let savings = 0;
  for (const request of list) {
    const cacheRead = Number(request?.cacheReadTokens);
    if (!(Number.isFinite(cacheRead) && cacheRead > 0)) continue;
    const active = resolveActiveRate(request, rates, options);
    if (!active || !Number.isFinite(active.input) || !Number.isFinite(active.cache)) continue;
    const delta = Math.max(0, active.input - active.cache);
    if (delta > 0) savings += cacheRead * delta / 1e6;
  }
  return Number.isFinite(savings) && savings > 0 ? savings : 0;
}
export function parseOfficialPricing(markdown, date=new Date().toISOString().slice(0,10)) {
  if (typeof markdown !== 'string' || !markdown) return [];
  const rates=[];
  const stripStoragePrices=text=>String(text||'').replace(/\$[\d.]+\s*\/\s*[\d,]+\s*tokens\s+per\s+hour\s*\(storage price\)(?:\s+(?:through|starting)\s+[A-Z][a-z]+\s+\d{1,2},\s+\d{4}\.?)?/gi,' ');
  const extractPrices=(text, excludeStorage=false)=>{
    const sourceText=excludeStorage?stripStoragePrices(text):String(text||'');
    const lines=sourceText.split(/\r?\n/);
    const kept=(excludeStorage?lines.filter(line=>!/storage\s+price|\bper\s+hour\b/i.test(line)):lines).join('\n');
    return { text: kept, values: (kept.match(/\$([\d.]+)/g)||[]).map(s=>Number(s.slice(1))) };
  };
  const rowsToCells=rows=>{
    const header=rows.find(cells=>cells.some(cell=>/paid\s+tier/i.test(cell)));
    const paidIndex=header?header.findIndex(cell=>/paid\s+tier/i.test(cell)):-1;
    const cellFor=pattern=>{
      const row=rows.find(cells=>cells.length&&pattern.test(cells[0]));
      if(!row)return '';
      return row[paidIndex>=0?paidIndex:row.length-1]??'';
    };
    return { input: cellFor(/^Input price\b/i), output: cellFor(/^Output price\b/i), cache: cellFor(/^Context caching price\b/i) };
  };
  const parseHtmlTable=table=>rowsToCells(
    [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(row=>
      [...row[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(cell=>
        cell[1]
          .replace(/<!--[\s\S]*?-->/g,' ')
          .replace(/<br\s*\/?>/gi,'\n')
          .replace(/<\/(?:p|div|li)>/gi,'\n')
          .replace(/<\/?[a-z][^>]*>/gi,' ')
          .replace(/&lt;/gi,'<')
          .replace(/&gt;/gi,'>')
          .replace(/&amp;/gi,'&')
          .trim()
      )
    )
  );
  const parsePipeTable=text=>{
    const lines=text.split(/\r?\n/);
    const start=lines.findIndex(line=>/^\s*\|/.test(line));
    if(start<0)return { input:'', output:'', cache:'' };
    const tableLines=[];
    for(let i=start;i<lines.length&&/^\s*\|/.test(lines[i]);i++)tableLines.push(lines[i].trim());
    return rowsToCells(
      tableLines
        .map(line=>line.replace(/^\|/,'').replace(/\|$/,'').split('|').map(cell=>cell.trim()))
        .filter(cells=>!cells.every(cell=>/^:?-+:?$/.test(cell)))
    );
  };
  for (const section of markdown.split(/^## (?!(?:Standard|Batch|Flex|Priority)[ \t\r]*$)/m).slice(1)) {
    const id=section.match(/id="(gemini-[^"]+)"/i)?.[1]||section.match(/\{#(gemini-[^}\s]+)\}/i)?.[1];
    if (!id || /image|live|tts|embedding|robotics|transcribe|omni|nano-banana|decision/i.test(id)) continue;
    let rawInput='', rawOutput='', rawCache='';
    const legacyStandard=section.split(/tab title="Standard"/)[1]?.split(/\{% \/tab %\}/)[0];
    if (legacyStandard) {
      const chunk=label=>legacyStandard.split(new RegExp(`\\* ${label}[^\\n]*\\n`,'i'))[1]?.split(/\n\s*---/)[0]??'';
      rawInput=chunk('Input price'); rawOutput=chunk('Output price'); rawCache=chunk('Context caching price');
    } else {
      const standardLabel=section.match(/^[ \t]*(?:#{1,6}[ \t]*)?Standard[ \t\r]*$/im);
      if (!standardLabel) continue;
      const afterStandard=section.slice(standardLabel.index+standardLabel[0].length);
      const nextTab=afterStandard.match(/^[ \t]*(?:#{1,6}[ \t]*)?(?:Batch|Flex|Priority)[ \t\r]*$/im);
      const standard=nextTab?afterStandard.slice(0,nextTab.index):afterStandard;
      const table=standard.match(/<table\b[^>]*>[\s\S]*?<\/table>/i)?.[0];
      const cells=table?parseHtmlTable(table):parsePipeTable(standard);
      rawInput=cells.input; rawOutput=cells.output; rawCache=cells.cache;
    }
    const input=extractPrices(rawInput), output=extractPrices(rawOutput), cache=extractPrices(rawCache,true);
    if (!input.values.length||!output.values.length||!cache.values.length) continue;
    const r={model:id,input:input.values[0],output:output.values[0],cache:cache.values[0],source:SOURCE,verifiedAt:date};
    const future=`${input.text}\n${output.text}\n${cache.text}`.match(/starting ([A-Z][a-z]+ \d{1,2}, \d{4})/i);
    if (future && input.values[1] != null && output.values[1] != null && cache.values[1] != null) {
      const parsedUntil = new Date(`${future[1]} 00:00:00 UTC`);
      if (Number.isFinite(parsedUntil.getTime())) {
        r.until = parsedUntil.toISOString().slice(0, 10);
        r.next = { input: input.values[1], output: output.values[1], cache: cache.values[1] };
      }
    }
    // Multi-tier and modality prices need a richer usage breakdown. Leave them unpriced.
    if([input,output,cache].some(({values})=>values.length>(r.until?2:1)))continue;
    rates.push(r);
  }
  return rates;
}
export function parsePartnerPricing(html, date=new Date().toISOString().slice(0,10)) {
  if (typeof html !== 'string' || !html) return [];
  const matches=[];
  const re=/>\s*(?:Claude\s+)?(Opus|Sonnet|Haiku)\s+(\d+(?:\.\d+)?)\s*</gi;
  let m;
  while((m=re.exec(html))!==null){
    matches.push({family:m[1].toLowerCase(),version:m[2].replace(/\./g,'-'),index:m.index});
  }
  const seen=new Set(),rates=[];
  for(let i=0;i<matches.length;i++){
    const cur=matches[i],id=`claude-${cur.family}-${cur.version}`;
    if(seen.has(id))continue;
    const end=Math.min(i+1<matches.length?matches[i+1].index:html.length,cur.index+6500);
    const text=html.slice(cur.index,end).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
    const input=Number(text.match(/\bInput\s*\$([\d.]+)/i)?.[1]);
    const output=Number(text.match(/\bOutput\s*\$([\d.]+)/i)?.[1]);
    const cache=Number(text.match(/\bCache\s+(?:Hit|Read)\s*\$([\d.]+)/i)?.[1]);
    const cacheWrite=Number(text.match(/\b5m\s+Cache\s+Write\s*\$([\d.]+)/i)?.[1]);
    if([input,output,cache].every(Number.isFinite)){
      seen.add(id);
      rates.push({model:id,input,output,cache,...(Number.isFinite(cacheWrite)?{cacheWrite,cacheWriteTtl:'5m'}:{}),source:PARTNER_SOURCE,verifiedAt:date});
    }
  }
  return rates;
}
function cachedJsonFile(path, normalize) {
  let cached;
  return {
    read(missing = null) {
      let stamp;
      try {
        const stat = statSync(path);
        stamp = `${stat.mtimeMs}:${stat.size}`;
      } catch {
        cached = undefined;
        return missing;
      }
      if (cached?.stamp === stamp) return cached.value;
      let raw;
      try { raw = readFileSync(path, 'utf8'); }
      catch { return null; }
      let value = null;
      try { value = normalize(JSON.parse(raw)); } catch {}
      cached = { stamp, value };
      return value;
    },
    invalidate() { cached = undefined; }
  };
}

export function createPricingStore(directory, { home, env, fetcher } = {}) {
  const path=join(directory,'pricing.json');
  const defaults=[...baseline,...flashBaseline,...partnerBaseline];
  const overridesPath = join(directory, 'pricing-overrides.json');
  const snapshot = { official: { rates: defaults, checkedAt: verifiedAt, source: SOURCE, status: 'snapshot' }, quotaFallbackRates: [] };
  const fields = ['input', 'output', 'cache', 'cacheWrite'];
  const quotaMultipliers = new Map([['gemini-4-carbon', 3], ['gemini-carbon', 3]]);
  const overrideModelKey = value => {
    if (typeof value !== 'string' || value.length > 128) return '';
    const key = canonicalRateModel(modelKey(value));
    return /^[a-z0-9][a-z0-9._:/-]*$/.test(key) ? key : '';
  };
  const roundPrice = value => Number(value.toPrecision(15));
  const failOverride = (code, message) => { throw Object.assign(new Error(message), { code }); };
  const validNumber = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
  const sanitizeOverride = (raw, { strict = false } = {}) => {
    const invalid = (code, message) => {
      if (strict) failOverride(code, message);
      return null;
    };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return invalid('PRICE_OVERRIDE_INVALID', '自定义价格参数无效');
    }
    const entry = {};
    if (Object.hasOwn(raw, 'multiplier')) {
      if (!validNumber(raw.multiplier, 0.000001, 100)) return invalid('PRICE_OVERRIDE_MULTIPLIER', '倍率须为 0.000001 至 100');
      entry.multiplier = raw.multiplier;
    }
    for (const field of fields) {
      if (!Object.hasOwn(raw, field)) continue;
      if (!validNumber(raw[field], 0, 100000)) return invalid('PRICE_OVERRIDE_RATE', 'USD 单价须为 0 至 100,000');
      entry[field] = raw[field];
    }
    if (!Object.keys(entry).length) {
      return invalid('PRICE_OVERRIDE_EMPTY', '请填写倍率或至少一项单价');
    }
    if (typeof raw.updatedAt === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(raw.updatedAt) && raw.updatedAt.length <= 24) entry.updatedAt = raw.updatedAt;
    return entry;
  };
  const sameAsBuiltin = (key, entry) => entry.multiplier === quotaMultipliers.get(key) &&
    entry.multiplier !== undefined && fields.every(field => entry[field] === undefined);
  const emptyOverrides = Object.freeze({});
  const overridesFile = cachedJsonFile(overridesPath, data => {
    const rawMap = data && typeof data === 'object' && !Array.isArray(data)
      ? (data.overrides && typeof data.overrides === 'object' && !Array.isArray(data.overrides) ? data.overrides : data)
      : null;
    if (!rawMap) return emptyOverrides;
    const clean = {};
    for (const [rawModel, rawEntry] of Object.entries(rawMap)) {
      const key = overrideModelKey(rawModel);
      if (!key) continue;
      const entry = sanitizeOverride(rawEntry);
      if (entry && !sameAsBuiltin(key, entry)) clean[key] = entry;
    }
    return clean;
  });
  const file = cachedJsonFile(path, data => {
    if (!Array.isArray(data?.rates)) return null;
    const { quotaFallbackRates, ...official } = data;
    return {
      official: { ...official, rates: [...data.rates, ...defaults.filter(r => !data.rates.some(p => canonicalRateModel(p.model) === canonicalRateModel(r.model)))] },
      quotaFallbackRates: Array.isArray(quotaFallbackRates) ? quotaFallbackRates : []
    };
  });
  const readPricing = () => file.read() ?? snapshot;
  const get = () => readPricing().official;
  const readOverrides = () => overridesFile.read() ?? emptyOverrides;
  const applyPrices = (official, override, multiplier) => {
    const rate = { ...official, official: {} };
    for (const field of fields) {
      if (Number.isFinite(official[field])) rate.official[field] = official[field];
      if (override?.[field] !== undefined) rate[field] = override[field];
      else if (Number.isFinite(official[field])) rate[field] = roundPrice(official[field] * multiplier);
    }
    if (rate.cacheWrite != null && !rate.cacheWriteTtl) rate.cacheWriteTtl = '5m';
    return rate;
  };
  const applyOverridesToData = ({ official: base, quotaFallbackRates }, overrides) => {
    const seen = new Set();
    const fallbackRates = quotaFallbackRates.filter(rate => Object.hasOwn(overrides, canonicalRateModel(modelKey(rate.model))));
    const mergedRates = [...base.rates, ...fallbackRates].map(rate => {
      const key = canonicalRateModel(modelKey(rate.model));
      seen.add(key);
      const override = Object.hasOwn(overrides, key) ? overrides[key] : null;
      const defaultMultiplier = quotaMultipliers.get(key);
      if (!override && defaultMultiplier === undefined) return rate;
      const multiplier = override?.multiplier ?? defaultMultiplier ?? 1;
      return {
        ...applyPrices(rate, override, multiplier),
        ...(rate.next ? { next: applyPrices(rate.next, override, multiplier) } : {}),
        ...(override ? { custom: true, override } : { quotaDefault: true }),
        defaultMultiplier,
        multiplier: override?.multiplier ?? defaultMultiplier
      };
    });
    for (const [model, ov] of Object.entries(overrides)) {
      if (seen.has(model)) continue;
      if (ov.input !== undefined && ov.output !== undefined && ov.cache !== undefined) {
        const { official, ...rate } = applyPrices({}, ov, 1);
        mergedRates.push({ ...rate, model, custom: true, override: ov });
      }
    }
    return { ...base, rates: mergedRates };
  };
  let mergedCache = null;
  const getQuota = () => {
    const base = readPricing();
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
    atomicWriteJson(overridesPath, { overrides: next }, { mode: 0o600 });
    overridesFile.invalidate();
    mergedCache = null;
    return getQuota();
  };
  const clearOverride = model => {
    if (model === '*') return Object.keys(readOverrides()).length ? writeOverrides({}) : getQuota();
    const key = overrideModelKey(model);
    if (!key) failOverride('PRICE_OVERRIDE_INVALID', '模型名称无效');
    const next = getOverrides();
    if (!Object.hasOwn(next, key)) return getQuota();
    delete next[key];
    return writeOverrides(next);
  };
  const setOverride = (model, patch) => {
    const key = overrideModelKey(model);
    if (!key) failOverride('PRICE_OVERRIDE_INVALID', '模型名称无效');
    const entry = sanitizeOverride(patch, { strict: true });
    if (sameAsBuiltin(key, entry)) return clearOverride(key);
    entry.updatedAt = new Date().toISOString();
    const { official, quotaFallbackRates } = readPricing();
    const existsInBase = official.rates.some(r => canonicalRateModel(modelKey(r.model)) === key) ||
      (Object.hasOwn(readOverrides(), key) && quotaFallbackRates.some(r => canonicalRateModel(modelKey(r.model)) === key));
    if (!existsInBase && (entry.multiplier !== undefined || entry.input === undefined || entry.output === undefined || entry.cache === undefined)) {
      failOverride('PRICE_OVERRIDE_NEW_MODEL', '未定价模型须填写输入、输出和缓存读取单价');
    }
    const next = getOverrides();
    next[key] = entry;
    return writeOverrides(next);
  };
  return {get,getQuota,getOverrides,setOverride,clearOverride,async refresh(){
    const doFetch=fetcher||createProxyFetcher({...(home!==undefined?{home}:{}),...(env!==undefined?{env}:{})});
    const [mainRes,partnerRes]=await Promise.allSettled([
      doFetch(SOURCE,{headers:{Accept:'text/markdown'},signal:AbortSignal.timeout(10000),timeoutMs:10000}),
      doFetch(PARTNER_SOURCE,{signal:AbortSignal.timeout(8000),timeoutMs:8000})
    ]);
    if(mainRes.status!=='fulfilled'||!mainRes.value.ok)throw Error(`价格查询失败 (${mainRes.status==='fulfilled'?mainRes.value.status:'network'})`);
    const rates=parseOfficialPricing(await mainRes.value.text());
    if(!rates.length)throw Error('官方价格页面格式已变化');
    let partnerRates=[];
    try{
      if(partnerRes.status==='fulfilled'&&partnerRes.value.ok){
        partnerRates=parsePartnerPricing(await partnerRes.value.text());
      }
    }catch{}
    const previous = readPricing();
    const merged=[...rates,...(partnerRates.length?partnerRates:previous.official.rates.filter(r=>r.model.startsWith('claude-')))];
    const officialRates = [...merged, ...defaults.filter(r => !merged.some(p => canonicalRateModel(p.model) === canonicalRateModel(r.model)))];
    const liveKeys = new Set(officialRates.map(rate => canonicalRateModel(modelKey(rate.model))));
    const overrides = readOverrides();
    // Preserve a usable quota base for overrides whose official row was omitted by the latest fetch.
    const quotaFallbackRates = [...previous.official.rates, ...previous.quotaFallbackRates].filter(rate => {
      const key = canonicalRateModel(modelKey(rate.model));
      return !liveKeys.has(key) && Object.hasOwn(overrides, key);
    });
    const data={rates:officialRates,checkedAt:new Date().toISOString(),source:SOURCE,status:'live',
      ...(quotaFallbackRates.length ? { quotaFallbackRates } : {})};
    atomicWriteJson(path,data);
    file.invalidate();
    mergedCache = null;
    return getQuota();
  }};
}
export const DEFAULT_CNY_RATE = 6.7;
export const CURRENCY_META = Object.freeze({
  USD: Object.freeze({ code: 'USD', symbol: '$', decimals: 2, fallback: 1, min: 1, max: 1, label: 'USD ($)' }),
  CNY: Object.freeze({ code: 'CNY', symbol: '¥', decimals: 2, fallback: DEFAULT_CNY_RATE, min: 3, max: 15, label: 'CNY (¥)' }),
  HKD: Object.freeze({ code: 'HKD', symbol: 'HK$', decimals: 2, fallback: 7.8, min: 4, max: 16, label: 'HKD (HK$)' }),
  TWD: Object.freeze({ code: 'TWD', symbol: 'NT$', decimals: 2, fallback: 32.5, min: 15, max: 65, label: 'TWD (NT$)' }),
  EUR: Object.freeze({ code: 'EUR', symbol: '€', decimals: 2, fallback: 0.92, min: 0.4, max: 2.5, label: 'EUR (€)' }),
  GBP: Object.freeze({ code: 'GBP', symbol: '£', decimals: 2, fallback: 0.79, min: 0.35, max: 2.0, label: 'GBP (£)' }),
  JPY: Object.freeze({ code: 'JPY', symbol: '¥', decimals: 0, fallback: 150, min: 50, max: 400, label: 'JPY (¥)' }),
  KRW: Object.freeze({ code: 'KRW', symbol: '₩', decimals: 0, fallback: 1380, min: 600, max: 3500, label: 'KRW (₩)' }),
  THB: Object.freeze({ code: 'THB', symbol: '฿', decimals: 2, fallback: 34.5, min: 15, max: 70, label: 'THB (฿)' }),
  SGD: Object.freeze({ code: 'SGD', symbol: 'S$', decimals: 2, fallback: 1.34, min: 0.6, max: 3.0, label: 'SGD (S$)' }),
  CAD: Object.freeze({ code: 'CAD', symbol: 'C$', decimals: 2, fallback: 1.38, min: 0.6, max: 3.0, label: 'CAD (C$)' }),
  AUD: Object.freeze({ code: 'AUD', symbol: 'A$', decimals: 2, fallback: 1.54, min: 0.7, max: 3.5, label: 'AUD (A$)' }),
  BRL: Object.freeze({ code: 'BRL', symbol: 'R$', decimals: 2, fallback: 5.8, min: 2, max: 15, label: 'BRL (R$)' }),
  TRY: Object.freeze({ code: 'TRY', symbol: '₺', decimals: 2, fallback: 34.5, min: 5, max: 200, label: 'TRY (₺)' }),
  VND: Object.freeze({ code: 'VND', symbol: '₫', decimals: 0, fallback: 25400, min: 10000, max: 60000, label: 'VND (₫)' }),
  RUB: Object.freeze({ code: 'RUB', symbol: '₽', decimals: 2, fallback: 96, min: 20, max: 400, label: 'RUB (₽)' })
});
export const CURRENCIES = Object.freeze(Object.keys(CURRENCY_META));
export const FX_CURRENCIES = Object.freeze(CURRENCIES.filter(code => code !== 'USD'));
export const DEFAULT_FX_RATES = Object.freeze(
  Object.fromEntries(FX_CURRENCIES.map(code => [code, CURRENCY_META[code].fallback]))
);
const FX_SOURCES = Object.freeze([
  'https://open.er-api.com/v6/latest/USD',
  'https://api.frankfurter.app/latest?from=USD&to=CNY,HKD,EUR,GBP,JPY,KRW,THB,SGD,CAD,AUD,BRL,TRY'
]);
const FX_TIMEOUT_MS = 5000;
const stripTrailingZero = s => s.replace(/\.0+$|(\.\d*[1-9])0+$/, '$1');
export function isValidFxRate(val, currency = 'CNY') {
  const meta = Object.hasOwn(CURRENCY_META, currency) ? CURRENCY_META[currency] : null;
  if (!meta) return false;
  return typeof val === 'number' && Number.isFinite(val) && val > 0 && val >= meta.min && val <= meta.max;
}
export function formatCurrency(usdValue, currency = 'USD', fxRates = null) {
  if (usdValue == null || !Number.isFinite(Number(usdValue))) return '-';
  const code = Object.hasOwn(CURRENCY_META, currency) ? currency : 'USD';
  const meta = CURRENCY_META[code];
  let rate = 1;
  if (code !== 'USD') {
    const candidate = typeof fxRates === 'number'
      ? (code === 'CNY' ? fxRates : null)
      : fxRates?.[code];
    rate = isValidFxRate(candidate, code) ? candidate : meta.fallback;
  }
  const amt = Number(usdValue) * rate;
  const abs = Math.abs(amt);
  const sign = amt < 0 ? '-' : '';
  const sym = meta.symbol;
  const displayFloor = meta.decimals === 0 ? 0.01 : 0.0001;
  if (abs > 0 && abs < displayFloor) {
    return amt < 0 ? `> -${sym}${displayFloor}` : `< ${sym}${displayFloor}`;
  }
  if (meta.decimals === 0) {
    if (abs === 0) return `${sym}0`;
    if (abs >= 1) return `${sign}${sym}${Math.round(abs).toLocaleString('en-US')}`;
    return `${sign}${sym}${stripTrailingZero(abs.toFixed(2))}`;
  }
  return `${sign}${sym}${abs.toFixed(abs !== 0 && abs < 0.01 ? 4 : 2)}`;
}
export function parseExchangeRate(json, currency = 'CNY') {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
  if (json.result != null && json.result !== 'success') return null;
  const val = json.rates?.[currency];
  return isValidFxRate(val, currency) ? val : null;
}
export function parseExchangeRates(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
  if (json.result != null && json.result !== 'success') return null;
  if (!json.rates || typeof json.rates !== 'object' || Array.isArray(json.rates)) return null;
  const parsed = {};
  let count = 0;
  for (const cur of FX_CURRENCIES) {
    const val = json.rates[cur];
    if (isValidFxRate(val, cur)) {
      parsed[cur] = val;
      count++;
    }
  }
  return count > 0 ? parsed : null;
}
export function createExchangeRateStore(directory, { home, env, fetcher, ttlMs = 24 * 60 * 60 * 1000 } = {}) {
  const path = join(directory, 'fx-rate.json');
  let inFlight = null;
  let memoryFallback = null;
  const normalizeCode = currency => (Object.hasOwn(CURRENCY_META, currency) && currency !== 'USD' ? currency : 'CNY');
  const extractValidRates = data => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    const rates = {};
    let count = 0;
    if (data.rates && typeof data.rates === 'object' && !Array.isArray(data.rates)) {
      for (const cur of FX_CURRENCIES) {
        if (isValidFxRate(data.rates[cur], cur)) {
          rates[cur] = data.rates[cur];
          count++;
        }
      }
    }
    if (rates.CNY == null) {
      if (isValidFxRate(data.rate, 'CNY')) {
        rates.CNY = data.rate;
        count++;
      } else if (isValidFxRate(data.usdToCny, 'CNY')) {
        rates.CNY = data.usdToCny;
        count++;
      }
    }
    if (rates.THB == null && isValidFxRate(data.usdToThb, 'THB')) {
      rates.THB = data.usdToThb;
      count++;
    }
    if (count === 0) return null;
    const updatedAt = typeof data.updatedAt === 'number' && Number.isFinite(data.updatedAt) && data.updatedAt > 0
      ? data.updatedAt
      : null;
    const source = typeof data.source === 'string' && data.source ? data.source : 'cache';
    return { rates, source, updatedAt };
  };
  const file = cachedJsonFile(path, extractValidRates);
  const readRecord = () => file.read(memoryFallback);
  const formatEntry = (rec, currency = 'CNY') => {
    if (currency === 'USD') return { rate: 1, source: 'base', updatedAt: null };
    const code = normalizeCode(currency);
    const val = rec?.rates?.[code];
    if (rec && isValidFxRate(val, code)) {
      return { rate: val, source: rec.source, updatedAt: rec.updatedAt };
    }
    return { rate: CURRENCY_META[code].fallback, source: 'fallback', updatedAt: null };
  };
  const get = (currency = 'CNY') => formatEntry(readRecord(), currency);
  const getRates = () => {
    const rec = readRecord();
    const out = {};
    for (const cur of FX_CURRENCIES) {
      out[cur] = rec && isValidFxRate(rec.rates[cur], cur) ? rec.rates[cur] : CURRENCY_META[cur].fallback;
    }
    return out;
  };
  const isFresh = entry => typeof entry?.updatedAt === 'number' && Number.isFinite(entry.updatedAt) && (Date.now() - entry.updatedAt) < ttlMs;
  const isStale = (currency = 'CNY') => currency === 'USD' ? false : !isFresh(get(currency));
  const save = record => {
    try {
      atomicWriteJson(path, record);
      file.invalidate();
      memoryFallback = null;
    } catch {
      memoryFallback = extractValidRates(record);
    }
  };
  const refresh = ({ force = false, currency = 'CNY' } = {}) => {
    if (currency === 'USD') return Promise.resolve({ rate: 1, source: 'base', updatedAt: null });
    const code = normalizeCode(currency);
    const cached = get(code);
    if (!force && isFresh(cached)) return Promise.resolve(cached);
    if (inFlight) return inFlight.then(() => get(code));
    const run = (async () => {
      try {
        const doFetch = fetcher || createProxyFetcher({ ...(home !== undefined ? { home } : {}), ...(env !== undefined ? { env } : {}) });
        for (const url of FX_SOURCES) {
          try {
            const res = await doFetch(url, {
              headers: { Accept: 'application/json' },
              signal: AbortSignal.timeout(FX_TIMEOUT_MS),
              timeoutMs: FX_TIMEOUT_MS
            });
            if (!res?.ok) continue;
            const json = typeof res.text === 'function'
              ? JSON.parse(await res.text())
              : (typeof res.json === 'function' ? await res.json() : null);
            const parsed = parseExchangeRates(json);
            if (!parsed) continue;
            const prev = readRecord();
            const updatedAt = Date.now();
            const mergedRates = {};
            for (const cur of FX_CURRENCIES) {
              mergedRates[cur] = parsed[cur] ?? prev?.rates?.[cur] ?? CURRENCY_META[cur].fallback;
            }
            const record = {
              rate: mergedRates.CNY,
              usdToCny: mergedRates.CNY,
              rates: mergedRates,
              source: url,
              updatedAt
            };
            save(record);
            return formatEntry(record, code);
          } catch {}
        }
      } catch {}
      return get(code);
    })().finally(() => {
      if (inFlight === run) inFlight = null;
    });
    inFlight = run;
    return run;
  };
  return { get, getRates, refresh, isStale };
}

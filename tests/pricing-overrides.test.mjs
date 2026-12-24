import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPricingStore, estimateCost, resolveRate } from '../lib/pricing.mjs';
import { createQuotaTracker } from '../lib/quota.mjs';
import { startNativeIntegration } from '../lib/native-host.mjs';
import { createSettingsStore } from '../lib/settings.mjs';

test('pricing store: Carbon defaults to Antigravity 3x quota price, manual override + custom model + validation', t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-custom-pricing-unit-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const store = createPricingStore(dir);
  const initial = store.getQuota();
  const initialAgain = store.getQuota();
  assert.strictEqual(initial, initialAgain, 'get() must return stable reference when unchanged');
  assert.deepEqual(store.getOverrides(), {});

  const carbon0 = initial.rates.find(r => r.model === 'gemini-carbon');
  assert.ok(carbon0);
  assert.equal(carbon0.custom, undefined);
  assert.equal(carbon0.quotaDefault, true);
  assert.equal(carbon0.multiplier, 3);
  assert.ok(carbon0.official.input > 0);
  const carbon0Active = resolveRate(carbon0, { pricingMode: 'standard', date: '2026-12-10' }).active;
  assert.deepEqual(
    { input: carbon0Active.input, cache: carbon0Active.cache, output: carbon0Active.output },
    { input: 12, cache: 0.6, output: 60 }
  );
  // Neon / Hydrogen 保持官方价
  const neon0 = initial.rates.find(r => r.model === 'gemini-neon');
  assert.equal(neon0.quotaDefault, undefined);
  assert.equal(neon0.input, 3);

  // 设为与内置相同的 3x 是空操作，不写磁盘覆盖（兼容 legacy gemini-4-carbon 别名）
  store.setOverride('gemini-4-carbon', { multiplier: 3 });
  assert.deepEqual(store.getOverrides(), {});

  // 1. 手动倍率：Carbon 改成 2x
  const after3x = store.setOverride('gemini-4-carbon', { multiplier: 2 });
  assert.notStrictEqual(after3x.rates, initial.rates, 'setOverride must invalidate rates reference');
  assert.strictEqual(store.getQuota().rates, after3x.rates, 'subsequent get() stays reference-stable');

  const carbon3x = after3x.rates.find(r => r.model === 'gemini-carbon');
  assert.equal(carbon3x.custom, true);
  assert.equal(carbon3x.quotaDefault, undefined);
  assert.equal(carbon3x.multiplier, 2);
  assert.equal(carbon3x.official.input, carbon0.official.input);
  assert.equal(carbon3x.official.output, carbon0.official.output);
  assert.equal(carbon3x.official.cache, carbon0.official.cache);
  const carbon3xActive = resolveRate(carbon3x, { pricingMode: 'standard', date: '2026-12-10' }).active;
  assert.deepEqual(
    { input: carbon3xActive.input, cache: carbon3xActive.cache, output: carbon3xActive.output },
    { input: 8, cache: 0.4, output: 40 }
  );
  const req = { model: 'Gemini 4 Carbon (High)', inputTokens: 1e6, cacheReadTokens: 1e6, outputTokens: 1e6, timestampMs: Date.UTC(2026, 11, 10) };
  assert.ok(Math.abs(estimateCost(req, after3x.rates, { pricingMode: 'standard' }) - 48.4) < 1e-9);
  assert.equal(estimateCost(req, store.get().rates, { pricingMode: 'standard' }), 24.2);

  // 持久化于独立 pricing-overrides.json（归一化为 canonical gemini-carbon）
  const diskOv = JSON.parse(readFileSync(join(dir, 'pricing-overrides.json'), 'utf8'));
  assert.equal(diskOv.overrides['gemini-carbon'].multiplier, 2);
  assert.ok(diskOv.overrides['gemini-carbon'].updatedAt);

  // 2. 显式单价覆盖模式：Neon
  const afterNeon = store.setOverride('gemini-4-neon', { input: 5.5, output: 25, cache: 0.25, cacheWrite: 1.25 });
  const neonOv = afterNeon.rates.find(r => r.model === 'gemini-neon');
  assert.equal(neonOv.custom, true);
  assert.equal(neonOv.multiplier, undefined);
  assert.equal(neonOv.input, 5.5);
  assert.equal(neonOv.output, 25);
  assert.equal(neonOv.cache, 0.25);
  assert.equal(neonOv.cacheWrite, 1.25);
  assert.equal(neonOv.official.input, 3);
  assert.equal(neonOv.official.output, 15);
  assert.equal(neonOv.official.cache, 0.15);

  // 3. 新自定义模型追加
  const afterNew = store.setOverride('custom-model-x', { input: 1, output: 5, cache: 0.1 });
  const customX = afterNew.rates.find(r => r.model === 'custom-model-x');
  assert.ok(customX);
  assert.equal(customX.custom, true);
  assert.equal(estimateCost({ model: 'custom-model-x', inputTokens: 1e6, cacheReadTokens: 1e6, outputTokens: 1e6 }, afterNew.rates), 6.1);

  // 4. 非法输入校验
  assert.throws(() => store.setOverride('gemini-4-carbon', { multiplier: 0 }));
  assert.throws(() => store.setOverride('gemini-4-carbon', { multiplier: 101 }));
  assert.throws(() => store.setOverride('gemini-4-carbon', { input: -1 }));
  assert.throws(() => store.setOverride('unknown-model-no-prices', { multiplier: 2 }));
  for (const input of [NaN, Infinity, 1e50, 100001, null, false, '', '6', [], {}]) {
    assert.throws(() => store.setOverride('gemini-4-carbon', { input }), { code: 'PRICE_OVERRIDE_RATE' });
  }
  assert.throws(() => store.setOverride('gemini-4-carbon', { multiplier: 0.0000001 }), { code: 'PRICE_OVERRIDE_MULTIPLIER' });
  assert.throws(() => store.setOverride('gemini-4-carbon', null), { code: 'PRICE_OVERRIDE_INVALID' });
  assert.throws(() => store.clearOverride(), { code: 'PRICE_OVERRIDE_INVALID' });

  // 5. 新实例重新加载磁盘持久化
  const reloaded = createPricingStore(dir);
  assert.equal(reloaded.getOverrides()['gemini-carbon'].multiplier, 2);
  assert.equal(reloaded.getQuota().rates.find(r => r.model === 'gemini-neon').input, 5.5);
  assert.equal(reloaded.getQuota().rates.find(r => r.model === 'custom-model-x').output, 5);

  // 6. 单模型 clearOverride 与全部 clearOverride('*')
  store.clearOverride('gemini-4-neon');
  assert.equal(store.getQuota().rates.find(r => r.model === 'gemini-neon').custom, undefined);
  assert.equal(store.getQuota().rates.find(r => r.model === 'gemini-neon').input, 3);
  assert.equal(store.getQuota().rates.find(r => r.model === 'gemini-carbon').multiplier, 2);

  store.clearOverride('*');
  assert.deepEqual(store.getOverrides(), {});
  const carbonBack = store.getQuota().rates.find(r => r.model === 'gemini-carbon');
  assert.equal(carbonBack.custom, undefined);
  assert.equal(carbonBack.quotaDefault, true);
  assert.equal(resolveRate(carbonBack, { pricingMode: 'standard', date: '2026-12-10' }).active.input, 12);
  assert.equal(store.getQuota().rates.find(r => r.model === 'custom-model-x'), undefined);
});

test('quota overrides apply once to each scheduled rate and preserve inherited prices', t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-scheduled-quota-pricing-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const model = 'gemini-4-carbon';
  const rates = [{ model, input: 2, output: 10, cache: 0.1, until: '2026-12-01', next: { input: 4, output: 20, cache: 0.2 } }];
  writeFileSync(join(dir, 'pricing.json'), JSON.stringify({ rates }));
  const store = createPricingStore(dir);
  const before = { pricingMode: 'promo', date: '2026-11-30' };
  const after = { pricingMode: 'promo', date: '2026-12-01' };
  const standard = { ...before, pricingMode: 'standard' };
  const read = (data, date) => resolveRate(data.rates.find(rate => rate.model === model), date).active;
  assert.equal(read(store.getQuota(), before).input, 6);
  assert.equal(read(store.getQuota(), after).input, 12);
  const partial = store.setOverride(model, { input: 0 });
  assert.equal(read(partial, before).input, 0);
  assert.equal(read(partial, standard).output, 60);
  const mixed = store.setOverride(model, { multiplier: 2, output: 13, cacheWrite: 0.0000001 });
  assert.equal(read(mixed, before).input, 4);
  assert.equal(read(mixed, standard).input, 8);
  assert.equal(read(mixed, standard).output, 13);
  assert.equal(read(mixed, standard).cacheWrite, 0.0000001);
  assert.deepEqual(read(mixed, standard).official, rates[0].next);
  assert.deepEqual(read(store.get(), standard), rates[0].next);
});

test('pricing store: refresh() updates official pricing.json while preserving overrides without double-multiplying partner rates', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-custom-pricing-refresh-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const markdown = [
    '## Gemini 4 Carbon {% id="gemini-4-carbon" %}', '{% tab title="Standard" %}',
    '* Input price', '$5', '---', '* Output price', '$25', '---',
    '* Context caching price', '$0.25', '{% /tab %}',
    '## Gemini 4 Neon {% id="gemini-4-neon" %}', '{% tab title="Standard" %}',
    '* Input price', '$3.5', '---', '* Output price', '$16', '---',
    '* Context caching price', '$0.18', '{% /tab %}'
  ].join('\n');

  const store = createPricingStore(dir, {
    fetcher: async url => {
      if (url.includes('partner-models')) return { ok: false, status: 503, text: async () => '' };
      return { ok: true, status: 200, text: async () => markdown };
    }
  });

  store.setOverride('gemini-4-carbon', { multiplier: 3 });
  store.setOverride('claude-opus-5-5', { multiplier: 2 });

  const refreshing = store.refresh();
  store.setOverride('gemini-4-neon', { input: 9, output: 45, cache: 0.45 });
  const refreshed = await refreshing;

  // 磁盘 pricing.json 仅写官方原始单价，不污染、不二次乘倍
  const diskPricing = JSON.parse(readFileSync(join(dir, 'pricing.json'), 'utf8'));
  const diskCarbon = diskPricing.rates.find(r => r.model === 'gemini-4-carbon');
  const diskClaude = diskPricing.rates.find(r => r.model === 'claude-opus-5-5');
  assert.deepEqual({ input: diskCarbon.input, cache: diskCarbon.cache, output: diskCarbon.output }, { input: 5, cache: 0.25, output: 25 });
  assert.deepEqual({ input: diskClaude.input, cache: diskClaude.cache, output: diskClaude.output, cacheWrite: diskClaude.cacheWrite }, { input: 4, cache: 0.2, output: 20, cacheWrite: 5 });

  // refresh() 返回与 get() 均应用覆盖：Carbon 3x 新官价 = 15/0.75/75，Neon 保持显式单价，Claude 仍为 2x = 8/0.4/40/10
  for (const data of [refreshed, store.getQuota()]) {
    const c = data.rates.find(r => r.model === 'gemini-4-carbon');
    assert.deepEqual({ input: c.input, cache: c.cache, output: c.output, officialInput: c.official.input, multiplier: c.multiplier, quotaDefault: c.quotaDefault },
      { input: 15, cache: 0.75, output: 75, officialInput: 5, multiplier: 3, quotaDefault: true });
    const n = data.rates.find(r => r.model === 'gemini-4-neon');
    assert.deepEqual({ input: n.input, cache: n.cache, output: n.output, officialInput: n.official.input, custom: n.custom },
      { input: 9, cache: 0.45, output: 45, officialInput: 3.5, custom: true });
    const cl = data.rates.find(r => r.model === 'claude-opus-5-5');
    assert.deepEqual({ input: cl.input, cache: cl.cache, output: cl.output, cacheWrite: cl.cacheWrite, multiplier: cl.multiplier },
      { input: 8, cache: 0.4, output: 40, cacheWrite: 10, multiplier: 2 });
  }
});

test('refresh preserves quota overrides when a fetched model disappears', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-removed-official-rate-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const carbon = 'gemini-4-carbon';
  const multiplierModel = 'gemini-audit-multiplier';
  const directModel = 'gemini-audit-direct';
  const customModel = 'gemini-audit-custom';
  const section = (model, input, scheduled = false) => [
    `## ${model} {% id="${model}" %}`, '{% tab title="Standard" %}',
    '* Input price', scheduled ? `$${input}, $${input * 2} starting January 1, 2030` : `$${input}`, '---',
    '* Output price', scheduled ? '$10, $20' : '$10', '---',
    '* Context caching price', scheduled ? '$0.1, $0.2' : '$0.1', '{% /tab %}'
  ].join('\n');
  let markdown = [section(carbon, 4), section(multiplierModel, 3, true), section(directModel, 2)].join('\n');
  const fetcher = async url => ({ ok: !url.includes('partner-models'), text: async () => markdown });
  const store = createPricingStore(dir, { fetcher });
  const rate = (data, model) => data.rates.find(entry => entry.model === model);
  await store.refresh();
  store.setOverride(multiplierModel, { multiplier: 2 });
  store.setOverride(directModel, { input: 0 });
  const before = store.setOverride(customModel, { input: 1, output: 5, cache: 0.1 });
  const overrides = readFileSync(join(dir, 'pricing-overrides.json'), 'utf8');

  markdown = section(carbon, 5);
  const refreshed = await store.refresh();
  assert.notStrictEqual(refreshed, before);
  assert.strictEqual(refreshed, store.getQuota());
  assert.equal(readFileSync(join(dir, 'pricing-overrides.json'), 'utf8'), overrides);
  assert.deepEqual(rate(refreshed, multiplierModel), rate(before, multiplierModel));
  assert.equal(rate(refreshed, multiplierModel).next.input, 12);
  assert.deepEqual(rate(refreshed, directModel), rate(before, directModel));
  assert.deepEqual(rate(refreshed, customModel), rate(before, customModel));
  assert.equal(rate(store.get(), multiplierModel), undefined);
  assert.equal(rate(store.get(), directModel), undefined);

  const refreshedAgain = await store.refresh();
  assert.deepEqual(refreshedAgain.rates, refreshed.rates);
  assert.equal(readFileSync(join(dir, 'pricing-overrides.json'), 'utf8'), overrides);
  const restarted = createPricingStore(dir, { fetcher });
  assert.deepEqual(restarted.getQuota(), refreshedAgain);
  const edited = restarted.setOverride(multiplierModel, { multiplier: 4 });
  assert.equal(rate(edited, multiplierModel).next.input, 24);
  assert.equal(rate(restarted.clearOverride(multiplierModel), multiplierModel), undefined);

  markdown = [section(carbon, 5), section(directModel, 7, true)].join('\n');
  const restored = await restarted.refresh();
  assert.equal(rate(restored, directModel).next.input, 0);
  assert.equal(rate(restored, directModel).next.official.input, 14);
  assert.equal(rate(restored, directModel).next.output, 20);
  const cleared = restarted.clearOverride('*');
  assert.strictEqual(cleared, restarted.getQuota());
  assert.equal(rate(cleared, directModel).next.input, 14);
  assert.equal(rate(cleared, customModel), undefined);
});

test('quota.observe: immediately recomputes estimateUsd on price change and guards against stale priceBasis when local history is lost', t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-custom-pricing-quota-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const pricing = createPricingStore(dir);
  const tracker = createQuotaTracker(dir);
  const t0 = Date.UTC(2026, 11, 10, 10, 0, 0);
  const resetTimeMs = t0 + 5 * 3600_000;
  const makeReq = (offsetMin) => ({
    model: 'Gemini 4 Carbon (High)',
    inputTokens: 1_000_000,
    cacheReadTokens: 1_000_000,
    outputTokens: 1_000_000,
    timestampMs: t0 + offsetMin * 60_000,
    durationMs: 1000
  });
  const reqs1 = [makeReq(5), makeReq(10), makeReq(15)]; // 默认 3x：3 * $72.6 = $217.8
  const groups1 = [{ displayName: 'Gemini', buckets: [{ bucketId: 'gemini-5h', remainingFraction: 0.90, resetTimeMs }] }];

  const obs1 = tracker.observe(groups1, reqs1, pricing.getQuota().rates, t0 + 20 * 60_000, 'user@example.com', { pricingMode: 'standard' });
  const est1 = obs1.estimates.find(e => e.bucketId === 'gemini-5h');
  assert.ok(Math.abs(est1.estimateUsd - 2178) < 1e-6, `expected $2178 at default 3x, got ${est1.estimateUsd}`);

  // 手动改回 1x：本地请求仍在，recoverCheckpoint 应即时按 1x 重算旧 checkpoint
  pricing.setOverride('gemini-4-carbon', { multiplier: 1 });
  const reqs2 = [...reqs1, makeReq(25), makeReq(30), makeReq(35)]; // 6 reqs @ 1x = $145.2
  const groups2 = [{ displayName: 'Gemini', buckets: [{ bucketId: 'gemini-5h', remainingFraction: 0.80, resetTimeMs }] }];

  const obs2 = tracker.observe(groups2, reqs2, pricing.getQuota().rates, t0 + 40 * 60_000, 'user@example.com', { pricingMode: 'standard' });
  const est2 = obs2.estimates.find(e => e.bucketId === 'gemini-5h');
  assert.ok(Math.abs(est2.estimateUsd - 726) < 1e-6, `expected $726 (1x) immediately after override, got ${est2.estimateUsd}`);

  const quotaFile = join(dir, 'quota-samples.json');
  const beforeReprice = readFileSync(quotaFile, 'utf8');
  const repriced = tracker.observe(groups2, [...reqs2, makeReq(41)], pricing.getQuota().rates, t0 + 42 * 60_000, 'user@example.com', {
    pricingMode: 'standard', reprice: true, capturedAtMs: t0 + 40 * 60_000
  });
  assert.equal(repriced.estimates[0].estimateUsd, est2.estimateUsd);
  assert.equal(readFileSync(quotaFile, 'utf8'), beforeReprice);

  // 极端场景：历史本地会话库被删除，且价格同时恢复默认 3x（避免新旧价格混减）
  pricing.clearOverride('gemini-4-carbon');
  const truncatedReqs = [makeReq(25), makeReq(30), makeReq(35), makeReq(45)]; // 少于之前 6 条 -> 触发 historyRegressed 且旧 cp 无法重算
  const groups3 = [{ displayName: 'Gemini', buckets: [{ bucketId: 'gemini-5h', remainingFraction: 0.70, resetTimeMs }] }];
  const legacy = JSON.parse(readFileSync(quotaFile, 'utf8'));
  const obs3 = tracker.observe(groups3, truncatedReqs, pricing.getQuota().rates, t0 + 50 * 60_000, 'user@example.com', { pricingMode: 'standard' });
  const est3 = obs3.estimates.find(e => e.bucketId === 'gemini-5h');
  assert.equal(est3.estimateUsd, null, 'must refuse mixing stale priceBasis checkpoints with new prices when history regresses');

  for (const sample of legacy) for (const cp of sample.checkpoints ?? []) delete cp.priceBasis;
  writeFileSync(quotaFile, JSON.stringify(legacy));
  const migrated = createQuotaTracker(dir).observe(groups3, truncatedReqs, pricing.getQuota().rates, t0 + 50 * 60_000, 'user@example.com', { pricingMode: 'standard' });
  assert.equal(migrated.estimates[0].estimateUsd, null, 'unrecoverable checkpoints from beta have no known price basis');
});

test('quota repricing uses the same usage cutoff as the original snapshot, including after restart', t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-quota-reprice-cutoff-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const time = Date.UTC(2026, 11, 10, 10);
  const groups = [{ buckets: [{ bucketId: 'gemini-5h', remainingFraction: 0.9, resetTimeMs: time + 4 * 3600_000 }] }];
  const requests = [-6000, -4000, -2000, 100].map(offset => ({
    model: 'Gemini 4 Carbon', timestampMs: time + offset, inputTokens: 1e6
  }));
  const options = { pricingMode: 'standard', capturedAtMs: time };
  const pricing = createPricingStore(dir);
  const tracker = createQuotaTracker(dir);
  tracker.observe(groups, requests, pricing.getQuota().rates, time + 1000, '', options);

  pricing.setOverride('gemini-4-carbon', { multiplier: 1 });
  const repriced = tracker.observe(groups, requests, pricing.getQuota().rates, time + 2000, '', { ...options, reprice: true }).estimates[0];
  assert.equal(repriced.observedRequests, 3);
  assert.ok(Math.abs(repriced.estimateUsd - 120) < 1e-8, `expected $120, got ${repriced.estimateUsd}`);
  const restarted = createQuotaTracker(dir).observe(groups, requests, createPricingStore(dir).getQuota().rates, time + 3000, '', options).estimates[0];
  assert.equal(restarted.estimateUsd, repriced.estimateUsd);
});

test('repricing an older window snapshot uses checkpoints through its capture time', t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-older-quota-capture-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const time = Date.UTC(2026, 11, 10, 10);
  const groups = remainingFraction => [{ buckets: [{ bucketId: 'gemini-5h', remainingFraction, resetTimeMs: time + 4 * 3600_000 }] }];
  const early = [-6000, -4000, -2000];
  const late = [2000, 4000, 6000];
  const requests = [...early, ...late].map(offset => ({ model: 'Gemini 4 Carbon', timestampMs: time + offset, inputTokens: 1e6 }));
  const options = { pricingMode: 'standard' };
  const pricing = createPricingStore(dir);
  const tracker = createQuotaTracker(dir);
  tracker.observe(groups(0.9), requests, pricing.getQuota().rates, time, '', options);
  tracker.observe(groups(0.8), requests, pricing.getQuota().rates, time + 10_000, '', options);
  pricing.setOverride('gemini-4-carbon', { multiplier: 1 });
  const repriced = tracker.observe(groups(0.9), requests, pricing.getQuota().rates, time + 20_000, '', {
    ...options, reprice: true, capturedAtMs: time
  }).estimates[0];
  assert.equal(repriced.observedRequests, 3);
  assert.ok(Math.abs(repriced.estimateUsd - 120) < 1e-8, `expected $120, got ${repriced.estimateUsd}`);
});

test('quota withholds the whole-cycle USD fallback when newer requests hide missing history at a stale price', t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-quota-reprice-missing-prefix-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const time = Date.UTC(2026, 11, 10, 10);
  const groups = remainingFraction => [{ buckets: [{ bucketId: 'gemini-5h', remainingFraction, resetTimeMs: time + 4 * 3600_000 }] }];
  const request = offset => ({ model: 'Gemini 4 Carbon', timestampMs: time + offset, inputTokens: 1e6 });
  const prefix = [-6000, -4000, -2000].map(request);
  const pricing = createPricingStore(dir);
  const options = { pricingMode: 'standard' };
  createQuotaTracker(dir).observe(groups(0.9), prefix, pricing.getQuota().rates, time, '', options);

  pricing.setOverride('gemini-4-carbon', { multiplier: 1 });
  const tracker = createQuotaTracker(dir);
  const rates = createPricingStore(dir).getQuota().rates;
  const later = [1000, 2000].map(request);
  const partial = tracker.observe(groups(0.8), [...prefix.slice(1), ...later], rates, time + 10_000, '', options).estimates[0];
  assert.equal(partial.estimateUsd, null);
  const recovered = tracker.observe(groups(0.8), [...prefix, ...later], rates, time + 20_000, '', options).estimates[0];
  assert.ok(Math.abs(recovered.estimateUsd - 100) < 1e-8, `expected $100, got ${recovered.estimateUsd}`);
});

test('native-host RPC: pricing.setOverride and pricing.clearOverride work with top-level and params payloads and update dashboard immediately', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-custom-pricing-rpc-'));
  const dataDir = join(dir, 'data');
  mkdirSync(dataDir, { recursive: true });
  const portFile = join(dir, 'DevToolsActivePort');
  writeFileSync(portFile, '12359\n/devtools/browser/test\n');
  const originalFetch = globalThis.fetch;
  const target = { id: 'price-win', type: 'page', title: 'Local - Antigravity', url: 'https://127.0.0.1:5059/c/conv-price', webSocketDebuggerUrl: 'ws://127.0.0.1:12359/devtools/page/price-win' };
  globalThis.fetch = async () => ({ ok: true, json: async () => [target] });

  let capturedClient = null;
  let stop;
  t.after(async () => {
    await stop?.();
    globalThis.fetch = originalFetch;
    rmSync(dir, { recursive: true, force: true });
  });

  createSettingsStore(dataDir).set({ enabled: true, currency: 'USD' });
  stop = startNativeIntegration({
    portFile,
    dataDir,
    home: dir,
    wsl: false,
    onStatus() {},
    parseSessionData: () => ({ conversationId: 'conv-price', requests: [], turns: [], errors: [] }),
    discover: async () => ['sampleNativeName'],
    connect: async () => {
      const listeners = new Set();
      const replies = [];
      const chunks = new Map();
      const client = {
        listeners,
        replies,
        onEvent(fn) { listeners.add(fn); },
        emit(event) { return Promise.all([...listeners].map(fn => fn(event))); },
        socket: { addEventListener() {}, close() {} },
        async send(method, params = {}) {
          if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'main-frame' } } };
          if (method === 'Page.addScriptToEvaluateOnNewDocument') return { identifier: 'script-price' };
          if (method === 'Runtime.evaluate') {
            const expr = String(params.expression || '');
            if (expr.includes('navigator.userAgent')) return { result: { value: { ua: 'Antigravity/2.39.0', isHub: true, sshKind: '', sshHost: '', title: target.title } } };
            if (expr.includes('globalThis.__agyPowertoolsReceiveChunk')) {
              const match = expr.match(/globalThis\.__agyPowertoolsReceiveChunk\?\.\((\d+),(-?\d+),(\d+),([\s\S]+)\)$/);
              if (match) {
                const id = Number(match[1]), idx = Number(match[2]), total = Number(match[3]);
                if (idx < 0 || total <= 0) chunks.delete(id);
                else {
                  const buf = chunks.get(id) || Array(total).fill('');
                  buf[idx] = JSON.parse(match[4]);
                  chunks.set(id, buf);
                  if (idx === total - 1) {
                    replies.push({ id, payload: JSON.parse(buf.join('')) });
                    chunks.delete(id);
                  }
                }
              }
              return { result: { value: 'ok' } };
            }
            if (expr.includes('globalThis.__agyPowertoolsReceive')) {
              const match = expr.match(/globalThis\.__agyPowertoolsReceive\?\.\((\d+),([\s\S]+)\)$/);
              if (match) replies.push({ id: Number(match[1]), payload: JSON.parse(match[2]) });
              return { result: { value: true } };
            }
            return { result: { value: false } };
          }
          return {};
        }
      };
      capturedClient = client;
      return client;
    }
  });

  await stop.ready;
  await capturedClient.emit({ method: 'Runtime.executionContextCreated', params: { context: { id: 30, origin: 'https://127.0.0.1:5059', auxData: { isDefault: true, frameId: 'main-frame' } } } });
  const rpc = async (id, body) => {
    await capturedClient.emit({
      method: 'Runtime.bindingCalled',
      params: { name: '__agyPowertoolsHost', executionContextId: 30, payload: JSON.stringify({ id, ...body }) }
    });
    return capturedClient.replies.find(r => r.id === id)?.payload;
  };

  // Save distinct models concurrently using both supported payload shapes.
  const [r1, r2] = await Promise.all([
    rpc(1, { method: 'pricing.setOverride', model: 'gemini-4-carbon', multiplier: 2 }),
    rpc(3, { method: 'pricing.setOverride', params: { model: 'gemini-4-neon', input: 6, output: 30, cache: 0.3 } })
  ]);
  const c1 = r1.rates.find(r => r.model === 'gemini-carbon');
  assert.equal(c1.custom, true);
  assert.equal(c1.multiplier, 2);
  assert.equal(resolveRate(c1, { pricingMode: 'standard', date: '2026-12-10' }).active.input, 8);

  // dashboard 立即返回最新自定义价格
  const dash1 = await rpc(2, { method: 'dashboard', force: false });
  const dc1 = dash1.pricing.rates.find(r => r.model === 'gemini-carbon');
  assert.equal(dc1.custom, true);
  assert.equal(dc1.multiplier, 2);

  const n2 = r2.rates.find(r => r.model === 'gemini-neon');
  assert.equal(n2.custom, true);
  assert.equal(n2.input, 6);
  assert.equal(dash1.pricing.rates.find(r => r.model === 'gemini-neon').input, 6);

  // 单模型清除
  const r3 = await rpc(4, { method: 'pricing.clearOverride', params: { model: 'gemini-4-neon' } });
  assert.equal(r3.rates.find(r => r.model === 'gemini-neon').custom, undefined);
  assert.equal(r3.rates.find(r => r.model === 'gemini-carbon').multiplier, 2);

  for (const [index, invalid] of [
    { method: 'pricing.clearOverride' },
    { method: 'pricing.clearOverride', model: 42 },
    { method: 'pricing.clearOverride', params: [] },
    { method: 'pricing.setOverride', model: 'gemini-4-carbon', override: null, multiplier: 9 },
    { method: 'pricing.setOverride', model: 'gemini-4-carbon', override: { input: false } }
  ].entries()) {
    const rejected = await rpc(20 + index, invalid);
    assert.match(rejected?.errorCode ?? '', /^PRICE_OVERRIDE_(INVALID|RATE)$/);
  }
  assert.equal(createPricingStore(dataDir).getOverrides()['gemini-carbon'].multiplier, 2);

  // 全部清除：回到内置 3x
  const r4 = await rpc(5, { method: 'pricing.clearOverride', model: '*' });
  const c4 = r4.rates.find(r => r.model === 'gemini-carbon');
  assert.equal(c4.custom, undefined);
  assert.equal(c4.quotaDefault, true);
  assert.equal(c4.multiplier, 3);
});

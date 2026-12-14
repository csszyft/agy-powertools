import test from 'node:test';
import assert from 'node:assert/strict';
import fs, { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createQuotaTracker } from '../lib/quota.mjs';
import { createQuotaCycleHistoryStore, hashAccountKey, hashShort } from '../lib/quota-cycle-history.mjs';

const DAY = 86400_000;
const BASE = Date.now();
const EMAIL = 'user@example.com';
const RATES = [{ model: 'gemini-4-neon', input: 2, output: 12, cache: 0.2 }];
const usage = (at = BASE, count = 8, model = 'Gemini 4 Neon') => Array.from({ length: count }, (_, index) => ({
  timestampMs: at - 1000 - index, model, inputTokens: 1_000_000
}));
const bucket = (resetTimeMs, remainingFraction = 0.8, bucketId = 'gemini-weekly') => ({ bucketId, remainingFraction, resetTimeMs });
const query = (tracker, now = BASE, window = 'weekly', accountEmail = EMAIL) => tracker.cycleHistory({ accountEmail, window, now });
const read = path => JSON.parse(readFileSync(path, 'utf8'));

function fixture(context) {
  const dir = mkdtempSync(join(tmpdir(), 'agy-cycles-'));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  const tracker = createQuotaTracker(dir);
  const observe = (buckets, now = BASE, requests = usage(), options = {}, email = EMAIL, rates = RATES) =>
    tracker.observe([{ buckets }], requests, rates, now, email, options);
  return { dir, tracker, observe, samples: join(dir, 'quota-samples.json'), archive: join(dir, 'quota-cycle-history.json') };
}

function trackWrites(context) {
  const writes = [];
  const rename = fs.renameSync;
  const mock = context.mock.method(fs, 'renameSync', (from, to) => {
    writes.push(to);
    return rename(from, to);
  });
  syncBuiltinESMExports();
  context.after(() => { mock.mock.restore(); syncBuiltinESMExports(); });
  return writes;
}

test('active summaries ride along with samples, hash attribution, and archive once at rollover', context => {
  const { tracker, observe, samples, archive } = fixture(context);
  const reset = BASE + DAY;
  const attribution = 't3:user@example.com';
  observe([bucket(reset)], BASE, usage(), { includeT3Acp: true, externalAcpQuotaKey: attribution, tierKey: 'pro' });
  const live = query(tracker);
  assert.equal(live.retentionDays, 1095);
  assert.deepEqual(live.pools, [{ poolKey: 'gemini', bucketId: 'gemini-weekly' }]);
  assert.deepEqual(live.current, [read(samples)[0].cycleSummary]);
  assert.equal(live.current[0].accountKey, hashAccountKey(' User@Example.com '));
  assert.equal(hashAccountKey('  '), '');
  assert.equal(live.current[0].sourceFlags.attributionId, hashShort(attribution));
  assert.equal(live.current[0].tierKey, 'pro');
  assert.deepEqual(live.current[0].quality, { usd: 'ok', tokens: 'ok' });
  assert.equal(existsSync(archive), false);
  observe([bucket(reset + 7 * DAY)], reset + 10000, usage(reset + 10000));
  const rolled = query(tracker, reset + 10000);
  assert.deepEqual(rolled.cycles, live.current);
  assert.equal(rolled.current.length, 1);
  assert.notEqual(rolled.revision, live.revision);
  assert.deepEqual(read(archive), { version: 1, cycles: live.current });
  assert.equal(readFileSync(archive, 'utf8').includes(EMAIL), false);
  assert.equal(readFileSync(archive, 'utf8').trim().split('\n').length, 1);
  if (process.platform !== 'win32') assert.equal(statSync(archive).mode & 0o777, 0o600);
});

test('reset jitter consolidates until a new full marker, even with identical reset times', context => {
  const { tracker, observe, archive } = fixture(context);
  const reset = BASE + DAY;
  observe([bucket(reset)]);
  observe([bucket(reset + 60000, 0.7)], BASE + 2000);
  assert.equal(query(tracker).current.length, 1);
  assert.equal(existsSync(archive), false);
  observe([bucket(null, 1)], BASE + 3000);
  assert.equal(query(tracker).cycles.length, 1);
  assert.equal(query(tracker).current.length, 0);
  observe([bucket(reset + 60000)], BASE + 6000, usage(BASE + 6000));
  assert.ok(query(tracker).current[0].flags.includes('earlyReset'));
  observe([], reset + DAY);
  assert.equal(query(tracker, reset + DAY).cycles.length, 2);
});

test('early rollover without a marker archives superseded cycles before the nominal reset', context => {
  const { tracker, observe } = fixture(context);
  observe([bucket(BASE + DAY)]);
  observe([bucket(BASE + 2 * DAY)], BASE + 3000, usage(BASE + 3000));
  assert.equal(query(tracker).cycles[0].resetTimeMs, BASE + DAY);
  assert.equal(query(tracker).current[0].resetTimeMs, BASE + 2 * DAY);
  assert.ok(query(tracker).current[0].flags.includes('earlyReset'));
});

test('a jittered cycle is not archived until the latest reported reset expires', context => {
  const { tracker, observe, archive } = fixture(context);
  const reset = BASE + DAY;
  observe([bucket(reset)]);
  observe([bucket(reset + 45000, 0.7)], BASE + 2000);
  observe([], reset + 10000);
  assert.equal(existsSync(archive), false);
  assert.equal(query(tracker, reset + 10000).current.length, 1);
  observe([], reset + 45000);
  assert.deepEqual(query(tracker, reset + 45000).cycles.map(row => row.resetTimeMs), [reset + 45000]);
});

test('mismatched account metadata in a persisted sample is never exposed as another account', context => {
  const { dir, samples, observe } = fixture(context);
  observe([bucket(BASE + DAY)]);
  const rows = read(samples);
  rows[0].cycleSummary.accountKey = hashAccountKey('other@example.com');
  writeFileSync(samples, JSON.stringify(rows));
  const restarted = createQuotaTracker(dir);
  assert.deepEqual(query(restarted, BASE, 'weekly', 'other@example.com').current, []);
  restarted.observe([], [], [], BASE + DAY);
  assert.deepEqual(query(restarted, BASE + DAY, 'weekly', 'other@example.com').cycles, []);
});

test('a failed store write keeps the dirty revision and can be retried without another upsert', context => {
  const { dir, tracker, observe, archive } = fixture(context);
  observe([bucket(BASE + DAY)]);
  const store = createQuotaCycleHistoryStore(dir);
  store.upsertMany(query(tracker).current);
  const revision = store.revision();
  const mock = context.mock.method(fs, 'renameSync', () => { throw Error('disk full'); });
  syncBuiltinESMExports();
  try {
    assert.throws(() => store.persist(), /disk full/);
    assert.equal(store.isDirty(), true);
    assert.equal(store.revision(), revision);
  } finally {
    mock.mock.restore();
    syncBuiltinESMExports();
  }
  assert.equal(store.persist(), true);
  assert.equal(store.persist(), false);
  assert.equal(read(archive).cycles.length, 1);
});

test('age and count eviction archive before pruning the last sample', context => {
  const { tracker, observe, samples } = fixture(context);
  observe([bucket(BASE + DAY)]);
  observe([], BASE + 9 * DAY);
  assert.deepEqual(read(samples), []);
  assert.equal(query(tracker).cycles.length, 1);
  const now = BASE + 10 * DAY;
  observe(Array.from({ length: 97 }, (_, index) => bucket(now + DAY, 0.7, `gemini-weekly-${index}`)), now, usage(now));
  assert.equal(read(samples).length, 96);
  const result = query(tracker, now);
  assert.equal(result.cycles.at(-1).bucketId, 'gemini-weekly-0');
  assert.equal(result.current.length, 96);
});

test('failed archive write retains samples until retry, flush persists both stores', context => {
  const { tracker, observe, archive, samples } = fixture(context);
  observe([bucket(BASE + DAY)]);
  const rename = fs.renameSync;
  const mock = context.mock.method(fs, 'renameSync', (from, to) => {
    if (to === archive) throw Error('disk full');
    return rename(from, to);
  });
  syncBuiltinESMExports();
  try {
    observe([], BASE + 9 * DAY);
    assert.equal(read(samples).length, 1);
    assert.equal(existsSync(archive), false);
    assert.equal(query(tracker).cycles.length, 1);
  } finally {
    mock.mock.restore();
    syncBuiltinESMExports();
  }
  assert.equal(tracker.flush(BASE + 9 * DAY), true);
  assert.equal(tracker.flush(BASE + 9 * DAY), false);
  observe([], BASE + 9 * DAY);
  assert.deepEqual(read(samples), []);
  assert.equal(read(archive).cycles.length, 1);
});

test('account, pool, window and tracker scopes cannot leak into each other', context => {
  const { tracker, observe } = fixture(context);
  const other = 'other@example.com';
  const reset = BASE + 3600_000;
  observe([bucket(reset), bucket(reset, 0.8, 'claude-weekly'), bucket(reset, 0.5, 'gemini-5h')]);
  observe([bucket(reset, 0.9, 'argon-weekly')], BASE, [], {}, other);
  assert.deepEqual(query(tracker).pools.map(pool => pool.poolKey).sort(), ['claude', 'gemini']);
  assert.equal(query(tracker, BASE, '5h').retentionDays, 90);
  assert.equal(query(tracker, BASE, '5h').current.length, 1);
  observe([], reset);
  assert.equal(query(tracker, reset).cycles.length, 2);
  assert.deepEqual(query(tracker, reset, 'weekly', other).cycles.map(row => row.poolKey), ['argon']);
  assert.deepEqual(query(fixture(context).tracker, reset).cycles, []);
  assert.throws(() => tracker.cycleHistory({ accountEmail: '   ' }));
});

test('unpriced requests and a priced segment use independent USD and token evidence', context => {
  const { observe, tracker } = fixture(context);
  const reset = BASE + DAY;
  const prefix = usage(BASE, 8, 'Gemini 4 Xenon');
  observe([bucket(reset, 0.5)], BASE, prefix);
  const first = query(tracker).current[0];
  assert.equal(first.estimate100Usd, null);
  assert.deepEqual(first.quality, { usd: 'unavailable', tokens: 'ok' });
  const combined = [...prefix, ...usage(BASE + 20000, 4)];
  const { estimates } = observe([bucket(reset, 0.45)], BASE + 20000, combined);
  const current = query(tracker).current[0];
  assert.deepEqual(current.quality, { usd: 'reference', tokens: 'ok' });
  assert.deepEqual(current.flags, ['segmentUsd']);
  assert.equal(current.evidence.usd.requests, 4);
  assert.equal(current.evidence.tokens.requests, 12);
  assert.equal(current.estimate100Tokens, estimates[0].estimateTokens);
  assert.equal(current.estimate100Usd, estimates[0].estimateUsd);
});

test('remote gap and evicted gap lock cap high-volume estimates at reference', context => {
  const { tracker, observe } = fixture(context);
  const reset = BASE + DAY;
  observe([bucket(reset, 0.9)], BASE, []);
  const requests = [];
  for (let step = 1; step <= 18; step++) {
    const now = BASE + step * 10000;
    requests.push(...usage(now));
    observe([bucket(reset, 0.9 - step * 0.02)], now, requests);
    if (step >= 6) assert.deepEqual(query(tracker).current[0].quality, { usd: 'reference', tokens: 'reference' });
  }
  const live = query(tracker).current[0];
  assert.equal(live.hasRemoteGap, true);
  assert.equal(live.remoteGapLocked, true);
});

test('price basis changes are material and reprice never changes stored cycles', context => {
  const { tracker, observe } = fixture(context);
  const reset = BASE + DAY;
  observe([bucket(reset)]);
  const initial = query(tracker);
  observe([bucket(reset)], BASE + 10000, usage(), {}, EMAIL, [{ ...RATES[0], input: 3 }]);
  const changed = query(tracker);
  assert.notEqual(initial.revision, changed.revision);
  assert.notEqual(initial.current[0].priceBasisId, changed.current[0].priceBasisId);
  const repriced = observe([bucket(reset)], BASE + 10000, usage(), { reprice: true }).estimates[0];
  assert.equal(repriced.priceBasisId, initial.current[0].priceBasisId);
  assert.equal(repriced.pricingMode, initial.current[0].pricingMode);
  assert.deepEqual(query(tracker), changed);
  observe([], reset);
  const frozen = query(tracker, reset);
  observe([bucket(reset)], reset, usage(), { reprice: true });
  assert.deepEqual(query(tracker, reset), frozen);
});

test('legacy backfill is conservative, memory-only at construction and capped at reference', context => {
  const { dir, samples, archive } = fixture(context);
  const record = {
    id: `${EMAIL}::gemini-weekly`, active: true, resetTimeMs: BASE - 1000, lastAt: BASE - 2000,
    checkpoints: [{ atMs: BASE - 2000, fraction: 0.7, observedCost: 12, observedTokens: 6000000, observedRequests: 10 }]
  };
  writeFileSync(samples, JSON.stringify([record, { ...record, id: 'gemini-weekly' },
    { ...record, id: `${EMAIL}::claude-weekly`, hasRemoteGap: true }]));
  const writes = trackWrites(context);
  const tracker = createQuotaTracker(dir);
  const { cycles } = query(tracker);
  assert.equal(cycles.length, 1);
  assert.deepEqual(cycles[0].flags, ['legacyBackfill']);
  assert.deepEqual(cycles[0].quality, { usd: 'reference', tokens: 'reference' });
  assert.deepEqual(writes, []);
  assert.equal(tracker.flush(), true);
  assert.deepEqual(writes.sort(), [samples, archive].sort());
  assert.equal(tracker.flush(), false);
});

for (const [label, content] of [['corrupt', '{'], ['oversized', ' '.repeat(8 * 1024 * 1024 + 1)]]) {
  test(`${label} archive is never replaced, including on expiry and pruning`, context => {
    const { dir, archive, samples } = fixture(context);
    writeFileSync(archive, content);
    const tracker = createQuotaTracker(dir);
    tracker.observe([{ buckets: [bucket(BASE + DAY)] }], usage(), RATES, BASE, EMAIL);
    tracker.observe([], [], [], BASE + 9 * DAY);
    assert.equal(read(samples).length, 1);
    assert.equal(readFileSync(archive, 'utf8'), content);
  });
}

test('#617: 100 idle observations, repeated reads, flush and reload never rewrite the archive', context => {
  const { dir, tracker, observe, archive, samples } = fixture(context);
  observe([bucket(BASE - 1000)]);
  const active = [bucket(BASE + 6 * DAY)];
  observe(active, BASE + 1000);
  const revision = tracker.cycleRevision();
  const mtime = statSync(archive).mtimeMs;
  const sampleMtime = statSync(samples).mtimeMs;
  const writes = trackWrites(context);
  for (let step = 1; step <= 100; step++) {
    const now = BASE + step * 360000;
    observe(active, now);
    assert.equal(query(tracker, now).revision, revision);
  }
  assert.equal(statSync(samples).mtimeMs, sampleMtime);
  assert.deepEqual(writes, []);
  tracker.flush();
  assert.equal(tracker.flush(), false);
  const restarted = createQuotaTracker(dir);
  assert.notEqual(restarted.cycleRevision(), revision);
  assert.equal(query(restarted).cycles.length, 1);
  restarted.observe([{ buckets: active }], usage(), RATES, BASE + 37000000, EMAIL);
  restarted.flush();
  assert.equal(restarted.flush(), false);
  assert.equal(statSync(archive).mtimeMs, mtime);
  assert.equal(writes.filter(path => path === archive).length, 0);
});

test('retention bounds age, per-bucket counts and global size with weekly preference', context => {
  const { dir, tracker, observe } = fixture(context);
  observe([bucket(BASE + DAY)]);
  const row = query(tracker).current[0];
  const store = createQuotaCycleHistoryStore(dir);
  const { accountKey } = row;
  const makeRows = (count, window, step) => Array.from({ length: count }, (_, index) => ({
    ...row, window, resetTimeMs: BASE - index * step, capturedAtMs: BASE - index * step - 1
  }));
  store.upsertMany([...makeRows(160, 'weekly', DAY), ...makeRows(440, '5h', 3600000),
    { ...row, bucketId: 'old', resetTimeMs: BASE - 1096 * DAY },
    { ...row, window: '5h', bucketId: 'old', resetTimeMs: BASE - 91 * DAY }], BASE);
  assert.equal(store.query({ accountKey }).length, 156);
  assert.equal(store.query({ accountKey, window: '5h' }).length, 432);
  assert.equal(store.persist(), true);
  const revision = store.revision();
  store.upsertMany([{ ...store.query({ accountKey }).at(-1), capturedAtMs: BASE + 1 }], BASE);
  assert.equal(store.revision(), revision);
  assert.equal(store.isDirty(), false);
  assert.equal(store.persist(), false);
  store.upsertMany(Array.from({ length: 8200 }, (_, index) => ({ ...row, bucketId: `pool-${index}`, window: '5h' })), BASE);
  assert.equal(store.query({ accountKey }).length, 156);
  assert.equal(store.query({ accountKey, window: '5h' }).length, 8192 - 156);
});

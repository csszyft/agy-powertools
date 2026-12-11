import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { createCloudUsageStore, parseCloudUsageBatch } from '../lib/cloud-usage.mjs';
import { decodeCompactRows, encodeCompactRows, summarizeRequests, timestampToMs } from '../lib/dashboard.mjs';
import { getLocalePack, SUPPORTED_LANGUAGES } from '../lib/locales/index.mjs';
import { createQuotaTracker } from '../lib/quota.mjs';
import { buildPeerSnapshot, createUsageSyncCoordinator, preparePeerRequests, writePeerSnapshot } from '../lib/usage-sync.mjs';
import { toZhTw } from '../lib/zh-tw.mjs';

const accountEmail = 'alice@example.com';
const conversationId = 'cloud-conversation-id';
const batchAt = timestampMs => ({
  conversationId, accountEmail, projectName: 'Cloud project',
  rows: [{ timestampMs, stepIndex: 12, modelEnum: 1535, providerRequestId: 'native-request-id', inputTokens: 500, cacheReadTokens: 100, outputTokens: 25 }]
});

test('Cloud capture passively reads the mounted native state and projects only completed usage fields', async () => {
  const now = Date.now();
  const metadata = {
    createdAt: { seconds: BigInt(Math.floor(now / 1000)), nanos: 85_000_000 },
    modelUsage: { model: 1535, inputTokens: 500n, cacheReadTokens: 100n, outputTokens: 25n, messageId: 'native-request-id', responseHeader: { a: 'omit' } }
  };
  const step = { status: 3, metadata, step: { case: 'plannerResponse', value: { response: 'omit' } } };
  const trajectorySlice = { conversationId, stepsInSlice: [{ status: 8, metadata }, step], stepsSlice: { startIndex: -2 }, totalStepsLength: 15 };
  const provider = { getState: () => ({ trajectorySlice }) };
  const neverCall = () => assert.fail('Cloud capture must not start a stream or request history');
  const trajProvider = { peek: () => provider, getAgentStates: () => new Map(), subscribe: neverCall };
  const nativeState = {
    userStatus: { email: accountEmail },
    trajectorySummaries: { summaries: { [conversationId]: { cloud: true, trajectoryMetadata: { projectId: 'project-id' } } } }
  };
  const project = { id: 'project-id', name: 'Cloud project', backendType: 3 };
  const storeFiber = { tag: 10, memoizedProps: { value: { store: { getState: () => nativeState, dispatch: neverCall } } } };
  const projectFiber = { tag: 10, memoizedProps: { value: { core: { projectManagementService: {
    projectsStateProvider: { getState: () => [{ project }] }
  } } } }, return: storeFiber };
  const view = {
    __reactFiber$fixture: { tag: 10, memoizedProps: { value: trajProvider }, return: projectFiber },
    getAttribute: () => conversationId
  };
  const context = {
    document: { querySelector: () => view, querySelectorAll: () => [view] },
    fetch: neverCall, __agyDashboard: { timestampToMs }
  };
  runInNewContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);
  const batches = [];
  const publish = async batch => { batches.push(JSON.parse(JSON.stringify(batch))); };
  for (const backendType of [1, 3, 4, 2]) {
    project.backendType = backendType;
    context.__agyNativeAdapter.captureCloudUsage(publish);
  }
  assert.equal(batches.length, 1);
  assert.equal(batches[0].rows.length, 1);
  assert.equal(batches[0].rows[0].stepIndex, 14);
  assert.doesNotMatch(JSON.stringify(batches[0]), /responseHeader|omit/);
  const [parsed] = parseCloudUsageBatch(batches[0], now);
  assert.equal(parsed.model, 'Gemini 4 Neon (XHigh)');
  assert.equal(parsed.timestampMs, Math.floor(now / 1000) * 1000 + 85);
  assert.equal(parsed.inputTokens + parsed.cacheReadTokens + parsed.outputTokens, 625);
  trajectorySlice.stepsInSlice = [...trajectorySlice.stepsInSlice];
  context.__agyNativeAdapter.captureCloudUsage(publish);
  assert.equal(batches.length, 1);

  trajectorySlice.stepsInSlice = [{ ...step }];
  context.__agyNativeAdapter.captureCloudUsage(async () => { throw new Error('Host disconnected'); });
  await Promise.resolve();
  context.__agyNativeAdapter.captureCloudUsage(publish);
  assert.equal(batches.length, 2);
});

test('Cloud parser rejects records with missing identity, invalid timestamps or absent usage', () => {
  const now = Date.now();
  const batch = batchAt(now);
  assert.deepEqual(parseCloudUsageBatch({ ...batch, accountEmail: '' }, now), []);
  assert.deepEqual(parseCloudUsageBatch({ ...batch, conversationId: '../wrong' }, now), []);
  assert.deepEqual(parseCloudUsageBatch(batchAt(now - 91 * 86_400_000), now), []);
  assert.deepEqual(parseCloudUsageBatch({ ...batch, rows: [{ timestampMs: now, stepIndex: 2, modelEnum: 1535 }] }, now), []);
});

test('Cloud usage survives reopening, appears in stats and merges shared snapshots by request ID', async t => {
  const root = mkdtempSync(join(tmpdir(), 'agy-cloud-usage-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dataDir = join(root, 'profile');
  const syncDir = join(root, 'peers');
  const now = Date.now();
  const batch = batchAt(now - 60_000);
  const settings = { syncEnabled: false };
  const createCoordinator = () => createUsageSyncCoordinator({
    dataDir, appDataDirGetter: () => join(root, 'antigravity'), settingsGetter: () => settings, env: {}, home: root, discoverSshHosts: () => []
  });
  const initial = createCoordinator();
  assert.equal(initial.mergedDashboard().requests.length, 0);
  assert.equal(initial.recordCloudUsage(batch), 1);
  const [record] = initial.mergedDashboard().requests;
  assert.equal(record.source, 'cloud');
  assert.equal(record.accountEmail, accountEmail);
  const restarted = createCoordinator();
  assert.equal(restarted.recordCloudUsage(batch), 0);
  assert.deepEqual(restarted.mergedDashboard().requests, [record]);
  assert.equal(decodeCompactRows(encodeCompactRows([record]))[0].source, 'cloud');
  const range = { start: 0, end: now + 1 };
  assert.equal(summarizeRequests([record], range, [], { source: 'app' }).tokens, 0);
  assert.equal(summarizeRequests([record], range, [], { source: 'cloud' }).tokens, 625);
  assert.equal(restarted.mergedDashboard().days[0].tokens, 625);

  const peer = { deviceId: 'peer-test', deviceName: 'Test peer', now };
  const [peerOnly] = parseCloudUsageBatch({ ...batch, conversationId: 'another-cloud-conversation' }, now);
  const peerRows = preparePeerRequests([record, peerOnly], peer);
  assert.deepEqual(peerRows.map(row => row.source), ['cloud', 'cloud']);
  writePeerSnapshot(syncDir, 'device-peer-test.json', buildPeerSnapshot({ ...peer, requests: peerRows }));
  Object.assign(settings, { syncEnabled: true, syncDir });
  assert.equal((await restarted.syncNow({ forceSsh: false })).ok, true);
  const merged = restarted.mergedDashboard().requests;
  assert.equal(merged.length, 2);
  assert.equal(merged.find(row => row.id === peerOnly.id)?.isRemotePeer, true);
  await restarted.flushPendingSync();

  const store = createCloudUsageStore(dataDir);
  for (const providerRequestId of ['next-request', undefined]) {
    const next = { ...batch, rows: [{ ...batch.rows[0], providerRequestId, stepIndex: 13 }] };
    assert.equal(store.record(next), 1);
    assert.equal(store.record(next), 0);
  }
  assert.equal(createCloudUsageStore(dataDir).requests().length, 3);
});

test('Cloud usage contributes to its recorded account quota estimate', t => {
  const root = mkdtempSync(join(tmpdir(), 'agy-cloud-quota-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const tracker = createQuotaTracker(root);
  const now = Date.now();
  const records = parseCloudUsageBatch(batchAt(now - 60_000), now);
  const groups = [{ displayName: 'Gemini', buckets: [{ bucketId: 'gemini-5h', remainingFraction: 0.8 }] }];
  assert.equal(tracker.observe(groups, records, [], now, accountEmail).estimates[0].observedRequests, 1);
  assert.equal(tracker.observe(groups, records, [], now, 'bob@example.com').estimates[0].observedRequests, 0);
});

test('Cloud tooltip has an entry in each supported locale and uses permitted punctuation', () => {
  const english = 'Antigravity Cloud session';
  const simplified = 'Antigravity 云端会话';
  const traditional = toZhTw(simplified);
  assert.equal(traditional, 'Antigravity 雲端工作階段');
  for (const language of SUPPORTED_LANGUAGES) {
    const value = { en: english, 'zh-CN': simplified, 'zh-TW': traditional }[language] ?? getLocalePack(language)?.uiEntries[english];
    assert.ok(value, language);
    assert.doesNotMatch(value, /[\u00b7\u2022\u2027\u30fb]/, language);
  }
});

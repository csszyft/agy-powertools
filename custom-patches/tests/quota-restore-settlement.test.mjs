import assert from 'node:assert/strict';
import test from 'node:test';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { applyCustomPatches } from '../apply-custom-patches.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../..');
const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const BASE = Date.parse('2026-12-20T00:00:00Z');
const EMAIL = 'user@example.com';

// 使用固定费率使每次请求费用精确可控：input=10$/M，output=0，cache=0
const RATES = [{ model: 'gemini-4-neon', input: 10, cache: 0, output: 0, cacheWrite: 0 }];

function makeReq(billedAtMs, costUsd, email = EMAIL) {
  const tokens = Math.round(costUsd * 100_000); // $10/M => 100k tokens = $1
  return {
    timestampMs: billedAtMs - 5_000,
    durationMs: 5_000,
    model: 'Gemini 4 Neon',
    accountEmail: email,
    inputTokens: tokens,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0
  };
}

async function createPatchedTracker(t) {
  const sandbox = mkdtempSync(join(tmpdir(), 'agy-patch24-'));
  const pluginDir = join(sandbox, 'plugin');
  const dataDir = join(sandbox, 'data');
  mkdirSync(dataDir, { recursive: true });
  t.after(() => rmSync(sandbox, { recursive: true, force: true }));
  cpSync(repoRoot, pluginDir, {
    recursive: true,
    filter: src => {
      const rel = relative(repoRoot, src).replaceAll('\\', '/');
      return !/^(?:\.git|node_modules|dist)(?:\/|$)/.test(rel);
    }
  });
  const res = await applyCustomPatches(pluginDir);
  assert.equal(res.summary.skipped, 0, JSON.stringify(res.needsAdaptation));
  assert.equal(res.summary.error, 0);
  const { createQuotaTracker } = await import(pathToFileURL(join(pluginDir, 'lib/quota.mjs')).href);
  const open = () => createQuotaTracker(dataDir);
  const readSamples = () => JSON.parse(readFileSync(join(dataDir, 'quota-samples.json'), 'utf8'));
  const writeSamples = rows => writeFileSync(join(dataDir, 'quota-samples.json'), JSON.stringify(rows, null, 2));
  return { open, dataDir, readSamples, writeSamples };
}

function observeBucket(tracker, bucketId, window, fraction, resetTimeMs, requests, now) {
  return tracker.observe(
    [{ displayName: 'Gemini Models', buckets: [{ bucketId, window, remainingFraction: Number(fraction.toFixed(6)), resetTimeMs }] }],
    requests,
    RATES,
    now,
    EMAIL,
    { pricingMode: 'standard' }
  ).estimates[0];
}

test('场景 A: curve 滑窗挤掉回血上升沿时，合并 checkpoints 仍可识别圣诞部分回血并避免推算爆表 (#885)', async t => {
  const { open, readSamples, writeSamples } = await createPatchedTracker(t);
  const reset = BASE + 7 * DAY;
  const requests = [];

  // 回血前：累计花费约 $86.4，剩余从 1.0 降到 0.28（即 $120/100%）
  for (let i = 1; i <= 16; i++) {
    const at = BASE + i * 2 * HOUR;
    requests.push(makeReq(at - 10_000, 5.4));
  }
  const restoreLowAt = BASE + 32 * HOUR; // 0.28

  // 圣诞部分回血至 0.49（+21%），之后 20 小时继续消耗至 0.285，再跌破至 0.2741
  const postRestoreStart = BASE + 40 * HOUR;
  for (let i = 1; i <= 20; i++) {
    requests.push(makeReq(postRestoreStart + i * HOUR - 10_000, 1.2));
  }
  const postNow = postRestoreStart + 21 * HOUR;
  requests.push(makeReq(postNow - 10_000, 1.2));

  // 构造旧版遗留记录：curve 只剩回血后的递减点（已把 0.28 低点挤出），但 checkpoints[14] 仍保留 0.2797
  const legacyRecord = {
    id: `${EMAIL}::gemini-weekly`,
    resetTimeMs: reset,
    active: true,
    lastAt: postNow - HOUR,
    hasRemoteGap: true,
    remoteGapLocked: true,
    checkpoints: [
      { atMs: BASE + 28 * HOUR, fraction: 0.3279, observedCost: 80.64, observedTokens: 8_064_000, observedRequests: 14, unpricedRequests: 0, unpricedTokens: 0, pricingMode: 'standard' },
      { atMs: restoreLowAt, fraction: 0.2797, observedCost: 86.4, observedTokens: 8_640_000, observedRequests: 16, unpricedRequests: 0, unpricedTokens: 0, pricingMode: 'standard' }
    ],
    curve: [
      { atMs: BASE + 10 * MINUTE, fraction: 0.9946 },
      { atMs: postRestoreStart, fraction: 0.4898 },
      { atMs: postRestoreStart + 10 * HOUR, fraction: 0.3898 },
      { atMs: postNow - HOUR, fraction: 0.285 }
    ]
  };
  writeSamples([legacyRecord]);

  const tracker = open();
  const est = observeBucket(tracker, 'gemini-weekly', 'weekly', 0.2741, reset, requests, postNow);
  tracker.flush(postNow);

  const saved = readSamples();
  assert.ok(saved.some(r => r.fullMarker && r.restored), '应写入 restored fullMarker');
  // 恢复后不应跨回血把 25.2$ 压进 0.0538 的极小分母（$468+）
  if (est.estimateUsd != null) {
    assert.ok(est.estimateUsd < 200, `推算金额异常爆表: ${est.estimateUsd}`);
  }
});

test('场景 B: 延迟补扣增量比 1.196x（5H）与 1.162x（周）不误锁 hasRemoteGap，准确推算约 $30 与 $120', async t => {
  const { open, readSamples } = await createPatchedTracker(t);
  const tracker = open();
  const t0 = BASE + HOUR;
  const reset5h = t0 + 5 * HOUR;
  const resetWeekly = t0 + 7 * DAY;

  // 对齐本机 mirelamartland46 实测结构：
  // 08:20:53 (frac5h=0.9842, cost=0.47) -> 08:27:01 (cost=2.66, frac5h=0.9239, fracW=0.9804)
  // -> 08:54:54 (cost=16.63, frac5h=0.8177, fracW=0.9538)
  // -> 08:55:55 (零请求延迟补扣: frac5h=0.4458 [-37.19%], fracW=0.8608 [-9.30%])
  //   5H 增量比: (0.9239-0.4458) / ((16.63-2.66)/2.66 * (1-0.9239)) = 0.4781 / 0.3996 = 1.196x
  //   W  增量比: (0.9804-0.8608) / ((16.63-2.66)/2.66 * (1-0.9804)) = 0.1196 / 0.1029 = 1.162x
  const requests = [makeReq(t0 + 30_000, 0.47)];
  observeBucket(tracker, 'gemini-5h', '5h', 0.9842, reset5h, requests.slice(), t0 + 53_000);
  observeBucket(tracker, 'gemini-weekly', 'weekly', 0.9954, resetWeekly, requests.slice(), t0 + 53_000);

  requests.push(makeReq(t0 + 3 * MINUTE, 1.0), makeReq(t0 + 5 * MINUTE, 1.19));
  const tBefore = t0 + 7 * MINUTE; // 08:27:01Z
  observeBucket(tracker, 'gemini-5h', '5h', 0.9239, reset5h, requests.slice(), tBefore);
  observeBucket(tracker, 'gemini-weekly', 'weekly', 0.9804, resetWeekly, requests.slice(), tBefore);

  // 后续 27 分钟发出累计 $13.97（总计 $16.63），末次请求在 tPrev 前 14 秒
  const tPrev = tBefore + 27 * MINUTE + 53_000;
  for (let i = 1; i <= 13; i++) requests.push(makeReq(tBefore + i * 2 * MINUTE, 1.0));
  requests.push(makeReq(tPrev - 14_000, 0.97));
  observeBucket(tracker, 'gemini-5h', '5h', 0.8177, reset5h, requests.slice(), tPrev);
  observeBucket(tracker, 'gemini-weekly', 'weekly', 0.9538, resetWeekly, requests.slice(), tPrev);

  const tCur = tPrev + 61_000; // 1 分钟后零请求补扣
  const est5h = observeBucket(tracker, 'gemini-5h', '5h', 0.4458, reset5h, requests.slice(), tCur);
  const estWeekly = observeBucket(tracker, 'gemini-weekly', 'weekly', 0.8608, resetWeekly, requests.slice(), tCur);
  tracker.flush(tCur);

  const rows = readSamples();
  const row5h = rows.find(r => r.id.endsWith('gemini-5h'));
  const rowW = rows.find(r => r.id.endsWith('gemini-weekly'));
  assert.equal(row5h.hasRemoteGap, undefined, '5H 不应误标 hasRemoteGap');
  assert.equal(rowW.hasRemoteGap, undefined, '周限额不应误标 hasRemoteGap');
  assert.ok(Math.abs(est5h.estimateUsd - 30.0) < 0.2, `5H 推算应接近 $30，实际 ${est5h.estimateUsd}`);
  assert.ok(Math.abs(estWeekly.estimateUsd - 119.5) < 0.5, `周限额推算应接近 $119.5，实际 ${estWeekly.estimateUsd}`);
});

test('场景 C: 高频连续使用未结清 before（增量比 1.12x）与 20 分钟 1.11% 小额尾款不误锁', async t => {
  const { open, readSamples } = await createPatchedTracker(t);
  const tracker = open();
  const t0 = BASE + HOUR;
  const reset = t0 + 5 * HOUR;
  const requests = [];

  // 先建立未完全结清的 before（$17.17 -> used 55.91%，真实率 $30/100%）
  for (let i = 1; i <= 17; i++) requests.push(makeReq(t0 + i * MINUTE, 1.0));
  requests.push(makeReq(t0 + 17 * MINUTE + 30_000, 0.17));
  const tBefore = t0 + 18 * MINUTE;
  observeBucket(tracker, 'gemini-5h', '5h', 0.4409, reset, requests.slice(), tBefore);

  // 11 分 20 秒内再发 $6.10（总计 $23.27），先扣一部分到 0.2316，再 62s 零请求补扣 3.09% 到 0.2007
  // expectedRecent = (6.10 / 17.17) * 0.5591 = 0.1986; actualRecent = 0.4409 - 0.2007 = 0.2402 (~1.21x)
  for (let i = 1; i <= 6; i++) requests.push(makeReq(tBefore + i * MINUTE, 1.0));
  const tPrev = tBefore + 11 * MINUTE + 20_000;
  requests.push(makeReq(tPrev - 32_000, 0.10));
  observeBucket(tracker, 'gemini-5h', '5h', 0.2316, reset, requests.slice(), tPrev);

  const tCur = tPrev + 62_000;
  observeBucket(tracker, 'gemini-5h', '5h', 0.2007, reset, requests.slice(), tCur);

  // 再过 20 分钟出现 1.11% 小额尾款补扣（且 20 分钟内仍有新请求结束于 cur 前 20 分钟内）
  const tTailStart = tCur + 2 * MINUTE;
  requests.push(makeReq(tTailStart + 2 * MINUTE, 0.35));
  observeBucket(tracker, 'gemini-5h', '5h', 0.2007, reset, requests.slice(), tTailStart + 3 * MINUTE);
  const tTailEnd = tTailStart + 23 * MINUTE;
  const est = observeBucket(tracker, 'gemini-5h', '5h', 0.1896, reset, requests.slice(), tTailEnd);
  tracker.flush(tTailEnd);

  const row = readSamples().find(r => r.id.endsWith('gemini-5h'));
  assert.equal(row.hasRemoteGap, undefined, '未结清锚点与 1.11% 小额尾款不应误锁 hasRemoteGap');
  assert.ok(Math.abs(est.estimateUsd - (23.62 / 0.8104)) < 0.05, `推算应走全周期直算: ${est.estimateUsd}`);
});

test('场景 D: 真实异机缺口（空闲 1 小时后掉额，或极小本地用量搭配大幅掉额）仍触发 hasRemoteGap', async t => {
  const { open, readSamples } = await createPatchedTracker(t);
  const tracker = open();
  const t0 = BASE + HOUR;
  const reset = t0 + 5 * HOUR;
  const requests = [makeReq(t0 + MINUTE, 3.0)];
  observeBucket(tracker, 'gemini-5h', '5h', 0.90, reset, requests.slice(), t0 + 2 * MINUTE);

  // 用例 D1：空闲 1 小时后零请求掉额 5%
  const tIdle = t0 + 65 * MINUTE;
  observeBucket(tracker, 'gemini-5h', '5h', 0.90, reset, requests.slice(), tIdle);
  observeBucket(tracker, 'gemini-5h', '5h', 0.85, reset, requests.slice(), tIdle + 2 * MINUTE);
  tracker.flush(tIdle + 2 * MINUTE);
  assert.equal(readSamples().find(r => r.id.endsWith('gemini-5h')).hasRemoteGap, true, '空闲后掉额应触发 hasRemoteGap');

  // 用例 D2：虽有少量本地请求，但远端大幅掉额（远超 1.5x）
  const { open: open2, readSamples: read2 } = await createPatchedTracker(t);
  const tr2 = open2();
  const r2 = [makeReq(t0 + MINUTE, 3.0)];
  observeBucket(tr2, 'gemini-5h', '5h', 0.90, reset, r2.slice(), t0 + 2 * MINUTE);
  r2.push(makeReq(t0 + 15 * MINUTE, 0.5));
  observeBucket(tr2, 'gemini-5h', '5h', 0.88, reset, r2.slice(), t0 + 16 * MINUTE);
  observeBucket(tr2, 'gemini-5h', '5h', 0.60, reset, r2.slice(), t0 + 18 * MINUTE);
  tr2.flush(t0 + 18 * MINUTE);
  assert.equal(read2().find(r => r.id.endsWith('gemini-5h')).hasRemoteGap, true, '大幅超比例掉额应触发 hasRemoteGap');
});

test('场景 E: 旧版误标 hasRemoteGap（未 locked）的同结构记录在下次 observe 时自动自愈', async t => {
  const { open, readSamples, writeSamples } = await createPatchedTracker(t);
  const t0 = BASE + HOUR;
  const reset = t0 + 5 * HOUR;
  const requests = [
    makeReq(t0 + 30_000, 0.47),
    makeReq(t0 + 3 * MINUTE, 1.0),
    makeReq(t0 + 5 * MINUTE, 1.19)
  ];
  const tBefore = t0 + 7 * MINUTE;
  const tPrev = tBefore + 27 * MINUTE + 53_000;
  for (let i = 1; i <= 13; i++) requests.push(makeReq(tBefore + i * 2 * MINUTE, 1.0));
  requests.push(makeReq(tPrev - 14_000, 0.97));
  const tCur = tPrev + 61_000;

  writeSamples([{
    id: `${EMAIL}::gemini-5h`,
    resetTimeMs: reset,
    active: true,
    lastAt: tCur,
    hasRemoteGap: true,
    checkpoints: [
      { atMs: t0 + 53_000, fraction: 0.9842, observedCost: 0.47, observedTokens: 47_000, observedRequests: 1, unpricedRequests: 0, unpricedTokens: 0, pricingMode: 'standard' },
      { atMs: tBefore, fraction: 0.9239, observedCost: 2.66, observedTokens: 266_000, observedRequests: 3, unpricedRequests: 0, unpricedTokens: 0, pricingMode: 'standard' },
      { atMs: tPrev, fraction: 0.8177, observedCost: 16.63, observedTokens: 1_663_000, observedRequests: 17, unpricedRequests: 0, unpricedTokens: 0, pricingMode: 'standard' },
      { atMs: tCur, fraction: 0.4458, observedCost: 16.63, observedTokens: 1_663_000, observedRequests: 17, unpricedRequests: 0, unpricedTokens: 0, pricingMode: 'standard' }
    ],
    curve: [
      { atMs: t0 + 53_000, fraction: 0.9842 },
      { atMs: tBefore, fraction: 0.9239 },
      { atMs: tPrev, fraction: 0.8177 },
      { atMs: tCur, fraction: 0.4458 }
    ]
  }]);

  const tracker = open();
  requests.push(makeReq(tCur + 30_000, 1.0));
  const est = observeBucket(tracker, 'gemini-5h', '5h', 0.4125, reset, requests, tCur + MINUTE);
  tracker.flush(tCur + MINUTE);

  const row = readSamples().find(r => r.id.endsWith('gemini-5h'));
  assert.equal(row.hasRemoteGap, undefined, '旧版误标 hasRemoteGap 应在下次 observe 自愈清除');
  assert.ok(Math.abs(est.estimateUsd - (17.63 / 0.5875)) < 0.05, `自愈后推算应为全周期直算: ${est.estimateUsd}`);
});

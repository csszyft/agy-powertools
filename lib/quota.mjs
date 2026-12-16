import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { atomicWriteJson } from './atomic-fs.mjs';
import { readAccountFile } from './account-file.mjs';
import { estimateCost, resolveRate } from './pricing.mjs';
import { createQuotaCycleHistoryStore, cycleQuality, hashAccountKey, hashShort, RESET_TIME_JITTER_MS, sameCycle, sameSummary, validCycle } from './quota-cycle-history.mjs';
export { weeklyPaceSummary } from './account-helpers.mjs';

const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_TIMELINE_ENTRIES = 256;
const MAX_CHECKPOINTS = 16;
const MIN_ESTIMATE_DELTA = 0.01;
const MIN_ESTIMATE_REQUESTS = 3;
const MAX_CURVE_POINTS = 32;
const MAX_OFFLINE_SNAPSHOTS = 32;
const CURVE_MIN_INTERVAL_MS = 10 * 60_000;
const QUOTA_FULL_MARKER_FLUSH_MS = 30 * 60_000;
const CYCLE_START_OVERLAP_MS = 15 * 60_000;

function normalizeEmail(value) {
  return typeof value === 'string' && value.trim() ? value.trim().toLowerCase() : '';
}

function clampFraction(value) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(1, value))
    : null;
}

function sanitizeCurvePoints(points) {
  if (!Array.isArray(points)) return [];
  const clean = [];
  for (const pt of points) {
    const atMs = Number(pt?.atMs ?? pt?.timestampMs);
    const fraction = clampFraction(pt?.fraction);
    if (!Number.isFinite(atMs) || atMs <= 0 || fraction == null) continue;
    clean.push({ atMs: Math.floor(atMs), fraction: Number(fraction.toFixed(4)) });
  }
  clean.sort((a, b) => a.atMs - b.atMs);
  const deduped = [];
  for (const pt of clean) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.atMs === pt.atMs) deduped[deduped.length - 1] = pt;
    else deduped.push(pt);
  }
  return deduped.slice(-MAX_CURVE_POINTS);
}

function appendCurvePoint(existing, atMs, fraction) {
  const frac = clampFraction(fraction);
  if (!Number.isFinite(atMs) || atMs <= 0 || frac == null) return sanitizeCurvePoints(existing);
  const ts = Math.floor(atMs);
  const cleanFrac = Number(frac.toFixed(4));
  const points = sanitizeCurvePoints(existing);
  if (!points.length) return [{ atMs: ts, fraction: cleanFrac }];
  const last = points[points.length - 1];
  if (ts < last.atMs) return points;
  if (ts === last.atMs) {
    points[points.length - 1] = { atMs: ts, fraction: cleanFrac };
    return points;
  }
  const changed = Math.abs(last.fraction - cleanFrac) >= 0.001;
  if (changed || ts - last.atMs >= CURVE_MIN_INTERVAL_MS) {
    points.push({ atMs: ts, fraction: cleanFrac });
  } else if (points.length >= 2 && Math.abs(points[points.length - 2].fraction - last.fraction) < 0.001 && Math.abs(last.fraction - cleanFrac) < 0.001) {
    points[points.length - 1] = { atMs: ts, fraction: cleanFrac };
  } else {
    points.push({ atMs: ts, fraction: cleanFrac });
  }
  if (points.length <= MAX_CURVE_POINTS) return points;
  // Always keep the earliest baseline point plus the most recent tail.
  return [points[0], ...points.slice(-(MAX_CURVE_POINTS - 1))];
}

function sanitizeSnapshotGroups(groups) {
  if (!Array.isArray(groups)) return [];
  const out = [];
  for (const group of groups) {
    if (!group || typeof group !== 'object') continue;
    const displayName = typeof group.displayName === 'string' ? group.displayName.trim().slice(0, 120) : '';
    const buckets = [];
    for (const bucket of Array.isArray(group.buckets) ? group.buckets : []) {
      if (!bucket || bucket.disabled === true || typeof bucket.bucketId !== 'string' || !bucket.bucketId) continue;
      const fraction = clampFraction(bucket.remainingFraction);
      if (fraction == null) continue;
      const rawResetMs = Number.isFinite(bucket.resetTimeMs) ? Math.floor(bucket.resetTimeMs) : null;
      const resetTimeMs = (fraction >= 1 && bucket.description === '') ? null : rawResetMs;
      const win = bucket.window === 'weekly' || /weekly/i.test(bucket.bucketId) ? 'weekly' : '5h';
      buckets.push({
        bucketId: bucket.bucketId.slice(0, 120),
        window: win,
        remainingFraction: Number(fraction.toFixed(4)),
        remainingPercent: Number((fraction * 100).toFixed(1)),
        resetTimeMs,
        resetAt: resetTimeMs
      });
    }
    if (buckets.length) {
      out.push({
        displayName,
        buckets
      });
    }
  }
  return out;
}

function quotaBucketPoolKey(groupName = '', bucketId = '') {
  const combined = `${groupName} ${bucketId}`;
  if (/argon/i.test(combined)) return 'argon';
  if (/claude|gpt|\b3p\b/i.test(combined)) return 'claude';
  if (/gemini/i.test(combined)) return 'gemini';
  return '';
}

function requestQuotaPoolKey(modelLabel = '', hasArgonPool = false) {
  const raw = String(modelLabel || '');
  if (/claude|gpt/i.test(raw)) return 'claude';
  if (hasArgonPool && /argon/i.test(raw)) return 'argon';
  if (/gemini|orchestrator/i.test(raw)) return 'gemini';
  return '';
}

function hasUnmeasuredDrop(prev, cur) {
  if (cur.observedRequests < prev.observedRequests || cur.observedTokens !== prev.observedTokens) return false;
  const drop = prev.fraction - cur.fraction;
  return (drop > 0.005 && (cur.observedTokens === 0 || cur.zeroRequestDrop === true))
    || (drop >= 0.02 && cur.atMs - prev.atMs >= 60_000);
}

function readUnpricedTokens(checkpoint) {
  if (Number.isFinite(checkpoint.unpricedTokens)) return checkpoint.unpricedTokens;
  return (checkpoint.unpricedRequests ?? 0) === 0 ? 0 : null;
}

function hasPricingCoverage(tokens, requests, unpricedTokens, unpricedRequests) {
  if (unpricedRequests < 0 || unpricedRequests > requests) return false;
  if (unpricedTokens == null) return unpricedRequests <= requests * 0.05;
  return unpricedTokens >= 0 && unpricedTokens <= tokens * 0.1;
}

function poolPriceBasis(rates, poolKey, hasArgonPool, pricingMode, refMs) {
  const referenceDate = new Date(refMs);
  const date = Number.isFinite(referenceDate.getTime()) ? referenceDate.toISOString().slice(0, 10) : undefined;
  const costFields = rate => [rate.input, rate.cache, rate.output, rate.cacheWrite ?? 0];
  const parts = (Array.isArray(rates) ? rates : []).flatMap(rate => {
    // A request routed through the orchestrator can be attributed to a different pool from its execution model.
    if (!poolKey || typeof rate?.model !== 'string' ||
        (rate.model !== 'gemini-4-hydrogen' && requestQuotaPoolKey(rate.model, hasArgonPool) !== poolKey)) return [];
    const { active, standard, promoActive, until } = resolveRate(rate, { pricingMode, date });
    const current = costFields(active);
    const next = costFields(standard);
    const changes = promoActive && current.some((value, index) => value !== next[index]);
    return [JSON.stringify([rate.model, current, ...(changes ? [until, next] : [])])];
  });
  return JSON.stringify(parts.sort());
}

function cycleSummary(record, checkpoint, { email, poolKey, bucketId, window, cycleStartMs, estimateUsd, estimateTokens,
  usdEvidence, tokensEvidence, tierKey, flags = [] }) {
  const { observedCost, observedTokens, observedRequests, pricingMode, priceBasis, sharedQuotaPool } = checkpoint;
  const capped = record.hasRemoteGap || record.remoteGapLocked || flags.includes('legacyBackfill');
  const positive = value => Number.isFinite(value) && value > 0 ? value : null;
  if (usdEvidence?.unpricedRequests && estimateUsd) flags.push('partialPricing');
  if (usdEvidence?.segment) flags.push('segmentUsd');
  if (tokensEvidence?.segment) flags.push('segmentTokens');
  if (record.clampedLastFullAt || cycleStartMs > record.resetTimeMs - (window === 'weekly' ? SEVEN_DAYS_MS : FIVE_HOURS_MS)) flags.push('earlyReset');
  return {
    accountKey: hashAccountKey(email), poolKey, bucketId, window, cycleStartMs,
    resetTimeMs: record.resetTimeMs, capturedAtMs: checkpoint.atMs, usedFraction: 1 - checkpoint.fraction,
    observedUsd: Number.isFinite(observedCost) && observedCost >= 0 ? observedCost : null,
    observedTokens: Number.isFinite(observedTokens) && observedTokens >= 0 ? observedTokens : null,
    observedRequests, estimate100Usd: positive(estimateUsd), estimate100Tokens: positive(estimateTokens),
    pricingMode: pricingMode === 'standard' ? 'standard' : 'promo', priceBasisId: priceBasis ? hashShort(priceBasis) : '',
    quality: { usd: cycleQuality(estimateUsd, usdEvidence, capped), tokens: cycleQuality(estimateTokens, tokensEvidence, capped) },
    hasRemoteGap: Boolean(record.hasRemoteGap), remoteGapLocked: Boolean(record.remoteGapLocked),
    sourceFlags: {
      cli: record.includeCli !== false, t3: Boolean(record.includeT3Acp), orca: Boolean(record.includeOrcaAcp),
      external: Boolean(record.includeExternalAcp), shared: Boolean(sharedQuotaPool),
      attributionId: record.externalAcpQuotaKey ? hashShort(record.externalAcpQuotaKey) : ''
    },
    tierKey: typeof tierKey === 'string' ? tierKey : null, flags,
    ...(usdEvidence || tokensEvidence ? { evidence: { usd: usdEvidence, tokens: tokensEvidence } } : {})
  };
}

function legacySummary(record) {
  if (record.fullMarker || record.hasRemoteGap || record.remoteGapLocked || record.untrackedRemoteGap ||
      record.evictedGaps?.length || !Array.isArray(record.checkpoints) || !record.checkpoints.length) return null;
  const [email, bucketId, extra] = record.id.split('::');
  const poolKey = quotaBucketPoolKey('', bucketId);
  if (!normalizeEmail(email) || !bucketId || extra != null || !poolKey || !/weekly|5h/i.test(bucketId)) return null;
  const window = /weekly/i.test(bucketId) ? 'weekly' : '5h';
  const cycleStartMs = record.clampedLastFullAt || record.resetTimeMs - (window === 'weekly' ? SEVEN_DAYS_MS : FIVE_HOURS_MS);
  let prev;
  for (const point of record.checkpoints) {
    if (!Number.isFinite(point?.atMs) || point.atMs <= cycleStartMs || point.atMs > record.resetTimeMs ||
        !Number.isFinite(point.fraction) || point.fraction < 0 || point.fraction >= 1 ||
        !Number.isFinite(point.observedTokens) || point.observedTokens <= 0 ||
        !Number.isFinite(point.observedCost) || point.observedCost < 0 ||
        !Number.isInteger(point.observedRequests) || point.observedRequests < 1 ||
        (prev && (point.atMs < prev.atMs || point.observedRequests < prev.observedRequests ||
          point.observedTokens < prev.observedTokens || hasUnmeasuredDrop(prev, point)))) return null;
    prev = point;
  }
  const fraction = 1 - prev.fraction, requests = prev.observedRequests;
  if (fraction < MIN_ESTIMATE_DELTA || requests < MIN_ESTIMATE_REQUESTS) return null;
  const unpricedRequests = prev.unpricedRequests ?? 0;
  const priced = hasPricingCoverage(prev.observedTokens, requests, readUnpricedTokens(prev), unpricedRequests);
  return cycleSummary(record, prev, {
    email, poolKey, bucketId, window, cycleStartMs, flags: ['legacyBackfill'],
    estimateUsd: priced ? prev.observedCost / fraction : null, estimateTokens: prev.observedTokens / fraction,
    usdEvidence: { fraction, requests, unpricedRequests }, tokensEvidence: { fraction, requests }
  });
}

function sameQuotaRecordMaterial(prev, next) {
  if (!prev || !next) return false;
  if (
    prev.id !== next.id ||
    prev.resetTimeMs !== next.resetTimeMs ||
    Boolean(prev.active) !== Boolean(next.active) ||
    (prev.includeCli !== false) !== (next.includeCli !== false) ||
    Boolean(prev.includeT3Acp) !== Boolean(next.includeT3Acp) ||
    Boolean(prev.includeOrcaAcp) !== Boolean(next.includeOrcaAcp) ||
    Boolean(prev.includeExternalAcp) !== Boolean(next.includeExternalAcp) ||
    (prev.externalAcpQuotaKey || '') !== (next.externalAcpQuotaKey || '') ||
    (prev.clampedLastFullAt || 0) !== (next.clampedLastFullAt || 0) ||
    Boolean(prev.hasRemoteGap) !== Boolean(next.hasRemoteGap) ||
    Boolean(prev.remoteGapLocked) !== Boolean(next.remoteGapLocked) ||
    Boolean(prev.untrackedRemoteGap) !== Boolean(next.untrackedRemoteGap)
  ) return false;
  const prevLastFrac = prev.curve?.length ? prev.curve[prev.curve.length - 1]?.fraction : null;
  const nextLastFrac = next.curve?.length ? next.curve[next.curve.length - 1]?.fraction : null;
  if (prevLastFrac !== nextLastFrac) return false;
  if (JSON.stringify(prev.checkpoints || []) !== JSON.stringify(next.checkpoints || [])) return false;
  const pending = row => JSON.stringify({ ...(row.pendingCheckpoint ?? row.checkpoints?.at(-1)), atMs: 0 });
  if (pending(prev) !== pending(next)) return false;
  if (JSON.stringify(prev.evictedGaps || []) !== JSON.stringify(next.evictedGaps || [])) return false;
  return sameSummary(prev.cycleSummary, next.cycleSummary);
}

export function createQuotaTracker(directory) {
  const archive = createQuotaCycleHistoryStore(directory);
  const finalized = new WeakSet();
  let liveRevision = 0;
  let timelineDirty = false;
  let backfilled = false;
  const path = join(directory, 'quota-samples.json');
  const timelinePath = join(directory, 'account-timeline.json');
  const snapshotsPath = join(directory, 'quota-snapshots.json');
  let history = [];
  let timeline = [];
  let offlineSnapshots = {};
  let lastSavedHistoryJson = '';
  let lastHistoryWriteAt = 0;
  let historyDirty = false;
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'));
    if (Array.isArray(parsed)) {
      history = parsed.filter(s => s && typeof s.id === 'string' && Number.isFinite(s.resetTimeMs));
      if (history.length === parsed.length) lastSavedHistoryJson = JSON.stringify(history);
      for (const record of history) {
        if (record.cycleSummary) {
          const [email, bucketId] = record.id.split('::');
          const summary = record.cycleSummary;
          if (!validCycle(summary) || summary.accountKey !== hashAccountKey(email) || summary.bucketId !== bucketId ||
              summary.resetTimeMs !== record.resetTimeMs || record.fullMarker) delete record.cycleSummary;
          continue;
        }
        const summary = legacySummary(record);
        if (summary) {
          record.cycleSummary = summary;
          backfilled = historyDirty = true;
        }
      }
    }
  } catch {}
  try {
    const parsed = JSON.parse(readFileSync(snapshotsPath, 'utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const clean = {};
      for (const [rawEmail, snap] of Object.entries(parsed)) {
        const email = normalizeEmail(snap?.email || rawEmail);
        const observedAt = Number(snap?.observedAt);
        const cleanGroups = sanitizeSnapshotGroups(snap?.groups);
        if (!email || !Number.isFinite(observedAt) || observedAt <= 0 || !cleanGroups.length) continue;
        clean[email] = {
          email,
          observedAt: Math.floor(observedAt),
          groups: cleanGroups,
          buckets: cleanGroups.flatMap(g => g.buckets.map(b => ({
            groupName: g.displayName,
            groupKey: quotaBucketPoolKey(g.displayName, b.bucketId),
            ...b
          })))
        };
      }
      offlineSnapshots = clean;
    }
  } catch {}
  try {
    const parsed = JSON.parse(readFileSync(timelinePath, 'utf8'));
    if (Array.isArray(parsed)) {
      const sorted = parsed
        .map(entry => ({ email: normalizeEmail(entry?.email), sinceMs: Number(entry?.sinceMs) }))
        .filter(entry => entry.email && Number.isFinite(entry.sinceMs) && entry.sinceMs >= 0)
        .sort((a, b) => a.sinceMs - b.sinceMs);
      for (const entry of sorted) {
        if (!timeline.length || timeline[timeline.length - 1].email !== entry.email) timeline.push(entry);
      }
      timeline = timeline.slice(-MAX_TIMELINE_ENTRIES);
    }
  } catch {}

  const saveTimeline = () => {
    atomicWriteJson(timelinePath, timeline);
    timelineDirty = false;
  };

  const persistHistory = (nowTs = Date.now()) => {
    const serialized = JSON.stringify(history);
    if (serialized === lastSavedHistoryJson) {
      historyDirty = false;
      return false;
    }
    atomicWriteJson(path, history);
    lastSavedHistoryJson = serialized;
    lastHistoryWriteAt = nowTs;
    historyDirty = false;
    return true;
  };

  const saveSnapshots = () => {
    const entries = Object.values(offlineSnapshots)
      .sort((a, b) => (b.observedAt || 0) - (a.observedAt || 0))
      .slice(0, MAX_OFFLINE_SNAPSHOTS);
    const pruned = {};
    for (const entry of entries) pruned[entry.email] = entry;
    offlineSnapshots = pruned;
    atomicWriteJson(snapshotsPath, pruned);
  };

  function recordSnapshot(accountKey, groups, now = Date.now()) {
    const email = normalizeEmail(accountKey);
    if (!email) return null;
    const cleanGroups = sanitizeSnapshotGroups(groups);
    if (!cleanGroups.length) return null;
    const ts = Number.isFinite(now) && now > 0 ? Math.floor(now) : Date.now();
    const prev = offlineSnapshots[email];
    const nextBuckets = cleanGroups.flatMap(g => g.buckets.map(b => ({
      groupName: g.displayName,
      groupKey: quotaBucketPoolKey(g.displayName, b.bucketId),
      ...b
    })));
    const next = {
      email,
      observedAt: ts,
      groups: cleanGroups,
      buckets: nextBuckets
    };
    const sameGroups = prev && JSON.stringify(prev.groups) === JSON.stringify(next.groups);
    offlineSnapshots[email] = next;
    if (!sameGroups) {
      saveSnapshots();
    }
    return next;
  }

  function snapshotWithStatus(snap, now = Date.now()) {
    const ts = Number.isFinite(now) ? now : Date.now();
    const decorateBucket = b => {
      const snapshotAfterReset = b.resetTimeMs != null && snap.observedAt >= b.resetTimeMs;
      const likelyReset = Boolean(
        !snapshotAfterReset &&
        b.resetTimeMs != null &&
        ts >= b.resetTimeMs &&
        b.remainingFraction != null &&
        b.remainingFraction < 1
      );
      return { ...b, likelyReset };
    };
    const groups = (snap.groups || []).map(g => ({
      ...g,
      buckets: (g.buckets || []).map(decorateBucket)
    }));
    const buckets = (snap.buckets || []).map(decorateBucket);
    return {
      email: snap.email,
      observedAt: snap.observedAt,
      groups,
      buckets
    };
  }

  function extractCurvePoints(entry) {
    const fromCurve = sanitizeCurvePoints(entry?.curve);
    if (fromCurve.length) return fromCurve;
    if (Array.isArray(entry?.checkpoints) && entry.checkpoints.length) {
      return sanitizeCurvePoints(entry.checkpoints.map(cp => ({ atMs: cp?.atMs, fraction: cp?.fraction })));
    }
    return [];
  }

  function burnHistoryForEntries(entries) {
    const latestByBucket = new Map();
    for (const entry of entries) {
      if (!entry || typeof entry.id !== 'string' || !Number.isFinite(entry.resetTimeMs)) continue;
      const bucketId = entry.id.includes('::') ? entry.id.slice(entry.id.indexOf('::') + 2) : entry.id;
      if (!bucketId) continue;
      const points = extractCurvePoints(entry);
      const curLastAt = Number.isFinite(entry.lastAt) ? entry.lastAt : (points.at(-1)?.atMs || 0);
      const prev = latestByBucket.get(bucketId);
      const prevLastAt = Number.isFinite(prev?.lastAt) ? prev.lastAt : 0;
      if (!prev || curLastAt > prevLastAt || (curLastAt === prevLastAt && entry.resetTimeMs > prev.resetTimeMs)) {
        latestByBucket.set(bucketId, {
          bucketId,
          window: /weekly/i.test(bucketId) ? 'weekly' : '5h',
          resetTimeMs: entry.resetTimeMs,
          lastAt: curLastAt || null,
          points
        });
      }
    }
    return Object.fromEntries(latestByBucket.entries());
  }

  function collapseTimeline(entries) {
    const out = [];
    for (const entry of entries) {
      if (!entry?.email || !Number.isFinite(entry.sinceMs) || entry.sinceMs < 0) continue;
      if (!out.length || out[out.length - 1].email !== entry.email) {
        out.push({ email: entry.email, sinceMs: entry.sinceMs });
      }
    }
    return out.slice(-MAX_TIMELINE_ENTRIES);
  }

  function backfillHistoricalTimeline() {
    if (timeline.length > 0 && timeline[0].sinceMs === 0) return;
    const obs = [];
    let savedAccountCount = 0;
    for (const entry of history) {
      if (!entry || typeof entry.id !== 'string' || !entry.id.includes('::')) continue;
      const email = normalizeEmail(entry.id.slice(0, entry.id.indexOf('::')));
      const atMs = Number(entry.lastAt);
      if (email && Number.isFinite(atMs) && atMs > 0) obs.push({ email, atMs });
    }
    try {
      const parsed = readAccountFile(join(directory, 'accounts.json'));
      if (parsed) {
        const real = parsed.accounts.filter(a => a.source !== 'preview' && !a.id.startsWith('preview-'));
        savedAccountCount = real.length;
        for (const acct of real) {
          const email = normalizeEmail(acct.email);
          for (const ts of [acct.lastUsedAtMs, acct.syncedAtMs]) {
            if (Number.isFinite(ts) && ts > 0) obs.push({ email, atMs: ts });
          }
        }
      }
    } catch {}
    if (!obs.length) return;
    const distinctEmails = new Set(obs.map(o => o.email));
    for (const entry of timeline) distinctEmails.add(entry.email);
    if (distinctEmails.size <= 1 && savedAccountCount <= 1) return;
    const cutoff = timeline.length ? timeline[0].sinceMs : Infinity;
    const earlier = obs.filter(o => o.atMs < cutoff).sort((a, b) => a.atMs - b.atMs);
    if (!earlier.length) return;
    const merged = collapseTimeline([
      ...earlier.map(o => ({ email: o.email, sinceMs: o.atMs })),
      ...timeline
    ]);
    if (merged.length && (merged.length !== timeline.length || merged[0].sinceMs !== timeline[0]?.sinceMs || merged[0].email !== timeline[0]?.email)) {
      timeline = merged;
      timelineDirty = true;
    }
  }
  backfillHistoricalTimeline();

  // First-account history may start at zero and switch receipts may predate confirmation.
  let lastConfirmedAtMs = timeline.at(-1)?.sinceMs ?? 0;
  function isStaleObservation(email, atMs) {
    return atMs < lastConfirmedAtMs || (atMs === lastConfirmedAtMs && timeline.at(-1)?.email !== normalizeEmail(email));
  }

  function recordAccount(email, now = Date.now(), { knownAccountCount = 0, switchSinceMs } = {}) {
    const normalized = normalizeEmail(email);
    if (!normalized) return timeline.slice();
    const confirmedAt = Number.isFinite(now) ? now : Date.now();
    const receipt = Number.isFinite(switchSinceMs) && switchSinceMs > 0;
    if (!receipt && isStaleObservation(normalized, confirmedAt)) return timeline.slice();
    lastConfirmedAtMs = Math.max(lastConfirmedAtMs, confirmedAt);
    const ts = receipt ? Math.min(switchSinceMs, confirmedAt) : confirmedAt;
    if (!timeline.length) {
      // Snapshots captured while another account was active prove this is not a single-account
      // history, so the first recorded account must not claim ownership of all older requests.
      const knownDistinct = new Set(Object.keys(offlineSnapshots));
      knownDistinct.add(normalized);
      timeline.push({ email: normalized, sinceMs: (knownAccountCount > 1 || knownDistinct.size > 1) ? ts : 0 });
      saveTimeline();
      return timeline.slice();
    }
    const last = timeline[timeline.length - 1];
    if (last.email === normalized) return timeline.slice();
    const sinceMs = ts > last.sinceMs ? ts : last.sinceMs + 1;
    timeline.push({ email: normalized, sinceMs });
    if (timeline.length > MAX_TIMELINE_ENTRIES) timeline = timeline.slice(-MAX_TIMELINE_ENTRIES);
    saveTimeline();
    return timeline.slice();
  }

  function emailAt(timestampMs) {
    if (!Number.isFinite(timestampMs) || !timeline.length) return '';
    for (let i = timeline.length - 1; i >= 0; i--) {
      if (timestampMs >= timeline[i].sinceMs) return timeline[i].email;
    }
    return '';
  }

  function accounts() {
    const seen = new Set();
    const out = [];
    for (let i = timeline.length - 1; i >= 0; i--) {
      const email = timeline[i].email;
      if (email && !seen.has(email)) {
        seen.add(email);
        out.push(email);
      }
    }
    return out;
  }

  function classifyCycles(now, retained = null) {
    const markers = new Map(history.filter(row => row.fullMarker).map(row => [row.id, row.lastFullAt]));
    const latest = new Map();
    const current = [];
    const candidates = [];
    const ordered = history.filter(row => row.cycleSummary && !row.fullMarker)
      .sort((left, right) => right.cycleSummary.capturedAtMs - left.cycleSummary.capturedAtMs || right.resetTimeMs - left.resetTimeMs);
    for (const row of ordered) {
      const summary = row.cycleSummary;
      const key = `${summary.window}:${row.id}`;
      const newer = latest.get(key);
      const reset = markers.get(row.id) > summary.capturedAtMs;
      if (newer && sameCycle(newer, summary)) continue;
      latest.set(key, summary);
      if (newer || reset || row.resetTimeMs <= now || (retained && !retained.has(row))) {
        if (!finalized.has(row)) candidates.push(row);
      } else {
        current.push(summary);
      }
    }
    return { candidates, current };
  }

  function stageCycles(candidates, now) {
    if (!candidates.length) return;
    archive.upsertMany(candidates.map(row => row.cycleSummary), now);
    for (const row of candidates) finalized.add(row);
  }

  function finalizeCycles(now) {
    const retained = new Set(history.filter(row => row.resetTimeMs > now - SEVEN_DAYS_MS).slice(-96));
    stageCycles(classifyCycles(now, retained).candidates, now);
    try {
      if (archive.isDirty()) archive.persist();
    } catch {
      return false;
    }
    if (retained.size === history.length) return false;
    history = [...retained];
    historyDirty = true;
    return true;
  }

  const loadedAt = Date.now();
  stageCycles(classifyCycles(loadedAt).candidates, loadedAt);

  const cycleRevision = () => `${archive.revision()}:${liveRevision}`;

  return {
    cycleRevision,
    cycleHistory({ accountEmail, window = 'weekly', now = Date.now() } = {}) {
      const accountKey = hashAccountKey(normalizeEmail(accountEmail));
      if (!accountKey) throw Error('额度周期查询需要账号');
      if (window !== 'weekly' && window !== '5h') throw Error('额度周期窗口无效');
      const cycles = archive.query({ accountKey, window, now });
      const current = classifyCycles(now).current.filter(row => row.accountKey === accountKey && row.window === window &&
        !cycles.some(saved => sameCycle(saved, row)));
      const pools = new Map();
      for (const { poolKey, bucketId } of [...cycles, ...current]) pools.set(`${poolKey}:${bucketId}`, { poolKey, bucketId });
      return { revision: cycleRevision(), pools: [...pools.values()], cycles, current: structuredClone(current), retentionDays: window === '5h' ? 90 : 1095 };
    },
    recordAccount,
    isStaleObservation,
    emailAt,
    accounts,
    timeline() {
      return timeline.map(entry => ({ ...entry }));
    },
    observe(groups, requests, rates, now = Date.now(), accountKey = '', options = {}) {
      if (!Array.isArray(groups) || groups.length > 10) throw Error('额度数据无效');
      const capturedAtMs = Number.isFinite(options?.capturedAtMs) && options.capturedAtMs > 0
        ? Math.min(now, Math.floor(options.capturedAtMs))
        : now;
      const reprice = options?.reprice === true;
      const scope = normalizeEmail(accountKey);
      if (scope && !reprice) recordAccount(scope, now, { knownAccountCount: Number(options?.knownAccountCount) || 0 });
      const distinctEmails = new Set(timeline.map(entry => entry.email));
      const hasExplicitEmails = Array.isArray(requests) && requests.some(req => Boolean(normalizeEmail(req?.accountEmail)));
      const resolveAccountEmail = typeof options?.resolveAccountEmail === 'function' ? options.resolveAccountEmail : null;
      const sharedQuotaPool = Boolean(options?.sharedQuotaPool);
      const isolateByAccount = !sharedQuotaPool && Boolean(scope && (resolveAccountEmail || distinctEmails.size > 1 || hasExplicitEmails || (timeline.length > 0 && timeline[0].sinceMs > 0)));
      const pricingMode = options?.pricingMode === 'standard' ? 'standard' : 'promo';
      const includeCli = options?.includeCli !== false;
      const includeT3Acp = options?.includeT3Acp === true;
      const includeOrcaAcp = options?.includeOrcaAcp === true;
      const includeExternalAcp = options?.includeExternalAcp === true;
      let externalAcpQuotaKey = '';
      if (typeof options?.externalAcpQuotaKey === 'string') {
        externalAcpQuotaKey = options.externalAcpQuotaKey;
      } else if ((includeExternalAcp || includeT3Acp || includeOrcaAcp) && Array.isArray(requests)) {
        const extPairs = new Set();
        for (const r of requests) {
          if (r && (r.source === 't3' || r.source === 'orca' || r.source === 'kettu' || r.source === 'acp')) {
            const em = normalizeEmail(r.accountEmail);
            if (em) extPairs.add(`${r.source}:${em}`);
          }
        }
        externalAcpQuotaKey = [...extPairs].sort().join(',');
      }
      if (scope && !reprice) recordSnapshot(scope, groups, now);
      const hasArgonPool = groups.some(g =>
        Array.isArray(g?.buckets) && g.buckets.some(b => b && b.disabled !== true && quotaBucketPoolKey(g?.displayName || '', b?.bucketId || '') === 'argon')
      );
      const result = [];
      let historyMaterialChanged = backfilled;
      let fullMarkerAdvanced = false;
      for (const group of groups) {
        for (const bucket of group.buckets || []) {
          const fraction = bucket.remainingFraction;
          if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1 || typeof bucket.bucketId !== 'string') continue;
          const id = bucket.bucketId, historyId = scope ? `${scope}::${id}` : id, resetTimeMs = bucket.resetTimeMs;
          const poolKey = quotaBucketPoolKey(group?.displayName || '', id);
          const isWeekly = bucket.window === 'weekly' || /weekly/i.test(id);
          const window = isWeekly ? 'weekly' : '5h';
          const windowMs = isWeekly ? SEVEN_DAYS_MS : FIVE_HOURS_MS;
          let cycleStartMs = Number.isFinite(resetTimeMs) ? resetTimeMs - windowMs : capturedAtMs - windowMs;
          let clampedLastFullAt = 0;

          if (fraction >= 1 && !reprice) {
            const markerIdx = history.findIndex(s => s && s.id === historyId && s.fullMarker === true);
            const prevMarker = markerIdx >= 0 ? history[markerIdx] : null;
            if (!Number.isFinite(prevMarker?.lastFullAt) || capturedAtMs > prevMarker.lastFullAt) {
              const markerResetMs = Math.max(
                Number.isFinite(resetTimeMs) ? resetTimeMs : 0,
                Number.isFinite(prevMarker?.resetTimeMs) ? prevMarker.resetTimeMs : 0,
                capturedAtMs + windowMs
              );
              const markerRecord = { id: historyId, fullMarker: true, active: false, lastFullAt: capturedAtMs, resetTimeMs: markerResetMs };
              if (markerIdx >= 0) history.splice(markerIdx, 1);
              history.push(markerRecord);
              historyDirty = true;
              if (!prevMarker) historyMaterialChanged = true;
              else fullMarkerAdvanced = true;
            }
          }

          if (Number.isFinite(resetTimeMs) && fraction < 1) {
            // A small overlap with the nominal start can be old-cycle data, and nearby
            // reset times can be readings of the same cycle. Neither is evidence of an early reset.
            const previous = history
              .filter(s => s.id === historyId && s.active &&
                s.resetTimeMs > cycleStartMs + CYCLE_START_OVERLAP_MS &&
                s.resetTimeMs < resetTimeMs - RESET_TIME_JITTER_MS &&
                Number.isFinite(s.lastAt) && s.lastAt > cycleStartMs &&
                s.lastAt < s.resetTimeMs && s.lastAt <= capturedAtMs)
              .sort((a, b) => b.resetTimeMs - a.resetTimeMs)[0];
            if (previous) cycleStartMs = previous.lastAt;
          }
          if (fraction < 1) {
            const fullMarker = history.find(s => s && s.id === historyId && s.fullMarker === true && Number.isFinite(s.lastFullAt));
            if (fullMarker && fullMarker.lastFullAt > cycleStartMs && fullMarker.lastFullAt < capturedAtMs) {
              cycleStartMs = fullMarker.lastFullAt;
              clampedLastFullAt = fullMarker.lastFullAt;
            }
          }

          const delta = 1 - fraction;
          let estimateUsd = null, estimateTokens = null, observedCost = 0, observedTokens = 0, count = 0;
          let unpricedRequests = 0, unpricedTokens = 0;
          let earliestRequestMs = cycleStartMs;
          const cycleEntries = [];
          if (delta > 0 && poolKey) {
            for (const request of requests) {
              if (requestQuotaPoolKey(request.model, hasArgonPool) !== poolKey) continue;
              const billedAt = Number.isFinite(request.timestampMs)
                ? request.timestampMs + (Number.isFinite(request.durationMs) && request.durationMs > 0 ? request.durationMs : 0)
                : null;
              if (billedAt == null || billedAt <= cycleStartMs || billedAt > capturedAtMs) continue;
              if (!sharedQuotaPool && scope && request.isSshPeer && !normalizeEmail(request.accountEmail)) continue;
              if (!normalizeEmail(request.accountEmail) && (request.unattributedExternal || request.source === 't3' || request.source === 'orca' || request.source === 'kettu' || request.source === 'acp')) continue;
              if (isolateByAccount) {
                // Attribution must use the request start, matching native-host/usage-sync so a
                // request that started under the previous account is never credited to the new one.
                const reqEmail = normalizeEmail(request.accountEmail)
                  || (resolveAccountEmail ? normalizeEmail(resolveAccountEmail(request)) : emailAt(request.timestampMs));
                if (reqEmail !== scope) continue;
              }
              const { inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens } = request;
              const tokens = [inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens]
                .reduce((sum, value) => sum + (Number.isFinite(value) && value > 0 ? value : 0), 0);
              const free = tokens === 0 || request.safetyMonitor === true || request.costUsd === 0;
              const cost = free ? 0 : estimateCost(request, rates, { pricingMode, includeCacheWrite: true });
              if (!free) earliestRequestMs = Math.min(earliestRequestMs, request.timestampMs);
              cycleEntries.push({ billedAt, cost, tokens });
              observedCost += cost ?? 0;
              observedTokens += tokens;
              count++;
              if (cost == null) {
                unpricedRequests++;
                unpricedTokens += tokens;
              }
            }
          }
          const measureUntil = limitMs => {
            let cpCost = 0, cpTokens = 0, cpCount = 0, cpUnpriced = 0, cpUnpricedTokens = 0;
            for (const entry of cycleEntries) {
              if (entry.billedAt <= limitMs) {
                cpCost += entry.cost ?? 0;
                cpTokens += entry.tokens;
                cpCount++;
                if (entry.cost == null) {
                  cpUnpriced++;
                  cpUnpricedTokens += entry.tokens;
                }
              }
            }
            return { observedCost: cpCost, observedTokens: cpTokens, observedRequests: cpCount, unpricedRequests: cpUnpriced, unpricedTokens: cpUnpricedTokens };
          };

          const currentPriceBasis = poolPriceBasis(rates, poolKey, hasArgonPool, pricingMode, earliestRequestMs);
          const currentCp = {
            atMs: capturedAtMs,
            fraction,
            observedCost,
            observedTokens,
            observedRequests: count,
            unpricedRequests,
            unpricedTokens,
            pricingMode,
            priceBasis: currentPriceBasis,
            ...(sharedQuotaPool ? { sharedQuotaPool: true } : {})
          };

          let checkpoints = [];
          let pendingCheckpoint = null;
          let untrackedRemoteGap = false;
          let evictedGaps = [];
          let currentIdx = -1;
          let newerSample = false;
          let curvePoints = [];
          const incompleteCheckpoints = new Set();
          if (Number.isFinite(resetTimeMs) && fraction < 1) {
            currentIdx = history.findIndex(s => s && !s.fullMarker && s.id === historyId && s.resetTimeMs === resetTimeMs &&
              (!s.cycleSummary || (s.cycleSummary.window === window && !(clampedLastFullAt > s.lastAt))));
            const previous = currentIdx >= 0 ? history[currentIdx] : null;
            newerSample = previous?.lastAt > capturedAtMs;
            curvePoints = appendCurvePoint(previous ? extractCurvePoints(previous) : [], capturedAtMs, fraction);
            // A change in usage sources, external ACP account attribution, or a newer 100% reset invalidates sampled counts and gap flags.
            const existing = (previous?.includeCli !== false) === includeCli &&
              Boolean(previous?.includeT3Acp) === includeT3Acp &&
              Boolean(previous?.includeOrcaAcp) === includeOrcaAcp &&
              Boolean(previous?.includeExternalAcp) === includeExternalAcp &&
              (previous?.externalAcpQuotaKey || '') === externalAcpQuotaKey &&
              (previous?.clampedLastFullAt || 0) === clampedLastFullAt
              ? previous
              : null;
            // Another window can have already recorded a newer reading of this cycle.
            const storedCheckpoints = Array.isArray(existing?.checkpoints)
              ? existing.checkpoints.filter(cp => !(cp?.atMs > capturedAtMs))
              : [];
            const recoverCheckpoint = cp => {
              if (!cp || !Number.isFinite(cp.atMs) || !Number.isFinite(cp.fraction) ||
                  !Number.isFinite(cp.observedCost) || !Number.isFinite(cp.observedTokens) ||
                  !Number.isFinite(cp.observedRequests) || (cp.sharedQuotaPool && !sharedQuotaPool)) return null;
              const recomputed = measureUntil(cp.atMs);
              if (recomputed.observedTokens >= cp.observedTokens && recomputed.observedRequests >= cp.observedRequests) {
                return { ...cp, ...recomputed, pricingMode, priceBasis: currentPriceBasis, ...(sharedQuotaPool ? { sharedQuotaPool: true } : {}) };
              }
              incompleteCheckpoints.add(cp);
              return cp;
            };
            checkpoints = storedCheckpoints.map(recoverCheckpoint).filter(Boolean);
            const storedGaps = Array.isArray(existing?.evictedGaps) ? existing.evictedGaps : [];
            const timedGaps = storedGaps.filter(gap => Number.isFinite(gap?.afterMs) &&
              Number.isFinite(gap.throughMs) && gap.afterMs < gap.throughMs);
            // Old locks may have lost their timestamps. Preserve those locks until the cycle resets.
            untrackedRemoteGap = Boolean(existing?.untrackedRemoteGap ||
              timedGaps.length < storedGaps.length || (existing?.remoteGapLocked && !storedGaps.length) ||
              (existing?.hasRemoteGap && (!checkpoints.length || checkpoints.length < storedCheckpoints.length)));
            evictedGaps = timedGaps.filter(gap => gap.throughMs <= capturedAtMs && !cycleEntries.some(entry =>
              entry.tokens > 0 && entry.billedAt > gap.afterMs && entry.billedAt <= gap.throughMs));
            const lastCp = checkpoints[checkpoints.length - 1];
            // Keep the most recent skipped reading outside the history buffer. It can
            // become a boundary if the next reading reveals an actual remote drop.
            const storedPending = existing?.pendingCheckpoint;
            const pending = lastCp && storedPending?.atMs > lastCp.atMs && storedPending.atMs < capturedAtMs
              ? recoverCheckpoint(storedPending)
              : null;
            const pendingGap = pending && fraction < lastCp.fraction && hasUnmeasuredDrop(pending, currentCp);
            if (!lastCp) {
              checkpoints.push(currentCp);
            } else if (pendingGap || hasUnmeasuredDrop(lastCp, currentCp)) {
              // Keep both boundaries so late requests can be attributed to this drop.
              // Preserve the smaller threshold if only the prefix is backfilled.
              if (pendingGap) checkpoints.push(pending);
              checkpoints.push(observedTokens === 0 ? { ...currentCp, zeroRequestDrop: true } : currentCp);
            } else if (
              count > 0 && count >= lastCp.observedRequests && observedTokens >= lastCp.observedTokens &&
              (lastCp.fraction - fraction >= 0.005 ||
                (fraction < lastCp.fraction && count > lastCp.observedRequests))
            ) {
              checkpoints.push(currentCp);
            } else if (count > 0 && count >= lastCp.observedRequests && observedTokens >= lastCp.observedTokens) {
              // Repeated identical readings retain the original timestamp for the gap threshold.
              pendingCheckpoint = pending && pending.fraction === fraction &&
                pending.observedRequests === count && pending.observedTokens === observedTokens
                ? pending
                : currentCp;
            }
          }

          const evictedCount = Math.max(0, checkpoints.length - MAX_CHECKPOINTS);
          const activeCheckpoints = checkpoints.slice(evictedCount);
          let effectiveObservedRequests = count;
          let effectiveObservedCost = observedCost;
          let effectiveUnpricedRequests = unpricedRequests;
          let effectiveDelta = delta;
          let usdEvidence = null, tokensEvidence = null;
          let hasRemoteGap = untrackedRemoteGap || evictedGaps.length > 0;
          if (delta > 0) {
            // Keep the time bounds of unresolved drops when their checkpoints roll out.
            const points = checkpoints.slice();
            const lastPoint = points[points.length - 1];
            if (!lastPoint || lastPoint.atMs < capturedAtMs || lastPoint.fraction !== fraction || lastPoint.observedRequests !== count || lastPoint.observedTokens !== observedTokens) {
              points.push(currentCp);
            }
            if (points[0].fraction < 0.995 && points[0].observedTokens === 0) {
              hasRemoteGap = true;
              if (evictedCount > 0) evictedGaps.push({ afterMs: cycleStartMs, throughMs: points[0].atMs });
            }
            let historyRegressed = false;
            for (let i = 1; i < points.length; i++) {
              const prev = points[i - 1], cur = points[i];
              if (i > evictedCount && (cur.observedRequests < prev.observedRequests || cur.observedTokens < prev.observedTokens)) {
                historyRegressed = true;
              }
              if (hasUnmeasuredDrop(prev, cur)) {
                hasRemoteGap = true;
                if (i <= evictedCount) evictedGaps.push({ afterMs: prev.atMs, throughMs: cur.atMs });
              }
            }
            points.splice(0, evictedCount);

            let segDelta = 0, segCost = 0, segTokens = 0, segReqs = 0;
            let segUnpriced = 0, segUnpricedTokens = 0, segCoverageTokens = 0;
            let segCostUsable = true;
            // Even when old prices cannot be recomputed, the checkpoint still measures usage.
            const hasMatchingPriceBasis = cp => cp.observedRequests === 0 || cp.priceBasis === currentPriceBasis;
            // Preserve the measured prefix when a later scan loses local history (without a known remote gap).
            if (historyRegressed && !hasRemoteGap && points[0].observedRequests > 0) {
              segDelta = 1 - points[0].fraction;
              const matchingPriceBasis = hasMatchingPriceBasis(points[0]);
              segCost = matchingPriceBasis ? points[0].observedCost : 0;
              segTokens = points[0].observedTokens;
              segReqs = points[0].observedRequests;
              segUnpriced = points[0].unpricedRequests ?? 0;
              const prefixUnpricedTokens = readUnpricedTokens(points[0]);
              segUnpricedTokens = prefixUnpricedTokens ?? 0;
              segCoverageTokens = prefixUnpricedTokens == null ? 0 : segTokens;
              segCostUsable = matchingPriceBasis &&
                (prefixUnpricedTokens != null || hasPricingCoverage(segTokens, segReqs, null, segUnpriced));
            }
            let runStart = points[0];
            for (let i = 1; i <= points.length; i++) {
              const runEnd = points[i - 1], next = points[i];
              // Split on history regression and drops without local token usage.
              if (next && next.observedRequests >= runEnd.observedRequests && next.observedTokens >= runEnd.observedTokens &&
                (next.observedTokens > runEnd.observedTokens || next.fraction >= runEnd.fraction)) continue;

              // Net the whole run so intermediate bounces cancel and local spend stays included.
              const dFrac = runStart.fraction - runEnd.fraction;
              const dTok = runEnd.observedTokens - runStart.observedTokens;
              const dReqs = runEnd.observedRequests - runStart.observedRequests;
              if (dFrac > 0 && dReqs > 0 && dTok > 0) {
                segDelta += dFrac;
                segTokens += dTok;
                segReqs += dReqs;
                const matchingPriceBasis = hasMatchingPriceBasis(runStart) && hasMatchingPriceBasis(runEnd);
                const dCost = matchingPriceBasis ? runEnd.observedCost - runStart.observedCost : 0;
                segCost += dCost;
                const dUnpriced = (runEnd.unpricedRequests ?? 0) - (runStart.unpricedRequests ?? 0);
                const startUnpricedTokens = readUnpricedTokens(runStart), endUnpricedTokens = readUnpricedTokens(runEnd);
                const dUnpricedTokens = startUnpricedTokens == null || endUnpricedTokens == null
                  ? null : endUnpricedTokens - startUnpricedTokens;
                segUnpriced += dUnpriced;
                if (!matchingPriceBasis || dCost < 0 || dUnpriced < 0 || dUnpriced > dReqs) segCostUsable = false;
                if (dUnpricedTokens == null) {
                  if (!hasPricingCoverage(dTok, dReqs, null, dUnpriced)) segCostUsable = false;
                } else if (dUnpricedTokens >= 0 && dUnpricedTokens <= dTok) {
                  segUnpricedTokens += dUnpricedTokens;
                  segCoverageTokens += dTok;
                } else {
                  segCostUsable = false;
                }
              }
              runStart = next;
            }
            const hasValidSegment = segDelta >= MIN_ESTIMATE_DELTA && segReqs >= MIN_ESTIMATE_REQUESTS && segTokens > 0;
            // Observed local usage bounds any projection from a partial cycle.
            const coversObservedUsage = (segmentUsage, cycleUsage) =>
              segmentUsage * delta >= cycleUsage * segDelta * (1 - 1e-12);
            const canEstimateSegmentTokens = hasValidSegment && coversObservedUsage(segTokens, observedTokens);
            const canEstimateSegmentUsd = hasValidSegment && segCostUsable && segCost > 0 &&
              hasPricingCoverage(segCoverageTokens, segReqs, segUnpricedTokens, segUnpriced) && coversObservedUsage(segCost, observedCost);
            // A spent reading with too few local requests can hide usage from before tracking.
            const firstPoint = points[0];
            const mayHavePriorSpend = !clampedLastFullAt && firstPoint.observedRequests < MIN_ESTIMATE_REQUESTS &&
              1 - firstPoint.fraction >= MIN_ESTIMATE_DELTA && canEstimateSegmentTokens;
            // A later burst can hide missing earlier requests in the cumulative totals.
            const needsSegment = hasRemoteGap || historyRegressed || mayHavePriorSpend ||
              points.some(cp => incompleteCheckpoints.has(cp));
            if (!needsSegment && delta >= MIN_ESTIMATE_DELTA && count >= MIN_ESTIMATE_REQUESTS && observedTokens > 0) {
              // The rolling checkpoints detect gaps. The request history measures the whole cycle.
              estimateTokens = observedTokens / delta;
              tokensEvidence = { fraction: delta, requests: count };
              if (points.every(hasMatchingPriceBasis) && observedCost > 0 && hasPricingCoverage(observedTokens, count, unpricedTokens, unpricedRequests)) {
                estimateUsd = observedCost / delta;
                usdEvidence = { fraction: delta, requests: count, unpricedRequests };
              }
            }

            // A measured segment can still price usage when the full cycle lacks pricing coverage.
            if (needsSegment || (estimateUsd == null && canEstimateSegmentUsd)) {
              effectiveObservedRequests = segReqs;
              effectiveObservedCost = segCost;
              effectiveUnpricedRequests = segUnpriced;
              effectiveDelta = segDelta;
              if (estimateUsd == null && canEstimateSegmentUsd) {
                estimateUsd = segCost / segDelta;
                usdEvidence = { fraction: segDelta, requests: segReqs, unpricedRequests: segUnpriced, segment: true };
              }
              if (needsSegment && canEstimateSegmentTokens) {
                estimateTokens = segTokens / segDelta;
                tokensEvidence = { fraction: segDelta, requests: segReqs, segment: true };
              }
            }
          }

          if (Number.isFinite(resetTimeMs) && fraction < 1 && !reprice && !newerSample) {
            if (evictedGaps.length > MAX_CHECKPOINTS) {
              evictedGaps = evictedGaps.slice(-MAX_CHECKPOINTS);
              untrackedRemoteGap = true;
            }
            const record = {
              id: historyId,
              resetTimeMs,
              active: true,
              lastAt: capturedAtMs,
              checkpoints: activeCheckpoints,
              curve: curvePoints,
              ...(!includeCli ? { includeCli: false } : {}),
              ...(includeT3Acp ? { includeT3Acp: true } : {}),
              ...(includeOrcaAcp ? { includeOrcaAcp: true } : {}),
              ...(includeExternalAcp ? { includeExternalAcp: true } : {}),
              ...(externalAcpQuotaKey ? { externalAcpQuotaKey } : {}),
              ...(clampedLastFullAt ? { clampedLastFullAt } : {}),
              ...(pendingCheckpoint ? { pendingCheckpoint } : {}),
              ...(hasRemoteGap ? { hasRemoteGap: true } : {}),
              ...(untrackedRemoteGap || evictedGaps.length ? { remoteGapLocked: true } : {}),
              ...(untrackedRemoteGap ? { untrackedRemoteGap: true } : {}),
              ...(evictedGaps.length ? { evictedGaps } : {})
            };
            const prevRecord = currentIdx >= 0 ? history[currentIdx] : null;
            if (scope && poolKey && id) {
              record.cycleSummary = cycleSummary(record, currentCp, {
                email: scope, poolKey, bucketId: id, window, cycleStartMs, estimateUsd, estimateTokens,
                usdEvidence, tokensEvidence, tierKey: options?.tierKey ?? bucket.tierKey
              });
              if (!sameSummary(prevRecord?.cycleSummary, record.cycleSummary)) liveRevision++;
              else if (finalized.has(prevRecord)) finalized.add(record);
            }
            if (!sameQuotaRecordMaterial(prevRecord, record)) historyMaterialChanged = true;
            historyDirty = true;
            if (currentIdx >= 0) history[currentIdx] = record;
            else history.push(record);
          }

          const confidence = estimateUsd == null ? 'unknown' : (effectiveDelta >= 0.05 && effectiveObservedRequests >= 8 ? 'medium' : 'low');
          result.push({
            bucketId: id,
            ...(reprice ? {
              poolKey, window, pricingMode, priceBasisId: hashShort(currentPriceBasis),
              quality: {
                usd: cycleQuality(estimateUsd, usdEvidence, hasRemoteGap),
                tokens: cycleQuality(estimateTokens, tokensEvidence, hasRemoteGap)
              },
              evidence: { usd: usdEvidence, tokens: tokensEvidence },
              observedUsd: observedCost, observedTokens, cycleRequests: count
            } : {}),
            cycleStartMs,
            resetTimeMs: Number.isFinite(resetTimeMs) ? resetTimeMs : null,
            estimateUsd,
            estimateTokens,
            remainingTokens: estimateTokens == null ? null : estimateTokens * fraction,
            remainingUsd: estimateUsd == null ? null : estimateUsd * fraction,
            confidence,
            observedRequests: effectiveObservedRequests,
            observedCostUsd: effectiveObservedCost,
            unpricedRequests: effectiveUnpricedRequests,
            ...(estimateUsd != null && effectiveUnpricedRequests > 0 ? { partialPricing: true } : {})
          });
        }
      }
      if (!reprice) {
        if (timelineDirty) saveTimeline();
        if (finalizeCycles(now)) historyMaterialChanged = true;
        const shouldFlushFullMarker = fullMarkerAdvanced &&
          (!lastHistoryWriteAt || now - lastHistoryWriteAt >= QUOTA_FULL_MARKER_FLUSH_MS);
        if (historyMaterialChanged || shouldFlushFullMarker || (!lastSavedHistoryJson && history.length > 0)) {
          persistHistory(now);
          backfilled = false;
        }
      }
      return { estimates: result };
    },
    flush(now = Date.now()) {
      stageCycles(classifyCycles(now).candidates, now);
      const wroteTimeline = timelineDirty;
      if (timelineDirty) saveTimeline();
      let wroteHistory = false, wroteArchive = false;
      try {
        if (historyDirty) wroteHistory = persistHistory(now);
        backfilled = false;
      } finally {
        wroteArchive = archive.persist();
      }
      return wroteHistory || wroteArchive || wroteTimeline;
    },
    samples(accountKey = '', now = Date.now()) {
      const scope = normalizeEmail(accountKey);
      const active = history.filter(s => s && s.active && Number.isFinite(s.resetTimeMs) && s.resetTimeMs > now - SEVEN_DAYS_MS);
      const hasScopedEntries = active.some(s => s.id.includes('::'));
      const scoped = scope ? active.filter(s => s.id.startsWith(`${scope}::`)) : [];
      const chosen = scoped.length ? scoped : (!scope || !hasScopedEntries ? active.filter(s => !s.id.includes('::')) : []);
      const latestByBucket = new Map();
      for (const entry of chosen) {
        const bucketId = entry.id.includes('::') ? entry.id.slice(entry.id.indexOf('::') + 2) : entry.id;
        if (!bucketId) continue;
        const prev = latestByBucket.get(bucketId);
        const curLastAt = Number.isFinite(entry.lastAt) ? entry.lastAt : 0;
        const prevLastAt = Number.isFinite(prev?.lastAt) ? prev.lastAt : 0;
        if (!prev || curLastAt > prevLastAt || (curLastAt === prevLastAt && entry.resetTimeMs > prev.resetTimeMs)) {
          latestByBucket.set(bucketId, {
            bucketId,
            resetTimeMs: entry.resetTimeMs,
            lastAt: Number.isFinite(entry.lastAt) ? entry.lastAt : null
          });
        }
      }
      return [...latestByBucket.values()];
    },
    recordSnapshot,
    snapshots(now = Date.now()) {
      const out = {};
      for (const [email, snap] of Object.entries(offlineSnapshots)) {
        out[email] = snapshotWithStatus(snap, now);
      }
      return out;
    },
    burnHistory(accountKey = '', now = Date.now()) {
      const scope = normalizeEmail(accountKey);
      const active = history.filter(s => s && s.active && Number.isFinite(s.resetTimeMs) && s.resetTimeMs > now - SEVEN_DAYS_MS);
      const hasScopedEntries = active.some(s => s.id.includes('::'));
      const scoped = scope ? active.filter(s => s.id.startsWith(`${scope}::`)) : [];
      const chosen = scoped.length ? scoped : (!scope || !hasScopedEntries ? active.filter(s => !s.id.includes('::')) : []);
      return burnHistoryForEntries(chosen);
    },
    allBurnHistory(now = Date.now()) {
      const active = history.filter(s => s && s.active && Number.isFinite(s.resetTimeMs) && s.resetTimeMs > now - SEVEN_DAYS_MS);
      const grouped = new Map();
      for (const entry of active) {
        const key = entry.id.includes('::') ? normalizeEmail(entry.id.slice(0, entry.id.indexOf('::'))) : '';
        if (!grouped.has(key)) grouped.set(key, []);
        grouped.get(key).push(entry);
      }
      const out = {};
      for (const [emailKey, entries] of grouped.entries()) {
        out[emailKey || '__default__'] = burnHistoryForEntries(entries);
      }
      return out;
    }
  };
}

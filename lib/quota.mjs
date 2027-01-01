import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { atomicWriteJson } from './atomic-fs.mjs';
import { readAccountFile } from './account-file.mjs';
import { estimateCost, resolveRate } from './pricing.mjs';
import { createQuotaCycleHistoryStore, cycleQuality, hashAccountKey, hashShort, RESET_TIME_JITTER_MS, sameCycle, sameSummary, validCycle } from './quota-cycle-history.mjs';
import { resolveBucketResetTimeMs } from './account-helpers.mjs';
export { weeklyPaceSummary } from './account-helpers.mjs';

const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_TIMELINE_ENTRIES = 256;
const MAX_CHECKPOINTS = 16;
const MIN_ESTIMATE_DELTA = 0.01;
const MIN_ESTIMATE_REQUESTS = 3;
const MAX_CURVE_POINTS = 32;
const MAX_WEEKLY_CURVE_POINTS = 84;
const WEEKLY_CURVE_BUCKET_MS = 2 * 60 * 60_000;
const MAX_OFFLINE_SNAPSHOTS = 32;
const CURVE_MIN_INTERVAL_MS = 10 * 60_000;
const QUOTA_FULL_MARKER_FLUSH_MS = 30 * 60_000;
const CYCLE_START_OVERLAP_MS = 15 * 60_000;
const WEEKLY_SAME_CYCLE_DRIFT_MS = 6 * 60 * 60 * 1000;
const RESET_REBOUND_THRESHOLD = 0.01;
// A rise this large inside one cycle is the server restoring quota, not jitter between readings.
const QUOTA_RESTORE_THRESHOLD = 0.05;
const QUOTA_RESTORE_FULL = 0.95;
// Usage can reach the reported quota a few minutes after the request finished.
const SETTLEMENT_DELAY_MS = 10 * 60_000;
const SETTLEMENT_READ_GAP_MS = 30 * 60_000;
const SETTLEMENT_TOLERANCE = 1.05;
const SNAPSHOT_AVATAR_DATA_RE = /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const SNAPSHOT_CONTROL_RE = /[\u0000-\u001f\u007f]/g;

function normalizeEmail(value) {
  return typeof value === 'string' && value.trim() ? value.trim().toLowerCase() : '';
}

function clampFraction(value) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(1, value))
    : null;
}

function lastRecordedFraction(entry) {
  if (!entry || typeof entry !== 'object') return null;
  if (Array.isArray(entry.curve) && entry.curve.length) {
    const frac = clampFraction(entry.curve[entry.curve.length - 1]?.fraction);
    if (frac != null) return frac;
  }
  if (Array.isArray(entry.checkpoints) && entry.checkpoints.length) {
    const frac = clampFraction(entry.checkpoints[entry.checkpoints.length - 1]?.fraction);
    if (frac != null) return frac;
  }
  if (Number.isFinite(entry.cycleSummary?.usedFraction)) {
    return clampFraction(1 - entry.cycleSummary.usedFraction);
  }
  return null;
}

function sanitizeCurvePoints(points, { maxPoints = MAX_CURVE_POINTS } = {}) {
  if (!Array.isArray(points)) return [];
  const cap = Number.isFinite(maxPoints) && maxPoints >= 1 ? Math.floor(maxPoints) : MAX_CURVE_POINTS;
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
  if (deduped.length <= cap) return deduped;
  return [deduped[0], ...deduped.slice(-(cap - 1))];
}

function appendCurvePoint(existing, atMs, fraction, { isWeekly = false } = {}) {
  const maxPoints = isWeekly ? MAX_WEEKLY_CURVE_POINTS : MAX_CURVE_POINTS;
  const frac = clampFraction(fraction);
  if (!Number.isFinite(atMs) || atMs <= 0 || frac == null) return sanitizeCurvePoints(existing, { maxPoints });
  const ts = Math.floor(atMs);
  const cleanFrac = Number(frac.toFixed(4));
  const points = sanitizeCurvePoints(existing, { maxPoints });
  if (!points.length) return [{ atMs: ts, fraction: cleanFrac }];
  const last = points[points.length - 1];
  if (ts < last.atMs) return points;
  if (ts === last.atMs) {
    points[points.length - 1] = { atMs: ts, fraction: cleanFrac };
    return points;
  }
  if (isWeekly) {
    // Keep the earliest cycle baseline point intact; compact subsequent samples into 2-hour buckets.
    const compacted = [points[0]];
    // Keep both sides of a quota restore, or the new baseline would be lost.
    const nearRestore = (tail, pt) => pt.fraction - tail.fraction >= QUOTA_RESTORE_THRESHOLD ||
      tail.fraction - compacted[compacted.length - 2].fraction >= QUOTA_RESTORE_THRESHOLD;
    for (let i = 1; i < points.length; i++) {
      const pt = points[i];
      const bucket = Math.floor(pt.atMs / WEEKLY_CURVE_BUCKET_MS);
      const tail = compacted[compacted.length - 1];
      if (compacted.length >= 2 && Math.floor(tail.atMs / WEEKLY_CURVE_BUCKET_MS) === bucket && !nearRestore(tail, pt)) {
        compacted[compacted.length - 1] = pt;
      } else {
        compacted.push(pt);
      }
    }
    const nextBucket = Math.floor(ts / WEEKLY_CURVE_BUCKET_MS);
    const tail = compacted[compacted.length - 1];
    if (compacted.length >= 2 && Math.floor(tail.atMs / WEEKLY_CURVE_BUCKET_MS) === nextBucket && !nearRestore(tail, { fraction: cleanFrac })) {
      compacted[compacted.length - 1] = { atMs: ts, fraction: cleanFrac };
    } else {
      compacted.push({ atMs: ts, fraction: cleanFrac });
    }
    if (compacted.length <= maxPoints) return compacted;
    return [compacted[0], ...compacted.slice(-(maxPoints - 1))];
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

function sanitizeSnapshotGroups(groups, refNow = Date.now()) {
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
      const resetTimeMs = resolveBucketResetTimeMs(bucket, refNow, { remainingFraction: fraction, rawResetMs });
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

function sanitizeSnapshotAvatarUrl(url) {
  const value = typeof url === 'string' ? url.trim() : '';
  if (!value || value.length > 49152) return '';
  if (SNAPSHOT_AVATAR_DATA_RE.test(value)) return value;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:') return value;
  } catch {}
  return '';
}

function sanitizeSnapshotName(value) {
  if (typeof value !== 'string') return '';
  const clean = value.replace(SNAPSHOT_CONTROL_RE, ' ').replace(/\s+/g, ' ').trim();
  return clean ? Array.from(clean).slice(0, 120).join('').trim() : '';
}

function sanitizeSnapshotTier(tier) {
  if (!tier || typeof tier !== 'object' || Array.isArray(tier)) return null;
  const id = typeof tier.id === 'string' ? tier.id.trim().slice(0, 120) : '';
  const name = typeof tier.name === 'string' ? tier.name.trim().slice(0, 120) : '';
  const multiplier = tier.multiplier === 5 || tier.multiplier === 20 ? tier.multiplier : undefined;
  if (!id && !name && multiplier === undefined) return null;
  const out = { id, name };
  if (typeof tier.description === 'string' && tier.description.trim()) {
    out.description = tier.description.trim().slice(0, 200);
  }
  if (typeof tier.upgradeSubscriptionText === 'string' && tier.upgradeSubscriptionText.trim()) {
    out.upgradeSubscriptionText = tier.upgradeSubscriptionText.trim().slice(0, 300);
  }
  if (typeof tier.upgradeSubscriptionUri === 'string' && tier.upgradeSubscriptionUri.trim()) {
    out.upgradeSubscriptionUri = tier.upgradeSubscriptionUri.trim().slice(0, 500);
  }
  if (multiplier !== undefined) out.multiplier = multiplier;
  return out;
}

function mergeSnapshotTier(prevTier, nextTier) {
  const prev = sanitizeSnapshotTier(prevTier);
  const next = sanitizeSnapshotTier(nextTier);
  if (!next) return prev;
  if (!prev) return next;
  const sameIdentity = Boolean(
    (prev.id || prev.name)
    && (next.id || next.name)
    && (!prev.id || !next.id || prev.id === next.id)
    && (!prev.name || !next.name || prev.name === next.name)
    && (prev.id === next.id || prev.name === next.name)
  );
  if (!sameIdentity) return next;
  const merged = {
    ...next,
    id: next.id || prev.id,
    name: next.name || prev.name
  };
  const hasIncomingEnrichment = Boolean(
    next.upgradeSubscriptionText || next.upgradeSubscriptionUri || next.multiplier
  );
  if (!hasIncomingEnrichment) {
    if (prev.description && !merged.description) merged.description = prev.description;
    if (prev.upgradeSubscriptionText) merged.upgradeSubscriptionText = prev.upgradeSubscriptionText;
    if (prev.upgradeSubscriptionUri) merged.upgradeSubscriptionUri = prev.upgradeSubscriptionUri;
    if (prev.multiplier) merged.multiplier = prev.multiplier;
  }
  return merged;
}

function sanitizeSnapshotProfile(profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
    return { name: '', avatarUrl: '', tier: null };
  }
  return {
    name: sanitizeSnapshotName(profile.name),
    avatarUrl: sanitizeSnapshotAvatarUrl(profile.avatarUrl),
    tier: sanitizeSnapshotTier(profile.tier)
  };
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

// The curve and the checkpoints keep different readings, so a restore can be visible only in both together.
function mergeReadings(curve, checkpoints) {
  const byTime = new Map();
  for (const pt of [...(Array.isArray(checkpoints) ? checkpoints : []), ...curve]) {
    if (Number.isFinite(pt?.atMs) && Number.isFinite(pt.fraction)) byTime.set(pt.atMs, { atMs: pt.atMs, fraction: pt.fraction });
  }
  return [...byTime.values()].sort((a, b) => a.atMs - b.atMs);
}

// Finds the latest server-side restore in one cycle's readings. A jump that falls back
// without matching local usage was a bad reading and is ignored.
function findQuotaRestore(points, tokensBetween, cycleStartMs) {
  for (let i = points.length - 1; i > 0; i--) {
    const from = points[i - 1], to = points[i];
    if (to.fraction - from.fraction < QUOTA_RESTORE_THRESHOLD) continue;
    const tokensPerFraction = from.fraction < 1 ? tokensBetween(cycleStartMs, from.atMs) / (1 - from.fraction) : 0;
    const back = points.slice(i + 1).find(pt => pt.fraction <= from.fraction + RESET_REBOUND_THRESHOLD);
    if (back && tokensBetween(from.atMs, back.atMs) < tokensPerFraction * (to.fraction - back.fraction) * 0.25) continue;
    // Below this level the restore may be partial, so only usage measured afterwards can be trusted.
    const partial = to.fraction < QUOTA_RESTORE_FULL &&
      tokensBetween(from.atMs, to.atMs) < tokensPerFraction * (1 - to.fraction) * 0.5;
    return { atMs: from.atMs + 1, partial };
  }
  return null;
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
        (!/^gemini-(?:4-)?(?:hydrogen|helium)$/.test(rate.model) && requestQuotaPoolKey(rate.model, hasArgonPool) !== poolKey)) return [];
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
        const cleanGroups = sanitizeSnapshotGroups(snap?.groups, Number.isFinite(observedAt) && observedAt > 0 ? observedAt : Date.now());
        if (!email || !Number.isFinite(observedAt) || observedAt <= 0 || !cleanGroups.length) continue;
        const profile = sanitizeSnapshotProfile(snap);
        clean[email] = {
          email,
          observedAt: Math.floor(observedAt),
          ...(profile.name ? { name: profile.name } : {}),
          ...(profile.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
          ...(profile.tier ? { tier: profile.tier } : {}),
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

  // Readings saved without an email mix every account. Once several accounts are known, a full
  // marker among them may belong to any of them, so drop it with the records it pinned.
  const knownEmails = new Set([
    ...timeline.map(entry => entry.email),
    ...history.filter(row => row.id.includes('::')).map(row => normalizeEmail(row.id.split('::')[0]))
  ].filter(Boolean));
  if (knownEmails.size > 1) {
    const kept = history.filter(row => row.id.includes('::') || !(row.fullMarker || row.clampedLastFullAt));
    if (kept.length !== history.length) {
      history = kept;
      backfilled = historyDirty = true;
    }
  }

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

  function recordSnapshot(accountKey, groups, now = Date.now(), profile = null) {
    const email = normalizeEmail(accountKey);
    if (!email) return null;
    const ts = Number.isFinite(now) && now > 0 ? Math.floor(now) : Date.now();
    const cleanGroups = sanitizeSnapshotGroups(groups, ts);
    if (!cleanGroups.length) return null;
    const prev = offlineSnapshots[email];
    const incoming = sanitizeSnapshotProfile(profile);
    const name = incoming.name || prev?.name || '';
    const avatarUrl = incoming.avatarUrl || prev?.avatarUrl || '';
    const tier = mergeSnapshotTier(prev?.tier, incoming.tier);
    const nextBuckets = cleanGroups.flatMap(g => g.buckets.map(b => ({
      groupName: g.displayName,
      groupKey: quotaBucketPoolKey(g.displayName, b.bucketId),
      ...b
    })));
    const next = {
      email,
      observedAt: ts,
      ...(name ? { name } : {}),
      ...(avatarUrl ? { avatarUrl } : {}),
      ...(tier ? { tier } : {}),
      groups: cleanGroups,
      buckets: nextBuckets
    };
    const sameGroups = prev && JSON.stringify(prev.groups) === JSON.stringify(next.groups);
    const sameProfile = prev
      && (prev.name || '') === name
      && (prev.avatarUrl || '') === avatarUrl
      && JSON.stringify(prev.tier || null) === JSON.stringify(tier || null);
    offlineSnapshots[email] = next;
    if (!sameGroups || !sameProfile) {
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
      ...(snap.name ? { name: snap.name } : {}),
      ...(snap.avatarUrl ? { avatarUrl: snap.avatarUrl } : {}),
      ...(snap.tier ? { tier: structuredClone(snap.tier) } : {}),
      groups,
      buckets
    };
  }

  function extractCurvePoints(entry) {
    const bucketId = typeof entry?.id === 'string' && entry.id.includes('::')
      ? entry.id.slice(entry.id.indexOf('::') + 2)
      : (entry?.id || '');
    const isWeekly = /weekly/i.test(bucketId) || entry?.cycleSummary?.window === 'weekly';
    const maxPoints = isWeekly ? MAX_WEEKLY_CURVE_POINTS : MAX_CURVE_POINTS;
    const fromCurve = sanitizeCurvePoints(entry?.curve, { maxPoints });
    if (fromCurve.length) return fromCurve;
    if (Array.isArray(entry?.checkpoints) && entry.checkpoints.length) {
      return sanitizeCurvePoints(entry.checkpoints.map(cp => ({ atMs: cp?.atMs, fraction: cp?.fraction })), { maxPoints });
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
      // With several accounts, a reading without an email cannot be matched to earlier ones.
      // Estimate it on its own and keep it out of the saved history.
      const detached = !scope && (Number(options?.knownAccountCount) > 1 || distinctEmails.size > 1);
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
      if (scope && !reprice) recordSnapshot(scope, groups, now, options?.profile || null);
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
          const id = bucket.bucketId, historyId = scope ? `${scope}::${id}` : (detached ? null : id), resetTimeMs = bucket.resetTimeMs;
          const poolKey = quotaBucketPoolKey(group?.displayName || '', id);
          const isWeekly = bucket.window === 'weekly' || /weekly/i.test(id);
          const window = isWeekly ? 'weekly' : '5h';
          const windowMs = isWeekly ? SEVEN_DAYS_MS : FIVE_HOURS_MS;
          const nominalStartMs = Number.isFinite(resetTimeMs) ? resetTimeMs - windowMs : capturedAtMs - windowMs;
          let cycleStartMs = nominalStartMs;
          let clampedLastFullAt = 0;
          let observedFullBeforeStart = false;
          let partialRestore = false;
          const isSameCycleDrift = s => {
            if (!Number.isFinite(resetTimeMs) || !Number.isFinite(s?.resetTimeMs)) return false;
            const driftMs = Math.abs(resetTimeMs - s.resetTimeMs);
            if (driftMs <= RESET_TIME_JITTER_MS) return true;
            if (!isWeekly || driftMs >= WEEKLY_SAME_CYCLE_DRIFT_MS) return false;
            const prevFrac = lastRecordedFraction(s);
            return prevFrac != null && fraction <= prevFrac + RESET_REBOUND_THRESHOLD;
          };
          const scopedRequestInfo = request => {
            if (!poolKey || requestQuotaPoolKey(request?.model, hasArgonPool) !== poolKey) return null;
            const billedAt = Number.isFinite(request.timestampMs)
              ? request.timestampMs + (Number.isFinite(request.durationMs) && request.durationMs > 0 ? request.durationMs : 0)
              : null;
            if (billedAt == null || billedAt > capturedAtMs) return null;
            if (!sharedQuotaPool && scope && request.isSshPeer && !normalizeEmail(request.accountEmail)) return null;
            if (!normalizeEmail(request.accountEmail) && (request.unattributedExternal || request.source === 't3' || request.source === 'orca' || request.source === 'kettu' || request.source === 'acp')) return null;
            if (isolateByAccount) {
              // Attribution must use the request start, matching native-host/usage-sync so a
              // request that started under the previous account is never credited to the new one.
              const reqEmail = normalizeEmail(request.accountEmail)
                || (resolveAccountEmail ? normalizeEmail(resolveAccountEmail(request)) : emailAt(request.timestampMs));
              if (reqEmail !== scope) return null;
            }
            const { inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens } = request;
            const tokens = [inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens]
              .reduce((sum, value) => sum + (Number.isFinite(value) && value > 0 ? value : 0), 0);
            return { billedAt, tokens };
          };

          const dropFullMarker = markerIdx => {
            const poisonedAt = history[markerIdx].lastFullAt;
            history = history.filter((row, idx) => idx !== markerIdx);
            for (const row of history) {
              if (row && !row.fullMarker && row.id === historyId && row.clampedLastFullAt === poisonedAt) {
                delete row.clampedLastFullAt;
                row.checkpoints = [];
                delete row.pendingCheckpoint;
                delete row.hasRemoteGap;
                delete row.remoteGapLocked;
                delete row.untrackedRemoteGap;
                delete row.evictedGaps;
              }
            }
            historyMaterialChanged = true;
            historyDirty = true;
          };

          if (fraction >= 1 && !reprice && !detached) {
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
            // reset times without a quota rebound can be server drift within the same cycle.
            const previous = history
              .filter(s => s && !s.fullMarker && s.id === historyId && s.active &&
                s.resetTimeMs > cycleStartMs + CYCLE_START_OVERLAP_MS &&
                s.resetTimeMs < resetTimeMs - RESET_TIME_JITTER_MS &&
                !isSameCycleDrift(s) &&
                Number.isFinite(s.lastAt) && s.lastAt > cycleStartMs &&
                s.lastAt < s.resetTimeMs && s.lastAt <= capturedAtMs)
              .sort((a, b) => b.resetTimeMs - a.resetTimeMs)[0];
            if (previous) cycleStartMs = previous.lastAt;
          }
          if (fraction < 1 && Number.isFinite(resetTimeMs) && !reprice && !detached) {
            const readings = history
              .filter(s => s && !s.fullMarker && s.id === historyId && s.active && Math.abs(s.resetTimeMs - resetTimeMs) <= RESET_TIME_JITTER_MS)
              .flatMap(s => mergeReadings(extractCurvePoints(s), s.checkpoints))
              .filter(pt => pt.atMs > nominalStartMs && pt.atMs < capturedAtMs)
              .sort((a, b) => a.atMs - b.atMs);
            readings.push({ atMs: capturedAtMs, fraction });
            const hasRise = readings.some((pt, i) => i > 0 && pt.fraction - readings[i - 1].fraction >= QUOTA_RESTORE_THRESHOLD);
            const billed = hasRise && Array.isArray(requests) ? requests.map(scopedRequestInfo).filter(Boolean) : [];
            const tokensBetween = (afterMs, throughMs) => billed.reduce((sum, info) =>
              sum + (info.billedAt > afterMs && info.billedAt <= throughMs ? info.tokens : 0), 0);
            const restore = hasRise ? findQuotaRestore(readings, tokensBetween, cycleStartMs) : null;
            const markerIdx = history.findIndex(s => s && s.id === historyId && s.fullMarker === true);
            const marker = markerIdx >= 0 ? history[markerIdx] : null;
            if (restore && restore.atMs > cycleStartMs && !(marker?.lastFullAt >= restore.atMs)) {
              if (markerIdx >= 0) history.splice(markerIdx, 1);
              history.push({
                id: historyId, fullMarker: true, active: false, restored: true, ...(restore.partial ? { partial: true } : {}),
                lastFullAt: restore.atMs, resetTimeMs: Math.max(resetTimeMs, capturedAtMs + windowMs)
              });
              historyDirty = true;
              historyMaterialChanged = true;
            } else if (marker?.restored && hasRise && !restore) {
              // The jump turned out to be a bad reading: go back to the original cycle.
              dropFullMarker(markerIdx);
            }
          }
          if (fraction < 1) {
            const fullMarkerIdx = history.findIndex(s => s && s.id === historyId && s.fullMarker === true && Number.isFinite(s.lastFullAt));
            const fullMarker = fullMarkerIdx >= 0 ? history[fullMarkerIdx] : null;
            if (fullMarker && fullMarker.lastFullAt > cycleStartMs && fullMarker.lastFullAt < capturedAtMs) {
              const sameCycleRecords = Number.isFinite(resetTimeMs)
                ? history.filter(s => s && !s.fullMarker && s.id === historyId && s.active && isSameCycleDrift(s))
                : [];
              const sameCyclePoints = sameCycleRecords
                .flatMap(s => extractCurvePoints(s))
                .filter(pt => pt.atMs > nominalStartMs && pt.atMs <= capturedAtMs)
                .sort((a, b) => a.atMs - b.atMs);
              const preMarkerPoint = [...sameCyclePoints].reverse().find(pt => pt.atMs < fullMarker.lastFullAt) || null;
              const firstPostPoint = sameCyclePoints.find(pt => pt.atMs > fullMarker.lastFullAt) || null;
              const firstPostAtMs = firstPostPoint ? firstPostPoint.atMs : capturedAtMs;
              const firstPostFrac = firstPostPoint ? firstPostPoint.fraction : fraction;
              let preMarkerReqs = 0, preMarkerTokens = 0, postMarkerTokens = 0, postFirstTokens = 0, firstPreMarkerBilledAt = Infinity;
              if (poolKey && Array.isArray(requests)) {
                for (const request of requests) {
                  const info = scopedRequestInfo(request);
                  if (!info || info.billedAt <= cycleStartMs) continue;
                  if (info.billedAt <= fullMarker.lastFullAt) {
                    preMarkerReqs++;
                    preMarkerTokens += info.tokens;
                    if (info.billedAt < firstPreMarkerBilledAt) firstPreMarkerBilledAt = info.billedAt;
                  } else {
                    postMarkerTokens += info.tokens;
                    if (info.billedAt <= firstPostAtMs) postFirstTokens += info.tokens;
                  }
                }
              }
              const prevCycleLastAt = history
                .filter(s => s && !s.fullMarker && s.id === historyId && s.active &&
                  !isSameCycleDrift(s) &&
                  Number.isFinite(s.lastAt) && s.lastAt > cycleStartMs && s.lastAt <= fullMarker.lastFullAt)
                .reduce((max, s) => Math.max(max, s.lastAt), 0);
              const hasPreMarkerPrevCycle = history.some(s => s && !s.fullMarker && s.id === historyId && s.active &&
                !isSameCycleDrift(s) &&
                Number.isFinite(s.lastAt) && s.lastAt > cycleStartMs && s.lastAt <= fullMarker.lastFullAt &&
                (!Number.isFinite(s.resetTimeMs) || (s.resetTimeMs > cycleStartMs + CYCLE_START_OVERLAP_MS && s.lastAt < s.resetTimeMs)));
              const curveContinuesThroughBlip = Boolean(
                preMarkerPoint &&
                preMarkerPoint.fraction <= 0.95 &&
                firstPostFrac <= preMarkerPoint.fraction + 0.005 &&
                (postFirstTokens === 0 || (preMarkerTokens > 0 && postFirstTokens < preMarkerTokens * 0.25 && (preMarkerPoint.fraction - firstPostFrac) <= 0.05))
              );
              const sameCyclePreExistingDeepDrop = Boolean(
                preMarkerPoint &&
                preMarkerPoint.fraction <= 0.90 &&
                firstPostFrac <= preMarkerPoint.fraction + 0.005 &&
                firstPostFrac <= 0.90 &&
                preMarkerTokens > 0 &&
                postFirstTokens < preMarkerTokens * 0.25
              );
              const coldStartWeeklyBlip = Boolean(
                isWeekly &&
                !preMarkerPoint &&
                Number.isFinite(resetTimeMs) &&
                fullMarker.lastFullAt - nominalStartMs >= 60 * 60_000 &&
                !hasPreMarkerPrevCycle &&
                preMarkerReqs >= MIN_ESTIMATE_REQUESTS &&
                preMarkerTokens > 0 &&
                firstPostFrac <= 0.85 &&
                postFirstTokens < preMarkerTokens * Math.min(0.15, (1 - firstPostFrac) * 0.25)
              );
              // A brand-new cycle can still report 100% while its initial requests settle,
              // creating a fullMarker right after nominalStartMs before the first settled drop arrives.
              // Never treat it as delayed settlement if any pre-marker request ran while a previous cycle
              // was still active past cycleStartMs (e.g. a lazy server rollover that reset minutes late).
              const delayedSettlementFullBlip = Boolean(
                !preMarkerPoint &&
                Number.isFinite(resetTimeMs) &&
                !hasPreMarkerPrevCycle &&
                fullMarker.lastFullAt - nominalStartMs <= SETTLEMENT_DELAY_MS &&
                preMarkerReqs > 0 &&
                preMarkerTokens > 0 &&
                firstPreMarkerBilledAt > prevCycleLastAt &&
                (postFirstTokens === 0 || firstPostAtMs - fullMarker.lastFullAt <= SETTLEMENT_READ_GAP_MS)
              );
              const transientFullGlitch = !fullMarker.restored && (curveContinuesThroughBlip || sameCyclePreExistingDeepDrop || coldStartWeeklyBlip || delayedSettlementFullBlip);
              if (transientFullGlitch) {
                if (!reprice) dropFullMarker(fullMarkerIdx);
              } else {
                const hasPreMarkerActiveCycle = hasPreMarkerPrevCycle || sameCycleRecords.some(s =>
                  Number.isFinite(s.lastAt) && s.lastAt > cycleStartMs && s.lastAt <= fullMarker.lastFullAt &&
                  (!Number.isFinite(s.resetTimeMs) || (s.resetTimeMs > cycleStartMs + CYCLE_START_OVERLAP_MS && s.lastAt < s.resetTimeMs)));
                if (hasPreMarkerActiveCycle || preMarkerReqs > 0 || !Number.isFinite(resetTimeMs)) {
                  cycleStartMs = fullMarker.lastFullAt;
                  clampedLastFullAt = fullMarker.lastFullAt;
                  partialRestore = fullMarker.partial === true;
                } else {
                  observedFullBeforeStart = true;
                }
              }
            }
          }

          const delta = 1 - fraction;
          let estimateUsd = null, estimateTokens = null, observedCost = 0, observedTokens = 0, count = 0;
          let unpricedRequests = 0, unpricedTokens = 0;
          let earliestRequestMs = cycleStartMs;
          const cycleEntries = [];
          if (delta > 0 && poolKey) {
            for (const request of requests) {
              const info = scopedRequestInfo(request);
              if (!info || info.billedAt <= cycleStartMs) continue;
              const { billedAt, tokens } = info;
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

          // The quota can be charged a few minutes after a request ends. A drop without new requests
          // is local when recent usage has not been charged in full yet, judged by the rate so far.
          const hadUnchargedUsage = (prev, cur) => {
            if (!(prev.fraction > cur.fraction) || cur.atMs - prev.atMs > SETTLEMENT_READ_GAP_MS) return false;
            const lastUsageMs = cycleEntries.reduce((max, entry) => entry.tokens > 0 && entry.billedAt <= prev.atMs ? Math.max(max, entry.billedAt) : max, 0);
            return prev.atMs - lastUsageMs <= SETTLEMENT_DELAY_MS;
          };
          const settlesRecentUsage = (prev, cur, readings) => {
            if (!hadUnchargedUsage(prev, cur)) return false;
            const isEarlier = pt => pt.atMs <= prev.atMs - SETTLEMENT_DELAY_MS && pt.atMs > cycleStartMs;
            const checkpoint = readings.findLast(isEarlier), point = curvePoints.findLast(isEarlier);
            // Frequent checkpoints can cover less than the delay, while the curve reaches further back.
            const before = point && !(checkpoint?.atMs >= point.atMs) ? { ...point, ...measureUntil(point.atMs) } : checkpoint;
            const usedBefore = before ? 1 - before.fraction : 0;
            if (!(usedBefore > 0) || !(before.observedTokens > 0)) return false;
            const useCost = before.observedCost > 0 && prev.observedCost > 0 && !before.unpricedRequests && !prev.unpricedRequests;
            const amount = point => useCost ? point.observedCost : point.observedTokens;
            const rate = usedBefore / amount(before) * SETTLEMENT_TOLERANCE;
            // The earlier reading can miss recent charges too, so only usage older than the delay counts as charged by then.
            const charged = amount(measureUntil(before.atMs - SETTLEMENT_DELAY_MS));
            return before.fraction - cur.fraction <= (amount(prev) - charged) * rate && 1 - cur.fraction <= amount(prev) * rate;
          };
          // Early readings give no reliable rate, so also compare the drop with the rate measured afterwards.
          const matchesLaterRate = (prev, cur, readings) => {
            if (!hadUnchargedUsage(prev, cur)) return false;
            const later = readings[readings.length - 1];
            const early = measureUntil(prev.atMs - SETTLEMENT_DELAY_MS).observedTokens === 0;
            if (!(later.atMs - cur.atMs > SETTLEMENT_DELAY_MS) || cur.fraction - later.fraction < (early ? 0.05 : 0.1)) return false;
            const useCost = cur.observedCost > 0 && !cur.unpricedRequests && !later.unpricedRequests;
            const amount = point => useCost ? point.observedCost : point.observedTokens;
            return amount(later) > amount(cur) && (1 - cur.fraction) * (amount(later) - amount(cur))
              <= amount(cur) * (cur.fraction - later.fraction) * (early ? 1.25 : SETTLEMENT_TOLERANCE);
          };
          // The verdict is saved with the checkpoint, because the readings it relied on are dropped later.
          const isSettled = (prev, cur, readings) => cur.settled === true || settlesRecentUsage(prev, cur, readings) || matchesLaterRate(prev, cur, readings);
          const isRemoteDrop = (prev, cur, readings) => hasUnmeasuredDrop(prev, cur) && !isSettled(prev, cur, readings);
          let checkpoints = [];
          let pendingCheckpoint = null;
          let untrackedRemoteGap = false;
          let evictedGaps = [];
          let currentIdx = -1;
          let newerSample = false;
          let curvePoints = [];
          const incompleteCheckpoints = new Set();
          if (Number.isFinite(resetTimeMs) && fraction < 1) {
            const matchesRecord = (s, allowDrift) => Boolean(
              s && !s.fullMarker && s.id === historyId &&
              (s.resetTimeMs === resetTimeMs || (allowDrift && isSameCycleDrift(s))) &&
              (!s.cycleSummary || (s.cycleSummary.window === window && !(clampedLastFullAt > s.lastAt)))
            );
            currentIdx = history.findIndex(s => matchesRecord(s, false));
            if (currentIdx < 0 && clampedLastFullAt === 0) {
              currentIdx = history.findIndex(s => matchesRecord(s, true));
            }
            const previous = currentIdx >= 0 ? history[currentIdx] : null;
            newerSample = previous?.lastAt > capturedAtMs;
            curvePoints = appendCurvePoint(previous ? extractCurvePoints(previous) : [], capturedAtMs, fraction, { isWeekly: window === 'weekly' });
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
            untrackedRemoteGap = Boolean(partialRestore || existing?.untrackedRemoteGap ||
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
            const pendingGap = pending && fraction < lastCp.fraction && isRemoteDrop(pending, currentCp, checkpoints);
            if (lastCp && settlesRecentUsage(pending ?? lastCp, currentCp, checkpoints)) currentCp.settled = true;
            if (!lastCp) {
              checkpoints.push(currentCp);
            } else if (pendingGap || isRemoteDrop(lastCp, currentCp, checkpoints)) {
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
          let isLowerBound = false;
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
              if (isRemoteDrop(prev, cur, points)) {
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
                (next.observedTokens > runEnd.observedTokens || next.fraction >= runEnd.fraction || isSettled(runEnd, next, points))) continue;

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
            const segmentUsdValid = hasValidSegment && segCostUsable && segCost > 0 &&
              hasPricingCoverage(segCoverageTokens, segReqs, segUnpricedTokens, segUnpriced);
            const canEstimateSegmentUsd = segmentUsdValid && coversObservedUsage(segCost, observedCost);
            // A spent reading with too few local requests can hide usage from before tracking.
            const firstPoint = points[0];
            const mayHavePriorSpend = !clampedLastFullAt && !observedFullBeforeStart && firstPoint.observedRequests < MIN_ESTIMATE_REQUESTS &&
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
              } else if (estimateUsd == null && needsSegment && segmentUsdValid) {
                // The full quota cannot be smaller than what known usage implies, so show that instead of nothing.
                estimateUsd = observedCost / delta;
                usdEvidence = { fraction: delta, requests: count, unpricedRequests };
                effectiveObservedRequests = count;
                effectiveObservedCost = observedCost;
                effectiveUnpricedRequests = unpricedRequests;
                effectiveDelta = delta;
                isLowerBound = true;
              }
              if (needsSegment && canEstimateSegmentTokens) {
                estimateTokens = segTokens / segDelta;
                tokensEvidence = { fraction: segDelta, requests: segReqs, segment: true };
              } else if (needsSegment && hasValidSegment) {
                estimateTokens = observedTokens / delta;
                tokensEvidence = { fraction: delta, requests: count };
              }
            }
          }

          if (Number.isFinite(resetTimeMs) && fraction < 1 && !reprice && !detached && !newerSample) {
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
            if (clampedLastFullAt === 0) {
              const beforeLen = history.length;
              history = history.filter(row => row === record || !(row && !row.fullMarker && row.id === historyId && row.active && isSameCycleDrift(row) && (!row.cycleSummary || row.cycleSummary.window === window)));
              if (history.length !== beforeLen) historyMaterialChanged = true;
            }
          }

          const confidence = estimateUsd == null ? 'unknown' : (!isLowerBound && effectiveDelta >= 0.05 && effectiveObservedRequests >= 8 ? 'medium' : 'low');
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
    // Only the offline list entry goes. Cycle history stays, so signing in again picks up where it left off.
    removeSnapshot(accountKey) {
      const email = normalizeEmail(accountKey);
      if (!email || !Object.hasOwn(offlineSnapshots, email)) return false;
      const { [email]: removed, ...rest } = offlineSnapshots;
      offlineSnapshots = rest;
      try { saveSnapshots(); } catch (error) {
        offlineSnapshots = { ...rest, [email]: removed };
        throw error;
      }
      return true;
    },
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
    },
    exportCycleHistory() {
      return archive.exportAll();
    },
    importCycleHistory(candidates = [], now = Date.now()) {
      const changed = archive.upsertMany(Array.isArray(candidates) ? candidates : [], now);
      if (changed) archive.persist();
      return changed;
    }
  };
}

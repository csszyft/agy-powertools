import { applyAnchorEdits, applyModule } from '../lib/patch-utils.mjs';
import { superseded } from '../support/patch-scopes.mjs';

const marker = '/* __AGY_QUOTA_RESTORE_SETTLEMENT_V1__ */';

const mergeReadingsTarget = `            const readings = history
              .filter(s => s && !s.fullMarker && s.id === historyId && s.active && Math.abs(s.resetTimeMs - resetTimeMs) <= RESET_TIME_JITTER_MS)
              .flatMap(s => extractCurvePoints(s))
              .filter(pt => pt.atMs > nominalStartMs && pt.atMs < capturedAtMs)
              .sort((a, b) => a.atMs - b.atMs);`;

const mergeReadingsReplacement = `            ${marker}
            const readings = sanitizeCurvePoints(
              history
                .filter(s => s && !s.fullMarker && s.id === historyId && s.active && Math.abs(s.resetTimeMs - resetTimeMs) <= RESET_TIME_JITTER_MS)
                .flatMap(s => [
                  ...(Array.isArray(s.curve) ? s.curve : []),
                  ...(Array.isArray(s.checkpoints) ? s.checkpoints.map(cp => ({ atMs: cp?.atMs, fraction: cp?.fraction })) : []),
                  ...(s.pendingCheckpoint ? [{ atMs: s.pendingCheckpoint.atMs, fraction: s.pendingCheckpoint.fraction }] : [])
                ])
                .filter(pt => Number.isFinite(pt?.atMs) && pt.atMs > nominalStartMs && pt.atMs < capturedAtMs),
              { maxPoints: 2048 }
            );`;

const settlesTarget = `          const settlesRecentUsage = (prev, cur, readings) => {
            const drop = prev.fraction - cur.fraction;
            if (!(drop > 0) || cur.atMs - prev.atMs > SETTLEMENT_DELAY_MS) return false;
            const before = readings.findLast(cp => cp.atMs <= prev.atMs - SETTLEMENT_DELAY_MS);
            const usedBefore = before ? 1 - before.fraction : 0;
            if (!(usedBefore > 0) || !(before.observedTokens > 0)) return false;
            const useCost = before.observedCost > 0 && prev.observedCost > 0 && !before.unpricedRequests && !prev.unpricedRequests;
            const measured = useCost ? before.observedCost : before.observedTokens;
            const recent = (useCost ? prev.observedCost : prev.observedTokens) - measured;
            const lastUsageMs = cycleEntries.reduce((max, entry) => entry.tokens > 0 && entry.billedAt <= prev.atMs ? Math.max(max, entry.billedAt) : max, 0);
            if (!(recent > 0) || cur.atMs - lastUsageMs > SETTLEMENT_DELAY_MS) return false;
            return before.fraction - cur.fraction <= recent / measured * usedBefore * 1.05;
          };`;

const settlesReplacement = `          ${marker}
          const settlesRecentUsage = (prev, cur, readings) => {
            const drop = prev.fraction - cur.fraction;
            if (!(drop > 0)) return false;
            const delayLimit = drop < 0.02 ? 25 * 60_000 : SETTLEMENT_DELAY_MS;
            if (cur.atMs - prev.atMs > delayLimit) return false;
            const before = readings.findLast(cp => cp.atMs <= prev.atMs - SETTLEMENT_DELAY_MS);
            const baseFraction = partialRestore && readings[0] ? readings[0].fraction : 1;
            const usedBefore = before ? baseFraction - before.fraction : 0;
            if (!(usedBefore > 0) || !(before.observedTokens > 0)) return false;
            const useCost = before.observedCost > 0 && prev.observedCost > 0 && !before.unpricedRequests && !prev.unpricedRequests;
            const measured = useCost ? before.observedCost : before.observedTokens;
            const total = useCost ? prev.observedCost : prev.observedTokens;
            const recent = total - measured;
            const lastUsageMs = cycleEntries.reduce((max, entry) => entry.tokens > 0 && entry.billedAt <= prev.atMs ? Math.max(max, entry.billedAt) : max, 0);
            if (!(recent > 0) || cur.atMs - lastUsageMs > delayLimit) return false;
            const expectedRecent = recent / measured * usedBefore;
            const actualRecent = before.fraction - cur.fraction;
            if (actualRecent <= expectedRecent * 1.25) return true;
            const usedNow = baseFraction - cur.fraction;
            return usedNow > 0 && usedNow / total <= (usedBefore / measured) * 1.15 && actualRecent <= expectedRecent * 1.5;
          };`;

function patchQuota(text) {
  if (!text.includes(marker)
      && text.includes('.flatMap(s => mergeReadings(extractCurvePoints(s), s.checkpoints))')
      && text.includes('const hadUnchargedUsage =')
      && text.includes('const matchesLaterRate =')) {
    return superseded('Upstream merges restore checkpoints and settles late quota charges');
  }
  if (!text.includes(marker) && (!text.includes('findQuotaRestore(') || !text.includes('const settlesRecentUsage ='))) {
    return superseded('Baseline lacks mid-cycle restore / settlement logic');
  }
  return applyAnchorEdits(text, {
    marker,
    edits: [
      ['quota-restore-merge-checkpoints', mergeReadingsTarget, mergeReadingsReplacement],
      ['quota-settlement-tolerance', settlesTarget, settlesReplacement]
    ]
  });
}

export function apply(dir) {
  return applyModule(dir, [['lib/quota.mjs', patchQuota]]);
}

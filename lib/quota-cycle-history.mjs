import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { atomicWriteJson } from './atomic-fs.mjs';

export const CYCLE_HISTORY_MIN_FRACTION = 0.10;
export const CYCLE_HISTORY_MIN_REQUESTS = 8;
export const CYCLE_HISTORY_REF_FRACTION = 0.05;
export const CYCLE_HISTORY_REF_REQUESTS = 8;
export const RESET_TIME_JITTER_MS = 60_000;
const MAX_BYTES = 8 * 1024 * 1024;
const LIMITS = { weekly: 156, '5h': 432 };

export function hashShort(value) {
  return createHash('sha256').update(String(value)).digest('hex').slice(0, 32);
}

export function hashAccountKey(email) {
  const normalized = String(email || '').trim().toLowerCase();
  return normalized ? hashShort(normalized) : '';
}

export function cycleQuality(estimate, evidence, capped) {
  if (!Number.isFinite(estimate) || estimate <= 0 || !evidence) return 'unavailable';
  const { fraction, requests, unpricedRequests = 0 } = evidence;
  if (!capped && !unpricedRequests && fraction + Number.EPSILON >= CYCLE_HISTORY_MIN_FRACTION &&
      requests >= CYCLE_HISTORY_MIN_REQUESTS) return 'ok';
  if ((fraction >= CYCLE_HISTORY_REF_FRACTION && requests >= CYCLE_HISTORY_REF_REQUESTS) ||
      (fraction >= 0.01 && requests >= 3)) return 'reference';
  return 'unavailable';
}

export function sameCycle(left, right) {
  if (left.accountKey !== right.accountKey || left.bucketId !== right.bucketId || left.poolKey !== right.poolKey ||
      left.window !== right.window || Math.abs(left.resetTimeMs - right.resetTimeMs) > RESET_TIME_JITTER_MS) return false;
  const [older, newer] = left.capturedAtMs <= right.capturedAtMs ? [left, right] : [right, left];
  return !(newer.cycleStartMs > older.capturedAtMs && newer.flags.includes('earlyReset'));
}

export function sameSummary(left, right) {
  if (!left || !right) return left === right;
  return JSON.stringify({ ...left, capturedAtMs: 0 }) === JSON.stringify({ ...right, capturedAtMs: 0 });
}

export function validCycle(row) {
  return typeof row?.accountKey === 'string' && /^[a-f0-9]{32}$/.test(row.accountKey) && typeof row.poolKey === 'string' && row.poolKey &&
    typeof row.bucketId === 'string' && row.bucketId && Object.hasOwn(LIMITS, row.window) &&
    [row.resetTimeMs, row.cycleStartMs, row.capturedAtMs, row.usedFraction].every(Number.isFinite) &&
    row.usedFraction >= 0 && row.usedFraction <= 1 && Array.isArray(row.flags) && row.flags.every(flag => typeof flag === 'string') &&
    Number.isInteger(row.observedRequests) && row.observedRequests >= 0 &&
    [row.observedUsd, row.observedTokens].every(value => value === null || (Number.isFinite(value) && value >= 0)) &&
    [row.quality?.usd, row.quality?.tokens].every(value => ['ok', 'reference', 'unavailable'].includes(value)) &&
    [row.estimate100Usd, row.estimate100Tokens].every(value => value === null || (Number.isFinite(value) && value > 0));
}

function retain(rows, now) {
  const counts = new Map();
  const kept = [];
  let bytes = Buffer.byteLength('{"version":1,"cycles":[]}\n');
  rows.sort((left, right) => Number(right.window === 'weekly') - Number(left.window === 'weekly') ||
    right.resetTimeMs - left.resetTimeMs || right.capturedAtMs - left.capturedAtMs);
  for (const row of rows) {
    if (row.resetTimeMs < now - (row.window === 'weekly' ? 1095 : 90) * 86400_000) continue;
    const key = JSON.stringify([row.accountKey, row.bucketId, row.window]);
    const count = counts.get(key) || 0;
    if (count >= LIMITS[row.window]) continue;
    const size = Buffer.byteLength(JSON.stringify(row)) + 1;
    if (bytes + size > MAX_BYTES) continue;
    bytes += size;
    counts.set(key, count + 1);
    kept.push(row);
    if (kept.length === 8192) break;
  }
  return kept;
}

export function createQuotaCycleHistoryStore(directory) {
  const path = join(directory, 'quota-cycle-history.json');
  const instanceId = randomUUID();
  let seq = 0;
  let dirty = false;
  let readError;
  let cycles = [];
  try {
    if (statSync(path).size > MAX_BYTES) throw Error('额度周期历史文件过大');
    const parsed = JSON.parse(readFileSync(path, 'utf8'));
    if (parsed?.version !== 1 || !Array.isArray(parsed.cycles) || !parsed.cycles.every(validCycle)) {
      throw Error('额度周期历史文件格式无效');
    }
    cycles = parsed.cycles;
  } catch (error) {
    if (error.code !== 'ENOENT') readError = error;
  }
  const payload = () => ({ version: 1, cycles });
  let lastSavedJson = JSON.stringify(payload());
  return {
    isDirty: () => dirty,
    revision: () => `${instanceId}:${seq}`,
    upsertMany(candidates, now = Date.now()) {
      const groups = new Map();
      for (const row of [...cycles, ...candidates]) {
        if (!validCycle(row)) continue;
        const key = JSON.stringify([row.accountKey, row.poolKey, row.bucketId, row.window]);
        if (!groups.has(key)) groups.set(key, []);
        const group = groups.get(key);
        const index = group.findIndex(existing => sameCycle(existing, row));
        if (index < 0) group.push(row);
        else if (row.capturedAtMs >= group[index].capturedAtMs && !sameSummary(group[index], row)) group[index] = row;
      }
      const next = retain([...groups.values()].flat(), now);
      if (JSON.stringify(next) === JSON.stringify(cycles)) return false;
      cycles = next;
      dirty = true;
      seq++;
      return true;
    },
    persist() {
      if (!dirty) return false;
      if (readError) throw readError;
      const serialized = JSON.stringify(payload());
      const changed = serialized !== lastSavedJson;
      if (changed) atomicWriteJson(path, payload(), { pretty: false, mode: 0o600 });
      lastSavedJson = serialized;
      dirty = false;
      return changed;
    },
    exportAll() {
      return structuredClone(cycles);
    },
    query({ accountKey, window = 'weekly', now = Date.now() }) {
      const cutoff = now - (window === 'weekly' ? 1095 : 90) * 86400_000;
      return structuredClone(cycles.filter(row => row.accountKey === accountKey && row.window === window && row.resetTimeMs >= cutoff)
        .sort((left, right) => left.resetTimeMs - right.resetTimeMs || left.capturedAtMs - right.capturedAtMs));
    }
  };
}

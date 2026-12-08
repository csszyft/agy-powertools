import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import { atomicWriteJson } from './atomic-fs.mjs';

const valid = id => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(id);
const ttl = 24 * 60 * 60_000;
const quietPeriod = 750;
const terminal = new Set(['completed', 'aborted', 'timeout', 'failed', 'stale']);
const json = path => { try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return null; } };
const list = dir => { try { return readdirSync(dir).filter(name => name.endsWith('.json')); } catch (err) { if (err.code === 'ENOENT') return []; throw err; } };
const save = (path, value) => atomicWriteJson(path, value, { mode: 0o600, dirMode: 0o700 });
const runKey = run => `${run.sessionId}.${run.runId}`;
const workspace = (dataDir, conversationId) => join(dataDir, 'external-workers', 'wake', conversationId);
const makeMessage = claim => `External worker update [${claim.id}]: requested background workers have finished. Use external_worker_run with waitOnly: true to retrieve results for ${claim.runs.map(w => `${w.sessionId} (runId ${w.runId})`).join(', ')}.`;

export function recordWorkerWake(dataDir, record, mode) {
  const { sessionId, runId, status, parentConversationId: conversationId, updatedAt } = record;
  if (![sessionId, runId, conversationId].every(valid) || !['each', 'all'].includes(mode)) return;
  const row = { sessionId, runId, conversationId, status, mode, updatedAt, pid: record.pid };
  save(join(workspace(dataDir, conversationId), 'runs', runKey(row) + '.json'), row);
}

function withClaimLock(dir, fn) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const lock = join(dir, 'claim.lock');
  try { mkdirSync(lock, { mode: 0o700 }); }
  catch (err) { if (err.code === 'EEXIST') return null; throw err; }
  try { return fn(); } finally { try { rmdirSync(lock); } catch {} }
}

export function readWorkerWake(dataDir, conversationId, liveStatus, { now = Date.now() } = {}) {
  if (!valid(conversationId)) return null;
  const dir = workspace(dataDir, conversationId);
  const claimsDir = join(dir, 'claims');
  const active = liveStatus?.active || [];
  const recent = liveStatus?.recent || [];
  const consumed = new Set();
  const reconcile = [];
  for (const name of list(claimsDir)) {
    const claim = json(join(claimsDir, name));
    if (!claim || !valid(claim.id) || claim.conversationId !== conversationId || !Array.isArray(claim.runs)
        || !claim.runs.every(row => valid(row?.sessionId) && valid(row.runId))) continue;
    for (const row of claim.runs) consumed.add(runKey(row));
    if (claim.state === 'sending' && now - claim.createdAt <= ttl) reconcile.push({ id: claim.id, text: makeMessage(claim) });
  }
  const rows = [];
  const runsDir = join(dir, 'runs');
  for (const name of list(runsDir)) {
    const row = json(join(runsDir, name));
    if (!valid(row?.runId) || !valid(row.sessionId) || row.conversationId !== conversationId || consumed.has(runKey(row))
        || !['all', 'each'].includes(row.mode) || !Number.isFinite(row.updatedAt) || row.updatedAt > now || now - row.updatedAt > ttl) continue;
    const current = active.find(w => w.sessionId === row.sessionId && w.runId === row.runId);
    const finished = recent.find(w => w.sessionId === row.sessionId && w.runId === row.runId);
    if (current?.status === 'stale') row.status = 'stale';
    else if (row.status === 'running' && finished && terminal.has(finished.status)) row.status = finished.status;
    else if (row.status === 'running' && !current && Number.isSafeInteger(row.pid) && row.pid > 0) {
      try { process.kill(row.pid, 0); } catch (err) { if (err.code === 'ESRCH') row.status = 'stale'; }
    }
    rows.push(row);
  }
  rows.sort((a, b) => a.updatedAt - b.updatedAt || runKey(a).localeCompare(runKey(b)));
  const all = rows.filter(row => row.mode === 'all');
  const each = rows.find(row => row.mode === 'each' && terminal.has(row.status));
  const batch = each ? [each] : (all.length && all.every(row => terminal.has(row.status) && now - row.updatedAt >= quietPeriod) ? all.slice(0, 12) : []);
  const runs = batch.map(({ sessionId, runId }) => ({ sessionId, runId }));
  const signature = runs.length ? createHash('sha256').update(JSON.stringify(runs)).digest('hex') : '';
  return { signature, runs, reconcile: reconcile.slice(0, 12) };
}

export function claimWorkerWake(dataDir, conversationId, signature, getLiveStatus) {
  if (!valid(conversationId) || typeof signature !== 'string' || !/^[0-9a-f]{64}$/.test(signature)) return null;
  const dir = workspace(dataDir, conversationId);
  return withClaimLock(dir, () => {
    const candidate = readWorkerWake(dataDir, conversationId, getLiveStatus());
    if (candidate?.signature !== signature) return null;
    // Persist before dispatch. A lost response may lose a notification, but cannot replay it.
    const claim = { id: randomUUID(), conversationId, state: 'sending', createdAt: Date.now(), runs: candidate.runs };
    save(join(dir, 'claims', claim.id + '.json'), claim);
    return { id: claim.id, text: makeMessage(claim) };
  });
}

export function reconcileWorkerWake(dataDir, conversationId, id) {
  if (!valid(conversationId) || typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) return false;
  const dir = workspace(dataDir, conversationId);
  return Boolean(withClaimLock(dir, () => {
    const path = join(dir, 'claims', id + '.json');
    const claim = json(path);
    if (claim?.id !== id || claim.conversationId !== conversationId) return false;
    if (claim.state !== 'observed') save(path, { ...claim, state: 'observed', observedAt: Date.now() });
    return true;
  }));
}

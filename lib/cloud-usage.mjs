import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { knownModelName } from './database.mjs';
import { resolveRequestSpeed } from './dashboard.mjs';

const RETENTION_MS = 90 * 86_400_000;
const MAX_REQUESTS = 20_000;
const MAX_BATCH_SIZE = 200;
const EMPTY_REQUESTS = Object.freeze([]);

const text = (value, limit = 128) => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, limit)
  : '';
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;

export function parseCloudUsageBatch(batch, now = Date.now()) {
  const conversationId = batch?.conversationId;
  const accountEmail = text(batch?.accountEmail, 254).toLowerCase();
  if (typeof conversationId !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_~-]{0,127}$/.test(conversationId) ||
      !/^[^\s@]+@[^\s@]+$/.test(accountEmail) || !Array.isArray(batch.rows) || batch.rows.length > MAX_BATCH_SIZE) return [];
  const projectName = text(batch.projectName);
  const records = [];
  for (const row of batch.rows) {
    const timestampMs = row?.timestampMs;
    const stepIndex = row?.stepIndex;
    if (!Number.isSafeInteger(timestampMs) || timestampMs < now - RETENTION_MS || timestampMs > now + 86_400_000 ||
        !Number.isSafeInteger(stepIndex) || stepIndex < 0) continue;
    const inputTokens = count(row.inputTokens);
    const cacheReadTokens = count(row.cacheReadTokens);
    const outputTokens = count(row.outputTokens);
    if (!inputTokens && !cacheReadTokens && !outputTokens) continue;
    const modelEnum = count(row.modelEnum);
    const model = text(row.model) || knownModelName(modelEnum) || (modelEnum ? `MODEL_${modelEnum}` : '');
    if (!model) continue;
    const providerRequestId = text(row.providerRequestId, 256);
    const requestKey = providerRequestId ? ['request', providerRequestId] : ['step', stepIndex, timestampMs];
    const id = 'cloud:' + createHash('sha256').update(JSON.stringify([accountEmail, conversationId, requestKey])).digest('hex');
    const ttftMs = count(row.ttftMs) || null;
    const streamingMs = count(row.streamingMs) || null;
    const { isStreamed, ...speed } = resolveRequestSpeed({ outputTokens, ttftMs, streamingMs, durationMs: count(row.durationMs) || null });
    const totalInput = inputTokens + cacheReadTokens;
    records.push({
      id, source: 'cloud', conversationId, stepIndex, accountEmail, projectName, timestampMs, model,
      ...(modelEnum ? { modelEnum } : {}),
      ...(row.kind === 'checkpoint' ? { kind: 'checkpoint', role: 'checkpoint' } : {}),
      inputTokens, cacheReadTokens, outputTokens,
      cacheHitPercent: totalInput ? Number((cacheReadTokens / totalInput * 100).toFixed(1)) : null,
      thinkingTokens: count(row.thinkingTokens), responseTokens: count(row.responseTokens),
      ttftMs, streamingMs, ...speed,
      status: outputTokens ? 'success' : 'recorded', retryErrors: []
    });
  }
  return records;
}

export function createCloudUsageStore(dataDir) {
  const path = join(dataDir, 'cloud-usage.sqlite');
  let cache;
  return {
    record(batch, now = Date.now()) {
      const records = parseCloudUsageBatch(batch, now);
      if (!records.length) return 0;
      mkdirSync(dataDir, { recursive: true, mode: 0o700 });
      try {
        writeFileSync(path, '', { flag: 'wx', mode: 0o600 });
      } catch (error) {
        if (error.code !== 'EEXIST' || !lstatSync(path).isFile()) throw error;
      }
      const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
      const db = new DatabaseSync(path);
      try {
        db.exec(`PRAGMA busy_timeout = 1500;
          CREATE TABLE IF NOT EXISTS cloud_requests (id TEXT PRIMARY KEY, timestamp_ms INTEGER NOT NULL, data TEXT NOT NULL);
          CREATE INDEX IF NOT EXISTS cloud_requests_time ON cloud_requests (timestamp_ms);
          BEGIN IMMEDIATE;`);
        const insert = db.prepare('INSERT OR IGNORE INTO cloud_requests VALUES (?, ?, ?)');
        let added = 0;
        for (const row of records) added += Number(insert.run(row.id, row.timestampMs, JSON.stringify(row)).changes);
        if (added) {
          db.prepare('DELETE FROM cloud_requests WHERE timestamp_ms < ?').run(now - RETENTION_MS);
          db.prepare(`DELETE FROM cloud_requests WHERE id IN (
            SELECT id FROM cloud_requests ORDER BY timestamp_ms DESC, id DESC LIMIT -1 OFFSET ?
          )`).run(MAX_REQUESTS);
        }
        db.exec('COMMIT');
        if (added) cache = undefined;
        return added;
      } finally {
        db.close();
      }
    },
    requests(now = Date.now()) {
      try {
        const stat = lstatSync(path, { bigint: true });
        if (!stat.isFile()) return EMPTY_REQUESTS;
        const stamp = `${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
        if (cache?.stamp === stamp && now <= cache.expiresAt) return cache.rows;
        const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
        const db = new DatabaseSync(path, { readOnly: true });
        try {
          const rows = db.prepare('SELECT data FROM cloud_requests WHERE timestamp_ms >= ? ORDER BY timestamp_ms DESC, id DESC')
            .all(now - RETENTION_MS).map(row => JSON.parse(row.data));
          cache = { stamp, rows, expiresAt: rows.length ? rows.at(-1).timestampMs + RETENTION_MS : Infinity };
          return rows;
        } finally {
          db.close();
        }
      } catch {
        return EMPTY_REQUESTS;
      }
    }
  };
}

import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { closeSync, copyFileSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, openSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';

let DatabaseSync;
try {
  ({ DatabaseSync } = process.getBuiltinModule?.('node:sqlite')
    || (typeof import.meta?.url === 'string' && import.meta.url.startsWith('file:')
      ? createRequire(import.meta.url)('node:sqlite')
      : (typeof require === 'function' ? require('node:sqlite') : {})));
} catch { /* Fallback to legacy JSON cache if node:sqlite is unavailable. */ }

export const hasAnalyticsSqlite = typeof DatabaseSync === 'function';
export const DB_EVENTS_SQLITE_NAME = 'db-events-cache.sqlite';
export const DB_EVENTS_JSON_NAME = 'db-events-cache.json';
export const USAGE_ARCHIVE_SQLITE_NAME = 'usage-history-cache.sqlite';
export const USAGE_ARCHIVE_JSON_NAME = 'usage-history-cache.json';

const ARCHIVE_SQLITE_SCHEMA_VERSION = '1';
// DatabaseSync waits on the sidecar's main thread. A busy cache can wait for the next poll.
const BUSY_TIMEOUT = 'PRAGMA busy_timeout = 100;';
const SQLITE_PRAGMAS = BUSY_TIMEOUT + ' PRAGMA synchronous = NORMAL;';
export const SQLITE_ASYNC_CHUNK_ROWS = 5000;

export function getDbEventsSqlitePath(cacheDir) {
  return join(cacheDir, DB_EVENTS_SQLITE_NAME);
}

export function getDbEventsJsonPath(cacheDir) {
  return join(cacheDir, DB_EVENTS_JSON_NAME);
}

export function getUsageArchiveSqlitePath(cacheDir) {
  return join(cacheDir, USAGE_ARCHIVE_SQLITE_NAME);
}

export function getUsageArchiveJsonPath(cacheDir) {
  return join(cacheDir, USAGE_ARCHIVE_JSON_NAME);
}

export function sameCachedEvent(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const retryCount = a.retryErrors?.length || 0;
  if (
    a.id !== b.id ||
    a.conversationId !== b.conversationId ||
    a.stepIndex !== b.stepIndex ||
    a.turnStepIndexStart !== b.turnStepIndexStart ||
    a.projectName !== b.projectName ||
    a.projectPath !== b.projectPath ||
    a.source !== b.source ||
    a.timestampMs !== b.timestampMs ||
    a.model !== b.model ||
    a.responseModel !== b.responseModel ||
    a.responseModelFull !== b.responseModelFull ||
    a.apiProvider !== b.apiProvider ||
    a.serviceTier !== b.serviceTier ||
    a.modelEnum !== b.modelEnum ||
    a.role !== b.role ||
    a.kind !== b.kind ||
    a.inputTokens !== b.inputTokens ||
    a.cacheReadTokens !== b.cacheReadTokens ||
    a.outputTokens !== b.outputTokens ||
    a.thinkingTokens !== b.thinkingTokens ||
    a.responseTokens !== b.responseTokens ||
    a.cacheHitPercent !== b.cacheHitPercent ||
    a.ttftMs !== b.ttftMs ||
    a.streamingMs !== b.streamingMs ||
    a.durationMs !== b.durationMs ||
    a.tpsDurationMs !== b.tpsDurationMs ||
    a.tps !== b.tps ||
    a.wholeTps !== b.wholeTps ||
    a.tpsMode !== b.tpsMode ||
    a.status !== b.status ||
    a.error !== b.error ||
    a.retries !== b.retries ||
    a.accountEmail !== b.accountEmail ||
    a.externalEmailOverridden !== b.externalEmailOverridden ||
    a.unattributedExternal !== b.unattributedExternal ||
    a.acpLabel !== b.acpLabel ||
    a.deviceId !== b.deviceId ||
    retryCount !== (b.retryErrors?.length || 0)
  ) {
    return false;
  }
  for (let j = 0; j < retryCount; j++) {
    if (a.retryErrors[j] !== b.retryErrors[j]) return false;
  }
  return true;
}

export function backupLegacyJson(jsonPath) {
  if (!jsonPath || !existsSync(jsonPath)) return;
  try { renameSync(jsonPath, jsonPath + '.migrated.bak'); } catch {}
}

function ensureDbEventsSchema(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS cached_files (file_name TEXT PRIMARY KEY, stamp TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS cached_events (' +
      'file_name TEXT NOT NULL,' +
      'seq INTEGER NOT NULL,' +
      'event_id TEXT NOT NULL,' +
      'payload TEXT NOT NULL,' +
      'PRIMARY KEY (file_name, seq)' +
    ');'
  );
}

function ensureUsageArchiveSchema(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS archive_events (' +
      'conversation_id TEXT NOT NULL,' +
      'id TEXT NOT NULL,' +
      'timestamp_ms INTEGER NOT NULL,' +
      'source TEXT NOT NULL,' +
      'payload TEXT NOT NULL,' +
      'PRIMARY KEY (conversation_id, id)' +
    ');' +
    'CREATE INDEX IF NOT EXISTS idx_archive_events_ts ON archive_events(timestamp_ms DESC);'
  );
}

// Each diff is valid only for the snapshot it was computed against. Other sidecars
// and the SSH worker can commit to the same path between a read and a flush.
const revisions = new WeakMap();
const activeWrites = new Map();

function sameFile(stat, original, checkContent = true) {
  return stat && original && stat.dev === original.dev && stat.ino === original.ino &&
    (!checkContent || (stat.size === original.size && stat.mtimeNs === original.mtimeNs && stat.ctimeNs === original.ctimeNs));
}

function cacheStat(path) {
  const stat = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  if (stat && (!stat.isFile() || stat.nlink !== 1n)) throw new Error('Invalid analytics cache path');
  return stat;
}

function metadata(db) {
  try {
    const get = db.prepare('SELECT value FROM meta WHERE key = ?');
    return { version: get.get('version')?.value, revision: get.get('revision')?.value };
  } catch (err) {
    if (/no such (table|column)/i.test(err.message)) return {};
    throw err;
  }
}

function schemaStatus(actual, version) {
  if (actual == null) return 'corrupt';
  if (actual === String(version)) return 'ok';
  return /^\d+$/.test(actual) && Number(actual) < Number(version) ? 'older' : 'unsupported';
}

function changed() {
  return Object.assign(new Error('Analytics cache changed during refresh'), { code: 'CACHE_CHANGED' });
}

function isCorrupt(err) {
  const code = err?.errcode & 255;
  return code === 11 || code === 26 || /database disk image is malformed|file is not a database/i.test(err?.message);
}

function readSnapshot(path, version, read) {
  if (!hasAnalyticsSqlite) return { status: 'missing' };
  let db, stat, meta;
  function result(status, snapshot = { committedMap: new Map() }) {
    revisions.set(snapshot.committedMap, { status, stat, ...meta });
    return { status, ...snapshot };
  }
  try {
    stat = cacheStat(path);
    if (!stat) return { status: 'missing' };
    // A hot rollback journal left by a killed writer requires SQLite's own recovery.
    const readOnly = !existsSync(path + '-journal');
    db = new DatabaseSync(path, { readOnly });
    db.exec(BUSY_TIMEOUT + ' BEGIN;');
    meta = metadata(db);
    const status = schemaStatus(meta.version, version);
    if (status === 'unsupported') return { status };
    if (status !== 'ok') return result(status);
    return result('ok', read(db));
  } catch (err) {
    if (stat && (isCorrupt(err) || err instanceof SyntaxError || /no such (table|column)/i.test(err.message))) {
      return result('corrupt');
    }
    return { status: 'unavailable' };
  } finally {
    if (db) { try { db.close(); } catch {} }
  }
}

export function readDbEventsSqlite(path, version) {
  return readSnapshot(path, version, db => {
    const files = new Map();
    for (const row of db.prepare('SELECT file_name, stamp FROM cached_files').iterate()) {
      files.set(row.file_name, { stamp: row.stamp, events: [] });
    }
    for (const row of db.prepare('SELECT file_name, seq, payload FROM cached_events ORDER BY file_name, seq').iterate()) {
      const target = files.get(row.file_name);
      if (!target || row.seq !== target.events.length) throw new SyntaxError('Incomplete event cache');
      target.events.push(JSON.parse(row.payload));
    }
    return { files, committedMap: files };
  });
}

export function archiveRecordKey(record) {
  return `${record.conversationId}\0${record.id}`;
}

export function readUsageArchiveSqlite(path) {
  return readSnapshot(path, ARCHIVE_SQLITE_SCHEMA_VERSION, db => {
    const records = [];
    const committedMap = new Map();
    for (const row of db.prepare('SELECT conversation_id, id, payload FROM archive_events ORDER BY timestamp_ms DESC').iterate()) {
      let record;
      try { record = JSON.parse(row.payload); } catch { /* Remove just this row on the next diff. */ }
      if (record?.id !== row.id || record?.conversationId !== row.conversation_id || !Array.isArray(record.retryErrors)) {
        const invalid = { id: row.id, conversationId: row.conversation_id };
        committedMap.set(archiveRecordKey(invalid), invalid);
        continue;
      }
      records.push(record);
      committedMap.set(archiveRecordKey(record), record);
    }
    return { records, committedMap };
  });
}

function dbEventsDiff(entries, prev) {
  const committedMap = new Map();
  const upserts = [];
  const deletes = [];
  for (const [name, { stamp, events }] of entries) {
    const old = prev?.get(name);
    const changed = [];
    for (let seq = 0; seq < events.length; seq++) {
      if (!sameCachedEvent(old?.events[seq], events[seq])) changed.push(seq);
    }
    const truncate = old && old.events.length > events.length;
    if (changed.length || truncate || old?.stamp !== stamp) {
      upserts.push({ name, stamp, events, changed, truncate, stampChanged: old?.stamp !== stamp });
    }
    committedMap.set(name, { stamp, events: events.slice() });
  }
  if (prev) for (const name of prev.keys()) if (!committedMap.has(name)) deletes.push(name);
  return { committedMap, upserts, deletes, full: !prev };
}

function* applyDbEvents(db, diff) {
  const file = db.prepare('INSERT INTO cached_files(file_name, stamp) VALUES (?, ?) ON CONFLICT(file_name) DO UPDATE SET stamp = excluded.stamp');
  const event = db.prepare(
    'INSERT INTO cached_events(file_name, seq, event_id, payload) VALUES (?, ?, ?, ?) ' +
    'ON CONFLICT(file_name, seq) DO UPDATE SET event_id = excluded.event_id, payload = excluded.payload'
  );
  const remove = db.prepare('DELETE FROM cached_files WHERE file_name = ?');
  const truncate = db.prepare('DELETE FROM cached_events WHERE file_name = ? AND seq >= ?');
  for (const name of diff.deletes) {
    truncate.run(name, 0);
    remove.run(name);
  }
  let count = 0;
  for (const item of diff.upserts) {
    if (item.stampChanged) file.run(item.name, item.stamp);
    for (const seq of item.changed) {
      const record = item.events[seq];
      event.run(item.name, seq, record.id, JSON.stringify(record));
      if (++count % SQLITE_ASYNC_CHUNK_ROWS === 0) yield;
    }
    if (item.truncate) truncate.run(item.name, item.events.length);
  }
}

function archiveDiff(records, prev) {
  const committedMap = new Map();
  const upserts = [];
  const deletes = [];
  for (const record of records) {
    const key = archiveRecordKey(record);
    if (committedMap.has(key)) continue;
    committedMap.set(key, record);
    if (!sameCachedEvent(prev?.get(key), record)) upserts.push(record);
  }
  if (prev) for (const [key, record] of prev) if (!committedMap.has(key)) deletes.push(record);
  return { committedMap, upserts, deletes, full: !prev };
}

function* applyArchive(db, diff) {
  const upsert = db.prepare(
    'INSERT INTO archive_events(conversation_id, id, timestamp_ms, source, payload) VALUES (?, ?, ?, ?, ?) ' +
    'ON CONFLICT(conversation_id, id) DO UPDATE SET timestamp_ms = excluded.timestamp_ms, source = excluded.source, payload = excluded.payload'
  );
  const del = db.prepare('DELETE FROM archive_events WHERE conversation_id = ? AND id = ?');
  let count = 0;
  for (const r of diff.deletes) {
    del.run(r.conversationId, r.id);
    if (++count % SQLITE_ASYNC_CHUNK_ROWS === 0) yield;
  }
  for (const r of diff.upserts) {
    upsert.run(r.conversationId, r.id, r.timestampMs, r.source || 'app', JSON.stringify(r));
    if (++count % SQLITE_ASYNC_CHUNK_ROWS === 0) yield;
  }
}

const dbEventsStore = {
  read: readDbEventsSqlite, ensureSchema: ensureDbEventsSchema, diff: dbEventsDiff, apply: applyDbEvents,
  reset: 'DROP TABLE IF EXISTS cached_events; DROP TABLE IF EXISTS cached_files;'
};
const archiveStore = {
  read: readUsageArchiveSqlite, ensureSchema: ensureUsageArchiveSchema, diff: archiveDiff, apply: applyArchive,
  reset: 'DROP TABLE IF EXISTS archive_events;'
};

function removeIfStillEmpty(path, original) {
  if (!original?.isFile() || original.size !== 0n) return;
  try {
    const current = lstatSync(path, { bigint: true });
    if (current.dev === original.dev && current.ino === original.ino && current.size === 0n) {
      rmSync(path, { force: true });
    }
  } catch { /* Best effort. Startup also handles empty files. */ }
}

// Both synchronous and cooperative writers publish a single transaction. Yielding
// never commits a partial snapshot. Closing the iterator rolls back immediately.
function* transaction(path, store, version, diff, expected) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  let created;
  if (!expected) {
    const fd = openSync(path, 'wx', 0o600);
    try { created = fstatSync(fd, { bigint: true }); } finally { closeSync(fd); }
  } else if (!cacheStat(path)) throw changed();
  let db;
  let open = false;
  let committed = false;
  try {
    db = new DatabaseSync(path);
    db.exec(SQLITE_PRAGMAS + ' BEGIN IMMEDIATE;');
    open = true;
    const current = metadata(db);
    const stat = cacheStat(path);
    if (!sameFile(stat, expected?.stat ?? created, diff.full || !expected?.revision) ||
        current.version !== expected?.version || current.revision !== expected?.revision ||
        schemaStatus(current.version, version) === 'unsupported') throw changed();
    if (diff.full) {
      if (expected && expected.status !== 'ok' && stat.size) backupDatabase(path, expected.status);
      db.exec(store.reset + ' DROP TABLE IF EXISTS meta;');
    }
    store.ensureSchema(db);
    yield* store.apply(db, diff);
    const nextRevision = randomUUID();
    const setMeta = db.prepare('INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
    if (diff.full) setMeta.run('version', String(version));
    setMeta.run('revision', nextRevision);
    db.exec('COMMIT');
    open = false;
    committed = true;
    revisions.set(diff.committedMap, { status: 'ok', version: String(version), revision: nextRevision, stat: cacheStat(path) });
  } finally {
    if (open) { try { db.exec('ROLLBACK'); } catch {} }
    if (db) { try { db.close(); } catch {} }
    if (!committed) removeIfStillEmpty(path, created);
  }
}

function backupDatabase(path, status) {
  copyFileSync(path, `${path}.${randomUUID()}.${status}.bak`, constants.COPYFILE_EXCL);
}

function publishRepair(path, temp, expected, committedMap) {
  // Malformed files cannot provide a SQLite write lock. Serialize only publication,
  // then check the original again after the potentially long cooperative rebuild.
  const lockPath = path + '.repair';
  cacheStat(lockPath);
  // SQLite releases this lock on process exit, even after a crash. Keep the
  // empty lock file so all contenders always open the same inode.
  const lock = new DatabaseSync(lockPath);
  try {
    lock.exec(BUSY_TIMEOUT + ' BEGIN IMMEDIATE;');
    const stat = cacheStat(path);
    if (!sameFile(stat, expected.stat)) throw changed();
    const journal = path + '-journal';
    const oldJournal = cacheStat(journal);
    if (oldJournal?.size || existsSync(path + '-wal')) throw changed();
    backupDatabase(path, 'corrupt');
    if (!sameFile(cacheStat(path), expected.stat) || cacheStat(journal)?.size || existsSync(path + '-wal')) throw changed();
    renameSync(temp, path);
    removeIfStillEmpty(journal, oldJournal);
    revisions.get(committedMap).stat = cacheStat(path);
  } finally { lock.close(); }
}

function* writeSnapshot(path, store, version, rows, prev, { fullReplace = false, createOnly = false } = {}) {
  if (!hasAnalyticsSqlite) return { wrote: false, committedMap: prev };
  let expected = revisions.get(prev);
  if (!expected && !createOnly && existsSync(path)) {
    const loaded = store.read(path, version);
    if (!['older', 'corrupt'].includes(loaded.status)) throw changed();
    expected = revisions.get(loaded.committedMap);
  }
  const diff = store.diff(rows, fullReplace || expected?.status !== 'ok' ? null : prev);
  if (!diff.full && !diff.upserts.length && !diff.deletes.length) {
    return { wrote: false, committedMap: prev };
  }
  try {
    yield* transaction(path, store, version, diff, expected);
  } catch (err) {
    if (!isCorrupt(err) || expected?.status !== 'corrupt') throw err;
    const temp = path + '.' + randomUUID() + '.tmp';
    try {
      yield* transaction(temp, store, version, diff, null);
      publishRepair(path, temp, expected, diff.committedMap);
    } finally {
      try { rmSync(temp, { force: true }); } catch {}
    }
  }
  return { wrote: true, committedMap: diff.committedMap };
}

export function cancelAllAnalyticsSqliteWrites() {
  for (const path of activeWrites.keys()) cancelAnalyticsSqliteWrite(path);
}

export function cancelAnalyticsSqliteWrite(path) {
  const pending = activeWrites.get(path);
  if (!pending) return;
  activeWrites.delete(path);
  pending.return();
}

function writeSync(path, ...args) {
  cancelAnalyticsSqliteWrite(path);
  const writer = writeSnapshot(path, ...args);
  let step = writer.next();
  while (!step.done) step = writer.next();
  return step.value;
}

async function writeAsync(path, store, version, rows, prev, options = {}) {
  cancelAnalyticsSqliteWrite(path);
  // Reserve a new file exclusively even if another process wins the first turn.
  const writer = writeSnapshot(path, store, version, rows, prev, { ...options, createOnly: !existsSync(path) });
  activeWrites.set(path, writer);
  try {
    while (true) {
      await new Promise(resolve => setImmediate(resolve));
      if (activeWrites.get(path) !== writer || options.shouldAbort?.()) {
        return { wrote: false, aborted: true, committedMap: prev };
      }
      const step = writer.next();
      if (step.done) return { ...step.value, aborted: false };
    }
  } finally {
    if (activeWrites.get(path) === writer) activeWrites.delete(path);
    writer.return();
  }
}

export function writeDbEventsSqliteSync(path, version, entries, prev, options) {
  return writeSync(path, dbEventsStore, version, entries, prev, options);
}

export function writeDbEventsSqliteAsync(path, version, entries, prev, options) {
  return writeAsync(path, dbEventsStore, version, entries, prev, options);
}

export function writeUsageArchiveSqliteSync(path, records, prev, options) {
  try {
    return writeSync(path, archiveStore, ARCHIVE_SQLITE_SCHEMA_VERSION, records, prev, options);
  } catch (err) {
    // A competing migration may have committed deleted conversations that the
    // original JSON never contained. Prefer its values when keys overlap.
    if (!options?.mergeOnConflict || (!options.fullReplace && revisions.get(prev)?.status === 'ok') ||
        !['EEXIST', 'CACHE_CHANGED'].includes(err.code)) throw err;
    const latest = readUsageArchiveSqlite(path);
    if (latest.status !== 'ok') throw err;
    const merged = latest.records.concat(records.filter(r => !latest.committedMap.has(archiveRecordKey(r))));
    const result = writeSync(path, archiveStore, ARCHIVE_SQLITE_SCHEMA_VERSION, merged, latest.committedMap);
    return { ...result, merged: true };
  }
}

export function writeUsageArchiveSqliteAsync(path, records, prev, options) {
  return writeAsync(path, archiveStore, ARCHIVE_SQLITE_SCHEMA_VERSION, records, prev, options);
}

import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const held = new Set();

// SQLite 的写事务提供有界等待和进程退出后的锁回收；数据库不存会话内容。
export function withWorkerStatusLock(dataDir, action) {
  const dir = resolve(dataDir, 'external-workers');
  if (held.has(dir)) return action();
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(dir, 'live-status-lock.sqlite'));
  try {
    db.exec('PRAGMA busy_timeout = 1500; BEGIN IMMEDIATE');
    held.add(dir);
    return action();
  } finally {
    held.delete(dir);
    db.close();
  }
}

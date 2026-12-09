import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { atomicWriteJson } from './atomic-fs.mjs';

export const COMPOSER_DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const COMPOSER_DRAFT_MAX_ENTRIES = 30;
export const COMPOSER_DRAFT_MAX_CHARS = 65536;
const COMPOSER_DRAFT_SCOPE_RE = /^(?:conv:[a-zA-Z0-9_-]{1,128}|path:\/[^\s\0]{0,160}|root)$/;
const READ_ERROR = Object.freeze({ ok: false, code: 'read-failed', error: '无法读取草稿缓存' });
const WRITE_ERROR = Object.freeze({ ok: false, code: 'write-failed', error: '无法写入草稿缓存' });

export function normalizeDraftScopeKey(raw) {
  const clean = typeof raw === 'string' ? raw.trim() : '';
  return COMPOSER_DRAFT_SCOPE_RE.test(clean) ? clean : '';
}

export function normalizeDraftText(raw) {
  if (typeof raw !== 'string') return '';
  const normalized = raw.replace(/\r\n?/g, '\n');
  return normalized.trim() ? normalized : '';
}

export function pruneComposerDrafts(
  raw,
  {
    nowMs = Date.now(),
    ttlMs = COMPOSER_DRAFT_TTL_MS,
    maxEntries = COMPOSER_DRAFT_MAX_ENTRIES,
    maxChars = COMPOSER_DRAFT_MAX_CHARS
  } = {}
) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const source = raw.drafts && typeof raw.drafts === 'object' && !Array.isArray(raw.drafts) ? raw.drafts : raw;
  const entries = [];
  for (const [rawKey, item] of Object.entries(source)) {
    const scopeKey = normalizeDraftScopeKey(rawKey);
    if (!scopeKey || !item || typeof item !== 'object') continue;
    const text = normalizeDraftText(item.text);
    if (!text || text.length > maxChars) continue;
    const atMs = Number(item.atMs);
    if (!Number.isFinite(atMs) || atMs <= 0) continue;
    if (nowMs - atMs > ttlMs) continue;
    entries.push([scopeKey, { text, atMs }]);
  }
  entries.sort((a, b) => b[1].atMs - a[1].atMs);
  const limited = entries.slice(0, Math.max(1, maxEntries));
  return Object.fromEntries(limited);
}

export function createComposerDraftsStore(
  dataDir = join(homedir(), '.gemini', 'antigravity', 'plugin_data', 'agy-powertools'),
  {
    now = () => Date.now(),
    ttlMs = COMPOSER_DRAFT_TTL_MS,
    maxEntries = COMPOSER_DRAFT_MAX_ENTRIES,
    maxChars = COMPOSER_DRAFT_MAX_CHARS
  } = {}
) {
  const draftsFile = join(dataDir, 'composer-drafts.json');

  function readDrafts() {
    try {
      const parsed = JSON.parse(readFileSync(draftsFile, 'utf8'));
      return pruneComposerDrafts(parsed, { nowMs: now(), ttlMs, maxEntries, maxChars });
    } catch (error) {
      if (error.code === 'ENOENT' || error instanceof SyntaxError) return {};
      return null;
    }
  }

  function writeDrafts(drafts) {
    try {
      atomicWriteJson(draftsFile, { version: 1, drafts }, { mode: 0o600, dirMode: 0o700 });
      return { ok: true, drafts };
    } catch {
      return WRITE_ERROR;
    }
  }

  function list() {
    return readDrafts() ?? {};
  }

  function remove(rawScopeKey) {
    const scopeKey = normalizeDraftScopeKey(rawScopeKey);
    if (!scopeKey) return { ok: false, code: 'invalid-scope', error: '草稿作用域无效' };
    const drafts = readDrafts();
    if (!drafts) return READ_ERROR;
    if (!Object.hasOwn(drafts, scopeKey)) return { ok: true, removed: false, drafts };
    delete drafts[scopeKey];
    const saved = writeDrafts(drafts);
    return saved.ok ? { ok: true, removed: true, drafts: saved.drafts } : saved;
  }

  function set(rawScopeKey, rawText, rawAtMs) {
    const scopeKey = normalizeDraftScopeKey(rawScopeKey);
    if (!scopeKey) return { ok: false, code: 'invalid-scope', error: '草稿作用域无效' };
    const text = normalizeDraftText(rawText);
    if (!text) return remove(scopeKey);
    if (text.length > maxChars) {
      return { ok: false, code: 'too-large', error: `草稿长度超过上限（${maxChars} 字符）` };
    }
    const drafts = readDrafts();
    if (!drafts) return READ_ERROR;
    const nowMs = now();
    const candidateAtMs = Number(rawAtMs);
    const atMs = Number.isFinite(candidateAtMs) && candidateAtMs > 0 ? Math.min(candidateAtMs, nowMs + 60_000) : nowMs;
    const existing = drafts[scopeKey];
    if (existing && existing.text === text && existing.atMs >= atMs) {
      return { ok: true, unchanged: true, drafts };
    }
    drafts[scopeKey] = { text, atMs };
    const pruned = pruneComposerDrafts(drafts, { nowMs, ttlMs, maxEntries, maxChars });
    const saved = writeDrafts(pruned);
    return saved.ok ? { ok: true, scopeKey, entry: pruned[scopeKey] || null, drafts: saved.drafts } : saved;
  }

  return {
    filePath: draftsFile,
    list,
    set,
    remove
  };
}

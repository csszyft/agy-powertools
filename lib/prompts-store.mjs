import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { atomicWriteJson } from './atomic-fs.mjs';
import { listPromptGroups, normalizePromptInput } from './prompts-helpers.mjs';

const PROMPT_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const READ_ERROR = Object.freeze({ ok: false, code: 'read-failed', error: '无法读取提示词库' });

function promptItems(raw) {
  if (Array.isArray(raw)) return raw;
  return Array.isArray(raw?.prompts) ? raw.prompts : null;
}

function cleanPromptId(id) {
  const clean = typeof id === 'string' ? id.trim() : '';
  return PROMPT_ID_RE.test(clean) ? clean : '';
}

function generatePromptId(ids) {
  let id;
  do {
    id = `pm_${randomBytes(6).toString('hex')}`;
  } while (ids.has(id));
  return id;
}

function nonNegativeInteger(value, fallback = 0) {
  return Number.isSafeInteger(value) && value >= 0 ? value : fallback;
}

function promptRecord(id, value, metadata = {}, fallbackCreatedAt = 0) {
  const createdAt = nonNegativeInteger(metadata.createdAt, fallbackCreatedAt);
  return {
    id,
    ...value,
    createdAt,
    updatedAt: nonNegativeInteger(metadata.updatedAt, createdAt),
    lastUsedAt: nonNegativeInteger(metadata.lastUsedAt),
    useCount: nonNegativeInteger(metadata.useCount)
  };
}

function resultWithPrompts(prompts, result) {
  return { ok: true, ...result, prompts, groups: listPromptGroups(prompts) };
}

function promptError(code, error) {
  return { ok: false, code, error };
}

export function createPromptsStore(
  dataDir = join(homedir(), '.gemini', 'antigravity', 'plugin_data', 'agy-powertools'),
  { maxPrompts = 500 } = {}
) {
  const promptsFile = join(dataDir, 'prompts.json');

  function readPrompts({ allowPartial = false } = {}) {
    let records;
    try {
      // Accept a UTF-8 BOM, but never rewrite undecodable bytes as replacement characters.
      const text = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(promptsFile));
      records = promptItems(JSON.parse(text));
      if (!records) return null;
    } catch (error) {
      return error.code === 'ENOENT' ? [] : null;
    }

    const prompts = [];
    const ids = new Set();
    const names = new Set();
    for (const item of records) {
      if (prompts.length >= maxPrompts) break;
      const id = cleanPromptId(item?.id);
      if (!id || ids.has(id)) continue;
      const normalized = normalizePromptInput(item);
      if (!normalized.ok) continue;
      const name = normalized.value.name.toLowerCase();
      if (names.has(name)) continue;
      ids.add(id);
      names.add(name);
      prompts.push(promptRecord(id, normalized.value, item));
    }
    if (!allowPartial && maxPrompts > 0 && prompts.length !== records.length) return null;
    return prompts;
  }

  function save(prompts, result) {
    try {
      atomicWriteJson(promptsFile, { version: 1, prompts }, { mode: 0o600, dirMode: 0o700 });
    } catch {
      return promptError('write-failed', '无法写入提示词库');
    }
    return resultWithPrompts(prompts, result);
  }

  function list() {
    return readPrompts({ allowPartial: true }) ?? [];
  }

  function hasName(prompts, name, exceptId) {
    const key = name.toLowerCase();
    return prompts.some(prompt => prompt.id !== exceptId && prompt.name.toLowerCase() === key);
  }

  function create(input) {
    const normalized = normalizePromptInput(input);
    if (!normalized.ok) return normalized;
    const prompts = readPrompts();
    if (!prompts) return READ_ERROR;
    if (hasName(prompts, normalized.value.name)) return promptError('duplicate-name', '已存在同名 Prompt');
    if (prompts.length >= maxPrompts) return promptError('max-prompts', `最多可保存 ${maxPrompts} 个提示词`);
    const prompt = promptRecord(generatePromptId(new Set(prompts.map(item => item.id))), normalized.value, {}, Date.now());
    prompts.push(prompt);
    return save(prompts, { prompt });
  }

  function change(id, changePrompt) {
    const cleanId = cleanPromptId(id);
    if (!cleanId) return promptError('invalid-id', '提示词 ID 无效');
    const prompts = readPrompts();
    if (!prompts) return READ_ERROR;
    const index = prompts.findIndex(prompt => prompt.id === cleanId);
    if (index < 0) return promptError('not-found', '提示词不存在或已被删除');
    const result = changePrompt(prompts[index], prompts);
    if (!result.ok) return result;
    prompts[index] = result.prompt;
    return save(prompts, { prompt: result.prompt });
  }

  function update(id, patch) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      return promptError('invalid-input', '提示词更新内容无效');
    }
    return change(id, (existing, prompts) => {
      const normalized = normalizePromptInput({
        name: patch.name === undefined ? existing.name : patch.name,
        group: patch.group === undefined ? existing.group : patch.group,
        content: patch.content === undefined ? existing.content : patch.content
      });
      if (!normalized.ok) return normalized;
      if (hasName(prompts, normalized.value.name, existing.id)) {
        return promptError('duplicate-name', '已存在同名 Prompt');
      }
      return { ok: true, prompt: { ...existing, ...normalized.value, updatedAt: Date.now() } };
    });
  }

  function remove(id) {
    const cleanId = cleanPromptId(id);
    if (!cleanId) return promptError('invalid-id', '提示词 ID 无效');
    const prompts = readPrompts();
    if (!prompts) return READ_ERROR;
    const next = prompts.filter(prompt => prompt.id !== cleanId);
    return next.length === prompts.length
      ? resultWithPrompts(prompts, { removed: false })
      : save(next, { removed: true });
  }

  function touchUsed(id) {
    return change(id, existing => ({
      ok: true,
      prompt: {
        ...existing,
        lastUsedAt: Date.now(),
        useCount: Math.min(Number.MAX_SAFE_INTEGER, existing.useCount + 1)
      }
    }));
  }

  function importPrompts(rawPrompts, { mode = 'merge' } = {}) {
    const items = promptItems(rawPrompts);
    if (!items) return promptError('invalid-import', '导入失败：JSON 格式无效');
    if (mode !== 'merge' && mode !== 'replace') return promptError('invalid-mode', '提示词导入模式无效');

    const prompts = mode === 'merge' ? readPrompts() : [];
    if (!prompts) return READ_ERROR;
    const initialCount = prompts.length;
    const ids = new Set(prompts.map(prompt => prompt.id));
    const names = new Set(prompts.map(prompt => prompt.name.toLowerCase()));
    const now = Date.now();
    for (const item of items) {
      if (prompts.length >= maxPrompts) break;
      const normalized = normalizePromptInput(item);
      if (!normalized.ok) continue;
      const name = normalized.value.name.toLowerCase();
      if (names.has(name)) continue;
      const suppliedId = cleanPromptId(item.id);
      const id = suppliedId && !ids.has(suppliedId) ? suppliedId : generatePromptId(ids);
      ids.add(id);
      names.add(name);
      prompts.push(promptRecord(id, normalized.value, item, now));
    }
    const imported = prompts.length - initialCount;
    const result = { imported, skipped: items.length - imported };
    return imported || mode === 'replace' ? save(prompts, result) : resultWithPrompts(prompts, result);
  }

  return { list, groups: () => listPromptGroups(list()), create, update, remove, touchUsed, importPrompts };
}

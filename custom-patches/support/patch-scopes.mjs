import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyAnchorEdits } from '../lib/patch-utils.mjs';

export const superseded = reason => ({ status: 'superseded', reason });
export const missing = anchor => ({ status: 'skipped', reason: `${anchor}-anchor-not-found`, anchor });

// Patch only a single, uniquely anchored section; a failed inner edit must fail its entire file and module.
export function editScope(text, name, scope, edit) {
  let detail;
  const outer = applyAnchorEdits(text, { edits: [[name, scope, block => {
    detail = edit(block);
    return detail.status === 'applied' ? detail.text : block;
  }]] });
  if (outer.status !== 'applied') return outer;
  return detail.status === 'applied' ? outer : detail;
}

export function sequence(text, ...steps) {
  let unchanged = { status: 'already-present' };
  let updated = false;
  for (const step of steps) {
    const result = step(text);
    if (result.status === 'applied') { text = result.text; updated = true; }
    else if (result.status === 'superseded') unchanged = result;
    else if (result.status !== 'already-present') return result;
  }
  return updated ? { status: 'applied', text } : unchanged;
}

export function absentSupport(dir, files) {
  return files.flatMap(file => {
    const src = fileURLToPath(new URL(file, import.meta.url));
    const path = join(dir, 'lib', file);
    if (!existsSync(path)) return [[`lib/${file}`, src]];
    if (!lstatSync(path).isFile()) throw new Error(`Invalid native support file: lib/${file}`);
    // 已有文件与本补丁辅助源字节一致时仍交由 applyModule 登记，确保重复 --apply 也能刷新安装回执
    return readFileSync(path).equals(readFileSync(src)) ? [[`lib/${file}`, src]] : [];
  });
}

export function workerRunSchema(text) {
  return /^    name: ['"]external_worker_run['"],[\s\S]*?^      additionalProperties: false/m.exec(text)?.[0] || '';
}

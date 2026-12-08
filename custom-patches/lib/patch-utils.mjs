import { chmodSync, existsSync, lstatSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { basename, dirname, join, relative, isAbsolute } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

export function atomicWrite(path, bytes) {
  const tmp = `${path}.${randomUUID()}.tmp`;
  try {
    const mode = existsSync(path) ? lstatSync(path).mode & 0o777 : 0o644;
    writeFileSync(tmp, bytes, { flag: 'wx', mode });
    chmodSync(tmp, mode);
    renameSync(tmp, path);
  } finally { rmSync(tmp, { force: true }); }
}

function planEdit(filePath, mutator) {
  if (!existsSync(filePath)) return { status: 'skipped', reason: 'file-anchor-not-found' };
  if (!lstatSync(filePath).isFile()) throw new Error('目标不是普通文件');
  const raw = readFileSync(filePath, 'utf8');
  const result = mutator(raw.replace(/\r\n/g, '\n'));
  if (result.status !== 'applied') return result;
  const output = raw.includes('\r\n') ? result.text.replace(/\n/g, '\r\n') : result.text;
  return raw === output ? { status: 'already-present' } : { status: 'applied', output };
}

export function applyEdit(filePath, mutator) {
  const result = applyModule(realpathSync(dirname(filePath)), [[basename(filePath), mutator]]);
  const { file, ...detail } = result.files[0];
  return detail;
}

export function applyAnchorEdits(text, { marker, edits }) {
  if (marker && text.includes(marker)) return { status: 'already-present' };
  for (const [name, anchor, replacement] of edits) {
    const pattern = typeof anchor === 'string'
      ? new RegExp(anchor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')
      : new RegExp(anchor.source, anchor.global ? anchor.flags : anchor.flags + 'g');
    const matches = [...text.matchAll(pattern)];
    if (matches.length !== 1) return { status: 'skipped', reason: `${name}-anchor-${matches.length ? 'ambiguous' : 'not-found'}`, anchor: name };
    text = text.replace(pattern, typeof replacement === 'function' ? replacement : () => replacement);
  }
  return { status: 'applied', text };
}

function checkJavaScript(path, bytes) {
  const ext = /\.[cm]?js$/i.exec(path)?.[0];
  if (!ext) return false;
  // 同目录、同后缀保留 .js 的 package.json 模块规则。只检查候选字节，不执行脚本。
  const candidate = join(dirname(path), `.agy-node-check-${randomUUID()}${ext}`);
  try {
    writeFileSync(candidate, bytes, { flag: 'wx' });
    execFileSync(process.execPath, ['--check', candidate], {
      stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, timeout: 10_000,
      env: { ...process.env, NODE_OPTIONS: '' }
    });
    return true;
  } catch (err) {
    const diagnostic = String(err.stderr || '').split(/\r?\n/).find(line => line.startsWith('SyntaxError:')) || err.message.replaceAll(candidate, path);
    throw Object.assign(new Error('Node.js 语法检查失败'), { anchor: 'node-check', diagnostic });
  } finally {
    rmSync(candidate, { force: true });
  }
}

function localPath(root, file) {
  const path = join(root, file);
  const rel = relative(root, path);
  if (!rel || rel.startsWith('..') || isAbsolute(rel) || realpathSync(dirname(path)) !== dirname(path)) throw new Error(`非法路径: ${file}`);
  return path;
}

// 先预检模块的所有锚点和辅助文件，再提交；锚点漂移不会留下半套补丁。
export function applyModule(targetDir, specs, support = [], { write = atomicWrite } = {}) {
  const files = [];
  const plans = [];
  for (const [file, mutator] of specs) {
    try {
      const path = localPath(targetDir, file);
      const { output, ...result } = planEdit(path, mutator);
      files.push({ file, ...result });
      if (output !== undefined) plans.push({ path, output, file });
    } catch (err) { files.push({ file, status: 'error', reason: err.message }); }
  }
  const copies = [];
  for (const [file, src] of support) {
    try {
      const path = localPath(targetDir, file);
      const bytes = readFileSync(src);
      const exists = existsSync(path);
      if (exists && (!lstatSync(path).isFile() || !readFileSync(path).equals(bytes))) throw new Error('辅助文件同名且内容不同');
      files.push({ file, status: exists ? 'already-present' : 'applied' });
      copies.push({ path, file, src, exists });
    } catch (err) { files.push({ file, status: 'error', reason: err.message }); }
  }
  const failed = files.some(f => ['error', 'skipped'].includes(f.status));
  const changedFiles = [], addedFiles = [], checkedFiles = [];
  const markError = (file, err) => Object.assign(files.find(f => f.file === file), {
    status: 'error', reason: err.message,
    ...(err.anchor && { anchor: err.anchor }), ...(err.diagnostic && { diagnostic: err.diagnostic })
  });
  if (!failed) {
    const pending = [...copies.filter(c => !c.exists), ...plans];
    const backups = [], attempted = [];
    let current;
    try {
      for (const plan of pending) {
        current = plan;
        backups.push({ ...plan, original: 'src' in plan ? null : readFileSync(plan.path),
          bytes: 'src' in plan ? readFileSync(plan.src) : plan.output });
      }
      for (const plan of backups) {
        current = plan;
        if (checkJavaScript(plan.path, plan.bytes)) checkedFiles.push(plan.file);
      }
      for (const plan of backups) {
        current = plan;
        attempted.push(plan);
        write(plan.path, plan.bytes);
        changedFiles.push(plan.file);
      }
      addedFiles.push(...copies.map(c => c.file));
    } catch (err) {
      markError(current.file, err);
      for (const { file, path, original } of attempted.reverse()) {
        try {
          if (original === null) rmSync(path, { force: true });
          else if (!existsSync(path) || !readFileSync(path).equals(original)) atomicWrite(path, original);
        } catch (rollbackError) {
          Object.assign(files.find(f => f.file === file), { status: 'error', reason: `回滚失败: ${rollbackError.message}` });
        }
      }
      changedFiles.length = 0;
    }
  }
  for (const f of files) if (f.status === 'applied' && !changedFiles.includes(f.file)) f.status = 'not-written';
  const status = files.some(f => f.status === 'error') ? 'error'
    : failed ? 'skipped' : changedFiles.length ? 'applied'
    : files.length && files.every(f => f.status === 'superseded') ? 'superseded' : 'already-present';
  return { status, files, changedFiles, addedFiles, checkedFiles };
}

export function refreshReceipt(receipt, dir, addedFiles = []) {
  const entries = new Map(receipt.files.map(file => [file.path, file]));
  for (const path of addedFiles) if (!entries.has(path)) entries.set(path, { path });
  receipt.files = Array.from(entries, ([path, entry]) => {
    const fp = localPath(dir, path);
    if (!lstatSync(fp).isFile()) throw new Error(`回执目标不是普通文件: ${path}`);
    return { ...entry, sha256: createHash('sha256').update(readFileSync(fp)).digest('hex') };
  });
  if (Array.isArray(receipt.optionalFiles)) {
    const byPath = new Map(receipt.files.map(file => [file.path, file.sha256]));
    receipt.optionalFiles = receipt.optionalFiles.map(file =>
      byPath.has(file.path) ? { ...file, sha256: byPath.get(file.path) } : file
    );
  }
}

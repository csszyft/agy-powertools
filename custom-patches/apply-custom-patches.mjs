import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { atomicWrite, refreshReceipt } from './lib/patch-utils.mjs';
export { refreshReceipt };

const here = dirname(fileURLToPath(import.meta.url));
const statuses = ['applied', 'already-present', 'superseded', 'skipped', 'error'];

async function run(targetDir, version) {
  const dir = realpathSync(targetDir);
  const results = {}, needsAdaptation = [], added = new Set();
  const summary = Object.fromEntries(statuses.map(status => [status, 0]));
  const patchDir = join(here, 'patches');
  for (const name of readdirSync(patchDir).filter(name => /^\d+-.*\.mjs$/.test(name)).sort((a,b) => a.localeCompare(b, 'en', { numeric: true }))) {
    let result;
    try {
      const mod = await import(pathToFileURL(join(patchDir, name)).href);
      result = await mod.apply(dir);
      if (!statuses.includes(result.status)) throw new Error('无效补丁状态');
    } catch (err) { result = { status: 'error', reason: err.message }; }
    for (const file of result.addedFiles || []) added.add(file);
    if (['skipped', 'error'].includes(result.status)) {
      for (const detail of result.files?.filter(f => ['skipped', 'error'].includes(f.status)) || [result]) {
        needsAdaptation.push({ module: name, file: detail.file ?? null, anchor: detail.anchor ?? (detail.reason === 'file-anchor-not-found' ? 'file' : null), reason: detail.reason,
          ...(detail.diagnostic && { diagnostic: detail.diagnostic }) });
      }
    }
    summary[result.status]++;
    results[name] = result;
  }
  return { at: new Date().toISOString(), version, targetDir: dir, summary, needsAdaptation, addedFiles: [...added], results };
}

function writeReport(report, dataDir = '') {
  const dstDir = dataDir ? join(dataDir, 'custom-patches') : here;
  atomicWrite(join(dstDir, 'last-patch-report.json'), JSON.stringify(report, null, 2) + '\n');
}

export async function applyCustomPatches(targetDir, { version = '', dataDir = '', dryRun = false } = {}) {
  const sandbox = dryRun ? mkdtempSync(join(tmpdir(), 'agy-patch-dryrun-')) : null;
  try {
    const workDir = sandbox ? join(sandbox, 'plugin') : targetDir;
    if (sandbox) cpSync(targetDir, workDir, { recursive: true, verbatimSymlinks: true });
    const report = await run(workDir, version);
    if (sandbox) report.targetDir = realpathSync(targetDir);
    if (!dryRun) {
      try { writeReport(report, dataDir); } catch (err) { console.warn('[agy-custom-patches] 无法写报告:', err.message); }
    }
    return report;
  } finally {
    if (sandbox) rmSync(sandbox, { recursive: true, force: true });
  }
}

async function cli() {
  const [mode, target, ...rest] = process.argv.slice(2);
  if (!['--dry-run', '--apply'].includes(mode) || !target || rest.length) throw new Error('用法: node apply-custom-patches.mjs --dry-run|--apply <pluginDir>');
  const source = realpathSync(resolve(target));
  const version = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8')).version;
  const sandbox = mode === '--dry-run' ? mkdtempSync(join(tmpdir(), 'agy-patch-preview-')) : null;
  try {
    const dir = sandbox ? join(sandbox, 'plugin') : source;
    if (sandbox) cpSync(source, dir, { recursive: true, verbatimSymlinks: true });
    const report = await run(dir, version);
    report.targetDir = source;
    report.mode = mode.slice(2);
    const receiptPath = join(dir, '.agy-install.json');
    if (!sandbox && !report.summary.error && existsSync(receiptPath)) {
      const raw = readFileSync(receiptPath, 'utf8');
      const receipt = JSON.parse(raw);
      const before = JSON.stringify(receipt);
      refreshReceipt(receipt, dir, report.addedFiles);
      if (JSON.stringify(receipt) !== before) atomicWrite(receiptPath, JSON.stringify(receipt, null, 2) + '\n');
    }
    if (!sandbox) {
      writeReport(report);
    }
    console.log(JSON.stringify(report, null, 2));
    if (report.needsAdaptation.length) process.exitCode = 1;
  } finally { if (sandbox) rmSync(sandbox, { recursive: true, force: true }); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  cli().catch(err => { console.error(err.message); process.exitCode = 1; });
}

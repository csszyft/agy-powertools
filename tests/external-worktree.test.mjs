import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync
} from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import {
  DEFAULT_DIFF_MAX_CHARS,
  DEFAULT_GIT_CMD_TIMEOUT_MS,
  PATCH_MAX_BUFFER_BYTES,
  SAFE_SESSION_ID_RE,
  WORKTREE_BRANCH_PREFIX,
  assertContainedWorktreePath,
  canonicalizePath,
  createWorkerWorktree,
  detectGitContext,
  discardWorkerWorktree,
  inspectWorkerWorktreeDiff,
  isPathInsideRoot,
  mergeWorkerWorktree,
  pruneStaleWorkerWorktrees,
  removeDirectoryPrimitives
} from '../lib/external-worktree.mjs';
import { createExternalAgentService, worktreesDirPath } from '../lib/external-agent.mjs';
import { recordOwnerClaim } from '../lib/external-wakeup.mjs';
import { createExternalAgentMcpServer, TOOLS as EXTERNAL_MCP_TOOLS } from '../scripts/external-agent-mcp.mjs';
import { atomicJson, installPlugin, installationPaths, uninstallPlugin } from '../lib/lifecycle.mjs';
import { collectPackage, validatePackage } from '../lib/package.mjs';

const execFileAsync = promisify(execFile);
const repoRoot = path.resolve('.');
const isWin = process.platform === 'win32';

async function git(args, cwd, options = {}) {
  const res = await execFileAsync('git', args, {
    cwd,
    windowsHide: true,
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
    ...options
  });
  return res.stdout;
}

async function makeSandbox(t, prefix = 'agy-wt-') {
  const root = await mkdtemp(path.join(os.tmpdir(), prefix));
  t.after(async () => {
    await rm(root, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
  });
  return root;
}

async function writeFiles(dir, files) {
  for (const [relPath, content] of Object.entries(files)) {
    const absPath = path.join(dir, relPath);
    await mkdir(path.dirname(absPath), { recursive: true });
    await writeFile(absPath, content);
  }
}

async function initRepo({ root, name = 'repo', files = {}, commit = true } = {}) {
  const repoDir = path.join(root, name);
  await mkdir(repoDir, { recursive: true });
  await git(['init'], repoDir);
  await git(['config', 'user.name', 'Test User'], repoDir);
  await git(['config', 'user.email', 'test@example.com'], repoDir);
  await git(['config', 'commit.gpgsign', 'false'], repoDir);
  await git(['config', 'core.autocrlf', 'false'], repoDir);
  await writeFiles(repoDir, files);
  if (Object.keys(files).length) {
    await git(['add', '-A'], repoDir);
    if (commit) await git(['commit', '-m', 'init'], repoDir);
  }
  return repoDir;
}

function createDirLink(target, linkPath) {
  symlinkSync(target, linkPath, isWin ? 'junction' : 'dir');
}

function samePath(a, b) {
  const norm = value => {
    // canonicalizePath resolves macOS /var -> /private/var so symlinked temp roots compare correctly.
    const resolved = canonicalizePath(String(value || ''));
    return isWin ? resolved.toLowerCase() : resolved;
  };
  return norm(a) === norm(b);
}

async function listBranches(cwd, pattern = `${WORKTREE_BRANCH_PREFIX}*`) {
  const stdout = await git(['branch', '--list', '--format=%(refname:short)', pattern], cwd);
  return stdout.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}

async function listWorktreePaths(cwd) {
  const stdout = await git(['worktree', 'list', '--porcelain'], cwd);
  return stdout.split(/\r?\n/)
    .filter(line => line.startsWith('worktree '))
    .map(line => path.resolve(line.slice('worktree '.length).trim()));
}

async function assertRejectsCode(fn, code, message) {
  let caught = null;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(caught, `${message || ''} expected a failure with code ${code}`);
  assert.equal(caught?.code, code, `${message || ''} expected code ${code}, received ${caught?.code} (${caught?.message})`);
}

function readMeta(dir, sessionId) {
  const metaPath = path.join(dir, `${sessionId}.meta.json`);
  return existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, 'utf8')) : null;
}

// ---------------------------------------------------------------------------
// Cross-platform path containment (pure)
// ---------------------------------------------------------------------------

test('isPathInsideRoot enforces win32 drive, case, device and UNC boundaries', () => {
  const opts = { platform: 'win32' };
  assert.equal(isPathInsideRoot('C:\\Repo', 'C:\\Repo\\sub', opts), true);
  assert.equal(isPathInsideRoot('C:\\Repo', 'c:\\repo\\sub\\file.txt', opts), true, 'win32 comparison is case-insensitive');
  assert.equal(isPathInsideRoot('C:\\Repo', 'C:\\Repo', opts), true);
  assert.equal(isPathInsideRoot('C:\\Repo', 'C:\\Repo', { ...opts, strict: true }), false, 'strict rejects the root itself');
  assert.equal(isPathInsideRoot('C:\\Repo', 'C:\\Repo\\sub', { ...opts, strict: true }), true);
  assert.equal(isPathInsideRoot('C:\\Repo', 'C:\\Repository', opts), false, 'sibling prefix is not containment');
  assert.equal(isPathInsideRoot('C:\\Repo', 'C:\\Repo\\..\\Other', opts), false);
  assert.equal(isPathInsideRoot('C:\\Repo', 'D:\\Repo\\sub', opts), false, 'cross-drive paths never contain each other');
  assert.equal(isPathInsideRoot('C:\\Repo', '\\\\?\\C:\\Repo\\sub', opts), false, 'device paths are rejected');
  assert.equal(isPathInsideRoot('C:\\Repo', '\\\\server\\share\\repo', opts), false, 'UNC paths are rejected');
  assert.equal(isPathInsideRoot('C:\\Repo', '//server/share/repo', opts), false, 'forward-slash UNC paths are rejected');
  assert.equal(isPathInsideRoot('C:\\Repo', 'C:\\Repo\\sub\0evil', opts), false, 'NUL bytes are rejected');
  assert.equal(isPathInsideRoot('', 'C:\\Repo', opts), false);
});

test('isPathInsideRoot is case-sensitive on darwin while normalizing NFC/NFD', () => {
  const opts = { platform: 'darwin' };
  const nfc = '/fixture/Caf\u00e9';
  const nfd = '/fixture/Cafe\u0301';
  assert.equal(isPathInsideRoot('/fixture/project', '/fixture/project/src', opts), true);
  assert.equal(isPathInsideRoot('/fixture/Project', '/fixture/project/src', opts), false, 'darwin stays case-sensitive');
  assert.equal(isPathInsideRoot(nfc, `${nfd}/src`, opts), true, 'NFC and NFD spellings are the same path');
  assert.equal(isPathInsideRoot(nfc, `${nfd}/src`, { ...opts, strict: true }), true);
  assert.equal(isPathInsideRoot('/fixture/project', '/fixture/project/../secrets', opts), false);
  assert.equal(isPathInsideRoot('/fixture/project', '/fixture/project', opts), true);
  assert.equal(isPathInsideRoot('/fixture/project', '/fixture/project', { ...opts, strict: true }), false);
  assert.equal(isPathInsideRoot('/private/var/base', '/var/base/session', opts), false, 'symlinked base prefixes require canonicalization');
});

test('every git subprocess in lib/external-worktree.mjs pins shell: false and windowsHide: true', () => {
  const source = readFileSync(path.join(repoRoot, 'lib', 'external-worktree.mjs'), 'utf8');
  const callSites = [...source.matchAll(/\b(?:execFile|spawn)\(/g)];
  assert.ok(callSites.length >= 3, `expected at least 3 git subprocess call sites, found ${callSites.length}`);
  const extractCall = startIndex => {
    let depth = 0;
    for (let i = startIndex; i < source.length; i++) {
      if (source[i] === '(') depth += 1;
      else if (source[i] === ')') {
        depth -= 1;
        if (depth === 0) return source.slice(startIndex, i + 1);
      }
    }
    return source.slice(startIndex);
  };
  for (const match of callSites) {
    const call = extractCall(match.index);
    const label = call.slice(0, 120);
    assert.match(call, /shell:\s*false/, `call site must pin shell: false -> ${label}`);
    assert.match(call, /windowsHide:\s*true/, `call site must pin windowsHide: true -> ${label}`);
    assert.match(call, /env:\s*gitEnv\((?:indexPath)?\)/, `call site must pass the hardened git env -> ${label}`);
    if (call.startsWith('execFile(')) {
      assert.match(call, /timeout:\s*effectiveTimeoutMs/, `execFile must pass the clamped timeout -> ${label}`);
      assert.match(call, /maxBuffer:/, `execFile must pass a bounded maxBuffer -> ${label}`);
    } else {
      assert.match(call, /stdio:\s*\['pipe', 'pipe', 'pipe'\]/, `spawn must pipe stdio explicitly -> ${label}`);
    }
  }
  assert.match(source, /child\.stdin\.on\('error', \(\) => \{\}\)/, 'stdin EPIPE must be swallowed');
  assert.match(source, /killTimer = setTimeout\(\(\) => \{\s*try \{ child\.kill\('SIGKILL'\); \} catch \{\}/, 'timeouts must escalate to SIGKILL');
  assert.match(source, /typeof killTimer\.unref === 'function'/, 'the SIGKILL escalation timer must be unref\'d');
  assert.match(source, /makeWorktreeError\(\s*'MAX_BUFFER'/, 'stdout/stderr overflow must reject with MAX_BUFFER');
  assert.match(source, /'TIMEOUT'/);
  assert.match(source, /GIT_TERMINAL_PROMPT: '0'/);
  assert.match(source, /LC_ALL: 'C'/);
  assert.match(source, /'core\.quotepath=false'/);
  assert.equal(SAFE_SESSION_ID_RE.test('ext_safe_01'), true);
  assert.equal(SAFE_SESSION_ID_RE.test('../escape'), false);
  assert.equal(WORKTREE_BRANCH_PREFIX, 'agy-worker/');
  assert.equal(DEFAULT_GIT_CMD_TIMEOUT_MS, 15_000);
  assert.equal(DEFAULT_DIFF_MAX_CHARS, 60_000);
  assert.equal(PATCH_MAX_BUFFER_BYTES, 40 * 1024 * 1024);
});

// ---------------------------------------------------------------------------
// Symlink defense
// ---------------------------------------------------------------------------

test('assertContainedWorktreePath canonicalizes symlinked bases and rejects symlink components', async t => {
  const root = await makeSandbox(t);
  const realBase = path.join(root, 'real-base');
  const baseLink = path.join(root, 'base-link');
  await mkdir(path.join(realBase, 'bucket', 'sessA'), { recursive: true });
  createDirLink(realBase, baseLink);

  // The base itself may be a symlink (macOS /var -> /private/var): the canonical target is accepted.
  assert.equal(
    samePath(assertContainedWorktreePath(path.join(realBase, 'bucket', 'sessA'), baseLink), path.join(realBase, 'bucket', 'sessA')),
    true
  );
  assert.equal(
    samePath(assertContainedWorktreePath(path.join(baseLink, 'bucket', 'sessA'), baseLink), path.join(realBase, 'bucket', 'sessA')),
    true
  );

  // An alias above the base models system temp paths such as macOS /var or Windows short names.
  const aliasParent = path.join(root, 'alias-parent');
  createDirLink(root, aliasParent);
  const aliasedTarget = path.join(aliasParent, 'real-base', 'bucket', 'sessA');
  assert.equal(samePath(assertContainedWorktreePath(aliasedTarget, baseLink), path.join(realBase, 'bucket', 'sessA')), true);
  const unexpectedBaseAlias = path.join(root, 'unexpected-base-alias');
  createDirLink(realBase, unexpectedBaseAlias);
  await assertRejectsCode(
    () => assertContainedWorktreePath(path.join(unexpectedBaseAlias, 'bucket', 'sessA'), baseLink),
    'worktree-path-escape'
  );

  // A deleted leaf is still resolved through its nearest existing ancestor.
  const canonicalRealBase = canonicalizePath(realBase);
  const deletedLeaf = path.join(baseLink, 'bucket', 'sessDeleted');
  assert.equal(
    samePath(assertContainedWorktreePath(deletedLeaf, baseLink), path.join(canonicalRealBase, 'bucket', 'sessDeleted')),
    true
  );

  // A leaf that is a symlink is rejected even when its target stays inside the base.
  const insideTarget = path.join(realBase, 'inside-target');
  await mkdir(insideTarget, { recursive: true });
  createDirLink(insideTarget, path.join(realBase, 'bucket', 'linked-leaf'));
  await assertRejectsCode(
    () => assertContainedWorktreePath(path.join(realBase, 'bucket', 'linked-leaf'), realBase),
    'symlink-rejected',
    'leaf symlink'
  );
  // Same leaf, but the caller passes the symlinked base: canonicalization must not hide the leaf symlink.
  await assertRejectsCode(
    () => assertContainedWorktreePath(path.join(realBase, 'bucket', 'linked-leaf'), baseLink),
    'symlink-rejected',
    'leaf symlink under a symlinked base'
  );

  // A symlinked intermediate directory is rejected as well.
  createDirLink(path.join(realBase, 'bucket'), path.join(realBase, 'linked-bucket'));
  await assertRejectsCode(
    () => assertContainedWorktreePath(path.join(realBase, 'linked-bucket', 'sessA'), realBase),
    'symlink-rejected',
    'parent symlink'
  );

  // Escapes and malformed inputs never reach the filesystem.
  await assertRejectsCode(
    () => assertContainedWorktreePath(path.join(root, 'outside', 'sess'), realBase),
    'worktree-path-escape'
  );
  await assertRejectsCode(() => assertContainedWorktreePath(realBase, realBase), 'worktree-path-escape');
  await assertRejectsCode(() => assertContainedWorktreePath('', realBase), 'invalid-worktree-path');
  await assertRejectsCode(() => assertContainedWorktreePath(path.join(realBase, 'a\0b'), realBase), 'invalid-worktree-path');
  await assertRejectsCode(() => assertContainedWorktreePath('\\\\server\\share\\sess', realBase), 'invalid-worktree-path');
  await assertRejectsCode(() => assertContainedWorktreePath('\\\\?\\C:\\sess', realBase), 'invalid-worktree-path');
  await assertRejectsCode(() => assertContainedWorktreePath(path.join(realBase, 'bucket', 'x'), ''), 'invalid-worktree-base');
  await assertRejectsCode(() => assertContainedWorktreePath(path.join(realBase, 'bucket', 'x'), undefined), 'invalid-worktree-base');

  // removeDirectoryPrimitives refuses the same boundaries and removes real trees.
  await assertRejectsCode(
    () => removeDirectoryPrimitives(path.join(realBase, 'bucket', 'linked-leaf'), realBase),
    'symlink-rejected'
  );
  assert.equal(existsSync(insideTarget), true, 'symlink targets are never traversed');
  removeDirectoryPrimitives(path.join(realBase, 'bucket', 'sessA'), realBase);
  assert.equal(existsSync(path.join(realBase, 'bucket', 'sessA')), false);
});

// ---------------------------------------------------------------------------
// createWorkerWorktree validation and degradation
// ---------------------------------------------------------------------------

test('createWorkerWorktree validates ids/bases, rejects ephemeral, and degrades outside git', async t => {
  const root = await makeSandbox(t);
  const plainDir = path.join(root, 'plain');
  await mkdir(plainDir, { recursive: true });
  const worktreeBase = path.join(root, 'worktrees');

  await assertRejectsCode(
    () => createWorkerWorktree({ cwd: plainDir, sessionId: 'ext_ok_01', worktreeBaseDir: worktreeBase, ephemeral: true }),
    'ephemeral-worktree-conflict'
  );
  for (const sessionId of ['../escape', 'ab', 'has space', '', 'x'.repeat(200)]) {
    await assertRejectsCode(
      () => createWorkerWorktree({ cwd: plainDir, sessionId, worktreeBaseDir: worktreeBase }),
      'invalid-session-id'
    );
  }
  await assertRejectsCode(
    () => createWorkerWorktree({ cwd: plainDir, sessionId: 'ext_ok_01', worktreeBaseDir: '' }),
    'invalid-worktree-base'
  );
  await assertRejectsCode(
    () => createWorkerWorktree({ cwd: plainDir, sessionId: 'ext_ok_01', worktreeBaseDir: '\\\\server\\share' }),
    'invalid-worktree-base'
  );

  // Non-git directory: soft fallback keeps the requested cwd.
  const fallback = await createWorkerWorktree({ cwd: plainDir, sessionId: 'ext_ok_01', worktreeBaseDir: worktreeBase });
  assert.equal(fallback.isolated, false);
  assert.equal(fallback.worktree, null);
  assert.equal(samePath(fallback.effectiveCwd, plainDir), true);
  assert.equal(samePath(fallback.requestedCwd, plainDir), true);
  assert.match(fallback.fallbackReason, /not inside a Git repository/i);

  // strictGit turns the same condition into a coded error.
  await assertRejectsCode(
    () => createWorkerWorktree({ cwd: plainDir, sessionId: 'ext_ok_01', worktreeBaseDir: worktreeBase, strictGit: true }),
    'git-unavailable'
  );

  // Repository with an unborn HEAD cannot host a worktree.
  const unborn = path.join(root, 'unborn');
  await mkdir(unborn, { recursive: true });
  await git(['init'], unborn);
  const unbornCtx = await detectGitContext(unborn);
  assert.equal(unbornCtx.isGitRepo, false);
  assert.match(unbornCtx.reason, /unborn HEAD/i);
  const unbornFallback = await createWorkerWorktree({ cwd: unborn, sessionId: 'ext_ok_02', worktreeBaseDir: worktreeBase });
  assert.equal(unbornFallback.isolated, false);
  assert.match(unbornFallback.fallbackReason, /unborn HEAD/);
  await assertRejectsCode(
    () => createWorkerWorktree({ cwd: unborn, sessionId: 'ext_ok_02', worktreeBaseDir: worktreeBase, strictGit: true }),
    'git-unavailable'
  );

  // Missing directories are reported, never created.
  const missing = await detectGitContext(path.join(root, 'nope'));
  assert.equal(missing.isGitRepo, false);
  assert.match(missing.reason, /does not exist/i);
});

test('git subprocess timeouts surface as TIMEOUT', async t => {
  const root = await makeSandbox(t);
  // A slow clean filter makes `git status` block inside git itself, so the module's own timeout must fire.
  const repoDir = await initRepo({
    root,
    files: {
      '.gitattributes': '*.foo filter=slow\n',
      'a.foo': 'one\n'
    }
  });
  await git(['config', 'filter.slow.clean', isWin ? 'ping -n 4 127.0.0.1' : 'sleep 3'], repoDir);
  await writeFile(path.join(repoDir, 'a.foo'), 'two\n', 'utf8');
  try {
    const startedAt = Date.now();
    await assertRejectsCode(
      () => inspectWorkerWorktreeDiff(repoDir, { timeoutMs: 1_000 }),
      'TIMEOUT'
    );
    const elapsed = Date.now() - startedAt;
    assert.ok(elapsed >= 900, `timeout must not fire before the clamped 1000ms budget (elapsed ${elapsed}ms)`);
    assert.ok(elapsed < 8_000, `timeout must beat the slow filter (elapsed ${elapsed}ms)`);
  } finally {
    // The slow filter child keeps the directory locked on Windows until it exits.
    await new Promise(resolvePromise => setTimeout(resolvePromise, 2_600));
  }
});

test('creation rejects a linked bucket and cleans up when metadata cannot be written', async t => {
  const root = await makeSandbox(t);
  const repoDir = await initRepo({ root, files: { 'README.md': 'main\n' } });
  const worktreeBaseDir = path.join(root, 'worktrees');
  const seed = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_seed_bucket', worktreeBaseDir });
  const bucket = path.dirname(seed.worktree.worktreePath);
  await discardWorkerWorktree(seed.worktree, { worktreeBaseDir });
  const sameBase = path.join(worktreeBaseDir, 'other-bucket');
  await mkdir(sameBase);
  createDirLink(sameBase, bucket);
  await assertRejectsCode(() => createWorkerWorktree({
    cwd: repoDir, sessionId: 'ext_bad_bucket', worktreeBaseDir
  }), 'symlink-rejected');
  assert.deepEqual(readdirSync(sameBase), []);
  await rm(bucket, { recursive: true });

  const sessionId = 'ext_metadata_error';
  const target = path.join(bucket, sessionId);
  await mkdir(`${target}.meta.json`, { recursive: true });
  await assertRejectsCode(() => createWorkerWorktree({ cwd: repoDir, sessionId, worktreeBaseDir }), 'worktree-create-failed');
  assert.equal(existsSync(target), false);
  assert.deepEqual(await listBranches(repoDir), []);
  assert.equal((await listWorktreePaths(repoDir)).some(entry => samePath(entry, target)), false);
});

// ---------------------------------------------------------------------------
// Non-ASCII repositories, subdir offsets, apply / merge_commit / discard
// ---------------------------------------------------------------------------

test('non-ASCII repo paths, worktree bases and subdir offsets survive diff and apply', { timeout: 120_000 }, async t => {
  const root = await makeSandbox(t, 'agy-wt-unicode-');
  const repoDir = await initRepo({
    root,
    name: '仓库 with spaces',
    files: {
      'README.md': 'line 1\nline 2\n',
      'packages/api/index.js': 'export const v = 1;\n'
    }
  });
  const worktreeBase = path.join(root, 'worktrees 基准 目录');
  const subCwd = path.join(repoDir, 'packages', 'api');

  const ctx = await detectGitContext(subCwd);
  assert.equal(ctx.isGitRepo, true);
  assert.equal(ctx.subdirRel, path.join('packages', 'api'));

  const created = await createWorkerWorktree({
    cwd: subCwd,
    sessionId: 'ext_unicode_001',
    worktreeBaseDir: worktreeBase
  });
  assert.equal(created.isolated, true);
  const wt = created.worktree;
  assert.equal(wt.branch, 'agy-worker/ext_unicode_001');
  assert.equal(wt.status, 'active');
  assert.equal(samePath(wt.requestedCwd, subCwd), true);
  assert.equal(samePath(wt.effectiveCwd, path.join(wt.worktreePath, 'packages', 'api')), true);
  assert.equal(existsSync(path.join(wt.effectiveCwd, 'index.js')), true);

  const meta = readMeta(path.dirname(wt.worktreePath), 'ext_unicode_001');
  assert.equal(meta.sessionId, 'ext_unicode_001');
  assert.equal(samePath(meta.worktreePath, wt.worktreePath), true);
  assert.equal(meta.branch, wt.branch);

  // Modified tracked file plus a CJK + space untracked file.
  await writeFile(path.join(wt.worktreePath, 'README.md'), 'line 1\nline 2\nline 3\n', 'utf8');
  await writeFile(path.join(wt.worktreePath, '中文 文件.txt'), 'hello 世界\n', 'utf8');
  const diff = await inspectWorkerWorktreeDiff(wt.worktreePath, { baseSha: wt.baseSha });
  const paths = diff.changedFiles.map(entry => entry.path);
  assert.ok(paths.includes('README.md'), `missing README.md in ${paths.join(', ')}`);
  assert.ok(paths.includes('中文 文件.txt'), 'non-ASCII untracked path must not be octal-escaped');
  assert.ok(!paths.some(entry => /\\\d{3}/.test(entry)), 'paths must never contain octal escapes');
  assert.match(diff.diffPreview, /\+hello 世界/);
  assert.match(diff.diffPreview, /\+line 3/);
  assert.equal(diff.hasUncommitted, true);
  assert.equal(diff.aheadCommits, 0);

  const applied = await mergeWorkerWorktree(wt, { strategy: 'apply', worktreeBaseDir: worktreeBase });
  assert.equal(applied.ok, true, applied.error);
  assert.equal(applied.merged, true);
  assert.equal(readFileSync(path.join(repoDir, '中文 文件.txt'), 'utf8'), 'hello 世界\n');
  assert.match(readFileSync(path.join(repoDir, 'README.md'), 'utf8'), /line 3/);
  assert.equal(existsSync(wt.worktreePath), false);
  assert.equal(readMeta(path.dirname(wt.worktreePath), 'ext_unicode_001'), null, 'sidecar metadata is removed');
  assert.deepEqual(await listBranches(repoDir), [], 'worker branch is deleted after a merge');

  // merge_commit path on the same non-ASCII repository.
  await git(['add', '-A'], repoDir);
  await git(['commit', '-m', 'land worker changes'], repoDir);
  const second = await createWorkerWorktree({ cwd: subCwd, sessionId: 'ext_unicode_002', worktreeBaseDir: worktreeBase });
  await writeFile(path.join(second.worktree.worktreePath, '中文 文件.txt'), 'hello 世界\nmerged\n', 'utf8');
  const merged = await mergeWorkerWorktree(second.worktree, { strategy: 'merge_commit', worktreeBaseDir: worktreeBase });
  assert.equal(merged.ok, true, merged.error);
  assert.match(readFileSync(path.join(repoDir, '中文 文件.txt'), 'utf8'), /merged/);
  assert.match((await git(['log', '-1', '--pretty=%s'], repoDir)).trim(), /^Merge agy-worker\/ext_unicode_002$/);
  assert.deepEqual(await listBranches(repoDir), []);

  // discard path.
  const third = await createWorkerWorktree({ cwd: subCwd, sessionId: 'ext_unicode_003', worktreeBaseDir: worktreeBase });
  await writeFile(path.join(third.worktree.worktreePath, 'scratch.txt'), 'scratch\n', 'utf8');
  const discarded = await discardWorkerWorktree(third.worktree, { worktreeBaseDir: worktreeBase });
  assert.equal(discarded.ok, true);
  assert.equal(discarded.branchDeleted, true);
  assert.equal(existsSync(third.worktree.worktreePath), false);
  assert.equal(readMeta(path.dirname(third.worktree.worktreePath), 'ext_unicode_003'), null);
  assert.deepEqual(await listBranches(repoDir), []);
  assert.equal((await listWorktreePaths(repoDir)).some(p => samePath(p, third.worktree.worktreePath)), false);
});

test('monorepo subdir offset covers tracked and untracked package files', { timeout: 120_000 }, async t => {
  const root = await makeSandbox(t, 'agy-wt-monorepo-');
  const repoDir = await initRepo({
    root,
    files: {
      'package.json': '{"name":"monorepo"}\n',
      'packages/api/index.js': 'export const v = 1;\n',
      'packages/api/package.json': '{"name":"api"}\n'
    }
  });
  const worktreeBase = path.join(root, 'worktrees');
  const created = await createWorkerWorktree({
    cwd: path.join(repoDir, 'packages', 'api'),
    sessionId: 'ext_mono_001',
    worktreeBaseDir: worktreeBase
  });
  const wt = created.worktree;
  const effectiveCwd = wt.effectiveCwd;
  assert.equal(samePath(effectiveCwd, path.join(wt.worktreePath, 'packages', 'api')), true);

  await writeFile(path.join(wt.worktreePath, 'packages', 'api', 'index.js'), 'export const v = 2;\n', 'utf8');
  await mkdir(path.join(wt.worktreePath, 'packages', 'new-untracked'), { recursive: true });
  await writeFile(path.join(wt.worktreePath, 'packages', 'new-untracked', 'note.txt'), 'new package note\n', 'utf8');

  const diff = await inspectWorkerWorktreeDiff(wt.worktreePath, { baseSha: wt.baseSha });
  const entry = diff.changedFiles.find(item => item.path === 'packages/api/index.js');
  const untracked = diff.changedFiles.find(item => item.path === 'packages/new-untracked/note.txt');
  assert.equal(entry?.status, 'modified');
  assert.equal(untracked?.status, 'untracked');
  assert.match(diff.diffPreview, /\+new package note/);

  const merged = await mergeWorkerWorktree(wt, { strategy: 'apply', worktreeBaseDir: worktreeBase });
  assert.equal(merged.ok, true, merged.error);
  assert.equal(readFileSync(path.join(repoDir, 'packages', 'api', 'index.js'), 'utf8'), 'export const v = 2;\n');
  assert.equal(readFileSync(path.join(repoDir, 'packages', 'new-untracked', 'note.txt'), 'utf8'), 'new package note\n');
});

// ---------------------------------------------------------------------------
// Diff inspection details
// ---------------------------------------------------------------------------

test('inspectWorkerWorktreeDiff reports commits, renames, deletes, binary and symlink entries', { timeout: 120_000 }, async t => {
  const root = await makeSandbox(t, 'agy-wt-diff-');
  const repoDir = await initRepo({
    root,
    files: {
      'kept.txt': 'kept\n',
      'old-name.txt': 'rename me\n',
      'delete-me.txt': 'bye\n',
      'edit-me.txt': 'before\n'
    }
  });
  const worktreeBase = path.join(root, 'worktrees');
  const created = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_diff_001', worktreeBaseDir: worktreeBase });
  const wt = created.worktree;

  await writeFile(path.join(wt.worktreePath, 'edit-me.txt'), 'after\n', 'utf8');
  await git(['mv', 'old-name.txt', 'new-name.txt'], wt.worktreePath);
  await git(['rm', '-q', 'delete-me.txt'], wt.worktreePath);
  await writeFile(path.join(wt.worktreePath, 'binary.bin'), Buffer.from([0, 1, 2, 3, 4, 5]));
  await writeFile(path.join(wt.worktreePath, 'notes.txt'), 'notes line\n', 'utf8');
  const outsideTarget = path.join(root, 'outside-secret.txt');
  await writeFile(outsideTarget, 'never read this\n', 'utf8');
  const linkPath = path.join(wt.worktreePath, 'link.txt');
  let linkCreated = false;
  try {
    symlinkSync(outsideTarget, linkPath, 'file');
    linkCreated = true;
  } catch {
    // Windows requires Developer Mode or SeCreateSymbolicLinkPrivilege for file symlinks.
  }

  const uncommitted = await inspectWorkerWorktreeDiff(wt.worktreePath, { baseSha: wt.baseSha });
  const byPath = new Map(uncommitted.changedFiles.map(item => [item.path, item.status]));
  assert.equal(byPath.get('edit-me.txt'), 'modified');
  assert.equal(byPath.get('new-name.txt'), 'renamed');
  assert.equal(byPath.get('delete-me.txt'), 'deleted');
  assert.equal(byPath.get('notes.txt'), 'untracked');
  assert.equal(byPath.get('binary.bin'), 'untracked');
  assert.match(uncommitted.diffPreview, /Binary file \(6 bytes\)/);
  assert.match(uncommitted.diffPreview, /\+notes line/);
  if (linkCreated) {
    assert.equal(byPath.get('link.txt'), 'untracked');
    assert.match(uncommitted.diffPreview, /Symbolic link -> /, 'symlinks are described without following them');
    assert.doesNotMatch(uncommitted.diffPreview, /never read this/, 'symlink targets are never read');
    rmSync(linkPath, { force: true });
  }
  assert.match(uncommitted.statText, /\d+ untracked file\(s\)/);

  // Commit the worker's changes so aheadCommits and committed name-status are exercised.
  await git(['add', '-A'], wt.worktreePath);
  await git(['-c', 'user.name=Worker', '-c', 'user.email=w@example.com', 'commit', '-m', 'worker commit'], wt.worktreePath);
  const committed = await inspectWorkerWorktreeDiff(wt.worktreePath, { baseSha: wt.baseSha });
  assert.equal(committed.aheadCommits, 1);
  assert.equal(committed.hasUncommitted, false);
  const committedByPath = new Map(committed.changedFiles.map(item => [item.path, item.status]));
  assert.equal(committedByPath.get('new-name.txt'), 'renamed');
  assert.equal(committedByPath.get('delete-me.txt'), 'deleted');
  assert.equal(committedByPath.get('binary.bin'), 'added');
  assert.equal(committedByPath.get('old-name.txt'), undefined, 'committed renames report only the new path');

  await discardWorkerWorktree(wt, { worktreeBaseDir: worktreeBase });
});

test('inspectWorkerWorktreeDiff validates file filters, clamps budgets and truncates previews', { timeout: 120_000 }, async t => {
  const root = await makeSandbox(t, 'agy-wt-filter-');
  const repoDir = await initRepo({
    root,
    files: {
      'a.txt': 'alpha\n',
      'b.txt': 'beta\n',
      'big.txt': `${'filler line\n'.repeat(200)}`
    }
  });
  const worktreeBase = path.join(root, 'worktrees');
  const created = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_filter_001', worktreeBaseDir: worktreeBase });
  const wt = created.worktree;
  await writeFile(path.join(wt.worktreePath, 'a.txt'), 'alpha changed\n', 'utf8');
  await writeFile(path.join(wt.worktreePath, 'b.txt'), 'beta changed\n', 'utf8');
  await writeFile(path.join(wt.worktreePath, 'big.txt'), 'rewritten filler line\n'.repeat(200), 'utf8');

  const onlyA = await inspectWorkerWorktreeDiff(wt.worktreePath, { baseSha: wt.baseSha, file: 'a.txt' });
  assert.deepEqual(onlyA.changedFiles.map(entry => entry.path), ['a.txt']);
  assert.doesNotMatch(onlyA.diffPreview, /beta changed/);

  for (const file of [10, '../escape.txt', '/etc/passwd', '-deleted.txt', 'C:\\absolute.txt', 'a\0b']) {
    await assertRejectsCode(
      () => inspectWorkerWorktreeDiff(wt.worktreePath, { baseSha: wt.baseSha, file }),
      'invalid-file-filter',
      `file=${String(file)}`
    );
  }

  const truncated = await inspectWorkerWorktreeDiff(wt.worktreePath, { baseSha: wt.baseSha, maxChars: 10 });
  assert.equal(truncated.truncated, true);
  assert.match(truncated.diffPreview, /diff truncated at 512 chars/);
  assert.ok(truncated.diffPreview.length <= 512 + 60);

  const huge = await inspectWorkerWorktreeDiff(wt.worktreePath, { baseSha: wt.baseSha, maxChars: 10_000_000 });
  assert.equal(huge.truncated, false);
  assert.ok(huge.diffPreview.length <= 500_000);

  await discardWorkerWorktree(wt, { worktreeBaseDir: worktreeBase });
});

// ---------------------------------------------------------------------------
// Zero-pollution merges
// ---------------------------------------------------------------------------

test('apply keeps the index untouched, supports parallel same-file workers and 3-way merges', { timeout: 180_000 }, async t => {
  const root = await makeSandbox(t, 'agy-wt-merge-');
  const base = Array.from({ length: 12 }, (_, i) => `line ${i + 1}`).join('\n') + '\n';
  const repoDir = await initRepo({ root, files: { 'shared.txt': base, 'other.txt': 'other\n' } });
  const worktreeBase = path.join(root, 'worktrees');

  // 1. Clean apply leaves the index untouched.
  const clean = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_merge_clean', worktreeBaseDir: worktreeBase });
  await writeFile(path.join(clean.worktree.worktreePath, 'shared.txt'), base.replace('line 2', 'line 2 CLEAN'), 'utf8');
  const cleanMerge = await mergeWorkerWorktree(clean.worktree, { strategy: 'apply', worktreeBaseDir: worktreeBase });
  assert.equal(cleanMerge.ok, true, cleanMerge.error);
  assert.equal(await git(['diff', '--cached', '--name-only'], repoDir), '', 'plain apply must not stage anything');
  assert.match(await git(['status', '--porcelain'], repoDir), /^ M shared\.txt$/m);

  // 2. A second worker on the same file (disjoint region) still merges while the tree is dirty.
  const parallel = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_merge_parallel', worktreeBaseDir: worktreeBase });
  await writeFile(path.join(parallel.worktree.worktreePath, 'shared.txt'), base.replace('line 11', 'line 11 PARALLEL'), 'utf8');
  const parallelMerge = await mergeWorkerWorktree(parallel.worktree, { strategy: 'apply', worktreeBaseDir: worktreeBase });
  assert.equal(parallelMerge.ok, true, parallelMerge.error);
  const bothEdits = readFileSync(path.join(repoDir, 'shared.txt'), 'utf8');
  assert.match(bothEdits, /line 2 CLEAN/);
  assert.match(bothEdits, /line 11 PARALLEL/);

  await git(['checkout', '--', 'shared.txt'], repoDir);

  // 3. Clean 3-way fallback: main advanced inside the worker hunk context.
  const threeWay = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_merge_3way', worktreeBaseDir: worktreeBase });
  await writeFile(path.join(threeWay.worktree.worktreePath, 'other.txt'), 'other worker\n', 'utf8');
  await writeFile(path.join(threeWay.worktree.worktreePath, 'shared.txt'), base.replace('line 2', 'line 2 WORKER'), 'utf8');
  await writeFile(path.join(repoDir, 'shared.txt'), base.replace('line 4', 'line 4 MAIN'), 'utf8');
  await git(['commit', '-am', 'main advance'], repoDir);
  const threeWayMerge = await mergeWorkerWorktree(threeWay.worktree, { strategy: 'apply', worktreeBaseDir: worktreeBase });
  assert.equal(threeWayMerge.ok, true, threeWayMerge.error);
  const mergedText = readFileSync(path.join(repoDir, 'shared.txt'), 'utf8');
  assert.match(mergedText, /line 2 WORKER/);
  assert.match(mergedText, /line 4 MAIN/);
  assert.equal(readFileSync(path.join(repoDir, 'other.txt'), 'utf8'), 'other worker\n');
  assert.equal(await git(['diff', '--cached', '--name-only'], repoDir), '', 'three-way apply must keep the index clean');
});

test('apply timeout rolls back working files and leaves existing staged changes intact', async t => {
  const root = await makeSandbox(t);
  const repoDir = await initRepo({ root, files: { 'tracked.txt': 'initial\n', 'staged.txt': 'old\n' } });
  const worktreeBaseDir = path.join(root, 'worktrees');
  const { worktree } = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_apply_timeout', worktreeBaseDir });
  await writeFiles(worktree.worktreePath, { 'tracked.txt': 'worker\n', 'new/nested.txt': 'added\n' });
  await writeFile(path.join(repoDir, 'staged.txt'), 'staged\n');
  await git(['add', 'staged.txt'], repoDir);
  const staged = await git(['diff', '--cached', '--binary'], repoDir);

  const spawn = childProcess.spawn;
  const mock = t.mock.method(childProcess, 'spawn', (command, args, options) => {
    if (command === 'git' && args.slice(2).join(' ') === 'apply -') {
      const script = `const fs = require('node:fs');
        fs.writeFileSync('tracked.txt', 'partly applied');
        fs.mkdirSync('new');
        fs.writeFileSync('new/nested.txt', 'partly applied');
        fs.writeFileSync(process.argv[1], 'started');
        setInterval(() => {}, 1000);`;
      return spawn(process.execPath, ['-e', script, path.join(root, 'apply-started')], options);
    }
    return spawn(command, args, options);
  });
  syncBuiltinESMExports();
  let result;
  try {
    result = await mergeWorkerWorktree(worktree, { worktreeBaseDir, timeoutMs: 2000 });
    assert.ok(mock.mock.calls.some(call => call.arguments[1].slice(2).join(' ') === 'apply -'));
  } finally {
    mock.mock.restore();
    syncBuiltinESMExports();
  }
  assert.equal(result.code, 'TIMEOUT', result.error);
  assert.equal(result.restored, true);
  assert.equal(existsSync(path.join(root, 'apply-started')), true);
  assert.equal(await readFile(path.join(repoDir, 'tracked.txt'), 'utf8'), 'initial\n');
  assert.equal(existsSync(path.join(repoDir, 'new')), false);
  assert.equal(await git(['diff', '--cached', '--binary'], repoDir), staged);
  assert.equal(existsSync(worktree.worktreePath), true);
});

test('merge reports cleanup failure after applying changes and leaves a locked worktree intact', async t => {
  const root = await makeSandbox(t);
  const repoDir = await initRepo({ root, files: { 'README.md': 'main\n' } });
  const worktreeBaseDir = path.join(root, 'worktrees');
  const { worktree } = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_cleanup_error', worktreeBaseDir });
  await writeFile(path.join(worktree.worktreePath, 'README.md'), 'changed\n');
  await git(['worktree', 'lock', worktree.worktreePath], repoDir);
  const result = await mergeWorkerWorktree(worktree, { worktreeBaseDir });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'worktree-cleanup-failed');
  assert.equal(result.merged, true);
  assert.equal(result.cleanupPending, true);
  assert.equal(await readFile(path.join(repoDir, 'README.md'), 'utf8'), 'changed\n');
  assert.equal(existsSync(worktree.worktreePath), true);
  await git(['worktree', 'unlock', worktree.worktreePath], repoDir);
  assert.equal((await discardWorkerWorktree(worktree, { worktreeBaseDir })).discarded, true);
});

test('conflicting apply leaves the main workspace byte-identical and preserves the worktree', { timeout: 180_000 }, async t => {
  const root = await makeSandbox(t, 'agy-wt-conflict-');
  const base = Array.from({ length: 12 }, (_, i) => `line ${i + 1}`).join('\n') + '\n';
  const repoDir = await initRepo({ root, files: { 'shared.txt': base, 'kept.txt': 'kept\n' } });
  const worktreeBase = path.join(root, 'worktrees');

  const created = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_conflict_apply', worktreeBaseDir: worktreeBase });
  const wt = created.worktree;
  await writeFile(path.join(wt.worktreePath, 'shared.txt'), base.replace('line 1', 'line 1 WORKER'), 'utf8');
  await writeFile(path.join(repoDir, 'shared.txt'), base.replace('line 1', 'line 1 MAIN'), 'utf8');
  await git(['commit', '-am', 'main conflicting commit'], repoDir);

  const snapshot = async () => ({
    status: await git(['status', '--porcelain=v1'], repoDir),
    diff: await git(['diff'], repoDir),
    staged: await git(['diff', '--cached'], repoDir),
    bytes: readFileSync(path.join(repoDir, 'shared.txt'))
  });
  const before = await snapshot();
  const conflict = await mergeWorkerWorktree(wt, { strategy: 'apply', worktreeBaseDir: worktreeBase });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.conflict, true);
  assert.equal(conflict.code, 'merge-conflict');
  assert.equal(conflict.merged, false);
  assert.deepEqual(conflict.changedFiles.map(entry => entry.path), ['shared.txt']);
  const after = await snapshot();
  assert.deepEqual(after, before, 'conflicting apply must not touch worktree, index, or file bytes');
  assert.equal(existsSync(wt.worktreePath), true, 'worktree is preserved after a conflict');
  assert.deepEqual(await listBranches(repoDir), ['agy-worker/ext_conflict_apply']);

  // The preserved worktree can still be inspected and discarded.
  const diff = await inspectWorkerWorktreeDiff(wt.worktreePath, { baseSha: wt.baseSha });
  assert.equal(diff.changedFiles[0]?.path, 'shared.txt');
  const discarded = await discardWorkerWorktree(wt, { worktreeBaseDir: worktreeBase });
  assert.equal(discarded.discarded, true);
  assert.deepEqual(await listBranches(repoDir), []);
});

test('merge_commit merges cleanly, aborts conflicts and refuses dirty/in-progress repositories', { timeout: 180_000 }, async t => {
  const root = await makeSandbox(t, 'agy-wt-mergecommit-');
  const base = Array.from({ length: 12 }, (_, i) => `line ${i + 1}`).join('\n') + '\n';
  const repoDir = await initRepo({ root, files: { 'shared.txt': base } });
  const worktreeBase = path.join(root, 'worktrees');

  const clean = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_mc_clean', worktreeBaseDir: worktreeBase });
  await writeFile(path.join(clean.worktree.worktreePath, 'added.txt'), 'committed via merge\n', 'utf8');
  const cleanMerge = await mergeWorkerWorktree(clean.worktree, { strategy: 'merge_commit', worktreeBaseDir: worktreeBase });
  assert.equal(cleanMerge.ok, true, cleanMerge.error);
  assert.equal(readFileSync(path.join(repoDir, 'added.txt'), 'utf8'), 'committed via merge\n');
  assert.match((await git(['log', '-1', '--pretty=%s'], repoDir)).trim(), /^Merge agy-worker\/ext_mc_clean$/);
  assert.equal(existsSync(clean.worktree.worktreePath), false);

  // Conflicting merge_commit: MERGE_HEAD cleaned up and the worktree preserved.
  const conflicting = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_mc_conflict', worktreeBaseDir: worktreeBase });
  await writeFile(path.join(conflicting.worktree.worktreePath, 'shared.txt'), base.replace('line 1', 'line 1 WORKER'), 'utf8');
  await writeFile(path.join(repoDir, 'shared.txt'), base.replace('line 1', 'line 1 MAIN'), 'utf8');
  await git(['commit', '-am', 'main conflict'], repoDir);
  const before = {
    status: await git(['status', '--porcelain=v1'], repoDir),
    diff: await git(['diff'], repoDir),
    staged: await git(['diff', '--cached'], repoDir),
    bytes: readFileSync(path.join(repoDir, 'shared.txt'))
  };
  const mcConflict = await mergeWorkerWorktree(conflicting.worktree, { strategy: 'merge_commit', worktreeBaseDir: worktreeBase });
  assert.equal(mcConflict.ok, false);
  assert.equal(mcConflict.conflict, true);
  assert.equal(mcConflict.code, 'merge-conflict');
  assert.equal(existsSync(path.join(repoDir, '.git', 'MERGE_HEAD')), false, 'MERGE_HEAD must be gone after merge --abort');
  const after = {
    status: await git(['status', '--porcelain=v1'], repoDir),
    diff: await git(['diff'], repoDir),
    staged: await git(['diff', '--cached'], repoDir),
    bytes: readFileSync(path.join(repoDir, 'shared.txt'))
  };
  assert.deepEqual(after, before, 'aborted merge must leave the main repository clean');
  assert.equal(existsSync(conflicting.worktree.worktreePath), true);
  assert.deepEqual(await listBranches(repoDir), ['agy-worker/ext_mc_conflict']);

  // Staged index refusal.
  await writeFile(path.join(repoDir, 'staged.txt'), 'staged\n', 'utf8');
  await git(['add', 'staged.txt'], repoDir);
  const dirty = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_mc_dirty', worktreeBaseDir: worktreeBase });
  await writeFile(path.join(dirty.worktree.worktreePath, 'untracked.txt'), 'untracked\n', 'utf8');
  const dirtyRes = await mergeWorkerWorktree(dirty.worktree, { strategy: 'merge_commit', worktreeBaseDir: worktreeBase });
  assert.equal(dirtyRes.ok, false);
  assert.equal(dirtyRes.code, 'main-workspace-dirty');
  assert.equal(existsSync(dirty.worktree.worktreePath), true);
  await git(['reset', '-q'], repoDir);

  // Simulated in-progress merge in the main repository.
  await writeFile(path.join(repoDir, '.git', 'MERGE_HEAD'), await git(['rev-parse', 'HEAD'], repoDir), 'utf8');
  const opRes = await mergeWorkerWorktree(dirty.worktree, { strategy: 'apply', worktreeBaseDir: worktreeBase });
  assert.equal(opRes.ok, false);
  assert.equal(opRes.code, 'operation-in-progress');
  rmSync(path.join(repoDir, '.git', 'MERGE_HEAD'), { force: true });
});

test('mergeWorkerWorktree refuses to discard a worktree whose HEAD cannot be resolved', { timeout: 120_000 }, async t => {
  const root = await makeSandbox(t, 'agy-wt-head-');
  const repoDir = await initRepo({ root, files: { 'README.md': 'keep\n' } });
  const worktreeBase = path.join(root, 'worktrees');
  const created = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_head_broken', worktreeBaseDir: worktreeBase });
  const wt = created.worktree;

  // Point the worktree HEAD at a ref that does not exist so `git status` still works but `rev-parse HEAD` fails.
  const dotGitContent = readFileSync(path.join(wt.worktreePath, '.git'), 'utf8');
  const gitDirRel = /^gitdir:\s*(.+)$/im.exec(dotGitContent)?.[1]?.trim() || '';
  assert.ok(gitDirRel, 'worktree .git file must point at the admin directory');
  const worktreeGitDir = path.resolve(wt.worktreePath, gitDirRel);
  writeFileSync(path.join(worktreeGitDir, 'HEAD'), 'ref: refs/heads/definitely-missing\n', 'utf8');

  const res = await mergeWorkerWorktree(wt, { strategy: 'apply', worktreeBaseDir: worktreeBase });
  assert.equal(res.ok, false);
  assert.equal(res.merged, false);
  assert.equal(res.code, 'worktree-head-unreadable');
  assert.match(res.error, /Unable to resolve HEAD in worktree/);
  assert.equal(existsSync(wt.worktreePath), true, 'an unreadable HEAD must never discard worker work');
  assert.deepEqual(await listBranches(repoDir, wt.branch), [wt.branch], 'the worker branch is preserved');

  await discardWorkerWorktree(wt, { worktreeBaseDir: worktreeBase });
});

// ---------------------------------------------------------------------------
// Orphan cleanup and uninstall
// ---------------------------------------------------------------------------

test('pruneStaleWorkerWorktrees honors active sessions, age and orphan branches', { timeout: 180_000 }, async t => {
  const root = await makeSandbox(t, 'agy-wt-prune-');
  const repoDir = await initRepo({ root, files: { 'README.md': 'keep\n' } });
  const worktreeBase = path.join(root, 'worktrees');

  const active = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_prune_active', worktreeBaseDir: worktreeBase });
  const stale = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_prune_stale', worktreeBaseDir: worktreeBase });
  const orphan = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_prune_orphan', worktreeBaseDir: worktreeBase });
  const staleEntry = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_prune_entry', worktreeBaseDir: worktreeBase });

  // Manually deleting the checkout leaves only `.meta.json` plus a stale git admin entry, which still
  // marks agy-worker/<id> as checked out until `git worktree prune` runs.
  rmSync(orphan.worktree.worktreePath, { recursive: true, force: true });
  // A second checkout is replaced by a plain file so `git worktree remove` fails and pruning must recover.
  rmSync(staleEntry.worktree.worktreePath, { recursive: true, force: true });
  writeFileSync(staleEntry.worktree.worktreePath, 'stale checkout placeholder\n', 'utf8');

  assert.equal(existsSync(`${orphan.worktree.worktreePath}.meta.json`), true, 'only sidecar metadata remains');
  const beforePrune = await listWorktreePaths(repoDir);
  assert.equal(beforePrune.some(p => samePath(p, orphan.worktree.worktreePath)), true, 'stale admin entry still lists the orphan');
  assert.equal(beforePrune.some(p => samePath(p, staleEntry.worktree.worktreePath)), true, 'stale admin entry still lists the broken checkout');

  assert.deepEqual(
    (await pruneStaleWorkerWorktrees({
      worktreeBaseDir: worktreeBase,
      activeSessionIds: ['ext_prune_active'],
      maxAgeMs: 60 * 60 * 1000
    })).removedSessionIds,
    [],
    'fresh worktrees stay while they are younger than maxAgeMs'
  );

  const pruned = await pruneStaleWorkerWorktrees({
    worktreeBaseDir: worktreeBase,
    activeSessionIds: ['ext_prune_active'],
    maxAgeMs: 0,
    now: () => Date.now() + 60_000
  });
  const expectedIds = ['ext_prune_entry', 'ext_prune_orphan', 'ext_prune_stale'];
  assert.deepEqual(pruned.removedSessionIds.sort(), expectedIds);
  for (const sessionId of expectedIds) {
    const branch = `agy-worker/${sessionId}`;
    assert.ok(pruned.prunedBranches.includes(branch), `prunedBranches must include ${branch}`);
    assert.deepEqual(await listBranches(repoDir, branch), [], `${branch} must be deleted`);
  }
  assert.equal(existsSync(stale.worktree.worktreePath), false);
  assert.equal(existsSync(orphan.worktree.worktreePath), false);
  assert.equal(existsSync(staleEntry.worktree.worktreePath), false);
  assert.equal(existsSync(`${orphan.worktree.worktreePath}.meta.json`), false, 'sidecar metadata is removed with the orphan');
  assert.equal(existsSync(active.worktree.worktreePath), true, 'active sessions are never pruned');

  const remaining = await listWorktreePaths(repoDir);
  for (const removedPath of [stale.worktree.worktreePath, orphan.worktree.worktreePath, staleEntry.worktree.worktreePath]) {
    assert.equal(remaining.some(p => samePath(p, removedPath)), false, 'git worktree list must drop the pruned entry');
  }
  assert.equal(remaining.some(p => samePath(p, active.worktree.worktreePath)), true, 'the active worktree stays registered');
  assert.deepEqual(await listBranches(repoDir), ['agy-worker/ext_prune_active']);
  assert.equal(existsSync(path.join(worktreeBase, path.basename(path.dirname(stale.worktree.worktreePath)), 'ext_prune_stale.meta.json')), false);

  const missing = await pruneStaleWorkerWorktrees({ worktreeBaseDir: path.join(root, 'missing'), maxAgeMs: 0 });
  assert.deepEqual(missing, { removed: [], removedSessionIds: [], prunedBranches: [] });

  await discardWorkerWorktree(active.worktree, { worktreeBaseDir: worktreeBase });
});

test('uninstallPlugin purge prunes leftover isolated worktrees and worker branches', { timeout: 180_000 }, async t => {
  const root = await makeSandbox(t, 'agy-uninstall-');
  const home = path.join(root, 'home');
  const paths = installationPaths(home);
  const repoDir = await initRepo({ root, files: { 'README.md': 'keep\n' } });
  const bundle = collectPackage(repoRoot);
  assert.equal(bundle.files.some(file => file.path === 'lib/external-worktree.mjs'), true);
  assert.throws(
    () => validatePackage({ ...bundle, files: bundle.files.filter(file => file.path !== 'lib/external-worktree.mjs') }),
    /lib\/external-worktree\.mjs/
  );
  mkdirSync(path.join(paths.root, 'config'), { recursive: true });
  atomicJson(paths.config, { plugins: {}, userSettings: { language: 'zh-CN' } });
  await installPlugin({ bundle, home, stop: async () => {} });

  const worktreeBase = worktreesDirPath(paths.data);
  const created = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_uninstall_001', worktreeBaseDir: worktreeBase });
  await writeFile(path.join(created.worktree.worktreePath, 'leftover.txt'), 'leftover\n', 'utf8');
  assert.equal(existsSync(created.worktree.worktreePath), true);
  assert.deepEqual(await listBranches(repoDir), ['agy-worker/ext_uninstall_001']);
  assert.equal((await listWorktreePaths(repoDir)).some(p => samePath(p, created.worktree.worktreePath)), true);

  const result = await uninstallPlugin({ home, purge: true, stop: async () => {} });
  assert.equal(result.purged, true);
  assert.equal(existsSync(created.worktree.worktreePath), false, 'purge removes leftover worktrees');
  assert.deepEqual(await listBranches(repoDir), [], 'purge deletes agy-worker/* branches');
  assert.equal((await listWorktreePaths(repoDir)).some(p => samePath(p, created.worktree.worktreePath)), false);
  assert.equal(existsSync(path.join(paths.data, 'external-worktrees')), false);
});

// ---------------------------------------------------------------------------
// End-to-end service + MCP
// ---------------------------------------------------------------------------

function createMockProviderStore() {
  const provider = {
    id: 'prov_wt',
    name: 'Worktree API',
    protocol: 'openai',
    baseUrl: 'https://api.example.com/v1',
    apiKey: 'sk-worktree',
    models: ['gpt-worktree']
  };
  return {
    list: () => [provider],
    get: id => (id === provider.id ? provider : null),
    resolveModel: ref => ({
      ok: true,
      provider: { id: provider.id, name: provider.name, protocol: provider.protocol },
      protocol: provider.protocol,
      baseUrl: provider.baseUrl,
      apiKey: provider.apiKey,
      model: String(ref || '').split('::')[1] || provider.models[0]
    }),
    resolveModelAsync: async ref => ({
      ok: true,
      provider: { id: provider.id, name: provider.name, protocol: provider.protocol },
      protocol: provider.protocol,
      baseUrl: provider.baseUrl,
      apiKey: provider.apiKey,
      model: String(ref || '').split('::')[1] || provider.models[0]
    })
  };
}

function writeSettings(dataDir, overrides = {}) {
  writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
    enabled: true,
    externalSubagents: true,
    externalPermission: 'workspace-write',
    ...overrides
  }), 'utf8');
}

function directTurnMock({ delayMs = 0 } = {}) {
  const calls = [];
  const impl = async opts => {
    calls.push(opts);
    const alreadyWrote = opts.messages?.some(message => message.role === 'assistant' && Array.isArray(message.toolCalls) && message.toolCalls.length > 0);
    if (!alreadyWrote) {
      return {
        ok: true,
        text: '',
        thinking: '',
        toolCalls: [{ id: 'wt_write_1', name: 'write_file', arguments: { path: 'worker-note.txt', content: 'from worker\n' } }],
        usage: { inputTokens: 10, outputTokens: 5 }
      };
    }
    if (delayMs > 0) await new Promise(resolvePromise => setTimeout(resolvePromise, delayMs));
    return { ok: true, text: 'worker done', thinking: '', toolCalls: [], usage: { inputTokens: 12, outputTokens: 6 } };
  };
  impl.calls = calls;
  return impl;
}

test('service isolateWorktree runs in a worktree, resumes inside it and merges via external_worktree_action', { timeout: 180_000 }, async t => {
  const dataDir = await makeSandbox(t, 'agy-svc-wt-');
  const repoDir = await initRepo({ root: dataDir, files: { 'README.md': 'main\n' } });
  writeSettings(dataDir);
  const completeAgentTurnFn = directTurnMock();
  const service = createExternalAgentService({ dataDir, env: {}, providerStore: createMockProviderStore(), completeAgentTurnFn });
  const mcp = createExternalAgentMcpServer({ service, dataDir, env: {} });

  const runPayload = JSON.parse((await mcp.handleToolCall({
    name: 'external_worker_run',
    arguments: {
      target: 'prov_wt::gpt-worktree',
      prompt: 'Write a worker note',
      cwd: repoDir,
      permission: 'workspace-write',
      parentConversationId: 'owner-tree',
      isolateWorktree: true
    }
  })).content[0].text);
  assert.equal(runPayload.ok, true, runPayload.error);
  assert.equal(runPayload.worktree?.isolated, true);
  assert.equal(runPayload.worktree?.status, 'active');
  assert.equal(runPayload.worktree?.branch, `agy-worker/${runPayload.sessionId}`);
  assert.equal(samePath(runPayload.requestedCwd, repoDir), true);
  assert.equal(samePath(runPayload.cwd, runPayload.worktree.effectiveCwd), true);
  assert.equal(existsSync(path.join(runPayload.cwd, 'worker-note.txt')), true);
  assert.equal(existsSync(path.join(repoDir, 'worker-note.txt')), false, 'main workspace stays untouched');

  const resumed = JSON.parse((await mcp.handleToolCall({
    name: 'external_worker_run',
    arguments: { sessionId: runPayload.sessionId, prompt: 'Keep working', cwd: repoDir }
  })).content[0].text);
  assert.equal(resumed.ok, true, resumed.error);
  assert.equal(samePath(resumed.cwd, runPayload.worktree.effectiveCwd), true, 'follow-ups stay inside the worktree');
  assert.equal(resumed.worktree?.worktreePath, runPayload.worktree.worktreePath);

  assert.deepEqual(EXTERNAL_MCP_TOOLS.map(tool => tool.name), [
    'external_list_workers',
    'external_ask',
    'external_worker_run',
    'external_wait_workers',
    'external_stop_worker',
    'external_worktree_action',
    'external_steer_worker'
  ]);
  const actionTool = mcp.tools.find(tool => tool.name === 'external_worktree_action');
  assert.deepEqual(actionTool.inputSchema.required, ['sessionId', 'action']);
  assert.deepEqual(actionTool.inputSchema.properties.action.enum, ['diff', 'merge', 'discard']);
  assert.deepEqual(actionTool.inputSchema.properties.strategy.enum, ['apply', 'merge_commit']);
  assert.equal(actionTool.inputSchema.properties.maxChars.minimum, 512);
  assert.equal(actionTool.inputSchema.additionalProperties, false);
  assert.equal(mcp.tools.find(tool => tool.name === 'external_worker_run').inputSchema.properties.isolateWorktree.type, 'boolean');

  const diffPayload = JSON.parse((await mcp.handleToolCall({
    name: 'external_worktree_action',
    arguments: { sessionId: runPayload.sessionId, action: 'diff' }
  })).content[0].text);
  assert.equal(diffPayload.ok, true, diffPayload.error);
  assert.ok(diffPayload.changedFiles.some(entry => entry.path === 'worker-note.txt'));
  assert.match(diffPayload.diffPreview, /\+from worker/);

  const action = async (value, meta) => JSON.parse((await mcp.handleToolCall({
    name: 'external_worktree_action',
    arguments: { sessionId: runPayload.sessionId, action: value },
    _meta: meta
  })).content[0].text);
  for (const value of ['merge', 'discard']) {
    assert.equal((await action(value, { conversationId: 'wrong-owner' })).code, 'worktree-owner-mismatch');
  }
  recordOwnerClaim({ dataDir, conversationId: 'wrong-owner', toolName: 'external_worktree_action', sessionId: runPayload.sessionId, role: 'discard' });
  assert.equal((await action('discard', { conversationId: 'owner-tree' })).code, 'worktree-owner-mismatch');
  for (const conversationId of ['owner-tree', 'wrong-owner']) {
    recordOwnerClaim({ dataDir, conversationId, toolName: 'external_worktree_action', sessionId: runPayload.sessionId, role: 'discard' });
  }
  assert.equal((await action('discard', { conversationId: 'owner-tree' })).code, 'worktree-owner-ambiguous');
  writeSettings(dataDir, { externalPermission: 'read-only' });
  for (const value of ['merge', 'discard']) {
    const blocked = await service.worktreeAction({ sessionId: runPayload.sessionId, action: value, callerConversationId: 'owner-tree' });
    assert.equal(blocked.code, 'read-only-permission');
  }
  assert.equal((await action('merge', { conversationId: 'owner-tree' })).code, 'read-only-permission');
  assert.equal((await action('diff')).ok, true);
  writeSettings(dataDir);

  const mergePayload = JSON.parse((await mcp.handleToolCall({
    name: 'external_worktree_action',
    arguments: { sessionId: runPayload.sessionId, action: 'merge', strategy: 'apply' }
  })).content[0].text);
  assert.equal(mergePayload.ok, true, mergePayload.error);
  assert.equal(mergePayload.merged, true);
  assert.equal(readFileSync(path.join(repoDir, 'worker-note.txt'), 'utf8'), 'from worker\n');
  assert.equal(existsSync(runPayload.worktree.worktreePath), false);

  const persisted = service.getSessionDetail({ sessionId: runPayload.sessionId }).session;
  assert.equal(persisted.worktree.status, 'merged');
  assert.equal(samePath(persisted.requestedCwd, repoDir), true);

  const afterMerge = JSON.parse((await mcp.handleToolCall({
    name: 'external_worktree_action',
    arguments: { sessionId: runPayload.sessionId, action: 'diff' }
  })).content[0].text);
  assert.equal(afterMerge.ok, false);
  assert.equal(afterMerge.code, 'worktree-already-merged');
});

test('resume rejects a saved cwd outside its worktree, a symlink, and a forged repository bucket', async t => {
  const dataDir = await makeSandbox(t);
  const repoDir = await initRepo({ root: dataDir, files: { 'src/source.txt': 'main\n' } });
  writeSettings(dataDir);
  const completeAgentTurnFn = directTurnMock();
  const service = createExternalAgentService({ dataDir, env: {}, providerStore: createMockProviderStore(), completeAgentTurnFn });
  const started = await service.runWorker({ target: 'prov_wt::gpt-worktree', prompt: 'Write a note', cwd: path.join(repoDir, 'src'), isolateWorktree: true });
  assert.equal(started.ok, true, started.error);
  const sessionPath = path.join(dataDir, 'external-workers', 'sessions', `${started.sessionId}.json`);
  const saved = JSON.parse(await readFile(sessionPath, 'utf8'));
  const linkedCwd = path.join(started.worktree.worktreePath, 'link');
  createDirLink(started.worktree.effectiveCwd, linkedCwd);
  const forgedTree = path.join(worktreesDirPath(dataDir), 'other-bucket', started.sessionId);
  await mkdir(forgedTree, { recursive: true });
  const callsBefore = completeAgentTurnFn.calls.length;
  for (const [overrides, code] of [
    [{ effectiveCwd: repoDir }, 'worktree-path-escape'],
    [{ effectiveCwd: linkedCwd }, 'symlink-rejected'],
    [{ worktreePath: forgedTree, effectiveCwd: forgedTree }, 'worktree-path-escape']
  ]) {
    atomicJson(sessionPath, { ...saved, worktree: { ...saved.worktree, ...overrides } });
    const resumed = await service.runWorker({ sessionId: started.sessionId, prompt: 'Continue' });
    assert.equal(resumed.code, code, resumed.error);
  }
  assert.equal(completeAgentTurnFn.calls.length, callsBefore);
});

test('same repository worktree actions serialize their patch preflight across MCP services', async t => {
  const dataDir = await makeSandbox(t);
  const repoDir = await initRepo({ root: dataDir, files: { 'README.md': 'main\n' } });
  writeSettings(dataDir);
  const serviceOptions = { dataDir, env: {}, providerStore: createMockProviderStore(), completeAgentTurnFn: directTurnMock() };
  const services = [createExternalAgentService(serviceOptions), createExternalAgentService(serviceOptions)];
  const workers = [];
  for (const service of services) {
    const worker = await service.runWorker({ target: 'prov_wt::gpt-worktree', prompt: 'Write a note', cwd: repoDir, isolateWorktree: true });
    assert.equal(worker.ok, true, worker.error);
    workers.push(worker);
  }

  const order = [];
  const spawn = childProcess.spawn;
  const mock = t.mock.method(childProcess, 'spawn', (command, args, options) => {
    const gitArgs = args.slice(2).join(' ');
    if (command === 'git' && gitArgs === 'apply --check -') order.push('preflight');
    const child = spawn(command, args, options);
    if (command === 'git' && gitArgs === 'apply -') child.once('close', () => order.push('apply finished'));
    return child;
  });
  syncBuiltinESMExports();
  let results;
  try {
    results = await Promise.all(workers.map(async (worker, index) => {
      const mcp = createExternalAgentMcpServer({ service: services[index], dataDir, env: {} });
      const response = await mcp.handleToolCall({
        name: 'external_worktree_action',
        arguments: { sessionId: worker.sessionId, action: 'merge' }
      });
      return JSON.parse(response.content[0].text);
    }));
  } finally {
    mock.mock.restore();
    syncBuiltinESMExports();
  }
  assert.deepEqual(order, ['preflight', 'apply finished', 'preflight']);
  assert.equal(results.filter(result => result.ok && result.merged).length, 1, JSON.stringify(results));
  assert.equal(results.filter(result => result.code === 'merge-conflict').length, 1, JSON.stringify(results));
});

test('service forwards the worktree effectiveCwd to Codex, Claude and Companion workers', { timeout: 180_000 }, async t => {
  const dataDir = await makeSandbox(t, 'agy-svc-native-');
  const repoDir = await initRepo({
    root: dataDir,
    files: { 'packages/api/index.js': 'export const v = 1;\n' }
  });
  const subCwd = path.join(repoDir, 'packages', 'api');
  writeSettings(dataDir, { externalPermission: 'workspace-exec' });

  const codexCwds = [];
  const claudeCwds = [];
  const companionCwds = [];
  const adapter = {
    id: 'mock-adapter',
    modId: 'mock-mod',
    modName: 'Mock Mod',
    displayName: 'Mock Companion',
    runtime: 'node',
    entry: 'index.mjs',
    trusted: true,
    defaultModel: 'mock-model',
    capabilities: { streaming: true, resume: true, images: false, efforts: ['low'], permissions: ['read-only', 'workspace-write', 'workspace-exec'] }
  };
  const service = createExternalAgentService({
    dataDir,
    env: {},
    providerStore: createMockProviderStore(),
    listCodexModelsFn: async () => ({ available: true, path: 'fake-codex', defaultModel: 'gpt-codex', models: [] }),
    runCodexExecFn: async options => {
      codexCwds.push(options.cwd);
      return { ok: true, text: 'codex done', threadId: 'thread_wt_1', durationMs: 1 };
    },
    listClaudeModelsFn: async () => ({
      available: true,
      path: 'fake-claude',
      version: '2.1.300',
      capabilities: { permissionPromptsNone: true },
      defaultModel: 'sonnet',
      models: []
    }),
    runClaudeExecFn: async options => {
      claudeCwds.push(options.cwd);
      return { ok: true, text: 'claude done', sessionId: 'claude_wt_session', durationMs: 1 };
    },
    discoverCompanionAdaptersFn: () => ({ adapters: [adapter] }),
    runCompanionAdapterExecFn: async options => {
      companionCwds.push(options.cwd);
      return { ok: true, text: 'companion done', adapterSessionId: 'adapter_wt_session', durationMs: 1 };
    }
  });

  const codexRun = await service.runWorker({
    target: 'codex::default',
    prompt: 'codex job',
    cwd: subCwd,
    permission: 'workspace-write',
    isolateWorktree: true
  });
  assert.equal(codexRun.ok, true, codexRun.error);
  assert.equal(codexRun.worktree?.subdirRel, path.join('packages', 'api'));
  assert.equal(samePath(codexRun.cwd, path.join(codexRun.worktree.worktreePath, 'packages', 'api')), true);
  assert.equal(codexCwds.length, 1);
  assert.equal(samePath(codexCwds[0], codexRun.cwd), true);

  const claudeRun = await service.runWorker({
    target: 'claude::sonnet',
    prompt: 'claude job',
    cwd: subCwd,
    permission: 'workspace-write',
    isolateWorktree: true
  });
  assert.equal(claudeRun.ok, true, claudeRun.error);
  assert.equal(samePath(claudeRun.cwd, claudeRun.worktree.effectiveCwd), true);
  assert.equal(claudeCwds.length, 1);
  assert.equal(samePath(claudeCwds[0], claudeRun.cwd), true);

  const companionRun = await service.runWorker({
    target: 'mod:mock-adapter::default',
    prompt: 'companion job',
    cwd: subCwd,
    permission: 'workspace-write',
    isolateWorktree: true
  });
  assert.equal(companionRun.ok, true, companionRun.error);
  assert.equal(samePath(companionRun.cwd, companionRun.worktree.effectiveCwd), true);
  assert.equal(companionCwds.length, 1);
  assert.equal(samePath(companionCwds[0], companionRun.cwd), true);

  // All three isolated worktrees can be discarded independently.
  for (const run of [codexRun, claudeRun, companionRun]) {
    const discarded = await service.worktreeAction({ sessionId: run.sessionId, action: 'discard' });
    assert.equal(discarded.ok, true, discarded.error);
    assert.equal(existsSync(run.worktree.worktreePath), false);
  }
  assert.deepEqual(await listBranches(repoDir), []);
});

test('service parallel isolated batch waits through external_wait_workers', { timeout: 180_000 }, async t => {
  const dataDir = await makeSandbox(t, 'agy-svc-batch-');
  const repoDir = await initRepo({ root: dataDir, files: { 'README.md': 'main\n' } });
  writeSettings(dataDir);
  const service = createExternalAgentService({
    dataDir,
    env: {},
    providerStore: createMockProviderStore(),
    completeAgentTurnFn: directTurnMock({ delayMs: 400 })
  });
  const mcp = createExternalAgentMcpServer({ service, dataDir, env: {} });

  const launch = async prompt => JSON.parse((await mcp.handleToolCall({
    name: 'external_worker_run',
    arguments: {
      target: 'prov_wt::gpt-worktree',
      prompt,
      cwd: repoDir,
      permission: 'workspace-write',
      isolateWorktree: true,
      waitMs: 150,
      notifyOnComplete: false
    }
  })).content[0].text);

  const [first, second] = await Promise.all([launch('batch one'), launch('batch two')]);
  assert.equal(first.stillRunning, true);
  assert.equal(second.stillRunning, true);
  assert.ok(first.sessionId);
  assert.notEqual(first.sessionId, second.sessionId);

  // The live worker record carries the worktree, and a follow-up waitOnly yield forwards it.
  let yieldPayload = null;
  for (let attempt = 0; attempt < 250; attempt++) {
    const status = service.getWorkerStatus({ sessionId: first.sessionId });
    if (status.found && status.worker?.worktree) {
      yieldPayload = JSON.parse((await mcp.handleToolCall({
        name: 'external_worker_run',
        arguments: { sessionId: first.sessionId, waitOnly: true, waitMs: 0, notifyOnComplete: false }
      })).content[0].text);
      break;
    }
    await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  }
  assert.equal(yieldPayload?.stillRunning, true);
  assert.equal(yieldPayload?.worktree?.isolated, true, 'still-running payloads carry the worktree');
  assert.equal(samePath(yieldPayload?.requestedCwd, repoDir), true, 'still-running payloads carry requestedCwd');
  assert.equal(yieldPayload?.worktree?.branch, `agy-worker/${first.sessionId}`);

  const waitPayload = JSON.parse((await mcp.handleToolCall({
    name: 'external_wait_workers',
    arguments: {
      members: [{ sessionId: first.sessionId }, { sessionId: second.sessionId }],
      until: 'all',
      waitMs: 30_000,
      notifyOnComplete: false
    }
  })).content[0].text);
  assert.equal(waitPayload.ok, true, waitPayload.error);
  assert.equal(waitPayload.ready, true);
  assert.equal(waitPayload.completedCount, 2);
  for (const result of waitPayload.results) {
    assert.equal(result.ok, true, result.error);
    assert.equal(result.worktree?.isolated, true);
    assert.ok(existsSync(result.worktree.worktreePath));
  }
  for (const sid of [first.sessionId, second.sessionId]) {
    const discarded = JSON.parse((await mcp.handleToolCall({
      name: 'external_worktree_action',
      arguments: { sessionId: sid, action: 'discard' }
    })).content[0].text);
    assert.equal(discarded.ok, true, discarded.error);
  }
});

test('worktreeAction validates state, refuses read-only isolation, blocks active sessions and is idempotent', { timeout: 180_000 }, async t => {
  const dataDir = await makeSandbox(t, 'agy-svc-action-');
  const repoDir = await initRepo({ root: dataDir, files: { 'README.md': 'main\n' } });
  writeSettings(dataDir);
  let releaseWorker;
  const slowGate = { active: false, promise: null, release: null };
  slowGate.promise = new Promise(resolvePromise => { slowGate.release = resolvePromise; });
  releaseWorker = () => {
    slowGate.active = false;
    slowGate.release();
  };
  const completeAgentTurnFn = async opts => {
    const alreadyWrote = opts.messages?.some(message => message.role === 'assistant' && Array.isArray(message.toolCalls) && message.toolCalls.length > 0);
    if (!alreadyWrote) {
      return {
        ok: true,
        text: '',
        toolCalls: [{ id: 'slow_write', name: 'write_file', arguments: { path: 'slow.txt', content: 'slow\n' } }],
        usage: { inputTokens: 1, outputTokens: 1 }
      };
    }
    if (slowGate.active) await slowGate.promise;
    return { ok: true, text: 'slow done', toolCalls: [], usage: { inputTokens: 1, outputTokens: 1 } };
  };
  const service = createExternalAgentService({ dataDir, env: {}, providerStore: createMockProviderStore(), completeAgentTurnFn });

  // Validation errors.
  assert.equal((await service.worktreeAction({ sessionId: '../bad', action: 'diff' })).code, 'invalid-session-id');
  assert.equal((await service.worktreeAction({ sessionId: 'ext_missing_1', action: 'nope' })).code, 'invalid-worktree-action');
  assert.equal((await service.worktreeAction({ sessionId: 'ext_missing_1', action: 'merge', strategy: 'squash' })).code, 'invalid-merge-strategy');
  assert.equal((await service.worktreeAction({ sessionId: 'ext_missing_1', action: 'diff' })).code, 'session-not-found');

  // Read-only isolation is skipped with a fallback reason instead of creating a worktree.
  const readOnlyRun = await service.runWorker({
    target: 'prov_wt::gpt-worktree',
    prompt: 'read only run',
    cwd: repoDir,
    permission: 'read-only',
    isolateWorktree: true
  });
  assert.equal(readOnlyRun.ok, true, readOnlyRun.error);
  assert.equal(readOnlyRun.worktree, undefined);
  assert.equal(readOnlyRun.isolationFallbackReason, 'read-only-permission');
  assert.equal(samePath(readOnlyRun.cwd, repoDir), true);
  const readOnlyAction = await service.worktreeAction({ sessionId: readOnlyRun.sessionId, action: 'diff' });
  assert.equal(readOnlyAction.code, 'no-worktree');
  assert.match(readOnlyAction.error, /read-only-permission/, 'the no-worktree error explains the isolation fallback');

  // Non-isolated sessions cannot be resumed into a worktree.
  const plainRun = await service.runWorker({
    target: 'prov_wt::gpt-worktree',
    prompt: 'plain run',
    cwd: repoDir,
    permission: 'workspace-write'
  });
  assert.equal(plainRun.ok, true, plainRun.error);
  assert.equal(plainRun.worktree, undefined);
  assert.equal(plainRun.isolationFallbackReason, undefined);
  const resumeUnsupported = await service.runWorker({
    sessionId: plainRun.sessionId,
    prompt: 'try isolating',
    cwd: repoDir,
    isolateWorktree: true
  });
  assert.equal(resumeUnsupported.ok, false);
  assert.equal(resumeUnsupported.code, 'worktree-resume-unsupported');

  // Invalid isolateWorktree / ephemeral combinations.
  const invalidIsolate = await service.runWorker({
    target: 'prov_wt::gpt-worktree',
    prompt: 'bad isolate',
    cwd: repoDir,
    isolateWorktree: 'yes'
  });
  assert.equal(invalidIsolate.code, 'invalid-isolate-worktree');
  const ephemeralConflict = await service.runWorker({
    target: 'codex::default',
    prompt: 'bad ephemeral',
    cwd: repoDir,
    permission: 'workspace-write',
    isolateWorktree: true,
    ephemeral: true
  });
  assert.equal(ephemeralConflict.code, 'ephemeral-worktree-conflict');

  // A running isolated session blocks merge/discard but still allows diff.
  slowGate.active = true;
  const slowPromise = service.runWorker({
    target: 'prov_wt::gpt-worktree',
    prompt: 'slow isolated run',
    cwd: repoDir,
    permission: 'workspace-write',
    isolateWorktree: true
  });
  const slowSessionId = await (async () => {
    for (let attempt = 0; attempt < 200; attempt++) {
      const record = readdirSync(path.join(dataDir, 'external-workers', 'sessions'))
        .map(name => JSON.parse(readFileSync(path.join(dataDir, 'external-workers', 'sessions', name), 'utf8')))
        .find(item => item.worktree?.isolated === true && item.worktree?.status === 'active');
      if (record) return record.sessionId;
      await new Promise(resolvePromise => setTimeout(resolvePromise, 10));
    }
    return '';
  })();
  assert.ok(slowSessionId, 'isolated session record was persisted');
  const blockedMerge = await service.worktreeAction({ sessionId: slowSessionId, action: 'merge' });
  assert.equal(blockedMerge.ok, false);
  assert.equal(blockedMerge.code, 'session-active');
  const blockedDiscard = await service.worktreeAction({ sessionId: slowSessionId, action: 'discard' });
  assert.equal(blockedDiscard.code, 'session-active');
  const allowedDiff = await service.worktreeAction({ sessionId: slowSessionId, action: 'diff' });
  assert.equal(allowedDiff.ok, true, allowedDiff.error);
  releaseWorker?.();
  const slowResult = await slowPromise;
  assert.equal(slowResult.ok, true, slowResult.error);

  // Discard is idempotent, and closed worktrees reject merge.
  const firstDiscard = await service.worktreeAction({ sessionId: slowSessionId, action: 'discard' });
  assert.equal(firstDiscard.ok, true, firstDiscard.error);
  assert.equal(firstDiscard.discarded, true);
  const secondDiscard = await service.worktreeAction({ sessionId: slowSessionId, action: 'discard' });
  assert.equal(secondDiscard.ok, true);
  assert.equal(secondDiscard.code, 'worktree-already-discarded');
  assert.equal(secondDiscard.discarded, false);
  const closedMerge = await service.worktreeAction({ sessionId: slowSessionId, action: 'merge' });
  assert.equal(closedMerge.ok, false);
  assert.equal(closedMerge.code, 'worktree-already-discarded');
  const closedDiff = await service.worktreeAction({ sessionId: slowSessionId, action: 'diff' });
  assert.equal(closedDiff.code, 'worktree-already-discarded');
  const persisted = service.getSessionDetail({ sessionId: slowSessionId }).session;
  assert.equal(persisted.worktree.status, 'discarded');

  // Closing the session then resuming must reuse the recorded requested cwd, never the deleted worktree.
  const resumedAfterClose = await service.runWorker({
    sessionId: slowSessionId,
    prompt: 'after discard',
    cwd: repoDir,
    permission: 'workspace-write'
  });
  assert.equal(resumedAfterClose.ok, true, resumedAfterClose.error);
  assert.equal(samePath(resumedAfterClose.cwd, repoDir), true);
  assert.equal(resumedAfterClose.worktree?.status, 'discarded');

  // Disabled feature.
  writeSettings(dataDir, { externalSubagents: false });
  const disabled = await service.worktreeAction({ sessionId: slowSessionId, action: 'diff' });
  assert.equal(disabled.ok, false);
  assert.equal(disabled.code, 'disabled');
});

test('pruneWorktrees marks pruned sessions and keeps active worktrees', { timeout: 180_000 }, async t => {
  const dataDir = await makeSandbox(t, 'agy-svc-prune-');
  const repoDir = await initRepo({ root: dataDir, files: { 'README.md': 'main\n' } });
  writeSettings(dataDir);
  const service = createExternalAgentService({
    dataDir,
    env: {},
    providerStore: createMockProviderStore(),
    completeAgentTurnFn: directTurnMock()
  });
  const stale = await service.runWorker({
    target: 'prov_wt::gpt-worktree',
    prompt: 'stale worker',
    cwd: repoDir,
    permission: 'workspace-write',
    isolateWorktree: true
  });
  assert.equal(stale.ok, true, stale.error);
  const pruned = await service.pruneWorktrees({ maxAgeMs: 0, extraActiveSessionIds: [] });
  assert.equal(pruned.ok, true);
  assert.deepEqual(pruned.removedSessionIds, [stale.sessionId]);
  assert.equal(existsSync(stale.worktree.worktreePath), false);
  const detail = service.getSessionDetail({ sessionId: stale.sessionId }).session;
  assert.equal(detail.worktree.status, 'pruned');
  assert.equal((await service.worktreeAction({ sessionId: stale.sessionId, action: 'diff' })).code, 'worktree-already-discarded');
  assert.deepEqual(await listBranches(repoDir), []);

  // extraActiveSessionIds protects a worktree from the sweep.
  const protectedRun = await service.runWorker({
    target: 'prov_wt::gpt-worktree',
    prompt: 'protected worker',
    cwd: repoDir,
    permission: 'workspace-write',
    isolateWorktree: true
  });
  const protectedSweep = await service.pruneWorktrees({ maxAgeMs: 0, extraActiveSessionIds: [protectedRun.sessionId] });
  assert.deepEqual(protectedSweep.removedSessionIds, []);
  assert.equal(existsSync(protectedRun.worktree.worktreePath), true);
  await service.worktreeAction({ sessionId: protectedRun.sessionId, action: 'discard' });
});

// ---------------------------------------------------------------------------
// Repository lock recovery and cleanup
// ---------------------------------------------------------------------------

async function repositoryLockPath(repoDir) {
  const commonDir = (await git(['rev-parse', '--git-common-dir'], repoDir)).trim();
  return path.join(path.resolve(repoDir, commonDir), 'agy-worker-operation.lock');
}

async function deadProcessPid() {
  const child = childProcess.spawn(process.execPath, ['-e', ''], { stdio: 'ignore', windowsHide: true });
  await new Promise((resolvePromise, rejectPromise) => {
    child.once('error', rejectPromise);
    child.once('exit', () => resolvePromise());
  });
  return child.pid;
}

async function spawnLiveProcess() {
  const child = childProcess.spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
    stdio: 'ignore',
    windowsHide: true
  });
  await new Promise((resolvePromise, rejectPromise) => {
    child.once('spawn', resolvePromise);
    child.once('error', rejectPromise);
  });
  return child;
}

async function stopChildProcess(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  await new Promise(resolvePromise => {
    const timer = setTimeout(() => {
      child.unref?.();
      resolvePromise();
    }, 2_000);
    timer.unref?.();
    child.once('exit', () => {
      clearTimeout(timer);
      resolvePromise();
    });
    child.kill();
  });
}

test('repository lock recovers stale locks left by dead or expired processes', { timeout: 60_000 }, async t => {
  const root = await makeSandbox(t, 'agy-wt-lock-stale-');
  const repoDir = await initRepo({ root, files: { 'README.md': 'main\n' } });
  const worktreeBaseDir = path.join(root, 'worktrees');
  const lockPath = await repositoryLockPath(repoDir);

  const deadPid = await deadProcessPid();
  const discardTarget = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_lock_dead', worktreeBaseDir });
  writeFileSync(lockPath, JSON.stringify({ pid: deadPid, createdAt: Date.now(), token: 'dead-owner-token' }));
  const discarded = await discardWorkerWorktree(discardTarget.worktree, { worktreeBaseDir });
  assert.equal(discarded.ok, true, discarded.error);
  assert.equal(discarded.discarded, true);
  assert.equal(existsSync(lockPath), false, 'dead owner lock is removed after recovery');
  assert.equal(existsSync(`${lockPath}.reap`), false, 'reap guard is removed after recovery');

  const mergeTarget = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_lock_expired', worktreeBaseDir });
  await writeFile(path.join(mergeTarget.worktree.worktreePath, 'README.md'), 'merged after stale lock\n');
  writeFileSync(lockPath, JSON.stringify({
    pid: process.pid,
    createdAt: Date.now() - 11 * 60_000,
    token: 'expired-owner-token'
  }));
  const merged = await mergeWorkerWorktree(mergeTarget.worktree, { worktreeBaseDir });
  assert.equal(merged.ok, true, merged.error);
  assert.equal(merged.merged, true);
  assert.equal(readFileSync(path.join(repoDir, 'README.md'), 'utf8'), 'merged after stale lock\n');
  assert.equal(existsSync(lockPath), false, 'expired owner lock is removed after recovery');
  assert.equal(existsSync(`${lockPath}.reap`), false, 'reap guard is removed after recovery');

  const emptyAgedTarget = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_lock_empty_aged', worktreeBaseDir });
  writeFileSync(lockPath, '');
  const past = new Date(Date.now() - 5_000);
  utimesSync(lockPath, past, past);
  const agedDiscarded = await discardWorkerWorktree(emptyAgedTarget.worktree, { worktreeBaseDir });
  assert.equal(agedDiscarded.ok, true, agedDiscarded.error);
  assert.equal(agedDiscarded.discarded, true);
  assert.equal(existsSync(lockPath), false, 'aged empty lock is removed after recovery');
  assert.equal(existsSync(`${lockPath}.reap`), false, 'reap guard is removed after recovery');
});

test('repository lock preserves a live owner lock and times out busy', { timeout: 60_000 }, async t => {
  const root = await makeSandbox(t, 'agy-wt-lock-live-');
  const repoDir = await initRepo({ root, files: { 'README.md': 'main\n' } });
  const worktreeBaseDir = path.join(root, 'worktrees');
  const lockPath = await repositoryLockPath(repoDir);
  const { worktree } = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_lock_live', worktreeBaseDir });
  const live = await spawnLiveProcess();
  const lockText = JSON.stringify({ pid: live.pid, createdAt: Date.now(), token: 'live-owner-token' });
  writeFileSync(lockPath, lockText);
  try {
    await assertRejectsCode(
      () => discardWorkerWorktree(worktree, { worktreeBaseDir, timeoutMs: 1_000 }),
      'worktree-repository-busy',
      'live owner lock'
    );
    assert.equal(existsSync(lockPath), true, 'live owner lock is preserved');
    assert.equal(readFileSync(lockPath, 'utf8'), lockText, 'live owner lock content is untouched');
    assert.equal(existsSync(`${lockPath}.reap`), false);

    writeFileSync(lockPath, '');
    const now = new Date();
    utimesSync(lockPath, now, now);
    await assertRejectsCode(
      () => discardWorkerWorktree(worktree, { worktreeBaseDir, timeoutMs: 1_000 }),
      'worktree-repository-busy',
      'fresh empty lock within grace window'
    );
    assert.equal(existsSync(lockPath), true, 'fresh empty lock is not reaped during grace window');
    assert.equal(readFileSync(lockPath, 'utf8'), '');
    assert.equal(existsSync(`${lockPath}.reap`), false);
  } finally {
    await stopChildProcess(live);
  }
});

test('repository lock treats EPERM from process.kill as a live owner', { timeout: 60_000 }, async t => {
  const root = await makeSandbox(t, 'agy-wt-lock-eperm-');
  const repoDir = await initRepo({ root, files: { 'README.md': 'main\n' } });
  const worktreeBaseDir = path.join(root, 'worktrees');
  const lockPath = await repositoryLockPath(repoDir);
  const { worktree } = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_lock_eperm', worktreeBaseDir });
  const fakePid = 0x7ffffff0;
  const lockText = JSON.stringify({ pid: fakePid, createdAt: Date.now(), token: 'eperm-owner-token' });
  writeFileSync(lockPath, lockText);
  const originalKill = process.kill;
  const mock = t.mock.method(process, 'kill', (pid, signal) => {
    if (pid === fakePid) {
      const err = new Error('operation not permitted');
      err.code = 'EPERM';
      throw err;
    }
    return originalKill.call(process, pid, signal);
  });
  try {
    await assertRejectsCode(
      () => discardWorkerWorktree(worktree, { worktreeBaseDir, timeoutMs: 1_000 }),
      'worktree-repository-busy',
      'EPERM owner lock'
    );
    assert.equal(existsSync(lockPath), true, 'EPERM owner lock is preserved');
    assert.equal(readFileSync(lockPath, 'utf8'), lockText, 'EPERM owner lock content is untouched');
    assert.equal(existsSync(`${lockPath}.reap`), false);
  } finally {
    mock.mock.restore();
  }
});

test('repository lock release retries EPERM unlink failures without masking discard results', { timeout: 60_000 }, async t => {
  const root = await makeSandbox(t, 'agy-wt-lock-release-');
  const repoDir = await initRepo({ root, files: { 'README.md': 'main\n' } });
  const worktreeBaseDir = path.join(root, 'worktrees');
  const lockPath = await repositoryLockPath(repoDir);
  const { worktree } = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_lock_unlink_retry', worktreeBaseDir });
  const originalUnlinkSync = fs.unlinkSync;
  let attempts = 0;
  const mock = t.mock.method(fs, 'unlinkSync', target => {
    if (samePath(target, lockPath)) {
      attempts += 1;
      const err = new Error('operation not permitted');
      err.code = 'EPERM';
      throw err;
    }
    return originalUnlinkSync(target);
  });
  syncBuiltinESMExports();
  let result;
  try {
    result = await discardWorkerWorktree(worktree, { worktreeBaseDir });
  } finally {
    mock.mock.restore();
    syncBuiltinESMExports();
  }
  assert.equal(result.ok, true, result.error);
  assert.equal(result.discarded, true);
  assert.ok(attempts > 1, `expected unlinkSync to be retried, saw ${attempts} attempt(s)`);
});

test('repository lock release failures do not mask operation errors', { timeout: 60_000 }, async t => {
  const root = await makeSandbox(t, 'agy-wt-lock-error-');
  const repoDir = await initRepo({ root, files: { 'README.md': 'main\n' } });
  const worktreeBaseDir = path.join(root, 'worktrees');
  const lockPath = await repositoryLockPath(repoDir);
  const { worktree } = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_lock_error', worktreeBaseDir });
  const customError = new Error('beforeWrite exploded');
  customError.code = 'custom-before-write';
  const originalUnlinkSync = fs.unlinkSync;
  let attempts = 0;
  const mock = t.mock.method(fs, 'unlinkSync', target => {
    if (samePath(target, lockPath)) {
      attempts += 1;
      const err = new Error('resource busy');
      err.code = 'EBUSY';
      throw err;
    }
    return originalUnlinkSync(target);
  });
  syncBuiltinESMExports();
  let caught;
  try {
    await mergeWorkerWorktree(worktree, {
      worktreeBaseDir,
      beforeWrite: () => { throw customError; }
    });
  } catch (err) {
    caught = err;
  } finally {
    mock.mock.restore();
    syncBuiltinESMExports();
  }
  assert.equal(caught, customError);
  assert.ok(attempts > 1, `expected unlinkSync to be retried, saw ${attempts} attempt(s)`);
});

test('repository lock release does not remove a lock taken over by another owner', { timeout: 60_000 }, async t => {
  const root = await makeSandbox(t, 'agy-wt-lock-takeover-');
  const repoDir = await initRepo({ root, files: { 'README.md': 'main\n' } });
  const worktreeBaseDir = path.join(root, 'worktrees');
  const lockPath = await repositoryLockPath(repoDir);
  const { worktree } = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_lock_takeover', worktreeBaseDir });
  const replacement = { pid: process.pid, createdAt: Date.now(), token: 'replacement-owner-token' };
  const result = await discardWorkerWorktree(worktree, {
    worktreeBaseDir,
    afterWrite: () => {
      writeFileSync(lockPath, JSON.stringify(replacement));
    }
  });
  assert.equal(result.ok, true, result.error);
  assert.equal(result.discarded, true);
  assert.equal(existsSync(lockPath), true, 'replacement lock is preserved');
  assert.deepEqual(JSON.parse(readFileSync(lockPath, 'utf8')), replacement);
  assert.equal(existsSync(`${lockPath}.reap`), false);
});

test('repository lock recovers abandoned same-PID locks while respecting active in-process locks', { timeout: 60_000 }, async t => {
  const root = await makeSandbox(t, 'agy-wt-lock-same-pid-');
  const repoDir = await initRepo({ root, files: { 'README.md': 'main\n' } });
  const worktreeBaseDir = path.join(root, 'worktrees');
  const lockPath = await repositoryLockPath(repoDir);

  // 1. Fresh same-PID lock with an unregistered token is immediately recognized as abandoned and recovered.
  const abandonedTarget = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_lock_same_pid_abandoned', worktreeBaseDir });
  writeFileSync(lockPath, JSON.stringify({
    pid: process.pid,
    createdAt: Date.now(),
    token: 'abandoned-same-pid-token'
  }));
  const abandonedResult = await discardWorkerWorktree(abandonedTarget.worktree, { worktreeBaseDir });
  assert.equal(abandonedResult.ok, true, abandonedResult.error);
  assert.equal(abandonedResult.discarded, true);
  assert.equal(existsSync(lockPath), false, 'abandoned same-PID lock is removed after recovery');
  assert.equal(existsSync(`${lockPath}.reap`), false, 'reap guard is removed after recovery');

  // 2. A same-process release whose unlinkSync fails with EPERM leaves a fresh lock file on disk,
  //    but the next operation in this process immediately reaps it instead of self-deadlocking.
  const failedReleaseTarget = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_lock_same_pid_eperm', worktreeBaseDir });
  const followUpTarget = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_lock_same_pid_followup', worktreeBaseDir });
  await writeFile(path.join(followUpTarget.worktree.worktreePath, 'README.md'), 'merged after failed release\n');
  const originalUnlinkSync = fs.unlinkSync;
  const unlinkMock = t.mock.method(fs, 'unlinkSync', target => {
    if (samePath(target, lockPath)) {
      const err = new Error('operation not permitted');
      err.code = 'EPERM';
      throw err;
    }
    return originalUnlinkSync(target);
  });
  syncBuiltinESMExports();
  try {
    const firstDiscard = await discardWorkerWorktree(failedReleaseTarget.worktree, { worktreeBaseDir });
    assert.equal(firstDiscard.ok, true, firstDiscard.error);
    assert.equal(existsSync(lockPath), true, 'lock file remains after EPERM unlink failure');
    assert.equal(JSON.parse(readFileSync(lockPath, 'utf8')).pid, process.pid);
  } finally {
    unlinkMock.mock.restore();
    syncBuiltinESMExports();
  }
  const followUpMerge = await mergeWorkerWorktree(followUpTarget.worktree, { worktreeBaseDir });
  assert.equal(followUpMerge.ok, true, followUpMerge.error);
  assert.equal(followUpMerge.merged, true);
  assert.equal(readFileSync(path.join(repoDir, 'README.md'), 'utf8'), 'merged after failed release\n');
  assert.equal(existsSync(lockPath), false, 'leftover same-PID lock is cleaned up by the next operation');
  assert.equal(existsSync(`${lockPath}.reap`), false);

  // 3. An active in-process lock is still respected and blocks concurrent same-process operations.
  const activeHolder = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_lock_same_pid_active', worktreeBaseDir });
  const concurrentCaller = await createWorkerWorktree({ cwd: repoDir, sessionId: 'ext_lock_same_pid_waiter', worktreeBaseDir });
  let markHolderEntered;
  const holderEntered = new Promise(resolvePromise => { markHolderEntered = resolvePromise; });
  let releaseHolder;
  const holderGate = new Promise(resolvePromise => { releaseHolder = resolvePromise; });
  const originalExecFile = childProcess.execFile;
  let pausedOnce = false;
  const execMock = t.mock.method(childProcess, 'execFile', (command, args, options, callback) => {
    if (
      !pausedOnce &&
      command === 'git' &&
      Array.isArray(args) &&
      args.includes('worktree') &&
      args.includes('remove') &&
      args.some(arg => samePath(arg, activeHolder.worktree.worktreePath))
    ) {
      pausedOnce = true;
      markHolderEntered();
      holderGate.then(() => originalExecFile(command, args, options, callback));
      return {};
    }
    return originalExecFile(command, args, options, callback);
  });
  syncBuiltinESMExports();
  let holderPromise;
  try {
    holderPromise = discardWorkerWorktree(activeHolder.worktree, { worktreeBaseDir });
    await holderEntered;
    assert.equal(existsSync(lockPath), true, 'active holder created the repository lock');
    const activeLockText = readFileSync(lockPath, 'utf8');
    assert.equal(JSON.parse(activeLockText).pid, process.pid);

    await assertRejectsCode(
      () => discardWorkerWorktree(concurrentCaller.worktree, { worktreeBaseDir, timeoutMs: 1_000 }),
      'worktree-repository-busy',
      'active in-process repository lock'
    );
    assert.equal(existsSync(lockPath), true, 'active in-process lock is preserved');
    assert.equal(readFileSync(lockPath, 'utf8'), activeLockText, 'active in-process lock content is untouched');
    assert.equal(existsSync(`${lockPath}.reap`), false);
  } finally {
    releaseHolder?.();
    if (holderPromise) {
      const holderResult = await holderPromise;
      assert.equal(holderResult.ok, true, holderResult.error);
      assert.equal(holderResult.discarded, true);
    }
    execMock.mock.restore();
    syncBuiltinESMExports();
  }
  assert.equal(existsSync(lockPath), false, 'active holder removed its lock on exit');
  const afterRelease = await discardWorkerWorktree(concurrentCaller.worktree, { worktreeBaseDir });
  assert.equal(afterRelease.ok, true, afterRelease.error);
  assert.equal(afterRelease.discarded, true);
});

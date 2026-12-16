import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const UPSTREAM_URL = 'https://github.com/WhiteBr1ck/agy-powertools.git';
const UPSTREAM_REPO = 'WhiteBr1ck/agy-powertools';
const FORK_REPO = 'csszyft/agy-powertools';
const SYNC_BRANCH_RE = /^sync\/v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function parseArgs(argv) {
  const opts = {
    branch: '',
    dryRun: false,
    reportPath: '/tmp/auto-land-report.json'
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--branch') {
      const val = argv[++i];
      if (!val) throw new Error('--branch requires a value');
      opts.branch = val;
    } else if (arg.startsWith('--branch=')) {
      opts.branch = arg.slice('--branch='.length);
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--report-path') {
      const val = argv[++i];
      if (!val) throw new Error('--report-path requires a value');
      opts.reportPath = val;
    } else if (arg.startsWith('--report-path=')) {
      opts.reportPath = arg.slice('--report-path='.length);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  if (!opts.branch) {
    throw new Error('--branch <sync/v...> is required');
  }
  if (!SYNC_BRANCH_RE.test(opts.branch)) {
    throw new Error(`Invalid sync branch name "${opts.branch}": expected sync/v<version>`);
  }
  return opts;
}

function runCmd(cmd, args, { cwd = root, allowFailure = false, env = process.env } = {}) {
  const res = spawnSync(cmd, args, {
    cwd,
    env,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
  });
  const stdout = res.stdout || '';
  const stderr = res.stderr || '';
  const status = res.status ?? (res.error ? 1 : 0);
  if (res.error && !allowFailure) throw res.error;
  if (status !== 0 && !allowFailure) {
    const tail = (stderr + '\n' + stdout).trim().split(/\r?\n/).slice(-40).join('\n');
    const err = new Error(`Command failed (${status}): ${cmd} ${args.join(' ')}\n${tail}`);
    err.status = status;
    err.stdout = stdout;
    err.stderr = stderr;
    throw err;
  }
  return { status, stdout, stderr };
}

function git(args, options) {
  return runCmd('git', args, options);
}

function readPackageVersion(dir = root) {
  return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version;
}

function writeSummary(markdown) {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryPath) return;
  appendFileSync(summaryPath, markdown.endsWith('\n') ? markdown : markdown + '\n', 'utf8');
}

function writeReport(reportPath, report) {
  const abs = resolve(root, reportPath);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, JSON.stringify(report, null, 2) + '\n', 'utf8');
}

function ensureUpstreamRemote() {
  const cur = git(['remote', 'get-url', 'upstream'], { allowFailure: true });
  if (cur.status !== 0) {
    git(['remote', 'add', 'upstream', UPSTREAM_URL]);
  } else if (cur.stdout.trim() !== UPSTREAM_URL) {
    git(['remote', 'set-url', 'upstream', UPSTREAM_URL]);
  }
}

function dryRunCleanRef(refOrTree) {
  const tmp = mkdtempSync(join(tmpdir(), 'agy-land-dryrun-'));
  try {
    const tarFile = join(tmp, 'tree.tar');
    const stageDir = join(tmp, 'tree');
    mkdirSync(stageDir, { recursive: true });
    git(['archive', '--format=tar', '-o', tarFile, refOrTree]);
    runCmd('tar', ['-xf', tarFile, '-C', stageDir]);
    rmSync(tarFile, { force: true });
    const res = runCmd(process.execPath, [join(root, 'custom-patches', 'apply-custom-patches.mjs'), '--dry-run', stageDir], {
      cwd: root,
      allowFailure: true
    });
    const raw = res.stdout.trim();
    if (!raw.startsWith('{')) {
      throw new Error(`Dry-run did not return JSON for ${refOrTree}: ${res.stderr || res.stdout}`);
    }
    const parsed = JSON.parse(raw);
    return {
      version: parsed.version || readPackageVersion(stageDir),
      summary: parsed.summary,
      needsAdaptation: parsed.needsAdaptation || []
    };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

function runNpmTestWithRetry() {
  const first = runCmd('npm', ['test'], { allowFailure: true });
  if (first.status === 0) return;
  const tail = (first.stderr + '\n' + first.stdout).trim().split(/\r?\n/).slice(-25).join('\n');
  console.log(`::warning::npm test failed on first attempt (status ${first.status}); retrying once to guard against transient timing flakes.\n${tail}`);
  runCmd('npm', ['test']);
}

function formatDualBaselineSection(headReport, betaReport, mainReport) {
  const fmt = (label, rep) => {
    if (!rep) return `- ${label}: not checked`;
    const s = rep.summary || {};
    const status = (s.skipped === 0 && s.error === 0 && (!rep.needsAdaptation || rep.needsAdaptation.length === 0))
      ? 'PASS'
      : 'NEEDS ADAPTATION';
    const items = (rep.needsAdaptation || []).map(a => `  - \`${a.module}\` / \`${a.file || '-'}\` / \`${a.anchor || '-'}\`: ${a.reason}`).join('\n');
    return `- ${label} (\`v${rep.version}\`): **${status}** (applied=${s.applied ?? 0}, superseded=${s.superseded ?? 0}, skipped=${s.skipped ?? 0}, error=${s.error ?? 0})${items ? '\n' + items : ''}`;
  };
  return [fmt('HEAD (sync branch)', headReport), fmt('upstream/beta', betaReport), fmt('upstream/main', mainReport)].join('\n');
}

function readLocalCompanionVersions() {
  const list = [];
  const compRoot = join(root, 'companions');
  if (!existsSync(compRoot)) return list;
  for (const name of ['agy-powertools-mods-custom-ui', 'agy-powertools-mods-greeting', 'agy-powertools-mods-rt-login']) {
    const p = join(compRoot, name, 'plugin.json');
    if (!existsSync(p)) continue;
    const ver = JSON.parse(readFileSync(p, 'utf8')).version;
    list.push(`${name}-v${ver}.zip`);
  }
  return list;
}

function buildReleaseNotes({ version, branch, landedCommits, betaReport, mainReport, companions }) {
  const commitBullets = landedCommits.length
    ? landedCommits.map(line => `- ${line}`).join('\n')
    : '- Synced upstream updates and verified custom patches';
  const compBullets = (companions || []).map(zip => {
    const match = /^(agy-powertools-mods-[a-z0-9-]+)-v(.+)\.zip$/.exec(zip);
    return match ? `- \`${match[1]}\` v${match[2]}` : `- \`${zip}\``;
  }).join('\n');
  return [
    `## v${version} (Fork Edition)`,
    '',
    `- 自动验收并合入同步分支 \`${branch}\`（同步上游 \`${UPSTREAM_REPO}\` 至 \`v${version}\`）。`,
    `- 双基线自定义补丁检查：\`upstream/beta\` (${betaReport.summary.skipped} skipped / ${betaReport.summary.error} error)、\`upstream/main\` (${mainReport.summary.skipped} skipped / ${mainReport.summary.error} error)。`,
    '',
    '### 合入提交',
    commitBullets,
    ...(compBullets ? ['', '### 伴生插件', compBullets] : [])
  ].join('\n') + '\n';
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const report = {
    at: new Date().toISOString(),
    branch: opts.branch,
    dryRun: opts.dryRun,
    status: 'unknown',
    version: null,
    headSha: git(['rev-parse', '--short', 'HEAD']).stdout.trim(),
    originMainSha: null,
    landedCommits: [],
    headDryRun: null,
    betaDryRun: null,
    mainDryRun: null,
    releaseBuild: null,
    releaseUrl: null,
    branchDeleted: false,
    error: null
  };

  const distDir = join(root, 'dist');
  try {
    ensureUpstreamRemote();
    git(['fetch', '--no-tags', 'upstream', 'beta', 'main']);
    git(['fetch', '--no-tags', 'origin', 'main:refs/remotes/origin/main']);

    report.originMainSha = git(['rev-parse', '--short', 'origin/main']).stdout.trim();
    const isAncestor = git(['merge-base', '--is-ancestor', 'origin/main', 'HEAD'], { allowFailure: true }).status === 0;
    if (!isAncestor) {
      throw new Error(`origin/main (${report.originMainSha}) is not an ancestor of HEAD (${report.headSha}); refusing non-fast-forward landing.`);
    }

    report.version = readPackageVersion();
    const expectedBranch = `sync/v${report.version}`;
    if (opts.branch !== expectedBranch) {
      throw new Error(`Branch "${opts.branch}" does not match package.json version "${report.version}" (expected "${expectedBranch}").`);
    }

    const logRes = git(['log', '--oneline', 'origin/main..HEAD']);
    report.landedCommits = logRes.stdout.trim() ? logRes.stdout.trim().split(/\r?\n/) : [];
    if (report.landedCommits.length === 0) {
      report.status = 'already-landed';
      writeReport(opts.reportPath, report);
      writeSummary([
        `### Auto-Land Sync Branch (\`${opts.branch}\`)`,
        '',
        `- Status: **already-landed** (HEAD \`${report.headSha}\` already matches \`origin/main\`)`
      ].join('\n'));
      return;
    }

    report.headDryRun = dryRunCleanRef('HEAD');
    if (report.headDryRun.summary.skipped > 0 || report.headDryRun.summary.error > 0 || report.headDryRun.needsAdaptation.length > 0) {
      throw new Error(`HEAD patch dry-run failed: ${JSON.stringify(report.headDryRun.needsAdaptation)}`);
    }

    report.betaDryRun = dryRunCleanRef('upstream/beta');
    if (report.betaDryRun.summary.skipped > 0 || report.betaDryRun.summary.error > 0 || report.betaDryRun.needsAdaptation.length > 0) {
      throw new Error(`upstream/beta patch dry-run failed: ${JSON.stringify(report.betaDryRun.needsAdaptation)}`);
    }

    report.mainDryRun = dryRunCleanRef('upstream/main');
    const mainNeedsAdapt = report.mainDryRun.summary.skipped > 0 || report.mainDryRun.summary.error > 0 || report.mainDryRun.needsAdaptation.length > 0;
    if (mainNeedsAdapt) {
      console.log(`::warning::upstream/main custom-patch dry-run reported ${report.mainDryRun.needsAdaptation.length} module(s) needing adaptation.`);
    }

    runNpmTestWithRetry();
    runCmd(process.execPath, ['custom-patches/verify-patches.mjs', '.']);
    runCmd(process.execPath, [
      '--test',
      'custom-patches/tests/companion-hub.test.mjs',
      'custom-patches/tests/rt-login-dialog.test.mjs',
      'custom-patches/tests/swarm-plan.test.mjs'
    ]);

    rmSync(distDir, { recursive: true, force: true });
    const buildRes = runCmd(process.execPath, ['scripts/build-release.mjs', 'dist']);
    const jsonLine = buildRes.stdout.trim().split(/\r?\n/).at(-1);
    report.releaseBuild = JSON.parse(jsonLine);

    if (opts.dryRun) {
      report.status = 'dry-run-passed';
      writeReport(opts.reportPath, report);
      writeSummary([
        `### Auto-Land Sync Branch Dry-Run Passed (\`${opts.branch}\`)`,
        '',
        `- Version: \`v${report.version}\` (\`${report.headSha}\` -> \`origin/main\` \`${report.originMainSha}\`)`,
        formatDualBaselineSection(report.headDryRun, report.betaDryRun, report.mainDryRun)
      ].join('\n'));
      return;
    }

    git(['push', 'origin', 'HEAD:refs/heads/main']);

    const delRes = git(['push', 'origin', '--delete', opts.branch], { allowFailure: true });
    report.branchDeleted = delRes.status === 0;

    const tag = `v${report.version}`;
    const remoteTag = git(['ls-remote', '--tags', 'origin', `refs/tags/${tag}`]).stdout.trim();
    if (!remoteTag) {
      const notesTmp = mkdtempSync(join(tmpdir(), 'agy-land-notes-'));
      try {
        git(['tag', '-a', tag, '-m', `${tag} (Fork Edition)`]);
        git(['push', 'origin', `refs/tags/${tag}`]);

        const notesPath = join(notesTmp, 'notes.md');
        const companions = report.releaseBuild?.companions || readLocalCompanionVersions();
        writeFileSync(notesPath, buildReleaseNotes({
          version: report.version,
          branch: opts.branch,
          landedCommits: report.landedCommits,
          betaReport: report.betaDryRun,
          mainReport: report.mainDryRun,
          companions
        }), 'utf8');

        const existingRel = runCmd('gh', ['release', 'view', tag, '-R', FORK_REPO], { allowFailure: true });
        const distFiles = readdirSync(distDir).sort().map(f => join('dist', f));

        if (existingRel.status === 0) {
          runCmd('gh', ['release', 'upload', tag, '-R', FORK_REPO, ...distFiles, '--clobber']);
          runCmd('gh', [
            'release', 'edit', tag, '-R', FORK_REPO,
            '--title', `${tag} (Fork Edition)`,
            '--notes-file', notesPath,
            '--prerelease=false',
            '--latest'
          ]);
        } else {
          const relRes = runCmd('gh', [
            'release', 'create', tag, '-R', FORK_REPO,
            ...distFiles,
            '--title', `${tag} (Fork Edition)`,
            '--notes-file', notesPath,
            '--prerelease=false',
            '--latest'
          ]);
          report.releaseUrl = relRes.stdout.trim();
        }
        if (!report.releaseUrl) {
          report.releaseUrl = `https://github.com/${FORK_REPO}/releases/tag/${tag}`;
        }
      } finally {
        rmSync(notesTmp, { recursive: true, force: true });
      }
    }

    report.status = 'landed';
    writeReport(opts.reportPath, report);
    writeSummary([
      `### Auto-Land Sync Branch Succeeded (\`${opts.branch}\`)`,
      '',
      `- Landed \`${report.headSha}\` onto \`main\` (\`v${report.version}\`)`,
      `- Sync branch deleted: \`${report.branchDeleted}\``,
      ...(report.releaseUrl ? [`- Release: ${report.releaseUrl}`] : []),
      formatDualBaselineSection(report.headDryRun, report.betaDryRun, report.mainDryRun),
      '',
      '#### Landed commits',
      ...report.landedCommits.map(c => `- ${c}`)
    ].join('\n'));
  } catch (err) {
    report.status = 'failed';
    report.error = err?.message || String(err);
    try { writeReport(opts.reportPath, report); } catch {}
    try {
      writeSummary([
        `### Auto-Land Sync Branch Failed (\`${opts.branch}\`)`,
        '',
        `- Error: ${report.error}`,
        formatDualBaselineSection(report.headDryRun, report.betaDryRun, report.mainDryRun)
      ].join('\n'));
    } catch {}
    console.error(report.error);
    process.exitCode = 1;
  } finally {
    rmSync(distDir, { recursive: true, force: true });
  }
}

await main();

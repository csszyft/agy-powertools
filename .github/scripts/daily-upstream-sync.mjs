import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const UPSTREAM_URL = 'https://github.com/WhiteBr1ck/agy-powertools.git';
const UPSTREAM_REPO = 'WhiteBr1ck/agy-powertools';
const FORK_REPO = 'csszyft/agy-powertools';
const BRANDED_CONFLICT_FILES = new Set(['README.md', 'README_EN.md', 'docs/INSTALL_AGENT.md']);

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function parseArgs(argv) {
  const opts = {
    upstreamRef: 'beta',
    dryRun: false,
    publishRelease: false,
    reportPath: 'sync-report.json'
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--upstream-ref') {
      const val = argv[++i];
      if (!val) throw new Error('--upstream-ref requires a value');
      opts.upstreamRef = val;
    } else if (arg.startsWith('--upstream-ref=')) {
      opts.upstreamRef = arg.slice('--upstream-ref='.length);
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--publish-release') {
      opts.publishRelease = true;
    } else if (arg === '--no-publish-release') {
      opts.publishRelease = false;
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
  if (!/^[A-Za-z0-9._/-]+$/.test(opts.upstreamRef)) {
    throw new Error(`Invalid --upstream-ref: ${opts.upstreamRef}`);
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
  const tmp = mkdtempSync(join(tmpdir(), 'agy-sync-dryrun-'));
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

function reapplyForkBranding(filePath, upstreamContent) {
  let out = upstreamContent;
  const upstreamEsc = UPSTREAM_REPO.replace('/', '\\/');

  out = out.replace(
    new RegExp(`https:\\/\\/github\\.com\\/${upstreamEsc}\\/releases`, 'g'),
    `https://github.com/${FORK_REPO}/releases`
  );
  out = out.replace(
    new RegExp(`https:\\/\\/img\\.shields\\.io\\/github\\/v\\/release\\/${upstreamEsc}\\?(?:include_prereleases&)?label=Release`, 'g'),
    `https://img.shields.io/github/v/release/${FORK_REPO}?include_prereleases&label=Release`
  );
  out = out.replace(
    new RegExp(`href="https:\\/\\/github\\.com\\/${upstreamEsc}\\/actions\\/workflows\\/ci\\.yml"`, 'g'),
    `href="https://github.com/${FORK_REPO}/actions/workflows/ci.yml"`
  );
  out = out.replace(
    new RegExp(`https:\\/\\/img\\.shields\\.io\\/github\\/license\\/${upstreamEsc}`, 'g'),
    `https://img.shields.io/github/license/${FORK_REPO}`
  );
  out = out.replace(
    new RegExp(`https:\\/\\/github\\.com\\/${upstreamEsc}\\/issues`, 'g'),
    `https://github.com/${FORK_REPO}/issues`
  );
  if (filePath === 'README.md' || filePath === 'docs/INSTALL_AGENT.md') {
    out = out.replace(
      new RegExp(`(Agy Powertools[：:\\s]+)https:\\/\\/github\\.com\\/${upstreamEsc}(?![\\w/-])`, 'g'),
      `$1https://github.com/${FORK_REPO}`
    );
  }
  if (filePath === 'README_EN.md') {
    out = out.replace(
      new RegExp(`(Agy Powertools from\\s+)https:\\/\\/github\\.com\\/${upstreamEsc}(?![\\w/-])`, 'g'),
      `$1https://github.com/${FORK_REPO}`
    );
  }
  return out;
}

function formatDualBaselineSection(betaReport, mainReport) {
  const fmt = (label, rep) => {
    if (!rep) return `- ${label}: not checked`;
    const s = rep.summary || {};
    const status = (s.skipped === 0 && s.error === 0 && (!rep.needsAdaptation || rep.needsAdaptation.length === 0))
      ? 'PASS'
      : 'NEEDS ADAPTATION';
    const items = (rep.needsAdaptation || []).map(a => `  - \`${a.module}\` / \`${a.file || '-'}\` / \`${a.anchor || '-'}\`: ${a.reason}`).join('\n');
    return `- ${label} (\`v${rep.version}\`): **${status}** (applied=${s.applied ?? 0}, superseded=${s.superseded ?? 0}, skipped=${s.skipped ?? 0}, error=${s.error ?? 0})${items ? '\n' + items : ''}`;
  };
  return [fmt('upstream/beta', betaReport), fmt('upstream/main', mainReport)].join('\n');
}

function cleanupMergeIfActive() {
  if (existsSync(join(root, '.git', 'MERGE_HEAD'))) {
    git(['merge', '--abort'], { allowFailure: true });
  }
  const status = git(['status', '--porcelain'], { allowFailure: true });
  if (status.stdout.trim()) {
    git(['reset', '--hard', 'HEAD'], { allowFailure: true });
  }
}

function buildReleaseNotes({ newVersion, shortUpstreamSha, upstreamCommits, betaReport, mainReport, companions }) {
  const commitBullets = upstreamCommits.length
    ? upstreamCommits.map(line => `- ${line}`).join('\n')
    : '- No new upstream commits (fork-only metadata update)';
  const compBullets = (companions || []).map(zip => {
    const match = /^(agy-powertools-mods-[a-z0-9-]+)-v(.+)\.zip$/.exec(zip);
    return match ? `- \`${match[1]}\` v${match[2]}` : `- \`${zip}\``;
  }).join('\n');
  return [
    `## v${newVersion} (Fork Edition)`,
    '',
    `- 同步上游 \`${UPSTREAM_REPO}\` 至 \`v${newVersion}\` (\`${shortUpstreamSha}\`)。`,
    `- 双基线自定义补丁检查：\`upstream/beta\` (${betaReport.summary.skipped} skipped / ${betaReport.summary.error} error)、\`upstream/main\` (${mainReport.summary.skipped} skipped / ${mainReport.summary.error} error)。`,
    '',
    '### 上游更新提交',
    commitBullets,
    ...(compBullets ? ['', '### 伴生插件', compBullets] : [])
  ].join('\n') + '\n';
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

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const report = {
    at: new Date().toISOString(),
    upstreamRef: opts.upstreamRef,
    dryRun: opts.dryRun,
    publishRelease: opts.publishRelease,
    status: 'unknown',
    oldVersion: readPackageVersion(),
    newVersion: null,
    headBefore: git(['rev-parse', '--short', 'HEAD']).stdout.trim(),
    upstreamSha: null,
    upstreamCommits: [],
    mergedDryRun: null,
    betaDryRun: null,
    mainDryRun: null,
    releaseBuild: null,
    releaseUrl: null,
    error: null
  };

  let mergeStarted = false;
  try {
    ensureUpstreamRemote();
    const fetchBranches = [...new Set(['beta', 'main', opts.upstreamRef])];
    git(['fetch', '--no-tags', 'upstream', ...fetchBranches]);

    const targetRef = `upstream/${opts.upstreamRef}`;
    const fullUpstreamSha = git(['rev-parse', targetRef]).stdout.trim();
    const shortUpstreamSha = git(['rev-parse', '--short', targetRef]).stdout.trim();
    report.upstreamSha = shortUpstreamSha;

    const isAncestor = git(['merge-base', '--is-ancestor', targetRef, 'HEAD'], { allowFailure: true }).status === 0;
    if (isAncestor) {
      report.betaDryRun = dryRunCleanRef('upstream/beta');
      report.mainDryRun = dryRunCleanRef('upstream/main');

      const betaBroken = report.betaDryRun.summary.skipped > 0 || report.betaDryRun.summary.error > 0 || report.betaDryRun.needsAdaptation.length > 0;
      const mainBroken = report.mainDryRun.summary.skipped > 0 || report.mainDryRun.summary.error > 0 || report.mainDryRun.needsAdaptation.length > 0;

      const targetIsMain = opts.upstreamRef === 'main';
      const targetBroken = targetIsMain ? mainBroken : betaBroken;
      const alternateBroken = targetIsMain ? betaBroken : mainBroken;
      const alternateLabel = targetIsMain ? 'upstream/beta' : 'upstream/main';
      const alternateCount = targetIsMain ? report.betaDryRun.needsAdaptation.length : report.mainDryRun.needsAdaptation.length;
      if (alternateBroken) {
        console.log(`::warning::${alternateLabel} custom-patch check reported ${alternateCount} module(s) needing adaptation.`);
      }
      report.status = targetBroken ? 'adaptation-needed-up-to-date' : 'up-to-date';
      writeReport(opts.reportPath, report);
      writeSummary([
        `### Daily Upstream Sync (${opts.upstreamRef})`,
        '',
        `- Status: **${report.status}** (HEAD \`${report.headBefore}\` already contains \`${targetRef}\` \`${shortUpstreamSha}\`, \`v${report.oldVersion}\`)`,
        formatDualBaselineSection(report.betaDryRun, report.mainDryRun)
      ].join('\n'));
      if (targetBroken) {
        process.exitCode = 1;
      }
      return;
    }

    const logRes = git(['log', '--oneline', `HEAD..${targetRef}`]);
    report.upstreamCommits = logRes.stdout.trim() ? logRes.stdout.trim().split(/\r?\n/) : [];

    mergeStarted = true;
    const mergeRes = git(['merge', '--no-edit', '--no-commit', targetRef], { allowFailure: true });
    if (mergeRes.status !== 0) {
      const unmergedRaw = git(['diff', '--name-only', '--diff-filter=U']).stdout.trim();
      const unmergedFiles = unmergedRaw ? unmergedRaw.split(/\r?\n/) : [];
      const nonBranded = unmergedFiles.filter(f => !BRANDED_CONFLICT_FILES.has(f));
      if (!unmergedFiles.length || nonBranded.length > 0) {
        report.status = 'merge-conflict';
        report.error = `Non-branding merge conflicts in: ${nonBranded.join(', ') || '(unknown)'}`;
        cleanupMergeIfActive();
        mergeStarted = false;
        writeReport(opts.reportPath, report);
        writeSummary([
          `### Daily Upstream Sync Failed: Merge Conflict`,
          '',
          `- Target: \`${targetRef}\` (\`${shortUpstreamSha}\`)`,
          `- Conflicting files: ${unmergedFiles.map(f => `\`${f}\``).join(', ')}`,
          '',
          '#### Upstream commits pending sync',
          ...report.upstreamCommits.map(c => `- ${c}`)
        ].join('\n'));
        process.exitCode = 1;
        return;
      }
      for (const file of unmergedFiles) {
        git(['checkout', '--theirs', '--', file]);
        const absFile = join(root, file);
        const upstreamText = readFileSync(absFile, 'utf8');
        const rebranded = reapplyForkBranding(file, upstreamText);
        if (/^(?:<<<<<<<|=======|>>>>>>>)/m.test(rebranded)) {
          throw new Error(`Conflict markers remained in ${file} after rebranding`);
        }
        writeFileSync(absFile, rebranded, 'utf8');
        git(['add', file]);
      }
    }

    const changedFiles = git(['diff', '--cached', '--name-only']).stdout.trim().split(/\r?\n/).filter(Boolean);
    if (changedFiles.includes('package-lock.json')) {
      runCmd('npm', ['ci']);
    }

    const mergedTree = git(['write-tree']).stdout.trim();
    report.mergedDryRun = dryRunCleanRef(mergedTree);
    if (report.mergedDryRun.summary.skipped > 0 || report.mergedDryRun.summary.error > 0 || report.mergedDryRun.needsAdaptation.length > 0) {
      throw new Error(`Merged tree patch dry-run failed: ${JSON.stringify(report.mergedDryRun.needsAdaptation)}`);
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

    const firstTest = runCmd('npm', ['test'], { allowFailure: true });
    if (firstTest.status !== 0) {
      const tail = (firstTest.stderr + '\n' + firstTest.stdout).trim().split(/\r?\n/).slice(-25).join('\n');
      console.log(`::warning::npm test failed on first attempt (status ${firstTest.status}); retrying once to guard against transient timing flakes.\n${tail}`);
      runCmd('npm', ['test']);
    }
    runCmd(process.execPath, ['custom-patches/verify-patches.mjs', '.']);
    runCmd(process.execPath, [
      '--test',
      'custom-patches/tests/companion-hub.test.mjs',
      'custom-patches/tests/rt-login-dialog.test.mjs',
      'custom-patches/tests/swarm-plan.test.mjs'
    ]);

    const tmpDist = mkdtempSync(join(tmpdir(), 'agy-sync-dist-'));
    try {
      const buildRes = runCmd(process.execPath, ['scripts/build-release.mjs', tmpDist]);
      const jsonLine = buildRes.stdout.trim().split(/\r?\n/).at(-1);
      report.releaseBuild = JSON.parse(jsonLine);
    } finally {
      rmSync(tmpDist, { recursive: true, force: true });
    }

    report.newVersion = readPackageVersion();

    if (opts.dryRun) {
      cleanupMergeIfActive();
      mergeStarted = false;
      report.status = 'dry-run-passed';
      writeReport(opts.reportPath, report);
      writeSummary([
        `### Daily Upstream Sync Dry-Run Passed`,
        '',
        `- Would sync \`${targetRef}\` (\`${shortUpstreamSha}\`, \`v${report.newVersion}\`) over \`${report.headBefore}\` (\`v${report.oldVersion}\`)`,
        formatDualBaselineSection(report.betaDryRun, report.mainDryRun)
      ].join('\n'));
      return;
    }

    git(['commit', '-m', `chore(sync): merge upstream v${report.newVersion} (${shortUpstreamSha}) and verify custom patches`]);
    mergeStarted = false;

    git(['push', 'origin', 'main']);

    if (opts.publishRelease) {
      const tag = `v${report.newVersion}`;
      const remoteTag = git(['ls-remote', '--tags', 'origin', `refs/tags/${tag}`]).stdout.trim();
      if (!remoteTag) {
        const distDir = join(root, 'dist');
        const notesTmp = mkdtempSync(join(tmpdir(), 'agy-sync-notes-'));
        try {
          rmSync(distDir, { recursive: true, force: true });
          const buildRes = runCmd(process.execPath, ['scripts/build-release.mjs', 'dist']);
          const jsonLine = buildRes.stdout.trim().split(/\r?\n/).at(-1);
          report.releaseBuild = JSON.parse(jsonLine);

          git(['tag', '-a', tag, '-m', `${tag} (Fork Edition)`]);
          git(['push', 'origin', `refs/tags/${tag}`]);

          const notesPath = join(notesTmp, 'notes.md');
          const companions = report.releaseBuild?.companions || readLocalCompanionVersions();
          writeFileSync(notesPath, buildReleaseNotes({
            newVersion: report.newVersion,
            shortUpstreamSha,
            upstreamCommits: report.upstreamCommits,
            betaReport: report.betaDryRun,
            mainReport: report.mainDryRun,
            companions
          }), 'utf8');

          const existingRel = runCmd('gh', ['release', 'view', tag, '-R', FORK_REPO], { allowFailure: true });
          const distFiles = execFileSync('node', ['-e', 'const fs=require("fs"),p=require("path");console.log(fs.readdirSync("dist").map(f=>p.join("dist",f)).join("\\n"))'], {
            cwd: root,
            encoding: 'utf8'
          }).trim().split(/\r?\n/).filter(Boolean);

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
          rmSync(distDir, { recursive: true, force: true });
          rmSync(notesTmp, { recursive: true, force: true });
        }
      }
    }

    report.status = 'synced';
    writeReport(opts.reportPath, report);
    writeSummary([
      `### Daily Upstream Sync Succeeded`,
      '',
      `- Synced \`${targetRef}\` (\`${fullUpstreamSha.slice(0, 7)}\`, \`v${report.newVersion}\`)`,
      ...(report.releaseUrl ? [`- Release: ${report.releaseUrl}`] : []),
      formatDualBaselineSection(report.betaDryRun, report.mainDryRun),
      '',
      '#### Merged upstream commits',
      ...report.upstreamCommits.map(c => `- ${c}`)
    ].join('\n'));
  } catch (err) {
    if (mergeStarted) cleanupMergeIfActive();
    report.status = 'failed';
    report.error = err?.message || String(err);
    try { writeReport(opts.reportPath, report); } catch {}
    try {
      writeSummary([
        `### Daily Upstream Sync Failed`,
        '',
        `- Target: \`upstream/${opts.upstreamRef}\` (\`${report.upstreamSha || 'unknown'}\`)`,
        `- Error: ${report.error}`,
        formatDualBaselineSection(report.betaDryRun, report.mainDryRun),
        ...(report.upstreamCommits.length ? ['', '#### Upstream commits', ...report.upstreamCommits.map(c => `- ${c}`)] : [])
      ].join('\n'));
    } catch {}
    console.error(report.error);
    process.exitCode = 1;
  }
}

await main();

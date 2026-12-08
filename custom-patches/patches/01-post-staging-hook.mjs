import { applyAnchorEdits, applyModule } from '../lib/patch-utils.mjs';

const marker = '/* __AGY_CUSTOM_PATCH_HOOK_V3__ */';
const v2 = '/* __AGY_CUSTOM_PATCH_HOOK_V2__ */';
const v1 = '/* __AGY_CUSTOM_PATCH_HOOK__ */';
// 保留新版的安装选项，包括失败后重建官方包时。
const receipt = String.raw`[ \t]*receipt\s*=\s*writePackage\(\s*payload\s*,\s*stage\s*(?:,\s*\{\s*crossVersion\s*\}\s*)?\);`;
const beforeSidecar = String.raw`(?=\n[ \t]*const sidecarNode\s*=\s*resolveWindowsSidecarNodeCommand\()`;
const fresh = new RegExp(`^(${receipt})${beforeSidecar}`, 'm');
const legacy = new RegExp(`^(${receipt})\\n[ \\t]*/\\* __AGY_CUSTOM_PATCH_HOOK__ \\*/\\n[\\s\\S]+?${beforeSidecar}`, 'm');

function hook(_match, writeReceipt) {
  return `${writeReceipt}
      ${marker}
      try {
        const patcher = join(paths.data, 'custom-patches', 'apply-custom-patches.mjs');
        const alreadyForkPatched = existsSync(join(stage, 'plugins', 'fork-registry.json'));
        if (existsSync(patcher) && !alreadyForkPatched) {
          const { pathToFileURL } = await import('node:url');
          let loaderUrl = '', asciiTmp = '';
          if (process.platform === 'win32' && /[^\\x00-\\x7f]/.test(patcher)) {
            const { tmpdir } = await import('node:os');
            const { dirname } = await import('node:path');
            const { randomUUID } = await import('node:crypto');
            const { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } = await import('node:fs');
            const copyPlainTree = (src, dst) => {
              if (lstatSync(src).isDirectory()) {
                mkdirSync(dst, { recursive: true });
                for (const entry of readdirSync(src)) copyPlainTree(join(src, entry), join(dst, entry));
              } else {
                mkdirSync(dirname(dst), { recursive: true });
                writeFileSync(dst, readFileSync(src));
              }
            };
            const asciiBase = [tmpdir(), process.env.PUBLIC, process.env.ProgramData, 'C:\\\\Windows\\\\Temp'].find(
              d => typeof d === 'string' && d && !/[^\\x00-\\x7f]/.test(d) && existsSync(d)
            );
            if (asciiBase) {
              asciiTmp = join(asciiBase, '.agy-cp-' + randomUUID());
              copyPlainTree(dirname(patcher), asciiTmp);
              loaderUrl = pathToFileURL(join(asciiTmp, 'apply-custom-patches.mjs')).href;
            }
          }
          if (!loaderUrl) {
            loaderUrl = pathToFileURL(patcher).href + (!/[^\\x00-\\x7f]/.test(patcher) ? '?t=' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) : '');
          }
          try {
            const mod = await import(loaderUrl);
            const report = await mod.applyCustomPatches(stage, { version: payload.version, dataDir: paths.data });
            if (report.summary.error || Object.values(report.results).some(result => result.status === 'error')) {
              throw new Error('本地补丁执行失败，继续安装干净官方包');
            }
            mod.refreshReceipt(receipt, stage, report.addedFiles);
          } finally {
            if (asciiTmp) rmSync(asciiTmp, { recursive: true, force: true });
          }
        }
      } catch (err) {
        console.warn('[agy-custom-patches]', err.message);
        rmSync(stage, { recursive: true, force: true });
${writeReceipt}
      }`;
}

export function apply(dir) {
  return applyModule(dir, [['lib/lifecycle.mjs', text => {
    if (text.includes(v2)) return { status: 'already-present' };
    return applyAnchorEdits(text, { marker, edits: [['staged-receipt', text.includes(v1) ? legacy : fresh, hook]] });
  }]]);
}

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyAnchorEdits, applyModule } from '../lib/patch-utils.mjs';

const FORK_REPO_URL = 'https://github.com/csszyft/agy-powertools';
const pkgMarker = '/* __AGY_FORK_PACKAGE_V1__ */';
const compMarker = '/* __AGY_FORK_COMPANIONS_V1__ */';
const lifeMarker = '/* __AGY_FORK_LIFECYCLE_COMPANIONS_V1__ */';
const otaHookMarker = '/* __AGY_FORK_OTA_HOOK_MIGRATION_V1__ */';
const supportDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'support');

function patchProjectJson(text) {
  if (text.includes(FORK_REPO_URL)) return { status: 'already-present' };
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { status: 'skipped', reason: 'invalid-project-json' };
  }
  parsed.githubUrl = FORK_REPO_URL;
  return { status: 'applied', text: JSON.stringify(parsed, null, 2) + '\n' };
}

function patchPackageMjs(text) {
  return applyAnchorEdits(text, {
    marker: pkgMarker,
    edits: [
      [
        'package-items-companions',
        "export const PACKAGE_ITEMS=['ui','assets','skills','sidecars','lib','scripts','docs','plugins','package.json',",
        `${pkgMarker}\nexport const PACKAGE_ITEMS=['ui','assets','skills','sidecars','lib','scripts','docs','plugins','companions','custom-patches','package.json',`
      ],
      [
        'package-skip-patch-report',
        "if(name.startsWith('docs/images/')||name.startsWith('docs/local-font/'))return;",
        "if(name.startsWith('docs/images/')||name.startsWith('docs/local-font/')||name==='custom-patches/last-patch-report.json'||(name.startsWith('custom-patches/')&&/(?:^|\\/)\\.[^/]+/.test(name)))return;"
      ]
    ]
  });
}

function patchCompanionModsMjs(text) {
  return applyAnchorEdits(text, {
    marker: compMarker,
    edits: [
      [
        'companion-docs-url',
        "export const COMPANION_DOCS_URL = 'https://github.com/WhiteBr1ck/agy-powertools/blob/main/docs/COMPANION_PLUGINS.md';",
        `${compMarker}\nexport const COMPANION_DOCS_URL = '${FORK_REPO_URL}/blob/main/docs/COMPANION_PLUGINS.md';`
      ],
      [
        'validate-registry-subpath',
        `  const repoUrl = normalizeGithubUrl(raw.repoUrl, { requireRepoRoot: true });
  if (!repoUrl) return null;

  let releasesUrl = \`\${repoUrl}/releases\`;
  if (raw.releasesUrl !== undefined && raw.releasesUrl !== '') {
    const normalizedRel = normalizeGithubUrl(raw.releasesUrl, { requireRepoRoot: false });
    if (!normalizedRel || (normalizedRel !== repoUrl && !normalizedRel.startsWith(\`\${repoUrl}/\`))) {
      return null;
    }
    releasesUrl = normalizedRel;
  }`,
        `  const repoUrl = normalizeGithubUrl(raw.repoUrl, { requireRepoRoot: false });
  if (!repoUrl) return null;
  const repoRootUrl = repoUrl.split('/').slice(0, 5).join('/');

  let releasesUrl = \`\${repoRootUrl}/releases\`;
  if (raw.releasesUrl !== undefined && raw.releasesUrl !== '') {
    const normalizedRel = normalizeGithubUrl(raw.releasesUrl, { requireRepoRoot: false });
    if (
      !normalizedRel ||
      (normalizedRel !== repoUrl && !normalizedRel.startsWith(\`\${repoUrl}/\`) &&
       normalizedRel !== repoRootUrl && !normalizedRel.startsWith(\`\${repoRootUrl}/\`))
    ) {
      return null;
    }
    releasesUrl = normalizedRel;
  }`
      ],
      [
        'merge-fork-registry',
        `  const mods = [];
  const seen = new Set();
  let rejectedCount = 0;
  for (const item of parsed.mods) {`,
        `  let forkRawMods = [];
  if (!registryPath) {
    const forkRead = readCappedUtf8File(join(pluginDir, 'plugins', 'fork-registry.json'), REGISTRY_MAX_BYTES);
    if (forkRead.ok) {
      try {
        const forkParsed = JSON.parse(forkRead.content);
        if (Array.isArray(forkParsed?.mods)) forkRawMods = forkParsed.mods;
      } catch {}
    }
  }
  const mods = [];
  const seen = new Set();
  let rejectedCount = 0;
  for (const item of [...forkRawMods, ...parsed.mods]) {`
      ],
      [
        'install-prompt-subpath',
        `export function buildCompanionModInstallPrompt(mod, language = 'zh-CN') {
  const repoUrl = normalizeGithubUrl(mod?.repoUrl, { requireRepoRoot: true });
  if (!repoUrl) return '';
  const modName = sanitizeText(mod?.name || mod?.id || '', 80) || 'companion plugin';
  const isZh = typeof language === 'string' && language.toLowerCase().startsWith('zh');
  if (isZh) {
    return \`请帮我审阅并安装 Antigravity 社区伴生插件 \${modName}：\${repoUrl} 。先阅读仓库的 README、安装说明与源码权限范围（不要修改 app.asar，不要读取或导入原始 Refresh Token）。确认安全后按仓库说明并排安装到 ~/.gemini/config/plugins/ 目录，保留 agy-powertools、其他已安装插件、账户设置和聊天记录，不要强制退出当前客户端。安装后核对 plugin.json 版本并告诉我结果；需要重启时最后提醒我。\`;
  }
  return \`Please review and install the Antigravity companion plugin \${modName} from \${repoUrl} . First read its README, installation instructions, and runtime/network scope (do not patch app.asar and do not import raw Refresh Tokens). Once verified, install it side-by-side inside ~/.gemini/config/plugins/ while keeping agy-powertools, all other plugins, account settings, and chat history intact, and do not force-close the running client. Verify plugin.json afterward and let me know if an Antigravity restart is needed.\`;
}`,
        `export function buildCompanionModInstallPrompt(mod, language = 'zh-CN') {
  const repoUrl = normalizeGithubUrl(mod?.repoUrl, { requireRepoRoot: false });
  if (!repoUrl) return '';
  const modName = sanitizeText(mod?.name || mod?.id || '', 80) || 'companion plugin';
  const isSubdir = repoUrl.includes('/tree/');
  const isZh = typeof language === 'string' && language.toLowerCase().startsWith('zh');
  if (isZh) {
    if (isSubdir) {
      return \`请帮我安装或更新 Antigravity 伴生插件 \${modName}：\${repoUrl} 。拉取该仓库对应子目录并执行其中的安装脚本（并排安装到 ~/.gemini/config/plugins/ 目录），保留 agy-powertools、其他已安装插件、账户设置和聊天记录，不要强制退出当前客户端。安装后核对 plugin.json 版本并告诉我结果；需要重启时最后提醒我。\`;
    }
    return \`请帮我审阅并安装 Antigravity 社区伴生插件 \${modName}：\${repoUrl} 。先阅读仓库的 README、安装说明与源码权限范围（不要修改 app.asar，不要读取或导入原始 Refresh Token）。确认安全后按仓库说明并排安装到 ~/.gemini/config/plugins/ 目录，保留 agy-powertools、其他已安装插件、账户设置和聊天记录，不要强制退出当前客户端。安装后核对 plugin.json 版本并告诉我结果；需要重启时最后提醒我。\`;
  }
  if (isSubdir) {
    return \`Please install or update the Antigravity companion plugin \${modName} from \${repoUrl} . Fetch that repository subdirectory and run its installer side-by-side into ~/.gemini/config/plugins/ while keeping agy-powertools, all other plugins, account settings, and chat history intact, and do not force-close the running client. Verify plugin.json afterward and let me know if an Antigravity restart is needed.\`;
  }
  return \`Please review and install the Antigravity companion plugin \${modName} from \${repoUrl} . First read its README, installation instructions, and runtime/network scope (do not patch app.asar and do not import raw Refresh Tokens). Once verified, install it side-by-side inside ~/.gemini/config/plugins/ while keeping agy-powertools, all other plugins, account settings, and chat history intact, and do not force-close the running client. Verify plugin.json afterward and let me know if an Antigravity restart is needed.\`;
}`
      ]
    ]
  });
}

function patchLifecycleMjs(text) {
  const removeDir = path => text.includes('function removeTreeEntries(')
    ? `removeTreeEntries(${path})`
    : `rmSync(${path}, { recursive: true, force: true })`;
  return applyAnchorEdits(text, {
    marker: lifeMarker,
    edits: [
      [
        'lifecycle-sync-bundled-companions-and-patches',
        '      setPlugin(paths,{...previous,enabled:true});\n      if(verify)await verify({paths,version:payload.version});',
        `      setPlugin(paths,{...previous,enabled:true});
      ${lifeMarker}
      try {
        const copyPlainTree = (src, dst) => {
          if (lstatSync(src).isDirectory()) {
            mkdirSync(dst, { recursive: true });
            for (const entry of readdirSync(src)) copyPlainTree(join(src, entry), join(dst, entry));
          } else {
            mkdirSync(dirname(dst), { recursive: true });
            writeFileSync(dst, readFileSync(src));
          }
        };
        const bundledPatches = join(paths.installed, 'custom-patches');
        const dstPatches = join(paths.data, 'custom-patches');
        if (existsSync(join(bundledPatches, 'apply-custom-patches.mjs')) && resolve(bundledPatches).toLowerCase() !== resolve(dstPatches).toLowerCase()) {
          mkdirSync(dstPatches, { recursive: true });
          for (const sub of ['lib', 'patches', 'support']) {
            const s = join(bundledPatches, sub), d = join(dstPatches, sub);
            if (existsSync(s)) { ${removeDir('d')}; copyPlainTree(s, d); }
          }
          for (const f of ['apply-custom-patches.mjs', 'README.md']) {
            if (existsSync(join(bundledPatches, f))) writeFileSync(join(dstPatches, f), readFileSync(join(bundledPatches, f)));
          }
        }
        if (getEnvValue(env, 'AGY_SKIP_DEFAULT_COMPANIONS') !== '1') {
          const bundledCompanions = join(paths.installed, 'companions');
          if (existsSync(bundledCompanions) && lstatSync(bundledCompanions).isDirectory()) {
            const pluginsRoot = assertPinnedPath(paths, join(paths.root, 'config', 'plugins'));
            mkdirSync(pluginsRoot, { recursive: true });
            const installedModIds = [];
            for (const modName of readdirSync(bundledCompanions).sort()) {
              if (!/^agy-powertools-mods-[a-z0-9][a-z0-9-]{0,47}$/.test(modName)) continue;
              const modSrc = join(bundledCompanions, modName);
              if (!lstatSync(modSrc).isDirectory() || !existsSync(join(modSrc, 'plugin.json'))) continue;
              const modDst = assertPinnedPath(paths, join(pluginsRoot, modName));
              const modTmp = assertPinnedPath(paths, join(pluginsRoot, '.stage-' + modName + '-' + randomUUID()));
              try {
                copyPlainTree(modSrc, modTmp);
                const modSidecar = join(modTmp, 'sidecars', 'injector', 'sidecar.json');
                if (sidecarNode?.patched && sidecarNode?.command && existsSync(modSidecar)) {
                  const sc = JSON.parse(readFileSync(modSidecar, 'utf8'));
                  sc.command = sidecarNode.command;
                  writeFileSync(modSidecar, JSON.stringify(sc, null, 2) + String.fromCharCode(10), 'utf8');
                }
                if (existsSync(modDst)) {
                  for (const subDir of ['lib', 'sidecars', 'scripts', 'assets']) {
                    const dstSub = join(modDst, subDir);
                    if (existsSync(dstSub)) ${removeDir('dstSub')};
                  }
                  copyPlainTree(modTmp, modDst);
                } else {
                  renameSync(modTmp, modDst);
                }
                installedModIds.push(modName);
              } finally {
                if (existsSync(modTmp)) ${removeDir('modTmp')};
              }
            }
            if (installedModIds.length > 0) {
              changeConfig(paths, cfg => {
                if (!cfg.plugins || typeof cfg.plugins !== 'object' || Array.isArray(cfg.plugins)) cfg.plugins = {};
                for (const modId of installedModIds) {
                  const cur = cfg.plugins[modId];
                  const prevObj = cur && typeof cur === 'object' && !Array.isArray(cur) ? cur : {};
                  cfg.plugins[modId] = { ...prevObj, enabled: typeof prevObj.enabled === 'boolean' ? prevObj.enabled : true };
                }
              });
            }
          }
        }
      } catch (compErr) {
        console.warn('[agy-fork-companions]', compErr?.message || compErr);
      }
      if(verify)await verify({paths,version:payload.version});`
      ]
    ]
  });
}

function patchNativeBindingsOta(text) {
  if (text.includes(otaHookMarker)) return { status: 'already-present' };
  if (!text.includes('for(const bag of [globalThis.__agyScopeOriginals,globalThis.__agyScopeExports]){')) {
    return { status: 'superseded', reason: 'Legacy native-bindings without __agyScopeOriginals bag' };
  }
  return applyAnchorEdits(text, {
    marker: otaHookMarker,
    edits: [
      [
        'bindings-ota-hookstore-migrate',
        '    for(const bag of [globalThis.__agyScopeOriginals,globalThis.__agyScopeExports]){',
        `    ${otaHookMarker}\n    if(globalThis.__agyNativeHookStore&&typeof globalThis.__agyNativeHookStore==='object'){const o=globalThis.__agyScopeOriginals||(globalThis.__agyScopeOriginals=Object.create(null));for(const [k,v] of Object.entries(globalThis.__agyNativeHookStore))if(typeof v?.orig==='function'&&!Object.hasOwn(o,k))o[k]=v.orig;}\n    for(const bag of [globalThis.__agyScopeOriginals,globalThis.__agyScopeExports]){`
      ]
    ]
  });
}

function patchNativeScopeBridgeOta(text) {
  if (text.includes(otaHookMarker)) return { status: 'already-present' };
  return applyAnchorEdits(text, {
    marker: otaHookMarker,
    edits: [
      [
        'scope-bridge-ota-unwrap-orig',
        `        if (typeof fn !== 'function') continue;
        origs[name] = fn;
        if (!preserveExisting || typeof hooks[name] !== 'function') hooks[name] = fn;
        tramps[name] = function(...args) {
          const active = hooks[name];
          return (typeof active === 'function' ? active : fn).apply(this, args);
        };`,
        `        if (typeof fn !== 'function') continue;
        ${otaHookMarker}
        const rawOrig = typeof globalThis.__agyNativeHookStore?.[name]?.orig === 'function' ? globalThis.__agyNativeHookStore[name].orig : (typeof fn.__agyOrigFn === 'function' ? fn.__agyOrigFn : fn);
        origs[name] = rawOrig;
        if (!preserveExisting || typeof hooks[name] !== 'function') hooks[name] = rawOrig;
        tramps[name] = function(...args) {
          const active = hooks[name];
          return (typeof active === 'function' ? active : rawOrig).apply(this, args);
        };`
      ]
    ]
  });
}

export function apply(dir) {
  if (!existsSync(join(dir, 'plugins')) || !existsSync(join(dir, 'lib', 'companion-mods.mjs'))) {
    return {
      status: 'skipped',
      reason: 'companion-mods-baseline-not-present',
      files: [],
      changedFiles: [],
      addedFiles: [],
      checkedFiles: []
    };
  }
  const hasScopeBridge = existsSync(join(dir, 'lib', 'native-scope-bridge.mjs'));
  return applyModule(
    dir,
    [
      ['project.json', patchProjectJson],
      ['lib/package.mjs', patchPackageMjs],
      ['lib/companion-mods.mjs', patchCompanionModsMjs],
      ['lib/lifecycle.mjs', patchLifecycleMjs],
      ['lib/native-bindings.js', patchNativeBindingsOta],
      ...(hasScopeBridge ? [['lib/native-scope-bridge.mjs', patchNativeScopeBridgeOta]] : [])
    ],
    [['plugins/fork-registry.json', join(supportDir, 'fork-registry.json')]]
  );
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import vm from 'node:vm';
import {
  COMPANION_DOCS_URL,
  COMPANION_MOD_PREFIX,
  LEGACY_COMPANION_MOD_IDS,
  PLUGIN_JSON_MAX_BYTES,
  buildCompanionModInstallPrompt,
  isValidCompanionModId,
  isValidCompanionModSlug,
  isValidGithubRepoUrl,
  listCompanionMods,
  loadCompanionRegistry,
  normalizeGithubUrl,
  scanInstalledCompanionMods,
  validateRegistryEntry
} from '../lib/companion-mods.mjs';
import { startNativeIntegration } from '../lib/native-host.mjs';
import { createCompanionUpdateChecker } from '../lib/updates.mjs';
import { DEFAULT_SETTINGS, NON_PORTABLE_SETTING_KEYS } from '../lib/settings.mjs';
import { SUPPORTED_LANGUAGES, getLocalePack } from '../lib/locales/index.mjs';
import { toZhTw } from '../lib/zh-tw.mjs';

const FORBIDDEN_DOT_RE = /[\u00b7\u2022\u2027\u30fb]/;
const repoRoot = resolve('.');
const registryIds = JSON.parse(readFileSync(join(repoRoot, 'plugins', 'registry.json'), 'utf8')).mods.map(mod => mod.id).sort();

function makeTempDir(prefix = 'agy-mods-test-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  return {
    dir,
    clean: () => rmSync(dir, { recursive: true, force: true })
  };
}

function createSettingsUiHarness(initialOpts = {}, hooks = {}) {
  const componentStates = new Map();
  let activeComponent = 'default';
  let hookIdx = 0;
  const effectRecords = new Map();
  const pendingEffects = [];
  const React = {
    Component: class Component {
      constructor(props) { this.props = props; this.state = {}; }
    },
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    Fragment: 'fragment',
    useId: () => 'tip-mods',
    useRef: initial => {
      if (!componentStates.has(activeComponent)) componentStates.set(activeComponent, []);
      return componentStates.get(activeComponent)[hookIdx++] ??= { current: initial };
    },
    useState: init => {
      if (!componentStates.has(activeComponent)) componentStates.set(activeComponent, []);
      const states = componentStates.get(activeComponent);
      const i = hookIdx++;
      if (!(i in states)) states[i] = typeof init === 'function' ? init() : init;
      return [states[i], val => { states[i] = typeof val === 'function' ? val(states[i]) : val; }];
    },
    useEffect: (fn, deps) => {
      const key = `${activeComponent}:${hookIdx++}`;
      const prev = effectRecords.get(key);
      const changed = !prev || !Array.isArray(deps) || !Array.isArray(prev.deps)
        || deps.length !== prev.deps.length
        || deps.some((d, i) => !Object.is(d, prev.deps[i]));
      if (changed) {
        effectRecords.set(key, { deps: Array.isArray(deps) ? [...deps] : null, cleanup: prev?.cleanup });
        pendingEffects.push({ key, fn });
      }
    },
    useSyncExternalStore: (_, getSnap) => getSnap()
  };

  const dashboardCode = readFileSync(new URL('../lib/dashboard.mjs', import.meta.url), 'utf8').replaceAll('export function', 'function');
  const helperCode = readFileSync(new URL('../lib/account-helpers.mjs', import.meta.url), 'utf8').replaceAll('export function', 'function');
  const i18nCode = readFileSync(new URL('../lib/native-i18n.js', import.meta.url), 'utf8');
  const panelsCode = readFileSync(new URL('../lib/native-panels.js', import.meta.url), 'utf8');

  const currentOpts = {
    enabled: true,
    language: 'zh-CN',
    ...initialOpts
  };

  const context = vm.createContext({
    React,
    Intl,
    URL,
    NodeFilter: { SHOW_TEXT: 4 },
    MutationObserver: class { observe() {} disconnect() {} },
    __agyToZhTw: toZhTw,
    __agyLocalePack: getLocalePack(currentOpts.language),
    window: { addEventListener() {}, removeEventListener() {} },
    location: { pathname: '/' },
    document: {
      nodeType: 9,
      createTreeWalker: () => ({ nextNode: () => null }),
      createElement: () => ({ dataset: {}, remove() {} }),
      head: { append() {} },
      querySelector: () => null,
      querySelectorAll: () => []
    },
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout: hooks.setTimeout || (() => 1),
    clearTimeout: hooks.clearTimeout || (() => {}),
    UP: 'row',
    TP: 'card',
    VP: 'section',
    Uy: 'button',
    XP: 'switch',
    k0: 'disclosure',
    dq: props => ({ type: 'icon', props, children: [] }),
    Sy: 'tooltip',
    navigator: hooks.navigator ?? { clipboard: { writeText: async txt => { hooks.onClipboardWrite?.(txt); } } },
    HC: 'popover',
    IC: 'popover-trigger',
    JC: 'popover-content',
    kT: 'select',
    lT: 'select-trigger',
    mT: 'select-menu',
    nT: 'select-item'
  });

  vm.runInContext(`(() => {
    ${dashboardCode}
    ${helperCode}
    globalThis.__agyDashboard = { modelIdentity, timestampToMs, resolveWeeklyQuotaWindow, dateRange, summarizeRequests, subscriptionIdentity, distributionModels, summarizeDevices, distributionDevices, projectIdentity, summarizeProjects, distributionProjects };
    globalThis.__agyAccounts = { resolveCurrentAccount, quotaGroupMeta, resolveModelQuotaGroup, accountBucketStatus, summarizeAccountQuota, formatRelativeTime, formatResetCountdown, formatCompactCountdown, accountInitials, selectAutoSwitchCandidate, weeklyPaceSummary };
    globalThis.__agyQuota = { weeklyPaceSummary };
  })();`, context);
  vm.runInContext(i18nCode, context);
  vm.runInContext(panelsCode, context);

  const panels = context.__agyPanels({
    version: '2.25.0',
    platform: 'win32',
    t: v => v,
    defaults: currentOpts,
    options: () => currentOpts,
    settingsError: () => '',
    state: () => ({ contextWindow: { maxTokens: 200000 } }),
    accounts: () => null,
    account: () => null,
    dashboard: () => null,
    proxyStatus: () => null,
    capabilities: () => ({}),
    estimates: () => [],
    subscribe: () => () => {},
    revision: () => 0,
    request: () => Promise.resolve({ ok: true }),
    change: patch => {
      Object.assign(currentOpts, patch);
      if (patch.language) context.__agyLocalePack = getLocalePack(patch.language);
      return Promise.resolve();
    },
    betaProviders: () => [],
    betaProvidersList: () => Promise.resolve({ ok: true, providers: [] }),
    listExternalWorkers: () => Promise.resolve({ ok: true }),
    listCompanionMods: () => (hooks.listCompanionMods ? hooks.listCompanionMods() : Promise.resolve({ ok: true, mods: [] })),
    checkCompanionUpdates: hooks.checkCompanionUpdates
  });

  const renderNode = (node, path = 'root') => {
    if (node == null || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map((c, idx) => renderNode(c, `${path}[${idx}]`));
    if (typeof node.type === 'function') {
      const prevComp = activeComponent;
      const prevIdx = hookIdx;
      activeComponent = `${path}:${node.type.name || 'fn'}:${node.props?.key ?? ''}`;
      hookIdx = 0;
      const out = node.type(node.props);
      activeComponent = prevComp;
      hookIdx = prevIdx;
      return renderNode(out, `${path}>${node.type.name || 'fn'}`);
    }
    return {
      ...node,
      props: node.props ? Object.fromEntries(Object.entries(node.props).map(([k, v]) => [k, (v && typeof v === 'object' && ('type' in v || Array.isArray(v))) ? renderNode(v, `${path}.${k}`) : v])) : {},
      children: (node.children || []).map((c, idx) => renderNode(c, `${path}.${idx}`))
    };
  };

  const find = (node, testId) => {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) {
      for (const c of node) {
        const hit = find(c, testId);
        if (hit) return hit;
      }
      return null;
    }
    if (node.props?.['data-testid'] === testId) return node;
    if (node.props) {
      for (const v of Object.values(node.props)) {
        if (v && typeof v === 'object') {
          const hit = find(v, testId);
          if (hit) return hit;
        }
      }
    }
    return find(node.children, testId);
  };

  const collectText = node => {
    if (node == null || typeof node === 'boolean') return '';
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(collectText).join(' ');
    const parts = [];
    if (node.props?.label) parts.push(collectText(node.props.label));
    if (node.props?.description) parts.push(collectText(node.props.description));
    if (node.props?.title) parts.push(collectText(node.props.title));
    if (node.props?.rightElement) parts.push(collectText(node.props.rightElement));
    if (node.children) parts.push(collectText(node.children));
    return parts.filter(Boolean).join(' ');
  };

  const flushEffects = async () => {
    const items = pendingEffects.splice(0, pendingEffects.length);
    for (const { key, fn } of items) {
      const rec = effectRecords.get(key);
      if (typeof rec?.cleanup === 'function') {
        try { rec.cleanup(); } catch {}
        rec.cleanup = null;
      }
      const cleanup = fn();
      if (typeof cleanup === 'function' && rec) rec.cleanup = cleanup;
    }
    await new Promise(r => setImmediate(r));
  };

  return {
    options: currentOpts,
    setLanguage(lang) {
      currentOpts.language = lang;
      context.__agyLocalePack = getLocalePack(lang);
    },
    renderSettings: () => renderNode(React.createElement(panels.Settings), 'Settings'),
    find,
    collectText,
    flushEffects,
    dispose: () => panels.dispose?.()
  };
}

test('plugins/registry.json loads cleanly with agy-supplier-models and zero forbidden middle dots', () => {
  const raw = readFileSync(join(repoRoot, 'plugins', 'registry.json'), 'utf8');
  assert.equal(FORBIDDEN_DOT_RE.test(raw), false, 'plugins/registry.json must contain zero forbidden middle dots');

  const reg = loadCompanionRegistry({ pluginDir: repoRoot });
  assert.equal(reg.ok, true);
  assert.equal(reg.schemaVersion, 1);
  assert.equal(reg.namingConvention, 'agy-powertools-mods-<slug>');
  assert.equal(reg.rejectedCount, 0);
  assert.deepEqual(reg.legacyAllowlist, ['agy-supplier-models', 'agy-colab-panel']);

  const supplier = reg.mods.find(m => m.id === 'agy-supplier-models');
  assert.ok(supplier, 'Curated registry must seed agy-supplier-models');
  assert.equal(supplier.name, 'agy-supplier-models');
  assert.equal(supplier.author, 'holoiallo');
  assert.equal(supplier.repoUrl, 'https://github.com/holoiallo/agy-supplier-models');
  assert.equal(supplier.releasesUrl, 'https://github.com/holoiallo/agy-supplier-models/releases');
  assert.equal(supplier.category, 'models');
  assert.equal(supplier.legacyCompatible, true);
  assert.equal(supplier.recommendedNaming, 'agy-powertools-mods-*');
  assert.ok(supplier.summary['zh-CN'] && supplier.summary.en);
  assert.ok(supplier.riskNote['zh-CN'] && supplier.riskNote.en);

  const colab = reg.mods.find(m => m.id === 'agy-colab-panel');
  assert.ok(colab, 'Curated registry must seed agy-colab-panel');
  assert.equal(colab.name, 'agy-colab-panel');
  assert.equal(colab.author, 'cyscjl');
  assert.equal(colab.repoUrl, 'https://github.com/cyscjl/agy-colab-panel');
  assert.equal(colab.releasesUrl, 'https://github.com/cyscjl/agy-colab-panel/releases');
  assert.equal(colab.category, 'compute');
  assert.equal(colab.legacyCompatible, true);
  assert.equal(colab.recommendedNaming, 'agy-powertools-mods-*');
  assert.ok(colab.summary['zh-CN'] && colab.summary.en);
  assert.ok(colab.riskNote['zh-CN'] && colab.riskNote.en);
});

test('Companion mods slug, ID, GitHub URL, and registry schema validators enforce strict allowlists', () => {
  assert.equal(isValidCompanionModSlug('fastmode'), true);
  assert.equal(isValidCompanionModSlug('my-mod-2'), true);
  assert.equal(isValidCompanionModSlug('a'.repeat(48)), true);
  assert.equal(isValidCompanionModSlug('a'.repeat(49)), false);
  assert.equal(isValidCompanionModSlug('-leading-dash'), false);
  assert.equal(isValidCompanionModSlug('UpperCase'), false);
  assert.equal(isValidCompanionModSlug('has_underscore'), false);
  assert.equal(isValidCompanionModSlug(''), false);

  assert.equal(isValidCompanionModId('agy-powertools-mods-fastmode'), true);
  assert.equal(isValidCompanionModId('agy-supplier-models'), true);
  assert.equal(isValidCompanionModId('agy-supplier-models', { allowLegacy: false }), false);
  assert.equal(isValidCompanionModId('agy-powertools'), false);
  assert.equal(isValidCompanionModId('agy-powertools-mods-Bad'), false);
  assert.equal(isValidCompanionModId('../agy-powertools-mods-evil'), false);

  assert.equal(normalizeGithubUrl('https://github.com/holoiallo/agy-supplier-models', { requireRepoRoot: true }), 'https://github.com/holoiallo/agy-supplier-models');
  assert.equal(normalizeGithubUrl('https://github.com/holoiallo/agy-supplier-models/releases'), 'https://github.com/holoiallo/agy-supplier-models/releases');
  assert.equal(isValidGithubRepoUrl('https://github.com/holoiallo/agy-supplier-models'), true);
  for (const badUrl of [
    'http://github.com/holoiallo/agy-supplier-models',
    'https://gitlab.com/holoiallo/agy-supplier-models',
    'https://github.com.evil.example/holoiallo/agy-supplier-models',
    'https://user:pass@github.com/holoiallo/agy-supplier-models',
    'https://github.com/holoiallo/agy-supplier-models?foo=bar',
    'https://github.com/holoiallo/agy-supplier-models#frag',
    'https://github.com/holoiallo',
    'https://github.com/holoiallo/agy-supplier-models/releases',
    'https://github.com/holoiallo/../etc',
    'javascript:alert(1)'
  ]) {
    assert.equal(isValidGithubRepoUrl(badUrl), false, `Expected bad URL to be rejected: ${badUrl}`);
  }

  // validateRegistryEntry rejects mismatched releasesUrl, invalid IDs, and non-GitHub URLs
  assert.equal(validateRegistryEntry({
    id: 'agy-powertools-mods-good',
    repoUrl: 'https://github.com/alice/agy-powertools-mods-good',
    releasesUrl: 'https://github.com/bob/other-repo/releases'
  }), null);
  assert.equal(validateRegistryEntry({
    id: 'agy-powertools',
    repoUrl: 'https://github.com/WhiteBr1ck/agy-powertools'
  }), null);

  // loadCompanionRegistry rejects malformed entries & duplicates while keeping valid ones
  const tmp = makeTempDir('agy-reg-test-');
  try {
    const customReg = join(tmp.dir, 'registry.json');
    writeFileSync(customReg, JSON.stringify({
      schemaVersion: 1,
      namingConvention: `${COMPANION_MOD_PREFIX}<slug>`,
      mods: [
        {
          id: 'agy-powertools-mods-demo',
          name: 'Demo Mod',
          author: 'tester',
          repoUrl: 'https://github.com/tester/agy-powertools-mods-demo',
          summary: { 'zh-CN': '测试扩展', en: 'Demo extension' }
        },
        // Duplicate ID -> rejected
        {
          id: 'agy-powertools-mods-demo',
          repoUrl: 'https://github.com/tester/agy-powertools-mods-demo'
        },
        // Non-GitHub URL -> rejected
        {
          id: 'agy-powertools-mods-evil',
          repoUrl: 'https://evil.example.com/mod'
        }
      ]
    }), 'utf8');
    const loaded = loadCompanionRegistry({ registryPath: customReg });
    assert.equal(loaded.ok, true);
    assert.equal(loaded.mods.length, 1);
    assert.equal(loaded.rejectedCount, 2);
    assert.equal(loaded.mods[0].releasesUrl, 'https://github.com/tester/agy-powertools-mods-demo/releases');
  } finally {
    tmp.clean();
  }
});

test('scanInstalledCompanionMods detects agy-powertools-mods-* and legacy agy-supplier-models while rejecting invalid slugs, oversized manifests, nested dirs, spoofed names, and symlinks', () => {
  const tmp = makeTempDir('agy-scan-mods-');
  try {
    const pluginsDir = join(tmp.dir, 'plugins');
    const outsideDir = join(tmp.dir, 'outside');
    mkdirSync(pluginsDir, { recursive: true });
    mkdirSync(outsideDir, { recursive: true });

    // 1. Powertools itself must always be skipped
    mkdirSync(join(pluginsDir, 'agy-powertools'), { recursive: true });
    writeFileSync(join(pluginsDir, 'agy-powertools', 'plugin.json'), JSON.stringify({ name: 'agy-powertools', version: '2.25.0' }));

    // 2. Valid standard companion mod + nested depth-2 mod (nested must be ignored!)
    mkdirSync(join(pluginsDir, 'agy-powertools-mods-fastmode', 'sub', 'agy-powertools-mods-nested'), { recursive: true });
    writeFileSync(join(pluginsDir, 'agy-powertools-mods-fastmode', 'plugin.json'), JSON.stringify({
      name: 'agy-powertools-mods-fastmode',
      displayName: 'Fast Mode',
      version: '1.2.3',
      author: 'devA',
      description: 'Fast mode \u00b7 quick toggle'
    }));
    writeFileSync(join(pluginsDir, 'agy-powertools-mods-fastmode', 'sub', 'agy-powertools-mods-nested', 'plugin.json'), JSON.stringify({
      name: 'agy-powertools-mods-nested',
      version: '9.9.9'
    }));

    // 3. Valid legacy allowlisted companion mod (agy-supplier-models)
    mkdirSync(join(pluginsDir, 'agy-supplier-models'), { recursive: true });
    writeFileSync(join(pluginsDir, 'agy-supplier-models', 'plugin.json'), JSON.stringify({
      name: 'agy-supplier-models',
      version: '0.4.1',
      author: { name: 'holoiallo' }
    }));

    // 4. Invalid slug starting with agy-powertools-mods- -> skipped as invalid-slug
    mkdirSync(join(pluginsDir, 'agy-powertools-mods-BadUpper'), { recursive: true });
    writeFileSync(join(pluginsDir, 'agy-powertools-mods-BadUpper', 'plugin.json'), JSON.stringify({ name: 'agy-powertools-mods-BadUpper', version: '1.0.0' }));

    // 5. Oversized plugin.json (> 32 KiB) -> skipped as plugin-json-too-large
    mkdirSync(join(pluginsDir, 'agy-powertools-mods-huge'), { recursive: true });
    writeFileSync(join(pluginsDir, 'agy-powertools-mods-huge', 'plugin.json'), JSON.stringify({
      name: 'agy-powertools-mods-huge',
      version: '1.0.0',
      description: 'x'.repeat(PLUGIN_JSON_MAX_BYTES + 1024)
    }));

    // 6. Spoofed manifest name attempting to impersonate agy-powertools -> skipped as invalid-manifest-name
    mkdirSync(join(pluginsDir, 'agy-powertools-mods-spoof'), { recursive: true });
    writeFileSync(join(pluginsDir, 'agy-powertools-mods-spoof', 'plugin.json'), JSON.stringify({
      name: 'agy-powertools',
      version: '9.9.9'
    }));

    // 7. Unrelated plugin -> ignored silently
    mkdirSync(join(pluginsDir, 'some-unrelated-plugin'), { recursive: true });
    writeFileSync(join(pluginsDir, 'some-unrelated-plugin', 'plugin.json'), JSON.stringify({ name: 'some-unrelated-plugin', version: '1.0.0' }));

    // 8. Symlinked mod directory (junction on win32 so unprivileged tests always exercise symlink guard!)
    mkdirSync(join(outsideDir, 'escaped-mod'), { recursive: true });
    writeFileSync(join(outsideDir, 'escaped-mod', 'plugin.json'), JSON.stringify({ name: 'agy-powertools-mods-symlinked', version: '1.0.0' }));
    let symlinkCreated = false;
    try {
      symlinkSync(join(outsideDir, 'escaped-mod'), join(pluginsDir, 'agy-powertools-mods-symlinked'), process.platform === 'win32' ? 'junction' : 'dir');
      symlinkCreated = true;
    } catch {
      symlinkCreated = false;
    }

    // 9. Symlinked plugin.json inside a normal directory
    mkdirSync(join(pluginsDir, 'agy-powertools-mods-linkjson'), { recursive: true });
    writeFileSync(join(outsideDir, 'outside.json'), JSON.stringify({ name: 'agy-powertools-mods-linkjson', version: '1.0.0' }));
    let fileSymlinkCreated = false;
    try {
      symlinkSync(join(outsideDir, 'outside.json'), join(pluginsDir, 'agy-powertools-mods-linkjson', 'plugin.json'), 'file');
      fileSymlinkCreated = true;
    } catch {
      fileSymlinkCreated = false;
    }

    const scan = scanInstalledCompanionMods({ pluginsDir, curatedIds: [...LEGACY_COMPANION_MOD_IDS] });
    assert.deepEqual(scan.installed.map(m => m.id), ['agy-powertools-mods-fastmode', 'agy-supplier-models']);

    const fast = scan.installed.find(m => m.id === 'agy-powertools-mods-fastmode');
    assert.equal(fast.name, 'Fast Mode');
    assert.equal(fast.version, '1.2.3');
    assert.equal(fast.author, 'devA');
    assert.equal(FORBIDDEN_DOT_RE.test(fast.description), false, 'sanitizeText must strip forbidden middle dots from external plugin.json');

    const legacy = scan.installed.find(m => m.id === 'agy-supplier-models');
    assert.equal(legacy.version, '0.4.1');
    assert.equal(legacy.legacyCompatible, true);

    const skippedMap = new Map(scan.skipped.map(s => [s.id, s.reason]));
    assert.equal(skippedMap.get('agy-powertools-mods-BadUpper'), 'invalid-slug');
    assert.equal(skippedMap.get('agy-powertools-mods-huge'), 'plugin-json-too-large');
    assert.equal(skippedMap.get('agy-powertools-mods-spoof'), 'invalid-manifest-name');
    if (symlinkCreated) {
      assert.equal(skippedMap.get('agy-powertools-mods-symlinked'), 'symlink-rejected');
    }
    if (fileSymlinkCreated) {
      assert.equal(skippedMap.get('agy-powertools-mods-linkjson'), 'symlink-rejected');
    }

    // Combined listCompanionMods merges curated registry + local installed mods
    const combined = listCompanionMods({ pluginDir: repoRoot, pluginsDir });
    assert.equal(combined.ok, true);
    assert.equal(combined.docsUrl, COMPANION_DOCS_URL);
    assert.equal(combined.counts.curated, registryIds.length);
    assert.deepEqual(combined.mods.filter(mod => mod.source === 'curated').map(mod => mod.id).sort(), registryIds);
    assert.equal(combined.counts.installed, 2);
    assert.equal(combined.counts.localUnlisted, 1);
    const curatedEntry = combined.mods.find(m => m.id === 'agy-supplier-models');
    assert.equal(curatedEntry.source, 'curated');
    assert.equal(curatedEntry.installed, true);
    assert.equal(curatedEntry.installedVersion, '0.4.1');
    assert.ok(curatedEntry.installPrompt['zh-CN'].includes('https://github.com/holoiallo/agy-supplier-models'));
    assert.ok(curatedEntry.installPrompt.en.includes('https://github.com/holoiallo/agy-supplier-models'));
    assert.equal(FORBIDDEN_DOT_RE.test(curatedEntry.installPrompt['zh-CN']), false);
    assert.equal(FORBIDDEN_DOT_RE.test(curatedEntry.installPrompt.en), false);

    const localEntry = combined.mods.find(m => m.id === 'agy-powertools-mods-fastmode');
    assert.equal(localEntry.source, 'local');
    assert.equal(localEntry.installed, true);
    assert.equal(localEntry.installedVersion, '1.2.3');
    assert.equal(localEntry.installPrompt, null);
  } finally {
    tmp.clean();
  }
});

test('buildCompanionModInstallPrompt validates GitHub repo URL and preserves existing setup', () => {
  assert.equal(buildCompanionModInstallPrompt({ id: 'agy-powertools-mods-x', repoUrl: 'https://evil.example.com/a/b' }, 'zh-CN'), '');
  const zh = buildCompanionModInstallPrompt({
    id: 'agy-supplier-models',
    name: 'agy-supplier-models',
    repoUrl: 'https://github.com/holoiallo/agy-supplier-models'
  }, 'zh-CN');
  const en = buildCompanionModInstallPrompt({
    id: 'agy-supplier-models',
    name: 'agy-supplier-models',
    repoUrl: 'https://github.com/holoiallo/agy-supplier-models'
  }, 'en');
  assert.ok(zh.includes('https://github.com/holoiallo/agy-supplier-models'));
  assert.ok(zh.includes('agy-powertools'));
  assert.ok(zh.includes('app.asar'));
  assert.ok(zh.includes('Refresh Token'));
  assert.ok(en.includes('https://github.com/holoiallo/agy-supplier-models'));
  assert.ok(en.includes('agy-powertools'));
  assert.ok(en.includes('app.asar'));
  assert.ok(en.includes('Refresh Token'));
  assert.equal(FORBIDDEN_DOT_RE.test(zh), false);
  assert.equal(FORBIDDEN_DOT_RE.test(en), false);
});

test('startNativeIntegration exposes lazy read-only mods.list RPC with zero startup I/O', async () => {
  const tmp = makeTempDir('agy-host-mods-rpc-');
  const fetchBefore = globalThis.fetch;
  let stop;
  try {
    const homeDir = join(tmp.dir, 'home');
    const dataDir = join(tmp.dir, 'data');
    const pluginsDir = join(homeDir, '.gemini', 'config', 'plugins');
    mkdirSync(dataDir, { recursive: true });
    mkdirSync(join(pluginsDir, 'agy-powertools-mods-demo'), { recursive: true });
    writeFileSync(join(pluginsDir, 'agy-powertools-mods-demo', 'plugin.json'), JSON.stringify({
      name: 'agy-powertools-mods-demo',
      displayName: 'Demo Companion',
      version: '0.2.0',
      author: 'tester'
    }));
    const portFile = join(tmp.dir, 'DevToolsActivePort');
    writeFileSync(portFile, '19224\n/devtools/browser/test\n');

    globalThis.fetch = async url => {
      if (String(url).includes('/json/list')) {
        return {
          ok: true,
          json: async () => [{
            id: 'win-mods',
            type: 'page',
            title: 'Antigravity',
            url: 'https://127.0.0.1:45124/c/conv-mods',
            webSocketDebuggerUrl: 'ws://127.0.0.1:19224/devtools/page/win-mods'
          }]
        };
      }
      throw new Error(`unexpected fetch: ${url}`);
    };

    let onEventHandler = null;
    const replies = new Map();
    let seq = 1;
    stop = startNativeIntegration({
      parseSessionData: () => ({ conversationId: 'conv-mods', requests: [], turns: [], contextWindow: {}, telemetry: {} }),
      portFile,
      dataDir,
      home: homeDir,
      pluginDir: repoRoot,
      wsl: false,
      onStatus() {},
      discover: async () => [],
      connect: async () => ({
        socket: { addEventListener() {}, close() {} },
        onEvent(fn) { onEventHandler = fn; },
        async send(method, params = {}) {
          if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'f-mods' } } };
          if (method === 'Page.addScriptToEvaluateOnNewDocument') return { identifier: 's-mods' };
          if (method === 'Runtime.evaluate') {
            const expr = String(params.expression || '');
            if (expr.includes('navigator.userAgent')) return { result: { value: { ua: 'Antigravity/2.36.0', isHub: true, sshKind: '', sshHost: '', title: 'Antigravity' } } };
            const m = expr.match(/globalThis\.__agyPowertoolsReceive\?\.\((\d+),([\s\S]+)\)$/);
            if (m) replies.set(Number(m[1]), JSON.parse(m[2]));
          }
          return { result: { value: true } };
        }
      })
    });

    await stop.ready;
    await onEventHandler({
      method: 'Runtime.executionContextCreated',
      params: { context: { id: 88, origin: 'https://127.0.0.1:45124', auxData: { isDefault: true, frameId: 'f-mods' } } }
    });

    // Zero startup replies for mods.list
    assert.equal(replies.size, 0);

    // Explicit lazy RPC mods.list returns curated + detected local mod cleanly
    const id = seq++;
    await onEventHandler({
      method: 'Runtime.bindingCalled',
      params: { name: '__agyPowertoolsHost', executionContextId: 88, payload: JSON.stringify({ id, method: 'mods.list' }) }
    });
    const res = replies.get(id);
    assert.equal(res.ok, true);
    assert.equal(res.counts.curated, registryIds.length);
    assert.deepEqual(res.mods.filter(mod => mod.source === 'curated').map(mod => mod.id).sort(), registryIds);
    assert.equal(res.counts.localUnlisted, 1);
    assert.ok(res.mods.some(m => m.id === 'agy-supplier-models' && m.source === 'curated' && m.installed === false));
    assert.ok(res.mods.some(m => m.id === 'agy-colab-panel' && m.source === 'curated' && m.installed === false));
    assert.ok(res.mods.some(m => m.id === 'agy-powertools-mods-demo' && m.source === 'local' && m.installed === true && m.installedVersion === '0.2.0'));
    // The renderer cannot supply a repository or opt itself into automatic checks.
    const fake = { id: 'untrusted', installed: true, source: 'curated', installedVersion: '1.0', repoUrl: 'https://github.com/fake/repo' };
    for (const manual of [false, true]) {
      const checkId = seq++;
      await onEventHandler({
        method: 'Runtime.bindingCalled',
        params: { name: '__agyPowertoolsHost', executionContextId: 88, payload: JSON.stringify({
          id: checkId, method: 'mods.checkUpdates', manual, mods: [fake], autoEnabled: true
        }) }
      });
      assert.deepEqual(replies.get(checkId).updates, {});
    }

    // mods.list may display a cached tag, but never accepts an instruction to go online.
    const mod = res.mods.find(m => m.id === 'agy-colab-panel');
    const folder = join(pluginsDir, mod.id);
    mkdirSync(folder);
    writeFileSync(join(dataDir, 'companion-updates.json'), JSON.stringify({
      checkedAt: Date.now(), releases: { [mod.repoUrl]: { tag: 'v2.0' } }
    }));
    for (const [version, status] of [['1.1', 'available'], ['2.0.0', 'current']]) {
      writeFileSync(join(folder, 'plugin.json'), JSON.stringify({ name: mod.id, version }));
      const listId = seq++;
      await onEventHandler({
        method: 'Runtime.bindingCalled',
        params: { name: '__agyPowertoolsHost', executionContextId: 88, payload: JSON.stringify({
          id: listId, method: 'mods.list', manual: true
        }) }
      });
      assert.equal(replies.get(listId).updates[mod.id].status, status);
    }
  } finally {
    if (stop) await stop();
    globalThis.fetch = fetchBefore;
    tmp.clean();
  }
});

test('companion checks use only installed curated repositories, coalesce requests and recompare cached tags for a day', async t => {
  assert.equal(DEFAULT_SETTINGS.autoCheckCompanionUpdates, false);
  assert.ok(NON_PORTABLE_SETTING_KEYS.has('autoCheckCompanionUpdates'));
  const tmp = makeTempDir();
  t.after(tmp.clean);
  let time = 1000;
  const calls = [];
  const target = 'https://api.github.com/repositories/1234/releases/latest';
  const options = { now: () => time, fetcher: async (url, opts) => {
    calls.push({ url, opts });
    if (url !== target) return new Response(null, { status: 301, headers: { location: target } });
    return Response.json({ tag_name: 'v2.0', html_url: 'https://example.org/untrusted' });
  } };
  const check = createCompanionUpdateChecker(tmp.dir, options);
  const mod = { id: 'tray', source: 'curated', installed: true, installedVersion: '1.1.0', installedPath: '/private', repoUrl: 'https://github.com/owner/tray' };
  const mods = [mod, { ...mod, id: 'absent', installed: false, repoUrl: 'https://github.com/owner/absent' },
    { ...mod, id: 'local', source: 'local', repoUrl: 'https://github.com/owner/local' }];
  assert.deepEqual(await check(mods), {});
  assert.equal(calls.length, 0);
  const auto = { autoEnabled: true };
  const [a, b] = await Promise.all([check(mods, auto), check(mods, { manual: true })]);
  assert.deepEqual(a, { tray: { status: 'available', tag: 'v2.0' } });
  assert.deepEqual(b, a);
  assert.deepEqual(calls.map(c => c.url), ['https://api.github.com/repos/owner/tray/releases/latest', target]);
  for (const { opts } of calls) {
    assert.equal(opts.redirect, 'manual');
    assert.ok(opts.signal instanceof AbortSignal);
    assert.doesNotMatch(JSON.stringify(opts), /private|1\.1\.0|authorization/i);
  }
  assert.doesNotMatch(readFileSync(join(tmp.dir, 'companion-updates.json'), 'utf8'), /private|1\.1\.0|untrusted/);
  const reopened = createCompanionUpdateChecker(tmp.dir, options);
  time += 86400000 - 1;
  const mixed = await reopened([mod, { ...mod, id: 'other', installedVersion: 'dev' }], auto);
  assert.equal(mixed.other.status, 'unsupported-release');
  for (const [installedVersion, status] of [['2.0.0', 'current'], ['v2.1.0-beta.1', 'current'], ['2.0.0-beta.1', 'available']]) {
    assert.equal((await reopened([{ ...mod, installedVersion }], auto)).tray.status, status);
  }
  assert.equal(calls.length, 2);
  time++;
  await reopened(mods, auto);
  assert.equal(calls.length, 4);
  await reopened(mods, { manual: true });
  assert.equal(calls.length, 6);
});

test('local refresh rechecks the installed version against fresh tags without fetching, even after a restart', async t => {
  const tmp = makeTempDir();
  t.after(tmp.clean);
  let calls = 0, time = 1000;
  const options = { now: () => time, fetcher: async () => {
    calls++;
    return Response.json({ tag_name: 'v2.0' });
  } };
  const mod = { id: 'demo', source: 'curated', installed: true, installedVersion: '1.1', repoUrl: 'https://github.com/user/demo' };
  const local = { cacheOnly: true };
  const check = createCompanionUpdateChecker(tmp.dir, options);
  assert.deepEqual(await check([mod], local), {});
  assert.equal(calls, 0);
  const manual = await check([mod], { manual: true });
  assert.deepEqual(await check([mod], local), manual);
  const reopened = createCompanionUpdateChecker(tmp.dir, options);
  assert.deepEqual(await reopened([{ ...mod, installedVersion: '2.0.0' }], local), { demo: { status: 'current' } });
  assert.deepEqual(await reopened([{ ...mod, installed: false }], local), {});
  assert.deepEqual(await reopened([{ ...mod, repoUrl: 'https://github.com/other/demo' }], local), {});
  time += 86400000;
  assert.deepEqual(await reopened([mod], local), {});
  assert.equal(calls, 1);
});

test('a concurrent manual check shares pending requests and also checks newly installed repositories', async t => {
  const tmp = makeTempDir();
  t.after(tmp.clean);
  const a = { id: 'first', source: 'curated', installed: true, installedVersion: '1.0', repoUrl: 'https://github.com/user/first' };
  const b = { ...a, id: 'second', repoUrl: 'https://github.com/user/second' };
  const started = Promise.withResolvers(), gate = Promise.withResolvers();
  const calls = [];
  const options = { now: () => 1000, fetcher: async url => {
    calls.push(url);
    started.resolve();
    await gate.promise;
    return Response.json({ tag_name: 'v2.0' });
  } };
  const check = createCompanionUpdateChecker(tmp.dir, options);
  const other = createCompanionUpdateChecker(tmp.dir, options);
  const first = check([a], { autoEnabled: true });
  await started.promise;
  const manual = check([a, b], { manual: true });
  const parallel = other([a], { autoEnabled: true });
  const local = await other([a], { cacheOnly: true });
  gate.resolve();
  assert.deepEqual(local, {});
  const [one, both, shared] = await Promise.all([first, manual, parallel]);
  assert.equal(one.first.status, 'available');
  assert.deepEqual(one, shared);
  assert.equal(both.first.status, 'available');
  assert.equal(both.second.status, 'available');
  assert.deepEqual(await other([a, b], { cacheOnly: true }), both);
  assert.deepEqual(calls, ['first', 'second'].map(name => `https://api.github.com/repos/user/${name}/releases/latest`));
});

test('a missing, malformed, redirected or failed release cannot hide updates for other companions', async t => {
  const tmp = makeTempDir();
  t.after(tmp.clean);
  const responses = {
    stable: Response.json({ tag_name: '1.10.0' }),
    beta: Response.json({ tag_name: 'v2.0-beta.1' }),
    prerelease: Response.json({ tag_name: 'v2.0', prerelease: true }),
    draft: Response.json({ tag_name: 'v2.0', draft: true }),
    invalid: Response.json({ tag_name: '../bad' }),
    large: new Response('{}', { headers: { 'content-length': '2097152' } }),
    redirect: new Response(null, { status: 301, headers: { location: 'https://example.org/repositories/1234/releases/latest' } }),
    missing: new Response(null, { status: 404 }),
    offline: null,
    limited: new Response(null, { status: 429 })
  };
  const mods = Object.keys(responses).map(id => ({ id, source: 'curated', installed: true, installedVersion: '1.9', repoUrl: `https://github.com/demo/${id}` }));
  mods.push({ ...mods[0], id: 'unknown', installedVersion: 'dev', repoUrl: 'https://github.com/demo/unknown' });
  const calls = [];
  const check = createCompanionUpdateChecker(tmp.dir, { fetcher: async url => {
    calls.push(url);
    const res = responses[url.split('/')[5]];
    if (!res) throw new Error('offline');
    return res;
  } });
  const results = await check(mods, { autoEnabled: true });
  assert.equal(calls.length, Object.keys(responses).length);
  assert.ok(calls.every(url => url.startsWith('https://api.github.com/repos/demo/')));
  assert.equal(results.stable.status, 'available');
  for (const id of ['beta', 'prerelease', 'draft', 'invalid', 'unknown']) assert.equal(results[id].status, 'unsupported-release');
  for (const id of ['large', 'redirect', 'offline']) assert.equal(results[id].status, 'error');
  assert.equal(results.missing.status, 'no-release');
  assert.equal(results.limited.status, 'rate-limited');
  assert.deepEqual(await check(mods, { autoEnabled: true }), results);
  assert.equal(calls.length, Object.keys(responses).length);
});

for (const initial of ['empty', 'failed', 'installed']) test(`local refresh stays offline with auto-check enabled (initial scan ${initial})`, async t => {
  let scans = 0, checks = 0;
  const result = () => ({ ok: true, mods: [{ id: 'demo', source: 'curated', installed: initial === 'installed' || scans > 1 }] });
  const ui = createSettingsUiHarness({ autoCheckCompanionUpdates: true }, {
    listCompanionMods: async () => {
      if (++scans === 1 && initial === 'failed') throw new Error('scan failed');
      return result();
    },
    checkCompanionUpdates: async () => { checks++; return result(); }
  });
  t.after(ui.dispose);
  const render = async () => {
    for (let i = 0; i < 3; i++) { ui.renderSettings(); await ui.flushEffects(); }
    return ui.renderSettings();
  };
  ui.find(ui.renderSettings(), 'agy-settings-cat-beta').props.onClick();
  const first = await render();
  const expected = initial === 'installed' ? 1 : 0;
  assert.equal(checks, expected);
  ui.find(first, 'agy-mods-refresh').props.onClick();
  const populated = await render();
  assert.equal(scans, 2);
  assert.equal(checks, expected);
  assert.equal(ui.find(populated, 'agy-mods-check').props.disabled, false);
});

test('companion update controls keep refresh local, opt in separately and link only to the curated release', async t => {
  const calls = [];
  const mod = { id: 'demo', name: 'Demo', installed: true, installedVersion: 'v1.1', source: 'curated', repoUrl: 'https://github.com/demo/repo' };
  const snapshot = { ok: true, mods: [mod, { ...mod, id: 'local', source: 'local' }] };
  const result = { status: 'available', tag: 'v2.0', html_url: 'https://example.org/ignored' };
  const ui = createSettingsUiHarness({}, {
    listCompanionMods: async () => snapshot,
    checkCompanionUpdates: async manual => {
      calls.push(manual);
      return { ...snapshot, updates: { demo: result, local: result } };
    }
  });
  t.after(ui.dispose);
  ui.find(ui.renderSettings(), 'agy-settings-cat-beta').props.onClick();
  const render = async () => {
    ui.renderSettings();
    await ui.flushEffects();
    return ui.renderSettings();
  };
  await render();
  let tree = await render();
  assert.equal(ui.find(tree, 'agy-mods-auto-check').props.checked, false);
  ui.find(tree, 'agy-mods-refresh').props.onClick();
  tree = await render();
  assert.deepEqual(calls, []);
  ui.find(tree, 'agy-mods-check').props.onClick();
  tree = await render();
  assert.deepEqual(calls, [true]);
  assert.equal(ui.collectText(ui.find(tree, 'agy-mod-status-demo')).trim(), 'v1.1');
  const link = ui.find(tree, 'agy-mod-update-demo');
  assert.equal(link.props.href, 'https://github.com/demo/repo/releases/tag/v2.0');
  assert.match(ui.collectText(link), /发现新版本 v2\.0/);
  assert.equal(ui.find(tree, 'agy-mod-update-local'), null);
  ui.find(tree, 'agy-mods-auto-check').props.onCheckedChange(true);
  tree = await render();
  assert.equal(ui.options.autoCheckCompanionUpdates, true);
  assert.deepEqual(calls, [true, false]);
  ui.find(tree, 'agy-mods-auto-check').props.onCheckedChange(false);
  await render();
  assert.deepEqual(calls, [true, false]);
  for (const language of SUPPORTED_LANGUAGES) {
    ui.setLanguage(language);
    const section = ui.find(ui.renderSettings(), 'agy-companion-mods-section');
    const copy = ui.collectText(section);
    assert.doesNotMatch(copy, FORBIDDEN_DOT_RE);
    if (language !== 'en') assert.doesNotMatch(copy, /Automatically check once|Only installed curated|Version v2\.0 available/, language);
  }
});

test('CompanionModsSection renders curated and local mods, supports copy prompt + cross-tab search, and has 0 middle dots across all 13 languages', async () => {
  const tmp = makeTempDir('agy-ui-mods-');
  const clipboardWrites = [];
  const timers = [];
  let rpcCount = 0;

  try {
    const pluginsDir = join(tmp.dir, 'plugins');
    mkdirSync(join(pluginsDir, 'agy-supplier-models'), { recursive: true });
    writeFileSync(join(pluginsDir, 'agy-supplier-models', 'plugin.json'), JSON.stringify({
      name: 'agy-supplier-models',
      version: '0.5.0',
      author: 'holoiallo'
    }));
    mkdirSync(join(pluginsDir, 'agy-powertools-mods-fastmode'), { recursive: true });
    writeFileSync(join(pluginsDir, 'agy-powertools-mods-fastmode', 'plugin.json'), JSON.stringify({
      name: 'agy-powertools-mods-fastmode',
      displayName: 'Fast Mode',
      version: '1.0.2',
      author: 'alice',
      description: 'Quick toggle helper'
    }));

    const snapshot = listCompanionMods({ pluginDir: repoRoot, pluginsDir });
    const ui = createSettingsUiHarness(
      { language: 'zh-CN' },
      {
        onClipboardWrite: txt => clipboardWrites.push(txt),
        setTimeout: (fn, ms) => {
          const entry = { fn, ms };
          timers.push(entry);
          return entry;
        },
        listCompanionMods: async () => {
          rpcCount += 1;
          return snapshot;
        }
      }
    );

    try {
      // 1. General tab does NOT trigger mods.list RPC (strictly lazy!)
      let tree = ui.renderSettings();
      await ui.flushEffects();
      assert.equal(rpcCount, 0, 'mods.list must NOT be called before user opens Advanced tab');

      // 2. Open Advanced tab -> CompanionModsSection fetches mods lazily & renders cards
      ui.find(tree, 'agy-settings-cat-beta').props.onClick();
      tree = ui.renderSettings();
      await ui.flushEffects();
      tree = ui.renderSettings();
      assert.equal(rpcCount, 1);

      const section = ui.find(tree, 'agy-companion-mods-section');
      assert.ok(section, 'CompanionModsSection must render in Advanced tab');
      assert.match(ui.collectText(section), /插件的插件/);
      assert.ok(ui.find(section, 'agy-mods-guide-link'));
      assert.ok(ui.find(section, 'agy-mods-refresh'));
      assert.equal(ui.find(section, 'agy-mods-banner'), null, 'naming banner must not clutter main UI');

      // Curated uninstalled mod row renders cleanly with compute icon & action button
      const colabCard = ui.find(section, 'agy-mod-card-agy-colab-panel');
      assert.ok(colabCard);
      assert.equal(ui.find(colabCard, 'agy-mod-status-agy-colab-panel'), null);
      assert.ok(ui.find(colabCard, 'agy-mod-action-agy-colab-panel'));

      // Curated installed mod row renders compactly with icon tile, status dot/version, and click popover for actions
      const supplierCard = ui.find(section, 'agy-mod-card-agy-supplier-models');
      assert.ok(supplierCard);
      assert.match(ui.collectText(ui.find(supplierCard, 'agy-mod-status-agy-supplier-models')), /v0\.5\.0/);
      assert.equal(ui.find(supplierCard, 'agy-mod-popover-agy-supplier-models'), null);

      // Click action button opens sleek popover with copy prompt + repo link + concise third-party note
      ui.find(supplierCard, 'agy-mod-action-agy-supplier-models').props.onClick({ stopPropagation() {} });
      tree = ui.renderSettings();
      const supplierPop = ui.find(tree, 'agy-mod-popover-agy-supplier-models');
      assert.ok(supplierPop);
      assert.match(ui.collectText(ui.find(supplierPop, 'agy-mod-pop-status-agy-supplier-models')), /已安装 v0\.5\.0/);
      assert.equal(ui.find(supplierPop, 'agy-mod-open-agy-supplier-models').props.href, 'https://github.com/holoiallo/agy-supplier-models');

      // Copy Agent install prompt button writes zh-CN prompt and shows copied state, resetting after 2000ms
      const copyBtn = ui.find(supplierPop, 'agy-mod-copy-prompt-agy-supplier-models');
      assert.ok(copyBtn);
      copyBtn.props.onClick();
      await new Promise(r => setImmediate(r));
      tree = ui.renderSettings();
      assert.equal(clipboardWrites.length, 1);
      assert.ok(clipboardWrites[0].includes('https://github.com/holoiallo/agy-supplier-models'));
      assert.match(ui.collectText(ui.find(tree, 'agy-mod-copy-prompt-agy-supplier-models')), /已复制提示词/);
      assert.equal(timers.at(-1).ms, 2000);
      timers.at(-1).fn();
      tree = ui.renderSettings();
      assert.match(ui.collectText(ui.find(tree, 'agy-mod-copy-prompt-agy-supplier-models')), /复制 Agent 安装提示词/);

      // Unlisted local mod row shows version/local indicator and popover omits repo/copy buttons
      const localCard = ui.find(tree, 'agy-mod-card-agy-powertools-mods-fastmode');
      assert.ok(localCard);
      assert.match(ui.collectText(ui.find(localCard, 'agy-mod-status-agy-powertools-mods-fastmode')), /v1\.0\.2/);
      ui.find(localCard, 'agy-mod-action-agy-powertools-mods-fastmode').props.onClick({ stopPropagation() {} });
      tree = ui.renderSettings();
      const localPop = ui.find(tree, 'agy-mod-popover-agy-powertools-mods-fastmode');
      assert.ok(localPop);
      assert.match(ui.collectText(ui.find(localPop, 'agy-mod-pop-status-agy-powertools-mods-fastmode')), /本地扩展 v1\.0\.2/);
      assert.equal(ui.find(localPop, 'agy-mod-open-agy-powertools-mods-fastmode'), null);
      assert.equal(ui.find(localPop, 'agy-mod-copy-prompt-agy-powertools-mods-fastmode'), null);

      // Refresh button triggers another lazy RPC
      ui.find(tree, 'agy-mods-refresh').props.onClick();
      await new Promise(r => setImmediate(r));
      assert.equal(rpcCount, 2);

      // Re-open supplier popover to test zh-TW and en copy prompts
      ui.find(ui.renderSettings(), 'agy-mod-action-agy-supplier-models').props.onClick({ stopPropagation() {} });
      ui.setLanguage('zh-TW');
      tree = ui.renderSettings();
      ui.find(tree, 'agy-mod-copy-prompt-agy-supplier-models').props.onClick();
      await new Promise(r => setImmediate(r));
      assert.ok(clipboardWrites.at(-1).includes('外掛') || clipboardWrites.at(-1).includes('保留'));

      ui.setLanguage('en');
      tree = ui.renderSettings();
      ui.find(tree, 'agy-mod-copy-prompt-agy-supplier-models').props.onClick();
      await new Promise(r => setImmediate(r));
      assert.ok(clipboardWrites.at(-1).includes('Please review and install'));

      // 3. Cross-category search finds CompanionModsSection from General tab
      ui.setLanguage('zh-CN');
      tree = ui.renderSettings();
      ui.find(tree, 'agy-settings-cat-general').props.onClick();
      tree = ui.renderSettings();
      const searchInput = ui.find(tree, 'agy-settings-search');
      for (const q of ['插件的插件', '伴生插件', '检查更新', 'agy-powertools-mods', 'agy-supplier-models', 'agy-colab-panel', 'colab', 'Plugins for Powertools']) {
        searchInput.props.onChange({ target: { value: q } });
        const filtered = ui.renderSettings();
        assert.ok(ui.find(filtered, 'agy-companion-mods-section'), `Search "${q}" must find CompanionModsSection`);
      }
      searchInput.props.onChange({ target: { value: '' } });
      ui.find(ui.renderSettings(), 'agy-settings-cat-beta').props.onClick();

      // 4. All 13 languages render CompanionModsSection cleanly with ZERO forbidden middle dots!
      for (const lang of SUPPORTED_LANGUAGES) {
        ui.setLanguage(lang);
        const langTree = ui.renderSettings();
        const modSec = ui.find(langTree, 'agy-companion-mods-section');
        assert.ok(modSec, `CompanionModsSection missing for locale ${lang}`);
        const textOut = ui.collectText(modSec);
        assert.equal(FORBIDDEN_DOT_RE.test(textOut), false, `Forbidden middle dot found in CompanionModsSection for locale ${lang}`);
      }
    } finally {
      ui.dispose();
    }
  } finally {
    tmp.clean();
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import {
  DEFAULT_SETTINGS,
  exportSettingsPayload,
  normalizeSettings,
  sanitizeImportedSettings
} from '../lib/settings.mjs';
import { portableSettings } from '../lib/webdav-snapshot.mjs';
import { getLocalePack, SUPPORTED_LANGUAGES } from '../lib/locales/index.mjs';
import { toZhTw } from '../lib/zh-tw.mjs';

const FORBIDDEN_DOTS = /[\u00b7\u2022\u2027\u30fb]/;

function makeSchemas(includeSubagent = true) {
  const base = {
    CascadeConfigSchema: { typeName: 'exa.cortex_pb.CascadeConfig' },
    CheckpointConfigSchema: { typeName: 'exa.cortex_pb.CheckpointConfig' },
    CascadePlannerConfigSchema: { typeName: 'exa.cortex_pb.CascadePlannerConfig' },
    PromptSectionCustomizationConfigSchema: { typeName: 'exa.cortex_pb.PromptSectionCustomizationConfig' },
    PromptSectionSchema: { typeName: 'exa.cortex_pb.PromptSection' }
  };
  if (!includeSubagent) return base;
  return {
    ...base,
    CascadeToolConfigSchema: { typeName: 'exa.cortex_pb.CascadeToolConfig' },
    InvokeSubagentToolConfigSchema: { typeName: 'exa.cortex_pb.InvokeSubagentToolConfig' },
    SubagentModelOptionsSchema: { typeName: 'exa.cortex_pb.SubagentModelOptions' },
    SubagentModelOptionSchema: { typeName: 'exa.cortex_pb.SubagentModelOption' },
    SubagentModelOption_NamedModelSchema: { typeName: 'exa.cortex_pb.SubagentModelOption.NamedModel' },
    ModelCatalogKeySchema: { typeName: 'exa.cortex_pb.ModelCatalogKey' },
    ModelTierConfigSchema: { typeName: 'exa.cortex_pb.ModelTierConfig' }
  };
}

function createClientHarness({
  includeSubagentSchemas = true,
  hostname = '127.0.0.1',
  initialEmail = 'pro@example.com',
  clientModelConfigs = [],
  availableModelsResponse = null,
  initialBaseConfig = () => ({})
} = {}) {
  let currentEmail = initialEmail;
  let currentStoreConfigs = clientModelConfigs;
  let currentAvailableResponse = availableModelsResponse;
  let getAvailableCalls = 0;
  const sentPayloads = [];
  const state = () => ({
    userStatus: {
      email: currentEmail,
      cascadeModelConfigData: {
        clientModelConfigs: currentStoreConfigs
      }
    }
  });
  const store = { getState: state, dispatch() {}, subscribe: () => () => {} };
  const cloudCodeService = {
    retrieveUserQuotaSummary() { return Promise.resolve({}); },
    async getAvailableModels() {
      getAvailableCalls += 1;
      return typeof currentAvailableResponse === 'function'
        ? currentAvailableResponse()
        : currentAvailableResponse;
    }
  };
  const chatService = {
    forkConversation() {},
    async sendUserCascadeMessage(payload) {
      sentPayloads.push(payload);
      return { ok: true };
    }
  };
  const element = {
    '__reactFiber$fixture': {
      tag: 10,
      memoizedProps: { value: chatService },
      return: {
        tag: 10,
        memoizedProps: {
          value: {
            store,
            core: { cloudCodeService }
          }
        }
      }
    }
  };
  const cloneMsg = (schema, value) => {
    const cloned = structuredClone(value || {});
    if (schema?.typeName && !cloned.$typeName) cloned.$typeName = schema.typeName;
    return cloned;
  };
  const createMsg = (schema, init = {}) => ({
    $typeName: schema?.typeName || 'unknown',
    ...structuredClone(init)
  });
  let resolveFn = function resolveCascadeConfig() {
    return createMsg(schemas.CascadeConfigSchema, initialBaseConfig());
  };
  const schemas = makeSchemas(includeSubagentSchemas);
  const scopeHooks = {};
  Object.defineProperty(scopeHooks, 'resolveHook', {
    enumerable: true,
    configurable: true,
    get: () => resolveFn,
    set: fn => { resolveFn = fn; }
  });
  const context = vm.createContext({
    console,
    setTimeout,
    clearTimeout,
    location: { hostname, pathname: '/c/conv-1', origin: `http://${hostname}:50746` },
    document: {
      querySelector: () => element,
      querySelectorAll: () => []
    },
    I: schemas,
    tc: cloneMsg,
    Wb: createMsg,
    __agyNativeBindings: { names: { resolve: 'resolveHook', segment: 'segHook', menu: 'menuHook' } },
    __agyScopeHooks: scopeHooks
  });
  vm.runInContext(readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8'), context);
  return {
    adapter: context.__agyNativeAdapter,
    resolve: (...args) => resolveFn(...args),
    send: payload => chatService.sendUserCascadeMessage(payload),
    sentPayloads,
    getAvailableCalls: () => getAvailableCalls,
    setAccount({ email, configs, response }) {
      if (email !== undefined) currentEmail = email;
      if (configs !== undefined) currentStoreConfigs = configs;
      if (response !== undefined) currentAvailableResponse = response;
    }
  };
}

test('native subagent settings validate, normalize, export/import, and round-trip via WebDAV', () => {
  assert.equal(DEFAULT_SETTINGS.nativeSubagentAllModels, false);
  assert.equal(DEFAULT_SETTINGS.nativeSubagentTierFlashLite, '');
  assert.equal(DEFAULT_SETTINGS.nativeSubagentTierFlash, '');
  assert.equal(DEFAULT_SETTINGS.nativeSubagentTierPro, '');

  const normalized = normalizeSettings({
    nativeSubagentAllModels: true,
    nativeSubagentTierFlashLite: '  gemini-3.5-flash-lite  ',
    nativeSubagentTierFlash: 'gemini-helium-medium',
    nativeSubagentTierPro: 'claude-opus-5-5-high'
  });
  assert.equal(normalized.nativeSubagentAllModels, true);
  assert.equal(normalized.nativeSubagentTierFlashLite, 'gemini-3.5-flash-lite');
  assert.equal(normalized.nativeSubagentTierFlash, 'gemini-helium-medium');
  assert.equal(normalized.nativeSubagentTierPro, 'claude-opus-5-5-high');

  const rejected = normalizeSettings({
    nativeSubagentAllModels: 'yes',
    nativeSubagentTierFlashLite: '-leading-dash',
    nativeSubagentTierFlash: 'has space',
    nativeSubagentTierPro: 'bad\nnewline'
  });
  assert.equal(rejected.nativeSubagentAllModels, false);
  assert.equal(rejected.nativeSubagentTierFlashLite, '');
  assert.equal(rejected.nativeSubagentTierFlash, '');
  assert.equal(rejected.nativeSubagentTierPro, '');

  const exported = exportSettingsPayload(normalized, { pluginVersion: '2.21.0-beta.16' });
  assert.equal(exported.settings.nativeSubagentAllModels, true);
  assert.equal(exported.settings.nativeSubagentTierFlash, 'gemini-helium-medium');
  const imported = sanitizeImportedSettings(exported);
  assert.equal(imported.patch.nativeSubagentAllModels, true);
  assert.equal(imported.patch.nativeSubagentTierFlashLite, 'gemini-3.5-flash-lite');
  assert.equal(imported.patch.nativeSubagentTierFlash, 'gemini-helium-medium');
  assert.equal(imported.patch.nativeSubagentTierPro, 'claude-opus-5-5-high');

  const webdav = portableSettings({
    nativeSubagentAllModels: true,
    nativeSubagentTierFlashLite: 'gemini-3.5-flash-lite',
    nativeSubagentTierFlash: 'gemini-helium-medium',
    nativeSubagentTierPro: 'claude-opus-5-5-high'
  }, { strict: true });
  assert.deepEqual(webdav, {
    nativeSubagentAllModels: true,
    nativeSubagentTierFlashLite: 'gemini-3.5-flash-lite',
    nativeSubagentTierFlash: 'gemini-helium-medium',
    nativeSubagentTierPro: 'claude-opus-5-5-high'
  });
});

test('native-client injects SubagentModelOptions and ModelTierConfig safely with official defaults and guardrails', async () => {
  const sampleAvailable = {
    models: {
      'gemini-3.5-flash-lite': { displayName: 'Gemini 3.5 Flash Lite', disabled: false },
      'gemini-3.5-flash': { displayName: 'Gemini 3.5 Flash', disabled: false },
      'gemini-neon-high': { displayName: 'Gemini Neon (High)', disabled: false },
      'gemini-helium-medium': { displayName: 'Gemini Helium (Medium)', disabled: false },
      'claude-opus-5-5-high': { displayName: 'Claude Opus 5.5 (High)', disabled: false },
      'claude-sonnet-5-5-high': { displayName: 'Claude Sonnet 5.5 (High)', disabled: false },
      'claude-sonnet-dup': { displayName: 'Claude Sonnet 5.5 (High)', disabled: false },
      'disabled-model': { displayName: 'Disabled Model', disabled: true },
      'byom-model': { displayName: 'Local BYOM', disabled: false, model: 326, supportsModelInfoOverride: false },
      'orchestrator-v1': { displayName: 'Orchestrator', disabled: false },
      'inherit-collision': { displayName: 'Inherit', disabled: false }
    },
    tieredModelIds: {
      flashLite: ['gemini-3.5-flash-lite'],
      flash: ['gemini-3.5-flash'],
      pro: ['gemini-neon-high']
    },
    agentModelSorts: [{
      groups: [{
        modelIds: [
          'claude-opus-5-5-high',
          'claude-sonnet-5-5-high',
          'claude-sonnet-dup',
          'gemini-helium-medium',
          'disabled-model',
          'byom-model',
          'orchestrator-v1',
          'inherit-collision'
        ]
      }]
    }]
  };

  const harness = createClientHarness({
    availableModelsResponse: sampleAvailable,
    initialBaseConfig: () => ({
      plannerConfig: {
        toolConfig: {
          invokeSubagent: { enabled: true, maxNestingDepth: 2 }
        }
      }
    })
  });

  // Default OFF: zero getAvailableModels calls and zero config mutations
  assert.equal(harness.getAvailableCalls(), 0);
  const untouched = harness.resolve({ cascadeId: 'c1' });
  assert.equal(untouched.modelTiers, undefined);
  assert.equal(untouched.plannerConfig.toolConfig.invokeSubagent.modelOptions, undefined);
  assert.equal(harness.getAvailableCalls(), 0);

  // Enable all dropdown models with default tiers
  harness.adapter.setNativeSubagentConfig({ allModels: true });
  await harness.adapter.refreshNativeSubagentCatalog();
  assert.equal(harness.getAvailableCalls(), 1);

  const cfgAll = harness.resolve({ cascadeId: 'c1' });
  assert.equal(cfgAll.modelTiers, undefined);
  const invokeAll = cfgAll.plannerConfig.toolConfig.invokeSubagent;
  // Preserves existing invokeSubagent fields
  assert.equal(invokeAll.enabled, true);
  assert.equal(invokeAll.maxNestingDepth, 2);
  const optsAll = invokeAll.modelOptions;
  assert.equal(optsAll.description, 'Use options without a description only if explicitly requested by the user; otherwise default to the options above.');
  assert.equal(optsAll.options[0].kind.case, 'inherit');
  assert.match(optsAll.options[0].description, /Default to 'inherit'/);
  const namedAll = optsAll.options.slice(1).map(o => ({
    name: o.kind.value.name,
    modelName: o.kind.value.model.modelName,
    desc: o.description
  }));
  assert.deepEqual(namedAll, [
    { name: 'flash_lite', modelName: 'gemini-3.5-flash-lite', desc: 'The lightest, fastest model for trivial or high-volume tasks.' },
    { name: 'flash', modelName: 'gemini-3.5-flash', desc: 'A lighter, faster model for simple tasks.' },
    { name: 'pro', modelName: 'gemini-neon-high', desc: 'A larger model for complex work.' },
    { name: 'Claude Opus 5.5 (High)', modelName: 'claude-opus-5-5-high', desc: '' },
    { name: 'Claude Sonnet 5.5 (High)', modelName: 'claude-sonnet-5-5-high', desc: '' },
    // Duplicate label falls back to modelId so buildModelParam never rejects
    { name: 'claude-sonnet-dup', modelName: 'claude-sonnet-dup', desc: '' },
    { name: 'Gemini Helium (Medium)', modelName: 'gemini-helium-medium', desc: '' },
    // Label "Inherit" collides with reserved inherit -> falls back to modelId
    { name: 'inherit-collision', modelName: 'inherit-collision', desc: '' }
  ]);

  // Standalone tier override (allModels: false, flash -> gemini-helium-medium)
  harness.adapter.setNativeSubagentConfig({ allModels: false, flash: 'gemini-helium-medium' });
  const cfgTierOnly = harness.resolve({ cascadeId: 'c1' });
  assert.equal(cfgTierOnly.modelTiers.flash.modelName, 'gemini-helium-medium');
  assert.equal(cfgTierOnly.modelTiers.flashLite, undefined);
  assert.equal(cfgTierOnly.modelTiers.pro, undefined);
  const optsTierOnly = cfgTierOnly.plannerConfig.toolConfig.invokeSubagent.modelOptions;
  assert.equal(optsTierOnly.description, '');
  assert.deepEqual(
    optsTierOnly.options.slice(1).map(o => [o.kind.value.name, o.kind.value.model.modelName]),
    [
      ['flash_lite', 'gemini-3.5-flash-lite'],
      ['flash', 'gemini-helium-medium'],
      ['pro', 'gemini-neon-high']
    ]
  );

  // Account switch to a Free account without Claude -> unavailable saved override falls back safely!
  harness.adapter.setNativeSubagentConfig({ allModels: true, pro: 'claude-opus-5-5-high', flash: 'gemini-helium-medium' });
  harness.setAccount({
    email: 'free@example.com',
    configs: [
      { label: 'Gemini Helium (Medium)', modelId: 'gemini-helium-medium', disabled: false },
      { label: 'Gemini Neon (High)', modelId: 'gemini-neon-high', disabled: false }
    ],
    response: {
      models: {
        'gemini-3.5-flash-lite': { displayName: 'Gemini 3.5 Flash Lite', disabled: false },
        'gemini-helium-medium': { displayName: 'Gemini Helium (Medium)', disabled: false },
        'gemini-neon-high': { displayName: 'Gemini Neon (High)', disabled: false }
      },
      tieredModelIds: {
        flashLite: ['gemini-3.5-flash-lite'],
        flash: ['gemini-helium-medium'],
        pro: ['gemini-neon-high']
      },
      agentModelSorts: [{ groups: [{ modelIds: ['gemini-helium-medium', 'gemini-neon-high'] }] }]
    }
  });
  await harness.adapter.refreshNativeSubagentCatalog();
  const cfgFree = harness.resolve({ cascadeId: 'c2' });
  assert.equal(cfgFree.modelTiers.pro, undefined, 'unavailable Claude override must not be injected on Free account');
  assert.equal(cfgFree.modelTiers.flash.modelName, 'gemini-helium-medium');
  const freePro = cfgFree.plannerConfig.toolConfig.invokeSubagent.modelOptions.options.find(o => o.kind.value?.name === 'pro');
  assert.equal(freePro.kind.value.model.modelName, 'gemini-neon-high');

  // Cleanup & disable restores hooks cleanly
  harness.adapter.setEnabled(false);
  const afterDisable = harness.resolve({ cascadeId: 'c2' });
  assert.equal(afterDisable.modelTiers, undefined);
  assert.equal(afterDisable.plannerConfig.toolConfig.invokeSubagent.modelOptions, undefined);
  harness.adapter.dispose();
});

test('native-client guards alwaysInheritModel, older Antigravity schemas, Remote Control hosts, and cold-cache sends', async () => {
  // 1. alwaysInheritModel === true is respected
  const inheritOnly = createClientHarness({
    clientModelConfigs: [{ label: 'Claude Opus 5.5 (High)', modelId: 'claude-opus-5-5-high', disabled: false }],
    initialBaseConfig: () => ({
      plannerConfig: { toolConfig: { invokeSubagent: { alwaysInheritModel: true } } }
    })
  });
  inheritOnly.adapter.setNativeSubagentConfig({ allModels: true });
  const resInherit = inheritOnly.resolve({ cascadeId: 'c1' });
  assert.equal(resInherit.plannerConfig.toolConfig.invokeSubagent.modelOptions, undefined);
  inheritOnly.adapter.dispose();

  // 2. Older Antigravity without subagent schemas degrades safely
  const legacy = createClientHarness({
    includeSubagentSchemas: false,
    clientModelConfigs: [{ label: 'Gemini Neon', modelId: 'gemini-neon-high', disabled: false }]
  });
  assert.equal(legacy.adapter.getNativeSubagentCatalog().supported, false);
  legacy.adapter.setNativeSubagentConfig({ allModels: true, flash: 'gemini-neon-high' });
  const resLegacy = legacy.resolve({ cascadeId: 'c1' });
  assert.equal(resLegacy.modelTiers, undefined);
  assert.equal(resLegacy.plannerConfig, undefined);
  legacy.adapter.dispose();

  // 3. Remote Control non-loopback origin skips injection
  const remote = createClientHarness({
    hostname: 'antigravity.google.com',
    clientModelConfigs: [{ label: 'Claude Opus 5.5 (High)', modelId: 'claude-opus-5-5-high', disabled: false }]
  });
  assert.equal(remote.adapter.getNativeSubagentCatalog().isRemoteControl, true);
  remote.adapter.setNativeSubagentConfig({ allModels: true, flash: 'claude-opus-5-5-high' });
  const resRemote = remote.resolve({ cascadeId: 'c1' });
  assert.equal(resRemote.modelTiers, undefined);
  assert.equal(resRemote.plannerConfig, undefined);
  remote.adapter.dispose();

  // 4. Cold-cache sendUserCascadeMessage hydrates default tiers and upgrades Powertools-populated modelOptions
  let resolveFetch;
  const fetchPromise = new Promise(r => { resolveFetch = r; });
  const cold = createClientHarness({
    clientModelConfigs: [{ label: 'Claude Opus 5.5 (High)', modelId: 'claude-opus-5-5-high', disabled: false }],
    availableModelsResponse: () => fetchPromise
  });
  cold.adapter.setNativeSubagentConfig({ allModels: true });
  const firstResolved = cold.resolve({ cascadeId: 'c-cold' });
  // Before cloud catalog resolves, store fallback immediately exposes Claude
  assert.deepEqual(
    firstResolved.plannerConfig.toolConfig.invokeSubagent.modelOptions.options.slice(1).map(o => o.kind.value.model.modelName),
    ['claude-opus-5-5-high']
  );
  resolveFetch({
    models: {
      'gemini-3.5-flash': { displayName: 'Gemini 3.5 Flash', disabled: false },
      'claude-opus-5-5-high': { displayName: 'Claude Opus 5.5 (High)', disabled: false }
    },
    tieredModelIds: { flash: ['gemini-3.5-flash'] },
    agentModelSorts: [{ groups: [{ modelIds: ['claude-opus-5-5-high'] }] }]
  });
  await cold.send({ cascadeId: 'c-cold', cascadeConfig: firstResolved });
  const sentOptions = cold.sentPayloads[0].cascadeConfig.plannerConfig.toolConfig.invokeSubagent.modelOptions.options;
  assert.deepEqual(
    sentOptions.slice(1).map(o => [o.kind.value.name, o.kind.value.model.modelName]),
    [['flash', 'gemini-3.5-flash'], ['Claude Opus 5.5 (High)', 'claude-opus-5-5-high']]
  );
  cold.adapter.dispose();
});

function createSettingsPanelHarness(opts = {}, catalogOverride = null) {
  const panelsCode = readFileSync(new URL('../lib/native-panels.js', import.meta.url), 'utf8');
  const dashboardCode = readFileSync(new URL('../lib/dashboard.mjs', import.meta.url), 'utf8').replace(/^export\s+/gm, '');
  const helperCode = readFileSync(new URL('../lib/account-helpers.mjs', import.meta.url), 'utf8').replace(/^export\s+/gm, '');
  const i18nCode = readFileSync(new URL('../lib/native-i18n.js', import.meta.url), 'utf8');
  const hotkeyCode = readFileSync(new URL('../lib/prompt-enhance-hotkey.mjs', import.meta.url), 'utf8').replace(/^export\s+/gm, '');
  const componentStates = new Map();
  let activeComp = '';
  let hookIdx = 0;
  const React = {
    Fragment: Symbol('Fragment'),
    createElement(type, props, ...children) {
      const flat = children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false && c !== true);
      if (typeof type === 'function') {
        const prevComp = activeComp, prevIdx = hookIdx;
        activeComp = `${prevComp}/${type.name || 'anon'}:${props?.key ?? ''}`;
        hookIdx = 0;
        const out = type({ ...(props || {}), children: flat.length === 1 ? flat[0] : flat });
        activeComp = prevComp;
        hookIdx = prevIdx;
        return out;
      }
      return { type, props: props || {}, children: flat };
    },
    useState(init) {
      if (!componentStates.has(activeComp)) componentStates.set(activeComp, []);
      const s = componentStates.get(activeComp);
      const idx = hookIdx++;
      if (!(idx in s)) s[idx] = typeof init === 'function' ? init() : init;
      return [s[idx], v => { s[idx] = typeof v === 'function' ? v(s[idx]) : v; }];
    },
    useEffect() {},
    useLayoutEffect() {},
    useMemo(fn) { return fn(); },
    useRef(init) {
      if (!componentStates.has(activeComp)) componentStates.set(activeComp, []);
      const s = componentStates.get(activeComp);
      const idx = hookIdx++;
      if (!(idx in s)) s[idx] = { current: init };
      return s[idx];
    },
    useId: () => 'id-native-subagent',
    useCallback: fn => fn,
    useSyncExternalStore: (_, getSnap) => (typeof getSnap === 'function' ? getSnap() : undefined)
  };
  const currentOptions = { ...DEFAULT_SETTINGS, language: 'zh-CN', ...opts };
  const changes = [];
  const catalog = catalogOverride || {
    supported: true,
    isRemoteControl: false,
    models: [
      { modelId: 'claude-opus-5-5-high', label: 'Claude Opus 5.5 (High)' },
      { modelId: 'gemini-helium-medium', label: 'Gemini Helium (Medium)' },
      { modelId: 'gemini-neon-high', label: 'Gemini Neon (High)' }
    ],
    knownModels: {
      'gemini-3.5-flash-lite': 'Gemini 3.5 Flash Lite',
      'gemini-3.5-flash': 'Gemini 3.5 Flash',
      'gemini-neon-high': 'Gemini Neon (High)',
      'gemini-helium-medium': 'Gemini Helium (Medium)',
      'claude-opus-5-5-high': 'Claude Opus 5.5 (High)'
    },
    defaultTiers: {
      flashLite: 'gemini-3.5-flash-lite',
      flash: 'gemini-3.5-flash',
      pro: 'gemini-neon-high'
    },
    defaultTierLabels: {
      flashLite: 'Gemini 3.5 Flash Lite',
      flash: 'Gemini 3.5 Flash',
      pro: 'Gemini Neon (High)'
    }
  };
  let refreshCalls = 0;
  const ctx = vm.createContext({
    React,
    console,
    setTimeout,
    clearTimeout,
    navigator: { platform: 'Win32' },
    MutationObserver: class { observe() {} disconnect() {} },
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 },
    document: {
      documentElement: { style: {}, dataset: {}, getAttribute: () => null, setAttribute() {}, removeAttribute() {} },
      head: { append() {}, appendChild() {}, querySelector: () => null },
      body: { append() {}, appendChild() {}, contains: () => false },
      createElement: tag => ({ tagName: tag, style: {}, dataset: {}, setAttribute() {}, appendChild() {}, remove() {} }),
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {},
      removeEventListener() {}
    },
    window: { addEventListener() {}, removeEventListener() {} },
    __agyToZhTw: toZhTw,
    __agyLocalePack: getLocalePack(currentOptions.language),
    __agyPlatform: 'win32',
    __agyProject: { version: '2.21.0-beta.16', repo: 'https://github.com/WhiteBr1ck/agy-powertools' },
    HC: ({ children }) => React.createElement('div', null, children),
    IC: ({ children }) => React.createElement('div', null, children),
    JC: ({ children }) => React.createElement('div', null, children),
    KC: ({ children, onClick, ...p }) => React.createElement('button', { onClick, ...p }, children),
    GC: ({ children }) => React.createElement('div', null, children),
    Uy: ({ children, ...p }) => React.createElement('button', p, children),
    XP: ({ checked, onCheckedChange, ...p }) => React.createElement('button', { role: 'switch', 'aria-checked': checked, onClick: () => onCheckedChange?.(!checked), ...p }),
    UP: ({ label, description, rightElement, extraContent, ...p }) => React.createElement('div', p, label, description, rightElement, extraContent),
    TP: ({ children, ...p }) => React.createElement('div', p, children),
    VP: ({ title, headerRight, children, ...p }) => React.createElement('section', p, React.createElement('header', null, title, headerRight), children),
    dq: ({ name }) => React.createElement('span', { 'data-icon': name }),
    kT: ({ children }) => React.createElement('div', null, children),
    lT: ({ children }) => React.createElement('div', null, children),
    mT: ({ children }) => React.createElement('div', null, children),
    nT: ({ children }) => React.createElement('div', null, children),
    Sy: ({ children }) => React.createElement('div', null, children)
  });
  vm.runInContext(`(() => { ${dashboardCode}; globalThis.__agyDashboard = { modelIdentity, modelDisplayName, summarizeRequests, overviewSummaryRangeKey, subscriptionIdentity, distributionModels, summarizeDevices, distributionDevices, summarizeProjects, distributionProjects, summarizeResponseModels, summarizeModelVariants, timestampToMs, resolveWeeklyQuotaWindow, dateRange }; })();`, ctx);
  vm.runInContext(`(() => { ${helperCode}; globalThis.__agyAccounts = { resolveCurrentAccount, quotaGroupMeta, resolveModelQuotaGroup, accountBucketStatus, summarizeAccountQuota, formatRelativeTime, formatResetCountdown, formatCompactCountdown, accountInitials, selectAutoSwitchCandidate, weeklyPaceSummary, buildBurnCurveSparkline, formatBurnSpan, buildQuotaCapacityChart }; })();`, ctx);
  vm.runInContext(`(() => { ${hotkeyCode}; globalThis.__agyPromptEnhanceHotkey = { DEFAULT_PROMPT_ENHANCE_HOTKEY, validatePromptEnhanceHotkey, normalizePromptEnhanceHotkey, isValidPromptEnhanceHotkey, parsePromptEnhanceHotkey, formatPromptEnhanceHotkey, capturePromptEnhanceHotkeyEvent, matchPromptEnhanceHotkey }; })();`, ctx);
  vm.runInContext(i18nCode, ctx);
  vm.runInContext(panelsCode, ctx);
  const env = {
    version: '2.21.0-beta.16',
    t: k => ctx.__agyI18n.t(k, currentOptions.language),
    options: () => currentOptions,
    defaults: DEFAULT_SETTINGS,
    settingsError: () => '',
    customFontError: () => '',
    customCodeFontError: () => '',
    customFontNotice: () => '',
    customCodeFontNotice: () => '',
    state: () => ({ contextWindow: { maxTokens: 200000 } }),
    account: () => null,
    accountFetchedAt: () => null,
    proxyStatus: () => null,
    updates: () => ({}),
    capabilities: () => ({ email: 'pro@example.com', models: catalog.models }),
    nativeSubagentCatalog: () => catalog,
    refreshNativeSubagentCatalog: async () => { refreshCalls += 1; return catalog; },
    aiProviders: () => [],
    loadAiProviders: async () => [],
    externalWorkers: () => null,
    listExternalWorkers: async () => ({ ok: true }),
    change: async patch => { Object.assign(currentOptions, patch); changes.push(patch); },
    accounts: () => null,
    dashboard: () => ({ requests: [], errors: [], pricing: { rates: [] } }),
    rates: () => [],
    estimates: () => [],
    request: async () => ({}),
    subscribe: () => () => {},
    revision: () => 0,
    snapshot: () => 0,
    platform: 'win32',
    isRemoteSsh: () => false,
    updateStatus: () => ({})
  };
  const api = ctx.__agyPanels(env);
  const renderSettings = () => {
    activeComp = 'root';
    hookIdx = 0;
    return React.createElement(api.Settings, { options: currentOptions });
  };
  const findAll = (node, pred, acc = []) => {
    if (!node || typeof node !== 'object') return acc;
    if (pred(node)) acc.push(node);
    if (Array.isArray(node.children)) node.children.forEach(c => findAll(c, pred, acc));
    return acc;
  };
  const find = (node, testId) => findAll(node, n => n.props?.['data-testid'] === testId)[0] || null;
  const collectText = node => {
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (!node || typeof node !== 'object') return '';
    return (node.children || []).map(collectText).join(' ');
  };
  return { renderSettings, find, findAll, collectText, changes, currentOptions, getRefreshCalls: () => refreshCalls };
}

test('Settings Advanced > Assistance & agents renders native subagent controls, search, unavailable warning, and reset', () => {
  const ui = createSettingsPanelHarness({ language: 'zh-CN' });
  let tree = ui.renderSettings();
  // Switch to Advanced (beta) tab
  ui.find(tree, 'agy-settings-cat-beta').props.onClick();
  tree = ui.renderSettings();
  const row = ui.find(tree, 'agy-setting-row-nativeSubagentAllModels');
  assert.ok(row, 'native subagent toggle row must be in Advanced > Assistance & agents');
  // Collapsed by default when off and no tier overrides
  assert.equal(ui.find(tree, 'agy-setting-row-nativeSubagentModelsOptions'), null);

  // Clicking "档位映射" expands the tier panel even while allModels stays off
  ui.find(tree, 'agy-native-subagent-tiers-toggle').props.onClick();
  tree = ui.renderSettings();
  const panel = ui.find(tree, 'agy-setting-row-nativeSubagentModelsOptions');
  assert.ok(panel, 'Tier mapping toggle must expand subordinate panel');
  const panelText = ui.collectText(panel);
  assert.match(panelText, /账号可用下拉模型:\s*3/);
  assert.match(panelText, /跟随官方默认（Gemini 3\.5 Flash）/);
  assert.equal(FORBIDDEN_DOTS.test(ui.collectText(tree)), false);

  // Toggle allModels ON -> saves setting
  ui.find(tree, 'agy-setting-nativeSubagentAllModels').props.onClick();
  assert.equal(ui.currentOptions.nativeSubagentAllModels, true);

  // Unavailable saved tier shows warning
  const warnUi = createSettingsPanelHarness({
    language: 'zh-CN',
    nativeSubagentTierPro: 'retired-model-v1'
  });
  let warnTree = warnUi.renderSettings();
  warnUi.find(warnTree, 'agy-settings-cat-beta').props.onClick();
  warnTree = warnUi.renderSettings();
  assert.ok(warnUi.find(warnTree, 'agy-setting-nativeSubagentTierPro-warning'));

  // Search works across categories
  const searchUi = createSettingsPanelHarness({ language: 'en' });
  let searchTree = searchUi.renderSettings();
  searchUi.find(searchTree, 'agy-settings-search').props.onChange({ target: { value: 'flash_lite' } });
  searchTree = searchUi.renderSettings();
  assert.ok(searchUi.find(searchTree, 'agy-setting-row-nativeSubagentAllModels'));

  // Section reset clears all 4 native subagent settings
  const resetUi = createSettingsPanelHarness({
    language: 'en',
    nativeSubagentAllModels: true,
    nativeSubagentTierFlash: 'gemini-helium-medium'
  });
  let resetTree = resetUi.renderSettings();
  resetUi.find(resetTree, 'agy-settings-cat-beta').props.onClick();
  resetTree = resetUi.renderSettings();
  resetUi.find(resetTree, 'agy-section-reset-beta-assist').props.onClick();
  assert.equal(resetUi.currentOptions.nativeSubagentAllModels, false);
  assert.equal(resetUi.currentOptions.nativeSubagentTierFlash, '');
});

test('all 13 locales translate native subagent model UI strings with zero forbidden middle dots', () => {
  const keys = [
    'Expose all dropdown models to native subagents',
    'Off by default. Lets you explicitly ask the main agent to run native subagents or workflows on any enabled model from your account picker (such as Claude or Helium) using your built-in Antigravity quota. Without an explicit request, the main agent still follows default rules and will not switch to other models on its own.',
    'When no specific model is requested, the main agent defaults to inheriting the main conversation or picks one of the three tiers below; override any tier here even while the toggle above is off.',
    'Tier mapping',
    'Available dropdown models',
    'Refresh model catalog',
    'The current Antigravity version does not support native subagent model overrides.',
    'Native subagent model overrides are skipped automatically in Remote Control sessions.',
    'flash_lite tier',
    'Used for lightweight or high-volume tasks.',
    'flash tier',
    'Used for simple subagent and workflow tasks.',
    'pro tier',
    'Used for complex analysis and multi-step work.',
    'Follow official default',
    'This model is unavailable on the current account and will fall back to the official default when sending.',
    'Adjust before starting a new conversation; changing models mid-conversation invalidates the prompt cache.'
  ];
  for (const lang of SUPPORTED_LANGUAGES) {
    if (lang === 'zh-CN' || lang === 'zh-TW' || lang === 'en') continue;
    const pack = getLocalePack(lang);
    assert.ok(pack?.uiEntries, `missing locale pack for ${lang}`);
    for (const key of keys) {
      const translated = pack.uiEntries[key];
      assert.equal(typeof translated, 'string', `${lang} missing translation for "${key}"`);
      assert.ok(translated.trim().length > 0, `${lang} empty translation for "${key}"`);
      assert.equal(FORBIDDEN_DOTS.test(translated), false, `${lang} contains forbidden middle dot in "${translated}"`);
    }
  }
  for (const key of keys) {
    assert.equal(FORBIDDEN_DOTS.test(key), false);
  }
});

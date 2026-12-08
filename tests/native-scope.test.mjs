import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { Session } from 'node:inspector/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { prepareNativeScope, findCallsiteColumns } from '../lib/native-scope.mjs';
import { nativeBundleHash, nativeSource, startNativeIntegration } from '../lib/native-host.mjs';

const bindingsSource = readFileSync(new URL('../lib/native-bindings.js', import.meta.url), 'utf8');
const clientSource = readFileSync(new URL('../lib/native-client.js', import.meta.url), 'utf8');
const uiSource = readFileSync(new URL('../lib/native-ui.js', import.meta.url), 'utf8');

function createScopeFixtures() {
  const Sy = () => null;
  Sy.displayName = 'CompactTooltipBaseUi';
  const Proto = {
    CascadeConfigSchema: { typeName: 'CascadeConfig' },
    CascadePlannerConfigSchema: { typeName: 'CascadePlannerConfig' }
  };
  const AnnProto = {
    ConversationAnnotationsSchema: { typeName: 'ConversationAnnotations' }
  };
  const kcClone = (schema, value) => ({ clonedFrom: schema, ...value });
  const resolveFn = new Function('kcClone', 'Proto', `return function hid(a){var b=a.config,c=a.modelConfigOverride,checkpointConfig=void 0;if(!c)return b;b=kcClone(Proto.CascadeConfigSchema,b);b.lookupCustomModelInfo=a.lookupCustomModelInfo;b.customModelInfoOverride=c;b.checkpointConfig=checkpointConfig;return b;}`)(kcClone, Proto);
  const segmentFn = function xsd(a) {
    return {
      source: 'orig-segment',
      args: a,
      getStepRendererConfig: 1,
      hasBeenCollapsed: 1,
      leadingSteps: []
    };
  };
  const menuFn = new Function(`return function VId(a,{onRenameClick:b}){return [{id:'orig-menu',a,b,onRestoreClick:1,onCreateGroup:1}];}`)();
  const sidebarItemsFn = function m5c(a) {
    return [
      { type: 'row', isIndented: true, groupId: 'g1', onlyShowFirstFewConvos: a?.onlyShowFirstFewConvos },
      { type: 'show-more', id: 'show-more-g1', label: 'See all (3)', groupId: 'g1' }
    ];
  };

  return {
    Sy,
    Proto,
    AnnProto,
    kcClone,
    resolveFn,
    segmentFn,
    menuFn,
    sidebarItemsFn,
    allSymbols: {
      HC: () => ({ defaultOpen: 1, matchTriggerWidth: 1, disableMobileSheet: 1 }),
      IC: () => ({ startDragTracking: 1, tag: 'popover-trigger-element', asChild: 1 }),
      JC: () => ({ scrollContainerClassName: 1, arrowNavigable: 1, matchTriggerWidth: 1 }),
      KC: () => ({ asChild: 1, isMobile: 1, setIsOpen: 1 }),
      GC: () => ({ tooltipPlace: 1, secondaryAction: 1, tag: 'main-row-trigger' }),
      Uy: () => ({ paddingClassName: 1, computedAriaLabel: 1, asChild: 1 }),
      XP: () => ({ onCheckedChange: 1, desc: "aria-describedby", role:"switch" }),
      UP: ({label: a}) => ({ rightElement: a, extraContent: 1, descriptionId: 1 }),
      TP: () => 'agy-card bg-transparent rounded-xl border border-border overflow-hidden divide-y divide-border',
      VP: () => ({ headerRight: 1, defaultCollapsed: 1, forceExpanded: 1 }),
      dq: ({name: a}) => ({ cls: 'google-symbols', kind: 'Icon', a }),
      k0: ({trigger: a}) => ({ triggerVisible: a, onCollapseComplete: 1, defaultExpanded: 1 }),
      Sy,
      kT: () => ({ ownsHighlight: 1, onHighlightExit: 1, onSearchQueryChange: 1 }),
      lT: () => ({ asChild: 1, openOnHover: 1, closeDelay: 1, attr: "data-no-drag" }),
      mT: () => ({ collisionBoundary: 1, pad: 1, alignOffset: 1, keepMounted: 1 }),
      nT: () => ({ highlighted: 1, selected: 1, action: 1, description: 1, managedHighlight: 1 }),
      um: () => ({ showNotification: 1, plainTextFallback: 1, autoDismissMs: 1, primaryActionLabel: 1 }),
      HU: s => s.sourceTrajectoryStepInfo?.stepIndex,
      kcClone,
      hid: resolveFn,
      xsd: segmentFn,
      VId: menuFn,
      m5c: sidebarItemsFn,
      Proto,
      AnnProto,
      Wz: ({children: a}) => ({ a, closeButtonPosition: 1, scrollToBottomOnOpen: 1 }),
      Wb: x => { const o = Object.create(null); o.$typeName=x.members+"oneof"; return o; },
      IJ: s => { const x = {}; x._dirtyElements=1; x._dirtyLeaves=1; x._parsed=!0; return JSON.parse(s); },
      LN: s => JSON.stringify({ version:1, singleParagraph: s, type:"root" }),
      c4: function c4({ markdown, disableBrowserPreview: d = false, latexFeature = true }) {
        return { plannerResponse: markdown, d, latexFeature };
      }
    }
  };
}

function createInspectorClient(session) {
  const listeners = new Set();
  const forward = message => {
    const event = message?.method ? message : { method: '', params: message };
    for (const listener of [...listeners]) listener(event);
  };
  session.on('Debugger.scriptParsed', forward);
  session.on('Debugger.paused', forward);
  return {
    onEvent(fn) { listeners.add(fn); },
    offEvent(fn) { listeners.delete(fn); },
    send(method, params = {}) { return session.post(method, params); },
    dispose() {
      session.off('Debugger.scriptParsed', forward);
      session.off('Debugger.paused', forward);
      listeners.clear();
    }
  };
}

test('findCallsiteColumns locates call expressions while skipping function declarations', () => {
  const line = 'function VId(a,b){return a} const WId=a=>VId(a,b); const x=obj.VId(1)+$VId(2)+VId(3);';
  assert.deepEqual(findCallsiteColumns(line, 'VId'), [line.indexOf('=>VId(a,b)') + 2, line.indexOf('VId(3)')]);
  assert.deepEqual(findCallsiteColumns(line, '$VId'), [line.indexOf('$VId(2)')]);
  assert.deepEqual(findCallsiteColumns('', 'VId'), []);
});

test('native-bindings resolves full symbols from __agyClosureScope, beats global collisions, and unwraps __agyOrigFn', () => {
  const { allSymbols, resolveFn } = createScopeFixtures();
  const closureScope = Object.create(null);
  for (const [k, v] of Object.entries(allSymbols)) closureScope[k] = v;
  // Simulate a global name collision (browser globals like `find` / `GPU` / `Proto`) and a wrapped dispatcher.
  const collidingProto = { unrelatedGlobal: true };
  const wrappedResolve = function dispatcher(...args) { return resolveFn.apply(this, args); };
  Object.defineProperty(wrappedResolve, '__agyOrigFn', { value: resolveFn, configurable: true });
  closureScope.hid = wrappedResolve;

  const ctx = vm.createContext({
    React: {},
    createFileRoute: () => opts => opts,
    find: () => 'browser-find',
    Proto: collidingProto,
    __agyClosureScope: closureScope,
    __agyNativeHookStore: { hid: { orig: resolveFn, current: wrappedResolve, installed: true } }
  });
  let evalAccessed = false;
  Object.defineProperty(ctx, 'ShouldNotEval', {
    enumerable: false,
    configurable: true,
    get() { evalAccessed = true; return 1; }
  });
  vm.runInContext(bindingsSource, ctx);
  const resolved = ctx.__agyResolveNativeBindings(['ShouldNotEval']);

  assert.equal(evalAccessed, false);
  assert.equal(resolved.names.resolve, 'hid');
  assert.equal(resolved.bindings.resolve, resolveFn);
  assert.equal(resolved.names.segment, 'xsd');
  assert.equal(resolved.names.menu, 'VId');
  assert.equal(resolved.names.sidebarItems, 'm5c');
  assert.equal(resolved.names.tc, 'kcClone');
  assert.equal(resolved.names.I, 'Proto');
  assert.equal(resolved.names.YF, 'AnnProto');
  assert.equal(resolved.names.markdown, 'c4');
  assert.equal(resolved.bindings.I, allSymbols.Proto);
  assert.equal(resolved.bindings.tc, allSymbols.kcClone);
});

test('prepareNativeScope bridges strict IIFE closure scope, patches JIT-warmed hooks via V8 CDP, and stays idempotent', async t => {
  const session = new Session();
  session.connect();
  const client = createInspectorClient(session);
  const uniqueUrl = `https://127.0.0.1/test-239-${Date.now()}/main.js`;

  const prevCfr = globalThis.createFileRoute;
  const prevTestHarness = globalThis.__agyTest239;
  const prevScope = globalThis.__agyClosureScope;
  const prevStore = globalThis.__agyNativeHookStore;
  const prevResolver = globalThis.__agyResolveNativeBindings;
  t.after(() => {
    client.dispose();
    session.disconnect();
    if (prevCfr === undefined) delete globalThis.createFileRoute; else globalThis.createFileRoute = prevCfr;
    if (prevTestHarness === undefined) delete globalThis.__agyTest239; else globalThis.__agyTest239 = prevTestHarness;
    if (prevScope === undefined) delete globalThis.__agyClosureScope; else globalThis.__agyClosureScope = prevScope;
    if (prevStore === undefined) delete globalThis.__agyNativeHookStore; else globalThis.__agyNativeHookStore = prevStore;
    if (prevResolver === undefined) delete globalThis.__agyResolveNativeBindings; else globalThis.__agyResolveNativeBindings = prevResolver;
  });

  delete globalThis.__agyClosureScope;
  delete globalThis.__agyNativeHookStore;

  const bundleSource = `(function(){
    'use strict';
    function Sy(){return null;}
    Sy.displayName='CompactTooltipBaseUi';
    var M={CascadeConfigSchema:{t:1},CascadePlannerConfigSchema:{t:2}};
    var ag={ConversationAnnotationsSchema:{t:3}};
    function hd(schema,v){return {schema,v};}
    function hid(a,checkpointConfig=void 0){var b=a.config,c=a.modelConfigOverride;if(!c)return b;b=hd(M.CascadeConfigSchema,b);b.lookupCustomModelInfo=a.lookupCustomModelInfo;b.customModelInfoOverride=c;b.checkpointConfig=checkpointConfig;return b;}
    function xsd(a){return {tag:'orig-seg',getStepRendererConfig:1,hasBeenCollapsed:1,leadingSteps:[],a};}
    function VId(a,{onRenameClick:b}){return [{id:'orig-menu',a,b,onRestoreClick:1,onCreateGroup:1}];}
    function m5c(a){return [{type:'row',onlyShowFirstFewConvos:a?.onlyShowFirstFewConvos},{type:'show-more',id:'show-more-1',label:'See all (2)'}];}
    function kS(){return {defaultOpen:1,matchTriggerWidth:1,disableMobileSheet:1};}
    function lS(){return {startDragTracking:1,tag:'popover-trigger-element',asChild:1};}
    function mS(){return {arrowNavigable:1,matchTriggerWidth:1,collisionAvoidance:1};}
    function nS(){return {asChild:1,isMobile:1,setIsOpen:1};}
    function jS(){return {tooltipPlace:1,secondaryAction:1,tag:'main-row-trigger'};}
    function $G(){return {paddingClassName:1,computedAriaLabel:1,asChild:1};}
    function GT(){return {onCheckedChange:1,desc:"aria-describedby",role:"switch"};}
    var DT=({label:a})=>({rightElement:a,extraContent:1,descriptionId:1});
    function CT(){return 'agy-card bg-transparent rounded-xl border border-border overflow-hidden divide-y divide-border';}
    function ET(){return {headerRight:1,defaultCollapsed:1,forceExpanded:1};}
    var ky=({name:a})=>({cls:'google-symbols',kind:'Icon',a});
    var y2=({trigger:a})=>({triggerVisible:a,onCollapseComplete:1,defaultExpanded:1});
    function MK(){return {ownsHighlight:1,onHighlightExit:1,onSearchQueryChange:1};}
    function NK(){return {asChild:1,openOnHover:1,closeDelay:1,attr:"data-no-drag"};}
    function OK(){return {collisionBoundary:1,pad:1,alignOffset:1,keepMounted:1};}
    function PK(){return {highlighted:1,selected:1,action:1,description:1,managedHighlight:1};}
    function gza(){return {showNotification:1,plainTextFallback:1,autoDismissMs:1,primaryActionLabel:1};}
    function IM(s){return s.sourceTrajectoryStepInfo?.stepIndex;}
    function cH({children:a}){return {a,closeButtonPosition:1,scrollToBottomOnOpen:1};}
    function Dc(x){var o=Object.create(null);o.$typeName=x.members+"oneof";return o;}
    function Wu(s){var x={};x._dirtyElements=1;x._dirtyLeaves=1;x._parsed=!0;return JSON.parse(s);}
    function rz(s){return JSON.stringify({version:1,singleParagraph:s,type:"root"});}
    function Lwa(a){return typeof a==='object'?a:{path:a};}
    var callSegmentMemo=()=>(a)=>xsd(a);
    var segCaller=callSegmentMemo();
    globalThis.createFileRoute=Lwa;
    globalThis.__agyTest239={
      keep:()=>[Sy,M,ag,hd,hid,xsd,VId,m5c,kS,lS,mS,nS,jS,$G,GT,DT,CT,ET,ky,y2,MK,NK,OK,PK,gza,IM,cH,Dc,Wu,rz],
      callResolve:(a)=>hid(a),
      callSegment:(a)=>segCaller(a),
      callMenu:(a,b)=>VId(a,b),
      callSidebar:(a)=>m5c(a)
    };
  }).call(this);`;

  vm.runInThisContext(bundleSource, { filename: uniqueUrl });

  // Warm up V8 TurboFan JIT so call sites optimize closure slots into LdaImmutableContextSlot.
  for (let i = 0; i < 120000; i++) {
    globalThis.__agyTest239.callSegment(i);
    globalThis.__agyTest239.callResolve({ config: { x: i } });
  }
  assert.equal(globalThis.__agyTest239.callSegment(1).tag, 'orig-seg');

  const mainUrlSuffix = new URL(uniqueUrl).pathname;
  let injectedUnrelatedPause = false;
  const wrappedClient = {
    onEvent: client.onEvent,
    offEvent: client.offEvent,
    async send(method, params) {
      const res = await client.send(method, params);
      if (method === 'Debugger.setBreakpointOnFunctionCall' && !injectedUnrelatedPause) {
        injectedUnrelatedPause = true;
        // Simulate unrelated breakpoints / debugger statements before our breakpoint hits.
        for (const hitBreakpoints of [['unrelated-bp'], []]) {
          session.emit('Debugger.paused', { method: 'Debugger.paused', params: { hitBreakpoints, callFrames: [] } });
        }
      }
      return res;
    }
  };
  const result = await prepareNativeScope(wrappedClient, { bindingsSource, declaredNames: [], mainUrlSuffix });
  assert.equal(result.bridged, true);
  assert.deepEqual(result.hooksInstalled.sort(), ['VId', 'hid', 'm5c', 'xsd']);

  // __agyClosureScope is slimmed to only the resolved symbols (<= 36) after prepareNativeScope.
  const slimKeys = Object.keys(globalThis.__agyClosureScope || {});
  assert.ok(slimKeys.length > 0 && slimKeys.length <= 36);

  // Binding resolution succeeds with 0 missing and resolves closure symbols cleanly.
  vm.runInThisContext(bindingsSource);
  const resolved = globalThis.__agyResolveNativeBindings([]);
  assert.equal(slimKeys.length, new Set(Object.values(resolved.names)).size);
  assert.equal(resolved.names.resolve, 'hid');
  assert.equal(resolved.names.segment, 'xsd');
  assert.equal(resolved.names.menu, 'VId');
  assert.equal(resolved.names.sidebarItems, 'm5c');
  assert.equal(resolved.names.tc, 'hd');
  assert.equal(resolved.names.I, 'M');
  assert.equal(resolved.names.YF, 'ag');

  // Mutating __agyNativeHookStore[name].current affects even previously JIT-warmed callers.
  const store = globalThis.__agyNativeHookStore;
  const origSeg = store.xsd.orig;
  store.xsd.current = a => ({ ...origSeg(a), tag: 'patched-seg' });
  assert.equal(globalThis.__agyTest239.callSegment(7).tag, 'patched-seg');
  const origRes = store.hid.orig;
  store.hid.current = a => ({ ...origRes(a), patched: true });
  assert.equal(globalThis.__agyTest239.callResolve({ config: { x: 1 } }).patched, true);
  const origMenu = store.VId.orig;
  store.VId.current = (a, b) => [...origMenu(a, b), { id: 'patched-menu' }];
  assert.equal(globalThis.__agyTest239.callMenu('c1', { onRenameClick: 1 }).at(-1).id, 'patched-menu');
  const origSidebar = store.m5c.orig;
  store.m5c.current = a => origSidebar(a).filter(item => item.type !== 'show-more');
  assert.equal(globalThis.__agyTest239.callSidebar({}).length, 1);

  // Restoring .current = orig returns original behavior immediately.
  store.xsd.current = origSeg;
  store.hid.current = origRes;
  store.VId.current = origMenu;
  store.m5c.current = origSidebar;
  assert.equal(globalThis.__agyTest239.callSegment(7).tag, 'orig-seg');
  assert.equal(globalThis.__agyTest239.callResolve({ config: { x: 1 } }).patched, undefined);

  // Second call to prepareNativeScope skips Debugger (already installed, no double-wrap).
  let debuggerEnabledCount = 0;
  const countingClient = {
    onEvent: client.onEvent,
    offEvent: client.offEvent,
    send(method, params) {
      if (method === 'Debugger.enable') debuggerEnabledCount += 1;
      return client.send(method, params);
    }
  };
  const second = await prepareNativeScope(countingClient, { bindingsSource, declaredNames: [], mainUrlSuffix });
  assert.equal(second.bridged, true);
  assert.deepEqual(second.hooksInstalled, []);
  assert.equal(debuggerEnabledCount, 0);
  assert.equal(store.xsd.orig, origSeg);
});

test('prepareNativeScope stays compatible with non-IIFE bundles, malformed CDP replies, and fail-open Debugger errors', async () => {
  // 1. Non-IIFE bundle (no Closure scope) -> bridged: false, never enables Debugger.
  const methodsNonIife = [];
  const resNonIife = await prepareNativeScope({
    onEvent() {},
    async send(method) {
      methodsNonIife.push(method);
      if (method === 'Runtime.evaluate') return { result: { type: 'function', objectId: 'cfr-1' } };
      if (method === 'Runtime.getProperties') {
        return {
          internalProperties: [{ name: '[[Scopes]]', value: { objectId: 'scopes-1' } }],
          result: [{ name: '0', value: { objectId: 'global-1', description: 'Global' } }]
        };
      }
      return {};
    }
  }, { bindingsSource });
  assert.deepEqual(resNonIife, { bridged: false, hooksInstalled: [] });
  assert.equal(methodsNonIife.includes('Debugger.enable'), false);

  // 2. Missing objectId or Runtime.getProperties throwing -> bridged: false without throwing.
  const resMissing = await prepareNativeScope({
    async send(method) {
      if (method === 'Runtime.evaluate') return { result: { type: 'object', subtype: 'null', value: null } };
      return {};
    }
  });
  assert.deepEqual(resMissing, { bridged: false, hooksInstalled: [] });

  const resThrown = await prepareNativeScope({
    async send(method) {
      if (method === 'Runtime.evaluate') return { result: { type: 'function', objectId: 'cfr-2' } };
      if (method === 'Runtime.getProperties') throw new Error('CDP closed');
      return {};
    }
  });
  assert.deepEqual(resThrown, { bridged: false, hooksInstalled: [] });

  // 3. Debugger.enable failure still leaves bridged: true (fail-open UI bindings) and cleans dead hook entries.
  const evalExprsFailOpen = [];
  const resFailOpen = await prepareNativeScope({
    onEvent() {},
    async send(method, params = {}) {
      if (method === 'Runtime.evaluate') {
        evalExprsFailOpen.push(String(params.expression || ''));
        if (params.expression.startsWith('typeof globalThis.createFileRoute')) return { result: { type: 'function', objectId: 'cfr-3' } };
        if (params.expression.includes('Object.defineProperty(globalThis, "__agyClosureScope"')) return { result: { type: 'object', objectId: 'box-3' } };
        if (params.expression.includes('const resolved = globalThis.__agyResolveNativeBindings')) {
          return { result: { value: ['hid', 'xsd'] } };
        }
        return { result: { value: undefined } };
      }
      if (method === 'Runtime.getProperties') {
        if (params.objectId === 'cfr-3') return { internalProperties: [{ name: '[[Scopes]]', value: { objectId: 'scopes-3' } }] };
        if (params.objectId === 'scopes-3') return { result: [{ name: '0', value: { objectId: 'closure-3', description: 'Closure' } }] };
        if (params.objectId === 'closure-3') {
          return {
            result: [
              { name: 'hid', value: { type: 'function', objectId: 'fn-hid' } },
              { name: 'xsd', value: { type: 'function', objectId: 'fn-xsd' } }
            ]
          };
        }
      }
      if (method === 'Runtime.callFunctionOn') {
        if (params.objectId === 'box-3') return { result: { value: undefined } };
        return { result: { type: 'function', objectId: 'disp-' + params.objectId } };
      }
      if (method === 'Debugger.enable') throw new Error('Debugger rejected');
      return {};
    }
  }, { bindingsSource });
  assert.deepEqual(resFailOpen, { bridged: true, hooksInstalled: [] });
  assert.ok(evalExprsFailOpen.some(expr => expr.includes('s[n].installed !== true') && expr.includes('delete s[n]')));
});

test('native-client and native-ui route hooks through __agyNativeHookStore when present and fall back to globalThis', () => {
  const { resolveFn, segmentFn, menuFn, sidebarItemsFn, Proto, AnnProto } = createScopeFixtures();

  const makePageEnv = withStore => {
    const store = Object.create(null);
    const register = (name, fn) => {
      const entry = { orig: fn, current: fn, installed: true };
      store[name] = entry;
      return entry;
    };
    if (withStore) {
      register('hid', resolveFn);
      register('xsd', segmentFn);
      register('VId', menuFn);
      register('m5c', sidebarItemsFn);
    }
    const attrs = new Set();
    const document = {
      readyState: 'complete',
      head: { append() {} },
      body: { append() {}, firstElementChild: null },
      documentElement: {
        style: { setProperty() {}, removeProperty() {} },
        toggleAttribute(name, force) { if (force === undefined ? !attrs.has(name) : force) attrs.add(name); else attrs.delete(name); },
        removeAttribute(name) { attrs.delete(name); },
        hasAttribute(name) { return attrs.has(name); }
      },
      createElement: () => ({ dataset: {}, style: {}, append() {}, setAttribute() {}, addEventListener() {}, remove() {} }),
      addEventListener() {},
      querySelectorAll: () => [],
      querySelector: () => null
    };
    const context = vm.createContext({
      document,
      location: { pathname: '/' },
      AbortController,
      React: { createElement: () => ({}) },
      ReactDOM: { createRoot: () => ({ render() {}, unmount() {} }) },
      HC() {},
      I: Proto,
      YF: AnnProto,
      Wb: (s, d) => ({ s, ...d }),
      dq: () => ({}),
      MutationObserver: class { observe() {} disconnect() {} },
      setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {},
      __agyNativeBindings: {
        names: { resolve: 'hid', segment: 'xsd', menu: 'VId', sidebarItems: 'm5c' },
        menu: menuFn
      },
      __agyAccounts: { resolveCurrentAccount: () => null },
      ...(withStore
        ? { __agyNativeHookStore: store }
        : { hid: resolveFn, xsd: segmentFn, VId: menuFn, m5c: sidebarItemsFn })
    });
    vm.runInContext(clientSource, context);
    vm.runInContext(uiSource, context);
    return { context, store };
  };

  // 1. With __agyNativeHookStore (2.39.0 IIFE mode)
  const scoped = makePageEnv(true);
  assert.equal(scoped.context.hid, undefined);
  assert.equal(scoped.context.VId, undefined);
  assert.notEqual(scoped.store.VId.current, menuFn);
  const itemsWithExt = scoped.store.VId.current('conv-1', { onRenameClick: () => {} });
  assert.ok(itemsWithExt.some(item => item.id === 'agy-native-export-md' && item.testId === 'agy-export-markdown-menu-item'));

  scoped.context.__agyNativeAdapter.setContextLimit(256000);
  assert.equal(scoped.store.hid.current, resolveFn);
  scoped.context.__agyNativeAdapter.setSessionContextLimit("conv-1", 256000);
  assert.notEqual(scoped.store.hid.current, resolveFn);
  scoped.context.__agyNativeAdapter.setStageUpdates(true);
  assert.notEqual(scoped.store.xsd.current, segmentFn);
  scoped.context.__agyNativeAdapter.setSidebarProjectLimit(2);
  assert.notEqual(scoped.store.m5c.current, sidebarItemsFn);

  scoped.context.__agyPowertools.dispose();
  assert.equal(scoped.store.hid.current, resolveFn);
  assert.equal(scoped.store.xsd.current, segmentFn);
  assert.equal(scoped.store.VId.current, menuFn);
  assert.equal(scoped.store.m5c.current, sidebarItemsFn);

  // 2. Without __agyNativeHookStore (2.33-2.38 legacy global mode)
  const legacy = makePageEnv(false);
  assert.notEqual(legacy.context.VId, menuFn);
  legacy.context.__agyNativeAdapter.setContextLimit(256000);
  assert.equal(legacy.context.hid, resolveFn);
  legacy.context.__agyNativeAdapter.setSessionContextLimit("conv-1", 256000);
  assert.notEqual(legacy.context.hid, resolveFn);
  legacy.context.__agyNativeAdapter.setStageUpdates(true);
  assert.notEqual(legacy.context.xsd, segmentFn);
  legacy.context.__agyNativeAdapter.setSidebarProjectLimit(2);
  assert.notEqual(legacy.context.m5c, sidebarItemsFn);

  legacy.context.__agyPowertools.dispose();
  assert.equal(legacy.context.hid, resolveFn);
  assert.equal(legacy.context.xsd, segmentFn);
  assert.equal(legacy.context.VId, menuFn);
  assert.equal(legacy.context.m5c, sidebarItemsFn);
});

test('nativeSource requests native.prepareScope once when scope is missing and startNativeIntegration serves it even when disabled', async t => {
  const origin = 'https://127.0.0.1:54888';
  const source = nativeSource(origin, []);
  const requests = [];
  const errors = [];

  // 1. Missing __agyClosureScope triggers one native.prepareScope request (id: 0)
  const ctx1 = vm.createContext({
    location: { origin },
    document: { head: {}, body: {} },
    ReactDOM: { createRoot() {} },
    createFileRoute() {},
    setTimeout: () => 0,
    console: { ...console, error: msg => errors.push(msg) },
    __agyPowertoolsHost: raw => requests.push(JSON.parse(raw))
  });
  ctx1.window = ctx1; ctx1.top = ctx1; ctx1.globalThis = ctx1;
  vm.runInContext(source, ctx1);
  assert.deepEqual(requests, [{ id: 0, method: 'native.prepareScope' }]);
  assert.match(ctx1.__agyCompatibilityError, /^Antigravity compatibility:/);

  // Re-running after __agyScopeBridgeRequested=true without __agyClosureScope does not spam native.prepareScope
  delete ctx1.__agyNativeBootPending;
  vm.runInContext(source, ctx1);
  assert.equal(requests.length, 1);
  assert.equal(errors.length, 1);

  // 2. When __agyClosureScope WAS present yet resolution failed, never requests native.prepareScope (no loop)
  const requests2 = [];
  const ctx2 = vm.createContext({
    location: { origin },
    document: { head: {}, body: {} },
    ReactDOM: { createRoot() {} },
    createFileRoute() {},
    setTimeout: () => 0,
    console: { ...console, error() {} },
    __agyClosureScope: Object.create(null),
    __agyPowertoolsHost: raw => requests2.push(JSON.parse(raw))
  });
  ctx2.window = ctx2; ctx2.top = ctx2; ctx2.globalThis = ctx2;
  vm.runInContext(source, ctx2);
  assert.equal(requests2.length, 0);
  assert.equal(ctx2.__agyClosureScope, undefined);

  // 3. startNativeIntegration handles native.prepareScope even when enabled=false and re-evaluates nativeSource
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-scope-host-'));
  const portFile = join(dataDir, 'DevToolsActivePort');
  writeFileSync(portFile, '54888');
  const expectedHash = nativeBundleHash();
  const target = { id: 'hub', type: 'page', url: origin, title: 'Antigravity', webSocketDebuggerUrl: 'ws://127.0.0.1:54888/devtools/page/hub' };
  t.mock.method(globalThis, 'fetch', async () => ({ json: async () => [target] }));

  let receive;
  let scopeBridged = false;
  let nativeSourceEvals = 0;
  const replies = new Map();
  const stop = startNativeIntegration({
    dataDir,
    portFile,
    wsl: false,
    settings: { get: () => ({ enabled: false }) },
    parseSessionData: () => ({}),
    onStatus() {},
    discover: async () => ['sample'],
    connect: async () => ({
      socket: { addEventListener() {}, close() {} },
      onEvent(fn) { receive = fn; },
      async send(method, params = {}) {
        if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'frame' } } };
        if (method === 'Runtime.enable') {
          await receive({
            method: 'Runtime.executionContextCreated',
            params: { context: { id: 1, origin, auxData: { isDefault: true, frameId: 'frame' } } }
          });
          return {};
        }
        if (method === 'Page.addScriptToEvaluateOnNewDocument') return { identifier: 'script-1' };
        if (method === 'Runtime.evaluate') {
          const expr = String(params.expression || '');
          if (expr.includes('const isHub=')) {
            return { result: { value: { ua: 'Antigravity/2.39.0', isHub: true, sshKind: '', sshHost: '', title: 'Antigravity' } } };
          }
          if (expr.includes(`globalThis.__agyBundleHash=${JSON.stringify(expectedHash)};`)) {
            nativeSourceEvals += 1;
            return { result: { value: true } };
          }
          if (expr.startsWith('typeof globalThis.createFileRoute')) {
            return scopeBridged
              ? { result: { type: 'function', objectId: 'cfr-live' } }
              : { result: { type: 'object', subtype: 'null', value: null } };
          }
          if (expr.includes('Object.defineProperty(globalThis, "__agyClosureScope"')) return { result: { type: 'object', objectId: 'box-live' } };
          if (expr.includes('const resolved = globalThis.__agyResolveNativeBindings')) return { result: { value: [] } };
          if (expr.startsWith('globalThis.__agyPowertoolsReceive?.(')) {
            vm.runInNewContext(expr, { __agyPowertoolsReceive: (id, value) => replies.set(id, value) });
          }
        }
        if (method === 'Runtime.getProperties') {
          if (params.objectId === 'cfr-live') return { internalProperties: [{ name: '[[Scopes]]', value: { objectId: 'scopes-live' } }] };
          if (params.objectId === 'scopes-live') return { result: [{ name: '0', value: { objectId: 'closure-live', description: 'Closure' } }] };
          if (params.objectId === 'closure-live') return { result: [{ name: 'hid', value: { type: 'function', objectId: 'fn-live' } }] };
        }
        if (method === 'Runtime.callFunctionOn') return { result: { value: undefined } };
        return {};
      }
    })
  });
  t.after(async () => {
    await stop();
    rmSync(dataDir, { recursive: true, force: true });
  });

  await stop.ready;
  assert.equal(nativeSourceEvals, 1);

  scopeBridged = true;
  await receive({
    method: 'Runtime.bindingCalled',
    params: { name: '__agyPowertoolsHost', executionContextId: 1, payload: JSON.stringify({ id: 77, method: 'native.prepareScope' }) }
  });
  assert.deepEqual(JSON.parse(JSON.stringify(replies.get(77))), { ok: true, bridged: true });
  assert.equal(nativeSourceEvals, 2);
});

test('compatibility failure on same bundleHash stops repeated poll scope extraction while allowing new bundleHash retry', async t => {
  const origin = 'https://127.0.0.1:54889';
  const expectedHash = nativeBundleHash();
  const source = nativeSource(origin, []);
  const ctx = vm.createContext({
    location: { origin },
    document: { head: {}, body: {}, readyState: 'complete' },
    ReactDOM: { createRoot() {} },
    createFileRoute() {},
    setTimeout: () => 0,
    console: { ...console, error() {} },
    __agyClosureScope: Object.create(null)
  });
  ctx.window = ctx; ctx.top = ctx; ctx.globalThis = ctx;
  vm.runInContext(source, ctx);
  assert.match(ctx.__agyCompatibilityError, /^Antigravity compatibility:/);
  assert.equal(ctx.__agyCompatibilityBundleHash, expectedHash);

  const dataDir = mkdtempSync(join(tmpdir(), 'agy-compat-guard-'));
  const portFile = join(dataDir, 'DevToolsActivePort');
  writeFileSync(portFile, '54889');
  const target = { id: 'hub', type: 'page', url: origin, title: 'Antigravity', webSocketDebuggerUrl: 'ws://127.0.0.1:54889/devtools/page/hub' };
  t.mock.method(globalThis, 'fetch', async () => ({ json: async () => [target] }));

  let scopeChecks = 0;
  let pollRestores = 0;
  let compatError = ctx.__agyCompatibilityError;
  let compatHash = expectedHash;
  const stop = startNativeIntegration({
    dataDir,
    portFile,
    wsl: false,
    settings: { get: () => ({ enabled: true }) },
    parseSessionData: () => ({}),
    onStatus() {},
    discover: async () => ['sample'],
    connect: async () => ({
      socket: { addEventListener() {}, close() {} },
      onEvent() {},
      async send(method, params = {}) {
        if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'frame' } } };
        if (method === 'Page.addScriptToEvaluateOnNewDocument') return { identifier: 'script-1' };
        if (method === 'Runtime.evaluate') {
          const expr = String(params.expression || '');
          if (expr.includes('const isHub=')) {
            return { result: { value: { ua: 'Antigravity/2.39.0', isHub: true, sshKind: '', sshHost: '', title: 'Antigravity' } } };
          }
          if (expr.includes(`globalThis.__agyBundleHash=${JSON.stringify(expectedHash)};`)) {
            pollRestores += 1;
            return { result: { value: true } };
          }
          if (expr.startsWith('typeof globalThis.createFileRoute')) {
            scopeChecks += 1;
            return { result: { type: 'object', subtype: 'null', value: null } };
          }
          if (expr.includes('__agyPowertoolsPending') && expr.includes('__agyCompatibilityBundleHash')) {
            const evalCtx = vm.createContext({
              location: { origin },
              document: { readyState: 'complete' },
              __agyCompatibilityError: compatError,
              __agyCompatibilityBundleHash: compatHash
            });
            evalCtx.globalThis = evalCtx;
            return { result: { value: vm.runInContext(expr, evalCtx) } };
          }
        }
        return {};
      }
    })
  });
  t.after(async () => {
    await stop();
    rmSync(dataDir, { recursive: true, force: true });
  });

  await stop.ready;
  assert.equal(scopeChecks, 1);
  assert.equal(pollRestores, 1);

  // Subsequent poll with matching __agyCompatibilityBundleHash skips restore and scope extraction.
  await stop.check();
  assert.equal(scopeChecks, 1);
  assert.equal(pollRestores, 1);

  // When a newer bundleHash arrives, the guard clears and poll retries recovery.
  compatHash = '0000000000000000';
  await stop.check();
  assert.equal(scopeChecks, 2);
  assert.equal(pollRestores, 2);
});

test('native.prepareScope uses fallback origin during early attach and serializes concurrent poll restore', async t => {
  const origin = 'https://127.0.0.1:54890';
  const expectedHash = nativeBundleHash();
  const dataDir = mkdtempSync(join(tmpdir(), 'agy-scope-serialize-'));
  const portFile = join(dataDir, 'DevToolsActivePort');
  writeFileSync(portFile, '54890');
  const target = { id: 'hub', type: 'page', url: origin, title: 'Antigravity', webSocketDebuggerUrl: 'ws://127.0.0.1:54890/devtools/page/hub' };
  t.mock.method(globalThis, 'fetch', async () => ({ json: async () => [target] }));

  let receive;
  let releaseDiscover;
  const discoverGate = new Promise(resolve => { releaseDiscover = resolve; });
  let discoverStartedResolve;
  const discoverStarted = new Promise(resolve => { discoverStartedResolve = resolve; });
  let releaseScopeProps;
  let scopePropsGate = new Promise(resolve => { releaseScopeProps = resolve; });
  const evaluatedOrigins = [];
  const replies = new Map();

  const stop = startNativeIntegration({
    dataDir,
    portFile,
    wsl: false,
    settings: { get: () => ({ enabled: true }) },
    parseSessionData: () => ({}),
    onStatus() {},
    discover: async () => {
      discoverStartedResolve();
      await discoverGate;
      return ['sample'];
    },
    connect: async () => ({
      socket: { addEventListener() {}, close() {} },
      onEvent(fn) { receive = fn; },
      async send(method, params = {}) {
        if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'frame' } } };
        if (method === 'Runtime.enable') {
          await receive({
            method: 'Runtime.executionContextCreated',
            params: { context: { id: 1, origin, auxData: { isDefault: true, frameId: 'frame' } } }
          });
          return {};
        }
        if (method === 'Page.addScriptToEvaluateOnNewDocument') return { identifier: 'script-1' };
        if (method === 'Runtime.evaluate') {
          const expr = String(params.expression || '');
          if (expr.includes('const isHub=')) {
            return { result: { value: { ua: 'Antigravity/2.39.0', isHub: true, sshKind: '', sshHost: '', title: 'Antigravity' } } };
          }
          if (expr.includes(`globalThis.__agyBundleHash=${JSON.stringify(expectedHash)};`)) {
            const m = expr.match(/location\.origin===([^\s&]+)/);
            evaluatedOrigins.push(m ? JSON.parse(m[1]) : null);
            return { result: { value: true } };
          }
          if (expr.startsWith('typeof globalThis.createFileRoute')) {
            return { result: { type: 'function', objectId: 'cfr-s' } };
          }
          if (expr.includes('Object.defineProperty(globalThis, "__agyClosureScope"')) {
            return { result: { type: 'object', objectId: 'box-s' } };
          }
          if (expr.includes('const resolved = globalThis.__agyResolveNativeBindings')) {
            return { result: { value: [] } };
          }
          if (expr.includes('__agyPowertoolsPending')) {
            return { result: { value: { restore: true, cssReady: true, cssRev: 0, cssActive: false } } };
          }
          if (expr.startsWith('globalThis.__agyPowertoolsReceive?.(')) {
            vm.runInNewContext(expr, { __agyPowertoolsReceive: (id, value) => replies.set(id, value) });
          }
        }
        if (method === 'Runtime.getProperties') {
          if (params.objectId === 'cfr-s') {
            await scopePropsGate;
            return { internalProperties: [{ name: '[[Scopes]]', value: { objectId: 'scopes-s' } }] };
          }
          if (params.objectId === 'scopes-s') return { result: [{ name: '0', value: { objectId: 'closure-s', description: 'Closure' } }] };
          if (params.objectId === 'closure-s') return { result: [{ name: 'hid', value: { type: 'function', objectId: 'fn-s' } }] };
        }
        if (method === 'Runtime.callFunctionOn') return { result: { value: undefined } };
        return {};
      }
    })
  });
  t.after(async () => {
    releaseDiscover?.();
    releaseScopeProps?.();
    await stop();
    rmSync(dataDir, { recursive: true, force: true });
  });

  // 1. native.prepareScope arrives while discover() is still in flight -> uses origin fallback, never undefined.
  await discoverStarted;
  const earlyPrepareP = receive({
    method: 'Runtime.bindingCalled',
    params: { name: '__agyPowertoolsHost', executionContextId: 1, payload: JSON.stringify({ id: 88, method: 'native.prepareScope' }) }
  });
  releaseScopeProps();
  await earlyPrepareP;
  assert.deepEqual(JSON.parse(JSON.stringify(replies.get(88))), { ok: true, bridged: true });
  assert.deepEqual(evaluatedOrigins, [origin]);

  // Finish initial attach.
  releaseDiscover();
  await stop.ready;
  assert.equal(evaluatedOrigins.length, 2);

  // 2. Concurrent native.prepareScope + poll() v.restore serialize into a single nativeSource evaluation.
  scopePropsGate = new Promise(resolve => { releaseScopeProps = resolve; });
  evaluatedOrigins.length = 0;
  const p1 = receive({
    method: 'Runtime.bindingCalled',
    params: { name: '__agyPowertoolsHost', executionContextId: 1, payload: JSON.stringify({ id: 89, method: 'native.prepareScope' }) }
  });
  await Promise.resolve();
  const p2 = stop.check();
  releaseScopeProps();
  await Promise.all([p1, p2]);
  assert.deepEqual(evaluatedOrigins, [origin]);
  assert.deepEqual(JSON.parse(JSON.stringify(replies.get(89))), { ok: true, bridged: true });
});

test('native-client adapter.cloudCodeService resolves core.cloudCodeService and returns null when absent', () => {
  const ccs = { retrieveUserQuotaSummary: async () => ({ response: { groups: [] } }) };
  let activeProviderValue = { core: { authService: {}, cloudCodeService: ccs } };
  const element = {
    '__reactFiber$fixture': {
      tag: 10,
      type: {},
      get memoizedProps() { return { value: activeProviderValue }; },
      return: null
    }
  };
  const ctx = vm.createContext({ document: { querySelector: () => element } });
  vm.runInContext(clientSource, ctx);
  assert.equal(ctx.__agyNativeAdapter.cloudCodeService(), ccs);

  activeProviderValue = { core: { authService: {} } };
  assert.equal(ctx.__agyNativeAdapter.cloudCodeService(), null);
});

test('native-ui refreshAccount adapts 2.39.0 cloudCodeService(boolean), prefers legacy service(), and surfaces unavailable errors', async t => {
  const runUiHarness = async adapterOverrides => {
    let capturedEnv = null;
    let currentSettings = {
      enabled: true,
      multiAccount: false,
      composerQuota: false,
      composerQuotaHalo: false,
      overviewQuota: false,
      language: 'zh-CN'
    };
    const attrs = new Set();
    const document = {
      readyState: 'complete',
      head: { append() {} },
      body: { append() {}, firstElementChild: null },
      documentElement: {
        style: { setProperty() {}, removeProperty() {} },
        toggleAttribute(name, force) { if (force === undefined ? !attrs.has(name) : force) attrs.add(name); else attrs.delete(name); },
        removeAttribute(name) { attrs.delete(name); },
        hasAttribute(name) { return attrs.has(name); }
      },
      createElement: () => ({ dataset: {}, style: {}, append() {}, setAttribute() {}, addEventListener() {}, remove() {} }),
      addEventListener() {},
      querySelectorAll: () => [],
      querySelector: () => null
    };
    const context = vm.createContext({
      document,
      location: { pathname: '/' },
      AbortController,
      React: { createElement: () => ({}) },
      ReactDOM: { createRoot: () => ({ render() {}, unmount() {} }) },
      HC() {},
      MutationObserver: class { observe() {} disconnect() {} },
      setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {},
      __agyInitialSettings: { ...currentSettings },
      __agyPanels: env => { capturedEnv = env; return { Page: () => null, Sidebar: () => null, AccountSwitcher: () => null, dispose() {} }; },
      __agyAccounts: { resolveCurrentAccount: () => null },
      __agyPowertoolsHost: raw => {
        const req = JSON.parse(raw);
        queueMicrotask(() => {
          if (req.method === 'settings.get') {
            context.__agyPowertoolsReceive(req.id, { ...currentSettings });
          } else if (req.method === 'settings.set') {
            currentSettings = { ...currentSettings, ...(req.settings || {}) };
            context.__agyPowertoolsReceive(req.id, { ...currentSettings });
          } else {
            context.__agyPowertoolsReceive(req.id, { ok: true });
          }
        });
      },
      __agyNativeAdapter: {
        version: '2.19.21',
        active: true,
        installPage: () => true,
        capabilities: () => ({ email: 'user@example.com', name: 'User', plan: 'Pro', planId: 'pro' }),
        ...adapterOverrides
      }
    });
    vm.runInContext(uiSource, context);
    await new Promise(r => setTimeout(r, 15));
    assert.ok(capturedEnv);
    return { context, env: capturedEnv };
  };

  // 1. Antigravity 2.39.0: service() lacks retrieveUserQuotaSummary -> falls back to cloudCodeService(boolean)
  const ccsCalls1 = [];
  const quotaPayload = {
    response: {
      groups: [{
        displayName: 'Gemini Models',
        buckets: [{ bucketId: 'gemini-5h', remaining: { case: 'remainingFraction', value: 0.42 }, resetTime: null }]
      }]
    }
  };
  const h1 = await runUiHarness({
    service: () => ({ getUserStatus: async () => ({}) }),
    cloudCodeService: () => ({
      retrieveUserQuotaSummary: async arg => {
        ccsCalls1.push(arg);
        return quotaPayload;
      }
    })
  });
  t.after(() => h1.context.__agyPowertools?.dispose?.());
  await h1.env.change({ composerQuota: true });
  await new Promise(r => setTimeout(r, 15));
  assert.deepEqual(ccsCalls1, [false]);
  await h1.env.refreshAccountQuotas();
  assert.deepEqual(ccsCalls1, [false, true]);
  assert.equal(h1.context.__agyPowertools.account.groups[0].displayName, 'Gemini Models');

  // 2. service() throws (conversation service not mounted) -> falls back to cloudCodeService(true)
  const ccsCalls2 = [];
  const h2 = await runUiHarness({
    service: () => { throw new Error('Antigravity conversation service is unavailable'); },
    cloudCodeService: () => ({
      retrieveUserQuotaSummary: async arg => {
        ccsCalls2.push(arg);
        return quotaPayload;
      }
    })
  });
  t.after(() => h2.context.__agyPowertools?.dispose?.());
  await h2.env.refreshAccountQuotas();
  assert.deepEqual(ccsCalls2, [true]);
  assert.equal(h2.context.__agyPowertools.account.groups.length, 1);

  // 3. Antigravity 2.33-2.38: legacy service().retrieveUserQuotaSummary takes precedence with object args
  const svcCalls = [];
  const ccsCalls3 = [];
  const h3 = await runUiHarness({
    service: () => ({
      retrieveUserQuotaSummary: async arg => {
        svcCalls.push(arg);
        return quotaPayload;
      }
    }),
    cloudCodeService: () => ({
      retrieveUserQuotaSummary: async arg => {
        ccsCalls3.push(arg);
        return quotaPayload;
      }
    })
  });
  t.after(() => h3.context.__agyPowertools?.dispose?.());
  await h3.env.change({ composerQuota: true });
  await new Promise(r => setTimeout(r, 15));
  await h3.env.refreshAccountQuotas();
  assert.deepEqual(JSON.parse(JSON.stringify(svcCalls)), [{}, { forceRefresh: true }]);
  assert.deepEqual(ccsCalls3, []);

  // 4. Both unavailable -> rethrows service() error if present, otherwise throws quota unavailable error
  const h4 = await runUiHarness({
    service: () => { throw new Error('Antigravity conversation service is unavailable'); },
    cloudCodeService: () => null
  });
  t.after(() => h4.context.__agyPowertools?.dispose?.());
  await assert.rejects(() => h4.env.refreshAccountQuotas(), /Antigravity conversation service is unavailable/);

  const h5 = await runUiHarness({
    service: () => ({ getUserStatus: async () => ({}) }),
    cloudCodeService: () => null
  });
  t.after(() => h5.context.__agyPowertools?.dispose?.());
  await assert.rejects(() => h5.env.refreshAccountQuotas(), /Antigravity quota service is unavailable/);
});

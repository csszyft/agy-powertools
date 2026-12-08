import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyAnchorEdits, applyModule } from '../lib/patch-utils.mjs';
import { superseded } from '../support/patch-scopes.mjs';

const marker = '/* __AGY_239_CLOSURE_SCOPE_COMPAT_V1__ */';
const supportDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'support');

function patchNativeBindings(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('__agyClosureScope') || text.includes('__agyScopeExports')) {
    return superseded('Upstream native-bindings already supports Antigravity 2.39 closure scope exports');
  }
  return applyAnchorEdits(text, {
    marker,
    edits: [
      [
        'bindings-239-closure-entries',
        `  globalThis.__agyResolveNativeBindings = function (declaredNames=[]) {
    const entries=Object.entries(Object.getOwnPropertyDescriptors(globalThis)).filter(([,d])=>'value' in d).map(([name,d])=>({name,value:d.value}));
    const seen=new Set(entries.map(e=>e.name));
    for(const name of declaredNames)if(/^[A-Za-z_$][\\w$]*$/.test(name)&&!seen.has(name)){
      try{entries.push({name,value:(0,eval)(name)});seen.add(name);}catch{}
    }`,
        `  ${marker}
  globalThis.__agyResolveNativeBindings = function (declaredNames=[]) {
    const unwrapOrig=v=>(typeof v==='function'&&typeof v.__agyOrigFn==='function')?v.__agyOrigFn:v;
    const ignoredNames=new Set(['__agyResolveNativeBindings','__agyClosureScope','__agyNativeHookStore','__agyNativeBindings']);
    const entries=Object.entries(Object.getOwnPropertyDescriptors(globalThis)).filter(([name,d])=>'value' in d&&!ignoredNames.has(name)).map(([name,d])=>({name,value:unwrapOrig(d.value)}));
    const closureScope=globalThis.__agyClosureScope;
    const closureKeys=closureScope&&typeof closureScope==='object'?Object.keys(closureScope):[];
    if(closureKeys.length){
      for(const name of closureKeys)if(/^[A-Za-z_$][\\w$]*$/.test(name)&&!ignoredNames.has(name)){
        try{entries.push({name,value:unwrapOrig(closureScope[name])});}catch{}
      }
    }else{
      const seen=new Set(entries.map(e=>e.name));
      for(const name of declaredNames)if(/^[A-Za-z_$][\\w$]*$/.test(name)&&!seen.has(name)&&!ignoredNames.has(name)){
        try{entries.push({name,value:unwrapOrig((0,eval)(name))});seen.add(name);}catch{}
      }
    }`
      ],
      [
        'bindings-239-functions-map',
        "    const functions=entries.filter(e=>e.name!=='__agyResolveNativeBindings').map(e=>({...e,callable:callable(e.value),source:body(e.value)})).filter(e=>e.source);",
        "    const functions=entries.map(e=>({...e,callable:callable(e.value),source:body(e.value)})).filter(e=>e.source);"
      ],
      [
        'bindings-239-dedup-schemas',
        `    const schemas=entries.filter(e=>{try{return e.value&&typeof e.value==='object'&&Object.getOwnPropertyDescriptor(e.value,'CascadeConfigSchema')?.value;}catch{return false;}});
    if(schemas.length===1){bindings.I=schemas[0].value;names.I=schemas[0].name;}else missing.push('protobuf schemas');
    const annSchemas=entries.filter(e=>{try{return e.value&&typeof e.value==='object'&&Object.getOwnPropertyDescriptor(e.value,'ConversationAnnotationsSchema')?.value;}catch{return false;}});`,
        `    const schemas=[...new Map(entries.filter(e=>{try{return e.value&&typeof e.value==='object'&&Object.getOwnPropertyDescriptor(e.value,'CascadeConfigSchema')?.value;}catch{return false;}}).map(e=>[e.value,e])).values()];
    if(schemas.length===1){bindings.I=schemas[0].value;names.I=schemas[0].name;}else missing.push('protobuf schemas');
    const annSchemas=[...new Map(entries.filter(e=>{try{return e.value&&typeof e.value==='object'&&Object.getOwnPropertyDescriptor(e.value,'ConversationAnnotationsSchema')?.value;}catch{return false;}}).map(e=>[e.value,e])).values()];`
      ],
      [
        'bindings-239-clone-closure',
        "    const cloneValue=clone&&entries.find(e=>e.name===clone[1])?.value;",
        "    const cloneValue=clone&&(closureKeys.length&&Object.hasOwn(closureScope,clone[1])?unwrapOrig(closureScope[clone[1]]):entries.find(e=>e.name===clone[1])?.value);"
      ]
    ]
  });
}

function patchNativeClient(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if ((text.includes('__agyNativeHookStore') || text.includes('readNativeHook')) && text.includes('cloudCodeService')) {
    return superseded('Upstream native-client already supports closure scope hooks and cloudCodeService');
  }
  if (text.includes('__agyNativeHookStore')) {
    return applyAnchorEdits(text, {
      marker,
      edits: [
        [
          'client-239-cloud-code-service',
          "  const storageService = () => providers(pageSource()).find(p=>p.value?.core?.storageService)?.value?.core?.storageService || null;",
          `  ${marker}\n  const storageService = () => providers(pageSource()).find(p=>p.value?.core?.storageService)?.value?.core?.storageService || null;\n  const cloudCodeService = () => providers(pageSource()).find(p=>p.value?.core?.cloudCodeService)?.value?.core?.cloudCodeService || null;`
        ],
        [
          'client-239-export-and-dispose',
          `  globalThis.__agyNativeAdapter = { version,bundleHash,get active(){return !disposed;},get stageUpdates(){return runtimeEnabled&&stageUpdatesEnabled;},get pendingEdit(){return pendingEdit;},onEditChange,beginEdit,suspendEdit,resumeEdit,isMessageEditBusy,retryComposerRecoveries,editBusyMessage,getSuspendedEdit,clearSuspendedEdits,cancelEdit,ensureRequestHook,fiber, providers, isBrowserPaneAvailable, openUrlInBrowserPane, service, authService, projectService,`,
          `  globalThis.__agyNativeAdapter = { version,bundleHash,get active(){return !disposed;},get stageUpdates(){return runtimeEnabled&&stageUpdatesEnabled;},get pendingEdit(){return pendingEdit;},onEditChange,beginEdit,suspendEdit,resumeEdit,isMessageEditBusy,retryComposerRecoveries,editBusyMessage,getSuspendedEdit,clearSuspendedEdits,cancelEdit,ensureRequestHook,fiber, providers, isBrowserPaneAvailable, openUrlInBrowserPane, service, authService, projectService, cloudCodeService,`
        ]
      ]
    });
  }
  return applyAnchorEdits(text, {
    marker,
    edits: [
      [
        'client-239-hook-helpers',
        "  const hookNames=globalThis.__agyNativeBindings?.names||{resolve:'sjc',segment:'Yyc',menu:'lHc'};",
        `  ${marker}
  const hookNames=globalThis.__agyNativeBindings?.names||{resolve:'sjc',segment:'Yyc',menu:'lHc'};
  const getHook=(name,key)=>{const e=name&&globalThis.__agyNativeHookStore?.[name];if(e)return e.current;if(name&&typeof globalThis[name]==='function')return globalThis[name];return key?globalThis.__agyNativeBindings?.[key]:undefined;};
  const getOrigHook=(name,key)=>{const e=name&&globalThis.__agyNativeHookStore?.[name];if(e&&typeof e.orig==='function')return e.orig;const cur=getHook(name,key);return typeof cur?.__agyOrigFn==='function'?cur.__agyOrigFn:cur;};
  const setHook=(name,fn,key)=>{const e=name&&globalThis.__agyNativeHookStore?.[name];if(e){e.current=fn;return;}if(name&&typeof globalThis[name]==='function'){globalThis[name]=fn;return;}if(key&&globalThis.__agyNativeBindings&&typeof globalThis.__agyNativeBindings==='object')globalThis.__agyNativeBindings[key]=fn;};`
      ],
      [
        'client-239-cloud-code-service',
        "  const storageService = () => providers(pageSource()).find(p=>p.value?.core?.storageService)?.value?.core?.storageService || null;",
        "  const storageService = () => providers(pageSource()).find(p=>p.value?.core?.storageService)?.value?.core?.storageService || null;\n  const cloudCodeService = () => providers(pageSource()).find(p=>p.value?.core?.cloudCodeService)?.value?.core?.cloudCodeService || null;"
      ],
      [
        'client-239-resolve-hook',
        `    if(typeof globalThis[hookNames.resolve]==='function'){
      originalResolve ||= globalThis[hookNames.resolve];
      globalThis[hookNames.resolve]=runtimeEnabled&&hasConfigOverride?function(...args){
        const config=originalResolve.apply(this,args);
        if(args.some(isAutoCommitRequest))return config;
        // Never fall back to location.pathname here so background sessions / Swarm workers stay isolated.
        const cid=extractExplicitCascadeId(args);
        const needsOverride=contextLimit>0||(cid&&sessionContextLimits.has(cid))||stageUpdatesEnabled||efficientIOEnabled;
        return needsOverride?configureRequest(config,cid):config;
      }:originalResolve;
    }`,
        `    if(typeof getHook(hookNames.resolve)==='function'){
      originalResolve ||= getOrigHook(hookNames.resolve);
      setHook(hookNames.resolve,runtimeEnabled&&hasConfigOverride?function(...args){
        const config=originalResolve.apply(this,args);
        if(args.some(isAutoCommitRequest))return config;
        // Never fall back to location.pathname here so background sessions / Swarm workers stay isolated.
        const cid=extractExplicitCascadeId(args);
        const needsOverride=contextLimit>0||(cid&&sessionContextLimits.has(cid))||stageUpdatesEnabled||efficientIOEnabled;
        return needsOverride?configureRequest(config,cid):config;
      }:originalResolve);
    }`
      ],
      [
        'client-239-sidebar-hook-head',
        `    if(name&&typeof globalThis[name]==='function'){
      originalSidebarItems ||= globalThis[name];`,
        `    if(name&&typeof getHook(name)==='function'){
      originalSidebarItems ||= getOrigHook(name);`
      ],
      [
        'client-239-sidebar-hook-set',
        "      globalThis[name]=runtimeEnabled&&sidebarProjectLimit!==0?wrappedSidebarItems:originalSidebarItems;",
        "      setHook(name,runtimeEnabled&&sidebarProjectLimit!==0?wrappedSidebarItems:originalSidebarItems);"
      ],
      [
        'client-239-segment-hook-head',
        `    if(typeof globalThis[hookNames.segment]==='function'){
      originalSegmentRender ||= globalThis[hookNames.segment];`,
        `    if(typeof getHook(hookNames.segment)==='function'){
      originalSegmentRender ||= getOrigHook(hookNames.segment);`
      ],
      [
        'client-239-segment-hook-set',
        "      globalThis[hookNames.segment]=runtimeEnabled&&stageUpdatesEnabled?stageSegmentRender:originalSegmentRender;",
        "      setHook(hookNames.segment,runtimeEnabled&&stageUpdatesEnabled?stageSegmentRender:originalSegmentRender);"
      ],
      [
        'client-239-export-and-dispose',
        `  globalThis.__agyNativeAdapter = { version,bundleHash,get active(){return !disposed;},get stageUpdates(){return runtimeEnabled&&stageUpdatesEnabled;},get pendingEdit(){return pendingEdit;},onEditChange,beginEdit,suspendEdit,resumeEdit,isMessageEditBusy,retryComposerRecoveries,editBusyMessage,getSuspendedEdit,clearSuspendedEdits,cancelEdit,ensureRequestHook,fiber, providers, isBrowserPaneAvailable, openUrlInBrowserPane, service, authService, projectService,`,
        `  globalThis.__agyNativeAdapter = { version,bundleHash,get active(){return !disposed;},get stageUpdates(){return runtimeEnabled&&stageUpdatesEnabled;},get pendingEdit(){return pendingEdit;},onEditChange,beginEdit,suspendEdit,resumeEdit,isMessageEditBusy,retryComposerRecoveries,editBusyMessage,getSuspendedEdit,clearSuspendedEdits,cancelEdit,ensureRequestHook,fiber, providers, isBrowserPaneAvailable, openUrlInBrowserPane, service, authService, projectService, cloudCodeService,`
      ],
      [
        'client-239-dispose-hooks',
        "if(originalResolve)globalThis[hookNames.resolve]=originalResolve;if(originalSegmentRender&&globalThis[hookNames.segment]===stageSegmentRender)globalThis[hookNames.segment]=originalSegmentRender;if(originalSidebarItems&&hookNames.sidebarItems&&globalThis[hookNames.sidebarItems]===wrappedSidebarItems){globalThis[hookNames.sidebarItems]=originalSidebarItems;refreshSidebarList();}",
        "if(originalResolve)setHook(hookNames.resolve,originalResolve);if(originalSegmentRender&&getHook(hookNames.segment)===stageSegmentRender)setHook(hookNames.segment,originalSegmentRender);if(originalSidebarItems&&hookNames.sidebarItems&&getHook(hookNames.sidebarItems)===wrappedSidebarItems){setHook(hookNames.sidebarItems,originalSidebarItems);refreshSidebarList();}"
      ]
    ]
  });
}

function patchNativeHost(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('prepareNativeScope') || text.includes('exportClosedBundleScope')) {
    return superseded('Upstream native-host already integrates closure scope bridge');
  }
  return applyAnchorEdits(text, {
    marker,
    edits: [
      [
        'host-239-import-scope',
        "import { createNativeDeclarationCache } from './native-cache.mjs';",
        `${marker}\nimport { createNativeDeclarationCache } from './native-cache.mjs';\nimport { prepareNativeScope } from './native-scope.mjs';`
      ],
      [
        'host-239-cdp-offevent-timeout',
        `        onEvent: listener => listeners.add(listener),
        send(method, params = {}) {
          if (socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error('调试接口已断开'));
          return new Promise((resolve, reject) => {
            const id = ++sequence;
            const timeoutMs = ['Page.captureScreenshot', 'Runtime.evaluate'].includes(method) ? 15000 : 5000;`,
        `        onEvent: listener => listeners.add(listener),
        offEvent: listener => listeners.delete(listener),
        send(method, params = {}) {
          if (socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error('调试接口已断开'));
          return new Promise((resolve, reject) => {
            const id = ++sequence;
            const timeoutMs = ['Page.captureScreenshot', 'Runtime.evaluate', 'Debugger.enable', 'Runtime.getProperties'].includes(method) ? 15000 : 5000;`
      ],
      [
        'host-239-boot-scope-bridge',
        "try{globalThis.__agyPowertools?.dispose();const resolved=globalThis.__agyResolveNativeBindings(${JSON.stringify(declaredNames)});globalThis.__agyNativeBindings=resolved.bindings;globalThis.__agyNativeBindingNames=resolved.names;delete globalThis.__agyCompatibilityError;(function({${aliases.join(',')}}){\\n${scripts}\\n})(resolved.bindings);}catch(error){globalThis.__agyCompatibilityError=error.message;console.error(error);}finally{delete globalThis.__agyNativeBootPending;}})();",
        "try{globalThis.__agyPowertools?.dispose();const resolved=globalThis.__agyResolveNativeBindings(${JSON.stringify(declaredNames)});delete globalThis.__agyClosureScope;delete globalThis.__agyScopeBridgeRequested;delete globalThis.__agyCompatibilityError;delete globalThis.__agyCompatibilityBundleHash;globalThis.__agyNativeBindings=resolved.bindings;globalThis.__agyNativeBindingNames=resolved.names;(function({${aliases.join(',')}}){\\n${scripts}\\n})(resolved.bindings);}catch(error){const hadScope=Boolean(globalThis.__agyClosureScope);delete globalThis.__agyClosureScope;globalThis.__agyCompatibilityError=error.message;if(!hadScope&&!globalThis.__agyScopeBridgeRequested&&typeof globalThis.__agyPowertoolsHost==='function'){globalThis.__agyScopeBridgeRequested=true;try{globalThis.__agyPowertoolsHost(JSON.stringify({id:0,method:'native.prepareScope'}));}catch{}}else{globalThis.__agyCompatibilityBundleHash=${JSON.stringify(bundleHash)};console.error(error);}}finally{delete globalThis.__agyNativeBootPending;}})();"
      ],
      [
        'host-239-ensure-and-restore-helpers',
        "  const attach = async target => {",
        `  const ensureNativeScope = client => {
    if (!client.scopePromise) {
      client.scopePromise = prepareNativeScope(client, {
        bindingsSource: bootBundle.bindings,
        declaredNames: client.declaredNames || []
      }).catch(() => ({ bridged: false, hooksInstalled: [] })).finally(() => {
        client.scopePromise = null;
      });
    }
    return client.scopePromise;
  };
  const restoreNativeUi = (client, { onlyIfBridged = false, originFallback = '' } = {}) => {
    if (!client.restorePromise) {
      client.restorePromise = (async () => {
        const scoped = await ensureNativeScope(client);
        if (onlyIfBridged && !scoped.bridged) return { bridged: false, evaluated: false };
        const targetOrigin = client.origin || originFallback;
        if (!targetOrigin) return { bridged: Boolean(scoped.bridged), evaluated: false };
        const cur = settings.get();
        const fxRates = readFxRates();
        const active = customCssActive(cur);
        const resolvedTheme = resolveCustomCssTheme(dataDir, cur.customCssTheme);
        const restoredCss = active ? loadThemeCss(dataDir, resolvedTheme.id, { materialize: true }).css : '';
        const restored = await client.send('Runtime.evaluate', {
          expression: nativeSource(targetOrigin, client.declaredNames || [], {
            dataDir,
            settingsObj: cur,
            fxRate: fxRates.CNY,
            fxRates,
            customCss: restoredCss,
            customCssRevision,
            bundle: bootBundle
          })
        });
        if (restored?.exceptionDetails) throw new Error(restored.exceptionDetails.text);
        return { bridged: Boolean(scoped.bridged), evaluated: true };
      })().finally(() => {
        client.restorePromise = null;
      });
    }
    return client.restorePromise;
  };
  const attach = async target => {`
      ],
      [
        'host-239-allow-prepare-scope-disabled',
        "'update.localizeNotes','office.ensureLoaded'].includes(request.method))throw new Error('Powertools 已关闭');",
        "'update.localizeNotes','office.ensureLoaded','native.prepareScope'].includes(request.method))throw new Error('Powertools 已关闭');"
      ],
      [
        'host-239-rpc-prepare-scope',
        `        else if (OFFICE_PREVIEW_RPC_METHODS.includes(request.method)) {
          if (await isClientRemoteOrUnknown(client, client.targetInfo || target, resolveHost, event.params.executionContextId) || request.isRemoteSsh === true || request.remoteUnknown === true) {
            throw new Error('SSH 远端文件暂不支持内置 Office 预览');
          }
          reply = await handleOfficePreviewRpc(request);
        }
        else throw new Error('不支持的操作');
      } catch (error) { reply = { error: error.message, ...(error?.code ? { errorCode: String(error.code) } : {}) }; }
      try {
        await sendHostReply(client, event.params.executionContextId, request.id, reply);
      } catch { /* Navigation invalidates the old context. */ }
    };`,
        `        else if (OFFICE_PREVIEW_RPC_METHODS.includes(request.method)) {
          if (await isClientRemoteOrUnknown(client, client.targetInfo || target, resolveHost, event.params.executionContextId) || request.isRemoteSsh === true || request.remoteUnknown === true) {
            throw new Error('SSH 远端文件暂不支持内置 Office 预览');
          }
          reply = await handleOfficePreviewRpc(request);
        }
        else if (request.method === 'native.prepareScope') {
          const res = await restoreNativeUi(client, { onlyIfBridged: true, originFallback: origin });
          reply = { ok: true, bridged: res.bridged };
        }
        else throw new Error('不支持的操作');
      } catch (error) { reply = { error: error.message, ...(error?.code ? { errorCode: String(error.code) } : {}) }; }
      try {
        await sendHostReply(client, event.params.executionContextId, request.id, reply);
      } catch { /* Navigation invalidates the old context. */ }
    };
    client.origin = origin;
    client.endpoint=target.webSocketDebuggerUrl;`
      ],
      [
        'host-239-attach-ensure-scope',
        `    const source = nativeSource(origin,client.declaredNames,{dataDir,settingsObj:curAttach,fxRate:attachFxRates.CNY,fxRates:attachFxRates,customCss:attachCss,customCssRevision,bundle:bootBundle});
    client.origin = origin;
    client.endpoint=target.webSocketDebuggerUrl;
    await client.send('Page.enable');
    const installed = await client.send('Page.addScriptToEvaluateOnNewDocument', { source });
    client.scriptId = installed.identifier;
    if (forceReload) {
      await client.send('Runtime.evaluate', { expression: 'try { globalThis.__agyPowertools?.dispose(); } catch {}' }).catch(() => {});
    }
    const result = await client.send('Runtime.evaluate', { expression: source });`,
        `    const source = nativeSource(origin,client.declaredNames,{dataDir,settingsObj:curAttach,fxRate:attachFxRates.CNY,fxRates:attachFxRates,customCss:attachCss,customCssRevision,bundle:bootBundle});
    await client.send('Page.enable');
    if (forceReload) {
      await client.send('Runtime.evaluate', { expression: 'try { globalThis.__agyPowertools?.dispose(); } catch {}' }).catch(() => {});
    }
    await ensureNativeScope(client);
    const installed = await client.send('Page.addScriptToEvaluateOnNewDocument', { source });
    client.scriptId = installed.identifier;
    const result = await client.send('Runtime.evaluate', { expression: source });`
      ],
      [
        'host-239-poll-restore-scope',
        `            const result = await client.send('Runtime.evaluate', {
              expression: \`location.origin===\${JSON.stringify(client.origin)} ? ({restore:(!globalThis.__agyPowertools||globalThis.__agyPowertools.version!==\${JSON.stringify(pluginVersion)}||globalThis.__agyPowertools.bundleHash!==\${JSON.stringify(expectedBundleHash)}||globalThis.__agyPowertools.status?.healthy===false) && !globalThis.__agyNativeBootPending && !globalThis.__agyPowertoolsPending && document.readyState!=='loading',cssReady:typeof globalThis.__agyApplyCustomCss==='function',cssRev:globalThis.__agyCustomCssAppliedRev,cssActive:globalThis.__agyCustomCssAppliedActive,cssTheme:globalThis.__agyCustomCssAppliedTheme}) : null\`,
              returnByValue: true
            });
            const v = result.result?.value;
            const cur = settings.get();
            const active = customCssActive(cur);
            const resolvedTheme = resolveCustomCssTheme(dataDir, cur.customCssTheme);
            if (v?.restore) {
              const restoredCss = active ? loadThemeCss(dataDir, resolvedTheme.id, { materialize: true }).css : '';
              const restoreFxRates = readFxRates();
              const restored = await client.send('Runtime.evaluate', { expression: nativeSource(client.origin,client.declaredNames,{dataDir,settingsObj:cur,fxRate:restoreFxRates.CNY,fxRates:restoreFxRates,customCss:restoredCss,customCssRevision,bundle:bootBundle}) });
              if (restored.exceptionDetails) throw new Error(restored.exceptionDetails.text);
              status('已恢复原生输入框控件');`,
        `            const result = await client.send('Runtime.evaluate', {
              expression: \`location.origin===\${JSON.stringify(client.origin)} ? ({restore:(!globalThis.__agyPowertools||globalThis.__agyPowertools.version!==\${JSON.stringify(pluginVersion)}||globalThis.__agyPowertools.bundleHash!==\${JSON.stringify(expectedBundleHash)}||globalThis.__agyPowertools.status?.healthy===false) && !globalThis.__agyNativeBootPending && !globalThis.__agyPowertoolsPending && document.readyState!=='loading' && !(globalThis.__agyCompatibilityError && globalThis.__agyCompatibilityBundleHash===\${JSON.stringify(expectedBundleHash)}),cssReady:typeof globalThis.__agyApplyCustomCss==='function',cssRev:globalThis.__agyCustomCssAppliedRev,cssActive:globalThis.__agyCustomCssAppliedActive,cssTheme:globalThis.__agyCustomCssAppliedTheme}) : null\`,
              returnByValue: true
            });
            const v = result.result?.value;
            const cur = settings.get();
            const active = customCssActive(cur);
            const resolvedTheme = resolveCustomCssTheme(dataDir, cur.customCssTheme);
            if (v?.restore && !client.restorePromise && !client.scopePromise) {
              await restoreNativeUi(client);
              status('已恢复原生输入框控件');`
      ]
    ]
  });
}

function patchNativeUi(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if ((text.includes('__agyNativeHookStore') || text.includes('readNativeHook')) && (text.includes('cloudCodeService') || text.includes('adapter.retrieveUserQuotaSummary'))) {
    return superseded('Upstream native-ui already supports closure scope hooks and 2.39 quota fallback');
  }
  if (text.includes('__agyNativeHookStore')) {
    return applyAnchorEdits(text, {
      marker,
      edits: [
        [
          'ui-239-quota-guard',
          "      if(disposed || switchingInProgress || (options.multiAccount && accountsState?.switchPending) || typeof adapter.service !== 'function')return Promise.resolve({ ok: false, skipped: true, synced: false, credentialMismatch: false });",
          `      ${marker}\n      if(disposed || switchingInProgress || (options.multiAccount && accountsState?.switchPending) || (typeof adapter.service !== 'function' && typeof adapter.cloudCodeService !== 'function'))return Promise.resolve({ ok: false, skipped: true, synced: false, credentialMismatch: false });`
        ],
        [
          'ui-239-quota-cloudcode-fallback',
          "        .then(() => adapter.service().retrieveUserQuotaSummary(isForce ? { forceRefresh: true } : {}))",
          `        .then(() => {
          let svc = null;
          let svcErr = null;
          if (typeof adapter.service === 'function') {
            try { svc = adapter.service(); } catch (err) { svcErr = err; }
          }
          if (typeof svc?.retrieveUserQuotaSummary === 'function') {
            return svc.retrieveUserQuotaSummary(isForce ? { forceRefresh: true } : {});
          }
          const ccs = typeof adapter.cloudCodeService === 'function' ? adapter.cloudCodeService() : null;
          if (typeof ccs?.retrieveUserQuotaSummary === 'function') {
            return ccs.retrieveUserQuotaSummary(Boolean(isForce));
          }
          throw svcErr || new Error('Antigravity quota service is unavailable');
        })`
        ]
      ]
    });
  }
  return applyAnchorEdits(text, {
    marker,
    edits: [
      [
        'ui-239-quota-guard',
        "      if(disposed || switchingInProgress || (options.multiAccount && accountsState?.switchPending) || typeof adapter.service !== 'function')return Promise.resolve({ ok: false, skipped: true, synced: false, credentialMismatch: false });",
        `      ${marker}\n      if(disposed || switchingInProgress || (options.multiAccount && accountsState?.switchPending) || (typeof adapter.service !== 'function' && typeof adapter.cloudCodeService !== 'function'))return Promise.resolve({ ok: false, skipped: true, synced: false, credentialMismatch: false });`
      ],
      [
        'ui-239-quota-cloudcode-fallback',
        "        .then(() => adapter.service().retrieveUserQuotaSummary(isForce ? { forceRefresh: true } : {}))",
        `        .then(() => {
          let svc = null;
          let svcErr = null;
          if (typeof adapter.service === 'function') {
            try { svc = adapter.service(); } catch (err) { svcErr = err; }
          }
          if (typeof svc?.retrieveUserQuotaSummary === 'function') {
            return svc.retrieveUserQuotaSummary(isForce ? { forceRefresh: true } : {});
          }
          const ccs = typeof adapter.cloudCodeService === 'function' ? adapter.cloudCodeService() : null;
          if (typeof ccs?.retrieveUserQuotaSummary === 'function') {
            return ccs.retrieveUserQuotaSummary(Boolean(isForce));
          }
          throw svcErr || new Error('Antigravity quota service is unavailable');
        })`
      ],
      [
        'ui-239-menu-hook-helpers',
        `    const menuName=globalThis.__agyNativeBindings?.names?.menu||'lHc';
    const originalMenu = globalThis[menuName];`,
        `    const getHook=(name,key)=>{const e=name&&globalThis.__agyNativeHookStore?.[name];if(e)return e.current;if(name&&typeof globalThis[name]==='function')return globalThis[name];return key?globalThis.__agyNativeBindings?.[key]:undefined;};
    const getOrigHook=(name,key)=>{const e=name&&globalThis.__agyNativeHookStore?.[name];if(e&&typeof e.orig==='function')return e.orig;const cur=getHook(name,key);return typeof cur?.__agyOrigFn==='function'?cur.__agyOrigFn:cur;};
    const setHook=(name,fn,key)=>{const e=name&&globalThis.__agyNativeHookStore?.[name];if(e){e.current=fn;return;}if(name&&typeof globalThis[name]==='function'){globalThis[name]=fn;return;}if(key&&globalThis.__agyNativeBindings&&typeof globalThis.__agyNativeBindings==='object')globalThis.__agyNativeBindings[key]=fn;};
    const menuName=globalThis.__agyNativeBindings?.names?.menu||'lHc';
    const originalMenu = getOrigHook(menuName, 'menu');`
      ],
      [
        'ui-239-menu-hook-set',
        "    if (typeof originalMenu === 'function') globalThis[menuName] = extendedMenu;",
        "    if (typeof originalMenu === 'function') setHook(menuName, extendedMenu, 'menu');"
      ],
      [
        'ui-239-conv-menu-builder',
        "      const builder = globalThis[menuName];",
        "      const builder = getHook(menuName, 'menu');"
      ],
      [
        'ui-239-dispose-menu',
        "        if (globalThis[menuName] === extendedMenu) globalThis[menuName] = originalMenu;",
        "        if (getHook(menuName, 'menu') === extendedMenu) setHook(menuName, originalMenu, 'menu');"
      ]
    ]
  });
}

function patchPackageMjs(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes("'lib/native-scope.mjs'") || text.includes("'lib/native-scope-bridge.mjs'")) {
    return superseded('Upstream package.mjs already lists native scope bridge');
  }
  return applyAnchorEdits(text, {
    marker,
    edits: [
      [
        'package-239-required-scope',
        "'lib/native-host.mjs',",
        `${marker}'lib/native-host.mjs','lib/native-scope.mjs',`
      ]
    ]
  });
}

export function apply(dir) {
  const hostPath = join(dir, 'lib', 'native-host.mjs');
  const scopePath = join(dir, 'lib', 'native-scope.mjs');
  const scopeBridgePath = join(dir, 'lib', 'native-scope-bridge.mjs');
  const clientPath = join(dir, 'lib', 'native-client.mjs');
  const clientJsPath = existsSync(clientPath) ? clientPath : join(dir, 'lib', 'native-client.js');
  const uiPath = join(dir, 'lib', 'native-ui.js');
  if ((existsSync(scopeBridgePath) || existsSync(scopePath)) && existsSync(hostPath) && existsSync(clientJsPath) && existsSync(uiPath)) {
    const hostText = readFileSync(hostPath, 'utf8');
    const clientText = readFileSync(clientJsPath, 'utf8');
    const uiText = readFileSync(uiPath, 'utf8');
    if (
      (hostText.includes('exportClosedBundleScope') || hostText.includes('prepareNativeScope')) &&
      !hostText.includes(marker) &&
      clientText.includes('cloudCodeService') &&
      (uiText.includes('cloudCodeService') || uiText.includes('adapter.retrieveUserQuotaSummary'))
    ) {
      return {
        status: 'superseded',
        reason: 'Upstream v2.20.0-beta.22/23 already natively supports Antigravity 2.39.0 closure scope bridge and quota fallback',
        files: [
          { file: 'lib/native-scope.mjs', status: 'superseded', reason: 'Upstream native-scope-bridge.mjs present' },
          { file: 'lib/native-bindings.js', status: 'superseded', reason: 'Upstream beta.22/23 2.39 support present' },
          { file: 'lib/native-client.js', status: 'superseded', reason: 'Upstream beta.22/23 2.39 support present' },
          { file: 'lib/native-host.mjs', status: 'superseded', reason: 'Upstream beta.22/23 2.39 support present' },
          { file: 'lib/native-ui.js', status: 'superseded', reason: 'Upstream beta.22/23 2.39 support present' },
          { file: 'lib/package.mjs', status: 'superseded', reason: 'Upstream beta.22/23 2.39 support present' }
        ],
        changedFiles: [],
        addedFiles: [],
        checkedFiles: []
      };
    }
  }
  const hasUpstreamScopeFile = (existsSync(scopeBridgePath) || existsSync(scopePath)) && existsSync(hostPath) && !readFileSync(hostPath, 'utf8').includes(marker);
  return applyModule(
    dir,
    [
      ['lib/native-bindings.js', patchNativeBindings],
      ['lib/native-client.js', patchNativeClient],
      ['lib/native-host.mjs', patchNativeHost],
      ['lib/native-ui.js', patchNativeUi],
      ['lib/package.mjs', patchPackageMjs]
    ],
    hasUpstreamScopeFile ? [] : [['lib/native-scope.mjs', join(supportDir, 'native-scope.mjs')]]
  );
}

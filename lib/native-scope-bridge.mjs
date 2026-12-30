const VALID_IDENT_RE = /^[A-Za-z_$][\w$]*$/;
const RESERVED_IDENTIFIERS = new Set([
  'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete',
  'do', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if',
  'implements', 'import', 'in', 'instanceof', 'interface', 'let', 'new', 'null', 'package',
  'private', 'protected', 'public', 'return', 'static', 'super', 'switch', 'this', 'throw',
  'true', 'try', 'typeof', 'var', 'void', 'while', 'with', 'yield', 'arguments', 'eval'
]);
const EVAL_BATCH_SIZE = 5000;
const HOOK_PAUSE_TIMEOUT_MS = 15000;

const ANCHOR_EXPRESSION = `(() => {
  if (typeof globalThis.createFileRoute === 'function') return globalThis.createFileRoute;
  if (typeof globalThis.createLazyFileRoute === 'function') return globalThis.createLazyFileRoute;
  const router = globalThis.__TSR_ROUTER__;
  if (typeof router?.options?.routeTree?.options?.component === 'function') return router.options.routeTree.options.component;
  const root = typeof document !== 'undefined' ? document.getElementById('root') : null;
  if (root) {
    const key = Object.keys(root).find(k => k.startsWith('__reactContainer$') || k.startsWith('__reactFiber$'));
    let node = key ? root[key]?.current || root[key] : null;
    for (let i = 0; i < 64 && node; i += 1) {
      if (typeof node.elementType === 'function') return node.elementType;
      node = node.child || node.sibling;
    }
  }
  return null;
})()`;

function evalParams(expression, contextId, extra = {}) {
  return {
    expression,
    ...(Number.isInteger(contextId) ? { contextId } : {}),
    ...extra
  };
}

function sanitizeDeclaredNames(declaredNames) {
  if (!Array.isArray(declaredNames) || !declaredNames.length) return [];
  const unique = [];
  const seen = new Set();
  for (const raw of declaredNames) {
    if (typeof raw !== 'string' || seen.has(raw)) continue;
    if (!VALID_IDENT_RE.test(raw) || RESERVED_IDENTIFIERS.has(raw) || raw.startsWith('__agy')) continue;
    seen.add(raw);
    unique.push(raw);
  }
  return unique;
}

/**
 * Executes `onPaused(topFrame)` inside a single 1-shot V8 breakpoint on `globalThis.createFileRoute`,
 * which is a pure, side-effect-free entry inside Antigravity 2.39.0's outer Closure-Compiler IIFE.
 */
async function withCreateFileRoutePause(client, { contextId, pauseTimeoutMs = HOOK_PAUSE_TIMEOUT_MS, probePath = '/__agy_scope_probe' } = {}, onPaused) {
  const objectGroup = `__agy_scope_pause_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  let debuggerEnabled = false;
  let breakpointId = '';
  let unsubscribe = null;
  let pausedAndHandled = false;
  let pauseTimer = null;

  try {
    const cfrRes = await client.send('Runtime.evaluate', evalParams(
      'typeof globalThis.createFileRoute === "function" ? globalThis.createFileRoute : null',
      contextId,
      { returnByValue: false, silent: true, objectGroup }
    ));
    const cfrId = cfrRes?.result?.objectId;
    if (!cfrId) {
      return { ok: false, reason: 'createFileRoute_missing' };
    }

    const cfrProps = await client.send('Runtime.getProperties', {
      objectId: cfrId,
      ownProperties: false,
      generatePreview: false
    });
    const fnLoc = cfrProps?.internalProperties?.find(p => p.name === '[[FunctionLocation]]')?.value?.value;
    if (!fnLoc || fnLoc.scriptId == null || !Number.isInteger(fnLoc.lineNumber)) {
      return { ok: false, reason: 'function_location_missing' };
    }

    debuggerEnabled = true;
    await client.send('Debugger.enable', { maxScriptsCacheSize: 1 });
    const requestedLocation = {
      scriptId: String(fnLoc.scriptId),
      lineNumber: fnLoc.lineNumber,
      ...(Number.isInteger(fnLoc.columnNumber) ? { columnNumber: fnLoc.columnNumber } : {})
    };
    const bpRes = await client.send('Debugger.setBreakpoint', { location: requestedLocation });
    breakpointId = bpRes?.breakpointId || '';
    if (!breakpointId) {
      return { ok: false, reason: 'breakpoint_failed' };
    }

    const targetLocation = bpRes.actualLocation || requestedLocation;
    let probeStarted = false;
    let handlerResult;
    let handlerError = null;
    const pausedPromise = new Promise(resolve => {
      pauseTimer = setTimeout(() => {
        probeStarted = false;
        resolve('timeout');
      }, Math.max(200, Number(pauseTimeoutMs) || HOOK_PAUSE_TIMEOUT_MS));
      const handler = async event => {
        if (event?.method !== 'Debugger.paused' || !probeStarted || pausedAndHandled) return;
        const params = event.params || {};
        const hitIds = Array.isArray(params.hitBreakpoints) ? params.hitBreakpoints : [];
        const topFrame = Array.isArray(params.callFrames) ? params.callFrames[0] : null;
        const location = topFrame?.location;
        const matchesBp = (hitIds.length === 1 && hitIds[0] === breakpointId) || (!hitIds.length && !params.reason && location
          && String(location.scriptId) === String(targetLocation.scriptId)
          && Number.isInteger(targetLocation.lineNumber)
          && location.lineNumber === targetLocation.lineNumber
          && Number.isInteger(targetLocation.columnNumber)
          && location.columnNumber === targetLocation.columnNumber);
        if (!matchesBp || !topFrame) return;

        pausedAndHandled = true;
        if (pauseTimer) { clearTimeout(pauseTimer); pauseTimer = null; }
        try {
          handlerResult = await onPaused(topFrame);
        } catch (err) {
          handlerError = err;
        } finally {
          if (breakpointId) {
            const bid = breakpointId;
            breakpointId = '';
            await client.send('Debugger.removeBreakpoint', { breakpointId: bid }).catch(() => {});
          }
          await client.send('Debugger.resume').catch(() => {});
          resolve('paused');
        }
      };
      if (typeof client.onEvent === 'function') {
        const off = client.onEvent(handler);
        if (typeof off === 'function') unsubscribe = off;
      }
    });

    probeStarted = true;
    const probePromise = client.send('Runtime.evaluate', evalParams(
      `globalThis.createFileRoute(${JSON.stringify(probePath)})`,
      contextId,
      { returnByValue: false, silent: true }
    )).catch(() => null);

    const outcome = await pausedPromise;
    if (outcome !== 'paused') {
      return { ok: false, reason: 'pause_timeout' };
    }
    await probePromise;
    if (handlerError) {
      return { ok: false, reason: 'handler_failed', error: handlerError };
    }
    return { ok: true, value: handlerResult };
  } finally {
    if (pauseTimer) clearTimeout(pauseTimer);
    if (typeof unsubscribe === 'function') {
      try { unsubscribe(); } catch {}
    }
    if (breakpointId) {
      await client.send('Debugger.removeBreakpoint', { breakpointId }).catch(() => {});
    }
    if (debuggerEnabled) {
      await client.send('Debugger.disable').catch(() => {});
    }
    await client.send('Runtime.releaseObjectGroup', { objectGroup }).catch(() => {});
  }
}

async function exportScopeViaCallFrame(client, names, { contextId, pauseTimeoutMs = HOOK_PAUSE_TIMEOUT_MS, batchSize = EVAL_BATCH_SIZE } = {}) {
  const step = Number.isInteger(batchSize) && batchSize > 0 ? batchSize : EVAL_BATCH_SIZE;
  const paused = await withCreateFileRoutePause(client, { contextId, pauseTimeoutMs, probePath: '/__agy_scope_export_probe' }, async topFrame => {
    let exported = 0;
    for (let i = 0; i < names.length; i += step) {
      const slice = names.slice(i, i + step);
      const initBag = i === 0
        ? 'const __agy_o=globalThis.__agyScopeExports=Object.create(null);'
        : 'const __agy_o=globalThis.__agyScopeExports||(globalThis.__agyScopeExports=Object.create(null));';
      const checks = slice.map(name => `try{__agy_s(${JSON.stringify(name)},${name})}catch{}`).join('');
      const expression = `(()=>{${initBag}const __agy_s=(__agy_k,__agy_v)=>{if(__agy_v&&__agy_v!==globalThis&&__agy_v!==globalThis[__agy_k]&&(typeof __agy_v==='function'||(typeof __agy_v==='object'&&!Array.isArray(__agy_v))))__agy_o[__agy_k]=__agy_v;};${checks}return Object.keys(__agy_o).length;})()`;
      const res = await client.send('Debugger.evaluateOnCallFrame', {
        callFrameId: topFrame.callFrameId,
        expression,
        returnByValue: true,
        silent: true
      });
      if (res?.exceptionDetails) {
        throw new Error(res.exceptionDetails.text || 'evaluateOnCallFrame failed');
      }
      if (typeof res?.result?.value === 'number') {
        exported = res.result.value;
      }
    }
    return exported;
  });

  if (!paused.ok) {
    return { ok: false, exported: 0, reason: paused.reason, error: paused.error };
  }
  return { ok: true, exported: Number(paused.value) || 0, mode: 'callFrame' };
}

async function exportScopeViaScopes(client, { contextId, candidateNames = [] } = {}) {
  const objectGroup = `__agy_scope_export_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const cleanCandidates = sanitizeDeclaredNames(candidateNames);
  try {
    const anchor = await client.send('Runtime.evaluate', evalParams(ANCHOR_EXPRESSION, contextId, {
      returnByValue: false,
      silent: true,
      objectGroup
    }));
    const anchorId = anchor?.result?.objectId;
    if (!anchorId) {
      return { ok: false, exported: 0, reason: 'anchor_missing' };
    }
    const anchorProps = await client.send('Runtime.getProperties', {
      objectId: anchorId,
      ownProperties: false,
      generatePreview: false
    });
    const scopesProp = anchorProps?.internalProperties?.find(p => p.name === '[[Scopes]]');
    const scopesId = scopesProp?.value?.objectId;
    if (!scopesId) {
      return { ok: false, exported: 0, reason: 'scopes_missing' };
    }
    const scopesList = await client.send('Runtime.getProperties', {
      objectId: scopesId,
      ownProperties: true,
      generatePreview: false
    });
    const closureScopes = (scopesList?.result || []).filter(entry =>
      entry?.value?.objectId
      && (entry.value.subtype === 'internal#scope' || entry.value.type === 'object')
      && typeof entry.value.description === 'string'
      && entry.value.description.startsWith('Closure')
    );
    if (!closureScopes.length) {
      return { ok: false, exported: 0, reason: 'closure_scope_missing' };
    }

    const functionDeclaration = cleanCandidates.length
      ? `function(...scopes) {
        const names = ${JSON.stringify(cleanCandidates)};
        const target = Object.create(null);
        for (const scope of scopes) {
          const bindings = scope.object;
          if (!bindings) continue;
          for (const name of names) {
            if (Object.hasOwn(target, name)) continue;
            const desc = Object.getOwnPropertyDescriptor(bindings, name);
            if (!desc) continue;
            const value = desc.value;
            if (typeof value === 'function' || (value && typeof value === 'object' && !Array.isArray(value))) target[name] = value;
          }
        }
        const count = Object.keys(target).length;
        if (count) globalThis.__agyScopeExports = target;
        return count;
      }`
      : `function(...scopes) {
        const target = Object.create(null);
        for (const scope of scopes) {
          const bindings = scope.object;
          if (!bindings) continue;
          for (const name of Object.keys(bindings)) {
            if (name.startsWith('__agy') || !${VALID_IDENT_RE}.test(name) || Object.hasOwn(target, name)) continue;
            const value = Object.getOwnPropertyDescriptor(bindings, name)?.value;
            if (typeof value === 'function' || (value && typeof value === 'object' && !Array.isArray(value))) target[name] = value;
          }
        }
        const count = Object.keys(target).length;
        if (count) globalThis.__agyScopeExports = target;
        return count;
      }`;

    const copied = await client.send('Runtime.callFunctionOn', {
      objectId: anchorId,
      functionDeclaration,
      arguments: closureScopes.map(scope => ({ objectId: scope.value.objectId })),
      returnByValue: true, silent: true
    });
    const exported = copied?.result?.value;
    if (!Number.isInteger(exported) || exported < 1) {
      return { ok: false, exported: 0, reason: cleanCandidates.length ? 'no_exports' : 'scope_copy_failed', mode: 'scopes' };
    }
    return { ok: true, exported, scopes: closureScopes.length, mode: 'scopes', ...(cleanCandidates.length ? { filtered: true } : {}) };
  } finally {
    await client.send('Runtime.releaseObjectGroup', { objectGroup }).catch(() => {});
  }
}

/**
 * Exports closure-scoped symbols from a Closure-Compiler IIFE bundle (Antigravity 2.39.0+)
 * onto `globalThis.__agyScopeExports`.
 *
 * Copies the closure's bindings inside the page through `[[Scopes]]` first. That takes milliseconds and
 * returns only a count, so no large WebSocket frame is involved. When `candidateNames` is supplied, only
 * those cached identifiers are extracted from the closure. When the scopes are unavailable it falls
 * back to a 1-shot `Debugger.evaluateOnCallFrame` pause, which can take over 15 s on slower CPUs (#858).
 */
export async function exportClosedBundleScope(client, { contextId, declaredNames = [], candidateNames = [], batchSize = EVAL_BATCH_SIZE, pauseTimeoutMs = HOOK_PAUSE_TIMEOUT_MS } = {}) {
  if (!client || typeof client.send !== 'function') {
    throw new Error('CDP client unavailable');
  }
  const cleanCandidates = sanitizeDeclaredNames(candidateNames);
  let fastResult = null, fastPathError;
  try {
    fastResult = await exportScopeViaScopes(client, { contextId, candidateNames: cleanCandidates });
    if (fastResult.ok) return fastResult;
    if (cleanCandidates.length && fastResult.reason === 'no_exports') {
      return fastResult;
    }
    fastPathError = new Error(fastResult.reason || 'no_scope_exports');
  } catch (error) {
    fastPathError = error;
  }
  const names = cleanCandidates.length ? cleanCandidates : sanitizeDeclaredNames(declaredNames);
  if (!names.length) {
    if (fastResult) return fastResult;
    throw fastPathError;
  }
  try {
    const fallback = await exportScopeViaCallFrame(client, names, { contextId, pauseTimeoutMs, batchSize });
    if (fallback.ok && fallback.exported > 0) return fallback;
    return { ...fallback, ok: false, reason: fallback.reason || 'no_call_frame_exports', fastPathError: fastPathError?.message || String(fastPathError) };
  } catch (error) {
    throw new AggregateError([fastPathError, error], `Scope export failed: ${fastPathError?.message || fastPathError}; fallback: ${error?.message || error}`);
  }
}

/**
 * Installs delegating trampolines for hookable functions (resolve, segment, menu, sidebarItems)
 * inside a Closure-wrapped IIFE via a single 1-shot breakpoint on `globalThis.createFileRoute`.
 */
export async function installClosedBundleHooks(client, rawNames = [], { contextId, pauseTimeoutMs = HOOK_PAUSE_TIMEOUT_MS, preserveExistingHooks = false } = {}) {
  if (!client || typeof client.send !== 'function') {
    return { ok: false, hooked: [], reused: [], reason: 'client_unavailable' };
  }
  const names = [...new Set((Array.isArray(rawNames) ? rawNames : []).filter(n => typeof n === 'string' && VALID_IDENT_RE.test(n) && !RESERVED_IDENTIFIERS.has(n)))].slice(0, 16);
  if (!names.length) {
    return { ok: true, hooked: [], reused: [] };
  }

  const objectGroup = `__agy_scope_hooks_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  let toInstall = [];
  const hooked = [];
  try {
    const prepExpr = `(() => {
      const names = ${JSON.stringify(names)};
      const preserveExisting = ${preserveExistingHooks === true};
      const exportsObj = globalThis.__agyScopeExports;
      const pendingOrigs = globalThis.__agyScopePendingOriginals;
      const origs = globalThis.__agyScopeOriginals || (globalThis.__agyScopeOriginals = Object.create(null));
      const hooks = globalThis.__agyScopeHooks || (globalThis.__agyScopeHooks = Object.create(null));
      const tramps = globalThis.__agyScopeTrampolines || (globalThis.__agyScopeTrampolines = Object.create(null));
      let committed = globalThis.__agyScopeCommitted;
      if (!committed) {
        committed = globalThis.__agyScopeCommitted = Object.create(null);
        for (const existing of Object.keys(tramps)) {
          if (typeof origs[existing] === 'function') committed[existing] = true;
        }
      }
      const toInstall = [];
      const reused = [];
      for (const name of names) {
        if (Object.hasOwn(committed, name) && Object.hasOwn(tramps, name) && typeof origs[name] === 'function') {
          if (!preserveExisting || typeof hooks[name] !== 'function') hooks[name] = origs[name];
          reused.push(name);
          continue;
        }
        const fn = (pendingOrigs && Object.hasOwn(pendingOrigs, name) && typeof pendingOrigs[name] === 'function')
          ? pendingOrigs[name]
          : ((exportsObj && Object.hasOwn(exportsObj, name) && typeof exportsObj[name] === 'function')
            ? exportsObj[name]
            : (typeof globalThis[name] === 'function' ? globalThis[name] : undefined));
        if (typeof fn !== 'function') continue;
        origs[name] = fn;
        if (!preserveExisting || typeof hooks[name] !== 'function') hooks[name] = fn;
        tramps[name] = function(...args) {
          const active = hooks[name];
          return (typeof active === 'function' ? active : fn).apply(this, args);
        };
        toInstall.push(name);
      }
      return { toInstall, reused };
    })()`;

    const prep = await client.send('Runtime.evaluate', evalParams(prepExpr, contextId, {
      returnByValue: true,
      silent: true
    }));
    toInstall = Array.isArray(prep?.result?.value?.toInstall) ? prep.result.value.toInstall : [];
    const reused = Array.isArray(prep?.result?.value?.reused) ? prep.result.value.reused : [];
    if (!toInstall.length) {
      return { ok: true, hooked: [], reused };
    }

    // Pre-fetch remote objectIds for every trampoline in parallel before pausing V8.
    const prefetched = await Promise.all(toInstall.map(async name => {
      const trRes = await client.send('Runtime.evaluate', evalParams(
        `globalThis.__agyScopeTrampolines[${JSON.stringify(name)}]`,
        contextId,
        { returnByValue: false, silent: true, objectGroup }
      ));
      return trRes?.result?.objectId ? { name, objectId: trRes.result.objectId } : null;
    }));
    const trampEntries = prefetched.filter(Boolean);
    if (!trampEntries.length) {
      return { ok: false, hooked, reused, failed: toInstall, reason: 'trampolines_missing' };
    }

    const paused = await withCreateFileRoutePause(client, { contextId, pauseTimeoutMs, probePath: '/__agy_scope_hook_probe' }, async topFrame => {
      const closureIndices = [];
      const chain = Array.isArray(topFrame.scopeChain) ? topFrame.scopeChain : [];
      for (let idx = 0; idx < chain.length; idx += 1) {
        if (chain[idx]?.type === 'closure') closureIndices.push(idx);
      }
      const boundSet = new Set();
      if (closureIndices.length > 0) {
        const primaryScope = closureIndices[0];
        const primaryResults = await Promise.allSettled(trampEntries.map(entry =>
          client.send('Debugger.setVariableValue', {
            scopeNumber: primaryScope,
            variableName: entry.name,
            newValue: { objectId: entry.objectId },
            callFrameId: topFrame.callFrameId
          })
        ));
        for (let i = 0; i < trampEntries.length; i += 1) {
          if (primaryResults[i].status === 'fulfilled') boundSet.add(trampEntries[i].name);
        }
      }
      for (const entry of trampEntries) {
        if (boundSet.has(entry.name)) {
          hooked.push(entry.name);
          continue;
        }
        let bound = false;
        for (let ci = 1; ci < closureIndices.length; ci += 1) {
          try {
            await client.send('Debugger.setVariableValue', {
              scopeNumber: closureIndices[ci],
              variableName: entry.name,
              newValue: { objectId: entry.objectId },
              callFrameId: topFrame.callFrameId
            });
            bound = true;
            break;
          } catch { /* Try next closure scope if nested. */ }
        }
        if (!bound) {
          try {
            const assignRes = await client.send('Debugger.evaluateOnCallFrame', {
              callFrameId: topFrame.callFrameId,
              expression: `(()=>{${entry.name}=globalThis.__agyScopeTrampolines[${JSON.stringify(entry.name)}];return ${entry.name}===globalThis.__agyScopeTrampolines[${JSON.stringify(entry.name)}];})()`,
              returnByValue: true,
              silent: true
            });
            if (assignRes?.result?.value === true) bound = true;
          } catch { /* Fall through to rollback. */ }
        }
        if (bound) hooked.push(entry.name);
      }
    });

    if (hooked.length) {
      await markCommittedHooks(client, hooked, contextId);
    }
    const notHooked = toInstall.filter(name => !hooked.includes(name));
    if (!paused.ok && !hooked.length) {
      return { ok: false, hooked: [], reused, failed: notHooked, reason: paused.reason };
    }
    return { ok: hooked.length > 0 || reused.length > 0, hooked, reused, failed: notHooked };
  } finally {
    await rollbackFailedHooks(client, toInstall.filter(name => !hooked.includes(name)), contextId, { preserveExistingHooks });
    await client.send('Runtime.releaseObjectGroup', { objectGroup }).catch(() => {});
  }
}

async function markCommittedHooks(client, names, contextId) {
  if (!names?.length) return;
  const expr = `(() => {
    const committed = globalThis.__agyScopeCommitted || (globalThis.__agyScopeCommitted = Object.create(null));
    const pendingOrigs = globalThis.__agyScopePendingOriginals;
    for (const n of ${JSON.stringify(names)}) {
      committed[n] = true;
      if (pendingOrigs) { try { delete pendingOrigs[n]; } catch {} }
    }
  })()`;
  await client.send('Runtime.evaluate', evalParams(expr, contextId, { returnByValue: true, silent: true })).catch(() => {});
}

async function rollbackFailedHooks(client, names, contextId, { preserveExistingHooks = false } = {}) {
  if (!names?.length) return;
  const expr = `(() => {
    const preserveExisting = ${preserveExistingHooks === true};
    for (const n of ${JSON.stringify(names)}) {
      try { delete globalThis.__agyScopeCommitted?.[n]; } catch {}
      try { delete globalThis.__agyScopeTrampolines?.[n]; } catch {}
      if (!preserveExisting) {
        try { delete globalThis.__agyScopeHooks?.[n]; } catch {}
      }
      try { delete globalThis.__agyScopeOriginals?.[n]; } catch {}
    }
  })()`;
  await client.send('Runtime.evaluate', evalParams(expr, contextId, { returnByValue: true, silent: true })).catch(() => {});
}

/**
 * Fast-path single-pause bridge for cached Antigravity 2.39.0+ builds:
 * exports only the previously resolved symbol names AND installs/reuses all closure hook
 * trampolines inside a single 1-shot V8 breakpoint on `globalThis.createFileRoute`.
 */
export async function bridgeAndHookClosedBundleScope(client, { contextId, exportNames = [], hookNames = [], pauseTimeoutMs = HOOK_PAUSE_TIMEOUT_MS } = {}) {
  if (!client || typeof client.send !== 'function') {
    return { ok: false, exported: 0, hooked: [], reused: [], failed: [], reason: 'client_unavailable' };
  }
  const cleanExports = sanitizeDeclaredNames(exportNames);
  const cleanHooks = sanitizeDeclaredNames(hookNames).slice(0, 16);
  const allExports = sanitizeDeclaredNames([...cleanExports, ...cleanHooks]);
  if (!allExports.length) {
    return { ok: false, exported: 0, hooked: [], reused: [], failed: [], reason: 'no_export_names' };
  }

  const objectGroup = `__agy_scope_fast_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  let toInstall = [];
  const hooked = [];
  let reused = [];
  let exported = 0;

  try {
    const paused = await withCreateFileRoutePause(client, { contextId, pauseTimeoutMs, probePath: '/__agy_scope_fast_probe' }, async topFrame => {
      const checks = allExports.map(name => `try{__agy_s(${JSON.stringify(name)},${name})}catch{}`).join('');
      const prepExpr = `(()=>{
        const __agy_o=globalThis.__agyScopeExports=Object.create(null);
        const __agy_s=(__agy_k,__agy_v)=>{if(__agy_v&&__agy_v!==globalThis&&__agy_v!==globalThis[__agy_k]&&(typeof __agy_v==='function'||(typeof __agy_v==='object'&&!Array.isArray(__agy_v))))__agy_o[__agy_k]=__agy_v;};
        ${checks}
        const hookList=${JSON.stringify(cleanHooks)};
        const origs=globalThis.__agyScopeOriginals||(globalThis.__agyScopeOriginals=Object.create(null));
        const hooks=globalThis.__agyScopeHooks||(globalThis.__agyScopeHooks=Object.create(null));
        const tramps=globalThis.__agyScopeTrampolines||(globalThis.__agyScopeTrampolines=Object.create(null));
        let committed=globalThis.__agyScopeCommitted;
        if(!committed){
          committed=globalThis.__agyScopeCommitted=Object.create(null);
          for(const existing of Object.keys(tramps)){
            if(typeof origs[existing]==='function')committed[existing]=true;
          }
        }
        const toInstall=[],reused=[];
        for(const name of hookList){
          if(Object.hasOwn(committed,name)&&Object.hasOwn(tramps,name)&&typeof origs[name]==='function'){
            hooks[name]=origs[name];
            reused.push(name);
            continue;
          }
          const fn=(Object.hasOwn(__agy_o,name)&&typeof __agy_o[name]==='function')
            ?__agy_o[name]
            :(typeof globalThis[name]==='function'?globalThis[name]:undefined);
          if(typeof fn!=='function')continue;
          origs[name]=fn;
          hooks[name]=fn;
          tramps[name]=function(...args){
            const active=hooks[name];
            return (typeof active==='function'?active:fn).apply(this,args);
          };
          toInstall.push(name);
        }
        return {exported:Object.keys(__agy_o).length,toInstall,reused};
      })()`;

      const prepRes = await client.send('Debugger.evaluateOnCallFrame', {
        callFrameId: topFrame.callFrameId,
        expression: prepExpr,
        returnByValue: true,
        silent: true
      });
      if (prepRes?.exceptionDetails) {
        throw new Error(prepRes.exceptionDetails.text || 'evaluateOnCallFrame failed');
      }
      const val = prepRes?.result?.value || {};
      exported = Number(val.exported) || 0;
      toInstall = Array.isArray(val.toInstall) ? val.toInstall : [];
      reused = Array.isArray(val.reused) ? val.reused : [];

      if (toInstall.length) {
        const closureIndices = [];
        const chain = Array.isArray(topFrame.scopeChain) ? topFrame.scopeChain : [];
        for (let idx = 0; idx < chain.length; idx += 1) {
          if (chain[idx]?.type === 'closure') closureIndices.push(idx);
        }
        for (const name of toInstall) {
          let bound = false;
          if (closureIndices.length) {
            try {
              const trObj = await client.send('Debugger.evaluateOnCallFrame', {
                callFrameId: topFrame.callFrameId,
                expression: `globalThis.__agyScopeTrampolines[${JSON.stringify(name)}]`,
                returnByValue: false,
                silent: true,
                objectGroup
              });
              const objId = trObj?.result?.objectId;
              if (objId) {
                for (const scopeNumber of closureIndices) {
                  try {
                    await client.send('Debugger.setVariableValue', {
                      scopeNumber,
                      variableName: name,
                      newValue: { objectId: objId },
                      callFrameId: topFrame.callFrameId
                    });
                    bound = true;
                    break;
                  } catch { /* Try next closure scope if nested. */ }
                }
              }
            } catch { /* Fall back to direct assignment below. */ }
          }
          if (!bound) {
            try {
              const assignRes = await client.send('Debugger.evaluateOnCallFrame', {
                callFrameId: topFrame.callFrameId,
                expression: `(()=>{${name}=globalThis.__agyScopeTrampolines[${JSON.stringify(name)}];return ${name}===globalThis.__agyScopeTrampolines[${JSON.stringify(name)}];})()`,
                returnByValue: true,
                silent: true
              });
              if (assignRes?.result?.value === true) bound = true;
            } catch { /* Fall through to rollback. */ }
          }
          if (bound) hooked.push(name);
        }
      }
      return exported;
    });

    if (hooked.length) {
      await markCommittedHooks(client, hooked, contextId);
    }
    const notHooked = toInstall.filter(name => !hooked.includes(name));
    if (!paused.ok || exported <= 0) {
      return { ok: false, exported, mode: 'callFrameFast', hooked, reused, failed: notHooked, reason: paused.reason || 'no_exports' };
    }
    return { ok: true, exported, mode: 'callFrameFast', hooked, reused, failed: notHooked };
  } finally {
    await rollbackFailedHooks(client, toInstall.filter(name => !hooked.includes(name)), contextId);
    await client.send('Runtime.releaseObjectGroup', { objectGroup }).catch(() => {});
  }
}

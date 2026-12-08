const OBJECT_GROUP = 'agy-native-scope';
const HOOK_KEYS = ['resolve', 'segment', 'menu', 'sidebarItems'];
const TRANSFER_CHUNK_SIZE = 1000;
const MAX_CALLSITES_PER_HOOK = 16;
const IDENTIFIER_RE = /^[A-Za-z_$][\w$]*$/;

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function findCallsiteColumns(lineContent, fnName) {
  if (typeof lineContent !== 'string' || !lineContent || typeof fnName !== 'string' || !fnName) return [];
  const re = new RegExp(`(?<![A-Za-z0-9_$.])${escapeRegExp(fnName)}\\s*\\(`, 'g');
  const columns = [];
  let match;
  while ((match = re.exec(lineContent)) !== null) {
    const before = lineContent.slice(Math.max(0, match.index - 32), match.index);
    if (/\bfunction\s+$/.test(before)) continue;
    columns.push(match.index);
  }
  return columns;
}

async function extractClosureScope(client) {
  const cfrRes = await client.send('Runtime.evaluate', {
    expression: 'typeof globalThis.createFileRoute === "function" ? globalThis.createFileRoute : null',
    returnByValue: false,
    objectGroup: OBJECT_GROUP
  });
  const cfrObjectId = cfrRes?.result?.type === 'function' ? cfrRes.result.objectId : null;
  if (!cfrObjectId) return null;

  const cfrProps = await client.send('Runtime.getProperties', {
    objectId: cfrObjectId,
    ownProperties: false
  });
  const scopesId = cfrProps?.internalProperties?.find(p => p.name === '[[Scopes]]')?.value?.objectId;
  if (!scopesId) return null;

  const scopeList = await client.send('Runtime.getProperties', {
    objectId: scopesId,
    ownProperties: true
  });
  const closureScopes = (scopeList?.result || []).filter(
    s => s.value?.objectId && /^Closure\b/.test(String(s.value.description || ''))
  );
  if (!closureScopes.length) return null;

  let bestProps = [];
  for (const scope of closureScopes) {
    const props = await client.send('Runtime.getProperties', {
      objectId: scope.value.objectId,
      ownProperties: true
    });
    const list = Array.isArray(props?.result) ? props.result : [];
    if (list.length > bestProps.length) bestProps = list;
  }

  const interesting = bestProps.filter(p => {
    const v = p?.value;
    if (!v?.objectId || !IDENTIFIER_RE.test(p.name)) return false;
    return v.type === 'function' || (v.type === 'object' && !v.subtype && v.className === 'Object');
  });
  if (!interesting.length) return null;

  const scopeBoxRes = await client.send('Runtime.evaluate', {
    expression: '(() => { const m = Object.create(null); Object.defineProperty(globalThis, "__agyClosureScope", { value: m, configurable: true, writable: true, enumerable: false }); return m; })()',
    returnByValue: false,
    objectGroup: OBJECT_GROUP
  });
  const scopeBoxId = scopeBoxRes?.result?.objectId;
  if (!scopeBoxId) return null;

  const transferCalls = [];
  for (let i = 0; i < interesting.length; i += TRANSFER_CHUNK_SIZE) {
    const slice = interesting.slice(i, i + TRANSFER_CHUNK_SIZE);
    transferCalls.push(client.send('Runtime.callFunctionOn', {
      objectId: scopeBoxId,
      functionDeclaration: 'function(names){for(var i=0;i<names.length;i++)this[names[i]]=arguments[i+1];}',
      arguments: [{ value: slice.map(p => p.name) }, ...slice.map(p => ({ objectId: p.value.objectId }))],
      returnByValue: true
    }));
  }
  await Promise.all(transferCalls);

  return {
    cfrObjectId,
    propByName: new Map(interesting.map(p => [p.name, p.value.objectId]))
  };
}

async function resolvePendingHooks(client, bindingsSource, declaredNames) {
  if (!bindingsSource) return [];
  try {
    const hookResolution = await client.send('Runtime.evaluate', {
      expression: `(() => {
        ${bindingsSource}
        try {
          const resolved = globalThis.__agyResolveNativeBindings(${JSON.stringify(declaredNames)});
          const kept = Object.values(resolved?.names || {}).filter(n => typeof n === 'string' && n);
          const prev = globalThis.__agyClosureScope;
          if (prev && typeof prev === 'object') {
            if (kept.length) {
              const slim = Object.create(null);
              for (const n of kept) {
                if (Object.hasOwn(prev, n)) slim[n] = prev[n];
              }
              Object.defineProperty(globalThis, '__agyClosureScope', {
                value: slim,
                configurable: true,
                writable: true,
                enumerable: false
              });
            } else {
              delete globalThis.__agyClosureScope;
            }
          }
          const store = globalThis.__agyNativeHookStore;
          const pending = [];
          for (const key of ${JSON.stringify(HOOK_KEYS)}) {
            const name = resolved?.names?.[key];
            if (typeof name === 'string' && name && store?.[name]?.installed !== true && !pending.includes(name)) {
              pending.push(name);
            }
          }
          return pending;
        } catch (err) {
          delete globalThis.__agyClosureScope;
          throw err;
        }
      })()`,
      returnByValue: true
    });
    if (hookResolution?.exceptionDetails || !Array.isArray(hookResolution?.result?.value)) return [];
    return hookResolution.result.value;
  } catch {
    return [];
  }
}

async function deoptimizeHookCallsites(client, mainScriptId, installedNames) {
  if (!mainScriptId || !installedNames.length) return;
  // Disable breakpoints before transient callsite deopt breakpoints so live rendering never pauses.
  await client.send('Debugger.setBreakpointsActive', { active: false }).catch(() => {});
  try {
    const searchResults = await Promise.all(
      installedNames.map(name =>
        client.send('Debugger.searchInContent', {
          scriptId: mainScriptId,
          query: `${name}(`,
          caseSensitive: true,
          isRegex: false
        }).then(res => ({ name, matches: res?.result || [] })).catch(() => ({ name, matches: [] }))
      )
    );
    for (const { name, matches } of searchResults) {
      let count = 0;
      for (const match of matches) {
        const cols = findCallsiteColumns(String(match.lineContent || ''), name);
        for (const columnNumber of cols) {
          if (count >= MAX_CALLSITES_PER_HOOK) break;
          count += 1;
          try {
            const bp = await client.send('Debugger.setBreakpoint', {
              location: { scriptId: mainScriptId, lineNumber: match.lineNumber, columnNumber },
              condition: 'false'
            });
            if (bp?.breakpointId) {
              await client.send('Debugger.removeBreakpoint', { breakpointId: bp.breakpointId }).catch(() => {});
            }
          } catch {}
        }
        if (count >= MAX_CALLSITES_PER_HOOK) break;
      }
    }
  } finally {
    await client.send('Debugger.setBreakpointsActive', { active: true }).catch(() => {});
  }
}

async function installClosureHooks(client, { cfrObjectId, hookNames, propByName, mainUrlSuffix, hookTimeoutMs }) {
  const dispatchers = [];
  for (const name of hookNames) {
    const dRes = await client.send('Runtime.callFunctionOn', {
      objectId: propByName.get(name),
      functionDeclaration: `function(hookName) {
        let store = globalThis.__agyNativeHookStore;
        if (!store || typeof store !== 'object') {
          store = Object.create(null);
          Object.defineProperty(globalThis, '__agyNativeHookStore', {
            value: store,
            configurable: true,
            writable: true,
            enumerable: false
          });
        }
        const existing = store[hookName];
        if (existing && existing.installed && typeof existing.dispatcher === 'function') {
          return existing.dispatcher;
        }
        const orig = (typeof this === 'function' && typeof this.__agyOrigFn === 'function') ? this.__agyOrigFn : this;
        const entry = existing || { orig, current: orig, installed: false, dispatcher: null };
        entry.orig = orig;
        if (typeof entry.current !== 'function') entry.current = orig;
        if (typeof entry.dispatcher !== 'function') {
          const dispatcher = function(...args) {
            const fn = entry.current;
            return (typeof fn === 'function' ? fn : entry.orig).apply(this, args);
          };
          try {
            Object.defineProperty(dispatcher, '__agyOrigFn', {
              value: orig,
              configurable: true,
              writable: true,
              enumerable: false
            });
          } catch {
            dispatcher.__agyOrigFn = orig;
          }
          entry.dispatcher = dispatcher;
        }
        store[hookName] = entry;
        return entry.dispatcher;
      }`,
      arguments: [{ value: name }],
      returnByValue: false,
      objectGroup: OBJECT_GROUP
    });
    if (dRes?.result?.objectId) dispatchers.push([name, dRes.result.objectId]);
  }
  if (!dispatchers.length) return [];

  const installedNames = [];
  let listenerActive = true;
  let mainScriptId = null;
  let mainScriptEndLine = -1;
  let breakpointId = null;
  let pausedHandled = false;
  let pausedSettled = false;
  let pausedByUs = false;
  let debuggerEnabled = false;
  let resolvePaused;
  let rejectPaused;
  const pausedDone = new Promise((resolve, reject) => {
    resolvePaused = resolve;
    rejectPaused = reject;
  });

  const onEvent = event => {
    if (!listenerActive) return;
    if (event.method === 'Debugger.scriptParsed') {
      const url = String(event.params?.url || '');
      if (url.endsWith(mainUrlSuffix) || url.includes(`${mainUrlSuffix}?`)) {
        const endLine = Number(event.params?.endLine ?? 0);
        if (!mainScriptId || endLine >= mainScriptEndLine) {
          mainScriptId = event.params.scriptId;
          mainScriptEndLine = endLine;
        }
      }
      return;
    }
    if (event.method === 'Debugger.paused') {
      const hit = event.params?.hitBreakpoints;
      const isOurBreak = Boolean(breakpointId && Array.isArray(hit) && hit.includes(breakpointId));
      // Never call Debugger.resume on user DevTools breakpoints or unrelated debugger statements.
      if (!isOurBreak) return;
      if (pausedHandled) {
        void client.send('Debugger.resume').catch(() => {});
        return;
      }
      pausedHandled = true;
      pausedByUs = true;
      (async () => {
        try {
          const frame = event.params?.callFrames?.[0];
          if (frame) {
            const closureIdxs = [];
            for (let i = 0; i < (frame.scopeChain?.length || 0); i++) {
              if (frame.scopeChain[i]?.type === 'closure') closureIdxs.push(i);
            }
            const ops = [];
            for (const [name, dispatcherId] of dispatchers) {
              for (const scopeNumber of closureIdxs) {
                ops.push(
                  client.send('Debugger.setVariableValue', {
                    scopeNumber,
                    variableName: name,
                    newValue: { objectId: dispatcherId },
                    callFrameId: frame.callFrameId
                  }).then(() => {
                    if (!installedNames.includes(name)) installedNames.push(name);
                  }).catch(() => {})
                );
              }
            }
            await Promise.all(ops);
          }
        } finally {
          if (breakpointId) {
            const bp = breakpointId;
            breakpointId = null;
            await client.send('Debugger.removeBreakpoint', { breakpointId: bp }).catch(() => {});
          }
          await client.send('Debugger.resume').catch(() => {});
          pausedByUs = false;
          pausedSettled = true;
          resolvePaused();
        }
      })().catch(err => rejectPaused(err));
    }
  };

  client.onEvent(onEvent);
  try {
    await client.send('Debugger.enable');
    debuggerEnabled = true;
    await client.send('Debugger.setPauseOnExceptions', { state: 'none' });
    await client.send('Debugger.setBreakpointsActive', { active: true });
    const bpRes = await client.send('Debugger.setBreakpointOnFunctionCall', { objectId: cfrObjectId });
    breakpointId = bpRes?.breakpointId || null;
    if (!breakpointId) return [];

    const triggerP = client.send('Runtime.evaluate', {
      expression: 'globalThis.createFileRoute("/__agy_hook_init__")',
      returnByValue: false,
      objectGroup: OBJECT_GROUP
    }).catch(() => null);

    let timer;
    let timedOut = false;
    const timeoutP = new Promise((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        reject(new Error('Native hook breakpoint timeout'));
      }, hookTimeoutMs);
    });
    try {
      await Promise.race([pausedDone, timeoutP]);
    } catch (raceErr) {
      if (pausedHandled) {
        let graceTimer;
        await Promise.race([
          pausedDone.catch(() => {}),
          new Promise(r => { graceTimer = setTimeout(r, Math.max(1500, hookTimeoutMs)); })
        ]);
        clearTimeout(graceTimer);
      }
      if (!installedNames.length) throw raceErr;
    } finally {
      clearTimeout(timer);
    }
    if (!timedOut) await triggerP;
    else void triggerP.catch(() => {});

    if (installedNames.length) {
      await client.send('Runtime.evaluate', {
        expression: `(() => {
          const s = globalThis.__agyNativeHookStore;
          if (!s) return;
          for (const n of ${JSON.stringify(installedNames)}) {
            if (s[n]) s[n].installed = true;
          }
        })()`,
        returnByValue: true
      }).catch(() => {});

      await deoptimizeHookCallsites(client, mainScriptId, installedNames);
    }
    return installedNames;
  } finally {
    listenerActive = false;
    client.offEvent?.(onEvent);
    if (breakpointId) {
      const bp = breakpointId;
      breakpointId = null;
      await client.send('Debugger.removeBreakpoint', { breakpointId: bp }).catch(() => {});
    }
    if (debuggerEnabled) {
      if (pausedByUs) {
        await client.send('Debugger.resume').catch(() => {});
        pausedByUs = false;
      }
      await client.send('Debugger.disable').catch(() => {});
    }
    // Never delete store entries if pausedHandled fired and setVariableValue is still in flight (!pausedSettled).
    if (!pausedHandled || pausedSettled) {
      const uninstalled = hookNames.filter(n => !installedNames.includes(n));
      if (uninstalled.length) {
        await client.send('Runtime.evaluate', {
          expression: `(() => {
            const s = globalThis.__agyNativeHookStore;
            if (!s) return;
            for (const n of ${JSON.stringify(uninstalled)}) {
              if (s[n] && s[n].installed !== true) delete s[n];
            }
          })()`,
          returnByValue: true
        }).catch(() => {});
      }
    }
  }
}

export async function prepareNativeScope(
  client,
  { bindingsSource = '', declaredNames = [], mainUrlSuffix = '/main.js', hookTimeoutMs = 3000 } = {}
) {
  if (!client || typeof client.send !== 'function') return { bridged: false, hooksInstalled: [] };
  try {
    const scope = await extractClosureScope(client);
    if (!scope) return { bridged: false, hooksInstalled: [] };

    const hookNames = (await resolvePendingHooks(client, bindingsSource, declaredNames))
      .filter(n => scope.propByName.has(n));
    if (!hookNames.length || typeof client.onEvent !== 'function') {
      return { bridged: true, hooksInstalled: [] };
    }

    try {
      const hooksInstalled = await installClosureHooks(client, {
        cfrObjectId: scope.cfrObjectId,
        hookNames,
        propByName: scope.propByName,
        mainUrlSuffix,
        hookTimeoutMs
      });
      return { bridged: true, hooksInstalled };
    } catch {
      return { bridged: true, hooksInstalled: [] };
    }
  } catch {
    return { bridged: false, hooksInstalled: [] };
  } finally {
    await client.send('Runtime.releaseObjectGroup', { objectGroup: OBJECT_GROUP }).catch(() => {});
  }
}

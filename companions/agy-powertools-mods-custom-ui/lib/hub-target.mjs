// Each companion ships independently. Keep discovery aligned with the native Hub.
const HUB_TITLE_RE = /(?:(?:^| - |\(\d+\) )Antigravity(?:\s*(?:\([^)]+\)|\[[^\]]+\]))?|(?:\s|^)(?:\((?:SSH|WSL):\s*[^)]+\)|\[(?:SSH|WSL):\s*[^\]]+\]))$/;
const HUB_PATH_RE = /^\/(?:c\/[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}|powertools|customizations|automations|onboarding|login|signin|welcome)(?:\/|$)/;

export function isHubPageTarget(target) {
  if (target?.type !== 'page') return false;
  const url = URL.parse(target.url);
  return Boolean(url && !url.username && !url.password &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) &&
    (url.protocol === 'https:' || (url.protocol === 'http:' && Number(url.port) > 0)) &&
    (HUB_TITLE_RE.test(target.title || '') || HUB_PATH_RE.test(url.pathname)));
}

export function hubExpression(origin, source) {
  return `if (window === window.top && location.origin === ${JSON.stringify(origin)} &&
    (/Antigravity\\//.test(navigator.userAgent) || globalThis.electronNative || globalThis.sshRemote || globalThis.createFileRoute)) {
${source}
}`;
}

// Bind only the verified top-level default world. A navigation must qualify anew.
export async function enableHub(conn, origin, binding, onPayload) {
  await conn.send('Page.enable');
  const { frameTree } = await conn.send('Page.getFrameTree');
  const frameId = frameTree?.frame?.id;
  if (!frameId) throw new Error('Missing Hub main frame');
  let active = null;
  let ready;
  async function verify(context) {
    const probe = await conn.send('Runtime.evaluate', {
      expression: hubExpression(origin, 'true'), contextId: context.id, returnByValue: true
    });
    if (active !== context || probe?.result?.value !== true || probe.exceptionDetails) return false;
    if (binding) await conn.send('Runtime.addBinding', { name: binding, executionContextId: context.id });
    return active === context;
  }
  conn.onEvent(({ method, params }) => {
    if (method === 'Runtime.executionContextCreated') {
      const context = params.context;
      if (!context.auxData?.isDefault || context.auxData.frameId !== frameId) return;
      active = context.origin === origin ? context : null;
      ready = active && verify(context).catch(() => false);
    } else if (method === 'Runtime.executionContextsCleared' ||
        (method === 'Runtime.executionContextDestroyed' && active?.id === params.executionContextId)) {
      active = ready = null;
    } else if (binding && method === 'Runtime.bindingCalled' && params.name === binding && active && params.executionContextId === active.id) {
      const sender = active;
      void ready.then(ok => { if (ok && active === sender) onPayload(params.payload); });
    }
  });
  await conn.send('Runtime.enable');
  if (!await ready) throw new Error('Unverified Hub renderer');
}

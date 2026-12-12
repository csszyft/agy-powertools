import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const origin = 'http://127.0.0.1:5000';
for (const mod of ['custom-ui', 'greeting', 'rt-login']) {
  const root = new URL(`../../companions/agy-powertools-mods-${mod}/`, import.meta.url);
  const { enableHub, hubExpression, isHubPageTarget } = await import(new URL('lib/hub-target.mjs', root));
  const { PLUGIN_VERSION } = await import(new URL('lib/config.mjs', root));
  test(`${mod} matches Hub pages only and ships a consistent version`, () => {
    assert.equal(PLUGIN_VERSION, JSON.parse(readFileSync(new URL('plugin.json', root))).version);
    const page = { type: 'page', title: '(2) Antigravity', url: origin };
    for (const scheme of ['http', 'https']) {
      for (const host of ['127.0.0.1', 'localhost', '[::1]']) {
        const url = `${scheme}://${host}:5000`;
        assert.ok(isHubPageTarget({ ...page, url }));
        for (const path of ['/c/fixture', '/customizations', '/automations', '/welcome']) {
          assert.ok(isHubPageTarget({ ...page, title: '', url: url + path }));
        }
        assert.equal(isHubPageTarget({ ...page, title: 'Local preview', url }), false);
      }
    }
    assert.equal(isHubPageTarget({ ...page, type: 'iframe' }), false);
    for (const url of ['http://localhost', 'http://localhost:0', 'http://example.org:5000', 'http://127.0.0.1.example.org:5000',
      'http://user@localhost:5000', 'https://user@127.0.0.1:5000', 'ws://localhost:5000', 'file:///c/x', 'bad URL']) {
      assert.equal(isHubPageTarget({ ...page, url }), false, url);
    }
  });

  test(`${mod} rejects unrelated pages, subframes and stale contexts`, async () => {
    const window = {};
    window.top = window;
    const page = { window, location: { origin }, navigator: { userAgent: 'Browser' } };
    const bindings = [], payloads = [];
    let event;
    const context = (id, frameId = 'main', source = origin) => event({ method: 'Runtime.executionContextCreated',
      params: { context: { id, origin: source, auxData: { isDefault: true, frameId } } } });
    const send = id => event({ method: 'Runtime.bindingCalled', params: { name: 'test', executionContextId: id, payload: id } });
    const conn = {
      onEvent(fn) { event = fn; },
      async send(method, params) {
        if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'main' } } };
        if (method === 'Runtime.enable') context(1);
        if (method === 'Runtime.evaluate') return { result: { value: runInNewContext(params.expression, page) } };
        if (method === 'Runtime.addBinding') bindings.push(params.executionContextId);
      }
    };
    await assert.rejects(enableHub(conn, origin, 'test', p => payloads.push(p)), /Unverified/);
    assert.deepEqual(bindings, []);
    page.navigator.userAgent = 'Antigravity/2.40';
    await enableHub(conn, origin, 'test', p => payloads.push(p));
    context(2, 'child');
    send(2);
    send(1);
    await Promise.resolve();
    event({ method: 'Runtime.executionContextsCleared' });
    send(1);
    context(3, 'main', 'https://example.org');
    send(3);
    context(4);
    send(4);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(bindings, [1, 4]);
    assert.deepEqual(payloads, [1, 4]);
    page.location.origin = 'https://example.org';
    runInNewContext(hubExpression(origin, 'window.injected = true;'), page);
    assert.equal(window.injected, undefined);
  });
}

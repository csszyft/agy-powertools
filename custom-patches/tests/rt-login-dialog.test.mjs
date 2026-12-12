import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { buildRtLoginPayload } from '../../companions/agy-powertools-mods-rt-login/lib/ui-payload.mjs';

const byId = id => `[data-testid="${id}"]`;
const submit = '<button type="submit" data-testid="agy-add-account-submit">Sign in</button>';
const callback = '<button type="button" data-testid="agy-add-account-callback-submit">Submit callback</button>';
const importInput = '<textarea data-testid="agy-account-import-input"></textarea>';

async function fixture(t, initialForm) {
  const dom = new JSDOM(`<div data-testid="agy-add-account-dialog">
    <div data-testid="agy-add-account-modes"></div><form class="pt-add-body">${initialForm}</form>
  </div>`, { url: 'http://localhost:5000', runScripts: 'outside-only' });
  const { window } = dom;
  const { document } = window;
  t.after(() => { window.__ptmodRtLogin?.dispose(); window.close(); });
  // Only mutations and the next animation frame may drive remounts in this test.
  const frames = new Map();
  let frameId = 0;
  window.requestAnimationFrame = fn => { frames.set(++frameId, fn); return frameId; };
  window.cancelAnimationFrame = id => frames.delete(id);
  const flush = async () => {
    await Promise.resolve();
    for (const [id, fn] of [...frames]) { frames.delete(id); fn(); }
  };
  if (document.readyState === 'loading') await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
  window.eval(buildRtLoginPayload({ origin: window.location.origin }));
  await flush();
  const dialog = document.querySelector(byId('agy-add-account-dialog'));
  const swap = html => {
    const form = document.createElement('form');
    form.className = 'pt-add-body';
    form.innerHTML = html;
    dialog.querySelector('form').replaceWith(form);
    return form;
  };
  const checkCount = count => {
    for (const id of ['agy-add-account-mode-tabs', 'agy-add-account-tab-rt', 'agy-add-account-rt-panel']) {
      assert.equal(dialog.querySelectorAll(byId(id)).length, count, id);
    }
  };
  return { dialog, swap, flush, checkCount, window };
}

test('RT tabs remount once when the same dialog switches from OAuth to import and back', async t => {
  const { dialog, swap, flush, checkCount, window } = await fixture(t, callback + submit);
  checkCount(1);
  for (let round = 0; round < 3; round++) {
    dialog.querySelector(byId('agy-add-account-tab-rt')).click();
    const imported = swap(importInput);
    const input = imported.querySelector('textarea');
    input.value = 'synthetic input';
    let imports = 0;
    imported.onsubmit = event => { event.preventDefault(); imports++; };
    await flush();
    checkCount(0);
    // A separate account notification must not mount RT inside the import form.
    dialog.insertAdjacentHTML('beforeend', '<span data-testid="agy-account-privacy-toggle"></span>');
    await flush();
    checkCount(0);
    assert.equal(input.style.display, '');
    assert.equal(input.value, 'synthetic input');
    imported.requestSubmit();
    assert.equal(imports, 1);

    const oauth = swap(callback + submit);
    const link = oauth.querySelector(byId('agy-add-account-callback-submit'));
    let clicks = 0;
    link.onclick = () => clicks++;
    await flush();
    checkCount(1);
    oauth.querySelector(byId('agy-add-account-tab-rt')).click();
    oauth.querySelector(byId('agy-add-account-tab-oauth')).click();
    assert.equal(link.style.display, '');
    link.click();
    assert.equal(clicks, 1);
    await flush();
    checkCount(1);
  }
  window.__ptmodRtLogin.dispose();
  checkCount(0);
});

test('RT skips import even with a submit marker and detects a late OAuth button', async t => {
  const { swap, flush, checkCount } = await fixture(t, importInput + submit);
  checkCount(0);
  const oauth = swap(callback);
  await flush();
  checkCount(0);
  oauth.insertAdjacentHTML('beforeend', submit);
  await flush();
  checkCount(1);
  oauth.querySelector(byId('agy-add-account-submit')).outerHTML = submit;
  await flush();
  checkCount(1);
});

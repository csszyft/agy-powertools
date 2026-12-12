import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { nativeBundleHash, nativeSource, startNativeIntegration } from '../lib/native-host.mjs';
import { filterPrompts, listPromptGroups, normalizePromptInput, suggestPromptNameFromText } from '../lib/prompts-helpers.mjs';
import { createPromptsStore } from '../lib/prompts-store.mjs';
import { DEFAULT_SETTINGS } from '../lib/settings.mjs';

const origin = 'https://127.0.0.1:54999';
const draft = (name, group = '', content = 'Example content') => ({ name, group, content });
const errorCode = (result, code) => {
  assert.equal(result.ok, false);
  assert.equal(result.code, code);
  assert.ok(result.error);
};

function fixture(t, options) {
  const root = mkdtempSync(join(tmpdir(), 'agy-prompts-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dataDir = join(root, 'data');
  return { dataDir, file: join(dataDir, 'prompts.json'), store: createPromptsStore(dataDir, options) };
}

test('normalizes prompt fields without removing content indentation', () => {
  assert.deepEqual(normalizePromptInput({ ...draft('  # Review notes  ', '  Code  Review ', '\r\n  first\r\tsecond\r\n  '), id: 'ignored' }), {
    ok: true, value: draft('# Review notes', 'Code  Review', '\n  first\n\tsecond\n  ')
  });
  assert.deepEqual(normalizePromptInput({ name: 'No group', content: 'text' }), {
    ok: true, value: draft('No group', '', 'text')
  });
  const max = draft('n'.repeat(80), 'g'.repeat(60), 'x'.repeat(20000));
  assert.deepEqual(normalizePromptInput(max), { ok: true, value: max });
  for (const [input, code] of [
    [null, 'invalid-input'], [[], 'invalid-input'],
    [draft(' \n '), 'empty-name'], [draft(23), 'empty-name'], [draft('n'.repeat(81)), 'name-too-long'],
    [draft('Valid', 'g'.repeat(61)), 'group-too-long'],
    [draft('Valid', '', '\t \r\n'), 'empty-content'], [draft('Valid', '', 5), 'empty-content'],
    [draft('Valid', '', 'x'.repeat(20001)), 'content-too-long']
  ]) errorCode(normalizePromptInput(input), code);
});

test('lists unique groups and filters by content, name, group and recency', () => {
  const alpha = { ...draft('Alpha', '写作', 'MATCH'), updatedAt: 40 };
  const beta = { ...draft('Beta', '写作', 'Match'), updatedAt: 40 };
  const recent = { ...draft('Recent', '翻译', 'Main body'), lastUsedAt: 2, updatedAt: 100 };
  const used = { ...draft('Match name', '写作', 'Intro'), lastUsedAt: 2, updatedAt: 200 };
  const grouped = { ...draft('Group result', 'match group'), updatedAt: 10 };
  const undated = draft('Undated');
  const prompts = [beta, undated, alpha, grouped, recent, used];
  const groups = ['match group', '翻译', '写作'].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
  assert.deepEqual(listPromptGroups(prompts), groups);
  assert.deepEqual(filterPrompts(prompts), [used, recent, alpha, beta, grouped, undated]);
  assert.deepEqual(filterPrompts(prompts, '  mAtCh  '), [used, alpha, beta, grouped]);
  assert.deepEqual(filterPrompts(prompts, 'match', '写作'), [used, alpha, beta]);
  assert.deepEqual(filterPrompts(prompts, 'group', 'Match group'), []);
  assert.deepEqual(prompts, [beta, undated, alpha, grouped, recent, used]);
});

test('suggests a concise title from the first nonempty line', () => {
  assert.equal(suggestPromptNameFromText('\r\n \r # > * - “Review\tthis   code”\rIgnore me'), 'Review this code');
  assert.equal(suggestPromptNameFromText('  > 「整理資料」\n其它文字'), '整理資料');
  assert.equal(suggestPromptNameFromText('x'.repeat(31) + '😀 after'), 'x'.repeat(31) + '😀');
  assert.equal(suggestPromptNameFromText('\t \n\r'), '');
  assert.equal(suggestPromptNameFromText(null), '');
});

test('persists CRUD and usage metadata across store instances', t => {
  const { dataDir, file, store } = fixture(t);
  let now = 100;
  t.mock.method(Date, 'now', () => now);
  assert.deepEqual(store.list(), []);
  assert.deepEqual(store.groups(), []);
  assert.equal(existsSync(file), false);
  const created = store.create(draft('  Review  ', 'Work', '  body\r\n'));
  const id = created.prompt.id;
  assert.match(id, /^pm_[a-f0-9]{12}$/);
  assert.deepEqual(created, {
    ok: true, prompt: { id, ...draft('Review', 'Work', '  body\n'), createdAt: 100, updatedAt: 100, lastUsedAt: 0, useCount: 0 },
    prompts: [created.prompt], groups: ['Work']
  });
  errorCode(store.create(draft('rEvIeW')), 'duplicate-name');
  const other = store.create(draft('Shorten', 'Writing')).prompt;
  errorCode(store.update(other.id, { name: ' REVIEW ' }), 'duplicate-name');
  errorCode(store.update(id, null), 'invalid-input');
  errorCode(store.update(id, { content: ' ' }), 'empty-content');
  errorCode(store.remove('../invalid'), 'invalid-id');
  errorCode(store.touchUsed(4), 'invalid-id');

  now = 200;
  const updated = store.update(` ${id} `, { name: 'REVIEW', group: '', createdAt: 999, useCount: 99 });
  assert.deepEqual(updated.prompt, { ...created.prompt, name: 'REVIEW', group: '', updatedAt: 200 });
  assert.deepEqual(updated.groups, ['Writing']);
  now = 300;
  assert.deepEqual(store.touchUsed(id).prompt, { ...updated.prompt, useCount: 1, lastUsedAt: 300 });
  now = 310;
  const restarted = createPromptsStore(dataDir);
  const touched = restarted.touchUsed(id);
  assert.deepEqual(touched.prompt, { ...updated.prompt, useCount: 2, lastUsedAt: 310 });
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { version: 1, prompts: [touched.prompt, other] });
  assert.deepEqual(store.remove(id), { ok: true, removed: true, prompts: [other], groups: ['Writing'] });
  assert.deepEqual(restarted.remove(id), { ok: true, removed: false, prompts: [other], groups: ['Writing'] });
  errorCode(store.touchUsed(id), 'not-found');
  errorCode(store.update(id, { group: 'New group' }), 'not-found');
});

test('writes a private versioned JSON file and leaves no temporary files', t => {
  const { dataDir, file, store } = fixture(t);
  const saved = store.create(draft('Keep private'));
  assert.ok(saved.ok);
  assert.deepEqual(readdirSync(dataDir), ['prompts.json']);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { version: 1, prompts: saved.prompts });
  if (process.platform !== 'win32') {
    assert.equal(statSync(file).mode & 0o777, 0o600);
    assert.equal(statSync(dataDir).mode & 0o777, 0o700);
  }
});

test('sanitizes legacy records', t => {
  const { dataDir, file, store } = fixture(t);
  mkdirSync(dataDir);
  writeFileSync(file, JSON.stringify([
    null, { id: '../invalid', ...draft('bad id') },
    { id: ' legacy-id ', ...draft('  First ', ' Work ', '  body\r\n'), createdAt: 15, updatedAt: -2, useCount: 2.5, extra: true },
    { id: 'legacy-id', ...draft('duplicate id') }, { id: 'distinct', ...draft('FIRST') },
    { id: 'invalid-content', ...draft('Missing', '', ' ') }
  ]));
  assert.deepEqual(store.list(), [
    { id: 'legacy-id', ...draft('First', 'Work', '  body\n'), createdAt: 15, updatedAt: 15, useCount: 0, lastUsedAt: 0 }
  ]);
});

test('partial prompt lists remain readable without silently dropping records on writes', t => {
  const { dataDir, file, store } = fixture(t, { maxPrompts: 2 });
  mkdirSync(dataDir);
  const valid = { id: 'old', ...draft('Old') };
  for (const tail of [[null], [{ id: 'old', ...draft('Other') }], [{ id: 'other', ...draft('OLD') }],
    [{ id: 'second', ...draft('Second') }, { id: 'third', ...draft('Third') }]]) {
    const raw = JSON.stringify({ version: 1, prompts: [valid, ...tail] });
    writeFileSync(file, raw);
    assert.equal(store.list()[0].id, 'old');
    errorCode(store.touchUsed('old'), 'read-failed');
    errorCode(store.create(draft('New')), 'read-failed');
    errorCode(store.remove('old'), 'read-failed');
    errorCode(store.importPrompts([draft('Merge')]), 'read-failed');
    assert.equal(readFileSync(file, 'utf8'), raw);
  }
});

test('preserves existing prompts when writing to a UTF-8 BOM library', t => {
  const { file, store } = fixture(t);
  const original = store.create(draft('Original', 'Work', '  正文\n')).prompt;
  writeFileSync(file, '\uFEFF' + readFileSync(file, 'utf8'));
  assert.deepEqual(store.list(), [original]);
  const added = store.create(draft('New'));
  assert.ok(added.ok);
  assert.deepEqual(store.list(), [original, added.prompt]);
});

test('only an explicit replacement can overwrite an unreadable prompt library', t => {
  const { dataDir, file, store } = fixture(t);
  mkdirSync(dataDir);
  const invalidUtf8 = Buffer.from('[{"id":"old","name":"Old","content":"x"}]');
  invalidUtf8[invalidUtf8.indexOf('x')] = 0xff;
  for (const raw of ['{"prompts":[', '{"prompts":{}}', 'null', '{}', invalidUtf8]) {
    writeFileSync(file, raw);
    assert.deepEqual(store.list(), []);
    errorCode(store.create(draft('New')), 'read-failed');
    errorCode(store.importPrompts([draft('Merge')]), 'read-failed');
    errorCode(store.update('old', { content: 'New' }), 'read-failed');
    errorCode(store.touchUsed('old'), 'read-failed');
    errorCode(store.remove('old'), 'read-failed');
    assert.deepEqual(readFileSync(file), Buffer.from(raw));
  }
  const replaced = store.importPrompts([draft('Recovered')], { mode: 'replace' });
  assert.ok(replaced.ok);
  assert.deepEqual(store.list().map(item => item.name), ['Recovered']);
});

test('imports, replaces and deduplicates records while preserving valid metadata', t => {
  const { file, store } = fixture(t, { maxPrompts: 3 });
  const original = store.create(draft('Original', 'A')).prompt;
  const exported = { id: 'exported-id', ...draft('Exported', 'B', '  body\r'), createdAt: 11, updatedAt: 19, lastUsedAt: 22, useCount: 2 };
  const merged = store.importPrompts({ prompts: [draft(' ORIGINAL '), null, exported, { id: exported.id, ...draft('Distinct', 'B') }, draft('Over capacity')] });
  assert.equal(merged.imported, 2);
  assert.equal(merged.skipped, 3);
  assert.deepEqual(merged.groups, ['A', 'B']);
  assert.deepEqual(merged.prompts[0], original);
  assert.deepEqual(merged.prompts[1], { ...exported, content: '  body\n' });
  assert.match(merged.prompts[2].id, /^pm_[a-f0-9]{12}$/);
  errorCode(store.create(draft('Fourth')), 'max-prompts');

  const previous = readFileSync(file, 'utf8');
  errorCode(store.importPrompts({ prompts: 'invalid' }, { mode: 'replace' }), 'invalid-import');
  errorCode(store.importPrompts([], { mode: 'unexpected' }), 'invalid-mode');
  assert.equal(readFileSync(file, 'utf8'), previous);
  const replaced = store.importPrompts([draft('  New '), draft('new'), draft('Invalid', '', ''), exported, draft('Third'), draft('Fourth')], { mode: 'replace' });
  assert.deepEqual(replaced.prompts.map(prompt => prompt.name), ['New', 'Exported', 'Third']);
  assert.deepEqual([replaced.imported, replaced.skipped], [3, 3]);
  assert.deepEqual(store.importPrompts([], { mode: 'replace' }), { ok: true, imported: 0, skipped: 0, prompts: [], groups: [] });
  assert.deepEqual(store.list(), []);
});

test('enforces the default 500 prompt limit and supports a zero-capacity store', t => {
  const { dataDir, store } = fixture(t);
  const loaded = store.importPrompts(Array.from({ length: 501 }, (_, index) => draft(`Prompt ${index}`)));
  assert.deepEqual([loaded.imported, loaded.skipped, store.list().length], [500, 1, 500]);
  errorCode(store.create(draft('Full')), 'max-prompts');
  const emptyStore = createPromptsStore(dataDir, { maxPrompts: 0 });
  assert.deepEqual(emptyStore.list(), []);
  errorCode(emptyStore.create(draft('Full')), 'max-prompts');
  assert.equal(emptyStore.importPrompts([draft('Full')]).skipped, 1);
  assert.equal(store.list().length, 500);
});

test('handles inaccessible prompt data and cleans up after an atomic write failure', t => {
  const { dataDir, file, store } = fixture(t);
  mkdirSync(file, { recursive: true });
  assert.deepEqual(store.list(), []);
  assert.deepEqual(store.groups(), []);
  errorCode(store.create(draft('New')), 'read-failed');
  errorCode(store.importPrompts([draft('New')]), 'read-failed');
  errorCode(store.importPrompts([draft('New')], { mode: 'replace' }), 'write-failed');
  assert.equal(statSync(file).isDirectory(), true);
  assert.deepEqual(readdirSync(dataDir), ['prompts.json']);
});

test('nativeSource injects saved or explicit prompts and exposes browser-compatible helpers', t => {
  const { dataDir, store } = fixture(t);
  const { prompt } = store.create(draft('Stored', 'Work', '  "text"\n</script>\u2028👍'));
  const window = {};
  window.top = window;
  const context = { window, location: { origin }, document: {}, setTimeout() {} };
  const source = nativeSource(origin, [], { dataDir });
  runInNewContext(source, context);
  assert.deepEqual(JSON.parse(JSON.stringify(window.__agyInitialPrompts)), [prompt]);
  assert.equal(context.__agyInitialSettings.promptManager, true);
  assert.equal(context.__agyBundleHash, nativeBundleHash());
  assert.deepEqual(Object.keys(context.__agyPromptsHelpers), ['normalizePromptInput', 'listPromptGroups', 'filterPrompts', 'suggestPromptNameFromText']);
  assert.equal(context.__agyPromptsHelpers.suggestPromptNameFromText('# Example'), 'Example');
  assert.equal(context.__agyPromptsHelpers.filterPrompts(window.__agyInitialPrompts, 'stored')[0].id, prompt.id);
  const popover = readFileSync(new URL('../lib/native-prompts.js', import.meta.url), 'utf8');
  const nativeUi = readFileSync(new URL('../lib/native-ui.js', import.meta.url), 'utf8');
  assert.ok(source.includes(`${popover}\n${nativeUi}`));
  assert.match(nativeSource(origin, [], { dataDir, prompts: [] }), /window\.__agyInitialPrompts=\[\];/);
});

test('native host wires all prompt RPCs and accepts imports above the standard binding limit', async t => {
  const { dataDir, store } = fixture(t);
  mkdirSync(dataDir);
  const portFile = join(dataDir, 'DevToolsActivePort');
  writeFileSync(portFile, '54999');
  const { prompt: initial } = store.create(draft('Initial', 'Existing'));
  const target = { id: 'hub', type: 'page', url: origin, title: 'Antigravity', webSocketDebuggerUrl: 'ws://127.0.0.1:54999/devtools/page/hub' };
  t.mock.method(globalThis, 'fetch', async () => ({ json: async () => [target] }));
  let receive;
  let injectedSource;
  let requestId = 0;
  const replies = new Map();
  const host = startNativeIntegration({
    dataDir, portFile, env: {}, wsl: false,
    settings: { get: () => DEFAULT_SETTINGS },
    parseSessionData: () => ({}), onStatus() {}, discover: async () => [],
    connect: async () => ({
      socket: { addEventListener() {}, close() {} },
      onEvent(callback) { receive = callback; },
      async send(method, params = {}) {
        if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'frame' } } };
        if (method === 'Runtime.enable') {
          await receive({ method: 'Runtime.executionContextCreated', params: { context: {
            id: 1, origin, auxData: { isDefault: true, frameId: 'frame' }
          } } });
        }
        if (method === 'Page.addScriptToEvaluateOnNewDocument') {
          injectedSource = params.source;
          return { identifier: 'script' };
        }
        if (method === 'Runtime.evaluate' && params.expression.includes('const isHub=')) {
          return { result: { value: { isHub: true } } };
        }
        if (method === 'Runtime.evaluate' && params.expression.startsWith('globalThis.__agyPowertoolsReceive?.(')) {
          runInNewContext(params.expression, {
            __agyPowertoolsReceive: (id, value) => replies.set(id, JSON.parse(JSON.stringify(value)))
          });
        }
        return { result: { value: false } };
      }
    })
  });
  t.after(() => host());
  await host.ready;
  assert.ok(injectedSource.includes(`window.__agyInitialPrompts=${JSON.stringify([initial])};`));

  async function rpc(method, params, { flat = false } = {}) {
    const id = ++requestId;
    const payload = flat ? { ...params, id, method } : { id, method, params };
    await receive({ method: 'Runtime.bindingCalled', params: {
      name: '__agyPowertoolsHost', executionContextId: 1, payload: JSON.stringify(payload)
    } });
    return replies.get(id);
  }
  assert.deepEqual(await rpc('prompts.list'), { ok: true, prompts: [initial], groups: ['Existing'] });
  const { prompt } = await rpc('prompts.create', draft('From RPC', 'Group'), { flat: true });
  assert.ok(prompt.id);
  errorCode(await rpc('prompts.create', draft(' from rpc ')), 'duplicate-name');
  assert.equal((await rpc('prompts.update', { id: prompt.id, content: 'Edited' })).prompt.content, 'Edited');
  assert.equal((await rpc('prompts.touch', { id: prompt.id })).prompt.useCount, 1);
  assert.equal((await rpc('prompts.delete', { promptId: prompt.id }, { flat: true })).removed, true);
  errorCode(await rpc('prompts.import', { prompts: 1 }), 'invalid-import');
  const large = Array.from({ length: 27 }, (_, index) => draft(`Bulk ${index}`, 'Imported', 'x'.repeat(20000)));
  assert.ok(JSON.stringify(large).length > 524288);
  const imported = await rpc('prompts.import', { prompts: large, mode: 'replace' }, { flat: true });
  assert.deepEqual([imported.imported, imported.skipped, imported.prompts.length], [27, 0, 27]);
  assert.deepEqual(await rpc('prompts.list'), { ok: true, prompts: store.list(), groups: ['Imported'] });
  const oversized = { ...draft('Large', '', 'x'.repeat(525000)), marker: 'prompts.import' };
  assert.equal(await rpc('prompts.create', oversized), undefined);
  assert.deepEqual(await rpc('prompts.unknown'), { error: '不支持的操作' });
});

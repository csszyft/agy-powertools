import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import * as accounts from '../lib/account-helpers.mjs';
import { getLocalePack, SUPPORTED_LANGUAGES } from '../lib/locales/index.mjs';
import { quotaCycleUiEntries } from '../lib/locales/quota-cycles.mjs';
import { toZhTw } from '../lib/zh-tw.mjs';

const build = accounts.buildQuotaCapacityChart;
const read = file => readFileSync(new URL(`../lib/${file}`, import.meta.url), 'utf8');
const panelsSource = read('native-panels.js');
const day = 86400000, week = 7 * day, now = Date.now();
const alice = 'alice@example.com', bob = 'bob@example.org', note = 'private-account-note';
const pool = { poolKey: 'gemini', bucketId: 'gemini-weekly' };
const sourceFlags = { cli: true, shared: false, external: false, t3: false, orca: false, attributionId: '' };
const ok = { usd: 'ok', tokens: 'ok' };
const forbidden = /[·•‧・]/;

function cycle(daysAgo = 1, overrides = {}) {
  const resetTimeMs = now - daysAgo * day;
  return { ...pool, accountKey: 'hash', window: 'weekly', resetTimeMs, cycleStartMs: resetTimeMs - week,
    capturedAtMs: resetTimeMs - day, estimate100Usd: 100, estimate100Tokens: 50000, observedUsd: 20,
    observedTokens: 10000, observedRequests: 12, usedFraction: 0.2, quality: ok, sourceFlags,
    tierKey: 'pro', priceBasisId: 'basis', pricingMode: 'standard', ...overrides };
}
const current = cycle(-6, { capturedAtMs: now, estimate100Usd: 120 });
const finite = point => Number.isFinite(point.x) && Number.isFinite(point.y);
const linked = chart => chart.runs.reduce((sum, run) => sum + run.length - 1, 0);

test('capacity chart has finite coordinates, headroom, a zero baseline and deterministic timestamp spacing', () => {
  for (const rows of [[], [cycle()], [cycle(), cycle(8)], [cycle(), cycle(8), cycle(15)],
    [cycle(1, { estimate100Usd: Number.MAX_VALUE })], [cycle(1, { estimate100Usd: Number.MIN_VALUE })]]) {
    const chart = build(rows, { width: Infinity, height: NaN });
    assert.deepEqual(build(rows), chart);
    assert.equal(chart.points.length, rows.length);
    assert.equal(chart.segments.length, Math.max(0, rows.length - 1));
    assert.equal(chart.runs.length, Number(rows.length >= 2));
    assert.ok(chart.gridlines.length <= 4 && chart.gridlines[0].value === 0);
    for (const point of chart.points) assert.ok(finite(point));
    for (const point of chart.runs.flat()) assert.ok(finite(point));
    for (const tick of chart.gridlines) assert.ok(Number.isFinite(tick.value) && Number.isFinite(tick.y));
  }
  const chart = build([cycle(1), cycle(10), cycle(7)], { width: 900 });
  assert.deepEqual(chart.points.map(point => point.x), [0, 300, 900]);
  assert.ok(chart.yMax > 100);
  assert.equal(build([cycle()], { width: 120 }).points[0].x, 60);
  assert.equal(build([cycle(NaN), cycle(8, { estimate100Usd: Infinity })]).plotted.length, 0);
  const cny = build([cycle(1, { estimate100Usd: 378 })], { displayScale: 6.6956 });
  assert.deepEqual(cny.gridlines.map(tick => Math.round(tick.value * 6.6956)), [0, 1000, 2000, 3000]);
  const early = build([cycle(-5, { flags: ['earlyReset'], capturedAtMs: now - day })], { now });
  assert.equal(early.points.length, 1);
  assert.equal(early.points[0].time, now - day);
});

test('a cycle ended by an early restore is dated by the restore and stays before the next one', () => {
  const reset = now - 12 * 3600000, restored = reset - 2 * day;
  const before = cycle(0, { resetTimeMs: reset, cycleStartMs: reset - week, capturedAtMs: restored - 3600000 });
  const after = cycle(0, { resetTimeMs: reset, cycleStartMs: restored, capturedAtMs: reset - 3600000, flags: ['earlyReset'] });
  const live = cycle(0, { resetTimeMs: reset + week, cycleStartMs: reset, capturedAtMs: now });
  const chart = build([before, after], { now, current: live });
  assert.deepEqual(chart.plotted.map(row => row.record), [before, after, live]);
  assert.deepEqual(chart.plotted.map(row => row.time), [restored, reset - 3600000, now]);
  assert.deepEqual(chart.plotted.map(row => row.end), [restored, reset, reset + week]);
  assert.equal(build([before], { now, current: { ...after, capturedAtMs: now } }).plotted[0].time, restored);
  assert.equal(build([before, { ...after, accountKey: 'other' }], { now }).plotted.find(row => row.record === before).time, reset);
});

test('capacity ranges use actual reset and capture times, including 7d, and 10% scaling preserves relative change', () => {
  const rows = [1, 6, 8, 30, 31, 90, 91].map(age => cycle(age));
  for (const [range, count] of [['7d', 2], ['30d', 4], ['90d', 6], ['all', 7]]) {
    const chart = build(rows, { now, range, current, normalization: '10%' });
    assert.equal(chart.points.length, count);
    assert.equal(chart.currentPoint.time, now);
    assert.equal(chart.currentPoint.x, chart.width);
    assert.equal(chart.currentSegment.from.time, now - day);
    assert.deepEqual(chart.comparableChange, { current: 12, previous: 10, deltaPct: 20 });
  }
  const fiveHour = Array.from({ length: 60 }, (_, index) => cycle((index * 5 + 1) / 24, { window: '5h' }));
  assert.equal(build(fiveHour, { now, window: '5h', range: '7d' }).plotted.length, 34);
  assert.equal(build(rows, { normalization: '10%', metric: 'tokens' }).points[0].value, 5000);
  assert.equal(build(rows, { normalization: '100%', metric: 'tokens' }).points[0].value, 50000);
  assert.equal(build(rows, { current, now }).comparableChange.current, 120);
  assert.equal(build([], { current, now }).comparableChange, null);
});

test('runs are continuous comparable chains that include the current tail and split across gaps, breaks and references', () => {
  const whole = build([cycle(15), cycle(8), cycle(1)], { now, current });
  assert.equal(whole.runs.length, 1);
  assert.equal(whole.runs[0].length, 4);
  assert.equal(whole.runs[0].at(-1), whole.currentPoint);
  assert.equal(linked(whole), whole.segments.length + 1);
  const cases = [
    [[cycle(22), cycle(15), cycle(8, { tierKey: 'ultra' }), cycle(1, { tierKey: 'ultra' })], [2, 2]],
    [[cycle(30), cycle(23), cycle(8), cycle(1)], [2, 2]],
    [[cycle(22), cycle(15), cycle(11, { quality: { ...ok, usd: 'reference' } }), cycle(8), cycle(1)], [2, 2]],
    [[cycle(22), cycle(15), cycle(11, { hasRemoteGap: true }), cycle(8)], [2]],
    [[cycle(22), cycle(15, { estimate100Usd: null }), cycle(8)], []]
  ];
  for (const [rows, lengths] of cases) {
    const chart = build(rows, { now, width: 600, height: 112 });
    assert.deepEqual(chart.runs.map(run => run.length), lengths);
    assert.equal(linked(chart), chart.segments.length + Number(Boolean(chart.currentSegment)));
    for (const run of chart.runs) {
      assert.ok(run.every(point => finite(point) && !point.reference && point.y <= 112 && point.y >= 0));
      for (let index = 1; index < run.length; index++) assert.ok(run[index].time > run[index - 1].time);
    }
  }
  const promoTail = build([cycle(8), cycle(1)], { now, current: { ...current, priceBasisId: 'new' } });
  assert.deepEqual(promoTail.runs.map(run => run.length), [2]);
  assert.equal(promoTail.currentSegment, null);
  assert.deepEqual(promoTail.breaks.map(mark => mark.reason), ['pricing']);
  const tokensTail = build([cycle(8), cycle(1)], { now, metric: 'tokens', current: { ...current, priceBasisId: 'new' } });
  assert.deepEqual(tokensTail.runs.map(run => run.length), [3]);
});

test('changed bases only interrupt USD; changed source, tier and identity interrupt both metrics and current KPI', () => {
  for (const [patch, reason] of [
    [{ tierKey: 'ultra' }, 'tier'], [{ priceBasisId: 'new' }, 'pricing'], [{ pricingMode: 'promo' }, 'pricing'],
    ...['shared', 'cli', 'external', 'orca', 't3', 'attributionId'].map(key => [{ sourceFlags: { ...sourceFlags, [key]: !sourceFlags[key] } }, 'source']),
    ...['accountKey', 'poolKey', 'bucketId', 'window'].map(key => [{ [key]: 'other' }, 'scope'])
  ]) {
    for (const metric of ['tokens', 'usd']) {
      const compatible = metric === 'tokens' && reason === 'pricing';
      const chart = build([cycle(8, patch), cycle()], { metric, current: { ...current, ...patch } });
      assert.equal(chart.segments.length, Number(compatible));
      assert.equal(Boolean(chart.currentSegment), compatible);
      assert.equal(Boolean(chart.comparableChange), compatible);
      assert.equal(chart.runs.length, Number(compatible));
      if (!compatible && reason !== 'scope') assert.deepEqual(chart.breaks.map(mark => mark.reason), [reason, reason]);
    }
  }
});

test('untrusted observations never bridge a line or qualify for comparisons', () => {
  for (const patch of [{ quality: { ...ok, usd: 'reference' } }, { hasRemoteGap: true }, { remoteGapLocked: true },
    { quality: { ...ok, usd: 'unavailable' } }, { estimate100Usd: null }, { estimate100Usd: 0 }, { estimate100Usd: -5 }]) {
    const reference = Boolean(patch.hasRemoteGap || patch.remoteGapLocked || patch.quality?.usd === 'reference');
    const chart = build([cycle(8), cycle(4, patch), cycle()]);
    assert.equal(chart.segments.length, 0);
    assert.equal(chart.runs.length, 0);
    assert.equal(chart.referencePoints.length, Number(reference));
    if (reference) assert.equal(chart.referencePoints[0].warning, Boolean(patch.hasRemoteGap || patch.remoteGapLocked));
    for (const result of [build([cycle(4), cycle(1, patch)], { current }), build([cycle()], { current: { ...current, ...patch } })]) {
      assert.equal(result.comparableChange, null);
      assert.equal(result.currentSegment, null);
    }
  }
  assert.equal(build([cycle(11.5), cycle()]).segments.length, 1);
  assert.equal(build([cycle(12), cycle()]).segments.length, 0);
  assert.equal(build([cycle(8)], { current }).currentSegment, null);
  for (const hours of [5, 7.5, 8]) {
    const previous = cycle(hours / 24, { window: '5h' }), last = cycle(0, { window: '5h' });
    assert.equal(build([previous, last], { window: '5h' }).segments.length, Number(hours <= 7.5));
  }
});

test('bar geometry keeps a capped pitch for few cycles and fills the width without overlap when dense', () => {
  const series = count => Array.from({ length: count }, (_, index) => cycle(1 + index / 24, { window: '5h' }));
  const expected = [[1, 76, 28, [38]], [2, 76, 28, [38, 114]], [8, 76, 28, null], [13, 60, 28, null], [40, 19.5, 10.92, null], [432, 780 / 432, 1.44, null]];
  for (const [count, slot, bar, centers] of expected) {
    const chart = build(series(count), { width: 780, height: 116, window: '5h' });
    assert.equal(chart.plotted.length, count);
    assert.equal(chart.slotWidth, slot);
    assert.equal(chart.barWidth, bar);
    if (centers) assert.deepEqual(chart.plotted.map(item => item.centerX), centers);
    chart.plotted.forEach((item, index) => {
      for (const key of ['x', 'y', 'centerX', 'barX', 'barY', 'barHeight']) assert.ok(Number.isFinite(item[key]), `${count} ${key}`);
      assert.ok(item.barX >= 0 && item.barX + chart.barWidth <= 780.01);
      assert.ok(item.barHeight >= 3 && item.barHeight <= 116);
      assert.ok(Math.abs(item.barY + item.barHeight - 116) < 0.011);
      if (index) {
        assert.ok(item.time > chart.plotted[index - 1].time);
        assert.ok(chart.plotted[index - 1].barX + chart.barWidth <= item.barX + 0.011, `${count} overlap at ${index}`);
      }
    });
  }
  const empty = build([], { width: 780 });
  assert.deepEqual([empty.slotWidth, empty.barWidth, empty.barBreaks], [0, 0, []]);
  const tiny = build([cycle(8), cycle(1, { estimate100Usd: 0.001 })], { width: 780, height: 116 });
  assert.equal(tiny.plotted[1].barHeight, 3);
  assert.equal(tiny.plotted[1].barY, 113);
  const tier = build([cycle(8), cycle(1, { tierKey: 'ultra' })], { width: 780 });
  assert.deepEqual(tier.barBreaks, [{ x: 76, reason: 'tier' }]);
  assert.deepEqual(build([cycle(8), cycle(4, { hasRemoteGap: true }), cycle(1)], { width: 780 }).barBreaks, []);
});

const find = (node, predicate) => {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(child => find(child, predicate));
  return [...(predicate(node) ? [node] : []), ...find(node.children, predicate)];
};
const byId = (node, id) => find(node, child => child.props['data-testid'] === id)[0];
const text = node => Array.isArray(node) ? node.map(text).join('') : typeof node === 'object' ? text(node?.children || []) : typeof node === 'boolean' ? '' : String(node ?? '');
const slider = node => find(node, child => child.props.role === 'slider')[0];
const tip = node => byId(node, 'agy-capacity-tip');
const svg = node => find(node, child => child.type === 'svg')[0];
const bars = node => find(node, child => child.props.className === 'pt-capacity-bar');
const press = (node, id) => byId(node, id).props.onClick();
const props = node => find(node, () => true).flatMap(child => Object.entries(child.props));
const dataFor = (cycles = [], live = []) => ({ cycles, current: live, pools: [pool], revision: 'rev' });
const barPath = /^M[\d.]+,116 L[\d.]+,[\d.]+ A[\d.]+,[\d.]+ 0 0 1 [\d.]+,[\d.]+ L[\d.]+,[\d.]+ A[\d.]+,[\d.]+ 0 0 1 [\d.]+,[\d.]+ L[\d.]+,116 Z$/;

function panelHarness(data, overrides = {}, snapshots = {}) {
  const settings = { enabled: true, language: 'en', multiAccount: false, ...overrides };
  const active = { id: 'one', email: alice, name: 'Alice', note };
  const store = { activeId: active.id, accounts: [active, { id: 'two', email: bob, note }] };
  const calls = [], changes = [], estimates = [];
  const slots = [];
  let cursor = 0;
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }), Fragment: 'fragment',
    useState(initial) {
      const slot = cursor++;
      if (!(slot in slots)) slots[slot] = typeof initial === 'function' ? initial() : initial;
      return [slots[slot], value => { slots[slot] = typeof value === 'function' ? value(slots[slot]) : value; }];
    },
    useRef: value => slots[cursor++] ??= { current: value },
    useEffect(effect, deps) {
      const slot = cursor++;
      if (slots[slot]?.deps?.every((value, index) => Object.is(value, deps[index]))) return;
      slots[slot]?.cleanup?.();
      slots[slot] = { deps, cleanup: effect() };
    },
    useSyncExternalStore: (_, snapshot) => snapshot(), useId: () => ':r1:'
  };
  const context = vm.createContext({ React, Intl, URL, __agyAccounts: accounts, __agyToZhTw: toZhTw,
    __agyLocalePack: getLocalePack(settings.language), document: { createElement: () => ({ dataset: {} }), head: { append() {} }, querySelector: () => null },
    window: { addEventListener() {}, removeEventListener() {} }, location: { pathname: '/' }, MutationObserver: class { observe() {} disconnect() {} },
    UP: 'row', TP: 'card', VP: 'section', Uy: 'button', XP: 'switch', dq: 'icon', kT: 'select', lT: 'trigger', mT: 'menu', nT: 'item',
    setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {} });
  vm.runInContext(read('native-i18n.js'), context);
  vm.runInContext(panelsSource, context);
  const panels = context.__agyPanels({
    options: () => settings, t: value => value, change: patch => changes.push(patch), capabilities: () => active,
    account: () => ({ groups: [{ displayName: 'Gemini', buckets: [{ ...pool, window: 'weekly', remainingFraction: 0.8 }] }] }),
    accounts: () => settings.multiAccount ? store : null, quotaSnapshots: () => snapshots, estimates: () => estimates,
    quotaCycleRevision: () => 'rev', quotaCycles: query => typeof data === 'function' ? data(query) : data,
    loadQuotaCycles: async query => { calls.push(query); return data; }, fxRates: () => ({ CNY: 7, JPY: 150 })
  });
  const root = panels.Quotas();
  const chart = root.children.find(node => node?.type?.name === 'QuotaCapacityHistory');
  const offset = cursor;
  function expand(node) {
    if (Array.isArray(node)) return node.map(expand);
    if (!node || typeof node !== 'object') return node;
    if (typeof node.type === 'function') return expand(node.type(node.props));
    return { ...node, children: expand(node.children) };
  }
  const render = () => { cursor = offset; return expand(chart.type()); };
  const key = (name, extra = {}) => slider(render()).props.onKeyDown({ key: name, preventDefault() {}, stopPropagation() {}, ...extra });
  const open = () => {
    const toggle = byId(render(), 'agy-capacity-toggle');
    if (toggle.props['aria-expanded'] === false) toggle.props.onClick();
    return render();
  };
  return { settings, snapshots, changes, estimates, calls, root, chart, render, key, open };
}
function openPanel(...args) {
  const harness = panelHarness(...args);
  harness.open();
  return harness;
}

test('history mounts collapsed between current quota cards and accounts or offline snapshots; queries only on mount', () => {
  for (const multiAccount of [false, true]) {
    const harness = panelHarness(dataFor(), { multiAccount }, { [bob]: { email: bob, groups: [{ displayName: 'Gemini', buckets: [pool] }] } });
    const { root, chart, calls } = harness;
    const position = root.children.indexOf(chart);
    assert.ok(byId(root.children[position - 1], 'agy-quota-panel-weekly-row-0'));
    if (multiAccount) assert.ok(byId(root.children.slice(position + 1), 'agy-accounts-overview'));
    else assert.equal(root.children[position + 1].props['data-testid'], 'agy-offline-quota-snapshots');
    assert.equal(calls.length, 0);
    let tree = harness.render();
    assert.ok(tree.props.className.includes('pt-card'));
    assert.equal(tree.props['data-expanded'], 'false');
    assert.equal(tree.children.length, 1);
    assert.equal(tree.children[0].props.className, 'pt-card-head pt-capacity-head');
    assert.equal(byId(tree, 'agy-capacity-account'), undefined);
    assert.equal(calls[0].accountKey, alice);
    assert.equal(calls[0].window, 'weekly');
    assert.equal(calls.length, 1);
    tree = harness.open();
    assert.equal(tree.children[0].props.className, 'pt-card-head pt-capacity-head');
    assert.ok(byId(tree, 'agy-capacity-account'));
    assert.equal(calls.length, 1);
  }
});

test('the collapsed card is one quiet row showing the last completed cycle, never the current cycle', () => {
  const data = dataFor([cycle(15), cycle(8, { estimate100Usd: 90 }), cycle(1, { estimate100Usd: 110 })], [current]);
  const harness = panelHarness(data);
  let tree = harness.render();
  const toggle = byId(tree, 'agy-capacity-toggle');
  assert.equal(toggle.type, 'button');
  assert.equal(toggle.props.type, 'button');
  assert.equal(toggle.props['aria-expanded'], false);
  assert.equal(find(tree, node => node.type === 'h2')[0].children[0], toggle);
  assert.equal(text(byId(tree, 'agy-capacity-pool-tag')), 'Gemini');
  const summary = byId(tree, 'agy-capacity-prev-summary');
  assert.equal(text(summary), 'Last cycle≈ $110.00');
  assert.equal(find(summary, node => node.props.className === 'pt-capacity-prev-value')[0].props['data-muted'], undefined);
  assert.doesNotMatch(text(tree), /120/);
  for (const id of ['agy-capacity-hero', 'agy-capacity-window', 'agy-capacity-range', 'agy-capacity-metric', 'agy-capacity-delta']) assert.equal(byId(tree, id), undefined, id);
  assert.equal(svg(tree), undefined);
  assert.equal(slider(tree), undefined);
  assert.equal(find(tree, node => node.props.className === 'pt-capacity-body').length, 0);
  assert.equal(find(tree, node => node.props.className === 'pt-capacity-chevron').length, 1);
  assert.equal(harness.calls.length, 1);

  toggle.props.onClick();
  tree = harness.render();
  assert.equal(tree.props['data-expanded'], 'true');
  const opened = byId(tree, 'agy-capacity-toggle');
  assert.equal(opened.props['aria-expanded'], true);
  assert.equal(text(opened), text(toggle));
  assert.equal(byId(opened, 'agy-capacity-window'), undefined);
  assert.equal(text(byId(opened, 'agy-capacity-pool-tag')), 'Gemini');
  assert.equal(text(byId(opened, 'agy-capacity-prev-summary')), 'Last cycle≈ $110.00');
  assert.equal(text(byId(tree, 'agy-capacity-hero')), '100% ≈$120.00+9.1%');
  assert.equal(bars(tree).length, 4);
  press(tree, 'agy-capacity-range-all');
  press(harness.render(), 'agy-capacity-metric-tokens');
  assert.equal(byId(harness.render(), 'agy-capacity-toggle').props['aria-expanded'], true);
  press(harness.render(), 'agy-capacity-toggle');
  tree = harness.render();
  assert.equal(byId(tree, 'agy-capacity-toggle').props['aria-expanded'], false);
  assert.equal(svg(tree), undefined);
  assert.equal(text(byId(tree, 'agy-capacity-prev-summary')), 'Last cycle≈ 50K Token');
  assert.equal(harness.calls.length, 1);
  assert.deepEqual(harness.changes, []);
});

test('the collapsed summary shows a dash without completed cycles and mutes untrusted figures', () => {
  for (const data of [dataFor(), dataFor([], [current]), null]) {
    const summary = byId(panelHarness(data).render(), 'agy-capacity-prev-summary');
    assert.equal(text(summary), 'Last cycle-');
    assert.equal(find(summary, node => node.props.className === 'pt-capacity-prev-value')[0].props['data-muted'], 'true');
  }
  for (const patch of [{ quality: { ...ok, usd: 'reference' } }, { hasRemoteGap: true }]) {
    const summary = byId(panelHarness(dataFor([cycle(8), cycle(1, { ...patch, estimate100Usd: 95 })], [current])).render(), 'agy-capacity-prev-summary');
    assert.equal(text(summary), 'Last cycle≈ $95.00');
    assert.equal(find(summary, node => node.props.className === 'pt-capacity-prev-value')[0].props['data-muted'], 'true');
  }
  const unpriced = { estimate100Usd: null, quality: { ...ok, usd: 'unavailable' } };
  assert.equal(text(byId(panelHarness(dataFor([cycle(8, unpriced), cycle(1, unpriced)])).render(), 'agy-capacity-prev-summary')), 'Last cycle≈ 50K Token');
  const harness = panelHarness(dataFor([cycle(1, { estimate100Usd: 110 })]));
  for (const [currency, amount] of [['USD', '$110.00'], ['CNY', '¥770.00'], ['JPY', '¥16,500']]) {
    harness.settings.currency = currency;
    assert.equal(text(byId(harness.render(), 'agy-capacity-prev-summary')), `Last cycle≈ ${amount}`);
  }
  const zh = panelHarness(dataFor([cycle(1)]), { language: 'zh-CN' }).render();
  assert.match(text(byId(zh, 'agy-capacity-prev-summary')), /^上周期≈ \S+$/);
  assert.ok(text(zh).includes('套餐额度变化'));
  const tw = panelHarness(dataFor([cycle(1)]), { language: 'zh-TW' }).render();
  assert.ok(text(byId(tw, 'agy-capacity-prev-summary')).startsWith('上週期'));
});

test('empty state is a single calm line and hides range and metric toggles', () => {
  const harness = openPanel(dataFor());
  const tree = harness.render();
  assert.equal(text(find(tree, node => node.props.className === 'pt-capacity-empty')[0]), 'No cycles recorded yet');
  assert.ok(byId(tree, 'agy-capacity-window'));
  assert.equal(byId(tree, 'agy-capacity-range'), undefined);
  assert.equal(byId(tree, 'agy-capacity-metric'), undefined);
  assert.equal(byId(tree, 'agy-capacity-account'), undefined);
  assert.equal(svg(tree), undefined);
  assert.doesNotMatch(text(tree), /- -|Estimates will appear|Model choice|exchange rate|Per 10%|100%/);
  assert.deepEqual(harness.changes, []);
});

test('a single cycle renders the hero and one left-aligned bar; reference and warning figures are muted without prose', () => {
  const single = openPanel(dataFor([cycle()])).render();
  assert.equal(byId(single, 'agy-capacity-account'), undefined);
  assert.equal(byId(single, 'agy-capacity-pool'), undefined);
  assert.equal(text(byId(single, 'agy-capacity-pool-tag')), 'Gemini');
  assert.equal(text(byId(single, 'agy-capacity-hero')), '100% ≈$100.00');
  assert.equal(byId(single, 'agy-capacity-delta'), undefined);
  assert.ok(svg(single));
  assert.equal(slider(single).props['aria-valuemax'], 1);
  assert.equal(bars(single).length, 1);
  assert.match(bars(single)[0].props.d, /^M24,116 /);
  assert.match(bars(single)[0].props.d, barPath);
  const dates = find(single, node => node.props.className === 'pt-capacity-axis').slice(3);
  assert.equal(dates.length, 1);
  assert.deepEqual([dates[0].props.style.left, dates[0].props.style.transform], [38, 'translateX(-50%)']);
  assert.deepEqual(byId(single, 'agy-capacity-range').children.map(text), ['90D', 'All']);
  assert.ok(byId(single, 'agy-capacity-metric'));
  for (const live of [{ ...current, quality: { ...ok, usd: 'reference' } }, { ...current, remoteGapLocked: true }]) {
    const tree = openPanel(dataFor([], [live])).render();
    const hero = byId(tree, 'agy-capacity-hero');
    assert.equal(find(hero, node => node.props.className === 'pt-capacity-hero-value')[0].props['data-muted'], 'true');
    assert.equal(text(hero), '100% ≈$120.00');
    assert.equal(bars(tree)[0].props['data-state'], 'current');
    assert.doesNotMatch(text(tree), /Usage is low|not recorded|reference/i);
  }
  const normal = byId(openPanel(dataFor([], [current])).render(), 'agy-capacity-hero');
  assert.equal(find(normal, node => node.props.className === 'pt-capacity-hero-value')[0].props['data-muted'], undefined);
});

test('two or more cycles draw rounded bars with a dashed current bar, baseline break ticks and compact toggles', () => {
  const basis = { priceBasisId: 'other' };
  const data = dataFor([cycle(22), cycle(15), cycle(8, basis), cycle(1, basis)], [{ ...current, ...basis }]);
  const harness = openPanel(data);
  const tree = harness.render();
  const lines = find(svg(tree), node => node.type === 'line');
  const drawn = bars(tree);
  assert.equal(drawn.length, 5);
  assert.deepEqual(drawn.map(node => node.props['data-state']), ['ok', 'ok', 'ok', 'ok', 'current']);
  for (const node of drawn) assert.match(node.props.d, barPath);
  assert.deepEqual(drawn.map(node => Number(node.props.d.split(',')[0].slice(1))), [24, 100, 176, 252, 328]);
  for (const node of drawn.slice(0, 4)) {
    assert.equal(node.props.fill, 'url(#pt-cap-fill-r1)');
    assert.equal(node.props.stroke, undefined);
  }
  assert.equal(drawn[4].props.strokeDasharray, '3 2');
  assert.equal(drawn[4].props.stroke, 'var(--primary)');
  assert.equal(drawn[4].props.fill, 'color-mix(in srgb, var(--primary) 18%, transparent)');
  const stops = find(svg(tree), node => node.type === 'stop').map(node => node.props.stopOpacity);
  assert.deepEqual(stops, [0.92, 0.72]);
  assert.equal(find(tree, node => ['pt-capacity-area', 'pt-capacity-pulse'].includes(node.props.className)).length, 0);
  assert.equal(find(svg(tree), node => node.type === 'circle').length, 0);
  const breaks = find(tree, node => node.props.className === 'pt-capacity-break');
  assert.equal(breaks.length, 1);
  assert.deepEqual([breaks[0].props.x1, breaks[0].props.y1, breaks[0].props.y2], [152, 116, 110]);
  assert.equal(lines.filter(node => node.props.x1 === node.props.x2 && node.props.y1 === 0).length, 0);
  assert.equal(lines.filter(node => node.props.strokeDasharray === '2 4').length, 3);
  const axis = find(tree, node => node.props.className === 'pt-capacity-axis');
  assert.equal(axis.length, 8);
  assert.ok(!axis.map(text).includes('$0'));
  assert.deepEqual(axis.slice(3).map(node => node.props.style.left), [38, 114, 190, 266, 342]);
  for (const label of axis.slice(3).map(text)) assert.match(label, /^\d{2}\/\d{2}$/);
  assert.equal(text(byId(tree, 'agy-capacity-delta')), '+20.0%');
  assert.equal(byId(tree, 'agy-capacity-delta').props['data-tone'], undefined);
  assert.equal(byId(tree, 'agy-capacity-delta').props['data-pt-tip'], 'Previous comparable cycle $100.00');
  assert.equal(text(byId(tree, 'agy-capacity-hero')), '100% ≈$120.00+20.0%');
  assert.deepEqual(byId(tree, 'agy-capacity-range').children.map(text), ['90D', 'All']);
  assert.equal(byId(tree, 'agy-capacity-range-default').props['aria-pressed'], true);
  press(tree, 'agy-capacity-window-5h');
  const fiveHour = openPanel(dataFor([cycle(5 / 24, { window: '5h' }), cycle(0.01, { window: '5h' })]));
  press(fiveHour.render(), 'agy-capacity-window-5h');
  const fiveTree = fiveHour.render();
  assert.deepEqual(byId(fiveTree, 'agy-capacity-range').children.map(text), ['7D', 'All']);
  const fiveLabels = find(fiveTree, node => node.props.className === 'pt-capacity-axis').map(text).slice(3);
  assert.equal(fiveLabels.length, 2);
  for (const label of fiveLabels) assert.match(label, /^\d{2}\/\d{2} \d{2}:\d{2}$/);
  for (const label of ['Weekly quota', '5-hour quota']) assert.ok(find(fiveTree, node => node.props['aria-label'] === label).length);
  const drop = byId(openPanel(dataFor([cycle(8), cycle()], [{ ...current, estimate100Usd: 90 }])).render(), 'agy-capacity-delta');
  assert.equal(text(drop), '-10.0%');
  assert.equal(drop.props['data-tone'], 'warning');
  assert.equal(byId(openPanel(dataFor([cycle(8), cycle()])).render(), 'agy-capacity-delta'), undefined);
  const states = bars(openPanel(dataFor([cycle(22), cycle(15, { quality: { ...ok, usd: 'reference' } }), cycle(8, { hasRemoteGap: true }), cycle(1)])).render());
  assert.deepEqual(states.map(node => node.props['data-state']), ['ok', 'reference', 'warning', 'ok']);
  assert.equal(states[1].props.fill, 'color-mix(in srgb, var(--muted-foreground) 34%, transparent)');
  assert.equal(states[2].props.fill, 'color-mix(in srgb, var(--warning) 78%, transparent)');
  assert.doesNotMatch(JSON.stringify(tree), /- -|NaN|Infinity/);
  assert.deepEqual(harness.changes, []);
});

test('missing USD pricing falls back to tokens and disables the cost toggle with a tooltip only', () => {
  const unpriced = { estimate100Usd: null, quality: { ...ok, usd: 'unavailable' } };
  const harness = openPanel(dataFor([cycle(8, unpriced), cycle(1, unpriced)]));
  let tree = harness.render();
  const usd = byId(tree, 'agy-capacity-metric-usd'), tokens = byId(tree, 'agy-capacity-metric-tokens');
  assert.equal(usd.props['aria-disabled'], 'true');
  assert.equal(usd.props['aria-label'], 'Estimated cost');
  assert.equal(usd.props['data-pt-tip'], 'Some models lack pricing. Cost estimates are unavailable.');
  assert.equal(tokens.props['aria-pressed'], true);
  assert.equal(tokens.props['data-pt-tip'], 'Estimated tokens');
  assert.equal(text(byId(tree, 'agy-capacity-hero')), '100% ≈50K Token');
  assert.ok(svg(tree));
  assert.equal(bars(tree).length, 2);
  assert.doesNotMatch(text(tree), /lack pricing|View tokens/);
  usd.props.onClick();
  tree = harness.render();
  assert.equal(byId(tree, 'agy-capacity-metric-tokens').props['aria-pressed'], true);
  const priced = openPanel(dataFor([cycle(8), cycle()])).render();
  assert.equal(byId(priced, 'agy-capacity-metric-usd').props['aria-disabled'], undefined);
  assert.equal(byId(priced, 'agy-capacity-metric-usd').props['aria-pressed'], true);
  assert.deepEqual(harness.changes, []);
});

test('display currencies and live repricing affect the current account in memory without settings writes', () => {
  const data = dataFor([cycle()], [current]);
  const harness = openPanel(data);
  for (const [currency, amount] of [['USD', '$120.00'], ['CNY', '¥840.00'], ['JPY', '¥18,000']]) {
    harness.settings.currency = currency;
    const rendered = text(harness.render());
    assert.ok(rendered.includes(amount));
    assert.ok(rendered.includes('+20.0%'));
    assert.ok(!rendered.includes('exchange rate'));
  }
  harness.settings.currency = 'USD';
  harness.estimates.push({ bucketId: pool.bucketId, resetTimeMs: current.resetTimeMs, estimateUsd: 77 });
  assert.ok(text(byId(harness.render(), 'agy-capacity-hero')).includes('$77.00'));
  assert.equal(byId(harness.render(), 'agy-capacity-delta'), undefined);
  Object.assign(harness.estimates[0], { estimateUsd: 120, priceBasisId: 'repriced' });
  assert.equal(byId(harness.render(), 'agy-capacity-delta'), undefined);
  press(harness.render(), 'agy-capacity-metric-tokens');
  assert.equal(text(byId(harness.render(), 'agy-capacity-delta')), '0.0%');
  press(harness.render(), 'agy-capacity-metric-usd');
  harness.estimates[0].estimateUsd = 77;
  assert.equal(current.estimate100Usd, 120);
  assert.equal(data.cycles[0].estimate100Usd, 100);
  harness.snapshots[bob] = { email: bob };
  const tree = harness.render();
  assert.equal(text(byId(tree, 'agy-capacity-account')), 'Alice');
  assert.equal(text(byId(tree, 'agy-capacity-account-1')), bob);
  byId(tree, 'agy-capacity-account-1').props.onClick();
  assert.equal(text(byId(harness.render(), 'agy-capacity-account')), 'bob');
  assert.ok(text(harness.render()).includes('$120.00'));
  assert.equal(harness.calls.length, 2);
  assert.deepEqual(harness.changes, []);
});

test('privacy covers every DOM prop; selecting accounts, distinct model buckets, windows and ranges never writes settings', () => {
  const data = dataFor([cycle(), cycle(1, { bucketId: 'other', estimate100Usd: 555 })], [current]);
  data.pools = [{ poolKey: 'claude', bucketId: 'claude-weekly' }, pool, { ...pool, bucketId: 'other' }, { poolKey: 'custom', bucketId: 'unknown' }];
  const harness = panelHarness(data, { accountPrivacyMode: true, multiAccount: true, hideClaudeQuota: true });
  harness.snapshots['offline@test.net'] = { email: 'offline@test.net', note };
  const leaks = /alice@example|bob@example|offline@test|private-account-note|Alice\b/i;
  const audit = (tree, collapsed = false) => {
    assert.doesNotMatch(JSON.stringify(tree), leaks);
    for (const [name, value] of props(tree)) {
      if (/^aria-|^title$|^data-pt-tip$|^data-testid$/.test(name)) assert.doesNotMatch(String(value), /@/, name);
    }
    if (!collapsed) assert.doesNotMatch(text(byId(tree, 'agy-capacity-account')), /@/);
  };
  let tree = harness.render();
  audit(tree, true);
  assert.doesNotMatch(JSON.stringify(tree), /claude/i);
  assert.equal(text(byId(tree, 'agy-capacity-pool-tag')), 'Gemini / gemini-weekly');
  tree = harness.open();
  audit(tree);
  assert.doesNotMatch(JSON.stringify(tree), /claude/i);
  assert.equal(text(byId(tree, 'agy-capacity-account')), 'al***');
  assert.equal(text(byId(tree, 'agy-capacity-account-0')), 'al***@example.com');
  assert.match(text(tree), /custom \/ unknown/);
  assert.ok(byId(tree, 'agy-capacity-pool').props.className.includes('pt-capacity-pick'));
  assert.ok(byId(tree, 'agy-capacity-account').props.className.includes('pt-capacity-pick'));
  assert.equal(slider(tree).props['aria-valuemax'], 2);
  harness.key('End');
  audit(harness.render());
  byId(tree, 'agy-capacity-pool-1').props.onClick();
  tree = harness.render();
  assert.equal(slider(tree).props['aria-valuemax'], 1);
  assert.equal(text(byId(tree, 'agy-capacity-hero')), '100% ≈$555.00');
  byId(tree, 'agy-capacity-account-2').props.onClick();
  tree = harness.render();
  assert.equal(harness.calls.at(-1).accountKey, 'offline@test.net');
  assert.equal(text(byId(tree, 'agy-capacity-account')), 'of***');
  for (const id of ['agy-capacity-metric-tokens', 'agy-capacity-range-all', 'agy-capacity-window-5h']) press(harness.render(), id);
  tree = harness.render();
  assert.equal(harness.calls.at(-1).window, '5h');
  audit(tree);
  press(tree, 'agy-capacity-toggle');
  audit(harness.render(), true);
  assert.deepEqual(harness.changes, []);
});

test('the floating tip opens on focus, pointer and keys with structured rows and only abnormal badges', () => {
  const data = dataFor([cycle(8, { priceBasisId: 'other' }), cycle()], [{ ...current, evidence: { usd: { segment: true } } }]);
  const harness = openPanel(data);
  const tree = harness.render();
  assert.equal(find(tree, node => node.props.tabIndex === 0).length, 1);
  assert.equal(tip(tree), undefined);
  assert.equal(find(tree, node => node.props.className === 'pt-capacity-active').length, 0);
  const rows = () => find(tip(harness.render()), node => node.props.className === 'pt-capacity-tip-row').map(row => row.children.map(text));
  const badge = () => byId(harness.render(), 'agy-capacity-tip-badge');
  slider(tree).props.onFocus();
  let rendered = harness.render();
  assert.equal(tip(rendered).props.style.transform, 'translate3d(216px, -6px, 0)');
  assert.equal(tip(rendered).props.role, 'tooltip');
  assert.equal(slider(rendered).props['aria-describedby'], tip(rendered).props.id);
  assert.match(text(find(tip(rendered), node => node.props.className === 'pt-capacity-tip-head')[0]), /^\d{2}\/\d{2} – \d{2}\/\d{2}$/);
  assert.deepEqual(rows(), [['', '$120.00'], ['', '50K Token'], ['Recorded usage', '20.0%'], ['Requests', '12']]);
  assert.equal(badge(), undefined);
  assert.match(slider(rendered).props['aria-valuetext'], /^\d{2}\/\d{2} – \d{2}\/\d{2}, \$120\.00$/);
  const highlight = find(svg(rendered), node => node.props.className === 'pt-capacity-active');
  assert.equal(highlight.length, 1);
  assert.deepEqual([highlight[0].props.x, highlight[0].props.width, highlight[0].props.height, highlight[0].props.rx], [170, 40, 116, 4]);
  assert.deepEqual(bars(rendered).map(node => node.props['data-active']), [undefined, undefined, 'true']);
  assert.equal(bars(rendered)[2].props.fill, 'color-mix(in srgb, var(--primary) 28%, transparent)');
  assert.equal(find(svg(rendered), node => node.type === 'line' && node.props.x1 === node.props.x2 && node.props.y1 === 0).length, 0);
  harness.key('ArrowLeft');
  assert.equal(text(badge()), 'Pricing changed');
  assert.match(slider(harness.render()).props['aria-valuetext'], /, \$100\.00, Pricing changed$/);
  assert.equal(bars(harness.render())[1].props.fill, 'var(--primary)');
  harness.key('Home');
  assert.equal(badge(), undefined);
  assert.equal(tip(harness.render()).props.style.transform, 'translate3d(64px, -6px, 0)');
  harness.key('ArrowRight');
  assert.equal(text(badge()), 'Pricing changed');
  harness.key('End');
  assert.equal(rows()[0][1], '$120.00');
  harness.key('Escape');
  assert.equal(tip(harness.render()), undefined);
  harness.key('Tab');
  assert.equal(tip(harness.render()), undefined);
  const pointer = clientX => ({ currentTarget: { getBoundingClientRect: () => ({ left: 10, width: 200 }) }, clientX });
  slider(harness.render()).props.onPointerMove(pointer(11));
  assert.equal(rows()[0][1], '$100.00');
  slider(harness.render()).props.onPointerMove(pointer(52));
  assert.equal(rows()[0][1], '$100.00');
  assert.equal(text(badge()), 'Pricing changed');
  slider(harness.render()).props.onPointerDown(pointer(210));
  assert.equal(rows()[0][1], '$120.00');
  slider(harness.render()).props.onFocus();
  assert.equal(rows()[0][1], '$120.00');
  slider(harness.render()).props.onPointerLeave({ currentTarget: {} });
  assert.equal(tip(harness.render()), undefined);
  slider(harness.render()).props.onPointerDown(pointer(11));
  slider(harness.render()).props.onBlur();
  assert.equal(tip(harness.render()), undefined);
  for (const node of [harness.render()]) {
    assert.doesNotMatch(JSON.stringify(node), /NaN|Infinity/);
    assert.doesNotMatch(text(node), forbidden);
    assert.doesNotMatch(text(node), / \| /);
  }
  assert.deepEqual(harness.changes, []);
});

test('abnormal cycles show exactly one badge by priority', () => {
  const cases = [
    [[cycle(15), cycle(8, { hasRemoteGap: true, pricingMode: 'promo' }), cycle(1)], 1, 'Some usage was not recorded', 'warning'],
    [[cycle(15), cycle(8, { quality: { ...ok, usd: 'reference' } }), cycle(1)], 1, 'For reference only', 'neutral'],
    [[cycle(15), cycle(8, { tierKey: 'ultra', pricingMode: 'promo' })], 1, 'Plan tier changed', 'neutral'],
    [[cycle(15), cycle(8, { sourceFlags: { ...sourceFlags, t3: true } })], 1, 'Usage sources changed', 'neutral'],
    [[cycle(15, { pricingMode: 'promo' }), cycle(8, { pricingMode: 'promo' })], 1, 'Promotional pricing', 'neutral']
  ];
  for (const [cycles, position, label, tone] of cases) {
    const harness = openPanel(dataFor(cycles));
    harness.key('Home');
    for (let step = 0; step < position; step++) harness.key('ArrowRight');
    const badges = find(tip(harness.render()), node => node.props.className === 'pt-quota-reset-badge');
    assert.equal(badges.length, 1, label);
    assert.equal(text(badges[0]), label);
    assert.equal(badges[0].props['data-tone'], tone);
    if (tone === 'warning') {
      const warning = bars(harness.render()).filter(node => node.props['data-state'] === 'warning');
      assert.equal(warning.length, 1);
      assert.equal(warning[0].props.fill, 'var(--warning)');
    }
  }
});

test('a dense 5-hour archive draws non-overlapping bars, keeps one tab stop and filters by capture date without extra RPCs', () => {
  const rows = Array.from({ length: 432 }, (_, index) => cycle((index * 5 + 1) / 24, { window: '5h' }));
  const harness = openPanel(dataFor(rows));
  press(harness.render(), 'agy-capacity-window-5h');
  let tree = harness.render();
  assert.equal(find(tree, node => node.props.tabIndex === 0).length, 1);
  assert.equal(slider(tree).props['aria-valuemax'], 34);
  assert.equal(bars(tree).length, 34);
  assert.equal(find(tree, node => node.type === 'circle').length, 0);
  harness.key('End');
  assert.equal(find(harness.render(), node => node.props['data-active'] === 'true').length, 1);
  press(harness.render(), 'agy-capacity-range-all');
  tree = harness.render();
  assert.equal(slider(tree).props['aria-valuemax'], 432);
  const drawn = bars(tree);
  assert.equal(drawn.length, 432);
  const edges = drawn.map(node => node.props.d.match(/^M([\d.]+),116 .* L([\d.]+),116 Z$/).slice(1).map(Number));
  for (let index = 0; index < edges.length; index++) {
    assert.ok(edges[index][0] < edges[index][1]);
    assert.ok(edges[index][1] <= 540.01);
    if (index) assert.ok(edges[index - 1][1] <= edges[index][0] + 0.011, `overlap at ${index}`);
  }
  const dates = find(tree, node => node.props.className === 'pt-capacity-axis').slice(3);
  assert.equal(dates.length, 2);
  assert.ok('left' in dates[0].props.style && 'right' in dates[1].props.style);
  assert.doesNotMatch(JSON.stringify(tree), /NaN|Infinity/);
  assert.equal(harness.calls.length, 2);
  assert.deepEqual(harness.changes, []);
});

test('all 13 languages render chart strings and tip labels without forbidden separators', () => {
  const source = panelsSource.split('function QuotaCapacityHistory()')[1].split('function Quotas()')[0];
  const strings = [...source.matchAll(/text\('([^']+)','([^']+)'\)/g)];
  const english = [...new Set(strings.map(([, , value]) => value))];
  const pruned = Object.keys(quotaCycleUiEntries('fr'));
  assert.equal(pruned.length, 17);
  assert.deepEqual(english.filter(value => !pruned.includes(value)).sort(), ['7d', 'Account', 'All', 'Requests']);
  for (const key of pruned) assert.ok(english.includes(key), key);
  assert.equal(SUPPORTED_LANGUAGES.length, 13);
  assert.doesNotMatch(source + read('locales/quota-cycles.mjs'), forbidden);
  for (const language of SUPPORTED_LANGUAGES) {
    const pack = getLocalePack(language);
    const entries = quotaCycleUiEntries(language);
    for (const [, chinese, value] of strings) {
      const label = pack ? pack.uiEntries[value] : language === 'en' ? value : language === 'zh-TW' ? toZhTw(chinese) : chinese;
      assert.ok(label?.trim(), `${language} ${value}`);
      assert.doesNotMatch(label, forbidden);
      if (pack && !['All', 'Requests', 'Account', '7d'].includes(value)) assert.equal(label, entries[value]);
    }
    const harness = panelHarness(dataFor([cycle(8, { pricingMode: 'promo' }), cycle(1, { pricingMode: 'promo' })], [{ ...current, pricingMode: 'promo' }]), { language });
    const collapsed = harness.render();
    const lastCycle = entries['Last cycle'] || ({ en: 'Last cycle', 'zh-CN': '上周期', 'zh-TW': '上週期' })[language];
    assert.ok(text(byId(collapsed, 'agy-capacity-prev-summary')).startsWith(lastCycle), language);
    assert.doesNotMatch(JSON.stringify(collapsed), /[·•‧・]| \| /);
    assert.match(text(harness.open()), /90D/);
    slider(harness.render()).props.onFocus();
    harness.key('Home');
    const rendered = harness.render();
    assert.doesNotMatch(text(rendered), forbidden);
    assert.doesNotMatch(JSON.stringify(rendered), /[·•‧・]| \| /);
    assert.ok(text(rendered).includes(entries['Plan quota history'] || ({ en: 'Plan quota history', 'zh-CN': '套餐额度变化', 'zh-TW': toZhTw('套餐额度变化') })[language]));
    if (pack) assert.ok(text(tip(rendered)).includes(entries['Promotional pricing']), language);
  }
});

async function nativeHarness(context) {
  const settings = { enabled: true, multiAccount: false };
  const store = { activeId: 'one', accounts: [{ id: 'one', email: alice }] };
  const document = {
    readyState: 'complete', head: { append() {} }, body: { append() {} },
    documentElement: { toggleAttribute() {}, removeAttribute() {}, hasAttribute: () => false },
    createElement: () => ({ dataset: {}, setAttribute() {}, addEventListener() {}, remove() {} }),
    addEventListener() {}, querySelectorAll: () => [], querySelector: () => null
  };
  const calls = [], requests = [];
  const replies = {
    'settings.get': settings, 'accounts.list': store, 'accounts.syncActive': store,
    dashboard: { quotaCycleRevision: 'dashboard', requests: [] },
    'quota.history': { quotaCycleRevision: 'history' },
    'quota.observe': { quotaCycleRevision: 'observation', estimates: [] }
  };
  let env;
  const adapter = { wrap() {}, installPage: () => true, capabilities: () => ({ email: alice }) };
  const runtime = vm.createContext({ document, location: { pathname: '/' }, AbortController, __agyNativeAdapter: adapter,
    __agyInitialSettings: settings, __agyAccounts: accounts, __agyPanels: value => { env = value; return { dispose() {} }; },
    React: { createElement: () => ({}) }, ReactDOM: { createRoot() { throw Error('Unexpected mount'); } }, HC() {},
    MutationObserver: class { observe() {} disconnect() {} }, setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {},
    __agyPowertoolsHost(raw) {
      const request = JSON.parse(raw);
      calls.push(request);
      const reply = data => runtime.__agyPowertoolsReceive?.(request.id, data);
      if (request.method === 'quota.cycles') requests.push({ request, reply });
      else queueMicrotask(() => reply(request.method === 'settings.set' ? Object.assign(settings, request.settings) : replies[request.method] || {}));
    }
  });
  vm.runInContext(read('native-ui.js'), runtime);
  const flush = () => new Promise(resolve => setImmediate(resolve));
  await flush();
  let disposed = false;
  const dispose = () => { if (!disposed) runtime.__agyPowertools.dispose(); disposed = true; };
  context.after(dispose);
  return { env, requests, store, adapter, calls, replies, dispose, flush };
}

test('dashboard, history and observations publish lightweight revisions without fetching unmounted charts', async context => {
  const { env, requests, adapter, flush, replies, calls } = await nativeHarness(context);
  await env.loadDashboard(false, { refreshQuota: false });
  assert.equal(env.quotaCycleRevision(), 'dashboard');
  await env.loadQuotaHistory();
  assert.equal(env.quotaCycleRevision(), 'history');
  const version = env.revision();
  await env.loadQuotaHistory();
  replies['quota.history'].quotaCycleRevision = ' ';
  await env.loadQuotaHistory();
  assert.equal(env.revision(), version);
  assert.equal(env.quotaCycleRevision(), 'history');
  adapter.service = () => ({ retrieveUserQuotaSummary: async () => ({ response: { groups: [{ displayName: 'Gemini', buckets: [{ ...pool, remainingFraction: 0.6 }] }] } }) });
  await env.loadDashboard(true);
  await flush();
  assert.ok(calls.some(request => request.method === 'quota.observe'));
  assert.equal(env.quotaCycleRevision(), 'observation');
  assert.equal(requests.length, 0);
});

test('cycles RPC deduplicates normalized identities, isolates windows and reuses unchanged data unless forced', async context => {
  const { env, requests } = await nativeHarness(context);
  assert.equal(env.loadQuotaCycles({ accountKey: '  ' }), null);
  const query = { accountKey: alice };
  const pending = env.loadQuotaCycles({ accountKey: ` ${alice.toUpperCase()} ` });
  assert.equal(env.loadQuotaCycles(query), pending);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].request.accountKey, alice);
  assert.equal(requests[0].request.window, 'weekly');
  const response = { ...dataFor([cycle()], [current]), retentionDays: 1095 };
  requests[0].reply(response);
  const entry = await pending;
  assert.equal(env.quotaCycles(query), entry);
  assert.equal(env.quotaCycles({ accountKey: bob }), null);
  assert.equal(env.quotaCycles({ ...query, window: '5h' }), null);
  const refresh = env.loadQuotaCycles(query);
  assert.equal(requests[1].request.knownRevision, 'rev');
  requests[1].reply({ unchanged: true, revision: 'new' });
  const cached = await refresh;
  for (const key of ['cycles', 'pools', 'current', 'retentionDays']) assert.equal(cached[key], entry[key]);
  assert.equal(cached.revision, 'new');
  const forced = env.loadQuotaCycles({ ...query, force: true });
  assert.equal(Object.hasOwn(requests[2].request, 'knownRevision'), false);
  requests[2].reply(dataFor());
  assert.equal((await forced).cycles.length, 0);
  const first = env.loadQuotaCycles(query), second = env.loadQuotaCycles({ accountKey: bob });
  requests[4].reply({ ...response, revision: 'bob' });
  requests[3].reply(response);
  await Promise.all([first, second]);
  assert.equal(env.quotaCycles({ accountKey: bob }).revision, 'bob');
});

test('host, active account, mode and disposal invalidate cache and reject late cycle replies', async context => {
  const { env, requests, store, replies, dispose } = await nativeHarness(context);
  const query = { accountKey: alice };
  const response = dataFor([cycle()]);
  for (const change of [
    async () => { replies['quota.history'].quotaCycleHost = 'host-a'; await env.loadQuotaHistory(); },
    async () => { replies['quota.history'].quotaCycleHost = 'host-b'; await env.loadQuotaHistory(); },
    async () => { Object.assign(store, { isRemoteSsh: true, sshHost: 'first' }); await env.loadAccounts(); },
    async () => { store.sshHost = 'second'; await env.loadAccounts(); },
    async () => { store.activeId = 'two'; await env.loadAccounts(); },
    () => env.change({ multiAccount: true }), dispose
  ]) {
    const initial = env.loadQuotaCycles(query);
    requests.at(-1).reply(response);
    assert.ok(await initial);
    const pending = env.loadQuotaCycles(query);
    const late = requests.at(-1);
    await change();
    assert.equal(env.quotaCycles(query), null);
    late.reply(response);
    assert.equal(await pending, null);
    assert.equal(env.quotaCycles(query), null);
  }
  assert.equal(env.loadQuotaCycles(query), null);
});

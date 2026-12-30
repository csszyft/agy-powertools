import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import { createSidebarMachineFilter } from '../lib/native-sidebar-machine.mjs';
import { getLocalePack } from '../lib/locales/index.mjs';
import { toZhTw } from '../lib/zh-tw.mjs';

const source = name => readFileSync(new URL('../lib/' + name, import.meta.url), 'utf8');
const ui = source('native-ui.js');
const panels = source('native-panels.js');
const between = (src, start, end) => {
  const i = src.indexOf(start), j = src.indexOf(end, i + start.length);
  assert.ok(i >= 0 && j > i, start);
  return src.slice(i, j);
};
const key = 'agy.sidebarMachineFilter';
const local = '12345678-abcd-1234-abcd-123456789abc';
const remote = 'rc~desk~chat';
const labels = vm.runInNewContext(between(ui, 'const KNOWN_LOCAL_MACHINE_LABELS', 'const buildHideLocalMachineCss') + 'readLocalMachineLabels()');

function sidebar(t, html = '') {
  const { window } = new JSDOM('<aside data-testid="sidebar">' + html + '</aside>', { url: 'https://local.test' });
  t.after(() => window.close());
  return window.document;
}

function fixture(t, { document = sidebar(t), adapter = {}, onChange } = {}) {
  let filter;
  const machines = createSidebarMachineFilter({
    document, localLabels: labels, onChange,
    adapter: { setSidebarMachineFilter: fn => { filter = fn; }, ...adapter }
  });
  machines.sync();
  t.after(() => machines.dispose());
  return { machines, filter };
}

function client(builder, overrides = {}) {
  const context = vm.createContext({
    document: { querySelector: () => null },
    __agyNativeBindings: { names: { sidebarItems: 'VWc' } }, VWc: builder, ...overrides
  });
  vm.runInContext(source('native-client.js'), context);
  return context;
}

test('headers, Fiber and rc IDs identify multiple devices while hidden local labels still match', t => {
  const document = sidebar(t, `
    <div data-testid="project-header" data-project-id="p" data-location-id="rc~desk">
      <span data-testid="project-header-machine">· Desktop</span>
    </div>
    <div data-testid="conversation-row-sidebar" data-cascade-id="second"></div>
    <div data-testid="conversation-row-sidebar" data-cascade-id="home" data-subtext="Project / this computer" hidden></div>`);
  document.documentElement.setAttribute('data-agy-hide-local-machine', '');
  const { isRemoteControlConversationId } = client(args => args).__agyNativeAdapter;
  const { machines, filter } = fixture(t, { document, adapter: {
    isRemoteControlConversationId,
    fiber: el => el.dataset.cascadeId === 'second'
      ? { return: { memoizedProps: { machineId: 'laptop', machineLabel: 'Notebook' } } } : null
  } });
  assert.deepEqual([...machines.devices], [['rc~desk', 'Desktop'], ['laptop', 'Notebook']]);
  const args = { items: [local, 'home', remote, 'second', { projectId: 'p' }, { machineLabel: 'Notebook' }] };
  const unknown = ['opaque', { machineId: 'unknown' }, { machineLabel: 'missing' }];
  for (const [id, expected] of [
    ['local', [local, 'home']], ['rc~desk', [remote, args.items[4]]], ['laptop', ['second', args.items[5]]]
  ]) {
    machines.select(id);
    assert.deepEqual(filter(args).items, expected);
    assert.deepEqual(filter({ items: unknown }).items, unknown);
    assert.deepEqual(filter({ items: ['rc~late~chat'] }).items, []);
  }
  assert.deepEqual([...machines.devices.keys()], ['rc~desk', 'laptop', 'rc~late']);
  assert.deepEqual(filter({ groups: [{ machineLabel: 'THIS COMPUTER', items: [] }] }).groups, []);
  assert.equal(machines.matches({ machineLabel: ' this computer ' }), false);
  machines.select('all');
  assert.equal(filter(args), args);
});

test('sidebarProjects array, remote pinned conversations, and filterOutput keep pinned list separated', t => {
  const store = {
    getState: () => ({
      sidebarProjects: {
        enabled: true,
        projects: [{ id: 'p-remote', name: 'RemoteProj', locationId: 'rc~desk', machineLabel: 'Desktop' }]
      },
      trajectorySummaries: {
        summaries: {
          [local]: { annotations: { pinned: true }, trajectoryMetadata: { projectId: 'p-local' } },
          [remote]: { annotations: { pinned: true }, trajectoryMetadata: { projectId: 'p-remote' } }
        }
      }
    }),
    subscribe: () => () => {}
  };
  const { machines, filter } = fixture(t, { adapter: { store: () => store } });
  assert.deepEqual([...machines.devices], [['rc~desk', 'Desktop']]);
  const built = [
    { type: 'header', id: 'h-pinned', groupId: 'pinned', label: 'Pinned' },
    { type: 'row', id: `pin-${local}`, cascadeId: local, groupId: 'pinned' },
    { type: 'row', id: `pin-${remote}`, cascadeId: remote, groupId: 'pinned' },
    { type: 'row', id: 'unknown-row', cascadeId: 'opaque', groupId: 'pinned' },
    { type: 'show-more', id: 'show-more-pinned', groupId: 'pinned' }
  ];
  machines.select('local');
  assert.deepEqual(filter.filterOutput(built).map(x => x.id), ['h-pinned', `pin-${local}`, 'unknown-row', 'show-more-pinned']);
  machines.select('rc~desk');
  assert.deepEqual(filter.filterOutput(built).map(x => x.id), ['h-pinned', `pin-${remote}`, 'unknown-row', 'show-more-pinned']);
  assert.deepEqual(filter({ pinnedTrajectories: [local, remote, 'rc~other~chat'] }).pinnedTrajectories, [remote]);
  // Orphaned pinned header + show-more drop when all rows in pinned are excluded.
  const onlyRemotePinned = [
    { type: 'header', id: 'h-pinned', groupId: 'pinned', label: 'Pinned' },
    { type: 'row', id: `pin-${remote}`, cascadeId: remote, groupId: 'pinned' },
    { type: 'show-more', id: 'show-more-pinned', groupId: 'pinned' }
  ];
  machines.select('local');
  assert.deepEqual(filter.filterOutput(onlyRemotePinned), []);
});

test('only machine refresh nudges the closest sibling clock, never project limit changes or resets', () => {
  const now = 1_798_047_904_212;
  const calls = [];
  const clock = (value, next) => ({
    memoizedState: value, next, queue: { dispatch: update => calls.push([value, update(value)]) }
  });
  const target = { memoizedState: { onlyShowFirstFewConvos: {} } };
  const fiber = {
    memoizedState: clock(now - 86400000, clock(now - 5000, target))
  };
  target.next = { memoizedState: now, next: clock(now + 10, clock(now - 250)) };
  const ctx = client(args => args, {
    Date: { now: () => now }, document: { querySelector: () => ({ __reactFiber$test: fiber }) }
  });
  const adapter = ctx.__agyNativeAdapter;
  adapter.setSidebarProjectLimit(1);
  adapter.setSidebarProjectLimit(2);
  assert.deepEqual(calls, []);
  adapter.setSidebarMachineFilter(args => args);
  adapter.setSidebarProjectLimit(0);
  assert.deepEqual(calls, [[now + 10, now + 11]]);
  fiber.memoizedState = clock(now, null);
  adapter.setSidebarMachineFilter(args => args);
  fiber.memoizedState = target;
  target.next = clock(1_577_836_799_999, clock(now + 600001));
  adapter.setSidebarMachineFilter(args => args);
  assert.equal(calls.length, 1);
  // Real Antigravity 2.43.0 sidebar clocks can stay idle >10 min (e.g. >1 hour).
  target.next = clock(now - 3820000, clock(now - 3845000));
  adapter.setSidebarMachineFilter(args => args);
  assert.deepEqual(calls[1], [now - 3820000, now]);
});

test('local mode discovers remote IDs from top-level and grouped inputs and upgrades labels by ID', t => {
  let notify, summaries;
  const store = {
    getState: () => ({ trajectorySummaries: { summaries } }),
    subscribe(fn) { notify = fn; }
  };
  const { machines, filter } = fixture(t, { adapter: { store: () => store } });
  machines.select('local');
  const args = { pinned: [remote, local], groups: [{ id: 'p', items: ['rc~mobile~a', local] }] };
  assert.deepEqual(filter(args), { pinned: [local], groups: [{ id: 'p', items: [local] }] });
  assert.deepEqual([...machines.devices.keys()], ['rc~mobile', 'rc~desk']);
  summaries = new Proxy({
    [remote]: { machineLabel: 'Desktop', trajectoryMetadata: { machineLabel: 'Old' } },
    'rc~mobile~a': { trajectoryMetadata: { machineLabel: 'Phone' } }
  }, { ownKeys() { assert.fail('must not scan summaries'); } });
  notify();
  filter(args);
  assert.deepEqual([...machines.devices], [['rc~mobile', 'Phone'], ['rc~desk', 'Desktop']]);
  machines.select('rc~desk');
  assert.deepEqual(filter(args).pinned, [remote]);
});

test('valid rc IDs take precedence over unknown and incorrect local ownership', t => {
  const { machines, filter } = fixture(t);
  const items = [{ id: remote, locationId: 'unknown' }, { cascadeId: remote, machineId: 'local' }];
  machines.select('local');
  assert.deepEqual(filter({ items }).items, []);
  assert.equal(machines.matches({ locationId: 'unknown', machineId: 'away' }), false);
  assert.equal(machines.matches({ id: 'rc~broken', machineId: 'local' }), true);
  machines.select('rc~desk');
  assert.equal(machines.selected, 'rc~desk');
  assert.deepEqual(filter({ items: [...items, local] }).items, items);
});

test('dynamic field names and order participate in projection caching', t => {
  const { machines, filter } = fixture(t);
  machines.select('local');
  const list = [local, remote], other = [remote];
  assert.deepEqual(filter({ favoriteChats: list }), { favoriteChats: [local] });
  assert.deepEqual(filter({ pinnedChats: list }), { pinnedChats: [local] });
  filter({ pinnedChats: list, favoriteChats: other });
  assert.deepEqual(filter({ favoriteChats: list, pinnedChats: other }), { favoriteChats: [local], pinnedChats: [] });
});

test('case-insensitive duplicate labels stay ambiguous', t => {
  const { filter, machines } = fixture(t);
  filter({ items: [{ machineId: 'a', machineLabel: 'Box' }, { machineId: 'b', machineLabel: 'BOX' }] });
  machines.select('local');
  assert.ok(machines.matches({ machineLabel: 'Box' }));
});

test('native hook filters before virtual rows and project limits, including pinned, empty and flat lists', t => {
  let received;
  function builder(args) {
    received = args;
    if (args.groupBy === 'none') return args.items;
    return args.groups.flatMap(g => [
      { type: 'header', id: g.id },
      ...g.items.map(id => ({ type: 'row', groupId: g.id, id, isIndented: true }))
    ]);
  }
  const ctx = client(builder);
  const adapter = ctx.__agyNativeAdapter;
  const { machines } = fixture(t, { adapter: { setSidebarMachineFilter: adapter.setSidebarMachineFilter } });
  machines.select('local');
  const away = { machineId: 'away' };
  const items = [away, local, 'unknown', 'other'];
  const groups = [
    { id: 'empty', machineId: 'local', items: [] },
    { id: 'away', machineId: 'away', items: [] },
    { id: 'gone', items: [away] },
    { id: 'pinned', items: [away, local] },
    { id: 'p', items }
  ];
  const args = { groupBy: 'project', groups, pinnedConversations: items };
  ctx.VWc(args);
  assert.deepEqual(received.groups.map(g => g.id), ['empty', 'pinned', 'p']);
  assert.deepEqual(received.groups[2].items, items.slice(1));
  assert.deepEqual(received.pinnedConversations, items.slice(1));
  adapter.setSidebarProjectLimit(2);
  const result = ctx.VWc(args);
  assert.deepEqual(Array.from(result.filter(r => r.type === 'row'), r => r.id), [local, local, 'unknown']);
  assert.equal(result.at(-1).type, 'show-more');
  assert.equal(result.at(-1).label, 'See all (3)');
  assert.equal(items.length, 4);
  assert.deepEqual(ctx.VWc({ groupBy: 'none', items }), items.slice(1));
  assert.equal(ctx.VWc({ groups: [{ id: 'pinned', items: [away] }] }).length, 0);
  machines.dispose();
  assert.equal(ctx.VWc(args).at(-1).label, 'See all (4)');
  adapter.setSidebarProjectLimit(0);
  assert.equal(ctx.VWc, builder);
});

test('output-only filtering drops orphan project controls, preserves empty groups and fixes See all', t => {
  const header = (groupId, type = 'header') => ({ type, groupId });
  const row = (groupId, cascadeId) => ({ type: 'row', groupId, cascadeId, isIndented: true });
  const built = [
    header('empty'), header('empty', 'show-more'),
    header('gone'), header('gone', 'section-header'), row('gone', remote), header('gone', 'show-more'),
    header('one'), row('one', local), row('one', remote), header('one', 'show-more'),
    header('two'), row('two', local), row('two', remote), row('two', 'other')
  ];
  const ctx = client(() => built);
  const adapter = ctx.__agyNativeAdapter;
  const { machines } = fixture(t, { adapter: { setSidebarMachineFilter: adapter.setSidebarMachineFilter } });
  machines.select('local');
  // The host resolves opaque input IDs into real conversation IDs only in its output.
  const groups = ['empty', 'gone', 'one', 'two'].map((id, i) => ({ id, items: ['a', 'b', 'c'].slice(0, i) }));
  const args = { groupBy: 'project', groups };
  const visible = ctx.VWc(args);
  assert.deepEqual(visible.slice(0, 2), built.slice(0, 2));
  assert.ok(!visible.some(item => item.groupId === 'gone'));
  adapter.setSidebarProjectLimit(1);
  const limited = ctx.VWc(args);
  assert.deepEqual(Array.from(limited, item => item.groupId), ['empty', 'one', 'one', 'two', 'two', 'two']);
  assert.equal(limited.at(-1).label, 'See all (2)');
  assert.deepEqual(Array.from(ctx.VWc({ ...args, onlyShowFirstFewConvos: { one: false, two: false } }))
    .filter(item => item.type === 'show-more').map(item => item.label), ['See less']);
});

test('selection stays local and survives late remote discovery', t => {
  const document = sidebar(t);
  const storage = document.defaultView.localStorage;
  storage.setItem(key, 'desk');
  const { machines, filter } = fixture(t, { document });
  const args = { items: [local, 'opaque'] };
  assert.equal(filter(args), args);
  assert.equal(storage.getItem(key), 'desk');
  assert.deepEqual(filter({ items: [...args.items, { machineId: 'desk' }] }).items, ['opaque', { machineId: 'desk' }]);
  assert.equal(machines.selected, 'desk');
  machines.select('local');
  assert.equal(storage.length, 1);
  assert.equal(storage.getItem(key), 'local');
  assert.equal(fixture(t).machines.selected, 'all');
});

test('malformed storage and blocked reads or writes do not break filtering', t => {
  for (const value of ['{bad}', 'unknown', 'x'.repeat(257)]) {
    const document = sidebar(t);
    document.defaultView.localStorage.setItem(key, value);
    assert.equal(fixture(t, { document }).machines.selected, 'all');
  }
  const document = sidebar(t);
  Object.defineProperty(document.defaultView, 'localStorage', { get() { throw Error('blocked'); } });
  const { machines } = fixture(t, { document });
  assert.equal(machines.selected, 'all');
  machines.select('local');
  assert.equal(machines.matches({ machineId: 'away' }), false);
});

test('same references and revision skip scans, selection changes invalidate the projection', t => {
  const { machines, filter } = fixture(t);
  let reads = 0;
  const items = [{ get machineId() { reads++; return 'desk'; } }, local];
  machines.select('local');
  const projected = filter({ items }).items;
  const count = reads;
  assert.ok(count > 0);
  const again = filter({ items, offset: 10 });
  assert.equal(again.items, projected);
  assert.equal(again.offset, 10);
  assert.equal(reads, count);
  machines.select('desk');
  assert.equal(filter({ items }).items[0], items[0]);
  assert.ok(reads > count);
});

const h = (type, props, ...children) => ({ type, props, children });
function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return tree?.children ? [tree, ...nodes(tree.children)] : [];
}

test('running group counts only visible active rows without mutating the native running list', t => {
  const document = sidebar(t);
  const { machines, filter } = fixture(t, { document });
  filter({ groups: [{ id: 'p', machineId: 'desk', items: ['work'] }] });
  const context = vm.createContext({ document, React: { createElement: h }, setTimeout, clearTimeout });
  vm.runInContext(source('native-sidebar-monitor.js'), context);
  const running = [local, 'work', 'opaque'].map(id => ({ id, title: id, status: 'running' }));
  const monitor = context.__agySidebarMonitor({
    document, adapter: { runningConversations: () => running },
    machineFilter: () => machines, options: () => ({ enabled: true, sidebarRunningGroup: true })
  });
  t.after(() => monitor.dispose());
  for (const [id, expected] of [['local', [local, 'opaque']], ['desk', ['work', 'opaque']], ['all', [local, 'work', 'opaque']]]) {
    machines.select(id);
    const tree = nodes(monitor.RunningGroup());
    const rows = tree.filter(n => n.props?.['data-testid'] === 'agy-sidebar-running-item');
    assert.deepEqual(rows.map(n => n.props['data-conversation-id']).sort(), expected.sort());
    assert.equal(tree.find(n => n.props?.['data-testid'] === 'agy-sidebar-running-count').children[0], String(expected.length));
    assert.equal(monitor.getRunningItems().length, 3);
  }
});

test('clear read dismisses only the selected device’s retained parents and side questions', async t => {
  const document = sidebar(t);
  const { machines, filter } = fixture(t, { document });
  filter({ items: [local, remote] });
  const context = vm.createContext({ document, React: { createElement: h }, setTimeout, clearTimeout });
  vm.runInContext(source('native-sidebar-monitor.js'), context);
  let running = [local, remote].map(id => ({
    id, title: id, status: 'running', sideQuestions: [{ id: 'sq-' + id, title: id, status: 'running' }]
  }));
  const monitor = context.__agySidebarMonitor({
    document, adapter: { runningConversations: () => running },
    machineFilter: () => machines,
    options: () => ({ enabled: true, sidebarRunningGroup: true, sidebarRunningGroupKeepRead: true })
  });
  t.after(() => monitor.dispose());
  const find = id => nodes(monitor.RunningGroup()).filter(n => n.props?.['data-testid'] === id);
  const side = () => find('agy-sidebar-running-side-question');
  const clear = () => find('agy-sidebar-running-clear-read')[0].props.onClick({});
  assert.equal(side().length, 2);
  running = running.map(item => ({ ...item, sideQuestions: [] }));
  for (const row of side()) await row.props.onClick({ button: 0 });
  for (const id of [local, remote]) assert.equal(monitor.noteViewedFinished(id), true);
  running = [];
  assert.deepEqual(side().map(n => n.props['data-status']), ['read', 'read']);
  machines.select('local');
  assert.equal(side().length, 1);
  clear();
  assert.equal(monitor.RunningGroup(), null);
  machines.select('all');
  const remaining = monitor.getGroupItems();
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].id, remote);
  assert.equal(remaining[0].status, 'read');
  assert.ok(!remaining[0].carrierOnly);
  assert.deepEqual(side().map(n => n.props['data-side-question-id']), ['sq-' + remote]);
  clear();
  assert.equal(monitor.RunningGroup(), null);
});

test('clear read preserves hidden viewed, unread and pending finish transitions', t => {
  const document = sidebar(t);
  const { machines, filter } = fixture(t, { document });
  const pending = 'rc~desk~pending', viewed = 'rc~desk~viewed';
  filter({ items: [local, remote, pending, viewed] });
  const context = vm.createContext({ document, React: { createElement: h }, setTimeout, clearTimeout });
  vm.runInContext(source('native-sidebar-monitor.js'), context);
  const summaries = {};
  let running = [pending, viewed].map(id => ({ id, status: 'running' }));
  let unread = [{ id: remote, status: 'unread' }];
  const monitor = context.__agySidebarMonitor({
    document, currentId: () => pending, isWindowFocused: () => true,
    adapter: {
      runningConversations: () => running, unreadConversations: () => unread,
      store: () => ({ getState: () => ({ trajectorySummaries: { summaries } }) })
    },
    machineFilter: () => machines,
    options: () => ({ enabled: true, sidebarRunningGroup: true, sidebarRunningGroupKeepRead: true, sidebarRunningGroupKeepUnread: true })
  });
  t.after(() => monitor.dispose());
  nodes(monitor.RunningGroup()).find(n => n.props?.['data-conversation-id'] === remote).props.onClick({ button: 0 });
  running = running.slice(1);
  monitor.noteViewedFinished(viewed);
  monitor.noteViewedFinished(local);
  machines.select('local');
  nodes(monitor.RunningGroup()).find(n => n.props?.['data-testid'] === 'agy-sidebar-running-clear-read').props.onClick({});
  summaries[pending] = { status: 1 };
  running = [];
  unread = [];
  machines.select('all');
  const retained = monitor.getGroupItems();
  assert.deepEqual(Array.from(retained, item => item.id).sort(), [remote, pending, viewed].sort());
  assert.ok(retained.every(item => item.status === 'read'));
});

function switcherHost(t, overrides = {}) {
  const document = sidebar(t, '<div class="flex"><div><button data-testid="settings-button"></button></div></div>');
  const options = { enabled: true, sidebarMachineSwitcher: true, language: 'en' };
  const roots = new Map(), subscriptions = new Set();
  const store = { getState: () => ({}), subscribe(fn) { subscriptions.add(fn); return () => subscriptions.delete(fn); } };
  let hook, open = false, renders = 0, notifications = 0;
  const adapter = {
    store: () => store, wrap: tree => tree,
    canFilterSidebarItems: () => true,
    setSidebarMachineFilter: fn => { hook = fn; }, ...overrides
  };
  // Run the native mount paths and panel against a minimal React/popover host.
  const context = vm.createContext({
    document, options, roots, adapter, h, createSidebarMachineFilter, localMachineLabels: labels,
    sidebarMonitor: { machineChanged() { notifications++; } }, switcherActive: true, Boundary: null,
    HC: 'popover', IC: 'trigger', JC: 'content', icon: () => null, text: (_, en) => en,
    R: { useSyncExternalStore: (_, snapshot) => snapshot(), useState: () => [open, value => { open = value; }] },
    ReactDOM: { createRoot: () => ({ render(tree) { this.tree = tree; renders++; }, unmount() { this.tree = null; } }) }
  });
  vm.runInContext([
    between(panels, 'function SidebarMachineSwitcher(', 'function AccountSwitcher('),
    'const panels = { SidebarMachineSwitcher, AccountSwitcher: () => null }; let sidebarMachines = null;',
    between(ui, 'const overviewCardKinds = ', 'function updateOverviewLimit('),
    between(ui, 'function isHorizontalSidebarRow(', 'function resolveBeforeAfterAnchor('),
    'function redraw() {',
    between(ui, 'const settingsBtn = options.enabled', 'sidebarMonitor?.sync?.();'),
    between(ui, 'if (sidebarMachines && settingsBtn', 'const authScreen = options.multiAccount'),
    '}'
  ].join('\n'), context);
  return { context, document, roots, subscriptions, options,
    get hook() { return hook; }, get renders() { return renders; }, get notifications() { return notifications; } };
}

test('switcher mounts once above settings, coexists with account, closes and detaches on toggle', async t => {
  const host = switcherHost(t);
  const { context, document, roots, subscriptions, options } = host;
  context.redraw();
  context.redraw();
  assert.equal(host.renders, 2);
  assert.equal(subscriptions.size, 1);
  const mount = roots.get('sidebar-machine-switcher').mount;
  assert.equal(mount.nextElementSibling, document.querySelector('.flex'));
  assert.equal(document.querySelector('button').previousElementSibling.dataset.agyPowertoolsRoot, 'account-switcher');
  const root = roots.get('sidebar-machine-switcher').root;
  const panel = () => root.tree.type(root.tree.props);
  const machines = root.tree.props.machines;
  for (const event of ['onEscapeKeyDown', 'onPointerDownOutside']) {
    panel().props.onOpenChange(true);
    assert.equal(panel().children[0].children[0].props['aria-expanded'], true);
    panel().children[1].props[event]();
    assert.equal(panel().props.open, false);
  }
  panel().props.onOpenChange(true);
  panel().children[1].children[1].children[1].props.onClick();
  assert.equal(machines.selected, 'local');
  assert.equal(panel().props.open, false);
  options.sidebarMachineSwitcher = false;
  context.redraw();
  assert.equal(mount.isConnected, false);
  assert.equal(root.tree, null);
  assert.equal(roots.size, 1);
  assert.equal(subscriptions.size, 0);
  assert.equal(host.hook, null);
  const before = host.notifications;
  document.querySelector('aside').insertAdjacentHTML('beforeend', '<div data-testid="project-header" data-location-id="late"></div>');
  await Promise.resolve();
  assert.equal(machines.devices.size, 0);
  assert.equal(host.notifications, before);
  options.sidebarMachineSwitcher = true;
  context.redraw();
  machines.dispose();
  machines.select('all');
  machines.sync();
  assert.equal(typeof host.hook, 'function');
  assert.equal(subscriptions.size, 1);
  options.sidebarMachineSwitcher = false;
  context.redraw();
  assert.equal(subscriptions.size, 0);
});

test('missing sidebarItems disables both views and clock refresh until a later sync recovers', t => {
  const names = {};
  let ticks = 0;
  const nav = { __reactFiber$test: { memoizedState: {
    memoizedState: { onlyShowFirstFewConvos: {} },
    next: { memoizedState: Date.now(), queue: { dispatch() { ticks++; } } }
  } } };
  const ctx = client(args => args.items, {
    __agyNativeBindings: { names }, document: { querySelector: () => nav }
  });
  const { canFilterSidebarItems, setSidebarMachineFilter } = ctx.__agyNativeAdapter;
  const { context, document, roots, subscriptions } = switcherHost(t, { canFilterSidebarItems, setSidebarMachineFilter });
  document.defaultView.localStorage.setItem(key, 'local');
  const running = [local, remote].map(id => ({ id, title: id, status: 'running' }));
  vm.runInContext(source('native-sidebar-monitor.js'), context);
  const monitor = context.__agySidebarMonitor({
    document, adapter: { canFilterSidebarItems, runningConversations: () => running },
    machineFilter: vm.runInContext('() => sidebarMachines', context),
    options: () => ({ enabled: true, sidebarRunningGroup: true })
  });
  t.after(() => monitor.dispose());
  const check = available => {
    context.redraw();
    assert.equal(canFilterSidebarItems(), available);
    assert.equal(roots.has('sidebar-machine-switcher'), available);
    assert.equal(subscriptions.size, Number(available));
    assert.equal(monitor.getGroupItems().length, available ? 1 : 2);
  };
  check(false);
  ctx.VWc = undefined;
  names.sidebarItems = 'VWc';
  setSidebarMachineFilter(args => args);
  check(false);
  assert.equal(ticks, 0);
  ctx.VWc = args => args.items;
  check(true);
  assert.deepEqual(ctx.VWc({ items: [local, remote] }), [local]);
  assert.equal(ticks, 1);
  ctx.VWc = undefined;
  assert.equal(monitor.getGroupItems().length, 2);
  check(false);
  assert.equal(ticks, 1);
  ctx.VWc = args => args.items.slice().reverse();
  check(true);
  assert.deepEqual(ctx.VWc({ items: [local, remote, 'other'] }), ['other', local]);
  context.options.sidebarMachineSwitcher = false;
  context.redraw();
});

test('duplicate names get distinct short IDs in the menu, trigger and accessible label only', t => {
  const host = switcherHost(t);
  host.context.redraw();
  const root = host.roots.get('sidebar-machine-switcher').root;
  const panel = () => root.tree.type(root.tree.props);
  const machines = root.tree.props.machines;
  host.hook({ items: [
    { machineId: 'rc~firstabcd', machineLabel: ' Desktop ' },
    { machineId: 'rc~second1234', machineLabel: 'desktop' },
    { machineId: 'rc~third5678', machineLabel: 'Notebook' }
  ] });
  const menu = panel().children[1].children[1].children.filter(node => node?.props?.role === 'option');
  assert.deepEqual(menu.map(button => button.children[1].children[0]),
    ['All devices', 'This device', 'Desktop (abcd)', 'desktop (1234)', 'Notebook']);
  menu[2].props.onClick();
  const trigger = () => panel().children[0].children[0];
  assert.equal(trigger().children[1].children[0], 'Desktop (abcd)');
  assert.equal(trigger().props['aria-label'], 'Sidebar device switcher — Desktop (abcd)');
  assert.equal(trigger().props['data-filtered'], 'true');
  machines.select('rc~third5678');
  assert.equal(trigger().props['aria-label'], 'Sidebar device switcher — Notebook');
  host.options.sidebarMachineSwitcher = false;
  host.context.redraw();
});

test('all five panel strings resolve across 13 languages', () => {
  const pairs = [
    ['全部设备', 'All devices'], ['本机', 'This device'], ['侧栏设备切换器', 'Sidebar device switcher'], ['按设备筛选', 'Filter by device'],
    ['按设备筛选侧栏项目、会话、置顶和进行中分组。选择仅保存在本机。', 'Filter sidebar projects, conversations, pinned and running chats by device. The selection is saved only on this device.']
  ];
  for (const [zh, en] of pairs) {
    assert.ok(panels.includes("text('" + zh + "','" + en + "')"));
    assert.ok(toZhTw(zh).trim());
    assert.notEqual(toZhTw(zh), zh);
    for (const lang of ['fr', 'ja', 'ko', 'de', 'es', 'ru', 'vi', 'pt-BR', 'tr', 'th']) {
      const value = getLocalePack(lang)?.uiEntries?.[en];
      assert.ok(value?.trim() && value !== en, lang + ' / ' + en);
    }
  }
});

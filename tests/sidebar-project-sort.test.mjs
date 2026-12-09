import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProjectCatalogSignature,
  compareSidebarProjects,
  computeNaturalProjectOrder,
  installSidebarSortMenu,
  isSidecarSidebarProject,
  normalizeSidebarProjectSortDirection,
  parseLeadingProjectNumber
} from '../lib/native-sidebar-sort.mjs';
import { DEFAULT_SETTINGS, normalizeSettings } from '../lib/settings.mjs';
import { getLocalePack } from '../lib/locales/index.mjs';
import { toZhTw } from '../lib/zh-tw.mjs';

test('Issue #490: parseLeadingProjectNumber handles ASCII, fullwidth, and large numeric prefixes', () => {
  assert.equal(parseLeadingProjectNumber('0-个人事务｜日常')?.value, 0n);
  assert.equal(parseLeadingProjectNumber('1-校区运营')?.value, 1n);
  assert.equal(parseLeadingProjectNumber('10-财务')?.value, 10n);
  assert.equal(parseLeadingProjectNumber('  ０２显示器数据库')?.value, 2n);
  assert.equal(parseLeadingProjectNumber('Desktop'), null);
  assert.equal(parseLeadingProjectNumber('agy-powertools'), null);
  assert.equal(normalizeSidebarProjectSortDirection('desc'), 'desc');
  assert.equal(normalizeSidebarProjectSortDirection('invalid'), 'asc');
});

test('Issue #490: computeNaturalProjectOrder supports ascending and descending with sidecars always last', () => {
  const projects = [
    { project: { id: 'p-10', name: '10-总务｜报销' } },
    { project: { id: 'p-sidecar-1', name: '0-agy-powertools/inspector', sidecar: { sidecarId: 'agy-powertools/inspector' } } },
    { project: { id: 'p-desktop', name: 'Desktop' } },
    { project: { id: 'p-2', name: '2-教学｜课程' } },
    { project: { id: 'p-agy', name: 'agy-powertools' } },
    { project: { id: 'p-0', name: '0-个人事务｜待办' } },
    { project: { id: 'p-1b', name: '1-校区运营｜招生' } },
    { project: { id: 'p-1a', name: '1-校区运营｜排课' } },
    { project: { id: 'p-sidecar-2', name: 'codex-bridge', sidecar: { sidecarId: 'codex-bridge' } } },
    { project: { id: 'outside-of-project', name: 'Outside of Project' } },
    { project: { id: 'p-coord', name: '0-coord', coordinator: true } }
  ];

  const asc = computeNaturalProjectOrder(projects, {
    existingOrder: JSON.stringify(['p-unknown-remote', 'p-10']),
    pinnedIds: JSON.stringify(['p-10', 'p-desktop', 'p-2']),
    locale: 'zh-CN',
    direction: 'asc'
  });

  assert.equal(asc.direction, 'asc');
  assert.equal(asc.sortedCount, 9);
  assert.equal(asc.orderChanged, true);
  assert.equal(asc.pinnedChanged, true);
  assert.deepEqual(asc.nextOrder, [
    'p-0',
    'p-1a',
    'p-1b',
    'p-2',
    'p-10',
    'p-agy',
    'p-desktop',
    'p-unknown-remote',
    'p-sidecar-1',
    'p-sidecar-2'
  ]);
  assert.deepEqual(asc.nextPinned, ['p-2', 'p-10', 'p-desktop']);

  const desc = computeNaturalProjectOrder(projects, {
    existingOrder: asc.nextOrder,
    pinnedIds: asc.nextPinned,
    locale: 'zh-CN',
    direction: 'desc'
  });

  assert.equal(desc.direction, 'desc');
  assert.equal(desc.orderChanged, true);
  assert.deepEqual(desc.nextOrder, [
    'p-10',
    'p-2',
    'p-1b',
    'p-1a',
    'p-0',
    'p-desktop',
    'p-agy',
    'p-unknown-remote',
    'p-sidecar-2',
    'p-sidecar-1'
  ]);
  assert.deepEqual(desc.nextPinned, ['p-10', 'p-2', 'p-desktop']);
});

test('Issue #490: computeNaturalProjectOrder leaves single pinned item unchanged and reports idempotence', () => {
  const projects = [
    { id: 'a', name: '01VPS' },
    { id: 'b', name: '02显示器数据库' },
    { id: 'c', name: 'MarkReel' }
  ];
  const first = computeNaturalProjectOrder(projects, {
    existingOrder: ['a', 'b', 'c'],
    pinnedIds: ['b'],
    direction: 'asc'
  });
  assert.equal(first.orderChanged, false);
  assert.equal(first.pinnedChanged, false);
  assert.deepEqual(first.nextOrder, ['a', 'b', 'c']);
  assert.deepEqual(first.nextPinned, ['b']);
});

test('Issue #490: isSidecarSidebarProject and buildProjectCatalogSignature detect sidecars and catalog edits', () => {
  assert.equal(isSidecarSidebarProject({ project: { id: 'x', name: 'codex-bridge', sidecar: { sidecarId: 'codex-bridge' } } }), true);
  assert.equal(isSidecarSidebarProject({ project: { id: 'outside-of-project', name: 'Outside of Project' } }), true);
  assert.equal(isSidecarSidebarProject({ project: { id: 'y', name: '01VPS' } }), false);
  assert.ok(compareSidebarProjects({ id: 'a', name: '2-foo' }, { id: 'b', name: '10-foo' }, { direction: 'asc' }) < 0);
  assert.ok(compareSidebarProjects({ id: 'a', name: '2-foo' }, { id: 'b', name: '10-foo' }, { direction: 'desc' }) > 0);

  const sig1 = buildProjectCatalogSignature([{ id: 'b', name: '2-b' }, { id: 'a', name: '1-a' }]);
  const sig2 = buildProjectCatalogSignature([{ id: 'a', name: '1-a' }, { id: 'b', name: '2-b' }]);
  const sig3 = buildProjectCatalogSignature([{ id: 'a', name: '1-a' }, { id: 'b', name: '3-b' }]);
  assert.equal(sig1, sig2);
  assert.notEqual(sig1, sig3);
});

test('Issue #490: installSidebarSortMenu toggles ascending and descending with arrow badge, closes via Base-UI fiber, and cleans up', () => {
  const createEl = tag => {
    const attrs = new Map();
    const listeners = new Map();
    const children = [];
    const el = {
      tagName: tag.toUpperCase(),
      nodeType: 1,
      className: '',
      textContent: '',
      style: {},
      children,
      parentNode: null,
      get firstChild() { return children[0] || null; },
      get nextSibling() {
        if (!this.parentNode) return null;
        const idx = this.parentNode.children.indexOf(this);
        return idx >= 0 ? (this.parentNode.children[idx + 1] || null) : null;
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      removeAttribute(k) { attrs.delete(k); },
      appendChild(child) {
        child.parentNode = el;
        children.push(child);
        return child;
      },
      insertBefore(child, ref) {
        child.parentNode = el;
        const idx = children.indexOf(ref);
        if (idx === -1) children.push(child);
        else children.splice(idx, 0, child);
        return child;
      },
      remove() {
        if (!this.parentNode) return;
        const idx = this.parentNode.children.indexOf(this);
        if (idx >= 0) this.parentNode.children.splice(idx, 1);
        this.parentNode = null;
      },
      addEventListener(type, fn) {
        const list = listeners.get(type) || [];
        list.push(fn);
        listeners.set(type, list);
      },
      dispatchEvent(ev) {
        for (const fn of listeners.get(ev.type) || []) fn(ev);
      },
      querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        const attrMatch = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(sel);
        const out = [];
        const walk = node => {
          for (const child of node.children || []) {
            if (attrMatch) {
              const val = child.getAttribute(attrMatch[1]);
              if (attrMatch[2] === undefined ? val !== null : val === attrMatch[2]) out.push(child);
            }
            walk(child);
          }
        };
        walk(el);
        return out;
      }
    };
    return el;
  };

  const body = createEl('body');
  const menu = createEl('div');
  menu.setAttribute('data-testid', 'customize-sidebar-menu');
  const sortBy = createEl('div');
  sortBy.setAttribute('data-testid', 'filter-sort-by');
  sortBy.className = 'flex items-center px-2 py-1.5 rounded-md';
  const archived = createEl('div');
  archived.setAttribute('data-testid', 'customize-archived-only');
  menu.appendChild(sortBy);
  menu.appendChild(archived);
  body.appendChild(menu);

  const doc = {
    body,
    documentElement: body,
    createElement: createEl,
    createElementNS: (_ns, tag) => createEl(tag),
    querySelector: sel => body.querySelector(sel),
    querySelectorAll: sel => body.querySelectorAll(sel)
  };

  let enabled = true;
  let activeDirection = '';
  const calledDirs = [];
  let closeCount = 0;
  const notices = [];
  const ac = new AbortController();

  const ctrl = installSidebarSortMenu(doc, {
    enabled: () => enabled,
    text: (zh, _en) => zh,
    getState: () => ({ activeDirection }),
    sortProjects: ({ direction }) => {
      calledDirs.push(direction);
      activeDirection = direction;
      return { ok: true, sortedCount: 12, changed: true, direction };
    },
    fiberOf: () => ({ memoizedProps: { value: { store: { setOpen: v => { if (v === false) closeCount++; } } } } }),
    notify: payload => notices.push(payload),
    signal: ac.signal
  });

  const injected = menu.querySelector('[data-testid="agy-customize-sort-projects-by-name"]');
  assert.ok(injected, 'menu item should be injected right after Sort By');
  assert.equal(menu.children[1], injected);
  const badge = injected.querySelector('[data-agy-sort-badge]');
  assert.equal(badge.getAttribute('data-sort-dir'), 'none');

  // First click -> Ascending
  injected.dispatchEvent({ type: 'click', preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(calledDirs, ['asc']);
  assert.equal(closeCount, 1);
  assert.match(notices[0].message, /正序/);
  ctrl.sync();
  assert.equal(badge.getAttribute('data-sort-dir'), 'asc');
  assert.equal(badge.children.length, 1);
  assert.equal(badge.children[0].tagName, 'SVG');
  assert.equal(badge.children[0].style.transform, 'none');

  // Second click -> Descending (same sort icon flipped vertically)
  injected.dispatchEvent({ type: 'click', preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(calledDirs, ['asc', 'desc']);
  assert.equal(closeCount, 2);
  assert.match(notices[1].message, /倒序/);
  ctrl.sync();
  assert.equal(badge.getAttribute('data-sort-dir'), 'desc');
  assert.equal(badge.children.length, 1);
  assert.equal(badge.children[0].style.transform, 'scaleY(-1)');

  // Third click -> back to Ascending
  injected.dispatchEvent({ type: 'click', preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(calledDirs, ['asc', 'desc', 'asc']);

  enabled = false;
  ctrl.sync();
  assert.equal(menu.querySelector('[data-testid="agy-customize-sort-projects-by-name"]'), null);
  ac.abort();
});

test('Issue #490: sidebarProjectSortDir setting and all 13 locales are wired without forbidden middle dots', () => {
  assert.equal(DEFAULT_SETTINGS.sidebarProjectSortDir, '');
  assert.equal(normalizeSettings({ sidebarProjectSortDir: 'asc' }).sidebarProjectSortDir, 'asc');
  assert.equal(normalizeSettings({ sidebarProjectSortDir: 'desc' }).sidebarProjectSortDir, 'desc');
  assert.equal(normalizeSettings({ sidebarProjectSortDir: 'invalid' }).sidebarProjectSortDir, '');

  const keys = [
    'Sort projects by name',
    'Sort numbered projects naturally with unnumbered and plugin projects last. New or renamed projects auto-file into place, and you can still drag to fine-tune.',
    'Sort now',
    'Ascending',
    'Descending',
    'Sort Projects by Name',
    'Sorted {count} projects by name (ascending)',
    'Sorted {count} projects by name (descending)',
    'No sortable projects found',
    'Unable to access sidebar project order'
  ];
  for (const lang of ['fr', 'ja', 'ko', 'de', 'es', 'ru', 'vi', 'pt-BR', 'tr', 'th']) {
    const pack = getLocalePack(lang);
    for (const key of keys) {
      const value = pack?.uiEntries?.[key];
      assert.equal(typeof value, 'string', `missing ${lang} translation for ${key}`);
      assert.ok(value.length > 0, `empty ${lang} translation for ${key}`);
      assert.doesNotMatch(value, /[·•‧・]/, `forbidden middle dot in ${lang}: ${value}`);
    }
  }
  assert.equal(toZhTw('侧栏项目按名称排序'), '側欄專案依名稱排序');
});

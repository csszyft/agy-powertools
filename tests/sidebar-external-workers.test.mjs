import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const monitorSrc = readFileSync(new URL('../lib/native-sidebar-monitor.js', import.meta.url), 'utf8');
const uiSrc = readFileSync(new URL('../lib/native-ui.js', import.meta.url), 'utf8');

function createMockDom() {
  const createEl = (tagName, isNs = false) => {
    const attrs = new Map();
    const dataset = {};
    const children = [];
    const el = {
      nodeType: 1,
      tagName: String(tagName || 'DIV').toUpperCase(),
      isNs,
      parentElement: null,
      children,
      childNodes: children,
      dataset,
      style: {
        setProperty() {},
        removeProperty() {}
      },
      _className: '',
      _textContent: '',
      get className() {
        return this._className;
      },
      set className(val) {
        this._className = String(val || '');
      },
      get textContent() {
        if (this.children.length > 0) {
          return this.children.map(ch => ch.textContent || '').join('');
        }
        return this._textContent;
      },
      set textContent(val) {
        this._textContent = String(val ?? '');
      },
      get firstChild() {
        return this.children[0] || null;
      },
      get nextSibling() {
        if (!this.parentElement) return null;
        const idx = this.parentElement.children.indexOf(this);
        return idx >= 0 && idx + 1 < this.parentElement.children.length ? this.parentElement.children[idx + 1] : null;
      },
      get isConnected() {
        for (let cur = this; cur; cur = cur.parentElement) {
          if (cur === documentElement) return true;
        }
        return false;
      },
      getAttribute(k) {
        if (k === 'class') return this._className || null;
        return attrs.has(k) ? attrs.get(k) : null;
      },
      setAttribute(k, v) {
        if (k === 'class') {
          this._className = String(v);
          return;
        }
        attrs.set(k, String(v));
      },
      removeAttribute(k) {
        attrs.delete(k);
      },
      hasAttribute(k) {
        return attrs.has(k);
      },
      append(...nodes) {
        for (const node of nodes) {
          if (!node) continue;
          if (node.parentElement) node.remove();
          node.parentElement = this;
          this.children.push(node);
        }
      },
      appendChild(node) {
        this.append(node);
        return node;
      },
      insertBefore(node, ref) {
        if (!node) return node;
        if (node.parentElement) node.remove();
        node.parentElement = this;
        const idx = ref ? this.children.indexOf(ref) : -1;
        if (idx >= 0) this.children.splice(idx, 0, node);
        else this.children.push(node);
        return node;
      },
      remove() {
        if (!this.parentElement) return;
        const idx = this.parentElement.children.indexOf(this);
        if (idx >= 0) this.parentElement.children.splice(idx, 1);
        this.parentElement = null;
      },
      contains(target) {
        for (let cur = target; cur; cur = cur.parentElement) {
          if (cur === this) return true;
        }
        return false;
      },
      matches(selector) {
        return String(selector || '').split(',').some(raw => {
          const s = raw.trim();
          if (!s) return false;
          if (s === '*') return true;
          if (s === '.agy-sidebar-row') return this._className.split(/\s+/).includes('agy-sidebar-row');
          if (s === '[data-testid="conversation-row-sidebar"]') return this.getAttribute('data-testid') === 'conversation-row-sidebar';
          if (s === '[data-testid="subagent-node"]') return this.getAttribute('data-testid') === 'subagent-node';
          if (s === '[data-agy-powertools-root]') return this.hasAttribute('data-agy-powertools-root') || Boolean(this.dataset.agyPowertoolsRoot);
          if (s === '[data-agy-powertools-root="sidebar-ext-badge"]') {
            return this.getAttribute('data-agy-powertools-root') === 'sidebar-ext-badge' || this.dataset.agyPowertoolsRoot === 'sidebar-ext-badge';
          }
          if (s === '[data-agy-powertools-root="sidebar-beam"]') {
            return this.getAttribute('data-agy-powertools-root') === 'sidebar-beam' || this.dataset.agyPowertoolsRoot === 'sidebar-beam';
          }
          if (s === '[data-agy-sb-native-spinner]') return this.hasAttribute('data-agy-sb-native-spinner');
          if (s === '[data-agy-sb-subtask-active]') return this.hasAttribute('data-agy-sb-subtask-active');
          if (s === '[data-testid="agy-sidebar-ext-badge"]') return this.getAttribute('data-testid') === 'agy-sidebar-ext-badge';
          if (s === '[data-testid="agy-sidebar-hover-card"]') return this.getAttribute('data-testid') === 'agy-sidebar-hover-card';
          if (s === '.pt-run-hover-card') return this._className.split(/\s+/).includes('pt-run-hover-card');
          if (s === 'a[href^="/c/"]') return this.tagName === 'A' && String(this.getAttribute('href') || '').startsWith('/c/');
          if (s === 'button') return this.tagName === 'BUTTON';
          if (s === '[role="button"]') return this.getAttribute('role') === 'button';
          return false;
        });
      },
      closest(selector) {
        for (let cur = this; cur; cur = cur.parentElement) {
          if (typeof cur.matches === 'function' && cur.matches(selector)) return cur;
        }
        return null;
      },
      querySelectorAll(selector) {
        const out = [];
        const walk = node => {
          for (const ch of node.children) {
            if (ch.matches?.(selector)) out.push(ch);
            walk(ch);
          }
        };
        walk(this);
        return out;
      },
      querySelector(selector) {
        return this.querySelectorAll(selector)[0] || null;
      },
      getBoundingClientRect() {
        return { left: 8, top: 40, right: 240, bottom: 70, width: 232, height: 30 };
      }
    };
    return el;
  };

  const documentElement = createEl('html');
  const head = createEl('head');
  const body = createEl('body');
  documentElement.append(head, body);

  const document = {
    nodeType: 9,
    documentElement,
    head,
    body,
    createElement: tag => createEl(tag, false),
    createElementNS: (_ns, tag) => createEl(tag, true),
    querySelectorAll: sel => documentElement.querySelectorAll(sel),
    querySelector: sel => documentElement.querySelector(sel),
    getElementById: () => null,
    addEventListener() {},
    removeEventListener() {}
  };

  return { document, body, head, documentElement, createEl };
}

function makeFakeReact() {
  const h = (type, props, ...children) => {
    const flat = children.flat(Infinity).filter(ch => ch !== null && ch !== undefined && ch !== false);
    if (typeof type === 'function') return type({ ...(props || {}), children: flat });
    return { type, props: props || {}, children: flat };
  };
  return {
    createElement: h,
    Fragment: ({ children }) => children,
    useState: init => [typeof init === 'function' ? init() : init, () => {}],
    useEffect: () => {},
    useSyncExternalStore: (_sub, getSnap) => getSnap()
  };
}

function findVNodes(node, pred, out = []) {
  if (!node) return out;
  if (Array.isArray(node)) {
    for (const item of node) findVNodes(item, pred, out);
    return out;
  }
  if (typeof node === 'object') {
    if (pred(node)) out.push(node);
    if (Array.isArray(node.children)) findVNodes(node.children, pred, out);
  }
  return out;
}

test('indexActiveExternalWorkers filters terminal and unscoped entries, deduplicates, and counts waiting questions', () => {
  const { document } = createMockDom();
  const context = vm.createContext({ document, setTimeout, clearTimeout });
  vm.runInContext(monitorSrc, context);
  const { indexActiveExternalWorkers } = context.__agySidebarMonitorHelpers;

  const indexed = indexActiveExternalWorkers({
    active: [
      { sessionId: 'ext-1', parentConversationId: 'conv-a', status: 'running', role: 'Reviewer', startedAt: 1000, updatedAt: 2000 },
      // Duplicate sessionId under same parent should be deduplicated
      { sessionId: 'ext-1', parentConversationId: 'conv-a', status: 'running', role: 'Reviewer', startedAt: 1000, updatedAt: 2500 },
      // stillRunning legacy flag + pendingQuestion
      { sessionId: 'ext-2', parentConversationId: 'conv-a', stillRunning: true, model: 'gpt-5', pendingQuestion: { id: 'q1', prompt: 'Proceed?' }, updatedAt: 3500 },
      // Another conversation
      { sessionId: 'ext-3', parentConversationId: 'conv-b', status: 'running', backend: 'codex', role: 'Test Runner', startedAt: 1500 },
      // Unattributed worker must be ignored
      { sessionId: 'ext-unscoped', parentConversationId: '', status: 'running', role: 'Orphan' },
      { sessionId: 'ext-unscoped-2', status: 'running', role: 'Orphan2' },
      // Terminal statuses must be ignored
      { sessionId: 'ext-done', parentConversationId: 'conv-c', status: 'completed' },
      { sessionId: 'ext-fail', parentConversationId: 'conv-c', status: 'failed' },
      { sessionId: 'ext-abort', parentConversationId: 'conv-c', status: 'aborted' },
      { sessionId: 'ext-timeout', parentConversationId: 'conv-c', status: 'timeout' },
      { sessionId: 'ext-stale', parentConversationId: 'conv-c', status: 'stale' }
    ]
  });

  assert.equal(indexed.size, 2);
  assert.equal(indexed.has('conv-c'), false);

  const convA = indexed.get('conv-a');
  assert.equal(convA.count, 2);
  assert.equal(convA.waitingCount, 1);
  assert.equal(convA.latestUpdatedAtMs, 3500);
  assert.equal(convA.workers.length, 2);
  assert.equal(convA.workers[0].role, 'Reviewer');
  assert.equal(convA.workers[1].hasPendingQuestion, true);

  const convB = indexed.get('conv-b');
  assert.equal(convB.count, 1);
  assert.equal(convB.waitingCount, 0);
  assert.equal(convB.latestUpdatedAtMs, 1500);
});

test('sidebar monitor attaches lightweight external worker badges independently of beam/group and cleans up cleanly', () => {
  const { document, body, head, createEl } = createMockDom();

  const makeRow = cid => {
    const row = createEl('div');
    row.className = 'agy-sidebar-row flex items-center';
    row.setAttribute('data-testid', 'conversation-row-sidebar');
    row.setAttribute('data-cascade-id', cid);
    const link = createEl('a');
    link.setAttribute('href', `/c/${cid}`);
    const title = createEl('span');
    title.className = 'truncate';
    title.textContent = `Chat ${cid}`;
    link.append(title);
    const actionsBtn = createEl('button');
    actionsBtn.setAttribute('aria-label', 'More options');
    row.append(link, actionsBtn);
    body.append(row);
    return { row, link, actionsBtn };
  };

  const rowA = makeRow('conv-a');
  const rowB = makeRow('conv-b');
  const rowIdle = makeRow('conv-idle');

  let opts = {
    enabled: true,
    externalSubagents: true,
    sidebarRunningBeam: false,
    sidebarRunningGroup: false,
    language: 'zh-CN'
  };
  let extSnapshot = {
    active: [
      { sessionId: 's1', parentConversationId: 'conv-a', status: 'running', role: 'Codex Reviewer', updatedAt: 5000 },
      { sessionId: 's2', parentConversationId: 'conv-a', status: 'running', role: 'Spec Auditor', updatedAt: 6000 },
      { sessionId: 's3', parentConversationId: 'conv-b', status: 'running', role: 'API Helper', pendingQuestion: { id: 'q1' }, updatedAt: 7000 },
      { sessionId: 's4', parentConversationId: '', status: 'running', role: 'Unscoped' }
    ]
  };

  const context = vm.createContext({ document, setTimeout, clearTimeout });
  vm.runInContext(monitorSrc, context);
  const monitor = context.__agySidebarMonitor({
    document,
    options: () => opts,
    externalWorkers: () => extSnapshot,
    currentId: () => 'conv-idle',
    adapter: {}
  });

  monitor.sync();

  // Stylesheet should be mounted even with beam & group disabled
  assert.equal(head.children.length, 1);

  // rowA should have badge with count=2 inserted before actionsBtn
  const badgeA = rowA.row.querySelector('[data-agy-powertools-root="sidebar-ext-badge"]');
  assert.ok(badgeA);
  assert.equal(rowA.row.getAttribute('data-agy-sb-ext-running'), 'true');
  assert.equal(rowA.row.getAttribute('data-agy-sb-ext-count'), '2');
  assert.equal(rowA.row.getAttribute('data-agy-sb-ext-waiting'), null);
  assert.equal(badgeA.getAttribute('data-tone'), 'running');
  assert.equal(badgeA.getAttribute('data-count'), '2');
  assert.ok(badgeA.getAttribute('data-pt-tip')?.includes('Codex Reviewer, Spec Auditor'));
  assert.ok(rowA.row.children.indexOf(badgeA) < rowA.row.children.indexOf(rowA.actionsBtn));

  // SVG inside badge must NOT be detected as native 4-dot spinner
  assert.equal(context.__agySidebarMonitorHelpers.findNativeSpinners(rowA.row).length, 0);

  // rowB should have waiting tone badge
  const badgeB = rowB.row.querySelector('[data-agy-powertools-root="sidebar-ext-badge"]');
  assert.ok(badgeB);
  assert.equal(rowB.row.getAttribute('data-agy-sb-ext-waiting'), 'true');
  assert.equal(badgeB.getAttribute('data-tone'), 'waiting');
  assert.equal(badgeB.querySelectorAll('span').length, 0); // single worker shows icon only, no clutter count

  // Idle row stays untouched
  assert.equal(rowIdle.row.querySelector('[data-agy-powertools-root="sidebar-ext-badge"]'), null);
  assert.equal(rowIdle.row.getAttribute('data-agy-sb-ext-running'), null);

  // Finish one worker, keep one running
  extSnapshot = {
    active: [
      { sessionId: 's3', parentConversationId: 'conv-b', status: 'running', role: 'API Helper', updatedAt: 8000 }
    ]
  };
  monitor.sync();
  assert.equal(rowA.row.querySelector('[data-agy-powertools-root="sidebar-ext-badge"]'), null);
  assert.equal(rowA.row.getAttribute('data-agy-sb-ext-running'), null);
  const updatedBadgeB = rowB.row.querySelector('[data-agy-powertools-root="sidebar-ext-badge"]');
  assert.ok(updatedBadgeB);
  assert.equal(updatedBadgeB.getAttribute('data-tone'), 'running');

  // Toggle externalSubagents off removes all badges and stylesheet
  opts = { ...opts, externalSubagents: false };
  monitor.sync();
  assert.equal(rowB.row.querySelector('[data-agy-powertools-root="sidebar-ext-badge"]'), null);
  assert.equal(rowB.row.getAttribute('data-agy-sb-ext-running'), null);
  assert.equal(head.children.length, 0);

  // Turn back on and verify dispose() cleans everything
  opts = { ...opts, externalSubagents: true };
  monitor.sync();
  assert.ok(rowB.row.querySelector('[data-agy-powertools-root="sidebar-ext-badge"]'));
  monitor.dispose();
  assert.equal(rowB.row.querySelector('[data-agy-powertools-root="sidebar-ext-badge"]'), null);
  assert.equal(rowB.row.getAttribute('data-agy-sb-ext-running'), null);
});

test('sidebarRunningGroup and sidebarRunningBeam integrate idle and concurrent external workers cleanly', () => {
  const { document, body, createEl } = createMockDom();
  const React = makeFakeReact();

  const makeRow = cid => {
    const row = createEl('div');
    row.className = 'agy-sidebar-row flex items-center';
    const link = createEl('a');
    link.setAttribute('href', `/c/${cid}`);
    link.textContent = `Title ${cid}`;
    row.append(link);
    body.append(row);
    return row;
  };

  const rowMain = makeRow('conv-main');
  const rowBg = makeRow('conv-bg');
  const rowWait = makeRow('conv-wait');

  const opts = {
    enabled: true,
    externalSubagents: true,
    sidebarRunningGroup: true,
    sidebarRunningBeam: true,
    sidebarHideNativeSpinner: true,
    language: 'en'
  };
  const extSnapshot = {
    active: [
      { sessionId: 'e1', parentConversationId: 'conv-main', status: 'running', role: 'Helper', updatedAt: 4000 },
      { sessionId: 'e2', parentConversationId: 'conv-bg', status: 'running', role: 'Background Codex', updatedAt: 3000 },
      { sessionId: 'e3', parentConversationId: 'conv-bg', status: 'running', role: 'Background Lint', updatedAt: 3100 },
      { sessionId: 'e4', parentConversationId: 'conv-wait', status: 'running', pendingQuestion: { id: 'pq1' }, updatedAt: 5000 }
    ]
  };

  const context = vm.createContext({ document, React, setTimeout, clearTimeout });
  vm.runInContext(monitorSrc, context);
  const monitor = context.__agySidebarMonitor({
    document,
    React,
    options: () => opts,
    externalWorkers: () => extSnapshot,
    currentId: () => 'conv-main',
    adapter: {
      runningConversations: () => [
        { id: 'conv-main', title: 'Main Chat', projectName: 'agy-powertools', status: 'running', activeSubagents: 0, stepCount: 3, updatedAtMs: 4500 }
      ],
      conversationDirectory: () => ({
        byId: {
          'conv-main': { title: 'Main Chat', projectName: 'agy-powertools', updatedAtMs: 4500 },
          'conv-bg': { title: 'Background Review', projectName: 'repo-b', updatedAtMs: 2000 },
          'conv-wait': { title: 'Need Answer', projectName: 'repo-c', updatedAtMs: 2500 }
        }
      })
    }
  });

  monitor.sync();

  const running = monitor.getRunningItems();
  assert.equal(running.length, 3);
  assert.equal(running[0].id, 'conv-main');
  assert.equal(running[0].status, 'running');
  assert.equal(running[0].externalWorkers, 1);

  const bgItem = running.find(it => it.id === 'conv-bg');
  assert.equal(bgItem.status, 'external');
  assert.equal(bgItem.externalWorkers, 2);
  assert.equal(bgItem.externalWaiting, 0);
  assert.equal(bgItem.title, 'Background Review');
  assert.equal(bgItem.updatedAtMs, 3100);

  const waitItem = running.find(it => it.id === 'conv-wait');
  assert.equal(waitItem.status, 'external');
  assert.equal(waitItem.externalWaiting, 1);

  // Order in group: running (conv-main) before external (conv-wait & conv-bg)
  const groupItems = monitor.getGroupItems();
  assert.equal(groupItems[0].id, 'conv-main');
  assert.equal(groupItems[1].status, 'external');

  // Beam states on sidebar rows
  assert.equal(rowMain.getAttribute('data-agy-sb-running'), 'true');
  assert.equal(rowMain.getAttribute('data-agy-sb-state'), 'running');
  assert.equal(rowBg.getAttribute('data-agy-sb-running'), 'true');
  assert.equal(rowBg.getAttribute('data-agy-sb-state'), 'external');
  assert.equal(rowWait.getAttribute('data-agy-sb-running'), 'true');
  assert.equal(rowWait.getAttribute('data-agy-sb-state'), 'waiting');

  // RunningGroup rendering distinguishes external background from main-model spinner
  const tree = monitor.RunningGroup();
  const groupRows = findVNodes(tree, n => n.props?.['data-testid'] === 'agy-sidebar-running-item');
  assert.equal(groupRows.length, 3);

  const mainRowVNode = groupRows.find(n => n.props['data-conversation-id'] === 'conv-main');
  assert.ok(findVNodes(mainRowVNode, n => n.props?.['data-testid'] === 'agy-run-badge-external').length === 1);

  const bgRowVNode = groupRows.find(n => n.props['data-conversation-id'] === 'conv-bg');
  assert.equal(bgRowVNode.props['data-status'], 'external');
  const bgBadges = findVNodes(bgRowVNode, n => n.props?.['data-testid'] === 'agy-run-badge-external');
  assert.equal(bgBadges.length, 1);
  assert.equal(bgBadges[0].children.join(''), '2 External bg');
  assert.equal(findVNodes(bgRowVNode, n => n.props?.['data-testid'] === 'agy-run-indicator-running').length, 0);

  const waitRowVNode = groupRows.find(n => n.props['data-conversation-id'] === 'conv-wait');
  const waitBadges = findVNodes(waitRowVNode, n => n.props?.['data-testid'] === 'agy-run-badge-ext-waiting');
  assert.equal(waitBadges.length, 1);
  assert.equal(waitBadges[0].children.join(''), 'Waiting for reply');

  // Focusing a RunningGroup item opens the hover card with background external status
  const focusAnchor = createEl('a');
  body.append(focusAnchor);
  bgRowVNode.props.onFocus({ currentTarget: focusAnchor });
  const hoverCard = document.querySelector('[data-testid="agy-sidebar-hover-card"]');
  assert.ok(hoverCard);
  assert.equal(hoverCard.getAttribute('data-open'), 'true');
  assert.ok(hoverCard.textContent.includes('External subagents running in background (2)'));

  monitor.dispose();
});

test('native-ui.js wires global external worker polling and passes snapshot to sidebarMonitor', () => {
  assert.match(uiSrc, /function refreshGlobalExternalWorkers|const refreshGlobalExternalWorkers\s*=/);
  assert.match(uiSrc, /if\s*\(!res\?\.ok\s*\|\|\s*disposed\s*\|\|\s*!options\.enabled\s*\|\|\s*!options\.externalSubagents\)\s*return\s*false;/);
  assert.match(uiSrc, /externalWorkers:\s*\(\)\s*=>\s*externalWorkersSnapshot/);
  assert.match(uiSrc, /if\s*\(options\.enabled\s*&&\s*options\.externalSubagents\)\s*void\s*refreshGlobalExternalWorkers\(false\)/);
  assert.match(uiSrc, /request\('external\.workers\.status',\s*\{\},\s*10000\)/);
  assert.match(uiSrc, /String\(w\.pendingQuestion\.id\s*\|\|\s*''\)\.trim\(\)\s*\|\|\s*'pending'/);
});

test('pendingQuestion without id transitions badge to waiting and detached insertBefore target never throws', () => {
  const { document, body, createEl } = createMockDom();
  const row = createEl('div');
  row.className = 'agy-sidebar-row flex items-center';
  row.setAttribute('data-testid', 'conversation-row-sidebar');
  row.setAttribute('data-cascade-id', 'conv-pq');
  const link = createEl('a');
  link.setAttribute('href', '/c/conv-pq');
  row.append(link);
  // Push a button whose parentNode !== row to simulate a stale React child
  const staleBtn = createEl('button');
  staleBtn.parentNode = null;
  row.children.push(staleBtn);
  const origInsertBefore = row.insertBefore.bind(row);
  row.insertBefore = (node, ref) => {
    if (ref && ref.parentNode !== row) throw new Error('NotFoundError: ref is not a child of row');
    return origInsertBefore(node, ref);
  };
  body.append(row);

  let extSnapshot = {
    active: [
      { sessionId: 's1', parentConversationId: 'conv-pq', status: 'running', role: 'Helper', updatedAt: 1000 }
    ]
  };
  const context = vm.createContext({ document, setTimeout, clearTimeout });
  vm.runInContext(monitorSrc, context);
  const monitor = context.__agySidebarMonitor({
    document,
    options: () => ({ enabled: true, externalSubagents: true, sidebarRunningBeam: false, sidebarRunningGroup: false, language: 'en' }),
    externalWorkers: () => extSnapshot,
    currentId: () => 'conv-other',
    adapter: {}
  });

  assert.doesNotThrow(() => monitor.sync());
  let badge = row.querySelector('[data-agy-powertools-root="sidebar-ext-badge"]');
  assert.ok(badge);
  assert.equal(badge.getAttribute('data-tone'), 'running');

  // Transition to pendingQuestion without an id field
  extSnapshot = {
    active: [
      { sessionId: 's1', parentConversationId: 'conv-pq', status: 'running', role: 'Helper', pendingQuestion: { prompt: 'Proceed?' }, updatedAt: 2000 }
    ]
  };
  monitor.sync();
  badge = row.querySelector('[data-agy-powertools-root="sidebar-ext-badge"]');
  assert.ok(badge);
  assert.equal(badge.getAttribute('data-tone'), 'waiting');
  assert.equal(row.getAttribute('data-agy-sb-ext-waiting'), 'true');

  monitor.dispose();
  assert.equal(row.querySelector('[data-agy-powertools-root="sidebar-ext-badge"]'), null);
  assert.equal(row.getAttribute('data-agy-sb-ext-running'), null);
});

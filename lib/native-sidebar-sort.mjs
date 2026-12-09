// Natural name sorting for Antigravity sidebar projects (Issue #490).
// Supports ascending ('asc': 0, 1, 2, 10, A-Z) and descending ('desc': 10, 2, 1, 0, Z-A).
// Ordering buckets (sidecar / plugin projects always remain last in both directions):
//   0: Non-sidecar projects with a leading numeric prefix
//   1: Non-sidecar projects without a leading numeric prefix
//   2: Sidecar / plugin / automation projects

function normalizeFullwidthDigits(text) {
  return String(text || '').replace(/[\uFF10-\uFF19]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
}

export function normalizeSidebarProjectSortDirection(direction, fallback = 'asc') {
  if (direction === 'desc' || direction === 'asc') return direction;
  return fallback === 'desc' ? 'desc' : 'asc';
}

export function parseLeadingProjectNumber(name) {
  const raw = String(name || '').trim();
  if (!raw) return null;
  const normalized = normalizeFullwidthDigits(raw);
  const match = /^(\d+)(.*)$/.exec(normalized);
  if (!match) return null;
  try {
    return {
      value: BigInt(match[1]),
      rawDigits: match[1],
      rest: match[2].trim()
    };
  } catch {
    return null;
  }
}

export function isSidecarSidebarProject(entry) {
  const project = entry?.project && typeof entry.project === 'object' ? entry.project : entry;
  if (!project || typeof project !== 'object') return false;
  if (project.id === 'outside-of-project') return true;
  if (project.sidecar || entry?.sidecar || project.isSidecar === true || entry?.isSidecar === true) return true;
  if (project.coordinator || entry?.coordinator) return true;
  return false;
}

function normalizeSidebarProjectEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const project = entry.project && typeof entry.project === 'object' ? entry.project : entry;
  const id = typeof project.id === 'string' ? project.id.trim() : '';
  if (!id) return null;
  const name = typeof project.name === 'string'
    ? project.name.trim()
    : (typeof project.label === 'string' ? project.label.trim() : '');
  return {
    id,
    name,
    isSidecar: isSidecarSidebarProject(entry),
    isCoordinator: Boolean(project.coordinator || entry.coordinator),
    isOutside: id === 'outside-of-project'
  };
}

function createNaturalCollator(locale) {
  try {
    return new Intl.Collator(locale || undefined, { numeric: true, sensitivity: 'base' });
  } catch {
    return new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  }
}

export function compareSidebarProjects(a, b, { locale = '', direction = 'asc', collator } = {}) {
  const itemA = a && typeof a.isSidecar === 'boolean' ? a : normalizeSidebarProjectEntry(a);
  const itemB = b && typeof b.isSidecar === 'boolean' ? b : normalizeSidebarProjectEntry(b);
  if (!itemA && !itemB) return 0;
  if (!itemA) return 1;
  if (!itemB) return -1;

  const numA = itemA.isSidecar ? null : parseLeadingProjectNumber(itemA.name);
  const numB = itemB.isSidecar ? null : parseLeadingProjectNumber(itemB.name);
  const bucketA = itemA.isSidecar ? 2 : (numA ? 0 : 1);
  const bucketB = itemB.isSidecar ? 2 : (numB ? 0 : 1);
  if (bucketA !== bucketB) return bucketA - bucketB;

  const sign = direction === 'desc' ? -1 : 1;

  if (bucketA === 0 && numA && numB) {
    if (numA.value < numB.value) return -1 * sign;
    if (numA.value > numB.value) return 1 * sign;
  }

  const cmp = collator || createNaturalCollator(locale);
  const byName = cmp.compare(itemA.name || '', itemB.name || '');
  if (byName !== 0) return byName * sign;

  const exactName = String(itemA.name || '').localeCompare(String(itemB.name || ''));
  if (exactName !== 0) return exactName * sign;

  return String(itemA.id).localeCompare(String(itemB.id)) * sign;
}

function parseStoredIdList(raw) {
  let list = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {}
  }
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const id = typeof item === 'string' ? item.trim() : '';
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

function sameIdList(a, b) {
  return a.length === b.length && a.every((item, idx) => item === b[idx]);
}

export function computeNaturalProjectOrder(projects = [], { existingOrder = [], pinnedIds = [], locale = '', direction = 'asc' } = {}) {
  const dir = normalizeSidebarProjectSortDirection(direction);
  const byId = new Map();
  for (const rawEntry of Array.isArray(projects) ? projects : []) {
    const normalized = normalizeSidebarProjectEntry(rawEntry);
    if (!normalized || normalized.isOutside || normalized.isCoordinator) continue;
    const prev = byId.get(normalized.id);
    if (!prev || (!prev.isSidecar && normalized.isSidecar) || (!prev.name && normalized.name)) {
      byId.set(normalized.id, normalized);
    }
  }

  const collator = createNaturalCollator(locale);
  const known = [...byId.values()].sort((a, b) => compareSidebarProjects(a, b, { locale, direction: dir, collator }));
  const regularIds = [];
  const sidecarIds = [];
  for (const item of known) {
    if (item.isSidecar) sidecarIds.push(item.id);
    else regularIds.push(item.id);
  }

  const currentOrder = parseStoredIdList(existingOrder);
  const unknownExisting = currentOrder.filter(id => id !== 'outside-of-project' && !byId.has(id));
  const nextOrder = [...regularIds, ...unknownExisting, ...sidecarIds];

  const currentPinned = parseStoredIdList(pinnedIds);
  let nextPinned = currentPinned;
  if (currentPinned.length > 1) {
    const knownPinned = [];
    const unknownPinned = [];
    for (const id of currentPinned) {
      const found = byId.get(id);
      if (found) knownPinned.push(found);
      else unknownPinned.push(id);
    }
    knownPinned.sort((a, b) => compareSidebarProjects(a, b, { locale, direction: dir, collator }));
    nextPinned = [...knownPinned.map(item => item.id), ...unknownPinned];
  }

  return {
    direction: dir,
    nextOrder,
    nextPinned,
    orderChanged: !sameIdList(currentOrder, nextOrder),
    pinnedChanged: !sameIdList(currentPinned, nextPinned),
    sortedCount: known.length
  };
}

export function buildProjectCatalogSignature(projects = []) {
  const entries = [];
  const seen = new Set();
  for (const rawEntry of Array.isArray(projects) ? projects : []) {
    const normalized = normalizeSidebarProjectEntry(rawEntry);
    if (!normalized || normalized.isOutside || normalized.isCoordinator || seen.has(normalized.id)) continue;
    seen.add(normalized.id);
    entries.push(`${normalized.id}\t${normalized.name}\t${normalized.isSidecar ? '1' : '0'}`);
  }
  entries.sort();
  return entries.join('\n');
}

function dismissCustomizeSidebarMenu(menuEl, doc, fiberOf) {
  const win = doc?.defaultView || globalThis;
  try {
    if (typeof fiberOf === 'function' && menuEl) {
      let f = fiberOf(menuEl);
      for (let i = 0; f && i < 35; i++, f = f.return) {
        const p = f.memoizedProps;
        if (typeof p?.value?.store?.setOpen === 'function') {
          p.value.store.setOpen(false, { reason: 'item-press', event: new (win?.Event || Event)('click') });
          return;
        }
        if (typeof p?.onOpenChange === 'function' && p.open === true) {
          p.onOpenChange(false);
          return;
        }
      }
    }
  } catch {}
  try {
    const KeyboardEventCtor = win?.KeyboardEvent || globalThis.KeyboardEvent;
    if (typeof KeyboardEventCtor === 'function') {
      const makeEsc = () => new KeyboardEventCtor('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
      menuEl?.dispatchEvent?.(makeEsc());
      doc?.dispatchEvent?.(makeEsc());
      win?.dispatchEvent?.(makeEsc());
    }
  } catch {}
}

function createSortDirectionIconSvg(doc, direction) {
  const svgNS = 'http://www.w3.org/2000/svg';
  const create = tag => (typeof doc.createElementNS === 'function' ? doc.createElementNS(svgNS, tag) : doc.createElement(tag));
  const svg = create('svg');
  svg.setAttribute('xmlns', svgNS);
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.9');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.transition = 'transform 180ms ease';
  svg.style.transform = direction === 'desc' ? 'scaleY(-1)' : 'none';
  for (const d of ['M3 6h10', 'M3 12h7', 'M3 18h4', 'm17 15 3 3 3-3', 'M20 6v12']) {
    const path = create('path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}

export function installSidebarSortMenu(doc, {
  enabled = () => true,
  text = (zh, en) => zh || en,
  getState = () => ({ activeDirection: '' }),
  sortProjects,
  fiberOf,
  notify,
  signal
} = {}) {
  if (!doc || typeof doc.querySelector !== 'function') return { sync() {}, dispose() {} };
  const ITEM_TEST_ID = 'agy-customize-sort-projects-by-name';
  let disposed = false;
  let observer = null;

  const removeAll = () => {
    try {
      for (const el of doc.querySelectorAll(`[data-testid="${ITEM_TEST_ID}"]`)) el.remove();
    } catch {}
  };

  const renderBadge = (badgeEl, activeDir) => {
    const isDesc = activeDir === 'desc';
    const isActive = activeDir === 'asc' || activeDir === 'desc';
    badgeEl.setAttribute('data-sort-dir', activeDir || 'none');
    badgeEl.style.marginLeft = 'auto';
    badgeEl.style.paddingLeft = '8px';
    badgeEl.style.display = 'inline-flex';
    badgeEl.style.alignItems = 'center';
    badgeEl.style.flexShrink = '0';
    badgeEl.style.color = 'currentColor';
    badgeEl.style.opacity = isActive ? '0.85' : '0.55';
    while (badgeEl.firstChild || (Array.isArray(badgeEl.children) && badgeEl.children.length)) {
      const child = badgeEl.firstChild || badgeEl.children[0];
      if (!child) break;
      child.remove();
    }
    badgeEl.appendChild(createSortDirectionIconSvg(doc, isDesc ? 'desc' : 'asc'));
  };

  const readActiveDir = () => {
    try {
      const st = getState?.();
      return st?.activeDirection === 'asc' || st?.activeDirection === 'desc' ? st.activeDirection : '';
    } catch {
      return '';
    }
  };

  const buildItem = (menuEl, anchorEl) => {
    const item = doc.createElement('div');
    item.setAttribute('role', 'menuitem');
    item.setAttribute('tabindex', '0');
    item.setAttribute('data-testid', ITEM_TEST_ID);
    item.setAttribute('data-agy-powertools-injected', 'sidebar-project-sort');
    const siblingClass = String(anchorEl?.className || '').replace(/\bdata-\[popup-open\]:[^\s]+/g, '').trim();
    if (siblingClass) {
      item.className = siblingClass;
    } else {
      item.style.display = 'flex';
      item.style.alignItems = 'center';
      item.style.justifyContent = 'space-between';
      item.style.gap = '8px';
      item.style.padding = '6px 8px';
      item.style.borderRadius = '6px';
      item.style.fontSize = '13px';
    }
    item.style.cursor = 'pointer';

    const labelSpan = doc.createElement('span');
    labelSpan.className = 'truncate';
    labelSpan.setAttribute('data-agy-sort-label', '1');
    labelSpan.textContent = text('按名称排序项目', 'Sort Projects by Name');

    const badgeSpan = doc.createElement('span');
    badgeSpan.setAttribute('data-agy-sort-badge', '1');
    badgeSpan.setAttribute('aria-hidden', 'true');
    renderBadge(badgeSpan, readActiveDir());

    item.appendChild(labelSpan);
    item.appendChild(badgeSpan);

    const setHighlight = active => {
      if (active) item.setAttribute('data-highlighted', '');
      else item.removeAttribute('data-highlighted');
    };
    item.addEventListener('pointerenter', () => setHighlight(true));
    item.addEventListener('pointerleave', () => setHighlight(false));
    item.addEventListener('focus', () => setHighlight(true));
    item.addEventListener('blur', () => setHighlight(false));

    const activate = event => {
      event?.preventDefault?.();
      event?.stopPropagation?.();
      const activeDir = readActiveDir();
      const nextDirection = activeDir === 'asc' ? 'desc' : 'asc';
      const result = typeof sortProjects === 'function'
        ? sortProjects({ direction: nextDirection, switchToManual: true })
        : null;
      dismissCustomizeSidebarMenu(menuEl, doc, fiberOf);
      if (typeof notify === 'function') {
        if (result?.ok) {
          if (result.sortedCount > 0) {
            const msgTemplate = nextDirection === 'desc'
              ? text('已按名称倒序排列 {count} 个项目', 'Sorted {count} projects by name (descending)')
              : text('已按名称正序排列 {count} 个项目', 'Sorted {count} projects by name (ascending)');
            notify({
              title: text('按名称排序项目', 'Sort Projects by Name'),
              message: msgTemplate.replace('{count}', String(result.sortedCount)),
              tone: 'success'
            });
          } else {
            notify({
              title: text('按名称排序项目', 'Sort Projects by Name'),
              message: text('当前没有可排序的项目', 'No sortable projects found'),
              tone: 'info'
            });
          }
        } else {
          notify({
            title: text('按名称排序项目', 'Sort Projects by Name'),
            message: text('暂无法访问侧栏项目排序', 'Unable to access sidebar project order'),
            tone: 'warning'
          });
        }
      }
    };

    item.addEventListener('click', activate);
    item.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') activate(event);
    });
    return item;
  };

  const sync = () => {
    if (disposed) return;
    let isEnabled = false;
    try { isEnabled = Boolean(enabled()); } catch {}
    if (!isEnabled) {
      removeAll();
      return;
    }
    const menuEl = doc.querySelector('[data-testid="customize-sidebar-menu"]');
    if (!menuEl) return;
    const existing = menuEl.querySelector(`[data-testid="${ITEM_TEST_ID}"]`);
    if (existing) {
      const labelEl = existing.querySelector('[data-agy-sort-label]');
      if (labelEl) labelEl.textContent = text('按名称排序项目', 'Sort Projects by Name');
      const badgeEl = existing.querySelector('[data-agy-sort-badge]');
      if (badgeEl) renderBadge(badgeEl, readActiveDir());
      return;
    }
    const anchor = menuEl.querySelector('[data-testid="filter-sort-by"]') || menuEl.querySelector('[data-testid="customize-group-by"]');
    if (!anchor || !anchor.parentNode) return;
    const item = buildItem(menuEl, anchor);
    if (anchor.nextSibling) anchor.parentNode.insertBefore(item, anchor.nextSibling);
    else anchor.parentNode.appendChild(item);
  };

  const root = doc.body || doc.documentElement;
  const MutationObserverCtor = doc.defaultView?.MutationObserver || globalThis.MutationObserver;
  if (root && typeof MutationObserverCtor === 'function') {
    observer = new MutationObserverCtor(records => {
      if (disposed) return;
      for (const rec of records) {
        for (const node of rec.addedNodes || []) {
          if (node?.nodeType !== 1) continue;
          if (node.getAttribute?.('data-testid') === 'customize-sidebar-menu' || node.querySelector?.('[data-testid="customize-sidebar-menu"]')) {
            sync();
            return;
          }
        }
      }
    });
    observer.observe(root, { childList: true, subtree: true });
  }

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    try { observer?.disconnect?.(); } catch {}
    observer = null;
    removeAll();
  };

  if (signal) {
    if (signal.aborted) dispose();
    else signal.addEventListener('abort', dispose, { once: true });
  }
  sync();
  return { sync, dispose };
}

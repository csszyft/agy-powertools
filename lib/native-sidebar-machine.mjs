// The native sidebar is virtualized. Keep the unfiltered inputs for discovery and
// project only the arrays consumed by the host builder, never the Redux objects.
export function createSidebarMachineFilter({ document: doc, adapter, localLabels, onChange }) {
  const storageKey = 'agy.sidebarMachineFilter';
  const win = doc.defaultView || globalThis;
  const header = '[data-testid="project-header"]';
  const row = '[data-testid="conversation-row-sidebar"]';
  const baseFields = ['groups', 'items', 'conversations', 'pinned', 'pinnedItems', 'pinnedConversations', 'pinnedConvos'];
  const dynamicListKey = key => /^(?:groups|items|conversations|pinned|favorite|standalone)/i.test(key);
  const clean = value => typeof value === 'string' ? value.trim() : '';
  const isUuid = id => /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id);
  const isRemoteId = id => Boolean(id && (adapter.isRemoteControlConversationId?.(id) || /^rc~[a-zA-Z0-9_-]{1,64}~[a-zA-Z0-9_-]{1,120}$/.test(id)));
  const remotePrefix = id => (isRemoteId(id) ? id.slice(0, id.lastIndexOf('~')) : '');
  const knownId = id => id === 'unknown' ? '' : id;
  const projectId = value => clean(value?.projectId || value?.brandedProjectId || value?.project?.id);
  const conversationId = value => clean(typeof value === 'string' ? value : value?.cascadeId || value?.conversationId || value?.id);
  const machineId = value => {
    const id = knownId(clean(value?.locationId)) || knownId(clean(value?.machineId));
    return id === 'local' ? remotePrefix(conversationId(value)) || id : id;
  };
  const devices = new Map();
  const labelKey = label => clean(label).toLowerCase();
  const byLabel = new Map(localLabels.map(label => [labelKey(label), 'local']));
  const headers = new Map(), rows = new Map();
  let grouped = new Map(), projects, projectById = new Map(), summaries, store, unsubscribe, root, observer;
  let selected = 'all', revision = 0, pending = false, refresh = false, disposed = false;
  let lastInputs, lastFieldsKey, lastProjection, lastRevision;
  const listeners = new Set();
  try {
    const saved = win.localStorage.getItem(storageKey);
    if (saved && saved !== 'unknown' && /^[\w.~-]{1,256}$/.test(saved)) selected = saved;
  } catch {}

  // Discovery can run inside a native React render. Notify other roots after it
  // finishes, coalescing a batch of new devices or recycled virtual rows.
  function changed(needsRefresh = true) {
    revision++;
    refresh ||= needsRefresh;
    if (pending) return;
    pending = true;
    Promise.resolve().then(() => {
      if (disposed) return;
      pending = false;
      if (refresh && active()) adapter.setSidebarMachineFilter?.(filter);
      refresh = false;
      onChange?.();
      for (const listener of listeners) listener();
    });
  }

  function discover(id, label, fromHook = false) {
    if (!id || id === 'local' || id === 'all' || id === 'unknown') return;
    label = clean(label);
    if (devices.has(id) && (!label || devices.get(id) === label)) return;
    devices.set(id, label);
    byLabel.clear();
    for (const local of localLabels) byLabel.set(labelKey(local), 'local');
    for (const [key, name] of devices) {
      const normalized = labelKey(name);
      if (normalized) byLabel.set(normalized, byLabel.has(normalized) ? '' : key);
    }
    changed(!fromHook);
  }

  function inspect(element) {
    const isHeader = element.matches(header);
    let key = element.getAttribute(isHeader ? 'data-project-id' : 'data-cascade-id');
    let id = knownId(element.getAttribute('data-location-id')) || knownId(element.getAttribute('data-machine-id'));
    let label = isHeader
      ? clean(element.querySelector('[data-testid="project-header-machine"]')?.textContent).replace(/^·\s*/, '')
      : clean(element.getAttribute('data-subtext')).split(' / ').at(-1);
    let node = adapter.fiber?.(element);
    for (let depth = 0; node && depth < 9; depth++, node = node.return) {
      const props = node.memoizedProps;
      if (!props) continue;
      key ||= isHeader ? projectId(props) || props.item?.id : props.cascadeId;
      if (!id && machineId(props)) {
        id = machineId(props);
        label = clean(props.machineLabel) || label;
      }
      if (key && id && label) break;
    }
    if (!isHeader && key) id = remotePrefix(key) || id;
    discover(id, label);
    if (!key) return;
    const map = isHeader ? headers : rows;
    const prev = map.get(key);
    if (prev?.id === id && prev?.label === label) return;
    map.set(key, { id, label });
    changed();
  }

  function observe(next) {
    observer?.disconnect();
    root = next;
    if (!root) return;
    for (const el of root.querySelectorAll(header + ',' + row)) inspect(el);
    observer = new win.MutationObserver(records => {
      const dirty = new Set();
      for (const record of records) {
        const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        if (!target || target.closest('[data-agy-powertools-root]')) continue;
        if (record.type === 'attributes') {
          if (target.matches(header + ',' + row)) dirty.add(target);
        } else {
          const parent = target.closest(header);
          if (parent) dirty.add(parent);
          for (const el of record.addedNodes) {
            if (el.nodeType !== 1 || el.hasAttribute('data-agy-powertools-root')) continue;
            if (el.matches(header + ',' + row)) dirty.add(el);
            else for (const child of el.querySelectorAll(header + ',' + row)) dirty.add(child);
          }
        }
      }
      for (const el of dirty) if (root.contains(el)) inspect(el);
    });
    observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true,
      attributeFilter: ['data-location-id', 'data-machine-id', 'data-project-id', 'data-cascade-id', 'data-subtext'] });
  }

  function syncStore() {
    const state = store?.getState();
    const sidebarList = state?.sidebarProjects?.projects;
    const next = Array.isArray(sidebarList) ? sidebarList : (state?.projects?.projects || state?.workspaces?.workspaces);
    const nextSummaries = state?.trajectorySummaries?.summaries;
    if (nextSummaries !== summaries) {
      // Read summaries by ID on demand, without enumerating the conversation directory.
      summaries = nextSummaries;
      lastRevision = -1;
    }
    if (next === projects) return;
    projects = next;
    projectById = new Map();
    if (Array.isArray(projects)) {
      for (const project of projects) {
        const pid = clean(project?.id || project?.projectId);
        if (pid) projectById.set(pid, project);
        discover(machineId(project), project?.machineLabel);
      }
    } else {
      for (const [key, project] of Object.entries(projects || {})) {
        if (key) projectById.set(key, project);
        discover(machineId(project), project?.machineLabel);
      }
    }
    changed();
  }

  function sync(anchor) {
    if (disposed) return;
    const next = anchor?.closest?.('[role="navigation"],[data-testid="sidebar"],.bg-sidebar,aside')
      || doc.querySelector('[role="navigation"].bg-sidebar,[role="navigation"][aria-label="Sidebar"],[role="navigation"][data-agy-original-aria-label="Sidebar"],[data-testid="sidebar"]')
      || doc.querySelector('[data-testid="sidebar-navigation-items"]')?.closest('[role="navigation"],.bg-sidebar,aside');
    const nextStore = adapter.store?.();
    if (store !== nextStore) {
      unsubscribe?.();
      store = nextStore;
      syncStore();
      unsubscribe = store?.subscribe?.(syncStore);
    }
    if (next === root) return;
    observe(next);
    refresh = false;
    adapter.setSidebarMachineFilter?.(filter);
  }

  // A saved remote may arrive after the first render. Leave the list unfiltered
  // until it is known and never overwrite the saved choice during discovery.
  function active() {
    return selected === 'local' || devices.has(selected);
  }
  function projectMachine(key) {
    if (!key) return '';
    const project = projectById.get(key);
    const info = headers.get(key);
    return machineId(project) || info?.id || byLabel.get(labelKey(project?.machineLabel || info?.label));
  }
  function owner(item, parent) {
    const id = conversationId(item);
    const summary = summaries?.[id];
    const meta = summary?.trajectoryMetadata;
    const info = rows.get(id);
    const pid = projectId(item) || projectId(meta) || projectId(summary);
    const direct = remotePrefix(id) || machineId(item) || machineId(item?.project) || machineId(meta) || machineId(summary)
      || info?.id || projectMachine(pid) || parent || grouped.get(id);
    if (direct) return direct;
    const label = item?.machineLabel || meta?.machineLabel || summary?.machineLabel || info?.label;
    if (label) return byLabel.get(labelKey(label));
    if (isUuid(id)) return 'local';
  }
  const visibleOwner = id => !id || id === 'unknown' || id === selected;
  function matches(item, parent) {
    if (!active()) return true;
    return visibleOwner(owner(item, parent));
  }
  const groupOwner = group => machineId(group) || machineId(group?.project)
    || projectMachine(projectId(group) || group?.id) || byLabel.get(labelKey(group?.machineLabel));

  function filterOutput(output, totals) {
    if (!active() || !Array.isArray(output) || !output.length) return output;
    const kept = [];
    const counts = new Map();
    let changed = false;
    for (const item of output) {
      if (!item || typeof item !== 'object') { kept.push(item); continue; }
      const isControl = item.type === 'show-more' || item.type === 'header' || item.type === 'section-header' || item.type === 'divider';
      const cid = isControl ? '' : (
        (item.type === 'row' || item.type === 'conversation' || item.type === 'pinned')
          ? conversationId(item)
          : (clean(item.cascadeId || item.conversationId) || (isRemoteId(clean(item.id)) || isUuid(clean(item.id)) ? clean(item.id) : ''))
      );
      if (cid) {
        const visible = matches(item);
        if (item.groupId) {
          const count = counts.get(item.groupId) || { before: 0, after: 0 };
          count.before++;
          if (visible) count.after++;
          counts.set(item.groupId, count);
        }
        if (!visible) { changed = true; continue; }
      }
      kept.push(item);
    }
    if (!changed) return output;
    if (totals) {
      for (const [id, { before, after }] of counts) {
        if (after < before && totals.has(id)) totals.set(id, after);
      }
    }
    // Groups without a count were already empty before filtering.
    return kept.filter(item => counts.get(item?.groupId)?.after !== 0
      || (item.type !== 'header' && item.type !== 'section-header' && item.type !== 'show-more'));
  }

  function discoverInput(item) {
    const cid = conversationId(item);
    const id = machineId(item) || remotePrefix(cid) || machineId(item?.project);
    if (!id || id === 'local') return;
    const label = item?.machineLabel || summaries?.[cid]?.machineLabel
      || summaries?.[cid]?.trajectoryMetadata?.machineLabel || rows.get(cid)?.label || item?.project?.machineLabel;
    discover(id, label, true);
  }

  function filter(args) {
    const fields = [...new Set([...baseFields, ...Object.keys(args).filter(k => dynamicListKey(k) && Array.isArray(args[k]))])];
    const fieldsKey = fields.join('\0');
    const inputs = fields.map(key => args[key]);
    const same = lastFieldsKey === fieldsKey && inputs.every((value, i) => value === lastInputs[i]);
    if (same && lastRevision === revision) return lastProjection ? { ...args, ...lastProjection } : args;
    if (!same || lastRevision === -1) {
      for (const list of inputs) if (Array.isArray(list)) {
        for (const entry of list) {
          discoverInput(entry);
          if (Array.isArray(entry?.items)) {
            for (const item of entry.items) discoverInput(item);
          }
        }
      }
    }
    const groups = Array.isArray(args.groups) ? args.groups : [];
    const associations = new Map();
    for (const group of groups) {
      const parent = groupOwner(group);
      if (!Array.isArray(group?.items)) continue;
      for (const item of group.items) {
        const id = conversationId(item);
        const device = remotePrefix(id) || machineId(item) || parent;
        if (id && device) associations.set(id, device);
      }
    }
    grouped = associations;
    lastFieldsKey = fieldsKey;
    lastInputs = inputs;
    lastRevision = revision;
    lastProjection = null;
    if (!active()) return args;
    const patch = {};
    for (const key of fields) {
      const list = args[key];
      if (!Array.isArray(list)) continue;
      if (key !== 'groups') {
        const items = list.filter(item => matches(item));
        if (items.length !== list.length) patch[key] = items;
        continue;
      }
      const visible = [];
      for (const group of groups) {
        const parent = groupOwner(group);
        if (!visibleOwner(parent)) continue;
        if (!Array.isArray(group?.items)) { visible.push(group); continue; }
        const items = group.items.filter(item => matches(item, parent));
        if (!items.length && (group.items.length || group.id === 'pinned')) continue;
        visible.push(items.length === group.items.length ? group : { ...group, items });
      }
      if (visible.length !== groups.length || visible.some((g, i) => g !== groups[i])) patch.groups = visible;
    }
    lastProjection = Object.keys(patch).length ? patch : null;
    return lastProjection ? { ...args, ...patch } : args;
  }
  filter.filterOutput = filterOutput;

  return {
    sync, active, matches, devices,
    get selected() { return selected; },
    snapshot: () => revision,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    select(id) {
      if (disposed || id === selected || (id !== 'all' && id !== 'local' && !devices.has(id))) return;
      selected = id;
      try { win.localStorage.setItem(storageKey, id); } catch {}
      changed(false);
      refresh = false;
      adapter.setSidebarMachineFilter?.(filter);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      observer?.disconnect();
      unsubscribe?.();
      listeners.clear();
      adapter.setSidebarMachineFilter?.(null);
    }
  };
}

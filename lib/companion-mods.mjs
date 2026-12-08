import {
  closeSync,
  fstatSync,
  lstatSync,
  openSync,
  readdirSync,
  readSync,
  realpathSync
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const COMPANION_MOD_PREFIX = 'agy-powertools-mods-';
export const COMPANION_MOD_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;
export const COMPANION_MOD_ID_RE = /^agy-powertools-mods-[a-z0-9][a-z0-9-]{0,47}$/;
export const LEGACY_COMPANION_MOD_IDS = Object.freeze(['agy-supplier-models', 'agy-colab-panel']);
export const PLUGIN_JSON_MAX_BYTES = 32 * 1024;
export const SUBAGENT_ADAPTER_FILENAME = 'subagent-adapter.json';
export const SUBAGENT_ADAPTER_MAX_BYTES = 32 * 1024;
export const SUBAGENT_ADAPTER_ID_RE = /^[a-z0-9][a-z0-9-]{1,31}$/;
export const RESERVED_SUBAGENT_ADAPTER_IDS = Object.freeze([
  'codex', 'claude', 'api', 'cli', 'auto', 'default', 'ext', 'adapter', 'mod', 'system', 'builtin'
]);
export const COMPANION_ADAPTER_PERMISSIONS = Object.freeze(['read-only', 'workspace-write', 'workspace-exec', 'full-access']);
export const COMPANION_ADAPTER_EFFORTS = Object.freeze(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']);
export const REGISTRY_MAX_BYTES = 128 * 1024;
/* __AGY_FORK_COMPANIONS_V1__ */
export const COMPANION_DOCS_URL = 'https://github.com/csszyft/agy-powertools/blob/main/docs/COMPANION_PLUGINS.md';

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/gu;
const HAS_CONTROL_CHARS_RE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u;
const FORBIDDEN_DOT_RE = /\s*[\u00b7\u2022\u2027\u30fb]\s*/g;
const GITHUB_SEGMENT_RE = /^[A-Za-z0-9_.-]+$/;
const SAFE_CATEGORY_RE = /^[a-z][a-z0-9-]{0,31}$/;
const ALLOWED_ADAPTER_ENTRY_EXT_RE = /\.(?:mjs|cjs|js)$/i;
const RESERVED_ADAPTER_ID_SET = new Set(RESERVED_SUBAGENT_ADAPTER_IDS);
const defaultPluginDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function sanitizeText(raw, maxLen = 280) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(CONTROL_CHARS_RE, ' ')
    .replace(FORBIDDEN_DOT_RE, ' - ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen).trimEnd() : cleaned;
}

function isPathInsideRoot(realRoot, realTarget, platform = process.platform) {
  const rootCmp = platform === 'win32' ? realRoot.toLowerCase() : realRoot;
  const targetCmp = platform === 'win32' ? realTarget.toLowerCase() : realTarget;
  if (rootCmp === targetCmp) return false;
  const rel = relative(rootCmp, targetCmp);
  return Boolean(rel) && !rel.startsWith('..') && !isAbsolute(rel);
}

export function isValidCompanionModSlug(slug) {
  return typeof slug === 'string' && COMPANION_MOD_SLUG_RE.test(slug);
}

export function isValidCompanionModId(id, { allowLegacy = true } = {}) {
  if (typeof id !== 'string') return false;
  if (id === 'agy-powertools') return false;
  if (COMPANION_MOD_ID_RE.test(id)) return true;
  return Boolean(allowLegacy && LEGACY_COMPANION_MOD_IDS.includes(id));
}

export function isValidCompanionAdapterId(id) {
  return typeof id === 'string' && SUBAGENT_ADAPTER_ID_RE.test(id) && !RESERVED_ADAPTER_ID_SET.has(id);
}

function isValidAdapterDefaultModel(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 160 || trimmed.startsWith('-')) return false;
  return !HAS_CONTROL_CHARS_RE.test(trimmed);
}

function resolveContainedNonSymlinkFile(realRoot, relPath, platform = process.platform) {
  if (typeof relPath !== 'string') return { ok: false, reason: 'invalid-entry' };
  const trimmed = relPath.trim();
  if (!trimmed || trimmed.length > 200 || trimmed.includes('\0') || trimmed.includes('\\') || HAS_CONTROL_CHARS_RE.test(trimmed)) {
    return { ok: false, reason: 'invalid-entry' };
  }
  if (trimmed.startsWith('/') || isAbsolute(trimmed)) {
    return { ok: false, reason: 'entry-path-escape' };
  }
  const normalized = trimmed.replace(/^\.\//, '');
  const parts = normalized.split('/');
  if (parts.length === 0 || parts.some(seg => !seg || seg === '.' || seg === '..')) {
    return { ok: false, reason: 'entry-path-escape' };
  }
  if (!ALLOWED_ADAPTER_ENTRY_EXT_RE.test(parts[parts.length - 1])) {
    return { ok: false, reason: 'unsupported-entry-extension' };
  }

  let cursor = realRoot;
  for (let i = 0; i < parts.length; i++) {
    cursor = join(cursor, parts[i]);
    let st;
    try {
      st = lstatSync(cursor);
    } catch (err) {
      return { ok: false, reason: err?.code === 'ENOENT' ? 'entry-missing' : 'entry-stat-failed' };
    }
    if (st.isSymbolicLink()) return { ok: false, reason: 'entry-symlink-rejected' };
    if (i < parts.length - 1) {
      if (!st.isDirectory()) return { ok: false, reason: 'invalid-entry' };
    } else if (!st.isFile()) {
      return { ok: false, reason: 'entry-not-a-file' };
    }
  }

  let realEntry;
  try {
    realEntry = realpathSync(cursor);
  } catch {
    return { ok: false, reason: 'entry-path-escape' };
  }
  if (!isPathInsideRoot(realRoot, realEntry, platform)) {
    return { ok: false, reason: 'entry-path-escape' };
  }
  return { ok: true, entry: parts.join('/'), entryPath: realEntry };
}

export function validateSubagentAdapterManifest(raw, { realModRoot, platform = process.platform } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, reason: 'invalid-adapter-manifest' };
  }
  if (raw.schemaVersion !== 1) {
    return { ok: false, reason: 'unsupported-adapter-schema' };
  }
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!isValidCompanionAdapterId(id)) {
    return { ok: false, reason: 'invalid-adapter-id' };
  }
  const runtime = raw.runtime === undefined ? 'node' : (typeof raw.runtime === 'string' ? raw.runtime.trim().toLowerCase() : '');
  if (runtime !== 'node') {
    return { ok: false, reason: 'unsupported-adapter-runtime' };
  }
  if (!realModRoot || typeof realModRoot !== 'string') {
    return { ok: false, reason: 'invalid-mod-root' };
  }
  const entryCheck = resolveContainedNonSymlinkFile(realModRoot, raw.entry, platform);
  if (!entryCheck.ok) {
    return { ok: false, reason: entryCheck.reason };
  }

  const displayName = sanitizeText(typeof raw.displayName === 'string' ? raw.displayName : '', 64) || id;
  const description = normalizeBilingualField(raw.description, 240);
  const rawDefaultModel = typeof raw.defaultModel === 'string' ? raw.defaultModel.trim() : '';
  const defaultModel = rawDefaultModel && isValidAdapterDefaultModel(rawDefaultModel) ? rawDefaultModel : '';

  const rawCaps = raw.capabilities && typeof raw.capabilities === 'object' && !Array.isArray(raw.capabilities)
    ? raw.capabilities
    : {};
  const efforts = Array.isArray(rawCaps.efforts)
    ? [...new Set(rawCaps.efforts.map(v => typeof v === 'string' ? v.trim() : '').filter(v => COMPANION_ADAPTER_EFFORTS.includes(v)))]
    : [];
  const rawPerms = Array.isArray(rawCaps.permissions)
    ? [...new Set(rawCaps.permissions.map(v => typeof v === 'string' ? v.trim() : '').filter(v => COMPANION_ADAPTER_PERMISSIONS.includes(v)))]
    : null;
  const permissions = rawPerms === null
    ? ['read-only', 'workspace-write']
    : (rawPerms.length > 0 ? rawPerms : ['read-only']);

  return {
    ok: true,
    adapter: {
      schemaVersion: 1,
      id,
      displayName,
      runtime: 'node',
      entry: entryCheck.entry,
      entryPath: entryCheck.entryPath,
      defaultModel,
      description,
      capabilities: {
        streaming: rawCaps.streaming !== false,
        resume: rawCaps.resume === true,
        images: rawCaps.images === true,
        efforts,
        permissions
      }
    }
  };
}

function sanitizePublicSubagentAdapter(adapter) {
  if (!adapter || typeof adapter !== 'object') return null;
  return {
    schemaVersion: adapter.schemaVersion,
    id: adapter.id,
    displayName: adapter.displayName,
    runtime: adapter.runtime,
    entry: adapter.entry,
    defaultModel: adapter.defaultModel || '',
    description: adapter.description || { 'zh-CN': '', en: '' },
    capabilities: {
      streaming: Boolean(adapter.capabilities?.streaming),
      resume: Boolean(adapter.capabilities?.resume),
      images: Boolean(adapter.capabilities?.images),
      efforts: Array.isArray(adapter.capabilities?.efforts) ? [...adapter.capabilities.efforts] : [],
      permissions: Array.isArray(adapter.capabilities?.permissions) ? [...adapter.capabilities.permissions] : ['read-only']
    }
  };
}

export function normalizeGithubUrl(raw, { requireRepoRoot = false } = {}) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512 || CONTROL_CHARS_RE.test(trimmed)) return '';
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return '';
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'github.com') return '';
  if (parsed.username || parsed.password || parsed.port || parsed.search || parsed.hash) return '';
  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length < 2) return '';
  if (requireRepoRoot && segments.length !== 2) return '';
  for (const seg of segments) {
    if (seg === '.' || seg === '..' || !GITHUB_SEGMENT_RE.test(seg)) return '';
  }
  return `https://github.com/${segments.join('/')}`;
}

export function isValidGithubRepoUrl(raw) {
  return Boolean(normalizeGithubUrl(raw, { requireRepoRoot: true }));
}

function readCappedUtf8File(filePath, maxBytes, expectedRealRoot = '') {
  let lst;
  try {
    lst = lstatSync(filePath);
  } catch (err) {
    return { ok: false, reason: err?.code === 'ENOENT' ? 'missing' : 'stat-failed' };
  }
  if (lst.isSymbolicLink()) return { ok: false, reason: 'symlink-rejected' };
  if (!lst.isFile()) return { ok: false, reason: 'not-a-file' };

  if (expectedRealRoot) {
    let realFile;
    try {
      realFile = realpathSync(filePath);
    } catch {
      return { ok: false, reason: 'path-escape' };
    }
    if (!isPathInsideRoot(expectedRealRoot, realFile)) {
      return { ok: false, reason: 'path-escape' };
    }
  }

  if (lst.size > maxBytes) return { ok: false, reason: 'file-too-large' };

  let fd;
  try {
    fd = openSync(filePath, 'r');
    const fst = fstatSync(fd);
    if (!fst.isFile()) return { ok: false, reason: 'not-a-file' };
    if (fst.size > maxBytes) return { ok: false, reason: 'file-too-large' };
    const buf = Buffer.allocUnsafe(maxBytes + 1);
    let offset = 0;
    while (offset < buf.length) {
      const n = readSync(fd, buf, offset, buf.length - offset, null);
      if (n <= 0) break;
      offset += n;
    }
    if (offset > maxBytes) return { ok: false, reason: 'file-too-large' };
    return { ok: true, content: buf.subarray(0, offset).toString('utf8') };
  } catch {
    return { ok: false, reason: 'read-failed' };
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch {}
    }
  }
}

function normalizeBilingualField(raw, maxLen = 320) {
  if (typeof raw === 'string') {
    const clean = sanitizeText(raw, maxLen);
    return { 'zh-CN': clean, en: clean };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { 'zh-CN': '', en: '' };
  }
  const zh = sanitizeText(raw['zh-CN'] ?? raw.zh ?? '', maxLen);
  const en = sanitizeText(raw.en ?? '', maxLen);
  return {
    'zh-CN': zh || en,
    en: en || zh
  };
}

export function validateRegistryEntry(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!isValidCompanionModId(id, { allowLegacy: true })) return null;

  const repoUrl = normalizeGithubUrl(raw.repoUrl, { requireRepoRoot: false });
  if (!repoUrl) return null;
  const repoRootUrl = repoUrl.split('/').slice(0, 5).join('/');

  let releasesUrl = `${repoRootUrl}/releases`;
  if (raw.releasesUrl !== undefined && raw.releasesUrl !== '') {
    const normalizedRel = normalizeGithubUrl(raw.releasesUrl, { requireRepoRoot: false });
    if (
      !normalizedRel ||
      (normalizedRel !== repoUrl && !normalizedRel.startsWith(`${repoUrl}/`) &&
       normalizedRel !== repoRootUrl && !normalizedRel.startsWith(`${repoRootUrl}/`))
    ) {
      return null;
    }
    releasesUrl = normalizedRel;
  }

  const name = sanitizeText(raw.name || id, 80) || id;
  const author = sanitizeText(raw.author || '', 64);
  const rawCategory = typeof raw.category === 'string' ? raw.category.trim().toLowerCase() : '';
  const category = SAFE_CATEGORY_RE.test(rawCategory) ? rawCategory : 'extension';
  const summary = normalizeBilingualField(raw.summary, 320);
  const riskNote = normalizeBilingualField(raw.riskNote, 360);
  const legacyCompatible = LEGACY_COMPANION_MOD_IDS.includes(id) || raw.legacyCompatible === true;
  const recommendedNaming = sanitizeText(raw.recommendedNaming || `${COMPANION_MOD_PREFIX}*`, 64);

  return {
    id,
    name,
    author,
    repoUrl,
    releasesUrl,
    category,
    summary,
    riskNote,
    legacyCompatible,
    recommendedNaming
  };
}

export function loadCompanionRegistry({
  pluginDir = defaultPluginDir,
  registryPath
} = {}) {
  const targetPath = registryPath || join(pluginDir, 'plugins', 'registry.json');
  const read = readCappedUtf8File(targetPath, REGISTRY_MAX_BYTES);
  if (!read.ok) {
    return {
      ok: false,
      reason: read.reason,
      schemaVersion: 1,
      namingConvention: `${COMPANION_MOD_PREFIX}<slug>`,
      legacyAllowlist: [...LEGACY_COMPANION_MOD_IDS],
      mods: [],
      rejectedCount: 0
    };
  }
  let parsed;
  try {
    parsed = JSON.parse(read.content);
  } catch {
    return {
      ok: false,
      reason: 'invalid-json',
      schemaVersion: 1,
      namingConvention: `${COMPANION_MOD_PREFIX}<slug>`,
      legacyAllowlist: [...LEGACY_COMPANION_MOD_IDS],
      mods: [],
      rejectedCount: 0
    };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || parsed.schemaVersion !== 1 || !Array.isArray(parsed.mods)) {
    return {
      ok: false,
      reason: 'invalid-schema',
      schemaVersion: 1,
      namingConvention: `${COMPANION_MOD_PREFIX}<slug>`,
      legacyAllowlist: [...LEGACY_COMPANION_MOD_IDS],
      mods: [],
      rejectedCount: 0
    };
  }
  let forkRawMods = [];
  if (!registryPath) {
    const forkRead = readCappedUtf8File(join(pluginDir, 'plugins', 'fork-registry.json'), REGISTRY_MAX_BYTES);
    if (forkRead.ok) {
      try {
        const forkParsed = JSON.parse(forkRead.content);
        if (Array.isArray(forkParsed?.mods)) forkRawMods = forkParsed.mods;
      } catch {}
    }
  }
  const mods = [];
  const seen = new Set();
  let rejectedCount = 0;
  for (const item of [...forkRawMods, ...parsed.mods]) {
    const valid = validateRegistryEntry(item);
    if (!valid || seen.has(valid.id)) {
      rejectedCount += 1;
      continue;
    }
    seen.add(valid.id);
    mods.push(valid);
  }
  return {
    ok: true,
    schemaVersion: 1,
    namingConvention: sanitizeText(parsed.namingConvention || `${COMPANION_MOD_PREFIX}<slug>`, 64),
    legacyAllowlist: [...LEGACY_COMPANION_MOD_IDS],
    mods,
    rejectedCount
  };
}

export function scanInstalledCompanionMods({
  home = homedir(),
  pluginsDir,
  curatedIds = []
} = {}) {
  const targetPluginsDir = pluginsDir || join(home, '.gemini', 'config', 'plugins');
  const skipped = [];
  const installed = [];
  const curatedSet = new Set(
    (Array.isArray(curatedIds) ? curatedIds : [])
      .filter(id => isValidCompanionModId(id, { allowLegacy: true }))
  );

  let rootStat;
  try {
    rootStat = lstatSync(targetPluginsDir);
  } catch {
    return { pluginsDir: targetPluginsDir, installed, skipped };
  }
  if (!rootStat.isDirectory() && !rootStat.isSymbolicLink()) {
    return { pluginsDir: targetPluginsDir, installed, skipped };
  }

  let realPluginsRoot;
  try {
    realPluginsRoot = realpathSync(targetPluginsDir);
  } catch {
    return { pluginsDir: targetPluginsDir, installed, skipped };
  }

  let entries;
  try {
    entries = readdirSync(realPluginsRoot, { withFileTypes: true });
  } catch {
    return { pluginsDir: targetPluginsDir, installed, skipped };
  }

  for (const entry of entries) {
    const dirName = entry.name;
    if (!dirName || dirName === 'agy-powertools' || dirName.startsWith('.')) continue;

    const looksLikeMod = dirName.startsWith(COMPANION_MOD_PREFIX);
    const recognizedId = isValidCompanionModId(dirName, { allowLegacy: true }) || curatedSet.has(dirName);
    if (!recognizedId) {
      if (looksLikeMod) skipped.push({ id: dirName, reason: 'invalid-slug' });
      continue;
    }

    const entryPath = join(realPluginsRoot, dirName);
    let entryStat;
    try {
      entryStat = lstatSync(entryPath);
    } catch {
      skipped.push({ id: dirName, reason: 'stat-failed' });
      continue;
    }
    if (entryStat.isSymbolicLink()) {
      skipped.push({ id: dirName, reason: 'symlink-rejected' });
      continue;
    }
    if (!entryStat.isDirectory()) continue;

    let realEntryPath;
    try {
      realEntryPath = realpathSync(entryPath);
    } catch {
      skipped.push({ id: dirName, reason: 'path-escape' });
      continue;
    }
    if (!isPathInsideRoot(realPluginsRoot, realEntryPath)) {
      skipped.push({ id: dirName, reason: 'path-escape' });
      continue;
    }

    const manifestPath = join(realEntryPath, 'plugin.json');
    const read = readCappedUtf8File(manifestPath, PLUGIN_JSON_MAX_BYTES, realPluginsRoot);
    if (!read.ok) {
      skipped.push({
        id: dirName,
        reason: read.reason === 'file-too-large' ? 'plugin-json-too-large' : read.reason
      });
      continue;
    }

    let manifest;
    try {
      manifest = JSON.parse(read.content);
    } catch {
      skipped.push({ id: dirName, reason: 'invalid-manifest' });
      continue;
    }
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
      skipped.push({ id: dirName, reason: 'invalid-manifest' });
      continue;
    }

    const manifestName = typeof manifest.name === 'string' ? manifest.name.trim() : '';
    if (manifestName && (manifestName === 'agy-powertools' || !isValidCompanionModId(manifestName, { allowLegacy: true }))) {
      skipped.push({ id: dirName, reason: 'invalid-manifest-name' });
      continue;
    }

    const version = sanitizeText(typeof manifest.version === 'string' ? manifest.version : '', 48);
    const displayName = sanitizeText(typeof manifest.displayName === 'string' ? manifest.displayName : '', 80);
    const description = sanitizeText(typeof manifest.description === 'string' ? manifest.description : '', 280);
    const rawAuthor = typeof manifest.author === 'string'
      ? manifest.author
      : (typeof manifest.author?.name === 'string' ? manifest.author.name : '');
    const author = sanitizeText(rawAuthor, 64);

    let subagentAdapter = null;
    let subagentAdapterError = '';
    const adapterManifestPath = join(realEntryPath, SUBAGENT_ADAPTER_FILENAME);
    const adapterRead = readCappedUtf8File(adapterManifestPath, SUBAGENT_ADAPTER_MAX_BYTES, realEntryPath);
    if (adapterRead.ok) {
      let adapterRaw;
      try {
        adapterRaw = JSON.parse(adapterRead.content);
      } catch {
        subagentAdapterError = 'invalid-adapter-json';
      }
      if (!subagentAdapterError) {
        const checked = validateSubagentAdapterManifest(adapterRaw, { realModRoot: realEntryPath });
        if (checked.ok) {
          subagentAdapter = checked.adapter;
        } else {
          subagentAdapterError = checked.reason;
        }
      }
    } else if (adapterRead.reason !== 'missing') {
      subagentAdapterError = adapterRead.reason === 'file-too-large'
        ? 'adapter-manifest-too-large'
        : adapterRead.reason;
    }

    installed.push({
      id: dirName,
      name: displayName || manifestName || dirName,
      manifestName: manifestName || dirName,
      version,
      description,
      author,
      legacyCompatible: LEGACY_COMPANION_MOD_IDS.includes(dirName),
      path: join(targetPluginsDir, dirName),
      ...(subagentAdapter ? { subagentAdapter } : {}),
      ...(subagentAdapterError ? { subagentAdapterError } : {})
    });
  }

  installed.sort((a, b) => a.id.localeCompare(b.id));
  return { pluginsDir: targetPluginsDir, installed, skipped };
}

export function discoverCompanionSubagentAdapters({
  home = homedir(),
  pluginsDir,
  trustedModIds = []
} = {}) {
  const scan = scanInstalledCompanionMods({ home, pluginsDir });
  const trustedSet = new Set(
    (Array.isArray(trustedModIds) ? trustedModIds : [])
      .map(id => typeof id === 'string' ? id.trim() : '')
      .filter(id => isValidCompanionModId(id, { allowLegacy: true }))
  );
  const adapters = [];
  const skipped = [...scan.skipped];
  const seenAdapterIds = new Set();

  for (const mod of scan.installed) {
    if (mod.subagentAdapterError) {
      skipped.push({ id: mod.id, reason: mod.subagentAdapterError });
      continue;
    }
    if (!mod.subagentAdapter) continue;
    const adapter = mod.subagentAdapter;
    if (seenAdapterIds.has(adapter.id)) {
      skipped.push({ id: mod.id, reason: `duplicate-adapter-id:${adapter.id}` });
      continue;
    }
    seenAdapterIds.add(adapter.id);
    adapters.push({
      ...adapter,
      modId: mod.id,
      modName: mod.name || mod.id,
      modVersion: mod.version || '',
      trusted: trustedSet.has(mod.id)
    });
  }

  return {
    ok: true,
    pluginsDir: scan.pluginsDir,
    adapters,
    skipped
  };
}

export function buildCompanionModInstallPrompt(mod, language = 'zh-CN') {
  const repoUrl = normalizeGithubUrl(mod?.repoUrl, { requireRepoRoot: false });
  if (!repoUrl) return '';
  const modName = sanitizeText(mod?.name || mod?.id || '', 80) || 'companion plugin';
  const isSubdir = repoUrl.includes('/tree/');
  const isZh = typeof language === 'string' && language.toLowerCase().startsWith('zh');
  if (isZh) {
    if (isSubdir) {
      return `请帮我安装或更新 Antigravity 伴生插件 ${modName}：${repoUrl} 。拉取该仓库对应子目录并执行其中的安装脚本（并排安装到 ~/.gemini/config/plugins/ 目录），保留 agy-powertools、其他已安装插件、账户设置和聊天记录，不要强制退出当前客户端。安装后核对 plugin.json 版本并告诉我结果；需要重启时最后提醒我。`;
    }
    return `请帮我审阅并安装 Antigravity 社区伴生插件 ${modName}：${repoUrl} 。先阅读仓库的 README、安装说明与源码权限范围（不要修改 app.asar，不要读取或导入原始 Refresh Token）。确认安全后按仓库说明并排安装到 ~/.gemini/config/plugins/ 目录，保留 agy-powertools、其他已安装插件、账户设置和聊天记录，不要强制退出当前客户端。安装后核对 plugin.json 版本并告诉我结果；需要重启时最后提醒我。`;
  }
  if (isSubdir) {
    return `Please install or update the Antigravity companion plugin ${modName} from ${repoUrl} . Fetch that repository subdirectory and run its installer side-by-side into ~/.gemini/config/plugins/ while keeping agy-powertools, all other plugins, account settings, and chat history intact, and do not force-close the running client. Verify plugin.json afterward and let me know if an Antigravity restart is needed.`;
  }
  return `Please review and install the Antigravity companion plugin ${modName} from ${repoUrl} . First read its README, installation instructions, and runtime/network scope (do not patch app.asar and do not import raw Refresh Tokens). Once verified, install it side-by-side inside ~/.gemini/config/plugins/ while keeping agy-powertools, all other plugins, account settings, and chat history intact, and do not force-close the running client. Verify plugin.json afterward and let me know if an Antigravity restart is needed.`;
}

export function listCompanionMods({
  home = homedir(),
  pluginDir = defaultPluginDir,
  registryPath,
  pluginsDir
} = {}) {
  const registry = loadCompanionRegistry({ pluginDir, registryPath });
  const curatedIds = registry.mods.map(m => m.id);
  const scan = scanInstalledCompanionMods({ home, pluginsDir, curatedIds });
  const installedById = new Map(scan.installed.map(item => [item.id, item]));

  const mods = [];
  const seen = new Set();

  for (const entry of registry.mods) {
    const local = installedById.get(entry.id) || null;
    seen.add(entry.id);
    mods.push({
      ...entry,
      source: 'curated',
      installed: Boolean(local),
      installedVersion: local?.version || '',
      installedPath: local?.path || '',
      ...(local?.subagentAdapter ? { subagentAdapter: sanitizePublicSubagentAdapter(local.subagentAdapter) } : {}),
      ...(local?.subagentAdapterError ? { subagentAdapterError: local.subagentAdapterError } : {}),
      installPrompt: {
        'zh-CN': buildCompanionModInstallPrompt(entry, 'zh-CN'),
        en: buildCompanionModInstallPrompt(entry, 'en')
      }
    });
  }

  for (const local of scan.installed) {
    if (seen.has(local.id)) continue;
    seen.add(local.id);
    mods.push({
      id: local.id,
      name: local.name || local.id,
      author: local.author || '',
      repoUrl: '',
      releasesUrl: '',
      category: 'local',
      summary: {
        'zh-CN': local.description || '已在本机插件目录检测到的社区伴生插件（未收录于官方精选目录）。',
        en: local.description || 'Locally installed companion plugin detected in your plugins directory (not listed in the curated directory).'
      },
      riskNote: {
        'zh-CN': '本地第三方扩展插件，独立运行于 ~/.gemini/config/plugins/。请自行确认其源码来源与权限范围。',
        en: 'Local third-party companion plugin running side-by-side in ~/.gemini/config/plugins/. Verify its source and runtime scope independently.'
      },
      legacyCompatible: local.legacyCompatible,
      recommendedNaming: `${COMPANION_MOD_PREFIX}*`,
      source: 'local',
      installed: true,
      installedVersion: local.version || '',
      installedPath: local.path,
      ...(local.subagentAdapter ? { subagentAdapter: sanitizePublicSubagentAdapter(local.subagentAdapter) } : {}),
      ...(local.subagentAdapterError ? { subagentAdapterError: local.subagentAdapterError } : {}),
      installPrompt: null
    });
  }

  const installedCount = mods.filter(m => m.installed).length;
  const localUnlistedCount = mods.filter(m => m.source === 'local').length;
  return {
    ok: true,
    namingConvention: registry.namingConvention,
    legacyAllowlist: [...LEGACY_COMPANION_MOD_IDS],
    pluginsDir: scan.pluginsDir,
    docsUrl: COMPANION_DOCS_URL,
    mods,
    skipped: scan.skipped,
    counts: {
      total: mods.length,
      curated: registry.mods.length,
      installed: installedCount,
      localUnlisted: localUnlistedCount
    }
  };
}

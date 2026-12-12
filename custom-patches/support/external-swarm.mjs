import { randomUUID } from 'node:crypto';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { atomicWriteJson } from './atomic-fs.mjs';
import { isAgentApiWakeAvailable, sendAgentApiWakeMessage } from './external-wakeup.mjs';
import { createAiProvidersStore } from './ai-providers-store.mjs';
import {
  abortWorker as signalAbortWorker,
  createExternalAgentService,
  EXTERNAL_PERMISSIONS,
  normalizeConversationId,
  parseExternalTarget,
  readExternalSubagentSettings,
  updateSwarmSessionTarget
} from './external-agent.mjs';

const OPEN_BOARD_LINK = '[Open the Swarm UI](sidecar://swarm/swarm_board/?auto_open=false)';
const MEMBER_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,23}$/;
const MENTION_RE = /(?:^|[^\w-])@([a-z0-9][a-z0-9_-]*)(?=$|[^\w-])/gi;
const DAEMON_HEARTBEAT_TTL_MS = 10_000;
const DAEMON_HEARTBEAT_WRITE_INTERVAL_MS = 4_000;
const LOCK_STALE_MS = 5_000;
const LOCK_TIMEOUT_MS = 2_500;
const MAX_AUTO_POST_CHARS = 4_000;
const MAX_EXTERNAL_CHAIN_HOPS = 4;
const SLEEP_BUF = new Int32Array(new SharedArrayBuffer(4));

export const EXTERNAL_SWARM_TOOL_DEFINITION = Object.freeze({
  name: 'external_swarm',
  description: 'Manage external API and Codex members inside the native Antigravity /swarm board (or spin up an identical shared-board swarm when /swarm is not started). Supports add, post, read, status, model, kill, and title. External members share members.json and board.jsonl, wake automatically on @mentions, and appear live in the native Swarm UI.',
  inputSchema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['status', 'add', 'post', 'read', 'model', 'kill', 'title'],
        description: 'Swarm operation to execute.'
      },
      name: {
        type: 'string',
        description: 'Roster member name (lowercase a-z, 0-9, -, _, up to 24 chars; cannot be all, coordinator, or coordinator-*). Used for add, model, and kill.'
      },
      target: {
        type: 'string',
        description: 'External model target: <providerId>::<model>, <providerLabel>/<model>, codex, codex::default, or codex::<slug>. Defaults to user configured externalWorkerTarget.'
      },
      brief: {
        type: 'string',
        description: 'Task brief posted publicly as @<name> on the shared board when adding a member.'
      },
      tasks: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional per-worker task slices for add (<name>-1 through <name>-k), each combined with brief.'
      },
      n: {
        type: 'integer',
        description: 'Optional number of homogeneous workers for add (<name>-1 through <name>-n).'
      },
      text: {
        type: 'string',
        description: 'Message content for action=post.'
      },
      agent: {
        type: 'string',
        description: 'Sender name for action=post (defaults to coordinator).'
      },
      since: {
        type: 'integer',
        description: 'Return messages after this sequence number for action=read.'
      },
      limit: {
        type: 'integer',
        description: 'Maximum number of messages to return for action=read (default 20).'
      },
      seqs: {
        type: 'array',
        items: { type: 'integer' },
        description: 'Exact sequence numbers to fetch for action=read.'
      },
      title: {
        type: 'string',
        description: 'Swarm title for action=title (or optional initial title on action=add).'
      },
      cwd: {
        type: 'string',
        description: 'Absolute workspace directory for external workers.'
      },
      permission: {
        type: 'string',
        enum: [...EXTERNAL_PERMISSIONS],
        description: 'Requested permission tier (clamped by user settings ceiling; full-access is Codex-only and requires explicit opt-in).'
      },
      reasoningEffort: {
        type: 'string',
        description: 'Optional reasoning effort override.'
      },
      serviceTier: {
        type: 'string',
        description: 'Optional Codex service tier override.'
      },
      conversationId: {
        type: 'string',
        description: 'Optional owning Antigravity conversation ID (swarmId); auto-detected when omitted.'
      },
      parentConversationId: {
        type: 'string',
        description: 'Alias of conversationId for owning Antigravity conversation.'
      }
    },
    required: ['action'],
    additionalProperties: false
  }
});

function defaultDataDir(home = homedir()) {
  return join(home, '.gemini', 'antigravity', 'plugin_data', 'agy-powertools');
}

function inferAppDataDir({ dataDir, appDataDir, home = homedir(), env = process.env } = {}) {
  if (typeof appDataDir === 'string' && appDataDir.trim()) {
    return resolve(appDataDir.trim());
  }
  const cleanDataDir = typeof dataDir === 'string' && dataDir.trim() ? resolve(dataDir.trim()) : '';
  if (cleanDataDir && basename(dirname(cleanDataDir)).toLowerCase() === 'plugin_data') {
    return dirname(dirname(cleanDataDir));
  }
  const fromEnv = (env?.ANTIGRAVITY_APP_DATA_DIR || env?.AGY_APP_DATA_DIR || '').trim();
  if (fromEnv) return resolve(fromEnv);
  return join(home, '.gemini', 'antigravity');
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

function formatLocalTime(ts) {
  const d = new Date(ts);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function formatIsoUtc(ts) {
  return new Date(ts).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function sleepSync(ms) {
  try {
    Atomics.wait(SLEEP_BUF, 0, 0, ms);
  } catch {
    const end = Date.now() + ms;
    while (Date.now() < end) { /* fallback spin */ }
  }
}

function readJsonSafe(filePath, fallback = null) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function validateMemberName(raw) {
  const name = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!name || !MEMBER_NAME_RE.test(name)) {
    return { ok: false, error: `Invalid member name "${raw || ''}": must match ^[a-z0-9][a-z0-9_-]{0,23}$` };
  }
  if (name === 'all' || name === 'coordinator' || name.startsWith('coordinator-')) {
    return { ok: false, error: `Reserved member name "${name}" cannot be used for external workers` };
  }
  return { ok: true, name };
}

function extractMentions(text) {
  const found = new Set();
  const str = String(text || '');
  MENTION_RE.lastIndex = 0;
  let match;
  while ((match = MENTION_RE.exec(str))) {
    found.add(match[1].toLowerCase());
  }
  return found;
}

function messageTargetsMember(msg, memberName) {
  if (!msg || typeof msg.text !== 'string') return false;
  const sender = String(msg.agent || '').trim().toLowerCase();
  const self = String(memberName || '').trim().toLowerCase();
  if (!self || sender === self) return false;
  const mentions = extractMentions(msg.text);
  if (mentions.has('all') || mentions.has(self)) return true;
  const groupMatch = self.match(/^(.+)-\d+$/);
  if (groupMatch && mentions.has(groupMatch[1])) return true;
  return false;
}

function messageMentionsCoordinator(text) {
  const mentions = extractMentions(text);
  return mentions.has('coordinator') || mentions.has('all');
}

function truncateText(text, maxChars) {
  const s = String(text || '').trim();
  if (s.length <= maxChars) return s;
  return `${s.slice(0, Math.max(0, maxChars - 16)).trimEnd()}\n...(truncated)`;
}

function readBoardEntries(swarmDir) {
  const boardPath = join(swarmDir, 'board.jsonl');
  if (!existsSync(boardPath)) return [];
  let raw = '';
  try {
    raw = readFileSync(boardPath, 'utf8');
  } catch {
    return [];
  }
  const lines = raw.split(/\r?\n/);
  const entries = [];
  let lineNo = 0;
  for (const line of lines) {
    if (!line.trim()) continue;
    lineNo += 1;
    try {
      const parsed = JSON.parse(line);
      if (parsed && typeof parsed === 'object') {
        entries.push({ ...parsed, _line: lineNo });
      }
    } catch { /* 跳过半写入或损坏行 */ }
  }
  return entries;
}

function stripInternalEntry(entry) {
  const { _line: _ignored, ...rest } = entry;
  return rest;
}

function readLiveStatusRecord(dataDir, sessionId) {
  if (!sessionId) return null;
  const filePath = join(dataDir, 'external-workers', 'live-status', `${sessionId}.json`);
  const wrapped = readJsonSafe(filePath, null);
  if (wrapped && wrapped.record && typeof wrapped.record === 'object') {
    return wrapped.record;
  }
  return null;
}

function allocateSwarmSessionId(backend) {
  const prefix = backend === 'codex' ? 'codex' : 'ext';
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

function countConsecutiveExternalHops(entries, externalNames, upToLine) {
  let hops = 0;
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const item = entries[i];
    if (!item || item._line > upToLine) continue;
    if (item.kind === 'guard') continue;
    const sender = String(item.agent || '').trim();
    if (!sender || !externalNames.has(sender)) break;
    hops += 1;
  }
  return hops;
}

export function createExternalSwarmService({
  dataDir = defaultDataDir(),
  appDataDir,
  isDaemon = false,
  externalAgent,
  providerStore,
  onWakeCoordinator,
  canWakeCoordinator = () => true,
  onStateChange,
  maxExternalChainHops = MAX_EXTERNAL_CHAIN_HOPS,
  now = () => Date.now(),
  env = process.env,
  home = homedir()
} = {}) {
  const resolvedDataDir = resolve(dataDir);
  const resolvedAppDataDir = inferAppDataDir({ dataDir: resolvedDataDir, appDataDir, home, env });
  const workersRoot = join(resolvedDataDir, 'external-workers');
  const linksPath = join(workersRoot, 'swarm-links.json');
  const daemonPath = join(workersRoot, 'swarm-daemon.json');
  const lockDir = join(workersRoot, '.swarm.lock');
  const lockOwnerPath = join(lockDir, 'owner.json');
  const chainHopLimit = Number.isInteger(maxExternalChainHops) && maxExternalChainHops > 0
    ? maxExternalChainHops
    : MAX_EXTERNAL_CHAIN_HOPS;

  const store = providerStore || createAiProvidersStore(resolvedDataDir);
  const agent = externalAgent || createExternalAgentService({ dataDir: resolvedDataDir, home, env, providerStore: store, now });

  const activeTurnControllers = new Map();
  const boardStatCache = new Map();
  let lastHeartbeatAt = 0;
  let disposed = false;

  function withSwarmLock(fn) {
    mkdirSync(workersRoot, { recursive: true, mode: 0o700 });
    const deadline = Date.now() + LOCK_TIMEOUT_MS;
    const token = randomUUID();
    let acquired = false;
    while (!acquired) {
      try {
        mkdirSync(lockDir, { mode: 0o700 });
        try {
          writeFileSync(lockOwnerPath, JSON.stringify({
            pid: process.pid,
            token,
            createdAt: Date.now()
          }), { encoding: 'utf8', mode: 0o600 });
        } catch {
          try { rmSync(lockDir, { recursive: true, force: true }); } catch {}
          throw new Error('Failed to write external swarm lock owner');
        }
        acquired = true;
      } catch (err) {
        if (err?.code !== 'EEXIST') throw err;
        let reclaimed = false;
        try {
          const owner = readJsonSafe(lockOwnerPath, null);
          const ownerPid = Number(owner?.pid);
          if (Number.isInteger(ownerPid) && ownerPid > 0) {
            if (!isPidAlive(ownerPid)) {
              rmSync(lockDir, { recursive: true, force: true });
              reclaimed = true;
            }
          } else {
            const st = statSync(lockDir);
            if (Date.now() - st.mtimeMs > LOCK_STALE_MS) {
              rmSync(lockDir, { recursive: true, force: true });
              reclaimed = true;
            }
          }
        } catch {
          // 锁目录在并发检查期间被释放或不可读时，继续受 deadline 约束重试
        }
        if (reclaimed) continue;
        if (Date.now() >= deadline) {
          throw Object.assign(new Error('Timed out acquiring external swarm lock'), { code: 'swarm-lock-timeout' });
        }
        sleepSync(8);
      }
    }
    try {
      return fn();
    } finally {
      try {
        const owner = readJsonSafe(lockOwnerPath, null);
        if (owner?.token === token) {
          rmSync(lockDir, { recursive: true, force: true });
        }
      } catch {}
    }
  }

  function readLinksUnlocked() {
    const raw = readJsonSafe(linksPath, null);
    if (raw && typeof raw === 'object' && raw.swarms && typeof raw.swarms === 'object') {
      return raw;
    }
    return { version: 1, updatedAt: 0, swarms: {} };
  }

  function writeLinksUnlocked(data) {
    atomicWriteJson(linksPath, {
      version: 1,
      updatedAt: now(),
      swarms: data.swarms || {}
    }, { mode: 0o600, dirMode: 0o700 });
  }

  function resolveSwarmDir(swarmId) {
    return join(resolvedAppDataDir, 'brain', swarmId, '.system_generated', 'swarm');
  }

  function ensureSwarmFilesUnlocked(swarmId, { title = '' } = {}) {
    const swarmDir = resolveSwarmDir(swarmId);
    mkdirSync(swarmDir, { recursive: true });
    const swarmJsonPath = join(swarmDir, 'swarm.json');
    const membersPath = join(swarmDir, 'members.json');
    const boardPath = join(swarmDir, 'board.jsonl');
    // Only a new board created entirely by this bridge is known to lack a native listener.
    const standalone = !existsSync(swarmJsonPath) && !existsSync(membersPath) && !existsSync(boardPath);
    if (!existsSync(swarmJsonPath)) {
      atomicWriteJson(swarmJsonPath, {
        version: 1,
        backend: 'local',
        swarm_id: swarmId,
        created_at: formatIsoUtc(now())
      });
    }
    const existingMembers = readJsonSafe(membersPath, null);
    if (!existingMembers || typeof existingMembers !== 'object') {
      atomicWriteJson(membersPath, {
        title: String(title || '').trim(),
        members: {
          coordinator: {
            ...(standalone ? { powertools_standalone: true } : {}),
            conversation_id: swarmId,
            role: 'coordinator',
            model: '',
            desired_state: 'RUNNING',
            phase: 'RUNNING',
            killed: false,
            wake_mode: 'mentions',
            wait_since: 0,
            last_read_seq: 0,
            last_nudged_seq: 0,
            last_park_blocked_seq: 0
          }
        }
      });
    } else if (title && !existingMembers.title) {
      atomicWriteJson(membersPath, { ...existingMembers, title: String(title).trim() });
    }
    if (!existsSync(boardPath)) {
      appendFileSync(boardPath, '', 'utf8');
    }
    return swarmDir;
  }

  function buildRosterEntry(existing, linkMember, overrides = {}) {
    const prev = (existing && typeof existing === 'object') ? existing : {};
    const killed = overrides.killed !== undefined ? Boolean(overrides.killed) : Boolean(linkMember?.killed);
    const working = overrides.working !== undefined ? Boolean(overrides.working) : false;
    const daemonOnline = isDaemonAlive();
    const displayModel = linkMember?.displayModel || linkMember?.modelLabel || linkMember?.target || prev.model || '';
    const wakeMode = killed ? 'mentions' : (overrides.wake_mode || (working ? 'working' : (prev.wake_mode || 'mentions')));
    const memberState = killed
      ? 'killed'
      : (working ? 'working' : (overrides.state || (daemonOnline ? 'waiting' : (prev.state || 'waiting'))));
    return {
      ...prev,
      conversation_id: typeof prev.conversation_id === 'string' ? prev.conversation_id : '',
      role: prev.role || 'worker',
      model: displayModel,
      desired_model: displayModel,
      applied_model: displayModel,
      state: memberState,
      desired_state: killed ? 'KILLED' : 'RUNNING',
      phase: killed ? 'KILLED' : 'RUNNING',
      killed,
      wake_mode: wakeMode,
      wait_since: overrides.wait_since !== undefined ? overrides.wait_since : (Number(prev.wait_since) || 0),
      last_read_seq: overrides.last_read_seq !== undefined ? overrides.last_read_seq : (Number(prev.last_read_seq) || 0),
      last_nudged_seq: Number(prev.last_nudged_seq) || 0,
      last_park_blocked_seq: Number(prev.last_park_blocked_seq) || 0
    };
  }

  function upsertMemberRosterUnlocked(swarmDir, name, linkMember, overrides = {}) {
    const membersPath = join(swarmDir, 'members.json');
    const roster = readJsonSafe(membersPath, null) || { title: '', members: {} };
    if (!roster.members || typeof roster.members !== 'object') roster.members = {};
    roster.members[name] = buildRosterEntry(roster.members[name], linkMember, overrides);
    atomicWriteJson(membersPath, roster);
    return roster;
  }

  function postBoardUnlocked(swarmDir, { agent: sender, text, kind = '' }) {
    const entries = readBoardEntries(swarmDir);
    let maxSeq = 0;
    for (const item of entries) {
      const s = Number(item.seq);
      if (Number.isFinite(s) && s > maxSeq) maxSeq = s;
    }
    const nextSeq = Math.max(maxSeq, entries.length) + 1;
    const msg = {
      seq: nextSeq,
      agent: String(sender || 'coordinator').trim() || 'coordinator',
      text: String(text || ''),
      time: formatLocalTime(now()),
      ...(kind ? { kind } : {}),
      request_id: randomUUID()
    };
    const boardPath = join(swarmDir, 'board.jsonl');
    appendFileSync(boardPath, `${JSON.stringify(msg)}\n`, 'utf8');
    return { msg, lineIndex: entries.length + 1 };
  }

  function writeDaemonHeartbeat(force = false) {
    if (!isDaemon || disposed) return;
    const ts = now();
    if (!force && ts - lastHeartbeatAt < DAEMON_HEARTBEAT_WRITE_INTERVAL_MS) return;
    lastHeartbeatAt = ts;
    try {
      atomicWriteJson(daemonPath, { pid: process.pid, updatedAt: ts }, { mode: 0o600, dirMode: 0o700 });
    } catch { /* 心跳写盘失败不阻塞主流程 */ }
  }

  function isDaemonAlive() {
    if (isDaemon) return true;
    const info = readJsonSafe(daemonPath, null);
    if (!info || !Number.isInteger(info.pid)) return false;
    if (now() - (Number(info.updatedAt) || 0) > DAEMON_HEARTBEAT_TTL_MS) return false;
    return isPidAlive(info.pid);
  }

  function emitStateChange(swarmId) {
    if (typeof onStateChange === 'function') {
      try { onStateChange(swarmId); } catch {}
    }
  }

  function notifyWakeCoordinator({ swarmId, seq, agent: sender, text }) {
    if (disposed || !Number.isSafeInteger(seq) || seq < 1 || !canWakeCoordinator()) return;
    if (!onWakeCoordinator && !isAgentApiWakeAvailable(env)) return;
    try {
      const claimed = withSwarmLock(() => {
        const dir = resolveSwarmDir(swarmId);
        const roster = readJsonSafe(join(dir, 'members.json'), null)?.members;
        const owner = roster?.coordinator;
        // An unmarked (including legacy) board or a native takeover belongs to /swarm.
        if (!owner?.powertools_standalone || owner.conversation_id !== swarmId || owner.killed
            || owner.model || owner.last_nudged_seq > 0 || owner.last_read_seq >= seq
            || Object.entries(roster).some(([name, m]) => name !== 'coordinator' && m?.conversation_id)) return false;
        // Reserve before dispatch. A timeout does not establish non-delivery. Both the
        // MCP and daemon processes share this watermark, even across restarts.
        const path = join(workersRoot, 'swarm-wakes', `${swarmId}.json`);
        if (readJsonSafe(path, null)?.seq >= seq) return false;
        atomicWriteJson(path, { seq }, { mode: 0o600, dirMode: 0o700 });
        return true;
      });
      if (!claimed) return;
      const result = onWakeCoordinator
        ? onWakeCoordinator({ swarmId, seq, agent: sender, text })
        : sendAgentApiWakeMessage({
            recipientId: swarmId, title: 'Swarm board', env,
            content: `[swarm] new board message #${seq}. Call external_swarm with action=read.`
          });
      void Promise.resolve(result).catch(() => {});
    } catch { /* The post is durable. Never retry via a user message. */ }
  }

  function loadProvidersSafe() {
    try {
      const list = typeof store?.list === 'function' ? store.list() : [];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  function readConfiguredDefaultTarget() {
    const settings = readJsonSafe(join(resolvedDataDir, 'settings.json'), null);
    return typeof settings?.externalWorkerTarget === 'string' ? settings.externalWorkerTarget.trim() : '';
  }

  function setMemberTarget(member, { target, backend, providerLabel, modelLabel, displayModel }) {
    Object.assign(member, { target, backend, providerLabel, modelLabel, displayModel });
  }

  function resolveSwarmTarget(rawTarget) {
    let input = typeof rawTarget === 'string' ? rawTarget.trim() : '';
    if (!input) {
      input = readConfiguredDefaultTarget();
    }
    if (!input) {
      return {
        ok: true,
        target: '',
        backend: 'api',
        providerLabel: 'Default',
        modelLabel: 'default',
        displayModel: 'external/default'
      };
    }

    const lower = input.toLowerCase();
    if (lower === 'codex' || lower === 'codex::default' || lower === 'codex/default') {
      return {
        ok: true,
        target: 'codex::default',
        backend: 'codex',
        providerLabel: 'OpenAI Codex',
        modelLabel: 'default',
        displayModel: 'codex/default'
      };
    }
    if (lower.startsWith('codex::')) {
      const slug = input.slice(7).trim() || 'default';
      return {
        ok: true,
        target: `codex::${slug}`,
        backend: 'codex',
        providerLabel: 'OpenAI Codex',
        modelLabel: slug,
        displayModel: `codex/${slug}`
      };
    }
    if (lower.startsWith('codex/')) {
      const slug = input.slice(6).trim() || 'default';
      return {
        ok: true,
        target: `codex::${slug}`,
        backend: 'codex',
        providerLabel: 'OpenAI Codex',
        modelLabel: slug,
        displayModel: `codex/${slug}`
      };
    }

    const providers = loadProvidersSafe();
    const findProviderByKey = key => {
      const clean = String(key || '').trim().toLowerCase();
      if (!clean) return null;
      return providers.find(p => String(p?.id || '').toLowerCase() === clean)
        || providers.find(p => String(p?.name || '').trim().toLowerCase() === clean)
        || null;
    };
    const findProviderByModel = modelId => {
      const clean = String(modelId || '').trim().toLowerCase();
      if (!clean) return null;
      for (const p of providers) {
        const models = Array.isArray(p?.models) ? p.models : [];
        const matched = models.find(m => {
          const id = typeof m === 'string' ? m : (m?.id || m?.model || '');
          return String(id).trim().toLowerCase() === clean;
        });
        if (matched) {
          const exact = typeof matched === 'string' ? matched : (matched?.id || matched?.model || modelId);
          return { provider: p, model: exact };
        }
      }
      return null;
    };

    const parsed = parseExternalTarget(input);
    if (parsed.kind === 'api') {
      const prov = findProviderByKey(parsed.providerId);
      const providerLabel = (prov?.name || parsed.providerId || 'API').trim();
      const modelLabel = parsed.model;
      return {
        ok: true,
        target: `${prov?.id || parsed.providerId}::${modelLabel}`,
        backend: 'api',
        providerLabel,
        modelLabel,
        displayModel: `${providerLabel}/${modelLabel}`
      };
    }

    // 支持 providerLabel/model 写法，或模型自身含斜杠（如 ar/gpt-6.2-sol）。
    const slashIdx = input.indexOf('/');
    if (slashIdx > 0 && slashIdx < input.length - 1) {
      const prefix = input.slice(0, slashIdx).trim();
      const rest = input.slice(slashIdx + 1).trim();
      const byPrefix = findProviderByKey(prefix);
      if (byPrefix) {
        const providerLabel = (byPrefix.name || byPrefix.id || prefix).trim();
        return {
          ok: true,
          target: `${byPrefix.id}::${rest}`,
          backend: 'api',
          providerLabel,
          modelLabel: rest,
          displayModel: `${providerLabel}/${rest}`
        };
      }
      const byFullModel = findProviderByModel(input);
      if (byFullModel) {
        const providerLabel = (byFullModel.provider.name || byFullModel.provider.id || prefix).trim();
        return {
          ok: true,
          target: `${byFullModel.provider.id}::${byFullModel.model}`,
          backend: 'api',
          providerLabel,
          modelLabel: byFullModel.model,
          displayModel: byFullModel.model.includes('/') ? byFullModel.model : `${providerLabel}/${byFullModel.model}`
        };
      }
      return {
        ok: true,
        target: `${prefix}::${rest}`,
        backend: 'api',
        providerLabel: prefix,
        modelLabel: rest,
        displayModel: `${prefix}/${rest}`
      };
    }

    // 单段模型名：在所有已配置 provider 中按模型表检索，否则挂到默认 Direct-API provider。
    const byModel = findProviderByModel(input);
    if (byModel) {
      const providerLabel = (byModel.provider.name || byModel.provider.id || 'API').trim();
      return {
        ok: true,
        target: `${byModel.provider.id}::${byModel.model}`,
        backend: 'api',
        providerLabel,
        modelLabel: byModel.model,
        displayModel: `${providerLabel}/${byModel.model}`
      };
    }
    const defParsed = parseExternalTarget(readConfiguredDefaultTarget());
    if (defParsed.kind === 'api') {
      const prov = findProviderByKey(defParsed.providerId);
      const providerLabel = (prov?.name || defParsed.providerId || 'API').trim();
      return {
        ok: true,
        target: `${prov?.id || defParsed.providerId}::${input}`,
        backend: 'api',
        providerLabel,
        modelLabel: input,
        displayModel: `${providerLabel}/${input}`
      };
    }
    if (providers.length > 0 && providers[0]?.id) {
      const prov = providers[0];
      const providerLabel = (prov.name || prov.id || 'API').trim();
      return {
        ok: true,
        target: `${prov.id}::${input}`,
        backend: 'api',
        providerLabel,
        modelLabel: input,
        displayModel: `${providerLabel}/${input}`
      };
    }

    return {
      ok: true,
      target: input,
      backend: 'api',
      providerLabel: 'API',
      modelLabel: input,
      displayModel: input
    };
  }

  function resolveSwarmId(params = {}, context = {}) {
    return normalizeConversationId(
      params.conversationId
      || params.parentConversationId
      || params.swarmId
      || context.parentConversationId
      || context.conversationId
      || ''
    );
  }

  function resolveCwdForSwarm(params = {}, context = {}, swarmEntry = null, swarmId = '') {
    const explicit = typeof params.cwd === 'string' && params.cwd.trim() ? params.cwd.trim() : '';
    if (explicit) return explicit;
    const ctxCwd = typeof context.cwd === 'string' && context.cwd.trim() ? context.cwd.trim() : '';
    if (ctxCwd) return ctxCwd;
    if (typeof swarmEntry?.cwd === 'string' && swarmEntry.cwd.trim()) return swarmEntry.cwd.trim();
    if (swarmId) {
      const activeCtx = readJsonSafe(join(resolvedDataDir, 'external-workers', 'active-context.json'), null);
      if (Array.isArray(activeCtx?.windows)) {
        const win = activeCtx.windows.find(w => w?.conversationId === swarmId && w?.cwd);
        if (win?.cwd) return String(win.cwd).trim();
      }
    }
    return process.cwd();
  }

  function buildSwarmPromptContext({ swarmId, memberName, roster, unreadEntries, isCodex }) {
    const peers = Object.entries(roster?.members || {})
      .filter(([, m]) => !m?.killed)
      .map(([n, m]) => `@${n} (${m?.role || 'worker'}${m?.model ? `, ${m.model}` : ''})`);
    const lines = [
      `You are swarm worker "@${memberName}" collaborating on the shared swarm board (swarmId: ${swarmId}).`,
      peers.length ? `Active swarm roster: ${peers.join(', ')}.` : '',
      'Swarm collaboration rules:',
      '- Focus strictly on the task assigned to you on the board.',
      '- Address other members with @<name> (use @coordinator when reporting completion or blockers; start final completion posts with "@coordinator [done] ...").',
      '- Refer to earlier posts by #<seq> instead of re-quoting long blocks.',
      isCodex
        ? '- When you finish this turn, return a concise summary directly; the host will post it back to the shared swarm board automatically.'
        : '- You have two built-in swarm tools: swarm_read_board (read latest board messages) and swarm_post_message (post updates or hand off to @<peer>). If you do not call swarm_post_message before finishing, your final reply will be posted automatically.'
    ].filter(Boolean);

    const formattedMessages = unreadEntries.map(m => {
      const seqLabel = Number.isFinite(Number(m.seq)) ? `#${m.seq}` : '#?';
      return `${seqLabel} [${m.time || ''}] ${m.agent || 'unknown'}: ${m.text || ''}`;
    });
    const prompt = [
      `New swarm board messages addressing @${memberName}:`,
      ...formattedMessages,
      '',
      'Please act on the latest instructions above and report your concrete result.'
    ].join('\n');

    return { extraSystemPrompt: lines.join('\n'), prompt };
  }

  function createMemberBoardTools(swarmId, memberName, stateRef) {
    const definitions = [
      {
        name: 'swarm_read_board',
        description: 'Read messages from the shared swarm message board (oldest first). Pass since to read only newer messages, or seqs to fetch specific message numbers.',
        parameters: {
          type: 'object',
          properties: {
            since: { type: 'integer', description: 'Return messages with seq > since.' },
            limit: { type: 'integer', description: 'Maximum messages to return (default 20).' },
            seqs: { type: 'array', items: { type: 'integer' }, description: 'Specific message seq numbers to fetch.' }
          }
        }
      },
      {
        name: 'swarm_post_message',
        description: 'Post a message to the shared swarm message board as your member identity. Include @<name> (e.g. @coordinator [done] ...) to wake the recipient.',
        parameters: {
          type: 'object',
          properties: {
            text: { type: 'string', description: 'Concise message text to post on the board.' }
          },
          required: ['text']
        }
      }
    ];

    const execute = async (toolName, toolArgs = {}) => {
      const swarmDir = resolveSwarmDir(swarmId);
      if (toolName === 'swarm_read_board') {
        return readBoardResult(swarmDir, toolArgs);
      }
      if (toolName === 'swarm_post_message') {
        const text = typeof toolArgs?.text === 'string' ? toolArgs.text.trim() : '';
        if (!text) return { ok: false, error: 'text must be a non-empty string' };
        const posted = withSwarmLock(() => {
          ensureSwarmFilesUnlocked(swarmId);
          return postBoardUnlocked(swarmDir, { agent: memberName, text });
        });
        stateRef.postedInTurn = true;
        stateRef.lastPostedSeq = posted.msg.seq;
        if (messageMentionsCoordinator(text)) {
          notifyWakeCoordinator({ swarmId, seq: posted.msg.seq, agent: memberName, text });
        }
        emitStateChange(swarmId);
        return { ok: true, status: 'posted', seq: posted.msg.seq };
      }
      return { ok: false, error: `Unknown swarm tool: ${toolName}` };
    };

    return { definitions, execute };
  }

  function readBoardResult(swarmDir, { since, limit = 20, seqs } = {}) {
    const entries = readBoardEntries(swarmDir);
    const head = entries.reduce((acc, m) => Math.max(acc, Number(m.seq) || 0), 0);
    const cleanLimit = Math.min(200, Math.max(1, Number(limit) || 20));
    let selected;
    if (Array.isArray(seqs) && seqs.length > 0) {
      const wanted = new Set(seqs.map(n => Number(n)).filter(Number.isFinite));
      selected = entries.filter(m => wanted.has(Number(m.seq)));
    } else if (Number.isFinite(Number(since)) && Number(since) > 0) {
      const minSeq = Number(since);
      selected = entries.filter(m => Number(m.seq) > minSeq).slice(0, cleanLimit);
    } else {
      selected = entries.slice(-cleanLimit);
    }
    return {
      ok: true,
      messages: selected.map(stripInternalEntry),
      head
    };
  }

  function reconcileRosterUnlocked(swarmId, swarmEntry) {
    const swarmDir = resolveSwarmDir(swarmId);
    if (!existsSync(join(swarmDir, 'members.json'))) return;
    const roster = readJsonSafe(join(swarmDir, 'members.json'), null);
    if (!roster || typeof roster !== 'object') return;
    const rosterMembers = (roster.members && typeof roster.members === 'object') ? roster.members : {};
    const daemonOnline = isDaemonAlive();
    let dirty = false;
    for (const [name, linkMember] of Object.entries(swarmEntry.members || {})) {
      const existing = rosterMembers[name];
      const isWorking = Boolean(!linkMember.killed && linkMember.activeRunPid && isPidAlive(linkMember.activeRunPid));
      const consumedSeq = Math.max(Number(linkMember.consumedSeq) || 0, Number(linkMember.lastHandledSeq) || 0);
      if (!existing) {
        rosterMembers[name] = buildRosterEntry(null, linkMember, {
          working: isWorking,
          ...(consumedSeq > 0 ? { last_read_seq: consumedSeq } : {})
        });
        dirty = true;
      } else if (!linkMember.killed && !isWorking && daemonOnline) {
        const nextReadSeq = Math.max(Number(existing.last_read_seq) || 0, consumedSeq);
        if (existing.state !== 'waiting' || existing.wake_mode === 'working' || Number(existing.last_read_seq) !== nextReadSeq) {
          rosterMembers[name] = buildRosterEntry(existing, linkMember, {
            working: false,
            state: 'waiting',
            wake_mode: 'mentions',
            last_read_seq: nextReadSeq
          });
          dirty = true;
        }
      }
    }
    if (dirty) {
      atomicWriteJson(join(swarmDir, 'members.json'), { ...roster, members: rosterMembers });
    }
  }

  async function runClaimedMemberTurn({ swarmId, memberName, claimedSeq, claimedLine, unreadEntries, triggerAgent, memberSnapshot }) {
    const turnKey = `${swarmId}::${memberName}`;
    const controller = new AbortController();
    activeTurnControllers.set(turnKey, controller);
    const stateRef = { postedInTurn: false, lastPostedSeq: 0 };
    const swarmDir = resolveSwarmDir(swarmId);
    const isCodex = memberSnapshot.backend === 'codex';
    const replyTarget = (triggerAgent && triggerAgent !== memberName) ? triggerAgent : 'coordinator';
    let needsRetick = false;
    let turnCompleted = false;

    try {
      const roster = withSwarmLock(() => {
        ensureSwarmFilesUnlocked(swarmId);
        return upsertMemberRosterUnlocked(swarmDir, memberName, memberSnapshot, {
          working: true,
          state: 'working',
          wake_mode: 'working',
          last_read_seq: claimedSeq
        });
      });
      emitStateChange(swarmId);

      const { extraSystemPrompt, prompt } = buildSwarmPromptContext({
        swarmId,
        memberName,
        roster,
        unreadEntries,
        isCodex
      });
      const swarmTools = isCodex ? null : createMemberBoardTools(swarmId, memberName, stateRef);
      const onStart = ({ sessionId: startedSid, runId: startedRunId } = {}) => {
        try {
          withSwarmLock(() => {
            const links = readLinksUnlocked();
            const m = links.swarms?.[swarmId]?.members?.[memberName];
            if (!m) return;
            if (startedSid) m.sessionId = startedSid;
            if (startedRunId) m.activeRunId = startedRunId;
            m.updatedAt = now();
            writeLinksUnlocked(links);
          });
          emitStateChange(swarmId);
        } catch {}
      };
      const commonOpts = {
        prompt,
        cwd: memberSnapshot.cwd || process.cwd(),
        ...(memberSnapshot.permission ? { permission: memberSnapshot.permission } : {}),
        ...(memberSnapshot.reasoningEffort ? { reasoningEffort: memberSnapshot.reasoningEffort } : {}),
        ...(memberSnapshot.serviceTier ? { serviceTier: memberSnapshot.serviceTier } : {}),
        parentConversationId: swarmId,
        extraSystemPrompt,
        ...(swarmTools ? { extraTools: swarmTools } : {}),
        swarmMeta: { swarmId, memberName },
        onStart,
        signal: controller.signal
      };

      const shouldContinue = Boolean(memberSnapshot.sessionId && memberSnapshot.sessionPersisted !== false);
      const res = shouldContinue
        ? await agent.continueWorker({
            ...commonOpts,
            sessionId: memberSnapshot.sessionId,
            ...(memberSnapshot.targetChanged && memberSnapshot.target ? { target: memberSnapshot.target } : {})
          })
        : await agent.runWorker({
            ...commonOpts,
            ...(memberSnapshot.sessionId ? { initialSessionId: memberSnapshot.sessionId } : {}),
            target: memberSnapshot.target || '',
            role: `@${memberName}`
          });

      const abortedResult = res?.code === 'ABORT_ERR' || res?.status === 'aborted' || controller.signal.aborted;
      const killedNow = withSwarmLock(() => {
        const links = readLinksUnlocked();
        const m = links.swarms?.[swarmId]?.members?.[memberName];
        if (!m) return true;
        if (res?.sessionId) {
          m.sessionId = res.sessionId;
          m.sessionPersisted = true;
        } else if (res?.ok !== false && m.sessionId) {
          m.sessionPersisted = true;
        }
        // A model action may have arrived while the old turn was still in flight.
        if (m.target === memberSnapshot.target && !abortedResult && res?.ok !== false) {
          if (res?.target && res.target !== m.target) setMemberTarget(m, resolveSwarmTarget(res.target));
          if (res?.providerName && !m.providerLabel) m.providerLabel = res.providerName;
          if (res?.model && (!m.modelLabel || m.modelLabel === 'default')) m.modelLabel = res.model;
          m.targetChanged = false;
        }
        m.lastError = res?.ok === false ? String(res.error || res.code || 'worker-failed') : '';
        m.updatedAt = now();
        writeLinksUnlocked(links);
        return Boolean(m.killed);
      });
      if (!abortedResult || killedNow) turnCompleted = true;

      if (!killedNow && !stateRef.postedInTurn) {
        let autoText = '';
        if (res?.ok === false) {
          if (res.code !== 'ABORT_ERR' && res.status !== 'aborted') {
            autoText = `@${replyTarget} [error] ${truncateText(res.error || res.code || 'External worker failed', 800)}`;
          }
        } else {
          const rawOut = String(res?.text || res?.finalText || '').trim() || 'Completed assigned task.';
          const trimmed = truncateText(rawOut, MAX_AUTO_POST_CHARS);
          autoText = /^@[a-z0-9]/i.test(trimmed) ? trimmed : `@${replyTarget} [done] ${trimmed}`;
        }
        if (autoText) {
          const posted = withSwarmLock(() => {
            ensureSwarmFilesUnlocked(swarmId);
            return postBoardUnlocked(swarmDir, { agent: memberName, text: autoText });
          });
          stateRef.postedInTurn = true;
          stateRef.lastPostedSeq = posted.msg.seq;
          if (messageMentionsCoordinator(autoText)) {
            notifyWakeCoordinator({ swarmId, seq: posted.msg.seq, agent: memberName, text: autoText });
          }
        }
      }
    } catch (err) {
      const aborted = controller.signal.aborted || err?.code === 'ABORT_ERR' || err?.name === 'AbortError';
      const errMsg = truncateText(err?.message || String(err), 800);
      const shouldPostError = withSwarmLock(() => {
        const links = readLinksUnlocked();
        const m = links.swarms?.[swarmId]?.members?.[memberName];
        if (m) {
          m.lastError = aborted ? '' : errMsg;
          m.updatedAt = now();
          writeLinksUnlocked(links);
        }
        return Boolean(!aborted && !m?.killed && !stateRef.postedInTurn);
      });
      if (!aborted) turnCompleted = true;
      if (shouldPostError) {
        const autoText = `@${replyTarget} [error] ${errMsg}`;
        const posted = withSwarmLock(() => {
          ensureSwarmFilesUnlocked(swarmId);
          return postBoardUnlocked(swarmDir, { agent: memberName, text: autoText });
        });
        if (messageMentionsCoordinator(autoText)) {
          notifyWakeCoordinator({ swarmId, seq: posted.msg.seq, agent: memberName, text: autoText });
        }
      }
    } finally {
      activeTurnControllers.delete(turnKey);
      boardStatCache.delete(swarmId);
      withSwarmLock(() => {
        const links = readLinksUnlocked();
        const swarmEntry = links.swarms?.[swarmId];
        const m = swarmEntry?.members?.[memberName];
        const entries = readBoardEntries(swarmDir);
        const headSeq = entries.reduce((acc, item) => Math.max(acc, Number(item.seq) || 0), 0);
        if (m) {
          if (turnCompleted || m.killed) {
            const nextSeq = Math.max(Number(m.consumedSeq) || 0, Number(m.lastHandledSeq) || 0, claimedSeq);
            const nextLine = Math.max(Number(m.consumedLine) || 0, Number(m.lastHandledLine) || 0, claimedLine);
            m.consumedSeq = nextSeq;
            m.consumedLine = nextLine;
            m.lastHandledSeq = nextSeq;
            m.lastHandledLine = nextLine;
          }
          m.inFlightSeq = 0;
          m.inFlightLine = 0;
          if (m.activeRunPid === process.pid) {
            m.activeRunPid = 0;
            m.activeRunStartedAt = 0;
            m.activeRunId = '';
          }
          m.updatedAt = now();
          writeLinksUnlocked(links);
          if (!m.killed) {
            if (m.targetChanged && m.sessionPersisted !== false) {
              updateSwarmSessionTarget(resolvedDataDir, swarmId, m);
            }
            const effectiveConsumedLine = Number(m.consumedLine ?? m.lastHandledLine) || 0;
            upsertMemberRosterUnlocked(swarmDir, memberName, m, {
              working: false,
              state: 'waiting',
              wake_mode: 'mentions',
              wait_since: headSeq,
              last_read_seq: headSeq
            });
            const hasMore = entries.some(item =>
              item._line > effectiveConsumedLine && item.kind !== 'guard' && messageTargetsMember(item, memberName)
            );
            if (hasMore) needsRetick = true;
          }
        }
      });
      emitStateChange(swarmId);
      if (needsRetick && !disposed) {
        setTimeout(() => { void tick(); }, 50).unref?.();
      }
    }
  }

  async function tick({ waitForTurns = false } = {}) {
    if (disposed) return { triggered: 0 };
    writeDaemonHeartbeat();

    const guardWakes = [];
    const claimedTurns = withSwarmLock(() => {
      const links = readLinksUnlocked();
      const claims = [];
      let linksDirty = false;

      for (const [swarmId, swarmEntry] of Object.entries(links.swarms || {})) {
        const members = swarmEntry?.members;
        if (!members || typeof members !== 'object') continue;
        const activeMembers = Object.entries(members).filter(([, m]) => m && !m.killed);
        if (!activeMembers.length) continue;

        const swarmDir = resolveSwarmDir(swarmId);
        if (!existsSync(swarmDir)) continue;

        reconcileRosterUnlocked(swarmId, swarmEntry);

        const boardPath = join(swarmDir, 'board.jsonl');
        let boardSize = 0;
        let boardMtime = 0;
        try {
          const st = statSync(boardPath);
          boardSize = st.size;
          boardMtime = st.mtimeMs;
        } catch {
          continue;
        }
        const cacheKey = swarmId;
        const prevStat = boardStatCache.get(cacheKey);
        const hasPendingUnclaimed = activeMembers.some(([, m]) =>
          (Number(m.activeRunPid) > 0 && !isPidAlive(m.activeRunPid))
        );
        if (prevStat && prevStat.size === boardSize && prevStat.mtime === boardMtime && !hasPendingUnclaimed) {
          continue;
        }

        const entries = readBoardEntries(swarmDir);
        const externalNames = new Set(Object.keys(members));
        let skippedBusy = false;
        let swarmClaims = 0;

        for (const [memberName, member] of activeMembers) {
          if (member.activeRunPid && isPidAlive(member.activeRunPid)) {
            skippedBusy = true;
            continue;
          }
          if (member.activeRunPid && !isPidAlive(member.activeRunPid)) {
            // 释放死亡进程的未完成租约，允许重新消费 consumedLine 之后的未完成消息
            member.activeRunPid = 0;
            member.activeRunStartedAt = 0;
            member.activeRunId = '';
            member.inFlightLine = 0;
            member.inFlightSeq = 0;
            const safeConsumedLine = Number(member.consumedLine ?? member.lastHandledLine) || 0;
            const safeConsumedSeq = Number(member.consumedSeq ?? member.lastHandledSeq) || 0;
            member.claimedLine = safeConsumedLine;
            member.claimedSeq = safeConsumedSeq;
            linksDirty = true;
          }
          const consumedLine = Number(member.consumedLine ?? member.lastHandledLine) || 0;
          const consumedSeq = Number(member.consumedSeq ?? member.lastHandledSeq) || 0;

          const unseen = entries.filter(item =>
            item.kind !== 'guard' && (item._line > consumedLine || (consumedLine === 0 && Number(item.seq) > consumedSeq))
          );
          if (!unseen.length) continue;

          const matching = unseen.filter(item => messageTargetsMember(item, memberName));
          if (!matching.length) continue;

          const latestMatch = matching[matching.length - 1];
          const triggerSeq = Number(latestMatch.seq) || 0;
          const triggerLine = latestMatch._line;
          const triggerSender = String(latestMatch.agent || 'coordinator').trim() || 'coordinator';

          if (externalNames.has(triggerSender)) {
            const hops = countConsecutiveExternalHops(entries, externalNames, triggerLine);
            if (hops > chainHopLimit) {
              member.consumedLine = Math.max(consumedLine, triggerLine);
              member.consumedSeq = Math.max(consumedSeq, triggerSeq);
              member.lastHandledLine = member.consumedLine;
              member.lastHandledSeq = member.consumedSeq;
              member.claimedLine = member.consumedLine;
              member.claimedSeq = member.consumedSeq;
              member.inFlightLine = 0;
              member.inFlightSeq = 0;
              member.updatedAt = now();
              linksDirty = true;
              const guardText = `@coordinator [warning] 检测到外部成员连续互 @ 触发已超过上限（${chainHopLimit} 轮），已暂停自动唤醒 @${memberName} 以防止死循环。如需继续请由 @coordinator 显式指派。`;
              const posted = postBoardUnlocked(swarmDir, { agent: 'external-swarm', text: guardText, kind: 'guard' });
              guardWakes.push({ swarmId, seq: posted.msg.seq, agent: 'external-swarm', text: guardText });
              continue;
            }
          }

          if (!member.sessionId) {
            member.sessionId = allocateSwarmSessionId(member.backend);
            member.sessionPersisted = false;
          }
          member.inFlightSeq = triggerSeq;
          member.inFlightLine = triggerLine;
          member.claimedSeq = Math.max(Number(member.claimedSeq) || 0, triggerSeq);
          member.claimedLine = Math.max(Number(member.claimedLine) || 0, triggerLine);
          member.activeRunPid = process.pid;
          member.activeRunStartedAt = now();
          member.updatedAt = now();
          linksDirty = true;
          swarmClaims += 1;

          claims.push({
            swarmId,
            memberName,
            claimedSeq: triggerSeq,
            claimedLine: triggerLine,
            unreadEntries: unseen.map(stripInternalEntry),
            triggerAgent: triggerSender,
            memberSnapshot: { ...member }
          });
        }

        // 仅当本蜂群没有忙碌跳过且没有新认领时，才缓存看板文件版本，防止漏掉忙时新帖
        if (!skippedBusy && swarmClaims === 0) {
          boardStatCache.set(cacheKey, { size: boardSize, mtime: boardMtime });
        } else {
          boardStatCache.delete(cacheKey);
        }
      }

      if (linksDirty) writeLinksUnlocked(links);
      return claims;
    });

    for (const wake of guardWakes) {
      notifyWakeCoordinator(wake);
      emitStateChange(wake.swarmId);
    }

    if (!claimedTurns.length) return { triggered: 0 };

    const promises = claimedTurns.map(item => runClaimedMemberTurn(item));
    if (waitForTurns) {
      await Promise.allSettled(promises);
    } else {
      for (const p of promises) void p.catch(() => {});
    }
    return { triggered: claimedTurns.length };
  }

  function scheduleDispatchAfterWrite() {
    const daemonUp = isDaemonAlive();
    if (daemonUp) {
      if (isDaemon) {
        setTimeout(() => { void tick(); }, 10).unref?.();
      }
      return 'daemon';
    }
    setTimeout(() => { void tick(); }, 10).unref?.();
    return 'local';
  }

  async function handleAction(params = {}, context = {}) {
    const action = typeof params?.action === 'string' ? params.action.trim().toLowerCase() : '';
    if (!action) {
      return { ok: false, code: 'action-required', error: 'action is required (status, add, post, read, model, kill, title)' };
    }

    const swarmId = resolveSwarmId(params, context);
    if (!swarmId) {
      return {
        ok: false,
        code: 'conversation-id-required',
        error: 'Unable to determine owning conversationId (swarmId). Pass conversationId explicitly.'
      };
    }

    if (action === 'status') {
      const swarmDir = resolveSwarmDir(swarmId);
      const roster = readJsonSafe(join(swarmDir, 'members.json'), null);
      const entries = readBoardEntries(swarmDir);
      const head = entries.reduce((acc, m) => Math.max(acc, Number(m.seq) || 0), 0);
      const snapshot = getUiSnapshot(swarmId);
      const members = Object.entries(roster?.members || {}).map(([name, m]) => {
        const ext = snapshot.members?.[name] || null;
        const state = m?.killed ? 'killed' : (m?.wake_mode === 'working' ? 'working' : 'waiting');
        return {
          name,
          role: m?.role || 'worker',
          model: m?.model || '',
          state,
          killed: Boolean(m?.killed),
          last_read_seq: Number(m?.last_read_seq) || 0,
          ...(ext ? {
            external: true,
            target: ext.target,
            backend: ext.backend,
            providerLabel: ext.providerLabel,
            modelLabel: ext.modelLabel,
            sessionId: ext.sessionId,
            tps: ext.tps,
            contextPercent: ext.contextPercent
          } : { external: false })
        };
      });
      return {
        ok: true,
        swarmId,
        hasSwarm: Boolean(roster),
        title: roster?.title || '',
        head,
        members,
        externalMembers: snapshot.members,
        open_board: OPEN_BOARD_LINK
      };
    }

    if (action === 'read') {
      const swarmDir = resolveSwarmDir(swarmId);
      const result = readBoardResult(swarmDir, {
        since: params.since,
        limit: params.limit,
        seqs: params.seqs
      });
      return { ...result, swarmId };
    }

    if (action === 'title') {
      const title = typeof params.title === 'string' ? params.title.trim() : '';
      if (!title) return { ok: false, code: 'title-required', error: 'title is required' };
      withSwarmLock(() => {
        const swarmDir = ensureSwarmFilesUnlocked(swarmId, { title });
        const membersPath = join(swarmDir, 'members.json');
        const roster = readJsonSafe(membersPath, null) || { title: '', members: {} };
        roster.title = title;
        atomicWriteJson(membersPath, roster);
      });
      emitStateChange(swarmId);
      return { ok: true, swarmId, title, open_board: OPEN_BOARD_LINK };
    }

    if (action === 'post') {
      const text = typeof params.text === 'string' ? params.text.trim() : '';
      if (!text) return { ok: false, code: 'text-required', error: 'text is required for action=post' };
      const sender = typeof params.agent === 'string' && params.agent.trim() ? params.agent.trim() : 'coordinator';
      const posted = withSwarmLock(() => {
        const swarmDir = ensureSwarmFilesUnlocked(swarmId);
        return postBoardUnlocked(swarmDir, { agent: sender, text });
      });
      boardStatCache.delete(swarmId);
      if (sender !== 'coordinator' && messageMentionsCoordinator(text)) {
        notifyWakeCoordinator({ swarmId, seq: posted.msg.seq, agent: sender, text });
      }
      const dispatchedBy = scheduleDispatchAfterWrite();
      emitStateChange(swarmId);
      return {
        ok: true,
        status: 'posted',
        swarmId,
        seq: posted.msg.seq,
        dispatchedBy
      };
    }

    if (action === 'add') {
      const baseCheck = validateMemberName(params.name);
      if (!baseCheck.ok) return { ok: false, code: 'invalid-name', error: baseCheck.error };
      const brief = typeof params.brief === 'string' ? params.brief.trim() : '';
      if (!brief) return { ok: false, code: 'brief-required', error: 'brief is required for action=add' };

      const tasks = Array.isArray(params.tasks) ? params.tasks.map(t => String(t || '').trim()).filter(Boolean) : [];
      const count = tasks.length > 0
        ? tasks.length
        : (Number.isInteger(params.n) && params.n > 1 ? Math.min(16, params.n) : 1);

      const specs = [];
      if (tasks.length > 0) {
        for (let i = 0; i < tasks.length; i += 1) {
          const candidate = `${baseCheck.name}-${i + 1}`;
          const check = validateMemberName(candidate);
          if (!check.ok) return { ok: false, code: 'invalid-name', error: check.error };
          specs.push({ name: check.name, brief: `${brief}\n\n分片任务：${tasks[i]}` });
        }
      } else if (count > 1) {
        for (let i = 0; i < count; i += 1) {
          const candidate = `${baseCheck.name}-${i + 1}`;
          const check = validateMemberName(candidate);
          if (!check.ok) return { ok: false, code: 'invalid-name', error: check.error };
          specs.push({ name: check.name, brief });
        }
      } else {
        specs.push({ name: baseCheck.name, brief });
      }

      const resolvedTarget = resolveSwarmTarget(params.target);
      const permission = (typeof params.permission === 'string' && EXTERNAL_PERMISSIONS.includes(params.permission))
        ? params.permission
        : '';
      const reasoningEffort = typeof params.reasoningEffort === 'string' ? params.reasoningEffort.trim() : '';
      const serviceTier = typeof params.serviceTier === 'string' ? params.serviceTier.trim() : '';
      const title = typeof params.title === 'string' ? params.title.trim() : '';

      const addedResult = withSwarmLock(() => {
        const swarmDir = ensureSwarmFilesUnlocked(swarmId, { title });
        const links = readLinksUnlocked();
        const existingSwarm = links.swarms[swarmId] || { swarmId, cwd: '', updatedAt: now(), members: {} };
        const effectiveCwd = resolveCwdForSwarm(params, context, existingSwarm, swarmId);
        if (!existingSwarm.members || typeof existingSwarm.members !== 'object') existingSwarm.members = {};
        const rosterNow = readJsonSafe(join(swarmDir, 'members.json'), null);
        const rosterMembers = (rosterNow && typeof rosterNow.members === 'object') ? rosterNow.members : {};

        // 拒绝与现有未 kill 的原生或外部成员重名，先校验再落盘
        const seenInBatch = new Set();
        for (const spec of specs) {
          if (seenInBatch.has(spec.name)) {
            return { ok: false, code: 'member-exists', error: `Duplicate member name in batch: ${spec.name}` };
          }
          seenInBatch.add(spec.name);
          const existingLink = existingSwarm.members[spec.name];
          const existingRoster = rosterMembers[spec.name];
          if ((existingLink && !existingLink.killed) || (existingRoster && !existingRoster.killed)) {
            return { ok: false, code: 'member-exists', error: `Swarm member "${spec.name}" already exists and is active` };
          }
        }

        existingSwarm.cwd = effectiveCwd;
        existingSwarm.updatedAt = now();

        const prepared = [];
        for (const spec of specs) {
          const preSessionId = allocateSwarmSessionId(resolvedTarget.backend);
          const linkMember = {
            name: spec.name,
            target: resolvedTarget.target,
            backend: resolvedTarget.backend,
            providerLabel: resolvedTarget.providerLabel,
            modelLabel: resolvedTarget.modelLabel,
            displayModel: resolvedTarget.displayModel,
            cwd: effectiveCwd,
            permission,
            reasoningEffort,
            serviceTier,
            sessionId: preSessionId,
            sessionPersisted: false,
            targetChanged: false,
            killed: false,
            consumedSeq: 0,
            consumedLine: 0,
            inFlightSeq: 0,
            inFlightLine: 0,
            lastHandledSeq: 0,
            lastHandledLine: 0,
            claimedSeq: 0,
            claimedLine: 0,
            activeRunId: '',
            activeRunPid: 0,
            activeRunStartedAt: 0,
            lastError: '',
            addedAt: now(),
            updatedAt: now()
          };
          existingSwarm.members[spec.name] = linkMember;
          prepared.push({ spec, linkMember });
        }

        // 先落盘 swarm-links.json，再写入 members.json 与 board.jsonl
        links.swarms[swarmId] = existingSwarm;
        writeLinksUnlocked(links);

        const created = [];
        let lastHead = 0;
        const boardEntriesBefore = readBoardEntries(swarmDir);
        const currentHead = boardEntriesBefore.reduce((acc, item) => Math.max(acc, Number(item.seq) || 0), 0);
        for (const { spec, linkMember } of prepared) {
          upsertMemberRosterUnlocked(swarmDir, spec.name, linkMember, {
            killed: false,
            working: false,
            state: 'waiting',
            wake_mode: 'mentions',
            last_read_seq: currentHead
          });
          const posted = postBoardUnlocked(swarmDir, {
            agent: 'coordinator',
            text: `@${spec.name} ${spec.brief}`,
            kind: 'brief'
          });
          lastHead = posted.msg.seq;
          created.push({
            name: spec.name,
            target: linkMember.target,
            backend: linkMember.backend,
            model: linkMember.displayModel,
            sessionId: linkMember.sessionId,
            seq: posted.msg.seq
          });
        }
        return { ok: true, created, head: lastHead, cwd: effectiveCwd };
      });
      if (!addedResult.ok) return addedResult;

      boardStatCache.delete(swarmId);
      const dispatchedBy = scheduleDispatchAfterWrite();
      emitStateChange(swarmId);
      return {
        ok: true,
        swarmId,
        cwd: addedResult.cwd,
        members: addedResult.created,
        head: addedResult.head,
        dispatchedBy,
        open_board: OPEN_BOARD_LINK
      };
    }

    if (action === 'model') {
      const check = validateMemberName(params.name);
      if (!check.ok) return { ok: false, code: 'invalid-name', error: check.error };
      if (typeof params.target !== 'string' || !params.target.trim()) {
        return { ok: false, code: 'target-required', error: 'target is required for action=model' };
      }
      const resolvedTarget = resolveSwarmTarget(params.target);
      const reasoningEffort = typeof params.reasoningEffort === 'string' ? params.reasoningEffort.trim() : '';
      const serviceTier = typeof params.serviceTier === 'string' ? params.serviceTier.trim() : '';

      const updated = withSwarmLock(() => {
        const links = readLinksUnlocked();
        const swarmEntry = links.swarms?.[swarmId];
        const member = swarmEntry?.members?.[check.name];
        if (!member) return { ok: false, code: 'member-not-found', error: `External swarm member not found: ${check.name}` };
        if (member.killed) return { ok: false, code: 'member-killed', error: `Member "${check.name}" is already killed` };
        const parsed = parseExternalTarget(resolvedTarget.target);
        if (parsed.kind !== 'api' && parsed.kind !== 'codex') {
          return { ok: false, code: 'invalid-target', error: parsed.error || 'Expected an API or Codex target' };
        }
        const settings = readExternalSubagentSettings(resolvedDataDir);
        if (!settings.externalAllowModelOverride && settings.externalWorkerTarget
            && parseExternalTarget(settings.externalWorkerTarget).canonical !== parsed.canonical) {
          return { ok: false, code: 'target-locked', error: 'Model override is disabled in settings' };
        }
        setMemberTarget(member, resolvedTarget);
        const busy = Boolean(member.activeRunPid && isPidAlive(member.activeRunPid));
        if (!busy && member.sessionPersisted !== false) updateSwarmSessionTarget(resolvedDataDir, swarmId, member);
        if (reasoningEffort) member.reasoningEffort = reasoningEffort;
        if (serviceTier) member.serviceTier = serviceTier;
        member.targetChanged = true;
        member.updatedAt = now();
        writeLinksUnlocked(links);
        const swarmDir = ensureSwarmFilesUnlocked(swarmId);
        upsertMemberRosterUnlocked(swarmDir, check.name, member);
        return {
          ok: true,
          swarmId,
          name: check.name,
          target: member.target,
          backend: member.backend,
          model: member.displayModel
        };
      });
      if (updated.ok) emitStateChange(swarmId);
      return updated;
    }

    if (action === 'kill') {
      const check = validateMemberName(params.name);
      if (!check.ok) return { ok: false, code: 'invalid-name', error: check.error };

      const turnKey = `${swarmId}::${check.name}`;
      const activeCtrl = activeTurnControllers.get(turnKey);
      if (activeCtrl) {
        try { activeCtrl.abort(Object.assign(new Error('Killed from swarm'), { code: 'ABORT_ERR', name: 'AbortError' })); } catch {}
      }

      const killedInfo = withSwarmLock(() => {
        const links = readLinksUnlocked();
        const swarmEntry = links.swarms?.[swarmId];
        const member = swarmEntry?.members?.[check.name];
        if (!member) return { ok: false, code: 'member-not-found', error: `External swarm member not found: ${check.name}` };
        const activeRunId = typeof member.activeRunId === 'string' ? member.activeRunId : '';
        member.killed = true;
        member.activeRunPid = 0;
        member.activeRunStartedAt = 0;
        member.activeRunId = '';
        member.inFlightLine = 0;
        member.inFlightSeq = 0;
        member.updatedAt = now();
        writeLinksUnlocked(links);
        const swarmDir = ensureSwarmFilesUnlocked(swarmId);
        upsertMemberRosterUnlocked(swarmDir, check.name, member, { killed: true, working: false, state: 'killed' });
        return { ok: true, swarmId, name: check.name, sessionId: member.sessionId || '', runId: activeRunId };
      });

      if (!killedInfo.ok) return killedInfo;
      const abortIds = [...new Set([killedInfo.sessionId, killedInfo.runId].filter(Boolean))];
      for (const abortId of abortIds) {
        try {
          if (typeof agent.abortWorker === 'function') {
            agent.abortWorker({ sessionId: abortId });
          } else {
            signalAbortWorker({ dataDir: resolvedDataDir, sessionId: abortId, now });
          }
        } catch {}
      }
      emitStateChange(swarmId);
      return { ok: true, swarmId, name: check.name, status: 'killed', sessionId: killedInfo.sessionId };
    }

    return { ok: false, code: 'unknown-action', error: `Unsupported action: ${action}` };
  }

  function getUiSnapshot(conversationId = '') {
    const swarmId = resolveSwarmId({ conversationId });
    if (!swarmId) {
      return { swarmId: '', hasSwarm: false, title: '', head: 0, members: {} };
    }
    const swarmDir = resolveSwarmDir(swarmId);
    const roster = readJsonSafe(join(swarmDir, 'members.json'), null);
    const entries = readBoardEntries(swarmDir);
    const head = entries.reduce((acc, m) => Math.max(acc, Number(m.seq) || 0), 0);
    const links = readLinksUnlocked();
    const swarmEntry = links.swarms?.[swarmId];
    const members = {};

    for (const [name, m] of Object.entries(swarmEntry?.members || {})) {
      if (!m || typeof m !== 'object') continue;
      const live = m.sessionId ? readLiveStatusRecord(resolvedDataDir, m.sessionId) : null;
      const rosterMember = roster?.members?.[name] || null;
      const isWorking = Boolean(
        !m.killed && (
          live?.status === 'running'
          || rosterMember?.wake_mode === 'working'
          || (m.activeRunPid && isPidAlive(m.activeRunPid))
        )
      );
      const status = m.killed
        ? 'killed'
        : (isWorking ? 'working' : (m.lastError || live?.status === 'failed' ? 'error' : 'waiting'));
      const cw = live?.contextWindow || null;
      const tps = (typeof live?.speedTps === 'number' && Number.isFinite(live.speedTps)) ? live.speedTps : null;
      const contextUsed = (typeof cw?.usedTokens === 'number' && Number.isFinite(cw.usedTokens)) ? cw.usedTokens : null;
      const contextMax = (typeof cw?.maxTokens === 'number' && Number.isFinite(cw.maxTokens)) ? cw.maxTokens : null;
      const contextPercent = (typeof cw?.usedPercent === 'number' && Number.isFinite(cw.usedPercent)) ? cw.usedPercent : null;
      const lastActivity = String(
        (isWorking ? (live?.phase || 'working') : '')
        || m.lastError
        || live?.summary
        || live?.phase
        || ''
      ).trim().slice(0, 140);

      members[name] = {
        name,
        target: m.target || live?.target || '',
        backend: m.backend || live?.backend || 'api',
        providerLabel: m.providerLabel || live?.providerName || '',
        modelLabel: m.modelLabel || live?.model || '',
        permission: m.permission || live?.permission || '',
        sessionId: m.sessionId || '',
        status,
        tps,
        contextUsed,
        contextMax,
        contextPercent,
        stepCount: Number(live?.step) || 0,
        lastActivity,
        killed: Boolean(m.killed)
      };
    }

    return {
      swarmId,
      hasSwarm: Boolean(roster || Object.keys(members).length > 0),
      title: String(roster?.title || ''),
      head,
      members
    };
  }

  function dispose() {
    disposed = true;
    for (const ctrl of activeTurnControllers.values()) {
      try { ctrl.abort(Object.assign(new Error('External swarm disposed'), { code: 'ABORT_ERR', name: 'AbortError' })); } catch {}
    }
    activeTurnControllers.clear();
    if (isDaemon) {
      const info = readJsonSafe(daemonPath, null);
      if (info?.pid === process.pid) {
        try { unlinkSync(daemonPath); } catch {}
      }
    }
  }

  if (isDaemon) {
    writeDaemonHeartbeat(true);
  }

  return {
    handleAction,
    tick,
    getUiSnapshot,
    dispose
  };
}

import {
  existsSync,
  linkSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { atomicWriteJson, syncWaitMs } from './atomic-fs.mjs';

/**
 * Mid-flight parent <-> child live communication channel for Direct-API workers.
 *
 * Two independent primitives share one small file per worker session:
 * - Steering messages: parent (or user) injected guidance consumed before the
 *   next LLM turn, so a running worker can be redirected without a restart.
 * - Worker questions: a worker can block on `ask_parent` until an answer (or a
 *   fresh steering message) arrives, which also wakes the owning conversation.
 *
 * Everything is file backed and dependency free so the MCP server, the worker
 * process and the Powertools UI read the same state.
 */

export const WORKERS_DIR_NAME = 'external-workers';
export const COMMS_DIR_NAME = 'comms';
export const COMMS_RECORD_VERSION = 1;

export const MAX_STEER_MESSAGE_CHARS = 8000;
export const MAX_STEER_MESSAGES_PER_SESSION = 64;
export const MAX_QUESTION_CHARS = 2000;
export const MAX_QUESTION_OPTIONS = 6;
export const MAX_QUESTION_OPTION_CHARS = 160;
export const MAX_QUESTIONS_PER_RUN = 5;
export const DEFAULT_ASK_PARENT_WAIT_MS = 180_000;
export const MAX_ASK_PARENT_WAIT_MS = 600_000;
export const STEER_WAIT_POLL_MS = 200;
export const COMMS_LOCK_TIMEOUT_MS = 2_500;
export const MAX_SAFE_ID_CHARS = 128;

export const QUESTION_STATUSES = Object.freeze(['pending', 'answered', 'timed_out', 'aborted', 'failed', 'completed']);

const SAFE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{2,127}$/;
const SAFE_QUESTION_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const WINDOWS_DEVICE_NAME_RE = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;
const ABORTED_RESOLUTION_STATUSES = new Set(['aborted', 'failed', 'completed', 'timed_out']);

function nowValue(now) {
  if (typeof now === 'function') {
    const value = Number(now());
    return Number.isFinite(value) ? value : Date.now();
  }
  if (typeof now === 'number' && Number.isFinite(now)) return now;
  return Date.now();
}

function failure(code, error, extra = {}) {
  return { ok: false, code, error, ...extra };
}

function truncate(value, maxChars) {
  const text = typeof value === 'string' ? value : '';
  if (!text) return '';
  return text.length > maxChars ? text.slice(0, maxChars) : text;
}

function clampInt(raw, min, max, fallback) {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(num)));
}

/**
 * Session ids become file names, so reject traversal, separators, and Windows
 * reserved device names before touching the filesystem.
 */
export function normalizeCommsSessionId(raw) {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim();
  if (!clean || clean.length > MAX_SAFE_ID_CHARS) return '';
  if (clean.includes('..') || clean.includes('/') || clean.includes('\\')) return '';
  if (!SAFE_ID_RE.test(clean)) return '';
  if (WINDOWS_DEVICE_NAME_RE.test(clean)) return '';
  return clean;
}

export function normalizeCommsQuestionId(raw) {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim();
  if (!clean) return '';
  if (clean.includes('..') || clean.includes('/') || clean.includes('\\')) return '';
  return SAFE_QUESTION_ID_RE.test(clean) ? clean : '';
}

export function commsDirPath(dataDir) {
  return join(dataDir, WORKERS_DIR_NAME, COMMS_DIR_NAME);
}

export function commsFilePath(dataDir, sessionId) {
  const clean = normalizeCommsSessionId(sessionId);
  if (!clean) return '';
  return join(commsDirPath(dataDir), `${clean}.json`);
}

export function commsLockPath(dataDir, sessionId) {
  const clean = normalizeCommsSessionId(sessionId);
  if (!clean) return '';
  return join(commsDirPath(dataDir), `${clean}.lock`);
}

function releaseLock(path) {
  try { unlinkSync(path); } catch (err) { if (err.code !== 'ENOENT') throw err; }
}

function readLockOwner(path) {
  try {
    const owner = readFileSync(path, 'utf8');
    return /^\d+\.[a-f0-9-]{36}$/.test(owner) ? owner : '';
  } catch (err) {
    if (err.code === 'ENOENT') return '';
    throw err;
  }
}

function processIsDead(pid) {
  try {
    process.kill(pid, 0);
    return false;
  } catch (err) {
    return err.code === 'ESRCH';
  }
}

// exFAT and some network drives have no hard links; Windows reports that as EISDIR on Node.js 24 (#843).
const LINK_UNSUPPORTED_CODES = new Set(['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EXDEV', 'EINVAL', 'EMLINK', 'EISDIR']);

function publishLock(lockPath, ownerFile) {
  try {
    // Publish the owner atomically so a crash cannot leave an ownerless lock.
    linkSync(ownerFile, lockPath);
  } catch (err) {
    if (!LINK_UNSUPPORTED_CODES.has(err.code)) throw err;
    writeFileSync(lockPath, readFileSync(ownerFile, 'utf8'), { flag: 'wx', mode: 0o600 });
  }
}

function acquireLock(lockPath, ownerFile, deadline) {
  for (let attempt = 0; ; attempt++) {
    try {
      publishLock(lockPath, ownerFile);
      return true;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
    const owner = readLockOwner(lockPath);
    if (owner && processIsDead(Number(owner.split('.')[0])) && performance.now() < deadline) {
      // Only one contender may remove this particular dead owner's lock.
      const recoveryPath = `${lockPath}.${owner}.reap`;
      if (!acquireLock(recoveryPath, ownerFile, deadline)) return false;
      try {
        if (readLockOwner(lockPath) === owner) {
          releaseLock(lockPath);
          releaseLock(`${lockPath}.${owner}.tmp`);
        }
      } finally {
        releaseLock(recoveryPath);
      }
    }
    const remaining = deadline - performance.now();
    if (remaining <= 0) return false;
    syncWaitMs(Math.min(remaining, 25, 5 + attempt * 3));
  }
}

function withFileLock(lockPath, fn, timeoutMs = COMMS_LOCK_TIMEOUT_MS) {
  if (!lockPath) return failure('invalid-session-id', 'Invalid sessionId format');
  mkdirSync(dirname(lockPath), { recursive: true, mode: 0o700 });
  const deadline = performance.now() + timeoutMs;
  const owner = `${process.pid}.${randomUUID()}`;
  const ownerFile = `${lockPath}.${owner}.tmp`;
  writeFileSync(ownerFile, owner, { flag: 'wx', mode: 0o600 });
  let acquired;
  try {
    acquired = acquireLock(lockPath, ownerFile, deadline);
  } finally {
    try { releaseLock(ownerFile); } catch {}
  }
  if (!acquired) return failure('steer-lock-busy', 'The live comms channel is locked by another writer');
  try {
    return fn();
  } finally {
    releaseLock(lockPath);
  }
}

function makeCommsRecord(sessionId, nowMs) {
  return {
    version: COMMS_RECORD_VERSION,
    sessionId,
    createdAt: nowMs,
    updatedAt: nowMs,
    nextMessageSeq: 1,
    nextQuestionSeq: 1,
    messages: [],
    questions: []
  };
}

function readCommsUnlocked(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

function writeCommsUnlocked(filePath, record) {
  atomicWriteJson(filePath, record, { mode: 0o600, dirMode: 0o700, pretty: false });
}

function normalizeOptions(options) {
  if (!Array.isArray(options)) return [];
  const out = [];
  for (const item of options) {
    if (typeof item !== 'string') continue;
    const clean = truncate(item.trim(), MAX_QUESTION_OPTION_CHARS);
    if (!clean || out.includes(clean)) continue;
    out.push(clean);
    if (out.length >= MAX_QUESTION_OPTIONS) break;
  }
  return out;
}

function normalizeSender(raw) {
  return raw === 'user' ? 'user' : 'parent';
}

function pendingMessageList(record, runId) {
  return record.messages.filter(msg => msg?.deliveredAt === null && (!runId || msg.runId === runId));
}

function isQuestionPending(question, nowMs) {
  return question?.status === 'pending' && !(Number.isFinite(question.expiresAt) && question.expiresAt <= nowMs)
    && !(question.workerPid > 0 && question.workerPid !== process.pid && processIsDead(question.workerPid));
}

/**
 * Appends one parent/user steering message and resolves a pending question when
 * the message answers it (explicit replyTo, else the single active question).
 */
export function enqueueSteeringMessage({
  dataDir,
  sessionId,
  runId = '',
  sender = 'parent',
  body,
  replyTo = '',
  isCurrentRun,
  now = Date.now
} = {}) {
  const cleanSessionId = normalizeCommsSessionId(sessionId);
  if (!cleanSessionId) {
    return failure('invalid-session-id', 'sessionId must be 3 to 128 letters, digits, dashes, or underscores');
  }
  const text = typeof body === 'string' ? body.trim() : '';
  if (!text) return failure('invalid-message', 'message must be a non-empty string');
  if (text.length > MAX_STEER_MESSAGE_CHARS) {
    return failure('invalid-message', `message must be at most ${MAX_STEER_MESSAGE_CHARS} characters`);
  }
  const filePath = commsFilePath(dataDir, cleanSessionId);
  if (!filePath) return failure('invalid-session-id', 'Invalid sessionId format');
  const lockPath = commsLockPath(dataDir, cleanSessionId);
  const cleanReplyTo = normalizeCommsQuestionId(replyTo);
  if (typeof replyTo !== 'string' || (replyTo && !cleanReplyTo)) {
    return failure('invalid-question-id', 'Invalid replyTo questionId');
  }

  return withFileLock(lockPath, () => {
    if (isCurrentRun && !isCurrentRun()) {
      return failure('worker-not-running', 'This worker run has already ended.');
    }
    const nowMs = nowValue(now);
    const record = readCommsUnlocked(filePath) || makeCommsRecord(cleanSessionId, nowMs);
    const pending = record.questions.find(question => isQuestionPending(question, nowMs) && (!runId || question.runId === runId));
    if (cleanReplyTo && pending?.id !== cleanReplyTo) {
      return failure('question-not-pending', 'The specified question is no longer pending');
    }
    if (record.messages.length >= MAX_STEER_MESSAGES_PER_SESSION) {
      const used = record.messages.findIndex(message => message.deliveredAt !== null || (runId && message.runId !== runId));
      if (used >= 0) record.messages.splice(used, 1);
    }
    if (!pending && record.messages.length >= MAX_STEER_MESSAGES_PER_SESSION) {
      return failure(
        'steer-message-limit',
        `This worker already received ${MAX_STEER_MESSAGES_PER_SESSION} steering messages; send one consolidated instruction instead`
      );
    }
    const seq = record.nextMessageSeq++;
    const message = {
      id: `steer_${seq}`,
      ...(runId ? { runId } : {}),
      sender: normalizeSender(sender),
      body: text,
      replyTo: cleanReplyTo,
      createdAt: nowMs,
      // An answer is reserved for the waiting tool, never for the guidance drain.
      deliveredAt: pending ? nowMs : null
    };
    if (record.messages.length < MAX_STEER_MESSAGES_PER_SESSION) record.messages.push(message);

    let resolvedQuestionId = '';
    if (pending) {
      pending.status = 'answered';
      pending.answer = text;
      pending.answerId = message.id;
      pending.answerSender = message.sender;
      pending.resolvedAt = nowMs;
      resolvedQuestionId = pending.id;
    }

    record.updatedAt = nowMs;
    writeCommsUnlocked(filePath, record);
    return {
      ok: true,
      sessionId: cleanSessionId,
      message: { ...message },
      messageId: message.id,
      resolvedQuestionId,
      pendingSteeringCount: pendingMessageList(record, runId).length
    };
  });
}

/**
 * Atomically marks every undelivered steering message as delivered and returns
 * them, so concurrent readers cannot claim the same guidance.
 */
export function consumePendingSteeringMessages({ dataDir, sessionId, runId = '', now = Date.now } = {}) {
  const cleanSessionId = normalizeCommsSessionId(sessionId);
  if (!cleanSessionId) {
    return failure('invalid-session-id', 'sessionId must be 3 to 128 letters, digits, dashes, or underscores');
  }
  const filePath = commsFilePath(dataDir, cleanSessionId);
  if (!filePath || !existsSync(filePath)) return { ok: true, sessionId: cleanSessionId, messages: [] };
  const lockPath = commsLockPath(dataDir, cleanSessionId);
  const nowMs = nowValue(now);

  return withFileLock(lockPath, () => {
    const record = readCommsUnlocked(filePath);
    if (!record) return { ok: true, sessionId: cleanSessionId, messages: [] };
    const pending = pendingMessageList(record, runId);
    if (!pending.length) return { ok: true, sessionId: cleanSessionId, messages: [] };
    for (const msg of pending) msg.deliveredAt = nowMs;
    record.updatedAt = nowMs;
    writeCommsUnlocked(filePath, record);
    return { ok: true, sessionId: cleanSessionId, messages: pending.map(msg => ({ ...msg })) };
  });
}

/**
 * Records one worker question. At most one question may be pending at a time and
 * each run may ask at most MAX_QUESTIONS_PER_RUN times.
 */
export function createWorkerQuestion({
  dataDir,
  sessionId,
  runId,
  question,
  options = [],
  expiresAt,
  now = Date.now
} = {}) {
  const cleanSessionId = normalizeCommsSessionId(sessionId);
  if (!cleanSessionId) {
    return failure('invalid-session-id', 'sessionId must be 3 to 128 letters, digits, dashes, or underscores');
  }
  const text = typeof question === 'string' ? question.trim() : '';
  if (!text) return failure('invalid-question', 'question must be a non-empty string');
  if (text.length > MAX_QUESTION_CHARS) {
    return failure('invalid-question', `question must be at most ${MAX_QUESTION_CHARS} characters`);
  }
  const cleanRunId = typeof runId === 'string' ? runId.trim().slice(0, MAX_SAFE_ID_CHARS) : '';
  const cleanOptions = normalizeOptions(options);
  const filePath = commsFilePath(dataDir, cleanSessionId);
  if (!filePath) return failure('invalid-session-id', 'Invalid sessionId format');
  const lockPath = commsLockPath(dataDir, cleanSessionId);
  return withFileLock(lockPath, () => {
    const nowMs = nowValue(now);
    if (Number.isFinite(expiresAt) && expiresAt <= nowMs) {
      return failure('question-expired', 'The worker has no time left to wait for an answer');
    }
    const record = readCommsUnlocked(filePath) || makeCommsRecord(cleanSessionId, nowMs);
    record.questions = record.questions.filter(entry => entry?.runId === cleanRunId);
    if (record.questions.some(entry => isQuestionPending(entry, nowMs))) {
      return failure('question-already-pending', 'A question is already waiting for the parent; wait for its answer before asking again');
    }
    if (record.questions.length >= MAX_QUESTIONS_PER_RUN) {
      return failure(
        'question-limit-reached',
        `This run already asked ${MAX_QUESTIONS_PER_RUN} questions; proceed with the best supported interpretation`
      );
    }
    const seq = record.nextQuestionSeq++;
    const entry = {
      id: `q_${seq}`,
      runId: cleanRunId,
      question: text,
      options: cleanOptions,
      status: 'pending',
      createdAt: nowMs,
      workerPid: process.pid,
      ...(Number.isFinite(expiresAt) ? { expiresAt } : {}),
      answer: '',
      answerId: '',
      resolvedAt: null
    };
    record.questions.push(entry);
    record.updatedAt = nowMs;
    writeCommsUnlocked(filePath, record);
    return { ok: true, sessionId: cleanSessionId, question: { ...entry } };
  }, Number.isFinite(expiresAt) ? Math.min(COMMS_LOCK_TIMEOUT_MS, Math.max(0, expiresAt - nowValue(now))) : COMMS_LOCK_TIMEOUT_MS);
}

/**
 * Zero-token polling wait. Only messages enqueued while the question is pending
 * can answer it. Observe the answer and resolve expiry under the same lock.
 */
export async function waitForQuestionAnswer({
  dataDir,
  sessionId,
  questionId,
  waitMs = DEFAULT_ASK_PARENT_WAIT_MS,
  signal,
  pollMs = STEER_WAIT_POLL_MS,
  now = Date.now
} = {}) {
  const cleanSessionId = normalizeCommsSessionId(sessionId);
  if (!cleanSessionId) {
    return failure('invalid-session-id', 'sessionId must be 3 to 128 letters, digits, dashes, or underscores');
  }
  const cleanQuestionId = normalizeCommsQuestionId(questionId);
  if (!cleanQuestionId) return failure('invalid-question-id', 'Invalid questionId format');
  const filePath = commsFilePath(dataDir, cleanSessionId);
  const lockPath = commsLockPath(dataDir, cleanSessionId);
  const budgetMs = clampInt(waitMs, 0, MAX_ASK_PARENT_WAIT_MS, DEFAULT_ASK_PARENT_WAIT_MS);
  const intervalMs = clampInt(pollMs, 20, 5_000, STEER_WAIT_POLL_MS);

  const answeredResult = question => ({
    ok: true,
    answered: true,
    status: 'answered',
    questionId: cleanQuestionId,
    answer: question.answer || '',
    sender: question.answerSender,
    messageId: question.answerId || '',
    message: 'Parent guidance received.'
  });

  const deadline = performance.now() + budgetMs;
  const inspect = status => {
    const record = readCommsUnlocked(filePath);
    if (!record) return failure('question-not-found', `Question not found: ${cleanQuestionId}`);
    const question = record.questions.find(entry => entry?.id === cleanQuestionId);
    if (!question) return failure('question-not-found', `Question not found: ${cleanQuestionId}`);
    if (question.status === 'answered') {
      return { done: true, result: answeredResult(question) };
    }
    if (question.status === 'pending') {
      if (!status) return { done: false };
      question.status = status;
      question.resolvedAt = nowValue(now);
      record.updatedAt = question.resolvedAt;
      writeCommsUnlocked(filePath, record);
    }
    return {
      done: true,
      result: {
        ok: true,
        answered: false,
        status: question.status,
        questionId: cleanQuestionId,
        message: question.status === 'timed_out'
          ? 'No parent guidance arrived before the wait budget expired.'
          : 'The parent channel closed before answering.'
      }
    };
  };

  for (;;) {
    const remaining = deadline - performance.now();
    const status = signal?.aborted ? 'aborted' : remaining <= 0 ? 'timed_out' : '';
    let state = inspect();
    if (status && !state.done && state.ok !== false) {
      state = withFileLock(lockPath, () => inspect(status), 0);
    }
    if (state.done) return state.result;
    if (status && state.code === 'steer-lock-busy') {
      return { ok: true, answered: false, status, questionId: cleanQuestionId };
    }
    if (state.ok === false) return state;
    await sleepWithSignal(Math.min(intervalMs, Math.ceil(remaining)), signal);
  }
}

function sleepWithSignal(ms, signal) {
  return new Promise(resolvePromise => {
    let timer = null;
    const finish = () => {
      if (timer) clearTimeout(timer);
      if (signal && onAbort) signal.removeEventListener('abort', onAbort);
      resolvePromise();
    };
    const onAbort = () => finish();
    if (signal?.aborted) {
      resolvePromise();
      return;
    }
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    timer = setTimeout(finish, ms);
  });
}

/**
 * Read-only snapshot used by getWorkerStatus and getSessionDetail.
 */
export function getWorkerCommsState({ dataDir, sessionId, runId = '', now = Date.now, includeHistory = true } = {}) {
  const cleanSessionId = normalizeCommsSessionId(sessionId);
  if (!cleanSessionId) return { pendingQuestion: null, pendingSteeringCount: 0, questions: [], messages: [] };
  const record = readCommsUnlocked(commsFilePath(dataDir, cleanSessionId));
  if (!record) return { pendingQuestion: null, pendingSteeringCount: 0, questions: [], messages: [] };
  const nowMs = nowValue(now);
  const pending = record.questions.find(entry => isQuestionPending(entry, nowMs) && (!runId || entry.runId === runId)) || null;
  return {
    pendingQuestion: pending
      ? {
          id: pending.id,
          question: pending.question,
          options: Array.isArray(pending.options) ? [...pending.options] : [],
          createdAt: Number(pending.createdAt) || 0
        }
      : null,
    pendingSteeringCount: pendingMessageList(record, runId).length,
    ...(includeHistory ? {
      questions: record.questions.map(entry => ({ ...entry })),
      messages: record.messages.map(entry => ({ ...entry }))
    } : {})
  };
}

/**
 * Resolves lingering pending questions when a run exits, crashes, or is aborted.
 */
export function resolveAbandonedQuestions({
  dataDir,
  sessionId,
  runId = '',
  status = 'aborted',
  lockWaitMs = COMMS_LOCK_TIMEOUT_MS,
  now = Date.now
} = {}) {
  const cleanSessionId = normalizeCommsSessionId(sessionId);
  if (!cleanSessionId) {
    return failure('invalid-session-id', 'sessionId must be 3 to 128 letters, digits, dashes, or underscores');
  }
  const resolvedStatus = ABORTED_RESOLUTION_STATUSES.has(status) ? status : 'aborted';
  const filePath = commsFilePath(dataDir, cleanSessionId);
  const lockPath = commsLockPath(dataDir, cleanSessionId);
  if (!existsSync(filePath) && !existsSync(lockPath)) {
    return { ok: true, sessionId: cleanSessionId, resolvedQuestionIds: [] };
  }
  const cleanRunId = typeof runId === 'string' ? runId.trim() : '';
  const nowMs = nowValue(now);

  return withFileLock(lockPath, () => {
    const record = readCommsUnlocked(filePath);
    if (!record) return { ok: true, sessionId: cleanSessionId, resolvedQuestionIds: [] };
    const resolvedQuestionIds = [];
    for (const entry of record.questions) {
      if (!entry || entry.status !== 'pending') continue;
      if (cleanRunId && entry.runId && entry.runId !== cleanRunId) continue;
      entry.status = resolvedStatus;
      entry.resolvedAt = nowMs;
      resolvedQuestionIds.push(entry.id);
    }
    const messages = record.messages.filter(msg => msg.deliveredAt !== null || (cleanRunId && msg.runId !== cleanRunId));
    if (resolvedQuestionIds.length || messages.length !== record.messages.length) {
      record.messages = messages;
      record.updatedAt = nowMs;
      writeCommsUnlocked(filePath, record);
    }
    return { ok: true, sessionId: cleanSessionId, resolvedQuestionIds };
  }, lockWaitMs);
}

/**
 * Removes the comms file while holding its lock when a session is deleted.
 */
export function deleteWorkerComms({ dataDir, sessionId } = {}) {
  const cleanSessionId = normalizeCommsSessionId(sessionId);
  if (!cleanSessionId) return { ok: true, deleted: false };
  const filePath = commsFilePath(dataDir, cleanSessionId);
  const lockPath = commsLockPath(dataDir, cleanSessionId);
  if (!existsSync(filePath) && !existsSync(lockPath)) return { ok: true, sessionId: cleanSessionId, deleted: false };
  return withFileLock(lockPath, () => {
    try {
      unlinkSync(filePath);
      return { ok: true, sessionId: cleanSessionId, deleted: true };
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      return { ok: true, sessionId: cleanSessionId, deleted: false };
    }
  });
}

---
name: external-subagent
description: Delegate local-codebase coding, refactoring, debugging, testing, or second-opinion review directly to the user's configured Direct-API model, local OpenAI Codex CLI, or local Claude Code CLI via the agy-powertools_external MCP server with native reactive wakeup and parallel batch wait.
---

# External Subagent Delegation

Use this skill to delegate local-codebase subtasks or second-opinion reviews directly to the user's configured Direct-API custom provider model, local OpenAI Codex CLI, or local Claude Code CLI (`子智能体 (Powertools)`) through `call_mcp_tool` on server `agy-powertools_external`.

## 1. When to Delegate vs Keep on Parent Agent

- **Delegate to `agy-powertools_external`**:
  - Local codebase exploration, reading, searching, coding, refactoring, debugging, test execution, and independent code reviews.
  - Parallel independent slices across separate files or modules.
- **Keep on the parent agent**:
  - Browser automation, `search_web`, and third-party MCP servers or external SaaS integrations.
  - Direct-API external subagents use local workspace tools (`list_dir`, `glob_files`, `search_files`, `read_file`, `edit_file`, `write_file`, `run_command`), while Native Codex workers run inside Codex's own sandbox (`read-only`, `workspace-write`, or explicitly requested `danger-full-access`) and Native Claude Code workers run through local `claude` CLI (inheriting the user's configured local MCP servers and hooks).

## 2. Available MCP Tools (`agy-powertools_external`)

Call these 7 tools directly with `call_mcp_tool`:

1. `external_list_workers`
   - Checks whether external subagents are enabled (`enabled: true/false`), inspects the user's configured default target, effort, model-override lock (`configured.allowModelOverride`), permission ceiling, and native reactive `wakeupCapability` (`enabled`, `nativePushAvailable`, `via`, `sidecarAvailable`, `preToolHookConfigured`), reports local OpenAI Codex availability plus its dynamic `codex.models` catalog (with exact case-sensitive slugs and per-model `supportedReasoningEfforts`), reports local Claude Code availability on demand (`includeClaudeCatalog: true` or when a `claude::*` target is configured), lists Direct-API providers, and returns live `activeWorkers` (with `runId` and `stillRunning: true`) and `recentWorkers` (with context window occupancy and output speed telemetry).
   - Optional arguments: `includeClaudeCatalog`, `forceClaudeCatalog`, `forceCodexCatalog`, `forceCatalog`, `includeCompanionCatalog`, `forceCompanionCatalog`, `conversationId`.
2. `external_ask`
   - Fast single-turn question, architecture check, or second-opinion request across Direct-API, local Codex, or local Claude Code targets.
   - Arguments: `prompt` (required), plus optional `target`, `systemPrompt`, `reasoningEffort`, `serviceTier` (Codex only), `images` (Codex only), `ephemeral` (Codex `--ephemeral` or Claude `--no-session-persistence`), `timeoutMs`. Omit `target` and `reasoningEffort` by default so the user's configured Settings target and effort are used.
3. `external_worker_run`
   - Full autonomous workspace subagent with background execution, live session persistence, diff tracking, native reactive wakeup, and context window / tok/s telemetry.
   - Always pass `prompt` and the absolute project `cwd` when starting a worker or following up on a finished session. For `waitOnly: true`, pass the `sessionId` and omit `prompt` and `cwd`.
   - Optional arguments include `target`, `sessionId`, `role`, `permission`, `reasoningEffort`, `serviceTier` (Codex only), `images` (Codex only), `ephemeral` (disables native CLI persistence and resume; for Claude Code also omits prompt, steps, and output body from local run records), `isolateWorktree` (boolean, run this worker in its own Git worktree), `maxSteps`, `timeoutMs` (total background execution time), `idleTimeoutMs`, `waitMs` (per-call wait), `async` (boolean, uses `waitMs: 0` unless a positive `waitMs` is supplied), `batchId` (optional shared batch ID), and `notifyOnComplete` (boolean, defaults to `true`). Omit `target` and `reasoningEffort` by default so the user's configured Settings target and effort are respected.
   - **`isolateWorktree: true`** checks the project out into a dedicated Git worktree on branch `agy-worker/<sessionId>` under the plugin data directory and runs the worker there, so parallel writers never share one working tree. It requires `permission` above `read-only`, a Git repository with at least one commit, and cannot be combined with `ephemeral: true`. When the directory is not a Git repository the worker silently falls back to the requested `cwd` and returns `isolationFallbackReason` (`Not a Git repository`, `Git repository has an unborn HEAD (no commits yet).`, or `read-only-permission`). The response carries `worktree` (`status`, `worktreePath`, `effectiveCwd`, `branch`, `baseSha`, `baseBranch`, `baseDirty`) plus `requestedCwd`. Follow-ups on that `sessionId` stay inside the same worktree even if `cwd` points at the main repository again.
4. `external_wait_workers`
   - Await or inspect a batch of one or more background workers and arm a single coalesced native Antigravity reactive wakeup when members are still running.
   - Arguments: optional `batchId`, optional `members: [{ sessionId, runId? }]`, optional `until` (`"all"` default, or `"any"`), optional `waitMs` (default `0` to inspect and arm immediately; positive values clamped to `50..150000` for bounded synchronous wait), and optional `notifyOnComplete` (defaults to `true`).
   - Returns `{ ok, batchId, until, ready, pendingCount, completedCount, results, pending, missing, wakeArmed, wakeMode, wakeFallbackReason, message }`.
5. `external_stop_worker`
   - Aborts a running background worker programmatically instead of asking the user to press Stop in the Powertools UI.
   - Arguments: `sessionId` (required), plus optional `reason` (short, echoed back in the response).
   - Requires external subagents to be enabled and the current conversation to be verified by the host environment or a pre-tool hook claim matching the host's tool call ID. It can stop a worker from that conversation across MCP processes or the sidecar. Workers without a verified conversation can be stopped in the Powertools UI.
   - Returns `{ ok: true, sessionId, aborted, status, reason?, stillRunning?, message }`.
   - A repeated stop returns `aborted: false` and the current status. A session outside the calling conversation returns `not-running`. A successful stop acknowledges the targeted run in the calling conversation's wakeup batches. Batches with other pending members stay armed.
6. `external_worktree_action`
   - Inspect, merge, or discard the isolated worktree behind an `isolateWorktree: true` session. Arguments are `sessionId` and `action` (required), plus optional `strategy` (`"apply"` default, or `"merge_commit"`), `file` (repository-relative path to scope `diff`), and `maxChars` (`diffPreview` budget, default `60000`).
   - `action: "diff"` returns `{ ok, changedFiles, aheadCommits, hasUncommitted, statText, diffPreview, truncated }` and includes untracked text, binary, and symbolic-link entries. It leaves the main workspace untouched and reports symlinks without following their targets.
   - `action: "merge"` with `strategy: "apply"` writes the worker patch into the main working tree without staging it. A fallback to `git apply --3way` requires a clean `--check`. `strategy: "merge_commit"` records a `--no-ff` merge commit. A conflict returns `{ ok: false, conflict: true, code: "merge-conflict" }` and preserves the main workspace, isolated worktree, and `agy-worker/<sessionId>` branch.
   - `action: "discard"` removes the worktree, its sidecar metadata, and the `agy-worker/<sessionId>` branch. Discarding an already closed worktree is idempotent. `merge` and `discard` return `code: "session-active"` while the session is still running. `diff` and `merge` on a closed worktree return `code: "worktree-already-merged"` or `code: "worktree-already-discarded"`.
7. `external_steer_worker`
   - Sends mid-flight guidance to a running Direct-API, Claude Code, Codex (`codex app-server`), or steering-capable companion worker without restarting it. Arguments are `sessionId` and `message` (required, up to 8000 characters), plus optional `replyTo` (a `questionId` from an `external_worker_question` wakeup).
   - The verified owning conversation can send guidance for the worker's next model step or open input stream. Use `replyTo` to answer exactly the named pending question; the reply goes to `ask_parent` instead of also being injected as guidance. A stale reply is rejected with `question-not-pending`. If the conversation cannot be verified, use live steering in the Powertools UI.
   - Returns `{ ok: true, sessionId, queued, messageId, resolvedQuestionId, pendingSteeringCount, message }`. Error codes are `invalid-session-id`, `invalid-message`, `worker-owner-unverified`, `steer-direct-api-only`, `worker-not-running`, `steer-message-limit`, and `session-not-found`. A Codex worker that fell back to `codex exec` does not support mid-flight steering and returns `steer-direct-api-only`; a finished worker returns `worker-not-running`, so continue it with `external_worker_run({ sessionId, prompt })` instead.
   - Use it for real course corrections, scope changes, or answers only. Do not narrate routine progress into a running worker.

## 3. Target Formats and Exact Model Slugs

- **Omit `target` and `reasoningEffort` by default**: Always let `external_ask` and `external_worker_run` inherit the user's configured Settings target and effort unless the user explicitly asks to switch models or effort. Unless the user enables "Allow main chat to override model & effort" (`externalAllowModelOverride`) in Settings, configured target and effort values are locked and any differing `target` or `reasoningEffort` is clamped back to the user's configured Settings (`targetLocked: true` / `effortLocked: true`).
- **Direct-API target**: `<providerId>::<model>` across the 4 Direct-API protocols (`openai`, `openai-responses`, `anthropic`, `gemini`). Supports `reasoningEffort` (`none`, `low`, `medium`, `high`, `xhigh`); omit it to use the user's configured `externalWorkerEffort` or the model default.
- **Native OpenAI Codex targets**:
  - `codex::default` uses the user's local Codex CLI/Desktop default model from `~/.codex/config.toml`.
  - `codex::<exact_slug>` targets a specific Codex model. Always preserve the **exact case-sensitive slug** returned by `external_list_workers` (for example `codex::example/model-name` or `codex::example/Model-Name`); never lowercase or rewrite model IDs.
  - Pass `reasoningEffort` only with an effort value listed in that model's `supportedReasoningEfforts` (for example `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`, `ultra`). Omit it to use the user's configured `externalWorkerEffort` / `externalCodexEffort` or the model default.
  - Pass `serviceTier` when overriding the Codex speed tier (for example `default`, `priority`, `fast`, `flex`, `ultrafast`). Omit it to use the user's configured `externalCodexServiceTier` or `~/.codex/config.toml`.
- **Native Claude Code CLI targets**:
  - `claude::default` uses the user's local Claude Code CLI default model (`~/.claude/settings.json`).
  - `claude::<model>` targets a specific Claude Code alias or model ID (such as `claude::opus`, `claude::sonnet`, or `claude::haiku`).
  - `reasoningEffort` accepts `low`, `medium`, `high`, `xhigh`, and `max`.
  - `workspace-exec` uses `--permission-prompts none` and requires Claude Code CLI `>= 2.1.259`; older versions are explicitly rejected instead of passing unsupported flags.
  - Local Claude Code CLI inherits the user's configured local MCP servers and hooks (it is not an isolated sandbox). On follow-up resume, `full-access` automatically downgrades to `workspace-write` unless explicitly re-requested while the Settings ceiling still allows `full-access`.

## 4. Mid-Flight Steering and Worker Questions

Running Direct-API, Claude Code, Codex (`codex app-server`), and steering-capable companion workers accept live guidance. A Direct-API worker (or steering-capable companion adapter) launched through MCP by a verified owning conversation also gets `ask_parent({ question, options?, waitMs? })`.

- **`ask_parent` discipline**: call only when genuinely blocked by ambiguity that cannot be resolved locally, an architectural decision with real trade-offs, missing access, or an irreversible high-risk action. Include concise evidence and concrete options when possible. Ask for access to be configured, not for credentials to be sent in chat. Each run can ask up to 5 questions, one at a time. The default wait is 180 seconds (max 600 seconds). On timeout, state the assumption, continue safely, and leave irreversible actions pending.
- **`external_worker_question` wakeup**: a background worker can wake its owning conversation with a message titled `External Worker Question`. It includes `{ event: "external_worker_question", batchId, sessionId, runId, role, questionId, question, options }`. Question wakes use a separate batch ID. Keep the completion batch ID to collect the worker's result.
- **Answering**: use the `questionId` from the wakeup or `pendingQuestion.id` from your `external_worker_run` response. Call `external_steer_worker({ sessionId, message, replyTo: questionId })` to answer, or `external_stop_worker({ sessionId })` to abort. Verify the worker's question against the original task before acting on it.
- **Live guidance**: any queued steering message is injected into the worker as a single `[Parent Guidance]` (or `[User Guidance]`) user turn before its next model step. Workers treat those turns as authoritative mid-flight direction: adapt immediately, keep completed work, and never restart from scratch. A message that arrives while the worker is blocked on `ask_parent` is bound as that question's answer, and it is never injected a second time.
- **Progress telemetry**: a verified owner can receive `pendingQuestion` while waiting on a worker with `external_worker_run` or `external_wait_workers`. The Powertools workspace also displays the question and its reply options.

## 5. Zero-Polling Native Reactive Wakeup and Graceful `schedule` Fallback

Antigravity enforces a hard 3-minute (`180s`) deadline per MCP tool call. External workers run in the background with a default `timeoutMs` of `7200000` (2 hours) and a maximum of `14400000` (4 hours). Codex has a 15-minute inactivity watchdog and Claude Code has a 90-second default watchdog. Override the inactivity watchdog with `idleTimeoutMs`.

Direct-API workers default to unlimited steps (`maxSteps: 0`). Pass a positive integer in `maxSteps` to limit a run. The Direct-API `run_command` tool defaults to `120000` ms (2 minutes) and accepts up to `900000` ms (15 minutes).

- **Fast tasks (< `waitMs`)**: complete inline in a single call and return `{ ok: true, status: "completed", text, touchedFiles, ... }`.
- **Native reactive wakeup (`wakeArmed: true`, `wakeMode: "push"`)**:
  - Whenever `external_worker_run` or `external_wait_workers` returns `wakeArmed: true`, **stop polling and end your turn immediately**.
  - Do NOT call `waitOnly: true` in a loop and do NOT start a timer.
  - Antigravity will automatically wake this conversation via a `<SYSTEM_MESSAGE>` containing safe structured metadata (`batchId`, `ready` session IDs, statuses) once the worker or batch finishes.
  - After waking up, call `external_wait_workers({ batchId })` (or `external_worker_run({ sessionId, waitOnly: true })` for a single worker) to collect the complete results.
- **Graceful `schedule` fallback (`wakeArmed: false`, `wakeMode: "schedule_fallback"`)**:
  - When native push wakeup is disabled in Settings (`setting_disabled`), Sidecar / `agentapi` is unavailable (`sidecar_unavailable` / `agentapi_unavailable`), or conversation ownership could not be host-verified (`owner_unverified`), the tool returns `wakeArmed: false`, `wakeMode: "schedule_fallback"`, and `wakeFallbackReason`.
  - Prefer setting a single Antigravity native `schedule` timer (or a bounded `external_wait_workers` wait) and then checking with `external_wait_workers({ batchId })` or `external_worker_run({ sessionId, waitOnly: true })` instead of repeated 120s polling loops.
- **Never re-send the prompt or treat `stillRunning: true` as a failure**: re-sending the prompt is unnecessary because the worker is still making progress in the background.

## 6. Parallel Batch Workflow and Multi-Turn Follow-Ups

- **Single background task**: call `external_worker_run({ prompt, cwd, role, permission })` (or add `async: true` to return immediately). If it returns `stillRunning: true` with `wakeArmed: true`, end your turn and wait for the wakeup `<SYSTEM_MESSAGE>`, then collect with `external_worker_run({ sessionId, waitOnly: true })` or `external_wait_workers({ batchId })`.
- **Parallel batch workflow (zero-polling coalesced wakeup)**:
  1. Launch each independent worker with `external_worker_run({ prompt, cwd, role, async: true })` (you may also pass `notifyOnComplete: false` on individual fan-out launches).
  2. Call `external_wait_workers({ members: [{ sessionId: s1, runId: r1 }, { sessionId: s2, runId: r2 }, ...], until: "all", waitMs: 0 })` (or `until: "any"` to wake on the first completion). This freezes a single `batchId` and supersedes per-worker wakeups so you receive **one** merged wakeup.
  3. If `ready: false` and `wakeArmed: true`, **end your turn immediately**.
  4. When the `<SYSTEM_MESSAGE>` arrives, call `external_wait_workers({ batchId })` once to collect every worker's full output.
- **Isolated parallel-write workflow (`isolateWorktree: true`)**:
  1. Use it whenever two or more workers may edit the same repository, and whenever a worker must not disturb the user's current working tree while it runs.
  2. Launch each writer with `external_worker_run({ prompt, cwd, permission: "workspace-write", isolateWorktree: true, async: true })`. Each call returns its own `worktree.worktreePath`, `worktree.effectiveCwd`, and `worktree.branch`.
  3. Follow up on a finished worker with the same `sessionId`; the worker keeps running inside that worktree even if you repeat the main repository `cwd`. Do not start a second isolated worktree for the same task.
  4. Inspect before merging: `external_worktree_action({ sessionId, action: "diff" })` returns `changedFiles`, `aheadCommits`, `hasUncommitted`, `statText`, and `diffPreview`.
  5. Merge one worker at a time with `external_worktree_action({ sessionId, action: "merge" })` (`strategy: "apply"` keeps the index untouched; `strategy: "merge_commit"` records a merge commit). A `merge-conflict` result leaves the main workspace untouched and preserves the worktree plus `agy-worker/<sessionId>` branch, so inspect the diff, resolve, or `action: "discard"`.
  6. When a worker's result is no longer needed, call `external_worktree_action({ sessionId, action: "discard" })`; never leave orphan `agy-worker/*` branches behind.
  7. `merge` and `discard` are refused while the session is still running (`code: "session-active"`), and a session that was not launched with `isolateWorktree: true` cannot be resumed into one (`code: "worktree-resume-unsupported"`).
- **Follow-up on a finished session**: call `external_worker_run({ sessionId, prompt, cwd })` with a new prompt and the absolute workspace path. Direct-API replays persisted messages. Native Codex resumes the stored thread ID via `codex app-server` (with `codex exec resume` fallback). Native Claude Code runs `claude --resume` on the stored session ID.
- **Stopping a running worker**. Call `external_stop_worker({ sessionId, reason })` when the user asks to cancel a worker. If the MCP caller cannot verify the conversation, use Stop in the Powertools UI. Wait for shutdown before resuming the worker with new instructions.

## 7. Permission Ceiling and Disabled State

- External subagents run only when enabled in Powertools Settings (`externalSubagents: true`). When turned off, `external_ask` and `external_worker_run` return `{ ok: false, code: "disabled", error: "Powertools external subagents are disabled in Settings." }`.
- When `configured.permissionLocked` is `true`, the user has turned on "Always use the permission above": every worker runs with the tier set in Settings (Direct API workers use at most `workspace-exec`), and any `permission` argument is ignored. State any read-only expectation in the prompt instead.
- Otherwise, request the minimum permission needed. A local Codex or Claude Code worker starts with `full-access` only if Settings allows it and the call explicitly requests `permission: "full-access"`. With that ceiling, omitted permission defaults to `workspace-write`. Codex uses `danger-full-access` and Claude Code uses `--dangerously-skip-permissions` only for explicitly granted full access; both apply the current ceiling on resume, and Claude Code downgrades omitted resume permission from `full-access` to `workspace-write`. Direct API workers reject `full-access`.
- Pass `parentConversationId` when you know the owning Antigravity conversation ID for UI attribution, especially if several conversations are running in the same workspace. Native reactive wakeup always requires host-verified ownership via the `PreToolUse` hook or `ANTIGRAVITY_CONVERSATION_ID` and never guesses across chats.

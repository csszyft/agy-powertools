<div align="center">
  <img src="assets/logo.svg" width="72" height="72" alt="Agy Powertools Logo" />
  <h1>Agy Powertools</h1>
  <p><strong>Local enhancement plugin for Antigravity 2.0</strong></p>
  <p>13 UI languages, context and usage stats, multi-account switching, quota estimation, no-TUN proxy, multi-device sync, SSH and WSL2 support, third-party model subagents</p>
  <!-- plugin-badges:start -->
  <p>
    <a href="https://github.com/csszyft/agy-powertools/releases"><img src="https://img.shields.io/github/v/release/csszyft/agy-powertools?include_prereleases&label=Release&color=2563eb" height="20" alt="Release" /></a>
    <a href="https://github.com/csszyft/agy-powertools/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/csszyft/agy-powertools/ci.yml?label=CI" height="20" alt="CI" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/github/license/csszyft/agy-powertools?label=License&color=16a34a" height="20" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Antigravity-2.33--2.38%2B-0f172a" height="20" alt="Antigravity 2.33-2.38+" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22.13-339933" height="20" alt="Node.js >= 22.13" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20WSL2-475569" height="20" alt="Platform" />
  </p>
  <!-- plugin-badges:end -->
  <p><a href="README.md">简体中文</a> | <a href="docs/README_ZH_TW.md">繁體中文</a> | <strong>English</strong> | <a href="docs/README_FR.md">Français</a> | <a href="docs/README_JA.md">日本語</a> | <a href="docs/README_KO.md">한국어</a> | <a href="docs/README_DE.md">Deutsch</a> | <a href="docs/README_ES.md">Español</a> | <a href="docs/README_RU.md">Русский</a> | <a href="docs/README_VI.md">Tiếng Việt</a> | <a href="docs/README_PT_BR.md">Português (BR)</a> | <a href="docs/README_TR.md">Türkçe</a> | <a href="docs/README_TH.md">ไทย</a></p>
  <p>
    <a href="#screenshots">Screenshots</a> |
    <a href="#features">Features</a> |
    <a href="#stable-vs-beta">Stable vs Beta</a> |
    <a href="#installation">Installation</a> |
    <a href="#configuration">Configuration</a> |
    <a href="#changelog">Changelog</a>
  </p>
</div>

<p align="center">
  <img src="docs/images/hero-workspace.png" alt="Agy Powertools workspace" width="100%" />
</p>

> Attaches to Antigravity 2.0 over the local debugging interface and reads local session databases and logs in read-only mode. It does not modify client installation files or open external web pages.

---

## Screenshots

<table>
  <tr>
    <th width="50%">Composer Indicators, Dual-Ring Quota &amp; Git Bar</th>
    <th width="50%">Overview Progress, Quota &amp; Subagents</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/card-composer.png" alt="Composer context, speed, quota popovers and Git bar" width="100%" />
      <p>Inspect context breakdown, recent speed and cache-hit dual curves, and 5-hour plus weekly quotas (with a 7-day pace marker in Beta) next to the composer, with an optional Git branch tray above the input (Beta).</p>
    </td>
    <td>
      <img src="docs/images/card-overview-panel.png" alt="Overview task progress, quota and subagents" width="100%" />
      <p>Displays live step progress bars, task checklists, tool call counts, active account quotas, and linked subagents inside the right Overview pane, with narrow-window pinning.</p>
    </td>
  </tr>
  <tr>
    <th>Usage Overview (Light)</th>
    <th>Usage Overview (Dark)</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/card-dashboard-light.png" alt="Usage overview in light theme" width="100%" />
      <p>Summarizes requests, tokens, cache hit rate, estimated cost, activity heatmap, and model health for the current weekly quota cycle, with account and source filters.</p>
    </td>
    <td>
      <img src="docs/images/card-dashboard-dark.png" alt="Usage overview in dark theme" width="100%" />
      <p>Follows the client light and dark themes automatically, comparing token share, cost share, cache hit rate, and time to first token across models.</p>
    </td>
  </tr>
  <tr>
    <th>Request Events &amp; Source Filters</th>
    <th>Multi-Account Switching, Countdowns &amp; Burn Curves (Off by default)</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/card-requests.png" alt="Request events and source filters" width="100%" />
      <p>Filter individual requests by account, source, model, conversation, and outcome, flagging short-interval cache drops, compactions, and actual response model routing (Beta).</p>
    </td>
    <td>
      <img src="docs/images/card-accounts.png" alt="Multi-account switching and quota burn curves" width="100%" />
      <p>Store and switch multiple Google accounts locally through OS keyrings, showing 5-hour and weekly quotas, reset countdowns, and local burn curves (Beta).</p>
    </td>
  </tr>
  <tr>
    <th>Categorized Settings, 13 Languages &amp; Custom Themes</th>
    <th>Account Options, No-TUN Proxy &amp; Update Controls</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/card-settings.png" alt="Categorized settings and custom CSS themes" width="100%" />
      <p>Six categorized tabs with cross-tab search, 13 UI languages, local fonts and weights, compact layout, user bubble tinting, and multi-theme custom CSS.</p>
    </td>
    <td>
      <img src="docs/images/card-proxy.png" alt="Account toggles and no-TUN proxy settings" width="100%" />
      <p>Route Antigravity through an HTTP or SOCKS5 proxy without system-wide TUN, with local proxy auto-detection, connectivity testing, and Windows direct-launch shortcuts.</p>
    </td>
  </tr>
  <tr>
    <th>Advanced AI &amp; External Subagents (Beta, off by default)</th>
    <th>Multi-Device Sync, WebDAV &amp; Update Channels</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/card-ai-assist.png" alt="Advanced AI features and multi-column model picker" width="100%" />
      <p>Includes thinking translation, automatic title translation, composer intent prediction, prompt enhancement, and MCP-based subagents backed by local Codex, Claude Code CLI, or custom models.</p>
    </td>
    <td>
      <img src="docs/images/card-channels.png" alt="System sync and update channel switch" width="100%" />
      <p>Aggregate usage across devices via a shared folder or SSH, sync non-secret settings over WebDAV (Beta), and switch between Stable and Beta update channels in About.</p>
    </td>
  </tr>
</table>

---

## Features

- **13 UI languages**: Supports Simplified and Traditional Chinese, English, French, Japanese, Korean, German, Spanish, Russian, Vietnamese, Brazilian Portuguese, Turkish, and Thai across menus, dialogs, settings, and Swarm panels without altering chat text or code blocks; supports hot-reloading `custom-i18n.json`.
- **Context, speed, and quota indicators**: Shows context category breakdown, cache reuse, and compaction counts next to the composer, alongside throughput and cache-hit dual curves, time to first token, and optional concentric `5h + Weekly` quota rings and perimeter halos.
- **Local usage dashboard and multi-device sync**: Adds a `Powertools` sidebar page (and optional titlebar quick popover) combining desktop and `agy` CLI usage, with 16 display currencies using live exchange rates and optional shared-folder or SSH aggregation across devices (chat bodies are never synced).
- **Layout, full-text search, and Overview**: Offers compact spacing, user message bubble tinting, local font controls, and custom CSS; extends native search to message bodies, code blocks, and terminal commands; renders task progress, subagent status, and quotas in Overview, plus taskbar unread counts when background chats finish.
- **Session actions and input helpers**: Fork a new chat from any reply, edit sent messages in place, export conversations to Markdown, open files in external editors with line jumps via **Open with >**, drag folders to create projects, convert local files over 20 MB to native mentions, and optionally turn long pasted text into `.txt` attachments.
- **Multi-account switching and no-TUN proxy (off by default)**: Isolates multiple Google accounts via Windows Credential Manager, macOS Keychain, or Linux Secret Service with optional auto-switch on depletion and a Gemini-only dual-window view; routes Antigravity over HTTP or SOCKS5 with local proxy detection, connectivity checks, and Force HTTP/1.1.
- **SSH remote and WSL2 support**: Reads remote sessions and usage telemetry in desktop SSH windows without installing anything on the server; handles Windows + WSL2 cross-system bridging, credential isolation, and relaunches.
- **Experimental AI features (off by default)**: Provides thinking translation (built-in login-free engine or custom AI model), automatic new-chat title translation, inline `Tab` intent prediction, 4-protocol custom providers (OpenAI, OpenAI Responses, Anthropic, Gemini), and MCP external subagents powered by local Codex or custom models.

---

## Stable vs Beta

Powertools maintains two release channels, **Stable** and **Beta**, sharing the same local settings and usage data.

| Item | Stable | Beta |
| --- | --- | --- |
| Version line | `v2.19.x` | `v2.20.0-beta.x` |
| Default channel | Active on fresh install | Opt-in via Settings |
| Release cadence | Steadier, focused on verified fixes and client compatibility | More frequent, introducing new features while they settle |
| Recommended for | Daily work where predictable behavior matters | Testing upcoming features and sharing feedback |

### How to switch channels

1. Open **Powertools -> Settings** and scroll to the **About** section at the bottom of any settings tab (such as **System** or **Accounts & Proxy**).
2. Change **Update channel** to **Beta** or **Stable**, then click **Check for updates** to install.
3. Returning from Beta to Stable **does not force a downgrade**. The plugin stays on your current build until a newer Stable version is published. Switching channels preserves settings, saved accounts, and local usage history.

### Features currently exclusive to v2.20 Beta

The following features are currently available in `v2.20.0-beta.x` and will graduate to Stable after validation:

- **Workspace and offline previews**: Composer Git status and branch switcher bar (open workspace folder, search and switch local branches, inspect worktree checkouts, off by default); offline Office preview for `.xlsx`, `.csv`, `.tsv`, and `.docx` (off by default); local HTML preview in the built-in browser (off by default).
- **AI helpers and external subagents**: Local **Claude Code CLI** backend for external subagents; unified multi-column provider, model, and reasoning-effort picker; composer prompt enhancer (`Alt+Shift+E` by default with custom hotkey recording and one-click restore, off by default); separate translation target language and custom sidebar title translation prompt.
- **Quota planning and extra sources**: Local 7-day weekly quota pace line and daily budget guidance; offline quota snapshots, account notes, and click-to-open burn curves; configurable extra usage sources (toggle `agy` CLI merging, include local T3 Code / Orca Antigravity ACP sessions, and optionally include safety precheck models); actual response model and routing variant observation across stats and request events.
- **Themes, sync, and UI toggles**: Multi-theme custom CSS manager (4 built-in presets including `pixel-mascots`, per-theme `.css` files, and preset reset); WebDAV sync for non-secret settings, CSS themes, custom dictionaries, and account notes; macOS animation frame rate cap (15 to 60 FPS); sidebar creation-date prefixes, auto-expand main thinking blocks, auto-collapse MCP tool cards; curated companion extensions directory with local detection.

---

## Useless Features (But Cool)

<p align="center">
  <img src="docs/images/card-border-beam.webp" alt="Working composer border beam preview" width="100%" />
</p>

<p align="center">
  <img src="docs/images/card-sidebar-beam.webp" alt="Sidebar running border beam preview" width="100%" />
</p>

<p align="center">
  <img src="docs/images/card-progress-orb.webp" alt="3D task progress particle orb preview" width="100%" />
</p>

- **Working composer border beam (off by default)**: Uses a lightweight WebGL shader to animate around the composer while the agent is working and stops rendering once idle, with 6 color palettes and a `0.25x - 2.0x` speed control.
- **Sidebar running border beam (off by default)**: Highlights active conversations in the sidebar with **Bottom sweep**, **Inner pulse**, or **Outer pulse** styles, switching to amber when waiting for approval.
- **3D task progress orb (individually toggleable)**: Renders a 3D particle orb in the right Overview Task Progress card that morphs across 5 live states (Solving, Searching, Working, Composing, and Connecting), pausing automatically when the window is unfocused or hidden; can be turned off independently under **Settings -> Stats & Chat** to keep only the checklist and dot bar.

---

## Installation

> Requirements: Antigravity installed and launched at least once. Uses local Node.js `>= 22.13` or falls back to Antigravity's bundled `agy-node`. No `npm install` or administrator privileges required.

### Option 1: Let an Agent install it (recommended)

Send this prompt to Antigravity or another local coding agent:

> Please install Agy Powertools from https://github.com/csszyft/agy-powertools . Read README_EN.md and docs/INSTALL_AGENT.md first, and run the unified installer provided by the project using local Node.js or Antigravity's bundled runtime. Keep all other plugins, account settings, and chat history intact, and do not force-close the running client. Verify the installed version afterward and remind me if a client restart is needed.

See [Agent installation guide](docs/INSTALL_AGENT.md) for details.

### Option 2: Command line

Download and extract the latest ZIP from [Releases](https://github.com/csszyft/agy-powertools/releases) (or clone this repository), then run:

```powershell
# Windows (PowerShell)
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

```sh
# macOS / Linux / WSL2
sh ./install.sh
```

Reinstalling keeps saved settings and does not force-close Antigravity. Restart Antigravity after finishing your task; **Powertools** will appear in the left sidebar. On macOS, opening the original app automatically relaunches once with the debug flag when needed, or you can create a direct-launch app at `~/Applications/Antigravity (Powertools).app` from Settings (if pinned to the Dock, the original signed app opens as a separate Dock tile due to macOS bundle ID matching; remove the launcher anytime from **Settings -> System** or by moving it to the Trash).

### Updates and uninstall

- **In-app updates**: Open **Powertools -> Settings -> About -> Check for updates** and click **Install update**. Packages are SHA-256 verified and roll back automatically if startup fails.
- **Uninstall**: Run `powershell -NoProfile -ExecutionPolicy Bypass -File .\uninstall.ps1` (Windows) or `sh ./uninstall.sh` (macOS / Linux / WSL2). Append `--keep-settings` to preserve preferences. Native chat history, accounts, and other plugins are untouched.

---

## Configuration

All options apply live across the 6 categorized tabs in **Powertools -> Settings**, with cross-tab search, per-section reset, JSON export/import, and full reset.

<details>
<summary><strong>Expand all settings, environment variables, and paths</strong></summary>

### General

| Setting | Default | Description |
| --- | --- | --- |
| Enable Powertools | On | Master switch; pauses UI enhancements while keeping saved settings |
| Language | System locale | Choose from 13 interface languages |
| Local font and weight | Client defaults | Search local fonts and set UI/code font and weight (terminal keeps default) |
| Compact layout | On | Tightens line height, block spacing, and tool rows while keeping client font size |
| Tint user message bubbles | Off | Adds background tint and border to user messages with presets, custom color, and strength |
| Custom CSS | Off | Hot-reloading local `custom.css`; Beta adds multi-theme manager with 4 built-in presets |
| Titlebar quick overview | Off | Adds a top-right trigger to open the Powertools popover over the active chat |

### Motion & Sidebar

| Setting | Default | Description |
| --- | --- | --- |
| Animation frame rate (Beta) | Match display | Cap status indicators and 3D orb rendering at 15, 24, 30, 45, or 60 FPS on macOS |
| Working composer border beam | Off | Animated border beam while working with 6 palettes and speed slider |
| Composer quota halo | Off | Draws remaining quota along the composer border with window and tone options |
| Sidebar running border beam | Off | Sweep or pulse border on active sidebar chats (amber when waiting for approval) |
| Show creation date in sidebar titles (Beta) | Off | Adds a muted `MM-DD` creation date prefix without changing saved titles |
| Sidebar running conversations group | Off | Pins active chats, subagents, and approval items at the top of the sidebar |
| Conversations per project | `Default (6)` | Controls visible chats per project (`Default (6)`, `1-10`, or `Show all`) |
| Taskbar unread badge | On | Shows `(N)` unread count in the window title when background chats complete |
| Persistent outline / Keep Overview | On | Keeps turn navigation visible and preserves Overview panel state across chats |
| Pin Overview in narrow windows | Off | Keeps Overview docked when narrow (also toggleable via the Overview pin) |
| Composer worktree & branch bar (Beta) | Off | Displays workspace path and searchable local Git branch switcher above the composer |

### Stats & Chat

| Setting | Default | Description |
| --- | --- | --- |
| Merge external usage sources | CLI on / others off | Merges `agy` CLI usage; Beta adds independent CLI toggle, local T3 Code / Orca ACP, and safety precheck models |
| Cost basis / Token unit / Currency | Standard / `K/M/B` / `USD` | Choose standard/promo rates, compact/Chinese units, and 16 currencies with live FX rates |
| Context ring / Speed & stats | On | Context breakdown and speed dial with semantic, muted, or icon-only styles |
| Composer quota indicator | Off | Displays `Auto`, `5h`, `Weekly`, or concentric `5h + Weekly` quota beside the context ring |
| Task progress / Overview quota | On / Off | 3D orb (individually toggleable), 20-dot progress bar, step list, and account/Codex quotas |
| Subagent stats / Turn duration / Footer | On / On / Off | Per-subagent usage, turn duration headers (click for tools), and reply footer stats |
| Stage updates / Parallel search & read | Off / Off | Brief progress updates folded on completion; optional guidance to batch file reads |
| Auto-expand thinking blocks (Beta) | Off | Keeps main-chat thinking blocks expanded while respecting manual collapse |
| Auto-collapse MCP tool cards (Beta) | Off | Collapses finished (or default) MCP tool cards without hiding active, pending, or failed cards |
| Full-text search in native picker | On | Searches message bodies, code blocks, and terminal commands inside native search |
| Branching / Edit / Export / File menu | On | Session forking, inline edit, Markdown export, **Open with >**, and `ssh` paste parsing |
| Auto-attach long pasted text | Off | Converts plain text over threshold (`1K-8K` chars) into private `.txt` attachments |
| Office preview (Beta) | Off | Offline `.xlsx`, `.csv`, `.tsv`, and `.docx` preview with search, sheets, and outline |
| Local HTML preview (Beta) | Off | Opens local `.html` / `.htm` files inside the built-in browser over a random loopback token |
| Drop folders onto sidebar | On | Drag local folders onto the sidebar to create or open projects |

### Accounts & Proxy

| Setting | Default | Description |
| --- | --- | --- |
| Enable multi-account switching | Off | Opt-in with risk notice; sidebar switcher, hide Claude/GPT quota option, and auto-switch |
| Application proxy (no TUN) | Off | HTTP / SOCKS5 / HTTPS proxy with auto-detection, connectivity check, Force HTTP/1.1, and direct shortcut |

### System

| Setting | Default | Description |
| --- | --- | --- |
| macOS auto-relaunch / Direct-launch app | On / Opt-in | Auto-relaunches once with debug flag on cold start, or creates a `~/Applications` launcher |
| Context target (Experimental) | `Default` | Choose `Default`, `256K`, `500K`, or `1M` (`Default` leaves client behavior unchanged) |
| Multi-device usage sync | Off | Aggregates usage via shared folder or SSH (no chat bodies) with privacy-safe export |
| WebDAV sync (Beta) | Off | Syncs non-secret settings, CSS themes, custom dictionaries, and account notes without uploading credentials |
| Settings backup & reset | - | Export/import portable JSON settings (excluding secrets) or restore defaults |
| Update channel | `Stable` | Switch between Stable and Beta in About without forced downgrade |

### Advanced (Beta)

| Setting | Default | Description |
| --- | --- | --- |
| Thinking / Activity translation | Off | Translates thinking blocks and step summaries via built-in free engine or custom AI model; Beta adds independent target language |
| Auto-translate new conversation titles | Off | Translates auto-generated non-target-language titles in place; Beta adds custom prompt |
| Composer intent prediction | Off | Inline `Tab` follow-up suggestions in idle empty composers |
| Composer prompt enhancer (Beta) | Off | `Alt+Shift+E` (customizable hotkey) in-place draft rewrite using workspace context with one-click restore |
| Subagents (Powertools) | Off | Delegates local repository tasks via MCP to local Codex, Claude Code CLI (Beta), or custom models |
| Custom providers & model picker | - | Configure OpenAI, OpenAI Responses, Anthropic, and Gemini providers with unified multi-column selection |

### Environment variables & paths

| Name / Path | Description |
| --- | --- |
| `ANTIGRAVITY_USER_DATA_DIR` | Custom Antigravity user-data directory for isolated profiles |
| `ANTIGRAVITY_CLI_DATA_DIR` | Custom `agy` CLI data directory (defaults to `~/.gemini/antigravity-cli`) |
| `ANTIGRAVITY_CDP_PORT_FILE` | Explicit path to `DevToolsActivePort` (also honors `AGY_BROWSER_ACTIVE_PORT_FILE`) |
| `~/.gemini/config/plugins/agy-powertools/` | Installed plugin files and runtime scripts |
| `~/.gemini/antigravity/plugin_data/agy-powertools/` | Saved settings, account metadata, quota history, and pricing cache |

</details>

---

## Community Extensions

The extensions below are maintained and published independently by community authors and are not bundled with official Powertools releases. They run alongside Powertools using documented boundaries; installation, compatibility, and issue reports belong to each project's repository. Review third-party code before installing.

- **[agy-supplier-models](https://github.com/holoiallo/agy-supplier-models)** (by [`@holoiallo`](https://github.com/holoiallo), [Releases](https://github.com/holoiallo/agy-supplier-models/releases)): Reuses Powertools custom provider settings to expose third-party models inside the native model selector for main-chat use and tool calling.
- **[agy-colab-panel](https://github.com/cyscjl/agy-colab-panel)** (by [`@cyscjl`](https://github.com/cyscjl), [Releases](https://github.com/cyscjl/agy-colab-panel/releases)): Displays Google Colab CU balance and RAM/GPU usage inside Antigravity with keep-alive and auto-queue support.

**Build a companion extension**: See the [Companion Plugin Authoring Guide](docs/COMPANION_PLUGINS.md). New extensions should follow the `agy-powertools-mods-<slug>` directory and ID naming convention, install side by side under `~/.gemini/config/plugins/` without modifying Powertools files, mark injected DOM roots with `data-agy-ext-root`, and read shared theme CSS variables and provider metadata in read-only mode. Open a pull request adding your entry to `plugins/registry.json` to appear in the Settings directory.

---

## Changelog

### v2.20.0-beta.21.3

- **Account-Switch File-Lock & External Conflict Detector (`rt-login v1.3.0`)**: Added a real-time conflict check shield button next to the privacy toggle and automatic on-open diagnostics in both the account switcher popover and the Accounts & Quotas page. Uses Windows Restart Manager (`rstrtmgr.dll`) + non-destructive `FILE_SHARE_DELETE` handle probing (`lsof` fallback on macOS/Linux) to pinpoint locks on `app_storage.json`, `credential-user-scope`, `state.vscdb`, `accounts.json`, and `oauth_creds.json`, detects foreign `language_server` processes spawned by VS Code / Cursor / Windsurf extensions, active `agy` / `gemini` CLI writers, elevated orphan processes, and three-way vault/storage/window drift, and parses `relaunch-ack.json` failure forensics.

### v2.20.0-beta.21.2

- **2.39 Scope Hardening & Companion Upgrades**: Hardened `native-scope` against DevTools breakpoint resume interference and timeout races; strengthened `00`/`21` cross-version retirement guards; upgraded `rt-login v1.2.1` (`[...]` JSON array & batch RT import auto-recognition, privacy-mode badge retention), `custom-ui v1.2.1` (async click interception for independent popover quota filters), and `greeting v1.0.3` (clean greeting text restoration on dispose).

### v2.20.0-beta.21.1

- **Antigravity 2.39.0 Compatibility**: Restored all 36 native bindings and 4 runtime closure hooks on Antigravity `2.39.0` via CDP closure scope bridge (`lib/native-scope.mjs`) and `cloudCodeService` quota fallback.

### v2.20.0-beta.21

**Features**
- **subagents** Built-in zero-polling native reactive wakeup via Antigravity official messaging when background workers finish, with `PreToolUse` authentic owner binding, `external_wait_workers` multi-worker batch aggregation, anti-duplicate and shutdown suppression, and automatic fallback where unsupported (#437)
- **usage** Consolidated external Antigravity ACP sources under one unified toggle that auto-discovers local clients (T3 Code, Orca, Zed, OpenCode, etc., plus running process discovery and collapsible custom directories), supports per-source checkboxes, and reads local login emails offline to attribute usage to each Google account quota and multi-device sync

**Fixes & Polish**
- **ui** Streamlined **Merge extra usage sources** into 3 mutually exclusive switches with automatic migration from legacy T3 Code / Orca settings, and removed the redundant `sessionSearch` full-text search feature now covered natively by Antigravity 2.38.0 SQLite FTS5 search

### v2.20.0-beta.20

**Features**
- **accounts** Added an **Account privacy masking** switch (**Settings -> Accounts & Quotas**) masking emails and names across the sidebar, switcher popover, auto-switch banners/toasts, and overview views, and refined Google AI Ultra 5x / 20x tier detection (PR #433)
- **subagents** Locked configured external subagent models and effort levels by default to prevent main-chat overrides, added an opt-in **Allow main chat to override model & effort** toggle under **Settings -> Advanced -> Subagents**, and streamlined `Codex CLI` / `Claude Code` labels in the model picker (#422)
- **updates** Added a zero-token `releases.atom` fallback when Beta update checks hit GitHub API `403 / 429` rate limits, validating release assets before prompting (#430)

**Fixes & Polish**
- **perf** Slimmed `/state` payloads and lazy-loaded per-turn tool details on demand (PR #425); single-walk capabilities, guarded unchanged active DB cache, and self-healed Boundary crashes (PR #429); skipped portal i18n scans, preserved V8 fast properties in compact decode, and unmounted closed QuickPopovers (PR #423)
- **sidebar** Synced `/btw` side-question sub-rows with **Keep read** retention, single-row dismiss, and **Clear read**, preserving unread and read `/btw` items when opening their parent conversation (#442)
- **explorer** Switched file reveal on Windows, macOS, and Linux to Electron native `revealInFilePicker`, eliminating antivirus false positives from PowerShell P/Invoke (#427)
- **macos** Fixed macOS 15.2 arm64 multi-account switching and relaunch failures using portable BSD `ps -axww` and double-fork relaunching (#432)
- **ui** Fixed React Error #310 from calling `useId` after an early return in `GeminiSparkleIcon` (#436), opted floating banners out of the `/onboarding` drag region (#441), hardened sidebar nav anchor placement for coexistence with third-party extensions such as `antigravity-pulse` (#434), and moved the prompt enhancer button outside the native primary button shell (PR #424)
- **conversations** Fixed positional RPC payload arguments for `updateConversationAnnotations` and conversation deletion (#440), and deferred finalizing provisional summary skips and summary-to-title races to prevent idle re-translation loops (#438 / PR #439)
- **subagents** Fixed external subagent streaming speed measurement by excluding Codex local tool time (PR #428), and preserved CRLF / LF line endings in direct-API `edit_file` on Windows (#435)

### v2.20.0-beta.19

**Features**
- **context** Added an opt-in **Per-session context target** switch (**Settings -> System & Updates -> Context (Experimental)**, off by default) that adds a `Global / 256K / 500K / 1M` selector inside the composer context ring popover, strictly scoped by `cascadeId` so background Swarm workers stay untouched (#417)
- **subagents** Added Companion Subagent Adapter Protocol v1 (`subagent-adapter.json` over NDJSON stdio) so community mods can plug Cursor CLI, Aider, OpenCode, or other local agents into Subagents and official MCP; zero auto-probe/auto-exec until explicitly trusted under **Plugins for Powertools** (see `docs/COMPANION_PLUGINS.md`, #406)
- **usage** Added opt-in read-only Orca ACP usage tracking (**Settings -> Overview & Usage**) with protobuf field-7 workspace decoding and fixed orphaned external archive attribution (PR #413)

**Fixes & Polish**
- **windows** Hardened the Windows in-app updater to detach cleanly so the black `cmd.exe` window closes immediately, survive Antigravity 2.38+ `taskkill /T` via double-fork supervision, guard Node >= 22.13, and fall through failed candidates safely (PR #418)
- **settings** Reserved a fixed slot for section reset buttons so toggling settings never causes layout shift across the Settings page

### v2.20.0-beta.18

**Bug Fixes**
- **overview** Fixed React Hooks order crash (error `#310` blank screen) on cold start in Overview and Project Usage introduced in `v2.20.0-beta.17` (#412, PR #410, PR #419)
- **subagents** Fixed >400-subagent signature cache self-eviction loop and Sidecar cache thrashing in long Swarm conversations (PR #411)
- **accounts** Automatically quarantine chimera credential slots after deferred switches, reject outer-email vs JWT identity conflicts, and clarify the re-apply control as **Use current account** (#405)
- **progress** Cleared stale `running` states after restart and marked completed blocking `notify_user` turns as `complete` on disk (#389)
- **i18n** Allowed `custom-i18n.json` to override built-in Chinese entries and refined Git terminology (`Local Checkout`, `Worktree`, `Diff`) (#409)

**UI & Experience Polish**
- **sidebar** Aligned the sidebar Unread / Running monitor group typography, colors, horizontal padding, right-side chevron, and borderless spacing with the native Antigravity sidebar (#416)
- **progress** Collapsed the recent tool activity trail by default in the task progress card even when no checklist tasks exist, expandable on click (PR #415)
- **composer** Removed fixed truncation caps on the composer Git bar and matched the native `flex-wrap` responsive layout (PR #414)
- **events** Preserved `App`, `CLI`, and `T3 Code` source labels verbatim across Overview and Request Events without accidental localization

### v2.20.0-beta.17

**Features**
- **overview** Expandable routing variant comparison sub-rows in the model statistics table with exact variant drill-down to Request Events (#392, PR #402)
- **composer** Native inline refresh button for composer intent prediction beside Tab when a suggestion is shown, and a subtle corner trigger while empty and idle (PR #404)
- **plugins** Listed Antigravity Windows Tray in the companion extensions directory (PR #400)

**Bug Fixes & Improvements**
- **proxy** Fixed Windows standalone no-TUN proxy failing after upgrading to Antigravity v2.38 (#399)
- **ssh** Fixed sustained high SSH remote traffic during large streaming chats and incomplete remote quota lookback windows (#398, PR #407)
- **dashboard** Reduced usage dashboard transfer size and improved Request Events filtering speed on large histories (#387, PR #401)
- **composer** Redacted credentials before truncating intent prediction context and isolated prediction caches per endpoint and API key (PR #404)

### v2.20.0-beta.16

**Localization & Menu Clarity**
- Localized Antigravity v2.38 native Fork submenu items (`Fork in Current Folder`, `Fork in New Git Worktree`, and tooltips) across all 13 interface languages.
- Labeled Powertools' own fork actions in the sidebar context menu and reply footer as **Fork conversation (Powertools)** and **Branch to new chat (Powertools)** to distinguish them from native Fork items, and updated the Settings description to note subagent-session compatibility and auto-numbered fork titles.

**Docs & In-App Release Notes**
- Added Thai (`docs/README_TH.md`) localized release notes support in **Settings -> About**, refreshed real-client screenshots across all 13 language guides, and added Stable vs Beta guidance along with a Companion Plugin Authoring Guide link.

<details>
<summary>Earlier Beta releases (v2.20.0-beta.1 - v2.20.0-beta.15)</summary>

- **v2.20.0-beta.15**: Switched Windows in-app updates to a static batch launcher with fallback to reduce AV false positives (#382, #396); fixed Windows locked-folder uninstall and Electron **Open with** (#394); cut idle CPU in sidebar title translation (#388), added chunked large-history transfers (#387), restored narrow-layout outline tooltips (#390), and added quick switcher countdowns, Hide Claude / GPT quota (#393), and 13-language routing variant tracking (PR #391).
- **v2.20.0-beta.14**: Turned off stage updates, parallel search guidance, and context target overrides by default for new installs; added local Claude Code CLI subagents (PR #372), composer Git branch bar (PR #380), T3 Code ACP usage tracking (PR #335), offline quota snapshots and burn curves (#375), companion directory, copy file path, and Markdown export; completed Antigravity v2.37/v2.38 13-language coverage and fixed symlink upgrades and large-file paste (#336, PR #343, #367, #373).
- **v2.20.0-beta.13**: Added Phase 1 WebDAV sync for non-secret settings, themes, dictionaries, and account notes (PR #331), unified multi-column model and reasoning picker, optional safety precheck tracking (#332), custom title translation prompts (PR #329), and 13-language home greetings (PR #333); adapted to Antigravity v2.38.0 sidebar layout and added a Sidecar recovery button (#338, #341, #351, #360).
- **v2.20.0-beta.12**: Improved Windows hot-update process isolation with automatic rollback on interruption (#319); moved Windows credential probes off the main thread (#318); reduced idle SSH sync traffic (#324); added optional local Codex quota badges in Overview (#316); updated sidebar monitoring with native sizing, keep-read, and `/btw` sub-rows (#315, #317, #321); added built-in `pixel-mascots` CSS theme preset (#322).
- **v2.20.0-beta.11**: Hardened active-account verification and deferred macOS switching until exit (PR #300); connected the sidebar monitoring group to native context menus (PR #302); added image and ephemeral flags for Codex subagents (#307); improved long-chat prediction (#306) and title translation (#304).
- **v2.20.0-beta.10**: Fixed dark-mode styling mismatches in built-in CSS themes (#298); aligned multi-account views with the live login email and added mismatch warnings (PR #296); added read-only stream-stall detection and 90-second silence notices (#297); fixed Linux X11 frameless popover clipping (PR #236).
- **v2.20.0-beta.9**: Added local 7-day weekly quota pace reference markers (#285); added one-click Markdown session export (#282); added customizable hotkeys for prompt enhancement (#292); added Codex speed tiers (PR #295); preserved the native conversation outline on narrow windows (#280).
- **v2.20.0-beta.8**: Expanded composer context and speed popovers with collapsible subcategories, TTFT percentiles, and retry summaries (#264); added Overview cross-filtering, drill-down links, and side-by-side distribution cards (#275).
- **v2.20.0-beta.7**: Split activity summary translation into its own toggle (#271); hardened translation caching and hover-for-original view (#266 - #270); improved proxy pooling, large clipboard paste handling (1-32 MiB, PR #265), analytics cache writes, and background `/btw` tracking.
- **v2.20.0-beta.6**: Fixed false remote-SSH detection on local windows in Office preview, HTML preview, and prompt enhancement (PR #251); added quota-group targeting for auto-switch (#250); added a full-perimeter track to the composer quota halo (#254).
- **v2.20.0-beta.5**: Improved Office preview performance on large spreadsheets and documents (#245); added incremental log parsing, TTFT percentiles, and an optional shared quota pool toggle for multi-device sync (#234, #237, PR #239).
- **v2.20.0-beta.4**: Upgraded subagent model selection to a 3-column reasoning picker (#228); added built-in browser local HTML preview (#233), cache-hit sparklines (PR #230), separate translation target language (PR #221), and macOS animation FPS caps (PR #226).
- **v2.20.0-beta.3**: Converted pasted local files over 20 MB into native mentions (PR #211); added auto-expand thinking blocks, auto-collapse MCP tool cards (#218), and sidebar creation-date prefixes (PR #216).
- **v2.20.0-beta.2**: Tagged `App` vs `CLI` usage sources (#208); added manual OAuth code fallback for account login (#195); added composer prompt enhancer (PR #196) and offline Office preview (PR #164).
- **v2.20.0-beta.1**: Introduced the multi-theme custom CSS manager with Default, Warm paper, and Morandi mineral presets, per-theme files, and preset reset.

</details>

<details>
<summary>Earlier Stable releases (v2.10.0 - v2.19.5)</summary>

- **v2.19.3 - v2.19.5**: Added Thai as the 13th UI language and expanded live FX display to 16 global currencies (PR #232); tightened background quota polling (#231); fixed PowerShell ConstrainedLanguage installs and Windows update verification (#210, PR #213); improved async subagent launches and unpriced model tracking (#182, #183).
- **v2.19.0 - v2.19.2**: Added Stable/Beta channel switching, custom CSS editor (#184), automatic title translation (PR #175), project usage distribution, Linux SSH multi-account support (#170), sidebar running monitor group, and Windows direct-launch shortcuts (#168).
- **v2.18.0**: Launched external subagents (Powertools) delegating local repository tasks over MCP to local OpenAI Codex or custom providers with a docked pane and full workspace.
- **v2.17.0 - v2.17.3**: Added thinking translation, composer intent prediction, 4-protocol custom providers, multi-device usage sync, local proxy auto-detection, long-paste `.txt` attachment, dual-ring quota indicator, 3D progress orb, and compaction accounting.
- **v2.15.0 - v2.16.14**: Reorganized Settings into searchable tabs; merged `agy` CLI usage; added composer and sidebar border beams, titlebar quick overview, full-text search in native picker, dynamic **Open with >**, and 9 additional UI languages.
- **v2.10.0 - v2.14.3**: Added Antigravity 2.32 - 2.35 compatibility, multi-account switching, no-TUN proxy, SSH remote stats, WSL2 support, verified in-app updates, session branching, and inline message editing.

</details>

---

## License & Links

- **License**: [MIT License](LICENSE)
- **Issues**: [GitHub Issues](https://github.com/csszyft/agy-powertools/issues) (include your OS, Antigravity version, and plugin version)
- **Community**: [LINUX DO](https://linux.do/)

<div align="center">
  <img src="assets/logo.svg" width="72" height="72" alt="Agy Powertools Logo" />
  <h1>Agy Powertools</h1>
  <p><strong>Local enhancement plugin for Antigravity 2.0</strong></p>
  <p>13 UI languages, context and usage stats, multi-account switching, quota estimation, no-TUN proxy, multi-device sync, SSH and WSL2 support, third-party model subagents</p>
  <!-- plugin-badges:start -->
  <p>
    <a href="https://github.com/csszyft/agy-powertools/releases"><img src="https://img.shields.io/github/v/release/csszyft/agy-powertools?include_prereleases&label=Release&color=2563eb" height="20" alt="Release" /></a>
    <a href="https://github.com/csszyft/agy-powertools/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/WhiteBr1ck/agy-powertools/ci.yml?label=CI" height="20" alt="CI" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/github/license/csszyft/agy-powertools?label=License&color=16a34a" height="20" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Antigravity-2.33--2.43%2B-0f172a" height="20" alt="Antigravity 2.33-2.43+" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22.13-339933" height="20" alt="Node.js >= 22.13" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20WSL2-475569" height="20" alt="Platform" />
  </p>
  <!-- plugin-badges:end -->
  <p><a href="README.md">简体中文</a> | <a href="docs/README_ZH_TW.md">繁體中文</a> | <strong>English</strong> | <a href="docs/README_FR.md">Français</a> | <a href="docs/README_JA.md">日本語</a> | <a href="docs/README_KO.md">한국어</a> | <a href="docs/README_DE.md">Deutsch</a> | <a href="docs/README_ES.md">Español</a> | <a href="docs/README_RU.md">Русский</a> | <a href="docs/README_VI.md">Tiếng Việt</a> | <a href="docs/README_PT_BR.md">Português (BR)</a> | <a href="docs/README_TR.md">Türkçe</a> | <a href="docs/README_TH.md">ไทย</a> | <a href="docs/README_AR.md">العربية</a></p>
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
| Version line | `v2.20.x` | `v2.21.0-beta.x` |
| Default channel | Active on fresh install | Opt-in via Settings |
| Release cadence | Steadier, focused on verified fixes and client compatibility | More frequent, introducing new features while they settle |
| Recommended for | Daily work where predictable behavior matters | Testing upcoming features and sharing feedback |

### How to switch channels

1. Open **Powertools -> Settings** and scroll to the **About** section at the bottom of any settings tab (such as **System** or **Accounts & Proxy**).
2. Change **Update channel** to **Beta** or **Stable**, then click **Check for updates** to install.
3. Returning from Beta to Stable **does not force a downgrade**. The plugin stays on your current build until a newer Stable version is published. Switching channels preserves settings, saved accounts, and local usage history.

### New in v2.21 Beta

- **Prompt Library** is on by default. Insert prompts from the composer `+` menu or right-click selected text to save it.
- **Sidebar project sorting and beam preview**: Sort sidebar projects naturally by leading numbers with one-click ascending/descending toggle and auto-filing, plus a live inline preview for the working composer border beam in Settings.
- **External subagent upgrades**: Optional isolated Git worktree mode with diff/merge/cleanup controls, local image attachments and read-only local skill directories for Direct-API workers, and on-demand worker abort.

### Highlights in v2.20.0 Stable

The following features from `v2.20.0-beta.x` are now included in `v2.20.0` Stable (upcoming experimental features will ship first in `v2.21.0-beta.x`):

- **Workspace and offline previews**: Composer Git status and branch switcher bar (open workspace folder, search and switch local branches, inspect worktree checkouts, off by default); offline Office preview for `.xlsx`, `.csv`, `.tsv`, and `.docx` (off by default); local HTML preview in the built-in browser (off by default).
- **AI helpers and external subagents**: Local **Claude Code CLI** backend for external subagents; unified multi-column provider, model, and reasoning-effort picker; composer prompt enhancer (`Alt+Shift+E` by default with custom hotkey recording and one-click restore, off by default); separate translation target language and custom sidebar title translation prompt.
- **Quota planning and extra sources**: Local 7-day weekly quota pace line and daily budget guidance; offline quota snapshots, account notes, and click-to-open burn curves; configurable extra usage sources (toggle `agy` CLI merging, include local T3 Code / Orca Antigravity ACP sessions, and optionally include safety precheck models); actual response model and routing variant observation across stats and request events.
- **Themes, sync, and UI toggles**: Multi-theme custom CSS manager (4 built-in presets including `pixel-mascots`, per-theme `.css` files, and preset reset); WebDAV sync for non-secret settings, CSS themes, custom dictionaries, and account notes; macOS animation frame rate cap (15 to 60 FPS); sidebar creation-date prefixes, auto-expand thinking blocks, auto-collapse MCP tool cards; curated companion extensions directory with local detection.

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

On the first launch after an upgrade, Powertools moves usage caches for enabled sources to `db-events-cache.sqlite` and `usage-history-cache.sqlite`. After each successful migration, it keeps the original JSON file as a `*.json.migrated.bak` backup for systems without SQLite. If migration is interrupted or the folder is read-only, Powertools retries on a later launch or refresh. The original conversation databases stay unchanged.

**If Antigravity cannot get online on the first start and Powertools does not appear** (no TUN or system proxy): Antigravity turns plugins off while it is offline. On Windows, quit Antigravity completely and run this in PowerShell with your own port. Then turn on the built-in proxy in the Powertools account and network settings.

```powershell
$env:HTTP_PROXY = $env:HTTPS_PROXY = 'http://127.0.0.1:7890'
Start-Process "$env:LOCALAPPDATA\Programs\antigravity\Antigravity.exe" -ArgumentList '--proxy-server=http://127.0.0.1:7890'
```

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
| Token unit / Currency | `K/M/B` / `USD` | Estimates use standard public API rates. Choose compact or Chinese units and one of 16 currencies with live exchange rates |
| Prompt Library | On | Choose “Insert Prompt” from the composer `+` menu. Right-click selected text and choose “Save as Prompt” |
| Context ring / Speed & stats | On | Context breakdown and speed dial with semantic, muted, or icon-only styles |
| Composer quota indicator | Off | Displays `Auto`, `5h`, `Weekly`, or concentric `5h + Weekly` quota beside the context ring |
| Task progress / Overview quota | On / Off | 3D orb (individually toggleable), 20-dot progress bar, step list, and account/Codex quotas |
| Subagent stats / Turn duration / Footer | On / On / Off | Per-subagent usage, turn duration headers (click for tools), and reply footer stats |
| Stage updates / Parallel search & read | Off / Off | Brief progress updates folded on completion; optional guidance to batch file reads |
| Auto-expand thinking blocks (Beta) | Off | Keeps thinking blocks expanded in main conversations, subagent panes, and Side Question panes while respecting manual collapse |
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
- **[agy-powertools-mods-windows-tray](https://github.com/Arcueid77/agy-powertools-mods-windows-tray)** (by [`@Arcueid77`](https://github.com/Arcueid77), [Releases](https://github.com/Arcueid77/agy-powertools-mods-windows-tray/releases)): Opt-in Windows x64 tray helper that hides minimized Antigravity windows to the system tray and restores them on demand.
- **[agy-powertools-mods-agent-commander](https://github.com/buguoshixc/agent-commander)** (by [`@buguoshixc`](https://github.com/buguoshixc), [Releases](https://github.com/buguoshixc/agent-commander/releases)): Bridges locally installed ACP/CLI coding agents (DSH, Qoder Desktop/CLI, OpenCode, Gemini CLI) into Powertools Subagents and official MCP.

**Build a companion extension**: See the [Companion Plugin Authoring Guide](docs/COMPANION_PLUGINS.md).

---

## Changelog

### v2.21.0-beta.38

**Bug Fixes**
- **ai** Fix intent prediction and prompt enhancement returning nothing when the AI service only supports streaming, or with some models that think first (#952, PR #953)
- **privacy** Fix cookies and some login tokens in pasted requests not being masked before they are sent to the AI service (#955, PR #956)

### v2.21.0-beta.37

**Features**
- **accounts** Automatic account switching can now switch without waiting for tasks. Off by default. When on, it switches as soon as the quota reaches the limit, and running conversations and subagents are stopped (#951)

**Bug Fixes**
- **quota** Fix the estimated 100% quota staying at - after heavy use right at the start of a new cycle (PR #942)
- **subagents** Fix the sidebar showing too few subtasks while Swarm workers wait for background jobs (PR #948)
- **subagents** Fix the Codex subagent panel showing the same text twice after a tool call (#945, PR #946)
- **sidebar** Fix conversations viewed through Remote Control on the web disappearing from the sidebar group or staying unread (PR #949)
- **requests** Fix the Requests table needing sideways scrolling in narrow windows (#950)
- **files** Fix CSV previews putting the rest of the file into one cell when a cell contains a quotation mark (PR #944)

### v2.21.0-beta.36

**Features**
- **accounts** Automatic account switching has a new threshold, so it can switch early with 2% to 20% left. By default it still waits until the quota runs out. With a threshold set, the live quota is checked when a conversation finishes
- **plugins** Add Mobile Web (use Antigravity on your computer from a phone browser) and ZMemory (project memory in Markdown files) to the companion plugin directory (PR #863, PR #931)

**Bug Fixes**
- **ssh** Fix Overview and Requests loading forever or timing out over a slow SSH connection with a long request history (PR #941)
- **context** Fix missing context categories, and a speed reading that could stay on an old request, when viewing a conversation on another computer (#936)
- **sidebar** Fix Antigravity’s own card briefly showing behind the hover card in the sidebar (#938)
- **requests** Fix overlapping text in the Requests table in some languages (#939, PR #940)
- **files** Fix CSV previews splitting columns incorrectly when a cell contains line breaks (PR #935)

<details>
<summary>v2.21.0-beta.35 / v2.20.0</summary>

### v2.21.0-beta.35

**Features**
- **ai** Prompt enhancement also works while editing a sent message or while a conversation is running. If you switch conversations during a rewrite, the result is filled in when you return
- **subagents** You can send guidance to a Codex subagent while it is running, without waiting for it to finish (PR #916)
- **conversation** Expanding thinking blocks and collapsing MCP tool cards automatically now also apply to subagent and side question panes (PR #917)
- **quota** Quota reset times show both a countdown and the exact time (PR #920)
- **sidebar** In the sidebar group of running conversations, read conversations are placed below running ones (#933)
- **plugins** Add Family Usage to the companion plugin directory. It combines usage from the devices in a family group (PR #925)

**Bug Fixes**
- **accounts** Fix automatic account switching doing nothing after its countdown, without explanation, when other conversations were still running. It now says that it is waiting and switches after they finish
- **accounts** Automatic switching weighs the 5-hour quota, the weekly quota and the plan, instead of choosing an account with little weekly quota because its 5-hour quota is slightly higher
- **pricing** Costs in conversations and Overview use the prices set on the Pricing page. Carbon is counted at 3x the official API price by default, which you can change
- **subagents** Fix the subagent panel docked on the right disappearing after switching conversations (#919, PR #926)
- **overview** Fix the task progress and quota cards sometimes appearing above Antigravity’s own sections (PR #921)
- **quota** Fix the reset time being hidden when a quota returns to 100% in the middle of a cycle (PR #920)
- **composer** Fix long subagent names next to the input box being cut off without an ellipsis (PR #913)
- **files** Fix the editor window sometimes staying hidden when opening a file in VS Code or another editor on Windows (#927, PR #932)
- **wsl** Fix the option to open a file’s folder always opening Documents in WSL (#929)
- **macos** Fix automatic restarts on macOS and Linux sometimes closing a window that was just opened (#934)

### v2.21.0-beta.34

**Features**
- **ai** Prompt enhancement can adjust the order and wording to suit the selected model. Off by default (PR #904)
- **ai** Hide more kinds of secret keys in content sent to AI services (PR #905)

**Bug Fixes**
- **update** Fix in-app updates on Windows failing and returning to the old version when another program is using the plugin folder. If updating to this version still fails, install it manually once (#910)
- **accounts** Fix accounts sometimes not switching automatically when the message about used up quota is not in English
- **subagents** Fix the context length of Kimi K3, GLM-5.4, MiniMax M4 and Qwen4 shown too small, which could also compact the conversation too early (#912)
- **subagents** Fix subagent models from a companion plugin not loading when the plugin starts slowly (#909)

### v2.21.0-beta.33

**Features**
- **composer** Pasting several files at once attaches all of them instead of only the first. Past 5 attachments, the other local files are inserted as references (PR #899)
- **composer** Folders can be pasted into the input box and are inserted as folder references (PR #899)

**Bug Fixes**
- **quota** Fix the wrong date and order of the previous cycle in the "Plan quota history" chart after an early quota reset

### v2.21.0-beta.32

**Features**
- **plugins** Add Token Stats, which shows a breakdown of token usage, to the companion plugin list (PR #895)
- **pricing** Very small costs are shown as `< $0.0001` instead of zero (PR #893)

**Bug Fixes**
- **overview** Fix an invisible but clickable area left on the right after collapsing a pinned Overview panel with the shortcut or button (PR #889)
- **overview** Fix cards repeatedly changing position when used with a companion plugin that also adds cards to Overview (PR #887)
- **quota** Fix usage from before a quota reset still being counted in the current week in some cases (PR #898)
- **quota** Fix the weekly quota estimate staying at `-` in some cases after quota was used on another device (#896)
- **wsl** Fix context and speed repeatedly disappearing in the Windows window when another computer connects to WSL over SSH, or when the Linux version of Antigravity runs in WSL (#897)
- **files** Explain why an Office file outside the current project folder cannot be previewed (#829)
- **perf** Stop refreshing the title bar quick overview while the window is hidden (PR #892)

### v2.21.0-beta.31

**Features**
- **subagents** The subagent panel shows the thinking, replies and running actions of Claude Code and Codex as they happen (PR #875)
- **subagents** Send guidance to a Claude Code subagent while it runs. For subagents that cannot take guidance, such as Codex, use "Queue" to send the message when the current task completes (PR #877)
- **providers** Magpie providers added with one-click import keep their model list in sync, and configured local providers can be updated in one click. Providers with hand-picked models are not changed automatically (#867, PR #868)

**Bug Fixes**
- **subagents** Fix finished subagents still waiting, or timing out and losing the result, because a program they started was still running
- **sidebar** Fix changes to the number of conversations shown per project in the sidebar having no effect on Antigravity 2.43 and later (PR #880)
- **subagents** Fix unsent text appearing in another session after switching between subagent sessions (PR #875)

### v2.21.0-beta.30

**Features**
- **subagents** Context details now mark where auto-compact starts and show how many times the context was compacted (PR #873)
- **subagents** Custom provider subagents that repeat the same action with unchanged results get a reminder first, then stop if nothing changes
- **subagents** Add a "Time limit per step" setting that stops a custom provider subagent when one step takes too long; no limit by default

**Bug Fixes**
- **startup** Shorten plugin startup and reduce cases where some features did not load on slower computers (#858, PR #883)
- **sidebar** Fix the whole interface failing with an error when used with a companion plugin that also changes the sidebar (#872, PR #878)
- **subagents** Fix Claude Code models with a 1M context being shown as 200k (PR #873)
- **subagents** Fix companion plugin subagents not showing a question waiting for an answer, and using the wrong waiting time (PR #873)
- **quota** Fix quota estimates that could still be far too high after a new cycle starts or quota is restored mid-cycle (#885)
- **updates** Fix updates failing to download through a proxy on some Node.js versions. If updating to this version still fails, turn the proxy off and try again, or install manually (#886)
- **proxy** Fix HTTPS endpoints entered as an IP address failing to connect through a proxy (#874, PR #876)
- **subagents** Fix Codex subagents showing the total usage of a run as context usage, which could read 100% (#871)

### v2.21.0-beta.29

**Features**
- **language** When Antigravity already uses the same language, its own translation is kept and the plugin only fills in missing text (#859)
- **subagents** Set the context length of each custom provider model used by external subagents
- **files** Hold Option / Alt and click a file to open it with the default app (PR #869)
- **mods** Check installed curated plugins for updates on the "Plugins for Powertools" page. New versions are only shown, never installed automatically (#856, PR #866)
- **remote-control** Add a "Usage for conversations on other devices" switch that can be turned off when those conversations load slowly; on by default (#845)

**Bug Fixes**
- **quota** Fix quota estimates becoming far too high or showing `-` after quota is restored mid-cycle, such as the Christmas reset (#862, #865)
- **quota** Fix estimates that were too high when quota is charged a few minutes late, which was mistaken for usage on another device (#857)
- **compatibility** Fix the plugin not appearing and reporting a false incompatibility after startup on slower computers (#858)
- **fonts** Fix a possible freeze when dragging the scrollbar of the font list (#838)
- **remote-control** Reduce loading stalls when reading older messages in conversations on other devices (#845)
- **progress** Fix an old unfinished task list staying in Task Progress after later turns have ended (#864)
- **sync** Reduce traffic to the sync folder; large histories now sync less often (#850)

### v2.21.0-beta.28

**Features**
- **quota** The weekly quota burn curve now keeps the whole week, shows scale and date labels, and displays the remaining quota at each point on hover (#854, PR #855)

**Bug Fixes**
- **fonts** Fix the app freezing when the font list opens on computers with many installed fonts (#838, PR #848)
- **remote-control** Fix conversations on other devices staying on the loading screen and older messages often failing to load (#845, PR #849)

### v2.21.0-beta.27

**Features**
- **sidebar** Add a sidebar device switcher that filters projects, conversations, pinned and running chats by device; off by default (#805, PR #846)
- **quota** Local offline quota snapshots can now be removed one by one. Only the local record is deleted, and it returns after you sign in to that account again (#842)
- **subagents** Add an "Always use the permission above" switch that keeps subagents on the permission chosen in Settings, so the main chat cannot lower it; off by default (#836)

### v2.21.0-beta.26

**Bug Fixes**
- **accounts** Fix auto-switch not triggering when the quota is used up but a small remainder is still shown. Candidate accounts are now found for Orchestrator (Neon / Carbon) and custom provider models, and accounts without the current model are skipped (#833)
- **auto-allow** Fix auto-allow for permission prompts not working when Antigravity uses its own non-English interface (#840)
- **providers** Fix CommandCode requests being rejected because the session ID was missing (#839)
- **updates** Postpone automatic updates while external subagents are running, so their work is no longer interrupted (PR #844)
- **install** Fix installs and updates failing when `.gemini` is on an exFAT drive (#843)
- **git** Fix branches that share a name with a tag being listed incorrectly in the composer and failing to switch (PR #834)

### v2.21.0-beta.25

**Bug Fixes**
- **prompt-enhance** Fix prompt enhancement dropping `@file` references and slash commands. Questions now stay questions instead of turning into requests to change code
- **overview** Fix the Overview panel disappearing after the window moves between displays with different scaling (PR #832)
- **proxy** Fix password-only proxies losing their password and failing to connect after an in-app restart (PR #827)
- **subagents** Fix the original conversation being woken when another conversation had taken over waiting on an external subagent (#828)
- **drafts** Fix a false "could not confirm it was sent" warning after sending messages with lists, headings, or quotes (PR #831)

### v2.21.0-beta.24

**Features**
- **intent** Support intent prediction in the Side Question (`/btw`) input. It follows the Composer Intent Prediction switch, and `Tab` accepts a suggestion (#793, PR #811)
- **docs** Add an Arabic guide (#566, PR #809)

**Bug Fixes**
- **translate** Fix whole thinking blocks being translated again after thinking ends. Finished paragraphs are kept and only missing ones are translated (#822)
- **remote-control** Fix long Remote Control conversations not showing context, speed, and usage. Extremely long conversations may still not show them (PR #810)
- **quota** Fix weekly quota records of different accounts affecting each other when multi-account is off and the account email is unavailable (#814)

### v2.21.0-beta.23

**Bug Fixes**
- **compat** Support the updated Antigravity 2.43.0 settings row structure, fixing the compatibility guard error that blocked plugin startup after updating (#817, #819, PR #812)
- **i18n** Support Antigravity 2.42+ / 2.43.0 official localized UI for sidebar group styling, conversation right-click menus, Copy final answer only, live session state detection, and Turkish duration labels (PR #821)
- **subagents** Fix relative image attachment path validation on macOS when the workspace sits inside a symlinked directory

### v2.21.0-beta.22

**Features**
- **subagents** Support image attachments across external subagent backends (Native Codex, Claude Code, vision-capable custom AI providers, and image-capable companion adapters) with automatic vision capability detection and clear fallback messages
- **subagents** Add image picking, screenshot paste, and drag-and-drop uploads to the subagent drawer and full-screen composer (up to 4 images, 5 MB each) with sent-message thumbnails and click-to-zoom preview

### v2.21.0-beta.21

**Bug Fixes**
- **overview** Keep the active weekly cycle window steady during quota refreshes so the Overview page no longer flickers between today's usage and the full weekly range
- **quota** Automatically repair weekly quota records previously pinned mid-cycle by transient 100% blips so full-week totals recover without losing burn history

### v2.21.0-beta.20

**Features**
- **cloud-sync** Add an S3-compatible object storage backend for Cloud Sync (Cloudflare R2, AWS S3, MinIO, Backblaze B2) with a backend switcher in Settings and system-keyring credential storage (#383, PR #787, PR #788)
- **providers** Support custom HTTP request headers per custom AI provider (`Name: value` per line or JSON object) across model discovery, connection tests, translation, intent prediction, prompt enhancement, and external subagents, with cross-origin stripping and error redaction (PR #798)
- **plugins** Add Project Style (per-project gradients, icons, and unread badges, PR #791) and Command Hang Guard (bounds background command notification timeouts to prevent silent stalls, PR #808) to the community companion extension directory

**Bug Fixes**
- **settings** Hoist the shared Target Language control to the top of the Translation group alongside Translation Engine, removing duplicate dropdowns and hiding the empty title drawer under non-AI engines (#807)
- **quota** Fix weekly quota cycle start miscalculation caused by slight upstream reset-time drift, transient 100% blips, or idle gaps after a reset
- **sidebar** Suppress stale running states from finished conversations and leftover subagents so sidebar running beams and badges do not stay stuck (PR #792)
- **sidebar** Retry applying the per-project visible conversation limit when the sidebar mounts late after startup (#800, PR #804)
- **drafts** Skip temporary send tracking for slash-command completion menus and bare slash commands so they no longer trigger false unsent warnings (#797, PR #803)
- **providers** Raise the custom provider API key limit from 512 to 8192 characters and log a warning when skipping invalid stored entries (#801, PR #802)
- **intent** Increase the output token budget for Gemini reasoning models in composer intent prediction so internal thinking does not leave empty suggestions (#795, PR #796)
- **companion** Automatically refresh companion adapter quotas when settings change, when the window regains focus, or after a worker finishes (PR #790)
- **macos** Detect renamed or repackaged Antigravity app bundles by app identifier rather than filename alone (PR #786)

### v2.21.0-beta.19

**Bug Fixes**
- **codex** Fix Codex external subagent file edits showing `(+0 -0)` by recovering actual added/removed line counts and diffs from local session logs, and show the change kind instead of fabricating `(+0 -0)` when counts are unavailable

### v2.21.0-beta.18

**Features**
- **remote-control** Add live context ring, generation speed, TTFT, Overview turn details, task progress, and subagent stats for single-window Remote Control (`rc~`) conversations without SSH setup (#777)
- **subagents** Show active and waiting external subagents inline in the single-row composer header with one-click jump to live output, and keep the composer working beam active (amber while waiting) (#772, #778)
- **context** Add a 400K preset to the default Context Target setting and per-conversation switcher (#780)

**Bug Fixes**
- **remote-control** Fix sidebar beam, composer beam, hover preview, prefetch, branching, and draft scoping breaking on tilde-delimited Remote Control (`rc~`) conversation IDs (PR #776)
- **sidebar** Reduce rendering work and cache sidebar monitor state to cut idle CPU and GPU usage when running beams and the monitor group are enabled (#785)
- **install** Allow installing and updating on Windows when the user profile path is a directory junction or symlink pointing to a real non-ASCII home folder (#779)
- **wsl** Fix WSL2 debug port discovery failing when the Windows username contains non-ASCII characters (PR #781)
- **i18n** Add accurate static translations for "Message from parent agent" across all 13 languages (#784)

### v2.21.0-beta.17

**Features**
- **subagents** Add opt-in settings (off by default) to expose all enabled account dropdown models to native subagents and workflows and customize `flash_lite`, `flash`, and `pro` tier mappings using built-in Antigravity quota

**Bug Fixes**
- **models** Merge legacy "Gemini 4 X" and current "Gemini X" model names into one canonical entry across Overview, Requests, Pricing, and filters (#771, PR #775)

### v2.21.0-beta.16

**Features**
- **layout** Center the conversation and composer within the remaining width whenever the right Overview panel opens in wide windows (on by default, toggleable in Settings) (PR #760)
- **sidebar** Add an opt-in confirmation dialog before archiving conversations or projects (off by default, focusing Cancel by default to prevent accidental archiving) (PR #768)
- **motion** Enable the animation frame rate limit setting on Windows and Linux (default 0 follows display refresh rate) (PR #766)
- **plugins** Add Delete Guard (two-layer delete guard for Turbo mode, currently Windows x64) to the community companion extension directory (PR #773)

**Bug Fixes**
- **pricing** Harden Google AI Studio pricing page parsing by filtering non-chat models and stripping inline storage prices (PR #765)
- **webdav** Fix saving WebDAV passwords under WSL so it uses Windows Credential Manager instead of failing (#767, PR #769)

### v2.21.0-beta.15

**Bug Fixes**
- **pricing** Support Antigravity 2.42.0 Gemini element display names without "4" and include built-in Gemini Helium official baseline pricing plus the 3x Carbon subscription quota multiplier for non-4 names, fixing blank costs and stalled quota budget estimates (#763, PR #762)
- **routing** Recognize non-4 Gemini element display names alongside their matching backend response models so requests and turn summaries are no longer flagged as cross-family mismatches (#761, PR #762)
- **accounts** Apply the same non-4 Gemini element model matching to free-tier guards and account model capability checks (PR #762)
- **hooks** Disable the external wakeup hook whenever External Subagents is turned off so ordinary MCP tool calls avoid spawning an extra Node process (#757)
- **i18n** Support Antigravity 2.42.0 official localized "Worked for" duration labels and local machine sidebar subtitles across languages

### v2.21.0-beta.14

**Features**
- **sidebar** Show background external subagent status badges on sidebar chat rows, in the Running group, and on hover preview cards while workers are running or waiting for a reply (#627, PR #746)
- **sidebar** Add an opt-in setting (off by default) to hide the "This computer" label suffix on local projects and chats in the left sidebar to reclaim title width (PR #755)
- **quota** Add a standalone read-only sidebar quota panel (no multi-account switching required), unlock empty custom model pickers, and add one-click local AI provider detection (PR #738)
- **webdav** Add cross-device usage archive and quota cycle sync over WebDAV, scheduled startup or daily auto-sync, snapshot retention limits, and inline two-step delete confirmation (PR #719)
- **subagents** Extend companion subagent adapters with opt-in live steering, two-way questions, external session cleanup, and Overview quota pills; coalesce streamed thinking chunks and group consecutive thinking and tool calls into collapsible workgroups in the drawer (PR #718, PR #742, PR #749)
- **ai** Improve intent prediction with multi-candidate quality filtering and refresh deduplication to reduce redundant requests (PR #745)
- **i18n** Localize new Antigravity 2.42.0 native UI strings and command review prompt controls across all 13 languages (#739, #748, PR #750)
- **plugins** Add Auto Skill (pitfall capture and progressive Skill management) to the community companion extension directory and replace retired Pi with Agent Direct (PR #727, PR #744)

**Bug Fixes**
- **linux** Support Antigravity 2.42.0 renaming the Linux binary and desktop entry to `antigravity-app` so launcher detection and recovery keep working (#747, PR #754)
- **pricing** Support the updated Google AI Studio official pricing table layout so price refresh works again (#715, PR #717)
- **ssh** Avoid attaching desktop UI debugging in SSH remote mode and prevent install-lock contention from falsely reporting an update in progress when saving settings (PR #753)
- **subagents** Fix external subagent hangs and stale results across spawn errors, batch wakeup races, superseded cached runs, oversized output lines, and stale worktree locks (#721, #722, #723, #726, PR #729, PR #731, PR #732, PR #733, PR #756)
- **ai** Raise the prompt enhancer output token limit and reject truncated streaming replies so incomplete text never pollutes the translation cache (#725, PR #720, PR #735)
- **proxy** Keep proxy error handling active after secure handshakes, recheck cancellation, and validate SOCKS5 auth lengths to prevent crashes on abrupt disconnects (#724, PR #734)
- **preview** Fix Office document preview failing when quoted document attributes contain unescaped `>` characters (PR #730)
- **wsl** Fix WSL drive mount parsing misreading drive roots when no option delimiter follows (PR #737)
- **update** Fix version comparisons treating invalid version strings as valid ordering matches (PR #736)

### v2.21.0-beta.13

**Features**
- **ai** Expand conversation context extraction for intent prediction and prompt enhancement with configurable turn count, character budget and tool activity options (PR #714)
- **sidebar** Add an opt-in setting (off by default) to display the project name in pinned conversation subtitles (PR #712)
- **i18n** Raise the custom translation dictionary limit to 5000 entries and log a truncation warning when exceeded (#708, PR #711)
- **plugins** Add Chat Images (conversation media and file wall preview with message jump) to the community companion extension directory (PR #703)

**Bug Fixes**
- **compat** Show a floating fallback notice card in the bottom-right corner of the main window when a client upgrade breaks compatibility, with update checks, one-click install and collapsible diagnostic details (#704, PR #710)
- **update** Defer failed host-managed background service recovery to a detached worker with retry backoff and limits, avoiding repeated relaunches or stale rollback confusion (#693, PR #695)
- **windows** Support on-demand administrator elevation handoff when relaunching an elevated Antigravity client (#706, PR #707)
- **native** Always use chunked fallback when reading local frontend resources fails, expose debug port reachability in health diagnostics and bypass leaked environment proxies on loopback requests (#649)
- **accounts** Fall back to raw secret bytes on Linux keyrings when UTF-8 decoding fails during credential lookup (#701, PR #705)
- **accounts** Pass account quota groups when checking model availability so cross-group model eligibility is evaluated accurately (PR #700)
- **ui** Detect companion plugin panels in the right auxiliary pane and exclude them from sibling tab switching to avoid unintended occlusion (#691, PR #696)
- **composer** Allow auto-attaching pasted text up to 1 MB as a `.txt` attachment in SSH remote windows (#713, PR #716)
- **proxy** Support multi-wildcard `*.` and leading-dot domain patterns in proxy bypass rules (PR #699)
- **plugins** Separate single-turn latest context usage from cumulative session totals for companion extensions (#697, PR #698)

### v2.21.0-beta.12

**Features**
- **ssh** Support deploying and running external subagents end-to-end on remote SSH hosts with explicit deployment confirmation, read-only default permissions, sync updates and one-click removal (PR #644)
- **ssh** Add a machine-local SSH client binary path setting shown only in SSH and WSL contexts, defaulting to automatic discovery and excluded from cross-device sync (#672, PR #688)
- **plugins** Add Overview Memo (local memo widget for the right Overview panel) to the community companion extension directory (PR #643)

**Bug Fixes**
- **update** Allow the background sidecar to check and install same-major compatible updates when a client upgrade breaks UI injection, with rate-limit backoff and persistent rollback protection (PR #667)
- **accounts** Support Antigravity 2.40+ unified credential import and export, and allow explicitly adopting the active system account after an external tool switches credentials (#668, PR #669)
- **accounts** Sync Orca's selected Antigravity account after switching so Orca launch recovery does not revert shared OS credentials (#675, PR #676)
- **ssh** Fetch frontend bundle resources in chunks over SSH and WSL2 connections while preserving initial errors so oversized scripts no longer block SSH window mounting (#672, PR #686)
- **sidebar** Fix project conversation display limit changes not taking effect and localized sidebar lookup failures, resetting expanded project groups when the limit changes (#671, PR #674)
- **composer** Retry delayed transcripts after a turn completes so intent prediction triggers reliably without blocking focus fallback or predicting from stale turns (#677, PR #687)
- **subagents** Restore OpenAI output token field fallback retry, preserve rate-limit and auth errors on image requests, and fix Claude subagent proxy resolution (#680, PR #683)
- **translation** Abort sibling requests immediately when an AI batch summary translation worker fails, and count all Unicode letters for Thai, Arabic and Greek titles (#681, PR #684)
- **sync** Fix multi-device sync extra directory filtering, peer refresh cooldown resets, shutdown/attach races and Windows non-empty directory cleanup during updates (#682, PR #685)
- **windows** Scan redirected Desktop, Public and Startup folders for Windows shortcuts, and restore only launch flags originally added by Powertools (#547, PR #690)
- **perf** Reuse unchanged usage dashboard results across cache expiry instead of rebuilding downstream panel and sync caches (#679)
- **perf** Release detached timing labels, narrow prompt menu and auto-collapse scans, and extract recent turns in reverse for intent prediction (#678)

### v2.21.0-beta.11

**Features**
- **ui** Display per-turn footer statistics (model, tokens, cache ratio and estimated cost) inside side conversations (#657, PR #628)

**Bug Fixes**
- **perf** Store usage and event caches incrementally in a local database instead of rewriting full cache files on every new request, with automatic migration and backup of legacy files (#658, PR #659)
- **accounts** Support the unified sign-in credential format introduced in Antigravity 2.40+ across local, SSH and WSL2 environments (PR #655)
- **accounts** Track local account switches without relying on quota refresh requests, preventing usage from being attributed to the wrong account (#632, PR #633)
- **ui** Stop automatically opening the Overview overlay over chat content when switching conversations in narrow or split windows (#654, PR #664)
- **ui** Keep row heights and styling steady for the sidebar running and unread monitor group while scrolling long conversation lists (PR #630)
- **composer** Reuse an already ready intent prediction when clicking back into the composer instead of recomputing and replacing it (#652)
- **subagents** Preserve the measured context size when resuming long external subagent sessions to avoid unnecessary compaction, and speed up large compactions with bounded parallel summarization (#634)
- **subagents** Preserve the step-limit notice when an external subagent hits its step cap and report the current run duration instead of cumulative session time when resuming (#635, PR #639)
- **update** Improve Windows in-app update reliability by preserving runtime fallback, honoring environment proxy settings and extending slow-network download timeouts (#626, PR #631)
- **windows** Fix Windows background wakeup hook failures and automatically repair older wakeup hooks on startup (PR #629)
- **wsl** Open the corresponding Windows directory in File Explorer when revealing files from a WSL environment (#650)
- **ssh** Extend the timeout for SSH remote statistics refreshes and merge duplicate concurrent requests to reduce false remote errors (#636)
- **macos** Stop treating local macOS desktop windows as SSH remote sessions when terminal SSH environment variables are inherited (PR #663)
- **i18n** Refine Chinese and English interface labels to clarify worktree and conversation actions, and fix missing translation fallbacks and plural forms (PR #641, PR #642)

### v2.21.0-beta.10

**Bug Fixes**
- **native** Support Antigravity 2.41.0 and 2.41.1, fixing broken tooltip and sidebar conversation list integration that prevented the plugin UI from loading after upgrading (#648, #660, PR #651, PR #653)
- **stability** Stop repeatedly reinjecting the UI script after a compatibility failure, preventing client memory from growing or crashing when the plugin cannot load (#661, PR #662)

### v2.21.0-beta.9

**Features**
- **quota** Add a collapsible plan quota history bar chart to the Accounts & Quota page, showing the last cycle estimate when collapsed and weekly or 5-hour cost and token estimates when expanded (#620)

**Bug Fixes**
- **macos** Keep remote debugging and proxy launch arguments intact when automatically relaunching or switching accounts on macOS to prevent repeated restarts (#623)
- **perf** Pause the composer working beam animation when the tab is hidden, scrolled out of view, or unfocused, and respect the configured frame rate limit to lower GPU usage (#625)

### v2.21.0-beta.8

**Features**
- **usage** Automatically discover Kettu-hosted Antigravity sessions and attribute usage per account (#612)
- **update** Allow plugin updates when `~/.gemini` is a Git dotfiles repository via an environment variable (#607, #616)

**Bug Fixes**
- **ui** Prevent single tildes in responses (such as numeric ranges) from rendering as strikethrough while keeping standard double-tilde strikethrough (#618)
- **perf** Avoid repeated full-file rewrites of usage cache and quota sample files while idle (#617)
- **usage** Merge multiple newer Orca session directories into a single source and attribute historical sessions to their accounts (#608, #609)
- **composer** Convert locally pasted text, code and log files into path mentions to match native drag-and-drop (#597)
- **drafts** Relax send-receipt matching and stop silently refilling sent messages to reduce false unconfirmed notices and duplicate drafts (#606)
- **translation** Isolate thinking-translation source text and drop hijacked outputs so the model does not execute content as instructions or pollute the cache (#604, #610)
- **subagents** Allow selecting the persistent reasoning effort for GPT-6.3 Astra and recognize it in lightweight reasoning auto-detection (#605, #613)
- **i18n** Apply custom dictionary overrides (`custom-i18n.json`) to home screen greetings and prompt suggestions (#614)
- **windows** Fix process detection when the Windows username contains non-ASCII characters or parentheses (#606, #615)
- **privacy** Redact Basic authentication headers and secret access keys in logs and transcripts (#570, #571)

### v2.21.0-beta.7

**Features**
- **translation** Choose Google, Microsoft or a custom AI model. Only automatic free translation switches between Google and Microsoft (#444)
- **subagents** Turn off built-in web search separately for each custom provider (#595)
- **plugins** Add the Pi CLI companion to the community plugin list (#493)

**Bug Fixes**
- **accounts** Protect saved accounts and notes when the account list cannot be read (#581, #600)
- **native** Fix repeated disconnects and reconnects in long-running windows (#572)
- **macOS / Linux** Fix failed background wakeups and unexpected windows after upgrades from older versions on macOS and Linux (#584)
- **update** Cancel queued automatic installs when update checks are off, sync preferences across windows and avoid false failure notices (#582)
- **composer** Keep edited file references and line breaks in earlier messages without overwriting drafts if resending fails (#579)
- **progress** Keep running parallel tools visible and clear the previous turn’s errors and tasks (#576)
- **usage** Include sessions from newer Orca versions and correct historical model names and usage details (#583, #598, #599)
- **translation** Prevent pending translations from refilling a cleared cache (#578)
- **ui** Keep footer numbers steady, follow the sidebar accent color and match statistics text to native menus (#569, #596, #601)
- **drafts** Prevent stale drafts from replacing newer or deleted drafts, keep the last save for long inputs and allow manual recovery when delivery is uncertain (#580)
- **prompts** Protect unreadable prompt libraries, avoid accidental actions during text composition and show the actual import count (#577)

### v2.21.0-beta.6

**Bug Fixes**
- **native** Support Antigravity 2.40.0. Fix the plugin UI not appearing and getting stuck waiting for the Antigravity window after the upgrade (#573, PR #591)

### v2.21.0-beta.5

**Features**
- **accounts** When adding an account, if the browser cannot finish sign-in on its own, paste the localhost callback link from the address bar to continue
- **accounts** Export this computer's accounts to a file and import them on another computer, choosing which accounts to include each way. Imported accounts are checked on the first switch and fall back to the previous account if invalid (Windows)
- **accounts** Redesign the add-account dialog, which now lists the accounts found in a chosen file
- **subagents** Send extra instructions to a running external subagent without stopping it, and let subagents ask the parent chat when they need a decision (PR #555)
- **ui** Add a Restart Antigravity button to the quick panel and the full page (PR #558)
- **plugins** Add Agent Team and Follow-up Suggestion Cards to the community plugin list (PR #557, PR #563)

**Bug Fixes**
- **composer** Fix sent messages coming back into the composer when you return to a chat (#516, #564, #565, PR #550)
- **codex** Fix Microsoft Store Codex being reported as not installed when its detection timed out (#568)
- **update** Fix in-app updates failing every time with "update in progress" (#475)
- **accounts** The confirmation for turning on multi-account switching now says that rotating accounts to get around usage limits may violate Google Terms of Service (#567)
- **macos** Fix every MCP tool call being blocked after installing on macOS (#554, PR #562)
- **ui** Fix the voice mode button still showing when "Hide composer voice mode button" is on (#559, PR #560)
- **subagents** Remove the square blue focus box in the subagent sidebar composer (#553)
- **launcher** The startup prompt now gives the real reason, that Powertools did not load with Antigravity this time, instead of claiming an update (#547)
- **ssh** Prefer a remote Node that supports statistics, and ask for Node.js 22.13 or later in session stats when it is too old (#539)
- **outline** Fix misplaced navigation dots in Overview and the sidebar for chats with inline edits or rollbacks (#561)
- **quota** Fix the weekly 100% quota estimate coming out far too low after many samples (#548)
- **subagents** Cap retries when external subagents hit context compaction or malformed tool calls, and keep waking the parent chat after the MCP host exits unexpectedly (PR #543, PR #556)

### v2.21.0-beta.4

**Features**
- **composer** With composer intent prediction on, predict and cache a suggestion when any foreground or background conversation finishes a reply, and show it as soon as you return, with no extra click (#536)

**Bug Fixes**
- **subagents** Fix missing parent wake-ups after external subagents finish when the first wake attempt fails, and keep the real error instead of a later conflict (#540)
- **sidebar** Stop repeating the project name in sidebar titles with creation dates when Antigravity 2.39 groups conversations by project (#537)
- **edit** Fix Enter and Esc occasionally not working during inline message editing, which could leave the composer inside an old message (PR #538)

### v2.21.0-beta.3

**Features**
- **usage** Count requests from Antigravity Cloud sessions you open, shown under a Cloud source that can be filtered and counted toward the current account quota estimate (#517)
- **pricing** Edit per-model prices or multipliers on the Pricing page; edits survive price refreshes and restarts and can be reset per row. Carbon defaults to 3x the official API price for quota estimates (#520, PR #529)
- **ui** Add a separate code font setting that follows the UI font when left empty (PR #519)
- **files** Add an optional modifier-click shortcut to reveal files in their folder from chat file links and the file tree, off by default (PR #526)
- **composer** Click the `[Tab]` hint on composer predictions to insert the suggestion (PR #535)
- **composer** Save composer drafts continuously so unsent text survives restarts, updates, and crashes (#516)
- **providers** Keep OpenCode Go custom provider requests in the same session automatically, with no extra setup (#527)
- **plugins** Add the NOOA Context companion plugin to the curated directory (PR #532)

**Bug Fixes**
- **settings** Stop saved settings from being reset to defaults after the settings file could not be read at startup (#534)
- **stats** Fix average speed sometimes showing higher than peak speed (#534)
- **translate** Stop custom AI translation from answering step and command summaries as instructions, stop recording empty thinking translations as successful, and translate thinking blocks that load late (#523, #524, #525)
- **ui** Fix misaligned outline dot tooltips when the conversation outline is always shown (#530, PR #533)
- **wsl** Fix the repeated restart prompt under WSL2 when appendWindowsPath is set to false (#518)

### v2.21.0-beta.2

**Features**
- **sidebar** Sort sidebar projects naturally by name (numbered prefixes in numeric order, plugin projects always last) with one-click ascending/descending toggle in Customize Sidebar and Settings plus auto-filing for new or renamed projects (#490)
- **subagents** Add opt-in isolated Git worktrees with diff, merge, and cleanup tools so external subagents can edit code in parallel without clobbering the main checkout (#465, PR #498)
- **subagents** Support local image attachments and read-only local skill directories for Direct-API workers, and add an abort tool to stop running workers on demand (PR #501, PR #509, PR #510)
- **ui** Add a live inline preview for the working composer border beam in Settings with instant palette, speed, and thickness updates (PR #489)
- **quota** Auto-detect Orca external source emails, add per-source quota attribution toggles, and clamp 100% quota reset cycles (PR #503)

**Bug Fixes**
- **perf** Stop background CPU loops when automatic new-chat title translation is enabled (#491, PR #506) and speed up Antigravity 2.39 startup hook discovery and cold-start polling (PR #505)
- **subagents** Reconcile orphaned running workers after host crashes so they can be stopped or cleared (#496, #515, PR #504), remove the default Direct-API step cap with a repeated-failure circuit breaker (#499), preserve fetched model context/output limits, and raise the default Anthropic output limit to 16,384 (#512, #514)
- **progress** Fix concurrent tool timing, active tool tracking, and duplicate badges in Overview (PR #513)
- **proxy** Raise proxy TLS handshake timeouts and retry transient connection drops (PR #500)
- **i18n** Translate thinking blocks and activity summaries in side questions (`/btw`) (#508, PR #511) and finish remaining Traditional Chinese home screen labels (#497)
- **ui** Skip residual composer ring, Overview pin, and title changes when UI toggles are turned off (PR #502) and fix macOS file copy for paths containing non-ASCII characters or spaces (#507)

### v2.21.0-beta.1

**Features**
- **prompts** Add "Insert Prompt" inside the native composer `+` menu with a compact dual-pane popover (search, groups, preview, inline editing, and JSON import/export) plus right-click "Save as Prompt" for selected text (based on PR #460)
- **sidebar** Add a single-line compact mode for the sidebar monitor group and align its heading tone, section spacing, and collapse behavior with native Antigravity 2.39 sections (#480)
- **proxy** Add an opt-out toggle under Standalone Proxy so external subagents can bypass the plugin proxy when needed (#481)

**Bug Fixes**
- **quota** Keep account cost estimates visible when a small share of requests are unpriced, recover stalled estimates after delayed usage writes, add Gemini 3.5 / 3.7 Flash standard rates, and remove the expired launch-promo pricing selector
- **i18n** Localize Antigravity 2.39 native OS context menus across all 13 languages (PR #486) and fix sidebar monitor submenu clicks and mixed-language labels (PR #484)
- **subagents** Scope follow-up permission changes to the active subagent session, restore native automatic wakeup (#479), recognize DeepSeek V4's 1M context window, and recover cleanly from failed proactive compaction (PR #483)
- **ui** Render composer intent-prediction loading hints inline without adding an extra line (#480)
- **update** Harden interrupted update rollback and live runtime checks (#477), improve Antigravity 2.39 startup and quota fallback resilience (#478), and show specific switch-failure reasons in mismatch banners (PR #482)
- **sidecar** Pause background polling when hidden and back off on unreachable ports (PR #485)

### v2.20.0

**Features**
- **stable** Consolidates `v2.20.0-beta.1` through `beta.23` into Stable: Antigravity 2.39.0 compatibility and quota sync, local Claude Code CLI subagent backend with native automatic wakeup (#437), external Antigravity ACP auto-discovery with per-account quota attribution, composer Git branch bar, offline Office and local HTML previews, multi-theme custom CSS manager, WebDAV non-secret sync, composer prompt enhancer, 7-day weekly quota pace line, model routing variant comparison, account privacy masking (PR #433), and curated companion extensions directory (adding Agent Commander ACP Bridge, PR #466)
- **i18n** Add an independent "Localize Antigravity native UI" toggle to keep Antigravity native UI in English while applying the selected language only to Powertools (#470, PR #471)
- **ui** Add a thickness setting for the working composer border beam (PR #445)
- **subagents** Forward live context usage data in external subagent tool results (PR #426)

**Bug Fixes**
- **perf** Cut UI localization overhead during streaming replies and pause background observation when host UI is set to English or disabled (#452)
- **update** Fix Windows in-app update failures on non-ASCII user paths (#454, PR #456) and retry transient file-lock errors during backup replacement (#461)
- **subagents** Recover cleanly when direct-API reasoning models hit output length limits during context compaction (#472, PR #473)
- **sidebar** Keep chats in the running group in the order they started and fix missing entries when keeping read chats (PR #450)
- **ui** Align the intent-prediction `[Tab]` badge and refresh icon (PR #451), match the Actual model row font size in Session Stats, and improve Markdown reply matching for intent context (#458)
- **sidecar** Add timestamps to sidecar status logs (#453), skip automatic launcher repair while the plugin is disabled, and add an Antigravity FAQ risk notice to auto-switch (#444)
- **ssh** Back off SSH authentication failures to 5 minutes with clearer non-interactive key setup guidance (#463)

</details>

<details>
<summary>v2.20.0 Beta history (v2.20.0-beta.1 - v2.20.0-beta.23)</summary>

- **v2.20.0-beta.22 - beta.23**: Restored Antigravity 2.39.0 compatibility and quota sync; localized v2.38+ start-screen greetings and personas across 13 languages (#443); added Hide composer voice mode button toggle (#447); fixed auto-translation for new pinned chats (#420, #449).
- **v2.20.0-beta.20 - beta.21**: Added native automatic subagent wakeup (#437) and default model/effort lock (#422); unified external Antigravity ACP discovery with per-account quota attribution; added account privacy masking (PR #433) and update feed fallback (#430); improved UI performance, native file reveal, and macOS relaunch (#427, #432, #442).
- **v2.20.0-beta.16 - beta.19**: Added per-session context target (#417), companion subagent adapter protocol (#406), Orca ACP usage (PR #413), expandable routing variant comparison (#392, PR #402), and inline intent-prediction refresh (PR #404); hardened Windows updater and proxy (#399, PR #418) and aligned sidebar styling, SSH traffic, and 13-language Fork menus (#398, #416).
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

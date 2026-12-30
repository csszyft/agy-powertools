# Agy Powertools Companion Plugin Authoring Guide / 社区伴生插件开发指南

[中文指南](#中文指南) | [English Guide](#english-guide)

---

## 中文指南

Agy Powertools 鼓励社区围绕 Antigravity 2.0 生态开发轻量、可独立维护的**社区伴生插件（Companion Mods）**，并与 Powertools 和平共存，无需分叉或修改 Powertools 本体文件。

### 1. 命名规范与标准 `plugin.json` 结构

- **官方统一目录与 ID 规范**：`agy-powertools-mods-<slug>`
  - `<slug>` 必须匹配 `/^[a-z0-9][a-z0-9-]{0,47}$/`（例如 `agy-powertools-mods-fastmode`、`agy-powertools-mods-theme-pack`）。
  - 完整 ID 匹配 `/^agy-powertools-mods-[a-z0-9][a-z0-9-]{0,47}$/`。
- **旧版兼容白名单**：早期社区插件 `agy-supplier-models`（作者 `@holoiallo`）与 `agy-colab-panel`（作者 `@cyscjl`）已列入 Powertools 内置兼容白名单，无需改名即可自动识别；**所有新插件请统一采用 `agy-powertools-mods-<slug>`**。
- **标准 `plugin.json` 示例**（单文件上限 `32 KiB`，必须是普通文件而非符号链接）：

```json
{
  "name": "agy-powertools-mods-example",
  "displayName": "Example Mod for Powertools",
  "version": "1.0.0",
  "author": "your-github-handle",
  "description": "Concise one-line description of what this companion mod does."
}
```

### 2. 并排安装与共存原则

所有伴生插件均应独立安装于 Antigravity 标准插件目录下，与 `agy-powertools` 平级并排存放：

```text
~/.gemini/config/plugins/
  agy-powertools/                # Powertools 本体（切勿修改或覆盖）
  agy-powertools-mods-example/   # 你的社区伴生插件
    plugin.json
    ...
```

- **切勿写入或覆写 `agy-powertools/` 目录内的任何文件**，也不要改动 Powertools 的 `settings.json` 或 `.agy-install.json`。
- 将你插件自身的持久化数据隔离存放在 `~/.gemini/antigravity/plugin_data/<your-plugin-id>/`。
- 为自定义 CSS 类名、DOM 根节点、`data-testid` 和全局对象加上独立前缀（例如 `.ptmod-<slug>-*`），避免与原生界面或 Powertools 产生样式或事件冲突。
- Powertools 本地扫描器仅对 `~/.gemini/config/plugins/` 进行**深度 1 的只读扫描**，自动跳过 `agy-powertools`、点开头目录与符号链接，绝不会自动下载或执行任何第三方伴生插件代码。

#### 检查伴生插件更新

点击「检查更新」会向 `api.github.com` 查询已安装的精选插件的最新正式版。GitHub 会看到所查询的仓库，Powertools 不上传本地路径、已安装版本或配置。

自动检查默认关闭。在本机开启后，打开此页时每 24 小时最多自动查询一次。刷新列表只扫描本机，并用最近 24 小时缓存的发布标签重新比较安装版本。刚安装的插件如果还没有缓存，可点击「检查更新」立即查询。

请在 GitHub 发布正式版，并使用能与 `plugin.json` 比较的版本标签，例如 `v2.0` 等同于 `2.0.0`。发现新版后，用户可以打开对应的发布页，按插件作者的说明升级。Powertools 不会下载或安装伴生插件。

### 3. 安全复用 Powertools 共享配置与主题 CSS 变量

如果你的伴生插件希望与 Powertools 的视觉风格或自定义供应商保持一致，请**仅以只读方式**读取公开配置与 CSS 变量：

- **只读读取自定义供应商元数据**：
  - 路径：`~/.gemini/antigravity/plugin_data/agy-powertools/ai-providers.json`
  - 该文件包含用户配置的供应商 `id`、`name`、`protocol`（`openai` / `openai-responses` / `anthropic` / `gemini`）、`baseUrl` 与 `models` 列表。
  - **重要安全说明**：Powertools 将 API 密钥安全存放在操作系统原生凭据库（Windows Credential Manager / macOS Keychain / Linux Secret Service）中，不会在 `ai-providers.json` 中明文保存密钥。伴生插件切勿尝试绕过或读取 Powertools 的系统凭据项；如需鉴权，请引导用户单独配置或使用独立凭据命名空间。
- **复用 Antigravity 与 Powertools 主题 CSS 变量**：
  - 优先引用标准语义变量，让界面自动跟随浅色/深色主题与用户自定义 CSS 主题切换：
    - 色彩变量：`--background`、`--card`、`--sidebar`、`--border`、`--foreground`、`--secondary`、`--secondary-foreground`、`--muted-foreground`、`--primary`、`--success`、`--warning`、`--error`
    - 字重变量：`--agy-fw-normal`、`--agy-fw-medium`、`--agy-fw-semibold`
    - 主题容器：`body[data-agy-theme]` 与 `:root.dark`
  - 切勿覆盖或隐藏 `[data-agy-management-page]`，以免影响用户打开 Powertools 设置页。

### 4. 安全与 Google 服务条款（ToS）红线

任何希望被 Powertools 精选目录收录的伴生插件，都必须严格遵守以下底线：

1. **严禁修改 `app.asar` 或任何 Antigravity 客户端二进制/安装目录文件**。
2. **严禁导入、导出、截获或明文落盘原始 Refresh Token、OAuth 凭据或系统钥匙串密钥**。
3. **严禁使用 `innerHTML`、`outerHTML`、`insertAdjacentHTML` 或 `eval` 拼接渲染不受信任内容**，请使用安全 DOM API 或 React `createElement`。
4. **必须透明披露运行时范围与网络请求**：在仓库 `README` 中明确说明插件读取哪些本地目录、连接哪些外部域名、是否注册 MCP / Sidecar / Hook，以及如何完整卸载。
5. **严禁静默远程拉取并执行未校验代码**。

### 5. 提交到精选目录 (`plugins/registry.json`)

如果你已完成伴生插件并希望出现在 **Powertools -> 设置 -> 高级功能 -> 插件的插件** 目录中，请向本仓库发起 Pull Request，在 `plugins/registry.json` 的 `mods` 数组中追加一条符合以下结构的记录：

```json
{
  "id": "agy-powertools-mods-example",
  "name": "agy-powertools-mods-example",
  "author": "your-github-handle",
  "repoUrl": "https://github.com/your-github-handle/agy-powertools-mods-example",
  "releasesUrl": "https://github.com/your-github-handle/agy-powertools-mods-example/releases",
  "category": "extension",
  "summary": {
    "zh-CN": "一句简洁明了的中文功能简介。",
    "en": "Concise one-sentence English summary."
  },
  "riskNote": {
    "zh-CN": "透明说明运行时权限范围、网络访问以及独立维护声明。",
    "en": "Transparent runtime scope, network usage, and third-party maintenance disclosure."
  },
  "legacyCompatible": false,
  "recommendedNaming": "agy-powertools-mods-*"
}
```

**PR 校验清单**：
- `id` 必须严格匹配 `^agy-powertools-mods-[a-z0-9][a-z0-9-]{0,47}$`。
- `repoUrl` 必须是公开可访问的 `https://github.com/<owner>/<repo>` 仓库根地址（不接受非 GitHub 域名、HTTP、凭据或查询参数）。
- `releasesUrl`（可选）必须位于同一仓库路径下（如 `https://github.com/<owner>/<repo>/releases`）。
- 仓库必须包含开源许可证、`plugin.json`、清晰的中文或英文 README，以及安全与卸载说明。

### 6. 接入子智能体后端适配器协议 v1 (`subagent-adapter.json`)

如果你希望将其他本地 AI CLI 或工具（例如 Cursor CLI、Aider、OpenCode、Gemini CLI 等）作为 **子智能体 (Powertools)** 的执行后端接入，无需修改 Powertools 源码，只需在伴生插件根目录增加一份 `subagent-adapter.json` 清单和对应的 Node.js 适配器脚本即可。

#### 目录结构与清单格式

```text
~/.gemini/config/plugins/
  agy-powertools-mods-cursor-cli/
    plugin.json
    subagent-adapter.json
    adapter.mjs
```

`subagent-adapter.json`（普通文件，上限 `32 KiB`，拒绝符号链接与目录越界）：

```json
{
  "schemaVersion": 1,
  "id": "cursor-cli",
  "displayName": "Cursor CLI",
  "runtime": "node",
  "entry": "adapter.mjs",
  "defaultModel": "auto",
  "description": {
    "zh-CN": "将本机 Cursor CLI 接入 Powertools 子智能体面板与官方 MCP。",
    "en": "Bridge local Cursor CLI into Powertools Subagents and official MCP."
  },
  "capabilities": {
    "streaming": true,
    "resume": true,
    "images": false,
    "steering": false,
    "cleanup": false,
    "efforts": ["low", "medium", "high"],
    "permissions": ["read-only", "workspace-write", "workspace-exec"]
  }
}
```

- `id` 必须匹配 `/^[a-z0-9][a-z0-9-]{1,31}$/`，且不能使用保留名（`codex`、`claude`、`api`、`cli`、`auto`、`default`、`ext`、`adapter`、`mod`、`system`、`builtin`）。
- `runtime` 在协议 v1 中固定为 `"node"`；`entry` 必须是插件目录内的相对 `.mjs` / `.cjs` / `.js` 文件（不允许绝对路径、`..` 或符号链接）。
- **显式信任开关（默认不执行）**：Powertools 发现 `subagent-adapter.json` 后**不会**自动探测或运行适配器。用户必须在 **设置 -> 高级功能 -> 插件的插件** 中手动开启该插件卡片弹窗里的「启用为子智能体后端」开关（保存在本机 `trustedCompanionAdapters`，且不会随设置导出/导入或 WebDAV 跨设备同步）后，该适配器才会以 `mod:<id>::default` / `mod:<id>::<model>` 目标出现在子智能体模型选择器和 MCP 工具中。
- **进程隔离与权限上限**：Powertools 以 `shell: false`、`ELECTRON_RUN_AS_NODE=1` 启动 Node 子进程，剔除 `ANTIGRAVITY_*` / `AGY_POWERTOOLS_*` / `AGY_SWITCH_*` / `NODE_OPTIONS` 等内部环境变量，并在执行前将请求的 `permission` 严格钳制在用户全局上限与适配器声明的 `capabilities.permissions` 交集之内。
- **额度展示（可选）**：`capabilities.quota` 为可选布尔字段（默认 `false`）。声明为 `true` 的**已信任**适配器可以实现 `action: "quota"`（见下文），把剩余额度以 pill 形式渲染到右侧概览的「当前额度」卡片中。

#### NDJSON Stdio 协议 (`probe` / `run` / 可选 `delete` / `quota`)

Powertools 会以 `[entry, action]` 启动适配器，默认在 `stdin` 写入一行 JSON 请求后关闭 `stdin`（若声明 `capabilities.steering: true`，`run` 期间将保持 `stdin` 开启以转发运行中引导与问题回复）：

1. **`probe` 探测请求**（10 秒超时，60 秒缓存）：
   - `stdin`: `{"protocolVersion":1,"action":"probe","adapterId":"cursor-cli","modId":"agy-powertools-mods-cursor-cli"}`
   - `stdout` 输出单行 JSON：
     ```json
     {"available":true,"version":"1.2.0","defaultModel":"auto","models":[{"model":"auto","displayName":"Auto"},{"model":"claude-sonnet-4","contextWindow":200000,"supportedEfforts":["low","medium","high"]}]}
     ```
2. **`run` 执行请求**：
   - `stdin`: `{"protocolVersion":1,"action":"run","adapterId":"cursor-cli","prompt":"...","systemPrompt":"...","cwd":"/abs/project","permission":"read-only","model":"auto","reasoningEffort":"medium","sessionId":"","ephemeral":false}`
   - `stdout` 逐行输出 NDJSON 事件（单行上限 `4 MiB`）：
     - `{"type":"init","sessionId":"cur_123","model":"claude-sonnet-4","contextWindow":200000}`
     - `{"type":"phase","phase":"thinking"}`（支持 `starting` / `thinking` / `tool` / `answering` / `finishing` / `waiting_parent`）
     - `{"type":"thinking","text":"..."}`（连续的 `thinking` 事件——无论是流式 token 分片还是完整思考块——都会合并到同一个思考步骤中，直到出现工具调用或文本输出才开始新的步骤；单步思考文本上限为 24 KiB）
     - `{"type":"tool_start","id":"t1","name":"edit_file","path":"src/app.js"}`
     - `{"type":"tool_end","id":"t1","ok":true,"path":"src/app.js","added":12,"removed":3}`
     - `{"type":"delta","text":"部分输出..."}`
     - `{"type":"usage","inputTokens":5400,"outputTokens":820,"cachedInputTokens":3200,"totalTokens":6220,"lastUsage":{"inputTokens":2100,"outputTokens":340,"cachedInputTokens":1500,"totalTokens":2440}}`
       - 顶层字段（或嵌套 `usage` 对象）表示本次运行累计 Token 用量；可选字段 `lastUsage`（兼容别名 `contextUsage`）表示**最近一次单步模型调用**的用量，供多步工具调用会话准确计算上下文窗口占用与缓存命中率（未提供时回退至累计 `usage.inputTokens`）。
       - 字段约定：`inputTokens` 须包含 `cachedInputTokens`（即总输入 Token，`cachedInputTokens <= inputTokens`），`done` 事件同样支持可选携带 `usage` 与 `lastUsage`。
     - `{"type":"done","text":"最终回答","sessionId":"cur_123","model":"claude-sonnet-4","resumeCommand":"cursor-agent --resume cur_123"}`
     - 异常时输出 `{"type":"error","code":"auth-required","message":"Please sign in first"}` 并以非 0 码退出。
   - **可选运行中双向引导与提问（需声明 `"steering": true`）**：
     - Powertools 统一读写 `external-steering` 通道并通过保持打开的 `stdin` 转发，适配器无需访问 Powertools 内部目录：
       - 宿主打断/纠偏（`stdin`）：`{"type":"steer","id":"st_1","source":"parent","message":"请优先补单测","createdAt":1700000000000}`
       - 适配器提问（`stdout`）：`{"type":"question","requestId":"r1","question":"保留旧接口吗？","options":["保留","移除"],"waitMs":180000}`
       - 宿主回传答案（`stdin`）：`{"type":"question_reply","requestId":"r1","questionId":"q_1","ok":true,"answered":true,"status":"answered","answer":"保留"}`
3. **可选 `delete` 会话清理请求**（需声明 `"cleanup": true`，6 秒超时，失败不阻塞本地清理）：
   - `stdin`: `{"protocolVersion":1,"action":"delete","adapterId":"cursor-cli","modId":"agy-powertools-mods-cursor-cli","sessionIds":["cur_123"]}`
   - `stdout`: `{"ok":true,"deleted":["cur_123"],"notFound":[],"failed":[]}`
4. **可选 `quota` 额度请求**（仅限 `capabilities.quota: true` 且已信任的适配器；4 秒超时，60 秒缓存，`stdout` 上限 `128 KiB`）。当「概览显示账号额度」开启时，Powertools 会主动调用，并在该适配器的子智能体任务完成后强制刷新：
   - `stdin`: `{"protocolVersion":1,"action":"quota","adapterId":"cursor-cli","modId":"agy-powertools-mods-cursor-cli"}`
   - `stdout` 输出单行 JSON（`available` 不为 `true` 时视为不可用，整行忽略）：
     ```json
     {"available":true,"label":"CodeBuddy","pills":[{"id":"monthly","window":"monthly","label":"月","labelEn":"mo","remainingFraction":0.33,"usedCredits":240,"totalCredits":360,"resetsAt":1767225600,"detail":"已用 240 / 360 credits","tone":"warning"}]}
     ```
   - 字段说明：`label` 为卡片中的行名；`pills` 最多 4 个，每个 pill 会被规范化为 `{ id, window, label, labelEn, remainingFraction, usedCredits, totalCredits, resetsAt, detail, tone }`。`id` 与 `remainingFraction`（`0..1`，超出会被截断）为必填，缺失该 pill 即被丢弃；`window` 可取 `5h` / `weekly` / `monthly`（分别显示为 `5h`、`周`/`7d`、`月`/`mo`），其他值视为自定义窗口并用 `label` / `labelEn` 作为短标签；`resetsAt` 为 Unix 秒或 ISO 时间字符串；`detail` 会出现在 tooltip 中；`tone` 可取 `ok` / `warning` / `critical`，缺省按剩余比例推导。所有文本字段都会被截断并拒绝包含控制字符的内容。

#### 最小可运行适配器骨架 (`adapter.mjs`)

```js
import { spawn } from 'node:child_process';

const emit = obj => process.stdout.write(JSON.stringify(obj) + '\n');
const readReq = async () => {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  return JSON.parse(raw || '{}');
};

const req = await readReq();
if (req.action === 'probe') {
  const check = spawn('agent', ['--version'], { shell: false, windowsHide: true });
  let out = '';
  check.stdout.on('data', d => { out += d; });
  check.on('error', () => { emit({ available: false, error: 'CLI not found in PATH' }); process.exit(0); });
  check.on('close', code => {
    emit({
      available: code === 0,
      version: out.trim().slice(0, 40),
      defaultModel: 'auto',
      models: [{ model: 'auto', displayName: 'Auto' }]
    });
  });
} else if (req.action === 'run') {
  emit({ type: 'init', model: req.model || 'auto' });
  const args = ['-p', '--output-format', 'text'];
  if (req.model && req.model !== 'auto') args.push('--model', req.model);
  if (req.sessionId) args.push('--resume', req.sessionId);
  if (req.permission === 'read-only') args.push('--mode', 'ask');
  args.push(req.systemPrompt ? `${req.systemPrompt}\n\n${req.prompt}` : req.prompt);

  const child = spawn('agent', args, { cwd: req.cwd, shell: false, windowsHide: true });
  let fullText = '';
  let errText = '';
  child.stdout.setEncoding('utf8').on('data', chunk => {
    fullText += chunk;
    emit({ type: 'delta', text: chunk });
  });
  child.stderr.setEncoding('utf8').on('data', chunk => { errText += chunk; });
  child.on('error', err => { emit({ type: 'error', message: err.message }); process.exit(1); });
  child.on('close', code => {
    if (code !== 0) {
      emit({ type: 'error', message: errText.trim() || `CLI exited with code ${code}` });
      process.exit(1);
    }
    emit({ type: 'done', text: fullText.trim(), model: req.model || 'auto' });
  });
}
```

---

## English Guide

Agy Powertools encourages lightweight, independently maintained **Companion Mods** for Antigravity 2.0 that run side-by-side with Powertools without forking or mutating Powertools files.

### 1. Naming Convention and `plugin.json` Structure

- **Standard directory and plugin ID**: `agy-powertools-mods-<slug>`
  - `<slug>` must match `/^[a-z0-9][a-z0-9-]{0,47}$/` (for example `agy-powertools-mods-fastmode`).
  - The full ID matches `/^agy-powertools-mods-[a-z0-9][a-z0-9-]{0,47}$/`.
- **Legacy compatibility allowlist**: Existing community plugins `agy-supplier-models` (by `@holoiallo`) and `agy-colab-panel` (by `@cyscjl`) are recognized automatically via an explicit allowlist so existing users are never broken. **All new companion plugins should adopt `agy-powertools-mods-<slug>`.**
- **Minimal `plugin.json`** (regular file only, hard 32 KiB limit, symlinks rejected):

```json
{
  "name": "agy-powertools-mods-example",
  "displayName": "Example Mod for Powertools",
  "version": "1.0.0",
  "author": "your-github-handle",
  "description": "Concise one-line description of what this companion mod does."
}
```

### 2. Side-by-Side Coexistence in `~/.gemini/config/plugins/`

Install your companion plugin as a sibling folder next to `agy-powertools`:

```text
~/.gemini/config/plugins/
  agy-powertools/                # Managed by Powertools (never edit or overwrite)
  agy-powertools-mods-example/   # Your companion plugin
    plugin.json
    ...
```

- **Never modify files inside `agy-powertools/`**, Powertools' `settings.json`, or `.agy-install.json`.
- Store your plugin's own state in `~/.gemini/antigravity/plugin_data/<your-plugin-id>/`.
- Namespace CSS classes, DOM roots, `data-testid` attributes, and globals (for example `.ptmod-<slug>-*`) to avoid collisions with Antigravity or Powertools.
- Powertools scans `~/.gemini/config/plugins/` **read-only at depth 1**, skips `agy-powertools`, rejects symlinks and path escapes, enforces a 32 KiB `plugin.json` cap, and never auto-downloads or executes third-party mods.

#### Checking for companion updates

**Check for updates** queries `api.github.com` for the latest stable releases of installed plugins in the curated directory. GitHub sees the repositories queried. Powertools sends no local paths, installed versions or settings.

Automatic checks are off by default. If enabled on this device, opening the section triggers at most one automatic check every 24 hours. **Refresh** stays offline and compares installed versions with release tags cached in the last 24 hours. For a newly installed plugin with no cached result, use **Check for updates** to check immediately.

Publish a stable GitHub release with a tag that can be compared to the version in `plugin.json`. For example, `v2.0` and `2.0.0` are equivalent. When a newer version is available, users can open its release page and follow the author's upgrade instructions. Powertools does not download or install companion plugins.

### 3. Safely Reading Powertools Shared Config & Theme Variables

- **Read-only custom provider metadata**:
  - Path: `~/.gemini/antigravity/plugin_data/agy-powertools/ai-providers.json`
  - Contains non-secret provider metadata (`id`, `name`, `protocol`, `baseUrl`, `models`).
  - **Security note**: Powertools stores API keys in the OS keyring (Windows Credential Manager, macOS Keychain, or Linux Secret Service), not in plain text. Never attempt to harvest or read Powertools' keyring entries; keep credentials scoped to your own plugin if needed.
- **Theme CSS variables**:
  - Reuse native and Powertools semantic CSS custom properties so your UI automatically follows light/dark mode and user Custom CSS themes:
    - Colors: `--background`, `--card`, `--sidebar`, `--border`, `--foreground`, `--secondary`, `--secondary-foreground`, `--muted-foreground`, `--primary`, `--success`, `--warning`, `--error`
    - Font weights: `--agy-fw-normal`, `--agy-fw-medium`, `--agy-fw-semibold`
    - Theme roots: `body[data-agy-theme]` and `:root.dark`
  - Never hide or break `[data-agy-management-page]` so users can always access Settings.

### 4. Security and Google ToS Red Lines

Curated companion plugins must adhere strictly to all of the following rules:

1. **Never patch `app.asar`** or modify Antigravity application installation binaries.
2. **Never import, export, or harvest raw Refresh Tokens**, OAuth secrets, or OS keyring credentials belonging to other plugins or accounts.
3. **Never inject untrusted HTML** via `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `eval`.
4. **Disclose network and runtime scope transparently**: document every local path read, outbound host contacted, MCP/Sidecar/Hook registered, and clean uninstall steps in your README.
5. **Never silently download and execute unverified remote code**.

### 5. Submitting to the Curated Registry (`plugins/registry.json`)

Open a Pull Request against this repository adding an entry to `mods` in `plugins/registry.json`:

- `id` must match `^agy-powertools-mods-[a-z0-9][a-z0-9-]{0,47}$`.
- `repoUrl` must be a public `https://github.com/<owner>/<repo>` URL (no HTTP, no non-GitHub hosts, no credentials, no query parameters).
- `releasesUrl` (optional) must stay under the same GitHub repository path.
- Provide concise bilingual `summary` and honest `riskNote` (`zh-CN` and `en`), plus an open-source license and clear install/uninstall docs in your repository.

### 6. Subagent Adapter Protocol v1 (`subagent-adapter.json`)

To plug any external local AI CLI or custom workflow (such as Cursor CLI, Aider, OpenCode, or Gemini CLI) into **Subagents (Powertools)** and the official MCP server without modifying Powertools itself, include a `subagent-adapter.json` manifest and a Node.js entry script in your companion mod directory.

#### Manifest Format (`subagent-adapter.json`)

Regular file only (`<= 32 KiB`), no symlinks, entry strictly contained inside your plugin folder:

```json
{
  "schemaVersion": 1,
  "id": "cursor-cli",
  "displayName": "Cursor CLI",
  "runtime": "node",
  "entry": "adapter.mjs",
  "defaultModel": "auto",
  "description": {
    "zh-CN": "将本机 Cursor CLI 接入 Powertools 子智能体面板与官方 MCP。",
    "en": "Bridge local Cursor CLI into Powertools Subagents and official MCP."
  },
  "capabilities": {
    "streaming": true,
    "resume": true,
    "images": false,
    "steering": false,
    "cleanup": false,
    "efforts": ["low", "medium", "high"],
    "permissions": ["read-only", "workspace-write", "workspace-exec"]
  }
}
```

- `id` must match `/^[a-z0-9][a-z0-9-]{1,31}$/` and must not use reserved IDs (`codex`, `claude`, `api`, `cli`, `auto`, `default`, `ext`, `adapter`, `mod`, `system`, `builtin`).
- `runtime` must be `"node"` in v1; `entry` must be a relative `.mjs`, `.cjs`, or `.js` path inside the plugin directory (no absolute paths, `..`, or symlinks).
- **Explicit opt-in trust (zero auto-execution)**: Powertools never probes or runs an adapter automatically on discovery. Users must explicitly enable **Enable as subagent backend** inside the plugin's popover under **Settings -> Advanced -> Plugins for Powertools**. Trust is stored locally in `trustedCompanionAdapters` and excluded from settings export/import and WebDAV sync.
- **Target naming**: Once trusted, the adapter appears in the Subagents model picker and MCP tools as `mod:<id>::default` and `mod:<id>::<model>`.
- **Subprocess isolation & permission clamping**: Powertools launches the adapter with `shell: false`, `ELECTRON_RUN_AS_NODE=1`, scrubs `ANTIGRAVITY_*` / `AGY_POWERTOOLS_*` / `AGY_SWITCH_*` / `NODE_OPTIONS` environment variables, and clamps every run's `permission` to the intersection of the user's configured ceiling and `capabilities.permissions`.
- **Quota display (optional)**: `capabilities.quota` is an optional boolean field (default `false`). A **trusted** adapter that declares `true` may implement `action: "quota"` (see below) to render its remaining quota as pills in the **Quota** card of the right-hand Overview.

#### NDJSON Stdio Contract (`probe` / `run` / optional `delete` / `quota`)

Powertools invokes `node <entry> <action>`, writes a single JSON line to `stdin`, and closes `stdin` (when `capabilities.steering` is `true`, `stdin` stays open during `run` for live steering and question replies):

1. **`probe`** (10s timeout, cached 60s):
   - `stdin`: `{"protocolVersion":1,"action":"probe","adapterId":"cursor-cli","modId":"agy-powertools-mods-cursor-cli"}`
   - `stdout`: single JSON object `{ "available": true, "version": "1.2.0", "defaultModel": "auto", "defaultEffort": "", "models": [{ "model": "auto", "displayName": "Auto", "contextWindow": 200000, "supportedEfforts": ["low", "medium", "high"] }] }`
2. **`run`**:
   - `stdin`: `{"protocolVersion":1,"action":"run","adapterId":"cursor-cli","prompt":"...","systemPrompt":"...","cwd":"/abs/project","permission":"read-only","model":"auto","reasoningEffort":"medium","sessionId":"","ephemeral":false}`
   - `stdout`: NDJSON stream (`<= 4 MiB` per line) emitting `init`, `phase`, `thinking`, `tool_start`, `tool_end`, `delta`, `usage`, `done`, or `error` events (see the Chinese section above for the complete ~45-line runnable `adapter.mjs` starter skeleton).
   - **`thinking` coalescing**: `{"type":"thinking","text":"..."}` events are coalesced into a single thinking step until a tool call or text output starts a new step. Consecutive `thinking` events may therefore be streamed token chunks or full blocks; the coalesced thinking text is capped at 24 KiB per step.
   - **Usage & context window semantics (`usage` / `done`)**:
     - Top-level token fields on `usage` (or nested `usage: { ... }` on `usage` / `done`) represent **cumulative** token usage for the run.
     - Multi-step tool-calling adapters should also emit optional `lastUsage` (alias `contextUsage`) with the **latest single-step LLM call** usage so Powertools computes `contextWindow.usedTokens` and cache hit rate from the current prompt window rather than cumulative totals (when omitted, Powertools falls back to cumulative `usage.inputTokens`, or `totalTokens` if `inputTokens` is `0`).
     - `inputTokens` MUST include `cachedInputTokens` (total input tokens, with `cachedInputTokens <= inputTokens`) so `newInputTokens` and `cacheHitPercent` remain accurate.
   - **Optional live steering & questioning (`capabilities.steering: true`)**: Powertools bridges its file-backed `external-steering` channel over stdio so adapters never touch Powertools internal directories — host writes `{"type":"steer",...}` and `{"type":"question_reply",...}` lines to `stdin`; adapter emits `{"type":"question","requestId":"...","question":"...","options":[...],"waitMs":180000}` on `stdout`.
3. **Optional `delete`** (`capabilities.cleanup: true`, 6s timeout, best-effort):
   - `stdin`: `{"protocolVersion":1,"action":"delete","adapterId":"cursor-cli","modId":"agy-powertools-mods-cursor-cli","sessionIds":["cur_123"]}`
   - `stdout`: `{"ok":true,"deleted":["cur_123"],"notFound":[],"failed":[]}`
4. **Optional `quota`** (only for trusted adapters with `capabilities.quota: true`; 4s timeout, cached 60s, `stdout` capped at `128 KiB`). Powertools calls it when **Show quota in Overview** is enabled and force-refreshes after a subagent task backed by this adapter completes:
   - `stdin`: `{"protocolVersion":1,"action":"quota","adapterId":"cursor-cli","modId":"agy-powertools-mods-cursor-cli"}`
   - `stdout`: single JSON object (ignored entirely unless `available` is `true`):
     ```json
     {"available":true,"label":"CodeBuddy","pills":[{"id":"monthly","window":"monthly","label":"Month","labelEn":"mo","remainingFraction":0.33,"usedCredits":240,"totalCredits":360,"resetsAt":1767225600,"detail":"240 / 360 credits used","tone":"warning"}]}
     ```
   - Fields: `label` is the row name shown in the card; `pills` is capped at 4 and each pill is normalized to `{ id, window, label, labelEn, remainingFraction, usedCredits, totalCredits, resetsAt, detail, tone }`. `id` and `remainingFraction` (`0..1`, clamped) are required, otherwise the pill is dropped; `window` may be `5h` / `weekly` / `monthly` (rendered as `5h`, `周`/`7d`, and `月`/`mo`) or any custom value, in which case `label` / `labelEn` is used as the short caption; `resetsAt` is Unix seconds or an ISO timestamp; `detail` is surfaced in the tooltip; `tone` may be `ok` / `warning` / `critical` and defaults to a value derived from the remaining fraction. All text fields are truncated and any value containing control characters is rejected.

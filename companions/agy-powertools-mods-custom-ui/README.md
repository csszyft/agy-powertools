# Custom UI Mod for Agy Powertools (`agy-powertools-mods-custom-ui`)

[中文说明](#中文说明) | [English](#english)

---

## 中文说明

`agy-powertools-mods-custom-ui` 是遵循 Agy Powertools 官方《社区伴生插件开发指南 (`COMPANION_PLUGINS.md`)》构建的独立前端增强伴生插件，与 `agy-powertools` 平级并排安装，互不修改彼此文件，Powertools 升级无需重打补丁。

### 内置 5 大独立模块（均支持热重载开关）

1. **思考深度快捷子菜单 (`quickEffortPicker`)**：点击输入框模型选择按钮右侧的「高 / 下拉箭头」，直接弹出当前模型的思考深度子菜单，无需先展开完整模型列表。
2. **底栏缓存 TTL 倒计时环 (`composerCacheTtl`)**：在输入框底栏展示 Prompt Cache 剩余有效时间与命中率环形进度，支持 Powertools 热更新后自动重挂钩。
3. **首轮会话中文标题引导 (`firstTurnZhTitle`)**：新会话发送首条消息时自动附加隐藏的简体中文标题生成提示，并在聊天气泡中无感隐去后缀。
4. **日期本地化与角标精简 (`customTextTweaks`)**：优先匹配个人 `custom-i18n` 词条、将模型菜单 `Leaving on ...` 转换为中文日期，并隐藏纯文字 `New` 角标（欢迎语称谓已独立拆分为通用插件 `agy-powertools-mods-greeting`）。
5. **账号切换弹窗 5H 重置倒计时 (`account5hCountdown`)**：在侧边栏账号切换弹窗内展示各配额池 5H 重置倒计时与具体时间点。

### 安装与配置

- **Windows**：双击运行 `install-windows.bat`（或执行 `pwsh -File install.ps1`）
- **macOS / Linux**：执行 `bash install.sh`
- **配置文件路径（保存即在 150ms 内实时热生效，无需重启客户端）**：
  `~/.gemini/antigravity/plugin_data/agy-powertools-mods-custom-ui/config.json`

```json
{
  "enabled": true,
  "modules": {
    "quickEffortPicker": true,
    "composerCacheTtl": true,
    "firstTurnZhTitle": true,
    "customTextTweaks": true,
    "account5hCountdown": true
  }
}
```

- **可选自定义扩展脚本**：可在同一数据目录下放置 `extra.js`（上限 256 KiB），修改保存后同样自动热重载。

### 运行时权限、路径与网络透明披露

- **注册组件**：注册 1 个本地后台 Sidecar (`sidecars/injector/sidecar.json`)，无 MCP Server、无 Hook、无外部依赖。
- **读取与写入的本地路径**：
  - 只读读取 Antigravity 本地调试端口文件 `DevToolsActivePort`（连接本机 `127.0.0.1` 回环 WebSocket 注入前端 UI 脚本）。
  - 读写自身隔离数据目录 `~/.gemini/antigravity/plugin_data/agy-powertools-mods-custom-ui/`（`config.json`、`extra.js`、`runtime.json`）。
  - 绝不修改 `app.asar`、绝不修改 `agy-powertools` 目录文件、绝不读取或触碰任何 OAuth / Refresh Token / 系统钥匙串凭据。
- **外部网络访问**：**零外部网络请求**（仅连接本机 `127.0.0.1` DevTools 端口，且默认设置 `NODE_USE_ENV_PROXY=0`）。
- **完整卸载**：
  - 在 Antigravity 自定义页面打开 `customization://agy-powertools-mods-custom-ui` 点击停用或卸载；
  - 或运行 `uninstall-windows.bat` / `bash uninstall.sh`（附加 `--purge` 可一并删除 `plugin_data` 配置目录）。

---

## English

`agy-powertools-mods-custom-ui` is a standalone companion plugin built strictly according to Agy Powertools' official `COMPANION_PLUGINS.md` specification. It installs side-by-side in `~/.gemini/config/plugins/agy-powertools-mods-custom-ui` without modifying `agy-powertools` or `app.asar`.

### Features

1. **`quickEffortPicker`**: Click the effort label or chevron on the right side of the model selector button to jump straight into the thinking-effort submenu.
2. **`composerCacheTtl`**: Displays a live prompt-cache TTL countdown ring in the composer bar.
3. **`firstTurnZhTitle`**: Appends a hidden Chinese session-title hint on the first message of a new session and hides it cleanly inside the rendered bubble.
4. **`customTextTweaks`**: Personal `custom-i18n` overrides, localized deprecation dates, and cleaner `New` badges.
5. **`account5hCountdown`**: Displays 5-hour quota reset countdowns in the account switcher popover.

### Runtime & Security Disclosure

- **Components**: Registers 1 local Sidecar (`sidecars/injector`). No MCP servers, no hooks, zero third-party npm dependencies.
- **Local Paths Accessed**:
  - Reads local `DevToolsActivePort` to attach to loopback `127.0.0.1` CDP targets.
  - Reads/writes isolated state under `~/.gemini/antigravity/plugin_data/agy-powertools-mods-custom-ui/`.
  - Never modifies `app.asar` or `agy-powertools/`, never uses `eval()` or `innerHTML`, and never reads OAuth tokens or OS keyring secrets.
- **Outbound Network**: **None** (`127.0.0.1` loopback CDP only).
- **Uninstall**: Manage via `customization://agy-powertools-mods-custom-ui` or run `uninstall-windows.bat` / `bash uninstall.sh` (`--purge` removes `plugin_data`).

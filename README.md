<div align="center">
  <img src="assets/logo.svg" width="72" height="72" alt="Agy Powertools Logo" />
  <h1>Agy Powertools</h1>
  <p><strong>Antigravity 2.0 本地增强插件</strong></p>
  <p>13 种界面语言、上下文与用量统计、多账号切换、额度估算、免 TUN 代理、多设备同步、SSH 与 WSL2 支持、第三方模型子代理</p>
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
  <p><strong>简体中文</strong> | <a href="docs/README_ZH_TW.md">繁體中文</a> | <a href="README_EN.md">English</a> | <a href="docs/README_FR.md">Français</a> | <a href="docs/README_JA.md">日本語</a> | <a href="docs/README_KO.md">한국어</a> | <a href="docs/README_DE.md">Deutsch</a> | <a href="docs/README_ES.md">Español</a> | <a href="docs/README_RU.md">Русский</a> | <a href="docs/README_VI.md">Tiếng Việt</a> | <a href="docs/README_PT_BR.md">Português (BR)</a> | <a href="docs/README_TR.md">Türkçe</a> | <a href="docs/README_TH.md">ไทย</a></p>
  <p>
    <a href="#界面预览">界面预览</a> |
    <a href="#主要功能">主要功能</a> |
    <a href="#稳定版与测试版">稳定版与测试版</a> |
    <a href="#安装与卸载">安装与卸载</a> |
    <a href="#配置说明">配置说明</a> |
    <a href="#更新日志">更新日志</a>
  </p>
</div>

<p align="center">
  <img src="docs/images/hero-workspace.png" alt="Agy Powertools 使用界面" width="100%" />
</p>

> 通过本机调试接口挂载在 Antigravity 2.0 内部，只读解析本地会话数据库与日志文件，不修改客户端安装文件，也不打开外部网页。

---

## 界面预览

<table>
  <tr>
    <th width="50%">输入框指标、双环额度与 Git 栏</th>
    <th width="50%">右侧任务进度、当前额度与子智能体</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/card-composer.png" alt="输入框上下文、会话统计、双环额度浮窗与 Git 分支栏" width="100%" />
      <p>在输入框旁查看上下文分类拆解、近期速度与缓存命中双曲线、5 小时与周限额状态（含 7 天匀速参考刻度，Beta），顶部可选显示当前项目与 Git 分支栏（Beta）。</p>
    </td>
    <td>
      <img src="docs/images/card-overview-panel.png" alt="右侧任务进度、当前额度与子智能体" width="100%" />
      <p>在右侧概览中实时展示步骤进度条、完成清单、工具调用统计、当前账号额度以及关联子智能体列表，支持窄窗固定。</p>
    </td>
  </tr>
  <tr>
    <th>用量概览（浅色）</th>
    <th>用量概览（深色）</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/card-dashboard-light.png" alt="用量概览浅色主题" width="100%" />
      <p>默认按本轮周限额周期汇总请求次数、Token、缓存命中率、参考费用、活动热力图与模型健康状态，支持按来源与账号筛选。</p>
    </td>
    <td>
      <img src="docs/images/card-dashboard-dark.png" alt="用量概览深色主题" width="100%" />
      <p>跟随客户端自动切换浅色与深色主题，查看各模型的 Token 占比、费用占比、缓存命中率与首字响应耗时。</p>
    </td>
  </tr>
  <tr>
    <th>请求记录与来源筛选</th>
    <th>多账号切换、倒计时与消耗曲线（默认关闭）</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/card-requests.png" alt="请求记录与来源筛选" width="100%" />
      <p>按账号、来源、模型、会话和结果筛选单次请求，标出短间隔掉缓存、上下文压缩与实际返回模型变化（Beta）。</p>
    </td>
    <td>
      <img src="docs/images/card-accounts.png" alt="多账号切换与额度消耗曲线" width="100%" />
      <p>通过系统凭据管理器本地保存并切换多个 Google 账号，集中查看 5 小时与周限额、重置倒计时和本地消耗曲线（Beta）。</p>
    </td>
  </tr>
  <tr>
    <th>分层设置、13 种语言与自定义主题</th>
    <th>账号选项、免 TUN 独立代理与更新设置</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/card-settings.png" alt="分层设置与自定义主题" width="100%" />
      <p>设置项按 6 个分类整理并支持跨组搜索，提供 13 种界面语言、本地字体字重、紧凑排版、用户气泡着色与多主题自定义 CSS。</p>
    </td>
    <td>
      <img src="docs/images/card-proxy.png" alt="账号开关与免 TUN 代理设置" width="100%" />
      <p>单独为 Antigravity 配置 HTTP 或 SOCKS5 代理（无需全局 TUN），支持自动检测本机代理、连通性测试以及 Windows 桌面直启快捷方式。</p>
    </td>
  </tr>
  <tr>
    <th>高级功能与外部子智能体（Beta，默认关闭）</th>
    <th>多设备同步、WebDAV 与更新渠道切换</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/card-ai-assist.png" alt="高级功能与多列模型选择器" width="100%" />
      <p>提供思维过程翻译、标题自动翻译、输入框意图预测、提示词增强，以及基于官方 MCP 的本机 Codex、Claude Code CLI 与自定义模型子智能体。</p>
    </td>
    <td>
      <img src="docs/images/card-channels.png" alt="系统同步与更新渠道切换" width="100%" />
      <p>支持通过共享目录或 SSH 汇总多设备统计，测试版新增 WebDAV 非敏感配置同步；在「关于」栏随时切换稳定版与测试版更新渠道。</p>
    </td>
  </tr>
</table>

---

## 主要功能

- **13 种界面语言**：支持简体中文、繁體中文、English、Français、日本語、한국어、Deutsch、Español、Русский、Tiếng Việt、Português (BR)、Türkçe 与 ไทย，覆盖侧栏、菜单、弹窗、设置与 Swarm 面板，不改动聊天正文与代码块；支持本地 `custom-i18n.json` 自定义词典热重载。
- **上下文、速度与额度指示**：输入框旁可查看上下文分类拆解、缓存复用比例与压缩次数，查看速度码表、近期吞吐与缓存命中双曲线及首字耗时，并可选显示 `5 小时 + 周限额` 同心双环指示器与外框光环。
- **本地用量统计与多设备汇总**：左侧栏提供 `Powertools` 管理页（也可从标题栏快捷浮窗打开），汇总桌面端与 `agy` CLI 用量，支持 16 种显示币种实时汇率与中文 `万/亿` 单位；可选通过共享目录或 SSH 汇总多台设备的统计数据，不同步聊天正文。
- **排版、检索与右侧概览**：支持紧凑排版、用户消息气泡着色、本地字体字重与自定义 CSS；扩展原生搜索以匹配历史对话正文、代码块和终端命令；右侧概览解析任务步骤、展示进度条、子智能体状态与当前额度，并在后台会话完成时显示任务栏未读计数。
- **会话操作与输入辅助**：支持从任意历史回复分支新会话、原位编辑已发消息、导出对话为 Markdown、文件右键「打开方式 >」（支持跳转行号）、拖拽文件夹创建项目，以及大文件自动转原生文件引用、长文本粘贴转 `.txt` 附件（默认关闭）。
- **多账号切换与免 TUN 代理（默认关闭）**：基于 Windows 凭据管理器、macOS 钥匙串或 Linux Secret Service 本地隔离多个 Google 账号，支持耗尽自动切号与仅显示 Gemini 双槽位视图；独立代理支持 HTTP / SOCKS5、自动探测本机端口、连通性检查与强制 HTTP/1.1。
- **SSH 远端与 WSL2 适配**：在桌面端连接 SSH 远端窗口时直接读取远端会话与用量，不需要在服务器安装插件；Windows + WSL2 环境下自动处理跨系统连接、凭据隔离与重启。
- **实验性 AI 与子智能体（默认关闭）**：在设置页「高级功能」中提供思维过程翻译（内置免登录免费翻译或自定义 AI 模型）、新会话标题自动翻译、输入框 `Tab` 意图预测、四协议自定义供应商（OpenAI、OpenAI Responses、Anthropic、Gemini），以及将本地代码库任务委派给本机 Codex 或自定义模型的外部子智能体。

---

## 稳定版与测试版

Powertools 提供 **稳定版（Stable）** 与 **测试版（Beta）** 两条更新渠道，两者共用同一份本地配置与历史数据。

| 对比项 | 稳定版（Stable） | 测试版（Beta） |
| --- | --- | --- |
| 当前版本线 | `v2.19.x` | `v2.20.0-beta.x` |
| 默认状态 | 新安装默认使用 | 需在设置中手动切换 |
| 更新节奏 | 较稳健，合入已验证的修复与客户端适配 | 较频繁，优先发布正在打磨的新特性 |
| 适用场景 | 日常主力使用，看重界面与行为稳定 | 想提前体验新功能并反馈问题 |

### 如何切换渠道

1. 打开 **Powertools -> 设置**，滚动到任意设置页底部的 **关于** 区域（例如 **系统与维护** 或 **账号与网络** 页底部）。
2. 将 **更新渠道** 切换为 **测试版 (Beta)** 或 **稳定版 (Stable)**，然后点击 **检查更新** 即可安装对应版本。
3. 从测试版切回稳定版时**不会强制降级**，客户端会保留当前版本，待更高版本号的稳定版发布后自动汇合。切换渠道不影响个人设置、已保存账号与本地用量记录。

### 当前 v2.20 Beta 独有功能

以下功能目前仅在 `v2.20.0-beta.x` 测试版提供，稳定版将在验证成熟后逐步合并：

- **工作区与离线预览**：输入框顶部 Git 状态与分支切换栏（查看当前目录、搜索并切换本地分支、识别其他 Worktree 占用，默认关闭）；离线 Office 文档预览（`.xlsx` / `.csv` / `.tsv` / `.docx`，默认关闭）；内置浏览器本地 HTML 文件预览（默认关闭）。
- **AI 辅助与外部子智能体**：外部子智能体新增本机 **Claude Code CLI** 后端；统一的多列供应商、模型与思考级别选择器；输入框提示词增强（默认 `Alt+Shift+E`，支持自定义快捷键原位改写与还原，默认关闭）；翻译支持独立目标语言和自定义侧栏标题翻译提示词。
- **额度规划与来源扩展**：周限额 7 天匀速节奏规划与参考刻度线；账号额度本地离线快照、备注与点击弹出消耗曲线；扩展外部用量来源管理（支持单独开关 `agy` CLI 合并、接入本机 T3 Code / Orca Antigravity ACP 记录、可选计入安全预检模型消耗）；在会话统计、子智能体卡片与请求记录中标注实际返回模型与路由变体状态。
- **主题、同步与细节开关**：多主题自定义 CSS 管理器（内置默认、暖纸书卷、莫兰迪矿物、像素三玩偶 4 套预设，支持独立 `.css` 与一键还原预设）；WebDAV 非敏感配置同步（设置、CSS 主题、自定义词典与账号备注，不同步密钥）；macOS 动画帧率上限（15 至 60 FPS）；侧栏标题创建日期前缀、主对话思考块默认展开、MCP 工具卡片自动收起；设置页内置社区伴生扩展目录与本地检测。

---

## 没什么用的功能（但很帅）

<p align="center">
  <img src="docs/images/card-border-beam.webp" alt="工作时输入框流光预览" width="100%" />
</p>

<p align="center">
  <img src="docs/images/card-sidebar-beam.webp" alt="侧栏运行中会话流光预览" width="100%" />
</p>

<p align="center">
  <img src="docs/images/card-progress-orb.webp" alt="右侧任务进度 3D 粒子球形态预览" width="100%" />
</p>

- **工作时输入框流光（默认关闭）**：基于轻量 WebGL 着色器，在 Agent 执行任务时沿输入框边框旋转显示，空闲后自动淡出并停止渲染；提供 6 套配色与 `0.25x - 2.0x` 速度调节。
- **侧栏运行中会话流光（默认关闭）**：围绕侧栏正在运行的会话显示边框动效，支持「底部扫光」「内发光脉冲」「外光晕脉冲」3 种样式，等待审批时切换为琥珀色。
- **3D 任务进度粒子球（可单独关闭）**：在右侧概览「任务进度」中按执行阶段实时变形切换 5 种 3D 粒子形态（思考推演、检索查阅、工具执行、生成回复、协作连接），窗口失焦或隐藏时自动暂停以减少资源占用；可在设置页「统计与增强」单独关闭 3D 状态球，仅保留文字清单与点阵进度条。

---

## 安装与卸载

> 环境要求：先安装并启动过一次 Antigravity。优先使用本机 Node.js `>= 22.13`，未安装时自动使用客户端自带的 `agy-node`，不需要 `npm install` 或管理员权限。

### 方式一：发给 Agent 自动安装（推荐）

将下面这段提示发给 Antigravity 或其他可执行本地命令的 Agent：

> 请帮我安装 Agy Powertools：https://github.com/csszyft/agy-powertools 。先阅读 README 和 docs/INSTALL_AGENT.md，使用项目提供的统一安装器，优先使用已有 Node.js 或 Antigravity 自带运行环境。保留其他插件、账户设置和聊天记录，不要强制退出当前客户端。安装后核对版本并告诉我结果；需要重启时最后提醒我。

详细步骤见 [Agent 安装指南](docs/INSTALL_AGENT.md)。

### 方式二：命令行安装

从 [Releases](https://github.com/csszyft/agy-powertools/releases) 下载最新 ZIP 解压（或克隆仓库），在项目目录运行：

```powershell
# Windows (PowerShell)
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

```sh
# macOS / Linux / WSL2
sh ./install.sh
```

覆盖安装会保留已有设置，不会强制退出客户端。重启 Antigravity 后，左侧栏出现 **Powertools** 即可使用。macOS 正常打开原版客户端若未检测到调试端口，插件会自动带参数重启一次，也可在设置页「系统与维护」生成 `~/Applications/Antigravity (Powertools).app` 直启启动器（因 macOS 按 Bundle ID 关联 Dock 图标，固定启动器后原版应用会另占一个运行图标；不需要时可在设置页点击「删除启动图标」或直接移入废纸篓）。

### 更新与卸载

- **应用内更新**：前往 **Powertools -> 设置 -> 关于 -> 检查更新**，点击 **立即更新**；安装包经过 SHA-256 校验，启动异常会自动回滚旧版。
- **卸载**：运行 `powershell -NoProfile -ExecutionPolicy Bypass -File .\uninstall.ps1`（Windows）或 `sh ./uninstall.sh`（macOS / Linux / WSL2）。末尾加 `--keep-settings` 可保留个人配置。卸载不会影响原有聊天记录、账号和其他插件。

---

## 配置说明

所有选项在 **Powertools -> 设置** 的 6 个分类页签中实时生效，支持跨组搜索、按分组恢复默认、导出或导入配置。

<details>
<summary><strong>展开查看全部设置项、环境变量与数据目录</strong></summary>

### 常规与外观

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| 启用 Powertools | 开启 | 插件总开关，关闭后暂停界面增强并保留设置 |
| 语言 | 跟随系统 | 支持 13 种界面语言 |
| 本地字体与字重 | 跟随客户端 | 搜索本地字体并设置界面与代码字体及字重，内置终端保持默认 |
| 紧凑排版 | 开启 | 收紧聊天行高、段落间距与工具行高，保留客户端字号 |
| 用户消息气泡着色 | 关闭 | 为用户消息添加底色与细边框，支持强调色、5 套预设、自定义颜色与混合强度 |
| 自定义样式 (CSS) | 关闭 | 支持本地 `custom.css` 热重载；Beta 提供多主题管理与 4 套内置预设 |
| 标题栏快捷概览 | 关闭 | 在窗口右上角显示快捷浮窗入口，不离开当前对话即可查看面板 |

### 动效与侧栏

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| 动画帧率 (Beta) | 跟随屏幕 | macOS 端可选 15 / 24 / 30 / 45 / 60 FPS 上限以控制状态动效与 3D 小球帧率 |
| 工作时输入框流光 | 关闭 | 工作时沿输入框边框显示流光，支持 6 套配色与速度调节 |
| 输入框额度光环 | 关闭 | 沿输入框外框显示当前模型剩余额度，可选周期与配色风格 |
| 侧栏运行中会话流光 | 关闭 | 运行中侧栏会话显示扫光或脉冲边框，等待审批时切换琥珀色 |
| 侧栏标题显示创建日期 (Beta) | 关闭 | 在侧栏标题前显示轻量 `MM-DD` 创建日期，不修改原始标题 |
| 侧栏进行中会话监控分组 | 关闭 | 在侧栏顶部集中显示运行中会话、子任务与等待审批条目，空闲自动隐藏 |
| 项目默认显示会话数 | `默认 (6)` | 控制侧栏每个项目默认展示条数（`默认 (6)` / `1-10` / `全部展开`） |
| 任务栏未读提醒 | 开启 | 后台对话完成时在窗口标题前显示 `(N)` 未读数 |
| 始终显示会话目录 / 保持概览 | 开启 | 多轮对话左侧常驻轮次目录，切会话保留右侧概览展开状态 |
| 窄窗口固定概览面板 | 关闭 | 窗口缩窄时保持右侧概览侧停，也可通过概览顶栏图钉切换 |
| 输入框工作树与分支提示 (Beta) | 关闭 | 在输入框上方显示当前项目路径与 Git 分支胶囊，点击搜索切换本地分支 |

### 统计与增强

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| 合并统计其他来源用量 | CLI 开启 / 其余关闭 | 合并 `agy` CLI 用量；Beta 支持独立开关 CLI、接入本机 T3 Code / Orca ACP 与安全预检模型 |
| 费用口径 / 计数单位 / 显示币种 | 标准价 / `K/M/B` / `USD` | 支持国际或中文 `万/亿` 单位以及 16 种币种实时汇率显示 |
| 上下文圆环 / 速度与统计 | 开启 | 输入框旁显示上下文拆解与速度码表，支持语义彩色、静谧灰与仅图标模式 |
| 输入框额度指示器 | 关闭 | 在上下文圆环旁显示 `自动`、`5 小时`、`周限额` 或 `5 小时 + 周限额` 双环 |
| 任务进度 / 概览显示额度 | 开启 / 关闭 | 右侧概览显示 3D 状态球（可单独关闭）、点阵进度条、步骤清单与账号 / Codex 额度 |
| 子智能体统计 / 每轮用时 / 底栏统计 | 开启 / 开启 / 关闭 | 展示子智能体用量、回复顶部用时（点击展开工具）与单轮底栏统计 |
| 阶段汇报 / 并行检索与读取 | 关闭 / 关闭 | 工作时汇报简短进展并在完成后折叠；可选提示模型同轮合并搜索和读取 |
| 主对话思考块默认展开 (Beta) | 关闭 | 主对话思考块在生成与完成后保持展开，尊重手动折叠 |
| MCP 工具卡片自动收起 (Beta) | 关闭 | 原生 MCP 工具卡片完成后（或默认）自动收起，保护运行中、等待审批与出错卡片 |
| 原生搜索全文检索 | 开启 | 在原生搜索弹窗中同步检索对话正文、代码块与终端命令 |
| 分支 / 编辑 / 导出 / 文件右键 | 开启 | 会话分支、原位编辑、导出 Markdown、右键「打开方式 >」与粘贴 `ssh` 命令 |
| 粘贴长文本自动转为附件 | 关闭 | 粘贴超过阈值（`1K-8K` 字符）的纯文本时转为会话私有 `.txt` 附件 |
| Office 文档预览 (Beta) | 关闭 | 离线预览 `.xlsx`、`.csv`、`.tsv` 与 `.docx`（搜索、分页、工作表与大纲） |
| 内置浏览器本地 HTML 预览 (Beta) | 关闭 | 通过本地随机令牌回环地址安全预览本机 `.html` / `.htm` 文件及同目录资源 |
| 拖拽文件夹到侧边栏创建项目 | 开启 | 拖入本地文件夹直接创建或打开项目，可选自动置顶 |

### 账号与网络

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| 启用多账号切换 | 关闭 | 首次开启需确认风险提示；支持侧栏切换器、隐藏 Claude / GPT 额度条与耗尽自动切号 |
| 启用独立代理（免 TUN） | 关闭 | 支持 HTTP / SOCKS5 / HTTPS、自动检测本机代理、连通性测试、强制 HTTP/1.1 与桌面直启 |

### 系统与维护

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| macOS 冷启动自动重启 / 直启图标 | 开启 / 按需 | 无调试端口冷启动时自动带参重启一次，或生成 `~/Applications` 直启图标 |
| 上下文目标（实验性） | `默认` | 可选 `默认`、`256K`、`500K`、`1M`；`默认` 不改动原生设置 |
| 多设备用量同步 | 关闭 | 通过共享目录或 SSH 汇总多设备统计（不同步聊天内容），支持隐私脱敏导出 |
| WebDAV 同步 (Beta) | 关闭 | 同步设置、自定义 CSS 主题、自定义词典与账号非敏感备注，不上传密钥与令牌 |
| 配置迁移与重置 | - | 导出或导入 JSON 配置（不含代理凭据与账号密钥），或恢复默认设置 |
| 更新渠道 | `稳定版 (Stable)` | 在「关于」栏切换稳定版与测试版，切回稳定版不强制降级 |

### 高级功能（Beta）

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| 思维过程翻译 / 步骤摘要翻译 | 关闭 | 翻译思考块与步骤摘要，支持内置免费引擎或自定义 AI 模型、双语对照与独立目标语言 (Beta) |
| 新会话标题自动翻译 | 关闭 | 自动翻译新建会话的外语标题并直接重命名，Beta 支持自定义提示词 |
| 输入框意图预测 | 关闭 | 空闲且输入框为空时在行内提示下一步续写，按 `Tab` 采纳 |
| 输入框提示词增强 (Beta) | 关闭 | 默认 `Alt+Shift+E`（支持自定义快捷键）结合项目上下文原位改写草稿并支持一键还原 |
| 子智能体 (Powertools) | 关闭 | 通过官方 MCP 将本地代码库任务委派给本机 Codex、Claude Code CLI (Beta) 或自定义模型 |
| 自定义供应商与模型选择 | - | 管理 OpenAI、OpenAI Responses、Anthropic 与 Gemini 供应商，统一多列分配各功能模型 |

### 环境变量与文件路径

| 名称 / 路径 | 说明 |
| --- | --- |
| `ANTIGRAVITY_USER_DATA_DIR` | 使用独立客户端配置目录时指定用户数据目录 |
| `ANTIGRAVITY_CLI_DATA_DIR` | 自定义 `agy` CLI 数据目录（默认 `~/.gemini/antigravity-cli`） |
| `ANTIGRAVITY_CDP_PORT_FILE` | 显式指定 `DevToolsActivePort` 路径（兼容 `AGY_BROWSER_ACTIVE_PORT_FILE`） |
| `~/.gemini/config/plugins/agy-powertools/` | 插件程序与运行脚本安装目录 |
| `~/.gemini/antigravity/plugin_data/agy-powertools/` | 个人设置、账号元数据、配额记录与单价缓存目录 |

</details>

---

## 社区伴生扩展

下列扩展由社区作者在独立仓库维护发布，不包含在 Powertools 官方发行包内。它们按约定边界与 Powertools 协同运行，安装方式、兼容范围与问题反馈请以对应仓库为准，使用第三方扩展前请自行评估风险。

- **[agy-supplier-models](https://github.com/holoiallo/agy-supplier-models)**（作者 [`@holoiallo`](https://github.com/holoiallo)，[Releases](https://github.com/holoiallo/agy-supplier-models/releases)）：复用 Powertools 自定义供应商配置，将第三方模型接入原生模型选择器，用于主对话直连、工具调用及与原生模型混用。
- **[agy-colab-panel](https://github.com/cyscjl/agy-colab-panel)**（作者 [`@cyscjl`](https://github.com/cyscjl)，[Releases](https://github.com/cyscjl/agy-colab-panel/releases)）：在原生插件窗口或右侧概览查看 Google Colab 剩余 CU 余额、监控实例 RAM / GPU 占用，支持后台保活与自动排队。

**开发自己的伴生扩展**：详见 [社区伴生插件开发指南](docs/COMPANION_PLUGINS.md)。新插件需遵循 `agy-powertools-mods-<slug>` 目录与 ID 命名规范，与 `agy-powertools` 平级并排安装在 `~/.gemini/config/plugins/` 下（不修改本体文件），为自定义注入根节点添加 `data-agy-ext-root` 标记并只读复用主题 CSS 变量与供应商元数据；完成后可通过 Pull Request 在 `plugins/registry.json` 提交收录申请。

---

## 更新日志

### v2.20.0-beta.21.3

- **切号占用与外部冲突检测（`rt-login v1.3.0`）**：在左下角账号切换浮窗与「账号与额度」页面的隐私眼睛按钮旁新增实时冲突检测盾牌按钮与自动诊断卡片，基于 Windows Restart Manager（`rstrtmgr.dll`）与 `FILE_SHARE_DELETE` 非破坏性句柄探测，精准定位 `app_storage.json`、`credential-user-scope`、`state.vscdb`、`accounts.json`、`oauth_creds.json` 等文件是否被 VS Code / Cursor / Windsurf 插件（及其拉起的外部 `language_server`）、运行中的 `agy` / `gemini` CLI、管理员提权孤儿进程或第三方切号器占用，并支持对 `relaunch-ack.json` 上次切号失败原因进行取证解析。

### v2.20.0-beta.21.2

- **2.39 安全加固与伴生插件升级**：修复 `native-scope` 在打开 DevTools 断点时的误恢复与超时竞态，增强 `00`/`21` 跨版本退场守卫；升级 `rt-login v1.2.1`（支持 `[...]` 单条/多条凭据 JSON 数组与正反向卡密自动识别填入、隐私打码下徽章保持）、`custom-ui v1.2.1`（修复左下角账号弹窗独立配额筛选异步点击拦截）与 `greeting v1.0.3`（停用时即时还原原生问候语）。

### v2.20.0-beta.21.1

- **Antigravity 2.39.0 兼容修复**：新增 CDP IIFE 闭包作用域桥接（`lib/native-scope.mjs`）与 `cloudCodeService` 配额回退，完整恢复 Antigravity `2.39.0` 下全部 36 项原生绑定与 4 项运行时钩子。

### v2.20.0-beta.21

**新功能**
- **subagents** 接入 Antigravity 官方消息通道原生自动唤醒（默认内置，零轮询），新增 `PreToolUse` 宿主归属验证、`external_wait_workers` 多 worker 批次汇总等待、防重复推送与关停抑制，不支持的环境自动平滑回退（#437）
- **usage** 外部 Antigravity ACP 接入升级为统一总开关，自动发现本机 T3 Code、Orca、Zed、OpenCode 等客户端（含进程探测与折叠式自定义目录），支持按来源单独勾选，并只读解析本地登录邮箱自动计入对应 Google 账号额度与跨设备用量同步

**问题修复与优化**
- **ui** 精简「合并统计其他来源用量」为 3 个互斥开关并自动迁移旧版 T3 Code / Orca 配置；彻底移除已由 Antigravity 2.38.0 原生 SQLite FTS5 全文搜索覆盖的重复搜索功能

### v2.20.0-beta.20

**新功能**
- **accounts** 新增账号隐私脱敏开关（**设置 -> 账号与额度**），对侧边栏、切换浮窗、自动切号横幅/提示和概览视图中的邮箱与姓名脱敏；细化 Google AI Ultra 5x / 20x 档位识别（PR #433）
- **subagents** 默认锁定已配置的外部子智能体模型与挡位防止主会话覆写，并在**设置 -> 高级功能 -> 子智能体**新增「允许主会话覆写模型与挡位」开关；统一精简模型选择器中的 `Codex CLI` 与 `Claude Code` 标签（#422）
- **updates** Beta 通道检查更新遭遇 GitHub API `403 / 429` 限流时自动回退至公开的 `releases.atom`（免 GitHub Token），校验资产后再提示更新（#430）

**问题修复与优化**
- **perf** 精简 `/state` 负载并按需懒加载每轮工具详情（PR #425）；优化 capabilities 单次遍历、活动数据库缓存保护与 Boundary 自愈（PR #429）；跳过弹窗 i18n 扫描、保持 compact 解码 V8 快速属性并卸载已关闭的快捷浮窗（PR #423）
- **sidebar** `/btw` 侧边子行接入「已读保留」设置，支持单条清除与「清除已读」统一清理，点击父会话时不再丢失 `/btw` 记录（#442）
- **explorer** Windows、macOS、Linux 文件目录定位改用 Electron 原生 `revealInFilePicker` 通道，避免 PowerShell P/Invoke 误报风险（#427）
- **macos** 修复 macOS 15.2 arm64 多账号切号失败与客户端未自动拉起的问题，改用便携 BSD `ps -axww` 与双层派生重启（#432）
- **ui** 修复 `GeminiSparkleIcon` 在条件返回后调用 `useId` 的 React Error #310（#436）、新手指引页浮动横幅被拖拽区拦截（#441）、侧边栏注入锚点与 `antigravity-pulse` 等插件的共存（#434），以及将提示词优化按钮移出原生主按钮外壳（PR #424）
- **conversations** 修复 `updateConversationAnnotations` 与删除会话等 RPC 传参格式不匹配（#440），延迟锁定临时摘要跳过状态并处理摘要转标题竞态（#438 / PR #439）
- **subagents** 修复外部子智能体实时解码测速（排除 Codex 本地工具耗时，PR #428），并修复直连 API `edit_file` 在 Windows 上保持 CRLF / LF 行尾一致（#435）

### v2.20.0-beta.19

**新功能**
- **context** 新增「单会话上下文切换」开关（**设置 -> 系统与更新 -> 上下文（实验性）**，默认关闭），开启后可在输入框上下文圆环浮窗内按当前会话独立切换 `全局 / 256K / 500K / 1M`，按 `cascadeId` 严格隔离不影响后台 Swarm，下次发消息生效（#417）
- **subagents** 新增伴生子智能体适配器协议 v1（`subagent-adapter.json` 与 NDJSON stdio），支持社区伴生插件将 Cursor CLI、Aider、OpenCode 等本地 Agent 接入子智能体面板与官方 MCP；默认零探测零执行，需在「插件的插件」中显式开启信任后生效，完整开发规范见 `docs/COMPANION_PLUGINS.md`（#406）
- **usage** 新增 Orca ACP 用量来源支持（**设置 -> 概览与用量**，默认关闭只读读取）与 Protobuf field-7 工作区解析，并修复孤立外部归档的来源归因（PR #413）

**问题修复与优化**
- **windows** 加固 Windows 应用内更新器：隐藏后台监控进程即时关闭黑色 `cmd.exe` 窗口，通过双层派生避免被 Antigravity 2.38+ `taskkill /T` 误杀，提前校验 Node >= 22.13 并在候选失败时自动回退（PR #418）
- **settings** 为设置分组的恢复默认按钮常驻同尺寸占位，消除切换开关时恢复按钮显隐引起的整体布局跳动

### v2.20.0-beta.18

**问题修复**
- **overview** 修复 `v2.20.0-beta.17` 概览页与项目用量冷启动时的 React Hooks 顺序崩溃（`#310` 白屏，#412、PR #410、PR #419）
- **subagents** 修复超长 Swarm 对话（>400 子智能体）签名缓存反复驱逐导致的死循环拉取与 Sidecar 缓存抖动（PR #411）
- **accounts** 延迟切号后若目标凭据仍登录到其他账号则自动隔离串号槽位，校验外层邮箱与 JWT 冲突，并将「重新应用」按钮与弹窗明确为「恢复当前账号」（#405）
- **progress** 修复客户端重启后历史对话残留「进行中」状态的问题，阻塞式 `notify_user` 完成后落盘标记为已完成（#389）
- **i18n** 修复中文下 `custom-i18n.json` 无法覆盖内置词条的问题，并优化 `Local Checkout` / `Worktree` / `Diff` 等 Git 术语译文（#409）

**界面与体验优化**
- **sidebar** 对齐侧边栏「未读 / 进行中」分组与 Antigravity 原生侧栏的字体、字色、水平缩进、右侧箭头方向与去边框留白（#416）
- **progress** 任务进度卡片在无任务清单时也默认折叠底部工具调用轨迹，点击可随时展开（PR #415）
- **composer** 移除输入框顶部 Git 分支栏的固定截断宽度，改为与原生一致的 `flex-wrap` 自动换行布局（PR #414）
- **events** 统一请求事件与概览的来源标签为 `App` / `CLI` / `T3 Code` / `权限审核`，避免 `App` 在中文下被误译为「应用」

### v2.20.0-beta.17

**新功能**
- **overview** 模型统计表支持展开路由变体对照子行，点击可按精确变体下钻到请求事件（#392、PR #402）
- **composer** 输入框意图预测新增行内刷新按钮，有建议时紧贴 Tab 右侧点击换一条，空框待机时在右上角低调常驻，输入即隐藏（PR #404）
- **plugins** 伴生扩展目录收录 Antigravity Windows Tray（PR #400）

**问题修复与优化**
- **proxy** 修复 Windows 升级至 Antigravity v2.38 后免 TUN 独立代理失效的问题（#399）
- **ssh** 修复 SSH 远端模式大对话流式期间流量持续偏高及远端配额统计窗口不完整的问题（#398、PR #407）
- **dashboard** 优化大数据量下用量面板的传输体积与请求表筛选速度（#387、PR #401）
- **composer** 意图预测发送上下文前先对密钥脱敏，并按端点与密钥隔离缓存（PR #404）

### v2.20.0-beta.16

**本地化与菜单区分**
- 补齐 Antigravity v2.38 原生分支子菜单（`Fork in Current Folder`、`Fork in New Git Worktree` 及提示文案）的 13 种界面语言翻译。
- 将侧栏右键菜单与回复底栏中的 Powertools 分支入口分别标注为「分支会话 (Powertools)」与「分支到新聊天 (Powertools)」，避免与原生分支入口重名；在设置项说明中补充两者差异（兼容含子智能体会话与自动编号标题）。

**文档与更新说明**
- 在应用内更新日志中补齐泰语文档支持（`docs/README_TH.md`），刷新全部 13 种语言 README 与实机截图，并新增稳定版与测试版说明及社区伴生扩展开发指南入口。

<details>
<summary>查看更早测试版（v2.20.0-beta.1 - v2.20.0-beta.15）</summary>

- **v2.20.0-beta.15**：Windows 在线更新改为静态批处理配合回退机制以减少杀软误报（#382、#396）；修复 Windows 目录占用卸载与「打开方式」调用 Electron 编辑器失效（#394）；优化侧栏标题翻译空闲 CPU（#388）、大体积统计分块传输（#387）与窄屏大纲悬停提示（#390）；新增快捷切号倒计时、隐藏 Claude / GPT 额度条（#393）及 13 语路由变体观测（PR #391）。
- **v2.20.0-beta.14**：默认关闭阶段汇报、并行检索与上下文目标上限（不影响老用户配置）；新增本机 Claude Code CLI 子智能体（PR #372）、输入框 Git 分支栏（PR #380）、T3 Code ACP 用量统计（PR #335）、离线额度快照与消耗曲线（#375）、伴生扩展目录、复制路径与导出 Markdown；补齐 Antigravity v2.37/v2.38 13 语翻译并修复软链接升级回滚与大文件粘贴（#336、PR #343、#367、#373）。
- **v2.20.0-beta.13**：新增 WebDAV 第一阶段非敏感配置同步（基于 PR #331）、统一多列模型与思考级别选择器、可选安全预检用量统计（#332）、自定义标题翻译提示词（PR #329）与首页问候语 13 语本地化（PR #333）；适配 Antigravity v2.38.0 侧栏结构并新增 Sidecar 恢复按钮（#338、#341、#351、#360）。
- **v2.20.0-beta.12**：改进 Windows 热更新进程脱离机制并增加异常中断自动回滚（#319）；优化 Windows 账号凭据异步读取（#318）与 SSH 增量同步流量（#324）；概览新增可选的本机 Codex 额度徽标（#316）；侧栏监控分组支持原生字号、保留已读与 `/btw` 缩进显示（#315、#317、#321）；内置 `pixel-mascots` 自定义主题预设（#322）。
- **v2.20.0-beta.11**：加固多账号身份校验与 macOS 退出后安全切号（PR #300）；侧栏监控分组接入原生右键菜单（PR #302）；外部 Codex 子智能体支持图片参数与临时模式（#307）；改进长对话意图预测（#306）与标题翻译（#304）。
- **v2.20.0-beta.10**：修复深色模式下内置 CSS 主题出现亮色色块的问题（#298）；多账号视图统一对齐实时登录邮箱并标注凭据漂移（PR #296）；新增只读流式断流识别与 90 秒静默提示（#297）；修复 Linux X11 无边框窗口浮层裁切（PR #236）。
- **v2.20.0-beta.9**：周限额新增本地 7 天匀速节奏参考刻度（#285）；新增会话一键导出 Markdown（#282）；提示词增强支持自定义快捷键录制（#292）；外部 Codex 子智能体支持速度档位选择（PR #295）；窄屏保活原生对话大纲（#280）。
- **v2.20.0-beta.8**：升级输入框上下文拆解与会话统计浮窗（子项折叠、首字延迟分位、重试摘要，#264）；概览新增项目/模型联动筛选、一键下钻请求页与双卡分布视图（#275）。
- **v2.20.0-beta.7**：步骤摘要翻译拆分为独立开关（#271）；优化翻译缓存与悬停原文对照（#266 - #270）；优化代理连接池与大文件粘贴（1-32 MiB，PR #265）；改进统计数据异步缓存与多标签页 `/btw` 跟踪。
- **v2.20.0-beta.6**：修复本地窗口在 Office 预览、本地 HTML 预览与提示词增强中的远程误判（PR #251）；自动切号支持选择触发额度分组（#250）；输入框额度光环补充浅色背景轨道（#254）。
- **v2.20.0-beta.5**：优化 Office 预览大表格与文档解析性能（#245）；引入增量日志解析、首字延迟分位统计与多设备家庭组共享额度池选项（#234、#237、PR #239）；修复 Windows 直启与子智能体稳定性问题。
- **v2.20.0-beta.4**：子智能体模型选择升级为三栏思考级别选择器（#228）；新增内置浏览器本地 HTML 预览（#233）、速度浮窗缓存命中率曲线（PR #230）、翻译独立目标语言（PR #221）与 macOS 动画帧率上限（PR #226）。
- **v2.20.0-beta.3**：从文件管理器粘贴超过 20 MB 本地文件自动转原生引用（PR #211）；新增思考块默认展开、MCP 工具卡片自动收起（#218）与侧栏标题创建日期前缀（PR #216）。
- **v2.20.0-beta.2**：请求统计区分 `App` 与 `CLI` 来源（#208）；添加账号新增手动授权码兜底入口（#195）；新增输入框提示词增强（PR #196）与离线 Office 文档预览（PR #164）。
- **v2.20.0-beta.1**：推出多主题自定义 CSS 管理器，内置默认、暖纸书卷与莫兰迪矿物三套预设，支持独立 `.css` 文件与还原预设。

</details>

<details>
<summary>查看历史稳定版本（v2.10.0 - v2.19.5）</summary>

- **v2.19.3 - v2.19.5**：新增泰语至 13 种界面语言并支持 16 种全球币种实时汇率（PR #232）；收紧后台额度轮询策略（#231）；修复 Windows PowerShell 受限模式安装与热更新校验（#210、PR #213）；优化子智能体异步派发与未定价模型统计（#182、#183）。
- **v2.19.0 - v2.19.2**：新增稳定版 / 测试版更新渠道切换、自定义样式编辑器（#184）、新会话标题自动翻译（PR #175）、按项目用量分布、Linux SSH 远端多账号切换（#170）、侧栏「进行中」置顶监控分组与 Windows 桌面直启快捷方式（#168）。
- **v2.18.0**：推出外部子智能体（Powertools），通过官方 MCP 将本地代码库任务委派给本机 OpenAI Codex 或自定义供应商模型，支持停靠侧栏与全屏工作区。
- **v2.17.0 - v2.17.3**：新增思维过程翻译、输入框意图预测与四协议自定义供应商；新增多设备用量同步、代理自动检测、长文本粘贴转附件、双环额度指示器、3D 任务状态球及上下文压缩计价。
- **v2.15.0 - v2.16.14**：重构分层设置页与跨组搜索；合并 `agy` CLI 用量；新增工作时输入框流光、侧栏运行流光、标题栏快捷浮窗、原生搜索全文检索、文件右键动态「打开方式 >」及法/日/韩/德/西/俄/越/葡/土多语言支持。
- **v2.10.0 - v2.14.3**：适配 Antigravity 2.32 - 2.35，陆续加入多账号切换、免 TUN 代理、SSH 远端统计、WSL2 支持、应用内校验更新、会话分支与原位编辑。

</details>

---

## 协议与链接

- **开源协议**：[MIT License](LICENSE)
- **问题反馈**：[GitHub Issues](https://github.com/csszyft/agy-powertools/issues)（提交时请附上操作系统、Antigravity 版本和插件版本）
- **友情链接**：[LINUX DO](https://linux.do/) - 新的理想型社区

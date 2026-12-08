# agy-powertools 自定义补丁

基线：兼容官方 v2.19.0 至 v2.20.0-beta.17。本目录是补丁源，不是插件安装目录。运行需要 Node.js 22.13+；按需通过脚本对插件目录执行预演与应用。

| 模块 | Marker | 插件目标与作用 | 来源 | 退场条件 | 主要锚点 |
|---|---|---|---|---|---|
| `01-post-staging-hook.mjs` | `__AGY_CUSTOM_PATCH_HOOK_V3__` | `lib/lifecycle.mjs`（应用内更新后自动重放自定义补丁） | 本地 | 上游原生支持本地补丁钩子 | `writePackage(payload,stage,{crossVersion})` |
| `02-custom-ui-and-css-loader.mjs` | `__AGY_CUSTOM_UI_LOADER_V1__`、`__AGY_CUSTOM_UI_DISPOSE_V1__`、`__AGY_CUSTOM_DOCUMENT_REFRESH_V1__` | `lib/native-host.mjs`、`lib/native-ui.js`（加载 `custom-ui.js`、自定义脚本、样式与文档刷新） | 本地 | 上游提供脚本热加载与卸载 | `nativeSource`、`themeCssFileStamp`、`dispose` |
| `03-unlimited-output-and-pkg-compat.mjs` | `__AGY_EXT_UNLIMITED_OUTPUT_V1__`、`__AGY_AIP_OMIT_MAX_TOKENS_V1__`、`__AGY_SAFE_PKG_PATH_COMPAT_V1__` | v2.19.1+ 全部自动退场 (`superseded`) | 本地 | 已由原生可选 `maxTokens`、空回复保护与安全路径校验覆盖 | 原生特征检测 |
| `04-manual-compact-cost-and-context.mjs` | `__AGY_MANUAL_COMPACT_V1__` | v2.19.1+ 全部自动退场 (`superseded`) | PR #190 | 已由原生手动 `/compact` 气泡费用与空生成过滤覆盖 | `contextGenerations(` |
| `05-overview-scroll-and-subagent-clear.mjs` | `__AGY_OVERVIEW_SCROLL_CLEAR_V1__` | v2.20.0-beta.7 自动退场；旧版仅保留 `lib/external-agent.mjs` 跨进程锁与并发续跑冲突保护 | PR #185 增强参考 | 上游内置跨进程锁或 `liveStatusDirPath` 目录化状态 | `clearRecentWorkers`、`liveStatusDirPath` |
| `06-subagent-context-window-and-compaction.mjs` | `__AGY_WORKER_CONTEXT_V1__` | `external-agent.mjs` / `codex-bridge.mjs` / `ai-provider.mjs` 自动退场；仅保留 `scripts/external-agent-mcp.mjs` 的 `contextWindow` 参数暴露 | PR #185 增强参考 | 上游 MCP `external_worker_run` 声明 `contextWindow` | `waitOnly:`、`reasoningEffort` |
| `07-legacy-retired.mjs` | 无 | 固定 `superseded` | 本地旧补丁 | v2.19.0 原生配额及 SSH 账号已替代 | 无 |
| `08-windows-silent-relaunch.mjs` | `__AGY_WINDOWS_SILENT_RELAUNCH_V2__` | `lib/launcher.mjs`（Windows 下通过 PowerShell `detached: false` 调用 WMI `ShowWindow=0` 创建无黑窗独立工作进程，依次回退 `explorer-cmd` 与 `node-worker`） | 本地 | 上游原生内置静默 WMI/Node Worker 无窗重启 | `relaunchElectronWithDelay` |
| `09-subagent-limits-and-context.mjs` | `__AGY_WORKER_LIMITS_V1__` | `model-context.mjs`、`external-compaction.mjs`、`external-agent.mjs`、`ai-provider.mjs`、`codex-bridge.mjs`、`native-panels.js`、`scripts/external-agent-mcp.mjs` 与 `lib/long-timeout.mjs`（取消默认步数/总时长上限，支持超长定时与 DeepSeek V4 1M 上下文） | 1670754 增强 | 上游原生放开默认步数与超长预算限制 | `DEFAULT_MAX_STEPS`、`DEFAULT_WORKER_TIMEOUT_MS` |
| `10-subagent-speed-tps.mjs` | `__AGY_WORKER_DECODE_TPS_V1__` | `ai-provider.mjs`、`codex-bridge.mjs`、`external-agent.mjs`（精准扣除首字排队与本地工具执行时间以计算模型解码吞吐） | 1670754 增强 | 上游原生提供纯解码吞吐计时 | `generationDurationMs`、`parseAgentTurnSseStream` |
| `11-subagent-abort-async-wake.mjs` | `__AGY_SUBAGENT_ABORT_WAKE_V1__` | 跨 7 个文件及 `worker-group.mjs`/`worker-job.ps1`/`worker-process-tree.mjs`（新增 `external_worker_abort`、异步 `wakeParentOnFinish` 队列、进程树强杀及 MCP 全局单例下基于 `resolveEffectiveParent` 的子代理可见性修复） | 1670754 增强 + 本地可见性修复 | 上游同时具备独立中止、异步唤醒与父会话可见性回退 | `external_worker_abort`、`wakeParentOnFinish`、`resolveEffectiveParent` |
| `12-external-swarm-fusion.mjs` | `__AGY_EXTERNAL_SWARM_FUSION_V1__` | 跨 6 个文件及 `lib/external-swarm.mjs`/`lib/native-swarm-bridge.js`（外部 Direct-API 与 Codex 子代理无缝融入原生 `/swarm` 留言板、侧栏与蜂群看板 UI，含 4MiB 搜索扩容、活锁/忙时防漏消息/防互 `@` 熔断、会话与 iframe 隔离） | `b834c514` 蜂群融合方案 + 并发加固 | 上游原生支持外部子代理直接接入 `/swarm` 留言板与蜂群界面 | `external_swarm`、`swarmBridgeSource`、`__agyPowertoolsOpenExternalWorker` |
| `13-v238-sidebar-drop-dictation-fix.mjs` | `__AGY_V238_SIDEBAR_DROP_DICTATION_V1__` | 跨 9 个文件（`v2.20.0-beta.14` 下 8 个文件已由上游原生覆盖并自动退场，仅保留 `lib/native-sidebar-monitor.js` 的 `.pt-run-group` 最大宽度约束；旧版继续覆盖 `v2.38.0` 侧栏定位、大文件透传与语音听写 `aicode` 修复） | 本地实机修复 | 上游合并 `v2.38.0` 侧栏定位、`.pt-run-group` 宽度约束、大文件路径引用兼容与语音听写登录态修复 | `resolveSidebarNavSlot`、`isComposerMediaFile`、`clearStandaloneDictationToken` |
| `14-rt-account-import.mjs` | `__AGY_RT_ACCOUNT_IMPORT_V1__` | 跨 15 个文件（纯离线裸 RT / 原生密钥环 JSON / 备份 JSON / 扁平 OAuth JSON 导入与同邮箱更新、非空占位 `access_token` 防登出保障、活跃账号防反向覆盖、`aicode` 语音提示、账号 `RT`/`OAuth` 登录方式胶囊徽章及 10 套语言包） | Issue #345 本地实现 | 上游合并离线 RT 凭据导入与账号登录方式标注 | `writeSavedEnvelope`、`parseRefreshTokenInput`、`importRefreshToken`、`agy-add-account-tab-rt`、`agy-account-login-method` |
| `15-v238-native-menu-and-settings-i18n.mjs` | `__AGY_V238_NATIVE_MENU_I18N_V1__` | 跨 13 个文件（`v2.20.0-beta.14` 下 `native-i18n.js` 与 10 套语言包已由上游原生覆盖并自动退场，仅保留 Electron 原生系统右键菜单 `nativeContextMenu` 递归克隆汉化钩子，严格保持 `Hide snow` / `Open IDE` / `Antigravity` 不翻译） | Issue #349 / PR #350 | 上游合并原生系统右键菜单钩子与 `v2.38.0` 漏翻词条 | `nativeContextMenu`、`installNativeContextMenuHook`、`Hide Seasonal Touches` |
| `16-jwt-vault-and-auth-recovery.mjs` | `__AGY_JWT_VAULT_AND_AUTH_RECOVERY_V1__` | 跨 16 个文件（`v2.20.0-beta.14` 下 `credential-vault.mjs` 与 `ssh-account.mjs` 已由上游 JWT 解析原生覆盖并自动退场，保留外层登录/引导路由、持久化 `lastSwitch` 与 `activeCredentialEmail`、`forceOverridePending` 无阻断还原、未登录页纯手动底部 `AuthScreenAccountBar` 悬浮栏及 10 套语言包，并避免与原生单按钮恢复栏重复挂载） | 本地实机修复 | 上游合并 `id_token` JWT 凭据解析与外层登录页恢复悬浮栏 | `extractJwtEmail`、`sanitizeLastSwitch`、`quarantineFailedTarget`、`AuthScreenAccountBar` |
| `17-stealth-risk-hardening.mjs` | `__AGY_STEALTH_RISK_HARDENING_V1__` | 跨 14 个文件（零上行指纹硬化：熔断 `configureRequest` 中 `stageUpdates`/`efficientIO`/`contextLimit` 对 `CascadeConfig`/`PromptSectionSchema`/`CheckpointConfigSchema` 的上行注入；默认关闭 `stageUpdates` 与 `externalSwarmBridge` 并兼容 `beta.14` 移除 `bundledRules`；保持 `resolve` 永不包裹且 `sendUserCascadeMessage` 仅在手动编辑历史消息瞬时挂钩；设置页新增 `externalSwarmBridge` 总开关与 10 套语言词条） | 本地隐身降险硬化 | 上游彻底移除上行配置注入、非必要常驻发送钩子并提供蜂群桥接独立总开关 | `setExternalSwarmBridge`、`agy-setting-external-swarm-bridge` |
| `18-local-telemetry-reminder.mjs` | `__AGY_LOCAL_TELEMETRY_REMINDER_V1__` | 跨 13 个文件（纯本地零请求遥测未关闭提醒：直接读取内存 Redux `userStatus` 检测当前登录账号是否未关闭遥测收集，未关闭时自动弹出 Toast 并在左下角账号栏徽章、切号弹窗与额度管理页显示醒目提醒及跳转原生设置入口，关闭后实时消失，零额外网络或 RPC 开销） | 本地隐私安全增强 | 上游原生内置本地遥测未关闭提醒徽章 | `telemetryStatus`、`syncLocalTelemetryReminder`、`agy-trigger-telemetry-warning` |
| `19-fast-boot-greeting-fix.mjs` | `__AGY_FAST_BOOT_ATTACH_V2__` | `lib/native-host.mjs`（消除冷启动及系统托盘关窗重开时的 4000ms 轮询盲区，无窗口连接时按 150ms/450ms 自适应快速接入，并将 `boot()` 轮询缩短至 16ms 及注入首帧预同步观察器） | 本地启动体验修复 | 上游内置亚秒级冷启动与托盘重开窗口接入轮询 | `pollAndMigrateComponents`、`setTimeout(boot,100)` |
| `20-crash-and-performance-boost.mjs` | `__AGY_CRASH_AND_PERF_BOOST_V1__` | `native-panels.js`、`native-bindings.js`、`analytics.mjs`、`native-host.mjs`、`native-ui.js`（修复 Issue #412 / PR #410 Overview 冷启动 React #310 崩溃与 Boundary 永久锁死；合入 PR #411 >400 子智能体自驱逐死循环修复；缓存原生符号反射消除万次 eval、目录级 realpath + 单次 lstat 加速 860MB 历史库扫描、双端空闲预热 dashboard 实现秒开面板） | Issue #412 / PR #410 / PR #411 + 本地全链路加速 | 上游合入 #410/#411 并内置符号缓存与预热 | `modelVariantsById`、`__agyResolveNativeBindings`、`usageDashboard`、`Boundary` |

01 至 20 均基于干净源码特征精确判定退场，不靠版本号猜测上游行为。Marker 用来识别本地已安装版本，不等于上游退场证据。

## 使用与验证

```powershell
node apply-custom-patches.mjs --dry-run <pluginDir>
node apply-custom-patches.mjs --apply <pluginDir>
```

预演仅修改临时副本，检查所有本轮改动的 JavaScript 后删除沙箱。`addedFiles` 包含已有且匹配的辅助文件，保证重复应用也可刷新安装回执。不要把任何自定义文件放进官方 `lib/package.mjs` 的 `required` 数组。UI 文案和统计分隔符禁止使用 `U+00B7`。

`custom-ui.js` 和 `custom.css` 位于补丁目录的上一级用户数据目录，不进入发布包。CSS 大小上限 256 KB，脚本上限 512 KB；保存、删除或全局开关变更后通过已有客户端轮询及设置同步生效。样式插入 `agy-custom-css-style`，不会进入设置页表单。

## 失败与并发处理

文件写入失败会回滚该模块的变更。应用内更新遇到补丁 `error` 或异常时，会丢弃暂存树并重建官方包；`skipped` 不写该模块，但会保留其他成功变更并刷新回执。CLI 遇到补丁错误或语法错误时返回非零，不刷新安装回执。

自定义 JS/CSS 或总开关变化时，宿主串行替换各页面的 CDP 新文档脚本注册。在旧版单文件状态快照下，Worker 状态写入、续跑注册和清理共享 `support/worker-status-lock.mjs` 提供的 SQLite 锁；新版则由上游目录级文件锁接管。换版本后应重启旧 worker 宿主或 MCP 服务以加载新逻辑。

## 跳过后快速适配

1. 查看报告 `needsAdaptation` 的 `module`、`file`、`anchor`，对照干净上游。区分缺失、重复与运行错误，不放宽锚点去掩盖实际冲突。
2. 只修改对应 `patches/0X-*.mjs`；每条编辑使用唯一名称和最短的唯一锚点。关联文件全部预检通过才开始写入。辅助文件同名冲突会拒绝覆盖，升级时使用新命名或显式迁移。
3. 对干净目标运行 `--dry-run` ，确认未出现 `skipped`、`error`，再执行 `--apply`。

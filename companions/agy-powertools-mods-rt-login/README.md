# RT Account Login for Powertools (`agy-powertools-mods-rt-login`)

个人自用的本地 Refresh Token 凭据导入与账号同步伴生插件（纯本地运行，零主插件文件修改，不上传公开仓库）。

## 核心特性

1. **零主插件侵入**：独立运行于 `~/.gemini/config/plugins/agy-powertools-mods-rt-login/`，即使直接升级官方原版 `agy-powertools` 也不会丢失 RT 功能或标签记录。
2. **添加账号弹窗双模式与智能批量识别**：在「Powertools -> 账号与额度 -> + 添加账号」弹窗自动挂载「Google 浏览器登录 / RT 凭据导入」切换栏，支持裸 `1//...` Refresh Token、单对象 OAuth JSON、`[...]` 单条/多条凭据 JSON 数组以及含邮箱与 `1//...` 的自由文本自动提取填入，支持 `tags`（如 `ultra`）与等级预识别，提供「仅保存账号 / 批量保存」与「导入并立即切换」。
3. **超长头像自动离屏缩略**：自动将超过 `45 KB` 的超大 Base64 头像缩略为 `96x96` WebP，确保头像、订阅等级（如 `Ultra`）与模型配额正常同步落盘。
4. **手动/延迟切换自动对齐与概览回填**：切换生效后自动清理挂起状态并回填 `account-timeline.json`，确保概览请求次数与 Token 归属完整。
5. **纯本地零风险识别语音权限（`aicode`）与三态分类标签**：
   - 绿色 `RT`：已本地确认具备完整权限（含原生语音输入）；
   - 琥珀色 `RT 无语音`：本地确认未包含 `aicode` 语音权限；
   - 蓝色 `RT`：已保存待首次切入后自动本地识别；
   - 中性 `OAuth`：标准浏览器授权账号。
6. **确认切号时按需检测 JSON 占用与多实例 CLI / 插件冲突**：日常打开账号浮窗或额度页保持静默零打扰；当点击「确认切换」或「导入并立即切换」时，实时通过 Windows Restart Manager (`rstrtmgr.dll`)、`FILE_SHARE_DELETE` 锁探测与进程树分析检测 `app_storage.json`、`credential-user-scope`、`accounts.json` 等文件是否被 VS Code 插件、`agy` CLI、提权进程或第三方切号器占用，自动合并多个同类 CLI / 进程实例文案并在重启前安全暂停提示，同时保留工具栏一键手动诊断按钮。

## 安装与卸载

- Windows 双击 `install-windows.bat`，或终端执行 `node scripts/install.mjs`
- 卸载执行 `node scripts/uninstall.mjs`（默认保留 `plugin_data/agy-powertools-mods-rt-login/state.json`）

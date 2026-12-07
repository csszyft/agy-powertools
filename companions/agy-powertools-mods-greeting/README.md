# Custom Greeting for Powertools (`agy-powertools-mods-greeting`)

独立、通用的 [Agy Powertools](https://github.com/WhiteBr1ck/agy-powertools) 社区伴生插件（Companion Mod），用于自定义 Antigravity 首页问候语中的称呼。

A standalone, shareable companion plugin for [Agy Powertools](https://github.com/WhiteBr1ck/agy-powertools) that lets you customize the honorific / display name in the Antigravity home screen greeting directly from Appearance Settings.

---

## 核心特性 / Highlights

- **默认无侵入（Default Unchanged）**：初次安装后默认 `honorific: ""`（留空不替换），100% 保留原生账户名称展示。
- **外观设置可视化编辑（Appearance Settings UI）**：
  - 自动挂载至 **Powertools -> 设置 -> 常规与外观**（「语言」设置下方），同时兼容右上角快捷概览浮窗设置、设置搜索框检索（搜索 `欢迎` / `称谓` / `阁下` / `greeting`）以及原生 `/settings` 外观页；
  - 输入任意称谓（例如 `阁下`、`舰长`、`指挥官`、`Commander`）点击 **保存** 或按回车即可 **0ms 即时生效**；
  - 点击 **恢复默认**（或清空输入框保存）无需刷新页面，立即无损还原回原生账户名称。
- **冷启动零闪烁（0ms Pre-Boot Replacement）**：配置非空称谓后通过 Browser 级事件驱动 CDP `Page.addScriptToEvaluateOnNewDocument` 抢先注册，客户端重启或新建窗口首帧即显示自定义称谓，不闪现原账户名。
- **升级无损隔离（Update-Proof）**：遵循官方 `COMPANION_PLUGINS.md` 规范，物理独立目录 `~/.gemini/config/plugins/agy-powertools-mods-greeting/` 与独立配置目录 `~/.gemini/antigravity/plugin_data/agy-powertools-mods-greeting/config.json`，升级主插件绝不丢失。

---

## 安装与卸载 / Install & Uninstall

### Windows
1. 解压压缩包到任意文件夹；
2. 双击运行 **`install-windows.bat`**（卸载双击 `uninstall-windows.bat`）。

### macOS / Linux / WSL2
```bash
chmod +x install.sh uninstall.sh
./install.sh
```

---

## 配置文件说明 / Configuration

配置文件位于 `~/.gemini/antigravity/plugin_data/agy-powertools-mods-greeting/config.json`（也可直接在界面外观设置中修改）：

```json
{
  "enabled": true,
  "honorific": ""
}
```

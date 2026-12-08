<div align="center">
  <img src="../assets/logo.svg" width="72" height="72" alt="Agy Powertools Logo" />
  <h1>Agy Powertools</h1>
  <p><strong>Antigravity 2.0 本機增強外掛</strong></p>
  <p>13 種介面語言、上下文與用量統計、多帳號切換、額度估算、免 TUN 代理、多裝置同步、SSH 與 WSL2 支援、第三方模型子代理</p>
  <!-- plugin-badges:start -->
  <p>
    <a href="https://github.com/WhiteBr1ck/agy-powertools/releases"><img src="https://img.shields.io/github/v/release/WhiteBr1ck/agy-powertools?label=Release&color=2563eb" height="20" alt="Release" /></a>
    <a href="https://github.com/WhiteBr1ck/agy-powertools/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/WhiteBr1ck/agy-powertools/ci.yml?label=CI" height="20" alt="CI" /></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/WhiteBr1ck/agy-powertools?label=License&color=16a34a" height="20" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Antigravity-2.33--2.39%2B-0f172a" height="20" alt="Antigravity 2.33-2.39+" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22.13-339933" height="20" alt="Node.js >= 22.13" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20WSL2-475569" height="20" alt="Platform" />
  </p>
  <!-- plugin-badges:end -->
  <p><a href="../README.md">简体中文</a> | <strong>繁體中文</strong> | <a href="../README_EN.md">English</a> | <a href="README_FR.md">Français</a> | <a href="README_JA.md">日本語</a> | <a href="README_KO.md">한국어</a> | <a href="README_DE.md">Deutsch</a> | <a href="README_ES.md">Español</a> | <a href="README_RU.md">Русский</a> | <a href="README_VI.md">Tiếng Việt</a> | <a href="README_PT_BR.md">Português (BR)</a> | <a href="README_TR.md">Türkçe</a> | <a href="README_TH.md">ไทย</a></p>
  <p>
    <a href="#介面預覽">介面預覽</a> |
    <a href="#主要功能">主要功能</a> |
    <a href="#穩定版與測試版">穩定版與測試版</a> |
    <a href="#安裝與解除安裝">安裝與解除安裝</a> |
    <a href="#設定說明">設定說明</a> |
    <a href="#更新日誌">更新日誌</a>
  </p>
</div>

<p align="center">
  <img src="./images/hero-workspace.png" alt="Agy Powertools 使用介面" width="100%" />
</p>

> 透過本機除錯介面掛載於 Antigravity 2.0 內部，唯讀解析本機會話資料庫與日誌檔案，不修改用戶端安裝檔案，也不開啟外部網頁。

---

## 介面預覽

<table>
  <tr>
    <th width="50%">輸入框指標、雙環額度與 Git 列</th>
    <th width="50%">右側任務進度、目前額度與子智能體</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-composer.png" alt="輸入框上下文、會話統計、雙環額度浮動視窗與 Git 分支列" width="100%" />
      <p>在輸入框旁檢視上下文分類拆解、近期速度與快取命中雙曲線、5 小時與週限額狀態（含 7 天勻速參考刻度，Beta），頂部可選顯示目前專案與 Git 分支列（Beta）。</p>
    </td>
    <td>
      <img src="./images/card-overview-panel.png" alt="右側任務進度、目前額度與子智能體" width="100%" />
      <p>在右側概覽中即時展示步驟進度條、完成清單、工具呼叫統計、目前帳號額度以及關聯子智能體清單，支援窄視窗固定。</p>
    </td>
  </tr>
  <tr>
    <th>用量概覽（淺色）</th>
    <th>用量概覽（深色）</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-dashboard-light.png" alt="用量概覽淺色主題" width="100%" />
      <p>預設依本輪週限額週期彙總請求次數、Token、快取命中率、參考費用、活動熱力圖與模型健康狀態，支援依來源與帳號篩選。</p>
    </td>
    <td>
      <img src="./images/card-dashboard-dark.png" alt="用量概覽深色主題" width="100%" />
      <p>跟隨用戶端自動切換淺色與深色主題，檢視各模型的 Token 佔比、費用佔比、快取命中率與首字回應耗時。</p>
    </td>
  </tr>
  <tr>
    <th>請求記錄與來源篩選</th>
    <th>多帳號切換、倒數計時與消耗曲線（預設關閉）</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-requests.png" alt="請求記錄與來源篩選" width="100%" />
      <p>依帳號、來源、模型、會話與結果篩選單次請求，標出短間隔掉快取、上下文壓縮與實際回傳模型變化（Beta）。</p>
    </td>
    <td>
      <img src="./images/card-accounts.png" alt="多帳號切換與額度消耗曲線" width="100%" />
      <p>透過系統憑證管理員在本機儲存並切換多個 Google 帳號，集中檢視 5 小時與週限額、重置倒數計時與本機消耗曲線（Beta）。</p>
    </td>
  </tr>
  <tr>
    <th>分層設定、13 種語言與自訂主題</th>
    <th>帳號選項、免 TUN 獨立代理與更新設定</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-settings.png" alt="分層設定與自訂主題" width="100%" />
      <p>設定項依 6 個分類整理並支援跨組搜尋，提供 13 種介面語言、本機字體與字重、緊湊排版、使用者氣泡著色與多主題自訂 CSS。</p>
    </td>
    <td>
      <img src="./images/card-proxy.png" alt="帳號開關與免 TUN 代理設定" width="100%" />
      <p>單獨為 Antigravity 設定 HTTP 或 SOCKS5 代理（無需全域 TUN），支援自動偵測本機代理、連通性測試以及 Windows 桌面直啟捷徑。</p>
    </td>
  </tr>
  <tr>
    <th>進階功能與外部子智能體（Beta，預設關閉）</th>
    <th>多裝置同步、WebDAV 與更新管道切換</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-ai-assist.png" alt="進階功能與多欄模型選擇器" width="100%" />
      <p>提供思考過程翻譯、標題自動翻譯、輸入框意圖預測、提示詞增強，以及基於官方 MCP 的本機 Codex、Claude Code CLI 與自訂模型子智能體。</p>
    </td>
    <td>
      <img src="./images/card-channels.png" alt="系統同步與更新管道切換" width="100%" />
      <p>支援透過共用資料夾或 SSH 彙總多裝置統計，測試版新增 WebDAV 非敏感設定同步；在「關於」欄隨時切換穩定版與測試版更新管道。</p>
    </td>
  </tr>
</table>

---

## 主要功能

- **13 種介面語言**：支援简体中文、繁體中文、English、Français、日本語、한국어、Deutsch、Español、Русский、Tiếng Việt、Português (BR)、Türkçe 與 ไทย，涵蓋側邊欄、選單、彈窗、設定與 Swarm 面板，不更動聊天正文與程式碼區塊；支援本機 `custom-i18n.json` 自訂詞典熱重載。
- **上下文、速度與額度指示**：輸入框旁可檢視上下文分類拆解、快取複用比例與壓縮次數，檢視速度儀表、近期吞吐量與快取命中雙曲線及首字耗時，並可選顯示 `5 小時 + 週限額` 同心雙環指示器與外框光環。
- **本機用量統計與多裝置彙總**：左側邊欄提供 `Powertools` 管理頁（亦可從標題列快捷浮動視窗開啟），彙總桌面端與 `agy` CLI 用量，支援 16 種顯示幣別即時匯率與中文 `萬/億` 單位；可選透過共用資料夾或 SSH 彙總多台裝置的統計資料，不同步聊天正文。
- **排版、檢索與右側概覽**：支援緊湊排版、使用者訊息氣泡著色、本機字體字重與自訂 CSS；擴充原生搜尋以比對歷史對話正文、程式碼區塊與終端機指令；右側概覽解析任務步驟、顯示進度條、子智能體狀態與目前額度，並在背景會話完成時顯示工作列未讀計數。
- **會話操作與輸入輔助**：支援從任意歷史回覆分支新會話、原位編輯已傳送訊息、匯出對話為 Markdown、檔案右鍵「開啟方式 >」（支援跳轉行號）、拖曳資料夾建立專案，以及大檔案自動轉為原生檔案引用、長文字貼上轉為 `.txt` 附件（預設關閉）。
- **多帳號切換與免 TUN 代理（預設關閉）**：基於 Windows 認證管理員、macOS 鑰匙圈或 Linux Secret Service 在本機隔離多個 Google 帳號，支援耗盡自動切號與僅顯示 Gemini 雙槽位檢視；獨立代理支援 HTTP / SOCKS5、自動偵測本機連接埠、連通性檢查與強制 HTTP/1.1。
- **SSH 遠端與 WSL2 適配**：在桌面端連線 SSH 遠端視窗時直接讀取遠端會話與用量，不需要在伺服器安裝外掛；Windows + WSL2 環境下自動處理跨系統連線、憑證隔離與重啟。
- **實驗性 AI 與子智能體（預設關閉）**：在設定頁「進階功能」中提供思考過程翻譯（內建免登入免費翻譯或自訂 AI 模型）、新會話標題自動翻譯、輸入框 `Tab` 意圖預測、四協定自訂供應商（OpenAI、OpenAI Responses、Anthropic、Gemini），以及將本機程式碼庫任務委派給本機 Codex 或自訂模型的外部子智能體。

---

## 穩定版與測試版

Powertools 提供 **穩定版（Stable）** 與 **測試版（Beta）** 兩條更新管道，兩者共用同一份本機設定與歷史資料。

| 對比項 | 穩定版（Stable） | 測試版（Beta） |
| --- | --- | --- |
| 目前版本線 | `v2.20.x` | `v2.21.0-beta.x` |
| 預設狀態 | 新安裝預設使用 | 須在設定中手動切換 |
| 更新節奏 | 較穩健，合併已驗證的修復與用戶端適配 | 較頻繁，優先發布正在打磨的新特性 |
| 適用情境 | 日常主力使用，看重介面與行為穩定 | 想提前體驗新功能並回報問題 |

### 如何切換管道

1. 開啟 **Powertools -> 設定**，捲動到任意設定頁底部的 **關於** 區域（例如 **系統與維護** 或 **帳號與網路** 頁底部）。
2. 將 **更新管道** 切換為 **測試版 (Beta)** 或 **穩定版 (Stable)**，然後點擊 **檢查更新** 即可安裝對應版本。
3. 從測試版切回穩定版時**不會強制降級**，用戶端會保留目前版本，待更高版本號的穩定版發布後自動匯合。切換管道不影響個人設定、已儲存帳號與本機用量記錄。

### v2.20.0 穩定版主要新增功能

以下原 `v2.20.0-beta.x` 測試版功能現已合入 `v2.20.0` 穩定版（後續新特性將在 `v2.21.0-beta.x` 管道優先體驗）：

- **工作區與離線預覽**：輸入框頂部 Git 狀態與分支切換列（檢視目前目錄、搜尋並切換本機分支、識別其他 Worktree 佔用，預設關閉）；離線 Office 文件預覽（`.xlsx` / `.csv` / `.tsv` / `.docx`，預設關閉）；內建瀏覽器本機 HTML 檔案預覽（預設關閉）。
- **AI 輔助與外部子智能體**：外部子智能體新增本機 **Claude Code CLI** 後端；統一的多欄供應商、模型與思考等級選擇器；輸入框提示詞增強（預設 `Alt+Shift+E`，支援自訂快速鍵原位改寫與還原，預設關閉）；翻譯支援獨立目標語言與自訂側邊欄標題翻譯提示詞。
- **額度規劃與來源擴充**：週限額 7 天勻速節奏規劃與參考刻度線；帳號額度本機離線快照、備註與點擊彈出消耗曲線；擴充外部用量來源管理（支援單獨開關 `agy` CLI 合併、接入本機 T3 Code Antigravity ACP 記錄、可選計入安全預檢模型消耗）；在會話統計、子智能體卡片與請求記錄中標註實際回傳模型與路由變體狀態。
- **主題、同步與細節開關**：多主題自訂 CSS 管理器（內建預設、暖紙書卷、莫蘭迪礦物、像素三玩偶 4 套預設，支援獨立 `.css` 與一鍵還原預設）；WebDAV 非敏感設定同步（設定、CSS 主題、自訂詞典與帳號備註，不同步金鑰）；macOS 動畫幀率上限（15 至 60 FPS）；側邊欄標題建立日期前綴、主對話思考塊預設展開、MCP 工具卡片自動收起；設定頁內建社群伴生擴充套件目錄與本機偵測。

---

## 無用但好玩

<p align="center">
  <img src="./images/card-border-beam.webp" alt="工作時輸入框流光預覽" width="100%" />
</p>

<p align="center">
  <img src="./images/card-sidebar-beam.webp" alt="側邊欄執行中會話流光預覽" width="100%" />
</p>

<p align="center">
  <img src="./images/card-progress-orb.webp" alt="右側任務進度 3D 粒子球形態預覽" width="100%" />
</p>

- **工作時輸入框流光（預設關閉）**：基於輕量 WebGL 著色器，在 Agent 執行任務時沿輸入框邊框旋轉顯示，閒置後自動淡出並停止渲染；提供 6 套配色與 `0.25x - 2.0x` 速度調節。
- **側邊欄執行中會話流光（預設關閉）**：圍繞側邊欄正在執行的會話顯示邊框動效，支援「底部掃光」「內發光脈衝」「外光暈脈衝」3 種樣式，等待審批時切換為琥珀色。
- **3D 任務進度粒子球（可單獨關閉）**：在右側概覽「任務進度」中依執行階段即時變形切換 5 種 3D 粒子形態（思考推演、檢索查閱、工具執行、產生回覆、協作連線），視窗失焦或隱藏時自動暫停以減少資源佔用；可在設定頁「統計與增強」單獨關閉 3D 狀態球，僅保留文字清單與點陣進度條。

---

## 安裝與解除安裝

> 環境需求：先安裝並啟動過一次 Antigravity。優先使用本機 Node.js `>= 22.13`，未安裝時自動使用用戶端內建的 `agy-node`，不需要 `npm install` 或系統管理員權限。

### 方式一：交給 Agent 自動安裝（推薦）

將下面這段提示傳送給 Antigravity 或其他可執行本機指令的 Agent：

> 請幫我安裝 Agy Powertools：https://github.com/WhiteBr1ck/agy-powertools 。先閱讀 README 和 docs/INSTALL_AGENT.md，使用專案提供的統一安裝程式，優先使用已有 Node.js 或 Antigravity 內建執行環境。保留其他外掛、帳號設定和聊天記錄，不要強制關閉目前用戶端。安裝後核對版本並告訴我結果；需要重啟時最後提醒我。

詳細步驟見 [Agent 安裝指南](INSTALL_AGENT.md)。

### 方式二：命令列安裝

從 [Releases](https://github.com/WhiteBr1ck/agy-powertools/releases) 下載最新 ZIP 解壓縮（或複製儲存庫），在專案目錄執行：

```powershell
# Windows (PowerShell)
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

```sh
# macOS / Linux / WSL2
sh ./install.sh
```

覆蓋安裝會保留既有設定，不會強制關閉用戶端。重啟 Antigravity 後，左側邊欄出現 **Powertools** 即可使用。macOS 正常開啟原版用戶端若未偵測到除錯連接埠，外掛會自動帶參數重啟一次，也可在設定頁「系統與維護」產生 `~/Applications/Antigravity (Powertools).app` 直啟啟動器（因 macOS 依 Bundle ID 關聯 Dock 圖示，固定啟動器後原版應用會另佔一個執行圖示；不需要時可在設定頁點擊「刪除啟動圖示」或直接移至垃圾桶）。

### 更新與解除安裝

- **應用內更新**：前往 **Powertools -> 設定 -> 關於 -> 檢查更新**，點擊 **立即更新**；安裝套件經過 SHA-256 校驗，啟動異常會自動回滾舊版。
- **解除安裝**：執行 `powershell -NoProfile -ExecutionPolicy Bypass -File .\uninstall.ps1`（Windows）或 `sh ./uninstall.sh`（macOS / Linux / WSL2）。末尾加 `--keep-settings` 可保留個人設定。解除安裝不會影響原有聊天記錄、帳號與其他外掛。

---

## 設定說明

所有選項在 **Powertools -> 設定** 的 6 個分類分頁中即時生效，支援跨組搜尋、依分組恢復預設、匯出或匯入設定。

<details>
<summary><strong>展開檢視全部設定項、環境變數與資料目錄</strong></summary>

### 常規與外觀

| 設定項 | 預設值 | 說明 |
| --- | --- | --- |
| 啟用 Powertools | 開啟 | 外掛總開關，關閉後暫停介面增強並保留設定 |
| 語言 | 跟隨系統 | 支援 13 種介面語言 |
| 本機字體與字重 | 跟隨用戶端 | 搜尋本機字體並設定介面與程式碼字體及字重，內建終端機保持預設 |
| 緊湊排版 | 開啟 | 收緊聊天行高、段落間距與工具列高，保留用戶端字號 |
| 使用者訊息氣泡著色 | 關閉 | 為使用者訊息加上底色與細邊框，支援強調色、5 套預設、自訂顏色與混合強度 |
| 自訂樣式 (CSS) | 關閉 | 支援本機 `custom.css` 熱重載；Beta 提供多主題管理與 4 套內建預設 |
| 標題列快捷概覽 | 關閉 | 在視窗右上角顯示快捷浮動視窗入口，不離開目前對話即可檢視面板 |

### 動效與側邊欄

| 設定項 | 預設值 | 說明 |
| --- | --- | --- |
| 動畫幀率 (Beta) | 跟隨螢幕 | macOS 端可選 15 / 24 / 30 / 45 / 60 FPS 上限以控制狀態動效與 3D 小球幀率 |
| 工作時輸入框流光 | 關閉 | 工作時沿輸入框邊框顯示流光，支援 6 套配色與速度調節 |
| 輸入框額度光環 | 關閉 | 沿輸入框外框顯示目前模型剩餘額度，可選週期與配色風格 |
| 側邊欄執行中會話流光 | 關閉 | 執行中側邊欄會話顯示掃光或脈衝邊框，等待審批時切換琥珀色 |
| 側邊欄標題顯示建立日期 (Beta) | 關閉 | 在側邊欄標題前顯示輕量 `MM-DD` 建立日期，不修改原始標題 |
| 側邊欄進行中會話監控分組 | 關閉 | 在側邊欄頂部集中顯示執行中會話、子任務與等待審批項目，閒置自動隱藏 |
| 專案預設顯示會話數 | `預設 (6)` | 控制側邊欄每個專案預設顯示條數（`預設 (6)` / `1-10` / `全部展開`） |
| 工作列未讀提醒 | 開啟 | 背景對話完成時在視窗標題前顯示 `(N)` 未讀數 |
| 始終顯示會話目錄 / 保持概覽 | 開啟 | 多輪對話左側常駐輪次目錄，切換會話保留右側概覽展開狀態 |
| 窄視窗固定概覽面板 | 關閉 | 視窗縮窄時保持右側概覽側停，也可透過概覽頂列圖釘切換 |
| 輸入框工作樹與分支提示 (Beta) | 關閉 | 在輸入框上方顯示目前專案路徑與 Git 分支膠囊，點擊搜尋切換本機分支 |

### 統計與增強

| 設定項 | 預設值 | 說明 |
| --- | --- | --- |
| 合併統計其他來源用量 | CLI 開啟 / 其餘關閉 | 合併 `agy` CLI 用量；Beta 支援獨立開關 CLI、接入本機 T3 Code ACP 與安全預檢模型 |
| 費用口徑 / 計數單位 / 顯示幣別 | 標準價 / `K/M/B` / `USD` | 支援國際或中文 `萬/億` 單位以及 16 種幣別即時匯率顯示 |
| 上下文圓環 / 速度與統計 | 開啟 | 輸入框旁顯示上下文拆解與速度儀表，支援語意彩色、靜謐灰與僅圖示模式 |
| 輸入框額度指示器 | 關閉 | 在上下文圓環旁顯示 `自動`、`5 小時`、`週限額` 或 `5 小時 + 週限額` 雙環 |
| 任務進度 / 概覽顯示額度 | 開啟 / 關閉 | 右側概覽顯示 3D 狀態球（可單獨關閉）、點陣進度條、步驟清單與帳號 / Codex 額度 |
| 子智能體統計 / 每輪耗時 / 底列統計 | 開啟 / 開啟 / 關閉 | 顯示子智能體用量、回覆頂部耗時（點擊展開工具）與單輪底列統計 |
| 階段回報 / 並行檢索與讀取 | 關閉 / 關閉 | 工作時回報簡短進展並在完成後摺疊；可選提示模型同輪合併搜尋和讀取 |
| 主對話思考塊預設展開 (Beta) | 關閉 | 主對話思考塊在產生與完成後保持展開，尊重手動摺疊 |
| MCP 工具卡片自動收起 (Beta) | 關閉 | 原生 MCP 工具卡片完成後（或預設）自動收起，保護執行中、等待審批與出錯卡片 |
| 原生搜尋全文檢索 | 開啟 | 在原生搜尋彈窗中同步檢索對話正文、程式碼區塊與終端機指令 |
| 分支 / 編輯 / 匯出 / 檔案右鍵 | 開啟 | 會話分支、原位編輯、匯出 Markdown、右鍵「開啟方式 >」與貼上 `ssh` 指令 |
| 貼上長文字自動轉為附件 | 關閉 | 貼上超過閾值（`1K-8K` 字元）的純文字時轉為會話私有 `.txt` 附件 |
| Office 文件預覽 (Beta) | 關閉 | 離線預覽 `.xlsx`、`.csv`、`.tsv` 與 `.docx`（搜尋、分頁、工作表與大綱） |
| 內建瀏覽器本機 HTML 預覽 (Beta) | 關閉 | 透過本機隨機權杖回環位址安全預覽本機 `.html` / `.htm` 檔案及同目錄資源 |
| 拖曳資料夾到側邊欄建立專案 | 開啟 | 拖入本機資料夾直接建立或開啟專案，可選自動置頂 |

### 帳號與網路

| 設定項 | 預設值 | 說明 |
| --- | --- | --- |
| 啟用多帳號切換 | 關閉 | 首次開啟須確認風險提示；支援側邊欄切換器、隱藏 Claude / GPT 額度條與耗盡自動切號 |
| 啟用獨立代理（免 TUN） | 關閉 | 支援 HTTP / SOCKS5 / HTTPS、自動偵測本機代理、連通性測試、強制 HTTP/1.1 與桌面直啟 |

### 系統與維護

| 設定項 | 預設值 | 說明 |
| --- | --- | --- |
| macOS 冷啟動自動重啟 / 直啟圖示 | 開啟 / 按需 | 無除錯連接埠冷啟動時自動帶參數重啟一次，或產生 `~/Applications` 直啟圖示 |
| 上下文目標（實驗性） | `預設` | 可選 `預設`、`256K`、`500K`、`1M`；`預設` 不更動原生設定 |
| 多裝置用量同步 | 關閉 | 透過共用資料夾或 SSH 彙總多裝置統計（不同步聊天內容），支援隱私脫敏匯出 |
| WebDAV 同步 (Beta) | 關閉 | 同步設定、自訂 CSS 主題、自訂詞典與帳號非敏感備註，不上傳金鑰與權杖 |
| 設定遷移與重設 | - | 匯出或匯入 JSON 設定（不含代理憑證與帳號金鑰），或恢復預設設定 |
| 更新管道 | `穩定版 (Stable)` | 在「關於」欄切換穩定版與測試版，切回穩定版不強制降級 |

### 進階功能（Beta）

| 設定項 | 預設值 | 說明 |
| --- | --- | --- |
| 思考過程翻譯 / 步驟摘要翻譯 | 關閉 | 翻譯思考塊與步驟摘要，支援內建免費引擎或自訂 AI 模型、雙語對照與獨立目標語言 (Beta) |
| 新會話標題自動翻譯 | 關閉 | 自動翻譯新建會話的外語標題並直接重新命名，Beta 支援自訂提示詞 |
| 輸入框意圖預測 | 關閉 | 閒置且輸入框為空時在行內提示下一步續寫，按 `Tab` 採納 |
| 輸入框提示詞增強 (Beta) | 關閉 | 預設 `Alt+Shift+E`（支援自訂快速鍵）結合專案上下文原位改寫草稿並支援一鍵還原 |
| 子智能體 (Powertools) | 關閉 | 透過官方 MCP 將本機程式碼庫任務委派給本機 Codex、Claude Code CLI (Beta) 或自訂模型 |
| 自訂供應商與模型選擇 | - | 管理 OpenAI、OpenAI Responses、Anthropic 與 Gemini 供應商，統一多欄指派各功能模型 |

### 環境變數與檔案路徑

| 名稱 / 路徑 | 說明 |
| --- | --- |
| `ANTIGRAVITY_USER_DATA_DIR` | 使用獨立用戶端設定目錄時指定使用者資料目錄 |
| `ANTIGRAVITY_CLI_DATA_DIR` | 自訂 `agy` CLI 資料目錄（預設 `~/.gemini/antigravity-cli`） |
| `ANTIGRAVITY_CDP_PORT_FILE` | 明確指定 `DevToolsActivePort` 路徑（相容 `AGY_BROWSER_ACTIVE_PORT_FILE`） |
| `~/.gemini/config/plugins/agy-powertools/` | 外掛程式與執行腳本安裝目錄 |
| `~/.gemini/antigravity/plugin_data/agy-powertools/` | 個人設定、帳號中繼資料、配額記錄與單價快取目錄 |

</details>

---

## 社群伴生擴充套件

下列擴充套件由社群作者在獨立儲存庫維護發布，不包含在 Powertools 官方發行套件內。它們依約定邊界與 Powertools 協同運作，安裝方式、相容範圍與問題回報請以對應儲存庫為準，使用第三方擴充套件前請自行評估風險。

- **[agy-supplier-models](https://github.com/holoiallo/agy-supplier-models)**（作者 [`@holoiallo`](https://github.com/holoiallo)，[Releases](https://github.com/holoiallo/agy-supplier-models/releases)）：複用 Powertools 自訂供應商設定，將第三方模型接入原生模型選擇器，用於主對話直連、工具呼叫及與原生模型混用。
- **[agy-colab-panel](https://github.com/cyscjl/agy-colab-panel)**（作者 [`@cyscjl`](https://github.com/cyscjl)，[Releases](https://github.com/cyscjl/agy-colab-panel/releases)）：在原生外掛視窗或右側概覽檢視 Google Colab 剩餘 CU 餘額、監控執行個體 RAM / GPU 佔用，支援背景保活與自動排隊。
- **[agy-powertools-mods-windows-tray](https://github.com/Arcueid77/agy-powertools-mods-windows-tray)**（作者 [`@Arcueid77`](https://github.com/Arcueid77)，[Releases](https://github.com/Arcueid77/agy-powertools-mods-windows-tray/releases)）：Windows x64 系統列助手，按需將最小化的 Antigravity 視窗隱藏至系統列並一鍵還原原視窗。
- **[agy-powertools-mods-agent-commander](https://github.com/buguoshixc/agent-commander)**（作者 [`@buguoshixc`](https://github.com/buguoshixc)，[Releases](https://github.com/buguoshixc/agent-commander/releases)）：透過標準 ACP/CLI 協定將本機 DSH、Qoder Desktop/CLI、OpenCode、Gemini CLI 等程式碼 Agent 接入 Powertools 子智能體與官方 MCP。

**開發自己的伴生擴充套件**：詳見 [社群伴生外掛開發指南](COMPANION_PLUGINS.md)。新外掛須遵循 `agy-powertools-mods-<slug>` 目錄與 ID 命名規範，與 `agy-powertools` 同層並排安裝於 `~/.gemini/config/plugins/` 下（不修改本體檔案），為自訂注入根節點加上 `data-agy-ext-root` 標記並以唯讀方式複用主題 CSS 變數與供應商中繼資料；完成後可透過 Pull Request 在 `plugins/registry.json` 提交收錄申請。

---

## 更新日誌

### v2.20.0

**新功能**
- **穩定版合併** 合併 `v2.20.0-beta.1` 至 `beta.23` 全部特性：Antigravity 2.39.0 相容與額度同步、本機 Claude Code CLI 子智慧體與原生自動喚醒（#437）、外部 Antigravity ACP 用戶端自動探索與帳號額度歸屬、輸入框 Git 分支列、離線 Office 與本機 HTML 預覽、多主題自訂樣式管理、WebDAV 非敏感設定同步、輸入框提示詞增強、週限額 7 天節奏刻度、模型路由變體對照、帳號隱私遮罩（PR #433）與社群伴生外掛目錄（新增 Agent Commander ACP Bridge，PR #466）
- **i18n** 新增「翻譯 Antigravity 原生介面」獨立開關，關閉後維持原生介面為英文，僅將所選語言套用於 Powertools 自身介面（#470，PR #471）
- **ui** 新增工作時輸入框流光邊框粗細設定（PR #445）
- **subagents** 外部子智慧體結果透傳即時上下文占用資訊（PR #426）

**問題修復**
- **perf** 降低長對話串流輸出時的介面翻譯開銷；原生介面設為英文或關閉翻譯時暫停背景監聽（#452）
- **update** 修復 Windows 中文等非 ASCII 使用者路徑更新失敗（#454，PR #456）及就地備份重新命名偶發占用報錯的問題（#461）
- **subagents** 修復直連 API 推理模型壓縮上下文時觸發長度截斷失敗的問題（#472，PR #473）
- **sidebar** 固定側欄「進行中」分組順序，修復「保留已讀」偶發漏項問題（PR #450）
- **ui** 對齊意圖預測 `[Tab]` 標籤與重新整理圖示基線（PR #451），統一工作階段統計浮窗「實際模型」行字級，並改進含 Markdown 回覆時的上下文比對（#458）
- **sidecar** 狀態日誌補齊時間戳（#453）；停用外掛時不再自動改寫啟動器，並為自動切號補充官方 FAQ 風險說明（#444）
- **ssh** 遠端免密認證失敗時延長重試間隔至 5 分鐘並提供更明確的金鑰設定提示（#463）

<details>
<summary>檢視 v2.20.0 測試版記錄（v2.20.0-beta.1 - v2.20.0-beta.23）</summary>

- **v2.20.0-beta.22 - beta.23**：適配 Antigravity 2.39.0 相容與額度同步；補齊 v2.38+ 起始頁 13 語翻譯（#443）；新增隱藏輸入框語音模式按鈕開關（#447）；修復新建釘選對話標題未自動翻譯（#420、#449）。
- **v2.20.0-beta.20 - beta.21**：子智慧體接入官方原生自動喚醒（#437）與預設鎖定模型/檔位（#422）；外部 Antigravity ACP 自動探索合併統計與帳號額度歸屬；新增帳號隱私遮罩（PR #433）與更新限流回退（#430）；最佳化介面效能、檔案定位與 macOS 切號重啟（#427、#432、#442）。
- **v2.20.0-beta.16 - beta.19**：新增單對話上下文切換（#417）、伴生子智慧體轉接器協定（#406）、Orca ACP 來源（PR #413）、模型統計路由變體對照（#392、PR #402）與意圖預測行內重新整理按鈕（PR #404）；加固 Windows 更新器與免 TUN 代理（#399、PR #418），最佳化側欄樣式、SSH 流量與原生分支選單 13 語區分（#398、#416）。
- **v2.20.0-beta.15**：Windows 線上更新改為靜態批次檔搭配回退機制以減少防毒誤報（#382、#396）；修復 Windows 目錄佔用解除安裝與「開啟方式」呼叫 Electron 編輯器失效（#394）；最佳化側邊欄標題翻譯閒置 CPU（#388）、大體積統計分塊傳輸（#387）與窄螢幕大綱懸停提示（#390）；新增快捷切換倒數計時、隱藏 Claude / GPT 額度條（#393）及 13 語路由變體觀測（PR #391）。
- **v2.20.0-beta.14**：新安裝預設關閉階段回報、並行檢索與上下文目標上限；新增本機 Claude Code CLI 子智慧體（PR #372）、輸入框 Git 分支列（PR #380）、T3 Code ACP 用量統計（PR #335）、離線額度快照與消耗曲線（#375）、伴生擴充目錄、複製路徑與匯出 Markdown；補齊 Antigravity v2.37/v2.38 13 語翻譯並修復符號連結回滾與大檔貼上（#336、PR #343、#367、#373）。
- **v2.20.0-beta.13**：新增 WebDAV 第一階段非敏感設定同步（基於 PR #331）、統一多欄模型與思考等級選擇器、可選安全預檢用量統計（#332）、自訂標題翻譯提示詞（PR #329）與首頁問候語 13 語在地化（PR #333）；適配 Antigravity v2.38.0 側邊欄結構並新增 Sidecar 復原按鈕（#338、#341、#351、#360）。
- **v2.20.0-beta.12**：改進 Windows 熱更新程序脫離機制並增加異常中斷自動回滾（#319）；最佳化 Windows 帳號憑證非同步讀取（#318）與 SSH 增量同步流量（#324）；概覽新增可選的本機 Codex 額度徽章（#316）；側邊欄監控分組支援原生字號、保留已讀與 `/btw` 縮排顯示（#315、#317、#321）；內建 `pixel-mascots` 自訂主題預設（#322）。
- **v2.20.0-beta.11**：加固多帳號身分校驗與 macOS 退出後安全切號（PR #300）；側邊欄監控分組接入原生右鍵選單（PR #302）；外部 Codex 子智能體支援圖片參數與臨時模式（#307）；改進長對話意圖預測（#306）與標題翻譯（#304）。
- **v2.20.0-beta.10**：修正深色模式下內建 CSS 主題出現亮色色塊的問題（#298）；多帳號檢視統一對齊即時登入電子郵件並標註憑證漂移（PR #296）；新增唯讀串流斷流識別與 90 秒靜默提示（#297）；修正 Linux X11 無邊框視窗浮層裁切（PR #236）。
- **v2.20.0-beta.9**：週限額新增本機 7 天勻速節奏參考刻度（#285）；新增會話一鍵匯出 Markdown（#282）；提示詞增強支援自訂快速鍵錄製（#292）；外部 Codex 子智能體支援速度檔位選擇（PR #295）；窄螢幕保活原生對話大綱（#280）。
- **v2.20.0-beta.8**：升級輸入框上下文拆解與會話統計浮動視窗（子項摺疊、首字延遲分位、重試摘要，#264）；概覽新增專案/模型聯動篩選、一鍵下鑽請求頁與雙卡分布檢視（#275）。
- **v2.20.0-beta.7**：步驟摘要翻譯拆分為獨立開關（#271）；最佳化翻譯快取與懸停原文對照（#266 - #270）；最佳化代理連線池與大檔案貼上（1-32 MiB，PR #265）；改進統計資料非同步快取與多分頁 `/btw` 追蹤。
- **v2.20.0-beta.6**：修正本機視窗在 Office 預覽、本機 HTML 預覽與提示詞增強中的遠端誤判（PR #251）；自動切號支援選擇觸發額度分組（#250）；輸入框額度光環補充淺色背景軌道（#254）。
- **v2.20.0-beta.5**：最佳化 Office 預覽大表格與文件解析效能（#245）；引入增量日誌解析、首字延遲分位統計與多裝置家庭群組共用額度池選項（#234、#237、PR #239）；修正 Windows 直啟與子智能體穩定性問題。
- **v2.20.0-beta.4**：子智能體模型選擇升級為三欄思考等級選擇器（#228）；新增內建瀏覽器本機 HTML 預覽（#233）、速度浮動視窗快取命中率曲線（PR #230）、翻譯獨立目標語言（PR #221）與 macOS 動畫幀率上限（PR #226）。
- **v2.20.0-beta.3**：從檔案管理員貼上超過 20 MB 本機檔案自動轉原生引用（PR #211）；新增思考塊預設展開、MCP 工具卡片自動收起（#218）與側邊欄標題建立日期前綴（PR #216）。
- **v2.20.0-beta.2**：請求統計區分 `App` 與 `CLI` 來源（#208）；新增帳號加入手動授權碼備援入口（#195）；新增輸入框提示詞增強（PR #196）與離線 Office 文件預覽（PR #164）。
- **v2.20.0-beta.1**：推出多主題自訂 CSS 管理器，內建預設、暖紙書卷與莫蘭迪礦物三套預設，支援獨立 `.css` 檔案與還原預設。

</details>

<details>
<summary>檢視歷史穩定版本（v2.10.0 - v2.19.5）</summary>

- **v2.19.3 - v2.19.5**：新增泰語至 13 種介面語言並支援 16 種全球幣別即時匯率（PR #232）；收緊背景額度輪詢原則（#231）；修正 Windows PowerShell 受限模式安裝與熱更新校驗（#210、PR #213）；最佳化子智能體非同步派發與未定價模型統計（#182、#183）。
- **v2.19.0 - v2.19.2**：新增穩定版 / 測試版更新管道切換、自訂樣式編輯器（#184）、新會話標題自動翻譯（PR #175）、依專案用量分布、Linux SSH 遠端多帳號切換（#170）、側邊欄「進行中」置頂監控分組與 Windows 桌面直啟捷徑（#168）。
- **v2.18.0**：推出外部子智能體（Powertools），透過官方 MCP 將本機程式碼庫任務委派給本機 OpenAI Codex 或自訂供應商模型，支援停靠側邊欄與全螢幕工作區。
- **v2.17.0 - v2.17.3**：新增思考過程翻譯、輸入框意圖預測與四協定自訂供應商；新增多裝置用量同步、代理自動偵測、長文字貼上轉附件、雙環額度指示器、3D 任務狀態球及上下文壓縮計價。
- **v2.15.0 - v2.16.14**：重構分層設定頁與跨組搜尋；合併 `agy` CLI 用量；新增工作時輸入框流光、側邊欄執行流光、標題列快捷浮動視窗、原生搜尋全文檢索、檔案右鍵動態「開啟方式 >」及法/日/韓/德/西/俄/越/葡/土多語言支援。
- **v2.10.0 - v2.14.3**：適配 Antigravity 2.32 - 2.35，陸續加入多帳號切換、免 TUN 代理、SSH 遠端統計、WSL2 支援、應用內校驗更新、會話分支與原位編輯。

</details>

---

## 授權條款與連結

- **開源授權**：[MIT License](../LICENSE)
- **問題回報**：[GitHub Issues](https://github.com/WhiteBr1ck/agy-powertools/issues)（提交時請附上作業系統、Antigravity 版本與外掛版本）
- **友情連結**：[LINUX DO](https://linux.do/) - 新的理想型社群

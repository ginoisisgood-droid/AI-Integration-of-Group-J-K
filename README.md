# J/K Task 2 · UML Behavioral Diagram Studio

以 M/N 的 State Machine editor 為主程式，使用上方三個分頁編輯 State Machine、Sequence 與 Activity Diagram。Sequence 分頁使用 K 組的 dynamic editor 和單一 LayoutModel，同一份座標驅動畫面、拖曳與 SVG 匯出。

## 在 VS Code 看成果

開啟含有這份 README 和 package.json 的資料夾，點 Terminal → New Terminal，依序執行：

```powershell
npm.cmd ci
npm.cmd run dev
```

按住 Ctrl 點終端機顯示的網址。先點 **Sequence Diagram → Six-Lifeline Editing Demo**，再依下表展示。三個編輯器共享分頁列，各自保留原有的 UML 編輯工具。

| 展示 | 看什麼 |
| --- | --- |
| 初始排列 | 六條生命線排成 A B F E C D。將 A 拉過 B，原訊息仍連到 A。 |
| 訊息與框 | 上下拉動一條箭頭，標籤隨箭頭移動。子框和成員訊息由外層生成框包住。 |
| 存檔 | 點 Save to Browser，再點 Load Preset，確認剛才的位置獲得還原。Save JSON / Open JSON 可跨電腦交換。 |
| 跨圖切換 | 依序點 State Machine Diagram、Activity Diagram、Sequence Diagram。切回 Sequence 後繼續編輯原圖。 |
| UML 外觀 | 選 UML 2.5.1 Full Showcase，比較同步、非同步、reply、found、lost、create、destroy、self，以及 operand 分隔線和 ref。 |

三個分頁可用 **Open JSON** 開啟該類型的存檔，用 **Save JSON** 或 **Ctrl+S** 下載目前分頁的 JSON。Sequence 和 Activity 另有 **Save to Browser**。

## J/K 整合與驗收紀錄

- 老師指定的 [J 組靜態 renderer](https://github.com/Remixfan0912/group_project/tree/29f137ee38ccb98a4be88d736ddc78c147b0b1c2) 提供 messageArrows.js 的實心與開口箭頭幾何。本版移植到共用 UML primitive，以 K 組的 SVG factory 建立節點，瀏覽器與匯出使用同一實作。
- [K 組 dynamic editor](https://github.com/bruh0422/dynamic_sequence_diagrams) 提供初始排列、編輯模型、SVG 操作與存檔。本版把六線測例和巢狀框維護接入三圖主程式。
- 三個原生 workspace 與上方分頁沿用[已公開的共同 Stage 2 分支](https://github.com/pigjack52/feat-stage2-unified-diagrams/tree/98f5bfe793f176c0b275b4ca8ae6d3ffce3abcd7)。Activity 與 State Machine 的既有實作歸原團隊。
- 本機重跑 npm.cmd test，全數 211 項通過；npm.cmd run build 通過 TypeScript 檢查與 production build。建置後可用 node --test scripts/browser-demo.mjs 重跑 Edge/Chrome 示範，涵蓋三分頁 SVG、實際拖曳、儲存還原，以及三種圖的 Ctrl+S 下載與 JSON 重開比對。可用 BROWSER_PATH 指定瀏覽器，STUDIO_URL 指定服務網址。
- 待共同驗收：不同圖種仍使用各自的 JSON schema；尚未實作三圖共用的 Process Algebra 轉換與整個專案的單檔存檔。此版本未經其他兩組簽認或合併至共同遠端。參見 [Stage 2 整合報告](INTEGRATION_REPORT.md)。

---

# 動態 UML 2.5 狀態機編輯器（State Machine Diagram Layout & UML Editor）

本專案為 **Groups M&N Combined Task 2（Stage 1）** 之整合式狀態機編輯器，以 **Group M Dynamic State Machine**（圖形資料模型、Sugiyama 降跨線自動排版引擎、自由互動編輯、階層 Region 收合與存檔還原）為單一基底，以**純 TypeScript 原生移植整合 Group N Pretty UML 2.5** 的繪圖、幾何輪廓貼合與雙向（LR / TB）UML 排版規格，並預留 `<StateMachineWorkspace />` 外殼供後續 Stage 2 擴充三圖合一應用。

---

## 核心功能

- **UML 2.5 專業 7 層 SVG 繪圖與匯出**
  - 支援 **14 種圖形元件**：`State`、`Submachine`、`Final`、`Composite` 以及 10 種偽狀態（`initial`、`choice`、`junction`、`fork`、`join`、`shallowHistory`、`deepHistory`、`entryPoint`、`exitPoint`、`terminate`）。
  - 支援 `behaviors`（`entry`、`do`、`exit`、`defer`、`invariant`）、`internalTransitions`、複合狀態直接連入／連出邊、白底轉移標籤（`triggers [guard] / effect`）與一鍵 **Export SVG**。
- **正交並行區域與雙向智慧排版**
  - 支援多層複合狀態與正交並行區域（`orthogonal-region`）無縫堆疊、中央留白之虛線分隔（`separatorSegments`），以及 **左→右（LR）**／**上→下（TB）** Sugiyama 降跨線自動排版、回饋通道避讓、Fork/Join 分流槽位、`entryPoint`/`exitPoint` 邊界自動貼附與文字標籤避障。
- **完整互動編輯與即時診斷**
  - 拖曳平移、滾輪縮放、拖曳節點／邊界點／連線折點、雙擊連線新增折點、新增與刪除任意 UML 元件及連線、切割新增正交區域、右鍵或按鈕收合／展開階層 Region。
  - 右側提供 **屬性面板（Inspector）**、**UML 2.5.1 非阻斷檢查面板（UML 檢查）**（點擊診斷自動展開收合區域並定位目標）、以及 **排版指標面板**（即時比較 Baseline 與 Sugiyama Optimized 降跨線數據）。
- **多格式匯入與無損存檔還原**
  - 支援讀取 Group M JSON（`schemaVersion: "1.0"`）與 Group N SMD JSON（`schemaVersion: "0.1.0-draft"`），存檔統一為 `schemaVersion: "1.1"`；重新載入已保存檔案會原樣還原版面、轉折點與標籤位置，**不會**擅自重排。

---

## 快速開始（如何開啟與啟動）

### 1. 環境需求
- **Node.js** 18+（含 `npm`）
- **Git**
- **Python 3**（選配，用於執行跨平台整合檢核腳本 `scripts/run_checks.py`）

### 2. 下載專案並啟動本機開發伺服器

```bash
# 1. 下載 GitHub 儲存庫
git clone https://github.com/ATOMIC-138/AI-Integration-of-Group-M-N.git
cd AI-Integration-of-Group-M-N

# 2. 安裝相依套件
npm install

# 3. 啟動開發伺服器
npm run dev
```

啟動後於瀏覽器開啟終端機顯示的本地網址（預設為 **`http://localhost:5173/`**）即可開始使用。

### 3. 常用指令

| 指令 | 用途 |
| :--- | :--- |
| `npm run dev` | 啟動本機 Vite 開發伺服器（預設 `http://localhost:5173/`） |
| `npm run typecheck` | 執行 `tsc --noEmit` 型別檢查 |
| `npm test` | 執行 Vitest 單元與整合測試 |
| `npm run build` | 執行型別檢查並建置正式環境靜態檔至 `dist/` |
| `py scripts/run_checks.py` | 依序執行 `typecheck`、`test` 與 `build` 全量檢查 |

---

## 使用指南（如何操作編輯器）

### 1. 載入範例、匯入與匯出
- **載入內建範例**：於左上角「範例」下拉選單挑選範例後，點擊 **`Load Preset`** 即可檢視效果。專案在 `fixtures/` 內建 8 組範例：
  - **Group M 基準範例**：`cycles-feedback.json`、`high-crossing.json`、`linear-branch.json`、`nested-regions.json`
  - **Group N UML / SMD 範例**：`uml-orthogonal.smd.json`、`uml-nested-orthogonal.smd.json`、`uml-pseudostates.smd.json`、`uml-submachine-internal.smd.json`
- **匯入外部圖檔**：點擊 **`Import External JSON`**，可匯入 Group M JSON 或 Group N `*.smd.json`（`0.1.0-draft`）。
- **存檔與還原**：點擊 **`Save JSON`** 下載 `state-machine-layout.json`（`schemaVersion: "1.1"`）；之後可透過 **`Load Saved JSON`** 原樣載回所有座標、折點、標籤偏移與分隔線。
- **匯出向量圖**：點擊 **`Export SVG`** 下載目前畫布的獨立 `state-machine-diagram.svg`。

### 2. 排版與檢視
- 在工具列選擇排版方向 **`左→右 (LR)`** 或 **`上→下 (TB)`**，點擊 **`Auto Layout / Reset Layout`** 重新自動排版並清除手動標籤偏移。
- 拖曳畫布空白處可平移視角、滾動滑鼠滾輪可縮放，點擊工具列 **`符合畫面`** 可自動縮放使所有圖形與外露標籤置中顯示。

### 3. 新增元件、建立連線與屬性編輯
- **新增元件**：於工具列選擇元件類型（`狀態 State`、`子狀態機 Submachine`、`最終狀態 Final`、`複合狀態 Composite` 或任一偽狀態）後點擊 **`新增元件`**，再點畫布（或目標 Region 內）放置；按 `Esc` 可取消放置模式。
- **建立 Transition**：點擊工具列 **`建立 Transition`**，依序點擊起點與終點（支援一般狀態、偽狀態與複合狀態），再點同一個元素可建立自環（self-loop）。
- **屬性編輯（右側 Inspector）**：
  - 選取節點／偽狀態可編輯名稱、類型、`anonymous`、`submachine` 名稱、Behaviors（`entry` / `do` / `exit` / `defer` / `invariant`）與 Internal Transitions。
  - 選取轉移可編輯 `Triggers`（逗號分隔）、`Guard`、`Effect` 與匯入原文（`sourceText`）。
  - 選取複合狀態或區域可編輯名稱、類型、Behaviors、收合／展開，或點擊 **`新增正交區域`** 分割出並行區域。
- **階層收合、折點與刪除**：
  - 於區域或複合狀態上按**滑鼠右鍵**（或於屬性面板點 **`收合` / `展開`**）可切換為圓形代理節點並原樣還原。
  - 選取連線後**雙擊線段**可新增折點、拖曳折點調整路徑；按 **`Delete` / `Backspace`**（或在屬性面板點刪除按鈕）可移除選取的元件、折點、連線或區域。
- **即時 UML 檢查**：右側 **UML 檢查** 面板會即時列出非阻斷警告／錯誤（不影響編輯或存檔），點擊任一檢查項目會自動展開遮蔽它的收合區域並跳轉選取該目標。

---

## 如何加入與推送至 GitHub

### 方法 A：一般 Git 開發流程（取得、修改並推送更新）

如果您已有本儲存庫的 GitHub 推送權限：

```bash
# 1. 確認本地位於最新 main 分支
git checkout main
git pull origin main

# 2. 若需獨立分支開發（推薦）
git checkout -b feat/my-feature

# 3. 修改並驗證所有檢查通過
py scripts/run_checks.py

# 4. 提交並推送至 GitHub
git add -A
git commit -m "feat: describe your change"
git push -u origin feat/my-feature
```

若要直接推送到 `main`（或於 GitHub 開立 Pull Request 合併）：

```bash
git push origin main
```

### 方法 B：參與團隊 `groupctl` 協作工作流

本儲存庫亦配置 `.group/group.json`（Group ID：`GROUP-MN`），團隊成員若使用 `groupctl` 協作：

```bash
# 1. 初始化個人身份與分支（首次加入）
groupctl join --person <你的ID> --topic <工作主題>

# 2. 開發、測試並發布變更事件
groupctl pub --summary "說明本次變更"

# 3. 同步與檢視團隊進度
groupctl sync
groupctl status
```

---

## 專案目錄結構

```text
.
├── fixtures/                # 8 組內建範例（Group M JSON & Group N .smd.json）
├── scripts/
│   └── run_checks.py        # 跨平台全量檢查腳本（typecheck + vitest + build）
├── src/
│   ├── types/graph.ts       # 核心與 UML 2.5 型別定義
│   ├── model/               # 圖形模型、SMD 匯入、序列化、投影與 UML 2.5.1 檢查
│   ├── metrics/             # 排版指標計算（交叉數、重疊數、總邊長、轉折點）
│   ├── layout/              # 階層與 Sugiyama 排版、正交堆疊、邊線路由與避讓
│   ├── editor/              # 純 TS UML 幾何/輪廓計算、畫布互動、7 層 SVG 與匯出
│   ├── ui/                  # 工具列、Inspector、UML 檢查面板、指標面板與 Workspace
│   └── App.tsx              # Stage 2 外殼入口
└── tests/                   # Vitest 單元、排版、渲染與端到端整合測試（18 檔 206 項）
```

---

## 驗證與授權狀態

本專案已在 `main` 分支通過全量自動化檢核（`tsc --noEmit` 0 錯誤、`vitest run` 18 檔 206/206 測試全通過、`vite build` 成功）。團隊協作紀錄與正式結案報告存放於 `.group/final/`。




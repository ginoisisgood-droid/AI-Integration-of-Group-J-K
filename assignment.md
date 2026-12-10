# State Machine Diagram Integrated Editor — Groups M&N Combined Task 2

## 專題背景與目標
本專案為 **Groups M&N Combined Task 2**（Group ID: `GROUP-MN`）之整合式狀態機編輯器，以既有的兩組 Task 1 成果為起點進行整合（禁止重寫、禁止雙模式切換、禁止並排兩個 App）：
- **單一基底（Dynamic Base）**：Group M `AI-Dynamic-State-Machine-Diagrams---GROUP-M`（`https://github.com/ATOMIC-138/AI-Dynamic-State-Machine-Diagrams---GROUP-M.git`）之圖形資料模型、降跨線自動排版、自由互動編輯、階層收合展開與存檔原樣還原引擎。
- **視覺與幾何規格整合（Pretty UML）**：Group N `pretty-state-machine-diagrams`（`https://github.com/yyyunx/pretty-state-machine-diagrams`）之專業 UML 2.5 繪圖與幾何規格，以**純 TypeScript 原生移植**整合進單一編輯器（不導入 Python/Pyodide）。

### 階段一（Stage 1 — 狀態機整合）核心目標
1. **保留 Dynamic 基底全部既有能力**：
   - `UnderlyingGraph` / `VisibleGraph` 分離、Sugiyama 降跨線自動排版與回饋通道、節點與邊／折點拖曳、新增狀態與轉移、階層 Region 右鍵收合為圓形代理節點並原樣展開、Save/Load JSON（`layoutApplied: true` 時嚴禁自動重排）。
2. **原生整合 Pretty UML 2.5 專業繪圖與編輯能力**：
   - 支援 `state`、`submachine`、`final`、10 種偽狀態（`initial`、`choice`、`junction`、`fork`、`join`、`shallowHistory`、`deepHistory`、`entryPoint`、`exitPoint`、`terminate`）、`behaviors`（`entry`/`do`/`exit`/`defer`/`invariant`）、`internalTransitions` 與複合狀態連入／連出邊。
   - 支援正交並行區域（`orthogonal-region`）無縫堆疊與虛線分隔（`separatorSegments`，具名時中央留白）、Composite 跨框白底標題／Behaviors Header、UML 開放 V 形箭頭與 `triggers [guard] / effect` 白底轉移標籤。
   - 支援匯入 Group M JSON 與 Group N `*.smd.json`（`0.1.0-draft`），存檔統一 `schemaVersion: '1.1'`（相容 `'1.0'`），支援 Export SVG，並提供 UML 2.5.1 非阻斷診斷與工具列／Inspector 屬性編輯。
3. **預留 Stage 2 外殼**：
   - 將狀態機編輯器主體抽離為 `<StateMachineWorkspace />`，保留輕量 `App.tsx` 外殼以利 Stage 2 整合 Activity（Groups J&K）與 Sequence（Groups Q&T）形成三圖合一應用。

### 階段二（Stage 2 — 三圖合一系統）協作預備
- 後續與 Activity Diagram（Groups J&K）及 Sequence Diagram（Groups Q&T）團隊協作時，以本狀態機應用為整合宿主基底，共用統一外殼與開啟／儲存／檢視操作介面，並逐步接入三組各自的 `groupctl` 協作。

---

## 三人工作包分工與檔案邊界（零重疊）

成員 ID 規範：Group M 成員採 `M01`–`M03`（Group N 加入可依序使用 `N01`–`N03`，Stage 2 擴充 `J`/`K`/`Q`/`T`）。

| 工作包 | 認領成員 / Topic | 架構分層與核心職責 | 專屬修改／新增檔案 | 負責測試檔 |
| :--- | :--- | :--- | :--- | :--- |
| **WP1** | **`M01`（Bin）** (`model-smd`) | 資料與語意層：核心 Model / Projection / Serialization / Metrics、`*.smd.json` 轉接器、UML 2.5.1 非阻斷診斷、8 組整合範例 | `src/types/graph.ts`、`src/editor/backend.ts`、`src/model/*`、`src/metrics/metrics.ts`、`src/editor/presets.ts`、`fixtures/*` | `tests/graphModel.test.ts`、`tests/visibleProjection.test.ts`、`tests/serialization.test.ts`、`tests/smdAdapter.test.ts`、`tests/umlValidation.test.ts` |
| **WP2** | **`M02`** (`wp2-geometry-layout`) | **幾何與演算法層**：純 TS UML 輪廓幾何／尺寸／文字格式化與標籤避讓、畫布邊線繪製與 `0.02` 縮放底線、UML 感知階層排版／正交堆疊／Fork-Join 分流／邊界點貼附 | `src/editor/umlGeometry.ts`、`src/editor/geometry.ts`、`src/layout/edgeRouting.ts`、`src/layout/hierarchicalLayout.ts`、`src/layout/index.ts` | `tests/editor/umlGeometry.test.ts`、`tests/editor/geometry.test.ts`、`tests/layout/umlLayout.test.ts` |
| **WP3** | 待指派 (`M03` / `ui-uml-editor`) | 視覺與互動前端層：7 層 UML SVG 渲染元件、視覺主題、Export SVG、工具列與 Inspector 編輯面板、`<StateMachineWorkspace />` 與 Stage 2 外殼 | `src/editor/UmlShapes.tsx`、`src/editor/DiagramCanvas.tsx`、`src/editor/exportSvg.ts`、`src/index.css`、`src/editor/editorActions.ts`、`src/editor/useDiagramInteraction.ts`、`src/ui/*`、`src/App.tsx` | `tests/umlRenderer.test.ts`、`tests/editorActions.test.ts`、`tests/session.test.ts` |

---

## Stage 1 驗收清單
1. 完整保留既有 Group M 動態編輯、降跨線自動排版、階層 Region 收合展開與存檔原樣還原（現有 84 項基準測試 100% 通過）。
2. 完整支援 Group N 10 種偽狀態、`final`、`submachine`、`behaviors`、`internalTransitions` 與正交並行區域的專業 UML 2.5 渲染與雙向（LR / TB）自動排版。
3. 互動拖曳任意 UML 節點／邊界點／折點即時貼合輪廓，且支援新增全部 UML 元件與編輯屬性、Triggers/Guard/Effect 與 Behaviors。
4. 支援匯入 Group M JSON 與 Group N `*.smd.json` 檔案、儲存 JSON（`1.1` / `1.0`）並重載原樣還原，以及匯出專業 SVG。
5. 全量自動化檢核 `py scripts/run_checks.py`（`tsc --noEmit` + `vitest run` + `vite build`）全部通過。

## WP1 整合說明

- M01 負責讀取、儲存、編輯資料與 UML 提示。介面可透過 `src/editor/backend.ts` 呼叫 `validateUmlDocument(doc)`，用回傳的 `elementId` 選取圖形。提示不會阻止編輯或存檔。
- `removeElement(doc, id, kind)` 的種類為 `node`、`region` 或 `edge`。刪除區域會一併移除內部元素和相關連線。刪除折點仍使用 `updateEdgeWaypoints`。M03 的 `C-M03-d8bc03f897` 已在畫面接上診斷與元素刪除。
- `projectVisibleGraph` 已提供 UML 欄位。依分工計畫，舊區域預設顯示為實線的複合狀態。WP3 已移除舊的一般區域選項。收合時隱藏原路徑的標籤偏移，展開後還原。
- 範例取自 Group N 的 [7f0b3ca](https://github.com/yyyunx/pretty-state-machine-diagrams/tree/7f0b3ca) 中的 `examples` 和 `src/model/generated`。偽狀態範例另補分流與匯流。診斷規則參照同版本的 `src/model/uml.py`，範圍限於資料格式能表達的規則。
- 匯入尺寸沿用 M02 提案 `C-M02-864d06f2a4` 的 `umlGeometry.ts`，由 groupctl 整合。完整 UML 排版與畫面需搭配 WP2、WP3。存檔一律輸出 1.1，讀取仍支援 1.0。

- SMD 原始連線歸屬提示只在兩端仍有原始共同區域時適用。編輯造成歸屬改變後，會依目前圖形檢查其他 UML 規則。未保留原始階層的舊存檔不判斷原始歸屬。
- 刪除並行區域後，由相鄰區域補上空間。拖曳節點時，不能穿過相鄰並行區域的共同分隔線，節點原有的歸屬維持不變。

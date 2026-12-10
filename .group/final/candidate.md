# Group Final Report

## Assignment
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


## Result
Groups M&N Combined Task 2 (Stage 1) integrated state machine diagram editor is complete on canonical branch main (f4899d6): WP1 (M01 C-M01-5fd650ca8a — UML 2.5 data model, Group N SMD 0.1.0-draft import, schemaVersion 1.1 round-trip persistence, UML 2.5.1 non-blocking diagnostics, region-aware metrics, 8 presets/fixtures), WP2 (M02 C-M02-864d06f2a4 — pure TS UML geometry, outline clipping, orthogonal region stacking, boundary port attachment, fork/join routing, and label collision avoidance), and WP3 (M03 C-M03-444575b56b — 7-layer UML 2.5 SVG renderer, dynamic SVG export, interactive editing/deletion/diagnostics/fit-to-view, and Stage 2 StateMachineWorkspace shell) are mutually accepted and cleanly integrated with all automated checks passing (tsc --noEmit 0 errors, vitest 18 files / 206/206 tests passed, vite build 79 modules).

## Canonical Commit
f4899d6ac7d1299094929c433aa312d499a696d8

## Important Changes
- C-M02-04fee1980f: Implement WP2 UML geometry engine, canvas outline/label geometry, and UML-aware hierarchical layout with orthogonal region stacking, boundary port attachment, fork/join routing, and 26 new unit/layout tests (110/110 passing) (M02)
- C-M03-246d6784ac: Implement WP3 UML editor front end: seven-layer UML SVG renderer, toolbar and Inspector for every UML element, entry/exit points held on composite borders, standalone SVG export, StateMachineWorkspace with a light App shell; integrates C-M02-04fee1980f (138/138 tests passing) (M03)
- C-M02-f9f63aad23: Address all 4 items from M03 review E-20261207T121825Z-M03-1cd4d63a80: (1) avoid overlapping TB entryPoint ports with composite header label box and reserve sufficient width; (2) align computeRegionLabelBox with orthogonal separatorSegments midpoint gaps; (3) preserve explicit dimensions on non-UML legacy/imported labeled nodes in normalizeNodeSizeForLayout; (4) bound placeEdgeLabelAvoidingObstacles within internal composite container and tighten search offsets, plus regression tests. (M02)
- C-M01-0971b7e996: M01 WP1：完成匯入、存檔、UML 診斷與八組範例 (M01)
- C-M03-03aed15db5: Address M02's review E-20261207T123943Z-M02-c00bb26f36 of C-M03-246d6784ac and integrate C-M02-f9f63aad23: parallel regions keep their arrangement and become composite, composite headers shrink again, compartment spacing and transition hover text fixed, XML filter escaped (148/148 tests passing). The reported stale ListField draft is unchanged: inspector forms are keyed by element id and nothing else edits their values. (M03)
- C-M01-5fb4f647cf: M01 WP1：依 M02 審查修正符號尺寸、並行區域分隔線與匯入檢查 (M01)
- C-M02-33bc7c7536: Fix remaining 2 WP2 layout details from M03 re-review E-20261207T124619Z-M03-d2ce1ea05e: (1) reserve horizontal margin on both sides of vertical orthogonal region separators in TB layout so centered region labels do not overlap left/right sibling states; (2) apply enclosing composite container clamping in hierarchicalLayout Stage 6 for internal transitions between entryPoint/exitPoint and interior states (excluding external port edges and self-loops) plus narrow-channel candidates in placeEdgeLabelAvoidingObstacles. Verified with py scripts/run_checks.py (tsc 0 errors, vitest 12 files / 116/116 passed, vite build 55 modules succeeded). (M02)
- C-M02-864d06f2a4: Address all 3 WP2 boundary cases from M01 review E-20261207T133204Z-M01-67a5d543b4: (1) include outer pseudostate/final node label boxes (computeNodeLabelBox overhang) in orthogonal and non-orthogonal composite insets/sizing so long choice labels stay inside bounds and clear neighboring region labels; (2) reserve minimum vertical height for multiline TB orthogonal region labels (computeLabelSize(label, 11).height + 36) so 12-line names keep 2 visible separator segments and stay inside bounds; (3) precompute internal transition label dimensions (measureEdgeLabel) to expand enclosing composite/orthogonal widths and vertical padding so wide CJK internal entryPoint labels fit completely inside in both LR and TB. Verified with py scripts/run_checks.py (tsc 0 errors, vitest 12 files / 120/120 passed, vite build 55 modules succeeded). (M02)
- C-M03-d8bc03f897: Address M01's review E-20261207T132722Z-M01-94f63f7493 of C-M03-03aed15db5 on top of WP1 C-M01-5fb4f647cf and WP2 C-M02-864d06f2a4: narrow composites split without negative widths, fit-to-view includes names, live UML diagnostics with selection, deleting states, transitions and regions, and transitions to composite states (192/192 tests passing). (M03)
- C-M01-5fd650ca8a: M01 WP1：依 M03 審查修正 SMD 歸屬提示與並行區域編輯，並整合新版 WP2 (M01)
- C-M03-91dd229bfb: Address M01's review E-20261207T141657Z-M01-c3b6848486 of C-M03-d8bc03f897 on top of WP1 C-M01-5fd650ca8a: a diagnostic opens the transition or state its rule is about even when they share an id, hidden targets are expanded and panned to, and a composite dropped into a parallel region fits inside it (202/202 tests passing). (M03)
- C-M03-444575b56b: Address M01's review E-20261207T152647Z-M01-57dbb76d96 of C-M03-91dd229bfb: a composite is placed only where it and its name fit inside a parallel region, clear of the region names; a state that would reach into the neighbouring region is not created; the canvas says why (206/206 tests passing). (M03)

## Validation
Automated checks passed. Evidence: E-20261207T161546Z-M02-52af807af0.
- ["C:\\Users\\user\\AppData\\Local\\pipx\\pipx\\venvs\\groupctl\\Scripts\\python.exe", "scripts/run_checks.py"]
- Review E-20261207T121825Z-M03-1cd4d63a80: accept_with_changes — WP2 geometry and layout are a sound base for WP3: typecheck, 110/110 tests and build pass at the reviewed commit. Two visual defects in top-down layout and one node-resizing behaviour change should be followed up. None of them blocks integration.
- Review E-20261207T123943Z-M02-c00bb26f36: accept_with_changes — WP3 delivers a clean 7-layer UML 2.5 SVG renderer, dynamic SVG export, editor actions, and updated Inspector/Toolbar UI with 0 WP1/WP2 file boundary violations and 138/138 passing tests when combined with WP2. Four Important geometry/state issues and several Minor polish items should be addressed. Also note WP2 has published C-M02-f9f63aad23 addressing all 4 items from your earlier WP2 review.
- Review E-20261207T124619Z-M03-d2ce1ea05e: accept_with_changes — Re-review after the fixes for E-20261207T121825Z-M03-1cd4d63a80. The top-down entry point no longer hides the composite name, imported small nodes keep their size, and region names now sit in the separator gap. Typecheck, 113/113 tests and build pass. A trial merge into M03's branch has no conflicts, passes 141/141 tests and build, and both sides place names identically. Two points remain; neither blocks integration.
- Review E-20261207T130344Z-M02-b28140a99c: accept_with_changes — WP1 delivers solid coverage of Group N SMD 0.1.0-draft import, strict UML field parsing, schemaVersion 1.1 round-trip persistence (preserving labelOffset and separatorSegments), non-blocking UML 2.5.1 validation, region-aware metrics, structuredClone immutability, and 4 UML fixtures (105/105 standalone tests and 134/134 when trial-merged with WP2 ea87ad0). Four Important boundary/behavior issues and three Minor improvements should be resolved before final integration.
- Review E-20261207T132722Z-M01-94f63f7493: accept_with_changes — M03 修正版改善並行區域排列、複合狀態標題收縮、UML 分隔區間距與連線提示。原提案 148 項測試通過。建議正式整合前修正窄區域存檔、長名稱裁切，並完成 WP3 的操作介面。
- Review E-20261207T133204Z-M01-67a5d543b4: accept_with_changes — 新版修正一般狀態與直向並行區域標籤的重疊，並改善可容納的入口／出口內部連線標籤。116 項原有測試通過。另以可輸入的長名稱與中文連線標籤重現以下邊界問題，建議正式整合前處理。
- Review E-20261207T134507Z-M03-98ee6a6655: accept_with_changes — WP1 的匯入、1.1 存檔、UML 診斷與八組範例可用；M02 指出的偽狀態尺寸、分區留白、匯入名稱與驗證問題已修正。編輯器建立的圖存檔後可完整還原，四個 SMD 範例在 LR、TB 都能排版與匯出。單獨版本 110/110 通過，併入 M03 分支與 M02 最新版後 181/181 通過。併進 main 前建議處理下列事項。
- Review E-20261207T141657Z-M01-c3b6848486: accept_with_changes — 新版已修好窄複合狀態分割後無法重開，以及符合畫面裁切長名稱。UML 診斷、刪除及複合狀態連線已接入。建議修正診斷目標辨識，避免選錯後刪除無關節點。
- Review E-20261207T144318Z-M03-3b88b7edbe: accept — 上次審查（E-20261207T134507Z-M03-98ee6a6655）的事項已處理：WP2 檔案改由 groupctl 整合；切分匯入的複合狀態不再出現無法消除的歸屬警告；刪除並行區域後由鄰區補位；直接放在區域裡的節點不能再拖過分隔線；分工檔已同步。單獨版本 151/151 通過，併入 M03 後 202/202 通過。下列兩點是後續改善，不阻擋整合。
- Review E-20261207T152541Z-M03-7272486cff: accept — Reviewed C-M02-864d06f2a4, which contains C-M02-33bc7c7536. The three boundary cases from M01's review and the two points of M03's re-review are fixed: long pseudostate names and twelve-line region names stay inside and clear in LR and TB, wide internal labels fit inside their composite, and the four SMD examples lay out without any overlap in both directions. Typecheck, 120/120 tests and build pass at the reviewed commit; it is already integrated into M03's branch (202/202). The notes below are follow-ups and do not block.
- Review E-20261207T152647Z-M01-57dbb76d96: accept_with_changes — 原先的同 ID 誤選、誤刪及收合後看不到診斷目標已修正。獨立執行 202 項原有測試均通過。並行區域的新建複合狀態功能仍有兩個可重現的窄區域邊界問題。
- Review E-20261207T152834Z-M02-077edb551c: accept — C-M01-5fd650ca8a resolves all 4 Important and 3 Minor issues from M02's prior review E-20261207T130344Z-M02-b28140a99c. WP1 now cleanly integrates WP2 C-M02-864d06f2a4 (0 diff across all WP2 files vs 02e08b2), shrinks pseudostates/final states directly to symbol sizes while clearing stale pseudostateKind and respecting submachine/direction in updateNodeProperties, preserves sidePad insets and divider recovery in refreshDividers, aligns unroled region projection with WP3, guards importExternalGraph/umlValidation/smdAdapter edge cases, and handles smdOriginalCommonOwners, fillRemovedLane, and direct-child lane drag clamping. Verified standalone at 7af22ec with py scripts/run_checks.py (tsc 0 errors, 17 files / 151/151 passed, vite build 64 modules).
- Review E-20261207T153228Z-M01-a9b302f650: accept — 複查 M01 上次審查的三個案例均已修正。原長 choice 名稱不再遮住直向區域名稱，12 行區域名稱仍保留分隔線，原長中文入口轉移標籤在橫向和直向都完整留在複合狀態內。建議接受。
- Review E-20261207T154635Z-M01-dbfe94d012: accept — 上次審查指出的兩種窄區域越界已修正。寬 36 px 或 65 px 的舊檔會拒絕放入放不下的複合狀態；有足夠空間時，外框和完整標題都在區域內。拒絕時畫面會提示原因並保留新增模式，可直接換位置重試。建議接受。
- Review E-20261207T154957Z-M02-344a716be1: accept — C-M03-444575b56b cleanly integrates WP1 C-M01-5fd650ca8a (0 diff vs 7af22ec) and WP2 C-M02-864d06f2a4 (0 diff vs 02e08b2), and resolves all 4 Important and key Minor items from M02's prior review E-20261207T123943Z-M02-c00bb26f36. Compartments in UmlShapes.tsx shifts internal transitions down by the 8px divider gap; addOrthogonalRegion upgrades role-less composites to 'composite', supports TB side-by-side splits, and reserves separator label clearance; updateRegion shrinks composite headers when behaviors or internal transitions are cleared without overlapping inner content; edgeTitle formats triggers/guard/effect; exportSvg.ts uses ASCII Unicode escapes in NOT_XML; Inspector prevents converting already-split composites into orthogonal regions; and temporary shims (projectWithUml, regionNameBox) have been removed. It also adds live UML diagnostics with kind-aware selection and collapsed-region expansion, element deletion, drawnBoxes-based Fit-to-View, and narrow-lane overflow prevention with feedback. Verified at eb93216 in an isolated worktree (tsc 0 errors, 18 files / 206/206 passed, vite build 79 modules).

## Known Limitations
Full manual interactive browser acceptance across all 8 fixtures (LR/TB, editing, save/load 1.1, SVG export) has not been executed by a human yet; verification so far relies on Vitest/DOM tests and automated build checks.
No undo/redo stack; optional scope items (dragging transition labels, monochrome classroom SVG export, frames for multiple top-level SMD regions) remain unimplemented pending team confirmation.
Non-blocking follow-up items recorded in accepted reviews: nested nodes/collapsed proxies crossing parallel region dividers, UmlDiagnostic target kind field, Inspector ListField external-update sync, and WP2 edge cases for wide labels in LR first orthogonal regions, long entry/exit point names, and non-UML legacy label avoidance.

## Unincorporated Changes

## Contributors
- M01
- M02
- M03

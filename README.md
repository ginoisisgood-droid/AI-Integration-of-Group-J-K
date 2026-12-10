# J/K Sequence Diagram Editor｜互動式 UML 循序圖編輯器

一個訂單請求從瀏覽器送出後，哪個服務先驗證身分？查詢失敗時，哪一段會重試？在 **Pretty / workflow** 範例中，每條直線代表一位參與者，每支箭頭代表一次訊息傳遞，沿著圖從上往下就能追蹤整個請求。

這是 J/K 的 Sequence Diagram 整合專案。它把 Pretty Sequence Diagrams 的 Process Algebra 輸入接進 K 組的課堂 client，讓同一張圖可以自動排列、拖曳編輯、存成 JSON，並匯出成 SVG。

**第一次使用？** 從下方的啟動步驟開始。要把其他組的資料接進來，請看[輸入與存檔格式](#輸入與存檔格式)。要共同修改程式，請看[小組協作](#小組協作)。

## 第一次從 GitHub 開啟

需要 VS Code、Git 和 Node.js 22 或更新版。這個專案使用原生 JavaScript modules，下載後即可啟動。

1. 在 VS Code 按 **Ctrl + Shift + P**，輸入 **Git: Clone**，貼上 `https://github.com/ginoisisgood-droid/AI-Integration-of-Group-J-K.git`。選好存放位置，下載完成後按 **Open**。已下載的人可以直接用 **File → Open Folder** 開啟專案。
2. 確認左側 Explorer 同一層看得到 `index.html` 和 `serve.mjs`。點上方 **Terminal → New Terminal**，在下方終端機輸入：

   ```powershell
   node serve.mjs
   ```

3. 保持終端機開著。看到 `Sequence diagram editor: http://127.0.0.1:8000/` 後，按住 **Ctrl** 點網址，或將它貼到 Chrome 網址列。畫面頂端會出現 **UML Sequence Diagram Editor**。
4. 點標題旁目前顯示 **1. Auto-Ordering Sample (Default)** 的下拉選單，選 **Pretty / workflow**。畫布會出現五位參與者、十三支訊息箭頭，以及含有重試條件的 loop 框。這就是整合後的執行結果。

如果終端機顯示找不到 `serve.mjs`，請回到第 2 步確認開啟的資料夾。如果顯示 `EADDRINUSE`，可改執行 `node serve.mjs 8001` 並開啟它印出的新網址。看完可在終端機按 **Ctrl + C** 停止。

## 選哪張圖來示範？

| 編輯器選單 | 可以觀察什麼 |
| --- | --- |
| **Pretty / workflow** | 跟著訂單請求看驗證、資料庫重試與不同回應分支。 |
| **Pretty / messages** | 比較建立物件、銷毀物件與不同方向的訊息箭頭。 |
| **Pretty / fragments** | 查看 operand、巢狀框，以及同一互動在不同位置出現的情形。 |
| **4. Six-Lifeline Editing Demo** | 用固定的六條 lifelines、十一支箭頭驗證拖曳、清單和存檔。 |

## 用一張圖驗證編輯結果

1. 選 **4. Six-Lifeline Editing Demo**，初始順序為 `A B F E C D`。把 A 拖到 D 右邊，觀察原本 A 和 B 之間的箭頭。拖其中一條箭頭的線或文字，兩者會一起上下移動。
2. 在畫布按右鍵選 **Draw ignore block** 或 **Draw consider block**。用左鍵從任一角拖到對角，再點方框標籤編輯 interaction ID。也可以點原本圖上的 ignore / consider。編輯清單時可數到全部十一支箭頭。
3. 點 **Save Layout** 再重新整理。瀏覽器會還原上一張已開啟且有存檔的圖。**Export JSON** 可把版面傳給組員，對方按 **Import JSON** 即可接著編輯。**Export SVG** 產生可放進報告的向量圖。localStorage 依瀏覽器與網站 origin 分開。
4. 用 **Import JSON** 開啟 `web/pretty/fragments.json` 可驗證同一個 interaction 在不同 operand 中出現多次。匯入後的 **Revert Opened Layout** 回到本次開啟或最近儲存的版面。

## 輸入與存檔格式

在工具列按 **Import JSON** 開檔。先確認手上的 JSON 屬於哪一種：

| 輸入 | 如何辨認 | 開啟後會發生什麼 |
| --- | --- | --- |
| Pretty 範例 | 有 `algebra` 和 `model.participants` | parser 讀取運算式，adapter 展開每一次訊息，再自動排列。可直接試用 [workflow.json](web/pretty/workflow.json)。 |
| K 組 RawDiagram | 有 `diagramId`、`lifelines`、`messages`，尚未配置座標 | 依照參與者與 fragment 成員計算初始位置。可試用[六線測例](web/shared/six-eleven.json)。 |
| 已匯出的 LayoutModel | lifeline 有 `x`、message 有 `y`，方框有位置與大小 | 還原匯出時的排列、座標與互動清單。 |

**在同一台電腦繼續編輯**，按 **Save Layout**，下次使用同一個瀏覽器和網址就能接續。**要把可編輯成果交給組員**，按 **Export JSON**，請對方用 **Import JSON** 開啟。報告需要插圖時使用 **Export SVG**。

## 資料怎麼流動

| 階段 | 程式與責任 | 驗證 |
| --- | --- | --- |
| 讀取 | `web/pretty/parser.js` 將 algebra 轉成 AST，`adapter.js` 走訪 operand，把每次出現的 interaction 配成獨立的 occurrence。K 組原有的 RawDiagram 與含座標的 LayoutModel 可直接讀取。 | 在 `tests/pretty.test.js` 比對三個範例的 occurrence 數。 |
| 排列 | `web/layout/layoutEngine.js` 依 fragment 成員及訊息端點排 lifeline。`nesting.js` 由內而外包住子框。Pretty 用明確的 parentId，早期 K 圖用 occurrence 集合的嚴格包含關係。 | 檢查六線圖的 consider 是否在 par 內，再長距離拖動其中的訊息。 |
| 編輯及輸出 | `web/editor/svgEditor.js` 將畫面座標換成 SVG 座標，`editorState.js` 更新 model。編輯畫面與 SVG 匯出共用 `web/renderer/sequenceSvgRenderer.js`。 | 重排後，箭頭的 sender 和 receiver ID 應保持一致。 |
| 儲存 | `web/app.js` 記錄目前開啟的 diagram ID，`web/persistence/storage.js` 讀寫含座標的 snapshot。開啟有效存檔會直接還原。 | 儲存並重新整理，或匯出 JSON 後再次匯入，比對座標與清單。 |

`messages[].id` 指一支箭頭，`messages[].interaction` 才是互動種類。`fragment.messageIds` 和 `operand.messageIds` 記錄箭頭的歸屬，`fragment.interactions` 記錄 ignore / consider 清單。完整 K 格式見 [資料模型](web/shared/DATA_MODEL.md)。

## 重跑驗收

```powershell
node --test tests/*.test.js
node --test qa/browser.mjs
```

本版在 Node.js 通過 26 項 model / integration 測試，並在 Microsoft Edge 通過 8 個瀏覽器情境。瀏覽器報表另計 1 個外層測試，共 9/9。瀏覽器測試會啟用獨立的暫存 profile。Windows 若需要指定 Edge，可先設定以下環境變數。

```powershell
$env:BROWSER_PATH = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
```

## 小組協作

先閱讀 [COLLABORATION_SKILL.md](COLLABORATION_SKILL.md)，再用 `uv run groupctl status --json` 查看分支、變更與小組事件。這份文件給組員和協作 AI 使用，說明如何同步工作、發布變更與審查整合。手動操作編輯器的說明收在 [USER_MANUAL.md](USER_MANUAL.md)。

## 來源與共同整合

- K 組的課堂 client、groupctl、原有 21 項測試與共用 SVG renderer 沿用自 [dynamic_sequence_diagrams，73b72c6](https://github.com/bruh0422/dynamic_sequence_diagrams/tree/73b72c6b7a1f414e0df9eefba5074571fd37006f)。
- Process Algebra parser 與三份範例來自 [pretty-sequence-diagrams，3db4688](https://github.com/raweggwithsalt/pretty-sequence-diagrams/tree/3db4688503e41788e508dde053bbe7ae9273fc6f)。本版另寫 adapter、接上課堂工具列、改善巢狀框和重開存檔，並加入跨模組及 Edge 驗收。Pretty 的手工欄距與框寬由 K 的自動排列取代，JSON 保存編輯後的圖。其輸出不能反向產生原始 algebra。
- M/N 的 [State Machine 整合專案](https://github.com/ATOMIC-138/AI-Integration-of-Group-M-N) 是另一個組別的成果。要接到共同 host，可用 `parseImportedJson(text, computeInitialLayout)` 讀檔，`mountEditor(container, model, {onChange})` 開啟編輯器，`serializeLayout(editor.getModel())` 儲存，離開頁面時呼叫 `editor.destroy()`。這次驗收範圍是 Sequence Diagram，三組共同 host 的選圖與檔案交換仍待聯測。
- 老師的 J/K 專屬 Word 原件尚待核對。Pretty 來源與欄位映射依公開 repo 與範例實作。日後對接 ITG、Process Algebra 排序規則或其他組的 schema 時，優先調整 adapter。課堂多人協作工具仍在 repo，可用 `uv run groupctl status --json` 檢查本機的小組狀態。

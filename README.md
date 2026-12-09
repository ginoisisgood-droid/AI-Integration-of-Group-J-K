# J/K 循序圖系統整合

以 K 組的課堂 client 為入口，把 Pretty Sequence Diagrams 的 Process Algebra 範例接到同一個互動式 UML 編輯器。選一張圖，就能拖曳 lifeline 和 message、編輯 ignore / consider 清單、儲存版面與匯出 SVG。

## 在自己的電腦開啟

在含有 `index.html` 的專案目錄執行以下指令。Node.js 22 或更新版即可，沒有 npm 安裝步驟。

```powershell
node serve.mjs
```

開啟 [本機編輯器](http://127.0.0.1:8000/)。保留 terminal 即可繼續使用，按 Ctrl+C 關閉。

## 示範給組員看

1. 從左上角選 **Pretty / workflow**。這份上游範例有五位參與者、十三次訊息出現，以及巢狀的驗證和重試流程。選 **Pretty / messages** 可檢查 found、lost、create 與 destroy 的表示法。
2. 選 **六條 lifelines 驗收圖**，初始順序為 `A B F E C D`。把 A 拖到 D 右邊，觀察原本 A 和 B 之間的箭頭。拖其中一條箭頭的線或文字，兩者會一起上下移動。
3. 在畫布按右鍵選 **Draw ignore block** 或 **Draw consider block**。用左鍵從任一角拖到對角，再點方框標籤編輯 interaction ID。也可以點原本圖上的 ignore / consider。編輯清單時可數到全部十一支箭頭。
4. 點 **Save Layout** 再重新整理。瀏覽器會還原上一張已開啟且有存檔的圖。**Export JSON** 可把版面傳給組員，對方按 **Import JSON** 即可接著編輯。**Export SVG** 產生可放進報告的向量圖。localStorage 依瀏覽器與網站 origin 分開。
5. 用 **Import JSON** 開啟 `web/pretty/fragments.json` 可驗證同一個 interaction 在不同 operand 中出現多次。匯入後的 **Revert Opened Layout** 回到本次開啟或最近儲存的版面。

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

## 來源與共同整合

- K 組的課堂 client、groupctl、原有 21 項測試與共用 SVG renderer 沿用自 [dynamic_sequence_diagrams，73b72c6](https://github.com/bruh0422/dynamic_sequence_diagrams/tree/73b72c6b7a1f414e0df9eefba5074571fd37006f)。
- Process Algebra parser 與三份範例來自 [pretty-sequence-diagrams，3db4688](https://github.com/raweggwithsalt/pretty-sequence-diagrams/tree/3db4688503e41788e508dde053bbe7ae9273fc6f)。本版另寫 adapter、接上課堂工具列、改善巢狀框和重開存檔，並加入跨模組及 Edge 驗收。Pretty 的手工欄距與框寬由 K 的自動排列取代，JSON 保存編輯後的圖。其輸出不能反向產生原始 algebra。
- M/N 的 [State Machine 整合專案](https://github.com/ATOMIC-138/AI-Integration-of-Group-M-N) 是另一個組別的成果。要接到共同 host，可用 `parseImportedJson(text, computeInitialLayout)` 讀檔，`mountEditor(container, model, {onChange})` 開啟編輯器，`serializeLayout(editor.getModel())` 儲存，離開頁面時呼叫 `editor.destroy()`。這次驗收範圍是 Sequence Diagram，三組共同 host 的選圖與檔案交換仍待聯測。
- 老師的 J/K 專屬 Word 原件尚待核對。Pretty 來源與欄位映射依公開 repo 與範例實作。日後對接 ITG、Process Algebra 排序規則或其他組的 schema 時，優先調整 adapter。課堂多人協作工具仍在 repo，可用 `uv run groupctl status --json` 檢查本機的小組狀態。

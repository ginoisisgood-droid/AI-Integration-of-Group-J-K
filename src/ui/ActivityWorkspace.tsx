/** Unified Activity Diagram workspace (Stage 1 Q&T PrettyAD + Sugiyama swimlane editor). */
import { useEffect, useRef, useState } from 'react';
import { loadActivityEngine, type ActivityEditorInstance } from '../activity/loadActivityEngine';
import './activity.css';

export interface ActivityWorkspaceProps {
  isActive?: boolean;
}

export function ActivityWorkspace({ isActive = true }: ActivityWorkspaceProps = {}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<ActivityEditorInstance | null>(null);
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;

  const [loadError, setLoadError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadActivityEngine()
      .then(() => {
        if (cancelled || !rootRef.current) return;
        if (typeof window.mountActivityEditor !== 'function') {
          throw new Error('Activity editor entry point was not registered.');
        }
        instanceRef.current = window.mountActivityEditor(rootRef.current, {
          isActive: () => isActiveRef.current,
        });
        setReady(true);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : String(err));
        }
      });

    return () => {
      cancelled = true;
      instanceRef.current?.destroy();
      instanceRef.current = null;
    };
  }, []);

  // Re-fit & re-render cleanly whenever user switches to the Activity tab
  useEffect(() => {
    if (isActive && ready && instanceRef.current) {
      const raf = requestAnimationFrame(() => {
        instanceRef.current?.render();
        instanceRef.current?.fit();
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [isActive, ready]);

  return (
    <div ref={rootRef} className="workspace activity-workspace">
      <nav className="toolbar" role="toolbar" aria-label="活動圖工具列">
        <div className="toolbar-group">
          <select id="sample-select" aria-label="活動圖範例" title="載入範例：圖資料以智慧排版、程序代數以結構化排版" />
          <button type="button" data-action="process-algebra" title="由程序代數（process algebra）與互動定義建立圖">
            程序代數…
          </button>
          <button type="button" data-action="random" title="產生隨機圖（30 節點 / 40 連線 / 4 泳道）">
            隨機圖
          </button>
        </div>

        <div className="toolbar-group">
          <button type="button" data-action="save" className="btn-accent" title="儲存至瀏覽器">
            Save to Browser
          </button>
          <button type="button" data-action="open" title="開啟已儲存的圖">
            開啟瀏覽器存檔
          </button>
          <button type="button" data-action="import" title="匯入 JSON（有座標則還原，無座標則自動排版）">
            Open JSON
          </button>
          <button type="button" data-save-json data-action="export-json" title="下載 JSON">
            Save JSON
          </button>
          <button type="button" data-action="export-svg" title="下載 SVG 圖片">
            Export SVG
          </button>
          <button type="button" data-action="export-png" title="下載 PNG 圖片">
            PNG
          </button>
        </div>

        <div className="toolbar-group">
          <button type="button" data-action="auto-layout" title="重新執行智慧初始排版（泳道感知 Sugiyama）">
            Auto Layout
          </button>
          <button type="button" data-action="structured-layout" title="依原本的程序代數套用 PrettyAD 結構化排版" hidden>
            結構化排版
          </button>
          <label className="act-check" title="自動排版時一併搜尋最佳泳道順序">
            <input type="checkbox" id="opt-lanes" defaultChecked /> 最佳化泳道
          </label>
        </div>

        <div className="toolbar-group">
          <button type="button" data-action="mode-add-node" data-mode="addNode" title="點擊泳道放置新節點">
            + 節點
          </button>
          <button type="button" data-action="mode-connect" data-mode="connect" title="依序點擊起點與終點節點">
            + 連線
          </button>
          <button type="button" data-action="add-lane" title="新增泳道">
            + 泳道
          </button>
          <button type="button" data-action="add-note" title="新增註解">
            + 註解
          </button>
          <button type="button" data-action="delete" title="刪除選取項目 (Delete)">
            刪除
          </button>
        </div>

        <div className="toolbar-group">
          <button type="button" data-action="undo" title="復原 (Ctrl+Z)">
            復原
          </button>
          <button type="button" data-action="redo" title="重做 (Ctrl+Y)">
            重做
          </button>
          <button type="button" data-action="fit" title="符合畫面">
            符合畫面
          </button>
          <span id="zoom-label" className="muted">100%</span>
        </div>
      </nav>

      <main className="app-main">
        <div id="canvas-wrap" className="canvas-area">
          <svg id="canvas" xmlns="http://www.w3.org/2000/svg" tabIndex={0} aria-label="Activity diagram canvas" />
          <div id="mode-hint" hidden />
          <div id="toast" role="status" aria-live="polite" />
          {loadError && <div className="act-load-error">活動圖引擎載入失敗：{loadError}</div>}
        </div>

        <aside id="sidebar" className="side-panel">
          <section className="panel">
            <h2>文件</h2>
            <div className="act-row">
              <label htmlFor="doc-name">名稱</label>
              <input id="doc-name" type="text" spellCheck={false} />
            </div>
            <div id="doc-status" className="muted small" />
          </section>
          <section id="props" className="panel" />
          <section className="panel">
            <h2>排版品質指標</h2>
            <table id="metrics" className="act-metrics" />
            <div id="layout-info" className="muted small" />
          </section>
          <section className="panel act-help">
            <h2>操作說明</h2>
            <ul>
              <li>拖曳<b>節點</b>移動；拖到其他泳道即改變所屬泳道</li>
              <li>拖曳<b>泳道標題</b>改變泳道順序，或用 ◀ ▶</li>
              <li>拖曳泳道<b>右邊界</b>調整寬度</li>
              <li>點選<b>連線</b>後拖曳方形把手移動路徑</li>
              <li>從節點下方<b>圓點</b>拖到另一節點新增連線</li>
              <li>泳道空白處<b>雙擊</b>新增節點；雙擊節點編輯文字</li>
              <li>Ctrl+S 下載 JSON、Ctrl+Z 復原、Delete 刪除</li>
            </ul>
          </section>
        </aside>
      </main>

      <footer className="status-bar">
        <span id="activity-status-text" role="status">
          {loadError ? `載入失敗：${loadError}` : ready ? '活動圖編輯器已就緒' : '載入活動圖引擎中…'}
        </span>
        <span className="mode-hint">
          拖曳節點與泳道 · 雙擊泳道新增節點 · 滾輪縮放 · Ctrl+S 下載 JSON · Ctrl+Z 復原
        </span>
      </footer>

      <dialog id="open-dialog" className="act-dialog">
        <form method="dialog">
          <h2>開啟已儲存的活動圖</h2>
          <ul id="saved-list" />
          <div className="dialog-actions">
            <button value="cancel">關閉</button>
          </div>
        </form>
      </dialog>

      <dialog id="pa-dialog" className="act-dialog">
        <form method="dialog" className="pa-form">
          <h2>由程序代數建立活動圖</h2>
          <div className="act-row wide">
            <label htmlFor="pa-example">範例</label>
            <select id="pa-example" />
          </div>
          <label htmlFor="pa-source">程序代數（process algebra）</label>
          <textarea id="pa-source" rows={5} spellCheck={false} />
          <label htmlFor="pa-context">互動定義 Interaction definitions（JSON）</label>
          <textarea id="pa-context" rows={6} spellCheck={false} />
          <fieldset>
            <legend>初始排版</legend>
            <label>
              <input type="radio" name="pa-layout" value="structured" defaultChecked /> 結構化排版（PrettyAD）
            </label>
            <label>
              <input type="radio" name="pa-layout" value="smart" /> 智慧排版（泳道最佳化 Sugiyama）
            </label>
          </fieldset>
          <div id="pa-error" className="act-error" role="alert" />
          <div className="dialog-actions">
            <button value="cancel">取消</button>
            <button type="button" id="pa-load" className="btn-accent">
              建立
            </button>
          </div>
        </form>
      </dialog>

      <input type="file" id="file-input" accept=".json,application/json" hidden />
    </div>
  );
}


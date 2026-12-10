/** The whole state machine editor, without the application frame around it. */
import { useCallback, useMemo, useRef, useState } from 'react';
import { backend } from '../editor/backend';
import { DiagramCanvas } from '../editor/DiagramCanvas';
import { openPreset, presets } from '../editor/presets';
import {
  openExternalGraph,
  openSavedDocument,
  runAutoLayout,
  trackLatestRequest,
  type OpenedDocument,
} from '../editor/session';
import { useDiagramInteraction } from '../editor/useDiagramInteraction';
import type { LayoutComparison, LayoutDirection, LayoutMetrics, StateMachineDocument } from '../types/graph';
import { downloadFile } from '../shared/download';
import { DiagnosticsPanel } from './DiagnosticsPanel';
import { ELEMENT_OPTIONS } from './elementOptions';
import { Inspector } from './Inspector';
import { MetricsPanel } from './MetricsPanel';
import { Toolbar } from './Toolbar';

const SAVE_FILE_NAME = 'state-machine-layout.json';
const SVG_FILE_NAME = 'state-machine-diagram.svg';

export interface StateMachineWorkspaceProps {
  isActive?: boolean;
}

export function StateMachineWorkspace({ isActive = true }: StateMachineWorkspaceProps = {}) {
  const [doc, setDoc] = useState<StateMachineDocument | null>(null);
  const [comparison, setComparison] = useState<LayoutComparison | null>(null);
  const [status, setStatus] = useState({ text: '載入範例或匯入 JSON 開始。', isError: false });
  const [direction, setDirection] = useState<LayoutDirection>('LR');
  const notify = useCallback((text: string) => setStatus({ text, isError: false }), []);
  const editor = useDiagramInteraction(doc, setDoc, notify, direction, isActive);
  const lastMetrics = useRef<LayoutMetrics | null>(null);
  // Defer O(E^2) metric recomputation while actively dragging so large graphs stay responsive.
  const metrics = useMemo(() => {
    if (!doc) {
      lastMetrics.current = null;
      return null;
    }
    if (editor.isDragging && lastMetrics.current) {
      return lastMetrics.current;
    }
    const evaluated = backend.evaluateLayout(doc);
    lastMetrics.current = evaluated;
    return evaluated;
  }, [doc, editor.isDragging]);

  const fail = (action: string, error: unknown) =>
    setStatus({ text: `${action}失敗：${error instanceof Error ? error.message : String(error)}`, isError: true });

  const open = (action: string, produce: () => OpenedDocument) => {
    try {
      const opened = produce();
      setDoc(opened.doc);
      setComparison(opened.comparison);
      editor.reset();
      editor.fitToView(opened.doc);
      notify(opened.notice ?? `${action}完成。`);
    } catch (error) {
      fail(action, error);
    }
  };

  const [startOpenRequest] = useState(trackLatestRequest);

  const openFile = (action: string, file: File, parse: (text: string) => OpenedDocument) => {
    // A file chosen earlier may finish reading later; it must not replace the newer choice.
    const isLatest = startOpenRequest();
    file.text().then(
      (text) => {
        if (isLatest()) open(action, () => parse(text));
      },
      (error: unknown) => {
        if (isLatest()) fail(action, error);
      },
    );
  };

  const loadPreset = (index: number) => {
    startOpenRequest(); // any file still being read is now out of date
    open('載入範例', () => {
      const opened = openPreset(presets[index]);
      // Presets are laid out left to right; redo one that was just laid out if the user wants it downwards.
      return direction === 'TB' && opened.comparison ? runAutoLayout(opened.doc, { direction }) : opened;
    });
  };

  const save = () => {
    if (!doc) return;
    downloadFile(SAVE_FILE_NAME, backend.exportDocument(doc), 'application/json');
    notify(`已匯出 ${SAVE_FILE_NAME}。`);
  };

  const exportImage = async () => {
    if (!doc) return;
    const graph = editor.graph;
    try {
      // Only exporting needs React's server renderer, so it is loaded on first use.
      const { exportSvg } = await import('../editor/exportSvg');
      downloadFile(SVG_FILE_NAME, exportSvg(graph), 'image/svg+xml');
      notify(`已匯出 ${SVG_FILE_NAME}。`);
    } catch (error) {
      fail('匯出 SVG', error);
    }
  };

  const elementName = ELEMENT_OPTIONS.find((option) => option.value === editor.element)?.label;
  const modeHint =
    editor.mode === 'add-state'
      ? `點畫布放置「${elementName}」（Esc 取消）`
      : editor.mode === 'add-transition'
        ? editor.pendingSource
          ? '再點目標狀態或複合狀態；點同一個會建立自環（Esc 取消）'
          : '先點來源狀態或複合狀態（Esc 取消）'
        : '拖曳節點或空白處、滾輪縮放；點選後在右側改屬性，按 Delete 刪除；點連線後可拖轉折點，雙擊新增，右鍵刪除；區域按右鍵收合';

  return (
    <div className="workspace">
      <Toolbar
        presetNames={presets.map((preset) => preset.name)}
        hasDocument={doc !== null}
        mode={editor.mode}
        element={editor.element}
        direction={direction}
        onLoadPreset={loadPreset}
        onImportExternal={(file) =>
          openFile('匯入外部 JSON', file, (text) => openExternalGraph(text, { direction }))
        }
        onSave={save}
        onLoadSaved={(file) => openFile('載入儲存檔', file, openSavedDocument)}
        onExportSvg={exportImage}
        onAutoLayout={() => doc && open('自動排版', () => runAutoLayout(doc, { direction }))}
        onFitView={() => doc && editor.fitToView(doc)}
        onModeChange={editor.setMode}
        onElementChange={editor.setElement}
        onDirectionChange={setDirection}
      />
      <main className="app-main">
        <section className="canvas-area">
          <DiagramCanvas
            svgRef={editor.svgRef}
            graph={editor.graph}
            viewport={editor.viewport}
            selection={editor.selection}
            mode={editor.mode}
            pendingSource={editor.pendingSource}
            handlers={editor.handlers}
          />
          {!doc && <p className="canvas-hint">載入範例或匯入外部 JSON 開始</p>}
          {editor.menu && (
            <div className="context-menu" role="menu" style={{ left: editor.menu.x, top: editor.menu.y }}>
              <button type="button" role="menuitem" onClick={editor.runMenuAction}>
                {editor.menu.collapse ? 'Collapse Region' : 'Expand Region'}
              </button>
            </div>
          )}
        </section>
        <div className="side-panel">
          <Inspector
            doc={doc}
            selection={editor.selection}
            direction={direction}
            onChange={setDoc}
            onToggleCollapse={editor.toggleCollapse}
            onDelete={editor.remove}
          />
          <DiagnosticsPanel doc={doc} onSelect={editor.reveal} />
          <MetricsPanel current={metrics} comparison={comparison} />
        </div>
      </main>
      <footer className="status-bar">
        <span role="status" className={status.isError ? 'error' : undefined}>
          {status.text}
        </span>
        <span className="mode-hint">{modeHint}</span>
      </footer>
    </div>
  );
}

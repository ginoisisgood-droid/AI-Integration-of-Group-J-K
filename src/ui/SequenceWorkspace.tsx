/** Unified Sequence Diagram workspace (Stage 1 J&K integrated UML 2.5.1 editor). */
import { useEffect, useRef, useState } from 'react';
import { mountEditor } from '../sequence/editor/svgEditor.js';
import { computeInitialLayout } from '../sequence/layout/layoutEngine.js';
import {
  deleteSavedLayout,
  loadOrComputeLayout,
  parseImportedJson,
  saveLayout,
  serializeLayout,
} from '../sequence/persistence/storage.js';
import { BUILTIN_DEMOS } from '../sequence/shared/demos.js';
import type {
  SequenceEditorHandle,
  SequenceLayoutModel,
  SequenceRawDiagram,
} from '../sequence/types';
import { downloadFile } from '../shared/download';
import { FileButton } from './FileButton';
import '../sequence/editor/editor.css';

export interface SequenceWorkspaceProps {
  isActive?: boolean;
}

export function SequenceWorkspace({ isActive = true }: SequenceWorkspaceProps = {}) {
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<SequenceEditorHandle | null>(null);
  const currentRawRef = useRef<SequenceRawDiagram | null>(null);
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;

  const [selectedPreset, setSelectedPreset] = useState(0);
  const [modelSummary, setModelSummary] = useState<SequenceLayoutModel | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [status, setStatus] = useState({ text: '載入循序圖範例中…', isError: false });

  const openPresetByIndex = (index: number) => {
    const preset = BUILTIN_DEMOS[index] ?? BUILTIN_DEMOS[0];
    const rawCopy = JSON.parse(JSON.stringify(preset.raw)) as SequenceRawDiagram;
    currentRawRef.current = rawCopy;

    const { model, source } = loadOrComputeLayout(rawCopy, computeInitialLayout);
    setModelSummary(model);
    setIsDirty(false);

    if (editorRef.current) {
      editorRef.current.setModel(model);
    } else if (canvasHostRef.current) {
      editorRef.current = mountEditor(canvasHostRef.current, model, {
        isActive: () => isActiveRef.current,
        onChange(nextModel) {
          setModelSummary(nextModel);
          setIsDirty(true);
          setStatus({ text: '有未儲存的修改（點擊 Save to Browser 儲存至瀏覽器）', isError: false });
        },
      });
    }

    if (source === 'saved') {
      const savedTime = model.savedAt ? ` (${new Date(model.savedAt).toLocaleTimeString()})` : '';
      setStatus({ text: `已還原儲存的版面「${model.diagramId}」${savedTime}`, isError: false });
    } else {
      const unwanted = model.layoutMeta?.cost?.unwantedLifelines;
      const info = unwanted !== undefined ? `，無關生命線：${unwanted}` : '';
      setStatus({
        text: `已完成自動排版「${model.diagramId}」（${model.layoutMeta?.orderingMethod ?? 'auto'}${info}）`,
        isError: false,
      });
    }
  };

  useEffect(() => {
    openPresetByIndex(0);
    return () => {
      editorRef.current?.destroy();
      editorRef.current = null;
    };
  }, []);

  const handleSaveBrowser = () => {
    if (!editorRef.current) return;
    const saved = saveLayout(editorRef.current.getModel());
    setModelSummary(saved);
    setIsDirty(false);
    setStatus({
      text: `已儲存「${saved.diagramId}」(${saved.savedAt ? new Date(saved.savedAt).toLocaleTimeString() : 'just now'})`,
      isError: false,
    });
  };

  const handleResetLayout = () => {
    if (!editorRef.current || !currentRawRef.current) return;
    deleteSavedLayout(currentRawRef.current.diagramId);
    const fresh = computeInitialLayout(currentRawRef.current);
    editorRef.current.setModel(fresh);
    setModelSummary(fresh);
    setIsDirty(false);
    setStatus({ text: `已重設「${fresh.diagramId}」為自動最佳排列`, isError: false });
  };

  const handleExportJson = () => {
    if (!editorRef.current) return;
    const model = editorRef.current.getModel();
    const filename = `${model.diagramId || 'sequence-diagram'}-layout.json`;
    downloadFile(filename, serializeLayout(model), 'application/json');
    setStatus({ text: `已匯出 ${filename}`, isError: false });
  };

  const handleExportSvg = () => {
    if (!editorRef.current) return;
    const model = editorRef.current.getModel();
    const filename = `${model.diagramId || 'sequence-diagram'}.svg`;
    downloadFile(filename, editorRef.current.exportSvg(), 'image/svg+xml;charset=utf-8');
    setStatus({ text: `已匯出 ${filename}`, isError: false });
  };

  const handleImportFile = (file: File) => {
    file
      .text()
      .then((text) => {
        if (!editorRef.current) return;
        const { model, source } = parseImportedJson(text, computeInitialLayout);
        editorRef.current.setModel(model);
        setModelSummary(model);
        setIsDirty(true);
        setStatus({
          text:
            source === 'imported-layout'
              ? `已匯入儲存版面「${model.diagramId}」（未重新排版）`
              : `已匯入原始圖「${model.diagramId}」並執行自動排列`,
          isError: false,
        });
      })
      .catch((error: unknown) => {
        setStatus({
          text: `匯入失敗：${error instanceof Error ? error.message : String(error)}`,
          isError: true,
        });
      });
  };

  const cost = modelSummary?.layoutMeta?.cost;

  return (
    <div className="workspace sequence-workspace">
      <nav className="toolbar" aria-label="循序圖工具列">
        <div className="toolbar-group">
          <select
            aria-label="循序圖範例"
            value={selectedPreset}
            onChange={(event) => {
              const nextIdx = Number(event.target.value);
              setSelectedPreset(nextIdx);
              openPresetByIndex(nextIdx);
            }}
          >
            {BUILTIN_DEMOS.map((demo, idx) => (
              <option key={demo.id} value={idx}>
                {demo.name}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => openPresetByIndex(selectedPreset)}>
            Load Preset
          </button>
          <FileButton label="Open JSON" onFile={handleImportFile} />
        </div>

        <div className="toolbar-group">
          <button
            type="button"
            className={isDirty ? 'btn-accent-dirty' : 'btn-accent'}
            onClick={handleSaveBrowser}
          >
            Save to Browser
          </button>
          <button type="button" data-save-json onClick={handleExportJson}>
            Save JSON
          </button>
          <button type="button" onClick={handleExportSvg}>
            Export SVG
          </button>
        </div>

        <div className="toolbar-group">
          <button type="button" onClick={handleResetLayout}>
            Auto Layout / Reset Layout
          </button>
        </div>

        <div className="toolbar-group">
          <button type="button" onClick={() => editorRef.current?.openAddLifeline()}>
            + Lifeline
          </button>
          <button type="button" onClick={() => editorRef.current?.openAddMessage()}>
            + Message
          </button>
          <button type="button" onClick={() => editorRef.current?.startDrawMode('alt')}>
            + Fragment
          </button>
          <button type="button" onClick={() => editorRef.current?.startDrawMode('ref')}>
            + Ref
          </button>
        </div>
      </nav>

      <main className="app-main">
        <section className="canvas-area sequence-canvas-area">
          <div ref={canvasHostRef} className="sequence-canvas-host" />
        </section>

        <div className="side-panel">
          <section className="panel">
            <h2>循序圖資訊</h2>
            {modelSummary ? (
              <dl className="seq-summary-list">
                <dt>Diagram ID</dt>
                <dd>{modelSummary.diagramId}</dd>
                <dt>Lifelines</dt>
                <dd>{modelSummary.lifelines.length}</dd>
                <dt>Messages</dt>
                <dd>{modelSummary.messages.length}</dd>
                <dt>Combined Fragments</dt>
                <dd>{modelSummary.fragments.length}</dd>
                <dt>Interaction Refs</dt>
                <dd>{modelSummary.references?.length ?? 0}</dd>
              </dl>
            ) : (
              <p className="muted">尚無載入圖表</p>
            )}
          </section>

          {cost && (
            <section className="panel">
              <h2>自動排列成本指標</h2>
              <dl className="seq-summary-list">
                <dt>演算法</dt>
                <dd>{modelSummary?.layoutMeta?.orderingMethod ?? 'auto'}</dd>
                <dt>總成本 (Total)</dt>
                <dd>{cost.total}</dd>
                <dt>片段寬度 (Width)</dt>
                <dd>{cost.fragmentWidth}</dd>
                <dt>訊息跨距 (Length)</dt>
                <dd>{cost.messageLength}</dd>
                <dt>無關生命線</dt>
                <dd>{cost.unwantedLifelines}</dd>
              </dl>
            </section>
          )}

          <section className="panel">
            <h2>操作提示</h2>
            <ul className="seq-help-list">
              <li>水平拖曳生命線：自動連動訊息、複合片段與 ref</li>
              <li>垂直拖曳訊息箭頭：連動 create/destroy 與 Activation</li>
              <li>雙擊生命線、訊息箭頭或 ref：編輯 UML 類型與屬性</li>
              <li>拖曳複合片段五角頁籤移動，點擊編輯 guard / 清單</li>
              <li>拖曳複合片段內的虛線可調整運算元分隔線位置</li>
              <li>畫布按右鍵：自由繪製各類 UML 複合片段或 ref</li>
            </ul>
          </section>
        </div>
      </main>

      <footer className="status-bar">
        <span role="status" className={status.isError ? 'error' : undefined}>
          {status.text}
        </span>
        <span className="mode-hint">
          拖曳生命線 ↔ · 拖曳訊息 ↕ · 雙擊編輯 UML 屬性 · 畫布按右鍵繪製複合片段 / ref
        </span>
      </footer>
    </div>
  );
}



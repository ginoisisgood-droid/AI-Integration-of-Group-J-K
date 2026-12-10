import { useState } from 'react';
import type { ElementChoice } from '../editor/editorActions';
import type { Mode } from '../editor/useDiagramInteraction';
import type { LayoutDirection } from '../types/graph';
import { ELEMENT_OPTIONS } from './elementOptions';
import { FileButton } from './FileButton';

export interface ToolbarProps {
  presetNames: string[];
  hasDocument: boolean;
  mode: Mode;
  element: ElementChoice;
  direction: LayoutDirection;
  onLoadPreset: (index: number) => void;
  onImportExternal: (file: File) => void;
  onSave: () => void;
  onLoadSaved: (file: File) => void;
  onExportSvg: () => void;
  onAutoLayout: () => void;
  onFitView: () => void;
  onModeChange: (mode: Mode) => void;
  onElementChange: (element: ElementChoice) => void;
  onDirectionChange: (direction: LayoutDirection) => void;
}

export function Toolbar(props: ToolbarProps) {
  const [preset, setPreset] = useState(0);
  const toggle = (mode: Mode) => props.onModeChange(props.mode === mode ? 'select' : mode);

  return (
    <nav className="toolbar" aria-label="工具列">
      <div className="toolbar-group">
        <select aria-label="範例" value={preset} onChange={(event) => setPreset(Number(event.target.value))}>
          {props.presetNames.map((name, index) => (
            <option key={name} value={index}>
              {name}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => props.onLoadPreset(preset)}>
          Load Preset
        </button>
        <FileButton label="Import External JSON" onFile={props.onImportExternal} />
      </div>
      <div className="toolbar-group">
        <button type="button" data-save-json onClick={props.onSave} disabled={!props.hasDocument}>
          Save JSON
        </button>
        <FileButton label="Open JSON" onFile={props.onLoadSaved} />
        <button type="button" onClick={props.onExportSvg} disabled={!props.hasDocument}>
          Export SVG
        </button>
      </div>
      <div className="toolbar-group">
        <select
          aria-label="排版方向"
          value={props.direction}
          onChange={(event) => props.onDirectionChange(event.target.value === 'TB' ? 'TB' : 'LR')}
        >
          <option value="LR">左→右 (LR)</option>
          <option value="TB">上→下 (TB)</option>
        </select>
        <button type="button" onClick={props.onAutoLayout} disabled={!props.hasDocument}>
          Auto Layout / Reset Layout
        </button>
      </div>
      <div className="toolbar-group">
        <select
          aria-label="元件類型"
          value={props.element}
          onChange={(event) => {
            const next = ELEMENT_OPTIONS.find((option) => option.value === event.target.value);
            if (next) props.onElementChange(next.value);
          }}
        >
          {ELEMENT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-pressed={props.mode === 'add-state'}
          onClick={() => toggle('add-state')}
          disabled={!props.hasDocument}
        >
          新增元件
        </button>
        <button
          type="button"
          aria-pressed={props.mode === 'add-transition'}
          onClick={() => toggle('add-transition')}
          disabled={!props.hasDocument}
        >
          建立 Transition
        </button>
      </div>
      <button type="button" onClick={props.onFitView} disabled={!props.hasDocument}>
        符合畫面
      </button>
    </nav>
  );
}


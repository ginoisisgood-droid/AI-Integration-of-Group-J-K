/** Live UML 2.5.1 checks. They only inform: nothing here blocks editing or saving. */
import { useMemo } from 'react';
import { backend } from '../editor/backend';
import type { Selection } from '../editor/useDiagramInteraction';
import type { StateMachineDocument } from '../types/graph';
import { diagnosticTarget } from './diagnosticTarget';

const TARGET_KINDS = { node: '節點', edge: '轉移', region: '區域' } as const;

export interface DiagnosticsPanelProps {
  doc: StateMachineDocument | null;
  /** Show the element a message is about. */
  onSelect: (target: Selection) => void;
}

export function DiagnosticsPanel({ doc, onSelect }: DiagnosticsPanelProps) {
  const issues = useMemo(() => (doc ? backend.validateUmlDocument(doc) : []), [doc]);
  return (
    <aside className="diagnostics" aria-label="UML 檢查">
      <h2>UML 檢查{issues.length > 0 ? `（${issues.length}）` : ''}</h2>
      {issues.length === 0 ? (
        <p className="hint">{doc ? '沒有發現問題。' : '尚未載入圖形。'}</p>
      ) : (
        <ul>
          {issues.map((issue, index) => {
            const target = doc && diagnosticTarget(doc, issue);
            return (
              <li key={`${issue.code}-${issue.elementId}-${index}`} className={issue.severity}>
                <button type="button" onClick={() => target && onSelect(target)}>
                  <strong>{issue.severity === 'error' ? '錯誤' : '提醒'}</strong>
                  {issue.message}
                  <span className="diagnostic-target">
                    {target ? `${TARGET_KINDS[target.type]} ${target.id}` : issue.elementId}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}

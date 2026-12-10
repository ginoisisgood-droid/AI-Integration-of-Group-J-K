import { useEffect, useRef, useState } from 'react';
import { ActivityWorkspace } from './ui/ActivityWorkspace';
import { SequenceWorkspace } from './ui/SequenceWorkspace';
import { StateMachineWorkspace } from './ui/StateMachineWorkspace';

export type DiagramKind = 'state-machine' | 'sequence' | 'activity';

const TABS: Array<{ id: DiagramKind; label: string; subtitle: string }> = [
  { id: 'state-machine', label: 'State Machine Diagram', subtitle: '狀態機圖' },
  { id: 'sequence', label: 'Sequence Diagram', subtitle: '循序圖' },
  { id: 'activity', label: 'Activity Diagram', subtitle: '活動圖' },
];

/** Unified Stage 2 behavioral-diagram application built on the State Machine base. */
export function App() {
  const [activeTab, setActiveTab] = useState<DiagramKind>('state-machine');

  const shell = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const saveActive = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 's') return;
      const save = shell.current?.querySelector<HTMLButtonElement>('.workspace-slot:not([hidden]) [data-save-json]');
      if (!save) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      save.click();
    };
    window.addEventListener('keydown', saveActive, true);
    return () => window.removeEventListener('keydown', saveActive, true);
  }, []);
  return (
    <div className="app-shell" ref={shell}>
      <header className="app-header">
        <div className="app-brand">
          <h1>UML Behavioral Diagram Studio</h1>
        </div>
        <nav className="diagram-tabs" role="tablist" aria-label="圖表類型切換">
          {TABS.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                className={selected ? 'diagram-tab is-active' : 'diagram-tab'}
                onClick={() => setActiveTab(tab.id)}
              >
                <span>{tab.label}</span>
                <span className="tab-sub">{tab.subtitle}</span>
              </button>
            );
          })}
        </nav>
      </header>

      <div className="workspace-slot" hidden={activeTab !== 'state-machine'}>
        <StateMachineWorkspace isActive={activeTab === 'state-machine'} />
      </div>
      <div className="workspace-slot" hidden={activeTab !== 'sequence'}>
        <SequenceWorkspace isActive={activeTab === 'sequence'} />
      </div>
      <div className="workspace-slot" hidden={activeTab !== 'activity'}>
        <ActivityWorkspace isActive={activeTab === 'activity'} />
      </div>
    </div>
  );
}


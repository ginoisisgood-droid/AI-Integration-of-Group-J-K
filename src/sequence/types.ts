export interface SequenceLifeline {
  id: string;
  x: number;
  label?: string;
  role?: 'participant' | 'actor' | 'boundary' | 'control' | 'entity' | 'database';
  headerWidth?: number;
}

export interface SequenceMessage {
  id: string;
  interaction: string;
  sender: string;
  receiver: string;
  y: number;
  type?: 'synchronous' | 'asynchronous' | 'reply' | 'self' | 'create' | 'destroy' | 'found' | 'lost';
  label?: string;
  guard?: string;
  side?: 'left' | 'right';
}

export interface SequenceFragment {
  id: string;
  type: string;
  origin: 'generated' | 'user';
  x: number;
  y: number;
  width: number;
  height: number;
  messageIds: string[];
  interactions: string[];
  label?: string;
  guard?: string;
  dividers?: number[];
  operands?: Array<{ guard?: string; messageIds?: string[]; dividerY?: number }>;
}

export interface SequenceReference {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  lifelineIds?: string[];
}

export interface SequenceLayoutCost {
  total: number;
  fragmentWidth: number;
  messageLength: number;
  unwantedLifelines: number;
}

export interface SequenceLayoutModel {
  diagramId: string;
  title?: string;
  showFrame?: boolean;
  lifelines: SequenceLifeline[];
  messages: SequenceMessage[];
  fragments: SequenceFragment[];
  references?: SequenceReference[];
  activations?: Array<Record<string, unknown>>;
  notes?: Array<Record<string, unknown>>;
  savedAt?: string;
  layoutMeta?: {
    orderingMethod?: string;
    cost?: SequenceLayoutCost;
  };
}

export interface SequenceRawDiagram {
  diagramId: string;
  title?: string;
  showFrame?: boolean;
  lifelines: Array<string | { id: string; label?: string; role?: string }>;
  messages: Array<Record<string, unknown>>;
  fragments?: Array<Record<string, unknown>>;
  references?: Array<Record<string, unknown>>;
  activations?: Array<Record<string, unknown>>;
  notes?: Array<Record<string, unknown>>;
}

export interface SequenceEditorHandle {
  getModel(): SequenceLayoutModel;
  setModel(nextModel: SequenceLayoutModel): void;
  exportSvg(): string;
  openAddLifeline(): void;
  openAddMessage(): void;
  startDrawMode(type: string): void;
  destroy(): void;
}

export interface SequenceDemoPreset {
  id: string;
  name: string;
  raw: SequenceRawDiagram;
}

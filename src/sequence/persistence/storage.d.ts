import type { SequenceLayoutModel, SequenceRawDiagram } from '../types';

export function saveLayout(model: SequenceLayoutModel, storage?: Storage): SequenceLayoutModel;
export function loadLayout(diagramId: string, storage?: Storage): SequenceLayoutModel | null;
export function deleteSavedLayout(diagramId: string, storage?: Storage): void;
export function loadOrComputeLayout(
  rawDiagram: SequenceRawDiagram,
  computeFn: (raw: SequenceRawDiagram) => SequenceLayoutModel,
  storage?: Storage,
): { model: SequenceLayoutModel; source: 'saved' | 'computed' };
export function serializeLayout(model: SequenceLayoutModel): string;
export function parseImportedJson(
  jsonText: string,
  computeFn: (raw: SequenceRawDiagram) => SequenceLayoutModel,
): { model: SequenceLayoutModel; source: 'imported-layout' | 'imported-raw' };

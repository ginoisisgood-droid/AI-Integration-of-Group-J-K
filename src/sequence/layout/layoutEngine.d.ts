import type { SequenceLayoutModel, SequenceRawDiagram } from '../types';

export function computeInitialLayout(
  rawDiagram: SequenceRawDiagram,
  userConfig?: Record<string, unknown>,
): SequenceLayoutModel;

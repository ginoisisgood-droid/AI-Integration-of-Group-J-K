import type { SequenceEditorHandle, SequenceLayoutModel } from '../types';

export function mountEditor(
  containerEl: HTMLElement,
  initialModel: SequenceLayoutModel,
  options?: {
    onChange?: (model: SequenceLayoutModel) => void;
    isActive?: () => boolean;
  },
): SequenceEditorHandle;

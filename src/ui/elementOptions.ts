/** Names of the UML elements offered by the toolbar and the inspector. */
import type { ElementChoice, VertexChoice } from '../editor/editorActions';
import type { StateNode } from '../types/graph';

export const VERTEX_OPTIONS: { value: VertexChoice; label: string }[] = [
  { value: 'state', label: '狀態 State' },
  { value: 'submachine', label: '子狀態機 Submachine' },
  { value: 'final', label: '最終狀態 Final' },
  { value: 'initial', label: '起始點 Initial' },
  { value: 'choice', label: '選擇點 Choice' },
  { value: 'junction', label: '交會點 Junction' },
  { value: 'fork', label: '分岔 Fork' },
  { value: 'join', label: '匯合 Join' },
  { value: 'shallowHistory', label: '淺歷史 H' },
  { value: 'deepHistory', label: '深歷史 H*' },
  { value: 'entryPoint', label: '入口點 Entry Point' },
  { value: 'exitPoint', label: '出口點 Exit Point' },
  { value: 'terminate', label: '終止點 Terminate' },
];

export const ELEMENT_OPTIONS: { value: ElementChoice; label: string }[] = [
  ...VERTEX_OPTIONS.slice(0, 3),
  { value: 'composite', label: '複合狀態 Composite' },
  ...VERTEX_OPTIONS.slice(3),
];

export function vertexChoiceOf(node: Pick<StateNode, 'umlKind' | 'pseudostateKind'>): VertexChoice {
  if (node.umlKind === 'pseudostate') return node.pseudostateKind ?? 'initial';
  return node.umlKind ?? 'state';
}

export function vertexFields(choice: VertexChoice): Pick<StateNode, 'umlKind' | 'pseudostateKind'> {
  return choice === 'state' || choice === 'submachine' || choice === 'final'
    ? { umlKind: choice, pseudostateKind: undefined }
    : { umlKind: 'pseudostate', pseudostateKind: choice };
}

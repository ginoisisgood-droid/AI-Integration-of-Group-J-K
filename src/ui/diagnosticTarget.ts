import type { Selection } from '../editor/useDiagramInteraction';
import type { StateMachineDocument, UmlDiagnostic } from '../types/graph';

/** The rules `validateUmlDocument` reports on a transition (src/model/umlValidation.ts). */
const TRANSITION_RULES = new Set(
  [
    'initial-trigger-context',
    'pseudostate-trigger',
    'join-trigger',
    'segment-guard',
    'fork-target',
    'join-source',
    'cross-root-region',
    'region-owner',
    'history-default-region',
  ].map((rule) => `uml-${rule}`),
);

/**
 * What a diagnostic is about. It carries only an id, and older files let a state
 * and a transition share one, so the rule that fired decides between the two.
 */
export function diagnosticTarget(doc: StateMachineDocument, issue: UmlDiagnostic): Selection | null {
  const id = issue.elementId;
  if (!id) return null;
  const edge: Selection | null = doc.edges.some((item) => item.id === id)
    ? { type: 'edge', id, waypoint: null }
    : null;
  const shape: Selection | null = doc.nodes.some((item) => item.id === id)
    ? { type: 'node', id }
    : doc.regions.some((item) => item.id === id)
      ? { type: 'region', id }
      : null;
  return TRANSITION_RULES.has(issue.code) ? (edge ?? shape) : (shape ?? edge);
}

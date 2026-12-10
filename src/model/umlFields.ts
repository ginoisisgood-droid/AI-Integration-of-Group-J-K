import type {
  Point,
  RegionNode,
  StateNode,
  TransitionEdge,
  InternalTransition,
  StateBehaviors,
} from '../types/graph';

type RecordValue = Record<string, unknown>;
export function record(value: unknown, field: string): RecordValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid ' + field);
  return value as RecordValue;
}
export function list(value: unknown, field: string): unknown[] {
  if (!Array.isArray(value)) throw Error('Expected array for ' + field);
  return value;
}
export function id(value: unknown, field = 'id'): string {
  if (typeof value !== 'string' || !value.trim()) throw Error('Invalid ' + field);
  return value;
}
export function point(value: unknown, field: string): Point {
  const p = record(value, field);
  if (typeof p.x !== 'number' || typeof p.y !== 'number' || !Number.isFinite(p.x) || !Number.isFinite(p.y))
    throw Error('Invalid point in ' + field);
  return { x: p.x, y: p.y };
}
function strings(value: unknown, field: string) {
  return list(value, field).map((v) => {
    if (typeof v !== 'string') throw Error('Expected strings in ' + field);
    return v;
  });
}
function choice<const T extends string>(value: unknown, options: readonly T[], field: string): T {
  const match = options.find((x) => x === value);
  if (!match) throw Error('Invalid ' + field);
  return match;
}
function transition(raw: RecordValue): Omit<InternalTransition, 'id'> {
  const out: Omit<InternalTransition, 'id'> = {};
  if (raw.triggers !== undefined) out.triggers = strings(raw.triggers, 'triggers');
  for (const key of ['guard', 'effect', 'sourceText', 'sourceInteractionId'] as const) {
    const value = raw[key];
    if (value === undefined) continue;
    if (typeof value !== 'string') throw Error('Invalid ' + key);
    out[key] = value;
  }
  return out;
}
export function edgeFields(raw: RecordValue): Partial<TransitionEdge> {
  const out: Partial<TransitionEdge> = transition(raw);
  if (raw.labelOffset !== undefined) out.labelOffset = point(raw.labelOffset, 'labelOffset');
  return out;
}
function common(raw: RecordValue) {
  const out: Pick<StateNode, 'anonymous' | 'behaviors' | 'internalTransitions'> = {};
  if (raw.anonymous !== undefined) {
    if (typeof raw.anonymous !== 'boolean') throw Error('Invalid anonymous');
    out.anonymous = raw.anonymous;
  }
  if (raw.behaviors !== undefined) {
    const b = record(raw.behaviors, 'behaviors');
    const behaviors: StateBehaviors = {};
    for (const key of ['entry', 'do', 'exit', 'defer'] as const)
      if (b[key] !== undefined) behaviors[key] = strings(b[key], key);
    if (b.invariant !== undefined) {
      if (typeof b.invariant !== 'string') throw Error('Invalid invariant');
      behaviors.invariant = b.invariant;
    }
    out.behaviors = behaviors;
  }
  if (raw.internalTransitions !== undefined) {
    out.internalTransitions = list(raw.internalTransitions, 'internalTransitions').map((v) => {
      const t = record(v, 'internal transition');
      return { id: id(t.id), ...transition(t) };
    });
  }
  return out;
}
export function nodeFields(raw: RecordValue): Partial<StateNode> {
  const out: Partial<StateNode> = common(raw);
  if (raw.umlKind !== undefined)
    out.umlKind = choice(raw.umlKind, ['state', 'submachine', 'final', 'pseudostate'], 'umlKind');
  if (raw.pseudostateKind !== undefined)
    out.pseudostateKind = choice(
      raw.pseudostateKind,
      [
        'initial',
        'choice',
        'junction',
        'fork',
        'join',
        'shallowHistory',
        'deepHistory',
        'entryPoint',
        'exitPoint',
        'terminate',
      ],
      'pseudostateKind',
    );
  if (raw.submachine !== undefined) {
    const s = record(raw.submachine, 'submachine');
    out.submachine = { id: id(s.id, 'submachine.id') };
    if (s.displayName !== undefined) {
      if (typeof s.displayName !== 'string') throw Error('Invalid submachine.displayName');
      out.submachine.displayName = s.displayName;
    }
  }
  return out;
}
export function regionFields(raw: RecordValue): Partial<RegionNode> {
  const out: Partial<RegionNode> = common(raw);
  if (raw.role !== undefined) out.role = choice(raw.role, ['composite', 'orthogonal-region'], 'role');
  if (raw.separatorSegments !== undefined)
    out.separatorSegments = list(raw.separatorSegments, 'separatorSegments').map((pair) => {
      if (!Array.isArray(pair) || pair.length !== 2) throw Error('Invalid separator segment');
      return [point(pair[0], 'separator start'), point(pair[1], 'separator end')];
    });
  return out;
}

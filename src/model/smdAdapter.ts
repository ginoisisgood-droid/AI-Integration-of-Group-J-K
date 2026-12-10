import { computeUmlNodeSize } from '../editor/umlGeometry';
import type { StateMachineDocument, StateNode, TransitionEdge } from '../types/graph';
import { commonRegion, endpointRegionChain } from './regionHierarchy';
import { edgeFields, id, list, nodeFields, record, regionFields } from './umlFields';

// Group N 0.1.0-draft stores transitions inside regions. Resolve endpoints only
// after visiting the whole tree, since they can point into later sibling regions.
export function importSmd(raw: unknown): StateMachineDocument {
  const root = record(raw, 'SMD');
  if (root.schemaVersion !== '0.1.0-draft') throw Error('Unsupported SMD version');
  if (root.displayName !== undefined && typeof root.displayName !== 'string') {
    throw Error('Invalid SMD displayName');
  }
  const owners: Record<string, string | null> = Object.create(null);
  const doc: StateMachineDocument = {
    schemaVersion: '1.1',
    layoutApplied: false,
    nodes: [],
    edges: [],
    regions: [],
    metadata: {
      smdId: id(root.id),
      ...(root.displayName === undefined ? {} : { displayName: root.displayName }),
      smdOwners: owners,
    },
  };
  const ids = new Set<string>();
  const endpoints = new Set<string>();
  function unique(value: unknown) {
    const key = id(value);
    if (ids.has(key)) throw Error('Duplicate SMD id: ' + key);
    ids.add(key);
    return key;
  }
  function name(v: Record<string, unknown>) {
    if (v.displayName !== undefined && typeof v.displayName !== 'string') throw Error('Invalid displayName');
    const label = v.displayName ?? '';
    return { label, anonymous: !label.trim() };
  }
  function visit(input: unknown, parentId: string | null) {
    const regions = list(input, 'regions');
    if (!regions.length) throw Error('Missing SMD region');
    for (const value of regions) {
      const r = record(value, 'region');
      const key = unique(r.id);
      const title = name(r);
      let regionId = parentId;
      if (regions.length > 1 || !title.anonymous) {
        regionId = key;
        doc.regions.push({
          id: key,
          parentId,
          ...title,
          role: 'orthogonal-region',
          x: 0,
          y: 0,
          width: 0,
          height: 0,
          collapsed: false,
          collapsedRadius: 36,
        });
      }
      for (const item of list(r.vertices, 'vertices')) {
        const v = record(item, 'vertex');
        const vertexId = unique(v.id);
        endpoints.add(vertexId);
        const title = name(v);
        if (v.kind === 'composite') {
          doc.regions.push({
            ...regionFields(v),
            ...title,
            id: vertexId,
            parentId: regionId,
            role: 'composite',
            x: 0,
            y: 0,
            width: 0,
            height: 0,
            collapsed: false,
            collapsedRadius: 36,
          });
          visit(v.regions, vertexId);
        } else {
          const fields = nodeFields({ ...v, umlKind: id(v.kind, 'kind') });
          if (v.regions !== undefined) throw Error('Only composites can contain regions: ' + vertexId);
          if (v.kind === 'pseudostate' && !fields.pseudostateKind)
            throw Error('Missing pseudostateKind: ' + vertexId);
          if (v.kind === 'submachine' && !fields.submachine) throw Error('Missing submachine: ' + vertexId);
          const node: StateNode = {
            ...fields,
            ...title,
            id: vertexId,
            regionId,
            x: 0,
            y: 0,
            width: 0,
            height: 0,
            isUserCreated: false,
          };
          doc.nodes.push({ ...node, ...computeUmlNodeSize(node) });
        }
      }
      for (const item of list(r.transitions, 'transitions')) {
        const t = record(item, 'transition');
        const edge: TransitionEdge = {
          ...edgeFields(t),
          id: unique(t.id),
          source: id(t.sourceId, 'sourceId'),
          target: id(t.targetId, 'targetId'),
          waypoints: [],
          isUserCreated: false,
        };
        owners[edge.id] = regionId;
        doc.edges.push(edge);
      }
    }
  }
  visit(root.regions, null);
  for (const e of doc.edges)
    if (!endpoints.has(e.source) || !endpoints.has(e.target)) throw Error('Unknown SMD endpoint on ' + e.id);
  const chain = endpointRegionChain(doc);
  // Remember the original common region so a source-file warning does not
  // turn into an unfixable warning when the editor re-parents the endpoints.
  doc.metadata = {
    ...doc.metadata,
    smdOriginalCommonOwners: Object.fromEntries(
      doc.edges.map((edge) => [edge.id, commonRegion(chain(edge.source), chain(edge.target))]),
    ),
  };
  return doc;
}

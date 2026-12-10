import { expect, it } from 'vitest';
import { backend as b } from '../src/editor/backend';
import parallel from '../fixtures/uml-orthogonal.smd.json';

it('reports invalid topology while still allowing a save and reload', () => {
  const doc = b.importExternalGraph({
    nodes: [
      { id: 'a', umlKind: 'pseudostate', pseudostateKind: 'initial' },
      { id: 'b', umlKind: 'pseudostate', pseudostateKind: 'initial' },
      { id: 'f', umlKind: 'final' },
    ],
    edges: [
      { source: 'a', target: 'f', triggers: ['start'], guard: 'ready' },
      { source: 'a', target: 'b' },
      { source: 'f', target: 'b' },
    ],
  });
  const issues = b.validateUmlDocument(doc);
  expect(issues.map((d) => d.code)).toEqual(
    expect.arrayContaining([
      'uml-initial-trigger-context',
      'uml-segment-guard',
      'uml-duplicate-region-pseudostate',
      'uml-pseudostate-outgoing',
      'uml-final-outgoing',
      'uml-initial-incoming-context',
    ]),
  );
  expect(issues.find((d) => d.code === 'uml-initial-trigger-context')?.severity).toBe('warning');
  expect(b.validateUmlDocument(b.loadSavedDocument(b.exportDocument(doc)))).toEqual(issues);
});

it('checks both sides of forks and joins', () => {
  const doc = b.importExternalGraph(parallel);
  expect(b.validateUmlDocument(doc)).toEqual([]);
  const fork = doc.nodes.find((n) => n.pseudostateKind === 'fork')!;
  const join = doc.nodes.find((n) => n.pseudostateKind === 'join')!;
  const branches = doc.edges.filter((e) => e.source === fork.id);
  branches[0].target = branches[1].target;
  branches[0].triggers = ['go'];
  const incoming = doc.edges.filter((e) => e.target === join.id);
  incoming[0].source = incoming[1].source;
  incoming[0].guard = 'ok';
  incoming[0].triggers = ['go'];
  expect(b.validateUmlDocument(doc).map((d) => d.code)).toEqual(
    expect.arrayContaining([
      'uml-fork-orthogonal-regions',
      'uml-join-orthogonal-regions',
      'uml-join-trigger',
      'uml-pseudostate-trigger',
      'uml-segment-guard',
    ]),
  );
});

it('flags missing owners, incomplete branches and inconsistent machine names', () => {
  const doc = b.importExternalGraph({
    nodes: [
      ...['entryPoint', 'join', 'fork'].map((k) => ({ id: k, umlKind: 'pseudostate', pseudostateKind: k })),
      ...['A', 'B'].map((id) => ({ id, umlKind: 'submachine', submachine: { id: 'shared', displayName: id } })),
    ],
    edges: [],
  });
  expect(b.validateUmlDocument(doc).map((d) => d.code)).toEqual([
    'uml-boundary-owner-context',
    'uml-join-incomplete',
    'uml-fork-incomplete',
    'uml-submachine-name-conflict',
  ]);
});

it('detects a pseudostate with missing subtype on the branched side of a fork or join', () => {
  const doc = b.importExternalGraph({
    nodes: [
      { id: 'fork', umlKind: 'pseudostate', pseudostateKind: 'fork' },
      { id: 'join', umlKind: 'pseudostate', pseudostateKind: 'join' },
      { id: 'unknown', umlKind: 'pseudostate' },
    ],
    edges: [
      { source: 'fork', target: 'unknown' },
      { source: 'unknown', target: 'join' },
    ],
  });
  expect(b.validateUmlDocument(doc).map((d) => d.code)).toEqual(
    expect.arrayContaining(['uml-fork-target', 'uml-join-source']),
  );
});

it('reports the original SMD owner only while the endpoints stay in that hierarchy', () => {
  const imported = b.importExternalGraph({
    schemaVersion: '0.1.0-draft',
    id: 'machine',
    regions: [
      {
        id: 'root',
        vertices: [
          {
            id: 'container',
            kind: 'composite',
            regions: [
              {
                id: 'inner',
                vertices: [
                  { id: 'a', kind: 'state' },
                  { id: 'b', kind: 'state' },
                ],
                transitions: [],
              },
            ],
          },
        ],
        transitions: [{ id: 'edge', sourceId: 'a', targetId: 'b' }],
      },
    ],
  });
  const ownerWarnings = (doc: typeof imported) =>
    b.validateUmlDocument(doc).filter((d) => d.code === 'uml-region-owner');
  expect(ownerWarnings(imported).map((d) => d.elementId)).toEqual(['edge']);
  expect(ownerWarnings(b.loadSavedDocument(b.exportDocument(imported)))).toHaveLength(1);
  const moved = b.addRegion(imported, {
    id: 'lane',
    parentId: 'container',
    role: 'orthogonal-region',
    x: 0,
    y: 0,
    width: 240,
    height: 160,
  });
  moved.nodes = moved.nodes.map((n) => ({ ...n, regionId: 'lane' }));
  expect(ownerWarnings(moved)).toEqual([]);
  expect(ownerWarnings(b.loadSavedDocument(b.exportDocument(moved)))).toEqual([]);
  const olderSave = structuredClone(moved);
  delete olderSave.metadata?.smdOriginalCommonOwners;
  expect(ownerWarnings(olderSave)).toEqual([]);
});

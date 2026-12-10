import { expect, it } from 'vitest';
import { backend as b } from '../src/editor/backend';
import { openExternalGraph } from '../src/editor/session';

it('round-trips an edited diagram through both open commands without rearranging it', () => {
  const doc = b.importExternalGraph({
    nodes: [{ id: 'n', umlKind: 'state', behaviors: { entry: ['start'] } }],
    regions: [
      {
        id: 'r',
        role: 'composite',
        separatorSegments: [
          [
            { x: 1, y: 2 },
            { x: 8, y: 2 },
          ],
        ],
      },
    ],
    edges: [
      {
        id: 'e',
        source: 'n',
        target: 'r',
        triggers: ['go'],
        guard: 'ok',
        effect: 'save',
        sourceText: 'raw',
        labelOffset: { x: -3, y: 7 },
      },
    ],
  });
  doc.nodes[0].x = -12.5;
  doc.regions[0].collapsed = true;
  doc.regions[0].collapsedPosition = { x: 19, y: 47 };
  doc.edges[0].waypoints = [{ x: 5, y: -22 }];
  const saved = b.exportDocument(doc);
  const expected = { ...doc, schemaVersion: '1.1', layoutApplied: true };
  expect(b.loadSavedDocument(saved)).toEqual(expected);
  expect(openExternalGraph(saved)).toMatchObject({ doc: expected, comparison: null });
  expect(doc.layoutApplied).toBe(false);
});

it('reads version 1.0 and upgrades only on save', () => {
  const old = { schemaVersion: '1.0', layoutApplied: true, nodes: [], regions: [], edges: [] };
  expect(b.loadSavedDocument(old)).toEqual(old);
  expect(JSON.parse(b.exportDocument(b.loadSavedDocument(old))).schemaVersion).toBe('1.1');
  expect(() => b.loadSavedDocument({ ...old, schemaVersion: '2.0' })).toThrow(/Unsupported/);
});

it('rejects corrupt stored label coordinates', () => {
  const doc = b.importExternalGraph({ nodes: [{ id: 'n' }], edges: [{ source: 'n', target: 'n' }] });
  doc.edges[0].labelOffset = { x: 0, y: Infinity };
  expect(() => b.loadSavedDocument(b.exportDocument(doc))).toThrow(/labelOffset/);
});

it('retains legacy ID labels without showing IDs for unnamed UML symbols', () => {
  const { nodes } = b.importExternalGraph({
    nodes: [
      { id: 'legacy' },
      { id: 'initial', umlKind: 'pseudostate', pseudostateKind: 'initial' },
      { id: 'final', umlKind: 'final' },
      { id: 'named', umlKind: 'final', label: 'Complete' },
    ],
    edges: [],
  });
  expect(nodes.map((n) => n.label)).toEqual(['legacy', '', '', 'Complete']);
});

import { expect, it } from 'vitest';
import { backend as b } from '../src/editor/backend';

const graph = () =>
  b.importExternalGraph({
    nodes: [{ id: 'a' }],
    regions: [{ id: 'outer' }, { id: 'inner', parentId: 'outer' }],
    edges: [{ id: 'e', source: 'inner', target: 'a', guard: 'ok', labelOffset: { x: 1, y: 2 } }],
  });

it('redirects composite endpoints to the outermost collapsed ancestor and restores the route', () => {
  const doc = b.updateEdgeWaypoints(graph(), 'e', [{ x: 2, y: 3 }]);
  const initial = b.projectVisibleGraph(doc);
  expect(initial.regions.every((r) => r.role === 'composite')).toBe(true);
  expect(initial.edges[0]).toMatchObject({ displaySource: 'inner', guard: 'ok', isRedirected: false });
  const inner = b.toggleRegionCollapse(doc, 'inner');
  expect(b.projectVisibleGraph(inner).edges[0]).toMatchObject({
    displaySource: 'inner',
    isRedirected: true,
    waypoints: [],
  });
  const both = b.toggleRegionCollapse(inner, 'outer');
  expect(b.projectVisibleGraph(both).edges[0].displaySource).toBe('outer');
  expect(b.projectVisibleGraph(b.toggleRegionCollapse(b.toggleRegionCollapse(both, 'outer'), 'inner'))).toEqual(
    initial,
  );
});

it('sizes and drags the same proxy for long Chinese labels', () => {
  const doc = b.toggleRegionCollapse(
    b.updateRegionProperties(graph(), 'outer', { label: '這是一個需要更多空間的複合狀態名稱' }),
    'outer',
  );
  const proxy = b.projectVisibleGraph(b.moveNode(doc, 'outer', 11, 22)).nodes.find((n) => n.id === 'outer')!;
  expect(proxy.width).toBeGreaterThan(180);
  expect(proxy).toMatchObject({ x: 11, y: 22, height: proxy.width, radius: proxy.width / 2 });
});

it('counts lengths and crossings for region endpoints without counting containers as overlaps', () => {
  const doc = b.importExternalGraph({
    nodes: [],
    regions: ['a', 'b', 'c', 'd'].map((id) => ({ id })),
    edges: [
      { source: 'a', target: 'b' },
      { source: 'c', target: 'd' },
    ],
  });
  [
    [0, 0],
    [3, 4],
    [3, 0],
    [0, 4],
  ].forEach(([x, y], i) => Object.assign(doc.regions[i], { x, y }));
  expect(b.evaluateLayout(doc)).toMatchObject({ edgeCrossings: 1, totalEdgeLength: 10, nodeOverlaps: 0 });
});

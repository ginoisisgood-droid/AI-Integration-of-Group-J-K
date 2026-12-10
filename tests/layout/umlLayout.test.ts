import { describe, expect, it } from 'vitest';
import { drawEdges } from '../../src/editor/geometry';
import {
  boxesOverlap,
  computeCompositeHeaderHeight,
  computeNodeLabelBox,
  computeRegionLabelBox,
  computeUmlNodeSize,
  strokeBox,
  type RectBox,
} from '../../src/editor/umlGeometry';
import { computeLayout } from '../../src/layout';
import { center } from '../../src/layout/edgeRouting';
import { importExternalGraph } from '../../src/model';
import type {
  LayoutDirection,
  PseudostateKind,
  RegionNode,
  StateMachineDocument,
  StateNode,
  TransitionEdge,
  UmlVertexKind,
  VisibleGraph,
} from '../../src/types/graph';

function makeNode(
  id: string,
  regionId: string | null,
  extra: Partial<StateNode> & { umlKind?: UmlVertexKind; pseudostateKind?: PseudostateKind } = {},
): StateNode {
  return {
    id,
    regionId,
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    ...extra,
  };
}

function makeRegion(id: string, parentId: string | null, extra: Partial<RegionNode> = {}): RegionNode {
  return {
    id,
    parentId,
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    collapsed: false,
    ...extra,
  };
}

function makeEdge(
  id: string,
  source: string,
  target: string,
  extra: Partial<TransitionEdge> = {},
): TransitionEdge {
  return {
    id,
    source,
    target,
    waypoints: [],
    ...extra,
  };
}

function makeDoc(
  nodes: StateNode[],
  edges: TransitionEdge[],
  regions: RegionNode[] = [],
): StateMachineDocument {
  return {
    schemaVersion: '1.1',
    layoutApplied: false,
    nodes,
    edges,
    regions,
  };
}

function toVisibleGraph(doc: StateMachineDocument): VisibleGraph {
  return {
    nodes: doc.nodes.map((n) => ({ ...n, kind: 'state' })),
    regions: doc.regions.map((r) => ({
      id: r.id,
      label: r.label,
      parentId: r.parentId,
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      role: r.role,
      behaviors: r.behaviors,
      internalTransitions: r.internalTransitions,
      anonymous: r.anonymous,
      separatorSegments: r.separatorSegments,
    })),
    edges: doc.edges.map((e) => ({
      ...e,
      originalSource: e.source,
      originalTarget: e.target,
      displaySource: e.source,
      displayTarget: e.target,
      isRedirected: false,
    })),
  };
}

function expectNoNodeOverlaps(nodes: StateNode[]) {
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      expect(
        boxesOverlap(nodes[i], nodes[j], 1e-6),
        `Expected ${nodes[i].id} and ${nodes[j].id} not to overlap`,
      ).toBe(false);
    }
  }
}

function expectInsideBox(outer: RectBox, inner: RectBox, margin = 0) {
  expect(inner.x).toBeGreaterThanOrEqual(outer.x + margin - 1e-6);
  expect(inner.y).toBeGreaterThanOrEqual(outer.y + margin - 1e-6);
  expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width - margin + 1e-6);
  expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height - margin + 1e-6);
}

describe('UML-aware hierarchical layout', () => {
  it.each(['LR', 'TB'] as const)(
    'places pseudostates and aligns entryPoint/exitPoint flush onto composite borders in %s',
    (direction: LayoutDirection) => {
      const doc = makeDoc(
        [
          makeNode('v1', null, { umlKind: 'pseudostate', pseudostateKind: 'initial' }),
          makeNode('v2', null, { umlKind: 'state', label: 'Idle' }),
          makeNode('v3', null, { umlKind: 'pseudostate', pseudostateKind: 'choice' }),
          makeNode('v5', 'session', { umlKind: 'pseudostate', pseudostateKind: 'shallowHistory' }),
          makeNode('v6', 'session', { umlKind: 'pseudostate', pseudostateKind: 'deepHistory' }),
          makeNode('v7', 'session', { umlKind: 'pseudostate', pseudostateKind: 'entryPoint' }),
          makeNode('v8', 'session', { umlKind: 'state', label: 'Active' }),
          makeNode('v9', 'session', { umlKind: 'pseudostate', pseudostateKind: 'exitPoint' }),
          makeNode('v10', null, { umlKind: 'pseudostate', pseudostateKind: 'junction' }),
          makeNode('v11', null, { umlKind: 'pseudostate', pseudostateKind: 'terminate' }),
          makeNode('v12', null, { umlKind: 'final' }),
        ],
        [
          makeEdge('t1', 'v7', 'v8'),
          makeEdge('t2', 'v8', 'v9', { triggers: ['stop'] }),
          makeEdge('t3', 'v5', 'v8'),
          makeEdge('t4', 'v6', 'v8'),
          makeEdge('t5', 'v1', 'v2'),
          makeEdge('t6', 'v2', 'v3', { triggers: ['start'] }),
          makeEdge('t7', 'v10', 'v11'),
          makeEdge('t8', 'v3', 'v7', { guard: 'permitted' }),
          makeEdge('t9', 'v3', 'v10', { guard: '!permitted' }),
          makeEdge('t10', 'v2', 'v5', { triggers: ['resume'] }),
          makeEdge('t11', 'v2', 'v6', { triggers: ['restore'] }),
          makeEdge('t12', 'v9', 'v12'),
        ],
        [makeRegion('session', null, { label: 'Session', role: 'composite' })],
      );

      const original = structuredClone(doc);
      const { document: result } = computeLayout(doc, { direction });
      expect(doc).toEqual(original);
      expectNoNodeOverlaps(result.nodes);

      const byId = new Map(result.nodes.map((n) => [n.id, n]));
      const session = result.regions[0];
      const entry = byId.get('v7')!;
      const exit = byId.get('v9')!;
      const entryCenter = center(entry);
      const exitCenter = center(exit);

      if (direction === 'LR') {
        expect(Math.abs(entryCenter.x - session.x)).toBeLessThanOrEqual(0.1);
        expect(Math.abs(exitCenter.x - (session.x + session.width))).toBeLessThanOrEqual(0.1);
        expect(entryCenter.y).toBeGreaterThan(session.y);
        expect(entryCenter.y).toBeLessThan(session.y + session.height);
      } else {
        expect(Math.abs(entryCenter.y - session.y)).toBeLessThanOrEqual(0.1);
        expect(Math.abs(exitCenter.y - (session.y + session.height))).toBeLessThanOrEqual(0.1);
        expect(entryCenter.x).toBeGreaterThan(session.x);
        expect(entryCenter.x).toBeLessThan(session.x + session.width);
        const sessionLabelBox = computeRegionLabelBox(session)!;
        expect(boxesOverlap(entry, sessionLabelBox)).toBe(false);
      }

      // External approach into entryPoint & internal departure from entryPoint stay on respective sides.
      const extIntoEntry = result.edges.find((e) => e.id === 't8')!;
      const intFromEntry = result.edges.find((e) => e.id === 't1')!;
      const drawn = drawEdges(toVisibleGraph(result));
      const extDrawn = drawn.find((d) => d.edge.id === 't8')!;
      const intDrawn = drawn.find((d) => d.edge.id === 't1')!;
      expect(extDrawn.points.length).toBeGreaterThanOrEqual(2);
      expect(intDrawn.points.length).toBeGreaterThanOrEqual(2);
      if (extIntoEntry.waypoints.length > 0) {
        const approach = extIntoEntry.waypoints.at(-1)!;
        expect(direction === 'LR' ? approach.x < entryCenter.x : approach.y < entryCenter.y).toBe(true);
      }
      if (intFromEntry.waypoints.length > 0) {
        const leave = intFromEntry.waypoints[0];
        expect(direction === 'LR' ? leave.x > entryCenter.x : leave.y > entryCenter.y).toBe(true);
      }
    },
  );

  it.each(['LR', 'TB'] as const)(
    'stacks orthogonal regions seamlessly, generates named separator gaps, and splits fork/join bars cleanly in %s',
    (direction: LayoutDirection) => {
      const doc = makeDoc(
        [
          makeNode('v1', null, { umlKind: 'pseudostate', pseudostateKind: 'initial' }),
          makeNode('v2', null, { umlKind: 'state', label: 'Waiting' }),
          makeNode('v3', null, { umlKind: 'pseudostate', pseudostateKind: 'fork' }),
          makeNode('v5', 'r2', { umlKind: 'state', label: 'Collecting' }),
          makeNode('v6', 'r2', { umlKind: 'state', label: 'Collected' }),
          makeNode('v7', 'r3', { umlKind: 'state', behaviors: { do: ['monitor()'] }, anonymous: true }),
          makeNode('v8', 'r3', { umlKind: 'state', label: 'Monitored' }),
          makeNode('v9', null, { umlKind: 'pseudostate', pseudostateKind: 'join' }),
          makeNode('v10', null, { umlKind: 'state', label: 'Ready' }),
          makeNode('v11', null, { umlKind: 'final' }),
        ],
        [
          makeEdge('t1', 'v5', 'v6', { triggers: ['collected'] }),
          makeEdge('t2', 'v7', 'v8', { triggers: ['monitored'] }),
          makeEdge('t3', 'v1', 'v2'),
          makeEdge('t4', 'v2', 'v3', { triggers: ['begin'] }),
          makeEdge('t5', 'v9', 'v10'),
          makeEdge('t6', 'v10', 'v11', { triggers: ['finish'] }),
          makeEdge('t7', 'v3', 'v5'),
          makeEdge('t8', 'v3', 'v7'),
          makeEdge('t9', 'v6', 'v9'),
          makeEdge('t10', 'v8', 'v9'),
        ],
        [
          makeRegion('operating', null, { label: 'Operating', role: 'composite' }),
          makeRegion('r2', 'operating', { role: 'orthogonal-region' }),
          makeRegion('r3', 'operating', { label: 'Monitoring', role: 'orthogonal-region' }),
        ],
      );

      const { document: result } = computeLayout(doc, { direction });
      expectNoNodeOverlaps(result.nodes);

      const fork = result.nodes.find((n) => n.id === 'v3')!;
      const join = result.nodes.find((n) => n.id === 'v9')!;
      if (direction === 'LR') {
        expect({ width: fork.width, height: fork.height }).toEqual({ width: 14, height: 48 });
        expect({ width: join.width, height: join.height }).toEqual({ width: 14, height: 48 });
      } else {
        expect({ width: fork.width, height: fork.height }).toEqual({ width: 48, height: 14 });
        expect({ width: join.width, height: join.height }).toEqual({ width: 48, height: 14 });
      }

      const regMap = new Map(result.regions.map((r) => [r.id, r]));
      const operating = regMap.get('operating')!;
      const r2 = regMap.get('r2')!;
      const r3 = regMap.get('r3')!;
      expectInsideBox(operating, r2);
      expectInsideBox(operating, r3);

      if (direction === 'LR') {
        expect(r3.y).toBeCloseTo(r2.y + r2.height, 6);
        expect(r2.width).toBeCloseTo(r3.width, 6);
      } else {
        expect(r3.x).toBeCloseTo(r2.x + r2.width, 6);
        expect(r2.height).toBeCloseTo(r3.height, 6);
      }

      expect(r2.separatorSegments).toBeUndefined();
      expect(r3.separatorSegments).toHaveLength(2);
      const [segA, segB] = r3.separatorSegments!;
      const r3LabelBox = computeRegionLabelBox(r3)!;
      const gapCx = (segA[1].x + segB[0].x) / 2;
      const gapCy = (segA[1].y + segB[0].y) / 2;
      expect(r3LabelBox.x + r3LabelBox.width / 2).toBeCloseTo(gapCx, 6);
      expect(r3LabelBox.y + r3LabelBox.height / 2).toBeCloseTo(gapCy, 6);
      if (direction === 'LR') {
        expect(segA[0].y).toBeCloseTo(r3.y, 6);
        expect(segB[1].y).toBeCloseTo(r3.y, 6);
        expect(segA[1].x).toBeLessThan(segB[0].x);
      } else {
        expect(segA[0].x).toBeCloseTo(r3.x, 6);
        expect(segB[1].x).toBeCloseTo(r3.x, 6);
        expect(segA[1].y).toBeLessThan(segB[0].y);
      }

      // Fork branches must leave from distinct ports along the bar.
      const drawn = drawEdges(toVisibleGraph(result));
      const forkDrawn = drawn.filter((d) => d.edge.originalSource === 'v3');
      expect(forkDrawn).toHaveLength(2);
      const axis = direction === 'LR' ? 'y' : 'x';
      expect(Math.abs(forkDrawn[0].points[0][axis] - forkDrawn[1].points[0][axis])).toBeGreaterThan(5);
    },
  );

  it.each(['LR', 'TB'] as const)(
    'handles nested orthogonal composites, header compartments, and composite-targeted transitions in %s',
    (direction: LayoutDirection) => {
      const operatingRegion = makeRegion('operating', null, {
        label: 'Operating',
        role: 'composite',
        behaviors: { entry: ['prepare()'], exit: ['release()'], invariant: 'active == true' },
      });
      const doc = makeDoc(
        [
          makeNode('start', null, { umlKind: 'pseudostate', pseudostateKind: 'initial' }),
          makeNode('control-start', 'control-region', { umlKind: 'pseudostate', pseudostateKind: 'initial' }),
          makeNode('motion-start', 'motion-region', { umlKind: 'pseudostate', pseudostateKind: 'initial' }),
          makeNode('move', 'motion-region', {
            umlKind: 'state',
            label: 'Move',
            behaviors: { do: ['step()'], defer: ['pause', 'inspect'] },
          }),
          makeNode('motion-end', 'motion-region', { umlKind: 'final' }),
          makeNode('calibration-start', 'calibration-region', { umlKind: 'pseudostate', pseudostateKind: 'initial' }),
          makeNode('calibrate', 'calibration-region', { umlKind: 'state', label: 'Calibrate' }),
          makeNode('calibration-end', 'calibration-region', { umlKind: 'final' }),
          makeNode('control-end', 'control-region', { umlKind: 'final' }),
          makeNode('monitor-start', 'monitor-region', { umlKind: 'pseudostate', pseudostateKind: 'initial' }),
          makeNode('sample', 'monitor-region', { umlKind: 'state', anonymous: true }),
          makeNode('monitor-end', 'monitor-region', { umlKind: 'final' }),
          makeNode('end', null, { umlKind: 'final' }),
        ],
        [
          makeEdge('begin', 'start', 'operating'),
          makeEdge('finish', 'operating', 'end'),
          makeEdge('control-begin', 'control-start', 'control'),
          makeEdge('control-done', 'control', 'control-end'),
          makeEdge('motion-begin', 'motion-start', 'move'),
          makeEdge('motion-done', 'move', 'motion-end', { triggers: ['done'] }),
          makeEdge('calibration-begin', 'calibration-start', 'calibrate'),
          makeEdge('calibration-done', 'calibrate', 'calibration-end', { triggers: ['calibrated'] }),
          makeEdge('monitor-begin', 'monitor-start', 'sample'),
          makeEdge('monitor-stop', 'sample', 'monitor-end', {
            triggers: ['done'],
            guard: 'ok',
            effect: 'flush()',
          }),
        ],
        [
          operatingRegion,
          makeRegion('control-region', 'operating', { role: 'orthogonal-region' }),
          makeRegion('control', 'control-region', { role: 'composite', anonymous: true }),
          makeRegion('motion-region', 'control', { role: 'orthogonal-region' }),
          makeRegion('calibration-region', 'control', { label: 'Calibration', role: 'orthogonal-region' }),
          makeRegion('monitor-region', 'operating', { label: 'Monitoring', role: 'orthogonal-region' }),
        ],
      );

      const { document: result } = computeLayout(doc, { direction });
      expectNoNodeOverlaps(result.nodes);

      const regMap = new Map(result.regions.map((r) => [r.id, r]));
      const operating = regMap.get('operating')!;
      const controlRegion = regMap.get('control-region')!;
      const control = regMap.get('control')!;
      const monitorRegion = regMap.get('monitor-region')!;

      const headerH = computeCompositeHeaderHeight(operatingRegion);
      expect(headerH).toBeGreaterThan(60);
      expect(controlRegion.y - operating.y).toBeGreaterThanOrEqual(headerH);
      expectInsideBox(operating, monitorRegion);
      expectInsideBox(controlRegion, control);

      for (const orthId of ['calibration-region', 'monitor-region']) {
        const orth = regMap.get(orthId)!;
        const orthLabelBox = computeRegionLabelBox(orth);
        if (orthLabelBox) {
          for (const node of result.nodes) {
            expect(boxesOverlap(orthLabelBox, node)).toBe(false);
          }
          if (orthId === 'monitor-region') {
            expect(boxesOverlap(orthLabelBox, control)).toBe(false);
          }
        }
      }

      // Composite-endpoint edges render full polylines via drawEdges.
      const drawn = drawEdges(toVisibleGraph(result));
      for (const edgeId of ['begin', 'finish', 'control-begin', 'control-done']) {
        const edgeDraw = drawn.find((d) => d.edge.id === edgeId);
        expect(edgeDraw).toBeDefined();
        expect(edgeDraw!.points.length).toBeGreaterThanOrEqual(2);
      }
    },
  );

  it.each(['LR', 'TB'] as const)(
    'handles submachine internal transitions, CJK text, boundary ports in orthogonal child, and zero label collisions in %s',
    (direction: LayoutDirection) => {
      const controllerNode = makeNode('controller', 'control-region', {
        umlKind: 'submachine',
        label: '控制 Control',
        submachine: { id: 'motor-controller-v1', displayName: 'Motor controller' },
        behaviors: { do: ['monitor()'], defer: ['pause'] },
        internalTransitions: [
          {
            id: 'sample',
            triggers: ['sample(period)'],
            guard: '資料有效 && ready',
            effect: 'record()',
          },
        ],
      });
      const doc = makeDoc(
        [
          makeNode('start', null, { umlKind: 'pseudostate', pseudostateKind: 'initial' }),
          makeNode('entry', 'control-region', { umlKind: 'pseudostate', pseudostateKind: 'entryPoint' }),
          makeNode('control-start', 'control-region', { umlKind: 'pseudostate', pseudostateKind: 'initial' }),
          controllerNode,
          makeNode('exit', 'control-region', { umlKind: 'pseudostate', pseudostateKind: 'exitPoint' }),
          makeNode('monitor-start', 'monitor-region', { umlKind: 'pseudostate', pseudostateKind: 'initial' }),
          makeNode('anonymous-monitor', 'monitor-region', { umlKind: 'state', anonymous: true }),
          makeNode('done', null, { umlKind: 'final' }),
        ],
        [
          makeEdge('begin', 'start', 'entry'),
          makeEdge('default-control', 'control-start', 'controller'),
          makeEdge('entered-control', 'entry', 'controller'),
          makeEdge('restart', 'controller', 'controller', { triggers: ['restart'] }),
          makeEdge('exit-control', 'controller', 'exit', { triggers: ['stop'] }),
          makeEdge('monitor-begin', 'monitor-start', 'anonymous-monitor'),
          makeEdge('shutdown', 'exit', 'done'),
        ],
        [
          makeRegion('running', null, {
            label: '運轉 Operating',
            role: 'composite',
            behaviors: { entry: ['initialize()'], exit: ['release()'], invariant: 'powerOn' },
          }),
          makeRegion('control-region', 'running', { role: 'orthogonal-region' }),
          makeRegion('monitor-region', 'running', { label: '監測 Monitoring', role: 'orthogonal-region' }),
        ],
      );

      const { document: result } = computeLayout(doc, { direction });
      expectNoNodeOverlaps(result.nodes);
      // Determinism check
      expect(computeLayout(doc, { direction }).document).toEqual(result);

      const ctrlOut = result.nodes.find((n) => n.id === 'controller')!;
      const expectedMin = computeUmlNodeSize(controllerNode, direction);
      expect(ctrlOut.width).toBeGreaterThanOrEqual(expectedMin.width);
      expect(ctrlOut.height).toBeGreaterThanOrEqual(expectedMin.height);

      // Entry and exit inside orthogonal child align onto outer 'running' border within control-region span.
      const regMap = new Map(result.regions.map((r) => [r.id, r]));
      const running = regMap.get('running')!;
      const controlRegion = regMap.get('control-region')!;
      const entry = result.nodes.find((n) => n.id === 'entry')!;
      const exit = result.nodes.find((n) => n.id === 'exit')!;
      const ec = center(entry);
      const xc = center(exit);
      if (direction === 'LR') {
        expect(Math.abs(ec.x - running.x)).toBeLessThanOrEqual(0.1);
        expect(Math.abs(xc.x - (running.x + running.width))).toBeLessThanOrEqual(0.1);
        expect(ec.y).toBeGreaterThan(controlRegion.y);
        expect(ec.y).toBeLessThan(controlRegion.y + controlRegion.height);
      } else {
        expect(Math.abs(ec.y - running.y)).toBeLessThanOrEqual(0.1);
        expect(Math.abs(xc.y - (running.y + running.height))).toBeLessThanOrEqual(0.1);
        expect(ec.x).toBeGreaterThan(controlRegion.x);
        expect(ec.x).toBeLessThan(controlRegion.x + controlRegion.width);
      }

      // Transition label boxes do not overlap any node box, node label, separator segment, or other edge label.
      const drawn = drawEdges(toVisibleGraph(result));
      const labelBoxes = drawn.flatMap((d) => (d.labelBox ? [d.labelBox] : []));
      expect(labelBoxes.length).toBe(2);

      const obstacles: RectBox[] = [...result.nodes];
      for (const n of result.nodes) {
        const nl = computeNodeLabelBox(n);
        if (nl) obstacles.push(nl);
      }
      for (const r of result.regions) {
        for (const [a, b] of r.separatorSegments ?? []) {
          obstacles.push(strokeBox(a, b, 2));
        }
      }

      for (const box of labelBoxes) {
        for (const obs of obstacles) {
          expect(boxesOverlap(box, obs)).toBe(false);
        }
      }
      for (let i = 0; i < labelBoxes.length; i++) {
        for (let j = i + 1; j < labelBoxes.length; j++) {
          expect(boxesOverlap(labelBoxes[i], labelBoxes[j])).toBe(false);
        }
      }
    },
  );

  it.each(['LR', 'TB'] as const)(
    'safely lays out a mixed orthogonal composite that also contains a direct child state in %s',
    (direction: LayoutDirection) => {
      const doc = makeDoc(
        [
          makeNode('s1', 'orth-a', { umlKind: 'state', label: 'Lane A' }),
          makeNode('s2', 'orth-b', { umlKind: 'state', label: 'Lane B' }),
          makeNode('direct', 'comp', { umlKind: 'state', label: 'Direct Child Very Wide Node Name' }),
        ],
        [makeEdge('e_mix', 'direct', 's1', { triggers: ['sync'] })],
        [
          makeRegion('comp', null, { label: 'Mixed', role: 'composite' }),
          makeRegion('orth-a', 'comp', { role: 'orthogonal-region' }),
          makeRegion('orth-b', 'comp', { label: 'Second Lane', role: 'orthogonal-region' }),
        ],
      );

      const { document: result } = computeLayout(doc, { direction });
      expectNoNodeOverlaps(result.nodes);
      const regMap = new Map(result.regions.map((r) => [r.id, r]));
      const comp = regMap.get('comp')!;
      const orthB = regMap.get('orth-b')!;
      const directNode = result.nodes.find((n) => n.id === 'direct')!;
      expectInsideBox(comp, directNode);
      expectInsideBox(comp, orthB);
      expect(orthB.separatorSegments).toHaveLength(2);
      const [segA, segB] = orthB.separatorSegments!;
      if (direction === 'LR') {
        expect(segA[0].x).toBeCloseTo(comp.x, 6);
        expect(segB[1].x).toBeCloseTo(comp.x + comp.width, 6);
      } else {
        expect(segA[0].y).toBeGreaterThan(comp.y);
        expect(segB[1].y).toBeCloseTo(comp.y + comp.height, 6);
      }
    },
  );

  it('places multiple entryPoints in TB layout without overlapping the composite title or each other', () => {
    const doc = makeDoc(
      [
        makeNode('ep1', 'comp', { umlKind: 'pseudostate', pseudostateKind: 'entryPoint' }),
        makeNode('ep2', 'comp', { umlKind: 'pseudostate', pseudostateKind: 'entryPoint' }),
        makeNode('ep3', 'comp', { umlKind: 'pseudostate', pseudostateKind: 'entryPoint' }),
        makeNode('inner', 'comp', { umlKind: 'state', label: 'Inner' }),
      ],
      [makeEdge('e1', 'ep1', 'inner'), makeEdge('e2', 'ep2', 'inner'), makeEdge('e3', 'ep3', 'inner')],
      [makeRegion('comp', null, { label: 'VeryLongCompositeTitle', role: 'composite' })],
    );
    const { document: result } = computeLayout(doc, { direction: 'TB' });
    const comp = result.regions[0];
    const titleBox = computeRegionLabelBox(comp)!;
    const ports = ['ep1', 'ep2', 'ep3'].map((id) => result.nodes.find((n) => n.id === id)!);
    expectNoNodeOverlaps(ports);
    for (const port of ports) {
      expect(Math.abs(center(port).y - comp.y)).toBeLessThanOrEqual(0.1);
      expect(port.x).toBeGreaterThanOrEqual(comp.x);
      expect(port.x + port.width).toBeLessThanOrEqual(comp.x + comp.width);
      expect(boxesOverlap(port, titleBox)).toBe(false);
    }
  });

  it('preserves explicit small dimensions on imported non-UML nodes after layout', () => {
    const imported = importExternalGraph({
      nodes: [
        { id: 'n1', width: 40, height: 30 },
        { id: 'n2', label: 'Small', width: 40, height: 30 },
      ],
      edges: [{ source: 'n1', target: 'n2' }],
    });
    const { document: result } = computeLayout(imported, { direction: 'LR' });
    for (const node of result.nodes) {
      expect({ width: node.width, height: node.height }).toEqual({ width: 40, height: 30 });
    }
  });

  it('keeps short internal TB transition labels inside their enclosing composite', () => {
    const doc = makeDoc(
      [
        makeNode('a', 'comp', { umlKind: 'state', label: 'Alpha State Waiting For Authorization' }),
        makeNode('b', 'comp', { umlKind: 'state', label: 'Beta State Active Execution Phase' }),
      ],
      [
        makeEdge('t1', 'a', 'b', {
          triggers: ['go'],
          guard: 'authorized',
          effect: 'dispatch()',
        }),
      ],
      [makeRegion('comp', null, { label: 'Controller', role: 'composite' })],
    );
    const { document: result } = computeLayout(doc, { direction: 'TB' });
    const comp = result.regions[0];
    const drawn = drawEdges(toVisibleGraph(result));
    const labelBox = drawn[0].labelBox!;
    expectInsideBox(comp, labelBox);
    for (const node of result.nodes) {
      expect(boxesOverlap(labelBox, node)).toBe(false);
    }
  });

  it('reserves horizontal room around vertical orthogonal region labels in TB layout without overlapping states', () => {
    const doc = makeDoc(
      [
        makeNode('s1', 'r1', { umlKind: 'state', label: 'PrimaryState' }),
        makeNode('s2', 'r2', { umlKind: 'state', label: 'SecondaryState' }),
        makeNode('s3', 'r3', { umlKind: 'state', label: 'TertiaryState' }),
      ],
      [
        makeEdge('e1', 's1', 's1', { triggers: ['tick'] }),
        makeEdge('e2', 's2', 's2', { triggers: ['poll'] }),
      ],
      [
        makeRegion('comp', null, { label: 'System', role: 'composite' }),
        makeRegion('r1', 'comp', { role: 'orthogonal-region' }),
        makeRegion('r2', 'comp', { label: 'Monitoring', role: 'orthogonal-region' }),
        makeRegion('r3', 'comp', { label: 'Calibration', role: 'orthogonal-region' }),
      ],
    );

    const { document: result } = computeLayout(doc, { direction: 'TB' });
    expectNoNodeOverlaps(result.nodes);
    const regMap = new Map(result.regions.map((r) => [r.id, r]));
    const r2 = regMap.get('r2')!;
    const r3 = regMap.get('r3')!;
    expect(r2.separatorSegments).toHaveLength(2);
    expect(r3.separatorSegments).toHaveLength(2);

    const label2 = computeRegionLabelBox(r2)!;
    const label3 = computeRegionLabelBox(r3)!;
    expect(label2).not.toBeNull();
    expect(label3).not.toBeNull();
    expect(boxesOverlap(label2, label3)).toBe(false);

    for (const orthLabel of [label2, label3]) {
      for (const node of result.nodes) {
        expect(boxesOverlap(orthLabel, node)).toBe(false);
      }
    }
  });

  it('keeps entryPoint and exitPoint internal transition labels inside their composite while leaving external labels unconstrained', () => {
    const baseComp = makeRegion('comp', null, { label: 'Controller', role: 'composite' });
    const doc = makeDoc(
      [
        makeNode('start', null, { umlKind: 'pseudostate', pseudostateKind: 'initial' }),
        makeNode('ep', 'comp', { umlKind: 'pseudostate', pseudostateKind: 'entryPoint' }),
        makeNode('s', 'comp', { umlKind: 'state', label: 'Working State Execution Phase' }),
        makeNode('xp', 'comp', { umlKind: 'pseudostate', pseudostateKind: 'exitPoint' }),
        makeNode('done', null, { umlKind: 'final' }),
      ],
      [
        makeEdge('ext_in', 'start', 'ep', { label: 'enter' }),
        makeEdge('int_in', 'ep', 's', {
          triggers: ['initialize'],
          guard: 'ready && valid',
          effect: 'setup()',
        }),
        makeEdge('int_out', 's', 'xp', {
          triggers: ['complete'],
          guard: 'flushed',
          effect: 'teardown()',
        }),
        makeEdge('ext_out', 'xp', 'done'),
      ],
      [baseComp],
    );

    const { document: result } = computeLayout(doc, { direction: 'TB' });
    const comp = result.regions[0];
    const compLabel = computeRegionLabelBox(comp);
    const drawn = drawEdges(toVisibleGraph(result));
    const boxById = new Map(drawn.map((d) => [d.edge.id, d.labelBox]));

    for (const internalId of ['int_in', 'int_out']) {
      const box = boxById.get(internalId)!;
      expect(box).toBeDefined();
      expect(comp.width).toBeGreaterThan(box.width);
      expectInsideBox(comp, box);
      if (compLabel) expect(boxesOverlap(box, compLabel)).toBe(false);
      for (const node of result.nodes) {
        expect(boxesOverlap(box, node)).toBe(false);
      }
    }

    const extBox = boxById.get('ext_in')!;
    expect(extBox).toBeDefined();
    expect(boxesOverlap(comp, extBox)).toBe(false);
    for (const node of result.nodes) {
      expect(boxesOverlap(extBox, node)).toBe(false);
    }

    // Headered composite variant: internal port transition stays below header and inside composite.
    const headerComp = makeRegion('comp', null, {
      label: 'HeaderedController',
      role: 'composite',
      behaviors: { entry: ['init()'] },
    });
    const headerDoc = makeDoc(
      [
        makeNode('ep', 'comp', { umlKind: 'pseudostate', pseudostateKind: 'entryPoint' }),
        makeNode('s', 'comp', { umlKind: 'state', label: 'Active Processing Execution State' }),
      ],
      [
        makeEdge('int_in', 'ep', 's', {
          triggers: ['boot'],
          guard: 'healthy',
          effect: 'arm()',
        }),
      ],
      [headerComp],
    );
    const { document: headerResult } = computeLayout(headerDoc, { direction: 'TB' });
    const headerOut = headerResult.regions[0];
    const headerH = computeCompositeHeaderHeight(headerComp);
    const headerBox = drawEdges(toVisibleGraph(headerResult))[0].labelBox!;
    expect(headerBox).toBeDefined();
    expect(headerOut.width).toBeGreaterThan(headerBox.width);
    expectInsideBox(headerOut, headerBox);
    expect(headerBox.y).toBeGreaterThanOrEqual(headerOut.y + headerH - 1e-6);
    for (const node of headerResult.nodes) {
      expect(boxesOverlap(headerBox, node)).toBe(false);
    }
  });

  it('expands orthogonal lanes for outer pseudostate labels so they stay inside and avoid sibling region labels in TB', () => {
    const doc = makeDoc(
      [
        makeNode('ch', 'r1', {
          umlKind: 'pseudostate',
          pseudostateKind: 'choice',
          label: '檢查設備狀態並選擇下一個處理流程',
        }),
        makeNode('w', 'r2', { umlKind: 'state', label: 'Watch' }),
      ],
      [],
      [
        makeRegion('comp', null, { label: 'Flow', role: 'composite' }),
        makeRegion('r1', 'comp', { role: 'orthogonal-region' }),
        makeRegion('r2', 'comp', { label: 'Monitoring', role: 'orthogonal-region' }),
      ],
    );

    const { document: result } = computeLayout(doc, { direction: 'TB' });
    const regMap = new Map(result.regions.map((r) => [r.id, r]));
    const comp = regMap.get('comp')!;
    const r1 = regMap.get('r1')!;
    const r2 = regMap.get('r2')!;
    const choice = result.nodes.find((n) => n.id === 'ch')!;
    const choiceLabel = computeNodeLabelBox(choice)!;
    const r2Label = computeRegionLabelBox(r2)!;

    expect(choiceLabel).not.toBeNull();
    expect(r2Label).not.toBeNull();
    expectInsideBox(comp, choiceLabel);
    expectInsideBox(r1, choiceLabel);
    expect(boxesOverlap(choiceLabel, r2Label)).toBe(false);
    for (const node of result.nodes) {
      expect(boxesOverlap(r2Label, node)).toBe(false);
    }
  });

  it('preserves visible TB orthogonal separator segments and inside-bounds placement for 12-line region names', () => {
    const multilineLabel = Array.from({ length: 12 }, (_, i) => `Line ${i + 1}`).join('\n');
    const doc = makeDoc(
      [
        makeNode('s1', 'r1', { umlKind: 'state', label: 'Left' }),
        makeNode('s2', 'r2', { umlKind: 'state', label: 'Right' }),
      ],
      [],
      [
        makeRegion('comp', null, { label: 'Multiline', role: 'composite' }),
        makeRegion('r1', 'comp', { role: 'orthogonal-region' }),
        makeRegion('r2', 'comp', { label: multilineLabel, role: 'orthogonal-region' }),
      ],
    );

    const { document: result } = computeLayout(doc, { direction: 'TB' });
    const regMap = new Map(result.regions.map((r) => [r.id, r]));
    const comp = regMap.get('comp')!;
    const r2 = regMap.get('r2')!;
    expect(r2.separatorSegments).toHaveLength(2);
    const [segA, segB] = r2.separatorSegments!;
    expect(segA[1].y - segA[0].y).toBeGreaterThan(0);
    expect(segB[1].y - segB[0].y).toBeGreaterThan(0);

    const r2Label = computeRegionLabelBox(r2)!;
    expect(r2Label).not.toBeNull();
    const gapCx = (segA[1].x + segB[0].x) / 2;
    const gapCy = (segA[1].y + segB[0].y) / 2;
    expect(r2Label.x + r2Label.width / 2).toBeCloseTo(gapCx, 6);
    expect(r2Label.y + r2Label.height / 2).toBeCloseTo(gapCy, 6);
    expectInsideBox(comp, r2Label);
    for (const node of result.nodes) {
      expect(boxesOverlap(r2Label, node)).toBe(false);
    }
  });

  it.each(['TB', 'LR'] as const)(
    'expands composite width so wide CJK internal entryPoint transition labels fit completely inside in %s',
    (direction: LayoutDirection) => {
      const doc = makeDoc(
        [
          makeNode('ep', 'comp', { umlKind: 'pseudostate', pseudostateKind: 'entryPoint' }),
          makeNode('idle', 'comp', { umlKind: 'state', label: 'Idle' }),
        ],
        [
          makeEdge('e_cjk', 'ep', 'idle', {
            triggers: ['初始化流程'],
            guard: '設備連線正常 && 電源可用',
            effect: '讀取目前設定並載入預設參數',
          }),
        ],
        [makeRegion('comp', null, { label: 'Operating', role: 'composite' })],
      );

      const { document: result } = computeLayout(doc, { direction });
      const comp = result.regions[0];
      const compLabel = computeRegionLabelBox(comp);
      const labelBox = drawEdges(toVisibleGraph(result))[0].labelBox!;
      expect(labelBox).toBeDefined();
      expect(comp.width).toBeGreaterThan(labelBox.width);
      expectInsideBox(comp, labelBox);
      if (compLabel) expect(boxesOverlap(labelBox, compLabel)).toBe(false);
      for (const node of result.nodes) {
        expect(boxesOverlap(labelBox, node)).toBe(false);
      }
    },
  );
});

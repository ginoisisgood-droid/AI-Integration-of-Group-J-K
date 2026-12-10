import { describe, expect, it } from 'vitest';
import {
  barBounds,
  clampPointToBarOutline,
  clipToUmlOutline,
  computeCompositeHeaderHeight,
  computeEdgeLabelBox,
  computeLabelSize,
  computeNodeLabelBox,
  computeRegionLabelBox,
  computeUmlNodeSize,
  cornerRadius,
  formatBehaviorLines,
  formatCompartmentLines,
  formatInternalTransitionLines,
  formatTransitionLabel,
  formatVertexTitle,
  normalizeNodeSizeForLayout,
  outlineBoxes,
  placeEdgeLabelAvoidingObstacles,
  strokeBox,
  textWidth,
  wrapTextLines,
  type ClipShape,
} from '../../src/editor/umlGeometry';
import type { StateNode } from '../../src/types/graph';

describe('umlGeometry text measurement and wrapping', () => {
  it('measures ASCII as 0.62*fontSize, CJK as 1.0*fontSize, and ignores combining marks', () => {
    expect(textWidth('abc', 10)).toBeCloseTo(18.6, 6);
    expect(textWidth('運轉', 12)).toBeCloseTo(24, 6);
    expect(textWidth('運轉 Operating', 12)).toBeCloseTo(2 * 12 + 10 * 12 * 0.62, 6);
    // e + combining acute accent should have the width of a single ASCII char.
    expect(textWidth('e\u0301', 10)).toBeCloseTo(6.2, 6);
  });

  it('preserves explicit newlines and wraps long text along word boundaries', () => {
    expect(wrapTextLines('a\n\nb', 68)).toEqual(['a', '', 'b']);
    expect(wrapTextLines('alpha beta gamma delta', 11)).toEqual(['alpha beta', 'gamma delta']);
    expect(wrapTextLines('superlongword', 5)).toEqual(['super', 'longw', 'ord']);
  });
});

describe('umlGeometry UML text formatting', () => {
  it('formats vertex titles respecting anonymous, umlKind, fallback id, and submachine displayName', () => {
    expect(formatVertexTitle({ id: 'n1', label: 'Idle', anonymous: true })).toBe('');
    // Explicit UML vertex without label must not leak internal id.
    expect(formatVertexTitle({ id: 'init_1', umlKind: 'pseudostate', pseudostateKind: 'initial' })).toBe('');
    expect(formatVertexTitle({ id: 's_anon', umlKind: 'state' })).toBe('');
    // Legacy Group M node without umlKind falls back to id when label is absent.
    expect(formatVertexTitle({ id: 'legacy_a' })).toBe('legacy_a');
    expect(
      formatVertexTitle({
        id: 'ctrl',
        label: '控制 Control',
        umlKind: 'submachine',
        submachine: { id: 'motor', displayName: 'Motor controller' },
      }),
    ).toBe('控制 Control: Motor controller');
    expect(
      formatVertexTitle({
        id: 'ctrl2',
        umlKind: 'submachine',
        submachine: { id: 'motor', displayName: 'Motor controller' },
      }),
    ).toBe(': Motor controller');
  });

  it('formats behaviors, internal transitions, compartments, and transition labels', () => {
    const behaviors = {
      invariant: 'speed >= 0',
      exit: ['stopTimer'],
      entry: ['init', 'reset'],
      do: ['pollSensor'],
      defer: ['pause'],
    };
    expect(formatBehaviorLines(behaviors)).toEqual([
      'entry / init',
      '  reset',
      'do / pollSensor',
      'exit / stopTimer',
      'defer pause',
      '{ speed >= 0 }',
    ]);

    const internals = [{ id: 'i1', triggers: ['tick'], guard: 'ready', effect: 'step', sourceText: 'raw' }];
    expect(formatInternalTransitionLines(internals)).toEqual(['tick [ready] / step']);
    expect(formatCompartmentLines({ behaviors, internalTransitions: internals })).toHaveLength(7);

    expect(
      formatTransitionLabel({
        label: 'fallback',
        triggers: ['start', 'resume'],
        guard: '資料有效 && ready',
        effect: 'engage()',
        sourceText: 'override text',
      }),
    ).toBe('override text');
    expect(
      formatTransitionLabel({
        triggers: ['start', 'resume'],
        guard: '資料有效 && ready',
        effect: 'engage()',
      }),
    ).toBe('start, resume [資料有效 && ready] / engage()');
    expect(formatTransitionLabel({ label: 'plain' })).toBe('plain');
    expect(formatTransitionLabel({})).toBe('');
  });
});

describe('umlGeometry sizing, header height, and bars', () => {
  it('computes fixed pseudostate sizes and rotates fork/join with layout direction', () => {
    expect(computeUmlNodeSize({ id: 'i', umlKind: 'pseudostate', pseudostateKind: 'initial' })).toEqual({
      width: 24,
      height: 24,
    });
    expect(computeUmlNodeSize({ id: 'f', umlKind: 'final' })).toEqual({ width: 24, height: 24 });
    expect(computeUmlNodeSize({ id: 'c', umlKind: 'pseudostate', pseudostateKind: 'choice' })).toEqual({
      width: 24,
      height: 24,
    });
    expect(computeUmlNodeSize({ id: 'ep', umlKind: 'pseudostate', pseudostateKind: 'entryPoint' })).toEqual({
      width: 18,
      height: 18,
    });
    expect(computeUmlNodeSize({ id: 'j', umlKind: 'pseudostate', pseudostateKind: 'junction' })).toEqual({
      width: 14,
      height: 14,
    });
    expect(computeUmlNodeSize({ id: 'fk', umlKind: 'pseudostate', pseudostateKind: 'fork' }, 'LR')).toEqual({
      width: 14,
      height: 48,
    });
    expect(computeUmlNodeSize({ id: 'jn', umlKind: 'pseudostate', pseudostateKind: 'join' }, 'TB')).toEqual({
      width: 48,
      height: 14,
    });
  });

  it('grows UML state/submachine size while preserving explicit dimensions on legacy or imported small nodes', () => {
    const legacySmall: StateNode = { id: 'inside', x: 0, y: 0, width: 30, height: 25, regionId: 'child' };
    expect(normalizeNodeSizeForLayout(legacySmall, 'LR')).toEqual({ width: 30, height: 25 });

    const importedLabeledSmall: StateNode = {
      id: 'n1',
      label: 'n1',
      x: 0,
      y: 0,
      width: 40,
      height: 30,
      regionId: null,
    };
    expect(normalizeNodeSizeForLayout(importedLabeledSmall, 'LR')).toEqual({ width: 40, height: 30 });

    const explicitUmlState: StateNode = {
      id: 's1',
      label: 'Active',
      umlKind: 'state',
      x: 0,
      y: 0,
      width: 40,
      height: 30,
      regionId: null,
    };
    const expanded = normalizeNodeSizeForLayout(explicitUmlState, 'LR');
    expect(expanded.width).toBeGreaterThanOrEqual(100);
    expect(expanded.height).toBeGreaterThanOrEqual(48);

    const richState: StateNode = {
      id: 'ctrl',
      label: '控制 Control',
      umlKind: 'submachine',
      submachine: { id: 'm', displayName: 'Motor controller' },
      behaviors: { entry: ['armDrive'], exit: ['disarmDrive'] },
      internalTransitions: [{ id: 'it1', triggers: ['heartbeat'], guard: 'alive', effect: 'ack' }],
      x: 0,
      y: 0,
      width: 80,
      height: 30,
      regionId: null,
    };
    const norm = normalizeNodeSizeForLayout(richState, 'LR');
    expect(norm.width).toBeGreaterThan(180);
    expect(norm.height).toBeGreaterThan(90);
  });

  it('returns 0 composite header height when no behaviors or internal transitions exist', () => {
    expect(computeCompositeHeaderHeight({ label: 'Region' })).toBe(0);
    expect(
      computeCompositeHeaderHeight({
        label: 'Operating',
        behaviors: { entry: ['powerOn'], do: ['supervise'] },
      }),
    ).toBeGreaterThan(50);
  });

  it('computes centered fork/join bar bounds and region/node label boxes', () => {
    const lrBar = barBounds({ x: 10, y: 20, width: 14, height: 48 });
    expect(lrBar.height).toBe(48);
    expect(lrBar.width).toBeGreaterThanOrEqual(6);
    expect(lrBar.x + lrBar.width / 2).toBeCloseTo(17, 6);

    const tbBar = barBounds({ x: 10, y: 20, width: 48, height: 14 });
    expect(tbBar.width).toBe(48);
    expect(tbBar.height).toBeGreaterThanOrEqual(6);
    expect(tbBar.y + tbBar.height / 2).toBeCloseTo(27, 6);

    const regBox = computeRegionLabelBox({ x: 100, y: 50, width: 240, height: 180, label: 'Operating' });
    expect(regBox).not.toBeNull();
    expect(regBox!.x + regBox!.width / 2).toBeCloseTo(220, 6);
    expect(regBox!.y + regBox!.height / 2).toBeCloseTo(50, 6);

    const tbOrthBox = computeRegionLabelBox({
      x: 120,
      y: 20,
      width: 110,
      height: 160,
      label: 'Monitoring',
      role: 'orthogonal-region',
      separatorSegments: [
        [
          { x: 120, y: 20 },
          { x: 120, y: 86 },
        ],
        [
          { x: 120, y: 114 },
          { x: 120, y: 180 },
        ],
      ],
    });
    expect(tbOrthBox).not.toBeNull();
    expect(tbOrthBox!.x + tbOrthBox!.width / 2).toBeCloseTo(120, 6);
    expect(tbOrthBox!.y + tbOrthBox!.height / 2).toBeCloseTo(100, 6);

    const psBox = computeNodeLabelBox({
      id: 'c1',
      x: 100,
      y: 100,
      width: 24,
      height: 24,
      umlKind: 'pseudostate',
      pseudostateKind: 'choice',
      label: 'valid?',
    });
    expect(psBox).not.toBeNull();
    expect(psBox!.y).toBeGreaterThan(124);
  });
});

describe('umlGeometry outline clipping accuracy', () => {
  it('clips circular UML shapes precisely at their drawn radius', () => {
    const kinds = ['initial', 'shallowHistory', 'deepHistory', 'junction', 'entryPoint', 'exitPoint'] as const;
    for (const pseudostateKind of kinds) {
      const size = pseudostateKind === 'junction' ? 14 : pseudostateKind === 'entryPoint' || pseudostateKind === 'exitPoint' ? 18 : 24;
      const shape: ClipShape = {
        x: 100,
        y: 200,
        width: size,
        height: size,
        umlKind: 'pseudostate',
        pseudostateKind,
      };
      const cx = 100 + size / 2;
      const cy = 200 + size / 2;
      const hit = clipToUmlOutline(shape, { x: cx + 100, y: cy + 100 });
      expect(Math.hypot(hit.x - cx, hit.y - cy)).toBeCloseTo(size * 0.5, 6);
    }

    const finalShape: ClipShape = { x: 10, y: 20, width: 24, height: 24, umlKind: 'final' };
    const hitFinal = clipToUmlOutline(finalShape, { x: 22 + 50, y: 32 - 50 });
    expect(Math.hypot(hitFinal.x - 22, hitFinal.y - 32)).toBeCloseTo(24 * 0.48, 6);

    const collapsed: ClipShape = { x: 0, y: 0, width: 72, height: 72, kind: 'collapsed-region', radius: 36 };
    const hitCol = clipToUmlOutline(collapsed, { x: 200, y: 36 });
    expect(hitCol).toEqual({ x: 72, y: 36 });
  });

  it('clips choice diamonds along all 8 compass directions', () => {
    const choice: ClipShape = { x: 50, y: 50, width: 24, height: 24, umlKind: 'pseudostate', pseudostateKind: 'choice' };
    const cx = 62;
    const cy = 62;
    const targets = [
      { x: cx + 100, y: cy },
      { x: cx - 100, y: cy },
      { x: cx, y: cy + 100 },
      { x: cx, y: cy - 100 },
      { x: cx + 100, y: cy + 100 },
      { x: cx - 100, y: cy + 100 },
      { x: cx + 100, y: cy - 100 },
      { x: cx - 100, y: cy - 100 },
    ];
    for (const target of targets) {
      const hit = clipToUmlOutline(choice, target);
      const norm = Math.abs(hit.x - cx) / 12 + Math.abs(hit.y - cy) / 12;
      expect(norm).toBeCloseTo(1, 6);
    }
  });

  it('clips terminate to center and fork/join onto barBounds or clamped perpendicular ports', () => {
    const term: ClipShape = { x: 10, y: 20, width: 24, height: 24, umlKind: 'pseudostate', pseudostateKind: 'terminate' };
    expect(clipToUmlOutline(term, { x: 300, y: 400 })).toEqual({ x: 22, y: 32 });

    const lrFork: ClipShape = { x: 100, y: 100, width: 14, height: 48, umlKind: 'pseudostate', pseudostateKind: 'fork' };
    const lrBar = barBounds(lrFork);
    const lrHit = clipToUmlOutline(lrFork, { x: 300, y: 124 });
    expect(lrHit.x).toBeCloseTo(lrBar.x + lrBar.width, 6);
    expect(lrHit.y).toBeCloseTo(124, 6);

    const upperBranch = clampPointToBarOutline(lrFork, { x: 200, y: 110 });
    expect(upperBranch.x).toBeCloseTo(lrBar.x + lrBar.width, 6);
    expect(upperBranch.y).toBeCloseTo(110, 6);

    const tbJoin: ClipShape = { x: 100, y: 100, width: 48, height: 14, umlKind: 'pseudostate', pseudostateKind: 'join' };
    const tbBar = barBounds(tbJoin);
    const leftBranch = clampPointToBarOutline(tbJoin, { x: 112, y: 40 });
    expect(leftBranch.y).toBeCloseTo(tbBar.y, 6);
    expect(leftBranch.x).toBeCloseTo(112, 6);
  });

  it('clips rounded rectangles on straight edges and exact corner arcs', () => {
    const rectShape: ClipShape = { x: 0, y: 0, width: 100, height: 40, umlKind: 'state' };
    expect(clipToUmlOutline(rectShape, { x: 250, y: 20 })).toEqual({ x: 100, y: 20 });
    expect(clipToUmlOutline(rectShape, { x: 50, y: 200 })).toEqual({ x: 50, y: 40 });

    const square: ClipShape = { x: 0, y: 0, width: 40, height: 40, isComposite: true };
    const r = cornerRadius(square, true);
    expect(r).toBe(10);
    // 45 degrees hits the bottom-right corner arc centered at (30, 30) with radius 10.
    const diag = clipToUmlOutline(square, { x: 100, y: 100 });
    expect(Math.hypot(diag.x - 30, diag.y - 30)).toBeCloseTo(r, 6);
    expect(diag.x).toBeLessThan(40);
    expect(diag.y).toBeLessThan(40);
  });
});

describe('umlGeometry edge label layout and collision avoidance', () => {
  it('computes centered label box on longest segment and returns null for blank labels', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 40 },
    ];
    expect(computeEdgeLabelBox(pts, '   ')).toBeNull();
    const layout = computeEdgeLabelBox(pts, 'tick [ready] / go');
    expect(layout).not.toBeNull();
    expect(layout!.box.x + layout!.box.width / 2).toBeCloseTo(100, 6);
    expect(layout!.box.y + layout!.box.height).toBeCloseTo(-6, 6);
  });

  it('returns undefined when default label position is obstacle-free, and avoids overlapping obstacles when blocked', () => {
    const pts = [
      { x: 0, y: 100 },
      { x: 200, y: 100 },
    ];
    expect(placeEdgeLabelAvoidingObstacles(pts, 'go', [], 8)).toBeUndefined();

    const defaultBox = computeEdgeLabelBox(pts, 'go [valid]')!.box;
    const obstacles = [
      defaultBox,
      ...outlineBoxes({ x: 80, y: 60, width: 100, height: 80 }),
      strokeBox({ x: 0, y: 100 }, { x: 200, y: 100 }, 2),
    ];
    const offset = placeEdgeLabelAvoidingObstacles(pts, 'go [valid]', obstacles, 8);
    expect(offset).toBeDefined();
    const shifted = computeEdgeLabelBox(pts, 'go [valid]', offset)!.box;
    expect(computeLabelSize('go [valid]').width).toBeGreaterThan(20);
    for (const obs of obstacles) {
      const disjoint =
        shifted.x + shifted.width <= obs.x + 1e-6 ||
        obs.x + obs.width <= shifted.x + 1e-6 ||
        shifted.y + shifted.height <= obs.y + 1e-6 ||
        obs.y + obs.height <= shifted.y + 1e-6;
      expect(disjoint).toBe(true);
    }

    // Short vertical segment with long label stays inside the enclosing container and near the segment.
    const shortSeg = [
      { x: 180, y: 100 },
      { x: 180, y: 148 },
    ];
    const container = { x: 20, y: 40, width: 320, height: 180 };
    const longText = 'tick [ready && armed] / emitSignal()';
    const vertObstacles = [{ x: 188, y: 108, width: 40, height: 28 }];
    const insideOffset = placeEdgeLabelAvoidingObstacles(shortSeg, longText, vertObstacles, 8, { container });
    expect(insideOffset).toBeDefined();
    const placed = computeEdgeLabelBox(shortSeg, longText, insideOffset)!.box;
    expect(placed.x).toBeGreaterThanOrEqual(container.x);
    expect(placed.x + placed.width).toBeLessThanOrEqual(container.x + container.width);
    expect(placed.y).toBeGreaterThanOrEqual(container.y);
    expect(placed.y + placed.height).toBeLessThanOrEqual(container.y + container.height);
  });

  it('places an edge label inside a tight container channel between title and inner state obstacles', () => {
    const label = 'initialize [ready && valid] / setup()';
    const { width: w, height: h } = computeEdgeLabelBox(
      [
        { x: 0, y: 0 },
        { x: 0, y: 50 },
      ],
      label,
    )!.box;
    // Container inset leaving only 2px horizontal slack and a 22px vertical channel between obstacles.
    const container = { x: 2, y: 2, width: w + 2, height: 116 };
    const pts = [
      { x: container.x + 28, y: 9 },
      { x: container.x + 28, y: 19 },
      { x: container.x + w / 2, y: 32 },
    ];
    const titleObs = { x: container.x + container.width / 2 - 30, y: -10, width: 60, height: 20 };
    const epObs = { x: container.x + 19, y: -9, width: 18, height: 18 };
    const stateObs = { x: container.x + 18, y: 32, width: w - 36, height: 50 };
    const obstacles = [titleObs, epObs, stateObs];

    const offset = placeEdgeLabelAvoidingObstacles(pts, label, obstacles, 8, { container });
    expect(offset).toBeDefined();
    const placed = computeEdgeLabelBox(pts, label, offset)!.box;
    expect(placed.x).toBeGreaterThanOrEqual(container.x - 1e-6);
    expect(placed.x + placed.width).toBeLessThanOrEqual(container.x + container.width + 1e-6);
    expect(placed.y).toBeGreaterThanOrEqual(container.y - 1e-6);
    expect(placed.y + placed.height).toBeLessThanOrEqual(container.y + container.height + 1e-6);
    expect(h).toBe(18);
    for (const obs of obstacles) {
      const disjoint =
        placed.x + placed.width <= obs.x + 1e-6 ||
        obs.x + obs.width <= placed.x + 1e-6 ||
        placed.y + placed.height <= obs.y + 1e-6 ||
        obs.y + obs.height <= placed.y + 1e-6;
      expect(disjoint).toBe(true);
    }
  });
});

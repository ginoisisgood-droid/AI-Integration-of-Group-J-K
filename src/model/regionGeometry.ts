import type { Point, RegionNode, StateMachineDocument, StateNode } from '../types/graph';
import { computeLabelSize, textWidth } from '../editor/umlGeometry';

export function proxySize(region: RegionNode) {
  const title = region.anonymous ? '' : (region.label ?? region.id);
  // Both canvases draw a circle. Include room below its centre for the caption.
  const radius = Math.max(region.collapsedRadius ?? 36, Math.ceil(Math.hypot(textWidth(title, 12) / 2 + 6, 16)));
  return { radius, width: 2 * radius, height: 2 * radius };
}

export function attachPort(doc: StateMachineDocument, node: StateNode): boolean {
  if (node.pseudostateKind !== 'entryPoint' && node.pseudostateKind !== 'exitPoint') return false;
  let frame = doc.regions.find((r) => r.id === node.regionId);
  while (frame?.role === 'orthogonal-region') {
    const parent = frame.parentId;
    frame = doc.regions.find((r) => r.id === parent);
  }
  if (!frame) return false;
  const cx = node.x + node.width / 2,
    cy = node.y + node.height / 2;
  const left = frame.x,
    right = left + frame.width,
    top = frame.y,
    bottom = top + frame.height;
  const x = Math.max(left, Math.min(cx, right)),
    y = Math.max(top, Math.min(cy, bottom));
  const candidates = [
    { x: left, y },
    { x: right, y },
    { x, y: top },
    { x, y: bottom },
  ];
  const distance = (p: Point) => Math.hypot(p.x - cx, p.y - cy);
  const nearest = candidates.sort((a, b) => distance(a) - distance(b))[0];
  node.x = nearest.x - node.width / 2;
  node.y = nearest.y - node.height / 2;
  return true;
}

function parallelLanes(doc: StateMachineDocument, parentId: string) {
  return doc.regions.filter((r) => r.parentId === parentId && r.role === 'orthogonal-region');
}

function stackAxis(lanes: RegionNode[]): 'x' | 'y' | undefined {
  const segment = lanes.find((r) => r.separatorSegments?.length)?.separatorSegments?.[0];
  if (segment) return segment[0].y === segment[1].y ? 'x' : 'y';
  // A caption can cover every segment. Infer the direction from the lane origins
  // in that case, including files saved while the divider was hidden.
  if (lanes.length < 2) return;
  const aligned = (axis: 'x' | 'y') => lanes.every((r) => Math.abs(r[axis] - lanes[0][axis]) < 1e-6);
  if (aligned('x') && !aligned('y')) return 'x';
  if (aligned('y') && !aligned('x')) return 'y';
}

function orderedLaneStack(doc: StateMachineDocument, parentId: string) {
  const lanes = parallelLanes(doc, parentId);
  const cross = stackAxis(lanes);
  if (!cross) return;
  const axis = cross === 'x' ? 'y' : 'x';
  const size = axis === 'x' ? 'width' : 'height';
  lanes.sort((a, b) => a[axis] - b[axis]);
  return { lanes, axis, size } as const;
}

/** Shared divider edges stay fixed when moving a node within its assigned lane. */
export function laneMovementLimits(doc: StateMachineDocument, laneId: string) {
  const lane = doc.regions.find((r) => r.id === laneId);
  if (lane?.role !== 'orthogonal-region' || !lane.parentId) return;
  const stack = orderedLaneStack(doc, lane.parentId);
  if (!stack) return;
  const { lanes, axis, size } = stack;
  const index = lanes.findIndex((r) => r.id === lane.id);
  const start = index > 0 ? lane[axis] : -Infinity;
  const end = index < lanes.length - 1 ? lane[axis] + lane[size] : Infinity;
  return { axis, size, start, end };
}

export function fillRemovedLane(doc: StateMachineDocument, removed: RegionNode, previous: StateMachineDocument) {
  if (removed.role !== 'orthogonal-region' || !removed.parentId) return;
  const stack = orderedLaneStack(previous, removed.parentId);
  if (!stack) return;
  const { lanes, axis, size } = stack;
  const index = lanes.findIndex((lane) => lane.id === removed.id);
  if (index < 0) return;
  // Extend the preceding lane, or the next lane if the first was removed.
  // The surviving nodes and nested regions keep their world coordinates.
  const neighborId = (lanes[index - 1] ?? lanes[index + 1])?.id;
  const neighbor = doc.regions.find((lane) => lane.id === neighborId);
  if (!neighbor) return;
  const start = Math.min(neighbor[axis], removed[axis]);
  const end = Math.max(neighbor[axis] + neighbor[size], removed[axis] + removed[size]);
  neighbor[axis] = start;
  neighbor[size] = end - start;
}

export function laneInsets(doc: StateMachineDocument, lane: RegionNode) {
  if (lane.role !== 'orthogonal-region' || !lane.parentId) return;
  const parent = doc.regions.find((r) => r.id === lane.parentId);
  const previousLane = doc.regions.find((r) => r.id === lane.id);
  const axis = stackAxis(parallelLanes(doc, lane.parentId));
  if (!parent || !previousLane || !axis) return;
  const size = axis === 'x' ? 'width' : 'height';
  return {
    axis,
    size,
    before: Math.max(0, previousLane[axis] - parent[axis]),
    after: Math.max(0, parent[axis] + parent[size] - previousLane[axis] - previousLane[size]),
  };
}

// WP2 puts a divider at the leading edge of every lane after the first.
// Update those dividers without losing the padding inside the outer frame.
export function refreshDividers(doc: StateMachineDocument, parent: RegionNode, previous: StateMachineDocument) {
  const children = parallelLanes(doc, parent.id);
  const axis = stackAxis(parallelLanes(previous, parent.id)) ?? stackAxis(children);
  if (!axis) return;
  const across = axis === 'x' ? 'y' : 'x';
  children.sort((a, b) => a[across] - b[across]);
  const size = axis === 'x' ? 'width' : 'height';
  for (const lane of children) {
    const inset = laneInsets(previous, lane);
    if (inset) {
      lane[axis] = parent[axis] + inset.before;
      lane[size] = Math.max(0, parent[size] - inset.before - inset.after);
    }
  }
  const first = children[0];
  if (!first) return;
  delete first.separatorSegments;
  const start = axis === 'x' ? parent.x : first.y;
  const end = parent[axis] + parent[size];
  const mid = (start + end) / 2;
  for (const lane of children.slice(1)) {
    const label = !lane.anonymous && lane.label?.trim() ? computeLabelSize(lane.label, 11) : null;
    const gap = label ? label[size] / 2 + 5 : 0;
    const point = (t: number): Point => (axis === 'x' ? { x: t, y: lane.y } : { x: lane.x, y: t });
    const spans = gap
      ? [
          [start, mid - gap],
          [mid + gap, end],
        ]
      : [[start, end]];
    lane.separatorSegments = spans.filter(([a, b]) => b > a).map(([a, b]) => [point(a), point(b)]);
  }
}

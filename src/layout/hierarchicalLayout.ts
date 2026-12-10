import {
  clampPointToBarOutline,
  clipToUmlOutline,
  computeCompositeHeaderHeight,
  computeEdgeLabelBox,
  computeLabelSize,
  computeNodeLabelBox,
  computeRegionLabelBox,
  cornerRadius,
  formatCompartmentLines,
  formatTransitionLabel,
  measureEdgeLabel,
  normalizeNodeSizeForLayout,
  outlineBoxes,
  placeEdgeLabelAvoidingObstacles,
  strokeBox,
  textWidth,
  type ClipShape,
} from '../editor/umlGeometry';
import type {
  LayoutResult,
  Point,
  RegionNode,
  StateMachineDocument,
  StateNode,
  TransitionEdge,
} from '../types/graph';
import {
  center,
  feedbackLaneOffset,
  routeEdge,
  selfLoopReach,
  type EdgeRoutingHints,
  type EndpointRoutingHint,
} from './edgeRouting';
import { countRouteCrossings } from './routeCrossings';
import { layoutLayers, type LayoutBox, type LayoutSettings } from './sugiyama';

type Scope = string | null;

interface Level {
  sizes: Map<string, { width: number; height: number }>;
  edges: TransitionEdge[];
  children: RegionNode[];
}

interface OrthogonalCompositePlan {
  width: number;
  height: number;
  rects: Map<string, LayoutBox>;
  relSeparators: Map<string, [Point, Point][]>;
  directOffset?: Point;
}

function newLevel(): Level {
  return { sizes: new Map(), edges: [], children: [] };
}

const nodeKey = (id: string) => `node:${id}`;
const regionKey = (id: string) => `region:${id}`;

function position(box: LayoutBox, offset: Point): LayoutBox {
  return { ...box, x: box.x + offset.x, y: box.y + offset.y };
}

function isOrthogonalRegion(region: RegionNode): boolean {
  return region.role === 'orthogonal-region';
}

function isBarNode(node: StateNode | undefined): boolean {
  return Boolean(
    node &&
      node.umlKind === 'pseudostate' &&
      (node.pseudostateKind === 'fork' || node.pseudostateKind === 'join'),
  );
}

function toNodeClipShape(node: StateNode, box: LayoutBox): ClipShape {
  return {
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
    kind: 'state',
    umlKind: node.umlKind,
    pseudostateKind: node.pseudostateKind,
  };
}

function toRegionClipShape(region: RegionNode, box: LayoutBox): ClipShape {
  return {
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
    role: region.role,
    isComposite: region.role !== 'orthogonal-region',
  };
}

function buildOrthogonalSeparators(
  orth: RegionNode,
  rect: LayoutBox,
  compWidth: number,
  compHeight: number,
  topGap: number,
  horizontal: boolean,
): [Point, Point][] {
  const hasName = Boolean(!orth.anonymous && orth.label?.trim());
  if (horizontal) {
    const y = rect.y;
    if (!hasName) {
      return [[{ x: 0, y }, { x: compWidth, y }]];
    }
    const { width: lw } = computeLabelSize(orth.label!, 11);
    const cx = compWidth / 2;
    const gapHalf = lw / 2 + 5;
    const raw: Array<[number, number]> = [
      [0, cx - gapHalf],
      [cx + gapHalf, compWidth],
    ];
    return raw.filter(([a, b]) => b > a).map(([a, b]) => [{ x: a, y }, { x: b, y }]);
  }

  const x = rect.x;
  if (!hasName) {
    return [[{ x, y: topGap }, { x, y: compHeight }]];
  }
  const { height: lh } = computeLabelSize(orth.label!, 11);
  const cy = topGap + (compHeight - topGap) / 2;
  const gapHalf = lh / 2 + 5;
  const raw: Array<[number, number]> = [
    [topGap, cy - gapHalf],
    [cy + gapHalf, compHeight],
  ];
  return raw.filter(([a, b]) => b > a).map(([a, b]) => [{ x, y: a }, { x, y: b }]);
}

export function layoutHierarchy(doc: StateMachineDocument, settings: LayoutSettings): LayoutResult {
  const sizedNodes: StateNode[] = doc.nodes.map((node) => ({
    ...node,
    ...normalizeNodeSizeForLayout(node, settings.direction),
  }));
  const nodeMap = new Map(sizedNodes.map((node) => [node.id, node]));
  const levels = new Map<Scope, Level>([[null, newLevel()]]);
  const regions = new Map(doc.regions.map((region) => [region.id, region]));
  for (const region of doc.regions) levels.set(region.id, newLevel());
  const knownScope = (id: Scope): Scope => (levels.has(id) ? id : null);
  for (const region of doc.regions) levels.get(knownScope(region.parentId))!.children.push(region);

  const findOwnerComposite = (startScope: Scope): RegionNode | null => {
    let cursor = startScope;
    const seen = new Set<Scope>();
    while (cursor !== null && !seen.has(cursor)) {
      seen.add(cursor);
      const region = regions.get(cursor);
      if (!region) break;
      if (!isOrthogonalRegion(region)) return region;
      cursor = knownScope(region.parentId);
    }
    return null;
  };

  // Entry/exit points attach on the border of their enclosing composite instead of occupying internal layers.
  const boundaryPortOwner = new Map<string, string>();
  const boundaryPortDirectRegion = new Map<string, Scope>();
  for (const node of sizedNodes) {
    if (
      node.umlKind === 'pseudostate' &&
      (node.pseudostateKind === 'entryPoint' || node.pseudostateKind === 'exitPoint')
    ) {
      const direct = knownScope(node.regionId);
      const owner = findOwnerComposite(direct);
      if (owner) {
        boundaryPortOwner.set(node.id, owner.id);
        boundaryPortDirectRegion.set(node.id, direct);
        continue;
      }
    }
    levels.get(knownScope(node.regionId))!.sizes.set(nodeKey(node.id), node);
  }

  const chains = new Map<Scope, Scope[]>([[null, [null]]]);
  function chain(scope: Scope): Scope[] {
    const cached = chains.get(scope);
    if (cached) return cached;
    const ancestors: Scope[] = [];
    const seen = new Set<Scope>();
    let cursor = scope;
    while (!chains.has(cursor)) {
      if (seen.has(cursor)) throw new Error(`Cyclic region hierarchy at ${cursor}`);
      ancestors.push(cursor);
      seen.add(cursor);
      cursor = knownScope(regions.get(cursor!)!.parentId);
    }
    const resolved = [...ancestors, ...chains.get(cursor)!];
    chains.set(scope, resolved);
    return resolved;
  }
  for (const region of doc.regions) chain(region.id);

  // Semantic chains used to decide whether an endpoint lives inside a region/composite.
  const endpointSemanticChains = new Map<string, Scope[]>();
  for (const node of sizedNodes) {
    endpointSemanticChains.set(node.id, chain(knownScope(node.regionId)));
  }
  for (const region of doc.regions) {
    endpointSemanticChains.set(region.id, chain(region.id));
  }

  // Layout chains used for lifting external endpoints into outer scopes.
  const endpointLayoutChains = new Map<string, Scope[]>();
  for (const node of sizedNodes) {
    if (boundaryPortOwner.has(node.id)) {
      endpointLayoutChains.set(node.id, chain(boundaryPortOwner.get(node.id)!));
    } else {
      endpointLayoutChains.set(node.id, chain(knownScope(node.regionId)));
    }
  }
  for (const region of doc.regions) {
    endpointLayoutChains.set(region.id, chain(region.id));
  }

  const isInsideRegion = (endpointId: string, regionId: string): boolean => {
    if (endpointId === regionId) return false;
    return Boolean(endpointSemanticChains.get(endpointId)?.includes(regionId));
  };

  const classifyBoundaryPorts = (edge: TransitionEdge) => {
    const srcOwner = boundaryPortOwner.get(edge.source);
    const tgtOwner = boundaryPortOwner.get(edge.target);
    const notSelf = edge.source !== edge.target;
    const srcInternal = Boolean(
      srcOwner && notSelf && (edge.target === srcOwner || isInsideRegion(edge.target, srcOwner)),
    );
    const tgtInternal = Boolean(
      tgtOwner && notSelf && (edge.source === tgtOwner || isInsideRegion(edge.source, tgtOwner)),
    );
    return { srcOwner, tgtOwner, srcInternal, tgtInternal };
  };

  const edgeScopes = new Map<string, Scope>();
  const parallels = new Map<string, string[]>();
  const pairKey = (edge: TransitionEdge) => JSON.stringify([edge.source, edge.target]);
  for (const edge of doc.edges) {
    const srcLayout = endpointLayoutChains.get(edge.source);
    const tgtLayout = endpointLayoutChains.get(edge.target);
    if (!srcLayout || !tgtLayout) continue;

    const { srcOwner, tgtOwner, srcInternal, tgtInternal } = classifyBoundaryPorts(edge);

    if (srcInternal || tgtInternal) {
      const srcPortScope = srcOwner
        ? chain(boundaryPortDirectRegion.get(edge.source) ?? srcOwner)
        : endpointSemanticChains.get(edge.source)!;
      const tgtPortScope = tgtOwner
        ? chain(boundaryPortDirectRegion.get(edge.target) ?? tgtOwner)
        : endpointSemanticChains.get(edge.target)!;
      const scope = srcPortScope.find((id) => tgtPortScope.includes(id)) ?? srcOwner ?? tgtOwner ?? null;
      edgeScopes.set(edge.id, scope);
      const key = pairKey(edge);
      parallels.set(key, [...(parallels.get(key) ?? []), edge.id]);
      continue;
    }

    const scope = srcLayout.find((id) => tgtLayout.includes(id))!;
    edgeScopes.set(edge.id, scope);
    const key = pairKey(edge);
    parallels.set(key, [...(parallels.get(key) ?? []), edge.id]);

    // Inward edges whose source or target is the enclosing RegionNode itself are routed without a Sugiyama node key.
    if ((regions.has(edge.source) && scope === edge.source) || (regions.has(edge.target) && scope === edge.target)) {
      continue;
    }

    const lift = (id: string, ancestors: Scope[]) => {
      const idx = ancestors.indexOf(scope);
      const child = idx > 0 ? ancestors[idx - 1] : undefined;
      return child === undefined || child === null ? nodeKey(id) : regionKey(child);
    };
    const liftedSource = lift(edge.source, srcLayout);
    const liftedTarget = lift(edge.target, tgtLayout);
    if (liftedSource === liftedTarget && !regions.has(edge.source) && !regions.has(edge.target)) {
      continue;
    }
    if (liftedSource === liftedTarget && (boundaryPortOwner.has(edge.source) || boundaryPortOwner.has(edge.target))) {
      continue;
    }
    levels.get(scope)!.edges.push({ ...edge, source: liftedSource, target: liftedTarget });
  }

  const parallelLanes = new Map<string, { index: number; count: number }>();
  for (const group of parallels.values()) {
    group.forEach((id, index) => parallelLanes.set(id, { index, count: group.length }));
  }

  const loopReaches = new Map<Scope, number>();
  for (const edge of doc.edges) {
    const scope = edgeScopes.get(edge.id);
    if (edge.source !== edge.target || scope === undefined) continue;
    const reach = selfLoopReach(parallelLanes.get(edge.id)!.count, settings);
    loopReaches.set(scope, Math.max(loopReaches.get(scope) ?? 0, reach));
  }

  const portsByDirectRegion = new Map<string, { entryCount: number; exitCount: number }>();
  for (const node of sizedNodes) {
    if (!boundaryPortOwner.has(node.id)) continue;
    const direct = boundaryPortDirectRegion.get(node.id);
    if (!direct) continue;
    const counts = portsByDirectRegion.get(direct) ?? { entryCount: 0, exitCount: 0 };
    if (node.pseudostateKind === 'entryPoint') counts.entryCount++;
    else counts.exitCount++;
    portsByDirectRegion.set(direct, counts);
  }

  const layouts = new Map<Scope, ReturnType<typeof layoutLayers>>();
  const insets = new Map<string, Point>();
  const compositeHeaderHeights = new Map<string, number>();
  const orthogonalComposites = new Map<string, OrthogonalCompositePlan>();
  const regionPadding = settings.regionPadding;

  const hasUmlFeatures =
    doc.nodes.some(
      (n) =>
        n.umlKind !== undefined ||
        n.pseudostateKind !== undefined ||
        n.behaviors !== undefined ||
        n.submachine !== undefined ||
        (n.internalTransitions?.length ?? 0) > 0,
    ) ||
    doc.regions.some(
      (r) => r.role !== undefined || r.behaviors !== undefined || (r.internalTransitions?.length ?? 0) > 0,
    ) ||
    doc.edges.some(
      (e) =>
        e.triggers !== undefined ||
        e.guard !== undefined ||
        e.effect !== undefined ||
        e.sourceText !== undefined ||
        e.labelOffset !== undefined ||
        regions.has(e.source) ||
        regions.has(e.target),
    );

  const resolveEdgeContainerOwner = (edge: TransitionEdge): RegionNode | null => {
    const scope = edgeScopes.get(edge.id);
    if (scope === undefined || scope === null) return null;
    const { srcOwner, tgtOwner, srcInternal, tgtInternal } = classifyBoundaryPorts(edge);
    const touchesBoundaryPort = Boolean(srcOwner || tgtOwner);
    const isSelfLoopOnBoundary =
      edge.source === edge.target && (regions.has(edge.source) || touchesBoundaryPort);
    if (isSelfLoopOnBoundary) return null;
    const portInternal = srcInternal || tgtInternal;
    if (portInternal) {
      return findOwnerComposite(scope) ?? regions.get(srcInternal ? srcOwner! : tgtOwner!) ?? null;
    }
    if (!touchesBoundaryPort || (scope !== srcOwner && scope !== tgtOwner)) {
      return findOwnerComposite(scope);
    }
    return null;
  };

  const regionEdgeLabelMinW = new Map<string, number>();
  const regionEdgeLabelMinPadY = new Map<string, number>();
  if (hasUmlFeatures) {
    for (const edge of doc.edges) {
      const labelText = formatTransitionLabel(edge);
      if (!labelText.trim()) continue;
      const ownerComp = resolveEdgeContainerOwner(edge);
      if (!ownerComp) continue;
      const { width: labelW, height: labelH } = measureEdgeLabel(labelText);
      const neededW = Math.ceil(labelW) + 12;
      regionEdgeLabelMinW.set(ownerComp.id, Math.max(regionEdgeLabelMinW.get(ownerComp.id) ?? 0, neededW));
      const scope = edgeScopes.get(edge.id);
      if (scope !== undefined && scope !== null && scope !== ownerComp.id) {
        const scopeRegion = regions.get(scope);
        if (scopeRegion && isOrthogonalRegion(scopeRegion)) {
          regionEdgeLabelMinW.set(scope, Math.max(regionEdgeLabelMinW.get(scope) ?? 0, neededW));
        }
      }
      if (labelH > 18) {
        const neededPadY = Math.ceil(labelH) + 14;
        regionEdgeLabelMinPadY.set(
          ownerComp.id,
          Math.max(regionEdgeLabelMinPadY.get(ownerComp.id) ?? 0, neededPadY),
        );
      }
    }
  }

  const measureInnerLabelOverhang = (inner: ReturnType<typeof layoutLayers>) => {
    let left = 0;
    let right = 0;
    let bottom = 0;
    for (const [key, box] of inner.boxes) {
      if (!key.startsWith('node:')) continue;
      const node = nodeMap.get(key.slice(5));
      if (!node) continue;
      const nl = computeNodeLabelBox({ ...node, ...box });
      if (!nl) continue;
      left = Math.max(left, -nl.x);
      right = Math.max(right, nl.x + nl.width - inner.width);
      bottom = Math.max(bottom, nl.y + nl.height - inner.height);
    }
    return {
      left: Math.ceil(left),
      right: Math.ceil(right),
      bottom: Math.ceil(bottom),
    };
  };

  function arrange(scope: Scope) {
    const level = levels.get(scope)!;
    for (const region of level.children) {
      const regionLevel = levels.get(region.id)!;
      const orthChildren = regionLevel.children.filter(isOrthogonalRegion);
      const headerH = computeCompositeHeaderHeight(region);
      compositeHeaderHeights.set(region.id, headerH);
      const diameter = region.collapsed ? 2 * (region.collapsedRadius ?? 36) : 0;

      if (orthChildren.length > 0) {
        const titleText = region.anonymous ? '' : (region.label ?? '');
        const titleMinW = titleText ? computeLabelSize(titleText, 12).width + 32 : 0;
        const compLines = formatCompartmentLines(region);
        const behaviorMinW = compLines.length
          ? Math.max(...compLines.map((line) => textWidth(line, 9.5) + 28))
          : 0;
        const topGap = headerH > 0 ? headerH + 6 : titleText ? 20 : 12;
        const sidePad = Math.min(regionPadding, 16);
        const horizontal = settings.direction === 'LR';

        const sepLabelHalfW = (orth: RegionNode): number => {
          if (orth.anonymous || !orth.label?.trim()) return 0;
          return Math.ceil(computeLabelSize(orth.label, 11).width / 2) + 8;
        };
        const sepLabelHalfH = (orth: RegionNode): number => {
          if (orth.anonymous || !orth.label?.trim()) return 0;
          return Math.ceil(computeLabelSize(orth.label, 11).height / 2) + 8;
        };

        const orthDims = orthChildren.map((orth, index) => {
          arrange(orth.id);
          const inner = layouts.get(orth.id)!;
          const overhang = measureInnerLabelOverhang(inner);
          const orthPad = Math.min(regionPadding, 20);
          const orthCrossPad = inner.feedback.size
            ? Math.max(
                orthPad,
                feedbackLaneOffset(inner.feedback.size - 1, orthPad, loopReaches.get(orth.id) ?? 0) +
                  Math.min(5, orthPad / 2),
              )
            : orthPad;
          const leftSepMargin = !horizontal && index > 0 ? sepLabelHalfW(orth) : 0;
          const rightSepMargin =
            !horizontal && index + 1 < orthChildren.length ? sepLabelHalfW(orthChildren[index + 1]) : 0;
          const topSepMargin = horizontal && index > 0 ? sepLabelHalfH(orth) : 0;
          const bottomSepMargin =
            horizontal && index + 1 < orthChildren.length ? sepLabelHalfH(orthChildren[index + 1]) : 0;
          const leftInset = (horizontal ? orthPad : Math.max(orthCrossPad, leftSepMargin)) + overhang.left;
          const rightInset = (horizontal ? orthPad : Math.max(orthCrossPad, rightSepMargin)) + overhang.right;
          const topInset = horizontal ? Math.max(orthCrossPad, topSepMargin) : orthPad;
          const bottomInset = (horizontal ? Math.max(orthCrossPad, bottomSepMargin) : orthPad) + overhang.bottom;
          const orthInset = { x: leftInset, y: topInset };
          insets.set(orth.id, orthInset);

          const portInfo = portsByDirectRegion.get(orth.id) ?? { entryCount: 0, exitCount: 0 };
          const maxPorts = Math.max(portInfo.entryCount, portInfo.exitCount);
          const portSpan = maxPorts > 0 ? maxPorts * 32 + 24 : 0;
          const orthLabelW =
            !orth.anonymous && orth.label?.trim() ? computeLabelSize(orth.label, 11).width + 36 : 0;
          const orthLabelH =
            !horizontal && index > 0 && !orth.anonymous && orth.label?.trim()
              ? computeLabelSize(orth.label, 11).height + 36
              : 0;
          const orthEdgeLabelMinW = regionEdgeLabelMinW.get(orth.id) ?? 0;

          return {
            orth,
            width: Math.max(
              120,
              orthLabelW,
              orthEdgeLabelMinW,
              Math.max(1, inner.width) + leftInset + rightInset,
              horizontal ? 0 : portSpan,
            ),
            height: Math.max(
              70,
              orthLabelH,
              Math.max(1, inner.height) + topInset + bottomInset,
              horizontal ? portSpan : 0,
            ),
          };
        });

        const edgeLabelMinW = regionEdgeLabelMinW.get(region.id) ?? 0;
        const rects = new Map<string, LayoutBox>();
        let compW = 0;
        let compH = 0;
        if (horizontal) {
          const stackWidth = Math.max(180, titleMinW, behaviorMinW, edgeLabelMinW, ...orthDims.map((d) => d.width));
          let cursorY = topGap;
          for (const item of orthDims) {
            rects.set(item.orth.id, { x: sidePad, y: cursorY, width: stackWidth, height: item.height });
            cursorY += item.height;
          }
          compW = Math.max(diameter, stackWidth + 2 * sidePad);
          compH = Math.max(diameter, cursorY + sidePad);
          const unifiedWidth = compW - 2 * sidePad;
          for (const box of rects.values()) box.width = unifiedWidth;
        } else {
          const stackHeight = Math.max(100, ...orthDims.map((d) => d.height));
          let cursorX = sidePad;
          for (const item of orthDims) {
            rects.set(item.orth.id, { x: cursorX, y: topGap, width: item.width, height: stackHeight });
            cursorX += item.width;
          }
          const entryCount = portsByDirectRegion.get(region.id)?.entryCount ?? 0;
          const titleW = titleText ? computeLabelSize(titleText, 12).width : 0;
          const tbEntryTitleMinW =
            entryCount > 0 && titleW > 0 ? titleW + 2 * (Math.ceil(entryCount / 2) * 36 + 20) : 0;
          compW = Math.max(diameter, titleMinW, tbEntryTitleMinW, behaviorMinW, edgeLabelMinW, cursorX + sidePad);
          compH = Math.max(diameter, topGap + stackHeight + sidePad);
          const unifiedHeight = compH - topGap - sidePad;
          for (const box of rects.values()) box.height = unifiedHeight;
        }

        let directOffset: Point | undefined;
        let directLayout: ReturnType<typeof layoutLayers> = {
          boxes: new Map(),
          guides: new Map(),
          feedback: new Set(),
          dummyNodeCount: 0,
          iterationsRun: 0,
          width: compW,
          height: compH,
        };
        const nonOrthChildren = regionLevel.children.filter((c) => !isOrthogonalRegion(c));
        for (const extraChild of nonOrthChildren) {
          arrange(extraChild.id);
          const childInner = layouts.get(extraChild.id)!;
          const childHeaderH = computeCompositeHeaderHeight(extraChild);
          compositeHeaderHeights.set(extraChild.id, childHeaderH);
          const childInset = { x: sidePad, y: sidePad };
          insets.set(extraChild.id, childInset);
          regionLevel.sizes.set(regionKey(extraChild.id), {
            width: Math.max(1, childInner.width) + 2 * childInset.x,
            height: Math.max(1, childInner.height) + 2 * childInset.y + childHeaderH,
          });
        }
        if (regionLevel.sizes.size > 0) {
          const directEdges = regionLevel.edges.filter(
            (e) => regionLevel.sizes.has(e.source) && regionLevel.sizes.has(e.target),
          );
          directLayout = layoutLayers(regionLevel.sizes, directEdges, settings);
          if (horizontal) {
            directOffset = { x: sidePad, y: compH };
            compW = Math.max(compW, directLayout.width + 2 * sidePad);
            compH += directLayout.height + sidePad;
            const unifiedWidth = compW - 2 * sidePad;
            for (const box of rects.values()) box.width = unifiedWidth;
          } else {
            directOffset = { x: compW, y: topGap };
            compW += directLayout.width + sidePad;
            compH = Math.max(compH, topGap + directLayout.height + sidePad);
            const unifiedHeight = compH - topGap - sidePad;
            for (const box of rects.values()) box.height = unifiedHeight;
          }
        }

        const relSeparators = new Map<string, [Point, Point][]>();
        orthChildren.forEach((orth, index) => {
          if (index === 0) return;
          const rect = rects.get(orth.id)!;
          const segs = buildOrthogonalSeparators(orth, rect, compW, compH, topGap, horizontal);
          if (segs.length > 0) relSeparators.set(orth.id, segs);
        });

        orthogonalComposites.set(region.id, { width: compW, height: compH, rects, relSeparators, directOffset });
        insets.set(region.id, { x: 0, y: 0 });
        layouts.set(region.id, directLayout);
        level.sizes.set(regionKey(region.id), { width: compW, height: compH });
        continue;
      }

      arrange(region.id);
      const inner = layouts.get(region.id)!;
      const crossPadding = inner.feedback.size
        ? Math.max(
            regionPadding,
            feedbackLaneOffset(inner.feedback.size - 1, regionPadding, loopReaches.get(region.id) ?? 0) +
              Math.min(5, regionPadding / 2),
          )
        : regionPadding;
      const overhang = measureInnerLabelOverhang(inner);
      const edgeLabelMinW = regionEdgeLabelMinW.get(region.id) ?? 0;
      const edgeLabelMinPadY = regionEdgeLabelMinPadY.get(region.id) ?? 0;
      const baseInsetX = settings.direction === 'LR' ? regionPadding : crossPadding;
      const baseInsetY = Math.max(settings.direction === 'LR' ? crossPadding : regionPadding, edgeLabelMinPadY);
      const insetLeft = baseInsetX + overhang.left;
      const insetRight = baseInsetX + overhang.right;
      const insetTop = baseInsetY;
      const insetBottom = baseInsetY + overhang.bottom;
      insets.set(region.id, { x: insetLeft, y: insetTop });

      const entryCount = portsByDirectRegion.get(region.id)?.entryCount ?? 0;
      const titleText = region.anonymous ? '' : (region.label ?? '');
      const titleW = titleText ? computeLabelSize(titleText, 12).width : 0;
      const tbEntryTitleMinW =
        settings.direction === 'TB' && entryCount > 0 && titleW > 0
          ? titleW + 2 * (Math.ceil(entryCount / 2) * 36 + 20)
          : 0;

      if (headerH === 0) {
        level.sizes.set(regionKey(region.id), {
          width: Math.max(diameter, tbEntryTitleMinW, edgeLabelMinW, Math.max(1, inner.width) + insetLeft + insetRight),
          height: Math.max(diameter, Math.max(1, inner.height) + insetTop + insetBottom),
        });
      } else {
        const titleMinW = titleText ? titleW + 32 : 0;
        const compLines = formatCompartmentLines(region);
        const behaviorMinW = compLines.length
          ? Math.max(...compLines.map((line) => textWidth(line, 9.5) + 28))
          : 0;
        level.sizes.set(regionKey(region.id), {
          width: Math.max(
            diameter,
            titleMinW,
            tbEntryTitleMinW,
            behaviorMinW,
            edgeLabelMinW,
            Math.max(1, inner.width) + insetLeft + insetRight,
          ),
          height: Math.max(diameter, Math.max(1, inner.height) + insetTop + insetBottom + headerH),
        });
      }
    }

    if (scope === null || !orthogonalComposites.has(scope)) {
      layouts.set(scope, layoutLayers(level.sizes, level.edges, settings));
    }
  }
  arrange(null);

  const absolute = new Map<string, LayoutBox>();
  const offsets = new Map<Scope, Point>();
  const absoluteSeparators = new Map<string, [Point, Point][]>();

  function flatten(scope: Scope, offset: Point) {
    offsets.set(scope, offset);
    if (scope !== null && orthogonalComposites.has(scope)) {
      const compBox = absolute.get(regionKey(scope))!;
      const ortho = orthogonalComposites.get(scope)!;
      if (ortho.directOffset) {
        const directBase = { x: compBox.x + ortho.directOffset.x, y: compBox.y + ortho.directOffset.y };
        offsets.set(scope, directBase);
        for (const [key, box] of layouts.get(scope)!.boxes) {
          absolute.set(key, position(box, directBase));
        }
      }
      for (const orth of levels.get(scope)!.children) {
        if (!isOrthogonalRegion(orth)) {
          const extraBox = absolute.get(regionKey(orth.id));
          if (extraBox) {
            const extraInset = insets.get(orth.id)!;
            const extraHeaderH = compositeHeaderHeights.get(orth.id) ?? 0;
            flatten(orth.id, { x: extraBox.x + extraInset.x, y: extraBox.y + extraInset.y + extraHeaderH });
          }
          continue;
        }
        const relRect = ortho.rects.get(orth.id);
        if (!relRect) continue;
        const absRect = position(relRect, { x: compBox.x, y: compBox.y });
        absolute.set(regionKey(orth.id), absRect);
        const relSegs = ortho.relSeparators.get(orth.id);
        if (relSegs) {
          absoluteSeparators.set(
            orth.id,
            relSegs.map(([a, b]) => [
              { x: a.x + compBox.x, y: a.y + compBox.y },
              { x: b.x + compBox.x, y: b.y + compBox.y },
            ]),
          );
        }
        const inset = insets.get(orth.id)!;
        flatten(orth.id, { x: absRect.x + inset.x, y: absRect.y + inset.y });
      }
      return;
    }

    for (const [key, box] of layouts.get(scope)!.boxes) absolute.set(key, position(box, offset));
    for (const child of levels.get(scope)!.children) {
      const box = absolute.get(regionKey(child.id))!;
      const inset = insets.get(child.id)!;
      const headerH = compositeHeaderHeights.get(child.id) ?? 0;
      flatten(child.id, { x: box.x + inset.x, y: box.y + inset.y + headerH });
    }
  }
  flatten(null, { x: 0, y: 0 });

  // Place entryPoint/exitPoint ports flush onto their owner composite border.
  const portGroups = new Map<string, StateNode[]>();
  for (const node of sizedNodes) {
    const ownerId = boundaryPortOwner.get(node.id);
    if (!ownerId) continue;
    const direct = boundaryPortDirectRegion.get(node.id) ?? ownerId;
    const groupKey = `${ownerId}\0${direct}\0${node.pseudostateKind}`;
    portGroups.set(groupKey, [...(portGroups.get(groupKey) ?? []), node]);
  }
  for (const group of portGroups.values()) {
    const ownerId = boundaryPortOwner.get(group[0].id)!;
    const direct = boundaryPortDirectRegion.get(group[0].id);
    const ownerBox = absolute.get(regionKey(ownerId))!;
    const spanBox = (direct ? absolute.get(regionKey(direct)) : undefined) ?? ownerBox;
    const isEntry = group[0].pseudostateKind === 'entryPoint';

    if (settings.direction === 'LR') {
      group.forEach((port, index) => {
        const fraction = (index + 1) / (group.length + 1);
        const cx = isEntry ? ownerBox.x : ownerBox.x + ownerBox.width;
        const cy = spanBox.y + spanBox.height * fraction;
        absolute.set(nodeKey(port.id), {
          x: cx - port.width / 2,
          y: cy - port.height / 2,
          width: port.width,
          height: port.height,
        });
      });
      continue;
    }

    let xs = group.map((_, index) => spanBox.x + spanBox.width * ((index + 1) / (group.length + 1)));
    if (isEntry) {
      const ownerRegion = regions.get(ownerId);
      const ownerLabelBox = ownerRegion ? computeRegionLabelBox({ ...ownerRegion, ...ownerBox }) : null;
      if (ownerLabelBox) {
        const portW = Math.max(...group.map((p) => p.width));
        const pad = 6;
        const avoidLeft = ownerLabelBox.x - portW / 2 - pad;
        const avoidRight = ownerLabelBox.x + ownerLabelBox.width + portW / 2 + pad;
        if (xs.some((x) => x > avoidLeft && x < avoidRight)) {
          const cornerMargin = Math.max(cornerRadius(ownerBox, true), portW / 2) + 4;
          const minX = Math.max(spanBox.x + portW / 2 + 4, ownerBox.x + cornerMargin);
          const maxX = Math.min(spanBox.x + spanBox.width - portW / 2 - 4, ownerBox.x + ownerBox.width - cornerMargin);
          const leftStart = minX;
          const leftEnd = Math.min(maxX, avoidLeft);
          const rightStart = Math.max(minX, avoidRight);
          const rightEnd = maxX;
          const leftUsable = leftEnd >= leftStart;
          const rightUsable = rightEnd >= rightStart;
          const leftCap = leftUsable ? leftEnd - leftStart + portW : 0;
          const rightCap = rightUsable ? rightEnd - rightStart + portW : 0;
          const n = group.length;
          let leftCount = 0;
          let rightCount = 0;
          if (!leftUsable && !rightUsable) {
            if (maxX > minX) {
              xs = group.map((_, idx) => minX + (maxX - minX) * ((idx + 1) / (n + 1)));
            }
          } else {
            if (leftUsable && !rightUsable) {
              leftCount = n;
            } else if (!leftUsable && rightUsable) {
              rightCount = n;
            } else if (n === 1) {
              leftCount = leftCap >= rightCap ? 1 : 0;
              rightCount = 1 - leftCount;
            } else {
              leftCount = Math.min(n - 1, Math.max(1, Math.round((n * leftCap) / (leftCap + rightCap))));
              rightCount = n - leftCount;
            }
            const nextXs: number[] = [];
            for (let i = 0; i < leftCount; i++) {
              nextXs.push(leftStart + (leftEnd - leftStart) * ((i + 1) / (leftCount + 1)));
            }
            for (let j = 0; j < rightCount; j++) {
              nextXs.push(rightStart + (rightEnd - rightStart) * ((j + 1) / (rightCount + 1)));
            }
            xs = nextXs;
          }
        }
      }
    }

    const cy = isEntry ? ownerBox.y : ownerBox.y + ownerBox.height;
    group.forEach((port, index) => {
      const cx = xs[index];
      absolute.set(nodeKey(port.id), {
        x: cx - port.width / 2,
        y: cy - port.height / 2,
        width: port.width,
        height: port.height,
      });
    });
  }

  const boxOf = (id: string): LayoutBox | undefined => absolute.get(nodeKey(id)) ?? absolute.get(regionKey(id));

  // Precompute fork/join bar slots ordered by cross-axis center of opposite endpoints.
  const sourceBarSlots = new Map<string, { index: number; count: number }>();
  const targetBarSlots = new Map<string, { index: number; count: number }>();
  const crossCoord = (box: LayoutBox) => (settings.direction === 'LR' ? box.y + box.height / 2 : box.x + box.width / 2);

  const forkEdges = new Map<string, TransitionEdge[]>();
  const joinEdges = new Map<string, TransitionEdge[]>();
  for (const edge of doc.edges) {
    const srcNode = nodeMap.get(edge.source);
    if (srcNode?.umlKind === 'pseudostate' && srcNode.pseudostateKind === 'fork') {
      forkEdges.set(edge.source, [...(forkEdges.get(edge.source) ?? []), edge]);
    }
    const tgtNode = nodeMap.get(edge.target);
    if (tgtNode?.umlKind === 'pseudostate' && tgtNode.pseudostateKind === 'join') {
      joinEdges.set(edge.target, [...(joinEdges.get(edge.target) ?? []), edge]);
    }
  }
  for (const list of forkEdges.values()) {
    const ordered = [...list].sort((a, b) => {
      const ba = boxOf(a.target);
      const bb = boxOf(b.target);
      return (ba ? crossCoord(ba) : 0) - (bb ? crossCoord(bb) : 0);
    });
    ordered.forEach((e, index) => sourceBarSlots.set(e.id, { index, count: ordered.length }));
  }
  for (const list of joinEdges.values()) {
    const ordered = [...list].sort((a, b) => {
      const ba = boxOf(a.source);
      const bb = boxOf(b.source);
      return (ba ? crossCoord(ba) : 0) - (bb ? crossCoord(bb) : 0);
    });
    ordered.forEach((e, index) => targetBarSlots.set(e.id, { index, count: ordered.length }));
  }

  const portNormal = (portId: string, otherId: string): Point | undefined => {
    const ownerId = boundaryPortOwner.get(portId);
    if (!ownerId) return undefined;
    const port = nodeMap.get(portId);
    if (!port) return undefined;
    const insideOwner = otherId === ownerId || isInsideRegion(otherId, ownerId);
    const isEntry = port.pseudostateKind === 'entryPoint';
    if (settings.direction === 'LR') {
      if (isEntry) return insideOwner ? { x: 1, y: 0 } : { x: -1, y: 0 };
      return insideOwner ? { x: -1, y: 0 } : { x: 1, y: 0 };
    }
    if (isEntry) return insideOwner ? { x: 0, y: 1 } : { x: 0, y: -1 };
    return insideOwner ? { x: 0, y: -1 } : { x: 0, y: 1 };
  };

  const feedbackLanes = new Map<string, { index: number; count: number; loopReach: number }>();
  for (const [scope, layout] of layouts) {
    [...layout.feedback].forEach((id, index) =>
      feedbackLanes.set(id, {
        index,
        count: layout.feedback.size,
        loopReach: loopReaches.get(scope) ?? 0,
      }),
    );
  }
  const reversedEdgeIds: string[] = [];
  const paths = new Map<string, Point[]>();
  const alternateRoutes = new Map<string, () => Point[]>();
  const edges = doc.edges.map((edge): TransitionEdge => {
    const scope = edgeScopes.get(edge.id);
    const source = boxOf(edge.source);
    const target = boxOf(edge.target);
    if (scope === undefined || !source || !target) {
      return { ...edge, waypoints: edge.waypoints.map((point) => ({ ...point })) };
    }
    const layout = layouts.get(scope)!;
    const offset = offsets.get(scope)!;
    const feedback = layout.feedback.has(edge.id);
    if (feedback) reversedEdgeIds.push(edge.id);
    const guides = (layout.guides.get(edge.id) ?? []).map(({ x, y }) => ({ x: x + offset.x, y: y + offset.y }));

    const excludedRegions = new Set<string>();
    for (const id of endpointSemanticChains.get(edge.source) ?? []) {
      if (id !== null) excludedRegions.add(id);
    }
    for (const id of endpointSemanticChains.get(edge.target) ?? []) {
      if (id !== null) excludedRegions.add(id);
    }
    for (const id of endpointLayoutChains.get(edge.source) ?? []) {
      if (id !== null) excludedRegions.add(id);
    }
    for (const id of endpointLayoutChains.get(edge.target) ?? []) {
      if (id !== null) excludedRegions.add(id);
    }

    const srcIsRegion = regions.has(edge.source);
    const tgtIsRegion = regions.has(edge.target);
    const blockers: LayoutBox[] = [];
    for (const node of sizedNodes) {
      if (node.id === edge.source || node.id === edge.target) continue;
      if (srcIsRegion && isInsideRegion(node.id, edge.source)) continue;
      if (tgtIsRegion && isInsideRegion(node.id, edge.target)) continue;
      blockers.push(absolute.get(nodeKey(node.id))!);
    }
    for (const region of doc.regions) {
      if (region.id === edge.source || region.id === edge.target) continue;
      if (isOrthogonalRegion(region)) continue;
      if (excludedRegions.has(region.id)) continue;
      if (srcIsRegion && isInsideRegion(region.id, edge.source)) continue;
      if (tgtIsRegion && isInsideRegion(region.id, edge.target)) continue;
      blockers.push(absolute.get(regionKey(region.id))!);
    }

    const srcHint: EndpointRoutingHint = {};
    const tgtHint: EndpointRoutingHint = {};
    const srcSlot = sourceBarSlots.get(edge.id);
    const tgtSlot = targetBarSlots.get(edge.id);
    if (srcSlot) srcHint.barSlot = srcSlot;
    if (tgtSlot) tgtHint.barSlot = tgtSlot;
    const srcNormal = portNormal(edge.source, edge.target);
    const tgtNormal = portNormal(edge.target, edge.source);
    if (srcNormal) srcHint.boundaryNormal = srcNormal;
    if (tgtNormal) tgtHint.boundaryNormal = tgtNormal;
    if (srcIsRegion && isInsideRegion(edge.target, edge.source)) srcHint.inward = true;
    if (tgtIsRegion && isInsideRegion(edge.source, edge.target)) tgtHint.inward = true;
    const hints: EdgeRoutingHints | undefined =
      Object.keys(srcHint).length > 0 || Object.keys(tgtHint).length > 0
        ? {
            ...(Object.keys(srcHint).length > 0 ? { source: srcHint } : {}),
            ...(Object.keys(tgtHint).length > 0 ? { target: tgtHint } : {}),
          }
        : undefined;

    const orthoScopeBox = scope !== null && orthogonalComposites.has(scope) ? absolute.get(regionKey(scope)) : undefined;
    const bounds: LayoutBox = orthoScopeBox
      ? orthoScopeBox
      : { ...offset, width: layout.width, height: layout.height };
    const geometry = { source, target, guides, blockers, bounds };
    const lane = { feedback: feedbackLanes.get(edge.id), parallel: parallelLanes.get(edge.id)! };
    const waypoints = routeEdge(edge, geometry, settings, lane, hints);
    paths.set(edge.id, [center(source), ...waypoints, center(target)]);
    if (feedback && settings.sweepIterations > 0) {
      alternateRoutes.set(edge.id, () => routeEdge(edge, geometry, settings, { ...lane, alternateSide: true }, hints));
    }
    return { ...edge, waypoints };
  });

  // A return lane may cross a forward route lifted out of a region. Compare
  // the two sides after routing all edges, keeping a change only if it helps.
  for (const edge of edges) {
    const alternate = alternateRoutes.get(edge.id);
    if (!alternate) continue;
    const original = paths.get(edge.id)!;
    const others = [...paths].filter(([id]) => id !== edge.id).map(([, path]) => path);
    const before = countRouteCrossings(original, others);
    if (!before) continue;
    const waypoints = alternate();
    const candidate = [original[0], ...waypoints, original[original.length - 1]];
    const after = countRouteCrossings(candidate, others);
    if (after < before) {
      paths.set(edge.id, candidate);
      edge.waypoints = waypoints;
    }
  }

  // Stage 6: Collision-avoiding transition label offsets for UML-enriched graphs.
  const labelObstacles: LayoutBox[] = [];
  if (hasUmlFeatures) {
    for (const node of sizedNodes) {
      const abs = absolute.get(nodeKey(node.id))!;
      labelObstacles.push(abs);
      const nodeLabelBox = computeNodeLabelBox({ ...node, ...abs });
      if (nodeLabelBox) labelObstacles.push(nodeLabelBox);
    }
    for (const region of doc.regions) {
      const abs = absolute.get(regionKey(region.id))!;
      const segs = absoluteSeparators.get(region.id);
      const regLabelBox = computeRegionLabelBox({ ...region, ...abs, separatorSegments: segs });
      if (regLabelBox) labelObstacles.push(regLabelBox);
      if (!isOrthogonalRegion(region)) {
        labelObstacles.push(...outlineBoxes(abs, 1));
        const headerH = compositeHeaderHeights.get(region.id) ?? 0;
        if (headerH > 0) {
          labelObstacles.push({ x: abs.x, y: abs.y, width: abs.width, height: headerH });
        }
      }
      if (segs) {
        for (const [a, b] of segs) {
          labelObstacles.push(strokeBox(a, b, 2));
        }
      }
    }
  }

  const finalEdges = !hasUmlFeatures
    ? edges
    : edges.map((edge): TransitionEdge => {
        const labelText = formatTransitionLabel(edge);
        if (!labelText.trim()) {
          return edge;
        }
    const srcNode = nodeMap.get(edge.source);
    const tgtNode = nodeMap.get(edge.target);
    const srcReg = regions.get(edge.source);
    const tgtReg = regions.get(edge.target);
    const srcBox = boxOf(edge.source);
    const tgtBox = boxOf(edge.target);
    if (!srcBox || !tgtBox) return edge;

    const srcShape = srcNode
      ? toNodeClipShape(srcNode, srcBox)
      : srcReg
        ? toRegionClipShape(srcReg, srcBox)
        : undefined;
    const tgtShape = tgtNode
      ? toNodeClipShape(tgtNode, tgtBox)
      : tgtReg
        ? toRegionClipShape(tgtReg, tgtBox)
        : undefined;
    if (!srcShape || !tgtShape) return edge;

    const path = edge.waypoints;
    const start =
      path.length > 0 && isBarNode(srcNode)
        ? clampPointToBarOutline(srcBox, path[0])
        : clipToUmlOutline(srcShape, path[0] ?? center(tgtBox));
    const end =
      path.length > 0 && isBarNode(tgtNode)
        ? clampPointToBarOutline(tgtBox, path[path.length - 1])
        : clipToUmlOutline(tgtShape, path[path.length - 1] ?? center(srcBox));
    const drawnPoints = [start, ...path, end];

    let container: LayoutBox | undefined;
    const ownerComp = resolveEdgeContainerOwner(edge);
    if (ownerComp) {
      const compAbs = absolute.get(regionKey(ownerComp.id));
      const headerH = compositeHeaderHeights.get(ownerComp.id) ?? 0;
      if (compAbs) {
        const insetComp: LayoutBox = {
          x: compAbs.x + 2,
          y: compAbs.y + headerH + 2,
          width: compAbs.width - 4,
          height: compAbs.height - headerH - 4,
        };
        if (insetComp.width >= 20 && insetComp.height >= 20) {
          container = insetComp;
        }
      }
    }

    const offset = placeEdgeLabelAvoidingObstacles(
      drawnPoints,
      labelText,
      labelObstacles,
      8,
      container ? { container } : undefined,
    );
    const placed = computeEdgeLabelBox(drawnPoints, labelText, offset);
    if (placed) labelObstacles.push(placed.box);

    if (offset) {
      return { ...edge, labelOffset: offset };
    }
    if (edge.labelOffset !== undefined) {
      const { labelOffset: _dropped, ...rest } = edge;
      return rest;
    }
    return edge;
  });

  return {
    document: {
      ...doc,
      layoutApplied: true,
      nodes: sizedNodes.map((node) => ({ ...node, ...absolute.get(nodeKey(node.id))! })),
      // An explicit re-layout restores the proxy to the center of its new box.
      regions: doc.regions.map((region) => {
        const next: RegionNode = {
          ...region,
          ...absolute.get(regionKey(region.id))!,
          collapsedPosition: undefined,
        };
        const segs = absoluteSeparators.get(region.id);
        if (segs) next.separatorSegments = segs;
        return next;
      }),
      edges: finalEdges,
    },
    stats: {
      reversedEdgeIds,
      dummyNodeCount: [...layouts.values()].reduce((sum, layout) => sum + layout.dummyNodeCount, 0),
      iterationsRun: [...layouts.values()].reduce((max, layout) => Math.max(max, layout.iterationsRun), 0),
    },
  };
}

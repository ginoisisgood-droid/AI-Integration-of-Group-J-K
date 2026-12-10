import type {
  RegionNode,
  StateMachineDocument,
  VisibleEdge,
  VisibleGraph,
  VisibleNode,
  VisibleRegion,
} from '../types/graph';

import { proxySize } from './regionGeometry';

/**
 * Finds the outermost collapsed ancestor region for a given starting regionId.
 * Returns null if neither the starting region nor any ancestor is collapsed.
 */
function findOutermostCollapsedRegion(
  startRegionId: string | null,
  regionMap: Map<string, RegionNode>,
): RegionNode | null {
  let currentId = startRegionId;
  let outermostCollapsed: RegionNode | null = null;
  const visited = new Set<string>();

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const region = regionMap.get(currentId);
    if (!region) {
      break;
    }
    if (region.collapsed) {
      outermostCollapsed = region;
    }
    currentId = region.parentId;
  }

  return outermostCollapsed;
}

/**
 * Pure projection from UnderlyingGraph (StateMachineDocument) to VisibleGraph.
 *
 * - Legacy regions use composite frames. Only parallel lanes have dashed dividers.
 * - Collapsed regions render as standard circular proxy nodes, hiding internal
 *   nodes, sub-regions, and internal edges while redirecting cross-boundary edges
 *   to the outermost collapsed ancestor region.
 * - Does not mutate the input document.
 */
export function projectVisibleGraph(doc: StateMachineDocument): VisibleGraph {
  const regionMap = new Map<string, RegionNode>(doc.regions.map((r) => [r.id, r]));
  const nodeMap = new Map(doc.nodes.map((n) => [n.id, n]));

  const visibleRegions: VisibleRegion[] = [];
  const visibleNodes: VisibleNode[] = [];

  for (const region of doc.regions) {
    const collapsedAncestor = findOutermostCollapsedRegion(region.parentId, regionMap);
    if (collapsedAncestor) {
      // Hidden because an ancestor region is collapsed.
      continue;
    }

    if (region.collapsed) {
      const { radius, width, height } = proxySize(region);
      const center = region.collapsedPosition ?? {
        x: region.x + region.width / 2,
        y: region.y + region.height / 2,
      };
      visibleNodes.push({
        id: region.id,
        label: region.anonymous ? '' : region.label,
        kind: 'collapsed-region',
        x: center.x - width / 2,
        y: center.y - radius,
        width,
        height,
        anonymous: region.anonymous,
        behaviors: structuredClone(region.behaviors),
        internalTransitions: structuredClone(region.internalTransitions),
        radius,
        regionId: region.parentId,
        sourceRegionId: region.id,
      });
    } else {
      const { collapsed, collapsedRadius, collapsedPosition, ...view } = region;
      visibleRegions.push({ ...structuredClone(view), role: view.role ?? 'composite' });
    }
  }

  for (const node of doc.nodes) {
    const collapsedAncestor = findOutermostCollapsedRegion(node.regionId, regionMap);
    if (collapsedAncestor) {
      // Hidden inside a collapsed region.
      continue;
    }

    visibleNodes.push({ ...structuredClone(node), kind: 'state' });
  }

  const visibleEdges: VisibleEdge[] = [];

  for (const edge of doc.edges) {
    const srcNode = nodeMap.get(edge.source);
    const tgtNode = nodeMap.get(edge.target);
    if ((!srcNode && !regionMap.has(edge.source)) || (!tgtNode && !regionMap.has(edge.target))) continue;
    const srcCollapsed = findOutermostCollapsedRegion(srcNode ? srcNode.regionId : edge.source, regionMap);
    const tgtCollapsed = findOutermostCollapsedRegion(tgtNode ? tgtNode.regionId : edge.target, regionMap);

    const displaySource = srcCollapsed ? srcCollapsed.id : edge.source;
    const displayTarget = tgtCollapsed ? tgtCollapsed.id : edge.target;

    // Both endpoints belong to the same collapsed region -> internal edge, hide it.
    if (
      srcCollapsed &&
      tgtCollapsed &&
      srcCollapsed.id === tgtCollapsed.id &&
      !(edge.source === srcCollapsed.id && edge.target === srcCollapsed.id)
    ) {
      continue;
    }

    const isRedirected = Boolean(srcCollapsed || tgtCollapsed);

    const { source, target, ...view } = structuredClone(edge);
    if (isRedirected) {
      view.waypoints = [];
      delete view.labelOffset;
    }
    visibleEdges.push({
      ...view,
      originalSource: source,
      originalTarget: target,
      displaySource,
      displayTarget,
      isRedirected,
    });
  }

  return {
    nodes: visibleNodes,
    edges: visibleEdges,
    regions: visibleRegions,
  };
}

import type { StateMachineDocument } from '../types/graph';

/** Containing region IDs from the root to the nearest parent of a vertex. */
export function endpointRegionChain(doc: StateMachineDocument) {
  const parents = new Map<string, string | null>([
    ...doc.nodes.map((node) => [node.id, node.regionId] as const),
    ...doc.regions.map((region) => [region.id, region.parentId] as const),
  ]);
  const chains = new Map<string, string[]>();
  return (id: string): string[] => {
    const cached = chains.get(id);
    if (cached) return cached;
    const ancestors: string[] = [];
    const visited = new Set([id]);
    let parent = parents.get(id);
    while (parent && !visited.has(parent)) {
      visited.add(parent);
      ancestors.push(parent);
      parent = parents.get(parent);
    }
    const chain = ancestors.reverse();
    chains.set(id, chain);
    return chain;
  };
}

export function commonRegion(left: readonly string[], right: readonly string[]): string | null {
  let common: string | null = null;
  for (let i = 0; i < left.length && left[i] === right[i]; i++) common = left[i];
  return common;
}

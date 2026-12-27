import type { GraphEdge } from "../graph/types.js";

export type ConfidenceFilter = "extracted" | "all";

/**
 * Build reverse adjacency list from graph edges.
 *
 * For each edge where source imports target, maps target -> [source, ...].
 * This answers: "who imports this file?" (D-13)
 *
 * When confidenceFilter='extracted', edges with confidence 'inferred' or
 * 'ambiguous' are excluded. Edges with undefined confidence are treated as
 * 'extracted' for back-compat.
 */
export function buildReverseAdjacency(
  edges: GraphEdge[],
  confidenceFilter: ConfidenceFilter = "all",
): Map<string, string[]> {
  const reverse = new Map<string, string[]>();

  for (const edge of edges) {
    if (confidenceFilter === "extracted") {
      const c = edge.confidence ?? "extracted";
      if (c !== "extracted") continue;
    }
    const importers = reverse.get(edge.target);
    if (importers) {
      importers.push(edge.source);
    } else {
      reverse.set(edge.target, [edge.source]);
    }
  }

  return reverse;
}

/**
 * Compute blast radius via multi-source BFS on reverse adjacency list.
 *
 * Seeds the BFS queue with all changed nodes at distance 0.
 * Expands via reverse adjacency (who imports the changed file).
 * Skips external nodes (D-12) and already-visited nodes.
 *
 * Returns Map of nodeId -> BFS distance (0 = directly changed, 1+ = impacted).
 */
export function computeBlastRadius(
  changedNodeIds: Set<string>,
  reverseAdj: Map<string, string[]>,
  externalIds: Set<string>,
): Map<string, number> {
  const distances = new Map<string, number>();

  // Seed queue with all changed nodes at distance 0
  const queue: Array<{ nodeId: string; distance: number }> = [];
  for (const nodeId of changedNodeIds) {
    distances.set(nodeId, 0);
    queue.push({ nodeId, distance: 0 });
  }

  // BFS expansion (index-based to avoid O(n) shift)
  let head = 0;
  while (head < queue.length) {
    const item = queue[head++];
    if (!item) continue;
    const { nodeId, distance } = item;
    const importers = reverseAdj.get(nodeId) ?? [];

    for (const importer of importers) {
      // Skip external nodes and already-visited
      if (externalIds.has(importer)) continue;
      if (distances.has(importer)) continue;

      const newDist = distance + 1;
      distances.set(importer, newDist);
      queue.push({ nodeId: importer, distance: newDist });
    }
  }

  return distances;
}

/**
 * Detect cycles using DFS with three-color algorithm (D-14).
 *
 * WHITE (0) = unvisited, GRAY (1) = in current DFS path, BLACK (2) = fully processed.
 * Only GRAY->GRAY transitions are back edges (true cycles).
 * GRAY->BLACK is cross/forward edge, NOT a cycle.
 *
 * Returns list of back edge pairs that form cycles.
 */
export function detectCycles(
  nodeIds: string[],
  forwardAdj: Map<string, string[]>,
): Array<{ source: string; target: string }> {
  const WHITE = 0,
    GRAY = 1,
    BLACK = 2;
  const color = new Map<string, number>();
  const cycleEdges: Array<{ source: string; target: string }> = [];

  // Initialize all nodes as WHITE
  for (const id of nodeIds) {
    color.set(id, WHITE);
  }

  // Iterative DFS to avoid stack overflow on deep graphs
  for (const id of nodeIds) {
    if (color.get(id) !== WHITE) continue;

    const stack: Array<{ nodeId: string; neighborIdx: number }> = [
      { nodeId: id, neighborIdx: 0 },
    ];
    color.set(id, GRAY);

    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      if (!frame) break;
      const neighbors = forwardAdj.get(frame.nodeId) ?? [];

      if (frame.neighborIdx < neighbors.length) {
        const neighbor = neighbors[frame.neighborIdx++];
        if (neighbor === undefined) continue;
        const neighborColor = color.get(neighbor);

        if (neighborColor === GRAY) {
          cycleEdges.push({ source: frame.nodeId, target: neighbor });
        } else if (neighborColor === WHITE) {
          color.set(neighbor, GRAY);
          stack.push({ nodeId: neighbor, neighborIdx: 0 });
        }
      } else {
        color.set(frame.nodeId, BLACK);
        stack.pop();
      }
    }
  }

  return cycleEdges;
}

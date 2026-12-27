import type { Graph } from "./types.js";
import { buildForwardAdjacency } from "./builder.js";
import { buildReverseAdjacency } from "../diff/analyzer.js";

/**
 * Mutates graph nodes in place with fanIn (how many files import this) and
 * fanOut (how many files this imports). External nodes are skipped.
 *
 * Deliberately does NOT compute isHub / hubScore — flagging stable utility
 * modules as hubs fires false alarms on every PR. Surface the data as a
 * neutral stat; let blast radius size drive the actual warning.
 */
export function computeCentrality(graph: Graph): void {
  const reverse = buildReverseAdjacency(graph.edges);
  const forward = buildForwardAdjacency(graph.edges);

  for (const node of graph.nodes) {
    if (node.type === "external") continue;
    node.fanIn = reverse.get(node.id)?.length ?? 0;
    node.fanOut = forward.get(node.id)?.length ?? 0;
  }
}

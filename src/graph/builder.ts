import * as path from "node:path";
import type {
  EdgeConfidence,
  FileParseResult,
  Graph,
  GraphNode,
  GraphEdge,
} from "./types.js";
import { resolveImport, type ResolveMethod } from "../parser/resolver.js";

function combineConfidence(
  specConfidence: EdgeConfidence,
  method: ResolveMethod,
): EdgeConfidence {
  if (specConfidence === "ambiguous") return "ambiguous";
  if (method === "failed") return "ambiguous";
  if (method === "barrel") return "inferred";
  return "extracted";
}

/**
 * Build a dependency graph from parsed file results.
 *
 * Creates file nodes from parse results and external nodes for node_modules imports.
 * Edges represent import relationships (D-05, D-06, D-07).
 */
export function buildGraph(
  parseResults: FileParseResult[],
  repoRoot: string,
  pathAliases: Map<string, string>,
): Graph {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const externalNodeIds = new Set<string>();
  const edgeKeys = new Set<string>();

  // Process each parsed file
  for (const result of parseResults) {
    // Create file node
    const fileNode: GraphNode = {
      id: result.filePath,
      name: path.basename(result.filePath),
      path: result.filePath,
      type: "file",
      functions: result.functions,
      classes: result.classes,
      ...(result.rationales && result.rationales.length > 0
        ? { rationales: result.rationales }
        : {}),
    };
    nodes.push(fileNode);

    // Process imports
    const importerDir = path.dirname(path.join(repoRoot, result.filePath));

    for (const importSpec of result.imports) {
      // Ambiguous specs (template-string dynamic imports) have a prefix hint
      // but no real target -- skip resolution, they won't map to a file anyway.
      if (importSpec.confidence === "ambiguous" || !importSpec.spec) {
        continue;
      }
      const { resolved, isExternal, method } = resolveImport(
        importSpec.spec,
        importerDir,
        repoRoot,
        pathAliases,
      );

      // Create external node if needed (deduplicated)
      if (isExternal && !externalNodeIds.has(resolved)) {
        externalNodeIds.add(resolved);
        const externalNode: GraphNode = {
          id: resolved,
          name: resolved,
          path: resolved,
          type: "external",
          functions: [],
          classes: [],
        };
        nodes.push(externalNode);
      }

      const confidence = combineConfidence(importSpec.confidence, method);

      // Create edge (deduplicate)
      const edgeKey = `${result.filePath}:${resolved}`;
      if (!edgeKeys.has(edgeKey)) {
        edgeKeys.add(edgeKey);
        edges.push({
          source: result.filePath,
          target: resolved,
          type: "import",
          confidence,
        });
      }
    }
  }

  return { nodes, edges };
}

/**
 * Build forward adjacency list from graph edges.
 *
 * For each edge, maps source -> [target, ...].
 * This creates the forward adjacency list needed by DFS cycle detection.
 */
export function buildForwardAdjacency(
  edges: GraphEdge[],
): Map<string, string[]> {
  const forward = new Map<string, string[]>();

  for (const edge of edges) {
    const targets = forward.get(edge.source);
    if (targets) {
      targets.push(edge.target);
    } else {
      forward.set(edge.source, [edge.target]);
    }
  }

  return forward;
}

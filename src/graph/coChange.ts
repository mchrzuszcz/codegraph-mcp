import type { Graph, CoChangeEdge, CoChangeLink } from "./types.js";
import type { CommitRecord } from "../git/history.js";

export interface CoChangeOptions {
  maxCommitSize?: number; // skip commits touching > N files (default 30)
  minRevisions?: number; // file must appear in >= N filtered commits (default 5)
  minCoCommits?: number; // pair must co-occur >= N times (default 3)
  minSupport?: number; // pair / total filtered commits (default 0.005)
  minConfidence?: number; // co-commits / source revisions (default 0.3)
  maxLinksPerNode?: number; // top-N strongest per node (default 5)
  maxEdges?: number; // global cap on graph.coChangeEdges (default 200)
}

/**
 * Compute temporal coupling from commit history and mutate graph nodes
 * with coChangeLinks (top-N strongest per node) plus graph.coChangeEdges
 * (global top-N undirected pairs).
 *
 * Algorithm:
 *   1. Filter commits where files.length > maxCommitSize (mass-format poison)
 *   2. Project file lists onto known graph file nodes
 *   3. Count per-file revisions and per-pair co-occurrences
 *   4. Drop pairs that don't satisfy minCoCommits / minSupport / minConfidence
 *   5. Per node: keep top-N by confidence
 *   6. Globally: keep top-N undirected pairs by max-confidence
 *
 * Inspired by Adam Tornhill's Code Maat / "Your Code as a Crime Scene".
 */
export function computeCoChange(
  graph: Graph,
  commits: CommitRecord[],
  options: CoChangeOptions = {},
): void {
  const maxCommitSize = options.maxCommitSize ?? 30;
  const minRevisions = options.minRevisions ?? 5;
  const minCoCommits = options.minCoCommits ?? 3;
  const minSupport = options.minSupport ?? 0.005;
  const minConfidence = options.minConfidence ?? 0.3;
  const maxLinksPerNode = options.maxLinksPerNode ?? 5;
  const maxEdges = options.maxEdges ?? 200;

  const knownFileIds = new Set(
    graph.nodes.filter((n) => n.type === "file").map((n) => n.id),
  );
  if (knownFileIds.size === 0) return;

  // Filter + project
  const filteredCommits: string[][] = [];
  for (const c of commits) {
    if (c.files.length > maxCommitSize) continue;
    const projected = c.files.filter((f) => knownFileIds.has(f));
    if (projected.length < 2) continue;
    filteredCommits.push(projected);
  }
  const totalCommits = filteredCommits.length;
  if (totalCommits === 0) return;

  // Per-file revision counts
  const revisions = new Map<string, number>();
  for (const files of filteredCommits) {
    const seen = new Set<string>();
    for (const f of files) {
      if (seen.has(f)) continue;
      seen.add(f);
      revisions.set(f, (revisions.get(f) ?? 0) + 1);
    }
  }

  // Pair counts
  const pairCounts = new Map<string, number>();
  const pairKey = (a: string, b: string) =>
    a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;

  for (const files of filteredCommits) {
    const sorted = [...new Set(files)].sort();
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i];
      if (a === undefined || (revisions.get(a) ?? 0) < minRevisions) continue;
      for (let j = i + 1; j < sorted.length; j++) {
        const b = sorted[j];
        if (b === undefined || (revisions.get(b) ?? 0) < minRevisions) continue;
        const k = pairKey(a, b);
        pairCounts.set(k, (pairCounts.get(k) ?? 0) + 1);
      }
    }
  }

  // Per-node best links + global edges
  const linksByNode = new Map<string, CoChangeLink[]>();
  const globalEdges: CoChangeEdge[] = [];

  for (const [k, coCommits] of pairCounts) {
    if (coCommits < minCoCommits) continue;
    const support = coCommits / totalCommits;
    if (support < minSupport) continue;

    const [a, b] = k.split("\u0000");
    if (a === undefined || b === undefined) continue;
    const revA = revisions.get(a) ?? 0;
    const revB = revisions.get(b) ?? 0;
    const confAtoB = coCommits / revA;
    const confBtoA = coCommits / revB;

    if (confAtoB >= minConfidence) {
      pushLink(linksByNode, a, {
        target: b,
        confidence: confAtoB,
        support,
        coCommits,
      });
    }
    if (confBtoA >= minConfidence) {
      pushLink(linksByNode, b, {
        target: a,
        confidence: confBtoA,
        support,
        coCommits,
      });
    }

    const maxConf = Math.max(confAtoB, confBtoA);
    if (maxConf >= minConfidence) {
      globalEdges.push({
        source: a,
        target: b,
        confidence: maxConf,
        support,
        coCommits,
      });
    }
  }

  // Trim per-node top-N
  for (const node of graph.nodes) {
    if (node.type !== "file") continue;
    const links = linksByNode.get(node.id);
    if (!links || links.length === 0) continue;
    links.sort((x, y) => y.confidence - x.confidence);
    node.coChangeLinks = links.slice(0, maxLinksPerNode);
  }

  // Trim global top-N
  globalEdges.sort((x, y) => y.confidence - x.confidence);
  graph.coChangeEdges = globalEdges.slice(0, maxEdges);
}

function pushLink(
  map: Map<string, CoChangeLink[]>,
  key: string,
  link: CoChangeLink,
): void {
  let arr = map.get(key);
  if (!arr) {
    arr = [];
    map.set(key, arr);
  }
  arr.push(link);
}

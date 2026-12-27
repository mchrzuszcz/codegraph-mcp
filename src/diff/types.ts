export type DiffStatus = "added" | "modified" | "deleted";

export interface DiffFile {
  path: string; // relative path (matches GraphNode.id)
  status: DiffStatus;
}

export interface BlastRadiusResult {
  distances: Map<string, number>; // nodeId -> BFS distance (0 = changed)
  changedCount: number;
  affectedCount: number; // nodes at distance > 0
  maxDepth: number;
  cycleEdges: Array<{ source: string; target: string }>;
  blastRatio: number; // (changed + affected) / internal node count
  untestedInBlastCount: number; // files in blast radius where hasTests===false
  untestedInBlastTotal: number; // total files in blast radius eligible for coverage check
  coChangeOutsideDiff: number; // unique co-change targets of changed files NOT in blast
}

export interface DiffResult {
  range: string; // "main..feature" or "uncommitted"
  files: DiffFile[];
  blastRadius: BlastRadiusResult;
  narrative?: import("../git/diffNarrative.js").DiffNarrative;
}

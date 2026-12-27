import { join, resolve } from "node:path";
import { discoverFiles } from "../utils/files.js";
import { readTsconfigPaths } from "../utils/tsconfig.js";
import { extractFileData } from "../parser/extractor.js";
import { buildGraph, buildForwardAdjacency } from "../graph/builder.js";
import { computeCentrality } from "../graph/centrality.js";
import { computeTestCoverage } from "../graph/testCoverage.js";
import { computeCoChange, type CoChangeOptions } from "../graph/coChange.js";
import { getCommitHistory } from "../git/history.js";
import { getDiffNarrative, type DiffNarrative } from "../git/diffNarrative.js";
import {
  getChangedFiles,
  mapDiffFilesToNodes,
  getChangedLines,
  findChangedSymbols,
} from "../diff/git-diff.js";
import {
  buildReverseAdjacency,
  computeBlastRadius,
  detectCycles,
  type ConfidenceFilter,
} from "../diff/analyzer.js";
import type { DiffStatus } from "../diff/types.js";
import type { FileParseResult, Graph } from "../graph/types.js";

export interface AnalyzeOptions {
  diff?: string;
  exclude?: string[];
  confidenceFilter?: ConfidenceFilter;
  includeCoverage?: boolean;
  includeCoChange?: boolean;
  coChangeMaxCommits?: number;
  coChangeOptions?: CoChangeOptions;
  includeDiff?: boolean;
}

export interface DiffReportFile {
  path: string;
  status: DiffStatus;
  changedSymbols?: string[];
}

export interface CycleEdge {
  source: string;
  target: string;
}

export interface DiffReport {
  range: string;
  files: DiffReportFile[];
  distances: Record<string, number>;
  changedCount: number;
  affectedCount: number;
  maxDepth: number;
  cycleEdges: CycleEdge[];
  blastRatio: number;
  untestedInBlastCount: number;
  untestedInBlastTotal: number;
  coChangeOutsideDiff: number;
  forgottenCoChangeFiles: string[];
  narrative?: DiffNarrative;
}

export interface AnalysisReport {
  repoRoot: string;
  analyzedFiles: number;
  parseErrors: string[];
  graph: Graph;
  cycleEdges: CycleEdge[];
  diff?: DiffReport;
}

/**
 * Run headless static AST, dependency graph, co-change, coverage, and optional
 * git diff blast-radius analysis for a TypeScript/JavaScript repository.
 *
 * Purely read-only and free of stdout/stderr side effects so it is safe to run
 * inside stdio MCP servers and CLI JSON pipelines.
 */
export async function analyzeRepository(
  targetPath: string,
  options: AnalyzeOptions = {},
): Promise<AnalysisReport> {
  const repoRoot = resolve(targetPath);
  const files = await discoverFiles(repoRoot, options.exclude);
  const pathAliases = readTsconfigPaths(repoRoot);

  const parseResults: FileParseResult[] = [];
  const parseErrors: string[] = [];

  for (const file of files) {
    try {
      parseResults.push(extractFileData(join(repoRoot, file), repoRoot));
    } catch {
      parseErrors.push(file);
    }
  }

  const graph = buildGraph(parseResults, repoRoot, pathAliases);
  computeCentrality(graph);

  if (options.includeCoverage !== false) {
    computeTestCoverage(graph, repoRoot);
  }

  if (options.includeCoChange !== false) {
    try {
      const commits = await getCommitHistory(repoRoot, {
        maxCommits: options.coChangeMaxCommits ?? 2000,
      });
      computeCoChange(graph, commits, options.coChangeOptions);
    } catch {
      // Non-fatal: directory may not be a git repository or may have no commits yet.
    }
  }

  const forwardAdj = buildForwardAdjacency(graph.edges);
  const internalNodeIds = graph.nodes
    .filter((n) => n.type === "file")
    .map((n) => n.id);
  const cycleEdges = detectCycles(internalNodeIds, forwardAdj);

  let diffReport: DiffReport | undefined;

  if (options.includeDiff !== false) {
    try {
      const parsedFiles = await getChangedFiles(repoRoot, options.diff);
      if (parsedFiles.length > 0) {
        const nodeIds = new Set(graph.nodes.map((n) => n.id));
        const changedMap = mapDiffFilesToNodes(parsedFiles, nodeIds);
        const externalIds = new Set(
          graph.nodes.filter((n) => n.type === "external").map((n) => n.id),
        );
        const reverseAdj = buildReverseAdjacency(
          graph.edges,
          options.confidenceFilter ?? "all",
        );
        const distancesMap = computeBlastRadius(
          new Set(changedMap.keys()),
          reverseAdj,
          externalIds,
        );

        const diffFileMap = new Map<string, (typeof parsedFiles)[number]>();
        for (const f of parsedFiles) {
          const p = (f.to ?? f.from ?? "").replace(/^[ab]\//, "");
          if (p && p !== "/dev/null") diffFileMap.set(p, f);
        }

        const changedSymbolsByPath = new Map<string, string[]>();

        for (const node of graph.nodes) {
          const status = changedMap.get(node.id);
          if (status) node.diffStatus = status;

          const dist = distancesMap.get(node.id);
          if (dist !== undefined) node.blastDistance = dist;

          const diffFile = diffFileMap.get(node.id);
          if (diffFile && status === "modified") {
            const changedLines = getChangedLines(diffFile);
            const symbols = findChangedSymbols(changedLines, node);
            if (symbols.length > 0) {
              node.changedSymbols = symbols;
              changedSymbolsByPath.set(node.id, symbols);
            }
          } else if (status === "added") {
            const symbols = [
              ...node.functions.map((fn) => fn.name),
              ...node.classes.map((cls) => cls.name),
            ];
            node.changedSymbols = symbols;
            changedSymbolsByPath.set(node.id, symbols);
          }
        }

        const changedCount = changedMap.size;
        const distanceValues = [...distancesMap.values()];
        const affectedCount = distanceValues.filter((d) => d > 0).length;
        const maxDepth =
          distanceValues.length > 0 ? Math.max(...distanceValues) : 0;
        const internalCount = internalNodeIds.length;
        const blastRatio =
          internalCount > 0 ? (changedCount + affectedCount) / internalCount : 0;

        let untestedInBlastCount = 0;
        let untestedInBlastTotal = 0;
        const blastSet = new Set<string>();

        for (const node of graph.nodes) {
          if (node.type !== "file" || node.blastDistance === undefined) continue;
          blastSet.add(node.id);
          if (typeof node.hasTests !== "boolean") continue;
          untestedInBlastTotal += 1;
          if (!node.hasTests) untestedInBlastCount += 1;
        }

        const coChangeForgotten = new Set<string>();
        for (const node of graph.nodes) {
          if (node.diffStatus === undefined || !node.coChangeLinks) continue;
          for (const link of node.coChangeLinks) {
            if (!blastSet.has(link.target)) {
              coChangeForgotten.add(link.target);
            }
          }
        }

        const distances: Record<string, number> = {};
        for (const [nodeId, dist] of distancesMap.entries()) {
          distances[nodeId] = dist;
        }

        const narrative = await getDiffNarrative(repoRoot, options.diff);
        const forgottenCoChangeFiles = [...coChangeForgotten].sort();

        diffReport = {
          range: options.diff ?? "uncommitted",
          files: [...changedMap.entries()].map(([filePath, status]) => {
            const symbols = changedSymbolsByPath.get(filePath);
            return symbols && symbols.length > 0
              ? { path: filePath, status, changedSymbols: symbols }
              : { path: filePath, status };
          }),
          distances,
          changedCount,
          affectedCount,
          maxDepth,
          cycleEdges,
          blastRatio,
          untestedInBlastCount,
          untestedInBlastTotal,
          coChangeOutsideDiff: forgottenCoChangeFiles.length,
          forgottenCoChangeFiles,
          ...(narrative ? { narrative } : {}),
        };
      }
    } catch {
      // Non-fatal: directory may not be a git repo or the diff range may have no valid commit.
    }
  }

  return {
    repoRoot,
    analyzedFiles: parseResults.length,
    parseErrors,
    graph,
    cycleEdges,
    ...(diffReport ? { diff: diffReport } : {}),
  };
}

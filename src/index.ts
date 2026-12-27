export {
  analyzeRepository,
  type AnalysisReport,
  type AnalyzeOptions,
  type CycleEdge,
  type DiffReport,
  type DiffReportFile,
} from "./core/analyze.js";

export {
  createCodeGraphMcpServer,
  startStdioServer,
  type CodeGraphMcpOptions,
} from "./mcp/server.js";

export {
  formatSafeError,
  resolveAllowedRepoPath,
  ToolInputError,
  validateDiffRange,
  validateExcludePatterns,
  validateRelativeFilePath,
} from "./mcp/security.js";

export {
  buildReverseAdjacency,
  computeBlastRadius,
  detectCycles,
  type ConfidenceFilter,
} from "./diff/analyzer.js";

export {
  findChangedSymbols,
  getChangedFiles,
  getChangedLines,
  mapDiffFilesToNodes,
} from "./diff/git-diff.js";

export { getCommitHistory, parseLogOutput, type CommitRecord } from "./git/history.js";
export {
  getDiffNarrative,
  parseNarrativeOutput,
  type DiffCommitMeta,
  type DiffNarrative,
} from "./git/diffNarrative.js";

export { buildForwardAdjacency, buildGraph } from "./graph/builder.js";
export { computeCentrality } from "./graph/centrality.js";
export { computeCoChange, type CoChangeOptions } from "./graph/coChange.js";
export { computeTestCoverage } from "./graph/testCoverage.js";

export type {
  CoChangeEdge,
  CoChangeLink,
  EdgeConfidence,
  ExtractedImport,
  FileParseResult,
  Graph,
  GraphEdge,
  GraphNode,
  Rationale,
} from "./graph/types.js";

export type { LanguagePlugin } from "./parser/plugin.js";
export {
  getPluginForFile,
  getSupportedExtensions,
  registerPlugin,
} from "./parser/registry.js";
export { extractFileData } from "./parser/extractor.js";
export { resolveImport, type ResolveMethod, type ResolveResult } from "./parser/resolver.js";
export { discoverFiles } from "./utils/files.js";
export { readTsconfigPaths } from "./utils/tsconfig.js";

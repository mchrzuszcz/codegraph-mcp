export interface Rationale {
  kind: "jsdoc" | "why" | "note" | "todo" | "file";
  text: string;
  line: number;
  targetSymbol?: string;
}

export type EdgeConfidence = "extracted" | "inferred" | "ambiguous";

export interface CoChangeLink {
  target: string;
  confidence: number;
  support: number;
  coCommits: number;
}

export interface CoChangeEdge {
  source: string;
  target: string;
  confidence: number;
  support: number;
  coCommits: number;
}

export interface GraphNode {
  id: string;
  name: string;
  path: string;
  type: "file" | "external";
  functions: Array<{ name: string; line: number; endLine: number }>;
  classes: Array<{ name: string; line: number; endLine: number }>;
  diffStatus?: "added" | "modified" | "deleted";
  blastDistance?: number;
  changedSymbols?: string[];
  rationales?: Rationale[];
  fanIn?: number;
  fanOut?: number;
  hasTests?: boolean;
  testFiles?: string[];
  coChangeLinks?: CoChangeLink[];
}

export interface GraphEdge {
  source: string;
  target: string;
  type: "import";
  confidence?: EdgeConfidence;
}

export interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  coChangeEdges?: CoChangeEdge[];
}

export interface ExtractedImport {
  spec: string;
  confidence: EdgeConfidence;
  line: number;
}

export interface FileParseResult {
  filePath: string;
  imports: ExtractedImport[];
  functions: Array<{ name: string; line: number; endLine: number }>;
  classes: Array<{ name: string; line: number; endLine: number }>;
  rationales?: Rationale[];
}

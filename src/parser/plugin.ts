import type { Language, Node } from "web-tree-sitter";
import type { ExtractedImport, Rationale } from "../graph/types.js";

export interface LanguagePlugin {
  name: string;
  extensions: string[];
  getLanguage(ext: string): Language;
  extractImports(rootNode: Node): ExtractedImport[];
  extractFunctions(
    rootNode: Node,
  ): Array<{ name: string; line: number; endLine: number }>;
  extractClasses(
    rootNode: Node,
  ): Array<{ name: string; line: number; endLine: number }>;
  extractRationales?(rootNode: Node): Rationale[];
}

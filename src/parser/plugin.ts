import type Parser from "tree-sitter";
import type { ExtractedImport, Rationale } from "../graph/types.js";

export interface LanguagePlugin {
  name: string;
  extensions: string[];
  getLanguage(ext: string): Parser.Language;
  extractImports(rootNode: Parser.SyntaxNode): ExtractedImport[];
  extractFunctions(
    rootNode: Parser.SyntaxNode,
  ): Array<{ name: string; line: number; endLine: number }>;
  extractClasses(
    rootNode: Parser.SyntaxNode,
  ): Array<{ name: string; line: number; endLine: number }>;
  extractRationales?(rootNode: Parser.SyntaxNode): Rationale[];
}

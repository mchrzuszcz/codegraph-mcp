import type Parser from "tree-sitter";
import JavaScript from "tree-sitter-javascript";
import type { LanguagePlugin } from "../plugin.js";
import type { ExtractedImport } from "../../graph/types.js";
import {
  extractImports,
  extractRequires,
  extractFunctions,
  extractClasses,
  extractRationales,
} from "./shared-extractors.js";

const javascriptPlugin: LanguagePlugin = {
  name: "javascript",
  extensions: [".js", ".jsx"],

  getLanguage(_ext: string): Parser.Language {
    return JavaScript as unknown as Parser.Language;
  },

  extractImports(rootNode: Parser.SyntaxNode): ExtractedImport[] {
    return [...extractImports(rootNode), ...extractRequires(rootNode)];
  },

  extractFunctions,
  extractClasses,
  extractRationales,
};

export default javascriptPlugin;

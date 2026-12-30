import { fileURLToPath } from "node:url";
import { Language, type Node } from "web-tree-sitter";
import "../wasm-init.js";
import type { LanguagePlugin } from "../plugin.js";
import type { ExtractedImport } from "../../graph/types.js";
import {
  extractImports,
  extractRequires,
  extractFunctions,
  extractClasses,
  extractRationales,
} from "./shared-extractors.js";

const jsLanguage = await Language.load(
  fileURLToPath(
    new URL("../../../grammars/tree-sitter-javascript.wasm", import.meta.url),
  ),
);

const javascriptPlugin: LanguagePlugin = {
  name: "javascript",
  extensions: [".js", ".jsx"],

  getLanguage(_ext: string): Language {
    return jsLanguage;
  },

  extractImports(rootNode: Node): ExtractedImport[] {
    return [...extractImports(rootNode), ...extractRequires(rootNode)];
  },

  extractFunctions,
  extractClasses,
  extractRationales,
};

export default javascriptPlugin;

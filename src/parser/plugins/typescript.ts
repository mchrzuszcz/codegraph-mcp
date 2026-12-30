import { fileURLToPath } from "node:url";
import { Language } from "web-tree-sitter";
import "../wasm-init.js";
import type { LanguagePlugin } from "../plugin.js";
import {
  extractImports,
  extractFunctions,
  extractClasses,
  extractRationales,
} from "./shared-extractors.js";

const tsLanguage = await Language.load(
  fileURLToPath(
    new URL("../../../grammars/tree-sitter-typescript.wasm", import.meta.url),
  ),
);
const tsxLanguage = await Language.load(
  fileURLToPath(
    new URL("../../../grammars/tree-sitter-tsx.wasm", import.meta.url),
  ),
);

const typescriptPlugin: LanguagePlugin = {
  name: "typescript",
  extensions: [".ts", ".tsx"],

  getLanguage(ext: string): Language {
    if (ext === ".tsx") {
      return tsxLanguage;
    }
    return tsLanguage;
  },

  extractImports,
  extractFunctions,
  extractClasses,
  extractRationales,
};

export default typescriptPlugin;

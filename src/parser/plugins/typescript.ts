import type Parser from "tree-sitter";
import TypeScript from "tree-sitter-typescript";
import type { LanguagePlugin } from "../plugin.js";
import {
  extractImports,
  extractFunctions,
  extractClasses,
  extractRationales,
} from "./shared-extractors.js";

const typescriptPlugin: LanguagePlugin = {
  name: "typescript",
  extensions: [".ts", ".tsx"],

  getLanguage(ext: string): Parser.Language {
    if (ext === ".tsx") {
      return TypeScript.tsx as unknown as Parser.Language;
    }
    return TypeScript.typescript as unknown as Parser.Language;
  },

  extractImports,
  extractFunctions,
  extractClasses,
  extractRationales,
};

export default typescriptPlugin;

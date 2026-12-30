import { Language, type Tree } from "web-tree-sitter";
import { Parser } from "./wasm-init.js";
import { getPluginForFile } from "./registry.js";

// Cache Parser instances per language to avoid repeated setLanguage overhead.
const parsers = new Map<Language, Parser>();

export function getParser(lang: Language): Parser {
  let parser = parsers.get(lang);
  if (!parser) {
    parser = new Parser();
    parser.setLanguage(lang);
    parsers.set(lang, parser);
  }
  return parser;
}

export function parseFile(
  code: string,
  lang: "typescript" | "tsx" | "javascript",
): Tree {
  // Map language keys to file extensions for plugin lookup.
  const extForLang: Record<string, string> = {
    typescript: ".ts",
    tsx: ".tsx",
    javascript: ".js",
  };
  const ext = extForLang[lang];
  if (!ext) {
    throw new Error(`Unsupported language: ${lang}`);
  }
  const plugin = getPluginForFile(`file${ext}`);
  if (!plugin) {
    throw new Error(`Unsupported language: ${lang}`);
  }
  const language = plugin.getLanguage(ext);
  const parser = getParser(language);
  const tree = parser.parse(code);
  if (!tree) {
    throw new Error(`Tree-sitter failed to parse ${lang} source code.`);
  }
  return tree;
}

export function langFromExt(ext: string): "typescript" | "tsx" | "javascript" {
  switch (ext) {
    case ".ts":
      return "typescript";
    case ".tsx":
      return "tsx";
    case ".js":
    case ".jsx":
      return "javascript";
    default:
      return "javascript";
  }
}

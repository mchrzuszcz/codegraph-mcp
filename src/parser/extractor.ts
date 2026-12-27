import * as fs from "node:fs";
import * as path from "node:path";
import Parser from "tree-sitter";
import type { FileParseResult } from "../graph/types.js";
import { getPluginForFile } from "./registry.js";

// Re-export extraction functions from shared-extractors for backward compatibility
export {
  extractImports,
  extractRequires,
  extractFunctions,
  extractClasses,
} from "./plugins/shared-extractors.js";

// Cache Parser instances per language to avoid setLanguage overhead
const parsers = new Map<string, Parser>();

function getParser(lang: Parser.Language): Parser {
  const key = String(lang);
  let parser = parsers.get(key);
  if (!parser) {
    parser = new Parser();
    parser.setLanguage(lang);
    parsers.set(key, parser);
  }
  return parser;
}

/**
 * Read a file, parse it with tree-sitter, and extract all data into a FileParseResult.
 */
export function extractFileData(
  filePath: string,
  repoRoot: string,
): FileParseResult {
  const code = fs.readFileSync(filePath, "utf-8");
  const ext = path.extname(filePath);

  const plugin = getPluginForFile(filePath);
  if (!plugin) {
    return {
      filePath: path.relative(repoRoot, filePath),
      imports: [],
      functions: [],
      classes: [],
    };
  }

  const language = plugin.getLanguage(ext);
  const parser = getParser(language);
  const tree = parser.parse(code);
  const rootNode = tree.rootNode;

  const imports = plugin.extractImports(rootNode);
  const functions = plugin.extractFunctions(rootNode);
  const classes = plugin.extractClasses(rootNode);
  const rationales = plugin.extractRationales?.(rootNode) ?? [];

  return {
    filePath: path.relative(repoRoot, filePath),
    imports,
    functions,
    classes,
    rationales,
  };
}

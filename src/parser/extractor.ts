import * as fs from "node:fs";
import * as path from "node:path";
import type { FileParseResult } from "../graph/types.js";
import { getPluginForFile } from "./registry.js";
import { getParser } from "./tree-sitter.js";

// Re-export extraction functions from shared-extractors.
export {
  extractImports,
  extractRequires,
  extractFunctions,
  extractClasses,
} from "./plugins/shared-extractors.js";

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
  if (!tree) {
    throw new Error(`Tree-sitter failed to parse ${filePath}.`);
  }

  try {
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
  } finally {
    tree.delete();
  }
}

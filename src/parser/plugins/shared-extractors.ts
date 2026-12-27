import type Parser from "tree-sitter";
import type { ExtractedImport, Rationale } from "../../graph/types.js";

/**
 * Extract ES import specifiers with confidence tagging.
 *
 * - Static `import ... from '...'` → extracted
 * - Re-exports `export ... from '...'` → extracted
 * - Dynamic `import('./x')` with string literal → extracted
 * - Dynamic `import(\`./${x}\`)` with template string → ambiguous
 *
 * Shared across TS/JS since tree-sitter uses the same node types.
 */
export function extractImports(rootNode: Parser.SyntaxNode): ExtractedImport[] {
  const results: ExtractedImport[] = [];

  const importNodes = rootNode.descendantsOfType("import_statement");
  for (const node of importNodes) {
    const source = node.childForFieldName("source");
    if (source) {
      results.push({
        spec: source.text.slice(1, -1),
        confidence: "extracted",
        line: node.startPosition.row + 1,
      });
    }
  }

  // Re-exports: export { x } from './bar'
  const exportNodes = rootNode.descendantsOfType("export_statement");
  for (const node of exportNodes) {
    const source = node.childForFieldName("source");
    if (source) {
      results.push({
        spec: source.text.slice(1, -1),
        confidence: "extracted",
        line: node.startPosition.row + 1,
      });
    }
  }

  // Dynamic imports: import('./x') or import(`./${x}`)
  const calls = rootNode.descendantsOfType("call_expression");
  for (const node of calls) {
    const fn = node.childForFieldName("function");
    if (fn?.type !== "import") continue;
    const args = node.childForFieldName("arguments");
    const firstArg = args?.namedChildren?.[0];
    if (!firstArg) continue;
    const line = node.startPosition.row + 1;
    if (firstArg.type === "string") {
      results.push({
        spec: firstArg.text.slice(1, -1),
        confidence: "extracted",
        line,
      });
    } else if (firstArg.type === "template_string") {
      // Best-effort: keep prefix before first substitution as spec hint,
      // but mark ambiguous so the resolver/builder treats it as unknown.
      const raw = firstArg.text.slice(1, -1);
      const prefix = raw.split("${")[0] ?? "";
      results.push({
        spec: prefix,
        confidence: "ambiguous",
        line,
      });
    }
  }

  return results;
}

/**
 * Extract CommonJS require() calls with confidence tagging.
 */
export function extractRequires(
  rootNode: Parser.SyntaxNode,
): ExtractedImport[] {
  const results: ExtractedImport[] = [];
  const calls = rootNode.descendantsOfType("call_expression");

  for (const node of calls) {
    const fn = node.childForFieldName("function");
    if (fn?.type !== "identifier" || fn?.text !== "require") continue;
    const args = node.childForFieldName("arguments");
    const firstArg = args?.namedChildren?.[0];
    if (!firstArg) continue;
    const line = node.startPosition.row + 1;
    if (firstArg.type === "string") {
      results.push({
        spec: firstArg.text.slice(1, -1),
        confidence: "extracted",
        line,
      });
    } else if (firstArg.type === "template_string") {
      const raw = firstArg.text.slice(1, -1);
      const prefix = raw.split("${")[0] ?? "";
      results.push({
        spec: prefix,
        confidence: "ambiguous",
        line,
      });
    }
  }

  return results;
}

/**
 * Extract function declarations and arrow functions assigned to const/let/var.
 */
export function extractFunctions(
  rootNode: Parser.SyntaxNode,
): Array<{ name: string; line: number; endLine: number }> {
  const results: Array<{ name: string; line: number; endLine: number }> = [];

  // Named function declarations (including those wrapped in export_statement)
  for (const node of rootNode.descendantsOfType("function_declaration")) {
    const name = node.childForFieldName("name");
    if (name) {
      results.push({
        name: name.text,
        line: node.startPosition.row + 1,
        endLine: node.endPosition.row + 1,
      });
    }
  }

  // Arrow functions assigned to const/let/var
  for (const node of rootNode.descendantsOfType("lexical_declaration")) {
    for (const child of node.namedChildren) {
      if (child.type === "variable_declarator") {
        const value = child.childForFieldName("value");
        if (value?.type === "arrow_function") {
          const name = child.childForFieldName("name");
          if (name) {
            results.push({
              name: name.text,
              line: node.startPosition.row + 1,
              endLine: node.endPosition.row + 1,
            });
          }
        }
      }
    }
  }

  return results;
}

/**
 * Extract class declarations from AST.
 */
export function extractClasses(
  rootNode: Parser.SyntaxNode,
): Array<{ name: string; line: number; endLine: number }> {
  return rootNode.descendantsOfType("class_declaration").map((node) => {
    const name = node.childForFieldName("name");
    return {
      name: name?.text ?? "<anonymous>",
      line: node.startPosition.row + 1,
      endLine: node.endPosition.row + 1,
    };
  });
}

const MAX_RATIONALE_CHARS = 500;

/**
 * Extract rationale comments (JSDoc, // WHY:, // NOTE:, // TODO:) and
 * best-effort-attach them to the next sibling declaration.
 *
 * Known limitations: decorators between comment and declaration break
 * attachment; TSX JSX comments {\/* *\/} live in a different node kind
 * and are skipped; overload signatures may split a JSDoc across multiple
 * targets (first one wins).
 */
export function extractRationales(rootNode: Parser.SyntaxNode): Rationale[] {
  const results: Rationale[] = [];
  const comments = rootNode.descendantsOfType("comment");

  for (const node of comments) {
    const raw = node.text;
    const kind = classifyComment(raw);
    if (!kind) continue;

    const text = cleanCommentText(raw).slice(0, MAX_RATIONALE_CHARS);
    if (!text) continue;

    const line = node.startPosition.row + 1;
    const targetSymbol = findTargetSymbol(node);

    let finalKind = kind;
    if (!targetSymbol && kind === "jsdoc" && node.startPosition.row < 10) {
      finalKind = "file";
    }

    results.push({
      kind: finalKind,
      text,
      line,
      ...(targetSymbol ? { targetSymbol } : {}),
    });
  }

  return results;
}

function classifyComment(raw: string): Rationale["kind"] | null {
  if (raw.startsWith("/**")) return "jsdoc";
  if (/^\/\/\s*WHY\s*:/i.test(raw)) return "why";
  if (/^\/\/\s*NOTE\s*:/i.test(raw)) return "note";
  if (/^\/\/\s*TODO\s*:/i.test(raw)) return "todo";
  return null;
}

function cleanCommentText(raw: string): string {
  if (raw.startsWith("/**")) {
    return raw
      .replace(/^\/\*\*/, "")
      .replace(/\*\/$/, "")
      .split("\n")
      .map((line) => line.replace(/^\s*\*\s?/, "").trim())
      .filter((line) => line.length > 0)
      .join(" ")
      .trim();
  }
  return raw.replace(/^\/\/\s*/, "").trim();
}

function findTargetSymbol(commentNode: Parser.SyntaxNode): string | undefined {
  let sibling: Parser.SyntaxNode | null = commentNode.nextNamedSibling;
  while (sibling) {
    const name = declarationName(sibling);
    if (name) return name;
    if (sibling.type === "comment") {
      sibling = sibling.nextNamedSibling;
      continue;
    }
    break;
  }
  return undefined;
}

function declarationName(node: Parser.SyntaxNode): string | undefined {
  if (node.type === "export_statement") {
    const declaration = node.namedChildren.find(
      (c) => c.type !== "comment" && c.type !== "export",
    );
    if (declaration) return declarationName(declaration);
    return undefined;
  }
  if (
    node.type === "function_declaration" ||
    node.type === "class_declaration"
  ) {
    return node.childForFieldName("name")?.text;
  }
  if (node.type === "method_definition") {
    return node.childForFieldName("name")?.text;
  }
  if (
    node.type === "lexical_declaration" ||
    node.type === "variable_declaration"
  ) {
    for (const child of node.namedChildren) {
      if (child.type === "variable_declarator") {
        const name = child.childForFieldName("name");
        if (name) return name.text;
      }
    }
  }
  return undefined;
}

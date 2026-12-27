import { describe, it, expect } from "vitest";
import { parseFile } from "../../src/parser/tree-sitter.js";
import { extractRationales } from "../../src/parser/plugins/shared-extractors.js";

describe("extractRationales", () => {
  it("extracts JSDoc above a function and attaches targetSymbol", () => {
    const code = `
/**
 * Computes the reverse adjacency list.
 */
function buildReverseAdjacency() {}
`;
    const tree = parseFile(code, "typescript");
    const rationales = extractRationales(tree.rootNode);
    expect(rationales).toHaveLength(1);
    expect(rationales[0].kind).toBe("jsdoc");
    expect(rationales[0].targetSymbol).toBe("buildReverseAdjacency");
    expect(rationales[0].text).toContain("reverse adjacency");
  });

  it("extracts // WHY: comment above a class", () => {
    const code = `
// WHY: caches parser instances to avoid setLanguage overhead
class ParserCache {}
`;
    const tree = parseFile(code, "typescript");
    const rationales = extractRationales(tree.rootNode);
    expect(rationales).toHaveLength(1);
    expect(rationales[0].kind).toBe("why");
    expect(rationales[0].targetSymbol).toBe("ParserCache");
    expect(rationales[0].text).toContain("caches parser instances");
  });

  it("extracts // NOTE: and // TODO: with proper kinds", () => {
    const code = `
// NOTE: this runs after initial parse
function a() {}

// TODO: handle overload signatures
function b() {}
`;
    const tree = parseFile(code, "typescript");
    const rationales = extractRationales(tree.rootNode);
    expect(rationales).toHaveLength(2);
    expect(rationales.find((r) => r.targetSymbol === "a")?.kind).toBe("note");
    expect(rationales.find((r) => r.targetSymbol === "b")?.kind).toBe("todo");
  });

  it("classifies top-of-file JSDoc without declaration as file-level", () => {
    const code = `/**
 * Parser utilities.
 */
const x = 1;
`;
    const tree = parseFile(code, "typescript");
    const rationales = extractRationales(tree.rootNode);
    expect(rationales).toHaveLength(1);
    expect(rationales[0].kind).toBe("jsdoc");
    expect(rationales[0].targetSymbol).toBe("x");
  });

  it("attaches JSDoc to exported function", () => {
    const code = `
/**
 * Exported helper.
 */
export function helper() {}
`;
    const tree = parseFile(code, "typescript");
    const rationales = extractRationales(tree.rootNode);
    expect(rationales).toHaveLength(1);
    expect(rationales[0].targetSymbol).toBe("helper");
  });

  it("attaches JSDoc to arrow function assigned to const", () => {
    const code = `
/**
 * Arrow helper.
 */
const arrow = () => 42;
`;
    const tree = parseFile(code, "typescript");
    const rationales = extractRationales(tree.rootNode);
    expect(rationales).toHaveLength(1);
    expect(rationales[0].targetSymbol).toBe("arrow");
  });

  it("returns empty array for code without rationale comments", () => {
    const code = `
function plain() { return 1; }
// just a regular comment
const x = 2;
`;
    const tree = parseFile(code, "typescript");
    const rationales = extractRationales(tree.rootNode);
    expect(rationales).toHaveLength(0);
  });

  it("ignores unrecognized comment prefixes", () => {
    const code = `
// FIXME: not a tracked kind
function a() {}
`;
    const tree = parseFile(code, "typescript");
    const rationales = extractRationales(tree.rootNode);
    expect(rationales).toHaveLength(0);
  });

  it("strips JSDoc markers and collapses multiline text", () => {
    const code = `
/**
 * First line.
 * Second line.
 */
function multi() {}
`;
    const tree = parseFile(code, "typescript");
    const rationales = extractRationales(tree.rootNode);
    expect(rationales[0].text).toBe("First line. Second line.");
  });

  it("truncates very long rationales at 500 chars", () => {
    const long = "x".repeat(800);
    const code = `// WHY: ${long}\nfunction big() {}`;
    const tree = parseFile(code, "typescript");
    const rationales = extractRationales(tree.rootNode);
    expect(rationales[0].text.length).toBeLessThanOrEqual(500);
  });

  it("works for JavaScript files", () => {
    const code = `
/**
 * JS function.
 */
function jsFunc() {}
`;
    const tree = parseFile(code, "javascript");
    const rationales = extractRationales(tree.rootNode);
    expect(rationales).toHaveLength(1);
    expect(rationales[0].targetSymbol).toBe("jsFunc");
  });
});

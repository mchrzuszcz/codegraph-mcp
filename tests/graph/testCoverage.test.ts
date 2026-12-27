import { describe, it, expect } from "vitest";
import * as path from "node:path";
import { computeTestCoverage } from "../../src/graph/testCoverage.js";
import type { Graph, GraphNode } from "../../src/graph/types.js";

const FIXTURE_ROOT = path.resolve(__dirname, "../fixtures/sample-project");

function fileNode(id: string): GraphNode {
  return {
    id,
    name: path.basename(id),
    path: id,
    type: "file",
    functions: [],
    classes: [],
  };
}

function externalNode(id: string): GraphNode {
  return {
    id,
    name: id,
    path: id,
    type: "external",
    functions: [],
    classes: [],
  };
}

describe("computeTestCoverage", () => {
  it("detects mirror directory pattern (src/foo.ts -> tests/foo.test.ts)", () => {
    const graph: Graph = {
      nodes: [fileNode("src/utils.ts"), fileNode("tests/utils.test.ts")],
      edges: [],
    };
    computeTestCoverage(graph, FIXTURE_ROOT);
    const utils = graph.nodes.find((n) => n.id === "src/utils.ts")!;
    expect(utils.hasTests).toBe(true);
    expect(utils.testFiles).toContain("tests/utils.test.ts");
  });

  it("detects sibling pattern (src/foo.ts -> src/foo.test.ts)", () => {
    const graph: Graph = {
      nodes: [fileNode("src/inline.ts"), fileNode("src/inline.test.ts")],
      edges: [],
    };
    computeTestCoverage(graph, FIXTURE_ROOT);
    const inline = graph.nodes.find((n) => n.id === "src/inline.ts")!;
    expect(inline.hasTests).toBe(true);
    expect(inline.testFiles).toContain("src/inline.test.ts");
  });

  it("detects __tests__ folder pattern", () => {
    const graph: Graph = {
      nodes: [fileNode("src/foo.ts"), fileNode("src/__tests__/foo.test.ts")],
      edges: [],
    };
    computeTestCoverage(graph, FIXTURE_ROOT);
    const foo = graph.nodes.find((n) => n.id === "src/foo.ts")!;
    expect(foo.hasTests).toBe(true);
  });

  it("detects spec variant (bar.spec.ts)", () => {
    const graph: Graph = {
      nodes: [fileNode("src/bar.ts"), fileNode("tests/bar.spec.ts")],
      edges: [],
    };
    computeTestCoverage(graph, FIXTURE_ROOT);
    const bar = graph.nodes.find((n) => n.id === "src/bar.ts")!;
    expect(bar.hasTests).toBe(true);
  });

  it("flags orphan files as hasTests=false", () => {
    const graph: Graph = {
      nodes: [fileNode("src/orphan.ts")],
      edges: [],
    };
    computeTestCoverage(graph, FIXTURE_ROOT);
    const orphan = graph.nodes[0];
    expect(orphan.hasTests).toBe(false);
    expect(orphan.testFiles).toBeUndefined();
  });

  it("treats test files themselves as tested", () => {
    const graph: Graph = {
      nodes: [fileNode("tests/foo.test.ts")],
      edges: [],
    };
    computeTestCoverage(graph, FIXTURE_ROOT);
    const test = graph.nodes[0];
    expect(test.hasTests).toBe(true);
    expect(test.testFiles).toEqual(["tests/foo.test.ts"]);
  });

  it("skips external nodes entirely", () => {
    const graph: Graph = {
      nodes: [externalNode("lodash")],
      edges: [],
    };
    computeTestCoverage(graph, FIXTURE_ROOT);
    const lodash = graph.nodes[0];
    expect(lodash.hasTests).toBeUndefined();
  });

  it("detects mirror with nested path (src/a/b.ts -> tests/a/b.test.ts)", () => {
    const graph: Graph = {
      nodes: [
        fileNode("src/graph/builder.ts"),
        fileNode("tests/graph/builder.test.ts"),
      ],
      edges: [],
    };
    computeTestCoverage(graph, FIXTURE_ROOT);
    const builder = graph.nodes.find((n) => n.id === "src/graph/builder.ts")!;
    expect(builder.hasTests).toBe(true);
    expect(builder.testFiles).toContain("tests/graph/builder.test.ts");
  });

  it("falls back to disk when test file exists but is not in graph", () => {
    // Real fixture file tests/graph/builder.test.ts lives in gitGraph repo —
    // but we use FIXTURE_ROOT which doesn't have it. Use the real repo root.
    const realRoot = path.resolve(__dirname, "../..");
    const graph: Graph = {
      nodes: [fileNode("src/graph/builder.ts")],
      edges: [],
    };
    computeTestCoverage(graph, realRoot);
    const builder = graph.nodes[0];
    expect(builder.hasTests).toBe(true);
  });
});

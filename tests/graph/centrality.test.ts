import { describe, it, expect } from "vitest";
import { computeCentrality } from "../../src/graph/centrality.js";
import type { Graph, GraphNode, GraphEdge } from "../../src/graph/types.js";

function fileNode(id: string): GraphNode {
  return {
    id,
    name: id,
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

function edge(source: string, target: string): GraphEdge {
  return { source, target, type: "import" };
}

describe("computeCentrality", () => {
  it("computes fanIn and fanOut for a star topology", () => {
    const nodes = ["a.ts", "b.ts", "c.ts", "d.ts", "hub.ts"].map(fileNode);
    const edges = [
      edge("a.ts", "hub.ts"),
      edge("b.ts", "hub.ts"),
      edge("c.ts", "hub.ts"),
      edge("d.ts", "hub.ts"),
    ];
    const graph: Graph = { nodes, edges };
    computeCentrality(graph);

    const hub = graph.nodes.find((n) => n.id === "hub.ts")!;
    expect(hub.fanIn).toBe(4);
    expect(hub.fanOut).toBe(0);

    const a = graph.nodes.find((n) => n.id === "a.ts")!;
    expect(a.fanIn).toBe(0);
    expect(a.fanOut).toBe(1);
  });

  it("computes fanOut for a chain", () => {
    const graph: Graph = {
      nodes: ["a.ts", "b.ts", "c.ts"].map(fileNode),
      edges: [edge("a.ts", "b.ts"), edge("b.ts", "c.ts")],
    };
    computeCentrality(graph);

    const a = graph.nodes.find((n) => n.id === "a.ts")!;
    const b = graph.nodes.find((n) => n.id === "b.ts")!;
    const c = graph.nodes.find((n) => n.id === "c.ts")!;
    expect(a.fanOut).toBe(1);
    expect(a.fanIn).toBe(0);
    expect(b.fanOut).toBe(1);
    expect(b.fanIn).toBe(1);
    expect(c.fanOut).toBe(0);
    expect(c.fanIn).toBe(1);
  });

  it("skips external nodes", () => {
    const graph: Graph = {
      nodes: [fileNode("app.ts"), externalNode("lodash")],
      edges: [edge("app.ts", "lodash")],
    };
    computeCentrality(graph);

    const app = graph.nodes.find((n) => n.id === "app.ts")!;
    const lodash = graph.nodes.find((n) => n.id === "lodash")!;
    expect(app.fanIn).toBe(0);
    expect(app.fanOut).toBe(1);
    expect(lodash.fanIn).toBeUndefined();
    expect(lodash.fanOut).toBeUndefined();
  });

  it("does not set isHub or hubScore (explicit non-goal)", () => {
    const graph: Graph = {
      nodes: [fileNode("a.ts")],
      edges: [],
    };
    computeCentrality(graph);
    const a = graph.nodes[0] as GraphNode & {
      isHub?: boolean;
      hubScore?: number;
    };
    expect(a.isHub).toBeUndefined();
    expect(a.hubScore).toBeUndefined();
  });
});

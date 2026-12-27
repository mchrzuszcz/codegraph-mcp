import { describe, it, expect } from "vitest";
import { computeCoChange } from "../../src/graph/coChange.js";
import type { Graph, GraphNode } from "../../src/graph/types.js";
import type { CommitRecord } from "../../src/git/history.js";

function file(id: string): GraphNode {
  return {
    id,
    name: id,
    path: id,
    type: "file",
    functions: [],
    classes: [],
  };
}

function commit(files: string[], i = 0): CommitRecord {
  return {
    sha: `sha${i}`,
    timestamp: 1700000000 + i,
    author: "tester",
    subject: `commit ${i}`,
    files,
  };
}

describe("computeCoChange", () => {
  it("detects star topology coupling (A repeatedly co-committed with B,C,D)", () => {
    const graph: Graph = {
      nodes: ["a.ts", "b.ts", "c.ts", "d.ts"].map(file),
      edges: [],
    };
    const commits: CommitRecord[] = [];
    for (let i = 0; i < 10; i++) {
      commits.push(commit(["a.ts", "b.ts", "c.ts", "d.ts"], i));
    }
    computeCoChange(graph, commits, { minRevisions: 5, minCoCommits: 3 });

    const a = graph.nodes.find((n) => n.id === "a.ts")!;
    expect(a.coChangeLinks).toBeDefined();
    expect(a.coChangeLinks!.map((l) => l.target).sort()).toEqual([
      "b.ts",
      "c.ts",
      "d.ts",
    ]);
    for (const link of a.coChangeLinks!) {
      expect(link.confidence).toBe(1.0);
    }
  });

  it("skips megacommits exceeding maxCommitSize", () => {
    const graph: Graph = {
      nodes: ["a.ts", "b.ts"].map(file),
      edges: [],
    };
    const bigFiles = Array.from({ length: 50 }, (_, i) => `f${i}.ts`);
    bigFiles.push("a.ts", "b.ts");
    const commits = [
      commit(bigFiles, 0),
      commit(bigFiles, 1),
      commit(bigFiles, 2),
      commit(bigFiles, 3),
      commit(bigFiles, 4),
    ];
    computeCoChange(graph, commits, { maxCommitSize: 30 });

    const a = graph.nodes.find((n) => n.id === "a.ts")!;
    expect(a.coChangeLinks).toBeUndefined();
    expect(graph.coChangeEdges ?? []).toEqual([]);
  });

  it("drops files below minRevisions", () => {
    const graph: Graph = {
      nodes: ["a.ts", "b.ts"].map(file),
      edges: [],
    };
    const commits = [commit(["a.ts", "b.ts"], 0), commit(["a.ts", "b.ts"], 1)];
    computeCoChange(graph, commits, { minRevisions: 5 });

    const a = graph.nodes.find((n) => n.id === "a.ts")!;
    expect(a.coChangeLinks).toBeUndefined();
  });

  it("respects minConfidence threshold", () => {
    // a is committed 10 times total, b only appears once with a → confidence = 0.1
    const graph: Graph = {
      nodes: ["a.ts", "b.ts"].map(file),
      edges: [],
    };
    const commits: CommitRecord[] = [];
    commits.push(commit(["a.ts", "b.ts"], 0));
    for (let i = 1; i < 10; i++) commits.push(commit(["a.ts", "x.ts"], i));
    // Add x as a known file too so a has 10 revisions
    graph.nodes.push(file("x.ts"));

    computeCoChange(graph, commits, {
      minRevisions: 5,
      minCoCommits: 1,
      minSupport: 0,
      minConfidence: 0.3,
    });

    const a = graph.nodes.find((n) => n.id === "a.ts")!;
    // a→b confidence = 1/10 = 0.1, below 0.3, should be dropped
    const linksToB = a.coChangeLinks?.filter((l) => l.target === "b.ts") ?? [];
    expect(linksToB).toEqual([]);
  });

  it("keeps top-N strongest links per node", () => {
    const graph: Graph = {
      nodes: ["a.ts", "b.ts", "c.ts", "d.ts", "e.ts", "f.ts", "g.ts"].map(file),
      edges: [],
    };
    // a co-occurs with each other file 5 times (perfect 1.0 confidence)
    const commits: CommitRecord[] = [];
    for (const partner of ["b.ts", "c.ts", "d.ts", "e.ts", "f.ts", "g.ts"]) {
      for (let i = 0; i < 5; i++) {
        commits.push(commit(["a.ts", partner], commits.length));
      }
    }
    computeCoChange(graph, commits, {
      minRevisions: 5,
      minCoCommits: 3,
      minSupport: 0,
      minConfidence: 0.1,
      maxLinksPerNode: 5,
    });

    const a = graph.nodes.find((n) => n.id === "a.ts")!;
    expect(a.coChangeLinks).toBeDefined();
    expect(a.coChangeLinks!.length).toBeLessThanOrEqual(5);
  });

  it("produces graph.coChangeEdges as undirected pairs", () => {
    const graph: Graph = {
      nodes: ["a.ts", "b.ts"].map(file),
      edges: [],
    };
    const commits: CommitRecord[] = [];
    for (let i = 0; i < 10; i++) commits.push(commit(["a.ts", "b.ts"], i));
    computeCoChange(graph, commits, { minRevisions: 5, minCoCommits: 3 });

    expect(graph.coChangeEdges).toBeDefined();
    expect(graph.coChangeEdges!.length).toBe(1);
    expect(graph.coChangeEdges![0].source).toBe("a.ts");
    expect(graph.coChangeEdges![0].target).toBe("b.ts");
    expect(graph.coChangeEdges![0].coCommits).toBe(10);
  });

  it("ignores files not in graph", () => {
    const graph: Graph = {
      nodes: [file("a.ts")],
      edges: [],
    };
    const commits: CommitRecord[] = [];
    for (let i = 0; i < 10; i++) {
      commits.push(commit(["a.ts", "unknown.ts"], i));
    }
    computeCoChange(graph, commits, { minRevisions: 5 });

    const a = graph.nodes[0];
    expect(a.coChangeLinks).toBeUndefined();
  });

  it("returns empty when no commits provided", () => {
    const graph: Graph = {
      nodes: [file("a.ts"), file("b.ts")],
      edges: [],
    };
    computeCoChange(graph, []);
    expect(graph.coChangeEdges).toBeUndefined();
  });
});

import { describe, it, expect } from "vitest";
import {
  buildReverseAdjacency,
  computeBlastRadius,
  detectCycles,
} from "../../src/diff/analyzer.js";
import { buildForwardAdjacency } from "../../src/graph/builder.js";
import type { GraphEdge } from "../../src/graph/types.js";

describe("buildReverseAdjacency", () => {
  it("maps target to its importers (source imports target)", () => {
    const edges: GraphEdge[] = [
      { source: "a.ts", target: "b.ts", type: "import" },
    ];

    const reverse = buildReverseAdjacency(edges);

    expect(reverse.get("b.ts")).toEqual(["a.ts"]);
  });

  it("accumulates multiple importers for same target", () => {
    const edges: GraphEdge[] = [
      { source: "a.ts", target: "utils.ts", type: "import" },
      { source: "b.ts", target: "utils.ts", type: "import" },
    ];

    const reverse = buildReverseAdjacency(edges);

    expect(reverse.get("utils.ts")).toEqual(["a.ts", "b.ts"]);
  });

  it("includes all edges by default (confidenceFilter=all)", () => {
    const edges: GraphEdge[] = [
      {
        source: "a.ts",
        target: "u.ts",
        type: "import",
        confidence: "extracted",
      },
      {
        source: "b.ts",
        target: "u.ts",
        type: "import",
        confidence: "inferred",
      },
      {
        source: "c.ts",
        target: "u.ts",
        type: "import",
        confidence: "ambiguous",
      },
    ];
    const reverse = buildReverseAdjacency(edges);
    expect(reverse.get("u.ts")).toEqual(["a.ts", "b.ts", "c.ts"]);
  });

  it("excludes non-extracted edges when confidenceFilter=extracted", () => {
    const edges: GraphEdge[] = [
      {
        source: "a.ts",
        target: "u.ts",
        type: "import",
        confidence: "extracted",
      },
      {
        source: "b.ts",
        target: "u.ts",
        type: "import",
        confidence: "inferred",
      },
      {
        source: "c.ts",
        target: "u.ts",
        type: "import",
        confidence: "ambiguous",
      },
    ];
    const reverse = buildReverseAdjacency(edges, "extracted");
    expect(reverse.get("u.ts")).toEqual(["a.ts"]);
  });

  it("treats undefined confidence as extracted (back-compat)", () => {
    const edges: GraphEdge[] = [
      { source: "a.ts", target: "u.ts", type: "import" },
    ];
    const reverse = buildReverseAdjacency(edges, "extracted");
    expect(reverse.get("u.ts")).toEqual(["a.ts"]);
  });
});

describe("computeBlastRadius", () => {
  it("computes correct distances for chain: utils -> app -> main", () => {
    const changed = new Set(["utils.ts"]);
    const reverseAdj = new Map<string, string[]>([
      ["utils.ts", ["app.ts", "lib.ts"]],
      ["app.ts", ["main.ts"]],
    ]);
    const externalIds = new Set<string>();

    const distances = computeBlastRadius(changed, reverseAdj, externalIds);

    expect(distances.get("utils.ts")).toBe(0);
    expect(distances.get("app.ts")).toBe(1);
    expect(distances.get("lib.ts")).toBe(1);
    expect(distances.get("main.ts")).toBe(2);
  });

  it("skips external nodes", () => {
    const changed = new Set(["utils.ts"]);
    const reverseAdj = new Map<string, string[]>([
      ["utils.ts", ["app.ts", "ext:lodash"]],
    ]);
    const externalIds = new Set(["ext:lodash"]);

    const distances = computeBlastRadius(changed, reverseAdj, externalIds);

    expect(distances.has("ext:lodash")).toBe(false);
    expect(distances.get("app.ts")).toBe(1);
  });

  it("handles multiple changed nodes (multi-source BFS)", () => {
    const changed = new Set(["a.ts", "b.ts"]);
    const reverseAdj = new Map<string, string[]>([
      ["a.ts", ["c.ts"]],
      ["b.ts", ["c.ts", "d.ts"]],
    ]);
    const externalIds = new Set<string>();

    const distances = computeBlastRadius(changed, reverseAdj, externalIds);

    expect(distances.get("a.ts")).toBe(0);
    expect(distances.get("b.ts")).toBe(0);
    expect(distances.get("c.ts")).toBe(1);
    expect(distances.get("d.ts")).toBe(1);
  });

  it("returns empty distances when no changed nodes", () => {
    const changed = new Set<string>();
    const reverseAdj = new Map<string, string[]>([["a.ts", ["b.ts"]]]);
    const externalIds = new Set<string>();

    const distances = computeBlastRadius(changed, reverseAdj, externalIds);

    expect(distances.size).toBe(0);
  });
});

describe("detectCycles", () => {
  it("finds back edge in A->B->C->A cycle", () => {
    const nodeIds = ["A", "B", "C"];
    const forwardAdj = new Map<string, string[]>([
      ["A", ["B"]],
      ["B", ["C"]],
      ["C", ["A"]],
    ]);

    const cycles = detectCycles(nodeIds, forwardAdj);

    expect(cycles).toHaveLength(1);
    expect(cycles[0]).toEqual({ source: "C", target: "A" });
  });

  it("returns empty array for acyclic graph (DAG convergence is not a cycle)", () => {
    const nodeIds = ["A", "B", "C", "D"];
    const forwardAdj = new Map<string, string[]>([
      ["A", ["C"]],
      ["B", ["C"]],
      ["C", ["D"]],
    ]);

    const cycles = detectCycles(nodeIds, forwardAdj);

    expect(cycles).toHaveLength(0);
  });

  it("handles disconnected components", () => {
    const nodeIds = ["A", "B", "C", "D"];
    const forwardAdj = new Map<string, string[]>([
      ["A", ["B"]],
      ["C", ["D"]],
      ["D", ["C"]], // cycle in second component
    ]);

    const cycles = detectCycles(nodeIds, forwardAdj);

    expect(cycles).toHaveLength(1);
    expect(cycles[0]).toEqual({ source: "D", target: "C" });
  });
});

describe("buildForwardAdjacency", () => {
  it("maps source to its targets", () => {
    const edges: GraphEdge[] = [
      { source: "a.ts", target: "b.ts", type: "import" },
      { source: "a.ts", target: "c.ts", type: "import" },
    ];

    const forward = buildForwardAdjacency(edges);

    expect(forward.get("a.ts")).toEqual(["b.ts", "c.ts"]);
  });
});

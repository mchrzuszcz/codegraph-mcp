import { describe, it, expect } from "vitest";
import { buildGraph } from "../../src/graph/builder.js";
import type { FileParseResult } from "../../src/graph/types.js";
import * as path from "node:path";

const FIXTURE_ROOT = path.resolve(__dirname, "../fixtures/sample-project");

describe("buildGraph", () => {
  const emptyMap = new Map<string, string>();

  it("builds graph with file nodes and import edge for two related files", () => {
    const parseResults: FileParseResult[] = [
      {
        filePath: "src/index.ts",
        imports: [{ spec: "./utils", confidence: "extracted", line: 1 }],
        functions: [{ name: "main", line: 5, endLine: 8 }],
        classes: [],
      },
      {
        filePath: "src/utils.ts",
        imports: [],
        functions: [{ name: "formatName", line: 1, endLine: 3 }],
        classes: [],
      },
    ];

    const graph = buildGraph(parseResults, FIXTURE_ROOT, emptyMap);

    expect(graph.nodes).toHaveLength(2);
    expect(graph.nodes.every((n) => n.type === "file")).toBe(true);
    expect(graph.edges).toHaveLength(1);
    expect(graph.edges[0].source).toBe("src/index.ts");
    expect(graph.edges[0].target).toBe("src/utils.ts");
    expect(graph.edges[0].type).toBe("import");
  });

  it("creates external nodes for node_modules imports", () => {
    const parseResults: FileParseResult[] = [
      {
        filePath: "src/index.ts",
        imports: [{ spec: "lodash", confidence: "extracted", line: 1 }],
        functions: [],
        classes: [],
      },
    ];

    const graph = buildGraph(parseResults, FIXTURE_ROOT, emptyMap);

    expect(graph.nodes).toHaveLength(2); // file + external
    const externalNode = graph.nodes.find((n) => n.type === "external");
    expect(externalNode).toBeDefined();
    expect(externalNode!.id).toBe("lodash");
    expect(externalNode!.functions).toEqual([]);
    expect(externalNode!.classes).toEqual([]);
    expect(graph.edges).toHaveLength(1);
  });

  it("deduplicates external nodes when multiple files import same package", () => {
    const parseResults: FileParseResult[] = [
      {
        filePath: "src/a.ts",
        imports: [{ spec: "lodash", confidence: "extracted", line: 1 }],
        functions: [],
        classes: [],
      },
      {
        filePath: "src/b.ts",
        imports: [{ spec: "lodash", confidence: "extracted", line: 1 }],
        functions: [],
        classes: [],
      },
    ];

    const graph = buildGraph(parseResults, FIXTURE_ROOT, emptyMap);

    const externalNodes = graph.nodes.filter((n) => n.type === "external");
    expect(externalNodes).toHaveLength(1);
    expect(externalNodes[0].id).toBe("lodash");
    expect(graph.edges).toHaveLength(2); // both files import lodash
  });

  it("preserves functions and classes on file nodes", () => {
    const parseResults: FileParseResult[] = [
      {
        filePath: "src/app.ts",
        imports: [],
        functions: [
          { name: "init", line: 1, endLine: 5 },
          { name: "cleanup", line: 7, endLine: 10 },
        ],
        classes: [{ name: "App", line: 12, endLine: 20 }],
      },
    ];

    const graph = buildGraph(parseResults, FIXTURE_ROOT, emptyMap);

    expect(graph.nodes).toHaveLength(1);
    const node = graph.nodes[0];
    expect(node.functions).toHaveLength(2);
    expect(node.classes).toHaveLength(1);
    expect(node.name).toBe("app.ts");
  });

  it("tags extracted direct edges with confidence=extracted", () => {
    const parseResults: FileParseResult[] = [
      {
        filePath: "src/index.ts",
        imports: [{ spec: "./utils", confidence: "extracted", line: 1 }],
        functions: [],
        classes: [],
      },
      {
        filePath: "src/utils.ts",
        imports: [],
        functions: [],
        classes: [],
      },
    ];
    const graph = buildGraph(parseResults, FIXTURE_ROOT, emptyMap);
    expect(graph.edges[0].confidence).toBe("extracted");
  });

  it("tags barrel-resolved edges as inferred", () => {
    const parseResults: FileParseResult[] = [
      {
        filePath: "src/app.ts",
        imports: [{ spec: "./barrel", confidence: "extracted", line: 1 }],
        functions: [],
        classes: [],
      },
    ];
    const graph = buildGraph(parseResults, FIXTURE_ROOT, emptyMap);
    const barrelEdge = graph.edges.find(
      (e) => e.target === "src/barrel/index.ts",
    );
    expect(barrelEdge).toBeDefined();
    expect(barrelEdge!.confidence).toBe("inferred");
  });

  it("skips ambiguous imports from edge creation (template-string dynamic imports)", () => {
    const parseResults: FileParseResult[] = [
      {
        filePath: "src/app.ts",
        imports: [
          { spec: "./plugins/", confidence: "ambiguous", line: 1 },
          { spec: "./utils", confidence: "extracted", line: 2 },
        ],
        functions: [],
        classes: [],
      },
      {
        filePath: "src/utils.ts",
        imports: [],
        functions: [],
        classes: [],
      },
    ];
    const graph = buildGraph(parseResults, FIXTURE_ROOT, emptyMap);
    expect(graph.edges).toHaveLength(1);
    expect(graph.edges[0].target).toBe("src/utils.ts");
  });

  it("edge source and target match expected relative paths", () => {
    const parseResults: FileParseResult[] = [
      {
        filePath: "src/index.ts",
        imports: [
          { spec: "./utils", confidence: "extracted", line: 1 },
          { spec: "lodash", confidence: "extracted", line: 2 },
        ],
        functions: [],
        classes: [],
      },
      {
        filePath: "src/utils.ts",
        imports: [],
        functions: [],
        classes: [],
      },
    ];

    const graph = buildGraph(parseResults, FIXTURE_ROOT, emptyMap);

    const edges = graph.edges;
    expect(edges).toHaveLength(2);
    const utilsEdge = edges.find((e) => e.target === "src/utils.ts");
    expect(utilsEdge).toBeDefined();
    expect(utilsEdge!.source).toBe("src/index.ts");
    const lodashEdge = edges.find((e) => e.target === "lodash");
    expect(lodashEdge).toBeDefined();
    expect(lodashEdge!.source).toBe("src/index.ts");
  });
});

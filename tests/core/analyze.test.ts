import { describe, it, expect, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { analyzeRepository } from "../../src/core/analyze.js";

const SAMPLE_PROJECT = path.resolve(
  import.meta.dirname,
  "..",
  "fixtures",
  "sample-project",
);

const tempDirs: string[] = [];

function createTempRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "codegraph-mcp-analyze-"));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.mkdirSync(path.join(dir, "tests"), { recursive: true });

  execFileSync("git", ["init", "-b", "main"], { cwd: dir });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: dir });
  execFileSync("git", ["config", "user.name", "Test Author"], { cwd: dir });
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("analyzeRepository", () => {
  it("analyzes sample-project without requiring git history", async () => {
    const report = await analyzeRepository(SAMPLE_PROJECT, {
      includeDiff: false,
      includeCoChange: false,
    });

    expect(report.analyzedFiles).toBeGreaterThanOrEqual(4);
    expect(report.parseErrors).toEqual([]);
    expect(report.graph.nodes.some((n) => n.id === "src/index.ts")).toBe(true);
    expect(report.graph.edges.length).toBeGreaterThan(0);
    expect(report.diff).toBeUndefined();
  });

  it("detects cycles, coverage, co-change, and blast radius on a real git repo", async () => {
    const dir = createTempRepo();

    fs.writeFileSync(
      path.join(dir, "src", "core.ts"),
      [
        "// WHY: core helper kept intentionally small",
        "export function compute(x: number): number {",
        "  return x + 1;",
        "}",
        "",
      ].join("\n"),
    );
    fs.writeFileSync(
      path.join(dir, "src", "service.ts"),
      [
        "import { compute } from './core';",
        "import { helper } from './cycleA';",
        "export function runService(x: number): number {",
        "  return compute(x) + helper(x);",
        "}",
        "",
      ].join("\n"),
    );
    fs.writeFileSync(
      path.join(dir, "src", "cycleA.ts"),
      [
        "import { cycleB } from './cycleB';",
        "export function helper(x: number): number {",
        "  return x > 0 ? cycleB(x - 1) : 0;",
        "}",
        "",
      ].join("\n"),
    );
    fs.writeFileSync(
      path.join(dir, "src", "cycleB.ts"),
      [
        "import { helper } from './cycleA';",
        "export function cycleB(x: number): number {",
        "  return helper(x);",
        "}",
        "",
      ].join("\n"),
    );
    fs.writeFileSync(
      path.join(dir, "src", "companion.ts"),
      "export const VERSION = 1;\n",
    );
    fs.writeFileSync(
      path.join(dir, "tests", "core.test.ts"),
      "import { compute } from '../src/core';\nexport const check = compute(1);\n",
    );

    execFileSync("git", ["add", "."], { cwd: dir });
    execFileSync("git", ["commit", "-m", "feat: initial modules"], { cwd: dir });

    // Create 3 commits modifying core.ts and companion.ts together for co-change signal.
    for (let i = 1; i <= 3; i++) {
      fs.writeFileSync(
        path.join(dir, "src", "core.ts"),
        [
          "// WHY: core helper kept intentionally small",
          "export function compute(x: number): number {",
          `  return x + ${i};`,
          "}",
          "",
        ].join("\n"),
      );
      fs.writeFileSync(
        path.join(dir, "src", "companion.ts"),
        `export const VERSION = ${i + 1};\n`,
      );
      execFileSync("git", ["add", "src/core.ts", "src/companion.ts"], {
        cwd: dir,
      });
      execFileSync("git", ["commit", "-m", `chore: bump version ${i}`], {
        cwd: dir,
      });
    }

    // Add a change to core.ts only so companion.ts appears in forgottenCoChangeFiles.
    fs.writeFileSync(
      path.join(dir, "src", "core.ts"),
      [
        "// WHY: core helper kept intentionally small",
        "export function compute(x: number): number {",
        "  return x + 42;",
        "}",
        "",
      ].join("\n"),
    );
    execFileSync("git", ["add", "src/core.ts"], { cwd: dir });
    execFileSync("git", ["commit", "-m", "feat: update compute constant"], {
      cwd: dir,
    });

    const report = await analyzeRepository(dir, {
      diff: "HEAD~1..HEAD",
      coChangeOptions: {
        minRevisions: 2,
        minCoCommits: 2,
        minConfidence: 0.5,
      },
    });

    expect(report.parseErrors).toEqual([]);
    expect(report.cycleEdges.length).toBeGreaterThanOrEqual(1);
    expect(report.diff).toBeDefined();
    expect(report.diff?.changedCount).toBe(1);
    expect(report.diff?.distances["src/core.ts"]).toBe(0);
    expect(report.diff?.distances["src/service.ts"]).toBe(1);
    expect(report.diff?.files[0]?.changedSymbols).toContain("compute");
    expect(report.diff?.untestedInBlastCount).toBeGreaterThanOrEqual(1);
    expect(report.diff?.forgottenCoChangeFiles).toContain("src/companion.ts");
    expect(report.diff?.narrative?.commits.length).toBe(1);
    expect(report.diff?.narrative?.authors).toContain("Test Author");
  });
});

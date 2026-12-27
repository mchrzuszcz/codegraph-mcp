import { describe, it, expect, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createCodeGraphMcpServer } from "../../src/mcp/server.js";

const cleanups: Array<() => Promise<void>> = [];

function createFixtureRepo(): { allowedRoot: string; repoDir: string; outsideDir: string } {
  const allowedRoot = fs.mkdtempSync(path.join(os.tmpdir(), "codegraph-inmem-root-"));
  const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), "codegraph-inmem-out-"));
  const repoDir = path.join(allowedRoot, "repo");
  fs.mkdirSync(path.join(repoDir, "src"), { recursive: true });
  fs.mkdirSync(path.join(repoDir, "tests"), { recursive: true });

  execFileSync("git", ["init", "-b", "main"], { cwd: repoDir });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: repoDir });
  execFileSync("git", ["config", "user.name", "Test User"], { cwd: repoDir });

  fs.writeFileSync(
    path.join(repoDir, "src", "core.ts"),
    "// WHY: core helper\nexport function calc(x: number): number { return x + 1; }\n",
  );
  fs.writeFileSync(
    path.join(repoDir, "src", "companion.ts"),
    "export const REV = 1;\n",
  );
  fs.writeFileSync(
    path.join(repoDir, "src", "consumer.ts"),
    "import { calc } from './core';\nimport { a } from './cycA';\nexport const out = calc(1) + a();\n",
  );
  fs.writeFileSync(
    path.join(repoDir, "src", "cycA.ts"),
    "import { b } from './cycB';\nexport function a(): number { return b(); }\n",
  );
  fs.writeFileSync(
    path.join(repoDir, "src", "cycB.ts"),
    "import { a } from './cycA';\nexport function b(): number { return a(); }\n",
  );
  fs.writeFileSync(
    path.join(repoDir, "tests", "core.test.ts"),
    "import { calc } from '../src/core';\nexport const ok = calc(0);\n",
  );

  execFileSync("git", ["add", "."], { cwd: repoDir });
  execFileSync("git", ["commit", "-m", "feat: initial"], { cwd: repoDir });

  for (let i = 1; i <= 3; i++) {
    fs.writeFileSync(
      path.join(repoDir, "src", "core.ts"),
      `// WHY: core helper\nexport function calc(x: number): number { return x + ${i}; }\n`,
    );
    fs.writeFileSync(
      path.join(repoDir, "src", "companion.ts"),
      `export const REV = ${i + 1};\n`,
    );
    execFileSync("git", ["add", "src/core.ts", "src/companion.ts"], { cwd: repoDir });
    execFileSync("git", ["commit", "-m", `chore: rev ${i}`], { cwd: repoDir });
  }

  fs.writeFileSync(
    path.join(repoDir, "src", "core.ts"),
    "// WHY: core helper\nexport function calc(x: number): number { return x + 99; }\n",
  );
  execFileSync("git", ["add", "src/core.ts"], { cwd: repoDir });
  execFileSync("git", ["commit", "-m", "feat: update calc"], { cwd: repoDir });

  cleanups.push(async () => {
    fs.rmSync(allowedRoot, { recursive: true, force: true });
    fs.rmSync(outsideDir, { recursive: true, force: true });
  });

  return { allowedRoot, repoDir, outsideDir };
}

function parseJson(result: {
  isError?: boolean;
  content: Array<{ type: string; text?: string }>;
}): Record<string, unknown> {
  expect(result.isError).not.toBe(true);
  const text = result.content.find((c) => c.type === "text")?.text ?? "{}";
  return JSON.parse(text) as Record<string, unknown>;
}

afterEach(async () => {
  while (cleanups.length > 0) {
    const fn = cleanups.pop();
    if (fn) await fn();
  }
});

describe("codegraph-mcp in-memory MCP server", () => {
  it("covers all 6 tools including no-changes, filePath coupling, includeUnchanged, and errors", async () => {
    const { allowedRoot, repoDir, outsideDir } = createFixtureRepo();
    const server = createCodeGraphMcpServer({ allowedRoot });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "inmem-client", version: "0.1.0" }, { capabilities: {} });

    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    cleanups.push(async () => {
      await client.close();
      await server.close();
    });

    // analyze_blast_radius with no uncommitted changes
    const clean = parseJson(
      (await client.callTool({
        name: "analyze_blast_radius",
        arguments: { repoPath: repoDir },
      })) as { isError?: boolean; content: Array<{ type: string; text?: string }> },
    );
    expect(clean.hasChanges).toBe(false);

    // analyze_blast_radius with diff range
    const blast = parseJson(
      (await client.callTool({
        name: "analyze_blast_radius",
        arguments: { repoPath: repoDir, diffRange: "HEAD~1..HEAD", maxAffectedFiles: 10 },
      })) as { isError?: boolean; content: Array<{ type: string; text?: string }> },
    );
    expect(blast.hasChanges).toBe(true);
    expect((blast.summary as { affectedCount: number }).affectedCount).toBeGreaterThanOrEqual(1);

    // detect_dependency_cycles with and without directoryPrefix
    const cycles = parseJson(
      (await client.callTool({
        name: "detect_dependency_cycles",
        arguments: { repoPath: repoDir, directoryPrefix: "src/" },
      })) as { isError?: boolean; content: Array<{ type: string; text?: string }> },
    );
    expect(cycles.totalCycles).toBeGreaterThanOrEqual(1);

    // get_co_change_coupling global & per-file & missing file
    const globalCoupling = parseJson(
      (await client.callTool({
        name: "get_co_change_coupling",
        arguments: { repoPath: repoDir, minRevisions: 2, minCoCommits: 2, minConfidence: 0.5 },
      })) as { isError?: boolean; content: Array<{ type: string; text?: string }> },
    );
    expect((globalCoupling.pairs as unknown[]).length).toBeGreaterThanOrEqual(1);

    const fileCoupling = parseJson(
      (await client.callTool({
        name: "get_co_change_coupling",
        arguments: { repoPath: repoDir, filePath: "src/core.ts", minRevisions: 2, minCoCommits: 2, minConfidence: 0.5 },
      })) as { isError?: boolean; content: Array<{ type: string; text?: string }> },
    );
    expect((fileCoupling.links as unknown[]).length).toBeGreaterThanOrEqual(1);

    const missingCoupling = (await client.callTool({
      name: "get_co_change_coupling",
      arguments: { repoPath: repoDir, filePath: "src/nope.ts" },
    })) as { isError?: boolean; content: Array<{ type: string; text?: string }> };
    expect(missingCoupling.isError).toBe(true);

    // find_untested_impacted_files (blast radius & full repo)
    const untestedFull = parseJson(
      (await client.callTool({
        name: "find_untested_impacted_files",
        arguments: { repoPath: repoDir, includeUnchanged: true },
      })) as { isError?: boolean; content: Array<{ type: string; text?: string }> },
    );
    expect(untestedFull.scope).toBe("full_repository");
    expect(untestedFull.totalUntested).toBeGreaterThanOrEqual(1);

    const untestedBlast = parseJson(
      (await client.callTool({
        name: "find_untested_impacted_files",
        arguments: { repoPath: repoDir, diffRange: "HEAD~1..HEAD" },
      })) as { isError?: boolean; content: Array<{ type: string; text?: string }> },
    );
    expect(untestedBlast.scope).toBe("blast_radius");

    // get_diff_narrative
    const narrative = parseJson(
      (await client.callTool({
        name: "get_diff_narrative",
        arguments: { repoPath: repoDir, diffRange: "HEAD~1..HEAD" },
      })) as { isError?: boolean; content: Array<{ type: string; text?: string }> },
    );
    expect(narrative.rationalesByFile).toHaveProperty("src/core.ts");

    // get_file_context & missing file
    const ctx = parseJson(
      (await client.callTool({
        name: "get_file_context",
        arguments: { repoPath: repoDir, filePath: "src/core.ts" },
      })) as { isError?: boolean; content: Array<{ type: string; text?: string }> },
    );
    expect(ctx.hasTests).toBe(true);

    const missingCtx = (await client.callTool({
      name: "get_file_context",
      arguments: { repoPath: repoDir, filePath: "src/missing.ts" },
    })) as { isError?: boolean; content: Array<{ type: string; text?: string }> };
    expect(missingCtx.isError).toBe(true);

    // Sandbox rejection
    const outsideErr = (await client.callTool({
      name: "detect_dependency_cycles",
      arguments: { repoPath: outsideDir },
    })) as { isError?: boolean; content: Array<{ type: string; text?: string }> };
    expect(outsideErr.isError).toBe(true);
    expect(outsideErr.content[0]?.text).toMatch(/allowed root/i);
  });
});

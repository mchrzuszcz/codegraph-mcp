import { describe, it, expect, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const PROJECT_ROOT = path.resolve(import.meta.dirname, "..", "..");
const TSX_BIN = path.join(PROJECT_ROOT, "node_modules", ".bin", "tsx");
const CLI_ENTRY = path.join(PROJECT_ROOT, "src", "cli", "index.ts");

const tempDirs: string[] = [];

function createFixtureGitRepo(): { allowedRoot: string; repoDir: string; outsideDir: string } {
  const allowedRoot = fs.mkdtempSync(path.join(os.tmpdir(), "codegraph-mcp-root-"));
  const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), "codegraph-mcp-out-"));
  tempDirs.push(allowedRoot, outsideDir);

  const repoDir = path.join(allowedRoot, "sample-repo");
  fs.mkdirSync(path.join(repoDir, "src"), { recursive: true });
  fs.mkdirSync(path.join(repoDir, "tests"), { recursive: true });

  execFileSync("git", ["init", "-b", "main"], { cwd: repoDir });
  execFileSync("git", ["config", "user.email", "ci@example.com"], { cwd: repoDir });
  execFileSync("git", ["config", "user.name", "CI Bot"], { cwd: repoDir });

  fs.writeFileSync(
    path.join(repoDir, "src", "math.ts"),
    [
      "// WHY: deterministic arithmetic helper for MCP integration tests",
      "export function add(a: number, b: number): number {",
      "  return a + b;",
      "}",
      "",
    ].join("\n"),
  );
  fs.writeFileSync(
    path.join(repoDir, "src", "app.ts"),
    [
      "import { add } from './math';",
      "import { ping } from './cycleA';",
      "export function main(): number {",
      "  return add(1, 2) + ping();",
      "}",
      "",
    ].join("\n"),
  );
  fs.writeFileSync(
    path.join(repoDir, "src", "cycleA.ts"),
    "import { pong } from './cycleB';\nexport function ping(): number { return pong(); }\n",
  );
  fs.writeFileSync(
    path.join(repoDir, "src", "cycleB.ts"),
    "import { ping } from './cycleA';\nexport function pong(): number { return ping(); }\n",
  );
  fs.writeFileSync(
    path.join(repoDir, "tests", "math.test.ts"),
    "import { add } from '../src/math';\nexport const result = add(2, 3);\n",
  );

  execFileSync("git", ["add", "."], { cwd: repoDir });
  execFileSync("git", ["commit", "-m", "feat: initial fixture"], { cwd: repoDir });

  fs.writeFileSync(
    path.join(repoDir, "src", "math.ts"),
    [
      "// WHY: deterministic arithmetic helper for MCP integration tests",
      "export function add(a: number, b: number): number {",
      "  return a + b + 0;",
      "}",
      "",
    ].join("\n"),
  );
  execFileSync("git", ["add", "src/math.ts"], { cwd: repoDir });
  execFileSync("git", ["commit", "-m", "refactor: touch add implementation"], {
    cwd: repoDir,
  });

  return { allowedRoot, repoDir, outsideDir };
}

function parseJsonContent(result: {
  isError?: boolean;
  content: Array<{ type: string; text?: string }>;
}): Record<string, unknown> {
  expect(result.isError).not.toBe(true);
  const textBlock = result.content.find((c) => c.type === "text");
  expect(textBlock?.text).toBeTruthy();
  return JSON.parse(textBlock?.text ?? "{}") as Record<string, unknown>;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("codegraph-mcp stdio integration", () => {
  it("serves 6 read-only tools over real stdio and handles negative security cases", async () => {
    const { allowedRoot, repoDir, outsideDir } = createFixtureGitRepo();

    const transport = new StdioClientTransport({
      command: TSX_BIN,
      args: [CLI_ENTRY, "mcp", "--root", allowedRoot],
      stderr: "pipe",
    });

    const client = new Client(
      { name: "codegraph-mcp-test-client", version: "0.1.0" },
      { capabilities: {} },
    );

    try {
      await client.connect(transport);

      const toolsResponse = await client.listTools();
      const toolNames = toolsResponse.tools.map((t) => t.name).sort();
      expect(toolNames).toEqual([
        "analyze_blast_radius",
        "detect_dependency_cycles",
        "find_untested_impacted_files",
        "get_co_change_coupling",
        "get_diff_narrative",
        "get_file_context",
      ]);

      for (const tool of toolsResponse.tools) {
        expect(tool.annotations?.readOnlyHint).toBe(true);
        expect(tool.annotations?.destructiveHint).toBe(false);
        expect(tool.annotations?.idempotentHint).toBe(true);
        expect(tool.annotations?.openWorldHint).toBe(false);
      }

      // 1. analyze_blast_radius
      const blast = parseJsonContent(
        (await client.callTool({
          name: "analyze_blast_radius",
          arguments: { repoPath: repoDir, diffRange: "HEAD~1..HEAD" },
        })) as { isError?: boolean; content: Array<{ type: string; text?: string }> },
      );
      expect(blast.hasChanges).toBe(true);
      expect((blast.summary as { changedCount: number }).changedCount).toBe(1);
      expect((blast.summary as { affectedCount: number }).affectedCount).toBeGreaterThanOrEqual(1);

      // 2. detect_dependency_cycles
      const cycles = parseJsonContent(
        (await client.callTool({
          name: "detect_dependency_cycles",
          arguments: { repoPath: repoDir },
        })) as { isError?: boolean; content: Array<{ type: string; text?: string }> },
      );
      expect(cycles.totalCycles).toBeGreaterThanOrEqual(1);

      // 3. get_co_change_coupling
      const coupling = parseJsonContent(
        (await client.callTool({
          name: "get_co_change_coupling",
          arguments: { repoPath: repoDir, minCoCommits: 1 },
        })) as { isError?: boolean; content: Array<{ type: string; text?: string }> },
      );
      expect(Array.isArray(coupling.pairs)).toBe(true);

      // 4. find_untested_impacted_files
      const untested = parseJsonContent(
        (await client.callTool({
          name: "find_untested_impacted_files",
          arguments: { repoPath: repoDir, diffRange: "HEAD~1..HEAD" },
        })) as { isError?: boolean; content: Array<{ type: string; text?: string }> },
      );
      expect(untested.scope).toBe("blast_radius");
      expect(untested.totalUntested).toBeGreaterThanOrEqual(1);

      // 5. get_diff_narrative
      const narrative = parseJsonContent(
        (await client.callTool({
          name: "get_diff_narrative",
          arguments: { repoPath: repoDir, diffRange: "HEAD~1..HEAD" },
        })) as { isError?: boolean; content: Array<{ type: string; text?: string }> },
      );
      expect(narrative.notice).toContain("untrusted");
      expect(narrative.totalCommits).toBe(1);
      expect(narrative.rationalesByFile).toHaveProperty("src/math.ts");

      // 6. get_file_context
      const context = parseJsonContent(
        (await client.callTool({
          name: "get_file_context",
          arguments: { repoPath: repoDir, filePath: "src/math.ts" },
        })) as { isError?: boolean; content: Array<{ type: string; text?: string }> },
      );
      expect(context.hasTests).toBe(true);
      expect(context.fanIn).toBeGreaterThanOrEqual(1);
      expect(context.notice).toContain("untrusted");

      // Negative 1: path outside --root
      const outsideErr = (await client.callTool({
        name: "detect_dependency_cycles",
        arguments: { repoPath: outsideDir },
      })) as { isError?: boolean; content: Array<{ type: string; text?: string }> };
      expect(outsideErr.isError).toBe(true);
      expect(outsideErr.content[0]?.text).toMatch(/allowed root/i);

      // Negative 2: git flag injection attempt
      const flagErr = (await client.callTool({
        name: "analyze_blast_radius",
        arguments: { repoPath: repoDir, diffRange: "--exec=id" },
      })) as { isError?: boolean; content: Array<{ type: string; text?: string }> };
      expect(flagErr.isError).toBe(true);
      expect(flagErr.content[0]?.text).not.toContain("at ");

      // Negative 3: missing file in get_file_context
      const missingErr = (await client.callTool({
        name: "get_file_context",
        arguments: { repoPath: repoDir, filePath: "src/does-not-exist.ts" },
      })) as { isError?: boolean; content: Array<{ type: string; text?: string }> };
      expect(missingErr.isError).toBe(true);
      expect(missingErr.content[0]?.text).toMatch(/not found/i);
    } finally {
      await client.close();
    }
  });
});

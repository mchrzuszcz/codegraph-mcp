import { describe, it, expect, afterEach } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  formatSafeError,
  resolveAllowedRepoPath,
  ToolInputError,
  validateDiffRange,
  validateExcludePatterns,
  validateRelativeFilePath,
} from "../../src/mcp/security.js";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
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

describe("resolveAllowedRepoPath", () => {
  it("resolves a valid directory inside allowedRoot", () => {
    const root = makeTempDir("codegraph-root-");
    const repo = path.join(root, "repo-a");
    fs.mkdirSync(repo);

    expect(resolveAllowedRepoPath(repo, root)).toBe(fs.realpathSync(repo));
    expect(resolveAllowedRepoPath(root, root)).toBe(fs.realpathSync(root));
  });

  it("rejects paths outside allowedRoot including traversal", () => {
    const root = makeTempDir("codegraph-root-");
    const outside = makeTempDir("codegraph-outside-");

    expect(() => resolveAllowedRepoPath(outside, root)).toThrow(ToolInputError);
    expect(() =>
      resolveAllowedRepoPath(path.join(root, "..", path.basename(outside)), root),
    ).toThrow(ToolInputError);
  });

  it("blocks symlink escapes pointing outside allowedRoot", () => {
    const root = makeTempDir("codegraph-root-");
    const outside = makeTempDir("codegraph-outside-");
    const linkPath = path.join(root, "escape-link");
    fs.symlinkSync(outside, linkPath);

    expect(() => resolveAllowedRepoPath(linkPath, root)).toThrow(
      /outside the allowed root/i,
    );
  });

  it("rejects missing paths, files, and empty input", () => {
    const root = makeTempDir("codegraph-root-");
    const filePath = path.join(root, "file.txt");
    fs.writeFileSync(filePath, "hello");

    expect(() => resolveAllowedRepoPath("")).toThrow(ToolInputError);
    expect(() => resolveAllowedRepoPath("bad\0path")).toThrow(ToolInputError);
    expect(() => resolveAllowedRepoPath(path.join(root, "missing"))).toThrow(
      ToolInputError,
    );
    expect(() => resolveAllowedRepoPath(filePath)).toThrow(/directory/i);
  });
});

describe("validateDiffRange", () => {
  it("accepts standard git revision and range expressions", () => {
    expect(validateDiffRange("HEAD")).toBe("HEAD");
    expect(validateDiffRange("main..HEAD")).toBe("main..HEAD");
    expect(validateDiffRange("origin/main...feature/mcp-tools")).toBe(
      "origin/main...feature/mcp-tools",
    );
    expect(validateDiffRange("HEAD~3..HEAD")).toBe("HEAD~3..HEAD");
    expect(validateDiffRange("HEAD@{1}..HEAD")).toBe("HEAD@{1}..HEAD");
  });

  it("rejects option injection, whitespace, control chars, and invalid syntax", () => {
    const invalidInputs = [
      "",
      "   ",
      "-p",
      "--exec=id",
      "--output=/tmp/pwn",
      "main feature",
      "main\nHEAD",
      "main//feature",
      "a..b..c",
      "HEAD@{bad command}",
      "HEAD@{1",
      "HEAD}",
      "a".repeat(201),
    ];

    for (const input of invalidInputs) {
      expect(() => validateDiffRange(input), `expected reject for ${JSON.stringify(input)}`).toThrow(
        ToolInputError,
      );
    }
  });
});

describe("validateExcludePatterns and validateRelativeFilePath", () => {
  it("accepts clean relative excludes and rejects traversal or absolute paths", () => {
    expect(validateExcludePatterns(["scripts", "tests/e2e"])).toEqual([
      "scripts",
      "tests/e2e",
    ]);
    expect(() => validateExcludePatterns(["../secret"])).toThrow(ToolInputError);
    expect(() => validateExcludePatterns(["/etc"])).toThrow(ToolInputError);
    expect(() => validateExcludePatterns([""])).toThrow(ToolInputError);
  });

  it("normalizes relative file paths and rejects escapes", () => {
    expect(validateRelativeFilePath("./src/index.ts")).toBe("src/index.ts");
    expect(validateRelativeFilePath("src\\utils\\a.ts")).toBe("src/utils/a.ts");
    expect(() => validateRelativeFilePath("../outside.ts")).toThrow(
      ToolInputError,
    );
    expect(() => validateRelativeFilePath("/etc/passwd")).toThrow(ToolInputError);
    expect(() => validateRelativeFilePath("src/a\0b.ts")).toThrow(ToolInputError);
  });
});

describe("formatSafeError", () => {
  it("returns message for ToolInputError and redacts unexpected errors", () => {
    expect(formatSafeError(new ToolInputError("Invalid diff range."))).toBe(
      "Invalid diff range.",
    );
    expect(
      formatSafeError(new Error("ENOENT: /Users/secret/private/key")),
    ).toBe("Analysis failed due to an unexpected internal error.");
    expect(formatSafeError("raw string")).toBe(
      "Analysis failed due to an unexpected internal error.",
    );
  });
});

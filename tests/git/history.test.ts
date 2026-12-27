import { describe, it, expect } from "vitest";
import { parseLogOutput } from "../../src/git/history.js";

describe("parseLogOutput", () => {
  it("parses a single commit with files", () => {
    const COMMIT_DELIM = "__GG_COMMIT__";
    const NUL = "\t";
    const raw = `${COMMIT_DELIM}abc123${NUL}1700000000${NUL}Alice${NUL}feat: do thing\nfile1.ts\nfile2.ts\n`;
    const result = parseLogOutput(raw);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      sha: "abc123",
      timestamp: 1700000000,
      author: "Alice",
      subject: "feat: do thing",
      files: ["file1.ts", "file2.ts"],
    });
  });

  it("parses multiple commits", () => {
    const COMMIT_DELIM = "__GG_COMMIT__";
    const NUL = "\t";
    const raw =
      `${COMMIT_DELIM}sha1${NUL}1700000000${NUL}Alice${NUL}feat: a\na.ts\n` +
      `${COMMIT_DELIM}sha2${NUL}1700000100${NUL}Bob${NUL}fix: b\nb.ts\nc.ts\n`;
    const result = parseLogOutput(raw);
    expect(result).toHaveLength(2);
    expect(result[0].sha).toBe("sha1");
    expect(result[1].sha).toBe("sha2");
    expect(result[1].files).toEqual(["b.ts", "c.ts"]);
  });

  it("skips merge commits by subject", () => {
    const COMMIT_DELIM = "__GG_COMMIT__";
    const NUL = "\t";
    const raw = `${COMMIT_DELIM}m1${NUL}1700000000${NUL}Alice${NUL}Merge branch 'feature'\nfile.ts\n`;
    const result = parseLogOutput(raw);
    expect(result).toHaveLength(0);
  });

  it("skips revert commits by subject", () => {
    const COMMIT_DELIM = "__GG_COMMIT__";
    const NUL = "\t";
    const raw = `${COMMIT_DELIM}r1${NUL}1700000000${NUL}Alice${NUL}Revert "feat: thing"\nfile.ts\n`;
    const result = parseLogOutput(raw);
    expect(result).toHaveLength(0);
  });

  it("skips chore(deps) commits", () => {
    const COMMIT_DELIM = "__GG_COMMIT__";
    const NUL = "\t";
    const raw = `${COMMIT_DELIM}d1${NUL}1700000000${NUL}Bot${NUL}chore(deps): bump react to 19\npackage.json\n`;
    const result = parseLogOutput(raw);
    expect(result).toHaveLength(0);
  });

  it("handles commits with no files", () => {
    const COMMIT_DELIM = "__GG_COMMIT__";
    const NUL = "\t";
    const raw = `${COMMIT_DELIM}empty${NUL}1700000000${NUL}Alice${NUL}docs: nothing\n`;
    const result = parseLogOutput(raw);
    expect(result).toHaveLength(1);
    expect(result[0].files).toEqual([]);
  });

  it("returns empty array for empty input", () => {
    expect(parseLogOutput("")).toEqual([]);
  });
});

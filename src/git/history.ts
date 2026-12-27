import { simpleGit } from "simple-git";

export interface CommitRecord {
  sha: string;
  timestamp: number; // unix seconds
  author: string;
  subject: string;
  files: string[];
}

export interface GetCommitHistoryOptions {
  maxCommits?: number; // default 2000
}

const COMMIT_DELIM = "__GG_COMMIT__";
const FIELD_DELIM = "\t";
const SKIP_SUBJECT_RE =
  /^(merge|revert|chore\(deps\)|bump |release |version )/i;

/**
 * Walk recent git history and return per-commit file lists.
 *
 * Uses a single `git log --name-only` pass with a NUL-separated record
 * format. Filters merge / revert / dependency-bump commits by subject.
 *
 * Returns commits in reverse-chronological order (newest first), capped at
 * options.maxCommits (default 2000).
 */
export async function getCommitHistory(
  repoRoot: string,
  options: GetCommitHistoryOptions = {},
): Promise<CommitRecord[]> {
  const maxCommits = options.maxCommits ?? 2000;
  const git = simpleGit(repoRoot);

  const format = `${COMMIT_DELIM}%H${FIELD_DELIM}%at${FIELD_DELIM}%an${FIELD_DELIM}%s`;
  const raw = await git.raw([
    "log",
    "--all",
    "--name-only",
    `--max-count=${maxCommits}`,
    `--pretty=format:${format}`,
  ]);

  return parseLogOutput(raw);
}

export function parseLogOutput(raw: string): CommitRecord[] {
  const out: CommitRecord[] = [];
  if (!raw) return out;

  const chunks = raw.split(COMMIT_DELIM);
  for (const chunk of chunks) {
    if (!chunk.trim()) continue;
    const lineEnd = chunk.indexOf("\n");
    const headerLine = lineEnd === -1 ? chunk : chunk.slice(0, lineEnd);
    const fileBlock = lineEnd === -1 ? "" : chunk.slice(lineEnd + 1);

    const fields = headerLine.split(FIELD_DELIM);
    if (fields.length < 4) continue;
    const [sha, atStr, author, subject] = fields;
    const timestamp = Number(atStr);
    if (!sha || Number.isNaN(timestamp) || author === undefined || subject === undefined) continue;
    if (SKIP_SUBJECT_RE.test(subject)) continue;

    const files = fileBlock
      .split("\n")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    out.push({ sha, timestamp, author, subject, files });
  }
  return out;
}

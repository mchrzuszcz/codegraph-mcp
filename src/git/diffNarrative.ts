import { simpleGit } from "simple-git";

export interface DiffCommitMeta {
  sha: string;
  shortSha: string;
  timestamp: number;
  author: string;
  subject: string;
}

export interface DiffNarrative {
  range: string;
  commits: DiffCommitMeta[];
  fileToCommits: Record<string, string[]>; // file path → array of short SHAs
  authors: string[]; // unique authors in range
}

const COMMIT_DELIM = "__GG_DNARR__";
const FIELD_DELIM = "\t";

/**
 * Walk a git diff range and collect per-commit metadata + file ↔ commit mapping.
 *
 * Used by the Narrative view to build a mindmap of "what changed, why, with
 * what effects". Falls back to a single synthetic record when range is
 * undefined (uncommitted working-tree changes).
 */
export async function getDiffNarrative(
  repoRoot: string,
  range: string | undefined,
): Promise<DiffNarrative | null> {
  const git = simpleGit(repoRoot);
  const args = [
    "log",
    "--name-only",
    `--pretty=format:${COMMIT_DELIM}%H${FIELD_DELIM}%at${FIELD_DELIM}%an${FIELD_DELIM}%s`,
  ];
  if (range) args.push(range);
  else args.push("-1", "HEAD");
  args.push("--");

  let raw = "";
  try {
    raw = await git.raw(args);
  } catch {
    return null;
  }

  return parseNarrativeOutput(raw, range ?? "uncommitted");
}

export function parseNarrativeOutput(
  raw: string,
  range: string,
): DiffNarrative {
  const commits: DiffCommitMeta[] = [];
  const fileToCommits: Record<string, string[]> = {};
  const authors = new Set<string>();

  if (!raw) return { range, commits, fileToCommits, authors: [] };

  for (const chunk of raw.split(COMMIT_DELIM)) {
    if (!chunk.trim()) continue;
    const lineEnd = chunk.indexOf("\n");
    const headerLine = lineEnd === -1 ? chunk : chunk.slice(0, lineEnd);
    const fileBlock = lineEnd === -1 ? "" : chunk.slice(lineEnd + 1);

    const fields = headerLine.split(FIELD_DELIM);
    if (fields.length < 4) continue;
    const [sha, atStr, author, subject] = fields;
    const timestamp = Number(atStr);
    if (!sha || Number.isNaN(timestamp) || author === undefined || subject === undefined) continue;

    const shortSha = sha.slice(0, 7);
    commits.push({ sha, shortSha, timestamp, author, subject });
    authors.add(author);

    const files = fileBlock
      .split("\n")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    for (const f of files) {
      if (!fileToCommits[f]) fileToCommits[f] = [];
      if (!fileToCommits[f].includes(shortSha)) fileToCommits[f].push(shortSha);
    }
  }

  return {
    range,
    commits,
    fileToCommits,
    authors: [...authors],
  };
}

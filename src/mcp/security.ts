import * as fs from "node:fs";
import * as path from "node:path";

/**
 * Error whose message is explicitly safe to return to MCP clients and CLI users.
 */
export class ToolInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolInputError";
  }
}

const MAX_DIFF_RANGE_LENGTH = 200;
const SINGLE_REF_RE = /^[A-Za-z0-9._/@~^{}][A-Za-z0-9._/@~^{}-]*$/;
const RANGE_SPLIT_RE = /\.{2,3}/g;
const REFLOG_CONTENT_RE = /@\{([^}]*)\}/g;
const SAFE_REFLOG_BODY_RE = /^[A-Za-z0-9._:+-]+$/;

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * Resolve a repository directory path, verify it exists and is a directory,
 * resolve symlinks via realpath, and enforce optional allowedRoot sandboxing.
 */
export function resolveAllowedRepoPath(
  inputPath: string,
  allowedRoot?: string,
): string {
  const trimmed = inputPath.trim();
  if (!trimmed || trimmed.includes("\0") || hasControlChars(trimmed)) {
    throw new ToolInputError("Repository path must be a non-empty valid path.");
  }

  const candidate = path.resolve(trimmed);
  let stats: fs.Stats;
  try {
    stats = fs.statSync(candidate);
  } catch {
    throw new ToolInputError("Repository path does not exist or is not accessible.");
  }

  if (!stats.isDirectory()) {
    throw new ToolInputError("Repository path must point to a directory.");
  }

  let realCandidate: string;
  try {
    realCandidate = fs.realpathSync(candidate);
  } catch {
    throw new ToolInputError("Repository path could not be resolved.");
  }

  if (allowedRoot !== undefined && allowedRoot.trim() !== "") {
    const rootCandidate = path.resolve(allowedRoot.trim());
    let realRoot: string;
    try {
      realRoot = fs.realpathSync(rootCandidate);
    } catch {
      throw new ToolInputError("Configured allowed root directory is inaccessible.");
    }

    const prefix = realRoot.endsWith(path.sep) ? realRoot : realRoot + path.sep;
    if (realCandidate !== realRoot && !realCandidate.startsWith(prefix)) {
      throw new ToolInputError(
        "Repository path is outside the allowed root directory.",
      );
    }
  }

  return realCandidate;
}

/**
 * Validate a git diff range or revision expression against option injection
 * and unexpected shell/control characters.
 */
export function validateDiffRange(range: string): string {
  const trimmed = range.trim();
  if (!trimmed) {
    throw new ToolInputError("Diff range cannot be empty.");
  }
  if (trimmed.length > MAX_DIFF_RANGE_LENGTH) {
    throw new ToolInputError("Diff range exceeds maximum allowed length (200 characters).");
  }
  if (hasControlChars(trimmed) || /\s/.test(trimmed)) {
    throw new ToolInputError("Diff range cannot contain whitespace or control characters.");
  }
  if (trimmed.startsWith("-")) {
    throw new ToolInputError("Diff range cannot start with '-'.");
  }
  if (trimmed.includes("//")) {
    throw new ToolInputError("Diff range cannot contain empty path segments.");
  }
  const rangeSeparators = trimmed.match(RANGE_SPLIT_RE) ?? [];
  if (rangeSeparators.length > 1) {
    throw new ToolInputError("Diff range cannot contain multiple range separators.");
  }

  const refParts =
    rangeSeparators.length === 1 ? trimmed.split(RANGE_SPLIT_RE) : [trimmed];
  if (
    refParts.length !== rangeSeparators.length + 1 ||
    refParts.some((part) => !part || !SINGLE_REF_RE.test(part) || part.includes(".."))
  ) {
    throw new ToolInputError("Diff range contains invalid characters or syntax.");
  }

  // Ensure each @{...} reflog expression only uses safe characters.
  REFLOG_CONTENT_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = REFLOG_CONTENT_RE.exec(trimmed)) !== null) {
    const body = match[1] ?? "";
    if (!SAFE_REFLOG_BODY_RE.test(body)) {
      throw new ToolInputError("Diff range contains an invalid reflog selector.");
    }
  }

  // Reject unclosed @{ or stray } not balanced by @{.
  const openCount = (trimmed.match(/@\{/g) ?? []).length;
  const closeCount = (trimmed.match(/\}/g) ?? []).length;
  const openBraceCount = (trimmed.match(/\{/g) ?? []).length;
  if (openCount !== openBraceCount || openCount !== closeCount) {
    throw new ToolInputError("Diff range contains unbalanced brace expressions.");
  }

  return trimmed;
}

/**
 * Validate directory exclude patterns so they stay relative and traversal-free.
 */
export function validateExcludePatterns(patterns: string[]): string[] {
  const validated: string[] = [];
  for (const raw of patterns) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.includes("\0") || hasControlChars(trimmed)) {
      throw new ToolInputError("Exclude patterns must be non-empty valid names.");
    }
    if (trimmed.startsWith("/") || trimmed.startsWith("\\")) {
      throw new ToolInputError("Exclude patterns must be relative, not absolute paths.");
    }
    const segments = trimmed.split(/[\\/]/);
    if (segments.includes("..")) {
      throw new ToolInputError("Exclude patterns cannot contain '..' segments.");
    }
    validated.push(trimmed);
  }
  return validated;
}

/**
 * Validate and normalize a repository-relative file path.
 */
export function validateRelativeFilePath(filePath: string): string {
  const trimmed = filePath.trim();
  if (!trimmed || trimmed.includes("\0") || hasControlChars(trimmed)) {
    throw new ToolInputError("File path must be a non-empty valid relative path.");
  }
  if (trimmed.startsWith("/") || trimmed.startsWith("\\")) {
    throw new ToolInputError("File path must be relative to the repository root.");
  }
  const normalized = trimmed.replace(/\\/g, "/").replace(/^\.\//, "");
  const segments = normalized.split("/");
  if (segments.includes("..")) {
    throw new ToolInputError("File path cannot contain '..' segments.");
  }
  return normalized;
}

/**
 * Convert thrown values into safe error messages without leaking stack traces
 * or internal filesystem details for unexpected errors.
 */
export function formatSafeError(err: unknown): string {
  if (err instanceof ToolInputError) {
    return err.message;
  }
  return "Analysis failed due to an unexpected internal error.";
}

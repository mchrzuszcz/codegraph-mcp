import { simpleGit } from 'simple-git';
import parseDiff from 'parse-diff';
import type { DiffStatus } from './types.js';
import type { GraphNode } from '../graph/types.js';

/**
 * Get changed files from a git diff.
 *
 * Executes git diff with the provided range (or HEAD for uncommitted changes)
 * and parses the output into structured file data via parse-diff.
 */
export async function getChangedFiles(
  repoRoot: string,
  diffRange?: string,
): Promise<parseDiff.File[]> {
  const git = simpleGit(repoRoot);
  const args = diffRange ? [diffRange, '--'] : ['HEAD', '--'];
  const rawDiff = await git.diff(args);
  return parseDiff(rawDiff);
}

/**
 * Map parse-diff files to graph node IDs with their change status.
 *
 * Strips a/ and b/ prefixes from diff paths, determines status (added/modified/deleted),
 * and only includes files that exist in the provided nodeIds set.
 */
export function mapDiffFilesToNodes(
  files: parseDiff.File[],
  nodeIds: Set<string>,
): Map<string, DiffStatus> {
  const result = new Map<string, DiffStatus>();

  for (const file of files) {
    let status: DiffStatus;
    let filePath: string;

    if (file.new) {
      status = 'added';
      const toPath = (file.to ?? '').replace(/^b\//, '');
      if (toPath === '/dev/null' || toPath === '') continue;
      filePath = toPath;
    } else if (file.deleted) {
      status = 'deleted';
      const fromPath = (file.from ?? '').replace(/^a\//, '');
      if (fromPath === '/dev/null' || fromPath === '') continue;
      filePath = fromPath;
    } else {
      status = 'modified';
      const toPath = (file.to ?? '').replace(/^b\//, '');
      if (toPath === '/dev/null' || toPath === '') continue;
      filePath = toPath;
    }

    if (nodeIds.has(filePath)) {
      result.set(filePath, status);
    }
  }

  return result;
}

/**
 * Extract changed line numbers from diff hunks for a given file.
 */
export function getChangedLines(file: parseDiff.File): number[] {
  const lines: number[] = [];
  for (const chunk of file.chunks) {
    for (const change of chunk.changes) {
      if (change.type === 'add' || change.type === 'del') {
        if ('ln' in change && typeof change.ln === 'number' && change.ln > 0) {
          lines.push(change.ln);
        }
      }
    }
  }
  return lines;
}

/**
 * Map changed lines to functions/classes in a graph node.
 * Returns names of functions and classes that overlap with changed lines.
 */
export function findChangedSymbols(
  changedLines: number[],
  node: GraphNode,
): string[] {
  const symbols: string[] = [];
  const lineSet = new Set(changedLines);

  for (const fn of node.functions) {
    for (let l = fn.line; l <= fn.endLine; l++) {
      if (lineSet.has(l)) {
        symbols.push(fn.name);
        break;
      }
    }
  }

  for (const cls of node.classes) {
    for (let l = cls.line; l <= cls.endLine; l++) {
      if (lineSet.has(l)) {
        symbols.push(cls.name);
        break;
      }
    }
  }

  return symbols;
}

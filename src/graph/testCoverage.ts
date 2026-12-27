import * as fs from "node:fs";
import * as path from "node:path";
import type { Graph, GraphNode } from "./types.js";

const SOURCE_EXT_RE = /\.(ts|tsx|js|jsx|mts|cts|mjs|cjs)$/;
const TEST_EXT_RE = /\.(test|spec)\.(ts|tsx|js|jsx|mts|cts|mjs|cjs)$/;
const PROBE_EXTS = [".ts", ".tsx", ".js", ".jsx"];

/**
 * Mutate file nodes in place with hasTests + testFiles based on pattern-matched
 * test file discovery. A file is considered covered if any of these exist:
 *
 *   - mirror directory:  src/foo/bar.ts  -> tests/foo/bar.test.ts
 *   - mirror (spec):     src/foo/bar.ts  -> tests/foo/bar.spec.ts
 *   - sibling:           src/foo/bar.ts  -> src/foo/bar.test.ts
 *   - __tests__ folder:  src/foo/bar.ts  -> src/foo/__tests__/bar.test.ts
 *   - test/ alias:       src/foo/bar.ts  -> test/foo/bar.test.ts
 *   - repo-root tests:   src/foo/bar.ts  -> tests/bar.test.ts (fallback)
 *
 * Test files themselves are flagged hasTests=true (they're trivially tested
 * by existing themselves).
 */
export function computeTestCoverage(graph: Graph, repoRoot: string): void {
  const knownIds = new Set(graph.nodes.map((n) => n.id));

  for (const node of graph.nodes) {
    if (node.type !== "file") continue;
    if (!SOURCE_EXT_RE.test(node.id)) continue;

    // Test files cover themselves.
    if (TEST_EXT_RE.test(node.id)) {
      node.hasTests = true;
      node.testFiles = [node.id];
      continue;
    }

    const matches = resolveTestFiles(node, repoRoot, knownIds);
    node.hasTests = matches.length > 0;
    if (matches.length > 0) node.testFiles = matches;
  }
}

function resolveTestFiles(
  node: GraphNode,
  repoRoot: string,
  knownIds: Set<string>,
): string[] {
  const id = node.id;
  const dir = path.posix.dirname(id);
  const ext = path.posix.extname(id);
  const base = path.posix.basename(id, ext);

  const candidates: string[] = [];

  // Determine the source root segment (first path component) so we can mirror
  // into tests/ or test/. Common case: 'src/foo/bar.ts' -> 'src', rest='foo/bar'
  const firstSep = id.indexOf("/");
  const hasRoot = firstSep > 0;
  const rootSeg = hasRoot ? id.slice(0, firstSep) : "";
  const rest = hasRoot ? id.slice(firstSep + 1) : id;
  const restDir = path.posix.dirname(rest);
  const restBase = path.posix.basename(rest, ext);

  // Possible mirror roots for the test file
  const mirrorRoots: string[] = [];
  if (rootSeg && rootSeg !== "tests" && rootSeg !== "test") {
    mirrorRoots.push("tests", "test");
  }

  for (const mroot of mirrorRoots) {
    for (const kind of ["test", "spec"] as const) {
      for (const probeExt of PROBE_EXTS) {
        const rel =
          restDir === "."
            ? `${mroot}/${restBase}.${kind}${probeExt}`
            : `${mroot}/${restDir}/${restBase}.${kind}${probeExt}`;
        candidates.push(rel);
      }
    }
  }

  // Sibling file (src/foo/bar.test.ts next to src/foo/bar.ts)
  for (const kind of ["test", "spec"] as const) {
    for (const probeExt of PROBE_EXTS) {
      const rel =
        dir === "."
          ? `${base}.${kind}${probeExt}`
          : `${dir}/${base}.${kind}${probeExt}`;
      candidates.push(rel);
    }
  }

  // __tests__ folder next to the source
  for (const kind of ["test", "spec"] as const) {
    for (const probeExt of PROBE_EXTS) {
      const rel =
        dir === "."
          ? `__tests__/${base}.${kind}${probeExt}`
          : `${dir}/__tests__/${base}.${kind}${probeExt}`;
      candidates.push(rel);
    }
  }

  // Root-level tests/ fallback: tests/bar.test.ts
  if (rootSeg && rootSeg !== "tests" && rootSeg !== "test") {
    for (const mroot of ["tests", "test"]) {
      for (const kind of ["test", "spec"] as const) {
        for (const probeExt of PROBE_EXTS) {
          candidates.push(`${mroot}/${base}.${kind}${probeExt}`);
        }
      }
    }
  }

  const matches: string[] = [];
  const seen = new Set<string>();
  for (const rel of candidates) {
    if (seen.has(rel)) continue;
    seen.add(rel);
    // Prefer in-graph nodes (faster, zero disk hit).
    if (knownIds.has(rel)) {
      matches.push(rel);
      continue;
    }
    // Fallback disk check — test file exists but wasn't parsed (e.g. excluded
    // via --exclude). Still counts as "tested" for signal purposes.
    const abs = path.join(repoRoot, rel);
    try {
      if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
        matches.push(rel);
      }
    } catch {
      // ignore
    }
  }

  return matches;
}

import * as fs from "node:fs";
import * as path from "node:path";

const EXTENSIONS = [".ts", ".tsx", ".js", ".jsx"];

export type ResolveMethod = "direct" | "barrel" | "failed";

export interface ResolveResult {
  resolved: string;
  isExternal: boolean;
  method: ResolveMethod;
}

/**
 * Try to resolve a file path with extension probing and index fallback.
 * Returns both the resolved path and whether it came via a barrel (index file).
 */
function tryResolveFile(
  basePath: string,
): { path: string; isBarrel: boolean } | null {
  // ESM-compliant TypeScript imports use .js extension in source even when
  // the actual file is .ts/.tsx. Strip the .js/.jsx suffix and probe for
  // the TS equivalent before falling back to verbatim match.
  const jsExtMatch = /\.(jsx?|mjs|cjs)$/.exec(basePath);
  if (jsExtMatch) {
    const stripped = basePath.slice(0, -jsExtMatch[0].length);
    for (const ext of [".ts", ".tsx"]) {
      const candidate = stripped + ext;
      if (fs.existsSync(candidate)) {
        return { path: candidate, isBarrel: isBarrelFile(candidate) };
      }
    }
  }

  if (fs.existsSync(basePath) && fs.statSync(basePath).isFile()) {
    return { path: basePath, isBarrel: isBarrelFile(basePath) };
  }

  for (const ext of EXTENSIONS) {
    const withExt = basePath + ext;
    if (fs.existsSync(withExt)) {
      return { path: withExt, isBarrel: isBarrelFile(withExt) };
    }
  }

  for (const ext of EXTENSIONS) {
    const indexFile = path.join(basePath, "index" + ext);
    if (fs.existsSync(indexFile)) {
      return { path: indexFile, isBarrel: true };
    }
  }

  return null;
}

const BARREL_CACHE = new Map<string, boolean>();
const BARREL_CACHE_MAX = 512;

/**
 * A barrel file is named `index.*` and consists (mostly) of `export ... from`
 * re-exports. Cheap check: filename is index.* AND file content is short
 * and dominated by export-from lines. Skips AST parse for speed.
 */
function isBarrelFile(filePath: string): boolean {
  const base = path.basename(filePath);
  if (!/^index\.(ts|tsx|js|jsx|cts|mts)$/.test(base)) return false;
  const cached = BARREL_CACHE.get(filePath);
  if (cached !== undefined) return cached;

  let result = false;
  try {
    const stat = fs.statSync(filePath);
    if (stat.size < 8192) {
      const content = fs.readFileSync(filePath, "utf-8");
      const lines = content
        .split("\n")
        .map((l) => l.trim())
        .filter(
          (l) =>
            l &&
            !l.startsWith("//") &&
            !l.startsWith("/*") &&
            !l.startsWith("*"),
        );
      if (lines.length > 0) {
        const exportFromLines = lines.filter((l) =>
          /\bexport\b.*\bfrom\b/.test(l),
        ).length;
        result = exportFromLines / lines.length >= 0.6;
      }
    }
  } catch {
    result = false;
  }

  if (BARREL_CACHE.size >= BARREL_CACHE_MAX) {
    const firstKey = BARREL_CACHE.keys().next().value;
    if (firstKey) BARREL_CACHE.delete(firstKey);
  }
  BARREL_CACHE.set(filePath, result);
  return result;
}

/**
 * Resolve an import specifier to a file path or mark as external.
 *
 * Handles:
 * - Relative imports (./foo, ../bar) with extension probing (D-01)
 * - tsconfig path aliases (@/components -> src/components) (D-02)
 * - External/node_modules imports (lodash, @types/node) (D-03)
 */
export function resolveImport(
  importPath: string,
  importerDir: string,
  repoRoot: string,
  pathAliases: Map<string, string>,
): ResolveResult {
  // Relative or absolute import
  if (importPath.startsWith(".") || importPath.startsWith("/")) {
    const absolutePath = path.resolve(importerDir, importPath);
    const resolved = tryResolveFile(absolutePath);
    if (resolved) {
      return {
        resolved: path.relative(repoRoot, resolved.path),
        isExternal: false,
        method: resolved.isBarrel ? "barrel" : "direct",
      };
    }
    // Could not resolve -- fallback to external with failed marker
    return { resolved: importPath, isExternal: true, method: "failed" };
  }

  // Non-relative: check path aliases first, then treat as external
  for (const [alias, target] of pathAliases) {
    const aliasPrefix = alias.replace("/*", "/");
    if (importPath.startsWith(aliasPrefix)) {
      const rest = importPath.slice(aliasPrefix.length);
      const aliasTarget = target.replace("/*", "");
      const absolutePath = path.join(repoRoot, aliasTarget, rest);
      const resolved = tryResolveFile(absolutePath);
      if (resolved) {
        return {
          resolved: path.relative(repoRoot, resolved.path),
          isExternal: false,
          method: resolved.isBarrel ? "barrel" : "direct",
        };
      }
    }
  }

  // Truly external -- extract package name (handle scoped packages like @types/node)
  const parts = importPath.split("/");
  const first = parts[0] ?? importPath;
  const second = parts[1];
  const packageName =
    importPath.startsWith("@") && second !== undefined
      ? `${first}/${second}`
      : first;

  return { resolved: packageName, isExternal: true, method: "direct" };
}

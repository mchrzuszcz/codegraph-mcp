# codegraph-mcp

[![CI](https://github.com/mchrzuszcz/codegraph-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/mchrzuszcz/codegraph-mcp/actions/workflows/ci.yml)

Read-only MCP server giving AI coding agents deterministic TypeScript and JavaScript dependency graphs, blast radius, and git coupling.

## What Problem This Solves

AI coding agents often edit a function without knowing which other files depend on it, whether two modules already form a circular import, which files usually change together in git history, or which affected files have no tests. Letting the model guess by grepping around wastes tokens and misses indirect dependencies.

`codegraph-mcp` answers those questions statically with Tree-sitter AST parsing and git history, with zero LLM calls and strict read-only boundaries.

## What You Can Use It For

- **Pre-refactor impact check:** Before an agent modifies a shared helper, it calls `analyze_blast_radius` to see every directly and indirectly affected file and the functions touched by the diff.
- **Catching forgotten files in code review:** `get_co_change_coupling` mines git history to flag files that historically move together with the changed module, even when they do not import each other directly.
- **Closing test gaps on a branch:** `find_untested_impacted_files` returns impacted files that have no matched test file, ordered by blast distance and fan-in.
- **CI JSON export:** Run `codegraph-mcp analyze` from a pipeline script to inspect graph structure, cycles, coverage, and blast ratio without spinning up a server.

## Example Output

Calling `analyze_blast_radius` with `{ "repoPath": ".", "diffRange": "HEAD~1..HEAD" }`:

```json
{
  "analyzedFiles": 6,
  "parseErrorsCount": 0,
  "hasChanges": true,
  "range": "HEAD~1..HEAD",
  "summary": {
    "changedCount": 1,
    "affectedCount": 1,
    "maxDepth": 1,
    "blastRatio": 0.3333,
    "untestedInBlastCount": 1,
    "untestedInBlastTotal": 2,
    "coChangeOutsideDiff": 1,
    "cycleCount": 1
  },
  "changedFiles": [
    { "path": "src/core.ts", "status": "modified", "changedSymbols": ["compute"] }
  ],
  "affectedFiles": [
    { "path": "src/service.ts", "distance": 1 }
  ],
  "forgottenCoChangeFiles": ["src/companion.ts"],
  "truncated": false
}
```

## MCP Tools

All 6 tools are read-only and annotated with `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, and `openWorldHint: false`.

| Tool | What it returns | Key inputs |
| --- | --- | --- |
| `analyze_blast_radius` | Reverse-dependency BFS impact radius for a diff range (or uncommitted changes) plus forgotten co-change files. | `repoPath`, `diffRange?`, `confidenceFilter?`, `exclude?`, `maxAffectedFiles?` |
| `detect_dependency_cycles` | Circular import edges across TS/JS modules. | `repoPath`, `directoryPrefix?`, `exclude?`, `maxCycles?` |
| `get_co_change_coupling` | Files that frequently change together in git commits (global pairs or for a single file). | `repoPath`, `filePath?`, `maxCommits?`, `minConfidence?`, `minCoCommits?`, `minRevisions?`, `maxResults?` |
| `find_untested_impacted_files` | Files without a matched test file inside the blast radius (or entire repo with `includeUnchanged: true`). | `repoPath`, `diffRange?`, `exclude?`, `includeUnchanged?`, `maxResults?` |
| `get_diff_narrative` | Commit metadata, file-to-commit mapping, and AST-extracted comments (`WHY:`, `NOTE:`, `TODO:`, JSDoc) for changed files. | `repoPath`, `diffRange?`, `exclude?`, `maxCommits?` |
| `get_file_context` | Single-file summary: functions, classes, imports, dependents, test coverage, rationale comments, and co-change links. | `repoPath`, `filePath`, `exclude?`, `includeCoChange?` |

## Architecture

```mermaid
flowchart LR
  Agent["AI Coding Agent (MCP Client)"] -->|"JSON-RPC stdio"| Server["MCP Server (src/mcp/server.ts)"]
  Server --> Handlers["Tool Handlers (src/mcp/handlers.ts)"]
  CLI["CLI (codegraph-mcp analyze)"] --> Security["Validation & Path Sandbox (src/mcp/security.ts)"]
  Handlers --> Security
  Security --> Core["Headless Analyzer (src/core/analyze.ts)"]
  Core --> Parser["Tree-sitter AST Plugins (TS/JS)"]
  Core --> Graph["Graph, Cycles, Coverage, Co-change"]
  Core --> Git["Git Diff & History (simple-git)"]
  Graph --> Out["Bounded JSON Output"]
  Git --> Out
  Parser --> Out
```

## Security & Engineering Decisions

- **Iterative three-color DFS:** Cycle detection avoids recursion so large repositories cannot trigger stack overflows.
- **Edge confidence tagging:** Direct static imports are tagged `extracted`; barrel re-exports are tagged `inferred`; template-string dynamic imports are tagged `ambiguous`. Callers can filter blast radius strictly to `extracted` edges.
- **Root sandboxing:** `--root <dir>` (or `CODEGRAPH_ALLOWED_ROOT`) resolves paths via `realpath`, preventing both `../` traversal and symlink escapes outside the allowed directory tree.
- **Git option-injection guards:** Every `diffRange` is checked against an allowlist regex, rejects leading `-`, whitespace, control chars, multiple range separators, and malformed reflog expressions, and is always passed before `--` to `git diff` and `git log`.
- **Strict schemas & bounded output:** Inputs use Zod `.strict()` schemas; result arrays are capped with an explicit `truncated` flag.
- **Untrusted data framing:** Commit messages, author names, and extracted comments are flagged as untrusted repository data, never instructions.
- **Safe errors:** Unexpected internal failures return a generic message without stack traces or host paths.

## Quick Start

Requires Node.js `>= 20` and a C/C++ toolchain for native `tree-sitter` bindings (`node-gyp`).

```bash
npm install
npm run build
```

## MCP Client Configuration

### Claude Code / Cursor (`.mcp.json`)

```json
{
  "mcpServers": {
    "codegraph-mcp": {
      "command": "node",
      "args": [
        "/absolute/path/to/codegraph-mcp/dist/cli/index.js",
        "mcp",
        "--root",
        "/absolute/path/to/your/repos"
      ]
    }
  }
}
```

### Codex (`config.toml`)

```toml
[mcp_servers.codegraph]
command = "node"
args = ["/absolute/path/to/codegraph-mcp/dist/cli/index.js", "mcp", "--root", "/absolute/path/to/your/repos"]
```

## CLI Usage

```bash
# Analyze a repository and print formatted JSON
node dist/cli/index.js analyze /path/to/repo --pretty

# Analyze a specific diff range without co-change mining
node dist/cli/index.js analyze /path/to/repo --diff main..HEAD --no-cochange

# Start the stdio MCP server
node dist/cli/index.js mcp --root /path/to/your/repos
```

## Development & Tests

```bash
npm run typecheck
npm run lint
npm run build
npm run test:coverage
```

Tests cover AST extraction, rationale comments, module resolution, graph construction, cycle detection, co-change mining, path/diff security guards, an in-memory MCP server test across all 6 tools, and a real spawned `stdio` MCP subprocess integration test.

## Limitations

- Supports TypeScript and JavaScript (`.ts`, `.tsx`, `.js`, `.jsx`) via extensible `LanguagePlugin` registration.
- Test coverage mapping uses structural filename matching rather than runtime instrumentation.
- Native `tree-sitter` bindings require `node-gyp` compilation during install.

## License

MIT

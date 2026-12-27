# gitgraph-mcp

Deterministic TypeScript and JavaScript code intelligence exposed through a CLI and a read-only Model Context Protocol (MCP) server.

AI coding agents often edit files without knowing which modules depend on them, whether a circular dependency already exists, which files change together historically, or which impacted files lack test coverage. `gitgraph-mcp` computes those answers statically using Tree-sitter and git history, with zero LLM calls and strict input boundaries.

## Architecture

```mermaid
flowchart LR
  Agent["AI Coding Agent (MCP Client)"] -->|"JSON-RPC stdio"| Server["MCP Server (src/mcp/server.ts)"]
  CLI["CLI (gitgraph-mcp analyze)"] --> Security["Validation & Path Sandbox (src/mcp/security.ts)"]
  Server --> Security
  Security --> Core["Headless Analyzer (src/core/analyze.ts)"]
  Core --> Parser["Tree-sitter AST Plugins (TS/JS)"]
  Core --> Graph["Graph, Cycles, Coverage, Co-change"]
  Core --> Git["Git Diff & History (simple-git)"]
  Graph --> Out["Bounded JSON Output"]
  Git --> Out
  Parser --> Out
```

## MCP Tools

All 6 tools are annotated with `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, and `openWorldHint: false`.

| Tool | Purpose | Key Inputs |
| --- | --- | --- |
| `analyze_blast_radius` | Reverse-dependency BFS impact radius for a git diff range or uncommitted changes, plus forgotten co-change files. | `repoPath`, `diffRange?`, `confidenceFilter?`, `exclude?`, `maxAffectedFiles?` |
| `detect_dependency_cycles` | Iterative three-color DFS cycle detection across TS/JS imports. | `repoPath`, `directoryPrefix?`, `exclude?`, `maxCycles?` |
| `get_co_change_coupling` | Temporal coupling mined from git commit history (filters mass-format commits). | `repoPath`, `filePath?`, `maxCommits?`, `minConfidence?`, `minCoCommits?`, `maxResults?` |
| `find_untested_impacted_files` | Internal files without a matched test file inside the blast radius (or full repo with `includeUnchanged: true`). | `repoPath`, `diffRange?`, `exclude?`, `includeUnchanged?`, `maxResults?` |
| `get_diff_narrative` | Commit metadata, file-to-commit mapping, and AST-extracted rationale comments (`WHY:`, `NOTE:`, `TODO:`, JSDoc). | `repoPath`, `diffRange?`, `exclude?`, `maxCommits?` |
| `get_file_context` | Single-file AST summary: functions, classes, imports, dependents, test coverage, rationales, and co-change links. | `repoPath`, `filePath`, `exclude?`, `includeCoChange?` |

## Security & Reliability

- **Read-only by design:** No tool writes files, modifies git state, or executes arbitrary commands.
- **Root sandboxing:** Pass `--root <dir>` (or set `GITGRAPH_ALLOWED_ROOT`) to restrict every `repoPath` to a single directory tree. Paths are resolved with `realpath`, blocking `../` traversal and symlink escapes.
- **Git option-injection guards:** Every `diffRange` is validated against an allowlist regex, rejects leading `-`, whitespace, control characters, and malformed reflog expressions, and is always passed before `--` to `git diff` and `git log`.
- **Strict schemas:** Tool inputs use Zod `.strict()` schemas to reject unexpected properties.
- **Safe error boundaries:** Unexpected internal exceptions return a generic error message with no stack traces or host paths.
- **Untrusted data framing:** Commit messages, author names, and extracted code comments are marked as untrusted repository data in server instructions and tool responses.
- **Bounded outputs:** Result arrays are capped by default with explicit `truncated` flags to protect context windows.

## Requirements

- Node.js `>= 20`
- C/C++ build toolchain for native `tree-sitter` bindings (`node-gyp`) during `npm install`

## Setup

```bash
npm install
npm run build
```

## MCP Client Configuration

### Claude Code / Cursor (`.mcp.json`)

```json
{
  "mcpServers": {
    "gitgraph-mcp": {
      "command": "node",
      "args": [
        "/absolute/path/to/gitgraph-mcp/dist/cli/index.js",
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
[mcp_servers.gitgraph]
command = "node"
args = ["/absolute/path/to/gitgraph-mcp/dist/cli/index.js", "mcp", "--root", "/absolute/path/to/your/repos"]
```

## CLI Usage

```bash
# Analyze a repository and emit JSON to stdout
node dist/cli/index.js analyze /path/to/repo --pretty

# Analyze a specific git diff range without co-change mining
node dist/cli/index.js analyze /path/to/repo --diff main..HEAD --no-cochange

# Start the stdio MCP server directly
node dist/cli/index.js mcp --root /path/to/your/repos
```

## Development

```bash
npm run typecheck
npm run lint
npm run build
npm run test:coverage
```

## Limitations

- Supports TypeScript and JavaScript (`.ts`, `.tsx`, `.js`, `.jsx`) via extensible `LanguagePlugin` registration.
- Test coverage mapping uses structural filename matching rather than runtime instrumentation.
- Requires native `tree-sitter` compilation via `node-gyp`.

## License

MIT

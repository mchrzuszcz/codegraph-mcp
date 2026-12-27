import { program } from "commander";
import { analyzeRepository } from "../core/analyze.js";
import {
  formatSafeError,
  resolveAllowedRepoPath,
  validateDiffRange,
  validateExcludePatterns,
} from "../mcp/security.js";
import { startStdioServer } from "../mcp/server.js";

program
  .name("codegraph-mcp")
  .version("0.1.0")
  .description(
    "Deterministic TypeScript/JavaScript dependency graph, blast radius, and git impact analysis (CLI + read-only MCP server).",
  );

program
  .command("mcp")
  .description("Start the read-only MCP server over stdio transport.")
  .option(
    "--root <dir>",
    "Restrict all MCP tool repository paths to this root directory (falls back to CODEGRAPH_ALLOWED_ROOT).",
  )
  .action(async (options: { root?: string }) => {
    try {
      const allowedRoot = options.root ?? process.env.CODEGRAPH_ALLOWED_ROOT;
      await startStdioServer({ allowedRoot });
    } catch (err) {
      console.error("Error:", formatSafeError(err));
      process.exit(1);
    }
  });

program
  .command("analyze")
  .description("Analyze a TypeScript/JavaScript repository and print JSON to stdout.")
  .argument("<path>", "Path to repository root directory.")
  .option(
    "--diff <range>",
    "Git diff range (for example main..HEAD, HEAD~3..HEAD).",
  )
  .option(
    "--exclude <dirs...>",
    "Relative directories to exclude from analysis.",
  )
  .option(
    "--confidence-filter <mode>",
    "Edge confidence filter for blast radius: extracted|all",
    "all",
  )
  .option("--no-coverage", "Disable structural test coverage mapping.")
  .option("--no-cochange", "Disable co-change temporal coupling mining.")
  .option("--pretty", "Pretty-print JSON output.")
  .action(
    async (
      targetPath: string,
      options: {
        diff?: string;
        exclude?: string[];
        confidenceFilter: string;
        coverage: boolean;
        cochange: boolean;
        pretty?: boolean;
      },
    ) => {
      try {
        const repoRoot = resolveAllowedRepoPath(targetPath);
        const diff =
          options.diff !== undefined
            ? validateDiffRange(options.diff)
            : undefined;
        const exclude = options.exclude
          ? validateExcludePatterns(options.exclude)
          : undefined;

        if (
          options.confidenceFilter !== "all" &&
          options.confidenceFilter !== "extracted"
        ) {
          console.error(
            "Error: --confidence-filter must be either 'all' or 'extracted'.",
          );
          process.exit(1);
        }

        const report = await analyzeRepository(repoRoot, {
          diff,
          exclude,
          confidenceFilter: options.confidenceFilter,
          includeCoverage: options.coverage,
          includeCoChange: options.cochange,
          includeDiff: true,
        });

        process.stdout.write(
          JSON.stringify(report, null, options.pretty ? 2 : 0) + "\n",
        );
      } catch (err) {
        console.error("Error:", formatSafeError(err));
        process.exit(1);
      }
    },
  );

program.parseAsync().catch((err: unknown) => {
  console.error("Error:", formatSafeError(err));
  process.exit(1);
});

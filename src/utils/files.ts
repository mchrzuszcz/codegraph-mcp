import { glob } from 'glob';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { getSupportedExtensions } from '../parser/registry.js';

/**
 * Parse .gitignore file and return an array of glob ignore patterns.
 * Per D-10: Respect .gitignore patterns for additional exclusions.
 */
function readGitignorePatterns(repoRoot: string): string[] {
  const gitignorePath = path.join(repoRoot, '.gitignore');
  if (!fs.existsSync(gitignorePath)) return [];

  const content = fs.readFileSync(gitignorePath, 'utf-8');
  return content
    .split('\n')
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('#'))
    .map(pattern => {
      // Convert .gitignore patterns to glob ignore patterns
      // If pattern ends with /, it's a directory -- add ** suffix
      if (pattern.endsWith('/')) return `**/${pattern}**`;
      // If pattern doesn't contain /, it could match anywhere
      if (!pattern.includes('/')) return `**/${pattern}`;
      // Otherwise use as-is
      return pattern;
    });
}

export async function discoverFiles(repoRoot: string, excludePatterns: string[] = []): Promise<string[]> {
  const gitignorePatterns = readGitignorePatterns(repoRoot);
  const userExcludes = excludePatterns.map(p => `**/${p}/**`);

  // Build glob pattern from registered language plugins
  const exts = getSupportedExtensions().map(e => e.slice(1)); // strip leading dots
  const pattern = exts.length === 1 ? `**/*.${exts[0]}` : `**/*.{${exts.join(',')}}`;

  return glob(pattern, {
    cwd: repoRoot,
    ignore: [
      '**/node_modules/**',
      '**/dist/**',
      '**/build/**',
      '**/.git/**',
      '**/coverage/**',
      '**/*.d.ts',
      ...gitignorePatterns,
      ...userExcludes,
    ],
    absolute: false,
    dot: false,
  });
}

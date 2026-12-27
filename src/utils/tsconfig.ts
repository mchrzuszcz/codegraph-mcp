import * as fs from 'node:fs';
import * as path from 'node:path';

export function readTsconfigPaths(repoRoot: string): Map<string, string> {
  const aliases = new Map<string, string>();
  const tsconfigPath = path.join(repoRoot, 'tsconfig.json');

  if (!fs.existsSync(tsconfigPath)) return aliases;

  try {
    const raw = fs.readFileSync(tsconfigPath, 'utf-8');
    // Strip JSONC comments (tsconfig allows // and /* */ comments)
    const stripped = raw.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    const config = JSON.parse(stripped);

    const paths = config?.compilerOptions?.paths;
    const baseUrl = config?.compilerOptions?.baseUrl ?? '.';

    if (paths) {
      for (const [alias, targets] of Object.entries(paths)) {
        if (Array.isArray(targets) && typeof targets[0] === 'string') {
          const resolved = path.join(baseUrl, targets[0]);
          aliases.set(alias, resolved);
        }
      }
    }
  } catch {
    // tsconfig parse failure -- continue without aliases
  }

  return aliases;
}

import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { readTsconfigPaths } from '../../src/utils/tsconfig.js';

const FIXTURES = path.resolve(import.meta.dirname, '..', 'fixtures', 'sample-project');

describe('readTsconfigPaths', () => {
  it('returns @/* -> src/* mapping from fixture', () => {
    const aliases = readTsconfigPaths(FIXTURES);
    expect(aliases.get('@/*')).toBe('src/*');
  });

  it('returns @lib/* -> lib/* mapping from fixture', () => {
    const aliases = readTsconfigPaths(FIXTURES);
    expect(aliases.get('@lib/*')).toBe('lib/*');
  });

  it('returns empty Map when no tsconfig.json exists', () => {
    const aliases = readTsconfigPaths('/tmp/nonexistent-dir-codegraph-test');
    expect(aliases.size).toBe(0);
  });

  it('handles tsconfig with // comments', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codegraph-test-'));
    const tsconfigContent = `{
  // This is a comment
  "compilerOptions": {
    "baseUrl": ".",
    "paths": {
      "@app/*": ["app/*"] // inline comment
    }
  }
}`;
    fs.writeFileSync(path.join(tmpDir, 'tsconfig.json'), tsconfigContent);
    try {
      const aliases = readTsconfigPaths(tmpDir);
      expect(aliases.get('@app/*')).toBe('app/*');
    } finally {
      fs.rmSync(tmpDir, { recursive: true });
    }
  });
});

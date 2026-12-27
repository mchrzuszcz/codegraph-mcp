import { describe, it, expect } from "vitest";
import * as path from "node:path";
import { resolveImport } from "../../src/parser/resolver.js";

const FIXTURE_ROOT = path.resolve(__dirname, "../fixtures/sample-project");

describe("resolveImport", () => {
  const emptyMap = new Map<string, string>();

  it("resolves relative import to actual file with extension probing", () => {
    const importerDir = path.join(FIXTURE_ROOT, "src");
    const result = resolveImport(
      "./utils",
      importerDir,
      FIXTURE_ROOT,
      emptyMap,
    );
    expect(result.isExternal).toBe(false);
    expect(result.resolved).toBe("src/utils.ts");
  });

  it("resolves relative import with .tsx extension", () => {
    const importerDir = path.join(FIXTURE_ROOT, "src");
    const result = resolveImport(
      "./components/Button",
      importerDir,
      FIXTURE_ROOT,
      emptyMap,
    );
    expect(result.isExternal).toBe(false);
    expect(result.resolved).toBe("src/components/Button.tsx");
  });

  it("marks bare specifier as external", () => {
    const importerDir = path.join(FIXTURE_ROOT, "src");
    const result = resolveImport("lodash", importerDir, FIXTURE_ROOT, emptyMap);
    expect(result.isExternal).toBe(true);
    expect(result.resolved).toBe("lodash");
  });

  it("resolves path alias to actual file", () => {
    const aliasMap = new Map<string, string>([["@/*", "src/*"]]);
    const importerDir = path.join(FIXTURE_ROOT, "src");
    const result = resolveImport(
      "@/components/Button",
      importerDir,
      FIXTURE_ROOT,
      aliasMap,
    );
    expect(result.isExternal).toBe(false);
    expect(result.resolved).toBe("src/components/Button.tsx");
  });

  it("treats scoped packages as external, not path aliases", () => {
    const aliasMap = new Map<string, string>([["@/*", "src/*"]]);
    const importerDir = path.join(FIXTURE_ROOT, "src");
    const result = resolveImport(
      "@types/node",
      importerDir,
      FIXTURE_ROOT,
      aliasMap,
    );
    // @types/node should not match @/* alias because the prefix is @/ not @types
    expect(result.isExternal).toBe(true);
  });

  it("resolves directory import to index file", () => {
    // Create a temporary scenario: import a directory that has index.ts
    // We'll use the fixture root's src directory since it has index.ts
    const importerDir = FIXTURE_ROOT;
    const result = resolveImport("./src", importerDir, FIXTURE_ROOT, emptyMap);
    expect(result.isExternal).toBe(false);
    expect(result.resolved).toBe("src/index.ts");
  });

  it("returns external fallback for unresolvable relative import", () => {
    const importerDir = path.join(FIXTURE_ROOT, "src");
    const result = resolveImport(
      "./nonexistent",
      importerDir,
      FIXTURE_ROOT,
      emptyMap,
    );
    expect(result.isExternal).toBe(true);
  });

  it("rewrites ESM .js imports to .ts when source is TypeScript", () => {
    // TS source files use `import './foo.js'` but the real file is foo.ts.
    const importerDir = path.join(FIXTURE_ROOT, "src");
    const result = resolveImport(
      "./utils.js",
      importerDir,
      FIXTURE_ROOT,
      emptyMap,
    );
    expect(result.isExternal).toBe(false);
    expect(result.resolved).toBe("src/utils.ts");
    expect(result.method).toBe("direct");
  });

  it("rewrites ESM .jsx imports to .tsx", () => {
    const importerDir = path.join(FIXTURE_ROOT, "src");
    const result = resolveImport(
      "./components/Button.jsx",
      importerDir,
      FIXTURE_ROOT,
      emptyMap,
    );
    expect(result.isExternal).toBe(false);
    expect(result.resolved).toBe("src/components/Button.tsx");
  });

  it("tags direct file resolution with method=direct", () => {
    const importerDir = path.join(FIXTURE_ROOT, "src");
    const result = resolveImport(
      "./utils",
      importerDir,
      FIXTURE_ROOT,
      emptyMap,
    );
    expect(result.method).toBe("direct");
  });

  it("tags barrel index.ts with export-from content as method=barrel", () => {
    const importerDir = path.join(FIXTURE_ROOT, "src");
    const result = resolveImport(
      "./barrel",
      importerDir,
      FIXTURE_ROOT,
      emptyMap,
    );
    expect(result.isExternal).toBe(false);
    expect(result.resolved).toBe("src/barrel/index.ts");
    expect(result.method).toBe("barrel");
  });

  it("tags directory-resolved index file as method=barrel even if non-export-only", () => {
    // src/index.ts exists and resolves via directory import. Even though its
    // content is not pure re-exports, the /index fallback path always tags
    // as barrel because that resolution type is structurally a barrel.
    const result = resolveImport("./src", FIXTURE_ROOT, FIXTURE_ROOT, emptyMap);
    expect(result.resolved).toBe("src/index.ts");
    expect(result.method).toBe("barrel");
  });

  it("tags failed relative resolution as method=failed", () => {
    const importerDir = path.join(FIXTURE_ROOT, "src");
    const result = resolveImport(
      "./nonexistent",
      importerDir,
      FIXTURE_ROOT,
      emptyMap,
    );
    expect(result.method).toBe("failed");
  });

  it("tags external package as method=direct", () => {
    const importerDir = path.join(FIXTURE_ROOT, "src");
    const result = resolveImport("lodash", importerDir, FIXTURE_ROOT, emptyMap);
    expect(result.method).toBe("direct");
  });
});

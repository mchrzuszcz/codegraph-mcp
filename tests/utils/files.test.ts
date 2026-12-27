import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { discoverFiles } from "../../src/utils/files.js";

const FIXTURES = path.resolve(
  import.meta.dirname,
  "..",
  "fixtures",
  "sample-project",
);

describe("discoverFiles", () => {
  it("finds .ts, .tsx, .js, .jsx files in fixture project", async () => {
    const files = await discoverFiles(FIXTURES);
    expect(files).toContain("src/index.ts");
    expect(files).toContain("src/utils.ts");
    expect(files).toContain("src/components/Button.tsx");
    expect(files).toContain("lib/helper.js");
  });

  it("returns exactly 5 files for the fixture project", async () => {
    const files = await discoverFiles(FIXTURES);
    expect(files).toHaveLength(5);
  });

  it("does not return .d.ts files", async () => {
    // Create a temp .d.ts file
    const dtsPath = path.join(FIXTURES, "src", "types.d.ts");
    fs.writeFileSync(dtsPath, "export declare const x: string;");
    try {
      const files = await discoverFiles(FIXTURES);
      expect(files.some((f) => f.endsWith(".d.ts"))).toBe(false);
    } finally {
      fs.unlinkSync(dtsPath);
    }
  });

  it("respects .gitignore patterns (D-10) - excludes generated/ directory", async () => {
    const generatedDir = path.join(FIXTURES, "generated");
    const generatedFile = path.join(generatedDir, "output.ts");
    fs.mkdirSync(generatedDir, { recursive: true });
    fs.writeFileSync(generatedFile, "export const generated = true;");
    try {
      const files = await discoverFiles(FIXTURES);
      expect(files.some((f) => f.includes("generated/"))).toBe(false);
    } finally {
      fs.unlinkSync(generatedFile);
      fs.rmdirSync(generatedDir);
    }
  });

  it("respects .gitignore patterns (D-10) - excludes *.generated.ts files", async () => {
    const genFile = path.join(FIXTURES, "src", "api.generated.ts");
    fs.writeFileSync(genFile, "export const api = true;");
    try {
      const files = await discoverFiles(FIXTURES);
      expect(files.some((f) => f.endsWith(".generated.ts"))).toBe(false);
    } finally {
      fs.unlinkSync(genFile);
    }
  });
});

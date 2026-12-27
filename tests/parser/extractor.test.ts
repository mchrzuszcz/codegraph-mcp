import { describe, it, expect } from "vitest";
import * as path from "node:path";
import { parseFile } from "../../src/parser/tree-sitter.js";
import {
  extractImports,
  extractRequires,
  extractFunctions,
  extractClasses,
  extractFileData,
} from "../../src/parser/extractor.js";

const FIXTURE_ROOT = path.resolve(__dirname, "../fixtures/sample-project");

describe("extractImports", () => {
  it("extracts ES import specifiers from TypeScript", () => {
    const code = `
import { foo } from './foo';
import bar from 'lodash';
import * as utils from '../utils';
`;
    const tree = parseFile(code, "typescript");
    const imports = extractImports(tree.rootNode);
    const specs = imports.map((i) => i.spec);
    expect(specs).toContain("./foo");
    expect(specs).toContain("lodash");
    expect(specs).toContain("../utils");
    expect(imports).toHaveLength(3);
    expect(imports.every((i) => i.confidence === "extracted")).toBe(true);
  });

  it("extracts re-export source as dependency", () => {
    const code = `
export { z } from './bar';
export { default as something } from './reexport';
`;
    const tree = parseFile(code, "typescript");
    const imports = extractImports(tree.rootNode);
    const specs = imports.map((i) => i.spec);
    expect(specs).toContain("./bar");
    expect(specs).toContain("./reexport");
    expect(imports).toHaveLength(2);
  });

  it("tags dynamic import with string literal as extracted", () => {
    const code = `
const mod = await import('./dynamic');
`;
    const tree = parseFile(code, "typescript");
    const imports = extractImports(tree.rootNode);
    expect(imports).toHaveLength(1);
    expect(imports[0].spec).toBe("./dynamic");
    expect(imports[0].confidence).toBe("extracted");
  });

  it("tags dynamic import with template string as ambiguous", () => {
    const code = `
const mod = await import(\`./locales/\${lang}.js\`);
`;
    const tree = parseFile(code, "typescript");
    const imports = extractImports(tree.rootNode);
    expect(imports).toHaveLength(1);
    expect(imports[0].confidence).toBe("ambiguous");
  });
});

describe("extractRequires", () => {
  it("extracts CommonJS require calls from JavaScript", () => {
    const code = `
const a = require('./baz');
const b = require('lodash');
`;
    const tree = parseFile(code, "javascript");
    const requires = extractRequires(tree.rootNode);
    const specs = requires.map((r) => r.spec);
    expect(specs).toContain("./baz");
    expect(specs).toContain("lodash");
    expect(requires).toHaveLength(2);
    expect(requires.every((r) => r.confidence === "extracted")).toBe(true);
  });
});

describe("extractFunctions", () => {
  it("extracts function declarations", () => {
    const code = `
function foo() {
  return 42;
}

function bar(x: number): number {
  return x * 2;
}
`;
    const tree = parseFile(code, "typescript");
    const fns = extractFunctions(tree.rootNode);
    const names = fns.map((f) => f.name);
    expect(names).toContain("foo");
    expect(names).toContain("bar");
    expect(fns).toHaveLength(2);
  });

  it("extracts arrow functions assigned to const", () => {
    const code = `
const greet = () => {
  return 'hello';
};

const add = (a: number, b: number) => a + b;
`;
    const tree = parseFile(code, "typescript");
    const fns = extractFunctions(tree.rootNode);
    const names = fns.map((f) => f.name);
    expect(names).toContain("greet");
    expect(names).toContain("add");
    expect(fns).toHaveLength(2);
  });

  it("includes line ranges for functions", () => {
    const code = `function myFunc() {
  const x = 1;
  return x;
}`;
    const tree = parseFile(code, "typescript");
    const fns = extractFunctions(tree.rootNode);
    expect(fns[0].name).toBe("myFunc");
    expect(fns[0].line).toBe(1);
    expect(fns[0].endLine).toBe(4);
  });
});

describe("extractClasses", () => {
  it("extracts class declarations", () => {
    const code = `
class Foo {
  bar() {}
}

class Baz extends Foo {
  qux() {}
}
`;
    const tree = parseFile(code, "typescript");
    const classes = extractClasses(tree.rootNode);
    const names = classes.map((c) => c.name);
    expect(names).toContain("Foo");
    expect(names).toContain("Baz");
    expect(classes).toHaveLength(2);
  });
});

describe("extractFileData", () => {
  it("extracts complete data from TypeScript fixture (utils.ts)", () => {
    const result = extractFileData(
      path.join(FIXTURE_ROOT, "src/utils.ts"),
      FIXTURE_ROOT,
    );
    expect(result.filePath).toBe("src/utils.ts");
    const fnNames = result.functions.map((f) => f.name);
    expect(fnNames).toContain("formatName");
    expect(fnNames).toContain("parseInput");
    expect(result.imports).toHaveLength(0);
  });

  it("extracts complete data from TSX fixture (Button.tsx)", () => {
    const result = extractFileData(
      path.join(FIXTURE_ROOT, "src/components/Button.tsx"),
      FIXTURE_ROOT,
    );
    expect(result.filePath).toBe("src/components/Button.tsx");
    const fnNames = result.functions.map((f) => f.name);
    expect(fnNames).toContain("Button");
    const classNames = result.classes.map((c) => c.name);
    expect(classNames).toContain("ButtonGroup");
    expect(result.imports.map((i) => i.spec)).toContain("react");
  });

  it("extracts complete data from JS fixture (helper.js)", () => {
    const result = extractFileData(
      path.join(FIXTURE_ROOT, "lib/helper.js"),
      FIXTURE_ROOT,
    );
    expect(result.filePath).toBe("lib/helper.js");
    const fnNames = result.functions.map((f) => f.name);
    expect(fnNames).toContain("helperFn");
    expect(result.imports.map((i) => i.spec)).toContain("./other");
  });
});

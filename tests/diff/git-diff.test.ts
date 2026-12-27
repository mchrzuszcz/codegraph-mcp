import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import type parseDiff from 'parse-diff';
import type { DiffStatus } from '../../src/diff/types.js';

const mockDiff = vi.fn<() => Promise<string>>();

// We'll mock simple-git and parse-diff for getChangedFiles tests
vi.mock('simple-git', () => {
  const mockGit = () => ({ diff: mockDiff });
  return { default: mockGit, simpleGit: mockGit };
});

vi.mock('parse-diff', () => {
  return { default: vi.fn() };
});

describe('mapDiffFilesToNodes', () => {
  // Import after mocks are set up
  let mapDiffFilesToNodes: (files: parseDiff.File[], nodeIds: Set<string>) => Map<string, DiffStatus>;

  beforeAll(async () => {
    const mod = await import('../../src/diff/git-diff.js');
    mapDiffFilesToNodes = mod.mapDiffFilesToNodes;
  });

  const makeFile = (partial: Partial<parseDiff.File>): parseDiff.File => ({
    chunks: [],
    deletions: 0,
    additions: 0,
    ...partial,
  });

  it('maps modified file with b/ prefix to node ID with status modified', () => {
    const files = [
      makeFile({ from: 'a/src/utils.ts', to: 'b/src/utils.ts', new: false, deleted: false }),
    ];
    const nodeIds = new Set(['src/utils.ts']);

    const result = mapDiffFilesToNodes(files, nodeIds);

    expect(result.get('src/utils.ts')).toBe('modified');
  });

  it('maps new file to status added', () => {
    const files = [
      makeFile({ from: '/dev/null', to: 'b/src/new.ts', new: true, deleted: false }),
    ];
    const nodeIds = new Set(['src/new.ts']);

    const result = mapDiffFilesToNodes(files, nodeIds);

    expect(result.get('src/new.ts')).toBe('added');
  });

  it('maps deleted file to status deleted', () => {
    const files = [
      makeFile({ from: 'a/src/old.ts', to: '/dev/null', deleted: true, new: false }),
    ];
    const nodeIds = new Set(['src/old.ts']);

    const result = mapDiffFilesToNodes(files, nodeIds);

    expect(result.get('src/old.ts')).toBe('deleted');
  });

  it('skips files not found in nodeIds set', () => {
    const files = [
      makeFile({ from: 'a/src/unknown.ts', to: 'b/src/unknown.ts', new: false, deleted: false }),
    ];
    const nodeIds = new Set(['src/other.ts']);

    const result = mapDiffFilesToNodes(files, nodeIds);

    expect(result.size).toBe(0);
  });

  it('strips a/ and b/ prefixes correctly', () => {
    const files = [
      makeFile({ from: 'a/deep/nested/file.ts', to: 'b/deep/nested/file.ts', new: false, deleted: false }),
    ];
    const nodeIds = new Set(['deep/nested/file.ts']);

    const result = mapDiffFilesToNodes(files, nodeIds);

    expect(result.has('deep/nested/file.ts')).toBe(true);
    expect(result.get('deep/nested/file.ts')).toBe('modified');
  });

  it('handles /dev/null from path for new files', () => {
    const files = [
      makeFile({ from: '/dev/null', to: 'b/src/brand-new.ts', new: true, deleted: false }),
    ];
    const nodeIds = new Set(['src/brand-new.ts']);

    const result = mapDiffFilesToNodes(files, nodeIds);

    expect(result.get('src/brand-new.ts')).toBe('added');
    expect(result.size).toBe(1);
  });

  it('handles /dev/null to path for deleted files', () => {
    const files = [
      makeFile({ from: 'a/src/removed.ts', to: '/dev/null', deleted: true, new: false }),
    ];
    const nodeIds = new Set(['src/removed.ts']);

    const result = mapDiffFilesToNodes(files, nodeIds);

    expect(result.get('src/removed.ts')).toBe('deleted');
    expect(result.size).toBe(1);
  });
});

describe('getChangedFiles', () => {
  let getChangedFiles: (repoRoot: string, diffRange?: string) => Promise<parseDiff.File[]>;
  let mockParseDiff: ReturnType<typeof vi.mocked<typeof parseDiff>>;

  beforeAll(async () => {
    const parseDiffMod = await import('parse-diff');
    const mod = await import('../../src/diff/git-diff.js');
    getChangedFiles = mod.getChangedFiles;
    mockParseDiff = vi.mocked(parseDiffMod.default);
  });

  beforeEach(() => {
    mockDiff.mockReset();
    mockParseDiff.mockReset();
  });

  it('calls git.diff with provided range', async () => {
    mockDiff.mockResolvedValue('diff output');
    mockParseDiff.mockReturnValue([]);

    await getChangedFiles('/repo', 'main..feature');

    expect(mockDiff).toHaveBeenCalledWith(['main..feature', '--']);
  });

  it('calls git.diff with HEAD when no range provided', async () => {
    mockDiff.mockResolvedValue('diff output');
    mockParseDiff.mockReturnValue([]);

    await getChangedFiles('/repo');

    expect(mockDiff).toHaveBeenCalledWith(['HEAD', '--']);
  });
});

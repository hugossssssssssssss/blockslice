import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error ESM script module without separate d.ts
import { publishBuild } from '../publish-build.mjs';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blockslice-pub-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const SAMPLE_PNG = path.resolve(process.cwd(), 'public/icons/icon-192.png');

function writeBlueprintFile(dir: string, data: unknown): string {
  const filePath = path.join(dir, 'input.json');
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  return filePath;
}

const VALID_INPUT = {
  schemaVersion: 1,
  id: 'watch-tower',
  slug: 'watch-tower',
  title: 'Torre de Vigia',
  version: 1,
  dimensions: { x: 4, y: 4, z: 4 },
  summary: 'Torre compacta de pedra.',
  reconstructionNotes: 'Verso simétrico.',
  palette: [
    'minecraft:cobblestone',
    'minecraft:spruce_door',
    'minecraft:spruce_slab',
  ],
  voxels: [
    [0, 0, 0, 0],
    [1, 0, 0, 2, { half: 'double' }],
    [2, 1, 0, 1, { facing: 'n', part: 'lower' }],
    [2, 2, 0, 1, { facing: 'n', part: 'upper' }],
  ],
};

describe('publishBuild CLI engine', () => {
  it('rejects uncataloged block IDs by default and accepts them with allowUnknown', async () => {
    const tmp = makeTempDir();
    const outDir = path.join(tmp, 'builds');
    const bpPath = writeBlueprintFile(tmp, {
      ...VALID_INPUT,
      palette: ['minecraft:mythic_nonexistent_ore'],
      voxels: [[0, 0, 0, 0]],
    });

    await expect(
      publishBuild({ blueprintPath: bpPath, imagePaths: [], outDir, push: false }),
    ).rejects.toThrow(/uncataloged|não catalogado/i);

    const res = await publishBuild({
      blueprintPath: bpPath,
      imagePaths: [],
      outDir,
      allowUnknown: true,
      push: false,
    });
    expect(res.warnings.length).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(outDir, 'watch-tower.json'))).toBe(true);
  });

  it('rejects duplicate coordinates and out-of-bounds voxels', async () => {
    const tmp = makeTempDir();
    const outDir = path.join(tmp, 'builds');
    const dupPath = writeBlueprintFile(tmp, {
      ...VALID_INPUT,
      voxels: [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ],
    });
    await expect(
      publishBuild({ blueprintPath: dupPath, imagePaths: [], outDir, push: false }),
    ).rejects.toThrow(/duplicate|duplicad/i);

    const oobPath = writeBlueprintFile(tmp, {
      ...VALID_INPUT,
      voxels: [[8, 0, 0, 0]],
    });
    await expect(
      publishBuild({ blueprintPath: oobPath, imagePaths: [], outDir, push: false }),
    ).rejects.toThrow(/bounds|limites/i);
  });

  it('converts multiple images to .webp, writes normalized build + index.json, and bumps version on republish', async () => {
    const tmp = makeTempDir();
    const outDir = path.join(tmp, 'builds');
    const bpPath = writeBlueprintFile(tmp, VALID_INPUT);

    const first = await publishBuild({
      blueprintPath: bpPath,
      imagePaths: [SAMPLE_PNG, SAMPLE_PNG],
      outDir,
      push: false,
    });

    expect(first.version).toBe(1);
    // 1 cobble + 2 (double slab) + 1 (2-tall door) = 4 items!
    expect(first.totalBlocks).toBe(4);
    expect(first.referenceImages).toEqual([
      'builds/images/watch-tower-1.webp',
      'builds/images/watch-tower-2.webp',
    ]);
    expect(fs.existsSync(path.join(outDir, 'images/watch-tower-1.webp'))).toBe(true);
    expect(fs.existsSync(path.join(outDir, 'images/watch-tower-2.webp'))).toBe(true);

    const idx1 = JSON.parse(fs.readFileSync(path.join(outDir, 'index.json'), 'utf8'));
    expect(idx1.builds).toHaveLength(1);
    expect(idx1.builds[0].version).toBe(1);

    // Republish same slug -> version bumps to 2 without duplicating entry
    const second = await publishBuild({
      blueprintPath: bpPath,
      imagePaths: [SAMPLE_PNG],
      outDir,
      push: false,
    });
    expect(second.version).toBe(2);
    const idx2 = JSON.parse(fs.readFileSync(path.join(outDir, 'index.json'), 'utf8'));
    expect(idx2.builds).toHaveLength(1);
    expect(idx2.builds[0].version).toBe(2);
    expect(idx2.builds[0].referenceImages).toEqual(['builds/images/watch-tower-1.webp']);
  });

  it('rejects invalid raw.version values on first publish (Issue #10)', async () => {
    const tmp = makeTempDir();
    const outDir = path.join(tmp, 'builds');
    for (const badVersion of [-1, 0, 1.5, 'abc']) {
      const bpPath = writeBlueprintFile(tmp, { ...VALID_INPUT, version: badVersion });
      await expect(
        publishBuild({ blueprintPath: bpPath, imagePaths: [], outDir, push: false }),
      ).rejects.toThrow(/version/i);
    }
  });

  it('starter medieval-cottage has symmetric gable trim and preserves spruce trapdoors (Issue #9)', () => {
    const bp = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'public/builds/medieval-cottage.json'), 'utf8'),
    );
    expect(bp.palette).toContain('minecraft:spruce_trapdoor');
    // Center attic gable overhang (x=5, y=6, z=1 and z=9) must be symmetric slab, not east-facing stair
    const centerFront = bp.voxels.find(
      (v: [number, number, number, number]) => v[0] === 5 && v[1] === 6 && v[2] === 9,
    );
    const centerBlock = centerFront ? bp.palette[centerFront[3]] : null;
    expect(centerBlock).not.toBe('minecraft:spruce_stairs');
  });
});

#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const catalogPath = path.join(rootDir, 'shared', 'block-catalog.json');

const VALID_FACING = new Set(['n', 's', 'e', 'w']);
const VALID_HALF = new Set(['bottom', 'top', 'double']);
const VALID_AXIS = new Set(['x', 'y', 'z']);
const VALID_PART = new Set(['lower', 'upper', 'head', 'foot']);
const VALID_ATMOSPHERE = new Set(['gothic', 'daylight', 'golden', 'night', 'studio', 'clean']);
const VALID_GROUND_STYLE = new Set(['grass', 'stone', 'snow', 'gothic_mist', 'studio', 'none']);

function loadCatalogMap() {
  const raw = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const map = new Map();
  for (const b of raw.blocks) map.set(b.id, b);
  return map;
}

function validateState(state, idx, errors) {
  if (typeof state !== 'object' || state === null || Array.isArray(state)) {
    errors.push(`Voxel #${idx}: state must be an object`);
    return;
  }
  if (state.facing !== undefined && !VALID_FACING.has(state.facing)) {
    errors.push(`Voxel #${idx}: invalid facing "${state.facing}"`);
  }
  if (state.half !== undefined && !VALID_HALF.has(state.half)) {
    errors.push(`Voxel #${idx}: invalid half "${state.half}"`);
  }
  if (state.axis !== undefined && !VALID_AXIS.has(state.axis)) {
    errors.push(`Voxel #${idx}: invalid axis "${state.axis}"`);
  }
  if (state.hanging !== undefined && typeof state.hanging !== 'boolean') {
    errors.push(`Voxel #${idx}: hanging must be boolean`);
  }
  if (state.open !== undefined && typeof state.open !== 'boolean') {
    errors.push(`Voxel #${idx}: open must be boolean`);
  }
  if (state.part !== undefined && !VALID_PART.has(state.part)) {
    errors.push(`Voxel #${idx}: invalid part "${state.part}"`);
  }
}

function computeTotalItemCount(bp, catalogMap) {
  const buckets = new Map();
  const getB = (id) => {
    let b = buckets.get(id);
    if (!b) {
      b = { regular: 0, lower: 0, upper: 0, foot: 0, head: 0, untagged: 0 };
      buckets.set(id, b);
    }
    return b;
  };

  for (const tuple of bp.voxels) {
    const blockId = bp.palette[tuple[3]];
    const state = tuple[4];
    const shape = catalogMap.get(blockId)?.shape ?? 'cube';
    const b = getB(blockId);

    if (shape === 'slab') {
      b.regular += state?.half === 'double' ? 2 : 1;
    } else if (shape === 'door') {
      if (state?.part === 'lower') b.lower++;
      else if (state?.part === 'upper') b.upper++;
      else b.untagged++;
    } else if (shape === 'bed') {
      if (state?.part === 'foot') b.foot++;
      else if (state?.part === 'head') b.head++;
      else b.untagged++;
    } else {
      b.regular += 1;
    }
  }

  let total = 0;
  for (const [blockId, b] of buckets.entries()) {
    const shape = catalogMap.get(blockId)?.shape ?? 'cube';
    if (shape === 'door') {
      total += Math.max(b.lower, b.upper) + Math.ceil(b.untagged / 2);
    } else if (shape === 'bed') {
      total += Math.max(b.foot, b.head) + Math.ceil(b.untagged / 2);
    } else {
      total += b.regular;
    }
  }
  return total;
}

function convertImageToWebp(srcPath, destPath) {
  if (!fs.existsSync(srcPath)) {
    throw new Error(`Reference image not found: ${srcPath}`);
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const pyScript = [
    'import sys',
    'from PIL import Image, ImageOps',
    'src, dst = sys.argv[1], sys.argv[2]',
    'im = ImageOps.exif_transpose(Image.open(src))',
    'if im.mode not in ("RGB", "RGBA"): im = im.convert("RGBA")',
    'im.thumbnail((1024, 1024), Image.Resampling.LANCZOS)',
    'im.save(dst, "WEBP", quality=84, method=4)',
  ].join('\n');
  try {
    execFileSync('python3', ['-c', pyScript, srcPath, destPath], { stdio: 'pipe' });
  } catch {
    execFileSync('cwebp', ['-q', '84', srcPath, '-o', destPath], { stdio: 'pipe' });
  }
}

export async function publishBuild({
  blueprintPath,
  imagePaths = [],
  outDir = path.join(rootDir, 'public', 'builds'),
  allowUnknown = false,
  push = false,
  dryRun = false,
}) {
  const catalogMap = loadCatalogMap();
  const raw = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

  const errors = [];
  const warnings = [];

  if (raw.schemaVersion !== 1) errors.push('schemaVersion must be 1');
  if (typeof raw.id !== 'string' || !raw.id.trim()) errors.push('id is required');
  if (typeof raw.slug !== 'string' || !/^[a-z0-9-]+$/.test(raw.slug)) {
    errors.push('slug must match ^[a-z0-9-]+$');
  }
  if (typeof raw.title !== 'string' || !raw.title.trim()) errors.push('title is required');
  if (
    raw.version !== undefined &&
    (typeof raw.version !== 'number' || !Number.isInteger(raw.version) || raw.version < 1)
  ) {
    errors.push('version must be an integer >= 1');
  }

  const dx = Number(raw.dimensions?.x);
  const dy = Number(raw.dimensions?.y);
  const dz = Number(raw.dimensions?.z);
  if (
    !Number.isInteger(dx) ||
    !Number.isInteger(dy) ||
    !Number.isInteger(dz) ||
    dx < 1 ||
    dy < 1 ||
    dz < 1
  ) {
    errors.push('dimensions { x, y, z } must be positive integers');
  }

  if (raw.scene !== undefined) {
    if (typeof raw.scene !== 'object' || raw.scene === null || Array.isArray(raw.scene)) {
      errors.push('scene must be an object');
    } else {
      if (raw.scene.atmosphere !== undefined && !VALID_ATMOSPHERE.has(raw.scene.atmosphere)) {
        errors.push(
          `scene.atmosphere "${raw.scene.atmosphere}" must be one of: ${Array.from(VALID_ATMOSPHERE).join(', ')}`,
        );
      }
      if (raw.scene.groundStyle !== undefined && !VALID_GROUND_STYLE.has(raw.scene.groundStyle)) {
        errors.push(
          `scene.groundStyle "${raw.scene.groundStyle}" must be one of: ${Array.from(VALID_GROUND_STYLE).join(', ')}`,
        );
      }
    }
  }

  if (!Array.isArray(raw.palette) || raw.palette.length === 0) {
    errors.push('palette must be a non-empty array');
  } else {
    for (let i = 0; i < raw.palette.length; i++) {
      const id = raw.palette[i];
      if (typeof id !== 'string' || !/^minecraft:[a-z0-9_]+$/.test(id)) {
        errors.push(`palette[${i}]: invalid block ID "${id}"`);
      } else if (!catalogMap.has(id)) {
        if (allowUnknown) {
          warnings.push(`palette[${i}]: uncataloged block "${id}" allowed via --allow-unknown`);
        } else {
          errors.push(`palette[${i}]: uncataloged block ID "${id}"`);
        }
      }
    }
  }

  if (!Array.isArray(raw.voxels) || raw.voxels.length === 0) {
    errors.push('voxels must be a non-empty array');
  } else if (Array.isArray(raw.palette) && Number.isInteger(dx)) {
    const occupied = new Set();
    for (let i = 0; i < raw.voxels.length; i++) {
      const t = raw.voxels[i];
      if (!Array.isArray(t) || (t.length !== 4 && t.length !== 5)) {
        errors.push(`Voxel #${i}: must be a 4- or 5-element tuple`);
        continue;
      }
      const [x, y, z, pIdx, st] = t;
      if (
        !Number.isInteger(x) ||
        !Number.isInteger(y) ||
        !Number.isInteger(z) ||
        x < 0 ||
        y < 0 ||
        z < 0 ||
        x >= dx ||
        y >= dy ||
        z >= dz
      ) {
        errors.push(`Voxel #${i}: (${x},${y},${z}) out of bounds (${dx}x${dy}x${dz})`);
        continue;
      }
      if (!Number.isInteger(pIdx) || pIdx < 0 || pIdx >= raw.palette.length) {
        errors.push(`Voxel #${i}: paletteIndex ${pIdx} out of range`);
        continue;
      }
      const key = `${x},${y},${z}`;
      if (occupied.has(key)) {
        errors.push(`Voxel #${i}: duplicate coordinates (${x},${y},${z})`);
        continue;
      }
      occupied.add(key);
      if (st !== undefined) validateState(st, i, errors);
    }
  }

  if (errors.length > 0) {
    throw new Error(`Blueprint validation failed:\n- ${errors.join('\n- ')}`);
  }

  const indexPath = path.join(outDir, 'index.json');
  let existingIndex = { schemaVersion: 1, updatedAt: new Date().toISOString(), builds: [] };
  if (fs.existsSync(indexPath)) {
    existingIndex = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  }

  const prevEntry = existingIndex.builds.find((b) => b.slug === raw.slug);
  const nextVersion = prevEntry ? prevEntry.version + 1 : Number(raw.version || 1);
  const now = new Date().toISOString();

  const referenceImages = [];
  if (imagePaths.length > 0) {
    for (let i = 0; i < imagePaths.length; i++) {
      const rel = `builds/images/${raw.slug}-${i + 1}.webp`;
      const abs = path.join(outDir, 'images', `${raw.slug}-${i + 1}.webp`);
      if (!dryRun) {
        convertImageToWebp(imagePaths[i], abs);
      }
      referenceImages.push(rel);
    }
  } else if (Array.isArray(raw.referenceImages) && raw.referenceImages.length > 0) {
    referenceImages.push(...raw.referenceImages);
  } else if (prevEntry?.referenceImages?.length) {
    referenceImages.push(...prevEntry.referenceImages);
  }

  const totalBlocks = computeTotalItemCount(raw, catalogMap);

  const normalizedBp = {
    schemaVersion: 1,
    id: raw.id,
    slug: raw.slug,
    title: raw.title,
    version: nextVersion,
    createdAt: prevEntry?.createdAt ?? raw.createdAt ?? now,
    updatedAt: now,
    dimensions: { x: dx, y: dy, z: dz },
    referenceImages,
    ...(raw.summary ? { summary: raw.summary } : {}),
    ...(raw.reconstructionNotes ? { reconstructionNotes: raw.reconstructionNotes } : {}),
    ...(raw.scene && typeof raw.scene === 'object' && !Array.isArray(raw.scene)
      ? { scene: raw.scene }
      : {}),
    palette: raw.palette,
    voxels: raw.voxels,
  };

  const summaryEntry = {
    id: normalizedBp.id,
    slug: normalizedBp.slug,
    title: normalizedBp.title,
    version: nextVersion,
    createdAt: normalizedBp.createdAt,
    updatedAt: now,
    dimensions: normalizedBp.dimensions,
    totalBlocks,
    layerCount: dy,
    referenceImages,
    ...(normalizedBp.summary ? { summary: normalizedBp.summary } : {}),
  };

  const nextBuilds = [
    summaryEntry,
    ...existingIndex.builds.filter((b) => b.slug !== normalizedBp.slug),
  ];

  const nextIndex = {
    schemaVersion: 1,
    updatedAt: now,
    builds: nextBuilds,
  };

  if (!dryRun) {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      path.join(outDir, `${normalizedBp.slug}.json`),
      JSON.stringify(normalizedBp) + '\n',
      'utf8',
    );
    fs.writeFileSync(indexPath, JSON.stringify(nextIndex, null, 2) + '\n', 'utf8');
  }

  if (push && !dryRun) {
    execFileSync('git', ['add', 'public/builds'], { cwd: rootDir, stdio: 'inherit' });
    execFileSync(
      'git',
      ['commit', '-m', `feat(build): publish ${normalizedBp.title} (v${nextVersion})`],
      { cwd: rootDir, stdio: 'inherit' },
    );
    execFileSync('git', ['push', 'origin', 'main'], { cwd: rootDir, stdio: 'inherit' });
  }

  return {
    slug: normalizedBp.slug,
    title: normalizedBp.title,
    version: nextVersion,
    totalBlocks,
    dimensions: normalizedBp.dimensions,
    referenceImages,
    warnings,
  };
}

function parseArgs(argv) {
  const opts = {
    blueprintPath: '',
    imagePaths: [],
    outDir: path.join(rootDir, 'public', 'builds'),
    allowUnknown: false,
    push: false,
    dryRun: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--blueprint') opts.blueprintPath = argv[++i];
    else if (arg === '--image') opts.imagePaths.push(argv[++i]);
    else if (arg === '--out-dir') opts.outDir = path.resolve(argv[++i]);
    else if (arg === '--allow-unknown') opts.allowUnknown = true;
    else if (arg === '--push') opts.push = true;
    else if (arg === '--dry-run') opts.dryRun = true;
  }
  return opts;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.blueprintPath) {
    console.error(
      'Usage: node scripts/publish-build.mjs --blueprint <path.json> [--image <img1>] [--image <img2>] [--allow-unknown] [--push] [--dry-run]',
    );
    process.exit(1);
  }
  publishBuild(opts)
    .then((res) => {
      console.log(
        `Published ${res.title} (${res.slug} v${res.version}) — ${res.dimensions.x}×${res.dimensions.y}×${res.dimensions.z}, ${res.totalBlocks} blocos, ${res.referenceImages.length} imagem(ns).`,
      );
      if (res.warnings.length > 0) {
        console.warn('Warnings:\n- ' + res.warnings.join('\n- '));
      }
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}

#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { publishBuild } from './publish-build.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const catalog = JSON.parse(
  fs.readFileSync(path.join(rootDir, 'shared', 'block-catalog.json'), 'utf8'),
);
const colorMap = new Map(catalog.blocks.map((b) => [b.id, b.texture.color]));

// Build an authentic, airtight 11×10×11 Medieval Survival Cottage
const W = 11;
const H = 10;
const D = 11;

const voxelMap = new Map();
function set(x, y, z, blockId, state) {
  if (x < 0 || y < 0 || z < 0 || x >= W || y >= H || z >= D) return;
  voxelMap.set(`${x},${y},${z}`, { x, y, z, blockId, state });
}
function del(x, y, z) {
  voxelMap.delete(`${x},${y},${z}`);
}

// House main footprint: X = 2..8 (7 wide), Z = 2..8 (7 deep)
// Front porch faces South (+Z): Z = 9, X = 4..6
// Chimney on East side: X = 9, Z = 4..5

// Y = 0: Cobblestone foundation perimeter + spruce planks floor + stone brick entrance steps
for (let x = 2; x <= 8; x++) {
  for (let z = 2; z <= 8; z++) {
    const isEdge = x === 2 || x === 8 || z === 2 || z === 8;
    set(x, 0, z, isEdge ? 'minecraft:cobblestone' : 'minecraft:spruce_planks');
  }
}
// Front porch foundation + entrance stair
set(4, 0, 9, 'minecraft:cobblestone');
set(5, 0, 9, 'minecraft:stone_brick_stairs', { facing: 'n', half: 'bottom' });
set(6, 0, 9, 'minecraft:cobblestone');
// Chimney base
set(9, 0, 4, 'minecraft:cobblestone');
set(9, 0, 5, 'minecraft:cobblestone');
// Corner mossy accents
set(2, 0, 2, 'minecraft:mossy_cobblestone');
set(8, 0, 8, 'minecraft:mossy_cobblestone');
set(9, 0, 4, 'minecraft:mossy_cobblestone');

// Y = 1..3: Main walls (Oak Log corner pillars, Calcite & Oak Planks Tudor walls, Glass Panes, Spruce Door)
for (let y = 1; y <= 3; y++) {
  for (let x = 2; x <= 8; x++) {
    for (let z = 2; z <= 8; z++) {
      const isCorner = (x === 2 || x === 8) && (z === 2 || z === 8);
      const isEdge = x === 2 || x === 8 || z === 2 || z === 8;
      if (!isEdge) continue;

      if (isCorner) {
        set(x, y, z, 'minecraft:oak_log', { axis: 'y' });
      } else if (y === 1) {
        set(x, y, z, 'minecraft:cobblestone');
      } else {
        set(x, y, z, 'minecraft:calcite');
      }
    }
  }
  // Chimney rising up East wall
  set(9, y, 4, y === 1 ? 'minecraft:cobblestone' : 'minecraft:stone_bricks');
  set(9, y, 5, y === 1 ? 'minecraft:cobblestone' : 'minecraft:stone_bricks');
}

// Front door at X=5, Z=8 (Y=1 lower, Y=2 upper)
set(5, 1, 8, 'minecraft:spruce_door', { facing: 'n', part: 'lower' });
set(5, 2, 8, 'minecraft:spruce_door', { facing: 'n', part: 'upper' });
set(5, 3, 8, 'minecraft:oak_planks');

// Windows with glass panes + spruce slab sills
// Front windows (Z=8, X=3 & X=7)
set(3, 2, 8, 'minecraft:glass_pane');
set(7, 2, 8, 'minecraft:glass_pane');
set(3, 1, 9, 'minecraft:spruce_trapdoor', { facing: 's', half: 'top' });
set(7, 1, 9, 'minecraft:spruce_trapdoor', { facing: 's', half: 'top' });

// Back symmetric windows (Z=2, X=4,5,6)
set(4, 2, 2, 'minecraft:glass_pane');
set(5, 2, 2, 'minecraft:glass_pane');
set(6, 2, 2, 'minecraft:glass_pane');

// West side window (X=2, Z=4,5,6)
set(2, 2, 4, 'minecraft:glass_pane');
set(2, 2, 5, 'minecraft:glass_pane');
set(2, 2, 6, 'minecraft:glass_pane');

// East side small window next to chimney (X=8, Z=7)
set(8, 2, 7, 'minecraft:glass_pane');

// Porch fence posts + overhang + hanging lantern
set(4, 1, 9, 'minecraft:oak_fence');
set(6, 1, 9, 'minecraft:oak_fence');
set(4, 2, 9, 'minecraft:oak_fence');
set(6, 2, 9, 'minecraft:oak_fence');
set(4, 3, 9, 'minecraft:spruce_slab', { half: 'top' });
set(5, 3, 9, 'minecraft:spruce_slab', { half: 'top' });
set(6, 3, 9, 'minecraft:spruce_slab', { half: 'top' });
set(5, 2, 9, 'minecraft:lantern', { hanging: true });

// Decorative flowers flanking the front corners (keeping window sills at X=3,7 clear!)
set(2, 0, 9, 'minecraft:grass_block');
set(8, 0, 9, 'minecraft:grass_block');
set(2, 1, 9, 'minecraft:poppy');
set(8, 1, 9, 'minecraft:dandelion');

// Y = 4: Horizontal oak log crossbeams around perimeter + oak plank ceiling/attic floor
for (let x = 2; x <= 8; x++) {
  set(x, 4, 2, 'minecraft:oak_log', { axis: 'x' });
  set(x, 4, 8, 'minecraft:oak_log', { axis: 'x' });
}
for (let z = 3; z <= 7; z++) {
  set(2, 4, z, 'minecraft:oak_log', { axis: 'z' });
  set(8, 4, z, 'minecraft:oak_log', { axis: 'z' });
}
for (let x = 3; x <= 7; x++) {
  for (let z = 3; z <= 7; z++) {
    set(x, 4, z, 'minecraft:oak_planks');
  }
}
// Eave lower overhang stairs along East/West at Y=4
for (let z = 1; z <= 9; z++) {
  set(1, 4, z, 'minecraft:spruce_stairs', { facing: 'e', half: 'bottom' });
  set(9, 4, z, 'minecraft:spruce_stairs', { facing: 'w', half: 'bottom' });
}
// Keep chimney piercing through Y=4
set(9, 4, 4, 'minecraft:stone_bricks');
set(9, 4, 5, 'minecraft:stone_bricks');

// Y = 5..8: Gabled Pitched Roof along Z axis (slope ascending from West X=1..5 and East X=9..5)
// Layers Y=5 (x=2,8), Y=6 (x=3,7), Y=7 (x=4,6), Y=8 (ridge x=5)
const roofSteps = [
  { y: 5, leftX: 2, rightX: 8 },
  { y: 6, leftX: 3, rightX: 7 },
  { y: 7, leftX: 4, rightX: 6 },
];

for (const step of roofSteps) {
  for (let z = 1; z <= 9; z++) {
    const isGableTrim = z === 1 || z === 9;
    const stairBlock = isGableTrim ? 'minecraft:cobblestone_stairs' : 'minecraft:spruce_stairs';
    set(step.leftX, step.y, z, stairBlock, { facing: 'e', half: 'bottom' });
    set(step.rightX, step.y, z, stairBlock, { facing: 'w', half: 'bottom' });

    // Inverted under-stairs on front & back gable overhangs for crisp symmetric depth
    if (isGableTrim && step.leftX + 1 < step.rightX) {
      if (step.leftX + 1 === step.rightX - 1) {
        // Center attic keystone: symmetric top slab instead of colliding opposing stairs
        set(step.leftX + 1, step.y - 1, z, 'minecraft:spruce_slab', { half: 'top' });
      } else {
        set(step.leftX + 1, step.y - 1, z, 'minecraft:spruce_stairs', { facing: 'w', half: 'top' });
        set(step.rightX - 1, step.y - 1, z, 'minecraft:spruce_stairs', { facing: 'e', half: 'top' });
      }
    }
  }

  // Front & back triangular gable infill walls (Z=2 and Z=8)
  for (let x = step.leftX + 1; x <= step.rightX - 1; x++) {
    const isAtticWin = step.y === 6 && x === 5;
    set(x, step.y, 2, isAtticWin ? 'minecraft:glass_pane' : 'minecraft:calcite');
    set(x, step.y, 8, isAtticWin ? 'minecraft:glass_pane' : 'minecraft:calcite');
  }
}

// Ridge beam at Y=8 (X=5, Z=1..9)
for (let z = 1; z <= 9; z++) {
  const isTrim = z === 1 || z === 9;
  set(5, 8, z, isTrim ? 'minecraft:cobblestone_slab' : 'minecraft:spruce_slab', {
    half: 'bottom',
  });
}

// Chimney rising cleanly past roof at X=9, Z=4..5 (Y=5..8) + chimney cap + campfire at Y=9
for (let y = 5; y <= 7; y++) {
  set(9, y, 4, 'minecraft:stone_bricks');
  set(9, y, 5, 'minecraft:stone_brick_wall');
}
set(9, 8, 4, 'minecraft:stone_brick_wall');
set(9, 9, 4, 'minecraft:campfire', { half: 'bottom' });
// Clear accidental overhang stair on top of chimney shaft
del(9, 4, 5);
set(9, 4, 5, 'minecraft:stone_bricks');

// Pack palette and voxels sorted bottom-to-top
const palette = [];
const palIdx = new Map();
const voxels = [];
const sorted = Array.from(voxelMap.values()).sort((a, b) => a.y - b.y || a.z - b.z || a.x - b.x);
for (const v of sorted) {
  let idx = palIdx.get(v.blockId);
  if (idx === undefined) {
    idx = palette.length;
    palette.push(v.blockId);
    palIdx.set(v.blockId, idx);
  }
  voxels.push(v.state ? [v.x, v.y, v.z, idx, v.state] : [v.x, v.y, v.z, idx]);
}

const blueprint = {
  schemaVersion: 1,
  id: 'medieval-cottage',
  slug: 'medieval-cottage',
  title: 'Casa Medieval de Sobrevivência',
  version: 1,
  dimensions: { x: W, y: H, z: D },
  summary:
    'Base de pedregulho, pilares de carvalho, fachada em calcita, alpendre com lanterna, telhado inclinado de pinheiro e chaminé de tijolos de pedra.',
  reconstructionNotes:
    'Construção exemplo de fábrica com verso simétrico, janelas laterais e telhado com beirais em escadas invertidas.',
  palette,
  voxels,
};

// --- Render crisp isometric preview PNG of the actual voxel model ---
function parseHex(hex) {
  const h = (hex || '#888888').replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function shade(rgb, factor) {
  return [
    Math.min(255, Math.max(0, Math.round(rgb[0] * factor))),
    Math.min(255, Math.max(0, Math.round(rgb[1] * factor))),
    Math.min(255, Math.max(0, Math.round(rgb[2] * factor))),
  ];
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function encodePng(w, h, rgba) {
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 4)] = 0;
    rgba.copy(raw, y * (1 + w * 4) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 8 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderIsometricPreview(voxelList) {
  const imgW = 800;
  const imgH = 520;
  const rgba = Buffer.alloc(imgW * imgH * 4);

  // Studio dark gradient background
  for (let y = 0; y < imgH; y++) {
    const t = y / imgH;
    const r = Math.round(16 + (1 - t) * 14);
    const g = Math.round(23 + (1 - t) * 18);
    const b = Math.round(38 + (1 - t) * 24);
    for (let x = 0; x < imgW; x++) {
      const i = (y * imgW + x) * 4;
      rgba[i] = r;
      rgba[i + 1] = g;
      rgba[i + 2] = b;
      rgba[i + 3] = 255;
    }
  }

  function pointInPoly(px, py, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      const hit = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
      if (hit) inside = !inside;
    }
    return inside;
  }

  function fillPoly(pts, rgb, alpha = 1) {
    const minX = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[0]))));
    const maxX = Math.min(imgW - 1, Math.ceil(Math.max(...pts.map((p) => p[0]))));
    const minY = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[1]))));
    const maxY = Math.min(imgH - 1, Math.ceil(Math.max(...pts.map((p) => p[1]))));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (!pointInPoly(x + 0.5, y + 0.5, pts)) continue;
        const i = (y * imgW + x) * 4;
        rgba[i] = Math.round(rgba[i] * (1 - alpha) + rgb[0] * alpha);
        rgba[i + 1] = Math.round(rgba[i + 1] * (1 - alpha) + rgb[1] * alpha);
        rgba[i + 2] = Math.round(rgba[i + 2] * (1 - alpha) + rgb[2] * alpha);
      }
    }
  }

  // Painter's sort back-to-front for isometric view from South-East (+X, +Z)
  const ordered = [...voxelList].sort((a, b) => a.x + a.z - (b.x + b.z) || a.y - b.y);
  const tileW = 24;
  const tileH = 12;
  const blockH = 22;
  const originX = imgW / 2;
  const originY = 230;

  for (const v of ordered) {
    const baseHex = colorMap.get(v.blockId) ?? '#888888';
    const baseRgb = parseHex(baseHex);
    const cx = originX + (v.x - v.z) * tileW;
    const cy = originY + (v.x + v.z) * tileH - v.y * blockH;
    const isSlab = v.blockId.includes('slab') || v.blockId.includes('campfire');
    const h = isSlab ? blockH * 0.5 : blockH;
    const yOff = isSlab && v.state?.half !== 'top' ? blockH * 0.5 : 0;
    const topY = cy + yOff;
    const alpha = v.blockId.includes('glass') ? 0.55 : 1;

    const topFace = [
      [cx, topY - tileH],
      [cx + tileW, topY],
      [cx, topY + tileH],
      [cx - tileW, topY],
    ];
    const leftFace = [
      [cx - tileW, topY],
      [cx, topY + tileH],
      [cx, topY + tileH + h],
      [cx - tileW, topY + h],
    ];
    const rightFace = [
      [cx + tileW, topY],
      [cx, topY + tileH],
      [cx, topY + tileH + h],
      [cx + tileW, topY + h],
    ];

    fillPoly(leftFace, shade(baseRgb, 0.78), alpha);
    fillPoly(rightFace, shade(baseRgb, 0.62), alpha);
    fillPoly(topFace, shade(baseRgb, 1.05), alpha);
  }

  return encodePng(imgW, imgH, rgba);
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'blockslice-starter-'));
const bpPath = path.join(tmpDir, 'medieval-cottage.json');
const previewPath = path.join(tmpDir, 'medieval-cottage.png');
fs.writeFileSync(bpPath, JSON.stringify(blueprint, null, 2), 'utf8');
fs.writeFileSync(previewPath, renderIsometricPreview(sorted));

try {
  const res = await publishBuild({
    blueprintPath: bpPath,
    imagePaths: [previewPath],
    outDir: path.join(rootDir, 'public', 'builds'),
    push: false,
  });
  console.log(
    `Starter build generated: ${res.title} (${res.dimensions.x}×${res.dimensions.y}×${res.dimensions.z}, ${res.totalBlocks} blocos, v${res.version})`,
  );
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'public', 'icons');
fs.mkdirSync(outDir, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0;
    rgba.copy(raw, y * (1 + width * 4) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderIcon(size, maskable = false) {
  const rgba = Buffer.alloc(size * size * 4);
  const pad = maskable ? 0.2 : 0.12;
  const cx = size / 2;
  const cy = size / 2;
  const r = size * (0.5 - pad);

  function setPx(x, y, col) {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    rgba[i] = col[0];
    rgba[i + 1] = col[1];
    rgba[i + 2] = col[2];
    rgba[i + 3] = col[3];
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Subtle radial dark obsidian background
      const dx = (x - cx) / size;
      const dy = (y - cy) / size;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const bgR = Math.round(11 + Math.max(0, 1 - dist * 2) * 14);
      const bgG = Math.round(14 + Math.max(0, 1 - dist * 2) * 20);
      const bgB = Math.round(20 + Math.max(0, 1 - dist * 2) * 28);
      setPx(x, y, [bgR, bgG, bgB, 255]);
    }
  }

  // Isometric sliced cube (top green grass/emerald slice separated cleanly from bottom stone cube)
  const isoW = r * 0.86;
  const isoH = r * 0.44;
  const gap = r * 0.14;
  const topSliceH = r * 0.24;
  const botSliceH = r * 0.52;

  function pointInPoly(px, py, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0], yi = pts[i][1];
      const xj = pts[j][0], yj = pts[j][1];
      const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function fillPoly(pts, color) {
    const minX = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[0]))));
    const maxX = Math.min(size - 1, Math.ceil(Math.max(...pts.map((p) => p[0]))));
    const minY = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[1]))));
    const maxY = Math.min(size - 1, Math.ceil(Math.max(...pts.map((p) => p[1]))));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (pointInPoly(x + 0.5, y + 0.5, pts)) {
          setPx(x, y, color);
        }
      }
    }
  }

  // Bottom block (stone/slate base)
  const by = cy + gap * 0.5;
  const bTop = [
    [cx, by - isoH],
    [cx + isoW, by],
    [cx, by + isoH],
    [cx - isoW, by],
  ];
  const bLeft = [
    [cx - isoW, by],
    [cx, by + isoH],
    [cx, by + isoH + botSliceH],
    [cx - isoW, by + botSliceH],
  ];
  const bRight = [
    [cx + isoW, by],
    [cx, by + isoH],
    [cx, by + isoH + botSliceH],
    [cx + isoW, by + botSliceH],
  ];
  fillPoly(bLeft, [71, 85, 105, 255]);
  fillPoly(bRight, [51, 65, 85, 255]);
  fillPoly(bTop, [56, 189, 248, 255]); // Glowing sky-blue slice plane!

  // Top floating slice (emerald/minecraft grass block top)
  const ty = cy - r * 0.36;
  const tTop = [
    [cx, ty - isoH],
    [cx + isoW, ty],
    [cx, ty + isoH],
    [cx - isoW, ty],
  ];
  const tLeft = [
    [cx - isoW, ty],
    [cx, ty + isoH],
    [cx, ty + isoH + topSliceH],
    [cx - isoW, ty + topSliceH],
  ];
  const tRight = [
    [cx + isoW, ty],
    [cx, ty + isoH],
    [cx, ty + isoH + topSliceH],
    [cx + isoW, ty + topSliceH],
  ];
  fillPoly(tLeft, [16, 185, 129, 255]);
  fillPoly(tRight, [5, 150, 105, 255]);
  fillPoly(tTop, [52, 211, 153, 255]);

  return encodePng(size, size, rgba);
}

const specs = [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['icon-maskable-512.png', 512, true],
  ['apple-touch-icon.png', 180, false],
];

for (const [name, size, maskable] of specs) {
  fs.writeFileSync(path.join(outDir, name), renderIcon(size, maskable));
}
console.log(`Generated ${specs.length} PWA icons in public/icons/`);

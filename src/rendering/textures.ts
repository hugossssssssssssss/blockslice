import * as THREE from 'three';
import { getBlockDef } from '../data/catalog';
import {
  computeEffectiveEmissiveIntensity,
  getBlockEmissiveSpec,
} from './atmosphere';
import type { BlockDef, TexturePattern } from '../types/blueprint';

export type FaceKey = 'top' | 'side' | 'bottom';

type RGB = [number, number, number];

function parseHex(hex: string): RGB {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return [
    clampByte(a[0] + (b[0] - a[0]) * t),
    clampByte(a[1] + (b[1] - a[1]) * t),
    clampByte(a[2] + (b[2] - a[2]) * t),
  ];
}

function shadeRgb(c: RGB, delta: number): RGB {
  return [clampByte(c[0] + delta), clampByte(c[1] + delta), clampByte(c[2] + delta)];
}

function hashSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function resolveFaceSpec(
  def: BlockDef,
  face: FaceKey,
): { pattern: TexturePattern; color: RGB; accent: RGB; transparent: boolean } {
  const t = def.texture;
  const pattern =
    face === 'top' && t.topPattern
      ? t.topPattern
      : face === 'bottom' && t.bottomPattern
        ? t.bottomPattern
        : t.pattern;
  const colorHex =
    face === 'top' && t.topColor
      ? t.topColor
      : face === 'bottom' && t.bottomColor
        ? t.bottomColor
        : t.color;
  return {
    pattern,
    color: parseHex(colorHex),
    accent: parseHex(t.accent),
    transparent: Boolean(t.transparent),
  };
}

const QUESTION_GLYPH = [
  '  XXXX  ',
  ' XX  XX ',
  '     XX ',
  '    XX  ',
  '   XX   ',
  '   XX   ',
  '        ',
  '   XX   ',
];

export function generateFacePixels(blockDef: BlockDef, face: FaceKey): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(16 * 16 * 4);
  const { pattern, color, accent } = resolveFaceSpec(blockDef, face);
  const rand = mulberry32(hashSeed(`${blockDef.id}:${face}:${pattern}`));

  const setPx = (x: number, y: number, rgb: RGB, a = 255) => {
    if (x < 0 || x >= 16 || y < 0 || y >= 16) return;
    const idx = (y * 16 + x) * 4;
    buf[idx] = rgb[0];
    buf[idx + 1] = rgb[1];
    buf[idx + 2] = rgb[2];
    buf[idx + 3] = a;
  };

  const fillBase = (noise = 10) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const d = (rand() - 0.5) * noise * 2;
        setPx(x, y, shadeRgb(color, d));
      }
    }
  };

  switch (pattern) {
    case 'planks': {
      for (let y = 0; y < 16; y++) {
        const row = Math.floor(y / 4);
        const yInRow = y % 4;
        const seamX = (row * 6 + 3) % 16;
        const rowShift = ((row % 2) * 2 - 1) * 5;
        for (let x = 0; x < 16; x++) {
          let c = shadeRgb(color, rowShift + (rand() - 0.5) * 14);
          if (yInRow === 3 || x === seamX) {
            c = mixRgb(c, accent, 0.78);
          } else if (yInRow === 0) {
            c = shadeRgb(c, 10);
          }
          setPx(x, y, c);
        }
      }
      break;
    }

    case 'log_side': {
      const isBirch = blockDef.id.includes('birch');
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          if (isBirch) {
            const c = shadeRgb(color, (rand() - 0.5) * 12);
            const isDash = (y % 4 === 1 && x >= 2 && x <= 5) || (y % 5 === 3 && x >= 9 && x <= 13);
            setPx(x, y, isDash && rand() > 0.25 ? accent : c);
          } else {
            const groove = x % 3 === 0 ? 0.55 : x % 4 === 2 ? 0.25 : 0;
            const c = mixRgb(shadeRgb(color, (rand() - 0.5) * 14), accent, groove);
            setPx(x, y, c);
          }
        }
      }
      break;
    }

    case 'log_top': {
      const bark = parseHex(blockDef.texture.accent);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const isEdge = x === 0 || y === 0 || x === 15 || y === 15;
          if (isEdge) {
            setPx(x, y, shadeRgb(bark, (rand() - 0.5) * 14));
          } else {
            const dx = Math.abs(x - 7.5);
            const dy = Math.abs(y - 7.5);
            const dist = Math.max(dx, dy);
            const ring = Math.floor(dist) % 2 === 0 ? 8 : -10;
            setPx(x, y, shadeRgb(color, ring + (rand() - 0.5) * 10));
          }
        }
      }
      break;
    }

    case 'stripped_log': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const grain = (x % 3 === 0 ? 4 : x % 3 === 1 ? -2 : -4) + ((y + x * 3) % 5 === 0 ? 3 : 0);
          setPx(x, y, shadeRgb(color, grain + (rand() - 0.5) * 8));
        }
      }
      break;
    }

    case 'diorite': {
      // Authentic Minecraft speckled white-gray diorite (no cobblestone grid!)
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const r = rand();
          let c = shadeRgb(color, (rand() - 0.5) * 14);
          if (r < 0.16) c = shadeRgb(accent, (rand() - 0.5) * 20);
          else if (r < 0.30) c = mixRgb(color, accent, 0.55);
          else if (r > 0.80) c = shadeRgb(color, 18);
          setPx(x, y, c);
        }
      }
      break;
    }

    case 'calcite': {
      // Bright warm white calcite with subtle pale marble veins
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const wave = Math.sin((x + y * 0.7) * 0.55) + Math.cos((x * 0.6 - y) * 0.45);
          const isVein = Math.abs(wave) < 0.35;
          const c = isVein
            ? shadeRgb(accent, (rand() - 0.5) * 8)
            : shadeRgb(color, (rand() - 0.5) * 10);
          setPx(x, y, c);
        }
      }
      break;
    }

    case 'granite': {
      // Pinkish-terracotta granite with light quartz & dark flecks
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const r = rand();
          let c = shadeRgb(color, (rand() - 0.5) * 16);
          if (r < 0.16) c = shadeRgb(accent, (rand() - 0.5) * 14);
          else if (r > 0.86) c = shadeRgb(color, 28);
          setPx(x, y, c);
        }
      }
      break;
    }

    case 'andesite':
    case 'tuff': {
      // Organic speckled stone with fine subtle clusters
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const r = rand();
          const cluster = ((x >> 1) * 7 + (y >> 1) * 13) % 5 === 0 ? -7 : 0;
          let c = shadeRgb(color, cluster + (rand() - 0.5) * 16);
          if (r < 0.18) c = mixRgb(c, accent, 0.65);
          else if (r > 0.86) c = shadeRgb(c, 14);
          setPx(x, y, c);
        }
      }
      break;
    }

    case 'clay': {
      // Soft smooth cool blue-gray Minecraft clay
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const streak = ((x + y * 2) % 6 === 0 ? 5 : 0) - ((x * 3 + y) % 7 === 0 ? 5 : 0);
          setPx(x, y, shadeRgb(color, streak + (rand() - 0.5) * 9));
        }
      }
      break;
    }

    case 'glazed_magenta': {
      // Iconic Minecraft magenta glazed terracotta bold diagonal arrow/swirl motif
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const border = x === 0 || y === 0 || x === 15 || y === 15;
          const diag = Math.abs(x - y);
          const isArrow =
            (x >= 4 && x <= 11 && y >= 4 && y <= 11 && (diag <= 1 || x === 11 || y === 4)) ||
            (x >= 2 && x <= 5 && y >= 10 && y <= 13);
          let c = shadeRgb(color, (rand() - 0.5) * 14);
          if (border) c = mixRgb(color, [96, 28, 108], 0.55);
          else if (isArrow) c = shadeRgb(accent, (rand() - 0.5) * 10);
          else if ((x + y) % 4 === 0) c = shadeRgb(color, -18);
          setPx(x, y, c);
        }
      }
      break;
    }

    case 'crying_obsidian': {
      // Dark volcanic obsidian veined with glowing bright purple-magenta fissures
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const r = rand();
          const isVein =
            ((x === 4 || x === 5) && y >= 2 && y <= 8) ||
            ((x === 11 || x === 12) && y >= 6 && y <= 13) ||
            (y === 11 && x >= 3 && x <= 7);
          let c = shadeRgb(color, (rand() - 0.5) * 18);
          if (isVein) c = shadeRgb(accent, (rand() - 0.5) * 20);
          else if (r < 0.14) c = mixRgb(color, accent, 0.35);
          setPx(x, y, c);
        }
      }
      break;
    }

    case 'shroomlight': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const spot = ((x * 5 + y * 3) % 7 === 0) || (x >= 5 && x <= 10 && y >= 5 && y <= 10 && rand() < 0.4);
          setPx(x, y, spot ? shadeRgb(accent, (rand() - 0.5) * 18) : shadeRgb(color, (rand() - 0.5) * 22));
        }
      }
      break;
    }

    case 'amethyst': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const facet = Math.abs((x + y) % 8 - 4) + Math.abs((x - y + 16) % 8 - 4);
          let c = shadeRgb(color, (4 - facet) * 7 + (rand() - 0.5) * 12);
          if (facet <= 1) c = mixRgb(c, accent, 0.65);
          setPx(x, y, c);
        }
      }
      break;
    }

    case 'cobweb': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const dx = Math.abs(x - 7.5);
          const dy = Math.abs(y - 7.5);
          const strand =
            Math.abs(dx - dy) < 0.8 ||
            Math.abs(dx) < 0.8 ||
            Math.abs(dy) < 0.8 ||
            Math.abs(Math.hypot(dx, dy) - 4.2) < 0.7 ||
            Math.abs(Math.hypot(dx, dy) - 7.1) < 0.7;
          setPx(x, y, strand ? shadeRgb(color, (rand() - 0.5) * 12) : accent, strand ? 215 : 0);
        }
      }
      break;
    }

    case 'snow': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const drift = Math.sin(x * 0.5 + y * 0.35) * 4;
          setPx(x, y, shadeRgb(color, drift + (rand() - 0.5) * 7));
        }
      }
      break;
    }

    case 'ice': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const streak = (x + y === 6 || x + y === 17 || x + y === 23) && x % 3 !== 0;
          setPx(x, y, streak ? accent : shadeRgb(color, (rand() - 0.5) * 10), blockDef.texture.transparent ? 175 : 255);
        }
      }
      break;
    }

    case 'gilded_blackstone': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const r = rand();
          const gold = r < 0.17 || ((x === 5 || x === 11) && (y === 4 || y === 11));
          setPx(x, y, gold ? shadeRgb(accent, (rand() - 0.5) * 20) : shadeRgb(color, (rand() - 0.5) * 16));
        }
      }
      break;
    }

    case 'cobble':
    case 'mossy_cobble': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const cellX = Math.floor((x + (Math.floor(y / 4) % 2) * 2) / 4);
          const cellY = Math.floor(y / 4);
          const lx = (x + (cellY % 2) * 2) % 4;
          const ly = y % 4;
          const isMortar = lx === 0 || ly === 0;
          const stoneShift = (((cellX * 13 + cellY * 29) % 5) - 2) * 9;
          let c = isMortar
            ? mixRgb(color, accent, 0.75)
            : shadeRgb(color, stoneShift + (rand() - 0.5) * 14);
          if (pattern === 'mossy_cobble' && (isMortar || rand() < 0.16)) {
            if (rand() < 0.55) c = mixRgb(c, [74, 118, 46], 0.72);
          }
          setPx(x, y, c);
        }
      }
      break;
    }

    case 'stone': {
      fillBase(14);
      for (let y = 0; y < 16; y += 3) {
        const sx = Math.floor(rand() * 12);
        for (let dx = 0; dx < 4; dx++) {
          setPx((sx + dx) % 16, y, mixRgb(color, accent, 0.5));
        }
      }
      break;
    }

    case 'smooth_stone': {
      fillBase(7);
      for (let i = 0; i < 16; i++) {
        setPx(i, 0, shadeRgb(color, 18));
        setPx(0, i, shadeRgb(color, 14));
        setPx(i, 15, mixRgb(color, accent, 0.7));
        setPx(15, i, mixRgb(color, accent, 0.7));
      }
      break;
    }

    case 'stone_bricks':
    case 'mossy_bricks':
    case 'deepslate_bricks':
    case 'bricks': {
      const brickH = pattern === 'bricks' ? 4 : 8;
      const brickW = pattern === 'bricks' ? 8 : 8;
      for (let y = 0; y < 16; y++) {
        const row = Math.floor(y / brickH);
        const offset = (row % 2) * (brickW / 2);
        for (let x = 0; x < 16; x++) {
          const rx = (x + offset) % brickW;
          const ry = y % brickH;
          const isMortar = ry === brickH - 1 || rx === brickW - 1;
          const colIdx = Math.floor((x + offset) / brickW);
          const tone = (((row * 7 + colIdx * 11) % 3) - 1) * 7;
          let c = isMortar
            ? accent
            : shadeRgb(color, tone + (rand() - 0.5) * 10);
          if (!isMortar && ry === 0) c = shadeRgb(c, 8);
          if (pattern === 'mossy_bricks' && (isMortar || ry === 0) && rand() < 0.35) {
            c = mixRgb(c, [72, 118, 48], 0.75);
          }
          setPx(x, y, c);
        }
      }
      break;
    }

    case 'deepslate_tiles': {
      for (let y = 0; y < 16; y++) {
        const row = Math.floor(y / 4);
        const offset = (row % 2) * 2;
        for (let x = 0; x < 16; x++) {
          const rx = (x + offset) % 4;
          const ry = y % 4;
          const isGap = rx === 0 || ry === 0;
          setPx(x, y, isGap ? accent : shadeRgb(color, (rand() - 0.5) * 12));
        }
      }
      break;
    }

    case 'copper': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const qx = x % 8;
          const qy = y % 8;
          const isSeam = qx === 0 || qy === 0;
          const isHighlight = qx === 1 || qy === 1;
          let c = shadeRgb(color, (rand() - 0.5) * 10);
          if (isSeam) c = accent;
          else if (isHighlight) c = shadeRgb(c, 18);
          setPx(x, y, c);
        }
      }
      break;
    }

    case 'basalt': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ridge = x % 4 === 0 ? -16 : x % 4 === 2 ? 12 : 0;
          setPx(x, y, shadeRgb(color, ridge + (rand() - 0.5) * 12));
        }
      }
      break;
    }

    case 'glass': {
      const isStained = blockDef.id.includes('stained_glass');
      const fillAlpha = isStained ? 112 : 68;
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const isFrame = x === 0 || y === 0 || x === 15 || y === 15;
          const isGlint =
            (x + y === 5 && x >= 2 && x <= 4) ||
            (x + y === 6 && x >= 2 && x <= 3) ||
            (x + y === 24 && x >= 11 && x <= 13);
          if (isFrame) {
            setPx(x, y, accent, 235);
          } else if (isGlint) {
            setPx(x, y, [255, 255, 255], 200);
          } else {
            setPx(x, y, color, fillAlpha);
          }
        }
      }
      break;
    }

    case 'leaves': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const hole = rand() < 0.14;
          if (hole) {
            setPx(x, y, accent, 0);
          } else {
            const c = rand() < 0.35 ? accent : shadeRgb(color, (rand() - 0.5) * 22);
            setPx(x, y, c, 255);
          }
        }
      }
      break;
    }

    case 'grass_top': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const c = rand() < 0.25 ? accent : shadeRgb(color, (rand() - 0.5) * 20);
          setPx(x, y, c);
        }
      }
      break;
    }

    case 'grass_side': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const fringe = 3 + ((x * 7) % 3);
          if (y < fringe) {
            setPx(x, y, shadeRgb(accent, (rand() - 0.5) * 18));
          } else {
            const c = rand() < 0.15 ? shadeRgb(color, -22) : shadeRgb(color, (rand() - 0.5) * 16);
            setPx(x, y, c);
          }
        }
      }
      break;
    }

    case 'dirt':
    case 'sand':
    case 'concrete':
    case 'terracotta': {
      const spread = pattern === 'concrete' ? 5 : pattern === 'terracotta' ? 8 : 16;
      fillBase(spread);
      break;
    }

    case 'wart': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const r = rand();
          const c =
            r < 0.24
              ? shadeRgb(accent, (rand() - 0.5) * 14)
              : r > 0.84
                ? shadeRgb(color, 18)
                : shadeRgb(color, (rand() - 0.5) * 18);
          setPx(x, y, c);
        }
      }
      break;
    }

    case 'mushroom_red': {
      fillBase(14);
      const spots: Array<[number, number, number]> = [
        [3, 3, 2],
        [11, 5, 2],
        [5, 11, 2],
        [12, 12, 1],
      ];
      for (const [sx, sy, sz] of spots) {
        for (let dy = 0; dy < sz; dy++) {
          for (let dx = 0; dx < sz; dx++) {
            setPx(sx + dx, sy + dy, shadeRgb(accent, (rand() - 0.5) * 8));
          }
        }
      }
      break;
    }

    case 'wool': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const weave = (x + y) % 2 === 0 ? 7 : -7;
          setPx(x, y, shadeRgb(color, weave + (rand() - 0.5) * 12));
        }
      }
      break;
    }

    case 'hay_side': {
      for (let y = 0; y < 16; y++) {
        const isBand = y === 4 || y === 5 || y === 11 || y === 12;
        for (let x = 0; x < 16; x++) {
          setPx(x, y, isBand ? shadeRgb(accent, (rand() - 0.5) * 14) : shadeRgb(color, (rand() - 0.5) * 18));
        }
      }
      break;
    }

    case 'door': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const border = x <= 1 || x >= 14 || y <= 1 || y >= 14;
          const panel = x >= 4 && x <= 11 && ((y >= 3 && y <= 6) || (y >= 9 && y <= 12));
          const handle = x >= 12 && x <= 13 && y >= 7 && y <= 8;
          let c = shadeRgb(color, (rand() - 0.5) * 10);
          if (border) c = accent;
          else if (panel) c = mixRgb(color, accent, 0.45);
          if (handle) c = [210, 215, 224];
          setPx(x, y, c);
        }
      }
      break;
    }

    case 'trapdoor': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const isFrame = x <= 2 || x >= 13 || y <= 2 || y >= 13 || x === 7 || x === 8 || y === 7 || y === 8;
          setPx(x, y, isFrame ? shadeRgb(color, (rand() - 0.5) * 12) : accent);
        }
      }
      break;
    }

    case 'lantern': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const isCore = x >= 4 && x <= 11 && y >= 4 && y <= 12;
          const isCage = x === 3 || x === 12 || y === 3 || y === 13 || y === 2;
          if (isCore) {
            const bright = x >= 6 && x <= 9 && y >= 6 && y <= 10 ? 35 : 0;
            setPx(x, y, shadeRgb(color, bright + (rand() - 0.5) * 10));
          } else if (isCage) {
            setPx(x, y, accent);
          } else {
            setPx(x, y, shadeRgb(accent, -10));
          }
        }
      }
      break;
    }

    case 'torch': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          if (y <= 5) setPx(x, y, shadeRgb(color, (5 - y) * 8));
          else setPx(x, y, shadeRgb(accent, (rand() - 0.5) * 10));
        }
      }
      break;
    }

    case 'campfire': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const inEmber = x >= 4 && x <= 11 && y >= 4 && y <= 11;
          setPx(x, y, inEmber ? shadeRgb(color, (rand() - 0.3) * 35) : shadeRgb(accent, (rand() - 0.5) * 14));
        }
      }
      break;
    }

    case 'iron_bars':
    case 'chain':
    case 'ladder': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const solid =
            pattern === 'ladder'
              ? x === 2 || x === 3 || x === 12 || x === 13 || y % 4 === 1
              : x % 4 === 1 || y === 0 || y === 15;
          setPx(x, y, solid ? color : accent, solid ? 255 : 0);
        }
      }
      break;
    }

    case 'crafting': {
      fillBase(8);
      for (let i = 0; i < 16; i++) {
        setPx(i, 0, accent);
        setPx(i, 15, accent);
        setPx(0, i, accent);
        setPx(15, i, accent);
        if (face === 'top' && (i === 5 || i === 10)) {
          for (let j = 1; j < 15; j++) {
            setPx(i, j, accent);
            setPx(j, i, accent);
          }
        }
      }
      break;
    }

    case 'furnace': {
      fillBase(10);
      for (let y = 9; y <= 13; y++) {
        for (let x = 4; x <= 11; x++) setPx(x, y, accent);
      }
      for (let y = 3; y <= 6; y++) {
        for (let x = 3; x <= 12; x++) setPx(x, y, shadeRgb(accent, 14));
      }
      break;
    }

    case 'bookshelf': {
      const spines: RGB[] = [
        [156, 48, 42],
        [48, 96, 156],
        [62, 134, 68],
        [192, 148, 46],
      ];
      for (let y = 0; y < 16; y++) {
        const isShelf = y <= 1 || y === 7 || y === 8 || y >= 14;
        for (let x = 0; x < 16; x++) {
          if (isShelf) {
            setPx(x, y, shadeRgb(color, (rand() - 0.5) * 10));
          } else {
            const book = spines[(Math.floor(x / 3) + (y > 8 ? 2 : 0)) % spines.length];
            setPx(x, y, x % 3 === 0 ? shadeRgb(book, -18) : book);
          }
        }
      }
      break;
    }

    case 'barrel':
    case 'chest': {
      fillBase(10);
      for (let x = 0; x < 16; x++) {
        setPx(x, 3, accent);
        setPx(x, 12, accent);
      }
      if (pattern === 'chest') {
        for (let y = 6; y <= 9; y++) {
          for (let x = 7; x <= 8; x++) setPx(x, y, [225, 228, 232]);
        }
      }
      break;
    }

    case 'bed': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const isPillow = y <= 4 && x >= 2 && x <= 13;
          setPx(x, y, isPillow ? accent : shadeRgb(color, (rand() - 0.5) * 10));
        }
      }
      break;
    }

    case 'flower': {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const isStem = (x === 7 || x === 8) && y >= 7 && y <= 15;
          const isLeaf = (y === 11 && (x === 5 || x === 6 || x === 9 || x === 10)) || (y === 12 && (x === 6 || x === 9));
          const isBloom = x >= 5 && x <= 10 && y >= 3 && y <= 7;
          if (isBloom) setPx(x, y, shadeRgb(color, (rand() - 0.5) * 18), 255);
          else if (isStem || isLeaf) setPx(x, y, accent, 255);
          else setPx(x, y, [0, 0, 0], 0);
        }
      }
      break;
    }

    case 'unknown':
    default: {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const checker = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0;
          setPx(x, y, checker ? color : accent, 255);
        }
      }
      for (let gy = 0; gy < 8; gy++) {
        for (let gx = 0; gx < 8; gx++) {
          if (QUESTION_GLYPH[gy][gx] === 'X') {
            setPx(4 + gx, 4 + gy, [255, 255, 255], 255);
          }
        }
      }
      break;
    }
  }

  return buf;
}

function pixelsToCanvas(pixels: Uint8ClampedArray): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(16, 16);
    img.data.set(pixels);
    ctx.putImageData(img, 0, 0);
  }
  return canvas;
}

export class TextureLibrary {
  private faceCanvases = new Map<string, HTMLCanvasElement>();
  private threeTextures = new Map<string, THREE.CanvasTexture>();
  private threeMaterials = new Map<string, THREE.MeshLambertMaterial[]>();
  private vertexColorMaterials = new Map<string, THREE.MeshLambertMaterial>();
  private swatchUrls = new Map<string, string>();
  private emissiveBoost = 0.85;

  getFaceCanvas(blockId: string, face: FaceKey = 'side'): HTMLCanvasElement {
    const key = `${blockId}:${face}`;
    const cached = this.faceCanvases.get(key);
    if (cached) return cached;

    const def = getBlockDef(blockId);
    const pixels = generateFacePixels(def, face);
    const canvas = pixelsToCanvas(pixels);
    this.faceCanvases.set(key, canvas);
    return canvas;
  }

  private getThreeTexture(blockId: string, face: FaceKey): THREE.CanvasTexture {
    const key = `${blockId}:${face}`;
    const cached = this.threeTextures.get(key);
    if (cached) return cached;

    const canvas = this.getFaceCanvas(blockId, face);
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.threeTextures.set(key, tex);
    return tex;
  }

  private applyEmissiveToMaterial(blockId: string, mat: THREE.MeshLambertMaterial): void {
    const spec = getBlockEmissiveSpec(blockId);
    const intensity = computeEffectiveEmissiveIntensity(blockId, this.emissiveBoost);
    if (spec && intensity > 0) {
      mat.emissive.set(spec.color);
      mat.emissiveIntensity = intensity;
    } else {
      mat.emissive.setHex(0x000000);
      mat.emissiveIntensity = 0;
    }
  }

  updateEmissiveBoost(emissiveBoost: number): void {
    if (Math.abs(this.emissiveBoost - emissiveBoost) < 0.01) return;
    this.emissiveBoost = emissiveBoost;
    for (const [blockId, set] of this.threeMaterials.entries()) {
      const seen = new Set<THREE.MeshLambertMaterial>();
      for (const m of set) {
        if (seen.has(m)) continue;
        seen.add(m);
        this.applyEmissiveToMaterial(blockId, m);
      }
    }
    for (const [blockId, mat] of this.vertexColorMaterials.entries()) {
      this.applyEmissiveToMaterial(blockId, mat);
    }
  }

  getThreeMaterial(
    blockId: string,
    useVertexColors = false,
  ): THREE.MeshLambertMaterial | THREE.MeshLambertMaterial[] {
    const set = this.getThreeMaterialSet(blockId);
    const first = set[0];
    if (set[2] === first && set[3] === first) {
      if (!useVertexColors) return first;
      let vcMat = this.vertexColorMaterials.get(blockId);
      if (!vcMat) {
        vcMat = first.clone();
        vcMat.vertexColors = true;
        vcMat.needsUpdate = true;
        this.vertexColorMaterials.set(blockId, vcMat);
      }
      return vcMat;
    }
    return set;
  }

  getThreeMaterialSet(blockId: string): THREE.MeshLambertMaterial[] {
    const cached = this.threeMaterials.get(blockId);
    if (cached) return cached;

    const def = getBlockDef(blockId);
    const isTransparent = Boolean(def.texture.transparent);
    const isAlphaCutout =
      def.texture.pattern === 'leaves' ||
      def.texture.pattern === 'flower' ||
      def.texture.pattern === 'iron_bars' ||
      def.texture.pattern === 'chain' ||
      def.texture.pattern === 'ladder' ||
      def.texture.pattern === 'cobweb';

    const makeMat = (face: FaceKey) => {
      const mat = new THREE.MeshLambertMaterial({
        map: this.getThreeTexture(blockId, face),
        transparent: isTransparent,
        alphaTest: isAlphaCutout ? 0.5 : 0,
        side: def.shape === 'cross' || def.shape === 'pane' ? THREE.DoubleSide : THREE.FrontSide,
      });
      this.applyEmissiveToMaterial(blockId, mat);
      return mat;
    };

    const sideMat = makeMat('side');
    const topMat =
      def.texture.topPattern || def.texture.topColor ? makeMat('top') : sideMat;
    const bottomMat =
      def.texture.bottomPattern || def.texture.bottomColor ? makeMat('bottom') : topMat;

    // Three.js BoxGeometry material order: +X, -X, +Y (top), -Y (bottom), +Z, -Z
    const set = [sideMat, sideMat, topMat, bottomMat, sideMat, sideMat];
    this.threeMaterials.set(blockId, set);
    return set;
  }

  getSwatchDataUrl(blockId: string): string {
    const cached = this.swatchUrls.get(blockId);
    if (cached) return cached;

    const def = getBlockDef(blockId);
    const preferredFace: FaceKey =
      def.texture.pattern === 'grass_side' ? 'side' : def.texture.topPattern ? 'top' : 'side';

    let url = '';
    try {
      const canvas = this.getFaceCanvas(blockId, preferredFace);
      url = canvas.toDataURL('image/png');
    } catch {
      url = '';
    }

    if (!url || !url.startsWith('data:image/')) {
      // Safe SVG fallback in headless jsdom environments without canvas encoder
      const c = def.texture.color;
      const a = def.texture.accent;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="${c}"/><rect x="1" y="1" width="14" height="14" fill="none" stroke="${a}" stroke-width="2"/></svg>`;
      url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    }

    this.swatchUrls.set(blockId, url);
    return url;
  }

  dispose(): void {
    for (const tex of this.threeTextures.values()) {
      tex.dispose();
    }
    const disposed = new Set<THREE.Material>();
    for (const set of this.threeMaterials.values()) {
      for (const m of set) {
        if (!disposed.has(m)) {
          disposed.add(m);
          m.dispose();
        }
      }
    }
    for (const m of this.vertexColorMaterials.values()) {
      if (!disposed.has(m)) {
        disposed.add(m);
        m.dispose();
      }
    }
    this.threeTextures.clear();
    this.threeMaterials.clear();
    this.vertexColorMaterials.clear();
    this.faceCanvases.clear();
    this.swatchUrls.clear();
  }
}

let sharedLibrary: TextureLibrary | null = null;

export function getSharedTextureLibrary(): TextureLibrary {
  if (!sharedLibrary) {
    sharedLibrary = new TextureLibrary();
  }
  return sharedLibrary;
}

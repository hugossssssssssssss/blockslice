/**
 * Reusable Minecraft Architectural Voxel Builder Kit (BlockSlice Photo-to-Blueprint Pipeline)
 * Cuts custom build generators from ~800 lines to ~150 lines with true concave roofs,
 * deep shadowed recessed windows, sculpted turrets/chimneys, and organic terrain aprons.
 */
import fs from 'node:fs';

export function hash3(x, y, z) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function pickWeighted(x, y, z, entries, bias = 0) {
  const r = Math.max(0, Math.min(0.9999, hash3(x, y, z) + bias));
  let acc = 0;
  for (const [weight, value] of entries) {
    acc += weight;
    if (r < acc) return value;
  }
  return entries[entries.length - 1][1];
}

export function createBuilder(W, H, D) {
  const map = new Map();

  function set(x, y, z, blockId, state) {
    if (x < 0 || y < 0 || z < 0 || x >= W || y >= H || z >= D) return;
    map.set(`${x},${y},${z}`, state ? { x, y, z, blockId, state } : { x, y, z, blockId });
  }

  function del(x, y, z) {
    map.delete(`${x},${y},${z}`);
  }

  function has(x, y, z) {
    return map.has(`${x},${y},${z}`);
  }

  function resolve(blockOrFn, x, y, z) {
    return typeof blockOrFn === 'function' ? blockOrFn(x, y, z) : blockOrFn;
  }

  function fillBoxShell(x0, x1, y0, y1, z0, z1, wallFn) {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          if (x === x0 || x === x1 || z === z0 || z === z1) {
            set(x, y, z, resolve(wallFn, x, y, z));
          }
        }
      }
    }
  }

  function fillSolid(x0, x1, y0, y1, z0, z1, blockFn, state) {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          set(x, y, z, resolve(blockFn, x, y, z), state);
        }
      }
    }
  }

  function fillOctagonShell(cx, cz, y0, y1, radius, maxManhattan, wallFn, floorBlock = null) {
    for (let y = y0; y <= y1; y++) {
      for (let x = cx - radius; x <= cx + radius; x++) {
        for (let z = cz - radius; z <= cz + radius; z++) {
          const dist = Math.abs(x - cx) + Math.abs(z - cz);
          if (dist > maxManhattan) continue;
          const isOuter = Math.abs(x - cx) === radius || Math.abs(z - cz) === radius || dist === maxManhattan;
          if (isOuter) set(x, y, z, resolve(wallFn, x, y, z));
          else if (y === y0 && floorBlock) set(x, y, z, resolve(floorBlock, x, y, z));
        }
      }
    }
  }

  /**
   * Draws a sweeping concave/witch-hat transverse roof (ridge running along X at Z=ridgeZ).
   * profile: Array<{ y, dz, stair?: boolean, xMin, xMax }>
   */
  function drawTransverseRoof({
    ridgeZ,
    profile,
    tileFn,
    stairFn,
    bargeBlock = 'minecraft:deepslate_tiles',
    bargeStairBlock = 'minecraft:deepslate_tile_stairs',
    gableFillXs = [],
    gableFillFn = null,
    skipFn = null,
    ridgeCapFn = null,
  }) {
    for (const row of profile) {
      const { y, dz, stair, xMin, xMax } = row;
      const zN = ridgeZ - dz;
      const zS = ridgeZ + dz;
      for (let x = xMin; x <= xMax; x++) {
        if (skipFn && skipFn(x, y, dz)) continue;
        const isEnd = x === xMin || x === xMax;
        if (dz === 0) {
          set(x, y, ridgeZ, isEnd ? resolve(bargeBlock, x, y, ridgeZ) : resolve(tileFn, x, y, ridgeZ));
          if (ridgeCapFn) ridgeCapFn(x, y, ridgeZ, isEnd);
        } else {
          set(
            x,
            y,
            zS,
            isEnd
              ? stair
                ? resolve(bargeStairBlock, x, y, zS)
                : resolve(bargeBlock, x, y, zS)
              : stair
                ? resolve(stairFn, x, y, zS)
                : resolve(tileFn, x, y, zS),
            stair ? { facing: 'n', half: 'bottom' } : undefined,
          );
          set(
            x,
            y,
            zN,
            isEnd
              ? stair
                ? resolve(bargeStairBlock, x, y, zN)
                : resolve(bargeBlock, x, y, zN)
              : stair
                ? resolve(stairFn, x, y, zN)
                : resolve(tileFn, x, y, zN),
            stair ? { facing: 's', half: 'bottom' } : undefined,
          );
          if (gableFillFn && gableFillXs.includes(x)) {
            for (let z = zN + 1; z < zS; z++) {
              set(x, y, z, resolve(gableFillFn, x, y, z));
            }
          }
        }
      }
    }
  }

  /**
   * Deeply recessed gothic/medieval arched window on a Z-facing wall (depth 2 blocks for real shadows).
   */
  function drawRecessedZWindow({
    cx,
    y0,
    height,
    width = 1,
    zWall,
    dir = 1, // +1 front (+Z), -1 rear (-Z)
    frameBlock = 'minecraft:deepslate_brick_wall',
    archStair = 'minecraft:deepslate_brick_stairs',
    sillSlab = 'minecraft:deepslate_brick_slab',
    paneBlock = 'minecraft:purple_stained_glass_pane',
    backFn,
  }) {
    const hw = Math.floor(width / 2);
    const zPane = zWall - dir;
    const zBack = zWall - dir * 2;
    const outFacing = dir === 1 ? 'n' : 's';

    // Sills protruding slightly at outer face
    for (let x = cx - hw - 1; x <= cx + hw + 1; x++) {
      set(x, y0 - 1, zWall + dir, sillSlab, { half: 'top' });
    }
    // Outer shadow jambs at zWall
    for (let y = y0; y < y0 + height; y++) {
      set(cx - hw - 1, y, zWall, frameBlock);
      set(cx + hw + 1, y, zWall, frameBlock);
      for (let x = cx - hw; x <= cx + hw; x++) {
        del(x, y, zWall);
        set(x, y, zPane, typeof paneBlock === 'function' ? paneBlock(x, y, zPane) : paneBlock);
        set(x, y, zBack, resolve(backFn, x, y, zBack));
      }
    }
    // Arched top hood at zWall
    set(cx - hw - 1, y0 + height, zWall, archStair, { facing: 'e', half: 'bottom' });
    set(cx + hw + 1, y0 + height, zWall, archStair, { facing: 'w', half: 'bottom' });
    for (let x = cx - hw; x <= cx + hw; x++) {
      set(x, y0 + height, zWall, archStair, { facing: outFacing, half: 'top' });
      set(x, y0 + height, zPane, resolve(backFn, x, y0 + height, zPane));
    }
  }

  /**
   * Organic flat ground apron (snow/gravel/moss/cobble) around the footprint at Y=0.
   */
  function drawOrganicApron({ cx, cz, rx, rz, blockFn }) {
    for (let x = Math.max(0, Math.floor(cx - rx - 1)); x <= Math.min(W - 1, Math.ceil(cx + rx + 1)); x++) {
      for (let z = Math.max(0, Math.floor(cz - rz - 1)); z <= Math.min(D - 1, Math.ceil(cz + rz + 1)); z++) {
        if (has(x, 0, z)) continue;
        const nx = (x - cx) / rx;
        const nz = (z - cz) / rz;
        const wobble = (hash3(x, 0, z) - 0.5) * 0.28;
        if (nx * nx + nz * nz <= 1.0 + wobble) {
          const picked = blockFn(x, 0, z, Math.hypot(nx, nz));
          if (picked) {
            if (typeof picked === 'string') set(x, 0, z, picked);
            else set(x, 0, z, picked.blockId, picked.state);
          }
        }
      }
    }
  }

  function exportBlueprint(outPath, meta) {
    const palette = [];
    const palMap = new Map();
    const voxels = [];
    const sorted = Array.from(map.values()).sort((a, b) => a.y - b.y || a.z - b.z || a.x - b.x);
    for (const v of sorted) {
      let idx = palMap.get(v.blockId);
      if (idx === undefined) {
        idx = palette.length;
        palette.push(v.blockId);
        palMap.set(v.blockId, idx);
      }
      voxels.push(v.state ? [v.x, v.y, v.z, idx, v.state] : [v.x, v.y, v.z, idx]);
    }

    const blueprint = {
      schemaVersion: 1,
      dimensions: { x: W, y: H, z: D },
      ...meta,
      palette,
      voxels,
    };

    fs.writeFileSync(outPath, JSON.stringify(blueprint), 'utf8');

    const counts = new Map();
    for (const v of sorted) {
      counts.set(v.blockId, (counts.get(v.blockId) ?? 0) + 1);
    }
    const top = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12);
    console.log(`Generated ${outPath}: ${W}x${H}x${D}, ${sorted.length} voxels, ${palette.length} unique blocks`);
    for (const [id, c] of top) {
      const stacks = c >= 64 ? `${Math.floor(c / 64)}×64${c % 64 ? ` + ${c % 64}` : ''}` : String(c);
      console.log(`  - ${id}: ${c} (${stacks})`);
    }
    return blueprint;
  }

  return {
    W,
    H,
    D,
    map,
    set,
    del,
    has,
    fillBoxShell,
    fillSolid,
    fillOctagonShell,
    drawTransverseRoof,
    drawRecessedZWindow,
    drawOrganicApron,
    exportBlueprint,
  };
}

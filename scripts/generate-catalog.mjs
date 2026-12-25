#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outPath = path.join(rootDir, 'shared', 'block-catalog.json');

/** @type {Array<Record<string, unknown>>} */
const blocks = [];
const seen = new Set();

function addBlock(def) {
  if (seen.has(def.id)) {
    throw new Error(`Duplicate block id in catalog generator: ${def.id}`);
  }
  seen.add(def.id);
  blocks.push({
    stackSize: 64,
    ...def,
  });
}

// 1. Nine Wood Families (9 × 9 = 81 blocks)
const WOODS = [
  {
    key: 'oak',
    pt: 'Carvalho',
    en: 'Oak',
    plank: '#B9925A',
    plankAccent: '#8F6A3A',
    bark: '#6B5232',
    barkAccent: '#4D3920',
    logTop: '#C5A067',
    stripped: '#B38C54',
    logId: 'oak_log',
    strippedId: 'stripped_oak_log',
    logPt: 'Tronco de Carvalho',
    logEn: 'Oak Log',
    strippedPt: 'Tronco de Carvalho Descascado',
    strippedEn: 'Stripped Oak Log',
  },
  {
    key: 'spruce',
    pt: 'Pinheiro',
    en: 'Spruce',
    plank: '#745431',
    plankAccent: '#543A1E',
    bark: '#3B2614',
    barkAccent: '#25170B',
    logTop: '#7E5E3A',
    stripped: '#6F502F',
    logId: 'spruce_log',
    strippedId: 'stripped_spruce_log',
    logPt: 'Tronco de Pinheiro',
    logEn: 'Spruce Log',
    strippedPt: 'Tronco de Pinheiro Descascado',
    strippedEn: 'Stripped Spruce Log',
  },
  {
    key: 'birch',
    pt: 'Bétula',
    en: 'Birch',
    plank: '#D8CB9A',
    plankAccent: '#B5A674',
    bark: '#E6E4DC',
    barkAccent: '#3D3B37',
    logTop: '#D3C696',
    stripped: '#C9BA82',
    logId: 'birch_log',
    strippedId: 'stripped_birch_log',
    logPt: 'Tronco de Bétula',
    logEn: 'Birch Log',
    strippedPt: 'Tronco de Bétula Descascado',
    strippedEn: 'Stripped Birch Log',
  },
  {
    key: 'dark_oak',
    pt: 'Carvalho Escuro',
    en: 'Dark Oak',
    plank: '#442C17',
    plankAccent: '#2C1B0D',
    bark: '#302013',
    barkAccent: '#1D120A',
    logTop: '#4A311B',
    stripped: '#513B26',
    logId: 'dark_oak_log',
    strippedId: 'stripped_dark_oak_log',
    logPt: 'Tronco de Carvalho Escuro',
    logEn: 'Dark Oak Log',
    strippedPt: 'Tronco de Carvalho Escuro Descascado',
    strippedEn: 'Stripped Dark Oak Log',
  },
  {
    key: 'jungle',
    pt: 'Selva',
    en: 'Jungle',
    plank: '#A97855',
    plankAccent: '#82573A',
    bark: '#58441F',
    barkAccent: '#485A28',
    logTop: '#B58962',
    stripped: '#AF8158',
    logId: 'jungle_log',
    strippedId: 'stripped_jungle_log',
    logPt: 'Tronco de Selva',
    logEn: 'Jungle Log',
    strippedPt: 'Tronco de Selva Descascado',
    strippedEn: 'Stripped Jungle Log',
  },
  {
    key: 'acacia',
    pt: 'Acácia',
    en: 'Acacia',
    plank: '#B05D32',
    plankAccent: '#85401E',
    bark: '#69645C',
    barkAccent: '#4B4740',
    logTop: '#B66337',
    stripped: '#AE5D34',
    logId: 'acacia_log',
    strippedId: 'stripped_acacia_log',
    logPt: 'Tronco de Acácia',
    logEn: 'Acacia Log',
    strippedPt: 'Tronco de Acácia Descascado',
    strippedEn: 'Stripped Acacia Log',
  },
  {
    key: 'mangrove',
    pt: 'Mangue',
    en: 'Mangrove',
    plank: '#7A3531',
    plankAccent: '#56211E',
    bark: '#534133',
    barkAccent: '#382A20',
    logTop: '#7B3431',
    stripped: '#7D3934',
    logId: 'mangrove_log',
    strippedId: 'stripped_mangrove_log',
    logPt: 'Tronco de Mangue',
    logEn: 'Mangrove Log',
    strippedPt: 'Tronco de Mangue Descascado',
    strippedEn: 'Stripped Mangrove Log',
  },
  {
    key: 'cherry',
    pt: 'Cerejeira',
    en: 'Cherry',
    plank: '#E5B4BC',
    plankAccent: '#C58D98',
    bark: '#3C232C',
    barkAccent: '#26141B',
    logTop: '#E2B0B9',
    stripped: '#DE9FA9',
    logId: 'cherry_log',
    strippedId: 'stripped_cherry_log',
    logPt: 'Tronco de Cerejeira',
    logEn: 'Cherry Log',
    strippedPt: 'Tronco de Cerejeira Descascado',
    strippedEn: 'Stripped Cherry Log',
  },
  {
    key: 'bamboo',
    pt: 'Bambu',
    en: 'Bamboo',
    plank: '#D1BC57',
    plankAccent: '#A69032',
    bark: '#7B9B39',
    barkAccent: '#566F24',
    logTop: '#B6A84A',
    stripped: '#C6B14E',
    logId: 'bamboo_block',
    strippedId: 'stripped_bamboo_block',
    logPt: 'Bloco de Bambu',
    logEn: 'Block of Bamboo',
    strippedPt: 'Bloco de Bambu Descascado',
    strippedEn: 'Stripped Block of Bamboo',
  },
];

for (const w of WOODS) {
  addBlock({
    id: `minecraft:${w.key}_planks`,
    namePt: `Tábuas de ${w.pt}`,
    nameEn: `${w.en} Planks`,
    category: 'wood',
    shape: 'cube',
    texture: { pattern: 'planks', color: w.plank, accent: w.plankAccent },
  });
  addBlock({
    id: `minecraft:${w.logId}`,
    namePt: w.logPt,
    nameEn: w.logEn,
    category: 'wood',
    shape: 'pillar',
    texture: {
      pattern: 'log_side',
      color: w.bark,
      accent: w.barkAccent,
      topPattern: 'log_top',
      topColor: w.logTop,
      bottomPattern: 'log_top',
      bottomColor: w.logTop,
    },
  });
  addBlock({
    id: `minecraft:${w.strippedId}`,
    namePt: w.strippedPt,
    nameEn: w.strippedEn,
    category: 'wood',
    shape: 'pillar',
    texture: {
      pattern: 'stripped_log',
      color: w.stripped,
      accent: w.plankAccent,
      topPattern: 'log_top',
      topColor: w.logTop,
      bottomPattern: 'log_top',
      bottomColor: w.logTop,
    },
  });
  addBlock({
    id: `minecraft:${w.key}_stairs`,
    namePt: `Escadas de ${w.pt}`,
    nameEn: `${w.en} Stairs`,
    category: 'wood',
    shape: 'stairs',
    texture: { pattern: 'planks', color: w.plank, accent: w.plankAccent },
  });
  addBlock({
    id: `minecraft:${w.key}_slab`,
    namePt: `Laje de ${w.pt}`,
    nameEn: `${w.en} Slab`,
    category: 'wood',
    shape: 'slab',
    texture: { pattern: 'planks', color: w.plank, accent: w.plankAccent },
  });
  addBlock({
    id: `minecraft:${w.key}_fence`,
    namePt: `Cerca de ${w.pt}`,
    nameEn: `${w.en} Fence`,
    category: 'wood',
    shape: 'fence',
    texture: { pattern: 'planks', color: w.plank, accent: w.plankAccent },
  });
  addBlock({
    id: `minecraft:${w.key}_fence_gate`,
    namePt: `Portão de ${w.pt}`,
    nameEn: `${w.en} Fence Gate`,
    category: 'wood',
    shape: 'fence_gate',
    texture: { pattern: 'planks', color: w.plank, accent: w.plankAccent },
  });
  addBlock({
    id: `minecraft:${w.key}_door`,
    namePt: `Porta de ${w.pt}`,
    nameEn: `${w.en} Door`,
    category: 'wood',
    shape: 'door',
    texture: { pattern: 'door', color: w.plank, accent: w.plankAccent },
  });
  addBlock({
    id: `minecraft:${w.key}_trapdoor`,
    namePt: `Alçapão de ${w.pt}`,
    nameEn: `${w.en} Trapdoor`,
    category: 'wood',
    shape: 'trapdoor',
    texture: { pattern: 'trapdoor', color: w.plank, accent: w.plankAccent },
  });
}

// 2. Stone, Masonry, Deepslate, Basalt & Copper Families
const STONE_FAMILIES = [
  {
    id: 'cobblestone',
    stem: 'cobblestone',
    pt: 'Pedregulho',
    ptOf: 'de Pedregulho',
    en: 'Cobblestone',
    pattern: 'cobble',
    color: '#808080',
    accent: '#545454',
    variants: ['stairs', 'slab', 'wall'],
  },
  {
    id: 'mossy_cobblestone',
    stem: 'mossy_cobblestone',
    pt: 'Pedregulho Musgoso',
    ptOf: 'de Pedregulho Musgoso',
    en: 'Mossy Cobblestone',
    pattern: 'mossy_cobble',
    color: '#737E69',
    accent: '#4C653A',
    variants: ['stairs', 'slab', 'wall'],
  },
  {
    id: 'stone',
    stem: 'stone',
    pt: 'Pedra',
    ptOf: 'de Pedra',
    en: 'Stone',
    pattern: 'stone',
    color: '#848484',
    accent: '#686868',
    variants: ['stairs', 'slab'],
  },
  {
    id: 'smooth_stone',
    stem: 'smooth_stone',
    pt: 'Pedra Lisa',
    ptOf: 'de Pedra Lisa',
    en: 'Smooth Stone',
    pattern: 'smooth_stone',
    color: '#9F9F9F',
    accent: '#7D7D7D',
    variants: ['slab'],
  },
  {
    id: 'stone_bricks',
    stem: 'stone_brick',
    pt: 'Tijolos de Pedra',
    ptOf: 'de Tijolos de Pedra',
    en: 'Stone Bricks',
    enSingular: 'Stone Brick',
    pattern: 'stone_bricks',
    color: '#7D7E7F',
    accent: '#555657',
    variants: ['stairs', 'slab', 'wall'],
  },
  {
    id: 'mossy_stone_bricks',
    stem: 'mossy_stone_brick',
    pt: 'Tijolos de Pedra Musgosos',
    ptOf: 'de Tijolos de Pedra Musgosos',
    en: 'Mossy Stone Bricks',
    enSingular: 'Mossy Stone Brick',
    pattern: 'mossy_bricks',
    color: '#717B69',
    accent: '#4A633A',
    variants: ['stairs', 'slab', 'wall'],
  },
  {
    id: 'cracked_stone_bricks',
    stem: 'cracked_stone_brick',
    pt: 'Tijolos de Pedra Rachados',
    ptOf: 'de Tijolos de Pedra Rachados',
    en: 'Cracked Stone Bricks',
    pattern: 'stone_bricks',
    color: '#747577',
    accent: '#3F4042',
    variants: [],
  },
  {
    id: 'deepslate',
    stem: 'deepslate',
    pt: 'Ardósia Profunda',
    ptOf: 'de Ardósia Profunda',
    en: 'Deepslate',
    pattern: 'stone',
    color: '#505256',
    accent: '#35373B',
    shape: 'pillar',
    variants: [],
  },
  {
    id: 'cobbled_deepslate',
    stem: 'cobbled_deepslate',
    pt: 'Ardósia Profunda Pedregosa',
    ptOf: 'de Ardósia Profunda Pedregosa',
    en: 'Cobbled Deepslate',
    pattern: 'cobble',
    color: '#4C4E52',
    accent: '#2D2F33',
    variants: ['stairs', 'slab', 'wall'],
  },
  {
    id: 'deepslate_bricks',
    stem: 'deepslate_brick',
    pt: 'Tijolos de Ardósia Profunda',
    ptOf: 'de Tijolos de Ardósia Profunda',
    en: 'Deepslate Bricks',
    enSingular: 'Deepslate Brick',
    pattern: 'deepslate_bricks',
    color: '#47494E',
    accent: '#282A2F',
    variants: ['stairs', 'slab', 'wall'],
  },
  {
    id: 'deepslate_tiles',
    stem: 'deepslate_tile',
    pt: 'Ladrilhos de Ardósia Profunda',
    ptOf: 'de Ladrilhos de Ardósia Profunda',
    en: 'Deepslate Tiles',
    enSingular: 'Deepslate Tile',
    pattern: 'deepslate_tiles',
    color: '#3A3C42',
    accent: '#1F2126',
    variants: ['stairs', 'slab', 'wall'],
  },
  {
    id: 'andesite',
    stem: 'andesite',
    pt: 'Andesito',
    ptOf: 'de Andesito',
    en: 'Andesite',
    pattern: 'stone',
    color: '#8A8C8D',
    accent: '#6F7274',
    variants: ['stairs', 'slab', 'wall'],
  },
  {
    id: 'polished_andesite',
    stem: 'polished_andesite',
    pt: 'Andesito Polido',
    ptOf: 'de Andesito Polido',
    en: 'Polished Andesite',
    pattern: 'smooth_stone',
    color: '#8F9394',
    accent: '#6D7173',
    variants: ['stairs', 'slab'],
  },
  {
    id: 'diorite',
    stem: 'diorite',
    pt: 'Diorito',
    ptOf: 'de Diorito',
    en: 'Diorite',
    pattern: 'cobble',
    color: '#C7C7C9',
    accent: '#8D8D93',
    variants: ['stairs', 'slab', 'wall'],
  },
  {
    id: 'granite',
    stem: 'granite',
    pt: 'Granito',
    ptOf: 'de Granito',
    en: 'Granite',
    pattern: 'stone',
    color: '#9A6C59',
    accent: '#764E3E',
    variants: ['stairs', 'slab', 'wall'],
  },
  {
    id: 'bricks',
    stem: 'brick',
    pt: 'Tijolos',
    ptOf: 'de Tijolos',
    en: 'Bricks',
    enSingular: 'Brick',
    pattern: 'bricks',
    color: '#9B5644',
    accent: '#C4BCB1',
    variants: ['stairs', 'slab', 'wall'],
  },
  {
    id: 'mud_bricks',
    stem: 'mud_brick',
    pt: 'Tijolos de Barro',
    ptOf: 'de Tijolos de Barro',
    en: 'Mud Bricks',
    enSingular: 'Mud Brick',
    pattern: 'stone_bricks',
    color: '#8C6A52',
    accent: '#644A39',
    variants: ['stairs', 'slab', 'wall'],
  },
  {
    id: 'sandstone',
    stem: 'sandstone',
    pt: 'Arenito',
    ptOf: 'de Arenito',
    en: 'Sandstone',
    pattern: 'smooth_stone',
    color: '#DECFA0',
    accent: '#C1AF7D',
    variants: ['stairs', 'slab', 'wall'],
  },
  {
    id: 'quartz_block',
    stem: 'quartz',
    pt: 'Bloco de Quartzo',
    ptOf: 'de Quartzo',
    en: 'Block of Quartz',
    enSingular: 'Quartz',
    pattern: 'smooth_stone',
    color: '#ECE7DF',
    accent: '#D5CEC3',
    variants: ['stairs', 'slab'],
  },
  {
    id: 'blackstone',
    stem: 'blackstone',
    pt: 'Pedra Negra',
    ptOf: 'de Pedra Negra',
    en: 'Blackstone',
    pattern: 'cobble',
    color: '#2D272E',
    accent: '#18141A',
    variants: ['stairs', 'slab', 'wall'],
  },
  {
    id: 'polished_blackstone_bricks',
    stem: 'polished_blackstone_brick',
    pt: 'Tijolos de Pedra Negra Polida',
    ptOf: 'de Tijolos de Pedra Negra',
    en: 'Polished Blackstone Bricks',
    enSingular: 'Polished Blackstone Brick',
    pattern: 'deepslate_bricks',
    color: '#342E38',
    accent: '#1D1821',
    variants: ['stairs', 'slab', 'wall'],
  },
  {
    id: 'tuff',
    stem: 'tuff',
    pt: 'Tufo',
    ptOf: 'de Tufo',
    en: 'Tuff',
    pattern: 'stone',
    color: '#6C6D66',
    accent: '#52534D',
    variants: ['stairs', 'slab', 'wall'],
  },
  {
    id: 'calcite',
    stem: 'calcite',
    pt: 'Calcita',
    ptOf: 'de Calcita',
    en: 'Calcite',
    pattern: 'stone',
    color: '#E2E3DD',
    accent: '#C4C6BE',
    variants: [],
  },
  {
    id: 'basalt',
    stem: 'basalt',
    pt: 'Basalto',
    ptOf: 'de Basalto',
    en: 'Basalt',
    pattern: 'basalt',
    color: '#515259',
    accent: '#323338',
    shape: 'pillar',
    variants: [],
  },
  {
    id: 'polished_basalt',
    stem: 'polished_basalt',
    pt: 'Basalto Polido',
    ptOf: 'de Basalto Polido',
    en: 'Polished Basalt',
    pattern: 'basalt',
    color: '#606168',
    accent: '#3B3C42',
    shape: 'pillar',
    variants: [],
  },
  {
    id: 'copper_block',
    stem: 'copper',
    pt: 'Bloco de Cobre',
    ptOf: 'de Cobre',
    en: 'Block of Copper',
    pattern: 'copper',
    color: '#C26B4C',
    accent: '#9A4D33',
    variants: [],
  },
  {
    id: 'cut_copper',
    stem: 'cut_copper',
    pt: 'Cobre Lapidado',
    ptOf: 'de Cobre Lapidado',
    en: 'Cut Copper',
    pattern: 'copper',
    color: '#BF6B4E',
    accent: '#8D4730',
    variants: ['stairs', 'slab'],
  },
  {
    id: 'oxidized_cut_copper',
    stem: 'oxidized_cut_copper',
    pt: 'Cobre Lapidado Oxidado',
    ptOf: 'de Cobre Oxidado',
    en: 'Oxidized Cut Copper',
    pattern: 'copper',
    color: '#4F9E83',
    accent: '#35745F',
    variants: ['stairs', 'slab'],
  },
];

for (const s of STONE_FAMILIES) {
  addBlock({
    id: `minecraft:${s.id}`,
    namePt: s.pt,
    nameEn: s.en,
    category: 'stone',
    shape: s.shape ?? 'cube',
    texture: { pattern: s.pattern, color: s.color, accent: s.accent },
  });
  const enBase = s.enSingular ?? s.en;
  for (const v of s.variants) {
    if (v === 'stairs') {
      addBlock({
        id: `minecraft:${s.stem}_stairs`,
        namePt: `Escadas ${s.ptOf}`,
        nameEn: `${enBase} Stairs`,
        category: 'stone',
        shape: 'stairs',
        texture: { pattern: s.pattern, color: s.color, accent: s.accent },
      });
    } else if (v === 'slab') {
      addBlock({
        id: `minecraft:${s.stem}_slab`,
        namePt: `Laje ${s.ptOf}`,
        nameEn: `${enBase} Slab`,
        category: 'stone',
        shape: 'slab',
        texture: { pattern: s.pattern, color: s.color, accent: s.accent },
      });
    } else if (v === 'wall') {
      addBlock({
        id: `minecraft:${s.stem}_wall`,
        namePt: `Muro ${s.ptOf}`,
        nameEn: `${enBase} Wall`,
        category: 'stone',
        shape: 'wall',
        texture: { pattern: s.pattern, color: s.color, accent: s.accent },
      });
    }
  }
}

// 3. Glass & Glass Panes (16 blocks)
const GLASS_COLORS = [
  { key: '', pt: '', en: '', color: '#C8E6F5', accent: '#E8F7FF' },
  { key: 'white', pt: 'Branco', en: 'White', color: '#E8EDF0', accent: '#FFFFFF' },
  { key: 'light_gray', pt: 'Cinza Claro', en: 'Light Gray', color: '#A5AEB5', accent: '#CCD4DA' },
  { key: 'gray', pt: 'Cinza', en: 'Gray', color: '#5D6670', accent: '#818C97' },
  { key: 'black', pt: 'Preto', en: 'Black', color: '#262A30', accent: '#454C56' },
  { key: 'brown', pt: 'Marrom', en: 'Brown', color: '#7D5438', accent: '#A67554' },
  { key: 'blue', pt: 'Azul', en: 'Blue', color: '#4575C7', accent: '#7CA4E8' },
  { key: 'cyan', pt: 'Ciano', en: 'Cyan', color: '#3996A8', accent: '#6FC4D4' },
];

for (const g of GLASS_COLORS) {
  const glassId = g.key ? `${g.key}_stained_glass` : 'glass';
  const paneId = g.key ? `${g.key}_stained_glass_pane` : 'glass_pane';
  addBlock({
    id: `minecraft:${glassId}`,
    namePt: g.pt ? `Vidro Tingido de ${g.pt}` : 'Vidro',
    nameEn: g.en ? `${g.en} Stained Glass` : 'Glass',
    category: 'glass',
    shape: 'cube',
    texture: { pattern: 'glass', color: g.color, accent: g.accent, transparent: true },
  });
  addBlock({
    id: `minecraft:${paneId}`,
    namePt: g.pt ? `Vidraça Tingida de ${g.pt}` : 'Vidraça',
    nameEn: g.en ? `${g.en} Stained Glass Pane` : 'Glass Pane',
    category: 'glass',
    shape: 'pane',
    texture: { pattern: 'glass', color: g.color, accent: g.accent, transparent: true },
  });
}

// 4. Colored Blocks: Concrete, Wool, Terracotta, Carpet (4 × 10 = 40 + base terracotta = 41)
addBlock({
  id: 'minecraft:terracotta',
  namePt: 'Terracota',
  nameEn: 'Terracotta',
  category: 'color',
  shape: 'cube',
  texture: { pattern: 'terracotta', color: '#995D44', accent: '#834D37' },
});

const PALETTE_COLORS = [
  { key: 'white', ptF: 'Branca', ptM: 'Branco', en: 'White', wool: '#ECEEEF', concrete: '#D5D9DB', terra: '#D1B1A1' },
  { key: 'light_gray', ptF: 'Cinza Claro', ptM: 'Cinza Claro', en: 'Light Gray', wool: '#989994', concrete: '#82827C', terra: '#876B62' },
  { key: 'gray', ptF: 'Cinza', ptM: 'Cinza', en: 'Gray', wool: '#484D51', concrete: '#393E43', terra: '#3A2923' },
  { key: 'black', ptF: 'Preta', ptM: 'Preto', en: 'Black', wool: '#1D1D22', concrete: '#131418', terra: '#251610' },
  { key: 'brown', ptF: 'Marrom', ptM: 'Marrom', en: 'Brown', wool: '#724728', concrete: '#603B20', terra: '#4D3224' },
  { key: 'red', ptF: 'Vermelha', ptM: 'Vermelho', en: 'Red', wool: '#A52B25', concrete: '#8E211D', terra: '#8F3C2E' },
  { key: 'orange', ptF: 'Laranja', ptM: 'Laranja', en: 'Orange', wool: '#E8731E', concrete: '#D9600E', terra: '#A25326' },
  { key: 'yellow', ptF: 'Amarela', ptM: 'Amarelo', en: 'Yellow', wool: '#F3C72F', concrete: '#E6AF1A', terra: '#BA8523' },
  { key: 'green', ptF: 'Verde', ptM: 'Verde', en: 'Green', wool: '#536D1C', concrete: '#465B16', terra: '#4C532A' },
  { key: 'blue', ptF: 'Azul', ptM: 'Azul', en: 'Blue', wool: '#35489D', concrete: '#2C3B88', terra: '#4A3C5B' },
];

for (const c of PALETTE_COLORS) {
  addBlock({
    id: `minecraft:${c.key}_concrete`,
    namePt: `Concreto ${c.ptM}`,
    nameEn: `${c.en} Concrete`,
    category: 'color',
    shape: 'cube',
    texture: { pattern: 'concrete', color: c.concrete, accent: c.wool },
  });
  addBlock({
    id: `minecraft:${c.key}_wool`,
    namePt: `Lã ${c.ptF}`,
    nameEn: `${c.en} Wool`,
    category: 'color',
    shape: 'cube',
    texture: { pattern: 'wool', color: c.wool, accent: c.concrete },
  });
  addBlock({
    id: `minecraft:${c.key}_terracotta`,
    namePt: `Terracota ${c.ptF}`,
    nameEn: `${c.en} Terracotta`,
    category: 'color',
    shape: 'cube',
    texture: { pattern: 'terracotta', color: c.terra, accent: c.concrete },
  });
  addBlock({
    id: `minecraft:${c.key}_carpet`,
    namePt: `Tapete ${c.ptM}`,
    nameEn: `${c.en} Carpet`,
    category: 'color',
    shape: 'carpet',
    texture: { pattern: 'wool', color: c.wool, accent: c.concrete },
  });
}

// 5. Nature & Terrain (17 blocks)
const NATURE_BLOCKS = [
  {
    id: 'minecraft:grass_block',
    namePt: 'Bloco de Grama',
    nameEn: 'Grass Block',
    shape: 'cube',
    texture: {
      pattern: 'grass_side',
      color: '#845E3F',
      accent: '#5E9B3A',
      topPattern: 'grass_top',
      topColor: '#66A63E',
      bottomPattern: 'dirt',
      bottomColor: '#845E3F',
    },
  },
  { id: 'minecraft:dirt', namePt: 'Terra', nameEn: 'Dirt', shape: 'cube', texture: { pattern: 'dirt', color: '#866043', accent: '#68482F' } },
  { id: 'minecraft:coarse_dirt', namePt: 'Terra Infértil', nameEn: 'Coarse Dirt', shape: 'cube', texture: { pattern: 'dirt', color: '#75533A', accent: '#524033' } },
  { id: 'minecraft:sand', namePt: 'Areia', nameEn: 'Sand', shape: 'cube', texture: { pattern: 'sand', color: '#DFD2A0', accent: '#C4B37A' } },
  { id: 'minecraft:gravel', namePt: 'Cascalho', nameEn: 'Gravel', shape: 'cube', texture: { pattern: 'cobble', color: '#848080', accent: '#625E5F' } },
  { id: 'minecraft:snow_block', namePt: 'Bloco de Neve', nameEn: 'Snow Block', shape: 'cube', texture: { pattern: 'sand', color: '#F0F6FA', accent: '#D6E4EE' } },
  { id: 'minecraft:oak_leaves', namePt: 'Folhas de Carvalho', nameEn: 'Oak Leaves', shape: 'cube', texture: { pattern: 'leaves', color: '#4A822E', accent: '#2E591A', transparent: true } },
  { id: 'minecraft:spruce_leaves', namePt: 'Folhas de Pinheiro', nameEn: 'Spruce Leaves', shape: 'cube', texture: { pattern: 'leaves', color: '#395C3A', accent: '#233D26', transparent: true } },
  { id: 'minecraft:birch_leaves', namePt: 'Folhas de Bétula', nameEn: 'Birch Leaves', shape: 'cube', texture: { pattern: 'leaves', color: '#618C42', accent: '#42662B', transparent: true } },
  { id: 'minecraft:azalea_leaves', namePt: 'Folhas de Azaleia', nameEn: 'Azalea Leaves', shape: 'cube', texture: { pattern: 'leaves', color: '#577E34', accent: '#9B487B', transparent: true } },
  { id: 'minecraft:cherry_leaves', namePt: 'Folhas de Cerejeira', nameEn: 'Cherry Leaves', shape: 'cube', texture: { pattern: 'leaves', color: '#F2B8C9', accent: '#D689A4', transparent: true } },
  { id: 'minecraft:moss_block', namePt: 'Bloco de Musgo', nameEn: 'Moss Block', shape: 'cube', texture: { pattern: 'grass_top', color: '#5A7E2F', accent: '#3F5D1E' } },
  {
    id: 'minecraft:hay_block',
    namePt: 'Fardo de Feno',
    nameEn: 'Hay Bale',
    shape: 'pillar',
    texture: {
      pattern: 'hay_side',
      color: '#C7A330',
      accent: '#A13426',
      topPattern: 'sand',
      topColor: '#CFAF3F',
      bottomPattern: 'sand',
      bottomColor: '#CFAF3F',
    },
  },
  { id: 'minecraft:poppy', namePt: 'Papoula', nameEn: 'Poppy', shape: 'cross', texture: { pattern: 'flower', color: '#D92E28', accent: '#3F7A28', transparent: true } },
  { id: 'minecraft:dandelion', namePt: 'Dente-de-Leão', nameEn: 'Dandelion', shape: 'cross', texture: { pattern: 'flower', color: '#F2D030', accent: '#3F7A28', transparent: true } },
  { id: 'minecraft:fern', namePt: 'Samambaia', nameEn: 'Fern', shape: 'cross', texture: { pattern: 'flower', color: '#4B8230', accent: '#2D591B', transparent: true } },
  { id: 'minecraft:sweet_berry_bush', namePt: 'Arbusto de Bagas Doces', nameEn: 'Sweet Berry Bush', shape: 'cross', texture: { pattern: 'flower', color: '#A52430', accent: '#2F5E2B', transparent: true } },
];

for (const n of NATURE_BLOCKS) {
  addBlock({ category: 'nature', ...n });
}

// 6. Lighting & Utilities (18 blocks)
const UTILITY_BLOCKS = [
  { id: 'minecraft:lantern', namePt: 'Lanterna', nameEn: 'Lantern', shape: 'lantern', texture: { pattern: 'lantern', color: '#FFB84D', accent: '#3E434D' } },
  { id: 'minecraft:soul_lantern', namePt: 'Lanterna das Almas', nameEn: 'Soul Lantern', shape: 'lantern', texture: { pattern: 'lantern', color: '#58E6EE', accent: '#353C46' } },
  { id: 'minecraft:torch', namePt: 'Tocha', nameEn: 'Torch', shape: 'torch', texture: { pattern: 'torch', color: '#FFB73B', accent: '#6E4C2B' } },
  { id: 'minecraft:glowstone', namePt: 'Pedra Luminosa', nameEn: 'Glowstone', shape: 'cube', texture: { pattern: 'cobble', color: '#E8BC64', accent: '#9B6B28' } },
  { id: 'minecraft:sea_lantern', namePt: 'Lanterna do Mar', nameEn: 'Sea Lantern', shape: 'cube', texture: { pattern: 'smooth_stone', color: '#BCE8E0', accent: '#75B8B0' } },
  { id: 'minecraft:campfire', namePt: 'Fogueira', nameEn: 'Campfire', shape: 'slab', texture: { pattern: 'campfire', color: '#FF8524', accent: '#5D3C1E' } },
  { id: 'minecraft:chain', namePt: 'Corrente', nameEn: 'Chain', shape: 'torch', texture: { pattern: 'chain', color: '#4D5563', accent: '#272C35' } },
  { id: 'minecraft:iron_bars', namePt: 'Barras de Ferro', nameEn: 'Iron Bars', shape: 'pane', texture: { pattern: 'iron_bars', color: '#9DA3AB', accent: '#525760', transparent: true } },
  { id: 'minecraft:ladder', namePt: 'Escada de Mão', nameEn: 'Ladder', shape: 'trapdoor', texture: { pattern: 'ladder', color: '#B4884E', accent: '#785629', transparent: true } },
  { id: 'minecraft:barrel', namePt: 'Barril', nameEn: 'Barrel', shape: 'cube', texture: { pattern: 'barrel', color: '#86633E', accent: '#4C4F54', topPattern: 'log_top', topColor: '#765432' } },
  { id: 'minecraft:chest', namePt: 'Baú', nameEn: 'Chest', shape: 'cube', texture: { pattern: 'chest', color: '#A6722E', accent: '#3F2B10' } },
  { id: 'minecraft:crafting_table', namePt: 'Bancada de Trabalho', nameEn: 'Crafting Table', shape: 'cube', texture: { pattern: 'crafting', color: '#A5713E', accent: '#593A1D', topPattern: 'crafting', topColor: '#B8844E' } },
  { id: 'minecraft:furnace', namePt: 'Fornalha', nameEn: 'Furnace', shape: 'cube', texture: { pattern: 'furnace', color: '#7D7E80', accent: '#2F3033', topPattern: 'smooth_stone', topColor: '#8B8C8E' } },
  { id: 'minecraft:bookshelf', namePt: 'Estante de Livros', nameEn: 'Bookshelf', shape: 'cube', texture: { pattern: 'bookshelf', color: '#B9925A', accent: '#8F3228', topPattern: 'planks', topColor: '#B9925A' } },
  { id: 'minecraft:flower_pot', namePt: 'Vaso de Flor', nameEn: 'Flower Pot', shape: 'lantern', texture: { pattern: 'terracotta', color: '#96543E', accent: '#5D3325' } },
  { id: 'minecraft:red_bed', namePt: 'Cama Vermelha', nameEn: 'Red Bed', shape: 'bed', stackSize: 1, texture: { pattern: 'bed', color: '#B32E29', accent: '#EDEFF0' } },
  { id: 'minecraft:white_bed', namePt: 'Cama Branca', nameEn: 'White Bed', shape: 'bed', stackSize: 1, texture: { pattern: 'bed', color: '#E8ECEF', accent: '#B88D56' } },
  { id: 'minecraft:blue_bed', namePt: 'Cama Azul', nameEn: 'Blue Bed', shape: 'bed', stackSize: 1, texture: { pattern: 'bed', color: '#3751A8', accent: '#EDEFF0' } },
];

for (const u of UTILITY_BLOCKS) {
  addBlock({ category: 'utility', ...u });
}

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(
  outPath,
  JSON.stringify({ schemaVersion: 1, blockCount: blocks.length, blocks }, null, 2) + '\n',
  'utf8',
);

console.log(`Generated ${blocks.length} canonical blocks → ${path.relative(rootDir, outPath)}`);

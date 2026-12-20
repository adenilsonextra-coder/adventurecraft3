/**
 * Biblioteca procedural de texturas de blocos e regras de material portadas do repositório
 * `knunisonhos-create/criador-de-blocos-e-assets` (`biomeTextures.ts` + `proceduralTextures.ts`),
 * adaptada para execução síncrona e geração exclusivamente de blocos de SUPERFÍCIE
 * (sem blocos subterrâneos/'interno').
 *
 * Cada tipo de solo recebe:
 *   - Padrão procedural autêntico do repositório (grama, terra, podzol, micélio, lama, argila,
 *     pedra, pedregulho, granito, andesito, basalto, arenito, areia, cascalho, neve, gelo,
 *     musgo, raízes de mangue, rocha vulcânica, cristal de ametista, etc.).
 *   - Face lateral de superfície (`buildSurfaceSideCanvas`): borda granulada de 4 px amostrada
 *     diretamente da textura do topo sobre o solo base correspondente.
 *   - Mapa de relevo (`generateBumpCanvasFromCanvas`) em escala de cinza para bumpMap.
 */

import type { DefinicaoTile } from '../tipos';
import { hashSeed, hexParaRgb, mulberry32 } from '../gen/ruido';

/** Parâmetros padrão de material vindos do criador-de-blocos-e-assets. */
export const MATERIAL_BLOCO_PADRAO = {
  pixelated: true,
  roughness: 0.85,
  metalness: 0.04,
  bumpScale: 0.28 * 0.08,
} as const;

export type IdPadraoBloco =
  | 'grass'
  | 'dirt'
  | 'coarse_dirt'
  | 'rooted_dirt'
  | 'podzol'
  | 'mycelium'
  | 'mud'
  | 'packed_mud'
  | 'clay'
  | 'farmland'
  | 'dirt_path'
  | 'moss'
  | 'pale_moss'
  | 'dry_soil'
  | 'cracked_soil'
  | 'wet_soil'
  | 'packed_dirt'
  | 'rocky_dirt'
  | 'fertile_soil'
  | 'stone'
  | 'cobblestone'
  | 'mossy_cobblestone'
  | 'granite'
  | 'andesite'
  | 'tuff'
  | 'calcite'
  | 'deepslate'
  | 'basalt'
  | 'blackstone'
  | 'volcanic_rock'
  | 'limestone'
  | 'rocky_sandstone'
  | 'mountain_rock'
  | 'cliff_rock'
  | 'rocky_gravel'
  | 'sand'
  | 'red_sand'
  | 'gravel'
  | 'sandstone'
  | 'red_sandstone'
  | 'packed_sand'
  | 'wet_sand'
  | 'beach_sand'
  | 'desert_dirt'
  | 'snow'
  | 'snow_block'
  | 'powder_snow'
  | 'ice'
  | 'packed_ice'
  | 'blue_ice'
  | 'frost_ice'
  | 'cracked_ice'
  | 'frozen_soil'
  | 'snowy_dirt'
  | 'forest_soil'
  | 'wet_forest_soil'
  | 'dry_forest_soil'
  | 'leaf_dirt'
  | 'mossy_dirt'
  | 'mangrove_roots'
  | 'muddy_mangrove_roots'
  | 'mangrove_mud'
  | 'swamp_soil'
  | 'waterlogged_soil'
  | 'brown_mushroom'
  | 'red_mushroom'
  | 'fractured_rock'
  | 'sedimentary_rock'
  | 'calcareous_rock'
  | 'cave_stone'
  | 'deep_stone'
  | 'cave_gravel'
  | 'amethyst_crystal'
  | 'mossy_stone'
  | 'dark_stone'
  | 'scorched_soil'
  | 'volcanic_dirt'
  | 'volcanic_ash'
  | 'wood';

export interface ConfigTexturaTile {
  padrao: IdPadraoBloco;
  /** Quando true, compõe a borda granulada de 4 px do topo na face lateral (estilo superfície). */
  bordaSuperficie: boolean;
  /** Peso de harmonização cromática com `def.cor` (0 = cor pura do repo, 1 = matiz total do tile). */
  pesoCorTopo: number;
  /** Peso de harmonização cromática com `def.corLateralFinal` na base lateral. */
  pesoCorLado: number;
  /** Semente opcional para manter variação determinística. */
  bandaBorda?: number;
}

export interface FacesBlocoCanvas {
  topo: HTMLCanvasElement;
  lado: HTMLCanvasElement;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [canvas, ctx];
}

function noisyCanvas(
  size: number,
  baseHex: string,
  variance: number,
  seed: number,
  accents: Array<{ hex: string; chance: number }> = [],
): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size);
  const rand = mulberry32(seed);
  const [r0, g0, b0] = hexParaRgb(baseHex);
  const parsed = accents.map((a) => ({ rgb: hexParaRgb(a.hex), chance: a.chance }));
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    let br = r0;
    let bg = g0;
    let bb = b0;
    const roll = rand();
    let acc = 0;
    for (let j = 0; j < parsed.length; j++) {
      acc += parsed[j].chance;
      if (roll < acc) {
        [br, bg, bb] = parsed[j].rgb;
        break;
      }
    }
    const d = (rand() - 0.5) * 2 * variance;
    img.data[i] = clampByte(br + d);
    img.data[i + 1] = clampByte(bg + d);
    img.data[i + 2] = clampByte(bb + d);
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeDirtCanvas(size: number, seed = 202, base = '#835a38', accent = '#614128'): HTMLCanvasElement {
  return noisyCanvas(size, base, 20, seed, [{ hex: accent, chance: 0.24 }]);
}

function makeCrackedCanvas(
  size: number,
  baseHex: string,
  crackHex: string,
  variance: number,
  seed: number,
  crackCount: number,
  accentHex?: string,
): HTMLCanvasElement {
  const canvas = noisyCanvas(
    size,
    baseHex,
    variance,
    seed,
    accentHex ? [{ hex: accentHex, chance: 0.22 }] : [],
  );
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(seed + 71);
  ctx.fillStyle = crackHex;
  for (let c = 0; c < crackCount; c++) {
    let x = Math.floor(rand() * size);
    let y = Math.floor(rand() * size);
    const len = Math.max(3, Math.floor(size * (0.28 + rand() * 0.35)));
    for (let s = 0; s < len; s++) {
      ctx.fillRect((x + size) % size, (y + size) % size, 1, 1);
      const r = rand();
      if (r < 0.38) x += 1;
      else if (r < 0.72) y += 1;
      else if (r < 0.86) x -= 1;
      else y -= 1;
    }
  }
  return canvas;
}

function makeRootedCanvas(
  size: number,
  baseHex: string,
  rootHex: string,
  rootDarkHex: string,
  seed: number,
  density = 0.24,
  highlightHex?: string,
): HTMLCanvasElement {
  const canvas = noisyCanvas(
    size,
    baseHex,
    18,
    seed,
    highlightHex ? [{ hex: highlightHex, chance: 0.14 }] : [],
  );
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(seed + 37);
  const strands = Math.max(3, Math.round(size * density * 2.2));
  for (let s = 0; s < strands; s++) {
    let x = Math.floor(rand() * size);
    let y = Math.floor(rand() * size);
    const len = Math.max(4, Math.floor(size * (0.45 + rand() * 0.45)));
    for (let k = 0; k < len; k++) {
      ctx.fillStyle = k % 3 === 0 ? rootDarkHex : rootHex;
      ctx.fillRect((x + size) % size, (y + size) % size, 1, 1);
      if (rand() > 0.45) y += 1;
      else x += rand() > 0.5 ? 1 : -1;
    }
  }
  return canvas;
}

function makeCobbleCanvas(
  size: number,
  baseHex: string,
  mortarHex: string,
  lightHex: string,
  seed: number,
  mossHex?: string,
): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size);
  const rand = mulberry32(seed);
  const cells = size <= 8 ? 3 : size <= 16 ? 5 : 7;
  const pts: Array<{ x: number; y: number; tone: number; moss: boolean }> = [];
  for (let cy = 0; cy < cells; cy++) {
    for (let cx = 0; cx < cells; cx++) {
      pts.push({
        x: ((cx + 0.18 + rand() * 0.64) / cells) * size,
        y: ((cy + 0.18 + rand() * 0.64) / cells) * size,
        tone: (rand() - 0.5) * 30,
        moss: Boolean(mossHex && rand() < 0.34),
      });
    }
  }
  const [br, bg, bb] = hexParaRgb(baseHex);
  const [mr, mg, mb] = hexParaRgb(mortarHex);
  const [lr, lg, lb] = hexParaRgb(lightHex);
  const [msr, msg, msb] = mossHex ? hexParaRgb(mossHex) : [0, 0, 0];
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let d1 = 9999;
      let d2 = 9999;
      let best = pts[0];
      for (let k = 0; k < pts.length; k++) {
        const p = pts[k];
        let dx = Math.abs(x + 0.5 - p.x);
        let dy = Math.abs(y + 0.5 - p.y);
        if (dx > size * 0.5) dx = size - dx;
        if (dy > size * 0.5) dy = size - dy;
        const d = Math.hypot(dx, dy);
        if (d < d1) {
          d2 = d1;
          d1 = d;
          best = p;
        } else if (d < d2) {
          d2 = d;
        }
      }
      const idx = (y * size + x) * 4;
      const border = d2 - d1;
      const noise = (rand() - 0.5) * 14;
      if (border < Math.max(0.75, size * 0.055)) {
        if (best.moss && rand() < 0.68) {
          img.data[idx] = clampByte(msr + noise);
          img.data[idx + 1] = clampByte(msg + noise);
          img.data[idx + 2] = clampByte(msb + noise);
        } else {
          img.data[idx] = clampByte(mr + noise * 0.6);
          img.data[idx + 1] = clampByte(mg + noise * 0.6);
          img.data[idx + 2] = clampByte(mb + noise * 0.6);
        }
      } else {
        const topBias = border < size * 0.13 && y + 0.5 < best.y ? 0.35 : 0;
        const useMoss = best.moss && border < size * 0.15 && rand() < 0.42;
        if (useMoss) {
          img.data[idx] = clampByte(msr + noise + 8);
          img.data[idx + 1] = clampByte(msg + noise + 8);
          img.data[idx + 2] = clampByte(msb + noise + 8);
        } else {
          img.data[idx] = clampByte(br + (lr - br) * topBias + best.tone + noise);
          img.data[idx + 1] = clampByte(bg + (lg - bg) * topBias + best.tone + noise);
          img.data[idx + 2] = clampByte(bb + (lb - bb) * topBias + best.tone + noise);
        }
      }
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeStrataCanvas(
  size: number,
  colors: string[],
  seed: number,
  variance = 12,
  vertical = false,
): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size);
  const rand = mulberry32(seed);
  const parsed = colors.map(hexParaRgb);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const coord = vertical ? x : y;
      const wobble = Math.sin((vertical ? y : x) * 0.45 + seed * 0.1) * 0.8;
      const bandIdx =
        Math.floor(Math.abs(coord + wobble + (rand() - 0.5) * 0.7) * (parsed.length / size) * 2) %
        parsed.length;
      const [r, g, b] = parsed[bandIdx];
      const d = (rand() - 0.5) * 2 * variance;
      const i = (y * size + x) * 4;
      img.data[i] = clampByte(r + d);
      img.data[i + 1] = clampByte(g + d);
      img.data[i + 2] = clampByte(b + d);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeFarmlandCanvas(size: number, seed: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size);
  const rand = mulberry32(seed);
  const img = ctx.createImageData(size, size);
  const [lr, lg, lb] = hexParaRgb('#6d4628');
  const [dr, dg, db] = hexParaRgb('#462b17');
  for (let y = 0; y < size; y++) {
    const furrow = y % 4 === 1 || y % 4 === 2;
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const d = (rand() - 0.5) * 20;
      img.data[i] = clampByte((furrow ? dr : lr) + d);
      img.data[i + 1] = clampByte((furrow ? dg : lg) + d);
      img.data[i + 2] = clampByte((furrow ? db : lb) + d);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makePebblesCanvas(
  size: number,
  bgHex: string,
  pebbleHexes: string[],
  seed: number,
  density = 18,
): HTMLCanvasElement {
  const canvas = noisyCanvas(size, bgHex, 16, seed);
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(seed + 19);
  const count = Math.max(6, Math.round((size / 16) * density));
  for (let k = 0; k < count; k++) {
    const px = Math.floor(rand() * size);
    const py = Math.floor(rand() * size);
    const pw = Math.max(1, Math.floor(1 + rand() * (size >= 16 ? 2.6 : 1.5)));
    const ph = Math.max(1, Math.floor(1 + rand() * (size >= 16 ? 2.2 : 1.5)));
    ctx.fillStyle = pebbleHexes[Math.floor(rand() * pebbleHexes.length)];
    ctx.fillRect(px, py, pw, ph);
    if (pw >= 2 && ph >= 2) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(px, py + ph - 1, pw, 1);
    }
  }
  return canvas;
}

function makeIceCanvas(
  size: number,
  baseHex: string,
  glintHex: string,
  crackHex: string | null,
  seed: number,
): HTMLCanvasElement {
  const canvas = noisyCanvas(size, baseHex, 12, seed, [{ hex: glintHex, chance: 0.12 }]);
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(seed + 91);
  ctx.fillStyle = glintHex;
  const streaks = Math.max(2, Math.floor(size / 5));
  for (let s = 0; s < streaks; s++) {
    const sx = Math.floor(rand() * (size - 2));
    const sy = Math.floor(rand() * (size - 2));
    const len = Math.max(2, Math.floor(size * 0.28));
    for (let i = 0; i < len; i++) {
      ctx.fillRect((sx + i) % size, (sy + len - i) % size, 1, 1);
    }
  }
  if (crackHex) {
    ctx.fillStyle = crackHex;
    const cracks = Math.max(3, Math.floor(size * 0.3));
    for (let c = 0; c < cracks; c++) {
      let x = Math.floor(rand() * size);
      let y = Math.floor(rand() * size);
      for (let i = 0; i < Math.floor(size * 0.55); i++) {
        ctx.fillRect((x + size) % size, (y + size) % size, 1, 1);
        const r = rand();
        if (r < 0.45) x += 1;
        else if (r < 0.8) y += 1;
        else y -= 1;
      }
    }
  }
  return canvas;
}

function makeMushroomCapCanvas(size: number, baseHex: string, spotHex: string, seed: number): HTMLCanvasElement {
  const canvas = noisyCanvas(size, baseHex, 14, seed);
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(seed + 53);
  const spots = Math.max(3, Math.round(size * 0.38));
  ctx.fillStyle = spotHex;
  for (let i = 0; i < spots; i++) {
    const sx = Math.floor(rand() * (size - 2));
    const sy = Math.floor(rand() * (size - 2));
    const w = size >= 16 ? 2 + (rand() > 0.65 ? 1 : 0) : 1;
    const h = size >= 16 ? 2 : 1;
    ctx.fillRect(sx, sy, w, h);
    if (w >= 3) ctx.fillRect(sx + 1, Math.max(0, sy - 1), 1, 1);
  }
  return canvas;
}

function makeMangroveRootsCanvas(size: number, withMud: boolean, seed: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size);
  if (withMud) {
    ctx.drawImage(noisyCanvas(size, '#3d3632', 14, seed), 0, 0);
  } else {
    ctx.fillStyle = '#251a13';
    ctx.fillRect(0, 0, size, size);
  }
  const rand = mulberry32(seed + 29);
  const colors = ['#593c28', '#483020', '#6e4d33'];
  const count = Math.max(5, Math.round(size * 0.55));
  for (let k = 0; k < count; k++) {
    let x = Math.floor(rand() * size);
    for (let y = 0; y < size; y++) {
      ctx.fillStyle = colors[(k + y) % colors.length];
      ctx.fillRect((x + size) % size, y, size >= 16 && rand() > 0.65 ? 2 : 1, 1);
      if (rand() > 0.62) x += rand() > 0.5 ? 1 : -1;
    }
  }
  if (!withMud) {
    ctx.fillStyle = '#1b120c';
    for (let k = 0; k < Math.floor(size * 0.7); k++) {
      ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 2, 1);
    }
  }
  return canvas;
}

function makeAmethystCanvas(size: number, seed: number): HTMLCanvasElement {
  const canvas = noisyCanvas(size, '#6e45a3', 20, seed, [
    { hex: '#8b5cc4', chance: 0.25 },
    { hex: '#4c2a75', chance: 0.2 },
  ]);
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(seed + 61);
  ctx.fillStyle = '#c4a1f5';
  const facets = Math.max(3, Math.floor(size * 0.42));
  for (let k = 0; k < facets; k++) {
    const x = Math.floor(rand() * (size - 2));
    const y = Math.floor(rand() * (size - 2));
    ctx.fillRect(x, y, 2, 1);
    ctx.fillRect(x, y + 1, 1, 1);
  }
  ctx.fillStyle = '#efe2ff';
  for (let k = 0; k < Math.max(2, Math.floor(size * 0.16)); k++) {
    ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 1, 1);
  }
  return canvas;
}

function makeLeafLitterCanvas(size: number, seed: number): HTMLCanvasElement {
  const canvas = noisyCanvas(size, '#5c412c', 18, seed, [{ hex: '#432d1c', chance: 0.2 }]);
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(seed + 41);
  const leaves = ['#a85a24', '#c47b2c', '#6e7a28', '#8a411f', '#4e6322'];
  const count = Math.max(6, Math.round(size * 1.1));
  for (let k = 0; k < count; k++) {
    ctx.fillStyle = leaves[Math.floor(rand() * leaves.length)];
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    ctx.fillRect(x, y, rand() > 0.5 ? 2 : 1, 1);
  }
  return canvas;
}

function makeWoodPlanksCanvas(size: number): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(size);
  const rand = mulberry32(707);
  const rows = size <= 8 ? 2 : 4;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    const y0 = Math.floor(r * rh);
    const y1 = Math.floor((r + 1) * rh);
    const baseShift = Math.round((rand() - 0.5) * 18);
    for (let y = y0; y < y1; y++) {
      for (let x = 0; x < size; x++) {
        const grain = Math.round((rand() - 0.5) * 14 + Math.sin(x * 0.7 + r * 3) * 6);
        const seam = y === y1 - 1 ? -32 : y === y0 ? 12 : 0;
        ctx.fillStyle = `rgb(${clampByte(174 + baseShift + grain + seam)}, ${clampByte(129 + baseShift + grain * 0.8 + seam)}, ${clampByte(76 + baseShift * 0.6 + grain * 0.6 + seam)})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    const splitX = Math.floor(((r * 5 + 3) % 8) * (size / 8));
    ctx.fillStyle = 'rgba(72, 46, 22, 0.5)';
    ctx.fillRect(splitX, y0, 1, y1 - y0);
  }
  return canvas;
}

function makeWaveSandCanvas(size: number, baseHex: string, lightHex: string, darkHex: string, seed: number): HTMLCanvasElement {
  const canvas = noisyCanvas(size, baseHex, 14, seed, [
    { hex: lightHex, chance: 0.16 },
    { hex: darkHex, chance: 0.14 },
  ]);
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(seed + 17);
  const [lr, lg, lb] = hexParaRgb(lightHex);
  const [dr, dg, db] = hexParaRgb(darkHex);
  const img = ctx.getImageData(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const wave = Math.sin(y * 0.95 + Math.sin(x * 0.45) * 1.15);
      const i = (y * size + x) * 4;
      if (wave > 0.55) {
        const d = (rand() - 0.5) * 10;
        img.data[i] = clampByte(img.data[i] * 0.55 + lr * 0.45 + d);
        img.data[i + 1] = clampByte(img.data[i + 1] * 0.55 + lg * 0.45 + d);
        img.data[i + 2] = clampByte(img.data[i + 2] * 0.55 + lb * 0.45 + d);
      } else if (wave < -0.55) {
        const d = (rand() - 0.5) * 10;
        img.data[i] = clampByte(img.data[i] * 0.62 + dr * 0.38 + d);
        img.data[i + 1] = clampByte(img.data[i + 1] * 0.62 + dg * 0.38 + d);
        img.data[i + 2] = clampByte(img.data[i + 2] * 0.62 + db * 0.38 + d);
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * Port direto de `buildSurfaceSideCanvas` de `criador-de-blocos-e-assets/src/engine/proceduralTextures.ts`.
 * Compõe a face lateral de um bloco de superfície aplicando nos primeiros `bandPixels` (padrão: 4 px)
 * um granulado amostrado diretamente das cores da textura do topo com sombra sutil logo abaixo.
 */
export function buildSurfaceSideCanvas(
  sideImg: HTMLCanvasElement,
  topImg: HTMLCanvasElement,
  bandPixels = 4,
  seed = 401,
): HTMLCanvasElement {
  const width = Math.max(1, sideImg.width || 16);
  const height = Math.max(1, sideImg.height || 16);
  const [out, ctx] = makeCanvas(width);
  out.height = height;
  ctx.drawImage(sideImg, 0, 0, width, height);

  const [topCanvas, topCtx] = makeCanvas(width);
  topCanvas.height = height;
  topCtx.drawImage(topImg, 0, 0, width, height);

  const sideData = ctx.getImageData(0, 0, width, height);
  const topData = topCtx.getImageData(0, 0, width, height);
  const rand = mulberry32(seed);
  const band = Math.min(height, Math.max(1, bandPixels));

  for (let x = 0; x < width; x++) {
    for (let y = 0; y < band; y++) {
      const ratio = y / Math.max(1, band - 1);
      const coverage =
        y === 0
          ? 1
          : y === band - 1
            ? 0.48
            : ratio < 0.5
              ? 0.94
              : 0.78;
      const idx = (y * width + x) * 4;
      if (rand() <= coverage) {
        const srcX = (x + Math.floor(rand() * 3) + width) % width;
        const srcY = (y * 3 + x * 5 + Math.floor(rand() * 4)) % height;
        const sIdx = (srcY * width + srcX) * 4;
        if (topData.data[sIdx + 3] < 10) continue;
        const grain = (rand() - 0.5) * 24;
        const lowerShade = y === band - 1 ? -14 : 0;
        sideData.data[idx] = clampByte(topData.data[sIdx] + grain + lowerShade);
        sideData.data[idx + 1] = clampByte(topData.data[sIdx + 1] + grain + lowerShade);
        sideData.data[idx + 2] = clampByte(topData.data[sIdx + 2] + grain + lowerShade);
        sideData.data[idx + 3] = 255;
      } else if (y === band - 1) {
        sideData.data[idx] = clampByte(sideData.data[idx] * 0.86);
        sideData.data[idx + 1] = clampByte(sideData.data[idx + 1] * 0.86);
        sideData.data[idx + 2] = clampByte(sideData.data[idx + 2] * 0.86);
      }
    }
  }
  ctx.putImageData(sideData, 0, 0);
  return out;
}

/** Port direto de `generateBumpCanvasFromImage` (mapa de relevo em escala de cinza). */
export function generateBumpCanvasFromCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const w = Math.max(8, src.width || 16);
  const h = Math.max(8, src.height || 16);
  const [canvas, ctx] = makeCanvas(w);
  canvas.height = h;
  ctx.drawImage(src, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < data.data.length; i += 4) {
    const lum =
      data.data[i + 3] < 10
        ? 0
        : Math.round(data.data[i] * 0.299 + data.data[i + 1] * 0.587 + data.data[i + 2] * 0.114);
    data.data[i] = lum;
    data.data[i + 1] = lum;
    data.data[i + 2] = lum;
    data.data[i + 3] = 255;
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

/**
 * Harmoniza um canvas de textura com a cor oficial do tile preservando 100% do micro-contraste
 * (rachaduras, grãos, pedrinhas, estratos, folhas, brilho do gelo).
 */
function harmonizarComCorTile(
  canvas: HTMLCanvasElement,
  hexAlvo: string,
  peso: number,
): HTMLCanvasElement {
  if (peso <= 0.01) return canvas;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  const [tr, tg, tb] = hexParaRgb(hexAlvo);

  let somaR = 0;
  let somaG = 0;
  let somaB = 0;
  const totalPx = canvas.width * canvas.height;
  for (let i = 0; i < d.length; i += 4) {
    somaR += d[i];
    somaG += d[i + 1];
    somaB += d[i + 2];
  }
  const medR = Math.max(12, somaR / totalPx);
  const medG = Math.max(12, somaG / totalPx);
  const medB = Math.max(12, somaB / totalPx);
  const medLum = medR * 0.299 + medG * 0.587 + medB * 0.114;
  const alvoLum = tr * 0.299 + tg * 0.587 + tb * 0.114;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const lum = r * 0.299 + g * 0.587 + b * 0.114;
    // Razão de detalhe local (>1 = realce/cristal/pedra clara, <1 = rachadura/sombra/grão)
    const det = Math.max(0.45, Math.min(1.55, lum / Math.max(12, medLum)));
    const nr = tr * det + (alvoLum - lum) * -0.06;
    const ng = tg * det + (alvoLum - lum) * -0.06;
    const nb = tb * det + (alvoLum - lum) * -0.06;
    d[i] = clampByte(r * (1 - peso) + nr * peso);
    d[i + 1] = clampByte(g * (1 - peso) + ng * peso);
    d[i + 2] = clampByte(b * (1 - peso) + nb * peso);
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Gera as faces base (`topo` e `lado`) de um padrão de `criador-de-blocos-e-assets`. */
function gerarPadraoBase(padrao: IdPadraoBloco, size: number, seed: number): FacesBlocoCanvas {
  switch (padrao) {
    case 'grass': {
      const top = noisyCanvas(size, '#5c9c3d', 22, seed, [
        { hex: '#4a852e', chance: 0.28 },
        { hex: '#71b34c', chance: 0.16 },
      ]);
      const sideBase = makeDirtCanvas(size, seed + 101);
      return { topo: top, lado: sideBase };
    }
    case 'dirt': {
      const c = makeDirtCanvas(size, seed, '#835a38', '#614128');
      return { topo: c, lado: makeDirtCanvas(size, seed + 7, '#7d5535', '#5a3b24') };
    }
    case 'coarse_dirt': {
      const c = makePebblesCanvas(size, '#735134', ['#543a24', '#8d6c52', '#6a6560'], seed, 24);
      return { topo: c, lado: makeDirtCanvas(size, seed + 11, '#6c4c31', '#4d3522') };
    }
    case 'rooted_dirt': {
      const c = makeRootedCanvas(size, '#7f5839', '#a6825b', '#523722', seed, 0.28, '#66452c');
      return { topo: c, lado: makeRootedCanvas(size, '#755033', '#997551', '#49301d', seed + 13, 0.22) };
    }
    case 'podzol': {
      const top = noisyCanvas(size, '#5b4125', 18, seed, [
        { hex: '#7c5328', chance: 0.28 },
        { hex: '#3d2a16', chance: 0.16 },
      ]);
      return { topo: top, lado: makeDirtCanvas(size, seed + 19) };
    }
    case 'mycelium': {
      const top = noisyCanvas(size, '#6c626d', 16, seed, [
        { hex: '#887a8b', chance: 0.24 },
        { hex: '#524952', chance: 0.18 },
      ]);
      return { topo: top, lado: makeDirtCanvas(size, seed + 17) };
    }
    case 'mud': {
      const c = noisyCanvas(size, '#4d4137', 14, seed, [
        { hex: '#352c25', chance: 0.26 },
        { hex: '#615246', chance: 0.18 },
      ]);
      return { topo: c, lado: makeStrataCanvas(size, ['#4a3f35', '#3b3129', '#54473c'], seed + 5, 10) };
    }
    case 'packed_mud': {
      const c = noisyCanvas(size, '#896a52', 14, seed, [
        { hex: '#a3876b', chance: 0.18 },
        { hex: '#634b38', chance: 0.16 },
      ]);
      return { topo: c, lado: makeStrataCanvas(size, ['#8a6a50', '#70543f', '#987a60'], seed + 5, 10) };
    }
    case 'clay': {
      const c = noisyCanvas(size, '#9aa4b4', 10, seed, [
        { hex: '#b0b8c5', chance: 0.22 },
        { hex: '#848f9f', chance: 0.2 },
      ]);
      return { topo: c, lado: makeStrataCanvas(size, ['#9aa4b4', '#8b96a6', '#adb6c4'], seed + 9, 8) };
    }
    case 'farmland':
      return { topo: makeFarmlandCanvas(size, seed), lado: makeDirtCanvas(size, seed + 3) };
    case 'dirt_path': {
      const top = noisyCanvas(size, '#9b7b4e', 18, seed, [
        { hex: '#b59463', chance: 0.22 },
        { hex: '#7a5d36', chance: 0.16 },
      ]);
      return { topo: top, lado: makeDirtCanvas(size, seed + 5) };
    }
    case 'moss': {
      const top = noisyCanvas(size, '#597a2d', 18, seed, [
        { hex: '#70943e', chance: 0.26 },
        { hex: '#3f5a1d', chance: 0.18 },
      ]);
      return { topo: top, lado: makeDirtCanvas(size, seed + 23, '#64543d', '#493c2b') };
    }
    case 'pale_moss': {
      const top = noisyCanvas(size, '#8da089', 14, seed, [
        { hex: '#a6b8a2', chance: 0.25 },
        { hex: '#6f826c', chance: 0.18 },
      ]);
      return { topo: top, lado: makeCrackedCanvas(size, '#757e74', 'rgba(42,48,42,0.32)', 12, seed + 3, 4) };
    }
    case 'dry_soil': {
      const c = noisyCanvas(size, '#9e7c58', 18, seed, [
        { hex: '#b5926b', chance: 0.22 },
        { hex: '#7d5f41', chance: 0.18 },
      ]);
      return { topo: c, lado: makeStrataCanvas(size, ['#9a7752', '#826342', '#ac8a65'], seed + 5, 11) };
    }
    case 'cracked_soil': {
      const c = makeCrackedCanvas(size, '#9c7852', 'rgba(54,36,20,0.52)', 16, seed, 5, '#b28f68');
      return { topo: c, lado: makeCrackedCanvas(size, '#8c6a47', 'rgba(48,32,18,0.42)', 14, seed + 5, 4) };
    }
    case 'wet_soil': {
      const c = noisyCanvas(size, '#5e4531', 16, seed, [
        { hex: '#432f20', chance: 0.28 },
        { hex: '#70553e', chance: 0.15 },
      ]);
      return { topo: c, lado: makeDirtCanvas(size, seed + 5, '#543d2a', '#3b291b') };
    }
    case 'packed_dirt': {
      const c = makePebblesCanvas(size, '#8c6848', ['#a47e5b', '#6d4f34'], seed, 12);
      return { topo: c, lado: makeStrataCanvas(size, ['#8a6646', '#725337', '#9c7756'], seed + 9, 10) };
    }
    case 'rocky_dirt': {
      const c = makePebblesCanvas(size, '#7d624a', ['#7d828a', '#636870', '#969ba3', '#5c4532'], seed, 22);
      return { topo: c, lado: makeCrackedCanvas(size, '#6e5c4c', 'rgba(40,34,28,0.4)', 16, seed + 13, 4) };
    }
    case 'fertile_soil': {
      const c = noisyCanvas(size, '#523826', 16, seed, [
        { hex: '#3e291b', chance: 0.26 },
        { hex: '#694933', chance: 0.18 },
      ]);
      return { topo: c, lado: makeDirtCanvas(size, seed + 5, '#4b3322', '#352216') };
    }
    case 'stone': {
      const c = makeCrackedCanvas(size, '#8b9098', 'rgba(55,60,68,0.38)', 18, seed, 4, '#6e737b');
      return { topo: c, lado: makeStrataCanvas(size, ['#8b9098', '#787e87', '#989da6', '#6d727b'], seed + 13, 14) };
    }
    case 'cobblestone': {
      const c = makeCobbleCanvas(size, '#80858c', '#4c5056', '#a4a9b0', seed);
      return { topo: c, lado: c };
    }
    case 'mossy_cobblestone': {
      const c = makeCobbleCanvas(size, '#7c8280', '#485046', '#9ea69c', seed, '#5c8236');
      return { topo: c, lado: makeCobbleCanvas(size, '#767c78', '#464e44', '#949c92', seed + 11, '#52732f') };
    }
    case 'granite': {
      const c = noisyCanvas(size, '#9c6e5e', 18, seed, [
        { hex: '#c08e7a', chance: 0.24 },
        { hex: '#6e4a3d', chance: 0.2 },
      ]);
      return { topo: c, lado: makeStrataCanvas(size, ['#9c6e5e', '#865b4c', '#b0806f'], seed + 5, 13) };
    }
    case 'andesite': {
      const c = noisyCanvas(size, '#8a8e90', 16, seed, [
        { hex: '#a4a8aa', chance: 0.22 },
        { hex: '#6d7173', chance: 0.22 },
      ]);
      return { topo: c, lado: makeCrackedCanvas(size, '#838789', 'rgba(48,50,52,0.38)', 14, seed + 7, 4) };
    }
    case 'tuff': {
      const c = noisyCanvas(size, '#6f7167', 16, seed, [
        { hex: '#8b8e80', chance: 0.2 },
        { hex: '#52544b', chance: 0.22 },
      ]);
      return { topo: c, lado: makeStrataCanvas(size, ['#6f7167', '#5d5f56', '#7e8075'], seed + 7, 12) };
    }
    case 'calcite': {
      const c = noisyCanvas(size, '#e0e2dd', 10, seed, [
        { hex: '#c4c7be', chance: 0.22 },
        { hex: '#f4f6f2', chance: 0.22 },
      ]);
      return { topo: c, lado: makeStrataCanvas(size, ['#dcdfd8', '#c8cbc2', '#eceee9'], seed + 5, 9) };
    }
    case 'deepslate': {
      const c = makeStrataCanvas(size, ['#505158', '#424349', '#61626b'], seed, 12);
      return { topo: c, lado: makeStrataCanvas(size, ['#4a4b52', '#3d3e44', '#5c5d66'], seed + 13, 12) };
    }
    case 'basalt': {
      const c = makeStrataCanvas(size, ['#515058', '#3c3b42', '#64626c'], seed, 12, true);
      return { topo: c, lado: makeStrataCanvas(size, ['#4e4d55', '#3a3940', '#605e68'], seed + 7, 12, true) };
    }
    case 'blackstone': {
      const c = makeCrackedCanvas(size, '#332f37', 'rgba(18,15,22,0.58)', 14, seed, 4, '#47424c');
      return { topo: c, lado: makeStrataCanvas(size, ['#36323a', '#29262d', '#46414b'], seed + 5, 11) };
    }
    case 'volcanic_rock': {
      const c = makeCrackedCanvas(size, '#473e42', 'rgba(26,20,24,0.55)', 18, seed, 5, '#665252');
      return { topo: c, lado: makeStrataCanvas(size, ['#453c40', '#332c30', '#5a4949'], seed + 5, 13) };
    }
    case 'limestone': {
      const c = makeStrataCanvas(size, ['#cfc8b4', '#b8b09a', '#ded8c6'], seed, 10);
      return { topo: c, lado: makeStrataCanvas(size, ['#cbc4b0', '#b2aa94', '#dbd4c2'], seed + 7, 10) };
    }
    case 'rocky_sandstone': {
      const c = makeCrackedCanvas(size, '#c8ab7c', 'rgba(122,92,48,0.42)', 16, seed, 4, '#dec596');
      return { topo: c, lado: makeStrataCanvas(size, ['#c8ab7c', '#b49566', '#d8bd8d', '#a68757'], seed + 9, 10) };
    }
    case 'mountain_rock': {
      const c = makeCrackedCanvas(size, '#706a78', 'rgba(38,34,44,0.48)', 16, seed, 5, '#8c8696');
      return { topo: c, lado: makeStrataCanvas(size, ['#6d6775', '#585260', '#817b8a', '#4f4957'], seed + 11, 13) };
    }
    case 'cliff_rock': {
      const c = makeStrataCanvas(size, ['#5e5766', '#4a4452', '#70687a', '#3f3947'], seed, 13);
      return { topo: c, lado: makeStrataCanvas(size, ['#595261', '#453f4d', '#6d6577', '#3c3644'], seed + 7, 14) };
    }
    case 'rocky_gravel': {
      const c = makePebblesCanvas(size, '#7e7782', ['#615b66', '#9a939e', '#4c4750'], seed, 26);
      return { topo: c, lado: makeStrataCanvas(size, ['#7a737e', '#635d67', '#8f8893'], seed + 5, 13) };
    }
    case 'sand': {
      const c = makeWaveSandCanvas(size, '#dfd09f', '#ece1b8', '#cbb880', seed);
      return { topo: c, lado: makeStrataCanvas(size, ['#d8c793', '#c8b47b', '#e5d6a6'], seed + 3, 10) };
    }
    case 'red_sand': {
      const c = makeWaveSandCanvas(size, '#c86a32', '#dc7e44', '#a85222', seed);
      return { topo: c, lado: makeStrataCanvas(size, ['#c2652e', '#a95424', '#d4763d'], seed + 3, 10) };
    }
    case 'gravel': {
      const c = makePebblesCanvas(size, '#8a8580', ['#a8a29c', '#6e6964', '#bdb6ae', '#58534f'], seed, 28);
      return { topo: c, lado: makePebblesCanvas(size, '#817c77', ['#9c9690', '#66615c', '#afa8a0'], seed + 5, 24) };
    }
    case 'sandstone': {
      const c = noisyCanvas(size, '#dfd0a0', 12, seed, [
        { hex: '#ece0b8', chance: 0.2 },
        { hex: '#c8b47d', chance: 0.16 },
      ]);
      return { topo: c, lado: makeStrataCanvas(size, ['#dfd0a0', '#cfb982', '#e8dab0', '#bfa972'], seed + 5, 9) };
    }
    case 'red_sandstone': {
      const c = noisyCanvas(size, '#be6230', 12, seed, [
        { hex: '#d47744', chance: 0.2 },
        { hex: '#9e4c21', chance: 0.16 },
      ]);
      return { topo: c, lado: makeStrataCanvas(size, ['#be6230', '#a65024', '#cf723f', '#92441b'], seed + 5, 9) };
    }
    case 'packed_sand': {
      const c = noisyCanvas(size, '#ccb888', 12, seed, [
        { hex: '#dbca9c', chance: 0.2 },
        { hex: '#b6a06e', chance: 0.18 },
      ]);
      return { topo: c, lado: makeStrataCanvas(size, ['#c8b382', '#b29d6c', '#d6c394'], seed + 5, 9) };
    }
    case 'wet_sand': {
      const c = noisyCanvas(size, '#b6a06e', 14, seed, [
        { hex: '#9e8858', chance: 0.26 },
        { hex: '#c8b482', chance: 0.16 },
      ]);
      return { topo: c, lado: makeStrataCanvas(size, ['#ae9866', '#978252', '#c0ac7a'], seed + 5, 10) };
    }
    case 'beach_sand': {
      const c = makePebblesCanvas(size, '#e6d6a9', ['#f2e8ca', '#d0bc8c', '#c8b486'], seed, 14);
      return { topo: c, lado: makeStrataCanvas(size, ['#dfcea0', '#cdb988', '#e9dbb2'], seed + 5, 9) };
    }
    case 'desert_dirt': {
      const c = makeCrackedCanvas(size, '#bc986a', 'rgba(115,82,42,0.44)', 16, seed, 4, '#d1af82');
      return { topo: c, lado: makeStrataCanvas(size, ['#b89364', '#a07c50', '#c8a678'], seed + 5, 10) };
    }
    case 'snow': {
      const top = noisyCanvas(size, '#eff6fc', 8, seed, [
        { hex: '#ffffff', chance: 0.3 },
        { hex: '#d7e6f2', chance: 0.16 },
      ]);
      return { topo: top, lado: makeDirtCanvas(size, seed + 17, '#7d7570', '#5e5854') };
    }
    case 'snow_block': {
      const c = noisyCanvas(size, '#e9f2fa', 8, seed, [
        { hex: '#ffffff', chance: 0.26 },
        { hex: '#cfdfee', chance: 0.18 },
      ]);
      return { topo: c, lado: makeStrataCanvas(size, ['#e8f1f8', '#d7e5f2', '#f5f9fd'], seed + 3, 7) };
    }
    case 'powder_snow': {
      const c = noisyCanvas(size, '#e2eef8', 12, seed, [
        { hex: '#f8fcff', chance: 0.24 },
        { hex: '#c7dced', chance: 0.22 },
      ]);
      return { topo: c, lado: makeDirtCanvas(size, seed + 7, '#99a8b5', '#7b8a98') };
    }
    case 'ice': {
      const c = makeIceCanvas(size, '#90c8e8', '#dcf4ff', null, seed);
      return { topo: c, lado: makeIceCanvas(size, '#7cb8db', '#c8ecff', null, seed + 7) };
    }
    case 'packed_ice': {
      const c = makeIceCanvas(size, '#7cb4e0', '#b8e0fa', null, seed);
      return { topo: c, lado: makeIceCanvas(size, '#6ea5d1', '#a8d5f2', null, seed + 7) };
    }
    case 'blue_ice': {
      const c = makeIceCanvas(size, '#5c94dc', '#9ec8ff', null, seed);
      return { topo: c, lado: makeIceCanvas(size, '#4e84cc', '#8cb9f5', null, seed + 7) };
    }
    case 'frost_ice': {
      const c = makeIceCanvas(size, '#b6dcee', '#f2faff', 'rgba(130,175,205,0.45)', seed);
      return { topo: c, lado: makeIceCanvas(size, '#9ecae0', '#e6f5ff', 'rgba(110,155,185,0.45)', seed + 7) };
    }
    case 'cracked_ice': {
      const c = makeIceCanvas(size, '#9ecae2', '#e4f6ff', 'rgba(65,112,148,0.68)', seed);
      return { topo: c, lado: makeIceCanvas(size, '#8abbd6', '#d4f0ff', 'rgba(60,104,138,0.58)', seed + 7) };
    }
    case 'frozen_soil': {
      const c = makeCrackedCanvas(size, '#6e7680', 'rgba(190,220,242,0.45)', 14, seed, 4, '#565d66');
      return { topo: c, lado: makeStrataCanvas(size, ['#6a727c', '#565e68', '#8393a3'], seed + 5, 11) };
    }
    case 'snowy_dirt': {
      const top = noisyCanvas(size, '#e8f1f8', 10, seed, [
        { hex: '#ffffff', chance: 0.28 },
        { hex: '#cadbe8', chance: 0.16 },
      ]);
      return { topo: top, lado: makeDirtCanvas(size, seed + 13, '#7b593c', '#5c402a') };
    }
    case 'forest_soil': {
      const c = makeLeafLitterCanvas(size, seed);
      return { topo: c, lado: makeDirtCanvas(size, seed + 13, '#63462d', '#47311f') };
    }
    case 'wet_forest_soil': {
      const c = noisyCanvas(size, '#4a3524', 16, seed, [
        { hex: '#342417', chance: 0.28 },
        { hex: '#634832', chance: 0.14 },
      ]);
      return { topo: c, lado: makeDirtCanvas(size, seed + 5, '#422e1f', '#2e2015') };
    }
    case 'dry_forest_soil': {
      const c = noisyCanvas(size, '#7d5f41', 16, seed, [
        { hex: '#9c7d58', chance: 0.22 },
        { hex: '#5f462f', chance: 0.18 },
      ]);
      return { topo: c, lado: makeDirtCanvas(size, seed + 5, '#72553a', '#553e29') };
    }
    case 'leaf_dirt': {
      const c = makeLeafLitterCanvas(size, seed);
      return { topo: c, lado: makeDirtCanvas(size, seed + 11, '#5e422b', '#432d1c') };
    }
    case 'mossy_dirt': {
      const top = noisyCanvas(size, '#566d34', 18, seed, [
        { hex: '#6e8c3e', chance: 0.28 },
        { hex: '#6b4c32', chance: 0.22 },
      ]);
      return { topo: top, lado: makeDirtCanvas(size, seed + 9, '#694a31', '#4c3422') };
    }
    case 'mangrove_roots': {
      const c = makeMangroveRootsCanvas(size, false, seed);
      return { topo: c, lado: c };
    }
    case 'muddy_mangrove_roots': {
      const c = makeMangroveRootsCanvas(size, true, seed);
      return { topo: c, lado: c };
    }
    case 'mangrove_mud': {
      const c = noisyCanvas(size, '#494238', 15, seed, [
        { hex: '#342f28', chance: 0.26 },
        { hex: '#5e564a', chance: 0.16 },
      ]);
      return { topo: c, lado: makeStrataCanvas(size, ['#463f35', '#363029', '#564e43'], seed + 5, 11) };
    }
    case 'swamp_soil': {
      const c = noisyCanvas(size, '#4e523a', 16, seed, [
        { hex: '#393d2b', chance: 0.25 },
        { hex: '#63684b', chance: 0.18 },
      ]);
      return { topo: c, lado: makeStrataCanvas(size, ['#4a4d36', '#383b29', '#5c5f44'], seed + 7, 10) };
    }
    case 'waterlogged_soil': {
      const c = noisyCanvas(size, '#434b44', 16, seed, [
        { hex: '#2e3832', chance: 0.28 },
        { hex: '#576258', chance: 0.16 },
      ]);
      return { topo: c, lado: makeStrataCanvas(size, ['#3f4740', '#2d342e', '#525b53'], seed + 7, 10) };
    }
    case 'brown_mushroom':
      return { topo: makeMushroomCapCanvas(size, '#8c694a', '#b08b6a', seed), lado: makeDirtCanvas(size, seed + 5, '#6e523a', '#4f3a29') };
    case 'red_mushroom':
      return { topo: makeMushroomCapCanvas(size, '#b6342c', '#f2ece6', seed), lado: makeDirtCanvas(size, seed + 5, '#735036', '#523724') };
    case 'fractured_rock': {
      const c = makeCrackedCanvas(size, '#6e6a73', 'rgba(26,22,30,0.62)', 18, seed, 6, '#898490');
      return { topo: c, lado: makeCrackedCanvas(size, '#635f68', 'rgba(22,18,26,0.58)', 16, seed + 7, 5) };
    }
    case 'sedimentary_rock': {
      const c = makeStrataCanvas(size, ['#9e8c76', '#857460', '#b3a189', '#756552'], seed, 12);
      return { topo: c, lado: makeStrataCanvas(size, ['#988670', '#7e6d59', '#ad9b83', '#6f5f4c'], seed + 7, 12) };
    }
    case 'calcareous_rock': {
      const c = makeStrataCanvas(size, ['#d8d4c8', '#c2beb0', '#e5e2d8'], seed, 10);
      return { topo: c, lado: makeStrataCanvas(size, ['#d2cec2', '#bcb8aa', '#e0ddd2'], seed + 5, 10) };
    }
    case 'cave_stone': {
      const c = makeCrackedCanvas(size, '#5c5963', 'rgba(24,22,28,0.58)', 16, seed, 5, '#736f7a');
      return { topo: c, lado: makeStrataCanvas(size, ['#58555e', '#45424a', '#6a6671'], seed + 9, 12) };
    }
    case 'deep_stone': {
      const c = makeStrataCanvas(size, ['#3f3c47', '#302e36', '#4e4a58'], seed, 11);
      return { topo: c, lado: makeStrataCanvas(size, ['#3b3842', '#2c2a32', '#4a4654'], seed + 7, 11) };
    }
    case 'cave_gravel': {
      const c = makePebblesCanvas(size, '#6c6870', ['#524e56', '#8a868f', '#3d3a40'], seed, 26);
      return { topo: c, lado: makePebblesCanvas(size, '#646068', ['#4a464e', '#807c85'], seed + 5, 22) };
    }
    case 'amethyst_crystal': {
      const c = makeAmethystCanvas(size, seed);
      return { topo: c, lado: makeAmethystCanvas(size, seed + 13) };
    }
    case 'mossy_stone': {
      const top = noisyCanvas(size, '#757a74', 16, seed, [
        { hex: '#557d34', chance: 0.28 },
        { hex: '#8c908b', chance: 0.16 },
      ]);
      return { topo: top, lado: makeCrackedCanvas(size, '#6f7470', 'rgba(38,44,36,0.42)', 15, seed + 7, 4) };
    }
    case 'dark_stone': {
      const c = makeCrackedCanvas(size, '#3a3640', 'rgba(18,16,22,0.6)', 14, seed, 5, '#4e4956');
      return { topo: c, lado: makeStrataCanvas(size, ['#38343e', '#2b2830', '#484350'], seed + 5, 11) };
    }
    case 'scorched_soil': {
      const c = makeCrackedCanvas(size, '#4f433c', 'rgba(26,20,18,0.58)', 16, seed, 5, '#66564c');
      return { topo: c, lado: makeStrataCanvas(size, ['#4a3e38', '#382f2a', '#5e4f46'], seed + 5, 11) };
    }
    case 'volcanic_dirt': {
      const c = noisyCanvas(size, '#5c463d', 18, seed, [
        { hex: '#43322b', chance: 0.26 },
        { hex: '#75594c', chance: 0.16 },
      ]);
      return { topo: c, lado: makeDirtCanvas(size, seed + 5, '#543f37', '#3c2d27') };
    }
    case 'volcanic_ash': {
      const c = noisyCanvas(size, '#68646a', 14, seed, [
        { hex: '#807c82', chance: 0.24 },
        { hex: '#4f4c52', chance: 0.2 },
      ]);
      return { topo: c, lado: makeStrataCanvas(size, ['#656167', '#524e54', '#79757b'], seed + 5, 10) };
    }
    case 'wood': {
      const c = makeWoodPlanksCanvas(size);
      return { topo: c, lado: c };
    }
  }
}

/**
 * Mapeia cada `DefinicaoTile` do catálogo (205 tiles) para seu padrão exato do repositório
 * `criador-de-blocos-e-assets`, distinguindo solos de superfície (com borda lateral granulada
 * de 4 px), rochas estratificadas, areias onduladas, neves/gelos e leitos submersos.
 */
export function resolverConfigTexturaTile(def: DefinicaoTile): ConfigTexturaTile {
  const id = def.id;

  // 1. Águas e leitos submersos (sem borda de grama na lateral)
  if (def.ehAgua) {
    if (def.camadaAgua === 'gelo' || id.includes('congelado')) {
      return { padrao: 'cracked_ice', bordaSuperficie: false, pesoCorTopo: 0.45, pesoCorLado: 0.45 };
    }
    if (id.includes('recife') || id.includes('banco_de_areia') || id.includes('poca_de_mare')) {
      return { padrao: 'beach_sand', bordaSuperficie: false, pesoCorTopo: 0.72, pesoCorLado: 0.72 };
    }
    if (def.camadaAgua === 'pantano') {
      return { padrao: 'waterlogged_soil', bordaSuperficie: false, pesoCorTopo: 0.65, pesoCorLado: 0.65 };
    }
    if (def.camadaAgua === 'rio_raso' || def.camadaAgua === 'rio_fundo' || def.camadaAgua === 'corredeira' || def.camadaAgua === 'cachoeira') {
      return { padrao: 'wet_sand', bordaSuperficie: false, pesoCorTopo: 0.72, pesoCorLado: 0.72 };
    }
    return { padrao: 'sand', bordaSuperficie: false, pesoCorTopo: 0.78, pesoCorLado: 0.78 };
  }

  // 2. Mapeamentos exatos por tipo de solo/tile
  if (id === 'terra_arada_natural') return { padrao: 'farmland', bordaSuperficie: true, pesoCorTopo: 0.45, pesoCorLado: 0.55 };
  if (id === 'trilha_de_terra' || id === 'trilha_de_animais') return { padrao: 'dirt_path', bordaSuperficie: true, pesoCorTopo: 0.65, pesoCorLado: 0.65 };
  if (id === 'trilha_de_praia') return { padrao: 'packed_sand', bordaSuperficie: true, pesoCorTopo: 0.72, pesoCorLado: 0.72 };

  // Solos orgânicos e terras
  if (id === 'terra_fertil_escura') return { padrao: 'fertile_soil', bordaSuperficie: true, pesoCorTopo: 0.55, pesoCorLado: 0.55 };
  if (id === 'terra_fertil' || id === 'terra_fertil_fria') return { padrao: 'dirt', bordaSuperficie: true, pesoCorTopo: 0.55, pesoCorLado: 0.55 };
  if (id === 'terra_comum') return { padrao: 'packed_dirt', bordaSuperficie: true, pesoCorTopo: 0.6, pesoCorLado: 0.6 };
  if (id === 'terra_arida' || id === 'terra_rachada') return { padrao: 'cracked_soil', bordaSuperficie: true, pesoCorTopo: 0.62, pesoCorLado: 0.62 };
  if (id === 'terra_humus' || id === 'agulhas_de_pinheiro') return { padrao: 'podzol', bordaSuperficie: true, pesoCorTopo: 0.55, pesoCorLado: 0.55 };
  if (id === 'terra_vermelha' || id === 'terra_vermelha_seca') return { padrao: 'red_sandstone', bordaSuperficie: true, pesoCorTopo: 0.62, pesoCorLado: 0.62 };
  if (id === 'terra_ocre') return { padrao: 'dry_soil', bordaSuperficie: true, pesoCorTopo: 0.65, pesoCorLado: 0.65 };
  if (id === 'terra_salgada') return { padrao: 'calcite', bordaSuperficie: false, pesoCorTopo: 0.45, pesoCorLado: 0.45 };
  if (id === 'terra_encharcada') return { padrao: 'waterlogged_soil', bordaSuperficie: true, pesoCorTopo: 0.55, pesoCorLado: 0.55 };
  if (id === 'terra_congelada') return { padrao: 'frozen_soil', bordaSuperficie: false, pesoCorTopo: 0.45, pesoCorLado: 0.45 };
  if (id === 'terra_rochosa') return { padrao: 'rocky_dirt', bordaSuperficie: false, pesoCorTopo: 0.6, pesoCorLado: 0.6 };
  if (id === 'turfa') return { padrao: 'swamp_soil', bordaSuperficie: true, pesoCorTopo: 0.55, pesoCorLado: 0.55 };
  if (id === 'argila_seca') return { padrao: 'clay', bordaSuperficie: false, pesoCorTopo: 0.72, pesoCorLado: 0.72 };

  // Lamas e margens úmidas
  if (id.includes('lama') || id.includes('poca_de_lama')) {
    if (id.includes('gelada')) return { padrao: 'frozen_soil', bordaSuperficie: false, pesoCorTopo: 0.55, pesoCorLado: 0.55 };
    if (id.includes('densa') || id.includes('pocas')) return { padrao: 'mangrove_mud', bordaSuperficie: false, pesoCorTopo: 0.55, pesoCorLado: 0.55 };
    return { padrao: 'mud', bordaSuperficie: false, pesoCorTopo: 0.62, pesoCorLado: 0.62 };
  }
  if (id.includes('raizes') || id.includes('mangue')) {
    return { padrao: id.includes('mangue') ? 'muddy_mangrove_roots' : 'rooted_dirt', bordaSuperficie: true, pesoCorTopo: 0.48, pesoCorLado: 0.55 };
  }

  // Neve e gelo
  if (id === 'neve_rala') return { padrao: 'snowy_dirt', bordaSuperficie: true, pesoCorTopo: 0.25, pesoCorLado: 0.55, bandaBorda: 3 };
  if (id === 'neve_acumulada' || id === 'neve_no_pico') return { padrao: 'snow', bordaSuperficie: true, pesoCorTopo: 0.15, pesoCorLado: 0.6, bandaBorda: 4 };
  if (id === 'gelo_fino' || id === 'gelo_de_altitude') return { padrao: 'frost_ice', bordaSuperficie: false, pesoCorTopo: 0.35, pesoCorLado: 0.35 };

  // Areias e dunas
  if (id.includes('areia_vermelha')) return { padrao: 'red_sand', bordaSuperficie: false, pesoCorTopo: 0.55, pesoCorLado: 0.55 };
  if (id.includes('areia_molhada') || id.includes('areia_umida')) return { padrao: 'wet_sand', bordaSuperficie: false, pesoCorTopo: 0.58, pesoCorLado: 0.58 };
  if (id.includes('areia_compactada')) return { padrao: 'packed_sand', bordaSuperficie: false, pesoCorTopo: 0.58, pesoCorLado: 0.58 };
  if (id.includes('conchas')) return { padrao: 'beach_sand', bordaSuperficie: false, pesoCorTopo: 0.45, pesoCorLado: 0.5 };
  if (id.includes('duna') || id === 'vale_entre_dunas' || id.includes('areia_')) {
    return { padrao: 'sand', bordaSuperficie: false, pesoCorTopo: 0.62, pesoCorLado: 0.62 };
  }

  // Cristais e minerais
  if (id.includes('cristal')) return { padrao: 'amethyst_crystal', bordaSuperficie: false, pesoCorTopo: 0.35, pesoCorLado: 0.35 };
  if (id.includes('veio_de_minerio')) return { padrao: 'fractured_rock', bordaSuperficie: false, pesoCorTopo: 0.6, pesoCorLado: 0.6 };

  // Cogumelos e micélio
  if (id.includes('cogumelos_gigantes')) return { padrao: 'mycelium', bordaSuperficie: true, pesoCorTopo: 0.45, pesoCorLado: 0.55 };
  if (id.includes('cogumelo')) return { padrao: 'mossy_dirt', bordaSuperficie: true, pesoCorTopo: 0.62, pesoCorLado: 0.62 };

  // Ruínas e madeira/troncos
  if (id.includes('ruina')) return { padrao: 'mossy_cobblestone', bordaSuperficie: false, pesoCorTopo: 0.45, pesoCorLado: 0.45 };
  if (id === 'tronco_de_deriva' || id === 'tronco_podre') return { padrao: 'wood', bordaSuperficie: true, pesoCorTopo: 0.55, pesoCorLado: 0.55 };

  // Rochas, cascalhos e penhascos
  if (id === 'cascalho_roxo') return { padrao: 'rocky_gravel', bordaSuperficie: false, pesoCorTopo: 0.58, pesoCorLado: 0.58 };
  if (id.includes('cascalho') || id.includes('pedregosa')) return { padrao: 'gravel', bordaSuperficie: false, pesoCorTopo: 0.62, pesoCorLado: 0.62 };
  if (id.includes('pedregulhos') || id === 'pedras_soltas') return { padrao: 'cobblestone', bordaSuperficie: false, pesoCorTopo: 0.65, pesoCorLado: 0.65 };
  if (id === 'pedra_coberta_de_musgo' || id === 'musgo_de_pedra') return { padrao: 'mossy_stone', bordaSuperficie: false, pesoCorTopo: 0.55, pesoCorLado: 0.55 };
  if (id === 'mesa_de_arenito' || id === 'rocha_erodida') return { padrao: 'red_sandstone', bordaSuperficie: false, pesoCorTopo: 0.52, pesoCorLado: 0.52 };
  if (id === 'parede_de_penhasco' || id === 'penhasco') return { padrao: 'cliff_rock', bordaSuperficie: false, pesoCorTopo: 0.6, pesoCorLado: 0.6 };
  if (id === 'caverna_entrada' || id === 'toca_de_urso') return { padrao: 'cave_stone', bordaSuperficie: false, pesoCorTopo: 0.55, pesoCorLado: 0.55 };
  if (id === 'rocha_escura') return { padrao: 'dark_stone', bordaSuperficie: false, pesoCorTopo: 0.55, pesoCorLado: 0.55 };
  if (id.includes('rocha_roxa_rachada') || id.includes('terreno_rochoso_ingreme') || id.includes('talude')) {
    return { padrao: 'fractured_rock', bordaSuperficie: false, pesoCorTopo: 0.6, pesoCorLado: 0.6 };
  }
  if (id === 'pico_rochoso' || id === 'crista_rochosa' || id === 'bloco_de_rocha') {
    return { padrao: 'mountain_rock', bordaSuperficie: false, pesoCorTopo: 0.62, pesoCorLado: 0.62 };
  }
  if (id.includes('rocha') || id.includes('costao') || id === 'afloramento_rochoso' || id === 'mirante_plano') {
    return { padrao: 'stone', bordaSuperficie: false, pesoCorTopo: 0.65, pesoCorLado: 0.65 };
  }
  if (id === 'formigueiro_gigante') return { padrao: 'packed_mud', bordaSuperficie: false, pesoCorTopo: 0.65, pesoCorLado: 0.65 };

  // Musgos e líquens
  if (id.includes('liquen')) return { padrao: 'pale_moss', bordaSuperficie: true, pesoCorTopo: 0.6, pesoCorLado: 0.6 };
  if (id.includes('musgo')) return { padrao: 'moss', bordaSuperficie: true, pesoCorTopo: 0.58, pesoCorLado: 0.58 };

  // Florestas densas / folhas / solos de mata
  if (id.includes('dossel') || id.includes('selva_fechada') || id.includes('floresta_densa')) {
    return { padrao: 'mossy_dirt', bordaSuperficie: true, pesoCorTopo: 0.72, pesoCorLado: 0.65 };
  }
  if (id.includes('floresta_alagada') || id.includes('cipreste') || id.includes('bosque_alagado')) {
    return { padrao: 'swamp_soil', bordaSuperficie: true, pesoCorTopo: 0.62, pesoCorLado: 0.62 };
  }
  if (id.includes('floresta_de_betulas') || id.includes('clareira_de_selva') || id.includes('samambaias')) {
    return { padrao: 'grass', bordaSuperficie: true, pesoCorTopo: 0.72, pesoCorLado: 0.62 };
  }

  // Fallback por detalhe/categoria (todos os solos gramados/arbustivos/arbóreos recebem borda de superfície!)
  if (def.detalhe === 'grao' && def.categoria === 'Areia') {
    return { padrao: 'sand', bordaSuperficie: false, pesoCorTopo: 0.62, pesoCorLado: 0.62 };
  }
  if (def.detalhe === 'agulhas') {
    return { padrao: 'podzol', bordaSuperficie: true, pesoCorTopo: 0.68, pesoCorLado: 0.58 };
  }
  if (def.detalhe === 'folhagem') {
    return { padrao: 'grass', bordaSuperficie: true, pesoCorTopo: 0.72, pesoCorLado: 0.65 };
  }
  if (def.detalhe === 'duna_ondas') {
    return { padrao: 'sand', bordaSuperficie: false, pesoCorTopo: 0.62, pesoCorLado: 0.62 };
  }
  if (def.detalhe === 'rachaduras') {
    return { padrao: 'cracked_soil', bordaSuperficie: true, pesoCorTopo: 0.64, pesoCorLado: 0.64 };
  }
  if (def.detalhe === 'pocas') {
    return { padrao: 'wet_soil', bordaSuperficie: false, pesoCorTopo: 0.65, pesoCorLado: 0.65 };
  }

  // Padrão de superfície gramada (gramas, flores, arbustos, campos, savana, etc.)
  return {
    padrao: 'grass',
    bordaSuperficie: true,
    pesoCorTopo: 0.76,
    pesoCorLado: 0.68,
    bandaBorda: 4,
  };
}

/**
 * Gera os canvases `topo` e `lado` (resolução nativa `size`, padrão 16×16 do repositório)
 * para um tile específico, aplicando harmonização cromática e borda granulada de superfície.
 */
export function gerarFacesBlocoTile(def: DefinicaoTile, size = 16): FacesBlocoCanvas {
  const cfg = resolverConfigTexturaTile(def);
  const seed = hashSeed(def.id);
  const base = gerarPadraoBase(cfg.padrao, size, seed);

  const topo = harmonizarComCorTile(base.topo, def.cor, cfg.pesoCorTopo);
  const ladoBase = harmonizarComCorTile(base.lado, def.corLateralFinal, cfg.pesoCorLado);

  const lado = cfg.bordaSuperficie
    ? buildSurfaceSideCanvas(ladoBase, topo, cfg.bandaBorda ?? 4, seed + 401)
    : ladoBase;

  return { topo, lado };
}

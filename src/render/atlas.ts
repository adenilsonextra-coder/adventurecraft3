/**
 * Gerador procedural do atlas de texturas e bump map de blocos de SUPERFÍCIE.
 * Utiliza os padrões pixel-art (16×16) e a composição de borda lateral granulada (4 px)
 * portados de `knunisonhos-create/criador-de-blocos-e-assets`, sem gerar blocos subterrâneos.
 *
 * Layout da grade (ATLAS_COLUNAS × ATLAS_COLUNAS):
 *   - Células `0 .. N-1`: face superior (topo / rampa) de cada tile
 *   - Células `N .. 2N-1`: face lateral de superfície exclusiva de cada tile
 *   - Célula `2N`: rocha estratificada neutra (paredes inferiores de barrancos altos)
 */

import * as THREE from 'three';
import {
  ATLAS_CELULA_PX,
  ATLAS_COLUNAS,
  ATLAS_SANGRIA_PX,
  INDICE_TEXTURA_PAREDE,
  LISTA_TILES,
} from '../dados/tiles';
import { mulberry32 } from '../gen/ruido';
import {
  MATERIAL_BLOCO_PADRAO,
  generateBumpCanvasFromCanvas,
  gerarFacesBlocoTile,
} from './texturasBlocos';

export interface AtlasTexturasBloco {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

/** Copia os pixels da borda da área útil para a sangria de 4 px ao redor (elimina bleed de mipmap). */
function extrudarSangria(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cel: number,
  pad: number,
): void {
  const inner = cel - pad * 2;
  const ix = cx + pad;
  const iy = cy + pad;
  ctx.drawImage(ctx.canvas, ix, iy, inner, 1, ix, cy, inner, pad);
  ctx.drawImage(ctx.canvas, ix, iy + inner - 1, inner, 1, ix, iy + inner, inner, pad);
  ctx.drawImage(ctx.canvas, ix, cy, 1, cel, cx, cy, pad, cel);
  ctx.drawImage(ctx.canvas, ix + inner - 1, cy, 1, cel, ix + inner, cy, pad, cel);
}

function pintarCelulaAtlas(
  ctxCor: CanvasRenderingContext2D,
  ctxBump: CanvasRenderingContext2D,
  indice: number,
  srcCor: HTMLCanvasElement,
  cel: number,
  pad: number,
): void {
  const inner = cel - pad * 2;
  const col = indice % ATLAS_COLUNAS;
  const lin = (indice / ATLAS_COLUNAS) | 0;
  const cx = col * cel;
  const cy = lin * cel;
  const ix = cx + pad;
  const iy = cy + pad;

  ctxCor.imageSmoothingEnabled = false;
  ctxCor.drawImage(srcCor, ix, iy, inner, inner);
  extrudarSangria(ctxCor, cx, cy, cel, pad);

  const bump = generateBumpCanvasFromCanvas(srcCor);
  ctxBump.imageSmoothingEnabled = false;
  ctxBump.drawImage(bump, ix, iy, inner, inner);
  extrudarSangria(ctxBump, cx, cy, cel, pad);
}

function criarTexturaRochaInferior(size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const rng = mulberry32(99173);
  const tons = ['#6e6a73', '#605c65', '#7b7780', '#545059'];

  for (let y = 0; y < size; y++) {
    const band = Math.floor(y / 3) % tons.length;
    for (let x = 0; x < size; x++) {
      const wobble = Math.sin(x * 0.6 + y * 0.25) > 0.7 ? 1 : 0;
      const base = tons[(band + wobble) % tons.length];
      ctx.fillStyle = base;
      ctx.fillRect(x, y, 1, 1);
      const r = rng();
      if (r < 0.16) {
        ctx.fillStyle = 'rgba(0,0,0,0.14)';
        ctx.fillRect(x, y, 1, 1);
      } else if (r > 0.88) {
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return canvas;
}

/** Cria e retorna os atlas de cor (`map`) e relevo (`bumpMap`) de todos os tiles de superfície. */
export function criarAtlasTexturas(anisotropiaMax: number): AtlasTexturasBloco {
  const cel = ATLAS_CELULA_PX;
  const pad = ATLAS_SANGRIA_PX;
  const tamanhoPx = ATLAS_COLUNAS * cel;
  const resBloco = 16;

  const canvasCor = document.createElement('canvas');
  canvasCor.width = tamanhoPx;
  canvasCor.height = tamanhoPx;
  const ctxCor = canvasCor.getContext('2d')!;
  ctxCor.imageSmoothingEnabled = false;
  ctxCor.fillStyle = '#14385c';
  ctxCor.fillRect(0, 0, tamanhoPx, tamanhoPx);

  const canvasBump = document.createElement('canvas');
  canvasBump.width = tamanhoPx;
  canvasBump.height = tamanhoPx;
  const ctxBump = canvasBump.getContext('2d')!;
  ctxBump.imageSmoothingEnabled = false;
  ctxBump.fillStyle = '#808080';
  ctxBump.fillRect(0, 0, tamanhoPx, tamanhoPx);

  const baseLado = LISTA_TILES.length;

  for (const def of LISTA_TILES) {
    const { topo, lado } = gerarFacesBlocoTile(def, resBloco);
    pintarCelulaAtlas(ctxCor, ctxBump, def.indice, topo, cel, pad);
    pintarCelulaAtlas(ctxCor, ctxBump, baseLado + def.indice, lado, cel, pad);
  }

  // Célula extra: rocha estratificada para a porção inferior de barrancos altos (> 1 bloco)
  const rochaBase = criarTexturaRochaInferior(resBloco);
  pintarCelulaAtlas(ctxCor, ctxBump, INDICE_TEXTURA_PAREDE, rochaBase, cel, pad);

  const aniso = Math.min(8, Math.max(1, anisotropiaMax));
  const magFilter = MATERIAL_BLOCO_PADRAO.pixelated ? THREE.NearestFilter : THREE.LinearFilter;
  const minFilter = MATERIAL_BLOCO_PADRAO.pixelated
    ? THREE.NearestMipmapLinearFilter
    : THREE.LinearMipmapLinearFilter;

  const map = new THREE.CanvasTexture(canvasCor);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = minFilter;
  map.magFilter = magFilter;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = aniso;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(canvasBump);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.generateMipmaps = true;
  bumpMap.minFilter = minFilter;
  bumpMap.magFilter = magFilter;
  bumpMap.wrapS = THREE.ClampToEdgeWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.anisotropy = aniso;
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

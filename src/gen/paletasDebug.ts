/**
 * Paletas de cores para os 8 modos de visualização (1–8) e minimapa.
 * Compartilhado entre o Web Worker e a thread principal para alternância instantânea (<2 ms).
 */

import { BIOMA_RGB } from '../dados/biomas';
import { TILE_RGB } from '../dados/tiles';
import { ModoVisualizacao, type ResultadoGeracaoWorker } from '../tipos';
import { clamp, lerp } from './ruido';

type ParadaCor = readonly [number, number, number, number]; // [pos 0..1, r, g, b]

const RAMPA_ALTITUDE: ParadaCor[] = [
  [0.0, 14, 42, 74],
  [0.14, 29, 86, 130],
  [0.20, 78, 168, 184],
  [0.24, 230, 214, 169],
  [0.36, 114, 174, 92],
  [0.52, 168, 164, 94],
  [0.66, 132, 102, 128],
  [0.82, 102, 82, 118],
  [0.95, 229, 231, 240],
];

const RAMPA_TEMPERATURA: ParadaCor[] = [
  [0.0, 56, 118, 198],
  [0.28, 96, 188, 218],
  [0.50, 216, 232, 184],
  [0.72, 238, 174, 78],
  [1.0, 206, 76, 54],
];

const RAMPA_UMIDADE: ParadaCor[] = [
  [0.0, 214, 184, 124],
  [0.28, 196, 194, 118],
  [0.52, 112, 180, 148],
  [0.76, 52, 136, 176],
  [1.0, 24, 74, 142],
];

const RAMPA_VEGETACAO: ParadaCor[] = [
  [0.0, 202, 184, 148],
  [0.22, 168, 186, 108],
  [0.48, 104, 168, 82],
  [0.75, 48, 124, 62],
  [1.0, 22, 76, 40],
];

const RAMPA_FERTILIDADE: ParadaCor[] = [
  [0.0, 142, 124, 102],
  [0.25, 196, 176, 98],
  [0.50, 142, 188, 78],
  [0.75, 58, 152, 66],
  [1.0, 20, 98, 48],
];

const RAMPA_FLUXO: ParadaCor[] = [
  [0.0, 32, 40, 52],
  [0.28, 46, 62, 80],
  [0.50, 52, 118, 154],
  [0.68, 78, 192, 226],
  [1.0, 208, 248, 255],
];

function amostrarRampa(
  rampa: ParadaCor[],
  t: number,
  out: Uint8Array | Uint8ClampedArray,
  off: number,
): void {
  const v = clamp(t, 0, 1);
  for (let i = 0; i < rampa.length - 1; i++) {
    const a = rampa[i];
    const b = rampa[i + 1];
    if (v <= b[0] || i === rampa.length - 2) {
      const f = clamp((v - a[0]) / Math.max(1e-4, b[0] - a[0]), 0, 1);
      out[off] = lerp(a[1], b[1], f) | 0;
      out[off + 1] = lerp(a[2], b[2], f) | 0;
      out[off + 2] = lerp(a[3], b[3], f) | 0;
      out[off + 3] = 255;
      return;
    }
  }
}

/** Preenche um buffer RGBA (tamanho * tamanho * 4) para o modo de visualização escolhido. */
export function preencherMapaCoresModo(
  mapa: Pick<
    ResultadoGeracaoWorker,
    'tamanho' | 'altitude' | 'temperatura' | 'umidade' | 'bioma' | 'vegetacao' | 'fertilidade' | 'fluxo' | 'tipoAgua' | 'tile'
  >,
  modo: ModoVisualizacao,
  destino: Uint8Array | Uint8ClampedArray,
): void {
  const n = mapa.tamanho * mapa.tamanho;

  if (modo === ModoVisualizacao.TilesFinais) {
    for (let i = 0; i < n; i++) {
      const ti = mapa.tile[i] * 3;
      const off = i * 4;
      destino[off] = TILE_RGB[ti];
      destino[off + 1] = TILE_RGB[ti + 1];
      destino[off + 2] = TILE_RGB[ti + 2];
      destino[off + 3] = 255;
    }
    return;
  }

  if (modo === ModoVisualizacao.Biomas) {
    for (let i = 0; i < n; i++) {
      const off = i * 4;
      if (mapa.tipoAgua[i] !== 0) {
        const ti = mapa.tile[i] * 3;
        destino[off] = TILE_RGB[ti];
        destino[off + 1] = TILE_RGB[ti + 1];
        destino[off + 2] = TILE_RGB[ti + 2];
        destino[off + 3] = 255;
      } else {
        const bi = mapa.bioma[i] * 3;
        destino[off] = BIOMA_RGB[bi];
        destino[off + 1] = BIOMA_RGB[bi + 1];
        destino[off + 2] = BIOMA_RGB[bi + 2];
        destino[off + 3] = 255;
      }
    }
    return;
  }

  const rampa =
    modo === ModoVisualizacao.Altitude
      ? RAMPA_ALTITUDE
      : modo === ModoVisualizacao.Temperatura
        ? RAMPA_TEMPERATURA
        : modo === ModoVisualizacao.Umidade
          ? RAMPA_UMIDADE
          : modo === ModoVisualizacao.Vegetacao
            ? RAMPA_VEGETACAO
            : modo === ModoVisualizacao.Fertilidade
              ? RAMPA_FERTILIDADE
              : RAMPA_FLUXO;

  const fonte =
    modo === ModoVisualizacao.Altitude
      ? mapa.altitude
      : modo === ModoVisualizacao.Temperatura
        ? mapa.temperatura
        : modo === ModoVisualizacao.Umidade
          ? mapa.umidade
          : modo === ModoVisualizacao.Vegetacao
            ? mapa.vegetacao
            : modo === ModoVisualizacao.Fertilidade
              ? mapa.fertilidade
              : mapa.fluxo;

  for (let i = 0; i < n; i++) {
    const off = i * 4;
    if (modo === ModoVisualizacao.RiosEFluxo && mapa.tipoAgua[i] === 1) {
      // Mar discreto para destacar rios, lagoas e drenagem
      destino[off] = 16;
      destino[off + 1] = 26;
      destino[off + 2] = 38;
      destino[off + 3] = 255;
      continue;
    }
    if ((modo === ModoVisualizacao.Vegetacao || modo === ModoVisualizacao.Fertilidade) && mapa.tipoAgua[i] !== 0) {
      const ti = mapa.tile[i] * 3;
      if (mapa.tipoAgua[i] === 1) {
        destino[off] = (TILE_RGB[ti] * 0.65) | 0;
        destino[off + 1] = (TILE_RGB[ti + 1] * 0.72) | 0;
        destino[off + 2] = (TILE_RGB[ti + 2] * 0.85) | 0;
      } else {
        // Destaca rios, lagoas e oásis para evidenciar a relação causal com fertilidade/vegetação
        destino[off] = 62;
        destino[off + 1] = 166;
        destino[off + 2] = 204;
      }
      destino[off + 3] = 255;
      continue;
    }
    let val = fonte[i];
    if (modo === ModoVisualizacao.Fertilidade) val = Math.pow(clamp(val, 0, 1), 0.58);
    else if (modo === ModoVisualizacao.Vegetacao) val = Math.pow(clamp(val, 0, 1), 0.74);
    amostrarRampa(rampa, val, destino, off);
  }
}

export function obterLegendaModo(modo: ModoVisualizacao): { min: string; max: string; gradiente: string } | null {
  switch (modo) {
    case ModoVisualizacao.Altitude:
      return { min: 'Mar profundo', max: 'Pico', gradiente: 'linear-gradient(90deg, #0e2a4a, #4ea8b8, #e6d6a9, #72ae5c, #846680, #e5e7f0)' };
    case ModoVisualizacao.Temperatura:
      return { min: 'Frio', max: 'Quente', gradiente: 'linear-gradient(90deg, #3876c6, #60bcda, #d8e8b8, #eeae4e, #ce4c36)' };
    case ModoVisualizacao.Umidade:
      return { min: 'Árido', max: 'Úmido', gradiente: 'linear-gradient(90deg, #d6b87c, #c4c276, #70b494, #3488b0, #184a8e)' };
    case ModoVisualizacao.Vegetacao:
      return { min: 'Exposto', max: 'Denso', gradiente: 'linear-gradient(90deg, #cab894, #a8ba6c, #68a852, #307c3e, #164c28)' };
    case ModoVisualizacao.Fertilidade:
      return { min: 'Estéril', max: 'Fértil', gradiente: 'linear-gradient(90deg, #8e7c66, #c4b062, #8ebc4e, #3a9842, #146230)' };
    case ModoVisualizacao.RiosEFluxo:
      return { min: 'Baixo', max: 'Caudaloso', gradiente: 'linear-gradient(90deg, #202834, #2e3e50, #34769a, #4ec0e2, #d0f8ff)' };
    default:
      return null;
  }
}

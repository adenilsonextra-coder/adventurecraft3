/**
 * Utilitários determinísticos de ruído, PRNG e manipulação de cores.
 * Todas as funções são livres de Math.random() para garantir geração 100% reproduzível por seed.
 */

export function clamp(v: number, min = 0, max = 1): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Converte qualquer string de seed em um inteiro sem sinal de 32 bits (xmur3). */
export function hashSeed(texto: string): number {
  const s = texto.length > 0 ? texto : 'arquipelago';
  let h = 1779033703 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Gerador pseudoaleatório determinístico mulberry32 retornando [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hash determinístico rápido para coordenadas inteiras (x, y) -> [0, 1). */
export function hash2D(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;

const GRAD2X = new Int8Array([1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0]);
const GRAD2Y = new Int8Array([1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1]);

/**
 * Implementação rápida de Simplex Noise 2D com tabela de permutação por seed.
 * Inclui fbm, ridgedFbm e domain warping.
 */
export class RuidoSimplex2D {
  private readonly perm: Uint8Array;
  private readonly permMod12: Uint8Array;

  constructor(seed: number) {
    const rng = mulberry32(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    this.perm = new Uint8Array(512);
    this.permMod12 = new Uint8Array(512);
    for (let i = 0; i < 512; i++) {
      this.perm[i] = p[i & 255];
      this.permMod12[i] = this.perm[i] % 12;
    }
  }

  /** Retorna valor contínuo em aproximadamente [-1, 1]. */
  ruidoSigned(xin: number, yin: number): number {
    const perm = this.perm;
    const permMod12 = this.permMod12;

    let n0 = 0;
    let n1 = 0;
    let n2 = 0;

    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const t = (i + j) * G2;
    const X0 = i - t;
    const Y0 = j - t;
    const x0 = xin - X0;
    const y0 = yin - Y0;

    let i1: number;
    let j1: number;
    if (x0 > y0) {
      i1 = 1;
      j1 = 0;
    } else {
      i1 = 0;
      j1 = 1;
    }

    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2;
    const y2 = y0 - 1 + 2 * G2;

    const ii = i & 255;
    const jj = j & 255;

    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 >= 0) {
      const gi0 = permMod12[ii + perm[jj]];
      t0 *= t0;
      n0 = t0 * t0 * (GRAD2X[gi0] * x0 + GRAD2Y[gi0] * y0);
    }

    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 >= 0) {
      const gi1 = permMod12[ii + i1 + perm[jj + j1]];
      t1 *= t1;
      n1 = t1 * t1 * (GRAD2X[gi1] * x1 + GRAD2Y[gi1] * y1);
    }

    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 >= 0) {
      const gi2 = permMod12[ii + 1 + perm[jj + 1]];
      t2 *= t2;
      n2 = t2 * t2 * (GRAD2X[gi2] * x2 + GRAD2Y[gi2] * y2);
    }

    return 70 * (n0 + n1 + n2);
  }

  /** Retorna valor normalizado em [0, 1]. */
  ruido(x: number, y: number): number {
    return clamp(this.ruidoSigned(x, y) * 0.5 + 0.5, 0, 1);
  }

  /** Fractional Brownian Motion (fBM) em [-1, 1]. */
  fbmSigned(x: number, y: number, oitavas = 4, lacunaridade = 2.0, ganho = 0.5): number {
    let soma = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let o = 0; o < oitavas; o++) {
      soma += this.ruidoSigned(x * freq, y * freq) * amp;
      norm += amp;
      freq *= lacunaridade;
      amp *= ganho;
    }
    return norm > 0 ? soma / norm : 0;
  }

  /** Fractional Brownian Motion (fBM) normalizado em [0, 1]. */
  fbm(x: number, y: number, oitavas = 4, lacunaridade = 2.0, ganho = 0.5): number {
    return clamp(this.fbmSigned(x, y, oitavas, lacunaridade, ganho) * 0.5 + 0.5, 0, 1);
  }

  /** Ruído com cristas afiadas (ridged multifractal) ideal para cordilheiras e dunas, em [0, 1]. */
  ridgedFbm(x: number, y: number, oitavas = 4, lacunaridade = 2.05, ganho = 0.5): number {
    let soma = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    let peso = 1;
    for (let o = 0; o < oitavas; o++) {
      let sinal = 1 - Math.abs(this.ruidoSigned(x * freq, y * freq));
      sinal *= sinal * peso;
      peso = clamp(sinal * 1.8, 0.25, 1);
      soma += sinal * amp;
      norm += amp;
      freq *= lacunaridade;
      amp *= ganho;
    }
    return norm > 0 ? clamp(soma / norm, 0, 1) : 0;
  }

  /** Distorção de domínio (domain warping) para remover formas geométricas artificiais. */
  domainWarp(x: number, y: number, escala: number, forca: number): [number, number] {
    const wx = this.fbmSigned(x * escala + 13.7, y * escala - 7.3, 3, 2.0, 0.5);
    const wy = this.fbmSigned(x * escala - 29.1, y * escala + 19.4, 3, 2.0, 0.5);
    return [x + wx * forca, y + wy * forca];
  }

  /**
   * Ruído de rachaduras e fissuras geológicas (Worley / Voronoi F2 − F1):
   * retorna valores próximos de 0 nas fendas/ravinas e próximos de 1 no centro das placas rochosas.
   */
  voronoiF2F1(x: number, y: number, seedOffset = 17): number {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    let d1 = 999;
    let d2 = 999;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = ix + dx;
        const cy = iy + dy;
        const px = cx + 0.14 + hash2D(cx, cy, seedOffset) * 0.72;
        const py = cy + 0.14 + hash2D(cx, cy, seedOffset + 37) * 0.72;
        const dist = Math.hypot(px - x, py - y);
        if (dist < d1) {
          d2 = d1;
          d1 = dist;
        } else if (dist < d2) {
          d2 = dist;
        }
      }
    }
    return clamp(d2 - d1, 0, 1);
  }

  /**
   * Estrias direcionais de erosão eólica: alonga o ruído no eixo do vento dominante
   * para esculpir encostas assimétricas, sulcos e arestas polidas pelo vento.
   */
  estriasEolicas(x: number, y: number, cosV: number, sinV: number, freq = 1.0): number {
    const u = (x * cosV + y * sinV) * freq * 0.44;
    const v = (-x * sinV + y * cosV) * freq * 2.55;
    const s1 = this.ruidoSigned(u, v);
    const s2 = this.ruidoSigned(u * 1.9 + 7.1, v * 2.1 - 3.4) * 0.5;
    return clamp((s1 * 0.68 + s2 * 0.32) * 0.5 + 0.5, 0, 1);
  }
}

export function hexParaRgb(hex: string): [number, number, number] {
  const limpo = hex.replace('#', '');
  const num = parseInt(limpo, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgbParaHex(r: number, g: number, b: number): string {
  const toHex = (c: number) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function ajustarLuminosidadeHex(hex: string, fator: number): string {
  const [r, g, b] = hexParaRgb(hex);
  return rgbParaHex(r * fator, g * fator, b * fator);
}

export function misturarHex(hexA: string, hexB: string, t: number): [number, number, number] {
  const [r1, g1, b1] = hexParaRgb(hexA);
  const [r2, g2, b2] = hexParaRgb(hexB);
  return [lerp(r1, r2, t), lerp(g1, g2, t), lerp(b1, b2, t)];
}

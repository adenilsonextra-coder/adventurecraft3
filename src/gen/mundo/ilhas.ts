/**
 * Avaliação pura e determinística da máscara de ilha m(x, z) ∈ [0, 1].
 * Combina distância elíptica rotacionada, domain warping em duas camadas e ruído fBm
 * no contorno para produzir costas recortadas, baías, penínsulas, praias graduais
 * (faixa de 6–14 tiles) e plataforma submersa rasa (nunca terra encostando em mar profundo).
 */

import { RuidoSimplex2D, clamp, smoothstep } from '../ruido';
import type { IlhaMacro } from './macrocelulas';

export interface AmostraIlha {
  /** Máscara de terra suave em [0, 1]: 0 = mar profundo, 0.25 = linha de costa, >0.25 = terra. */
  mascara: number;
  /** True quando o ponto está em terra (mascara >= limiarTerra). */
  ehTerra: boolean;
  /** Profundidade normalizada do mar em [0, 1] (0 na praia, 1 no mar profundo). */
  profMar: number;
  /** Distância aproximada em tiles para o interior a partir da costa (>0 em terra, <0 no mar). */
  margemCosta: number;
  /** Ilha dominante na coordenada (null em mar aberto). */
  ilhaPrincipal: IlhaMacro | null;
  /** Influência suave (0..1) da ilha principal. */
  pesoPrincipal: number;
}

export const LIMIAR_COSTA_MASCARA = 0.24;

export interface ContextoRuidoIlhas {
  ruidoWarp1: RuidoSimplex2D;
  ruidoWarp2: RuidoSimplex2D;
  ruidoContorno: RuidoSimplex2D;
}

export function criarContextoRuidoIlhas(seedNum: number): ContextoRuidoIlhas {
  return {
    ruidoWarp1: new RuidoSimplex2D((seedNum ^ 0x243f6a88) >>> 0),
    ruidoWarp2: new RuidoSimplex2D((seedNum ^ 0x85a308d3) >>> 0),
    ruidoContorno: new RuidoSimplex2D((seedNum ^ 0x13198a2e) >>> 0),
  };
}

/** Avalia a máscara suave de uma ilha específica em (x, z) com double domain warping. */
function avaliarMascaraIlhaUnica(
  il: IlhaMacro,
  x: number,
  z: number,
  wx2: number,
  wz2: number,
  contNoise: number,
  escalaRuido: number,
): { mascara: number; distBordaTiles: number } {
  // Coordenadas relativas ao centro com domain warping de duas camadas
  const rx = wx2 - il.cx;
  const rz = wz2 - il.cz;
  const lx = (rx * il.cosRot + rz * il.sinRot) / il.escalaX;
  const lz = (-rx * il.sinRot + rz * il.cosRot) / il.escalaZ;
  const dist = Math.hypot(lx, lz);

  // Ruído de contorno fBm para criar baías e penínsulas recortadas (nunca círculo/elipse)
  const modContorno = (contNoise - 0.5) * 0.44 * Math.min(1.4, Math.max(0.7, escalaRuido));
  const rEfetivo = il.raio * (1.0 + modContorno);
  const dNorm = dist / Math.max(24, rEfetivo);

  // Distância aproximada em tiles até a linha de costa (positivo = terra, negativo = mar)
  const distBordaTiles = rEfetivo - dist;

  // Transição suave:
  //  - plataforma submersa rasa estende ~42–68 tiles para fora da costa
  //  - praia gradual cobre 6–14 tiles para dentro da costa
  const larguraPlataforma = 42 + (il.ehGrande ? 26 : 0);
  const larguraPraia = 8 + ((il.seedIlha & 7) * 0.85); // 8..14 tiles

  const tMar = smoothstep(-larguraPlataforma, 0, distBordaTiles) * LIMIAR_COSTA_MASCARA;
  const tTerra =
    LIMIAR_COSTA_MASCARA +
    smoothstep(0, larguraPraia * 5.2, distBordaTiles) * (1 - LIMIAR_COSTA_MASCARA);

  const mascara = distBordaTiles < 0 ? tMar : clamp(tTerra, LIMIAR_COSTA_MASCARA, 1);
  // Pequeno ajuste se dNorm muito grande
  if (dNorm > 1.85) return { mascara: 0, distBordaTiles };
  return { mascara, distBordaTiles };
}

/**
 * Avalia m(x, z) considerando todas as ilhas próximas (permite ilhas cruzando
 * fronteiras de macrocélulas sem cortes).
 */
export function avaliarIlhasNoPonto(
  ilhas: IlhaMacro[],
  ctx: ContextoRuidoIlhas,
  x: number,
  z: number,
  escalaRuido: number,
  nivelMar: number,
): AmostraIlha {
  if (ilhas.length === 0) {
    return {
      mascara: 0,
      ehTerra: false,
      profMar: 1,
      margemCosta: -100,
      ilhaPrincipal: null,
      pesoPrincipal: 0,
    };
  }

  // Pula todo o ruído de warp/contorno se (x, z) estiver fora da caixa de todas as ilhas
  let temCandidata = false;
  for (let i = 0; i < ilhas.length; i++) {
    const il = ilhas[i];
    if (x >= il.minX && x <= il.maxX && z >= il.minZ && z <= il.maxZ) {
      temCandidata = true;
      break;
    }
  }
  if (!temCandidata) {
    return {
      mascara: 0,
      ehTerra: false,
      profMar: 1,
      margemCosta: -100,
      ilhaPrincipal: null,
      pesoPrincipal: 0,
    };
  }

  // Domain warping de duas camadas (compartilhado para continuidade suave entre ilhas próximas)
  const f1 = 0.0028 * escalaRuido;
  const f2 = 0.0085 * escalaRuido;
  const wx1 = x + ctx.ruidoWarp1.fbmSigned(x * f1 + 3.1, z * f1 - 5.7, 2, 2.0, 0.5) * 84;
  const wz1 = z + ctx.ruidoWarp1.fbmSigned(x * f1 - 11.3, z * f1 + 7.9, 2, 2.0, 0.5) * 84;
  const wx2 = wx1 + ctx.ruidoWarp2.ruidoSigned(wx1 * f2 + 17.2, wz1 * f2 - 9.4) * 28;
  const wz2 = wz1 + ctx.ruidoWarp2.ruidoSigned(wx1 * f2 - 23.6, wz1 * f2 + 13.8) * 28;
  const contNoise = ctx.ruidoContorno.fbm(wx2 * 0.0052 + 4.4, wz2 * 0.0052 - 2.2, 2, 2.0, 0.52);

  // Ajuste de nível do mar desloca o limiar de costa suavemente
  const limiar = clamp(LIMIAR_COSTA_MASCARA + (nivelMar - 0.20) * 0.55, 0.14, 0.38);

  let melhorMasc = 0;
  let melhorMargem = -200;
  let ilhaPrincipal: IlhaMacro | null = null;
  let somaMasc = 0;

  for (let i = 0; i < ilhas.length; i++) {
    const il = ilhas[i];
    if (x < il.minX || x > il.maxX || z < il.minZ || z > il.maxZ) continue;
    const { mascara, distBordaTiles } = avaliarMascaraIlhaUnica(
      il,
      x,
      z,
      wx2,
      wz2,
      contNoise,
      escalaRuido,
    );
    if (mascara > 0) {
      // União suave (smooth-max leve) para penínsulas e pontes naturais entre ilhas de arquipélago
      const combinado = Math.max(melhorMasc, mascara) + Math.min(melhorMasc, mascara) * 0.12;
      somaMasc = Math.min(1, combinado);
      if (mascara > melhorMasc) {
        melhorMasc = mascara;
        melhorMargem = distBordaTiles;
        ilhaPrincipal = il;
      }
    }
  }

  const mascaraFinal = clamp(somaMasc, 0, 1);
  const ehTerra = mascaraFinal >= limiar;
  const profMar = ehTerra ? 0 : clamp(1 - mascaraFinal / Math.max(0.05, limiar), 0, 1);

  return {
    mascara: mascaraFinal,
    ehTerra,
    profMar,
    margemCosta: melhorMargem - (limiar - LIMIAR_COSTA_MASCARA) * 90,
    ilhaPrincipal,
    pesoPrincipal: melhorMasc,
  };
}

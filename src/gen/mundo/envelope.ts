/**
 * Envelope tectônico E(x, z) em BLOCOS absolutos (nunca normalizado globalmente).
 * Resolve o problema de agulhas de 1–3 tiles × 100 blocos: a forma da montanha
 * é definida pelo envelope dos maciços/espinhas, e o ruído só modula detalhes dentro dele.
 *
 * Implementa os 6 perfis distintos de encosta (item 4.1):
 *   (a) serra_crista: V assimétrico com sotavento mais íngreme
 *   (b) macico_arredondado: sino suave com ombro largo
 *   (c) mesa_plato: patamares quantizados com borda de barranco (Δ >= 5)
 *   (d) cordilheira_degraus: 2–3 patamares separados por faixas de barranco
 *   (e) canion_fendido: planalto alto cortado por cânions/vales verticais
 *   (f) pico_vulcanico: cone vulcânico com cratera no topo
 */

import { ALTURA_MAX_BLOCOS } from '../../tipos';
import { RuidoSimplex2D, clamp, lerp, smoothstep } from '../ruido';
import { ruido1DSuave, type IlhaMacro, type MacicoTectonico } from './macrocelulas';

export interface AmostraEnvelope {
  /** Altura do envelope tectônico E(x, z) em blocos (0 no mar). */
  envelopeBlocos: number;
  /** Máscara de escarpa/falésia intencional (1 onde barrancos Δ >= 5 são esperados). */
  mascaraEscarpa: number;
  /** Máscara de cânion escavado (0..1). */
  fatorCanion: number;
  /** Dureza local da rocha (0 = mole/erosão suave, 1 = dura/estratos em barranco). */
  durezaRocha: number;
  /** Gradiente analítico aproximado (dE/dx, dE/dz) para umidade barlavento/sotavento e rios. */
  gradX: number;
  gradZ: number;
}

export interface ContextoRuidoEnvelope {
  ruidoEstrato: RuidoSimplex2D;
  ruidoCanion: RuidoSimplex2D;
  ruidoWarp: RuidoSimplex2D;
}

export function criarContextoRuidoEnvelope(seedNum: number): ContextoRuidoEnvelope {
  return {
    ruidoEstrato: new RuidoSimplex2D((seedNum ^ 0x6c62272e) >>> 0),
    ruidoCanion: new RuidoSimplex2D((seedNum ^ 0x517cc1b7) >>> 0),
    ruidoWarp: new RuidoSimplex2D((seedNum ^ 0x9e3779b9) >>> 0),
  };
}

/**
 * Avalia um único perfil de encosta em u ∈ [0, 1] (0 = cume/espinha, 1 = borda externa R).
 * Todos os perfis misturam base côncava, meia-encosta mais íngreme e topo convexo
 * (nunca uma única rampa linear tipo cone/pirâmide).
 */
function avaliarPerfilEncosta(
  m: MacicoTectonico,
  u: number,
  ladoSotavento: number,
  wx: number,
  wz: number,
  ctx: ContextoRuidoEnvelope,
): { fator: number; escarpa: number; canion: number } {
  if (u >= 1) return { fator: 0, escarpa: 0, canion: 0 };

  let fator = 0;
  let escarpa = 0;
  let canion = 0;

  switch (m.perfil) {
    case 'serra_crista': {
      // (a) V assimétrico: lado a sotavento é mais íngreme; pé côncavo e ombro suave perto da base
      const assim = ladoSotavento > 0 ? 1.18 : 0.88;
      const ua = clamp(u * assim, 0, 1);
      // Mistura pé côncavo (pow 1.8) com topo levemente convexo (1 - smoothstep)
      const baseConcava = Math.pow(1 - ua, 1.85);
      const corpo = 1 - smoothstep(0.0, 0.92, ua);
      fator = lerp(baseConcava, corpo, 0.45);
      if (ua > 0.14 && ua < 0.34 && ladoSotavento > 0.25) {
        escarpa = 1;
      }
      break;
    }

    case 'macico_arredondado': {
      // (b) Sino suave com ombro largo (base côncava + meia-encosta + platô arredondado)
      const sino = 1 - smoothstep(0.0, 1.0, u);
      const ombro = Math.exp(-u * u * 3.1);
      fator = sino * 0.58 + ombro * 0.42;
      break;
    }

    case 'mesa_plato': {
      // (c) Mesa / platô com paredão vertical (borda vira barranco Δ >= 5)
      if (u < 0.50) {
        fator = 0.94 + 0.06 * (1 - u * 0.8);
      } else if (u < 0.62) {
        // Faixa de paredão da mesa
        fator = lerp(0.94, 0.38, smoothstep(0.50, 0.62, u));
        escarpa = 1;
      } else {
        // Pé-de-mesa côncavo (tálus)
        fator = 0.38 * Math.pow(1 - (u - 0.62) / 0.38, 1.75);
      }
      break;
    }

    case 'cordilheira_degraus': {
      // (d) 2 ou 3 patamares separados por faixas de barranco
      const numPat = m.patamares;
      if (numPat === 3) {
        if (u < 0.24) {
          fator = 0.96;
        } else if (u < 0.32) {
          fator = lerp(0.96, 0.62, smoothstep(0.24, 0.32, u));
          escarpa = 1;
        } else if (u < 0.56) {
          fator = 0.62;
        } else if (u < 0.65) {
          fator = lerp(0.62, 0.28, smoothstep(0.56, 0.65, u));
          escarpa = 1;
        } else {
          fator = 0.28 * Math.pow(1 - (u - 0.65) / 0.35, 1.65);
        }
      } else {
        if (u < 0.36) {
          fator = 0.96;
        } else if (u < 0.46) {
          fator = lerp(0.96, 0.44, smoothstep(0.36, 0.46, u));
          escarpa = 1;
        } else {
          fator = 0.44 * Math.pow(1 - (u - 0.46) / 0.54, 1.7);
        }
      }
      break;
    }

    case 'canion_fendido': {
      // (e) Planalto alto cortado por vales/cânions de paredes verticais
      const basePlato = u < 0.64
        ? 0.92 + 0.08 * (1 - u)
        : u < 0.76
          ? lerp(0.92, 0.24, smoothstep(0.64, 0.76, u))
          : 0.24 * Math.pow(1 - (u - 0.76) / 0.24, 1.6);

      if (u >= 0.64 && u < 0.76) escarpa = 1;

      const fenda = Math.abs(
        ctx.ruidoCanion.fbmSigned(wx * 0.022 + m.id * 7.1, wz * 0.022 - m.id * 3.7, 3, 2.0, 0.5),
      );
      if (u < 0.72 && fenda < 0.14) {
        const profundidade = smoothstep(0.14, 0.04, fenda);
        canion = profundidade;
        // Parede quase vertical do cânion
        fator = basePlato * (1 - profundidade * 0.68);
        if (fenda >= 0.04 && fenda <= 0.13) escarpa = 1;
      } else {
        fator = basePlato;
      }
      break;
    }

    case 'pico_vulcanico': {
      // (f) Cone vulcânico côncavo com borda de cratera elevada e depressão central
      if (u < 0.14) {
        // Interior da cratera
        const tc = u / 0.14;
        fator = lerp(0.68, 0.98, tc * tc);
        if (tc > 0.62) escarpa = 1;
      } else {
        const te = (u - 0.14) / 0.86;
        // Perfil clássico côncavo de estratovulcão
        fator = 0.98 * Math.pow(1 - te, 1.72) * (1 - 0.08 * smoothstep(0.7, 1.0, te));
      }
      break;
    }
  }

  return { fator: clamp(fator, 0, 1), escarpa, canion };
}

/** Avalia o envelope tectônico bruto E(x, z) em blocos para uma coordenada (x, z). */
function avaliarESimples(
  ilha: IlhaMacro,
  x: number,
  z: number,
  wx: number,
  wz: number,
  mascaraTerra: number,
  escalaRuido: number,
  ctx: ContextoRuidoEnvelope,
): { E: number; escarpa: number; canion: number; teveMacico: boolean } {
  if (mascaraTerra <= 0.24) return { E: 0, escarpa: 0, canion: 0, teveMacico: false };

  // Atenuação costeira suave para a praia nunca subir como paredão acidental
  const atenCosta = smoothstep(0.24, 0.68, mascaraTerra);
  if (atenCosta <= 0.001) return { E: 0, escarpa: 0, canion: 0, teveMacico: false };

  // Base suave continental: planícies e colinas baixas fora dos maciços
  const baseContinente = lerp(0.75, 4.2, smoothstep(0.24, 0.88, mascaraTerra)) * ilha.fatorRelevo;

  let somaE = 0;
  let maxE = 0;
  let escarpa = 0;
  let canion = 0;

  const macicos = ilha.macicos;
  let teveMacico = false;
  for (let i = 0; i < macicos.length; i++) {
    const m = macicos[i];
    if (wx < m.minX || wx > m.maxX || wz < m.minZ || wz > m.maxZ) continue;
    teveMacico = true;

    // Projeção no segmento da espinha (x0,z0) -> (x1,z1)
    const vx = m.x1 - m.x0;
    const vz = m.z1 - m.z0;
    const lenSq = vx * vx + vz * vz;
    let t = 0.5;
    if (lenSq > 1e-4) {
      t = clamp(((wx - m.x0) * vx + (wz - m.z0) * vz) / lenSq, 0, 1);
    }
    const px = m.x0 + vx * t;
    const pz = m.z0 + vz * t;
    const dx = wx - px;
    const dz = wz - pz;
    const dist = Math.hypot(dx, dz);

    // Modulação 1D ao longo da espinha: H(t) (picos e selas) e R(t) (largura variável)
    const rH = ruido1DSuave(t * 3.2 + 1.3, m.seedMacico);
    const rR = ruido1DSuave(t * 2.6 + 7.9, m.seedMacico ^ 0x51a9);
    const fimT = Math.sin(t * Math.PI); // 0 nas pontas, 1 no meio
    const hLocal = m.alturaBlocos * lerp(0.58, 1.0, fimT * 0.55 + rH * 0.45);
    const rLocal = m.raioBase * lerp(0.84, 1.24, rR);

    if (dist >= rLocal) continue;
    const u = dist / rLocal;
    const dotPerp = dx * m.perpX + dz * m.perpZ;
    // Lado a sotavento determinado pelo produto com direção do vento da ilha
    const dotVento = (m.perpX * ilha.ventoCos + m.perpZ * ilha.ventoSin) * (dotPerp >= 0 ? 1 : -1);
    const ladoSotavento = dotVento > 0 ? clamp(dotVento, 0, 1) : 0;

    const { fator, escarpa: escM, canion: canM } = avaliarPerfilEncosta(
      m,
      u,
      ladoSotavento,
      wx,
      wz,
      ctx,
    );

    const hContrib = fator * hLocal;
    if (hContrib > 0.01) {
      // Combinação suave evitando super-soma artificial acima de 100 blocos
      somaE += hContrib * 0.35;
      if (hContrib > maxE) maxE = hContrib;
      if (escM > 0 && hContrib > 4.5) escarpa = 1;
      if (canM > canion) canion = canM;
    }
  }

  const E = (baseContinente + Math.max(maxE, somaE * 0.85)) * atenCosta;
  void escalaRuido;
  return { E: clamp(E, 0, ALTURA_MAX_BLOCOS), escarpa, canion, teveMacico };
}

/**
 * Avalia o envelope tectônico completo E(x, z), máscara de escarpa, dureza da rocha
 * e gradiente espacial aproximado (para umidade barlavento/sotavento e viés de rios).
 */
export function avaliarEnvelopeNoPonto(
  ilha: IlhaMacro | null,
  ctx: ContextoRuidoEnvelope,
  x: number,
  z: number,
  mascaraTerra: number,
  escalaRuido: number,
  tetoBiomaBlocos: number,
): AmostraEnvelope {
  if (!ilha || mascaraTerra <= 0.24) {
    return {
      envelopeBlocos: 0,
      mascaraEscarpa: 0,
      fatorCanion: 0,
      durezaRocha: 0.5,
      gradX: 0,
      gradZ: 0,
    };
  }

  // Domain warp suave para desnaturalizar contornos geométricos dos maciços
  const fw = 0.009 * escalaRuido;
  const wx = x + ctx.ruidoWarp.ruidoSigned(x * fw + 4.3, z * fw - 6.1) * 18;
  const wz = z + ctx.ruidoWarp.ruidoSigned(x * fw - 9.7, z * fw + 2.8) * 18;

  const centro = avaliarESimples(ilha, x, z, wx, wz, mascaraTerra, escalaRuido, ctx);
  const passo = 6;
  let gradX = 0;
  let gradZ = 0;
  if (centro.teveMacico) {
    const ePx = avaliarESimples(ilha, x + passo, z, wx + passo, wz, mascaraTerra, escalaRuido, ctx).E;
    const ePz = avaliarESimples(ilha, x, z + passo, wx, wz + passo, mascaraTerra, escalaRuido, ctx).E;
    gradX = (ePx - centro.E) / passo;
    gradZ = (ePz - centro.E) / passo;
  }

  // Dureza da rocha (máscara de ruído para estratos e talude variável)
  const durezaRocha = ctx.ruidoEstrato.fbm(wx * 0.015 + 17.3, wz * 0.015 - 11.4, 2, 2.0, 0.5);

  // Respeita estritamente o teto climático/altitudinal interpolado do bioma
  const tetoEfetivo = Math.min(ALTURA_MAX_BLOCOS, tetoBiomaBlocos);
  const envelopeBlocos = clamp(Math.min(centro.E, tetoEfetivo), 0, ALTURA_MAX_BLOCOS);

  return {
    envelopeBlocos,
    mascaraEscarpa: centro.escarpa,
    fatorCanion: centro.canion,
    durezaRocha,
    gradX,
    gradZ,
  };
}

/**
 * Avaliação ultrarrápida usada para o terreno de horizonte LOD macro (8–16 tiles),
 * minimapa e busca de spawn sem calcular detalhes ou filtros por tile.
 */
export function avaliarEnvelopeMacroRapido(
  ilhas: IlhaMacro[],
  ilhaPrincipal: IlhaMacro | null,
  mascaraTerra: number,
  x: number,
  z: number,
  escalaRuido: number,
  ctx: ContextoRuidoEnvelope,
): number {
  void ilhas;
  if (!ilhaPrincipal || mascaraTerra <= 0.24) return 0;
  const fw = 0.009 * escalaRuido;
  const wx = x + ctx.ruidoWarp.fbmSigned(x * fw + 4.3, z * fw - 6.1, 2, 2.0, 0.5) * 18;
  const wz = z + ctx.ruidoWarp.fbmSigned(x * fw - 9.7, z * fw + 2.8, 2, 2.0, 0.5) * 18;
  return avaliarESimples(ilhaPrincipal, x, z, wx, wz, mascaraTerra, escalaRuido, ctx).E;
}

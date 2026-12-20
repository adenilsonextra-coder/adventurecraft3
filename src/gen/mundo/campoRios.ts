/**
 * Campo hidrográfico global multi-escala estilo Minecraft (puro e determinístico).
 *
 * Modela rios como parte estrutural do terreno usando 3 escalas de ruído + bacias:
 *  - Baixa frequência: define os grandes corredores de rios principais atravessando dezenas de chunks.
 *  - Média frequência (domain warping + ruído de afluentes): cria curvas sinuosas, meandros
 *    e pequenos cursos d'água ramificados (estrutura em árvore) que deságuam nos rios maiores.
 *  - Alta frequência: adiciona pequenas irregularidades orgânicas na largura e nas margens.
 *
 * Também fornece o "mapa invisível de influência" que escava vales amplos, margens suaves
 * e o leito mais profundo diretamente no terreno antes da quantização em lajes, além de
 * manter montanhas altas como divisores naturais de bacias hidrográficas.
 */

import { RuidoSimplex2D, clamp, lerp, smoothstep } from '../ruido';

export interface ContextoCampoRios {
  ruidoPrincipal: RuidoSimplex2D;
  ruidoAfluente: RuidoSimplex2D;
  ruidoWarpLongoX: RuidoSimplex2D;
  ruidoWarpLongoZ: RuidoSimplex2D;
  ruidoWarpCurvasX: RuidoSimplex2D;
  ruidoWarpCurvasZ: RuidoSimplex2D;
  ruidoLargura: RuidoSimplex2D;
  ruidoDetalheMargem: RuidoSimplex2D;
}

export function criarContextoCampoRios(seedNum: number): ContextoCampoRios {
  return {
    ruidoPrincipal: new RuidoSimplex2D((seedNum ^ 0x4f1bbcdc) >>> 0),
    ruidoAfluente: new RuidoSimplex2D((seedNum ^ 0x85ebca77) >>> 0),
    ruidoWarpLongoX: new RuidoSimplex2D((seedNum ^ 0xc2b2ae3d) >>> 0),
    ruidoWarpLongoZ: new RuidoSimplex2D((seedNum ^ 0x27d4eb2f) >>> 0),
    ruidoWarpCurvasX: new RuidoSimplex2D((seedNum ^ 0x165667b1) >>> 0),
    ruidoWarpCurvasZ: new RuidoSimplex2D((seedNum ^ 0x9e3779b1) >>> 0),
    ruidoLargura: new RuidoSimplex2D((seedNum ^ 0x517cc1b7) >>> 0),
    ruidoDetalheMargem: new RuidoSimplex2D((seedNum ^ 0x6c8e9cf5) >>> 0),
  };
}

export interface AmostraCampoRio {
  /** Influência suave do vale do rio em [0, 1] (0 = terreno normal, 1 = centro do canal). */
  influenciaVale: number;
  /** Influência da faixa de margem imediata em [0, 1]. */
  influenciaMargem: number;
  /** Influência do canal submerso em [0, 1] (>0 indica dentro do leito do rio). */
  influenciaCanal: number;
  /** True quando o ponto está dentro do canal de água de um rio principal. */
  ehRioPrincipal: boolean;
  /** True quando o ponto está dentro de um afluente secundário. */
  ehAfluente: boolean;
  /** Fator de largura relativa (maior perto da foz/planícies, menor em regiões altas). */
  larguraRelativa: number;
  /** Direção unitária tangente ao canal (sem sinal garantido até orientar pela descida). */
  tanX: number;
  tanZ: number;
  /** Atração suave para drenagem de nascentes (maior quanto mais perto de um vale principal). */
  atracaoVale: number;
}

const F_PRINCIPAL = 0.0048;
const F_AFLUENTE = 0.0112;
const F_WARP_LONGO = 0.0036;
const F_WARP_CURVAS = 0.0135;
const F_LARGURA = 0.0085;
const F_DETALHE = 0.052;

function avaliarCampoPrincipal(
  ctx: ContextoCampoRios,
  gx: number,
  gz: number,
): number {
  // Baixa frequência: grandes meandros globais
  const w1x = ctx.ruidoWarpLongoX.fbmSigned(gx * F_WARP_LONGO, gz * F_WARP_LONGO, 2, 2.0, 0.5) * 44.0;
  const w1z = ctx.ruidoWarpLongoZ.fbmSigned(gx * F_WARP_LONGO + 19.3, gz * F_WARP_LONGO - 11.7, 2, 2.0, 0.5) * 44.0;
  // Média frequência: curvas naturais
  const w2x = ctx.ruidoWarpCurvasX.fbmSigned(gx * F_WARP_CURVAS - 7.1, gz * F_WARP_CURVAS + 5.4, 2, 2.0, 0.5) * 12.5;
  const w2z = ctx.ruidoWarpCurvasZ.fbmSigned(gx * F_WARP_CURVAS + 13.8, gz * F_WARP_CURVAS - 9.2, 2, 2.0, 0.5) * 12.5;
  return ctx.ruidoPrincipal.fbmSigned((gx + w1x + w2x) * F_PRINCIPAL, (gz + w1z + w2z) * F_PRINCIPAL, 2, 2.0, 0.5);
}

function avaliarCampoAfluente(
  ctx: ContextoCampoRios,
  gx: number,
  gz: number,
): number {
  const wx = ctx.ruidoWarpCurvasX.fbmSigned(gx * 0.016 + 31.2, gz * 0.016 - 17.5, 2, 2.0, 0.5) * 9.5;
  const wz = ctx.ruidoWarpCurvasZ.fbmSigned(gx * 0.016 - 23.4, gz * 0.016 + 41.1, 2, 2.0, 0.5) * 9.5;
  return ctx.ruidoAfluente.fbmSigned((gx + wx) * F_AFLUENTE, (gz + wz) * F_AFLUENTE, 2, 2.0, 0.5);
}

/**
 * Avalia o campo global de rios em coordenadas absolutas `(gx, gz)`.
 * Funciona de forma 100% independente do chunk, garantindo rios contínuos por dezenas de chunks.
 */
export function avaliarCampoRio(
  ctx: ContextoCampoRios,
  gx: number,
  gz: number,
  envelopeBlocos: number,
  margemCosta: number,
  bioma: number,
  numRios: number,
): AmostraCampoRio {
  if (numRios <= 0) {
    return {
      influenciaVale: 0,
      influenciaMargem: 0,
      influenciaCanal: 0,
      ehRioPrincipal: false,
      ehAfluente: false,
      larguraRelativa: 0,
      tanX: 0,
      tanZ: 0,
      atracaoVale: 0,
    };
  }

  // Escala do usuário: mais rios => canais ligeiramente mais largos e rede de afluentes mais ativa
  const fatorQtd = clamp(0.75 + numRios * 0.06, 0.78, 1.42);

  // Montanhas muito altas funcionam como divisores de bacias hidrográficas
  const fatorDivisor = 1.0 - smoothstep(24.0, 44.0, envelopeBlocos);

  // Rios alargam naturalmente perto da costa (foz/estuário) e estreitam no interior
  const fatorCosta = margemCosta >= 0 ? 1.0 + (1.0 - smoothstep(0.0, 36.0, margemCosta)) * 0.55 : 1.55;

  // Variação orgânica de largura + alta frequência para irregularidade das margens
  const nLarg = ctx.ruidoLargura.fbm(gx * F_LARGURA + 4.3, gz * F_LARGURA - 8.1, 2, 2.0, 0.5);
  const nDet = ctx.ruidoDetalheMargem.fbmSigned(gx * F_DETALHE - 11.4, gz * F_DETALHE + 6.7, 2, 2.0, 0.5);
  const larguraMod = clamp(0.78 + nLarg * 0.52 + nDet * 0.14, 0.58, 1.48);

  const valMain = avaliarCampoPrincipal(ctx, gx, gz);
  const dMain = Math.abs(valMain);

  // Limiar em espaço de ruído (canal do rio principal ~3–7 tiles; vale amplo ~22–34 tiles)
  const canalMain = (0.024 + 0.011 * fatorCosta) * fatorQtd * larguraMod * (0.35 + 0.65 * fatorDivisor);
  const valeMain = (0.145 + 0.03 * fatorCosta) * fatorQtd * lerp(0.85, 1.15, nLarg);
  const margemMain = canalMain + 0.032 * fatorQtd;

  const infValeMain = fatorDivisor > 0.02
    ? (1.0 - smoothstep(canalMain, valeMain, dMain)) * fatorDivisor
    : 0;
  const infCanalMain = fatorDivisor > 0.12 && dMain < canalMain
    ? clamp(1.0 - dMain / Math.max(0.001, canalMain), 0, 1)
    : 0;
  const infMargemMain = fatorDivisor > 0.08
    ? (1.0 - smoothstep(canalMain * 0.85, margemMain, dMain)) * fatorDivisor
    : 0;

  // Afluentes (rios menores que nascem nas encostas/vales e deságuam nos rios maiores)
  // Suprimidos em deserto puro (bioma 3) e longe de qualquer bacia úmida
  const permiteAfluente = bioma !== 3 && fatorDivisor > 0.15 && envelopeBlocos < 34;
  let infValeTrib = 0;
  let infCanalTrib = 0;
  let infMargemTrib = 0;

  if (permiteAfluente) {
    // Máscara de bacia: afluentes ficam mais fortes perto de grandes vales ou planícies médias
    const pesoBaciaTrib = clamp(
      smoothstep(0.0, 0.34, 1.0 - smoothstep(0.0, 0.42, dMain)) * 0.85 +
        (envelopeBlocos >= 4 && envelopeBlocos <= 26 ? 0.38 : 0.12),
      0,
      1,
    );
    if (pesoBaciaTrib > 0.18) {
      const valTrib = avaliarCampoAfluente(ctx, gx, gz);
      const dTrib = Math.abs(valTrib);
      const canalTrib = 0.0175 * fatorQtd * clamp(0.82 + nDet * 0.22, 0.65, 1.25) * pesoBaciaTrib;
      const valeTrib = 0.092 * fatorQtd * pesoBaciaTrib;
      const margemTrib = canalTrib + 0.024 * fatorQtd;

      infValeTrib = (1.0 - smoothstep(canalTrib, valeTrib, dTrib)) * fatorDivisor * pesoBaciaTrib;
      if (dTrib < canalTrib && canalTrib > 0.006) {
        infCanalTrib = clamp(1.0 - dTrib / canalTrib, 0, 1);
      }
      infMargemTrib = (1.0 - smoothstep(canalTrib * 0.85, margemTrib, dTrib)) * fatorDivisor * pesoBaciaTrib;
    }
  }

  const ehRioPrincipal = infCanalMain > 0.0 && fatorDivisor > 0.12;
  const ehAfluente = !ehRioPrincipal && infCanalTrib > 0.0 && permiteAfluente;

  const influenciaVale = Math.max(infValeMain, infValeTrib * 0.88);
  const influenciaCanal = Math.max(infCanalMain, infCanalTrib * 0.92);
  const influenciaMargem = Math.max(infMargemMain, infMargemTrib * 0.9);

  // Calcula tangente ao canal usando gradiente analítico por diferença finita curta (somente onde há influência)
  let tanX = 0;
  let tanZ = 0;
  if (influenciaMargem > 0.01) {
    const eps = 2.0;
    if (ehRioPrincipal || infMargemMain >= infMargemTrib) {
      const gxP = avaliarCampoPrincipal(ctx, gx + eps, gz) - avaliarCampoPrincipal(ctx, gx - eps, gz);
      const gzP = avaliarCampoPrincipal(ctx, gx, gz + eps) - avaliarCampoPrincipal(ctx, gx, gz - eps);
      const len = Math.hypot(gxP, gzP);
      if (len > 1e-6) {
        tanX = -gzP / len;
        tanZ = gxP / len;
      }
    } else {
      const gxT = avaliarCampoAfluente(ctx, gx + eps, gz) - avaliarCampoAfluente(ctx, gx - eps, gz);
      const gzT = avaliarCampoAfluente(ctx, gx, gz + eps) - avaliarCampoAfluente(ctx, gx, gz - eps);
      const len = Math.hypot(gxT, gzT);
      if (len > 1e-6) {
        tanX = -gzT / len;
        tanZ = gxT / len;
      }
    }
  }

  return {
    influenciaVale,
    influenciaMargem,
    influenciaCanal,
    ehRioPrincipal,
    ehAfluente,
    larguraRelativa: larguraMod * fatorCosta,
    tanX,
    tanZ,
    // Sinal contínuo de atração para que nascentes de montanha drenem para os vales principais
    atracaoVale: 1.0 - smoothstep(0.0, 0.24, dMain),
  };
}

/**
 * Calcula a altura-alvo suave (em blocos) da superfície da água para um ponto de rio
 * contínuo, usando apenas o envelope macro de baixa frequência e a proximidade da costa.
 * Isso garante níveis d'água idênticos entre chunks vizinhos e queda monotônica até o mar.
 */
export function calcularNivelRioBlocos(
  envelopeBlocos: number,
  margemCosta: number,
): number {
  if (margemCosta <= 12) return 0; // Encontro com o mar (estuário / foz)
  // Interior desce em terraços planos largos (passos de 0.5 bloco = 2 lajes) até o nível do mar
  const tCosta = smoothstep(12, 84, margemCosta);
  const hMacro = Math.max(0, envelopeBlocos * 0.18 - 0.35);
  const bruto = clamp(hMacro * tCosta, 0.25, 9.0);
  if (bruto < 0.75) return 0.25; // Planície costeira longa e plana (1 laje)
  return Math.max(0.25, Math.floor(bruto * 2.0) * 0.5);
}

/**
 * Escava o vale, as margens e o leito do rio diretamente na altura contínua em blocos.
 * Preserva integralmente áreas sem influência de rio.
 */
export function aplicarEscavacaoValeRio(
  alturaAtualBlocos: number,
  nivelRioBlocos: number,
  amostra: AmostraCampoRio,
): number {
  if (amostra.influenciaVale <= 0.001) return alturaAtualBlocos;

  // Altura das margens acima da lâmina d'água (transição natural)
  const margemAlvo = Math.max(0.5, nivelRioBlocos + 0.55);
  // Leito do canal abaixo da lâmina d'água (mais fundo no centro e mais largo na foz)
  const profCanal = (amostra.ehRioPrincipal ? 0.55 : 0.38) * clamp(amostra.larguraRelativa, 0.85, 1.35)
    + amostra.influenciaCanal * 0.55;
  const leitoAlvo = Math.max(0.25, nivelRioBlocos - profCanal);

  let h = alturaAtualBlocos;

  // 1. Escavação suave do vale (encostas gradualmente descendo em direção ao rio)
  if (h > margemAlvo) {
    const pesoVale = Math.pow(amostra.influenciaVale, 1.35) * 0.78;
    h = lerp(h, margemAlvo, pesoVale);
  }

  // 2. Transição das margens imediatamente ao lado do canal
  if (amostra.influenciaMargem > 0.02 && h > margemAlvo) {
    const pesoMargem = smoothstep(0.02, 0.85, amostra.influenciaMargem) * 0.65;
    h = lerp(h, margemAlvo, pesoMargem);
  }

  // 3. Leito mais profundo no centro do canal
  if (amostra.influenciaCanal > 0.0) {
    const pesoLeito = smoothstep(0.0, 0.6, amostra.influenciaCanal);
    const alvoCanal = lerp(margemAlvo, leitoAlvo, pesoLeito);
    h = Math.min(h, alvoCanal);
  }

  return Math.max(0.25, h);
}

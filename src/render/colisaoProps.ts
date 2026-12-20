/**
 * Sistema de colisão 3D cilíndrica para árvores e objetos sólidos (pedras, cactos,
 * cristais, veios de minério, ruínas e troncos caídos).
 *
 * - Usa grade espacial (hash 4×4 tiles) para consulta O(1) por frame
 * - Verifica sobreposição vertical 3D [footY .. footY + alturaJogador] contra [yBase .. yBase + altura],
 *   permitindo pular por cima de pedras/troncos baixos e subir neles!
 * - Arbustos, juncos, ervas, conchas, cogumelos e vitórias-régias são atravessáveis.
 */

import { TIPOS_ARVORE_PROP } from '../dados/tiles';
import type { LotePropInstancias, TipoProp } from '../tipos';

export interface CilindroColisao3D {
  x: number;
  z: number;
  yBase: number;
  raio: number;
  altura: number;
}

const CELULA = 4;

/** Retorna dimensões do cilindro 3D para cada tipo sólido (null = atravessável). */
function dimensoesColisao(tipo: TipoProp, escala: number): { raio: number; altura: number } | null {
  if (TIPOS_ARVORE_PROP.has(tipo)) {
    // Tronco hexagonal das árvores tem diâmetro exato 1.0 tile (raio = 0.50) e altura 8*escala
    return { raio: 0.48, altura: 7.4 * escala };
  }
  switch (tipo) {
    case 'cacto':
      return { raio: 0.24 * escala, altura: 1.15 * escala };
    case 'pedra':
      return { raio: 0.30 * escala, altura: 0.36 * escala };
    case 'pedra_grande':
      return { raio: 0.45 * escala, altura: 0.60 * escala };
    case 'mesa_rocha':
      return { raio: 0.48 * escala, altura: 1.00 * escala };
    case 'cristal':
      return { raio: 0.30 * escala, altura: 1.04 * escala };
    case 'veio_minerio':
      return { raio: 0.42 * escala, altura: 0.64 * escala };
    case 'ruina':
      return { raio: 0.42 * escala, altura: 0.94 * escala };
    case 'tronco':
      return { raio: 0.28 * escala, altura: 0.26 * escala };
    default:
      return null;
  }
}

function chaveCel(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export class ColisaoProps3D {
  private readonly celulas = new Map<string, CilindroColisao3D[]>();
  private readonly porGrupo = new Map<string, CilindroColisao3D[]>();

  private inserirCilindro(c: CilindroColisao3D): void {
    const cx = Math.floor(c.x / CELULA);
    const cz = Math.floor(c.z / CELULA);
    const k = chaveCel(cx, cz);
    let arr = this.celulas.get(k);
    if (!arr) {
      arr = [];
      this.celulas.set(k, arr);
    }
    arr.push(c);
  }

  private removerCilindros(lista: CilindroColisao3D[]): void {
    for (let i = 0; i < lista.length; i++) {
      const c = lista[i];
      const k = chaveCel(Math.floor(c.x / CELULA), Math.floor(c.z / CELULA));
      const arr = this.celulas.get(k);
      if (!arr) continue;
      const idx = arr.indexOf(c);
      if (idx >= 0) {
        const last = arr.pop()!;
        if (idx < arr.length) arr[idx] = last;
      }
      if (arr.length === 0) this.celulas.delete(k);
    }
  }

  private extrairDeLotes(lotes: LotePropInstancias[], offsetX: number, offsetZ: number): CilindroColisao3D[] {
    const out: CilindroColisao3D[] = [];
    for (let l = 0; l < lotes.length; l++) {
      const lote = lotes[l];
      const d = lote.dados;
      for (let i = 0; i < lote.quantidade; i++) {
        const o = i * 9;
        const dim = dimensoesColisao(lote.tipo, d[o + 3]);
        if (!dim) continue;
        out.push({
          x: d[o] + offsetX,
          yBase: d[o + 1],
          z: d[o + 2] + offsetZ,
          raio: dim.raio,
          altura: dim.altura,
        });
      }
    }
    return out;
  }

  definirJanelaInicial(lotesCena: LotePropInstancias[]): void {
    this.removerGrupo('__janela__');
    const lista = this.extrairDeLotes(lotesCena, 0, 0);
    for (let i = 0; i < lista.length; i++) this.inserirCilindro(lista[i]);
    this.porGrupo.set('__janela__', lista);
  }

  registrarChunk(chave: string, lotes: LotePropInstancias[], offsetX: number, offsetZ: number): void {
    this.removerGrupo(chave);
    const lista = this.extrairDeLotes(lotes, offsetX, offsetZ);
    if (lista.length === 0) return;
    for (let i = 0; i < lista.length; i++) this.inserirCilindro(lista[i]);
    this.porGrupo.set(chave, lista);
  }

  removerGrupo(chave: string): void {
    const prev = this.porGrupo.get(chave);
    if (!prev) return;
    this.removerCilindros(prev);
    this.porGrupo.delete(chave);
  }

  limparChunksStreaming(): void {
    for (const [chave, lista] of this.porGrupo.entries()) {
      if (chave === '__janela__') continue;
      this.removerCilindros(lista);
      this.porGrupo.delete(chave);
    }
  }

  limparTudo(): void {
    this.celulas.clear();
    this.porGrupo.clear();
  }

  /**
   * Resolve colisão horizontal 3D empurrando o jogador para fora de troncos/pedras/cactos
   * somente quando houver sobreposição vertical entre o corpo do jogador e o objeto.
   */
  resolverColisaoHorizontal(
    x: number,
    z: number,
    footY: number,
    alturaJogador: number,
    raioJogador: number,
  ): [number, number] {
    let px = x;
    let pz = z;
    const headY = footY + alturaJogador;
    const cx0 = Math.floor((px - raioJogador - 1.2) / CELULA);
    const cx1 = Math.floor((px + raioJogador + 1.2) / CELULA);
    const cz0 = Math.floor((pz - raioJogador - 1.2) / CELULA);
    const cz1 = Math.floor((pz + raioJogador + 1.2) / CELULA);

    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const arr = this.celulas.get(chaveCel(cx, cz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const c = arr[i];
          const topo = c.yBase + c.altura;
          // Ignora se jogador está claramente acima (pulo/em cima) ou abaixo do objeto
          if (footY >= topo - 0.14 || headY <= c.yBase + 0.05) continue;

          const dx = px - c.x;
          const dz = pz - c.z;
          const somaR = c.raio + raioJogador;
          const d2 = dx * dx + dz * dz;
          if (d2 >= somaR * somaR) continue;

          const d = Math.sqrt(d2);
          if (d > 0.0001) {
            const empurrao = somaR - d;
            px += (dx / d) * empurrao;
            pz += (dz / d) * empurrao;
          } else {
            px += somaR;
          }
        }
      }
    }
    return [px, pz];
  }

  /** Retorna o topo de algum objeto 3D diretamente sob os pés do jogador (para pousar em pedras/troncos). */
  obterTopoSobPonto(x: number, z: number, footY: number, raioJogador: number): number | null {
    const cx0 = Math.floor((x - raioJogador - 0.8) / CELULA);
    const cx1 = Math.floor((x + raioJogador + 0.8) / CELULA);
    const cz0 = Math.floor((z - raioJogador - 0.8) / CELULA);
    const cz1 = Math.floor((z + raioJogador + 0.8) / CELULA);

    let melhor: number | null = null;
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const arr = this.celulas.get(chaveCel(cx, cz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const c = arr[i];
          const topo = c.yBase + c.altura;
          // Só permite pousar se o jogador já estiver próximo/acima do topo
          if (footY < topo - 0.22) continue;
          const dx = x - c.x;
          const dz = z - c.z;
          const somaR = c.raio + raioJogador * 0.72;
          if (dx * dx + dz * dz > somaR * somaR) continue;
          if (melhor === null || topo > melhor) {
            melhor = topo;
          }
        }
      }
    }
    return melhor;
  }
}

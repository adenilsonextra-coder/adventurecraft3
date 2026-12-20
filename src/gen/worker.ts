/**
 * Web Worker do mundo infinito por chunks (16×16).
 * Processa requisições `{ tipo: 'gerarChunk', cx, cz, seed, lod, parametros }`
 * devolvendo todos os TypedArrays via Transferables (zero-copy).
 */

/// <reference lib="webworker" />

import type { MensagemDoWorker, MensagemParaWorker } from '../tipos';
import { gerarChunk, gerarIlhaCompleta } from './geracao';

const ctx = self as DedicatedWorkerGlobalScope;

ctx.onmessage = (evento: MessageEvent<MensagemParaWorker>) => {
  const msg = evento.data;

  if (msg.tipo === 'gerarChunk') {
    try {
      const resultado = gerarChunk(msg.cx, msg.cz, msg.seed, msg.lod, msg.parametros);
      const d = resultado.dados;
      const transferiveis: Transferable[] = [
        d.altitude.buffer,
        d.lajes.buffer,
        d.elevacao.buffer,
        d.inclinacao.buffer,
        d.temperatura.buffer,
        d.umidade.buffer,
        d.bioma.buffer,
        d.vegetacao.buffer,
        d.fertilidade.buffer,
        d.pedregosidade.buffer,
        d.fluxo.buffer,
        d.tipoAgua.buffer,
        d.tile.buffer,
        d.escarpa.buffer,
        d.fluxoDirX.buffer,
        d.fluxoDirY.buffer,
        d.aguaLajes.buffer,
        d.ehNascente.buffer,
        d.ehAnelNascente.buffer,
        d.haloLajes.buffer,
        d.haloElevacao.buffer,
        d.haloAltitude.buffer,
        d.haloTipoAgua.buffer,
        d.haloTile.buffer,
        d.haloAguaLajes.buffer,
        d.estatisticas.histogramaDelta.buffer,
      ];

      if (resultado.malhaTerreno) {
        const m = resultado.malhaTerreno;
        transferiveis.push(
          m.positions.buffer,
          m.normals.buffer,
          m.uvs.buffer,
          m.colors.buffer,
          m.indices.buffer,
        );
      }
      if (resultado.malhaAgua) {
        const w = resultado.malhaAgua;
        transferiveis.push(
          w.positions.buffer,
          w.tipos.buffer,
          w.profundidades.buffer,
          w.fluxos.buffer,
          w.espumas.buffer,
          w.indices.buffer,
        );
      }
      for (const lp of resultado.lotesProps) {
        transferiveis.push(lp.dados.buffer);
      }

      const resposta: MensagemDoWorker = {
        tipo: 'chunkPronto',
        idRequisicao: msg.idRequisicao,
        resultado,
      };
      ctx.postMessage(resposta, Array.from(new Set(transferiveis)));
    } catch (err) {
      const resposta: MensagemDoWorker = {
        tipo: 'erro',
        idRequisicao: msg.idRequisicao,
        cx: msg.cx,
        cz: msg.cz,
        mensagem: err instanceof Error ? err.message : 'Erro ao gerar chunk.',
      };
      ctx.postMessage(resposta);
    }
    return;
  }

  if (msg.tipo === 'gerar') {
    try {
      const resultado = gerarIlhaCompleta(msg.parametros, (fracao, etapa) => {
        const resposta: MensagemDoWorker = {
          tipo: 'progresso',
          idRequisicao: msg.idRequisicao,
          fracao,
          etapa,
        };
        ctx.postMessage(resposta);
      });

      const transferiveis: Transferable[] = [
        resultado.altitude.buffer,
        resultado.lajes.buffer,
        resultado.elevacao.buffer,
        resultado.inclinacao.buffer,
        resultado.temperatura.buffer,
        resultado.umidade.buffer,
        resultado.bioma.buffer,
        resultado.vegetacaoPot.buffer,
        resultado.fertilidade.buffer,
        resultado.pedregosidade.buffer,
        resultado.fluxo.buffer,
        resultado.tipoAgua.buffer,
        resultado.tile.buffer,
        resultado.minimapRgba.buffer,
        resultado.metaShaderRgba.buffer,
      ];

      for (const c of resultado.chunksTerreno) {
        transferiveis.push(c.positions.buffer, c.normals.buffer, c.uvs.buffer, c.colors.buffer, c.indices.buffer);
      }
      for (const w of resultado.chunksAgua) {
        transferiveis.push(
          w.positions.buffer,
          w.tipos.buffer,
          w.profundidades.buffer,
          w.fluxos.buffer,
          w.espumas.buffer,
          w.indices.buffer,
        );
      }
      for (const p of resultado.lotesProps) {
        transferiveis.push(p.dados.buffer);
      }

      const resposta: MensagemDoWorker = {
        tipo: 'concluido',
        idRequisicao: msg.idRequisicao,
        resultado,
      };
      ctx.postMessage(resposta, Array.from(new Set(transferiveis)));
    } catch (err) {
      const resposta: MensagemDoWorker = {
        tipo: 'erro',
        idRequisicao: msg.idRequisicao,
        mensagem: err instanceof Error ? err.message : 'Erro inesperado ao gerar o mundo.',
      };
      ctx.postMessage(resposta);
    }
  }
};

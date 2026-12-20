/**
 * Renderizador 3D procedural de fauna silvestre e cardumes (InstancedMesh).
 *
 * Modelos compostos em duas camadas por espécie:
 *   - `corpo`: pelagem/escamas neutras tingidas por `animal.corHex` via `instanceColor`
 *     (permite variantes árticas de coelho/raposa e peixes tropicais sem duplicar geometria).
 *   - `detalhe`: acentos com cor fixa em vertex colors (olhos, cascos, galhadas, presas,
 *     cauda branca, barbatanas e ventre).
 *
 * Animais terrestres recebem sombra de contato suave no chão (legível mesmo em software WebGL)
 * e cardumes exibem anéis de ondulação concêntricos na superfície exata da água (inclusive em
 * rios e lagoas rebaixados).
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LISTA_TILES } from '../dados/tiles';
import { avaliarAlturaSuperficieMapa } from '../gen/relevoSuperficie';
import { AGUA_FOZ, AGUA_LAGOA, AGUA_MAR, AGUA_OASIS, AGUA_RIO } from '../gen/rios';
import { clamp } from '../gen/ruido';
import { faunaEstaAtiva } from '../jogo/logicaJogo';
import type { EntidadeFauna, RegistroEsgotamento, TipoFauna } from '../jogo/tiposJogo';
import {
  ALTURA_AGUA_MAR,
  ALTURA_LAJE,
  type ResultadoGeracaoWorker,
} from '../tipos';

interface ModeloFauna {
  corpo: THREE.BufferGeometry;
  detalhe: THREE.BufferGeometry;
  ehAgua: boolean;
  raioSombra: number;
}

interface InstanciaAtiva {
  id: string;
  curX: number;
  curY: number;
  curZ: number;
  alvoX: number;
  alvoY: number;
  alvoZ: number;
  rotAtual: number;
  rotAlvo: number;
  escala: number;
  fase: number;
  corHex: string;
  emPerseguicao: boolean;
}

interface EstadoMovimentoCache {
  curX: number;
  curY: number;
  curZ: number;
  rotAtual: number;
}

interface LoteEspecie {
  tipo: TipoFauna;
  ehAgua: boolean;
  raioSombra: number;
  meshCorpo: THREE.InstancedMesh;
  meshDetalhe: THREE.InstancedMesh;
  itens: InstanciaAtiva[];
}

const _tmpCor = new THREE.Color();
const _dummy = new THREE.Object3D();

const TODOS_TIPOS: TipoFauna[] = [
  'coelho',
  'cervo',
  'javali',
  'raposa',
  'peixe_mar',
  'peixe_rio',
  'leao',
  'onca',
  'crocodilo',
  'urso',
];

function prepararPeca(
  geoBase: THREE.BufferGeometry,
  corHex: string,
  pos: [number, number, number] = [0, 0, 0],
  rot: [number, number, number] = [0, 0, 0],
  esc: [number, number, number] = [1, 1, 1],
  aoBase = 0.8,
): THREE.BufferGeometry {
  const g = geoBase.index ? geoBase.toNonIndexed() : geoBase.clone();
  if (g.hasAttribute('uv')) g.deleteAttribute('uv');
  if (g.hasAttribute('tangent')) g.deleteAttribute('tangent');

  g.scale(esc[0], esc[1], esc[2]);
  if (rot[0] !== 0) g.rotateX(rot[0]);
  if (rot[2] !== 0) g.rotateZ(rot[2]);
  if (rot[1] !== 0) g.rotateY(rot[1]);
  g.translate(pos[0], pos[1], pos[2]);
  g.computeVertexNormals();

  g.computeBoundingBox();
  const minY = g.boundingBox ? g.boundingBox.min.y : 0;
  const maxY = g.boundingBox ? g.boundingBox.max.y : 1;
  const spanY = Math.max(0.001, maxY - minY);

  _tmpCor.set(corHex);
  const posAttr = g.getAttribute('position');
  const cores = new Float32Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    const t = (posAttr.getY(i) - minY) / spanY;
    const f = aoBase + (1.0 - aoBase) * Math.min(1, t * 1.15);
    cores[i * 3] = _tmpCor.r * f;
    cores[i * 3 + 1] = _tmpCor.g * f;
    cores[i * 3 + 2] = _tmpCor.b * f;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cores, 3));
  return g;
}

function unir(pecas: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const res = mergeGeometries(pecas, false);
  for (const p of pecas) p.dispose();
  if (!res) {
    throw new Error('Falha ao mesclar sub-peças de fauna procedural.');
  }
  res.computeBoundingSphere();
  return res;
}

function transformarGrupo(
  pecas: THREE.BufferGeometry[],
  offset: [number, number, number],
  yaw: number,
  esc: number,
): THREE.BufferGeometry[] {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(offset[0], offset[1], offset[2]),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
    new THREE.Vector3(esc, esc, esc),
  );
  for (const p of pecas) {
    p.applyMatrix4(m);
  }
  return pecas;
}

function criarBibliotecaFauna(): Record<TipoFauna, ModeloFauna> {
  const ico0 = new THREE.IcosahedronGeometry(1, 0);
  const ico1 = new THREE.IcosahedronGeometry(1, 1);
  const cyl6 = new THREE.CylinderGeometry(0.78, 1, 1, 6, 1);
  const cyl8Flat = new THREE.CylinderGeometry(1, 0.95, 1, 8, 1);
  const cone6 = new THREE.ConeGeometry(1, 1, 6, 1);
  const box = new THREE.BoxGeometry(1, 1, 1);

  // --- Coelho ---
  const coelhoCorpo = unir([
    prepararPeca(ico1, '#f4f4f4', [0, 0.145, -0.02], [0, 0, 0], [0.135, 0.12, 0.185], 0.78),
    prepararPeca(ico0, '#e8e8e8', [0.095, 0.105, -0.095], [0, 0, 0], [0.072, 0.085, 0.098], 0.76),
    prepararPeca(ico0, '#e8e8e8', [-0.095, 0.105, -0.095], [0, 0, 0], [0.072, 0.085, 0.098], 0.76),
    prepararPeca(ico0, '#f0f0f0', [0, 0.135, 0.095], [0, 0, 0], [0.1, 0.092, 0.092], 0.8),
    prepararPeca(ico1, '#fafafa', [0, 0.25, 0.155], [0, 0, 0], [0.098, 0.092, 0.112], 0.84),
    prepararPeca(cyl6, '#e2e2e2', [0.056, 0.045, 0.12], [0, 0, 0], [0.03, 0.092, 0.034], 0.76),
    prepararPeca(cyl6, '#e2e2e2', [-0.056, 0.045, 0.12], [0, 0, 0], [0.03, 0.092, 0.034], 0.76),
    prepararPeca(cyl6, '#f2f2f2', [0.05, 0.385, 0.125], [-0.22, 0, -0.16], [0.03, 0.185, 0.022], 0.84),
    prepararPeca(cyl6, '#f2f2f2', [-0.05, 0.385, 0.125], [-0.22, 0, 0.16], [0.03, 0.185, 0.022], 0.84),
  ]);
  const coelhoDetalhe = unir([
    prepararPeca(box, '#e8a8a8', [0.05, 0.375, 0.14], [-0.22, 0, -0.16], [0.024, 0.115, 0.012], 0.9),
    prepararPeca(box, '#e8a8a8', [-0.05, 0.375, 0.14], [-0.22, 0, 0.16], [0.024, 0.115, 0.012], 0.9),
    prepararPeca(ico0, '#fbfaf7', [0, 0.14, -0.22], [0, 0, 0], [0.072, 0.072, 0.072], 0.92),
    prepararPeca(ico0, '#f6f1e9', [0, 0.23, 0.242], [0, 0, 0], [0.058, 0.044, 0.042], 0.9),
    prepararPeca(ico0, '#d8898c', [0, 0.242, 0.278], [0, 0, 0], [0.022, 0.018, 0.016], 0.92),
    prepararPeca(ico0, '#1c1917', [0.064, 0.27, 0.225], [0, 0, 0], [0.018, 0.019, 0.016], 1),
    prepararPeca(ico0, '#1c1917', [-0.064, 0.27, 0.225], [0, 0, 0], [0.018, 0.019, 0.016], 1),
  ]);

  // --- Cervo ---
  const cervoCorpo = unir([
    prepararPeca(ico1, '#f0f0f0', [0, 0.42, 0], [0, 0, 0], [0.15, 0.148, 0.315], 0.76),
    prepararPeca(ico0, '#e5e5e5', [0, 0.42, -0.195], [0, 0, 0], [0.14, 0.145, 0.145], 0.74),
    prepararPeca(cyl6, '#e4e4e4', [0.096, 0.22, 0.19], [0, 0, 0], [0.036, 0.34, 0.038], 0.76),
    prepararPeca(cyl6, '#e4e4e4', [-0.096, 0.22, 0.19], [0, 0, 0], [0.036, 0.34, 0.038], 0.76),
    prepararPeca(cyl6, '#dedede', [0.1, 0.22, -0.21], [0.08, 0, 0], [0.042, 0.34, 0.045], 0.74),
    prepararPeca(cyl6, '#dedede', [-0.1, 0.22, -0.21], [0.08, 0, 0], [0.042, 0.34, 0.045], 0.74),
    prepararPeca(cyl6, '#f2f2f2', [0, 0.575, 0.25], [0.38, 0, 0], [0.074, 0.265, 0.084], 0.8),
    prepararPeca(ico1, '#f6f6f6', [0, 0.695, 0.32], [0, 0, 0], [0.085, 0.078, 0.125], 0.84),
    prepararPeca(box, '#ededed', [0, 0.67, 0.428], [0.14, 0, 0], [0.078, 0.07, 0.125], 0.84),
    prepararPeca(cone6, '#e8e8e8', [0.082, 0.76, 0.27], [-0.35, 0, -0.68], [0.034, 0.115, 0.022], 0.82),
    prepararPeca(cone6, '#e8e8e8', [-0.082, 0.76, 0.27], [-0.35, 0, 0.68], [0.034, 0.115, 0.022], 0.82),
  ]);
  const cervoDetalhe = unir([
    prepararPeca(cyl6, '#2b2420', [0.096, 0.036, 0.19], [0, 0, 0], [0.034, 0.072, 0.038], 0.9),
    prepararPeca(cyl6, '#2b2420', [-0.096, 0.036, 0.19], [0, 0, 0], [0.034, 0.072, 0.038], 0.9),
    prepararPeca(cyl6, '#2b2420', [0.1, 0.036, -0.225], [0, 0, 0], [0.036, 0.072, 0.04], 0.9),
    prepararPeca(cyl6, '#2b2420', [-0.1, 0.036, -0.225], [0, 0, 0], [0.036, 0.072, 0.04], 0.9),
    prepararPeca(ico0, '#efe5d4', [0, 0.34, 0.01], [0, 0, 0], [0.112, 0.078, 0.255], 0.9),
    prepararPeca(ico0, '#f2e9da', [0, 0.545, 0.302], [0.35, 0, 0], [0.056, 0.165, 0.054], 0.92),
    prepararPeca(ico0, '#faf7f0', [0, 0.42, -0.32], [0, 0, 0], [0.098, 0.098, 0.062], 0.95),
    prepararPeca(cone6, '#ffffff', [0, 0.485, -0.342], [-0.45, 0, 0], [0.044, 0.115, 0.036], 0.96),
    prepararPeca(ico0, '#1c1816', [0, 0.67, 0.492], [0, 0, 0], [0.025, 0.021, 0.019], 1),
    prepararPeca(ico0, '#1a1614', [0.07, 0.71, 0.356], [0, 0, 0], [0.017, 0.017, 0.015], 1),
    prepararPeca(ico0, '#1a1614', [-0.07, 0.71, 0.356], [0, 0, 0], [0.017, 0.017, 0.015], 1),
    // Galhada direita
    prepararPeca(cyl6, '#e2d2b2', [0.075, 0.855, 0.29], [-0.24, 0, -0.46], [0.018, 0.22, 0.018], 0.88),
    prepararPeca(cone6, '#efe2c8', [0.155, 0.985, 0.255], [-0.15, 0, -0.22], [0.016, 0.125, 0.016], 0.92),
    prepararPeca(cone6, '#d9c6a2', [0.092, 0.895, 0.355], [0.58, 0, -0.25], [0.014, 0.095, 0.014], 0.9),
    prepararPeca(cone6, '#e8d9bc', [0.155, 0.945, 0.315], [0.35, 0, -0.62], [0.014, 0.095, 0.014], 0.92),
    // Galhada esquerda
    prepararPeca(cyl6, '#e2d2b2', [-0.075, 0.855, 0.29], [-0.24, 0, 0.46], [0.018, 0.22, 0.018], 0.88),
    prepararPeca(cone6, '#efe2c8', [-0.155, 0.985, 0.255], [-0.15, 0, 0.22], [0.016, 0.125, 0.016], 0.92),
    prepararPeca(cone6, '#d9c6a2', [-0.092, 0.895, 0.355], [0.58, 0, 0.25], [0.014, 0.095, 0.014], 0.9),
    prepararPeca(cone6, '#e8d9bc', [-0.155, 0.945, 0.315], [0.35, 0, 0.62], [0.014, 0.095, 0.014], 0.92),
  ]);

  // --- Javali ---
  const javaliCorpo = unir([
    prepararPeca(ico1, '#f0f0f0', [0, 0.275, 0], [0, 0, 0], [0.2, 0.18, 0.29], 0.74),
    prepararPeca(ico0, '#e4e4e4', [0, 0.34, 0.115], [0, 0, 0], [0.18, 0.15, 0.175], 0.74),
    prepararPeca(ico1, '#f2f2f2', [0, 0.28, 0.29], [0.22, 0, 0], [0.14, 0.132, 0.16], 0.78),
    prepararPeca(cyl6, '#e6e6e6', [0, 0.23, 0.415], [Math.PI * 0.5 + 0.18, 0, 0], [0.07, 0.125, 0.06], 0.78),
    prepararPeca(cone6, '#dedede', [0.098, 0.398, 0.245], [0.1, 0, -0.42], [0.044, 0.098, 0.028], 0.8),
    prepararPeca(cone6, '#dedede', [-0.098, 0.398, 0.245], [0.1, 0, 0.42], [0.044, 0.098, 0.028], 0.8),
    prepararPeca(cyl6, '#d8d8d8', [0.118, 0.115, 0.168], [0, 0, 0], [0.05, 0.205, 0.052], 0.72),
    prepararPeca(cyl6, '#d8d8d8', [-0.118, 0.115, 0.168], [0, 0, 0], [0.05, 0.205, 0.052], 0.72),
    prepararPeca(cyl6, '#d8d8d8', [0.118, 0.115, -0.168], [0, 0, 0], [0.05, 0.205, 0.052], 0.72),
    prepararPeca(cyl6, '#d8d8d8', [-0.118, 0.115, -0.168], [0, 0, 0], [0.05, 0.205, 0.052], 0.72),
  ]);
  const javaliDetalhe = unir([
    prepararPeca(cone6, '#2e2622', [0, 0.49, 0.14], [-0.2, 0, 0], [0.048, 0.125, 0.088], 0.85),
    prepararPeca(cone6, '#2e2622', [0, 0.47, 0.0], [-0.25, 0, 0], [0.045, 0.115, 0.092], 0.85),
    prepararPeca(cone6, '#2e2622', [0, 0.435, -0.14], [-0.35, 0, 0], [0.04, 0.1, 0.085], 0.85),
    prepararPeca(cyl8Flat, '#c59185', [0, 0.216, 0.478], [Math.PI * 0.5 + 0.15, 0, 0], [0.068, 0.03, 0.054], 0.9),
    prepararPeca(cone6, '#f6eedc', [0.082, 0.26, 0.422], [0.55, 0, -0.52], [0.024, 0.135, 0.024], 0.96),
    prepararPeca(cone6, '#f6eedc', [-0.082, 0.26, 0.422], [0.55, 0, 0.52], [0.024, 0.135, 0.024], 0.96),
    prepararPeca(cyl6, '#1f1a17', [0.118, 0.026, 0.168], [0, 0, 0], [0.046, 0.052, 0.048], 0.9),
    prepararPeca(cyl6, '#1f1a17', [-0.118, 0.026, 0.168], [0, 0, 0], [0.046, 0.052, 0.048], 0.9),
    prepararPeca(cyl6, '#1f1a17', [0.118, 0.026, -0.168], [0, 0, 0], [0.046, 0.052, 0.048], 0.9),
    prepararPeca(cyl6, '#1f1a17', [-0.118, 0.026, -0.168], [0, 0, 0], [0.046, 0.052, 0.048], 0.9),
    prepararPeca(ico0, '#151210', [0.102, 0.32, 0.332], [0, 0, 0], [0.018, 0.018, 0.016], 1),
    prepararPeca(ico0, '#151210', [-0.102, 0.32, 0.332], [0, 0, 0], [0.018, 0.018, 0.016], 1),
    prepararPeca(cyl6, '#382f29', [0, 0.295, -0.312], [-0.85, 0, 0], [0.02, 0.115, 0.02], 0.85),
  ]);

  // --- Raposa ---
  const raposaCorpo = unir([
    prepararPeca(ico1, '#f4f4f4', [0, 0.235, -0.01], [0, 0, 0], [0.128, 0.115, 0.25], 0.78),
    prepararPeca(cyl6, '#f0f0f0', [0, 0.305, 0.185], [0.42, 0, 0], [0.07, 0.145, 0.078], 0.8),
    prepararPeca(ico1, '#fafafa', [0, 0.375, 0.255], [0, 0, 0], [0.102, 0.086, 0.108], 0.84),
    prepararPeca(cone6, '#f4f4f4', [0, 0.35, 0.382], [Math.PI * 0.5 + 0.08, 0, 0], [0.054, 0.165, 0.048], 0.86),
    prepararPeca(cone6, '#f0f0f0', [0.07, 0.478, 0.23], [-0.1, 0, -0.22], [0.044, 0.13, 0.03], 0.84),
    prepararPeca(cone6, '#f0f0f0', [-0.07, 0.478, 0.23], [-0.1, 0, 0.22], [0.044, 0.13, 0.03], 0.84),
    prepararPeca(cyl6, '#e6e6e6', [0.08, 0.15, 0.152], [0, 0, 0], [0.034, 0.155, 0.036], 0.76),
    prepararPeca(cyl6, '#e6e6e6', [-0.08, 0.15, 0.152], [0, 0, 0], [0.034, 0.155, 0.036], 0.76),
    prepararPeca(cyl6, '#e6e6e6', [0.08, 0.15, -0.152], [0, 0, 0], [0.034, 0.155, 0.036], 0.76),
    prepararPeca(cyl6, '#e6e6e6', [-0.08, 0.15, -0.152], [0, 0, 0], [0.034, 0.155, 0.036], 0.76),
    prepararPeca(ico1, '#f6f6f6', [0, 0.26, -0.328], [0.38, 0, 0], [0.092, 0.092, 0.195], 0.82),
  ]);
  const raposaDetalhe = unir([
    prepararPeca(ico0, '#faf6ef', [0, 0.26, 0.215], [0, 0, 0], [0.085, 0.09, 0.085], 0.92),
    prepararPeca(ico0, '#f6f1e8', [0, 0.175, 0], [0, 0, 0], [0.088, 0.056, 0.195], 0.9),
    prepararPeca(cone6, '#ffffff', [0, 0.335, -0.5], [-Math.PI * 0.5 + 0.38, 0, 0], [0.08, 0.16, 0.08], 0.96),
    prepararPeca(ico0, '#faf6ef', [0.07, 0.348, 0.302], [0, 0, 0], [0.046, 0.034, 0.05], 0.92),
    prepararPeca(ico0, '#faf6ef', [-0.07, 0.348, 0.302], [0, 0, 0], [0.046, 0.034, 0.05], 0.92),
    prepararPeca(cyl6, '#241f1c', [0.08, 0.048, 0.152], [0, 0, 0], [0.03, 0.098, 0.032], 0.9),
    prepararPeca(cyl6, '#241f1c', [-0.08, 0.048, 0.152], [0, 0, 0], [0.03, 0.098, 0.032], 0.9),
    prepararPeca(cyl6, '#241f1c', [0.08, 0.048, -0.152], [0, 0, 0], [0.03, 0.098, 0.032], 0.9),
    prepararPeca(cyl6, '#241f1c', [-0.08, 0.048, -0.152], [0, 0, 0], [0.03, 0.098, 0.032], 0.9),
    prepararPeca(cone6, '#1f1a18', [0.082, 0.532, 0.224], [-0.1, 0, -0.22], [0.022, 0.052, 0.018], 1),
    prepararPeca(cone6, '#1f1a18', [-0.082, 0.532, 0.224], [-0.1, 0, 0.22], [0.022, 0.052, 0.018], 1),
    prepararPeca(ico0, '#181412', [0, 0.345, 0.468], [0, 0, 0], [0.02, 0.018, 0.016], 1),
    prepararPeca(ico0, '#181412', [0.068, 0.39, 0.312], [0, 0, 0], [0.017, 0.017, 0.015], 1),
    prepararPeca(ico0, '#181412', [-0.068, 0.39, 0.312], [0, 0, 0], [0.017, 0.017, 0.015], 1),
  ]);

  // --- Cardumes (tríade de peixes) ---
  const montarCardume = (
    corBarriga: string,
    corBarbatana: string,
    formacao: Array<{ pos: [number, number, number]; yaw: number; esc: number }>,
  ): { corpo: THREE.BufferGeometry; detalhe: THREE.BufferGeometry } => {
    const corpoPecas: THREE.BufferGeometry[] = [];
    const detalhePecas: THREE.BufferGeometry[] = [];

    for (const f of formacao) {
      const c = transformarGrupo(
        [
          prepararPeca(ico1, '#f8f8f8', [0, 0.02, 0], [0, 0, 0], [0.058, 0.072, 0.165], 0.85),
          prepararPeca(ico0, '#e6e6e6', [0, 0.055, 0.01], [0, 0, 0], [0.04, 0.044, 0.13], 0.88),
        ],
        f.pos,
        f.yaw,
        f.esc,
      );
      const d = transformarGrupo(
        [
          // Cauda bifurcada
          prepararPeca(cone6, corBarbatana, [0, 0.058, -0.195], [-1.08, 0, 0], [0.02, 0.125, 0.052], 0.94),
          prepararPeca(cone6, corBarbatana, [0, -0.012, -0.195], [1.08 - Math.PI, 0, 0], [0.02, 0.11, 0.048], 0.92),
          // Barbatana dorsal saliente (quebra a linha d'água)
          prepararPeca(cone6, corBarbatana, [0, 0.118, -0.015], [-0.36, 0, 0], [0.018, 0.11, 0.068], 0.96),
          // Peitorais
          prepararPeca(box, corBarbatana, [0.062, 0.008, 0.025], [0, 0.45, -0.55], [0.065, 0.014, 0.045], 0.94),
          prepararPeca(box, corBarbatana, [-0.062, 0.008, 0.025], [0, -0.45, 0.55], [0.065, 0.014, 0.045], 0.94),
          // Ventre claro
          prepararPeca(ico0, corBarriga, [0, -0.022, 0.01], [0, 0, 0], [0.046, 0.036, 0.125], 0.95),
          // Olhos
          prepararPeca(ico0, '#101820', [0.042, 0.036, 0.108], [0, 0, 0], [0.015, 0.015, 0.014], 1),
          prepararPeca(ico0, '#101820', [-0.042, 0.036, 0.108], [0, 0, 0], [0.015, 0.015, 0.014], 1),
        ],
        f.pos,
        f.yaw,
        f.esc,
      );
      corpoPecas.push(...c);
      detalhePecas.push(...d);
    }
    return { corpo: unir(corpoPecas), detalhe: unir(detalhePecas) };
  };

  const peixeMar = montarCardume('#eef9ff', '#c8f2ff', [
    { pos: [0, 0.025, 0.145], yaw: 0.06, esc: 1.18 },
    { pos: [-0.155, 0.012, -0.065], yaw: -0.14, esc: 0.96 },
    { pos: [0.145, 0.018, -0.035], yaw: 0.18, esc: 0.92 },
  ]);

  const peixeRio = montarCardume('#fff7e0', '#ffe49e', [
    { pos: [0, 0.024, 0.12], yaw: -0.05, esc: 1.05 },
    { pos: [-0.13, 0.012, -0.055], yaw: 0.16, esc: 0.88 },
    { pos: [0.125, 0.016, -0.03], yaw: -0.16, esc: 0.84 },
  ]);

  // --- Leão (Savana) ---
  const leaoCorpo = unir([
    prepararPeca(ico1, '#f4f4f4', [0, 0.44, -0.02], [0, 0, 0], [0.19, 0.175, 0.34], 0.78),
    prepararPeca(ico1, '#f6f6f6', [0, 0.48, 0.19], [0, 0, 0], [0.21, 0.195, 0.18], 0.82),
    prepararPeca(ico1, '#fafafa', [0, 0.56, 0.35], [0, 0, 0], [0.135, 0.125, 0.135], 0.85),
    prepararPeca(box, '#f2f2f2', [0, 0.51, 0.48], [0.12, 0, 0], [0.11, 0.095, 0.14], 0.86),
    prepararPeca(cyl6, '#eaeaea', [0.125, 0.21, 0.22], [0, 0, 0], [0.055, 0.36, 0.058], 0.76),
    prepararPeca(cyl6, '#eaeaea', [-0.125, 0.21, 0.22], [0, 0, 0], [0.055, 0.36, 0.058], 0.76),
    prepararPeca(cyl6, '#e3e3e3', [0.125, 0.21, -0.22], [0.08, 0, 0], [0.058, 0.36, 0.062], 0.75),
    prepararPeca(cyl6, '#e3e3e3', [-0.125, 0.21, -0.22], [0.08, 0, 0], [0.058, 0.36, 0.062], 0.75),
    prepararPeca(cyl6, '#ececec', [0, 0.34, -0.42], [-0.95, 0, 0], [0.025, 0.34, 0.025], 0.8),
  ]);
  const leaoDetalhe = unir([
    // Juba espessa marrom-escura em camadas
    prepararPeca(ico1, '#4a2b17', [0, 0.56, 0.28], [0, 0, 0], [0.23, 0.24, 0.19], 0.76),
    prepararPeca(ico0, '#3c2110', [0, 0.62, 0.25], [0.2, 0, 0], [0.25, 0.22, 0.16], 0.74),
    prepararPeca(cone6, '#4f2f1a', [0, 0.77, 0.27], [-0.25, 0, 0], [0.14, 0.16, 0.14], 0.84),
    // Orelhas arredondadas
    prepararPeca(ico0, '#d89f50', [0.12, 0.69, 0.34], [0, 0, 0], [0.04, 0.042, 0.028], 0.88),
    prepararPeca(ico0, '#d89f50', [-0.12, 0.69, 0.34], [0, 0, 0], [0.04, 0.042, 0.028], 0.88),
    // Tufo escuro na ponta da cauda
    prepararPeca(ico0, '#361f12', [0, 0.22, -0.57], [0, 0, 0], [0.055, 0.055, 0.075], 0.86),
    // Ventre claro, focinho e olhos
    prepararPeca(ico0, '#f3e2be', [0, 0.32, 0.0], [0, 0, 0], [0.14, 0.09, 0.26], 0.92),
    prepararPeca(ico0, '#1e1612', [0, 0.53, 0.555], [0, 0, 0], [0.036, 0.028, 0.024], 1),
    prepararPeca(ico0, '#1b140f', [0.072, 0.59, 0.44], [0, 0, 0], [0.02, 0.02, 0.018], 1),
    prepararPeca(ico0, '#1b140f', [-0.072, 0.59, 0.44], [0, 0, 0], [0.02, 0.02, 0.018], 1),
  ]);

  // --- Onça (Floresta Tropical) ---
  const oncaCorpo = unir([
    prepararPeca(ico1, '#f5f5f5', [0, 0.37, 0.0], [0, 0, 0], [0.165, 0.145, 0.34], 0.78),
    prepararPeca(ico1, '#f7f7f7', [0, 0.40, 0.21], [0, 0, 0], [0.155, 0.14, 0.16], 0.8),
    prepararPeca(ico1, '#fafafa', [0, 0.47, 0.36], [0, 0, 0], [0.125, 0.11, 0.13], 0.84),
    prepararPeca(box, '#f2f2f2', [0, 0.43, 0.47], [0.1, 0, 0], [0.095, 0.082, 0.125], 0.86),
    prepararPeca(ico0, '#eeeeee', [0.09, 0.565, 0.34], [0, 0, -0.3], [0.038, 0.048, 0.026], 0.84),
    prepararPeca(ico0, '#eeeeee', [-0.09, 0.565, 0.34], [0, 0, 0.3], [0.038, 0.048, 0.026], 0.84),
    prepararPeca(cyl6, '#eaeaea', [0.11, 0.18, 0.21], [0, 0, 0], [0.048, 0.31, 0.052], 0.76),
    prepararPeca(cyl6, '#eaeaea', [-0.11, 0.18, 0.21], [0, 0, 0], [0.048, 0.31, 0.052], 0.76),
    prepararPeca(cyl6, '#e2e2e2', [0.115, 0.18, -0.21], [0.08, 0, 0], [0.052, 0.31, 0.055], 0.75),
    prepararPeca(cyl6, '#e2e2e2', [-0.115, 0.18, -0.21], [0.08, 0, 0], [0.052, 0.31, 0.055], 0.75),
    prepararPeca(cyl6, '#ededed', [0, 0.28, -0.44], [-0.9, 0, 0], [0.032, 0.38, 0.032], 0.8),
  ]);
  const oncaDetalhe = unir([
    // Manchas / rosetas escuras ao longo do dorso e flancos
    prepararPeca(ico0, '#231a14', [0.115, 0.43, 0.12], [0, 0, 0], [0.04, 0.036, 0.048], 0.9),
    prepararPeca(ico0, '#231a14', [-0.115, 0.43, 0.12], [0, 0, 0], [0.04, 0.036, 0.048], 0.9),
    prepararPeca(ico0, '#231a14', [0.125, 0.41, -0.06], [0, 0, 0], [0.042, 0.038, 0.05], 0.9),
    prepararPeca(ico0, '#231a14', [-0.125, 0.41, -0.06], [0, 0, 0], [0.042, 0.038, 0.05], 0.9),
    prepararPeca(ico0, '#231a14', [0.105, 0.39, -0.21], [0, 0, 0], [0.038, 0.036, 0.046], 0.9),
    prepararPeca(ico0, '#231a14', [-0.105, 0.39, -0.21], [0, 0, 0], [0.038, 0.036, 0.046], 0.9),
    prepararPeca(ico0, '#231a14', [0, 0.505, 0.02], [0, 0, 0], [0.045, 0.026, 0.058], 0.9),
    prepararPeca(ico0, '#231a14', [0, 0.495, -0.14], [0, 0, 0], [0.042, 0.026, 0.052], 0.9),
    prepararPeca(ico0, '#1e1612', [0, 0.19, -0.58], [0, 0, 0], [0.038, 0.038, 0.055], 0.9),
    // Ventre claro, focinho e olhos âmbar/escuros
    prepararPeca(ico0, '#f5ebd8', [0, 0.27, 0.02], [0, 0, 0], [0.115, 0.068, 0.25], 0.92),
    prepararPeca(ico0, '#1b1512', [0, 0.44, 0.535], [0, 0, 0], [0.03, 0.024, 0.022], 1),
    prepararPeca(ico0, '#17120e', [0.068, 0.495, 0.445], [0, 0, 0], [0.018, 0.019, 0.016], 1),
    prepararPeca(ico0, '#17120e', [-0.068, 0.495, 0.445], [0, 0, 0], [0.018, 0.019, 0.016], 1),
  ]);

  // --- Crocodilo (Pântano) ---
  const crocodiloCorpo = unir([
    // Tronco baixo e largo
    prepararPeca(ico1, '#f0f0f0', [0, 0.145, -0.02], [0, 0, 0], [0.22, 0.105, 0.42], 0.75),
    // Cabeça achatada e focinho longo
    prepararPeca(box, '#f4f4f4', [0, 0.165, 0.42], [0.04, 0, 0], [0.22, 0.10, 0.24], 0.8),
    prepararPeca(box, '#eeeeee', [0, 0.145, 0.68], [0.03, 0, 0], [0.14, 0.075, 0.34], 0.82),
    // Cauda segmentada longa
    prepararPeca(cone6, '#e6e6e6', [0, 0.135, -0.62], [-Math.PI * 0.5, 0, 0], [0.145, 0.56, 0.088], 0.74),
    // 4 patas curtas abertas
    prepararPeca(box, '#e2e2e2', [0.23, 0.08, 0.19], [0, 0.25, -0.35], [0.14, 0.065, 0.085], 0.74),
    prepararPeca(box, '#e2e2e2', [-0.23, 0.08, 0.19], [0, -0.25, 0.35], [0.14, 0.065, 0.085], 0.74),
    prepararPeca(box, '#dddddd', [0.23, 0.08, -0.20], [0, -0.2, -0.35], [0.15, 0.07, 0.09], 0.74),
    prepararPeca(box, '#dddddd', [-0.23, 0.08, -0.20], [0, 0.2, 0.35], [0.15, 0.07, 0.09], 0.74),
  ]);
  const crocodiloDetalhe = unir([
    // Cristas dorsais (osteodermas)
    prepararPeca(cone6, '#293e23', [0.055, 0.245, 0.12], [0, 0, 0], [0.036, 0.065, 0.065], 0.86),
    prepararPeca(cone6, '#293e23', [-0.055, 0.245, 0.12], [0, 0, 0], [0.036, 0.065, 0.065], 0.86),
    prepararPeca(cone6, '#293e23', [0.055, 0.245, -0.04], [0, 0, 0], [0.038, 0.068, 0.065], 0.86),
    prepararPeca(cone6, '#293e23', [-0.055, 0.245, -0.04], [0, 0, 0], [0.038, 0.068, 0.065], 0.86),
    prepararPeca(cone6, '#293e23', [0.045, 0.235, -0.20], [0, 0, 0], [0.032, 0.06, 0.06], 0.86),
    prepararPeca(cone6, '#293e23', [-0.045, 0.235, -0.20], [0, 0, 0], [0.032, 0.06, 0.06], 0.86),
    prepararPeca(cone6, '#2b4024', [0, 0.21, -0.44], [0, 0, 0], [0.032, 0.055, 0.068], 0.86),
    prepararPeca(cone6, '#2b4024', [0, 0.185, -0.62], [0, 0, 0], [0.026, 0.048, 0.062], 0.86),
    // Dentes brancos laterais do focinho
    prepararPeca(cone6, '#f6f2e6', [0.072, 0.11, 0.62], [Math.PI, 0, 0], [0.015, 0.038, 0.015], 0.96),
    prepararPeca(cone6, '#f6f2e6', [-0.072, 0.11, 0.62], [Math.PI, 0, 0], [0.015, 0.038, 0.015], 0.96),
    prepararPeca(cone6, '#f6f2e6', [0.072, 0.11, 0.74], [Math.PI, 0, 0], [0.015, 0.038, 0.015], 0.96),
    prepararPeca(cone6, '#f6f2e6', [-0.072, 0.11, 0.74], [Math.PI, 0, 0], [0.015, 0.038, 0.015], 0.96),
    // Olhos salientes
    prepararPeca(ico0, '#d8aa32', [0.082, 0.225, 0.44], [0, 0, 0], [0.026, 0.024, 0.026], 0.98),
    prepararPeca(ico0, '#d8aa32', [-0.082, 0.225, 0.44], [0, 0, 0], [0.026, 0.024, 0.026], 0.98),
    prepararPeca(ico0, '#121210', [0.086, 0.23, 0.455], [0, 0, 0], [0.012, 0.018, 0.012], 1),
    prepararPeca(ico0, '#121210', [-0.086, 0.23, 0.455], [0, 0, 0], [0.012, 0.018, 0.012], 1),
  ]);

  // --- Urso (Taiga) ---
  const ursoCorpo = unir([
    // Corpo robusto e largo
    prepararPeca(ico1, '#f2f2f2', [0, 0.46, -0.02], [0, 0, 0], [0.28, 0.245, 0.40], 0.74),
    // Corcova muscular nos ombros
    prepararPeca(ico1, '#ececec', [0, 0.56, 0.17], [0, 0, 0], [0.25, 0.22, 0.22], 0.76),
    // Cabeça larga
    prepararPeca(ico1, '#f5f5f5', [0, 0.58, 0.40], [0, 0, 0], [0.175, 0.16, 0.175], 0.8),
    // Orelhas arredondadas
    prepararPeca(ico0, '#e8e8e8', [0.125, 0.72, 0.36], [0, 0, 0], [0.052, 0.052, 0.036], 0.82),
    prepararPeca(ico0, '#e8e8e8', [-0.125, 0.72, 0.36], [0, 0, 0], [0.052, 0.052, 0.036], 0.82),
    // Patas grossas
    prepararPeca(cyl6, '#e2e2e2', [0.165, 0.20, 0.21], [0, 0, 0], [0.082, 0.36, 0.085], 0.72),
    prepararPeca(cyl6, '#e2e2e2', [-0.165, 0.20, 0.21], [0, 0, 0], [0.082, 0.36, 0.085], 0.72),
    prepararPeca(cyl6, '#dadada', [0.17, 0.20, -0.22], [0.06, 0, 0], [0.088, 0.36, 0.09], 0.72),
    prepararPeca(cyl6, '#dadada', [-0.17, 0.20, -0.22], [0.06, 0, 0], [0.088, 0.36, 0.09], 0.72),
    // Cauda curta
    prepararPeca(ico0, '#e4e4e4', [0, 0.46, -0.40], [0, 0, 0], [0.075, 0.075, 0.075], 0.78),
  ]);
  const ursoDetalhe = unir([
    // Focinho mais claro
    prepararPeca(box, '#baa082', [0, 0.535, 0.545], [0.08, 0, 0], [0.12, 0.095, 0.14], 0.88),
    prepararPeca(ico0, '#181412', [0, 0.555, 0.62], [0, 0, 0], [0.042, 0.032, 0.028], 1),
    prepararPeca(ico0, '#151210', [0.082, 0.62, 0.525], [0, 0, 0], [0.02, 0.02, 0.018], 1),
    prepararPeca(ico0, '#151210', [-0.082, 0.62, 0.525], [0, 0, 0], [0.02, 0.02, 0.018], 1),
    // Garras escuras nas 4 patas
    prepararPeca(box, '#1e1916', [0.165, 0.032, 0.27], [0, 0, 0], [0.08, 0.055, 0.07], 0.92),
    prepararPeca(box, '#1e1916', [-0.165, 0.032, 0.27], [0, 0, 0], [0.08, 0.055, 0.07], 0.92),
    prepararPeca(box, '#1e1916', [0.17, 0.032, -0.16], [0, 0, 0], [0.082, 0.055, 0.07], 0.92),
    prepararPeca(box, '#1e1916', [-0.17, 0.032, -0.16], [0, 0, 0], [0.082, 0.055, 0.07], 0.92),
  ]);

  ico0.dispose();
  ico1.dispose();
  cyl6.dispose();
  cyl8Flat.dispose();
  cone6.dispose();
  box.dispose();

  return {
    coelho: { corpo: coelhoCorpo, detalhe: coelhoDetalhe, ehAgua: false, raioSombra: 0.25 },
    cervo: { corpo: cervoCorpo, detalhe: cervoDetalhe, ehAgua: false, raioSombra: 0.38 },
    javali: { corpo: javaliCorpo, detalhe: javaliDetalhe, ehAgua: false, raioSombra: 0.36 },
    raposa: { corpo: raposaCorpo, detalhe: raposaDetalhe, ehAgua: false, raioSombra: 0.33 },
    peixe_mar: { corpo: peixeMar.corpo, detalhe: peixeMar.detalhe, ehAgua: true, raioSombra: 0 },
    peixe_rio: { corpo: peixeRio.corpo, detalhe: peixeRio.detalhe, ehAgua: true, raioSombra: 0 },
    leao: { corpo: leaoCorpo, detalhe: leaoDetalhe, ehAgua: false, raioSombra: 0.48 },
    onca: { corpo: oncaCorpo, detalhe: oncaDetalhe, ehAgua: false, raioSombra: 0.44 },
    crocodilo: { corpo: crocodiloCorpo, detalhe: crocodiloDetalhe, ehAgua: false, raioSombra: 0.56 },
    urso: { corpo: ursoCorpo, detalhe: ursoDetalhe, ehAgua: false, raioSombra: 0.54 },
  };
}

export class GerenciadorFauna {
  readonly grupo = new THREE.Group();

  private readonly modelos: Record<TipoFauna, ModeloFauna>;
  private readonly matTerra: THREE.MeshStandardMaterial;
  private readonly matPeixe: THREE.MeshStandardMaterial;
  private readonly geoSombra: THREE.CircleGeometry;
  private readonly matSombra: THREE.MeshBasicMaterial;
  private readonly geoOnda: THREE.RingGeometry;
  private readonly matOnda: THREE.MeshBasicMaterial;

  private lotes: LoteEspecie[] = [];
  private readonly cacheMovimento = new Map<string, EstadoMovimentoCache>();
  private readonly itemPorId = new Map<string, InstanciaAtiva>();
  private sombrasMesh: THREE.InstancedMesh | null = null;
  private ondasMesh: THREE.InstancedMesh | null = null;

  private mapa: ResultadoGeracaoWorker | null = null;
  private usarSombras = false;
  private assinatura = '';
  private ultimoTempo = 0;

  constructor() {
    this.modelos = criarBibliotecaFauna();

    this.matTerra = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.76,
      metalness: 0.04,
      flatShading: true,
    });

    this.matPeixe = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.32,
      metalness: 0.14,
      flatShading: true,
    });

    this.geoSombra = new THREE.CircleGeometry(1, 14);
    this.geoSombra.rotateX(-Math.PI / 2);
    this.matSombra = new THREE.MeshBasicMaterial({
      color: '#111612',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });

    this.geoOnda = new THREE.RingGeometry(0.24, 0.31, 22);
    this.geoOnda.rotateX(-Math.PI / 2);
    this.matOnda = new THREE.MeshBasicMaterial({
      color: '#e8fbff',
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  definirMapa(mapa: ResultadoGeracaoWorker): void {
    this.mapa = mapa;
    this.assinatura = '';
    this.cacheMovimento.clear();
    this.itemPorId.clear();
    this.limparLotes();
  }

  definirSombras(ativo: boolean): void {
    this.usarSombras = ativo;
    for (const lote of this.lotes) {
      if (!lote.ehAgua) {
        lote.meshCorpo.castShadow = ativo;
        lote.meshDetalhe.castShadow = ativo;
      }
    }
  }

  private limparLotes(): void {
    for (const lote of this.lotes) {
      this.grupo.remove(lote.meshCorpo);
      this.grupo.remove(lote.meshDetalhe);
      lote.meshCorpo.dispose();
      lote.meshDetalhe.dispose();
    }
    this.lotes = [];

    if (this.sombrasMesh) {
      this.grupo.remove(this.sombrasMesh);
      this.sombrasMesh.dispose();
      this.sombrasMesh = null;
    }
    if (this.ondasMesh) {
      this.grupo.remove(this.ondasMesh);
      this.ondasMesh.dispose();
      this.ondasMesh = null;
    }
  }

  private calcularAlturaAgua(idx: number): number {
    const m = this.mapa;
    if (!m) return ALTURA_AGUA_MAR;
    const ta = m.tipoAgua[idx];
    const def = LISTA_TILES[m.tile[idx]];
    if (ta === AGUA_MAR || ta === AGUA_FOZ) {
      return ALTURA_AGUA_MAR;
    }
    if (ta === AGUA_RIO || ta === AGUA_LAGOA || ta === AGUA_OASIS) {
      return Math.max(ALTURA_AGUA_MAR + 0.02, m.elevacao[idx] - ALTURA_LAJE);
    }
    if (def.ehAgua) {
      return Math.max(ALTURA_AGUA_MAR + 0.02, m.elevacao[idx] - ALTURA_LAJE * 0.5);
    }
    return ALTURA_AGUA_MAR;
  }

  sincronizar(
    fauna: EntidadeFauna[],
    esgotados: Record<string, RegistroEsgotamento>,
    horaTotal: number,
  ): void {
    const m = this.mapa;
    if (!m || fauna.length === 0) {
      if (this.assinatura !== 'vazio') {
        this.limparLotes();
        this.itemPorId.clear();
        this.assinatura = 'vazio';
      }
      return;
    }

    const tam = m.tamanho;
    const metade = tam * 0.5;

    // Assinatura baseada apenas no conjunto de IDs ativos (deslocamentos atualizam alvos sem recriar InstancedMesh)
    const ativos: EntidadeFauna[] = [];
    let hashIds = fauna.length * 31;
    for (let i = 0; i < fauna.length; i++) {
      const a = fauna[i];
      if (!faunaEstaAtiva(esgotados, a, horaTotal)) continue;
      ativos.push(a);
      hashIds = (hashIds * 131 + i * 17 + a.tipo.charCodeAt(0)) | 0;
    }
    const primeiroId = ativos.length > 0 ? ativos[0].id : '';
    const ultimoId = ativos.length > 0 ? ativos[ativos.length - 1].id : '';
    const novaAssinatura = `${m.parametros.seed}:${ativos.length}:${hashIds}:${primeiroId}:${ultimoId}`;

    if (novaAssinatura === this.assinatura) {
      // Atualiza somente posições-alvo, rotação e estado de perseguição em-loco
      for (const a of ativos) {
        const it = this.itemPorId.get(a.id);
        if (!it || a.x < 0 || a.y < 0 || a.x >= tam || a.y >= tam) continue;
        const idx = a.y * tam + a.x;
        const def = LISTA_TILES[m.tile[idx]];
        const ehAguaTile = a.ehAgua || def.ehAgua || m.tipoAgua[idx] !== 0;
        const yAlvo = ehAguaTile
          ? this.calcularAlturaAgua(idx) - (a.tipo === 'crocodilo' ? 0.04 : 0)
          : Math.max(ALTURA_AGUA_MAR + 0.01, avaliarAlturaSuperficieMapa(m, a.x, a.y, 0.5, 0.5));
        it.alvoX = a.x - metade + 0.5;
        it.alvoY = yAlvo;
        it.alvoZ = a.y - metade + 0.5;
        it.rotAlvo = a.rotacao;
        it.emPerseguicao = Boolean(a.emPerseguicao);
      }
      return;
    }
    this.assinatura = novaAssinatura;

    this.limparLotes();
    this.itemPorId.clear();
    if (ativos.length === 0) return;

    const porTipo: Record<TipoFauna, InstanciaAtiva[]> = {
      coelho: [],
      cervo: [],
      javali: [],
      raposa: [],
      peixe_mar: [],
      peixe_rio: [],
      leao: [],
      onca: [],
      crocodilo: [],
      urso: [],
    };

    let totalTerra = 0;
    let totalAgua = 0;

    for (const a of ativos) {
      if (a.x < 0 || a.y < 0 || a.x >= tam || a.y >= tam) continue;
      const idx = a.y * tam + a.x;
      const def = LISTA_TILES[m.tile[idx]];
      const ehAguaTile = a.ehAgua || def.ehAgua || m.tipoAgua[idx] !== 0;
      const yBase = ehAguaTile
        ? this.calcularAlturaAgua(idx) - (a.tipo === 'crocodilo' ? 0.04 : 0)
        : Math.max(ALTURA_AGUA_MAR + 0.01, avaliarAlturaSuperficieMapa(m, a.x, a.y, 0.5, 0.5));
      const tx = a.x - metade + 0.5;
      const tz = a.y - metade + 0.5;
      const prev = this.cacheMovimento.get(a.id);
      const inst: InstanciaAtiva = {
        id: a.id,
        curX: prev ? prev.curX : tx,
        curY: prev ? prev.curY : yBase,
        curZ: prev ? prev.curZ : tz,
        alvoX: tx,
        alvoY: yBase,
        alvoZ: tz,
        rotAtual: prev ? prev.rotAtual : a.rotacao,
        rotAlvo: a.rotacao,
        escala: a.escala,
        fase: a.rotacao,
        corHex: a.corHex,
        emPerseguicao: Boolean(a.emPerseguicao),
      };
      this.cacheMovimento.set(a.id, {
        curX: inst.curX,
        curY: inst.curY,
        curZ: inst.curZ,
        rotAtual: inst.rotAtual,
      });
      this.itemPorId.set(a.id, inst);
      porTipo[a.tipo].push(inst);
      if (a.ehAgua) totalAgua++;
      else totalTerra++;
    }

    for (const tipo of TODOS_TIPOS) {
      const itens = porTipo[tipo];
      if (itens.length === 0) continue;
      const mod = this.modelos[tipo];
      const mat = mod.ehAgua ? this.matPeixe : this.matTerra;

      const meshCorpo = new THREE.InstancedMesh(mod.corpo, mat, itens.length);
      const meshDetalhe = new THREE.InstancedMesh(mod.detalhe, mat, itens.length);
      meshCorpo.frustumCulled = false;
      meshDetalhe.frustumCulled = false;

      if (mod.ehAgua) {
        meshCorpo.renderOrder = 2;
        meshDetalhe.renderOrder = 2;
      } else {
        meshCorpo.castShadow = this.usarSombras;
        meshCorpo.receiveShadow = true;
        meshDetalhe.castShadow = this.usarSombras;
        meshDetalhe.receiveShadow = true;
      }

      for (let i = 0; i < itens.length; i++) {
        _tmpCor.set(itens[i].corHex);
        meshCorpo.setColorAt(i, _tmpCor);
      }
      if (meshCorpo.instanceColor) meshCorpo.instanceColor.needsUpdate = true;

      this.grupo.add(meshCorpo);
      this.grupo.add(meshDetalhe);
      this.lotes.push({
        tipo,
        ehAgua: mod.ehAgua,
        raioSombra: mod.raioSombra,
        meshCorpo,
        meshDetalhe,
        itens,
      });
    }

    if (totalTerra > 0) {
      this.sombrasMesh = new THREE.InstancedMesh(this.geoSombra, this.matSombra, totalTerra);
      this.sombrasMesh.frustumCulled = false;
      this.sombrasMesh.renderOrder = 1;
      this.grupo.add(this.sombrasMesh);
    }

    if (totalAgua > 0) {
      // Dois anéis concêntricos defasados por cardume para leitura clara na água
      this.ondasMesh = new THREE.InstancedMesh(this.geoOnda, this.matOnda, totalAgua * 2);
      this.ondasMesh.frustumCulled = false;
      this.ondasMesh.renderOrder = 2;
      this.grupo.add(this.ondasMesh);
    }

    this.atualizarMatrizes(0, this.ultimoTempo);
  }

  private atualizarMatrizes(dt: number, tempo: number): void {
    let idxSombra = 0;
    let idxOnda = 0;
    const fatorLerp = dt > 0 ? 1 - Math.exp(-7.5 * Math.min(dt, 0.1)) : 1;

    for (const lote of this.lotes) {
      const { tipo, ehAgua, raioSombra, meshCorpo, meshDetalhe, itens } = lote;
      const ehPred = tipo === 'leao' || tipo === 'onca' || tipo === 'crocodilo' || tipo === 'urso';

      for (let i = 0; i < itens.length; i++) {
        const it = itens[i];
        if (dt > 0) {
          it.curX += (it.alvoX - it.curX) * fatorLerp;
          it.curY += (it.alvoY - it.curY) * fatorLerp;
          it.curZ += (it.alvoZ - it.curZ) * fatorLerp;
          let dRot = it.rotAlvo - it.rotAtual;
          while (dRot > Math.PI) dRot -= Math.PI * 2;
          while (dRot < -Math.PI) dRot += Math.PI * 2;
          it.rotAtual += dRot * fatorLerp;
          const cached = this.cacheMovimento.get(it.id);
          if (cached) {
            cached.curX = it.curX;
            cached.curY = it.curY;
            cached.curZ = it.curZ;
            cached.rotAtual = it.rotAtual;
          }
        }

        const t = tempo + it.fase * 1.7;

        if (ehAgua) {
          const raioOrbita = tipo === 'peixe_rio' ? 0.14 : 0.21;
          const vel = tipo === 'peixe_rio' ? 1.05 : 0.88;
          const ang = it.fase + tempo * vel;
          const px = it.curX + Math.cos(ang) * raioOrbita;
          const pz = it.curZ + Math.sin(ang) * raioOrbita;
          const bob = Math.sin(t * 2.9) * 0.016;
          // Tangente horária/anti-horária para +Z apontar no sentido do nado
          const yaw = -ang;
          const wiggle = Math.sin(t * 7.2) * 0.14;
          const s = it.escala;

          _dummy.position.set(px, it.curY + 0.055 + bob, pz);
          _dummy.rotation.set(0, yaw + wiggle * 0.45, wiggle);
          _dummy.scale.set(s, s, s);
          _dummy.updateMatrix();
          meshCorpo.setMatrixAt(i, _dummy.matrix);
          meshDetalhe.setMatrixAt(i, _dummy.matrix);

          if (this.ondasMesh) {
            const baseEsc = (tipo === 'peixe_rio' ? 1.05 : 1.32) * s;
            for (let r = 0; r < 2; r++) {
              const ciclo = (tempo * 0.48 + it.fase * 0.37 + r * 0.5) % 1;
              const escOnda = baseEsc * (0.45 + ciclo * 1.05);
              _dummy.position.set(it.curX, it.curY + 0.032 + r * 0.002, it.curZ);
              _dummy.rotation.set(0, 0, 0);
              _dummy.scale.set(escOnda, 1, escOnda);
              _dummy.updateMatrix();
              this.ondasMesh.setMatrixAt(idxOnda, _dummy.matrix);

              // Atenua levemente o anel mais expandido usando cor por instância
              const brilho = 1.0 - ciclo * 0.55;
              _tmpCor.setRGB(brilho * 0.9, brilho * 0.98, brilho);
              this.ondasMesh.setColorAt(idxOnda, _tmpCor);
              idxOnda++;
            }
          }
          continue;
        }

        // Animais terrestres e predadores
        let dx = 0;
        let dz = 0;
        let dy = 0;
        let yaw = it.rotAtual;
        let sy = it.escala;

        if (tipo === 'coelho') {
          const cicloPulo = Math.sin(t * 2.1);
          const pulo = cicloPulo > 0.45 ? Math.sin(((cicloPulo - 0.45) / 0.55) * Math.PI) : 0;
          dy = pulo * 0.085 * it.escala;
          dx = Math.cos(it.fase + tempo * 0.28) * 0.1;
          dz = Math.sin(it.fase + tempo * 0.28) * 0.1;
          yaw = it.fase + Math.sin(t * 0.65) * 0.55;
          sy = it.escala * (1 + pulo * 0.08);
        } else if (ehPred) {
          const movendo = Math.hypot(it.alvoX - it.curX, it.alvoZ - it.curZ) > 0.03;
          const passoFreq = it.emPerseguicao || movendo ? 8.5 : 2.1;
          const amp = movendo ? 0.02 : 0.07;
          dx = Math.cos(it.fase * 1.1 + tempo * 0.2) * amp;
          dz = Math.sin(it.fase * 0.8 + tempo * 0.18) * amp;
          dy = movendo ? Math.abs(Math.sin(tempo * passoFreq)) * 0.045 : 0;
          yaw = it.rotAtual + (movendo ? 0 : Math.sin(t * 0.55) * 0.22);
          sy = it.escala * (1 + Math.sin(t * (it.emPerseguicao ? 4.2 : 2.0)) * 0.035);
        } else {
          const amp = tipo === 'cervo' ? 0.08 : 0.11;
          const vel = tipo === 'raposa' ? 0.24 : 0.16;
          dx = Math.cos(it.fase * 1.3 + tempo * vel) * amp;
          dz = Math.sin(it.fase * 0.9 + tempo * vel * 0.85) * amp;
          yaw = it.fase + Math.sin(t * 0.48) * 0.36;
          sy = it.escala * (1 + Math.sin(t * 2.0) * 0.025);
        }

        _dummy.position.set(it.curX + dx, it.curY + dy, it.curZ + dz);
        _dummy.rotation.set(0, yaw, 0);
        _dummy.scale.set(it.escala, sy, it.escala);
        _dummy.updateMatrix();
        meshCorpo.setMatrixAt(i, _dummy.matrix);
        meshDetalhe.setMatrixAt(i, _dummy.matrix);

        if (this.sombrasMesh) {
          const fatorAlt = Math.max(0.72, 1 - dy * 2.2);
          const rs = raioSombra * it.escala * fatorAlt;
          _dummy.position.set(it.curX + dx, it.curY + 0.014, it.curZ + dz);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(rs, 1, rs);
          _dummy.updateMatrix();
          this.sombrasMesh.setMatrixAt(idxSombra++, _dummy.matrix);
        }
      }

      meshCorpo.instanceMatrix.needsUpdate = true;
      meshDetalhe.instanceMatrix.needsUpdate = true;
    }

    if (this.sombrasMesh) {
      this.sombrasMesh.instanceMatrix.needsUpdate = true;
    }
    if (this.ondasMesh) {
      this.ondasMesh.instanceMatrix.needsUpdate = true;
      if (this.ondasMesh.instanceColor) this.ondasMesh.instanceColor.needsUpdate = true;
    }
  }

  atualizar(dt: number, tempo: number, zoom: number, modoNormal: boolean, animar: boolean): void {
    const visivel = modoNormal && zoom >= 0.45 && this.lotes.length > 0;
    this.grupo.visible = visivel;
    if (!visivel) return;

    if (animar) {
      this.ultimoTempo = tempo;
      this.atualizarMatrizes(dt, tempo);
    }
  }

  dispose(): void {
    this.limparLotes();
    for (const tipo of TODOS_TIPOS) {
      this.modelos[tipo].corpo.dispose();
      this.modelos[tipo].detalhe.dispose();
    }
    this.matTerra.dispose();
    this.matPeixe.dispose();
    this.geoSombra.dispose();
    this.matSombra.dispose();
    this.geoOnda.dispose();
    this.matOnda.dispose();
  }
}

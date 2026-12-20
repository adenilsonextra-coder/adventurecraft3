/**
 * Entidades 3D procedurais compostas (THREE.Group com pivô na base central) para o
 * modo de sobrevivência: náufrago animado, barco naufragado, 10 estruturas construíveis,
 * 7 tipos de pontos de interesse, trilha de caminho A* e pré-visualização de construção.
 */

import * as THREE from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import {
  avaliarAlturaNaSuperficie,
  avaliarAlturaSuperficieMapa,
  criarGeometriaTopTileVazia,
  obterGeometriaTopTileMapa,
} from '../gen/relevoSuperficie';
import {
  alturaSuperficieTile,
  calcularPosicaoPatrulhaHelicoptero,
  criarFerimentosZerados,
  ehTileAguaLiquida,
} from '../jogo/logicaJogo';
import { alturaCoberturaGramaTile } from './coberturaGrama';
import type {
  CoordTile,
  EstruturaConstruida,
  FerimentosRegioes,
  IdEstrutura,
  MissaoResgate,
  PassoCaminho,
  PontoInteresse,
  TipoAnimacaoAcao,
  TipoCustoPasso,
  TipoPOI,
} from '../jogo/tiposJogo';
import { ALTURA_AGUA_MAR, type ResultadoGeracaoWorker } from '../tipos';

export interface CallbacksResgateEngine {
  onDetectarJogadorHelicoptero?: (pos: { x: number; y: number; rotacao: number }) => void;
  onExtracaoConcluida?: () => void;
}

function criarTexturaSombraContato(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, 'rgba(6, 10, 14, 0.56)');
  g.addColorStop(0.65, 'rgba(6, 10, 14, 0.24)');
  g.addColorStop(1, 'rgba(6, 10, 14, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/** Disco branco com contorno escuro nítido para destacar bolinhas brancas/amarelas/vermelhas em qualquer terreno. */
function criarTexturaPontoCaminho(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 64);
  ctx.beginPath();
  ctx.arc(32, 32, 27, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10, 16, 24, 0.92)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(32, 32, 20.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/** Disco vermelho de alerta com exclamação nítida para indicar passos com risco de dano no trajeto. */
function criarTexturaPontoPerigo(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 64);
  ctx.beginPath();
  ctx.arc(32, 32, 29, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10, 16, 24, 0.96)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(32, 32, 22.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ef4444';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(29, 16, 6, 18);
  ctx.beginPath();
  ctx.arc(32, 42, 3.6, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

interface PaletaMateriais {
  madeira: THREE.MeshStandardMaterial;
  madeiraEscura: THREE.MeshStandardMaterial;
  madeiraClara: THREE.MeshStandardMaterial;
  lona: THREE.MeshStandardMaterial;
  folha: THREE.MeshStandardMaterial;
  palha: THREE.MeshStandardMaterial;
  palhaEscura: THREE.MeshStandardMaterial;
  folhaBananeira: THREE.MeshStandardMaterial;
  nervuraFolha: THREE.MeshStandardMaterial;
  pedra: THREE.MeshStandardMaterial;
  pedraEscura: THREE.MeshStandardMaterial;
  argila: THREE.MeshStandardMaterial;
  latao: THREE.MeshStandardMaterial;
  cobre: THREE.MeshStandardMaterial;
  ferro: THREE.MeshStandardMaterial;
  cristal: THREE.MeshStandardMaterial;
  chama: THREE.MeshBasicMaterial;
  brasa: THREE.MeshStandardMaterial;
  feixe: THREE.MeshBasicMaterial;
  pele: THREE.MeshStandardMaterial;
  tunica: THREE.MeshStandardMaterial;
  calca: THREE.MeshStandardMaterial;
  bota: THREE.MeshStandardMaterial;
  faixa: THREE.MeshStandardMaterial;
  boia: THREE.MeshStandardMaterial;
  fruta: THREE.MeshStandardMaterial;
  sangue: THREE.MeshStandardMaterial;
  sangueEscuro: THREE.MeshStandardMaterial;
  curativo: THREE.MeshStandardMaterial;
  beaconVermelho: THREE.MeshBasicMaterial;
  beaconHalo: THREE.MeshBasicMaterial;
  ledComunicador: THREE.MeshBasicMaterial;
  holofoteHeli: THREE.MeshBasicMaterial;
  zonaResgate: THREE.MeshBasicMaterial;
  anelPoi: THREE.MeshBasicMaterial;
  anelPoiDescoberto: THREE.MeshBasicMaterial;
  anelPronto: THREE.MeshBasicMaterial;
  anelJogador: THREE.MeshBasicMaterial;
  pontoNormal: THREE.MeshBasicMaterial;
  pontoFloresta: THREE.MeshBasicMaterial;
  pontoSubida: THREE.MeshBasicMaterial;
  pontoPerigo: THREE.MeshBasicMaterial;
  trilhaVerde: THREE.MeshBasicMaterial;
  particulaAcao: THREE.MeshBasicMaterial;
  ghostValido: THREE.MeshBasicMaterial;
  ghostInvalido: THREE.MeshBasicMaterial;
  ghostAlcance: THREE.MeshBasicMaterial;
  sombra: THREE.MeshBasicMaterial;
}

function criarMateriais(
  texSombra: THREE.CanvasTexture,
  texPontoCaminho: THREE.CanvasTexture,
  texPontoPerigo: THREE.CanvasTexture,
): PaletaMateriais {
  return {
    madeira: new THREE.MeshStandardMaterial({ color: '#8f603a', roughness: 0.86, metalness: 0.02 }),
    madeiraEscura: new THREE.MeshStandardMaterial({ color: '#593922', roughness: 0.90, metalness: 0.02 }),
    madeiraClara: new THREE.MeshStandardMaterial({ color: '#b58656', roughness: 0.84, metalness: 0.02 }),
    lona: new THREE.MeshStandardMaterial({ color: '#dfd0ad', roughness: 0.94, metalness: 0.0 }),
    folha: new THREE.MeshStandardMaterial({ color: '#4f8c46', roughness: 0.88, metalness: 0.0 }),
    palha: new THREE.MeshStandardMaterial({ color: '#dbb65b', roughness: 0.96, metalness: 0.0 }),
    palhaEscura: new THREE.MeshStandardMaterial({ color: '#b68d3b', roughness: 0.95, metalness: 0.0 }),
    folhaBananeira: new THREE.MeshStandardMaterial({
      color: '#4da342',
      roughness: 0.72,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
    nervuraFolha: new THREE.MeshStandardMaterial({ color: '#78c65a', roughness: 0.78, metalness: 0.0 }),
    pedra: new THREE.MeshStandardMaterial({ color: '#7d838c', roughness: 0.92, metalness: 0.05 }),
    pedraEscura: new THREE.MeshStandardMaterial({ color: '#4c515c', roughness: 0.90, metalness: 0.08 }),
    argila: new THREE.MeshStandardMaterial({ color: '#c47550', roughness: 0.88, metalness: 0.02 }),
    latao: new THREE.MeshStandardMaterial({ color: '#e5b75a', roughness: 0.28, metalness: 0.82 }),
    cobre: new THREE.MeshStandardMaterial({ color: '#d47c44', roughness: 0.34, metalness: 0.78 }),
    ferro: new THREE.MeshStandardMaterial({ color: '#9aa4b2', roughness: 0.32, metalness: 0.84 }),
    cristal: new THREE.MeshStandardMaterial({
      color: '#c28cf2',
      emissive: '#7b42b8',
      emissiveIntensity: 0.75,
      roughness: 0.16,
      metalness: 0.2,
    }),
    chama: new THREE.MeshBasicMaterial({ color: '#ff9d3b' }),
    brasa: new THREE.MeshStandardMaterial({
      color: '#e04f26',
      emissive: '#ff5d22',
      emissiveIntensity: 1.2,
      roughness: 0.7,
    }),
    feixe: new THREE.MeshBasicMaterial({
      color: '#ffe29c',
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    pele: new THREE.MeshStandardMaterial({ color: '#e0a980', roughness: 0.78, metalness: 0.0 }),
    tunica: new THREE.MeshStandardMaterial({ color: '#e8e0cf', roughness: 0.90, metalness: 0.0 }),
    calca: new THREE.MeshStandardMaterial({ color: '#3b5875', roughness: 0.90, metalness: 0.0 }),
    bota: new THREE.MeshStandardMaterial({ color: '#452e1e', roughness: 0.78, metalness: 0.05 }),
    faixa: new THREE.MeshStandardMaterial({ color: '#c94c38', roughness: 0.82, metalness: 0.0 }),
    boia: new THREE.MeshStandardMaterial({ color: '#e06c3a', roughness: 0.55, metalness: 0.05 }),
    fruta: new THREE.MeshStandardMaterial({ color: '#e04f4f', roughness: 0.42, metalness: 0.0 }),
    sangue: new THREE.MeshStandardMaterial({
      color: '#9c161c',
      roughness: 0.52,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    sangueEscuro: new THREE.MeshStandardMaterial({
      color: '#5e0e13',
      roughness: 0.75,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    curativo: new THREE.MeshStandardMaterial({
      color: '#ece6da',
      roughness: 0.92,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    beaconVermelho: new THREE.MeshBasicMaterial({ color: '#ff3428', toneMapped: false }),
    beaconHalo: new THREE.MeshBasicMaterial({
      color: '#ff4936',
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
    ledComunicador: new THREE.MeshBasicMaterial({ color: '#3bf09c', toneMapped: false }),
    holofoteHeli: new THREE.MeshBasicMaterial({
      color: '#fff2be',
      transparent: true,
      opacity: 0.19,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
    zonaResgate: new THREE.MeshBasicMaterial({
      color: '#34e89e',
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    anelPoi: new THREE.MeshBasicMaterial({
      color: '#e7b963',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    anelPoiDescoberto: new THREE.MeshBasicMaterial({
      color: '#ffd982',
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    anelPronto: new THREE.MeshBasicMaterial({
      color: '#5ce0a8',
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    anelJogador: new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    pontoNormal: new THREE.MeshBasicMaterial({
      color: '#ffffff',
      map: texPontoCaminho,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    pontoFloresta: new THREE.MeshBasicMaterial({
      color: '#facc15',
      map: texPontoCaminho,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    pontoSubida: new THREE.MeshBasicMaterial({
      color: '#f97316',
      map: texPontoCaminho,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    pontoPerigo: new THREE.MeshBasicMaterial({
      color: '#ffffff',
      map: texPontoPerigo,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    trilhaVerde: new THREE.MeshBasicMaterial({
      color: '#22c55e',
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
    particulaAcao: new THREE.MeshBasicMaterial({
      color: '#f2d9a0',
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      toneMapped: false,
    }),
    ghostValido: new THREE.MeshBasicMaterial({
      color: '#3fd192',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    ghostInvalido: new THREE.MeshBasicMaterial({
      color: '#e85858',
      transparent: true,
      opacity: 0.40,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    ghostAlcance: new THREE.MeshBasicMaterial({
      color: '#63d8a7',
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    sombra: new THREE.MeshBasicMaterial({
      map: texSombra,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  };
}

function addSombra(grupo: THREE.Group, mat: THREE.MeshBasicMaterial, raio: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(raio * 2, raio * 2), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.025;
  m.renderOrder = 2;
  grupo.add(m);
  return m;
}

function configurarSombraGrupo(grupo: THREE.Group, cast: boolean): void {
  grupo.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
      obj.castShadow = cast;
      obj.receiveShadow = true;
    }
  });
}

function descartarGrupo(grupo: THREE.Group): void {
  grupo.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
      obj.geometry.dispose();
    }
  });
}

interface ModeloJogador {
  raiz: THREE.Group;
  corpo: THREE.Group;
  torso: THREE.Group;
  cabeca: THREE.Group;
  coxaE: THREE.Mesh;
  canelaE: THREE.Mesh;
  coxaD: THREE.Mesh;
  canelaD: THREE.Mesh;
  bracoE: THREE.Mesh;
  bracoD: THREE.Mesh;
  particulas: THREE.Mesh[];
  anel: THREE.Mesh;
  sombra: THREE.Mesh;
  rasgosCamisa: THREE.Group[];
  manchasSangueCamisa: THREE.Mesh[];
  ferimentosBracos: THREE.Group[];
  curativoCabeca: THREE.Group;
  curativoPerna: THREE.Group;
}

const NUM_PARTICULAS_ACAO = 5;

function adicionarContornoOculto(
  malha: THREE.Mesh,
  matContorno: LineMaterial,
  elevarBaseMinY?: number,
): void {
  const edges = new THREE.EdgesGeometry(malha.geometry, 25);
  if (elevarBaseMinY !== undefined) {
    const pos = edges.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) < elevarBaseMinY) {
        pos.setY(i, elevarBaseMinY);
      }
    }
    pos.needsUpdate = true;
  }
  const lineGeo = new LineSegmentsGeometry().fromEdgesGeometry(edges);
  edges.dispose();
  const contorno = new LineSegments2(lineGeo, matContorno);
  contorno.renderOrder = 1;
  contorno.frustumCulled = false;
  contorno.raycast = () => {};
  malha.add(contorno);
}

function criarModeloJogador(
  mat: PaletaMateriais,
  matContornoOculto: LineMaterial,
): ModeloJogador {
  const raiz = new THREE.Group();
  const sombra = addSombra(raiz, mat.sombra, 0.42);

  const anel = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.46, 20), mat.anelJogador);
  anel.rotation.x = -Math.PI / 2;
  anel.position.y = 0.03;
  anel.renderOrder = 3;
  raiz.add(anel);

  const corpo = new THREE.Group();
  raiz.add(corpo);

  // Pernas articuladas em 2 segmentos (coxa + canela) para caminhada suave e pose ajoelhada
  const geoCoxa = new THREE.BoxGeometry(0.13, 0.19, 0.14);
  geoCoxa.translate(0, -0.085, 0);
  const geoCanela = new THREE.BoxGeometry(0.12, 0.17, 0.13);
  geoCanela.translate(0, -0.085, 0);
  const geoBota = new THREE.BoxGeometry(0.15, 0.10, 0.18);

  const coxaE = new THREE.Mesh(geoCoxa, mat.calca);
  coxaE.position.set(-0.10, 0.36, 0);
  const canelaE = new THREE.Mesh(geoCanela, mat.calca);
  canelaE.position.set(0, -0.17, 0);
  const botaE = new THREE.Mesh(geoBota, mat.bota);
  botaE.position.set(0, -0.14, 0.02);
  canelaE.add(botaE);
  coxaE.add(canelaE);

  const coxaD = new THREE.Mesh(geoCoxa.clone(), mat.calca);
  coxaD.position.set(0.10, 0.36, 0);
  const canelaD = new THREE.Mesh(geoCanela.clone(), mat.calca);
  canelaD.position.set(0, -0.17, 0);
  const botaD = new THREE.Mesh(geoBota.clone(), mat.bota);
  botaD.position.set(0, -0.14, 0.02);
  canelaD.add(botaD);
  coxaD.add(canelaD);
  corpo.add(coxaE, coxaD);

  // Curativo/faixa visível na perna direita (canela + joelho)
  const curativoPerna = new THREE.Group();
  const faixaPerna1 = new THREE.Mesh(new THREE.BoxGeometry(0.144, 0.095, 0.154), mat.curativo);
  faixaPerna1.position.set(0, -0.065, 0);
  faixaPerna1.rotation.z = 0.06;
  const faixaPerna2 = new THREE.Mesh(new THREE.BoxGeometry(0.146, 0.036, 0.156), mat.curativo);
  faixaPerna2.position.set(0, -0.105, 0);
  faixaPerna2.rotation.z = -0.08;
  const sanguePerna = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.045, 0.022), mat.sangue);
  sanguePerna.position.set(0.025, -0.07, 0.076);
  curativoPerna.add(faixaPerna1, faixaPerna2, sanguePerna);
  curativoPerna.visible = false;
  canelaD.add(curativoPerna);

  // Grupo superior articulado no quadril (y = 0.36) para inclinar ao coletar/fabricar
  const torso = new THREE.Group();
  torso.position.set(0, 0.36, 0);
  corpo.add(torso);

  // Tronco / túnica
  const tronco = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.22), mat.tunica);
  tronco.position.y = 0.21;
  torso.add(tronco);

  // Rasgos progressivos na camisa (pele exposta + borda escura desfiada)
  const criarRasgo = (
    pos: [number, number, number],
    tam: [number, number, number],
    rotZ: number,
    rotY = 0,
  ): THREE.Group => {
    const gr = new THREE.Group();
    const borda = new THREE.Mesh(
      new THREE.BoxGeometry(tam[0] + 0.022, tam[1] + 0.022, tam[2]),
      mat.pedraEscura,
    );
    const pele = new THREE.Mesh(new THREE.BoxGeometry(tam[0], tam[1], tam[2] + 0.004), mat.pele);
    gr.add(borda, pele);
    gr.position.set(pos[0], pos[1], pos[2]);
    gr.rotation.set(0, rotY, rotZ);
    gr.visible = false;
    torso.add(gr);
    return gr;
  };
  const rasgosCamisa: THREE.Group[] = [
    criarRasgo([0.07, 0.26, 0.112], [0.11, 0.055, 0.008], -0.34),
    criarRasgo([-0.08, 0.17, 0.112], [0.12, 0.06, 0.008], 0.28),
    criarRasgo([0.182, 0.24, 0.01], [0.09, 0.05, 0.008], 0.32, Math.PI / 2),
  ];

  // Manchas de sangue na camisa
  const manchasSangueCamisa: THREE.Mesh[] = [];
  const specsMancha: Array<{
    pos: [number, number, number];
    tam: [number, number, number];
    rot: [number, number, number];
    escura?: boolean;
  }> = [
    { pos: [0.06, 0.25, 0.114], tam: [0.10, 0.07, 0.006], rot: [0, 0, -0.2] },
    { pos: [-0.07, 0.16, 0.114], tam: [0.11, 0.085, 0.006], rot: [0, 0, 0.25], escura: true },
    { pos: [0.184, 0.23, 0.02], tam: [0.006, 0.08, 0.09], rot: [0.22, 0, 0] },
    { pos: [-0.04, 0.34, 0.114], tam: [0.13, 0.06, 0.006], rot: [0, 0, -0.15], escura: true },
  ];
  for (const s of specsMancha) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(s.tam[0], s.tam[1], s.tam[2]),
      s.escura ? mat.sangueEscuro : mat.sangue,
    );
    m.position.set(s.pos[0], s.pos[1], s.pos[2]);
    m.rotation.set(s.rot[0], s.rot[1], s.rot[2]);
    m.visible = false;
    torso.add(m);
    manchasSangueCamisa.push(m);
  }

  // Cinto / mochila de lona e couro
  const cinto = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.07, 0.24), mat.bota);
  cinto.position.y = 0.06;
  torso.add(cinto);

  const mochila = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.16), mat.madeira);
  mochila.position.set(0, 0.24, -0.18);
  torso.add(mochila);

  const fivela = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.04), mat.latao);
  fivela.position.set(0, 0.30, -0.26);
  torso.add(fivela);

  // Braços (pivô no ombro) + ferimentos e sangue visíveis nos braços
  const geoBraco = new THREE.BoxGeometry(0.11, 0.34, 0.12);
  geoBraco.translate(0, -0.15, 0);
  const bracoE = new THREE.Mesh(geoBraco, mat.pele);
  bracoE.position.set(-0.24, 0.36, 0);
  const bracoD = new THREE.Mesh(geoBraco.clone(), mat.pele);
  bracoD.position.set(0.24, 0.36, 0);
  torso.add(bracoE, bracoD);

  const ferimentosBracos: THREE.Group[] = [];
  const criarFerimentoBraco = (braco: THREE.Mesh, lado: number, y: number): THREE.Group => {
    const gr = new THREE.Group();
    const corte = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.032, 0.128), mat.sangue);
    corte.position.set(0, y, 0);
    corte.rotation.z = lado * 0.28;
    const gota = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.075, 0.025), mat.sangueEscuro);
    gota.position.set(lado * 0.046, y - 0.035, 0.032);
    gr.add(corte, gota);
    gr.visible = false;
    braco.add(gr);
    return gr;
  };
  ferimentosBracos.push(criarFerimentoBraco(bracoD, 1, -0.14));
  ferimentosBracos.push(criarFerimentoBraco(bracoE, -1, -0.18));

  // Cabeça articulada no pescoço (y = 0.42 relativo ao quadril)
  const cabeca = new THREE.Group();
  cabeca.position.set(0, 0.42, 0);
  torso.add(cabeca);

  const cranio = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), mat.pele);
  cranio.position.y = 0.16;
  cabeca.add(cranio);

  const cabelo = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.10, 0.30), mat.madeiraEscura);
  cabelo.position.y = 0.30;
  cabeca.add(cabelo);

  const bandana = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.08, 0.31), mat.faixa);
  bandana.position.y = 0.24;
  cabeca.add(bandana);

  // Ponta da bandana atrás da cabeça para indicar direção
  const ponta = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.06, 0.12), mat.faixa);
  ponta.position.set(0, 0.21, -0.18);
  ponta.rotation.x = 0.35;
  cabeca.add(ponta);

  // Faixa / curativo na cabeça (testa/têmpora)
  const curativoCabeca = new THREE.Group();
  const ataduraCabeca = new THREE.Mesh(new THREE.BoxGeometry(0.306, 0.068, 0.306), mat.curativo);
  ataduraCabeca.position.set(0, 0.215, 0);
  ataduraCabeca.rotation.z = 0.09;
  const manchaCabeca = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.042, 0.025), mat.sangue);
  manchaCabeca.position.set(0.08, 0.218, 0.146);
  curativoCabeca.add(ataduraCabeca, manchaCabeca);
  curativoCabeca.visible = false;
  cabeca.add(curativoCabeca);

  // Pequenas partículas determinísticas de poeira/faísca durante coleta ou fabricação
  const geoPart = new THREE.BoxGeometry(0.065, 0.065, 0.065);
  const particulas: THREE.Mesh[] = [];
  for (let i = 0; i < NUM_PARTICULAS_ACAO; i++) {
    const p = new THREE.Mesh(geoPart, mat.particulaAcao);
    p.visible = false;
    p.renderOrder = 4;
    raiz.add(p);
    particulas.push(p);
  }

  // Contorno em linhas para silhueta do personagem quando oculto atrás de árvores/obstáculos
  adicionarContornoOculto(coxaE, matContornoOculto);
  adicionarContornoOculto(canelaE, matContornoOculto, -0.14);
  adicionarContornoOculto(botaE, matContornoOculto, -0.025);
  adicionarContornoOculto(coxaD, matContornoOculto);
  adicionarContornoOculto(canelaD, matContornoOculto, -0.14);
  adicionarContornoOculto(botaD, matContornoOculto, -0.025);
  adicionarContornoOculto(tronco, matContornoOculto);
  adicionarContornoOculto(mochila, matContornoOculto);
  adicionarContornoOculto(bracoE, matContornoOculto);
  adicionarContornoOculto(bracoD, matContornoOculto);
  adicionarContornoOculto(cranio, matContornoOculto);
  adicionarContornoOculto(cabelo, matContornoOculto);

  // Malhas sólidas do personagem desenham em renderOrder = 2 (após as linhas de oclusão em renderOrder = 1)
  corpo.traverse((obj) => {
    if (obj instanceof THREE.Mesh && !(obj instanceof LineSegments2)) {
      obj.renderOrder = 2;
    }
  });

  raiz.scale.setScalar(1.18);
  return {
    raiz,
    corpo,
    torso,
    cabeca,
    coxaE,
    canelaE,
    coxaD,
    canelaD,
    bracoE,
    bracoD,
    particulas,
    anel,
    sombra,
    rasgosCamisa,
    manchasSangueCamisa,
    ferimentosBracos,
    curativoCabeca,
    curativoPerna,
  };
}

function criarBarcoNaufragado(mat: PaletaMateriais): THREE.Group {
  const g = new THREE.Group();
  const casco = new THREE.Group();
  casco.rotation.z = 0.24;
  casco.rotation.x = -0.14;
  g.add(casco);

  // Base do casco
  const fundo = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.28, 2.05), mat.madeiraEscura);
  fundo.position.y = 0.08;
  casco.add(fundo);

  // Proa inclinada
  const proa = new THREE.Mesh(new THREE.ConeGeometry(0.66, 0.85, 4), mat.madeira);
  proa.rotation.x = Math.PI / 2;
  proa.rotation.y = Math.PI / 4;
  proa.scale.set(1, 1, 0.45);
  proa.position.set(0, 0.14, 1.38);
  casco.add(proa);

  // Laterais / amuradas
  const ladoE = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 1.95), mat.madeira);
  ladoE.position.set(-0.44, 0.28, -0.02);
  const ladoD = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 1.45), mat.madeira);
  ladoD.position.set(0.44, 0.28, 0.15);
  casco.add(ladoE, ladoD);

  // Bancos internos
  for (const z of [-0.45, 0.25]) {
    const banco = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.07, 0.22), mat.madeiraClara);
    banco.position.set(0, 0.30, z);
    casco.add(banco);
  }

  // Mastro partido
  const mastro = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.45, 7), mat.madeiraEscura);
  mastro.position.set(-0.05, 0.86, 0.1);
  mastro.rotation.z = -0.22;
  casco.add(mastro);

  // Vela rasgada
  const vela = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.48, 0.04), mat.lona);
  vela.position.set(0.28, 0.98, 0.16);
  vela.rotation.z = -0.58;
  vela.rotation.y = 0.25;
  casco.add(vela);

  // Barril flutuando ao lado
  const barril = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.38, 8), mat.madeira);
  barril.position.set(0.95, 0.05, -0.45);
  barril.rotation.z = 1.25;
  g.add(barril);

  return g;
}

function criarModeloEstrutura(tipo: IdEstrutura, mat: PaletaMateriais): THREE.Group {
  const g = new THREE.Group();

  switch (tipo) {
    case 'fogueira': {
      addSombra(g, mat.sombra, 0.45);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const p = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), mat.pedra);
        p.position.set(Math.cos(a) * 0.32, 0.08, Math.sin(a) * 0.32);
        p.scale.set(1.1, 0.7, 1.0);
        g.add(p);
      }
      for (let i = 0; i < 3; i++) {
        const t = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.46, 6), mat.madeiraEscura);
        t.rotation.z = Math.PI / 2.2;
        t.rotation.y = (i / 3) * Math.PI;
        t.position.y = 0.10;
        g.add(t);
      }
      const brasa = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.06, 7), mat.brasa);
      brasa.position.y = 0.06;
      g.add(brasa);
      const chama = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 6), mat.chama);
      chama.position.y = 0.28;
      chama.name = 'chama';
      g.add(chama);
      break;
    }
    case 'cama': {
      addSombra(g, mat.sombra, 0.50);
      // Moldura rústica de troncos com 4 pés
      for (const [x, z] of [[-0.32, -0.42], [0.32, -0.42], [-0.32, 0.42], [0.32, 0.42]]) {
        const pe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.24, 6), mat.madeiraEscura);
        pe.position.set(x, 0.12, z);
        g.add(pe);
      }
      for (const x of [-0.32, 0.32]) {
        const longarina = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.88, 6), mat.madeira);
        longarina.rotation.x = Math.PI / 2;
        longarina.position.set(x, 0.13, 0);
        g.add(longarina);
      }
      for (const z of [-0.42, 0.42]) {
        const travessa = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.68, 6), mat.madeira);
        travessa.rotation.z = Math.PI / 2;
        travessa.position.set(0, 0.13, z);
        g.add(travessa);
      }

      // Colchão espesso de palha dourada + tufos fibrosos nas bordas
      const colchaoPalha = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.14, 0.84), mat.palha);
      colchaoPalha.position.y = 0.20;
      g.add(colchaoPalha);

      for (let i = -3; i <= 3; i++) {
        const feixe = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.72, 5), mat.palhaEscura);
        feixe.rotation.z = Math.PI / 2;
        feixe.rotation.y = (i % 2 === 0 ? 1 : -1) * 0.05;
        feixe.position.set(0, 0.18 + (i % 2) * 0.02, i * 0.11);
        g.add(feixe);
      }
      for (const z of [-0.34, -0.14, 0.12, 0.32]) {
        const tufoE = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.035, 0.08), mat.palha);
        tufoE.position.set(-0.34, 0.17, z);
        tufoE.rotation.z = -0.18;
        const tufoD = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.035, 0.08), mat.palha);
        tufoD.position.set(0.34, 0.17, z);
        tufoD.rotation.z = 0.18;
        g.add(tufoE, tufoD);
      }

      // Travesseiro enrolado de palha na cabeceira
      const travesseiroPalha = new THREE.Mesh(
        new THREE.CylinderGeometry(0.072, 0.072, 0.54, 8),
        mat.palhaEscura,
      );
      travesseiroPalha.rotation.z = Math.PI / 2;
      travesseiroPalha.position.set(0, 0.29, -0.29);
      g.add(travesseiroPalha);

      // Grande folha de bananeira cobrindo a cama de palha (com nervura central e veias)
      const shapeFolha = new THREE.Shape();
      shapeFolha.moveTo(0, -0.34);
      shapeFolha.quadraticCurveTo(0.29, -0.28, 0.33, -0.02);
      shapeFolha.lineTo(0.28, 0.02);
      shapeFolha.lineTo(0.34, 0.07);
      shapeFolha.quadraticCurveTo(0.31, 0.30, 0.02, 0.40);
      shapeFolha.lineTo(-0.02, 0.40);
      shapeFolha.quadraticCurveTo(-0.31, 0.29, -0.33, 0.06);
      shapeFolha.lineTo(-0.27, 0.01);
      shapeFolha.lineTo(-0.32, -0.04);
      shapeFolha.quadraticCurveTo(-0.28, -0.29, 0, -0.34);
      const geoFolha = new THREE.ExtrudeGeometry(shapeFolha, { depth: 0.022, bevelEnabled: false });
      geoFolha.rotateX(Math.PI / 2);
      const folhaCobertor = new THREE.Mesh(geoFolha, mat.folhaBananeira);
      folhaCobertor.position.set(0, 0.295, 0.09);
      folhaCobertor.rotation.x = 0.03;
      g.add(folhaCobertor);

      // Abas laterais caídas da folha de bananeira sobre a palha
      for (const sx of [-1, 1]) {
        const aba = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.56), mat.folhaBananeira);
        aba.position.set(sx * 0.325, 0.245, 0.12);
        aba.rotation.z = sx * -0.28;
        g.add(aba);
      }

      // Nervura central e veias laterais da folha de bananeira
      const nervura = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.024, 0.74, 6), mat.nervuraFolha);
      nervura.rotation.x = Math.PI / 2 + 0.03;
      nervura.position.set(0, 0.302, 0.09);
      g.add(nervura);
      for (const vz of [-0.08, 0.08, 0.24]) {
        for (const sx of [-1, 1]) {
          const veia = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.012, 0.016), mat.nervuraFolha);
          veia.position.set(sx * 0.14, 0.299, vz + 0.06);
          veia.rotation.y = sx * -0.38;
          g.add(veia);
        }
      }
      break;
    }
    case 'barraca': {
      addSombra(g, mat.sombra, 0.56);
      const shape = new THREE.Shape();
      shape.moveTo(-0.46, 0);
      shape.lineTo(0, 0.72);
      shape.lineTo(0.46, 0);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.84, bevelEnabled: false });
      geo.translate(0, 0, -0.42);
      const tenda = new THREE.Mesh(geo, mat.lona);
      tenda.position.y = 0.02;
      g.add(tenda);
      const entrada = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.48, 3), mat.pedraEscura);
      entrada.position.set(0, 0.24, 0.41);
      entrada.scale.set(0.85, 1, 0.1);
      g.add(entrada);
      const cumeeira = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.98, 6), mat.madeiraEscura);
      cumeeira.rotation.x = Math.PI / 2;
      cumeeira.position.y = 0.74;
      g.add(cumeeira);
      const tapete = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.26), mat.folha);
      tapete.position.set(0, 0.02, 0.52);
      g.add(tapete);
      break;
    }
    case 'escada': {
      const trilhoE = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.35, 0.08), mat.madeira);
      trilhoE.position.set(-0.24, 0.52, 0);
      trilhoE.rotation.x = -0.34;
      const trilhoD = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.35, 0.08), mat.madeira);
      trilhoD.position.set(0.24, 0.52, 0);
      trilhoD.rotation.x = -0.34;
      g.add(trilhoE, trilhoD);
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        const deg = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.07, 0.11), mat.madeiraClara);
        deg.position.set(0, 0.10 + t * 0.86, 0.16 - t * 0.34);
        g.add(deg);
      }
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 0.24), mat.madeiraEscura);
      base.position.set(0, 0.03, 0.18);
      g.add(base);
      break;
    }
    case 'ponte': {
      for (const [x, z] of [[-0.40, -0.40], [0.40, -0.40], [-0.40, 0.40], [0.40, 0.40]]) {
        const estaca = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.85, 6), mat.madeiraEscura);
        estaca.position.set(x, -0.15, z);
        g.add(estaca);
      }
      for (let i = -2; i <= 2; i++) {
        const tabua = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 0.16), mat.madeiraClara);
        tabua.position.set(0, 0.18, i * 0.19);
        g.add(tabua);
      }
      for (const x of [-0.42, 0.42]) {
        const viga = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.96), mat.madeira);
        viga.position.set(x, 0.23, 0);
        g.add(viga);
      }
      break;
    }
    case 'jangada': {
      // 5 toras principais amarradas flutuando na superfície da água
      for (let i = -2; i <= 2; i++) {
        const tora = new THREE.Mesh(
          new THREE.CylinderGeometry(0.09, 0.09, 0.98, 7),
          i % 2 === 0 ? mat.madeira : mat.madeiraClara,
        );
        tora.rotation.x = Math.PI / 2;
        tora.position.set(i * 0.175, 0.09, 0);
        g.add(tora);
      }
      // 2 travessas transversais formando o convés (altura ~0.21)
      for (const z of [-0.30, 0.30]) {
        const travessa = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.05, 0.12), mat.madeiraEscura);
        travessa.position.set(0, 0.19, z);
        g.add(travessa);
        for (const x of [-0.34, 0.34]) {
          const corda = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.14), mat.lona);
          corda.position.set(x, 0.19, z);
          g.add(corda);
        }
      }
      // Remo de madeira apoiado no convés e pequeno cabeço de amarração
      const caboRemo = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.78, 6), mat.madeiraClara);
      caboRemo.rotation.x = Math.PI / 2;
      caboRemo.rotation.z = 0.24;
      caboRemo.position.set(0.24, 0.23, -0.04);
      const paRemo = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.022, 0.26), mat.madeira);
      paRemo.rotation.y = -0.24;
      paRemo.position.set(0.32, 0.23, 0.30);
      const cabeco = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.04, 0.26, 6), mat.madeiraEscura);
      cabeco.position.set(-0.36, 0.25, 0.34);
      g.add(caboRemo, paRemo, cabeco);
      break;
    }
    case 'gaiola_pesca': {
      const corpo = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.56, 8, 1, false), mat.madeiraClara);
      corpo.rotation.z = Math.PI / 2;
      corpo.position.y = 0.04;
      g.add(corpo);
      for (const x of [-0.22, 0, 0.22]) {
        const aro = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.03, 5, 10), mat.madeiraEscura);
        aro.rotation.y = Math.PI / 2;
        aro.position.set(x, 0.04, 0);
        g.add(aro);
      }
      const boia = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), mat.boia);
      boia.position.set(0.34, 0.32, 0.22);
      boia.name = 'boia';
      g.add(boia);
      const corda = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.28, 5), mat.lona);
      corda.position.set(0.34, 0.18, 0.22);
      g.add(corda);
      break;
    }
    case 'armadilha': {
      addSombra(g, mat.sombra, 0.38);
      const tampa = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.30, 0.48), mat.madeira);
      tampa.position.set(0, 0.22, 0);
      tampa.rotation.z = 0.26;
      g.add(tampa);
      const escora = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.34, 5), mat.madeiraClara);
      escora.position.set(0.24, 0.17, 0);
      g.add(escora);
      const isca = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), mat.fruta);
      isca.position.set(0, 0.07, 0);
      g.add(isca);
      break;
    }
    case 'bau_storage': {
      addSombra(g, mat.sombra, 0.46);
      const caixa = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.36, 0.50), mat.madeira);
      caixa.position.y = 0.18;
      g.add(caixa);
      const tampa = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.72, 8, 1, false, 0, Math.PI), mat.madeiraEscura);
      tampa.rotation.z = Math.PI / 2;
      tampa.position.y = 0.36;
      g.add(tampa);
      for (const x of [-0.22, 0.22]) {
        const cinta = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.40, 0.54), mat.latao);
        cinta.position.set(x, 0.22, 0);
        g.add(cinta);
      }
      const fecho = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.06), mat.latao);
      fecho.position.set(0, 0.34, 0.26);
      g.add(fecho);
      break;
    }
    case 'fornalha': {
      addSombra(g, mat.sombra, 0.48);
      const pts = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.42, 0.0),
        new THREE.Vector2(0.44, 0.26),
        new THREE.Vector2(0.32, 0.54),
        new THREE.Vector2(0.14, 0.68),
        new THREE.Vector2(0.14, 0.86),
        new THREE.Vector2(0.0, 0.86),
      ];
      const domo = new THREE.Mesh(new THREE.LatheGeometry(pts, 10), mat.argila);
      g.add(domo);
      const boca = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.14), mat.brasa);
      boca.position.set(0, 0.16, 0.38);
      g.add(boca);
      const aro = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 5, 10), mat.pedra);
      aro.rotation.x = Math.PI / 2;
      aro.position.y = 0.06;
      g.add(aro);
      break;
    }
    case 'sinalizador': {
      addSombra(g, mat.sombra, 0.60);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 0.34, 8), mat.pedra);
      base.position.y = 0.17;
      g.add(base);
      const torre = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 1.45, 6), mat.madeiraEscura);
      torre.position.y = 1.05;
      g.add(torre);
      const prato = new THREE.Mesh(new THREE.CylinderGeometry(0.40, 0.24, 0.20, 8), mat.latao);
      prato.position.y = 1.84;
      g.add(prato);
      const gema = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), mat.cristal);
      gema.position.y = 2.22;
      gema.name = 'gema';
      g.add(gema);
      const feixe = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.38, 22, 8, 1, true), mat.feixe);
      feixe.position.y = 13.0;
      g.add(feixe);
      break;
    }
  }

  return g;
}

function criarModeloPoi(tipo: TipoPOI, mat: PaletaMateriais, descoberto: boolean): THREE.Group {
  const g = new THREE.Group();
  addSombra(g, mat.sombra, 0.48);

  const anel = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.54, 18),
    descoberto ? mat.anelPoiDescoberto : mat.anelPoi,
  );
  anel.rotation.x = -Math.PI / 2;
  anel.position.y = 0.03;
  anel.renderOrder = 3;
  anel.name = 'anel';
  g.add(anel);

  switch (tipo) {
    case 'bau_escondido': {
      const monte = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 0.14, 8), mat.madeiraClara);
      monte.position.y = 0.07;
      g.add(monte);
      const caixa = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.32, 0.44), mat.madeiraEscura);
      caixa.position.y = 0.26;
      caixa.rotation.y = 0.35;
      g.add(caixa);
      const faixa = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.08, 0.48), mat.latao);
      faixa.position.y = 0.36;
      faixa.rotation.y = 0.35;
      g.add(faixa);
      const tampa = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.12, 0.44), mat.latao);
      tampa.position.y = 0.46;
      tampa.rotation.y = 0.35;
      g.add(tampa);
      break;
    }
    case 'destrocos': {
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.40, 0.44), mat.madeiraClara);
      c1.position.set(-0.14, 0.20, 0.08);
      c1.rotation.y = 0.3;
      g.add(c1);
      const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.30, 0.32), mat.madeira);
      c2.position.set(-0.12, 0.55, 0.04);
      c2.rotation.y = -0.4;
      g.add(c2);
      const barril = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.44, 8), mat.madeiraEscura);
      barril.position.set(0.26, 0.22, -0.10);
      g.add(barril);
      const cinta = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.025, 5, 8), mat.latao);
      cinta.rotation.x = Math.PI / 2;
      cinta.position.set(0.26, 0.32, -0.10);
      g.add(cinta);
      break;
    }
    case 'veio_raro': {
      const rocha = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), mat.pedraEscura);
      rocha.position.y = 0.28;
      rocha.scale.set(1.1, 0.85, 1.0);
      g.add(rocha);
      const n1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), mat.cobre);
      n1.position.set(0.22, 0.42, 0.14);
      const n2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), mat.ferro);
      n2.position.set(-0.20, 0.38, 0.18);
      const n3 = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), mat.cobre);
      n3.position.set(0.02, 0.58, -0.10);
      g.add(n1, n2, n3);
      break;
    }
    case 'cristal_raro': {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.46, 0.18, 7), mat.pedraEscura);
      base.position.y = 0.09;
      g.add(base);
      const p1 = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.88, 5), mat.cristal);
      p1.position.set(0, 0.56, 0);
      const p2 = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.56, 5), mat.cristal);
      p2.position.set(0.20, 0.38, 0.10);
      p2.rotation.z = -0.4;
      const p3 = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.48, 5), mat.cristal);
      p3.position.set(-0.18, 0.34, -0.10);
      p3.rotation.z = 0.38;
      g.add(p1, p2, p3);
      break;
    }
    case 'ruina_antiga': {
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.68), mat.pedra);
      base.position.y = 0.09;
      g.add(base);
      const pilar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.05, 4), mat.pedra);
      pilar.position.y = 0.70;
      pilar.rotation.y = Math.PI / 4;
      g.add(pilar);
      const topo = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), mat.latao);
      topo.position.y = 1.38;
      topo.name = 'gema';
      g.add(topo);
      break;
    }
    case 'arvore_antiga': {
      const tronco = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.78, 7), mat.madeiraEscura);
      tronco.position.y = 0.39;
      g.add(tronco);
      const copa = new THREE.Mesh(new THREE.DodecahedronGeometry(0.48, 0), mat.folha);
      copa.position.y = 1.02;
      g.add(copa);
      for (const [x, y, z] of [[0.34, 0.92, 0.22], [-0.32, 0.98, 0.18], [0.06, 1.16, 0.38], [0.22, 1.04, -0.32]]) {
        const fr = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), mat.latao);
        fr.position.set(x, y, z);
        g.add(fr);
      }
      break;
    }
    case 'acampamento_abandonado': {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const vara = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.78, 5), mat.madeira);
        vara.position.set(Math.cos(a) * 0.14, 0.34, Math.sin(a) * 0.14);
        vara.rotation.z = Math.cos(a) * 0.32;
        vara.rotation.x = -Math.sin(a) * 0.32;
        g.add(vara);
      }
      const saco = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.56, 7), mat.lona);
      saco.rotation.z = Math.PI / 2;
      saco.position.set(0, 0.14, 0.28);
      g.add(saco);
      const mala = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.22), mat.faixa);
      mala.position.set(-0.24, 0.12, -0.14);
      g.add(mala);
      break;
    }
  }

  return g;
}

interface TorreSinalizacao3D {
  grupo: THREE.Group;
  dome: THREE.Mesh;
  halo: THREE.Mesh;
  luz: THREE.PointLight | null;
}

function criarTorreSinalizacao(mat: PaletaMateriais, isSoftwareGl: boolean): TorreSinalizacao3D {
  const grupo = new THREE.Group();
  addSombra(grupo, mat.sombra, 1.15);

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.28, 1.55), mat.pedraEscura);
  base.position.y = 0.14;
  grupo.add(base);

  // Cabine de equipamentos de rádio na base da torre
  const abrigo = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.58), mat.lona);
  abrigo.position.set(0.18, 0.54, 0.18);
  grupo.add(abrigo);
  const tetoAbrigo = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.08, 0.64), mat.faixa);
  tetoAbrigo.position.set(0.18, 0.85, 0.18);
  grupo.add(tetoAbrigo);
  const painelLed = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.04), mat.ledComunicador);
  painelLed.position.set(0.18, 0.58, 0.48);
  grupo.add(painelLed);

  // 4 pilares metálicos convergentes da torre (altura total ~7.4 unidades)
  const cantos: Array<[number, number]> = [
    [-0.48, -0.48],
    [0.48, -0.48],
    [0.48, 0.48],
    [-0.48, 0.48],
  ];
  for (const [cx, cz] of cantos) {
    const perna = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.085, 5.75, 6), mat.ferro);
    perna.position.set(cx * 0.66, 3.05, cz * 0.66);
    perna.rotation.z = cx * 0.135;
    perna.rotation.x = -cz * 0.135;
    grupo.add(perna);
  }

  // Anéis estruturais alternados (vermelho e branco) para visibilidade à distância
  const niveis: Array<[number, number, boolean]> = [
    [1.45, 0.92, true],
    [2.65, 0.78, false],
    [3.85, 0.64, true],
    [5.05, 0.50, false],
    [5.85, 0.44, true],
  ];
  for (const [yPlat, larg, vermelho] of niveis) {
    const plat = new THREE.Mesh(
      new THREE.BoxGeometry(larg, 0.11, larg),
      vermelho ? mat.faixa : mat.lona,
    );
    plat.position.y = yPlat;
    grupo.add(plat);
  }

  // Antena parabólica e mastro superior de transmissão
  const prato = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.16, 0.22, 10), mat.latao);
  prato.position.set(0.28, 4.92, 0.16);
  prato.rotation.x = 0.58;
  prato.rotation.z = -0.42;
  grupo.add(prato);

  const mastro = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.075, 1.55, 6), mat.ferro);
  mastro.position.y = 6.62;
  grupo.add(mastro);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 10), mat.beaconVermelho);
  dome.position.y = 7.42;
  grupo.add(dome);

  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.72, 12, 10), mat.beaconHalo);
  halo.position.y = 7.42;
  grupo.add(halo);

  const anel = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.02, 24), mat.anelPoiDescoberto);
  anel.rotation.x = -Math.PI / 2;
  anel.position.y = 0.05;
  anel.renderOrder = 3;
  grupo.add(anel);

  let luz: THREE.PointLight | null = null;
  if (!isSoftwareGl) {
    luz = new THREE.PointLight('#ff3b2e', 0, 24, 1.3);
    luz.position.set(0, 7.42, 0);
    luz.castShadow = false;
    grupo.add(luz);
  }

  return { grupo, dome, halo, luz };
}

interface AviaoAcidentado3D {
  grupo: THREE.Group;
  comunicador: THREE.Group;
  anelComunicador: THREE.Mesh;
  fumacas: THREE.Mesh[];
}

function criarAviaoAcidentado(mat: PaletaMateriais): AviaoAcidentado3D {
  const grupo = new THREE.Group();
  addSombra(grupo, mat.sombra, 2.25);

  // Rastro escuro de arrasto e cratera do impacto no solo
  const marca = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.15, 0.05, 14), mat.pedraEscura);
  marca.scale.set(1.55, 1, 0.95);
  marca.position.y = 0.025;
  grupo.add(marca);

  // Seção dianteira da fuselagem caída e inclinada
  const fuselagem = new THREE.Group();
  fuselagem.rotation.z = 0.24;
  fuselagem.rotation.x = -0.14;
  fuselagem.position.set(-0.22, 0.56, 0.35);
  grupo.add(fuselagem);

  const cabine = new THREE.Mesh(new THREE.CylinderGeometry(0.60, 0.64, 2.65, 12), mat.lona);
  cabine.rotation.x = Math.PI / 2;
  fuselagem.add(cabine);

  const faixa = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.54, 12), mat.boia);
  faixa.rotation.x = Math.PI / 2;
  faixa.position.z = -0.42;
  fuselagem.add(faixa);

  const nariz = new THREE.Mesh(new THREE.ConeGeometry(0.60, 1.05, 12), mat.ferro);
  nariz.rotation.x = Math.PI / 2;
  nariz.position.set(0, -0.04, 1.82);
  fuselagem.add(nariz);

  // Hélice dianteira entortada
  const eixoHelice = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.10, 0.26, 8), mat.pedraEscura);
  eixoHelice.rotation.x = Math.PI / 2;
  eixoHelice.position.set(0, -0.04, 2.36);
  fuselagem.add(eixoHelice);
  for (let i = 0; i < 3; i++) {
    const pa = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.85, 0.04), mat.pedraEscura);
    pa.position.set(0, -0.04, 2.45);
    pa.rotation.z = (i * Math.PI * 2) / 3 + 0.3;
    pa.rotation.x = 0.22;
    fuselagem.add(pa);
  }

  const parabrisa = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.28, 0.48), mat.pedraEscura);
  parabrisa.position.set(0, 0.44, 1.15);
  parabrisa.rotation.x = 0.38;
  fuselagem.add(parabrisa);

  // Asa esquerda erguida e entortada
  const asaE = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.11, 0.88), mat.lona);
  asaE.position.set(-1.35, 0.14, 0.15);
  asaE.rotation.z = -0.32;
  asaE.rotation.y = 0.16;
  fuselagem.add(asaE);

  const pontaAsaE = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.88), mat.boia);
  pontaAsaE.position.set(-2.35, 0.48, 0.31);
  pontaAsaE.rotation.z = -0.32;
  pontaAsaE.rotation.y = 0.16;
  fuselagem.add(pontaAsaE);

  // Seção traseira da cauda partida atrás da fuselagem
  const caudaGrupo = new THREE.Group();
  caudaGrupo.position.set(0.34, 0.42, -1.55);
  caudaGrupo.rotation.y = -0.38;
  caudaGrupo.rotation.z = -0.18;
  grupo.add(caudaGrupo);

  const tuboCauda = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.56, 1.35, 10), mat.lona);
  tuboCauda.rotation.x = Math.PI / 2;
  caudaGrupo.add(tuboCauda);

  const leme = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.18, 0.72), mat.boia);
  leme.position.set(0, 0.72, -0.32);
  leme.rotation.x = -0.25;
  caudaGrupo.add(leme);

  const estabH = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.08, 0.44), mat.lona);
  estabH.position.set(0, 0.25, -0.34);
  caudaGrupo.add(estabH);

  // Asa direita arrancada no chão ao lado
  const asaD = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.10, 0.82), mat.lona);
  asaD.position.set(1.45, 0.14, -0.42);
  asaD.rotation.y = -0.58;
  asaD.rotation.z = 0.14;
  grupo.add(asaD);

  // Destroços menores e bagagem espalhada
  const caixa = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.36, 0.42), mat.madeiraEscura);
  caixa.position.set(1.05, 0.18, 1.12);
  caixa.rotation.y = 0.45;
  grupo.add(caixa);

  // Coluna leve de fumaça dos destroços para avistamento à distância
  const fumacas: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.DodecahedronGeometry(0.30 + i * 0.08, 0), mat.pedraEscura);
    f.position.set(-0.2, 1.2 + i * 0.85, 0.3);
    grupo.add(f);
    fumacas.push(f);
  }

  // Comunicador entre os destroços (destaque pulsante até ser recolhido)
  const comunicador = new THREE.Group();
  comunicador.position.set(0.88, 0.08, 1.32);
  const radioCorpo = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.28), mat.latao);
  radioCorpo.position.y = 0.14;
  const antenaRadio = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.024, 0.54, 5), mat.ferro);
  antenaRadio.position.set(0.12, 0.48, -0.06);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), mat.ledComunicador);
  led.position.set(-0.08, 0.28, 0.06);
  const anelComunicador = new THREE.Mesh(new THREE.RingGeometry(0.52, 0.68, 22), mat.anelPronto);
  anelComunicador.rotation.x = -Math.PI / 2;
  anelComunicador.position.y = 0.03;
  anelComunicador.renderOrder = 4;
  comunicador.add(radioCorpo, antenaRadio, led, anelComunicador);
  grupo.add(comunicador);

  return { grupo, comunicador, anelComunicador, fumacas };
}

interface HelicopteroResgate3D {
  grupo: THREE.Group;
  rotorPrincipal: THREE.Group;
  rotorCauda: THREE.Group;
  caboResgate: THREE.Mesh;
  holofote: THREE.Mesh;
  zonaGrupo: THREE.Group;
  zonaAnelExterno: THREE.Mesh;
  zonaAnelCentro: THREE.Mesh;
}

function criarHelicopteroResgate(mat: PaletaMateriais): HelicopteroResgate3D {
  const grupo = new THREE.Group();

  // Fuselagem laranja e branca de resgate
  const cabine = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.78, 1.85), mat.boia);
  cabine.position.set(0, 0.65, 0.05);
  grupo.add(cabine);

  const faixaBranca = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.22, 1.75), mat.lona);
  faixaBranca.position.set(0, 0.66, 0.05);
  grupo.add(faixaBranca);

  const narizVidro = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.56, 0.68), mat.pedraEscura);
  narizVidro.position.set(0, 0.60, 1.12);
  narizVidro.rotation.x = 0.28;
  grupo.add(narizVidro);

  // Esquis de pouso
  for (const sx of [-0.52, 0.52]) {
    const esqui = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.05, 6), mat.pedraEscura);
    esqui.rotation.x = Math.PI / 2;
    esqui.position.set(sx, 0.06, 0.12);
    const haste1 = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.36, 5), mat.ferro);
    haste1.position.set(sx * 0.88, 0.22, 0.55);
    haste1.rotation.z = sx * -0.25;
    const haste2 = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.36, 5), mat.ferro);
    haste2.position.set(sx * 0.88, 0.22, -0.45);
    haste2.rotation.z = sx * -0.25;
    grupo.add(esqui, haste1, haste2);
  }

  // Cauda + estabilizador + rotor de cauda
  const cauda = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.22, 1.85, 8), mat.boia);
  cauda.rotation.x = Math.PI / 2;
  cauda.position.set(0, 0.72, -1.72);
  grupo.add(cauda);

  const lemeCauda = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 0.38), mat.lona);
  lemeCauda.position.set(0, 0.96, -2.48);
  lemeCauda.rotation.x = -0.25;
  grupo.add(lemeCauda);

  const rotorCauda = new THREE.Group();
  rotorCauda.position.set(0.14, 0.92, -2.55);
  const paCauda1 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.58, 0.08), mat.pedraEscura);
  const paCauda2 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.58), mat.pedraEscura);
  rotorCauda.add(paCauda1, paCauda2);
  grupo.add(rotorCauda);

  // Rotor principal (4 pás)
  const eixoRotor = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.28, 8), mat.ferro);
  eixoRotor.position.set(0, 1.18, 0);
  grupo.add(eixoRotor);

  const rotorPrincipal = new THREE.Group();
  rotorPrincipal.position.set(0, 1.30, 0);
  for (let i = 0; i < 4; i++) {
    const pa = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 2.25), mat.pedraEscura);
    pa.position.z = 1.08;
    const bracoPa = new THREE.Group();
    bracoPa.rotation.y = (i * Math.PI) / 2;
    bracoPa.add(pa);
    rotorPrincipal.add(bracoPa);
  }
  grupo.add(rotorPrincipal);

  // Cabo de resgate para a extração
  const caboResgate = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 6), mat.ferro);
  caboResgate.position.set(0, -0.5, 0.15);
  caboResgate.visible = false;
  grupo.add(caboResgate);

  // Cone do holofote apontado para o terreno abaixo
  const holofote = new THREE.Mesh(new THREE.ConeGeometry(2.8, 6.2, 16, 1, true), mat.holofoteHeli);
  holofote.position.set(0, -2.9, 0.5);
  grupo.add(holofote);

  // Anel da zona de resgate no solo
  const zonaGrupo = new THREE.Group();
  const zonaAnelExterno = new THREE.Mesh(new THREE.RingGeometry(11.6, 12.1, 48), mat.zonaResgate);
  zonaAnelExterno.rotation.x = -Math.PI / 2;
  zonaAnelExterno.position.y = 0.08;
  zonaAnelExterno.renderOrder = 4;
  const zonaAnelCentro = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.15, 24), mat.anelPronto);
  zonaAnelCentro.rotation.x = -Math.PI / 2;
  zonaAnelCentro.position.y = 0.09;
  zonaAnelCentro.renderOrder = 4;
  zonaGrupo.add(zonaAnelExterno, zonaAnelCentro);

  return {
    grupo,
    rotorPrincipal,
    rotorCauda,
    caboResgate,
    holofote,
    zonaGrupo,
    zonaAnelExterno,
    zonaAnelCentro,
  };
}

const MAX_PONTOS_CAMINHO = 128;
const MAX_ALCANCE_GHOST = 25;
const MAX_TRAJETORIA_SEGMENTOS = 1600;
const SUBDIV_TRAJETORIA = 3;
const MAX_SAMPLES_TRAJETORIA = MAX_TRAJETORIA_SEGMENTOS * SUBDIV_TRAJETORIA + 1;
const MAX_VERTS_TRAJETORIA = MAX_TRAJETORIA_SEGMENTOS * SUBDIV_TRAJETORIA * 6;
const DURACAO_PASSO_SEG: Record<TipoCustoPasso, number> = {
  normal: 0.30,
  floresta: 0.36,
  subida: 0.43,
  perigo: 0.44,
};

export class EntidadesJogo {
  readonly grupo = new THREE.Group();
  private readonly texSombra: THREE.CanvasTexture;
  private readonly texPontoCaminho: THREE.CanvasTexture;
  private readonly texPontoPerigo: THREE.CanvasTexture;
  private readonly mat: PaletaMateriais;
  private readonly matContornoOculto: LineMaterial;
  private readonly jogador: ModeloJogador;
  private readonly barco: THREE.Group;
  private readonly torreSinal: TorreSinalizacao3D;
  private readonly aviao: AviaoAcidentado3D;
  private readonly helicoptero: HelicopteroResgate3D;
  private readonly grupoPois = new THREE.Group();
  private readonly grupoEstruturas = new THREE.Group();
  private readonly grupoCaminho = new THREE.Group();
  private readonly grupoGhost = new THREE.Group();
  private readonly pontosCaminho: THREE.Mesh[] = [];
  private readonly ghostQuadros: THREE.Mesh[] = [];
  private readonly ghostCursor: THREE.Mesh;
  private readonly trajetoriaMesh: THREE.Mesh;
  private readonly trajPosArray = new Float32Array(MAX_VERTS_TRAJETORIA * 3);
  private readonly trajSampleX = new Float32Array(MAX_SAMPLES_TRAJETORIA);
  private readonly trajSampleY = new Float32Array(MAX_SAMPLES_TRAJETORIA);
  private readonly trajSampleZ = new Float32Array(MAX_SAMPLES_TRAJETORIA);
  private readonly trajNormX = new Float32Array(MAX_SAMPLES_TRAJETORIA);
  private readonly trajNormZ = new Float32Array(MAX_SAMPLES_TRAJETORIA);
  private trajetoriaKey = '';
  private readonly luzFogueira: THREE.PointLight | null;

  private readonly poisMap = new Map<string, { grupo: THREE.Group; descoberto: boolean }>();
  private readonly estruturasMap = new Map<
    string,
    {
      grupo: THREE.Group;
      anelPronto: THREE.Mesh;
      pronto: boolean;
      tipo: IdEstrutura;
      alvoPos: THREE.Vector3;
      yawAtual: number;
      yawAlvo: number;
    }
  >();
  private readonly pontesSet = new Set<string>();
  private readonly jangadasSet = new Set<string>();
  private readonly posFogueiras: THREE.Vector3[] = [];

  private mapa: ResultadoGeracaoWorker | null = null;
  private readonly auxGeo = criarGeometriaTopTileVazia();
  private usarSombras = false;
  private modoJogo = false;
  private primeiraPessoa = false;
  private missaoAtual: MissaoResgate | null = null;
  private callbacksResgate: CallbacksResgateEngine = {};
  private ultimoMarcoKey = '';
  private extracaoTempo = 0;
  private extracaoFinalDisparada = false;
  private ultimoAvisoHeliMs = 0;

  // Interpolação contínua e suave do jogador (zero GC)
  private readonly jogAtual = new THREE.Vector3();
  private readonly jogAlvo = new THREE.Vector3();
  private readonly passoOrigem = new THREE.Vector3();
  private readonly auxAlvoAcao = new THREE.Vector3();
  private passoProgresso = 1;
  private passoDuracao = DURACAO_PASSO_SEG.normal;
  private duracaoPassoPendente = 0;
  private passoSubindo = false;
  private passoTileKey = '';
  private pesoAndando = 0;
  private faseCaminhada = 0;
  private jogNaAguaAlvo = false;
  private jogNaJangadaAlvo = false;
  private pesoNadando = 0;
  private faseNado = 0;
  private jogYawAtual = 0;
  private jogYawAlvo = 0;
  private jogInicializado = false;
  // Animação de ajoelhar ao coletar ou fabricar/construir
  private acaoTipo: TipoAnimacaoAcao = 'coletar';
  private acaoDecorrido = 0;
  private acaoDuracao = 0;
  private pesoAcao = 0;
  private barcoBaseY = ALTURA_AGUA_MAR;
  private ultimoSpawnKey = '';

  constructor(isSoftwareGl: boolean) {
    this.texSombra = criarTexturaSombraContato();
    this.texPontoCaminho = criarTexturaPontoCaminho();
    this.texPontoPerigo = criarTexturaPontoPerigo();
    this.mat = criarMateriais(this.texSombra, this.texPontoCaminho, this.texPontoPerigo);
    this.matContornoOculto = new LineMaterial({
      color: '#67e8f9',
      linewidth: 2.2,
      transparent: false,
      depthTest: true,
      depthWrite: false,
      toneMapped: false,
    });
    this.matContornoOculto.depthFunc = THREE.GreaterDepth;

    this.jogador = criarModeloJogador(this.mat, this.matContornoOculto);
    this.jogador.raiz.visible = false;
    this.grupo.add(this.jogador.raiz);

    this.barco = criarBarcoNaufragado(this.mat);
    this.barco.visible = false;
    this.grupo.add(this.barco);

    this.torreSinal = criarTorreSinalizacao(this.mat, isSoftwareGl);
    this.torreSinal.grupo.visible = false;
    this.grupo.add(this.torreSinal.grupo);

    this.aviao = criarAviaoAcidentado(this.mat);
    this.aviao.grupo.visible = false;
    this.grupo.add(this.aviao.grupo);

    this.helicoptero = criarHelicopteroResgate(this.mat);
    this.helicoptero.grupo.visible = false;
    this.helicoptero.zonaGrupo.visible = false;
    this.grupo.add(this.helicoptero.grupo, this.helicoptero.zonaGrupo);

    this.grupo.add(this.grupoPois, this.grupoEstruturas, this.grupoCaminho, this.grupoGhost);

    const geoPontoBase = new THREE.PlaneGeometry(0.48, 0.48, 2, 2);
    geoPontoBase.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_PONTOS_CAMINHO; i++) {
      const m = new THREE.Mesh(geoPontoBase.clone(), this.mat.pontoNormal);
      m.visible = false;
      m.renderOrder = 5;
      this.pontosCaminho.push(m);
      this.grupoCaminho.add(m);
    }
    geoPontoBase.dispose();

    const geoQuadroBase = new THREE.PlaneGeometry(0.92, 0.92, 2, 2);
    geoQuadroBase.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_ALCANCE_GHOST; i++) {
      const m = new THREE.Mesh(geoQuadroBase.clone(), this.mat.ghostAlcance);
      m.visible = false;
      m.renderOrder = 3;
      this.ghostQuadros.push(m);
      this.grupoGhost.add(m);
    }
    this.ghostCursor = new THREE.Mesh(geoQuadroBase.clone(), this.mat.ghostValido);
    this.ghostCursor.visible = false;
    this.ghostCursor.renderOrder = 4;
    this.grupoGhost.add(this.ghostCursor);
    geoQuadroBase.dispose();

    const geoTrajetoria = new THREE.BufferGeometry();
    geoTrajetoria.setAttribute('position', new THREE.BufferAttribute(this.trajPosArray, 3));
    geoTrajetoria.setDrawRange(0, 0);
    this.trajetoriaMesh = new THREE.Mesh(geoTrajetoria, this.mat.trilhaVerde);
    this.trajetoriaMesh.visible = false;
    this.trajetoriaMesh.renderOrder = 4;
    this.trajetoriaMesh.frustumCulled = false;
    this.grupo.add(this.trajetoriaMesh);

    if (!isSoftwareGl) {
      this.luzFogueira = new THREE.PointLight('#ff9b42', 0, 14, 1.5);
      this.luzFogueira.castShadow = false;
      this.grupo.add(this.luzFogueira);
    } else {
      this.luzFogueira = null;
    }
  }

  definirCallbacksResgate(callbacks: CallbacksResgateEngine): void {
    this.callbacksResgate = callbacks;
  }

  definirPrimeiraPessoa(ativo: boolean): void {
    this.primeiraPessoa = ativo;
    this.jogador.corpo.visible = !ativo;
    this.jogador.anel.visible = this.modoJogo && !ativo;
    if (ativo) {
      this.jogador.sombra.visible = false;
    }
  }

  definirSombras(ativo: boolean): void {
    this.usarSombras = ativo;
    configurarSombraGrupo(this.jogador.raiz, ativo);
    configurarSombraGrupo(this.barco, ativo);
    configurarSombraGrupo(this.torreSinal.grupo, ativo);
    configurarSombraGrupo(this.aviao.grupo, ativo);
    configurarSombraGrupo(this.helicoptero.grupo, ativo);
    for (const v of this.poisMap.values()) configurarSombraGrupo(v.grupo, ativo);
    for (const v of this.estruturasMap.values()) configurarSombraGrupo(v.grupo, ativo);
  }

  definirMapa(mapa: ResultadoGeracaoWorker): void {
    this.mapa = mapa;
    this.jogInicializado = false;
    this.passoTileKey = '';
    this.passoProgresso = 1;
    this.duracaoPassoPendente = 0;
    this.pesoAndando = 0;
    this.jogNaAguaAlvo = false;
    this.jogNaJangadaAlvo = false;
    this.pesoNadando = 0;
    this.faseNado = 0;
    this.acaoDecorrido = 0;
    this.acaoDuracao = 0;
    this.pesoAcao = 0;
    this.ultimoSpawnKey = '';
    this.ultimoMarcoKey = '';
    this.missaoAtual = null;
    this.extracaoTempo = 0;
    this.extracaoFinalDisparada = false;
    this.torreSinal.grupo.visible = false;
    this.aviao.grupo.visible = false;
    this.helicoptero.grupo.visible = false;
    this.helicoptero.zonaGrupo.visible = false;
    this.sincronizarFerimentos(0, criarFerimentosZerados());
    this.limparPois();
    this.limparEstruturas();
    this.definirPreviewCaminho([]);
    this.definirPreviewConstrucao(null, false, []);
    this.trajetoriaKey = '';
    this.trajetoriaMesh.visible = false;
  }

  notificarPasso(tipo: TipoCustoPasso): void {
    this.duracaoPassoPendente = DURACAO_PASSO_SEG[tipo];
  }

  iniciarAnimacaoAcao(tipo: TipoAnimacaoAcao, alvoTile?: CoordTile, duracao = 0.92): void {
    this.acaoTipo = tipo;
    this.acaoDuracao = Math.max(0.45, duracao);
    this.acaoDecorrido = 0;
    this.mat.particulaAcao.color.set(tipo === 'fabricar' ? '#ffd27a' : '#e6dcc5');
    if (alvoTile && this.mapa) {
      this.tileParaMundo(alvoTile.x, alvoTile.y, this.auxAlvoAcao);
      const dx = this.auxAlvoAcao.x - this.jogAtual.x;
      const dz = this.auxAlvoAcao.z - this.jogAtual.z;
      if (Math.hypot(dx, dz) > 0.05) {
        this.jogYawAlvo = Math.atan2(dx, dz);
      }
    }
  }

  private limparPois(): void {
    for (const v of this.poisMap.values()) {
      this.grupoPois.remove(v.grupo);
      descartarGrupo(v.grupo);
    }
    this.poisMap.clear();
  }

  private limparEstruturas(): void {
    for (const v of this.estruturasMap.values()) {
      this.grupoEstruturas.remove(v.grupo);
      descartarGrupo(v.grupo);
    }
    this.estruturasMap.clear();
    this.pontesSet.clear();
    this.jangadasSet.clear();
    this.posFogueiras.length = 0;
  }

  private tileParaMundo(x: number, y: number, destino: THREE.Vector3): void {
    if (!this.mapa) return;
    const metade = this.mapa.tamanho * 0.5;
    const k = `${x},${y}`;
    const elevDeck = this.pontesSet.has(k) || this.jangadasSet.has(k) ? 0.22 : 0;
    destino.set(
      x - metade + 0.5,
      alturaSuperficieTile(this.mapa, x, y) + elevDeck,
      y - metade + 0.5,
    );
  }

  private sincronizarFerimentos(ferimento: number, regioes: FerimentosRegioes): void {
    if (ferimento <= 0) {
      for (const r of this.jogador.rasgosCamisa) r.visible = false;
      for (const m of this.jogador.manchasSangueCamisa) m.visible = false;
      for (const b of this.jogador.ferimentosBracos) b.visible = false;
      this.jogador.curativoCabeca.visible = false;
      this.jogador.curativoPerna.visible = false;
      return;
    }

    const nivelTronco = Math.max(regioes.tronco, ferimento >= 18 ? ferimento * 0.75 : 0);
    const nivelBracos = Math.max(regioes.bracos, ferimento >= 24 ? ferimento * 0.65 : 0);
    const nivelCabeca = Math.max(regioes.cabeca, ferimento >= 32 ? ferimento * 0.6 : 0);
    const nivelPerna = Math.max(regioes.perna, ferimento >= 16 ? ferimento * 0.65 : 0);

    // Camisa rasgada progressiva
    this.jogador.rasgosCamisa[0].visible = nivelTronco >= 8;
    this.jogador.rasgosCamisa[1].visible = nivelTronco >= 24;
    this.jogador.rasgosCamisa[2].visible = nivelTronco >= 42;
    const escRasgo = 0.85 + Math.min(0.45, nivelTronco / 180);
    for (const r of this.jogador.rasgosCamisa) {
      if (r.visible) r.scale.setScalar(escRasgo);
    }

    // Manchas de sangue na camisa
    this.jogador.manchasSangueCamisa[0].visible = nivelTronco >= 6;
    this.jogador.manchasSangueCamisa[1].visible = nivelTronco >= 20;
    this.jogador.manchasSangueCamisa[2].visible = nivelTronco >= 35;
    this.jogador.manchasSangueCamisa[3].visible = nivelTronco >= 52;
    const escMancha = 0.78 + Math.min(0.55, nivelTronco / 150);
    for (const m of this.jogador.manchasSangueCamisa) {
      if (m.visible) m.scale.setScalar(escMancha);
    }

    // Ferimentos e sangue nos braços
    this.jogador.ferimentosBracos[0].visible = nivelBracos >= 8;
    this.jogador.ferimentosBracos[1].visible = nivelBracos >= 26;

    // Faixa / curativo na cabeça
    this.jogador.curativoCabeca.visible = nivelCabeca >= 8;

    // Faixa / curativo na perna
    this.jogador.curativoPerna.visible = nivelPerna >= 8;
  }

  sincronizar(
    modoJogo: boolean,
    jogadorTile: CoordTile,
    barcoTile: CoordTile,
    rotacaoBarco: number,
    pois: PontoInteresse[],
    estruturas: EstruturaConstruida[],
    ferimento = 0,
    ferimentosRegioes: FerimentosRegioes = criarFerimentosZerados(),
    missao: MissaoResgate | null = null,
    marcosPreview: { torre: CoordTile; aviao: CoordTile; rotacaoAviao: number } | null = null,
  ): void {
    this.modoJogo = modoJogo;
    this.missaoAtual = missao;
    if (!this.mapa) return;

    // Ferimentos dinâmicos no personagem
    this.sincronizarFerimentos(ferimento, ferimentosRegioes);

    // Torre de sinalização e avião acidentado (visíveis tanto na preparação quanto no jogo)
    const torrePos = missao?.torre ?? marcosPreview?.torre ?? null;
    const aviaoPos = missao?.aviao ?? marcosPreview?.aviao ?? null;
    const aviaoRot = missao?.rotacaoAviao ?? marcosPreview?.rotacaoAviao ?? 0;

    if (torrePos && aviaoPos) {
      const marcoKey = `${this.mapa.parametros.seed}:${torrePos.x},${torrePos.y}:${aviaoPos.x},${aviaoPos.y}`;
      const metade = this.mapa.tamanho * 0.5;
      if (marcoKey !== this.ultimoMarcoKey) {
        this.ultimoMarcoKey = marcoKey;
        const ty = alturaSuperficieTile(this.mapa, torrePos.x, torrePos.y);
        this.torreSinal.grupo.position.set(
          torrePos.x - metade + 0.5,
          ty,
          torrePos.y - metade + 0.5,
        );
        configurarSombraGrupo(this.torreSinal.grupo, this.usarSombras);

        const ay = alturaSuperficieTile(this.mapa, aviaoPos.x, aviaoPos.y);
        this.aviao.grupo.position.set(
          aviaoPos.x - metade + 0.5,
          ay,
          aviaoPos.y - metade + 0.5,
        );
        this.aviao.grupo.rotation.y = aviaoRot;
        configurarSombraGrupo(this.aviao.grupo, this.usarSombras);
      }
      this.torreSinal.grupo.visible = true;
      this.aviao.grupo.visible = true;
      this.aviao.comunicador.visible = missao ? !missao.comunicadorColetado : true;

      // Helicóptero e zona de resgate (Etapas 4 e 5)
      const heliAtivo = Boolean(modoJogo && missao && missao.helicoptero.ativo && !missao.helicoptero.extracaoConcluida);
      this.helicoptero.grupo.visible = heliAtivo;
      this.helicoptero.zonaGrupo.visible = heliAtivo;
      if (heliAtivo && missao) {
        const cz = missao.helicoptero.centroZona;
        const zy = alturaSuperficieTile(this.mapa, cz.x, cz.y);
        this.helicoptero.zonaGrupo.position.set(cz.x - metade + 0.5, zy, cz.y - metade + 0.5);
        const escZ = missao.helicoptero.raioZona / 12;
        this.helicoptero.zonaAnelExterno.scale.setScalar(escZ);
        if (!missao.helicoptero.emExtracao) {
          this.extracaoTempo = 0;
          this.extracaoFinalDisparada = false;
        }
      } else {
        this.extracaoTempo = 0;
        this.extracaoFinalDisparada = false;
      }
    } else {
      this.torreSinal.grupo.visible = false;
      this.aviao.grupo.visible = false;
      this.helicoptero.grupo.visible = false;
      this.helicoptero.zonaGrupo.visible = false;
    }

    // Barco naufragado (visível na preparação e no jogo)
    const spawnKey = `${this.mapa.parametros.seed}:${barcoTile.x},${barcoTile.y}`;
    if (spawnKey !== this.ultimoSpawnKey) {
      this.ultimoSpawnKey = spawnKey;
      const metade = this.mapa.tamanho * 0.5;
      this.barcoBaseY = Math.max(ALTURA_AGUA_MAR - 0.04, alturaSuperficieTile(this.mapa, barcoTile.x, barcoTile.y) - 0.05);
      this.barco.position.set(barcoTile.x - metade + 0.5, this.barcoBaseY, barcoTile.y - metade + 0.5);
      this.barco.rotation.y = rotacaoBarco;
      configurarSombraGrupo(this.barco, this.usarSombras);
    }
    this.barco.visible = true;

    // Atualiza conjuntos de pontes e jangadas antes de posicionar o jogador
    this.pontesSet.clear();
    this.jangadasSet.clear();
    for (const est of estruturas) {
      if (est.tipo === 'ponte') this.pontesSet.add(`${est.x},${est.y}`);
      else if (est.tipo === 'jangada') this.jangadasSet.add(`${est.x},${est.y}`);
    }

    // Jogador (visível na preparação como marcador vivo do início e no jogo)
    const tileKey = `${jogadorTile.x},${jogadorTile.y}`;
    const jogEmPonte = this.pontesSet.has(tileKey);
    this.jogNaJangadaAlvo = this.jangadasSet.has(tileKey);
    this.jogNaAguaAlvo =
      ehTileAguaLiquida(this.mapa, jogadorTile.x, jogadorTile.y) &&
      !jogEmPonte &&
      !this.jogNaJangadaAlvo;

    this.tileParaMundo(jogadorTile.x, jogadorTile.y, this.jogAlvo);
    if (!this.jogInicializado) {
      this.jogAtual.copy(this.jogAlvo);
      this.passoOrigem.copy(this.jogAlvo);
      this.passoProgresso = 1;
      this.passoTileKey = tileKey;
      this.pesoNadando = this.jogNaAguaAlvo ? 1 : 0;
      this.jogador.raiz.position.copy(this.jogAtual);
      this.jogInicializado = true;
      configurarSombraGrupo(this.jogador.raiz, this.usarSombras);
    } else if (tileKey !== this.passoTileKey) {
      this.passoTileKey = tileKey;
      const dx = this.jogAlvo.x - this.jogAtual.x;
      const dz = this.jogAlvo.z - this.jogAtual.z;
      const dy = this.jogAlvo.y - this.jogAtual.y;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.05) {
        this.jogYawAlvo = Math.atan2(dx, dz);
      }
      if (dist > 4) {
        this.jogAtual.copy(this.jogAlvo);
        this.passoOrigem.copy(this.jogAlvo);
        this.passoProgresso = 1;
      } else {
        this.passoOrigem.copy(this.jogAtual);
        this.passoProgresso = 0;
        this.passoSubindo = dy > 0.22;
        this.passoDuracao =
          this.duracaoPassoPendente > 0
            ? this.duracaoPassoPendente
            : dy > 0.22
              ? DURACAO_PASSO_SEG.subida
              : DURACAO_PASSO_SEG.normal;
      }
      this.duracaoPassoPendente = 0;
      // Levanta suavemente caso comece a caminhar durante uma coleta/fabricação
      if (this.acaoDecorrido < this.acaoDuracao) {
        this.acaoDecorrido = this.acaoDuracao;
      }
    }
    const emExtracaoAvancada = Boolean(
      this.modoJogo && this.missaoAtual?.helicoptero.emExtracao && this.extracaoTempo >= 1.1,
    );
    if (!emExtracaoAvancada) {
      this.jogador.raiz.visible = true;
    }

    // Pontos de interesse (no modo preparação ficam ocultos; no jogo aparecem no mundo)
    const idsPoiAtivos = new Set<string>();
    if (modoJogo) {
      for (const poi of pois) {
        if (poi.coletado) continue;
        idsPoiAtivos.add(poi.id);
        const existente = this.poisMap.get(poi.id);
        if (!existente) {
          const modelo = criarModeloPoi(poi.tipo, this.mat, poi.descoberto);
          const metade = this.mapa.tamanho * 0.5;
          const py = alturaSuperficieTile(this.mapa, poi.x, poi.y);
          modelo.position.set(poi.x - metade + 0.5, py, poi.y - metade + 0.5);
          configurarSombraGrupo(modelo, this.usarSombras);
          this.grupoPois.add(modelo);
          this.poisMap.set(poi.id, { grupo: modelo, descoberto: poi.descoberto });
        } else if (existente.descoberto !== poi.descoberto) {
          existente.descoberto = poi.descoberto;
          const anel = existente.grupo.getObjectByName('anel');
          if (anel instanceof THREE.Mesh) {
            anel.material = poi.descoberto ? this.mat.anelPoiDescoberto : this.mat.anelPoi;
          }
        }
      }
    }
    for (const [id, v] of this.poisMap.entries()) {
      if (!idsPoiAtivos.has(id)) {
        this.grupoPois.remove(v.grupo);
        descartarGrupo(v.grupo);
        this.poisMap.delete(id);
      }
    }

    // Estruturas construídas
    const idsEstAtivos = new Set<string>();
    this.posFogueiras.length = 0;
    const metadeEst = this.mapa.tamanho * 0.5;
    for (const est of estruturas) {
      idsEstAtivos.add(est.id);
      const pronto = est.estoque.length > 0;
      const ey = alturaSuperficieTile(this.mapa, est.x, est.y);
      const ex = est.x - metadeEst + 0.5;
      const ez = est.y - metadeEst + 0.5;
      const existente = this.estruturasMap.get(est.id);
      if (!existente) {
        const modelo = criarModeloEstrutura(est.tipo, this.mat);
        modelo.position.set(ex, ey, ez);
        const anelPronto = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.56, 18), this.mat.anelPronto);
        anelPronto.rotation.x = -Math.PI / 2;
        anelPronto.position.y = 0.04;
        anelPronto.visible = pronto;
        modelo.add(anelPronto);
        configurarSombraGrupo(modelo, this.usarSombras);
        this.grupoEstruturas.add(modelo);
        this.estruturasMap.set(est.id, {
          grupo: modelo,
          anelPronto,
          pronto,
          tipo: est.tipo,
          alvoPos: new THREE.Vector3(ex, ey, ez),
          yawAtual: 0,
          yawAlvo: 0,
        });
      } else {
        if (existente.pronto !== pronto) {
          existente.pronto = pronto;
          existente.anelPronto.visible = pronto;
        }
        const dxEst = ex - existente.alvoPos.x;
        const dzEst = ez - existente.alvoPos.z;
        if (Math.hypot(dxEst, dzEst) > 0.05) {
          existente.yawAlvo = Math.atan2(dxEst, dzEst);
          existente.alvoPos.set(ex, ey, ez);
          if (est.tipo !== 'jangada') {
            existente.grupo.position.copy(existente.alvoPos);
          }
        }
      }
      if (est.tipo === 'fogueira' || est.tipo === 'fornalha' || est.tipo === 'sinalizador') {
        this.posFogueiras.push(new THREE.Vector3(ex, ey + 0.7, ez));
      }
    }
    for (const [id, v] of this.estruturasMap.entries()) {
      if (!idsEstAtivos.has(id)) {
        this.grupoEstruturas.remove(v.grupo);
        descartarGrupo(v.grupo);
        this.estruturasMap.delete(id);
      }
    }
  }

  private ajustarMalhaSuperficie(
    mesh: THREE.Mesh,
    gx: number,
    gz: number,
    offset: number,
    escalaXZ = 1,
  ): void {
    const m = this.mapa;
    if (!m) return;
    const metade = m.tamanho * 0.5;
    const yBase = alturaSuperficieTile(m, gx, gz);
    const geoTop = obterGeometriaTopTileMapa(m, gx, gz, this.auxGeo);
    const ehAguaTile = geoTop.temAgua || geoTop.degrau < 0;
    const posAttr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;

    if (ehAguaTile) {
      for (let k = 0; k < posAttr.count; k++) {
        posAttr.setY(k, 0);
      }
    } else {
      for (let k = 0; k < posAttr.count; k++) {
        const lx = posAttr.getX(k) * escalaXZ;
        const lz = posAttr.getZ(k) * escalaXZ;
        const h = Math.max(ALTURA_AGUA_MAR, avaliarAlturaNaSuperficie(geoTop, 0.5 + lx, 0.5 + lz));
        posAttr.setY(k, h - yBase);
      }
    }
    posAttr.needsUpdate = true;
    mesh.position.set(gx - metade + 0.5, yBase + offset, gz - metade + 0.5);
  }

  definirPreviewCaminho(_caminho: PassoCaminho[]): void {
    for (let i = 0; i < MAX_PONTOS_CAMINHO; i++) {
      this.pontosCaminho[i].visible = false;
    }
  }

  definirTrajetoriaJogador(caminho: CoordTile[], visivel: boolean): void {
    const m = this.mapa;
    if (!visivel || !m || caminho.length < 2) {
      this.trajetoriaMesh.visible = false;
      return;
    }

    const ini = caminho[0];
    const fim = caminho[caminho.length - 1];
    const chave = `${m.parametros.seed}:${caminho.length}:${ini.x},${ini.y}:${fim.x},${fim.y}`;
    if (chave === this.trajetoriaKey) {
      this.trajetoriaMesh.visible = true;
      return;
    }
    this.trajetoriaKey = chave;

    const tam = m.tamanho;
    const metade = tam * 0.5;
    const inicioIdx = Math.max(0, caminho.length - 1 - MAX_TRAJETORIA_SEGMENTOS);
    let sampleCount = 0;

    for (let seg = inicioIdx; seg < caminho.length - 1; seg++) {
      const a = caminho[seg];
      const b = caminho[seg + 1];
      const passosSub = seg === caminho.length - 2 ? SUBDIV_TRAJETORIA + 1 : SUBDIV_TRAJETORIA;
      for (let s = 0; s < passosSub; s++) {
        if (sampleCount >= MAX_SAMPLES_TRAJETORIA) break;
        const t = s / SUBDIV_TRAJETORIA;
        const tx = a.x + 0.5 + (b.x - a.x) * t;
        const tz = a.y + 0.5 + (b.y - a.y) * t;
        const gx = Math.max(0, Math.min(tam - 1, Math.floor(tx)));
        const gz = Math.max(0, Math.min(tam - 1, Math.floor(tz)));
        const u = tx - gx;
        const v = tz - gz;
        const h = Math.max(ALTURA_AGUA_MAR, avaliarAlturaSuperficieMapa(m, gx, gz, u, v));
        const cob = alturaCoberturaGramaTile(m, gx, gz);
        this.trajSampleX[sampleCount] = tx - metade;
        this.trajSampleY[sampleCount] = h + (cob > 0 ? cob + 0.065 : 0.08);
        this.trajSampleZ[sampleCount] = tz - metade;
        sampleCount++;
      }
    }

    if (sampleCount < 2) {
      this.trajetoriaMesh.visible = false;
      return;
    }

    const meiaLargura = 0.11;
    for (let i = 0; i < sampleCount; i++) {
      const i0 = i > 0 ? i - 1 : 0;
      const i1 = i < sampleCount - 1 ? i + 1 : sampleCount - 1;
      const dx = this.trajSampleX[i1] - this.trajSampleX[i0];
      const dz = this.trajSampleZ[i1] - this.trajSampleZ[i0];
      const len = Math.hypot(dx, dz) || 1;
      this.trajNormX[i] = (-dz / len) * meiaLargura;
      this.trajNormZ[i] = (dx / len) * meiaLargura;
    }

    let ptr = 0;
    const arr = this.trajPosArray;
    for (let i = 0; i < sampleCount - 1; i++) {
      const x0 = this.trajSampleX[i];
      const y0 = this.trajSampleY[i];
      const z0 = this.trajSampleZ[i];
      const nx0 = this.trajNormX[i];
      const nz0 = this.trajNormZ[i];

      const x1 = this.trajSampleX[i + 1];
      const y1 = this.trajSampleY[i + 1];
      const z1 = this.trajSampleZ[i + 1];
      const nx1 = this.trajNormX[i + 1];
      const nz1 = this.trajNormZ[i + 1];

      // Triângulo 1: (0L, 0R, 1L)
      arr[ptr++] = x0 - nx0; arr[ptr++] = y0; arr[ptr++] = z0 - nz0;
      arr[ptr++] = x0 + nx0; arr[ptr++] = y0; arr[ptr++] = z0 + nz0;
      arr[ptr++] = x1 - nx1; arr[ptr++] = y1; arr[ptr++] = z1 - nz1;

      // Triângulo 2: (0R, 1R, 1L)
      arr[ptr++] = x0 + nx0; arr[ptr++] = y0; arr[ptr++] = z0 + nz0;
      arr[ptr++] = x1 + nx1; arr[ptr++] = y1; arr[ptr++] = z1 + nz1;
      arr[ptr++] = x1 - nx1; arr[ptr++] = y1; arr[ptr++] = z1 - nz1;
    }

    const posAttr = this.trajetoriaMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    this.trajetoriaMesh.geometry.setDrawRange(0, (sampleCount - 1) * 6);
    this.trajetoriaMesh.visible = true;
  }

  definirPreviewConstrucao(cursor: CoordTile | null, valido: boolean, validosAlcance: CoordTile[]): void {
    const m = this.mapa;
    for (let i = 0; i < MAX_ALCANCE_GHOST; i++) {
      const mesh = this.ghostQuadros[i];
      if (!m || i >= validosAlcance.length) {
        mesh.visible = false;
      } else {
        const pt = validosAlcance[i];
        const cob = alturaCoberturaGramaTile(m, pt.x, pt.y);
        this.ajustarMalhaSuperficie(mesh, pt.x, pt.y, cob > 0 ? cob + 0.045 : 0.045);
        mesh.visible = true;
      }
    }
    if (!m || !cursor) {
      this.ghostCursor.visible = false;
    } else {
      const cob = alturaCoberturaGramaTile(m, cursor.x, cursor.y);
      this.ajustarMalhaSuperficie(this.ghostCursor, cursor.x, cursor.y, cob > 0 ? cob + 0.06 : 0.06);
      this.ghostCursor.material = valido ? this.mat.ghostValido : this.mat.ghostInvalido;
      this.ghostCursor.visible = true;
    }
  }

  atualizar(dt: number, tempo: number, fatorNoite: number, visivel: boolean, animar: boolean): void {
    this.grupo.visible = visivel;
    if (!visivel || !this.jogInicializado) return;

    const dtLim = Math.min(dt, 0.08);

    // Movimento contínuo, mais lento e suave entre tiles (com arco leve em degraus)
    let arcoPasso = 0;
    if (this.passoProgresso < 1) {
      this.passoProgresso = Math.min(1, this.passoProgresso + dtLim / this.passoDuracao);
      const t = this.passoProgresso;
      this.jogAtual.x = THREE.MathUtils.lerp(this.passoOrigem.x, this.jogAlvo.x, t);
      this.jogAtual.z = THREE.MathUtils.lerp(this.passoOrigem.z, this.jogAlvo.z, t);
      let ty = t * t * (3 - 2 * t);
      if (this.passoSubindo) ty = Math.pow(ty, 0.78);
      this.jogAtual.y = THREE.MathUtils.lerp(this.passoOrigem.y, this.jogAlvo.y, ty);
      arcoPasso = Math.sin(t * Math.PI) * (this.passoSubindo ? 0.22 : 0.06);
    } else {
      this.jogAtual.copy(this.jogAlvo);
    }

    let dYaw = this.jogYawAlvo - this.jogYawAtual;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    this.jogYawAtual += dYaw * Math.min(1, dtLim * 9.5);

    const emMovimento = this.passoProgresso < 1;
    const alvoAndando = emMovimento ? 1 : 0;
    this.pesoAndando += (alvoAndando - this.pesoAndando) * (1 - Math.exp(-10 * dtLim));
    if (this.pesoAndando < 0.004 && !emMovimento) this.pesoAndando = 0;
    if (animar && this.pesoAndando > 0) {
      this.faseCaminhada += dtLim * 7.4 * (0.45 + 0.55 * this.pesoAndando);
    }

    // Transição suave entre terra/ponte/jangada e natação na água
    const alvoNadando = this.jogNaAguaAlvo ? 1 : 0;
    if (animar) {
      this.pesoNadando += (alvoNadando - this.pesoNadando) * (1 - Math.exp(-9.5 * dtLim));
      if (this.pesoNadando < 0.004 && alvoNadando === 0) this.pesoNadando = 0;
      if (this.pesoNadando > 0.996 && alvoNadando === 1) this.pesoNadando = 1;
    } else {
      this.pesoNadando = alvoNadando;
    }
    const s = this.pesoNadando;
    if (animar && s > 0.01) {
      this.faseNado += dtLim * (3.6 + 4.4 * this.pesoAndando);
    }

    // Envelope suave da animação de ajoelhar (coleta / fabricação / construção)
    const acaoAtiva = this.acaoDuracao > 0 && this.acaoDecorrido < this.acaoDuracao;
    if (acaoAtiva) {
      this.acaoDecorrido = Math.min(this.acaoDuracao, this.acaoDecorrido + dtLim);
    }
    const uAcao = this.acaoDuracao > 0 ? this.acaoDecorrido / this.acaoDuracao : 1;
    const alvoAcao = acaoAtiva && uAcao < 0.78 ? 1 : 0;
    if (animar) {
      const taxa = alvoAcao > this.pesoAcao ? 12.5 : 9.0;
      this.pesoAcao += (alvoAcao - this.pesoAcao) * (1 - Math.exp(-taxa * dtLim));
    } else {
      this.pesoAcao = alvoAcao;
    }
    if (this.pesoAcao < 0.004 && alvoAcao === 0) this.pesoAcao = 0;

    const k = this.pesoAcao * (1 - s);
    const w = this.pesoAndando * (1 - k) * (1 - s);
    const ocioso = Math.max(0, 1 - this.pesoAndando) * (1 - k) * (1 - s);

    const balanco = w * Math.sin(this.faseCaminhada) * 0.56;
    const joelhoAndarE = w * Math.max(0, -Math.sin(this.faseCaminhada + 0.45)) * 0.46;
    const joelhoAndarD = w * Math.max(0, Math.sin(this.faseCaminhada + 0.45)) * 0.46;
    const bobJangada =
      animar && this.jogNaJangadaAlvo
        ? Math.sin(tempo * 1.9 + this.jogAtual.x * 0.6) * 0.032 * (1 - s)
        : 0;
    const salto = w * Math.abs(Math.sin(this.faseCaminhada)) * 0.075 + arcoPasso * (1 - k) * (1 - s);
    const respiro = animar ? ocioso * Math.sin(tempo * 2.2) * 0.018 : 0;

    // Movimento rítmico das mãos e tronco enquanto ajoelhado
    const faseTrab = this.acaoDecorrido;
    const trabColeta = this.acaoTipo === 'coletar';
    const oscE = animar ? (trabColeta ? Math.sin(faseTrab * 14) * 0.28 : Math.sin(faseTrab * 13) * 0.09) : 0;
    const oscD = animar
      ? trabColeta
        ? -Math.sin(faseTrab * 14) * 0.28
        : -(Math.abs(Math.sin(faseTrab * 13)) * 0.48 - 0.16)
      : 0;
    const balancoTorsoAcao = animar ? Math.sin(faseTrab * 14) * (trabColeta ? 0.05 : 0.065) : 0;

    // Pose de natação: afunda até o peito/ombros e alterna braçadas contínuas (nado crawl) ou sustentação (nado peito)
    const bobAgua = animar ? Math.sin(tempo * 3.1) * 0.034 : 0;
    const yTerra = salto + respiro - 0.16 * k + bobJangada;
    const yAgua = -0.58 + bobAgua;

    this.jogador.raiz.position.set(this.jogAtual.x, this.jogAtual.y, this.jogAtual.z);
    this.jogador.corpo.position.y = THREE.MathUtils.lerp(yTerra, yAgua, s);
    this.jogador.corpo.rotation.y = this.jogYawAtual;
    this.jogador.corpo.visible = !this.primeiraPessoa;
    this.jogador.anel.visible = this.modoJogo && !this.primeiraPessoa;
    this.jogador.sombra.visible = !this.primeiraPessoa && s < 0.45;

    // Perna esquerda/direita (terra/ajoelhado -> pernada submersa na água)
    const coxaTerraE = THREE.MathUtils.lerp(balanco, -1.45, k);
    const canelaTerraE = THREE.MathUtils.lerp(joelhoAndarE, 1.45, k);
    const coxaTerraD = THREE.MathUtils.lerp(-balanco, 0.14, k);
    const canelaTerraD = THREE.MathUtils.lerp(joelhoAndarD, 1.42, k);
    const chuteNado = Math.sin(this.faseNado * 2);
    const coxaAguaE = 0.48 + chuteNado * 0.32;
    const coxaAguaD = 0.48 - chuteNado * 0.32;
    const canelaAguaE = 0.24 + Math.max(0, -chuteNado) * 0.36;
    const canelaAguaD = 0.24 + Math.max(0, chuteNado) * 0.36;

    this.jogador.coxaE.rotation.x = THREE.MathUtils.lerp(coxaTerraE, coxaAguaE, s);
    this.jogador.canelaE.rotation.x = THREE.MathUtils.lerp(canelaTerraE, canelaAguaE, s);
    this.jogador.coxaD.rotation.x = THREE.MathUtils.lerp(coxaTerraD, coxaAguaD, s);
    this.jogador.canelaD.rotation.x = THREE.MathUtils.lerp(canelaTerraD, canelaAguaD, s);

    // Tronco inclina para frente ao nadar, com rolagem lateral das braçadas, mantendo a cabeça acima da água
    const wNado = this.pesoAndando;
    const torsoTerraX = THREE.MathUtils.lerp(w * 0.09, 0.58 + balancoTorsoAcao, k);
    const torsoAguaX = THREE.MathUtils.lerp(0.28, 0.58, wNado);
    const torsoAguaZ = Math.sin(this.faseNado) * 0.18 * wNado;
    const cabecaTerraX = THREE.MathUtils.lerp(0, 0.28 - balancoTorsoAcao * 0.4, k);
    const cabecaAguaX = -torsoAguaX * 0.72;

    this.jogador.torso.rotation.x = THREE.MathUtils.lerp(torsoTerraX, torsoAguaX, s);
    this.jogador.torso.rotation.z = THREE.MathUtils.lerp(0, torsoAguaZ, s);
    this.jogador.cabeca.rotation.x = THREE.MathUtils.lerp(cabecaTerraX, cabecaAguaX, s);

    // Braços: na terra (andar/trabalhar) -> na água (boiar com braçadas laterais <-> crawl alternado ao avançar)
    const bracoTerraEX = THREE.MathUtils.lerp(-balanco * 0.78, -1.16 + oscE, k);
    const bracoTerraDX = THREE.MathUtils.lerp(balanco * 0.78, -1.16 + oscD, k);
    const bracoTerraEZ = THREE.MathUtils.lerp(0.05, 0.24, k);
    const bracoTerraDZ = THREE.MathUtils.lerp(-0.05, -0.24, k);

    const bracadaBoiaX = -1.08 + Math.sin(this.faseNado) * 0.34;
    const bracadaBoiaEZ = -0.54 - Math.cos(this.faseNado) * 0.36;
    const bracadaBoiaDZ = 0.54 + Math.cos(this.faseNado) * 0.36;

    // Crawl: rotação contínua de braçada alternada (+Z -> -Y -> -Z -> +Y) com leve abertura lateral
    const crawlEX = this.faseNado;
    const crawlDX = this.faseNado + Math.PI;
    const crawlEZ = -0.34 - Math.max(0, -Math.cos(this.faseNado)) * 0.22;
    const crawlDZ = 0.34 + Math.max(0, Math.cos(this.faseNado)) * 0.22;

    const bracoAguaEX = THREE.MathUtils.lerp(bracadaBoiaX, crawlEX, wNado);
    const bracoAguaDX = THREE.MathUtils.lerp(bracadaBoiaX, crawlDX, wNado);
    const bracoAguaEZ = THREE.MathUtils.lerp(bracadaBoiaEZ, crawlEZ, wNado);
    const bracoAguaDZ = THREE.MathUtils.lerp(bracadaBoiaDZ, crawlDZ, wNado);

    this.jogador.bracoE.rotation.x = THREE.MathUtils.lerp(bracoTerraEX, bracoAguaEX, s);
    this.jogador.bracoD.rotation.x = THREE.MathUtils.lerp(bracoTerraDX, bracoAguaDX, s);
    this.jogador.bracoE.rotation.z = THREE.MathUtils.lerp(bracoTerraEZ, bracoAguaEZ, s);
    this.jogador.bracoD.rotation.z = THREE.MathUtils.lerp(bracoTerraDZ, bracoAguaDZ, s);

    // Partículas determinísticas de poeira/faísca na frente das mãos durante o trabalho
    const mostrarPart = k > 0.35 && uAcao < 0.82 && animar;
    if (mostrarPart) {
      const sinY = Math.sin(this.jogYawAtual);
      const cosY = Math.cos(this.jogYawAtual);
      for (let i = 0; i < NUM_PARTICULAS_ACAO; i++) {
        const p = this.jogador.particulas[i];
        const cicloP = (faseTrab * 2.4 + i * 0.23) % 1;
        const ang = i * 2.39996 + Math.floor(faseTrab * 2.4 + i * 0.23) * 1.1;
        const raio = 0.05 + cicloP * (trabColeta ? 0.22 : 0.28);
        const lx = Math.cos(ang) * raio;
        const lz = 0.34 + Math.sin(ang) * raio * 0.75;
        const ly = 0.16 + cicloP * (trabColeta ? 0.34 : 0.46) - cicloP * cicloP * 0.24;
        p.position.set(lx * cosY + lz * sinY, Math.max(0.05, ly), -lx * sinY + lz * cosY);
        const esc = Math.sin(cicloP * Math.PI) * (trabColeta ? 1.05 : 1.25);
        p.scale.setScalar(Math.max(0.01, esc));
        p.visible = esc > 0.08;
      }
      this.mat.particulaAcao.opacity = Math.min(0.92, (k - 0.35) * 1.8);
    } else {
      for (let i = 0; i < NUM_PARTICULAS_ACAO; i++) {
        this.jogador.particulas[i].visible = false;
      }
    }

    if (animar) {
      // Balanço leve do barco na água
      this.barco.position.y = this.barcoBaseY + Math.sin(tempo * 1.4) * 0.035;
      this.barco.rotation.z = Math.sin(tempo * 1.1) * 0.04;

      // Oscilação sutil nas chamas, cristais e navegação suave das jangadas
      for (const v of this.estruturasMap.values()) {
        if (v.tipo === 'jangada') {
          if (
            this.jogNaJangadaAlvo &&
            Math.hypot(v.alvoPos.x - this.jogAlvo.x, v.alvoPos.z - this.jogAlvo.z) < 0.05
          ) {
            v.grupo.position.x = this.jogAtual.x;
            v.grupo.position.z = this.jogAtual.z;
          } else {
            const fJang = 1 - Math.exp(-11 * dtLim);
            v.grupo.position.x = THREE.MathUtils.lerp(v.grupo.position.x, v.alvoPos.x, fJang);
            v.grupo.position.z = THREE.MathUtils.lerp(v.grupo.position.z, v.alvoPos.z, fJang);
          }
          v.grupo.position.y =
            v.alvoPos.y + Math.sin(tempo * 1.9 + v.grupo.position.x * 0.6) * 0.032;
          let dYawJ = v.yawAlvo - v.yawAtual;
          while (dYawJ > Math.PI) dYawJ -= Math.PI * 2;
          while (dYawJ < -Math.PI) dYawJ += Math.PI * 2;
          v.yawAtual += dYawJ * Math.min(1, dtLim * 9.5);
          v.grupo.rotation.y = v.yawAtual;
          v.grupo.rotation.z = Math.sin(tempo * 1.5 + v.grupo.position.z * 0.5) * 0.035;
        }
        const chama = v.grupo.getObjectByName('chama');
        if (chama) {
          chama.scale.y = 0.88 + Math.sin(tempo * 11 + v.grupo.position.x) * 0.18;
          chama.rotation.y = tempo * 2.2;
        }
        const gema = v.grupo.getObjectByName('gema');
        if (gema) {
          gema.rotation.y = tempo * 1.1;
          gema.position.y = 2.22 + Math.sin(tempo * 2.4) * 0.08;
        }
      }
      for (const v of this.poisMap.values()) {
        const gema = v.grupo.getObjectByName('gema');
        if (gema) gema.rotation.y = tempo * 0.9;
      }
    }

    // Animação da luz piscante da torre de sinalização (visível à distância)
    if (this.torreSinal.grupo.visible) {
      const cicloTorre = (tempo * 1.15) % 1;
      const pisca =
        (cicloTorre >= 0.0 && cicloTorre <= 0.16) || (cicloTorre >= 0.24 && cicloTorre <= 0.40);
      const intensidadePulso = pisca ? 1.0 : 0.16;
      this.mat.beaconVermelho.color.setRGB(
        0.42 + intensidadePulso * 0.58,
        0.04 + intensidadePulso * 0.20,
        0.03 + intensidadePulso * 0.10,
      );
      this.mat.beaconHalo.opacity = pisca ? 0.78 : 0.10;
      this.torreSinal.halo.scale.setScalar(pisca ? 1.65 : 0.75);
      if (this.torreSinal.luz) {
        this.torreSinal.luz.intensity = pisca ? 5.5 + fatorNoite * 7.5 : 0.3;
      }
    }

    // Pulso do comunicador e coluna de fumaça nos destroços do avião
    if (this.aviao.grupo.visible) {
      if (this.aviao.comunicador.visible) {
        const ledOn = Math.sin(tempo * 5.2) > -0.2;
        this.mat.ledComunicador.color.set(ledOn ? '#3bf09c' : '#18543a');
        const sAnel = 1.0 + Math.sin(tempo * 3.4) * 0.12;
        this.aviao.anelComunicador.scale.setScalar(sAnel);
      }
      if (animar) {
        const nF = this.aviao.fumacas.length;
        for (let i = 0; i < nF; i++) {
          const f = this.aviao.fumacas[i];
          const ciclo = (tempo * 0.34 + i / nF) % 1;
          f.position.set(
            -0.25 + Math.sin(tempo * 1.1 + i * 1.4) * 0.18 + ciclo * 0.35,
            1.15 + ciclo * 3.4,
            0.3 + Math.cos(tempo * 0.9 + i) * 0.14,
          );
          const escF = Math.sin(ciclo * Math.PI) * (0.75 + ciclo * 0.75);
          f.scale.setScalar(Math.max(0.05, escF));
          f.rotation.y = tempo * 0.6 + i;
        }
      }
    }

    // Helicóptero de resgate (Etapa 4: patrulha; Etapa 5: sequência de extração)
    if (this.helicoptero.grupo.visible && this.missaoAtual && this.mapa) {
      const m = this.missaoAtual;
      const tam = this.mapa.tamanho;
      const metade = tam * 0.5;
      const hState = m.helicoptero;

      this.helicoptero.rotorPrincipal.rotation.y += dtLim * 26;
      this.helicoptero.rotorCauda.rotation.x += dtLim * 32;

      const sCentro = 0.92 + Math.sin(tempo * 3.6) * 0.14;
      this.helicoptero.zonaAnelCentro.scale.setScalar(sCentro);

      if (hState.emExtracao) {
        this.extracaoTempo += dtLim;
        const p = this.extracaoTempo;
        this.helicoptero.holofote.visible = p < 2.2;

        if (p < 1.15) {
          // Fase 1: desce até pairar sobre o jogador e desce o cabo de resgate
          const t = Math.min(1, p / 1.15);
          const ease = t * t * (3 - 2 * t);
          const hx = THREE.MathUtils.lerp(this.helicoptero.grupo.position.x, this.jogAtual.x, 0.12 + ease * 0.88);
          const hz = THREE.MathUtils.lerp(this.helicoptero.grupo.position.z, this.jogAtual.z, 0.12 + ease * 0.88);
          const hy = THREE.MathUtils.lerp(this.jogAtual.y + 5.2, this.jogAtual.y + 2.25, ease);
          this.helicoptero.grupo.position.set(hx, hy, hz);
          this.helicoptero.grupo.rotation.set(0.05 * (1 - ease), hState.rotacao, 0);
          this.helicoptero.caboResgate.visible = t > 0.35;
          const compCabo = Math.max(0.1, (t - 0.35) * 2.4);
          this.helicoptero.caboResgate.scale.set(1, compCabo, 1);
          this.helicoptero.caboResgate.position.y = -compCabo * 0.5;
        } else if (p < 2.2) {
          // Fase 2: iça o personagem até a cabine do helicóptero
          const t = (p - 1.15) / 1.05;
          const hy = this.jogAtual.y + 2.25 + Math.sin(tempo * 3) * 0.04;
          this.helicoptero.grupo.position.set(this.jogAtual.x, hy, this.jogAtual.z);
          this.jogador.raiz.position.set(this.jogAtual.x, THREE.MathUtils.lerp(this.jogAtual.y, hy - 0.25, t), this.jogAtual.z);
          this.jogador.raiz.visible = t < 0.92;
          const restCabo = Math.max(0.15, (1 - t) * 1.65);
          this.helicoptero.caboResgate.visible = t < 0.92;
          this.helicoptero.caboResgate.scale.set(1, restCabo, 1);
          this.helicoptero.caboResgate.position.y = -restCabo * 0.5;
        } else {
          // Fase 3: decola subindo pelos ares com o sobrevivente a bordo
          const t = Math.min(1, (p - 2.2) / 1.25);
          const climb = t * t * 11.5;
          this.jogador.raiz.visible = false;
          this.helicoptero.caboResgate.visible = false;
          this.helicoptero.grupo.position.set(
            this.jogAtual.x + Math.sin(hState.rotacao) * t * 4.2,
            this.jogAtual.y + 2.25 + climb,
            this.jogAtual.z + Math.cos(hState.rotacao) * t * 4.2,
          );
          this.helicoptero.grupo.rotation.set(0.18, hState.rotacao, 0);
          if (p >= 3.45 && !this.extracaoFinalDisparada) {
            this.extracaoFinalDisparada = true;
            this.callbacksResgate.onExtracaoConcluida?.();
          }
        }
      } else {
        // Etapa 4: patrulha contínua sobre a zona de resgate
        this.helicoptero.caboResgate.visible = false;
        this.helicoptero.holofote.visible = true;
        const patr = calcularPosicaoPatrulhaHelicoptero(
          hState.centroZona,
          hState.raioZona,
          tempo,
        );
        const gxClamp = Math.max(0, Math.min(tam - 1, Math.round(patr.x)));
        const gyClamp = Math.max(0, Math.min(tam - 1, Math.round(patr.y)));
        const baseY = alturaSuperficieTile(this.mapa, gxClamp, gyClamp);
        const hx = patr.x - metade + 0.5;
        const hz = patr.y - metade + 0.5;
        const hy = Math.max(ALTURA_AGUA_MAR + 4.8, baseY + 5.1) + Math.sin(tempo * 2.2) * 0.16;
        this.helicoptero.grupo.position.set(hx, hy, hz);
        this.helicoptero.grupo.rotation.set(0.12, patr.rotacao, -0.14);

        const jogTileX = this.jogAtual.x + metade - 0.5;
        const jogTileY = this.jogAtual.z + metade - 0.5;
        const distHeli = Math.hypot(jogTileX - patr.x, jogTileY - patr.y);
        const agoraMs = performance.now();
        if (distHeli <= Math.max(hState.raioDeteccao, 4.5) && agoraMs - this.ultimoAvisoHeliMs > 800) {
          this.ultimoAvisoHeliMs = agoraMs;
          this.callbacksResgate.onDetectarJogadorHelicoptero?.(patr);
        }
      }
    }

    // Posiciona a luz quente na fogueira/fornalha/farol mais próximo do jogador
    if (this.luzFogueira) {
      if (this.posFogueiras.length === 0) {
        this.luzFogueira.intensity = 0;
      } else {
        let melhor = this.posFogueiras[0];
        let melhorD = melhor.distanceToSquared(this.jogAtual);
        for (let i = 1; i < this.posFogueiras.length; i++) {
          const d = this.posFogueiras[i].distanceToSquared(this.jogAtual);
          if (d < melhorD) {
            melhorD = d;
            melhor = this.posFogueiras[i];
          }
        }
        this.luzFogueira.position.copy(melhor);
        const flicker = animar ? 0.9 + Math.sin(tempo * 12) * 0.1 : 1;
        this.luzFogueira.intensity = (1.6 + fatorNoite * 6.5) * flicker;
      }
    }
  }

  dispose(): void {
    this.limparPois();
    this.limparEstruturas();
    descartarGrupo(this.jogador.raiz);
    descartarGrupo(this.barco);
    descartarGrupo(this.torreSinal.grupo);
    descartarGrupo(this.aviao.grupo);
    descartarGrupo(this.helicoptero.grupo);
    descartarGrupo(this.helicoptero.zonaGrupo);
    for (const m of this.pontosCaminho) m.geometry.dispose();
    for (const m of this.ghostQuadros) m.geometry.dispose();
    this.ghostCursor.geometry.dispose();
    this.trajetoriaMesh.geometry.dispose();
    this.texSombra.dispose();
    this.texPontoCaminho.dispose();
    this.texPontoPerigo.dispose();
    this.matContornoOculto.dispose();
    for (const m of Object.values(this.mat)) {
      if (m instanceof THREE.Material) m.dispose();
    }
  }
}

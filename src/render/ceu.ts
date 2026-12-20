/**
 * Sistema de iluminação 3-pontos (sol/lua direcional, hemisfério céu/solo, luz de recorte),
 * ciclo de dia e noite (0–24h), neblina atmosférica e gradiente de céu.
 */

import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../gen/ruido';

interface EstadoLuzHora {
  corSol: THREE.Color;
  intensidadeSol: number;
  corCeu: THREE.Color;
  corSolo: THREE.Color;
  intensidadeHemi: number;
  corRim: THREE.Color;
  intensidadeRim: number;
  intensidadeEnv: number;
  corFundo: THREE.Color;
  corNeblina: THREE.Color;
  exposicao: number;
  brilhoAgua: number;
  fatorNoite: number;
}

const COR_SOL_NOITE = new THREE.Color('#8cb8f2');
const COR_SOL_ALBA = new THREE.Color('#ffad70');
const COR_SOL_DIA = new THREE.Color('#fff1d4');
const COR_SOL_OCASO = new THREE.Color('#ff893d');

const COR_CEU_NOITE = new THREE.Color('#284978');
const COR_CEU_ALBA = new THREE.Color('#d89c96');
const COR_CEU_DIA = new THREE.Color('#8ec8e8');
const COR_CEU_OCASO = new THREE.Color('#c88290');

const COR_SOLO_NOITE = new THREE.Color('#0f1b2e');
const COR_SOLO_DIA = new THREE.Color('#4a4337');

const COR_FUNDO_NOITE = new THREE.Color('#0a1526');
const COR_FUNDO_ALBA = new THREE.Color('#273b56');
const COR_FUNDO_DIA = new THREE.Color('#13334f');
const COR_FUNDO_OCASO = new THREE.Color('#343866');

export class ControladorCeuELuz {
  readonly sol: THREE.DirectionalLight;
  readonly hemisferio: THREE.HemisphereLight;
  readonly rim: THREE.DirectionalLight;
  readonly estado: EstadoLuzHora;
  readonly dirSol = new THREE.Vector3();

  private readonly fog: THREE.Fog;
  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // Luz chave direcional (sol de dia, lua fria à noite)
    this.sol = new THREE.DirectionalLight('#fff2d9', 2.4);
    this.sol.castShadow = true;
    this.sol.shadow.mapSize.set(2048, 2048);
    this.sol.shadow.camera.near = 20;
    this.sol.shadow.camera.far = 1100;
    this.sol.shadow.bias = -0.00045;
    this.sol.shadow.normalBias = 0.04;
    this.sol.shadow.radius = 2.5;
    scene.add(this.sol);
    scene.add(this.sol.target);

    // Preenchimento hemisférico quente/frio (nunca AmbientLight branca chapada)
    this.hemisferio = new THREE.HemisphereLight('#9ad0ec', '#5a5141', 0.95);
    scene.add(this.hemisferio);

    // Luz de recorte suave oposta ao sol para separar silhuetas de montanhas e copas
    this.rim = new THREE.DirectionalLight('#8bbbe0', 0.45);
    this.rim.position.set(-140, 90, -160);
    scene.add(this.rim);

    // Neblina linear: mantém a ilha nítida no centro (dist ~1559) e suaviza o horizonte distante
    this.fog = new THREE.Fog('#153652', 1900, 4200);
    scene.fog = this.fog;
    scene.background = new THREE.Color('#153652');

    this.estado = {
      corSol: new THREE.Color('#fff2d9'),
      intensidadeSol: 2.4,
      corCeu: new THREE.Color('#9ad0ec'),
      corSolo: new THREE.Color('#5a5141'),
      intensidadeHemi: 0.95,
      corRim: new THREE.Color('#8bbbe0'),
      intensidadeRim: 0.34,
      intensidadeEnv: 0.34,
      corFundo: new THREE.Color('#13334f'),
      corNeblina: new THREE.Color('#13334f'),
      exposicao: 1.02,
      brilhoAgua: 0.95,
      fatorNoite: 0,
    };

    this.atualizarHora(10.5, 0, 0, 90);
  }

  /**
   * Calibra o alcance da neblina linear para a câmera ativa (isométrica distante vs. primeira pessoa na ilha).
   */
  definirModoPrimeiraPessoa(ativo: boolean, tamanhoMapa: number): void {
    if (ativo) {
      this.fog.near = 90;
      this.fog.far = Math.max(320, Math.min(540, tamanhoMapa * 0.72));
    } else {
      this.fog.near = 1900;
      this.fog.far = 4200;
    }
  }

  /**
   * Atualiza ângulo, cor e intensidade da luz para a hora (0–24),
   * ajustando o frustum de sombra ao redor do alvo da câmera.
   */
  atualizarHora(hora: number, alvoX: number, alvoZ: number, raioSombra: number): void {
    const h = ((hora % 24) + 24) % 24;
    // Arco solar: nasce às 6h (0 rad), zênite às 12h (PI/2), põe-se às 18h (PI)
    const angDia = ((h - 6) / 12) * Math.PI;
    const elevDia = Math.sin(angDia);
    const ehDia = elevDia >= -0.08;

    // Fatores suaves para alba, dia, ocaso e noite
    const dia = smoothstep(-0.06, 0.34, elevDia);
    const alba = smoothstep(4.5, 6.2, h) * (1 - smoothstep(6.8, 9.0, h));
    const ocaso = smoothstep(15.2, 17.6, h) * (1 - smoothstep(18.2, 20.0, h));
    const noite = clamp(1 - dia - alba * 0.45 - ocaso * 0.45, 0, 1);

    // Direção do astro (evita luz perfeitamente vertical que achataria os degraus isométricos)
    if (ehDia) {
      const elev = Math.max(0.28, elevDia * 0.88 + 0.14);
      const az = Math.cos(angDia) * 0.85;
      this.dirSol.set(az, elev, 0.52).normalize();
    } else {
      const angLua = ((h + 6) / 12) * Math.PI;
      this.dirSol.set(Math.cos(angLua) * 0.65, 0.72, -0.45).normalize();
    }

    // Cores interpoladas sem alocações
    const e = this.estado;
    e.corSol.copy(COR_SOL_NOITE).lerp(COR_SOL_DIA, dia);
    e.corSol.lerp(COR_SOL_ALBA, alba * 0.85);
    e.corSol.lerp(COR_SOL_OCASO, ocaso * 0.9);

    e.corCeu.copy(COR_CEU_NOITE).lerp(COR_CEU_DIA, dia);
    e.corCeu.lerp(COR_CEU_ALBA, alba * 0.7);
    e.corCeu.lerp(COR_CEU_OCASO, ocaso * 0.75);

    e.corSolo.copy(COR_SOLO_NOITE).lerp(COR_SOLO_DIA, dia);

    e.corFundo.copy(COR_FUNDO_NOITE).lerp(COR_FUNDO_DIA, dia);
    e.corFundo.lerp(COR_FUNDO_ALBA, alba * 0.75);
    e.corFundo.lerp(COR_FUNDO_OCASO, ocaso * 0.8);
    e.corNeblina.copy(e.corFundo);

    e.intensidadeSol = lerp(0.62, 1.85, dia) + (alba + ocaso) * 0.48;
    e.intensidadeHemi = lerp(0.28, 0.50, dia) + (alba + ocaso) * 0.15;
    e.intensidadeRim = lerp(0.22, 0.34, dia);
    // Reduz IBL (RoomEnvironment) para evitar terreno estourado e acompanhar o ciclo dia/noite
    e.intensidadeEnv = lerp(0.14, 0.34, dia) + (alba + ocaso) * 0.08;
    e.exposicao = lerp(0.92, 1.02, dia) + (alba + ocaso) * 0.05;
    e.brilhoAgua = lerp(0.38, 1.05, dia) + (alba + ocaso) * 0.42;
    e.fatorNoite = noite;

    this.sol.color.copy(e.corSol);
    this.sol.intensity = e.intensidadeSol;
    this.hemisferio.color.copy(e.corCeu);
    this.hemisferio.groundColor.copy(e.corSolo);
    this.hemisferio.intensity = e.intensidadeHemi;
    this.rim.color.copy(e.corCeu);
    this.rim.intensity = e.intensidadeRim;
    this.scene.environmentIntensity = e.intensidadeEnv;

    this.fog.color.copy(e.corNeblina);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(e.corFundo);
    }

    // Encaixa o frustum de sombra à grade de texels para evitar "cintilação" ao mover a câmera
    const r = clamp(raioSombra, 14, 320);
    const texel = (r * 2) / this.sol.shadow.mapSize.x;
    const snapX = Math.round(alvoX / texel) * texel;
    const snapZ = Math.round(alvoZ / texel) * texel;

    this.sol.target.position.set(snapX, 0, snapZ);
    this.sol.position.set(
      snapX + this.dirSol.x * 480,
      this.dirSol.y * 480,
      snapZ + this.dirSol.z * 480,
    );

    const sc = this.sol.shadow.camera;
    if (Math.abs(sc.right - r) > 0.8) {
      sc.left = -r;
      sc.right = r;
      sc.top = r;
      sc.bottom = -r;
      sc.updateProjectionMatrix();
    }
  }
}

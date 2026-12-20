/**
 * Shader GLSL de água animada (mar, rios, corredeiras, cachoeiras, lagoas, pântano e gelo)
 * e plano infinito de oceano para eliminar bordas quadradas no horizonte.
 *
 * Recursos: superfície azul limpa (sem brilho especular, reflexo esbranquiçado ou espuma),
 * gradiente suave por profundidade, ondas calmas no mar e textura de correnteza correndo
 * na direção exata do fluxo nos rios, corredeiras e cachoeiras.
 */

import * as THREE from 'three';
import { ALTURA_AGUA_MAR } from '../tipos';

export interface UniformsAgua {
  [uniform: string]: THREE.IUniform<unknown>;
  uTempo: THREE.IUniform<number>;
  uDirSol: THREE.IUniform<THREE.Vector3>;
  uDirVisao: THREE.IUniform<THREE.Vector3>;
  uCorSol: THREE.IUniform<THREE.Color>;
  uCorCeu: THREE.IUniform<THREE.Color>;
  uCorNeblina: THREE.IUniform<THREE.Color>;
  uFogNear: THREE.IUniform<number>;
  uFogFar: THREE.IUniform<number>;
  uNeblinaDensidade: THREE.IUniform<number>;
  uTamanhoMapa: THREE.IUniform<number>;
  uUsarDebug: THREE.IUniform<number>;
  uMapaDebug: THREE.IUniform<THREE.DataTexture>;
  uBrilhoSol: THREE.IUniform<number>;
  uAnimar: THREE.IUniform<number>;
}

const VERTEX_AGUA = /* glsl */ `
  attribute float aTipo;
  attribute float aProfundidade;
  attribute vec2 aFluxo;
  attribute float aEspuma;

  uniform float uTempo;
  uniform float uAnimar;

  varying vec3 vWorldPos;
  varying float vTipo;
  varying float vProf;
  varying vec2 vFluxo;
  varying float vEspuma;
  varying float vOnda;
  varying float vFogDepth;

  void main() {
    vTipo = aTipo;
    vProf = aProfundidade;
    vFluxo = aFluxo;
    vEspuma = aEspuma;

    vec3 pos = position;
    vec4 wp = modelMatrix * vec4(pos, 1.0);

    // Ondulação suave apenas no oceano; blocos de água 3D (rios, lagoas, laterais e cachoeiras) ficam nivelados sem frestas
    float t = uTempo * uAnimar;
    float ampMar = 0.032 * (1.0 - smoothstep(0.84, 0.99, aProfundidade));
    float amp = (aTipo < 0.5) ? ampMar : 0.0;
    float onda1 = sin(wp.x * 0.28 + t * 0.95 + wp.z * 0.19);
    float onda2 = cos(wp.z * 0.34 - t * 0.78 + wp.x * 0.14);
    float h = (onda1 * 0.6 + onda2 * 0.4) * amp;
    pos.y += h;
    wp.y += h;

    vOnda = onda1 * 0.5 + onda2 * 0.5;
    vWorldPos = wp.xyz;

    vec4 mvPos = viewMatrix * wp;
    vFogDepth = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FRAGMENT_AGUA = /* glsl */ `
  uniform float uTempo;
  uniform float uAnimar;
  uniform vec3 uDirSol;
  uniform vec3 uDirVisao;
  uniform vec3 uCorSol;
  uniform vec3 uCorCeu;
  uniform vec3 uCorNeblina;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uNeblinaDensidade;
  uniform float uTamanhoMapa;
  uniform float uUsarDebug;
  uniform sampler2D uMapaDebug;
  uniform float uBrilhoSol;

  varying vec3 vWorldPos;
  varying float vTipo;
  varying float vProf;
  varying vec2 vFluxo;
  varying float vEspuma;
  varying float vOnda;
  varying float vFogDepth;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    float t = uTempo * uAnimar;
    vec2 uvMundo = vWorldPos.xz;
    float prof = clamp(vProf, 0.0, 1.0);

    // Paleta azul limpa por tipo de água e profundidade (espaço linear, sem tons esbranquiçados)
    vec3 corMarRaso = vec3(0.048, 0.220, 0.420);
    vec3 corMarMedio = vec3(0.022, 0.115, 0.270);
    vec3 corMarFundo = vec3(0.012, 0.060, 0.155);

    vec3 corRioRaso = vec3(0.042, 0.195, 0.390);
    vec3 corRioFundo = vec3(0.022, 0.115, 0.265);
    vec3 corCorredeira = vec3(0.062, 0.248, 0.470);

    vec3 corLagoaRasa = vec3(0.038, 0.180, 0.355);
    vec3 corLagoaFunda = vec3(0.020, 0.102, 0.235);

    vec3 corPantano = vec3(0.055, 0.120, 0.088);
    vec3 corGelo = vec3(0.30, 0.48, 0.64);

    vec3 corBase;
    float alpha = 0.92;

    if (vTipo < 0.5) {
      // Mar: gradiente suave de azul raso para azul profundo com ondulação ampla e discreta
      corBase = mix(corMarRaso, corMarMedio, smoothstep(0.04, 0.48, prof));
      corBase = mix(corBase, corMarFundo, smoothstep(0.48, 0.96, prof));
      alpha = mix(0.76, 0.98, smoothstep(0.03, 0.52, prof));

      vec2 dirMar = vec2(0.819, 0.574);
      vec2 perpMar = vec2(-0.574, 0.819);
      float aM = dot(uvMundo, dirMar);
      float pM = dot(uvMundo, perpMar);
      float m1 = noise(vec2(aM * 0.09 - t * 0.16, pM * 0.18 + 3.1));
      float m2 = noise(vec2(aM * 0.21 - t * 0.26 + 19.4, pM * 0.34 - 7.3));
      float ondaMar = m1 * 0.62 + m2 * 0.38;
      float faixaEscura = smoothstep(0.45, 0.18, ondaMar);
      float faixaClara = smoothstep(0.56, 0.84, ondaMar);
      corBase = mix(corBase, corBase * 0.84, faixaEscura * 0.40);
      corBase = mix(corBase, corBase * 1.22 + vec3(0.008, 0.026, 0.052), faixaClara * 0.40);
    } else if (vTipo < 2.5) {
      // Rio (1) e corredeira (2): textura de filetes azuis correndo na direção exata do rio
      bool ehCorredeira = vTipo > 1.5;
      corBase = ehCorredeira
        ? corCorredeira
        : mix(corRioRaso, corRioFundo, smoothstep(0.10, 0.85, prof));
      alpha = ehCorredeira ? 0.94 : mix(0.88, 0.95, prof);

      vec2 dirFluxo = length(vFluxo) > 0.05 ? normalize(vFluxo) : vec2(0.707, 0.707);
      vec2 perpFluxo = vec2(-dirFluxo.y, dirFluxo.x);
      float along = dot(uvMundo, dirFluxo);
      float across = dot(uvMundo, perpFluxo);
      float vel = ehCorredeira ? 2.6 : 1.45;
      float ondaLat = sin(along * 1.35 - t * vel * 0.6) * 0.14;

      float s1 = noise(vec2(along * 0.58 - t * vel, (across + ondaLat) * 2.2));
      float s2 = noise(vec2(along * 1.12 - t * vel * 1.45 + 13.7, (across - ondaLat * 0.7) * 3.6 + 5.2));
      float corrente = s1 * 0.62 + s2 * 0.38;
      float sulco = smoothstep(0.46, 0.20, corrente);
      float filete = smoothstep(0.55, 0.80, corrente);
      float forca = ehCorredeira ? 0.78 : 0.62;
      corBase = mix(corBase, corBase * 0.72, sulco * 0.52);
      corBase = mix(corBase, corBase * 1.36 + vec3(0.014, 0.052, 0.098), filete * forca);
    } else if (vTipo < 3.5) {
      // Lagoa e oásis: azul calmo com leve textura acompanhando o fluxo
      corBase = mix(corLagoaRasa, corLagoaFunda, smoothstep(0.10, 0.85, prof));
      alpha = mix(0.86, 0.95, prof);

      vec2 dirLago = length(vFluxo) > 0.05 ? normalize(vFluxo) : vec2(0.707, 0.707);
      vec2 perpLago = vec2(-dirLago.y, dirLago.x);
      float aL = dot(uvMundo, dirLago);
      float pL = dot(uvMundo, perpLago);
      float l1 = noise(vec2(aL * 0.42 - t * 0.28, pL * 0.85 + 2.4));
      float l2 = noise(vec2(aL * 0.82 - t * 0.42 + 9.1, pL * 1.45 - 4.7));
      float rippleLago = l1 * 0.6 + l2 * 0.4;
      corBase = mix(corBase, corBase * 0.86, smoothstep(0.45, 0.22, rippleLago) * 0.35);
      corBase = mix(corBase, corBase * 1.20 + vec3(0.008, 0.024, 0.048), smoothstep(0.56, 0.82, rippleLago) * 0.38);
    } else if (vTipo < 4.5) {
      // Pântano
      corBase = mix(corPantano, corPantano * 0.62, prof);
      alpha = 0.90;
      float p1 = noise(uvMundo * 0.48 + vec2(t * 0.08, -t * 0.06));
      corBase *= mix(0.90, 1.10, p1);
    } else if (vTipo < 5.5) {
      // Rio congelado (fosco, sem reflexo branco)
      corBase = corGelo;
      alpha = 0.95;
      float g1 = noise(uvMundo * 0.85);
      corBase *= mix(0.92, 1.06, g1);
    } else if (vTipo < 6.5) {
      // Cachoeira vertical / degrau de queda d'água (6): filetes azuis descendo continuamente ao longo de -Y
      corBase = corCorredeira;
      alpha = 0.94;
      float along = -vWorldPos.y;
      float across = vWorldPos.x + vWorldPos.z;
      float vel = 3.0;
      float c1 = noise(vec2(along * 0.75 - t * vel, across * 2.8));
      float c2 = noise(vec2(along * 1.45 - t * vel * 1.35 + 7.3, across * 4.4 - 3.1));
      float queda = c1 * 0.6 + c2 * 0.4;
      corBase = mix(corBase, corBase * 0.74, smoothstep(0.45, 0.20, queda) * 0.48);
      corBase = mix(corBase, corBase * 1.38 + vec3(0.018, 0.062, 0.112), smoothstep(0.54, 0.78, queda) * 0.78);
    } else {
      // Face lateral de bloco de água 3D (7): volume translúcido calmo que acompanha o topo do bloco
      corBase = mix(corRioRaso, corRioFundo, smoothstep(0.08, 0.85, prof));
      alpha = mix(0.80, 0.92, prof);
      float along = -vWorldPos.y;
      float across = vWorldPos.x + vWorldPos.z;
      float s1 = noise(vec2(along * 0.65 - t * 0.45, across * 1.8));
      float s2 = noise(vec2(along * 1.25 - t * 0.70 + 4.1, across * 2.9 - 2.3));
      float fluxoLat = s1 * 0.6 + s2 * 0.4;
      // Leve escurecimento vertical para destacar a profundidade do bloco 3D
      float profVertical = smoothstep(0.0, 1.0, fract(vWorldPos.y * 0.5));
      corBase *= mix(0.82, 0.94, profVertical);
      corBase = mix(corBase, corBase * 1.18 + vec3(0.008, 0.026, 0.052), smoothstep(0.55, 0.84, fluxoLat) * 0.32);
    }

    // Acompanha apenas a luminosidade do ciclo dia/noite, sem especular, glint ou Fresnel branco
    float lumCeu = dot(uCorCeu, vec3(0.2126, 0.7152, 0.0722));
    float fatorDia = smoothstep(0.06, 0.50, lumCeu);
    float nivelLuz = mix(0.28, 1.0, fatorDia);
    vec3 corIluminada = corBase * nivelLuz;

    // Nos modos de depuração (2–8), aplica a cor do mapa de dados estendendo suavemente o oceano externo
    if (uUsarDebug > 0.5) {
      vec2 uvDebug = clamp((uvMundo + uTamanhoMapa * 0.5) / uTamanhoMapa, 0.0, 1.0);
      vec3 dbg = pow(texture2D(uMapaDebug, uvDebug).rgb, vec3(2.2));
      corIluminada = mix(dbg, corIluminada, 0.10);
      alpha = 0.97;
    }

    // Neblina atmosférica linear adaptada ao modo da câmera (ortográfica ou primeira pessoa)
    float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
    corIluminada = mix(corIluminada, uCorNeblina, fogFactor);

    gl_FragColor = vec4(corIluminada, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function criarMaterialAgua(mapaDebug: THREE.DataTexture, tamanhoMapa: number): {
  material: THREE.ShaderMaterial;
  uniforms: UniformsAgua;
} {
  const uniforms: UniformsAgua = {
    uTempo: { value: 0 },
    uAnimar: { value: 1 },
    uDirSol: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
    uDirVisao: { value: new THREE.Vector3(1, 1, 1).normalize() },
    uCorSol: { value: new THREE.Color('#fff1d6') },
    uCorCeu: { value: new THREE.Color('#8ecae6') },
    uCorNeblina: { value: new THREE.Color('#193a56') },
    uFogNear: { value: 1900.0 },
    uFogFar: { value: 4200.0 },
    uNeblinaDensidade: { value: 0.00055 },
    uTamanhoMapa: { value: tamanhoMapa },
    uUsarDebug: { value: 0 },
    uMapaDebug: { value: mapaDebug },
    uBrilhoSol: { value: 0.95 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX_AGUA,
    fragmentShader: FRAGMENT_AGUA,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  return { material, uniforms };
}

/**
 * Cria 4 faixas de oceano profundo ao redor dos limites do mapa (sem sobrepor o centro)
 * para que a ilha pareça cercada por um mar infinito sem bordas quadradas flutuando.
 */
export function criarOceanoInfinito(
  tamanhoMapa: number,
  material: THREE.ShaderMaterial,
): THREE.Mesh {
  const metade = tamanhoMapa * 0.5;
  const alcance = 2400;
  const ext = metade + alcance;

  const pos: number[] = [];
  const tipos: number[] = [];
  const profs: number[] = [];
  const fluxos: number[] = [];
  const espumas: number[] = [];
  const idx: number[] = [];
  let vc = 0;

  const addQuad = (x0: number, z0: number, x1: number, z1: number) => {
    const y = ALTURA_AGUA_MAR;
    pos.push(x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0);
    tipos.push(0, 0, 0, 0);
    profs.push(1, 1, 1, 1);
    fluxos.push(0, 0, 0, 0, 0, 0, 0, 0);
    espumas.push(0, 0, 0, 0);
    idx.push(vc, vc + 1, vc + 2, vc, vc + 2, vc + 3);
    vc += 4;
  };

  // Norte, Sul, Oeste, Leste (deixando o quadrado [-metade, +metade] livre)
  addQuad(-ext, -ext, ext, -metade);
  addQuad(-ext, metade, ext, ext);
  addQuad(-ext, -metade, -metade, metade);
  addQuad(metade, -metade, ext, metade);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('aTipo', new THREE.BufferAttribute(new Float32Array(tipos), 1));
  geo.setAttribute('aProfundidade', new THREE.BufferAttribute(new Float32Array(profs), 1));
  geo.setAttribute('aFluxo', new THREE.BufferAttribute(new Float32Array(fluxos), 2));
  geo.setAttribute('aEspuma', new THREE.BufferAttribute(new Float32Array(espumas), 1));
  geo.setIndex(idx);
  geo.computeBoundingSphere();

  const mesh = new THREE.Mesh(geo, material);
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  return mesh;
}

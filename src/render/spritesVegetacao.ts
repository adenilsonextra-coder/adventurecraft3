/**
 * Sprites pixel-art animados estilo Minecraft para arbustos e grama/plantas rasteiras.
 *
 * - Geometria cruzada (2 planos em X = apenas 4 triângulos por planta, vs dezenas em malha 3D)
 * - Texturas CanvasTexture de pouquíssimos pixels (10×10 ou 12×12) com NearestFilter e alphaTest
 * - Animação de vento barata no vertex shader ancorada em y = 0 (raiz nunca desliza)
 */

import * as THREE from 'three';

/** Cria 2 planos cruzados (45° e 135°), altura base [0..altura], pivô no solo (y = 0). */
export function criarGeometriaSpriteCruzado(
  largura: number,
  altura: number,
  u0 = 0,
  v0 = 0,
  u1 = 1,
  v1 = 1,
): THREE.BufferGeometry {
  const r = largura * 0.5 * 0.70710678;
  const pos = new Float32Array([
    // Plano A (-r,-r) -> (+r,+r)
    -r, 0, -r,   r, 0, r,    r, altura, r,   -r, altura, -r,
    // Plano B (-r,+r) -> (+r,-r)
    -r, 0, r,    r, 0, -r,   r, altura, -r,  -r, altura, r,
  ]);
  const norm = new Float32Array([
    0, 1, 0,  0, 1, 0,  0, 1, 0,  0, 1, 0,
    0, 1, 0,  0, 1, 0,  0, 1, 0,  0, 1, 0,
  ]);
  const uv = new Float32Array([
    u0, v0,  u1, v0,  u1, v1,  u0, v1,
    u0, v0,  u1, v0,  u1, v1,  u0, v1,
  ]);
  // Peso do vento: 0 na raiz, 1 no topo
  const peso = new Float32Array([
    0, 0, 1, 1,
    0, 0, 1, 1,
  ]);
  const idx = new Uint16Array([
    0, 1, 2,  0, 2, 3,
    4, 5, 6,  4, 6, 7,
  ]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aPesoVento', new THREE.BufferAttribute(peso, 1));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Desenha uma grade ASCII pixel-art no contexto 2D.
 * '.' = transparente.
 */
function pintarMatriz(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  linhas: string[],
  paleta: Record<string, string>,
): void {
  for (let y = 0; y < linhas.length; y++) {
    const linha = linhas[y];
    for (let x = 0; x < linha.length; x++) {
      const ch = linha[x];
      const cor = paleta[ch];
      if (!cor) continue;
      ctx.fillStyle = cor;
      ctx.fillRect(ox + x, oy + y, 1, 1);
    }
  }
}

function configurarTexPixel(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export interface UniformsVentoSprite {
  uTempo: { value: number };
  uVentoDir: { value: THREE.Vector2 };
  uVentoAtivo: { value: number };
}

export function criarMaterialSpriteVegetacao(
  map: THREE.CanvasTexture,
  uniforms: UniformsVentoSprite,
  cacheKey: string,
  usarAtlasPorInstancia = false,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    map,
    color: '#ffffff',
    roughness: 0.90,
    metalness: 0.0,
    alphaTest: 0.45,
    side: THREE.DoubleSide,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTempo = uniforms.uTempo;
    shader.uniforms.uVentoDir = uniforms.uVentoDir;
    shader.uniforms.uVentoAtivo = uniforms.uVentoAtivo;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        attribute float aPesoVento;
        ${usarAtlasPorInstancia ? 'attribute vec2 aAtlasOffset;' : ''}
        uniform float uTempo;
        uniform vec2 uVentoDir;
        uniform float uVentoAtivo;
        `,
      )
      .replace(
        '#include <uv_vertex>',
        /* glsl */ `
        #include <uv_vertex>
        ${usarAtlasPorInstancia ? '#ifdef USE_MAP\n  vMapUv += aAtlasOffset;\n#endif' : ''}
        `,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        if (aPesoVento > 0.001) {
          #ifdef USE_INSTANCING
            vec2 posInst = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
          #else
            vec2 posInst = vec2(0.0);
          #endif
          float fase = uTempo * 2.35 + posInst.x * 0.65 + posInst.y * 0.58;
          float onda = sin(fase) * 0.065 + sin(fase * 2.1 + 1.3) * 0.025;
          float amp = aPesoVento * uVentoAtivo;
          transformed.x += uVentoDir.x * onda * amp;
          transformed.z += uVentoDir.y * onda * amp;
        }
        `,
      );
  };
  mat.customProgramCacheKey = () => cacheKey;
  return mat;
}

/** Cria textura 12×12 pixel-art para arbusto comum (tons neutros brancos/verdes para aceitar tint por bioma). */
export function criarTexturaArbustoSprite(comFrutas: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 12;
  c.height = 12;
  const ctx = c.getContext('2d')!;
  const paleta: Record<string, string> = {
    L: '#f2f7ec', // folha clara
    M: '#c9d8c0', // folha média
    D: '#8ca185', // folha escura
    S: '#5f705b', // sombra raiz
    F: '#ff3858', // fruta vermelha vibrante
    B: '#ff7088', // brilho fruta
  };
  const matriz = comFrutas
    ? [
        '....LLLL....',
        '..LLMLBMLL..',
        '.LLMMLFMLLL.',
        '.LMMLMMMMLL.',
        'LBMMLMMMMBML',
        'LFMMLMFMLLFL',
        'LMMMMMMLMMMM',
        '.DMMLMMMMMD.',
        '.DMMLMFMMMD.',
        '..DDMMMMDD..',
        '..SSSDDSSS..',
        '...S..S.S...',
      ]
    : [
        '....LLLL....',
        '..LLMMMMLL..',
        '.LLMMLLMMLL.',
        '.LMMMMMMMMM.',
        'LMMLLMMMLMML',
        'LMMMMMMMMMML',
        'LMMMDMMMMLMM',
        '.DMMMMMMMMD.',
        '.DMDDMMMDMD.',
        '..DDMMMMDD..',
        '..SSSDDSSS..',
        '...S..S.S...',
      ];
  pintarMatriz(ctx, 0, 0, matriz, paleta);
  return configurarTexPixel(c);
}

/** Cria textura 12×12 pixel-art para junco/taboa. */
export function criarTexturaJuncoSprite(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 12;
  c.height = 12;
  const ctx = c.getContext('2d')!;
  const paleta: Record<string, string> = {
    L: '#f0f5e6',
    M: '#bccfa8',
    D: '#7d946c',
    T: '#7a5434',
  };
  const matriz = [
    '.....T......',
    '..L..T...L..',
    '..L..M..L...',
    '..M..M..M.L.',
    '.LM..M..M.M.',
    '..M.LM..M.M.',
    '..M..M.LM.M.',
    '..D..M..M.D.',
    '..D..D..D.D.',
    '..D.DD..D.D.',
    '..D..D..DDD.',
    '..D..D..D.D.',
  ];
  pintarMatriz(ctx, 0, 0, matriz, paleta);
  return configurarTexPixel(c);
}

/** Cria textura 12×12 pixel-art para erva medicinal com pequenas flores claras. */
export function criarTexturaErvaSprite(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 12;
  c.height = 12;
  const ctx = c.getContext('2d')!;
  const paleta: Record<string, string> = {
    L: '#d9f0d8',
    M: '#8fbf8d',
    D: '#4c7a52',
    C: '#a7f3d0',
    Y: '#fef08a',
  };
  const matriz = [
    '............',
    '............',
    '.....C......',
    '..Y.CMC..C..',
    '..M..M...M..',
    '..M.LML..M..',
    '.LM..M..LM..',
    '..MM.M.MM...',
    '...D.M.D....',
    '..DD.D.DD...',
    '...D.D.D....',
    '...D...D....',
  ];
  pintarMatriz(ctx, 0, 0, matriz, paleta);
  return configurarTexPixel(c);
}

/**
 * Índices do atlas 4×4 (16 sprites de 10×10 pixels cada = apenas 40×40 pixels totais!).
 */
export const SPRITE_GRAMA = {
  CURTA: 0,
  ALTA: 1,
  DENSA: 2,
  TREVO: 3,
  SAMAMBAIA: 4,
  FLOR_VERMELHA: 5,
  FLOR_AMARELA: 6,
  FLOR_AZUL: 7,
  FLOR_BRANCA: 8,
  CAPIM_DOURADO: 9,
  ARBUSTO_SECO: 10,
  SECO_PEDRINHA: 11,
  TABOA_PANTANO: 12,
  GRAMA_GEADA: 13,
  MUSGO_TUFO: 14,
  CAPIM_DUNA: 15,
} as const;

export const ATLAS_GRAMA_COLS = 4;

/** Cria o atlas 4×4 de sprites pixel-art de grama e flores (40×40 px). */
export function criarAtlasGramaSprites(): THREE.CanvasTexture {
  const cell = 10;
  const c = document.createElement('canvas');
  c.width = cell * ATLAS_GRAMA_COLS;
  c.height = cell * ATLAS_GRAMA_COLS;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);

  const gPal: Record<string, string> = {
    L: '#f2f7ec',
    M: '#c2d6b6',
    D: '#7f9874',
  };
  const dPal: Record<string, string> = {
    L: '#f7e5b4',
    M: '#d4b872',
    D: '#9e8247',
  };
  const nPal: Record<string, string> = {
    L: '#f0f7fa',
    M: '#b9d1d9',
    D: '#7d98a3',
  };

  const desenhar = (idx: number, mat: string[], pal: Record<string, string>) => {
    const col = idx % ATLAS_GRAMA_COLS;
    const lin = Math.floor(idx / ATLAS_GRAMA_COLS);
    pintarMatriz(ctx, col * cell, lin * cell, mat, pal);
  };

  // 0: Grama curta
  desenhar(0, [
    '..........',
    '..........',
    '..........',
    '..........',
    '..L...L...',
    '..M..L.L..',
    '.LM.LM.M..',
    '..M..M.M..',
    '.DM.DM.DD.',
    '..D..D.D..',
  ], gPal);

  // 1: Grama alta
  desenhar(1, [
    '....L.....',
    '.L..M...L.',
    '.M..M..L..',
    '.M..M..M..',
    'LM.LM..M..',
    '.M..M.LM..',
    '.M..M..M.L',
    '.D.DM..M.M',
    '.D..D..D.D',
    '.D..D..D.D',
  ], gPal);

  // 2: Grama densa
  desenhar(2, [
    '..........',
    '.L..L..L..',
    '.M.LM..M..',
    'LM..M.LM.L',
    '.M.MM..M.M',
    '.MM.M.MM.M',
    'LMDMM.DM.M',
    '.DM.DMMD.D',
    '.DD.D.DD.D',
    '.D..D.D..D',
  ], gPal);

  // 3: Trevo
  desenhar(3, [
    '..........',
    '..........',
    '..........',
    '..........',
    '..LL..LL..',
    '.LMMLLMM..',
    '..MM..M...',
    '..D.L.D...',
    '..D.M.D...',
    '...DDD....',
  ], gPal);

  // 4: Samambaia
  desenhar(4, [
    '..........',
    '..L....L..',
    '.LML..LML.',
    '..ML..LM..',
    '..MML.MM..',
    '...MMMM...',
    '.L.DM.D.L.',
    '.MD.DD.DM.',
    '...DDDD...',
    '....DD....',
  ], gPal);

  // 5: Flor vermelha
  desenhar(5, [
    '..........',
    '....RR....',
    '...RYRR...',
    '....RR....',
    '....M..L..',
    '..L.M..M..',
    '..M.M.LM..',
    '..M.M..M..',
    '..D.D..D..',
    '..D.D..D..',
  ], { ...gPal, R: '#ef4444', Y: '#fde047' });

  // 6: Flor amarela
  desenhar(6, [
    '..........',
    '..........',
    '..YY..YY..',
    '.YOY..YOY.',
    '..Y....Y..',
    '..M.L..M..',
    '..M.M..M..',
    '.DM.M.DM..',
    '..D.D..D..',
    '..D.D..D..',
  ], { ...gPal, Y: '#facc15', O: '#f97316' });

  // 7: Flor azul/violeta
  desenhar(7, [
    '..........',
    '....BB....',
    '...BWBB...',
    '....BB....',
    '....M.....',
    '.L..M..L..',
    '.M.LM..M..',
    '.M..M.LM..',
    '.D..D..D..',
    '.D..D..D..',
  ], { ...gPal, B: '#60a5fa', W: '#e0f2fe' });

  // 8: Margarida branca
  desenhar(8, [
    '..........',
    '....WW....',
    '...WYWW...',
    '....WW....',
    '..L.M.....',
    '..M.M..L..',
    '..M.M..M..',
    '.DM.M.DM..',
    '..D.D..D..',
    '..D.D..D..',
  ], { ...gPal, W: '#f8fafc', Y: '#facc15' });

  // 9: Capim dourado (savana)
  desenhar(9, [
    'L...L....L',
    'M...M...L.',
    'M..LM...M.',
    'M...M...M.',
    '.M..M..LM.',
    '.M.LM...M.',
    '.M..M...M.',
    '.D..D..DM.',
    '.D..D...D.',
    '.D..D...D.',
  ], dPal);

  // 10: Galho/tufo seco do deserto
  desenhar(10, [
    '..........',
    '..........',
    '.L....L...',
    '..M..M..L.',
    '..M..M.M..',
    '..MMMM.M..',
    '...MM.M...',
    '...DMDD...',
    '....DD....',
    '...D..D...',
  ], { L: '#c8b07b', M: '#9c834f', D: '#6e5a36' });

  // 11: Tufo seco + pedrinha deserto
  desenhar(11, [
    '..........',
    '..........',
    '..........',
    '..........',
    '...L...L..',
    '...M..M...',
    '.PP.M.M...',
    'PPP.DD.PP.',
    'PPP.DD.PP.',
    '..........',
  ], { L: '#b8a96c', M: '#8c7e47', D: '#635933', P: '#d2be92' });

  // 12: Taboa / junco de pântano
  desenhar(12, [
    '...T......',
    '...T..L...',
    '..LM..M...',
    '..MM..M..L',
    '..MM.LM..M',
    '.LMM..M..M',
    '..DD..D..D',
    '..DD..D..D',
    '..D...D..D',
    '..D...D..D',
  ], { L: '#a9bf84', M: '#6e854e', D: '#445432', T: '#634124' });

  // 13: Grama com geada (taiga/neve)
  desenhar(13, [
    '..........',
    '..........',
    '..L...L...',
    '..L..L.L..',
    '.LM..M.M..',
    '..M.LM.M..',
    '..M..M.D..',
    '.DM..D.D..',
    '..D..D.D..',
    '..D..D.D..',
  ], nPal);

  // 14: Musgo / broto rasteiro
  desenhar(14, [
    '..........',
    '..........',
    '..........',
    '..........',
    '..........',
    '...L..L...',
    '..LML.MM..',
    '.LMMMMMML.',
    '.DDDDDDDD.',
    '..DD..DD..',
  ], gPal);

  // 15: Capim de duna
  desenhar(15, [
    '..........',
    '.....L....',
    '..L..M..L.',
    '..M..M.M..',
    '..M..M.M..',
    '.LM.LM.M..',
    '..M..M.D..',
    '..D..D.D..',
    '..D..D.D..',
    '..D..D.D..',
  ], dPal);

  return configurarTexPixel(c);
}

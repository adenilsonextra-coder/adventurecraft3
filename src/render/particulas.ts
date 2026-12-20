/**
 * Sistema de partículas atmosféricas na GPU (THREE.Points + ShaderMaterial):
 *   - Neve na taiga e montanhas altas (somente com temperatura <= 40%, ancorada à elevação
 *     local e recortada pela projeção da câmera para nunca invadir áreas quentes ou água)
 *   - Folhas alongadas flutuantes nas florestas e planícies
 *   - Poeira dourada fina e baixa no deserto e savana
 *   - Vaga-lumes quentes no pântano e nas florestas à noite
 *
 * Todas as cores são emitidas em espaço linear e convertidas via `#include <colorspace_fragment>`
 * para evitar esbranquiçamento por dupla correção gama sob o OutputPass.
 */

import * as THREE from 'three';
import { mulberry32 } from '../gen/ruido';
import { ELEV_MAX_META, TEMP_MAX_NEVE } from '../tipos';

export class SistemaParticulas {
  readonly pontos: THREE.Points;
  private readonly material: THREE.ShaderMaterial;
  private readonly geometria: THREE.BufferGeometry;

  constructor(tamanhoMapa: number, mapaMeta: THREE.DataTexture, quantidade = 900) {
    const rng = mulberry32(424242);
    const pos = new Float32Array(quantidade * 3);
    const seeds = new Float32Array(quantidade * 3);

    for (let i = 0; i < quantidade; i++) {
      pos[i * 3] = rng();
      pos[i * 3 + 1] = rng();
      pos[i * 3 + 2] = rng();
      seeds[i * 3] = rng() * Math.PI * 2;
      seeds[i * 3 + 1] = 0.6 + rng() * 0.9;
      seeds[i * 3 + 2] = rng();
    }

    this.geometria = new THREE.BufferGeometry();
    this.geometria.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.geometria.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTempo: { value: 0 },
        uCentro: { value: new THREE.Vector2(0, 0) },
        uCaixa: { value: 110.0 },
        uVento: { value: new THREE.Vector2(1, 0.5) },
        uDirCam: { value: new THREE.Vector3(1, 1, 1).normalize() },
        uFatorNoite: { value: 0 },
        uTamanhoMapa: { value: tamanhoMapa },
        uElevMax: { value: ELEV_MAX_META },
        uMapaMeta: { value: mapaMeta },
        uTempMaxNeveByte: { value: Math.floor(TEMP_MAX_NEVE * 255) },
        uPixelRatio: { value: 1 },
        uZoom: { value: 1 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        uniform float uTempo;
        uniform vec2 uCentro;
        uniform float uCaixa;
        uniform vec2 uVento;
        uniform vec3 uDirCam;
        uniform float uFatorNoite;
        uniform float uTamanhoMapa;
        uniform float uElevMax;
        uniform sampler2D uMapaMeta;
        uniform float uTempMaxNeveByte;
        uniform float uPixelRatio;
        uniform float uZoom;

        varying vec3 vCor;
        varying float vAlpha;
        varying float vTipo; // 0 = neve, 1 = folha, 2 = poeira, 3 = vagalume
        varying float vAng;

        vec3 srgbParaLinear(vec3 c) {
          return pow(max(c, vec3(0.0)), vec3(2.2));
        }

        // Projeta o raio ortográfico da partícula em (xz, wy) até o terreno atrás dela
        // para impedir que neve/folhas/poeira em altura vazem sobre tiles quentes ou água.
        vec2 projetarNoTerreno(vec2 xz, float wy, out bool dentro) {
          vec2 hit = xz;
          float invY = 1.0 / max(0.35, uDirCam.y);
          dentro = true;
          for (int s = 0; s < 3; s++) {
            vec2 uvH = (hit + uTamanhoMapa * 0.5) / uTamanhoMapa;
            if (uvH.x <= 0.01 || uvH.x >= 0.99 || uvH.y <= 0.01 || uvH.y >= 0.99) {
              dentro = false;
              return hit;
            }
            float aH = floor(texture2D(uMapaMeta, uvH).a * 255.0 + 0.5);
            float yH = aH > 0.5 ? ((aH - 1.0) / 254.0) * uElevMax : 0.0;
            float dh = max(0.0, wy - yH);
            hit = xz - uDirCam.xz * (dh * invY);
          }
          vec2 uvF = (hit + uTamanhoMapa * 0.5) / uTamanhoMapa;
          if (uvF.x <= 0.01 || uvF.x >= 0.99 || uvF.y <= 0.01 || uvF.y >= 0.99) {
            dentro = false;
          }
          return hit;
        }

        void main() {
          float fase = aSeed.x;
          float vel = aSeed.y;
          float rExtra = aSeed.z;

          vec2 drift = uVento * uTempo * (0.95 * vel);
          float wx = mod(position.x * uCaixa + drift.x - uCentro.x, uCaixa) + uCentro.x - uCaixa * 0.5;
          float wz = mod(position.z * uCaixa + drift.y - uCentro.y, uCaixa) + uCentro.y - uCaixa * 0.5;
          wx += sin(uTempo * 1.1 * vel + fase) * 0.75;
          wz += cos(uTempo * 0.9 * vel + fase * 1.3) * 0.75;

          vec2 uvMapa = (vec2(wx, wz) + uTamanhoMapa * 0.5) / uTamanhoMapa;
          vAlpha = 0.0;
          vCor = vec3(1.0);
          vTipo = 0.0;
          vAng = fase + uTempo * (1.2 + vel * 0.8);
          float tamPx = 3.2;
          float wy = 2.0;

          if (uvMapa.x > 0.01 && uvMapa.x < 0.99 && uvMapa.y > 0.01 && uvMapa.y < 0.99) {
            vec4 meta = texture2D(uMapaMeta, uvMapa);
            float aByte = floor(meta.a * 255.0 + 0.5);

            // A == 0 indica água (mar, rios, lagoas, oásis): sempre limpo
            if (aByte > 0.5) {
              float ySolo = ((aByte - 1.0) / 254.0) * uElevMax;
              float rawR = floor(meta.r * 255.0 + 0.5);
              bool temNeve = rawR >= 128.0;
              int bioma = int(mod(rawR, 128.0) + 0.5);
              float tempByte = floor(meta.g * 255.0 + 0.5);

              if (bioma == 5 || (uFatorNoite > 0.35 && (bioma == 0 || bioma == 1 || bioma == 4) && rExtra > 0.56)) {
                vTipo = 3.0;
                float h = 0.55 + position.y * 2.6 + sin(uTempo * 2.2 + fase) * 0.35;
                wy = ySolo + h;
                float pulso = 0.4 + 0.6 * (0.5 + 0.5 * sin(uTempo * 3.4 * vel + fase * 2.0));
                vCor = srgbParaLinear(vec3(1.0, 0.90, 0.32)) * 1.35;
                float forcaNoite = (bioma == 5) ? (0.45 + uFatorNoite * 0.55) : uFatorNoite;
                vAlpha = pulso * forcaNoite * 0.88;
                tamPx = 4.6;
              } else if ((bioma == 6 || bioma == 7) && tempByte <= uTempMaxNeveByte) {
                float frio = temNeve ? 1.0 : clamp((uTempMaxNeveByte - tempByte) / 26.0, 0.0, 1.0);
                if (rExtra <= frio) {
                  vTipo = 0.0;
                  float hMax = 4.4;
                  float hRel = mod(position.y * hMax - uTempo * 1.75 * vel, hMax);
                  float vida = hRel / hMax;
                  float fadeVida = smoothstep(0.0, 0.14, vida) * smoothstep(1.0, 0.82, vida);
                  wy = ySolo + 0.25 + hRel;
                  vCor = srgbParaLinear(vec3(0.92, 0.96, 1.0));
                  vAlpha = (0.48 + 0.28 * frio) * fadeVida * (1.0 - uFatorNoite * 0.25);
                  tamPx = 3.4;
                }
              } else if ((bioma == 2 || bioma == 3) && rExtra > 0.66) {
                vTipo = 2.0;
                wy = ySolo + 0.30 + position.y * 1.45 + sin(uTempo * 1.3 + fase) * 0.18;
                vCor = srgbParaLinear(vec3(0.76, 0.58, 0.30));
                vAlpha = 0.22 * (1.0 - uFatorNoite * 0.65);
                tamPx = 4.8;
              } else if ((bioma == 0 || bioma == 1 || bioma == 4) && rExtra > 0.72) {
                vTipo = 1.0;
                float hMax = 3.2;
                float hRel = mod(position.y * hMax - uTempo * 0.95 * vel, hMax);
                float vida = hRel / hMax;
                float fadeVida = smoothstep(0.0, 0.14, vida) * smoothstep(1.0, 0.80, vida);
                wy = ySolo + 0.45 + hRel;
                vec3 corFolha = (bioma == 1)
                  ? vec3(0.18, 0.54, 0.22)
                  : (rExtra > 0.88 ? vec3(0.76, 0.48, 0.14) : vec3(0.32, 0.58, 0.18));
                vCor = srgbParaLinear(corFolha);
                vAlpha = 0.72 * fadeVida * (1.0 - uFatorNoite * 0.55);
                tamPx = 5.4;
              }

              // Recorte visual contra o tile exatamente atrás da partícula na projeção da câmera
              if (vAlpha >= 0.02) {
                bool dentroHit = true;
                vec2 hitXZ = projetarNoTerreno(vec2(wx, wz), wy, dentroHit);
                if (!dentroHit) {
                  vAlpha = 0.0;
                } else {
                  vec2 uvHit = (hitXZ + uTamanhoMapa * 0.5) / uTamanhoMapa;
                  vec4 metaHit = texture2D(uMapaMeta, uvHit);
                  float aHit = floor(metaHit.a * 255.0 + 0.5);
                  float rawRHit = floor(metaHit.r * 255.0 + 0.5);
                  int biomaHit = int(mod(rawRHit, 128.0) + 0.5);
                  float tempHit = floor(metaHit.g * 255.0 + 0.5);

                  if (vTipo < 0.5) {
                    if (aHit < 0.5 || tempHit > uTempMaxNeveByte || (biomaHit != 6 && biomaHit != 7)) {
                      vAlpha = 0.0;
                    }
                  } else if (vTipo < 2.5) {
                    if (aHit < 0.5 || rawRHit >= 128.0) {
                      vAlpha = 0.0;
                    }
                  }
                }
              }
            }
          }

          vec2 d = abs(vec2(wx, wz) - uCentro) / (uCaixa * 0.5);
          float borda = 1.0 - smoothstep(0.75, 1.0, max(d.x, d.y));
          vAlpha *= borda * smoothstep(0.30, 0.55, uZoom);

          if (vAlpha < 0.02) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            return;
          }

          gl_Position = projectionMatrix * viewMatrix * vec4(wx, wy, wz, 1.0);
          float maxPx = vTipo > 0.5 && vTipo < 1.5 ? 8.5 : 6.8;
          gl_PointSize = clamp(tamPx * uPixelRatio * sqrt(max(0.4, uZoom)), 1.5, maxPx);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vCor;
        varying float vAlpha;
        varying float vTipo;
        varying float vAng;

        void main() {
          if (vAlpha < 0.02) discard;
          vec2 c = gl_PointCoord - 0.5;
          float mascara = 0.0;

          if (vTipo < 0.5) {
            mascara = smoothstep(0.5, 0.14, length(c));
          } else if (vTipo < 1.5) {
            float ca = cos(vAng);
            float sa = sin(vAng);
            vec2 rc = vec2(ca * c.x - sa * c.y, sa * c.x + ca * c.y);
            mascara = smoothstep(0.46, 0.20, length(vec2(rc.x * 1.1, rc.y * 2.5)));
          } else if (vTipo < 2.5) {
            mascara = smoothstep(0.48, 0.10, length(vec2(c.x * 0.9, c.y * 2.6)));
          } else {
            mascara = smoothstep(0.5, 0.05, length(c));
          }

          float a = mascara * vAlpha;
          if (a < 0.015) discard;
          gl_FragColor = vec4(vCor, a);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
    });

    this.pontos = new THREE.Points(this.geometria, this.material);
    this.pontos.frustumCulled = false;
    this.pontos.renderOrder = 4;
  }

  atualizarMapa(tamanhoMapa: number, mapaMeta: THREE.DataTexture): void {
    this.material.uniforms.uTamanhoMapa.value = tamanhoMapa;
    this.material.uniforms.uMapaMeta.value = mapaMeta;
  }

  atualizar(
    tempo: number,
    centroX: number,
    centroZ: number,
    ventoX: number,
    ventoZ: number,
    dirCam: THREE.Vector3,
    fatorNoite: number,
    zoom: number,
    pixelRatio: number,
    visivel: boolean,
  ): void {
    this.pontos.visible = visivel && zoom > 0.30;
    if (!this.pontos.visible) return;
    const u = this.material.uniforms;
    u.uTempo.value = tempo;
    u.uCentro.value.set(centroX, centroZ);
    u.uCaixa.value = Math.min(200, Math.max(28, 96 / Math.max(0.3, zoom)));
    u.uVento.value.set(ventoX, ventoZ);
    (u.uDirCam.value as THREE.Vector3).copy(dirCam);
    u.uFatorNoite.value = fatorNoite;
    u.uZoom.value = zoom;
    u.uPixelRatio.value = pixelRatio;
  }

  dispose(): void {
    this.geometria.dispose();
    this.material.dispose();
  }
}

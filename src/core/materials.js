import * as THREE from 'three';
import { NOISE, REVEAL } from './glsl.js';

/** Uniform block shared by every material belonging to one realm. */
export function realmUniforms(shared, { rim, edge }) {
  return {
    uReveal: { value: 0 },
    uTime: shared.time,
    uCursor: shared.cursor,
    uRim: { value: new THREE.Color(rim) },
    uEdge: { value: new THREE.Color(edge) },
  };
}


/**
 * A hand-painted flavoured standard material: soft colour mottling, coloured
 * rim light, contact shading near the page, optional emissive vertex glow,
 * moss on upward faces, wind sway and the realm dissolve.
 */
export function painted(U, opts = {}) {
  const {
    rim = 0.55, mottle = 0.22, mottleScale = 3.2, ao = 0.35, aoBase = 0.6, aoRange = 0.45,
    glow = null, moss = null, crackle = 0, sway = 0, swayBase = 0.6, cursorBend = 0, flicker = false,
    ...params
  } = opts;

  const mat = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0.0, ...params });
  const key = `lg-${rim}-${mottle}-${mottleScale}-${ao}-${aoBase}-${aoRange}-${glow ? 1 : 0}-${moss ? 1 : 0}-${sway}-${swayBase}-${cursorBend}-${flicker}-${crackle}`;

  const uniforms = {
    uReveal: U.uReveal,
    uEdge: U.uEdge,
    uRim: U.uRim,
    uTime: U.uTime,
    uCursor: U.uCursor,
    uGlowColor: { value: new THREE.Color(glow ?? 0x000000) },
    uMossColor: { value: new THREE.Color(moss ?? 0x000000) },
  };
  mat.userData.uniforms = uniforms;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vLgPos;
        varying vec3 vLgNormal;
        uniform float uTime;
        uniform vec3 uCursor;
        ${glow ? 'attribute float aGlow; varying float vGlow;' : ''}
      `)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${glow ? 'vGlow = aGlow;' : ''}
        {
          vec4 lgBase = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            lgBase = instanceMatrix * lgBase;
          #endif
          vec3 wp = (modelMatrix * lgBase).xyz;
          ${sway > 0 ? `
          float h = clamp((wp.y - ${swayBase.toFixed(2)}) * 0.7, 0.0, 1.6);
          float ph = wp.x * 1.9 + wp.z * 2.3;
          transformed.x += sin(uTime * 1.4 + ph) * ${sway.toFixed(4)} * h;
          transformed.z += cos(uTime * 1.1 + ph * 1.3) * ${sway.toFixed(4)} * h;
          transformed.y += sin(uTime * 2.6 + ph * 2.0) * ${(sway * 0.35).toFixed(4)} * h;
          ` : ''}
          ${cursorBend > 0 ? `
          vec2 away = wp.xz - uCursor.xz;
          float cd = length(away);
          float push = smoothstep(0.75, 0.0, cd) * ${cursorBend.toFixed(3)} * clamp((wp.y - 0.62) * 2.5, 0.0, 1.0);
          transformed.xz += normalize(away + 1e-4) * push;
          transformed.y -= push * 0.35;
          ` : ''}
        }
      `)
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 lgW = vec4(transformed, 1.0);
          vec3 lgN = objectNormal;
          #ifdef USE_INSTANCING
            lgW = instanceMatrix * lgW;
            lgN = mat3(instanceMatrix) * lgN;
          #endif
          vLgPos = (modelMatrix * lgW).xyz;
          vLgNormal = normalize(mat3(modelMatrix) * lgN);
        }
      `);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vLgPos;
        varying vec3 vLgNormal;
        uniform float uTime;
        uniform vec3 uRim;
        ${glow ? 'uniform vec3 uGlowColor; varying float vGlow;' : ''}
        ${moss ? 'uniform vec3 uMossColor;' : ''}
        ${NOISE}
        ${REVEAL}
      `)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float lgEdgeAmt = lgRevealEdge(vLgPos);
        {
          float m = fbm2o(vLgPos * ${mottleScale.toFixed(2)});
          diffuseColor.rgb *= 1.0 + (m - 0.5) * ${(mottle * 2).toFixed(3)};
          ${crackle > 0 ? `
          float ck = abs(vnoise(vLgPos * 7.5 + vnoise(vLgPos * 15.0) * 0.9) - 0.5);
          diffuseColor.rgb *= 1.0 - smoothstep(0.045, 0.0, ck) * ${crackle.toFixed(3)};
          diffuseColor.rgb *= 1.0 + smoothstep(0.11, 0.045, ck) * smoothstep(0.02, 0.06, ck) * ${(crackle * 0.45).toFixed(3)};
          ` : ''}
          ${moss ? `
          float up = smoothstep(0.45, 0.85, vLgNormal.y + (fbm2o(vLgPos * 9.0) - 0.5) * 0.9);
          diffuseColor.rgb = mix(diffuseColor.rgb, uMossColor * (0.75 + 0.5 * vnoise(vLgPos * 22.0)), up);
          ` : ''}
          float aoK = smoothstep(${(aoBase - 0.1).toFixed(3)}, ${(aoBase + aoRange).toFixed(3)}, vLgPos.y);
          diffuseColor.rgb *= mix(${(1 - ao).toFixed(3)}, 1.0, aoK);
        }
      `)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 V = normalize(vViewPosition);
          float fres = pow(1.0 - clamp(abs(dot(normal, V)), 0.0, 1.0), 3.0);
          totalEmissiveRadiance += uRim * fres * ${rim.toFixed(3)};
          ${glow ? `totalEmissiveRadiance += uGlowColor * vGlow ${flicker ? '* (0.8 + 0.4 * vnoise(vLgPos * 4.0 + vec3(0.0, -uTime * 1.3, uTime * 0.4)))' : ''};` : ''}
          totalEmissiveRadiance += uEdge * lgEdgeAmt * 3.5;
        }
      `);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

/** ShaderMaterial wired to the realm uniforms with the noise helpers included. */
export function fxMaterial(U, { vertex, fragment, uniforms = {}, ...params }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uReveal: U.uReveal,
      uEdge: U.uEdge,
      uRim: U.uRim,
      uTime: U.uTime,
      uCursor: U.uCursor,
      ...uniforms,
    },
    vertexShader: `
      uniform float uTime;
      uniform vec3 uCursor;
      ${NOISE}
      ${vertex}
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uCursor;
      uniform vec3 uRim;
      ${NOISE}
      ${REVEAL}
      ${fragment}
    `,
    ...params,
  });
}

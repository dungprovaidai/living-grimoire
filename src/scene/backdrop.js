import * as THREE from 'three';
import { NOISE } from '../core/glsl.js';

export function createBackdrop(shared) {
  const uniforms = {
    uTime: shared.time,
    uInner: { value: new THREE.Color() },
    uOuter: { value: new THREE.Color() },
    uCloudA: { value: new THREE.Color('#6a2f9c') },
    uCloudB: { value: new THREE.Color('#1c6f86') },
    uNebula: { value: 0 },
    uAspect: { value: 1.78 },
    uShift: { value: new THREE.Vector2() },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
    `,
    fragmentShader: `
      uniform float uTime, uNebula, uAspect;
      uniform vec3 uInner, uOuter, uCloudA, uCloudB;
      uniform vec2 uShift;
      varying vec2 vUv;
      ${NOISE}
      void main(){
        vec2 p = vUv - vec2(0.5, 0.57);
        p.x *= uAspect;
        float d = length(p * vec2(0.8, 1.05));
        vec3 col = mix(uInner, uOuter, smoothstep(0.02, 0.82, d));
        vec2 q = (vUv + uShift) * vec2(uAspect, 1.0);
        float n = fbm3(vec3(q * 2.4, uTime * 0.012));
        col *= 0.82 + 0.36 * n;
        if (uNebula > 0.001) {
          vec2 w = q * 2.1 + vec2(fbm3(vec3(q * 1.7, 3.0)), fbm3(vec3(q * 1.7, 9.0))) * 1.9;
          float cl = fbm3(vec3(w, uTime * 0.01));
          float band = smoothstep(0.75, 0.05, abs(p.y - 0.14 - sin(p.x * 2.2) * 0.12)) * smoothstep(0.1, 0.5, length(p));
          float a = smoothstep(0.45, 0.82, cl) * band;
          float b = smoothstep(0.5, 0.85, fbm3(vec3(w.yx * 1.4 + 5.0, 1.0))) * band;
          col += (uCloudA * a * 0.34 + uCloudB * b * 0.26) * uNebula;
          for (int i = 0; i < 2; i++) {
            float s = i == 0 ? 90.0 : 190.0;
            vec2 g = q * s;
            vec2 id = floor(g);
            float h = lgHash(vec3(id, float(i)));
            if (h > 0.972) {
              vec2 o = vec2(lgHash(vec3(id, 5.0)), lgHash(vec3(id, 8.0))) * 0.6 + 0.2;
              float sd = length(fract(g) - o);
              float tw = 0.55 + 0.45 * sin(uTime * (1.0 + h * 3.0) + h * 80.0);
              col += vec3(0.75, 0.72, 1.0) * smoothstep(0.22, 0.0, sd) * tw * uNebula * (i == 0 ? 0.75 : 0.35);
            }
          }
        }
        col *= 1.0 - smoothstep(0.55, 1.15, d) * 0.28;
        // Dither away banding in the dark gradient.
        col += (lgHash(vec3(gl_FragCoord.xy, 1.0)) - 0.5) * 0.0016;
        gl_FragColor = vec4(max(col, 0.0), 1.0);
      }
    `,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  m.frustumCulled = false;
  m.renderOrder = -1000;
  return { object: m, uniforms };
}

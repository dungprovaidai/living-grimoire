// Falling and flowing water used by the ocean and forest pages.
import * as THREE from 'three';
import { fxMaterial } from '../core/materials.js';
import { particles } from '../core/particles.js';
import { ribbon } from '../core/geometry.js';
import { PEDESTAL_TOP, pageY, PAGE } from '../core/layout.js';

const VERT = /* glsl */ `
  attribute float aAlong;
  varying vec2 vUv;
  varying float vAlong;
  varying vec3 vP;
  void main(){
    vUv = uv;
    vAlong = aAlong;
    vec3 p = position;
    p.x += sin(uv.x * 9.0 - uTime * 7.0 + uv.y * 4.0) * 0.012 * aAlong;
    p.z += cos(uv.x * 7.0 - uTime * 6.0 + uv.y * 5.0) * 0.012 * aAlong;
    vec4 w = modelMatrix * vec4(p, 1.0);
    vP = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

export function fallMaterial(U) {
  return fxMaterial(U, {
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertex: VERT,
    fragment: /* glsl */ `
      varying vec2 vUv;
      varying float vAlong;
      varying vec3 vP;
      void main(){
        float e = lgRevealEdge(vP);
        float across = abs(vUv.y - 0.5) * 2.0;
        float flow = vUv.x * 1.5 - uTime * 2.1;
        float n = fbm3(vec3(vUv.y * 6.0, flow * 1.5, 2.0));
        float streak = vnoise(vec3(vUv.y * 19.0, vUv.x * 1.7 - uTime * 3.4, 5.0));
        vec3 col = mix(vec3(0.016, 0.20, 0.34), vec3(0.14, 0.56, 0.64), smoothstep(0.32, 0.68, n));
        col = mix(col, vec3(0.72, 0.94, 0.96), smoothstep(0.66, 0.86, streak));
        float lip = smoothstep(0.17, 0.0, abs(vAlong - 0.15));
        float foot = smoothstep(0.72, 1.0, vAlong);
        col = mix(col, vec3(0.78, 0.95, 0.97), clamp(lip * n * 1.0 + foot * (0.2 + n), 0.0, 1.0));
        col += vec3(0.35, 0.65, 0.72) * smoothstep(0.62, 0.98, across) * 0.5;
        float side = smoothstep(1.02, 0.78, across + (n - 0.5) * 0.65);
        float a = side * (0.5 + 0.42 * smoothstep(0.4, 0.9, n + streak * 0.5)) * smoothstep(0.0, 0.06, vAlong);
        a = mix(a, a * 1.25, foot);
        if (a < 0.02) discard;
        gl_FragColor = vec4(col + uEdge * e * 3.0, a * 0.94);
      }
    `,
  });
}

/** Flowing stream laid on the page; uv.x runs downstream. */
export function streamMaterial(U) {
  return fxMaterial(U, {
    transparent: true,
    side: THREE.DoubleSide,
    vertex: VERT.replace(/\* aAlong/g, '* 0.0'),
    fragment: /* glsl */ `
      varying vec2 vUv;
      varying float vAlong;
      varying vec3 vP;
      void main(){
        float e = lgRevealEdge(vP);
        float across = abs(vUv.y - 0.5) * 2.0;
        float n = fbm3(vec3(vUv.x * 2.4 - uTime * 0.7, vUv.y * 3.4, uTime * 0.12));
        float s = vnoise(vec3(vUv.x * 4.5 - uTime * 1.7, vUv.y * 11.0, 2.0));
        vec3 col = mix(vec3(0.03, 0.27, 0.36), vec3(0.13, 0.60, 0.63), smoothstep(0.34, 0.66, n));
        col = mix(col, vec3(0.62, 0.97, 0.94), smoothstep(0.62, 0.84, s) * 0.85);
        float foam = smoothstep(0.64, 0.95, across + (n - 0.5) * 0.55);
        col = mix(col, vec3(0.7, 0.95, 0.9), foam * 0.75);
        float cd = length(vP.xz - uCursor.xz);
        col += vec3(0.25, 0.6, 0.6) * smoothstep(0.55, 0.0, cd) * (0.35 + 0.65 * smoothstep(0.4, 1.0, sin(cd * 38.0 - uTime * 8.0)));
        gl_FragColor = vec4(col + uEdge * e * 3.0, 0.95);
      }
    `,
  });
}

/**
 * A fall from the page rim to the pedestal. edge: 'front' | 'left' | 'right';
 * at is the position along that edge.
 */
export function waterfall(U, { edge, at, width = 0.5, seed = 0 }) {
  let pts, normal, foot;
  if (edge === 'front') {
    const y = pageY(at);
    const D = PAGE.halfD;
    pts = [
      [at, y + 0.045, D - 0.34], [at, y + 0.085, D + 0.02], [at, y - 0.06, D + 0.2],
      [at - 0.01, 0.1, D + 0.31], [at - 0.01, -0.5, D + 0.36], [at - 0.01, PEDESTAL_TOP + 0.02, D + 0.38],
    ];
    normal = new THREE.Vector3(0, 0.35, 1).normalize();
    foot = new THREE.Vector3(at, PEDESTAL_TOP, D + 0.38);
  } else {
    const s = edge === 'left' ? -1 : 1;
    const y = pageY(PAGE.halfW);
    pts = [
      [s * (PAGE.halfW - 0.38), y + 0.06, at], [s * (PAGE.halfW + 0.02), y + 0.1, at], [s * 3.03, y - 0.06, at],
      [s * 3.14, 0.06, at], [s * 3.15, -0.5, at], [s * 3.12, PEDESTAL_TOP + 0.02, at],
    ];
    normal = new THREE.Vector3(s, 0.35, 0).normalize();
    foot = new THREE.Vector3(s * 3.05, PEDESTAL_TOP, at);
  }
  const geo = ribbon(pts, (t) => width * (0.82 + 0.34 * t + Math.sin(t * 11 + seed) * 0.05), {
    segments: 44, across: 10, bulge: 0.12, normalFn: () => normal,
  });
  const m = new THREE.Mesh(geo, fallMaterial(U));
  m.renderOrder = 6;
  return { mesh: m, foot };
}

/** Foam, mist and spray where falls strike the stone. */
export function fallSpray(U, feet) {
  const n = feet.length;
  const uniforms = { uFeet: { value: feet } };
  const mist = particles(U, {
    count: 30 * n,
    shape: 'puff',
    blending: THREE.NormalBlending,
    seed: 31,
    uniforms,
    order: 9,
    motion: `
      uniform vec3 uFeet[${n}];
      void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
        int k = int(floor(id * float(${n}) + 0.001));
        float h = fract(uTime * (0.55 + s.w * 0.4) + s.z);
        float a = s.x * 6.2831;
        float r = (0.08 + h * 0.42) * (0.3 + s.y);
        p = uFeet[k] + vec3(cos(a) * r, 0.06 + sin(h * 3.14159) * 0.12 * s.y, sin(a) * r * 0.7);
        size = 0.1 + h * 0.25 * (0.5 + s.w);
        col = vec4(vec3(0.55, 0.78, 0.84), (1.0 - h) * smoothstep(0.0, 0.1, h) * 0.45);
      }
    `,
  });
  const drops = particles(U, {
    count: 34 * n,
    shape: 'drop',
    blending: THREE.NormalBlending,
    seed: 32,
    uniforms,
    order: 9,
    motion: `
      uniform vec3 uFeet[${n}];
      void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
        int k = int(floor(id * float(${n}) + 0.001));
        float t = fract(uTime * (0.9 + s.w * 0.5) + s.z) * 0.75;
        float a = s.x * 6.2831;
        float sp = 0.25 + s.y * 0.75;
        vec3 v = vec3(cos(a) * sp, 1.0 + s.w * 1.3, sin(a) * sp * 0.7);
        p = uFeet[k] + v * t + vec3(0.0, -3.6 * t * t, 0.0);
        if (p.y < uFeet[k].y) p.y = uFeet[k].y;
        size = 0.026 + 0.04 * s.y * s.y;
        col = vec4(0.75, 0.94, 1.0, 1.0 - t / 0.75);
      }
    `,
  });
  const group = new THREE.Group();
  group.add(mist, drops);
  return group;
}

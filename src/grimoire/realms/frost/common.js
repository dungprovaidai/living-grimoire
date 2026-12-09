// Shared toolkit for the Frost page: a faceted mesher, procedural crystals,
// the cold reflection map, ice materials, a rune atlas and GLSL helpers.
import * as THREE from 'three';
import { painted } from '../../core/materials.js';
import { rng, TAU } from '../../core/math.js';

const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

/** Collects flat-shaded triangles with vertex colour and an inner-light value. */
export class Mesher {
  constructor() {
    this.p = [];
    this.c = [];
    this.g = [];
  }

  vert(a, color, glow) {
    this.p.push(a[0], a[1], a[2]);
    _c.set(color);
    this.c.push(_c.r, _c.g, _c.b);
    this.g.push(glow);
  }

  tri(a, b, c, col = '#ffffff', glow = 0) {
    const C = Array.isArray(col) ? col : [col, col, col];
    const G = Array.isArray(glow) ? glow : [glow, glow, glow];
    this.vert(a, C[0], G[0]);
    this.vert(b, C[1], G[1]);
    this.vert(c, C[2], G[2]);
    return this;
  }

  quad(a, b, c, d, col = '#ffffff', glow = 0) {
    const C = Array.isArray(col) ? col : [col, col, col, col];
    const G = Array.isArray(glow) ? glow : [glow, glow, glow, glow];
    this.tri(a, b, c, [C[0], C[1], C[2]], [G[0], G[1], G[2]]);
    this.tri(a, c, d, [C[0], C[2], C[3]], [G[0], G[2], G[3]]);
    return this;
  }

  /** Box standing on y=cy, rotated about y. */
  box(cx, cy, cz, sx, sy, sz, rotY = 0, col = '#ffffff', glow = 0) {
    const co = Math.cos(rotY), si = Math.sin(rotY);
    const P = (x, y, z) => [cx + x * co + z * si, cy + y, cz - x * si + z * co];
    const hx = sx / 2, hz = sz / 2;
    const b = [P(-hx, 0, -hz), P(hx, 0, -hz), P(hx, 0, hz), P(-hx, 0, hz)];
    const t = [P(-hx, sy, -hz), P(hx, sy, -hz), P(hx, sy, hz), P(-hx, sy, hz)];
    this.quad(t[0], t[3], t[2], t[1], col, glow);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(b[i], b[j], t[j], t[i], col, glow);
    }
    return this;
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.g, 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

/** Points of a regular ring in the xz plane at height y. */
export function ringPts(cx, y, cz, r, sides, rot = 0, jit = null) {
  const out = [];
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * TAU;
    const k = jit ? jit(i) : 1;
    out.push([cx + Math.cos(a) * r * k, y, cz + Math.sin(a) * r * k]);
  }
  return out;
}

/** Outward facing band between two rings (same side count). */
export function band(m, lo, hi, colLo, colHi, glowLo = 0, glowHi = 0) {
  const n = lo.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    m.quad(lo[j], lo[i], hi[i], hi[j], [colLo, colLo, colHi, colHi], [glowLo, glowLo, glowHi, glowHi]);
  }
}

/** Fan from a ring up to an apex. */
export function crown(m, ring, apex, colRing, colApex, glowRing = 0, glowApex = 0) {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    m.tri(ring[j], ring[i], apex, [colRing, colRing, colApex], [glowRing, glowRing, glowApex]);
  }
}

const COL_BASE = new THREE.Color('#bfe4f6');
const COL_MID = new THREE.Color('#78d0ee');
const COL_TIP = new THREE.Color('#d8f6ff');
const COL_VIOLET = new THREE.Color('#9d8cff');

/**
 * One quartz-like crystal: a six-sided shaft ending in an asymmetric pyramid.
 * `dir` is the growth direction, `base` the buried foot.
 */
export function crystal(m, {
  base, dir = UP, r = 0.05, h = 0.4, sides = 6, seed = 1, tint = 0, glow = 0.45, tipGlow = 0.12, skew = 0.25, twist = 0.1,
}) {
  const rnd = rng(Math.floor(seed * 977 + 13));
  const q = new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(dir[0] ?? dir.x, dir[1] ?? dir.y, dir[2] ?? dir.z).normalize());
  const pt = (x, y, z) => {
    const v = new THREE.Vector3(x, y, z).applyQuaternion(q);
    return [base[0] + v.x, base[1] + v.y, base[2] + v.z];
  };
  const rot = rnd() * TAU;
  const jit = Array.from({ length: sides }, () => 0.82 + rnd() * 0.36);
  const ring = (y, k, tw) => Array.from({ length: sides }, (_, i) => {
    const a = rot + tw + (i / sides) * TAU;
    return pt(Math.cos(a) * r * k * jit[i], y, Math.sin(a) * r * k * jit[i]);
  });
  const foot = ring(-r * 0.6, 0.9, 0);
  const shaftTop = ring(h * 0.7, 0.96, twist);
  const shoulder = ring(h * 0.86, 0.62, twist * 1.5);
  const apex = pt((rnd() - 0.5) * r * skew * 2, h, (rnd() - 0.5) * r * skew * 2);
  const vt = Math.max(0, tint);
  const c0 = COL_BASE.clone().lerp(COL_MID, 0.4).lerp(COL_VIOLET, vt * 0.55);
  const c1 = COL_MID.clone().lerp(COL_VIOLET, vt * 0.45);
  const c2 = COL_TIP.clone().lerp(COL_MID, 0.25);
  const n = sides;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    m.quad(foot[j], foot[i], shaftTop[i], shaftTop[j], [c0, c0, c1, c1], [glow, glow, glow * 0.55, glow * 0.55]);
    m.quad(shaftTop[j], shaftTop[i], shoulder[i], shoulder[j], [c1, c1, c2, c2], [glow * 0.55, glow * 0.55, tipGlow, tipGlow]);
    m.tri(shoulder[j], shoulder[i], apex, [c2, c2, COL_TIP], [tipGlow, tipGlow, tipGlow * 0.5]);
  }
  return apex;
}

/** A fan of crystals growing out of one point. */
export function cluster(m, { at, count = 7, spread = 0.5, hMin = 0.2, hMax = 0.7, rMin = 0.03, rMax = 0.07, lean = 0.7, seed = 1, tint = 0, glow = 0.45, bias = [0, 1, 0] }) {
  const rnd = rng(seed * 31 + 7);
  const tips = [];
  for (let i = 0; i < count; i++) {
    const a = rnd() * TAU;
    const out = lean * (0.25 + rnd() * 0.75) * (i === 0 ? 0.15 : 1);
    const d = [Math.cos(a) * out + bias[0], bias[1] + 0.4 + rnd() * 0.3, Math.sin(a) * out + bias[2]];
    const k = i === 0 ? 1 : 0.35 + rnd() * 0.65;
    const off = spread * (i === 0 ? 0 : 0.2 + rnd() * 0.8);
    const base = [at[0] + Math.cos(a) * off, at[1] - 0.02, at[2] + Math.sin(a) * off];
    const h = hMin + (hMax - hMin) * k;
    tips.push(crystal(m, {
      base, dir: d, h, r: rMin + (rMax - rMin) * Math.min(1, k + 0.15), seed: seed * 100 + i, tint: tint + (rnd() - 0.5) * 0.7, glow, sides: rnd() < 0.3 ? 5 : 6,
    }));
  }
  return tips;
}

/** A cold studio sky for reflections on ice. */
export function frostEnvironment(renderer) {
  if (new URLSearchParams(location.search).has('safe') || !renderer.getContext().getExtension('EXT_color_buffer_float')) return null;
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(
    new THREE.SphereGeometry(10, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        varying vec3 vP;
        void main(){
          float h = normalize(vP).y;
          vec3 c = mix(vec3(0.05, 0.1, 0.2), vec3(0.4, 0.66, 0.85), smoothstep(-0.7, 0.05, h));
          c = mix(c, vec3(0.1, 0.16, 0.42), smoothstep(0.2, 0.95, h));
          gl_FragColor = vec4(c, 1.0);
        }
      `,
    }),
  ));
  const panel = (color, power, pos, size) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  panel('#eaf6ff', 2.2, [-5, 6, 4], 4);
  panel('#58ffcc', 1.2, [4, 4, -6], 5);
  panel('#9a7bff', 1.1, [-6, 3, -4], 4);
  panel('#7fdcff', 1.0, [3, 1.5, 7], 3);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(scene, 0.03).texture;
  pmrem.dispose();
  return tex;
}

/**
 * Frost-aware painted material: wraps the grimoire's own `painted` shader and adds
 * hoarfrost from Absolute Zero, blizzard snow, shock rings and a glitter of ice.
 */
export function frostMaterial(U, FX, opts = {}) {
  const { glitter = 0.0, snowCatch = 1.0, ...rest } = opts;
  const mat = painted(U, rest);
  const prior = mat.onBeforeCompile;
  const priorKey = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader) => {
    prior(shader);
    shader.uniforms.uZero = FX.uZero;
    shader.uniforms.uBlizz = FX.uBlizz;
    shader.uniforms.uWave = FX.uWave;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec4 uZero;
        uniform float uBlizz;
        uniform vec4 uWave;
      `)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float zr = uZero.w;
          if (zr > 0.001) {
            float d = length(vLgPos.xz - uZero.xy);
            float inside = smoothstep(uZero.z, uZero.z - 0.45, d);
            float cr = smoothstep(0.38, 0.66, fbm3(vLgPos * 17.0 + vec3(0.0, 0.0, 3.0)));
            float rime = inside * zr * (0.55 + 0.45 * cr);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.92, 1.0) * (0.85 + 0.3 * cr), clamp(rime, 0.0, 1.0) * 0.88);
          }
          if (uBlizz > 0.001) {
            float cover = smoothstep(0.15, 0.7, vLgNormal.y + (vnoise(vLgPos * 8.0) - 0.5) * 0.7) * uBlizz * ${snowCatch.toFixed(2)};
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.97, 1.0), clamp(cover, 0.0, 1.0) * 0.9);
          }
        }
      `)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          ${glitter > 0 ? `
          vec3 gc = floor(vLgPos * 90.0);
          float gh = lgHash(gc);
          float tw = pow(0.5 + 0.5 * sin(uTime * (1.5 + gh * 3.0) + gh * 60.0), 6.0);
          float spark = step(0.972, gh) * tw;
          totalEmissiveRadiance += vec3(0.75, 0.95, 1.0) * spark * ${glitter.toFixed(2)};` : ''}
          if (uZero.w > 0.001) {
            float d = length(vLgPos.xz - uZero.xy);
            float edge = exp(-pow(abs((d - uZero.z) * 7.0), 2.0));
            totalEmissiveRadiance += vec3(0.3, 0.9, 1.0) * edge * uZero.w * 1.6;
            float inside = smoothstep(uZero.z, uZero.z - 0.45, d);
            float gl = step(0.985, lgHash(floor(vLgPos * 70.0))) * (0.5 + 0.5 * sin(uTime * 4.0 + vLgPos.x * 30.0));
            totalEmissiveRadiance += vec3(0.8, 0.97, 1.0) * gl * inside * uZero.w * 1.3;
          }
          if (uWave.w > 0.0) {
            float age = uTime - uWave.z;
            if (age > 0.0 && age < 2.4) {
              float dd = length(vLgPos.xz - uWave.xy);
              float ring = exp(-pow(abs((dd - age * 2.1) * 5.5), 2.0)) * (1.0 - age / 2.4);
              totalEmissiveRadiance += vec3(0.3, 0.8, 1.0) * ring * uWave.w * 0.55;
            }
          }
        }
      `);
  };
  mat.customProgramCacheKey = () => `${priorKey}-frost-${glitter}-${snowCatch}`;
  return mat;
}

/** Faceted, translucent glass-ice with inner light. */
export function iceMaterial(U, FX, env, opts = {}) {
  return frostMaterial(U, FX, {
    vertexColors: true, roughness: 0.14, metalness: 0.05, transparent: true, opacity: 0.88, side: THREE.DoubleSide,
    envMap: env, envMapIntensity: 0.55, rim: 0.7, mottle: 0.08, mottleScale: 6, ao: 0.2, aoBase: 0.7, aoRange: 0.4,
    glow: '#5fd8ff', glitter: 0.35, snowCatch: 0.55,
    ...opts,
  });
}

// ── Rune atlas ──────────────────────────────────────────────────────────────

/** A 4x4 sheet of invented angular runes, white on black, soft-glowing. */
export function runeAtlas() {
  const size = 512;
  const cell = size / 4;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  const r = rng(2025);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let g = 0; g < 16; g++) {
    const ox = (g % 4) * cell, oy = Math.floor(g / 4) * cell;
    const pts = [];
    for (let iy = 0; iy < 5; iy++) for (let ix = 0; ix < 3; ix++) pts.push([ox + cell * (0.28 + ix * 0.22), oy + cell * (0.16 + iy * 0.17)]);
    const strokes = [[pts[1], pts[13]]];
    const n = 3 + Math.floor(r() * 3);
    for (let s = 0; s < n; s++) {
      const a = pts[Math.floor(r() * 15)];
      const b = pts[Math.floor(r() * 15)];
      if (a !== b) strokes.push([a, b]);
    }
    for (const [w, a] of [[22, 0.18], [11, 0.5], [5, 1]]) {
      ctx.strokeStyle = '#fff';
      ctx.globalAlpha = a;
      ctx.lineWidth = w;
      ctx.beginPath();
      for (const [p, q] of strokes) {
        ctx.moveTo(p[0], p[1]);
        ctx.lineTo(q[0], q[1]);
      }
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Instanced glowing runes laid into surfaces. items: {p, n, s, g, ph, rot} */
export function runeField(U, atlas, items, { color = '#7fe8ff', boost = 1.6, order = 9 } = {}) {
  const geo = new THREE.PlaneGeometry(1, 1);
  const mesh = new THREE.InstancedMesh(geo, null, items.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const seed = new Float32Array(items.length * 2);
  const n = new THREE.Vector3();
  const pos = new THREE.Vector3();
  items.forEach((it, i) => {
    n.set(...it.n).normalize();
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    q.premultiply(new THREE.Quaternion().setFromAxisAngle(n, it.rot ?? 0));
    pos.set(...it.p);
    m.compose(pos, q, s.setScalar(it.s));
    mesh.setMatrixAt(i, m);
    seed[i * 2] = it.g % 16;
    seed[i * 2 + 1] = it.ph ?? i * 0.37;
  });
  geo.setAttribute('aRune', new THREE.InstancedBufferAttribute(seed, 2));
  const uniforms = { uAtlas: { value: atlas }, uColor: { value: new THREE.Color(color) }, uBoost: { value: boost }, uTime: U.uTime, uReveal: U.uReveal, uFlare: { value: 0 } };
  mesh.material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec2 aRune;
      varying vec2 vUv; varying vec2 vR;
      void main(){
        vUv = uv; vR = aRune;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uAtlas; uniform vec3 uColor; uniform float uBoost, uTime, uReveal, uFlare;
      varying vec2 vUv; varying vec2 vR;
      void main(){
        vec2 cell = vec2(mod(vR.x, 4.0), floor(vR.x / 4.0));
        float a = texture2D(uAtlas, (cell + vUv) / 4.0).r;
        float pulse = 0.5 + 0.5 * sin(uTime * 1.25 + vR.y * 6.2831);
        float sweep = 0.5 + 0.5 * sin(uTime * 0.6 - vR.y * 3.0);
        float k = a * (0.35 + 0.65 * pulse * sweep + uFlare) * uBoost * smoothstep(0.75, 1.0, uReveal);
        gl_FragColor = vec4(uColor * k, k * 0.9);
      }
    `,
  });
  mesh.renderOrder = order;
  mesh.frustumCulled = false;
  mesh.userData.uniforms = uniforms;
  return mesh;
}

// ── GLSL libraries ──────────────────────────────────────────────────────────

export const VORONOI = /* glsl */ `
vec2 vhash2(vec2 p){
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}
// x: nearest distance, y: second nearest distance
vec2 voronoi2(vec2 x){
  vec2 n = floor(x);
  vec2 f = fract(x);
  float d1 = 8.0, d2 = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 o = vhash2(n + g);
    vec2 r = g + o - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
  }
  return vec2(sqrt(d1), sqrt(d2));
}
`;

export const SIGIL = /* glsl */ `
float ringLine(float r, float r0, float w){ return smoothstep(w, 0.0, abs(r - r0)); }
float polyLine(vec2 p, float n, float R, float rot, float w){
  float a = atan(p.y, p.x) + rot;
  float seg = 6.2831853 / n;
  float rb = R * cos(3.14159265 / n) / cos(mod(a, seg) - seg * 0.5);
  return smoothstep(w, 0.0, abs(length(p) - rb));
}
// A ceremonial rune circle on the unit disc.
float sigilPattern(vec2 p, float seed){
  float r = length(p);
  float a = atan(p.y, p.x);
  float s = ringLine(r, 0.98, 0.012) + ringLine(r, 0.88, 0.008) * 0.8 + ringLine(r, 0.64, 0.01) + ringLine(r, 0.32, 0.008) * 0.8;
  float ca = fract(a / 6.2831853 * 36.0);
  s += smoothstep(0.07, 0.0, abs(ca - 0.5)) * step(0.88, r) * step(r, 0.98) * 0.7;
  float u = a / 6.2831853 * 14.0;
  float cell = floor(u);
  float fa = fract(u);
  float h = lgHash(vec3(cell, seed, 1.0));
  float bandMask = step(0.67, r) * step(r, 0.85);
  float bar1 = step(0.35, h) * smoothstep(0.07, 0.0, abs(fa - 0.5));
  float bar2 = step(0.6, h) * smoothstep(0.035, 0.0, abs(r - 0.76 - (fa - 0.5) * 0.14)) * step(0.15, fa) * step(fa, 0.85);
  float bar3 = step(0.8, h) * smoothstep(0.035, 0.0, abs(r - 0.76 + (fa - 0.5) * 0.14)) * step(0.15, fa) * step(fa, 0.85);
  s += bandMask * (bar1 + bar2 + bar3) * 0.9;
  s += polyLine(p, 3.0, 0.6, seed, 0.012) * 0.9 + polyLine(p, 3.0, 0.6, 3.14159265 / 3.0 + seed, 0.012) * 0.9;
  s += polyLine(p, 6.0, 0.28, seed * 2.0, 0.01) * 0.7;
  return clamp(s, 0.0, 1.6);
}
`;

/** A flat quad decal of the rune circle, for the ground. Set userData.uniforms.uAlpha to show. */
export function sigilDecal(U, { size = 1.4, color = '#7fe8ff', color2 = '#9a7bff', seed = 0.7, order = 7 } = {}) {
  const geo = new THREE.PlaneGeometry(size, size);
  geo.rotateX(-Math.PI / 2);
  const uniforms = {
    uTime: U.uTime, uColor: { value: new THREE.Color(color) }, uAlpha: { value: 0 }, uSpin: { value: 0 }, uSeed: { value: seed }, uGrow: { value: 1 }, uColor2: { value: new THREE.Color(color2) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uTime, uAlpha, uSpin, uSeed, uGrow; uniform vec3 uColor, uColor2;
      varying vec2 vUv;
      float lgHash(vec3 p){ p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      ${SIGIL}
      void main(){
        vec2 p = (vUv - 0.5) * 2.0;
        float cs = cos(uSpin), sn = sin(uSpin);
        vec2 q = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs);
        float r = length(p);
        if (r > 1.0 || uAlpha <= 0.001) discard;
        float g = max(uGrow, 0.001);
        float s = sigilPattern(q / g, uSeed) * step(r, g);
        float glowRim = exp(-pow(abs((r - g) * 14.0), 2.0)) * 0.9;
        vec3 col = mix(uColor, uColor2, smoothstep(0.2, 0.95, r));
        float a = (s + glowRim) * uAlpha * smoothstep(1.0, 0.9, r);
        gl_FragColor = vec4(col * a * 1.7, a);
      }
    `,
  });
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = order;
  m.frustumCulled = false;
  m.userData.uniforms = uniforms;
  return m;
}

export { UP };

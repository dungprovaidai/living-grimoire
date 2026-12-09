// Lake, frozen waterfall, aurora, mist, snowfall and the floating ice islands.
import * as THREE from 'three';
import { fxMaterial } from '../../core/materials.js';
import { particles } from '../../core/particles.js';
import { rng, TAU, lerp, noise3 } from '../../core/math.js';
import { Mesher, ringPts, band, crown, cluster, runeField, VORONOI, SIGIL } from './common.js';
import { LAKE, lakeD, groundY } from './terrain.js';

// ── The frozen lake ─────────────────────────────────────────────────────────
export function buildLake(realm) {
  const { U, FX } = realm;
  const w = 3.5, d = 1.7;
  const geo = new THREE.PlaneGeometry(w, d, 110, 56);
  geo.rotateX(-Math.PI / 2);
  geo.translate(LAKE.x, LAKE.y, LAKE.z);
  const pos = geo.attributes.position;
  const aD = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) aD[i] = lakeD(pos.getX(i), pos.getZ(i));
  geo.setAttribute('aD', new THREE.BufferAttribute(aD, 1));
  const uniforms = {
    uCenter: { value: new THREE.Vector2(LAKE.x - 0.05, LAKE.z) },
    uS0: { value: new THREE.Vector4(0, 3, 0, 1) },
    uS2: { value: new THREE.Vector4(0, 3, 0, 0) },
    uC2: { value: new THREE.Color('#ffffff') },
    uZero: FX.uZero, uWave: FX.uWave, uBlizz: FX.uBlizz, uAurora: FX.uAurora,
    uLakeY: { value: LAKE.y },
  };
  const mat = fxMaterial(U, {
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms,
    vertex: `
      attribute float aD; varying float vD; varying vec3 vP;
      void main(){
        vD = aD;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vP = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragment: `
      varying float vD; varying vec3 vP;
      uniform vec2 uCenter; uniform vec4 uS0, uS2, uZero, uWave; uniform vec3 uC2;
      uniform float uBlizz, uAurora, uLakeY;
      ${VORONOI}
      ${SIGIL}
      vec3 skyAt(vec3 R){
        float h = clamp(R.y, 0.0, 1.0);
        vec3 c = mix(vec3(0.5, 0.74, 0.92), vec3(0.06, 0.12, 0.34), pow(h, 0.45));
        float t = uTime * 0.08;
        float swirl = sin(R.x * 3.2 + sin(R.z * 2.3 + t) * 1.6 + t * 3.0);
        float v = smoothstep(0.12, 0.45, h) * smoothstep(0.98, 0.5, h);
        float ray = fbm3(vec3(R.x * 8.0 + swirl, R.z * 6.0, t));
        vec3 aur = mix(vec3(0.15, 1.0, 0.65), vec3(0.62, 0.4, 1.0), smoothstep(0.3, 0.85, h));
        c += aur * v * (0.25 + 0.9 * ray) * (0.55 + 0.45 * swirl) * 0.85 * uAurora;
        return c;
      }
      void main(){
        if (vD > 1.0) discard;
        float e = lgRevealEdge(vP);
        vec2 p = vP.xz;
        vec3 V = normalize(cameraPosition - vP);
        // Surface micro-relief and ripples from impacts.
        vec3 N = normalize(vec3((vnoise(vec3(p * 6.0, 1.0)) - 0.5) * 0.10, 1.0, (vnoise(vec3(p * 6.0 + 7.0, 3.0)) - 0.5) * 0.10));
        float age = uTime - uWave.z;
        float ringW = 0.0;
        if (age > 0.0 && age < 3.0 && uWave.w > 0.0) {
          vec2 dv = p - uWave.xy;
          float dd = length(dv);
          ringW = exp(-pow(abs((dd - age * 1.6) * 6.0), 2.0)) * (1.0 - age / 3.0) * uWave.w;
          N.xz += normalize(dv + 1e-4) * ringW * 0.25;
          N = normalize(N);
        }
        // Cracks at several depths, offset by the view so the ice has thickness.
        vec2 off = V.xz / max(V.y, 0.25);
        vec2 v1 = voronoi2(p * 2.1 + vec2(1.3, 4.1));
        vec2 v2 = voronoi2((p - off * 0.05) * 4.6 + 9.0);
        vec2 v3 = voronoi2((p - off * 0.11) * 1.15 + 3.0);
        float c1 = smoothstep(0.07, 0.0, v1.y - v1.x);
        float c2 = smoothstep(0.055, 0.0, v2.y - v2.x);
        float c3 = smoothstep(0.045, 0.0, v3.y - v3.x);
        float fr = smoothstep(0.010, 0.0, abs(fbm3(vec3((p - off * 0.07) * 1.6, 2.0)) - 0.5));
        float crack = max(max(c1 * 0.85, c2 * 0.5), max(c3, fr));
        float depth = smoothstep(1.0, 0.15, vD);
        vec3 shallow = vec3(0.32, 0.8, 0.9);
        vec3 deep = vec3(0.025, 0.2, 0.42);
        vec3 col = mix(shallow, deep, depth * 0.92);
        float milk = smoothstep(0.35, 0.75, fbm3(vec3((p - off * 0.04) * 3.5, 5.0)));
        col = mix(col, vec3(0.62, 0.88, 0.98), milk * 0.32);
        // The rune mandala sleeping under the ice.
        vec2 sp = (p - uCenter) / 0.6;
        float ca = cos(uTime * 0.06), sa = sin(uTime * 0.06);
        vec2 sr = vec2(sp.x * ca - sp.y * sa, sp.x * sa + sp.y * ca);
        float sr_ = length(sp);
        float s = sigilPattern(sr, 0.4) * step(sr_, 1.0);
        vec3 mand = mix(vec3(0.2, 0.95, 1.0), vec3(0.62, 0.45, 1.0), smoothstep(0.2, 1.0, sr_));
        float beat = 0.55 + 0.45 * sin(uTime * 0.9 - sr_ * 4.0);
        col += mand * s * (0.5 + 0.5 * beat) * 1.15;
        col += mand * exp(-sr_ * sr_ * 3.0) * 0.12;
        col = mix(col, vec3(0.015, 0.09, 0.17), crack * 0.55);
        col += vec3(0.15, 0.85, 1.0) * crack * (0.18 + exp(-sr_ * sr_ * 1.6) * 0.8 + uWave.w * exp(-length(p - uWave.xy) * 1.1) * max(0.0, 1.0 - age / 3.0) * 1.0);
        // Dusting of snow.
        float dust = smoothstep(0.58, 0.82, fbm3(vec3(p * 5.0, 11.0)) + (vD - 0.7) * 0.6 + uBlizz * 0.25);
        col = mix(col, vec3(0.9, 0.96, 1.0), dust * 0.75);
        // Reflections: sky, aurora and the light sources, mirrored in the ice.
        vec3 R = reflect(-V, N);
        float F = 0.07 + 0.93 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
        vec3 refl = skyAt(R);
        vec3 glint = vec3(0.0);
        vec3 m0 = vec3(uS0.x, 2.0 * uLakeY - uS0.y, uS0.z);
        vec3 m2 = vec3(uS2.x, 2.0 * uLakeY - uS2.y, uS2.z);
        float g0 = max(dot(normalize(m0 - vP), R), 0.0);
        float g2 = max(dot(normalize(m2 - vP), R), 0.0);
        glint += vec3(0.5, 0.95, 1.0) * uS0.w * (pow(g0, 70.0) * 0.8 + pow(g0, 1200.0) * 3.0);
        glint += uC2 * uS2.w * (pow(g2, 50.0) * 0.9 + pow(g2, 600.0) * 3.0);
        float keep = 1.0 - dust * 0.75;
        col = mix(col, refl, F * keep * 0.9) + glint * keep;
        // Absolute Zero: hoarfrost races across.
        if (uZero.w > 0.001) {
          float zd = length(p - uZero.xy);
          float inside = smoothstep(uZero.z, uZero.z - 0.45, zd);
          float cr = smoothstep(0.3, 0.6, fbm3(vec3(p * 20.0, 3.0)));
          col = mix(col, vec3(0.82, 0.94, 1.0) * (0.88 + 0.25 * cr), inside * uZero.w * 0.85);
          col += vec3(0.3, 0.9, 1.0) * exp(-pow(abs((zd - uZero.z) * 7.0), 2.0)) * uZero.w * 1.6;
        }
        col += vec3(0.4, 0.9, 1.0) * ringW * 0.45;
        float rim = smoothstep(0.86, 1.0, vD);
        col = mix(col, vec3(0.88, 0.95, 1.0), rim * 0.55);
        float alpha = smoothstep(1.0, 0.93, vD);
        gl_FragColor = vec4(col + uEdge * e * 3.0, alpha);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  mesh.userData.uniforms = uniforms;
  return mesh;
}

// ── Frozen waterfall ────────────────────────────────────────────────────────
export function buildWaterfall(realm) {
  const { U } = realm;
  const NS = 70, NA = 9;
  const pos = [], uv = [], idx = [];
  const path = (s) => [lerp(-1.5, -1.36, s) + Math.sin(s * 5) * 0.03, lerp(-1.12, -0.02, s)];
  const topY = groundY(path(0)[0], path(0)[1]);
  for (let i = 0; i <= NS; i++) {
    const s = i / NS;
    const [px, pz] = path(s);
    const wd = lerp(0.2, 0.3, Math.sin(s * 3.1)) + 0.14 * s * s;
    for (let j = 0; j <= NA; j++) {
      const a = j / NA;
      const x = px + (a - 0.5) * wd;
      const bulge = Math.sin(a * Math.PI) * 0.04 * (1 - s * 0.3);
      pos.push(x, groundY(x, pz) + 0.026 + bulge, pz);
      uv.push(s, a);
    }
  }
  for (let i = 0; i < NS; i++) {
    for (let j = 0; j < NA; j++) {
      const a = i * (NA + 1) + j, b = a + NA + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = fxMaterial(U, {
    transparent: true,
    side: THREE.DoubleSide,
    uniforms: { uZero: realm.FX.uZero },
    vertex: `
      varying vec2 vUv; varying vec3 vP;
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
    `,
    fragment: `
      varying vec2 vUv; varying vec3 vP; uniform vec4 uZero;
      void main(){
        float e = lgRevealEdge(vP);
        float edgeN = vnoise(vec3(vUv.x * 14.0, vUv.y * 5.0, 2.0));
        float across = abs(vUv.y - 0.5) * 2.0;
        if (across + (edgeN - 0.5) * 0.45 > 0.98) discard;
        float st = fbm3(vec3(vUv.y * 24.0, vUv.x * 2.4, 3.0));
        float st2 = vnoise(vec3(vUv.y * 60.0, vUv.x * 5.0, 7.0));
        vec3 n = normalize(cross(dFdx(vP), dFdy(vP)));
        float lit = 0.55 + 0.45 * dot(n, normalize(vec3(-0.5, 0.8, 0.45)));
        vec3 deep = vec3(0.1, 0.45, 0.78);
        vec3 pale = vec3(0.86, 0.97, 1.0);
        vec3 col = mix(deep, pale, smoothstep(0.35, 0.78, st * 0.8 + st2 * 0.25));
        // Frozen ripple bands where the water paused mid-fall.
        float bands = pow(0.5 + 0.5 * sin(vUv.x * 55.0 + st * 8.0), 8.0);
        col += vec3(0.5, 0.85, 1.0) * bands * 0.35;
        col *= lit;
        vec3 V = normalize(cameraPosition - vP);
        float fres = pow(1.0 - clamp(abs(dot(n, V)), 0.0, 1.0), 3.0);
        col += vec3(0.3, 0.8, 1.0) * fres * 0.8;
        float glint = pow(abs(max(0.0, vnoise(vec3(vP * 55.0)) - 0.78) * 4.5), 2.0) * (0.5 + 0.5 * sin(uTime * 3.0 + vP.x * 40.0));
        col += vec3(0.8, 1.0, 1.0) * glint * 1.4;
        col += vec3(0.2, 0.75, 1.0) * smoothstep(0.78, 1.0, vUv.x) * 0.4;
        gl_FragColor = vec4(col + uEdge * e * 3.0, 0.93);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 3;
  mesh.receiveShadow = false;

  // Icicle fringe at the lip and a crystalline pile at the foot.
  const m = new Mesher();
  const r = rng(808);
  for (let i = 0; i < 16; i++) {
    const s = 0.04 + r() * 0.12;
    const [px, pz] = path(s);
    const x = px + (r() - 0.5) * 0.26;
    const z = pz + (r() - 0.5) * 0.06;
    const y = groundY(x, z) + 0.05;
    const l = 0.08 + r() * 0.2;
    const wd = 0.012 + r() * 0.01;
    const tip = [x, y - l, z + 0.02];
    const A = [x - wd, y, z], B = [x + wd, y, z + wd], C = [x, y, z - wd];
    for (const [a, b] of [[A, B], [B, C], [C, A]]) m.tri(a, b, tip, ['#f0fbff', '#f0fbff', '#6fd8ff'], [0.2, 0.2, 0.9]);
  }
  const [bx, bz] = path(1);
  cluster(m, { at: [bx, groundY(bx, bz), bz], count: 9, spread: 0.2, hMin: 0.16, hMax: 0.5, rMin: 0.025, rMax: 0.06, lean: 1.0, seed: 21, tint: 0.1, glow: 0.7 });
  const [mx, mz] = path(0.72);
  cluster(m, { at: [mx + 0.12, groundY(mx + 0.12, mz), mz], count: 4, spread: 0.08, hMin: 0.1, hMax: 0.26, rMin: 0.02, rMax: 0.04, lean: 0.8, seed: 22, tint: 0.4, glow: 0.7 });
  const pile = new THREE.Mesh(m.build(), realm.mats.ice);
  pile.castShadow = true;
  pile.renderOrder = 3;
  const g = new THREE.Group();
  g.add(mesh, pile);
  g.userData.top = [path(0)[0], topY, path(0)[1]];
  g.userData.foot = [bx, groundY(bx, bz), bz];
  return g;
}

// ── Aurora borealis ─────────────────────────────────────────────────────────
export function buildAurora(realm) {
  const group = new THREE.Group();
  const defs = [
    { z: -2.2, y: 1.55, h: 2.0, ph: 0.0, a: 0.7, hue: 0.0, x0: -3.6, x1: 3.6 },
    { z: -1.95, y: 1.9, h: 1.9, ph: 2.1, a: 0.55, hue: 0.45, x0: -3.2, x1: 3.9 },
    { z: -2.65, y: 1.35, h: 2.4, ph: 4.3, a: 0.5, hue: 0.9, x0: -3.9, x1: 3.3 },
  ];
  for (const d of defs) {
    const NX = 160, NY = 14;
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= NY; j++) {
      for (let i = 0; i <= NX; i++) {
        const t = i / NX, v = j / NY;
        const x = lerp(d.x0, d.x1, t);
        const z = d.z + 0.5 * Math.sin(t * 3.1 + d.ph) + 0.22 * Math.sin(t * 7.3 + d.ph * 2);
        const y = d.y + 0.22 * Math.sin(t * 5.0 + d.ph) + v * d.h;
        pos.push(x, y, z);
        uv.push(t, v);
      }
    }
    for (let j = 0; j < NY; j++) {
      for (let i = 0; i < NX; i++) {
        const a = j * (NX + 1) + i, b = a + NX + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const mat = fxMaterial(realm.U, {
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uPhase: { value: d.ph }, uHue: { value: d.hue }, uStrength: { value: d.a }, uAurora: realm.FX.uAurora, uBlizz: realm.FX.uBlizz },
      vertex: `
        varying vec2 vUv; varying vec3 vP; uniform float uPhase;
        void main(){
          vUv = uv;
          vec3 p = position;
          p.z += sin(uv.x * 9.0 + uTime * 0.35 + uPhase + uv.y * 2.4) * 0.14 * uv.y;
          p.y += sin(uv.x * 5.0 - uTime * 0.25 + uPhase) * 0.06 * uv.y;
          vec4 w = modelMatrix * vec4(p, 1.0);
          vP = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragment: `
        varying vec2 vUv; varying vec3 vP; uniform float uPhase, uHue, uStrength, uAurora, uBlizz;
        void main(){
          float e = lgRevealEdge(vP + vec3(0.0, -1.2, 0.0));
          float t = uTime * 0.12;
          float sway = vnoise(vec3(vUv.x * 4.0, uPhase, t)) * 2.0;
          float rays = fbm3(vec3(vUv.x * 26.0 + sway, vUv.y * 0.7, t * 1.7 + uPhase));
          float rays2 = vnoise(vec3(vUv.x * 70.0, vUv.y * 1.4, t * 2.5));
          float body = fbm3(vec3(vUv.x * 5.0 + t, vUv.y * 1.6, uPhase));
          float prof = pow(1.0 - vUv.y, 1.5) * smoothstep(0.0, 0.07, vUv.y);
          float hem = exp(-vUv.y * 28.0) * 1.4;
          float a = (prof * (0.18 + 0.95 * rays) * (0.5 + 0.7 * rays2) + hem * 0.55) * (0.35 + 1.05 * body);
          a *= smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
          float shift = uHue + vUv.y * 0.55 + body * 0.2;
          vec3 g = vec3(0.12, 1.0, 0.58);
          vec3 c = vec3(0.1, 0.78, 1.0);
          vec3 v = vec3(0.58, 0.32, 1.0);
          vec3 pk = vec3(1.0, 0.35, 0.8);
          vec3 col = mix(g, c, smoothstep(0.0, 0.5, shift));
          col = mix(col, v, smoothstep(0.45, 0.95, shift));
          col = mix(col, pk, smoothstep(1.1, 1.5, shift) * 0.6);
          float flick = 1.0 - uBlizz * 0.55 * (0.5 + 0.5 * sin(uTime * 5.0 + vUv.x * 30.0));
          float k = a * uStrength * uAurora * flick * 1.15;
          gl_FragColor = vec4(col * k * 1.5 + uEdge * e, k * 0.9);
        }
      `,
    });
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 1;
    m.frustumCulled = false;
    group.add(m);
  }
  return group;
}

// ── Mist ────────────────────────────────────────────────────────────────────
export function buildMist(realm) {
  const group = new THREE.Group();
  const make = (y, size, alpha, tone) => {
    const geo = new THREE.PlaneGeometry(size[0], size[1], 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = fxMaterial(realm.U, {
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uAlpha: { value: alpha }, uTone: { value: new THREE.Color(tone) }, uBlizz: realm.FX.uBlizz, uZero: realm.FX.uZero },
      vertex: 'varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragment: `
        varying vec2 vUv; varying vec3 vP; uniform float uAlpha, uBlizz; uniform vec3 uTone; uniform vec4 uZero;
        void main(){
          float e = lgRevealEdge(vP);
          vec2 q = (vUv - 0.5) * 2.0;
          float edge = smoothstep(1.0, 0.55, length(q * vec2(0.92, 1.0)));
          float t = uTime * 0.05;
          vec2 w = vec2(fbm3(vec3(vP.xz * 1.1, t)), fbm3(vec3(vP.xz * 1.1 + 5.0, t)));
          float n = fbm3(vec3(vP.xz * 1.5 + w * 1.6 + vec2(t * 2.0, 0.0), t * 2.0));
          float a = smoothstep(0.38, 0.8, n) * edge * (uAlpha + uBlizz * 0.25) * (1.0 - uZero.w * 0.7);
          gl_FragColor = vec4(uTone * (0.9 + 0.3 * n) + uEdge * e, a);
        }
      `,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    m.renderOrder = 4;
    group.add(m);
  };
  make(LAKE.y + 0.1, [4.6, 2.9], 0.34, '#bfe6f8');
  make(0.98, [5.2, 3.4], 0.2, '#d6ecfb');
  make(1.55, [5.0, 3.0], 0.1, '#a9c4ff');
  return group;
}

// ── Snow, sparkle ───────────────────────────────────────────────────────────
export function buildSnow(realm) {
  const snow = particles(realm.U, {
    count: 1700, shape: 'glow', seed: 11, order: 11,
    motion: `
      void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
        float t = uTime;
        float spd = 0.07 + s.z * 0.1;
        float ph = fract(s.y - t * spd);
        float y = mix(0.62, 3.7, ph);
        float x = mix(-3.0, 3.0, fract(s.x + t * (0.012 + s.w * 0.02)));
        float z = mix(-2.0, 2.0, fract(s.w * 7.31 + s.z * 3.7));
        x += sin(t * 0.8 + s.z * 30.0) * 0.07;
        z += cos(t * 0.6 + s.x * 40.0) * 0.06;
        p = vec3(x, y, z);
        size = 0.016 + 0.024 * s.z * s.z + 0.006 * s.w;
        float fade = smoothstep(0.0, 0.06, ph) * smoothstep(1.0, 0.9, ph);
        col = vec4(vec3(0.82, 0.94, 1.0) * 1.1, (0.35 + 0.5 * s.w) * fade);
      }
    `,
  });
  const sparkle = particles(realm.U, {
    count: 150, shape: 'star', seed: 23, order: 12,
    motion: `
      void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
        float t = uTime;
        p = vec3(mix(-2.6, 2.6, s.x), mix(0.8, 2.4, s.y), mix(-1.5, 1.6, s.z));
        p.y += sin(t * 0.3 + s.w * 20.0) * 0.08;
        float tw = pow(0.5 + 0.5 * sin(t * (1.0 + s.w * 2.5) + s.x * 50.0), 5.0);
        size = (0.05 + 0.08 * s.w) * tw;
        vec3 c = mix(vec3(0.6, 0.95, 1.0), vec3(0.85, 0.7, 1.0), step(0.75, s.y));
        col = vec4(c * 1.4, 0.9);
        rot = t * 0.2 + s.z * 6.0;
      }
    `,
  });
  const g = new THREE.Group();
  g.add(snow, sparkle);
  return g;
}

// ── Floating ice islands ────────────────────────────────────────────────────
export const ISLANDS = [
  { x: -1.15, y: 2.2, z: 0.85, R: 0.33, seed: 1 },
  { x: -2.15, y: 2.6, z: -0.25, R: 0.25, seed: 2 },
  { x: -0.35, y: 2.95, z: -0.85, R: 0.3, seed: 3 },
  { x: 2.3, y: 2.35, z: 0.35, R: 0.27, seed: 4 },
  { x: 0.05, y: 1.9, z: 1.3, R: 0.2, seed: 5 },
  { x: 2.05, y: 3.1, z: -0.55, R: 0.2, seed: 6 },
];

export function buildIslands(realm) {
  const out = [];
  const r = rng(404);
  for (const d of ISLANDS) {
    const m = new Mesher();
    const R = d.R;
    const sides = 11;
    const rot = r() * 2;
    const jit = () => 0.82 + r() * 0.3;
    const rim = ringPts(0, 0, 0, R, sides, rot, jit);
    const top = ringPts(0, 0.045 * R * 6, 0, R * 0.82, sides, rot + 0.1, jit);
    const mid = ringPts(0, -0.2 * R, 0, R * 0.86, sides, rot, jit);
    const low = ringPts(0, -0.55 * R, 0, R * 0.52, sides, rot + 0.3, jit);
    const tip = ringPts(0, -1.05 * R, 0, R * 0.18, sides, rot, () => 1);
    const apexTop = [0, 0.08 * R * 4, 0];
    crown(m, top, apexTop, '#f2f8ff', '#ffffff');
    band(m, rim, top, '#cfe3f6', '#f2f8ff');
    band(m, mid, rim, '#587099', '#9db8dc', 0.06, 0.1);
    band(m, low, mid, '#33466d', '#587099', 0.1, 0.06);
    band(m, tip, low, '#8fe8ff', '#33466d', 0.9, 0.12);
    crown(m, tip, [0, -1.25 * R, 0], '#d8fbff', '#ffffff', 0.9, 1.4);
    // Crystal crown on top and hanging spikes below.
    cluster(m, { at: [R * 0.1, 0.06 * R * 4, 0], count: 6, spread: R * 0.4, hMin: R * 0.35, hMax: R * 1.1, rMin: R * 0.06, rMax: R * 0.14, lean: 0.7, seed: d.seed * 7, tint: 0.3, glow: 0.7 });
    for (let k = 0; k < 4; k++) {
      const a = r() * TAU, dd = R * (0.15 + r() * 0.45);
      cluster(m, { at: [Math.cos(a) * dd, -0.45 * R, Math.sin(a) * dd], count: 1, hMin: R * (0.4 + r() * 0.5), hMax: R * 0.9, rMin: R * 0.05, rMax: R * 0.09, lean: 0, seed: d.seed * 11 + k, tint: 0.5, glow: 1.0, bias: [0, -2.6, 0] });
    }
    const mesh = new THREE.Mesh(m.build(), realm.mats.ice);
    mesh.castShadow = true;
    mesh.renderOrder = 3;
    const group = new THREE.Group();
    group.add(mesh);
    // Runes in the underside.
    const runes = runeField(realm.U, realm.atlas, [
      { p: [0, -0.62 * R, 0], n: [0, -1, 0], s: R * 1.3, g: d.seed * 3, ph: d.seed * 0.17, rot: d.seed },
      { p: [R * 0.9, -0.1 * R, 0], n: [1, -0.2, 0], s: R * 0.55, g: d.seed * 5 + 1, ph: 0.5, rot: Math.PI / 2 },
      { p: [-R * 0.88, -0.12 * R, R * 0.2], n: [-1, -0.2, 0.2], s: R * 0.5, g: d.seed * 5 + 2, ph: 0.2, rot: Math.PI / 2 },
    ], { boost: 1.8, color: '#7fe8ff' });
    group.add(runes);
    group.position.set(d.x, d.y, d.z);
    realm.group.add(group);
    realm.pieces.push({ object: group, delay: 0.5 + d.seed * 0.06, scale: group.scale.clone() });
    out.push({ group, base: new THREE.Vector3(d.x, d.y, d.z), phase: d.seed * 1.7, R, runes });
  }
  return out;
}

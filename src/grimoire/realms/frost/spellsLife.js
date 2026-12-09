// Crystal Bloom.
import * as THREE from 'three';
import { particles } from '../../core/particles.js';
import { NOISE } from '../../core/glsl.js';
import { rng, smooth, lerp, TAU } from '../../core/math.js';
import { Mesher, crystal, frostMaterial } from './common.js';
import { clamp01, outBack, outCubic } from './fx.js';

// ── Crystal Bloom ───────────────────────────────────────────────────────────
const _v = new THREE.Vector3();
const _e = new THREE.Euler();
const _mx = new THREE.Matrix4();

/** Faceted petal surface lofted from base (u=0) to tip (u=1). */
function petalInto(m, { L, W, bend, cup, theta = 0, phi = 0, offset = [0, 0, 0], palette }) {
  const NU = 7, NV = 4;
  _mx.makeRotationFromEuler(_e.set(theta, phi, 0, 'YXZ'));
  const pt = (iu, iv) => {
    const u = iu / NU, v = (iv / NV) * 2 - 1;
    const w = W * Math.sin(Math.PI * Math.pow(u, 0.72)) * (1 - 0.1 * u);
    _v.set(v * w * 0.5, L * u, L * bend * u * u + cup * w * 0.5 * v * v);
    _v.applyMatrix4(_mx);
    return [_v.x + offset[0], _v.y + offset[1], _v.z + offset[2]];
  };
  const colAt = (u, v) => {
    const c = new THREE.Color(palette[0]).lerp(new THREE.Color(palette[1]), smooth(0.05, 0.5, u)).lerp(new THREE.Color(palette[2]), smooth(0.5, 1.0, u));
    return c.lerp(new THREE.Color('#ffffff'), 0.25 * Math.exp(-v * v * 6) * u);
  };
  const gAt = (u, v) => 0.08 + 0.4 * u * u + 0.2 * Math.exp(-v * v * 9) * (0.3 + u);
  for (let iu = 0; iu < NU; iu++) {
    for (let iv = 0; iv < NV; iv++) {
      const u0 = iu / NU, u1 = (iu + 1) / NU, v0 = (iv / NV) * 2 - 1, v1 = ((iv + 1) / NV) * 2 - 1;
      m.quad(pt(iu, iv), pt(iu, iv + 1), pt(iu + 1, iv + 1), pt(iu + 1, iv), [colAt(u0, v0), colAt(u0, v1), colAt(u1, v1), colAt(u1, v0)], [gAt(u0, v0), gAt(u0, v1), gAt(u1, v1), gAt(u1, v0)]);
    }
  }
}

const FERN = /* glsl */ `
  uniform float uGrow, uAlpha, uTime; varying vec2 vUv;
  ${NOISE}
  void main(){
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0 || uAlpha < 0.002) discard;
    float ang = atan(p.y, p.x);
    float sector = 6.2831853 / 8.0;
    float aa = mod(ang + sector * 0.5, sector) - sector * 0.5;
    vec2 b = vec2(cos(aa), sin(aa)) * r;
    float edge = (vnoise(vec3(ang * 5.0, 0.0, 2.0)) - 0.5) * 0.18;
    float reach = uGrow * (0.9 + edge);
    float taper = smoothstep(0.55 * (1.0 - b.x * 0.9), 0.0, abs(b.y));
    float stem = smoothstep(0.014, 0.0, abs(b.y)) * smoothstep(0.02, 0.1, b.x);
    float br = 0.0;
    for (int k = 0; k < 2; k++) {
      float sg = k == 0 ? 1.0 : -1.0;
      float f = abs(fract((b.x + sg * b.y * 0.9) * 11.0) - 0.5);
      br = max(br, smoothstep(0.0, 0.1, f - 0.4) * taper * step(0.0, b.y * sg));
      float f2 = abs(fract((b.x + sg * b.y * 0.9) * 32.0) - 0.5);
      br = max(br, smoothstep(0.0, 0.14, f2 - 0.36) * taper * 0.4 * step(0.0, b.y * sg) * smoothstep(0.02, 0.2, abs(b.y)));
    }
    float ice = clamp(stem + br * 0.85, 0.0, 1.0) * smoothstep(0.03, 0.3, r) * smoothstep(reach, reach - 0.14, r);
    float frostDisk = smoothstep(reach, reach * 0.4, r) * (0.18 + 0.3 * vnoise(vec3(p * 22.0, 4.0))) * smoothstep(0.0, 0.2, uGrow);
    float tip = exp(-pow(abs((r - reach) * 14.0), 2.0)) * 0.7 * step(uGrow, 0.995);
    vec3 col = mix(vec3(0.45, 0.95, 1.0), vec3(0.8, 0.65, 1.0), smoothstep(0.2, 0.95, r));
    float tw = 0.7 + 0.3 * sin(uTime * 3.0 + r * 18.0 + ang * 3.0);
    float a = (ice * tw + frostDisk + tip) * uAlpha * smoothstep(1.0, 0.82, r);
    gl_FragColor = vec4(col * a * 1.5 + vec3(0.9, 0.97, 1.0) * ice * 0.35 * uAlpha, a);
  }
`;

export class CrystalBloom {
  constructor(realm) {
    this.realm = realm;
    this.group = new THREE.Group();
    this.active = false;
    this.age = 0;
    this.pt = new THREE.Vector3();
    this.mat = frostMaterial(realm.UR, realm.FX, {
      vertexColors: true, roughness: 0.2, metalness: 0.05, envMap: realm.env, envMapIntensity: 0.45, rim: 0.7, mottle: 0.06, mottleScale: 9, ao: 0,
      glow: '#c4b4ff', glitter: 0.6, side: THREE.DoubleSide, transparent: true, opacity: 0.88,
    });
    this.flower = new THREE.Group();
    this.rings = [];
    const rings = [
      { n: 9, L: 0.7, W: 0.3, bend: 0.5, cup: 0.35, open: 1.2, closed: -0.42, start: 0, pal: ['#6a54dc', '#4fc8f2', '#f4e8ff'], y: 0 },
      { n: 8, L: 0.56, W: 0.26, bend: 0.4, cup: 0.45, open: 0.88, closed: -0.34, start: 0.28, pal: ['#7a5ee8', '#58d4f6', '#ffeaff'], y: 0.03 },
      { n: 6, L: 0.4, W: 0.22, bend: 0.3, cup: 0.5, open: 0.5, closed: -0.2, start: 0.55, pal: ['#8a6cf0', '#7fe6ff', '#ffffff'], y: 0.06 },
    ];
    rings.forEach((rg, ri) => {
      const m = new Mesher();
      petalInto(m, { L: rg.L, W: rg.W, bend: rg.bend, cup: rg.cup, palette: rg.pal });
      const geo = m.build();
      const petals = [];
      for (let i = 0; i < rg.n; i++) {
        const holder = new THREE.Group();
        holder.rotation.y = (i / rg.n) * TAU + ri * 0.4;
        holder.position.y = rg.y;
        const mesh = new THREE.Mesh(geo, this.mat);
        mesh.castShadow = false;
        mesh.renderOrder = 6;
        holder.add(mesh);
        this.flower.add(holder);
        petals.push({ mesh, holder, jitter: Math.sin(i * 12.9 + ri) * 0.5 });
      }
      this.rings.push({ ...rg, petals });
    });
    // Sepals hanging below, tinted teal.
    const sm = new Mesher();
    petalInto(sm, { L: 0.34, W: 0.16, bend: 0.5, cup: 0.2, palette: ['#2b6f9e', '#4fb6d8', '#bff4ff'] });
    const sg = sm.build();
    for (let i = 0; i < 7; i++) {
      const h = new THREE.Group();
      h.rotation.y = (i / 7) * TAU + 0.2;
      const mm = new THREE.Mesh(sg, this.mat);
      mm.rotation.x = 1.75;
      h.add(mm);
      this.flower.add(h);
    }
    // Stamens with burning tips and a pistil.
    const st = new Mesher();
    const r = rng(77);
    for (let i = 0; i < 16; i++) {
      const a = r() * TAU, k = 0.05 + r() * 0.14;
      crystal(st, { base: [Math.cos(a) * k, 0.02, Math.sin(a) * k], dir: [Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35], h: 0.3 + r() * 0.2, r: 0.011, sides: 4, seed: i + 3, tint: 0.6, glow: 0.7, tipGlow: 1.3, skew: 0.05 });
    }
    crystal(st, { base: [0, 0, 0], dir: [0, 1, 0], h: 0.62, r: 0.045, sides: 6, seed: 91, tint: 0.3, glow: 0.6, tipGlow: 1.0 });
    this.stamens = new THREE.Mesh(st.build(), this.mat);
    this.flower.add(this.stamens);
    this.flower.scale.setScalar(0.0001);
    this.flowerHolder = new THREE.Group();
    this.flowerHolder.add(this.flower);

    // Little blooms scattered around.
    const mm = new Mesher();
    for (let i = 0; i < 6; i++) petalInto(mm, { L: 0.5, W: 0.24, bend: 0.4, cup: 0.4, theta: 0.95, phi: (i / 6) * TAU, palette: ['#6a54dc', '#58d0f4', '#f4e8ff'] });
    for (let i = 0; i < 5; i++) petalInto(mm, { L: 0.34, W: 0.2, bend: 0.3, cup: 0.5, theta: 0.5, phi: (i / 5) * TAU + 0.3, offset: [0, 0.03, 0], palette: ['#8a6cf0', '#7fe6ff', '#ffffff'] });
    crystal(mm, { base: [0, 0, 0], dir: [0, 1, 0], h: 0.3, r: 0.03, sides: 5, seed: 17, glow: 0.7, tipGlow: 1.2 });
    const miniGeo = mm.build();
    this.minis = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + r() * 0.5, d = 1.05 + r() * 0.75;
      const mesh = new THREE.Mesh(miniGeo, this.mat);
      mesh.scale.setScalar(0.0001);
      mesh.renderOrder = 6;
      this.flowerHolder.add(mesh);
      this.minis.push({ mesh, a, d, s: 0.3 + r() * 0.22, delay: 1.0 + i * 0.13 + r() * 0.2 });
    }
    this.fern = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 4.0), new THREE.ShaderMaterial({
      uniforms: { uGrow: { value: 0 }, uAlpha: { value: 0 }, uTime: realm.R },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: FERN,
    }));
    this.fern.geometry.rotateX(-Math.PI / 2);
    this.fern.renderOrder = 6;
    this.fern.frustumCulled = false;
    const PU = { uCenter: { value: this.pt }, uAge: { value: 0 }, uOn: { value: 0 } };
    this.pollen = particles(realm.UR, {
      count: 200, shape: 'glow', seed: 83, order: 14, uniforms: PU,
      motion: `
        uniform vec3 uCenter; uniform float uAge, uOn;
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float ph = fract(s.x + uAge * (0.12 + s.w * 0.1));
          float a = s.z * 6.2831 + uAge * 0.4 * (s.y - 0.5);
          float rad = (0.1 + 1.1 * s.y) * (0.35 + ph * 0.8);
          p = uCenter + vec3(cos(a) * rad, 0.1 + ph * 2.2 + sin(uAge * 1.3 + s.x * 20.0) * 0.04, sin(a) * rad);
          size = (0.025 + 0.05 * s.w) * smoothstep(0.0, 0.1, ph) * smoothstep(1.0, 0.7, ph) * uOn;
          col = vec4(mix(vec3(0.6, 0.95, 1.0), vec3(0.9, 0.7, 1.0), s.y) * 1.7, 0.9);
        }
      `,
    });
    this.PU = PU;
    this.group.add(this.fern, this.flowerHolder, this.pollen);
    this.flowerHolder.visible = false;
    this.fern.visible = false;
  }

  cast(pt) {
    this.pt.copy(pt);
    this.age = 0;
    this.active = true;
    this.flowerHolder.position.copy(pt);
    this.flowerHolder.visible = true;
    this.fern.position.set(pt.x, pt.y + 0.04, pt.z);
    this.fern.visible = true;
    this.mat.opacity = 0.88;
    this.fired = [false, false];
    this.realm.lampFlash(new THREE.Vector3(pt.x, pt.y + 0.5, pt.z), '#a98cff', 0.8);
  }

  update(dt) {
    if (!this.active) return;
    this.age += dt;
    const a = this.age;
    const { realm } = this;
    const close = smooth(7.0, 8.3, a);
    const fu = this.fern.material.uniforms;
    fu.uGrow.value = outCubic(clamp01(a / 3.0));
    fu.uAlpha.value = smooth(0, 0.4, a) * (1 - smooth(7.4, 9.2, a));
    const grow = outBack(clamp01((a - 0.25) / 1.0), 1.3) * (1 - close * 0.85);
    this.flower.scale.setScalar(Math.max(0.0001, grow * 1.45));
    this.flower.rotation.y = a * 0.12 + (1 - clamp01(a / 2.5)) * 0.8;
    for (const rg of this.rings) {
      const o = clamp01((a - 1.2 - rg.start) / 1.5) * (1 - close);
      const e = outBack(o, 1.1);
      const breathe = Math.sin(a * 1.4 + rg.start * 4) * 0.03 * o;
      for (const p of rg.petals) {
        p.mesh.rotation.x = lerp(rg.closed, rg.open, e) + breathe + p.jitter * 0.06 * o;
        p.mesh.rotation.z = Math.sin(a * 2.2 + p.jitter * 9) * 0.02 * o;
      }
    }
    const so = outBack(clamp01((a - 2.0) / 1.1), 1.2) * (1 - close);
    this.stamens.scale.set(0.5 + 0.5 * so, Math.max(0.05, so), 0.5 + 0.5 * so);
    for (const m of this.minis) {
      const g = outBack(clamp01((a - m.delay) / 1.0), 1.4) * (1 - close);
      m.mesh.scale.setScalar(Math.max(0.0001, m.s * g * 1.3));
      m.mesh.position.set(Math.cos(m.a) * m.d, realm.surfaceY(this.pt.x + Math.cos(m.a) * m.d, this.pt.z + Math.sin(m.a) * m.d) - this.pt.y, Math.sin(m.a) * m.d);
      m.mesh.rotation.y = m.a * 2 + a * 0.15;
    }
    if (close > 0.6) this.mat.opacity = 0.88 * (1 - smooth(0.6, 1, close));
    this.PU.uAge.value = a;
    this.PU.uOn.value = smooth(0.6, 1.8, a) * (1 - smooth(7.2, 8.6, a));
    const glow = Math.sin(clamp01((a - 1.2) / 6.5) * Math.PI);
    realm.lampFlash(new THREE.Vector3(this.pt.x, this.pt.y + 0.7, this.pt.z), '#b49cff', 0.2 + 0.4 * glow);
    realm.lens(0.18 * glow);
    if (a > 1.8 && !this.fired[0]) {
      this.fired[0] = true;
      realm.ping(this.pt.x, this.pt.z, 1.2);
      realm.kick(this.pt, 0.6);
      realm.runes.userData.uniforms.uFlare.value = 1.0;
      realm.ctx.shake(0.02, 0.6);
    }
    if (a > 7.2 && !this.fired[1]) {
      this.fired[1] = true;
      const c = new THREE.Vector3(this.pt.x, this.pt.y + 0.5, this.pt.z);
      realm.sparkBurst.fire(c, 1.3);
      realm.sparkBurst.fire(c, 0.8);
    }
    if (a > 9.4) {
      this.active = false;
      this.flowerHolder.visible = false;
      this.fern.visible = false;
      this.PU.uOn.value = 0;
      realm.lens(0);
    }
  }
}

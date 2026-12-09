// Glacial Eruption and Frozen Meteor.
import * as THREE from 'three';
import { burst, particles } from '../../core/particles.js';
import { NOISE } from '../../core/glsl.js';
import { rng, smooth, noise3, TAU } from '../../core/math.js';
import { Mesher, crystal, sigilDecal } from './common.js';
import { shockRing, shardField, crackDecal, clamp01, outBack, outCubic, inCubic } from './fx.js';

const unitSpire = (seed, r = 0.1) => {
  const m = new Mesher();
  crystal(m, { base: [0, -0.06, 0], dir: [0, 1, 0], h: 1, r, sides: 6, seed, glow: 0.62, tipGlow: 0.35, tint: (seed % 4) * 0.22, skew: 0.18, twist: 0.2 });
  return m.build();
};

const PLUME = `
  void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
    float age = uTime - uStart;
    float k = age / 2.7;
    float ang = s.x * 6.2831;
    float rr = 0.25 + s.y * 0.9;
    vec3 v = vec3(cos(ang) * rr, 0.5 + s.z * 1.7, sin(ang) * rr) * uPower;
    float d = (1.0 - exp(-age * 2.2)) / 2.2;
    p = uOrigin + v * d + vec3(0.0, -0.08 * age * age, 0.0);
    size = (0.1 + 0.26 * s.w) * (0.35 + k * 1.7) * step(0.0, age) * step(k, 1.0);
    col = vec4(mix(vec3(0.95, 0.99, 1.0), vec3(0.5, 0.82, 1.0), k), (1.0 - k) * 0.62 * smoothstep(0.0, 0.05, age));
    rot = s.x * 6.0 + age * (s.y - 0.5);
  }
`;

const CHARGE = `
  void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
    float age = uTime - uStart;
    float k = clamp(age / 0.5, 0.0, 1.0);
    float a = s.x * 6.2831 + k * 4.0;
    float R = (0.4 + s.y * 1.1) * (1.0 - k * k);
    p = uOrigin + vec3(cos(a) * R, 0.05 + s.z * 0.5 * (1.0 - k) + k * 0.15, sin(a) * R);
    size = (0.025 + 0.05 * s.w) * step(0.0, age) * step(age, 0.62);
    col = vec4(mix(vec3(0.5, 0.95, 1.0), vec3(0.8, 0.75, 1.0), s.y) * 1.7, sin(clamp(k, 0.0, 1.0) * 3.14159) * 0.9 + 0.1);
    rot = a;
  }
`;

// ── Glacial Eruption ────────────────────────────────────────────────────────
export class GlacialEruption {
  constructor(realm) {
    this.realm = realm;
    this.group = new THREE.Group();
    this.active = false;
    this.geos = [1, 2, 3, 4, 5].map((s) => unitSpire(s * 7, 0.07 + (s % 3) * 0.02));
    this.pool = [0, 1].map((i) => this.make(i));
    this.next = 0;
    this.plume = burst(realm.UR, { count: 110, shape: 'puff', life: 2.8, pool: 3, seed: 31, motion: PLUME, blending: THREE.NormalBlending });
    this.charge = burst(realm.UR, { count: 90, shape: 'glow', life: 0.7, pool: 2, seed: 37, motion: CHARGE });
    this.group.add(this.plume.object, this.charge.object);
  }

  make(i) {
    const { realm } = this;
    const g = new THREE.Group();
    g.visible = false;
    const sigil = sigilDecal(realm.UR, { size: 2.1, seed: 0.3 + i, color: '#7fe8ff', color2: '#b0a0ff' });
    sigil.position.y = 0.03;
    const cracks = crackDecal(2.8);
    cracks.position.y = 0.036;
    const ring = shockRing('#aaf4ff');
    const ring2 = shockRing('#c8b8ff');
    ring.mesh.position.y = ring2.mesh.position.y = 0.05;
    g.add(sigil, cracks, ring.mesh, ring2.mesh);
    const r = rng(40 + i * 5);
    const spires = [];
    const add = (rad, a, h, w, delay) => {
      const mesh = new THREE.Mesh(this.geos[Math.floor(r() * 5)], realm.mats.ice);
      const lean = 0.08 + rad * 0.5 + r() * 0.12;
      mesh.rotation.set(Math.sin(a) * lean, r() * 6, -Math.cos(a) * lean);
      mesh.position.set(Math.cos(a) * rad, 0, Math.sin(a) * rad);
      mesh.scale.set(0.0001, 0.0001, 0.0001);
      mesh.castShadow = true;
      mesh.renderOrder = 4;
      g.add(mesh);
      spires.push({ mesh, h, w, delay: delay + r() * 0.06, rad });
    };
    add(0, 0, 1.45, 1.9, 0);
    for (let k = 0; k < 5; k++) add(0.2, (k / 5) * TAU + 0.3, 0.8 + r() * 0.35, 1.3, 0.06);
    for (let k = 0; k < 8; k++) add(0.46, (k / 8) * TAU + 0.1, 0.42 + r() * 0.34, 1.0, 0.12);
    for (let k = 0; k < 11; k++) add(0.74, (k / 11) * TAU + r(), 0.18 + r() * 0.2, 0.8, 0.2);
    const shards = shardField(realm, 70, { floorFn: (x, z) => realm.surfaceY(x, z) });
    this.group.add(g, shards.mesh);
    return { g, sigil, cracks, ring, ring2, spires, shards, age: 0, on: false, fired: false, pt: new THREE.Vector3() };
  }

  cast(pt) {
    const e = this.pool[this.next++ % this.pool.length];
    e.age = 0;
    e.on = true;
    e.fired = false;
    e.pt.copy(pt);
    e.g.position.copy(pt);
    e.g.visible = true;
    e.cracks.userData.uniforms.uSeed.value = Math.random() * 30;
    this.charge.fire(pt, 1);
    this.realm.lampFlash(new THREE.Vector3(pt.x, pt.y + 0.5, pt.z), '#7fe8ff', 1.0);
    this.active = true;
  }

  update(dt) {
    let any = false;
    for (const e of this.pool) {
      if (!e.on) {
        e.shards.update(dt);
        continue;
      }
      e.age += dt;
      const a = e.age;
      any = true;
      const su = e.sigil.userData.uniforms;
      su.uAlpha.value = smooth(0, 0.3, a) * (1 - smooth(4.2, 5.8, a)) * 0.95;
      su.uGrow.value = outCubic(clamp01(a / 0.55));
      su.uSpin.value = a * 0.7;
      const cu = e.cracks.userData.uniforms;
      cu.uGrow.value = clamp01((a - 0.1) / 0.6);
      cu.uAlpha.value = smooth(0.05, 0.3, a) * (1 - smooth(3.8, 6.0, a));
      cu.uTime.value = a;
      e.cracks.visible = e.sigil.visible = cu.uAlpha.value > 0.003;
      const k1 = clamp01((a - 0.45) / 1.0), k2 = clamp01((a - 0.62) / 1.2);
      e.ring.set(outCubic(k1), (1 - k1) * (a > 0.45 ? 1 : 0) * 0.55, 3.2);
      e.ring2.set(outCubic(k2), (1 - k2) * (a > 0.62 ? 1 : 0) * 0.4, 5.0);
      if (a >= 0.45 && !e.fired) {
        e.fired = true;
        this.plume.fire(e.pt, 1.1);
        e.shards.launch(e.pt, 56, { speed: 1.9, up: 2.2, sz: 0.11, spread: 0.3 });
        this.realm.ctx.shake(0.075, 1.2);
        this.realm.ping(e.pt.x, e.pt.z, 0.8);
        this.realm.kick(e.pt, 1);
        this.realm.lampFlash(new THREE.Vector3(e.pt.x, e.pt.y + 0.6, e.pt.z), '#9ff4ff', 1.0);
        this.realm.runes.userData.uniforms.uFlare.value = 1.4;
      }
      for (const s of e.spires) {
        const up = outBack(clamp01((a - 0.45 - s.delay * 1.4) / 0.5), 2.0);
        const down = inCubic(clamp01((a - 4.1 - s.delay * 2.2 - s.rad * 0.6) / 0.7));
        const pulse = 1 + 0.015 * Math.sin(a * 3 + s.rad * 9);
        const hv = Math.max(0.0001, s.h * up * (1 - down) * pulse);
        s.mesh.scale.set(s.w * (0.3 + 0.7 * Math.min(1, up)) * (1 - down * 0.6), hv, s.w * (0.3 + 0.7 * Math.min(1, up)) * (1 - down * 0.6));
        s.mesh.visible = hv > 0.002;
        if (down > 0.01 && down < 0.2 && !s.broke) {
          s.broke = true;
          e.shards.launch(new THREE.Vector3(e.pt.x + s.mesh.position.x, e.pt.y + s.h * 0.5, e.pt.z + s.mesh.position.z), 2, { speed: 0.8, up: 0.8, sz: 0.07, lifeT: 1.6 });
        }
      }
      e.shards.update(dt);
      if (a > 6.4) {
        e.on = false;
        e.g.visible = false;
        for (const s of e.spires) s.broke = false;
      }
    }
    this.active = any || this.pool.some((p) => p.on);
  }
}

// ── Frozen Meteor ───────────────────────────────────────────────────────────
const FALL = 1.15;

function meteorGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const k = 1 + (noise3(v.x * 2.1 + 4, v.y * 2.1, v.z * 2.1) - 0.5) * 0.7;
    pos.setXYZ(i, v.x * k, v.y * k * 0.9, v.z * k);
  }
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  return ng;
}

export class FrozenMeteor {
  constructor(realm) {
    this.realm = realm;
    this.group = new THREE.Group();
    this.active = false;
    this.age = 99;
    this.pt = new THREE.Vector3();
    this.start = new THREE.Vector3();
    this.head = new THREE.Vector3();
    this.heat = { value: 1 };
    this.body = new THREE.Mesh(meteorGeometry(), new THREE.ShaderMaterial({
      uniforms: { uHeat: this.heat, uTime: realm.R },
      vertexShader: `
        varying vec3 vN; varying vec3 vV; varying vec3 vO;
        void main(){
          vO = position;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vV = -mv.xyz;
          vN = normalMatrix * normal;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uHeat, uTime; varying vec3 vN; varying vec3 vV; varying vec3 vO;
        ${NOISE}
        void main(){
          vec3 N = normalize(vN), V = normalize(vV);
          float fres = pow(abs(1.0 - abs(dot(N, V))), 2.0);
          float n = fbm3(vO * 2.6 + vec3(0.0, uTime * 0.6, 0.0));
          float lit = 0.55 + 0.45 * dot(N, normalize(vec3(-0.4, 0.7, 0.5)));
          vec3 ice = mix(vec3(0.12, 0.4, 0.85), vec3(0.85, 0.98, 1.0), n * 0.7 + fres * 0.5);
          vec3 hot = vec3(0.5, 0.95, 1.0) * (0.4 + n) + vec3(0.7, 0.5, 1.0) * fres * 0.8;
          gl_FragColor = vec4(ice * lit * 0.9 + hot * uHeat * 1.25, 1.0);
        }
      `,
    }));
    this.body.visible = false;
    this.body.renderOrder = 5;
    const U = {
      uS: { value: this.start }, uT: { value: this.pt }, uNow: { value: 0 }, uFall: { value: FALL }, uOn: { value: 0 }, uHead: { value: this.head },
    };
    this.trail = particles(realm.UR, {
      count: 320, shape: 'glow', seed: 51, order: 13, uniforms: U,
      motion: `
        uniform vec3 uS, uT; uniform float uNow, uFall, uOn;
        vec3 pathAt(float tt){ float u = clamp(tt / uFall, 0.0, 1.0); return mix(uS, uT, pow(u, 1.7)); }
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float a = s.x * 0.55;
          float birth = uNow - a;
          vec3 base = pathAt(birth);
          vec3 sp = vec3(s.y - 0.5, s.z - 0.5, s.w - 0.5);
          p = base + sp * (0.03 + s.x * 0.3) + vec3(0.0, s.x * 0.14, 0.0);
          float vis = step(0.0, birth) * step(birth, uFall) * uOn;
          size = (0.035 + 0.16 * s.x) * vis;
          col = vec4(mix(vec3(0.85, 0.98, 1.0), vec3(0.3, 0.62, 1.0), s.x) * 1.4, (1.0 - s.x) * (1.0 - s.x) * 0.6);
        }
      `,
    });
    this.sparks = particles(realm.UR, {
      count: 160, shape: 'streak', seed: 57, order: 13, uniforms: U,
      motion: `
        uniform vec3 uS, uT; uniform float uNow, uFall, uOn;
        vec3 pathAt(float tt){ float u = clamp(tt / uFall, 0.0, 1.0); return mix(uS, uT, pow(u, 1.7)); }
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float a = s.x * 0.35;
          float birth = uNow - a;
          vec3 base = pathAt(birth);
          vec3 sp = normalize(vec3(s.y - 0.5, s.z - 0.5, s.w - 0.5) + 1e-3);
          p = base + sp * a * 0.9;
          vel = sp * 0.5 + normalize(uS - uT) * 0.8;
          float vis = step(0.0, birth) * step(birth, uFall) * uOn;
          size = 0.025 * vis * (1.0 - s.x);
          col = vec4(vec3(0.7, 0.95, 1.0) * 1.8, 0.9);
        }
      `,
    });
    this.halo = particles(realm.UR, {
      count: 2, shape: 'glow', seed: 3, order: 14, uniforms: U,
      motion: `
        uniform vec3 uHead; uniform float uOn, uNow, uFall;
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          p = uHead;
          float on = uOn * step(uNow, uFall);
          if (id < 0.5) { size = 0.8 * on; col = vec4(0.3, 0.7, 1.0, 0.45); }
          else { size = 0.3 * on; col = vec4(0.9, 1.0, 1.0, 0.9); }
        }
      `,
    });
    this.U = U;
    this.ring = shockRing('#b8f6ff');
    this.ring2 = shockRing('#8fb4ff');
    this.ring.mesh.position.y = this.ring2.mesh.position.y = 0.05;
    this.crater = this.makeCrater();
    this.cracks = crackDecal(3.0, '#9ff0ff');
    this.cracks.position.y = 0.04;
    this.shards = shardField(realm, 90, { floorFn: (x, z) => realm.surfaceY(x, z) });
    this.plume = burst(realm.UR, { count: 110, shape: 'puff', life: 2.8, pool: 2, seed: 61, motion: PLUME, blending: THREE.NormalBlending });
    // The crown: a ring of ice thorns thrown up by the impact.
    const crownGeo = unitSpire(23, 0.07);
    const r = rng(8);
    this.thorns = [];
    this.crown = new THREE.Group();
    for (let k = 0; k < 22; k++) {
      const inner = k >= 14;
      const a = ((inner ? k - 14 : k) / (inner ? 8 : 14)) * TAU + (inner ? 0.2 : 0);
      const rad = inner ? 0.24 : 0.42;
      const m = new THREE.Mesh(crownGeo, realm.mats.ice);
      const lean = inner ? 0.25 : 0.55 + r() * 0.2;
      m.position.set(Math.cos(a) * rad, 0, Math.sin(a) * rad);
      m.rotation.set(Math.sin(a) * lean, r() * 6, -Math.cos(a) * lean);
      m.scale.setScalar(0.0001);
      m.renderOrder = 4;
      this.crown.add(m);
      this.thorns.push({ m, h: inner ? 0.28 + r() * 0.2 : 0.4 + r() * 0.35, w: inner ? 1.1 : 1.4, delay: r() * 0.07 });
    }
    this.crown.visible = false;
    this.group.add(this.body, this.trail, this.sparks, this.halo, this.ring.mesh, this.ring2.mesh, this.crater, this.cracks, this.shards.mesh, this.plume.object, this.crown);
  }

  makeCrater() {
    const geo = new THREE.PlaneGeometry(1.8, 1.8);
    geo.rotateX(-Math.PI / 2);
    const uniforms = { uGrow: { value: 0 }, uAlpha: { value: 0 } };
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform float uGrow, uAlpha; varying vec2 vUv;
        ${NOISE}
        void main(){
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0 || uAlpha < 0.002) discard;
          float ang = atan(p.y, p.x);
          float jag = (vnoise(vec3(ang * 4.0, r * 2.0, 1.0)) - 0.5) * 0.16;
          float R = uGrow * 0.55 + jag * uGrow;
          float hole = smoothstep(R, R - 0.1, r);
          float rim = exp(-pow(abs((r - R) * 12.0), 2.0));
          float rays = pow(abs(sin(ang * 13.0 + vnoise(vec3(r * 6.0, ang, 2.0)) * 3.0)), 18.0) * smoothstep(0.95, 0.3, r) * smoothstep(R * 0.7, R + 0.1, r);
          float rime = smoothstep(0.95, 0.6, r) * smoothstep(R, R + 0.2, r) * (0.35 + 0.65 * vnoise(vec3(p * 14.0, 3.0)));
          vec3 col = vec3(0.01, 0.05, 0.13) * hole;
          col += vec3(0.65, 0.9, 1.0) * (rim * 0.9 + rays * 0.45 + rime * 0.5);
          col += vec3(0.2, 0.6, 1.0) * hole * 0.5;
          float a = clamp(hole * 0.88 + rim * 0.8 + rays * 0.4 + rime * 0.5, 0.0, 1.0) * uAlpha;
          gl_FragColor = vec4(col, a);
        }
      `,
    }));
    m.position.y = 0.045;
    m.renderOrder = 5;
    m.visible = false;
    m.userData.uniforms = uniforms;
    return m;
  }

  cast(pt) {
    this.age = 0;
    this.pt.copy(pt);
    this.start.set(pt.x - 1.9, pt.y + 3.2, pt.z - 1.1);
    this.body.visible = true;
    this.body.scale.setScalar(0.17);
    this.heat.value = 1;
    this.fired = false;
    this.U.uOn.value = 1;
    this.crown.position.copy(pt);
    this.crown.visible = false;
    this.cracks.position.set(pt.x, pt.y + 0.04, pt.z);
    this.cracks.userData.uniforms.uSeed.value = Math.random() * 20;
    this.ring.mesh.position.set(pt.x, pt.y + 0.05, pt.z);
    this.ring2.mesh.position.set(pt.x, pt.y + 0.05, pt.z);
    this.crater.position.set(pt.x, pt.y + 0.045, pt.z);
    this.active = true;
  }

  update(dt) {
    this.shards.update(dt);
    if (!this.active) return;
    this.age += dt;
    const a = this.age;
    this.U.uNow.value = a;
    const realm = this.realm;
    if (a < FALL) {
      const u = a / FALL;
      this.head.lerpVectors(this.start, this.pt, Math.pow(u, 1.7));
      this.body.position.copy(this.head);
      this.body.rotation.x += dt * 5;
      this.body.rotation.z += dt * 3;
      realm.lampFlash(this.head, '#9fe8ff', 0.9 + u * 0.8);
    } else {
      if (!this.fired) {
        this.fired = true;
        const pt = this.pt;
        this.ring.set(0, 0.6, 4.2);
        this.plume.fire(pt, 1.6);
        this.shards.launch(pt, 80, { speed: 2.6, up: 2.8, sz: 0.13, spread: 0.2, lifeT: 3 });
        realm.ctx.shake(0.13, 1.5);
        realm.ping(pt.x, pt.z, 1.0);
        realm.kick(pt, 1.4);
        realm.lampFlash(new THREE.Vector3(pt.x, pt.y + 0.5, pt.z), '#d6f8ff', 1.2);
        realm.runes.userData.uniforms.uFlare.value = 1.6;
        this.crown.visible = true;
        this.crater.visible = true;
        this.cracks.visible = true;
        this.body.position.set(pt.x, pt.y + 0.03, pt.z);
        this.body.scale.setScalar(0.2);
      }
      const t = a - FALL;
      const k1 = clamp01(t / 1.0), k2 = clamp01((t - 0.18) / 1.3);
      this.ring.set(outCubic(k1), (1 - k1) * 0.6, 4.4);
      this.ring2.set(outCubic(k2), (1 - k2) * 0.4, 6.4);
      const cu = this.crater.userData.uniforms;
      cu.uGrow.value = outCubic(clamp01(t / 0.28));
      cu.uAlpha.value = (1 - smooth(5.5, 8.0, t));
      const ku = this.cracks.userData.uniforms;
      ku.uGrow.value = clamp01(t / 0.8);
      ku.uAlpha.value = smooth(0, 0.1, t) * (1 - smooth(3.0, 6.0, t)) * 0.9;
      ku.uTime.value = t;
      for (const th of this.thorns) {
        const up = outBack(clamp01((t - th.delay) / 0.38), 2.2);
        const down = inCubic(clamp01((t - 4.6 - th.delay * 3) / 0.8));
        const h = Math.max(0.0001, th.h * up * (1 - down));
        th.m.scale.set(th.w * Math.min(1, up) * (1 - down * 0.5), h, th.w * Math.min(1, up) * (1 - down * 0.5));
      }
      this.heat.value = 0.2 + 0.8 * Math.exp(-t * 0.8) + 0.08 * Math.sin(a * 5);
      const shrink = 1 - inCubic(clamp01((t - 6.2) / 1.0));
      this.body.scale.setScalar(0.2 * Math.max(0.0001, shrink));
      this.body.rotation.y += dt * 0.05;
      realm.lampFlash(new THREE.Vector3(this.pt.x, this.pt.y + 0.3, this.pt.z), '#8fe8ff', 0.5 * Math.exp(-t * 0.5));
      if (t > 8.2) {
        this.active = false;
        this.body.visible = false;
        this.crown.visible = false;
        this.crater.visible = false;
        this.cracks.visible = false;
        this.ring.set(0, 0, 1);
        this.ring2.set(0, 0, 1);
        this.U.uOn.value = 0;
      }
    }
  }
}

// Absolute Zero and Eternal Blizzard: the two spells that change the whole kingdom.
import * as THREE from 'three';
import { particles } from '../../core/particles.js';
import { NOISE } from '../../core/glsl.js';
import { smooth, TAU, rng } from '../../core/math.js';
import { sigilDecal, VORONOI } from './common.js';
import { shockRing, shardField, clamp01, outCubic } from './fx.js';

const VERT_N = `
  varying vec3 vN; varying vec3 vV; varying vec3 vL;
  void main(){
    vL = position;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vV = -mv.xyz;
    vN = normalMatrix * normal;
    gl_Position = projectionMatrix * mv;
  }
`;

// ── Absolute Zero ───────────────────────────────────────────────────────────
export class AbsoluteZero {
  constructor(realm) {
    this.realm = realm;
    this.group = new THREE.Group();
    this.active = false;
    this.age = 0;
    this.pt = new THREE.Vector3();
    this.rng = rng(5);

    this.orbU = { uPow: { value: 0 }, uTime: realm.R };
    this.orb = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({
      uniforms: this.orbU,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: VERT_N,
      fragmentShader: `
        uniform float uPow, uTime; varying vec3 vN; varying vec3 vV; varying vec3 vL;
        ${NOISE}
        void main(){
          vec3 N = normalize(vN), V = normalize(vV);
          float f = pow(1.0 - abs(dot(N, V)), 1.6);
          float n = fbm3(vL * 3.0 + uTime * 0.9);
          vec3 c = mix(vec3(0.3, 0.85, 1.0), vec3(1.0), pow(1.0 - f, 3.0));
          float a = (0.35 + f * 0.9 + n * 0.5) * uPow;
          gl_FragColor = vec4(c * a * 1.9, a);
        }
      `,
    }));
    this.orb.renderOrder = 15;
    this.orb.visible = false;

    this.domeU = { uAlpha: { value: 0 }, uBreak: { value: 0 }, uTime: realm.R };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 72, 28, 0, TAU, 0, Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: this.domeU,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: VERT_N,
      fragmentShader: `
        uniform float uAlpha, uBreak, uTime; varying vec3 vN; varying vec3 vV; varying vec3 vL;
        ${NOISE}
        ${VORONOI}
        void main(){
          vec3 d = normalize(vL);
          vec2 sp = d.xz / (1.0 + d.y + 0.15);
          vec2 vo = voronoi2(sp * 3.2);
          float edge = smoothstep(0.075, 0.0, vo.y - vo.x);
          float cell = lgHash(vec3(floor(sp * 3.2), 3.0));
          if (cell < uBreak - 0.3 * edge) discard;
          vec3 N = normalize(vN), V = normalize(vV);
          float f = pow(1.0 - abs(dot(N, V)), 2.2);
          float pane = 0.35 + 0.65 * vo.x;
          float shimmer = 0.5 + 0.5 * sin(uTime * 2.0 + cell * 30.0);
          float a = (f * 0.7 + edge * 0.7 + pane * 0.06 * (0.6 + shimmer * 0.4) + 0.015) * uAlpha;
          vec3 c = mix(vec3(0.3, 0.88, 1.0), vec3(0.85, 0.95, 1.0), edge + f * 0.4);
          gl_FragColor = vec4(c * a * 1.7, a);
        }
      `,
    }));
    this.dome.renderOrder = 12;
    this.dome.visible = false;

    this.sigil = sigilDecal(realm.UR, { size: 1, seed: 2.2, color: '#c8f6ff', color2: '#7fb0ff' });
    this.sigil.visible = false;
    this.ring = shockRing('#c8f6ff');
    this.ring.mesh.position.y = 0.05;

    const U = { uCenter: { value: this.pt }, uAge: { value: 0 }, uOn: { value: 0 }, uGlit: { value: 0 } };
    this.inflow = particles(realm.UR, {
      count: 260, shape: 'streak', seed: 91, order: 14, uniforms: U,
      motion: `
        uniform vec3 uCenter; uniform float uAge, uOn;
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          vec3 dir = normalize(vec3(s.x - 0.5, (s.y - 0.15) * 0.9, s.z - 0.5) + 1e-3);
          float R0 = 1.3 + s.w * 2.3;
          float ph = fract(uAge * 1.5 + s.w * 3.0 + s.x);
          float R = R0 * (1.0 - ph) * (1.0 - ph);
          p = uCenter + vec3(0.0, 0.9, 0.0) + dir * R;
          vel = -dir * R0 * 0.5 * (1.0 - ph);
          size = (0.025 + 0.03 * s.y) * uOn * step(0.04, ph);
          col = vec4(mix(vec3(0.4, 0.9, 1.0), vec3(1.0), ph) * 1.8, 0.9);
        }
      `,
    });
    this.glitter = particles(realm.UR, {
      count: 300, shape: 'star', seed: 93, order: 14, uniforms: U,
      motion: `
        uniform vec3 uCenter; uniform float uAge, uGlit;
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float r = sqrt(s.x) * 3.0, a = s.y * 6.2831;
          p = uCenter + vec3(cos(a) * r, 0.0, sin(a) * r);
          p.y = 0.85 + s.z * 1.9 + sin(uAge * 0.5 + s.w * 30.0) * 0.04;
          p.x += sin(uAge * 0.3 + s.z * 40.0) * 0.04;
          float tw = pow(0.5 + 0.5 * sin(uAge * (1.5 + s.w * 3.0) + s.x * 80.0), 4.0);
          size = (0.04 + 0.09 * s.w) * tw * uGlit;
          col = vec4(mix(vec3(0.7, 0.95, 1.0), vec3(0.9, 0.85, 1.0), s.y), 0.9) * vec4(1.7, 1.7, 1.7, 1.0);
          rot = uAge * 0.2 + s.x * 6.0;
        }
      `,
    });
    this.U = U;
    this.shards = shardField(realm, 110, { floorFn: (x, z) => realm.surfaceY(x, z), gravity: 3.2 });
    this.group.add(this.orb, this.dome, this.sigil, this.ring.mesh, this.inflow, this.glitter, this.shards.mesh);
  }

  cast(pt) {
    this.pt.copy(pt);
    this.age = 0;
    this.active = true;
    this.thawed = false;
    this.sparked = false;
    this.orb.position.set(pt.x, pt.y + 0.9, pt.z);
    this.dome.position.set(pt.x, pt.y - 0.05, pt.z);
    this.sigil.position.set(pt.x, pt.y + 0.04, pt.z);
    this.ring.mesh.position.set(pt.x, pt.y + 0.05, pt.z);
    for (const o of [this.orb, this.dome, this.sigil]) o.visible = true;
    this.realm.lampFlash(new THREE.Vector3(pt.x, pt.y + 0.9, pt.z), '#bff4ff', 1.0);
  }

  reset() {
    this.finish();
  }

  finish() {
    const { realm } = this;
    this.active = false;
    for (const o of [this.orb, this.dome, this.sigil]) o.visible = false;
    this.ring.set(0, 0, 1);
    this.U.uOn.value = 0;
    this.U.uGlit.value = 0;
    realm.FX.uZero.value.w = 0;
    realm.slow(1);
    realm.lens(0);
  }

  update(dt) {
    this.shards.update(dt);
    if (!this.active) return;
    this.age += dt;
    const a = this.age;
    const { realm, pt } = this;
    const FLASH = 0.95, THAW = 6.3;
    // Anticipation: the world slows as the cold gathers.
    if (!this.thawed) realm.slow(a < 0.3 ? 1 : a < 1.5 ? 0.3 : 0);
    // Orb.
    const charge = clamp01(a / FLASH);
    const orbR = a < FLASH ? 0.04 + 0.12 * charge * charge : 0.16 + 0.6 * clamp01((a - FLASH) / 0.5);
    this.orb.scale.setScalar(orbR);
    this.orbU.uPow.value = a < FLASH ? 0.5 + charge * 1.4 : Math.max(0, 1.9 * (1 - (a - FLASH) / 0.7));
    this.orb.visible = this.orbU.uPow.value > 0.005;
    this.U.uAge.value = a;
    this.U.uOn.value = a < FLASH ? smooth(0, 0.2, a) : Math.max(0, 1 - (a - FLASH) / 0.15);
    // Sigil on the ground, tied to the radius of the frost.
    const R = outCubic(clamp01((a - FLASH) / 1.8)) * 5.6;
    const sg = this.sigil.userData.uniforms;
    const ringSize = Math.max(0.6, Math.min(R * 0.5, 2.2) * 2);
    this.sigil.scale.set(ringSize * 1.0, 1, ringSize * 1.0);
    sg.uAlpha.value = smooth(0.1, 0.7, a) * (1 - smooth(THAW - 0.2, THAW + 1.2, a)) * 0.9;
    sg.uGrow.value = 1;
    sg.uSpin.value = -a * 0.35;
    this.sigil.visible = sg.uAlpha.value > 0.003;
    // Dome of crystalline panes sweeping outward.
    const holdFade = 1 - smooth(THAW - 0.5, THAW, a) * 0.0;
    this.dome.scale.setScalar(Math.max(0.01, R * 0.55 + 0.05));
    this.domeU.uAlpha.value = a < FLASH ? 0 : smooth(FLASH, FLASH + 0.2, a) * (a < 3.3 ? 1 : 0.26 + 0.74 * (1 - smooth(3.3, 4.6, a))) * holdFade * (1 - smooth(THAW + 1.0, THAW + 1.8, a));
    this.domeU.uBreak.value = smooth(THAW, THAW + 1.1, a) * 1.1;
    this.dome.visible = this.domeU.uAlpha.value > 0.003;
    // The frost itself.
    const fx = realm.FX.uZero.value;
    const strength = smooth(FLASH, FLASH + 0.4, a) * (1 - smooth(THAW + 0.2, THAW + 2.4, a));
    fx.set(pt.x, pt.z, R, strength);
    this.U.uGlit.value = smooth(2.2, 3.2, a) * (1 - smooth(THAW, THAW + 1.0, a));
    realm.lens(0.7 * strength);
    if (a >= FLASH && !this.sparked) {
      this.sparked = true;
      realm.ctx.shake(0.06, 0.9);
      realm.lampFlash(new THREE.Vector3(pt.x, pt.y + 1, pt.z), '#e8fbff', 2.5);
      realm.runes.userData.uniforms.uFlare.value = 1.5;
      realm.kick(pt, 0.5);
    }
    if (a >= FLASH) {
      const k = clamp01((a - FLASH) / 1.7);
      this.ring.set(outCubic(k), (1 - k) * 0.95, 11.0);
    }
    // Hold: a faint breath of light.
    if (a > FLASH && a < THAW) realm.lampFlash(new THREE.Vector3(pt.x, pt.y + 1.2, pt.z), '#a8e6ff', 0.35 + 0.08 * Math.sin(a * 2));
    // Thaw: the world cracks and time resumes.
    if (a >= THAW && !this.thawed) {
      this.thawed = true;
      realm.slow(1);
      realm.ctx.shake(0.07, 1.1);
      realm.lampFlash(new THREE.Vector3(pt.x, pt.y + 1, pt.z), '#d8f8ff', 2.0);
      realm.ping(pt.x, pt.z, 1.4);
      for (let i = 0; i < 46; i++) {
        const ang = this.rng() * TAU, rad = 0.5 + this.rng() * 3.2;
        const o = new THREE.Vector3(pt.x + Math.cos(ang) * rad, 1.2 + this.rng() * 1.6, pt.z + Math.sin(ang) * rad);
        this.shards.launch(o, 1, { speed: 0.5, up: 0.2, sz: 0.1, lifeT: 3.2 });
      }
      realm.sparkBurst.fire(new THREE.Vector3(pt.x, pt.y + 0.8, pt.z), 1.8);
    }
    if (a > THAW + 2.6) this.finish();
  }
}

// ── Eternal Blizzard ────────────────────────────────────────────────────────
const STORM = `
  uniform vec3 uCenter; uniform float uInt, uBT, uOn;
  vec3 storm(vec4 s, out vec3 w){
    float t = uBT;
    float x = mix(-3.5, 3.5, fract(s.x + t * (0.07 + s.w * 0.05)));
    float y = mix(0.75, 3.4, s.y) + sin(t * 1.2 + s.z * 30.0) * 0.06;
    float z = mix(-2.3, 2.3, s.z);
    vec2 q = vec2(x, z) - uCenter.xz;
    float r = length(q);
    float sw = uInt * (2.6 / (0.5 + r)) + t * 0.12;
    float c = cos(sw), sn = sin(sw);
    q = vec2(q.x * c - q.y * sn, q.x * sn + q.y * c);
    w = normalize(vec3(c, -0.1, sn * 0.8 + 0.3));
    return vec3(uCenter.x + q.x, y, uCenter.z + q.y);
  }
`;

export class EternalBlizzard {
  constructor(realm) {
    this.realm = realm;
    this.group = new THREE.Group();
    this.active = false;
    this.age = 0;
    this.bt = 0;
    this.pt = new THREE.Vector3(0, 1, 0.2);
    const U = { uCenter: { value: this.pt }, uInt: { value: 0 }, uBT: { value: 0 }, uOn: { value: 0 } };
    this.U = U;
    this.flakes = particles(realm.UR, {
      count: 2200, shape: 'glow', seed: 101, order: 15, uniforms: U,
      motion: `
        ${STORM}
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          vec3 w;
          p = storm(s, w);
          size = (0.02 + 0.035 * s.w * s.w) * uOn;
          col = vec4(vec3(0.88, 0.96, 1.0) * 1.15, (0.35 + 0.5 * s.z) * uInt);
        }
      `,
    });
    this.gusts = particles(realm.UR, {
      count: 520, shape: 'streak', seed: 103, order: 15, uniforms: U,
      motion: `
        ${STORM}
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          vec3 w;
          p = storm(s.wxyz, w);
          vel = w * (1.3 + s.x * 1.4);
          size = (0.018 + 0.02 * s.y) * uOn;
          col = vec4(vec3(0.8, 0.94, 1.0) * 1.5, (0.3 + 0.4 * s.z) * uInt);
        }
      `,
    });
    // Funnel clouds.
    const cone = new THREE.CylinderGeometry(1.0, 0.16, 1, 72, 28, true);
    cone.translate(0, 0.5, 0);
    // CylinderGeometry has top radius first: flip so the wide end is up.
    const mat = new THREE.ShaderMaterial({
      uniforms: { uInt: U.uInt, uBT: U.uBT, uSeed: { value: 0 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform float uInt, uBT, uSeed; varying vec2 vUv; varying vec3 vP;
        ${NOISE}
        void main(){
          float ang = vUv.x * 6.2831853;
          float h = vUv.y;
          float t = uBT;
          float w = ang + h * 4.5 - t * 2.4;
          vec3 q = vec3(cos(w) * 1.7, sin(w) * 1.7, h * 2.6 - t * 0.7 + uSeed);
          float n = fbm3(q);
          float n2 = fbm3(q * 2.3 + 4.0);
          float a = smoothstep(0.4, 0.78, n * 0.75 + n2 * 0.35) * smoothstep(0.0, 0.12, h) * smoothstep(1.0, 0.7, h) * uInt * 0.62;
          vec3 c = mix(vec3(0.62, 0.8, 1.0), vec3(1.0), n);
          gl_FragColor = vec4(c, a);
        }
      `,
    });
    this.funnels = [[0, 0, 2.7, 1.0, 0], [0.95, 0.35, 1.9, 0.6, 3], [-1.0, -0.3, 2.2, 0.7, 7]].map(([dx, dz, h, w, seed], i) => {
      const m = new THREE.Mesh(cone, mat.clone());
      m.material.uniforms = { uInt: U.uInt, uBT: U.uBT, uSeed: { value: seed } };
      m.userData = { dx, dz, h, w };
      m.scale.set(w, h, w);
      m.renderOrder = 15 + i;
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    });
    // Low banks of whiteout.
    this.fog = [1.0, 1.55, 2.2].map((y, i) => {
      const geo = new THREE.PlaneGeometry(7, 4.6);
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        uniforms: { uInt: U.uInt, uBT: U.uBT, uK: { value: i } },
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: 'varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `
          uniform float uInt, uBT, uK; varying vec2 vUv; varying vec3 vP;
          ${NOISE}
          void main(){
            vec2 q = (vUv - 0.5) * 2.0;
            float edge = smoothstep(1.0, 0.5, length(q * vec2(0.8, 1.0)));
            vec2 p = vP.xz * 0.8;
            float n = fbm3(vec3(p.x - uBT * (0.5 + uK * 0.25), p.y + sin(uBT * 0.3 + uK) * 0.4, uBT * 0.12 + uK * 3.0));
            float a = smoothstep(0.38, 0.8, n) * edge * uInt * (0.42 - uK * 0.08);
            gl_FragColor = vec4(vec3(0.84, 0.93, 1.0) * (0.85 + 0.25 * n), a);
          }
        `,
      }));
      m.position.y = y;
      m.renderOrder = 14 + i;
      this.group.add(m);
      return m;
    });
    this.group.add(this.flakes, this.gusts);
    this.gust = 0;
  }

  cast(pt) {
    if (this.active && this.age > 3) this.age = 3; // casting again sustains the storm
    else this.age = 0;
    this.pt.set(pt.x, pt.y, pt.z);
    for (const f of this.funnels) f.position.set(pt.x + f.userData.dx, pt.y - 0.05, pt.z + f.userData.dz);
    this.active = true;
    this.realm.lampFlash(new THREE.Vector3(pt.x, pt.y + 1.2, pt.z), '#cfe8ff', 1.2);
  }

  reset() {
    this.active = false;
    this.U.uOn.value = 0;
    this.U.uInt.value = 0;
    this.realm.FX.uBlizz.value = 0;
    this.realm.lens(0);
  }

  update(dt) {
    if (!this.active) return;
    this.age += dt;
    const a = this.age;
    const I = smooth(0, 2.8, a) * (1 - smooth(11.0, 14.5, a));
    const { realm } = this;
    this.bt += dt * (0.5 + 1.6 * I);
    this.U.uBT.value = this.bt;
    this.U.uInt.value = I;
    this.U.uOn.value = I > 0.003 ? 1 : 0;
    realm.FX.uBlizz.value = I;
    realm.lens(0.65 * I);
    for (const f of this.funnels) {
      const g = smooth(0.2, 2.2, a);
      f.scale.set(f.userData.w * (0.4 + 0.6 * g), f.userData.h * g, f.userData.w * (0.4 + 0.6 * g));
      f.visible = I > 0.01;
    }
    for (const m of this.fog) m.visible = I > 0.01;
    // Gusts of pale light through the white.
    this.gust += dt * (1.2 + Math.random());
    const g = Math.max(0, Math.sin(this.gust * 2.3) * Math.sin(this.gust * 0.9 + 1));
    realm.lampFlash(new THREE.Vector3(this.pt.x, 1.7, this.pt.z), '#cfe4ff', 0.28 * I + 0.4 * g * I);
    if (a > 14.8) {
      this.active = false;
      this.U.uOn.value = 0;
      realm.FX.uBlizz.value = 0;
      realm.lens(0);
    }
  }
}

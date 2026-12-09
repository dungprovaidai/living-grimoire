import * as THREE from 'three';
import { Realm } from './realm.js';
import { fxMaterial } from '../core/materials.js';
import { particles, burst } from '../core/particles.js';
import { pageSurface } from '../core/geometry.js';
import { filigreeCorner } from '../core/textures.js';
import { PAGE, pageY } from '../core/layout.js';
import { clamp, smooth } from '../core/math.js';

const HOLE = new THREE.Vector3(0, 1.42, -0.24);
const DISK = new THREE.Vector3(0, 1.08, -0.2);
const ORBIT = { x: 0, y: 0.99, z: -0.1, squash: 0.66 };
const TILT = { 2.42: 0.42 };
const SKY = { w: 2.58, d: 1.64 };

const PLANETS = [
  { name: 'Azure Giant', orbit: 2.2, angle: 137, r: 0.245, speed: 0.02, a: '#14467e', b: '#5aaec8', c: '#e0f0e0', bands: 9 },
  { name: 'The Crowned World', orbit: 2.2, angle: 46, r: 0.27, speed: 0.02, a: '#94602e', b: '#e0b06a', c: '#fff0c4', bands: 13, ring: true },
  { name: 'Ember Moon', orbit: 1.86, angle: 191, r: 0.118, speed: 0.034, a: '#7a2f1c', b: '#e0813c', c: '#ffd08a', bands: 3 },
  { name: 'The Pale Sister', orbit: 1.86, angle: 224, r: 0.1, speed: 0.034, a: '#5c5a6e', b: '#b9b6c8', c: '#f0ecf4', bands: 2 },
  { name: 'Verdigris', orbit: 2.42, angle: 2, r: 0.14, speed: 0.012, a: '#145a68', b: '#4fc4b8', c: '#d0fff0', bands: 6 },
];

const orbitPoint = (radius, angle, out) => out.set(
  ORBIT.x + Math.cos(angle) * radius,
  ORBIT.y + Math.cos(angle) * (TILT[radius] || 0),
  ORBIT.z + Math.sin(angle) * radius * ORBIT.squash,
);

const BILLBOARD = /* glsl */ `
  varying vec2 vQ; varying vec3 vP;
  void main(){
    vQ = position.xy;
    vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    float s = length(modelMatrix[0].xyz);
    c.xy += position.xy * s;
    vP = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    gl_Position = projectionMatrix * c;
  }
`;

const FLAT = /* glsl */ `
  varying vec2 vQ; varying vec3 vP;
  void main(){
    vQ = position.xy;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vP = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

export class CosmicRealm extends Realm {
  constructor(ctx) {
    super(ctx, { rim: '#9a62ff', edge: '#d8b0ff' });
    this.surge = 0;
    this.age = 0;
    this.spin = { value: 0 };
    this.surgeU = { value: 0 };
    this.waves = Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, -100, 0));
    this.nextWave = 0;
    this.buildSky();
    this.buildGalaxy();
    this.buildBlackHole();
    this.buildOrbits();
    this.buildPlanets();
    this.buildComets();
    this.buildAir();
    this.buildBursts();
    this.lights = [
      { pos: new THREE.Vector3(0, 2.0, 0.25), color: new THREE.Color('#c890ff'), intensity: 1.2, distance: 4.5 },
      { pos: new THREE.Vector3(-1.8, 1.5, 1.0), color: new THREE.Color('#5c70ff'), intensity: 0.9, distance: 3.6 },
      { pos: new THREE.Vector3(2.0, 1.7, -0.6), color: new THREE.Color('#ffb0c8'), intensity: 0.8, distance: 3.6 },
    ];
  }

  /** The star chart painted across both pages. */
  buildSky() {
    const geo = pageSurface({
      x0: -SKY.w, x1: SKY.w, z0: -SKY.d, z1: SKY.d, nx: 180, nz: 110, lift: 0.024, ragged: 0.02, corner: 0.06, seed: 8,
      heightFn: (x, z) => {
        const c = smooth(PAGE.halfW - 0.75, PAGE.halfW, Math.abs(x)) * smooth(PAGE.halfD - 0.7, PAGE.halfD, Math.abs(z));
        return Math.pow(c, 1.6) * 0.19;
      },
    });
    const mat = fxMaterial(this.U, {
      uniforms: { uFiligree: { value: filigreeCorner() }, uWaves: { value: this.waves }, uSpin: this.spin },
      vertex: `
        attribute float aEdge;
        varying vec3 vP; varying float vE;
        void main(){
          vE = aEdge;
          vec4 w = modelMatrix * vec4(position, 1.0);
          vP = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragment: /* glsl */ `
        uniform sampler2D uFiligree;
        uniform vec4 uWaves[4];
        uniform float uSpin;
        varying vec3 vP; varying float vE;
        float starLayer(vec2 p, float scale, float density){
          vec2 g = floor(p * scale), f = fract(p * scale) - 0.5;
          float h = lgHash(vec3(g, 3.0));
          if (h < density) return 0.0;
          vec2 o = vec2(lgHash(vec3(g, 7.0)), lgHash(vec3(g, 11.0))) - 0.5;
          float d = length(f - o * 0.6);
          return smoothstep(0.17, 0.0, d) * (0.55 + 0.45 * sin(uTime * (1.0 + h * 5.0) + h * 80.0));
        }
        void main(){
          if (vE < 0.0) discard;
          float e = lgRevealEdge(vP);
          vec2 p = vP.xz;
          vec2 q = (p - vec2(0.0, -0.2)) * vec2(1.0, 1.22);
          float r = length(q);
          float th = atan(q.y, q.x);
          float n = fbm3(vec3(p * 1.15 + 3.0, uTime * 0.025));
          float n2 = fbm3(vec3(p * 2.4 - 5.0, uTime * 0.04));
          vec3 col = mix(vec3(0.008, 0.009, 0.045), vec3(0.036, 0.024, 0.13), smoothstep(0.3, 0.7, n));
          col = mix(col, vec3(0.13, 0.035, 0.2), smoothstep(0.5, 0.78, n2) * 0.7);
          col = mix(col, vec3(0.012, 0.09, 0.17), smoothstep(0.55, 0.8, 1.0 - n) * 0.75);
          // The galaxy's reflection swirling on the paper.
          float arm = 0.5 + 0.5 * sin(th * 2.0 + log(r + 0.05) * 7.0 - uSpin * 1.0);
          float glow = arm * arm * arm * smoothstep(2.2, 0.5, r) * smoothstep(0.1, 0.6, r);
          col += mix(vec3(0.36, 0.14, 0.42), vec3(0.07, 0.13, 0.4), smoothstep(0.6, 1.7, r)) * glow * (0.45 + n2);
          col += vec3(0.22, 0.09, 0.2) * exp(-r * r * 1.5);
          float stars = starLayer(p, 21.0, 0.86) * 0.85 + starLayer(p + 9.0, 47.0, 0.9) * 0.55 + starLayer(p + 3.0, 8.0, 0.93) * 1.5;
          float cd = length(p - uCursor.xz);
          float near = smoothstep(0.75, 0.0, cd);
          stars *= 1.0 + near * 3.0;
          col += vec3(0.78, 0.82, 1.0) * stars;
          col += vec3(0.16, 0.09, 0.36) * near * near;
          for (int i = 0; i < 4; i++) {
            float age = uTime - uWaves[i].z;
            if (age > 0.0 && age < 2.4) {
              float d = length(p - uWaves[i].xy) - age * 1.5;
              col += vec3(0.7, 0.35, 1.1) * exp(-d * d * 90.0) * (1.0 - age / 2.4) * uWaves[i].w;
            }
          }
          col *= 0.55 + 0.45 * smoothstep(0.0, 0.65, abs(p.x));
          // Gilt frame and corner flourishes.
          vec2 inset = vec2(${SKY.w.toFixed(2)}, ${SKY.d.toFixed(2)}) - abs(p);
          float d = min(inset.x, inset.y);
          float frame = smoothstep(0.008, 0.002, abs(d - 0.085)) + smoothstep(0.006, 0.001, abs(d - 0.125)) * 0.55;
          vec2 uvC = (inset - 0.05) / 0.82;
          if (uvC.x > 0.0 && uvC.y > 0.0 && uvC.x < 1.0 && uvC.y < 1.0) {
            frame += texture2D(uFiligree, vec2(uvC.x, 1.0 - uvC.y)).r;
          }
          float shimmer = 0.8 + 0.35 * vnoise(vec3(p * 5.0 - uTime * 0.5, 2.0));
          col = mix(col, vec3(0.78, 0.52, 0.2) * shimmer, clamp(frame, 0.0, 1.0) * 0.9);
          // The ink fades into the parchment at its edge.
          float edge = smoothstep(0.055, 0.0, vE + (vnoise(vec3(p * 16.0, 4.0)) - 0.5) * 0.05);
          col = mix(col, vec3(0.2, 0.11, 0.13), edge);
          gl_FragColor = vec4(col + uEdge * e * 3.0, 1.0);
        }
      `,
    });
    this.add(new THREE.Mesh(geo, mat));
  }

  buildGalaxy() {
    const disk = (radius, y, speed, strength, seed, tint) => {
      const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
      const mat = fxMaterial(this.U, {
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uSpin: this.spin, uSurge: this.surgeU, uR: { value: radius }, uStrength: { value: strength },
          uSpeed: { value: speed }, uSeed: { value: seed }, uTint: { value: new THREE.Color(tint) },
        },
        vertex: FLAT,
        fragment: /* glsl */ `
          uniform float uSpin, uSurge, uR, uStrength, uSpeed, uSeed;
          uniform vec3 uTint;
          varying vec2 vQ; varying vec3 vP;
          void main(){
            float e = lgRevealEdge(vP);
            float r = length(vQ) / uR;
            if (r > 1.0) discard;
            float th = atan(vQ.y, vQ.x);
            // Wind the noise up with radius so wisps trail the arms.
            float tw = th + log(r + 0.04) * 2.9 + uSpin * uSpeed;
            vec2 s = vec2(cos(tw), sin(tw));
            float n = fbm3(vec3(s * 2.2 + uSeed, r * 5.5 - uTime * 0.12));
            float fine = fbm3(vec3(s * 6.0, r * 17.0 + uSeed));
            float arm = 0.5 + 0.5 * cos(tw * 2.0 + (n - 0.5) * 1.7);
            float dens = pow(max(arm, 0.0), 3.4) * (0.4 + n * 1.5) + smoothstep(0.55, 0.8, fine) * arm * 0.55;
            dens *= 0.6 + r * 1.25;
            dens *= smoothstep(1.0, 0.45, r) * smoothstep(0.14, 0.33, r);
            float core = (r - 0.34) * 10.0;
            dens += exp(-core * core) * (0.15 + fine * 0.55);
            vec3 col = mix(vec3(1.5, 0.92, 0.55), vec3(1.15, 0.34, 0.74), smoothstep(0.28, 0.52, r));
            col = mix(col, vec3(0.46, 0.2, 1.0), smoothstep(0.52, 0.72, r));
            col = mix(col, vec3(0.08, 0.34, 0.95), smoothstep(0.72, 0.96, r));
            float glint = smoothstep(0.82, 0.9, vnoise(vec3(vQ * 26.0, uSeed))) * smoothstep(1.0, 0.6, r) * arm;
            float cd = length(vP.xz - uCursor.xz);
            float boost = 1.0 + smoothstep(0.7, 0.0, cd) * 0.8 + uSurge * 1.2;
            vec3 c = col * uTint * dens * uStrength * boost + vec3(1.2, 1.1, 1.4) * glint * 0.7 * uStrength;
            gl_FragColor = vec4(c + uEdge * e * 2.0, uReveal);
          }
        `,
      });
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(DISK.x, y, DISK.z);
      m.scale.set(1, 0.8, 1);
      m.renderOrder = 4;
      this.add(m);
      return m;
    };
    disk(2.05, DISK.y, 1.0, 0.46, 1.3, '#ffffff');
    disk(1.45, DISK.y + 0.07, 1.45, 0.2, 7.1, '#ffd8f4');
    disk(2.15, DISK.y - 0.12, 0.7, 0.17, 13.7, '#a8c0ff');

    // Star dust wheeling along the arms.
    this.add(particles(this.U, {
      count: 900,
      seed: 61,
      uniforms: { uSpin: this.spin },
      motion: `
        uniform float uSpin;
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float r = 0.5 + pow(s.x, 0.85) * 1.5;
          float arm = floor(s.y * 2.0) * 3.14159;
          float scatter = (s.z - 0.5) * 1.1 * (0.35 + s.w * 0.65);
          float th = arm - log(r) * 2.9 / 1.0 + scatter - uSpin * 0.5 * (1.0 + (1.0 - r / 2.0) * 0.12);
          p = vec3(cos(th) * r, ${DISK.y.toFixed(2)} + (s.w - 0.5) * 0.22 * (1.2 - r * 0.4), sin(th) * r * 0.8 + ${DISK.z.toFixed(2)});
          float tw = 0.55 + 0.45 * sin(uTime * (1.0 + s.w * 3.0) + s.y * 50.0);
          size = 0.012 + 0.03 * s.w * s.w * s.w;
          vec3 c = mix(vec3(1.25, 0.9, 0.65), vec3(0.6, 0.45, 1.45), smoothstep(0.55, 1.3, r));
          c = mix(c, vec3(0.35, 0.8, 1.7), smoothstep(1.4, 1.95, r) * step(0.5, s.z));
          col = vec4(c, tw * 0.9);
        }
      `,
    }));
  }

  buildBlackHole() {
    const group = new THREE.Group();
    group.position.copy(HOLE);
    this.piece(group, 0.1);
    this.holeGroup = group;
    this.voidOrb = { object: group, radius: 0.44 };

    const core = new THREE.Mesh(new THREE.SphereGeometry(0.44, 48, 32), fxMaterial(this.U, {
      transparent: true,
      uniforms: { uSurge: this.surgeU },
      vertex: `
        varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main(){
          vec4 w = modelMatrix * vec4(position, 1.0);
          vP = w.xyz;
          vN = normalize(mat3(modelMatrix) * normal);
          vV = cameraPosition - w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragment: `
        uniform float uSurge;
        varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main(){
          float e = lgRevealEdge(vP);
          float f = pow(1.0 - max(dot(normalize(vN), normalize(vV)), 0.0), 5.0);
          vec3 col = vec3(0.001, 0.0005, 0.003) + vec3(0.36, 0.11, 0.55) * f * (0.75 + uSurge);
          gl_FragColor = vec4(col + uEdge * e * 3.0, 1.0);
        }
      `,
    }));
    core.renderOrder = 5.5;
    group.add(core);

    // Photon ring, always facing the viewer.
    const photon = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fxMaterial(this.U, {
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uSurge: this.surgeU },
      vertex: BILLBOARD,
      fragment: `
        uniform float uSurge;
        varying vec2 vQ; varying vec3 vP;
        void main(){
          float e = lgRevealEdge(vP);
          float d = length(vQ);
          float r = 0.462;
          float th = atan(vQ.y, vQ.x);
          float n = vnoise(vec3(cos(th) * 3.0, sin(th) * 3.0, uTime * 0.9));
          float lower = 0.6 + 0.4 * smoothstep(0.5, -0.5, vQ.y);
          float band = (d - r) * 42.0;
          float ring = exp(-band * band) * 1.2 * lower;
          float halo = exp(-max(d - r, 0.0) * 7.0) * step(r - 0.03, d) * (0.3 + n * 0.35);
          vec3 col = vec3(1.2, 0.8, 0.52) * ring + vec3(0.48, 0.15, 0.6) * halo;
          gl_FragColor = vec4(col * (1.0 + uSurge * 0.8) * smoothstep(1.0, 0.8, d), uReveal);
        }
      `,
    }));
    photon.scale.setScalar(0.98);
    photon.renderOrder = 6;
    photon.frustumCulled = false;
    group.add(photon);

    // Accretion disk.
    const accretion = new THREE.Mesh(new THREE.RingGeometry(0.45, 1.28, 128, 8), fxMaterial(this.U, {
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uSpin: this.spin, uSurge: this.surgeU },
      vertex: FLAT,
      fragment: `
        uniform float uSpin, uSurge;
        varying vec2 vQ; varying vec3 vP;
        void main(){
          float e = lgRevealEdge(vP);
          float r = length(vQ);
          float k = clamp((r - 0.45) / 0.83, 0.0, 1.0);
          float th = atan(vQ.y, vQ.x) + log(r) * 3.4 + uSpin * 2.4;
          vec2 s = vec2(cos(th), sin(th));
          float n = fbm3(vec3(s * 1.8, r * 11.0 - uTime * 0.35));
          float lanes = 0.5 + 0.5 * sin(r * 42.0 + n * 9.0);
          float dens = smoothstep(0.0, 0.08, k) * pow(1.0 - k, 1.4) * (0.3 + smoothstep(0.35, 0.75, n) * 1.2 + lanes * 0.35);
          vec3 col = mix(vec3(1.8, 1.28, 0.74), vec3(1.6, 0.78, 0.4), smoothstep(0.08, 0.45, k));
          col = mix(col, vec3(0.9, 0.24, 0.78), smoothstep(0.45, 0.9, k));
          gl_FragColor = vec4(col * dens * (0.45 + uSurge * 0.9) + uEdge * e * 2.0, uReveal);
        }
      `,
    }));
    accretion.rotation.set(-Math.PI / 2 + 0.1, -0.1, 0);
    accretion.position.y = -0.2;
    accretion.scale.set(1.06, 0.92, 1);
    accretion.renderOrder = 7;
    group.add(accretion);

    // Matter spiralling in.
    this.add(particles(this.U, {
      count: 260,
      shape: 'streak',
      seed: 62,
      uniforms: { uSpin: this.spin, uSurge: this.surgeU },
      motion: `
        uniform float uSpin, uSurge;
        vec3 path(float h, vec4 s){
          float r = mix(1.75 + s.y * 0.35, 0.47, h * h);
          float th = s.x * 6.2831 - h * 5.0 - uSpin * 0.55;
          return vec3(cos(th) * r, mix(${DISK.y.toFixed(2)} + (s.w - 0.5) * 0.45, ${(HOLE.y - 0.2).toFixed(2)}, h), sin(th) * r * 0.82 + ${HOLE.z.toFixed(2)});
        }
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float h = fract(s.z + uTime * (0.07 + s.w * 0.07));
          p = path(h, s);
          vel = (path(min(h + 0.012, 1.0), s) - p) * (10.0 + uSurge * 18.0);
          size = 0.016 + 0.018 * s.y;
          col = vec4(mix(vec3(0.45, 0.35, 1.3), vec3(1.3, 0.85, 0.65), h), smoothstep(0.0, 0.15, h) * (1.0 - smoothstep(0.82, 0.97, h)) * 0.8);
        }
      `,
    }));
    this.add(particles(this.U, {
      count: 1,
      seed: 63,
      order: 2,
      uniforms: { uSurge: this.surgeU },
      motion: `
        uniform float uSurge;
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          p = vec3(${HOLE.x.toFixed(2)}, ${(HOLE.y - 0.12).toFixed(2)}, ${HOLE.z.toFixed(2)});
          size = 3.4 + uSurge * 1.6;
          col = vec4(0.45, 0.17, 0.75, 0.09 + uSurge * 0.14 + 0.012 * sin(uTime * 1.3));
        }
      `,
    }));
    this.hit('The Hungry Star', HOLE.toArray(), 0.5, () => {
      this.surge = 1;
      this.nova.fire(HOLE, 1.25);
      this.wave(HOLE.x, HOLE.z, 1.4);
      this.ctx.shake(0.07, 1.0);
    }, { view: { azimuth: -0.2, elevation: 0.5, distance: 8 } });
  }

  buildOrbits() {
    const mat = fxMaterial(this.U, {
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertex: `
        varying vec2 vUv; varying vec3 vP;
        void main(){
          vUv = uv;
          vec4 w = modelMatrix * vec4(position, 1.0);
          vP = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragment: `
        varying vec2 vUv; varying vec3 vP;
        void main(){
          float e = lgRevealEdge(vP);
          float travel = pow(fract(vUv.x * 2.0 - uTime * 0.06), 8.0);
          float fade = 0.45 + 0.55 * vnoise(vec3(vUv.x * 22.0, 1.0, 0.0));
          vec3 col = vec3(1.1, 0.78, 0.4) * (0.38 * fade + travel * 1.3);
          gl_FragColor = vec4(col + uEdge * e * 2.0, uReveal);
        }
      `,
    });
    for (const radius of [1.86, 2.2, 2.42]) {
      const geo = new THREE.TorusGeometry(radius, 0.0065, 5, 220);
      geo.rotateX(Math.PI / 2);
      geo.scale(1, 1, ORBIT.squash);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + (pos.getX(i) / radius) * (TILT[radius] || 0));
      const m = new THREE.Mesh(geo, mat);
      m.position.set(ORBIT.x, ORBIT.y, ORBIT.z);
      m.renderOrder = 5;
      this.add(m);
    }
  }

  buildPlanets() {
    const sphere = new THREE.SphereGeometry(1, 40, 28);
    const planetMaterial = (d, flash) => fxMaterial(this.U, {
      uniforms: {
        uA: { value: new THREE.Color(d.a) }, uB: { value: new THREE.Color(d.b) }, uC: { value: new THREE.Color(d.c) },
        uBands: { value: d.bands }, uFlash: flash,
      },
      vertex: `
        varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vO;
        void main(){
          vO = position;
          vec4 w = modelMatrix * vec4(position, 1.0);
          vP = w.xyz;
          vN = normalize(mat3(modelMatrix) * normal);
          vV = cameraPosition - w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragment: `
        uniform vec3 uA, uB, uC; uniform float uBands, uFlash;
        varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec3 vO;
        void main(){
          float e = lgRevealEdge(vP);
          float warp = fbm3(vO * 2.6);
          float band = sin(vO.y * uBands + warp * 4.5);
          vec3 col = mix(uA, uB, smoothstep(-0.5, 0.6, band));
          col = mix(col, uC, smoothstep(0.62, 0.78, fbm3(vO * vec3(2.2, 6.0, 2.2) + 4.0)) * 0.8);
          vec3 n = normalize(vN), v = normalize(vV);
          // Lit by the glow at the heart of the galaxy and a soft key.
          float key = max(dot(n, normalize(vec3(-0.4, 0.75, 0.55))), 0.0);
          float heart = max(dot(n, normalize(vec3(${HOLE.x.toFixed(2)}, ${HOLE.y.toFixed(2)}, ${HOLE.z.toFixed(2)}) - vP)), 0.0);
          vec3 lit = col * (0.14 + key * 1.05) + col * vec3(1.0, 0.45, 0.9) * heart * 0.45;
          float rim = pow(1.0 - max(dot(n, v), 0.0), 2.6);
          lit += mix(uB, vec3(0.6, 0.45, 1.0), 0.5) * rim * 0.9;
          lit += uC * uFlash * (0.4 + rim);
          gl_FragColor = vec4(lit + uEdge * e * 3.0, 1.0);
        }
      `,
    });

    this.planets = PLANETS.map((d, i) => {
      const flash = { value: 0 };
      const group = new THREE.Group();
      const ball = new THREE.Mesh(sphere, planetMaterial(d, flash));
      ball.scale.setScalar(d.r);
      ball.castShadow = true;
      group.add(ball);
      if (d.ring) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(d.r * 1.35, d.r * 2.25, 96, 4), fxMaterial(this.U, {
          transparent: true,
          side: THREE.DoubleSide,
          depthWrite: false,
          uniforms: { uInner: { value: d.r * 1.35 }, uOuter: { value: d.r * 2.25 }, uFlash: flash },
          vertex: FLAT,
          fragment: `
            uniform float uInner, uOuter, uFlash;
            varying vec2 vQ; varying vec3 vP;
            void main(){
              float e = lgRevealEdge(vP);
              float k = (length(vQ) - uInner) / (uOuter - uInner);
              float n = vnoise(vec3(k * 26.0, 2.0, 0.0));
              float gap = 1.0 - smoothstep(0.05, 0.02, abs(k - 0.62));
              float a = smoothstep(0.0, 0.08, k) * smoothstep(1.0, 0.9, k) * (0.45 + n * 0.55) * gap;
              vec3 col = mix(vec3(0.62, 0.42, 0.22), vec3(1.0, 0.82, 0.52), n) * (1.0 + uFlash);
              gl_FragColor = vec4(col + uEdge * e * 3.0, a);
            }
          `,
        }));
        ring.rotation.set(-Math.PI / 2 + 0.3, 0.42, 0);
        ring.renderOrder = 8;
        group.add(ring);
      }
      this.add(group);
      const planet = { d, group, ball, flash, boost: 0, angle: (d.angle * Math.PI) / 180, phase: i * 1.9 };
      orbitPoint(d.orbit, planet.angle, group.position);
      this.hit(d.name, group.position.toArray(), Math.max(0.17, d.r * 1.15), () => {
        planet.boost = 1;
        this.nova.fire(group.position, 0.4 + d.r);
      }, {
        follow: (c) => c.copy(group.position),
        view: { elevation: 0.45, distance: 6.2 },
      });
      return planet;
    });
  }

  buildComets() {
    const tail = fxMaterial(this.U, {
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uHead: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector3() }, uLen: { value: 1.4 }, uWidth: { value: 0.09 }, uFade: { value: 1 } },
      vertex: `
        uniform vec3 uHead, uDir; uniform float uLen, uWidth;
        varying vec2 vUv;
        void main(){
          vUv = uv;
          vec4 head = viewMatrix * vec4(uHead, 1.0);
          vec4 end = viewMatrix * vec4(uHead - uDir * uLen, 1.0);
          vec2 axis = head.xy - end.xy;
          vec2 side = normalize(vec2(-axis.y, axis.x));
          vec4 p = mix(end, head, uv.x * 1.04);
          p.xy += side * (uv.y - 0.5) * uWidth * (0.25 + uv.x);
          gl_Position = projectionMatrix * p;
        }
      `,
      fragment: `
        uniform float uFade;
        varying vec2 vUv;
        void main(){
          // MSAA can sample just outside the quad, so keep pow() bases in range.
          float x = clamp(vUv.x, 0.0, 1.0);
          float across = 1.0 - abs(vUv.y - 0.5) * 2.0;
          float a = pow(x, 2.2) * pow(max(across, 0.0), 1.8) * (1.0 - smoothstep(0.95, 1.0, x));
          vec3 col = mix(vec3(0.35, 0.3, 1.1), vec3(1.8, 1.6, 1.9), x * x * x);
          gl_FragColor = vec4(col, a * uFade * uReveal);
        }
      `,
    });
    const headGeo = new THREE.PlaneGeometry(2, 2);
    const headMat = fxMaterial(this.U, {
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uFade: { value: 1 } },
      vertex: BILLBOARD,
      fragment: `
        uniform float uFade;
        varying vec2 vQ; varying vec3 vP;
        void main(){
          float d = length(vQ);
          float a = exp(-d * d * 18.0) + exp(-d * d * 4.0) * 0.25;
          gl_FragColor = vec4(vec3(1.7, 1.6, 1.9), a * uFade * uReveal * smoothstep(1.0, 0.7, d));
        }
      `,
    });
    const make = (from, to, period, offset, len, width, size) => {
      const t = tail.clone();
      t.uniforms = {
        ...tail.uniforms,
        uHead: { value: new THREE.Vector3() }, uDir: { value: to.clone().sub(from).normalize() },
        uLen: { value: len }, uWidth: { value: width }, uFade: { value: 1 },
      };
      const h = headMat.clone();
      h.uniforms = { ...headMat.uniforms, uFade: t.uniforms.uFade };
      const geo = new THREE.PlaneGeometry(1, 1);
      const tm = new THREE.Mesh(geo, t);
      const hm = new THREE.Mesh(headGeo, h);
      tm.frustumCulled = hm.frustumCulled = false;
      tm.renderOrder = hm.renderOrder = 9;
      hm.scale.setScalar(size);
      this.add(tm, hm);
      return { from, to, period, offset, head: t.uniforms.uHead.value, fade: t.uniforms.uFade, hm };
    };
    const v = (x, y, z) => new THREE.Vector3(x, y, z);
    this.comets = [
      make(v(1.9, 3.85, -1.7), v(-1.1, 2.4, -1.0), 11, 0.42, 1.5, 0.12, 0.13),
      make(v(-1.4, 1.75, -0.7), v(-2.7, 1.25, 0.35), 6.5, 0.4, 0.55, 0.05, 0.07),
      make(v(2.7, 1.9, -0.3), v(1.9, 1.15, 0.9), 8, 0.45, 0.6, 0.05, 0.07),
      make(v(3.8, 3.1, -1.2), v(2.6, 2.2, -0.2), 13, 0.7, 0.8, 0.06, 0.08),
    ];
  }

  buildAir() {
    // Nebula veils behind and around the book.
    this.add(particles(this.U, {
      count: 80,
      shape: 'puff',
      seed: 71,
      order: 2,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float a = s.x * 6.2831 + uTime * 0.018;
          float r = 3.4 + s.y * 1.8;
          float back = smoothstep(0.35, -0.45, sin(a));
          p = vec3(cos(a) * r, 0.2 + s.z * 2.4 * (0.35 + back * 0.65) + sin(a * 2.0 + 1.0) * 0.4, sin(a) * r * 0.72 - 0.5);
          size = 0.55 + s.w * 1.2;
          rot = s.y * 6.0 + uTime * 0.02 * (s.w - 0.5);
          float k = fract(s.w * 5.7 + s.x);
          vec3 c = k < 0.45 ? vec3(0.34, 0.12, 0.62) : k < 0.66 ? vec3(0.07, 0.34, 0.5) : k < 0.86 ? vec3(0.55, 0.12, 0.45) : vec3(0.5, 0.24, 0.16);
          col = vec4(c * 0.62, 0.032 + 0.04 * s.z);
        }
      `,
    }));
    this.add(particles(this.U, {
      count: 520,
      seed: 72,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float a = s.x * 6.2831 + uTime * (0.012 + s.w * 0.012);
          float r = 1.4 + s.y * 3.6;
          p = vec3(cos(a) * r, 0.6 + s.z * 3.2 * smoothstep(0.8, 2.8, r), sin(a) * r * 0.75);
          if (r < 3.0) p.y = 0.75 + s.z * 1.3;
          float tw = 0.5 + 0.5 * sin(uTime * (0.8 + s.w * 3.0) + s.y * 90.0);
          vec3 away = p - uCursor - vec3(0.0, 0.3, 0.0);
          p += away * smoothstep(0.8, 0.0, length(away)) * 0.5;
          size = 0.012 + 0.036 * s.w * s.w * s.w;
          col = vec4(mix(vec3(0.8, 0.85, 1.6), vec3(1.6, 1.1, 1.3), step(0.7, s.z)), 0.25 + 0.75 * tw);
        }
      `,
    }));
    const sparkles = [
      [-3.1, 2.15, -1.15], [-1.35, 2.35, -1.7], [3.15, 1.85, -0.55], [-2.75, 0.55, 1.55], [2.15, 0.8, 1.55], [0.9, 3.0, -1.8],
    ];
    this.add(particles(this.U, {
      count: sparkles.length,
      shape: 'star',
      seed: 73,
      uniforms: { uSpots: { value: sparkles.map((s) => new THREE.Vector3(...s)) } },
      motion: `
        uniform vec3 uSpots[${sparkles.length}];
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          int k = int(floor(id * ${sparkles.length}.0 + 0.001));
          p = uSpots[k] + vec3(0.0, sin(uTime * 0.7 + s.x * 9.0) * 0.05, 0.0);
          float tw = 0.7 + 0.3 * sin(uTime * (1.2 + s.w) + s.y * 20.0);
          size = (0.2 + 0.2 * s.w) * tw * (k < 4 ? 1.15 : 0.8);
          col = vec4(1.8, 1.35, 0.8, tw);
        }
      `,
    }));
    this.add(particles(this.U, {
      count: 44,
      shape: 'star',
      seed: 74,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          p = vec3((s.x - 0.5) * 5.0, 0.85 + s.y * 1.9, (s.z - 0.5) * 3.2);
          float tw = pow(max(0.0, sin(uTime * (0.5 + s.w) + s.w * 70.0)), 8.0);
          size = 0.07 + 0.12 * s.w;
          col = vec4(1.4, 1.25, 1.8, tw);
        }
      `,
    }));
  }

  buildBursts() {
    this.nova = this.addBurst(burst(this.U, {
      count: 190,
      life: 2.2,
      pool: 4,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float t = uTime - uStart;
          float a = s.x * 6.2831;
          float ez = 1.0 - exp(-t * 2.6);
          vec3 dir = vec3(cos(a), (s.z - 0.5) * 1.1, sin(a));
          float reach = (id < 0.45 ? 1.15 : 0.3 + s.y) * uPower;
          p = uOrigin + normalize(dir) * reach * ez;
          p.y += (s.w - 0.4) * t * 0.14;
          size = (0.03 + 0.085 * s.w * s.w) * uPower;
          vec3 c = mix(vec3(1.9, 1.4, 1.0), vec3(1.0, 0.45, 1.8), smoothstep(0.1, 0.8, t));
          col = vec4(c, 1.0 - smoothstep(0.9, 2.1, t));
          if (id < 0.006) { p = uOrigin; size = (0.5 + t * 4.0) * uPower; col = vec4(1.6, 1.1, 1.8, exp(-t * 6.0)); }
        }
      `,
    }));
  }

  wave(x, z, strength = 1) {
    this.waves[this.nextWave++ % this.waves.length].set(x, z, this.U.uTime.value, strength);
  }

  cast(point) {
    const at = new THREE.Vector3(point.x, Math.max(pageY(point.x) + 0.4, DISK.y + 0.05), point.z);
    this.nova.fire(at, 0.85);
    this.wave(point.x, point.z, 1);
    this.surge = Math.max(this.surge, 0.3);
    this.ctx.shake(0.025, 0.45);
  }

  update(dt, time) {
    super.update(dt, time);
    if (this.reveal < 0.02) this.age = 0;
    else this.age += dt;
    this.surge = Math.max(0, this.surge - dt * 0.55);
    this.surgeU.value = Math.sin(Math.min(1, this.surge) * Math.PI * 0.5) ** 2;
    this.spin.value += dt * (0.42 + this.surgeU.value * 2.6);
    this.holeGroup.position.y = HOLE.y + Math.sin(time * 0.9) * 0.025;
    for (const p of this.planets) {
      p.boost = Math.max(0, p.boost - dt * 0.6);
      p.flash.value = p.boost * p.boost;
      const angle = p.angle + this.age * p.d.speed;
      orbitPoint(p.d.orbit, angle, p.group.position);
      p.group.position.y += Math.sin(time * 0.8 + p.phase) * 0.02;
      p.ball.rotation.y += dt * (0.25 + p.boost * 7);
      const grow = clamp((this.reveal - 0.3) / 0.7);
      p.group.scale.setScalar(Math.max(0.001, grow) * (1 + Math.sin(p.boost * Math.PI) * 0.18));
    }
    for (const c of this.comets) {
      const k = (time / c.period + c.offset) % 1;
      const travel = clamp(k / 0.85);
      c.head.lerpVectors(c.from, c.to, travel);
      c.hm.position.copy(c.head);
      c.fade.value = smooth(0, 0.12, travel) * (1 - smooth(0.78, 1, travel));
    }
  }
}

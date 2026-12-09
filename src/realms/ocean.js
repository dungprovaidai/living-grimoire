import * as THREE from 'three';
import { Realm } from './realm.js';
import { painted, fxMaterial } from '../core/materials.js';
import { particles, burst } from '../core/particles.js';
import {
  pageSurface, colorize, merge, flat, jitter, mesh, rockGeometry, taperedTube, ribbon, instanced,
} from '../core/geometry.js';
import { pageY } from '../core/layout.js';
import { waterfall, fallSpray } from './water.js';
import { canopy, trunk, palm, grassGeometry, flowerGeometry } from './flora.js';
import { rng, noise3, clamp, smooth, TAU } from '../core/math.js';

const SEA = 0.07; // water height above the page

const ISLANDS = [
  { name: 'Palm Skerry', x: -1.66, z: -0.86, r: 0.56 },
  { name: 'Crown Isle', x: 1.2, z: -0.9, r: 0.8 },
  { name: 'Coral Cay', x: -1.22, z: 0.84, r: 0.44 },
  { name: 'The Sentinels', x: 2.02, z: 0.46, r: 0.28 },
];

const SMALL_ROCKS = [
  [-2.05, 0.18, 0.15], [0.62, -0.28, 0.12], [1.42, 0.68, 0.11], [-0.56, -1.1, 0.09], [2.3, -0.12, 0.1],
];

function cliff(radius, height, seed, { top = 0.44, sides = 7 } = {}) {
  const r = rng(seed);
  let g = new THREE.CylinderGeometry(radius * top, radius, height, sides, 5);
  g.translate(0, height / 2, 0);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const level = Math.round((y / height) * 5);
    const k = 1 + (noise3(Math.cos(a) * 2.2 + seed, level * 0.9, Math.sin(a) * 2.2) - 0.5) * 1.15
      + (level % 2 ? 0.1 : -0.06);
    const lean = (y / height) ** 2 * radius * 0.22;
    const dy = (y > 0.01 && y < height - 0.01) ? (noise3(x * 6, level, z * 6) - 0.5) * height * 0.12 : 0;
    pos.setXYZ(i, x * k + Math.sin(seed) * lean, y + dy, z * k + Math.cos(seed) * lean);
  }
  g.rotateY(r() * TAU);
  return flat(g);
}

function rockColors(g, tone = 1) {
  return colorize(g, (p, n) => {
    const strata = noise3(p.x * 3, p.y * 11, p.z * 3);
    const facet = noise3(p.x * 5 + 9, p.y * 3, p.z * 5);
    const c = new THREE.Color(facet > 0.55 ? '#a08a72' : facet > 0.4 ? '#76665c' : '#4c4349');
    if (strata > 0.62) c.multiplyScalar(1.18);
    if (strata < 0.34) c.multiplyScalar(0.74);
    return c.multiplyScalar(tone).getHex();
  });
}

function coral(seed, color, size) {
  const r = rng(seed);
  const parts = [];
  const grow = (from, dir, len, rad, depth) => {
    const mid = from.clone().addScaledVector(dir, len * 0.55).add(new THREE.Vector3(r.range(-0.2, 0.2) * len, len * 0.08, r.range(-0.2, 0.2) * len));
    const end = from.clone().addScaledVector(dir, len).add(new THREE.Vector3(0, len * 0.18, 0));
    parts.push(taperedTube([from.toArray(), mid.toArray(), end.toArray()], (t) => rad * (1 - t * 0.35), { segments: 6, radial: 5 }));
    if (depth > 0) {
      for (const s of [-1, 1]) {
        const d = dir.clone().add(new THREE.Vector3(s * r.range(0.45, 0.85), r.range(0.1, 0.5), r.range(-0.4, 0.4))).normalize();
        grow(end.clone().lerp(mid, r.range(0, 0.5)), d, len * 0.72, rad * 0.68, depth - 1);
      }
    }
    const knob = new THREE.SphereGeometry(rad * 0.7, 6, 5);
    knob.translate(end.x, end.y, end.z);
    parts.push(knob);
  };
  for (let i = 0; i < 3; i++) {
    grow(new THREE.Vector3((i - 1) * size * 0.1, 0, 0), new THREE.Vector3((i - 1) * 0.45, 1, r.range(-0.2, 0.2)).normalize(), size * 0.46, size * 0.065, 2);
  }
  const g = merge(parts, ['position', 'normal']);
  const base = new THREE.Color(color);
  colorize(g, (p) => base.clone().multiplyScalar(0.7 + (p.y / size) * 0.55).getHex());
  return g;
}

export class OceanRealm extends Realm {
  constructor(ctx) {
    super(ctx, { rim: '#2fb8d8', edge: '#7ff0ff' });
    this.ripples = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -100, 0));
    this.nextRipple = 0;
    this.shakes = [];
    this.buildSea();
    this.buildIslands();
    this.buildWave();
    this.buildFalls();
    this.buildSplashCurls();
    this.buildAir();
    this.buildFish();
    this.buildBursts();
    this.lights = [
      { pos: new THREE.Vector3(0.1, 1.6, 1.2), color: new THREE.Color('#38c8e0'), intensity: 1.4, distance: 5 },
      { pos: new THREE.Vector3(-2.1, 2.1, -0.2), color: new THREE.Color('#d8f6ff'), intensity: 1.4, distance: 4 },
      { pos: new THREE.Vector3(2.4, 1.7, 0.7), color: new THREE.Color('#4fd8ff'), intensity: 2.0, distance: 4 },
    ];
    this.nextLeap = 2.5;
  }

  buildSea() {
    const geo = pageSurface({ x0: -2.78, x1: 2.78, z0: -1.78, z1: 1.82, lift: SEA, ragged: 0.13, corner: 0.55, seed: 5, nx: 200, nz: 130 });
    const islands = [
      ...ISLANDS.map((i) => new THREE.Vector3(i.x, i.z, i.r)),
      ...SMALL_ROCKS.map(([x, z, r]) => new THREE.Vector3(x, z, r * 0.8)),
    ];
    const mat = fxMaterial(this.U, {
      transparent: true,
      uniforms: {
        uIslands: { value: islands },
        uRipples: { value: this.ripples },
        uShallow: { value: new THREE.Color('#4cbcae') },
        uMid: { value: new THREE.Color('#197896') },
        uDeep: { value: new THREE.Color('#0a3a62') },
      },
      vertex: /* glsl */ `
        attribute float aEdge;
        uniform vec4 uRipples[8];
        varying vec3 vP; varying float vE; varying float vWave;
        void main(){
          vE = aEdge;
          vec3 p = position;
          float w = sin(p.x * 5.3 + uTime * 1.7 + p.z * 2.0) * 0.011
                  + sin(p.z * 7.1 - uTime * 2.2 - p.x * 1.4) * 0.009
                  + (vnoise(vec3(p.xz * 3.2, uTime * 0.55)) - 0.5) * 0.04;
          for (int i = 0; i < 8; i++) {
            float age = uTime - uRipples[i].z;
            if (age < 3.0 && age > 0.0) {
              float d = length(p.xz - uRipples[i].xy);
              w += sin((d - age * 0.95) * 20.0) * exp(-abs(d - age * 0.95) * 6.0) * (1.0 - age / 3.0) * 0.05 * uRipples[i].w;
            }
          }
          p.y += w * smoothstep(0.02, 0.25, aEdge);
          vWave = w;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vP = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragment: /* glsl */ `
        uniform vec3 uIslands[${islands.length}];
        uniform vec4 uRipples[8];
        uniform vec3 uShallow, uMid, uDeep;
        varying vec3 vP; varying float vE; varying float vWave;
        void main(){
          if (vE < 0.0) discard;
          float edgeGlow = lgRevealEdge(vP);
          vec2 p = vP.xz;
          float t = uTime;
          vec2 warp = vec2(vnoise(vec3(p * 1.7, t * 0.2)), vnoise(vec3(p * 1.7 + 7.3, t * 0.2)));
          float depth = fbm3(vec3(p * 1.15 + warp * 1.3, t * 0.06));
          float dI = 10.0;
          float ang = 0.0;
          for (int i = 0; i < ${islands.length}; i++) {
            vec2 q = p - uIslands[i].xy;
            float d = length(q) - uIslands[i].z;
            if (d < dI) { dI = d; ang = atan(q.y, q.x); }
          }
          vec3 col = mix(uDeep, uMid, smoothstep(0.34, 0.6, depth));
          col = mix(col, uShallow, smoothstep(0.58, 0.78, depth) * 0.7);
          col = mix(col, uShallow * 1.1, smoothstep(0.42, 0.0, dI + (depth - 0.5) * 0.3));
          // The gutter pools a shade darker.
          col *= 0.74 + 0.26 * smoothstep(0.0, 0.75, abs(p.x));
          // Painted current lines.
          float ln = fbm3(vec3(p * vec2(1.8, 2.7) + warp * 2.3, t * 0.14));
          float lines = smoothstep(0.022, 0.0, abs(ln - 0.5)) + smoothstep(0.012, 0.0, abs(ln - 0.62)) * 0.6;
          lines *= smoothstep(0.34, 0.66, vnoise(vec3(p * 2.1, t * 0.3)));
          col = mix(col, vec3(0.36, 0.74, 0.78), clamp(lines, 0.0, 1.0) * 0.65);
          // Surf around every rock.
          float lap = 0.022 * sin(t * 1.9 + ang * 5.0);
          float jag = (vnoise(vec3(p * 11.0, t * 0.8)) - 0.5) * 0.11;
          float surf = smoothstep(0.055, 0.015, abs(dI - 0.035 - lap + jag * 0.7));
          float ph = fract(t * 0.24 + ang * 0.2);
          float ring = smoothstep(0.028, 0.0, abs(dI - 0.09 - ph * 0.22 + jag * 0.5)) * (1.0 - ph);
          col = mix(col, vec3(0.66, 0.86, 0.85), clamp(surf + ring * 0.7, 0.0, 1.0));
          for (int i = 0; i < 8; i++) {
            float age = t - uRipples[i].z;
            if (age < 3.0 && age > 0.0) {
              float d = length(p - uRipples[i].xy);
              float front = d - age * 0.95;
              float wv = sin(front * 20.0) * exp(-abs(front) * 6.0) * (1.0 - age / 3.0) * uRipples[i].w;
              col += vec3(0.4, 0.72, 0.76) * max(wv, 0.0) * 1.2;
              col *= 1.0 - max(-wv, 0.0) * 0.35;
            }
          }
          float cd = length(p - uCursor.xz);
          col += vec3(0.25, 0.62, 0.64) * smoothstep(0.6, 0.0, cd) * (0.2 + 0.8 * smoothstep(0.5, 1.0, sin(cd * 34.0 - t * 8.0)));
          // Foam where the sea meets the paper.
          float rimFoam = smoothstep(0.13, 0.015, vE + (vnoise(vec3(p * 9.0, t * 0.6)) - 0.5) * 0.14);
          col = mix(col, vec3(0.5, 0.82, 0.84), rimFoam * 0.85);
          vec3 n = normalize(cross(dFdx(vP), dFdy(vP)));
          if (n.y < 0.0) n = -n;
          vec3 V = normalize(cameraPosition - vP);
          float fres = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 3.0);
          col += vec3(0.16, 0.36, 0.46) * fres;
          float spec = pow(max(dot(reflect(-normalize(vec3(-0.45, 0.75, 0.35)), n), V), 0.0), 26.0);
          col += vec3(0.4, 0.6, 0.66) * spec * 0.35;
          float glint = smoothstep(0.84, 0.9, vnoise(vec3(p * 17.0, t * 1.3))) * smoothstep(0.5, 0.75, vnoise(vec3(p * 3.0, t * 0.4)));
          col += vec3(0.7, 0.9, 0.9) * glint;
          col += vec3(0.1, 0.25, 0.25) * max(vWave, 0.0) * 8.0;
          float alpha = mix(0.82, 0.97, smoothstep(0.03, 0.3, vE));
          gl_FragColor = vec4(col + uEdge * edgeGlow * 3.0, alpha);
        }
      `,
    });
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = 1;
    this.add(m);
  }

  sand(g, x, z, rx, rz, seed) {
    const rings = 7, seg = 36;
    const positions = [], idx = [];
    for (let j = 0; j <= rings; j++) {
      const k = j / rings;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * TAU;
        const wob = 1 + (noise3(Math.cos(a) * 2.4 + seed, Math.sin(a) * 2.4, 4) - 0.5) * 0.75 * k;
        const px = Math.cos(a) * rx * k * wob, pz = Math.sin(a) * rz * k * wob;
        const y = pageY(x + px) - pageY(x) + SEA - 0.03 + (1 - Math.pow(k, 2.4)) * 0.115;
        positions.push(px, y, pz);
      }
    }
    const row = seg + 1;
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < seg; i++) {
        const a = j * row + i, b = a + row;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    colorize(geo, (p) => {
      const wet = p.y - (pageY(x + p.x) - pageY(x)) < SEA + 0.03;
      return wet ? '#b99a68' : noise3(p.x * 9, p.z * 9, 2) > 0.5 ? '#ecd59c' : '#dfc388';
    });
    g.add(mesh(geo, painted(this.U, { vertexColors: true, rim: 0.1, mottle: 0.18, mottleScale: 12, ao: 0, side: THREE.DoubleSide })));
  }

  buildIslands() {
    const rockMat = painted(this.U, { vertexColors: true, flatShading: true, moss: '#4f8c34', crackle: 0.42, rim: 0.4, mottle: 0.3, mottleScale: 7, ao: 0.45, aoRange: 0.5 });
    const grassMat = painted(this.U, { vertexColors: true, side: THREE.DoubleSide, color: 0x6cae3c, rim: 0.2, ao: 0, sway: 0.016, swayBase: 0.8, cursorBend: 0.08 });
    const flowerMat = painted(this.U, { vertexColors: true, side: THREE.DoubleSide, rim: 0.1, ao: 0 });
    const tuft = grassGeometry();

    const island = (def, delay) => {
      const g = this.plant(def.x, def.z, delay);
      const shake = { g, t: 0 };
      this.shakes.push(shake);
      return [g, shake];
    };
    const addCliffs = (g, x, list) => {
      const geos = [];
      for (const [dx, dz, rad, h, seed] of list) {
        const c = cliff(rad, h, seed);
        const dy = pageY(x + dx) - pageY(x);
        c.translate(dx, dy, dz);
        geos.push(rockColors(c));
        // A turf cap with a few boulders at the foot.
        const cap = flat(jitter(new THREE.IcosahedronGeometry(rad * 0.62, 1), rad * 0.1, 9, seed));
        cap.scale(1, 0.34, 1);
        cap.translate(dx + Math.sin(seed) * rad * 0.22, dy + h, dz + Math.cos(seed) * rad * 0.22);
        geos.push(colorize(cap, () => (noise3(seed, dx * 9, dz * 9) > 0.5 ? '#6ba83a' : '#548f31')));
        // Slabs shouldering out of the face, each with its own turf.
        for (let k = 0; k < 3; k++) {
          const a = seed * 2.9 + k * 2.35;
          const level = 0.28 + k * 0.2;
          const rr = rad * (1 - level * 0.5);
          const slab = cliff(rad * 0.34, h * (0.24 + k * 0.03), seed * 3 + k, { top: 0.6, sides: 5 });
          slab.translate(dx + Math.cos(a) * rr * 0.82, dy + h * level * 0.8, dz + Math.sin(a) * rr * 0.82);
          geos.push(rockColors(slab, 1.04));
          const turf = flat(new THREE.IcosahedronGeometry(rad * 0.19, 0));
          turf.scale(1, 0.4, 1);
          turf.translate(dx + Math.cos(a) * rr * 0.86, dy + h * (level * 0.8 + 0.24 + k * 0.03), dz + Math.sin(a) * rr * 0.86);
          geos.push(colorize(turf, () => '#5a9a34'));
        }
        for (let k = 0; k < 3; k++) {
          const a = seed * 1.7 + k * 2.2;
          const b = rockGeometry(rad * (0.26 + k * 0.07), seed * 7 + k, { sy: 0.8 });
          b.translate(dx + Math.cos(a) * rad * 1.02, dy + SEA + rad * 0.08, dz + Math.sin(a) * rad * 0.95);
          geos.push(rockColors(b, 0.92));
        }
      }
      g.add(mesh(merge(geos), rockMat));
    };
    const greenery = (g, spots, seed) => {
      const r = rng(seed);
      const t = [];
      for (const [x, y, z, rad, n] of spots) {
        for (let i = 0; i < n; i++) {
          const a = r() * TAU, d = Math.sqrt(r()) * rad;
          t.push({ p: [x + Math.cos(a) * d, y - r() * 0.02, z + Math.sin(a) * d], r: [0, r() * TAU, 0], s: r.range(0.065, 0.13) });
        }
      }
      g.add(instanced(tuft, grassMat, t));
    };
    const blooms = (g, list, seed) => {
      const r = rng(seed);
      const t = [];
      for (const [x, y, z, rad, n, color] of list) {
        for (let i = 0; i < n; i++) {
          t.push({ p: [x + r.range(-rad, rad), y + r.range(0, 0.04), z + r.range(-rad, rad)], r: [r.range(-0.4, 0.4), r() * TAU, r.range(-0.4, 0.4)], s: r.range(0.026, 0.045), c: color });
        }
      }
      g.add(instanced(flowerGeometry(), flowerMat, t));
    };
    const at = (g, obj, x, y, z, s = 1) => {
      obj.position.set(x, y, z);
      obj.scale.setScalar(s);
      g.add(obj);
      return obj;
    };

    // Palm Skerry
    {
      const d = ISLANDS[0];
      const [g, shake] = island(d, 0.15);
      this.sand(g, d.x, d.z, 0.72, 0.52, 3);
      addCliffs(g, d.x, [[-0.1, -0.05, 0.3, 1.0, 11], [0.2, 0.02, 0.21, 0.66, 23], [-0.36, 0.1, 0.17, 0.45, 31]]);
      at(g, palm(this.U, { height: 0.34, lean: -0.12, seed: 4, size: 0.4 }), -0.12, 1.02, -0.06);
      at(g, palm(this.U, { height: 0.74, lean: 0.2, seed: 9, size: 0.46 }), 0.4, 0.1, 0.1);
      at(g, palm(this.U, { height: 0.28, lean: -0.2, seed: 15, size: 0.28 }), -0.48, 0.3, 0.14);
      greenery(g, [[-0.1, 1.03, -0.05, 0.18, 16], [0.2, 0.69, 0.02, 0.13, 10], [-0.36, 0.48, 0.1, 0.1, 7], [0.36, 0.12, 0.2, 0.18, 12], [-0.2, 0.12, 0.28, 0.2, 12]], 2);
      blooms(g, [[-0.28, 0.2, 0.3, 0.07, 10, '#e84f96'], [0.12, 0.7, 0.14, 0.05, 5, '#ff9ac4']], 5);
      this.hit(d.name, [d.x, pageY(d.x) + 0.6, d.z], 0.55, (p) => this.rouse(shake, d), { view: { azimuth: -0.62, elevation: 0.44, distance: 7.8 } });
    }
    // Crown Isle
    {
      const d = ISLANDS[1];
      const [g, shake] = island(d, 0.0);
      this.sand(g, d.x, d.z, 0.98, 0.66, 8);
      addCliffs(g, d.x, [
        [-0.04, -0.24, 0.43, 1.72, 5], [-0.52, 0.02, 0.28, 1.02, 17], [0.45, 0.02, 0.31, 0.82, 29],
        [0.08, 0.12, 0.22, 0.62, 41], [-0.24, -0.34, 0.24, 1.3, 53],
      ]);
      const tree = new THREE.Group();
      tree.add(trunk(this.U, { height: 0.34, radius: 0.045, lean: [-0.1, 0.02], seed: 6 }).object);
      tree.add(canopy(this.U, [[-0.12, 0.42, 0.02, 0.2], [0.05, 0.37, 0, 0.13], [-0.27, 0.36, 0.05, 0.12]], { leaf: 0.075, density: 900, seed: 8, palette: ['#1d5030', '#33783a', '#69a844', '#a9d460'] }));
      at(g, tree, -0.56, 1.04, 0.04);
      at(g, palm(this.U, { height: 0.5, lean: 0.14, seed: 21, size: 0.4 }), 0.5, 0.84, 0.0);
      at(g, canopy(this.U, [[0, 0, 0, 0.2], [0.17, -0.06, 0.06, 0.13], [-0.14, -0.08, 0.08, 0.13]], { leaf: 0.065, density: 800, seed: 12, palette: ['#1a5a4a', '#2c8466', '#4fae74', '#8ed092'] }), -0.02, 1.77, -0.2);
      at(g, canopy(this.U, [[0, 0, 0, 0.11], [0.1, -0.03, 0.04, 0.08]], { leaf: 0.055, density: 900, seed: 33 }), 0.3, 0.88, 0.16);
      at(g, canopy(this.U, [[0, 0, 0, 0.1], [-0.08, -0.03, 0.04, 0.08]], { leaf: 0.055, density: 900, seed: 35 }), -0.38, 0.2, 0.4);
      at(g, canopy(this.U, [[0, 0, 0, 0.1], [0.09, -0.02, -0.02, 0.07]], { leaf: 0.055, density: 900, seed: 37 }), 0.66, 0.18, 0.26);
      greenery(g, [[-0.04, 1.74, -0.24, 0.22, 18], [-0.52, 1.05, 0.02, 0.17, 14], [0.45, 0.85, 0.02, 0.18, 14], [0.08, 0.65, 0.12, 0.13, 10],
        [-0.3, 0.12, 0.34, 0.2, 12], [0.4, 0.12, 0.34, 0.24, 14], [0.15, 0.72, 0.12, 0.1, 8]], 11);
      blooms(g, [[0.46, 0.9, 0.1, 0.08, 8, '#ffb13c'], [-0.5, 1.09, 0.14, 0.07, 6, '#ffd45e']], 7);
      const crystalMat = painted(this.U, { color: 0x7fe9ff, emissive: 0x1c8ab0, emissiveIntensity: 1.3, roughness: 0.25, flatShading: true, rim: 1.0, ao: 0 });
      for (const [x, y, z, s] of [[-0.14, 0.33, 0.42, 1], [-0.04, 0.24, 0.46, 0.55]]) {
        const c = new THREE.OctahedronGeometry(0.085, 0);
        c.scale(1, 1.75, 1);
        g.add(mesh(c, crystalMat, { pos: [x, y, z], rot: [0.1, 0.5, -0.12], scale: s }));
      }
      this.hit(d.name, [d.x, pageY(d.x) + 1.0, d.z], 0.75, () => this.rouse(shake, d), { view: { azimuth: -0.22, elevation: 0.4, distance: 9 } });
    }
    // Coral Cay
    {
      const d = ISLANDS[2];
      const [g, shake] = island(d, 0.3);
      this.sand(g, d.x, d.z, 0.62, 0.44, 15);
      addCliffs(g, d.x, [[-0.04, -0.08, 0.2, 0.46, 61], [0.13, -0.02, 0.13, 0.28, 71]]);
      const coralMat = painted(this.U, { vertexColors: true, rim: 0.45, ao: 0, sway: 0.012, swayBase: 0.6, cursorBend: 0.06 });
      at(g, mesh(coral(4, '#f0553c', 0.46), coralMat), 0.36, 0.06, -0.02);
      at(g, mesh(coral(9, '#a64fd0', 0.34), coralMat), -0.36, 0.07, 0.02);
      at(g, mesh(coral(13, '#ff7f9c', 0.21), coralMat), 0.14, 0.09, 0.22);
      at(g, mesh(coral(19, '#ffa340', 0.14), coralMat), -0.22, 0.09, 0.22);
      greenery(g, [[-0.04, 0.47, -0.08, 0.12, 10], [0.13, 0.29, -0.02, 0.09, 6], [-0.1, 0.12, 0.16, 0.18, 9], [0.3, 0.09, 0.14, 0.14, 7]], 19);
      blooms(g, [[-0.04, 0.13, 0.2, 0.12, 6, '#fff0f4']], 9);
      this.hit(d.name, [d.x, pageY(d.x) + 0.3, d.z], 0.45, () => this.rouse(shake, d), { view: { azimuth: -0.5, elevation: 0.5, distance: 6.8 } });
    }
    // The Sentinels
    {
      const d = ISLANDS[3];
      const [g, shake] = island(d, 0.2);
      addCliffs(g, d.x, [[0, -0.04, 0.22, 0.86, 83], [-0.26, 0.12, 0.15, 0.5, 97], [0.2, 0.18, 0.12, 0.3, 101]]);
      greenery(g, [[0, 0.88, -0.04, 0.1, 9], [-0.26, 0.52, 0.12, 0.08, 6]], 29);
      this.hit(d.name, [d.x, pageY(d.x) + 0.5, d.z], 0.36, () => this.rouse(shake, d));
    }
    const stray = SMALL_ROCKS.map(([x, z, r], i) => {
      const g = rockGeometry(r, 200 + i, { sy: 1.15 });
      g.translate(x, pageY(x) + SEA + r * 0.35, z);
      return rockColors(g);
    });
    this.add(mesh(merge(stray), rockMat));
  }

  /**
   * The curling breaker: a barrel profile swept toward the viewer, closed by a
   * painted cross-section so the curl reads from the front.
   */
  buildWave() {
    const outline = [
      [-0.78, 0.0], [-0.48, 0.07], [-0.25, 0.24], [-0.04, 0.46], [0.18, 0.59], [0.4, 0.57], [0.54, 0.45],
      [0.57, 0.3], [0.46, 0.39], [0.31, 0.4], [0.2, 0.3], [0.19, 0.16], [0.29, 0.06], [0.52, 0.0],
    ];
    const center = new THREE.Vector3(0.84, 0, 0.5);
    const f = new THREE.Vector3(-0.93, 0, -0.36).normalize();
    const d = new THREE.Vector3(-0.3, 0, 0.95).normalize();
    const len = 0.95;
    const taper = (u) => smooth(-0.05, 0.62, u) * (1 - 0.06 * smooth(0.75, 1, u));
    const place = (u, pf, py) => {
      const k = taper(u);
      const lean = (u - 0.6) * -0.12;
      const x = center.x + d.x * (u - 0.5) * len + f.x * (pf * (0.55 + 0.45 * k) + lean);
      const z = center.z + d.z * (u - 0.5) * len + f.z * (pf * (0.55 + 0.45 * k) + lean);
      return new THREE.Vector3(x, pageY(x) + SEA - 0.012 + py * k, z);
    };
    const profile = new THREE.SplineCurve(outline.map(([a, b]) => new THREE.Vector2(a, b)));
    const nu = 30, nv = 56;
    const positions = [], uvs = [], idx = [];
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      for (let j = 0; j <= nv; j++) {
        const q = profile.getPoint(j / nv);
        positions.push(...place(u, q.x, q.y).toArray());
        uvs.push(u, j / nv);
      }
    }
    const row = nv + 1;
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = i * row + j, b = a + row;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const sheet = new THREE.BufferGeometry();
    sheet.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    sheet.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    sheet.setIndex(idx);

    const pts = profile.getPoints(56);
    const tris = THREE.ShapeUtils.triangulateShape(pts, []);
    const capPos = [], capUv = [];
    for (const q of pts) {
      capPos.push(...place(1, q.x, q.y).toArray());
      capUv.push(q.x, q.y);
    }
    const cap = new THREE.BufferGeometry();
    cap.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3));
    cap.setAttribute('uv', new THREE.Float32BufferAttribute(capUv, 2));
    cap.setIndex(tris.flat());

    this.waveSwell = { value: 0 };
    const vertex = /* glsl */ `
      uniform float uSwell;
      varying vec2 vUv; varying vec3 vP;
      void main(){
        vUv = uv;
        vec3 p = position;
        float k = clamp((p.y - 0.7) * 1.8, 0.0, 1.0);
        p.y += sin(uTime * 2.1 + p.z * 5.0) * 0.022 * k + uSwell * 0.2 * k;
        p.x += cos(uTime * 1.7 + p.z * 4.0) * 0.022 * k;
        vec4 w = modelMatrix * vec4(p, 1.0);
        vP = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `;
    const make = (fragment, extra = {}) => fxMaterial(this.U, {
      side: THREE.DoubleSide, vertex, fragment, uniforms: { uSwell: this.waveSwell, ...extra },
    });
    const sheetMat = make(/* glsl */ `
      varying vec2 vUv; varying vec3 vP;
      void main(){
        float e = lgRevealEdge(vP);
        float u = vUv.x, v = vUv.y;
        float n = fbm3(vec3(u * 6.0, v * 6.0 - uTime * 0.8, 1.0));
        float up = smoothstep(0.0, 0.42, v);
        vec3 col = mix(vec3(0.008, 0.13, 0.25), vec3(0.025, 0.36, 0.42), up);
        col = mix(col, vec3(0.16, 0.68, 0.58), smoothstep(0.26, 0.5, v));
        // The shadowed barrel under the lip.
        col = mix(col, vec3(0.004, 0.11, 0.2), smoothstep(0.62, 0.78, v));
        float streak = vnoise(vec3(u * 22.0 + n * 2.0, v * 2.5 - uTime * 0.5, 3.0));
        col = mix(col, vec3(0.5, 0.9, 0.84), smoothstep(0.64, 0.84, streak) * up * 0.75);
        float foam = smoothstep(0.1, 0.02, abs(v - 0.53) - (n - 0.5) * 0.2);
        foam = max(foam, smoothstep(0.08, 0.0, v - (n - 0.45) * 0.25) * 0.5);
        col = mix(col, vec3(0.86, 0.97, 0.98), foam);
        gl_FragColor = vec4(col + uEdge * e * 3.0, 1.0);
      }
    `);
    const capMat = make(/* glsl */ `
      uniform vec2 uLine[${outline.length}];
      varying vec2 vUv; varying vec3 vP;
      void main(){
        float e = lgRevealEdge(vP);
        vec2 p = vUv;
        float dist = 10.0, arc = 0.0;
        for (int i = 0; i < ${outline.length - 1}; i++) {
          vec2 a = uLine[i], b = uLine[i + 1], ab = b - a;
          float t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
          float d = length(p - a - ab * t);
          if (d < dist) { dist = d; arc = (float(i) + t) / ${(outline.length - 1).toFixed(1)}; }
        }
        float n = fbm3(vec3(p * 9.0, uTime * 0.7));
        vec3 col = mix(vec3(0.007, 0.12, 0.24), vec3(0.04, 0.46, 0.48), smoothstep(0.0, 0.46, p.y));
        // Bands that follow the curl, as an illustrator would draw them.
        float bands = sin(dist * 95.0 - uTime * 3.0 + n * 5.0 + arc * 7.0);
        col = mix(col, vec3(0.32, 0.82, 0.78), smoothstep(0.55, 0.95, bands) * smoothstep(0.17, 0.03, dist) * 0.85);
        float crest = smoothstep(0.1, 0.34, arc) * smoothstep(0.86, 0.6, arc);
        float foam = smoothstep(0.012, 0.0, dist - 0.012 - crest * (0.03 + (n - 0.4) * 0.12));
        col = mix(col, vec3(0.9, 0.99, 1.0), foam);
        gl_FragColor = vec4(col + uEdge * e * 3.0, 1.0);
      }
    `, { uLine: { value: outline.map(([a, b]) => new THREE.Vector2(a, b)) } });
    this.add(new THREE.Mesh(sheet, sheetMat), new THREE.Mesh(cap, capMat));

    const lip = [];
    for (let i = 0; i < 12; i++) lip.push(place(0.35 + (i / 11) * 0.65, 0.57, 0.33));
    this.add(particles(this.U, {
      count: 150,
      shape: 'drop',
      blending: THREE.NormalBlending,
      seed: 44,
      uniforms: { uLip: { value: lip }, uDir: { value: f } },
      motion: `
        uniform vec3 uLip[12];
        uniform vec3 uDir;
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float t = fract(uTime * (0.8 + s.w * 0.6) + s.z) * 0.5;
          int k = int(floor(s.x * 12.0));
          p = uLip[k] + uDir * t * (0.25 + s.y * 0.5) + vec3((s.w - 0.5) * 0.12, t * (0.4 + s.y * 0.8) - 2.8 * t * t, 0.0);
          size = 0.016 + 0.032 * s.y * s.y;
          col = vec4(0.88, 0.99, 1.0, 1.0 - t / 0.5);
        }
      `,
    }));
    this.hit('The Standing Wave', [center.x - 0.1, pageY(center.x) + 0.38, center.z + 0.2], 0.42, () => {
      this.swell = 1;
      for (const p of [lip[2], lip[6], lip[10]]) this.splash.fire(p, 1);
      this.ripple(center.x - 0.45, center.z + 0.2, 1);
    });
  }

  buildFalls() {
    const feet = [];
    for (const spec of [
      { edge: 'left', at: 0.12, width: 0.5, seed: 1 },
      { edge: 'front', at: -0.92, width: 0.55, seed: 2 },
      { edge: 'front', at: 1.86, width: 0.5, seed: 3 },
      { edge: 'right', at: -0.35, width: 0.36, seed: 4 },
    ]) {
      const w = waterfall(this.U, spec);
      this.add(w.mesh);
      feet.push(w.foot);
    }
    this.add(fallSpray(this.U, feet));
  }

  /** Crests of water thrown up at the margins of the pages. */
  buildSplashCurls() {
    const mat = fxMaterial(this.U, {
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertex: /* glsl */ `
        attribute float aAlong;
        varying vec2 vUv; varying float vA; varying vec3 vP;
        void main(){
          vUv = uv; vA = aAlong;
          vec3 p = position;
          p.y += sin(uTime * 2.4 + position.x * 5.0 + position.z * 7.0) * 0.045 * aAlong;
          p.x += cos(uTime * 1.9 + position.y * 6.0) * 0.025 * aAlong;
          vec4 w = modelMatrix * vec4(p, 1.0);
          vP = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragment: /* glsl */ `
        varying vec2 vUv; varying float vA; varying vec3 vP;
        void main(){
          float e = lgRevealEdge(vP);
          float across = abs(vUv.y - 0.5) * 2.0;
          float n = fbm3(vec3(vUv.x * 4.0 - uTime * 1.5, vUv.y * 5.0, 6.0));
          vec3 col = mix(vec3(0.03, 0.30, 0.44), vec3(0.28, 0.74, 0.76), smoothstep(0.1, 0.6, vA + n - 0.5));
          float foam = max(smoothstep(0.55, 0.9, across + (n - 0.5) * 0.7), smoothstep(0.62, 0.9, vA + (n - 0.5) * 0.5));
          col = mix(col, vec3(0.92, 1.0, 1.0), foam);
          if (across > 0.6 && n < 0.4 + (vA - 0.5) * 0.3) discard;
          gl_FragColor = vec4(col + uEdge * e * 3.0, (0.55 + 0.4 * foam) * smoothstep(0.0, 0.08, vA));
        }
      `,
    });
    const curl = (pts, width, normal) => ribbon(pts, (t) => width * Math.pow(1 - t, 0.62) * (0.75 + 0.25 * Math.sin(t * 9 + 1)) + 0.012, {
      segments: 36, across: 8, bulge: 0.2, normalFn: () => normal,
    });
    const front = new THREE.Vector3(-0.2, 0.2, 1).normalize();
    const geos = [
      curl([[2.5, 0.6, 0.35], [2.88, 0.82, 0.24], [3.06, 1.16, 0.12], [2.98, 1.46, 0.0], [2.76, 1.52, -0.08], [2.66, 1.38, -0.1]], 0.66, front),
      curl([[2.72, 0.6, -0.15], [3.02, 0.9, -0.28], [3.16, 1.1, -0.44], [3.06, 1.26, -0.56]], 0.34, front),
      curl([[2.62, 0.62, 0.6], [2.96, 0.78, 0.66], [3.12, 0.96, 0.66], [3.06, 1.1, 0.64]], 0.3, front),
      curl([[-2.5, 0.6, -0.82], [-2.88, 0.84, -0.98], [-3.0, 1.18, -1.1], [-2.86, 1.45, -1.18], [-2.64, 1.46, -1.2], [-2.58, 1.34, -1.2]], 0.56, front),
      curl([[-2.64, 0.6, -0.4], [-2.96, 0.82, -0.46], [-3.08, 1.04, -0.5], [-2.98, 1.16, -0.52]], 0.3, front),
    ];
    const m = new THREE.Mesh(merge(geos, ['position', 'normal', 'uv', 'aAlong']), mat);
    m.renderOrder = 5;
    this.add(m);
  }

  buildAir() {
    // Hanging droplets, a few large enough to catch the light as glass.
    const glass = fxMaterial(this.U, {
      transparent: true,
      depthWrite: false,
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
        varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main(){
          float e = lgRevealEdge(vP);
          vec3 n = normalize(vN), v = normalize(vV);
          float f = pow(1.0 - max(dot(n, v), 0.0), 1.8);
          float h = pow(max(dot(reflect(-normalize(vec3(-0.5, 0.8, 0.5)), n), v), 0.0), 30.0);
          vec3 col = mix(vec3(0.07, 0.35, 0.48), vec3(0.65, 0.95, 1.0), f) + h * 2.0;
          gl_FragColor = vec4(col + uEdge * e, 0.22 + f * 0.7 + h);
        }
      `,
    });
    const drop = new THREE.SphereGeometry(1, 20, 14);
    const dp = drop.attributes.position;
    for (let i = 0; i < dp.count; i++) {
      const y = dp.getY(i);
      if (y > 0) {
        dp.setX(i, dp.getX(i) * (1 - y * y * 0.55));
        dp.setZ(i, dp.getZ(i) * (1 - y * y * 0.55));
        dp.setY(i, y * 1.7);
      }
    }
    drop.computeVertexNormals();
    this.drops = [
      [2.32, 2.55, -0.55, 0.12, 0.6], [2.62, 2.08, -0.4, 0.05, 0.3], [2.74, 1.82, -0.1, 0.035, 0],
      [-2.9, 1.9, -0.9, 0.05, -0.3], [-2.66, 1.55, 0.9, 0.04, 0], [-3.22, 0.55, 0.9, 0.055, 0],
      [3.2, 0.9, 0.9, 0.045, 0], [-0.4, 0.15, 2.35, 0.04, 0], [1.2, 2.5, -1.3, 0.035, 0.4], [2.95, 1.7, 0.4, 0.03, 0],
    ].map(([x, y, z, s, tilt], i) => {
      const m = new THREE.Mesh(drop, glass);
      m.position.set(x, y, z);
      m.scale.setScalar(s);
      m.rotation.z = -tilt;
      m.renderOrder = 7;
      this.add(m);
      return { m, y, phase: i * 2.3 };
    });
    this.add(particles(this.U, {
      count: 120,
      shape: 'drop',
      blending: THREE.NormalBlending,
      seed: 12,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float side = s.x < 0.5 ? -1.0 : 1.0;
          float h = fract(uTime * (0.09 + s.w * 0.08) + s.z);
          p = vec3(side * (2.35 + s.y * 1.0), 0.45 + h * 1.8 * s.w, (fract(s.x * 7.31) - 0.5) * 3.6);
          p.x += side * sin(h * 3.14159) * 0.2;
          size = 0.022 + 0.04 * s.y * s.y;
          col = vec4(0.8, 0.96, 1.0, sin(h * 3.14159) * 0.9);
        }
      `,
    }));
    this.add(particles(this.U, {
      count: 40,
      shape: 'star',
      seed: 23,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          p = vec3((s.x - 0.5) * 7.0, 0.7 + s.y * 2.6, (s.z - 0.5) * 3.8);
          float tw = pow(max(0.0, sin(uTime * (0.7 + s.w) + s.w * 60.0)), 6.0);
          size = 0.06 + 0.1 * s.w * s.w;
          col = vec4(0.45, 1.1, 1.25, tw * 0.8);
        }
      `,
    }));
    this.add(particles(this.U, {
      count: 26,
      shape: 'puff',
      blending: THREE.NormalBlending,
      seed: 25,
      order: 3,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float side = s.x < 0.5 ? -1.0 : 1.0;
          p = vec3(side * (3.0 + s.y * 0.7), -0.8 + s.z * 0.5, (s.w - 0.5) * 3.2);
          p.x += sin(uTime * 0.3 + s.w * 20.0) * 0.2;
          size = 0.8 + s.y * 0.8;
          col = vec4(0.07, 0.18, 0.24, 0.1);
        }
      `,
    }));
  }

  buildFish() {
    const mat = painted(this.U, { vertexColors: true, rim: 0.6, ao: 0, roughness: 0.4, metalness: 0.2, side: THREE.DoubleSide });
    const body = new THREE.SphereGeometry(0.1, 14, 10);
    body.scale(1.7, 0.85, 0.5);
    const tail = new THREE.BufferGeometry();
    tail.setAttribute('position', new THREE.Float32BufferAttribute([-0.15, 0, 0, -0.29, 0.085, 0, -0.25, 0, 0, -0.15, 0, 0, -0.25, 0, 0, -0.29, -0.085, 0], 3));
    const fin = new THREE.BufferGeometry();
    fin.setAttribute('position', new THREE.Float32BufferAttribute([0.05, 0.07, 0, -0.08, 0.15, 0, -0.08, 0.06, 0], 3));
    tail.computeVertexNormals();
    fin.computeVertexNormals();
    const geo = merge([body, tail, fin], ['position', 'normal']);
    colorize(geo, (p) => (p.y > 0.025 ? '#ff8a2a' : p.x < -0.15 ? '#ffb84a' : p.x > 0.09 && p.x < 0.115 ? '#fff2d0' : '#ffc35e'));
    this.fish = [0, 1, 2].map(() => {
      const m = mesh(geo, mat);
      m.visible = false;
      this.add(m);
      return { m, t: 1, from: new THREE.Vector3(), to: new THREE.Vector3(), height: 0.6, dur: 1.1 };
    });
    this.nextFish = 0;
  }

  leap(x, z) {
    const f = this.fish[this.nextFish++ % this.fish.length];
    const a = Math.random() * TAU;
    const tx = clamp(x + Math.cos(a) * 0.65, -2.3, 2.3);
    const tz = clamp(z + Math.sin(a) * 0.5, -1.4, 1.4);
    f.from.set(x, pageY(x) + SEA, z);
    f.to.set(tx, pageY(tx) + SEA, tz);
    f.t = 0;
    f.height = 0.6 + Math.random() * 0.35;
    f.landed = false;
    this.splash.fire(f.from, 0.7);
    this.ripple(x, z, 0.8);
  }

  buildBursts() {
    this.splash = this.addBurst(burst(this.U, {
      count: 90,
      shape: 'drop',
      blending: THREE.NormalBlending,
      life: 1.4,
      pool: 6,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float t = uTime - uStart - s.w * 0.1;
          float a = s.x * 6.2831;
          float sp = (0.15 + s.y * 0.85) * uPower;
          vec3 v = vec3(cos(a) * sp, (0.9 + s.z * 2.1) * uPower, sin(a) * sp);
          p = uOrigin + v * t + vec3(0.0, -2.9 * t * t, 0.0);
          size = (0.025 + 0.06 * s.y * s.z) * step(0.0, t);
          col = vec4(0.82, 0.97, 1.0, (1.0 - smoothstep(0.7, 1.2, t)) * step(uOrigin.y - 0.06, p.y));
        }
      `,
    }));
  }

  ripple(x, z, strength = 1) {
    this.ripples[this.nextRipple++ % this.ripples.length].set(x, z, this.U.uTime.value, strength);
  }

  rouse(shake, def) {
    shake.t = 1;
    this.ripple(def.x, def.z, 1);
    this.splash.fire(new THREE.Vector3(def.x + def.r * 0.7, pageY(def.x) + SEA, def.z + def.r * 0.5), 0.8);
    this.splash.fire(new THREE.Vector3(def.x - def.r * 0.7, pageY(def.x) + SEA, def.z + def.r * 0.3), 0.8);
  }

  cast(point) {
    this.ripple(point.x, point.z, 1.25);
    this.splash.fire(new THREE.Vector3(point.x, pageY(point.x) + SEA, point.z), 1);
    this.leap(point.x, point.z);
  }

  update(dt, time) {
    super.update(dt, time);
    this.swell = Math.max(0, (this.swell || 0) - dt * 0.8);
    this.waveSwell.value = Math.sin(this.swell * Math.PI);
    for (const s of this.shakes) {
      if (s.t <= 0) continue;
      s.t = Math.max(0, s.t - dt * 0.9);
      s.g.rotation.z = Math.sin(s.t * 26) * 0.035 * s.t;
      s.g.rotation.x = Math.cos(s.t * 21) * 0.02 * s.t;
    }
    for (const d of this.drops) {
      d.m.position.y = d.y + Math.sin(time * 0.9 + d.phase) * 0.1;
    }
    if (time > this.nextLeap && this.reveal >= 1) {
      this.nextLeap = time + 4.5 + Math.random() * 4;
      const spots = [[-0.4, 0.15], [0.1, -0.7], [-0.7, -0.35], [0.4, 1.35], [-2.0, 0.7]];
      const [x, z] = spots[Math.floor(Math.random() * spots.length)];
      this.leap(x, z);
    }
    for (const f of this.fish) {
      if (f.t >= 1) {
        f.m.visible = false;
        continue;
      }
      f.t = Math.min(1, f.t + dt / f.dur);
      const k = f.t;
      f.m.visible = k < 1;
      f.m.position.lerpVectors(f.from, f.to, k);
      f.m.position.y += Math.sin(k * Math.PI) * f.height;
      const dx = f.to.x - f.from.x, dz = f.to.z - f.from.z;
      const dy = Math.cos(k * Math.PI) * Math.PI * f.height + (f.to.y - f.from.y);
      f.m.rotation.set(0, Math.atan2(-dz, dx), 0);
      f.m.rotateZ(Math.atan2(dy, Math.hypot(dx, dz)));
      if (k >= 1 && !f.landed) {
        f.landed = true;
        this.splash.fire(f.to, 0.7);
        this.ripple(f.to.x, f.to.z, 0.8);
      }
    }
  }
}

import * as THREE from 'three';
import { Realm } from './realm.js';
import { painted, fxMaterial } from '../core/materials.js';
import { particles, flames, burst } from '../core/particles.js';
import {
  pageSurface, voronoiCells, stonePrism, ribbon, merge, colorize, setGlow, rockGeometry, jitter, flat, mesh,
} from '../core/geometry.js';
import { pageY, PAGE, PEDESTAL_TOP } from '../core/layout.js';
import { rng, noise3, distToPath, clamp, smooth, lerp, TAU } from '../core/math.js';

const VOLCANO = { x: 0.84, z: -0.62, r: 1.38, h: 1.64 };

const RIVERS = [
  [[0.5, -0.45], [-0.05, -0.52], [-0.55, -0.22], [-1.15, 0.1], [-1.75, 0.55], [-2.4, 0.72], [-2.8, 0.86]],
  [[0.6, -0.15], [0.12, 0.2], [-0.32, 0.38], [-0.6, 0.85], [-0.92, 1.28], [-1.05, 1.84]],
  [[1.2, 0.05], [1.2, 0.5], [1.55, 0.82], [1.52, 1.3], [1.75, 1.84]],
  [[1.55, -0.2], [2.05, 0.2], [2.35, 0.72], [2.8, 0.9]],
  [[-0.55, -0.22], [-0.9, -0.75], [-1.45, -0.95], [-2.2, -0.62], [-2.8, -0.68]],
];

const LAVA = /* glsl */ `
  vec3 lava(float h){
    vec3 c = mix(vec3(0.05, 0.006, 0.003), vec3(0.34, 0.018, 0.001), smoothstep(0.05, 0.32, h));
    c = mix(c, vec3(0.92, 0.085, 0.002), smoothstep(0.3, 0.56, h));
    c = mix(c, vec3(1.25, 0.24, 0.004), smoothstep(0.58, 0.86, h));
    c = mix(c, vec3(1.8, 0.72, 0.05), smoothstep(0.92, 1.18, h));
    return c;
  }
`;

function riverDistance(x, z) {
  let d = Infinity;
  for (const r of RIVERS) d = Math.min(d, distToPath(x, z, r)[0]);
  return d;
}

/** Molten ribbon with flowing crust; uv.x runs downhill. */
function flowMaterial(U, boost = 1) {
  return fxMaterial(U, {
    side: THREE.DoubleSide,
    uniforms: { uBoost: { value: boost } },
    vertex: /* glsl */ `
      attribute float aAlong;
      varying vec2 vUv; varying vec3 vP; varying float vAlong;
      void main(){
        vUv = uv; vAlong = aAlong;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vP = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragment: /* glsl */ `
      uniform float uBoost;
      varying vec2 vUv; varying vec3 vP; varying float vAlong;
      ${LAVA}
      void main(){
        float e = lgRevealEdge(vP);
        float across = abs(vUv.y - 0.5) * 2.0;
        float n = fbm3(vec3(vUv.x * 3.1 - uTime * 0.85, vUv.y * 2.6, uTime * 0.1));
        float n2 = vnoise(vec3(vUv.x * 9.0 - uTime * 2.1, vUv.y * 5.0, 4.0));
        if (across + (n - 0.5) * 0.7 > 0.98) discard;
        float h = (1.0 - across * across) * 0.3 + (n - 0.5) * 1.5 + 0.43 + (n2 - 0.5) * 0.5;
        // Thin bright filaments and drifting dark crust.
        float fil = 1.0 - abs(vnoise(vec3(vUv.x * 4.5 - uTime * 1.2, vUv.y * 3.5 + n * 2.0, 8.0)) - 0.5) * 2.0;
        h += smoothstep(0.86, 1.0, fil) * 0.42;
        float crust = smoothstep(0.62, 0.74, vnoise(vec3(vUv.x * 6.0 - uTime * 0.6, vUv.y * 4.0, 13.0))) * smoothstep(0.1, 0.5, across);
        h = mix(h, 0.18, crust * 0.85);
        h += smoothstep(0.66, 0.96, across) * 0.16;
        vec3 col = lava(h) * uBoost;
        float cd = length(vP.xz - uCursor.xz);
        col *= 1.0 + smoothstep(0.7, 0.0, cd) * 0.7;
        gl_FragColor = vec4(col + uEdge * e * 3.0, 1.0);
      }
    `,
  });
}

function volcanoRadius(a, t) {
  const ridge = Math.pow(Math.abs(Math.sin(a * 4.0 + noise3(a * 2.0, t * 2, 3) * 2.6)), 0.55);
  const base = 0.23 + (VOLCANO.r - 0.23) * Math.pow(1 - t, 1.55);
  const lumps = (noise3(Math.cos(a) * 4 + 7, t * 7, Math.sin(a) * 4) - 0.5) * 0.34;
  return base * (1 + (ridge - 0.62) * 0.8 * (1 - t * 0.5) + lumps * 1.3);
}

function volcanoPoint(a, t, out = 0) {
  const r = volcanoRadius(a, t) + out;
  const x = VOLCANO.x + Math.cos(a) * r;
  const z = VOLCANO.z + Math.sin(a) * r * 0.88;
  const y = lerp(pageY(x), pageY(VOLCANO.x), smooth(0, 0.5, t)) + t * VOLCANO.h - 0.03;
  return [x, y, z];
}

const STREAMS = [
  { a: 1.95, w: 0.2, wig: 0.28 },
  { a: 2.75, w: 0.13, wig: 0.34 },
  { a: 0.98, w: 0.17, wig: 0.22 },
  { a: 0.2, w: 0.1, wig: 0.3 },
  { a: 3.9, w: 0.09, wig: 0.3 },
];
const streamAngle = (s, t) => s.a + Math.sin(t * 7 + s.a * 3) * s.wig * (1 - t) + (noise3(t * 6, s.a * 5) - 0.5) * 0.3 * (1 - t);

export class FireRealm extends Realm {
  constructor(ctx) {
    super(ctx, { rim: '#ff5a14', edge: '#ff8a1e' });
    this.pulse = new THREE.Vector4(0, 0, -100, 0);
    this.erupt = -100;
    this.buildGround();
    this.buildBlocks();
    this.buildRivers();
    this.buildVolcano();
    this.buildSpikes();
    this.buildFloatingRocks();
    this.buildAtmosphere();
    this.buildBursts();
    this.lights = [
      { pos: new THREE.Vector3(0.7, 2.85, 0.1), color: new THREE.Color('#ff6a14'), intensity: 2.8, distance: 5 },
      { pos: new THREE.Vector3(-0.8, 1.2, 0.9), color: new THREE.Color('#ff4a08'), intensity: 0.9, distance: 3.5 },
      { pos: new THREE.Vector3(-1.5, 1.6, -0.9), color: new THREE.Color('#ff6a14'), intensity: 1.3, distance: 3.5 },
    ];
    this.baseIntensity = this.lights.map((l) => l.intensity);
  }

  buildGround() {
    const geo = pageSurface({ x0: -2.52, x1: 2.52, z0: -1.66, z1: 1.66, lift: 0.03, ragged: 0.24, corner: 0.95, seed: 12 });
    const pos = geo.attributes.position;
    const river = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) river[i] = riverDistance(pos.getX(i), pos.getZ(i));
    geo.setAttribute('aRiver', new THREE.BufferAttribute(river, 1));
    const mat = fxMaterial(this.U, {
      uniforms: { uPulse: { value: this.pulse } },
      vertex: /* glsl */ `
        attribute float aEdge; attribute float aRiver;
        varying vec3 vP; varying float vE; varying float vR;
        void main(){
          vE = aEdge; vR = aRiver;
          vec4 w = modelMatrix * vec4(position, 1.0);
          vP = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragment: /* glsl */ `
        uniform vec4 uPulse;
        varying vec3 vP; varying float vE; varying float vR;
        ${LAVA}
        void main(){
          if (vE < 0.0) discard;
          float edgeGlow = lgRevealEdge(vP);
          vec2 p = vP.xz;
          vec2 warp = vec2(fbm2o(vec3(p * 2.0, uTime * 0.14)), fbm2o(vec3(p * 2.0 + 5.2, uTime * 0.14)));
          float n = fbm3(vec3(p * 3.0 + warp * 2.4, uTime * 0.09));
          float heat = smoothstep(0.4, 0.02, vR) * 0.4 + (n - 0.5) * 1.5 + 0.47;
          vec3 col = lava(heat) * 0.85;
          // Charred paper around the molten field, with a smouldering lip.
          float inner = smoothstep(0.07, 0.3, vE + (n - 0.5) * 0.22);
          vec3 char_ = vec3(0.028, 0.014, 0.01) * (0.5 + 1.2 * fbm2o(vec3(p * 9.0, 1.0)));
          col = mix(char_, col, inner);
          float lip = smoothstep(0.045, 0.0, abs(vE - 0.045)) * smoothstep(0.42, 0.75, vnoise(vec3(p * 7.0, uTime * 0.7)));
          col += vec3(1.1, 0.2, 0.01) * lip;
          float cd = length(p - uCursor.xz);
          col += vec3(1.1, 0.28, 0.01) * smoothstep(0.65, 0.0, cd) * (0.35 + n);
          float age = uTime - uPulse.z;
          if (age < 2.0) {
            float d = length(p - uPulse.xy);
            float front = (d - age * 1.5) * 9.0;
            col += vec3(3.0, 1.1, 0.1) * exp(-front * front) * (1.0 - age / 2.0) * uPulse.w;
          }
          gl_FragColor = vec4(col + uEdge * edgeGlow * 3.0, 1.0);
        }
      `,
    });
    this.add(new THREE.Mesh(geo, mat));
  }

  buildBlocks() {
    const r = rng(404);
    const bounds = [-2.55, -1.62, 2.55, 1.66];
    const seeds = [];
    const step = 0.45;
    for (let j = 0; j * step < bounds[3] - bounds[1]; j++) {
      for (let i = 0; i * step < bounds[2] - bounds[0]; i++) {
        seeds.push([
          bounds[0] + (i + 0.5 + (j % 2) * 0.35) * step + r.range(-0.1, 0.1),
          bounds[1] + (j + 0.5) * step + r.range(-0.1, 0.1),
        ]);
      }
    }
    const cells = voronoiCells(seeds, bounds);
    const geos = [];
    cells.forEach((poly, i) => {
      if (poly.length < 3) return;
      const [x, z] = seeds[i];
      const dv = Math.hypot(x - VOLCANO.x, (z - VOLCANO.z) / 0.88);
      if (dv < VOLCANO.r * 0.82) return;
      const dr = riverDistance(x, z);
      if (dr < 0.135) return;
      const corner = Math.hypot(Math.max(0, Math.abs(x) - 1.75), Math.max(0, Math.abs(z) - 0.95));
      if (corner > 0.68 || (corner > 0.5 && r() < 0.5)) return;
      let cx = 0, cz = 0;
      for (const p of poly) { cx += p[0] / poly.length; cz += p[1] / poly.length; }
      const gap = dr < 0.36 ? 0.88 : 0.95;
      const shrunk = poly.map(([px, pz]) => {
        let sx = cx + (px - cx) * gap, sz = cz + (pz - cz) * gap;
        // Keep banks clear of the molten channels.
        const d = riverDistance(sx, sz);
        if (d < 0.11) {
          const k = clamp((0.11 - d) * 4);
          sx = lerp(sx, cx, k);
          sz = lerp(sz, cz, k);
        }
        return [sx, sz];
      });
      let h = 0.15 + r() * 0.22;
      if (x < -0.9 && z < -0.7) h += r() * 0.12;
      if (dv < VOLCANO.r + 0.2) h += 0.14;
      if (Math.abs(z) > 1.35 || Math.abs(x) > 2.2) h *= 0.62;
      // Break each straight side so the blocks read as fractured basalt.
      const broken = shrunk.flatMap(([px, pz], k) => {
        const [qx, qz] = shrunk[(k + 1) % shrunk.length];
        const mx = lerp(px, qx, r.range(0.35, 0.65)), mz = lerp(pz, qz, r.range(0.35, 0.65));
        const pull = r.range(-0.02, 0.07);
        return [[px, pz], [lerp(mx, cx, pull), lerp(mz, cz, pull)]];
      });
      const g = stonePrism(broken, h, { inset: 0.87, bevel: 0.055, tilt: [r.range(-0.11, 0.11), r.range(-0.11, 0.11)], crag: 0.038, rand: r });
      const tone = r.range(0.8, 1.2);
      const heat = clamp(1.1 - dr * 1.5, 0.28, 1);
      colorize(g, (p, n) => {
        const top = n.y > 0.8;
        return new THREE.Color(top ? '#3c4252' : n.y > 0.4 ? '#68667a' : '#14101a').multiplyScalar(tone).getHex();
      });
      setGlow(g, (p) => {
        const above = p.y - pageY(p.x);
        return Math.pow(clamp(1 - above / (h * 0.95)), 2.4) * heat;
      });
      geos.push(g);
    });
    const geo = merge(geos, ['position', 'normal', 'color', 'aGlow']);
    const mat = painted(this.U, {
      vertexColors: true, flatShading: true, glow: '#000000', flicker: true, crackle: 0.6,
      rim: 0.1, mottle: 0.45, mottleScale: 6.5, ao: 0, roughness: 0.6, metalness: 0.14,
    });
    mat.userData.uniforms.uGlowColor.value.setRGB(0.95, 0.13, 0.004);
    this.add(mesh(geo, mat));
  }

  buildRivers() {
    const mat = flowMaterial(this.U, 1);
    const geos = [];
    RIVERS.forEach((path, i) => {
      const pts = path.map(([x, z], k) => [x, pageY(x) + 0.062 + (k === 0 ? 0.04 : 0) + i * 0.002, z]);
      geos.push(ribbon(pts, (t) => (i === 4 ? 0.2 : 0.27) + Math.sin(t * 9 + i) * 0.055 + smooth(0.75, 1, t) * 0.12, { segments: 70, across: 6 }));
    });
    // Molten pools where the rivers spill.
    for (const [x, z, w] of [[-2.42, 0.78, 0.62], [-0.98, 1.5, 0.52], [1.66, 1.5, 0.46], [-0.3, 0.35, 0.34]]) {
      const pts = [-1, -0.35, 0.35, 1].map((k) => [x + k * w * 0.6, pageY(x + k * w * 0.6) + 0.07, z + k * 0.04]);
      geos.push(ribbon(pts, (t) => w * 0.75 * Math.sin(clamp(t, 0.06, 0.94) * Math.PI), { segments: 24, across: 8 }));
    }
    this.add(new THREE.Mesh(merge(geos, ['position', 'normal', 'uv', 'aAlong']), mat));

    // Overflows pouring down the page block and past the boards.
    const drips = [];
    const tips = [];
    const drip = (edge, at, len, width) => {
      let pts, n;
      if (edge === 'front') {
        const y = pageY(at), D = PAGE.halfD;
        pts = [
          [at, y + 0.06, D - 0.24], [at, y + 0.07, D + 0.03], [at + 0.01, y - 0.14, D + 0.09],
          [at - 0.01, 0.17, D + 0.2], [at + 0.01, -0.03, D + 0.23], [at, -len, D + 0.23],
        ];
        n = new THREE.Vector3(0, 0.4, 1).normalize();
        tips.push(new THREE.Vector3(at, -len, D + 0.23));
      } else {
        const s = edge === 'left' ? -1 : 1;
        const y = pageY(PAGE.halfW);
        pts = [
          [s * 2.5, y + 0.06, at], [s * 2.83, y + 0.08, at], [s * 2.89, y - 0.14, at + 0.01],
          [s * 3.04, 0.17, at - 0.01], [s * 3.08, -0.03, at], [s * 3.08, -len, at],
        ];
        n = new THREE.Vector3(s, 0.4, 0).normalize();
        tips.push(new THREE.Vector3(s * 3.08, -len, at));
      }
      drips.push(ribbon(pts, (t) => {
        const neck = lerp(width, width * 0.2, smooth(0.08, 0.72, t));
        const bulb = width * 0.26 * smooth(0.78, 0.92, t);
        return (neck + bulb) * (1 - smooth(0.94, 1, t));
      }, { segments: 48, across: 6, bulge: 0.22, normalFn: () => n }));
    };
    drip('left', 0.86, 0.5, 0.42);
    drip('front', -1.05, 0.55, 0.4);
    drip('front', 1.75, 0.34, 0.34);
    drip('right', 0.9, 0.26, 0.28);
    drip('front', -0.72, 0.02, 0.15);
    drip('front', 2.12, 0.1, 0.13);
    this.add(new THREE.Mesh(merge(drips, ['position', 'normal', 'uv', 'aAlong']), flowMaterial(this.U, 0.98)));

    const falling = tips.slice(0, 4);
    this.add(particles(this.U, {
      count: 16,
      shape: 'glow',
      uniforms: { uTips: { value: falling } },
      motion: `
        uniform vec3 uTips[4];
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          int k = int(floor(id * 4.0));
          float h = fract(uTime * 0.55 + s.z);
          p = uTips[k] - vec3(0.0, h * h * (uTips[k].y - (${PEDESTAL_TOP.toFixed(2)})), 0.0);
          size = 0.1 + 0.05 * s.w;
          vel = vec3(0.0, -h * 1.4, 0.0);
          col = vec4(1.8, 0.45, 0.02, smoothstep(0.0, 0.08, h));
        }
      `,
    }));
  }

  buildVolcano() {
    const g = this.plant(VOLCANO.x, VOLCANO.z, 0.15);
    const radial = 34, rows = 10;
    const positions = [], glow = [], idx = [];
    for (let j = 0; j <= rows; j++) {
      const t = j / rows;
      for (let i = 0; i <= radial; i++) {
        const a = (i % radial) / radial * TAU;
        const p = volcanoPoint(a, t);
        if (j === rows) p[1] += (noise3(a * 5, 2) - 0.35) * 0.34;
        positions.push(p[0] - VOLCANO.x, p[1] - pageY(VOLCANO.x), p[2] - VOLCANO.z);
        let k = 0;
        for (const s of STREAMS) {
          const d = Math.abs(Math.atan2(Math.sin(a - streamAngle(s, t)), Math.cos(a - streamAngle(s, t))));
          k = Math.max(k, smooth(0.34, 0.06, d) * 0.55);
        }
        k = Math.max(k, smooth(0.86, 1.0, t) * 0.9, smooth(0.12, 0, t) * 0.32);
        glow.push(k);
      }
    }
    const row = radial + 1;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < radial; i++) {
        const a = j * row + i, b = a + row;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    let geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('aGlow', new THREE.Float32BufferAttribute(glow, 1));
    geo.setIndex(idx);
    geo = geo.toNonIndexed();
    geo.computeVertexNormals();
    colorize(geo, (p, n) => {
      const t = p.y / VOLCANO.h;
      const facet = noise3(p.x * 7, p.y * 4, p.z * 7);
      return new THREE.Color(facet > 0.56 ? '#5a5a70' : facet > 0.4 ? '#2c2c3a' : '#11111a')
        .multiplyScalar(1 + t * 0.2).getHex();
    });
    const mat = painted(this.U, {
      vertexColors: true, flatShading: true, glow: '#000000', flicker: true, crackle: 0.5,
      rim: 0.35, mottle: 0.3, mottleScale: 7, ao: 0, roughness: 0.66, metalness: 0.1,
    });
    mat.userData.uniforms.uGlowColor.value.setRGB(0.6, 0.07, 0.002);
    g.add(mesh(geo, mat));

    // Craggy buttresses breaking up the cone.
    const crags = [];
    const r = rng(66);
    for (let i = 0; i < 64; i++) {
      const a = r() * TAU;
      const t = r.range(0.04, 0.72);
      if (STREAMS.some((s) => Math.abs(Math.atan2(Math.sin(a - streamAngle(s, t)), Math.cos(a - streamAngle(s, t)))) < 0.28)) continue;
      const p = volcanoPoint(a, t, -0.05);
      const h = r.range(0.3, 0.72) * (1 - t * 0.48);
      const c = flat(jitter(new THREE.ConeGeometry(h * 0.34, h, 4, 2), h * 0.1, 7, i));
      c.rotateZ(-Math.cos(a) * 0.3);
      c.rotateX(Math.sin(a) * 0.3);
      c.translate(p[0] - VOLCANO.x, p[1] - pageY(VOLCANO.x) + h * 0.25, p[2] - VOLCANO.z);
      crags.push(c);
    }
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.25;
      const p = volcanoPoint(a, 0.96, -0.02);
      const h = r.range(0.14, 0.3);
      const c = flat(jitter(new THREE.ConeGeometry(0.075, h, 4, 1), 0.015, 9, i));
      c.rotateZ(-Math.cos(a) * 0.22);
      c.rotateX(Math.sin(a) * 0.22);
      c.translate(p[0] - VOLCANO.x, p[1] - pageY(VOLCANO.x) + h * 0.3, p[2] - VOLCANO.z);
      crags.push(c);
    }
    // Jagged shoulder peaks that turn the cone into a small range.
    const peaks = [
      [-0.98, -0.3, 0.92, 0.36], [-0.68, -0.68, 0.7, 0.3], [0.9, -0.34, 1.02, 0.4],
      [1.22, 0.04, 0.58, 0.28], [0.46, -0.78, 0.82, 0.32], [-1.16, 0.06, 0.4, 0.22],
    ];
    peaks.forEach(([dx, dz, h, rad], i) => {
      const c = flat(jitter(new THREE.ConeGeometry(rad, h, 6, 4), rad * 0.26, 5.5, 31 + i));
      c.rotateY(i * 1.3);
      c.rotateZ(-dx * 0.09);
      c.translate(dx, pageY(VOLCANO.x + dx) - pageY(VOLCANO.x) + h * 0.47, dz);
      crags.push(c);
    });
    const crag = merge(crags, ['position', 'normal']);
    colorize(crag, (p) => {
      const facet = noise3(p.x * 8, p.y * 6, p.z * 8);
      return facet > 0.56 ? '#55546a' : facet > 0.42 ? '#302f3e' : '#17151f';
    });
    setGlow(crag, (p) => smooth(0.3, 0.0, p.y) * 0.4);
    g.add(mesh(crag, mat));

    const streams = STREAMS.map((s) => {
      const pts = [];
      for (let k = 0; k <= 12; k++) {
        const t = 1 - k / 12;
        const p = volcanoPoint(streamAngle(s, t), t * 0.985, 0.062);
        pts.push([p[0] - VOLCANO.x, p[1] - pageY(VOLCANO.x) + (k === 0 ? 0.06 : 0.01), p[2] - VOLCANO.z]);
      }
      return ribbon(pts, (t) => s.w * (0.55 + t * 0.75 + Math.sin(t * 13 + s.a) * 0.18), {
        segments: 50, across: 5, bulge: 0.2,
        normalFn: (t, P) => new THREE.Vector3(P.x, 0.55, P.z).normalize(),
      });
    });
    g.add(new THREE.Mesh(merge(streams, ['position', 'normal', 'uv', 'aAlong']), flowMaterial(this.U, 1.0)));

    const crater = new THREE.CircleGeometry(0.25, 24);
    crater.rotateX(-Math.PI / 2);
    const craterMat = fxMaterial(this.U, {
      vertex: 'varying vec3 vP; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragment: `
        varying vec3 vP;
        ${LAVA}
        void main(){
          float e = lgRevealEdge(vP);
          float n = fbm3(vec3(vP.xz * 9.0, uTime * 0.9));
          gl_FragColor = vec4(lava(0.55 + n * 0.8) * 1.25 + uEdge * e, 1.0);
        }
      `,
    });
    g.add(new THREE.Mesh(crater, craterMat).translateY(VOLCANO.h - 0.06));
    const top = VOLCANO.h;
    g.add(flames(this.U, [
      { p: [0, top - 0.05, 0.02], w: 0.78, h: 0.84 },
      { p: [-0.15, top - 0.08, 0.11], w: 0.42, h: 0.52 },
      { p: [0.17, top - 0.08, 0.08], w: 0.4, h: 0.58 },
    ], { intensity: 0.7 }));

    this.hit('The Ashen Peak', [VOLCANO.x, pageY(VOLCANO.x) + 0.95, VOLCANO.z], 0.82, () => this.eruption(), {
      view: { azimuth: -0.18, elevation: 0.5, distance: 10.5 },
    });
    this.crater = new THREE.Vector3(VOLCANO.x, pageY(VOLCANO.x) + VOLCANO.h, VOLCANO.z);
  }

  buildSpikes() {
    const r = rng(17);
    const mat = painted(this.U, {
      vertexColors: true, flatShading: true, glow: '#000000', flicker: true, rim: 0.35, mottle: 0.3, mottleScale: 8, ao: 0,
    });
    mat.userData.uniforms.uGlowColor.value.setRGB(0.75, 0.1, 0.003);
    const clusters = [
      [-2.12, -1.18, [[0, 0, 0.82, 0.3], [0.34, -0.14, 0.55, 0.22], [-0.2, 0.32, 0.42, 0.2], [0.55, 0.1, 0.3, 0.16]]],
      [2.28, -1.15, [[0, 0, 0.38, 0.2], [-0.28, -0.1, 0.27, 0.15], [0.1, 0.35, 0.22, 0.14]]],
      [-1.95, 1.34, [[0, 0, 0.26, 0.24], [0.34, 0.05, 0.19, 0.2]]],
    ];
    for (const [x, z, spikes] of clusters) {
      const g = this.plant(x, z, 0.3);
      const geos = spikes.map(([dx, dz, h, rad], i) => {
        const squat = h < 0.3;
        const c = squat
          ? rockGeometry(rad, 40 + i, { rough: 0.3, sy: 0.8 })
          : flat(jitter(new THREE.ConeGeometry(rad, h, 5, 3), rad * 0.24, 6, i + x));
        c.rotateY(r() * TAU);
        c.rotateZ(r.range(-0.16, 0.16));
        c.translate(dx, pageY(x + dx) - pageY(x) + (squat ? rad * 0.55 : h / 2 - 0.02), dz);
        return c;
      });
      const geo = merge(geos, ['position', 'normal']);
      colorize(geo, (p) => (noise3(p.x * 9, p.y * 6, p.z * 9) > 0.5 ? '#382b33' : '#1e171f'));
      setGlow(geo, (p) => smooth(0.2, -0.02, p.y) * 0.75);
      g.add(mesh(geo, mat));
    }
  }

  buildFloatingRocks() {
    const mat = fxMaterial(this.U, {
      vertex: /* glsl */ `
        varying vec3 vP; varying vec3 vO;
        void main(){
          vO = position;
          vec4 w = modelMatrix * vec4(position, 1.0);
          vP = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragment: /* glsl */ `
        varying vec3 vP; varying vec3 vO;
        float cells(vec3 p){
          vec3 i = floor(p), f = fract(p);
          float d1 = 8.0, d2 = 8.0;
          for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec3 g = vec3(x, y, z);
            vec3 o = vec3(lgHash(i + g), lgHash(i + g + 7.1), lgHash(i + g + 13.7));
            float d = length(g + o - f);
            if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
          }
          return d2 - d1;
        }
        void main(){
          float e = lgRevealEdge(vP);
          vec3 n = normalize(cross(dFdx(vP), dFdy(vP)));
          float key = max(dot(n, normalize(vec3(-0.5, 0.8, 0.4))), 0.0);
          float low = max(-n.y * 0.8 + 0.35, 0.0);
          vec3 col = vec3(0.036, 0.02, 0.02) * (0.4 + key * 2.0) * (0.7 + 0.6 * vnoise(vO * 14.0));
          col += vec3(0.75, 0.11, 0.006) * low * low;
          float c = cells(vO * 4.2 + vnoise(vO * 9.0) * 0.8);
          float glow = smoothstep(0.12, 0.0, c) * smoothstep(0.46, 0.7, vnoise(vO * 4.0 + 3.0) + low * 0.45);
          glow += smoothstep(0.55, 1.0, -n.y) * 0.45;
          col += vec3(1.7, 0.27, 0.006) * glow * (0.8 + 0.2 * sin(uTime * 3.0 + vO.x * 20.0));
          // One face split wide open to the molten heart.
          float heart = smoothstep(0.55, 0.85, dot(n, normalize(vec3(0.55, -0.45, 0.7))) + (vnoise(vO * 11.0) - 0.5) * 0.5);
          col = mix(col, vec3(1.5, 0.24, 0.004) * (0.6 + vnoise(vO * 8.0 + uTime * 0.4)), heart);
          gl_FragColor = vec4(col + uEdge * e * 3.0, 1.0);
        }
      `,
    });
    const spec = [
      [-1.02, 2.62, -0.72, 0.27, 1.5], [-0.36, 2.28, -1.2, 0.12, 1.1], [2.28, 2.5, -0.6, 0.2, 1.35],
      [-2.7, 1.88, -0.35, 0.11, 1.0], [2.2, 1.85, -1.3, 0.09, 1.0], [-1.75, 2.15, -1.3, 0.07, 1.0],
    ];
    this.rocks = spec.map(([x, y, z, rad, stretch], i) => {
      const geo = rockGeometry(rad, 70 + i, { rough: 0.32, sy: stretch });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(i, i * 2.1, i * 0.7);
      m.castShadow = true;
      this.piece(m, 0.35 + i * 0.06);
      const rock = { m, base: new THREE.Vector3(x, y, z), phase: i * 1.7, spin: 0.12 + i * 0.03, kick: 0 };
      this.hit('Emberstone', [x, y, z], Math.max(0.2, rad * 1.3), () => {
        rock.kick = 1;
        this.sparkBurst.fire(m.position, 0.7);
      });
      return rock;
    });
  }

  buildAtmosphere() {
    const flameSpots = [];
    const add = (x, z, w, h, lift = 0.06) => flameSpots.push({ p: [x, pageY(x) + lift, z], w: w * 0.92, h });
    add(-1.6, -1.1, 0.74, 1.2);
    add(-1.2, -0.94, 0.46, 0.74);
    add(-2.06, -0.76, 0.42, 0.62);
    add(-1.44, -1.34, 0.56, 0.96);
    add(2.2, 0.2, 0.6, 0.96, 0.16);
    add(2.46, -0.1, 0.42, 0.64, 0.14);
    add(1.94, 0.46, 0.32, 0.46, 0.12);
    add(-0.35, -0.5, 0.18, 0.24);
    add(-2.35, 0.74, 0.18, 0.24);
    add(0.1, -1.38, 0.22, 0.34);
    this.add(flames(this.U, flameSpots, { intensity: 0.86 }));

    this.add(particles(this.U, {
      count: 300,
      shape: 'puff',
      blending: THREE.NormalBlending,
      seed: 3,
      order: 7,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float h = fract(uTime * (0.085 + s.w * 0.02) + s.z);
          vec3 o = vec3(${this.crater.x.toFixed(3)}, ${(this.crater.y + 0.22).toFixed(3)}, ${this.crater.z.toFixed(3)});
          float rise = 1.75, grow = 1.02, dens = 1.2;
          if (id > 0.6) { o = vec3(-1.72, 1.55, -1.2); rise = 1.25; grow = 0.46; dens = 0.72; }
          if (id > 0.8) { o = vec3(2.35, 1.25, 0.0); rise = 1.2; grow = 0.42; dens = 0.7; }
          p = o + vec3((s.x - 0.5) * 0.22 + h * h * 0.75 + sin(h * 8.0 + s.y * 6.0) * 0.12 * h, h * rise, (s.y - 0.5) * 0.25);
          size = 0.18 + h * grow * (0.7 + s.w * 0.7);
          rot = s.x * 6.28 + uTime * 0.2 * (s.y - 0.5);
          vec3 c = mix(vec3(0.36, 0.09, 0.02), vec3(0.135, 0.1, 0.092), smoothstep(0.0, 0.3, h));
          col = vec4(c * (0.75 + 0.35 * s.w), min(1.0, smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.55, 1.0, h)) * dens * 1.2));
        }
      `,
    }));

    this.add(particles(this.U, {
      count: 300,
      shape: 'glow',
      seed: 8,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float h = fract(uTime * (0.1 + s.w * 0.14) + s.z);
          p = vec3((s.x - 0.5) * 6.2, 0.55 + h * (1.4 + s.w * 2.2), (s.y - 0.5) * 3.8);
          p.x += sin(uTime * 1.3 + s.y * 40.0 + h * 6.0) * 0.2;
          p.z += cos(uTime * 1.1 + s.x * 40.0) * 0.14;
          vec3 away = p - vec3(uCursor.x, p.y, uCursor.z);
          p.xz += normalize(away.xz + 1e-4) * smoothstep(0.9, 0.0, length(away.xz)) * 0.45;
          size = 0.022 + 0.055 * s.y * s.y * s.y;
          float tw = 0.55 + 0.45 * sin(uTime * (6.0 + s.x * 8.0) + s.w * 50.0);
          col = vec4(mix(vec3(2.2, 0.34, 0.01), vec3(2.6, 1.1, 0.1), s.x * s.x), sin(h * 3.14159) * tw);
        }
      `,
    }));

    this.add(particles(this.U, {
      count: 190,
      shape: 'streak',
      seed: 9,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float life = 0.7 + s.w * 0.8;
          float t = fract(uTime / life + s.z) * life;
          float a = s.x * 6.2831;
          float sp = pow(s.y, 0.7) * 1.15;
          vec3 v = vec3(cos(a) * sp, 1.2 + s.w * 1.9, sin(a) * sp);
          p = vec3(${this.crater.x.toFixed(3)}, ${this.crater.y.toFixed(3)}, ${this.crater.z.toFixed(3)}) + v * t + vec3(0.0, -1.9 * t * t, 0.0);
          size = 0.028 + 0.022 * s.y;
          vel = (v + vec3(0.0, -3.8 * t, 0.0)) * 0.75;
          col = vec4(2.4, 0.8, 0.05, 1.0 - t / life);
        }
      `,
    }));
  }

  buildBursts() {
    this.bombs = this.addBurst(burst(this.U, {
      count: 260,
      shape: 'streak',
      life: 3.2,
      pool: 2,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float t = uTime - uStart - s.z * 0.7;
          float a = s.x * 6.2831;
          float sp = (0.25 + s.y * 1.35) * uPower;
          vec3 v = vec3(cos(a) * sp, (1.8 + s.w * 3.2) * uPower, sin(a) * sp);
          p = uOrigin + v * t + vec3(0.0, -2.3 * t * t, 0.0);
          size = (0.04 + 0.1 * pow(s.y, 3.0)) * step(0.0, t);
          vel = (v + vec3(0.0, -4.6 * t, 0.0)) * 0.32;
          col = vec4(mix(vec3(3.4, 0.7, 0.02), vec3(4.0, 2.3, 0.4), s.w * s.x), (1.0 - smoothstep(1.2, 2.4, t)) * step(0.4, p.y));
        }
      `,
    }));
    this.ashBurst = this.addBurst(burst(this.U, {
      count: 46,
      shape: 'puff',
      blending: THREE.NormalBlending,
      life: 3.4,
      pool: 2,
      order: 9,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float t = uTime - uStart - s.z * 0.5;
          float k = clamp(t / 2.6, 0.0, 1.0);
          float a = s.x * 6.2831;
          p = uOrigin + vec3(cos(a) * (0.1 + k * 0.8 * s.y), 0.2 + pow(k, 0.55) * (1.0 + s.w), sin(a) * (0.1 + k * 0.7 * s.y));
          size = (0.25 + k * 0.85) * step(0.0, t) * uPower;
          rot = s.w * 6.28;
          col = vec4(mix(vec3(0.5, 0.13, 0.02), vec3(0.07, 0.055, 0.055), smoothstep(0.0, 0.45, k)), (1.0 - k) * 0.75);
        }
      `,
    }));
    this.sparkBurst = this.addBurst(burst(this.U, {
      count: 110,
      shape: 'streak',
      life: 1.8,
      pool: 4,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float t = uTime - uStart;
          float a = s.x * 6.2831;
          float sp = (0.3 + s.y * 1.5) * uPower;
          vec3 v = vec3(cos(a) * sp, (0.8 + s.w * 2.4) * uPower, sin(a) * sp);
          p = uOrigin + v * t + vec3(0.0, -2.2 * t * t, 0.0);
          size = 0.025 + 0.045 * s.z;
          vel = (v + vec3(0.0, -4.4 * t, 0.0)) * 0.4;
          col = vec4(3.6, 1.1 + s.z, 0.08, 1.0 - smoothstep(0.5 + s.w * 0.6, 1.5, t));
        }
      `,
    }));
    this.pillars = [];
    for (let i = 0; i < 3; i++) {
      const f = flames(this.U, [
        { p: [0, 0, 0], w: 0.55, h: 1.1 },
        { p: [-0.14, 0, 0.05], w: 0.32, h: 0.7 },
        { p: [0.15, 0, 0.03], w: 0.3, h: 0.62 },
      ], { intensity: 1.2 });
      f.visible = false;
      this.add(f);
      this.pillars.push({ f, start: -100 });
    }
    this.nextPillar = 0;
  }

  eruption() {
    this.erupt = this.U.uTime.value;
    this.bombs.fire(this.crater, 1.05);
    this.ashBurst.fire(this.crater, 1.1);
    this.pulse.set(VOLCANO.x, VOLCANO.z, this.U.uTime.value + 0.5, 0.9);
    for (const rock of this.rocks) rock.kick = Math.max(rock.kick, 0.7);
    this.ctx.shake(0.11, 1.4);
  }

  cast(point) {
    const t = this.U.uTime.value;
    this.pulse.set(point.x, point.z, t, 1);
    this.sparkBurst.fire(point, 1);
    const p = this.pillars[this.nextPillar++ % this.pillars.length];
    p.f.position.set(point.x, pageY(point.x) + 0.06, point.z);
    p.f.visible = true;
    p.start = t;
  }

  update(dt, time) {
    super.update(dt, time);
    for (const rock of this.rocks) {
      rock.kick = Math.max(0, rock.kick - dt * 0.55);
      rock.m.position.y = rock.base.y + Math.sin(time * 0.9 + rock.phase) * 0.09 + Math.sin(rock.kick * Math.PI) * 0.28;
      rock.m.rotation.y += dt * (rock.spin + rock.kick * 7);
      rock.m.rotation.x += dt * (rock.spin * 0.4 + rock.kick * 3);
    }
    for (const p of this.pillars) {
      const age = time - p.start;
      if (age > 1.5) p.f.visible = false;
      else if (p.f.visible) {
        const k = Math.sin(clamp(age / 1.5) * Math.PI);
        p.f.scale.setScalar(Math.max(0.001, k));
      }
    }
    const age = time - this.erupt;
    const flash = age < 3 ? Math.exp(-age * 1.4) : 0;
    this.lights[0].intensity = this.baseIntensity[0] * (0.85 + noise3(time * 5, 1) * 0.35 + flash * 2.6);
    this.lights[1].intensity = this.baseIntensity[1] * (0.85 + noise3(time * 4, 7) * 0.35 + flash);
    this.lights[2].intensity = this.baseIntensity[2] * (0.8 + noise3(time * 6, 13) * 0.45);
  }
}

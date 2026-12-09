import * as THREE from 'three';
import { Realm } from './realm.js';
import { painted, fxMaterial } from '../core/materials.js';
import { particles, burst } from '../core/particles.js';
import {
  pageSurface, colorize, setGlow, merge, flat, jitter, mesh, rockGeometry, taperedTube, ribbon, instanced,
} from '../core/geometry.js';
import { pageY, PAGE } from '../core/layout.js';
import { waterfall, fallSpray, streamMaterial } from './water.js';
import { canopy, trunk, grassGeometry, flowerGeometry } from './flora.js';
import { rng, noise3, fbm, clamp, smooth, lerp, distToPath, TAU } from '../core/math.js';

const STREAM = [[-0.42, -1.72], [-0.52, -1.08], [-0.12, -0.62], [0.36, -0.3], [0.32, 0.18], [0.08, 0.7], [0.14, 1.12], [0.6, 1.36], [0.98, 1.56], [1.04, 1.82]];
const BRANCH = [[-0.12, -0.6], [-0.66, -0.2], [-1.2, 0.2], [-1.76, 0.28], [-2.26, 0.4], [-2.82, 0.42]];
const BRIDGE = { a: [-0.2, -0.07], b: [0.8, 0.47] };
const PATH_A = [[-0.9, 1.72], [-0.86, 1.16], [-0.56, 0.6], [-0.28, 0.1], BRIDGE.a];
const PATH_B = [BRIDGE.b, [1.14, 0.32], [1.08, -0.12], [0.86, -0.56], [1.22, -0.95], [0.98, -1.3], [1.24, -1.72]];

const MUSHROOMS = [
  [-2.2, -0.15, 1], [-1.9, 0.0, 0.72], [-1.42, -0.5, 1.15], [-1.18, -0.24, 0.68], [-2.42, -0.5, 0.6],
  [-1.6, -0.02, 0.48], [2.36, 0.14, 0.62], [2.18, 0.34, 0.4], [1.62, 1.18, 0.5], [-2.15, 0.78, 0.42],
];

const waterDistance = (x, z) => Math.min(distToPath(x, z, STREAM)[0], distToPath(x, z, BRANCH)[0] + 0.03);
const pathDistance = (x, z) => Math.min(distToPath(x, z, PATH_A)[0], distToPath(x, z, PATH_B)[0]);

/** Height of the turf above the paper. */
function turf(x, z) {
  const edge = Math.min(2.72 - Math.abs(x), 1.78 - Math.abs(z));
  const hills = fbm(x * 1.25 + 3.1, z * 1.25, 2, 3) * 0.2
    + Math.exp(-((x + 1.85) ** 2 + (z + 0.8) ** 2) * 2.2) * 0.17
    + Math.exp(-((x - 1.05) ** 2 + (z + 1.2) ** 2) * 2.6) * 0.14
    + Math.exp(-((x - 2.1) ** 2 + (z - 0.7) ** 2) * 3.2) * 0.1;
  const bank = smooth(0.17, 0.46, waterDistance(x, z));
  return 0.012 + hills * bank * smooth(0.0, 0.5, edge) + 0.035 * bank * smooth(0, 0.2, edge);
}

const ground = (x, z) => pageY(x) + turf(x, z);

export class ForestRealm extends Realm {
  constructor(ctx) {
    super(ctx, { rim: '#9fd860', edge: '#d8ff8a' });
    this.bounce = [];
    this.bloom = 0;
    this.scatter = 0;
    this.buildGround();
    this.buildWater();
    this.buildBridge();
    this.buildTrees();
    this.buildMushrooms();
    this.buildRuins();
    this.buildUndergrowth();
    this.buildButterflies();
    this.buildAir();
    this.lights = [
      { pos: new THREE.Vector3(-1.8, 1.25, 0.05), color: new THREE.Color('#ffb050'), intensity: 1.2, distance: 3.2 },
      { pos: new THREE.Vector3(0.2, 1.45, 0.7), color: new THREE.Color('#58e0c8'), intensity: 0.8, distance: 3.4 },
      { pos: new THREE.Vector3(1.7, 2.1, 0.1), color: new THREE.Color('#e4f890'), intensity: 1.0, distance: 4 },
    ];
  }

  buildGround() {
    const geo = pageSurface({
      x0: -2.74, x1: 2.74, z0: -1.78, z1: 1.8, nx: 190, nz: 124, lift: 0, ragged: 0.16, corner: 0.6, seed: 12,
      heightFn: (x, z) => turf(x, z),
    });
    // Tear the sheet along its ragged rim and let the edge dip onto the paper.
    const pos = geo.attributes.position;
    const edge = geo.attributes.aEdge;
    const index = Array.from(geo.index.array);
    const keep = [];
    for (let i = 0; i < index.length; i += 3) {
      if ((edge.getX(index[i]) + edge.getX(index[i + 1]) + edge.getX(index[i + 2])) / 3 > 0.02) {
        keep.push(index[i], index[i + 1], index[i + 2]);
      }
    }
    geo.setIndex(keep);
    for (let i = 0; i < pos.count; i++) {
      const e = edge.getX(i);
      if (e < 0.09) pos.setY(i, pageY(pos.getX(i)) + 0.006 + clamp(e / 0.09) * 0.03);
    }
    geo.computeVertexNormals();
    const c = new THREE.Color();
    const lush = new THREE.Color('#678f30');
    const deep = new THREE.Color('#264a20');
    const mid = new THREE.Color('#3f6a27');
    const dirt = new THREE.Color('#bd9358');
    const bed = new THREE.Color('#1d4a42');
    let i = 0;
    colorize(geo, (p) => {
      const e = edge.getX(i++);
      const n = fbm(p.x * 3.1, p.z * 3.1, 7, 3);
      c.copy(deep).lerp(mid, smooth(0.32, 0.5, n)).lerp(lush, smooth(0.5, 0.68, n));
      const pd = pathDistance(p.x, p.z) + (noise3(p.x * 14, p.z * 14, 1) - 0.5) * 0.07;
      if (pd < 0.19) c.lerp(dirt, smooth(0.19, 0.1, pd));
      const wd = waterDistance(p.x, p.z);
      if (wd < 0.31) c.lerp(bed, smooth(0.31, 0.22, wd));
      if (e < 0.14) c.lerp(new THREE.Color('#2b3f17'), smooth(0.14, 0.04, e));
      return c.getHex();
    });
    this.add(mesh(geo, painted(this.U, { vertexColors: true, rim: 0.06, mottle: 0.34, mottleScale: 11, ao: 0, side: THREE.DoubleSide }), { cast: false }));

    // Flagstones along the path.
    const r = rng(5);
    const stones = [];
    for (const path of [PATH_A, PATH_B]) {
      const curve = new THREE.CatmullRomCurve3(path.map(([x, z]) => new THREE.Vector3(x, 0, z)));
      const n = Math.floor(curve.getLength() / 0.12);
      for (let k = 0; k <= n; k++) {
        const p = curve.getPoint(k / n);
        const x = p.x + r.range(-0.055, 0.055), z = p.z + r.range(-0.04, 0.04);
        const s = r.range(0.05, 0.085);
        stones.push({
          p: [x, ground(x, z) + 0.006, z], r: [0, r() * TAU, 0], s: [s * r.range(0.8, 1.3), s * 0.28, s],
          c: r.pick(['#c9ad7c', '#b39468', '#d8c294', '#9c8360']),
        });
      }
    }
    this.add(instanced(new THREE.DodecahedronGeometry(1, 0), painted(this.U, { flatShading: true, rim: 0.1, ao: 0 }), stones, { receive: true }));
  }

  buildWater() {
    const mat = streamMaterial(this.U);
    for (const [path, w] of [[STREAM, 0.5], [BRANCH, 0.37]]) {
      const curve = new THREE.CatmullRomCurve3(path.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
      const pts = curve.getSpacedPoints(40).map((p) => new THREE.Vector3(p.x, pageY(p.x) + 0.036, p.z));
      // Dense samples keep the water hugging the paper through the gutter.
      const geo = ribbon(new THREE.CatmullRomCurve3(pts), (t) => w * (0.86 + Math.sin(t * 13) * 0.12 + t * 0.12), { segments: 90, across: 6 });
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = 2;
      this.add(m);
    }
    const falls = [
      waterfall(this.U, { edge: 'left', at: 0.42, width: 0.42, seed: 5 }),
      waterfall(this.U, { edge: 'front', at: 1.05, width: 0.52, seed: 7 }),
    ];
    for (const f of falls) this.add(f.mesh);
    this.add(fallSpray(this.U, falls.map((f) => f.foot)));

    const stonesMat = painted(this.U, { vertexColors: true, flatShading: true, moss: '#568a2a', crackle: 0.35, rim: 0.2, ao: 0.2 });
    const r = rng(17);
    const rocks = [];
    for (const path of [STREAM, BRANCH]) {
      const curve = new THREE.CatmullRomCurve3(path.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
      const n = Math.floor(curve.getLength() / 0.15);
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const p = curve.getPoint(t);
        const tan = curve.getTangent(t);
        for (const s of [-1, 1]) {
          if (r() < 0.38) continue;
          const off = r.range(0.24, 0.31);
          const x = p.x - tan.z * s * off, z = p.z + tan.x * s * off;
          if (Math.abs(z) > 1.74 || Math.abs(x) > 2.66) continue;
          const rad = r.range(0.035, 0.09);
          const g = rockGeometry(rad, 300 + rocks.length, { sy: 0.72 });
          g.translate(x, pageY(x) + 0.045 + rad * 0.2, z);
          const tone = r.pick(['#8d8a78', '#6f6d62', '#a29c86']);
          rocks.push(colorize(g, () => tone));
        }
      }
    }
    for (const [x, z, rad] of [[-2.45, 0.05, 0.15], [-0.95, 1.55, 0.11], [1.5, 0.52, 0.12], [2.45, -0.62, 0.13], [0.4, -1.45, 0.12], [-2.35, -1.25, 0.16]]) {
      const g = rockGeometry(rad, 500 + rocks.length, { sy: 0.8 });
      g.translate(x, ground(x, z) + rad * 0.35, z);
      rocks.push(colorize(g, () => '#7f7c6c'));
    }
    this.add(mesh(merge(rocks), stonesMat));
  }

  /** A humpbacked stone bridge seen side-on, with its arch open to the water. */
  buildBridge() {
    const a = new THREE.Vector3(BRIDGE.a[0], 0, BRIDGE.a[1]);
    const b = new THREE.Vector3(BRIDGE.b[0], 0, BRIDGE.b[1]);
    const dir = b.clone().sub(a);
    const len = dir.length();
    dir.normalize();
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const g = this.plant(mid.x, mid.z, 0.1);
    const water = pageY(mid.x) + 0.03 - g.position.y;
    const rise = (t) => water + 0.04 + Math.sin(clamp(t) * Math.PI) * 0.36;
    const half = len / 2;
    const width = 0.36;
    const r = rng(23);
    const stones = [];
    const tones = ['#aaa593', '#918c7c', '#bdb7a2', '#7f7b6e'];
    const place = (geo, color) => {
      geo.rotateY(Math.atan2(-dir.z, dir.x));
      stones.push(colorize(geo, () => color));
    };

    // Body: the side profile with the arch cut from it, extruded across.
    const shape = new THREE.Shape();
    shape.moveTo(-half, water - 0.1);
    for (let i = 0; i <= 18; i++) shape.lineTo(-half + (i / 18) * len, rise(i / 18));
    shape.lineTo(half, water - 0.1);
    shape.lineTo(half * 0.58, water - 0.1);
    shape.absellipse(0, water - 0.1, half * 0.58, 0.33, 0, Math.PI, false);
    shape.lineTo(-half, water - 0.1);
    const body = new THREE.ExtrudeGeometry(shape, { depth: width - 0.06, bevelEnabled: false, curveSegments: 20 });
    body.translate(0, 0, -(width - 0.06) / 2);
    place(flat(body), '#6d695e');

    const block = (x, y, z, sx, sy, sz, tilt, color) => {
      const geo = flat(jitter(new THREE.BoxGeometry(sx, sy, sz, 2, 1, 1), 0.007, 19, stones.length));
      geo.rotateZ(tilt);
      geo.translate(x, y, z);
      place(geo, color);
    };
    const n = 12;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = -half + t * len;
      const slope = Math.atan2(rise(t + 0.03) - rise(t - 0.03), len * 0.06);
      block(x, rise(t) + 0.012, 0, (len / n) * 0.9, 0.04, width * 0.78, slope, r.pick(tones));
      for (const s of [-1, 1]) {
        // Parapet walls with a capstone course.
        block(x, rise(t) + 0.05, s * (width / 2 - 0.025), (len / n) * 0.94, 0.07, 0.055, slope, r.pick(tones));
        block(x, rise(t) + 0.1, s * (width / 2 - 0.025), (len / n) * 1.02, 0.035, 0.08, slope, '#cbc5b0');
        if (i === 0 || i === n) block(x, rise(t) + 0.1, s * (width / 2 - 0.025), 0.1, 0.19, 0.11, 0, '#b4ae9c');
      }
    }
    // Voussoirs ringing the arch on both faces.
    const m = 11;
    for (let i = 0; i <= m; i++) {
      const th = (i / m) * Math.PI;
      const x = Math.cos(th) * half * 0.62, y = water - 0.1 + Math.sin(th) * 0.365;
      if (y < water - 0.02) continue;
      const tilt = Math.atan2(Math.sin(th) * half * 0.62, Math.cos(th) * 0.365) - Math.PI / 2;
      for (const s of [-1, 1]) block(x, y, s * (width / 2 - 0.02), 0.085, 0.075, 0.05, -tilt, r.pick(['#c8c2ae', '#b2ac9a']));
    }
    g.add(mesh(merge(stones), painted(this.U, { vertexColors: true, flatShading: true, crackle: 0.4, rim: 0.2, mottle: 0.34, mottleScale: 11, ao: 0 })));
  }

  buildTrees() {
    const trees = [
      { name: 'The Eldest Oak', x: -1.88, z: -0.78, height: 1.38, radius: 0.22, lean: [0.14, 0.05], seed: 3,
        blobs: [[0.08, 1.6, 0, 0.44], [-0.46, 1.4, 0.14, 0.34], [0.6, 1.45, -0.02, 0.33], [0.1, 1.94, -0.02, 0.3], [0.24, 1.46, 0.36, 0.24], [-0.34, 1.76, -0.06, 0.26]],
        branches: [[0.55, -0.46, 1.4, 0.14], [0.62, 0.6, 1.45, -0.02], [0.72, 0.24, 1.46, 0.36], [0.5, -0.34, 1.72, -0.06]] },
      { name: 'The Warden', x: 0.7, z: -1.22, height: 1.22, radius: 0.19, lean: [-0.12, 0.02], seed: 8,
        blobs: [[0, 1.46, 0, 0.42], [-0.5, 1.3, 0.04, 0.3], [0.5, 1.32, 0, 0.32], [0.08, 1.76, 0, 0.28]],
        branches: [[0.55, -0.5, 1.3, 0.04], [0.62, 0.5, 1.32, 0]] },
      { name: 'The Young Linden', x: 2.18, z: 0.68, height: 0.98, radius: 0.14, lean: [0.1, -0.05], seed: 13,
        blobs: [[0.02, 1.16, 0, 0.34], [0.38, 0.98, 0.1, 0.24], [-0.32, 1.02, -0.05, 0.24], [0.06, 1.44, 0, 0.23]],
        branches: [[0.55, 0.38, 0.98, 0.1], [0.6, -0.32, 1.02, -0.05]] },
      { name: 'The Sapling', x: -0.45, z: -1.38, height: 0.6, radius: 0.075, lean: [0.05, 0], seed: 21,
        blobs: [[0, 0.72, 0, 0.26], [0.2, 0.58, 0.06, 0.17], [-0.18, 0.62, 0, 0.16]], branches: [] },
    ];
    this.trees = [];
    trees.forEach((d, i) => {
      const g = this.plant(d.x, d.z, 0.05 + i * 0.09, turf(d.x, d.z) - 0.03);
      g.add(trunk(this.U, { ...d, color: '#7a4b2a' }).object);
      const crown = canopy(this.U, d.blobs, {
        seed: d.seed + 1, leaf: i === 3 ? 0.085 : 0.1, density: 820,
        palette: i % 2 ? ['#10301f', '#1f5128', '#41792c', '#85a83e'] : ['#153619', '#2c5c1f', '#578527', '#9cb644'],
      });
      g.add(crown);
      const entry = { crown, t: 0 };
      this.trees.push(entry);
      const top = new THREE.Vector3(d.x, pageY(d.x) + d.height + 0.2, d.z);
      this.hit(d.name, [top.x, top.y, top.z], i === 3 ? 0.3 : 0.6, () => {
        entry.t = 1;
        this.leaves.fire(top, 1);
        this.scatter = 1;
      }, { view: { azimuth: i === 2 ? 0.1 : -0.55, elevation: 0.36, distance: 8.5 } });
    });
    // Hanging vines under the two great crowns and over the front rim.
    const vines = [];
    const leaflets = [];
    const r = rng(31);
    const hang = (x, y, z, len) => {
      const pts = [[x, y, z], [x + r.range(-0.07, 0.07), y - len * 0.5, z + r.range(-0.05, 0.05)], [x + r.range(-0.1, 0.1), y - len, z + r.range(-0.07, 0.07)]];
      vines.push(taperedTube(pts, () => 0.007, { segments: 10, radial: 4 }));
      const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
      for (let k = 1; k < len / 0.05; k++) {
        const p = curve.getPoint(k / (len / 0.05));
        leaflets.push({ p: [p.x + r.range(-0.025, 0.025), p.y, p.z + r.range(-0.025, 0.025)], r: [r.range(2.4, 3.8), r() * TAU, r.range(-0.6, 0.6)], s: r.range(0.04, 0.07), c: r.pick(['#4f9a2a', '#77b835', '#2f7024']) });
      }
    };
    for (const [x, z, y, n] of [[-2.0, -0.55, 1.85, 5], [0.85, -1.0, 1.8, 4], [2.3, 0.9, 1.42, 3]]) {
      for (let i = 0; i < n; i++) hang(x + r.range(-0.4, 0.4), y + r.range(-0.1, 0.1), z + r.range(-0.15, 0.15), r.range(0.35, 0.7));
    }
    for (const x of [-2.35, -1.7, -1.35, 0.35, 0.6, 1.62, 2.4]) {
      hang(x, pageY(x) + 0.05, PAGE.halfD + 0.045, r.range(0.25, 0.55));
    }
    const vineMat = painted(this.U, { color: 0x4a6a22, rim: 0.2, ao: 0, sway: 0.014, swayBase: 0.5 });
    this.add(mesh(merge(vines, ['position', 'normal']), vineMat));
    const leafGeo = new THREE.CircleGeometry(0.5, 5);
    leafGeo.scale(0.75, 1.15, 1);
    this.add(instanced(leafGeo, painted(this.U, { side: THREE.DoubleSide, rim: 0.2, ao: 0, sway: 0.014, swayBase: 0.5 }), leaflets));
  }

  buildMushrooms() {
    const capGeo = () => {
      const pts = [
        [0.001, 0.115], [0.05, 0.11], [0.095, 0.088], [0.128, 0.05], [0.142, 0.012], [0.13, 0.0], [0.07, 0.014], [0.001, 0.02],
      ].map(([x, y]) => new THREE.Vector2(x, y));
      return new THREE.LatheGeometry(pts.reverse(), 22);
    };
    const mat = painted(this.U, { vertexColors: true, glow: '#d0640c', rim: 0.35, mottle: 0.15, mottleScale: 14, ao: 0, roughness: 0.55 });
    MUSHROOMS.forEach(([x, z, s], i) => {
      const r = rng(60 + i);
      const g = this.plant(x, z, 0.2 + (i % 4) * 0.08, turf(x, z) - 0.015);
      const parts = [];
      const h = 0.2 + r() * 0.07;
      const lean = [r.range(-0.04, 0.04), r.range(-0.03, 0.03)];
      const stem = taperedTube([[0, 0, 0], [lean[0] * 0.3, h * 0.5, lean[1] * 0.3], [lean[0], h, lean[1]]], (t) => lerp(0.046, 0.026, Math.sqrt(t)), { segments: 8, radial: 8 });
      colorize(stem, () => '#f4dfb4');
      setGlow(stem, (p) => 0.05 + smooth(h * 0.5, h, p.y) * 0.18);
      parts.push(stem);
      const cap = capGeo();
      colorize(cap, (p) => (p.y > 0.016 ? (p.y > 0.07 ? '#e8561c' : '#f27a1e') : '#ffd58a'));
      setGlow(cap, (p) => (p.y > 0.016 ? 0.14 : 0.62));
      cap.translate(lean[0], h - 0.012, lean[1]);
      parts.push(cap);
      for (let k = 0; k < 9; k++) {
        const a = r() * TAU, rr = 0.02 + r() * 0.095;
        const y = 0.115 * Math.sqrt(Math.max(0, 1 - (rr / 0.142) ** 2));
        const dot = new THREE.SphereGeometry(0.011 + r() * 0.01, 6, 4);
        dot.scale(1, 0.4, 1);
        dot.translate(lean[0] + Math.cos(a) * rr, h - 0.008 + y, lean[1] + Math.sin(a) * rr);
        colorize(dot, () => '#fff3d4');
        setGlow(dot, () => 0.45);
        parts.push(dot);
      }
      const m = mesh(merge(parts, ['position', 'normal', 'color', 'aGlow']), mat);
      m.scale.setScalar(s * 1.35);
      m.rotation.set(r.range(-0.08, 0.08), r() * TAU, r.range(-0.08, 0.08));
      g.add(m);
      const entry = { m, s: s * 1.35, t: 0 };
      this.bounce.push(entry);
      if (s > 0.55) {
        this.hit('Lantern Cap', [x, ground(x, z) + h * s * 1.5, z], 0.2 * s + 0.03, () => {
          entry.t = 1;
          this.spores.fire(new THREE.Vector3(x, ground(x, z) + h * s * 1.7, z), s);
        });
      }
    });
    this.add(particles(this.U, {
      count: MUSHROOMS.length,
      shape: 'glow',
      seed: 3,
      uniforms: { uCaps: { value: MUSHROOMS.map(([x, z, s]) => new THREE.Vector4(x, ground(x, z) + 0.34 * s, z, s)) } },
      motion: `
        uniform vec4 uCaps[${MUSHROOMS.length}];
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          int k = int(floor(id * ${MUSHROOMS.length}.0 + 0.001));
          p = uCaps[k].xyz;
          size = 0.85 * uCaps[k].w;
          float near = smoothstep(0.8, 0.1, length(uCursor.xz - uCaps[k].xz));
          col = vec4(1.0, 0.46, 0.08, 0.09 + 0.035 * sin(uTime * 1.8 + s.x * 9.0) + near * 0.3);
        }
      `,
    }));
    this.spores = this.addBurst(burst(this.U, {
      count: 60,
      life: 2.2,
      pool: 4,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float t = uTime - uStart;
          float a = s.x * 6.2831;
          float r = (0.15 + s.y * 0.65) * (1.0 - exp(-t * 2.2)) * uPower;
          p = uOrigin + vec3(cos(a) * r, (s.z - 0.2) * 0.6 * (1.0 - exp(-t * 2.0)) + t * 0.18, sin(a) * r);
          p.x += sin(t * 3.0 + s.w * 20.0) * 0.05;
          size = 0.03 + 0.06 * s.w;
          col = vec4(2.0, 1.1 + s.y * 0.5, 0.35, (1.0 - smoothstep(1.0, 2.1, t)));
        }
      `,
    }));
  }

  buildRuins() {
    const mat = painted(this.U, { vertexColors: true, flatShading: true, crackle: 0.45, rim: 0.35, mottle: 0.34, mottleScale: 8, ao: 0.25 });
    const r = rng(41);
    const block = (w, h, d, x, y, z, ry = 0, rz = 0) => {
      const g = flat(jitter(new THREE.BoxGeometry(w, h, d, 2, 2, 2), 0.018, 13, Math.floor(r() * 90)));
      g.rotateZ(rz);
      g.rotateY(ry);
      g.translate(x, y, z);
      const tone = r.pick(['#b2ae9c', '#989486', '#c4bfab', '#86827a']);
      const moss = r() * 40;
      return colorize(g, (p, n) => (n.y > 0.6 && noise3(p.x * 9 + moss, p.y * 9, p.z * 9) > 0.46 ? '#668c34' : tone));
    };

    // The broken arch.
    {
      const g = this.plant(1.72, -0.34, 0.15, turf(1.72, -0.34) - 0.03);
      const parts = [];
      for (const s of [-1, 1]) {
        let y = 0;
        for (let k = 0; k < 4; k++) {
          const h = 0.15;
          parts.push(block(0.19 - k * 0.006, h * 0.94, 0.19, s * 0.29 + r.range(-0.012, 0.012), y + h / 2, 0, r.range(-0.08, 0.08)));
          y += h;
        }
        parts.push(block(0.25, 0.06, 0.25, s * 0.29, y + 0.02, 0));
        parts.push(block(0.27, 0.09, 0.27, s * 0.29, 0.03, 0));
      }
      const R = 0.29;
      for (let k = 0; k <= 6; k++) {
        const a = Math.PI - (k / 6) * Math.PI;
        if (k === 5) continue; // one voussoir has fallen
        parts.push(block(0.15, 0.17, 0.17, Math.cos(a) * R, 0.66 + Math.sin(a) * R * 1.05, 0, 0, a - Math.PI / 2));
      }
      parts.push(block(0.16, 0.14, 0.16, 0.5, 0.06, 0.22, 0.7, 0.3));
      parts.push(block(0.12, 0.1, 0.14, 0.34, 0.05, 0.34, 1.9));
      g.add(mesh(merge(parts), mat));
      g.rotation.y = -0.42;
      g.scale.setScalar(1.28);
      this.pieces[this.pieces.length - 1].scale.setScalar(1.28);
      const glyph = fxMaterial(this.U, {
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        vertex: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragment: `
          varying vec2 vUv;
          void main(){
            vec2 q = vUv - 0.5;
            float d = length(q * vec2(1.0, 0.8));
            float swirl = fbm3(vec3(atan(q.y, q.x) * 1.6 + d * 8.0 - uTime * 0.9, d * 7.0 - uTime * 0.5, 0.0));
            float a = smoothstep(0.5, 0.12, d) * smoothstep(0.35, 0.75, swirl);
            gl_FragColor = vec4(vec3(0.25, 1.0, 0.75) * a, a * 0.75 * uReveal);
          }
        `,
      });
      const portal = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.72), glyph);
      portal.position.set(0, 0.45, 0);
      portal.renderOrder = 7;
      g.add(portal);
      this.portalBoost = 0;
      this.hit('The Mossgate', [1.72, ground(1.72, -0.34) + 0.65, -0.34], 0.44, () => {
        this.spores.fire(new THREE.Vector3(1.72, ground(1.72, -0.34) + 0.55, -0.32), 1.1);
        this.scatter = 1;
      }, { view: { azimuth: -0.38, elevation: 0.34, distance: 6.8 } });
    }

    // Fallen pillars on the near left page.
    {
      const parts = [];
      const column = (x, z, h, cap) => {
        const y0 = ground(x, z) - 0.03;
        let y = y0;
        const n = Math.round(h / 0.16);
        for (let k = 0; k < n; k++) {
          const g = new THREE.CylinderGeometry(0.092, 0.098, 0.15, 9);
          g.rotateY(r() * TAU);
          g.translate(x + r.range(-0.012, 0.012), y + 0.075, z + r.range(-0.012, 0.012));
          const tone = r.pick(['#b4ac94', '#989078', '#a8a08a']);
          parts.push(colorize(flat(g), () => tone));
          y += 0.157;
        }
        parts.push(block(0.25, 0.07, 0.25, x, y0 + 0.03, z, r.range(-0.2, 0.2)));
        if (cap) parts.push(block(0.24, 0.08, 0.24, x, y + 0.04, z, r.range(-0.2, 0.2), 0.05));
      };
      column(-1.58, 0.86, 0.66, true);
      column(-1.05, 1.32, 0.32, false);
      for (const [x, z, s, ry] of [[-1.8, 1.2, 0.2, 0.4], [-1.4, 1.4, 0.14, 1.2], [-2.05, 1.04, 0.13, 2.2], [-1.35, 1.0, 0.1, 0.2], [2.2, -1.0, 0.18, 0.9], [2.4, -1.18, 0.12, 0.1]]) {
        parts.push(block(s * 1.3, s * 0.75, s, x, ground(x, z) + s * 0.28, z, ry, r.range(-0.2, 0.2)));
      }
      this.add(mesh(merge(parts), mat));
    }
  }

  buildUndergrowth() {
    const r = rng(52);
    const open = (x, z, w = 0.27, p = 0.17) => waterDistance(x, z) > w && pathDistance(x, z) > p;
    const spot = (margin = 0.12) => {
      for (let i = 0; i < 40; i++) {
        const x = r.range(-2.62 + margin, 2.62 - margin), z = r.range(-1.68 + margin, 1.7 - margin);
        if (open(x, z)) return [x, z];
      }
      return [-2, -1];
    };
    const tufts = [];
    for (let i = 0; i < 1150; i++) {
      const [x, z] = spot(0.02);
      const n = fbm(x * 2.4, z * 2.4, 11, 3);
      tufts.push({
        p: [x, ground(x, z) - 0.008, z], r: [0, r() * TAU, 0], s: r.range(0.045, 0.085) + Math.max(0, n - 0.5) * 0.18,
        c: n > 0.56 ? '#74992f' : n > 0.46 ? '#527f2a' : '#346024',
      });
    }
    const grassMat = painted(this.U, { vertexColors: true, side: THREE.DoubleSide, rim: 0.16, ao: 0, sway: 0.02, swayBase: 0.6, cursorBend: 0.11 });
    this.add(instanced(grassGeometry(), grassMat, tufts, { receive: true }));

    // Bushes soften the margins.
    for (const [x, z, s, seed] of [
      [-2.4, -1.35, 0.27, 1], [-0.9, -1.45, 0.2, 2], [1.75, -1.45, 0.22, 3], [2.5, -0.7, 0.16, 4], [-2.45, 1.4, 0.2, 5],
      [2.3, 1.45, 0.24, 6], [0.2, 1.55, 0.13, 7], [-2.5, 0.0, 0.16, 8], [0.3, -1.05, 0.13, 9],
    ]) {
      const g = this.plant(x, z, 0.3 + (seed % 3) * 0.1, turf(x, z));
      g.add(canopy(this.U, [[0, s * 0.45, 0, s], [s * 0.8, s * 0.2, s * 0.2, s * 0.6], [-s * 0.7, s * 0.2, -s * 0.1, s * 0.55]], {
        seed: seed + 40, leaf: 0.075, density: 1200, sway: 0.012,
        palette: seed % 2 ? ['#10301f', '#1d5230', '#357436', '#649a46'] : ['#1a3a18', '#34601f', '#5c842a', '#93ab42'],
      }));
    }

    const flowers = [];
    const centers = [[-1.0, 0.85], [-2.0, 0.45], [0.35, -0.55], [1.55, 0.75], [-0.9, -0.75], [2.05, -0.55], [0.1, 1.35], [-1.9, 1.5], [1.7, 1.45]];
    this.flowerData = [];
    centers.forEach(([cx, cz], c) => {
      const color = ['#ffffff', '#ff7fb8', '#ffd23e', '#b98bff', '#ff8a4a'][c % 5];
      for (let i = 0; i < 16; i++) {
        const x = cx + r.range(-0.24, 0.24), z = cz + r.range(-0.18, 0.18);
        if (!open(x, z, 0.19, 0.1) || Math.abs(z) > 1.68) continue;
        flowers.push({ p: [x, ground(x, z) + r.range(0.03, 0.075), z], r: [r.range(-0.35, 0.35), r() * TAU, r.range(-0.35, 0.35)], s: r.range(0.026, 0.045), c: color });
      }
    });
    this.flowerData = flowers;
    this.flowers = instanced(flowerGeometry(), painted(this.U, { vertexColors: true, side: THREE.DoubleSide, rim: 0.12, ao: 0, sway: 0.014, swayBase: 0.6, cursorBend: 0.09 }), flowers);
    this.flowers.frustumCulled = false;
    this.add(this.flowers);

    // Blue bell lanterns.
    const bellMat = painted(this.U, { color: 0x9ff4ff, emissive: 0x1fa8d8, emissiveIntensity: 1.1, rim: 0.8, ao: 0, side: THREE.DoubleSide, sway: 0.016, swayBase: 0.6, cursorBend: 0.07 });
    const stalkMat = painted(this.U, { color: 0x3c7a30, ao: 0, sway: 0.016, swayBase: 0.6, cursorBend: 0.07 });
    const bells = [];
    const stalks = [];
    const glows = [];
    for (const [cx, cz] of [[-2.35, -0.78], [2.36, 0.46], [1.98, 0.12], [-0.72, 0.1], [0.75, 0.62]]) {
      for (let i = 0; i < 4; i++) {
        const x = cx + r.range(-0.13, 0.13), z = cz + r.range(-0.1, 0.1);
        const h = r.range(0.14, 0.27);
        const y = ground(x, z);
        const dx = r.range(-0.07, 0.07), dz = r.range(-0.05, 0.05);
        stalks.push(taperedTube([[x, y, z], [x + dx * 0.2, y + h * 0.8, z + dz * 0.2], [x + dx, y + h, z + dz], [x + dx * 1.35, y + h - 0.03, z + dz * 1.35]], () => 0.006, { segments: 8, radial: 4 }));
        const bell = new THREE.SphereGeometry(0.032, 8, 5, 0, TAU, 0, Math.PI * 0.6);
        bell.translate(x + dx * 1.35, y + h - 0.052, z + dz * 1.35);
        bells.push(bell);
        glows.push(new THREE.Vector3(x + dx * 1.35, y + h - 0.045, z + dz * 1.35));
      }
    }
    this.add(mesh(merge(stalks, ['position', 'normal']), stalkMat, { cast: false }));
    this.add(mesh(merge(bells, ['position', 'normal']), bellMat, { cast: false }));
    this.add(particles(this.U, {
      count: glows.length,
      seed: 6,
      uniforms: { uBells: { value: glows } },
      motion: `
        uniform vec3 uBells[${glows.length}];
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          int k = int(floor(id * ${glows.length}.0 + 0.001));
          p = uBells[k];
          size = 0.24;
          col = vec4(0.2, 0.9, 1.3, 0.2 + 0.12 * sin(uTime * 2.0 + s.x * 20.0));
        }
      `,
    }));
  }

  buildButterflies() {
    const wing = fxMaterial(this.U, {
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertex: `
        varying vec2 vQ; varying vec3 vP;
        void main(){
          vQ = position.xz;
          vec4 w = modelMatrix * vec4(position, 1.0);
          vP = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      uniforms: { uTint: { value: new THREE.Color('#5fe8ff') } },
      fragment: `
        uniform vec3 uTint;
        varying vec2 vQ; varying vec3 vP;
        void main(){
          float e = lgRevealEdge(vP);
          float d = length(vQ * vec2(1.0, 1.15));
          float vein = smoothstep(0.1, 0.0, abs(sin(atan(vQ.y, abs(vQ.x)) * 9.0))) * smoothstep(0.1, 0.5, d);
          vec3 col = mix(vec3(1.5), uTint * 1.5, smoothstep(0.05, 0.5, d));
          col = mix(col, uTint * 0.12, smoothstep(0.68, 0.9, d) * 0.8);
          col *= 1.0 - vein * 0.4;
          col += step(0.9, vnoise(vec3(vQ * 14.0, 3.0))) * smoothstep(0.6, 0.8, d);
          gl_FragColor = vec4(col + uEdge * e * 3.0, 0.95);
        }
      `,
    });
    const gold = wing.clone();
    gold.uniforms = { ...wing.uniforms, uTint: { value: new THREE.Color('#ffb43c') } };

    const shape = new THREE.Shape();
    shape.moveTo(0, 0.1);
    shape.bezierCurveTo(0.25, 0.75, 0.95, 0.85, 0.98, 0.45);
    shape.bezierCurveTo(1.0, 0.18, 0.62, 0.04, 0.34, 0.0);
    shape.bezierCurveTo(0.8, -0.08, 0.8, -0.62, 0.46, -0.62);
    shape.bezierCurveTo(0.2, -0.62, 0.06, -0.34, 0, -0.14);
    const half = new THREE.ShapeGeometry(shape, 10);
    half.rotateX(-Math.PI / 2);
    const mirrored = half.clone();
    mirrored.scale(-1, 1, 1);

    const homes = [
      { p: [-0.55, 2.35, -0.7], s: 0.26, m: wing },
      { p: [2.0, 2.75, -0.85], s: 0.3, m: wing },
      { p: [-0.78, 1.45, 0.45], s: 0.15, m: gold },
      { p: [1.35, 1.35, 1.2], s: 0.17, m: wing },
      { p: [-2.5, 1.55, 0.65], s: 0.14, m: gold },
    ];
    this.butterflies = homes.map((h, i) => {
      const g = new THREE.Group();
      const left = new THREE.Mesh(mirrored, h.m);
      const right = new THREE.Mesh(half, h.m);
      left.renderOrder = right.renderOrder = 7;
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.62, 3, 6).rotateX(Math.PI / 2), painted(this.U, { color: 0x1c2a30, ao: 0 }));
      g.add(left, right, body);
      g.scale.setScalar(h.s);
      g.position.set(...h.p);
      this.add(g);
      return { g, left, right, home: new THREE.Vector3(...h.p), phase: i * 1.7, vel: new THREE.Vector3(), prev: new THREE.Vector3(...h.p) };
    });
    this.add(particles(this.U, {
      count: 150,
      seed: 14,
      uniforms: { uFly: { value: this.butterflies.map((b) => b.g.position) } },
      motion: `
        uniform vec3 uFly[5];
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          int k = int(floor(id * 5.0 + 0.001));
          float h = fract(uTime * 0.7 + s.z);
          p = uFly[k] + vec3((s.x - 0.5) * 0.3, -h * 0.45 + (s.y - 0.5) * 0.1, (s.w - 0.5) * 0.3) * (0.25 + h);
          size = 0.045 * (1.0 - h);
          vec3 c = (k == 2 || k == 4) ? vec3(1.7, 1.0, 0.3) : vec3(0.35, 1.4, 1.7);
          col = vec4(c, (1.0 - h) * 0.85);
        }
      `,
    }));
  }

  buildAir() {
    this.add(particles(this.U, {
      count: 170,
      seed: 18,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          p = vec3((s.x - 0.5) * 6.2, 0.75 + s.y * s.y * 2.2, (s.z - 0.5) * 4.0);
          float t = uTime * (0.15 + s.w * 0.2);
          p += vec3(sin(t * 2.1 + s.w * 40.0), sin(t * 2.7 + s.x * 30.0) * 0.6, cos(t * 1.7 + s.y * 50.0)) * 0.22;
          vec3 away = p - uCursor - vec3(0.0, 0.35, 0.0);
          p -= away * smoothstep(1.1, 0.0, length(away)) * 0.6;
          float tw = 0.5 + 0.5 * sin(uTime * (1.5 + s.w * 3.0) + s.x * 60.0);
          size = 0.025 + 0.055 * s.w * s.w;
          col = vec4(mix(vec3(1.5, 1.35, 0.35), vec3(0.65, 1.6, 0.5), s.y), 0.25 + 0.75 * tw * tw);
        }
      `,
    }));
    this.add(particles(this.U, {
      count: 46,
      shape: 'leaf',
      blending: THREE.NormalBlending,
      seed: 19,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float h = fract(uTime * (0.045 + s.w * 0.04) + s.z);
          p = vec3((s.x - 0.5) * 6.6 + sin(h * 9.0 + s.w * 20.0) * 0.25 + h * 0.5, 3.0 - h * 2.5, (s.y - 0.5) * 3.8 + cos(h * 7.0 + s.x * 9.0) * 0.2);
          size = 0.055 + 0.05 * s.w;
          rot = uTime * (s.w - 0.5) * 3.0 + s.x * 6.0;
          col = vec4(mix(vec3(0.2, 0.42, 0.045), vec3(0.62, 0.55, 0.05), s.y), smoothstep(0.0, 0.1, h) * (1.0 - smoothstep(0.85, 1.0, h)));
        }
      `,
    }));
    this.add(particles(this.U, {
      count: 22,
      shape: 'puff',
      seed: 20,
      order: 3,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          p = vec3((s.x - 0.5) * 6.0, 0.8 + s.y * 0.7, (s.z - 0.5) * 3.0 - 0.4);
          p.x += sin(uTime * 0.12 + s.w * 20.0) * 0.5;
          size = 1.0 + s.w;
          col = vec4(0.12, 0.3, 0.16, 0.09);
        }
      `,
    }));
    this.leaves = this.addBurst(burst(this.U, {
      count: 80,
      shape: 'leaf',
      blending: THREE.NormalBlending,
      life: 2.8,
      pool: 3,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float t = uTime - uStart - s.w * 0.25;
          float a = s.x * 6.2831;
          float r = 0.25 + s.y * 0.45 + t * 0.2 * s.y;
          p = uOrigin + vec3(cos(a) * r + sin(t * 4.0 + s.z * 20.0) * 0.08, (s.z - 0.5) * 0.7 - t * t * 0.16 - t * 0.15, sin(a) * r);
          p.y = max(p.y, 0.75);
          size = (0.07 + 0.05 * s.w) * step(0.0, t);
          rot = t * (s.y - 0.5) * 9.0 + s.x * 6.0;
          col = vec4(mix(vec3(0.24, 0.5, 0.05), vec3(0.75, 0.62, 0.06), s.z), 1.0 - smoothstep(1.8, 2.5, t));
        }
      `,
    }));
  }

  cast(point) {
    this.spores.fire(new THREE.Vector3(point.x, ground(point.x, point.z) + 0.12, point.z), 0.95);
    this.bloom = 1;
    this.bloomAt = point.clone();
    this.scatter = 1;
  }

  update(dt, time) {
    super.update(dt, time);
    for (const t of this.trees) {
      if (t.t <= 0) continue;
      t.t = Math.max(0, t.t - dt * 0.8);
      t.crown.rotation.z = Math.sin(t.t * 22) * 0.04 * t.t;
      t.crown.rotation.x = Math.cos(t.t * 18) * 0.025 * t.t;
    }
    for (const m of this.bounce) {
      if (m.t <= 0) continue;
      m.t = Math.max(0, m.t - dt * 1.1);
      const k = Math.sin(m.t * 18) * m.t * 0.28;
      m.m.scale.set(m.s * (1 - k * 0.6), m.s * (1 + k), m.s * (1 - k * 0.6));
    }
    // Flowers near the spell open wide, then settle.
    if (this.bloom > 0) {
      this.bloom = Math.max(0, this.bloom - dt * 0.45);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
      const open = Math.sin(Math.min(1, (1 - this.bloom) * 4) * Math.PI / 2) * Math.min(1, this.bloom * 2.5);
      this.flowerData.forEach((f, i) => {
        p.set(...f.p);
        const near = clamp(1 - Math.hypot(p.x - this.bloomAt.x, p.z - this.bloomAt.z) / 1.1);
        s.setScalar(f.s * (1 + open * near * 1.8));
        p.y += open * near * 0.07;
        m.compose(p, q.setFromEuler(e.set(...f.r)), s);
        this.flowers.setMatrixAt(i, m);
      });
      this.flowers.instanceMatrix.needsUpdate = true;
    }
    this.scatter = Math.max(0, this.scatter - dt * 0.4);
    const cursor = this.ctx.shared.cursor.value;
    for (const b of this.butterflies) {
      const t = time * 0.55 + b.phase;
      const wander = 1 + this.scatter * 1.6;
      const target = new THREE.Vector3(
        b.home.x + Math.sin(t * 1.3) * 0.32 * wander,
        b.home.y + Math.sin(t * 2.1) * 0.14 + this.scatter * 0.45,
        b.home.z + Math.cos(t) * 0.26 * wander,
      );
      // Curious: drift toward a nearby cursor.
      const near = Math.hypot(cursor.x - b.home.x, cursor.z - b.home.z);
      const pull = smooth(1.7, 0.3, near) * (1 - this.scatter);
      if (pull > 0) {
        target.lerp(new THREE.Vector3(cursor.x + Math.sin(t * 3) * 0.22, cursor.y + 0.45, cursor.z + Math.cos(t * 3) * 0.22), pull * 0.8);
      }
      b.prev.copy(b.g.position);
      b.g.position.lerp(target, clamp(dt * 2.2));
      const dx = b.g.position.x - b.prev.x, dz = b.g.position.z - b.prev.z;
      if (Math.hypot(dx, dz) > 1e-4) {
        const yaw = Math.atan2(dx, dz) + Math.PI;
        let d = yaw - b.g.rotation.y;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        b.g.rotation.y += d * clamp(dt * 3);
      }
      b.g.rotation.x = 0.35;
      const flap = Math.sin(time * (9 + this.scatter * 8) + b.phase * 3) * 0.85 + 0.3;
      b.left.rotation.z = -flap;
      b.right.rotation.z = flap;
    }
  }
}

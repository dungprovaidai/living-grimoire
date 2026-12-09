// The land of the Frost page: a hand-sculpted height field with mountain ranges,
// glacier tongues, a plateau for the castle and a basin for the frozen lake.
import * as THREE from 'three';
import { pageY } from '../../core/layout.js';
import { fbm, noise3, smooth, lerp, rng, TAU } from '../../core/math.js';
import { pageSurface, colorize, mesh } from '../../core/geometry.js';
import { Mesher, ringPts, band, crown, cluster } from './common.js';

export const LAKE = { x: -0.3, z: 0.72, rx: 1.5, rz: 0.64, y: 0.82 };
export const CASTLE = { x: 1.08, z: -0.62, y: 1.08, r: 0.6 };
export const GLACIERS = [
  { x: 1.95, z: 0.92, rx: 0.64, rz: 0.52 },
  { x: -2.05, z: -0.3, rx: 0.5, rz: 0.62 },
];
const PEAKS = [
  [-1.8, -1.3, 1.55, 0.5], [-0.6, -1.5, 1.2, 0.52], [0.95, -1.55, 1.95, 0.46],
  [1.95, -1.32, 1.5, 0.5], [2.55, -0.85, 0.85, 0.42], [-2.5, -1.0, 1.0, 0.42], [0.1, -1.7, 0.9, 0.5],
];

const smax = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
};

/** Elliptical distance to the lake centre, wobbled so the shore is organic. 1 = shoreline. */
export function lakeD(x, z) {
  const dx = (x - LAKE.x) / LAKE.rx;
  const dz = (z - LAKE.z) / LAKE.rz;
  const a = Math.atan2(dz, dx);
  const w = 1 + 0.12 * Math.sin(a * 3 + 1.3) + 0.08 * Math.sin(a * 5 + 0.4) + (noise3(x * 2.5, z * 2.5, 9) - 0.5) * 0.14;
  return Math.hypot(dx, dz) / w;
}

export function glacierMask(x, z) {
  let m = 0;
  for (const g of GLACIERS) {
    const dx = (x - g.x) / g.rx, dz = (z - g.z) / g.rz;
    m = Math.max(m, Math.exp(-(dx * dx + dz * dz) * 1.25));
  }
  return m;
}

function mountains(x, z) {
  let h = 0;
  for (const [px, pz, ph, w] of PEAKS) {
    const d2 = ((x - px) ** 2 + (z - pz) ** 2 * 0.8) / (w * w);
    h += ph * Math.exp(-d2);
  }
  const ridge = 1 - Math.abs(2 * fbm(x * 2.3 + 9, z * 2.3 + 3, 1, 4) - 1);
  const fine = 1 - Math.abs(2 * fbm(x * 6.1 + 2, z * 6.1 + 7, 4, 3) - 1);
  h *= 0.55 + 0.62 * Math.pow(ridge, 1.3) + 0.14 * fine;
  const foot = smooth(-0.7, -1.5, z);
  h += foot * (0.1 + 0.26 * ridge);
  return h;
}

/** Absolute height of the snow surface in book space. */
export function groundY(x, z) {
  const pg = pageY(x);
  const R = smooth(-2.74, -2.3, x) * smooth(2.74, 2.3, x) * smooth(-1.78, -1.46, z) * smooth(1.8, 1.5, z);
  const rolling = (fbm(x * 1.7 + 2, z * 1.7 + 5, 1, 4) - 0.5) * 0.22 + (fbm(x * 5.3, z * 5.3, 3, 2) - 0.5) * 0.04 + 0.04;
  let rel = rolling + mountains(x, z);
  const gm = glacierMask(x, z);
  if (gm > 0.01) {
    const t = fbm(x * 3.2, z * 3.2, 5, 3) * 7;
    const f = Math.floor(t);
    const terr = (f + smooth(0, 0.35, t - f)) / 7;
    rel += gm * (0.14 + 0.62 * terr);
  }
  let y = pg + 0.012 + rel * R;
  // The spine valley is filled with drifted snow.
  const fill = lerp(pg + 0.012, 0.79 + (fbm(x * 3, z * 3, 4, 2) - 0.5) * 0.05, R);
  y = smax(y, fill, 0.3);
  // Castle plateau.
  const dc = Math.hypot((x - CASTLE.x) * 0.95, (z - CASTLE.z) * 1.15);
  const k = 1 - smooth(CASTLE.r, CASTLE.r + 0.42, dc);
  y = lerp(y, CASTLE.y + (noise3(x * 8, z * 8, 2) - 0.5) * 0.012, k);
  // Lake basin.
  const D = lakeD(x, z);
  if (D < 1.2) {
    const bed = Math.max(pg + 0.03, LAKE.y - 0.05 - 0.05 * (1 - Math.min(1, D * D)) + (noise3(x * 5, z * 5, 3) - 0.5) * 0.015);
    const shore = Math.max(y, LAKE.y + 0.045 + 0.03 * smooth(1.0, 1.2, D));
    y = lerp(bed, shore, smooth(0.8, 1.04, D));
  }
  return y;
}

const C = {
  snow: new THREE.Color('#e8f1fb'),
  shade: new THREE.Color('#aec4e6'),
  deepSnow: new THREE.Color('#8fa8d4'),
  rock: new THREE.Color('#414c68'),
  rock2: new THREE.Color('#5d6a88'),
  ice: new THREE.Color('#79cbe9'),
  ice2: new THREE.Color('#a9e6f6'),
  stone: new THREE.Color('#6a7694'),
  bed: new THREE.Color('#1f6f90'),
  frostShore: new THREE.Color('#d4ecf8'),
};

export function buildTerrain(realm) {
  const geo = pageSurface({
    x0: -2.74, x1: 2.74, z0: -1.78, z1: 1.8, nx: 240, nz: 160, lift: 0, ragged: 0.16, corner: 0.6, seed: 12,
    heightFn: (x, z) => groundY(x, z) - pageY(x),
  });
  const pos = geo.attributes.position;
  const edge = geo.attributes.aEdge;
  const index = Array.from(geo.index.array);
  const keep = [];
  for (let i = 0; i < index.length; i += 3) {
    if ((edge.getX(index[i]) + edge.getX(index[i + 1]) + edge.getX(index[i + 2])) / 3 > 0.02) keep.push(index[i], index[i + 1], index[i + 2]);
  }
  geo.setIndex(keep);
  for (let i = 0; i < pos.count; i++) {
    const e = edge.getX(i);
    if (e < 0.09) pos.setY(i, pageY(pos.getX(i)) + 0.006 + Math.min(1, Math.max(0, e / 0.09)) * 0.03);
  }
  geo.computeVertexNormals();
  const col = new THREE.Color();
  let i = 0;
  colorize(geo, (p, n) => {
    const e = edge.getX(i++);
    const slope = 1 - n.y;
    const nz = noise3(p.x * 9, p.z * 9, 4);
    const high = smooth(1.15, 1.9, p.y);
    // Snow with blue hollows.
    col.copy(C.snow).lerp(C.shade, smooth(0.1, 0.55, fbm(p.x * 2.6, p.z * 2.6, 8, 3)) * 0.6);
    col.lerp(C.deepSnow, smooth(0.5, 0.12, p.y - 0.64) * 0.0);
    // Rock where it is steep.
    const rock = smooth(0.16 + high * 0.05, 0.42, slope + (nz - 0.5) * 0.22);
    col.lerp(nz > 0.5 ? C.rock : C.rock2, rock * 0.92);
    // Blue glacier ice.
    const gm = glacierMask(p.x, p.z);
    col.lerp(nz > 0.45 ? C.ice : C.ice2, smooth(0.22, 0.7, gm) * 0.85);
    // Castle plateau stone.
    const dc = Math.hypot((p.x - CASTLE.x) * 0.95, (p.z - CASTLE.z) * 1.15);
    col.lerp(C.stone, (1 - smooth(CASTLE.r * 0.95, CASTLE.r + 0.25, dc)) * 0.8);
    // Lake bed and frosted shore.
    const D = lakeD(p.x, p.z);
    if (D < 1.18) {
      col.lerp(C.frostShore, smooth(1.2, 0.98, D) * 0.6);
      col.lerp(C.bed, smooth(1.0, 0.86, D));
    }
    if (e < 0.14) col.lerp(C.shade, smooth(0.14, 0.04, e) * 0.8);
    return col;
  });
  const mat = realm.mats.terrain;
  const m = mesh(geo, mat, { cast: true, receive: true });
  return m;
}

/** Frost-bitten pines in little groves. */
export function buildPines(realm) {
  const r = rng(77);
  const m = new Mesher();
  const trunk = '#5b4b57';
  const needles = ['#3f8f98', '#3a7fa0', '#4aa09c'];
  const snow = '#f2f8ff';
  const groves = [
    [-2.2, 0.7, 0.55, 9], [-0.2, 1.38, 0.9, 7], [2.2, -0.05, 0.4, 5], [1.15, 1.45, 0.5, 6], [-1.2, -0.7, 0.45, 5],
    [2.35, 1.35, 0.35, 4], [-2.35, 1.35, 0.35, 5], [0.2, -0.15, 0.4, 4], [-0.55, -0.35, 0.28, 3],
  ];
  let count = 0;
  for (const [gx, gz, gr, n] of groves) {
    for (let k = 0; k < n; k++) {
      const a = r() * TAU, d = Math.sqrt(r()) * gr;
      const x = gx + Math.cos(a) * d, z = gz + Math.sin(a) * d;
      if (Math.abs(x) > 2.45 || z > 1.55 || z < -1.2) continue;
      if (lakeD(x, z) < 1.18 || glacierMask(x, z) > 0.28) continue;
      if (Math.hypot((x - CASTLE.x) * 0.95, (z - CASTLE.z) * 1.15) < CASTLE.r + 0.3) continue;
      const y = groundY(x, z);
      const slope = Math.abs(groundY(x + 0.03, z) - groundY(x - 0.03, z)) + Math.abs(groundY(x, z + 0.03) - groundY(x, z - 0.03));
      if (slope > 0.12 || y > 1.5) continue;
      const h = 0.32 + r() * 0.26;
      const tiers = 4;
      m.box(x, y - 0.02, z, 0.02, h * 0.3, 0.02, r() * 3, trunk);
      const lean = [(r() - 0.5) * 0.02, (r() - 0.5) * 0.02];
      for (let t = 0; t < tiers; t++) {
        const k = t / tiers;
        const y0 = y + h * (0.12 + k * 0.62);
        const rad = h * 0.3 * (1 - k * 0.7);
        const tierH = h * 0.42;
        const sides = 7;
        const rot = r() * 2;
        const ring = ringPts(x + lean[0] * t, y0, z + lean[1] * t, rad, sides, rot, () => 0.85 + r() * 0.3);
        const apex = [x + lean[0] * (t + 1), y0 + tierH, z + lean[1] * (t + 1)];
        const c = needles[Math.floor(r() * 3)];
        crown(m, ring, apex, c, c);
        // A cap of snow on the upper cone.
        const sring = ringPts(x + lean[0] * t, y0 + tierH * 0.42, z + lean[1] * t, rad * 0.78, sides, rot, () => 0.9 + r() * 0.2);
        crown(m, sring, apex, snow, snow);
      }
      count++;
    }
  }
  const o = new THREE.Mesh(m.build(), realm.mats.pine);
  o.castShadow = true;
  o.receiveShadow = true;
  realm.pineCount = count;
  return o;
}

/** Big blue glacier crystal clusters, plus crystal reefs on the shoreline. */
export function buildGlacierCrystals(realm) {
  const m = new Mesher();
  const spots = [];
  const place = (x, z, opts) => {
    const y = groundY(x, z);
    cluster(m, { at: [x, y, z], ...opts });
    spots.push({ x, y, z, h: opts.hMax });
  };
  // Massive spires on the right glacier.
  place(1.95, 0.92, { count: 11, spread: 0.3, hMin: 0.5, hMax: 1.35, rMin: 0.07, rMax: 0.15, lean: 0.55, seed: 3, tint: 0.1, glow: 0.5 });
  place(2.2, 0.62, { count: 7, spread: 0.2, hMin: 0.3, hMax: 0.8, rMin: 0.05, rMax: 0.1, lean: 0.8, seed: 4, tint: 0.3, bias: [0.3, 1, -0.1] });
  place(1.7, 1.25, { count: 8, spread: 0.24, hMin: 0.25, hMax: 0.7, rMin: 0.04, rMax: 0.09, lean: 0.9, seed: 5, tint: -0.1, bias: [-0.2, 1, 0.3] });
  place(2.4, 1.2, { count: 6, spread: 0.16, hMin: 0.2, hMax: 0.55, rMin: 0.04, rMax: 0.08, lean: 0.8, seed: 6, tint: 0.4 });
  // Left glacier.
  place(-2.05, -0.3, { count: 10, spread: 0.3, hMin: 0.45, hMax: 1.15, rMin: 0.06, rMax: 0.13, lean: 0.55, seed: 7, tint: 0.35, glow: 0.5 });
  place(-1.85, 0.1, { count: 7, spread: 0.2, hMin: 0.25, hMax: 0.65, rMin: 0.04, rMax: 0.09, lean: 0.85, seed: 8, tint: 0.1, bias: [0.2, 1, 0.2] });
  place(-2.3, -0.8, { count: 6, spread: 0.18, hMin: 0.25, hMax: 0.7, rMin: 0.04, rMax: 0.09, lean: 0.8, seed: 9, tint: 0.5 });
  // Shore reefs.
  place(0.95, 1.18, { count: 5, spread: 0.14, hMin: 0.16, hMax: 0.42, rMin: 0.03, rMax: 0.06, lean: 0.9, seed: 10, tint: 0.2 });
  place(-1.75, 1.2, { count: 5, spread: 0.14, hMin: 0.15, hMax: 0.4, rMin: 0.03, rMax: 0.06, lean: 0.9, seed: 11, tint: 0.35 });
  place(-0.6, 0.0, { count: 4, spread: 0.1, hMin: 0.14, hMax: 0.34, rMin: 0.03, rMax: 0.05, lean: 0.9, seed: 12, tint: 0.0 });
  // A few lone shards in the valleys.
  place(0.1, -0.12, { count: 3, spread: 0.08, hMin: 0.15, hMax: 0.4, rMin: 0.03, rMax: 0.06, lean: 0.7, seed: 13, tint: 0.2 });
  place(-1.2, -0.55, { count: 3, spread: 0.08, hMin: 0.15, hMax: 0.35, rMin: 0.03, rMax: 0.05, lean: 0.7, seed: 14, tint: 0.4 });
  const o = new THREE.Mesh(m.build(), realm.mats.ice);
  o.castShadow = true;
  o.renderOrder = 3;
  return { object: o, spots };
}

export const CASTLE_BASE = CASTLE.y + 0.125;

/** Rock footing under the castle: concentric faceted terraces. */
export function buildFooting(realm) {
  const m = new Mesher();
  const r = rng(5);
  const tiers = [
    [0.84, -0.14, 0.035, '#56627f'], [0.68, 0.035, 0.085, '#6a7694'], [0.56, 0.085, 0.125, '#8793b0'],
  ];
  const cx = CASTLE.x, cz = CASTLE.z;
  for (const [rad, y0, y1, c] of tiers) {
    const lo = ringPts(cx, CASTLE.y + y0, cz, rad, 12, 0.2, (i) => 0.94 + ((i * 7) % 5) * 0.025);
    const hi = ringPts(cx, CASTLE.y + y1, cz, rad * 0.97, 12, 0.2, (i) => 0.94 + ((i * 7) % 5) * 0.025);
    band(m, lo, hi, c, c);
    // Snow lip on each step.
    crown(m, hi, [cx, CASTLE.y + y1 + 0.004, cz], '#eef6ff', '#eef6ff');
  }
  void r;
  const o = new THREE.Mesh(m.build(), realm.mats.stone);
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}

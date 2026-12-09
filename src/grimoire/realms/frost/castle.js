// The Glacial Citadel: a keep, seven towers, crenellated curtain walls and a lit gate,
// all lofted procedurally from faceted rings.
import * as THREE from 'three';
import { rng, TAU } from '../../core/math.js';
import { Mesher, ringPts, band, crown, cluster, crystal } from './common.js';
import { CASTLE, CASTLE_BASE, groundY } from './terrain.js';

const WALL = ['#b9d6ec', '#cfe6f6', '#e6f4ff'];
const ROOF = ['#4fa9d8', '#7cc8ec', '#e9f8ff'];
const ROOF_DARK = ['#3a74b8', '#5b97d4', '#cfe9ff'];

const annulus = (m, outer, inner, col) => {
  const n = outer.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    m.quad(outer[j], outer[i], inner[i], inner[j], col);
  }
};

function windowAt(m, a, b, y, w, hh, out, glow = 1.5) {
  // a→b is the horizontal face edge; out is the outward normal (x,z).
  const mx = (a[0] + b[0]) / 2 + out[0] * 0.006, mz = (a[2] + b[2]) / 2 + out[1] * 0.006;
  let dx = b[0] - a[0], dz = b[2] - a[2];
  const L = Math.hypot(dx, dz);
  dx /= L; dz /= L;
  const hw = w / 2;
  const P = (s, yy) => [mx + dx * s, yy, mz + dz * s];
  const col = '#dffaff';
  m.quad(P(-hw, y), P(hw, y), P(hw, y + hh * 0.62), P(-hw, y + hh * 0.62), col, glow);
  m.tri(P(-hw, y + hh * 0.62), P(hw, y + hh * 0.62), P(0, y + hh), col, glow);
}

function icicles(m, ring, y, rnd, len = 0.07, every = 1) {
  const n = ring.length;
  for (let i = 0; i < n; i += every) {
    const j = (i + 1) % n;
    for (let k = 0; k < 2; k++) {
      const t = 0.25 + k * 0.5 + (rnd() - 0.5) * 0.15;
      const x = ring[i][0] + (ring[j][0] - ring[i][0]) * t;
      const z = ring[i][2] + (ring[j][2] - ring[i][2]) * t;
      const l = len * (0.5 + rnd() * 0.9);
      const w = 0.011 + rnd() * 0.007;
      const tip = [x, y - l, z];
      const a = [x - w, y, z], b = [x + w, y, z + w * 0.5], c = [x, y, z - w];
      m.tri(a, b, tip, ['#eaf8ff', '#eaf8ff', '#7fdcff'], [0.1, 0.1, 0.7]);
      m.tri(b, c, tip, ['#eaf8ff', '#eaf8ff', '#7fdcff'], [0.1, 0.1, 0.7]);
      m.tri(c, a, tip, ['#eaf8ff', '#eaf8ff', '#7fdcff'], [0.1, 0.1, 0.7]);
    }
  }
}

function tower(m, runes, rnd, { x, z, r, h, tiers = 4, sides = 8, spire = 0.4, seed = 0, dark = false, base = CASTLE_BASE, runeEvery = 0 }) {
  h *= 0.9;
  spire *= 0.9;
  const ht = h / tiers;
  let y = base - 0.01;
  let rr = r * 1.08;
  const rot = Math.PI / sides + seed * 0.3;
  let ringLo = ringPts(x, y, z, rr, sides, rot);
  for (let t = 0; t < tiers; t++) {
    const rTop = r * (1.06 - 0.16 * ((t + 1) / tiers));
    const ringHi = ringPts(x, y + ht, z, rTop, sides, rot);
    const k0 = t / tiers, k1 = (t + 1) / tiers;
    const cLo = WALL[0], cHi = WALL[1];
    band(m, ringLo, ringHi, cLo, cHi, 0.05, 0.03);
    // Arched windows on alternating faces.
    for (let i = 0; i < sides; i += 2) {
      const j = (i + 1) % sides;
      const nx = Math.cos(rot + ((i + 0.5) / sides) * TAU), nz = Math.sin(rot + ((i + 0.5) / sides) * TAU);
      if ((i / 2 + t + seed) % 3 === 2) continue;
      const fw = Math.hypot(ringLo[j][0] - ringLo[i][0], ringLo[j][2] - ringLo[i][2]);
      windowAt(m, ringLo[i], ringLo[j], y + ht * 0.22, fw * 0.36, ht * 0.56, [nx, nz]);
    }
    if (runeEvery && t % runeEvery === 0 && t > 0) {
      for (let q = 0; q < 3; q++) {
        const a = rot + ((q * 2 + 1.5 + t) / sides) * TAU;
        runes.push({ p: [x + Math.cos(a) * (rTop + 0.004), y + ht * 0.82, z + Math.sin(a) * (rTop + 0.004)], n: [Math.cos(a), 0, Math.sin(a)], s: r * 0.55, g: Math.floor(rnd() * 16), rot: Math.PI / 2 });
      }
    }
    // Cornice.
    const c0 = ringPts(x, y + ht - 0.03, z, rTop * 1.0, sides, rot);
    const c1 = ringPts(x, y + ht - 0.008, z, rTop * 1.26, sides, rot);
    const c2 = ringPts(x, y + ht + 0.02, z, rTop * 1.26, sides, rot);
    band(m, ringHi, c0, WALL[1], WALL[1]);
    band(m, c0, c1, WALL[1], WALL[2], 0.08, 0.12);
    band(m, c1, c2, WALL[2], WALL[2], 0.14, 0.14);
    if (t < tiers - 1) {
      const inner = ringPts(x, y + ht + 0.02, z, r * (1.06 - 0.16 * ((t + 1) / tiers)) * 0.96, sides, rot);
      annulus(m, c2, inner, '#f0f9ff');
      icicles(m, c1, y + ht - 0.008, rnd, 0.05 + 0.02 * (tiers - t), 1);
      ringLo = inner;
      y += ht + 0.02;
    } else {
      icicles(m, c1, y + ht - 0.008, rnd, 0.06, 1);
      y += ht + 0.02;
      // Roof: swept concave spire.
      const roof = dark ? ROOF_DARK : ROOF;
      const s0 = ringPts(x, y, z, rTop * 1.34, sides, rot);
      const s1 = ringPts(x, y + spire * 0.28, z, rTop * 0.95, sides, rot + 0.1);
      const s2 = ringPts(x, y + spire * 0.66, z, rTop * 0.5, sides, rot + 0.2);
      const apex = [x, y + spire, z];
      annulus(m, s0, c2, '#e6f4ff');
      band(m, s0, s1, roof[0], roof[1], 0.2, 0.26);
      band(m, s1, s2, roof[1], roof[2], 0.26, 0.2);
      crown(m, s2, apex, roof[2], '#ffffff', 0.2, 0.9);
      // Finial crystal.
      crystal(m, { base: apex.slice(), dir: [0.0, 1, 0], h: 0.1 + r * 0.55, r: 0.014 + r * 0.06, seed: seed + 40, glow: 1.2, tipGlow: 1.0 });
      return apex;
    }
    rr = rTop;
  }
  return null;
}

function wall(m, rnd, a, b, { h = 0.26, th = 0.05, base = CASTLE_BASE }) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const L = Math.hypot(dx, dz);
  const rotY = Math.atan2(-dz, dx);
  const cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2;
  m.box(cx, base - 0.01, cz, L, h, th, rotY, '#c2dcef');
  const n = Math.max(2, Math.floor(L / 0.075));
  for (let i = 0; i < n; i += 2) {
    const t = (i + 0.5) / n - 0.5;
    const px = cx + (dx / L) * L * t, pz = cz + (dz / L) * L * t;
    m.box(px, base - 0.01 + h, pz, L / n * 0.9, 0.04, th * 1.15, rotY, '#e8f5ff', 0.1);
  }
  // Arrow slit glow.
  for (let i = 1; i < n; i += 4) {
    const t = (i + 0.5) / n - 0.5;
    const nx = dz / L, nz = -dx / L;
    const px = cx + dx * t + nx * (th / 2 + 0.003), pz = cz + dz * t + nz * (th / 2 + 0.003);
    m.box(px, base - 0.01 + h * 0.45, pz, 0.012, 0.07, 0.012, rotY, '#dffaff', 2.0);
  }
}

export function buildCastle(realm) {
  const m = new Mesher();
  const rnd = rng(1881);
  const runes = [];
  const cx = CASTLE.x, cz = CASTLE.z;
  const P = (dx, dz) => [cx + dx, cz + dz];

  // Back to front so overlaps read well.
  const keepTip = tower(m, runes, rnd, { x: cx, z: cz - 0.02, r: 0.2, h: 1.05, tiers: 5, sides: 8, spire: 0.62, seed: 1, runeEvery: 1 });
  tower(m, runes, rnd, { x: cx - 0.38, z: cz - 0.2, r: 0.11, h: 0.78, tiers: 4, spire: 0.36, seed: 2, dark: true });
  tower(m, runes, rnd, { x: cx + 0.38, z: cz - 0.22, r: 0.11, h: 0.92, tiers: 4, spire: 0.4, seed: 3, runeEvery: 2 });
  tower(m, runes, rnd, { x: cx, z: cz - 0.4, r: 0.085, h: 1.0, tiers: 5, sides: 6, spire: 0.42, seed: 4, dark: true });
  tower(m, runes, rnd, { x: cx - 0.36, z: cz + 0.28, r: 0.09, h: 0.55, tiers: 3, spire: 0.3, seed: 5 });
  tower(m, runes, rnd, { x: cx + 0.36, z: cz + 0.28, r: 0.09, h: 0.62, tiers: 3, spire: 0.32, seed: 6, dark: true });
  tower(m, runes, rnd, { x: cx - 0.13, z: cz + 0.42, r: 0.065, h: 0.4, tiers: 2, sides: 6, spire: 0.24, seed: 7 });
  tower(m, runes, rnd, { x: cx + 0.13, z: cz + 0.42, r: 0.065, h: 0.4, tiers: 2, sides: 6, spire: 0.24, seed: 8 });

  // Curtain walls.
  const W = { h: 0.26, th: 0.05 };
  wall(m, rnd, P(-0.38, -0.2), P(-0.4, 0.28), W);
  wall(m, rnd, P(0.38, -0.22), P(0.36, 0.28), W);
  wall(m, rnd, P(-0.38, -0.2), P(0, -0.4), W);
  wall(m, rnd, P(0.38, -0.22), P(0, -0.4), W);
  wall(m, rnd, P(-0.36, 0.28), P(-0.13, 0.42), W);
  wall(m, rnd, P(0.36, 0.28), P(0.13, 0.42), W);
  // Gate: lintel over a glowing pointed arch.
  const gy = CASTLE_BASE - 0.01;
  m.box(cx, gy + 0.2, cz + 0.42, 0.14, 0.12, 0.06, 0, '#d7ecfa');
  const gz = cz + 0.452;
  const arch = '#effcff';
  m.quad([cx - 0.04, gy, gz], [cx + 0.04, gy, gz], [cx + 0.04, gy + 0.11, gz], [cx - 0.04, gy + 0.11, gz], arch, 2.4);
  m.tri([cx - 0.04, gy + 0.11, gz], [cx + 0.04, gy + 0.11, gz], [cx, gy + 0.19, gz], arch, 2.4);

  // Ice growing through the walls: crystal sprays at the foot of the castle.
  const sprays = [[-0.55, 0.05, 0.3], [0.58, 0.12, 0.28], [-0.2, -0.55, 0.34], [0.32, -0.5, 0.3], [0.5, 0.38, 0.22], [-0.5, 0.38, 0.2]];
  sprays.forEach(([dx, dz, hMax], i) => {
    const x = cx + dx, z = cz + dz;
    const y = Math.max(CASTLE_BASE - 0.08, groundY(x, z));
    cluster(m, { at: [x, y, z], count: 5, spread: 0.07, hMin: hMax * 0.4, hMax, rMin: 0.018, rMax: 0.04, lean: 0.9, seed: 60 + i, tint: 0.2, glow: 0.7, bias: [dx * 0.6, 0.8, dz * 0.6] });
  });

  const obj = new THREE.Mesh(m.build(), realm.mats.castle);
  obj.castShadow = true;
  obj.receiveShadow = true;
  return { object: obj, beacon: [keepTip[0], keepTip[1] + 0.15, keepTip[2]], runes, gate: [cx, CASTLE_BASE + 0.1, cz + 0.5] };
}

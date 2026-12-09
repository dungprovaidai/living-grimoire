// Stylised vegetation shared by the ocean and forest pages.
import * as THREE from 'three';
import { painted } from '../core/materials.js';
import { taperedTube, colorize, merge, instanced, jitter, flat, mesh } from '../core/geometry.js';
import { rng, noise3, lerp, TAU } from '../core/math.js';

const UP = new THREE.Vector3(0, 1, 0);
const _color = new THREE.Color();

/** Pointed, slightly folded leaf. Base at the origin, tip along +y. */
export function leafGeometry() {
  const g = new THREE.BufferGeometry();
  const p = [
    0, 0, 0, 0.3, 0.38, 0.07, 0, 0.45, 0,
    0, 0, 0, 0, 0.45, 0, -0.3, 0.38, 0.07,
    0.3, 0.38, 0.07, 0, 1, 0, 0, 0.45, 0,
    0, 0.45, 0, 0, 1, 0, -0.3, 0.38, 0.07,
  ];
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}

export function mixPalette(palette, t) {
  const n = palette.length - 1;
  const f = Math.min(n - 1e-5, Math.max(0, t * n));
  const i = Math.floor(f);
  return _color.set(palette[i]).lerp(new THREE.Color(palette[i + 1]), f - i).getHex();
}

/**
 * Clumped canopy: a dark core per blob wrapped in many individual leaves,
 * tinted lighter toward the top so it reads like a painted tree.
 */
export function canopy(U, blobs, {
  palette = ['#1f4a1c', '#3f7d24', '#76ab2f', '#c2dc57'], leaf = 0.13, density = 560, seed = 1, sway = 0.022,
} = {}) {
  const r = rng(seed);
  const group = new THREE.Group();
  const cores = [];
  const transforms = [];
  const q = new THREE.Quaternion();
  const dir = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  let minY = Infinity, maxY = -Infinity;
  for (const [, y, , rad] of blobs) {
    minY = Math.min(minY, y - rad);
    maxY = Math.max(maxY, y + rad);
  }
  for (const [bx, by, bz, rad] of blobs) {
    const core = flat(jitter(new THREE.IcosahedronGeometry(rad * 0.74, 2), rad * 0.14, 6 / rad, seed));
    core.scale(1, 0.82, 1);
    core.translate(bx, by, bz);
    colorize(core, (p) => mixPalette(palette, 0.06 + 0.38 * ((p.y - minY) / (maxY - minY))));
    cores.push(core);
    const count = Math.floor(density * (rad / 0.5) ** 2);
    for (let i = 0; i < count; i++) {
      // Even spread on a sphere, with a bias away from the underside.
      const u = r() * 2 - 1;
      const a = r() * TAU;
      const s = Math.sqrt(1 - u * u);
      dir.set(s * Math.cos(a), u, s * Math.sin(a));
      if (dir.y < -0.55 && r() < 0.7) dir.y *= -1;
      const lump = 0.84 + noise3(dir.x * 3 + bx * 5, dir.y * 3 + by, dir.z * 3) * 0.4 + r() * 0.08;
      const p = [bx + dir.x * rad * lump, by + dir.y * rad * lump * 0.82, bz + dir.z * rad * lump];
      // Leaves hang off the clump, tipped downward and outward.
      tmp.copy(dir).multiplyScalar(0.75).add(new THREE.Vector3(r.range(-0.6, 0.6), r.range(-0.9, 0.15), r.range(-0.6, 0.6))).normalize();
      q.setFromUnitVectors(UP, tmp);
      const roll = new THREE.Quaternion().setFromAxisAngle(tmp, r() * TAU);
      const size = leaf * r.range(0.72, 1.25);
      const lightT = (p[1] - minY) / (maxY - minY) * 0.72 + dir.y * 0.2 - dir.x * 0.08 + dir.z * 0.04 + r.range(-0.12, 0.2);
      transforms.push({ p, q: roll.clone().multiply(q), s: size, c: mixPalette(palette, lightT) });
    }
  }
  const coreMat = painted(U, { vertexColors: true, rim: 0.12, mottle: 0.3, mottleScale: 9, ao: 0, sway, swayBase: 0.9 });
  const leafMat = painted(U, { side: THREE.DoubleSide, rim: 0.2, mottle: 0.08, ao: 0, roughness: 0.72, sway, swayBase: 0.9 });
  group.add(mesh(merge(cores), coreMat));
  group.add(instanced(leafGeometry(), leafMat, transforms, { cast: true }));
  return group;
}

/** Twisting trunk made of braided strands with spreading roots. */
export function trunk(U, { height = 1.6, radius = 0.17, lean = [0, 0], seed = 3, branches = [], color = '#6d4327' } = {}) {
  const r = rng(seed);
  const parts = [];
  const spine = [];
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    spine.push(new THREE.Vector3(
      lean[0] * t * t + Math.sin(t * 5 + seed) * 0.07 * (1 - t * 0.4),
      t * height,
      lean[1] * t * t + Math.cos(t * 4 + seed * 2) * 0.05,
    ));
  }
  const core = new THREE.CatmullRomCurve3(spine);
  const strands = 4;
  for (let k = 0; k < strands; k++) {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const c = core.getPoint(t);
      const a = (k / strands) * TAU + t * 3.4 + seed;
      const off = radius * (0.5 - t * 0.22) + Math.pow(1 - t, 5) * radius * 0.8;
      pts.push([c.x + Math.cos(a) * off, c.y, c.z + Math.sin(a) * off]);
    }
    parts.push(taperedTube(pts, (t) => radius * lerp(0.72, 0.28, Math.pow(t, 0.7)), { segments: 22, radial: 6 }));
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + r.range(-0.3, 0.3);
    const len = radius * r.range(2.4, 4.0);
    parts.push(taperedTube([
      [Math.cos(a) * radius * 0.4, radius * 2.0, Math.sin(a) * radius * 0.4],
      [Math.cos(a) * radius * 1.25, radius * 0.6, Math.sin(a) * radius * 1.25],
      [Math.cos(a + 0.2) * len * 0.75, radius * 0.18, Math.sin(a + 0.2) * len * 0.75],
      [Math.cos(a + 0.35) * len, -0.04, Math.sin(a + 0.35) * len],
    ], (t) => radius * lerp(0.46, 0.06, t), { segments: 10, radial: 5 }));
  }
  for (const [from, tx, ty, tz] of branches) {
    const s = core.getPoint(from);
    parts.push(taperedTube([
      [s.x, s.y, s.z],
      [lerp(s.x, tx, 0.45), lerp(s.y, ty, 0.72), lerp(s.z, tz, 0.45)],
      [tx, ty, tz],
    ], (t) => radius * lerp(0.42, 0.1, t), { segments: 10, radial: 5 }));
  }
  const geo = merge(parts, ['position', 'normal']);
  colorize(geo, (p, n) => {
    const ridge = noise3(p.x * 26, p.y * 5, p.z * 26);
    _color.set(color).multiplyScalar(0.62 + ridge * 0.8 + Math.max(0, -n.x * 0.15 + n.y * 0.2));
    return _color.getHex();
  });
  const mat = painted(U, { vertexColors: true, rim: 0.25, mottle: 0.25, mottleScale: 8, ao: 0.35 });
  return { object: mesh(geo, mat), curve: core };
}

export function grassGeometry(blades = 7, seed = 5) {
  const r = rng(seed);
  const pos = [];
  const col = [];
  for (let i = 0; i < blades; i++) {
    const a = r() * TAU;
    const off = r() * 0.35;
    const x = Math.cos(a) * off, z = Math.sin(a) * off;
    const h = r.range(0.6, 1.1);
    const w = r.range(0.07, 0.12);
    const bend = r.range(0.15, 0.55);
    const tx = x + Math.cos(a) * bend, tz = z + Math.sin(a) * bend;
    const sx = -Math.sin(a) * w, sz = Math.cos(a) * w;
    const mx = lerp(x, tx, 0.35), mz = lerp(z, tz, 0.35), my = h * 0.65;
    const v = [
      [x - sx, 0, z - sz, 0.55], [x + sx, 0, z + sz, 0.55],
      [mx + sx * 0.7, my, mz + sz * 0.7, 0.95], [mx - sx * 0.7, my, mz - sz * 0.7, 0.95],
      [tx, h * 0.95, tz, 1.3],
    ];
    for (const k of [0, 1, 2, 0, 2, 3, 3, 2, 4]) {
      pos.push(v[k][0], v[k][1], v[k][2]);
      col.push(v[k][3], v[k][3], v[k][3]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // Upward normals keep tufts softly lit from any side.
  const n = new Float32Array(pos.length);
  for (let i = 1; i < n.length; i += 3) n[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return g;
}

export function flowerGeometry() {
  const pos = [], col = [];
  const petals = 5;
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * TAU;
    const p = (ang, rad, y) => [Math.cos(ang) * rad, y, Math.sin(ang) * rad];
    const v = [p(a, 0, 0.02), p(a - 0.5, 0.65, 0.14), p(a, 1, 0.2), p(a + 0.5, 0.65, 0.14)];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      pos.push(...v[k]);
      const s = k === 0 ? 0.7 : 1.15;
      col.push(s, s, s);
    }
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU, b = ((i + 1) / 6) * TAU;
    pos.push(0, 0.3, 0, Math.cos(b) * 0.3, 0.1, Math.sin(b) * 0.3, Math.cos(a) * 0.3, 0.1, Math.sin(a) * 0.3);
    for (let k = 0; k < 3; k++) col.push(2.4, 1.9, 0.5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** A frond: a curved midrib with narrow leaflets down both sides. */
function frondGeometry(length, droop, seed) {
  const r = rng(seed);
  const pos = [], col = [];
  const mid = (t) => new THREE.Vector3(t * length, Math.sin(t * 2.2) * length * 0.42 - t * t * droop, 0);
  const n = 15;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    const a = mid(t0), b = mid(t1);
    const spread = Math.sin(Math.min(1, t0 * 1.1 + 0.12) * Math.PI) * length * 0.27;
    for (const s of [-1, 1]) {
      const tip = mid(Math.min(1, t0 + 0.2));
      tip.z += s * spread * r.range(0.85, 1.15);
      tip.y -= spread * 0.34;
      pos.push(a.x, a.y, a.z, tip.x, tip.y, tip.z, b.x, b.y, b.z);
      const l = 0.75 + t0 * 0.45 + (s > 0 ? 0.12 : 0);
      col.push(0.6, 0.6, 0.6, l * 1.2, l * 1.2, l, l, l, l);
    }
    pos.push(a.x, a.y + 0.008, 0.012, b.x, b.y + 0.008, 0, a.x, a.y + 0.008, -0.012);
    for (let k = 0; k < 3; k++) col.push(1.3, 1.2, 0.7);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export function palm(U, { height = 0.8, lean = 0.22, seed = 2, size = 0.46 } = {}) {
  const r = rng(seed);
  const group = new THREE.Group();
  const pts = [[0, -0.05, 0], [lean * 0.18, height * 0.35, 0], [lean * 0.55, height * 0.72, 0.02], [lean, height, 0.04]];
  const trunkGeo = taperedTube(pts, (t) => lerp(0.055, 0.032, t) * (1 + 0.16 * Math.pow((t * 9) % 1, 2)), { segments: 40, radial: 7 });
  colorize(trunkGeo, (p) => (Math.floor(p.y * 22) % 2 ? '#8a6238' : '#a77c48'));
  group.add(mesh(trunkGeo, painted(U, { vertexColors: true, rim: 0.2, ao: 0.2, sway: 0.012, swayBase: 0.8 })));
  const fronds = [];
  const count = 8;
  for (let i = 0; i < count; i++) {
    const g = frondGeometry(size * r.range(0.82, 1.1), size * r.range(0.45, 0.75), seed + i);
    g.rotateZ(r.range(-0.12, 0.3));
    g.rotateY((i / count) * TAU + r.range(-0.2, 0.2));
    g.translate(lean, height, 0.04);
    fronds.push(g);
  }
  const frondMat = painted(U, {
    vertexColors: true, color: 0x58a238, side: THREE.DoubleSide, rim: 0.2, ao: 0, sway: 0.03, swayBase: 0.8, cursorBend: 0.05,
  });
  group.add(mesh(merge(fronds, ['position', 'normal', 'color']), frondMat));
  const nuts = [];
  for (let i = 0; i < 3; i++) {
    const s = new THREE.SphereGeometry(0.036, 8, 6);
    s.translate(lean + Math.cos(i * 2.1) * 0.04, height - 0.035, 0.04 + Math.sin(i * 2.1) * 0.04);
    nuts.push(s);
  }
  group.add(mesh(merge(nuts, ['position', 'normal']), painted(U, { color: 0x8a5a24, ao: 0, sway: 0.012, swayBase: 0.8 })));
  return group;
}

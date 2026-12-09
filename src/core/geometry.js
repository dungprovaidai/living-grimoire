import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pageY } from './layout.js';
import { rng, noise3, fbm, clamp, lerp } from './math.js';

export { mergeGeometries };

const _c = new THREE.Color();

/** Paint vertex colours from a function of (position, normal, index). */
export function colorize(geo, fn) {
  const pos = geo.attributes.position;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const nor = geo.attributes.normal;
  const col = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    const c = fn(p, n, i);
    _c.set(c);
    col[i * 3] = _c.r;
    col[i * 3 + 1] = _c.g;
    col[i * 3 + 2] = _c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

export function setGlow(geo, fn) {
  const pos = geo.attributes.position;
  const arr = new Float32Array(pos.count);
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    arr[i] = fn(p, i);
  }
  geo.setAttribute('aGlow', new THREE.BufferAttribute(arr, 1));
  return geo;
}

/** Strip to position/normal/color so unlike primitives can be merged. */
export function clean(geo, keep = ['position', 'normal', 'color']) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const name of Object.keys(g.attributes)) {
    if (!keep.includes(name)) g.deleteAttribute(name);
  }
  return g;
}

export function merge(list, keep) {
  const cleaned = list.map((g) => clean(g, keep));
  const out = mergeGeometries(cleaned, false);
  if (!out) throw new Error('mergeGeometries failed: attribute mismatch');
  return out;
}

export function flat(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}

/** Displace vertices consistently by position so shared corners stay welded. */
export function jitter(geo, amount, freq = 2, seed = 0) {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    pos.setXYZ(
      i,
      x + (noise3(x * freq + seed, y * freq, z * freq) - 0.5) * amount * 2,
      y + (noise3(x * freq, y * freq + seed + 17.3, z * freq) - 0.5) * amount * 2,
      z + (noise3(x * freq, y * freq, z * freq + seed + 41.7) - 0.5) * amount * 2,
    );
  }
  pos.needsUpdate = true;
  return geo;
}

/** A faceted boulder. */
export function rockGeometry(radius, seed = 1, { detail = 1, rough = 0.38, sx = 1, sy = 1, sz = 1 } = {}) {
  const r = rng(seed);
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const pos = g.attributes.position;
  const off = r() * 100;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = v.clone().normalize();
    const k = 1 + (noise3(n.x * 1.7 + off, n.y * 1.7, n.z * 1.7) - 0.5) * rough * 2.2;
    v.multiplyScalar(k);
    pos.setXYZ(i, v.x * sx, v.y * sy, v.z * sz);
  }
  return flat(g);
}

/** Tube with per-ring radius, for trunks, roots, vines and coral. */
export function taperedTube(points, radiusFn, { segments = 16, radial = 7, twist = 0, caps = true } = {}) {
  const curve = points.getPoint ? points : new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const frames = curve.computeFrenetFrames(segments, false);
  const positions = [];
  const uvs = [];
  const indices = [];
  const P = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t, P);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2 + twist * t;
      const rad = radiusFn(t, a);
      const cx = Math.cos(a), cy = Math.sin(a);
      positions.push(
        P.x + (N.x * cx + B.x * cy) * rad,
        P.y + (N.y * cx + B.y * cy) * rad,
        P.z + (N.z * cx + B.z * cy) * rad,
      );
      uvs.push(j / radial, t);
    }
  }
  const row = radial + 1;
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * row + j, b = a + row;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  if (caps) {
    const P1 = curve.getPointAt(1);
    const tip = positions.length / 3;
    positions.push(P1.x, P1.y, P1.z);
    uvs.push(0.5, 1);
    for (let j = 0; j < radial; j++) {
      const a = segments * row + j;
      indices.push(a, a + 1, tip);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/**
 * Flat ribbon along a 3D path. uv.x runs along the path (in world units),
 * uv.y across it from 0 to 1.
 */
export function ribbon(points, widthFn, { segments = 60, across = 4, up = [0, 1, 0], bulge = 0, normalFn = null } = {}) {
  const curve = points.getPoint ? points : new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const len = curve.getLength();
  const positions = [], uvs = [], along = [], indices = [];
  const P = new THREE.Vector3(), T = new THREE.Vector3(), S = new THREE.Vector3(), N = new THREE.Vector3();
  const U = new THREE.Vector3(...up);
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t, P);
    curve.getTangentAt(t, T);
    const upv = normalFn ? normalFn(t, P) : U;
    S.crossVectors(T, upv).normalize();
    N.crossVectors(S, T).normalize();
    const w = widthFn(t);
    for (let j = 0; j <= across; j++) {
      const a = j / across;
      const k = (a - 0.5) * w;
      const b = Math.sin(a * Math.PI) * bulge * w;
      positions.push(P.x + S.x * k + N.x * b, P.y + S.y * k + N.y * b, P.z + S.z * k + N.z * b);
      uvs.push(t * len, a);
      along.push(t);
    }
  }
  const row = across + 1;
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < across; j++) {
      const a = i * row + j, b = a + row;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('aAlong', new THREE.Float32BufferAttribute(along, 1));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/**
 * A surface draped over the open pages. `aEdge` holds the distance to a ragged
 * boundary so shaders can feather or tear the rim.
 */
export function pageSurface({
  x0 = -2.7, x1 = 2.7, z0 = -1.76, z1 = 1.76, nx = 140, nz = 90, lift = 0.02,
  heightFn = null, ragged = 0.16, seed = 3, corner = 0.35,
} = {}) {
  const positions = [], uvs = [], edge = [], indices = [];
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const hw = (x1 - x0) / 2, hd = (z1 - z0) / 2;
  for (let j = 0; j <= nz; j++) {
    const z = lerp(z0, z1, j / nz);
    for (let i = 0; i <= nx; i++) {
      const x = lerp(x0, x1, i / nx);
      // Rounded-rectangle signed distance, perturbed with noise.
      const qx = Math.abs(x - cx) - (hw - corner);
      const qz = Math.abs(z - cz) - (hd - corner);
      const outside = Math.hypot(Math.max(qx, 0), Math.max(qz, 0));
      const inside = Math.min(Math.max(qx, qz), 0);
      let d = corner - (outside + inside);
      d += (fbm(x * 2.3 + seed, z * 2.3, seed, 3) - 0.5) * ragged * 2.4 - ragged * 0.25;
      const y = pageY(x) + lift + (heightFn ? heightFn(x, z, d) : 0);
      positions.push(x, y, z);
      uvs.push(i / nx, 1 - j / nz);
      edge.push(d);
    }
  }
  const row = nx + 1;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * row + i, b = a + row;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 1));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** Voronoi cells clipped to a rectangle (small seed counts only). */
export function voronoiCells(seeds, [x0, z0, x1, z1]) {
  return seeds.map((s, i) => {
    let poly = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    for (let k = 0; k < seeds.length; k++) {
      if (k === i) continue;
      const o = seeds[k];
      const dx = o[0] - s[0], dz = o[1] - s[1];
      if (dx * dx + dz * dz > 2.5) continue;
      const mx = (s[0] + o[0]) / 2, mz = (s[1] + o[1]) / 2;
      const side = (p) => (p[0] - mx) * dx + (p[1] - mz) * dz;
      const next = [];
      for (let v = 0; v < poly.length; v++) {
        const a = poly[v], b = poly[(v + 1) % poly.length];
        const da = side(a), db = side(b);
        if (da <= 0) next.push(a);
        if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
          const t = da / (da - db);
          next.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]);
        }
      }
      poly = next;
      if (!poly.length) break;
    }
    return poly;
  });
}

/** A bevelled stone block from a 2D polygon, draped on the page. */
export function stonePrism(poly, height, { inset = 0.82, bevel = 0.06, tilt = [0, 0], base = (x) => pageY(x), sink = 0.12, crag = 0, rand = Math.random } = {}) {
  const n = poly.length;
  let cx = 0, cz = 0;
  for (const p of poly) { cx += p[0]; cz += p[1]; }
  cx /= n; cz /= n;
  // Blocks straddling the gutter ride on their highest side.
  let ground = base(cx);
  for (const p of poly) ground = Math.max(ground, base(p[0]) - 0.05);
  const topY = (x, z) => ground + height + (x - cx) * tilt[0] + (z - cz) * tilt[1];
  const ring = (scale, yFn) => poly.map(([x, z], i) => {
    const px = cx + (x - cx) * scale, pz = cz + (z - cz) * scale;
    return [px, yFn(px, pz, i), pz];
  });
  // Hewn blocks get uneven corners.
  const bump = poly.map(() => (crag ? (rand() - 0.5) * crag * 1.3 : 0));
  const bottom = ring(0.94, (x) => base(x) - sink);
  const shoulder = ring(1.0, (x, z, i) => topY(x, z) - bevel + bump[i]);
  const top = ring(inset, (x, z, i) => topY(x, z) + bump[i]);
  const center = [cx, topY(cx, cz) + bevel * 0.35 + crag * 0.4, cz];
  const out = [];
  const tri = (a, b, c) => out.push(...a, ...b, ...c);
  // Orientation: make sure faces point outwards regardless of winding.
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const flip = area > 0;
  const face = (a, b, c) => (flip ? tri(a, c, b) : tri(a, b, c));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    face(bottom[i], bottom[j], shoulder[j]);
    face(bottom[i], shoulder[j], shoulder[i]);
    face(shoulder[i], shoulder[j], top[j]);
    face(shoulder[i], top[j], top[i]);
    if (!crag) face(top[i], top[j], center);
  }
  if (crag) {
    // A broken inner ring gives the top face a hewn surface.
    const mid = top.map((p) => {
      const k = 0.35 + rand() * 0.3;
      return [cx + (p[0] - cx) * k, center[1] + (rand() - 0.5) * crag, cz + (p[2] - cz) * k];
    });
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      face(top[i], top[j], mid[j]);
      face(top[i], mid[j], mid[i]);
      face(mid[i], mid[j], center);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}

/** Instanced mesh helper: transforms is a list of {p, r, s, c}. */
export function instanced(geometry, material, transforms, { cast = false, receive = false } = {}) {
  const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  transforms.forEach((t, i) => {
    p.set(...t.p);
    if (t.q) q.copy(t.q); else q.setFromEuler(e.set(...(t.r || [0, 0, 0])));
    const sc = t.s ?? 1;
    if (Array.isArray(sc)) s.set(...sc); else s.setScalar(sc);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
    if (t.c !== undefined) mesh.setColorAt(i, _c.set(t.c));
  });
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  mesh.computeBoundingSphere();
  return mesh;
}

export function mesh(geo, mat, { cast = true, receive = true, pos, rot, scale } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = receive;
  if (pos) m.position.set(...pos);
  if (rot) m.rotation.set(...rot);
  if (scale !== undefined) Array.isArray(scale) ? m.scale.set(...scale) : m.scale.setScalar(scale);
  return m;
}

export { clamp };

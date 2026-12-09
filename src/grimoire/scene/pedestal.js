import * as THREE from 'three';
import { PEDESTAL_TOP } from '../core/layout.js';
import { stone, pedestalTop } from '../core/textures.js';
import { jitter, colorize, merge } from '../core/geometry.js';
import { noise3 } from '../core/math.js';

const SIDES = 8;
const PHI0 = -0.29; // turns one face almost toward the opening camera
const R = 3.08;
const SHAFT = 2.46;

function boxUV(geo, scale = 0.42) {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
    if (Math.abs(ny) > 0.72) {
      uv[i * 2] = x * scale;
      uv[i * 2 + 1] = z * scale;
    } else {
      const len = Math.hypot(nx, nz) || 1;
      uv[i * 2] = ((x * nz - z * nx) / len) * scale;
      uv[i * 2 + 1] = y * scale;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

function lathe(profile) {
  // Subdivide each profile edge so the chipped silhouette has something to move.
  const pts = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [r0, y0] = profile[i], [r1, y1] = profile[i + 1];
    const steps = Math.max(1, Math.round(Math.abs(y1 - y0) / 0.18));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      pts.push(new THREE.Vector2(r0 + (r1 - r0) * t, y0 + (y1 - y0) * t));
    }
  }
  pts.push(new THREE.Vector2(...profile[profile.length - 1]));
  // Extra radial subdivisions along every flat face.
  const sub = 6;
  const positions = [];
  const vert = (face, k, p) => {
    const a0 = PHI0 + (face / SIDES) * Math.PI * 2;
    const a1 = PHI0 + ((face + 1) / SIDES) * Math.PI * 2;
    const t = k / sub;
    return [
      p.x * (Math.sin(a0) * (1 - t) + Math.sin(a1) * t),
      p.y,
      p.x * (Math.cos(a0) * (1 - t) + Math.cos(a1) * t),
    ];
  };
  for (let f = 0; f < SIDES; f++) {
    for (let k = 0; k < sub; k++) {
      for (let j = 0; j < pts.length - 1; j++) {
        const a = vert(f, k, pts[j]), b = vert(f, k + 1, pts[j]);
        const c = vert(f, k + 1, pts[j + 1]), d = vert(f, k, pts[j + 1]);
        positions.push(...a, ...b, ...d, ...b, ...c, ...d);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  jitter(g, 0.014, 5.5, 3);
  g.computeVertexNormals();
  return g;
}

/** A pointed gothic arch frame in the xy plane. */
function archFrame(w, h, t) {
  const outline = (ww, hh, y0) => {
    const p = new THREE.Path();
    p.moveTo(-ww / 2, y0);
    p.lineTo(-ww / 2, hh - ww * 0.62);
    p.quadraticCurveTo(-ww / 2, hh - ww * 0.14, 0, hh);
    p.quadraticCurveTo(ww / 2, hh - ww * 0.14, ww / 2, hh - ww * 0.62);
    p.lineTo(ww / 2, y0);
    p.closePath();
    return p;
  };
  const shape = new THREE.Shape(outline(w, h, 0).getPoints(10));
  shape.holes.push(new THREE.Path(outline(w - t * 2, h - t * 1.4, t).getPoints(10).reverse()));
  return new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.025, bevelSegments: 1 });
}

export function createPedestal() {
  const group = new THREE.Group();
  group.position.y = PEDESTAL_TOP;
  const tex = stone();
  const mat = new THREE.MeshStandardMaterial({
    map: tex.map, normalMap: tex.normalMap, roughness: 0.8, metalness: 0.06,
    color: 0xa2a0a6, vertexColors: true,
  });
  mat.normalScale.set(0.9, 0.9);

  // Capital and shaft, listed bottom to top so faces point outward.
  const topR = R - 0.15;
  const body = lathe([
    [SHAFT + 0.34, -5.4], [SHAFT + 0.34, -4.7], [SHAFT, -4.55],
    [SHAFT, -0.86], [SHAFT + 0.1, -0.78], [R - 0.3, -0.68],
    [R - 0.24, -0.56], [R - 0.23, -0.47], [R - 0.05, -0.43],
    [R + 0.01, -0.36], [R + 0.01, -0.15], [R - 0.05, -0.085], [topR, 0],
  ]);
  const shade = (p) => {
    const worn = noise3(p.x * 3.1, p.y * 3.1, p.z * 3.1);
    const edge = p.y > -0.17 && p.y < -0.02 ? 0.42 : 0;
    const depth = p.y < -0.6 ? Math.max(0.48, 1 + (p.y + 0.6) * 0.18) : 1;
    const crease = p.y < -0.44 && p.y > -0.54 ? -0.28 : 0;
    const v = (0.82 + edge + crease + (worn - 0.5) * 0.3) * depth;
    return new THREE.Color(v, v, v);
  };
  colorize(body, shade);
  boxUV(body);
  const bodyMesh = new THREE.Mesh(body, mat);
  bodyMesh.receiveShadow = true;
  bodyMesh.castShadow = true;
  group.add(bodyMesh);

  // Arches and pilasters on the shaft.
  const trims = [];
  const apothem = SHAFT * Math.cos(Math.PI / SIDES);
  const faceW = 2 * SHAFT * Math.sin(Math.PI / SIDES);
  for (let i = 0; i < SIDES; i++) {
    const a = PHI0 + ((i + 0.5) / SIDES) * Math.PI * 2;
    const outer = archFrame(faceW * 0.74, 2.7, 0.12);
    const inner = archFrame(faceW * 0.38, 2.05, 0.08);
    for (const [g, y] of [[outer, -3.9], [inner, -3.74]]) {
      g.translate(0, y, apothem - 0.02);
      g.rotateY(a);
      trims.push(g);
    }
    const va = PHI0 + (i / SIDES) * Math.PI * 2;
    const post = new THREE.CylinderGeometry(0.09, 0.11, 3.65, 6, 4);
    post.translate(0, -2.72, SHAFT + 0.005);
    post.rotateY(va);
    trims.push(post);
  }
  const trim = merge(trims, ['position', 'normal']);
  trim.computeVertexNormals();
  colorize(trim, (p) => {
    const v = Math.max(0.46, 0.92 + (p.y + 0.9) * 0.15) + (noise3(p.x * 4, p.y * 4, p.z * 4) - 0.5) * 0.25;
    return new THREE.Color(v, v, v);
  });
  boxUV(trim);
  const trimMesh = new THREE.Mesh(trim, mat);
  trimMesh.receiveShadow = true;
  group.add(trimMesh);

  // Carved capstone.
  const thetaStart = PHI0 - Math.PI / 2;
  const carved = pedestalTop(thetaStart);
  const capMat = new THREE.MeshStandardMaterial({
    map: carved.map, normalMap: carved.normalMap, roughness: 0.8, metalness: 0.08,
    color: 0x98969c, emissiveMap: carved.glow, emissive: 0x000000,
  });
  capMat.normalScale.set(1.3, 1.3);
  const cap = new THREE.CircleGeometry(topR, SIDES, thetaStart);
  cap.rotateX(-Math.PI / 2);
  const capMesh = new THREE.Mesh(cap, capMat);
  capMesh.position.y = 0.006;
  capMesh.receiveShadow = true;
  group.add(capMesh);

  const accent = new THREE.Color();
  return {
    object: group,
    radius: R,
    setAccent(color, pulse) {
      accent.set(color);
      capMat.emissive.copy(accent).multiplyScalar(pulse);
    },
  };
}

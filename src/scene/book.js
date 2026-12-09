import * as THREE from 'three';
import { COVER, PAGE, pageY } from '../core/layout.js';
import { parchment, pageEdges, leather, gilt } from '../core/textures.js';
import { merge, mesh } from '../core/geometry.js';
import { rng, noise3, smooth, lerp } from '../core/math.js';

const T = COVER.T;

function coverGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-COVER.halfW, 0);
  s.lineTo(-0.36, 0);
  s.bezierCurveTo(-0.26, -0.01, -0.28, -0.24, 0, -0.24);
  s.bezierCurveTo(0.28, -0.24, 0.26, -0.01, 0.36, 0);
  s.lineTo(COVER.halfW, 0);
  s.lineTo(COVER.halfW, T);
  s.lineTo(0.27, T);
  s.bezierCurveTo(0.18, T, 0.2, -0.11, 0, -0.11);
  s.bezierCurveTo(-0.2, -0.11, -0.18, T, -0.27, T);
  s.lineTo(-COVER.halfW, T);
  s.closePath();
  const bevel = 0.03;
  const depth = COVER.halfD * 2 - bevel * 2;
  const g = new THREE.ExtrudeGeometry(s, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 2, curveSegments: 14,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

/** The side faces of one block of pages. */
function stackGeometry(side) {
  const D = PAGE.halfD, W = PAGE.halfW;
  const rows = 7, nu = 56, nz = 48;
  const positions = [], uvs = [], indices = [], colors = [];
  const push = (x, y, z, u, v, shade) => {
    positions.push(x, y, z);
    uvs.push(u, v);
    colors.push(shade, shade, shade);
  };
  const strip = (cols, fn) => {
    const base = positions.length / 3;
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) fn(c / cols, r / rows);
    }
    const row = cols + 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = base + r * row + c, b = a + row;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  };
  const reach = (k, z) => W - 0.035 - Math.sin(k * Math.PI) * 0.028 + (noise3(k * 11, z * 2.5, side) - 0.5) * 0.035;
  const lip = (k, u) => Math.sin(k * Math.PI) * 0.014 + (noise3(u * 5, k * 9, side * 3) - 0.5) * 0.028;
  for (const face of [1, -1]) {
    strip(nu, (t, k) => {
      const u = t * reach(k, face * D);
      const y = lerp(T - 0.004, pageY(u) - 0.006, k);
      const gutter = 0.55 + 0.45 * smooth(0.0, 0.42, u);
      push(side * u, y, face * (D - 0.03 + lip(k, u)), u * 0.42, k, gutter);
    });
  }
  strip(nz, (t, k) => {
    const z = lerp(-D + 0.03, D - 0.03, t);
    const u = reach(k, z);
    push(side * u, lerp(T - 0.004, pageY(W) - 0.006, k), z, z * 0.42, k, 0.96);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** A top leaf with ragged edges and curled outer corners. */
function leafGeometry(side, { lift = 0, over = 0.03, ragged = 0.05, curl = 0.15, seed = 1 }) {
  const nu = 64, nz = 56;
  const positions = [], uvs = [], colors = [], indices = [];
  for (let j = 0; j <= nz; j++) {
    const zt = j / nz * 2 - 1;
    for (let i = 0; i <= nu; i++) {
      const t = i / nu;
      const edgeX = PAGE.halfW - 0.04 + over + (noise3(zt * 7 + seed, seed, side) - 0.5) * ragged * 2
        + (noise3(zt * 23 + seed, 3, side) - 0.5) * ragged;
      const edgeZ = PAGE.halfD - 0.05 + over + (noise3(t * 7, seed * 3, zt > 0 ? 5 : 9) - 0.5) * ragged * 1.7
        + (noise3(t * 25, seed, zt > 0 ? 2 : 7) - 0.5) * ragged * 0.8;
      const u = t * edgeX;
      const z = zt * edgeZ;
      const c = smooth(PAGE.halfW - 0.75, PAGE.halfW, u) * smooth(PAGE.halfD - 0.7, PAGE.halfD, Math.abs(z));
      const wave = (noise3(u * 2.3, z * 2.3, seed) - 0.5) * 0.016 * smooth(0.2, 0.8, u);
      const y = pageY(u) + lift + Math.pow(c, 1.6) * curl + wave;
      positions.push(side * u, y, z);
      // Keep the lettering the right way round on both pages.
      uvs.push(side > 0 ? t : 1 - t, 0.5 - zt * 0.5);
      const shade = 0.5 + 0.5 * smooth(0.0, 0.55, u);
      colors.push(shade, shade * 0.98, shade * 0.95);
    }
  }
  const row = nu + 1;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * row + i, b = a + row;
      if (side > 0) indices.push(a, b, a + 1, b, b + 1, a + 1);
      else indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function cornerPlate(goldMat, darkGoldMat) {
  const L = 0.6;
  const shape = (l, inset) => {
    const s = new THREE.Shape();
    s.moveTo(inset, inset);
    s.lineTo(l, inset);
    s.lineTo(l, 0.15 + inset * 0.4);
    s.quadraticCurveTo(0.24, 0.24, 0.15 + inset * 0.4, l);
    s.lineTo(inset, l);
    s.closePath();
    return s;
  };
  const group = new THREE.Group();
  const baseG = new THREE.ExtrudeGeometry(shape(L, 0), {
    depth: T + 0.055, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.022, bevelSegments: 2, curveSegments: 12,
  });
  baseG.rotateX(-Math.PI / 2);
  group.add(mesh(baseG, goldMat, { pos: [0, -0.028, 0] }));
  const raised = new THREE.ExtrudeGeometry(shape(L - 0.1, 0.07), {
    depth: 0.014, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.014, bevelSegments: 2, curveSegments: 12,
  });
  raised.rotateX(-Math.PI / 2);
  group.add(mesh(raised, goldMat, { pos: [0, T + 0.045, 0] }));
  // Rope edging and rivets.
  const rope = [];
  const curve = new THREE.CatmullRomCurve3(
    [[L - 0.02, 0.04], [0.3, 0.045], [0.045, 0.045], [0.045, 0.3], [0.04, L - 0.02]].map(([a, b]) => new THREE.Vector3(a, T + 0.062, -b)),
    false, 'catmullrom', 0.1,
  );
  rope.push(new THREE.TubeGeometry(curve, 40, 0.017, 6));
  for (const [a, b] of [[0.14, 0.14], [L - 0.07, 0.09], [0.09, L - 0.07]]) {
    const s = new THREE.SphereGeometry(0.033, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    s.translate(a, T + 0.062, -b);
    rope.push(s);
  }
  group.add(mesh(merge(rope, ['position', 'normal', 'uv']), darkGoldMat));
  return group;
}

export function createBook(env) {
  const group = new THREE.Group();
  const leatherTex = leather();
  const gold = gilt();
  const leatherMat = new THREE.MeshStandardMaterial({
    map: leatherTex.map, normalMap: leatherTex.normalMap, roughness: 0.48, metalness: 0.08, color: 0xd9bdb6,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    map: gold.map, normalMap: gold.normalMap, metalness: 0.82, roughness: 0.42, color: 0xd6ad6a,
    envMap: env, envMapIntensity: 0.9,
  });
  goldMat.normalScale.set(0.75, 0.75);
  const goldPlain = new THREE.MeshStandardMaterial({
    metalness: 0.85, roughness: 0.32, color: 0xc49446, envMap: env, envMapIntensity: 1.1,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a0d0b, roughness: 0.9, side: THREE.DoubleSide });

  group.add(mesh(coverGeometry(), leatherMat));

  // Tooled line just inside the board edge.
  const tool = [];
  for (const s of [-1, 1]) {
    for (const [len, x, z, rot] of [
      [COVER.halfD * 2 - 1.2, s * (COVER.halfW - 0.07), 0, Math.PI / 2],
      [COVER.halfW - 0.9, s * (COVER.halfW / 2 + 0.03), COVER.halfD - 0.07, 0],
      [COVER.halfW - 0.9, s * (COVER.halfW / 2 + 0.03), -COVER.halfD + 0.07, 0],
    ]) {
      const b = new THREE.BoxGeometry(len, 0.014, 0.026);
      b.rotateY(rot);
      b.translate(x, T + 0.004, z);
      tool.push(b);
    }
  }
  group.add(mesh(merge(tool, ['position', 'normal', 'uv']), goldPlain, { cast: false }));

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const plate = cornerPlate(goldMat, goldPlain);
      plate.position.set(sx * (COVER.halfW + 0.035), 0, sz * (COVER.halfD + 0.035));
      plate.scale.set(-sx, 1, sz);
      group.add(plate);
    }
  }

  // Spine hollow and gilded headbands.
  const hollow = new THREE.Shape();
  hollow.moveTo(-0.27, T);
  hollow.bezierCurveTo(-0.18, T, -0.2, -0.11, 0, -0.11);
  hollow.bezierCurveTo(0.2, -0.11, 0.18, T, 0.27, T);
  hollow.quadraticCurveTo(0, T + 0.17, -0.27, T);
  const hollowG = new THREE.ShapeGeometry(hollow, 16);
  for (const s of [-1, 1]) {
    group.add(mesh(hollowG, darkMat, { pos: [0, 0, s * (PAGE.halfD - 0.09)], cast: false }));
    const arc = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.28, T + 0.004, 0), new THREE.Vector3(0, T + 0.2, 0), new THREE.Vector3(0.28, T + 0.004, 0),
    );
    const parts = [new THREE.TubeGeometry(arc, 30, 0.032, 8)];
    for (let i = 0; i <= 12; i++) {
      const p = arc.getPoint(i / 12);
      const tan = arc.getTangent(i / 12);
      const ring = new THREE.TorusGeometry(0.036, 0.012, 6, 10);
      ring.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan));
      ring.translate(p.x, p.y, p.z);
      parts.push(ring);
    }
    group.add(mesh(merge(parts, ['position', 'normal', 'uv']), goldPlain, { pos: [0, 0, s * (PAGE.halfD - 0.005)] }));
    // Leather lip curving round the foot of the spine.
    const lipCurve = new THREE.CatmullRomCurve3([
      [-0.5, T * 0.5], [-0.3, T * 0.4], [-0.2, -0.12], [0, -0.19], [0.2, -0.12], [0.3, T * 0.4], [0.5, T * 0.5],
    ].map(([x, y]) => new THREE.Vector3(x, y, 0)));
    group.add(mesh(new THREE.TubeGeometry(lipCurve, 40, 0.045, 8), leatherMat, { pos: [0, 0, s * (COVER.halfD + 0.005)] }));
  }

  // Pages.
  const edgeTex = pageEdges();
  const edgeMat = new THREE.MeshStandardMaterial({
    map: edgeTex, emissiveMap: edgeTex, emissive: 0x181410, roughness: 0.92, vertexColors: true, side: THREE.DoubleSide,
  });
  const leftTex = parchment(21), rightTex = parchment(34);
  const pageMats = [leftTex, rightTex].map((t) => new THREE.MeshStandardMaterial({
    map: t.map, emissiveMap: t.glow, emissive: 0x000000, roughness: 0.93, vertexColors: true, side: THREE.DoubleSide,
  }));
  const underMat = new THREE.MeshStandardMaterial({
    map: leftTex.map, color: 0xd6bd93, roughness: 0.95, vertexColors: true, side: THREE.DoubleSide,
  });
  [-1, 1].forEach((side, idx) => {
    group.add(mesh(stackGeometry(side), edgeMat));
    const noCast = { cast: false };
    group.add(mesh(leafGeometry(side, { lift: 0.004, over: 0.035, ragged: 0.035, curl: 0.19, seed: 4 + idx }), pageMats[idx], noCast));
    group.add(mesh(leafGeometry(side, { lift: -0.055, over: 0.075, ragged: 0.06, curl: 0.09, seed: 11 + idx }), underMat, noCast));
    group.add(mesh(leafGeometry(side, { lift: -0.22, over: 0.025, ragged: 0.03, curl: 0.035, seed: 19 + idx }), underMat, noCast));
  });

  // Slivers of light (or paper tabs) peeking from between the leaves.
  const slivers = [];
  const r = rng(8);
  const addSliver = (x, y, z, ry, len, h) => {
    const s = new THREE.Shape();
    s.moveTo(-len / 2, 0);
    s.quadraticCurveTo(-len * 0.1, h, len / 2, h * 0.2);
    s.quadraticCurveTo(0, -h * 0.4, -len / 2, 0);
    const g = new THREE.ShapeGeometry(s, 6);
    g.rotateZ(r.range(-0.08, 0.08));
    g.rotateY(ry);
    g.translate(x, y, z);
    slivers.push(g);
  };
  for (const [x, k] of [[-2.35, 0.55], [-1.5, 0.28], [-0.75, 0.62], [1.2, 0.4], [2.25, 0.68]]) {
    addSliver(x, lerp(T, pageY(x), k), PAGE.halfD + 0.002, 0, r.range(0.34, 0.62), r.range(0.045, 0.075));
  }
  for (const [z, k, side] of [[1.1, 0.5, -1], [-0.2, 0.3, -1], [-1.2, 0.65, -1], [0.8, 0.55, 1], [-0.7, 0.4, 1]]) {
    addSliver(side * (PAGE.halfW - 0.022), lerp(T, pageY(PAGE.halfW), k), z, side * Math.PI / 2, r.range(0.4, 0.66), r.range(0.05, 0.085));
  }
  const sliverMat = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide, transparent: true, opacity: 0 });
  const sliverMesh = new THREE.Mesh(merge(slivers, ['position']), sliverMat);
  group.add(sliverMesh);

  return {
    object: group,
    textures: { left: leftTex, right: rightTex },
    /** atmo supplies page tint, rune colour and edge slivers. */
    setAtmosphere(atmo, time, flare) {
      for (const m of pageMats) {
        m.color.copy(atmo.pageTint);
        m.emissive.copy(atmo.accent).multiplyScalar(atmo.runeGlow * (0.8 + 0.2 * Math.sin(time * 1.7)) + flare * 1.6);
      }
      edgeMat.color.copy(atmo.edgeTint);
      sliverMat.color.copy(atmo.sliver).multiplyScalar(atmo.sliverPower * (0.85 + 0.15 * Math.sin(time * 3.1)));
      sliverMat.opacity = atmo.sliverOpacity;
      sliverMesh.visible = atmo.sliverOpacity > 0.01;
    },
  };
}

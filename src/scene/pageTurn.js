import * as THREE from 'three';
import { PAGE, pageY } from '../core/layout.js';
import { clamp, ease } from '../core/math.js';

const NS = 44;
const NZ = 20;
const L = PAGE.halfW - 0.02;

// Rest angle of a page along its length, taken from the page profile.
const rest = new Float32Array(NS + 1);
for (let i = 0; i <= NS; i++) {
  const s = (i / NS) * L;
  const h = 0.03;
  rest[i] = Math.atan((pageY(s + h) - pageY(Math.max(0, s - h))) / (s < h ? s + h : h * 2));
}

function sheetGeometry() {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array((NS + 1) * (NZ + 1) * 3);
  const uv = new Float32Array((NS + 1) * (NZ + 1) * 2);
  const idx = [];
  for (let j = 0; j <= NZ; j++) {
    for (let i = 0; i <= NS; i++) {
      uv.set([i / NS, 1 - j / NZ], (j * (NS + 1) + i) * 2);
    }
  }
  const row = NS + 1;
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NS; i++) {
      const a = j * row + i, b = a + row;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** e = 0 lies on the right page, e = 1 lies on the left. */
function shape(geo, e, lift, twist) {
  const pos = geo.attributes.position;
  const arc = Math.sin(Math.PI * e);
  const ds = L / NS;
  for (let j = 0; j <= NZ; j++) {
    const zt = (j / NZ) * 2 - 1;
    const z = zt * (PAGE.halfD - 0.04);
    const local = clamp(e + zt * twist * arc);
    const a = Math.sin(Math.PI * local);
    let x = 0, y = pageY(0) + lift;
    for (let i = 0; i <= NS; i++) {
      const t = i / NS;
      pos.setXYZ(j * (NS + 1) + i, x, y, z);
      // The free edge trails behind the spine, giving the paper its curl.
      const lag = -a * (t * t * 1.15 - 0.18);
      let ang = rest[i] * (1 - local) + (Math.PI - rest[i]) * local + lag;
      ang = clamp(ang, rest[i], Math.PI - rest[i]);
      x += Math.cos(ang) * ds;
      y += Math.sin(ang) * ds;
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
}

export function createPageTurner(textures) {
  const group = new THREE.Group();
  const flip = textures.left.map.clone();
  flip.wrapS = THREE.RepeatWrapping;
  flip.repeat.x = -1;
  flip.offset.x = 1;
  flip.needsUpdate = true;
  const flipGlow = textures.left.glow.clone();
  flipGlow.wrapS = THREE.RepeatWrapping;
  flipGlow.repeat.x = -1;
  flipGlow.offset.x = 1;
  flipGlow.needsUpdate = true;

  const sheets = [];
  for (let i = 0; i < 5; i++) {
    const geo = sheetGeometry();
    const front = new THREE.MeshStandardMaterial({
      map: textures.right.map, emissiveMap: textures.right.glow, emissive: 0x000000, roughness: 0.9, side: THREE.FrontSide,
    });
    const back = new THREE.MeshStandardMaterial({
      map: flip, emissiveMap: flipGlow, emissive: 0x000000, roughness: 0.9, side: THREE.BackSide,
    });
    const a = new THREE.Mesh(geo, front);
    const b = new THREE.Mesh(geo, back);
    for (const m of [a, b]) {
      m.castShadow = true;
      m.frustumCulled = false;
      m.visible = false;
      group.add(m);
    }
    sheets.push({ geo, meshes: [a, b], mats: [front, back], start: 0, active: false });
  }

  const glow = new THREE.Color();
  let elapsed = 0;
  let direction = 1;
  let duration = 0.95;
  let running = false;

  return {
    object: group,
    get running() { return running; },
    start(dir, color, { count = 5, stagger = 0.14, time = 0.95, delay = 0 } = {}) {
      direction = dir >= 0 ? 1 : -1;
      duration = time;
      elapsed = -delay;
      running = true;
      glow.set(color);
      sheets.forEach((s, i) => {
        s.active = i < count;
        s.start = i * stagger;
      });
    },
    update(dt) {
      if (!running) return;
      elapsed += dt;
      let alive = false;
      sheets.forEach((s, i) => {
        const p = (elapsed - s.start) / duration;
        const show = s.active && p > 0 && p < 1;
        for (const m of s.meshes) m.visible = show;
        if (s.active && p < 1) alive = true;
        if (!show) return;
        const k = ease.inOutSine(clamp(p));
        const e = direction > 0 ? k : 1 - k;
        shape(s.geo, e, 0.016 + (direction > 0 ? i : 5 - i) * 0.003, 0.055 * direction);
        const f = Math.sin(Math.PI * p);
        for (const m of s.mats) m.emissive.copy(glow).multiplyScalar(f * f * 1.5);
      });
      if (!alive) running = false;
    },
  };
}

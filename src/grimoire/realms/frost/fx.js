// Reusable spell effects: shock rings, ballistic ice shards and radial fracture decals.
import * as THREE from 'three';
import { rng, smooth, TAU } from '../../core/math.js';
import { Mesher, crystal, VORONOI } from './common.js';
import { NOISE } from '../../core/glsl.js';

export const clamp01 = (v) => Math.min(1, Math.max(0, v));
export const outBack = (t, c1 = 1.9) => 1 + (c1 + 1) * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
export const outCubic = (t) => 1 - Math.pow(1 - t, 3);
export const inCubic = (t) => t * t * t;

/** An expanding, streaked ring of light lying on the ground. */
export function shockRing(color = '#9ff0ff') {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const uniforms = { uK: { value: 0 }, uAlpha: { value: 0 }, uColor: { value: new THREE.Color(color) } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uK, uAlpha; uniform vec3 uColor; varying vec2 vUv;
      void main(){
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0 || uAlpha < 0.002) discard;
        float w = 0.035 + 0.12 * (1.0 - uK);
        float ring = exp(-pow(abs((r - uK) / w), 2.0));
        float trail = smoothstep(uK, uK - 0.4, r) * 0.18 * (1.0 - uK);
        float ang = atan(p.y, p.x);
        float streak = 0.65 + 0.35 * sin(ang * 46.0 + r * 12.0) * sin(ang * 17.0);
        float a = (ring * streak + trail) * uAlpha * smoothstep(1.0, 0.85, r);
        gl_FragColor = vec4(uColor * a * 1.8, a);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 8;
  mesh.frustumCulled = false;
  mesh.visible = false;
  return {
    mesh,
    set(k, alpha, size) {
      uniforms.uK.value = k;
      uniforms.uAlpha.value = alpha;
      mesh.scale.set(size, 1, size);
      mesh.visible = alpha > 0.002;
    },
  };
}

/** Ballistic glassy shards that tumble, bounce and melt away. */
export function shardField(realm, count, { gravity = 4.2, floorFn = null } = {}) {
  const m = new Mesher();
  crystal(m, { base: [0, -0.5, 0], dir: [0, 1, 0], h: 1, r: 0.2, sides: 4, seed: 5, glow: 0.8, tipGlow: 0.9, skew: 0.2 });
  const mesh = new THREE.InstancedMesh(m.build(), realm.mats.ice, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  const pos = Array.from({ length: count }, () => new THREE.Vector3());
  const vel = Array.from({ length: count }, () => new THREE.Vector3());
  const rot = Array.from({ length: count }, () => new THREE.Euler());
  const spin = Array.from({ length: count }, () => new THREE.Vector3());
  const life = new Float32Array(count);
  const maxLife = new Float32Array(count);
  const size = new Float32Array(count);
  const r = rng(99);
  const mat = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  let next = 0;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, zero);
  return {
    mesh,
    /** Throw n shards from origin. */
    launch(origin, n, { speed = 1.6, up = 1.4, spread = 0.1, sz = 0.14, lifeT = 2.4 } = {}) {
      for (let k = 0; k < n; k++) {
        const i = next++ % count;
        const a = r() * TAU;
        const sp = speed * (0.35 + r() * 0.9);
        pos[i].set(origin.x + Math.cos(a) * spread * r(), origin.y + 0.02, origin.z + Math.sin(a) * spread * r());
        vel[i].set(Math.cos(a) * sp, up * (0.3 + r() * 0.9), Math.sin(a) * sp);
        rot[i].set(r() * TAU, r() * TAU, r() * TAU);
        spin[i].set((r() - 0.5) * 12, (r() - 0.5) * 12, (r() - 0.5) * 12);
        maxLife[i] = life[i] = lifeT * (0.6 + r() * 0.6);
        size[i] = sz * (0.4 + r() * 1.1);
      }
    },
    update(dt) {
      for (let i = 0; i < count; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        vel[i].y -= gravity * dt;
        pos[i].addScaledVector(vel[i], dt);
        const floor = floorFn ? floorFn(pos[i].x, pos[i].z) : 0.7;
        if (pos[i].y < floor + 0.02) {
          pos[i].y = floor + 0.02;
          vel[i].y *= -0.28;
          vel[i].x *= 0.6;
          vel[i].z *= 0.6;
          spin[i].multiplyScalar(0.5);
        }
        rot[i].x += spin[i].x * dt;
        rot[i].y += spin[i].y * dt;
        rot[i].z += spin[i].z * dt;
        const k = life[i] / maxLife[i];
        const s = life[i] <= 0 ? 0 : size[i] * Math.min(1, k * 4) * (0.3 + 0.7 * smooth(0, 0.4, 1 - k * 0.0));
        q.setFromEuler(rot[i]);
        sc.set(s * 0.7, s * 1.3, s * 0.7);
        mat.compose(pos[i], q, sc);
        mesh.setMatrixAt(i, life[i] <= 0 ? zero : mat);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Light bleeding out of fractures in the ground. */
export function crackDecal(size = 2.6, color = '#7fe8ff') {
  const geo = new THREE.PlaneGeometry(size, size);
  geo.rotateX(-Math.PI / 2);
  const uniforms = { uGrow: { value: 0 }, uAlpha: { value: 0 }, uColor: { value: new THREE.Color(color) }, uSeed: { value: 1 }, uTime: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uGrow, uAlpha, uSeed, uTime; uniform vec3 uColor; varying vec2 vUv;
      ${NOISE}
      ${VORONOI}
      void main(){
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0 || uAlpha < 0.002) discard;
        float ang = atan(p.y, p.x);
        float warp = (vnoise(vec3(r * 5.0, ang * 1.5, uSeed)) - 0.5) * 0.9;
        float f = abs(fract(ang / 6.2831853 * 11.0 + warp) - 0.5);
        float rays = smoothstep(0.05 * (1.0 - r * 0.55), 0.0, f - 0.42 + 0.42) * smoothstep(0.03, 0.18, r);
        vec2 v = voronoi2(p * 6.5 + uSeed);
        float web = smoothstep(0.07, 0.0, v.y - v.x) * smoothstep(0.1, 0.5, r) * 0.7;
        float reach = uGrow * (0.78 + 0.22 * vnoise(vec3(ang * 3.0, 0.0, uSeed)));
        float mask = smoothstep(reach, reach - 0.12, r);
        float a = (rays * 1.1 + web) * mask * (0.6 + 0.4 * sin(uTime * 7.0 + r * 12.0)) * uAlpha;
        float rim = exp(-pow(abs((r - reach) * 13.0), 2.0)) * 0.5 * uAlpha * step(uGrow, 0.99);
        float disk = smoothstep(0.35, 0.0, r) * 0.45 * uAlpha;
        gl_FragColor = vec4(uColor * (a * 1.8 + rim + disk), a + rim + disk);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 6;
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.userData.uniforms = uniforms;
  return mesh;
}

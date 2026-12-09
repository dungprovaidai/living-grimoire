import * as THREE from 'three';
import { NOISE } from './glsl.js';
import { rng } from './math.js';

const SHAPES = {
  glow: `
    float d = length(vUv - 0.5) * 2.0;
    a = exp(-d * d * 5.0) * 0.85 + smoothstep(0.35, 0.0, d) * 0.5;
    a *= smoothstep(1.0, 0.7, d);
  `,
  streak: `
    vec2 q = (vUv - 0.5) * 2.0;
    a = smoothstep(1.0, 0.0, abs(q.x)) * smoothstep(1.0, 0.1, abs(q.y));
  `,
  puff: `
    vec2 q = (vUv - 0.5) * 2.0;
    float d = length(q);
    float n = fbm3(vec3(q * 2.1 + vSeed.xy * 20.0, uTime * 0.25 + vSeed.z * 9.0));
    a = smoothstep(1.0, 0.15, d + (n - 0.5) * 1.5);
    c.rgb *= 0.72 + 0.55 * clamp(q.y * 0.5 + 0.5 + (n - 0.5), 0.0, 1.0);
  `,
  star: `
    vec2 q = abs(vUv - 0.5) * 2.0;
    float d = length(q);
    float rays = max(0.0, 1.0 - (q.x * 14.0 + q.y * 1.05)) + max(0.0, 1.0 - (q.y * 14.0 + q.x * 1.05));
    a = clamp(rays + exp(-d * d * 26.0) + exp(-d * d * 5.0) * 0.18, 0.0, 1.0);
  `,
  drop: `
    vec2 q = (vUv - 0.5) * 2.0;
    float d = length(q);
    float rimk = smoothstep(0.45, 0.95, d);
    float hl = smoothstep(0.34, 0.08, length(q - vec2(-0.3, 0.34)));
    a = smoothstep(1.0, 0.86, d) * (0.28 + rimk * 0.6 + hl);
    c.rgb += hl * 1.2;
  `,
  leaf: `
    vec2 q = (vUv - 0.5) * 2.0;
    a = smoothstep(1.0, 0.85, abs(q.x) * 2.1 + q.y * q.y);
    c.rgb *= 0.8 + 0.35 * step(0.0, q.x);
  `,
};

function quad() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

function seeded(count, seed) {
  const r = rng(seed);
  const a = new Float32Array(count * 4);
  const id = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    a.set([r(), r(), r(), r()], i * 4);
    id[i] = i / count;
  }
  return [new THREE.InstancedBufferAttribute(a, 4), new THREE.InstancedBufferAttribute(id, 1)];
}

/**
 * Stateless GPU billboards. `motion` must define:
 *   void particle(vec4 s, float id, inout vec3 p, inout float size,
 *                 inout vec4 col, inout float rot, inout vec3 vel)
 * Setting vel stretches the sprite along its screen-space direction.
 */
export function particles(U, {
  count, motion, shape = 'glow', blending = THREE.AdditiveBlending, uniforms = {}, seed = 7, order = 10, depthTest = true,
}) {
  const g = quad();
  const [aSeed, aId] = seeded(count, seed);
  g.setAttribute('aSeed', aSeed);
  g.setAttribute('aId', aId);
  g.instanceCount = count;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uReveal: U.uReveal, uCursor: U.uCursor, ...uniforms },
    transparent: true,
    depthWrite: false,
    depthTest,
    blending,
    vertexShader: `
      attribute vec4 aSeed;
      attribute float aId;
      uniform float uTime;
      uniform float uReveal;
      uniform vec3 uCursor;
      varying vec2 vUv;
      varying vec4 vColor;
      varying vec4 vSeed;
      ${NOISE}
      ${motion}
      void main(){
        vec3 p = vec3(0.0), vel = vec3(0.0);
        float size = 0.1, rot = 0.0;
        vec4 col = vec4(1.0);
        particle(aSeed, aId, p, size, col, rot, vel);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vec2 c = position.xy;
        float speed = length(vel);
        if (speed > 0.0001) {
          vec3 vv = (modelViewMatrix * vec4(vel, 0.0)).xyz;
          rot = atan(vv.y, vv.x) - 1.5707963;
          c.y *= 1.0 + speed;
        }
        float s = sin(rot), cs = cos(rot);
        c = vec2(c.x * cs - c.y * s, c.x * s + c.y * cs);
        mv.xy += c * size;
        gl_Position = projectionMatrix * mv;
        vUv = uv;
        vSeed = aSeed;
        vColor = vec4(col.rgb, col.a * uReveal);
        if (vColor.a <= 0.002 || size <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec4 vColor;
      varying vec4 vSeed;
      ${NOISE}
      void main(){
        float a = 0.0;
        vec4 c = vColor;
        ${SHAPES[shape]}
        float alpha = c.a * a;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(c.rgb, alpha);
      }
    `,
  });
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false;
  m.renderOrder = order;
  return m;
}

/** Upright animated flames. spots: [{p:[x,y,z], w, h, seed}] */
export function flames(U, spots, { intensity = 1 } = {}) {
  const g = quad();
  const n = spots.length;
  const pos = new Float32Array(n * 3);
  const dim = new Float32Array(n * 3);
  const r = rng(91);
  spots.forEach((s, i) => {
    pos.set(s.p, i * 3);
    dim.set([s.w, s.h, s.seed ?? r() * 10], i * 3);
  });
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(pos, 3));
  g.setAttribute('aDim', new THREE.InstancedBufferAttribute(dim, 3));
  g.instanceCount = n;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uReveal: U.uReveal, uInt: { value: intensity } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 aPos;
      attribute vec3 aDim;
      uniform float uTime;
      uniform float uReveal;
      varying vec2 vUv;
      varying float vSeed;
      void main(){
        vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
        vec3 upv = normalize((modelViewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        float flick = 0.88 + 0.12 * sin(uTime * 11.0 + aDim.z * 7.0) * sin(uTime * 7.3 + aDim.z);
        float grow = smoothstep(0.55, 1.0, uReveal);
        mv.xyz += vec3(1.0, 0.0, 0.0) * position.x * aDim.x * grow;
        mv.xyz += upv * (position.y + 0.42) * aDim.y * flick * grow;
        gl_Position = projectionMatrix * mv;
        vUv = uv;
        vSeed = aDim.z;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uInt;
      varying vec2 vUv;
      varying float vSeed;
      ${NOISE}
      void main(){
        vec2 q = vUv;
        float t = uTime * 1.0;
        float n = fbm3(vec3(q.x * 3.2, q.y * 2.6 - t * 3.1, vSeed));
        float n2 = vnoise(vec3(q.x * 7.0, q.y * 5.0 - t * 5.0, vSeed + 4.0));
        float x = (q.x - 0.5) * 2.0 + (n - 0.5) * 1.7 * q.y + sin(q.y * 7.0 - t * 6.0 + vSeed) * 0.16 * q.y;
        float w = pow(max(0.0, 1.0 - q.y), 0.72) * smoothstep(0.0, 0.2, q.y) * 1.04;
        float body = (1.0 - smoothstep(w * 0.25, w + 0.001, abs(x))) * (1.0 - smoothstep(0.86, 1.0, q.y));
        float tongues = clamp(body * (0.55 + n * 1.5) - q.y * q.y * 0.55 - (1.0 - n2) * q.y * 0.72, 0.0, 1.0);
        if (tongues < 0.02) discard;
        vec3 col = mix(vec3(0.55, 0.015, 0.0), vec3(0.95, 0.14, 0.002), smoothstep(0.08, 0.55, tongues));
        col = mix(col, vec3(1.0, 0.45, 0.025), smoothstep(0.8, 1.0, tongues));
        gl_FragColor = vec4(col * 1.25 * uInt, smoothstep(0.0, 0.3, tongues));
      }
    `,
  });
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false;
  m.renderOrder = 8;
  return m;
}

/**
 * A reusable one-shot burst (clicks, eruptions, splashes). Call fire(point).
 */
export function burst(U, {
  count, motion, shape = 'glow', blending = THREE.AdditiveBlending, life = 2, seed = 3, pool = 3, order = 12,
}) {
  const group = new THREE.Group();
  const items = [];
  for (let i = 0; i < pool; i++) {
    const uniforms = {
      uStart: { value: -100 },
      uOrigin: { value: new THREE.Vector3() },
      uPower: { value: 1 },
    };
    const m = particles(U, {
      count,
      shape,
      blending,
      seed: seed + i * 13,
      order,
      uniforms,
      motion: `
        uniform float uStart;
        uniform vec3 uOrigin;
        uniform float uPower;
        ${motion}
      `,
    });
    m.visible = false;
    items.push({ m, uniforms });
    group.add(m);
  }
  let next = 0;
  return {
    object: group,
    fire(point, power = 1) {
      const it = items[next++ % items.length];
      it.uniforms.uStart.value = U.uTime.value;
      it.uniforms.uOrigin.value.copy(point);
      it.uniforms.uPower.value = power;
      it.m.visible = true;
    },
    update() {
      for (const it of items) {
        if (it.m.visible && U.uTime.value - it.uniforms.uStart.value > life) it.m.visible = false;
      }
    },
  };
}

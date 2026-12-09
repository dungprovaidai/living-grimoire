// Ambient sorcery shared by every realm: the glow beneath the floating book,
// drifting motes, the rune circle that wakes during a page turn and the wisp
// that follows the visitor's cursor.
import * as THREE from 'three';
import { particles } from '../core/particles.js';
import { NOISE } from '../core/glsl.js';
import { PEDESTAL_TOP, pageY } from '../core/layout.js';

export function createMagic(shared) {
  const group = new THREE.Group();
  const accent = new THREE.Color('#ff7a2a');
  const U = { uTime: shared.time, uReveal: { value: 1 }, uCursor: shared.cursor };
  const uAccent = { value: accent };

  // Light spilling between book and pedestal.
  const under = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 5.6),
    new THREE.ShaderMaterial({
      uniforms: { uAccent, uTime: shared.time, uPower: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        uniform vec3 uAccent; uniform float uTime, uPower; varying vec2 vUv;
        ${NOISE}
        void main(){
          vec2 p = (vUv - 0.5) * 2.0;
          float d = length(p);
          float n = fbm3(vec3(p * 3.0, uTime * 0.18));
          float a = exp(-d * d * 4.2) * (0.55 + 0.9 * n);
          gl_FragColor = vec4(uAccent * a * 0.34 * uPower * (1.0 - smoothstep(0.65, 1.0, d)), 1.0);
        }
      `,
    }),
  );
  under.rotation.x = -Math.PI / 2;
  under.position.y = PEDESTAL_TOP + 0.05;
  under.renderOrder = 2;
  group.add(under);

  const motes = particles(U, {
    count: 170,
    shape: 'glow',
    seed: 51,
    uniforms: { uAccent },
    motion: `
      uniform vec3 uAccent;
      void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
        float t = uTime * (0.02 + s.w * 0.03) + s.z;
        float a = s.x * 6.2831 + uTime * 0.04 * (s.y - 0.5);
        float r = 2.6 + s.y * 4.2;
        float h = fract(t);
        p = vec3(cos(a) * r, -1.0 + h * 5.2, sin(a) * r * 0.8);
        p.x += sin(uTime * 0.7 + s.w * 30.0) * 0.14;
        size = 0.028 + 0.055 * s.w * s.w;
        float tw = 0.45 + 0.55 * sin(uTime * (1.5 + s.x * 2.0) + s.y * 40.0);
        col = vec4(uAccent * 1.9, sin(h * 3.14159) * tw * 0.75);
      }
    `,
  });
  group.add(motes);

  // Rune circle + vortex used while the pages turn.
  const surge = { value: 0 };
  const ring = new THREE.Mesh(
    new THREE.PlaneGeometry(8.8, 8.8),
    new THREE.ShaderMaterial({
      uniforms: { uAccent, uTime: shared.time, uSurge: surge },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        uniform vec3 uAccent; uniform float uTime, uSurge; varying vec2 vUv;
        ${NOISE}
        float line(float d, float w){ return smoothstep(w, 0.0, abs(d)); }
        float seg(vec2 p, vec2 a, vec2 b){
          vec2 ab = b - a;
          float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-5), 0.0, 1.0);
          return length(p - a - ab * t);
        }
        void main(){
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          float a = atan(p.y, p.x);
          float v = line(r - 0.94, 0.006) + line(r - 0.9, 0.003) + line(r - 0.76, 0.004);
          // A band of carved runes, each a stem and three strokes.
          float sectors = 46.0;
          float aa = (a / 6.28318 + 0.5) * sectors + uTime * 1.1;
          vec2 cell = vec2(fract(aa), (r - 0.775) / 0.11);
          float id = floor(mod(aa, sectors));
          if (cell.y > 0.0 && cell.y < 1.0) {
            float d = seg(cell, vec2(0.5, 0.14), vec2(0.5, 0.86));
            for (int k = 0; k < 3; k++) {
              float fk = float(k);
              vec2 from = vec2(0.5, 0.14 + 0.24 * floor(lgHash(vec3(id, fk, 1.0)) * 3.99));
              vec2 to = vec2(lgHash(vec3(id, fk, 2.0)) < 0.5 ? 0.24 : 0.76,
                             0.14 + 0.24 * floor(lgHash(vec3(id, fk, 3.0)) * 3.99));
              d = min(d, seg(cell, from, to));
            }
            v += smoothstep(0.06, 0.02, d) * 0.85;
          }
          float star = abs(r * cos(mod(a - uTime * 0.5, 6.28318 / 7.0) - 3.14159 / 7.0) - 0.68);
          v += line(star, 0.004) * 0.6;
          float halo = (r - 0.85) * 9.0;
          v += exp(-halo * halo) * 0.12;
          gl_FragColor = vec4(uAccent * v * uSurge * 1.45 * (1.0 - smoothstep(0.95, 1.0, r)), 1.0);
        }
      `,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.34;
  ring.renderOrder = 3;
  ring.visible = false;
  group.add(ring);

  const vortex = particles(U, {
    count: 900,
    shape: 'glow',
    seed: 77,
    uniforms: { uAccent, uSurge: surge, uPhase: { value: 0 } },
    motion: `
      uniform vec3 uAccent;
      uniform float uSurge, uPhase;
      void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
        float h = fract(s.z + uTime * (0.25 + s.w * 0.4));
        float a = s.x * 6.2831 + uTime * (2.2 + s.y) + h * 5.0;
        float r = mix(3.6, 0.15, sin(h * 3.14159) * 0.55) * (0.35 + s.y * 0.8);
        p = vec3(cos(a) * r, 0.5 + h * 2.9 * (0.4 + s.w), sin(a) * r * 0.66);
        size = (0.03 + 0.07 * s.w) * uSurge;
        vel = vec3(-sin(a), 0.25, cos(a)) * 1.6;
        col = vec4(mix(uAccent, vec3(1.0), s.x * s.x * 0.4) * 1.7, uSurge * sin(h * 3.14159) * 0.9);
      }
    `,
  });
  vortex.visible = false;
  group.add(vortex);

  // Cursor wisp with a short comet trail.
  const TRAIL = 18;
  const trail = Array.from({ length: TRAIL }, () => new THREE.Vector4(0, -10, 0, 0));
  const wisp = particles(U, {
    count: TRAIL * 5,
    shape: 'glow',
    seed: 5,
    order: 20,
    uniforms: { uAccent, uTrail: { value: trail } },
    motion: `
      uniform vec3 uAccent;
      uniform vec4 uTrail[${TRAIL}];
      void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
        float f = id * float(${TRAIL});
        int i = int(floor(f + 0.001));
        float sub = fract(f + 0.001);
        vec4 t = uTrail[i];
        float age = float(i) / float(${TRAIL});
        p = t.xyz;
        if (sub > 0.1) {
          p += vec3(sin(uTime * 3.0 + s.x * 30.0), cos(uTime * 2.4 + s.y * 30.0), sin(uTime * 2.7 + s.z * 30.0)) * (0.05 + age * 0.22) * s.w;
          p.y += age * 0.25 * s.y;
          size = 0.05 * (1.0 - age) * (0.4 + s.w);
          col = vec4(uAccent * 2.2, t.w * (1.0 - age));
        } else {
          size = i == 0 ? 0.34 : 0.13 * (1.0 - age);
          col = vec4(mix(uAccent, vec3(1.0), 0.45) * 1.7, t.w * (i == 0 ? 0.8 : 0.3 * (1.0 - age)));
        }
      }
    `,
  });
  group.add(wisp);

  const wispTarget = new THREE.Vector3(0, -10, 0);
  let wispOn = 0;
  let wispVisible = false;
  let acc = 0;
  const head = new THREE.Vector3(0, pageY(0) + 0.5, 0);

  return {
    object: group,
    accent,
    setWisp(point) {
      if (point) {
        wispTarget.copy(point);
        wispTarget.y += 0.22;
        if (!wispVisible) head.copy(wispTarget);
        wispVisible = true;
      } else {
        wispVisible = false;
      }
    },
    setSurge(v) {
      surge.value = v;
      ring.visible = vortex.visible = v > 0.004;
    },
    update(dt, time) {
      ring.rotation.z = time * 0.22;
      under.material.uniforms.uPower.value = 1 + surge.value * 1.4;
      wispOn += ((wispVisible ? 1 : 0) - wispOn) * Math.min(1, dt * 6);
      head.lerp(wispTarget, Math.min(1, dt * 14));
      acc += dt;
      if (acc > 0.028) {
        acc = 0;
        for (let i = TRAIL - 1; i > 0; i--) trail[i].copy(trail[i - 1]);
      }
      trail[0].set(head.x, head.y + Math.sin(time * 3) * 0.03, head.z, wispOn);
      for (let i = 1; i < TRAIL; i++) trail[i].w = Math.min(trail[i].w, wispOn);
      wisp.visible = wispOn > 0.01;
    },
  };
}

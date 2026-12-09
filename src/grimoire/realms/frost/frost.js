// FROST — The Glass Kingdom. A living miniature winter court: ice citadel, glaciers,
// frozen lake and waterfall, aurora and five ice spells.
import * as THREE from 'three';
import { Realm } from '../realm.js';
import { burst, particles } from '../../core/particles.js';
import { clamp, noise3, smooth, rng, TAU } from '../../core/math.js';
import { pageY } from '../../core/layout.js';
import {
  frostMaterial, iceMaterial, frostEnvironment, runeAtlas, runeField, sigilDecal,
} from './common.js';
import {
  CASTLE, CASTLE_BASE, LAKE, groundY, lakeD, buildTerrain, buildPines, buildGlacierCrystals, buildFooting,
} from './terrain.js';
import { buildCastle } from './castle.js';
import {
  buildLake, buildWaterfall, buildAurora, buildMist, buildSnow, buildIslands,
} from './scenery.js';
import { createSpells } from './spells.js';
import { SPELLS } from './meta.js';

const PAGE_LEVEL = 0.62;

export class FrostRealm extends Realm {
  constructor(ctx) {
    super(ctx, { rim: '#5ad8ff', edge: '#8ae8ff' });
    // The kingdom keeps its own clock so Absolute Zero can still the whole world.
    this.T = { value: 0 };
    this.U.uTime = this.T;
    this.R = ctx.shared.time;
    this.UR = { ...this.U, uTime: this.R };
    this.ts = 1;
    this.tsGoal = 1;
    this.spell = 0;
    this.FX = {
      uZero: { value: new THREE.Vector4(0, 0, 0, 0) },
      uBlizz: { value: 0 },
      uWave: { value: new THREE.Vector4(0, 0, -100, 0) },
      uAurora: { value: 1 },
    };
    this.env = frostEnvironment(ctx.renderer);
    this.atlas = runeAtlas();
    this.makeMaterials();

    this.add(buildTerrain(this));
    this.add(buildLake(this));
    this.lake = this.group.children[this.group.children.length - 1];
    this.add(buildMist(this));
    this.add(buildAurora(this));
    this.add(buildSnow(this));
    this.waterfall = buildWaterfall(this);
    this.rise(this.waterfall, 0.2);

    this.footing = buildFooting(this);
    this.rise(this.footing, 0.25);
    this.castle = buildCastle(this);
    this.rise(this.castle.object, 0.35);
    const glaciers = buildGlacierCrystals(this);
    this.glaciers = glaciers.spots;
    this.rise(glaciers.object, 0.15);
    this.rise(buildPines(this), 0.1);
    this.islands = buildIslands(this);

    this.buildRunes();
    this.buildHalo();
    this.buildBursts();

    this.spells = createSpells(this);
    for (const s of this.spells.list) this.group.add(s.group);

    this.spellLamp = { amt: 0, color: new THREE.Color('#7fe8ff'), pos: new THREE.Vector3(0, 2, 0) };
    this.lights = [
      { pos: new THREE.Vector3(CASTLE.x - 0.5, 1.7, CASTLE.z + 1.1), color: new THREE.Color('#8fe8ff'), intensity: 0.7, distance: 4.2 },
      { pos: new THREE.Vector3(LAKE.x, 1.35, LAKE.z), color: new THREE.Color('#3fe0d0'), intensity: 1.1, distance: 3.8 },
      { pos: new THREE.Vector3(-1.4, 2.4, -1.1), color: new THREE.Color('#9a7bff'), intensity: 1.5, distance: 4.6 },
    ];
    this.baseLight = this.lights.map((l) => ({ i: l.intensity, c: l.color.clone(), p: l.pos.clone() }));

    this.buildHits();
  }

  makeMaterials() {
    const { U, FX, env } = this;
    this.mats = {
      terrain: frostMaterial(U, FX, {
        vertexColors: true, roughness: 0.78, rim: 0.4, mottle: 0.16, mottleScale: 10, ao: 0, moss: '#f1f7ff',
        glitter: 1.1, side: THREE.DoubleSide,
      }),
      pine: frostMaterial(U, FX, { vertexColors: true, roughness: 0.85, rim: 0.3, mottle: 0.2, mottleScale: 14, ao: 0, side: THREE.DoubleSide, glitter: 0.5 }),
      stone: frostMaterial(U, FX, { vertexColors: true, roughness: 0.7, rim: 0.4, mottle: 0.2, mottleScale: 8, ao: 0.1, side: THREE.DoubleSide }),
      castle: frostMaterial(U, FX, {
        vertexColors: true, roughness: 0.32, metalness: 0.08, envMap: env, envMapIntensity: 0.45, rim: 0.45, mottle: 0.1, mottleScale: 7,
        ao: 0.28, aoBase: 1.0, aoRange: 0.4, glow: '#6fe4ff', glitter: 0.5, side: THREE.DoubleSide, snowCatch: 0.5,
      }),
      ice: iceMaterial(U, FX, env),
    };
  }

  /** A pop-up element growing from the page level. */
  rise(object, delay = 0) {
    const holder = new THREE.Group();
    holder.position.y = PAGE_LEVEL;
    object.position.y -= PAGE_LEVEL;
    holder.add(object);
    this.piece(holder, delay);
    return holder;
  }

  buildRunes() {
    const r = rng(33);
    const items = [];
    // A ring of runes around the citadel's dais.
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU + 0.2;
      const x = CASTLE.x + Math.cos(a) * 0.72, z = CASTLE.z + Math.sin(a) * 0.66;
      items.push({ p: [x, groundY(x, z) + 0.012, z], n: [0, 1, 0], s: 0.09, g: i, ph: i / 14, rot: -a + Math.PI / 2 });
    }
    // Runes frozen into the big crystal spires.
    for (const g of this.glaciers.slice(0, 7)) {
      for (let k = 0; k < 3; k++) {
        const a = r() * TAU;
        items.push({ p: [g.x + Math.cos(a) * 0.12, g.y + 0.2 + k * 0.22, g.z + Math.sin(a) * 0.12], n: [Math.cos(a), 0.25, Math.sin(a)], s: 0.1, g: Math.floor(r() * 16), ph: r(), rot: r() * 3 });
      }
    }
    // Along the lake shore, half buried in the snow.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + 0.4;
      const x = LAKE.x + Math.cos(a) * LAKE.rx * 1.14, z = LAKE.z + Math.sin(a) * LAKE.rz * 1.2;
      if (Math.abs(x) > 2.4 || z > 1.6 || z < -0.05 || lakeD(x, z) < 1.05) continue;
      items.push({ p: [x, groundY(x, z) + 0.012, z], n: [0, 1, 0], s: 0.08, g: i + 3, ph: r(), rot: r() * 6 });
    }
    items.push(...this.castle.runes);
    this.runes = runeField(this.U, this.atlas, items, { boost: 1.9 });
    this.add(this.runes);
  }

  buildHalo() {
    const b = this.castle.beacon;
    this.beacon = new THREE.Vector3(...b);
    this.halo = particles(this.U, {
      count: 3, shape: 'glow', seed: 5, order: 13,
      uniforms: { uBeacon: { value: this.beacon }, uPulse: { value: 0 } },
      motion: `
        uniform vec3 uBeacon; uniform float uPulse;
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float k = floor(id * 3.0);
          p = uBeacon + vec3(0.0, k * 0.0, 0.0);
          float br = 0.85 + 0.15 * sin(uTime * 1.7) + uPulse;
          if (k < 0.5) { size = 0.9 * br; col = vec4(0.25, 0.7, 1.0, 0.28); }
          else if (k < 1.5) { size = 0.34; col = vec4(0.7, 0.95, 1.0, 0.6 * br); }
          else { size = 0.12; col = vec4(1.0, 1.0, 1.0, 0.95); }
        }
      `,
    });
    this.add(this.halo);
  }

  buildBursts() {
    this.sparkBurst = this.addBurst(burst(this.UR, {
      count: 90, shape: 'star', life: 1.7, pool: 4, seed: 9,
      motion: `
        void particle(vec4 s, float id, inout vec3 p, inout float size, inout vec4 col, inout float rot, inout vec3 vel){
          float age = uTime - uStart;
          float k = age / 1.6;
          vec3 dir = normalize(vec3(s.x - 0.5, s.y * 0.9 + 0.15, s.z - 0.5) + 1e-3);
          float sp = (0.5 + s.w * 1.3) * uPower;
          p = uOrigin + dir * sp * age * (1.0 - 0.35 * k) + vec3(0.0, -0.7 * age * age, 0.0);
          size = (0.05 + 0.06 * s.w) * (1.0 - k) * step(0.0, age) * step(k, 1.0);
          col = vec4(mix(vec3(0.5, 0.95, 1.0), vec3(1.0), s.z) * 1.5, 1.0 - k);
          rot = age * 3.0 + s.x * 6.0;
        }
      `,
    }));
  }

  /** Tooltips; clicking anywhere casts the chosen spell at that spot. */
  buildHits() {
    const at = (name, center, radius, extra = {}) => this.hit(name, center, radius, (pt) => {
      this.castSpell(this.spell, pt);
      this.runes.userData.uniforms.uFlare.value = 1.2;
    }, extra);
    at('The Glacial Citadel', [CASTLE.x, CASTLE_BASE + 0.62, CASTLE.z], 0.62);
    at('The Mirror Lake', [LAKE.x, LAKE.y, LAKE.z + 0.1], 0.62);
    at('The Frozen Cascade', [-1.42, 0.95, -0.58], 0.36);
    at('The Spires of Aer', [1.95, 1.35, 0.92], 0.5);
    at('The Weeping Spires', [-2.05, 1.05, -0.3], 0.46);
  }

  setReveal(r) {
    super.setReveal(r);
    if (r <= 0.001 && this.spells) {
      // Leaving the page mid-spell: put the kingdom back as it was.
      this.spells.reset();
      this.ts = this.tsGoal = 1;
      this.FX.uZero.value.w = 0;
      this.FX.uBlizz.value = 0;
      this.lens(0);
    }
  }

  surfaceY(x, z) {
    return lakeD(x, z) < 0.97 ? LAKE.y : groundY(x, z);
  }

  select(i) {
    this.spell = i;
    this.ctx.ui?.spell(i);
  }

  castSpell(i, point) {
    const d = DEFAULTS[i];
    let x = point ? point.x : d[0], z = point ? point.z : d[1];
    x = clamp(x, -2.35, 2.35);
    z = clamp(z, -1.35, 1.55);
    this.select(i);
    this.ctx.ui?.spell(i, SPELLS[i].name);
    this.spells.cast(i, new THREE.Vector3(x, this.surfaceY(x, z), z));
  }

  cast(point) {
    this.castSpell(this.spell, point);
  }

  /** Set the time dilation goal (0 stops the world). */
  slow(goal) {
    this.tsGoal = goal;
  }

  /** Flash the shared spell lamp and mirror it in the lake. */
  lampFlash(pos, color, amt) {
    this.spellLamp.pos.copy(pos);
    this.spellLamp.color.set(color);
    this.spellLamp.amt = Math.max(this.spellLamp.amt, amt);
  }

  /** Knock the floating islands, as if by a shock at p. */
  kick(p, power = 1) {
    for (const isl of this.islands) {
      const d = Math.hypot(isl.base.x - p.x, isl.base.z - p.z);
      isl.kick = Math.max(isl.kick || 0, power / (1 + d * 0.8));
    }
  }

  /** Frost on the viewer's lens, 0..1. */
  lens(v) {
    document.documentElement.style.setProperty('--frost', v.toFixed(3));
  }

  ping(x, z, power = 1) {
    this.FX.uWave.value.set(x, z, this.T.value, power);
  }

  update(dt, time) {
    this.ts += (this.tsGoal - this.ts) * Math.min(1, dt * 5);
    if (Math.abs(this.ts - this.tsGoal) < 0.002) this.ts = this.tsGoal;
    const wdt = dt * this.ts;
    this.T.value += wdt;
    super.update(dt, time);

    const t = this.T.value;
    // Islands drift and turn.
    for (const isl of this.islands) {
      const p = isl.phase;
      isl.group.position.set(
        isl.base.x + Math.sin(t * 0.21 + p) * 0.08,
        isl.base.y + Math.sin(t * 0.55 + p * 2) * 0.07,
        isl.base.z + Math.cos(t * 0.17 + p) * 0.06,
      );
      const kk = isl.kick || 0;
      isl.kick = Math.max(0, kk - dt * 0.8);
      isl.group.position.y += Math.sin(Math.min(1, kk) * Math.PI) * 0.18;
      isl.group.rotation.y += wdt * (0.06 + 0.02 * Math.sin(p)) + dt * kk * 4;
      isl.group.rotation.z = Math.sin(t * 0.4 + p) * (0.04 + 0.1 * this.FX.uBlizz.value) + Math.sin(kk * 9) * kk * 0.1;
    }
    this.spells.update(dt);

    // Lake mirrors the citadel beacon and any spell lamp.
    const u = this.lake.userData.uniforms;
    u.uS0.value.set(this.beacon.x, this.beacon.y, this.beacon.z, 1);
    const sl = this.spellLamp;
    sl.amt = Math.max(0, sl.amt - dt * 2.2);
    u.uS2.value.set(sl.pos.x, sl.pos.y, sl.pos.z, Math.min(sl.amt, 0.8));
    u.uC2.value.copy(sl.color);

    const flare = this.runes.userData.uniforms.uFlare;
    flare.value = Math.max(0, flare.value - dt * 1.2);
    this.halo.material.uniforms.uPulse.value = flare.value * 0.4 + sl.amt * 0.2;

    // Lamps: cold aurora palette, a shimmer, and the spell flash.
    const L = this.lights;
    L[0].intensity = this.baseLight[0].i * (0.92 + noise3(time * 1.5, 3) * 0.2 + flare.value * 0.5);
    L[1].intensity = this.baseLight[1].i * (0.9 + noise3(time * 1.2, 9) * 0.25);
    L[2].intensity = this.baseLight[2].i * (0.85 + 0.25 * Math.sin(time * 0.7)) * (1 - this.FX.uBlizz.value * 0.4);
    if (sl.amt > 0.001) {
      L[2].pos.lerpVectors(this.baseLight[2].p, sl.pos, Math.min(1, sl.amt));
      L[2].pos.y += 0.5 * Math.min(1, sl.amt);
      L[2].color.copy(this.baseLight[2].c).lerp(sl.color, Math.min(1, sl.amt));
      L[2].intensity += Math.min(sl.amt, 1.6) * 1.9;
      L[2].distance = 4.6 + sl.amt;
    } else {
      L[2].pos.copy(this.baseLight[2].p);
      L[2].color.copy(this.baseLight[2].c);
    }
    this.FX.uAurora.value = (1 - this.FX.uBlizz.value * 0.55) * (1 - this.FX.uZero.value.w * 0.35);
  }
}

// Default targets when a spell is cast from the buttons or the keyboard.
const DEFAULTS = [
  [0.05, -0.05], // eruption
  [0.3, 0.35], // absolute zero
  [0.2, -0.1], // bloom
  [-0.45, 0.6], // meteor
  [0.0, 0.25], // blizzard
];

export { pageY, smooth };

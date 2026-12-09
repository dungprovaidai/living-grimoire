import * as THREE from 'three';
import { realmUniforms } from '../core/materials.js';
import { pageY } from '../core/layout.js';
import { clamp, ease } from '../core/math.js';

/**
 * Base for one living page. Subclasses add geometry; this handles the pop-up
 * reveal, interactable regions and lights.
 */
export class Realm {
  constructor(ctx, { rim, edge }) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.group.visible = false;
    this.U = realmUniforms(ctx.shared, { rim, edge });
    this.pieces = [];
    this.interactables = [];
    this.lights = [];
    this.reveal = 0;
    this.bursts = [];
  }

  add(...objects) {
    this.group.add(...objects);
    return objects[0];
  }

  /** A pop-up element whose origin sits on the page. */
  piece(object, delay = 0) {
    this.group.add(object);
    this.pieces.push({ object, delay, scale: object.scale.clone() });
    return object;
  }

  /** A group planted on the page at (x, z). */
  plant(x, z, delay = 0, lift = 0) {
    const g = new THREE.Group();
    g.position.set(x, pageY(x) + lift, z);
    return this.piece(g, delay);
  }

  addBurst(b) {
    this.bursts.push(b);
    this.group.add(b.object);
    return b;
  }

  hit(name, center, radius, onClick, extra = {}) {
    const entry = { name, center: new THREE.Vector3(...center), radius, onClick, ...extra };
    this.interactables.push(entry);
    return entry;
  }

  setReveal(r) {
    this.reveal = r;
    this.U.uReveal.value = r;
    this.group.visible = r > 0.001;
    for (const p of this.pieces) {
      const t = clamp((r - p.delay * 0.55) / (1 - p.delay * 0.55 + 1e-4));
      const up = r >= 0.999 ? 1 : Math.max(0.001, ease.outBack(t));
      const wide = r >= 0.999 ? 1 : Math.max(0.001, ease.out(clamp(t * 1.4)));
      p.object.scale.set(p.scale.x * wide, p.scale.y * up, p.scale.z * wide);
    }
  }

  update(dt, time) {
    for (const b of this.bursts) b.update(dt, time);
  }

  /** Called when the visitor clicks the open page. */
  cast() {}

  dispose() {}
}

// Choreographs the page turn: the old realm sinks into the paper, leaves riffle,
// light and sky change, and the new realm rises.
import { atmosphere, blend, CHAPTERS } from './realms/atmospheres.js';
import { clamp, ease, smooth } from './core/math.js';

const SINK = 0.85;
const TURN_AT = 0.6;
const RISE_AT = 1.75;
const RISE = 1.65;
export const TURN_LENGTH = RISE_AT + RISE;

export function createDirector({ realms, stage, rig, book, pedestal, backdrop, magic, turner, onChange, onFrameAtmosphere }) {
  const atmos = CHAPTERS.map((c) => atmosphere(c.id));
  const live = atmosphere(CHAPTERS[0].id);
  let index = 0;
  let turn = null;
  let queued = null;
  let opening = null;

  const apply = (time, flare) => {
    stage.apply(live);
    backdrop.uniforms.uInner.value.copy(live.bgInner);
    backdrop.uniforms.uOuter.value.copy(live.bgOuter);
    backdrop.uniforms.uNebula.value = live.nebula;
    book.setAtmosphere(live, time, flare);
    pedestal.setAccent(live.accent, 0.012 + 0.01 * Math.sin(time * 1.3) + flare * 1.1);
    magic.accent.copy(live.accent);
    onFrameAtmosphere(live);
  };

  const start = (to, dir) => {
    turn = { from: index, to, dir, t: 0, announced: false };
    turner.start(dir, atmos[to].accent, { delay: TURN_AT, count: 5, stagger: 0.15, time: 0.92 });
    rig.turnSwoop(dir, TURN_LENGTH);
    if (rig.focused) rig.home(1.4);
    onChange(to, true);
  };

  return {
    get index() { return index; },
    get busy() { return !!turn; },
    get realm() { return turn ? (turn.t < RISE_AT ? realms[turn.from] : realms[turn.to]) : realms[index]; },
    /** Realm is settled enough to take clicks. */
    get ready() { return turn ? null : realms[index]; },

    jump(i) {
      turn = null;
      opening = null;
      queued = null;
      index = i;
      realms.forEach((r, k) => r.setReveal(k === i ? 1 : 0));
      blend(live, atmos[i], atmos[i], 0);
      magic.setSurge(0);
      onChange(i, false);
      apply(0, 0);
    },

    /** First reveal after loading. */
    open(i) {
      this.jump(i);
      realms[i].setReveal(0);
      opening = { t: -1.25 };
    },

    goTo(i, dir) {
      const n = CHAPTERS.length;
      const to = ((i % n) + n) % n;
      if (turn) {
        queued = { to, dir };
        return;
      }
      if (to === index) return;
      if (opening) {
        realms[index].setReveal(1);
        opening = null;
      }
      start(to, dir ?? (to > index ? 1 : -1));
    },

    step(dir) {
      const from = queued ? queued.to : turn ? turn.to : index;
      this.goTo(from + dir, dir);
    },

    update(dt, time) {
      let flare = 0;
      if (opening) {
        opening.t += dt;
        const k = clamp(opening.t / 2.0);
        realms[index].setReveal(ease.inOutSine(k));
        const s = Math.sin(clamp((opening.t + 1.25) / 3.25) * Math.PI);
        magic.setSurge(s * 0.8);
        flare = s * s * 0.45;
        if (opening.t >= 2.0) {
          opening = null;
          magic.setSurge(0);
          realms[index].setReveal(1);
        }
      }
      if (turn) {
        turn.t += dt;
        const t = turn.t;
        const a = realms[turn.from], b = realms[turn.to];
        a.setReveal(1 - ease.inOutSine(clamp(t / SINK)));
        b.setReveal(ease.inOutSine(clamp((t - RISE_AT) / RISE)));
        blend(live, atmos[turn.from], atmos[turn.to], smooth(0.5, 2.3, t));
        const s = Math.sin(clamp(t / TURN_LENGTH) * Math.PI);
        magic.setSurge(Math.pow(s, 0.8));
        flare = Math.pow(s, 3) * 0.55;
        if (t >= RISE_AT * 0.7 && !turn.announced) {
          turn.announced = true;
          index = turn.to;
        }
        if (t >= TURN_LENGTH) {
          index = turn.to;
          a.setReveal(0);
          b.setReveal(1);
          blend(live, atmos[index], atmos[index], 0);
          magic.setSurge(0);
          turn = null;
          if (queued) {
            const q = queued;
            queued = null;
            this.goTo(q.to, q.dir);
          }
        }
      }
      turner.update(dt);
      apply(time, flare);

      // Lend the lamp pool to whichever realm is showing.
      const shown = this.realm;
      stage.lights.lamps.forEach((lamp, i) => {
        const spec = shown.lights[i];
        if (!spec) {
          lamp.intensity = 0;
          return;
        }
        lamp.position.copy(spec.pos);
        lamp.color.copy(spec.color);
        lamp.distance = spec.distance;
        lamp.intensity = spec.intensity * shown.reveal;
      });
      for (const r of realms) if (r.reveal > 0.001) r.update(dt, time);
    },
  };
}

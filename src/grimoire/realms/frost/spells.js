// The five ice spells and the conductor that wakes, updates and rests them.
import { GlacialEruption, FrozenMeteor } from './spellsIce.js';
import { CrystalBloom } from './spellsLife.js';
import { AbsoluteZero, EternalBlizzard } from './spellsWorld.js';

export function createSpells(realm) {
  const list = [
    new GlacialEruption(realm),
    new AbsoluteZero(realm),
    new CrystalBloom(realm),
    new FrozenMeteor(realm),
    new EternalBlizzard(realm),
  ];
  for (const s of list) {
    s.group.visible = false;
    s.idle = 0;
  }
  return {
    list,
    cast(i, point) {
      const s = list[i];
      s.group.visible = true;
      s.idle = 0;
      s.cast(point);
    },
    update(dt) {
      for (const s of list) {
        if (s.active) {
          s.idle = 0;
          s.update(dt);
        } else if (s.group.visible) {
          // Let stray shards and sparks finish before resting.
          s.idle += dt;
          s.update(dt);
          if (s.idle > 4) s.group.visible = false;
        }
      }
    },
    reset() {
      for (const s of list) {
        s.active = false;
        s.group.visible = false;
        s.reset?.();
      }
    },
  };
}

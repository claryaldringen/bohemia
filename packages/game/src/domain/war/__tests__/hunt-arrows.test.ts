import { describe, expect, it } from 'vitest';
import { HUNT_FIGHT } from '../../village/rules/rules-wildlife';
import type { QuarryKind } from '../../village/types';
import {
  addHunters,
  fightResult,
  huntFightTick,
  newHuntFight,
  releaseQuarry,
  type HuntField,
  type HuntFight,
  type HuntFighter,
  type NewHunter,
} from '../hunt-fight';
import type { Pos } from '../march-grid';
import { WAR } from '../rules-war';
import { TICKS_PER_SECOND, tickRandom } from '../ticks';

// Lov se šípy (plán luku a šípů – Úloha 6; archery.md – Pravidla 7): lovec střílí z toulce od meze,
// šípy ubývají výstřelem, po lovu přijde jen o zásahy; z koně se nestřílí.

const DOOR: Pos = { x: 0, z: 0 };
const OUT: Pos = { x: HUNT_FIGHT.emergeM, z: 0 };
const MEADOW: HuntField = { grid: null, hoursPerTick: 24 / (86.4 * TICKS_PER_SECOND) };
const FULL = WAR.archery.quiver;
const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);

/** Pěší muž rodu s lukem (výchozí: plný toulec), stojí `away` m od zvířete u dveří. */
function archer(away: number, o: Partial<NewHunter> = {}): NewHunter {
  return {
    personId: 1,
    pos: { x: OUT.x + away, z: 0 },
    mounted: false,
    strength: 1,
    footStrength: 1,
    skills: { bow: 0, combat: 50, riding: 0 },
    lineMan: true,
    health: 100,
    ...o,
  };
}

/** Lov: zvíře vyběhne a po 40 taktech stojí na `OUT`; pak přijde lovec. */
function standing(kind: QuarryKind, hunter: NewHunter, seed = 3): HuntFight {
  const f = newHuntFight(kind, DOOR, 0);
  releaseQuarry(f, OUT, 0);
  for (let i = 0; i < 40; i++) tick(f, seed);
  addHunters(f, [hunter], f.tick);
  return f;
}

function tick(f: HuntFight, seed = 3): void {
  huntFightTick(f, MEADOW, tickRandom(seed, f.tick + 1, 'hunt'));
}

function one(f: HuntFight): HuntFighter {
  const h = f.hunters[0];
  if (!h) throw new Error('Lovec chybí');
  return h;
}

/** Šípy v toulci lovce (chybí – plný). */
function left(h: HuntFighter): number {
  return h.quiver ?? FULL;
}

describe('lov se šípy – kdy lovec vystřelí', () => {
  it('jelen: nováček (luk 0) s plným toulcem vystřelí z 20 m, z 30 m ne', () => {
    const near = standing('stag', archer(20));
    tick(near);
    expect(left(one(near))).toBe(FULL - 1);
    const far = standing('stag', archer(30));
    tick(far);
    expect(left(one(far))).toBe(FULL);
  });

  it('jelen: mistr (luk 100) vystřelí až z téměř 60 m', () => {
    const f = standing('stag', archer(58, { skills: { bow: 100, combat: 50, riding: 0 } }));
    tick(f);
    expect(left(one(f))).toBe(FULL - 1);
  });

  it('kanec: nováček vystřelí z 14 m, z 17 m ne', () => {
    const near = standing('boar', archer(14));
    tick(near);
    expect(left(one(near))).toBe(FULL - 1);
    const far = standing('boar', archer(17));
    tick(far);
    expect(left(one(far))).toBe(FULL);
  });

  it('s ubývajícími šípy mez roste: s 8 šípy nováček z 20 m nestřílí', () => {
    const f = standing('stag', archer(20, { quiver: 8 }));
    tick(f);
    expect(left(one(f))).toBe(8);
  });

  it('prázdný toulec – lovec jde zblízka a nestřílí', () => {
    const f = standing('stag', archer(20, { quiver: 0 }));
    for (let i = 0; i < 30; i++) tick(f);
    expect(left(one(f))).toBe(0);
    expect(one(f).hours.bow).toBe(0);
  });

  it('muž rodu bez luku (hasBow false) loví jen zblízka; vesničan s lukem (hasBow true) střílí', () => {
    const none = standing('stag', archer(20, { hasBow: false }));
    tick(none);
    expect(left(one(none))).toBe(FULL);
    expect(one(none).hours.bow).toBe(0);
    const villager = standing('stag', archer(20, { lineMan: false, hasBow: true }));
    tick(villager);
    expect(left(one(villager))).toBe(FULL - 1);
  });

  it('z koně se nestřílí – jezdec s lukem a toulcem loví zblízka a cvičí jízdu', () => {
    const f = standing('stag', archer(20, { mounted: true, strength: 1.5 }));
    for (let i = 0; i < 20; i++) tick(f);
    expect(left(one(f))).toBe(FULL);
    expect(one(f).hours.bow).toBe(0);
    expect(one(f).hours.riding).toBeGreaterThan(0);
  });
});

describe('lov se šípy – toulec po lovu', () => {
  it('lovec ztratí jen zásahy: arrowsLost = zásahy šípem, minuté se sbírají', () => {
    let sawMiss = false;
    for (const seed of SEEDS) {
      const f = standing('stag', archer(20), seed);
      let hits = 0;
      let shots = 0;
      for (let t = 0; t < 1200 && f.outcome === 'ongoing'; t++) {
        const before = left(one(f));
        const hitsBefore = f.quarry.hits;
        tick(f, seed);
        const h = one(f);
        const fired = left(h) < before;
        if (fired) {
          shots++;
          hits += f.quarry.hits - hitsBefore;
        }
      }
      const r = fightResult(f, new Map([[1, 'Jan']]), new Map());
      const lost = r.arrowsLost?.find((x) => x.personId === 1)?.arrows ?? 0;
      expect(lost).toBe(hits);
      expect(lost).toBeLessThanOrEqual(shots);
      if (lost < shots) sawMiss = true;
    }
    expect(sawMiss).toBe(true);
  });

  it('lov bez výstřelu nenese arrowsLost', () => {
    const f = standing('stag', archer(20, { hasBow: false }));
    for (let i = 0; i < 50; i++) tick(f);
    expect(fightResult(f, new Map(), new Map()).arrowsLost).toBeUndefined();
  });
});

describe('lov se šípy – vcelku = po kouscích', () => {
  it('souboj přes JSON po každém taktu dá tentýž stav jako souvislý běh', () => {
    const run = (chunked: boolean): HuntFight => {
      let f = standing('stag', archer(20), 5);
      for (let t = 0; t < 300 && f.outcome === 'ongoing'; t++) {
        tick(f, 5);
        if (chunked) f = JSON.parse(JSON.stringify(f)) as HuntFight;
      }
      return f;
    };
    expect(run(true)).toEqual(run(false));
  });
});

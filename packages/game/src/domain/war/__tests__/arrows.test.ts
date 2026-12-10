import { describe, expect, it } from 'vitest';
import { battleTick, type BattleState } from '../battle';
import { arrowSquare, canShoot, dropArrow, gatherArrows, quiverOf, sweepField } from '../arrows';
import { MARCH_WATER, marchCellAt } from '../march-grid';
import { WAR } from '../rules-war';
import { TICKS_PER_SECOND, tickRandom } from '../ticks';
import { attacker, battle, defender, field, fighter, run } from './battle-fixtures';

// Toulec, čtverce šípů a sbírání v boji (archery.md – Pravidla 1, 4, 5; plán luku – Úloha 3).

const FULL = WAR.archery.quiver;
const BOW_TICKS = WAR.combat.bowSeconds * TICKS_PER_SECOND;

/** Součet šípů v boji: toulce všech + čtverce na zemi. */
function arrowTotal(b: BattleState): number {
  let n = 0;
  for (const f of b.fighters) if (f.bow) n += quiverOf(f);
  for (const v of Object.values(b.arrows ?? {})) n += v;
  return n;
}

/** Střelec (skupina 0, drží místo) a cíl 40 m od něj; vlastní ruka přes `o`. */
function duel(o: { quiver?: number; bowStrength?: number; skill?: number } = {}): BattleState {
  return battle({
    attackers: [
      attacker(
        0,
        { x: 0, z: -40 },
        {
          line: true,
          bowSkill: o.skill ?? 100,
          ...(o.quiver !== undefined ? { quiver: o.quiver } : {}),
          ...(o.bowStrength !== undefined ? { bowStrength: o.bowStrength } : {}),
        },
      ),
    ],
    defenders: [defender(1, { x: 0, z: 0 })],
    orders: { 0: 'hold-place' },
    holdAt: { 0: { x: 0, z: -40 } },
  });
}

describe('čtverce šípů', () => {
  it('klíč čtverce 5 × 5 m od počátku mapy', () => {
    expect(arrowSquare({ x: 0, z: 0 })).toBe('0:0');
    expect(arrowSquare({ x: 4.9, z: 5 })).toBe('0:1');
    expect(arrowSquare({ x: -0.1, z: -5.1 })).toBe('-1:-2');
  });

  it('chybějící toulec je plný; prázdný toulec nestřílí; bez luku také ne', () => {
    expect(quiverOf({ bow: true })).toBe(FULL);
    expect(canShoot({ bow: true })).toBe(true);
    expect(canShoot({ bow: true, quiver: 0 })).toBe(false);
    expect(canShoot({ bow: false, quiver: 5 })).toBe(false);
    expect(quiverOf({ bow: false })).toBe(0);
  });

  it('dropArrow: přičte do čtverce, ve vodě zmizí, brod není voda', () => {
    const f = field();
    const b = duel();
    dropArrow(b, f.grid, { x: 12, z: 3 });
    dropArrow(b, f.grid, { x: 14, z: 4 });
    expect(b.arrows).toEqual({ '2:0': 2 });
    const water = { x: 100, z: 100 };
    f.grid.flags[marchCellAt(f.grid, water)] = MARCH_WATER;
    dropArrow(b, f.grid, water);
    expect(b.arrows).toEqual({ '2:0': 2 });
  });
});

describe('výstřel z toulce', () => {
  it('každý výstřel stojí jeden šíp; zásah zmizí, minutý leží ve čtverci; součet je stálý', () => {
    const f = field();
    const b = duel();
    expect(arrowTotal(b)).toBe(FULL);
    const shots: number[] = [];
    let hits = 0;
    run(b, f, 200, () => {
      const q = quiverOf(fighter(b, 'a:0'));
      if (shots.length === 0 || shots[shots.length - 1] !== q) shots.push(q);
    });
    const left = quiverOf(fighter(b, 'a:0'));
    expect(left).toBeLessThan(FULL);
    // ubývá po jednom
    for (let i = 1; i < shots.length; i++) expect(shots[i - 1]! - shots[i]!).toBe(1);
    const onGround = Object.values(b.arrows ?? {}).reduce((s, v) => s + v, 0);
    hits = FULL - left - onGround;
    expect(hits).toBeGreaterThanOrEqual(0);
    expect(onGround).toBeGreaterThan(0);
  });

  it('prázdný toulec: muž s lukem bojuje zblízka (dojde k nepříteli) a nestřílí', () => {
    const f = field();
    const b = duel({ quiver: 0 });
    run(b, f, 40);
    expect(quiverOf(fighter(b, 'a:0'))).toBe(0);
    expect(b.arrows ?? {}).toEqual({});
  });

  it('šíp lukaře ubere podle bowStrength: 1,2 × 10 × ½ = 6 zdraví', () => {
    const f = field();
    const b = duel({ bowStrength: 1.2 });
    const seen: number[] = [];
    let last = fighter(b, 'd:1').health;
    run(b, f, 400, () => {
      const h = fighter(b, 'd:1').health;
      const gap = Math.hypot(
        fighter(b, 'a:0').pos.x - fighter(b, 'd:1').pos.x,
        fighter(b, 'a:0').pos.z - fighter(b, 'd:1').pos.z,
      );
      // jen zásahy šípem – zblízka (do 3 m) bojuje střelec svou silou
      if (h < last && gap > WAR.combat.meleeM + 1) seen.push(last - h);
      last = h;
    });
    expect(seen.length).toBeGreaterThan(0);
    for (const d of seen) expect(d).toBeCloseTo(6, 6);
  });
});

describe('sbírání v boji', () => {
  /** Boj se dvěma stojícími: střelec s `quiver` šípy a obránce daleko (mimo dosah). */
  function standing(quiver: number): BattleState {
    return battle({
      attackers: [attacker(0, { x: 0, z: 0 }, { line: true, quiver })],
      defenders: [defender(1, { x: 500, z: 500 })],
      orders: { 0: 'hold-place' },
      holdAt: { 0: { x: 0, z: 0 } },
    });
  }
  const none = new Set<string>();

  it('stojící střelec sebere jeden šíp ze svého čtverce a dostane odstup jedné rány', () => {
    const b = standing(20);
    b.arrows = { [arrowSquare(fighter(b, 'a:0').pos)]: 3 };
    gatherArrows(b, none, none);
    expect(quiverOf(fighter(b, 'a:0'))).toBe(21);
    expect(fighter(b, 'a:0').cooldown).toBe(BOW_TICKS);
    expect(Object.values(b.arrows).reduce((s, v) => s + v, 0)).toBe(2);
    // odstup – další šíp až po ráně
    gatherArrows(b, none, none);
    expect(quiverOf(fighter(b, 'a:0'))).toBe(21);
  });

  it('při pohybu, ve výstřelu, s plným toulcem ani bez šípů ve čtverci nesbírá', () => {
    const sq = (b: BattleState): string => arrowSquare(fighter(b, 'a:0').pos);
    const a = standing(20);
    a.arrows = { [sq(a)]: 3 };
    gatherArrows(a, new Set(['a:0']), none);
    expect(quiverOf(fighter(a, 'a:0'))).toBe(20);
    gatherArrows(a, none, new Set(['a:0']));
    expect(quiverOf(fighter(a, 'a:0'))).toBe(20);
    const full = standing(FULL);
    full.arrows = { [sq(full)]: 3 };
    gatherArrows(full, none, none);
    expect(full.arrows).toEqual({ [sq(full)]: 3 });
    const empty = standing(5);
    gatherArrows(empty, none, none);
    expect(quiverOf(fighter(empty, 'a:0'))).toBe(5);
  });

  it('sbírá i nepřítel – šíp je šíp', () => {
    const b = battle({
      attackers: [attacker(0, { x: 400, z: 400 })],
      defenders: [defender(1, { x: 0, z: 0 }, { line: true, bow: true, quiver: 10 })],
    });
    b.arrows = { [arrowSquare({ x: 0, z: 0 })]: 2 };
    gatherArrows(b, none, none);
    expect(quiverOf(fighter(b, 'd:1'))).toBe(11);
  });
});

describe('po boji', () => {
  it('vítěz doplní toulce v pořadí bojovníků, zbytek a luky padlých obou stran jsou jeho kořist', () => {
    const b = battle({
      attackers: [
        attacker(0, { x: 0, z: 0 }, { line: true, quiver: 10 }),
        attacker(1, { x: 1, z: 0 }, { line: true, quiver: 20 }),
        attacker(2, { x: 2, z: 0 }, { line: true, quiver: 7 }),
      ],
      defenders: [defender(1, { x: 5, z: 5 }, { line: true, bow: true, quiver: 9 })],
    });
    // padlí (zabití) – luk a toulec bere ten, kdo bojiště drží
    for (const id of ['a:2', 'd:1']) {
      fighter(b, id).state = 'down';
      fighter(b, id).killed = true;
    }
    b.arrows = { '0:0': 5, '1:1': 4 };
    b.outcome = 'attackers';
    const before = arrowTotal(b);
    const sweep = sweepField(b)!;
    expect(sweep.side).toBe('attack');
    // šípy: země 9 + toulec padlých 7 + 9 = 25; a:0 potřebuje 14, a:1 potřebuje 4 → zbude 7
    expect(sweep.refilled.get('a:0')).toBe(14);
    expect(sweep.refilled.get('a:1')).toBe(4);
    expect(quiverOf(fighter(b, 'a:0'))).toBe(FULL);
    expect(quiverOf(fighter(b, 'a:1'))).toBe(FULL);
    expect(sweep.arrows).toBe(7);
    expect(sweep.bows).toBe(2);
    expect(b.arrows ?? {}).toEqual({});
    // zachování: toulce živých + kořist = všechno, co bylo
    const alive = quiverOf(fighter(b, 'a:0')) + quiverOf(fighter(b, 'a:1'));
    expect(alive + sweep.arrows).toBe(before);
  });

  it('withdrawn drží obrana; běžící boj nic nesbírá', () => {
    const mk = (): BattleState =>
      battle({
        attackers: [attacker(0, { x: 0, z: 0 }, { line: true, quiver: 3 })],
        defenders: [defender(1, { x: 5, z: 5 }, { line: true, bow: true, quiver: 3 })],
      });
    const b = mk();
    expect(sweepField(b)).toBeNull();
    b.outcome = 'withdrawn';
    b.arrows = { '0:0': 6 };
    const sweep = sweepField(b)!;
    expect(sweep.side).toBe('defend');
    expect(quiverOf(fighter(b, 'd:1'))).toBe(9);
    expect(quiverOf(fighter(b, 'a:0'))).toBe(3);
  });

  it('raněný si luk a toulec nechá – vítěz ho nebere (plán luku, Úloha 5a)', () => {
    const b = battle({
      attackers: [attacker(0, { x: 0, z: 0 }, { line: true, quiver: 2 })],
      defenders: [defender(1, { x: 5, z: 5 }, { line: true, bow: true, quiver: 9 })],
    });
    fighter(b, 'd:1').state = 'down';
    b.outcome = 'attackers';
    const sweep = sweepField(b)!;
    expect(sweep.bows).toBe(0);
    expect(fighter(b, 'd:1').bow).toBe(true);
    expect(quiverOf(fighter(b, 'd:1'))).toBe(9);
  });

  it('vzdaný přijde o luk a šípy – jdou vítězi (Martin 10. 12. 2026); bez zajetí si je nechá', () => {
    const mk = (): BattleState => {
      const b = battle({
        attackers: [attacker(0, { x: 0, z: 0 }, { line: true, quiver: 10 })],
        defenders: [
          defender(1, { x: 5, z: 5 }, { line: true, bow: true, quiver: 9 }),
          defender(2, { x: 6, z: 5 }, { line: true, bow: true, quiver: 5 }),
        ],
      });
      fighter(b, 'd:1').surrendered = true;
      b.outcome = 'attackers';
      return b;
    };
    const b = mk();
    const before = arrowTotal(b);
    const sweep = sweepField(b)!;
    // toulec vzdaného 9 se přidá k šípům bojiště; vítěz si doplní 14 ze svých 10 → 24, zbytek 0
    expect(sweep.bowsFrom).toEqual(['d:1']);
    expect(sweep.bows).toBe(1);
    expect(fighter(b, 'd:1').bow).toBe(false);
    expect(quiverOf(fighter(b, 'd:1'))).toBe(0);
    expect(quiverOf(fighter(b, 'a:0')) + sweep.arrows + quiverOf(fighter(b, 'd:2'))).toBe(before);
    expect(sweepField(b)!.bows).toBe(0);
    // výprava končí a nikoho nezajme – vzdaný si luk i toulec nechá
    const kept = mk();
    expect(sweepField(kept, false)!.bows).toBe(0);
    expect(quiverOf(fighter(kept, 'd:1'))).toBe(9);
  });

  it('padlí, utečení a vzdaní si toulec nedoplní', () => {
    const b = battle({
      attackers: [
        attacker(0, { x: 0, z: 0 }, { line: true, quiver: 1 }),
        attacker(1, { x: 1, z: 0 }, { line: true, quiver: 1 }),
        attacker(2, { x: 2, z: 0 }, { line: true, quiver: 1 }),
        attacker(3, { x: 3, z: 0 }, { line: true, quiver: 1 }),
      ],
      defenders: [],
    });
    fighter(b, 'a:0').state = 'fled';
    fighter(b, 'a:1').surrendered = true;
    fighter(b, 'a:2').state = 'flee';
    b.arrows = { '0:0': 100 };
    b.outcome = 'attackers';
    const sweep = sweepField(b)!;
    expect([...sweep.refilled.keys()]).toEqual(['a:3']);
  });
});

describe('boj bez střelců a determinismus', () => {
  it('boj bez střelců dá tytéž losy: žádný nový los a žádné šípy', () => {
    const f = field();
    const b = battle({
      attackers: [attacker(0, { x: 2, z: 0 }, { strength: 1 })],
      defenders: [defender(1, { x: 0, z: 0 })],
    });
    const rng = tickRandom(7, 1, 'battle');
    let used = 0;
    const counted = { next: (): number => (used++, rng.next()) };
    battleTick(b, f, counted);
    expect(b.arrows).toBeUndefined();
    // zblízka jeden los za ránu (jen bojovníci, kteří mají odstup 0)
    expect(used).toBeLessThanOrEqual(2);
  });

  it('vcelku = po kouscích: 1 / 7 / 40 taktů přes JSON dá tytéž toulce a čtverce', () => {
    const f = field();
    const total = 120;
    const start = (): BattleState =>
      battle({
        attackers: [
          attacker(0, { x: 0, z: -45 }, { line: true, bowSkill: 20, quiver: 12 }),
          attacker(1, { x: 4, z: -45 }, { line: true, bowSkill: 60 }),
        ],
        defenders: [
          defender(1, { x: 0, z: 0 }, { line: true, bow: true, bowSkill: 30, quiver: 10 }),
          defender(2, { x: 3, z: 0 }, { line: true, bow: true }),
        ],
        orders: { 0: 'hold-place' },
        holdAt: { 0: { x: 0, z: -45 } },
      });
    const play = (chunk: number): BattleState => {
      let b = start();
      for (let t = 1; t <= total; t += chunk) {
        for (let k = 0; k < chunk && t + k <= total; k++) {
          battleTick(b, f, tickRandom(7, t + k, 'battle'));
        }
        b = JSON.parse(JSON.stringify(b)) as BattleState;
      }
      return b;
    };
    const whole = play(total);
    expect(Object.keys(whole.arrows ?? {}).length + whole.fighters.length).toBeGreaterThan(0);
    for (const chunk of [1, 7, 40]) expect(play(chunk)).toEqual(whole);
  });
});

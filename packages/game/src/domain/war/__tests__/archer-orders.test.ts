import { describe, expect, it } from 'vitest';
import { battleTick, commandFighter, type BattleAttacker, type BattleState } from '../battle';
import type { Pos } from '../march-grid';
import { WAR } from '../rules-war';
import { tickRandom } from '../ticks';
import { attacker, battle, defender, field, fighter, run } from './battle-fixtures';

// Pohyb střelce podle rozkazu (archery.md – Pravidla 3; plán luku – Úloha 4): o pohybu střelce
// rozhoduje velitel (Martin 10. 12. 2026) – kvůli cíli sám nikam nejde, vystřelí od své meze;
// blíž jde jen Útokem, a to jen dokud šance nedosáhne meze.

const FULL = WAR.archery.quiver;
/**
 * Most „dnes“ – týž boj před lukem do 3 m a mezí (commit 147f67042, před Úlohou 2): útočníci stáli
 * na 60 m, stříleli s jakoukoli šancí a vyhráli po 10 569 taktech (≈ 735 h).
 */
const BRIDGE_TODAY_TICKS = 10_569;

function d(a: Pos, b: Pos): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** Střelec útoku (skupina 0), nováček, pokud `o` neřekne jinak. */
function archer(member: number, pos: Pos, o: Partial<BattleAttacker> = {}): BattleAttacker {
  return attacker(member, pos, { line: true, bowSkill: 0, ...o });
}

/** Stojící muž bez luku (u domu, bojuje jen zblízka) – cíl, který se nehýbe. */
function post(personId: number, pos: Pos, o: Parameters<typeof defender>[2] = {}) {
  return defender(personId, pos, { atHouseOnly: true, ...o });
}

/** Vzdálenost střelce od cíle v taktu prvního výstřelu (toulec ubyl); nevystřelil – null. */
function firstShotDistance(
  b: BattleState,
  id: string,
  target: string,
  ticks: number,
): number | null {
  const f = field();
  let at: number | null = null;
  run(b, f, ticks, () => {
    if (at === null && (fighter(b, id).quiver ?? FULL) < FULL) {
      at = d(fighter(b, id).pos, fighter(b, target).pos);
    }
  });
  return at;
}

describe('Útok – střelec jde, dokud šance nedosáhne meze', () => {
  it('nováček s plným toulcem vystřelí na stojícího muže z ≈ 19 m, s 12 šípy z ≈ 13 m', () => {
    const full = battle({
      attackers: [archer(0, { x: 0, z: -70 })],
      defenders: [post(1, { x: 0, z: 0 })],
    });
    expect(firstShotDistance(full, 'a:0', 'd:1', 1200)).toBeCloseTo(19, -0.3);
    const twelve = battle({
      attackers: [archer(0, { x: 0, z: -70 }, { quiver: 12 })],
      defenders: [post(1, { x: 0, z: 0 })],
    });
    const at12 = (() => {
      const f = field();
      let at: number | null = null;
      run(twelve, f, 1200, () => {
        if (at === null && fighter(twelve, 'a:0').quiver! < 12) {
          at = d(fighter(twelve, 'a:0').pos, fighter(twelve, 'd:1').pos);
        }
      });
      return at;
    })();
    expect(at12).toBeCloseTo(13, -0.3);
  });

  it('z 60 m nikdo nestřílí – nováček dojde blíž, mistr vystřelí hned z dostřelu', () => {
    const master = battle({
      attackers: [archer(0, { x: 0, z: -70 }, { bowSkill: 100 })],
      defenders: [post(1, { x: 0, z: 0 })],
    });
    expect(firstShotDistance(master, 'a:0', 'd:1', 1200)).toBeGreaterThan(58);
  });

  it('prázdný toulec – v Útoku jde na nepřítele zblízka jako muž bez luku', () => {
    const b = battle({
      attackers: [archer(0, { x: 0, z: -40 }, { quiver: 0 })],
      defenders: [post(1, { x: 0, z: 0 })],
    });
    let closest = Infinity;
    run(b, field(), 1200, () => {
      closest = Math.min(closest, d(fighter(b, 'a:0').pos, fighter(b, 'd:1').pos));
    });
    expect(closest).toBeLessThanOrEqual(WAR.combat.meleeM);
  });
});

describe('Stráž – střelec místo neopustí', () => {
  const at = { x: 0, z: -25 };
  it('nepřítel na 25 m: nováček nestřílí a čeká, vycvičený doma (50) střílí; ani jeden se nepohne', () => {
    for (const [skill, shoots] of [
      [0, false],
      [50, true],
    ] as const) {
      const b = battle({
        attackers: [archer(0, at, { bowSkill: skill, standAt: at })],
        defenders: [post(1, { x: 0, z: 0 })],
      });
      let moved = 0;
      run(b, field(), 400, () => {
        moved = Math.max(moved, d(fighter(b, 'a:0').pos, at));
      });
      expect(moved).toBe(0);
      expect((fighter(b, 'a:0').quiver ?? FULL) < FULL).toBe(shoots);
    }
  });

  it('muž bez luku i střelec s prázdným toulcem jdou na nepřítele jako dnes', () => {
    for (const o of [{ line: false }, { quiver: 0 }]) {
      const b = battle({
        attackers: [archer(0, at, { standAt: at, ...o })],
        defenders: [post(1, { x: 0, z: 0 })],
      });
      let closest = Infinity;
      run(b, field(), 600, () => {
        closest = Math.min(closest, d(fighter(b, 'a:0').pos, fighter(b, 'd:1').pos));
      });
      expect(closest).toBeLessThanOrEqual(WAR.combat.meleeM);
    }
  });
});

describe('„držet místo“ (skupina tažení)', () => {
  it('nepřítel u místa: střelec k němu nejde a pod mezí čeká, muž bez luku ho napadne', () => {
    const at = { x: 0, z: -25 };
    for (const [o, walks] of [
      [{}, false],
      [{ line: false }, true],
    ] as const) {
      const b = battle({
        attackers: [archer(0, at, o)],
        defenders: [post(1, { x: 0, z: 0 })],
        orders: { 0: 'hold-place' },
        holdAt: { 0: at },
      });
      let moved = 0;
      run(b, field(), 400, () => {
        moved = Math.max(moved, d(fighter(b, 'a:0').pos, at));
      });
      expect(moved > 1).toBe(walks);
      if (!walks) expect(fighter(b, 'a:0').quiver ?? FULL).toBe(FULL);
    }
  });
});

describe('Obrana – střelec stojí u domu a od meze střílí', () => {
  it('šik napadené skupiny: střelec na útočníka nejde, střílí od meze', () => {
    const home = { x: 0, z: 0 };
    const b = battle({
      attackers: [archer(0, { x: 0, z: -60 })],
      defenders: [defender(1, home, { bow: true, line: true, bowSkill: 0 })],
    });
    let moved = 0;
    let shotFrom: number | null = null;
    run(b, field(), 1200, () => {
      const me = fighter(b, 'd:1');
      // s prázdným toulcem brání místo jako muž bez luku (Pravidla 4), raněný utíká
      if (me.state === 'fight' && (me.quiver ?? FULL) > 0) moved = Math.max(moved, d(me.pos, home));
      if (shotFrom === null && (me.quiver ?? FULL) < FULL) {
        shotFrom = d(me.pos, fighter(b, 'a:0').pos);
      }
    });
    expect(moved).toBe(0);
    expect(shotFrom).not.toBeNull();
    expect(shotFrom!).toBeLessThan(20);
  });

  it('obrana vsi: na útočníka bez luku nejde ani blíž než 20 m, zblízka jen s tím, kdo dojde na 3 m', () => {
    const home = { x: 0, z: 0 };
    const b = battle({
      attackers: [attacker(0, { x: 0, z: -50 }, { strength: 0.1 })],
      defenders: [defender(1, home, { bow: true, line: true, bowSkill: 0, strength: 1 })],
    });
    let moved = 0;
    let melee = false;
    run(b, field(), 1500, () => {
      const me = fighter(b, 'd:1');
      if (me.state === 'fight') moved = Math.max(moved, d(me.pos, home));
      if (me.cooldown > 0 && d(me.pos, fighter(b, 'a:0').pos) <= WAR.combat.meleeM) melee = true;
    });
    expect(moved).toBe(0);
    expect(melee).toBe(true);
  });
});

describe('Jdi a držet se velitele', () => {
  /** Řízený střelec jde z (0, −30) na (40, −30); obránce v (0, 0) na něj míří. */
  function walkPast(skill: number): { b: BattleState; shot: boolean; stoodAt: Pos | null } {
    const b = battle({
      attackers: [archer(0, { x: 0, z: -30 }, { bowSkill: skill })],
      defenders: [post(1, { x: 0, z: 0 })],
      commander: 0,
      live: true,
    });
    commandFighter(b, 'a:0', { goal: { x: 40, z: -30 } });
    const f = field();
    const aim = (): void => {
      fighter(b, 'd:1').aim = 'a:0';
    };
    aim();
    run(b, f, 30, aim);
    const shot = (fighter(b, 'a:0').quiver ?? FULL) < FULL;
    return { b, shot, stoodAt: shot ? { ...fighter(b, 'a:0').pos } : null };
  }

  it('pod mezí jde dál k cíli rozkazu a nestřílí', () => {
    const { b, shot } = walkPast(0);
    expect(shot).toBe(false);
    run(b, field(), 600, () => {
      fighter(b, 'd:1').aim = 'a:0';
    });
    expect(d(fighter(b, 'a:0').pos, { x: 40, z: -30 })).toBeLessThanOrEqual(1);
    expect(fighter(b, 'a:0').quiver ?? FULL).toBe(FULL);
  });

  it('nad mezí stojí a střílí', () => {
    const { shot, stoodAt } = walkPast(100);
    expect(shot).toBe(true);
    expect(d(stoodAt!, { x: 0, z: -30 })).toBeLessThan(2);
  });

  it('„držet se velitele“: střelec jde s velitelem, na útočníka velitele sám nejde', () => {
    const b = battle({
      attackers: [attacker(0, { x: 0, z: -60 }), archer(1, { x: 2, z: -60 })],
      defenders: [defender(1, { x: 0, z: 0 }, { bow: true, line: true, bowSkill: 0 })],
      orders: { 0: 'follow-leader' },
      commander: 0,
    });
    let far = 0;
    run(b, field(), 400, () => {
      if (fighter(b, 'a:0').state === 'fight') {
        far = Math.max(far, d(fighter(b, 'a:0').pos, fighter(b, 'a:1').pos));
      }
    });
    expect(far).toBeLessThan(10);
  });
});

describe('Most – Útok proti šiku nováčků', () => {
  /** 6 útočníků Útokem proti 3 obráncům v šiku (všichni nováčci s lukem) 70 m od sebe. */
  function bridge(): BattleState {
    return battle({
      attackers: Array.from({ length: 6 }, (_, i) =>
        archer(i, { x: (i % 3) * 2 - 2, z: -70 - Math.floor(i / 3) * 2 }),
      ),
      defenders: Array.from({ length: 3 }, (_, i) =>
        defender(10 + i, { x: i * 2 - 2, z: 0 }, { bow: true, line: true, bowSkill: 0 }),
      ),
    });
  }

  it('nikdo nestřílí z 60 m, Útok dojde k mezi a boj skončí dřív než dnes (508 taktů ≈ 35 h)', () => {
    const b = bridge();
    const f = field();
    // vzdálenost prvního výstřelu každé strany k nejbližšímu nepříteli
    const firstShot: Partial<Record<'attack' | 'defend', number>> = {};
    let ticks = 0;
    run(b, f, 40_000, (t) => {
      ticks = t;
      for (const x of b.fighters) {
        if (firstShot[x.side] !== undefined || (x.quiver ?? FULL) >= FULL) continue;
        const foes = b.fighters.filter((y) => y.side !== x.side);
        firstShot[x.side] = Math.min(...foes.map((y) => d(x.pos, y.pos)));
      }
    });
    // šik útočníků je hlouček – obránci do něj vystřelí dřív (Pravidla 2.4), ne však z 60 m
    expect(firstShot.defend!).toBeLessThan(55);
    // útočníci dojdou, až mají šanci na mez: tři obránci po 2 m jsou hlouček, takže ≈ 32 m (jeden
    // stojící muž ≈ 19 m – test Útoku výš)
    expect(firstShot.attack!).toBeGreaterThan(28);
    expect(firstShot.attack!).toBeLessThan(36);
    expect(b.outcome).not.toBe('ongoing');
    // dnes (před lukem, Úloha 2): útočníci stáli na 60 m a boj trval `BRIDGE_TODAY_TICKS`
    expect(ticks).toBeLessThan(BRIDGE_TODAY_TICKS);
  });
});

describe('vcelku = po kouscích', () => {
  function mixed(): BattleState {
    return battle({
      attackers: [
        archer(0, { x: 0, z: -70 }),
        archer(1, { x: 4, z: -30 }, { standAt: { x: 4, z: -30 }, bowSkill: 50 }),
        attacker(2, { x: -4, z: -60 }),
      ],
      defenders: [
        defender(1, { x: 0, z: 0 }, { bow: true, line: true, bowSkill: 20 }),
        defender(2, { x: 4, z: 2 }),
      ],
    });
  }

  it('1 / 7 / 40 taktů přes JSON = vcelku', () => {
    const f = field();
    const whole = mixed();
    for (let t = 1; t <= 400; t++) battleTick(whole, f, tickRandom(7, t, 'battle'));
    for (const chunk of [1, 7, 40]) {
      let b = mixed();
      for (let t = 1; t <= 400; t++) {
        battleTick(b, f, tickRandom(7, t, 'battle'));
        if (t % chunk === 0) b = JSON.parse(JSON.stringify(b)) as BattleState;
      }
      expect(b).toEqual(whole);
    }
  });
});

describe('Jezdec z luku nestřílí (archery.md – Pravidla 3.0)', () => {
  it('jezdec s lukem a plným toulcem v Útoku jde zblízka a nestřílí, pěší střílí', () => {
    const rider = battle({
      attackers: [archer(0, { x: 0, z: -40 }, { mounted: true, bowSkill: 100 })],
      defenders: [post(1, { x: 0, z: 0 })],
    });
    let closest = Infinity;
    run(rider, field(), 1200, () => {
      closest = Math.min(closest, d(fighter(rider, 'a:0').pos, fighter(rider, 'd:1').pos));
    });
    expect(closest).toBeLessThanOrEqual(WAR.combat.meleeM);
    expect(fighter(rider, 'a:0').quiver ?? FULL).toBe(FULL);
    const foot = battle({
      attackers: [archer(0, { x: 0, z: -40 }, { bowSkill: 100 })],
      defenders: [post(1, { x: 0, z: 0 })],
    });
    expect(firstShotDistance(foot, 'a:0', 'd:1', 600)).toBeGreaterThan(WAR.combat.meleeM);
  });
});

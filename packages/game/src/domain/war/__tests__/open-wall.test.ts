// Otevřená hradba opřená o terén ve válce (fortifications.md – Opevnění opřené o terén, Návrh
// hradby přes šíji; war.md – Otevřená hradba v boji): mřížka pochodu, stanoviště obránců jen na
// čáře, vnitřek podle uzávěry, přechod žebříkem, útočiště a determinismus boje.
import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD } from '../../calendar';
import type { Landscape } from '../../landscape';
import { fortificationOutline, fortSegments, refugeCapacity } from '../../village/fortification';
import type { Fortification } from '../../village/fortification/types';
import type { Point } from '../../village/placement/polygon';
import { FORTIFICATIONS } from '../../village/rules/rules-fortifications';
import type { Dwelling, VillageState } from '../../village/types';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { makeLandscape } from '../../village/__tests__/placement-fixtures';
import { battleTick, villageBattleForts, type BattleField, type BattleState } from '../battle';
import { defenderRoster } from '../defenders';
import { fortEnclosed, villageEnclosure } from '../fort-enclosure';
import { marchReachable } from '../march';
import { MARCH_WALL, marchCellAt, marchGrid } from '../march-grid';
import { refugeHostOf } from '../refuge-choice';
import { planDefense, type Sighted } from '../stance';
import { hoursPerTick, tickRandom } from '../ticks';
import { fortsHolding, wallPosts, withinWalls } from '../wall-defense';
import { attacker, battle, DAY, defender, fighter, run } from './battle-fixtures';

/**
 * Plošina 30 m nad okolím (políčka x = 5–10, y ≥ 5; svět x ≈ −37,5…37,5 m, z od ≈ −37,5 m po
 * severní okraj mapy): po třech stranách sráz, na sever se z ní dojde na okraj. Na severu plošiny
 * (y ≥ 13) hustý les – dříví na žebříky.
 */
const plateau = makeLandscape({
  height: (x, y) => (x >= 5 && x <= 10 && y >= 5 ? 30 : 0),
  surface: (x, y) => (x >= 5 && x <= 10 && y >= 13 ? 'forest' : 'meadow'),
});
const meadow = makeLandscape();

/** Hotová palisáda po čáře `points` (vnitřek vpravo ve směru bodů – tady na jihu). */
function wall(points: Point[], kind: Fortification['kind'] = 'palisade'): Fortification {
  const outline = fortificationOutline(points, kind, true)!;
  return {
    id: 1,
    points,
    open: true,
    kind,
    segments: fortSegments(outline).map((s) => ({ index: s.index, builtDay: 0, state: 1 })),
    gates: [],
  };
}

/** Čára přes plošinu v z = 20 od srázu k srázu (72 m), západ → východ. */
const ACROSS: Point[] = [
  [-36, 20],
  [36, 20],
];
/** Kratší čára – konce 5,5 m před srázem, na dosah opření (`openEndReachM` 7,5 m). */
const SHORT: Point[] = [
  [-32, 20],
  [32, 20],
];

const house = (id: number, x: number, z: number): Dwelling => ({
  id,
  type: 'zemnice',
  builtDay: 0,
  condition: 1,
  position: { x, z, rotation: 0 },
});

function home(fort: Fortification, extra: Partial<VillageState> = {}): VillageState {
  return village([], [], { fortifications: [fort], lastDay: DAY, ...extra });
}

function fieldOf(landscape: Landscape, v: VillageState): BattleField {
  return {
    grid: marchGrid(landscape, null, v, { day: DAY }),
    geo: landscape,
    forts: villageBattleForts(landscape, v, DAY),
    day: DAY,
    hoursPerTick: hoursPerTick(OFFICIAL_WORLD),
  };
}

const NORTH = { x: 0, z: 60 };
const INSIDE = { x: 0, z: 0 };

describe('mřížka pochodu s otevřenou hradbou', () => {
  it('uzavírající čáru s hotovými úseky vojsko neprojde, ani škvírou u konce na dosah opření', () => {
    for (const points of [ACROSS, SHORT]) {
      const v = home(wall(points));
      expect(fortEnclosed(villageEnclosure(plateau, v, DAY)!, 0)).toBe(true);
      const grid = marchGrid(plateau, null, v, { day: DAY });
      expect(marchReachable(grid, NORTH, INSIDE)).toBe(false);
      // opření konce je v mřížce stěna
      const gap = { x: points[1]![0] + 2.5, z: 20 };
      expect(grid.flags[marchCellAt(grid, gap)]! & MARCH_WALL).toBe(MARCH_WALL);
    }
  });

  it('mezerou v čáře (nedostavěný úsek) a bez hradby se projde', () => {
    const fort = wall(ACROSS);
    fort.segments[2] = { index: 2, builtDay: null, state: 1 };
    expect(marchReachable(marchGrid(plateau, null, home(fort), { day: DAY }), NORTH, INSIDE)).toBe(
      true,
    );
    // nedostavěný krajní úsek se o sráz neopírá
    const end = wall(SHORT);
    end.segments[0] = { index: 0, builtDay: null, state: 1 };
    expect(marchReachable(marchGrid(plateau, null, home(end), { day: DAY }), NORTH, INSIDE)).toBe(
      true,
    );
  });

  it('čáru na louce, která nic neuzavírá, vojsko obejde volným koncem', () => {
    const v = home(wall(ACROSS));
    expect(fortEnclosed(villageEnclosure(meadow, v, DAY)!, 0)).toBe(false);
    const grid = marchGrid(meadow, null, v, { day: DAY });
    expect(grid.flags[marchCellAt(grid, { x: 0, z: 19 })]! & MARCH_WALL).toBe(MARCH_WALL);
    expect(marchReachable(grid, NORTH, INSIDE)).toBe(true);
    // za volným koncem stěna nepokračuje
    expect(grid.flags[marchCellAt(grid, { x: 40, z: 20 })]! & MARCH_WALL).toBe(0);
  });
});

describe('obránci a vnitřek otevřené hradby', () => {
  const v = home(wall(ACROSS, 'walkway'));
  const f = fieldOf(plateau, v);
  const bf = f.forts[0]!;

  it('opevnění bojiště nese uzávěru a střed uvnitř plochy', () => {
    expect(bf.open?.index).toBe(0);
    expect(bf.open?.enclosure).not.toBeNull();
    expect(bf.center.z).toBeLessThan(15);
    expect(withinWalls(bf, bf.center)).toBe(true);
  });

  it('stanoviště jen na čáře – jeden na 5 m, metr za hradbou, bez obalení přes konec', () => {
    const posts = wallPosts(f.forts, 100, DAY);
    expect(posts).toHaveLength(Math.floor(72 / FORTIFICATIONS.defense.perDefenderM));
    for (const p of posts) {
      expect(p.z).toBeCloseTo(20 - FORTIFICATIONS.defense.postInsideM, 6);
      expect(Math.abs(p.x)).toBeLessThan(36);
    }
    const xs = posts.map((p) => p.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThan(4.9);
    // pár mužů – rovnoměrně po čáře
    expect(wallPosts(f.forts, 2, DAY).map((p) => Math.round(Math.abs(p.x)))).toEqual([18, 18]);
  });

  it('brána je kotva, mezery se od ní počítají ke koncům čáry', () => {
    const gated = wall(ACROSS, 'walkway');
    const seg = fortSegments(fortificationOutline(ACROSS, 'walkway', true)!)[1]!;
    gated.gates = [{ segment: 1, offsetM: seg.lengthM / 2, x: seg.mid[0], z: seg.mid[1] }];
    const gf = fieldOf(plateau, home(gated));
    const posts = wallPosts(gf.forts, 100);
    expect(posts.length).toBeGreaterThan(4);
    for (const p of posts) {
      expect(p.z).toBeCloseTo(19, 6);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(36);
    }
    // první dva u brány
    for (const p of posts.slice(0, 2)) expect(Math.abs(p.x - seg.mid[0])).toBeLessThan(2);
  });

  it('withinWalls podle uzávěry: uvnitř plocha za čarou, ne plošina před ní ani louka pod srázem', () => {
    expect(withinWalls(bf, INSIDE)).toBe(true);
    expect(withinWalls(bf, { x: 20, z: -20 })).toBe(true);
    // stanoviště metr za čarou (buňka čáry) je uvnitř, pata žebříku před ní ne
    expect(withinWalls(bf, { x: 0, z: 19 })).toBe(true);
    expect(withinWalls(bf, { x: 0, z: 22 })).toBe(false);
    expect(withinWalls(bf, NORTH)).toBe(false);
    // louka pod srázem – „za čarou“, ale mimo uzavřenou plochu
    expect(withinWalls(bf, { x: -90, z: -90 })).toBe(false);
    expect(withinWalls(bf, { x: 80, z: 0 })).toBe(false);
    expect(fortsHolding(plateau, f.forts, [INSIDE, NORTH, { x: 80, z: 0 }])).toEqual([
      0,
      null,
      null,
    ]);
  });

  it('útočiště: lidé se schovají za čáru a muži obsadí hradbu', () => {
    const people = [
      ...[1, 2, 3].map((id) => kin({ id, age: 30, sex: 'male', home: 1 }, DAY)),
      ...[4, 5].map((id) => kin({ id, age: 28, sex: 'female', home: 1 }, DAY)),
    ];
    const state = village(people, [house(1, 0, -10)], {
      fortifications: v.fortifications!,
      lastDay: DAY,
      storesKg: 500,
    });
    const sf = fieldOf(plateau, state);
    expect(
      refugeCapacity(plateau, sf.forts[0]!.fort, sf.forts[0]!.open!.enclosure, 0),
    ).toBeGreaterThan(1000);
    const foes: Sighted[] = [0, 1, 2].map((i) => ({ pos: { x: i, z: 110 }, mounted: false }));
    const plan = planDefense({
      state,
      day: DAY,
      stance: 'defend',
      defenders: defenderRoster(state, DAY),
      attackers: foes,
      field: sf,
    });
    expect(plan.shelter.refuge.length).toBe(5);
    const posted = plan.fighters.filter((d) => d.post !== undefined);
    expect(posted).toHaveLength(3);
    for (const d of posted) expect(d.post!.z).toBeCloseTo(19, 6);
    expect(refugeHostOf('v', state, plateau, { x: 0, y: 0 }, DAY)).toBeNull();
    const host = refugeHostOf(
      'v',
      state,
      plateau,
      { x: 0, y: 0 },
      DAY,
      sf.forts[0]!.open!.enclosure,
    );
    expect(host?.capacityM2).toBeGreaterThan(1000);
    expect(withinWalls(sf.forts[0]!, host!.center)).toBe(true);
  });
});

describe('čára, která nic neuzavírá', () => {
  const people = [
    ...[1, 2, 3].map((id) => kin({ id, age: 30, sex: 'male', home: 1 }, DAY)),
    ...[4, 5].map((id) => kin({ id, age: 28, sex: 'female', home: 1 }, DAY)),
  ];
  const state = village(people, [house(1, 0, -10)], {
    fortifications: [wall(ACROSS)],
    lastDay: DAY,
    storesKg: 500,
  });
  const f = fieldOf(meadow, state);

  it('nemá vnitřek ani útočiště – nikdo se za ni neschová a hradbu neobsadí', () => {
    const bf = f.forts[0]!;
    expect(bf.open?.enclosed).toBe(false);
    expect(withinWalls(bf, INSIDE)).toBe(false);
    expect(withinWalls(bf, { x: 0, z: 19 })).toBe(false);
    expect(
      refugeHostOf('v', state, meadow, { x: 0, y: 0 }, DAY, villageEnclosure(meadow, state, DAY)),
    ).toBeNull();
    const plan = planDefense({
      state,
      day: DAY,
      stance: 'defend',
      defenders: defenderRoster(state, DAY),
      attackers: [{ pos: { x: 0, z: 110 }, mounted: false }],
      field: f,
    });
    expect(plan.shelter.refuge).toEqual([]);
    expect(plan.fighters.every((d) => d.post === undefined)).toBe(true);
  });

  it('útočník ji obejde bez žebříku a průlomu', () => {
    const b = battle({
      attackers: [attacker(0, { x: 0, z: 60 })],
      defenders: [defender(1, { x: 0, z: -10 }, { atHouseOnly: true, strength: 0.1 })],
    });
    let climbed = false;
    run(b, f, 3000, () => {
      if (fighter(b, 'a:0').climb) climbed = true;
    });
    expect(b.outcome).toBe('attackers');
    expect(climbed).toBe(false);
    expect(b.breaches).toEqual([]);
    expect(b.ladders ?? []).toEqual([]);
  });
});

describe('bitva o hradbu přes šíji', () => {
  function fight(kind: Fortification['kind']): { b: BattleState; f: BattleField } {
    const f = fieldOf(plateau, home(wall(ACROSS, kind)));
    const b = battle({
      attackers: [attacker(0, { x: 0, z: 60 })],
      defenders: [defender(1, { x: 0, z: -10 }, { atHouseOnly: true, strength: 0.1 })],
    });
    return { b, f };
  }

  it('palisádu útočník přeleze po žebříku z lesa a uvnitř zvítězí', () => {
    const { b, f } = fight('palisade');
    const phases = new Set<string>();
    let inside = -1;
    run(b, f, 4000, (t) => {
      const a = fighter(b, 'a:0');
      if (a.climb) phases.add(a.climb.phase);
      if (inside < 0 && a.state === 'fight' && withinWalls(f.forts[0]!, a.pos) && a.pos.z < 18) {
        inside = t;
      }
    });
    expect([...phases]).toEqual(expect.arrayContaining(['make', 'lean', 'up', 'down']));
    expect(b.ladders).toHaveLength(1);
    // vrchol žebříku na čáře hradby
    expect(b.ladders![0]!.top.z).toBeCloseTo(20, 3);
    expect(Math.abs(b.ladders![0]!.top.x)).toBeLessThanOrEqual(36);
    expect(inside).toBeGreaterThan(0);
    expect(b.outcome).toBe('attackers');
  });

  it('škvírou mezi koncem hradby a srázem neprojde – opření je v boji stěna', () => {
    const f = fieldOf(plateau, home(wall(SHORT)));
    expect(f.forts[0]!.open?.enclosure?.seals[0]).toEqual({
      start: expect.objectContaining({ z: 20 }),
      end: expect.objectContaining({ z: 20 }),
    });
    // útočník přímo proti škvíře (x = 34,5), obránce za ní
    const b = battle({
      attackers: [attacker(0, { x: 34.5, z: 60 })],
      defenders: [defender(1, { x: 34.5, z: 0 }, { atHouseOnly: true, strength: 0.1 })],
    });
    let climbed = false;
    let slipped = false;
    run(b, f, 4000, () => {
      const a = fighter(b, 'a:0');
      if (a.climb) climbed = true;
      if (!climbed && b.breaches.length === 0 && a.pos.z < 17) slipped = true;
    });
    expect(slipped).toBe(false);
    expect(climbed || b.breaches.length > 0).toBe(true);
  });

  it('plot přeleze bez žebříku', () => {
    const { b, f } = fight('fence');
    run(b, f, 4000);
    expect(b.ladders ?? []).toEqual([]);
    expect(b.outcome).toBe('attackers');
  });

  it('boj po kouscích přes JSON = boj vcelku', () => {
    const whole = fight('palisade');
    run(whole.b, whole.f, 1500);
    const parts = fight('palisade');
    let b = parts.b;
    for (let t = 1; t <= 1500 && b.outcome === 'ongoing'; t++) {
      battleTick(b, parts.f, tickRandom(7, t, 'battle'));
      if (t % 97 === 0) b = JSON.parse(JSON.stringify(b)) as BattleState;
    }
    expect(JSON.parse(JSON.stringify(b))).toEqual(JSON.parse(JSON.stringify(whole.b)));
  });
});

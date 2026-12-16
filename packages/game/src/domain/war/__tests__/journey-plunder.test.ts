import { describe, expect, it } from 'vitest';
import { houseStock } from '../../village/core/house-stores';
import type { NewVillageEvent } from '../../village/core/inbox';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { CARTS } from '../../village/rules';
import type { Dwelling, Person, VillageState } from '../../village/types';
import type { CampaignMap, CampaignWorld } from '../war-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import { plunderingAt } from '../journey-plunder';
import type { BuildingTarget, JourneyState } from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import { WAR } from '../rules-war';
import { msOfTick } from '../ticks';
import { flat, LAUNCH, SUMMER, world as clock } from './war-fixtures';

// Vyplenění domu (groups.md – řádky 61–64; plán 2026-12-09-house-plunder – Úloha 5; Martin
// 9. 12. 2026: „… 25kg ať si každý nechá u sebe. Co nepoberou, nechají v domě.“): po vyhraném
// nájezdu muž, který dojde k domu, v tom taktu – lidé a vozy u domu naloží ze zásob domu, kolik
// unesou (ves dostane `house-plunder` s odneseným), dům se hned zapálí a shoří se zbytkem (`left`).

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } };
const CELL = { x: 1, y: 0 };
const TARGET_MAP: CampaignMap = { landscape: flat(), obstacles: null, villageIds: ['knezice'] };
const MEADOW: CampaignMap = { landscape: flat(), obstacles: null, villageIds: [] };
const HOUSE: Dwelling = {
  id: 7,
  type: 'polozemnice',
  builtDay: SUMMER - 400,
  condition: 1,
  position: { x: -540, z: 60, rotation: 0 },
};
/** Kousek od středu domu – do `WAR.burn.reachM`. */
const NEAR = { x: -545, z: 58 };
/** Asi 50 m od domu – skupina k němu napřed dojde. */
const FAR = { x: -580, z: 30 };

/** Kněžice: muž a žena bydlí v domě 7, zrno `grainKg` mimo jámy (`seedKg` z něj osivo). */
function knezice(grainKg: number, seedKg = 0): VillageState {
  const people: Person[] = [
    kin({ id: 1, age: 30, sex: 'male', home: 7 }, SUMMER),
    kin({ id: 2, age: 28, sex: 'female', home: 7 }, SUMMER),
  ];
  return village(people, [structuredClone(HOUSE)], {
    lastDay: SUMMER,
    storesKg: grainKg,
    grainPits: [],
    ...(seedKg > 0 ? { reservedSeedKg: seedKg } : {}),
  });
}

function worldOf(target: VillageState): CampaignWorld {
  const lhota = village(
    [1, 2, 3, 4].map((id) => kin({ id, age: 30, sex: 'male' }, SUMMER)),
    undefined,
    { lastDay: SUMMER },
  );
  return {
    clock,
    landscapeOf: (cell) => (cell.x === 1 && cell.y === 0 ? TARGET_MAP : MEADOW),
    villageAt: (id) => (id === 'lhota' ? lhota : id === 'knezice' ? target : null),
    villageGone: (id) => id !== 'lhota' && id !== 'knezice',
    grids: new MarchGridMemo(),
  };
}

const T: BuildingTarget = {
  kind: 'building',
  villageId: 'knezice',
  dwellingId: 7,
  houseId: 'h2',
  cell: CELL,
  pos: { x: -540, z: 60 },
  raided: true,
};

/** Výprava `j1` (muži 1–`men` Lhoty) po vyhraném nájezdu stojí u domu 7 (`at` – jinde). */
function held(men = 4, at = NEAR): JourneyState {
  const s = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: Array.from({ length: men }, (_, i) => ({
        ref: { villageId: 'lhota', personId: i + 1 },
        lord: i === 0,
        strength: 1,
        fight: 50,
        foodKg: 5,
        bornDay: SUMMER - 30 * 365,
      })),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
  for (const g of s.groups) {
    g.cell = { ...CELL };
    g.pos = { ...at };
    g.goal = null;
    g.arrived = true;
  }
  s.parties[0]!.attack = { ...T };
  s.leaderName = 'Bořivoj';
  return s;
}

interface Run {
  state: JourneyState;
  events: NewVillageEvent[];
}

/** `n` taktů po krocích `chunk` taktů (nebo do konce výpravy) ze stavu `from`. */
function run(world: CampaignWorld, from: JourneyState, n: number, chunk = 1): Run {
  let state = from;
  const events: NewVillageEvent[] = [];
  const end = from.tick + n;
  while (state.tick < end && !journeyFinished(state)) {
    const step = stepJourney(state, Math.min(end, state.tick + chunk), [], world);
    expect(step.waiting).toBeNull();
    events.push(...step.villageEvents);
    state = step.state;
  }
  return { state, events };
}

const ofKind = (r: Run, kind: string): NewVillageEvent[] =>
  r.events.filter((e) => e.body.kind === kind);

const NOTHING = { grainKg: 0, legumesKg: 0, meatKg: 0, cheeseKg: 0, wineL: 0 };
const fireOf = (r: Run): unknown[] => ofKind(r, 'building-fire').map((e) => e.body);
const lootOf = (s: JourneyState): number => s.members.reduce((kg, m) => kg + (m.lootKg ?? 0), 0);

describe('vyplenění domu', () => {
  it('muž u domu: naloží, kolik unesou, ves přijde o odnesené, dům hned shoří se zbytkem', () => {
    const v = knezice(300);
    const r = run(worldOf(v), held(4), 1);
    expect(houseStock(v, SUMMER, 7, { withoutSeed: true }).grainKg).toBeCloseTo(300, 9);
    // 4 muži unesou po 25 kg i s jídlem, které nesou (5 kg)
    const loot = lootOf(r.state);
    expect(loot).toBeCloseTo(4 * (WAR.carryKg.man - 5), 9);
    expect(r.state.lootFood?.grainKg).toBeCloseTo(loot, 9);
    expect(ofKind(r, 'house-plunder').map((e) => [e.day, e.body])).toEqual([
      [
        r.state.day + 1,
        {
          kind: 'house-plunder',
          journeyId: 'j1',
          dwellingId: 7,
          food: { ...NOTHING, grainKg: expect.closeTo(loot, 9) },
          leader: 'Bořivoj',
        },
      ],
    ]);
    // co nepobrali, nechali v domě – shoří s ním (ne podíl podle obyvatel znovu)
    expect(fireOf(r)).toEqual([
      {
        kind: 'building-fire',
        journeyId: 'j1',
        dwellingId: 7,
        left: { ...NOTHING, grainKg: expect.closeTo(300 - loot, 9) },
      },
    ]);
    expect(r.state.burns).toMatchObject([
      { villageId: 'knezice', dwellingId: 7, litDay: r.state.day },
    ]);
    expect(r.state.parties[0]!.attack).toBeUndefined();
  });

  it('co z domu týž den odvezlo Odvézt, už nevyplení – ves přijde nejvýš o zásoby domu', () => {
    const v = knezice(60);
    const start = held(4);
    // Odvézt dnes vzalo z domu 50 kg zrna; ves to ještě nezapsala
    const day = Math.max(start.day, SUMMER) + 1;
    start.taken = [{ villageId: 'knezice', day, goods: { grain: 50 } }];
    const r = run(worldOf(v), start, 1);
    const plunder = ofKind(r, 'house-plunder');
    expect(plunder).toHaveLength(1);
    const food = (plunder[0]!.body as { food: typeof NOTHING }).food;
    expect(food.grainKg).toBeCloseTo(10, 9);
    expect(lootOf(r.state)).toBeCloseTo(10, 9);
    expect(fireOf(r)).toEqual([
      { kind: 'building-fire', journeyId: 'j1', dwellingId: 7, left: { ...NOTHING } },
    ]);
    // vyplenění je vzaté jako Odvézt – další odvoz ani zapálení ho znovu nepočítá
    expect(r.state.taken).toEqual([{ villageId: 'knezice', day, goods: { grain: 60 } }]);
  });

  it('osivo a zrno odnesené při útěku neberou – osivo zůstane v domě a shoří', () => {
    const s = held(4);
    s.keptGrain = { knezice: 100 };
    const v = knezice(400, 200);
    const r = run(worldOf(v), s, 1);
    // v domě 400 − 100 odneseného při útěku, z toho 200 osiva – brát smí 100
    expect(houseStock(v, SUMMER, 7, { withoutSeed: true, keptGrainKg: 100 }).grainKg).toBeCloseTo(
      100,
      9,
    );
    expect(lootOf(r.state)).toBeCloseTo(4 * (WAR.carryKg.man - 5), 9);
    expect(fireOf(r)).toEqual([
      expect.objectContaining({ left: { ...NOTHING, grainKg: expect.closeTo(300 - 80, 9) } }),
    ]);
  });

  it('25 kg si každý nechá u sebe, zbytek na vůz s volným místem; malé zásoby odnesou celé', () => {
    const s = held(4);
    s.carts = [{ cartId: 1, kind: 'two-wheel', group: s.groups[0]!.id, foodKg: 0 }];
    const r = run(worldOf(knezice(1000)), s, 1);
    const men = lootOf(r.state);
    expect(men).toBeCloseTo(4 * (WAR.carryKg.man - 5), 9);
    expect(r.state.carts![0]!.lootKg).toBeCloseTo(CARTS.loadKg['two-wheel'], 9);
    const left = 1000 - men - CARTS.loadKg['two-wheel'];
    expect(r.state.lootFood?.grainKg).toBeCloseTo(1000 - left, 9);
    expect(fireOf(r)).toEqual([
      expect.objectContaining({ left: { ...NOTHING, grainKg: expect.closeTo(left, 9) } }),
    ]);
    const small = run(worldOf(knezice(60)), held(4), 1);
    expect(small.state.lootFood?.grainKg).toBeCloseTo(60, 9);
    expect(fireOf(small)).toEqual([
      expect.objectContaining({ left: { ...NOTHING, grainKg: expect.closeTo(0, 9) } }),
    ]);
  });

  it('dům bez zásob: nic neodnesou, žádné house-plunder, shoří prázdný', () => {
    const r = run(worldOf(knezice(0)), held(4), 1);
    expect(fireOf(r)).toEqual([
      { kind: 'building-fire', journeyId: 'j1', dwellingId: 7, left: NOTHING },
    ]);
    expect(ofKind(r, 'house-plunder')).toEqual([]);
    expect(r.state.lootFood).toBeUndefined();
    expect(r.state.parties[0]!.attack).toBeUndefined();
  });

  it('ranění a zajatci neplení ani nenesou; napadená skupina stojí', () => {
    const v = knezice(300);
    const s = held(2);
    s.members[1]!.wounded = true;
    const r = run(worldOf(v), s, 1);
    expect(ofKind(r, 'house-plunder')).toHaveLength(1);
    expect(r.state.members.map((m) => m.lootKg ?? 0)).toEqual([WAR.carryKg.man - 5, 0]);
    // u domu jen raněný a zajatec – nic se neděje
    const weak = held(2);
    weak.members[0]!.wounded = true;
    weak.members[1]!.captive = { captorVillageId: 'lhota' } as NonNullable<
      JourneyState['members'][number]['captive']
    >;
    const w = run(worldOf(v), weak, 1);
    expect(ofKind(w, 'house-plunder')).toEqual([]);
    expect(fireOf(w)).toEqual([]);
    expect(w.state.parties[0]!.attack).toEqual(T);
    // napadená skupina stojí v cizím boji
    const engaged = held(4);
    engaged.parties[0]!.engaged = { journeyId: 'j2', fightId: 1 };
    const e = run(worldOf(v), engaged, 1);
    expect(ofKind(e, 'house-plunder')).toEqual([]);
    expect(fireOf(e)).toEqual([]);
  });

  it('skupina dál od domu k němu napřed dojde; vcelku = po kouscích (1 × 80 = 80 × 1 = 16 × 5)', () => {
    const world = worldOf(knezice(300));
    const from = held(4, FAR);
    const first = run(world, structuredClone(from), 1);
    expect(ofKind(first, 'house-plunder')).toEqual([]);
    const whole = run(world, structuredClone(from), 80, 80);
    expect(ofKind(whole, 'house-plunder')).toHaveLength(1);
    expect(fireOf(whole)).toHaveLength(1);
    for (const chunk of [1, 5]) {
      const r = run(world, structuredClone(from), 80, chunk);
      expect(r.state).toEqual(whole.state);
      expect(r.events).toEqual(whole.events);
    }
  });

  it('dům, který mezitím zanikl – žádné plenění, útok skončí', () => {
    const v = knezice(300);
    v.dwellings = [];
    const r = run(worldOf(v), held(4), 1);
    expect(ofKind(r, 'house-plunder')).toEqual([]);
    expect(fireOf(r)).toEqual([]);
    expect(r.state.lootFood).toBeUndefined();
    expect(r.state.parties[0]!.attack).toBeUndefined();
  });
});

// Pohled – plenění ve scéně (plán 2026-12-09-house-plunder – Úloha 9): hra cesty dovnitř a ven
// nepočítá, scéna do vzplanutí domu (ves dostane `building-fire` druhý den) ukazuje, jak muži hloučku
// chodí ke dveřím a zpět – pohled jí řekne, kde jsou dveře a střed domu.
describe('pohled – muži u dveří vypleněného domu', () => {
  it('hlouček, který dům dnes vyplenil, chodí ke dveřím; druhý den, daleko či bez nosičů – nic', () => {
    const r = run(worldOf(knezice(300)), held(4), 1);
    const g = r.state.groups[0]!;
    const at = plunderingAt(r.state, g);
    expect(at?.house).toEqual(T.pos);
    // dveře – brána obydlí na pozemku, ne střed domu
    expect(at!.door).not.toEqual(T.pos);
    expect(Math.hypot(at!.door.x - T.pos.x, at!.door.z - T.pos.z)).toBeLessThan(30);
    expect(r.state.burns?.[0]?.at).toEqual({ cell: CELL, house: T.pos, door: at!.door });
    expect(plunderingAt({ ...r.state, day: r.state.day + 1 }, g)).toBeNull();
    expect(plunderingAt(r.state, { ...g, pos: FAR })).toBeNull();
    const hurt = structuredClone(r.state);
    for (const m of hurt.members) m.wounded = true;
    expect(plunderingAt(hurt, hurt.groups[0]!)).toBeNull();
  });
});

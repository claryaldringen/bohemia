import { describe, expect, it } from 'vitest';
import type { NewVillageEvent } from '../../village/core/inbox';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type { Dwelling, Person, VillageState } from '../../village/types';
import { quiverOf } from '../arrows';
import { WAR } from '../rules-war';
import { arrowRefusal, shutInFort } from '../battle-fire';
import type { Fortification } from '../../village/fortification/types';
import { inBowRange } from '../journey-arrows';
import type { CampaignMap, CampaignWorld } from '../war-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import type { BuildingTarget, JourneyState } from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import { msOfTick } from '../ticks';
import {
  attacker,
  battle,
  defender,
  field,
  fighter,
  fortOf,
  palisade,
  run,
} from './battle-fixtures';
import { flat, LAUNCH, SUMMER, world as clock } from './war-fixtures';

// Zápalné šípy v boji nájezdu – dům za hradbou (groups.md – řádky 59, 60, 62; Útok na dům –
// rozhodnutí plánu 9; plán 2026-12-09-house-plunder – Úloha 8): dům uvnitř opevnění bez otvoru
// (zavřené brány, žádný průlom) zapálí střelci skupiny už během boje – jdou na místo střelby, na lidi
// mezitím nestřílí; dům chytne hned, jak první z nich stojí v dostřelu.

describe('dům za hradbou', () => {
  it('shutInFort: uvnitř palisády bez otvoru ano; otevřená brána, venku nebo bez hradby ne', () => {
    const b = battle({ attackers: [attacker(0, { x: 200, z: 0 })], defenders: [] });
    expect(shutInFort(field([palisade(true)]), b, { x: 0, z: 0 })).toBe(false);
    // brána zavřená ve stavu vsi platí hned, ještě před prvním taktem
    const shut = field([palisade(true, true)]);
    expect(shutInFort(shut, b, { x: 0, z: 0 })).toBe(true);
    expect(shutInFort(shut, b, { x: 200, z: 0 })).toBe(false);
    expect(shutInFort(field([palisade(false)]), b, { x: 0, z: 0 })).toBe(true);
    expect(shutInFort(field([]), b, { x: 0, z: 0 })).toBe(false);
  });

  it('důvod u kurzoru bez střelce: dům uvnitř hradby a vůdce venku – za hradbou, jinak za vodou', () => {
    const forts = field([palisade(false)]).forts;
    expect(arrowRefusal(forts, { x: 200, z: 0 }, { x: 0, z: 0 })).toBe(
      'Dům je za hradbou a nikdo nemá luk.',
    );
    expect(arrowRefusal(forts, { x: 2, z: 0 }, { x: 0, z: 0 })).toBe(
      'Dům je za vodou a nikdo nemá luk.',
    );
    expect(arrowRefusal([], { x: 200, z: 0 }, { x: 0, z: 0 })).toBe(
      'Dům je za vodou a nikdo nemá luk.',
    );
    // luky ve výběru jsou, šípy ne (archery.md – Rozhodnutí plánu 16)
    expect(arrowRefusal(forts, { x: 200, z: 0 }, { x: 0, z: 0 }, 'Dům', 'šípy')).toBe(
      'Dům je za hradbou a nikdo nemá šípy.',
    );
  });

  it('střelec s cílem dům jde na místo střelby a na lidi nestřílí; bez cíle střílí', () => {
    const f = field([]);
    const open = (): ReturnType<typeof battle> =>
      battle({
        attackers: [attacker(0, { x: 100, z: 0 }, { line: true })],
        defenders: [defender(1, { x: 50, z: 0 })],
      });
    const b = open();
    const archer = fighter(b, 'a:0');
    archer.fireAt = { dwellingId: 7, pos: { x: 160, z: 0 } };
    run(b, f, 200, () => expect(archer.aim).toBeNull());
    expect(fighter(b, 'd:1').hits).toBeUndefined();
    expect(archer.pos.x).toBeGreaterThan(150);
    const free = open();
    run(free, f, 200);
    expect(fighter(free, 'd:1').hits ?? 0).toBeGreaterThan(0);
  });
});

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } };
const CELL = { x: 1, y: 0 };
const TARGET_MAP: CampaignMap = { landscape: flat(), obstacles: null, villageIds: ['knezice'] };
const MEADOW: CampaignMap = { landscape: flat(), obstacles: null, villageIds: [] };
const HOUSE: Dwelling = {
  id: 7,
  type: 'polozemnice',
  builtDay: SUMMER - 400,
  condition: 1,
  position: { x: 0, z: 0, rotation: 0 },
};

/** Kněžice za hradbou `fort` (výchozí palisáda bez brány): čtyři muži a žena v domě 7 uprostřed, zrno v domě. */
function knezice(fort: Fortification = palisade(false)): VillageState {
  const people: Person[] = [
    ...[1, 3, 4, 5].map((id) => kin({ id, age: 30, sex: 'male', home: 7 }, SUMMER)),
    kin({ id: 2, age: 28, sex: 'female', home: 7 }, SUMMER),
  ];
  return village(people, [structuredClone(HOUSE)], {
    lastDay: SUMMER,
    storesKg: 500,
    grainPits: [],
    fortifications: [fort],
  });
}

/** Lhota: muži 1–3, `line` – muži rodu (luk mají jen oni); Kněžice za hradbou `fort`. */
function worldOf(line: readonly number[], fort?: Fortification): CampaignWorld {
  const people = [1, 2, 3].map((id) => {
    const p = kin({ id, age: 30, sex: 'male' }, SUMMER);
    if (line.includes(id)) p.line = true;
    return p;
  });
  const lhota = village(people, undefined, { lastDay: SUMMER });
  const target = knezice(fort);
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
  name: 'Kněžice',
  dwellingId: 7,
  houseId: 'h2',
  cell: CELL,
  pos: { x: 0, z: 0 },
};

/** Výprava `j1` (muži 1–3 Lhoty) ≈ 150 m od palisády s cílem Útoku dům 7 za ní. */
function journey(line: readonly number[]): JourneyState {
  const s = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: [1, 2, 3].map((id) => ({
        ref: { villageId: 'lhota', personId: id },
        lord: id === 1,
        strength: 1,
        fight: 50,
        foodKg: 5,
        bornDay: SUMMER - 30 * 365,
        ...(line.includes(id) ? { line: true as const } : {}),
      })),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
  for (const g of s.groups) {
    g.cell = { ...CELL };
    g.pos = { x: -180, z: 0 };
    g.goal = null;
    g.arrived = true;
  }
  s.parties[0]!.attack = { ...T };
  return s;
}

interface Fired {
  state: JourneyState;
  events: NewVillageEvent[];
  /** Běžel nájezd v taktu, kdy dům chytl? */
  inBattle: boolean;
}

/** Po krocích `chunk` taktů, dokud dům nechytne (nejvýš `max` taktů). */
function untilFire(line: readonly number[], max: number, chunk = 1): Fired {
  const world = worldOf(line);
  let state = journey(line);
  const events: NewVillageEvent[] = [];
  const end = state.tick + max;
  let inBattle = false;
  while (state.tick < end && state.burns === undefined && !journeyFinished(state)) {
    const step = stepJourney(state, Math.min(end, state.tick + chunk), [], world);
    expect(step.waiting).toBeNull();
    events.push(...step.villageEvents);
    state = step.state;
    inBattle = state.raids?.[0]?.battle?.outcome === 'ongoing';
  }
  return { state, events, inBattle };
}

const fires = (r: Fired): NewVillageEvent[] =>
  r.events.filter((e) => e.body.kind === 'building-fire');

describe('zápalné šípy v boji nájezdu', () => {
  it('dům za palisádou bez brány zapálí střelec skupiny ještě v boji – se zásobami', () => {
    const r = untilFire([1], 3000);
    expect(r.inBattle).toBe(true);
    expect(r.state.burns).toEqual([
      {
        villageId: 'knezice',
        dwellingId: 7,
        litDay: r.state.day,
        arrows: true,
        at: { cell: CELL, house: { x: 0, z: 0 } },
      },
    ]);
    const [fire] = fires(r);
    expect(fire?.body).toMatchObject({ kind: 'building-fire', journeyId: 'j1', dwellingId: 7 });
    expect(fire?.body.kind === 'building-fire' && fire.body.left!.grainKg).toBeGreaterThan(0);
    expect(r.events.filter((e) => e.body.kind === 'house-plunder')).toEqual([]);
    // střelcům cíl zmizí – zpět do boje
    expect(r.state.raids![0]!.battle!.fighters.some((f) => f.fireAt)).toBe(false);
  });

  it('zapálení stojí střelce jeden šíp (archery.md – Pravidla 1.2)', () => {
    const world = worldOf([1]);
    let state = journey([1]);
    // boj se může otevřít v témže taktu – střelec do něj jde s plným toulcem
    let before: number = WAR.archery.quiver;
    for (let i = 0; i < 3000 && state.burns === undefined && !journeyFinished(state); i++) {
      const b = state.raids?.[0]?.battle;
      const f = b?.fighters.find((x) => x.side === 'attack' && x.bow);
      before = f ? quiverOf(f) : WAR.archery.quiver;
      state = stepJourney(state, state.tick + 1, [], world).state;
    }
    expect(state.burns).toHaveLength(1);
    const f = state.raids![0]!.battle!.fighters.find((x) => x.side === 'attack' && x.bow)!;
    expect(quiverOf(f)).toBe(before - 1);
  });

  it('od 1. taktu boje: jediný šíp vojvody jde do domu, ne do obránce na ochozu', () => {
    const world = worldOf([1], fortOf('walkway'));
    let state = journey([1]);
    state.members[0]!.quiver = 1;
    for (let i = 0; i < 3000 && !state.raids?.[0]?.battle && !journeyFinished(state); i++) {
      state = stepJourney(state, state.tick + 1, [], world).state;
    }
    const b = state.raids![0]!.battle!;
    expect(b.ticks).toBe(1);
    const lord = fighter(b, 'a:0');
    const guards = b.fighters.filter((f) => f.side === 'defend');
    // dům i obránce na ochozu (3–60 m) má vojvoda v dostřelu – bez cíle dům by střílel na lidi
    expect(inBowRange(lord.pos, T.pos)).toBe(true);
    expect(guards.some((f) => inBowRange(lord.pos, f.pos))).toBe(true);
    expect(state.burns).toEqual([expect.objectContaining({ dwellingId: 7, arrows: true })]);
    expect(quiverOf(lord)).toBe(0);
    expect(guards.every((f) => f.hits === undefined)).toBe(true);
  });

  it('bez muže rodu v boji nikdo na dům nestřílí', () => {
    const r = untilFire([], 600);
    expect(fires(r)).toEqual([]);
    expect(r.state.raids?.[0]?.battle?.fighters.some((f) => f.fireAt) ?? false).toBe(false);
  });

  it('vcelku = po kouscích: týž takt zapálení (po 1 a po 7 taktech)', () => {
    const one = untilFire([1], 3000, 1);
    const seven = untilFire([1], 3000, 7);
    expect(fires(seven)).toEqual(fires(one));
    expect(seven.state.burns).toEqual(one.state.burns);
  });
});

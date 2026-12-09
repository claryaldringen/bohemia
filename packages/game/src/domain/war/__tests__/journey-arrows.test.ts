import { describe, expect, it } from 'vitest';
import type { StreamPoint } from '../../landscape';
import { houseStock } from '../../village/core/house-stores';
import type { NewVillageEvent } from '../../village/core/inbox';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type { Dwelling, DwellingType, Person, VillageState } from '../../village/types';
import type { CampaignMap, CampaignWorld } from '../campaign-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import { arrowsAt, arrowSpot } from '../journey-arrows';
import { houseReachable } from '../journey-plunder';
import type { BuildingTarget, JourneyState } from '../journey-types';
import { marchGrid, MarchGridMemo } from '../march-grid';
import { dist2 } from '../orders';
import { WAR } from '../rules-war';
import { msOfTick } from '../ticks';
import { flat, LAUNCH, SUMMER, world as clock } from './campaign-fixtures';

// Zápalné šípy – dům za vodou (groups.md – řádky 59, 60, 62, Útok na dům – rozhodnutí plánu 9;
// plán 2026-12-09-house-plunder – Úloha 7): k domu, ke kterému muži po vyhraném nájezdu nedojdou,
// jdou hloučky se střelci (muži rodu, živí, nezranění, ne zajatci) na místo, odkud dům dostřelí
// (`WAR.combat.bowMinM`–`bowMaxM`); doškový dům chytne hned, jak první střelec stojí v dostřelu.
// Šípy nic nevynesou – dům shoří i se zásobami. Bez střelce útok skončí.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 880, z: 0 } };
const CELL = { x: 1, y: 0 };

/** Řeka kostry od jihu k severu ve sloupci políček 30 (svět x ≈ −502,5 m), 30 m široká, bez brodu. */
function river(): StreamPoint[] {
  return Array.from({ length: 128 }, (_, k) => ({
    x: 30,
    y: 127 - k,
    halfWidthLeft: 1,
    halfWidthRight: 1,
    level: 5 - k / 127,
    shallow: false,
    bankLeft: 0,
    bankRight: 0,
  }));
}

const RIVER_MAP: CampaignMap = {
  landscape: { ...flat(), rivers: [river()] },
  obstacles: null,
  villageIds: ['knezice'],
};
const MEADOW: CampaignMap = { landscape: flat(), obstacles: null, villageIds: [] };
/** Dům na západním břehu, ≈ 20 m od vody (řeka x ≈ −521 až −487 m). */
const HOUSE_POS = { x: -540, z: 60 };
/** Výprava na východním břehu ≈ 100 m od domu – dům je za vodou. */
const EAST = { x: -440, z: 40 };

function house(type: DwellingType): Dwelling {
  return {
    id: 7,
    type,
    builtDay: SUMMER - 400,
    condition: 1,
    position: { ...HOUSE_POS, rotation: 0 },
  };
}

/** Kněžice: muž a žena bydlí v domě 7 (`type`), zrno `grainKg` mimo jámy, z něj `seedKg` osivo. */
function knezice(grainKg: number, type: DwellingType = 'polozemnice', seedKg = 0): VillageState {
  const people: Person[] = [
    kin({ id: 1, age: 30, sex: 'male', home: 7 }, SUMMER),
    kin({ id: 2, age: 28, sex: 'female', home: 7 }, SUMMER),
  ];
  return village(people, [house(type)], {
    lastDay: SUMMER,
    storesKg: grainKg,
    grainPits: [],
    ...(seedKg > 0 ? { reservedSeedKg: seedKg } : {}),
  });
}

function worldOf(target: VillageState): CampaignWorld {
  const lhota = village(
    [1, 2, 3].map((id) => kin({ id, age: 30, sex: 'male' }, SUMMER)),
    undefined,
    { lastDay: SUMMER },
  );
  return {
    clock,
    landscapeOf: (cell) => (cell.x === 1 && cell.y === 0 ? RIVER_MAP : MEADOW),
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
  pos: { ...HOUSE_POS },
  raided: true,
};

/**
 * Výprava `j1` (muži 1–3 Lhoty, `line` – muži rodu) po vyhraném nájezdu stojí na východním břehu
 * s cílem dům 7 za řekou.
 */
function held(line: readonly number[] = [1]): JourneyState {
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
    g.pos = { ...EAST };
    g.goal = null;
    g.arrived = true;
  }
  s.parties[0]!.attack = { ...T };
  return s;
}

interface Run {
  state: JourneyState;
  events: NewVillageEvent[];
  /** Takt, ve kterém přišla událost `building-fire` (−1 – nepřišla). */
  firedTick: number;
}

/** `n` taktů po krocích `chunk` taktů (nebo do konce výpravy) ze stavu `from`. */
function run(world: CampaignWorld, from: JourneyState, n: number, chunk = 1): Run {
  let state = from;
  const events: NewVillageEvent[] = [];
  let firedTick = -1;
  const end = from.tick + n;
  while (state.tick < end && !journeyFinished(state)) {
    const step = stepJourney(state, Math.min(end, state.tick + chunk), [], world);
    expect(step.waiting).toBeNull();
    if (firedTick < 0 && step.villageEvents.some((e) => e.body.kind === 'building-fire')) {
      firedTick = step.state.tick;
    }
    events.push(...step.villageEvents);
    state = step.state;
  }
  return { state, events, firedTick };
}

const ofKind = (r: Run, kind: string): NewVillageEvent[] =>
  r.events.filter((e) => e.body.kind === kind);
const lootOf = (s: JourneyState): number => s.members.reduce((kg, m) => kg + (m.lootKg ?? 0), 0);
const distTo = (p: { x: number; z: number }): number => Math.sqrt(dist2(p, HOUSE_POS));

describe('zápalné šípy – dům za vodou', () => {
  it('místo střelby: v dostřelu, na břehu, kam muži dojdou; dům sám nedostupný', () => {
    const grid = marchGrid(RIVER_MAP.landscape, null, null);
    expect(houseReachable(grid, EAST, HOUSE_POS)).toBe(false);
    const spot = arrowSpot(grid, EAST, HOUSE_POS)!;
    expect(spot).not.toBeNull();
    expect(distTo(spot)).toBeGreaterThanOrEqual(WAR.combat.bowMinM);
    expect(distTo(spot)).toBeLessThanOrEqual(WAR.combat.bowMaxM);
    expect(houseReachable(grid, EAST, spot)).toBe(true);
    expect(spot.x).toBeGreaterThan(EAST.x - 60);
    // dům 200 m za řekou – odnikud z východního břehu nedostřelí
    expect(arrowSpot(grid, EAST, { x: -700, z: 60 })).toBeNull();
    // z vlastního břehu: místo v pásmu, nejblíž skupině (stojí-li v dostřelu, zůstane tam)
    const west = { x: -580, z: 60 };
    expect(dist2(arrowSpot(grid, west, HOUSE_POS)!, west)).toBeLessThanOrEqual(
      WAR.march.cellM ** 2,
    );
  });

  it('hloučky se střelcem jdou na místo střelby; první střelec v dostřelu dům hned zapálí', () => {
    const v = knezice(300, 'polozemnice', 40);
    const r = run(worldOf(v), held(), 400);
    expect(r.firedTick).toBeGreaterThan(0);
    const g = r.state.groups[0]!;
    expect(g.pos.x).toBeLessThan(EAST.x - 20);
    expect(distTo(g.pos)).toBeLessThanOrEqual(WAR.combat.bowMaxM + 1e-9);
    expect(g.pos.x).toBeGreaterThan(-487);
    // šípy nic nevynesou – dům shoří i se zásobami (s osivem)
    expect(ofKind(r, 'house-plunder')).toEqual([]);
    expect(lootOf(r.state)).toBe(0);
    const stock = houseStock(v, r.state.day, 7);
    expect(stock.grainKg).toBeCloseTo(300, 9);
    expect(ofKind(r, 'building-fire').map((e) => e.body)).toEqual([
      { kind: 'building-fire', journeyId: 'j1', dwellingId: 7, left: stock },
    ]);
    expect(r.state.burns).toEqual([
      {
        villageId: 'knezice',
        dwellingId: 7,
        litDay: expect.any(Number),
        arrows: true,
        at: { cell: CELL, house: HOUSE_POS },
      },
    ]);
    expect(r.state.parties[0]!.attack).toBeUndefined();
    // pohled (Úloha 9): střelci hloučku střílí na dům, dokud dům nevzplane (druhý den)
    const today = { ...r.state, day: r.state.burns![0]!.litDay! };
    expect(arrowsAt(today, g)).toEqual({ house: HOUSE_POS, archers: 1 });
    expect(arrowsAt({ ...today, day: today.day + 1 }, g)).toBeNull();
    expect(arrowsAt(today, { ...g, pos: EAST })).toBeNull();
  });

  it('srub i dvorec mají došky – šípy je zapálí stejně', () => {
    for (const type of ['srub', 'dvorec'] as const) {
      const r = run(worldOf(knezice(100, type)), held(), 400);
      expect(ofKind(r, 'building-fire')).toHaveLength(1);
    }
  });

  it('bez střelce útok skončí – vesničan luk nemá, raněný muž rodu nestřílí', () => {
    const r = run(worldOf(knezice(100)), held([]), 40);
    expect(ofKind(r, 'building-fire')).toEqual([]);
    expect(r.state.parties[0]!.attack).toBeUndefined();
    expect(r.state.burns).toBeUndefined();

    const s = held([1]);
    s.members.find((m) => m.ref.personId === 1)!.wounded = true;
    const w = run(worldOf(knezice(100)), s, 40);
    expect(ofKind(w, 'building-fire')).toEqual([]);
    expect(w.state.parties[0]!.attack).toBeUndefined();
  });

  it('vcelku = po kouscích: týž takt zapálení (1 × 400 = 400 × 1 = 80 × 5)', () => {
    const whole = run(worldOf(knezice(200)), held(), 400, 400);
    const ticks = run(worldOf(knezice(200)), held(), 400, 1);
    const fives = run(worldOf(knezice(200)), held(), 400, 5);
    expect(ofKind(whole, 'building-fire')).toHaveLength(1);
    expect(ticks.events).toEqual(whole.events);
    expect(fives.events).toEqual(whole.events);
    expect(ticks.state.burns).toEqual(whole.state.burns);
  });
});

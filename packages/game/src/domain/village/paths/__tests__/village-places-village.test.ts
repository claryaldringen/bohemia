import { describe, expect, it } from 'vitest';
import { length2, obstaclesOf } from '../../../landscape';
import { advanceVillage } from '../../core/simulate';
import { standingBuildingKeys } from '../building-entrances';
import { lastLegMap } from '../last-legs';
import { cellX, cellZ, roadMask } from '../network-grid';
import { roadFullCondition } from '../road-condition';
import { emptyRoads } from '../roads-form';
import { PATH_WATER_SPOT } from '../terrain';
import { settleVillageRoads, villageWalkNet } from '../village';
import { doorWalkOf } from '../walk-net';
import { placesDay, withVillagePlaces } from '../village-places';
import type { Road, RoadPoint, VillageState, Workshop } from '../../types';
import { Y1, json, village } from '../../__tests__/abandonment-fixtures';
import { LANDSCAPE } from '../../__tests__/paths-fixtures';

// Místo pro vodu, lesní místo, rudiště a hliniště jsou stavby s cestou (building-paths.md –
// Rozhodnutí Martina, 5. 12. 2026: „Místo u vody, kde se nabírá voda na pití také můžeme považovat
// za stavbu i když není vidět“, „ano, jedno místo“, lesní místo „ano“, hliniště „ano“). Krajina
// testu: potok z ∈ (75, 90), les pro x < −90.

const LAYER = obstaclesOf(LANDSCAPE);
const START = Y1 - 30;

/** Vyšlapaná cesta po bodech. */
function road(id: number, points: RoadPoint[], keys: { to?: string; from?: string } = {}): Road {
  return {
    id,
    points,
    bornDay: START - 365,
    grade: 'trodden',
    traffic: [0],
    spots: [],
    ...keys,
  };
}

/** Ves čtyř obydlí s cestami `roads` (sčet cest k `START`). */
function withRoads(...roads: Road[]): VillageState {
  const s = village(START);
  s.roads = {
    ...emptyRoads(START),
    roads,
    nextId: Math.max(0, ...roads.map((r) => r.id)) + 1,
    settledDay: START,
  };
  return s;
}

/** Kmen z = 40 od x = `west` do 80 (id 1). */
const trunk = (west = -80): Road =>
  road(1, [
    { x: west, z: 40 },
    { x: 80, z: 40 },
  ]);

const roadTo = (s: VillageState, key: string): Road | undefined =>
  s.roads!.roads.find((r) => r.to === key || r.from === key);

const dist = (a: RoadPoint, b: RoadPoint): number => length2(a.x - b.x, a.z - b.z);

/** Plná cesta – stav kusů chybí nebo je plný. */
const full = (r: Road): boolean =>
  r.condition === undefined || r.condition.every((p) => p.c >= roadFullCondition(r));

/** Kovářská dílna obydlí 2 s rudištěm v bodě `at` vybraným dne `day`. */
function smithAt(s: VillageState, at: RoadPoint, day: number): Workshop {
  const workshop = {
    craft: 'smith',
    felling: null,
    fuelKg: 0,
    activity: 'producing',
    oreSite: { x: at.x, z: at.z, minedKg: 10, day, walkM: 40 },
  } as unknown as Workshop;
  s.dwellings.find((d) => d.id === 2)!.workshop = workshop;
  return workshop;
}

describe('placesDay – místo pro vodu a lesní místo', () => {
  it('místo pro vodu se založí u vody nejbližší vsi a vede k němu cesta s to', () => {
    const s = withRoads(trunk());
    const net = villageWalkNet(s, START, LANDSCAPE, LAYER, false)!;
    const before = lastLegMap(net.grid, roadMask(net.grid, s.roads!.roads)!);
    // chůze od dveří k suchým břehům – před založením místa (nová cesta mění síť)
    const g = net.grid;
    const walk = doorWalkOf(net);
    let best = Infinity;
    let at = -1;
    for (let c = 0; c < g.width * g.height; c++) {
      if (!(g.flags[c]! & PATH_WATER_SPOT) || g.village[c] || before.cost[c] === Infinity) continue;
      const w = walk(c);
      if (w < best || (w === best && before.cost[c]! < before.cost[at]!)) {
        best = w;
        at = c;
      }
    }
    placesDay(s, START, LANDSCAPE, LAYER);
    const water = s.places!.find((p) => p.kind === 'water')!;
    expect(water).toBeDefined();
    expect(water.day).toBe(START);
    // u vody nejbližší vsi – žádný suchý břeh nemá kratší chůzi od dveří po síti a posledním
    // kusem (při shodě kratší poslední kus, pak nižší index)
    expect(dist(water, { x: cellX(g, at), z: cellZ(g, at) })).toBeLessThan(0.01);
    // nad vsí, ne u konce kmene
    expect(Math.abs(water.x)).toBeLessThan(10);
    const made = roadTo(s, `water:${water.id}`)!;
    expect(made.to).toBe(`water:${water.id}`);
    expect(dist(made.points[0]!, water)).toBeLessThan(0.01);
    expect(full(made)).toBe(true);
    expect(standingBuildingKeys(s).has(`water:${water.id}`)).toBe(true);
    // lesní místo s cestou taky
    const forest = s.places!.find((p) => p.kind === 'forest')!;
    expect(roadTo(s, `forest:${forest.id}`)).toBeDefined();
    expect(s.placesKey).toBeDefined();
  });

  it('místo pro vodu se nehýbe a týž otisk nic nehledá', () => {
    const s = withRoads(trunk());
    placesDay(s, START, LANDSCAPE, LAYER);
    const after = json(s);
    placesDay(s, START + 1, LANDSCAPE, LAYER);
    expect(json(s)).toEqual(after);
    // jiný otisk mapy – místo pro vodu zůstane, i když by jinde byla voda blíž
    s.walkLayoutKey = 'jiný';
    const water = s.places!.find((p) => p.kind === 'water')!;
    water.x += 30;
    placesDay(s, START + 2, LANDSCAPE, LAYER);
    expect(s.places!.find((p) => p.kind === 'water')).toEqual(water);
  });

  it('lesní místo u okraje lesa nejblíž domům – ne u vzdáleného konce cesty podél lesa', () => {
    // cesta podél okraje lesa od západního konce kmene na jih (x = −80, z 40 → −140): okraj lesa
    // je u ní všude stejně blízko síti, domům je nejblíž u kmene (chůze od dveří po síti)
    const s = withRoads(
      trunk(),
      road(2, [
        { x: -80, z: 40 },
        { x: -80, z: -140 },
      ]),
    );
    placesDay(s, START, LANDSCAPE, LAYER);
    const forest = s.places!.find((p) => p.kind === 'forest')!;
    expect(forest.x).toBeLessThan(-80);
    expect(Math.abs(forest.z - 40)).toBeLessThan(15);
  });

  it('ves bez stojící stavby místa nezakládá', () => {
    const s = withRoads(trunk());
    s.dwellings = [];
    placesDay(s, START, LANDSCAPE, LAYER);
    expect(s.places).toBeUndefined();
  });

  it('lesní místo – malé ustoupení lesa místo neposune', () => {
    // kmen od x = −20; lesní místo stálo 30 m od dnešního okraje lesa (x ≈ −90) s vlastní cestou
    const s = withRoads(
      trunk(-20),
      road(
        2,
        [
          { x: -60, z: 40 },
          { x: -20, z: 40 },
        ],
        { to: 'forest:1' },
      ),
    );
    s.places = [{ id: 1, kind: 'forest', x: -60, z: 40, day: START - 400 }];
    placesDay(s, START, LANDSCAPE, LAYER);
    expect(s.places.find((p) => p.kind === 'forest')).toEqual(s.places[0]);
    expect(s.places.filter((p) => p.kind === 'forest')).toHaveLength(1);
  });

  it('les ustoupil o 80 m – nové místo, nová odbočka, stará zarůstá', () => {
    // lesní místo stálo u okraje, který les opustil (x = 60), dnes je okraj u x ≈ −90
    const s = withRoads(
      trunk(-20),
      road(
        2,
        [
          { x: 60, z: 0 },
          { x: 60, z: 40 },
        ],
        { to: 'forest:1' },
      ),
    );
    s.places = [{ id: 1, kind: 'forest', x: 60, z: 0, day: START - 400 }];
    placesDay(s, START, LANDSCAPE, LAYER);
    const forest = s.places.filter((p) => p.kind === 'forest');
    expect(forest).toHaveLength(1);
    expect(forest[0]!.id).not.toBe(1);
    expect(forest[0]!.x).toBeLessThan(-80);
    const made = roadTo(s, `forest:${forest[0]!.id}`)!;
    expect(made).toBeDefined();
    // stará odbočka bez stavby zarůstá, nová drží
    settleVillageRoads(s, START + 400, LANDSCAPE);
    const old = s.roads!.roads.find((r) => r.to === 'forest:1')!;
    expect(full(old)).toBe(false);
    expect(full(roadTo(s, `forest:${forest[0]!.id}`)!)).toBe(true);
  });

  it('rudiště dostane cestu prvním dnem kopání a po vyčerpání zarůstá', () => {
    const s = withRoads(trunk());
    placesDay(s, START, LANDSCAPE, LAYER);
    const site = { x: 30, z: 72 };
    const workshop = smithAt(s, site, START + 1);
    placesDay(s, START + 1, LANDSCAPE, LAYER);
    const key = `ore:2@${START + 1}`;
    const made = roadTo(s, key)!;
    expect(made.to).toBe(key);
    expect(dist(made.points[0]!, site)).toBeLessThan(0.01);
    expect(standingBuildingKeys(s).has(key)).toBe(true);
    // ložisko vyčerpané – klíč zmizí a odbočka zarůstá
    (workshop.oreSitesUsed ??= []).push(site);
    workshop.oreSite = undefined;
    expect(standingBuildingKeys(s).has(key)).toBe(false);
    settleVillageRoads(s, START + 400, LANDSCAPE);
    expect(full(s.roads!.roads.find((r) => r.to === key)!)).toBe(false);
  });

  it('hliniště hrnčíře je stavba s cestou jako rudiště', () => {
    const s = withRoads(trunk());
    placesDay(s, START, LANDSCAPE, LAYER);
    const workshop = smithAt(s, { x: 30, z: 72 }, START + 1);
    workshop.craft = 'potter';
    workshop.claySite = workshop.oreSite!;
    delete workshop.oreSite;
    placesDay(s, START + 1, LANDSCAPE, LAYER);
    expect(roadTo(s, `clay:2@${START + 1}`)).toBeDefined();
  });
});

describe('withVillagePlaces – převod starších vsí', () => {
  it('převod – cesta k vodě dostane klíč místa a nezarůstá', () => {
    // stará cesta od kmene k vodě (konec u suchého břehu z ≈ 72)
    const s = withRoads(
      trunk(),
      road(2, [
        { x: -30, z: 40 },
        { x: -30, z: 72 },
      ]),
    );
    const input = json(s);
    const next = withVillagePlaces(s, LANDSCAPE, LAYER);
    expect(json(s)).toEqual(input);
    const water = next.places!.find((p) => p.kind === 'water')!;
    expect(dist(water, { x: -30, z: 72 })).toBeLessThan(7.5);
    const kept = next.roads!.roads.find((r) => r.id === 2)!;
    // místo na konci osy – klíč konce (`from`, kus u místa si ho nechá i po rozdělení)
    expect(kept.from).toBe(`water:${water.id}`);
    // lesní místo bez cesty – převod cestu nedostaví
    const forest = next.places!.find((p) => p.kind === 'forest')!;
    expect(roadTo(next, `forest:${forest.id}`)).toBeUndefined();
    expect(next.roads!.roads).toHaveLength(2);
    const settled = json(next);
    settleVillageRoads(settled, START + 400, LANDSCAPE);
    expect(full(settled.roads!.roads.find((r) => r.id === 2)!)).toBe(true);
  });

  it('převod – lesní místo na konci cesty nejblíž domům, ne na vzdáleném konci cesty podél lesa', () => {
    // dvě cesty končí u okraje lesa (x ≈ −90): vzdálená podél lesa na jihu (id 1, začátek
    // z = −140) a kmen (id 2, začátek u lesa z = 40) – lesní místo na konci kmene
    const s = withRoads(
      road(1, [
        { x: -87, z: -140 },
        { x: -87, z: 40 },
      ]),
      road(2, [
        { x: -87, z: 40 },
        { x: 80, z: 40 },
      ]),
    );
    const next = withVillagePlaces(s, LANDSCAPE, LAYER);
    const forest = next.places!.find((p) => p.kind === 'forest')!;
    expect(dist(forest, { x: -87, z: 40 })).toBeLessThan(0.01);
    expect(roadTo(next, `forest:${forest.id}`)).toBeDefined();
  });

  it('převod – cesta k rudišti dostane jeho klíč', () => {
    const s = withRoads(
      trunk(),
      road(2, [
        { x: 30, z: 72 },
        { x: 30, z: 40 },
      ]),
    );
    smithAt(s, { x: 31, z: 74 }, START - 50);
    const next = withVillagePlaces(s, LANDSCAPE, LAYER);
    expect(next.roads!.roads.find((r) => r.id === 2)!.to).toBe(`ore:2@${START - 50}`);
  });

  it('převod je idempotentní', () => {
    const s = withRoads(trunk());
    const next = withVillagePlaces(s, LANDSCAPE, LAYER);
    expect(next.places).toBeDefined();
    expect(withVillagePlaces(next, LANDSCAPE, LAYER)).toBe(next);
    // ves bez stojící stavby – týž objekt
    const empty = withRoads(trunk());
    empty.dwellings = [];
    expect(withVillagePlaces(empty, LANDSCAPE, LAYER)).toBe(empty);
  });
});

describe('místa v simulaci', () => {
  it('místa a cesty vcelku i po kouscích', () => {
    const start = withRoads(trunk());
    const end = START + 60;
    const whole = advanceVillage(json(start), end, LAYER, LANDSCAPE);
    expect(whole.places!.map((p) => p.kind).sort()).toEqual(['forest', 'water']);
    let chunked = json(start);
    while (chunked.lastDay < end) {
      chunked = json(advanceVillage(chunked, Math.min(end, chunked.lastDay + 7), LAYER, LANDSCAPE));
    }
    expect(chunked.places).toEqual(json(whole).places);
    expect(chunked.roads).toEqual(json(whole).roads);
  }, 120_000);
});

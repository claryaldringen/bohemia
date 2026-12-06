import { describe, expect, it } from 'vitest';
import { obstaclesOf } from '../../../landscape';
import { foundField } from '../../core/actions';
import { advanceVillage } from '../../core/simulate';
import { squareCenter } from '../../placement/square-grid';
import { ENTRANCE_REACH_M } from '../network-types';
import { cellX, cellZ, cellsAround, squareCellsOf } from '../network-grid';
import { lastLegOf } from '../last-legs';
import { walkAt } from '../network-walk';
import { emptyRoads } from '../roads-form';
import { placesDay } from '../village-places';
import { pathVillageOf, refreshWalkDistances, villageWalkNet, walkDistancesTo } from '../village';
import { groundWalkLength } from '../walking';
import { doorsTo } from '../walk-net';
import type { Road, RoadPoint, TileCell, VillageState } from '../../types';
import { Y1, json, village } from '../../__tests__/abandonment-fixtures';
import { LANDSCAPE } from '../../__tests__/paths-fixtures';

// Vzdálenosti práce po síti cest (building-paths.md – Chůze po síti, pravidla 6 a 7; Úloha 11
// plánu): od dveří po síti cest k napojení cíle, posledním kusem k jeho vstupní buňce a rovně po
// poli ke středu dílu. Dům bez cesty jde od dveří posledním kusem k nejbližší cestě (Otázka 8);
// chůze se přepočítá hned, jakmile se změní stavby, pole nebo cesty (Otázka 9 – Martin: „ano,
// hned“). Krajina testu: louka 300 × 300 m se středem v počátku (políčka po 15 m), potok
// z ∈ (75, 90), les pro x < −90; čtyři zemnice kolem počátku, kmen cesty z = 40.

const LAYER = obstaclesOf(LANDSCAPE);
const START = Y1 - 30;

/** Vyšlapaná cesta po bodech. */
function road(id: number, points: RoadPoint[]): Road {
  return { id, points, bornDay: START - 365, grade: 'trodden', traffic: [0], spots: [] };
}

/** Kmen z = 40 od x = −80 do 80 (id 1). */
const trunk = (): Road =>
  road(1, [
    { x: -80, z: 40 },
    { x: 80, z: 40 },
  ]);

/** Ves čtyř obydlí s cestami `roads`, místem pro vodu a lesním místem. */
function withRoads(...roads: Road[]): VillageState {
  const s = village(START);
  s.roads = {
    ...emptyRoads(START),
    roads,
    nextId: Math.max(0, ...roads.map((r) => r.id)) + 1,
    settledDay: START,
  };
  placesDay(s, START, LANDSCAPE, LAYER);
  return s;
}

/** Střed políčka krajiny (m). */
const centre = (i: number): number => -142.5 + i * 15;

/** Pole posouzené (`roadDone` – cestu k okraji už nedostane) na políčkách `cells`. */
function withField(s: VillageState, cells: TileCell[]): { state: VillageState; fieldId: number } {
  const state = foundField(s, START, {
    parts: cells.map((cell) => ({
      cell,
      areaM2: 225,
      distanceM: Math.hypot(centre(cell.x), centre(cell.y)),
      naturalFertility: 60,
      surface: 'meadow' as const,
      obstacleCost: 0,
    })),
  });
  for (const f of state.fields) f.roadDone = true;
  return { state, fieldId: state.fields[state.fields.length - 1]!.id };
}

/** Políčka pole jižně od vsi: x ∈ (45, 90), z ∈ (−105, −75). */
const FAR: TileCell[] = [13, 14, 15].flatMap((x) => [
  { x, y: 3 },
  { x, y: 4 },
]);

const walks = (s: VillageState): (number | undefined)[] =>
  s.parts.filter((p) => p.cell).map((p) => p.walkDistanceM);

describe('vzdálenosti práce po síti cest (Úloha 11)', () => {
  it('díl pole: síť + poslední kus k poli + přes pole', () => {
    const { state: s, fieldId } = withField(withRoads(trunk()), FAR);
    refreshWalkDistances(s, START, LANDSCAPE, LAYER);
    const net = villageWalkNet(s, START, LANDSCAPE, LAYER, false)!;
    const field = pathVillageOf(s, START, LANDSCAPE).fields.find((f) => f.id === fieldId)!;
    const { inside, edge } = squareCellsOf(net.grid, field.parts);
    const leg = lastLegOf(net.map, net.roads, [...inside, ...edge])!;
    const onNet = walkAt(net.graph!, net.fromDoors!, leg.attach, net.roads);
    expect(Number.isFinite(onNet)).toBe(true);
    expect(leg.costM).toBeGreaterThan(50);
    const entry = { x: cellX(net.grid, leg.from), z: cellZ(net.grid, leg.from) };
    for (const p of s.parts.filter((q) => q.cell)) {
      const center = squareCenter(LANDSCAPE, undefined, p.cell!);
      const whole = onNet + leg.costM + groundWalkLength(net.ground, entry, center);
      // nebo díl jako samostatný cíl – kratší z obou (velké pole se vstupem jinde)
      const square = field.parts.find((q) => q.cell.x === p.cell!.x && q.cell.y === p.cell!.y)!;
      const own = squareCellsOf(net.grid, [square]);
      const alone = lastLegOf(net.map, net.roads, [...own.inside, ...own.edge])!;
      const from = { x: cellX(net.grid, alone.from), z: cellZ(net.grid, alone.from) };
      const self =
        walkAt(net.graph!, net.fromDoors!, alone.attach, net.roads) +
        alone.costM +
        groundWalkLength(net.ground, from, center);
      expect(p.walkDistanceM).toBe(Math.floor(Math.min(whole, self) * 10) / 10);
      expect(p.unreachable).toBeUndefined();
    }
  });

  it('vzdálenost dílu je od nejbližších dveří a nezávisí na stadiu dílů', () => {
    const { state: s } = withField(withRoads(trunk()), FAR);
    refreshWalkDistances(s, START, LANDSCAPE, LAYER);
    const all = walks(s);
    // stadia dílů se mění – přepočet ani výsledek se nemění
    const sown = json(s);
    for (const p of sown.parts) p.state = 'sown';
    delete sown.walkLayoutKey;
    refreshWalkDistances(sown, START, LANDSCAPE, LAYER);
    expect(walks(sown)).toEqual(all);
    // jen dům nejdál od kmene (0, −22) – chůze delší
    const one = json(s);
    one.dwellings = one.dwellings.filter((d) => d.id === 4);
    one.people = one.people.filter((p) => p.dwellingId === 4);
    refreshWalkDistances(one, START, LANDSCAPE, LAYER);
    walks(one).forEach((w, k) => expect(w!).toBeGreaterThan(all[k]!));
  });

  it('voda – po síti k místu pro vodu, ne k nejbližší vodě', () => {
    const s = withRoads(trunk());
    refreshWalkDistances(s, START, LANDSCAPE, LAYER);
    const water = s.places!.find((p) => p.kind === 'water')!;
    const net = villageWalkNet(s, START, LANDSCAPE, LAYER, false)!;
    const to = doorsTo(net, cellsAround(net.grid, water, ENTRANCE_REACH_M));
    for (const d of s.dwellings) {
      const k = net.doors.findIndex((door) => door.key === `dwelling:${d.id}`);
      expect(d.waterWalkM).toBe(Math.floor(to[k]! * 10) / 10);
    }
    // místo pro vodu je na západě u konce kmene, ne u vody nejbližší domům (břeh z = 71,25 rovně
    // na sever) – chůze delší než rovně k břehu
    expect(water.x).toBeLessThan(-60);
    for (const d of s.dwellings) expect(d.waterWalkM!).toBeGreaterThan(71.25 - d.position.z);
    // místo pro vodu nad vsí – chůze kratší
    const moved = json(s);
    moved.places!.find((p) => p.kind === 'water')!.x = 3.75;
    refreshWalkDistances(moved, START, LANDSCAPE, LAYER);
    moved.dwellings.forEach((d, k) =>
      expect(d.waterWalkM!).toBeLessThan(s.dwellings[k]!.waterWalkM!),
    );
  });

  it('palivo – po síti k lesnímu místu', () => {
    const s = withRoads(trunk());
    refreshWalkDistances(s, START, LANDSCAPE, LAYER);
    const forest = s.places!.find((p) => p.kind === 'forest')!;
    const net = villageWalkNet(s, START, LANDSCAPE, LAYER, false)!;
    const to = doorsTo(net, cellsAround(net.grid, forest, ENTRANCE_REACH_M));
    for (const d of s.dwellings) {
      const k = net.doors.findIndex((door) => door.key === `dwelling:${d.id}`);
      expect(d.forestWalkM).toBe(Math.floor(to[k]! * 10) / 10);
    }
    // bez lesního místa se palivo neměří
    const none = json(s);
    none.places = none.places!.filter((p) => p.kind !== 'forest');
    refreshWalkDistances(none, START, LANDSCAPE, LAYER);
    expect(none.dwellings.every((d) => d.forestWalkM === undefined)).toBe(true);
  });

  it('nová cesta k poli zkrátí chůzi hned – týž den, ne 1. dne dalšího měsíce (Otázka 9)', () => {
    const { state: s } = withField(withRoads(trunk()), FAR);
    refreshWalkDistances(s, START, LANDSCAPE, LAYER);
    const before = walks(s);
    const key = s.walkLayoutKey;
    // cesta od konce kmene k okraji pole (2. 10. – uprostřed měsíce)
    s.roads!.roads.push(
      road(s.roads!.nextId++, [
        { x: 80, z: 40 },
        { x: 70, z: -70 },
      ]),
    );
    refreshWalkDistances(s, START + 1, LANDSCAPE, LAYER);
    expect(s.walkLayoutKey).not.toBe(key);
    walks(s).forEach((w, k) => expect(w!).toBeLessThan(before[k]!));
  });

  it('nastěhování do domu nic nepřepočítá', () => {
    const { state: s } = withField(withRoads(trunk()), FAR);
    refreshWalkDistances(s, START, LANDSCAPE, LAYER);
    const key = s.walkLayoutKey;
    const part = s.parts.find((p) => p.cell)!;
    part.walkDistanceM = 1;
    for (const p of s.people) if (p.dwellingId === 3) p.dwellingId = 2;
    refreshWalkDistances(s, START + 1, LANDSCAPE, LAYER);
    expect(s.walkLayoutKey).toBe(key);
    expect(part.walkDistanceM).toBe(1);
  });

  it('seč luk – walkDistancesTo po síti a posledním kusem', () => {
    const s = withRoads(trunk());
    refreshWalkDistances(s, START, LANDSCAPE, LAYER);
    const net = villageWalkNet(s, START, LANDSCAPE, LAYER, false)!;
    const at = { x: 75, z: 52.5 };
    const [walk] = walkDistancesTo(s, START, LANDSCAPE, LAYER, [at])!;
    const leg = lastLegOf(net.map, net.roads, cellsAround(net.grid, at, 0))!;
    const onNet = walkAt(net.graph!, net.fromDoors!, leg.attach, net.roads);
    expect(walk).toBe(Math.floor((onNet + leg.costM) * 10) / 10);
  });

  it('cíl u části sítě bez dveří – od nejbližších dveří posledním kusem k té části (návrh Clauda)', () => {
    // samostatná cesta jižně od vsi podél pole – se sítí vsi nesouvisí
    const lone = road(2, [
      { x: 100, z: -50 },
      { x: 100, z: -110 },
    ]);
    const { state: s } = withField(withRoads(trunk(), lone), FAR);
    refreshWalkDistances(s, START, LANDSCAPE, LAYER);
    const net = villageWalkNet(s, START, LANDSCAPE, LAYER, false)!;
    const field = pathVillageOf(s, START, LANDSCAPE).fields[0]!;
    const { inside, edge } = squareCellsOf(net.grid, field.parts);
    const leg = lastLegOf(net.map, net.roads, [...inside, ...edge])!;
    expect(leg.attach.roadId).toBe(2);
    // po síti od dveří se k samostatné cestě nedojde
    expect(walkAt(net.graph!, net.fromDoors!, leg.attach, net.roads)).toBe(Infinity);
    for (const p of s.parts.filter((q) => q.cell)) {
      expect(p.unreachable).toBeUndefined();
      // aspoň vzdušnou čarou od nejbližších dveří k samostatné cestě
      expect(p.walkDistanceM!).toBeGreaterThan(80);
    }
    // bez samostatné cesty se jde po kmeni a delším posledním kusem – jinak
    const { state: plain } = withField(withRoads(trunk()), FAR);
    refreshWalkDistances(plain, START, LANDSCAPE, LAYER);
    expect(walks(s)).not.toEqual(walks(plain));
  });

  it('vzdálenosti vcelku i po kouscích', () => {
    const { state: start } = withField(withRoads(trunk()), FAR);
    const end = START + 60;
    const whole = advanceVillage(json(start), end, LAYER, LANDSCAPE);
    let chunked = json(start);
    while (chunked.lastDay < end) {
      chunked = json(advanceVillage(chunked, Math.min(end, chunked.lastDay + 7), LAYER, LANDSCAPE));
    }
    expect(chunked).toEqual(json(whole));
    expect(whole.parts.some((p) => p.walkDistanceM !== undefined)).toBe(true);
    expect(whole.dwellings.some((d) => d.waterWalkM !== undefined)).toBe(true);
  }, 60_000);
});

import { describe, expect, it } from 'vitest';
import { type Landscape, type StreamPoint, obstaclesOf } from '../../../landscape';
import { foundField } from '../../core/actions';
import { advanceVillage } from '../../core/simulate';
import { squareCenter } from '../../placement/square-grid';
import { ENTRANCE_REACH_M } from '../network-types';
import { cellX, cellZ, cellsAround, squareCellsOf } from '../network-grid';
import { lastLegOf } from '../last-legs';
import { networkFrom, walkAt } from '../network-walk';
import { emptyRoads } from '../roads-form';
import { placesDay } from '../village-places';
import {
  pathVillageOf,
  refreshWalkDistances,
  villageNetWalk,
  villageWalkNet,
  walkDistancesTo,
  walkKeyOf,
} from '../village';
import { groundWalkLength } from '../walking';
import { beyondWalk, doorsTo, unitWalk } from '../walk-net';
import type { Road, RoadPoint, TileCell, VillageState } from '../../types';
import { Y1, json, village } from '../../__tests__/abandonment-fixtures';
import { LANDSCAPE } from '../../__tests__/paths-fixtures';
import { makeLandscape } from '../../__tests__/placement-fixtures';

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
    // místo pro vodu u vody nejbližší vsi – nad vsí (břeh z = 71,25), chůze od dveří po kmeni
    // a posledním kusem
    expect(Math.abs(water.x)).toBeLessThan(10);
    // místo pro vodu na západě u konce kmene – chůze delší
    const moved = json(s);
    moved.places!.find((p) => p.kind === 'water')!.x = -78.75;
    refreshWalkDistances(moved, START, LANDSCAPE, LAYER);
    moved.dwellings.forEach((d, k) =>
      expect(d.waterWalkM!).toBeGreaterThan(s.dwellings[k]!.waterWalkM!),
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

  it('dvě vsi v téže krajině se stejným otiskem mapy – každá chodí po své síti', () => {
    // otisk mapy opuštění cesty nenese – sousední ves (dvě vsi v jedné krajině jako v testech trhu
    // a karavan) by jinak dostala síť té, která se počítala před ní, a dopočet vcelku a po kouscích
    // by se lišil
    // místa rozdělí kmen u cesty k vodě – západní půlka (id 1) opuštěná
    const a = withRoads(trunk());
    const b = json(a);
    b.roads!.roads.find((r) => r.id === 1)!.abandoned = true;
    expect(walkKeyOf(b, START)).toBe(walkKeyOf(a, START));
    const at = [{ x: -75, z: 52.5 }];
    const alone = walkDistancesTo(b, START, LANDSCAPE, LAYER, at);
    const other = walkDistancesTo(a, START, LANDSCAPE, LAYER, at);
    expect(other).not.toEqual(alone);
    expect(walkDistancesTo(b, START, LANDSCAPE, LAYER, at)).toEqual(alone);
    expect(walkDistancesTo(a, START, LANDSCAPE, LAYER, at)).toEqual(other);
  });

  it('dvě vsi v téže krajině po dnech střídavě = každá po kouscích, i s provozem pěších 1. 11.', () => {
    // jako testy trhu a karavan (dvě vsi jedné krajiny po dnech, pak každá zvlášť po kouscích):
    // vedlejší ves má týž otisk mapy, ale kmen opuštěný – chodí jinudy
    const { state: a0 } = withField(withRoads(trunk()), FAR);
    const b0 = json(a0);
    b0.seed += 1;
    b0.roads!.roads.find((r) => r.id === 1)!.abandoned = true;
    const end = Y1 + 5;
    let a = json(a0);
    let b = json(b0);
    for (let day = START + 1; day <= end; day++) {
      a = advanceVillage(a, day, LAYER, LANDSCAPE);
      b = advanceVillage(b, day, LAYER, LANDSCAPE);
    }
    const chunked = (start: VillageState): VillageState => {
      let s = json(start);
      while (s.lastDay < end) {
        s = json(advanceVillage(s, Math.min(end, s.lastDay + 7), LAYER, LANDSCAPE));
      }
      return s;
    };
    expect(chunked(b0)).toEqual(json(b));
    expect(chunked(a0)).toEqual(json(a));
    // provoz pěších z roční kontroly 1. 11.
    for (const s of [a, b]) {
      expect(s.roads!.roads.some((r) => (r.traffic.at(-1) ?? 0) > 0)).toBe(true);
    }
  }, 120_000);
});

describe('cíl, kam mřížka chodců nedojde (oprava Úlohy 11)', () => {
  // Louka 1800 × 1800 m (120 políček, střed v počátku): okno mřížky chodců sahá nejvýš 650 m od
  // středu vsi – díl dál leží mimo okno a chůze k němu mimo mřížku. Před chůzí po síti (odhad
  // vzdáleností – rovně z obydlí a ze sítě, brod z celé mapy) se k němu dojít dalo; totéž díl, ke
  // kterému chůze vede mimo okno (kolem skal, přes brod za okrajem okna – vsi testovacího světa).
  const BIG = makeLandscape({ size: 120 });
  const BIG_LAYER = obstaclesOf(BIG);

  it('díl mimo okno mřížky – po síti k bodu cesty nejblíž dílu a rovně, ne nedosažitelný', () => {
    const s = village(START);
    s.roads = { ...emptyRoads(START), roads: [trunk()], nextId: 2, settledDay: START };
    // pole 6 políček kolem x ≈ 800 m
    const cells: TileCell[] = [113, 114, 115].flatMap((x) => [
      { x, y: 60 },
      { x, y: 61 },
    ]);
    const state = foundField(s, START, {
      parts: cells.map((cell) => ({
        cell,
        areaM2: 225,
        distanceM: 800,
        naturalFertility: 60,
        surface: 'meadow' as const,
        obstacleCost: 0,
      })),
    });
    for (const f of state.fields) f.roadDone = true;
    refreshWalkDistances(state, START, BIG, BIG_LAYER);
    const net = villageWalkNet(state, START, BIG, BIG_LAYER, false)!;
    const field = pathVillageOf(state, START, BIG).fields[0]!;
    // pole leží mimo okno mřížky chodců
    const { inside, edge } = squareCellsOf(net.grid, field.parts);
    expect(inside.length + edge.length).toBe(0);
    const graph = net.graph!;
    for (const p of state.parts.filter((q) => q.cell)) {
      expect(p.unreachable).toBeUndefined();
      // od dveří po síti k bodu cesty nejbližšímu dílu vzdušnou čarou a odtud rovně
      const center = squareCenter(BIG, undefined, p.cell!);
      let best = Infinity;
      for (const chain of graph.chains) {
        const k = chain.reduce((a, b) =>
          Math.hypot(graph.x[b]! - center.x, graph.z[b]! - center.z) <
          Math.hypot(graph.x[a]! - center.x, graph.z[a]! - center.z)
            ? b
            : a,
        );
        const node = { x: graph.x[k]!, z: graph.z[k]! };
        best = Math.min(best, net.fromDoors!.dist[k]! + groundWalkLength(net.ground, node, center));
      }
      expect(p.walkDistanceM).toBe(Math.floor(best * 10) / 10);
      expect(p.walkDistanceM!).toBeGreaterThan(Math.hypot(center.x - 18, center.z + 4));
    }
  });
});

// Chůze k dílu (oprava Úlohy 17 – building-paths.md, Výkon): poslední kus k dílu vede po mřížce
// chodců až k jeho středu – ne k okraji jeho čtverce a odtud rovně přes vodu oklikou brodem;
// díl za okrajem okna mřížky po síti a rovně, i když jeho pole má část v okně.
describe('chůze k dílu (oprava Úlohy 17)', () => {
  it('díl u potoka – poslední kus k dílu, ne přes vodu oklikou brodem dál', () => {
    // potok v řadě políček y = 15 od x ≈ 48 m na východ, brod daleko na východě (x ≈ 110 m);
    // cesta podél břehu z = 75 končí u levého horního rohu čtverce dílu (45, 75) – buňka rohu je
    // suchá, ale úsečka z ní ke středu dílu zavadí o vodu vedle (Cestice, díl 292)
    const base = makeLandscape({
      size: 20,
      surface: (x, y) => (y === 15 && x >= 13 ? 'water' : x <= 3 ? 'forest' : 'meadow'),
    });
    const stream: StreamPoint[] = [];
    for (let x = 13.75; x <= 19.5; x += 0.25) {
      stream.push({
        x,
        y: 15,
        halfWidthLeft: 0.53,
        halfWidthRight: 0.53,
        level: 0,
        shallow: x >= 17 && x <= 18,
      });
    }
    const land: Landscape = { ...base, stream };
    const layer = obstaclesOf(land);
    const s = village(START);
    const bank = road(2, [
      { x: 30, z: 40 },
      { x: 30, z: 75 },
      { x: 41, z: 75 },
    ]);
    s.roads = { ...emptyRoads(START), roads: [trunk(), bank], nextId: 3, settledDay: START };
    placesDay(s, START, land, layer);
    const state = foundField(s, START, {
      parts: [13, 14, 15, 16, 17, 18].map((x) => ({
        cell: { x, y: 14 },
        areaM2: 225,
        distanceM: 70,
        naturalFertility: 60,
        surface: 'meadow' as const,
        obstacleCost: 0,
      })),
    });
    for (const f of state.fields) f.roadDone = true;
    refreshWalkDistances(state, START, land, layer);
    const net = villageWalkNet(state, START, land, layer, false)!;
    const p = state.parts.find((q) => q.cell?.x === 13)!;
    const center = squareCenter(land, undefined, p.cell!);
    // předpoklad: vstup do čtverce dílu nejblíž síti je roh u vody – rovně z něj ke středu dílu
    // se jde oklikou přes brod
    const square = pathVillageOf(state, START, land).fields[0]!.parts.find((q) => q.cell.x === 13)!;
    const own = squareCellsOf(net.grid, [square]);
    const corner = lastLegOf(net.map, net.roads, [...own.inside, ...own.edge])!;
    const from = { x: cellX(net.grid, corner.from), z: cellZ(net.grid, corner.from) };
    expect(groundWalkLength(net.ground, from, center)).toBeGreaterThan(150);
    // po síti k napojení středu dílu a posledním kusem do něj (cesta podél břehu je část sítě
    // bez dveří – od dveří posledním kusem k ní, `unitWalk`)
    const cell = unitWalk(net, cellsAround(net.grid, center, 0))!;
    const at = { x: cellX(net.grid, cell.entry), z: cellZ(net.grid, cell.entry) };
    const direct = cell.m + groundWalkLength(net.ground, at, center);
    expect(p.walkDistanceM).toBe(Math.floor(direct * 10) / 10);
    expect(p.walkDistanceM!).toBeLessThan(150);
  });

  it('díl za okrajem okna u pole s částí v okně – po síti a rovně, ne přes vstup pole v okně', () => {
    // louka 1800 × 1800 m: okno mřížky sahá na východ do x = 720 m, pole x ≈ 645–795 m (Soutok,
    // díl 1092; Suchdol, díl 1021)
    const BIG = makeLandscape({ size: 120 });
    const BIG_LAYER = obstaclesOf(BIG);
    const s = village(START);
    s.roads = { ...emptyRoads(START), roads: [trunk()], nextId: 2, settledDay: START };
    const state = foundField(s, START, {
      parts: [103, 104, 105, 106, 107, 108, 109, 110, 111, 112].map((x) => ({
        cell: { x, y: 60 },
        areaM2: 225,
        distanceM: 700,
        naturalFertility: 60,
        surface: 'meadow' as const,
        obstacleCost: 0,
      })),
    });
    for (const f of state.fields) f.roadDone = true;
    refreshWalkDistances(state, START, BIG, BIG_LAYER);
    const net = villageWalkNet(state, START, BIG, BIG_LAYER, false)!;
    const field = pathVillageOf(state, START, BIG).fields[0]!;
    let beyond = 0;
    for (const p of state.parts.filter((q) => q.cell)) {
      const square = field.parts.find((q) => q.cell.x === p.cell!.x)!;
      const { inside, edge } = squareCellsOf(net.grid, [square]);
      if (inside.length + edge.length > 0) continue;
      beyond++;
      const center = squareCenter(BIG, undefined, p.cell!);
      expect(p.walkDistanceM).toBe(Math.floor(beyondWalk(net, center) * 10) / 10);
    }
    // část pole v okně, část za ním
    expect(beyond).toBeGreaterThan(0);
    expect(beyond).toBeLessThan(state.parts.length);
  });
});

// Odhady chůze po síti (building-paths.md – pravidlo 6; Úloha 14 plánu): kácení, opevnění,
// rudiště, milíř a náplav – z bodu napřed posledním kusem k síti, po síti a posledním kusem k cíli.
describe('odhady chůze po síti (Úloha 14)', () => {
  it('cena u kurzoru – kus k síti, síť a poslední kus', () => {
    const s = withRoads(trunk());
    const net = villageWalkNet(s, START, LANDSCAPE, LAYER, false)!;
    const from = { x: 60, z: 10 };
    const to = { x: -70, z: 62 };
    const [walk] = villageNetWalk(s, START, LANDSCAPE, LAYER)(from, [to]);
    const first = lastLegOf(net.map, net.roads, cellsAround(net.grid, from, ENTRANCE_REACH_M))!;
    const onNet = networkFrom(net.graph!, [{ ...first.attach, costM: first.costM }], net.roads);
    const last = lastLegOf(net.map, net.roads, cellsAround(net.grid, to, 0))!;
    expect(first.costM).toBeGreaterThan(20);
    expect(last.costM).toBeGreaterThan(15);
    expect(walk).toBeCloseTo(walkAt(net.graph!, onNet, last.attach, net.roads) + last.costM, 9);
    // bod mimo okno mřížky chodců – po síti a rovně, ne nedosažitelný
    const [far] = villageNetWalk(s, START, LANDSCAPE, LAYER)(from, [{ x: 140, z: -140 }]);
    expect(Number.isFinite(far)).toBe(true);
    expect(far).toBeGreaterThanOrEqual(Math.hypot(80, 150));
  });
});

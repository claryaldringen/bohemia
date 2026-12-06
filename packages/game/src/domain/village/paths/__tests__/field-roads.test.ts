import { describe, expect, it } from 'vitest';
import { obstaclesOf } from '../../../landscape';
import { foundField } from '../../core/actions';
import { advanceVillage } from '../../core/simulate';
import { mergeFields } from '../../fields/fields';
import { FIELD_ROAD } from '../../rules';
import { standingBuildingKeys } from '../building-entrances';
import { fieldRoadsDay, withFieldRoads } from '../field-roads';
import { roadFullCondition } from '../road-condition';
import { emptyRoads } from '../roads-form';
import { settleVillageRoads } from '../village';
import type { Construction, Orchard, Road, RoadPoint, TileCell, VillageState } from '../../types';
import { Y1, json, village } from '../../__tests__/abandonment-fixtures';
import { LANDSCAPE } from '../../__tests__/paths-fixtures';

// Cesta k okraji vzdáleného pole, sadu a vinice (building-paths.md – Rozhodnutí Martina, 5. 12.
// 2026: „Pokud bude pole, sad či vinice dál od vsi, ať vede cesta k nejbližšímu okraji takového
// pole“; „ano, 50 m“ – nejbližší okraj dál než 50 m od nejbližší cesty, cesta vznikne prvním dnem
// zakládání). Krajina testu: louka 300 × 300 m se středem v počátku (políčka po 15 m), potok
// z ∈ (75, 90), les pro x < −90; kmen cesty z = 40.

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

/** Kmen z = 40 od x = −80 do 80 (id 1). */
const trunk = (): Road =>
  road(1, [
    { x: -80, z: 40 },
    { x: 80, z: 40 },
  ]);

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

/** Střed políčka krajiny (m). */
const centre = (i: number): number => -142.5 + i * 15;

/** Pole na políčkách `cells` založené hráčem (díly `founding`, stavba pole). */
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
  return { state, fieldId: state.fields[state.fields.length - 1]!.id };
}

/** Políčka vzdáleného pole: x ∈ (45, 90), z ∈ (−105, −75) – okraj z = −75 je 115 m od kmene. */
const FAR: TileCell[] = [13, 14, 15].flatMap((x) => [
  { x, y: 3 },
  { x, y: 4 },
]);
/** Políčka pole za humny: x ∈ (30, 105), z ∈ (15, 30) – 10 m od kmene. */
const NEAR: TileCell[] = [12, 13, 14, 15, 16].map((x) => ({ x, y: 11 }));

const roadTo = (s: VillageState, key: string): Road | undefined =>
  s.roads!.roads.find((r) => r.to === key || r.from === key);

/** Plná cesta – stav kusů chybí nebo je plný. */
const full = (r: Road): boolean =>
  r.condition === undefined || r.condition.every((p) => p.c >= roadFullCondition(r));

/** První den práce na zakládání pole `fieldId` – díl i stavba pole s prací. */
function workField(s: VillageState, fieldId: number): void {
  s.parts.find((p) => p.fieldId === fieldId)!.foundingDone = 1;
  s.constructions.find((c) => c.kind === 'field' && c.fieldId === fieldId)!.done = 1;
}

describe('fieldRoadsDay – cesta k okraji vzdáleného pole', () => {
  it('pole 115 m od vsi dostane cestu k nejbližšímu okraji prvním dnem zakládání', () => {
    const { state: s, fieldId } = withField(withRoads(trunk()), FAR);
    const key = `field:${fieldId}`;
    // bez práce nic – cesta vzniká až prvním dnem zakládání
    fieldRoadsDay(s, START, LANDSCAPE, LAYER);
    expect(s.fields.find((f) => f.id === fieldId)!.roadDone).toBeUndefined();
    expect(roadTo(s, key)).toBeUndefined();
    workField(s, fieldId);
    fieldRoadsDay(s, START + 1, LANDSCAPE, LAYER);
    expect(s.fields.find((f) => f.id === fieldId)!.roadDone).toBe(true);
    const made = roadTo(s, key)!;
    expect(made.to).toBe(key);
    expect(made.bornDay).toBe(START + 1);
    // od nejbližšího okraje pole (z = −75, mezi x 45 a 75) ke kmeni z = 40
    const first = made.points[0]!;
    expect(first.z).toBeGreaterThan(-77);
    expect(first.z).toBeLessThan(-73);
    expect(first.x).toBeGreaterThanOrEqual(44);
    expect(first.x).toBeLessThanOrEqual(76);
    expect(made.points[made.points.length - 1]!.z).toBeCloseTo(40, 0);
    expect(full(made)).toBe(true);
    expect(standingBuildingKeys(s).has(key)).toBe(true);
    // pole se zkusí jednou – další den nic nového
    const after = json(s);
    fieldRoadsDay(s, START + 2, LANDSCAPE, LAYER);
    expect(json(s)).toEqual(after);
  });

  it(`pole za humny (poslední kus ≤ ${FIELD_ROAD.minM} m) cestu nedostane`, () => {
    const { state: s, fieldId } = withField(withRoads(trunk()), NEAR);
    workField(s, fieldId);
    fieldRoadsDay(s, START + 1, LANDSCAPE, LAYER);
    expect(s.fields.find((f) => f.id === fieldId)!.roadDone).toBe(true);
    expect(s.roads!.roads).toHaveLength(1);
    expect(standingBuildingKeys(s).has(`field:${fieldId}`)).toBe(true);
  });

  it('zrušené pole – cesta zarůstá', () => {
    const { state: s, fieldId } = withField(withRoads(trunk()), FAR);
    workField(s, fieldId);
    fieldRoadsDay(s, START + 1, LANDSCAPE, LAYER);
    const key = `field:${fieldId}`;
    // pole stojí – cesta drží
    const kept = json(s);
    settleVillageRoads(kept, START + 400, LANDSCAPE);
    expect(full(roadTo(kept, key)!)).toBe(true);
    // zrušené založení – díly pryč, pole bez dílů klíč nemá
    s.parts = s.parts.filter((p) => p.fieldId !== fieldId);
    expect(standingBuildingKeys(s).has(key)).toBe(false);
    settleVillageRoads(s, START + 400, LANDSCAPE);
    expect(full(roadTo(s, key)!)).toBe(false);
  });

  it('sad daleko od vsi – cesta prvním dnem výsadby', () => {
    const s = withRoads(trunk());
    const orchard: Orchard = {
      id: 77,
      squares: FAR.map((cell) => ({
        cell,
        distanceM: 100,
        plantingCost: 10,
        plantingDone: 0,
        plantedDay: null,
      })),
    } as unknown as Orchard;
    s.orchards = [orchard];
    const site = {
      id: 78,
      kind: 'orchard',
      orchardId: 77,
      dwellingType: null,
      dwellingId: null,
      fieldId: null,
      position: null,
      cost: 60,
      done: 0,
    } as unknown as Construction;
    s.constructions = [site];
    fieldRoadsDay(s, START, LANDSCAPE, LAYER);
    expect(roadTo(s, 'orchard:77')).toBeUndefined();
    orchard.squares[0]!.plantingDone = 1;
    site.done = 1;
    fieldRoadsDay(s, START + 1, LANDSCAPE, LAYER);
    expect(orchard.roadDone).toBe(true);
    expect(roadTo(s, 'orchard:77')!.to).toBe('orchard:77');
    expect(standingBuildingKeys(s).has('orchard:77')).toBe(true);
  });
});

describe('sloučení polí', () => {
  it('cesta k okraji sloučeného pole vede dál k témuž poli', () => {
    const { state: s, fieldId: farId } = withField(withRoads(trunk()), FAR);
    workField(s, farId);
    fieldRoadsDay(s, START + 1, LANDSCAPE, LAYER);
    const { state: both, fieldId: nearId } = withField(s, NEAR);
    // vzdálené pole se sloučí do pole za humny (nejstarší id v hře – tady natvrdo)
    mergeFields(both, nearId, [farId]);
    expect(both.fields.find((f) => f.id === nearId)!.roadDone).toBe(true);
    expect(roadTo(both, `field:${nearId}`)).toBeDefined();
    expect(standingBuildingKeys(both).has(`field:${nearId}`)).toBe(true);
  });
});

describe('withFieldRoads – převod starších vsí', () => {
  it('převod – cesta k vzdálenému poli dostane klíč', () => {
    // stará cesta od kmene k okraji vzdáleného pole (konec u z = −75)
    const base = withRoads(
      trunk(),
      road(2, [
        { x: 60, z: 40 },
        { x: 60, z: -74 },
      ]),
    );
    const { state: s, fieldId } = withField(base, FAR);
    const { state: both, fieldId: nearId } = withField(s, NEAR);
    // obě pole už se zakládají (dřívější pravidla) – vzdálené i za humny
    workField(both, fieldId);
    workField(both, nearId);
    const input = json(both);
    const next = withFieldRoads(both, LANDSCAPE, LAYER);
    expect(json(both)).toEqual(input);
    expect(next.fields.find((f) => f.id === fieldId)!.roadDone).toBe(true);
    expect(next.fields.find((f) => f.id === nearId)!.roadDone).toBe(true);
    // konec osy u pole – klíč konce (`from`)
    expect(next.roads!.roads.find((r) => r.id === 2)!.from).toBe(`field:${fieldId}`);
    // převod cestu nedostaví
    expect(next.roads!.roads).toHaveLength(2);
    // podruhé týž objekt
    expect(withFieldRoads(next, LANDSCAPE, LAYER)).toBe(next);
  });

  it('převod – pole bez práce příznak nedostane, cesta k poli za humny klíč ne', () => {
    const base = withRoads(
      trunk(),
      road(2, [
        { x: 45, z: 40 },
        { x: 45, z: 31 },
      ]),
    );
    const { state: s, fieldId: nearId } = withField(base, NEAR);
    const { state: both, fieldId: farId } = withField(s, FAR);
    workField(both, nearId);
    const next = withFieldRoads(both, LANDSCAPE, LAYER);
    // pole za humny je i bez té cesty do 50 m od kmene – cesta k němu klíč nedostane
    expect(next.roads!.roads.find((r) => r.id === 2)!.from).toBeUndefined();
    expect(next.fields.find((f) => f.id === nearId)!.roadDone).toBe(true);
    // vzdálené pole bez práce – cestu dostane prvním dnem zakládání
    expect(next.fields.find((f) => f.id === farId)!.roadDone).toBeUndefined();
  });
});

describe('cesty k polím v simulaci', () => {
  it('vcelku i po kouscích', () => {
    const { state: start, fieldId } = withField(withRoads(trunk()), FAR);
    const end = START + 40;
    const whole = advanceVillage(json(start), end, LAYER, LANDSCAPE);
    expect(whole.fields.find((f) => f.id === fieldId)!.roadDone).toBe(true);
    expect(roadTo(whole, `field:${fieldId}`)).toBeDefined();
    let chunked = json(start);
    while (chunked.lastDay < end) {
      chunked = json(advanceVillage(chunked, Math.min(end, chunked.lastDay + 7), LAYER, LANDSCAPE));
    }
    expect(chunked.fields).toEqual(json(whole).fields);
    expect(chunked.roads).toEqual(json(whole).roads);
  }, 120_000);
});

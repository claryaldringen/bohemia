import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { foundVillage } from '../../core/actions';
import { roadLengthM } from '../../paths/roads';
import { ROAD_UPGRADES } from '../../rules';
import { advanceVillage } from '../../core/simulate';
import {
  DIRECTIONS,
  TRAIL_BLOCKED,
  TRAIL_BUILDING,
  TRAIL_EXISTS,
  finishTrail,
  planTrail,
  startTrail,
  trailOptions,
  trailRoutes,
  trailStart,
  trailTripDays,
  trailWorkFront,
} from '../trail';
import { emptyRoads } from '../../paths/roads-form';
import { villageManor } from '../../people/manor';
import type { Road, RoadPoint, VillageState } from '../../types';
import { LANDSCAPE } from '../../__tests__/paths-fixtures';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';

// Zemská stezka (trade.md – Zemská stezka). Krajina testu pěšin: louka 300 × 300 m se středem
// v počátku, řada vodních políček přes celou šířku na z ∈ (75, 90) – na sever stezka nevede.

const DAY = dayIndexOf({ year: 600, month: 5, day: 1 });
const HALF = 150;

function village(): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 11, day: DAY, dwellingPosition: { x: 0, z: 0, rotation: Math.PI } }),
  );
  s.lastDay = DAY;
  return s;
}

describe('trasa stezky ke kraji mapy', () => {
  it('na jih vede ke kraji v rozmezí směru, na sever přes vodu bez brodu nevede', () => {
    const routes = trailRoutes(LANDSCAPE, null, { x: 0, z: -6 }, []);
    const south = routes.S!;
    expect(south).not.toBeNull();
    const end = south.at(-1)!;
    expect(end.z).toBeLessThan(-(HALF - 10 - 20) + 0.5);
    expect(Math.abs(end.x)).toBeLessThan(Math.abs(end.z));
    expect(south[0]).toEqual({ x: 0, z: -6 });
    expect(routes.N).toBeNull();
    // na severovýchod jen k východnímu kraji pod vodou (širší rozmezí směru)
    expect(routes.NE!.at(-1)!.x).toBeGreaterThan(HALF - 30.5);
    expect(routes.NE!.at(-1)!.z).toBeLessThan(75);
    expect(routes.E).not.toBeNull();
    expect(routes.E!.at(-1)!.x).toBeGreaterThan(HALF - 30.5);
    // stejný dotaz jde z mezipaměti – stejný objekt
    expect(trailRoutes(LANDSCAPE, null, { x: 0, z: -6 }, [])).toBe(routes);
  });

  it('humno stezka obejde – v mezipaměti zvlášť (production-chains.md – Humno)', () => {
    const free = trailRoutes(LANDSCAPE, null, { x: 0, z: -6 }, []).S!;
    // humno přes osu stezky na jih
    const at = free.find((p) => p.z < -40)!;
    const floor = { x: at.x, z: at.z, rotation: 0 };
    const around = trailRoutes(LANDSCAPE, null, { x: 0, z: -6 }, [], [floor]).S!;
    expect(around).not.toBe(free);
    const inside = (points: readonly { x: number; z: number }[]): boolean =>
      points.some((p) => Math.abs(p.x - floor.x) < 4 && Math.abs(p.z - floor.z) < 5);
    expect(inside(free)).toBe(true);
    expect(inside(around)).toBe(false);
    expect(trailRoutes(LANDSCAPE, null, { x: 0, z: -6 }, [], [floor]).S).toBe(around);
  });

  it('dny cesty nosičů: 2–6 dní podle délky stezky + 1 den za krajem mapy', () => {
    expect(trailTripDays(150)).toBe(3);
    expect(trailTripDays(400)).toBe(3);
    expect(trailTripDays(401)).toBe(4);
    expect(trailTripDays(900)).toBe(5);
    expect(trailTripDays(5000)).toBe(7);
  });
});

describe('stavba stezky', () => {
  it('stezka od konce krátké cesty za branou neuloží jednobodovou cestu', () => {
    // Soutok (5. 12. 2026): začátek trasy 3 m od cesty napříč (v 19,14 m z 20,4 m), dál trasa
    // vede po souběžné cestě 3 m vedle – dělení „v konci“ cesty dřív přidalo ≈ 199 cest o 1 bodu
    const s = village();
    const start = trailStart(LANDSCAPE, villageManor(s)!);
    const route = trailRoutes(LANDSCAPE, null, start, [])['S']!;
    const length = Math.hypot(route[1]!.x - route[0]!.x, route[1]!.z - route[0]!.z);
    const d = { x: (route[1]!.x - route[0]!.x) / length, z: (route[1]!.z - route[0]!.z) / length };
    const at = (along: number, side: number): RoadPoint => ({
      x: Math.round((start.x + d.x * along - d.z * side) * 100) / 100,
      z: Math.round((start.z + d.z * along + d.x * side) * 100) / 100,
    });
    const road = (id: number, points: RoadPoint[]): Road => ({
      id,
      points,
      bornDay: DAY - 1000,
      grade: 'trodden',
      traffic: [3],
      spots: [],
      ground: { wet: [], fords: [] },
    });
    s.roads = {
      ...emptyRoads(DAY),
      nextId: 100,
      roads: [road(1, [at(-3, -19.14), at(-3, 1.26)]), road(2, [at(4, 3), at(length, 3)])],
    };
    const next = startTrail(s, DAY, 'S', LANDSCAPE, null);
    expect(next.trails).toHaveLength(1);
    expect(next.roads!.roads.filter((r) => r.points.length < 2)).toEqual([]);
  });

  it('osa se uloží jako pevné cesty, cena = upravená cesta po celé délce', () => {
    const s = village();
    const plan = planTrail(s, 'S', DAY, LANDSCAPE, null);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.pieces.length).toBeGreaterThan(0);
    expect(plan.pieces.every((p) => p.grade === 'improved')).toBe(true);
    const roads = plan.state.roads!.roads;
    const length = plan.pieces.reduce(
      (sum, p) => sum + roadLengthM(roads.find((r) => r.id === p.roadId)!),
      0,
    );
    expect(plan.laborManDays).toBeCloseTo((ROAD_UPGRADES.improvedManDaysPer100M * length) / 100, 0);
    // plán vstupní stav nemění
    expect(s.roads?.roads.length ?? 0).toBe(0);
    const next = startTrail(s, DAY, 'S', LANDSCAPE, null);
    expect(next.trails).toHaveLength(1);
    const c = next.constructions.find((x) => x.trail === next.trails![0]!.id)!;
    expect(c.kind).toBe('road');
    expect(c.roadIds).toEqual(plan.pieces.map((p) => p.roadId));
    expect(c.cost).toBe(plan.laborManDays);
  });

  it('kde už upravená cesta vede, platí se jen zbytek', () => {
    const s = village();
    const full = planTrail(s, 'S', DAY, LANDSCAPE, null);
    if (!full.ok) throw new Error('stezka');
    const withRoad = village();
    withRoad.roads = structuredClone(full.state.roads!);
    for (const road of withRoad.roads.roads) road.grade = 'improved';
    const cheaper = planTrail(withRoad, 'S', DAY, LANDSCAPE, null);
    if (!cheaper.ok) throw new Error('stezka');
    expect(cheaper.laborManDays).toBeLessThan(full.laborManDays * 0.2);
  });

  it('nabídka: 8 směrů, sever zahrazený, hotový a rozestavěný směr s důvodem', () => {
    const s = startTrail(village(), DAY, 'S', LANDSCAPE, null);
    const options = trailOptions(s, DAY, LANDSCAPE, null);
    expect(options.map((o) => o.direction)).toEqual(DIRECTIONS);
    const by = Object.fromEntries(options.map((o) => [o.direction, o]));
    expect(by.N!.blocked).toBe(TRAIL_BLOCKED);
    expect(by.S!.status).toBe('building');
    expect(by.S!.blocked).toBe(TRAIL_BUILDING);
    expect(by.W!.blocked).toBeNull();
    expect(by.W!.laborManDays).toBeGreaterThan(0);
    expect(by.W!.tripDays).toBeGreaterThanOrEqual(3);
    expect(() => startTrail(s, DAY, 'S', LANDSCAPE, null)).toThrow(TRAIL_BUILDING);
  });

  it('staví se po úsecích od vsi ven; hotová stezka je upravená a v kronice', () => {
    const s = startTrail(village(), DAY, 'S', LANDSCAPE, null);
    const trail = s.trails![0]!;
    const c = s.constructions.find((x) => x.trail === trail.id)!;
    const half = trailWorkFront(trail, c, c.cost / 2);
    expect(half.finished).toBeLessThan(trail.pieces.length);
    expect(trailWorkFront(trail, c, c.cost).finished).toBe(trail.pieces.length);
    let later = s;
    for (let i = 0; i < 40 && !later.trails![0]!.builtDay; i++) {
      later = advanceVillage(later, later.lastDay + 20, null, LANDSCAPE);
    }
    const built = later.trails![0]!;
    expect(built.builtDay).not.toBeNull();
    const roads = later.roads!.roads.filter((r) => built.pieces.some((p) => p.roadId === r.id));
    expect(roads.length).toBeGreaterThan(0);
    expect(roads.every((r) => r.grade === 'improved')).toBe(true);
    expect(later.chronicle.some((e) => e.kind === 'trail-built')).toBe(true);
    expect(trailOptions(later, later.lastDay, LANDSCAPE, null)[4]!.blocked).toBe(TRAIL_EXISTS);
  });

  it('dokončení nastaví stupně všem úsekům', () => {
    const s = startTrail(village(), DAY, 'E', LANDSCAPE, null);
    const c = s.constructions.find((x) => x.trail !== undefined)!;
    const events = finishTrail(s, c, DAY + 3);
    expect(events).toEqual([
      { day: DAY + 3, kind: 'trail-built', trailId: c.trail, direction: 'E' },
    ]);
    expect(s.trails![0]!.builtDay).toBe(DAY + 3);
  });

  it('nezávisí na kouscích dopočtu', () => {
    const s = startTrail(village(), DAY, 'S', LANDSCAPE, null);
    const end = DAY + 200;
    const whole = advanceVillage(s, end, null, LANDSCAPE);
    let parts = s;
    for (const step of [1, 17, 90, 200]) parts = advanceVillage(parts, DAY + step, null, LANDSCAPE);
    expect(parts).toEqual(whole);
  });
});

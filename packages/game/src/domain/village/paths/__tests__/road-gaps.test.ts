import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { obstaclesOf } from '../../../landscape';
import { foundVillage } from '../../core/actions';
import { updateRoads } from '../roads';
import { advanceVillage } from '../../core/simulate';
import type { Dwelling, Person, Road, RoadGrade, VillageState } from '../../types';
import { LANDSCAPE } from '../../__tests__/paths-fixtures';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';

// Díry mezi úseky pevných cest (roads.md – Úseky a rozcestí; Martin: pevná cesta má uprostřed
// mezeru – dva úseky na sebe navazují, ale konce se nepotkají). Krajina testu: louka 300 × 300 m,
// potok z ∈ (75, 90), les x < −90; ves čtyř obydlí kolem počátku.

const YEAR = 365.25;
const NOV1 = (year: number): number => dayIndexOf({ year, month: 11, day: 1 });
const Y1 = NOV1(600);
const LAYER = obstaclesOf(LANDSCAPE);
const json = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function road(id: number, points: [number, number][], grade: RoadGrade = 'improved'): Road {
  return {
    id,
    points: points.map(([x, z]) => ({ x, z })),
    bornDay: Y1 - 10 * 365 + id,
    grade,
    traffic: [4, 4],
    spots: [],
    ground: { wet: [], fords: [] },
  };
}

/** Ves čtyř obydlí (zemnice čelem k +z – brána domu 1 je v (0, 5,2)). */
function village(day: number): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 11, day: day - 400, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
  const at = (id: number, x: number, z: number): Dwelling => ({
    id,
    type: 'zemnice',
    builtDay: day - 30 * 365,
    condition: 1,
    position: { x, z, rotation: 0 },
  });
  s.dwellings = [at(1, 0, 0), at(2, 18, -4), at(3, -18, -4), at(4, 0, -22)];
  s.people = [1, 2, 3, 4].flatMap((d) =>
    [30, 28, 22, 20].map((years, k): Person => ({
      id: d * 10 + k,
      bornDay: day - Math.ceil(years * YEAR),
      dwellingId: d,
    })),
  );
  s.nextId = 100;
  s.constructions = [];
  s.storesKg = 20_000;
  s.lastDay = day;
  return s;
}

/** Stranou vsi (z = −100) dva úseky s dírou 5 m mezi x = 0 a x = 5 (mimo pás kraje mapy). */
function withGap(s: VillageState): void {
  s.roads!.roads.push(
    road(500, [
      [-60, -100],
      [0, -100],
    ]),
    road(501, [
      [5, -100],
      [100, -100],
    ]),
  );
}

describe('díry mezi úseky pevných cest', () => {
  it('roční kontrola síť neuklízí – díra i odbočka 6 m od osy zůstanou', () => {
    // do 5. 12. 2026 roční kontrola díru zacelila a odbočku napojila rozcestím (`tidyRoads`);
    // cesty vznikají jen se stavbami a napojí se při vzniku (building-paths.md – Pravidla 1 a 2)
    const s = village(Y1 - 30);
    updateRoads(s, Y1, LANDSCAPE, null);
    withGap(s);
    s.roads!.roads.push(
      road(502, [
        [-60, -120],
        [130, -120],
      ]),
      road(503, [
        [40, -126],
        [40, -200],
      ]),
    );
    const before = json(s.roads!.roads.map((r) => ({ id: r.id, points: r.points })));
    updateRoads(s, NOV1(601), LANDSCAPE, null);
    expect(s.roads!.roads.map((r) => ({ id: r.id, points: r.points }))).toEqual(before);
  }, 60_000);

  it('výsledek nezávisí na kouscích dopočtu (i s JSON mezi kousky) přes 1. 11.', () => {
    const start = village(NOV1(601) - 12);
    // domy čerstvé – přestavba by k nim vyšlapala cesty ke stavbě (building-paths.md – Pravidlo 1)
    // a ty by se k úsekům testu napojily křižovatkou
    for (const d of start.dwellings) d.builtDay = start.lastDay - 365;
    updateRoads(start, Y1, LANDSCAPE, null);
    withGap(start);
    start.roads!.labor = { from: Y1, days: 365, shares: [] };
    const end = NOV1(601) + 9;
    const whole = advanceVillage(start, end, LAYER, LANDSCAPE);
    // díra zůstane – roční kontrola síť neuklízí (building-paths.md – Pravidlo 2)
    expect(whole.roads!.roads.some((r) => r.id === 501)).toBe(true);
    const steps = [1, 3, 5, 2, 7];
    let chunked = json(start);
    for (let i = 0; chunked.lastDay < end; i++) {
      chunked = json(
        advanceVillage(
          chunked,
          Math.min(end, chunked.lastDay + steps[i % steps.length]!),
          LAYER,
          LANDSCAPE,
        ),
      );
    }
    expect(chunked).toEqual(json(whole));
  }, 60_000);
});

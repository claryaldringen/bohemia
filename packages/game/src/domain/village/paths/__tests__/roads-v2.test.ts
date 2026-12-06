import { describe, expect, it } from 'vitest';
import { foundVillage } from '../../core/actions';
import { cloneState } from '../../core/clone';
import { withRoadsV2 } from '../roads-v2';
import type { LegacyRoadFields, Road, RoadGrade, VillageRoads, VillageState } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import vlkov from './vlkov-roads.json';

// Převod starší vsi na nový systém cest (paths.md – Převod starých vsí; Martin 23. 10. 2026:
// jednou a idempotentně).

const DAY = 200_000;

/** Ves s cestami z fixtury Vlkova (23 úseků) a se starými poli ze staré vsi. */
function oldVillage(): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 11, day: DAY - 400, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
  s.lastDay = DAY;
  const roads: VillageRoads & LegacyRoadFields = {
    nextId: 1000,
    roads: vlkov.roads.map((r): Road => ({
      id: r.id,
      points: r.points.map(([x, z]) => ({ x: x!, z: z! })),
      bornDay: r.bornDay,
      grade: r.grade as RoadGrade,
      traffic: r.traffic,
      spots: r.spots.map(([id, x, z]) => ({ id: id!, x: x!, z: z! })),
      ground: { wet: r.ground.wet as [number, number][], fords: r.ground.fords },
    })),
    trees: [],
    candidates: [
      [
        { x: 0, z: 0 },
        { x: 30, z: 0 },
      ],
    ],
    endsChecked: true,
    labor: { from: DAY - 30, days: 30, shares: [] },
  };
  s.roads = roads;
  return s;
}

describe('withRoadsV2 – převod starých cest', () => {
  // 6. 12. 2026 – síť se už neuklízí (building-paths.md – Pravidlo 2); dřív se při převodu
  // sloučily souběžné cesty jako v měsíčním úklidu
  it('Vlkov: cesty beze změny, stará pole zmizí, příznak', () => {
    const s = oldVillage();
    const next = withRoadsV2(s);
    expect(next).not.toBe(s);
    // vstup se nemění
    expect(s.roads!.v2).toBeUndefined();
    expect(s.roads!.roads).toHaveLength(23);
    const roads = next.roads! as VillageRoads & LegacyRoadFields;
    expect(roads.v2).toBe(true);
    expect(roads.candidates).toBeUndefined();
    expect(roads.endsChecked).toBeUndefined();
    expect(roads.parallelsChecked).toBeUndefined();
    expect(roads.roads).toEqual(s.roads!.roads);
  });

  it('druhé načtení je týž objekt (idempotence), dvojí převod = jeden', () => {
    const once = withRoadsV2(oldVillage());
    expect(withRoadsV2(once)).toBe(once);
    const twice = withRoadsV2(cloneState(once));
    expect(JSON.stringify(twice.roads)).toBe(JSON.stringify(once.roads));
  });

  it('ves bez cest vrátí týž objekt', () => {
    const s = withBuiltFirstDwelling(
      foundVillage({ seed: 11, day: DAY - 400, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
    );
    delete s.roads;
    expect(withRoadsV2(s)).toBe(s);
  });

  it('ves z doby před vším (jen povinná pole cest) se převede bez chyby', () => {
    const s = oldVillage();
    s.roads = { nextId: 1, roads: [], trees: [], labor: { from: DAY, days: 0, shares: [] } };
    const next = withRoadsV2(s);
    expect(next.roads!.v2).toBe(true);
    expect(withRoadsV2(next)).toBe(next);
  });
});

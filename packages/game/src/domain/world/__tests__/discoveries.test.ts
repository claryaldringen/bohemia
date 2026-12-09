import { describe, expect, it } from 'vitest';
import { SEAT_CELL } from '../../village/people/world-grid';
import {
  discoveryChance,
  discoveryOrigin,
  discoveryYearAt,
  discoveryYearsAt,
  withSeatDiscoveries,
} from '../discoveries';
import { cellDistance } from '../placement';
import {
  DISCOVERIES,
  DISCOVERY,
  DISCOVERY_PREREQUISITE,
  DISCOVERY_YEARS,
  type Discovery,
} from '../rules-discoveries';

describe('vznik novinky (discoveries.md – Vznik)', () => {
  it('prostřední rok křivky je t = 299 (stejná křivka jako objev křesťanství)', () => {
    let left = 1;
    const cumulative: number[] = [0];
    for (let t = 1; t <= 600; t++) {
      left *= 1 - discoveryChance(t);
      cumulative.push(1 - left);
    }
    expect(cumulative[DISCOVERY.medianT]).toBeGreaterThanOrEqual(0.5);
    expect(cumulative[DISCOVERY.medianT - 1]).toBeLessThan(0.5);
    // jistota do 600 let – los vždy padne
    expect(left).toBe(0);
    expect(discoveryChance(0)).toBe(0);
  });

  it('místo a rok jsou pevné ze seedu světa a jména novinky', () => {
    const a = discoveryOrigin(42, 'vineyard');
    expect(discoveryOrigin(42, 'vineyard')).toEqual(a);
    // jiná novinka nebo jiný svět – jiný vznik
    expect(discoveryOrigin(42, 'mint')).not.toEqual(a);
    expect(discoveryOrigin(43, 'vineyard')).not.toEqual(a);
  });

  it('políčko v osídlené části světa, prostřední rok vzniku podle tabulky', () => {
    const years: number[] = [];
    for (let seed = 1; seed <= 400; seed++) {
      const origin = discoveryOrigin(seed, 'logHouse');
      expect(cellDistance(origin.cell, SEAT_CELL)).toBeLessThanOrEqual(DISCOVERY.originRadius);
      years.push(origin.year);
    }
    years.sort((x, y) => x - y);
    const median = years[years.length / 2]!;
    // 400 světů – prostřední rok kolem 800 (rozptyl křivky: čtvrtiny ≈ −46 / +37 let)
    expect(Math.abs(median - DISCOVERY_YEARS.logHouse)).toBeLessThanOrEqual(12);
    expect(years[0]!).toBeGreaterThanOrEqual(DISCOVERY_YEARS.logHouse - DISCOVERY.medianT + 1);
  });
});

describe('šíření po mapách (discoveries.md – Šíření)', () => {
  const origin = { cell: { x: 2, y: -1 }, year: 843 };

  it('mapa vzniku zná novinku v roce vzniku, každý prstenec o rok později (i úhlopříčně)', () => {
    expect(discoveryYearAt(origin, { x: 2, y: -1 })).toBe(843);
    expect(discoveryYearAt(origin, { x: 3, y: -1 })).toBe(844);
    expect(discoveryYearAt(origin, { x: 3, y: 0 })).toBe(844);
    expect(discoveryYearAt(origin, { x: 0, y: 1 })).toBe(845);
    expect(discoveryYearAt(origin, { x: 12, y: 5 })).toBe(853);
    expect(discoveryYearAt(origin, { x: -8, y: -11 })).toBe(853);
  });

  it('odříznutý nováček (mimo mapu světa) zná novinku od roku vzniku', () => {
    expect(discoveryYearAt(origin, null)).toBe(843);
    const cut = discoveryYearsAt(7, null);
    for (const d of DISCOVERIES) expect(cut[d]).toBe(discoveryOrigin(7, d).year);
  });

  it('roky všech novinek pro políčko', () => {
    const cell = { x: 10, y: 4 };
    const years = discoveryYearsAt(7, cell);
    expect(Object.keys(years).sort()).toEqual([...DISCOVERIES].sort());
    for (const d of DISCOVERIES) {
      const o = discoveryOrigin(7, d);
      expect(years[d]).toBe(o.year + cellDistance(o.cell, cell));
    }
  });
});

describe('výřez sídla s roky novinek (discoveries.md – Kalibrace krajiny)', () => {
  it('hlubinné zlato a roštová hradba podle políčka; suchá mapa beze změny', () => {
    const slice = { world: 1 as const, rivers: [], trails: [{ side: 'N' as const, at: 40 }] };
    const cell = { x: -5, y: 9 };
    const years = discoveryYearsAt(11, cell);
    expect(withSeatDiscoveries(slice, 11, cell)?.discoveryYears).toEqual({
      deepGold: years.deepGold,
      cribWall: years.cribWall,
    });
    expect(withSeatDiscoveries(null, 11, cell)).toBeNull();
    // suchá mapa u hor (výřez jen se stranami k horám – world-skeleton.md, Hranice po horách)
    const mountains = { world: 1 as const, rivers: [], trails: [], mountains: ['N' as const] };
    expect(withSeatDiscoveries(mountains, 11, cell)).toBe(mountains);
  });
});

describe('návaznost novinek (discoveries.md – Návaznost)', () => {
  it('na každé mapě je pokročilá novinka nejdřív v roce své předchůdkyně', () => {
    for (let seed = 1; seed <= 60; seed++) {
      for (const cell of [SEAT_CELL, { x: SEAT_CELL.x + 9, y: SEAT_CELL.y - 4 }, null]) {
        const years = discoveryYearsAt(seed, cell);
        for (const [later, earlier] of Object.entries(DISCOVERY_PREREQUISITE)) {
          expect(years[later as Discovery]).toBeGreaterThanOrEqual(years[earlier]);
        }
      }
    }
  });

  it('předchůdce je v tabulce dřív', () => {
    for (const [later, earlier] of Object.entries(DISCOVERY_PREREQUISITE)) {
      expect(DISCOVERIES.indexOf(earlier)).toBeLessThan(DISCOVERIES.indexOf(later as Discovery));
    }
  });
});

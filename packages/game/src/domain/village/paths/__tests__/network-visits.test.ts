import { describe, expect, it } from 'vitest';
import { dateOfDayIndex, dayIndexOf } from '../../../calendar';
import { villageExits } from '../../../war/patrol-steward';
import { visitKey } from '../../buildings/abandonment';
import { cemetery, idol, pen, village } from '../../__tests__/abandonment-fixtures';
import { LANDSCAPE } from '../../__tests__/paths-fixtures';
import type { Road, VillageState } from '../../types';
import { emptyRoads } from '../roads-form';
import { refreshWalkDistances, settleVillageRoads, villageRoadTraffic } from '../village';

// Návštěvy staveb, výstupy vsi a provoz cest bez uložených tras (building-paths.md – pravidlo 7;
// plán cest ke stavbám, Úloha 13): kdo ke stavbě dojde a kudy jde, plyne ze sítě cest
// a posledních kusů.

const DAY = village().lastDay;

/** Cesta vsi z bodu do bodu (vyšlapaná). */
function road(id: number, points: { x: number; z: number }[], to?: string): Road {
  return {
    id,
    points,
    bornDay: 0,
    grade: 'trodden',
    traffic: [],
    spots: [],
    ...(to ? { to } : {}),
  };
}

/** Ves čtyř obydlí s hřbitovem, modlou a ohradou se zvířaty – stavby bez cest. */
function withBuildings(): VillageState {
  const s = village();
  s.cemeteries = [cemetery(20)];
  s.sacredBuildings = [idol(7, 20, -30, DAY - 300)];
  s.pens = [pen(30)];
  s.roads = emptyRoads(DAY);
  return s;
}

describe('návštěvy staveb ze sítě (VillageRoutes.visits)', () => {
  it('návštěvy hřbitova bez tras – cesty za den z vah domácností, které k bráně dojdou', () => {
    const s = withBuildings();
    refreshWalkDistances(s, DAY + 1, LANDSCAPE, null);
    const routes = s.routes!;
    expect('list' in routes).toBe(false);
    const visits = new Map(routes.visits);
    expect(visits.get(visitKey('cemetery', 20))).toBeGreaterThan(0);
    expect(visits.get(visitKey('idol', 7))).toBeGreaterThan(0);
    expect(routes.visits!.map(([k]) => k)).toEqual([...visits.keys()].sort());
    // sčet cest přičte návštěvy × dny (abandonment.md – Opuštěné stavby)
    s.roads!.settledDay = DAY + 1;
    s.roads!.visits = { from: DAY + 1, byKey: [] };
    settleVillageRoads(s, DAY + 11, LANDSCAPE);
    expect(new Map(s.roads!.visits!.byKey).get('cemetery:20')).toBe(
      visits.get('cemetery:20')! * 10,
    );
  }, 60_000);

  it('stěhování mezi obydlími – jiné návštěvy bez přepočtu mapy, zpět tytéž', () => {
    const s = withBuildings();
    refreshWalkDistances(s, DAY + 1, LANDSCAPE, null);
    const before = s.routes!;
    const people = s.people;
    // všichni do jednoho obydlí – ostatní prázdná (váha 0), mapa se nemění
    s.people = people.map((p) => ({ ...p, dwellingId: s.dwellings[0]!.id }));
    refreshWalkDistances(s, DAY + 2, LANDSCAPE, null);
    expect(s.routes!.day).toBe(before.day);
    expect(s.routes!.key).toBe(before.key);
    expect(s.routes!.placesKey).not.toBe(before.placesKey);
    expect(s.routes!.visits!.map(([k]) => k)).toEqual(before.visits!.map(([k]) => k));
    s.people = people;
    refreshWalkDistances(s, DAY + 3, LANDSCAPE, null);
    expect(s.routes!.day).toBe(before.day);
    expect(s.routes!.visits).toEqual(before.visits);
  }, 60_000);

  it('dosah z paměti i bez ní – tytéž návštěvy', () => {
    const warm = withBuildings();
    refreshWalkDistances(warm, DAY + 1, LANDSCAPE, null);
    const cold = structuredClone(warm);
    warm.people.pop();
    cold.people.pop();
    // 1. den v měsíci se návštěvy převáží; kopie krajiny = dosah znovu
    const d = dateOfDayIndex(DAY + 1);
    const month = dayIndexOf({
      year: d.month === 12 ? d.year + 1 : d.year,
      month: (d.month % 12) + 1,
      day: 1,
    });
    refreshWalkDistances(warm, month, LANDSCAPE, null);
    refreshWalkDistances(cold, month, structuredClone(LANDSCAPE), null);
    expect(warm.routes).toEqual(cold.routes);
  }, 60_000);
});

describe('výstupy vsi bez tras (villageExits)', () => {
  it('výstupy vsi bez tras – cesty ke kraji mapy, jedna na směr, opuštěná ne', () => {
    const s = village();
    const half = (LANDSCAPE.size * LANDSCAPE.cellSizeM) / 2;
    const edge = half - 12;
    s.roads = {
      ...emptyRoads(DAY),
      roads: [
        road(1, [
          { x: 0, z: 0 },
          { x: 0, z: edge },
        ]),
        road(2, [
          { x: 30, z: 0 },
          { x: 40, z: edge },
        ]),
        road(3, [
          { x: edge, z: 0 },
          { x: 0, z: 0 },
        ]),
        {
          ...road(4, [
            { x: 0, z: 0 },
            { x: 0, z: -edge },
          ]),
          abandoned: true,
        },
        road(5, [
          { x: 0, z: 0 },
          { x: 20, z: 20 },
        ]),
      ],
    };
    expect(villageExits(s, LANDSCAPE)).toEqual([
      { x: 0, z: edge },
      { x: edge, z: 0 },
    ]);
  });
});

describe('provoz cest ze sítě (Road.traffic)', () => {
  it('cesta k modle nese cesty za den domácností, slepá cesta jinam nic', () => {
    const s = withBuildings();
    s.cemeteries = [];
    s.pens = [];
    // cesta od obydlí na počátku k modle (vchod na předku – jih) a slepá odbočka na sever
    s.roads = {
      ...emptyRoads(DAY),
      roads: [
        road(
          1,
          [
            { x: 0, z: -6 },
            { x: 20, z: -24 },
          ],
          'idol:7',
        ),
        road(2, [
          { x: -40, z: 40 },
          { x: -40, z: 60 },
        ]),
      ],
    };
    const traffic = villageRoadTraffic(s, DAY + 1, LANDSCAPE, null);
    expect(traffic.get(1)).toBeGreaterThan(0);
    expect(traffic.get(2) ?? 0).toBe(0);
    // týž stav a den – týž provoz
    expect(villageRoadTraffic(structuredClone(s), DAY + 1, LANDSCAPE, null)).toEqual(traffic);
  }, 60_000);
});

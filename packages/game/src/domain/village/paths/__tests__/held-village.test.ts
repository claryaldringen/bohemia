import { describe, expect, it } from 'vitest';
import { length2 } from '../../../landscape';
import { villageEntrances } from '../building-entrances';
import { emptyRoads } from '../roads-form';
import { roadFullCondition } from '../road-condition';
import { pathVillageOf, settleVillageRoads } from '../village';
import { ROAD_ANCHORS } from '../../rules';
import type {
  Dwelling,
  LegacyRoadFields,
  Road,
  RoadPoint,
  VillageRoads,
  VillageState,
} from '../../types';
import { Y1, pen, village } from '../../__tests__/abandonment-fixtures';
import { LANDSCAPE } from '../../__tests__/paths-fixtures';

// Stav cest ve vsi drží stavby, ne provoz (building-paths.md – Pravidlo 3, Martin 5. 12. 2026:
// „ano“ – „Cesta zůstává, dokud stojí stavba, ke které vede. Zanikne-li stavba (stržení, rozpad),
// začne zarůstat kus, který vedl jen k ní“).

const START = Y1 - 30;

/** Vyšlapaná cesta po bodech. */
function road(id: number, points: RoadPoint[], to?: string): Road {
  return {
    id,
    points,
    bornDay: START - 365,
    grade: 'trodden',
    traffic: [0],
    spots: [],
    ...(to === undefined ? {} : { to }),
  };
}

/** Vchod stavby `key` ve vsi (paths.md – Vchody). */
function entranceOf(s: VillageState, key: string): RoadPoint {
  const e = villageEntrances(pathVillageOf(s, START, LANDSCAPE)).find((x) => x.key === key)!;
  return { x: e.x, z: e.z };
}

/** Bod na cm (konce cest se sdílejí po cm). */
const cm = (p: RoadPoint): RoadPoint => ({
  x: Math.round(p.x * 100) / 100,
  z: Math.round(p.z * 100) / 100,
});

/**
 * Ves se čtyřmi obydlími a ohradou 3: kmen A od brány obydlí 1 k uzlu U, odbočka B z U k bráně
 * obydlí 4 (`to` 'dwelling:4'), odbočka C z U k brance ohrady (`to` 'pen:3') a starší odbočka D
 * bez `to`, která končí u téže branky.
 */
function heldVillage(): { s: VillageState; gate: RoadPoint } {
  const s = village(START);
  s.pens = [pen(3)];
  const node: RoadPoint = { x: -30, z: -40 };
  const gate = cm(entranceOf(s, 'pen:3'));
  s.roads = {
    ...emptyRoads(START),
    roads: [
      road(1, [cm(entranceOf(s, 'dwelling:1')), node]),
      road(2, [node, cm(entranceOf(s, 'dwelling:4'))], 'dwelling:4'),
      road(3, [node, gate], 'pen:3'),
      // volný konec metr od branky (nesdílí konec s C)
      road(4, [node, { x: -40, z: -60 }, { x: gate.x + 1, z: gate.z }]),
    ],
    nextId: 5,
    settledDay: START,
  };
  return { s, gate };
}

const roadOf = (s: VillageState, id: number): Road => s.roads!.roads.find((r) => r.id === id)!;

describe('settleVillageRoads – stav cest z držení', () => {
  it('cesta s to drží i po posunu branky', () => {
    const { s, gate } = heldVillage();
    // nové obydlí jižně od ohrady – branka se otočí k němu
    const near: Dwelling = {
      id: 5,
      type: 'zemnice',
      builtDay: START - 10,
      condition: 1,
      position: { x: -82.5, z: -120, rotation: 0 },
    };
    s.dwellings = [...s.dwellings, near];
    const moved = entranceOf(s, 'pen:3');
    expect(length2(moved.x - gate.x, moved.z - gate.z)).toBeGreaterThan(ROAD_ANCHORS.entranceM + 1);
    settleVillageRoads(s, START + 400, LANDSCAPE);
    expect(s.roads!.settledDay).toBe(START + 400);
    expect(roadOf(s, 3).condition).toBeUndefined();
    expect(roadOf(s, 1).condition).toBeUndefined();
    // starší odbočka bez `to` u staré branky už vchod nemá – zarůstá
    expect(roadOf(s, 4).condition).toBeDefined();
  });

  it('zbořené obydlí – zarůstá jen jeho odbočka', () => {
    const { s } = heldVillage();
    s.dwellings = s.dwellings.filter((d) => d.id !== 4);
    s.people = s.people.filter((p) => p.dwellingId !== 4);
    settleVillageRoads(s, START + 365, LANDSCAPE);
    const branch = roadOf(s, 2);
    expect(branch.condition).toBeDefined();
    expect(branch.condition!.every((p) => p.c < roadFullCondition(branch))).toBe(true);
    expect(roadOf(s, 1).condition).toBeUndefined();
    expect(roadOf(s, 3).condition).toBeUndefined();
    // starší odbočka u branky stojící ohrady drží
    expect(roadOf(s, 4).condition).toBeUndefined();
  });

  it('bez settledDay sčítá od dne vyšlapanosti, návštěvy za tytéž dny', () => {
    const { s } = heldVillage();
    delete s.roads!.settledDay;
    (s.roads as VillageRoads & LegacyRoadFields).wear = { day: START + 100 };
    s.routes = {
      key: '',
      day: START,
      list: [
        {
          from: 'd:1',
          to: 'idol:7',
          purpose: 'visit',
          trips: 50,
          start: [0, 0],
          steps: '',
          visit: 'idol:7',
        },
      ],
    };
    s.dwellings = s.dwellings.filter((d) => d.id !== 4);
    settleVillageRoads(s, START + 130, LANDSCAPE);
    expect(s.roads!.visits!.byKey).toEqual([['idol:7', 50 * 30]]);
    const branch = roadOf(s, 2);
    expect(branch.condition![0]!.c).toBe(roadFullCondition(branch) - 30 * 100);
    // podruhé týž den nic
    const before = JSON.stringify(s.roads);
    settleVillageRoads(s, START + 130, LANDSCAPE);
    expect(JSON.stringify(s.roads)).toBe(before);
  });
});

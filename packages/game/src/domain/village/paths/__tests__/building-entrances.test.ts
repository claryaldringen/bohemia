import { describe, expect, it } from 'vitest';
import { standingBuildingKeys, villageEntrances } from '../building-entrances';
import {
  cemeteryEntrance,
  penGateToward,
  penSquaresEntrance,
  sacredEntrance,
  threshingFloorEntrance,
} from '../entrances';
import { gateOf } from '../network-grid';
import { villageBuildings } from '../network-search';
import type { PathVillage } from '../network-types';
import { Y1, cemetery, idol, pen, village } from '../../__tests__/abandonment-fixtures';
import { house } from '../../__tests__/paths-fixtures';

// Vchody staveb pro cesty ke stavbám (building-paths.md – Pravidlo 1: „Ke každé stavbě, kam se
// chodí (dnešní vchody staveb – paths.md, Vchody), vede cesta.“).

describe('villageEntrances', () => {
  it('vchod obydlí je brána gateOf, rozestavěné má klíč site:<id>', () => {
    const v: PathVillage = {
      dwellings: [house(1, 0, 0), house(2, 20, -5, 1.2), house(9, -20, 0, 0, { built: false })],
      fields: [],
    };
    const b = villageBuildings(v).dwellings;
    expect(villageEntrances(v)).toEqual([
      { key: 'dwelling:1', ...gateOf(b.get(1)!), built: true },
      { key: 'dwelling:2', ...gateOf(b.get(2)!), built: true },
      { key: 'site:9', ...gateOf(b.get(9)!), built: false },
    ]);
  });

  it('hřbitov, ohrada, humno a posvátná stavba – klíč jako hotové i rozestavěné', () => {
    const square = { cell: { x: 4, y: 4 }, x: -82.5, z: -82.5, size: 15 };
    const cemeterySquares = [{ cell: { x: 14, y: 8 }, x: 67.5, z: -22.5, size: 15 }];
    const v: PathVillage = {
      dwellings: [house(1, 0, 0)],
      fields: [],
      cemeteries: [{ id: 5, squares: cemeterySquares, built: false }],
      pens: [{ ...square, id: 3, built: false }],
      threshingFloors: [{ id: 6, position: { x: 30, z: 10, rotation: 0.5 }, built: true }],
      sacred: {
        oaks: [],
        groves: [],
        buildings: [
          { id: 7, kind: 'idol', position: { x: -10, z: 30, rotation: 0 }, built: true },
          { id: 8, kind: 'shrine', position: { x: 40, z: 40, rotation: 1 }, built: false },
        ],
      },
    };
    const at = (e: { x: number; z: number }): { x: number; z: number } => ({ x: e.x, z: e.z });
    const gate = cemeteryEntrance(v.cemeteries![0]!, v.dwellings)!;
    const penGate = penSquaresEntrance([square], penGateToward([square], v.dwellings));
    expect(villageEntrances(v).slice(1)).toEqual([
      { key: 'cemetery:5', ...at(gate), built: false },
      { key: 'pen:3', ...at(penGate), built: false },
      {
        key: 'threshing-floor:6',
        ...at(threshingFloorEntrance(v.threshingFloors![0]!.position)),
        built: true,
      },
      { key: 'idol:7', ...at(sacredEntrance(v.sacred!.buildings[0]!)), built: true },
      { key: 'shrine:8', ...at(sacredEntrance(v.sacred!.buildings[1]!)), built: false },
    ]);
  });

  it('hřbitov bez hotového obydlí vchod nemá', () => {
    const v: PathVillage = {
      dwellings: [house(9, 0, 0, 0, { built: false })],
      fields: [],
      cemeteries: [{ id: 5, squares: [{ cell: { x: 14, y: 8 }, x: 67.5, z: -22.5, size: 15 }] }],
    };
    expect(villageEntrances(v).map((e) => e.key)).toEqual(['site:9']);
  });
});

describe('standingBuildingKeys', () => {
  it('standingBuildingKeys – spadlá ohrada chybí', () => {
    const s = village();
    // ohrada 3 spadla (ve stavu už není), ohrada 6 se staví, humno 13 se staví
    s.pens = [pen(5), pen(6, { builtDay: null })];
    s.cemeteries = [cemetery(8), cemetery(9, { builtDay: null })];
    s.sacredBuildings = [idol(11, 30, 30, Y1 - 100)];
    s.threshingFloors = [
      { id: 12, position: { x: 40, z: 0, rotation: 0 }, builtDay: Y1 - 50 },
      { id: 13, position: { x: 50, z: 0, rotation: 0 }, builtDay: null },
    ];
    expect(standingBuildingKeys(s)).toEqual(
      new Set([
        'dwelling:1',
        'dwelling:2',
        'dwelling:3',
        'dwelling:4',
        'cemetery:8',
        'pen:5',
        'threshing-floor:12',
        'idol:11',
      ]),
    );
  });
});

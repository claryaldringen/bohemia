import { describe, expect, it } from 'vitest';
import {
  standingBuildingKeys,
  villageEntrances,
  villageStructurePoints,
} from '../building-entrances';
import {
  STRUCTURE_ENTRANCE_M,
  bridgeEntrance,
  cemeteryEntrance,
  churchEntrance,
  penGateToward,
  penSquaresEntrance,
  pierEntrance,
  quarryEntrance,
  sacredEntrance,
  threshingFloorEntrance,
} from '../entrances';
import { churchDoor, defaultChurchDims } from '../../buildings/church-geometry';
import type { Bridge, ChurchSite, Construction, VillageState } from '../../types';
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

/** Rozestavěná stavba druhu `kind` (první den práce za sebou). */
function structureSite(
  id: number,
  kind: Construction['kind'],
  extra: Partial<Construction>,
): Construction {
  return {
    id,
    kind,
    startedDay: Y1 - 10,
    cost: 100,
    done: 5,
    dwellingType: null,
    position: null,
    dwellingId: null,
    fieldId: null,
    ...extra,
  };
}

/** Staveniště kostela (bez práce na zdech – jen pro vchod). */
function churchSite(id: number, x: number, z: number): Construction {
  const church: ChurchSite = {
    type: 'chancel',
    dims: defaultChurchDims('chancel'),
    done: {},
    limeT: 0,
    kilnDone: 0,
    kiln: { x, z: z + 20 },
    sandPit: { x, z: z + 25 },
    quarryId: 1,
    quarryDistanceM: 0,
    stoneFromPileM3: 0,
    prepManDays: 0,
  };
  return structureSite(id, 'church', { position: { x, z, rotation: 0 }, church });
}

/** Ves s kostelem, molem, lomem a mostem – hotovými i rozestavěnými (Otázka 1 plánu). */
function structuresVillage(): VillageState {
  const s = village();
  s.manorId = 1;
  s.churches = [
    {
      id: 20,
      type: 'apse',
      dims: defaultChurchDims('apse'),
      position: { x: -60, z: 30, rotation: 0.4 },
      finishedDay: Y1 - 100,
    },
  ];
  s.piers = [
    { id: 30, position: { x: 30, z: 70, rotation: 0 }, builtDay: Y1 - 50 },
    { id: 31, position: { x: 60, z: 70, rotation: 0.2 }, builtDay: null },
  ];
  s.quarries = [{ outcropId: 77, x: 60, z: 0, rotation: 0, builtDay: Y1 - 40 }];
  const bridge = (id: number, extra: Partial<Bridge> = {}): Bridge => ({
    id,
    kind: 'wood',
    ends: [
      [20, 92],
      [20, 73],
    ],
    builtDay: Y1 - 30,
    ...extra,
  });
  s.bridges = [bridge(40), bridge(41, { goneDay: Y1 - 5, gone: 'flood' })];
  s.constructions = [
    churchSite(21, 50, -40),
    structureSite(22, 'quarry', {
      position: { x: -40, z: -60, rotation: 0.3 },
      quarryOutcrop: 78,
    }),
    structureSite(23, 'bridge', {
      bridge: {
        kind: 'stone',
        ends: [
          [-30, 74],
          [-30, 91],
        ],
      },
    }),
  ];
  return s;
}

describe('vchody kostela, mola, lomu a mostu (Otázka 1 plánu – Martin 5. 12. 2026)', () => {
  it('kostel – metr před průčelím lodi', () => {
    const position = { x: 10, z: -5, rotation: 0 };
    const dims = defaultChurchDims('chancel');
    const door = churchDoor('chancel', dims, position);
    // průčelí na západě (−x): loď délky 8 m, zeď kolem 1 m
    expect(door.outX).toBeCloseTo(-1, 9);
    expect(door.z).toBeCloseTo(-5, 9);
    expect(door.x).toBeLessThan(10 - 4);
    const e = churchEntrance({ type: 'chancel', dims, position });
    expect(e.x).toBeCloseTo(door.x - STRUCTURE_ENTRANCE_M, 9);
    expect(e.z).toBeCloseTo(-5, 9);
  });

  it('molo – metr za koncem na břehu, od vody', () => {
    // natočení 0 míří k vodě do +z – vchod na souši za pevným koncem
    const e = pierEntrance({ x: 30, z: 70, rotation: 0 });
    expect(e.x).toBeCloseTo(30, 9);
    expect(e.z).toBeCloseTo(70 - STRUCTURE_ENTRANCE_M, 9);
  });

  it('lom – okraj plochy nejblíž dvorci', () => {
    // plocha 8 × 8 m se středem (60, 0), dvorec v (0, 0) – západní okraj, metr před ním
    const e = quarryEntrance({ x: 60, z: 0, rotation: 0 }, { x: 0, z: 0 });
    expect(e.x).toBeCloseTo(60 - 4 - STRUCTURE_ENTRANCE_M, 9);
    expect(e.z).toBeCloseTo(0, 9);
    // dvorec šikmo – nejbližší bod okraje (roh)
    const corner = quarryEntrance({ x: 60, z: 0, rotation: 0 }, { x: 0, z: -100 });
    expect(corner.x).toBeCloseTo(55, 9);
    expect(corner.z).toBeCloseTo(-5, 9);
  });

  it('most – konec bližší dvorci', () => {
    const ends: [[number, number], [number, number]] = [
      [20, 92],
      [20, 73],
    ];
    expect(bridgeEntrance(ends, { x: 0, z: 0 })).toEqual({ x: 20, z: 73 });
    expect(bridgeEntrance(ends, { x: 0, z: 140 })).toEqual({ x: 20, z: 92 });
  });

  it('villageStructurePoints – hotové i rozestavěné, spadlý most bez vchodu', () => {
    const s = structuresVillage();
    const manor = { x: 0, z: 0 };
    const at = (e: { x: number; z: number }): { x: number; z: number } => ({ x: e.x, z: e.z });
    expect(villageStructurePoints(s)).toEqual([
      { key: 'church:20', ...at(churchEntrance(s.churches![0]!)), built: true },
      {
        key: 'church:21',
        ...at(
          churchEntrance({
            ...s.constructions[0]!.church!,
            position: { x: 50, z: -40, rotation: 0 },
          }),
        ),
        built: false,
      },
      { key: 'pier:30', ...at(pierEntrance(s.piers![0]!.position)), built: true },
      { key: 'pier:31', ...at(pierEntrance(s.piers![1]!.position)), built: false },
      { key: 'quarry:77', ...at(quarryEntrance({ x: 60, z: 0, rotation: 0 }, manor)), built: true },
      {
        key: 'quarry:78',
        ...at(quarryEntrance({ x: -40, z: -60, rotation: 0.3 }, manor)),
        built: false,
      },
      { key: 'bridge:40', x: 20, z: 73, built: true },
      { key: 'bridge:23', x: -30, z: 74, built: false },
    ]);
  });

  it('villageEntrances – kostel, molo, lom a most za posvátnými stavbami, před místy', () => {
    const v: PathVillage = {
      dwellings: [house(1, 0, 0)],
      fields: [],
      structures: [{ key: 'pier:30', x: 30, z: 69, built: true }],
      places: [{ key: 'water:1', x: 0, z: 74 }],
    };
    expect(villageEntrances(v).map((e) => e.key)).toEqual(['dwelling:1', 'pier:30', 'water:1']);
  });
});

describe('standingBuildingKeys', () => {
  it('kostel, hotové molo, lom a stojící most – spadlý most a rozestavěné chybí', () => {
    const keys = standingBuildingKeys(structuresVillage());
    for (const k of ['church:20', 'pier:30', 'quarry:77', 'bridge:40']) {
      expect(keys.has(k)).toBe(true);
    }
    for (const k of ['church:21', 'pier:31', 'quarry:78', 'bridge:41', 'bridge:23']) {
      expect(keys.has(k)).toBe(false);
    }
  });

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

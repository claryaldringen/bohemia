import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../calendar';
import { SURFACE_CODES, type Landscape, type StreamPoint } from '../../landscape';
import { yearWeather } from '../../village/disasters/weather';
import type { Bridge, Road, VillageState } from '../../village/types';
import { village } from '../../village/__tests__/kin-fixtures';
import { applyRaidResult, noLoot, type RaidResult } from '../raid-apply';
import type { BattleState, BattleField, Fighter } from '../battle';
import { bridgeBurnStep, startBridgeBurns } from '../bridge-burn';
import type { CampaignState } from '../campaign-types';
import {
  MARCH_BRIDGE,
  MARCH_FORD,
  MARCH_GRID_VERSION,
  MARCH_ROAD,
  mapFordsClosed,
  marchBridgesOf,
  marchCellAt,
  marchGrid,
  MarchGridMemo,
  withoutBridges,
  type MarchGrid,
  type Pos,
} from '../march-grid';
import { marchPath, type MarchPath } from '../march';
import { WAR } from '../rules-war';

// Most a zatopené brody v mřížce pochodu (plán mostů – Úloha 17, Rozhodnutí plánu 14, 16, 18):
// vojsko přejde řeku po mostě, zatopeným brodem ne; útočník zapálí dřevěný most bez obránců.

const SIZE = 128;

/** Rovná louka bez překážek s potokem `stream`. */
function flat(stream: StreamPoint[]): Landscape {
  const surface = new Uint8Array(SIZE * SIZE).fill(SURFACE_CODES.meadow);
  return {
    size: SIZE,
    cellSizeM: 15,
    heights: new Float32Array(SIZE * SIZE),
    surface,
    fertility: new Uint8Array(SIZE * SIZE),
    villageSite: { x: 64, y: 64 },
    stream,
    obstacleLayer: null,
  };
}

/** Potok od jihu k severu ve sloupci políček 64 (voda x ≈ 3–12 m); brod v řádcích 100–104. */
function northStream(): StreamPoint[] {
  const points: StreamPoint[] = [];
  for (let y = 0; y < SIZE; y++) {
    const shallow = y >= 100 && y <= 104;
    const half = shallow ? 0.12 : 0.3;
    points.push({ x: 64, y, halfWidthLeft: half, halfWidthRight: half, level: 0, shallow });
  }
  return points;
}

const land = flat(northStream());
const A: Pos = { x: -200, z: 0 };
const B: Pos = { x: 200, z: 0 };
/** Most napříč potokem v z = 0. */
const ENDS: [[number, number], [number, number]] = [
  [-6, 0],
  [21, 0],
];

/** Buňky, kterými trasa vede (vzorky po 0,25 m). */
function crossed(g: MarchGrid, p: MarchPath): number[] {
  const cells = new Set<number>();
  for (let k = 1; k < p.points.length; k++) {
    const a = p.points[k - 1]!;
    const b = p.points[k]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25));
    for (let s = 0; s <= n; s++) {
      cells.add(marchCellAt(g, { x: a.x + ((b.x - a.x) * s) / n, z: a.z + ((b.z - a.z) * s) / n }));
    }
  }
  return [...cells];
}
const flagged = (g: MarchGrid, p: MarchPath, flag: number): number =>
  crossed(g, p).filter((c) => (g.flags[c]! & flag) !== 0).length;

const bridge = (over: Partial<Bridge> = {}): Bridge => ({
  id: 1,
  kind: 'wood',
  ends: ENDS,
  builtDay: 10,
  ...over,
});
const withBridges = (bridges: Bridge[], roads: Road[] = []): VillageState => {
  const v = village([], []);
  v.bridges = bridges;
  if (roads.length > 0) v.roads = { roads } as unknown as VillageState['roads'];
  return v;
};

describe('most a brody v mřížce pochodu', () => {
  it('verze mřížky 3 – uložené úseky tažení se přeplánují', () => {
    expect(MARCH_GRID_VERSION).toBe(3);
  });

  it('bez mostu jde vojsko brodem; za povodně brod zavřený – cíl za potokem nedosažitelný', () => {
    const open = marchGrid(land, null, null);
    const path = marchPath(open, A, B)!;
    expect(flagged(open, path, MARCH_FORD)).toBeGreaterThan(0);
    expect(path.lengthM).toBeGreaterThan(1000);
    const flooded = marchGrid(land, null, null, { fordsClosed: true });
    const ford = marchCellAt(flooded, { x: 7.5, z: (102 - 64 + 0.5) * 15 });
    expect(flooded.flags[ford]! & MARCH_FORD).toBe(MARCH_FORD);
    expect(flooded.pace[ford]).toBe(0);
    expect(marchPath(flooded, A, B)).toBeNull();
  });

  it('po mostě přes potok rovně, i za povodně; tempo jako vozová cesta', () => {
    for (const fordsClosed of [false, true]) {
      const grid = marchGrid(land, null, null, { bridges: [{ ends: ENDS }], fordsClosed });
      const path = marchPath(grid, A, B)!;
      expect(path.lengthM).toBeLessThan(420);
      expect(flagged(grid, path, MARCH_BRIDGE)).toBeGreaterThan(0);
      const mid = marchCellAt(grid, { x: 7.5, z: 0 });
      expect(grid.flags[mid]! & (MARCH_BRIDGE | MARCH_ROAD)).toBe(MARCH_BRIDGE | MARCH_ROAD);
      expect(grid.pace[mid]).toBeCloseTo(1.7);
    }
  });

  it('most vsi platí od dokončení do zániku', () => {
    const v = withBridges([bridge({ goneDay: 50, gone: 'flood' })]);
    expect(marchBridgesOf(v, 9)).toHaveLength(0);
    expect(marchBridgesOf(v, 10)).toHaveLength(1);
    expect(marchBridgesOf(v, 50)).toHaveLength(0);
    const mid = (day: number): number => {
      const g = marchGrid(land, null, v, { day, fordsClosed: true });
      return g.flags[marchCellAt(g, { x: 7.5, z: 0 })]! & MARCH_BRIDGE;
    };
    expect(mid(20)).toBe(MARCH_BRIDGE);
    expect(mid(50)).toBe(0);
  });

  it('zapálený most mřížku zavře (nová mřížka, vstup beze změny)', () => {
    const grid = marchGrid(land, null, null, { bridges: [{ ends: ENDS }], fordsClosed: true });
    const burned = withoutBridges(grid, land, [{ ends: ENDS }], true);
    expect(burned).not.toBe(grid);
    expect(withoutBridges(grid, land, [{ ends: ENDS }], true)).toBe(burned);
    expect(marchPath(burned, A, B)).toBeNull();
    expect(marchPath(grid, A, B)).not.toBeNull();
    expect(withoutBridges(grid, land, [])).toBe(grid);
  });

  it('pevná cesta podle stupně – vyšlapaná 1,5, upravená a vozová 1,7', () => {
    const road = (id: number, z: number, grade: Road['grade']): Road =>
      ({
        id,
        points: [
          { x: -300, z },
          { x: -100, z },
        ],
        bornDay: 0,
        grade,
        traffic: [],
        spots: [],
      }) as unknown as Road;
    const v = withBridges(
      [],
      [road(1, -300, 'trodden'), road(2, -400, 'improved'), road(3, -500, 'wagon')],
    );
    const g = marchGrid(land, null, v, { day: 1 });
    const pace = (z: number): number => g.pace[marchCellAt(g, { x: -200, z })]!;
    expect(pace(-300)).toBeCloseTo(WAR.pace.road);
    expect(pace(-400)).toBeCloseTo(1.7);
    expect(pace(-500)).toBeCloseTo(1.7);
  });

  it('povodeň mapy – ves podle svého počasí, mapa bez vsi podle seedu mapy', () => {
    const seed = 7;
    let year = 501;
    while (!yearWeather(seed, year).flood) year++;
    const flood = yearWeather(seed, year).flood!;
    const day = dayIndexOf({ year, month: flood.month, day: flood.day });
    expect(mapFordsClosed({ weatherSeed: seed }, null, day)).toBe(true);
    expect(mapFordsClosed({ weatherSeed: seed }, null, day - 1)).toBe(false);
    expect(mapFordsClosed({ weatherSeed: null }, null, day)).toBe(false);
    const v = village([], []);
    expect(mapFordsClosed({ weatherSeed: seed }, v, day)).toBe(false);
    v.weatherSeed = seed;
    expect(mapFordsClosed({}, v, day)).toBe(true);
  });

  it('paměť mřížek drží mapu bez vsi zvlášť za povodně', () => {
    const memo = new MarchGridMemo();
    const dry = memo.gridOf(land, null, null, 5);
    const wet = memo.gridOf(land, null, null, 6, undefined, true);
    expect(wet).not.toBe(dry);
    expect(memo.gridOf(land, null, null, 9)).toBe(dry);
    expect(memo.gridOf(land, null, null, 9, undefined, true)).toBe(wet);
  });
});

// --- Zapálení mostu v boji ----------------------------------------------------------------------

function fighter(id: string, side: 'attack' | 'defend', group: number, pos: Pos): Fighter {
  return { id, side, group, pos, state: 'fight' } as unknown as Fighter;
}

function field(bridges: BattleField['bridges']): BattleField {
  return {
    grid: marchGrid(land, null, null),
    geo: land,
    forts: [],
    day: 100,
    hoursPerTick: 1,
    fuel: [{ x: -20, z: 0 }],
    ...(bridges ? { bridges } : {}),
  };
}

function campaign(
  defender: Pos | null,
  kind: 'wood' | 'stone' = 'wood',
): {
  s: CampaignState;
  f: BattleField;
} {
  const fighters = [
    fighter('a:0', 'attack', 1, { x: -30, z: 5 }),
    fighter('a:1', 'attack', 1, { x: -30, z: -5 }),
    fighter('a:2', 'attack', 1, { x: -32, z: 0 }),
  ];
  if (defender) fighters.push(fighter('d:0', 'defend', 0, defender));
  const battle = {
    fighters,
    groups: [
      { side: 'attack', id: 1, order: 'attack-all', holdAt: null, entered: 3, broken: false },
    ],
    commander: 'a:0',
    deputy: null,
    closedGates: [],
    breaches: [],
    outcome: 'ongoing',
    ticks: 0,
    bridgeOrders: [{ group: 1, bridge: 1 }],
  } as unknown as BattleState;
  const s = {
    groups: [{ id: 1, order: 'attack-all', pos: { x: -30, z: 0 } }],
    battle,
  } as unknown as CampaignState;
  return { s, f: field([{ id: 1, kind, ends: ENDS }]) };
}

/** Takty boje: muži skupiny stojí u konce mostu (rozkaz „držet místo“ je tam pošle). */
function burn(s: CampaignState, f: BattleField, ticks: number): void {
  startBridgeBurns(s, f);
  for (const x of s.battle!.fighters) if (x.side === 'attack') x.pos = { x: -6, z: 0 };
  for (let t = 0; t < ticks; t++) bridgeBurnStep(s.battle!, f);
}

describe('rozkaz „Zapálit most“', () => {
  it('bez obránce u mostu útočníci most zapálí – skupina drží místo u konce mostu', () => {
    const { s, f } = campaign(null);
    burn(s, f, 1);
    expect(s.groups[0]!.order).toBe('hold-place');
    expect(s.groups[0]!.holdAt).toEqual({ x: -6, z: 0 });
    const job = s.battle!.bridgeBurns![0]!;
    // otepi 16 mužohodin (dříví 14 m – bez násobku) a hoření 8 h se 2 přikládajícími
    expect(job.need).toEqual({ fuel: 16, burn: 16 });
    burn(s, f, 20);
    expect(s.battle!.bridgesBurned).toEqual([1]);
    expect(s.battle!.bridgeBurns).toBeUndefined();
  });

  it('s obráncem do 30 m od mostu nehoří; po kouscích = vcelku', () => {
    const guarded = campaign({ x: 10, z: 25 });
    burn(guarded.s, guarded.f, 40);
    expect(guarded.s.battle!.bridgesBurned).toBeUndefined();
    expect(guarded.s.battle!.bridgeBurns![0]!.done).toBe(0);
    const far = campaign({ x: 10, z: 40 });
    burn(far.s, far.f, 40);
    expect(far.s.battle!.bridgesBurned).toEqual([1]);

    const whole = campaign(null);
    burn(whole.s, whole.f, 13);
    const parts = campaign(null);
    burn(parts.s, parts.f, 6);
    const copy = structuredClone(parts.s);
    for (let t = 0; t < 7; t++) bridgeBurnStep(copy.battle!, parts.f);
    expect(copy.battle).toEqual(whole.s.battle);
  });

  it('kamenný most zapálit nejde', () => {
    const { s, f } = campaign(null, 'stone');
    burn(s, f, 40);
    expect(s.battle!.bridgeBurns).toBeUndefined();
    expect(s.battle!.bridgesBurned).toBeUndefined();
    expect(s.groups[0]!.order).toBe('attack-all');
  });

  it('ves ztratí zapálený most – zanikl ohněm, kronika', () => {
    const v = withBridges([bridge(), bridge({ id: 2, kind: 'stone' })]);
    const result: RaidResult = {
      campaignId: 'c',
      leader: 'Bořivoj',
      declared: true,
      fallen: [],
      wounded: [],
      led: [],
      loot: noLoot(),
      pitsFound: [],
      bridgesBurned: [1, 2],
    };
    const events = applyRaidResult(v, 120, result);
    expect(v.bridges![0]).toMatchObject({ goneDay: 120, gone: 'burned' });
    expect(v.bridges![1]!.goneDay).toBeUndefined();
    expect(events.filter((e) => e.kind === 'bridge-lost')).toEqual([
      { day: 120, kind: 'bridge-lost', bridgeId: 1, bridge: 'wood', cause: 'burned' },
    ]);
  });
});

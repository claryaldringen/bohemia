import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NO_OBSTACLE_CHANGES,
  SURFACE_CODES,
  packObstacles,
  polygonsOverlap,
  rectangleCorners,
  type Landscape,
  type ObstacleChanges,
  type ObstacleKind,
  type ObstacleLayer,
  type Point,
} from '@bohemia/game';
import type { SceneVillage } from '../../village-view';
import * as layout from '../log-pile-layout';
import { LogPileSites, type PlacedLogPiles } from '../log-pile-sites';
import { distanceToPolyline } from '../village-picking';
import * as reference from './log-pile-reference';

// počítadla hledání – kolikrát `LogPileSites` místo hledal (výsledek dál z původních funkcí)
vi.mock('../log-pile-layout', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../log-pile-layout')>();
  return {
    ...actual,
    logStackSite: vi.fn(actual.logStackSite),
    logPileSite: vi.fn(actual.logPileSite),
  };
});

const SIZE = 32;
const CELL = 15;
/** Střed políčka (x, y) ve světě – krajina 32 × 32 po 15 m se středem v počátku. */
const center = (x: number, y: number): { x: number; z: number } => ({
  x: -240 + (x + 0.5) * CELL,
  z: -240 + (y + 0.5) * CELL,
});

/** Náhoda ze seedu – každý případ je pořád stejný. */
function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s / 4294967296;
  };
}

interface World {
  landscape: Landscape;
  layer: ObstacleLayer;
  changes: ObstacleChanges;
  height: (x: number, z: number) => number;
  village: SceneVillage;
}

/**
 * Náhodná ves: voda, pole (i natočené díly), hřbitov, obydlí (i s pozemkem), cesty, stromy, pařezy
 * a keře (i pokácené a dorůstající), hromady klád u lesa, u cesty i u obydlí a kopcovitý terén.
 */
function randomWorld(seed: number): World {
  const r = random(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
  const near = (spread: number): number => (r() * 2 - 1) * spread;
  const surface = Uint8Array.from({ length: SIZE * SIZE }, () =>
    r() < 0.06 ? SURFACE_CODES.water : r() < 0.5 ? SURFACE_CODES.forest : SURFACE_CODES.meadow,
  );
  const landscape: Landscape = {
    size: SIZE,
    cellSizeM: CELL,
    heights: new Float32Array(SIZE * SIZE),
    surface,
    fertility: new Uint8Array(SIZE * SIZE).fill(50),
    villageSite: { x: 16, y: 16 },
    stream: [],
    obstacleLayer: null,
  };
  const part = (x: number, y: number, rotation?: number) => ({
    cell: { x, y },
    ...center(x, y),
    size: CELL,
    stage: 'founding' as const,
    ...(rotation === undefined ? {} : { rotation }),
  });
  const cell = (): number => 12 + Math.floor(r() * 8);
  const fields = Array.from({ length: 1 + Math.floor(r() * 4) }, (_, id) => ({
    id: id + 1,
    parts: Array.from({ length: Math.floor(r() * 7) }, () =>
      part(cell(), cell(), r() < 0.2 ? 0.4 : undefined),
    ),
  }));
  // velký blok polí – hromady uprostřed nemají v dosahu místo
  const block = { x: 4 + Math.floor(r() * 20), y: 4 + Math.floor(r() * 20) };
  const blockParts = [];
  for (let x = block.x - 3; x <= block.x + 3; x++) {
    for (let y = block.y - 3; y <= block.y + 3; y++) if (r() < 0.97) blockParts.push(part(x, y));
  }
  fields.push({ id: 9, parts: blockParts });
  const cemeteries = r() < 0.5 ? [{ id: 1, squares: [part(cell(), cell())] }] : [];
  const dwellings = Array.from({ length: 1 + Math.floor(r() * 3) }, (_, i) => {
    const x = near(60);
    const z = near(60);
    return {
      id: i + 1,
      type: 'zemnice' as const,
      position: { x, z, rotation: r() * 6 },
      built: true,
      progress: 1,
      ...(r() < 0.4 ? { plot: { x, z, size: 18 } } : {}),
    };
  });
  const roads = Array.from({ length: Math.floor(r() * 4) }, (_, id) => {
    let x = near(80);
    let z = near(80);
    const points = [{ x, z }];
    for (let k = 0; k < 1 + Math.floor(r() * 4); k++) {
      x += near(30);
      z += near(30);
      points.push({ x, z });
    }
    return { id: id + 1, grade: 'path' as const, points };
  });
  const kinds: ObstacleKind[] = ['tree', 'tree', 'tree', 'stump', 'shrub', 'stone', 'boulder'];
  const obstacles = Array.from({ length: 300 + Math.floor(r() * 900) }, (_, i) => ({
    id: i + 1,
    kind: pick(kinds),
    look: 'oak-1' as const,
    x: near(110),
    z: near(110),
    rotation: 0,
    scale: 1,
  }));
  const layer = packObstacles(obstacles, SIZE, CELL);
  const ids = obstacles.map((o) => o.id);
  const changes: ObstacleChanges = {
    removed: ids.filter(() => r() < 0.15),
    stumps: ids.filter(() => r() < 0.1),
    saplings: ids.filter(() => r() < 0.05),
  };
  const logStacks = Array.from({ length: Math.floor(r() * 12) }, (_, i) => {
    const inBlock = r() < 0.25 ? center(block.x, block.y) : null;
    const x = inBlock ? inBlock.x + near(10) : near(80);
    const z = inBlock ? inBlock.z + near(10) : near(80);
    return {
      id: 100 + i,
      fieldId: 0,
      x,
      z,
      logs: r() < 0.1 ? 0 : 1 + Math.floor(r() * 60),
      ...(r() < 0.3 ? { road: { x: x + near(5), z: z + near(5) } } : {}),
      ...(r() < 0.15 ? { dwellingId: pick(dwellings).id } : {}),
    };
  });
  const a = r() * 6;
  const height = (x: number, z: number): number =>
    0.9 * Math.sin(x / 7 + a) + 0.7 * Math.cos(z / 5 - a);
  const village = {
    dwellings,
    fields,
    cemeteries,
    roads,
    logStacks,
    woodLogs: r() < 0.5 ? 0 : 30,
    stoneStacks:
      r() < 0.4
        ? [{ id: 1, m3: 6, x: 0, z: 0, site: { x: near(50), z: near(50), rotation: 0 } }]
        : [],
  } as unknown as SceneVillage;
  return { landscape, layer, changes, height, village };
}

/**
 * Původní `LogPile.update` (main 340fdf00b) při prvním kreslení – všechna místa hledaná znovu
 * původními funkcemi.
 */
function referencePiles(world: World): PlacedLogPiles {
  const { landscape, layer, changes, height, village } = world;
  const count = village.woodLogs ?? 0;
  const main = reference.logPileSite(landscape, village, layer, changes);
  const loose = main && count > 0 ? main : null;
  const occupied: Point[][] = loose ? [layout.pileCorners(loose)] : [];
  occupied.push(...layout.stoneFootprints(village));
  const ids = new Set(village.dwellings.map((d) => d.id));
  const atHome = (s: { dwellingId?: number }): boolean =>
    s.dwellingId !== undefined && ids.has(s.dwellingId);
  const stacks: PlacedLogPiles['stacks'] = [];
  for (const stack of [...(village.logStacks ?? [])].sort((a, b) => +atHome(b) - +atHome(a))) {
    if (stack.logs <= 0) continue;
    const site =
      (atHome(stack)
        ? reference.logPileSite(landscape, village, layer, changes, stack.dwellingId ?? null)
        : null) ??
      reference.logStackSite(landscape, village, layer, changes, stack, null, occupied, height);
    if (!site) continue;
    occupied.push(layout.pileCorners(site));
    stacks.push({ id: stack.id, site, logs: stack.logs });
  }
  return { loose: loose ? { site: loose, count } : null, stacks };
}

const sites = (world: World): LogPileSites =>
  new LogPileSites({
    landscape: world.landscape,
    layer: world.layer,
    groundHeight: world.height,
  });

describe('LogPileSites – místa jako původní hledání (srovnání s main 340fdf00b)', () => {
  it('náhodné vsi: první kreslení dá přesně tatáž místa všech hromad', () => {
    let placed = 0;
    let missing = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const world = randomWorld(seed);
      const expected = referencePiles(world);
      expect(sites(world).update(world.village, world.changes), `seed ${seed}`).toEqual(expected);
      placed += expected.stacks.length;
      missing += (world.village.logStacks ?? []).filter((s) => s.logs > 0).length;
    }
    missing -= placed;
    // srovnání pokrývá hromady s místem i bez místa
    expect(placed).toBeGreaterThan(100);
    expect(missing, `${placed} s místem`).toBeGreaterThan(20);
  });

  it('náhodné kotvy, předchozí místa a obsazené půdorysy: logStackSite, stoneStackSite a logPileSite jako dřív', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const world = randomWorld(seed);
      const { landscape, layer, changes, height, village } = world;
      const r = random(seed * 7919);
      const occupied: Point[][] = [];
      for (let k = 0; k < 6; k++) {
        const anchor = {
          x: (r() * 2 - 1) * 90,
          z: (r() * 2 - 1) * 90,
          ...(r() < 0.3 ? { road: { x: (r() * 2 - 1) * 90, z: (r() * 2 - 1) * 90 } } : {}),
        };
        const previous =
          r() < 0.4
            ? { x: anchor.x + r() * 6 - 3, z: anchor.z + r() * 6 - 3, rotation: r() * 6, stacks: 2 }
            : null;
        const args = [landscape, village, layer, changes, anchor] as const;
        const site = layout.logStackSite(...args, previous, occupied, height);
        expect(site).toEqual(reference.logStackSite(...args, previous, occupied, height));
        const radius = 1 + r() * 3;
        expect(layout.stoneStackSite(...args, radius, null, occupied, height)).toEqual(
          reference.stoneStackSite(...args, radius, null, occupied, height),
        );
        if (site && r() < 0.6) occupied.push(layout.pileCorners(site));
      }
      for (const home of [null, ...village.dwellings.map((d) => d.id)]) {
        expect(layout.logPileSite(landscape, village, layer, changes, home)).toEqual(
          reference.logPileSite(landscape, village, layer, changes, home),
        );
      }
    }
  });
});

describe('LogPileSites – hledá znovu jen při změně, hromada nezůstane na nové stavbě, poli ani cestě', () => {
  const landscape: Landscape = {
    size: SIZE,
    cellSizeM: CELL,
    heights: new Float32Array(SIZE * SIZE),
    surface: new Uint8Array(SIZE * SIZE).fill(SURFACE_CODES.meadow),
    fertility: new Uint8Array(SIZE * SIZE).fill(50),
    villageSite: { x: 16, y: 16 },
    stream: [],
    obstacleLayer: null,
  };
  const layer = packObstacles([], SIZE, CELL);
  const part = (x: number, y: number) => ({
    cell: { x, y },
    ...center(x, y),
    size: CELL,
    stage: 'founding' as const,
  });
  const dwelling = {
    id: 1,
    type: 'zemnice' as const,
    position: { x: -200, z: -200, rotation: 0 },
    built: true,
    progress: 1,
  };
  /** Hromada u lesa uprostřed políčka (20, 20) a druhá, která místo nemá (celé okolí je pole). */
  const free = { id: 7, fieldId: 0, logs: 20, ...center(20, 20) };
  const boxedIn = { id: 8, fieldId: 0, logs: 20, ...center(8, 8) };
  const around = [];
  for (let x = 5; x <= 11; x++) for (let y = 5; y <= 11; y++) around.push(part(x, y));
  const base = {
    dwellings: [dwelling],
    fields: [{ id: 1, parts: around }],
    roads: [],
    logStacks: [free, boxedIn],
    woodLogs: 0,
  } as unknown as SceneVillage;
  const corners = (site: layout.LogPileSite): Point[] => layout.pileCorners(site);
  const stackSite = vi.mocked(layout.logStackSite);
  let piles: LogPileSites;
  let first: PlacedLogPiles;

  beforeEach(() => {
    piles = new LogPileSites({ landscape, layer, groundHeight: () => 0 });
    first = piles.update(base, NO_OBSTACLE_CHANGES);
    stackSite.mockClear();
  });

  it('volná hromada má místo, zavřená mezi poli ne', () => {
    expect(first.stacks.map((s) => s.id)).toEqual([7]);
  });

  it('stejná ves znovu (nový objekt ze serveru) – nic se nehledá, místa zůstanou', () => {
    const again = piles.update(structuredClone(base), NO_OBSTACLE_CHANGES);
    expect(stackSite).not.toHaveBeenCalled();
    expect(again).toEqual(first);
  });

  it('přibude díl pole jinde – místo se jen ověří, hromada bez místa se nehledá', () => {
    const more = {
      ...base,
      fields: [...base.fields, { id: 2, parts: [part(28, 28)] }],
    } as SceneVillage;
    expect(piles.update(more, NO_OBSTACLE_CHANGES)).toEqual(first);
    expect(stackSite.mock.calls.map((call) => call[4])).toEqual([free]);
  });

  it('nové pole přes hromadu – hromada se přesune mimo něj', () => {
    const site = first.stacks[0]!.site;
    const under = { cell: { x: 20, y: 20 }, ...center(20, 20) };
    const covered = {
      ...base,
      fields: [...base.fields, { id: 2, parts: [{ ...part(20, 20), ...under }] }],
    } as SceneVillage;
    const moved = piles.update(covered, NO_OBSTACLE_CHANGES).stacks[0]!.site;
    expect(moved).not.toEqual(site);
    const square = rectangleCorners(under.x, under.z, CELL, CELL, 0);
    expect(polygonsOverlap(corners(moved), square)).toBe(false);
  });

  it('prodloužená cesta přes hromadu (počet cest stejný) – hromada se přesune od cesty', () => {
    const site = first.stacks[0]!.site;
    const short = [
      { x: 150, z: 150 },
      { x: 170, z: 150 },
    ];
    const road = (points: { x: number; z: number }[]): SceneVillage =>
      ({ ...base, roads: [{ id: 1, grade: 'path', points }] }) as unknown as SceneVillage;
    const withRoad = road(short);
    expect(piles.update(withRoad, NO_OBSTACLE_CHANGES).stacks[0]!.site).toEqual(site);
    const long = [...short, { x: site.x, z: site.z }, { x: site.x - 40, z: site.z }];
    const extended = road(long);
    const moved = piles.update(extended, NO_OBSTACLE_CHANGES).stacks[0]!.site;
    expect(moved).not.toEqual(site);
    for (const [x, z] of corners(moved)) {
      expect(distanceToPolyline({ x, z }, long)).toBeGreaterThanOrEqual(3);
    }
  });

  it('nové obydlí na hromadě – hromada se přesune mimo jeho plochu', () => {
    const site = first.stacks[0]!.site;
    const built = {
      ...base,
      dwellings: [
        dwelling,
        { ...dwelling, id: 2, position: { x: site.x, z: site.z, rotation: 0 } },
      ],
    } as SceneVillage;
    const moved = piles.update(built, NO_OBSTACLE_CHANGES).stacks[0]!.site;
    expect(moved).not.toEqual(site);
    expect(polygonsOverlap(corners(moved), rectangleCorners(site.x, site.z, 6, 6, 0))).toBe(false);
  });

  it('pole zmizí – hromada bez místa ho najde hned (jako při hledání všeho znovu)', () => {
    const cleared = { ...base, fields: [] } as SceneVillage;
    const placed = piles.update(cleared, NO_OBSTACLE_CHANGES);
    expect(placed.stacks.map((s) => s.id)).toEqual([7, 8]);
    expect(placed).toEqual(
      sites({
        landscape,
        layer,
        changes: NO_OBSTACLE_CHANGES,
        height: () => 0,
        village: cleared,
      }).update(cleared, NO_OBSTACLE_CHANGES),
    );
  });

  it('padají stromy – hromada bez místa hledá znovu jen jednou za 12 pokácených', () => {
    const felled = (n: number): ObstacleChanges => ({
      ...NO_OBSTACLE_CHANGES,
      removed: Array.from({ length: n }, (_, i) => 10_000 + i),
    });
    piles.update(base, felled(11));
    expect(stackSite).not.toHaveBeenCalled();
    piles.update(base, felled(12));
    expect(stackSite.mock.calls.map((call) => call[4])).toEqual([boxedIn]);
  });
});

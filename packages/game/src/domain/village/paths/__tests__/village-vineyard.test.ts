import { describe, expect, it } from 'vitest';
import { foundVillage } from '../../core/actions';
import { NO_OBSTACLE_CHANGES } from '../../core/obstacles';
import type { OrchardSquare, TileCell, VillageState, VineyardSquare } from '../../types';
import { house, LANDSCAPE, pathTestTerrain } from '../../__tests__/paths-fixtures';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import { cartGrid } from '../cart';
import { cartGridKey } from '../cart-memo';
import { computePathNetwork, pathNetworkKey } from '../network';
import { villageGrid } from '../network-grid';
import { villageBuildings } from '../network-search';
import type { PathSquare, PathVillage } from '../network-types';
import { junctionLandmark } from '../road-landmarks';
import { ringBuildingPoints } from '../roads-tidy';
import { plantingBlocker } from '../roads-trees';
import {
  pathVillageOf,
  refreshWalkDistances,
  routeMapKey,
  villagePathNetwork,
  walkLayoutHash,
} from '../village';
import { wagonRoadGrid } from '../wagon-route';
import { CELL_SIZE_M, LANDSCAPE_SIZE } from '../../../landscape';
import { squareCenter } from '../../placement/square-grid';
import { pathWindowFor } from '../terrain';

// Vinice v síti pěšin (wine.md; plán vína, Úloha 6): čtverce vinice jsou v síti jako čtverce sadu –
// chůze přes ně pomalejší, vůz neprojede, zavedené místo a práce dne, vzdálenost chůze z obydlí.
// Ves bez vinice má klíče i síť bit po bitu jako dřív.

/** FNV-1a nad bajty pole – otisk mřížky (bit po bitu). */
function digest(a: Float32Array | Uint8Array): string {
  const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let h = 0x811c9dc5;
  for (const b of bytes) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Otisky mřížek vsi `v`: chodci, vozová cesta (neprůchodné a u plotu), vůz. */
function gridDigests(v: PathVillage): Record<string, string> {
  const terrain = pathTestTerrain();
  const walk = villageGrid({ village: v, terrain }, villageBuildings(v).all);
  const wagon = wagonRoadGrid({ village: v, terrain, layer: null, changes: NO_OBSTACLE_CHANGES });
  const cart = cartGrid({ village: v, terrain });
  return {
    walk: digest(walk.base),
    walkVillage: digest(walk.village),
    wagonBlocked: digest(wagon.blocked),
    wagonNear: digest(wagon.nearFence),
    cart: digest(cart.cost),
  };
}

/** Čtverec (políčko 15 m) se středem v (x, z) – středy políček leží na −142,5 + 15 k. */
const square = (x: number, z: number): PathSquare => ({
  cell: { x: Math.round((x + 142.5) / 15), y: Math.round((z + 142.5) / 15) },
  x,
  z,
  size: 15,
});

const SQUARES = [square(52.5, -7.5), square(67.5, -7.5), square(52.5, 7.5)];

const BASE: PathVillage = {
  dwellings: [house(1, 0, 0), house(2, 20, -30, 1)],
  fields: [],
};

const DAY = 40000;

/** Práce dne `manDays` na výsadbě `target` (sad nebo vinice s id 5). */
function labor(target: 'orchard' | 'vineyard', manDays: number): PathVillage['labor'] {
  return {
    day: DAY,
    month: 6,
    people: { children: 2, adults: 6, elders: 1 },
    shares: [{ target: { kind: target, id: 5 }, manDays }],
  };
}

const WITH_ORCHARD: PathVillage = { ...BASE, orchards: [{ id: 5, squares: SQUARES }] };
const WITH_VINEYARD: PathVillage = { ...BASE, vineyards: [{ id: 5, squares: SQUARES }] };

describe('vinice v mřížkách sítě jako sad', () => {
  it('chodci, vozová cesta i vůz – bit po bitu jako se sadem na týchž čtvercích', () => {
    const vineyard = gridDigests(WITH_VINEYARD);
    expect(vineyard).toEqual(gridDigests(WITH_ORCHARD));
    // a vinice v mřížce opravdu je (bez ní jiné mřížky)
    const plain = gridDigests(BASE);
    expect(vineyard.walk).not.toBe(plain.walk);
    expect(vineyard.wagonBlocked).not.toBe(plain.wagonBlocked);
    expect(vineyard.cart).not.toBe(plain.cart);
  });

  it('pěšina k vinici s prací dne vede jako k sadu (čáry i provoz stejné)', () => {
    const terrain = pathTestTerrain();
    const orchard = computePathNetwork({
      village: { ...WITH_ORCHARD, labor: labor('orchard', 4) },
      terrain,
      keepRoutes: true,
    });
    const vineyard = computePathNetwork({
      village: { ...WITH_VINEYARD, labor: labor('vineyard', 4) },
      terrain,
      keepRoutes: true,
    });
    expect(vineyard.lines.length).toBeGreaterThan(0);
    expect(vineyard.lines).toEqual(orchard.lines);
    expect(digest(vineyard.traffic.values)).toBe(digest(orchard.traffic.values));
    expect(vineyard.trips).toBe(orchard.trips);
    // cíl trasy nese druh místa – vinice, ne sad
    const targets = (n: typeof orchard): string[] => (n.routes ?? []).map((r) => r.to);
    expect(targets(vineyard)).toContain('vineyard:5');
    expect(targets(vineyard)).toEqual(
      targets(orchard).map((to) => (to === 'orchard:5' ? 'vineyard:5' : to)),
    );
  });

  it('klíč sítě a klíč mřížky vozu vinici nesou; prázdný seznam vinic klíč nemění', () => {
    const window = pathWindowFor(LANDSCAPE, { minX: -150, minZ: -150, maxX: 150, maxZ: 150 });
    expect(pathNetworkKey(WITH_VINEYARD)).not.toBe(pathNetworkKey(BASE));
    expect(pathNetworkKey({ ...BASE, vineyards: [] })).toBe(pathNetworkKey(BASE));
    expect(cartGridKey(WITH_VINEYARD, window, null)).not.toBe(cartGridKey(BASE, window, null));
    // vinice a sad na týchž čtvercích – jiný klíč (jiné místo práce)
    expect(pathNetworkKey(WITH_VINEYARD)).not.toBe(pathNetworkKey(WITH_ORCHARD));
  });

  it('okruh copánku bere čtverce vinice jako stavbu', () => {
    expect(ringBuildingPoints(WITH_VINEYARD)).toEqual(ringBuildingPoints(WITH_ORCHARD));
    expect(ringBuildingPoints(WITH_VINEYARD).length).toBe(ringBuildingPoints(BASE).length + 1);
  });
});

/** Ves s hotovou zemnicí v (0, 0). */
function settled(): VillageState {
  return withBuiltFirstDwelling(
    foundVillage({ seed: 7, day: DAY - 400, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
}

const CELLS: TileCell[] = SQUARES.map((s) => s.cell);
const FAR_CELLS: TileCell[] = [{ x: 15, y: 13 }];

function standSquare(cell: TileCell): OrchardSquare & VineyardSquare {
  const x = -142.5 + cell.x * 15;
  const z = -142.5 + cell.y * 15;
  return {
    cell,
    areaM2: 225,
    distanceM: Math.sqrt(x * x + z * z),
    plantingCost: 45,
    plantingDone: 45,
    plantedDay: DAY - 300,
  };
}

function withOrchard(s: VillageState, id: number, cells: readonly TileCell[]): VillageState {
  return { ...s, orchards: [...(s.orchards ?? []), { id, squares: cells.map(standSquare) }] };
}

function withVineyard(s: VillageState, id: number, cells: readonly TileCell[]): VillageState {
  return { ...s, vineyards: [...(s.vineyards ?? []), { id, squares: cells.map(standSquare) }] };
}

describe('vinice ve stavu vsi – vzdálenost chůze a klíče', () => {
  it('čtverce vinice dostanou vzdálenost chůze jako čtverce sadu na týchž políčkách', () => {
    const orchard = withOrchard(settled(), 5, CELLS);
    const vineyard = withVineyard(settled(), 5, CELLS);
    refreshWalkDistances(orchard, DAY, LANDSCAPE, null, true);
    refreshWalkDistances(vineyard, DAY, LANDSCAPE, null, true);
    const walks = vineyard.vineyards![0]!.squares.map((s) => s.walkDistanceM);
    expect(walks.every((w) => w !== undefined && w > 0)).toBe(true);
    expect(walks).toEqual(orchard.orchards![0]!.squares.map((s) => s.walkDistanceM));
    // po louce nejvýš vzdušnou čarou (zaokrouhleno dolů)
    vineyard.vineyards![0]!.squares.forEach((s) => {
      expect(s.walkDistanceM!).toBeLessThanOrEqual(s.distanceM + 1e-9);
    });
    // stálá trasa k vinici (zavedené místo)
    expect(vineyard.routes?.list.some((r) => r.to === 'vineyard:5')).toBe(true);
  });

  it('se sadem i vinicí – každý čtverec svou vzdálenost (vinice za sady)', () => {
    const s = withVineyard(withOrchard(settled(), 1, CELLS), 2, FAR_CELLS);
    refreshWalkDistances(s, DAY, LANDSCAPE, null, true);
    const near = s.orchards![0]!.squares.map((q) => q.walkDistanceM!);
    const far = s.vineyards![0]!.squares[0]!;
    expect(far.walkDistanceM).toBeDefined();
    expect(far.walkDistanceM!).toBeGreaterThan(Math.max(...near));
    expect(far.walkDistanceM!).toBeLessThanOrEqual(far.distanceM + 1e-9);
  });

  it('bez sítě (ves bez obydlí) se vzdálenosti vinice smažou jako u sadu', () => {
    const s = withVineyard(withOrchard(settled(), 1, CELLS), 2, FAR_CELLS);
    refreshWalkDistances(s, DAY, LANDSCAPE, null, true);
    expect(s.vineyards![0]!.squares[0]!.walkDistanceM).toBeDefined();
    s.dwellings = [];
    s.constructions = [];
    refreshWalkDistances(s, DAY, LANDSCAPE, null, true);
    expect(s.orchards![0]!.squares.every((q) => q.walkDistanceM === undefined)).toBe(true);
    expect(s.vineyards![0]!.squares.every((q) => q.walkDistanceM === undefined)).toBe(true);
  });

  it('nová vinice změní mapu tras i otisk vzdáleností – vzdálenosti se přeměří', () => {
    const s = withOrchard(settled(), 1, CELLS);
    refreshWalkDistances(s, DAY, LANDSCAPE, null, true);
    const mapKey = routeMapKey(s, DAY);
    const distanceKey = s.walkDistanceKey;
    const next = withVineyard(s, 2, FAR_CELLS);
    expect(routeMapKey(next, DAY)).not.toBe(mapKey);
    refreshWalkDistances(next, DAY, LANDSCAPE, null, true);
    expect(next.walkDistanceKey).not.toBe(distanceKey);
    expect(next.vineyards![0]!.squares[0]!.walkDistanceM).toBeDefined();
  });

  it('ves bez vinice: ves pro pěšiny bez klíče vinic, klíče a síť bit po bitu jako dřív', () => {
    const s = withOrchard(settled(), 1, CELLS);
    const village = pathVillageOf(s, DAY, LANDSCAPE);
    expect('vineyards' in village).toBe(false);
    // zlaté otisky spočítané kódem před vinicemi (ves se sadem)
    expect(routeMapKey(s, DAY)).toBe(GOLDEN.routeMapKey);
    expect(walkLayoutHash(pathNetworkKey(village))).toBe(GOLDEN.networkKey);
    expect(digest(new TextEncoder().encode(JSON.stringify(village)))).toBe(GOLDEN.village);
    refreshWalkDistances(s, DAY, LANDSCAPE, null, true);
    expect(s.walkDistanceKey).toBe(GOLDEN.walkDistanceKey);
    expect(s.walkLayoutKey).toBe(GOLDEN.walkLayoutKey);
    const network = villagePathNetwork(s, DAY, LANDSCAPE, null)!;
    expect(digest(network.traffic.values)).toBe(GOLDEN.traffic);
    expect(digest(new TextEncoder().encode(JSON.stringify(s.routes)))).toBe(GOLDEN.routes);
    expect(s.orchards![0]!.squares.map((q) => q.walkDistanceM)).toEqual(GOLDEN.orchardWalks);
  });
});

describe('vinice u cest a křižovatek', () => {
  it('strom u cesty ve vinici nevyroste (jako v sadu)', () => {
    const blocked = plantingBlocker(withVineyard(settled(), 2, FAR_CELLS), LANDSCAPE);
    const free = plantingBlocker(settled(), LANDSCAPE);
    const x = -142.5 + 15 * 15;
    const z = -142.5 + 13 * 15;
    expect(free(x, z)).toBe(false);
    expect(blocked(x, z)).toBe(true);
  });

  it('vinice je významné místo u křižovatky', () => {
    const s = withVineyard(settled(), 2, FAR_CELLS);
    // středy čtverců na mapě světa (pevná velikost krajiny sídla – road-landmarks.ts)
    const { x, z } = squareCenter({ size: LANDSCAPE_SIZE, cellSizeM: CELL_SIZE_M }, undefined, {
      x: 15,
      y: 13,
    });
    expect(junctionLandmark(s, { x: x + 10, z })).toEqual({
      kind: 'place',
      place: 'vineyard',
      at: 'at',
    });
  });
});

/** Zlaté otisky vsi se sadem bez vinice – kód před vinicemi (Úloha 6 plánu vína). */
const GOLDEN = {
  routeMapKey: '85339ba745918061',
  networkKey: '6828cd383032c484',
  village: 'c8704963',
  walkDistanceKey: '816fcecf5b7270e2',
  walkLayoutKey: '353e8e3c8401f45d',
  traffic: 'e0f80ab1',
  routes: '79b312d2',
  orchardWalks: [53, 67.9, 53],
};

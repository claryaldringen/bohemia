import { describe, expect, it } from 'vitest';
import type { MapSide } from '../../../landscape/skeleton/types';
import type { GridCell } from '../../../village/people/world-grid';
import {
  borderGates,
  createSkeletonCache,
  drainTarget,
  insideWorld,
  type SkeletonCache,
  skeletonSlice,
  trailEdgeExists,
  trailNode,
  trailPath,
  trailStops,
  upstreamSize,
  worldMask,
} from '../../skeleton';
import { cellFeatures } from '../features';
import { type Route, type RouteStep, worldRiverRoutes, worldTrailRoutes } from '../routes';
import { typicalTravelDays } from '../../travel-tempo';

// Cesty popisu světa po stezkách a po řece (world-description.md – Rozhodnutí plánu 8, 10): jen
// známá políčka, každé jednou, větve v pořadí N, E, S, W, konec na průsmyku a na hranici.

const SEEDS = [20270101, 1];
const SIDES: readonly MapSide[] = ['N', 'E', 'S', 'W'];
const STEP: Readonly<Record<MapSide, GridCell>> = {
  N: { x: 0, y: 1 },
  E: { x: 1, y: 0 },
  S: { x: 0, y: -1 },
  W: { x: -1, y: 0 },
};
const OPPOSITE: Readonly<Record<MapSide, MapSide>> = { N: 'S', E: 'W', S: 'N', W: 'E' };

const key = (c: GridCell): string => `${c.x},${c.y}`;
const add = (c: GridCell, side: MapSide): GridCell => ({
  x: c.x + STEP[side].x,
  y: c.y + STEP[side].y,
});
const days = typicalTravelDays;

/** Známá políčka – čtverec 2·half + 1 kolem `center`, jen uvnitř hranice. */
function square(seed: number, center: GridCell, half: number): Set<string> {
  const known = new Set<string>();
  for (let x = center.x - half; x <= center.x + half; x++) {
    for (let y = center.y - half; y <= center.y + half; y++) {
      if (insideWorld(seed, { x, y })) known.add(key({ x, y }));
    }
  }
  return known;
}

/** Všechny cesty stromu (cesta, pak její větve). */
function flatten(routes: readonly Route[]): Route[] {
  return routes.flatMap((r) => [r, ...flatten(r.branches)]);
}

function allSteps(routes: readonly Route[]): RouteStep[] {
  return flatten(routes).flatMap((r) => [...r.steps]);
}

/** Cesty po stezkách i po řece z `home` se sdílenou navštívenou množinou. */
function describeRoutes(
  seed: number,
  home: GridCell,
  known: ReadonlySet<string>,
  cache: SkeletonCache = createSkeletonCache(seed),
): { trails: Route[]; rivers: Route[]; visited: Set<string> } {
  const visited = new Set<string>();
  const trails = worldTrailRoutes(seed, home, known, visited, cache);
  const rivers = worldRiverRoutes(seed, home, known, visited, cache);
  return { trails, rivers, visited };
}

/** První políčko okna (po řádcích od středu), které splní podmínku. */
function findCell(pred: (cell: GridCell) => boolean, half = 40): GridCell {
  for (let r = 0; r <= half; r++) {
    for (let x = -r; x <= r; x++) {
      for (let y = -r; y <= r; y++) {
        if (Math.max(Math.abs(x), Math.abs(y)) !== r) continue;
        if (pred({ x, y })) return { x, y };
      }
    }
  }
  throw new Error('Políčko v okně není.');
}

/**
 * Projde strom cest stezky: každý krok soused předchozího po stezce, dny z počtu map (`fromMaps` + kroky), rozcestí se
 * větví do zbylých stran v pořadí N, E, S, W. Vrátí políčka, na která cesty s koncem `joined` vedou.
 */
function checkTrail(seed: number, route: Route, from: GridCell, fromMaps: number): GridCell[] {
  let at = from;
  let heading = route.leaves;
  const joinedTo: GridCell[] = [];
  route.steps.forEach((step, i) => {
    expect(step.cell).toEqual(add(at, heading));
    expect(step.days).toBe(days(fromMaps + i + 1));
    expect(step.features).toEqual(cellFeatures(seed, step.cell, createSkeletonCache(seed)));
    expect(trailStops(seed, step.cell).length).toBeGreaterThan(0);
    const onward = step.features.trailSides.filter((s) => s !== OPPOSITE[heading]);
    const last = i === route.steps.length - 1;
    if (!last) {
      expect(onward).toHaveLength(1);
      expect(step.features.gate).toBe(false);
      heading = onward[0]!;
    } else if (route.end === 'junction') {
      expect(route.branches.map((b) => b.leaves)).toEqual(onward);
      expect(onward.length).toBeGreaterThanOrEqual(2);
    } else if (route.end === 'trail-end') {
      expect(onward).toEqual([]);
    } else if (route.end === 'gate') {
      expect(step.features.gate).toBe(true);
    } else {
      expect(onward).toHaveLength(1);
      heading = onward[0]!;
    }
    at = step.cell;
  });
  if (route.end !== 'junction') expect(route.branches).toEqual([]);
  // dny k poslední známé mapě – poslední krok, bez kroku začátek cesty
  expect(route.reach).toBe(days(fromMaps + route.steps.length));
  const next = add(at, heading);
  if (route.end === 'joined') joinedTo.push(next);
  if (route.end === 'border') expect(insideWorld(seed, next)).toBe(false);
  const atMaps = fromMaps + route.steps.length;
  for (const branch of route.branches) joinedTo.push(...checkTrail(seed, branch, at, atMaps));
  return joinedTo;
}

/** Hlavní přítok podle výřezu – vtok s největším povodím, remíza N, E, S, W; null = pramen. */
function expectedInflow(seed: number, cell: GridCell, cache: SkeletonCache): GridCell | null {
  const inflows = (skeletonSlice(seed, cell, cache)?.rivers ?? []).filter((p) => p.flow === 'in');
  let best: GridCell | null = null;
  let bestSize = -1;
  for (const side of SIDES) {
    if (!inflows.some((p) => p.side === side)) continue;
    const n = add(cell, side);
    const size = upstreamSize(seed, n, cache);
    if (size > bestSize) {
      best = n;
      bestSize = size;
    }
  }
  return best;
}

/** Soutoky uvnitř hranice nalezené skenem světa (řídké – kolem středu žádný není). */
const CONFLUENCES: Readonly<Record<number, GridCell>> = {
  20270101: { x: -18, y: -1 },
  1: { x: -5, y: -24 },
};

/** Mapa uvnitř u hor, z níž řeka odtéká k průlomu (do hor). */
function riverExit(seed: number, cache: SkeletonCache): GridCell {
  const mask = worldMask(seed);
  for (let x = mask.bounds.minX; x <= mask.bounds.maxX; x++) {
    for (let y = mask.bounds.minY; y <= mask.bounds.maxY; y++) {
      if (!mask.inside({ x, y })) continue;
      if (cellFeatures(seed, { x, y }, cache).river?.downstream === null) return { x, y };
    }
  }
  throw new Error('Řeka z kotliny neodtéká.');
}

describe('worldTrailRoutes', () => {
  it.each(SEEDS)('jde po stezce a končí na prvním neznámém políčku (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    // mapa vsi se stezkou na sever, za ní aspoň čtyři mapy stezky bez rozcestí a průsmyku
    const home = findCell((cell) => {
      if (!cellFeatures(seed, cell, cache).trailSides.includes('N')) return false;
      const route = worldTrailRoutes(seed, cell, square(seed, cell, 6), new Set(), cache)[0]!;
      return (
        route.leaves === 'N' &&
        route.steps.length >= 4 &&
        route.steps.slice(0, 4).every((s) => s.features.trailSides.length === 2)
      );
    });
    const full = worldTrailRoutes(seed, home, square(seed, home, 6), new Set(), cache);
    const north = full.find((r) => r.leaves === 'N')!;
    checkTrail(seed, north, home, 0);
    expect(north.steps[0]!.cell).toEqual(add(home, 'N'));

    const known = new Set([key(home), ...north.steps.slice(0, 3).map((s) => key(s.cell))]);
    const visited = new Set<string>();
    const short = worldTrailRoutes(seed, home, known, visited, cache).find(
      (r) => r.leaves === 'N',
    )!;
    expect(short.steps).toEqual(north.steps.slice(0, 3));
    expect(short.end).toBe('unknown');
    expect(short.branches).toEqual([]);
    expect(visited.has(key(home))).toBe(true);
  });

  it.each(SEEDS)('na rozcestí se větví a žádné políčko se neopakuje (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    const home = findCell((c) => cellFeatures(seed, c, cache).trailSides.length >= 2);
    const known = square(seed, home, 30);
    const { trails, rivers, visited } = describeRoutes(seed, home, known, cache);
    const sides = cellFeatures(seed, home, cache).trailSides;
    expect(trails.map((r) => r.leaves)).toEqual(sides);
    for (const route of trails) checkTrail(seed, route, home, 0);
    const steps = allSteps([...trails, ...rivers]);
    const keys = steps.map((s) => key(s.cell));
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).not.toContain(key(home));
    expect(steps.every((s) => known.has(key(s.cell)))).toBe(true);
    expect([...visited].sort()).toEqual([key(home), ...keys].sort());
    expect(flatten(trails).some((r) => r.end === 'junction')).toBe(true);
  });

  it.each(SEEDS)('kruh stezek skončí joined a nezacyklí se (seed %i)', (seed) => {
    // čtyři uzly bloků spojené do kruhu
    const block = findCell(
      (b) =>
        trailEdgeExists(seed, b, 'E') &&
        trailEdgeExists(seed, b, 'N') &&
        trailEdgeExists(seed, { x: b.x + 1, y: b.y }, 'N') &&
        trailEdgeExists(seed, { x: b.x, y: b.y + 1 }, 'E'),
      4,
    );
    const home = trailNode(seed, block);
    const known = new Set<string>();
    for (const connection of [
      { block, dir: 'E' as const },
      { block, dir: 'N' as const },
      { block: { x: block.x + 1, y: block.y }, dir: 'N' as const },
      { block: { x: block.x, y: block.y + 1 }, dir: 'E' as const },
    ]) {
      for (const cell of trailPath(seed, connection)!) known.add(key(cell));
    }
    const visited = new Set<string>();
    const trails = worldTrailRoutes(seed, home, known, visited, createSkeletonCache(seed));
    const joined = trails.flatMap((r) => checkTrail(seed, r, home, 0));
    expect(joined.length).toBeGreaterThan(0);
    for (const cell of joined) expect(visited.has(key(cell))).toBe(true);
    const keys = allSteps(trails).map((s) => key(s.cell));
    expect(new Set(keys).size).toBe(keys.length);
    // celý kruh popsaný – každé jeho políčko jednou
    for (const k of known) expect(visited.has(k)).toBe(true);
  });

  it.each(SEEDS)('průsmyk na hranici cestu ukončí, za hranici nevede (seed %i)', (seed) => {
    const gate = borderGates(seed)[0]!;
    const path = trailPath(seed, gate.connection)!;
    const fromInner = insideWorld(seed, path[0]!) ? path : [...path].reverse();
    const at = fromInner.findIndex((c) => c.x === gate.cell.x && c.y === gate.cell.y);
    const home = fromInner[Math.max(0, at - 3)]!;
    const known = square(seed, gate.cell, 25);
    const { trails } = describeRoutes(seed, home, known);
    for (const route of trails) checkTrail(seed, route, home, 0);
    const ending = flatten(trails).filter((r) => r.end === 'gate');
    expect(ending.map((r) => r.steps.at(-1)?.cell)).toContainEqual(gate.cell);
    expect(allSteps(trails).every((s) => insideWorld(seed, s.cell))).toBe(true);
    const beyond = new Set(fromInner.slice(at + 1).map(key));
    expect(allSteps(trails).some((s) => beyond.has(key(s.cell)))).toBe(false);
  });

  it('mapa bez stezky nemá cesty po stezce', () => {
    const [seed] = SEEDS as [number];
    const cache = createSkeletonCache(seed);
    const home = findCell((c) => cellFeatures(seed, c, cache).trailSides.length === 0);
    expect(worldTrailRoutes(seed, home, square(seed, home, 5), new Set(), cache)).toEqual([]);
  });
});

describe('worldRiverRoutes', () => {
  it.each(SEEDS)('po proudu podle odtoku, proti proudu hlavním přítokem (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    const home = findCell(
      (c) => cellFeatures(seed, c, cache).river !== null && expectedInflow(seed, c, cache) !== null,
    );
    const known = square(seed, home, 15);
    const rivers = worldRiverRoutes(seed, home, known, new Set(), cache);
    expect(rivers.map((r) => r.via)).toEqual(['river-up', 'river-down']);
    const [up, down] = rivers as [Route, Route];

    let cell = home;
    down.steps.forEach((step, i) => {
      cell = drainTarget(seed, cell)!;
      expect(step.cell).toEqual(cell);
      expect(step.days).toBe(days(i + 1));
    });
    expect(down.end).toBe('unknown');
    expect(known.has(key(drainTarget(seed, cell)!))).toBe(false);

    cell = home;
    up.steps.forEach((step, i) => {
      cell = expectedInflow(seed, cell, cache)!;
      expect(step.cell).toEqual(cell);
      expect(step.days).toBe(days(i + 1));
      expect(step.features.river).not.toBeNull();
    });
    expect(up.leaves).toBe(SIDES.find((s) => key(add(home, s)) === key(up.steps[0]!.cell)));
    expect(['unknown', 'source']).toContain(up.end);
    for (const route of rivers) expect(route.branches).toEqual([]);
  });

  it.each(SEEDS)('proti proudu končí pramenem (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    // pramen, jehož řeka teče do mapy, kam nic jiného nepřitéká
    const source = findCell((c) => {
      if (cellFeatures(seed, c, cache).river === null || expectedInflow(seed, c, cache) !== null) {
        return false;
      }
      const below = drainTarget(seed, c)!;
      return key(expectedInflow(seed, below, cache) ?? below) === key(c);
    });
    const home = drainTarget(seed, source)!;
    const [up] = worldRiverRoutes(seed, home, square(seed, home, 3), new Set(), cache);
    expect(up!.via).toBe('river-up');
    expect(up!.steps.map((s) => s.cell)).toEqual([source]);
    expect(up!.end).toBe('source');
    expect(up!.reach).toBe(days(1));
  });

  it.each(SEEDS)('cesta proti proudu jde i přítokem od jihu (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    // mapa s řekou, jejíž hlavní přítok přitéká od jihu – řeka tam teče na sever
    const home = findCell((c) => {
      if (cellFeatures(seed, c, cache).river === null) return false;
      const inflow = expectedInflow(seed, c, cache);
      return inflow !== null && key(inflow) === key(add(c, 'S'));
    });
    const [up] = worldRiverRoutes(seed, home, square(seed, home, 3), new Set(), cache);
    expect(up!.via).toBe('river-up');
    expect(up!.leaves).toBe('S');
    expect(up!.steps[0]!.cell).toEqual(add(home, 'S'));
    expect(drainTarget(seed, add(home, 'S'))).toEqual(home);
  });

  it.each(SEEDS)('mapa vsi je pramenem – cesta proti proudu chybí (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    const source = findCell(
      (c) => cellFeatures(seed, c, cache).river !== null && expectedInflow(seed, c, cache) === null,
    );
    const rivers = worldRiverRoutes(seed, source, square(seed, source, 3), new Set(), cache);
    expect(rivers.map((r) => r.via)).toEqual(['river-down']);
  });

  it.each(SEEDS)('soutok po proudu a řeka odtékající za hranici (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    // soutok – mapa se dvěma přítoky; ves na jednom z nich
    const confluence = CONFLUENCES[seed]!;
    expect(cellFeatures(seed, confluence, cache).confluence).toBe(true);
    const tributary = SIDES.map((s) => add(confluence, s)).find((c) => {
      const downstream = cellFeatures(seed, c, cache).river?.downstream;
      return downstream !== undefined && downstream !== null && key(downstream) === key(confluence);
    })!;
    const [down] = worldRiverRoutes(
      seed,
      tributary,
      square(seed, tributary, 2),
      new Set(),
      cache,
    ).filter((route) => route.via === 'river-down');
    expect(down!.steps[0]!.cell).toEqual(confluence);
    expect(down!.steps[0]!.features.confluence).toBe(true);

    // řeka z mapy uvnitř u hor odtéká k průlomu – za hranici kotliny
    const exit = riverExit(seed, cache);
    const atBorder = worldRiverRoutes(seed, exit, square(seed, exit, 2), new Set(), cache).at(-1)!;
    expect(atBorder.via).toBe('river-down');
    expect(atBorder.steps).toEqual([]);
    expect(atBorder.end).toBe('border');
    const above = expectedInflow(seed, exit, cache);
    if (above !== null && worldMask(seed).inside(above)) {
      const fromAbove = worldRiverRoutes(seed, above, square(seed, exit, 2), new Set(), cache).at(
        -1,
      )!;
      expect(fromAbove.steps.map((s) => s.cell)).toEqual([exit]);
      expect(fromAbove.end).toBe('border');
    }
  });

  it.each(SEEDS)('políčko popsané stezkou řeka přejde bez kroku (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    const downChain = (home: GridCell, known: ReadonlySet<string>): string[] => {
      const chain: string[] = [];
      for (
        let c = drainTarget(seed, home);
        c !== null && known.has(key(c));
        c = drainTarget(seed, c)
      ) {
        chain.push(key(c));
      }
      return chain;
    };
    // mapa vsi se stezkou a řekou, po jejímž proudu leží políčko některé cesty po stezce
    const home = findCell((c) => {
      const f = cellFeatures(seed, c, cache);
      if (f.river === null || f.trailSides.length === 0) return false;
      const known = square(seed, c, 12);
      const trails = worldTrailRoutes(seed, c, known, new Set(), cache);
      const trailKeys = new Set(allSteps(trails).map((s) => key(s.cell)));
      return downChain(c, known).some((k) => trailKeys.has(k));
    });
    const known = square(seed, home, 12);
    const { trails, rivers } = describeRoutes(seed, home, known, cache);
    const trailKeys = new Set(allSteps(trails).map((s) => key(s.cell)));
    const down = rivers.find((route) => route.via === 'river-down')!;
    const chain = downChain(home, known);
    expect(chain.some((k) => trailKeys.has(k))).toBe(true);
    expect(down.steps.map((s) => key(s.cell))).toEqual(chain.filter((k) => !trailKeys.has(k)));
    for (const step of down.steps) expect(step.days).toBe(days(chain.indexOf(key(step.cell)) + 1));
  });
});

describe('cesty nezávisí na pořadí', () => {
  it.each(SEEDS)('pořadí známých políček ani mezipaměť výsledek nezmění (seed %i)', (seed) => {
    const cache = createSkeletonCache(seed);
    const home = findCell((c) => {
      const f = cellFeatures(seed, c, cache);
      return f.river !== null && f.trailSides.length >= 2;
    });
    const known = [...square(seed, home, 30)];
    const expected = describeRoutes(seed, home, new Set(known), createSkeletonCache(seed));
    // použitá mezipaměť – předchozí dotazy jinde a v jiném pořadí
    const used = createSkeletonCache(seed);
    describeRoutes(seed, { x: home.x + 7, y: home.y - 5 }, new Set(known), used);
    for (const k of [...known].reverse().slice(0, 300)) {
      const [x, y] = k.split(',').map(Number) as [number, number];
      cellFeatures(seed, { x, y }, used);
    }
    const again = describeRoutes(seed, home, new Set([...known].reverse()), used);
    expect(again.trails).toEqual(expected.trails);
    expect(again.rivers).toEqual(expected.rivers);
    expect([...again.visited].sort()).toEqual([...expected.visited].sort());
    expect(Object.isFrozen(again.trails[0])).toBe(true);
  });
});

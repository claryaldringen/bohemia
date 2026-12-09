import type { MapSide } from '../../landscape/skeleton/types';
import type { GridCell } from '../../village/people/world-grid';
import { typicalTravelDays } from '../travel-tempo';
import {
  Drain,
  drainOf,
  drainTargetOf,
  riverWidthM,
  type SkeletonCache,
  skeletonContext,
  upstreamOf,
} from '../skeleton/drainage';
import { sideTowards } from '../skeleton/ports';
import { insideWorld } from '../skeleton/world-mask';
import { type CellFeatures, cellFeatures } from './features';

// Cesty popisu světa (world-description.md – Rozhodnutí plánu 8, 10): z mapy vsi po stezkách
// a po řece známými políčky. Kostra se jen čte; každé políčko se v popisu projde jednou
// (navštívená množina `visited` sdílená celým popisem vsi), větve v pevném pořadí stran N, E, S, W.
// Výsledek nezávisí na pořadí známých políček ani na obsahu mezipaměti kostry.

export type RouteVia = 'trail' | 'river-up' | 'river-down';

/**
 * Jak cesta končí: `unknown` – další políčko rod nezná („Dál jsme nebyli.“), `gate` – průsmyk na
 * hranici (za ním cizí země), `border` – cesta odchází za hranici světa jinudy než průsmykem,
 * `trail-end` – stezka tu končí, `source` – pramen řeky, `joined` – cesta vede na políčko, které
 * popis už prošel, `junction` – rozcestí, cesta pokračuje větvemi (`branches`).
 */
export type RouteEnd =
  'unknown' | 'gate' | 'border' | 'trail-end' | 'source' | 'joined' | 'junction';

export interface RouteStep {
  readonly cell: GridCell;
  /** Dny cesty od mapy vsi – `typicalTravelDays` mapy cesty. */
  readonly days: number;
  readonly features: CellFeatures;
}

export interface Route {
  readonly via: RouteVia;
  /** Strana mapy, kudy cesta odchází – u větve strana rozcestí. */
  readonly leaves: MapSide;
  /** Jen známá políčka v pořadí cesty (bez mapy vsi a bez rozcestí, z něhož větev vychází). */
  readonly steps: readonly RouteStep[];
  /** Rozcestí – větve v pořadí stran N, E, S, W (každé políčko jen jednou v celém popisu). */
  readonly branches: readonly Route[];
  readonly end: RouteEnd;
  /**
   * Dny cesty od mapy vsi k poslední známé mapě cesty (tam cesta končí, je pramen, rozcestí…) –
   * i když na ní není krok (políčko popsané jinou cestou); bez známé mapy dny začátku cesty.
   */
  readonly reach: number;
  /**
   * Jen cesta po řece: jméno řeky na poslední známé mapě cesty (world-skeleton.md – Jména řek) –
   * proti proudu se nemění, po proudu se mění na soutoku s větším tokem; bez známé mapy jméno řeky
   * na mapě vsi.
   */
  readonly river?: string;
}

const STEP: Readonly<Record<MapSide, readonly [number, number]>> = {
  N: [0, 1],
  E: [1, 0],
  S: [0, -1],
  W: [-1, 0],
};

const OPPOSITE: Readonly<Record<MapSide, MapSide>> = { N: 'S', E: 'W', S: 'N', W: 'E' };

const keyOf = (cell: GridCell): string => `${cell.x},${cell.y}`;

const neighbour = (cell: GridCell, side: MapSide): GridCell => {
  const [dx, dy] = STEP[side];
  return { x: cell.x + dx, y: cell.y + dy };
};

/** Rozpracovaná cesta – po dokončení se zmrazí na `Route`. */
interface Walker {
  readonly via: RouteVia;
  readonly leaves: MapSide;
  readonly steps: RouteStep[];
  readonly branches: Walker[];
  end: RouteEnd | null;
  /** Poslední políčko cesty (na začátku mapa vsi nebo rozcestí). */
  at: GridCell;
  /** Strana, kudy cesta z `at` pokračuje. */
  heading: MapSide;
  /** Mapy od mapy vsi (dny cesty z nich počítá `typicalTravelDays`). */
  days: number;
}

function walker(via: RouteVia, at: GridCell, side: MapSide, days: number): Walker {
  return { via, leaves: side, steps: [], branches: [], end: null, at, heading: side, days };
}

function finish(w: Walker): Route {
  return Object.freeze({
    via: w.via,
    leaves: w.leaves,
    steps: Object.freeze(w.steps.map((s) => Object.freeze(s))),
    branches: Object.freeze(w.branches.map(finish)),
    end: w.end ?? 'unknown',
    reach: typicalTravelDays(w.days),
  });
}

/**
 * Cesty po stezkách z mapy `home` známými políčky (`known` – klíč `x,y`) – jedna na každou stranu,
 * kudy stezka mapu vsi opouští (N, E, S, W). Postupuje se po kolech (všechny cesty o mapu naráz),
 * takže políčko dostane cesta, která k němu po stezce dojde nejdřív, a dny cesty jsou nejkratší;
 * při remíze cesta dřív v pořadí stran. Na rozcestí se cesta větví (`junction`), na políčku, které
 * už popis prošel, končí (`joined` – kruh stezek se nezacyklí), na průsmyku končí (`gate`)
 * a za hranici světa nevede (`border`). `visited` (sdílená celým popisem vsi) se doplní o mapu
 * vsi a všechna políčka cest.
 */
export function worldTrailRoutes(
  worldSeed: number,
  home: GridCell,
  known: ReadonlySet<string>,
  visited: Set<string>,
  cache: SkeletonCache,
): Route[] {
  const ctx = skeletonContext(worldSeed, cache);
  visited.add(keyOf(home));
  const sides = cellFeatures(worldSeed, home, ctx).trailSides;
  const roots = sides.map((side) => walker('trail', home, side, 0));
  let active = roots;
  while (active.length > 0) {
    const next: Walker[] = [];
    for (const w of active) {
      const target = neighbour(w.at, w.heading);
      const key = keyOf(target);
      if (!insideWorld(worldSeed, target)) w.end = 'border';
      else if (visited.has(key)) w.end = 'joined';
      else if (!known.has(key)) w.end = 'unknown';
      if (w.end !== null) continue;
      visited.add(key);
      const features = cellFeatures(worldSeed, target, ctx);
      const days = w.days + 1;
      w.steps.push({ cell: target, days: typicalTravelDays(days), features });
      w.at = target;
      w.days = days;
      if (features.gate) {
        w.end = 'gate';
        continue;
      }
      const onward = features.trailSides.filter((s) => s !== OPPOSITE[w.heading]);
      if (onward.length === 0) {
        w.end = 'trail-end';
      } else if (onward.length === 1) {
        w.heading = onward[0]!;
        next.push(w);
      } else {
        w.end = 'junction';
        for (const side of onward) {
          const branch = walker('trail', target, side, days);
          w.branches.push(branch);
          next.push(branch);
        }
      }
    }
    active = next;
  }
  return roots.map(finish);
}

/** Sousedé, kteří do políčka mohou odtékat, v pořadí remízy N, E, S, W (`skeleton/slice.ts`). */
const UPSTREAM: readonly (readonly [MapSide, Drain])[] = [
  ['N', Drain.S],
  ['E', Drain.W],
  ['S', Drain.N],
  ['W', Drain.E],
];

/**
 * Přítok políčka s největším povodím – soused s řekou, který sem odtéká (remíza N, E, S, W); null =
 * žádná řeka sem nepřitéká (pramen).
 */
function mainInflow(ctx: SkeletonCache, cell: GridCell): MapSide | null {
  let best: MapSide | null = null;
  let bestSize = -1;
  for (const [side, into] of UPSTREAM) {
    const n = neighbour(cell, side);
    if (drainOf(ctx, n.x, n.y) !== into) continue;
    const size = upstreamOf(ctx, n.x, n.y);
    if (riverWidthM(size) === null || size <= bestSize) continue;
    best = side;
    bestSize = size;
  }
  return best;
}

/** Cesta po řece z mapy vsi – po proudu (`drainTarget`), nebo proti proudu hlavním přítokem. */
function riverRoute(
  worldSeed: number,
  ctx: SkeletonCache,
  home: GridCell,
  via: 'river-up' | 'river-down',
  first: GridCell,
  known: ReadonlySet<string>,
  visited: Set<string>,
  homeRiver: string,
): Route {
  const steps: RouteStep[] = [];
  let end: RouteEnd;
  let cell = first;
  let days = 0;
  let reach = 0;
  let river = homeRiver;
  for (;;) {
    days += 1;
    const key = keyOf(cell);
    // řeka opouští kotlinu do hor k průlomu (Hranice po horách) – tam končí
    if (!insideWorld(worldSeed, cell)) {
      end = 'border';
      break;
    }
    if (!known.has(key)) {
      end = 'unknown';
      break;
    }
    reach = typicalTravelDays(days);
    const features = cellFeatures(worldSeed, cell, ctx);
    river = features.river?.name ?? river;
    // políčko popsané jinou cestou (brod stezky) řeka přejde bez kroku – sama se nezacyklí
    if (!visited.has(key)) {
      visited.add(key);
      steps.push(Object.freeze({ cell, days: typicalTravelDays(days), features }));
    }
    if (via === 'river-down') {
      // řeka teče dál vždy – za hranici, nebo do dalšího políčka
      const downstream = features.river?.downstream ?? null;
      if (downstream === null) {
        end = 'border';
        break;
      }
      cell = downstream;
    } else {
      const inflow = mainInflow(ctx, cell);
      if (inflow === null) {
        end = 'source';
        break;
      }
      cell = neighbour(cell, inflow);
    }
  }
  return Object.freeze({
    via,
    leaves: sideTowards(home, first),
    steps: Object.freeze(steps),
    branches: Object.freeze([]),
    end,
    reach,
    river,
  });
}

/**
 * Cesty po řece kostry z mapy `home` známými políčky: proti proudu (hlavním přítokem – soused
 * s řekou a největším povodím, remíza N, E, S, W; končí pramenem `source`) a po proudu (`drainTarget`;
 * končí tam, kde řeka odtéká za hranici – `border`). Bez řeky na mapě vsi []; je-li mapa vsi
 * pramenem, cesta proti proudu chybí. Políčko, které popis už prošel (brod na stezce), řeka přejde
 * bez kroku a dny cesty počítá dál. `visited` se doplní o mapu vsi a políčka cest.
 */
export function worldRiverRoutes(
  worldSeed: number,
  home: GridCell,
  known: ReadonlySet<string>,
  visited: Set<string>,
  cache: SkeletonCache,
): Route[] {
  const ctx = skeletonContext(worldSeed, cache);
  const river = cellFeatures(worldSeed, home, ctx).river;
  if (river === null) return [];
  visited.add(keyOf(home));
  const routes: Route[] = [];
  const inflow = mainInflow(ctx, home);
  if (inflow !== null) {
    const first = neighbour(home, inflow);
    routes.push(riverRoute(worldSeed, ctx, home, 'river-up', first, known, visited, river.name));
  }
  const target = river.downstream ?? drainTargetOf(ctx, home.x, home.y);
  if (target !== null) {
    routes.push(riverRoute(worldSeed, ctx, home, 'river-down', target, known, visited, river.name));
  }
  return routes;
}

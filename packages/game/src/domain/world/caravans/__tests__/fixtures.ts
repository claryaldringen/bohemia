import type { GridCell } from '../../../village/people/world-grid';
import { trailPath } from '../../skeleton/trail-stops';
import { decideAtToll } from '../decide';
import { caravanGraph } from '../graph';
import { caravanPlanCells, planCaravanRoute } from '../route';
import type {
  CaravanDeparture,
  CaravanMapFacts,
  CaravanPlan,
  CaravanPoint,
  CaravanWorldView,
} from '../types';

// Umělý pohled karavany pro testy trasy a rozhodnutí – fakta a známá mýta podle klíče `x,y`.

export const key = (c: GridCell): string => `${c.x},${c.y}`;

export function caravanView(
  worldSeed: number,
  options: {
    facts?: ReadonlyMap<string, CaravanMapFacts>;
    tolls?: ReadonlyMap<string, number>;
    dayCoins?: number;
    /** Zisk zastávek mapy v mincích (`CaravanWorldView.gain`); chybí – pohled bez zisku. */
    gains?: ReadonlyMap<string, number>;
  } = {},
): CaravanWorldView {
  const gains = options.gains;
  return {
    worldSeed,
    facts: (c) => options.facts?.get(key(c)) ?? null,
    knownToll: (c) => options.tolls?.get(key(c)) ?? 0,
    dayCoins: options.dayCoins ?? 1,
    ...(gains ? { gain: (c: GridCell) => gains.get(key(c)) ?? 0 } : {}),
  };
}

export function facts(milliDays: number, fordBridges = false): CaravanMapFacts {
  return { milliDays, fordBridges };
}

/** Bod, kde karavana na cestě `plan` vjíždí na mapu – i-tá mapa vnitřního spojení (ne uzel). */
export interface MiddleStop {
  readonly at: Extract<CaravanPoint, { kind: 'trail' }>;
  readonly cell: GridCell;
  /** Uzel, ke kterému se karavana po otočení vrátí. */
  readonly backNode: GridCell;
}

/**
 * Mapy uprostřed vnitřních spojení cesty (aspoň dvě mapy od uzlu, ze kterého karavana přijela,
 * a ne uzel) – místa, kde se dá otočit a jet zpět.
 */
export function middleStops(worldSeed: number, plan: CaravanPlan): MiddleStop[] {
  const graph = caravanGraph(worldSeed);
  const out: MiddleStop[] = [];
  for (const leg of plan.legs) {
    if (leg.kind !== 'trail') continue;
    const edgeKey = `${leg.block.x},${leg.block.y},${leg.dir}`;
    if (graph.gateByEdge.has(edgeKey)) continue;
    const path = trailPath(worldSeed, { block: leg.block, dir: leg.dir })!;
    const forward = leg.to > leg.from;
    const last = path.length - 1;
    if (leg.from !== (forward ? 0 : last) || leg.to !== (forward ? last : 0)) continue;
    for (let i = 1; i < last; i++) {
      const index = forward ? i : last - i;
      if (i < 2) continue;
      out.push({
        at: { kind: 'trail', block: leg.block, dir: leg.dir, index, forward },
        cell: path[index]!,
        backNode: path[forward ? 0 : last]!,
      });
    }
  }
  return out;
}

/** Karavana a mapa uprostřed spojení její cesty, kde se za mýto otočí a objede k téže bráně. */
export interface TollTurnCase {
  readonly d: CaravanDeparture;
  readonly plan: CaravanPlan;
  readonly at: Extract<CaravanPoint, { kind: 'trail' }>;
  readonly cell: GridCell;
  /** Nejmenší mýto, kvůli kterému se karavana otočí. */
  readonly turnAt: number;
}

/**
 * První karavana z `departures` (plán od brány v pohledu `view`) a mapa uprostřed spojení její
 * cesty (`middleStops`), kde se za vysoké mýto otočí a objede k téže bráně a nejmenší mýto, za
 * které se otočí, je aspoň `minTurnAt` a nejvýš `maxTurnAt`.
 */
export function tollTurnCase(
  view: CaravanWorldView,
  departures: readonly CaravanDeparture[],
  minTurnAt = 2,
  maxTurnAt = Number.POSITIVE_INFINITY,
): TollTurnCase {
  for (const d of departures) {
    const plan = planCaravanRoute(view, { kind: 'gate', gate: d.fromGate }, d.toGate);
    if (plan === null) continue;
    for (const stop of middleStops(view.worldSeed, plan)) {
      // otočí se a objede k téže bráně (otočení k jiné bráně hledá `awayCase` testů kroku)
      const far = decideAtToll(view, stop.at, d.toGate, 1_000_000);
      if (far.pay || far.toGate !== d.toGate) continue;
      let lo = 1;
      let hi = 1_000_000;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (!decideAtToll(view, stop.at, d.toGate, mid).pay) hi = mid;
        else lo = mid + 1;
      }
      if (lo >= minTurnAt && lo <= maxTurnAt) {
        return { d, plan, at: stop.at, cell: stop.cell, turnAt: lo };
      }
    }
  }
  throw new Error('Žádná mapa s objížďkou.');
}

/** Mapy plánu jako množina klíčů. */
export function planKeys(worldSeed: number, plan: CaravanPlan): Set<string> {
  return new Set(caravanPlanCells(worldSeed, plan).map(key));
}

import type { GridCell } from '../../../village/people/world-grid';
import { trailPath } from '../../skeleton/trail-stops';
import { caravanGraph } from '../graph';
import { caravanPlanCells } from '../route';
import type { CaravanMapFacts, CaravanPlan, CaravanPoint, CaravanWorldView } from '../types';

// Umělý pohled karavany pro testy trasy a rozhodnutí – fakta a známá mýta podle klíče `x,y`.

export const key = (c: GridCell): string => `${c.x},${c.y}`;

export function caravanView(
  worldSeed: number,
  options: {
    facts?: ReadonlyMap<string, CaravanMapFacts>;
    tolls?: ReadonlyMap<string, number>;
    dayCoins?: number;
  } = {},
): CaravanWorldView {
  return {
    worldSeed,
    facts: (c) => options.facts?.get(key(c)) ?? null,
    knownToll: (c) => options.tolls?.get(key(c)) ?? 0,
    dayCoins: options.dayCoins ?? 1,
  };
}

export function facts(milliDays: number, fordBridges = false): CaravanMapFacts {
  return { tollCoins: 0, collectorVillageId: null, milliDays, fordBridges };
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

/** Mapy plánu jako množina klíčů. */
export function planKeys(worldSeed: number, plan: CaravanPlan): Set<string> {
  return new Set(caravanPlanCells(worldSeed, plan).map(key));
}

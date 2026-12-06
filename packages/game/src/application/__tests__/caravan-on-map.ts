import type { GridCell } from '../../domain/village/people/world-grid';
import {
  caravanDepartures,
  caravanPlanCells,
  planCaravanRoute,
  type CaravanPlan,
} from '../../domain/world';
import { caravanView, middleStops } from '../../domain/world/caravans/__tests__/fixtures';
import type { MerchantCaravan } from '../caravans';

const key = (c: GridCell): string => `${c.x},${c.y}`;

/**
 * První karavana roku 600 semene `seed` a mapa uprostřed vnitřního spojení její cesty (`cells[k]`,
 * dvě mapy plánu před ní i za ní); `caravan(milliDay)` – karavana stojící na té mapě od `milliDay`.
 */
export function caravanOnMiddleMap(seed: number): {
  plan: CaravanPlan;
  cells: GridCell[];
  k: number;
  caravan: (milliDay: number) => MerchantCaravan;
} {
  const view = caravanView(seed);
  for (const d of caravanDepartures(seed, 600)) {
    const plan = planCaravanRoute(view, { kind: 'gate', gate: d.fromGate }, d.toGate);
    if (plan === null) continue;
    const cells = caravanPlanCells(seed, plan);
    const stop = middleStops(seed, plan).find((s) => {
      const k = cells.findIndex((c) => key(c) === key(s.cell));
      return k >= 2 && k + 2 < cells.length;
    });
    if (stop === undefined) continue;
    const leg = plan.legs.findIndex(
      (l) => l.kind === 'trail' && key(l.block) === key(stop.at.block) && l.dir === stop.at.dir,
    );
    const k = cells.findIndex((c) => key(c) === key(stop.cell));
    const caravan = (milliDay: number): MerchantCaravan => ({
      key: d.key,
      fromGate: d.fromGate,
      toGate: d.toGate,
      plan,
      leg,
      at: stop.at,
      milliDay,
    });
    return { plan, cells, k, caravan };
  }
  throw new Error('Semeno bez karavany s mapou uprostřed spojení.');
}

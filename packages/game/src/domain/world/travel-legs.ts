import type { GridCell } from '../village/people/world-grid';
import { travelWindows, type TravelLeg } from './travel-tempo';

// Registr cest (travel.md – Pravidla 4 Scéna; plán 2026-12-05-travel-tempo – Úloha 5, Návrh
// Clauda 8): každá cesta po zemi mezi vsemi zapíše při odeslání nohy tam a zpět s okny map z téhož
// výpočtu jako dny cesty (`travelWindows`) – scéna mapy se pak ptá jen registru, kdo mapou právě
// jde. Čluny se do registru nezapisují.

/** Druh cesty: výprava na trh, zásilka, lidé (robota, služba, ochrana, pomoc), stěhování. */
export type TravelKind = 'market' | 'shipment' | 'people' | 'migration';

/** Kdo jde – posádka nohy pro scénu (lidé, vozy, dobytek, koně). */
export interface TravelParty {
  people: number;
  carts: number;
  cattle: number;
  horses: number;
}

/**
 * Noha cesty, jak ji odeslání naplánuje (bez map – ty doplní use-case ze sídel): klíč cesty
 * + `:there` / `:back`, směr, začátek (absolutní tisíciny dne) a úseky map v pořadí nohy
 * (`TravelLeg` – zpět pozpátku).
 */
export interface TravelLegPlan {
  key: string;
  kind: TravelKind;
  back: boolean;
  startMilli: number;
  leg: TravelLeg;
  party: TravelParty;
  /** Id výpravy domovské vsi (`TradeExpedition.id`) – vlastní scéna z něj najde podrobnosti. */
  expeditionId?: number;
}

/** Mapa nohy s oknem (absolutní tisíciny dne – `TravelWindow`). */
export interface TravelLegMap {
  cell: GridCell;
  enter: number;
  exit: number;
  /** Začátek čekání na kraji mapy (zatopený brod) – jen když noha čeká. */
  waitFrom?: number;
  /** Noha mapu objíždí (mýto hlídky). */
  detour?: true;
}

/**
 * Mapy nohy `plan` po trase `route` (`routeMaps(domov, cíl)` – 0 = domov): tam v pořadí trasy, zpět
 * pozpátku; okna `travelWindows(plan.startMilli, plan.leg)`. Nesedí-li počet úseků s počtem map, `[]`.
 */
export function legMaps(plan: TravelLegPlan, route: readonly GridCell[]): TravelLegMap[] {
  if (route.length !== plan.leg.stages.length) return [];
  const cells = plan.back ? [...route].reverse() : route;
  return travelWindows(plan.startMilli, plan.leg).map((w, i) => ({
    cell: { x: cells[i]!.x, y: cells[i]!.y },
    ...w,
  }));
}

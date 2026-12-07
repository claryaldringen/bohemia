import type { GridCell } from '../village/people/world-grid';
import {
  snowLeg,
  snowLegEndingAt,
  travelLegMilliDays,
  travelWindows,
  type TravelLeg,
} from './travel-tempo';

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

/** Společné údaje nohy pro `outboundLegPlan` / `returnLegPlan`. */
interface LegPlanInput {
  key: string;
  kind: TravelKind;
  /** Úseky map v pořadí nohy (zpět pozpátku). */
  leg: TravelLeg;
  party: TravelParty;
  expeditionId?: number;
}

/**
 * Noha tam: vyráží na začátku dne `departDay` (plán 2026-12-05-travel-tempo – Návrh Clauda 3); sníh
 * podle vstupu na mapy od začátku (`snowLeg` – týž výpočet jako dny cesty).
 */
export function outboundLegPlan(input: LegPlanInput & { departDay: number }): TravelLegPlan {
  const start = input.departDay * 1000;
  return legPlan({ ...input, leg: snowLeg(input.leg, start) }, false, start);
}

/**
 * Noha zpět: skončí na začátku dne `homeDay` – lidé jsou doma od něj (plán 2026-12-05-travel-tempo
 * – Návrh Clauda 3); sníh od konce (`snowLegEndingAt`), začátek = konec − tisíciny nohy
 * (`travelLegMilliDays`).
 */
export function returnLegPlan(input: LegPlanInput & { homeDay: number }): TravelLegPlan {
  const end = input.homeDay * 1000;
  const leg = snowLegEndingAt(input.leg, end);
  return legPlan({ ...input, leg }, true, end - travelLegMilliDays(leg));
}

function legPlan(input: LegPlanInput, back: boolean, startMilli: number): TravelLegPlan {
  return {
    key: input.key,
    kind: input.kind,
    back,
    startMilli,
    leg: input.leg,
    party: { ...input.party },
    ...(input.expeditionId !== undefined ? { expeditionId: input.expeditionId } : {}),
  };
}

/**
 * Noha tam otočená v čase `atMilli` (výprava se vrací domů na rozkaz – trade.md, Jak je postavené,
 * Návrat výpravy – tlačítko Domů): tam končí v `atMilli` (mapy, na které ještě nevstoupila ani na
 * jejich kraji nečekala, odpadnou; čekání na kraji jen do otočení), zpět je zrcadlo v čase – stejnou
 * cestou, každá mapa stejně dlouho pozpátku (čekání se jde jako cesta mapou), objížďky zůstanou. Noha
 * zpět tak skončí v `2 × atMilli − začátek nohy tam`. Noha, která v `atMilli` ještě nezačala, nemá
 * tam ani zpět.
 */
export function turnLegMaps(
  there: readonly TravelLegMap[],
  atMilli: number,
): { there: TravelLegMap[]; back: TravelLegMap[] } {
  const cut = there.flatMap((m): TravelLegMap[] =>
    (m.waitFrom ?? m.enter) < atMilli
      ? [
          {
            ...m,
            cell: { x: m.cell.x, y: m.cell.y },
            enter: Math.min(m.enter, atMilli),
            exit: Math.min(m.exit, atMilli),
          },
        ]
      : [],
  );
  const back = [...cut].reverse().map((m): TravelLegMap => ({
    cell: { x: m.cell.x, y: m.cell.y },
    enter: 2 * atMilli - m.exit,
    exit: 2 * atMilli - (m.waitFrom ?? m.enter),
    ...(m.detour ? { detour: true as const } : {}),
  }));
  return { there: cut, back };
}

import { routeMaps } from '../domain/war/patrol-route';
import type { GridCell } from '../domain/village/people/world-grid';
import {
  legMaps,
  turnLegMaps,
  type TravelKind,
  type TravelLegMap,
  type TravelLegPlan,
  type TravelParty,
} from '../domain/world/travel-legs';

// Registr cest (travel.md – Pravidla 4 Scéna; plán 2026-12-05-travel-tempo – Úloha 5, Návrh
// Clauda 8): nohy cest po zemi mezi vsemi s okny map. Zapisuje je odeslání (pošta z odchozí
// schránky vsi – `deliverVillageMail`, use-casy zásilek), scéna mapy se ptá `onCell`, kdo mapou
// právě jde. Mapy nohy dává trasa mezi sídly (`routeMaps`).

/** Noha cesty v registru – mapy s okny (absolutní tisíciny dne) a posádka. */
export interface TravelLegRecord {
  /** Klíč cesty + `:there` / `:back` – noha se zapíše jednou. */
  key: string;
  kind: TravelKind;
  /** Ves, ze které cesta vyšla (zanikne-li, noha zmizí s ní). */
  homeVillageId: string;
  /** Id výpravy domovské vsi (`TradeExpedition.id`); chybí = zásilka, lidé, stěhování. */
  expeditionId?: number;
  /** Mapy v pořadí nohy, nejméně jedna. */
  maps: TravelLegMap[];
  party: TravelParty;
}

/** Port: registr cest (tabulka `travel_leg`). */
export interface TravelRepository {
  /** Zapíše nohy; noha s klíčem, který už v registru je, se přeskočí (první zápis platí). */
  record(legs: readonly TravelLegRecord[]): Promise<void>;
  /** Nohy, které jsou v čase `milliDay` na mapě `cell` (`legOnCellAt`). */
  onCell(cell: GridCell, milliDay: number): Promise<TravelLegRecord[]>;
  /** Smaže nohy, které skončily před `beforeMilliDay`; vrací kolik. */
  prune(beforeMilliDay: number): Promise<number>;
  /**
   * Výprava se na rozkaz otočila domů v čase `atMilli` (trade.md – Návrat výpravy – tlačítko Domů):
   * noha `there` se zkrátí a noha `back` nahradí zrcadlem se stejnou posádkou (`turnedLegs`); bez nohy
   * `there` nic. Opakované otočení v témž čase nic nezmění.
   */
  turn(input: TurnLegs): Promise<void>;
}

/** Otočení nohou výpravy – klíče nohy tam a zpět a čas otočení (tisíciny dne). */
export interface TurnLegs {
  there: string;
  back: string;
  atMilli: number;
}

/**
 * Nohy výpravy otočené v čase `atMilli` (`turnLegMaps`): zkrácená noha tam (null – ještě nezačala,
 * zmizí) a noha zpět se stejnou posádkou (null – žádná).
 */
export function turnedLegs(
  there: TravelLegRecord,
  input: TurnLegs,
): { there: TravelLegRecord | null; back: TravelLegRecord | null } {
  const maps = turnLegMaps(there.maps, input.atMilli);
  return {
    there: maps.there.length > 0 ? { ...structuredClone(there), maps: maps.there } : null,
    back:
      maps.back.length > 0 ? { ...structuredClone(there), key: input.back, maps: maps.back } : null,
  };
}

/** Začátek nohy – čekání před první mapou, jinak vstup na ni. */
export function legStartMilli(record: Pick<TravelLegRecord, 'maps'>): number {
  const first = record.maps[0];
  return first ? (first.waitFrom ?? first.enter) : 0;
}

/** Konec nohy – odchod z poslední mapy. */
export function legEndMilli(record: Pick<TravelLegRecord, 'maps'>): number {
  return record.maps.at(-1)?.exit ?? 0;
}

/**
 * Je noha v čase `milliDay` na mapě `cell`? Okno mapy od čekání na jejím kraji (`waitFrom`, je-li)
 * do odchodu, konec okna už ne.
 */
export function legOnCellAt(
  record: Pick<TravelLegRecord, 'maps'>,
  cell: GridCell,
  milliDay: number,
): boolean {
  return record.maps.some(
    (m) =>
      m.cell.x === cell.x &&
      m.cell.y === cell.y &&
      (m.waitFrom ?? m.enter) <= milliDay &&
      milliDay < m.exit,
  );
}

/**
 * Záznam nohy `plan` domovské vsi `homeVillageId` po trase `route` (`routeMaps(domov, cíl)`);
 * nesedí-li mapy s úseky nohy, null.
 */
export function travelLegRecord(
  homeVillageId: string,
  plan: TravelLegPlan,
  route: readonly GridCell[],
): TravelLegRecord | null {
  const maps = legMaps(plan, route);
  if (maps.length === 0) return null;
  return {
    key: plan.key,
    kind: plan.kind,
    homeVillageId,
    ...(plan.expeditionId !== undefined ? { expeditionId: plan.expeditionId } : {}),
    maps,
    party: { ...plan.party },
  };
}

/**
 * Zapíše nohy `plans` cesty z mapy `from` do mapy `to` do registru (trasa `routeMaps(from, to)`,
 * zpět pozpátku). Bez registru (`deps.travel`) nic; noha, jejíž úseky nesedí s trasou, se nezapíše.
 */
export async function recordTravelLegs(
  deps: { travel?: Pick<TravelRepository, 'record'> },
  input: {
    homeVillageId: string;
    from: GridCell;
    to: GridCell;
    plans: readonly TravelLegPlan[];
  },
): Promise<void> {
  if (!deps.travel) return;
  const route = routeMaps(input.from, input.to);
  const legs: TravelLegRecord[] = [];
  for (const plan of input.plans) {
    const record = travelLegRecord(input.homeVillageId, plan, route);
    if (record) legs.push(record);
  }
  if (legs.length > 0) await deps.travel.record(legs);
}

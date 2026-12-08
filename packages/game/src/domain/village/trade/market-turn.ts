import { cloneState } from '../core/clone';
import type { MarketTrip, TradeExpedition, VillageState } from '../types';
import { turnedBackMilliDays } from '../../world/travel-tempo';

// Návrat výpravy na rozkaz – tlačítko Domů (trade.md – Jak je postavené, Návrat výpravy; Martin
// 6. 12. 2026: „U výpravy tvé vsi bude navíc tlačítko Domů.“ – „Ano“): výprava na trh, která jde ven,
// se otočí a vrátí se stejnou cestou se vším, co nese – nic neprodá ani nekoupí. Záměr hráče je ve
// stavu (`MarketTrip.turnedDay`, nový `returnDay`); co výprava nese (koně, vozy, lidé po kusech), je
// v příjezdu ve schránce hostitele – pošta ho odtud vezme a domů zapíše výsledek `turned` na den
// návratu (`market-turn` v odchozí schránce, `application/village-mail.ts`). Martin 7. 12. 2026
// („Ano, mají“): Domů má i kovář a partner, kteří jdou na žádost jiné vsi (ves, která žádala, dostane
// zprávu – `trip-turned`), a zásilka dávek pánovi (`turnShipmentHome`).

/** Výprava už ve vsi není (vrátila se, nebo neexistuje). */
export const TURN_GONE = 'Výprava už není na cestě.';
/** Výprava je u hostitele (nebo tam bude dřív, než se otočí). */
export const TURN_AT_MARKET = 'Výprava už došla na trh.';
/** Výprava se už vrací. */
export const TURN_HOMEWARD = 'Výprava už jde domů.';
/** Výprava k dřívějšímu sousedovi a zásilka jiná než dávky pánovi. */
export const TURN_NOT_TRIP = 'Tahle výprava se vrátit nedá.';
/** Zásilka je v cílové vsi (nebo tam bude dřív, než se otočí). */
export const TURN_AT_TARGET = 'Zásilka už došla.';

/**
 * Proč se výprava `e` na rozkaz Domů v den `day` (spočtený den vsi – otočí se ráno dne `day + 1`)
 * vrátit nedá; null – dá. Výprava na trh (i kovář a partner, kteří jdou na žádost jiné vsi – Martin
 * 7. 12. 2026: „Ano, mají“), která ještě nedošla k hostiteli (`arriveDay`) a nevrací se; zásilka
 * dávek pánovi (`purpose` `'levy'`) zapsaná v databázi (`shipmentId`), která ještě nedošla do cíle.
 * Jiné zásilky (výkupné, dar, splátka…) a výprava k dřívějšímu sousedovi ne (trade.md – Návrat
 * výpravy).
 */
export function turnHomeRefusal(e: TradeExpedition, day: number): string | null {
  if (e.kind === 'shipment') {
    if (e.purpose !== 'levy' || e.arriveDay === undefined || e.shipmentId === undefined) {
      return TURN_NOT_TRIP;
    }
    if (e.turnedDay !== undefined) return TURN_HOMEWARD;
    if (day + 1 >= e.arriveDay) return TURN_AT_TARGET;
    return null;
  }
  if (e.kind !== 'market' || !e.market) return TURN_NOT_TRIP;
  if (e.market.turnedDay !== undefined) return TURN_HOMEWARD;
  if (day + 1 >= e.market.arriveDay) return TURN_AT_MARKET;
  return null;
}

/**
 * Den návratu výpravy otočené ráno dne `turnDay`: den otočení + cesta zpět stejnou cestou – po zemi
 * s nohou tam (`thereLeg`) tolik, kolik ušla ven, se sněhem podle dnů cesty zpět
 * (`landTurnedBackDays`); člunem poměrem dní zpět a tam (`backDays ÷ travelDays`, nahoru na celé
 * dny – proti proudu déle).
 */
export function turnedReturnDay(
  e: Pick<TradeExpedition, 'startedDay' | 'thereLeg'> & { market: MarketTrip },
  turnDay: number,
): number {
  const out = Math.max(0, turnDay - e.startedDay);
  const { boats, travelDays, backDays } = e.market;
  if (!boats || travelDays <= 0) return turnDay + landTurnedBackDays(e, turnDay);
  return turnDay + Math.ceil((out * (backDays ?? travelDays)) / travelDays);
}

/**
 * Dny cesty zpět po zemi výpravy nebo zásilky otočené ráno dne `turnDay` (travel.md – Pravidla 1,
 * sníh; Martin 7. 12. 2026: sníh zpomalí všechny cesty mezi vsemi): s nohou tam (`thereLeg`)
 * stejnou cestou pozpátku, co ušla, sníh podle dne, kdy cesta zpět vstoupí na mapu
 * (`turnedBackMilliDays`), nahoru na celé dny. Bez nohy (výprava uložená dřív) tolik dní, kolik
 * šla ven.
 */
function landTurnedBackDays(
  e: Pick<TradeExpedition, 'startedDay' | 'thereLeg'>,
  turnDay: number,
): number {
  const out = Math.max(0, turnDay - e.startedDay);
  if (!e.thereLeg || out === 0) return out;
  const milli = turnedBackMilliDays(e.thereLeg, e.startedDay * 1000, turnDay * 1000);
  return Math.ceil(milli / 1000 - 1e-9);
}

/**
 * Hráč výpravu `expeditionId` otočí domů (kopie stavu; den `day` je spočtený – otočí se ráno dne
 * `day + 1`): `turnedDay`, nový `returnDay` (`turnedReturnDay`), dny a práce výpravy do návratu
 * a do odchozí schránky `market-turn` na hostitele. Vozy, čluny a voli jsou doma v nový `returnDay`
 * (`marketTripsDay`), nosiči pracují jen do něj (`expeditionLaborNeed`); zboží, koně, vozy a lidé
 * přijdou s výsledkem `turned`. Zaplacené mýto zůstane zaplacené.
 */
export function turnMarketTripHome(
  state: VillageState,
  day: number,
  expeditionId: number,
): { ok: true; state: VillageState; returnDay: number } | { ok: false; reason: string } {
  const found = state.trade?.expeditions.find((e) => e.id === expeditionId);
  if (!found) return { ok: false, reason: TURN_GONE };
  const refusal = turnHomeRefusal(found, day);
  if (refusal !== null) return { ok: false, reason: refusal };
  const next = cloneState(state);
  const e = next.trade!.expeditions.find((x) => x.id === expeditionId)!;
  const market = e.market!;
  const turnDay = day + 1;
  const returnDay = turnedReturnDay({ ...e, market }, turnDay);
  // kovář je pryč do dne návratu (`away` – smith-visit.ts); dva kováři se stejným dnem návratu
  // jsou si rovni – domů jde ten s nižším id
  if (e.by === 'smith') {
    const smith = next.people.find(
      (p) => p.away?.kind === 'craft' && p.away.untilDay === market.returnDay,
    );
    if (smith) smith.away = { kind: 'craft', untilDay: returnDay };
  }
  market.turnedDay = turnDay;
  market.returnDay = returnDay;
  e.days = returnDay - e.startedDay;
  e.cost = e.porters * e.days;
  (next.outbox ??= []).push({
    villageId: market.villageId,
    day: turnDay,
    ref: `${market.key}:turn`,
    body: { kind: 'market-turn', key: market.key, returnDay },
  });
  return { ok: true, state: next, returnDay };
}

/**
 * Den návratu zásilky otočené ráno dne `turnDay` – jako výprava na trh (`turnedReturnDay`): po zemi
 * den otočení + cesta zpět se sněhem (`landTurnedBackDays`); člunem poměrem dní zpět a tam
 * (tam = `arriveDay − startedDay`, zpět zbytek `days`).
 */
function turnedShipmentReturnDay(
  e: Pick<TradeExpedition, 'startedDay' | 'days' | 'boats' | 'thereLeg'> & { arriveDay: number },
  turnDay: number,
): number {
  const out = Math.max(0, turnDay - e.startedDay);
  const there = e.arriveDay - e.startedDay;
  if ((e.boats?.length ?? 0) === 0 || there <= 0) return turnDay + landTurnedBackDays(e, turnDay);
  return turnDay + Math.ceil((out * Math.max(0, e.days - there)) / there);
}

/**
 * Hráč otočí zásilku dávek `expeditionId` domů (kopie stavu; den `day` je spočtený – otočí se ráno
 * dne `day + 1`): `turnedDay`, `days` a `cost` do návratu nosičů (čluny a voli doma s nimi). Zboží
 * a lidé už ze vsi odešli – vrátí je zpáteční událost zásilky (`ship-back`) v den návratu, kterou
 * zapíše use-case (`turnShipment` v `application/shipments.ts`) i se zrušením příchodu do cíle.
 */
export function turnShipmentHome(
  state: VillageState,
  day: number,
  expeditionId: number,
):
  | { ok: true; state: VillageState; returnDay: number; turnedDay: number; shipmentId: string }
  | { ok: false; reason: string } {
  const found = state.trade?.expeditions.find((e) => e.id === expeditionId);
  if (!found) return { ok: false, reason: TURN_GONE };
  const refusal = turnHomeRefusal(found, day);
  if (refusal !== null) return { ok: false, reason: refusal };
  const next = cloneState(state);
  const e = next.trade!.expeditions.find((x) => x.id === expeditionId)!;
  const turnDay = day + 1;
  const returnDay = turnedShipmentReturnDay({ ...e, arriveDay: e.arriveDay! }, turnDay);
  e.turnedDay = turnDay;
  e.days = returnDay - e.startedDay;
  e.cost = e.porters * e.days;
  return { ok: true, state: next, returnDay, turnedDay: turnDay, shipmentId: e.shipmentId! };
}

/**
 * Tlačítko Domů u výpravy vsi (trade.md – Návrat výpravy): zásilka dávek (`turnShipmentHome` – vrátí
 * i `shipmentId` a den otočení pro use-case), jinak výprava na trh (`turnMarketTripHome`).
 */
export function turnExpeditionHome(
  state: VillageState,
  day: number,
  expeditionId: number,
):
  | {
      ok: true;
      state: VillageState;
      returnDay: number;
      turnedDay?: number;
      shipmentId?: string;
    }
  | { ok: false; reason: string } {
  const found = state.trade?.expeditions.find((e) => e.id === expeditionId);
  if (found?.kind === 'shipment') return turnShipmentHome(state, day, expeditionId);
  return turnMarketTripHome(state, day, expeditionId);
}

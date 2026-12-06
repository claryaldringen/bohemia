import { cloneState } from '../core/clone';
import type { MarketTrip, TradeExpedition, VillageState } from '../types';

// Návrat výpravy na rozkaz – tlačítko Domů (trade.md – Jak je postavené, Návrat výpravy; Martin
// 6. 12. 2026: „U výpravy tvé vsi bude navíc tlačítko Domů.“ – „Ano“): výprava na trh, která jde ven,
// se otočí a vrátí se stejnou cestou se vším, co nese – nic neprodá ani nekoupí. Záměr hráče je ve
// stavu (`MarketTrip.turnedDay`, nový `returnDay`); co výprava nese (koně, vozy, lidé po kusech), je
// v příjezdu ve schránce hostitele – pošta ho odtud vezme a domů zapíše výsledek `turned` na den
// návratu (`market-turn` v odchozí schránce, `application/village-mail.ts`).

/** Výprava už ve vsi není (vrátila se, nebo neexistuje). */
export const TURN_GONE = 'Výprava už není na cestě.';
/** Výprava je u hostitele (nebo tam bude dřív, než se otočí). */
export const TURN_AT_MARKET = 'Výprava už došla na trh.';
/** Výprava se už vrací. */
export const TURN_HOMEWARD = 'Výprava už jde domů.';
/** Kovář jde kovat koně jiné vsi, partner za hledajícím – jdou na žádost jiné vsi. */
export const TURN_ERRAND = 'Výprava jde na žádost jiné vsi.';
/** Zásilka (dávky, zboží jiné vsi) a výprava k dřívějšímu sousedovi. */
export const TURN_NOT_TRIP = 'Tahle výprava se vrátit nedá.';

/**
 * Proč se výprava `e` na rozkaz Domů v den `day` (spočtený den vsi – otočí se ráno dne `day + 1`)
 * vrátit nedá; null – dá. Jen výprava na trh, která ještě nedošla k hostiteli (`arriveDay`) a nevrací
 * se; kovář a partner (jdou na žádost jiné vsi) ne – návrh Clauda. Zásilka (dávky pánovi) ne – otázka
 * pro Martina (trade.md – Návrat výpravy).
 */
export function turnHomeRefusal(e: TradeExpedition, day: number): string | null {
  if (e.kind !== 'market' || !e.market) return TURN_NOT_TRIP;
  if (e.market.turnedDay !== undefined) return TURN_HOMEWARD;
  if (e.by === 'smith' || e.by === 'kin') return TURN_ERRAND;
  if (day + 1 >= e.market.arriveDay) return TURN_AT_MARKET;
  return null;
}

/**
 * Den návratu výpravy otočené ráno dne `turnDay`: den otočení + cesta zpět stejnou cestou – po zemi
 * tolik dní, kolik šla ven (`turnDay − startedDay`); člunem poměrem dní zpět a tam
 * (`backDays ÷ travelDays`, nahoru na celé dny – proti proudu déle).
 */
export function turnedReturnDay(
  e: Pick<TradeExpedition, 'startedDay'> & { market: MarketTrip },
  turnDay: number,
): number {
  const out = Math.max(0, turnDay - e.startedDay);
  const { boats, travelDays, backDays } = e.market;
  if (!boats || travelDays <= 0) return turnDay + out;
  return turnDay + Math.ceil((out * (backDays ?? travelDays)) / travelDays);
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
  const returnDay = turnedReturnDay({ startedDay: e.startedDay, market }, turnDay);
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

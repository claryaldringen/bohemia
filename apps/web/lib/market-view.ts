// Trh pro web (markets.md – Rozhodnutí plánu 2, body 2 a 9): výpravy na cestě pro panel a náhled
// výpravy. Náhled nemá vlastní pravidla – jen převede `checkMarketTrip` jádra se vstupem, který
// server složil z vsi do pohledu dvorce (`VillageManor.market`), a s lidmi na prodej z odpovědi
// serveru pro vybrané počty (`marketTripPeople`). Čistý modul.
import {
  checkMarketTrip,
  type MarketOrder,
  type MarketTripCheck,
  type MarketTripPeople,
  type RiverPath,
  type VillageState,
} from '@bohemia/game';
import type { VillageManor } from './manor-view';

/** Fáze výpravy na trh: cesta tam, na trhu, cesta zpět, čeká na zboží (po termínu bez výsledku). */
export type MarketTripPhase = 'out' | 'market' | 'back' | 'waiting';

/** Výprava na trh na cestě pro panel. */
export interface MarketTripView {
  key: string;
  villageName: string;
  phase: MarketTripPhase;
  /** Dnů do návratu domů (`returnDay` − den), nejméně 0. */
  daysLeft: number;
}

/** Výpravy vsi na trh a kde jsou ve dni `day`. */
export function marketTripViews(state: VillageState, day: number): MarketTripView[] {
  const out: MarketTripView[] = [];
  for (const e of state.trade?.expeditions ?? []) {
    if (e.kind !== 'market' || !e.market) continue;
    const m = e.market;
    const phase: MarketTripPhase =
      day < m.arriveDay
        ? 'out'
        : day < m.arriveDay + m.stayDays
          ? 'market'
          : day < m.returnDay
            ? 'back'
            : 'waiting';
    out.push({
      key: m.key,
      villageName: m.name,
      phase,
      daysLeft: Math.max(0, m.returnDay - day),
    });
  }
  return out;
}

/** Náhled výpravy: lidé, vozy, dny pryč, nebo důvod, proč nejde. */
export interface MarketPreview {
  porters: number;
  carts: number;
  /** Čluny na výpravě (jede-li člunem – `marketTransport`); vozy pak 0 a dny pryč jsou tam i zpět. */
  boats: number;
  awayDays: number;
  reason: string | null;
}

/**
 * Jen převede `checkMarketTrip(order, { ...market, stages })` – žádná vlastní kontrola; úseky cesty
 * `stages` počítá server (`MarketVillage.stages`). `people` je
 * odpověď serveru pro lidi z `order.give` (`marketTripPeople` jádra – kolik skupin odejde a volní
 * dospělí bez nich, stejně jako kontrola výpravy při odeslání); bez lidí ve výběru null. `awayDays`
 * je počet dní pryč (`returnDay` − `departDay`); u odmítnuté výpravy 0.
 */
export function marketPreview(
  order: MarketOrder,
  market: VillageManor['market'],
  stages: readonly number[],
  people: MarketTripPeople | null,
  river?: RiverPath,
): MarketPreview {
  const input: MarketTripCheck = {
    stock: people ? { ...market.stock, ...people.stock } : market.stock,
    homeCarts: market.homeCarts,
    oxenHome: market.oxenHome,
    adults: people ? people.adults : market.adults,
    day: market.day,
    stages,
    ...(market.homeBoats ? { homeBoats: market.homeBoats } : {}),
    ...(market.hasPier ? { hasPier: true } : {}),
    ...(market.closed ? { closed: true as const } : {}),
    ...(river ? { river } : {}),
  };
  const check = checkMarketTrip(order, input);
  if (!check.ok) return { porters: 0, carts: 0, boats: 0, awayDays: 0, reason: check.reason };
  return {
    porters: check.porters,
    carts: check.carts,
    boats: check.boats ?? 0,
    awayDays: check.returnDay - check.departDay,
    reason: null,
  };
}

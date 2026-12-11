import type { ChronicleEvent } from '../types/types-chronicle';
import type { TradeGood, TradeGoods, VillageState } from '../types';
import { groupTradeGoods } from './group-trade';
import { addGood, villageGoodStock } from './trade';

// Obchod skupiny ve vsi – účinky zápisů schránky na ves (groups.md – Obchod skupiny ve vsi,
// Rozhodnutí plánu 3, 4 a 10 – návrh Clauda; plán 2026-12-11-group-trade, Úloha 4). Zápisy vydává
// krok výpravy (`tradeAtVillage`); `ref` drží schránka, takže se každý použije jednou. Vzor je
// `toll-spent` (mince ubudou nejvýš na 0) a `journey-food` (odběr nejvýš do zásoby v den použití):
// co ves mezitím utratila nebo prodala, to ubrat nejde a ztrátu nese ves – zbytek nikdo nedostane.

const GROUP_GOODS: readonly TradeGood[] = groupTradeGoods();

/** Přičte `coins` mincí vsi (záporné ubere nejvýš na 0); prázdná zásoba pole smaže. */
function addCoins(state: VillageState, coins: number): void {
  const next = Math.max(0, (state.coins ?? 0) + coins);
  if (next > 0) state.coins = next;
  else delete state.coins;
}

/** Zápis kroniky obchodu skupiny; `coins` z pohledu vsi (kladné přibyly, záporné ubyly). */
function tradeEntry(
  day: number,
  sold: TradeGoods,
  bought: TradeGoods,
  coins: number,
): ChronicleEvent[] {
  return [{ day, kind: 'group-trade', sold, bought, coins }];
}

/**
 * Hostitel: ubere `take` (co skupina koupila) nejvýš do toho, co má v den `day`, přidá `give` (co
 * skupina prodala) a mince `coins` (kladné přibudou, záporné ubudou nejvýš na 0). Zboží mimo
 * zboží skupiny (lidé, dobytek, koně…) se nemění.
 */
export function applyGroupTrade(
  state: VillageState,
  day: number,
  body: { give: TradeGoods; take: TradeGoods; coins: number },
): ChronicleEvent[] {
  for (const good of GROUP_GOODS) {
    const taken = body.take[good] ?? 0;
    if (taken > 0) addGood(state, good, -Math.min(taken, villageGoodStock(state, good, day)), day);
    const given = body.give[good] ?? 0;
    if (given > 0) addGood(state, good, given, day);
  }
  addCoins(state, body.coins);
  return tradeEntry(day, body.give, body.take, body.coins);
}

/** Rod platil za obchod skupiny: mince vsi ubudou nejvýš na 0, zbytek se nepřičte nikomu. */
export function payGroupTrade(state: VillageState, day: number, coins: number): ChronicleEvent[] {
  addCoins(state, -coins);
  return tradeEntry(day, {}, {}, -coins);
}

/** Domovská ves dostala mince za prodej skupiny. */
export function earnGroupTrade(state: VillageState, day: number, coins: number): ChronicleEvent[] {
  addCoins(state, coins);
  return tradeEntry(day, {}, {}, coins);
}

import {
  COIN_GOOD,
  TRADE_GOODS,
  caravanPurse,
  type CaravanLedgerEntry,
  type TradeGoods,
} from '../domain/village';
import type { CaravanHanded, MerchantCaravan } from './caravans';

// Měšec karavany ve světě (plán kupecké ekonomiky 2026-12-06 – Rozhodnutí plánu 4, 5, 7, 12 a 13;
// markets.md – Kupecká karavana, body 3 a 4 – Martin 6. 12. 2026: „Ano takhle to zní dobře“,
// „Ano, rozděl měšec na zastávky“): plný měšec při vjezdu, díl zastávky, vyúčtování dílů ze souhrnu
// vsi a mýto z měšce. Čisté pomocníky kroku světa karavan (`stepCaravans`) – mutují jen karavanu.

/**
 * Karavana, která vjela před měšcem (bez `purse`), dostane plný měšec `caravanPurse()` a prázdný
 * náklad (Rozhodnutí plánu 13). Idempotentní – karavaně s měšcem nic nezmění.
 */
export function withPurse(c: MerchantCaravan): void {
  c.purse ??= caravanPurse();
  c.cargo ??= {};
}

/**
 * Díl zastávky (Rozhodnutí plánu 5): ⌊mince v ruce ÷ zastávky před karavanou včetně této⌋ –
 * poslední zastávka dostane celý zbytek, prázdný měšec nic (nedělí nulou).
 */
export function stopShare(purse: number, stopsAhead: number): number {
  return Math.max(0, Math.floor(purse / Math.max(1, stopsAhead)));
}

/** Přičte zboží `goods` do `into` (mutuje; mince ne – jdou do měšce). */
function addGoods(into: TradeGoods, goods: TradeGoods): void {
  for (const good of TRADE_GOODS) {
    const amount = goods[good] ?? 0;
    if (good === COIN_GOOD || !(amount > 0)) continue;
    into[good] = (into[good] ?? 0) + amount;
  }
}

/**
 * Vyúčtování dílů (Rozhodnutí plánu 12; Review Focus 1): nevyúčtované díly každé vsi pokryje
 * nejstarší zápis vyúčtování téhož klíče (`ledgerOf` – souhrn vsi z okamžiku kroku) s dnem odjezdu
 * ≥ dni předání – všechny díly vsi předané do toho dne; mince jdou do měšce, koupené zboží
 * (`bought`) a vrácený náklad (`cargo`) do nákladu. Zápis s dnem nejvýš posledního použitého
 * (`MerchantCaravan.settled`) už nic nepokryje – díl předaný týž den, který ves zpracuje pozdě, čeká
 * na další zápis (návrh Clauda). Ves bez zápisu (spí) – díl čeká a karavana s ním nepočítá.
 */
export function settleHanded(
  c: MerchantCaravan,
  ledgerOf: (villageId: string) => readonly CaravanLedgerEntry[] | undefined,
): void {
  if (!c.handed || c.handed.length === 0) return;
  const villages = [...new Set(c.handed.map((h) => h.villageId))];
  for (const villageId of villages) {
    const since = c.settled?.[villageId] ?? -Infinity;
    const entries = (ledgerOf(villageId) ?? [])
      .filter((e) => e.key === c.key && e.day > since)
      .sort((a, b) => a.day - b.day);
    for (const entry of entries) {
      const pending: CaravanHanded[] = c.handed;
      const covered = pending.filter((h) => h.villageId === villageId && h.day <= entry.day);
      if (covered.length === 0) continue;
      c.purse = (c.purse ?? 0) + entry.coins;
      const cargo = (c.cargo ??= {});
      addGoods(cargo, entry.bought);
      addGoods(cargo, entry.cargo);
      c.handed = pending.filter((h) => !covered.includes(h));
      (c.settled ??= {})[villageId] = entry.day;
    }
  }
  if (c.handed.length === 0) delete c.handed;
}

/**
 * Mýto z měšce (Rozhodnutí plánu 7): poplatky hlídek `fees` v pořadí cesty – celé, má-li karavana
 * dost mincí, jinak, co má, napřed první hlídce na cestě.
 */
export function tollShares(purse: number, fees: readonly number[]): number[] {
  let left = Math.max(0, purse);
  return fees.map((fee) => {
    const coins = Math.min(fee, left);
    left -= coins;
    return coins;
  });
}

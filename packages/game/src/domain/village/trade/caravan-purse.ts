// Měšec dálkové karavany (plán kupecké ekonomiky 2026-12-06 – Rozhodnutí plánu 4; markets.md –
// Kupecká karavana, bod 3 – Martin 6. 12. 2026: „Ano takhle to zní dobře“): karavana přiveze tolik
// mincí, kolik by stál plný náklad jejích lidí a vozů (`CARAVANS.loadKg`) zbožím jejího seznamu
// (`MERCHANTS.wants`) v poměru seznamu za výchozí ceny – víc by neodvezla.
import { CARAVANS, MERCHANTS, TRADE_GOOD_VALUES } from '../rules';
import type { TradeGoods } from '../types';
import { TRADE_GOODS } from './goods';
import { initialPrice } from './market-prices';

/**
 * Měšec karavany při vjezdu do světa v mincích: ⌊Σ seznam × výchozí cena × `CARAVANS.loadKg` ÷
 * Σ seznam × `carryKg`⌋ – při dnešních číslech 3 360 (zlato a otroci nic neváží, ≈ 87 % hodnoty je
 * zlato). Seznam bez váhy (jen zlato a lidé) nosnost neomezí – měšec 0 (technická mez, ať nevznikne
 * nekonečno).
 */
export function caravanPurse(): number {
  const list: TradeGoods = MERCHANTS.wants;
  let value = 0;
  let kg = 0;
  for (const good of TRADE_GOODS) {
    const amount = list[good] ?? 0;
    value += amount * initialPrice(good);
    kg += amount * TRADE_GOOD_VALUES[good].carryKg;
  }
  return kg > 0 ? Math.floor((value * CARAVANS.loadKg) / kg) : 0;
}

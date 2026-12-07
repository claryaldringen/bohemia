// Nabídka a poptávka hostitele pro cenu dne (markets.md – Kupecká karavana, bod 6 – Martin
// 6. 12. 2026: „Ano, počítej vlastní potřebu vsi u všeho zboží“). Co ves na trhu opravdu prodá
// a koupí, dál určuje `marketStance`; cenu ale hýbe celá zásoba vsi proti její vlastní potřebě.
// Čistá funkce, stav nemění.
import { CARAVANS } from '../rules';
import type { MarketStance, TradeGood, TradeGoods, VillageState } from '../types';
import { COIN_GOOD, GOLD_GOOD, TRADE_GOODS, isPeopleGood } from './goods';
import { NOISE_KG } from './market-stance';
import { villageGoodStock } from './trade';

/** Zboží, které jde do ceny dne jen nabídkou a seznamem: lidé, mince a zlato (návrh Clauda). */
function onStanceOnly(good: TradeGood): boolean {
  return isPeopleGood(good) || good === COIN_GOOD || good === GOLD_GOOD;
}

/** Jídlo vsi, které ves prodá kupcům karavany navíc k nabídce trhu (`withTripFood`). */
function isTripFood(good: TradeGood): boolean {
  return (CARAVANS.hostTripFoods as readonly TradeGood[]).includes(good);
}

/**
 * S a D hostitele pro cenu dne `day` (`nextPrices`; markets.md – Kupecká karavana, bod 6,
 * a Rozhodnutí plánu kupecké ekonomiky, bod 1 – návrh Clauda): do S jde celá zásoba
 * (`villageGoodStock`), do D vlastní potřeba = zásoba − nabídka + seznam (`stance`, nejméně 0).
 * Rozdíl D − S je stejný jako u nabídky a seznamu, jen se dělí větším D + S – ves s velkou zásobou
 * vůči potřebě hýbe cenou méně, ves, které zboží chybí, ho zdraží. Lidé (i otroci), mince a zlato
 * zůstávají na nabídce a seznamu (zásoba lidí není zboží). Maso, sýr a luštěniny, které ves kupcům
 * prodá jen proto, že je nahradí obilím (`CARAVANS.hostTripFoods` – Martin 7. 12. 2026, Otázka 1), jsou
 * dál celé vlastní potřebou (D = zásoba + seznam – návrh Clauda): co kupci chtějí, cenu zvedne, tím
 * víc, čím méně ho ves má. Prázdné položky se nezapisují.
 */
export function hostPriceTotals(
  state: VillageState,
  day: number,
  stance: MarketStance,
): { offered: TradeGoods; wanted: TradeGoods } {
  const offered: TradeGoods = {};
  const wanted: TradeGoods = {};
  for (const good of TRADE_GOODS) {
    const offer = stance.offer[good];
    const wants = stance.wants[good];
    if (onStanceOnly(good)) {
      if (offer !== undefined) offered[good] = offer;
      if (wants !== undefined) wanted[good] = wants;
      continue;
    }
    // nabídka je nejvýš zásoba (`marketStance`) – max jen proti šumu, aby D − S = seznam − nabídka
    const stock = Math.max(villageGoodStock(state, good, day), offer ?? 0);
    const sold = isTripFood(good) ? 0 : (offer ?? 0);
    const need = stock - sold + (wants ?? 0);
    if (stock > NOISE_KG) offered[good] = stock;
    if (need > NOISE_KG) wanted[good] = need;
  }
  return { offered, wanted };
}

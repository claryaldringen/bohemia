import { describe, expect, it } from 'vitest';
import type { MarketArrival, VillageState } from '../../types';
import { joinMarket, marketDay } from '../market';
import { initialPrice } from '../market-prices';
import { marketStance } from '../market-stance';
import { hostPriceTotals } from '../price-stance';
import { villageGoodStock } from '../trade';
import { D, marketVillage, report } from './market-fixtures';

// Vlastní potřeba vsi v ceně dne (markets.md – Kupecká karavana, bod 6 – Martin 6. 12. 2026:
// „Ano, počítej vlastní potřebu vsi u všeho zboží“): hostitel dává do nabídky ceny celou zásobu
// a do poptávky vlastní potřebu = zásoba − nabídka + seznam (`marketStance`).

/** Ves M s 2 000 kg obilí nad pojistku, vínem, uzeným a hromadou klád. */
function stockedVillage(): VillageState {
  const s = marketVillage(0);
  s.storesKg += 2_000;
  s.wineL = 500;
  s.meatKg = 200;
  s.woodLogs = 37;
  return s;
}

/** Výprava z Vlkova, která obilí nenese ani neshání – klády za krávu. */
const trip: MarketArrival = {
  key: 'market:h:1',
  fromVillageId: 'h',
  fromName: 'Vlkov',
  stayDays: 1,
  travelDays: 0,
  goods: { logs: 10 },
  horses: [],
  wants: { cows: 1 },
  report,
};

describe('vlastní potřeba vsi v ceně dne (markets.md – Kupecká karavana, bod 6)', () => {
  const state = stockedVillage();
  const day = D;
  const stance = marketStance(state, day);

  it('celá zásoba v nabídce, vlastní potřeba v poptávce', () => {
    const { offered, wanted } = hostPriceTotals(state, day, stance);
    const grain = villageGoodStock(state, 'grain', day);
    expect(stance.offer.grain).toBeGreaterThan(0);
    expect(offered.grain).toBeCloseTo(grain);
    expect(wanted.grain).toBeCloseTo(grain - (stance.offer.grain ?? 0) + (stance.wants.grain ?? 0));
    // maso ves nenabízí – potřeba = zásoba
    expect(offered.meat).toBe(200);
    expect(offered.meat).toBeCloseTo(wanted.meat ?? 0);
    // víno nad roční potřebu nabízí, zbytek je potřeba vsi
    expect(offered.wine).toBe(500);
    expect(wanted.wine ?? 0).toBeCloseTo(500 - (stance.offer.wine ?? 0) + (stance.wants.wine ?? 0));
    // klády celá hromada v nabídce
    expect(offered.logs).toBe(37);
    expect(wanted.logs ?? 0).toBe(0);
  });

  it('lidé, mince a zlato zůstávají na nabídce a seznamu', () => {
    const { offered, wanted } = hostPriceTotals(state, day, stance);
    expect(offered.men).toBe(stance.offer.men);
    expect(wanted.men).toBe(stance.wants.men);
    expect(offered.slaves).toBe(stance.offer.slaves);
    expect(offered.coins).toBeUndefined();
    expect(wanted.coins).toBeUndefined();
    expect(offered.gold).toBe(stance.offer.gold);
  });

  it('přebytek obilí zlevní cenu dne méně než dřív', () => {
    // tržní den s jednou výpravou bez obilí: P' = P × (1 + 0,1 × (D − S) ÷ (D + S)),
    // D = potřeba vsi, S = zásoba vsi (výprava obilí nenese ani neshání)
    const s = structuredClone(state);
    joinMarket(s, day, trip);
    const dayStance = marketStance(s, day);
    const stock = villageGoodStock(s, 'grain', day);
    const need = stock - (dayStance.offer.grain ?? 0) + (dayStance.wants.grain ?? 0);
    // cena nad dnem – výchozí cena je spodní mez (Spodní cena), níž by neklesla
    const p0 = 2 * initialPrice('grain');
    s.market!.prices.grain = p0;
    marketDay(s, day);
    expect(s.market!.prices.grain).toBeCloseTo(
      p0 * (1 + (0.1 * (need - stock)) / (need + stock)),
      12,
    );
    // dřív: S = nabídka, D = 0 → × 0,9
    expect(s.market!.prices.grain!).toBeGreaterThan(p0 * 0.9);
  });
});

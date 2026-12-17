import { describe, expect, it } from 'vitest';
import { CARAVANS, CARTS, MERCHANTS, TRADE, TRADE_GOOD_VALUES } from '../../rules';
import type { TradeGoods } from '../../types';
import { caravanPurse } from '../caravan-purse';
import { TRADE_GOODS } from '../goods';
import { initialPrice } from '../market-prices';

// Měšec dálkové karavany (plán kupecké ekonomiky 2026-12-06 – Rozhodnutí plánu 4; markets.md –
// Kupecká karavana, body 2 a 3 – Martin 6. 12. 2026: „Ano takhle to zní dobře“): tolik mincí, kolik
// by stál plný náklad lidí a vozů karavany zbožím seznamu za výchozí ceny.

describe('caravanPurse', () => {
  it('nosnost karavany: 4 čtyřkoláky po 800 kg a 8 lidí po 25 kg = 3 400 kg', () => {
    expect(CARAVANS.carts).toBe(4);
    expect(CARAVANS.loadKg).toBe(
      CARAVANS.carts * CARTS.loadKg['four-wheel'] + CARAVANS.people * TRADE.porterKg,
    );
    expect(CARAVANS.loadKg).toBe(3_400);
  });

  it('měšec = plný náklad zbožím seznamu za výchozí ceny (3 350 mincí)', () => {
    const list: TradeGoods = MERCHANTS.wants;
    const value = TRADE_GOODS.reduce((s, g) => s + (list[g] ?? 0) * initialPrice(g), 0);
    const kg = TRADE_GOODS.reduce((s, g) => s + (list[g] ?? 0) * TRADE_GOOD_VALUES[g].carryKg, 0);
    // zlato a otroci nic neváží – seznam váží 484 kg (med 100, víno 300, vosk 24, 300 kožešin po 0,2 kg = 60)
    expect(kg).toBe(484);
    expect(caravanPurse()).toBe(Math.floor((value * CARAVANS.loadKg) / kg));
    // zlato 416,67 + med 6,67 + víno 1,67 + vosk 8 + kožešiny 4 + otroci 40 = 477 mincí
    // × 3 400 ÷ 484 kg = 3 350,8
    expect(caravanPurse()).toBe(3_350);
  });
});

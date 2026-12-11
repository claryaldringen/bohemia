import { describe, expect, it } from 'vitest';
import { previewGroupTrade, type GroupTradeView } from '../group-trade';

// Náhled rozdílu v mincích pro dialog Obchodu (plán 2026-12-11-group-trade – Úloha 7): táž funkce
// jako krok výpravy nad hotovou nabídkou vsi.

const view = (over: Partial<GroupTradeView> = {}): GroupTradeView => ({
  prices: { grain: 0.1, meat: 1 },
  sells: { grain: 500 },
  buys: { meat: 40 },
  carried: { meat: 30 },
  coins: 100,
  hostCoins: 50,
  room: 200,
  ...over,
});

describe('previewGroupTrade', () => {
  it('nákup nad prodej platí rod, nahoru na celé mince', () => {
    expect(previewGroupTrade(view(), { give: {}, wants: { grain: 105 } })).toEqual({
      ok: true,
      payCoins: 11,
      receiveCoins: 0,
    });
  });

  it('prodej nad nákup platí ves, dolů', () => {
    expect(previewGroupTrade(view(), { give: { meat: 10 }, wants: {} })).toEqual({
      ok: true,
      payCoins: 0,
      receiveCoins: 10,
    });
  });

  it('rod nemá mince, skupina to neunese, prázdná objednávka', () => {
    expect(previewGroupTrade(view({ coins: 2 }), { give: {}, wants: { grain: 100 } })).toEqual({
      ok: false,
      reason: 'no-coins',
    });
    expect(previewGroupTrade(view({ room: 50 }), { give: {}, wants: { grain: 100 } })).toEqual({
      ok: false,
      reason: 'no-room',
    });
    expect(previewGroupTrade(view(), { give: {}, wants: {} })).toEqual({
      ok: false,
      reason: 'bad-order',
    });
  });
});

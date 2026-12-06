import { describe, expect, it } from 'vitest';
import { smithBarsTargetKg } from '../../village/crafts/crafts';
import { TRADE_GOOD_VALUES } from '../../village/rules/rules-trade';
import { MARKET } from '../../village/rules/rules-market';
import { installmentValue } from '../loan';
import { coinsOf, goldOf, ironBarsOf, noMacroGoods } from '../macro';
import { dispatchShipment, receiveShipment } from '../shipment';
import { checkBundle } from '../terms';
import { transportLimit } from '../transport';
import { villageSpare } from '../spare';
import { bundle, DAY, receiver, sender, stagesOf } from './shipment-fixtures';

// Mince, zlato a železné hřivny jako makrokomodity (Martin 5. 12. 2026: „přidej tam mince, zlato,
// i hřivny“). Vzor: wine-commodity.test.ts.

const FIRST = 'E' as const;

describe('mince, zlato a hřivny jako makrokomodity', () => {
  it('výhled: všechny mince, všechno zlato (celé g), hřivny nad zásobu kováře', () => {
    const none = sender();
    const empty = villageSpare(none, DAY);
    expect([empty.coins, empty.goldG, empty.ironBarsKg]).toEqual([0, 0, 0]);
    const s = sender();
    s.coins = 37;
    s.gold = 12.7;
    const target = smithBarsTargetKg(s, DAY);
    s.crafts = { charcoalKg: 0, potteryKg: 0, ironBarsKg: target + 40.6 };
    const spare = villageSpare(s, DAY);
    expect(spare.coins).toBe(37);
    expect(spare.goldG).toBe(12);
    expect(spare.ironBarsKg).toBe(40);
    s.crafts.ironBarsKg = target - 1;
    expect(villageSpare(s, DAY).ironBarsKg).toBe(0);
  });

  it('doprava: hřivny jako obilí, mince a zlato jeden nosič (bez váhy)', () => {
    const land = transportLimit(sender(), DAY, stagesOf(1));
    expect(land.ironBarsKg).toBe(land.grainKg);
    expect(land.coins).toBeGreaterThan(0);
    expect(land.goldG).toBeGreaterThan(0);
  });

  it('podmínky: v mezích projdou (i samy), záporné a zlomky mincí ne, starší svazek = 0', () => {
    const base = { ...noMacroGoods(), people: { families: 0, men: 0, women: 0 }, laborDays: 0 };
    expect(checkBundle({ ...base, coins: 20 })).toBeNull();
    expect(checkBundle({ ...base, goldG: 5 })).toBeNull();
    expect(checkBundle({ ...base, ironBarsKg: 100 })).toBeNull();
    expect(checkBundle({ ...base, coins: -1 })).not.toBeNull();
    expect(checkBundle({ ...base, coins: 1.5 })).not.toBeNull();
    expect(coinsOf({} as never) + goldOf({} as never) + ironBarsOf({} as never)).toBe(0);
  });

  it('hodnota splátky: mince 90 kg obilí, zlato 2,4 g za minci, hřivny podle obchodu', () => {
    const v = (g: object): number => installmentValue({ ...noMacroGoods(), ...g });
    expect(v({ coins: 2 })).toBe(2 * MARKET.grainKgPerCoin);
    expect(v({ goldG: 2.4 })).toBeCloseTo(MARKET.grainKgPerCoin, 9);
    expect(v({ ironBarsKg: 10 })).toBe(10 * TRADE_GOOD_VALUES.ironBars.valueKg);
  });

  it('zásilka: mince, zlato a hřivny odejdou ze vsi a přibudou v cíli', () => {
    const from = sender();
    from.coins = 50;
    from.gold = 20.5;
    from.crafts = { charcoalKg: 0, potteryKg: 0, ironBarsKg: 100 };
    const to = receiver();
    to.coins = 5;
    const sent = dispatchShipment(from, DAY, {
      bundle: bundle({ coins: 30, goldG: 10, ironBarsKg: 40 }),
      cells: 1,
      stages: stagesOf(1),
      firstStep: FIRST,
    });
    if (!sent.ok) throw new Error(sent.reason);
    expect(sent.state.coins).toBe(20);
    expect(sent.state.gold).toBeCloseTo(10.5, 9);
    expect(sent.state.crafts!.ironBarsKg).toBe(60);
    expect(from.coins).toBe(50);
    expect(sent.body).toMatchObject({ coins: 30, goldG: 10, ironBarsKg: 40 });
    const [event] = receiveShipment(to, DAY + 2, sent.body);
    expect(to.coins).toBe(35);
    expect(to.gold).toBe(10);
    expect(to.crafts!.ironBarsKg).toBe(40);
    expect(event).toMatchObject({
      kind: 'shipment-received',
      goods: { coins: 30, goldG: 10, ironBarsKg: 40 },
    });
  });

  it('zásilka: co ves nemá nebo po zlomcích se odmítne', () => {
    const send = (s = sender(), b = {}) =>
      dispatchShipment(s, DAY, {
        bundle: bundle(b),
        cells: 1,
        stages: stagesOf(1),
        firstStep: FIRST,
      });
    expect(send(undefined, { coins: 1 })).toEqual({ ok: false, reason: 'Ves tolik mincí nemá.' });
    expect(send(undefined, { goldG: 1 })).toEqual({ ok: false, reason: 'Ves tolik zlata nemá.' });
    expect(send(undefined, { ironBarsKg: 1 })).toEqual({
      ok: false,
      reason: 'Ves tolik hřiven nemá.',
    });
    const rich = sender();
    rich.coins = 10;
    expect(send(rich, { coins: 1.5 })).toEqual({
      ok: false,
      reason: 'Mince se vozí po celých kusech.',
    });
  });

  it('ves bez mincí a zlata: zásilka obilí nemá klíče navíc', () => {
    const sent = dispatchShipment(sender(), DAY, {
      bundle: bundle({ grainKg: 100 }),
      cells: 1,
      stages: stagesOf(1),
      firstStep: FIRST,
    });
    if (!sent.ok) throw new Error(sent.reason);
    expect(sent.state.coins).toBeUndefined();
    expect('coins' in sent.body || 'goldG' in sent.body || 'ironBarsKg' in sent.body).toBe(false);
  });
});

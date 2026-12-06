import { describe, expect, it } from 'vitest';
import type { RiverPath } from '../../world/skeleton';
import { wineYearNeedL } from '../../village/trade/wine-need';
import type { VillageState } from '../../village/types';
import { installmentValue } from '../loan';
import { noMacroGoods, wineOf } from '../macro';
import { dispatchShipment, receiveShipment } from '../shipment';
import { checkBundle } from '../terms';
import { transportLimit } from '../transport';
import { villageSpare } from '../spare';
import { TRADE_GOOD_VALUES } from '../../village/rules/rules-trade';
import { bundle, DAY, receiver, sender, stagesOf } from './shipment-fixtures';

// Víno jako makrokomodita (plán víno – Úloha 10; Martin 3. 12. 2026: víno smí vazal odvádět pánovi
// jako obilí nebo kámen, „ano“). Vzor: stone-commodity.test.ts.

const FIRST = 'E' as const;
const down = (cells: number): RiverPath => ({ direction: 'down', cells });

function withWine(l: number): VillageState {
  const s = sender();
  s.wineL = l;
  return s;
}

describe('víno jako makrokomodita', () => {
  it('výhled: litry nad roční potřebu vsi, ves bez vína nic', () => {
    const none = sender();
    expect(villageSpare(none, DAY).wineL).toBe(0);
    expect(none.wineL).toBeUndefined();
    const need = Math.ceil(wineYearNeedL(none, DAY));
    expect(need).toBeGreaterThan(0);
    const s = withWine(need + 700);
    expect(villageSpare(s, DAY).wineL).toBe(700);
    expect(villageSpare(withWine(need - 1), DAY).wineL).toBe(0);
  });

  it('doprava: víno jako obilí (litr = kg), po zemi i člunem', () => {
    const s = sender();
    const land = transportLimit(s, DAY, stagesOf(1));
    expect(land.wineL).toBe(land.grainKg);
  });

  it('podmínky: víno v mezích projde (i samo), záporné ne, uložený svazek bez vína = 0', () => {
    const base = {
      ...noMacroGoods(),
      people: { families: 0, men: 0, women: 0 },
      laborDays: 0,
    };
    expect(checkBundle({ ...base, wineL: 1_000 })).toBeNull();
    expect(checkBundle({ ...base, wineL: -1 })).not.toBeNull();
    expect(checkBundle(base)).not.toBeNull();
    expect(wineOf({} as never)).toBe(0);
  });

  it('hodnota splátky: litr za cenu obchodu', () => {
    expect(installmentValue({ ...noMacroGoods(), wineL: 100 })).toBeCloseTo(
      100 * TRADE_GOOD_VALUES.wine.valueKg,
      9,
    );
  });

  it('zásilka: dávka 1 000 l vína místo 500 kg obilí, cíl má víno, odesílatel méně', () => {
    const from = withWine(2_000);
    const to = receiver();
    const sent = dispatchShipment(from, DAY, {
      bundle: bundle({ wineL: 1_000 }),
      cells: 1,
      stages: stagesOf(1),
      firstStep: FIRST,
    });
    if (!sent.ok) throw new Error(sent.reason);
    expect(sent.state.wineL).toBe(1_000);
    expect(from.wineL).toBe(2_000);
    expect(sent.body.wineL).toBe(1_000);
    expect(sent.state.trade!.expeditions[0]!.give.wine).toBe(1_000);
    const [event] = receiveShipment(to, DAY + 2, sent.body);
    expect(to.wineL).toBe(1_000);
    expect(event).toMatchObject({ kind: 'shipment-received', goods: { wineL: 1_000 } });
    // obilí vedle: obojí dohromady
    const mixed = dispatchShipment(withWine(2_000), DAY, {
      bundle: bundle({ wineL: 500, grainKg: 500 }),
      cells: 1,
      stages: stagesOf(1),
      firstStep: FIRST,
    });
    expect(mixed.ok).toBe(true);
  });

  it('zásilka: bez vína, nad mez dopravy a po zlomcích litru odmítnuta', () => {
    expect(
      dispatchShipment(sender(), DAY, {
        bundle: bundle({ wineL: 10 }),
        cells: 1,
        stages: stagesOf(1),
        firstStep: FIRST,
      }),
    ).toEqual({ ok: false, reason: 'Ves tolik vína nemá.' });
    const rich = withWine(1_000_000);
    expect(
      dispatchShipment(rich, DAY, {
        bundle: bundle({ wineL: 1_000_000 }),
        cells: 1,
        stages: stagesOf(1),
        firstStep: FIRST,
      }),
    ).toEqual({ ok: false, reason: 'Vína je víc, než ves unese.' });
    expect(
      dispatchShipment(withWine(100), DAY, {
        bundle: bundle({ wineL: 10.5 }),
        cells: 1,
        stages: stagesOf(1),
        firstStep: FIRST,
      }),
    ).toEqual({ ok: false, reason: 'Víno se vozí po celých litrech.' });
  });

  it('po proudu člunem rychleji než po zemi', () => {
    const boated = (): VillageState => {
      const s = withWine(2_000);
      s.piers = [{ id: 1, position: { x: 10, z: 10, rotation: 0 }, builtDay: DAY - 100 }];
      s.boats = [1, 2].map((id) => ({ id, builtDay: DAY - 50 }));
      return s;
    };
    const by = dispatchShipment(boated(), DAY, {
      bundle: bundle({ wineL: 600 }),
      cells: 3,
      stages: stagesOf(3),
      firstStep: FIRST,
      river: down(3),
    });
    const land = dispatchShipment(boated(), DAY, {
      bundle: bundle({ wineL: 600 }),
      cells: 3,
      stages: stagesOf(3),
      firstStep: FIRST,
    });
    if (!by.ok || !land.ok) throw new Error('zásilka měla jít');
    expect(by.state.trade!.expeditions[0]!.boats).toBeDefined();
    expect(by.arrivesDay).toBeLessThan(land.arrivesDay);
  });

  it('ves bez vína: zásilka obilí beze změny stavu (bez klíče wineL)', () => {
    const sent = dispatchShipment(sender(), DAY, {
      bundle: bundle({ grainKg: 100 }),
      cells: 1,
      stages: stagesOf(1),
      firstStep: FIRST,
    });
    if (!sent.ok) throw new Error(sent.reason);
    expect(sent.state.wineL).toBeUndefined();
    expect('wineL' in sent.body).toBe(false);
  });
});

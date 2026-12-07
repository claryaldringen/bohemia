import { describe, expect, it } from 'vitest';
import { CARAVANS, caravanPurse, type CaravanLedgerEntry } from '../../domain/village';
import {
  caravanLoadKg,
  freeLoadKg,
  settleHanded,
  splitCargo,
  stopShare,
  tollShares,
  withPurse,
} from '../caravan-trade';
import type { MerchantCaravan } from '../caravans';

// Měšec karavany ve světě (plán kupecké ekonomiky 2026-12-06 – Úloha 2b, Rozhodnutí plánu 4, 5, 7,
// 12 a 13): plný měšec při vjezdu, díl zastávky, vyúčtování ze souhrnu vsi a mýto z měšce.

const KEY = 'caravan:600:3';

/** Karavana na cestě – plán a poloha tu nehrají roli. */
function caravan(over: Partial<MerchantCaravan> = {}): MerchantCaravan {
  return {
    key: KEY,
    fromGate: 0,
    toGate: 1,
    plan: { legs: [], milliDays: 0, tollCoins: 0, cost: 0 },
    leg: 0,
    at: { kind: 'gate', gate: 0 },
    milliDay: 600_000,
    ...over,
  };
}

/** Vyúčtování kupce karavany `KEY` ve vsi s odjezdem v den `day`. */
function entry(day: number, over: Partial<CaravanLedgerEntry> = {}): CaravanLedgerEntry {
  return { key: KEY, day, coins: 0, bought: {}, paid: {}, cargo: {}, ...over };
}

describe('withPurse – karavana z doby před měšcem', () => {
  it('bez měšce dostane plný měšec a prázdný náklad, jednou', () => {
    const c = caravan();
    withPurse(c);
    expect(c.purse).toBe(caravanPurse());
    expect(c.cargo).toEqual({});
    c.purse = 12;
    c.cargo = { honey: 3 };
    withPurse(c);
    expect(c.purse).toBe(12);
    expect(c.cargo).toEqual({ honey: 3 });
  });

  it('náklad z doby před nákladem (Úloha 3b) – jídlo na cestu z nákladu zmizí, zboží seznamu zůstane', () => {
    const c = caravan({ purse: 12, cargo: { grain: 300, hay: 40, honey: 20, gold: 2.4 } });
    withPurse(c);
    expect(c.cargo).toEqual({ honey: 20, gold: 2.4 });
  });
});

describe('stopShare – díl zastávky', () => {
  it('měšec ÷ zastávky před karavanou včetně této, dolů na celé mince', () => {
    expect(stopShare(3_360, 10)).toBe(336);
    expect(stopShare(3_024, 9)).toBe(336);
    expect(stopShare(100, 3)).toBe(33);
  });

  it('poslední zastávka dostane celý zbytek; měšec 0 nic a nedělí nulou', () => {
    expect(stopShare(1_234, 1)).toBe(1_234);
    expect(stopShare(1_234, 0)).toBe(1_234);
    expect(stopShare(0, 5)).toBe(0);
    expect(stopShare(0, 0)).toBe(0);
  });
});

describe('settleHanded – vyúčtování dílů', () => {
  it('vrátí mince a zboží jednou', () => {
    const c = caravan({
      purse: 1_000,
      cargo: {},
      handed: [{ villageId: 'a', day: 600, coins: 336 }],
    });
    const ledger = [
      entry(600, { coins: 300, bought: { honey: 20 }, paid: { honey: 36 }, cargo: { wine: 5 } }),
    ];
    settleHanded(c, (id) => (id === 'a' ? ledger : undefined));
    expect(c.purse).toBe(1_300);
    expect(c.cargo).toEqual({ honey: 20, wine: 5 });
    expect(c.handed).toBeUndefined();
    settleHanded(c, (id) => (id === 'a' ? ledger : undefined));
    expect(c.purse).toBe(1_300);
    expect(c.cargo).toEqual({ honey: 20, wine: 5 });
  });

  it('ves bez vyúčtování (spí) – díl čeká a mince se nepočítají', () => {
    const c = caravan({
      purse: 500,
      cargo: {},
      handed: [{ villageId: 'a', day: 600, coins: 336 }],
    });
    settleHanded(c, () => undefined);
    settleHanded(c, () => []);
    expect(c.purse).toBe(500);
    expect(c.handed).toEqual([{ villageId: 'a', day: 600, coins: 336 }]);
  });

  it('zápis starší než předání, cizí klíč ani jiná ves díl nepokryjí', () => {
    const c = caravan({ purse: 0, cargo: {}, handed: [{ villageId: 'a', day: 610, coins: 100 }] });
    settleHanded(c, (id) =>
      id === 'a'
        ? [entry(605, { coins: 50 }), { ...entry(612, { coins: 70 }), key: 'caravan:600:4' }]
        : [entry(612, { coins: 90 })],
    );
    expect(c.purse).toBe(0);
    expect(c.handed).toHaveLength(1);
  });

  it('jeden zápis pokryje všechny díly vsi předané do dne odjezdu, další díl čeká na další', () => {
    const c = caravan({
      purse: 0,
      cargo: {},
      handed: [
        { villageId: 'a', day: 600, coins: 100 },
        { villageId: 'b', day: 601, coins: 100 },
        { villageId: 'a', day: 602, coins: 100 },
        { villageId: 'a', day: 640, coins: 100 },
      ],
    });
    settleHanded(c, (id) => (id === 'a' ? [entry(603, { coins: 150 })] : undefined));
    expect(c.purse).toBe(150);
    expect(c.handed).toEqual([
      { villageId: 'b', day: 601, coins: 100 },
      { villageId: 'a', day: 640, coins: 100 },
    ]);
    settleHanded(c, (id) =>
      id === 'a' ? [entry(603, { coins: 150 }), entry(641, { coins: 40 })] : undefined,
    );
    expect(c.purse).toBe(190);
    expect(c.handed).toEqual([{ villageId: 'b', day: 601, coins: 100 }]);
  });

  it('použitý zápis nepokryje díl předaný týž den po vyúčtování (pozdní ves) – až další zápis', () => {
    // krok světa vyúčtoval díl z 600 zápisem z odjezdu 605; týž krok (dny 605…) pak předal vsi
    // nový díl v den 605 – ves ho zpracuje pozdě, zápis 605 už je použitý
    const c = caravan({ purse: 0, cargo: {}, handed: [{ villageId: 'a', day: 600, coins: 100 }] });
    settleHanded(c, () => [entry(605, { coins: 80 })]);
    expect(c.purse).toBe(80);
    c.handed = [{ villageId: 'a', day: 605, coins: 50 }];
    settleHanded(c, () => [entry(605, { coins: 80 })]);
    expect(c.purse).toBe(80);
    settleHanded(c, () => [entry(605, { coins: 80 }), entry(607, { coins: 45 })]);
    expect(c.purse).toBe(125);
    expect(c.handed).toBeUndefined();
  });

  it('jídlo na cestu do nákladu nejde – jen naložené (`loaded`)', () => {
    const c = caravan({ purse: 0, cargo: {}, handed: [{ villageId: 'a', day: 600, coins: 50 }] });
    settleHanded(c, () => [
      entry(600, {
        coins: 20,
        bought: { grain: 300, hay: 40, honey: 12, wine: 9, wax: 5 },
        paid: { grain: 3, hay: 1, honey: 6, wine: 2, wax: 10 },
        loaded: { honey: 10, wax: 5 },
      }),
    ]);
    expect(c.cargo).toEqual({ honey: 10, wax: 5 });
    // med: zaplaceno 6 mincí za 12 kg (i 2 kg na cestu) – nákupní cena 0,5 mince/kg
    expect(c.costs).toEqual({ honey: 0.5, wax: 2 });
  });

  it('zápis bez `loaded` (z doby před Úlohou 3b) – do nákladu jen zboží seznamu', () => {
    const c = caravan({ purse: 0, cargo: {}, handed: [{ villageId: 'a', day: 600, coins: 50 }] });
    settleHanded(c, () => [entry(600, { bought: { grain: 300, hay: 40, honey: 12 } })]);
    expect(c.cargo).toEqual({ honey: 12 });
  });

  it('nákupní cena se průměruje s nákladem', () => {
    // v nákladu 20 kg medu po 0,1, vyúčtování koupilo 10 kg za 2 mince
    const c = caravan({
      purse: 0,
      cargo: { honey: 20 },
      costs: { honey: 0.1 },
      handed: [{ villageId: 'a', day: 600, coins: 10 }],
    });
    settleHanded(c, () => [entry(600, { bought: { honey: 10 }, paid: { honey: 2 } })]);
    expect(c.cargo!.honey).toBe(30);
    expect(c.costs!.honey).toBeCloseTo((20 * 0.1 + 2) / 30, 12);
  });

  it('vrácený náklad ceny nemění; nevyúčtovaný náklad jiné vsi se do průměru počítá', () => {
    const c = caravan({
      purse: 0,
      cargo: {},
      costs: { honey: 0.1 },
      handed: [
        { villageId: 'a', day: 600, coins: 10, cargo: { honey: 10 } },
        { villageId: 'b', day: 600, coins: 10, cargo: { honey: 10 } },
      ],
    });
    // ves a vrátila 10 kg a koupila 10 kg za 3 mince; ves b spí a drží 10 kg po 0,1
    settleHanded(c, (id) =>
      id === 'a'
        ? [entry(600, { bought: { honey: 10 }, paid: { honey: 3 }, cargo: { honey: 10 } })]
        : undefined,
    );
    expect(c.cargo).toEqual({ honey: 20 });
    expect(c.costs!.honey).toBeCloseTo((20 * 0.1 + 3) / 30, 12);
  });

  it('mince z koupeného zboží se do nákladu nepočítají (mince jdou do měšce)', () => {
    const c = caravan({ purse: 0, cargo: {}, handed: [{ villageId: 'a', day: 600, coins: 10 }] });
    settleHanded(c, () => [entry(600, { coins: 4, bought: { coins: 3, gold: 2.4, slaves: 1 } })]);
    expect(c.purse).toBe(4);
    expect(c.cargo).toEqual({ gold: 2.4, slaves: 1 });
  });
});

describe('nosnost a dělení nákladu (Úloha 3b)', () => {
  it('nosnost karavany = CARAVANS.loadKg', () => {
    expect(caravanLoadKg(caravan())).toBe(CARAVANS.loadKg);
    expect(caravanLoadKg(caravan())).toBe(3_400);
  });

  // Otroci karavany (Úloha 4; markets.md – Kupecká karavana, bod 2 – Martin 6. 12. 2026: „Pokud má
  // karavana otroky, unese víc věcí - 25 kg na každého otroka“)
  it('10 otroků přidá 250 kg nosnosti', () => {
    expect(CARAVANS.slaveCarryKg).toBe(25);
    expect(caravanLoadKg(caravan({ cargo: { slaves: 10 } }))).toBe(3_650);
    expect(caravanLoadKg(caravan({ cargo: { honey: 100 } }))).toBe(3_400);
  });

  it('volná nosnost – bez nákladu, předaného nákladu a dílů nosnosti, které vsi drží', () => {
    expect(freeLoadKg(caravan())).toBe(3_400);
    const c = caravan({
      cargo: { honey: 400, gold: 500, slaves: 2 },
      handed: [
        { villageId: 'a', day: 600, coins: 10, cargo: { wine: 100 }, capacityKg: 300 },
        { villageId: 'b', day: 600, coins: 10 },
      ],
    });
    // zlato a otroci nic neváží; 2 otroci nesou 50 kg (Úloha 4)
    expect(freeLoadKg(c)).toBe(3_400 + 2 * 25 - 400 - 100 - 300);
    const full = caravan({ cargo: { wine: 4_000 } });
    expect(freeLoadKg(full)).toBe(0);
  });

  it('náklad mezi dvě vsi mapy – rovným dílem, kusy celé, zbytek první vsi, otroci a zlato zůstanou', () => {
    expect(splitCargo({ wine: 301, furs: 5, slaves: 3, gold: 2.4 }, 2)).toEqual([
      { wine: 150.5, furs: 3 },
      { wine: 150.5, furs: 2 },
    ]);
    expect(splitCargo({ furs: 1 }, 3)).toEqual([{ furs: 1 }, {}, {}]);
    expect(splitCargo({}, 2)).toEqual([{}, {}]);
    expect(splitCargo({ honey: 7 }, 1)).toEqual([{ honey: 7 }]);
  });
});

describe('tollShares – mýto z měšce', () => {
  it('celé mýto, má-li dost; jinak hlídkám v pořadí cesty, co má', () => {
    expect(tollShares(100, [3, 12])).toEqual([3, 12]);
    expect(tollShares(5, [15])).toEqual([5]);
    expect(tollShares(5, [3, 12])).toEqual([3, 2]);
    expect(tollShares(0, [3, 12])).toEqual([0, 0]);
  });
});

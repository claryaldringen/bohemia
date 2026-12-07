import { describe, expect, it } from 'vitest';
import { caravanPurse, type CaravanLedgerEntry } from '../../domain/village';
import { settleHanded, stopShare, tollShares, withPurse } from '../caravan-trade';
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

  it('mince z koupeného zboží se do nákladu nepočítají (mince jdou do měšce)', () => {
    const c = caravan({ purse: 0, cargo: {}, handed: [{ villageId: 'a', day: 600, coins: 10 }] });
    settleHanded(c, () => [entry(600, { coins: 4, bought: { coins: 3, gold: 2.4, slaves: 1 } })]);
    expect(c.purse).toBe(4);
    expect(c.cargo).toEqual({ gold: 2.4, slaves: 1 });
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

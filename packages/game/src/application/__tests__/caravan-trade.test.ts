import { describe, expect, it } from 'vitest';
import { CARAVANS, caravanPurse, type CaravanLedgerEntry } from '../../domain/village';
import {
  caravanLoadKg,
  caravanStopGain,
  freeLoadKg,
  settleHanded,
  splitCargo,
  stopShare,
  tollShares,
  wholePurse,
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

describe('wholePurse – díl zastávky je jen mez (oprava 7. 12. 2026)', () => {
  /** Zastávka: díl z ruky na `ahead` zastávek, zavázaný v `handed` (jako `CaravanRun.stop`). */
  function stopAt(c: MerchantCaravan, villageId: string, day: number, ahead: number): number {
    const coins = stopShare(c.purse ?? 0, ahead);
    c.purse = (c.purse ?? 0) - coins;
    (c.handed ??= []).push({ villageId, day, coins });
    return coins;
  }

  /** Mýto z celého měšce (jako `CaravanRun.atToll` bez otočení). */
  function payToll(c: MerchantCaravan, fee: number): number {
    const [paid] = tollShares(wholePurse(c), [fee]);
    c.purse = (c.purse ?? 0) - paid!;
    return paid!;
  }

  it('měšec = mince v ruce + díly u kupců; mýto je platí, ruka může být v dluhu', () => {
    const c = caravan({ purse: caravanPurse() });
    expect(stopAt(c, 'a', 600, 1)).toBe(caravanPurse());
    expect(c.purse).toBe(0);
    expect(wholePurse(c)).toBe(caravanPurse());
    expect(payToll(c, 15)).toBe(15);
    expect(c.purse).toBe(-15);
    expect(wholePurse(c)).toBe(caravanPurse() - 15);
    // další díl z dluhu je 0
    expect(stopShare(c.purse ?? 0, 2)).toBe(0);
    // kupci utratili 6 mincí – vyúčtování splatí dluh a měšec ubude jen o utracené a mýto
    settleHanded(c, () => [entry(601, { coins: caravanPurse() - 6 })]);
    expect(c.handed).toBeUndefined();
    expect(c.purse).toBe(caravanPurse() - 6 - 15);
    expect(wholePurse(c)).toBe(c.purse);
  });

  it('12 zastávek s mýtem za každou, vyúčtování o zastávku později – utracené a mýta nikdy víc než měšec', () => {
    const c = caravan({ purse: caravanPurse() });
    const stops = 12;
    let spent = 0;
    let tolls = 0;
    for (let i = 0; i < stops; i++) {
      const day = 600 + 2 * i;
      const share = stopAt(c, `v${i}`, day, stops - i);
      tolls += payToll(c, 15);
      // předchozí ves vyúčtuje až po dalším mýtu – kupci utratili (i × 37) % 50 % dílu
      if (i > 0) {
        const prev = c.handed!.find((h) => h.villageId === `v${i - 1}`)!;
        const used = Math.floor((prev.coins * ((37 * i) % 50)) / 100);
        spent += used;
        settleHanded(c, (v) =>
          v === prev.villageId ? [entry(day, { coins: prev.coins - used })] : [],
        );
      }
      expect(share).toBeGreaterThanOrEqual(0);
      expect(caravanPurse() - wholePurse(c)).toBe(spent + tolls);
      expect(spent + tolls).toBeLessThanOrEqual(caravanPurse());
    }
    // poslední ves mýto zaplatila z mincí u kupců – karavana se neotočila ani jednou
    expect(tolls).toBe(15 * stops);
  });

  it('kupci utratí i mince, ze kterých se platilo mýto – dluh v ruce splatí vyúčtování další vsi', () => {
    const c = caravan({ purse: 100 });
    stopAt(c, 'a', 600, 2);
    stopAt(c, 'b', 600, 1);
    expect(c.purse).toBe(0);
    payToll(c, 15);
    // ves a: kupci utratili celý díl
    settleHanded(c, (v) => (v === 'a' ? [entry(601, { coins: 0 })] : []));
    expect(c.purse).toBe(-15);
    expect(wholePurse(c)).toBe(100 - 50 - 15);
    // ves b vrátí celý díl – dluh splatí
    settleHanded(c, (v) => (v === 'b' ? [entry(601, { coins: 50 })] : []));
    expect(c.purse).toBe(35);
  });
});

describe('caravanStopGain – zisk zastávky ve vsi (markets.md – Zisk karavany; Martin 7. 12. 2026)', () => {
  it('průměr za návštěvu – mince proměněné ve zboží do nákladu za ceny, za které ho kupci koupili', () => {
    const ledger = [
      // med a vosk za 300 mincí – celé naložené
      entry(600, {
        bought: { honey: 10, wax: 5 },
        paid: { honey: 200, wax: 100 },
        loaded: { honey: 10, wax: 5 },
      }),
      // obilí na cestu kupci snědí – do zisku nejde; z medu naložili polovinu (za 20 mincí)
      entry(640, {
        bought: { grain: 400, honey: 4 },
        paid: { grain: 30, honey: 40 },
        loaded: { honey: 2 },
      }),
      // návštěva bez nákupu se počítá taky
      entry(700),
    ];
    expect(caravanStopGain(ledger)).toBeCloseTo((300 + 20 + 0) / 3, 9);
  });

  it('bez vyúčtování (ves ještě nenavštívená) 0; zápis bez `loaded` – zboží seznamu z koupeného', () => {
    expect(caravanStopGain(undefined)).toBe(0);
    expect(caravanStopGain([])).toBe(0);
    const old = entry(600, { bought: { grain: 100, honey: 5 }, paid: { grain: 8, honey: 50 } });
    expect(caravanStopGain([old])).toBe(50);
  });
});

describe('přeprodej skladného zboží (markets.md – Rozhodnutí plánu kupecké ekonomiky, bod 16)', () => {
  // Martin 7. 12. 2026 k otázce 3: „Ať ho klidně nakoupí. Zrovna železo je skaldné“

  it('withPurse nechá v nákladu zboží na přeprodej – jídlo z doby před nákladem ne', () => {
    const c = caravan({ purse: 100, cargo: { ironBars: 30, tools: 2, grain: 40, honey: 5 } });
    withPurse(c);
    expect(c.cargo).toEqual({ ironBars: 30, tools: 2, honey: 5 });
  });

  it('vyúčtování naloží železo do nákladu s nákupní cenou', () => {
    const c = caravan({ purse: 0, handed: [{ villageId: 'v', day: 10, coins: 100 }] });
    settleHanded(c, () => [
      entry(10, {
        coins: 85,
        bought: { ironBars: 30 },
        paid: { ironBars: 15 },
        loaded: { ironBars: 30 },
      }),
    ]);
    expect(c.cargo).toEqual({ ironBars: 30 });
    expect(c.costs).toEqual({ ironBars: 0.5 });
  });

  it('zisk zastávky počítá jen zboží seznamu – přeprodej vydělá ve světě, ne za hranicí', () => {
    const ledger = [
      entry(10, {
        bought: { honey: 20, ironBars: 30 },
        paid: { honey: 3, ironBars: 15 },
        loaded: { honey: 20, ironBars: 30 },
      }),
    ];
    expect(caravanStopGain(ledger)).toBeCloseTo(3, 9);
  });
});

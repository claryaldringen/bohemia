import { describe, expect, it } from 'vitest';
import { CARAVAN_DAY_KG } from '../../../landscape/premium/value';
import { FOOD_NEED_KG_PER_YEAR } from '../rules-fields';
import { CARAVANS, MERCHANTS } from '../rules-merchants';
import { TRADE_GOOD_VALUES } from '../rules-trade';

// Čísla karavan (markets.md – Mýto a cesty karavan).

describe('CARAVANS', () => {
  it('karavana: 8 lidí, 8 tažných zvířat (Martin 4. 12. 2026: vozy), 100 ročně', () => {
    // seno zvířete na den stání ve vsi jako kůň doma (markets.md – Rozhodnutí plánu mostů, bod 6)
    expect(CARAVANS).toEqual({
      people: 8,
      animals: 8,
      // 4 čtyřkoláky (8 zvířat = 4 spřežení) a 8 lidí po 25 kg – nosnost karavany (plán kupecké
      // ekonomiky 2026-12-06 – Rozhodnutí plánu 4)
      carts: 4,
      loadKg: 3_400,
      // otrok karavany nese 25 kg jako nosič (markets.md – Kupecká karavana, bod 2 – Martin
      // 6. 12. 2026; plán kupecké ekonomiky – Úloha 4)
      slaveCarryKg: 25,
      hayKgPerAnimalDay: 6,
      // jídlo na cestu do druhé další vsi, nejvýš 30 dní (markets.md – Karavana jí, Martin 6. 12. 2026)
      foodStops: 2,
      foodDaysMax: 30,
      // jídlo vsi kupcům navíc k nabídce trhu, když vyžije z obilí (Martin 7. 12. 2026 – Otázka 1:
      // „To si musí vyhodnotit vesnice - vyžije i z obilí a kupci mohou za maso nabídnout zajímavou cenu“)
      hostTripFoods: ['meat', 'cheese', 'legumes'],
      perYear: 100,
      // den ve vsi – travel.md, Pravidla 3 (Martin 5. 12. 2026)
      stopDays: 1,
      // vyúčtování kupce karavany ve vsi – technická mez paměti (plán kupecké ekonomiky,
      // Rozhodnutí plánu 12)
      ledgerDays: 365,
      // skladné zboží na přeprodej (markets.md – Rozhodnutí plánu kupecké ekonomiky, bod 16 – Martin
      // 7. 12. 2026: „Ať ho klidně nakoupí. Zrovna železo je skaldné“)
      resaleGoods: ['pottery', 'tools', 'woodTools', 'ironBars', 'hides'],
      // síla kupce v boji při přepadení (groups.md – Doplnění při Úloze B14, návrh Clauda)
      guardStrength: 0.6,
    });
  });

  it('zboží na přeprodej je mimo seznam kupce a na kg dražší než obilí (kůže je skladné zboží)', () => {
    for (const good of CARAVANS.resaleGoods) {
      expect(MERCHANTS.wants).not.toHaveProperty(good);
      // kůže (od 16. 12. 2026 jen 4 kg obilí za kus o váze 5 kg, tedy 0,8 na kg – cena podle práce)
      // je v seznamu jako skladné zboží, ne kvůli ceně na kg
      if (good === 'hides') continue;
      const { valueKg, carryKg } = TRADE_GOOD_VALUES[good];
      expect(valueKg / carryKg).toBeGreaterThan(TRADE_GOOD_VALUES.grain.valueKg);
    }
    expect(CARAVANS.resaleGoods).toContain('hides');
    expect(TRADE_GOOD_VALUES.hides.valueKg / TRADE_GOOD_VALUES.hides.carryKg).toBeCloseTo(0.8, 9);
  });

  it('CARAVAN_DAY_KG ze CARAVANS má hodnotu jako dřív z PREMIUM_VALUE.caravan (≈ 7,9 kg)', () => {
    expect(CARAVAN_DAY_KG).toBeCloseTo(7.9, 1);
    // lidé jedí obilí, zvířata seno – lidská část je přesně z pravidel jídla
    const peopleKg = (CARAVANS.people * FOOD_NEED_KG_PER_YEAR.adult) / 365;
    expect(CARAVAN_DAY_KG).toBeGreaterThan(peopleKg);
  });
});

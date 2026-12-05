import { describe, expect, it } from 'vitest';
import { CARAVAN_DAY_KG } from '../../../landscape/premium/value';
import { FOOD_NEED_KG_PER_YEAR } from '../rules-fields';
import { CARAVANS, TOLL } from '../rules-merchants';

// Čísla karavan a mýta (markets.md – Mýto a cesty karavan).

describe('CARAVANS a TOLL', () => {
  it('karavana: 8 lidí, 8 tažných zvířat (Martin 4. 12. 2026: vozy), 100 ročně; mýto výchozí 0', () => {
    // seno zvířete na den stání ve vsi jako kůň doma (markets.md – Rozhodnutí plánu mostů, bod 6)
    expect(CARAVANS).toEqual({ people: 8, animals: 8, hayKgPerAnimalDay: 6, perYear: 100 });
    expect(TOLL.defaultCoins).toBe(0);
  });

  it('CARAVAN_DAY_KG ze CARAVANS má hodnotu jako dřív z PREMIUM_VALUE.caravan (≈ 7,9 kg)', () => {
    expect(CARAVAN_DAY_KG).toBeCloseTo(7.9, 1);
    // lidé jedí obilí, zvířata seno – lidská část je přesně z pravidel jídla
    const peopleKg = (CARAVANS.people * FOOD_NEED_KG_PER_YEAR.adult) / 365;
    expect(CARAVAN_DAY_KG).toBeGreaterThan(peopleKg);
  });
});

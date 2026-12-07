import { describe, expect, it } from 'vitest';
import type { RiverPath } from '../../world/skeleton';
import { boatsAway } from '../../village/crafts/boats';
import type { VillageState } from '../../village/types';
import { noMacroGoods } from '../macro';
import { dispatchShipment } from '../shipment';
import { boatShipmentDays, boatTransportLimit, houseSpare, transportLimit } from '../transport';
import { bundle, DAY, sender, stagesOf } from './shipment-fixtures';

// Dávky pánovi po řece (boats.md – Vozí všechno, co vůz; plán Monoxyly a molo – Úloha 10b):
// zásilka jede celá člunem, nebo celá po zemi; člun jen s molem a čluny doma, po řece a když ušetří
// práci a nezdrží – jinak beze změny.

const down = (cells: number): RiverPath => ({ direction: 'down', cells });
const up = (cells: number): RiverPath => ({ direction: 'up', cells });
const FIRST = 'E' as const;

/** Odesílatel s hotovým molem a `boats` čluny. */
function withBoats(boats = 2, pier = true): VillageState {
  const s = sender();
  if (pier) s.piers = [{ id: 1, position: { x: 10, z: 10, rotation: 0 }, builtDay: DAY - 100 }];
  s.boats = Array.from({ length: boats }, (_, i) => ({ id: i + 1, builtDay: DAY - 50 }));
  return s;
}

describe('dny cesty zásilky člunem', () => {
  it('po proudu rychleji než pěšky, proti proudu pomaleji = člun se nevyplatí', () => {
    // 3 mapy řeky tempem výprav (boatLegDays): po proudu → 8 dní, zpět → 21 (≤ 32 pěšky – 16 tam)
    expect(boatShipmentDays(stagesOf(3), down(3))).toEqual({ arrive: 8, roundTrip: 29 });
    // proti proudu dorazí za 21 dní místo 16
    expect(boatShipmentDays(stagesOf(3), up(3))).toBeNull();
    // v téže mapě člun nejede
    expect(boatShipmentDays(stagesOf(0), down(0))).toBeNull();
  });
});

describe('dispatchShipment po řece', () => {
  it('po proudu jede člunem: dorazí dřív a s veslaři místo nosičů', () => {
    const by = dispatchShipment(withBoats(), DAY, {
      bundle: bundle({ grainKg: 600 }),
      cells: 3,
      stages: stagesOf(3),
      firstStep: FIRST,
      river: down(3),
    });
    const land = dispatchShipment(withBoats(), DAY, {
      bundle: bundle({ grainKg: 600 }),
      cells: 3,
      stages: stagesOf(3),
      firstStep: FIRST,
    });
    if (!by.ok || !land.ok) throw new Error('zásilka měla jít');
    const e = by.state.trade!.expeditions[0]!;
    expect(e.boats).toEqual([1, 2]);
    expect(e.porters).toBe(2);
    // tempem výprav (boatLegDays): po proudu 8 dní, zpět 21; pěšky 16 tam – sníh (travel.md, Martin
    // 7. 12. 2026): DAY je 10. 1., pěšky sněhem 21 dní, člun sníh nezdrží
    expect(e.days).toBe(29);
    expect(by.arrivesDay).toBe(DAY + 8);
    expect(land.arrivesDay).toBe(DAY + 21);
    expect(land.state.trade!.expeditions[0]!.boats).toBeUndefined();
    expect(by.body.grainKg).toBe(land.body.grainKg);
    // čluny jsou pryč, dokud se veslaři nevrátí
    expect([...boatsAway(by.state)]).toEqual([1, 2]);
  });

  it('proti proudu, bez mola, bez člunů nebo bez řeky jede po zemi beze změny', () => {
    const plain = dispatchShipment(withBoats(), DAY, {
      bundle: bundle({ grainKg: 600 }),
      cells: 3,
      stages: stagesOf(3),
      firstStep: FIRST,
    });
    const cases: [VillageState, RiverPath | undefined][] = [
      [withBoats(), up(3)],
      [withBoats(2, false), down(3)],
      [withBoats(0), down(3)],
      [withBoats(), undefined],
    ];
    for (const [state, river] of cases) {
      const sent = dispatchShipment(state, DAY, {
        bundle: bundle({ grainKg: 600 }),
        cells: 3,
        stages: stagesOf(3),
        firstStep: FIRST,
        ...(river ? { river } : {}),
      });
      expect(sent).toEqual({ ...plain, state: expect.anything() });
      if (sent.ok) expect(sent.state.trade!.expeditions[0]!.boats).toBeUndefined();
    }
  });

  it('dobytek, koně a lidé do člunu nejdou; málo člunů na náklad = po zemi', () => {
    const cattle = dispatchShipment(withBoats(), DAY, {
      bundle: bundle({ cattle: { cows: 2, youngOxen: 0, trainedOxen: 0 } }),
      cells: 3,
      stages: stagesOf(3),
      firstStep: FIRST,
      river: down(3),
    });
    if (!cattle.ok) throw new Error('zásilka měla jít');
    expect(cattle.state.trade!.expeditions[0]!.boats).toBeUndefined();
    // 1000 kg = 3 čluny, ves má dva (k sousedovi – po zemi to ves unese)
    const big = dispatchShipment(withBoats(), DAY, {
      bundle: bundle({ grainKg: 1_000 }),
      cells: 1,
      stages: stagesOf(1),
      firstStep: FIRST,
      river: down(1),
    });
    if (!big.ok) throw new Error('zásilka měla jít');
    expect(big.state.trade!.expeditions[0]!.boats).toBeUndefined();
  });
});

describe('transportLimit s člunem', () => {
  it('ves s čluny doma doveze po proudu víc než bez nich, ostatní beze změny', () => {
    const s = withBoats();
    const plain = transportLimit(s, DAY, stagesOf(3));
    const boat = transportLimit(s, DAY, stagesOf(3), down(3));
    expect(boat.grainKg).toBeGreaterThanOrEqual(plain.grainKg);
    expect(boatTransportLimit(s, DAY, stagesOf(3), down(3)).grainKg).toBe(800);
    expect(boatTransportLimit(s, DAY, stagesOf(3), down(3)).cattle).toEqual(noMacroGoods().cattle);
    // proti proudu, bez mola a bez řeky mez člunu nulová
    expect(boatTransportLimit(s, DAY, stagesOf(3), up(3))).toEqual(noMacroGoods());
    expect(boatTransportLimit(withBoats(2, false), DAY, stagesOf(3), down(3))).toEqual(
      noMacroGoods(),
    );
    expect(boatTransportLimit(s, DAY, stagesOf(3), null)).toEqual(noMacroGoods());
    expect(transportLimit(withBoats(2, false), DAY, stagesOf(3), down(3))).toEqual(
      transportLimit(withBoats(2, false), DAY, stagesOf(3)),
    );
  });

  it('zásilka nad mez po zemi projde člunem, když na něj stačí', () => {
    const s = withBoats(2);
    s.commonLaborYearly = 2;
    const land = transportLimit(s, DAY, stagesOf(3)).grainKg;
    expect(land).toBeLessThan(800);
    const sent = dispatchShipment(s, DAY, {
      bundle: bundle({ grainKg: 700 }),
      cells: 3,
      stages: stagesOf(3),
      firstStep: FIRST,
      river: down(3),
    });
    // veslaři 2 × 29 dní = 58 člověkodnů – se 2 čd denně za měsíc stačí
    expect(sent.ok).toBe(true);
    const refused = dispatchShipment(s, DAY, {
      bundle: bundle({ grainKg: 700 }),
      cells: 3,
      stages: stagesOf(3),
      firstStep: FIRST,
    });
    expect(refused.ok).toBe(false);
  });

  it('houseSpare bere řeku ve vsi rodu', () => {
    const s = withBoats();
    s.commonLaborYearly = 1;
    const none = houseSpare([{ state: s, stages: stagesOf(3) }], noMacroGoods());
    const boat = houseSpare([{ state: s, stages: stagesOf(3), river: down(3) }], noMacroGoods());
    expect(boat.grainKg).toBeGreaterThanOrEqual(none.grainKg);
    expect(boat.cattle).toEqual(none.cattle);
  });
});

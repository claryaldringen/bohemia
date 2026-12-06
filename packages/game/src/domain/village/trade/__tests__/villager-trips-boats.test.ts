import { describe, expect, it } from 'vitest';
import { craftCoverage, craftTargets } from '../../crafts/crafts';
import { toolEquipmentKg } from '../../crafts/iron';
import { BOATS } from '../../rules';
import type { VillageState } from '../../types';
import { marketCarryKg, marketFreeAdults } from '../market-trip';
import { planVillagerPurchases, villagerTripsDay } from '../villager-trips';
import { NOV15, villagersHome } from './market-fixtures';

// Vesničané na trhu po řece (boats.md – Vozí všechno, co vůz: nákup u řemeslníka v sousední vsi,
// kudy vede řeka; plán Monoxyly a molo – Úloha 10a): nákup unese i čluny, posádka je menší –
// nákup u řemeslníka po řece je levnější. Bez mola, člunů nebo řeky beze změny.

/** Vlkov bez vozu, s hotovým molem a `boats` čluny; Lhota (okolí) leží po proudu na sousední mapě. */
function riverVillagers(boats = 2): VillageState {
  const s = villagersHome();
  s.carts = [];
  s.piers = [{ id: 1, position: { x: 10, z: 10, rotation: 0 }, builtDay: NOV15 - 100 }];
  s.boats = Array.from({ length: boats }, (_, i) => ({ id: i + 1, builtDay: NOV15 - 50 }));
  s.nearby!.villages[0]!.river = { direction: 'down', cells: 1 };
  return s;
}

/** Krok dne na kopii – kopie po kroku. */
function stepped(s: VillageState, day: number): VillageState {
  const copy = structuredClone(s);
  villagerTripsDay(copy, day, craftCoverage(copy, day));
  return copy;
}

describe('vesničané na trhu po řece – nákup u řemeslníka (boats.md – Vozí všechno, co vůz)', () => {
  it('čluny unesou celý nákup, který by nosiči neunesli; práce na kg je menší', () => {
    const s = riverVillagers();
    const plain = villagersHome();
    plain.carts = [];
    const adults = marketFreeAdults(s, NOV15);
    const [onFoot] = planVillagerPurchases(plain, NOV15, craftCoverage(plain, NOV15));
    const [byBoat] = planVillagerPurchases(s, NOV15, craftCoverage(s, NOV15));
    // pěšky jen tolik, kolik volní dospělí unesou po 25 kg
    expect(onFoot!.pay.grain).toBeCloseTo(marketCarryKg(adults, []), 6);
    // člunem tolik, kolik přebytek zaplatí (≈ 790 kg obilí – 2 čluny se 2 lidmi), jako se čtyřkolákem
    const cart = villagersHome();
    const [byCart] = planVillagerPurchases(cart, NOV15, craftCoverage(cart, NOV15));
    expect(byBoat).toMatchObject({ good: 'tools', worthIt: true });
    expect(byBoat!.pay.grain).toBeLessThanOrEqual(2 * BOATS.loadKg);
    expect(byBoat!.amount).toBeLessThan(craftTargets(s, NOV15).toolsKg - toolEquipmentKg(s));
    expect(byBoat!.amount).toBeCloseTo(byCart!.amount, 6);
    // člunem po proudu 3 dny tam a 7 zpět, vozem 6 a 6 – 2 lidé o 2 dny méně
    expect(byBoat!.costManDays).toBeCloseTo(byCart!.costManDays - 2 * 2, 6);
    expect(byBoat!.amount).toBeGreaterThan(onFoot!.amount);
    expect(byBoat!.costManDays / byBoat!.amount).toBeLessThan(onFoot!.costManDays / onFoot!.amount);

    const after = stepped(s, NOV15);
    const trip = after.trade!.expeditions.find((e) => e.kind === 'market')!;
    expect(trip).toMatchObject({ by: 'villagers', porters: 2 * BOATS.crew, boats: [1, 2] });
    expect(trip.carts).toBeUndefined();
    // po proudu 3 dny, proti proudu zpět 7 (člun drží poměr k chůzi tempem výprav)
    expect(trip.market).toMatchObject({ boats: 2, travelDays: 3, backDays: 7 });
  });

  it('jeden člun s jedním člověkem levnější než nosiči – i na menší nákup', () => {
    const s = riverVillagers(1);
    const [plan] = planVillagerPurchases(s, NOV15, craftCoverage(s, NOV15));
    // jeden člun unese 400 kg obilí – víc než nosiči, méně než chybí
    expect(plan!.pay.grain).toBeCloseTo(BOATS.loadKg, 6);
    const trip = stepped(s, NOV15).trade!.expeditions.find((e) => e.kind === 'market')!;
    expect(trip).toMatchObject({ porters: 1, boats: [1] });
  });

  it('bez mola, bez člunů nebo ves okolí mimo řeku – plán i výprava beze změny', () => {
    const plain = villagersHome();
    plain.carts = [];
    const expected = planVillagerPurchases(plain, NOV15, craftCoverage(plain, NOV15));
    const noPier = riverVillagers();
    noPier.piers = [];
    const noBoats = riverVillagers();
    delete noBoats.boats;
    const noRiver = riverVillagers();
    delete noRiver.nearby!.villages[0]!.river;
    for (const s of [noPier, noBoats, noRiver]) {
      expect(planVillagerPurchases(s, NOV15, craftCoverage(s, NOV15))).toEqual(expected);
      const after = stepped(s, NOV15);
      expect(after.trade).toEqual(stepped(plain, NOV15).trade);
    }
  });

  it('ves okolí dál po řece, kam by se člun vrátil později – pěšky jako bez člunů', () => {
    const s = riverVillagers();
    // úhlopříčný soused: řekou 2 políčka – člunem den tam, 2 dny zpět, pěšky ráno tam a večer zpět
    s.nearby!.villages[0]!.river = { direction: 'down', cells: 2 };
    const plain = villagersHome();
    plain.carts = [];
    expect(planVillagerPurchases(s, NOV15, craftCoverage(s, NOV15))).toEqual(
      planVillagerPurchases(plain, NOV15, craftCoverage(plain, NOV15)),
    );
  });
});

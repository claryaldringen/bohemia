import { describe, expect, it } from 'vitest';
import type { TravelLegPlan } from '../../../world/travel-legs';
import { travelLegMilliDays } from '../../../world/travel-tempo';
import type { MarketOrder, MarketTarget, VillageMail, VillageState } from '../../types';
import { departMarket } from '../market-trip';
import { D, FAMILY_IDS, familyHome, homeVillage, target, typicalStages } from './market-fixtures';

// Registr cest (travel.md – Pravidla 4 Scéna; plán 2026-12-05-travel-tempo – Úloha 5): výprava na
// trh po zemi pošle do odchozí schránky nohy tam a zpět s posádkou – pošta je zapíše do registru.

/** Zpráva `travel-leg` v odchozí schránce vsi. */
function legMail(state: VillageState): Extract<VillageMail['body'], { kind: 'travel-leg' }> & {
  mail: VillageMail;
} {
  const mail = state.outbox!.find((m) => m.body.kind === 'travel-leg')!;
  if (mail.body.kind !== 'travel-leg') throw new Error('Chybí zpráva travel-leg.');
  return { ...mail.body, mail };
}

const ORDER: MarketOrder = { give: { grain: 600 }, wants: { cows: 1 }, stayDays: 1 };

describe('výprava na trh – nohy do registru cest', () => {
  it('departMarket – odchozí schránka nese nohy tam a zpět', () => {
    const sent = departMarket(homeVillage(), D, ORDER, target);
    if (!sent.ok) throw new Error(sent.reason);
    const e = sent.state.trade!.expeditions.at(-1)!;
    const { mail, plans } = legMail(sent.state);
    expect(mail).toMatchObject({ villageId: 'm', day: D + 1, ref: `${sent.trip.key}:travel` });
    const [there, back] = plans as [TravelLegPlan, TravelLegPlan];
    // tam od departDay × 1000; zpět končí na začátku returnDay; expeditionId = id výpravy
    expect(there).toEqual({
      key: `${sent.trip.key}:there`,
      kind: 'market',
      back: false,
      startMilli: (D + 1) * 1000,
      leg: { stages: typicalStages(1) },
      party: { people: e.porters, carts: e.carts?.length ?? 0, cattle: 0, horses: 0 },
      expeditionId: e.id,
    });
    expect(back).toMatchObject({
      key: `${sent.trip.key}:back`,
      kind: 'market',
      back: true,
      leg: { stages: [...typicalStages(1)].reverse() },
      // zpět se seznamem – kráva ze seznamu (Návrh Clauda 9)
      party: { people: e.porters, carts: e.carts?.length ?? 0, cattle: 1, horses: 0 },
      expeditionId: e.id,
    });
    expect(back.startMilli + travelLegMilliDays(back.leg)).toBe(sent.trip.returnDay * 1000);
    expect(plans).toHaveLength(2);
  });

  it('lidé ze zboží a voli pro koupené vozy jdou v posádce', () => {
    const s = familyHome();
    const sent = departMarket(
      s,
      D,
      { give: { families: 1 }, wants: { twoWheelCarts: 1 }, stayDays: 1 },
      target,
    );
    if (!sent.ok) throw new Error(sent.reason);
    const e = sent.state.trade!.expeditions.at(-1)!;
    const [there, back] = legMail(sent.state).plans as [TravelLegPlan, TravelLegPlan];
    const oxen = sent.trip.oxen ?? 0;
    expect(oxen).toBeGreaterThan(0);
    expect(there.party).toEqual({
      people: e.porters + FAMILY_IDS.length,
      carts: e.carts?.length ?? 0,
      cattle: oxen,
      horses: 0,
    });
    // zpět koupený vůz se svými voly, rodina zůstala u hostitele
    expect(back.party).toEqual({
      people: e.porters,
      carts: (e.carts?.length ?? 0) + 1,
      cattle: oxen,
      horses: 0,
    });
  });

  it('výprava člunem nohy nepíše', () => {
    const s = homeVillage();
    s.piers = [{ id: 1, position: { x: 10, z: 10, rotation: 0 }, builtDay: D - 100 }];
    s.boats = [
      { id: 1, builtDay: D - 50 },
      { id: 2, builtDay: D - 50 },
    ];
    s.carts = [];
    const river: MarketTarget = { ...target, cells: 3, river: { direction: 'down', cells: 3 } };
    const sent = departMarket(s, D, { give: { grain: 600 }, wants: {}, stayDays: 1 }, river);
    if (!sent.ok) throw new Error(sent.reason);
    expect(sent.trip.boats).toBe(2);
    expect(sent.state.outbox!.some((m) => m.body.kind === 'travel-leg')).toBe(false);
  });
});

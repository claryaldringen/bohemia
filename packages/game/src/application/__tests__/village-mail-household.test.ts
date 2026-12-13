import { describe, expect, it } from 'vitest';
import { TOTAL_GAME_DAYS } from '../../domain/calendar';
import type { VillageMail } from '../../domain/village';
import { endVillage } from '../../domain/village/core/extinction';
import { deliverVillageMail } from '../village-mail';
import { marketWorld, type MarketWorld } from './market-world';

// Pošta household-arrives (village-conquest.md – Odzbrojit a nastěhovat se; Rozhodnutí plánu 6):
// rodina putuje schránkou jednou a do zaniklé cílové vsi se vrací odesílateli.

function householdMail(w: MarketWorld, ref: string): VillageMail {
  return {
    villageId: w.m,
    day: 40_000,
    ref,
    body: {
      kind: 'household-arrives',
      key: ref,
      household: {
        moverId: 10,
        people: [{ id: 10, bornDay: 1000, dwellingId: 3, sex: 'male' }],
        food: { grainKg: 20, meatKg: 0, cheeseKg: 0, legumesKg: 0, applesKg: 0 },
      },
      dwellingId: 4,
      fromVillageId: w.h,
      fromName: 'Vlkov',
    },
  };
}

const inboxOf = (w: MarketWorld, villageId: string) =>
  w.villages.inbox.pending(villageId, -1, TOTAL_GAME_DAYS);

describe('pošta household-arrives', () => {
  it('týž ref dvakrát – rodina jednou', async () => {
    const w = await marketWorld();
    w.villages.edit(w.h, (s) => {
      s.outbox = [householdMail(w, 'move:j1:10')];
    });
    await deliverVillageMail(w.deps, w.h);
    w.villages.edit(w.h, (s) => {
      s.outbox = [householdMail(w, 'move:j1:10')];
    });
    await deliverVillageMail(w.deps, w.h);
    const arrived = (await inboxOf(w, w.m)).filter((e) => e.body.kind === 'household-arrives');
    expect(arrived).toHaveLength(1);
  });

  it('zaniklá cílová ves – rodina zpět do vsi odkud (back)', async () => {
    const w = await marketWorld();
    w.villages.edit(w.h, (s) => {
      s.outbox = [householdMail(w, 'move:j1:10')];
    });
    w.villages.edit(w.m, (s) => {
      endVillage(s, 'extinctDay', s.lastDay);
    });
    await deliverVillageMail(w.deps, w.h);
    const back = (await inboxOf(w, w.h)).filter((e) => e.body.kind === 'household-arrives');
    expect(back).toEqual([
      expect.objectContaining({
        // lidé nesou čísla vlastní vsi – odesílatelem vrácené rodiny je ona (m-1, `lineMoves`)
        body: expect.objectContaining({
          kind: 'household-arrives',
          back: true,
          fromVillageId: w.h,
        }),
      }),
    ]);
    expect((await inboxOf(w, w.m)).filter((e) => e.body.kind === 'household-arrives')).toEqual([]);
  });

  it('cílová ves chybí – rodina zpět, ne ztracená', async () => {
    const w = await marketWorld();
    w.villages.edit(w.h, (s) => {
      s.outbox = [householdMail(w, 'move:j1:10')];
    });
    w.villages.records.delete(w.m);
    await deliverVillageMail(w.deps, w.h);
    const back = (await inboxOf(w, w.h)).filter((e) => e.body.kind === 'household-arrives');
    expect(back).toHaveLength(1);
    expect(back[0]!.body).toMatchObject({ back: true, key: 'move:j1:10' });
  });
});

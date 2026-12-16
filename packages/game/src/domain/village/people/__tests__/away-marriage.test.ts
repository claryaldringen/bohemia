import { describe, expect, it } from 'vitest';
import { answerKinAsk, askKinDay } from '../kin-match';
import { arrangeMarriages, singles } from '../marriage';
import { populationDay } from '../population';
import { joinMarket } from '../../trade/market';
import type { Person, PersonAway, VillageState } from '../../types';
import { DAY, YEAR, couple, dwelling, kin, village } from '../../__tests__/kin-fixtures';
import { SON, arrivalOf, askOf, brideVillage, seekerVillage } from './kin-match-fixtures';

// Kdo je pryč (`away` – zajetí, výprava, služba…), není ve vsi: doma se neožení a dítě se mu doma
// nenarodí (CR 2026-12-15, r2-people-rest nález 4). Žádné nové pravidlo – jen fyzická nepřítomnost.

const CAPTIVE: PersonAway = { kind: 'captive', hostVillageId: 'x' };
const JOURNEY: PersonAway = { kind: 'journey', refId: 'j1', untilDay: DAY + 30 };

const away = (p: Person, a: PersonAway): Person => ({ ...p, away: a });

describe('sňatky ve vsi – jen kdo je doma', () => {
  it('svobodný pryč (zajetí, výprava) mezi svobodnými není; po návratu ano', () => {
    const s = village([
      away(kin({ id: 1, age: 22, sex: 'male', home: 1 }), CAPTIVE),
      away(kin({ id: 2, age: 20, sex: 'female', home: 2 }), JOURNEY),
      kin({ id: 3, age: 19, sex: 'female', home: 2 }),
    ]);
    expect(singles(s, DAY).map((p) => p.id)).toEqual([3]);
    // výprava se vrátila (`untilDay`) – zase doma
    expect(singles(s, DAY + 30).map((p) => p.id)).toEqual([2, 3]);
  });

  it('zajatý muž se doma neožení – svobodná žena zůstane svobodná', () => {
    const s = village(
      [
        away(kin({ id: 1, age: 22, sex: 'male', home: 1 }), CAPTIVE),
        kin({ id: 2, age: 20, sex: 'female', home: 2 }),
      ],
      [dwelling(1), dwelling(2)],
    );
    expect(arrangeMarriages(s, DAY)).toEqual([]);
    expect(s.people.every((p) => p.spouseId === undefined)).toBe(true);
  });
});

describe('sňatky s okolím – hledající pryč se neptá ani nežení', () => {
  it('svobodný muž na výpravě se vsi okolí neptá', () => {
    const s = seekerVillage();
    const son = s.people.find((p) => p.id === SON)!;
    son.away = { kind: 'journey', refId: 'j1' };
    for (let day = s.lastDay + 1; day <= s.lastDay + 20 * YEAR; day++) {
      const probe: VillageState = { ...s, outbox: [] };
      askKinDay(probe, day, () => 1);
      expect(probe.outbox ?? []).toEqual([]);
    }
  });

  it('nevěsta přijde, hledající je mezitím v zajetí – svatba není, zůstane svobodnou nováčkem', () => {
    const a = seekerVillage();
    const seeker = a.people.find((p) => p.id === SON)!;
    const b = brideVillage();
    answerKinAsk(b, DAY + 1, askOf({ sex: 'male', bornDay: seeker.bornDay }));
    seeker.away = CAPTIVE;
    const id = a.nextId;
    const events = joinMarket(a, DAY + 2, arrivalOf(b));
    expect(seeker.spouseId).toBeUndefined();
    expect(a.people.find((p) => p.id === id)!.spouseId).toBeUndefined();
    expect(events.map((e) => e.kind)).not.toContain('bride-from-outside');
  });
});

describe('porody – manžel nebo manželka pryč', () => {
  /** Porody za dva roky ve 30 vsích s manželi 30 a 25 v témže domě; `who` je pryč. */
  const births = (who: 'husband' | 'wife' | null, a: PersonAway): number => {
    let count = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const day0 = DAY;
      const [h, w] = couple({ id: 1, age: 30, home: 1 }, { id: 2, age: 25, home: 1 }).map((k) =>
        kin(k, day0),
      ) as [Person, Person];
      const people = [who === 'husband' ? away(h, a) : h, who === 'wife' ? away(w, a) : w];
      const state = village(people, [dwelling(1)], { seed });
      for (let day = day0; day < day0 + 2 * 365; day++) {
        count += populationDay(state, day, 1).filter((e) => e.kind === 'birth').length;
      }
    }
    return count;
  };

  it('doma oba – děti ano; muž v zajetí nebo žena na výpravě – doma se nic nenarodí', () => {
    expect(births(null, CAPTIVE)).toBeGreaterThan(0);
    expect(births('husband', CAPTIVE)).toBe(0);
    expect(births('wife', { kind: 'journey', refId: 'j1' })).toBe(0);
  }, 30_000);
});

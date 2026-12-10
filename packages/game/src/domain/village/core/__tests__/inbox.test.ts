import { describe, expect, it } from 'vitest';
import { foundVillage } from '../actions';
import { cloneState } from '../clone';
import { applyInboxDay, type VillageEvent } from '../inbox';
import { grainForTravelKg } from '../../../vassalage/spare';
import { advanceVillage, advanceVillageSteps } from '../simulate';
import { WILDLIFE_LAND } from '../../rules/rules-wildlife';
import type { ChronicleEvent, HuntResult, Person, VillageState } from '../../types';
import { awayFromWork } from '../../people/people';
import { applyHuntResult } from '../../wildlife/hunt';
import { freshWildlife } from '../../wildlife/wildlife';
import { at, horse, horseVillage, LORD_ID, SON_ID } from '../../__tests__/horse-fixtures';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';

const FOUNDED = 200;

function village(): VillageState {
  return withBuiltFirstDwelling(
    foundVillage({ seed: 11, day: FOUNDED, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
}

/** Událost schránky – zápis do kroniky se jménem `name`. */
function named(seq: number, day: number, name: string): VillageEvent {
  return {
    id: `e${seq}`,
    villageId: 'v1',
    day,
    seq,
    body: { kind: 'chronicle', event: { day, kind: 'line-named', name } },
  };
}

/** Tři události: dvě ve dni 5 (zapsané v opačném pořadí než `seq`) a jedna ve dni 9. */
function threeEvents(start: number): VillageEvent[] {
  return [named(2, start + 5, 'Druhý'), named(1, start + 5, 'První'), named(3, start + 9, 'Třetí')];
}

/** Zápisy schránky v kronice (jména v pořadí). */
function inboxEntries(state: VillageState): { day: number; name: string }[] {
  return state.chronicle.flatMap((e) =>
    e.kind === 'line-named' ? [{ day: e.day, name: e.name }] : [],
  );
}

/** Co by vydala schránka: události s `afterDay < day ≤ toDay`. */
function pending(events: readonly VillageEvent[], afterDay: number, toDay: number): VillageEvent[] {
  return events.filter((e) => e.day > afterDay && e.day <= toDay);
}

describe('schránka vsi – applyInboxDay', () => {
  it('použije jen události daného dne v pořadí seq a zapíše je do kroniky s tím dnem', () => {
    const state = village();
    const events = [named(7, 12, 'B'), named(3, 12, 'A'), named(1, 13, 'C'), named(9, 10, 'D')];
    const chronicle = applyInboxDay(state, 12, events);
    expect(chronicle).toEqual<ChronicleEvent[]>([
      { day: 12, kind: 'line-named', name: 'A' },
      { day: 12, kind: 'line-named', name: 'B' },
    ]);
  });

  it('zápis do kroniky dostane den použití, ne den z těla (událost posunutá na lastDay + 1)', () => {
    const event = named(1, 20, 'Pozdě');
    const late: VillageEvent = {
      ...event,
      body: { kind: 'chronicle', event: { day: 15, kind: 'line-named', name: 'Pozdě' } },
    };
    expect(applyInboxDay(village(), 20, [late])).toEqual([
      { day: 20, kind: 'line-named', name: 'Pozdě' },
    ]);
  });

  it('vstupní události nemění', () => {
    const events = threeEvents(FOUNDED);
    const before = JSON.stringify(events);
    const out = applyInboxDay(village(), FOUNDED + 5, events);
    out[0]!.day = -1;
    expect(JSON.stringify(events)).toBe(before);
  });
});

describe('schránka vsi – dopočet', () => {
  const start = village();
  const end = start.lastDay + 20;
  const events = threeEvents(start.lastDay);
  const whole = advanceVillage(start, end, null, null, events);

  it('události dne se použijí na začátku svého dne, jen jednou', () => {
    expect(inboxEntries(whole)).toEqual([
      { day: start.lastDay + 5, name: 'První' },
      { day: start.lastDay + 5, name: 'Druhý' },
      { day: start.lastDay + 9, name: 'Třetí' },
    ]);
    // první zápis dne 5 předchází všem zápisům simulace toho dne
    const firstOfDay = whole.chronicle.findIndex((e) => e.day === start.lastDay + 5);
    expect(whole.chronicle[firstOfDay]).toMatchObject({ kind: 'line-named', name: 'První' });
  });

  it.each([1, 3, 10])('po kouscích po %i dnech = vcelku (stejný JSON)', (size) => {
    let chunked = village();
    while (chunked.lastDay < end) {
      const to = Math.min(end, chunked.lastDay + size);
      chunked = advanceVillage(chunked, to, null, null, pending(events, chunked.lastDay, to));
    }
    expect(JSON.stringify(chunked)).toBe(JSON.stringify(whole));
  });

  it('po kouscích s celým seznamem událostí = vcelku (mimo rozsah se přeskočí)', () => {
    let chunked = village();
    while (chunked.lastDay < end) {
      chunked = advanceVillage(chunked, Math.min(end, chunked.lastDay + 4), null, null, events);
    }
    expect(JSON.stringify(chunked)).toBe(JSON.stringify(whole));
  });

  it('události s day ≤ lastDay se přeskočí', () => {
    const at = advanceVillage(village(), start.lastDay + 6, null, null, events);
    const past = [named(10, start.lastDay + 6, 'Pozdě'), named(11, start.lastDay, 'Dávno')];
    const after = advanceVillage(at, end, null, null, [...events, ...past]);
    expect(JSON.stringify(after)).toBe(JSON.stringify(whole));
  });

  it.each([1, 7, 40])(
    'přerušený generátor (po %i krocích zahozený) vstup nezmění; s přestávkami = vcelku',
    (steps) => {
      const input = village();
      const inputJson = JSON.stringify(input);
      const eventsJson = JSON.stringify(events);
      const abandoned = advanceVillageSteps(input, end, null, null, events);
      for (let i = 0; i < steps; i++) abandoned.next();
      expect(JSON.stringify(input)).toBe(inputJson);
      expect(JSON.stringify(events)).toBe(eventsJson);
      // nový dopočet téhož vstupu se zastávkami ve všech yield bodech
      const resumed = advanceVillageSteps(input, end, null, null, events);
      let pauses = 0;
      let step = resumed.next();
      while (!step.done) {
        pauses++;
        step = resumed.next();
      }
      expect(pauses).toBeGreaterThan(20);
      expect(JSON.stringify(step.value)).toBe(JSON.stringify(whole));
    },
  );

  it('bez událostí dává totéž co dřív', () => {
    expect(JSON.stringify(advanceVillage(village(), end, null, null, []))).toBe(
      JSON.stringify(advanceVillage(village(), end, null)),
    );
  });
});

describe('schránka vsi – rod-baptized', () => {
  const baptized = (seq: number, day: number): VillageEvent => ({
    id: `b${seq}`,
    villageId: 'v1',
    day,
    seq,
    body: { kind: 'rod-baptized', houseId: 'house-1' },
  });

  it('zapíše den křtu rodu jednou – opakovaná událost ho nezmění', () => {
    const state = village();
    expect(state.faith).toBeUndefined();
    expect(applyInboxDay(state, 300, [baptized(1, 300)])).toEqual([]);
    expect(state.faith?.rodBaptizedDay).toBe(300);
    applyInboxDay(state, 301, [baptized(2, 301)]);
    expect(state.faith?.rodBaptizedDay).toBe(300);
  });
});

describe('schránka vsi – hunt-result (hunting.md – Pravidla 7; plán 2026-11-22-hunting – Rozhodnutí 6)', () => {
  it('dá totéž jako přímé volání applyHuntResult (stav i kronika) a tělo události nemění', () => {
    const day = at(602, 7, 10);
    const direct = horseVillage([{ ...horse(1, 8, 'male', 100), riderId: LORD_ID }], 2, 4);
    direct.lastDay = day - 1;
    direct.wildlife = freshWildlife({ ...WILDLIFE_LAND.defaultLand }, 0);
    direct.wildlife.boar = { adults: 6, piglets: 4 };
    direct.people.find((p) => p.id === SON_ID)!.name = 'Lutobor';
    const result: HuntResult = {
      quarry: 'boar',
      killed: true,
      names: ['Lutobor'],
      trained: [{ personId: LORD_ID, hours: { bow: 1, combat: 2, riding: 3 } }],
      casualties: [
        { personId: SON_ID, outcome: 'wounded' },
        { personId: 20, outcome: 'dead' },
      ],
      horsesLost: [1],
    };
    const viaInbox = cloneState(direct);
    const expected = applyHuntResult(direct, day, structuredClone(result));
    const event: VillageEvent = {
      id: 'e1',
      villageId: 'v1',
      day,
      seq: 1,
      body: { kind: 'hunt-result', journeyId: 'j1', huntId: 1, result },
    };
    const chronicle = applyInboxDay(viaInbox, day, [event]);
    expect(chronicle).toEqual(expected);
    expect(chronicle.map((e) => e.kind)).toEqual(['hunt', 'hunt-injury', 'death']);
    expect(viaInbox).toEqual(direct);
    // kronika nedrží odkazy do těla události
    const hunt = chronicle.find((e) => e.kind === 'hunt');
    if (hunt?.kind === 'hunt') hunt.names.push('Další');
    expect(result.names).toEqual(['Lutobor']);
  });
});

describe('schránka vsi – hunt-leave (plán 2026-11-22-hunting – Rozhodnutí 3, Úloha 7)', () => {
  it('útočníkům téhož lovu a výpravy smaže away.huntId – práce je zase počítá jako pryč', () => {
    const day = at(602, 7, 10);
    const s = horseVillage([], 2, 4);
    s.lastDay = day - 1;
    const [a, b, c, d] = s.people.slice(0, 4).map((p) => p.id) as [number, number, number, number];
    const person = (id: number): Person => s.people.find((p) => p.id === id)!;
    person(a).away = { kind: 'journey', refId: 'j1', huntId: 1 };
    person(b).away = { kind: 'journey', refId: 'j1', huntId: 2 };
    person(c).away = { kind: 'journey', refId: 'j2', huntId: 1 };
    person(d).away = { kind: 'journey', refId: 'j1', huntId: 1 };
    const event: VillageEvent = {
      id: 'e1',
      villageId: 'v1',
      day,
      seq: 1,
      body: { kind: 'hunt-leave', journeyId: 'j1', huntId: 1, personIds: [a, b, c] },
    };
    expect(applyInboxDay(s, day, [event])).toEqual([]);
    expect(person(a).away).toEqual({ kind: 'journey', refId: 'j1' });
    expect(awayFromWork(person(a), day)).toBe(true);
    // jiný lov, jiná výprava a kdo v události není – beze změny
    expect(person(b).away?.huntId).toBe(2);
    expect(person(c).away?.huntId).toBe(1);
    expect(person(d).away?.huntId).toBe(1);
    expect(awayFromWork(person(d), day)).toBe(false);
    // podruhé nic
    const again = structuredClone(s);
    applyInboxDay(again, day, [event]);
    expect(again).toEqual(s);
  });
});

describe('journey-food – jídlo skupiny na cestu (groups.md – body 21–23; plán 2026-12-06-groups, Úloha B1)', () => {
  function food(kg: number): VillageEvent {
    return {
      id: 'f1',
      villageId: 'v1',
      day: FOUNDED + 1,
      seq: 1,
      body: { kind: 'journey-food', journeyId: 'j1', kg },
    };
  }

  it('kladné kg: ves dá obilí, nejvýš volné (osivo zůstane); záporné kg: zbytek jídla zpět do zásob', () => {
    const s = village();
    s.storesKg = 300;
    s.reservedSeedKg = 100;
    applyInboxDay(s, FOUNDED + 1, [food(50)]);
    expect(s.storesKg).toBeCloseTo(250, 9);
    applyInboxDay(s, FOUNDED + 1, [food(500)]);
    expect(s.storesKg).toBeCloseTo(100, 9);
    applyInboxDay(s, FOUNDED + 1, [food(-30)]);
    expect(s.storesKg).toBeCloseTo(130, 9);
  });

  it('doplnění ve vsi rodu, pána či vazala (spare – bod 22, Úloha B1b): dvě výpravy v jednom dni dohromady nejvýš obilí nad pojistku', () => {
    const s = village();
    // pojistka vsi: nejmenší zásoba, ze které ves výpravě ještě nic nedá, + 10 kg nad ni
    s.storesKg = 0;
    while (grainForTravelKg(s, FOUNDED + 1) === 0) s.storesKg += 50;
    while (grainForTravelKg(s, FOUNDED + 1) > 10) s.storesKg -= 1;
    const spare = grainForTravelKg(s, FOUNDED + 1);
    expect(spare).toBeGreaterThan(5);
    const before = s.storesKg;
    const take = (id: string, kg: number): VillageEvent => ({
      id,
      villageId: 'v1',
      day: FOUNDED + 1,
      seq: id === 'a' ? 1 : 2,
      body: { kind: 'journey-food', journeyId: id, kg, spare: true },
    });
    applyInboxDay(s, FOUNDED + 1, [take('a', spare - 2), take('b', spare - 2)]);
    expect(before - s.storesKg).toBeCloseTo(spare, 9);
    expect(grainForTravelKg(s, FOUNDED + 1)).toBe(0);
  });
});

describe('schránka vsi – defence-joined (plán 2026-12-10-bridge-defence – Úloha 4)', () => {
  it('muž doma je pryč s výpravou a jí doma; kdo je pryč jinde, beze změny; podruhé nic', () => {
    const day = at(602, 7, 10);
    const s = horseVillage([], 2, 4);
    s.lastDay = day - 1;
    const [a, b, c] = s.people.slice(0, 3).map((p) => p.id) as [number, number, number];
    const person = (id: number): Person => s.people.find((p) => p.id === id)!;
    person(b).away = { kind: 'refuge', refId: 'r1' };
    person(c).away = { kind: 'journey', refId: 'j9' };
    const event: VillageEvent = {
      id: 'e1',
      villageId: 'v1',
      day,
      seq: 1,
      body: { kind: 'defence-joined', journeyId: 'j1', personIds: [a, b, c] },
    };
    expect(applyInboxDay(s, day, [event])).toEqual([]);
    expect(person(a).away).toEqual({ kind: 'journey', refId: 'j1' });
    expect(awayFromWork(person(a), day)).toBe(true);
    // útěk a jiná výprava – beze změny
    expect(person(b).away).toEqual({ kind: 'refuge', refId: 'r1' });
    expect(person(c).away).toEqual({ kind: 'journey', refId: 'j9' });
    const again = structuredClone(s);
    applyInboxDay(again, day, [event]);
    expect(again).toEqual(s);
  });
});

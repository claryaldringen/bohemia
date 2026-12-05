// Nákazy a sarančata v rozhraní (disasters.md – Co hráč vidí; plán 2026-12-04-plagues.md – Úloha 15):
// věty kroniky, trvalá upozornění a zpráva o moru, nemocný morem a pohled bez seedu nákaz.
import { describe, expect, it } from 'vitest';
import { chronicleText } from '../village-view-chronicle';
import { newNotices, villageNotices } from '../village-notices';
import { PLAGUE_ACTIVITY } from '../person-activity';
import type { VillageView } from '../village-view';

const text = (event: Parameters<typeof chronicleText>[0]): string => chronicleText(event, 'Ves', 7);

describe('kronika nákaz a sarančat', () => {
  it('dobytčí mor – kusy po druzích', () => {
    expect(text({ day: 1, kind: 'cattle-plague', from: 1, cows: 24, oxen: 6 })).toBe(
      'Dobytčí mor – uhynulo 24 krav a 6 volů.',
    );
    expect(text({ day: 1, kind: 'cattle-plague', from: 1, cows: 1, oxen: 0 })).toBe(
      'Dobytčí mor – uhynula 1 kráva.',
    );
  });

  it('mor – odkud přišel', () => {
    expect(text({ day: 1, kind: 'plague', source: 'market', fromName: 'Lhota' })).toBe(
      'Ve vsi vypukl mor – přinesla ho výprava z trhu v Lhotě.',
    );
    expect(text({ day: 1, kind: 'plague', source: 'caravan' })).toBe(
      'Ve vsi vypukl mor – přinesli ho kupci s karavanou.',
    );
    expect(text({ day: 1, kind: 'plague', source: 'army', fromName: 'Lhota' })).toBe(
      'Ve vsi vypukl mor – přineslo ho vojsko z Lhoty.',
    );
    expect(text({ day: 1, kind: 'plague', source: 'journey' })).toBe(
      'Ve vsi vypukl mor – přinesli ho lidé z cesty.',
    );
    expect(text({ day: 1, kind: 'plague', source: 'journey', fromName: 'Lhota' })).toBe(
      'Ve vsi vypukl mor – přinesla ho družina vojvody z Lhoty.',
    );
    expect(text({ day: 1, kind: 'plague', source: 'forced' })).toBe('Ve vsi vypukl mor.');
    expect(text({ day: 1, kind: 'plague-ended', dead: 14 })).toBe(
      'Mor ve vsi skončil – zemřelo 14 lidí.',
    );
  });

  it('sarančata a líhně', () => {
    expect(
      text({ day: 1, kind: 'locusts', partIds: [1, 2], meadowShare: 0.8, fruitShare: 0.5 }),
    ).toBe('Sarančata sežrala nesklizené obilí, trávu na loukách a ovoce.');
    expect(text({ day: 1, kind: 'locusts', partIds: [], meadowShare: 0.8 })).toBe(
      'Sarančata sežrala trávu na loukách.',
    );
    expect(text({ day: 1, kind: 'locust-hatch', done: 1, loss: 0 })).toBe(
      'Ves vybila líhně sarančat.',
    );
    expect(text({ day: 1, kind: 'locust-hatch', done: 0.5, loss: 0.3 })).toBe(
      'Ves vybila 50 % líhní sarančat – škoda na zeleném obilí a loukách 30 %.',
    );
    expect(text({ day: 1, kind: 'locust-hatch', done: 0, loss: 0.6 })).toBe(
      'Líhně sarančat nikdo nevybíjel – škoda na zeleném obilí a loukách 60 %.',
    );
  });
});

/** Nejmenší pohled, který upozornění čtou – ostatní pole se nečtou. */
function view(extra: Partial<VillageView> = {}): VillageView {
  return {
    id: 'v1',
    dayIndex: 10,
    extinct: false,
    hunger: 'fed',
    constructionsStalled: false,
    cemeteries: [],
    crafts: { workshops: [] },
    chronicle: [],
    villages: [],
    scene: {},
    sacred: { oaks: [], groves: [] },
    lastMarriageDay: null,
    manor: null,
    ...extra,
  } as unknown as VillageView;
}

describe('upozornění nákaz', () => {
  it('dobytčí mor na mapě a líhně jsou trvalé, ohlásí se jednou', () => {
    const quiet = view();
    const sick = view({ cattlePlague: true });
    expect(villageNotices(sick).map((n) => n.text)).toEqual(['Dobytčí mor']);
    expect(newNotices(quiet, sick).map((n) => n.text)).toEqual(['Dobytčí mor']);
    expect(newNotices(sick, sick)).toEqual([]);
    const hatching = view({ scene: { locusts: { eaten: 0, hatching: true } } as never });
    expect(newNotices(quiet, hatching).map((n) => n.text)).toEqual(['Líhnou se sarančata']);
  });

  it('zpráva o moru v cizí vsi „Mor v Lhotě“ – jednou za ves', () => {
    const quiet = view();
    const news = view({ plagueNews: [{ name: 'Lhota', cells: 2 }] });
    expect(newNotices(quiet, news).map((n) => n.text)).toEqual(['Mor v Lhotě']);
    expect(newNotices(news, news)).toEqual([]);
  });
});

describe('nemocný morem', () => {
  it('má vlastní větu, ne „léčí se ze zranění“', () => {
    expect(PLAGUE_ACTIVITY).not.toMatch(/zranění/);
    expect(PLAGUE_ACTIVITY).toBe('je nemocný morem');
  });
});

import { describe, expect, it } from 'vitest';
import type { VillageEvent } from '../../core/inbox';
import { endVillage } from '../../core/extinction';
import { advanceVillage } from '../../core/simulate';
import { craftCoverage } from '../../crafts/crafts';
import { horse, horseVillage } from '../../__tests__/horse-fixtures';
import { DAY as KIN_DAY, kin } from '../../__tests__/kin-fixtures';
import { answerSmithAsk, askSmithDay } from '../../livestock/smith-visit';
import { answerKinAsk, askKinDay } from '../../people/kin-match';
import {
  WOMAN_20,
  askOf as kinAskOf,
  brideVillage,
  near,
  seekerVillage,
} from '../../people/__tests__/kin-match-fixtures';
import { HORSE_SHOEING } from '../../rules';
import { stewardGrainTarget } from '../../steward/steward-market';
import { PLAGUE_NEWS_REASON, departMarketInPlace } from '../../trade/market-trip';
import { nearestNearby, nearestWith, travelNearby } from '../../trade/nearby';
import { villagerTripsDay } from '../../trade/villager-trips';
import {
  D,
  NOV15,
  SEP1,
  homeVillage,
  report,
  seedHome,
  target,
  villagersHome,
} from '../../trade/__tests__/market-fixtures';
import type { NearbyVillage, PlagueNews, VillageMail, VillageState } from '../../types';
import { catchPlague, plagueDay } from '../plague';
import { applyPlagueNews, plagueKnownIn } from '../plague-news';

// Zpráva o moru (plán 2026-12-04-plagues.md – Rozhodnutí plánu, bod 10; Martin 4. 12. 2026 – Otázka
// 2: „ok“ – vesničané sami jen nejezdí tam, kde o moru vědí): ves s morem pošle zprávu bez cíle
// při začátku a konci, příjemce si ji zapíše do `plagueNews` a lidé vsi tam sami nejdou – vesničané,
// kovář, sňatky ani správce. Výprava hráče jede.

/** Lhota (m) a Hradec (x) v okolí Vlkova. */
const LHOTA: NearbyVillage = { villageId: 'm', name: 'Lhota', cells: 1, firstStep: 'E' };
const HRADEC: NearbyVillage = { villageId: 'x', name: 'Hradec', cells: 1, firstStep: 'N' };

/** Zpráva o moru ve vsi `villageId` od dne `since`. */
const news = (villageId: string, since = D, name = 'Lhota'): PlagueNews => ({
  villageId,
  name,
  cells: 1,
  since,
});

/** Ves `s` ví o moru ve Lhotě (m). */
function knowsPlague(s: VillageState, villageId = 'm'): VillageState {
  s.plagueNews = [news(villageId, D - 10)];
  return s;
}

/** Událost schránky `plague-news` pro ves h v den `day`. */
const newsEvent = (day: number, body: PlagueNews, ended = false): VillageEvent => ({
  id: `n-${day}-${ended ? 'e' : 's'}`,
  villageId: 'h',
  day,
  seq: day,
  body: { kind: 'plague-news', news: body, ...(ended ? { ended: true as const } : {}) },
});

/** Zprávy o moru v odchozí schránce. */
const newsMails = (s: VillageState): VillageMail[] =>
  (s.outbox ?? []).filter((m) => m.body.kind === 'plague-news');

describe('zpráva o moru do odchozí schránky', () => {
  it('začátek moru – zpráva bez cíle na den nákazy, konec moru – zpráva o konci', () => {
    const s = homeVillage();
    const home = s.people[0]!.dwellingId;
    catchPlague(s, D, [home], 'caravan', 'Kupci');
    expect(newsMails(s)).toEqual([
      {
        villageId: '',
        day: D,
        ref: `plague-news:${D}:start`,
        body: { kind: 'plague-news', news: { villageId: '', name: '', cells: 0, since: D } },
      },
    ]);
    // druhá nákaza v tomtéž moru nic nového nepošle
    catchPlague(s, D + 1, [home], 'caravan', 'Kupci');
    expect(newsMails(s)).toHaveLength(1);
    let end = -1;
    for (let day = D; day <= D + 200 && end < 0; day++) {
      if (plagueDay(s, day).some((e) => e.kind === 'plague-ended')) end = day;
    }
    expect(end).toBeGreaterThan(D);
    expect(newsMails(s)[1]).toEqual({
      villageId: '',
      day: end,
      ref: `plague-news:${D}:end`,
      body: {
        kind: 'plague-news',
        news: { villageId: '', name: '', cells: 0, since: D },
        ended: true,
      },
    });
  });

  it('ves končí s morem – sousedům jde konec moru; bez moru nic', () => {
    const s = homeVillage();
    catchPlague(s, D, [s.people[0]!.dwellingId], 'caravan');
    endVillage(s, 'extinctDay', D + 3);
    expect(newsMails(s).map((m) => [m.day, m.ref])).toEqual([
      [D, `plague-news:${D}:start`],
      [D + 3, `plague-news:${D}:end`],
    ]);
    const calm = homeVillage();
    endVillage(calm, 'abandonedDay', D);
    expect(calm.outbox).toBeUndefined();
  });
});

describe('zpráva o moru ve schránce vsi', () => {
  it('začátek se zapíše jednou, konec ho smaže a klíč zmizí; jiný mor tétéž vsi nic', () => {
    const s = homeVillage();
    const after = advanceVillage(s, D + 2, null, null, [
      newsEvent(D + 1, news('m')),
      newsEvent(D + 2, news('m')),
    ]);
    expect(after.plagueNews).toEqual([news('m')]);
    expect(plagueKnownIn(after, 'm')).toBe(true);
    // konec jiného (staršího) moru nic, konec tohoto smaže
    const kept = structuredClone(after);
    applyPlagueNews(kept, news('m', D - 100), true);
    expect(kept.plagueNews).toEqual([news('m')]);
    const ended = advanceVillage(after, D + 3, null, null, [newsEvent(D + 3, news('m'), true)]);
    expect(ended.plagueNews).toBeUndefined();
    expect('plagueNews' in ended).toBe(false);
  });

  it('novější mor tétéž vsi nahradí starý, starší nic; víc vsí vedle sebe', () => {
    const s = homeVillage();
    applyPlagueNews(s, news('m', D), false);
    applyPlagueNews(s, news('x', D, 'Hradec'), false);
    applyPlagueNews(s, news('m', D - 50), false);
    expect(s.plagueNews).toEqual([news('m', D), news('x', D, 'Hradec')]);
    applyPlagueNews(s, news('m', D + 50), false);
    expect(s.plagueNews).toEqual([news('x', D, 'Hradec'), news('m', D + 50)]);
    // konec bez zprávy nic nezapíše
    const calm = homeVillage();
    applyPlagueNews(calm, news('m'), true);
    expect('plagueNews' in calm).toBe(false);
  });
});

describe('kam lidé sami jdou – travelNearby', () => {
  it('bez zpráv celé okolí (týž seznam), se zprávou bez vsi s morem', () => {
    const s = homeVillage();
    s.nearby = { day: D, self: { villageId: 'h', name: 'Vlkov' }, villages: [LHOTA, HRADEC] };
    expect(travelNearby(s)).toBe(s.nearby.villages);
    expect(nearestNearby(s)).toEqual(LHOTA);
    knowsPlague(s);
    expect(travelNearby(s)).toEqual([HRADEC]);
    expect(nearestNearby(s)).toEqual(HRADEC);
    s.news = [
      { villageId: 'm', name: 'Lhota', report: { ...report, crafts: ['smith'] } },
      { villageId: 'x', name: 'Hradec', report: { ...report, crafts: ['smith'] } },
    ];
    expect(nearestWith(s, 'smith')).toEqual(HRADEC);
    knowsPlague(s, 'x');
    s.plagueNews!.push(news('m'));
    expect(nearestWith(s, 'smith')).toBeNull();
    expect(travelNearby(homeVillage())).toEqual([]);
  });
});

describe('vesničané a správce do vsi s morem nejdou', () => {
  /** Okolí Lhota a Hradec, zpráva na pivo o kováři v obou. */
  function twoSmiths(s: VillageState): VillageState {
    s.nearby = { ...s.nearby!, villages: [LHOTA, HRADEC] };
    s.news = [
      { villageId: 'm', name: 'Lhota', report: { ...report, crafts: ['smith'] } },
      { villageId: 'x', name: 'Hradec', report: { ...report, crafts: ['smith'] } },
    ];
    return s;
  }

  /** Krok vesničanů na kopii – cíle výprav na trh. */
  function tripTargets(s: VillageState, day: number): string[] {
    const copy = structuredClone(s);
    villagerTripsDay(copy, day, craftCoverage(copy, day));
    return (copy.trade?.expeditions ?? []).flatMap((e) => (e.market ? [e.market.villageId] : []));
  }

  it('nástroje 15. 11. – do Lhoty, se zprávou o moru do Hradce', () => {
    const s = twoSmiths(villagersHome());
    expect(tripTargets(s, NOV15)).toEqual(['m']);
    expect(tripTargets(knowsPlague(s), NOV15)).toEqual(['x']);
  });

  it('osivo 1. 9. – do Lhoty, se zprávou o moru do Hradce; jen Lhota – nikam', () => {
    const s = twoSmiths(seedHome(200));
    expect(tripTargets(s, SEP1)).toEqual(['m']);
    expect(tripTargets(knowsPlague(s), SEP1)).toEqual(['x']);
    expect(tripTargets(knowsPlague(seedHome(200)), SEP1)).toEqual([]);
  });

  it('osivo s dobytčím morem nablízku – bez krav (Rozhodnutí plánu, bod 6)', () => {
    const s = seedHome(200);
    const copy = structuredClone(s);
    villagerTripsDay(copy, SEP1, craftCoverage(copy, SEP1));
    expect(copy.trade!.expeditions[0]!.give.cows).toBeGreaterThan(0);
    s.disasters = { ...s.disasters, override: { cattlePlague: { [SEP1]: true } } };
    villagerTripsDay(s, SEP1, craftCoverage(s, SEP1));
    expect(s.trade!.expeditions[0]!.give.cows ?? 0).toBe(0);
  });

  it('správce za obilím do první vsi okolí, o jejímž moru neví', () => {
    const s = homeVillage();
    s.nearby = { day: D, self: { villageId: 'h', name: 'Vlkov' }, villages: [LHOTA, HRADEC] };
    expect(stewardGrainTarget(s)).toEqual(LHOTA);
    expect(stewardGrainTarget(knowsPlague(s))).toEqual(HRADEC);
  });

  it('výprava vesničanů do vsi s morem neodjede (pojistka), výprava hráče ano', () => {
    const order = { give: { grain: 100 }, wants: { tools: 1 }, stayDays: 1 };
    const s = knowsPlague(homeVillage());
    expect(departMarketInPlace(s, D, order, target, { by: 'villagers' })).toEqual({
      ok: false,
      reason: PLAGUE_NEWS_REASON,
    });
    expect(s.trade?.expeditions ?? []).toEqual([]);
    expect(departMarketInPlace(s, D, order, target).ok).toBe(true);
  });
});

describe('kovář a sňatky do vsi s morem nejdou', () => {
  /** Vlkov (a) s koňmi po termínu kování, okolí Lhota (m) a Hradec (x) – obě s kovářem. */
  function horseHome(): VillageState {
    const s = horseVillage([horse(1, 8, 'male', 50), horse(2, 6, 'male', 10)]);
    s.lastDay = D - 1;
    s.shoeing = { lastDay: D - HORSE_SHOEING.everyDays };
    s.nearby = { day: D - 5, self: { villageId: 'a', name: 'Vlkov' }, villages: [LHOTA, HRADEC] };
    s.news = [
      { villageId: 'm', name: 'Lhota', report: { ...report, crafts: ['smith'] } },
      { villageId: 'x', name: 'Hradec', report: { ...report, crafts: ['smith'] } },
    ];
    return s;
  }

  it('dotaz na kováře jde do Hradce, ne do Lhoty s morem', () => {
    const calm = horseHome();
    askSmithDay(calm, D);
    expect(calm.outbox!.map((m) => m.villageId)).toEqual(['m']);
    const s = knowsPlague(horseHome());
    askSmithDay(s, D);
    expect(s.outbox!.map((m) => m.villageId)).toEqual(['x']);
  });

  it('kovář nejde do vsi, o jejímž moru ves ví – dotaz jen „zašel na pivo“', () => {
    const asker = horseHome();
    askSmithDay(asker, D);
    const mail = asker.outbox![0]!;
    if (mail.body.kind !== 'smith-ask') throw new Error('čekal jsem dotaz na kováře');
    const ask = mail.body.ask;
    const smith = horseVillage(null, 2, 4);
    smith.nearby = { day: D - 5, self: { villageId: 'm', name: 'Lhota' }, villages: [] };
    smith.crafts = { charcoalKg: 200, potteryKg: 0, ironBarsKg: 10 };
    knowsPlague(smith, 'a');
    expect(answerSmithAsk(smith, D + 1, ask)).toEqual([]);
    expect(smith.trade?.expeditions ?? []).toEqual([]);
    expect(smith.outbox).toBeUndefined();
    expect(smith.news).toEqual([expect.objectContaining({ villageId: 'a' })]);
  });

  it('dotaz na sňatek jen do vsí, o jejichž moru ves neví', () => {
    const asks = (s: VillageState): string[] => {
      const out: string[] = [];
      for (let day = s.lastDay + 1; day <= s.lastDay + 20 * 365; day++) {
        const probe: VillageState = { ...s, outbox: [] };
        askKinDay(probe, day, () => 1);
        for (const m of probe.outbox ?? []) out.push(m.villageId);
      }
      return [...new Set(out)].sort();
    };
    const both = (): VillageState => seekerVillage([near('b', [WOMAN_20]), near('c', [WOMAN_20])]);
    expect(asks(both())).toEqual(['b', 'c']);
    expect(asks(knowsPlague(both(), 'b'))).toEqual(['c']);
    expect(asks(knowsPlague(seekerVillage(), 'b'))).toEqual([]);
  });

  it('nevěsta do vsi s morem nejde – nikdo neodejde, nic se nezmění kromě zprávy na pivo', () => {
    const b = knowsPlague(brideVillage(), 'a');
    const people = structuredClone(b.people);
    const ask = kinAskOf({ sex: 'male', bornDay: kin({ id: 3, age: 25, sex: 'male' }).bornDay });
    expect(answerKinAsk(b, KIN_DAY + 1, ask)).toEqual([]);
    expect(b.people).toEqual(people);
    expect(b.trade?.expeditions ?? []).toEqual([]);
    expect(b.emigrants ?? []).toEqual([]);
    expect(b.news).toEqual([expect.objectContaining({ villageId: 'a' })]);
    // bez zprávy nevěsta jde (kin-match.test.ts)
    expect(answerKinAsk(brideVillage(), KIN_DAY + 1, ask)).not.toEqual([]);
  });
});

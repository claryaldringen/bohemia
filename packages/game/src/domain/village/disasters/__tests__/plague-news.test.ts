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
import type { NearbyVillage, PlagueNews, VillageState } from '../../types';
import { tidingsToCarry } from '../../core/tidings';
import { plagueThreat } from '../../steward/steward-plague';
import { TIDINGS } from '../../../world/rules-tidings';
import { ownPlague, type Tiding, type TidingFact } from '../../../world/tidings';
import { catchPlague, plagueDay } from '../plague';
import { plagueKnownIn, withPlagueNewsTidings } from '../plague-news';

// Zpráva o moru (news.md – Mor, body 1–5; plán zpráv 2026-12-08 – Úloha 6; Martin 4. 12. 2026 –
// Otázka 2: „ok“ – vesničané sami jen nejezdí tam, kde o moru vědí): ves s morem si mor zapíše sama
// o sobě a dává ho každému, kdo od ní odchází; pošta do 3 map skončila. Příjemce zná mor ze zpráv
// (`tidings`) a lidé vsi tam sami nejdou – vesničané, kovář, sňatky ani správce. Výprava hráče jede.

/** Lhota (m) a Hradec (x) v okolí Vlkova. */
const LHOTA: NearbyVillage = { villageId: 'm', name: 'Lhota', cells: 1, firstStep: 'E' };
const HRADEC: NearbyVillage = { villageId: 'x', name: 'Hradec', cells: 1, firstStep: 'N' };

/** Zpráva o moru z doby pošty do 3 map – ves `villageId` od dne `since`. */
const news = (villageId: string, since = D, name = 'Lhota'): PlagueNews => ({
  villageId,
  name,
  cells: 1,
  since,
});

/** Mor ve vsi `villageId` k dni `seen` (`sick`), vzdálenost `cells`. */
const sickIn = (
  villageId: string,
  seen = D - 10,
  sick = true,
  cells: number | null = 1,
  name = 'Lhota',
): TidingFact => ({
  kind: 'plague',
  villageId,
  name,
  cell: null,
  seen,
  sick,
  ...(cells !== null ? { cells } : {}),
});

/** Ves `s` ví o moru ve vsi `villageId` (Lhota) od D − 10. */
function knowsPlague(s: VillageState, villageId = 'm'): VillageState {
  const others = (s.tidings ?? []).filter(
    (t) => t.fact.kind !== 'plague' || t.fact.villageId !== villageId,
  );
  s.tidings = [...others, { fact: sickIn(villageId), since: D - 10 }];
  return s;
}

/** Událost schránky `plague-news` z doby pošty do 3 map pro ves h v den `day`. */
const newsEvent = (day: number, body: PlagueNews, ended = false): VillageEvent => ({
  id: `n-${day}-${ended ? 'e' : 's'}`,
  villageId: 'h',
  day,
  seq: day,
  body: { kind: 'plague-news', news: body, ...(ended ? { ended: true as const } : {}) },
});

/** Mor vsi o sobě samé ve zprávách. */
const ownPlagueOf = (s: VillageState): Tiding[] =>
  (s.tidings ?? []).filter((t) => t.fact.kind === 'plague' && t.fact.villageId === '');

describe('mor vsi o sobě samé', () => {
  it('začátek a konec moru si ves zapíše sama o sobě – žádná odchozí zpráva', () => {
    const s = homeVillage();
    s.tidings = [];
    const home = s.people[0]!.dwellingId;
    catchPlague(s, D, [home], 'caravan', 'Kupci');
    expect(ownPlagueOf(s)).toEqual([{ fact: ownPlague(D, true), since: D }]);
    expect(s.outbox).toBeUndefined();
    // nositel dostane mor k dni odchodu (i dlouhý mor nezastará)
    expect(tidingsToCarry(s, D + 400)).toEqual([ownPlague(D + 400, true)]);
    let end = -1;
    for (let day = D; day <= D + 200 && end < 0; day++) {
      if (plagueDay(s, day).some((e) => e.kind === 'plague-ended')) end = day;
    }
    expect(end).toBeGreaterThan(D);
    expect(ownPlagueOf(s)).toEqual([{ fact: ownPlague(end, false), since: end }]);
    expect(tidingsToCarry(s, end + 1)).toEqual([ownPlague(end, false)]);
    expect(s.outbox).toBeUndefined();
  });

  it('ves mimo zprávy (bez `tidings`) si nic nezapíše; ves končí s morem – nic nerozesílá', () => {
    const s = homeVillage();
    catchPlague(s, D, [s.people[0]!.dwellingId], 'caravan');
    expect('tidings' in s).toBe(false);
    endVillage(s, 'extinctDay', D + 3);
    expect(s.outbox).toBeUndefined();
  });

  it('nositel dostane mor vsi o sobě i zprávy o moru jinde – bez vzdálenosti', () => {
    const s = knowsPlague(homeVillage());
    catchPlague(s, D, [s.people[0]!.dwellingId], 'caravan');
    const lhota = sickIn('m');
    if (lhota.kind === 'plague') delete lhota.cells;
    expect(tidingsToCarry(s, D)).toEqual([ownPlague(D, true), lhota]);
  });
});

describe('zpráva o moru ve zprávách vsi', () => {
  it('novější pozorování nahradí starší, „přešel“ ves pustí; po roce bez novější zprávy zmizí', () => {
    const s = knowsPlague(homeVillage());
    s.nearby = { day: D, self: { villageId: 'h', name: 'Vlkov' }, villages: [LHOTA, HRADEC] };
    expect(plagueKnownIn(s, 'm')).toBe(true);
    expect(plagueThreat(s)).toBe(true);
    const healed = advanceVillage(s, D + 1, null, null, [
      {
        id: 't',
        villageId: 'h',
        day: D + 1,
        seq: 1,
        body: { kind: 'tidings', tidings: [sickIn('m', D, false)], source: 'trip' },
      },
    ]);
    expect(plagueKnownIn(healed, 'm')).toBe(false);
    expect(plagueThreat(healed)).toBe(false);
    expect(travelNearby(healed)).toEqual([LHOTA, HRADEC]);
    // zpráva bez novější zmizí po `TIDINGS.plagueDays` dnech od pozorování
    const old = knowsPlague(homeVillage());
    const lastDay = D - 10 + TIDINGS.plagueDays;
    const kept = advanceVillage(old, lastDay, null, null, []);
    expect(plagueKnownIn(kept, 'm')).toBe(true);
    const gone = advanceVillage(kept, lastDay + 1, null, null, []);
    expect(plagueKnownIn(gone, 'm')).toBe(false);
    expect(gone.tidings).toEqual([]);
  });

  it('správce zavírá jen podle zprávy do 3 map – vzdálená nebo bez vzdálenosti ne', () => {
    const s = homeVillage();
    s.tidings = [{ fact: sickIn('m', D, true, 4), since: D }];
    expect(plagueThreat(s)).toBe(false);
    s.tidings = [{ fact: sickIn('m', D, true, null), since: D }];
    expect(plagueThreat(s)).toBe(false);
    s.tidings = [{ fact: sickIn('m', D, true, 3), since: D }];
    expect(plagueThreat(s)).toBe(true);
  });

  it('starší událost `plague-news` ve schránce se slyší jako zpráva – začátek i konec', () => {
    const s = homeVillage();
    s.tidings = [];
    const after = advanceVillage(s, D + 2, null, null, [newsEvent(D + 1, news('m', D))]);
    expect(after.tidings).toEqual([{ fact: sickIn('m', D, true, 1), since: D + 1 }]);
    expect(plagueKnownIn(after, 'm')).toBe(true);
    const ended = advanceVillage(after, D + 3, null, null, [newsEvent(D + 3, news('m', D), true)]);
    expect(ended.tidings).toEqual([{ fact: sickIn('m', D + 3, false, 1), since: D + 3 }]);
    expect(plagueKnownIn(ended, 'm')).toBe(false);
    expect(ended.chronicle.some((e) => e.kind === 'tiding')).toBe(false);
  });

  it('převod: `plagueNews` → zprávy, odchozí `plague-news` pryč; idempotentní', () => {
    const s = homeVillage();
    s.tidings = [{ fact: sickIn('x', D - 5, false, 2, 'Hradec'), since: D - 5 }];
    s.plagueNews = [news('m', D - 20), news('x', D - 30, 'Hradec')];
    s.outbox = [
      {
        villageId: '',
        day: D - 20,
        ref: `plague-news:${D - 20}:start`,
        body: { kind: 'plague-news', news: { villageId: '', name: '', cells: 0, since: D - 20 } },
      },
    ];
    const next = withPlagueNewsTidings(s);
    expect('plagueNews' in next).toBe(false);
    expect('outbox' in next).toBe(false);
    // novější zpráva o Hradci („přešel“) zůstává, starší zpráva z pošty ji nepřebije
    expect(next.tidings).toEqual([
      { fact: sickIn('m', D - 20, true, 1), since: D - 20 },
      { fact: sickIn('x', D - 5, false, 2, 'Hradec'), since: D - 5 },
    ]);
    expect(withPlagueNewsTidings(next)).toBe(next);
    expect(s.plagueNews).toHaveLength(2);
    const calm = homeVillage();
    expect(withPlagueNewsTidings(calm)).toBe(calm);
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
    knowsPlague(s, 'm');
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

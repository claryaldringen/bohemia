import { describe, expect, it } from 'vitest';
import { churchStock } from '../../village/core/church-stores';
import { FORTIFICATIONS } from '../../village/rules/rules-fortifications';
import type { NewVillageEvent } from '../../village/core/inbox';
import type { CampaignMap, CampaignWorld } from '../campaign-types';
import { journeyFinished, stepJourney } from '../journey';
import type { JourneyChurch, JourneyState, PartyPresence } from '../journey-types';
import { dist2 } from '../orders';
import { WAR } from '../rules-war';
import { hoursPerTick } from '../ticks';
import { flat, SUMMER, world as clock } from './campaign-fixtures';
import {
  bodiesOf,
  DOOR,
  EAST,
  FAR,
  held,
  IN_CHURCH,
  knezice,
  lootOf,
  ofKind,
  party,
  presence,
  RAIDED,
  river,
  ROOF,
  run,
  withFacts,
} from './church-fixtures';

// Dveře kostela (groups.md – řádek 56; plán 2026-12-10-church-attack – Rozhodnutí plánu 5 a 7,
// Úloha 8): jsou-li v kostele lidé a útok jde na zeď či dveře (`way: 'door'` – Otázka 2), útočníci
// napřed vyrazí zavřené dveře prací jako bránu palisády – `FORTIFICATIONS.assault.manHours.cutGate.
// palisade` (12 mužohodin), u dveří pracuje nejvýš `FORTIFICATIONS.assault.maxMen` (4) živých
// nezraněných mužů, ne zajatců, po taktech jako sekání pilíře mostu. Obránci za dveřmi práci
// nebrání. Po vyražení boj u dveří (Úloha 9 – `church-door-fight.test.ts`).

/** Mužohodiny dveří a herní hodiny taktu ve světě testů. */
const DOOR_H = FORTIFICATIONS.assault.manHours.cutGate.palisade;
const HPT = hoursPerTick(clock);

/** Takty, za které `men` mužů vyrazí dveře (nejvýš `maxMen` pracuje). */
const ticksFor = (men: number): number =>
  Math.ceil(DOOR_H / (Math.min(men, FORTIFICATIONS.assault.maxMen) * HPT) - 1e-9);

/** Záznam výpravy o kostele 50 Kněžic. */
const jobOf = (s: JourneyState): JourneyChurch | undefined =>
  s.churches?.find((c) => c.villageId === 'knezice' && c.churchId === 50);

/** Události vsi o kostele (plenění, požár) – varování vsi před skupinou se nepočítá. */
const churchEvents = (events: readonly NewVillageEvent[]): NewVillageEvent[] =>
  events.filter((e) => e.body.kind.startsWith('church-'));

/** Lidé Kněžic 1 a 2 zavření v kostele (výprava j2). */
const locked = (): PartyPresence[] => [presence('j2', [1, 2])];

interface Door {
  state: JourneyState;
  events: NewVillageEvent[];
  /** Takt, na jehož konci byly dveře vyražené (−1 – nebyly). */
  brokenTick: number;
}

/** Po jednom taktu až `n` taktů, nebo do vyražení dveří. */
function untilBroken(world: CampaignWorld, from: JourneyState, n: number): Door {
  let state = from;
  const events: NewVillageEvent[] = [];
  let brokenTick = -1;
  for (let i = 0; i < n && brokenTick < 0 && !journeyFinished(state); i++) {
    const step = stepJourney(state, state.tick + 1, [], world);
    expect(step.waiting).toBeNull();
    state = step.state;
    events.push(...step.villageEvents);
    if (jobOf(state)?.doorBroken) brokenTick = state.tick;
  }
  return { state, events, brokenTick };
}

describe('dveře jako brána palisády – 12 mužohodin, nejvýš 4 muži (Rozhodnutí plánu 5)', () => {
  it('4 muži vyrazí dveře za 3 h; pak boj u dveří (Úloha 9)', () => {
    const world = withFacts(knezice(), locked());
    const from = held();
    const d = untilBroken(world, from, 2000);
    expect(d.brokenTick - from.tick).toBe(ticksFor(4));
    // 12 mužohodin po 4 mužích – 3 herní hodiny (na takt přesně)
    expect((d.brokenTick - from.tick) * HPT).toBeGreaterThanOrEqual(3 - 1e-9);
    expect((d.brokenTick - from.tick - 1) * HPT).toBeLessThan(3);
    expect(jobOf(d.state)).toEqual({
      ...IN_CHURCH,
      doorManHours: expect.closeTo(DOOR_H, 9),
      doorBroken: true,
    });
    expect(churchEvents(d.events)).toEqual([]);
    // lidé jsou pořád uvnitř – v dalším taktu boj u dveří (`church-door-fight.test.ts`), nic nehoří
    // ani se neplení
    const r = run(world, d.state, 1);
    expect(churchEvents(r.events)).toEqual([]);
    expect(r.commands.map((c) => c.body.kind)).toEqual(['engaged']);
    expect(r.state.fights?.[0]?.door).toEqual({ ...IN_CHURCH, at: DOOR });
    expect(r.state.parties[0]!.attack).toEqual(RAIDED);
    expect(jobOf(r.state)).toEqual(jobOf(d.state));
    expect(lootOf(r.state)).toBe(0);
  });

  it('6 mužů také za 3 h – u dveří pracují nejvýš 4', () => {
    const world = withFacts(knezice(), locked());
    const from = held({ men: 6 });
    expect(untilBroken(world, from, 2000).brokenTick - from.tick).toBe(ticksFor(4));
  });

  it('1 muž za 12 h; ranění a padlí nepracují', () => {
    const world = withFacts(knezice(), locked());
    const one = held({ men: 1 });
    expect(untilBroken(world, one, 4000).brokenTick - one.tick).toBe(ticksFor(1));
    expect(ticksFor(1) * HPT).toBeGreaterThanOrEqual(12 - 1e-9);
    const hurt = held();
    hurt.members[1]!.wounded = true;
    hurt.members[2]!.status = 'fallen';
    hurt.members[3]!.wounded = true;
    expect(untilBroken(world, hurt, 4000).brokenTick - hurt.tick).toBe(ticksFor(1));
  });

  it('skupina z dálky napřed dojde ke dveřím, pak pracuje', () => {
    const world = withFacts(knezice(), locked());
    const from = held({ at: FAR });
    const first = run(world, from, 1);
    expect(jobOf(first.state)).toBeUndefined();
    const d = untilBroken(world, from, 2000);
    expect(d.brokenTick - from.tick).toBeGreaterThan(ticksFor(4));
    const g = d.state.groups[0]!;
    expect(dist2(g.pos, DOOR)).toBeLessThanOrEqual(WAR.burn.reachM ** 2);
  });
});

describe('kdy se dveře nevyrážejí', () => {
  it('prázdný kostel – dveře se nevyrážejí, napřed kořist, pak šípy', () => {
    const r = run(withFacts(knezice(), []), held({ line: [1] }), 400);
    expect(ofKind(r, 'church-plunder')).toHaveLength(1);
    expect(ofKind(r, 'church-fire')).toHaveLength(1);
    const job = jobOf(r.state)!;
    expect(job.doorManHours).toBeUndefined();
    expect(job.doorBroken).toBeUndefined();
  });

  it('útok na střechu (way roof) – rovnou zapálit a vykouřit, dveře se nevyrážejí', () => {
    const r = run(withFacts(knezice(), locked()), held({ line: [1] }, ROOF), 400);
    expect(ofKind(r, 'church-plunder')).toEqual([]);
    expect(ofKind(r, 'church-fire')).toHaveLength(1);
    expect(r.commands).toEqual([
      {
        journeyId: 'j2',
        tick: r.firedTick,
        body: { kind: 'smoke-out', villageId: 'knezice', churchId: 50 },
      },
    ]);
    const job = jobOf(r.state)!;
    expect(job.doorManHours).toBeUndefined();
    expect(job.defenders).toEqual([party('j2')]);
  });

  it('dveře za vodou – nedojdou k nim, šípy rovnou a vykouření', () => {
    const map: CampaignMap = {
      landscape: { ...flat(), rivers: [river()] },
      obstacles: null,
      villageIds: ['knezice'],
    };
    const r = run(withFacts(knezice(), locked(), map), held({ at: EAST, line: [1] }), 400);
    expect(ofKind(r, 'church-fire')).toHaveLength(1);
    expect(r.commands).toHaveLength(1);
    expect(jobOf(r.state)!.doorManHours).toBeUndefined();
  });

  it('napadená skupina nepracuje', () => {
    const world = withFacts(knezice(), locked());
    const mid = run(world, held(), 10).state;
    const done = jobOf(mid)!.doorManHours!;
    expect(done).toBeCloseTo(10 * 4 * HPT, 9);
    const engaged = structuredClone(mid);
    engaged.parties[0]!.engaged = { journeyId: 'j2', fightId: 1 };
    expect(jobOf(run(world, engaged, 1).state)!.doorManHours).toBe(done);
    expect(jobOf(run(world, mid, 1).state)!.doorManHours).toBeCloseTo(done + 4 * HPT, 9);
  });
});

describe('lidé z kostela odejdou – kořist a zapálení', () => {
  it('během práce: dveře zůstanou rozdělané, prázdný kostel se vyplení a zapálí', () => {
    const v = knezice();
    const stock = churchStock(v, SUMMER, 50);
    const facts = locked();
    const world = withFacts(v, facts);
    const mid = run(world, held({ line: [1] }), 20).state;
    expect(jobOf(mid)!.doorBroken).toBeUndefined();
    // vyšli ven – stojí u dveří, v kostele nikdo
    facts.splice(0, facts.length, presence('j2', [1, 2], false));
    const r = run(world, mid, 400);
    const [plunder] = bodiesOf(r, 'church-plunder') as { waxKg: number; wineL: number }[];
    expect(plunder!.waxKg + plunder!.wineL).toBeGreaterThan(0);
    const job = jobOf(r.state)!;
    expect(job).toMatchObject({ plundered: true, arrows: true });
    expect(job.doorManHours).toBeCloseTo(20 * 4 * HPT, 9);
    expect(job.defenders).toBeUndefined();
    expect(bodiesOf(r, 'church-fire')).toEqual([
      { kind: 'church-fire', journeyId: 'j1', churchId: 50, left: job.left },
    ]);
    expect(job.left!.waxKg).toBeCloseTo(stock.waxKg - plunder!.waxKg, 9);
    expect(r.commands).toEqual([]);
    expect(r.state.parties[0]!.attack).toBeUndefined();
  });

  it('po vyražení: také kořist a zapálení', () => {
    const facts = locked();
    const world = withFacts(knezice(), facts);
    const d = untilBroken(world, held({ line: [1] }), 2000);
    facts.length = 0;
    const r = run(world, d.state, 400);
    expect(ofKind(r, 'church-plunder')).toHaveLength(1);
    expect(ofKind(r, 'church-fire')).toHaveLength(1);
    expect(jobOf(r.state)).toMatchObject({ doorBroken: true, plundered: true, arrows: true });
    expect(r.state.parties[0]!.attack).toBeUndefined();
  });
});

describe('vcelku = po kouscích (Review Focus 3)', () => {
  it('cesta ke dveřím a práce po 1 / 7 / 40 taktech přes JSON dají týž stav', () => {
    const world = withFacts(knezice(), locked());
    const from = held({ at: FAR });
    const broken = untilBroken(world, structuredClone(from), 2000).brokenTick;
    expect(broken).toBeGreaterThan(from.tick);
    // uprostřed práce i po vyražení
    for (const end of [broken - 5, broken + 30]) {
      const whole = stepJourney(structuredClone(from), end, [], world);
      for (const chunk of [1, 7, 40]) {
        let state: JourneyState = structuredClone(from);
        const events: NewVillageEvent[] = [];
        while (state.tick < end) {
          const step = stepJourney(state, Math.min(end, state.tick + chunk), [], world);
          events.push(...step.villageEvents);
          state = JSON.parse(JSON.stringify(step.state)) as JourneyState;
        }
        expect(state).toEqual(JSON.parse(JSON.stringify(whole.state)));
        expect(events).toEqual(whole.villageEvents);
      }
    }
  });
});

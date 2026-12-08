import { describe, expect, it } from 'vitest';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { CARAVANS } from '../../village/rules/rules-merchants';
import { CARTS } from '../../village/rules/rules-crafts';
import { TRADE_GOOD_VALUES } from '../../village/rules/rules-trade';
import type { Person, VillageState } from '../../village/types';
import type { CampaignWorld } from '../campaign-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import { caravanPos, takeCaravanSpoils } from '../journey-caravan';
import type {
  CaravanPresence,
  FightTarget,
  JourneyCaravanRaid,
  JourneyIntent,
  JourneyRecruit,
  JourneyState,
} from '../journey-types';
import { MarchGridMemo } from '../march-grid';
import { applyCampaignReturn } from '../raid-apply';
import { WAR } from '../rules-war';
import { msOfTick } from '../ticks';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './campaign-fixtures';

// Přepadení karavany kupců (groups.md – bod 24; plán 2026-12-06-groups – Úloha B14): skupina jde ke
// karavaně na mapě, kterou karavana projíždí, v dohledu ji přepadne – boj s kupci (`battle.ts`), po
// vítězství kořist do nosnosti a karavana přepadená (svět karavan ji smaže), po porážce jde domů
// a karavana jede dál. Válka nevznikne – kupci nemají rod.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
const KEY = 'caravan:501:3';
const T: FightTarget = { kind: 'caravan', key: KEY, cell: { x: 0, y: 0 } };

const man = (id: number, extra: Partial<Person> = {}): Person => ({
  ...kin({ id, age: 30, sex: 'male' }, SUMMER),
  ...extra,
});
const knight = (id: number): Person =>
  man(id, { line: true, arms: { combat: 100, bow: 100, riding: 0 } });

function caravan(along: number, extra: Partial<CaravanPresence> = {}): CaravanPresence {
  return {
    key: KEY,
    cell: { x: 0, y: 0 },
    prev: { x: -1, y: 0 },
    next: { x: 1, y: 0 },
    along,
    cargo: { wine: 200, hides: 10 },
    coins: 1500,
    held: false,
    ...extra,
  };
}

function worldOf(caravans: CaravanPresence[], home: VillageState): CampaignWorld {
  return {
    clock,
    landscapeOf: () => MEADOW,
    villageAt: (id) => (id === 'lhota' ? home : null),
    villageGone: (id) => id !== 'lhota',
    grids: new MarchGridMemo(),
    partiesOn: () => [],
    caravansOn: () => caravans,
  };
}

function recruit(personId: number): JourneyRecruit {
  return { ref: { villageId: 'lhota', personId }, lord: personId === 1, strength: 1, fight: 50 };
}

function journey(ids: number[]): JourneyState {
  return newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: ids.map(recruit),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
}

const attack: JourneyIntent = {
  tick: LAUNCH + 1,
  seq: 1,
  byPlayer: 'p1',
  body: { kind: 'attack', target: T },
};

/** Podíl osy, ve kterém je karavana `m` metrů od domova skupiny (po ose od středu mapy). */
function alongAt(m: number): number {
  const a = caravanPos(MEADOW.landscape, caravan(0));
  const b = caravanPos(MEADOW.landscape, caravan(1));
  const len = Math.abs(b.x - a.x);
  return (HOME.pos.x + m - a.x) / len;
}

function run(
  state: JourneyState,
  w: CampaignWorld,
  going: (s: JourneyState) => boolean,
  max = 6000,
): { state: JourneyState; attacks: number; commands: number } {
  let current = state;
  let attacks = 0;
  let commands = 0;
  for (let i = 0; i < max && going(current) && !journeyFinished(current); i++) {
    const step = stepJourney(current, current.tick + 1, [attack], w);
    expect(step.waiting).toBeNull();
    attacks += step.attacks?.length ?? 0;
    commands += step.journeyCommands?.length ?? 0;
    current = step.state;
  }
  return { state: current, attacks, commands };
}

const raiding = (s: JourneyState): boolean =>
  (s.caravanRaids ?? []).every((r) => r.battle !== undefined);

describe('Přepadení karavany kupců', () => {
  it('skupina jde ke karavaně a v dohledu ji přepadne – kupci d:1…8 silou guardStrength', () => {
    const home = village([knight(1), knight(2), knight(3)]);
    const w = worldOf([caravan(alongAt(400))], home);
    const step = stepJourney(journey([1, 2, 3]), LAUNCH + 1, [attack], w);
    expect(step.state.parties[0]!.attack).toEqual(T);
    expect(step.state.caravanRaids).toBeUndefined();
    const goal = step.state.groups[0]!.goal!;
    expect(goal.pos.x - HOME.pos.x).toBeGreaterThan(350);
    const met = run(step.state, w, (s) => s.caravanRaids === undefined);
    const raid = met.state.caravanRaids?.[0];
    expect(raid).toMatchObject({ key: KEY, cell: { x: 0, y: 0 }, parties: [0] });
    // místo boje = kde karavana stála (stopy přepadení – news.md, Přepadení karavany, bod 2)
    expect(raid!.at).toEqual(caravanPos(MEADOW.landscape, caravan(alongAt(400))));
    const guards = raid!.battle!.fighters.filter((f) => f.side === 'defend');
    expect(guards.map((f) => f.id).sort()).toEqual(
      Array.from({ length: CARAVANS.people }, (_, i) => `d:${i + 1}`).sort(),
    );
    expect(guards.every((f) => f.strength === CARAVANS.guardStrength)).toBe(true);
    // boj začal v dohledu, ne až u karavany; válka nevznikla, žádné výpravě nic
    expect(met.attacks).toBe(0);
    expect(met.commands).toBe(0);
  });

  it('vítězství – kořist (vozy, voli, mince, náklad) se stádem, karavana přepadená, skupina stojí', () => {
    const home = village([knight(1), knight(2), knight(3), knight(4)]);
    const w = worldOf([caravan(alongAt(60))], home);
    const done = run(journey([1, 2, 3, 4]), w, (s) => s.caravanRaids === undefined || raiding(s));
    const raid = done.state.caravanRaids![0]!;
    expect(raid.battle).toBeUndefined();
    expect(raid.robbed).toBe(true);
    expect(raid.to).toBeGreaterThanOrEqual(raid.from);
    const goods = done.state.herd?.goods;
    expect(goods).toMatchObject({
      fourWheelCarts: CARAVANS.carts,
      trainedOxen: CARAVANS.animals,
      coins: 1500,
      wine: 200,
      hides: 10,
    });
    expect(done.state.parties[0]!.attack).toBeUndefined();
    expect(done.state.parties[0]!.phase).toBe('out');
  });

  it('vzdaní a ranění kupci jsou zajatci bez domova, bez volby (Úloha 5 plánu zajetí)', () => {
    const home = village([knight(1), knight(2), knight(3), knight(4)]);
    const w = worldOf([caravan(alongAt(60), { cargo: { wine: 200, slaves: 2 } })], home);
    const done = run(journey([1, 2, 3, 4]), w, (s) => s.caravanRaids === undefined || raiding(s));
    const captives = done.state.members.filter((m) => m.captive !== undefined);
    expect(captives.length).toBeGreaterThan(0);
    for (const m of captives) {
      expect(m.ref.villageId).toBe('caravan');
      expect(m.strength).toBe(0);
      expect(m.captive).toMatchObject({
        home: null,
        captorVillageId: 'lhota',
        prisonerId: `journey:j1:caravan:${m.ref.personId}`,
        person: { faith: 'christian', sex: 'male' },
      });
    }
    // čísla kupců jsou ve výpravě jedinečná (`memberKey`)
    expect(new Set(captives.map((m) => m.ref.personId)).size).toBe(captives.length);
    // otroci karavany jdou dál jako odvedení se stádem, kupci ne
    const led = done.state.herd?.people ?? [];
    expect(led).toHaveLength(2);
    expect(led.every((p) => p.faith === undefined)).toBe(true);
    const raid = done.state.caravanRaids![0]!;
    expect(captives.length + (raid.fled ?? 0)).toBeLessThanOrEqual(CARAVANS.people);
  });

  it('starší bod s volbou Odvést: odvedení kupci jsou křesťané – doma svobodní; otroci karavany doma dál otroci', () => {
    // Martin 8. 12. 2026: „Kupci jsou vždycky křesťané“ (groups.md – Doplnění při Úloze B14)
    const home = village([knight(1), knight(2), knight(3), knight(4)]);
    const w = worldOf([caravan(alongAt(60), { cargo: { wine: 200, slaves: 2 } })], home);
    const start = journey([1, 2, 3, 4]);
    start.parties[0]!.surrendered = 'lead';
    const done = run(start, w, (s) => s.caravanRaids === undefined || raiding(s));
    const led = done.state.herd?.people ?? [];
    const merchants = led.filter((p) => p.id <= CARAVANS.people);
    const slaves = led.filter((p) => p.id > CARAVANS.people);
    expect(merchants.length).toBeGreaterThan(0);
    expect(slaves).toHaveLength(2);
    expect(merchants.every((p) => p.faith === 'christian')).toBe(true);
    expect(slaves.every((p) => p.faith === undefined)).toBe(true);
    // doma (`campaign-return`) se kupci usadí svobodní, otroci karavany jako otroci
    const victor = village([man(1)]);
    const before = new Set(victor.people.map((p) => p.id));
    const events = applyCampaignReturn(victor, SUMMER, {
      campaignId: 'j1',
      back: [],
      wounded: [],
      fallen: [],
      people: led,
    });
    const arrived = victor.people.filter((p) => !before.has(p.id));
    expect(arrived).toHaveLength(led.length);
    const free = arrived.filter((p) => p.faith === 'christian');
    expect(free).toHaveLength(merchants.length);
    expect(free.every((p) => p.slave === undefined)).toBe(true);
    expect(arrived.filter((p) => p.slave === true)).toHaveLength(2);
    expect(events).toContainEqual({
      day: SUMMER,
      kind: 'led-settled',
      slaves: 2,
      free: merchants.length,
    });
  });

  it('uprchlí kupci (news.md – Přepadení karavany, bod 1): kdo utekl a koho nechali, ne odvedení', () => {
    const home = village([knight(1), knight(2), knight(3), knight(4)]);
    const w = worldOf([caravan(alongAt(60))], home);
    const won = (order: 'lead' | 'leave'): { raid: JourneyCaravanRaid; led: number } => {
      const start = journey([1, 2, 3, 4]);
      start.parties[0]!.surrendered = order;
      const done = run(start, w, (s) => s.caravanRaids === undefined || raiding(s));
      const led = (done.state.herd?.people ?? []).filter((p) => p.id <= CARAVANS.people).length;
      return { raid: done.state.caravanRaids![0]!, led };
    };
    // týž boj (volba platí až po něm): Nechat – uprchlí jsou i ranění, Odvést – ranění jdou se skupinou
    const left = won('leave');
    const lead = won('lead');
    expect(left.raid.robbed).toBe(true);
    expect(left.led).toBe(0);
    expect(lead.led).toBeGreaterThan(0);
    expect(left.raid.fled).toBe((lead.raid.fled ?? 0) + lead.led);
  });

  it('uprchlý kupec (`people` 1) se brání sám – boj s jedním kupcem', () => {
    const home = village([knight(1), knight(2)]);
    const w = worldOf([caravan(alongAt(60), { key: 'refugee:' + KEY, people: 1 })], home);
    const target: JourneyIntent = {
      ...attack,
      body: { kind: 'attack', target: { ...T, key: 'refugee:' + KEY } },
    };
    let s = journey([1, 2]);
    for (let i = 0; i < 6000 && s.caravanRaids === undefined && !journeyFinished(s); i++) {
      s = stepJourney(s, s.tick + 1, [target], w).state;
    }
    const guards = s.caravanRaids![0]!.battle!.fighters.filter((f) => f.side === 'defend');
    expect(guards.map((f) => f.id)).toEqual(['d:1']);
  });

  it('porážka – skupina jde domů, karavana jede dál bez kořisti', () => {
    const home = village([man(1)]);
    const w = worldOf([caravan(alongAt(60))], home);
    const done = run(journey([1]), w, (s) => s.caravanRaids === undefined || raiding(s));
    const raid = done.state.caravanRaids![0]!;
    expect(raid.robbed).toBeUndefined();
    expect(raid.to).toBeDefined();
    expect(done.state.herd).toBeUndefined();
    const party = done.state.parties[0];
    expect(party === undefined || party.phase === 'returning').toBe(true);
  });

  it('karavana není na mapě, nebo ji drží boj jiné výpravy – útok skončí', () => {
    const home = village([knight(1)]);
    for (const list of [[], [caravan(alongAt(60), { held: true })]]) {
      const step = stepJourney(journey([1]), LAUNCH + 1, [attack], worldOf(list, home));
      expect(step.state.parties[0]!.attack).toBeUndefined();
      expect(step.state.caravanRaids).toBeUndefined();
    }
  });

  it('vcelku = po kouscích – přepadení do konce naráz i po taktu dá tentýž stav', () => {
    const home = village([knight(1), knight(2), knight(3)]);
    const w = worldOf([caravan(alongAt(60))], home);
    const bySteps = run(journey([1, 2, 3]), w, (s) => s.tick < LAUNCH + 400, 400).state;
    const whole = stepJourney(journey([1, 2, 3]), LAUNCH + 400, [attack], w).state;
    expect(whole).toEqual(bySteps);
  });
});

describe('Kořist karavany do nosnosti', () => {
  it('těžké zboží jen do nosnosti vozů karavany a lidí; mince a zlato celé', () => {
    const s = journey([1, 2]);
    s.groups[0]!.party = 0;
    const room = CARAVANS.carts * CARTS.loadKg['four-wheel'] + 2 * WAR.carryKg.man;
    const kg = TRADE_GOOD_VALUES.ironBars.carryKg;
    const bars = Math.ceil((room / kg) * 3);
    takeCaravanSpoils(s, [0], { ironBars: bars, gold: 50, slaves: 2 }, 700, []);
    const goods = s.herd!.goods!;
    expect(goods.ironBars).toBeLessThan(bars);
    expect((goods.ironBars ?? 0) * kg).toBeLessThanOrEqual(room + 1e-6);
    expect(goods.gold).toBe(50);
    expect(goods.coins).toBe(700);
    expect(s.herd!.people).toHaveLength(2);
  });
});

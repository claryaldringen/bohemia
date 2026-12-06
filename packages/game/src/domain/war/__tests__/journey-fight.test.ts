import { describe, expect, it } from 'vitest';
import { horse, horsePen } from '../../village/__tests__/horse-fixtures';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { villageHappiness } from '../../village/people/happiness';
import { sameCell } from '../../village/people/world-grid';
import type { Person, VillageState } from '../../village/types';
import type { CampaignAttack, CampaignWorld } from '../campaign-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import type {
  FightTarget,
  JourneyIntent,
  JourneyRecruit,
  JourneyState,
  JourneyStep,
  PartyPresence,
} from '../journey-types';
import { MarchGridMemo, type Pos } from '../march-grid';
import { JOURNEY } from '../rules-war';
import { lineManStrength, villagerStrength } from '../strength';
import { hoursPerTick, msOfTick } from '../ticks';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './campaign-fixtures';

// Útok a boj útočící skupiny výpravy (groups.md; plán 2026-12-06-groups – Úloha A1, Rozhodnutí
// plánu 1–8): skupina jde k cíli – skupině jiné výpravy –, v dohledu s ní bojuje (`battle.ts`),
// ztráty propisuje každý takt, po konci boje jde domů, na další cíl, nebo stojí a čeká.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
/** Cíl v dohledu (80 m) a daleko (300 m – mimo dohled 150 m). */
const NEAR: Pos = { x: 85, z: 5 };
const FAR: Pos = { x: 305, z: 5 };
const WAIT = Math.round((JOURNEY.waitDays * 24) / hoursPerTick(clock));

/** Cíl Útoku – skupina 7 výpravy `j2` hráče p2 z Brodu. */
const T: FightTarget = {
  kind: 'party',
  journeyId: 'j2',
  partyId: 7,
  playerId: 'p2',
  houseId: 'h2',
  villageId: 'brod',
};

const man = (id: number, age = 30, extra: Partial<Person> = {}): Person => ({
  ...kin({ id, age, sex: 'male' }, SUMMER),
  ...extra,
});
const woman = (id: number): Person => kin({ id, age: 30, sex: 'female' }, SUMMER);
/** Muž rodu s plnou zkušeností. */
const knight = (id: number): Person =>
  man(id, 30, { line: true, arms: { combat: 100, bow: 100, riding: 0 } });

/** Lhota – vojvoda 1 a vesničané 2–4; Brod – vesničané 11 a 12. */
function villages(over: Record<string, VillageState> = {}): Record<string, VillageState> {
  return {
    lhota: village([man(1, 40), man(2), man(3), man(4)]),
    brod: village([man(11), man(12)]),
    ...over,
  };
}

function presence(
  journeyId: string,
  partyId: number,
  houseId: string,
  villageId: string,
  pos: Pos,
  members: number[],
): PartyPresence {
  return {
    journeyId,
    partyId,
    playerId: `p-${journeyId}`,
    houseId,
    villageId,
    engagedBy: null,
    groups: [{ cell: { ...HOME.cell }, pos, members }],
  };
}

function worldOf(
  presences: PartyPresence[],
  vs: Record<string, VillageState> = villages(),
  enemyHouses?: ReadonlySet<string>,
): CampaignWorld {
  return {
    clock,
    landscapeOf: () => MEADOW,
    villageAt: (id) => vs[id] ?? null,
    villageGone: (id) => !(id in vs),
    grids: new MarchGridMemo(),
    partiesOn: (cell) => presences.filter((p) => p.groups.some((g) => sameCell(g.cell, cell))),
    ...(enemyHouses ? { enemyHouses } : {}),
  };
}

function recruit(personId: number, extra: Partial<JourneyRecruit> = {}): JourneyRecruit {
  return {
    ref: { villageId: 'lhota', personId },
    lord: personId === 1,
    strength: 1,
    fight: 50,
    ...extra,
  };
}

/** Výprava `j1` lidí `ids` stojí doma (Lhota) – bez rozkazu. */
function journey(
  ids: number[] = [1, 2, 3],
  extra: Partial<Record<number, Partial<JourneyRecruit>>> = {},
): JourneyState {
  return newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: ids.map((id) => recruit(id, extra[id])),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
}

function attack(tick: number, seq: number, target: FightTarget, people?: number[]): JourneyIntent {
  return {
    tick,
    seq,
    byPlayer: 'p1',
    body: { kind: 'attack', target, ...(people ? { people } : {}) },
  };
}

/** Po taktu, dokud platí `going` (nejvýš `max` taktů); vrátí stav a všechny události. */
function stepWhile(
  state: JourneyState,
  intents: readonly JourneyIntent[],
  world: CampaignWorld,
  going: (s: JourneyState) => boolean,
  max = 4000,
): { state: JourneyState; events: JourneyStep['villageEvents']; attacks: CampaignAttack[] } {
  let current = state;
  const events: JourneyStep['villageEvents'] = [];
  const attacks: CampaignAttack[] = [];
  for (let i = 0; i < max && going(current) && !journeyFinished(current); i++) {
    const step = stepJourney(current, current.tick + 1, intents, world);
    expect(step.waiting).toBeNull();
    events.push(...step.villageEvents);
    attacks.push(...(step.attacks ?? []));
    current = step.state;
  }
  return { state: current, events, attacks };
}

const fightIds = (s: JourneyState): string[] =>
  (s.fights?.[0]?.battle.fighters ?? []).map((f) => f.id).sort();

describe('Útok skupiny výpravy', () => {
  it('attack pošle skupinu k cíli – goal je poloha hloučku cíle; v dohledu se otevře boj', () => {
    const w = worldOf([presence('j2', 7, 'h2', 'brod', FAR, [11, 12])]);
    const intents = [attack(LAUNCH + 1, 1, T)];
    const step = stepJourney(journey(), LAUNCH + 1, intents, w);
    const party = step.state.parties[0]!;
    expect(party.attack).toEqual(T);
    expect(party.arrivedTick).toBeNull();
    expect(step.state.groups.map((g) => g.goal)).toEqual([{ cell: HOME.cell, pos: FAR }]);
    expect(step.state.fights).toBeUndefined();
    const met = stepWhile(step.state, intents, w, (s) => s.fights === undefined);
    expect(met.state.fights).toHaveLength(1);
    // boj začal v dohledu (≈ 150 m), ne až u cíle
    const g = met.state.groups[0]!;
    expect(FAR.x - g.pos.x).toBeGreaterThan(100);
    expect(met.attacks).toEqual([{ defenderHouseId: 'h2', day: met.state.day }]);
  });

  it('cíl v dohledu otevře boj – útočníci a:<id osoby>, obránci d:<id osoby>, útok rodu cíle', () => {
    const w = worldOf([presence('j2', 7, 'h2', 'brod', NEAR, [11, 12])]);
    const step = stepJourney(journey(), LAUNCH + 1, [attack(LAUNCH + 1, 1, T)], w);
    const fight = step.state.fights?.[0];
    expect(fight).toMatchObject({
      target: T,
      cell: HOME.cell,
      parties: [0],
      openedTick: LAUNCH + 1,
    });
    expect(fightIds(step.state)).toEqual(['a:1', 'a:2', 'a:3', 'd:11', 'd:12']);
    expect(fight!.battle.groups.filter((g) => g.side === 'attack')).toMatchObject([
      { id: 0, order: 'attack-all' },
    ]);
    expect(step.attacks).toEqual([{ defenderHouseId: 'h2', day: step.state.day }]);
    // čekání neběží, každý útočník stojí ve vlastním hloučku na místě svého bojovníka
    expect(step.state.parties[0]!.attack).toEqual(T);
    expect(step.state.groups).toHaveLength(3);
    for (const m of step.state.members) {
      const f = fight!.battle.fighters.find((x) => x.id === `a:${m.ref.personId}`)!;
      expect(step.state.groups.find((g) => g.id === m.group)!.pos).toEqual(f.pos);
    }
  });

  it('cíl odešel z mapy – útok skončí, skupina stojí, po waitDays jde domů', () => {
    const presences = [presence('j2', 7, 'h2', 'brod', FAR, [11, 12])];
    const w = worldOf(presences);
    const first = stepJourney(journey(), LAUNCH + 1, [attack(LAUNCH + 1, 1, T)], w).state;
    presences.length = 0;
    const gone = stepJourney(first, LAUNCH + 2, [], w).state;
    expect(gone.parties[0]!.attack).toBeUndefined();
    expect(gone.parties[0]!.arrivedTick).toBe(LAUNCH + 2);
    expect(gone.groups.every((g) => g.arrived && g.goal === null)).toBe(true);
    expect(gone.fights).toBeUndefined();
    const waiting = stepJourney(gone, LAUNCH + 2 + WAIT, [], w).state;
    expect(waiting.parties[0]!.phase).toBe('out');
    // lhůta uplynula – skupina jde domů; ušla jen takt cesty, doma je hned a výprava skončí
    const home = stepJourney(waiting, LAUNCH + 3 + WAIT, [], w);
    expect(home.state.phase).toBe('done');
    expect(home.villageEvents.map((e) => e.body.kind)).toEqual(['away-ends']);
  });

  it('cíl bez lidí – žádný boj, útok skončí a skupina stojí', () => {
    for (const members of [[], [98, 99]]) {
      const w = worldOf([presence('j2', 7, 'h2', 'brod', NEAR, members)]);
      const step = stepJourney(journey(), LAUNCH + 1, [attack(LAUNCH + 1, 1, T)], w);
      expect(step.state.fights).toBeUndefined();
      expect(step.attacks).toBeUndefined();
      expect(step.state.parties[0]!.attack).toBeUndefined();
      expect(step.state.parties[0]!.arrivedTick).toBe(LAUNCH + 1);
    }
  });

  it('útočníci zlomení – skupina jde domů', () => {
    const strong = villages({ brod: village([11, 12, 13, 14, 15, 16].map(knight)) });
    const w = worldOf([presence('j2', 7, 'h2', 'brod', NEAR, [11, 12, 13, 14, 15, 16])], strong);
    const intents = [attack(LAUNCH + 1, 1, T)];
    const opened = stepJourney(journey([2, 3, 4]), LAUNCH + 1, intents, w).state;
    expect(opened.fights).toHaveLength(1);
    const end = stepWhile(opened, intents, w, (s) => s.fights !== undefined).state;
    expect(end.fights).toBeUndefined();
    expect(end.parties.length).toBeGreaterThan(0);
    for (const p of end.parties) {
      expect(p.phase).toBe('returning');
      expect(p.attack).toBeUndefined();
    }
  });

  it('vyhraný boj – další skupina rodu ve válce v dohledu, jinak stojí a čeká', () => {
    const vs = villages({
      lhota: village([1, 2, 3].map(knight)),
      brod: village([woman(11)]),
      ves3: village([woman(21)]),
    });
    const presences = [
      presence('j2', 7, 'h2', 'brod', NEAR, [11]),
      presence('j3', 9, 'h3', 'ves3', { x: 85, z: 45 }, [21]),
    ];
    const intents = [attack(LAUNCH + 1, 1, T)];
    const first = (s: JourneyState): boolean => s.fights?.[0]?.target.journeyId === 'j2';
    const atWar = stepWhile(journey(), intents, worldOf(presences, vs, new Set(['h3'])), (s) =>
      s.tick <= LAUNCH ? true : first(s),
    ).state;
    expect(atWar.parties[0]!.attack).toMatchObject({ journeyId: 'j3', partyId: 9, houseId: 'h3' });
    const won = stepWhile(journey(), intents, worldOf(presences, vs), (s) =>
      s.tick <= LAUNCH ? true : first(s),
    ).state;
    expect(won.fights).toBeUndefined();
    expect(won.parties[0]!.attack).toBeUndefined();
    expect(won.parties[0]!.arrivedTick).toBe(won.tick);
  });

  it('rozkaz Jdi člověku v boji – odejde z boje (fled), ostatní bojují', () => {
    const w = worldOf([presence('j2', 7, 'h2', 'brod', NEAR, [11, 12])]);
    const away: Pos = { x: -200, z: 5 };
    const intents: JourneyIntent[] = [
      attack(LAUNCH + 1, 1, T),
      {
        tick: LAUNCH + 2,
        seq: 2,
        byPlayer: 'p1',
        body: { kind: 'order', order: { kind: 'go', pos: away }, people: [3] },
      },
    ];
    const s = stepJourney(journey(), LAUNCH + 2, intents, w).state;
    const fight = s.fights![0]!;
    const state = (id: string): string => fight.battle.fighters.find((f) => f.id === id)!.state;
    expect(state('a:3')).toBe('fled');
    expect(state('a:1')).toBe('fight');
    expect(state('a:2')).toBe('fight');
    expect(fight.parties).toEqual([0]);
    const m3 = s.members.find((m) => m.ref.personId === 3)!;
    const g3 = s.groups.find((g) => g.id === m3.group)!;
    expect(g3.party).not.toBe(0);
    expect(g3.goal?.pos).toEqual(away);
    expect(s.parties.find((p) => p.id === g3.party)!.attack).toBeUndefined();
    expect(s.parties.find((p) => p.id === 0)!.attack).toEqual(T);
  });

  it('klik na člověka – útočníci v boji ho mají za cíl (chosen)', () => {
    const w = worldOf([presence('j2', 7, 'h2', 'brod', NEAR, [11, 12])]);
    const intents = [
      attack(LAUNCH + 1, 1, { ...T, personId: 12 }),
      attack(LAUNCH + 2, 2, { ...T, personId: 11 }, [1]),
    ];
    const fighter = (s: JourneyState, id: string): { chosen: string | null; controlled: boolean } =>
      s.fights![0]!.battle.fighters.find((f) => f.id === id)!;
    const opened = stepJourney(journey(), LAUNCH + 1, intents, w).state;
    for (const id of ['a:1', 'a:2', 'a:3']) {
      expect(fighter(opened, id)).toMatchObject({ chosen: 'd:12', controlled: true });
    }
    const clicked = stepJourney(opened, LAUNCH + 2, intents, w).state;
    expect(fighter(clicked, 'a:1').chosen).toBe('d:11');
    expect(fighter(clicked, 'a:2').chosen).toBe('d:12');
    // přidání do boje nedělí skupinu
    expect(clicked.parties).toHaveLength(1);
  });

  it('ztráta útočníka – fallen nebo wounded a journey-casualty by army jednou', () => {
    const strong = villages({ brod: village([11, 12, 13, 14, 15, 16].map(knight)) });
    const w = worldOf([presence('j2', 7, 'h2', 'brod', NEAR, [11, 12, 13, 14, 15, 16])], strong);
    const run = stepWhile(journey([2, 3, 4]), [attack(LAUNCH + 1, 1, T)], w, (s) =>
      s.tick <= LAUNCH ? true : s.fights !== undefined,
    );
    const casualties = run.events.flatMap((e) =>
      e.body.kind === 'journey-casualty' ? [e.body] : [],
    );
    expect(casualties.length).toBeGreaterThan(0);
    expect(new Set(casualties.map((c) => c.personId)).size).toBe(casualties.length);
    for (const c of casualties) {
      expect(c).toMatchObject({ journeyId: 'j1', by: 'army' });
      const m = run.state.members.find((x) => x.ref.personId === c.personId);
      if (c.outcome === 'dead') expect(m).toBeUndefined();
      else expect(m?.wounded).toBe(true);
    }
  });

  it('jezdec bojuje silou lineManStrength se svým koněm, vesničan silou vesničana', () => {
    const lord = man(1, 40, { line: true, arms: { combat: 40, bow: 20, riding: 80 } });
    const steed = { ...horse(50, 8, 'male', 30, SUMMER), riderId: 1 };
    const lhota = village([lord, man(2), man(3)], undefined, { pens: [horsePen(90, [steed])] });
    const w = worldOf([presence('j2', 7, 'h2', 'brod', NEAR, [11, 12])], villages({ lhota }));
    const start = journey([1, 2, 3], { 1: { horseId: 50 } });
    const rider = start.members[0]!;
    Object.assign(rider, { mounted: true, horse: 'ridden' });
    const s = stepJourney(start, LAUNCH + 1, [attack(LAUNCH + 1, 1, T)], w).state;
    const f = (id: string): { strength: number; mounted: boolean } =>
      s.fights![0]!.battle.fighters.find((x) => x.id === id)!;
    expect(f('a:1')).toMatchObject({ strength: lineManStrength(lord, steed), mounted: true });
    expect(f('a:1').strength).toBeGreaterThan(lineManStrength(lord, null));
    expect(f('a:2').strength).toBe(villagerStrength(false, villageHappiness(lhota)));
  });

  it('po 1 / 7 / 40 taktech přes JSON = vcelku', () => {
    const w = worldOf([presence('j2', 7, 'h2', 'brod', FAR, [11, 12])]);
    const intents = [attack(LAUNCH + 1, 1, T)];
    const to = LAUNCH + 700;
    const whole = stepJourney(journey(), to, intents, w);
    expect(whole.state.tick).toBe(to);
    expect(whole.attacks).toHaveLength(1);
    for (const chunk of [1, 7, 40]) {
      let current = journey();
      const events: JourneyStep['villageEvents'] = [];
      const attacks: CampaignAttack[] = [];
      while (current.tick < to && !journeyFinished(current)) {
        const step = stepJourney(current, Math.min(to, current.tick + chunk), intents, w);
        events.push(...step.villageEvents);
        attacks.push(...(step.attacks ?? []));
        current = JSON.parse(JSON.stringify(step.state)) as JourneyState;
      }
      expect(current).toEqual(whole.state);
      expect(events).toEqual(whole.villageEvents);
      expect(attacks).toEqual(whole.attacks);
    }
  });
});

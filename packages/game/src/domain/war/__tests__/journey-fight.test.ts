import { describe, expect, it } from 'vitest';
import { horse, horsePen } from '../../village/__tests__/horse-fixtures';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { villageHappiness } from '../../village/people/happiness';
import { sameCell } from '../../village/people/world-grid';
import type { Person, VillageState } from '../../village/types';
import type { CampaignAttack, CampaignWorld, FightCommand } from '../war-types';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import type {
  FightTarget,
  JourneyCommand,
  JourneyIntent,
  JourneyOrder,
  JourneyRecruit,
  JourneyState,
  JourneyStep,
  PartyPresence,
} from '../journey-types';
import { MarchGridMemo, marchGrid, type Pos } from '../march-grid';
import { partyDefenders } from '../patrol-fight';
import { OPEN_DIRECTION, type PatrolSettings } from '../patrol-types';
import { JOURNEY, WAR } from '../rules-war';
import { isArmed, yieldsNow } from '../yield';
import { lineManStrength, villagerStrength } from '../strength';
import { dayOfTick, hoursPerTick, msOfTick } from '../ticks';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './war-fixtures';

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
  man(id, 30, { line: true, hasBow: true, arms: { combat: 100, bow: 100, riding: 0 } });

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
    fight: null,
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

/** Příkaz výpravě `j1` v taktu `tick` (záměr hráče p1 – tak je doručí i aplikace). */
function command(tick: number, seq: number, body: JourneyCommand): JourneyIntent {
  return { tick, seq, byPlayer: 'p1', body };
}

/** Po taktu, dokud platí `going` (nejvýš `max` taktů); vrátí stav a všechny události. */
function stepWhile(
  state: JourneyState,
  intents: readonly JourneyIntent[],
  world: CampaignWorld,
  going: (s: JourneyState) => boolean,
  max = 4000,
): {
  state: JourneyState;
  events: JourneyStep['villageEvents'];
  attacks: CampaignAttack[];
  commands: FightCommand[];
} {
  let current = state;
  const events: JourneyStep['villageEvents'] = [];
  const attacks: CampaignAttack[] = [];
  const commands: FightCommand[] = [];
  for (let i = 0; i < max && going(current) && !journeyFinished(current); i++) {
    const step = stepJourney(current, current.tick + 1, intents, world);
    expect(step.waiting).toBeNull();
    events.push(...step.villageEvents);
    attacks.push(...(step.attacks ?? []));
    commands.push(...(step.journeyCommands ?? []));
    current = step.state;
  }
  return { state: current, events, attacks, commands };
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
    expect(met.attacks).toEqual([
      { defenderHouseId: 'h2', defenderVillageId: expect.any(String), day: met.state.day },
    ]);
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
    expect(step.attacks).toEqual([
      { defenderHouseId: 'h2', defenderVillageId: expect.any(String), day: step.state.day },
    ]);
    // čekání neběží, každý útočník stojí ve vlastním hloučku na místě svého bojovníka
    expect(step.state.parties[0]!.attack).toEqual(T);
    expect(step.state.groups).toHaveLength(3);
    for (const m of step.state.members) {
      const f = fight!.battle.fighters.find((x) => x.id === `a:${m.ref.personId}`)!;
      expect(step.state.groups.find((g) => g.id === m.group)!.pos).toEqual(f.pos);
    }
  });

  it('obránci jednoho hloučku začnou boj v šiku jako útočníci – pět v řadě po 2 m, ne v jednom bodě', () => {
    const vs = villages({ brod: village([11, 12, 13, 14, 15, 16].map((id) => man(id))) });
    const w = worldOf([presence('j2', 7, 'h2', 'brod', NEAR, [11, 12, 13, 14, 15, 16])], vs);
    const opened = stepJourney(journey(), LAUNCH + 1, [attack(LAUNCH + 1, 1, T)], w).state;
    const fight = opened.fights![0]!;
    // místo, kde obránce boj začal (`home` – boj se už o takt rozběhl, `pos` se pohnul)
    const start = (id: number): Pos => fight.battle.fighters.find((f) => f.id === `d:${id}`)!.home;
    const { perRow, gapM } = WAR.formation;
    // šik jako útočníci (`rankSpot`): řada kolem místa hloučku, další řada o 2 m dál
    [11, 12, 13, 14, 15, 16].forEach((id, k) => {
      expect(start(id)).toEqual({
        x: NEAR.x + ((k % perRow) - Math.floor(perRow / 2)) * gapM,
        z: NEAR.z + Math.floor(k / perRow) * gapM,
      });
    });
    // každý stojí jinde – ve scéně jde kliknout na konkrétního člověka
    const now = fight.battle.fighters.filter((f) => f.side === 'defend').map((f) => f.pos);
    expect(new Set(now.map((p) => `${p.x},${p.z}`)).size).toBe(6);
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

  it('napadený jezdec bojuje na koni silou jezdce (groups.md, bod 25), pěšák pěšky', () => {
    const rider = man(11, 30, { line: true, arms: { combat: 40, bow: 20, riding: 80 } });
    const steed = { ...horse(60, 8, 'male', 30, SUMMER), riderId: 11 };
    const brod = village([rider, man(12)], undefined, { pens: [horsePen(91, [steed])] });
    const target = presence('j2', 7, 'h2', 'brod', NEAR, [11, 12]);
    target.groups[0]!.riders = [{ personId: 11, horseId: 60 }];
    const w = worldOf([target], villages({ brod }));
    const s = stepJourney(journey(), LAUNCH + 1, [attack(LAUNCH + 1, 1, T)], w).state;
    const f = (id: string): { strength: number; mounted: boolean } =>
      s.fights![0]!.battle.fighters.find((x) => x.id === id)!;
    expect(f('d:11')).toMatchObject({ strength: lineManStrength(rider, steed), mounted: true });
    expect(f('d:11').strength).toBeGreaterThan(lineManStrength(rider, null));
    expect(f('d:12')).toMatchObject({
      strength: villagerStrength(false, villageHappiness(brod)),
      mounted: false,
    });
  });

  it('odzbrojený útočník bojuje jako neozbrojený a vzdá se, jakmile ho dostihne ozbrojený', () => {
    const w = worldOf([presence('j2', 7, 'h2', 'brod', NEAR, [11, 12])], villages());
    const start = journey([2, 3]);
    start.members[0]!.disarmed = true;
    const s = stepJourney(start, LAUNCH + 1, [attack(LAUNCH + 1, 1, T)], w).state;
    const fighters = s.fights![0]!.battle.fighters;
    const disarmed = fighters.find((x) => x.id === 'a:2')!;
    const other = fighters.find((x) => x.id === 'a:3')!;
    expect(isArmed(disarmed)).toBe(false);
    expect(disarmed.strength).toBe(WAR.strength.defenderOther);
    expect(isArmed(other)).toBe(true);
    const foe = { ...fighters.find((x) => x.side !== disarmed.side)!, armed: true as const };
    foe.pos = { ...disarmed.pos };
    expect(yieldsNow(disarmed, [disarmed, foe], WAR.combat.meleeM)).toBe(true);
    expect(yieldsNow(other, [other, foe], WAR.combat.meleeM)).toBe(false);
  });

  it('hlídka napadená vojskem (bez fakt o koních) bojuje dál pěšky', () => {
    const rider = man(11, 30, { line: true, arms: { combat: 40, bow: 20, riding: 80 } });
    const steed = { ...horse(60, 8, 'male', 30, SUMMER), riderId: 11 };
    const brod = village([rider], undefined, { pens: [horsePen(91, [steed])] });
    const grid = marchGrid(MEADOW.landscape, null, brod, { day: SUMMER });
    const [d] = partyDefenders(brod, [{ pos: NEAR, members: [11] }], SUMMER, grid);
    expect(d).toMatchObject({ personId: 11, strength: lineManStrength(rider, null) });
    expect(d!.mounted).toBeUndefined();
  });

  it('po 1 / 7 / 40 taktech přes JSON = vcelku', () => {
    const w = worldOf([presence('j2', 7, 'h2', 'brod', FAR, [11, 12])]);
    const intents = [attack(LAUNCH + 1, 1, T)];
    const to = LAUNCH + 700;
    const whole = stepJourney(journey(), to, intents, w);
    expect(whole.state.tick).toBe(to);
    expect(whole.attacks).toHaveLength(1);
    // cíl dostal engaged při otevření a ztráty s released na konci boje (Úloha A2)
    expect(whole.journeyCommands?.map((c) => c.body.kind)).toEqual([
      'engaged',
      'army-losses',
      'released',
    ]);
    for (const chunk of [1, 7, 40]) {
      let current = journey();
      const events: JourneyStep['villageEvents'] = [];
      const attacks: CampaignAttack[] = [];
      const commands: FightCommand[] = [];
      while (current.tick < to && !journeyFinished(current)) {
        const step = stepJourney(current, Math.min(to, current.tick + chunk), intents, w);
        events.push(...step.villageEvents);
        attacks.push(...(step.attacks ?? []));
        commands.push(...(step.journeyCommands ?? []));
        current = JSON.parse(JSON.stringify(step.state)) as JourneyState;
      }
      expect(current).toEqual(whole.state);
      expect(events).toEqual(whole.villageEvents);
      expect(attacks).toEqual(whole.attacks);
      expect(commands).toEqual(whole.journeyCommands);
    }
  });
});

// Obránce a druhá výprava (plán 2026-12-06-groups – Úloha A2, Rozhodnutí plánu 7, 9, 10): boj patří
// útočníkovi – napadená výprava dostane záměry `engaged` (stojí, rozkazy hráče neplatí),
// `army-losses` (ztráty obránců, zlom → domů) a `released` (pustí ji z místa, kde stáli).

/** Boj `j9` číslo 4, ve kterém skupina 0 výpravy `j1` stojí jako obránce. */
const BY = { journeyId: 'j9', fightId: 4 };
/** Místo, kde obránci stáli na konci boje. */
const AT: Pos = { x: 5, z: 120 };
const goTo = (tick: number, seq: number, pos: Pos): JourneyIntent =>
  command(tick, seq, { kind: 'order', order: { kind: 'go', pos } });
const distTo = (a: Pos, b: Pos): number => Math.hypot(a.x - b.x, a.z - b.z);

describe('Obránce v boji skupin', () => {
  it('engaged zastaví skupinu a zahodí rozkazy hráče; lhůta neběží', () => {
    const w = worldOf([presence('j2', 7, 'h2', 'brod', NEAR, [11, 12])]);
    const intents = [
      goTo(LAUNCH + 1, 1, FAR),
      command(LAUNCH + 5, 2, { kind: 'engaged', party: 0, by: BY }),
      goTo(LAUNCH + 8, 3, { x: -200, z: 5 }),
      command(LAUNCH + 9, 4, { kind: 'attack', target: T }),
      command(LAUNCH + 9, 5, { kind: 'order', order: { kind: 'home' }, people: [2] }),
    ];
    const engaged = stepJourney(journey(), LAUNCH + 5, intents, w).state;
    expect(engaged.parties).toHaveLength(1);
    expect(engaged.parties[0]).toMatchObject({
      engaged: BY,
      phase: 'out',
      arrivedTick: LAUNCH + 5,
    });
    expect(engaged.groups.every((g) => g.arrived && g.goal === null)).toBe(true);
    const later = stepJourney(engaged, LAUNCH + 10 + 2 * WAIT, intents, w).state;
    expect(later.parties).toHaveLength(1);
    expect(later.parties[0]).toMatchObject({ engaged: BY, phase: 'out' });
    expect(later.parties[0]!.attack).toBeUndefined();
    expect(later.fights).toBeUndefined();
    expect(later.groups.map((g) => g.pos)).toEqual(engaged.groups.map((g) => g.pos));
    expect(later.groups.every((g) => g.goal === null)).toBe(true);
  });

  it('released ji pustí a posune hloučky na at; released cizího boje nic', () => {
    const w = worldOf([]);
    const intents = [
      goTo(LAUNCH + 1, 1, FAR),
      command(LAUNCH + 5, 2, { kind: 'engaged', party: 0, by: BY }),
      command(LAUNCH + 7, 3, {
        kind: 'released',
        party: 0,
        by: { journeyId: 'j9', fightId: 5 },
        at: { cell: HOME.cell, pos: AT },
      }),
      command(LAUNCH + 8, 4, {
        kind: 'released',
        party: 0,
        by: BY,
        at: { cell: HOME.cell, pos: AT },
      }),
      goTo(LAUNCH + 9, 5, { x: -200, z: 5 }),
    ];
    const engaged = stepJourney(journey(), LAUNCH + 5, intents, w).state;
    const foreign = stepJourney(engaged, LAUNCH + 7, intents, w).state;
    expect(foreign.parties[0]!.engaged).toEqual(BY);
    expect(foreign.groups.map((g) => g.pos)).toEqual(engaged.groups.map((g) => g.pos));
    const released = stepJourney(foreign, LAUNCH + 8, intents, w).state;
    expect(released.parties[0]!.engaged).toBeUndefined();
    expect(released.parties[0]).toMatchObject({ phase: 'out', arrivedTick: LAUNCH + 8 });
    expect(released.groups.map((g) => g.pos)).toEqual([AT]);
    const ordered = stepJourney(released, LAUNCH + 9, intents, w).state;
    expect(ordered.groups[0]!.goal?.pos).toEqual({ x: -200, z: 5 });
  });

  it('army-losses a released – zlomení obránci jdou domů z místa konce boje', () => {
    const w = worldOf([]);
    const intents = [
      goTo(LAUNCH + 1, 1, FAR),
      command(LAUNCH + 5, 2, { kind: 'engaged', party: 0, by: BY }),
      command(LAUNCH + 8, 3, {
        kind: 'army-losses',
        party: 0,
        fallen: [3],
        wounded: [2],
        turnHome: true,
        by: BY,
      }),
      command(LAUNCH + 8, 4, {
        kind: 'released',
        party: 0,
        by: BY,
        at: { cell: HOME.cell, pos: AT },
      }),
    ];
    const step = stepJourney(journey(), LAUNCH + 8, intents, w);
    const party = step.state.parties[0]!;
    expect(party.engaged).toBeUndefined();
    expect(party.phase).toBe('returning');
    for (const g of step.state.groups) {
      expect(g.goal).toEqual({ cell: HOME.cell, pos: HOME.pos });
      // takt pohybu po propuštění – vyšli z místa konce boje
      expect(distTo(g.pos, AT)).toBeLessThan(10);
    }
    expect(step.state.members.find((m) => m.ref.personId === 3)?.status).toBe('fallen');
    expect(step.state.members.find((m) => m.ref.personId === 2)?.wounded).toBe(true);
    expect(step.villageEvents.map((e) => [e.ref, e.body])).toEqual([
      [
        'journey:j1:fight:j9:4:2',
        { kind: 'journey-casualty', journeyId: 'j1', personId: 2, outcome: 'wounded', by: 'army' },
      ],
      [
        'journey:j1:fight:j9:4:3',
        { kind: 'journey-casualty', journeyId: 'j1', personId: 3, outcome: 'dead', by: 'army' },
      ],
    ]);
  });

  it('ztráty doručené dvakrát – ves je použije jednou (stejný ref), domů jen poprvé', () => {
    const w = worldOf([]);
    const losses: JourneyCommand = {
      kind: 'army-losses',
      party: 0,
      fallen: [3],
      wounded: [2],
      turnHome: true,
      by: BY,
    };
    // skupina ušla kus cesty – po návratu domů by výprava skončila
    const intents = [
      goTo(LAUNCH + 1, 1, FAR),
      command(LAUNCH + 40, 2, { kind: 'engaged', party: 0, by: BY }),
      command(LAUNCH + 43, 3, losses),
      command(LAUNCH + 43, 4, { kind: 'released', party: 0, by: BY, at: null }),
      goTo(LAUNCH + 45, 5, FAR),
      command(LAUNCH + 47, 6, losses),
    ];
    const step = stepJourney(journey(), LAUNCH + 47, intents, w);
    const casualties = step.villageEvents.filter((e) => e.body.kind === 'journey-casualty');
    const refs = new Map<number, Set<string>>();
    for (const e of casualties) {
      const id = (e.body as { personId: number }).personId;
      refs.set(id, (refs.get(id) ?? new Set()).add(e.ref));
    }
    expect([...refs.keys()].sort()).toEqual([2, 3]);
    for (const set of refs.values()) expect(set.size).toBe(1);
    // podruhé už skupinu domů neposlaly – jde podle rozkazu
    expect(step.state.parties[0]!.phase).toBe('out');
    expect(step.state.groups[0]!.goal?.pos).toEqual(FAR);
  });

  it('cíl dostane engaged při otevření, na konci boje army-losses a released', () => {
    const scenarios = [
      {
        // útočníci vyhráli – zlomení obránci jdou domů
        vs: villages({ lhota: village([1, 2, 3].map(knight)), brod: village([woman(11)]) }),
        members: [11],
        turnHome: true,
      },
      {
        // útočníci zlomení – obránci stojí
        vs: villages({ brod: village([11, 12, 13, 14, 15, 16].map(knight)) }),
        members: [11, 12, 13, 14, 15, 16],
        turnHome: false,
      },
    ];
    for (const { vs, members, turnHome } of scenarios) {
      const w = worldOf([presence('j2', 7, 'h2', 'brod', NEAR, members)], vs);
      const run = stepWhile(journey(), [attack(LAUNCH + 1, 1, T)], w, (s) =>
        s.tick <= LAUNCH ? true : s.fights !== undefined,
      );
      expect(run.state.fights).toBeUndefined();
      const [engaged, losses, released, ...rest] = run.commands;
      expect(rest).toEqual([]);
      const by = {
        journeyId: 'j1',
        fightId: (engaged?.body as { by: { fightId: number } }).by.fightId,
      };
      expect(engaged).toEqual({
        journeyId: 'j2',
        tick: LAUNCH + 1,
        body: { kind: 'engaged', party: 7, by },
      });
      expect(losses).toMatchObject({
        journeyId: 'j2',
        body: { kind: 'army-losses', party: 7, turnHome, by },
      });
      expect(losses!.tick).toBeGreaterThan(LAUNCH + 1);
      const body = losses!.body as Extract<JourneyCommand, { kind: 'army-losses' }>;
      for (const id of [...body.fallen, ...body.wounded]) expect(members).toContain(id);
      expect(released).toMatchObject({
        journeyId: 'j2',
        tick: losses!.tick,
        body: { kind: 'released', party: 7, by },
      });
      const at = (released!.body as Extract<JourneyCommand, { kind: 'released' }>).at;
      if (at !== null) expect(at.cell).toEqual(HOME.cell);
      if (!turnHome) expect(at).not.toBeNull();
    }
  });

  it('engaged ukončí vlastní boj proti útočníkovi (withdrawn) a doručí cíli ztráty a released', () => {
    const w = worldOf([presence('j2', 7, 'h2', 'brod', NEAR, [11, 12])]);
    const back = { journeyId: 'j2', fightId: 1 };
    const intents = [
      attack(LAUNCH + 1, 1, T),
      command(LAUNCH + 3, 2, { kind: 'engaged', party: 0, by: back }),
    ];
    const opened = stepJourney(journey(), LAUNCH + 2, intents, w);
    expect(opened.state.fights).toHaveLength(1);
    const own = opened.state.fights![0]!.id;
    const step = stepJourney(opened.state, LAUNCH + 3, intents, w);
    expect(step.state.fights).toBeUndefined();
    expect(step.state.parties).toHaveLength(1);
    expect(step.state.parties[0]!.engaged).toEqual(back);
    expect(step.state.parties[0]!.attack).toBeUndefined();
    expect(step.journeyCommands?.map((c) => [c.journeyId, c.tick, c.body.kind])).toEqual([
      ['j2', LAUNCH + 3, 'army-losses'],
      ['j2', LAUNCH + 3, 'released'],
    ]);
    expect(step.journeyCommands?.[0]?.body).toMatchObject({
      turnHome: false,
      by: { journeyId: 'j1', fightId: own },
    });
  });

  it('výprava útočníka skončí v boji (domovská ves zanikla) – cíl dostane ztráty a released', () => {
    const vs = villages();
    const w = worldOf([presence('j2', 7, 'h2', 'brod', NEAR, [11, 12])], vs);
    const intents = [attack(LAUNCH + 1, 1, T)];
    const opened = JSON.parse(
      JSON.stringify(stepJourney(journey(), LAUNCH + 1, intents, w).state),
    ) as JourneyState;
    expect(opened.fights).toHaveLength(1);
    // poslední takt dne – další takt začne den, kdy Lhota už není
    let last = opened.tick;
    while (dayOfTick(last + 1, clock) === opened.day) last++;
    opened.tick = last;
    delete vs.lhota;
    const step = stepJourney(opened, last + 1, intents, w);
    expect(step.state.phase).toBe('done');
    expect(step.state.fights).toBeUndefined();
    expect(step.journeyCommands?.map((c) => [c.journeyId, c.tick, c.body.kind])).toEqual([
      ['j2', last + 1, 'army-losses'],
      ['j2', last + 1, 'released'],
    ]);
    expect(step.journeyCommands?.[0]?.body).toMatchObject({ turnHome: false });
  });
});

describe('Ves reaguje na útok skupiny (groups.md – bod 9, Rozhodnutí plánu 13)', () => {
  it('otevření boje – hráč cíle dostane party-attacked jednou; přidání do boje nic', () => {
    const w = worldOf([presence('j2', 7, 'h2', 'brod', NEAR, [11, 12])]);
    const intents: JourneyIntent[] = [
      attack(LAUNCH + 1, 1, T),
      command(LAUNCH + 2, 2, { kind: 'order', order: { kind: 'go', pos: HOME.pos }, people: [3] }),
      attack(LAUNCH + 3, 3, T, [3]),
    ];
    const step = stepJourney(journey(), LAUNCH + 12, intents, w);
    expect(step.state.fights?.[0]?.parties).toHaveLength(2);
    const attacked = step.notices.filter((n) => n.kind === 'party-attacked');
    expect(attacked).toMatchObject([
      { playerId: 'p2', payload: { villageId: 'brod', houseId: 'h1' }, gameDay: step.state.day },
    ]);
  });
});

/** Stráž – hlídání s blokováním cesty dovnitř (patrols.md – Pravidla 2). */
const GUARD: PatrolSettings = {
  inward: { blocked: true, feeCoins: 0, ownPass: true },
  outward: OPEN_DIRECTION,
};

describe('Stráž za války (groups.md, bod 20)', () => {
  const at = (dx: number): Pos => ({ x: HOME.pos.x + dx, z: HOME.pos.z });
  const guard = command(LAUNCH + 1, 1, { kind: 'patrol', settings: GUARD });
  const enemy = (dx: number, vs = villages()): CampaignWorld =>
    worldOf([presence('j2', 7, 'h2', 'brod', at(dx), [11, 12])], vs, new Set(['h2']));

  it('nepřítel blíž než 30 m – Stráž sama zaútočí; ve 40 m, v míru ani bez Stráže ne', () => {
    const near = stepJourney(journey(), LAUNCH + 1, [guard], enemy(25));
    expect(near.state.fights).toHaveLength(1);
    expect(near.state.parties[0]!.attack).toMatchObject({
      kind: 'party',
      journeyId: 'j2',
      partyId: 7,
      houseId: 'h2',
      villageId: 'brod',
    });
    expect(near.state.parties[0]!.patrol).toEqual(GUARD);
    // střelci Stráže stojí, kde je šik postavil (archery.md – Pravidla 3), muži bez luku ne
    const vs = villages({ lhota: village([1, 2, 3].map(knight)) });
    const mixed = stepJourney(journey(), LAUNCH + 1, [guard], enemy(25, vs));
    const men = mixed.state.fights![0]!.battle.fighters.filter((f) => f.side === 'attack');
    expect(men.some((f) => f.line)).toBe(true);
    for (const f of men) expect(f.standAt).toEqual(f.line ? f.home : undefined);
    expect(near.attacks).toEqual([
      { defenderHouseId: 'h2', defenderVillageId: expect.any(String), day: near.state.day },
    ]);
    expect(near.notices.filter((n) => n.kind === 'party-attacked')).toHaveLength(1);
    const far = stepJourney(journey(), LAUNCH + 1, [guard], enemy(40));
    expect(far.state.fights).toBeUndefined();
    expect(far.state.parties[0]!.attack).toBeUndefined();
    const peace = worldOf([presence('j2', 7, 'h2', 'brod', at(25), [11, 12])]);
    expect(stepJourney(journey(), LAUNCH + 1, [guard], peace).state.fights).toBeUndefined();
    expect(stepJourney(journey(), LAUNCH + 1, [], enemy(25)).state.fights).toBeUndefined();
  });

  it('nepřítel v boji s jinou výpravou – Stráž zaútočí a přidá se k boji (groups.md, bod 30)', () => {
    const seat = { journeyId: 'j3', fightId: 1, side: 'defend' as const };
    const busy = { ...presence('j2', 7, 'h2', 'brod', at(25), [11, 12]), fight: seat };
    const w = worldOf([busy], villages(), new Set(['h2']));
    const step = stepJourney(journey(), LAUNCH + 1, [guard], w);
    expect(step.state.fights).toBeUndefined();
    expect(step.state.parties[0]!.attack).toMatchObject({ journeyId: 'j2', partyId: 7 });
    expect(step.state.parties[0]!.joining).toEqual({ ...seat, side: 'attack' });
    expect(step.attacks).toEqual([
      { defenderHouseId: 'h2', defenderVillageId: expect.any(String), day: step.state.day },
    ]);
  });

  it('po vyhraném boji jde Stráž zpět na místo a hlídá dál', () => {
    const vs = villages({ lhota: village([1, 2, 3].map(knight)), brod: village([woman(11)]) });
    const presences = [presence('j2', 7, 'h2', 'brod', at(25), [11])];
    const w = worldOf(presences, vs, new Set(['h2']));
    const opened = stepJourney(journey(), LAUNCH + 1, [guard], w).state;
    expect(opened.fights).toHaveLength(1);
    const won = stepWhile(opened, [guard], w, (s) => s.fights !== undefined).state;
    expect(won.fights).toBeUndefined();
    const party = won.parties[0]!;
    expect(party.attack).toBeUndefined();
    expect(party.patrol).toEqual(GUARD);
    expect(party.phase).toBe('out');
    // poražená skupina odešla – Stráž dojde na své místo a stojí tam
    presences.length = 0;
    const back = stepWhile(won, [guard], w, (s) => s.parties[0]!.arrivedTick === null).state;
    const own = back.groups.filter((g) => g.party === 0);
    expect(own.length).toBeGreaterThan(0);
    for (const g of own) expect(g.pos).toEqual(HOME.pos);
    expect(back.parties[0]!.patrol).toEqual(GUARD);
    expect(back.parties[0]!.guardAt).toBeUndefined();
  });

  it('Stráž zlomená v boji jde domů a hlídání končí', () => {
    const vs = villages({ brod: village([11, 12, 13, 14, 15, 16].map(knight)) });
    const w = worldOf(
      [presence('j2', 7, 'h2', 'brod', at(25), [11, 12, 13, 14, 15, 16])],
      vs,
      new Set(['h2']),
    );
    const opened = stepJourney(journey([2, 3, 4]), LAUNCH + 1, [guard], w).state;
    expect(opened.fights).toHaveLength(1);
    const end = stepWhile(opened, [guard], w, (s) => s.fights !== undefined).state;
    for (const p of end.parties) {
      expect(p.phase).toBe('returning');
      expect(p.patrol).toBeUndefined();
      expect(p.guardAt).toBeUndefined();
    }
  });
});

describe('Víc útočníků v jednom boji (groups.md, bod 30)', () => {
  /** Boj 3 výpravy j5 – skupina 7 výpravy j2 je v něm obránce, skupina 2 výpravy j5 útočník. */
  const DEFEND = { journeyId: 'j5', fightId: 3, side: 'defend' as const };
  const ATTACK = { ...DEFEND, side: 'attack' as const };
  const busy = (): PartyPresence => ({
    ...presence('j2', 7, 'h2', 'brod', NEAR, [11, 12]),
    fight: DEFEND,
  });
  const attacker = (house: string): PartyPresence => ({
    ...presence('j5', 2, house, 'ves5', NEAR, [31]),
    fight: ATTACK,
  });

  it('útok na skupinu, která už bojuje – přidá se k útočníkům, válka a upozornění za nový rod', () => {
    for (const [house, notified] of [
      ['h5', true],
      ['h1', false],
    ] as const) {
      const w = worldOf([busy(), attacker(house)]);
      const intents = [attack(LAUNCH + 1, 1, T)];
      const step = stepJourney(journey(), LAUNCH + 1, intents, w);
      const party = step.state.parties[0]!;
      expect(step.state.fights).toBeUndefined();
      expect(party.attack).toEqual(T);
      expect(party.joining).toEqual(ATTACK);
      expect(step.state.groups.every((g) => g.arrived && g.goal === null)).toBe(true);
      expect(step.attacks).toEqual([
        { defenderHouseId: 'h2', defenderVillageId: expect.any(String), day: step.state.day },
      ]);
      expect(step.journeyCommands).toBeUndefined();
      const notices = step.notices.filter((n) => n.kind === 'party-attacked');
      expect(notices).toEqual(
        notified
          ? [
              expect.objectContaining({
                playerId: 'p2',
                payload: { villageId: 'brod', houseId: 'h1' },
              }),
            ]
          : [],
      );
      // čeká, až ho boj přijme – další takty nic znovu nehlásí
      const next = stepJourney(step.state, LAUNCH + 3, intents, w);
      expect(next.attacks).toBeUndefined();
      expect(next.notices.filter((n) => n.kind === 'party-attacked')).toEqual([]);
      expect(next.state.parties[0]!.joining).toEqual(ATTACK);
      expect(next.state.groups.every((g) => g.arrived && g.goal === null)).toBe(true);
    }
  });

  it('útok na útočníka – třetí výprava se přidá na stranu napadených', () => {
    const t5: FightTarget = {
      kind: 'party',
      journeyId: 'j5',
      partyId: 2,
      playerId: 'p5',
      houseId: 'h5',
      villageId: 'ves5',
    };
    const w = worldOf([busy(), attacker('h5')]);
    const step = stepJourney(journey(), LAUNCH + 1, [attack(LAUNCH + 1, 1, t5)], w);
    expect(step.state.fights).toBeUndefined();
    expect(step.state.parties[0]!.joining).toEqual(DEFEND);
    expect(step.attacks).toEqual([
      { defenderHouseId: 'h5', defenderVillageId: expect.any(String), day: step.state.day },
    ]);
    expect(step.notices.filter((n) => n.kind === 'party-attacked')).toEqual([
      expect.objectContaining({ playerId: 'p5', payload: { villageId: 'ves5', houseId: 'h1' } }),
    ]);
  });

  it('host dostane engaged se stranou – stojí, útok a čekání na přijetí zmizí; released ho pustí', () => {
    const w = worldOf([busy(), attacker('h5')]);
    const by = { journeyId: 'j5', fightId: 3 };
    const intents = [
      attack(LAUNCH + 1, 1, T),
      command(LAUNCH + 2, 2, { kind: 'engaged', party: 0, by, side: 'attack' }),
      command(LAUNCH + 3, 3, { kind: 'released', party: 0, by, at: null }),
    ];
    const held = stepJourney(journey(), LAUNCH + 2, intents, w).state;
    const party = held.parties[0]!;
    expect(party.engaged).toEqual({ ...by, side: 'attack' });
    expect(party.attack).toBeUndefined();
    expect(party.joining).toBeUndefined();
    const free = stepJourney(held, LAUNCH + 3, intents, w).state.parties[0]!;
    expect(free.engaged).toBeUndefined();
    expect(free.attack).toBeUndefined();
    expect(free.arrivedTick).toBe(LAUNCH + 3);
  });

  it('dva útočníci z různých výprav i host napadených – přidání uprostřed boje, ztráty každému', () => {
    for (const side of ['attack', 'defend'] as const) {
      const vs = villages({
        lhota: village([1, 2, 3].map(knight)),
        brod: village([11, 12, 13, 14].map(knight)),
        kamen: village([man(21), man(22)]),
      });
      const presences = [presence('j2', 7, 'h2', 'brod', NEAR, [11, 12, 13, 14])];
      const w = worldOf(presences, vs);
      const intents = [attack(LAUNCH + 1, 1, T)];
      const opened = stepJourney(journey(), LAUNCH + 3, intents, w).state;
      const fight = opened.fights![0]!;
      expect(fight.battle.outcome).toBe('ongoing');
      const by = { journeyId: 'j1', fightId: fight.id };
      presences.push({
        ...presence('j3', 4, 'h3', 'kamen', NEAR, [21, 22]),
        joining: { ...by, side },
      });
      const joined = stepJourney(opened, LAUNCH + 4, intents, w);
      const f = joined.state.fights![0]!;
      const group = f.guests?.[0]?.group;
      expect(f.guests).toEqual([
        {
          journeyId: 'j3',
          partyId: 4,
          playerId: 'p-j3',
          houseId: 'h3',
          villageId: 'kamen',
          side,
          group,
        },
      ]);
      const guests = f.battle.fighters.filter((x) => x.id.startsWith('j:j3:'));
      expect(guests.map((x) => [x.id, x.side, x.group])).toEqual([
        ['j:j3:21', side, group],
        ['j:j3:22', side, group],
      ]);
      expect(f.battle.groups.filter((g) => g.side === side && g.id === group)).toHaveLength(1);
      // vlastní útočníci boje zůstali – host je nevyhodí (`dropStrays`)
      expect(f.battle.fighters.filter((x) => x.id.startsWith('a:'))).toHaveLength(3);
      expect(guests.every((x) => x.state === 'fight')).toBe(true);
      expect(joined.journeyCommands).toEqual([
        {
          journeyId: 'j3',
          tick: LAUNCH + 4,
          body: { kind: 'engaged', party: 4, by, ...(side === 'attack' ? { side } : {}) },
        },
      ]);
      // přijatý host se podruhé nepřidá
      const again = stepJourney(joined.state, LAUNCH + 5, intents, w).state;
      expect(again.fights?.[0]?.guests ?? f.guests).toHaveLength(1);
      // konec boje – ztráty a propuštění cíli i hostovi, domů jde poražená strana
      const run = stepWhile(joined.state, intents, w, (s) => s.fights !== undefined);
      expect(run.state.fights).toBeUndefined();
      expect(run.commands.map((c) => [c.journeyId, c.body.kind])).toEqual([
        ['j2', 'army-losses'],
        ['j2', 'released'],
        ['j3', 'army-losses'],
        ['j3', 'released'],
      ]);
      const [lost, , guestLost, guestFree] = run.commands.map(
        (c) => c.body as Extract<JourneyCommand, { kind: 'army-losses' }>,
      );
      expect(guestLost).toMatchObject({ party: 4, by });
      expect(guestFree).toMatchObject({ kind: 'released', party: 4, by });
      for (const id of [...guestLost!.fallen, ...guestLost!.wounded])
        expect([21, 22]).toContain(id);
      for (const id of [...lost!.fallen, ...lost!.wounded]) expect([11, 12, 13, 14]).toContain(id);
      expect(guestLost!.turnHome).toBe(side === 'defend' ? lost!.turnHome : !lost!.turnHome);
    }
  });

  it('host s jezdcem – na straně útoku i obrany bojuje na koni silou jezdce (bod 25)', () => {
    for (const side of ['attack', 'defend'] as const) {
      const rider = man(21, 30, { line: true, arms: { combat: 60, bow: 20, riding: 80 } });
      const steed = { ...horse(70, 8, 'male', 30, SUMMER), riderId: 21 };
      const kamen = village([rider, man(22)], undefined, { pens: [horsePen(92, [steed])] });
      const vs = villages({
        lhota: village([1, 2, 3].map(knight)),
        brod: village([11, 12, 13, 14].map(knight)),
        kamen,
      });
      const presences = [presence('j2', 7, 'h2', 'brod', NEAR, [11, 12, 13, 14])];
      const w = worldOf(presences, vs);
      const intents = [attack(LAUNCH + 1, 1, T)];
      const opened = stepJourney(journey(), LAUNCH + 3, intents, w).state;
      const fight = opened.fights![0]!;
      expect(fight.battle.outcome).toBe('ongoing');
      const guest = presence('j3', 4, 'h3', 'kamen', NEAR, [21, 22]);
      guest.groups[0]!.riders = [{ personId: 21, horseId: 70 }];
      presences.push({ ...guest, joining: { journeyId: 'j1', fightId: fight.id, side } });
      const f = stepJourney(opened, LAUNCH + 4, intents, w).state.fights![0]!;
      const of = (id: string): { side: string; strength: number; mounted: boolean } =>
        f.battle.fighters.find((x) => x.id === id)!;
      expect(of('j:j3:21')).toMatchObject({
        side,
        strength: lineManStrength(rider, steed),
        mounted: true,
      });
      expect(of('j:j3:22')).toMatchObject({
        side,
        strength: villagerStrength(false, villageHappiness(kamen)),
        mounted: false,
      });
    }
  });
});

// Obránce řídí své lidi v boji (groups.md, bod 7 – Martin 7. 12. 2026: „Obránce by měl řídit svoje
// lidi v boji stejně jako útočník a stejně jako je tomu v klasických realtimových strategiích, třeba
// v 0AD.“; plán 2026-12-06-groups – Úloha B6): hráč napadené skupiny i hosta dává svým lidem v boji
// výpravy útočníka záměr `defend` – Útok na člověka, nebo Jdi / Domů / Přes okraj (z boje odejdou
// hned jako útočníci a jejich výprava dostane propuštění jen jich). Cizí lidé se zahodí.
describe('Obránce řídí své lidi v boji (groups.md, bod 7)', () => {
  const vs = (): Record<string, VillageState> =>
    villages({
      lhota: village([1, 2, 3].map(knight)),
      brod: village([11, 12, 13, 14].map(knight)),
      kamen: village([man(21), man(22)]),
    });
  const target = (): PartyPresence => presence('j2', 7, 'h2', 'brod', NEAR, [11, 12, 13, 14]);
  const open = [attack(LAUNCH + 1, 1, T)];
  const fightId = stepJourney(journey(), LAUNCH + 1, open, worldOf([target()], vs())).state
    .fights![0]!.id;
  const by = { journeyId: 'j1', fightId };
  const defend = (
    tick: number,
    seq: number,
    people: number[],
    order: Extract<JourneyCommand, { kind: 'defend' }>['order'],
    over: { byPlayer?: string; journeyId?: string; fightId?: number } = {},
  ): JourneyIntent => ({
    tick,
    seq,
    byPlayer: over.byPlayer ?? 'p2',
    body: {
      kind: 'defend',
      fightId: over.fightId ?? fightId,
      journeyId: over.journeyId ?? 'j2',
      people,
      order,
    },
  });
  const fighter = (s: JourneyState, id: string) =>
    s.fights![0]!.battle.fighters.find((f) => f.id === id)!;
  const RETREAT: Pos = { x: 165, z: 5 };

  it('Útok – obránce dostane za cíl útočníka jako útočník klikem; vlastní strana ani neznámý nic', () => {
    const intents = [
      ...open,
      defend(LAUNCH + 2, 2, [11, 12], { kind: 'attack', journeyId: 'j1', personId: 2 }),
      defend(LAUNCH + 2, 3, [13], { kind: 'attack', journeyId: 'j2', personId: 14 }),
      defend(LAUNCH + 2, 4, [14], { kind: 'attack', journeyId: 'j1', personId: 9 }),
    ];
    const step = stepJourney(journey(), LAUNCH + 2, intents, worldOf([target()], vs()));
    const s = step.state;
    expect(fighter(s, 'd:11')).toMatchObject({ controlled: true, chosen: 'a:2' });
    expect(fighter(s, 'd:12')).toMatchObject({ controlled: true, chosen: 'a:2' });
    expect(fighter(s, 'd:13')).toMatchObject({ controlled: false, chosen: null });
    expect(fighter(s, 'd:14')).toMatchObject({ controlled: false, chosen: null });
    expect(step.journeyCommands?.filter((c) => c.body.kind === 'released') ?? []).toEqual([]);
  });

  it('Jdi sem – obránce z boje hned odejde (fled), jeho výprava dostane propuštění jen jeho s rozkazem', () => {
    const intents = [...open, defend(LAUNCH + 2, 2, [11], { kind: 'go', pos: RETREAT })];
    const w = worldOf([target()], vs());
    const before = stepJourney(journey(), LAUNCH + 1, intents, w).state;
    const at = { ...fighter(before, 'd:11').pos };
    const step = stepJourney(before, LAUNCH + 2, intents, w);
    expect(fighter(step.state, 'd:11').state).toBe('fled');
    expect(fighter(step.state, 'd:12').state).toBe('fight');
    expect(step.journeyCommands).toEqual([
      {
        journeyId: 'j2',
        tick: LAUNCH + 2,
        body: {
          kind: 'released',
          party: 7,
          by,
          at: { cell: HOME.cell, pos: at },
          left: { people: [11], order: { kind: 'go', pos: RETREAT } },
        },
      },
    ]);
    // boj běží dál – na konci propuštění zbytku skupiny jako dřív
    const run = stepWhile(step.state, intents, w, (x) => x.fights !== undefined);
    const last = run.commands.filter((c) => c.body.kind === 'released').at(-1)!;
    expect(last.body).toMatchObject({ kind: 'released', party: 7, by });
    expect((last.body as { left?: unknown }).left).toBeUndefined();
  });

  it('rozkaz, který boj nestihl přijmout, provedou lidé po jeho konci – i doručený až po propuštění', () => {
    const order = (tick: number, seq: number, people: number[], to: JourneyOrder): JourneyIntent =>
      command(tick, seq, { kind: 'order', order: to, people, fight: BY });
    const start = [
      goTo(LAUNCH + 1, 1, FAR),
      command(LAUNCH + 5, 2, { kind: 'engaged', party: 0, by: BY }),
    ];
    const free = (tick: number, seq: number): JourneyIntent =>
      command(tick, seq, { kind: 'released', party: 0, by: BY, at: null });
    const goal = (s: JourneyState, id: number) =>
      s.groups.find((g) => g.id === s.members.find((m) => m.ref.personId === id)!.group)!.goal?.pos;

    // za boje stojí dál; po konci boje jde podle posledního rozkazu každého z nich
    const held = [
      ...start,
      order(LAUNCH + 8, 3, [2, 3], { kind: 'home' }),
      order(LAUNCH + 9, 4, [3], { kind: 'go', pos: { x: 5, z: 300 } }),
      free(LAUNCH + 12, 5),
    ];
    const during = stepJourney(journey(), LAUNCH + 10, held, worldOf([])).state;
    expect(during.parties).toHaveLength(1);
    expect(during.parties[0]!.phase).toBe('out');
    const after = stepJourney(during, LAUNCH + 12, held, worldOf([])).state;
    expect(goal(after, 2)).toEqual(HOME.pos);
    expect(goal(after, 3)).toEqual({ x: 5, z: 300 });
    expect(after.parties.every((p) => p.engaged === undefined)).toBe(true);

    // Útok na ves zadaný za boje – cíl dostanou po jeho konci
    const raid = {
      ...HOME,
      kind: 'village' as const,
      villageId: 'brod',
      houseId: 'h2',
      pos: FAR,
    };
    const aimed = stepJourney(
      journey(),
      LAUNCH + 12,
      [
        ...start,
        command(LAUNCH + 8, 3, { kind: 'attack', target: raid, people: [2, 3], fight: BY }),
        free(LAUNCH + 12, 4),
      ],
      { ...worldOf([]), landscapeOf: () => ({ ...MEADOW, villageIds: ['brod'] }) },
    ).state;
    expect(aimed.parties.some((p) => p.attack?.kind === 'village')).toBe(true);

    // propuštění přišlo dřív než rozkaz – platí hned
    const late = [...start, free(LAUNCH + 8, 3), order(LAUNCH + 9, 4, [2, 3], { kind: 'home' })];
    const s = stepJourney(journey(), LAUNCH + 9, late, worldOf([])).state;
    expect(goal(s, 2)).toEqual(HOME.pos);
    expect(goal(s, 3)).toEqual(HOME.pos);
  });

  it('propuštění jen některých – Domů jdou hned domů z místa odchodu, ostatní v boji dál', () => {
    const intents = [
      goTo(LAUNCH + 1, 1, FAR),
      command(LAUNCH + 5, 2, { kind: 'engaged', party: 0, by: BY }),
      command(LAUNCH + 8, 3, {
        kind: 'released',
        party: 0,
        by: BY,
        at: { cell: HOME.cell, pos: AT },
        left: { people: [2], order: { kind: 'home' } },
      }),
      command(LAUNCH + 9, 4, {
        kind: 'released',
        party: 0,
        by: BY,
        at: { cell: HOME.cell, pos: AT },
        left: { people: [3], order: { kind: 'go', pos: { x: 5, z: 300 } } },
      }),
    ];
    const s = stepJourney(journey(), LAUNCH + 9, intents, worldOf([])).state;
    const partyOf = (id: number): JourneyState['parties'][number] => {
      const m = s.members.find((x) => x.ref.personId === id)!;
      const g = s.groups.find((x) => x.id === m.group)!;
      return s.parties.find((p) => p.id === g.party)!;
    };
    const groupOf = (id: number) =>
      s.groups.find((g) => g.id === s.members.find((x) => x.ref.personId === id)!.group)!;
    expect(partyOf(2)).toMatchObject({ phase: 'returning' });
    expect(partyOf(2).engaged).toBeUndefined();
    expect(distTo(groupOf(2).pos, AT)).toBeLessThan(10);
    expect(partyOf(3).engaged).toBeUndefined();
    expect(groupOf(3).goal?.pos).toEqual({ x: 5, z: 300 });
    expect(partyOf(1)).toMatchObject({ engaged: BY, phase: 'out' });
    // poslední z boje – celá skupina, `engaged` zmizí
    const all = stepJourney(
      s,
      LAUNCH + 10,
      [
        ...intents,
        command(LAUNCH + 10, 5, {
          kind: 'released',
          party: 0,
          by: BY,
          at: { cell: HOME.cell, pos: AT },
          left: { people: [1], order: { kind: 'home' } },
        }),
      ],
      worldOf([]),
    ).state;
    expect(all.parties.every((p) => p.engaged === undefined)).toBe(true);
  });

  it('cizí defend se zahodí – jiný hráč, majitel boje, výprava mimo boj, lidé útočníka, neznámý boj', () => {
    const w = worldOf([target()], vs());
    const base = stepJourney(journey(), LAUNCH + 3, open, w);
    const foreign = [
      ...open,
      defend(LAUNCH + 2, 2, [11], { kind: 'home' }, { byPlayer: 'p3' }),
      defend(LAUNCH + 2, 3, [11], { kind: 'home' }, { byPlayer: 'p1' }),
      defend(LAUNCH + 2, 4, [11], { kind: 'home' }, { journeyId: 'j7' }),
      defend(LAUNCH + 2, 5, [1, 2], { kind: 'home' }),
      defend(LAUNCH + 2, 6, [11], { kind: 'home' }, { fightId: fightId + 5 }),
      // rozkaz výpravy od cizího hráče platí jen jako defend
      {
        tick: LAUNCH + 2,
        seq: 7,
        byPlayer: 'p2',
        body: { kind: 'order', order: { kind: 'home' } },
      },
    ] as JourneyIntent[];
    const step = stepJourney(journey(), LAUNCH + 3, foreign, w);
    expect(step.state).toEqual(base.state);
    expect(step.journeyCommands).toEqual(base.journeyCommands);
  });

  it('host řídí své lidi – Útok i Domů na straně útoku i obrany; hráč cíle lidi hosta neřídí', () => {
    for (const side of ['attack', 'defend'] as const) {
      const presences = [target()];
      const w = worldOf(presences, vs());
      const opened = stepJourney(journey(), LAUNCH + 3, open, w).state;
      presences.push({
        ...presence('j3', 4, 'h3', 'kamen', NEAR, [21, 22]),
        joining: { journeyId: 'j1', fightId, side },
      });
      const foe =
        side === 'attack' ? { journeyId: 'j2', personId: 12 } : { journeyId: 'j1', personId: 1 };
      const host = { byPlayer: 'p-j3', journeyId: 'j3' };
      const intents = [
        ...open,
        defend(LAUNCH + 5, 2, [21], { kind: 'attack', ...foe }, host),
        defend(LAUNCH + 5, 3, [22], { kind: 'home' }, host),
        defend(LAUNCH + 5, 4, [21], { kind: 'home' }, { journeyId: 'j3' }),
      ];
      const step = stepJourney(opened, LAUNCH + 5, intents, w);
      expect(fighter(step.state, 'j:j3:21')).toMatchObject({
        controlled: true,
        chosen: side === 'attack' ? 'd:12' : 'a:1',
      });
      expect(fighter(step.state, 'j:j3:22').state).toBe('fled');
      const released = step.journeyCommands?.filter((c) => c.body.kind === 'released');
      expect(released).toMatchObject([
        {
          journeyId: 'j3',
          body: { party: 4, by, left: { people: [22], order: { kind: 'home' } } },
        },
      ]);
    }
  });

  it('Útok – na člověka druhé strany ho napadne, na skupinu druhé strany bez člověka bojuje dál, na vlastní výpravu nic', () => {
    const w = worldOf([target()], vs());
    const opened = stepJourney(journey(), LAUNCH + 1, open, w).state;
    const foe: FightTarget = {
      kind: 'party',
      journeyId: 'j1',
      partyId: opened.fights![0]!.parties[0]!,
      playerId: 'p1',
      houseId: 'h1',
      villageId: 'lhota',
    };
    const intents = [
      ...open,
      defend(LAUNCH + 2, 2, [11], { kind: 'assault', target: { ...foe, personId: 2 } }),
      defend(LAUNCH + 2, 3, [12], { kind: 'assault', target: foe }),
      defend(LAUNCH + 2, 4, [13], { kind: 'assault', target: T }),
    ];
    const step = stepJourney(journey(), LAUNCH + 2, intents, w);
    expect(fighter(step.state, 'd:11')).toMatchObject({ controlled: true, chosen: 'a:2' });
    for (const id of ['d:12', 'd:13']) {
      expect(fighter(step.state, id)).toMatchObject({ controlled: false, chosen: null });
      expect(fighter(step.state, id).state).not.toBe('fled');
    }
    expect(step.journeyCommands?.filter((c) => c.body.kind === 'released') ?? []).toEqual([]);
  });

  it('Útok na jiný cíl (ves) – obránce z boje odejde jako útočník, jeho výprava dostane propuštění s Útokem', () => {
    const raid: FightTarget = {
      kind: 'village',
      villageId: 'kamen',
      name: 'Kámen',
      cell: { ...HOME.cell },
      pos: { x: 40, z: 90 },
      houseId: 'h3',
    };
    const intents = [...open, defend(LAUNCH + 2, 2, [11], { kind: 'assault', target: raid })];
    const step = stepJourney(journey(), LAUNCH + 2, intents, worldOf([target()], vs()));
    expect(fighter(step.state, 'd:11').state).toBe('fled');
    expect(step.journeyCommands?.filter((c) => c.body.kind === 'released')).toMatchObject([
      {
        journeyId: 'j2',
        body: {
          kind: 'released',
          party: 7,
          by,
          left: { people: [11], order: { kind: 'assault', target: raid } },
        },
      },
    ]);
  });

  it('propuštění s Útokem – odešlí tvoří skupinu s cílem Útoku, ostatní v boji dál', () => {
    const intents = [
      goTo(LAUNCH + 1, 1, FAR),
      command(LAUNCH + 5, 2, { kind: 'engaged', party: 0, by: BY }),
      command(LAUNCH + 8, 3, {
        kind: 'released',
        party: 0,
        by: BY,
        at: { cell: HOME.cell, pos: AT },
        left: { people: [2], order: { kind: 'assault', target: T } },
      }),
    ];
    const s = stepJourney(journey(), LAUNCH + 8, intents, worldOf([target()], vs())).state;
    const partyOf = (id: number): JourneyState['parties'][number] => {
      const m = s.members.find((x) => x.ref.personId === id)!;
      return s.parties.find((p) => p.id === s.groups.find((g) => g.id === m.group)!.party)!;
    };
    expect(partyOf(2).engaged).toBeUndefined();
    expect(partyOf(2).attack).toMatchObject({ journeyId: 'j2', partyId: 7 });
    expect(partyOf(1)).toMatchObject({ engaged: BY });
    expect(partyOf(1).attack).toBeUndefined();
  });

  it('Stráž platí i napadené skupině – jako útočníkovi v boji; Pobít / Odvést / Nechat se zahodí (Úloha 5 plánu zajetí)', () => {
    const intents = [
      goTo(LAUNCH + 1, 1, FAR),
      command(LAUNCH + 5, 2, { kind: 'engaged', party: 0, by: BY }),
      command(LAUNCH + 6, 3, { kind: 'patrol', people: [1], settings: GUARD }),
      command(LAUNCH + 6, 4, { kind: 'surrender', people: [1], order: 'lead' }),
    ];
    const s = stepJourney(journey(), LAUNCH + 6, intents, worldOf([])).state;
    expect(s.parties[0]).toMatchObject({ engaged: BY, patrol: GUARD });
    expect(s.parties[0]!.surrendered).toBeUndefined();
  });

  it('útočník klikem napadne i hosta na straně obrany v témže boji (jako obránce kohokoli z druhé strany)', () => {
    const presences = [target()];
    const w = worldOf(presences, vs());
    const opened = stepJourney(journey(), LAUNCH + 3, open, w).state;
    presences.push({
      ...presence('j3', 4, 'h3', 'kamen', NEAR, [21, 22]),
      joining: { journeyId: 'j1', fightId, side: 'defend' },
    });
    const guest: FightTarget = {
      kind: 'party',
      journeyId: 'j3',
      partyId: 4,
      playerId: 'p-j3',
      houseId: 'h3',
      villageId: 'kamen',
      personId: 21,
    };
    const step = stepJourney(opened, LAUNCH + 5, [...open, attack(LAUNCH + 5, 2, guest, [1])], w);
    expect(fighter(step.state, 'a:1')).toMatchObject({ controlled: true, chosen: 'j:j3:21' });
    expect(step.state.fights).toHaveLength(1);
  });

  it('po 1 / 7 / 40 taktech přes JSON = vcelku – s rozkazy obránce', () => {
    const w = worldOf([target()], vs());
    const intents = [
      ...open,
      defend(LAUNCH + 2, 2, [11], { kind: 'go', pos: RETREAT }),
      defend(LAUNCH + 3, 3, [12], { kind: 'attack', journeyId: 'j1', personId: 3 }),
      defend(LAUNCH + 4, 4, [13], { kind: 'home' }),
    ];
    const to = LAUNCH + 400;
    const whole = stepJourney(journey(), to, intents, w);
    expect(whole.journeyCommands?.filter((c) => c.body.kind === 'released')).toHaveLength(3);
    for (const chunk of [1, 7, 40]) {
      let current = journey();
      const commands: FightCommand[] = [];
      while (current.tick < to && !journeyFinished(current)) {
        const step = stepJourney(current, Math.min(to, current.tick + chunk), intents, w);
        commands.push(...(step.journeyCommands ?? []));
        current = JSON.parse(JSON.stringify(step.state)) as JourneyState;
      }
      expect(current).toEqual(whole.state);
      expect(commands).toEqual(whole.journeyCommands);
    }
  });
});

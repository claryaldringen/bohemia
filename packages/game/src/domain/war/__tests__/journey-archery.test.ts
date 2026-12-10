import { describe, expect, it } from 'vitest';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import { applyInboxDay } from '../../village/core/inbox';
import { sameCell } from '../../village/people/world-grid';
import type { Person, VillageState } from '../../village/types';
import { quiverOf } from '../arrows';
import type { CampaignWorld, FightCommand } from '../campaign-types';
import { recruitOf } from '../expedition-people';
import { openBattle } from '../battle';
import { journeyFinished, newJourney, stepJourney } from '../journey';
import { arrowStep, isArcher } from '../journey-arrows';
import { sweepOwn } from '../journey-fight';
import { recruitMember } from '../journey-parties';
import { memberHasBow, memberQuiver } from '../journey-quiver';
import type {
  FightTarget,
  JourneyCommand,
  JourneyIntent,
  JourneyRecruit,
  JourneyState,
  JourneyStep,
  PartyPresence,
} from '../journey-types';
import { MarchGridMemo, marchGrid, type Pos } from '../march-grid';
import { applyCampaignReturn } from '../raid-apply';
import { WAR } from '../rules-war';
import { msOfTick } from '../ticks';
import { attacker, defender } from './battle-fixtures';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './campaign-fixtures';

// Toulec na výpravě a v boji skupin (docs/design/archery.md – Pravidla 1, 4, 5; plán luku – Úloha
// 5a): vyslání nese luk a toulec, boj ho ubírá a propisuje na člověka výpravy, po boji strana, která
// bojiště udrží, doplní toulce a zbytek s luky padlých nese domů do zásoby vsi; zápalný šíp stojí šíp.

const FULL = WAR.archery.quiver;
const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
const NEAR: Pos = { x: 85, z: 5 };
const T: FightTarget = {
  kind: 'party',
  journeyId: 'j2',
  partyId: 7,
  playerId: 'p2',
  houseId: 'h2',
  villageId: 'brod',
};

const man = (id: number, extra: Partial<Person> = {}): Person => ({
  ...kin({ id, age: 30, sex: 'male' }, SUMMER),
  ...extra,
});
const knight = (id: number): Person =>
  man(id, { line: true, hasBow: true, arms: { combat: 100, bow: 100, riding: 0 } });
/** Muž rodu bez výcviku – luk má, střílí špatně. */
const squire = (id: number): Person => man(id, { line: true, hasBow: true });

function presence(members: number[], extra: Partial<PartyPresence['groups'][number]> = {}) {
  return {
    journeyId: 'j2',
    partyId: 7,
    playerId: 'p2',
    houseId: 'h2',
    villageId: 'brod',
    fight: null,
    groups: [{ cell: { ...HOME.cell }, pos: NEAR, members, ...extra }],
  } satisfies PartyPresence;
}

function worldOf(presences: PartyPresence[], vs: Record<string, VillageState>): CampaignWorld {
  return {
    clock,
    landscapeOf: () => MEADOW,
    villageAt: (id) => vs[id] ?? null,
    villageGone: (id) => !(id in vs),
    grids: new MarchGridMemo(),
    partiesOn: (cell) => presences.filter((p) => p.groups.some((g) => sameCell(g.cell, cell))),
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

function journey(ids: number[], extra: Partial<Record<number, Partial<JourneyRecruit>>> = {}) {
  return newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: ids.map((id) => recruit(id, { line: true, ...extra[id] })),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
}

const attack = (tick: number): JourneyIntent => ({
  tick,
  seq: 1,
  byPlayer: 'p1',
  body: { kind: 'attack', target: T },
});
const command = (tick: number, seq: number, body: JourneyCommand): JourneyIntent => ({
  tick,
  seq,
  byPlayer: 'p1',
  body,
});

interface Run {
  state: JourneyState;
  events: JourneyStep['villageEvents'];
  commands: FightCommand[];
}

function stepWhile(
  state: JourneyState,
  intents: readonly JourneyIntent[],
  w: CampaignWorld,
  going: (s: JourneyState) => boolean,
  max = 4000,
): Run {
  let current = state;
  const events: JourneyStep['villageEvents'] = [];
  const commands: FightCommand[] = [];
  for (let i = 0; i < max && going(current) && !journeyFinished(current); i++) {
    const step = stepJourney(current, current.tick + 1, intents, w);
    expect(step.waiting).toBeNull();
    events.push(...step.villageEvents);
    commands.push(...(step.journeyCommands ?? []));
    current = step.state;
  }
  return { state: current, events, commands };
}

/** Šípy v boji: toulce bojovníků s lukem a šípy ve čtvercích. */
function battleArrows(s: JourneyState): number {
  const b = s.fights![0]!.battle;
  let n = 0;
  for (const f of b.fighters) if (f.bow) n += quiverOf(f);
  for (const v of Object.values(b.arrows ?? {})) n += v;
  return n;
}

const lossesOf = (commands: readonly FightCommand[]) =>
  commands.find((c) => c.body.kind === 'army-losses')?.body as
    Extract<JourneyCommand, { kind: 'army-losses' }> | undefined;

describe('Vyslání nese luk a toulec (archery.md – Pravidla 1)', () => {
  it('muž rodu 24 šípů, se šípy z domova méně, vesničan bez luku, i když ves luky má', () => {
    const lord = man(1, { line: true, hasBow: true });
    const short = man(3, { line: true, hasBow: true, quiver: 10 });
    const v = village([lord, man(2), short]);
    v.arms = { bows: 3, arrows: 48 };
    const m1 = recruitMember(recruitOf(v, lord, SUMMER, 'lhota'), 0);
    expect(memberHasBow(m1)).toBe(true);
    expect(memberQuiver(m1)).toBe(FULL);
    // výchozí stav se nezapisuje – JSON výpravy se oproti dřívějšku nemění
    expect(m1.hasBow).toBeUndefined();
    expect(m1.quiver).toBeUndefined();
    const m2 = recruitMember(recruitOf(v, man(2), SUMMER, 'lhota'), 0);
    expect(memberHasBow(m2)).toBe(false);
    expect(memberQuiver(m2)).toBe(0);
    const m3 = recruitMember(recruitOf(v, short, SUMMER, 'lhota'), 0);
    expect(m3.quiver).toBe(10);
    expect(memberQuiver(m3)).toBe(10);
  });

  it('člověk s lukem, který není muž rodu (Person.hasBow), nese luk; starší bod bez hasBow – muž rodu', () => {
    const bowyer = man(4, { hasBow: true });
    const m = recruitMember(recruitOf(village([bowyer]), bowyer, SUMMER, 'lhota'), 0);
    expect(m.hasBow).toBe(true);
    expect(memberQuiver(m)).toBe(FULL);
    // bod uložený před toulcem: muž rodu bez `hasBow` a `quiver` střílí s plným toulcem (Review 5)
    const old = JSON.parse(JSON.stringify({ ...m, hasBow: undefined, line: true }));
    expect(memberHasBow(old)).toBe(true);
    expect(memberQuiver(old)).toBe(FULL);
  });
});

describe('Toulec v boji skupin (archery.md – Pravidla 5)', () => {
  const vs = (): Record<string, VillageState> => ({
    lhota: village([knight(1), knight(2), knight(3)]),
    brod: village([squire(11), squire(12)]),
  });

  it('výstřel ubere šíp z toulce člověka výpravy (propis po taktu)', () => {
    const w = worldOf([presence([11, 12])], vs());
    const intents = [attack(LAUNCH + 1)];
    const run = stepWhile(journey([1, 2, 3]), intents, w, (s) =>
      s.members.every((m) => m.quiver === undefined),
    );
    expect(run.state.fights).toHaveLength(1);
    const b = run.state.fights![0]!.battle;
    const shooter = run.state.members.find((m) => m.quiver !== undefined)!;
    expect(shooter.quiver).toBeLessThan(FULL);
    const f = b.fighters.find((x) => x.id === `a:${shooter.ref.personId}`)!;
    expect(memberQuiver(shooter)).toBe(quiverOf(f));
  });

  it('vyhraný boj – luky obránců: kdo nepadl, má svůj (toulec v army-losses), padlého vezme vítěz', () => {
    const villages: Record<string, VillageState> = {
      lhota: village([1, 2, 3, 4, 5, 6].map(knight)),
      brod: village([knight(11), knight(12)]),
    };
    const w = worldOf([presence([11, 12])], villages);
    const intents = [attack(LAUNCH + 1)];
    const ids = [1, 2, 3, 4, 5, 6];
    const fought = stepWhile(journey(ids), intents, w, (s) => s.fights === undefined, 5);
    const end = stepWhile(fought.state, intents, w, (s) => s.fights !== undefined);
    expect(end.state.fights).toBeUndefined();
    const losses = lossesOf(end.commands)!;
    expect(losses.turnHome).toBe(true);
    // raněný si luk nechá (toulec v `quivers`), luk zabitého je kořist vítěze
    const kept = Object.keys(losses.quivers ?? {}).length;
    expect(kept + (end.state.lootArms?.bows ?? 0)).toBe(2);
    expect(losses.field).toBeUndefined();
    // zbytek šípů jen, když má každý vítěz plný toulec
    if ((end.state.lootArms?.arrows ?? 0) > 0) {
      for (const m of end.state.members)
        if (m.status === 'active') expect(memberQuiver(m)).toBe(FULL);
    }
  });

  it('sweepOwn – útok drží bojiště: toulce lidem výpravy, zbytek a luk padlého do kořisti', () => {
    const s = journey([1, 2], { 1: { quiver: 4 }, 2: { quiver: 20 } });
    const b = openBattle({
      attackers: [
        attacker(1, { x: 0, z: 0 }, { line: true, quiver: 4 }),
        attacker(2, { x: 1, z: 0 }, { line: true, quiver: 20 }),
      ],
      defenders: [defender(11, { x: 9, z: 9 }, { line: true, bow: true, quiver: 15 })],
      groups: [{ id: 0, order: 'attack-all', holdAt: null }],
      commander: null,
      deputy: null,
      liveCommand: false,
    });
    const foe = b.fighters.find((f) => f.id === 'd:11')!;
    foe.state = 'down';
    foe.killed = true;
    b.arrows = { '0:0': 10 };
    b.outcome = 'attackers';
    // šípy: země 10 + toulec padlého 15 = 25; člověk 1 potřebuje 20, člověk 2 potřebuje 4 → zbude 1
    const sweep = sweepOwn(s, { battle: b, parties: [0] })!;
    expect(sweep.side).toBe('attack');
    expect(s.members.map((m) => memberQuiver(m))).toEqual([FULL, FULL]);
    expect(s.lootArms).toEqual({ arrows: 1, bows: 1 });
    // podruhé už nic nezbyde
    sweepOwn(s, { battle: b, parties: [0] });
    expect(s.lootArms).toEqual({ arrows: 1, bows: 1 });
  });

  it('sweepOwn – vzdaný člověk výpravy přijde o luk a toulec, kořist jde vítězi', () => {
    const s = journey([1, 2], { 1: { quiver: 4 }, 2: { quiver: 20 } });
    const b = openBattle({
      attackers: [
        attacker(1, { x: 0, z: 0 }, { line: true, quiver: 4 }),
        attacker(2, { x: 1, z: 0 }, { line: true, quiver: 20 }),
      ],
      defenders: [defender(11, { x: 9, z: 9 }, { line: true, bow: true, quiver: 15 })],
      groups: [{ id: 0, order: 'attack-all', holdAt: null }],
      commander: null,
      deputy: null,
      liveCommand: false,
    });
    // útočník 2 se vzdal obráncům – jeho luk a 20 šípů vezme vítěz (obránce)
    b.fighters.find((f) => f.id === 'a:2')!.surrendered = true;
    b.fighters.find((f) => f.id === 'a:1')!.state = 'fled';
    b.outcome = 'defenders';
    const sweep = sweepOwn(s, { battle: b, parties: [0] })!;
    expect(sweep.side).toBe('defend');
    expect(sweep.bows).toBe(1);
    expect(sweep.arrows).toBe(20 + 4 * 0 - (FULL - 15));
    // bojiště drží obrana, výprava nic nezíská
    expect(s.lootArms).toBeUndefined();
  });

  it('boj opuštěný rozkazem Domů – bojiště drží obránce, žádný šíp nevznikne ani nezmizí', () => {
    const villages: Record<string, VillageState> = {
      lhota: village([squire(1), squire(2), squire(3)]),
      brod: village([11, 12, 13, 14].map(knight)),
    };
    const w = worldOf([presence([11, 12, 13, 14])], villages);
    const intents = [attack(LAUNCH + 1)];
    const fought = stepWhile(journey([1, 2, 3]), intents, w, (s) => s.fights === undefined, 5);
    // pár taktů střelby – šípy leží na bojišti
    const mid = stepWhile(fought.state, intents, w, (s) => battleArrows(s) > 7 * FULL - 4, 400);
    expect(mid.state.fights?.[0]?.battle.outcome).toBe('ongoing');
    const before = battleArrows(mid.state);
    const tick = mid.state.tick + 1;
    const step = stepJourney(
      mid.state,
      tick,
      [...intents, command(tick, 2, { kind: 'order', order: { kind: 'home' } })],
      w,
    );
    expect(step.state.fights).toBeUndefined();
    const losses = lossesOf(step.journeyCommands ?? [])!;
    let after = 0;
    for (const m of step.state.members) if (m.status === 'active') after += memberQuiver(m);
    for (const q of Object.values(losses.quivers ?? {})) after += q;
    after += losses.field?.arrows ?? 0;
    expect(after).toBe(before);
    expect(step.state.lootArms).toBeUndefined();
  });

  it('army-losses – toulce a kořist bojiště skupině, která boj držela; podruhé nic', () => {
    const by = { journeyId: 'j9', fightId: 4 };
    const losses: JourneyCommand = {
      kind: 'army-losses',
      party: 0,
      fallen: [],
      wounded: [],
      turnHome: false,
      by,
      quivers: { '1': 5, '2': FULL },
      field: { arrows: 30, bows: 1 },
    };
    const released: JourneyCommand = {
      kind: 'released',
      party: 0,
      by,
      at: { cell: HOME.cell, pos: NEAR },
    };
    const intents = [
      command(LAUNCH + 2, 1, { kind: 'engaged', party: 0, by }),
      command(LAUNCH + 4, 2, losses),
      command(LAUNCH + 4, 3, released),
      command(LAUNCH + 6, 4, losses),
    ];
    const w = worldOf([], { lhota: village([knight(1), knight(2)]) });
    const step = stepJourney(journey([1, 2]), LAUNCH + 6, intents, w);
    expect(step.state.members.map((m) => memberQuiver(m))).toEqual([5, FULL]);
    expect(step.state.lootArms).toEqual({ arrows: 30, bows: 1 });
  });

  it('po 1 / 7 / 40 taktech přes JSON = vcelku (toulce, kořist bojiště)', () => {
    const w = worldOf([presence([11, 12])], vs());
    const intents = [attack(LAUNCH + 1)];
    const to = LAUNCH + 400;
    const whole = stepJourney(journey([1, 2, 3]), to, intents, w);
    expect(
      whole.state.members.some((m) => m.quiver !== undefined) || whole.state.lootArms,
    ).toBeTruthy();
    for (const chunk of [1, 7, 40]) {
      let current = journey([1, 2, 3]);
      const commands: FightCommand[] = [];
      while (current.tick < to && !journeyFinished(current)) {
        const step = stepJourney(current, Math.min(to, current.tick + chunk), intents, w);
        commands.push(...(step.journeyCommands ?? []));
        current = JSON.parse(JSON.stringify(step.state)) as JourneyState;
      }
      expect(current).toEqual(whole.state);
      expect(commands).toEqual(whole.journeyCommands ?? []);
    }
  });
});

describe('Návrat domů – toulce a kořist (archery.md – Pravidla 5.4, 6.19)', () => {
  it('kořist bojišť jde domů s hloučky podle živých lidí, dohromady celá, do zásoby vsi', () => {
    const villages: Record<string, VillageState> = {
      lhota: village([knight(1), knight(2), knight(3)]),
    };
    const w = worldOf([], villages);
    const go: JourneyIntent = command(LAUNCH + 1, 1, {
      kind: 'order',
      order: { kind: 'go', pos: NEAR },
    });
    const out = stepWhile(journey([1, 2, 3], { 2: { quiver: 7 } }), [go], w, (s) =>
      s.groups.some((g) => !g.arrived),
    );
    // hloučky rozdělené, kořist z bojiště předtím
    const s = structuredClone(out.state);
    s.lootArms = { arrows: 31, bows: 2 };
    const home = stepWhile(
      s,
      [go, command(s.tick + 1, 2, { kind: 'order', order: { kind: 'home' } })],
      w,
      () => true,
    );
    expect(journeyFinished(home.state)).toBe(true);
    const lhota = structuredClone(villages.lhota!);
    for (const e of home.events) {
      if (e.body.kind === 'campaign-return') {
        applyCampaignReturn(lhota, e.day, structuredClone(e.body.result));
      }
    }
    expect(lhota.arms).toEqual({ arrows: 31, bows: 2 });
    // toulce domů: neplný v away-ends
    const ends = home.events.filter((e) => e.body.kind === 'away-ends');
    expect(ends.some((e) => e.body.kind === 'away-ends' && e.body.quivers?.['2'] === 7)).toBe(true);
  });

  it('away-ends.quivers zapíše toulce vráceným lidem s lukem; kdo v mapě není, má plný', () => {
    const away = { kind: 'journey' as const, refId: 'j1' };
    const v = village([
      man(1, { line: true, hasBow: true, quiver: 3, away }),
      man(2, { line: true, hasBow: true, quiver: 9, away }),
      man(3, { away }),
    ]);
    applyInboxDay(v, SUMMER, [
      {
        id: 'e1',
        villageId: 'lhota',
        day: SUMMER,
        seq: 1,
        body: { kind: 'away-ends', refId: 'j1', untilDay: SUMMER, quivers: { '1': 17 } },
      },
    ]);
    expect(v.people.map((p) => p.quiver)).toEqual([17, undefined, undefined]);
  });
});

describe('Zápalný šíp stojí šíp (archery.md – Pravidla 1.2)', () => {
  it('střelec v dostřelu zapálí a ubude mu šíp; bez šípů nestřílí', () => {
    const grid = marchGrid(MEADOW.landscape, null, null, { day: SUMMER });
    const s = journey([1, 2], { 1: { quiver: 1 }, 2: { quiver: 0 } });
    const house = { cell: HOME.cell, pos: { x: HOME.pos.x + 30, z: HOME.pos.z } };
    expect(isArcher(s.members[1]!)).toBe(false);
    expect(arrowStep(s, s.groups, house, grid)).toBe('lit');
    expect(s.members.map((m) => memberQuiver(m))).toEqual([0, 0]);
    expect(arrowStep(s, s.groups, house, grid)).toBe('none');
  });
});

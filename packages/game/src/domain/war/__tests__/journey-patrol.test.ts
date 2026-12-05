import { describe, expect, it } from 'vitest';
import { SURFACE_CODES } from '../../landscape';
import { dwellingGatePoint } from '../../village/paths/network-grid';
import { dwelling, kin, village } from '../../village/__tests__/kin-fixtures';
import type { VillageState } from '../../village/types';
import type { CampaignMap, CampaignWorld } from '../campaign-types';
import { newJourney, stepJourney } from '../journey';
import type {
  JourneyGroup,
  JourneyIntent,
  JourneyMember,
  JourneyOrder,
  JourneyParty,
  JourneyRecruit,
  JourneyState,
} from '../journey-types';
import { MarchGridMemo, type Pos } from '../march-grid';
import {
  fullClosure,
  OPEN_DIRECTION,
  patrolBlocks,
  validPatrolSettings,
  villageClosure,
  type PatrolDirection,
  type PatrolSettings,
} from '../patrol-types';
import { JOURNEY, WAR } from '../rules-war';
import { hoursPerTick, msOfTick } from '../ticks';
import { flat, LAUNCH, MEADOW, world as clock } from './campaign-fixtures';

// Hlídka ve výpravě (patrols.md – Pravidla 2 a 3; plán 2026-12-05-patrols – Úloha 1, Rozhodnutí 2):
// nastavení hlídání na skupině, čekání s blokováním neběží, rozkaz a odvolání nastavení smažou.
// Svět v paměti jako `journey-parties.test.ts`.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
const A: Pos = { x: 105, z: 5 };
const B: Pos = { x: -145, z: 5 };
/** Čekání na místě v taktech (3 herní dny). */
const WAIT = Math.round((JOURNEY.waitDays * 24) / hoursPerTick(clock));
/** Takt, kdy skupina z domova už stojí v A. */
const THERE = LAUNCH + 200;
const T = THERE + 1;

const dir = (blocked: boolean, feeCoins = 0, ownPass = true): PatrolDirection => ({
  blocked,
  feeCoins,
  ownPass,
});
/** Mýto 5 mincí dovnitř, ven volno. */
const TOLL: PatrolSettings = { inward: dir(true, 5), outward: OPEN_DIRECTION };
/** Nastavení bez blokování – hlídka jen stojí. */
const OPEN: PatrolSettings = { inward: dir(false, 7), outward: OPEN_DIRECTION };

function person(personId: number): JourneyRecruit {
  return { ref: { villageId: 'lhota', personId }, lord: personId === 1, strength: 2, fight: 50 };
}

function start(recruits: JourneyRecruit[], order?: JourneyOrder): JourneyState {
  return newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits,
      startMs: msOfTick(LAUNCH, clock),
      ...(order ? { order } : {}),
    },
    clock,
  );
}

const go = (pos: Pos): JourneyOrder => ({ kind: 'go', pos });

function order(tick: number, seq: number, body: JourneyOrder, people?: number[]): JourneyIntent {
  return {
    tick,
    seq,
    byPlayer: 'p1',
    body: { kind: 'order', order: body, ...(people ? { people } : {}) },
  };
}

/** Nastavení hlídání lidem `people` (chybí = všem) v taktu `tick`. */
function patrol(
  tick: number,
  seq: number,
  settings: PatrolSettings | null,
  people?: number[],
): JourneyIntent {
  return {
    tick,
    seq,
    byPlayer: 'p1',
    body: { kind: 'patrol', settings, ...(people ? { people } : {}) },
  };
}

const GRIDS = new MarchGridMemo();

/** Lhota – obydlí 1 (dvorec) ve středu mapy. */
const LHOTA = village([1, 2, 3].map((id) => kin({ id, age: 30, sex: 'male' })));

/** Svět z mapy `map` (výchozí louka bez vsí); vsi `others` vedle Lhoty. */
function worldOf(
  map: CampaignMap = MEADOW,
  others: Record<string, VillageState> = {},
): CampaignWorld {
  const villages: Record<string, VillageState> = { lhota: LHOTA, ...others };
  return {
    clock,
    grids: GRIDS,
    landscapeOf: () => map,
    villageAt: (id): VillageState | null => villages[id] ?? null,
    villageGone: (id) => villages[id] === undefined,
  };
}

function memberOf(s: JourneyState, personId: number): JourneyMember {
  return s.members.find((m) => m.ref.personId === personId)!;
}
function groupOf(s: JourneyState, personId: number): JourneyGroup {
  return s.groups.find((g) => g.id === memberOf(s, personId).group)!;
}
function partyOf(s: JourneyState, personId: number): JourneyParty {
  return s.parties.find((p) => p.id === groupOf(s, personId).party)!;
}

/** Skupina lidí 1 a 2 stojí v A (dojela tam z domova). */
function standingAtA(): JourneyState {
  const s = stepJourney(start([person(1), person(2)], go(A)), THERE, [], worldOf()).state;
  expect(groupOf(s, 1)).toMatchObject({ pos: A, arrived: true });
  expect(partyOf(s, 1).arrivedTick).not.toBeNull();
  return s;
}

describe('patrol-types', () => {
  it('patrolBlocks – některý směr blokuje', () => {
    expect(patrolBlocks(undefined)).toBe(false);
    expect(patrolBlocks(OPEN)).toBe(false);
    expect(patrolBlocks(TOLL)).toBe(true);
    expect(patrolBlocks({ inward: OPEN_DIRECTION, outward: dir(true, 0, false) })).toBe(true);
  });

  it('validPatrolSettings – poplatek celé nezáporné číslo, přepínače boolean', () => {
    expect(validPatrolSettings(TOLL)).toBe(true);
    expect(validPatrolSettings({ inward: dir(true, -1), outward: OPEN_DIRECTION })).toBe(false);
    expect(validPatrolSettings({ inward: dir(true, 1.5), outward: OPEN_DIRECTION })).toBe(false);
    expect(validPatrolSettings({ inward: dir(true, 2 ** 60), outward: OPEN_DIRECTION })).toBe(
      false,
    );
    expect(validPatrolSettings({ inward: OPEN_DIRECTION })).toBe(false);
    expect(
      validPatrolSettings({ inward: { blocked: 1, feeCoins: 0, ownPass: true }, outward: OPEN }),
    ).toBe(false);
    expect(validPatrolSettings(null)).toBe(false);
  });

  it('fullClosure – oba směry blokované a vlastní neprojdou (Úloha 6)', () => {
    const shut = dir(true, 0, false);
    expect(fullClosure({ inward: shut, outward: shut })).toBe(true);
    expect(fullClosure({ inward: shut, outward: dir(true, 0, true) })).toBe(false);
    expect(fullClosure({ inward: dir(false, 0, false), outward: shut })).toBe(false);
    expect(fullClosure(TOLL)).toBe(false);
  });

  it('villageClosure – hlídka vsi s úplným uzavřením na mapě vsi; správce jen bez hlídky vojvody', () => {
    const shut: PatrolSettings = { inward: dir(true, 9, false), outward: dir(true, 9, false) };
    const at = (cell: { x: number; y: number }, settings: PatrolSettings, bySteward = false) => ({
      cell,
      settings,
      ...(bySteward ? { bySteward: true as const } : {}),
    });
    const home = { x: 0, y: 0 };
    expect(villageClosure([], home)).toBeNull();
    expect(villageClosure([at(home, TOLL)], home)).toBeNull();
    // na cizí mapě ves nezavře
    expect(villageClosure([at({ x: 1, y: 0 }, shut)], home)).toBeNull();
    expect(villageClosure([at(home, shut)], home)).toBe('lord');
    expect(villageClosure([at(home, shut, true)], home)).toBe('steward');
    expect(villageClosure([at(home, shut, true), at(home, shut)], home)).toBe('lord');
  });
});

describe('hlídka ve výpravě', () => {
  it('stojící skupina s blokováním se po waitDays nevrací', () => {
    const s = stepJourney(standingAtA(), T + WAIT + 5, [patrol(T, 1, TOLL)], worldOf()).state;
    expect(partyOf(s, 1)).toMatchObject({ phase: 'out', patrol: TOLL });
    expect(partyOf(s, 1).arrivedTick).not.toBeNull();
    expect(groupOf(s, 1)).toMatchObject({ pos: A, arrived: true });
  });

  it('bez blokování se vrací jako dnes – nastavení zmizí, lhůta běží od nastavení', () => {
    const intents = [patrol(T, 1, OPEN)];
    const waiting = stepJourney(standingAtA(), T + WAIT, intents, worldOf()).state;
    expect(partyOf(waiting, 1)).toEqual({ id: 0, phase: 'out', arrivedTick: T });
    const back = stepJourney(standingAtA(), T + WAIT + 1, intents, worldOf()).state;
    expect(partyOf(back, 1).phase).toBe('returning');
    expect(partyOf(back, 1).patrol).toBeUndefined();
  });

  it('rozkaz go smaže patrol', () => {
    const intents = [patrol(T, 1, TOLL), order(T + 10, 2, go(B))];
    const s = stepJourney(standingAtA(), T + 10, intents, worldOf()).state;
    expect(partyOf(s, 1)).toEqual({ id: 0, phase: 'out', arrivedTick: null });
  });

  it('recall smaže patrol', () => {
    const recall: JourneyIntent = {
      tick: T + 10,
      seq: 2,
      byPlayer: 'p1',
      body: { kind: 'recall', cells: [HOME.cell] },
    };
    const s = stepJourney(standingAtA(), T + 10, [patrol(T, 1, TOLL), recall], worldOf()).state;
    expect(partyOf(s, 1)).toEqual({ id: 0, phase: 'returning', arrivedTick: null });
  });

  it('patrol null smaže nastavení', () => {
    const intents = [patrol(T, 1, TOLL), patrol(T + 10, 2, null)];
    const s = stepJourney(standingAtA(), T + 10, intents, worldOf()).state;
    expect(partyOf(s, 1)).toEqual({ id: 0, phase: 'out', arrivedTick: T + 10 });
  });

  it('patrol na jedoucí skupině platí po zastavení', () => {
    const intents = [order(LAUNCH + 1, 0, go(A)), patrol(LAUNCH + 1, 1, TOLL)];
    const going = stepJourney(start([person(1)]), LAUNCH + 2, intents, worldOf()).state;
    expect(partyOf(going, 1)).toMatchObject({ arrivedTick: null, patrol: TOLL });
    const there = stepJourney(going, THERE, [], worldOf()).state;
    const at = partyOf(there, 1).arrivedTick!;
    expect(groupOf(there, 1)).toMatchObject({ pos: A, arrived: true });
    const s = stepJourney(there, at + WAIT + 5, [], worldOf()).state;
    expect(partyOf(s, 1)).toMatchObject({ phase: 'out', arrivedTick: at, patrol: TOLL });
  });

  it('patrol správce (bySteward) označí skupinu; nastavení hráče, rozkaz i recall značku smažou', () => {
    const steward: JourneyIntent = {
      ...patrol(T, 1, TOLL),
      body: { kind: 'patrol', settings: TOLL, bySteward: true },
    };
    const s = stepJourney(standingAtA(), T, [steward], worldOf()).state;
    expect(partyOf(s, 1)).toMatchObject({ patrol: TOLL, bySteward: true });
    const byLord = stepJourney(s, T + 5, [patrol(T + 5, 2, TOLL)], worldOf()).state;
    expect(partyOf(byLord, 1).bySteward).toBeUndefined();
    const moved = stepJourney(s, T + 5, [order(T + 5, 2, go(B))], worldOf()).state;
    expect(partyOf(moved, 1)).toEqual({ id: 0, phase: 'out', arrivedTick: null });
    const recall: JourneyIntent = {
      tick: T + 5,
      seq: 2,
      byPlayer: 'p1',
      body: { kind: 'recall', cells: [HOME.cell] },
    };
    const back = stepJourney(s, T + 5, [recall], worldOf()).state;
    expect(partyOf(back, 1)).toEqual({ id: 0, phase: 'returning', arrivedTick: null });
  });

  it('výběr části skupiny nastaví celou skupinu, bez dělení', () => {
    const s = stepJourney(standingAtA(), T, [patrol(T, 1, TOLL, [2])], worldOf()).state;
    expect(s.parties).toHaveLength(1);
    expect(groupOf(s, 1)).toBe(groupOf(s, 2));
    expect(partyOf(s, 1).patrol).toEqual(TOLL);
  });

  it('neplatné nastavení (feeCoins −1, 1,5) se zahodí', () => {
    const bad = (feeCoins: number): PatrolSettings => ({
      inward: dir(true, feeCoins),
      outward: OPEN_DIRECTION,
    });
    const alone = stepJourney(standingAtA(), T, [patrol(T, 1, bad(-1))], worldOf()).state;
    expect(partyOf(alone, 1).patrol).toBeUndefined();
    const intents = [patrol(T, 1, TOLL), patrol(T + 10, 2, bad(-1)), patrol(T + 11, 3, bad(1.5))];
    const s = stepJourney(standingAtA(), T + 11, intents, worldOf()).state;
    expect(partyOf(s, 1)).toMatchObject({ arrivedTick: T, patrol: TOLL });
  });

  it('nastavení jde do bodu bez polí navíc', () => {
    const extra = { ...TOLL, inward: { ...TOLL.inward, note: 'x' }, junk: 1 } as PatrolSettings;
    const s = stepJourney(standingAtA(), T, [patrol(T, 1, extra)], worldOf()).state;
    expect(partyOf(s, 1).patrol).toEqual(TOLL);
  });
});

describe('body hlídky (Úloha 2)', () => {
  /** Skupina lidí 1 a 2 hlídá v A (mýto dovnitř) – krok o takt na světě `world`. */
  function patrolAtA(world: CampaignWorld): ReturnType<typeof stepJourney> {
    return stepJourney(standingAtA(), T, [patrol(T, 1, TOLL)], world);
  }

  it('stojící hlídka dá bod s cílem u branky dvorce nejstarší živé vsi mapy', () => {
    // nejstarší ves mapy vymřela – cílem je dvorec Lhoty, ne její
    const dead = village([], [{ ...dwelling(1), position: { x: -300, z: 200, rotation: 0 } }], {
      extinctDay: 1,
    });
    const map: CampaignMap = { ...MEADOW, villageIds: ['vymrela', 'lhota'] };
    const step = patrolAtA(worldOf(map, { vymrela: dead }));
    const gate = dwellingGatePoint(MEADOW.landscape, dwelling(1));
    expect(step.patrols).toEqual([
      {
        partyId: partyOf(step.state, 1).id,
        groupId: groupOf(step.state, 1).id,
        cell: { x: 0, y: 0 },
        pos: A,
        sightM: WAR.sight.openM,
        target: { x: gate.x, z: gate.z },
        settings: TOLL,
        members: [1, 2],
      },
    ]);
  });

  it('na mapě bez vsi cíl ve středu mapy', () => {
    const step = patrolAtA(worldOf());
    expect(step.patrols).toEqual([
      expect.objectContaining({ pos: A, target: { x: 0, z: 0 }, sightM: WAR.sight.openM }),
    ]);
  });

  it('hlídka v hustém lese má sightM 50', () => {
    const landscape = flat();
    landscape.surface.fill(SURFACE_CODES.forest);
    const step = patrolAtA(worldOf({ landscape, obstacles: null, villageIds: [] }));
    expect(step.patrols).toEqual([expect.objectContaining({ pos: A, sightM: WAR.sight.forestM })]);
    expect(WAR.sight.forestM).toBe(50);
  });

  it('jedoucí skupina ani stojící bez hlídání bod nedá', () => {
    const intents = [order(LAUNCH + 1, 0, go(A)), patrol(LAUNCH + 1, 1, TOLL)];
    const going = stepJourney(start([person(1)]), LAUNCH + 2, intents, worldOf());
    expect(partyOf(going.state, 1).patrol).toEqual(TOLL);
    expect(going.patrols).toEqual([]);
    expect(stepJourney(standingAtA(), T, [], worldOf()).patrols).toEqual([]);
  });

  it('chybí ves mapy hlídky – krok na ni čeká a body jsou null', () => {
    const guarding = patrolAtA(worldOf()).state;
    const map: CampaignMap = { ...MEADOW, villageIds: ['cizi'] };
    const step = stepJourney(guarding, T, [], { ...worldOf(map), villageGone: () => false });
    expect(step.patrols).toBeNull();
    expect(step.waiting).toEqual({ cells: [], villageIds: ['cizi'] });
  });
});

describe('ztráty hlídky v boji s vojskem (army-losses – Úloha 12)', () => {
  /** Skupina lidí 1 a 2 hlídá v A (mýto dovnitř). */
  function guardingAtA(): JourneyState {
    return stepJourney(standingAtA(), T, [patrol(T, 1, TOLL)], worldOf()).state;
  }

  function losses(
    party: number,
    fallen: number[],
    wounded: number[],
    turnHome: boolean,
  ): JourneyIntent {
    return {
      tick: T + 1,
      seq: 5,
      byPlayer: 'p1',
      body: { kind: 'army-losses', party, fallen, wounded, turnHome },
    };
  }

  it('padlý padne, raněný je raněný, ves dostane journey-casualty s by army a pobitá hlídka jde domů', () => {
    const guarding = guardingAtA();
    const party = partyOf(guarding, 1).id;
    const step = stepJourney(guarding, T + 1, [losses(party, [2], [1], true)], worldOf());
    expect(memberOf(step.state, 2).status).toBe('fallen');
    expect(memberOf(step.state, 1)).toMatchObject({ status: 'active', wounded: true });
    expect(partyOf(step.state, 1).phase).toBe('returning');
    expect(partyOf(step.state, 1).patrol).toBeUndefined();
    expect(step.patrols).toEqual([]);
    const casualties = step.villageEvents.filter((e) => e.body.kind === 'journey-casualty');
    expect(casualties.map((e) => [e.villageId, e.body])).toEqual([
      [
        'lhota',
        { kind: 'journey-casualty', journeyId: 'j1', personId: 1, outcome: 'wounded', by: 'army' },
      ],
      [
        'lhota',
        { kind: 'journey-casualty', journeyId: 'j1', personId: 2, outcome: 'dead', by: 'army' },
      ],
    ]);
  });

  it('vojsko poražené – hlídka stojí dál a hlídá, padlí padlí', () => {
    const guarding = guardingAtA();
    const party = partyOf(guarding, 1).id;
    const step = stepJourney(guarding, T + 1, [losses(party, [2], [], false)], worldOf());
    expect(memberOf(step.state, 2).status).toBe('fallen');
    expect(partyOf(step.state, 1)).toMatchObject({ phase: 'out', patrol: TOLL });
    expect(step.patrols).toEqual([expect.objectContaining({ pos: A, members: [1] })]);
  });

  it('padli všichni – hlouček zmizí a výprava skončí', () => {
    const guarding = guardingAtA();
    const party = partyOf(guarding, 1).id;
    const step = stepJourney(guarding, T + 1, [losses(party, [1, 2], [], true)], worldOf());
    expect(step.state.phase).toBe('done');
    expect(step.villageEvents.map((e) => e.body.kind)).toContain('away-ends');
  });
});

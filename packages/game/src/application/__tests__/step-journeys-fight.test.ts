import { describe, expect, it } from 'vitest';
import { dwelling, kin, village } from '../../domain/village/__tests__/kin-fixtures';
import type { VillageState } from '../../domain/village/types';
import {
  msOfTick,
  newJourney,
  type AdoptBody,
  type FightTarget,
  type JourneyRecruit,
  type JourneyState,
} from '../../domain/war';
import { LAUNCH, MEADOW, SUMMER, world } from '../../domain/war/__tests__/campaign-fixtures';
import { takeCaptives } from '../../domain/war/journey-captives';
import { JOURNEY } from '../../domain/war/rules-war';
import { hoursPerTick } from '../../domain/war/ticks';
import { newCampaignMemory } from '../step-shared';
import { stepJourneys, type StepJourneysDeps } from '../step-journeys';
import { InMemoryCampaignLock } from './in-memory-campaign-lock';
import { InMemoryDisputes } from './in-memory-disputes';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryKnowledge } from './in-memory-knowledge';
import { InMemoryNotices } from './in-memory-notices';
import { InMemoryPatrols } from './in-memory-patrols';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Útok a boj skupin ve workeru (groups.md – Rozhodnutí plánu 4, 7, 9 a 11; plán 2026-12-06-groups
// – Úloha A3): útočící výprava vidí cíl z bodu jiné výpravy (`partiesOnCell`), boj otevře válku
// (přepadení) jednou i po pádu před smazáním schránky, napadená výprava dostane `engaged` a po
// boji ztráty a `released` – v pořadí, ve kterém je boj vydal.

const DAY_MS = 86_400_000;
const CELL = { x: 0, y: 0 };
const END = LAUNCH + 1600;

const man = (id: number): ReturnType<typeof kin> => kin({ id, age: 30, sex: 'male' }, SUMMER);
const villageOf = (ids: number[]): VillageState =>
  village(ids.map(man), undefined, { lastDay: SUMMER + 30 });

function recruit(villageId: string, personId: number): JourneyRecruit {
  return { ref: { villageId, personId }, lord: false, strength: 1, fight: 50 };
}

interface Setup {
  deps: StepJourneysDeps;
  journeys: InMemoryJourneys;
  wars: InMemoryWars;
  notices: InMemoryNotices;
  houses: InMemoryHouses;
  villages: InMemoryVillages;
  target: FightTarget;
  /** Rody hráčů `pa`, `pb` a `pc` (třetí rod jen s `third`). */
  a: string;
  b: string;
  c: string;
}

/** Stráž – hlídání s blokováním cesty dovnitř (patrols.md – Pravidla 2). */
const GUARD = {
  inward: { blocked: true, feeCoins: 0, ownPass: true },
  outward: { blocked: false, feeCoins: 0, ownPass: true },
};

/**
 * Lhota (rod hráče `pa`, lidé 1–3 u x = 5) a Brod (rod `pb`, lidé 11 a 12 u x = `targetX`, výchozí
 * 85) na jedné mapě; `guard` – výprava j1 hlídá (Stráž) a neútočí rozkazem.
 */
async function setup(
  opts: { targetX?: number; guard?: boolean; third?: boolean } = {},
): Promise<Setup> {
  const houses = new InMemoryHouses();
  const old = new Date(msOfTick(LAUNCH, world) - 60 * DAY_MS);
  const a = await houses.create({ playerId: 'pa', kind: 'player', createdAt: old });
  const b = await houses.create({ playerId: 'pb', kind: 'player', createdAt: old });
  const c = await houses.create({ playerId: 'pc', kind: 'player', createdAt: old });
  const villages = new InMemoryVillages();
  for (const [id, ids] of [
    ['lhota', [1, 2, 3]],
    ['brod', [11, 12]],
    ['kamen', [21, 22]],
  ] as const) {
    villages.records.set(id, {
      id,
      settlementId: `s-${id}`,
      name: id,
      state: villageOf([...ids]),
      version: 1,
    });
  }
  const journeys = new InMemoryJourneys();
  const start = msOfTick(LAUNCH, world);
  for (const [id, playerId, houseId, villageId, x, ids] of [
    ['j1', 'pa', a.id, 'lhota', 5, [1, 2, 3]],
    ['j2', 'pb', b.id, 'brod', opts.targetX ?? 85, [11, 12]],
    ...(opts.third ? ([['j3', 'pc', c.id, 'kamen', 45, [21, 22]]] as const) : []),
  ] as const) {
    const state = newJourney(
      {
        id,
        seed: id === 'j1' ? 42 : 7,
        playerId,
        houseId,
        home: { villageId, name: villageId, cell: CELL, pos: { x, z: 5 } },
        recruits: ids.map((p) => recruit(villageId, p)),
        startMs: start,
      },
      world,
    );
    if (id === 'j1' && opts.guard) state.parties[0]!.patrol = GUARD;
    await journeys.create(state);
  }
  const wars = new InMemoryWars();
  const notices = new InMemoryNotices();
  const deps: StepJourneysDeps = {
    journeys,
    campaignLock: new InMemoryCampaignLock(),
    cells: {
      mapOf: () => Promise.resolve(MEADOW),
      villageMapOf: () => Promise.reject(new Error('jen výprava místní mřížky')),
    },
    villages,
    notices,
    knowledge: new InMemoryKnowledge(),
    patrols: new InMemoryPatrols(),
    world,
    wars,
    houses,
    fightDelivery: {
      journeys,
      war: {
        houses,
        wars,
        notices,
        villages,
        disputes: new InMemoryDisputes(),
        vassalages: new InMemoryVassalages(),
      },
    },
  };
  const target: FightTarget = {
    kind: 'party',
    journeyId: 'j2',
    partyId: 0,
    playerId: 'pb',
    houseId: b.id,
    villageId: 'brod',
  };
  if (!opts.guard) {
    await journeys.addIntent('j1', {
      tick: LAUNCH + 2,
      byPlayer: 'pa',
      body: { kind: 'attack', target },
    });
  }
  return { deps, journeys, wars, notices, houses, villages, target, a: a.id, b: b.id, c: c.id };
}

/** Kola smyčky po `every` taktech; výsledky kol. */
async function rounds(
  deps: StepJourneysDeps,
  from: number,
  to: number,
  every = 4,
): Promise<string[]> {
  const outcomes: string[] = [];
  for (let tick = from; tick <= to; tick += every) {
    for (const r of await stepJourneys(deps, { nowMs: msOfTick(tick, world) })) {
      outcomes.push(r.outcome);
    }
  }
  return outcomes;
}

const stored = async (s: Setup, id: string): Promise<JourneyState> =>
  (await s.journeys.checkpoint(id))!.state;

const toTarget = (s: Setup): string[] =>
  s.journeys.intents.filter((i) => i.journeyId === 'j2').map((i) => i.body.kind);

describe('stepJourneys – útok a boj skupin', () => {
  it('cíl z bodu jiné výpravy: boj otevře válku jednou, cíl dostane engaged, po boji ztráty a released', async () => {
    const s = await setup();
    await rounds(s.deps, LAUNCH + 1, LAUNCH + 40);
    const opened = await stored(s, 'j1');
    expect(opened.fights).toHaveLength(1);
    expect(toTarget(s)).toEqual(['engaged']);
    const running = await s.wars.listActive();
    expect(running.map((w) => w.how)).toEqual(['ambush']);
    // napadená výprava záměr uplatní – stojí v boji, rozkazy hráče neplatí
    expect((await stored(s, 'j2')).parties[0]!.engaged).toEqual({
      journeyId: 'j1',
      fightId: opened.fights![0]!.id,
    });
    await rounds(s.deps, LAUNCH + 44, END);
    expect((await stored(s, 'j1')).fights).toBeUndefined();
    const kinds = toTarget(s);
    expect(kinds[0]).toBe('engaged');
    expect(kinds.at(-1)).toBe('released');
    expect(kinds.filter((k) => k === 'engaged')).toHaveLength(1);
    expect(kinds.filter((k) => k === 'released')).toHaveLength(1);
    expect(await s.wars.listActive()).toHaveLength(1);
    const freed = await stored(s, 'j2');
    expect(freed.parties.every((p) => p.engaged === undefined)).toBe(true);
  });

  it('pád po doručení, před smazáním schránky – válka a napadení právě jednou', async () => {
    const s = await setup();
    const clear = s.journeys.clearOutbox.bind(s.journeys);
    let crashed = false;
    s.journeys.clearOutbox = async (id, tick): Promise<void> => {
      const box = (await s.journeys.checkpoint(id))?.outbox;
      if (!crashed && id === 'j1' && (box?.attacks ?? []).length > 0) {
        crashed = true;
        throw new Error('pád workeru');
      }
      await clear(id, tick);
    };
    const outcomes = await rounds(s.deps, LAUNCH + 1, LAUNCH + 60);
    expect(crashed).toBe(true);
    expect(outcomes).toContain('failed');
    expect(toTarget(s).filter((k) => k === 'engaged')).toHaveLength(1);
    const running = await s.wars.listActive();
    expect(running).toHaveLength(1);
  });
});

const declared = async (s: Setup): Promise<void> => {
  await s.wars.start({
    houses: [s.a, s.b],
    startedAt: new Date(msOfTick(LAUNCH, world)),
    startedDay: SUMMER,
    how: 'declared',
  });
};

describe('stepJourneys – ves reaguje a Stráž za války (Úloha A5)', () => {
  it('napadení – hráč cíle dostane party-attacked se jménem hlavy rodu útočníka jednou', async () => {
    const s = await setup();
    await s.houses.setLord(s.a, { villageId: 'lhota', personId: 1 });
    s.villages.records.get('lhota')!.state.people[0]!.name = 'Ctibor';
    await rounds(s.deps, LAUNCH + 1, LAUNCH + 60);
    const attacked = s.notices.notices.filter((n) => n.kind === 'party-attacked');
    expect(attacked).toMatchObject([
      { playerId: 'pb', payload: { villageId: 'brod', houseId: s.a, name: 'Ctibor' } },
    ]);
  });

  it('Stráž za války – worker čte války i pro výpravu s hlídkou; nepřítel ve 25 m napaden', async () => {
    const s = await setup({ targetX: 30, guard: true });
    await declared(s);
    await rounds(s.deps, LAUNCH + 1, LAUNCH + 12);
    const guarded = await stored(s, 'j1');
    expect(guarded.fights).toHaveLength(1);
    expect(guarded.parties[0]!.patrol).toEqual(GUARD);
    expect(toTarget(s)).toEqual(['engaged']);
    // v míru Stráž stojí
    const peace = await setup({ targetX: 30, guard: true });
    await rounds(peace.deps, LAUNCH + 1, LAUNCH + 12);
    expect((await stored(peace, 'j1')).fights).toBeUndefined();
    expect(toTarget(peace)).toEqual([]);
  });

  it('za války skupina u cizí vsi – vesničan ji spatří, majitel dostane army-warned jednou (Úloha B5)', async () => {
    const s = await setup({ guard: true });
    // Lhota leží na sousední mapě, hlouček j1 stojí na mapě Brodu 55 m od jeho domu
    const j1 = await stored(s, 'j1');
    j1.home = { ...j1.home, cell: { x: 1, y: 0 } };
    j1.groups[0]!.cell = { ...CELL };
    delete j1.parties[0]!.patrol;
    s.journeys.rows.get('j1')!.state = JSON.stringify(j1);
    s.villages.records.get('brod')!.state = village(
      [11, 12].map(man),
      [{ ...dwelling(1), position: { x: 60, z: 5, rotation: 0 } }],
      { lastDay: SUMMER + 30 },
    );
    s.deps.cells.mapOf = (cell) =>
      Promise.resolve(cell.x === 0 ? { ...MEADOW, villageIds: ['brod'] } : MEADOW);
    s.deps.alarmOwners = {
      ownerOf: (id) =>
        Promise.resolve(id === 'brod' ? { playerId: 'pb', npc: false, houseId: s.b } : null),
      refugeHostsOf: () => Promise.resolve([]),
      domainOf: () => Promise.resolve([]),
    };
    // majitel vsi pro upozornění (jako u tažení – worker dá výpravě `watchers`)
    s.deps.watchers = {
      watcherOf: (id) => Promise.resolve(id === 'brod' ? { playerId: 'pb', name: 'brod' } : null),
      harmless: () => Promise.resolve(false),
    };
    const warned = (): typeof s.notices.notices =>
      s.notices.notices.filter((n) => n.kind === 'army-warned' || n.kind === 'foreign-army');
    await rounds(s.deps, LAUNCH + 1, LAUNCH + 12);
    expect(warned()).toEqual([]);
    await declared(s);
    await rounds(s.deps, LAUNCH + 13, LAUNCH + 40);
    expect(warned()).toMatchObject([
      { playerId: 'pb', kind: 'army-warned', payload: { villageId: 'brod', name: 'brod' } },
    ]);
  });
});

describe('stepJourneys – víc útočníků v jednom boji (groups.md, bod 30)', () => {
  it('druhý útočník jiné výpravy a rodu se k boji přidá – válka i jeho rodu, engaged se stranou, po boji ztráty', async () => {
    const s = await setup({ third: true });
    let tick = LAUNCH + 1;
    for (; tick < END; tick += 4) {
      await rounds(s.deps, tick, tick);
      if ((await stored(s, 'j2')).parties[0]!.engaged) break;
    }
    await s.journeys.addIntent('j3', {
      tick: tick + 1,
      byPlayer: 'pc',
      body: { kind: 'attack', target: s.target },
    });
    await rounds(s.deps, tick + 4, END);
    const toJ3 = s.journeys.intents
      .filter((i) => i.journeyId === 'j3' && i.body.kind !== 'attack')
      .map((i) => i.body);
    expect(toJ3.map((b) => b.kind)).toEqual(['engaged', 'army-losses', 'released']);
    expect(toJ3[0]).toMatchObject({ party: 0, by: { journeyId: 'j1' }, side: 'attack' });
    expect(toTarget(s)).toEqual(['engaged', 'army-losses', 'released']);
    expect(await s.wars.activeBetween(s.c, s.b)).not.toBeNull();
    const j3 = await stored(s, 'j3');
    expect(j3.parties.some((p) => p.engaged || p.joining || p.attack)).toBe(false);
    expect(s.notices.notices.filter((n) => n.kind === 'party-attacked')).toHaveLength(2);
  });
});

describe('stepJourneys – předání jednotek (plán 2026-12-08-captives-forest-herds, Úloha 2)', () => {
  it('schránka bodu s předáním – výprava hráče dostane záměr adopt jednou, i při doručení znovu', async () => {
    const s = await setup();
    s.deps.fightDelivery = {
      ...s.deps.fightDelivery!,
      adoption: { journeys: s.journeys, world, journeyStart: () => Promise.resolve(null) },
    };
    const brod = { villageId: 'brod', name: 'brod', cell: CELL, pos: { x: 85, z: 5 } };
    const body: AdoptBody = {
      kind: 'adopt',
      adoptId: 'x1',
      cell: CELL,
      pos: { x: 40, z: 5 },
      people: [{ recruit: recruit('brod', 13), home: brod }],
    };
    const outbox = JSON.stringify({
      villageEvents: [],
      notices: [],
      adoptions: [{ playerId: 'pb', villageId: 'brod', tick: LAUNCH + 1, body }],
    });
    s.journeys.rows.get('j1')!.outbox = outbox;
    await stepJourneys(s.deps, { nowMs: msOfTick(LAUNCH + 2, world) });
    // pád před smazáním schránky – doručí se znovu
    s.journeys.rows.get('j1')!.outbox = outbox;
    await stepJourneys(s.deps, { nowMs: msOfTick(LAUNCH + 3, world) });
    const adopts = s.journeys.intents.filter((i) => i.body.kind === 'adopt');
    expect(adopts).toEqual([expect.objectContaining({ journeyId: 'j2', byPlayer: 'pb', body })]);
  });
});

describe('stepJourneys – Stráž u domu se zajatcem (plán 2026-12-08-captives-forest-herds, Úloha 8)', () => {
  it('zajatec po 3 dnech v domě odejde, Stráž u domu ho za války dostihne – je zase zajatcem venku', async () => {
    const s = await setup({ guard: true });
    await declared(s);
    // paměť kol jako worker (`apps/worker` – mřížky pochodu napříč koly): bez ní stavěla hlídka
    // (`journeyPatrolSpots` → `marchGrid`) mřížku mapy v každém kole znovu – 15–23 s místo 0,2 s
    s.deps.memory = newCampaignMemory<JourneyState>();
    s.deps.fightDelivery = {
      ...s.deps.fightDelivery!,
      adoption: { journeys: s.journeys, world, journeyStart: () => Promise.resolve(null) },
    };
    // Brod má ženu 13; dům 1 Lhoty stojí 15 m od Stráže (x = 5)
    const door = { x: 20, z: 5 };
    s.villages.records
      .get('brod')!
      .state.people.push(kin({ id: 13, age: 30, sex: 'female' }, SUMMER));
    s.villages.records.get('lhota')!.state.dwellings[0]!.position = { ...door, rotation: 0 };
    const row = s.journeys.rows.get('j1')!;
    const j1 = JSON.parse(row.state) as JourneyState;
    const brod = { villageId: 'brod', name: 'brod', cell: CELL, pos: { x: 85, z: 5 } };
    takeCaptives(
      j1,
      [
        {
          person: kin({ id: 13, age: 30, sex: 'female' }, SUMMER),
          home: { villageId: 'brod', playerId: 'pb', houseId: s.b, home: brod },
          cell: CELL,
          pos: door,
        },
      ],
      'lhota',
      j1.tick,
      { events: [], notices: [] },
    );
    const house = j1.groups.at(-1)!;
    house.inside = { kind: 'house', villageId: 'lhota', dwellingId: 1, door, enteredTick: j1.tick };
    row.state = JSON.stringify(j1);
    const wait = Math.round((JOURNEY.waitDays * 24) / hoursPerTick(world));
    await rounds(s.deps, LAUNCH + 1, LAUNCH + wait + 120);
    const after = await stored(s, 'j1');
    const captive = after.members.find(
      (m) => m.captive && m.ref.villageId === 'brod' && m.ref.personId === 13,
    );
    expect(captive?.status).toBe('active');
    expect(after.groups.find((g) => g.id === captive?.group)?.inside).toBeUndefined();
    expect(after.parties[0]!.patrol).toEqual(GUARD);
    // útěk došel výpravě Brodu (předání escapee), Stráž ji tam dostihla a zajala
    const adopted = s.journeys.intents.filter(
      (i) => i.journeyId === 'j2' && i.body.kind === 'adopt',
    );
    expect(adopted).toHaveLength(1);
    expect(toTarget(s)).toContain('engaged');
    const j2 = await stored(s, 'j2');
    expect(j2.members.some((m) => m.ref.villageId === 'brod' && m.ref.personId === 13)).toBe(false);
  });
});

describe('stepJourneys – cizí stádo bez pasáka (plán 2026-12-08-captives-forest-herds, Úloha 14)', () => {
  it('kdo u cizího stáda stojí, dostane kusy – nárok i předání jednou', async () => {
    const s = await setup({ guard: true });
    s.deps.fightDelivery = {
      ...s.deps.fightDelivery!,
      adoption: { journeys: s.journeys, world, journeyStart: () => Promise.resolve(null) },
    };
    // výprava j1 (Lhota) nechala 6 ovcí bez pasáka 3 m od lidí Brodu (j2 u x = 85)
    const j1 = await stored(s, 'j1');
    const id = j1.nextId;
    j1.parties.push({ id, phase: 'out', arrivedTick: LAUNCH });
    j1.groups.push({
      ...j1.groups[0]!,
      id: id + 1,
      party: id,
      pos: { x: 88, z: 5 },
      goal: null,
      route: [],
      leg: null,
      arrived: true,
      strayTick: LAUNCH,
    });
    j1.animals = Array.from({ length: 6 }, (_, i) => ({
      id: id + 2 + i,
      species: 'sheep' as const,
      villageId: 'lhota',
      group: id + 1,
    }));
    j1.nextId = id + 8;
    s.journeys.rows.get('j1')!.state = JSON.stringify(j1);

    await rounds(s.deps, LAUNCH + 1, LAUNCH + 40);
    const kinds = s.journeys.intents.map((i) => [i.journeyId, i.byPlayer, i.body.kind]);
    expect(kinds.filter(([, , k]) => k === 'herd-claim')).toEqual([['j1', 'pa', 'herd-claim']]);
    expect(kinds.filter(([, , k]) => k === 'adopt')).toEqual([['j2', 'pb', 'adopt']]);
    expect((await stored(s, 'j1')).animals ?? []).toEqual([]);
    const j2 = await stored(s, 'j2');
    expect(j2.animals?.map((a) => [a.species, a.villageId])).toEqual(
      Array.from({ length: 6 }, () => ['sheep', 'brod']),
    );
    const herder = j2.members.find((m) => m.group === j2.animals![0]!.group);
    expect(herder?.ref.villageId).toBe('brod');
  });

  it('stádo bez pasáka na cestě domů jde kolem lidí Brodu – nárok i předání jednou', async () => {
    const s = await setup({ guard: true });
    s.deps.fightDelivery = {
      ...s.deps.fightDelivery!,
      adoption: { journeys: s.journeys, world, journeyStart: () => Promise.resolve(null) },
    };
    // výprava j1 (Lhota, x = 5): 6 ovcí bez pasáka jde od x = 130 domů – kolem lidí Brodu (j2 u x = 85)
    const j1 = await stored(s, 'j1');
    const id = j1.nextId;
    j1.parties.push({ id, phase: 'returning', arrivedTick: null });
    j1.groups.push({
      ...j1.groups[0]!,
      id: id + 1,
      party: id,
      pos: { x: 130, z: 5 },
      goal: { cell: CELL, pos: { x: 5, z: 5 } },
      route: [],
      leg: null,
      arrived: false,
    });
    j1.animals = Array.from({ length: 6 }, (_, i) => ({
      id: id + 2 + i,
      species: 'sheep' as const,
      villageId: 'lhota',
      group: id + 1,
    }));
    j1.nextId = id + 8;
    s.journeys.rows.get('j1')!.state = JSON.stringify(j1);

    await rounds(s.deps, LAUNCH + 1, LAUNCH + 240);
    const kinds = s.journeys.intents.map((i) => [i.journeyId, i.byPlayer, i.body.kind]);
    expect(kinds.filter(([, , k]) => k === 'herd-claim')).toEqual([['j1', 'pa', 'herd-claim']]);
    expect(kinds.filter(([, , k]) => k === 'adopt')).toEqual([['j2', 'pb', 'adopt']]);
    expect((await stored(s, 'j1')).animals ?? []).toEqual([]);
    const j2 = await stored(s, 'j2');
    expect(j2.animals?.map((a) => [a.species, a.villageId])).toEqual(
      Array.from({ length: 6 }, () => ['sheep', 'brod']),
    );
    const herder = j2.members.find((m) => m.group === j2.animals![0]!.group);
    expect(herder?.ref.villageId).toBe('brod');
  });
});

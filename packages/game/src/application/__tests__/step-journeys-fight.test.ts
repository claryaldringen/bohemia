import { describe, expect, it } from 'vitest';
import { kin, village } from '../../domain/village/__tests__/kin-fixtures';
import type { VillageState } from '../../domain/village/types';
import {
  msOfTick,
  newJourney,
  type FightTarget,
  type JourneyRecruit,
  type JourneyState,
} from '../../domain/war';
import { LAUNCH, MEADOW, SUMMER, world } from '../../domain/war/__tests__/campaign-fixtures';
import { stepJourneys, type StepJourneysDeps } from '../step-journeys';
import { InMemoryCampaignLock } from './in-memory-campaigns';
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
  target: FightTarget;
}

/** Lhota (rod hráče `pa`, lidé 1–3 u x = 5) a Brod (rod `pb`, lidé 11 a 12 u x = 85) na jedné mapě. */
async function setup(): Promise<Setup> {
  const houses = new InMemoryHouses();
  const old = new Date(msOfTick(LAUNCH, world) - 60 * DAY_MS);
  const a = await houses.create({ playerId: 'pa', kind: 'player', createdAt: old });
  const b = await houses.create({ playerId: 'pb', kind: 'player', createdAt: old });
  const villages = new InMemoryVillages();
  for (const [id, ids] of [
    ['lhota', [1, 2, 3]],
    ['brod', [11, 12]],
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
    ['j2', 'pb', b.id, 'brod', 85, [11, 12]],
  ] as const) {
    await journeys.create(
      newJourney(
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
      ),
    );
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
  await journeys.addIntent('j1', {
    tick: LAUNCH + 2,
    byPlayer: 'pa',
    body: { kind: 'attack', target },
  });
  return { deps, journeys, wars, target };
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

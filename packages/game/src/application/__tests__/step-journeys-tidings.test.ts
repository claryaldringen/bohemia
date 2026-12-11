import { describe, expect, it } from 'vitest';
import { kin, village } from '../../domain/village/__tests__/kin-fixtures';
import type { VillageState } from '../../domain/village/types';
import { dayOfTick, msOfTick, newJourney, type JourneyState } from '../../domain/war';
import { LAUNCH, MEADOW, SUMMER, world } from '../../domain/war/__tests__/campaign-fixtures';
import type { TidingFact } from '../../domain/world/tidings';
import type { CaravanRaidTrace } from '../caravan-raids';
import { stepJourneys, type StepJourneysDeps } from '../step-journeys';
import { InMemoryCampaignLock } from './in-memory-campaign-lock';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryKnowledge } from './in-memory-knowledge';
import { InMemoryNotices } from './in-memory-notices';
import { InMemoryPatrols } from './in-memory-patrols';
import { InMemoryVillages } from './in-memory-villages';

// Skupiny nesou zprávy ve workeru (news.md – Pravidla 2, Přepadení karavany, bod 2; plán zpráv –
// Úloha 7): hlouček výpravy Lhoty stojí na mapě Brodu – Brod dostane zprávy výpravy do schránky,
// výprava zná zprávy Brodu a stopy přepadení z úložiště karavan (`caravans.raids`).

const VINE: TidingFact = { kind: 'discovery', discovery: 'vineyard' };
const RAID: TidingFact = { kind: 'raid', cell: { x: 5, y: 5 }, day: SUMMER - 5 };
const TRACE: CaravanRaidTrace = { key: 'c1', cell: { x: 0, y: 0 }, day: SUMMER - 2 };

const man = (id: number): ReturnType<typeof kin> => kin({ id, age: 30, sex: 'male' }, SUMMER);

function villageOf(ids: number[], fact: TidingFact): VillageState {
  const v = village(ids.map(man), undefined, { lastDay: SUMMER + 30 });
  v.tidings = [{ fact, since: SUMMER - 10 }];
  return v;
}

interface Setup {
  deps: StepJourneysDeps;
  journeys: InMemoryJourneys;
  villages: InMemoryVillages;
}

/** Lhota (lidé 1–3) na mapě (1, 0); hlouček výpravy j1 stojí na mapě (0, 0) s Brodem. */
async function setup(old = false): Promise<Setup> {
  const villages = new InMemoryVillages();
  for (const [id, state] of [
    ['lhota', villageOf([1, 2, 3], VINE)],
    ['brod', villageOf([11, 12], RAID)],
  ] as const) {
    villages.records.set(id, { id, settlementId: `s-${id}`, name: id, state, version: 1 });
  }
  const journeys = new InMemoryJourneys();
  const state = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'pa',
      houseId: 'ha',
      home: { villageId: 'lhota', name: 'lhota', cell: { x: 1, y: 0 }, pos: { x: 5, z: 5 } },
      recruits: [1, 2, 3].map((personId) => ({
        ref: { villageId: 'lhota', personId },
        lord: false,
        strength: 1,
        fight: 50,
      })),
      startMs: msOfTick(LAUNCH, world),
    },
    world,
  );
  state.groups[0]!.cell = { x: 0, y: 0 };
  state.tidings = [{ fact: VINE, since: SUMMER }];
  if (old) delete state.tidings;
  await journeys.create(state);
  const deps: StepJourneysDeps = {
    journeys,
    campaignLock: new InMemoryCampaignLock(),
    cells: {
      mapOf: (cell) => Promise.resolve(cell.x === 0 ? { ...MEADOW, villageIds: ['brod'] } : MEADOW),
      villageMapOf: () => Promise.reject(new Error('jen výprava místní mřížky')),
    },
    villages,
    notices: new InMemoryNotices(),
    knowledge: new InMemoryKnowledge(),
    patrols: new InMemoryPatrols(),
    world,
    caravanWorld: {
      caravans: {
        active: () => Promise.resolve([]),
        maps: () => Promise.resolve([]),
        raids: () => Promise.resolve([TRACE]),
      },
      worldSeed: 1,
    },
  };
  return { deps, journeys, villages };
}

/** Kolo smyčky na začátek příštího dne, a ještě jedno o takt dál (bod se uloží po doručení). */
async function nextDay(deps: StepJourneysDeps): Promise<void> {
  const day = dayOfTick(LAUNCH, world);
  let end = LAUNCH;
  while (dayOfTick(end, world) <= day) end++;
  for (const tick of [end + 1, end + 2]) {
    await stepJourneys(deps, { nowMs: msOfTick(tick, world) });
  }
}

const tidingsTo = (s: Setup, villageId: string): unknown[] =>
  s.villages.inbox.events
    .filter((e) => e.villageId === villageId && e.body.kind === 'tidings')
    .map((e) => e.body);

const stored = async (s: Setup): Promise<JourneyState> =>
  (await s.journeys.checkpoint('j1'))!.state;

describe('stepJourneys – skupiny nesou zprávy (plán zpráv, Úloha 7)', () => {
  it('Brod slyší vinici jednou za den, výprava zná přepadení Brodu i ze stop na mapě', async () => {
    const s = await setup();
    await nextDay(s.deps);
    const traced: TidingFact = { kind: 'raid', cell: TRACE.cell, day: TRACE.day };
    // Brod se dozví i přepadení, které výprava zná ze stop na jeho mapě; den po dni znovu (stav
    // Brodu je v testu stejný)
    const heard = { kind: 'tidings', tidings: [VINE, traced], source: 'group' };
    expect(tidingsTo(s, 'brod')).toEqual([heard, heard]);
    const facts = (await stored(s)).tidings?.map((t) => t.fact);
    expect(facts).toContainEqual(RAID);
    expect(facts).toContainEqual(traced);
  });

  it('výprava z doby před zprávami nic nenese a stopy nečte', async () => {
    const s = await setup(true);
    let read = 0;
    s.deps.caravanWorld!.caravans.raids = () => {
      read++;
      return Promise.resolve([TRACE]);
    };
    await nextDay(s.deps);
    expect(tidingsTo(s, 'brod')).toEqual([]);
    expect((await stored(s)).tidings).toBeUndefined();
    expect(read).toBe(0);
  });
});

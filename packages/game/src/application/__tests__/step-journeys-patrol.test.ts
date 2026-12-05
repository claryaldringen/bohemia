import { describe, expect, it } from 'vitest';
import { kin, village } from '../../domain/village/__tests__/kin-fixtures';
import type { VillageState } from '../../domain/village/types';
import {
  INTENT_LEAD_TICKS,
  msOfTick,
  newJourney,
  WAR,
  type JourneyIntentBody,
  type JourneyState,
  type PatrolSettings,
} from '../../domain/war';
import { LAUNCH, SUMMER, MEADOW, world } from '../../domain/war/__tests__/campaign-fixtures';
import type { JourneyCells } from '../campaigns';
import { stepJourneys, type StepJourneysDeps } from '../step-journeys';
import { InMemoryCampaignLock } from './in-memory-campaigns';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryKnowledge } from './in-memory-knowledge';
import { InMemoryNotices } from './in-memory-notices';
import { InMemoryPatrols } from './in-memory-patrols';
import { InMemoryVillages } from './in-memory-villages';

// Registr hlídek v kole workeru (plán 2026-12-05-patrols – Úloha 2, Review Focus 1): uložený bod
// výjezdu srovná registr – hlídka, která se pohne nebo skončí, z registru hned zmizí.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
/** Místo hlídky na domovské mapě. */
const SPOT = { x: 105, z: 5 };
/** Mýto 5 mincí dovnitř, ven volno. */
const TOLL: PatrolSettings = {
  inward: { blocked: true, feeCoins: 5, ownPass: true },
  outward: { blocked: false, feeCoins: 0, ownPass: true },
};
/** Takt, kdy skupina dávno stojí v SPOT. */
const THERE = LAUNCH + 200;

const HOME_STATE: VillageState = village(
  [1, 2].map((id) => kin({ id, age: 30, sex: 'male' })),
  undefined,
  { lastDay: SUMMER + 30 },
);

interface Setup {
  deps: StepJourneysDeps;
  journeys: InMemoryJourneys;
  villages: InMemoryVillages;
  patrols: InMemoryPatrols;
}

function setup(): Setup {
  const journeys = new InMemoryJourneys();
  const villages = new InMemoryVillages();
  villages.records.set('lhota', {
    id: 'lhota',
    settlementId: 's-lhota',
    name: 'Lhota',
    state: HOME_STATE,
    version: 1,
  });
  const patrols = new InMemoryPatrols();
  const cells: JourneyCells = {
    mapOf: () => Promise.resolve(MEADOW),
    villageMapOf: () => Promise.reject(new Error('jen výprava místní mřížky')),
  };
  const deps: StepJourneysDeps = {
    journeys,
    campaignLock: new InMemoryCampaignLock(),
    cells,
    villages,
    notices: new InMemoryNotices(),
    knowledge: new InMemoryKnowledge(),
    patrols,
    world,
    atWar: () => Promise.resolve(false),
  };
  return { deps, journeys, villages, patrols };
}

function journey(): JourneyState {
  return newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'pa',
      houseId: 'h-pa',
      home: HOME,
      recruits: [1, 2].map((personId) => ({
        ref: { villageId: 'lhota', personId },
        lord: personId === 1,
        strength: 2,
        fight: 50,
      })),
      startMs: msOfTick(LAUNCH, world),
      order: { kind: 'go', pos: SPOT },
    },
    world,
  );
}

/** Kola smyčky po 4 taktech od `from` do `to`; výsledky kol. */
async function rounds(deps: StepJourneysDeps, from: number, to: number): Promise<string[]> {
  const outcomes: string[] = [];
  for (let tick = from; tick <= to; tick += 4) {
    for (const r of await stepJourneys(deps, { nowMs: msOfTick(tick, world) })) {
      outcomes.push(r.outcome);
    }
  }
  return outcomes;
}

/** Záměr hráče výjezdu v taktu `tick`. */
async function intent(s: Setup, tick: number, body: JourneyIntentBody): Promise<void> {
  expect(await s.journeys.addIntent('j1', { tick, byPlayer: 'pa', body })).not.toBeNull();
}

/** Výjezd stojí v SPOT a od taktu THERE + lead hlídá s mýtem; kola do `THERE + 40`. */
async function guarding(s: Setup): Promise<void> {
  await s.journeys.create(journey());
  await rounds(s.deps, LAUNCH + 1, THERE);
  expect(await s.patrols.onCells([HOME.cell])).toEqual([]);
  await intent(s, THERE + INTENT_LEAD_TICKS, { kind: 'patrol', settings: TOLL });
  await rounds(s.deps, THERE + 4, THERE + 40);
}

describe('registr hlídek v kole výjezdů', () => {
  it('uložený bod srovná registr', async () => {
    const s = setup();
    await guarding(s);
    const state = (await s.journeys.checkpoint('j1'))!.state;
    const group = state.groups[0]!;
    const point = {
      key: `j1:${group.id}`,
      journeyId: 'j1',
      homeVillageId: 'lhota',
      houseId: 'h-pa',
      playerId: 'pa',
      partyId: group.party,
      groupId: group.id,
      cell: HOME.cell,
      pos: SPOT,
      sightM: WAR.sight.openM,
      target: { x: 0, z: 0 },
      settings: TOLL,
    };
    expect(state.parties[0]!.patrol).toEqual(TOLL);
    expect(await s.patrols.onCells([HOME.cell])).toEqual([point]);
    expect(await s.patrols.onCells([{ x: 1, y: 0 }])).toEqual([]);
    expect(await s.patrols.ofVillage('lhota')).toEqual([point]);
    expect(await s.patrols.ofVillage('jina')).toEqual([]);
  });

  it('rozkaz smaže body hlídky', async () => {
    const s = setup();
    await guarding(s);
    expect(await s.patrols.onCells([HOME.cell])).toHaveLength(1);
    await intent(s, THERE + 44 + INTENT_LEAD_TICKS, {
      kind: 'order',
      order: { kind: 'go', pos: { x: 205, z: 5 } },
    });
    await rounds(s.deps, THERE + 44, THERE + 60);
    expect((await s.journeys.checkpoint('j1'))!.state.parties[0]!.patrol).toBeUndefined();
    expect(await s.patrols.onCells([HOME.cell])).toEqual([]);
  });

  it('konec výpravy smaže body (domovská ves zanikla)', async () => {
    const s = setup();
    await guarding(s);
    expect(await s.patrols.ofVillage('lhota')).toHaveLength(1);
    s.villages.records.delete('lhota');
    const outcomes = await rounds(s.deps, THERE + 44, THERE + 500);
    expect(outcomes).not.toContain('failed');
    const state = (await s.journeys.checkpoint('j1'))!.state;
    expect(state.phase).toBe('done');
    // hlídání ve stavu zůstalo, výprava ale skončila
    expect(state.parties[0]!.patrol).toEqual(TOLL);
    expect(await s.patrols.onCells([HOME.cell])).toEqual([]);
    expect(await s.patrols.ofVillage('lhota')).toEqual([]);
  });

  it('chyba registru – výsledek kola failed, bod je uložený', async () => {
    const s = setup();
    await s.journeys.create(journey());
    await rounds(s.deps, LAUNCH + 1, THERE);
    s.patrols.syncJourney = (): Promise<void> => Promise.reject(new Error('registr'));
    await intent(s, THERE + INTENT_LEAD_TICKS, { kind: 'patrol', settings: TOLL });
    const outcomes = await rounds(s.deps, THERE + 4, THERE + 8);
    expect(outcomes).toContain('failed');
    expect((await s.journeys.checkpoint('j1'))!.state.parties[0]!.patrol).toEqual(TOLL);
  });
});

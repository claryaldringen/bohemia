import { describe, expect, it } from 'vitest';
import { kin, village } from '../../domain/village/__tests__/kin-fixtures';
import type { VillageState } from '../../domain/village/types';
import {
  INTENT_LEAD_TICKS,
  msOfTick,
  newJourney,
  tollPlaceOf,
  WAR,
  type JourneyIntentBody,
  type JourneyOrder,
  type JourneyState,
  type PatrolSettings,
} from '../../domain/war';
import { LAUNCH, SUMMER, MEADOW, world } from '../../domain/war/__tests__/war-fixtures';
import type { JourneyCells } from '../campaigns';
import { stepJourneys, type StepJourneysDeps } from '../step-journeys';
import { InMemoryCampaignLock } from './in-memory-campaign-lock';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryKnowledge } from './in-memory-knowledge';
import { InMemoryNotices } from './in-memory-notices';
import { InMemoryPatrols, testPatrol } from './in-memory-patrols';
import { InMemoryVillages } from './in-memory-villages';

// Registr hlídek v kole workeru (plán 2026-12-05-patrols – Úloha 2, Review Focus 1): uložený bod
// výjezdu srovná registr – hlídka, která se pohne nebo skončí, z registru hned zmizí. Úplné
// uzavření domovské vsi hlídkami (Úloha 6, Review Focus 5) – změna jde do schránky vsi.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
/** Místo hlídky na domovské mapě. */
const SPOT = { x: 105, z: 5 };
/** Mýto 5 mincí dovnitř, ven volno. */
const TOLL: PatrolSettings = {
  inward: { blocked: true, feeCoins: 5, ownPass: true },
  outward: { blocked: false, feeCoins: 0, ownPass: true },
};
/** Úplné uzavření – oba směry blokované, vlastní neprojdou (Rozhodnutí plánu 10). */
const SHUT: PatrolSettings = {
  inward: { blocked: true, feeCoins: 1000, ownPass: false },
  outward: { blocked: true, feeCoins: 1000, ownPass: false },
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
  };
  return { deps, journeys, villages, patrols };
}

function journey(order: JourneyOrder = { kind: 'go', pos: SPOT }): JourneyState {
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
      order,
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

/** Výjezd stojí v SPOT a od taktu THERE + lead hlídá (výchozí s mýtem); kola do `THERE + 40`. */
async function guarding(s: Setup, settings: PatrolSettings = TOLL): Promise<void> {
  await s.journeys.create(journey());
  await rounds(s.deps, LAUNCH + 1, THERE);
  expect(await s.patrols.onCells([HOME.cell])).toEqual([]);
  await intent(s, THERE + INTENT_LEAD_TICKS, { kind: 'patrol', settings });
  await rounds(s.deps, THERE + 4, THERE + 40);
}

/** Zápisy úplného uzavření ve schránce Lhoty (`patrol-closure`) v pořadí zápisu. */
function closures(s: Setup): { closed: boolean; by: string }[] {
  return s.villages.inbox.events.flatMap((e) =>
    e.villageId === 'lhota' && e.body.kind === 'patrol-closure'
      ? [{ closed: e.body.closed, by: e.body.by }]
      : [],
  );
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
      members: [1, 2],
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

describe('úplné uzavření vsi hlídkou (Úloha 6)', () => {
  it('hlídka s úplným uzavřením na mapě vsi ves zavře – jeden zápis', async () => {
    const s = setup();
    await guarding(s, SHUT);
    expect(closures(s)).toEqual([{ closed: true, by: 'lord' }]);
    const event = s.villages.inbox.events.find((e) => e.body.kind === 'patrol-closure')!;
    const state = (await s.journeys.checkpoint('j1'))!.state;
    // den taktu bodu – ves je dopočítaná dál, zápis připadne na její první nespočítaný den
    expect(state.day).toBeLessThan(HOME_STATE.lastDay);
    expect(event.day).toBe(HOME_STATE.lastDay + 1);
  });

  it('mýto ani nastavení bez blokování ves nezavře', async () => {
    const s = setup();
    await guarding(s);
    expect(closures(s)).toEqual([]);
  });

  it('hlídka na cizí mapě ves nezavře', async () => {
    const s = setup();
    await s.journeys.create(journey({ kind: 'go', pos: { x: -655, z: 5 }, cell: { x: 1, y: 0 } }));
    let tick = LAUNCH + 1;
    for (; tick < LAUNCH + 6000; tick += 40) {
      await stepJourneys(s.deps, { nowMs: msOfTick(tick, world) });
      const group = (await s.journeys.checkpoint('j1'))!.state.groups[0]!;
      if (group.cell.x === 1 && group.arrived) break;
    }
    await intent(s, tick + INTENT_LEAD_TICKS, { kind: 'patrol', settings: SHUT });
    await rounds(s.deps, tick + 4, tick + 40);
    expect(await s.patrols.onCells([{ x: 1, y: 0 }])).toHaveLength(1);
    expect(closures(s)).toEqual([]);
  });

  it('odvolaná hlídka ves otevře', async () => {
    const s = setup();
    await guarding(s, SHUT);
    await intent(s, THERE + 44 + INTENT_LEAD_TICKS, { kind: 'order', order: { kind: 'home' } });
    await rounds(s.deps, THERE + 44, THERE + 60);
    expect(await s.patrols.ofVillage('lhota')).toEqual([]);
    expect(closures(s)).toEqual([
      { closed: true, by: 'lord' },
      { closed: false, by: 'lord' },
    ]);
  });

  it('hlídka odvolaná válkou ves otevře (Review Focus 5)', async () => {
    const s = setup();
    await guarding(s, SHUT);
    await intent(s, THERE + 44 + INTENT_LEAD_TICKS, { kind: 'recall', cells: [HOME.cell] });
    await rounds(s.deps, THERE + 44, THERE + 60);
    expect(closures(s)).toEqual([
      { closed: true, by: 'lord' },
      { closed: false, by: 'lord' },
    ]);
  });

  it('druhá hlídka vsi drží ves zavřenou – příchod ani odchod další nic nepíše', async () => {
    const s = setup();
    await s.journeys.create(journey());
    await rounds(s.deps, LAUNCH + 1, THERE);
    await s.patrols.syncJourney('j0', [
      {
        ...testPatrol({ journeyId: 'j0', homeVillageId: 'lhota', cell: HOME.cell, feeCoins: 9 }),
        settings: SHUT,
      },
    ]);
    await intent(s, THERE + INTENT_LEAD_TICKS, { kind: 'patrol', settings: SHUT });
    await rounds(s.deps, THERE + 4, THERE + 40);
    expect(await s.patrols.ofVillage('lhota')).toHaveLength(2);
    await intent(s, THERE + 44 + INTENT_LEAD_TICKS, { kind: 'order', order: { kind: 'home' } });
    await rounds(s.deps, THERE + 44, THERE + 60);
    expect(closures(s)).toEqual([]);
  });
});

describe('výprava pěšky u hlídky z registru (Úloha 11)', () => {
  it('hlouček zaplatí cizí hlídce na cestě – mince z domova, mýto vsi hlídky', async () => {
    const s = setup();
    const rich: VillageState = { ...HOME_STATE, coins: 20 };
    s.villages.records.set('lhota', { ...s.villages.records.get('lhota')!, state: rich });
    s.villages.records.set('brod', {
      id: 'brod',
      settlementId: 's-brod',
      name: 'Brod',
      state: HOME_STATE,
      version: 1,
    });
    const toll = testPatrol({
      journeyId: 'j9',
      homeVillageId: 'brod',
      cell: HOME.cell,
      feeCoins: 5,
      pos: { x: 155, z: 5 },
    });
    await s.patrols.syncJourney('j9', [toll]);
    await s.journeys.create(journey({ kind: 'go', pos: { x: 405, z: 5 } }));
    await rounds(s.deps, LAUNCH + 1, LAUNCH + 500);
    const tolls = s.villages.inbox.events.flatMap((e) =>
      e.body.kind === 'toll-paid' || e.body.kind === 'toll-spent'
        ? [{ villageId: e.villageId, body: e.body }]
        : [],
    );
    expect(tolls).toEqual([
      // vsi hlídky pošle mince Lhota sama, až je zapíše (odchozí schránka – jen skutečně ubrané)
      {
        villageId: 'lhota',
        body: {
          kind: 'toll-spent',
          key: toll.key,
          coins: 5,
          to: {
            villageId: 'brod',
            ref: expect.stringMatching(/^journey:j1:\d+:paid:/),
            key: 'journey:j1',
            at: tollPlaceOf(toll),
          },
        },
      },
    ]);
    const state = (await s.journeys.checkpoint('j1'))!.state;
    expect(state.groups[0]).toMatchObject({ pos: { x: 405, z: 5 }, arrived: true });
  });
});

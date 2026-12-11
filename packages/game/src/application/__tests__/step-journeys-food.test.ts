import { describe, expect, it } from 'vitest';
import { kin, village } from '../../domain/village/__tests__/kin-fixtures';
import type { VillageState } from '../../domain/village/types';
import { dayOfTick, msOfTick, newJourney, type JourneyState } from '../../domain/war';
import { LAUNCH, MEADOW, SUMMER, world } from '../../domain/war/__tests__/campaign-fixtures';
import { stepJourneys, type StepJourneysDeps } from '../step-journeys';
import { InMemoryCampaignLock } from './in-memory-campaign-lock';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryKnowledge } from './in-memory-knowledge';
import { InMemoryNotices } from './in-memory-notices';
import { InMemoryPatrols } from './in-memory-patrols';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryVillages } from './in-memory-villages';

// Doplnění jídla po cestě ve workeru (groups.md – bod 22; plán 2026-12-06-groups – Úloha B1b):
// kolo dá kroku výpravy rody, u kterých smí brát (vlastní rod, pán a vazalové s živou dohodou –
// `foodHouses`), rod vsi bere z portu varování; ves pána dostane `journey-food` se `spare`, cizí ves
// bez dohody nic.

const DAY_MS = 86_400_000;
/** Denní potřeba dospělého (kg obilí). */
const ADULT = 180 / 365;

const man = (id: number): ReturnType<typeof kin> => kin({ id, age: 30, sex: 'male' }, SUMMER);

function villageOf(ids: number[], storesKg: number): VillageState {
  const v = village(ids.map(man), undefined, { lastDay: SUMMER + 30 });
  v.storesKg = storesKg;
  return v;
}

interface Setup {
  deps: StepJourneysDeps;
  journeys: InMemoryJourneys;
  villages: InMemoryVillages;
  vassalages: InMemoryVassalages;
  a: string;
  b: string;
}

/**
 * Lhota (rod hráče `pa`, lidé 1–3) leží na mapě (1, 0); hlouček výpravy j1 stojí na mapě (0, 0)
 * s Brodem (rod `pb`, plná sýpka) a každý má jídlo na den.
 */
async function setup(): Promise<Setup> {
  const houses = new InMemoryHouses();
  const old = new Date(msOfTick(LAUNCH, world) - 60 * DAY_MS);
  const a = await houses.create({ playerId: 'pa', kind: 'player', createdAt: old });
  const b = await houses.create({ playerId: 'pb', kind: 'player', createdAt: old });
  const villages = new InMemoryVillages();
  for (const [id, state] of [
    ['lhota', villageOf([1, 2, 3], 0)],
    ['brod', villageOf([11, 12], 20_000)],
  ] as const) {
    villages.records.set(id, { id, settlementId: `s-${id}`, name: id, state, version: 1 });
  }
  const journeys = new InMemoryJourneys();
  const state = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'pa',
      houseId: a.id,
      home: { villageId: 'lhota', name: 'lhota', cell: { x: 1, y: 0 }, pos: { x: 5, z: 5 } },
      recruits: [1, 2, 3].map((personId) => ({
        ref: { villageId: 'lhota', personId },
        lord: false,
        strength: 1,
        fight: 50,
        foodKg: ADULT,
      })),
      startMs: msOfTick(LAUNCH, world),
    },
    world,
  );
  state.groups[0]!.cell = { x: 0, y: 0 };
  await journeys.create(state);
  const vassalages = new InMemoryVassalages();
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
    houses,
    vassalages,
    alarmOwners: {
      ownerOf: (id) =>
        Promise.resolve(
          id === 'brod'
            ? { playerId: 'pb', npc: false, houseId: b.id }
            : { playerId: 'pa', npc: false, houseId: a.id },
        ),
      refugeHostsOf: () => Promise.resolve([]),
      domainOf: () => Promise.resolve([]),
    },
  };
  return { deps, journeys, villages, vassalages, a: a.id, b: b.id };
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

const foodTo = (s: Setup, villageId: string): unknown[] =>
  s.villages.inbox.events
    .filter((e) => e.villageId === villageId && e.body.kind === 'journey-food')
    .map((e) => e.body);

const stored = async (s: Setup): Promise<JourneyState> =>
  (await s.journeys.checkpoint('j1'))!.state;

describe('stepJourneys – doplnění jídla ve vsích pána a vazalů (bod 22, Úloha B1b)', () => {
  it('Brod rodu pána s živou dohodou – skupina si doplní 10 dní, Brod dostane journey-food se spare', async () => {
    const s = await setup();
    await s.vassalages.create({
      lordHouseId: s.b,
      vassalHouseId: s.a,
      terms: {},
      origin: 'negotiation',
      sinceAt: new Date(msOfTick(LAUNCH, world) - DAY_MS),
      sinceDay: SUMMER,
    });
    await nextDay(s.deps);
    expect(foodTo(s, 'brod')).toEqual([
      { kind: 'journey-food', journeyId: 'j1', kg: expect.closeTo(3 * 9 * ADULT, 6), spare: true },
    ]);
    expect(foodTo(s, 'lhota')).toEqual([]);
    for (const m of (await stored(s)).members) expect(m.foodKg).toBeCloseTo(9 * ADULT, 9);
  });

  // Martin 11. 12. 2026: „Pán mého pána je i můj pán. Vazalství je strom.“
  it('Brod rodu pána mého pána – skupina si doplní jídlo i tam', async () => {
    const s = await setup();
    const since = { terms: {}, origin: 'negotiation' as const, sinceDay: SUMMER };
    const at = new Date(msOfTick(LAUNCH, world) - DAY_MS);
    await s.vassalages.create({ lordHouseId: 'stred', vassalHouseId: s.a, sinceAt: at, ...since });
    await s.vassalages.create({ lordHouseId: s.b, vassalHouseId: 'stred', sinceAt: at, ...since });
    await nextDay(s.deps);
    expect(foodTo(s, 'brod')).toEqual([
      { kind: 'journey-food', journeyId: 'j1', kg: expect.closeTo(3 * 9 * ADULT, 6), spare: true },
    ]);
  });

  it('Brod rodu vazala mého vazala – skupina si doplní jídlo i tam', async () => {
    const s = await setup();
    const since = { terms: {}, origin: 'negotiation' as const, sinceDay: SUMMER };
    const at = new Date(msOfTick(LAUNCH, world) - DAY_MS);
    await s.vassalages.create({ lordHouseId: s.a, vassalHouseId: 'stred', sinceAt: at, ...since });
    await s.vassalages.create({ lordHouseId: 'stred', vassalHouseId: s.b, sinceAt: at, ...since });
    await nextDay(s.deps);
    expect(foodTo(s, 'brod')).toEqual([
      { kind: 'journey-food', journeyId: 'j1', kg: expect.closeTo(3 * 9 * ADULT, 6), spare: true },
    ]);
  });

  it('Brod cizího rodu (dohoda ukončená) – nic; skupina vyjí, co nesla', async () => {
    const s = await setup();
    const v = await s.vassalages.create({
      lordHouseId: s.b,
      vassalHouseId: s.a,
      terms: {},
      origin: 'negotiation',
      sinceAt: new Date(msOfTick(LAUNCH, world) - DAY_MS),
      sinceDay: SUMMER,
    });
    await s.vassalages.end(v.id, 'renounced', new Date(msOfTick(LAUNCH, world)));
    await nextDay(s.deps);
    expect(foodTo(s, 'brod')).toEqual([]);
    for (const m of (await stored(s)).members) expect(m.foodKg).toBe(0);
  });
});

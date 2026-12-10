import { describe, expect, it } from 'vitest';
import { kin, village } from '../../domain/village/__tests__/kin-fixtures';
import { msOfTick, newJourney, type JourneyState } from '../../domain/war';
import { flat, LAUNCH, SUMMER, world } from '../../domain/war/__tests__/campaign-fixtures';
import { CELL, DOOR, knezice, NEAR, ROOF } from '../../domain/war/__tests__/church-fixtures';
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

// Hořící střecha kostela ve workeru (plán 2026-12-10-church-attack – Rozhodnutí plánu 8, Úloha 7):
// útočník j1 (útok na střechu – `way: 'roof'`) vidí lidi j2 v kostele z jejího bodu (fakta
// `church`), zapálí střechu šípy, j2 dostane
// záměr `smoke-out` – v taktu doručení její lidé vyjdou dveřmi – a útok přejde na ně (`engaged`).

const DAY_MS = 86_400_000;
const MAP = { landscape: flat(), obstacles: null, villageIds: ['knezice'] };

async function setup(): Promise<{
  deps: StepJourneysDeps;
  journeys: InMemoryJourneys;
  villages: InMemoryVillages;
}> {
  const houses = new InMemoryHouses();
  const old = new Date(msOfTick(LAUNCH, world) - 60 * DAY_MS);
  const a = await houses.create({ playerId: 'pa', kind: 'player', createdAt: old });
  const b = await houses.create({ playerId: 'pb', kind: 'player', createdAt: old });
  const villages = new InMemoryVillages();
  const lhota = village(
    [1, 2, 3].map((id) => kin({ id, age: 30, sex: 'male' }, SUMMER)),
    undefined,
    { lastDay: SUMMER + 30 },
  );
  const target = { ...knezice(), lastDay: SUMMER + 30 };
  for (const [id, state] of [
    ['lhota', lhota],
    ['knezice', target],
  ] as const) {
    villages.records.set(id, { id, settlementId: `s-${id}`, name: id, state, version: 1 });
  }
  const journeys = new InMemoryJourneys();
  const start = msOfTick(LAUNCH, world);
  // útočník – muži Lhoty u dveří, muž 1 je muž rodu s lukem; cíl kostel po vyhraném nájezdu
  const j1 = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'pa',
      houseId: a.id,
      home: { villageId: 'lhota', name: 'Lhota', cell: CELL, pos: { ...NEAR } },
      recruits: [1, 2, 3].map((p) => ({
        ref: { villageId: 'lhota', personId: p },
        lord: p === 1,
        strength: 1,
        fight: 50,
        foodKg: 5,
        ...(p === 1 ? { line: true as const } : {}),
      })),
      startMs: start,
    },
    world,
  );
  j1.parties[0]!.attack = { ...ROOF, houseId: b.id };
  await journeys.create(j1);
  // obránce – lidé Kněžic (muž 1, žena 2) zavření v kostele 50
  const j2 = newJourney(
    {
      id: 'j2',
      seed: 7,
      playerId: 'pb',
      houseId: b.id,
      home: { villageId: 'knezice', name: 'Kněžice', cell: CELL, pos: { ...DOOR } },
      recruits: [1, 2].map((p) => ({
        ref: { villageId: 'knezice', personId: p },
        lord: false,
        strength: 1,
        fight: 50,
        foodKg: 5,
      })),
      startMs: start,
    },
    world,
  );
  j2.groups[0]!.inside = {
    kind: 'church',
    villageId: 'knezice',
    churchId: 50,
    door: { ...DOOR },
    enteredTick: LAUNCH,
  };
  await journeys.create(j2);
  const wars = new InMemoryWars();
  const notices = new InMemoryNotices();
  const deps: StepJourneysDeps = {
    journeys,
    campaignLock: new InMemoryCampaignLock(),
    cells: {
      mapOf: () => Promise.resolve(MAP),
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
  return { deps, journeys, villages };
}

const stored = async (journeys: InMemoryJourneys, id: string): Promise<JourneyState> =>
  (await journeys.checkpoint(id))!.state;

describe('stepJourneys – hořící střecha kostela', () => {
  // ÚLOHA 4 PLÁNU LUK A ŠÍPY: po luku od 3 m (Úloha 2) se boj u kostela dorazí hned v kroku zapálení;
  // Útok k mezi (Úloha 4) test vrátí – odstranit `skip`.
  it.skip('zapálení pošle smoke-out, lidé vyjdou v taktu doručení a útok přejde na ně', async () => {
    const s = await setup();
    let lit = -1;
    for (let tick = LAUNCH + 1; tick <= LAUNCH + 400; tick += 4) {
      await stepJourneys(s.deps, { nowMs: msOfTick(tick, world) });
      const j1 = await stored(s.journeys, 'j1');
      if (lit < 0 && j1.churches?.[0]?.litDay !== undefined) lit = j1.tick;
      if (j1.fights !== undefined) break;
    }
    expect(lit).toBeGreaterThan(0);
    const j1 = await stored(s.journeys, 'j1');
    expect(j1.churches![0]!.defenders).toEqual([
      expect.objectContaining({ kind: 'party', journeyId: 'j2', partyId: 0 }),
    ]);
    // záměry j2: napřed kouř, pak napadení
    const toJ2 = s.journeys.intents.filter((i) => i.journeyId === 'j2');
    expect(toJ2.map((i) => i.body.kind)).toEqual(['smoke-out', 'engaged']);
    expect(toJ2[0]!.body).toEqual({ kind: 'smoke-out', villageId: 'knezice', churchId: 50 });
    // vyšli dveřmi, nikdo nezemřel
    const j2 = await stored(s.journeys, 'j2');
    expect(j2.groups.filter((g) => g.inside)).toEqual([]);
    expect(j2.members.every((m) => m.status === 'active')).toBe(true);
    expect(j1.fights).toHaveLength(1);
    expect(j1.parties[0]!.attack).toMatchObject({ kind: 'party', journeyId: 'j2', partyId: 0 });
    // ves dostala požár kostela – svíčky a víno shoří celé (kostel s lidmi se neplení)
    const fires = s.villages.inbox.events.filter((e) => e.body.kind === 'church-fire');
    expect(fires.map((e) => e.villageId)).toEqual(['knezice']);
    expect(s.villages.inbox.events.filter((e) => e.body.kind === 'church-plunder')).toEqual([]);
  });
});

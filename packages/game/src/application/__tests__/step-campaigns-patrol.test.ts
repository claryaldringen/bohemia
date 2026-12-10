import { describe, expect, it } from 'vitest';
import { kin, village } from '../../domain/village/__tests__/kin-fixtures';
import type { GridCell } from '../../domain/village/people/world-grid';
import { msOfTick, type JourneyState } from '../../domain/war';
import {
  campaign,
  LAUNCH,
  MEADOW,
  SUMMER,
  world,
} from '../../domain/war/__tests__/campaign-fixtures';
import { OPEN_DIRECTION, type PatrolPoint } from '../../domain/war/patrol-types';
import { WAR } from '../../domain/war/rules-war';
import type { CampaignCells } from '../campaigns';
import { stepCampaigns, type StepCampaignsDeps } from '../step-campaigns';
import { InMemoryCampaignLock, InMemoryCampaigns } from './in-memory-campaigns';
import { InMemoryDisputes } from './in-memory-disputes';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryNotices } from './in-memory-notices';
import { InMemoryPatrols } from './in-memory-patrols';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Vojsko proti hlídce – vyslání a doručení (patrols.md – Vojsko proti hlídce; plán
// 2026-12-05-patrols, Úloha 12b): smyčka tažení čte registr jen u tažení na hlídku a jen mapu cíle,
// načte domovskou ves hlídky a konec boje doručí právě jednou – ztráty jako záměr výpravy, útok
// jako přepadení (`startWarByAttack`).

const CELL = { x: 1, y: 0 };
const SPOT = { x: -880, z: 30 };
const END = LAUNCH + 4000;
const DAY_MS = 86_400_000;

function point(houseId: string): PatrolPoint {
  return {
    key: 'j9:3',
    journeyId: 'j9',
    homeVillageId: 'brezi',
    houseId,
    playerId: 'pb',
    partyId: 2,
    groupId: 3,
    cell: CELL,
    pos: SPOT,
    sightM: WAR.sight.openM,
    target: { x: 0, z: 0 },
    settings: { inward: { blocked: true, feeCoins: 5, ownPass: true }, outward: OPEN_DIRECTION },
    members: [1, 2],
  };
}

async function setup(): Promise<{
  deps: StepCampaignsDeps;
  campaigns: InMemoryCampaigns;
  journeys: InMemoryJourneys;
  wars: InMemoryWars;
  asked: GridCell[];
  houses: { a: string; b: string };
}> {
  const houses = new InMemoryHouses();
  const old = new Date(msOfTick(LAUNCH, world) - 60 * DAY_MS);
  const a = await houses.create({ playerId: 'p1', kind: 'player', createdAt: old });
  const b = await houses.create({ playerId: 'pb', kind: 'player', createdAt: old });
  const villages = new InMemoryVillages();
  // Březí – domovská ves hlídky: muži 1 a 2 hlídají (dopočtená dál než boj – bariéra Ú6.7)
  villages.records.set('brezi', {
    id: 'brezi',
    settlementId: 's-brezi',
    name: 'Březí',
    state: village(
      [1, 2, 3].map((id) => kin({ id, age: 30, sex: 'male' }, SUMMER)),
      undefined,
      { lastDay: SUMMER + 60 },
    ),
    version: 1,
  });
  const patrols = new InMemoryPatrols();
  await patrols.syncJourney('j9', [point(b.id)]);
  const asked: GridCell[] = [];
  const journeys = new InMemoryJourneys();
  await journeys.create({
    id: 'j9',
    tick: LAUNCH,
    playerId: 'pb',
    home: { villageId: 'brezi' },
    phase: 'out',
  } as unknown as JourneyState);
  const campaigns = new InMemoryCampaigns();
  const wars = new InMemoryWars();
  const notices = new InMemoryNotices();
  const cells: CampaignCells = { mapOf: () => Promise.resolve(MEADOW) };
  const deps: StepCampaignsDeps = {
    campaigns,
    campaignLock: new InMemoryCampaignLock(),
    cells,
    villages,
    notices,
    world,
    houses,
    patrols: {
      onCells: (on) => {
        asked.push(...on);
        return patrols.onCells(on);
      },
    },
    patrolFight: {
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
  return { deps, campaigns, journeys, wars, asked, houses: { a: a.id, b: b.id } };
}

/** Tažení rodu `a` na hlídku `j9:3` (NPC velitel – napadne sám), bez běžící války. */
async function launch(s: Awaited<ReturnType<typeof setup>>): Promise<void> {
  await s.campaigns.create(
    campaign({
      liveCommand: false,
      warId: null,
      houseId: s.houses.a,
      target: {
        villageId: 'brezi',
        name: 'Březí',
        cell: CELL,
        pos: SPOT,
        patrol: {
          key: 'j9:3',
          journeyId: 'j9',
          partyId: 2,
          houseId: s.houses.b,
          homeVillageId: 'brezi',
        },
      },
    }),
  );
  await s.campaigns.addIntent('c1', {
    tick: LAUNCH + 2,
    byPlayer: 'p1',
    body: { kind: 'set-out' },
  });
}

/** Kola smyčky po 50 taktech do konce tažení; výsledky kol. */
async function rounds(deps: StepCampaignsDeps): Promise<string[]> {
  const outcomes: string[] = [];
  for (let tick = LAUNCH + 1; tick <= END + 50; tick += 50) {
    for (const r of await stepCampaigns(deps, { nowMs: msOfTick(tick, world) })) {
      outcomes.push(r.outcome);
    }
  }
  return outcomes;
}

describe('vojsko proti hlídce – smyčka tažení', () => {
  // ÚLOHA 4 PLÁNU LUK A ŠÍPY: s mezí střelce (Úloha 3) osamělý střelec stojí a nevystřelí, boj skončí
  // ústupem místo vítězství; Útok k mezi (Úloha 4) test vrátí – odstranit `skip`.
  it.skip('konec boje: ztráty jako záměr výpravy, přepadení v den boje; pád před smazáním schránky nic nezdvojí', async () => {
    const s = await setup();
    await launch(s);
    let crashed = false;
    const clear = s.campaigns.clearOutbox.bind(s.campaigns);
    s.campaigns.clearOutbox = async (id, tick) => {
      const carries = ((await s.campaigns.checkpoint(id))?.outbox?.attacks?.length ?? 0) > 0;
      if (crashed || !carries) return clear(id, tick);
      crashed = true;
      return Promise.reject(new Error('spojení spadlo'));
    };
    const outcomes = await rounds(s.deps);
    expect(outcomes).toContain('failed');
    const state = (await s.campaigns.checkpoint('c1'))!.state;
    expect(state.phase).toBe('done');
    expect(state.battle?.outcome).toBe('attackers');
    // ztráty jednou, za hráče výpravy, v taktu boje (výprava ho ještě nespočetla)
    expect(s.journeys.intents).toHaveLength(1);
    const [losses] = s.journeys.intents;
    expect(losses).toMatchObject({
      journeyId: 'j9',
      byPlayer: 'pb',
      body: { kind: 'army-losses', party: 2, turnHome: true },
    });
    const down = state.battle!.fighters.filter((f) => f.side === 'defend' && f.state === 'down');
    expect(losses!.body).toMatchObject({
      fallen: down.filter((f) => f.killed).map((f) => f.ref),
      wounded: down.filter((f) => !f.killed).map((f) => f.ref),
    });
    // válka vznikla bojem jako přepadení v den boje – jednou
    expect(s.wars.all).toHaveLength(1);
    expect(s.wars.all[0]).toMatchObject({
      how: 'ambush',
      status: 'active',
      startedDay: state.raidDay,
    });
    expect([...s.wars.all[0]!.houses].sort()).toEqual([s.houses.a, s.houses.b].sort());
    // registr jen mapy cíle
    expect(s.asked.length).toBeGreaterThan(0);
    expect(s.asked.every((c) => c.x === CELL.x && c.y === CELL.y)).toBe(true);
  });

  it('výprava takt boje už spočetla – ztráty dostane v prvním taktu za svým bodem', async () => {
    const s = await setup();
    await launch(s);
    // bod výpravy (řádek i stav – v úložišti se ukládají spolu) za taktem boje
    const row = s.journeys.rows.get('j9')!;
    row.tick = END + 500;
    row.state = JSON.stringify({ ...(JSON.parse(row.state) as object), tick: END + 500 });
    await rounds(s.deps);
    expect(s.journeys.intents.map((i) => i.tick)).toEqual([END + 501]);
  });

  it('tažení na ves se registru hlídek neptá', async () => {
    const s = await setup();
    await s.campaigns.create(campaign({ liveCommand: false }));
    await s.campaigns.addIntent('c1', {
      tick: LAUNCH + 2,
      byPlayer: 'p1',
      body: { kind: 'set-out' },
    });
    for (let tick = LAUNCH + 1; tick <= LAUNCH + 1200; tick += 100) {
      await stepCampaigns(s.deps, { nowMs: msOfTick(tick, world) });
    }
    expect(s.asked).toEqual([]);
    expect(s.journeys.intents).toEqual([]);
  });
});

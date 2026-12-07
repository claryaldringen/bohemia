import { describe, expect, it } from 'vitest';
import { stepCampaign } from '../../domain/war/campaign';
import type { BattleState } from '../../domain/war/battle';
import type { CampaignOutbox, CampaignState, JourneyState } from '../../domain/war';
import {
  LAUNCH,
  LIVE,
  campaign,
  member,
  world,
  worldOf,
} from '../../domain/war/__tests__/campaign-fixtures';
import { convertCampaigns, type CampaignConversions } from '../convert-campaigns';
import { InMemoryCampaignLock, InMemoryCampaigns } from './in-memory-campaigns';
import { InMemoryJourneys } from './in-memory-journeys';

// Převod běžících tažení na výpravy (plán 2026-12-06-groups – Úloha B10): use-case nad porty v paměti.

/** Převod v paměti – jako adaptér v DB: obojí najednou, nebo nic. */
class InMemoryConversions implements CampaignConversions {
  constructor(
    private readonly campaigns: InMemoryCampaigns,
    private readonly journeys: InMemoryJourneys,
  ) {}

  async convert(
    campaignId: string,
    input: { fromTick: number; journey: JourneyState; outbox: CampaignOutbox | null },
  ): Promise<'converted' | 'stale' | 'taken'> {
    const row = this.campaigns.rows.get(campaignId);
    if (!row || row.status !== 'active' || row.tick !== input.fromTick || row.outbox !== null) {
      return 'stale';
    }
    const { playerId, home } = input.journey;
    if ((await this.journeys.activeIn(playerId, home.villageId)) !== null) return 'taken';
    await this.journeys.create(input.journey);
    this.journeys.rows.get(input.journey.id)!.outbox = input.outbox && JSON.stringify(input.outbox);
    row.status = 'done';
    row.state = JSON.stringify({ ...(JSON.parse(row.state) as CampaignState), phase: 'done' });
    return 'converted';
  }
}

function marching(): CampaignState {
  const start = campaign({
    members: [member(1, 0, true), member(2, 1, false), member(3, 1, false)],
    houseId: 'h1',
  });
  return stepCampaign(start, LAUNCH + 40, LIVE, worldOf()).state;
}

function setup(): {
  campaigns: InMemoryCampaigns;
  journeys: InMemoryJourneys;
  voided: string[];
  run: () => ReturnType<typeof convertCampaigns>;
} {
  const campaigns = new InMemoryCampaigns();
  const journeys = new InMemoryJourneys();
  const voided: string[] = [];
  const deps = {
    campaigns,
    campaignLock: new InMemoryCampaignLock(),
    conversions: new InMemoryConversions(campaigns, journeys),
    villages: { find: () => Promise.resolve(null) },
    passages: {
      voidOfCampaign: (id: string): Promise<number> => {
        voided.push(id);
        return Promise.resolve(0);
      },
    },
    world,
  };
  return { campaigns, journeys, voided, run: () => convertCampaigns(deps, { nowMs: 0 }) };
}

describe('convertCampaigns', () => {
  it('tažení na pochodu se převede na výpravu se stejným id; druhé kolo nic', async () => {
    const t = setup();
    const s = marching();
    await t.campaigns.create(s);
    expect(await t.run()).toEqual([{ campaignId: s.id, outcome: 'converted' }]);
    expect(await t.campaigns.active()).toEqual([]);
    expect(JSON.parse(t.campaigns.rows.get(s.id)!.state)).toMatchObject({ phase: 'done' });
    expect(await t.journeys.active()).toEqual([s.id]);
    const point = await t.journeys.checkpoint(s.id);
    expect(point!.state.members.map((m) => m.ref)).toEqual(s.members.map((m) => m.ref));
    expect(point!.outbox).toBeNull();
    expect(t.voided).toEqual([s.id]);
    const before = JSON.stringify([...t.journeys.rows]);
    expect(await t.run()).toEqual([]);
    expect(JSON.stringify([...t.journeys.rows])).toBe(before);
  });

  it('nájezd, boj a nedoručená schránka počkají; po boji převod se ztrátami ve schránce', async () => {
    const t = setup();
    const s = marching();
    await t.campaigns.create({ ...s, phase: 'raiding' });
    expect(await t.run()).toEqual([{ campaignId: s.id, outcome: 'kept' }]);
    t.campaigns.rows.get(s.id)!.outbox = JSON.stringify({ villageEvents: [], notices: [] });
    t.campaigns.rows.get(s.id)!.state = JSON.stringify(s);
    expect(await t.run()).toEqual([{ campaignId: s.id, outcome: 'kept' }]);
    // boj skončil a výsledek odešel – padlý vesničan jde do schránky výpravy
    const after: CampaignState = {
      ...s,
      phase: 'returning',
      battle: { outcome: 'attackers' } as BattleState,
      raidDay: s.day,
      members: s.members.map((m) => (m.ref.personId === 2 ? { ...m, status: 'fallen' } : m)),
    };
    t.campaigns.rows.get(s.id)!.outbox = null;
    t.campaigns.rows.get(s.id)!.state = JSON.stringify(after);
    expect(await t.run()).toEqual([{ campaignId: s.id, outcome: 'converted' }]);
    const point = await t.journeys.checkpoint(s.id);
    expect(point!.outbox!.villageEvents.map((e) => e.body)).toEqual([
      { kind: 'journey-casualty', journeyId: s.id, personId: 2, outcome: 'dead', by: 'army' },
    ]);
  });

  it('hráč má z domovské vsi běžící výpravu – tažení počká', async () => {
    const t = setup();
    const s = marching();
    await t.campaigns.create(s);
    await t.journeys.create({ ...s, id: 'j-old', home: s.assembly } as unknown as JourneyState);
    expect(await t.run()).toEqual([{ campaignId: s.id, outcome: 'taken' }]);
    expect(await t.campaigns.active()).toEqual([s.id]);
    expect(t.voided).toEqual([]);
  });
});

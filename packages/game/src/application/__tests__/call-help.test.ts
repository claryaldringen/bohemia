import { describe, expect, it } from 'vitest';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { dayIndexOf } from '../../domain/calendar';
import { DAY, sender } from '../../domain/vassalage/__tests__/shipment-fixtures';
import type { Person, VillageState } from '../../domain/village';
import { msOfTick, newJourney, type CampaignOutbox } from '../../domain/war';
import { LAUNCH, world } from '../../domain/war/__tests__/campaign-fixtures';
import { horse } from '../../domain/village/__tests__/horse-fixtures';
import { horsePens, penHorses } from '../../domain/village/livestock/horses';
import { callVassals } from '../call-help';
import { deliverFightOutbox, type FightDeliveryDeps } from '../fight-delivery';
import { stepSummons, summonsBody, type SummonsDeps } from '../summons';
import { InMemoryDialogs } from './in-memory-dialogs';
import { InMemoryDisputes } from './in-memory-disputes';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryPlayerLock } from './in-memory-locks';
import { InMemoryNotices } from './in-memory-notices';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryShipments } from './in-memory-shipments';
import { InMemoryStewardships } from './in-memory-stewardships';
import { InMemoryTimeOffsets } from './in-memory-time-offsets';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Napadený zvenku pošle posly vazalům (plán 2026-12-11-peace-pledge – Úloha 3; groups.md – bod 18):
// svolání vazalů do napadené vsi domluveným počtem mužů, NPC vazal přijde vždy, hráč dostane dialog.

const NOW = msOfTick(LAUNCH + 100, world);
const TODAY = dayIndexOf({ year: 600, month: 3, day: 1 });
const OLD = new Date(NOW - 60 * 86_400_000);
const YEAR = 365.25;

function lineMan(id: number, age: number): Person {
  return {
    id,
    bornDay: DAY - Math.ceil((age + 0.5) * YEAR),
    dwellingId: 500,
    sex: 'male',
    line: true,
    name: `Muž ${id}`,
    arms: { bow: 0, combat: 20, riding: 0 },
  };
}

function withMen(state: VillageState, head: string, ids: number[], noble?: string): VillageState {
  state.people.push({ ...lineMan(900, 40), name: head });
  ids.forEach((id, i) =>
    state.people.push({ ...lineMan(id, 20 + i), ...(noble ? { noble: { houseId: noble } } : {}) }),
  );
  const pen = horsePens(state)[0]!;
  pen.horses = [
    ...penHorses(pen),
    ...[900, ...ids].map((id) => ({ ...horse(5000 + id, 6, 'male', 500, DAY), riderId: id })),
  ];
  return state;
}

async function setup() {
  const houses = new InMemoryHouses();
  const villages = new InMemoryVillages();
  const vassalages = new InMemoryVassalages();
  const dialogs = new InMemoryDialogs();
  const notices = new InMemoryNotices();
  const wars = new InMemoryWars();
  const settlements = new InMemorySettlements();
  const stewardships = new InMemoryStewardships();
  let x = 0;
  const seat = async (ownerId: string): Promise<string> =>
    (await settlements.create({
      ownerId,
      landscapeSeed: ++x,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: { x: x * 2, y: 0 },
    }))!.id;
  const house = async (playerId: string | null, name: string, men: number[]) => {
    const h = await houses.create({
      playerId,
      kind: playerId ? 'player' : 'npc',
      createdAt: OLD,
    });
    const state = withMen(sender(), name, men, playerId ? undefined : h.id);
    const owner = playerId ?? 'p1';
    const v = await villages.add(await seat(owner), `Ves ${name}`, state);
    if (playerId) await houses.setLord(h.id, { villageId: v.id, personId: 900 });
    return { h, v };
  };
  const target = await house('p1', 'Svatoslav', []);
  const enemy = await house('p9', 'Vok', []);
  const hero = await house('p2', 'Ctibor', [901, 902, 903]);
  const npc = await house(null, 'Lupráč', [921, 922, 923]);
  const edge = (lord: string, vassal: string) =>
    vassalages.create({
      lordHouseId: lord,
      vassalHouseId: vassal,
      terms: { service: { men: 2, days: 30 } },
      origin: 'negotiation',
      sinceAt: OLD,
      sinceDay: 1,
    });
  const e1 = await edge(target.h.id, hero.h.id);
  const e2 = await edge(target.h.id, npc.h.id);
  await stewardships.start({
    villageId: npc.v.id,
    stewardHouseId: npc.h.id,
    holderHouseId: target.h.id,
    kind: 'npc',
    vassalageId: e2.id,
    since: new Date(NOW),
  });
  const summons: SummonsDeps = {
    dialogs,
    vassalages,
    houses,
    wars,
    notices,
    villages,
    settlements,
    shipments: {
      shipments: new InMemoryShipments(),
      villages,
      settlements,
      locks: new InMemoryPlayerLock(),
      now: () => new Date(NOW),
    },
    stewardships,
    prepareVillage: () => Promise.resolve(null),
    timeOffsets: new InMemoryTimeOffsets(),
  } as SummonsDeps;
  const journeys = new InMemoryJourneys();
  await journeys.create(
    newJourney(
      {
        id: 'j2',
        seed: 1,
        playerId: 'p1',
        houseId: target.h.id,
        home: { villageId: 'brod', name: 'Brod', cell: { x: 0, y: 0 }, pos: { x: 85, z: 5 } },
        recruits: [],
        startMs: NOW,
      },
      world,
    ),
  );
  const deps: FightDeliveryDeps = {
    journeys,
    war: { houses, wars, notices, villages, disputes: new InMemoryDisputes(), vassalages },
    help: summons,
  };
  const hit = async (villageId: string | undefined, attackerId = enemy.h.id): Promise<void> => {
    const box: CampaignOutbox = {
      villageEvents: [],
      notices: [],
      journeyCommands: [],
      attacks: [
        {
          defenderHouseId: target.h.id,
          day: TODAY,
          ...(villageId !== undefined ? { defenderVillageId: villageId } : {}),
        },
      ],
    };
    await deliverFightOutbox(deps, box, attackerId, NOW);
  };
  return { deps, summons, dialogs, wars, vassalages, target, enemy, hero, npc, e1, e2, hit };
}

describe('napadený pošle posly vazalům', () => {
  it('útok cizího rodu: hráč-vazal dostane svolání do napadené vsi s domluveným počtem, NPC vazal také', async () => {
    const s = await setup();
    await s.hit(s.target.v.id);
    const [mine] = await s.dialogs.listOpen('p2');
    expect(mine?.kind).toBe('summons');
    expect(summonsBody(mine!)).toMatchObject({
      men: 2,
      days: 30,
      lordHouseId: s.target.h.id,
      vassalHouseId: s.hero.h.id,
      targetVillageId: s.target.v.id,
    });
    expect(summonsBody(mine!).max).toBeUndefined();
    // NPC vazal: svolání drží napadený hráč, splní ho úloha světa
    const npcOpen = (await s.dialogs.listOpen('p1')).filter((d) => d.kind === 'summons');
    expect(npcOpen).toHaveLength(1);
    await stepSummons(s.summons, { today: TODAY });
    expect(await s.dialogs.listOpen('p1')).toHaveLength(0);
  });

  it('opakované doručení i další útok téže války svolání nezdvojí', async () => {
    const s = await setup();
    await s.hit(s.target.v.id);
    await s.hit(s.target.v.id);
    expect(await s.dialogs.listOpen('p2')).toHaveLength(1);
    await stepSummons(s.summons, { today: TODAY });
    await s.hit(s.target.v.id);
    expect(await s.dialogs.listFor(s.e2.id, 'summons')).toHaveLength(1);
    expect(await s.dialogs.listFor(s.e1.id, 'summons')).toHaveLength(1);
  });

  it('zápis bez vsi (starší) nebo rod bez vazalů nic nesvolá', async () => {
    const s = await setup();
    await s.hit(undefined);
    expect(await s.dialogs.listOpen('p2')).toHaveLength(0);
    // vazal napadá napadeného – ten, kdo vazaly nemá (útočník), nic nesvolává
    const none = await callVassals(s.summons, {
      defenderId: s.enemy.h.id,
      villageId: s.enemy.v.id,
      warId: 'x',
      today: TODAY,
    });
    expect(none).toBeNull();
  });

  it('chráněný rod: válka nevznikne a nikdo se nesvolá', async () => {
    const s = await setup();
    await s.hit(s.target.v.id, 'neznamy-rod');
    expect(await s.dialogs.listOpen('p2')).toHaveLength(0);
  });
});

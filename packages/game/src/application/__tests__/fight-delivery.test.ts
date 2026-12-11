import { describe, expect, it } from 'vitest';
import { msOfTick, newJourney, type CampaignOutbox, type FightCommand } from '../../domain/war';
import { LAUNCH, world } from '../../domain/war/__tests__/campaign-fixtures';
import { deliverFightOutbox, type FightDeliveryDeps } from '../fight-delivery';
import { kin, village } from '../../domain/village/__tests__/kin-fixtures';
import type { VillageState } from '../../domain/village';
import { InMemoryDisputes } from './in-memory-disputes';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryNotices } from './in-memory-notices';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Doručení konce boje ze schránky bodu (plán 2026-12-06-groups – Úloha A3): záměry cílovým
// výpravám v pořadí pole a nejvýš jednou, válka prvním útokem jednou, boj uvnitř rodu bez války;
// ztráty hlídky z boje s tažením jako dřív (patrols.md – Vojsko proti hlídce).

const DAY_MS = 86_400_000;
/** Bod napadené výpravy `j2` – výprava útočníka počítala boj dřív (takty před ním). */
const POINT = LAUNCH + 100;
const BY = { journeyId: 'j1', fightId: 3 };

async function setup(): Promise<{
  deps: FightDeliveryDeps;
  journeys: InMemoryJourneys;
  wars: InMemoryWars;
  ids: { a: string; b: string };
}> {
  const houses = new InMemoryHouses();
  const old = new Date(msOfTick(LAUNCH, world) - 60 * DAY_MS);
  const a = await houses.create({ playerId: 'p1', kind: 'player', createdAt: old });
  const b = await houses.create({ playerId: 'p2', kind: 'player', createdAt: old });
  const journeys = new InMemoryJourneys();
  await journeys.create(
    newJourney(
      {
        id: 'j2',
        seed: 1,
        playerId: 'p2',
        houseId: b.id,
        home: { villageId: 'brod', name: 'Brod', cell: { x: 0, y: 0 }, pos: { x: 85, z: 5 } },
        recruits: [],
        startMs: msOfTick(POINT, world),
      },
      world,
    ),
  );
  const wars = new InMemoryWars();
  const deps: FightDeliveryDeps = {
    journeys,
    war: {
      houses,
      wars,
      notices: new InMemoryNotices(),
      villages: new InMemoryVillages(),
      disputes: new InMemoryDisputes(),
      vassalages: new InMemoryVassalages(),
    },
  };
  return { deps, journeys, wars, ids: { a: a.id, b: b.id } };
}

const engaged = (tick: number): FightCommand => ({
  journeyId: 'j2',
  tick,
  body: { kind: 'engaged', party: 0, by: BY },
});
const losses = (tick: number): FightCommand => ({
  journeyId: 'j2',
  tick,
  body: { kind: 'army-losses', party: 0, fallen: [11], wounded: [], turnHome: true, by: BY },
});
const released = (tick: number): FightCommand => ({
  journeyId: 'j2',
  tick,
  body: { kind: 'released', party: 0, by: BY, at: null },
});

function outbox(commands: FightCommand[], attacks: CampaignOutbox['attacks'] = []): CampaignOutbox {
  return { villageEvents: [], notices: [], journeyCommands: commands, attacks };
}

const written = (journeys: InMemoryJourneys): unknown[] =>
  journeys.intents.map((i) => [i.tick, i.byPlayer, i.body.kind]);

describe('deliverFightOutbox', () => {
  it('záměry v pořadí pole za hráče cílové výpravy – za jejím bodem, engaged před released', async () => {
    const s = await setup();
    const now = msOfTick(POINT + 10, world);
    await deliverFightOutbox(
      s.deps,
      outbox([engaged(POINT - 30), losses(POINT - 5), released(POINT - 5)]),
      s.ids.a,
      now,
    );
    expect(written(s.journeys)).toEqual([
      [POINT + 1, 'p2', 'engaged'],
      [POINT + 1, 'p2', 'army-losses'],
      [POINT + 1, 'p2', 'released'],
    ]);
    // pozdější záměr na dřívější takt (pole) nejde před předchozí téže výpravě
    const later = await setup();
    await deliverFightOutbox(
      later.deps,
      outbox([engaged(POINT + 50), released(POINT + 20)]),
      later.ids.a,
      now,
    );
    expect(written(later.journeys)).toEqual([
      [POINT + 50, 'p2', 'engaged'],
      [POINT + 50, 'p2', 'released'],
    ]);
  });

  it('doručení podruhé (pád před smazáním schránky) nic nezapíše; skončená výprava nic', async () => {
    const s = await setup();
    const box = outbox([engaged(POINT + 5), losses(POINT + 30), released(POINT + 30)]);
    const now = msOfTick(POINT + 40, world);
    await deliverFightOutbox(s.deps, box, s.ids.a, now);
    await deliverFightOutbox(s.deps, box, s.ids.a, now);
    expect(written(s.journeys)).toEqual([
      [POINT + 5, 'p2', 'engaged'],
      [POINT + 30, 'p2', 'army-losses'],
      [POINT + 30, 'p2', 'released'],
    ]);
    await s.journeys.end('j2');
    await deliverFightOutbox(s.deps, outbox([engaged(POINT + 60)]), s.ids.a, now);
    expect(s.journeys.intents).toHaveLength(3);
  });

  it('útok – válka jednou (podruhé jen střet), boj uvnitř rodu bez války', async () => {
    const s = await setup();
    const now = msOfTick(POINT, world);
    const box = outbox([], [{ defenderHouseId: s.ids.b, day: 400 }]);
    await deliverFightOutbox(s.deps, box, s.ids.a, now);
    await deliverFightOutbox(s.deps, box, s.ids.a, now);
    const running = await s.wars.listActive();
    expect(running.map((w) => [w.how, w.startedDay])).toEqual([['ambush', 400]]);
    await deliverFightOutbox(
      s.deps,
      outbox([], [{ defenderHouseId: s.ids.a, day: 401 }]),
      s.ids.a,
      now,
    );
    expect(await s.wars.activeOf(s.ids.a)).toHaveLength(1);
  });

  it('druh útoku: vlastní ves a vojvoda jiné vsi rodu bez války, cizí a vazal téhož pána s válkou', async () => {
    const s = await setup();
    const now = msOfTick(POINT, world);
    const houses = s.deps.war.houses as InMemoryHouses;
    const villages = s.deps.war.villages as InMemoryVillages;
    const mk = (lordId: number): VillageState =>
      village([kin({ id: lordId, age: 30, sex: 'male' })], undefined, {
        dynasty: { lordId, lords: [] },
      });
    const home = await villages.add('s1', 'Domov', mk(1));
    const far = await villages.add('s2', 'Daleko', mk(7));
    await houses.setLord(s.ids.a, { villageId: home.id, personId: 1 });
    const hit = (defenderHouseId: string, defenderVillageId: string, day: number) =>
      deliverFightOutbox(
        s.deps,
        outbox([], [{ defenderHouseId, defenderVillageId, day }]),
        s.ids.a,
        now,
      );
    await hit(s.ids.a, home.id, 400);
    await hit(s.ids.a, far.id, 401);
    expect(await s.wars.listActive()).toEqual([]);
    await hit(s.ids.b, far.id, 402);
    expect((await s.wars.listActive()).map((w) => w.startedDay)).toEqual([402]);
    // vazalé téhož pána: válka vzniká jako dnes (slib míru přidá Úloha 2)
    const c = await houses.create({ playerId: 'p3', kind: 'player', createdAt: new Date(0) });
    const lord = await houses.create({ playerId: 'p4', kind: 'player', createdAt: new Date(0) });
    const vassalages = s.deps.war.vassalages as InMemoryVassalages;
    for (const v of [s.ids.a, c.id]) {
      await vassalages.create({
        lordHouseId: lord.id,
        vassalHouseId: v,
        terms: {},
        origin: 'negotiation',
        sinceAt: new Date(0),
        sinceDay: 1,
      });
    }
    await hit(c.id, far.id, 403);
    expect((await s.wars.activeOf(c.id)).map((w) => w.startedDay)).toEqual([403]);
  });

  it('ztráty hlídky z boje s tažením (bez `by`) – jako dřív, bez rodu útočníka válka nevznikne', async () => {
    const s = await setup();
    const patrol: FightCommand = {
      journeyId: 'j2',
      tick: POINT + 7,
      body: { kind: 'army-losses', party: 0, fallen: [], wounded: [12], turnHome: false },
    };
    const box = outbox([patrol], [{ defenderHouseId: s.ids.b, day: 400 }]);
    await deliverFightOutbox(s.deps, box, null, msOfTick(POINT, world));
    expect(written(s.journeys)).toEqual([[POINT + 7, 'p2', 'army-losses']]);
    expect(await s.wars.listActive()).toEqual([]);
  });
});

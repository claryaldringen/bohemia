import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD, realTimeOfMilliDay } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { horseVillage } from '../../domain/village/__tests__/horse-fixtures';
import type { VillageMail, VillageState } from '../../domain/village/types';
import type { TidingFact } from '../../domain/world/tidings';
import { newJourney, type CampaignMap, type JourneyState } from '../../domain/war';
import { land } from '../../domain/war/__tests__/battle-fixtures';
import { tickOfMs } from '../../domain/war/ticks';
import type { MessengerDeps } from '../messengers';
import { deliverVillageMail, type VillageMailDeps } from '../village-mail';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';

// Pošta posílá dotazy a ohlášení (kováře, partnera, hotovou zakázku) skutečným poslem (groups.md,
// bod 27; plán 2026-12-06-groups – Úloha B15): ves vybere posla, ten jde v nové skupině výpravy
// vsi k cílové vsi – zpráva do její schránky přijde až s ním (krok výpravy).

const NOW = new Date(OFFICIAL_WORLD.startMs + 400 * 86_400_000);
const MAP: CampaignMap = { landscape: land(), obstacles: null, villageIds: [] };

interface World {
  deps: VillageMailDeps & { messengers: MessengerDeps };
  villages: InMemoryVillages;
  journeys: InMemoryJourneys;
  settlements: InMemorySettlements;
  lhota: string;
  brod: string;
}

async function setup(lhotaState: VillageState = horseVillage()): Promise<World> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const houses = new InMemoryHouses();
  await houses.create({ playerId: 'pa', kind: 'player', createdAt: NOW });
  const seat = (ownerId: string, x: number): Parameters<InMemorySettlements['createSeat']>[0] => ({
    ownerId,
    landscapeSeed: 11 + x,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x, y: 0 },
  });
  const a = (await settlements.createSeat(seat('pa', 0)))!;
  const b = (await settlements.createSeat(seat('pb', 1)))!;
  const lhota = (await villages.add(a.id, 'Lhota', lhotaState)).id;
  const brod = (await villages.add(b.id, 'Brod', horseVillage())).id;
  const journeys = new InMemoryJourneys();
  let n = 0;
  const messengers: MessengerDeps = {
    villages,
    settlements,
    houses,
    journeys,
    cells: { mapOf: () => Promise.resolve(MAP), villageMapOf: () => Promise.resolve(MAP) },
    world: OFFICIAL_WORLD,
    seeds: { nextSeed: () => 77 },
    newId: () => `jny-${++n}`,
  };
  const deps = { villages, settlements, messengers };
  return { deps, villages, journeys, settlements, lhota, brod };
}

function readyMail(w: World): VillageMail {
  const day = w.villages.records.get(w.lhota)!.state.lastDay;
  return {
    villageId: w.brod,
    day: day + 4,
    ref: `order:${w.lhota}:${w.brod}:tools:${day}`,
    body: {
      kind: 'order-ready',
      ready: { villageId: w.lhota, name: 'Lhota', good: 'tools', amount: 5 },
    },
  };
}

function outbox(w: World, mail: VillageMail): void {
  w.villages.edit(w.lhota, (s) => {
    s.outbox = [mail];
  });
}

async function messengerJourney(w: World): Promise<JourneyState> {
  const id = await w.journeys.activeIn('pa', w.lhota);
  expect(id).not.toBeNull();
  return (await w.journeys.checkpoint(id!))!.state;
}

describe('posel pošty – skutečný člověk', () => {
  it('zprávu nese posel ze vsi – do schránky cílové vsi hned nic nepřijde', async () => {
    const w = await setup();
    const mail = readyMail(w);
    outbox(w, mail);
    await deliverVillageMail(w.deps, w.lhota);
    expect(w.villages.inbox.events.filter((e) => e.villageId === w.brod)).toEqual([]);
    expect(w.villages.records.get(w.lhota)!.state.outbox).toBeUndefined();
    const j = await messengerJourney(w);
    expect(j.parties).toHaveLength(1);
    const party = j.parties[0]!;
    expect(party.messenger).toMatchObject({
      to: { villageId: w.brod, cell: { x: 1, y: 0 } },
      mail: { villageId: w.brod, ref: mail.ref, body: mail.body },
    });
    // posel je pryč s výpravou vsi
    const [member] = j.members;
    const person = w.villages.records
      .get(w.lhota)!
      .state.people.find((p) => p.id === member!.ref.personId)!;
    expect(person.away).toMatchObject({ kind: 'journey', refId: j.id });
    // vyrazí ráno dne po posledním spočteném dni vsi
    const lastDay = w.villages.records.get(w.lhota)!.state.lastDay;
    expect(j.tick).toBe(
      tickOfMs(realTimeOfMilliDay((lastDay + 1) * 1000, OFFICIAL_WORLD), OFFICIAL_WORLD),
    );
  });

  it('běží-li výprava vsi, posel do ní přijde záměrem `messenger`', async () => {
    const w = await setup();
    const state = w.villages.records.get(w.lhota)!.state;
    const running = newJourney(
      {
        id: 'run',
        seed: 1,
        playerId: 'pa',
        houseId: 'h',
        home: { villageId: w.lhota, cell: { x: 0, y: 0 }, pos: { x: 0, z: 0 } },
        recruits: [],
        startMs: realTimeOfMilliDay(state.lastDay * 1000, OFFICIAL_WORLD),
      },
      OFFICIAL_WORLD,
    );
    await w.journeys.create(running);
    const mail = readyMail(w);
    outbox(w, mail);
    await deliverVillageMail(w.deps, w.lhota);
    expect(await w.journeys.activeIn('pa', w.lhota)).toBe('run');
    const intent = w.journeys.intents.find((i) => i.journeyId === 'run');
    // den, kdy by zprávu donesla pošta – skončí-li výprava dřív, než posel vyjde
    expect(intent?.body).toMatchObject({
      kind: 'messenger',
      mail: { ref: mail.ref },
      postDay: mail.day,
    });
    expect(intent!.byPlayer).toBe('pa');
  });

  it('nemá-li ves koho poslat, zpráva nejde (nikdo neběží)', async () => {
    const lonely = horseVillage();
    for (const p of lonely.people) p.away = { kind: 'labor', untilDay: lonely.lastDay + 30 };
    const w = await setup(lonely);
    outbox(w, readyMail(w));
    await deliverVillageMail(w.deps, w.lhota);
    expect(await w.journeys.activeIn('pa', w.lhota)).toBeNull();
    expect(w.villages.inbox.events.filter((e) => e.villageId === w.brod)).toEqual([]);
    expect(w.villages.records.get(w.lhota)!.state.outbox).toBeUndefined();
  });

  it('bez místa na mapě světa (odříznutá ves) jde zpráva jako dřív po dnech cesty', async () => {
    const w = await setup();
    const mail = readyMail(w);
    outbox(w, mail);
    const deps = { ...w.deps, messengers: { ...w.deps.messengers, settlements: noCell(w) } };
    await deliverVillageMail(deps, w.lhota);
    expect(w.villages.inbox.events.filter((e) => e.villageId === w.brod)).toHaveLength(1);
    expect(await w.journeys.activeIn('pa', w.lhota)).toBeNull();
  });
});

describe('posel nese zprávy vsi (news.md – Pravidla 2; plán zpráv – Úloha 5)', () => {
  const vine: TidingFact = { kind: 'discovery', discovery: 'vineyard' };

  it('zprávy vsi a stopy přepadení na mapách cesty nese posel – doručí je se zprávou', async () => {
    const w = await setup();
    const day = w.villages.records.get(w.lhota)!.state.lastDay;
    const mail: VillageMail = { ...readyMail(w), tidings: [vine], departDay: day };
    outbox(w, mail);
    const traces = [
      { key: 'a', cell: { x: 1, y: 0 }, day: day - 10 },
      { key: 'b', cell: { x: 3, y: 3 }, day: day - 10 },
    ];
    const deps = { ...w.deps, caravans: { raids: () => Promise.resolve(traces) } };
    await deliverVillageMail(deps, w.lhota);
    const party = (await messengerJourney(w)).parties[0]!;
    expect(party.messenger?.tidings).toEqual([
      vine,
      { kind: 'raid', cell: { x: 1, y: 0 }, day: day - 10 },
    ]);
    // do schránky cílové vsi hned nic – zprávy jdou s poslem
    expect(w.villages.inbox.events.filter((e) => e.villageId === w.brod)).toEqual([]);
  });

  it('posel jít nemůže – zprávy vsi jdou poštou se zprávou v týž den', async () => {
    const w = await setup();
    const day = w.villages.records.get(w.lhota)!.state.lastDay;
    const mail: VillageMail = { ...readyMail(w), tidings: [vine], departDay: day };
    outbox(w, mail);
    const deps = { ...w.deps, messengers: { ...w.deps.messengers, settlements: noCell(w) } };
    await deliverVillageMail(deps, w.lhota);
    const events = w.villages.inbox.events.filter((e) => e.villageId === w.brod);
    expect(events.map((e) => [e.day, e.body])).toEqual([
      [mail.day, mail.body],
      [mail.day, { kind: 'tidings', tidings: [vine], source: 'messenger' }],
    ]);
  });
});

/** Sídla bez políčka světa (odříznutý nováček). */
function noCell(w: World): MessengerDeps['settlements'] {
  return {
    find: async (id) => {
      const s = await w.settlements.find(id);
      return s ? { ...s, worldCell: null } : null;
    },
  };
}

import { describe, expect, it } from 'vitest';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { advanceVillage } from '../../domain/village/core/simulate';
import { applyInboxDay, type VillageEventBody } from '../../domain/village/core/inbox';
import type { TidingFact } from '../../domain/world/tidings';
import { deliverVillageMail } from '../village-mail';
import type { Person, VillageState } from '../../domain/village';
import {
  DAY,
  bundle,
  receiver,
  sender,
  stagesOf as typicalStages,
  stock,
} from '../../domain/vassalage/__tests__/shipment-fixtures';
import {
  reconcileShipments,
  sendCorvee,
  sendMen,
  sendShipment,
  type ShipmentDeps,
  SHIPMENT_TARGET_TRAVELLING,
} from '../shipments';
import { routeStages } from '../nearby';
import { sendGuardsHome } from '../protection';
import { legEndMilli, legStartMilli, type TravelLegRecord } from '../travel-legs';
import { routeMaps } from '../../domain/war/patrol-route';
import { WORLD_BORDER } from '../../domain/world/rules-world';
import { insideWorld, isMountain } from '../../domain/world/skeleton/world-mask';
import { InMemoryTravel } from './in-memory-travel';
import { homeTravelStages } from '../../domain/village/trade/travel-stages';
import {
  TRAVEL_MAP_MILLI_DAYS,
  snowMilliDays,
  travelLegDays,
} from '../../domain/world/travel-tempo';
import { InMemoryCaravans, caravanRow } from './in-memory-caravans';
import { runWorldTasks } from '../succession-credits';
import { InMemoryActivity } from './in-memory-activity';
import { InMemoryCredits } from './in-memory-credits';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryInvites } from './in-memory-invites';
import { InMemoryPlayerLock } from './in-memory-locks';
import { InMemoryNotices } from './in-memory-notices';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryShipments } from './in-memory-shipments';
import { InMemoryTimeOffsets } from './in-memory-time-offsets';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWorldReports } from './in-memory-world-reports';

// Zásilky mezi vsemi hráčů – use-case (vassalage.md – Doprava a cílová ves; plán – Úloha 4.3).

const FROM_PLAYER = 'hrac-od';
const TO_PLAYER = 'hrac-do';
const REF = 'levy:1:a';
/**
 * Dny cesty zásilky (0,0) → (3,1) přes typické mapy tempem výprav (travel.md – Pravidla 1). Sníh –
 * travel.md, Martin 7. 12. 2026: DAY je 10. 1. – tam i zpět všechny mapy sněhem, 21 dní místo 16.
 */
const ARRIVE = travelLegDays({ stages: typicalStages(3) }, DAY * 1000);
/** Tisíciny pobytu na mapách cesty vyslané v DAY – všechny vstoupené sněhem (÷ 0,75). */
const snowy = (stages: readonly number[]): number[] => stages.map((m) => snowMilliDays(m));

async function world(
  toState: VillageState = receiver(),
  toCell: { x: number; y: number } = { x: 3, y: 1 },
): Promise<{
  deps: ShipmentDeps;
  villages: InMemoryVillages;
  shipments: InMemoryShipments;
  settlements: InMemorySettlements;
  fromId: string;
  toId: string;
}> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const shipments = new InMemoryShipments();
  const a = await settlements.seatAtOrigin({
    ownerId: FROM_PLAYER,
    landscapeSeed: 11,
    layerVersions: CURRENT_LAYER_VERSIONS,
  });
  const b = (await settlements.create({
    ownerId: TO_PLAYER,
    landscapeSeed: 12,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: toCell,
  }))!;
  const from = await villages.add(a.id, 'Dub', sender());
  const to = await villages.add(b.id, 'Lhota', toState);
  return {
    deps: {
      shipments,
      villages,
      settlements,
      locks: new InMemoryPlayerLock(),
      now: () => new Date(0),
    },
    villages,
    shipments,
    settlements,
    fromId: from.id,
    toId: to.id,
  };
}

const SMALL = bundle({
  grainKg: 400,
  logs: 6,
  cattle: { cows: 2, youngOxen: 0, trainedOxen: 0 },
  people: { families: 1, men: 0, women: 0 },
});

/** Použije událost zásilky v cílové vsi (jako dopočet) a vrátí stav. */
async function deliver(
  w: Awaited<ReturnType<typeof world>>,
  id: string,
  toDay: number,
): Promise<VillageState> {
  const record = (await w.villages.find(id))!;
  const events = await w.villages.inbox.pending(id, record.state.lastDay, toDay);
  const state = structuredClone(record.state);
  for (let day = state.lastDay + 1; day <= toDay; day++) {
    state.chronicle.push(...applyInboxDay(state, day, events));
  }
  return state;
}

describe('sendShipment', () => {
  it('příjezd za dny tempa výprav; bilance obou vsí je nulová, lidé mají nová id', async () => {
    const w = await world();
    const before = [stock(sender()), stock(receiver())];
    const result = await sendShipment(w.deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      bundle: SMALL,
      purpose: 'levy',
      refId: REF,
      today: DAY,
    });
    // vzdálenost (0,0) → (3,1) jsou 3 mapy – bez faktů map typické (ARRIVE dní)
    expect(result).toMatchObject({ ok: true, arrivesDay: DAY + ARRIVE });
    const events = await w.villages.inbox.pending(w.toId, 0, DAY + 100);
    expect(events).toHaveLength(1);
    expect(events[0]!.day).toBe(DAY + ARRIVE);
    const from = (await w.villages.find(w.fromId))!.state;
    expect(from.trade!.expeditions[0]).toMatchObject({
      kind: 'shipment',
      days: 2 * ARRIVE,
      direction: 'NE',
    });
    const to = await deliver(w, w.toId, DAY + ARRIVE);
    const after = [stock(from), stock(to)];
    for (const key of Object.keys(before[0]!)) {
      expect(after[0]![key]! + after[1]![key]!, key).toBe(before[0]![key]! + before[1]![key]!);
    }
    expect(to.people.filter((p) => p.id >= 2_000)).toHaveLength(4);
    expect(w.shipments.rows[0]!.postedAt).not.toBeNull();
  });

  it('rod odesílatele si zapíše mapy cesty (travel) se dnem odeslání; opakované odeslání nic nezdvojí', async () => {
    const w = await world();
    const houses = new InMemoryHouses();
    const house = await houses.create({
      playerId: FROM_PLAYER,
      kind: 'player',
      createdAt: new Date(0),
    });
    const reports = new InMemoryWorldReports();
    const deps: ShipmentDeps = {
      ...w.deps,
      houses,
      worldReports: reports,
      worldDirectory: { entriesOf: () => Promise.resolve([]) },
    };
    const send = (): ReturnType<typeof sendShipment> =>
      sendShipment(deps, {
        fromVillageId: w.fromId,
        toVillageId: w.toId,
        bundle: SMALL,
        purpose: 'levy',
        refId: REF,
        today: DAY,
      });
    expect(await send()).toMatchObject({ ok: true });
    const written = await reports.ofHouse(house.id);
    // (0,0) → (3,1): bez výchozí mapy, s cílem
    expect(written.map((r) => `${r.cell.x},${r.cell.y}`)).toEqual(['1,1', '2,1', '3,1']);
    expect(written.every((r) => r.source === 'travel' && r.day === DAY)).toBe(true);
    const before = JSON.stringify(written);
    await send();
    expect(JSON.stringify(await reports.ofHouse(house.id))).toBe(before);
  });

  it('cíl za hranicí světa: Tam nedojde, nic se nezapíše', async () => {
    // horská mapa východně od středu (hranice po horách) – a bez seedu světa kruh rámce
    let x = 0;
    while (insideWorld(1, { x: x + 1, y: 0 })) x++;
    expect(isMountain(1, { x: x + 1, y: 0 })).toBe(true);
    const mountain = await world(receiver(), { x: x + 1, y: 0 });
    const toMountain = await sendShipment(
      { ...mountain.deps, worldSeed: 1 },
      {
        fromVillageId: mountain.fromId,
        toVillageId: mountain.toId,
        bundle: SMALL,
        purpose: 'levy',
        refId: REF,
        today: DAY,
      },
    );
    expect(toMountain).toEqual({ ok: false, reason: 'Tam nedojde.' });
    const w = await world(receiver(), { x: WORLD_BORDER.frameMaps + 1, y: 0 });
    const result = await sendShipment(w.deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      bundle: SMALL,
      purpose: 'levy',
      refId: REF,
      today: DAY,
    });
    expect(result).toEqual({ ok: false, reason: 'Tam nedojde.' });
    expect(await w.villages.inbox.pending(w.toId, 0, DAY + 1000)).toHaveLength(0);
  });

  it('jídlo domény: tělo v řádku i ve schránce nese domain, v cíli se dobytek porazí', async () => {
    const w = await world();
    const result = await sendShipment(w.deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      bundle: bundle({ grainKg: 300, cattle: { cows: 2, youngOxen: 0, trainedOxen: 0 } }),
      purpose: 'domain-food',
      refId: 'domain-food:1',
      today: DAY,
      domain: true,
    });
    expect(result).toMatchObject({ ok: true });
    expect(w.shipments.rows[0]!.body.domain).toBe(true);
    const events = await w.villages.inbox.pending(w.toId, 0, DAY + 100);
    const body = events[0]!.body;
    expect(body.kind === 'shipment' && body.shipment.domain).toBe(true);
    const to = await deliver(w, w.toId, DAY + ARRIVE);
    expect(to.domainFoodDay).toBe(DAY + ARRIVE);
    expect(to.meatKg ?? 0).toBeGreaterThanOrEqual(240);
    expect(to.livestock?.herds.cow ?? 0).toBe(receiver().livestock?.herds.cow ?? 0);
  });

  it('opakované odeslání se stejným refId nic nezdvojí', async () => {
    const w = await world();
    const input = {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      bundle: SMALL,
      purpose: 'levy',
      refId: REF,
      today: DAY,
    };
    const first = await sendShipment(w.deps, input);
    const again = await sendShipment(w.deps, input);
    expect(again).toEqual(first);
    expect(w.shipments.rows).toHaveLength(1);
    expect(w.villages.inbox.events).toHaveLength(1);
    expect((await w.villages.find(w.fromId))!.state.storesKg).toBe(sender().storesKg - 400);
  });

  it('nedostatek: důvod česky, nic se nezapíše', async () => {
    const w = await world();
    const result = await sendShipment(w.deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      bundle: bundle({ grainKg: 1e9 }),
      purpose: 'levy',
      refId: REF,
      today: DAY,
    });
    expect(result).toEqual({ ok: false, reason: 'Ves tolik obilí nemá.' });
    expect(w.shipments.rows).toHaveLength(0);
    expect(w.villages.inbox.events).toHaveLength(0);
  });

  it('pád po uložení vsi, před zápisem do schránky: reconcileShipments doručí právě jednou', async () => {
    const w = await world();
    // schránka cíle selže při prvním zápisu (pád procesu mezi uložením vsi a zápisem)
    const post = w.villages.inbox.post.bind(w.villages.inbox);
    let failures = 1;
    w.villages.inbox.post = (event) => {
      if (failures-- > 0) return Promise.reject(new Error('pád'));
      return post(event);
    };
    await expect(
      sendShipment(w.deps, {
        fromVillageId: w.fromId,
        toVillageId: w.toId,
        bundle: SMALL,
        purpose: 'levy',
        refId: REF,
        today: DAY,
      }),
    ).rejects.toThrow('pád');
    expect(w.villages.inbox.events).toHaveLength(0);
    expect(w.shipments.rows[0]!.postedAt).toBeNull();
    // ves odesílatele už zboží nemá
    expect((await w.villages.find(w.fromId))!.state.storesKg).toBe(sender().storesKg - 400);
    expect(await reconcileShipments(w.deps, DAY)).toBe(1);
    expect(await reconcileShipments(w.deps, DAY)).toBe(0);
    expect(await reconcileShipments(w.deps, DAY + 1)).toBe(0);
    expect(w.villages.inbox.events).toHaveLength(1);
    expect(w.shipments.rows[0]!.postedAt).not.toBeNull();
    // opakované odeslání po pádu taky nic nezdvojí
    await sendShipment(w.deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      bundle: SMALL,
      purpose: 'levy',
      refId: REF,
      today: DAY,
    });
    expect(w.villages.inbox.events).toHaveLength(1);
  });

  it('pád před uložením vsi: rezervace se zruší, zboží ve vsi zůstalo a nic nedojde', async () => {
    const w = await world();
    const sent = await sendShipment(w.deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      bundle: SMALL,
      purpose: 'levy',
      refId: 'ref-pad',
      today: DAY,
    });
    expect(sent.ok).toBe(true);
    // řádek bez uložené vsi (jako po pádu hned po rezervaci)
    await w.shipments.reserve({
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      body: w.shipments.rows[0]!.body,
      purpose: 'levy',
      refId: 'ref-sirotek',
      sentDay: DAY,
      arrivesDay: DAY + 6,
    });
    expect(w.shipments.rows).toHaveLength(2);
    expect(await reconcileShipments(w.deps, DAY)).toBe(0);
    expect(w.shipments.rows).toHaveLength(1);
    expect(w.villages.inbox.events).toHaveLength(1);
  });

  it('co je na cestě, dojde i po konci vazalství', async () => {
    const w = await world();
    const houses = new InMemoryHouses();
    const vassalages = new InMemoryVassalages();
    const lord = await houses.create({
      playerId: TO_PLAYER,
      kind: 'player',
      createdAt: new Date(0),
    });
    const vassal = await houses.create({
      playerId: FROM_PLAYER,
      kind: 'player',
      createdAt: new Date(0),
    });
    const edge = await vassalages.create({
      lordHouseId: lord.id,
      vassalHouseId: vassal.id,
      terms: {},
      origin: 'invite',
      sinceAt: new Date(0),
      sinceDay: DAY,
    });
    await sendShipment(w.deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      bundle: SMALL,
      purpose: 'levy',
      refId: REF,
      today: DAY,
    });
    expect(await vassalages.end(edge.id, 'renounce', new Date(0))).toBe(true);
    const to = await deliver(w, w.toId, DAY + ARRIVE);
    expect(to.storesKg).toBe(receiver().storesKg + 400);
  });

  it('dopočet po kouscích na obou stranách: 1 / 3 / 10 dní dají totéž', async () => {
    const run = async (chunks: number[]): Promise<{ from: VillageState; to: VillageState }> => {
      const w = await world();
      await sendShipment(w.deps, {
        fromVillageId: w.fromId,
        toVillageId: w.toId,
        bundle: SMALL,
        purpose: 'levy',
        refId: REF,
        today: DAY,
      });
      let from = (await w.villages.find(w.fromId))!.state;
      let to = (await w.villages.find(w.toId))!.state;
      const events = await w.villages.inbox.pending(w.toId, 0, DAY + 100);
      let day = DAY;
      for (const n of chunks) {
        from = advanceVillage(from, day + n, null, null);
        to = advanceVillage(to, day + n, null, null, events);
        day += n;
      }
      return { from, to };
    };
    const whole = await run([ARRIVE + 4]);
    expect(await run(new Array<number>(ARRIVE + 4).fill(1))).toEqual(whole);
    expect(await run([3, 3, ARRIVE - 2])).toEqual(whole);
    // zboží dorazilo právě jednou, nosiči se (za 2 × ARRIVE dní) ještě nevrátili
    expect(whole.to.chronicle.filter((e) => e.kind === 'shipment-received')).toHaveLength(1);
    expect(whole.from.trade!.expeditions.some((e) => e.kind === 'shipment')).toBe(true);
  });
});

/** Pohlaví a den narození všech lidí, seřazené (porovnání bez ohledu na id). */
function sexAndBirth(people: readonly Person[]): string[] {
  return people.map((p) => `${p.sex}:${p.bornDay}`).sort();
}

describe('zásilky a lidé ve službě tempem výprav (travel.md – Pravidla 1)', () => {
  /** Svět s fakty map cesty (0,0) → (3,1): mezimapa (1,1) se vsí, cílová mapa podle cílové vsi. */
  async function tempoWorld(): Promise<Awaited<ReturnType<typeof world>>> {
    const w = await world(receiver(), { x: 3, y: 1 });
    const caravans = new InMemoryCaravans();
    caravans.rows = [
      caravanRow({ x: 1, y: 1 }, { milliDays: 700 }),
      {
        ...caravanRow({ x: 3, y: 1 }),
        villages: [
          {
            id: w.toId,
            asleep: false,
            caravanFacts: { milliDays: 800, fordBridges: false, trailM: 1_500 },
          },
        ],
      },
    ];
    return { ...w, deps: { ...w.deps, caravans } };
  }

  async function stagesOf(w: Awaited<ReturnType<typeof world>>): Promise<number[]> {
    const home = (await w.villages.find(w.fromId))!.state;
    return routeStages(w.deps, {
      from: { x: 0, y: 0 },
      to: { x: 3, y: 1 },
      targetVillageId: w.toId,
      home,
    });
  }

  it('lidé na robotu – u pána za dny tempa výprav', async () => {
    const w = await tempoWorld();
    const stages = await stagesOf(w);
    // fakta map cesty se počítají – ne typické mapy
    const home = (await w.villages.find(w.fromId))!.state;
    expect(stages).not.toEqual(homeTravelStages(home, new Array(3).fill(TRAVEL_MAP_MILLI_DAYS)));
    const result = await sendCorvee(w.deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      laborDays: 10,
      refId: 'corvee:1',
      today: DAY,
    });
    expect(result).toEqual({ ok: true, arrivesDay: DAY + travelLegDays({ stages }, DAY * 1000) });
  });

  it('muži ve službě – u hostitele za dny tempa výprav, doma po službě a cestě zpět', async () => {
    const w = await tempoWorld();
    const stages = await stagesOf(w);
    const days = travelLegDays({ stages }, DAY * 1000);
    // zpět od konce služby (≈ 20. 2.) – zčásti sněhem
    const back = travelLegDays({ stages: [...stages].reverse() }, (DAY + days + 20) * 1000);
    const man = (await w.villages.find(w.fromId))!.state.people.find(
      (p) => p.sex === 'male' && DAY - p.bornDay > 20 * 365,
    )!;
    const result = await sendMen(w.deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      personIds: [man.id],
      kind: 'service',
      days: 20,
      refId: 'service:1',
      today: DAY,
    });
    expect(result).toEqual({ ok: true, arrivesDay: DAY + days });
    const away = (await w.villages.find(w.fromId))!.state.people.find((p) => p.id === man.id)!;
    expect(away.away?.untilDay).toBe(DAY + days + 20 + back);
    // jídlo na cestu z domova (Otázka 3 plánu cest): u pána od příchodu do konce služby
    expect(away.away).toMatchObject({ atHostFrom: DAY + days, atHostUntil: DAY + days + 20 });
  });

  it('zásilka – příjezd a návrat nosičů ze stejných úseků', async () => {
    const w = await tempoWorld();
    const stages = await stagesOf(w);
    // tam i zpět všechny mapy sněhem – zpět tolik dní jako tam
    const days = travelLegDays({ stages }, DAY * 1000);
    const result = await sendShipment(w.deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      bundle: bundle({ grainKg: 100 }),
      purpose: 'levy',
      refId: 'tempo:1',
      today: DAY,
    });
    expect(result).toMatchObject({ ok: true, arrivesDay: DAY + days });
    const from = (await w.villages.find(w.fromId))!.state;
    expect(from.trade!.expeditions.at(-1)).toMatchObject({ days: 2 * days, homeMilli: stages[0] });
  });

  // registr cest (plán 2026-12-05-travel-tempo – Úloha 6): zásilky a lidé zapíší nohy při odeslání
  const ROUTE = routeMaps({ x: 0, y: 0 }, { x: 3, y: 1 });
  const cellsOf = (leg: TravelLegRecord): { x: number; y: number }[] => leg.maps.map((m) => m.cell);

  it('sendShipment – registr dostane nohu tam i zpět nosičů', async () => {
    const w = await tempoWorld();
    const travel = new InMemoryTravel();
    const stages = await stagesOf(w);
    const result = await sendShipment(
      { ...w.deps, travel },
      {
        fromVillageId: w.fromId,
        toVillageId: w.toId,
        bundle: bundle({ grainKg: 100, cattle: { cows: 2, youngOxen: 0, trainedOxen: 0 } }),
        purpose: 'levy',
        refId: 'tempo:1',
        today: DAY,
      },
    );
    if (!result.ok) throw new Error(result.reason);
    const e = (await w.villages.find(w.fromId))!.state.trade!.expeditions.at(-1)!;
    expect([...travel.legs.keys()].sort()).toEqual(['ship:tempo:1:back', 'ship:tempo:1:there']);
    const there = travel.legs.get('ship:tempo:1:there')!;
    expect(there).toMatchObject({ kind: 'shipment', homeVillageId: w.fromId });
    expect(cellsOf(there)).toEqual(ROUTE);
    expect(there.maps.map((m) => m.exit - m.enter)).toEqual(snowy(stages));
    expect(legStartMilli(there)).toBe(DAY * 1000);
    expect(legEndMilli(there)).toBeLessThanOrEqual(result.arrivesDay * 1000);
    expect(there.party).toEqual({ people: e.porters, carts: 0, cattle: 2, horses: 0 });
    const back = travel.legs.get('ship:tempo:1:back')!;
    expect(cellsOf(back)).toEqual([...ROUTE].reverse());
    expect(legEndMilli(back)).toBe((DAY + e.days) * 1000);
    expect(back.party).toEqual({ people: e.porters, carts: 0, cattle: 0, horses: 0 });
    // opakované odeslání nic nezdvojí
    await sendShipment(
      { ...w.deps, travel },
      {
        fromVillageId: w.fromId,
        toVillageId: w.toId,
        bundle: bundle({ grainKg: 100 }),
        purpose: 'levy',
        refId: 'tempo:1',
        today: DAY,
      },
    );
    expect(travel.legs.size).toBe(2);
  });

  it('sendCorvee – noha lidí tam a zpět k homeUntil', async () => {
    const w = await tempoWorld();
    const travel = new InMemoryTravel();
    const stages = await stagesOf(w);
    // 61 dní roboty – tři lidé po 21, 20 a 20 dnech: dva dny návratu, dvě nohy zpět
    const result = await sendCorvee(
      { ...w.deps, travel },
      {
        fromVillageId: w.fromId,
        toVillageId: w.toId,
        laborDays: 61,
        refId: 'corvee:1',
        today: DAY,
      },
    );
    if (!result.ok) throw new Error(result.reason);
    const away = (await w.villages.find(w.fromId))!.state.people.filter(
      (p) => p.away?.refId === 'corvee:1',
    );
    const homeDays = [...new Set(away.map((p) => p.away!.untilDay!))].sort((a, b) => a - b);
    expect(homeDays.length).toBeGreaterThan(1);
    const there = travel.legs.get(`corvee:1:${w.fromId}:there`)!;
    expect(there).toMatchObject({ kind: 'people', homeVillageId: w.fromId });
    expect(cellsOf(there)).toEqual(ROUTE);
    expect(there.maps.map((m) => m.exit - m.enter)).toEqual(snowy(stages));
    expect(legStartMilli(there)).toBe(DAY * 1000);
    expect(legEndMilli(there)).toBeLessThanOrEqual(result.arrivesDay * 1000);
    expect(there.party).toEqual({ people: away.length, carts: 0, cattle: 0, horses: 0 });
    const backs = homeDays.map((day) => travel.legs.get(`corvee:1:${w.fromId}:back:${day}`)!);
    expect(backs.map(legEndMilli)).toEqual(homeDays.map((day) => day * 1000));
    expect(cellsOf(backs[0]!)).toEqual([...ROUTE].reverse());
    expect(backs.reduce((n, leg) => n + leg.party.people, 0)).toBe(away.length);
    expect(travel.legs.size).toBe(1 + homeDays.length);
  });

  it('sendMen – služba tam a zpět, ochrana jen tam', async () => {
    const w = await tempoWorld();
    const travel = new InMemoryTravel();
    const men = (await w.villages.find(w.fromId))!.state.people.filter(
      (p) => p.sex === 'male' && DAY - p.bornDay > 20 * 365,
    );
    const send = (kind: 'service' | 'protection', id: number): ReturnType<typeof sendMen> =>
      sendMen(
        { ...w.deps, travel },
        {
          fromVillageId: w.fromId,
          toVillageId: w.toId,
          personIds: [id],
          kind,
          days: kind === 'service' ? 20 : null,
          refId: `${kind}:1`,
          today: DAY,
        },
      );
    expect((await send('service', men[0]!.id)).ok).toBe(true);
    expect((await send('protection', men[1]!.id)).ok).toBe(true);
    const until = (await w.villages.find(w.fromId))!.state.people.find((p) => p.id === men[0]!.id)!
      .away!.untilDay!;
    expect(legEndMilli(travel.legs.get(`service:1:${w.fromId}:back:${until}`)!)).toBe(until * 1000);
    expect(travel.legs.get(`protection:1:${w.fromId}:there`)!.party.people).toBe(1);
    expect([...travel.legs.keys()].filter((k) => k.startsWith('protection:'))).toHaveLength(1);
    // ochrana u pána od příchodu do odvolání – konec dá až propuštění (away-ends)
    const guard = (await w.villages.find(w.fromId))!.state.people.find((p) => p.id === men[1]!.id)!;
    expect(guard.away?.atHostFrom).toBe(
      DAY + travelLegDays({ stages: await stagesOf(w) }, DAY * 1000),
    );
    expect(guard.away).not.toHaveProperty('atHostUntil');
  });

  it('sendGuardsHome – noha zpět končí v away-ends', async () => {
    const villages = new InMemoryVillages();
    const travel = new InMemoryTravel();
    const stages = typicalStages(2);
    const host = await villages.add('s-host', 'Dub', receiver());
    const home = await villages.add('s-home', 'Lhota', sender());
    await sendGuardsHome(
      { villages, travel },
      {
        hostId: host.id,
        homeId: home.id,
        personIds: [1, 2],
        refId: 'protection:v:host',
        route: { home: { x: 0, y: 0 }, host: { x: 2, y: 0 }, stages },
        today: DAY,
        refs: { leave: 'leave', home: 'home' },
      },
    );
    const ends = villages.inbox.events.find((e) => e.body.kind === 'away-ends')!.body;
    if (ends.kind !== 'away-ends') throw new Error('čekal se návrat');
    expect(ends.untilDay).toBe(DAY + travelLegDays({ stages }, DAY * 1000));
    const leg = travel.legs.get(`protection:v:host:${home.id}:back:${ends.untilDay}`)!;
    expect(legEndMilli(leg)).toBe(ends.untilDay * 1000);
    expect(cellsOf(leg)).toEqual([
      { x: 2, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 0 },
    ]);
    expect(leg.party).toEqual({ people: 2, carts: 0, cattle: 0, horses: 0 });
  });

  it('krok světa – prune smaže skončené nohy', async () => {
    const travel = new InMemoryTravel();
    const leg = (key: string, exit: number): TravelLegRecord => ({
      key,
      kind: 'people',
      homeVillageId: 'h',
      maps: [{ cell: { x: 0, y: 0 }, enter: exit - 500, exit }],
      party: { people: 1, carts: 0, cattle: 0, horses: 0 },
    });
    await travel.record([
      leg('old', DAY * 1000 - 1001),
      leg('yesterday', DAY * 1000 - 1000),
      leg('today', DAY * 1000 + 200),
    ]);
    await runWorldTasks(
      {
        invites: new InMemoryInvites(),
        activity: new InMemoryActivity(),
        credits: new InMemoryCredits(),
        notices: new InMemoryNotices(),
        houses: new InMemoryHouses(),
        travel,
      },
      { now: new Date(0), today: DAY },
    );
    expect([...travel.legs.keys()].sort()).toEqual(['today', 'yesterday']);
  });
});

describe('zásilka do zaniklé vsi', () => {
  it('cíl zanikl před příjezdem: zboží se vrátí odesílateli (bilance zůstane)', async () => {
    const w = await world();
    const fromBefore = (await w.villages.find(w.fromId))!.state;
    const before = stock(fromBefore);
    const kinBefore = sexAndBirth(fromBefore.people);
    await sendShipment(w.deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      bundle: SMALL,
      purpose: 'levy',
      refId: REF,
      today: DAY,
    });
    // cíl vymře
    const target = (await w.villages.find(w.toId))!;
    await w.villages.save(w.toId, { ...target.state, extinctDay: DAY + 1 }, target.version);
    expect(await reconcileShipments(w.deps, DAY + 2)).toBe(1);
    expect(await reconcileShipments(w.deps, DAY + 3)).toBe(0);
    const back = (await w.villages.inbox.pending(w.fromId, 0, DAY + 100)).filter(
      (e) => e.body.kind === 'shipment',
    );
    expect(back).toHaveLength(1);
    expect(back[0]!.day).toBe(DAY + 2 + ARRIVE);
    const from = await deliver(w, w.fromId, DAY + 2 + ARRIVE);
    expect(stock(from)).toEqual({ ...before, people: before.people! });
    // vrátili se tytéž lidé (pohlaví a den narození), ne nově vylosovaní
    expect(sexAndBirth(from.people)).toEqual(kinBefore);
    expect(from.chronicle.some((e) => e.kind === 'shipment-received' && e.returned)).toBe(true);
    expect(w.shipments.rows[0]!.settledAt).not.toBeNull();
  });

  it('cíl už zanikl při odeslání: zásilka se nepošle', async () => {
    const dead = receiver();
    dead.extinctDay = DAY - 5;
    const w = await world(dead);
    const result = await sendShipment(w.deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      bundle: SMALL,
      purpose: 'levy',
      refId: REF,
      today: DAY,
    });
    expect(result).toEqual({ ok: false, reason: 'Cílová ves zanikla.' });
  });

  it('doručená zásilka se v obnově vyřídí a nevrací', async () => {
    const w = await world();
    await sendShipment(w.deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      bundle: SMALL,
      purpose: 'levy',
      refId: REF,
      today: DAY,
    });
    // cíl zásilku použil (dopočet do příjezdu) a pak vymřel
    const target = (await w.villages.find(w.toId))!;
    const events = await w.villages.inbox.pending(w.toId, 0, DAY + 100);
    const arrived = advanceVillage(target.state, DAY + ARRIVE + 1, null, null, events);
    await w.villages.save(w.toId, { ...arrived, extinctDay: DAY + ARRIVE + 2 }, target.version);
    expect(await reconcileShipments(w.deps, DAY + ARRIVE + 3)).toBe(0);
    expect(w.shipments.rows[0]!.settledAt).not.toBeNull();
    expect(
      (await w.villages.inbox.pending(w.fromId, 0, DAY + 100)).filter(
        (e) => e.body.kind === 'shipment',
      ),
    ).toHaveLength(0);
  });
});

describe('zásilka do vsi na cestě (CR 15. 12. 2026 – r2-inbox-events 2)', () => {
  it('cíl se stěhuje: zásilka se nepošle, ves si zboží nechá', async () => {
    const moving = receiver();
    moving.journey = { direction: 'N', departedDay: DAY - 2, arrivalDay: DAY + 30 };
    const w = await world(moving);
    const before = stock((await w.villages.find(w.fromId))!.state);
    const result = await sendShipment(w.deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      bundle: SMALL,
      purpose: 'levy',
      refId: REF,
      today: DAY,
    });
    expect(result).toEqual({ ok: false, reason: SHIPMENT_TARGET_TRAVELLING });
    expect(w.shipments.rows).toHaveLength(0);
    expect(stock((await w.villages.find(w.fromId))!.state)).toEqual(before);
  });

  it('cíl se vydal na cestu dřív, než zásilka došla: zboží se vrátí odesílateli', async () => {
    const w = await world();
    const before = stock((await w.villages.find(w.fromId))!.state);
    await sendShipment(w.deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      bundle: SMALL,
      purpose: 'levy',
      refId: REF,
      today: DAY,
    });
    // cíl odešel den po odeslání a na cestě se jen posouvá den (přeskočí příjezd zásilky)
    const target = (await w.villages.find(w.toId))!;
    const travelling = {
      ...target.state,
      journey: { direction: 'N' as const, departedDay: DAY + 1, arrivalDay: DAY + ARRIVE + 30 },
    };
    const skipped = advanceVillage(travelling, DAY + ARRIVE + 2, null, null, []);
    await w.villages.save(w.toId, skipped, target.version);
    expect(await reconcileShipments(w.deps, DAY + ARRIVE + 2)).toBe(1);
    expect(await reconcileShipments(w.deps, DAY + ARRIVE + 3)).toBe(0);
    const back = (await w.villages.inbox.pending(w.fromId, 0, DAY + 200)).filter(
      (e) => e.body.kind === 'shipment',
    );
    expect(back).toHaveLength(1);
    const from = await deliver(w, w.fromId, back[0]!.day);
    expect(stock(from)).toEqual({ ...before, people: before.people! });
    expect(w.shipments.rows[0]!.settledAt).not.toBeNull();
  });
});

describe('runWorldTasks', () => {
  it('obnova zásilek je součástí úloh světa', async () => {
    const w = await world();
    const post = w.villages.inbox.post.bind(w.villages.inbox);
    let failures = 1;
    w.villages.inbox.post = (event) =>
      failures-- > 0 ? Promise.reject(new Error('pád')) : post(event);
    await sendShipment(w.deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      bundle: SMALL,
      purpose: 'levy',
      refId: REF,
      today: DAY,
    }).catch(() => undefined);
    const houses = new InMemoryHouses();
    await runWorldTasks(
      {
        invites: new InMemoryInvites(),
        activity: new InMemoryActivity(),
        credits: new InMemoryCredits(),
        notices: new InMemoryNotices(),
        houses,
        shipments: w.deps,
      },
      { now: new Date(0), today: DAY },
    );
    expect(w.villages.inbox.events).toHaveLength(1);
  });
});

describe('obnova zásilek s posunem času hráče', () => {
  it('vrácená zásilka vyrazí zpět dnes ve dni držitele odesílatele', async () => {
    const w = await world();
    await sendShipment(w.deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      bundle: SMALL,
      purpose: 'levy',
      refId: REF,
      today: DAY,
    });
    const target = (await w.villages.find(w.toId))!;
    await w.villages.save(w.toId, { ...target.state, extinctDay: DAY + 1 }, target.version);
    const sender = (await w.villages.find(w.fromId))!;
    const owner = (await w.deps.settlements.find(sender.settlementId))!.ownerId;
    const offsets = new InMemoryTimeOffsets();
    offsets.offsets.set(owner, 40);
    // den světa DAY − 38 je pro držitele odesílatele DAY + 2
    expect(await reconcileShipments({ ...w.deps, offsets }, DAY - 38)).toBe(1);
    const back = (await w.villages.inbox.pending(w.fromId, 0, DAY + 100)).filter(
      (e) => e.body.kind === 'shipment',
    );
    expect(back.map((e) => e.day)).toEqual([DAY + 2 + ARRIVE]);
  });
});

describe('zásilka nese zprávy tam i zpět (news.md – Pravidla 2; plán zpráv – Úloha 5)', () => {
  const vine: TidingFact = { kind: 'discovery', discovery: 'vineyard' };
  const mint: TidingFact = { kind: 'discovery', discovery: 'mint' };

  it('cílová ves zná zprávy odesílatele a stopy na cestě; nosiči domů nesou její zprávy', async () => {
    const w = await world();
    w.villages.edit(w.fromId, (s) => {
      s.tidings = [{ fact: vine, since: DAY - 5 }];
    });
    w.villages.edit(w.toId, (s) => {
      s.tidings = [{ fact: mint, since: DAY - 9 }];
    });
    const caravans = new InMemoryCaravans();
    // cesta tam (0,0) → (3,1) jde přes (1,1) a (2,1); zpět přes (2,0) a (1,0)
    for (const [key, cell] of [
      ['tam', { x: 2, y: 1 }],
      ['zpet', { x: 1, y: 0 }],
      ['mimo', { x: 0, y: 3 }],
    ] as const) {
      caravans.traces.set(key, { key, cell, day: DAY - 3 });
    }
    const deps = { ...w.deps, caravans };
    const result = await sendShipment(deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      bundle: SMALL,
      purpose: 'levy',
      refId: REF,
      today: DAY,
    });
    expect(result.ok).toBe(true);
    const arrives = (result as { arrivesDay: number }).arrivesDay;
    const [event] = await w.villages.inbox.pending(w.toId, 0, DAY + 100);
    const body = (event!.body as Extract<VillageEventBody, { kind: 'shipment' }>).shipment;
    expect(body.tidings).toEqual([vine, { kind: 'raid', cell: { x: 2, y: 1 }, day: DAY - 3 }]);
    expect(body.returnDays).toBeGreaterThan(0);

    const state = await deliver(w, w.toId, arrives);
    expect(state.tidings).toContainEqual({ fact: vine, since: arrives });
    expect(state.chronicle).toContainEqual({
      day: arrives,
      kind: 'tiding',
      fact: vine,
      source: 'shipment',
    });
    // nosiči domů ponesou, co cílová ves znala v den příchodu
    const home = {
      villageId: w.fromId,
      day: arrives + body.returnDays!,
      ref: `${body.key}:tidings`,
      body: { kind: 'tidings', tidings: [mint], source: 'shipment' },
      departDay: arrives,
    };
    expect(state.outbox).toContainEqual(home);

    // pošta cílové vsi je doručí odesílateli se stopami na cestě zpět
    const record = (await w.villages.find(w.toId))!;
    state.lastDay = arrives;
    expect(await w.villages.save(w.toId, state, record.version)).not.toBeNull();
    await deliverVillageMail(deps, w.toId);
    const told = (await w.villages.inbox.pending(w.fromId, 0, DAY + 400)).filter(
      (e) => e.body.kind === 'tidings',
    );
    expect(told.map((e) => [e.day, e.body])).toEqual([
      [
        home.day,
        {
          kind: 'tidings',
          tidings: [mint, { kind: 'raid', cell: { x: 1, y: 0 }, day: DAY - 3 }],
          source: 'shipment',
        },
      ],
    ]);
  });

  it('odesílatel mimo zprávy – zásilka bez zpráv a bez cesty zpět', async () => {
    const w = await world();
    await sendShipment(w.deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      bundle: SMALL,
      purpose: 'levy',
      refId: REF,
      today: DAY,
    });
    const [event] = await w.villages.inbox.pending(w.toId, 0, DAY + 100);
    const body = (event!.body as Extract<VillageEventBody, { kind: 'shipment' }>).shipment;
    expect(body).not.toHaveProperty('tidings');
    expect(body).not.toHaveProperty('returnDays');
  });
});

describe('hosté na robotě nesou zprávy (news.md – Pravidla 2; plán zpráv – Úloha 7)', () => {
  const vine: TidingFact = { kind: 'discovery', discovery: 'vineyard' };

  it('hostitel slyší zprávy domova hostů se stopami na cestě; hosté mají dny cesty domů', async () => {
    const w = await world();
    w.villages.edit(w.fromId, (s) => {
      s.tidings = [{ fact: vine, since: DAY - 5 }];
    });
    w.villages.edit(w.toId, (s) => {
      s.tidings = [];
    });
    const caravans = new InMemoryCaravans();
    caravans.traces.set('tam', { key: 'tam', cell: { x: 2, y: 1 }, day: DAY - 3 });
    const result = await sendCorvee(
      { ...w.deps, caravans },
      {
        fromVillageId: w.fromId,
        toVillageId: w.toId,
        laborDays: 10,
        refId: 'corvee:1',
        today: DAY,
      },
    );
    expect(result.ok).toBe(true);
    const arrives = (result as { arrivesDay: number }).arrivesDay;
    const [event] = await w.villages.inbox.pending(w.toId, 0, DAY + 100);
    const body = event!.body as Extract<VillageEventBody, { kind: 'guests-arrive' }>;
    const raid: TidingFact = { kind: 'raid', cell: { x: 2, y: 1 }, day: DAY - 3 };
    expect(body.tidings).toEqual([vine, raid]);
    expect(body.guests.every((g) => g.returnDays !== undefined && g.returnDays > 0)).toBe(true);
    const state = await deliver(w, w.toId, arrives);
    expect(state.tidings?.map((t) => t.fact)).toEqual([vine, raid]);
    expect(state.chronicle).toContainEqual({
      day: arrives,
      kind: 'tiding',
      fact: vine,
      source: 'guests',
    });
  });

  it('domov mimo zprávy – hosté bez zpráv', async () => {
    const w = await world();
    await sendCorvee(w.deps, {
      fromVillageId: w.fromId,
      toVillageId: w.toId,
      laborDays: 10,
      refId: 'corvee:1',
      today: DAY,
    });
    const [event] = await w.villages.inbox.pending(w.toId, 0, DAY + 100);
    expect(event!.body).not.toHaveProperty('tidings');
  });
});

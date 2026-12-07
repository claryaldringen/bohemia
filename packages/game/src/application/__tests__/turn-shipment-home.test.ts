import { describe, expect, it } from 'vitest';
import { TOTAL_GAME_DAYS } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { TURN_AT_TARGET, type VillageState } from '../../domain/village';
import { makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import { DAY, bundle, receiver, sender } from '../../domain/vassalage/__tests__/shipment-fixtures';
import { reconcileShipments, sendShipment, type ShipmentDeps } from '../shipments';
import { turnTripHome, type TurnTripHomeDeps } from '../turn-trip-home';
import { InMemoryDialogs } from './in-memory-dialogs';
import { InMemoryPlayerLock } from './in-memory-locks';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryShipments } from './in-memory-shipments';
import { InMemoryTravel } from './in-memory-travel';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryVillages } from './in-memory-villages';

// Domů i pro zásilku dávek pánovi (trade.md – Návrat výpravy; Martin 7. 12. 2026: „Ano, mají“):
// zásilka, která ještě nedošla, se otočí a vrátí se se vším, co nesla; do cíle nedojde. Dávka
// pánovi nedorazí – jako by ji vazal neposlal: neplnění (vassalage.md – Neplnění).

const landscape = makeLandscape({ size: 48 });

interface World {
  deps: ShipmentDeps & TurnTripHomeDeps;
  villages: InMemoryVillages;
  shipments: InMemoryShipments;
  vassalages: InMemoryVassalages;
  travel: InMemoryTravel;
  fromId: string;
  toId: string;
  vassalageId: string;
  dialogId: string;
}

async function world(): Promise<World> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const shipments = new InMemoryShipments();
  const vassalages = new InMemoryVassalages();
  const dialogs = new InMemoryDialogs();
  const travel = new InMemoryTravel();
  const a = await settlements.seatAtOrigin({
    ownerId: 'vazal',
    landscapeSeed: 11,
    layerVersions: CURRENT_LAYER_VERSIONS,
  });
  const b = (await settlements.create({
    ownerId: 'pan',
    landscapeSeed: 12,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x: 3, y: 1 },
  }))!;
  const from = await villages.add(a.id, 'Dub', sender());
  const to = await villages.add(b.id, 'Lhota', receiver());
  const v = await vassalages.create({
    lordHouseId: 'h-pan',
    vassalHouseId: 'h-vazal',
    terms: { tribute: bundle({ grainKg: 400 }) },
    origin: 'negotiation',
    sinceAt: new Date(0),
    sinceDay: DAY - 100,
  });
  const dialog = (await dialogs.openOnce(`levy:${v.id}:500`, {
    playerId: 'vazal',
    kind: 'levy',
    refId: v.id,
    year: 500,
    body: {},
  }))!;
  return {
    deps: {
      shipments,
      villages,
      settlements,
      locks: new InMemoryPlayerLock(),
      now: () => new Date(0),
      travel,
      dialogs,
      vassalages,
    },
    villages,
    shipments,
    vassalages,
    travel,
    fromId: from.id,
    toId: to.id,
    vassalageId: v.id,
    dialogId: dialog.id,
  };
}

/** Vazal pošle v den DAY pánovi dávku 400 kg obilí – id výpravy a den příchodu. */
async function levySent(
  w: World,
  purpose = 'levy',
): Promise<{ id: number; arrivesDay: number; shipmentId: string }> {
  const out = await sendShipment(w.deps, {
    fromVillageId: w.fromId,
    toVillageId: w.toId,
    bundle: bundle({ grainKg: 400 }),
    purpose,
    refId: `${purpose}:${w.dialogId}:${w.fromId}`,
    today: DAY,
  });
  if (!out.ok) throw new Error(out.reason);
  const e = (await w.villages.find(w.fromId))!.state.trade!.expeditions.at(-1)!;
  return { id: e.id, arrivesDay: out.arrivesDay, shipmentId: out.shipmentId };
}

const turn = (w: World, expeditionId: number, today: number): ReturnType<typeof turnTripHome> =>
  turnTripHome(w.deps, { villageId: w.fromId, expeditionId, today, landscape });

/** Události schránky vsi `id` po dni `after` – druh, klíč zásilky a den. */
async function mail(w: World, id: string, after: number): Promise<[string, string, number][]> {
  const pending = await w.villages.inbox.pending(id, after, TOTAL_GAME_DAYS);
  return pending.map((e) => [
    e.body.kind,
    e.body.kind === 'shipment' ? e.body.shipment.key : '',
    e.day,
  ]);
}

describe('turnTripHome – zásilka dávek pánovi se na rozkaz vrátí', () => {
  it('příchod do cíle zmizí, domů se vrátí vše v den návratu; řádek vyřízený, neplnění', async () => {
    const w = await world();
    const { id, arrivesDay, shipmentId } = await levySent(w);
    expect(arrivesDay).toBeGreaterThan(DAY + 2);
    // klik v DAY + 1 – otočí se ráno DAY + 2, šla 2 dny, doma DAY + 4
    expect(await turn(w, id, DAY + 1)).toEqual({ ok: true, returnDay: DAY + 4 });
    expect(await mail(w, w.toId, DAY - 1)).toEqual([]);
    expect(await mail(w, w.fromId, DAY + 1)).toEqual([
      ['shipment', `ship:${w.fromId}:${id}:back`, DAY + 4],
    ]);
    const back = (await w.villages.inbox.pending(w.fromId, DAY + 1, TOTAL_GAME_DAYS))[0]!.body;
    expect(back).toMatchObject({
      kind: 'shipment',
      shipment: { grainKg: 400, fromName: 'Lhota', returned: true, turned: true },
    });
    const record = (await w.shipments.byId(shipmentId))!;
    expect(record.settledAt).not.toBeNull();
    expect(w.vassalages.breachLog).toEqual([{ id: w.vassalageId, kind: 'levy', day: DAY + 1 }]);
    const state: VillageState = (await w.villages.find(w.fromId))!.state;
    expect(state.trade!.expeditions.find((e) => e.id === id)!.turnedDay).toBe(DAY + 2);
    // obnova zásilek nic dalšího neudělá
    await reconcileShipments(w.deps, DAY + 1);
    expect(await mail(w, w.fromId, DAY + 1)).toHaveLength(1);
    expect(w.vassalages.breachLog).toHaveLength(1);
  });

  it('registr cest: noha tam končí ráno dne otočení', async () => {
    const w = await world();
    const { id } = await levySent(w);
    await turn(w, id, DAY + 1);
    const there = [...w.travel.legs.entries()].find(([k]) => k.endsWith(':there'))![1];
    expect(there.maps.at(-1)!.exit).toBe((DAY + 2) * 1000);
  });

  it('zásilku, která už došla, ani jinou než dávky otočit nejde', async () => {
    const w = await world();
    const { id, arrivesDay } = await levySent(w);
    expect(await turn(w, id, arrivesDay - 1)).toEqual({ ok: false, reason: TURN_AT_TARGET });
    expect(w.vassalages.breachLog).toEqual([]);
  });

  it('pád po uložení vsi – obnova zásilek dokončí otočení', async () => {
    const w = await world();
    const { id, shipmentId } = await levySent(w);
    // jen záměr ve stavu vsi (jako by use-case spadl hned po uložení)
    const rec = (await w.villages.find(w.fromId))!;
    const state = structuredClone(rec.state);
    const e = state.trade!.expeditions.find((x) => x.id === id)!;
    e.turnedDay = DAY + 2;
    e.days = 4;
    e.cost = e.porters * 4;
    await w.villages.save(w.fromId, state, rec.version);
    await reconcileShipments(w.deps, DAY + 1);
    expect(await mail(w, w.toId, DAY - 1)).toEqual([]);
    expect(await mail(w, w.fromId, DAY + 1)).toEqual([
      ['shipment', `ship:${w.fromId}:${id}:back`, DAY + 4],
    ]);
    expect((await w.shipments.byId(shipmentId))!.settledAt).not.toBeNull();
  });
});

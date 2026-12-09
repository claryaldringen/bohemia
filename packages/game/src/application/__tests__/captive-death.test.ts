import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { kin } from '../../domain/village/__tests__/kin-fixtures';
import { horseVillage } from '../../domain/village/__tests__/horse-fixtures';
import type { VillageMail } from '../../domain/village/types';
import { newJourney, type CampaignMap, type JourneyState } from '../../domain/war';
import type { TickOut } from '../../domain/war/campaign-tick';
import { land } from '../../domain/war/__tests__/battle-fixtures';
import { takeCaptives } from '../../domain/war/journey-captives';
import type { MessengerDeps } from '../messengers';
import { deliverVillageMail, type VillageMailDeps } from '../village-mail';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';

// Zajatec zemřel ve své vsi (oprava 9. 12. 2026 – plán 2026-12-08-captives-forest-herds, Úloha 8):
// pošta doručí zprávu `captive-died` z odchozí schránky vsi zajatce do schránky vsi věznitele
// a výpravě věznitele, která zajatce vede, zapíše záměr `captive-out` (výprava cizí vsi nečte).

const NOW = new Date(OFFICIAL_WORLD.startMs + 400 * 86_400_000);
const MAP: CampaignMap = { landscape: land(), obstacles: null, villageIds: [] };
const PLACE = (villageId: string, x: number): JourneyState['home'] => ({
  villageId,
  name: villageId,
  cell: { x, y: 0 },
  pos: { x: 5, z: 5 },
});

interface World {
  deps: VillageMailDeps & { messengers: MessengerDeps };
  villages: InMemoryVillages;
  journeys: InMemoryJourneys;
  lhota: string;
  brod: string;
  prisonerId: string;
}

/** Lhota (pa) a Brod (pb); výprava hráče pb vede zajatou ženu Lhoty číslo 900. */
async function setup(): Promise<World> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const houses = new InMemoryHouses();
  const seat = (ownerId: string, x: number): Parameters<InMemorySettlements['createSeat']>[0] => ({
    ownerId,
    landscapeSeed: 11 + x,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x, y: 0 },
  });
  const a = (await settlements.createSeat(seat('pa', 0)))!;
  const b = (await settlements.createSeat(seat('pb', 1)))!;
  const lhota = (await villages.add(a.id, 'Lhota', horseVillage())).id;
  const brod = (await villages.add(b.id, 'Brod', horseVillage())).id;
  const journeys = new InMemoryJourneys();
  const day = villages.records.get(brod)!.state.lastDay;
  const s = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'pb',
      houseId: 'hb',
      home: PLACE(brod, 1),
      recruits: [{ ref: { villageId: brod, personId: 1 }, lord: true, strength: 1, fight: 50 }],
      startMs: NOW.getTime(),
    },
    OFFICIAL_WORLD,
  );
  const out: TickOut = { events: [], notices: [] };
  const person = kin({ id: 900, age: 30, sex: 'female' }, day);
  takeCaptives(
    s,
    [
      {
        person,
        home: { villageId: lhota, playerId: 'pa', houseId: 'ha', home: PLACE(lhota, 0) },
        cell: { x: 1, y: 0 },
        pos: { x: 20, z: 20 },
      },
    ],
    brod,
    s.tick,
    out,
  );
  await journeys.create(s);
  const prisonerId = s.members.find((m) => m.captive)!.captive!.prisonerId;
  const messengers: MessengerDeps = {
    villages,
    settlements,
    houses,
    journeys,
    cells: { mapOf: () => Promise.resolve(MAP), villageMapOf: () => Promise.resolve(MAP) },
    world: OFFICIAL_WORLD,
    seeds: { nextSeed: () => 77 },
    newId: () => 'jny',
  };
  return {
    deps: { villages, settlements, messengers },
    villages,
    journeys,
    lhota,
    brod,
    prisonerId,
  };
}

function died(w: World, prisonerId = w.prisonerId): VillageMail {
  const day = w.villages.records.get(w.lhota)!.state.lastDay;
  return {
    villageId: w.brod,
    day,
    ref: `captive-died:${prisonerId}`,
    body: { kind: 'captive-died', prisonerId },
  };
}

describe('pošta – zajatec zemřel ve své vsi', () => {
  it('schránka vsi věznitele captive-died a výprava věznitele záměr captive-out', async () => {
    const w = await setup();
    const mail = died(w);
    w.villages.edit(w.lhota, (s) => {
      s.outbox = [mail];
    });
    await deliverVillageMail(w.deps, w.lhota);
    expect(
      w.villages.inbox.events.filter((e) => e.villageId === w.brod).map((e) => e.body),
    ).toEqual([mail.body]);
    expect(w.journeys.intents.map((i) => [i.journeyId, i.byPlayer, i.body])).toEqual([
      ['j1', 'pb', { kind: 'captive-out', prisonerId: w.prisonerId, why: 'died' }],
    ]);
    expect(w.villages.records.get(w.lhota)!.state.outbox).toBeUndefined();
  });

  it('výprava zajatce nevede – záměr nejde, schránka vsi věznitele ano', async () => {
    const w = await setup();
    const mail = died(w, 'journey:j1:jinde:5');
    w.villages.edit(w.lhota, (s) => {
      s.outbox = [mail];
    });
    await deliverVillageMail(w.deps, w.lhota);
    expect(w.journeys.intents).toEqual([]);
    expect(w.villages.inbox.events.filter((e) => e.villageId === w.brod)).toHaveLength(1);
  });
});

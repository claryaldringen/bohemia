import { describe, expect, it } from 'vitest';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import {
  DAY,
  dwelling,
  trackedVillage,
  village,
  type KinSpec,
} from '../../domain/village/__tests__/kin-fixtures';
import type { VillageState } from '../../domain/village';
import { applyInboxDay, settleAppointee } from '../../domain/village';
import type { TidingFact } from '../../domain/world/tidings';
import { appointLords } from '../appoint-lord';
import { deliverVillageMail } from '../village-mail';
import type { CaravanRaidTrace } from '../caravan-raids';
import { settleSuccessionOf } from '../player-departure';
import { InMemoryHouses } from './in-memory-houses';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';

// Dosazení vojvody use-case (seniorate.md – Ves bez muže rodu – dosazení vojvody).

const PLAYER = 'hrac-1';

/** Ves rodu: vojvoda 10, nástupce 11 a (volitelně) další muži. */
function lordVillage(extra: KinSpec[]): VillageState {
  const state = trackedVillage([
    { id: 10, age: 50, sex: 'male' },
    { id: 11, age: 28, sex: 'male', father: 10 },
    ...extra,
  ]);
  state.storesKg = 500;
  return state;
}

function waitingVillage(): VillageState {
  return village([], [dwelling(1)], {
    manorId: 1,
    nextId: 500,
    dynasty: { lordId: null, lords: [{ id: 1, fromDay: 0, toDay: DAY - 3 }], endedDay: DAY - 3 },
    awaitingLord: { sinceDay: DAY - 3 },
  });
}

async function world(source: VillageState): Promise<{
  deps: { settlements: InMemorySettlements; villages: InMemoryVillages; houses: InMemoryHouses };
  houses: InMemoryHouses;
  villages: InMemoryVillages;
  waitingId: string;
  sourceId: string;
}> {
  const houses = new InMemoryHouses();
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  await houses.create({ playerId: PLAYER, kind: 'player', createdAt: new Date(0) });
  const seat = await settlements.seatAtOrigin({
    ownerId: PLAYER,
    landscapeSeed: 11,
    layerVersions: CURRENT_LAYER_VERSIONS,
  });
  const far = (await settlements.create({
    ownerId: PLAYER,
    landscapeSeed: 12,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x: 3, y: 1 },
  }))!;
  const waiting = await villages.add(seat.id, 'Lhota', waitingVillage());
  const from = await villages.add(far.id, 'Dub', source);
  return {
    deps: { settlements, villages, houses },
    houses,
    villages,
    waitingId: waiting.id,
    sourceId: from.id,
  };
}

const ELDER: KinSpec = { id: 12, age: 20, sex: 'male', father: 10, spouse: 20 };
const WIFE: KinSpec = { id: 20, age: 18, sex: 'female', spouse: 12 };

describe('appointLords', () => {
  it('pošle nejstaršího vhodného muže; příjezd za 2 × vzdálenost dní, kronika obou vsí', async () => {
    const w = await world(lordVillage([ELDER, WIFE]));
    const sent = await appointLords(w.deps, { playerId: PLAYER, today: DAY });
    expect(sent).toBe(1);
    const target = (await w.villages.find(w.waitingId))!;
    // sídlo [0,0] a [3,1] – tři mapy daleko, 2 dny na mapu
    expect(target.state.awaitingLord?.appointee).toEqual({
      fromVillageId: w.sourceId,
      personId: 12,
      arrivesDay: DAY + 6,
    });
    const events = await w.villages.inbox.pending(w.waitingId, 0, DAY + 100);
    expect(events).toHaveLength(1);
    expect(events[0]!.day).toBe(DAY + 6);
    expect(events[0]!.body.kind).toBe('lord-arrives');
    const source = (await w.villages.find(w.sourceId))!;
    expect(source.state.people.map((p) => p.id)).toEqual([10, 11]);
    expect(source.state.chronicle.at(-1)).toMatchObject({
      kind: 'lord-sent',
      villageName: 'Lhota',
    });
    // po příjezdu je v cílové vsi vojvodou a kronika to řekne
    const body = events[0]!.body;
    if (body.kind !== 'lord-arrives') throw new Error('čekal se příjezd');
    const state = structuredClone(target.state);
    const chronicle = settleAppointee(state, DAY + 6, body.party);
    expect(chronicle).toEqual([{ day: DAY + 6, kind: 'lord' }]);
    expect(state.dynasty?.lordId).not.toBeNull();
  });

  it('opakované volání nic nezdvojí', async () => {
    const w = await world(lordVillage([ELDER, WIFE]));
    expect(await appointLords(w.deps, { playerId: PLAYER, today: DAY })).toBe(1);
    expect(await appointLords(w.deps, { playerId: PLAYER, today: DAY })).toBe(0);
    expect(await appointLords(w.deps, { playerId: PLAYER, today: DAY + 1 })).toBe(0);
    expect(await w.villages.inbox.pending(w.waitingId, 0, DAY + 100)).toHaveLength(1);
    const source = (await w.villages.find(w.sourceId))!;
    expect(source.state.chronicle.filter((e) => e.kind === 'lord-sent')).toHaveLength(1);
  });

  it('přerušení po zápisu čekání dokončí další volání (muž odejde, družina se neposílá dvakrát)', async () => {
    const w = await world(lordVillage([ELDER, WIFE]));
    // simulovaný pád: cílová ves už vyslance má, ale muž dosud nevyrazil
    const target = (await w.villages.find(w.waitingId))!;
    await w.villages.save(
      w.waitingId,
      {
        ...target.state,
        awaitingLord: {
          sinceDay: DAY - 3,
          appointee: { fromVillageId: w.sourceId, personId: 12, arrivesDay: DAY + 6 },
        },
      },
      target.version,
    );
    await appointLords(w.deps, { playerId: PLAYER, today: DAY });
    await appointLords(w.deps, { playerId: PLAYER, today: DAY });
    expect(await w.villages.inbox.pending(w.waitingId, 0, DAY + 100)).toHaveLength(1);
    const source = (await w.villages.find(w.sourceId))!;
    expect(source.state.people.some((p) => p.id === 12)).toBe(false);
  });

  it('souběžná změna vsi odkud: do cíle jde tatáž rodina, která odešla (inbox-events nález 3)', async () => {
    const w = await world(lordVillage([ELDER, WIFE]));
    let changed = false;
    // worker ves mezi výpočtem odchodu a uložením posune – narodí se dítě muže, který odchází
    w.villages.beforeSave = (id): void => {
      if (id !== w.sourceId || changed) return;
      changed = true;
      w.villages.edit(id, (state) => {
        state.people.push({
          id: 30,
          bornDay: DAY,
          dwellingId: 1,
          sex: 'male',
          fatherId: 12,
          motherId: 20,
        });
      });
    };
    expect(await appointLords(w.deps, { playerId: PLAYER, today: DAY })).toBe(1);
    const events = await w.villages.inbox.pending(w.waitingId, 0, DAY + 100);
    expect(events).toHaveLength(1);
    const body = events[0]!.body;
    if (body.kind !== 'lord-arrives') throw new Error('čekal se příjezd');
    const source = (await w.villages.find(w.sourceId))!;
    // kdo z vsi odkud zmizel, je v družině – nikdo se neztratil ani nezdvojil
    expect(body.party.people.map((p) => p.id).sort((a, b) => a - b)).toEqual([12, 20, 30]);
    expect(source.state.people.map((p) => p.id)).toEqual([10, 11]);
  });

  it('přerušení po odchodu: družina čeká v odchozí schránce vsi a pošta ji doručí', async () => {
    const w = await world(lordVillage([ELDER, WIFE]));
    const post = w.villages.inbox.post.bind(w.villages.inbox);
    let failed = false;
    w.villages.inbox.post = async (event) => {
      if (!failed && event.body.kind === 'lord-arrives') {
        failed = true;
        throw new Error('pád');
      }
      return post(event);
    };
    await appointLords(w.deps, { playerId: PLAYER, today: DAY });
    const source = (await w.villages.find(w.sourceId))!;
    expect(source.state.people.map((p) => p.id)).toEqual([10, 11]);
    expect(source.state.outbox?.map((m) => m.body.kind)).toEqual(['lord-arrives']);
    expect(await w.villages.inbox.pending(w.waitingId, 0, DAY + 100)).toHaveLength(0);
    await deliverVillageMail({ villages: w.villages, settlements: w.deps.settlements }, w.sourceId);
    expect(await w.villages.inbox.pending(w.waitingId, 0, DAY + 100)).toHaveLength(1);
    expect((await w.villages.find(w.sourceId))!.state.outbox).toBeUndefined();
  });

  it('ves vyslance odešla z rodu: druhý vyslanec ze sousední vsi nezmizí (kolize `ref`)', async () => {
    const w = await world(lordVillage([ELDER, WIFE]));
    const second = (await w.deps.settlements.create({
      ownerId: PLAYER,
      landscapeSeed: 13,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: { x: 1, y: 0 },
    }))!;
    const other = await w.villages.add(
      second.id,
      'Buk',
      lordVillage([{ id: 13, age: 19, sex: 'male', father: 10 }]),
    );
    expect(await appointLords(w.deps, { playerId: PLAYER, today: DAY })).toBe(1);
    // ves prvního vyslance (12) mezitím připadla jinému rodu (postoupení)
    const far = w.deps.settlements.settlements.find(
      (s) => s.id === w.villages.records.get(w.sourceId)!.settlementId,
    )!;
    (far as { ownerId: string }).ownerId = 'jiny-hrac';
    await appointLords(w.deps, { playerId: PLAYER, today: DAY + 1 }); // zapomene vyslance
    expect(await appointLords(w.deps, { playerId: PLAYER, today: DAY + 1 })).toBe(1);
    const events = await w.villages.inbox.pending(w.waitingId, 0, DAY + 100);
    expect(events).toHaveLength(2);
    const men = events.map((e) => (e.body.kind === 'lord-arrives' ? e.body.party.manId : -1));
    expect(men.sort((a, b) => a - b)).toEqual([12, 13]);
    expect((await w.villages.find(other.id))!.state.people.some((p) => p.id === 13)).toBe(false);
  });

  it('nevybere vojvodu, nástupce ani hráčova muže; bez kandidáta ves čeká a zkusí se znovu', async () => {
    const w = await world(lordVillage([]));
    expect(await appointLords(w.deps, { playerId: PLAYER, today: DAY })).toBe(0);
    expect((await w.villages.find(w.waitingId))!.state.awaitingLord).toEqual({ sinceDay: DAY - 3 });
    expect(await w.villages.inbox.pending(w.waitingId, 0, DAY + 100)).toHaveLength(0);
    // hráčův muž (12) je v ochraně
    const w2 = await world(lordVillage([ELDER, WIFE]));
    await w2.houses.setLord(w2.houses.houses[0]!.id, { villageId: w2.sourceId, personId: 12 });
    expect(await appointLords(w2.deps, { playerId: PLAYER, today: DAY })).toBe(0);
    // později někdo dospěje / hráčův muž se změní – ves se při dalším dopočtu obsloužila
    await w2.houses.setLord(w2.houses.houses[0]!.id, { villageId: w2.sourceId, personId: 11 });
    expect(await appointLords(w2.deps, { playerId: PLAYER, today: DAY + 1 })).toBe(1);
  });

  it('ves, která nečeká, se nedotkne', async () => {
    const w = await world(lordVillage([ELDER, WIFE]));
    const target = (await w.villages.find(w.waitingId))!;
    const rest: VillageState = { ...target.state };
    delete rest.awaitingLord;
    await w.villages.save(
      w.waitingId,
      { ...rest, dynasty: { lordId: 1, lords: [{ id: 1, fromDay: 0 }] } },
      target.version,
    );
    expect(await appointLords(w.deps, { playerId: PLAYER, today: DAY })).toBe(0);
  });
});

describe('appointLords – zprávy (news.md – Pravidla 2: stěhování)', () => {
  const vine: TidingFact = { kind: 'discovery', discovery: 'vineyard' };

  it('vojvoda nese zprávy své vsi ke dni odchodu – mor domova se jménem a vzdáleností', async () => {
    const source = lordVillage([ELDER, WIFE]);
    source.tidings = [{ fact: vine, since: DAY - 5 }];
    source.plague = { since: DAY - 3, source: 'forced', sick: {}, done: [], dead: 0 };
    const w = await world(source);
    await appointLords(w.deps, { playerId: PLAYER, today: DAY });
    const [event] = await w.villages.inbox.pending(w.waitingId, 0, DAY + 100);
    const body = event!.body;
    if (body.kind !== 'lord-arrives') throw new Error('čekal se příjezd');
    expect(body.tidings).toHaveLength(2);
    expect(body.tidings).toContainEqual(vine);
    // Dub na [3,1], Lhota na [0,0] – tři mapy
    expect(body.tidings).toContainEqual({
      kind: 'plague',
      villageId: w.sourceId,
      name: 'Dub',
      cell: { x: 3, y: 1 },
      seen: source.lastDay,
      sick: true,
      cells: 3,
    });
  });

  it('ves mimo zprávy (bez `tidings`) – příjezd bez zpráv', async () => {
    const w = await world(lordVillage([ELDER, WIFE]));
    await appointLords(w.deps, { playerId: PLAYER, today: DAY });
    const [event] = await w.villages.inbox.pending(w.waitingId, 0, DAY + 100);
    expect(event!.body).not.toHaveProperty('tidings');
  });

  describe('stopy přepadení na cestě (news.md – Přepadení karavany, bod 2)', () => {
    // Dub [3,1] → Lhota [0,0]: mapy cesty [2,0], [1,0], [0,0]
    const onRoute: CaravanRaidTrace = {
      key: 'k1',
      cell: { x: 2, y: 0 },
      day: DAY - 30,
      at: { x: 900, z: 900 },
    };
    const raid: TidingFact = { kind: 'raid', cell: { x: 2, y: 0 }, day: DAY - 30 };

    async function arrival(traces: CaravanRaidTrace[]): Promise<{
      tidings: TidingFact[] | undefined;
      heard: VillageState;
      day: number;
    }> {
      const source = lordVillage([ELDER, WIFE]);
      source.tidings = [];
      const w = await world(source);
      w.villages.edit(w.waitingId, (s) => {
        s.tidings = [];
      });
      const deps = { ...w.deps, caravans: { raids: () => Promise.resolve(traces) } };
      await appointLords(deps, { playerId: PLAYER, today: DAY });
      const [event] = await w.villages.inbox.pending(w.waitingId, 0, DAY + 100);
      const body = event!.body;
      if (body.kind !== 'lord-arrives') throw new Error('čekal se příjezd');
      const heard = structuredClone((await w.villages.find(w.waitingId))!.state);
      applyInboxDay(heard, event!.day, [event!]);
      return { tidings: body.tidings, heard, day: event!.day };
    }

    it('družina projde mapou se stopou (nositel bez cesty po mapě – celá mapa) – ves ji slyší v den příjezdu', async () => {
      const { tidings, heard, day } = await arrival([onRoute]);
      expect(tidings).toEqual([raid]);
      expect(heard.tidings).toEqual([{ fact: raid, since: day }]);
      expect(heard.chronicle).toContainEqual({ day, kind: 'tiding', fact: raid, source: 'movers' });
    });

    it('nástupnictví rodu (web i worker – `settleSuccessionOf`) předá stopy dosazení vojvody', async () => {
      const source = lordVillage([ELDER, WIFE]);
      source.tidings = [];
      const w = await world(source);
      const caravans = {
        mapsOn: () => Promise.resolve([]),
        raids: () => Promise.resolve([onRoute]),
      };
      await settleSuccessionOf(
        { ...w.deps, worldSeed: 1, caravans },
        { playerId: PLAYER, today: DAY },
      );
      const [event] = await w.villages.inbox.pending(w.waitingId, 0, DAY + 100);
      expect(event!.body).toMatchObject({ kind: 'lord-arrives', tidings: [raid] });
    });

    it('stopa na výchozí mapě, mimo cestu, po odchodu nebo starší než rok – nic', async () => {
      const { tidings, heard } = await arrival([
        { key: 'a', cell: { x: 3, y: 1 }, day: DAY - 30 },
        { key: 'b', cell: { x: 5, y: 5 }, day: DAY - 30 },
        { key: 'c', cell: { x: 2, y: 0 }, day: DAY + 1 },
        { key: 'd', cell: { x: 2, y: 0 }, day: DAY - 400 },
      ]);
      expect(tidings).toEqual([]);
      expect(heard.tidings).toEqual([]);
    });
  });
});

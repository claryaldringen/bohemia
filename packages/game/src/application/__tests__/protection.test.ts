import { describe, expect, it } from 'vitest';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { DAY, receiver, sender } from '../../domain/vassalage/__tests__/shipment-fixtures';
import { returnHome } from '../../domain/vassalage';
import {
  applyInboxDay,
  type PersonRef,
  type VillageEvent,
  type VillageState,
} from '../../domain/village';
import {
  PROTECTION_REASONS,
  recallProtection,
  releaseEndedProtection,
  requestProtection,
  sendProtection,
  type ProtectionDeps,
} from '../protection';
import { renounceVassalage } from '../renounce';
import { advancePlayer } from '../advance-world';
import { makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryPlayerLock } from './in-memory-locks';
import { InMemoryNotices } from './in-memory-notices';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryShipments } from './in-memory-shipments';
import { InMemoryTravel } from './in-memory-travel';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryVillages } from './in-memory-villages';

// Ochrana vojskem (vassalage.md – Ochrana vojskem; plán – Úloha 6.13).

const LORD = 'hrac-pan';
const VASSAL = 'hrac-vazal';
const NOW = new Date('2026-11-05T12:00:00Z');

function withLine(state: VillageState, ids: number[]): VillageState {
  state.people.push({
    id: 900,
    name: 'Hlava',
    bornDay: DAY - 15_000,
    dwellingId: 500,
    sex: 'male',
  });
  for (const id of ids) {
    state.people.push({ id, bornDay: DAY - 8_000, dwellingId: 500, sex: 'male', line: true });
  }
  state.people.push({ id: 960, bornDay: DAY - 9_000, dwellingId: 500, sex: 'male' });
  return state;
}

describe('ochrana pánem', () => {
  it('žádost, muži rodu jako hosté chráněné vsi, odvolání je vrátí domů', async () => {
    const settlements = new InMemorySettlements();
    const villages = new InMemoryVillages();
    const houses = new InMemoryHouses();
    const vassalages = new InMemoryVassalages();
    const notices = new InMemoryNotices();
    const travel = new InMemoryTravel();
    const seat = async (ownerId: string, x: number): Promise<string> =>
      (await settlements.create({
        ownerId,
        landscapeSeed: x + 1,
        layerVersions: CURRENT_LAYER_VERSIONS,
        worldCell: { x, y: 0 },
      }))!.id;
    const lordVillage = await villages.add(
      await seat(LORD, 0),
      'Lhota',
      withLine(sender(), [901, 902]),
    );
    const vassalVillage = await villages.add(
      await seat(VASSAL, 2),
      'Dub',
      withLine(receiver(), []),
    );
    const lord = await houses.create({ playerId: LORD, kind: 'player', createdAt: NOW });
    await houses.setLord(lord.id, { villageId: lordVillage.id, personId: 900 });
    const vassal = await houses.create({ playerId: VASSAL, kind: 'player', createdAt: NOW });
    await houses.setLord(vassal.id, { villageId: vassalVillage.id, personId: 900 });
    const v = await vassalages.create({
      lordHouseId: lord.id,
      vassalHouseId: vassal.id,
      terms: {},
      origin: 'negotiation',
      sinceAt: NOW,
      sinceDay: DAY - 100,
    });
    const deps: ProtectionDeps = {
      vassalages,
      houses,
      notices,
      villages,
      settlements,
      shipments: {
        shipments: new InMemoryShipments(),
        villages,
        settlements,
        travel,
        locks: new InMemoryPlayerLock(),
        now: () => NOW,
      },
      prepareVillage: () => Promise.resolve(null),
    };
    const base = { vassalageId: v.id, villageId: vassalVillage.id, today: DAY };
    expect(
      await requestProtection(deps, { ...base, playerId: VASSAL, message: 'Vlci u brány.' }),
    ).toEqual({
      ok: true,
    });
    expect(notices.notices.map((n) => n.kind)).toEqual(['protection-requested']);
    const villager = await sendProtection(deps, {
      ...base,
      playerId: LORD,
      men: [{ villageId: lordVillage.id, personId: 960 }],
    });
    expect(villager).toEqual({ ok: false, reason: PROTECTION_REASONS.notLineMan });
    const sent = await sendProtection(deps, {
      ...base,
      playerId: LORD,
      men: [
        { villageId: lordVillage.id, personId: 901 },
        { villageId: lordVillage.id, personId: 902 },
      ],
    });
    expect(sent).toMatchObject({ ok: true, sent: 2 });
    const home = (await villages.find(lordVillage.id))!.state;
    expect(home.people.filter((p) => p.away?.kind === 'protection')).toHaveLength(2);
    expect(home.people.find((p) => p.id === 901)?.away?.untilDay).toBeUndefined();
    // registr cest: noha tam hned, zpět až s odvoláním (plán 2026-12-05-travel-tempo – Úloha 6)
    // odkaz poslání (den a nejnižší id mužů vsi – `protectionRef`) a domovská ves
    const ref = `protection:${v.id}:${vassalVillage.id}:${DAY}.901:${lordVillage.id}`;
    expect([...travel.legs.keys()]).toEqual([`${ref}:there`]);

    // hosté přijdou do chráněné vsi a zůstanou do odvolání
    const arrive = sent.ok ? sent.arrivesDay! : 0;
    const inbox = (villageId: string): VillageEvent[] =>
      villages.inbox.events.filter((e) => e.villageId === villageId);
    const host = structuredClone((await villages.find(vassalVillage.id))!.state);
    applyInboxDay(host, arrive, inbox(vassalVillage.id));
    expect(host.guests?.map((g) => g.kind)).toEqual(['protection', 'protection']);
    returnHome(host, arrive + 400);
    expect(host.guests).toHaveLength(2);

    // odvolání: chráněná ves je dnes propustí, doma jsou za dny cesty
    const recalled = await recallProtection(deps, { ...base, playerId: LORD, today: arrive + 10 });
    expect(recalled).toEqual({ ok: true, men: 2 });
    applyInboxDay(host, arrive + 10, inbox(vassalVillage.id));
    expect(host.guests).toBeUndefined();
    const homeState = structuredClone(home);
    applyInboxDay(homeState, arrive + 10, inbox(lordVillage.id));
    const back = arrive + 10 + (arrive - DAY);
    expect(homeState.people.find((p) => p.id === 901)?.away?.untilDay).toBe(back);
    const legBack = travel.legs.get(`${ref}:back:${back}`)!;
    expect(legBack.maps.at(-1)).toMatchObject({ cell: { x: 0, y: 0 }, exit: back * 1000 });
    expect(legBack.party.people).toBe(2);
    returnHome(homeState, back);
    expect(homeState.people.some((p) => p.away !== undefined)).toBe(false);
    expect(notices.notices.map((n) => n.kind)).toEqual([
      'protection-requested',
      'protection-sent',
      'protection-recalled',
    ]);
    // poslání i odvolání jsou zprávy do kroniky vazala (absence.md), ne upozornění k reakci
    const chronicle = villages.inbox.events.filter(
      (e) => e.body.kind === 'chronicle' && e.body.event.kind === 'protection',
    );
    expect(chronicle.map((e) => e.villageId)).toEqual([vassalVillage.id, vassalVillage.id]);
    expect(chronicle.map((e) => e.body)).toMatchObject([
      { event: { step: 'sent', men: 2 } },
      { event: { step: 'recalled' } },
    ]);
  });
});

/**
 * Pán ze dvou vsí (Lhota, Brod) pošle po muži rodu chránit ves vazala Dub; vrací deps a dny.
 * (r2-server – nález 1: s koncem dohody se muži nevraceli.)
 */
async function guarded(
  pick: (lhota: string, brod: string) => PersonRef[] = (lhota, brod) => [
    { villageId: lhota, personId: 901 },
    { villageId: lhota, personId: 902 },
    { villageId: brod, personId: 901 },
  ],
): Promise<{
  deps: ProtectionDeps;
  villages: InMemoryVillages;
  settlements: InMemorySettlements;
  houses: InMemoryHouses;
  vassalages: InMemoryVassalages;
  notices: InMemoryNotices;
  travel: InMemoryTravel;
  vassalageId: string;
  homes: string[];
  hostId: string;
  arrive: number;
}> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const houses = new InMemoryHouses();
  const vassalages = new InMemoryVassalages();
  const notices = new InMemoryNotices();
  const travel = new InMemoryTravel();
  const seat = async (ownerId: string, x: number): Promise<string> =>
    (await settlements.create({
      ownerId,
      landscapeSeed: x + 1,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: { x, y: 0 },
    }))!.id;
  const lhota = await villages.add(await seat(LORD, 0), 'Lhota', withLine(sender(), [901, 902]));
  const brod = await villages.add(await seat(LORD, 1), 'Brod', withLine(sender(), [901]));
  const dub = await villages.add(await seat(VASSAL, 3), 'Dub', withLine(receiver(), []));
  const lord = await houses.create({ playerId: LORD, kind: 'player', createdAt: NOW });
  await houses.setLord(lord.id, { villageId: lhota.id, personId: 900 });
  const vassal = await houses.create({ playerId: VASSAL, kind: 'player', createdAt: NOW });
  await houses.setLord(vassal.id, { villageId: dub.id, personId: 900 });
  const v = await vassalages.create({
    lordHouseId: lord.id,
    vassalHouseId: vassal.id,
    terms: {},
    origin: 'negotiation',
    sinceAt: NOW,
    sinceDay: DAY - 100,
  });
  const deps: ProtectionDeps = {
    vassalages,
    houses,
    notices,
    villages,
    settlements,
    shipments: {
      shipments: new InMemoryShipments(),
      villages,
      settlements,
      travel,
      locks: new InMemoryPlayerLock(),
      now: () => NOW,
    },
    prepareVillage: () => Promise.resolve(null),
  };
  const sent = await sendProtection(deps, {
    playerId: LORD,
    vassalageId: v.id,
    villageId: dub.id,
    men: pick(lhota.id, brod.id),
    today: DAY,
  });
  expect(sent).toMatchObject({ ok: true, sent: pick(lhota.id, brod.id).length });
  return {
    deps,
    villages,
    settlements,
    houses,
    vassalages,
    notices,
    travel,
    vassalageId: v.id,
    homes: [lhota.id, brod.id],
    hostId: dub.id,
    arrive: sent.ok ? sent.arrivesDay! : 0,
  };
}

/** Stav vsi po událostech schránky do dne `day` včetně, den po dni (kopie). */
async function afterInbox(
  villages: InMemoryVillages,
  id: string,
  day: number,
): Promise<VillageState> {
  const state = structuredClone((await villages.find(id))!.state);
  const events = villages.inbox.events.filter((e) => e.villageId === id && e.day <= day);
  for (const d of [...new Set(events.map((e) => e.day))].sort((a, b) => a - b)) {
    applyInboxDay(state, d, events);
  }
  return state;
}

describe('konec dohody vrátí muže z ochrany (vassalage.md – Formální vypovězení)', () => {
  it('vypovězení: chráněná ves propustí muže obou vsí pána, doma jsou za dny cesty', async () => {
    const w = await guarded();
    const host = await afterInbox(w.villages, w.hostId, w.arrive);
    expect(host.guests).toHaveLength(3);
    const day = w.arrive + 10;
    const r = await renounceVassalage(
      {
        houses: w.houses,
        vassalages: w.vassalages,
        notices: w.notices,
        villages: w.villages,
        guards: {
          houses: w.houses,
          settlements: w.settlements,
          villages: w.villages,
          travel: w.travel,
        },
      },
      { playerId: VASSAL, vassalageId: w.vassalageId, message: null, now: NOW, today: day },
    );
    expect(r).toEqual({ ok: true });
    expect((await afterInbox(w.villages, w.hostId, day)).guests).toBeUndefined();
    for (const id of w.homes) {
      const home = await afterInbox(w.villages, id, day);
      const guards = home.people.filter((p) => p.away?.kind === 'protection');
      expect(guards.length).toBeGreaterThan(0);
      for (const p of guards) expect(p.away?.untilDay).toBeGreaterThan(day);
      returnHome(home, guards[0]!.away!.untilDay!);
      expect(home.people.some((p) => p.away !== undefined)).toBe(false);
    }
  });

  it('pojistka při dopočtu: dohoda skončila bez návratu (dřív, přerušení) – muži odejdou jednou', async () => {
    const w = await guarded();
    const day = w.arrive + 10;
    const [lhotaId] = w.homes;
    const village = (await w.villages.find(lhotaId!))!;
    const settlement = (await w.settlements.find(village.settlementId))!;
    const deps = {
      vassalages: w.vassalages,
      settlements: w.settlements,
      villages: w.villages,
      travel: w.travel,
    };
    // dohoda běží – nic se neděje
    expect(await releaseEndedProtection(deps, { village, settlement, today: day })).toBe(0);
    const before = w.villages.inbox.events.length;
    expect(await w.vassalages.end(w.vassalageId, 'escheat', NOW)).toBe(true);
    expect(await releaseEndedProtection(deps, { village, settlement, today: day })).toBe(2);
    const posted = w.villages.inbox.events.length;
    expect(posted).toBeGreaterThan(before);
    // opakování (ves ještě nedopočtená) nic nezdvojí
    expect(await releaseEndedProtection(deps, { village, settlement, today: day + 1 })).toBe(2);
    expect(w.villages.inbox.events.length).toBe(posted);
    const host = await afterInbox(w.villages, w.hostId, day);
    expect(host.guests?.map((g) => g.ref.villageId)).toEqual([w.homes[1]]);
    const home = await afterInbox(w.villages, lhotaId!, day);
    for (const p of home.people.filter((q) => q.away?.kind === 'protection')) {
      expect(p.away?.untilDay).toBeGreaterThan(day);
    }
  });

  it('worker pustí pojistku po dopočtu vsi pána (advancePlayer)', async () => {
    const w = await guarded();
    expect(await w.vassalages.end(w.vassalageId, 'house-ended', NOW)).toBe(true);
    const lhota = (await w.villages.find(w.homes[0]!))!;
    const today = lhota.state.lastDay + 1;
    const landscape = makeLandscape({ size: 48 });
    const step = await advancePlayer(
      {
        settlements: w.settlements,
        villages: w.villages,
        landscapes: { landscapeOf: () => landscape },
        worldSeed: 1,
        locks: new InMemoryPlayerLock(),
        vassalages: w.vassalages,
        travel: w.travel,
      },
      { playerId: LORD, today, stepDays: 1 },
    );
    expect(step.outcome).toBe('done');
    const kinds = (kind: string): string[] =>
      w.villages.inbox.events.filter((e) => e.body.kind === kind).map((e) => e.villageId);
    expect(kinds('guests-leave')).toEqual([w.hostId, w.hostId]);
    expect(kinds('away-ends').sort()).toEqual([...w.homes].sort());
  });
});

describe('ochrana – víc poslání z téže vsi', () => {
  it('druhé poslání z téže vsi na ochranu téže vsi pošle nové muže; odvolání najde obě skupiny', async () => {
    const w = await guarded((lhota) => [{ villageId: lhota, personId: 901 }]);
    const [lhota] = w.homes;
    const base = { playerId: LORD, vassalageId: w.vassalageId, villageId: w.hostId };
    const second = await sendProtection(w.deps, {
      ...base,
      men: [{ villageId: lhota!, personId: 902 }],
      today: DAY + 1,
    });
    expect(second).toMatchObject({ ok: true, sent: 1 });
    const guards = (state: VillageState): number[] =>
      state.people.filter((p) => p.away?.kind === 'protection').map((p) => p.id);
    expect(guards((await w.villages.find(lhota!))!.state)).toEqual([901, 902]);
    const arrive = second.ok ? second.arrivesDay! : 0;
    expect((await afterInbox(w.villages, w.hostId, arrive)).guests).toHaveLength(2);
    const day = arrive + 5;
    expect(await recallProtection(w.deps, { ...base, today: day })).toEqual({ ok: true, men: 2 });
    expect((await afterInbox(w.villages, w.hostId, day)).guests).toBeUndefined();
    const home = await afterInbox(w.villages, lhota!, day);
    const back = home.people.filter((p) => p.away?.kind === 'protection');
    expect(back.map((p) => p.away?.untilDay !== undefined)).toEqual([true, true]);
    returnHome(home, Math.max(...back.map((p) => p.away!.untilDay!)));
    expect(guards(home)).toEqual([]);
  });
});

describe('ochrana – odvolání dřív, než muži dojdou', () => {
  it('odvolání i konec dohody před příchodem: chráněná ves je nenechá jako hosty, muži jsou doma', async () => {
    for (const end of ['recall', 'ended'] as const) {
      const w = await guarded();
      const day = DAY + 1;
      expect(day).toBeLessThan(w.arrive);
      if (end === 'recall') {
        const base = { playerId: LORD, vassalageId: w.vassalageId, villageId: w.hostId };
        expect(await recallProtection(w.deps, { ...base, today: day })).toEqual({
          ok: true,
          men: 3,
        });
      } else {
        expect(await w.vassalages.end(w.vassalageId, 'escheat', NOW)).toBe(true);
        for (const id of w.homes) {
          const village = (await w.villages.find(id))!;
          const settlement = (await w.settlements.find(village.settlementId))!;
          await releaseEndedProtection(
            { vassalages: w.vassalages, settlements: w.settlements, villages: w.villages },
            { village, settlement, today: day },
          );
        }
      }
      // hosté dojdou až po propuštění – chráněná ves je nesmí živit navždy
      expect((await afterInbox(w.villages, w.hostId, w.arrive + 1)).guests).toBeUndefined();
      for (const id of w.homes) {
        const home = await afterInbox(w.villages, id, day);
        const guards = home.people.filter((p) => p.away?.kind === 'protection');
        expect(guards.length).toBeGreaterThan(0);
        // domů až od chráněné vsi – cesta tam a zpět
        for (const p of guards) expect(p.away!.untilDay).toBeGreaterThan(p.away!.atHostFrom!);
        returnHome(home, Math.max(...guards.map((p) => p.away!.untilDay!)));
        expect(home.people.some((p) => p.away !== undefined)).toBe(false);
      }
    }
  });
});

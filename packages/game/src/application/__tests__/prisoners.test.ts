import { describe, expect, it } from 'vitest';
import { OFFICIAL_WORLD } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { applyInboxDay } from '../../domain/village/core/inbox';
import type { VillageState } from '../../domain/village';
import { DAY, bundle, sender } from '../../domain/vassalage/__tests__/shipment-fixtures';
import { homeTravelStages } from '../../domain/village/trade/travel-stages';
import { TRAVEL_MAP_MILLI_DAYS, travelLegDays } from '../../domain/world/travel-tempo';
import { newJourney } from '../../domain/war';
import type { TickOut } from '../../domain/war/campaign-tick';
import { takeCaptives } from '../../domain/war/journey-captives';
import { captiveSaleCoins } from '../../domain/war/captives';
import {
  decidePrisoner,
  ransomHooks,
  type PrisonerDeps,
  type PrisonerResult,
  type RansomDeps,
} from '../prisoners';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryPlayerLock } from './in-memory-locks';
import { InMemoryPrisoners } from './in-memory-prisoners';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryShipments } from './in-memory-shipments';
import { InMemoryVillages } from './in-memory-villages';

// Zajatci (war.md – Vzdaní, zajetí a výkupné; plán 2026-11-03 – Úloha 6.11): rozhodnutí věznitele,
// výkupné a mír. Věznitel = hráč `a` (ves Dub), zajatec je hráčův muž rodu `c` (ves Lhota,
// vzdálená 3 mapy) – ves Lhota ho dál řídí formální správce.

const NOW = new Date('2026-11-05T12:00:00Z');
const PRISONER = 'c1:38';
const TODAY = DAY + 20;
/**
 * Dny cesty propuštěného domů tempem výprav (travel.md – Pravidla 1; Martin 6. 12. 2026: „zajatec
 * ano“): 3 typické mapy – 2,584 + 2 × 5,167 + 2,584 dne. Sníh – travel.md, Martin 7. 12. 2026:
 * TODAY je 30. 1., na všechny mapy vstoupí v zimě – ÷ 0,75: 3,445 + 2 × 6,889 + 3,445 → 21 dní.
 */
const HOME_DAYS = 21;

/** Zásilky, které při rezervaci – uprostřed platby – pustí ke slovu souběžný požadavek. */
class InterruptedShipments extends InMemoryShipments {
  onReserve: (() => void) | null = null;

  override reserve(
    input: Parameters<InMemoryShipments['reserve']>[0],
  ): ReturnType<InMemoryShipments['reserve']> {
    this.onReserve?.();
    return super.reserve(input);
  }
}

async function world(shipments: InMemoryShipments = new InMemoryShipments()): Promise<{
  deps: RansomDeps;
  villages: InMemoryVillages;
  prisoners: InMemoryPrisoners;
  shipments: InMemoryShipments;
  captorId: string;
  homeId: string;
  houseA: string;
  houseC: string;
}> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const prisoners = new InMemoryPrisoners();
  const houses = new InMemoryHouses();
  const locks = new InMemoryPlayerLock();
  const sa = (await settlements.create({
    ownerId: 'player-a',
    landscapeSeed: 11,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x: 0, y: 0 },
  }))!;
  const sc = (await settlements.create({
    ownerId: 'player-c',
    landscapeSeed: 12,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x: 3, y: 1 },
  }))!;
  const captorId = (await villages.add(sa.id, 'Dub', sender())).id;
  const homeId = (await villages.add(sc.id, 'Lhota', sender())).id;
  // upravuje se uložený stav (add ho kopíruje)
  const captor = villages.records.get(captorId)!;
  const home = villages.records.get(homeId)!;
  // zajatec: muž 38 z Lhoty, držený v Dubu
  captor.state.prisoners = [
    {
      id: PRISONER,
      ref: { villageId: home.id, personId: 38 },
      name: 'Ctibor',
      sinceDay: DAY + 10,
    },
  ];
  const man = home.state.people.find((p) => p.id === 38)!;
  man.line = true;
  man.away = { kind: 'captive', hostVillageId: captor.id, refId: PRISONER };
  man.name = 'Ctibor';
  const ha = await houses.create({ playerId: 'player-a', kind: 'player', createdAt: NOW });
  await houses.setLord(ha.id, { villageId: captor.id, personId: 900 });
  const hc = await houses.create({ playerId: 'player-c', kind: 'player', createdAt: NOW });
  await houses.setLord(hc.id, { villageId: home.id, personId: 38 });
  const deps: RansomDeps = {
    prisoners,
    villages,
    settlements,
    locks,
    now: () => NOW,
    houses,
    shipments: { shipments, villages, settlements, locks, now: () => NOW },
    prepareVillage: () => Promise.resolve(null),
  };
  return {
    deps,
    villages,
    prisoners,
    shipments,
    captorId: captor.id,
    homeId: home.id,
    houseA: ha.id,
    houseC: hc.id,
  };
}

/** Použije události schránky vsi do dne `toDay` (jako dopočet) a vrátí stav. */
async function atDay(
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

const decision = (deps: PrisonerDeps, action: 'hold' | 'execute' | 'sell') =>
  decidePrisoner(deps, { playerId: 'player-a', prisonerId: PRISONER, action, today: TODAY });

/** Mír propustí zajatce `PRISONER` (Propustit v panelu není – groups.md, řádek 40). */
const freed = (w: Awaited<ReturnType<typeof world>>, deps: RansomDeps = w.deps): Promise<void> =>
  ransomHooks(deps).release({
    prisonerIds: [PRISONER],
    parties: [w.houseA, w.houseC],
    negotiationId: 'n0',
    now: NOW,
    today: TODAY,
  });

describe('rozhodnutí o zajatci', () => {
  it('propuštěný zajatec domů za dny tempa výprav', async () => {
    const w = await world();
    await freed(w);
    expect(w.prisoners.records.get(PRISONER)?.decision).toBe('released');
    // věznitel ho přestane živit hned
    expect((await atDay(w, w.captorId, TODAY + 1)).prisoners).toBeUndefined();
    // 3 mapy bez faktů (typické): z dvorce věznitele ke kraji, 2 mapy mezi, ke dvorci domova
    const captor = w.villages.records.get(w.captorId)!.state;
    const days = travelLegDays(
      {
        stages: homeTravelStages(captor, [
          TRAVEL_MAP_MILLI_DAYS,
          TRAVEL_MAP_MILLI_DAYS,
          TRAVEL_MAP_MILLI_DAYS,
        ]),
      },
      TODAY * 1000,
    );
    expect(days).toBe(HOME_DAYS);
    // den před příchodem je ještě v zajetí, v den příchodu doma
    const before = await atDay(w, w.homeId, TODAY + HOME_DAYS - 1);
    expect(before.people.find((p) => p.id === 38)?.away?.kind).toBe('captive');
    const after = await atDay(w, w.homeId, TODAY + HOME_DAYS);
    expect(after.people.find((p) => p.id === 38)?.away).toBeUndefined();
  });

  it('propuštěný jde po mapách cesty – fakta map z úložiště karavan (routeStages)', async () => {
    const w = await world();
    const asked: { x: number; y: number }[] = [];
    const deps: RansomDeps = {
      ...w.deps,
      caravans: {
        mapsOn: (cells) => {
          asked.push(...cells.map((c) => ({ x: c.x, y: c.y })));
          return Promise.resolve([]);
        },
      },
    };
    await freed(w, deps);
    // mapy za domovem věznitele (0,0) až k domovu zajatce (3,1)
    expect(asked).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
    ]);
  });

  it('propuštěný z vsi s morem ho přinese domů (plán nákaz – Úloha 11)', async () => {
    const w = await world();
    w.villages.records.get(w.captorId)!.state.plague = {
      since: TODAY - 3,
      source: 'caravan',
      sick: { 1: TODAY + 10 },
      done: [],
      dead: 0,
    };
    await freed(w);
    const home = await atDay(w, w.homeId, TODAY + HOME_DAYS);
    const man = home.people.find((p) => p.id === 38)!;
    expect(man.away).toBeUndefined();
    expect(home.plague).toMatchObject({ source: 'captives', since: TODAY + HOME_DAYS });
    expect(home.plague?.sick[man.dwellingId]).toBe(TODAY + HOME_DAYS + 1 + 14);
  });

  it('poprava zabije muže rodu (nástupnictví jako po každém padlém)', async () => {
    const w = await world();
    expect(await decision(w.deps, 'execute')).toEqual({ ok: true });
    const home = await atDay(w, w.homeId, TODAY + 1);
    expect(home.people.some((p) => p.id === 38)).toBe(false);
    expect(home.chronicle.some((e) => e.kind === 'death' && e.personId === 38)).toBe(true);
    expect((await atDay(w, w.captorId, TODAY + 1)).prisoners).toBeUndefined();
  });

  it('držet nic nemění; druhé rozhodnutí o témž zajatci neprojde', async () => {
    const w = await world();
    expect(await decision(w.deps, 'hold')).toEqual({ ok: true });
    expect(w.prisoners.records.size).toBe(0);
    const results = await Promise.all([decision(w.deps, 'execute'), decision(w.deps, 'execute')]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(w.prisoners.records.size).toBe(1);
  });

  it('cizí zajatec nepatří věznitelově vsi', async () => {
    const w = await world();
    const res = await decidePrisoner(w.deps, {
      playerId: 'player-c',
      prisonerId: PRISONER,
      action: 'execute',
      today: TODAY,
    });
    expect(res.ok).toBe(false);
  });
});

describe('výkupné a mír', () => {
  it('výkupné jednáním: po zaplacení propuštění', async () => {
    const w = await world();
    const hooks = ransomHooks(w.deps);
    const line = {
      kind: 'ransom' as const,
      prisonerIds: [PRISONER],
      price: bundle({ grainKg: 300 }),
    };
    const checked = await hooks.check([w.houseA, w.houseC], line);
    expect(checked).toEqual({ ok: true, captorHouseId: w.houseA });
    const failed = await hooks.apply({
      line,
      captorHouseId: w.houseA,
      payerHouseId: w.houseC,
      negotiationId: 'n1',
      now: NOW,
      today: TODAY,
    });
    expect(failed).toBeNull();
    expect(w.prisoners.records.get(PRISONER)?.decision).toBe('ransomed');
    const after = await atDay(w, w.homeId, TODAY + HOME_DAYS);
    expect(after.people.find((p) => p.id === 38)?.away).toBeUndefined();
    // druhé výkupné za téhož zajatce neprojde
    const again = await hooks.check([w.houseA, w.houseC], line);
    expect(again.ok).toBe(true);
    expect(w.prisoners.records.size).toBe(1);
  });

  it('nezaplacené výkupné (chybí zboží) zajatce nepropustí', async () => {
    const w = await world();
    const hooks = ransomHooks(w.deps);
    const failed = await hooks.apply({
      line: { kind: 'ransom', prisonerIds: [PRISONER], price: bundle({ grainKg: 900_000 }) },
      captorHouseId: w.houseA,
      payerHouseId: w.houseC,
      negotiationId: 'n2',
      now: NOW,
      today: TODAY,
    });
    expect(failed).not.toBeNull();
    expect(w.prisoners.records.size).toBe(0);
  });

  it('zajatce, kterého nikdo z dvojice nedrží, výkupné odmítne', async () => {
    const w = await world();
    const hooks = ransomHooks(w.deps);
    const res = await hooks.check([w.houseA, w.houseC], {
      kind: 'ransom',
      prisonerIds: ['jiny:1'],
      price: bundle({ grainKg: 1 }),
    });
    expect(res.ok).toBe(false);
  });

  it('mír s propuštěním zajatců je pošle domů bez platby', async () => {
    const w = await world();
    const hooks = ransomHooks(w.deps);
    await hooks.release({
      prisonerIds: [PRISONER],
      parties: [w.houseA, w.houseC],
      negotiationId: 'n3',
      now: NOW,
      today: TODAY,
    });
    expect(w.prisoners.records.get(PRISONER)?.decision).toBe('released');
    const after = await atDay(w, w.homeId, TODAY + HOME_DAYS);
    expect(after.people.find((p) => p.id === 38)?.away).toBeUndefined();
  });
});

// Výkupné je nedělitelné: buď se zaplatí a zajatec je propuštěn, nebo se nezaplatí nic – ať
// věznitel o zajatci rozhodne kdykoli kolem platby.
describe('výkupné je nedělitelné', () => {
  const line = {
    kind: 'ransom' as const,
    prisonerIds: [PRISONER],
    price: bundle({ grainKg: 300 }),
  };
  const pay = (w: Awaited<ReturnType<typeof world>>, negotiationId: string) =>
    ransomHooks(w.deps).apply({
      line,
      captorHouseId: w.houseA,
      payerHouseId: w.houseC,
      negotiationId,
      now: NOW,
      today: TODAY,
    });
  const stores = (w: Awaited<ReturnType<typeof world>>): number =>
    w.villages.records.get(w.homeId)!.state.storesKg;

  it('poprava během dopočtu vsi plátce: nezaplatí se nic', async () => {
    const w = await world();
    const before = stores(w);
    let executed: PrisonerResult | null = null;
    // souběžný požadavek věznitele dorazí, zatímco se dopočítává ves plátce
    w.deps.prepareVillage = async () => {
      executed = await decision(w.deps, 'execute');
      return null;
    };
    const failed = await pay(w, 'n-race-1');
    expect(executed).toEqual({ ok: true });
    expect(failed).not.toBeNull();
    expect(w.shipments.rows).toHaveLength(0);
    expect(stores(w)).toBe(before);
    expect(w.prisoners.records.get(PRISONER)?.decision).toBe('executed');
  });

  it('poprava uprostřed platby počká na zámek věznitele a neprojde', async () => {
    const shipments = new InterruptedShipments();
    const w = await world(shipments);
    let execution: Promise<PrisonerResult> | null = null;
    shipments.onReserve = () => {
      execution ??= decision(w.deps, 'execute');
    };
    expect(await pay(w, 'n-race-2')).toBeNull();
    expect(execution).not.toBeNull();
    expect((await execution!).ok).toBe(false);
    expect(shipments.rows).toHaveLength(1);
    expect(w.prisoners.records.get(PRISONER)?.decision).toBe('ransomed');
    const after = await atDay(w, w.homeId, TODAY + HOME_DAYS);
    expect(after.people.find((p) => p.id === 38)?.away).toBeUndefined();
  });

  it('zajatec popravený dřív, než ho ves věznitele odepsala: nezaplatí se nic', async () => {
    const w = await world();
    expect(await decision(w.deps, 'execute')).toEqual({ ok: true });
    // uložený stav vsi věznitele zajatce ještě vede (událost schránky se použije až při dopočtu)
    expect((await w.villages.find(w.captorId))?.state.prisoners).toHaveLength(1);
    const before = stores(w);
    expect(await pay(w, 'n-late')).not.toBeNull();
    expect(w.shipments.rows).toHaveLength(0);
    expect(stores(w)).toBe(before);
    expect(w.prisoners.records.get(PRISONER)?.decision).toBe('executed');
  });

  it('dvě výkupná proti sobě se nezablokují (zámky v pevném pořadí)', async () => {
    const w = await world();
    // i hráč `c` drží zajatce: muže 30 z Dubu ve vsi Lhota
    const BACK = 'c2:30';
    const lhota = w.villages.records.get(w.homeId)!;
    const dub = w.villages.records.get(w.captorId)!;
    lhota.state.prisoners = [
      { id: BACK, ref: { villageId: dub.id, personId: 30 }, name: 'Dobrohost', sinceDay: DAY + 10 },
    ];
    const man = dub.state.people.find((p) => p.id === 30)!;
    man.line = true;
    man.away = { kind: 'captive', hostVillageId: lhota.id, refId: BACK };
    const hooks = ransomHooks(w.deps);
    const results = await Promise.all([
      pay(w, 'n-there'),
      hooks.apply({
        line: { kind: 'ransom', prisonerIds: [BACK], price: bundle({ grainKg: 200 }) },
        captorHouseId: w.houseC,
        payerHouseId: w.houseA,
        negotiationId: 'n-back',
        now: NOW,
        today: TODAY,
      }),
    ]);
    expect(results).toEqual([null, null]);
    expect(w.prisoners.records.get(PRISONER)?.decision).toBe('ransomed');
    expect(w.prisoners.records.get(BACK)?.decision).toBe('ransomed');
    expect(w.shipments.rows).toHaveLength(2);
  });
});

// Schránka účinků jednání (audit A2): výkupné a mír se po pádu provedou znovu – nic se nezdvojí
// a dokončí se, co pád přerušil.
describe('výkupné a mír po pádu (A2)', () => {
  const line = {
    kind: 'ransom' as const,
    prisonerIds: [PRISONER],
    price: bundle({ grainKg: 300 }),
  };
  type W = Awaited<ReturnType<typeof world>>;
  const pay = (w: W) =>
    ransomHooks(w.deps).apply({
      line,
      captorHouseId: w.houseA,
      payerHouseId: w.houseC,
      negotiationId: 'n-a2',
      now: NOW,
      today: TODAY,
    });
  /** Pád při zápisu událostí zajatce do schránky vsi (rozhodnutí už je zapsané). */
  const crashOnCaptive = (w: W): void => {
    const post = w.villages.inbox.post.bind(w.villages.inbox);
    let crashes = 1;
    w.villages.inbox.post = async (event) => {
      if (event.body.kind === 'captive-returns' && crashes-- > 0) throw new Error('pád');
      return post(event);
    };
  };
  const stores = (w: W): number => w.villages.records.get(w.homeId)!.state.storesKg;

  it('výkupné zaplacené před pádem: opakování nezaplatí znovu a selhání nevrátí', async () => {
    const w = await world();
    const before = stores(w);
    expect(await pay(w)).toBeNull();
    expect(await pay(w)).toBeNull();
    expect(w.shipments.rows).toHaveLength(1);
    expect(before - stores(w)).toBe(300);
    expect(w.prisoners.records.get(PRISONER)?.decision).toBe('ransomed');
  });

  it('pád mezi rozhodnutím a událostmi vsí: opakované výkupné zajatce propustí', async () => {
    const w = await world();
    crashOnCaptive(w);
    await expect(pay(w)).rejects.toThrow('pád');
    expect(await pay(w)).toBeNull();
    expect(w.shipments.rows).toHaveLength(1);
    const after = await atDay(w, w.homeId, TODAY + HOME_DAYS);
    expect(after.people.find((p) => p.id === 38)?.away).toBeUndefined();
  });

  it('pád mezi událostmi zajatce a dopočet vsi věznitele: opakování ho stejně pošle domů (M1)', async () => {
    const w = await world();
    // pád na druhé z dvojice událostí zajatce (první už je zapsaná)
    const post = w.villages.inbox.post.bind(w.villages.inbox);
    let seen = 0;
    w.villages.inbox.post = async (event) => {
      if (event.body.kind === 'captive-returns' && ++seen === 2) throw new Error('pád');
      return post(event);
    };
    await expect(pay(w)).rejects.toThrow('pád');
    // ves věznitele mezitím dopočítá další den – použije svou událost a zajatec z ní zmizí
    const record = w.villages.records.get(w.captorId)!;
    record.state = await atDay(w, w.captorId, TODAY + 1);
    expect(await pay(w)).toBeNull();
    const after = await atDay(w, w.homeId, TODAY + HOME_DAYS);
    expect(after.people.find((p) => p.id === 38)?.away).toBeUndefined();
  });

  it('pád uprostřed míru: opakované propuštění pošle zajatce domů', async () => {
    const w = await world();
    crashOnCaptive(w);
    const release = () =>
      ransomHooks(w.deps).release({
        prisonerIds: [PRISONER],
        parties: [w.houseA, w.houseC],
        negotiationId: 'n-a2',
        now: NOW,
        today: TODAY,
      });
    await expect(release()).rejects.toThrow('pád');
    await release();
    expect(w.prisoners.records.get(PRISONER)?.decision).toBe('released');
    const after = await atDay(w, w.homeId, TODAY + HOME_DAYS);
    expect(after.people.find((p) => p.id === 38)?.away).toBeUndefined();
  });
});

// Zajatec v domě věznitele (plán 2026-12-08-captives-forest-herds – Úloha 9; groups.md, řádky 40 a 41):
// je jednotkou výpravy věznitele (`Prisoner.journeyId`) – poprava, prodej i výkupné ho z ní odeberou
// záměrem `captive-out`. Prodat jde jen pohana (za cenu otroka na trhu vsi věznitele).

/** Svět výše; zajatec 38 je jednotkou výpravy hráče a (`jx`) a bydlí v domě 1 Dubu. */
async function housedWorld(
  pagan = true,
): Promise<Awaited<ReturnType<typeof world>> & { journeys: InMemoryJourneys; key: string }> {
  const w = await world();
  const journeys = new InMemoryJourneys();
  const captor = w.villages.records.get(w.captorId)!;
  const home = w.villages.records.get(w.homeId)!;
  const place = (villageId: string, x: number) => ({
    villageId,
    name: villageId,
    cell: { x, y: 0 },
    pos: { x: 5, z: 5 },
  });
  const s = newJourney(
    {
      id: 'jx',
      seed: 7,
      playerId: 'player-a',
      houseId: w.houseA,
      home: place(w.captorId, 0),
      recruits: [
        { ref: { villageId: w.captorId, personId: 900 }, lord: true, strength: 1, fight: 50 },
      ],
      startMs: OFFICIAL_WORLD.startMs + TODAY * 86_400_000,
    },
    OFFICIAL_WORLD,
  );
  const out: TickOut = { events: [], notices: [] };
  const man = structuredClone(home.state.people.find((p) => p.id === 38)!);
  if (!pagan) man.faith = 'christian';
  takeCaptives(
    s,
    [
      {
        person: man,
        home: {
          villageId: w.homeId,
          playerId: 'player-c',
          houseId: w.houseC,
          home: place(w.homeId, 3),
        },
        cell: { x: 0, y: 0 },
        pos: { x: 20, z: 20 },
      },
    ],
    w.captorId,
    s.tick,
    out,
  );
  await journeys.create(s);
  const key = s.members.find((m) => m.captive)!.captive!.prisonerId;
  captor.state.prisoners = [
    {
      id: key,
      ref: { villageId: w.homeId, personId: 38 },
      name: 'Ctibor',
      sinceDay: DAY + 10,
      dwellingId: 1,
      journeyId: 'jx',
      ...(pagan ? { pagan: true as const } : {}),
    },
  ];
  home.state.people.find((p) => p.id === 38)!.away = {
    kind: 'captive',
    hostVillageId: w.captorId,
    refId: key,
  };
  w.deps.captiveOut = { journeys, world: OFFICIAL_WORLD };
  return { ...w, journeys, key };
}

const decide = (
  w: { deps: PrisonerDeps; key: string },
  action: 'hold' | 'execute' | 'sell',
): Promise<PrisonerResult> =>
  decidePrisoner(w.deps, { playerId: 'player-a', prisonerId: w.key, action, today: TODAY });

const outs = (j: InMemoryJourneys): unknown[] =>
  j.intents.map((i) => [i.journeyId, i.byPlayer, i.body]);

describe('zajatec v domě – rozhodnutí ho odebere z výpravy věznitele', () => {
  it('poprava: výprava captive-out executed, doma smrt, věznitel ho přestane vést', async () => {
    const w = await housedWorld();
    expect(await decide(w, 'execute')).toEqual({ ok: true });
    expect(outs(w.journeys)).toEqual([
      ['jx', 'player-a', { kind: 'captive-out', prisonerId: w.key, why: 'executed' }],
    ]);
    const home = await atDay(w, w.homeId, TODAY + 1);
    expect(home.people.some((p) => p.id === 38)).toBe(false);
    expect((await atDay(w, w.captorId, TODAY + 1)).prisoners).toBeUndefined();
  });

  it('prodej pohana: jeho ves ho ztratí jako prodaného, věznitel mince za otroka, výprava sold', async () => {
    const w = await housedWorld();
    const coins = captiveSaleCoins(w.villages.records.get(w.captorId)!.state);
    expect(coins).toBeGreaterThan(0);
    const before = w.villages.records.get(w.captorId)!.state.coins ?? 0;
    expect(await decide(w, 'sell')).toEqual({ ok: true });
    expect(w.prisoners.records.get(w.key)?.decision).toBe('sold');
    expect(outs(w.journeys)).toEqual([
      ['jx', 'player-a', { kind: 'captive-out', prisonerId: w.key, why: 'sold' }],
    ]);
    const home = await atDay(w, w.homeId, TODAY + 1);
    expect(home.people.some((p) => p.id === 38)).toBe(false);
    // odešel jako prodaný, ne zemřel
    expect(home.chronicle.some((e) => e.kind === 'death')).toBe(false);
    const captor = await atDay(w, w.captorId, TODAY + 1);
    expect(captor.prisoners).toBeUndefined();
    expect(captor.guests ?? []).toEqual([]);
    expect(captor.coins).toBe(before + coins);
    // druhé rozhodnutí neprojde
    expect((await decide(w, 'sell')).ok).toBe(false);
  });

  it('křesťana prodat nejde; starý zajatec bez výpravy taky ne', async () => {
    const w = await housedWorld(false);
    expect(await decide(w, 'sell')).toEqual({
      ok: false,
      reason: 'Prodat kupcům jde jen pohana.',
    });
    expect(w.prisoners.records.size).toBe(0);
    const old = await world();
    expect((await decision(old.deps, 'sell')).ok).toBe(false);
  });

  it('výkupné: výprava captive-out released, doma za dny cesty', async () => {
    const w = await housedWorld();
    const hooks = ransomHooks(w.deps);
    const line = { kind: 'ransom' as const, prisonerIds: [w.key], price: bundle({ grainKg: 300 }) };
    expect(await hooks.check([w.houseA, w.houseC], line)).toEqual({
      ok: true,
      captorHouseId: w.houseA,
    });
    const failed = await hooks.apply({
      line,
      captorHouseId: w.houseA,
      payerHouseId: w.houseC,
      negotiationId: 'n9',
      now: NOW,
      today: TODAY,
    });
    expect(failed).toBeNull();
    expect(outs(w.journeys)).toEqual([
      ['jx', 'player-a', { kind: 'captive-out', prisonerId: w.key, why: 'released' }],
    ]);
    const after = await atDay(w, w.homeId, TODAY + HOME_DAYS);
    expect(after.people.find((p) => p.id === 38)?.away).toBeUndefined();
  });

  it('starý zajatec bez výpravy: poprava jako dřív, žádný záměr', async () => {
    const w = await housedWorld();
    const old = await world();
    old.deps.captiveOut = { journeys: w.journeys, world: OFFICIAL_WORLD };
    expect(await decision(old.deps, 'execute')).toEqual({ ok: true });
    expect(w.journeys.intents).toEqual([]);
  });
});

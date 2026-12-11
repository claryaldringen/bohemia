import { describe, expect, it, vi } from 'vitest';
import { OFFICIAL_WORLD } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { horse, horseVillage } from '../../domain/village/__tests__/horse-fixtures';
import type { Dwelling } from '../../domain/village/types';
import { openBattle, type CampaignMap, type JourneyState, type Pos } from '../../domain/war';
import { land } from '../../domain/war/__tests__/battle-fixtures';
import { musterExpedition, type ExpeditionDeps } from '../expedition';
import { expeditionVisitorsOn, expeditionVisitorsOnCell, type VisitorsDeps } from '../journey-view';
import { InMemoryCampaigns } from './in-memory-campaigns';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryPatrols, testPatrol } from './in-memory-patrols';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Rozkazy a pohled na výjezd (lord-control.md – Rozkazy, Na místě a návrat, Soused; plán
// 2026-11-13 – Úloha 5).

const DAY_MS = 86_400_000;
const NOW = new Date(OFFICIAL_WORLD.startMs + 400 * DAY_MS);
const MAP: CampaignMap = { landscape: land(), obstacles: null, villageIds: [] };
function ownVillage(): ReturnType<typeof horseVillage> {
  const s = horseVillage([{ ...horse(1, 6), riderId: 12 }], 1, 4);
  for (const p of s.people) if (p.id === 10 || p.id === 12) p.line = true;
  s.people.find((p) => p.id === 10)!.name = 'Bořivoj';
  s.people.find((p) => p.id === 12)!.name = 'Radim';
  s.dynasty = { lordId: 10, lords: [] };
  return s;
}

async function setup(map: CampaignMap = MAP): Promise<{
  deps: VisitorsDeps & ExpeditionDeps;
  journeys: InMemoryJourneys;
  homeId: string;
  hostId: string;
  id: string;
}> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const houses = new InMemoryHouses();
  const houseA = await houses.create({ playerId: 'pa', kind: 'player', createdAt: NOW });
  await houses.create({ playerId: 'pb', kind: 'player', createdAt: NOW });
  const sa = await settlements.seatAtOrigin({
    ownerId: 'pa',
    landscapeSeed: 1,
    layerVersions: CURRENT_LAYER_VERSIONS,
  });
  const sb = (await settlements.create({
    ownerId: 'pb',
    landscapeSeed: 2,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x: 1, y: 0 },
  }))!;
  const home = await villages.add(sa.id, 'Lhota', ownVillage());
  // hlavou rodu (jeho jménem se rod jmenuje) je Radim, na výjezdu jede vojvoda Bořivoj
  await houses.setLord(houseA.id, { villageId: home.id, personId: 12 });
  const hostState = ownVillage();
  hostState.people.find((p) => p.id === 10)!.name = 'Mojmír';
  // jediný dům hostitele ve středu mapy
  hostState.dwellings = [
    { ...hostState.dwellings[0]!, position: { x: 0, z: 0, rotation: 0 } } as Dwelling,
  ];
  const host = await villages.add(sb.id, 'Kněžice', hostState);
  const journeys = new InMemoryJourneys();
  const deps: VisitorsDeps & ExpeditionDeps = {
    houses,
    villages,
    settlements,
    campaigns: new InMemoryCampaigns(),
    journeys,
    cells: { mapOf: () => Promise.resolve(map), villageMapOf: () => Promise.resolve(map) },
    world: OFFICIAL_WORLD,
    seeds: { nextSeed: () => 77 },
    worldSeed: 1,
    newId: () => 'jny-1',
    wars: new InMemoryWars(),
  };
  const launched = await musterExpedition(deps, {
    playerId: 'pa',
    villageId: home.id,
    people: [10, 12],
    command: { kind: 'order', order: { kind: 'go', pos: { x: 100, z: 100 } } },
    now: NOW,
  });
  if (!launched.ok) throw new Error(launched.reason);
  return { deps, journeys, homeId: home.id, hostId: host.id, id: launched.journeyId };
}

/** Přepíše uložený stav výjezdu. */
function patch(journeys: InMemoryJourneys, id: string, edit: (s: JourneyState) => void): void {
  const row = journeys.rows.get(id)!;
  const state = JSON.parse(row.state) as JourneyState;
  edit(state);
  row.state = JSON.stringify(state);
}

describe('expeditionVisitorsOn', () => {
  /** Dvě skupiny výpravy hráče `pa` na mapě hostitele: vojvoda u domu (x = 40), Radim daleko (x = 900). */
  async function twoParties(): Promise<Awaited<ReturnType<typeof setup>>> {
    const w = await setup();
    patch(w.journeys, w.id, (s) => {
      const first = s.groups[0]!;
      first.cell = { x: 1, y: 0 };
      first.pos = { x: 40, z: 0 };
      first.goal = { cell: { x: 1, y: 0 }, pos: { x: 50, z: 5 } };
      const far = structuredClone(first);
      far.id = 9;
      far.party = 9;
      far.pos = { x: 900, z: 0 };
      s.groups.push(far);
      s.parties.push({ id: 9, phase: 'out', arrivedTick: null });
      s.members.find((m) => m.ref.personId === 12)!.group = 9;
      s.members.find((m) => m.ref.personId === 12)!.horse = 'led';
      s.nextId = 10;
    });
    return w;
  }

  it('hostitel vidí jen skupinu, jejíž hlouček je v dohledu; bez cíle a osobních údajů', async () => {
    const w = await twoParties();
    const r = await expeditionVisitorsOn(w.deps, { playerId: 'pb', villageId: w.hostId });
    expect(r).toEqual([
      {
        journeyId: w.id,
        partyId: 0,
        own: false,
        villageId: null,
        leaderName: 'Bořivoj',
        houseName: 'Radim',
        atWar: false,
        tick: expect.any(Number),
        groups: [{ id: 0, pos: { x: 40, z: 0 }, goal: null }],
        people: [
          {
            // cizí id osob hostitel nezná
            personId: null,
            group: 0,
            lord: true,
            mounted: false,
            led: false,
            female: false,
            child: false,
          },
        ],
      },
    ]);
  });

  it('plenění a zápalné šípy (plán 2026-12-09-house-plunder – Úloha 9): hostitel vidí muže u dveří i střelce', async () => {
    const w = await twoParties();
    const cell = { x: 1, y: 0 };
    patch(w.journeys, w.id, (s) => {
      s.burns = [
        {
          villageId: w.hostId,
          dwellingId: 1,
          litDay: s.day,
          at: { cell, house: { x: 45, z: 0 }, door: { x: 45, z: 8 } },
        },
      ];
    });
    const plunder = await expeditionVisitorsOn(w.deps, { playerId: 'pb', villageId: w.hostId });
    expect(plunder[0]!.groups).toEqual([
      {
        id: 0,
        pos: { x: 40, z: 0 },
        goal: null,
        plundering: { door: { x: 45, z: 8 }, house: { x: 45, z: 0 } },
      },
    ]);
    patch(w.journeys, w.id, (s) => {
      s.burns = [
        {
          villageId: w.hostId,
          dwellingId: 1,
          litDay: s.day,
          arrows: true,
          at: { cell, house: { x: 80, z: 0 } },
        },
      ];
      for (const m of s.members) Object.assign(m, { line: true, hasBow: true });
    });
    const shot = await expeditionVisitorsOn(w.deps, { playerId: 'pb', villageId: w.hostId });
    expect(shot[0]!.groups).toEqual([
      { id: 0, pos: { x: 40, z: 0 }, goal: null, arrows: { house: { x: 80, z: 0 }, archers: 1 } },
    ]);
  });

  it('vlastní skupina je vidět vždy i s cílem; ve výsledku jen hloučky na této mapě', async () => {
    const w = await twoParties();
    patch(w.journeys, w.id, (s) => {
      // druhá skupina má hlouček na domovské mapě (daleko od domů) a druhý na mapě hostitele
      const far = s.groups.find((g) => g.id === 9)!;
      far.cell = { x: 0, y: 0 };
      far.goal = { cell: { x: 0, y: 0 }, pos: { x: 910, z: 5 } };
      s.groups.push({ ...structuredClone(s.groups[0]!), id: 11, party: 9 });
    });
    const mine = await expeditionVisitorsOn(w.deps, { playerId: 'pa', villageId: w.homeId });
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ partyId: 9, own: true, villageId: w.homeId });
    expect(mine[0]!.groups).toEqual([{ id: 9, pos: { x: 900, z: 0 }, goal: { x: 910, z: 5 } }]);
    expect(mine[0]!.people.map((p) => [p.personId, p.led])).toEqual([[12, true]]);
  });

  it('hlouček v domě (groups.md, řádky 41–45) nevidí nikdo – hostitel ani hráč', async () => {
    const w = await twoParties();
    patch(w.journeys, w.id, (s) => {
      s.groups[0]!.inside = {
        kind: 'house',
        villageId: w.hostId,
        dwellingId: 1,
        door: { x: 40, z: 0 },
        enteredTick: 0,
      };
    });
    expect(await expeditionVisitorsOn(w.deps, { playerId: 'pb', villageId: w.hostId })).toEqual([]);
    const mine = await expeditionVisitorsOn(w.deps, { playerId: 'pa', villageId: w.hostId });
    expect(mine.map((v) => v.partyId)).not.toContain(0);
  });

  it('hlouček v kostele (plán 2026-12-10-church-attack – Úloha 10) nevidí nikdo – hostitel ani hráč', async () => {
    const w = await twoParties();
    patch(w.journeys, w.id, (s) => {
      s.groups[0]!.inside = {
        kind: 'church',
        villageId: w.hostId,
        churchId: 50,
        door: { x: 40, z: 0 },
        enteredTick: 0,
      };
    });
    expect(await expeditionVisitorsOn(w.deps, { playerId: 'pb', villageId: w.hostId })).toEqual([]);
    const mine = await expeditionVisitorsOn(w.deps, { playerId: 'pa', villageId: w.hostId });
    expect(mine.map((v) => v.partyId)).not.toContain(0);
  });

  it('útok na kostel (Úloha 10): hostitel vidí muže u dveří a hořící střechu do dne po zapálení', async () => {
    const w = await twoParties();
    const cell = { x: 1, y: 0 };
    const door = { x: 45, z: 0 };
    const roof = { x: 60, z: 0 };
    patch(w.journeys, w.id, (s) => {
      s.parties[0]!.attack = {
        kind: 'church',
        villageId: w.hostId,
        churchId: 50,
        houseId: 'h2',
        cell,
        pos: door,
        roof,
        way: 'door',
        raided: true,
      };
      s.churches = [{ villageId: w.hostId, churchId: 50, doorManHours: 1 }];
    });
    const work = await expeditionVisitorsOn(w.deps, { playerId: 'pb', villageId: w.hostId });
    expect(work[0]!.groups).toEqual([
      { id: 0, pos: { x: 40, z: 0 }, goal: null, churchWork: { kind: 'door', at: door, roof } },
    ]);
    expect(work[0]!.wrecks).toBeUndefined();
    let day = 0;
    patch(w.journeys, w.id, (s) => {
      day = s.day;
      delete s.parties[0]!.attack;
      s.churches = [
        {
          villageId: w.hostId,
          churchId: 50,
          litDay: s.day,
          arrows: true,
          at: { cell, door, roof },
        },
      ];
    });
    const lit = await expeditionVisitorsOn(w.deps, { playerId: 'pb', villageId: w.hostId });
    expect(lit[0]!.wrecks).toEqual({ bridges: [], burning: [], churches: [{ id: 50, day }] });
    patch(w.journeys, w.id, (s) => {
      s.churches![0]!.litDay = s.day - 2;
    });
    const later = await expeditionVisitorsOn(w.deps, { playerId: 'pb', villageId: w.hostId });
    expect(later[0]!.wrecks).toBeUndefined();
  });

  it('útok na dřevěnou stavbu (Úloha 6 plánu 2026-12-10-wooden-fire): hostitel vidí hořící ohradu a průlom do dne po zapálení', async () => {
    const w = await twoParties();
    const cell = { x: 1, y: 0 };
    const ref = { structure: 'pen' as const, id: 7 };
    let day = 0;
    patch(w.journeys, w.id, (s) => {
      day = s.day;
      s.structureFires = [
        { villageId: w.hostId, ref, litDay: s.day, at: { cell, pos: { x: 60, z: 0 } } },
      ];
      s.breaches = [{ villageId: w.hostId, fortificationId: 1, segments: [2, 3], day: s.day }];
    });
    const lit = await expeditionVisitorsOn(w.deps, { playerId: 'pb', villageId: w.hostId });
    expect(lit[0]!.wrecks).toEqual({
      bridges: [],
      burning: [],
      structures: [{ ref, day }],
      breaches: [{ villageId: w.hostId, fortificationId: 1, segments: [2, 3], day }],
    });
    patch(w.journeys, w.id, (s) => {
      s.structureFires![0]!.litDay = s.day - 2;
      s.breaches![0]!.day = s.day - 2;
    });
    const later = await expeditionVisitorsOn(w.deps, { playerId: 'pb', villageId: w.hostId });
    expect(later[0]!.wrecks).toBeUndefined();
  });

  it('cizí stádo bez pasáka v dohledu – kusy po druzích bez lidí (Úloha 15 plánu 2026-12-08)', async () => {
    const w = await twoParties();
    patch(w.journeys, w.id, (s) => {
      // stádo bez pasáka – hlouček 0 bez lidí, kusy v něm
      s.members = s.members.filter((m) => m.group !== 0);
      s.animals = [
        { id: 1, species: 'sheep', villageId: w.homeId, group: 0 },
        { id: 2, species: 'cow', villageId: w.homeId, group: 0 },
      ];
    });
    const r = await expeditionVisitorsOn(w.deps, { playerId: 'pb', villageId: w.hostId });
    const herd = r.find((v) => v.partyId === 0);
    expect(herd?.people).toEqual([]);
    expect(herd?.groups).toEqual([
      { id: 0, pos: { x: 40, z: 0 }, goal: null, animals: ['sheep', 'cow'] },
    ]);
  });

  it('cizí ves hráče a ves bez návštěvy – prázdno', async () => {
    const w = await twoParties();
    expect(await expeditionVisitorsOn(w.deps, { playerId: 'pa', villageId: w.hostId })).toEqual([]);
    expect(await expeditionVisitorsOn(w.deps, { playerId: 'pb', villageId: w.homeId })).toEqual([]);
    expect(await expeditionVisitorsOn(w.deps, { playerId: 'pb', villageId: 'nic' })).toEqual([]);
  });

  it('hlídka v dohledu nese bod registru (závora ve scéně) – hostitel ji vidí i u cizí', async () => {
    const w = await twoParties();
    const patrols = new InMemoryPatrols();
    const point = testPatrol({
      journeyId: w.id,
      homeVillageId: w.homeId,
      cell: { x: 1, y: 0 },
      feeCoins: 2,
    });
    await patrols.syncJourney(w.id, [
      {
        ...point,
        key: `${w.id}:0`,
        groupId: 0,
        target: { x: 0, z: 0 },
        settings: { ...point.settings, outward: { ...point.settings.outward, blocked: false } },
      },
    ]);
    const onCells = vi.spyOn(patrols, 'onCells');
    const deps = { ...w.deps, patrols };
    // nikdo nehlídá – registr se nečte
    expect(
      (await expeditionVisitorsOn(deps, { playerId: 'pb', villageId: w.hostId }))[0]!.groups[0],
    ).not.toHaveProperty('patrol');
    expect(onCells).not.toHaveBeenCalled();
    patch(w.journeys, w.id, (s) => {
      s.parties[0]!.patrol = point.settings;
    });
    const r = await expeditionVisitorsOn(deps, { playerId: 'pb', villageId: w.hostId });
    expect(r[0]!.groups).toEqual([
      {
        id: 0,
        pos: { x: 40, z: 0 },
        goal: null,
        patrol: { target: { x: 0, z: 0 }, inward: true, outward: false },
      },
    ]);
    expect(onCells).toHaveBeenCalledWith([{ x: 1, y: 0 }]);
  });

  it('bez jezdců na mapě stav vsi vůbec nenačte', async () => {
    const w = await setup();
    // výprava hráče pa stojí na jeho mapě, hostitelova mapa je prázdná
    const find = vi.spyOn(w.deps.villages, 'find');
    expect(await expeditionVisitorsOn(w.deps, { playerId: 'pb', villageId: w.hostId })).toEqual([]);
    expect(find).not.toHaveBeenCalled();
  });
});

describe('nájezd na ves hráče – útočníci se obránci nekreslí dvakrát', () => {
  /** Skupina hráče `pa` u domu hostitele `pb`, vede nájezd na jeho ves; boj `outcome`. */
  async function raidOn(
    outcome: 'ongoing' | 'attackers-win',
  ): Promise<Awaited<ReturnType<typeof setup>>> {
    const w = await setup();
    const battle = openBattle({
      attackers: [
        {
          member: 10,
          group: 0,
          line: true,
          mounted: false,
          strength: 2,
          health: 90,
          pos: { x: 40, z: 0 },
        },
      ],
      defenders: [],
      groups: [{ id: 0, order: 'attack-all', holdAt: null }],
      commander: null,
      deputy: null,
      liveCommand: false,
    });
    patch(w.journeys, w.id, (s) => {
      const first = s.groups[0]!;
      first.cell = { x: 1, y: 0 };
      first.pos = { x: 40, z: 0 };
      first.goal = null;
      s.raids = [
        {
          id: 1,
          target: { villageId: w.hostId, cell: { x: 1, y: 0 }, pos: { x: 0, z: 0 } },
          houseId: s.houseId,
          parties: [0],
          people: [10],
          openedTick: 1,
          battle: { ...battle, outcome } as typeof battle,
          loot: { foodKg: 0, herd: 0 },
          captives: [],
          discovered: [],
        },
      ];
    });
    return w;
  }

  it('dokud boj nájezdu běží, hosté útočníka nesou boj (scéna je kreslí jako bojovníky)', async () => {
    const w = await raidOn('ongoing');
    const seen = await expeditionVisitorsOn(w.deps, { playerId: 'pb', villageId: w.hostId });
    const attacker = seen.find((v) => !v.own)!;
    expect(attacker.fight?.fighters).toHaveLength(1);
  });

  it('po konci boje se útočníci chovají jako dosud – hosté bez boje', async () => {
    const w = await raidOn('attackers-win');
    const seen = await expeditionVisitorsOn(w.deps, { playerId: 'pb', villageId: w.hostId });
    const attacker = seen.find((v) => !v.own)!;
    expect(attacker.fight).toBeUndefined();
    expect(attacker.groups.length).toBeGreaterThan(0);
  });
});

describe('expeditionVisitorsOnCell (plán 2026-12-06-groups – Úloha A4)', () => {
  const EMPTY = { x: 2, y: 0 };

  /** Výprava hráče `pa` na prázdné mapě (2, 0) u x = 40 a kopie pro hráče `pb` tamtéž u `at`. */
  async function onEmptyMap(at: Pos): Promise<Awaited<ReturnType<typeof setup>> & { hb: string }> {
    const w = await setup();
    patch(w.journeys, w.id, (s) => {
      s.groups[0]!.cell = { ...EMPTY };
      s.groups[0]!.pos = { x: 40, z: 0 };
      s.groups[0]!.goal = null;
    });
    const hb = (await w.deps.houses.activeOf('pb'))!.id;
    const other = JSON.parse(w.journeys.rows.get(w.id)!.state) as JourneyState;
    other.id = 'jny-b';
    other.playerId = 'pb';
    other.houseId = hb;
    other.home.villageId = w.hostId;
    other.groups[0]!.pos = at;
    await w.journeys.create(other);
    return { ...w, hb };
  }

  const foreign = (list: { own: boolean }[]): { own: boolean }[] => list.filter((v) => !v.own);

  it('cizí skupina v dohledu hloučku hráče je vidět, daleko ne; hráč bez skupiny na mapě nic', async () => {
    const near = await onEmptyMap({ x: 100, z: 0 });
    const seen = await expeditionVisitorsOnCell(near.deps, { playerId: 'pb', cell: EMPTY });
    expect(foreign(seen)).toEqual([
      expect.objectContaining({ journeyId: near.id, partyId: 0, own: false }),
    ]);
    // vlastní skupinu hráč vidí vždy (i s id lidí)
    expect(seen.find((v) => v.own)).toMatchObject({ journeyId: 'jny-b', villageId: near.hostId });
    const far = await onEmptyMap({ x: 900, z: 0 });
    const unseen = await expeditionVisitorsOnCell(far.deps, { playerId: 'pb', cell: EMPTY });
    expect(foreign(unseen)).toEqual([]);
    expect(await expeditionVisitorsOnCell(near.deps, { playerId: 'pc', cell: EMPTY })).toEqual([]);
  });

  it('skupina ukrytá v hustém lese (Úloha 11 plánu 2026-12-08-captives-forest-herds) – cizí mapa ji nevrací', async () => {
    const w = await onEmptyMap({ x: 100, z: 0 });
    patch(w.journeys, w.id, (s) => {
      s.groups[0]!.inside = {
        kind: 'forest',
        cell: { ...EMPTY },
        forestId: 7,
        door: { x: 40, z: 0 },
        enteredTick: 0,
      };
    });
    const seen = await expeditionVisitorsOnCell(w.deps, { playerId: 'pb', cell: EMPTY });
    expect(foreign(seen)).toEqual([]);
    // ani hráč ji jako skupinu nedostane – ukrytou ukazuje odznak lesa (`ExpeditionView.forests`)
    const mine = await expeditionVisitorsOnCell(w.deps, { playerId: 'pa', cell: EMPTY });
    expect(mine.filter((v) => v.own)).toEqual([]);
  });

  it('atWar – rod skupiny je ve válce s rodem hráče; v míru false', async () => {
    const w = await onEmptyMap({ x: 100, z: 0 });
    const peace = await expeditionVisitorsOnCell(w.deps, { playerId: 'pb', cell: EMPTY });
    expect(peace.find((v) => !v.own)?.atWar).toBe(false);
    const ha = (await w.deps.houses.activeOf('pa'))!.id;
    await (w.deps.wars as InMemoryWars).start({
      houses: [ha, w.hb],
      startedAt: NOW,
      startedDay: 1,
      how: 'ambush',
    });
    const war = await expeditionVisitorsOnCell(w.deps, { playerId: 'pb', cell: EMPTY });
    expect(war.find((v) => !v.own)?.atWar).toBe(true);
    // na mapě vsi taky
    const village = await expeditionVisitorsOn(w.deps, { playerId: 'pa', villageId: w.homeId });
    expect(village.every((v) => v.atWar === false)).toBe(true);
  });

  it('fight – boj cizí výpravy proti skupině hráče; jiný boj ne', async () => {
    const w = await onEmptyMap({ x: 100, z: 0 });
    const battle = openBattle({
      attackers: [
        {
          member: 10,
          group: 0,
          line: true,
          mounted: false,
          strength: 2,
          health: 90,
          pos: { x: 90, z: 0 },
        },
      ],
      defenders: [],
      groups: [{ id: 0, order: 'attack-all', holdAt: null }],
      commander: null,
      deputy: null,
      liveCommand: false,
    });
    const target = {
      kind: 'party' as const,
      journeyId: 'jny-b',
      partyId: 0,
      playerId: 'pb',
      houseId: w.hb,
      villageId: w.hostId,
    };
    patch(w.journeys, w.id, (s) => {
      s.parties[0]!.attack = target;
      s.fights = [{ id: 3, target, cell: { ...EMPTY }, battle, parties: [0], openedTick: 1 }];
    });
    const seen = await expeditionVisitorsOnCell(w.deps, { playerId: 'pb', cell: EMPTY });
    const attacker = seen.find((v) => !v.own)!;
    expect(attacker.fight?.fighters).toHaveLength(1);
    // zdraví cizího muže hráč nevidí
    expect(attacker.fight?.fighters[0]?.health).toBeUndefined();
    patch(w.journeys, w.id, (s) => {
      // boj proti skupině jiného hráče
      s.fights![0]!.target = { ...target, journeyId: 'jiná', playerId: 'pc' };
    });
    const other = await expeditionVisitorsOnCell(w.deps, { playerId: 'pb', cell: EMPTY });
    expect(other.find((v) => !v.own)?.fight).toBeUndefined();
    // lidé hráče jsou v tom boji hostem mezi útočníky (Úloha A6) – boj ze strany útočníka, i u nich
    patch(w.journeys, w.id, (s) => {
      const { journeyId, partyId, playerId, houseId, villageId } = target;
      const guest = { journeyId, partyId, playerId, houseId, villageId, group: -1 };
      s.fights![0]!.guests = [{ ...guest, side: 'attack' }];
    });
    patch(w.journeys, 'jny-b', (s) => {
      s.parties[0]!.engaged = { journeyId: w.id, fightId: 3, side: 'attack' };
    });
    const guest = await expeditionVisitorsOnCell(w.deps, { playerId: 'pb', cell: EMPTY });
    expect(guest.find((v) => !v.own)?.fight?.fighters[0]?.health).toBe(90);
    expect(guest.find((v) => v.own)?.fight?.fighters).toHaveLength(1);
  });
});

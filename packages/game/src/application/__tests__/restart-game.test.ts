import { describe, expect, it, vi } from 'vitest';
import { dayIndexOf, TOTAL_GAME_DAYS } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS, type PremiumType } from '../../domain/landscape';
import { isLineMan, type Position, type VillageState } from '../../domain/village';
import { removePeople } from '../../domain/village/people/kinship';
import { block, makeLandscape } from '../../domain/village/__tests__/placement-fixtures';
import {
  INTENT_LEAD_TICKS,
  msOfTick,
  newJourney,
  type JourneyRaid,
  type JourneyRecruit,
  type JourneyState,
} from '../../domain/war';
import { LAUNCH, world } from '../../domain/war/__tests__/war-fixtures';
import type { AlarmFlight, AlarmMessenger } from '../../domain/war/alarm-types';
import type { RefugeePerson } from '../../domain/village/types';
import { foundVillageForSettlement } from '../found-village';
import { loadVillage } from '../load-village';
import { placeCemetery } from '../place-cemetery';
import { placeDwelling } from '../place-dwelling';
import { placeField } from '../place-field';
import { placeOrchard } from '../place-orchard';
import { renameVillage } from '../rename-village';
import { DYNASTY_ALIVE, dynastyStatus, restartGame } from '../restart-game';
import type { LandscapeSource, SeedSource } from '../settlements';
import { VILLAGE_EXTINCT } from '../update-village';
import { npcAccountId, type HouseHandOverRepository } from '../hand-over';
import { InMemoryDialogs } from './in-memory-dialogs';
import { InMemoryEscheats } from './in-memory-escheats';
import { InMemoryHandOver } from './in-memory-hand-over';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryLoans } from './in-memory-loans';
import { InMemoryNegotiations } from './in-memory-negotiations';
import { InMemoryNotices } from './in-memory-notices';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryStewardships } from './in-memory-stewardships';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

const TODAY = dayIndexOf({ year: 540, month: 4, day: 12 });
const NOW = new Date('2026-11-05T12:00:00Z');
const PLAYER = 'hrac-1';
const landscape = makeLandscape({ surface: (x) => (x === 15 ? 'water' : 'meadow') });
/** Ruční krajina testů pro každé sídlo – generátor by se jen zdržoval. */
const landscapes: LandscapeSource = { landscapeOf: () => landscape };
const at = (x: number, z: number): Position => ({ x, z, rotation: 0 });

/** Seedy po řadě – nové sídlo po restartu dostane další. */
/** Hráč bez výjezdu – porty výprav pro `restartGame`; předání rodu NPC tu nenastane (bez rodu). */
function noArmies(): {
  journeys: InMemoryJourneys;
  world: typeof world;
  handOver: HouseHandOverRepository;
} {
  const handOver = { handOverToNpc: () => Promise.reject(new Error('předání bez rodu')) };
  return { journeys: new InMemoryJourneys(), world, handOver };
}

function seedsFrom(...values: number[]): SeedSource {
  let next = 0;
  return { nextSeed: () => values[next++ % values.length]! };
}

/**
 * Hráč se sídlem (seed krajiny 11, volitelně s prémiovým typem) a založenou vsí; `kill` ji nechá
 * vymřít.
 */
async function playerWithVillage(
  kill: boolean,
  premiumType: PremiumType | null = null,
): Promise<{
  settlements: InMemorySettlements;
  villages: InMemoryVillages;
  settlementId: string;
  villageId: string;
}> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const seat = await settlements.seatAtOrigin({
    ownerId: PLAYER,
    landscapeSeed: 11,
    layerVersions: CURRENT_LAYER_VERSIONS,
    premiumType,
  });
  const founded = await foundVillageForSettlement(
    { villages, seeds: seedsFrom(4242) },
    {
      settlementId: seat.id,
      landscape,
      today: TODAY - 40,
      name: 'Libice',
      dwelling: at(-50, -50),
      fieldCells: block(6, 6, 4, 4),
    },
  );
  if (!founded.ok) throw new Error(founded.reason);
  if (kill) villages.edit(founded.village.id, dieOut);
  return { settlements, villages, settlementId: seat.id, villageId: founded.village.id };
}

/** Zemřou všichni muži rodu (lord.md – Konec rodu) – rod vymře příští dopočítaný den. */
function lineDiesOut(state: VillageState): void {
  removePeople(state, new Set(state.people.filter(isLineMan).map((p) => p.id)));
}

/** Všichni zemřou – ves vymře příští dopočítaný den (jako ves uložená bez lidí). */
function dieOut(state: VillageState): void {
  state.people = [];
}

describe('dynastyStatus', () => {
  it('dopočítá vsi do dneška – ves bez lidí vymře, uloží se a hra končí', async () => {
    const { settlements, villages, villageId } = await playerWithVillage(true);
    const status = await dynastyStatus(
      { settlements, villages, landscapes },
      { playerId: PLAYER, today: TODAY },
    );
    expect(status.gameOver).toBe(true);
    expect(status.villages).toHaveLength(1);
    expect(status.villages[0]?.state.extinctDay).toBe(TODAY - 39);
    expect(villages.records.get(villageId)?.state.extinctDay).toBe(TODAY - 39);
  });

  it('stav každé vsi načte jednou – seznam vsí jen z otisků (bez stavu)', async () => {
    const living = await playerWithVillage(false);
    const list = vi.spyOn(living.villages, 'listBySettlement');
    const find = vi.spyOn(living.villages, 'find');
    const status = await dynastyStatus(
      { ...living, landscapes },
      { playerId: PLAYER, today: TODAY },
    );
    expect(status.villages.map((v) => v.id)).toEqual([living.villageId]);
    // dřív i celé vsi sídla se stavem (listBySettlement) – jen kvůli id
    expect(list).not.toHaveBeenCalled();
    expect(find.mock.calls.every(([id]) => id === living.villageId)).toBe(true);
  });

  it('se živou vsí ani bez vsi hra nekončí', async () => {
    const living = await playerWithVillage(false);
    const alive = await dynastyStatus(
      { ...living, landscapes },
      { playerId: PLAYER, today: TODAY },
    );
    expect(alive.gameOver).toBe(false);
    const fresh = await dynastyStatus(
      { settlements: new InMemorySettlements(), villages: new InMemoryVillages(), landscapes },
      { playerId: PLAYER, today: TODAY },
    );
    expect(fresh).toEqual({ settlements: [], villages: [], gameOver: false });
  });
});

describe('spící vsi se kvůli dni neukládají', () => {
  it('vymřelá ves: pozdější dopočet nic neuloží a konec hry zůstane', async () => {
    const { settlements, villages, villageId } = await playerWithVillage(true);
    const deps = { settlements, villages, landscapes };
    const first = await dynastyStatus(deps, { playerId: PLAYER, today: TODAY });
    expect(first.gameOver).toBe(true);
    const saved = villages.records.get(villageId);
    const saves = villages.saves;
    const later = await dynastyStatus(deps, { playerId: PLAYER, today: TODAY + 30 });
    expect(later.gameOver).toBe(true);
    expect(villages.saves).toBe(saves);
    expect(villages.records.get(villageId)?.version).toBe(saved?.version);
    expect(villages.records.get(villageId)?.state.lastDay).toBe(saved?.state.lastDay);
    expect(later.villages[0]?.state).toEqual(saved?.state);
  }, 30_000);

  it('načtení spící vsi verzi nemění', async () => {
    const { settlements, villages, villageId } = await playerWithVillage(true);
    await dynastyStatus({ settlements, villages, landscapes }, { playerId: PLAYER, today: TODAY });
    const version = villages.records.get(villageId)?.version;
    const loaded = await loadVillage({ villages }, { villageId, today: TODAY + 100, landscape });
    expect(loaded?.version).toBe(version);
    expect(villages.records.get(villageId)?.version).toBe(version);
  }, 30_000);
});

describe('konec rodu (lord.md – Konec rodu)', () => {
  it('rod vymřel – hra končí, ves s lidmi je opuštěná ode dne konce rodu a uložená', async () => {
    const { settlements, villages, villageId } = await playerWithVillage(false);
    villages.edit(villageId, lineDiesOut);
    const status = await dynastyStatus(
      { settlements, villages, landscapes },
      { playerId: PLAYER, today: TODAY },
    );
    expect(status.gameOver).toBe(true);
    const saved = villages.records.get(villageId)?.state;
    expect(saved?.dynasty?.endedDay).toBe(TODAY - 39);
    expect(saved?.abandonedDay).toBe(TODAY - 39);
    expect(saved?.extinctDay).toBeUndefined();
    expect(saved?.people.length).toBeGreaterThan(0);
    expect(saved?.chronicle.filter((e) => e.kind === 'village-abandoned')).toEqual([
      { day: TODAY - 39, kind: 'village-abandoned', reason: 'line-ended' },
    ]);
    expect(status.villages[0]?.state).toEqual(saved);
    // další dopočet nic nemění – ves se nedopočítává
    const version = villages.records.get(villageId)?.version;
    const again = await dynastyStatus(
      { settlements, villages, landscapes },
      { playerId: PLAYER, today: TODAY + 20 },
    );
    expect(again.gameOver).toBe(true);
    expect(villages.records.get(villageId)?.state.people).toEqual(saved?.people);
    expect(villages.records.get(villageId)?.state.chronicle).toEqual(saved?.chronicle);
    // spící ves se kvůli dni neukládá (worker.md – Úloha 4)
    expect(villages.records.get(villageId)?.version).toBe(version);
  }, 30_000);

  it('muži rodu na cestě do vsi rodu (postoupení, dosazení – `lord-arrives`) rod drží', async () => {
    const { settlements, villages, villageId } = await playerWithVillage(false);
    villages.edit(villageId, lineDiesOut);
    const man = {
      id: 900,
      bornDay: TODAY - 9000,
      dwellingId: 1,
      sex: 'male' as const,
      line: true as const,
    };
    const food = { grainKg: 0, meatKg: 0, cheeseKg: 0, legumesKg: 0, applesKg: 0 };
    await villages.inbox.post({
      villageId,
      day: TODAY + 4,
      ref: 'cede:x:ves:900',
      body: {
        kind: 'lord-arrives',
        party: { manId: 900, people: [man], food },
        fromVillageId: 'ves',
      },
    });
    const status = await dynastyStatus(
      { settlements, villages, landscapes },
      { playerId: PLAYER, today: TODAY },
    );
    expect(status.gameOver).toBe(false);
    const saved = villages.records.get(villageId)?.state;
    expect(saved?.abandonedDay).toBeUndefined();
  }, 30_000);

  it('restart bez abandon je po konci rodu povolen; se živým rodem odmítne', async () => {
    const alive = await playerWithVillage(false);
    expect(
      await restartGame(
        {
          ...alive,
          landscapes,
          worldSeed: 4242,
          houses: new InMemoryHouses(),
          ...noArmies(),
          now: () => NOW,
        },
        { playerId: PLAYER, today: TODAY },
      ),
    ).toEqual({ ok: false, reason: DYNASTY_ALIVE });
    alive.villages.edit(alive.villageId, lineDiesOut);
    const result = await restartGame(
      {
        ...alive,
        landscapes,
        worldSeed: 4242,
        houses: new InMemoryHouses(),
        ...noArmies(),
        now: () => NOW,
      },
      { playerId: PLAYER, today: TODAY },
    );
    expect(result.ok).toBe(true);
    expect(alive.settlements.archived.has(alive.settlementId)).toBe(true);
  }, 30_000);
});

describe('restartGame', () => {
  it('po vymření archivuje sídlo a založí nové s novým seedem – bez vsi', async () => {
    const { settlements, villages, settlementId, villageId } = await playerWithVillage(true);
    const result = await restartGame(
      {
        settlements,
        villages,
        landscapes,
        worldSeed: 4242,
        houses: new InMemoryHouses(),
        ...noArmies(),
        now: () => NOW,
      },
      { playerId: PLAYER, today: TODAY },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.settlement.id).not.toBe(settlementId);
    expect(result.settlement).toMatchObject({ ownerId: PLAYER, isSeat: true });
    expect(result.settlement.landscapeSeed).not.toBe(11);
    expect(settlements.archived.has(settlementId)).toBe(true);
    expect(await settlements.findSeat(PLAYER)).toEqual(result.settlement);
    expect(await settlements.listActive(PLAYER)).toEqual([result.settlement]);
    // vymřelá ves zůstane v archivu, nové sídlo zakládá ves jako nový hráč
    expect(villages.records.get(villageId)?.state.extinctDay).toBeDefined();
    expect(villages.records.has(result.settlement.id)).toBe(false);
    const after = await dynastyStatus(
      { settlements, villages, landscapes },
      { playerId: PLAYER, today: TODAY },
    );
    expect(after.gameOver).toBe(false);
    const again = await foundVillageForSettlement(
      { villages, seeds: seedsFrom(1) },
      {
        settlementId: result.settlement.id,
        landscape,
        today: TODAY,
        name: 'Nová Libice',
        dwelling: at(-50, -50),
      },
    );
    expect(again.ok).toBe(true);
  }, 30_000);

  it('Začít znovu v odříznuté krajině – průměrná krajina i s typem z dřívějška, typ hráči zůstane', async () => {
    // suchá mapa typ nenabízí (premium-landscapes.md – Kalibrace, 2. 12. 2026): odříznuté sídlo je
    // průměrné; typ kostry z dřívějška (`lastPremiumType`) hráč dostane až při umístění do světa
    const { settlements, villages, settlementId } = await playerWithVillage(true, 'mountain-pass');
    await settlements.create({
      ownerId: 'hrac-2',
      landscapeSeed: 5,
      layerVersions: CURRENT_LAYER_VERSIONS,
      premiumType: 'confluence',
      worldCell: { x: 9, y: 9 },
    });
    const asked: (PremiumType | undefined)[] = [];
    const result = await restartGame(
      {
        settlements,
        villages,
        landscapes: {
          landscapeOf: (_seed, _versions, premium) => {
            asked.push(premium);
            return landscape;
          },
        },
        worldSeed: 4242,
        houses: new InMemoryHouses(),
        ...noArmies(),
        now: () => NOW,
      },
      { playerId: PLAYER, today: TODAY },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.settlement.id).not.toBe(settlementId);
    expect(result.settlement).toMatchObject({
      isSeat: true,
      layerVersions: { ...CURRENT_LAYER_VERSIONS, premium: 2 },
    });
    expect(result.settlement.premiumType ?? null).toBeNull();
    expect(result.landscape.premium).toBeUndefined();
    // zdroj krajin načítá jen dřívější sídlo (s typem), nové odříznuté sídlo vzniká přímo
    expect(asked.every((p) => p === 'mountain-pass')).toBe(true);
    expect(await settlements.lastPremiumType(PLAYER)).toBe('mountain-pass');
    expect(await settlements.premiumTypeCounts()).toEqual({ 'mountain-pass': 1, confluence: 1 });
  }, 60_000);

  it('se živou vsí restart odmítne a nic nezmění', async () => {
    const { settlements, villages, settlementId } = await playerWithVillage(false);
    const result = await restartGame(
      {
        settlements,
        villages,
        landscapes,
        worldSeed: 4242,
        houses: new InMemoryHouses(),
        ...noArmies(),
        now: () => NOW,
      },
      { playerId: PLAYER, today: TODAY },
    );
    expect(result).toEqual({ ok: false, reason: DYNASTY_ALIVE });
    expect(settlements.archived.size).toBe(0);
    expect((await settlements.findSeat(PLAYER))?.id).toBe(settlementId);
  });

  it('bez vsi vrátí sídlo beze změny (druhý restart po prvním)', async () => {
    const { settlements, villages } = await playerWithVillage(true);
    const deps = {
      settlements,
      villages,
      landscapes,
      worldSeed: 4242,
      houses: new InMemoryHouses(),
      ...noArmies(),
      now: () => NOW,
    };
    const first = await restartGame(deps, { playerId: PLAYER, today: TODAY });
    const second = await restartGame(deps, { playerId: PLAYER, today: TODAY });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(second.settlement).toEqual(first.settlement);
    expect(settlements.settlements).toHaveLength(2);
  }, 30_000);

  it('souběžné restarty založí jediné nové sídlo', async () => {
    const { settlements, villages } = await playerWithVillage(true);
    const deps = {
      settlements,
      villages,
      landscapes,
      worldSeed: 4242,
      houses: new InMemoryHouses(),
      ...noArmies(),
      now: () => NOW,
    };
    const results = await Promise.all(
      [1, 2, 3].map(() => restartGame(deps, { playerId: PLAYER, today: TODAY })),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    const ids = new Set(results.map((r) => (r.ok ? r.settlement.id : '')));
    expect(ids.size).toBe(1);
    expect(await settlements.listActive(PLAYER)).toHaveLength(1);
  }, 60_000);
});

describe('restartGame a rod', () => {
  it('ukončí živý rod s herním dnem konce a další vstup založí nový', async () => {
    const { settlements, villages } = await playerWithVillage(true);
    const houses = new InMemoryHouses();
    const deps = {
      settlements,
      villages,
      landscapes,
      worldSeed: 4242,
      houses,
      ...noArmies(),
      now: () => NOW,
    };
    const first = await houses.create({ playerId: PLAYER, kind: 'player', createdAt: NOW });
    const result = await restartGame(deps, { playerId: PLAYER, today: TODAY });
    expect(result.ok).toBe(true);
    expect(houses.houses).toHaveLength(2);
    expect(houses.houses[0]).toMatchObject({ id: first.id, endedAt: NOW, endedDay: TODAY });
    expect((await houses.activeOf(PLAYER))?.id).not.toBe(first.id);
    // druhý restart bez vsí rod nechá být
    await restartGame(deps, { playerId: PLAYER, today: TODAY });
    expect(houses.houses).toHaveLength(2);
  }, 30_000);
});

describe('restartGame s abandon (nabídka hry)', () => {
  it('discard (skripty): živou ves archivuje, rod skončí a vznikne nové sídlo s novým seedem', async () => {
    const { settlements, villages, settlementId, villageId } = await playerWithVillage(false);
    const houses = new InMemoryHouses();
    const old = await houses.create({ playerId: PLAYER, kind: 'player', createdAt: NOW });
    const result = await restartGame(
      {
        settlements,
        villages,
        landscapes,
        worldSeed: 4242,
        houses,
        ...noArmies(),
        handOver: new InMemoryHandOver({ houses, settlements }),
        now: () => NOW,
      },
      { playerId: PLAYER, today: TODAY, abandon: true, discard: true },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await houses.byId(old.id)).toMatchObject({ kind: 'player', endedAt: NOW });
    expect(result.settlement.id).not.toBe(settlementId);
    expect(result.settlement).toMatchObject({ ownerId: PLAYER, isSeat: true });
    expect(result.settlement.landscapeSeed).not.toBe(11);
    expect(settlements.archived.has(settlementId)).toBe(true);
    expect(await settlements.listActive(PLAYER)).toEqual([result.settlement]);
    // opuštěná ves zůstane v archivu, jak byla – živá, jen se dál nedopočítává
    const abandoned = villages.records.get(villageId)?.state;
    expect(abandoned?.extinctDay).toBeUndefined();
    expect(abandoned?.people.length).toBeGreaterThan(0);
    expect(villages.records.has(result.settlement.id)).toBe(false);
    const after = await dynastyStatus(
      { settlements, villages, landscapes },
      { playerId: PLAYER, today: TODAY },
    );
    expect(after).toMatchObject({ villages: [], gameOver: false });
  }, 30_000);

  it('discard: ves s morem před archivem sousedům nic nerozesílá – zpráva o moru jde jen s lidmi (news.md – Mor)', async () => {
    const { settlements, villages, villageId } = await playerWithVillage(false);
    await dynastyStatus({ settlements, villages, landscapes }, { playerId: PLAYER, today: TODAY });
    const near = await settlements.createSeat({
      ownerId: 'soused',
      landscapeSeed: 12,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: { x: 1, y: 0 },
    });
    const healthy = structuredClone(villages.records.get(villageId)!.state);
    const neighbour = (await villages.add(near!.id, 'Lhota', healthy)).id;
    const since = TODAY - 3;
    villages.edit(villageId, (s) => {
      const sick = { [s.people[0]!.dwellingId]: TODAY + 10 };
      s.plague = { since, source: 'caravan', sick, done: [], dead: 0 };
    });
    const result = await restartGame(
      {
        settlements,
        villages,
        landscapes,
        worldSeed: 4242,
        houses: new InMemoryHouses(),
        ...noArmies(),
        now: () => NOW,
      },
      { playerId: PLAYER, today: TODAY, abandon: true, discard: true },
    );
    expect(result.ok).toBe(true);
    const news = (await villages.inbox.pending(neighbour, -1, TOTAL_GAME_DAYS)).filter(
      (e) => e.body.kind === 'plague-news' || e.body.kind === 'tidings',
    );
    expect(news).toEqual([]);
  }, 30_000);

  it('bez abandon (i s abandon: false) se živou vsí dál odmítne', async () => {
    const { settlements, villages, settlementId } = await playerWithVillage(false);
    const result = await restartGame(
      {
        settlements,
        villages,
        landscapes,
        worldSeed: 4242,
        houses: new InMemoryHouses(),
        ...noArmies(),
        now: () => NOW,
      },
      { playerId: PLAYER, today: TODAY, abandon: false },
    );
    expect(result).toEqual({ ok: false, reason: DYNASTY_ALIVE });
    expect(settlements.archived.size).toBe(0);
    expect((await settlements.findSeat(PLAYER))?.id).toBe(settlementId);
  });

  it('po vymření funguje jako restart z obrazovky porážky', async () => {
    const { settlements, villages, settlementId } = await playerWithVillage(true);
    const result = await restartGame(
      {
        settlements,
        villages,
        landscapes,
        worldSeed: 4242,
        houses: new InMemoryHouses(),
        ...noArmies(),
        now: () => NOW,
      },
      { playerId: PLAYER, today: TODAY, abandon: true },
    );
    expect(result.ok && result.settlement.id !== settlementId).toBe(true);
    expect(settlements.archived.has(settlementId)).toBe(true);
  }, 30_000);

  it('bez vsi vrátí sídlo beze změny – opakované potvrzení nezaloží další krajinu', async () => {
    const { settlements, villages } = await playerWithVillage(false);
    const deps = {
      settlements,
      villages,
      landscapes,
      worldSeed: 4242,
      houses: new InMemoryHouses(),
      ...noArmies(),
      now: () => NOW,
    };
    const first = await restartGame(deps, { playerId: PLAYER, today: TODAY, abandon: true });
    const second = await restartGame(deps, { playerId: PLAYER, today: TODAY, abandon: true });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(second.settlement).toEqual(first.settlement);
    expect(settlements.settlements).toHaveLength(2);
    expect(settlements.archived.size).toBe(1);
  }, 30_000);

  it('souběžné restarty se živou vsí založí jediné nové sídlo a jeden rod pod NPC', async () => {
    const { settlements, villages } = await playerWithVillage(false);
    const houses = new InMemoryHouses();
    const old = await houses.create({ playerId: PLAYER, kind: 'player', createdAt: NOW });
    const deps = {
      settlements,
      villages,
      landscapes,
      worldSeed: 4242,
      houses,
      ...noArmies(),
      handOver: new InMemoryHandOver({ houses, settlements }),
      now: () => NOW,
    };
    const results = await Promise.all(
      [1, 2, 3].map(() => restartGame(deps, { playerId: PLAYER, today: TODAY, abandon: true })),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    const ids = new Set(results.map((r) => (r.ok ? r.settlement.id : '')));
    expect(ids.size).toBe(1);
    expect(await settlements.listActive(PLAYER)).toHaveLength(1);
    expect(settlements.settlements).toHaveLength(2);
    expect(await settlements.listActive(npcAccountId(old.id))).toHaveLength(1);
    expect(houses.houses.filter((h) => h.kind === 'npc')).toHaveLength(1);
  }, 60_000);

  it('discard: ukončí běžící výjezd hráče bez událostí a znalosti – nová hra smí vyslat', async () => {
    const { settlements, villages, villageId } = await playerWithVillage(false);
    villages.archivedSettlements = settlements.archived;
    const journeys = new InMemoryJourneys();
    await journeys.create(runningJourney(villageId));
    // nedoručené události bodu se už nedoručí
    journeys.rows.get('j1')!.outbox = JSON.stringify({ villageEvents: [], notices: [] });
    const result = await restartGame(
      {
        settlements,
        villages,
        landscapes,
        worldSeed: 4242,
        houses: new InMemoryHouses(),
        ...noArmies(),
        journeys,
        now: () => NOW,
      },
      { playerId: PLAYER, today: TODAY, abandon: true, discard: true },
    );
    expect(result.ok).toBe(true);
    expect(await journeys.activeOfPlayer(PLAYER)).toEqual([]);
    expect(await journeys.active()).toEqual([]);
    // domov v archivu – událost do vsi nejde
    expect(villages.inbox.events.filter((e) => e.body.kind === 'away-ends')).toEqual([]);
    const point = await journeys.checkpoint('j1');
    expect(point?.state.phase).toBe('done');
    expect(point?.outbox).toBeNull();
    // souběžný worker s bodem z doby před restartem výjezd neoživí
    const save = await journeys.saveCheckpoint('j1', {
      fromTick: point!.state.tick,
      seenIntents: 0,
      state: { ...point!.state, phase: 'out', tick: point!.state.tick + 40 },
      outbox: null,
    });
    expect(save).toBe('stale');
    expect(await journeys.activeOfPlayer(PLAYER)).toEqual([]);
  }, 30_000);

  it('discard: cizí ves, jejíž brány kvůli výjezdu zavřel správce, je otevře (fortifications.md – Kdo zavírá bránu)', async () => {
    const { settlements, villages, villageId } = await playerWithVillage(false);
    villages.archivedSettlements = settlements.archived;
    const foreign = (await villages.create(
      'cizi-sidlo',
      'Kněžice',
      villages.records.get(villageId)!.state,
    ))!;
    const journeys = new InMemoryJourneys();
    const running = runningJourney(villageId);
    // správce Kněžic zavřel brány před třemi dny, výjezd je ještě neotevřel
    running.alarm = {
      villages: [
        {
          villageId: foreign.id,
          owner: { playerId: null, npc: true, houseId: 'h-2' },
          seenTick: LAUNCH,
          seenAt: { cell: { x: 1, y: 0 }, pos: { x: 0, z: 0 } },
          warnTick: LAUNCH,
          by: 'villager',
          decided: 'steward',
          gates: { day: TODAY - 3, tick: LAUNCH, threatDay: TODAY - 3 },
        },
      ],
      messengers: [],
      flights: [],
      nextRef: 0,
    };
    await journeys.create(running);
    const deps = {
      settlements,
      villages,
      landscapes,
      worldSeed: 4242,
      houses: new InMemoryHouses(),
      ...noArmies(),
      journeys,
      now: () => NOW,
    };
    const input = { playerId: PLAYER, today: TODAY, abandon: true, discard: true };
    expect((await restartGame(deps, input)).ok).toBe(true);
    const gates = (): unknown[] =>
      villages.inbox.events
        .filter((e) => e.body.kind === 'steward-gates')
        .map((e) => [e.villageId, e.day, e.body]);
    expect(gates()).toEqual([[foreign.id, TODAY + 1, { kind: 'steward-gates', closed: false }]]);
  }, 30_000);

  it('discard: poslové a uprchlíci cizích vsí na cestě dojdou – jako konec výpravy (`journeyAlarmEnd`)', async () => {
    const { settlements, villages, villageId } = await playerWithVillage(false);
    villages.archivedSettlements = settlements.archived;
    const base = villages.records.get(villageId)!.state;
    const foreign = (await villages.create('cizi-sidlo', 'Kněžice', base))!;
    const host = (await villages.create('hradiste-sidlo', 'Hradec', base))!;
    const journeys = new InMemoryJourneys();
    const running = runningJourney(villageId);
    const place = { cell: { x: 1, y: 0 }, pos: { x: 0, z: 0 } };
    const mover = { ...place, route: [], leg: null, target: place };
    const herd = { cow: 2, sheep: 0, goat: 0, pig: 0 };
    const person = (id: number): RefugeePerson => ({ id, bornDay: 1, man: true, line: false });
    const flight = (refId: string, hostVillageId: string | null): AlarmFlight => ({
      ...mover,
      refId,
      villageId: foreign.id,
      mode: 'people',
      hostVillageId,
      people: [person(3), person(4)],
      foodKg: 40,
      herd,
      carts: 0,
      status: 'marching',
      departTick: LAUNCH,
      lost: [4],
    });
    const messenger = (
      refId: string,
      personId: number,
      status: 'running' | 'arrived',
    ): AlarmMessenger => ({
      ...mover,
      refId,
      fromVillageId: foreign.id,
      personId,
      toVillageId: host.id,
      mounted: false,
      status,
      departTick: LAUNCH,
      ...(status === 'arrived' ? { doneTick: LAUNCH + 1 } : {}),
    });
    running.alarm = {
      villages: [],
      messengers: [messenger('a1', 2, 'running'), messenger('a2', 5, 'arrived')],
      flights: [
        flight('a3', null),
        flight('a4', host.id),
        { ...flight('a5', null), status: 'hidden' },
      ],
      nextRef: 5,
    };
    await journeys.create(running);
    const deps = {
      settlements,
      villages,
      landscapes,
      worldSeed: 4242,
      houses: new InMemoryHouses(),
      ...noArmies(),
      journeys,
      now: () => NOW,
    };
    const input = { playerId: PLAYER, today: TODAY, abandon: true, discard: true };
    expect((await restartGame(deps, input)).ok).toBe(true);
    const sent = villages.inbox.events
      .filter((e) => e.body.kind !== 'away-ends')
      .map((e) => [e.villageId, e.day, e.body]);
    expect(sent).toEqual([
      [
        foreign.id,
        TODAY + 1,
        { kind: 'messenger-back', campaignId: 'j1', refId: 'a1', personId: 2 },
      ],
      [
        foreign.id,
        TODAY + 1,
        { kind: 'refuge-hidden', campaignId: 'j1', refId: 'a3', foodKg: 40, herd },
      ],
      [
        host.id,
        TODAY + 2,
        {
          kind: 'refuge-arrive',
          campaignId: 'j1',
          refId: 'a4',
          fromVillageId: foreign.id,
          fromName: 'Kněžice',
          people: [person(3)],
          foodKg: 40,
          herd,
        },
      ],
    ]);
  }, 30_000);
});

/** Běžící výjezd hráče z jeho vsi `villageId` (vojvoda je osoba 1). */
function runningJourney(villageId: string, id = 'j1'): JourneyState {
  const member: JourneyRecruit = {
    ref: { villageId, personId: 1 },
    lord: true,
    strength: 2,
    fight: 50,
    name: 'Bořivoj',
  };
  return newJourney(
    {
      id,
      seed: 1,
      playerId: PLAYER,
      houseId: 'h-1',
      home: { villageId, name: 'Libice', cell: { x: 0, y: 0 }, pos: { x: -50, z: -50 } },
      recruits: [member],
      startMs: msOfTick(LAUNCH, world),
      order: { kind: 'go', pos: { x: 100, z: -50 } },
    },
    world,
  );
}

describe('Začít znovu se živým rodem – rod převezme NPC (population.md – Rod převezme NPC)', () => {
  const LEADER = 'utocnik';
  const atTick = (tick: number): Date => new Date(msOfTick(tick, world));
  const input = { playerId: PLAYER, today: TODAY, abandon: true };

  /**
   * Výprava `id` hráče `LEADER` (vůdce Bořivoj, ves vůdce `<id>-ves`) vede nájezd skupiny na ves
   * `villageId` hráče; ves je ve varování výpravy.
   */
  function raidingJourney(id: string, houseId: string, villageId: string): JourneyState {
    const home = {
      villageId: `${id}-ves`,
      name: 'Hora',
      cell: { x: 1, y: 0 },
      pos: { x: 0, z: 0 },
    };
    const s = newJourney(
      {
        id,
        seed: 1,
        playerId: LEADER,
        houseId,
        home,
        recruits: [
          {
            ref: { villageId: home.villageId, personId: 1 },
            lord: true,
            strength: 2,
            fight: 50,
            name: 'Bořivoj',
          },
        ],
        startMs: msOfTick(LAUNCH, world),
        order: { kind: 'go', pos: { x: 100, z: -50 } },
      },
      world,
    );
    const raid: JourneyRaid = {
      id: 1,
      target: { villageId, name: 'Libice', cell: { x: 0, y: 0 }, pos: { x: -50, z: -50 } },
      houseId: 'h-obrance',
      parties: [s.parties[0]!.id],
      people: [1],
      openedTick: LAUNCH + 4,
      loot: { foodKg: 0, herd: 0 },
      captives: [],
      discovered: [],
      plunder: true,
    };
    s.raids = [raid];
    s.alarm = {
      villages: [{ villageId, owner: { playerId: PLAYER, npc: false, houseId: 'h-obrance' } }],
      messengers: [],
      flights: [],
      nextRef: 1,
    } as unknown as JourneyState['alarm'];
    return s;
  }

  /**
   * Rod hráče se dvěma vsemi (sídelní Libice a Lhota na druhé mapě), pánem, vazalem, válkou,
   * otevřeným jednáním a výpravou z Libice; konec rodu přes `endHouse` (jako na serveru).
   */
  async function livingHouse() {
    const { settlements, villages, settlementId, villageId } = await playerWithVillage(false);
    villages.archivedSettlements = settlements.archived;
    const second = (await settlements.create({
      ownerId: PLAYER,
      landscapeSeed: 12,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: { x: 2, y: 0 },
    }))!;
    const lhota = structuredClone(villages.records.get(villageId)!.state);
    const secondVillageId = (await villages.add(second.id, 'Lhota', lhota)).id;
    const houses = new InMemoryHouses();
    const mine = await houses.create({ playerId: PLAYER, kind: 'player', createdAt: NOW });
    const lord = await houses.create({ playerId: 'pan', kind: 'player', createdAt: NOW });
    const vassal = await houses.create({ playerId: 'vazal', kind: 'player', createdAt: NOW });
    const enemy = await houses.create({ playerId: LEADER, kind: 'player', createdAt: NOW });
    const vassalages = new InMemoryVassalages();
    const notices = new InMemoryNotices();
    for (const [lordHouseId, vassalHouseId] of [
      [lord.id, mine.id],
      [mine.id, vassal.id],
    ] as const) {
      await vassalages.create({
        lordHouseId,
        vassalHouseId,
        terms: { tribute: { grainKg: 100 } } as never,
        origin: 'negotiation',
        sinceAt: NOW,
        sinceDay: TODAY - 100,
      });
    }
    const wars = new InMemoryWars();
    await wars.start({
      houses: [mine.id, enemy.id],
      startedAt: NOW,
      startedDay: 1,
      how: 'declared',
    });
    const negotiations = new InMemoryNegotiations(vassalages, notices, () => NOW);
    await negotiations.transaction(async (tx) => {
      await tx.open({
        initiatorHouseId: enemy.id,
        recipientHouseId: mine.id,
        round: { authorHouseId: enemy.id, items: [], message: null, at: NOW },
      });
    });
    const journeys = new InMemoryJourneys();
    await journeys.create(runningJourney(villageId));
    const deps = {
      settlements,
      villages,
      landscapes,
      worldSeed: 4242,
      houses,
      journeys,
      world,
      notices,
      negotiations,
      handOver: new InMemoryHandOver({ houses, settlements, journeys }),
      now: () => atTick(LAUNCH + 10),
      ending: {
        houses,
        vassalages,
        loans: new InMemoryLoans(),
        dialogs: new InMemoryDialogs(),
        negotiations,
        stewardships: new InMemoryStewardships(),
        escheats: new InMemoryEscheats(),
        wars,
        now: () => NOW,
      },
    };
    const villageIds = [villageId, secondVillageId];
    const settlementIds = [settlementId, second.id];
    return { deps, mine, enemy, vassalages, wars, negotiations, villageIds, settlementIds };
  }

  /** Záměry výprav (výprava, pod čím jménem, druh, NPC účet). */
  const intents = (journeys: InMemoryJourneys): unknown[] =>
    journeys.intents.map((i) => [
      i.journeyId,
      i.byPlayer,
      i.body.kind,
      i.body.kind === 'all-home' ? i.body.playerId : null,
    ]);

  it('rod zůstane celý pod NPC: vsi se správcem, dohody, válka i jednání trvají, výprava jde domů, hráč začne nový rod', async () => {
    const w = await livingHouse();
    const npc = npcAccountId(w.mine.id);
    const restarted = await restartGame(w.deps, input);
    expect(restarted.ok).toBe(true);
    if (!restarted.ok) return;
    expect(w.deps.settlements.archived.size).toBe(0);
    expect(await w.deps.houses.byId(w.mine.id)).toMatchObject({
      kind: 'npc',
      playerId: npc,
      endedAt: null,
    });
    const held = await w.deps.settlements.listActive(npc);
    expect(held.map((s) => s.id)).toEqual(w.settlementIds);
    for (const id of w.villageIds) {
      expect((await w.deps.villages.find(id))!.state.steward?.on).toBe(true);
    }
    expect(await w.vassalages.activeOf(w.mine.id)).toHaveLength(2);
    expect(await w.wars.activeOf(w.mine.id)).toHaveLength(1);
    expect(w.negotiations.records.map((r) => r.status)).toEqual(['open']);
    // výprava: Domů pod jménem hráče výpravy na takt teď + 2, patří NPC účtu
    expect(intents(w.deps.journeys)).toEqual([['j1', PLAYER, 'all-home', npc]]);
    expect(w.deps.journeys.intents[0]!.tick).toBe(LAUNCH + 10 + INTENT_LEAD_TICKS);
    expect(w.deps.journeys.owners.get('j1')).toBe(npc);
    expect(await w.deps.journeys.activeOfPlayer(PLAYER)).toEqual([]);
    // hráč: nový rod a nové sídelní sídlo
    const fresh = await w.deps.houses.activeOf(PLAYER);
    expect(fresh).toMatchObject({ kind: 'player', playerId: PLAYER });
    expect(fresh!.id).not.toBe(w.mine.id);
    expect(restarted.settlement).toMatchObject({ ownerId: PLAYER, isSeat: true });
    expect(w.settlementIds).not.toContain(restarted.settlement.id);
    expect(await w.deps.settlements.listActive(PLAYER)).toEqual([restarted.settlement]);
    expect(w.deps.notices.notices).toEqual([]);
  }, 30_000);

  it('ves pod nájezdem cizí skupiny se nevzdá – nájezd běží dál, vůdce nedostane nic', async () => {
    const w = await livingHouse();
    await w.deps.journeys.create(raidingJourney('j9', w.enemy.id, w.villageIds[0]!));
    const restarted = await restartGame(w.deps, input);
    expect(restarted.ok).toBe(true);
    expect(w.deps.settlements.archived.size).toBe(0);
    expect((await w.deps.settlements.find(w.settlementIds[0]!))?.ownerId).toBe(
      npcAccountId(w.mine.id),
    );
    expect(await w.deps.settlements.listActive(LEADER)).toEqual([]);
    expect(w.deps.journeys.intents.filter((i) => i.journeyId === 'j9')).toEqual([]);
    const raid = (await w.deps.journeys.checkpoint('j9'))!.state.raids![0]!;
    expect(raid.parties).toHaveLength(1);
    expect(w.deps.notices.notices).toEqual([]);
    const village = (await w.deps.villages.find(w.villageIds[0]!))!.state;
    expect(village.people.some((p) => p.line)).toBe(true);
  }, 30_000);

  /** Kopie úložiště, jehož metoda `method` spadne (pád serveru v tom kroku). */
  function failingWith<T extends object>(repo: T, method: keyof T): T {
    return Object.assign(Object.create(repo) as T, {
      [method]: () => Promise.reject(new Error('pád')),
    });
  }
  type Deps = Awaited<ReturnType<typeof livingHouse>>['deps'];

  it('pád mezi kroky – opakované Začít znovu dá jeden NPC rod, jeden nový rod a jeden záměr', async () => {
    const crashes: [string, (d: Deps) => Deps][] = [
      // správce zapnutý, záměr nezapsaný
      ['záměr', (d) => ({ ...d, journeys: failingWith(d.journeys, 'addIntent') })],
      // záměr zapsaný, rod nepředaný
      ['předání', (d) => ({ ...d, handOver: failingWith(d.handOver, 'handOverToNpc') })],
      // rod předaný, nový rod nevznikl
      ['nový rod', (d) => ({ ...d, houses: failingWith(d.houses, 'create') })],
    ];
    for (const [step, crash] of crashes) {
      const w = await livingHouse();
      const npc = npcAccountId(w.mine.id);
      await expect(restartGame(crash(w.deps), input), step).rejects.toThrow('pád');
      for (const id of w.villageIds) {
        expect((await w.deps.villages.find(id))!.state.steward?.on, step).toBe(true);
      }
      expect((await w.deps.houses.byId(w.mine.id))?.kind, step).toBe(
        step === 'nový rod' ? 'npc' : 'player',
      );
      const again = await restartGame(w.deps, input);
      expect(again.ok, step).toBe(true);
      expect(
        w.deps.houses.houses.filter((h) => h.playerId === npc),
        step,
      ).toHaveLength(1);
      expect(
        w.deps.houses.houses.filter((h) => h.playerId === PLAYER),
        step,
      ).toHaveLength(1);
      expect(intents(w.deps.journeys), step).toEqual([['j1', PLAYER, 'all-home', npc]]);
      expect(await w.deps.settlements.listActive(npc), step).toHaveLength(2);
      expect(await w.deps.settlements.listActive(PLAYER), step).toHaveLength(1);
      expect(w.deps.settlements.archived.size, step).toBe(0);
    }
  }, 90_000);
});

describe('akce ve vymřelé vsi', () => {
  it('stavby i přejmenování odmítne česky, načíst ves jde', async () => {
    const { villages, villageId } = await playerWithVillage(true);
    const base = { villageId, landscape, today: TODAY };
    const deps = { villages };
    const dwelling = await placeDwelling(deps, {
      ...base,
      type: 'zemnice',
      position: at(-80, -50),
    });
    expect(dwelling).toEqual({ ok: false, reason: VILLAGE_EXTINCT });
    expect(await placeField(deps, { ...base, cells: block(10, 6, 3, 4) })).toEqual({
      ok: false,
      reason: VILLAGE_EXTINCT,
    });
    expect(await placeCemetery(deps, { ...base, cells: block(0, 12, 2, 2) })).toEqual({
      ok: false,
      reason: VILLAGE_EXTINCT,
    });
    expect(await placeOrchard(deps, { ...base, cells: block(0, 12, 2, 1) })).toEqual({
      ok: false,
      reason: VILLAGE_EXTINCT,
    });
    expect(await renameVillage(deps, { ...base, name: 'Jiná' })).toEqual({
      ok: false,
      reason: VILLAGE_EXTINCT,
    });
    expect(villages.records.get(villageId)?.name).toBe('Libice');
    const loaded = await loadVillage(deps, base);
    expect(loaded?.state.extinctDay).toBe(TODAY - 39);
  });
});

describe('restartGame a jednání', () => {
  it('konec rodu ukončí jeho otevřená jednání', async () => {
    const { settlements, villages } = await playerWithVillage(true);
    const houses = new InMemoryHouses();
    const negotiations = new InMemoryNegotiations(
      new InMemoryVassalages(),
      new InMemoryNotices(),
      () => NOW,
    );
    const mine = await houses.create({ playerId: PLAYER, kind: 'player', createdAt: NOW });
    const other = await houses.create({ playerId: 'jiny', kind: 'player', createdAt: NOW });
    await negotiations.transaction(async (tx) => {
      await tx.open({
        initiatorHouseId: other.id,
        recipientHouseId: mine.id,
        round: { authorHouseId: other.id, items: [], message: null, at: NOW },
      });
    });
    const deps = {
      settlements,
      villages,
      landscapes,
      worldSeed: 4242,
      houses,
      ...noArmies(),
      negotiations,
      now: () => NOW,
    };
    expect((await restartGame(deps, { playerId: PLAYER, today: TODAY })).ok).toBe(true);
    expect(negotiations.records.map((r) => r.status)).toEqual(['ended']);
  }, 30_000);
});

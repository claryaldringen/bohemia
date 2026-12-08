import { describe, expect, it } from 'vitest';
import { dayIndexOf, OFFICIAL_WORLD, realTimeOfMilliDay } from '../../domain/calendar';
import { CARAVAN_MAP_MILLI_DAYS } from '../../domain/world';
import type { JourneyCheckpoint, JourneyRepository } from '../journeys';
import type { JourneyState } from '../../domain/war';
import { caravanClock, caravanPresencesOn, holdsOf, type CaravanHold } from '../caravan-presence';
import type { MerchantCaravan } from '../caravans';
import { caravansOnCell } from '../caravans-on-cell';
import { caravanRaidViews } from '../expedition-view';
import { travellersOnCell } from '../travellers-on-cell';
import { openBattle } from '../../domain/war/battle';
import { applyHolds } from '../step-caravans';
import { caravanOnMiddleMap } from './caravan-on-map';
import { InMemoryCaravans } from './in-memory-caravans';

// Přepadení karavany kupců – svět karavan a pohled (plán 2026-12-06-groups – Úloha B14): karavana
// v boji výpravy stojí (krok ji nepohne, pohled ji ukáže stát), po boji jede o dobu boje později,
// přepadená zmizí; fakta kroku výpravy – poloha, náklad a mince v ruce, drží-li ji jiná výprava.

const SEED = 1;
const WORLD = OFFICIAL_WORLD;
const START = dayIndexOf({ year: 600, month: 7, day: 1 });
const at = (milliDay: number): number => realTimeOfMilliDay(milliDay, WORLD);

const hold = (extra: Partial<CaravanHold> = {}): CaravanHold => ({
  id: 'j2:5',
  key: 'k',
  journeyId: 'j2',
  from: 1000,
  to: null,
  robbed: false,
  ...extra,
});

/** Výpravy s přepadením na mapě `cell` (`onCell` – vše, `checkpoint` – stav). */
function journeysWith(states: JourneyState[]): Pick<JourneyRepository, 'onCell' | 'checkpoint'> {
  return {
    onCell: async () => states.map((s) => s.id),
    checkpoint: async (id) =>
      ({ state: states.find((s) => s.id === id)! }) as unknown as JourneyCheckpoint,
  };
}

/** Stav výpravy s jedním přepadením karavany `key` (bez boje – skončené, s bojem – běží). */
function raidState(
  id: string,
  key: string,
  from: number,
  to?: number,
  robbed = false,
): JourneyState {
  return {
    id,
    phase: 'out',
    parties: [],
    groups: [],
    members: [],
    caravanRaids: [
      {
        id: 3,
        key,
        cell: { x: 0, y: 0 },
        parties: [0],
        openedTick: 1,
        from,
        ...(to === undefined ? { battle: { outcome: 'ongoing' } } : { to }),
        ...(robbed ? { robbed: true as const } : {}),
      },
    ],
  } as unknown as JourneyState;
}

describe('Zdržení karavany bojem – svět karavan', () => {
  it('běžící boj – karavana stojí (krok ji nepohne), další vjezd beze změny', () => {
    const c = { key: 'k', milliDay: 5000 } as MerchantCaravan;
    const out = applyHolds([c], [hold()]);
    expect([...out.frozen]).toEqual(['k']);
    expect(c.milliDay).toBe(5000);
    expect(c.holds).toBeUndefined();
  });

  it('skončený boj – vjezd o dobu boje později, jednou (idempotentně)', () => {
    const c = { key: 'k', milliDay: 5000 } as MerchantCaravan;
    applyHolds([c], [hold({ to: 1400 })]);
    expect(c.milliDay).toBe(5400);
    expect(c.holds).toEqual(['j2:5']);
    applyHolds([c], [hold({ to: 1400 })]);
    expect(c.milliDay).toBe(5400);
  });

  it('přepadená karavana svět opustí', () => {
    const c = { key: 'k', milliDay: 5000 } as MerchantCaravan;
    const out = applyHolds([c], [hold({ to: 1400, robbed: true })]);
    expect([...out.robbed]).toEqual(['k']);
  });

  it('čas karavany – v boji stojí, po boji o dobu boje pozadu, přepadená null', () => {
    const c = { key: 'k' };
    expect(caravanClock(c, [hold()], 1300)).toBe(1000);
    expect(caravanClock(c, [hold({ to: 1400 })], 2000)).toBe(1600);
    expect(caravanClock({ key: 'k', holds: ['j2:5'] }, [hold({ to: 1400 })], 2000)).toBe(2000);
    expect(caravanClock(c, [hold({ to: 1400, robbed: true })], 2000)).toBeNull();
    expect(caravanClock(c, [hold({ to: 1400, robbed: true })], 900)).toBe(900);
  });

  it('záznamy výpravy – běžící bez `to`, skončené s ním', () => {
    const running = holdsOf(raidState('j2', 'k', 1000));
    expect(running).toEqual([
      {
        id: 'j2:3',
        key: 'k',
        journeyId: 'j2',
        from: 1000,
        to: null,
        robbed: false,
        cell: { x: 0, y: 0 },
      },
    ]);
    expect(holdsOf(raidState('j2', 'k', 1000, 1200, true))[0]).toMatchObject({
      to: 1200,
      robbed: true,
    });
  });
});

describe('Karavana na mapě – pohled a fakta výpravy', () => {
  const { cells, k, caravan } = caravanOnMiddleMap(SEED);
  const M = (START + 10) * 1000;
  const cell = cells[k - 1]!;
  const store = (c: MerchantCaravan): InMemoryCaravans => {
    const s = new InMemoryCaravans();
    s.caravans.set(c.key, structuredClone(c));
    return s;
  };

  it('fakta: poloha na ose, náklad a mince v ruce; drží-li ji boj jiné výpravy', async () => {
    const c = { ...caravan(M), purse: 900, cargo: { wine: 50 } };
    const from = M - CARAVAN_MAP_MILLI_DAYS / 2;
    const deps = {
      caravans: store(c),
      worldSeed: SEED,
      world: WORLD,
      journeys: journeysWith([raidState('j2', c.key, from)]),
    };
    const [mine] = await caravanPresencesOn(deps, cell, at(M - 500), 'j2');
    expect(mine).toMatchObject({ key: c.key, cargo: { wine: 50 }, coins: 900, held: false });
    // stojí, kde ji boj zastihl – v půli mapy
    expect(mine!.along).toBeCloseTo(0.5, 2);
    const [other] = await caravanPresencesOn(deps, cell, at(M - 500), 'j1');
    expect(other!.held).toBe(true);
  });

  it('pohled: v boji stojí (held), přepadená chybí', async () => {
    const c = caravan(M);
    const from = M - CARAVAN_MAP_MILLI_DAYS / 2;
    const held = await caravansOnCell(
      {
        caravans: store(c),
        worldSeed: SEED,
        world: WORLD,
        journeys: journeysWith([raidState('j2', c.key, from)]),
      },
      cell,
      at(M - 500),
    );
    expect(held[0]?.held).toBe(true);
    const robbed = await caravansOnCell(
      {
        caravans: store(c),
        worldSeed: SEED,
        world: WORLD,
        journeys: journeysWith([raidState('j2', c.key, from, from + 100, true)]),
      },
      cell,
      at(M - 500),
    );
    expect(robbed).toEqual([]);
  });
});

describe('Přepadení karavany – pohled pro web (Úloha B14, web)', () => {
  const { cells, k, caravan } = caravanOnMiddleMap(SEED);
  const M = (START + 10) * 1000;
  const cell = cells[k - 1]!;

  it('kdo jde mapou: karavana v boji stojí od okamžiku pohledu (`heldMs`), jinak bez něj', async () => {
    const c = caravan(M);
    const caravans = new InMemoryCaravans();
    caravans.caravans.set(c.key, structuredClone(c));
    const deps = {
      caravans,
      worldSeed: SEED,
      world: WORLD,
      travel: { onCell: async () => [] },
    };
    const now = at(M - 500);
    const free = await travellersOnCell(deps, cell, now);
    expect(free[0]?.heldMs).toBeUndefined();
    const from = M - CARAVAN_MAP_MILLI_DAYS / 2;
    const held = await travellersOnCell(
      { ...deps, journeys: journeysWith([raidState('j2', c.key, from)]) },
      cell,
      now,
    );
    expect(held[0]).toMatchObject({ key: c.key, kind: 'caravan', heldMs: now });
    expect('held' in held[0]!).toBe(false);
  });

  it('běžící přepadení: mapa, karavana, skupiny, boj strany útočníka a kdo je kdo', () => {
    const battle = openBattle({
      attackers: [
        {
          member: 7,
          group: 5,
          line: false,
          mounted: false,
          strength: 1,
          health: 1,
          pos: { x: 0, z: 0 },
        },
      ],
      // kupci jako `caravanGuards` (d:1…) – bez mřížky mapy
      defenders: [1, 2].map((personId) => ({
        personId,
        pos: { x: 20, z: personId },
        houseGroup: 0,
        strength: 0.6,
        line: false,
        bow: false,
        atHouseOnly: false,
        lastLine: false,
      })),
      groups: [{ id: 5, order: 'attack-all', holdAt: null }],
      commander: null,
      deputy: null,
      liveCommand: false,
    });
    const state = {
      id: 'j1',
      playerId: 'p1',
      day: 3,
      home: { villageId: 'lhota' },
      groups: [{ id: 3, party: 5 }],
      members: [{ ref: { personId: 7 }, group: 3 }],
      caravanRaids: [
        {
          id: 4,
          key: 'caravan:501:3',
          cell: { x: 2, y: 1 },
          parties: [5],
          openedTick: 1,
          from: 0,
          battle,
        },
        {
          id: 6,
          key: 'caravan:501:4',
          cell: { x: 2, y: 1 },
          parties: [5],
          openedTick: 1,
          from: 0,
          to: 9,
        },
      ],
    } as unknown as JourneyState;
    const views = caravanRaidViews(state);
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({
      id: 4,
      key: 'caravan:501:3',
      cell: { x: 2, y: 1 },
      parties: [5],
    });
    expect(views[0]!.battle.fighters.length).toBeGreaterThan(1);
    expect(views[0]!.roster['a:7']).toMatchObject({ partyId: 5, villageId: 'lhota' });
    expect(views[0]!.roster['d:1']).toMatchObject({ caravanKey: 'caravan:501:3' });
  });
});

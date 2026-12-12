import { describe, expect, it } from 'vitest';
import { dwelling, kin, village } from '../../village/__tests__/kin-fixtures';
import type { NewVillageEvent, VillageEventBody } from '../../village/core/inbox';
import type { Person, RefugeePerson, VillageState } from '../../village/types';
import type { GridCell } from '../../village/people/world-grid';
import type { AlarmFlight } from '../alarm-types';
import type { CampaignMap, CampaignWorld } from '../war-types';
import { catchFlights, settleFlights } from '../evacuation';
import { tickContext, type TickOut } from '../tick-context';
import { captivePrisonerKey, type RaidHost } from '../raid-host';
import { MarchGridMemo } from '../march-grid';
import { land, palisade } from './battle-fixtures';
import { raidHost, MEADOW, SUMMER, world } from './war-fixtures';

// Evakuace v tažení (war.md – Varování, poslové a útěk do hradiště; plán 2026-11-09 – Úloha 8,
// Otevřené 7, 8, Review Focus 2, 3). Ves A (políčko 1, 0) má dům u východního okraje mapy
// (x = 800 m) a hájek 35 m severně od něj; hradiště C (2, 0) s palisádou je soused na východě.
// Vojsko vyjde ze západního okraje mapy A (x = −900 m) – ves ho viděla tam.

const A: GridCell = { x: 1, y: 0 };
const C: GridCell = { x: 2, y: 0 };
/**
 * Hráč p2 je ve vsi – vojvoda (muž rodu 2) doma, ves se zeptá na přítomnost a bez odpovědi čeká na
 * jeho pokyny (war.md – Hráč ve vsi a mimo ni).
 */
const OWNER = { playerId: 'p2', npc: false, houseId: 'h2', lordId: 2 };
const HOME = { x: 800, z: 0 };
const NO_HERD = { sheep: 0, goat: 0, pig: 0, cow: 0 };
/** Nesou: 4 dospělí × 25 kg + dítě 10 let 10 kg (batole nic). */
const CARRIED = 110;
const STORES = 300;

/** Hájek 4 × 4 políčka krajiny (x 750–810 m, z 30–90 m). */
const grove = (tx: number, ty: number): boolean => tx >= 114 && tx <= 117 && ty >= 66 && ty <= 69;

function villageA(people?: Person[]): VillageState {
  return village(
    people ?? [
      kin({ id: 1, age: 30, sex: 'male' }, SUMMER),
      { ...kin({ id: 2, age: 35, sex: 'male' }, SUMMER), line: true },
      kin({ id: 3, age: 30, sex: 'female' }, SUMMER),
      kin({ id: 4, age: 28, sex: 'female' }, SUMMER),
      kin({ id: 5, age: 10, sex: 'male' }, SUMMER),
      kin({ id: 6, age: 3, sex: 'female' }, SUMMER),
    ],
    [{ ...dwelling(1), position: { ...HOME, rotation: 0 } }],
    {
      lastDay: SUMMER - 1,
      storesKg: STORES,
      livestock: { herds: { ...NO_HERD, sheep: 10, cow: 2 }, young: { ...NO_HERD } },
    },
  );
}

/** Týž stav vsi A pro každý den (svět „ze včerejška“) – týž objekt, ať se mřížka pochodu nestaví znovu. */
const A0 = villageA();
const sameA = (): VillageState => A0;

const villageC = village([kin({ id: 1, age: 40, sex: 'male' }, SUMMER)], [], {
  lastDay: SUMMER - 1,
  fortifications: [palisade(true)],
});

const mapOf = (villageIds: string[], forest?: typeof grove): CampaignMap => ({
  landscape: land(forest),
  obstacles: null,
  villageIds,
});
const MAPS: Record<string, CampaignMap> = { '1,0': mapOf(['a'], grove), '2,0': mapOf(['c']) };
const NAMES: Record<string, string> = { a: 'Vlkov', c: 'Hradec' };

function worldWith(a: () => VillageState, overrides: Partial<CampaignWorld> = {}): CampaignWorld {
  return {
    clock: world,
    landscapeOf: (cell) => MAPS[`${cell.x},${cell.y}`] ?? MEADOW,
    villageAt: (id) => (id === 'a' ? a() : id === 'c' ? villageC : null),
    watcherOf: (id) => (id === 'a' ? { playerId: 'p2', name: 'Vlkov' } : null),
    alarmOf: (id) => (id === 'a' ? OWNER : { playerId: null, npc: true, houseId: `h-${id}` }),
    refugeHostsOf: (id) => (id === 'a' ? [{ villageId: 'c', cell: C }] : []),
    villageNameOf: (id) => NAMES[id] ?? null,
    grids: new MarchGridMemo(),
    ...overrides,
  };
}

const bodyOf = <K extends VillageEventBody['kind']>(
  events: readonly NewVillageEvent[],
  kind: K,
): Extract<VillageEventBody, { kind: K }> => {
  const e = events.find((x) => x.body.kind === kind);
  if (!e) throw new Error(`chybí ${kind}`);
  return e.body as Extract<VillageEventBody, { kind: K }>;
};

function flightOf(state: RaidHost): AlarmFlight {
  const f = state.alarm?.flights[0];
  if (!f) throw new Error('skupina neodešla');
  return f;
}

describe('dostižení skupiny (Otevřené 8)', () => {
  /**
   * Skupina uprchlíků z A (všech šest, se vším) jde po mapě A (x = 0) k hradišti C; skupiny vojska
   * na mapě A – jezdec (skupina 0) a dva pěší (skupina 1); `null` = skupina daleko.
   */
  function crossing(
    rider: { x: number; z: number } | null,
    walkers: { x: number; z: number } | null,
    people: Person[] = villageA().people,
  ): RaidHost {
    const s = raidHost({ liveCommand: false, foodKg: 20 });
    s.phase = 'marching';
    s.groups.forEach((g, i) => {
      const at = i === 0 ? rider : walkers;
      g.cell = at ? { ...A } : { x: 9, y: 9 };
      g.pos = at ? { ...at } : { x: 0, z: 0 };
      g.goal = { cell: { ...g.cell }, pos: { ...g.pos } };
      g.route = [];
      g.arrived = true;
    });
    const refugees: RefugeePerson[] = people.map((p) => ({
      id: p.id,
      bornDay: p.bornDay,
      man: p.sex === 'male' && SUMMER - p.bornDay >= 16 * 365,
      line: p.line === true && p.sex === 'male',
    }));
    const herd = { ...NO_HERD, sheep: 10, cow: 2 };
    s.alarm = {
      villages: [
        {
          villageId: 'a',
          owner: OWNER,
          seenTick: s.tick - 500,
          seenAt: { cell: { ...A }, pos: { x: -900, z: 0 } },
          warnTick: s.tick - 500,
          by: 'villager',
          flight: 'c1:a0',
        },
      ],
      messengers: [],
      flights: [
        {
          refId: 'c1:a0',
          villageId: 'a',
          mode: 'all',
          hostVillageId: 'c',
          people: refugees,
          foodKg: CARRIED,
          herd,
          carts: 0,
          carried: { foodKg: CARRIED, herd: { ...herd } },
          status: 'marching',
          departTick: s.tick - 400,
          cell: { ...A },
          pos: { x: 0, z: 0 },
          route: [{ ...C }],
          leg: null,
          target: { cell: { ...C }, pos: { x: 0, z: 0 } },
        },
      ],
      nextRef: 1,
    };
    return s;
  }

  it('skupina došla do hradiště – kronika domovské vsi (absence.md: zpráva do kroniky)', () => {
    const s = crossing(null, null);
    const out: TickOut = { events: [], notices: [] };
    settleFlights(s, tickContext(worldWith(sameA)), out);
    expect(flightOf(s).status).toBe('arrived');
    const home = out.events.filter((e) => e.villageId === 'a' && e.body.kind === 'chronicle');
    expect(home.map((e) => e.body)).toEqual([
      {
        kind: 'chronicle',
        event: {
          day: s.day,
          kind: 'refuge-arrived',
          people: 6,
          villageId: 'c',
          villageName: 'Hradec',
        },
      },
    ]);
    expect(out.events.some((e) => e.villageId === 'c' && e.body.kind === 'refuge-arrive')).toBe(
      true,
    );
  });

  it('výprava bez volby (Úloha 5 plánu zajetí): dostižení jsou zajatci jednotky – taken, refuge-caught s klíčem jednotky', () => {
    const start = crossing({ x: 0, z: 20 }, { x: 0, z: -20 });
    const host: RaidHost & RaidHost = { ...structuredClone(start), captivesAsUnits: true };
    const out: TickOut = { events: [], notices: [] };
    catchFlights(host, tickContext(worldWith(sameA)), out);
    expect(flightOf(host)).toMatchObject({ lost: [1, 3, 4, 5, 6], foodKg: 0, herd: NO_HERD });
    expect(host.loot.people).toBeUndefined();
    expect(host.loot.prisoners).toBeUndefined();
    expect(host.loot.detail?.livestock).toMatchObject({ sheep: 10, cow: 2 });
    const captor = host.members.find((m) => m.group === host.groups[0]!.id)!.ref.villageId;
    const keys = [1, 3, 4, 5, 6].map((personId) => ({
      personId,
      prisonerId: captivePrisonerKey('c1', { villageId: 'a', personId }),
    }));
    expect(bodyOf(out.events, 'refuge-caught')).toEqual({
      kind: 'refuge-caught',
      campaignId: 'c1',
      refId: 'c1:a0',
      killed: [],
      led: [],
      captured: keys,
      captorVillageId: captor,
    });
    expect(
      host.taken?.map((t) => [t.villageId, t.person.id, t.captorVillageId, t.reported]),
    ).toEqual([1, 3, 4, 5, 6].map((id) => ['a', id, captor, true]));
    expect(host.taken?.[0]).toMatchObject({ cell: A, pos: { x: 0, z: 0 } });
  });
});

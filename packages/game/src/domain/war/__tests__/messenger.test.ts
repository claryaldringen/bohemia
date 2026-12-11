import { describe, expect, it } from 'vitest';
import { dwelling, kin, village } from '../../village/__tests__/kin-fixtures';
import type { Person, VillageState } from '../../village/types';
import type { GridCell } from '../../village/people/world-grid';
import type { AlarmMessenger } from '../alarm-types';
import type { CampaignMap, CampaignWorld } from '../war-types';
import { MarchGridMemo } from '../march-grid';
import { catchMessengers } from '../messenger';
import { tickContext, type TickOut } from '../tick-context';
import { captivePrisonerKey, type RaidHost } from '../raid-host';
import { land, palisade } from './battle-fixtures';
import { raidHost, MEADOW, SUMMER, world } from './war-fixtures';

// Posel z vsi do hradiště (war.md – Varování, poslové a útěk do hradiště; plán 2026-11-09 –
// Úloha 5, Otevřené 4, Review Focus 2, 3, 4; Martin 9. 11. 2026: „Posel jde pěšky“, „Kdo je
// poslem, volí hráč“). Tři mapy v řadě: ves A (políčko 1, 0), ves B (2, 0), hradiště C (3, 0)
// s palisádou. Vojsko stojí u domů A a táhne na západ – posel běží na východ.

const A: GridCell = { x: 1, y: 0 };
const B: GridCell = { x: 2, y: 0 };
const C: GridCell = { x: 3, y: 0 };
/** Vesničan 20 let a muž rodu 30 let s jezdeckým koněm. */
const VILLAGER = 1;
const LORD = 2;
/**
 * Hráč p2 je ve vsi – vojvoda (muž rodu) doma, ves se zeptá na přítomnost a bez odpovědi čeká na
 * jeho pokyny (war.md – Hráč ve vsi a mimo ni).
 */
const OWNER = { playerId: 'p2', npc: false, houseId: 'h2', lordId: LORD };

function villageA(people?: Person[]): VillageState {
  return village(
    people ?? [
      kin({ id: VILLAGER, age: 20, sex: 'male' }, SUMMER),
      { ...kin({ id: LORD, age: 30, sex: 'male' }, SUMMER), line: true },
    ],
    [dwelling(1)],
    {
      lastDay: SUMMER - 1,
      looseHorses: [
        { id: 1, bornDay: SUMMER - 6 * 365, sex: 'male', training: 100, riderId: LORD },
      ],
    },
  );
}

const villageB = village([kin({ id: 1, age: 40, sex: 'female' }, SUMMER)], [dwelling(1)], {
  lastDay: SUMMER - 1,
});
const villageC = village([kin({ id: 1, age: 40, sex: 'male' }, SUMMER)], [], {
  lastDay: SUMMER - 1,
  fortifications: [palisade(true)],
});

const mapOf = (villageIds: string[]): CampaignMap => ({
  landscape: land(),
  obstacles: null,
  villageIds,
});
const MAPS: Record<string, CampaignMap> = {
  '1,0': mapOf(['a']),
  '2,0': mapOf(['b']),
  '3,0': mapOf(['c']),
};

function worldWith(
  overrides: Partial<CampaignWorld> = {},
  a: VillageState = villageA(),
): CampaignWorld {
  const states: Record<string, VillageState> = { a, b: villageB, c: villageC };
  return {
    clock: world,
    landscapeOf: (cell) => MAPS[`${cell.x},${cell.y}`] ?? MEADOW,
    villageAt: (id) => states[id] ?? null,
    watcherOf: (id) => (id === 'a' ? { playerId: 'p2', name: 'Vlkov' } : null),
    alarmOf: (id) => (id === 'a' ? OWNER : { playerId: null, npc: true, houseId: `h-${id}` }),
    refugeHostsOf: (id) => (id === 'a' ? [{ villageId: 'c', cell: C }] : []),
    grids: new MarchGridMemo(),
    ...overrides,
  };
}

describe('chycení posla (Otevřené 4)', () => {
  /** Ves A ví a její posel `personId` běží po mapě B (x = 0); skupiny vojska na mapě B. */
  function running(personId: number, groups: { pos: { x: number; z: number } }[]): RaidHost {
    const s = raidHost({ liveCommand: false, foodKg: 200 });
    s.phase = 'marching';
    s.groups.forEach((g, i) => {
      const at = groups[i];
      g.cell = at ? { ...B } : { x: 9, y: 9 };
      g.pos = at ? { ...at.pos } : { x: 0, z: 0 };
      g.goal = { cell: { ...g.cell }, pos: { ...g.pos } };
      g.route = [];
      g.arrived = true;
    });
    const seen = { cell: { ...A }, pos: { x: 100, z: 100 } };
    const m: AlarmMessenger = {
      refId: 'c1:a0',
      fromVillageId: 'a',
      personId,
      toVillageId: 'c',
      mounted: false,
      status: 'running',
      departTick: s.tick - 400,
      cell: { ...B },
      pos: { x: 0, z: 0 },
      route: [{ ...C }],
      leg: null,
      target: { cell: { ...C }, pos: { x: 0, z: 0 } },
    };
    s.alarm = {
      villages: [
        {
          villageId: 'a',
          owner: OWNER,
          seenTick: s.tick - 500,
          seenAt: seen,
          warnTick: s.tick - 500,
          by: 'villager',
          messenger: 'c1:a0',
        },
        {
          villageId: 'b',
          owner: { playerId: null, npc: true, houseId: 'h-b' },
          seenTick: s.tick - 500,
          seenAt: seen,
          warnTick: s.tick - 10,
          by: 'messenger',
          cell: { ...B },
        },
      ],
      messengers: [m],
      flights: [],
      nextRef: 1,
    };
    return s;
  }

  it('výprava bez volby (Úloha 5 plánu zajetí): posel je zajatec jednotky – taken, klíč jednotky, věznitel ves skupiny', () => {
    const start = running(VILLAGER, [{ pos: { x: 0, z: 1900 } }, { pos: { x: 0, z: 20 } }]);
    start.groups[0]!.cell = { x: 9, y: 9 };
    const host: RaidHost = { ...structuredClone(start), captivesAsUnits: true };
    const out: TickOut = { events: [], notices: [] };
    catchMessengers(host, tickContext(worldWith()), out);
    const key = captivePrisonerKey('c1', { villageId: 'a', personId: VILLAGER });
    expect(key).toBe(`journey:c1:a:${VILLAGER}`);
    expect(host.alarm!.messengers[0]!.status).toBe('caught');
    expect(out.events.find((e) => e.villageId === 'a')!.body).toEqual({
      kind: 'messenger-caught',
      campaignId: 'c1',
      refId: 'c1:a0',
      personId: VILLAGER,
      fate: 'captured',
      captorVillageId: host.members.find((m) => m.group === host.groups[1]!.id)!.ref.villageId,
      prisonerId: key,
    });
    expect(host.loot.people).toBeUndefined();
    expect(host.loot.prisoners).toBeUndefined();
    expect(host.taken).toEqual([
      {
        villageId: 'a',
        person: expect.objectContaining({ id: VILLAGER }),
        cell: B,
        pos: { x: 0, z: 0 },
        captorVillageId: 'lhota',
        reported: true,
      },
    ]);
  });
});

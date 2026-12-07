import { describe, expect, it } from 'vitest';
import type { CampaignMap } from '../../domain/war';
import { flat } from '../../domain/war/__tests__/campaign-fixtures';
import { foreignMapVillage } from '../neighbour-trails';
import type { War } from '../wars';

// Ves na cizí mapě pro rozkaz Útok (plán 2026-12-06-groups – Úloha B4b): pravé tlačítko na její
// stavbu je Útok jen za války s jejím rodem (groups.md – Rozhodnutí Martina, bod 2).

const map = (villageIds: string[]): CampaignMap => ({
  landscape: flat(),
  obstacles: null,
  villageIds,
});

const war = (a: string, b: string): War => ({
  id: `${a}-${b}`,
  houses: [a, b].sort() as [string, string],
  startedAt: new Date(0),
  startedDay: 1,
  how: 'ambush',
  status: 'active',
  lastClashDay: 1,
  endedAt: null,
});

function deps(owner: { houseId: string | null; npc?: boolean } | null, wars: War[]) {
  return {
    alarmOwners: {
      ownerOf: async () =>
        owner ? { playerId: 'p2', npc: owner.npc ?? false, houseId: owner.houseId } : null,
    },
    houses: { activeOf: async (playerId: string) => (playerId === 'p1' ? { id: 'h1' } : null) },
    wars: { activeOf: async (houseId: string) => wars.filter((w) => w.houses.includes(houseId)) },
  } as unknown as Parameters<typeof foreignMapVillage>[0];
}

describe('foreignMapVillage', () => {
  it('ves rodu ve válce s rodem hráče – atWar', async () => {
    const v = await foreignMapVillage(deps({ houseId: 'h2' }, [war('h1', 'h2')]), {
      playerId: 'p1',
      map: map(['knezice']),
    });
    expect(v).toEqual({ villageId: 'knezice', atWar: true });
  });

  it('bez války, ves NPC i hráč bez rodu – ne; mapa bez vsi null', async () => {
    const peace = deps({ houseId: 'h2' }, [war('h1', 'h3')]);
    expect(await foreignMapVillage(peace, { playerId: 'p1', map: map(['knezice']) })).toEqual({
      villageId: 'knezice',
      atWar: false,
    });
    const npc = deps({ houseId: null, npc: true }, []);
    expect((await foreignMapVillage(npc, { playerId: 'p1', map: map(['ves']) }))?.atWar).toBe(
      false,
    );
    const alone = deps({ houseId: 'h2' }, [war('h1', 'h2')]);
    expect((await foreignMapVillage(alone, { playerId: 'p9', map: map(['x']) }))?.atWar).toBe(
      false,
    );
    expect(await foreignMapVillage(peace, { playerId: 'p1', map: map([]) })).toBeNull();
  });
});

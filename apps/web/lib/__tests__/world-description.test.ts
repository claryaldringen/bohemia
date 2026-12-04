import { describe, expect, it } from 'vitest';
import type { WorldClock, WorldDescriptionDeps } from '@bohemia/game';
import { worldDescriptionForPlayer } from '../world-description';
import { WORLD_ISOLATED } from '../world-description-text';

// Panel Svět – server: popis jen z vlastní vsi, odříznutá krajina a cizí ves se odmítnou.

const world: WorldClock = { startMs: 0, endMs: 1 };

function deps(
  village: { settlementId: string } | null,
  settlement: { ownerId: string; worldCell: { x: number; y: number } | null } | null,
  house: { id: string } | null,
): WorldDescriptionDeps {
  return {
    worldSeed: 20270101,
    reports: {
      merge: () => Promise.resolve(),
      settlementsOn: () => Promise.resolve([]),
      ofHouse: () => Promise.resolve([]),
    },
    worldDirectory: { entriesOf: () => Promise.resolve([]) },
    houses: { activeOf: () => Promise.resolve(house) },
    settlements: {
      find: () => Promise.resolve(settlement),
      listActive: () => Promise.resolve([]),
    },
    villages: { find: () => Promise.resolve(village) },
  } as unknown as WorldDescriptionDeps;
}

const input = { playerId: 'p1', villageId: 'v1', today: 100 };

describe('worldDescriptionForPlayer', () => {
  it('vlastní ves – věty po čtyřech stranách světa', async () => {
    const result = await worldDescriptionForPlayer(
      deps({ settlementId: 's1' }, { ownerId: 'p1', worldCell: { x: 0, y: 0 } }, { id: 'h1' }),
      world,
      input,
    );
    if ('error' in result) throw new Error(result.error);
    expect(result.map((s) => s.heading)).toEqual(
      expect.arrayContaining(['Na sever:', 'Na východ:', 'Na jih:', 'Na západ:']),
    );
    expect(result.every((s) => s.text.length > 0)).toBe(true);
  });

  it('cizí ves se odmítne', async () => {
    const result = await worldDescriptionForPlayer(
      deps({ settlementId: 's1' }, { ownerId: 'jiny', worldCell: { x: 0, y: 0 } }, { id: 'h1' }),
      world,
      input,
    );
    expect(result).toEqual({ error: 'Tahle ves ti nepatří.' });
  });

  it('odříznutá krajina – důvod česky', async () => {
    const result = await worldDescriptionForPlayer(
      deps({ settlementId: 's1' }, { ownerId: 'p1', worldCell: null }, { id: 'h1' }),
      world,
      input,
    );
    expect(result).toEqual({ error: WORLD_ISOLATED });
  });
});

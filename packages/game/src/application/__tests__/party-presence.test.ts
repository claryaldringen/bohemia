import { describe, expect, it } from 'vitest';
import { msOfTick, newJourney } from '../../domain/war';
import { LAUNCH, world } from '../../domain/war/__tests__/campaign-fixtures';
import { presencesIn } from '../party-presence';

// Fakta o skupinách výprav na mapě (groups.md – bod 25; Martin 6. 12. 2026: „Kdo se přidá do
// cizího boje, bojuje pěšky - to je blbost, když je to jezdec ne?“): hloučky nesou jezdce na koni
// s id jejich koně – boj napadené skupiny i hosta z nich počítá sílu jezdce.

const CELL = { x: 0, y: 0 };

describe('presencesIn – jezdci hloučku', () => {
  it('jezdec na koni má ve faktech hloučku svého koně; kůň vedený za uzdu a pěšák ne', () => {
    const s = newJourney(
      {
        id: 'j1',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home: { villageId: 'lhota', name: 'Lhota', cell: CELL, pos: { x: 5, z: 5 } },
        recruits: [1, 2, 3, 4].map((personId) => ({
          ref: { villageId: 'lhota', personId },
          lord: personId === 1,
          strength: 1,
          fight: 50,
          ...(personId <= 3 ? { horseId: 50 + personId } : {}),
        })),
        startMs: msOfTick(LAUNCH, world),
      },
      world,
    );
    const [m1, m2, m3] = s.members;
    Object.assign(m1!, { mounted: true, horse: 'ridden' });
    Object.assign(m2!, { mounted: true, horse: 'ridden', horseId: undefined });
    Object.assign(m3!, { mounted: false, horse: 'led' });
    const [p] = presencesIn(s, CELL);
    const riders = p!.groups.flatMap((g) => g.riders ?? []);
    expect(riders).toEqual([{ personId: 1, horseId: 51 }, { personId: 2 }]);
    expect(p!.groups.flatMap((g) => g.members).sort()).toEqual([1, 2, 3, 4]);
  });

  it('skupina bez jezdců – fakta beze změny (bez `riders`)', () => {
    const s = newJourney(
      {
        id: 'j1',
        seed: 42,
        playerId: 'p1',
        houseId: 'h1',
        home: { villageId: 'lhota', name: 'Lhota', cell: CELL, pos: { x: 5, z: 5 } },
        recruits: [
          { ref: { villageId: 'lhota', personId: 1 }, lord: true, strength: 1, fight: 50 },
        ],
        startMs: msOfTick(LAUNCH, world),
      },
      world,
    );
    const [p] = presencesIn(s, CELL);
    expect(p!.groups.every((g) => !('riders' in g))).toBe(true);
  });
});

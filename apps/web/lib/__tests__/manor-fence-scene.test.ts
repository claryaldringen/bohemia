import { describe, expect, it } from 'vitest';
import type { VillageState } from '@bohemia/game';
import { manorFenceProgress } from '../manor-fence-scene';

// Plot dvora po zemnici ve scéně (trade.md – Dvůr od prvního dne): postup 0–1 ze stavby
// `manor-fence`, bez stavby je plot hotový (údaj chybí).

function fenceBuild(
  dwellingId: number,
  done: number,
  cost = 18,
): VillageState['constructions'][number] {
  return {
    id: 90 + dwellingId,
    kind: 'manor-fence',
    startedDay: 1,
    cost,
    done,
    dwellingType: null,
    position: null,
    dwellingId,
    fieldId: null,
  } as VillageState['constructions'][number];
}

describe('manorFenceProgress', () => {
  it('bez stavby plotu undefined (hotový plot)', () => {
    expect(manorFenceProgress({ constructions: [] }, 1)).toBeUndefined();
  });

  it('postup práce na plotu daného obydlí, nejvýš 1', () => {
    const state = { constructions: [fenceBuild(1, 4.5), fenceBuild(2, 30)] };
    expect(manorFenceProgress(state, 1)).toBeCloseTo(0.25);
    expect(manorFenceProgress(state, 2)).toBe(1);
    expect(manorFenceProgress(state, 3)).toBeUndefined();
  });

  it('stavba plotu s nulovou cenou je hotová', () => {
    expect(manorFenceProgress({ constructions: [fenceBuild(1, 0, 0)] }, 1)).toBe(1);
  });
});

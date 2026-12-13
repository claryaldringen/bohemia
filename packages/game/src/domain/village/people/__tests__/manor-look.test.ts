import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import { foundVillage } from '../../core/actions';
import type { VillageState } from '../../types';
import { manorLook } from '../manor-look';
import { villageManorId } from '../manor';

// Vzhled dvorce podle novinek (manor.md – Druhy dvorce): druh, kámen a rychta; stav je beze změny.

const DAY = dayIndexOf({ year: 600, month: 10, day: 1 });

function villageIn(year: number): VillageState {
  const day = dayIndexOf({ year, month: 3, day: 1 });
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 3, day, dwellingPosition: { x: -100, z: -20, rotation: 0 } }),
  );
  return { ...s, discoveries: { rychta: 1200 } };
}

function withManorPatch(
  s: VillageState,
  patch: Partial<VillageState['dwellings'][number]>,
): VillageState {
  const id = villageManorId(s);
  return { ...s, dwellings: s.dwellings.map((d) => (d.id === id ? { ...d, ...patch } : d)) };
}

describe('manorLook', () => {
  it('druh a rychta', () => {
    const s = { ...villageIn(600), discoveries: { rychta: 1200 } };
    expect(manorLook(s, DAY)).toEqual({ type: 'zemnice', stone: false, rychta: false });
    const late = withManorPatch(villageIn(1250), { type: 'dvorec-srub' });
    expect(manorLook(late, late.lastDay)).toEqual({
      type: 'dvorec-srub',
      stone: false,
      rychta: true,
    });
    expect(manorLook(withManorPatch(late, { stone: true }), late.lastDay)?.stone).toBe(true);
    expect(manorLook({ ...s, manorId: null }, DAY)).toBeNull();
  });
});

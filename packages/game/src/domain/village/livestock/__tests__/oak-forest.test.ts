// Lužní les a doubravy nivy (`hasOakForest` – patří k typu, není asset; premium-landscapes.md –
// Říční niva, Les): krajina pro dobytek i zvěř nese `oakForest`, starší ves ho dostane převodem,
// jiné mapy (i jiný prémiový typ) nic.
import { describe, expect, it } from 'vitest';
import { foundVillage } from '../../core/actions';
import { migrateVillage, VILLAGE_MIGRATIONS, withOakForestLand } from '../../core/migrations';
import { livestockLandAt } from '../../placement/placement-squares';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import { makeLandscape } from '../../__tests__/placement-fixtures';
import { wildlifeLandAt } from '../../wildlife/wildlife-land';
import type { VillageState } from '../../types';

const forest = makeLandscape({ size: 40, surface: (x) => (x < 20 ? 'forest' : 'meadow') });
const floodplain = { ...forest, premium: 'river-floodplain' as const };
const other = { ...forest, premium: 'meander-spur' as const };

function village(): VillageState {
  return withBuiltFirstDwelling(
    foundVillage({ seed: 3, day: 100, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
}

describe('lužní les a doubravy – krajina vsi', () => {
  it('louka a les pro dobytek: niva přidá oakForest, jinak beze změny', () => {
    const plain = livestockLandAt(forest, 0, 0);
    expect(plain).not.toHaveProperty('oakForest');
    expect(livestockLandAt(other, 0, 0)).toEqual(plain);
    expect(livestockLandAt(floodplain, 0, 0)).toEqual({ ...plain, oakForest: true });
  });

  it('krajina zvěře: niva přidá oakForest, jinak beze změny', () => {
    const s = village();
    const plain = wildlifeLandAt(forest, s);
    expect(plain).not.toHaveProperty('oakForest');
    expect(wildlifeLandAt(other, s)).toEqual(plain);
    expect(wildlifeLandAt(floodplain, s)).toEqual({ ...plain, oakForest: true });
  });

  it('převod: starší ves v nivě dostane oakForest jednou, jiné vsi týž stav', () => {
    const s = village();
    s.livestock = { ...s.livestock!, land: { meadowHa: 10, forestHa: 20 } };
    expect(withOakForestLand(s, forest)).toBe(s);
    expect(withOakForestLand(s, other)).toBe(s);
    expect(withOakForestLand(s, null)).toBe(s);
    const moved = withOakForestLand(s, floodplain);
    expect(moved.livestock!.land).toEqual({ meadowHa: 10, forestHa: 20, oakForest: true });
    expect(s.livestock.land).toEqual({ meadowHa: 10, forestHa: 20 });
    expect(withOakForestLand(moved, floodplain)).toBe(moved);
  });

  it('převod `oak-forest` je v seznamu za kurzem mince a běží v migrateVillage', () => {
    expect(VILLAGE_MIGRATIONS.find((m) => m.id === 'oak-forest')).toMatchObject({
      id: 'oak-forest',
      since: '2026-11-30',
    });
    const s = village();
    s.livestock = { ...s.livestock!, land: { meadowHa: 10, forestHa: 20 } };
    const ctx = { obstacles: null, landscape: floodplain };
    const once = migrateVillage(s, ctx);
    expect(once.livestock?.land?.oakForest).toBe(true);
    expect(migrateVillage(once, ctx)).toBe(once);
  });
});

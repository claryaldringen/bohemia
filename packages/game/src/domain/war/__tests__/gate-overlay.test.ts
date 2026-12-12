import { describe, expect, it } from 'vitest';
import type { VillageState } from '../../village/types';
import { hasClosedGate, withGatesOpen, withGatesShut } from '../gate-overlay';
import { palisade } from './battle-fixtures';

// Brány jinak, než jak je ves nechala (plán 2026-12-12-gate-control – Rozhodnutí plánu 4 a 5):
// kopie jen pro čtení s pamětí podle identity stavu.

function villageWith(closed?: 'player' | 'steward'): VillageState {
  const fort = palisade(true);
  if (closed) fort.gates = fort.gates.map((g) => ({ ...g, closed }));
  return { fortifications: [fort] } as unknown as VillageState;
}

describe('gate-overlay', () => {
  it('otevřít: bez zavřené brány tentýž stav, se zavřenou kopie z paměti, vstup beze změny', () => {
    const open = villageWith();
    expect(hasClosedGate(open)).toBe(false);
    expect(withGatesOpen(open)).toBe(open);
    const shut = villageWith('player');
    expect(hasClosedGate(shut)).toBe(true);
    const copy = withGatesOpen(shut);
    expect(copy).not.toBe(shut);
    expect(withGatesOpen(shut)).toBe(copy);
    expect(hasClosedGate(copy)).toBe(false);
    expect(shut.fortifications![0]!.gates[0]!.closed).toBe('player');
  });

  it('zavřít: otevřené stojící brány zavře správce, zbořenou ne, zavřená zůstane', () => {
    const shut = villageWith('player');
    expect(withGatesShut(shut)).toBe(shut);
    const open = villageWith();
    const copy = withGatesShut(open);
    expect(withGatesShut(open)).toBe(copy);
    expect(copy.fortifications![0]!.gates.map((g) => g.closed)).toEqual(['steward']);
    expect(open.fortifications![0]!.gates[0]!.closed).toBeUndefined();
    const gone = villageWith();
    gone.fortifications![0]!.gates[0]!.demolishedDay = 3;
    expect(withGatesShut(gone)).toBe(gone);
  });
});

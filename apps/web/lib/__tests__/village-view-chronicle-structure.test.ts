import { describe, expect, it } from 'vitest';
import type { ChronicleEvent } from '@bohemia/game';
import { chronicleText } from '../village-view-chronicle';

// Kronika útoku na dřevěnou stavbu (plán 2026-12-10-wooden-fire – Rozhodnutí 10).

describe('kronika – stavba zničená útokem', () => {
  const text = (
    e: Omit<Extract<ChronicleEvent, { kind: 'structure-destroyed' }>, 'day' | 'kind'>,
  ) => chronicleText({ day: 3, kind: 'structure-destroyed', ...e }, 'Ves');

  it('úsek, brána, ohrada, modla a svatyně', () => {
    expect(text({ structure: 'fence', id: 1 })).toBe('Nepřítel prolomil polský plot.');
    expect(text({ structure: 'palisade', id: 1 })).toBe('Nepřítel prolomil palisádu.');
    expect(text({ structure: 'walkway', id: 1 })).toBe('Nepřítel prolomil hradbu.');
    expect(text({ structure: 'gate', id: 1 })).toBe('Nepřítel prolomil bránu.');
    expect(text({ structure: 'gate', id: 1, burned: true })).toBe('Nepřítel vypálil bránu.');
    expect(text({ structure: 'pen', id: 1 })).toBe('Nepřítel zapálil ohradu.');
    expect(text({ structure: 'idol', id: 1 })).toBe('Nepřítel podťal modlu.');
    expect(text({ structure: 'shrine', id: 1 })).toBe('Nepřítel podťal svatyni.');
  });
});

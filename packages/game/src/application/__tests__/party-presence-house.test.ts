import { describe, expect, it } from 'vitest';
import { outsidePresences } from '../../domain/war/journey-inside';
import { party, CELL, NEAR } from '../../domain/war/__tests__/capture-fixtures';
import type { JourneyState } from '../../domain/war';
import { presencesIn } from '../party-presence';

// Hloučky v obydlí jsou ve faktech zvlášť s `house` (plán Dobývání budov – Úloha 2).

function journeyWithGroupInHouse(villageId: string, dwellingId: number): JourneyState {
  const s = party(4, NEAR);
  s.groups[0]!.inside = {
    kind: 'house',
    villageId,
    dwellingId,
    door: { ...NEAR },
    enteredTick: s.tick,
  };
  return s;
}

describe('presencesIn – obydlí', () => {
  it('hlouček v obydlí je ve faktech s house a mezi venkovními není', () => {
    const facts = presencesIn(journeyWithGroupInHouse('knezice', 1), CELL);
    expect(facts.filter((x) => x.house !== undefined)).toHaveLength(1);
    expect(facts[0]!.house).toEqual({ villageId: 'knezice', dwellingId: 1 });
    expect(outsidePresences(facts).some((x) => x.house !== undefined)).toBe(false);
  });
});

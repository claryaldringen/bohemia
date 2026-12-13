import { describe, expect, it } from 'vitest';
import { expeditionButtons, type ExpeditionPersonState } from '../expedition-buttons';
import { expeditionReason } from '../journey-view';

// Odzbrojit (plán Dobytí vsi, fáze 1): ukáže se všude, kde je ve výběru ozbrojený.

const person = (o: Partial<ExpeditionPersonState> = {}): ExpeditionPersonState => ({
  personId: 1,
  rider: false,
  mounted: false,
  horse: null,
  inParty: true,
  atHomeMap: true,
  horseWork: false,
  striking: false,
  ...o,
});

describe('Odzbrojit – stav tlačítka', () => {
  it('skryté bez ozbrojených, jinak povolené (na mapě vsi rodu i jinde)', () => {
    expect(expeditionButtons([person()]).disarm).toBe('hidden');
    expect(expeditionButtons([person({ disarmable: true })]).disarm).toBe('enabled');
    expect(expeditionButtons([person({ disarmable: true, atHomeMap: false })]).disarm).toBe(
      'enabled',
    );
  });

  it('stačí jeden ozbrojený ve výběru', () => {
    expect(expeditionButtons([person(), person({ personId: 2, disarmable: true })]).disarm).toBe(
      'enabled',
    );
  });

  it('lidé v lese a v kostele mají jen Vyjít – Odzbrojit skryté', () => {
    expect(expeditionButtons([person({ disarmable: true, inForest: true })]).disarm).toBe('hidden');
  });
});

describe('důvody odmítnutí nastěhování', () => {
  it('v domě není místo', () => {
    expect(expeditionReason('house-full')).toBe('V domě není místo.');
  });
});

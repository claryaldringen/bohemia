import { describe, expect, it } from 'vitest';
import {
  expeditionButtons,
  expeditionPersonState,
  type ExpeditionPersonState,
} from '../expedition-buttons';
import { expeditionReason, type PartyView } from '../journey-view';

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

describe('Odzbrojit – jen venku a mimo boj (závěrečná recenze, Minor 2)', () => {
  it('lidé uvnitř obydlí a v boji – Odzbrojit skryté', () => {
    expect(expeditionButtons([person({ disarmable: true, inHouse: true })]).disarm).toBe('hidden');
    expect(expeditionButtons([person({ disarmable: true, engaged: true })]).disarm).toBe('hidden');
    expect(
      expeditionButtons([
        person({ disarmable: true, engaged: true }),
        person({ personId: 2, disarmable: true }),
      ]).disarm,
    ).toBe('enabled');
  });

  it('člen hloučku v obydlí dostane inHouse z PartyView.groups[].house', () => {
    const party = {
      id: 1,
      people: [
        { personId: 1, group: 7, rider: false, mounted: false, horse: null, disarmable: true },
      ],
      groups: [{ id: 7, cell: { x: 0, y: 0 }, house: { villageId: 'v', dwellingId: 3 } }],
      horseWork: null,
    } as unknown as PartyView;
    expect(expeditionPersonState(undefined, 1, [party], null)).toMatchObject({ inHouse: true });
  });
});

describe('důvody odmítnutí nastěhování', () => {
  it('v domě není místo', () => {
    expect(expeditionReason('house-full')).toBe('V domě není místo.');
  });
});

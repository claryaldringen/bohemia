import { describe, expect, it } from 'vitest';
import type { TravellerOnCell } from '@bohemia/game';
import { sceneCaravansOf, travellersKey } from '../travellers-view';

// Kdo právě jde mapou – odpověď `GET /api/travellers` (docs/code/web-ui.md – Route handlery):
// klíč seznamu a karavany kupců pro scénu (ostatní druhy kreslí scéna až s cestami mezi vsemi).

const caravan: TravellerOnCell = {
  key: 'caravan:600:0',
  kind: 'caravan',
  prev: { x: 0, y: 0 },
  next: { x: 2, y: 0 },
  enterMs: 1000,
  exitMs: 5000,
  waiting: false,
  stayMs: 800,
};
const trip: TravellerOnCell = {
  key: 'trip:7:there',
  kind: 'market',
  prev: null,
  next: { x: 2, y: 0 },
  enterMs: 2000,
  exitMs: 6000,
  waiting: false,
  party: { people: 3, carts: 1, cattle: 2, horses: 0 },
  homeVillageId: 'v1',
  expeditionId: 7,
};

describe('travellers-view', () => {
  it('klíč se mění se směrem, časem i čekáním', () => {
    const base = travellersKey([caravan, trip]);
    expect(travellersKey([caravan, trip])).toBe(base);
    expect(travellersKey([caravan, { ...trip, exitMs: 6001 }])).not.toBe(base);
    expect(travellersKey([caravan, { ...trip, prev: { x: 0, y: 0 } }])).not.toBe(base);
    expect(travellersKey([{ ...caravan, waiting: true }, trip])).not.toBe(base);
  });

  it('scéna dostane jen karavany kupců', () => {
    const { kind, ...rest } = caravan;
    expect(kind).toBe('caravan');
    expect(sceneCaravansOf([caravan, trip])).toEqual([rest]);
    expect(sceneCaravansOf([trip])).toEqual([]);
  });
});

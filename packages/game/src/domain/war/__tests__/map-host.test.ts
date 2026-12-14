import { describe, expect, it } from 'vitest';
import { buildingVillageId, mapHostId } from '../map-host';

describe('mapHostId a buildingVillageId – dvě vsi na jedné mapě', () => {
  it('host je první ves mapy, mapa bez vsi nemá hosta', () => {
    expect(mapHostId({ villageIds: ['h', 'g'] })).toBe('h');
    expect(mapHostId({ villageIds: [] })).toBeUndefined();
  });

  it('obydlí bez značky patří hostu, se značkou své vsi', () => {
    expect(buildingVillageId({ villageIds: ['h', 'g'] }, {})).toBe('h');
    expect(buildingVillageId({ villageIds: ['h', 'g'] }, { villageId: 'g' })).toBe('g');
  });
});

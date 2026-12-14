import { describe, expect, it } from 'vitest';
import type { Construction, VillageState } from '../../types';
import { mapIdsOf, ownsOnMap, stampNewOnMap } from '../map-owner';
import { GUEST_ID, pairOf } from './co-village-fixtures';

describe('ownsOnMap', () => {
  it('samotná ves vlastní vše, host neoznačené, druhá ves jen své', () => {
    expect(ownsOnMap({}, { villageId: 'g' })).toBe(true);
    expect(ownsOnMap({ mapShare: { villageId: 'h', host: true } }, {})).toBe(true);
    expect(ownsOnMap({ mapShare: { villageId: 'h', host: true } }, { villageId: 'h' })).toBe(true);
    expect(ownsOnMap({ mapShare: { villageId: 'h', host: true } }, { villageId: 'g' })).toBe(false);
    expect(ownsOnMap({ mapShare: { villageId: 'g', host: false } }, {})).toBe(false);
    expect(ownsOnMap({ mapShare: { villageId: 'g', host: false } }, { villageId: 'g' })).toBe(true);
    expect(ownsOnMap({ mapShare: { villageId: 'g', host: false } }, { villageId: 'h' })).toBe(
      false,
    );
  });
});

describe('stampNewOnMap', () => {
  const site = (id: number): Construction => ({
    id,
    kind: 'dwelling',
    startedDay: 0,
    cost: 1,
    done: 0,
    dwellingType: 'zemnice',
    position: null,
    dwellingId: null,
    fieldId: null,
  });

  it('druhá ves označí jen nové neoznačené věci, staré a cizí nechá', () => {
    const { guest } = pairOf();
    const before = mapIdsOf(guest);
    const old = site(before.nextId - 1);
    const foreign = { ...site(before.nextId + 1), villageId: 'h' };
    guest.constructions.push(old, site(guest.nextId++), foreign);
    guest.logStacks = [{ id: guest.nextId++, fieldId: 0, x: 0, z: 0, logs: 1 }];
    guest.nextStoneStackId = before.nextStoneStackId + 1;
    guest.stoneStacks = [{ id: before.nextStoneStackId, x: 0, z: 0, m3: 1 }];
    stampNewOnMap(guest, before);
    expect(old.villageId).toBeUndefined();
    expect(foreign.villageId).toBe('h');
    expect(guest.constructions.find((c) => c.id === before.nextId)?.villageId).toBe(GUEST_ID);
    expect(guest.logStacks[0]?.villageId).toBe(GUEST_ID);
    expect(guest.stoneStacks[0]?.villageId).toBe(GUEST_ID);
  });

  it('host a ves bez mapShare nic neoznačí', () => {
    const { host } = pairOf();
    const single: VillageState = { ...host };
    delete single.mapShare;
    for (const state of [host, single]) {
      const before = mapIdsOf(state);
      state.constructions.push(site(state.nextId++));
      stampNewOnMap(state, before);
      expect(state.constructions.at(-1)?.villageId).toBeUndefined();
    }
  });
});

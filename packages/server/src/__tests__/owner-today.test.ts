import { describe, expect, it } from 'vitest';
import {
  OFFICIAL_WORLD,
  dayIndexOf,
  type Settlement,
  type TimeOffsetRepository,
} from '@bohemia/game';
import { ownerTodayOf } from '../owner-today';

const NOW = new Date(OFFICIAL_WORLD.startMs); // první den světa
const offsets = (map: Record<string, number>): TimeOffsetRepository => ({
  offsetOf: (playerId) => Promise.resolve(map[playerId] ?? 0),
  extend: () => Promise.reject(new Error('nepoužito')),
});
const settlements = {
  find: (id: string): Promise<Settlement | null> =>
    Promise.resolve(
      id === 'zadne' ? null : ({ id, ownerId: id === 'a' ? 'pan-a' : 'pan-b' } as Settlement),
    ),
};
const deps = (map: Record<string, number>, now = NOW) => ({
  settlements,
  offsets: offsets(map),
  now: () => now,
  world: () => OFFICIAL_WORLD,
});

describe('ownerTodayOf', () => {
  it('den světa + posun času držitele sídla', async () => {
    const day = dayIndexOf({ year: 500, month: 1, day: 1 });
    const today = ownerTodayOf(deps({ 'pan-b': 40 }));
    expect(await today('a')).toBe(day);
    expect(await today('b')).toBe(day + 40);
  });

  it('svět neběží nebo sídlo chybí – nic neomezuje', async () => {
    const before = new Date(OFFICIAL_WORLD.startMs - 1);
    expect(await ownerTodayOf(deps({}, before))('a')).toBe(Number.MAX_SAFE_INTEGER);
    expect(await ownerTodayOf(deps({}))('zadne')).toBe(Number.MAX_SAFE_INTEGER);
  });
});

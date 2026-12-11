import { describe, expect, it } from 'vitest';
import { realTimeOf } from '../../calendar';
import { dayOfTick, msOfTick, TICK_MS, tickOfMs } from '../ticks';
import { LAUNCH, SUMMER, SUMMER_DATE, world } from './war-fixtures';

describe('takty', () => {
  it('takt = 250 ms od začátku světa, den taktu shodný s kalendářem', () => {
    expect(TICK_MS).toBe(250);
    expect(tickOfMs(world.startMs, world)).toBe(0);
    expect(tickOfMs(world.startMs + 999, world)).toBe(3);
    expect(msOfTick(LAUNCH, world)).toBeGreaterThanOrEqual(realTimeOf(SUMMER_DATE, world));
    expect(tickOfMs(msOfTick(LAUNCH, world), world)).toBe(LAUNCH);
    expect(dayOfTick(LAUNCH, world)).toBe(SUMMER);
    expect(dayOfTick(LAUNCH - 1, world)).toBe(SUMMER - 1);
  });
});

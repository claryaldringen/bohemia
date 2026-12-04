import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { DISCOVERY_PREREQUISITE, DISCOVERY_YEARS } from '../../../world/rules-discoveries';
import { bridgeYearReason } from '../../buildings/bridge-year';
import { BUILD_COSTS } from '../../buildings/costs';
import {
  BRIDGE_DISCOVERY,
  BRIDGE_FLOOD,
  STONE_BRIDGE,
  WOODEN_BRIDGE,
  bridgeCost,
  bridgeLengthM,
  stoneBridgeManDaysPerM,
} from '../rules-bridges';

describe('mosty – čísla (bridges.md)', () => {
  it('dřevěný most přes 30 m: 30 klád a 240 čd', () => {
    expect(bridgeCost('wood', 30)).toEqual({ laborManDays: 240, logs: 30 });
    expect(BUILD_COSTS.bridge.laborManDays).toBe(WOODEN_BRIDGE.manDaysPerM);
  });

  it('kamenný most je 8–12× práce dřevěného (jako kostel – huť, vápno, malta)', () => {
    const ratio = stoneBridgeManDaysPerM() / WOODEN_BRIDGE.manDaysPerM;
    expect(ratio).toBeGreaterThanOrEqual(8);
    expect(ratio).toBeLessThanOrEqual(12);
    expect(bridgeCost('stone', 10).logs).toBe(10 * STONE_BRIDGE.centeringLogsPerM);
  });

  it('povodeň: dřevěný 1/6, kamenný 1/100', () => {
    expect(BRIDGE_FLOOD).toEqual({ wood: 1 / 6, stone: 1 / 100 });
  });

  it('rok mostu řídí novinky; kamenný navazuje na dřevěný', () => {
    expect(BRIDGE_DISCOVERY).toEqual({ wood: 'woodenBridge', stone: 'stoneBridge' });
    expect(DISCOVERY_YEARS.woodenBridge).toBe(800);
    expect(DISCOVERY_YEARS.stoneBridge).toBe(1130);
    expect(DISCOVERY_PREREQUISITE.stoneBridge).toBe('woodenBridge');
  });

  it('délka mostu: vzdálenost konců nahoru na celé metry', () => {
    expect(
      bridgeLengthM([
        [0, 0],
        [0, 30],
      ]),
    ).toBe(30);
    expect(
      bridgeLengthM([
        [0, 0],
        [0, 12.2],
      ]),
    ).toBe(13);
    expect(
      bridgeLengthM([
        [1, 1],
        [1, 1],
      ]),
    ).toBe(1);
  });

  it('rok mostu: dřevěný od roku novinky, kamenný později', () => {
    const known = { discoveries: { woodenBridge: 800, stoneBridge: 1130 } };
    const dayOf = (year: number): number => dayIndexOf({ year, month: 1, day: 1 });
    expect(bridgeYearReason('wood', dayOf(799), known)).not.toBeNull();
    expect(bridgeYearReason('wood', dayOf(800), known)).toBeNull();
    expect(bridgeYearReason('stone', dayOf(1129), known)).not.toBeNull();
    expect(bridgeYearReason('stone', dayOf(1130), known)).toBeNull();
  });
});

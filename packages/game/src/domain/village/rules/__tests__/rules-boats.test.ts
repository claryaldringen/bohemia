import { describe, it, expect } from 'vitest';
import { BUILD_COSTS } from '../../buildings/costs';
import { BOATS, CARPENTRY, CARTS, PIER, TEAM_TRAVEL } from '..';

describe('monoxyly a molo – čísla (boats.md)', () => {
  it('člun veze jako dvoukolák, po proudu je rychlejší než vůz a proti proudu pomalejší', () => {
    expect(BOATS.loadKg).toBe(CARTS.loadKg['two-wheel']);
    expect(BOATS.downMps).toBeGreaterThan(TEAM_TRAVEL.speedMps);
    expect(TEAM_TRAVEL.speedMps).toBeGreaterThan(BOATS.upMps);
    expect(BOATS.crew).toBe(1);
    expect(BOATS.bankReachM).toBe(CARTS.reachM);
  });

  it('molo stojí 30 čd a 4 stromy předem, bez osadníků', () => {
    expect(BUILD_COSTS.pier).toEqual({
      laborManDays: PIER.laborManDays,
      perHa: false,
      upfront: { wood: PIER.trees },
    });
    expect(PIER.laborManDays).toBe(30);
    expect(PIER.trees).toBe(4);
    expect(CARPENTRY.woodShare.pier).toBe(0.8);
  });
});

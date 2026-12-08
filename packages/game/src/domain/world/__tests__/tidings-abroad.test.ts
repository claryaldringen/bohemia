import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../calendar';
import { discoveryOrigin, discoveryYearsAt } from '../discoveries';
import { DISCOVERIES } from '../rules-discoveries';
import { abroadDiscoveryYear, abroadTidings } from '../tidings-abroad';

// Novinky z ciziny (news.md – Objevy z ciziny; plán zpráv – Úloha 2): karavana vjede s novinkami,
// které cizina zná v roce vjezdu – rok vzniku novinky (`discoveryOrigin`) s návazností.

const SEEDS = [1, 2, 3, 20270101];

describe('rok novinky v cizině (abroadDiscoveryYear)', () => {
  it.each(SEEDS)('seed %i: novinka bez předchůdkyně – rok vzniku', (seed) => {
    for (const d of ['wattleHouse', 'cribWall', 'woodenBridge', 'vineyard', 'mint'] as const) {
      expect(abroadDiscoveryYear(seed, d)).toBe(discoveryOrigin(seed, d).year);
    }
  });

  it.each(SEEDS)('seed %i: srub nejdřív s vypleteným domem, komorová hradba s roštovou', (seed) => {
    expect(abroadDiscoveryYear(seed, 'logHouse')).toBe(
      Math.max(discoveryOrigin(seed, 'logHouse').year, abroadDiscoveryYear(seed, 'wattleHouse')),
    );
    expect(abroadDiscoveryYear(seed, 'logHouse')).toBeGreaterThanOrEqual(
      abroadDiscoveryYear(seed, 'wattleHouse'),
    );
    expect(abroadDiscoveryYear(seed, 'chamberWall')).toBeGreaterThanOrEqual(
      abroadDiscoveryYear(seed, 'cribWall'),
    );
    expect(abroadDiscoveryYear(seed, 'stoneBridge')).toBeGreaterThanOrEqual(
      abroadDiscoveryYear(seed, 'woodenBridge'),
    );
  });

  it('týž rok jako odříznutý nováček (`discoveryYearsAt` bez políčka)', () => {
    const years = discoveryYearsAt(2, null);
    for (const d of DISCOVERIES) expect(abroadDiscoveryYear(2, d)).toBe(years[d]);
  });
});

describe('novinky ciziny v den (abroadTidings)', () => {
  it.each(SEEDS)('seed %i: den před 1. 1. roku ciziny vinici nemá, ten den má', (seed) => {
    const year = abroadDiscoveryYear(seed, 'vineyard');
    const first = dayIndexOf({ year, month: 1, day: 1 });
    const has = (day: number): boolean =>
      abroadTidings(seed, day).some((f) => f.kind === 'discovery' && f.discovery === 'vineyard');
    expect(has(first - 1)).toBe(false);
    expect(has(first)).toBe(true);
    expect(has(first + 400)).toBe(true);
  });

  it('jen novinky, v pořadí `DISCOVERIES`; s novinkou i její předchůdkyně', () => {
    const day = dayIndexOf({ year: 1000, month: 6, day: 1 });
    const facts = abroadTidings(1, day);
    const names = facts.map((f) => (f.kind === 'discovery' ? f.discovery : f.kind));
    expect(names).toEqual(DISCOVERIES.filter((d) => abroadDiscoveryYear(1, d) <= 1000));
    if (names.includes('logHouse')) expect(names).toContain('wattleHouse');
    expect(abroadTidings(1, 0)).toEqual(
      DISCOVERIES.filter((d) => abroadDiscoveryYear(1, d) <= 500).map((d) => ({
        kind: 'discovery',
        discovery: d,
      })),
    );
  });
});

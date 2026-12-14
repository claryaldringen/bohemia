import { describe, expect, it } from 'vitest';
import { mapPart } from '../map-share';
import { advanceMap } from '../advance-map';
import type { MapInboxes, MapPair } from '../advance-map';
import { advanceVillage } from '../simulate';
import { pairOf, pairSource } from './co-village-fixtures';
import { stateFingerprint } from './village-golden-fixture';

const none: MapInboxes = { host: [], guest: [] };

/** Dopočet o `days` dní po kouscích po `step` dnech; mezi kousky se stav uloží a načte přes JSON. */
function chunked(pair: MapPair, days: number, step: number): MapPair {
  const end = pair.host.lastDay + days;
  let p = pair;
  while (p.host.lastDay < end) {
    const next = advanceMap(p, Math.min(end, p.host.lastDay + step), null, null, none);
    p = JSON.parse(JSON.stringify(next)) as MapPair;
  }
  return p;
}

describe('dopočet dvou vsí na jedné mapě', () => {
  const pair = pairOf();
  const whole = advanceMap(pair, pair.host.lastDay + 60, null, null, none);

  it('po 1, 7 a 40 dnech přes JSON dá totéž co vcelku', () => {
    for (const step of [1, 7, 40]) {
      const parts = chunked(pair, 60, step);
      expect(stateFingerprint(parts.host)).toBe(stateFingerprint(whole.host));
      expect(stateFingerprint(parts.guest)).toBe(stateFingerprint(whole.guest));
    }
  });

  it('mapa obou vsí je po každém dni stejná a lastDay obou je týž', () => {
    let p = pair;
    for (let d = pair.host.lastDay + 1; d <= pair.host.lastDay + 20; d++) {
      p = advanceMap(p, d, null, null, none);
      expect(JSON.stringify(mapPart(p.guest))).toBe(JSON.stringify(mapPart(p.host)));
      expect(p.guest.lastDay).toBe(p.host.lastDay);
    }
  });

  it('vstup se nemění', () => {
    const before = JSON.stringify(pair);
    advanceMap(pair, pair.host.lastDay + 3, null, null, none);
    expect(JSON.stringify(pair)).toBe(before);
  });

  it('sdílené dozrálé pole sklidí host napřed', () => {
    // v pairSource zraje první sklizeň ve dni 2403 – dvojice vznikne den předtím
    const ripe = pairOf(advanceVillage(pairSource(), 2402, null));
    const day = ripe.host.lastDay + 1;
    const out = advanceMap(ripe, day, null, null, none);
    expect(out.host.chronicle.some((e) => e.day === day && e.kind === 'harvest')).toBe(true);
    expect(out.guest.chronicle.some((e) => e.day === day && e.kind === 'harvest')).toBe(false);
  });

  it('RangeError: různý lastDay, role nesedí, den zpět', () => {
    const skewed = {
      host: advanceVillage(pair.host, pair.host.lastDay + 1, null),
      guest: pair.guest,
    };
    expect(() => advanceMap(skewed, skewed.host.lastDay + 1, null, null, none)).toThrow(RangeError);
    const swapped = { host: pair.guest, guest: pair.host };
    expect(() => advanceMap(swapped, swapped.host.lastDay + 1, null, null, none)).toThrow(
      RangeError,
    );
    expect(() => advanceMap(pair, pair.host.lastDay - 1, null, null, none)).toThrow(RangeError);
  });
});

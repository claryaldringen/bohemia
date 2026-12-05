import { describe, expect, it } from 'vitest';
import {
  CAMP_DISTANCE_M,
  FLAG_OFFSET_M,
  MAX_TENTS,
  campFolk,
  campSite,
  campTents,
  carcassKey,
  carcassesOf,
  flagSite,
  plagueKey,
} from '../plague-layout';

// Mor a dobytčí mor ve scéně (disasters.md – Ve scéně): čisté rozvržení tábora, praporů a kusů.

const HOUSES = [
  { x: 0, z: 0 },
  { x: 40, z: 0 },
  { x: 0, z: 40 },
];

describe('tábor karantény (campSite, campTents, campFolk)', () => {
  it('stojí za vsí a stejný vstup dá stejné místo', () => {
    const site = campSite(HOUSES, 7)!;
    const cx = 40 / 3;
    const cz = 40 / 3;
    const reach = Math.max(...HOUSES.map((h) => Math.hypot(h.x - cx, h.z - cz)));
    expect(Math.hypot(site.x - cx, site.z - cz)).toBeCloseTo(reach + CAMP_DISTANCE_M, 6);
    expect(campSite(HOUSES, 7)).toEqual(site);
    expect(campSite([], 7)).toBeNull();
  });

  it('vyhne se vodě – další směr, kde je souš', () => {
    const first = campSite(HOUSES, 7)!;
    const walkable = (x: number, z: number): boolean => Math.hypot(x - first.x, z - first.z) > 12;
    const site = campSite(HOUSES, 7, walkable)!;
    expect(Math.hypot(site.x - first.x, site.z - first.z)).toBeGreaterThan(12);
  });

  it('stanů je podle lidí (po třech), nejvýš čtyři, vchodem k ohni', () => {
    const site = { x: 100, z: 50, rotation: 0 };
    expect(campTents(site, 1)).toHaveLength(1);
    expect(campTents(site, 7)).toHaveLength(3);
    expect(campTents(site, 40)).toHaveLength(MAX_TENTS);
    for (const t of campTents(site, 7)) {
      // vchod (směr natočení) míří k ohni
      const toFire = Math.atan2(site.x - t.x, site.z - t.z);
      expect(Math.cos(toFire - t.rotation)).toBeCloseTo(1, 6);
    }
  });

  it('lidé stojí kolem ohně čelem k němu', () => {
    const site = { x: 10, z: 20, rotation: 0 };
    const folk = campFolk(site, 5);
    expect(folk).toHaveLength(5);
    for (const p of folk) {
      expect(p.x + p.hx).toBeCloseTo(site.x, 9);
      expect(p.z + p.hz).toBeCloseTo(site.z, 9);
    }
  });
});

describe('prapor a klíče', () => {
  it('prapor stojí kus od středu domu podle natočení', () => {
    const at = flagSite({ x: 10, z: 10, rotation: 0 });
    expect(at).toEqual({ x: 10, z: 10 + FLAG_OFFSET_M });
  });

  it('klíče se mění s nemocnými domy, táborem a uhynulým skotem', () => {
    const a = plagueKey({ sick: [{ id: 1 }], camp: { people: 3, seed: 9 } });
    expect(plagueKey({ sick: [{ id: 1 }], camp: { people: 3, seed: 9 } })).toBe(a);
    expect(plagueKey({ sick: [{ id: 1 }, { id: 2 }], camp: { people: 3, seed: 9 } })).not.toBe(a);
    expect(plagueKey({ sick: [{ id: 1 }] })).not.toBe(a);
    expect(carcassKey([{ penId: 1, lying: 2, buried: 0 }])).not.toBe(carcassKey([]));
  });
});

describe('uhynulé kusy v ohradě (carcassesOf)', () => {
  const spots = Array.from({ length: 6 }, (_, i) => ({ x: i, z: 0 }));

  it('leží na posledních místech, zahrabané před nimi', () => {
    const list = carcassesOf(spots, 2, 1, 4);
    expect(list.map((c) => [c.x, c.buried])).toEqual([
      [5, false],
      [4, false],
      [3, true],
    ]);
  });

  it('míst je méně než kusů – kreslí se, kolik se vejde; stejný vstup, stejné natočení', () => {
    expect(carcassesOf(spots, 5, 5, 4)).toHaveLength(6);
    expect(carcassesOf(spots, 3, 0, 4)).toEqual(carcassesOf(spots, 3, 0, 4));
    expect(carcassesOf([], 3, 3, 4)).toEqual([]);
  });
});

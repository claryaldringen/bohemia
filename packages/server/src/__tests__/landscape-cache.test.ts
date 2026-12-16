import { describe, expect, it } from 'vitest';
import {
  CURRENT_LAYER_VERSIONS,
  obstaclesOf,
  type Landscape,
  type LayerVersions,
  type SkeletonSlice,
} from '@bohemia/game';
import { LruCache, cachedLandscapes, landscapeBytes } from '../landscape-cache';

describe('LruCache', () => {
  it('při přeplnění zahodí nejdéle nepoužitou položku', () => {
    const cache = new LruCache<string, number>(2);
    cache.set('a', 1);
    cache.set('b', 2);
    expect(cache.get('a')).toBe(1); // a je teď naposledy použitá
    cache.set('c', 3);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe(1);
    expect(cache.get('c')).toBe(3);
    expect(cache.size).toBe(2);
  });

  it('přepsání klíče nezvětší mezipaměť', () => {
    const cache = new LruCache<string, number>(2);
    cache.set('a', 1);
    cache.set('a', 2);
    expect(cache.size).toBe(1);
    expect(cache.get('a')).toBe(2);
  });

  it('nulová velikost nedává smysl', () => {
    expect(() => new LruCache(0)).toThrow(RangeError);
  });
});

describe('LruCache.resize', () => {
  it('zvětšení pojme víc položek, zmenšení zahodí nejdéle nepoužité', () => {
    const cache = new LruCache<string, number>(2);
    cache.resize(3);
    for (const [i, key] of ['a', 'b', 'c'].entries()) cache.set(key, i);
    expect(cache.size).toBe(3);
    expect(cache.get('a')).toBe(0);
    cache.resize(1);
    expect(cache.capacity).toBe(1);
    expect([cache.get('a'), cache.get('b'), cache.get('c')]).toEqual([0, undefined, undefined]);
    expect(() => cache.resize(0)).toThrow(RangeError);
  });
});

describe('LruCache – mez podle bajtů', () => {
  it('nad mezí váhy zahodí nejdéle nepoužité, nejnovější položka zůstane vždy', () => {
    const cache = new LruCache<string, number>(10, 100);
    cache.set('a', 1, 40);
    cache.set('b', 2, 40);
    expect(cache.get('a')).toBe(1); // b je teď nejdéle nepoužitá
    cache.set('c', 3, 40);
    expect([cache.get('a'), cache.get('b'), cache.get('c')]).toEqual([1, undefined, 3]);
    expect(cache.weight).toBe(80);
    cache.set('obří', 4, 500);
    expect(cache.size).toBe(1);
    expect(cache.get('obří')).toBe(4);
    expect(cache.weight).toBe(500);
    // přepsání klíče váhu nepočítá dvakrát
    cache.set('obří', 5, 30);
    expect(cache.weight).toBe(30);
    expect(() => new LruCache(1, 0)).toThrow(RangeError);
  });

  it('cachedLandscapes s mezí v bajtech váží krajinu i s vrstvou překážek', () => {
    const tiny = (seed: number): Landscape =>
      ({
        size: 2,
        cellSizeM: 15,
        heights: new Float32Array(4).fill(seed),
        surface: new Uint8Array(4),
        fertility: new Uint8Array(4),
        villageSite: { x: 0, y: 0 },
        stream: [],
        obstacleLayer: null,
      }) as Landscape;
    const one = landscapeBytes(tiny(1), obstaclesOf(tiny(1)));
    expect(one).toBeGreaterThan(24);
    const calls: number[] = [];
    const source = cachedLandscapes(
      10,
      (seed) => {
        calls.push(seed);
        return tiny(seed);
      },
      { maxBytes: 2 * one },
    );
    for (const seed of [1, 2, 3, 1]) source.landscapeOf(seed, CURRENT_LAYER_VERSIONS);
    // pojme jen dvě krajiny – 1 vypadla při třetí
    expect(calls).toEqual([1, 2, 3, 1]);
  });
});

describe('cachedLandscapes', () => {
  const fake = (seed: number): Landscape => ({ size: seed }) as unknown as Landscape;

  it('stejný seed a verze vygeneruje jen jednou', () => {
    const calls: number[] = [];
    const source = cachedLandscapes(4, (seed) => {
      calls.push(seed);
      return fake(seed);
    });
    const first = source.landscapeOf(7, CURRENT_LAYER_VERSIONS);
    const second = source.landscapeOf(7, { ...CURRENT_LAYER_VERSIONS });
    expect(second).toBe(first);
    expect(calls).toEqual([7]);
  });

  it('jiný seed nebo jiné verze vrstev jsou jiná krajina', () => {
    const calls: string[] = [];
    const source = cachedLandscapes(4, (seed, versions) => {
      calls.push(`${seed}/${versions.terrain}`);
      return fake(seed);
    });
    source.landscapeOf(7, CURRENT_LAYER_VERSIONS);
    source.landscapeOf(8, CURRENT_LAYER_VERSIONS);
    source.landscapeOf(7, { ...CURRENT_LAYER_VERSIONS, terrain: 1 } as unknown as LayerVersions);
    expect(calls).toEqual(['7/2', '8/2', '7/1']);
  });

  it('prémiový typ je jiná krajina než průměrná ze stejného seedu', () => {
    const calls: string[] = [];
    const source = cachedLandscapes(4, (seed, _versions, premium) => {
      calls.push(`${seed}/${premium ?? '-'}`);
      return fake(seed);
    });
    const premium = { ...CURRENT_LAYER_VERSIONS, premium: 1 } as const;
    source.landscapeOf(7, CURRENT_LAYER_VERSIONS);
    source.landscapeOf(7, premium, 'confluence');
    source.landscapeOf(7, premium, 'mountain-pass');
    source.landscapeOf(7, premium, 'confluence');
    expect(calls).toEqual(['7/-', '7/confluence', '7/mountain-pass']);
  });

  it('stejný seed a verze, jiný výřez kostry → každé sídlo svou krajinu (Review Focus 1)', () => {
    const calls: string[] = [];
    const source = cachedLandscapes(4, (seed, _versions, _premium, skeleton) => {
      calls.push(`${seed}/${skeleton?.rivers[0]?.at ?? '-'}`);
      return fake(seed);
    });
    const versions = { ...CURRENT_LAYER_VERSIONS, skeleton: 1 } as const;
    const river = (at: number): SkeletonSlice => ({
      world: 1,
      rivers: [
        { side: 'N', at, widthM: 25, flow: 'in' },
        { side: 'S', at, widthM: 25, flow: 'out' },
      ],
      trails: [],
    });
    const dry = source.landscapeOf(7, CURRENT_LAYER_VERSIONS);
    const a = source.landscapeOf(7, versions, undefined, river(40));
    const b = source.landscapeOf(7, versions, undefined, river(60));
    expect(a).not.toBe(b);
    expect(a).not.toBe(dry);
    // týž výřez (i jiný objekt) a suchá mapa bez výřezu / s null z mezipaměti
    expect(source.landscapeOf(7, versions, undefined, river(40))).toBe(a);
    expect(source.landscapeOf(7, CURRENT_LAYER_VERSIONS, undefined, null)).toBe(dry);
    expect(calls).toEqual(['7/-', '7/40', '7/60']);
  });
});

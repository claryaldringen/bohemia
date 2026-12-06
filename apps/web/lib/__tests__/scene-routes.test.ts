import { describe, expect, it } from 'vitest';
import {
  routeLinesOf,
  keepSceneData,
  knownSceneData,
  lostSceneData,
  sceneRoutesKey,
  trimKnownSceneData,
} from '../scene-routes';
import type { SceneVillage } from '../village-view-scene-types';

const route = { from: 'd:1', to: 'water', purpose: 'water', trips: 100, start: [0, 0], steps: '' };

function scene(key: string): SceneVillage {
  return { routes: { key, list: [route as never] } } as unknown as SceneVillage;
}

describe('trasy jen při změně klíče', () => {
  it('druhý dotaz se stejným klíčem trasy neposílá', () => {
    const first = scene('k1');
    const known = knownSceneData(first);
    expect(known).toEqual({ routesKey: 'k1' });
    const second = trimKnownSceneData(scene('k1'), known);
    expect(second.routes).toEqual({ key: 'k1', list: null });
  });

  it('známá data dotazu bez wearDay – vyšlapanost se nedoručuje (building-paths.md – Pravidlo 2)', () => {
    const old = { ...scene('k1'), wear: { day: 30, cellM: 3.75, cells: 'abc' } } as SceneVillage;
    expect(knownSceneData(old)).toEqual({ routesKey: 'k1' });
  });

  it('po změně klíče pošle nové trasy', () => {
    const known = knownSceneData(scene('k1'));
    const next = trimKnownSceneData(scene('k2'), known);
    expect(next.routes?.list).toHaveLength(1);
  });

  it('klient doplní vynechané z posledního pohledu, jinak údaj zahodí', () => {
    const before = scene('k1');
    const trimmed = trimKnownSceneData(scene('k1'), knownSceneData(before));
    const merged = keepSceneData(trimmed, before);
    expect(merged.routes).toBe(before.routes);
    const lost = keepSceneData(trimmed, scene('k0'));
    expect(lost.routes).toBeUndefined();
  });

  it('zahozená data se poznají (pohled se uloží bez otisku)', () => {
    const before = scene('k1');
    const trimmed = trimKnownSceneData(scene('k1'), knownSceneData(before));
    expect(lostSceneData(trimmed, keepSceneData(trimmed, before))).toBe(false);
    expect(lostSceneData(trimmed, keepSceneData(trimmed, scene('k0')))).toBe(true);
    expect(lostSceneData(before, keepSceneData(before, undefined))).toBe(false);
  });

  it('čáry tras bez vyšlapanosti – síla 0 pro chodce; bez tras null (scéna kreslí čáry sítě)', () => {
    expect(routeLinesOf(scene('k1'), 1)).not.toBeNull();
    const dropped = { routes: { key: 'k1', list: null } } as SceneVillage;
    expect(routeLinesOf(dropped, 1)).toBeNull();
    expect(routeLinesOf({} as SceneVillage, 1)).toBeNull();
  });

  it('klient bez tras neposílá klíče', () => {
    expect(knownSceneData(undefined)).toEqual({});
    expect(knownSceneData(trimKnownSceneData(scene('k1'), knownSceneData(scene('k1'))))).toEqual(
      {},
    );
  });

  it('klíč tras scény se změní i s převážením (otisk mapy stejný)', () => {
    const base = { day: 1, key: 'mapa', list: [route as never] };
    const key = sceneRoutesKey(base);
    expect(sceneRoutesKey({ ...base, list: [{ ...route, trips: 120 } as never] })).not.toBe(key);
    // převážení s týmž součtem cest
    const two = {
      ...base,
      list: [
        { ...route, trips: 60 },
        { ...route, to: 'b', trips: 40 },
      ],
    };
    const swapped = {
      ...base,
      list: [
        { ...route, trips: 40 },
        { ...route, to: 'b', trips: 60 },
      ],
    };
    expect(sceneRoutesKey(swapped as never)).not.toBe(sceneRoutesKey(two as never));
  });
});

import { describe, expect, it } from 'vitest';
import {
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

describe('síť chůze pro postavy jen při změně otisku (building-paths.md – pravidlo 7)', () => {
  const net = (key: string): SceneVillage =>
    ({
      walkNet: {
        key,
        window: { width: 2, height: 1, originX: 0, originZ: 0, cellM: 5 },
        field: 'gQ==',
        entries: [['field:1', 0]],
      },
    }) as unknown as SceneVillage;

  it('známá data – walkNet se pošle jen se změnou otisku', () => {
    const first = net('w1');
    const known = knownSceneData(first);
    expect(known).toEqual({ walkNetKey: 'w1' });
    // týž otisk – jen klíč, klient drží poslední
    const second = trimKnownSceneData(net('w1'), known);
    expect(second.walkNet).toEqual({ key: 'w1', field: null });
    expect(keepSceneData(second, first).walkNet).toBe(first.walkNet);
    expect(lostSceneData(second, keepSceneData(second, first))).toBe(false);
    // jiný otisk – celá síť
    expect(trimKnownSceneData(net('w2'), known).walkNet).toEqual(net('w2').walkNet);
    // klient síť téhož otisku nemá (zahozeno) – údaj zahodí a pozná to
    const lost = keepSceneData(second, net('w0'));
    expect(lost.walkNet).toBeUndefined();
    expect(lostSceneData(second, lost)).toBe(true);
    // síť jen s klíčem se znovu nehlásí jako známá
    expect(knownSceneData(second)).toEqual({});
  });

  it('trasy i síť chůze naráz – každé podle svého klíče', () => {
    const both = { ...scene('k1'), ...net('w1') } as SceneVillage;
    expect(knownSceneData(both)).toEqual({ routesKey: 'k1', walkNetKey: 'w1' });
    const trimmed = trimKnownSceneData({ ...scene('k1'), ...net('w2') } as SceneVillage, {
      routesKey: 'k1',
      walkNetKey: 'w1',
    });
    expect(trimmed.routes).toEqual({ key: 'k1', list: null });
    expect(trimmed.walkNet).toEqual(net('w2').walkNet);
  });
});

import { describe, expect, it } from 'vitest';
import { keepSceneData, knownSceneData, lostSceneData, trimKnownSceneData } from '../scene-routes';
import type { SceneVillage } from '../village-view-scene-types';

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

  // plán cest ke stavbám, Úloha 13 – trasy domácností se nedoručují (building-paths.md, pravidlo 7)
  it('starý klíč tras se nehlásí ani nepřenáší – jen síť chůze', () => {
    const old = { routes: { key: 'k1', list: [] }, ...net('w1') } as unknown as SceneVillage;
    expect(knownSceneData(old)).toEqual({ walkNetKey: 'w1' });
    const trimmed = trimKnownSceneData(net('w1'), { walkNetKey: 'w1' });
    expect(Object.keys(trimmed)).toEqual(['walkNet']);
  });
});

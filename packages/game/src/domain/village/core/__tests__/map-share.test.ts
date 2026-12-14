import { describe, expect, it } from 'vitest';
import type { VillageState } from '../../types';
import { advanceVillage } from '../simulate';
import { VILLAGE_KEY_SCOPE, mapPart, withMapPart } from '../map-share';
import type { VillageKeyScope } from '../map-share';
import { at, found } from './simulate-fixtures';

describe('rozdělení stavu vsi', () => {
  const s = advanceVillage(found(at(503, 3, 1)), at(505, 9, 1), null);

  it('withMapPart(s, mapPart(s)) vrátí týž stav i pořadí klíčů', () => {
    const back = withMapPart(s, mapPart(s));
    expect(back).toEqual(s);
    expect(JSON.stringify(back)).toBe(JSON.stringify(s));
  });
  it('mapa nese sdílené klíče a podklíče, vlastní část ne', () => {
    const m = mapPart(s);
    expect(m.fields).toEqual(s.fields);
    expect(m.nextId).toBe(s.nextId);
    expect('people' in m).toBe(false);
    expect('storesKg' in m).toBe(false);
    expect(s.wildlife).toBeDefined();
    expect(m.wildlife).toBeDefined();
    expect('dogs' in (m.wildlife ?? {})).toBe(false);
  });
  it('withMapPart přepíše jen mapu – lidé a zásoby cíle zůstanou', () => {
    const other: VillageState = { ...s, people: [], storesKg: 1, fields: [] };
    const merged = withMapPart(other, mapPart(s));
    expect(merged.fields).toEqual(s.fields);
    expect(merged.people).toEqual([]);
    expect(merged.storesKg).toBe(1);
  });
  it('klíč mapy, který zdroj nemá, z cíle zmizí', () => {
    const source: Partial<VillageState> = { ...s };
    delete source.orchards;
    const merged = withMapPart({ ...s, orchards: [] }, mapPart(source as VillageState));
    expect('orchards' in merged).toBe(false);
  });
  it('dělený klíč: vlastní podklíče cíle zůstanou, mapové přijdou ze zdroje', () => {
    const src = { ...s, wildlife: { land: 'A', deer: 1, dogs: 2 } } as unknown as VillageState;
    const dst = {
      ...s,
      wildlife: { land: 'B', deer: 9, dogs: 7, hunt: 3 },
    } as unknown as VillageState;
    const merged = withMapPart(dst, mapPart(src));
    expect(JSON.stringify(merged.wildlife)).toBe('{"land":"A","deer":1,"dogs":7,"hunt":3}');
    expect(mapPart(src).wildlife).toEqual({ land: 'A', deer: 1 });
  });
  it('vstupy se nemění', () => {
    const before = JSON.stringify(s);
    const m = mapPart(s);
    const mBefore = JSON.stringify(m);
    withMapPart({ ...s, people: [] }, m);
    expect(JSON.stringify(s)).toBe(before);
    expect(JSON.stringify(m)).toBe(mBefore);
  });
  it('každý klíč stavu je zařazený', () => {
    // @ts-expect-error – chybí zařazení ostatních klíčů
    const partial: VillageKeyScope = { seed: 'own' };
    expect(partial).toBeDefined();
    for (const scope of Object.values(VILLAGE_KEY_SCOPE)) {
      expect(scope === 'map' || scope === 'own' || Array.isArray(scope.map)).toBe(true);
    }
    for (const key of Object.keys(s)) expect(key in VILLAGE_KEY_SCOPE, key).toBe(true);
  });
});

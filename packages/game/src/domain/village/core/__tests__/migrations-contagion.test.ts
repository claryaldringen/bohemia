import { describe, expect, it } from 'vitest';
import { generateLandscape, obstaclesOf, tileCenterWorld } from '../../../landscape';
import { deriveSeed } from '../../../landscape/random';
import { foundVillage } from '../actions';
import {
  migrateVillage,
  VILLAGE_MIGRATIONS,
  withContagion,
  type VillageMigrationContext,
} from '../migrations';
import { contagionMapAt, contagionSeed } from '../../disasters/contagion-waves';
import type { ContagionMap, VillageState } from '../../types';

// Seed nákaz vsi (plán 2026-12-04-plagues.md – Rozhodnutí plánu, bod 2): ves dostane kopii seedu
// nákaz světa s políčkem své mapy převodem při načtení – jednou, řídí se mapou; bez mapy nic.

const landscape = generateLandscape(42);
const obstacles = obstaclesOf(landscape);
const DAY = 400;
const MAP: ContagionMap = { seed: 123_456, x: 3, y: -2 };

function founded(): VillageState {
  const site = tileCenterWorld(landscape, landscape.villageSite.x, landscape.villageSite.y);
  return foundVillage({
    seed: 7,
    day: DAY,
    dwellingPosition: { x: site.x, z: site.z, rotation: 0 },
    obstacles,
  });
}

const loadWith = (contagion?: ContagionMap | null): VillageMigrationContext => ({
  obstacles,
  landscape,
  load: { today: DAY + 10, weatherSeed: null, contagion, landscape, obstacles },
});

describe('withContagion – kopie seedu nákaz a políčka mapy', () => {
  it('zapíše kopii jednou – podruhé vrátí týž objekt, vstup nemění', () => {
    const state = founded();
    const before = JSON.stringify(state);
    const once = withContagion(state, MAP);
    expect(once.contagion).toEqual(MAP);
    // kopie – ne sdílený objekt úložiště
    expect(once.contagion).not.toBe(MAP);
    expect(JSON.stringify(state)).toBe(before);
    expect(withContagion(once, { ...MAP })).toBe(once);
  });

  it('jiné políčko nebo jiný seed přepíše (ves se řídí mapou)', () => {
    const once = withContagion(founded(), MAP);
    expect(withContagion(once, { ...MAP, x: 4 }).contagion).toEqual({ ...MAP, x: 4 });
    expect(withContagion(once, { ...MAP, y: 5 }).contagion).toEqual({ ...MAP, y: 5 });
    expect(withContagion(once, { ...MAP, seed: 1 }).contagion).toEqual({ ...MAP, seed: 1 });
  });

  it('null (testy, kalibrace, odříznutý nováček, neznámé sídlo) nemění nic', () => {
    const state = founded();
    expect(withContagion(state, null)).toBe(state);
    const once = withContagion(state, MAP);
    expect(withContagion(once, null)).toBe(once);
  });
});

describe('převod `contagion` v seznamu převodů', () => {
  it('jen při načtení, za převodem kupců jen z karavan; za ním jen zavření tlačítkem, cesty ke stavbám, místa s cestou, cesty k polím, cesty ke kostelu, molu, lomu a mostu, trasy pryč, novinky jen ze zpráv, úseky z jediného bodu pryč, zajatci ve dvorci, zrušený postoj vsi, zprávy o moru, luky mužů rodu a zrušená značka vzdání', () => {
    const ids = VILLAGE_MIGRATIONS.map((m) => m.id);
    expect(ids.slice(-15, -1)).toEqual([
      'contagion',
      'button-closure',
      'building-paths',
      'village-places',
      'field-roads',
      'structure-roads',
      'walk-network',
      'tidings-from-discoveries',
      'point-roads',
      'prisoner-dwelling',
      'defense-stance-dropped',
      'plague-news-tidings',
      'archery-bows',
      'surrender-dropped',
    ]);
    expect(ids.indexOf('contagion')).toBeGreaterThan(ids.indexOf('merchant-caravans'));
    expect(VILLAGE_MIGRATIONS.at(-15)?.loadOnly).toBe(true);
  });

  it('načtení zapíše kopii, dopočet (bez načtení) ani načtení bez mapy ne', () => {
    const old = founded();
    expect(migrateVillage(old, loadWith(MAP)).contagion).toEqual(MAP);
    expect(migrateVillage(old, { obstacles, landscape }).contagion).toBeUndefined();
    expect(migrateVillage(old, loadWith(null))).not.toHaveProperty('contagion');
    expect(migrateVillage(old, loadWith())).not.toHaveProperty('contagion');
  });

  it('idempotentní – podruhé týž objekt; jiná mapa přepíše', () => {
    const once = migrateVillage(founded(), loadWith(MAP));
    expect(migrateVillage(once, loadWith(MAP))).toBe(once);
    expect(migrateVillage(once, { obstacles, landscape })).toBe(once);
    expect(migrateVillage(once, loadWith({ ...MAP, x: 9 })).contagion).toEqual({ ...MAP, x: 9 });
  });
});

describe('contagionMapAt – seed nákaz světa', () => {
  it('seed ze seedu světa (`deriveSeed(svět, contagion)`), stejný pro všechna políčka', () => {
    expect(contagionSeed(77)).toBe(deriveSeed(77, 'contagion'));
    expect(contagionMapAt(77, { x: 1, y: 2 })).toEqual({ seed: contagionSeed(77), x: 1, y: 2 });
    expect(contagionMapAt(77, { x: -5, y: 0 })?.seed).toBe(contagionSeed(77));
    expect(contagionSeed(78)).not.toBe(contagionSeed(77));
  });

  it('sídlo bez políčka světa (odříznutý nováček) nákazy nemá', () => {
    expect(contagionMapAt(77, null)).toBeNull();
  });
});

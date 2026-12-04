import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { discoveryYearsAt, type DiscoveryYears } from '../../../world/discoveries';
import { DISCOVERY_YEARS } from '../../../world/rules-discoveries';
import { dwellingYearReason } from '../../buildings/log-house';
import type { VillageState } from '../../types';
import {
  discoveriesDay,
  discoveryYearOf,
  foundedWithDiscoveries,
  knowsDiscovery,
  needsDiscoveries,
  NOT_YET_KNOWN,
  withDiscoveries,
} from '../discoveries';
import { generateLandscape, obstaclesOf, tileCenterWorld } from '../../../landscape';
import { foundVillage } from '../actions';
import { migrateVillage } from '../migrations';

const jan1 = (year: number): number => dayIndexOf({ year, month: 1, day: 1 });

/** Roky mapy: všechny novinky o `shift` let po prostředním roce. */
function mapYears(shift: number): DiscoveryYears {
  const years = { ...DISCOVERY_YEARS };
  for (const key of Object.keys(years) as (keyof DiscoveryYears)[]) years[key] += shift;
  return years;
}

/** Nejmenší ves pro převod – jen den, do kterého je spočítaná. */
function village(lastDay: number, discoveries?: VillageState['discoveries']): VillageState {
  return { lastDay, ...(discoveries ? { discoveries } : {}) } as VillageState;
}

describe('ves zná novinku (discoveries.md – Kdo novinku zná)', () => {
  it('bez údaje od prostředního roku, s údajem od roku své mapy', () => {
    expect(discoveryYearOf({}, 'vineyard')).toBe(850);
    expect(knowsDiscovery({}, 'vineyard', jan1(850) - 1)).toBe(false);
    expect(knowsDiscovery({}, 'vineyard', jan1(850))).toBe(true);
    const known = { discoveries: { vineyard: 861 } };
    expect(knowsDiscovery(known, 'vineyard', jan1(860))).toBe(false);
    expect(knowsDiscovery(known, 'vineyard', jan1(861))).toBe(true);
  });

  it('tlačítko se odemkne v roce, kdy ves novinku pozná (srub)', () => {
    const known = { discoveries: { logHouse: 817 } };
    expect(dwellingYearReason('srub', jan1(817) - 1, known)).toBe(NOT_YET_KNOWN);
    expect(dwellingYearReason('srub', jan1(817), known)).toBeNull();
  });

  it('chybí-li některá novinka, ves se ptá úložiště', () => {
    expect(needsDiscoveries({})).toBe(true);
    expect(needsDiscoveries({ discoveries: { vineyard: 850 } })).toBe(true);
    expect(needsDiscoveries({ discoveries: { ...DISCOVERY_YEARS } })).toBe(false);
  });
});

describe('převod a založení (discoveries.md – Převod uložených vsí)', () => {
  it('nová ves dostane roky své mapy beze změny', () => {
    const years = mapYears(30);
    const s = foundedWithDiscoveries(village(jan1(900)), years);
    expect(s.discoveries).toEqual(years);
    expect(foundedWithDiscoveries(village(0), null)).toEqual(village(0));
  });

  it('osadníci si znalost odnesou – dřívější rok z obou (stará ves, nová mapa)', () => {
    const years = mapYears(30);
    const parent = { ...village(jan1(900)), discoveries: { wattleHouse: 700, vineyard: 999 } };
    const s = foundedWithDiscoveries(parent, years);
    // stará ves znala dřív
    expect(s.discoveries?.wattleHouse).toBe(700);
    // nová mapa zná dřív
    expect(s.discoveries?.vineyard).toBe(years.vineyard);
    // co stará ves neznala, doplní mapa
    expect(s.discoveries?.mint).toBe(years.mint);
  });

  it('ves uložená před novinkami si ponechá novinky, jejichž pevný rok už prožila', () => {
    // ves spočítaná do roku 820, mapa pozná všechno o 30 let později
    const s = withDiscoveries(village(jan1(820) + 40), mapYears(30));
    expect(s.discoveries?.wattleHouse).toBe(750);
    expect(s.discoveries?.logHouse).toBe(800);
    expect(s.discoveries?.cribWall).toBe(790);
    // ještě neprožitý pevný rok – rok mapy
    expect(s.discoveries?.chamberWall).toBe(860);
    expect(s.discoveries?.vineyard).toBe(880);
    // mapa, která novinku zná dřív, platí i pro starou ves
    expect(withDiscoveries(village(jan1(820)), mapYears(-20)).discoveries?.logHouse).toBe(780);
  });

  it('jednou známou novinku ves neztratí – odříznutý nováček po umístění do světa', () => {
    const cut = withDiscoveries(village(jan1(600), {}), discoveryYearsAt(5, null));
    // umístění do světa: mapa daleko od vzniku – roky mapy jsou pozdější, ves si nechá dřívější
    const placed = withDiscoveries(cut, discoveryYearsAt(5, { x: 40, y: -40 }));
    expect(placed).toBe(cut);
    expect(placed.discoveries).toEqual(discoveryYearsAt(5, null));
  });

  it('převod při načtení jen s roky z úložiště, jednou a idempotentně', () => {
    const base = village(jan1(700) - 1);
    // bez roků (testy, kalibrace) týž stav
    expect(withDiscoveries(base, null)).toBe(base);
    const years = mapYears(5);
    const once = withDiscoveries(base, years);
    expect(once.discoveries).toEqual(years);
    expect(withDiscoveries(once, years)).toBe(once);
  });

  it('převod je v seznamu převodů načtení, dopočet ho přeskočí', () => {
    const landscape = generateLandscape(42);
    const obstacles = obstaclesOf(landscape);
    const site = tileCenterWorld(landscape, landscape.villageSite.x, landscape.villageSite.y);
    const state = foundVillage({
      seed: 7,
      day: 400,
      dwellingPosition: { x: site.x, z: site.z, rotation: 0 },
      obstacles,
    });
    const years = mapYears(5);
    const load = { today: 410, weatherSeed: null, landscape, obstacles, discoveries: years };
    expect(migrateVillage(state, { obstacles, landscape, load }).discoveries).toEqual(years);
    expect(migrateVillage(state, { obstacles, landscape }).discoveries).toBeUndefined();
  });
});

describe('kronika (discoveries.md – Rozhraní)', () => {
  it('1. 1. roku poznání zápis „Ves poznala …“, jindy a bez roků nic', () => {
    const state = { chronicle: [], discoveries: { vineyard: 861, mint: 861, logHouse: 800 } };
    const s = state as unknown as VillageState;
    discoveriesDay(s, jan1(861) + 1);
    discoveriesDay(s, jan1(860));
    expect(s.chronicle).toEqual([]);
    discoveriesDay(s, jan1(861));
    expect(s.chronicle).toEqual([
      { day: jan1(861), kind: 'discovery', discovery: 'vineyard' },
      { day: jan1(861), kind: 'discovery', discovery: 'mint' },
    ]);
    const plain = { chronicle: [] } as unknown as VillageState;
    discoveriesDay(plain, jan1(850));
    expect(plain.chronicle).toEqual([]);
  });
});

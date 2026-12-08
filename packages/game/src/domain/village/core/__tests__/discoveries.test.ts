import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { discoveryYearsAt, type DiscoveryYears } from '../../../world/discoveries';
import { DISCOVERIES, DISCOVERY_YEARS } from '../../../world/rules-discoveries';
import { tidingKey, type Tiding } from '../../../world/tidings';
import { dwellingYearReason } from '../../buildings/log-house';
import type { VillageState } from '../../types';
import {
  discoveriesDay,
  discoveryDayOf,
  discoveryYearOf,
  foundedWithDiscoveries,
  knowsDiscovery,
  needsDiscoveries,
  NOT_YET_KNOWN,
  tidingsFromDiscoveries,
  withDiscoveries,
} from '../discoveries';
import { hearTidings } from '../tidings';
import { generateLandscape, obstaclesOf, tileCenterWorld } from '../../../landscape';
import { foundVillage } from '../actions';
import { migrateVillage, type VillageMigrationContext } from '../migrations';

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

  it('ves ještě nepřevedená na zprávy se ptá úložiště, ves se zprávami ne', () => {
    expect(needsDiscoveries({})).toBe(true);
    expect(needsDiscoveries({ discoveries: { vineyard: 850 } })).toBe(true);
    // odříznutý nováček s roky ciziny – ptá se, zda už stojí ve světě (plán zpráv – Úloha 3)
    expect(needsDiscoveries({ discoveries: { ...DISCOVERY_YEARS } })).toBe(true);
    expect(needsDiscoveries({ tidings: [] })).toBe(false);
  });

  it('ves ve světě (se zprávami) zná novinku jen ze zprávy (news.md – Objevy z ciziny)', () => {
    expect(knowsDiscovery({ tidings: [] }, 'wattleHouse', jan1(1499))).toBe(false);
    const heard: Tiding = { fact: { kind: 'discovery', discovery: 'vineyard' }, since: 4000 };
    expect(discoveryDayOf({ tidings: [heard] }, 'vineyard')).toBe(4000);
    expect(knowsDiscovery({ tidings: [heard] }, 'mint', jan1(1499))).toBe(false);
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

describe('novinky jen s lidmi – převod na zprávy (news.md – Objevy z ciziny, bod 6)', () => {
  const discovery = (d: (typeof DISCOVERIES)[number]): Tiding['fact'] => ({
    kind: 'discovery',
    discovery: d,
  });

  it('ves s roky mapy zná, co prožila, od 1. 1. toho roku; budoucí roky zmizí', () => {
    const s = tidingsFromDiscoveries(village(jan1(800) + 100, { wattleHouse: 760, vineyard: 870 }));
    expect(s).not.toHaveProperty('discoveries');
    expect(discoveryDayOf(s, 'wattleHouse')).toBe(jan1(760));
    expect(knowsDiscovery(s, 'vineyard', jan1(1499))).toBe(false);
    // chybějící rok = prostřední rok (jako dosud) – roštová hradba 790 a srub 800 prožité
    expect(discoveryDayOf(s, 'cribWall')).toBe(jan1(790));
    expect(discoveryDayOf(s, 'logHouse')).toBe(jan1(800));
    expect(knowsDiscovery(s, 'chamberWall', jan1(1499))).toBe(false);
    // podruhé týž objekt
    expect(tidingsFromDiscoveries(s)).toBe(s);
  });

  it('ves bez roků i zpráv ve světě zná prostřední roky, které už prožila', () => {
    const s = tidingsFromDiscoveries(village(jan1(820) + 40));
    for (const d of DISCOVERIES) {
      if (DISCOVERY_YEARS[d] <= 820) expect(discoveryDayOf(s, d)).toBe(jan1(DISCOVERY_YEARS[d]));
      else expect(knowsDiscovery(s, d, jan1(1499))).toBe(false);
    }
    // v roce 500 neprožila nic – zprávy prázdné, ale převedená
    const young = tidingsFromDiscoveries(village(0));
    expect(young.tidings).toEqual([]);
    expect(knowsDiscovery(young, 'wattleHouse', jan1(1499))).toBe(false);
  });

  it('zprávy, které ves už slyšela, zůstanou – dřívější den z roku a ze zprávy', () => {
    const early: Tiding = { fact: discovery('vineyard'), since: jan1(852) + 90 };
    const late: Tiding = { fact: discovery('mint'), since: jan1(864) + 90 };
    const raid: Tiding = { fact: { kind: 'raid', cell: { x: 2, y: 1 }, day: 9 }, since: 10 };
    const s = tidingsFromDiscoveries({
      ...village(jan1(865), { vineyard: 860, mint: 862 }),
      tidings: [late, raid, early],
    });
    expect(discoveryDayOf(s, 'vineyard')).toBe(early.since);
    expect(discoveryDayOf(s, 'mint')).toBe(jan1(862));
    expect(s.tidings).toContainEqual(raid);
    // seřazené podle klíče
    const keys = s.tidings!.map((t) => tidingKey(t.fact));
    expect(keys).toEqual([...keys].sort());
  });

  it('pokročilá novinka s předchůdkyní – předchůdkyni zná nejpozději od téhož dne', () => {
    const s = tidingsFromDiscoveries(village(jan1(900), { logHouse: 780, wattleHouse: 790 }));
    expect(discoveryDayOf(s, 'logHouse')).toBe(jan1(780));
    expect(discoveryDayOf(s, 'wattleHouse')).toBe(jan1(780));
  });

  it('ves se zprávami a bez roků je převedená – týž objekt', () => {
    const done = { ...village(jan1(855)), tidings: [] } as VillageState;
    expect(tidingsFromDiscoveries(done)).toBe(done);
  });

  it('převedená ves zprávy neztratí, ani když všechny zastarají', () => {
    const s = { ...village(jan1(900)), chronicle: [], tidings: [] } as unknown as VillageState;
    hearTidings(
      s,
      [{ kind: 'raid', cell: { x: 1, y: 1 }, day: jan1(890) }],
      jan1(900),
      'merchants',
    );
    expect(s.tidings).toEqual([]);
  });

  it('převod při načtení: odříznutá ves dál roky ciziny, po umístění do světa zprávy', () => {
    const landscape = generateLandscape(42);
    const obstacles = obstaclesOf(landscape);
    const site = tileCenterWorld(landscape, landscape.villageSite.x, landscape.villageSite.y);
    const state = foundVillage({
      seed: 7,
      day: jan1(820),
      dwellingPosition: { x: site.x, z: site.z, rotation: 0 },
      obstacles,
    });
    const abroad = discoveryYearsAt(5, null);
    const load = (discoveries: DiscoveryYears | 'in-world'): VillageMigrationContext => ({
      obstacles,
      landscape,
      load: { today: jan1(820) + 10, weatherSeed: null, landscape, obstacles, discoveries },
    });
    // odříznutý nováček dostane roky ciziny při založení (`withFoundingKnowledge`)
    const cut = migrateVillage(foundedWithDiscoveries(state, abroad), load(abroad));
    expect(cut.discoveries).toEqual(abroad);
    expect(cut).not.toHaveProperty('tidings');
    const placed = migrateVillage(cut, load('in-world'));
    expect(placed).not.toHaveProperty('discoveries');
    for (const d of DISCOVERIES) {
      expect(knowsDiscovery(placed, d, jan1(1499))).toBe(abroad[d] <= 820);
    }
    // ves se zprávami převod nemění
    expect(migrateVillage(placed, load('in-world'))).toBe(placed);
    expect(migrateVillage(placed, load(abroad))).toBe(placed);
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

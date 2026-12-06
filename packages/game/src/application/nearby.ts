import {
  homeTravelStages,
  isVillageAsleep,
  type NearbyVillage,
  type VillageEvent,
  type VillageNearby,
  type VillageState,
} from '../domain/village';
import { villageGate } from '../domain/village/people/departure';
import type { Pos } from '../domain/war/march-grid';
import { routeMaps, routePatrols, type RoutePatrols } from '../domain/war/patrol-route';
import { sameCell, type GridCell } from '../domain/village/people/world-grid';
import { cellWeatherSeed } from '../domain/world/cell-weather';
import { cellDistance, ringCells } from '../domain/world/placement';
import { routeRiverSteps, type RouteFord } from '../domain/world/route-floods';
import {
  createSkeletonCache,
  riverPath,
  type RiverPath,
  type SkeletonCache,
} from '../domain/world/skeleton';
import { TRAVEL_MAP_MILLI_DAYS, villageCrossingMilliDays } from '../domain/world/travel-tempo';
import type { CaravanMapRow, CaravanRepository } from './caravans';
import { settlementLandscape } from './enter-game';
import type { PatrolRepository } from './patrols';
import {
  isIsolated,
  type LandscapeSource,
  type Settlement,
  type SettlementRepository,
} from './settlements';
import { settlementCell, stepToward } from './shipments';
import { caravanMapMilliDays } from './step-caravans';
import { pruneSettledMail } from './village-mail';
import type { VillageRecord, VillageRepository } from './villages';

// Okolí vsi (markets.md – Rozhodnutí plánu 3, bod 1): ves dostane v pevné dny kalendáře snímek vsí
// na 8 sousedních mapách událostí schránky `nearby`. Zapíše ji dopočet vsi (`updateVillage`) před
// dopočtem přes den obnovy – přes podport úložiště vsí `villages.nearby` (jako bariéra `holds`) –,
// takže den snímku nezávisí na tom, po jakých kouscích se ves dopočítá. Ves ho použije na začátku
// dne události (`applyNearby`) a rozhodnutí podle okolí zůstanou uvnitř dne.

/**
 * Technická mez, ne pravidlo – okolí je snímek, který se celý nahradí (Rozhodnutí 1): stav vsi
 * neroste a sousedé se nečtou každý den; mez určuje jen, jak rychle se ves dozví o nové vsi
 * za kopcem (proto ne v `rules*.ts`). Dny obnovy jsou dny kalendáře dělitelné touto mezí.
 */
export const NEARBY_REFRESH_DAYS = 30;

/**
 * Jak dlouho schránka drží použité snímky okolí a zprávy bez nákladu (`PRUNED_INBOX_KINDS`), než
 * je úklid smaže (`inbox.pruneUsed`) – technická mez, ne pravidlo (proto ne v `rules*.ts`).
 * Použitý snímek už nic nečte, ale jeho řádek
 * drží `ref` `nearby:<ves>:<den>` proti dalšímu zápisu téhož dne: dopočet se starším stavem vsi
 * (souběh webu a workeru) by ho po smazání zapsal znovu na nejbližší nespočtený den. Rok je daleko
 * za každou dávkou dopočtu; schránka tak drží nejvýš ~12 snímků na ves místo ~12 za každý herní rok.
 */
export const NEARBY_KEEP_DAYS = 365;

/** Dny obnovy okolí v `(afterDay, toDay]` – pevné dny kalendáře dělitelné `NEARBY_REFRESH_DAYS`. */
export function nearbyDays(afterDay: number, toDay: number): number[] {
  const days: number[] = [];
  const first = (Math.floor(afterDay / NEARBY_REFRESH_DAYS) + 1) * NEARBY_REFRESH_DAYS;
  for (let day = first; day <= toDay; day += NEARBY_REFRESH_DAYS) days.push(day);
  return days;
}

/**
 * Co potřebuje sken okolí a úklid schránky po něm: otisky vsí (jméno, spí-li ves; odesílatelé vyřízené
 * pošty), souhrny vsí (svobodní, ves na cestě; výpravy, které odesílatel ještě řeší) a sídla (poloha,
 * držitelé políček). `worldSeed` – seed světa pro řeky kostry k sousedům (`NearbyVillage.river`);
 * chybí (testy jádra) – okolí bez řek, výpravy jen po zemi.
 */
export interface NearbyDeps {
  villages: Pick<VillageRepository, 'stampsOf' | 'stampsOfVillages' | 'digestsOf'>;
  settlements: Pick<SettlementRepository, 'find' | 'holderAt' | 'listActive'>;
  worldSeed?: number;
}

/**
 * Řeka kostry z políčka `from` do `to`, které je `cells` políček mapy světa daleko (boats.md – Vozí
 * všechno, co vůz; `riverPath` po proudu nebo proti němu). Hledá se nejvýš 2 × `cells` kroků řeky –
 * technická mez, ne pravidlo: po delší řece by se člun vrátil později než pěšky (`boatTravelDays`
 * ≥ 1,8 dne na políčko tam a zpět proti 2 dnům na políčko vzdušnou čarou), výprava by jela po zemi.
 * Bez řeky null.
 */
export function riverBetween(
  worldSeed: number,
  from: GridCell,
  to: GridCell,
  cells: number,
  cache?: SkeletonCache,
): RiverPath | null {
  return riverPath(worldSeed, from, to, 2 * cells, cache);
}

/** Co potřebují brody cesty (`routeFloodFords`): sídla na mapách cesty a souhrny jejich vsí. */
export interface RouteFloodDeps {
  villages: Pick<VillageRepository, 'stampsOf' | 'digestsOf'>;
  settlements: Pick<SettlementRepository, 'holderAt' | 'listActive'>;
}

/**
 * Brody řek kostry na cestě výpravy nebo zásilky z `from` do `to` (plán mostů, mýta a karavan –
 * Úloha 18; Martin 4. 12. 2026 – „přes most projde“): mapy mezi domovem a cílem, kde trasa
 * přechází řeku (`routeRiverSteps`), s jejich počasím – políčko bez sídla `cellWeatherSeed`,
 * mapa sídla počasí jeho vsi (souhrn `weatherSeed`; sídlo bez vsi nebo bez počasí povodeň nemá,
 * jako mřížka pochodu). Mapa, kde některá ves sídla má stojící most přes řeku (`riverBridge`), brod
 * nemá. Čte jen sídla a souhrny map s řekou na cestě – sousední mapa nic.
 */
export async function routeFloodFords(
  deps: RouteFloodDeps,
  worldSeed: number,
  from: GridCell,
  to: GridCell,
  cache?: SkeletonCache,
): Promise<RouteFord[]> {
  const fords: RouteFord[] = [];
  for (const { step, cell } of routeRiverSteps(worldSeed, from, to, cache)) {
    const weatherSeed = await mapWeatherSeed(deps, worldSeed, cell);
    if (weatherSeed !== null) fords.push({ step, weatherSeed });
  }
  return fords;
}

/** Seed počasí mapy pro brod cesty; null – mapa bez povodně nebo s mostem přes řeku. */
async function mapWeatherSeed(
  deps: RouteFloodDeps,
  worldSeed: number,
  cell: GridCell,
): Promise<number | null> {
  const holder = await deps.settlements.holderAt(cell);
  const settlement =
    holder === null
      ? undefined
      : (await deps.settlements.listActive(holder)).find(
          (s) => s.worldCell !== null && sameCell(s.worldCell, cell),
        );
  if (!settlement) return cellWeatherSeed(worldSeed, cell);
  const stamps = await deps.villages.stampsOf([settlement.id]);
  const digests = (await deps.villages.digestsOf(stamps.map((s) => s.id))).map((d) => d.digest);
  if (digests.some((d) => d.riverBridge === true)) return null;
  return digests.find((d) => d.weatherSeed !== undefined)?.weatherSeed ?? null;
}

/**
 * Co potřebují přejezdy map cesty (`routeCrossings`): fakta map se sídly (`mapsOn` úložiště světa
 * karavan). Chybí (odříznutý rod, testy jádra) – každá mapa typická (`TRAVEL_MAP_MILLI_DAYS`).
 */
export interface RouteMapDeps {
  caravans?: Pick<CaravanRepository, 'mapsOn'>;
}

/** Cesta po mapách světa z `from` do `to` k vsi `targetVillageId` (chybí – jen k mapě). */
export interface RouteEnds {
  from: GridCell;
  to: GridCell;
  targetVillageId?: string;
}

/**
 * Mapy cesty za domovem v pořadí cesty – kroky jako `routeMaps` (nejdřív šikmo, pak rovně), ale
 * i mapy za hranicí světa (sídlo tam není – typické), aby jich bylo právě `cellDistance` jako úseků
 * výpravy (`marketTargetStages`).
 */
function mapsAfterHome(route: RouteEnds): GridCell[] {
  const maps: GridCell[] = [];
  let at = { x: route.from.x, y: route.from.y };
  while (at.x !== route.to.x || at.y !== route.to.y) {
    at = { x: at.x + Math.sign(route.to.x - at.x), y: at.y + Math.sign(route.to.y - at.y) };
    maps.push(at);
  }
  return maps;
}

/** Klíč mapy `x,y`. */
const mapKey = (cell: GridCell): string => `${cell.x},${cell.y}`;

/**
 * Přejezdy map víc cest jedním dotazem `mapsOn` (přehled trhu) – pro každou cestu jako
 * `routeCrossings`. Bez úložiště nebo bez map se na nic neptá.
 */
export async function crossingsOfRoutes(
  deps: RouteMapDeps,
  routes: readonly RouteEnds[],
): Promise<number[][]> {
  const mapsOf = routes.map(mapsAfterHome);
  const cells = new Map<string, GridCell>();
  for (const maps of mapsOf) for (const cell of maps) cells.set(mapKey(cell), cell);
  const rows =
    deps.caravans && cells.size > 0 ? await deps.caravans.mapsOn([...cells.values()]) : [];
  const rowsOn = new Map<string, CaravanMapRow[]>();
  for (const row of rows)
    rowsOn.set(mapKey(row.cell), [...(rowsOn.get(mapKey(row.cell)) ?? []), row]);
  return routes.map((route, r) => {
    const maps = mapsOf[r]!;
    return maps.map((cell, i) => {
      const onMap = rowsOn.get(mapKey(cell)) ?? [];
      if (i === maps.length - 1 && route.targetVillageId !== undefined) {
        // k cíli jde výprava po stezce cílové vsi – spí-li nebo je bez faktů, typická mapa
        const target = onMap
          .flatMap((row) => row.villages)
          .find((v) => v.id === route.targetVillageId);
        return target && !target.asleep
          ? villageCrossingMilliDays(target.caravanFacts)
          : TRAVEL_MAP_MILLI_DAYS;
      }
      return onMap.length === 0
        ? TRAVEL_MAP_MILLI_DAYS
        : Math.min(...onMap.map(caravanMapMilliDays));
    });
  });
}

/**
 * Přejezdy map cesty za domovem v tisícinách dne (travel.md – Pravidla 1; plán
 * 2026-12-05-travel-tempo – Návrh Clauda 2): `cellDistance(from, to)` map, prvek `i` = mapa
 * `routeMaps(from, to)[i + 1]`. Cílová mapa podle faktů cílové vsi (spí-li nebo je bez faktů –
 * typická), ostatní nejrychlejší živá ves se stezkou (`caravanMapMilliDays`), mapa bez sídla nebo
 * bez úložiště (`deps.caravans`) typická (`TRAVEL_MAP_MILLI_DAYS`). Jeden dotaz `mapsOn`.
 */
export async function routeCrossings(deps: RouteMapDeps, route: RouteEnds): Promise<number[]> {
  return (await crossingsOfRoutes(deps, [route]))[0]!;
}

/**
 * Úseky cesty od domovské vsi (`homeTravelStages`): domovská mapa ze stezky vsi `home`, další mapy
 * z `routeCrossings`.
 */
export async function routeStages(
  deps: RouteMapDeps,
  route: RouteEnds & { home: Pick<VillageState, 'trails' | 'roads'> },
): Promise<number[]> {
  return homeTravelStages(route.home, await routeCrossings(deps, route));
}

/**
 * Co potřebují hlídky na cestě (`routePatrolsOf`): registr hlídek (chybí – testy jádra, cesta bez
 * hlídek) a krajiny sídel pro branky dvorců (chybí – generovaná krajina).
 */
export interface RoutePatrolDeps {
  patrols?: Pick<PatrolRepository, 'onCells'>;
  landscapes?: LandscapeSource;
}

/**
 * Hlídky na cestě výpravy bez chůze (trh, zásilka – docs/design/patrols.md, Rozhodnutí plánu 7)
 * vsi `travellerVillageId` z `from` do `to` tam i zpět, jak stojí v registru teď: body na mapách
 * cesty (`routeMaps` – jeden dotaz `onCells`) a výroky (`routePatrols`). Branku dvorce konce cesty
 * (`gateOf`) zjistí, jen stojí-li na jeho mapě hlídka. Bez registru nebo bez potkané hlídky
 * undefined – výprava jede jako dřív.
 */
export async function routePatrolsOf(
  deps: RoutePatrolDeps,
  route: { from: GridCell; to: GridCell; travellerVillageId: string },
  gateOf: (end: 'from' | 'to') => Promise<Pos>,
): Promise<RoutePatrols | undefined> {
  if (!deps.patrols) return undefined;
  const maps = routeMaps(route.from, route.to);
  const points = await deps.patrols.onCells(maps);
  if (points.length === 0) return undefined;
  const gate = async (end: 'from' | 'to'): Promise<Pos | null> =>
    points.some((p) => sameCell(p.cell, route[end])) ? gateOf(end) : null;
  const met = routePatrols(
    points,
    maps,
    { from: await gate('from'), to: await gate('to') },
    route.travellerVillageId,
  );
  return met.length > 0 ? { lastMap: maps.length - 1, met } : undefined;
}

/**
 * Branka dvorce vsi `village` (`villageGate`) v krajině jejího sídla – konec cesty výpravy u hlídek;
 * sídlo neznámé – střed mapy.
 */
export async function villageGateOf(
  deps: RoutePatrolDeps & { settlements: Pick<SettlementRepository, 'find'> },
  village: Pick<VillageRecord, 'state' | 'settlementId'>,
): Promise<Pos> {
  const settlement = await deps.settlements.find(village.settlementId);
  if (!settlement) return { x: 0, z: 0 };
  return villageGate(village.state, settlementLandscape(settlement, deps.landscapes));
}

/** Pořadí id vsí podle kódů znaků – nezávisí na jazyku prostředí (na rozdíl od `localeCompare`). */
function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Vsi na 8 sousedních mapách vsi `home` (i vsi téhož hráče), jak jsou v okamžiku dotazu – bez
 * načtení stavů (řeka kostry k nim – `river`, `riverBetween` – jen se seedem světa): sídla na prstenci 1 (`holderAt`, `listActive` – archivované sídlo ani sídlo
 * s čekajícím převodem mezi nimi není), jejich otisky (`stampsOf` – jméno; spící ves chybí)
 * a souhrny (`digestsOf` – svobodní `singles`, markets.md – Rozhodnutí plánu 3, bod 11; souhrn bez
 * nich nebo ves bez souhrnu současné verze = nikdo). Ves na cestě (`travelling` v souhrnu – lidé jdou
 * na novou mapu a ves dny cesty nesimuluje) chybí; ves bez souhrnu současné verze se bere, jako by na
 * cestě nebyla (uvázlou výpravu vrátí krok 3 pošty). Přejezd mapy (`crossing`) z faktů souhrnu
 * (`caravanFacts`; bez nich typická mapa). `cells` a `firstStep` jako přehled trhu a výprava;
 * řazeno podle `cells`, pak `villageId`. Odříznutý rod (newcomers.md – místní mřížka není mapa
 * světa) a archivované sídlo – prázdné.
 */
export async function nearbyVillages(
  deps: NearbyDeps,
  home: VillageRecord,
): Promise<NearbyVillage[]> {
  const settlement = await deps.settlements.find(home.settlementId);
  if (!settlement || isIsolated(settlement)) return [];
  const center = settlementCell(settlement);
  // sídla na prstenci mají políčko mapy světa – odříznuté sídlo (jen místní mřížka) mezi nimi
  // nebývá, kontrola přes odříznutí (`crossesIsolation`) tu proto není potřeba
  const cellOf = new Map<string, GridCell>();
  const activeOf = new Map<string, Settlement[]>();
  for (const cell of ringCells(center, 1)) {
    const holder = await deps.settlements.holderAt(cell);
    if (holder === null) continue;
    let active = activeOf.get(holder);
    if (!active) {
      active = await deps.settlements.listActive(holder);
      activeOf.set(holder, active);
    }
    for (const s of active) {
      if (s.worldCell && sameCell(s.worldCell, cell)) cellOf.set(s.id, cell);
    }
  }
  if (cellOf.size === 0) return [];
  const stamps = (await deps.villages.stampsOf([...cellOf.keys()])).filter(
    (stamp) => cellOf.has(stamp.settlementId) && !stamp.asleep,
  );
  if (stamps.length === 0) return [];
  const digestOf = new Map(
    (await deps.villages.digestsOf(stamps.map((stamp) => stamp.id))).map((d) => [d.id, d.digest]),
  );
  const villages: NearbyVillage[] = [];
  const skeleton = deps.worldSeed === undefined ? null : createSkeletonCache(deps.worldSeed);
  for (const stamp of stamps) {
    const digest = digestOf.get(stamp.id);
    // lidé vsi jsou na cestě na novou mapu – ves dny cesty nesimuluje, výprava ani nevěsta by u ní
    // uvázly (vesničané, správce, kovář a sňatky berou vsi jen z okolí)
    if (digest?.travelling === true) continue;
    const cell = cellOf.get(stamp.settlementId)!;
    const singles = digest?.singles;
    const cells = cellDistance(center, cell);
    const river = skeleton ? riverBetween(skeleton.worldSeed, center, cell, cells, skeleton) : null;
    villages.push({
      villageId: stamp.id,
      name: stamp.name,
      cells,
      firstStep: stepToward(center, cell),
      // přejezd mapy souseda z jeho souhrnu – bez souhrnu nebo stezky typická mapa
      crossing: villageCrossingMilliDays(digest?.caravanFacts ?? null),
      ...(singles && singles.length > 0 ? { singles: structuredClone(singles) } : {}),
      ...(river ? { river } : {}),
    });
  }
  return villages.sort((a, b) => a.cells - b.cells || compareIds(a.villageId, b.villageId));
}

/**
 * Port: okolí vsi v pevné dny – volitelný podport úložiště vsí (`VillageRepository.nearby`), jako
 * bariéra `holds`. Úložiště v DB ho má vždy (`nearbyRefresh`); chybí (testy jádra, kalibrace) –
 * dopočet okolí nezapisuje a ves simuluje jako dřív (zlaté otisky).
 */
export interface NearbyRefresh {
  /**
   * Před dopočtem vsi `home` přes dny `(afterDay, toDay]`: na každý den obnovy (`nearbyDays`), na
   * který ve schránce (`pending` – události těchto dnů) ještě událost `nearby` není, zapíše snímek
   * okolí (`nearbyVillages` – v okamžiku zápisu) s `ref` `nearby:<ves>:<den>`. Čekající událost je
   * čerstvé okolí – sken se neopakuje. Spící ves nic. Po zápisu uklidí schránku: použité snímky starší
   * než `NEARBY_KEEP_DAYS` (`inbox.pruneUsed` – dny ≤ `afterDay − NEARBY_KEEP_DAYS`) a vyřízenou poštu
   * výprav (`pruneSettledMail` s dnem `afterDay`); chyba úklidu jde jen do logu. true = něco se zapsalo
   * (zápis zvedl verzi vsi).
   */
  post(
    home: VillageRecord,
    afterDay: number,
    toDay: number,
    pending: readonly VillageEvent[],
  ): Promise<boolean>;
}

/** Podport `villages.nearby` nad úložištěm vsí (schránka, otisky, souhrny) a sídel. */
export function nearbyRefresh(
  deps: NearbyDeps & { villages: Pick<VillageRepository, 'inbox'> },
): NearbyRefresh {
  return {
    async post(home, afterDay, toDay, pending): Promise<boolean> {
      if (isVillageAsleep(home.state)) return false;
      const due = nearbyDays(afterDay, toDay).filter(
        (day) => !pending.some((e) => e.day === day && e.body.kind === 'nearby'),
      );
      if (due.length === 0) return false;
      const villages = await nearbyVillages(deps, home);
      let posted = false;
      for (const day of due) {
        const nearby: VillageNearby = {
          day,
          self: { villageId: home.id, name: home.name },
          villages,
        };
        const event = await deps.villages.inbox.post({
          villageId: home.id,
          day,
          ref: `nearby:${home.id}:${day}`,
          body: { kind: 'nearby', nearby },
        });
        if (event !== null) posted = true;
      }
      // úklid: ~1× za dobu obnovy – jen když přibyl snímek; je to jen údržba – chyba se zapíše do
      // logu a dopočet vsi nezastaví (příští snímek uklidí i tyto)
      if (posted) {
        try {
          await deps.villages.inbox.pruneUsed(home.id, afterDay - NEARBY_KEEP_DAYS);
          await pruneSettledMail(deps, home.id, afterDay);
        } catch (error) {
          console.error(`Ves ${home.id}: úklid schránky selhal.`, error);
        }
      }
      return posted;
    },
  };
}

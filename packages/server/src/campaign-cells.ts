import {
  cellWeatherSeed,
  createSkeletonCache,
  CURRENT_LAYER_VERSIONS,
  emptyCellLandscape,
  obstaclesOf,
  rememberObstacles,
  SEAT_CELL,
  settlementLandscape,
  trailEntriesOf,
  trailExitsOf,
  type CampaignMap,
  type GridCell,
  type JourneyCells,
  type Landscape,
  type LandscapeSource,
  type ObstacleLayer,
  type Settlement,
  type SettlementRepository,
  type TrailEntry,
  type TrailExit,
  type TrailExitSource,
  type VillageRepository,
} from '@bohemia/game';
import { LruCache } from './landscape-cache';
import type { LandscapeDisk } from './landscape-disk';

/** Kolik krajin prázdných políček držet pro tažení (krajina s vrstvou překážek ≈ 2 MB). */
export const CAMPAIGN_CELL_CACHE_SIZE = 16;
/**
 * Strop paměti prázdných map, ať je skupin kolik chce (≈ 2 MB na mapu s vrstvou překážek a k tomu
 * mřížky pochodu, které žijí s mapou) – nad ním se mapy střídají a načítají znovu (z disku
 * v milisekundách, bez disku vygenerují). Worker: `WORKER_CAMPAIGN_MAPS`.
 */
export const CAMPAIGN_CELL_CACHE_MAX = 64;

/**
 * Mapy políček pro tažení a výjezdy (i mapa vsi výpravy místní mřížky rodu – `villageMapOf`)
 * s velikostí mezipaměti prázdných map podle potřeby kola.
 */
export interface WorkerCampaignCells extends JourneyCells {
  /**
   * Kolo workeru bude číst `cells` map (`cellsInNeed` – políčka z paměti tažení i výjezdů): LRU
   * prázdných map pojme všechny a k tomu `CAMPAIGN_CELL_CACHE_SIZE` nových (nejméně tolik), takže
   * se krajina mapy, na které skupina stojí, mezi koly negeneruje znovu (≈ 250–350 ms za mapu), ať
   * je skupin kolik chce – nejvýš však `maxCapacity` (strop paměti). Po ústupu potřeby se LRU
   * zmenší zpět. Vrátí velikost LRU – menší než `cells` = mapy se mezi koly střídají.
   */
  reserve(cells: number): number;
}

/** Sousedních políček mapy (8 směrů) – výstupy stezek se čtou ze všech. */
const NEIGHBOURS = 8;

/**
 * Mapy políček světa pro tažení (war.md – Pohyb – mapu po mapě): políčko se sídlem má krajinu
 * z uloženého seedu a výřezu (sdílená mezipaměť krajin) a jeho vsi; prázdné políčko krajinu z
 * `cellLandscapeSeed` a výřezu kostry světa – generuje se jednou a drží v LRU (generování je
 * drahé), kostra má vlastní mezipaměť pro seed světa. Velikost LRU nastaví worker před kolem
 * (`reserve`); držitele a vsi políčka čte `mapOf` dál každé kolo.
 *
 * Vstupy zemských stezek sousedních vsí (`trailEntries` – trade.md, Pokračování na sousední mapě;
 * plán 2026-11-16-dense-forest – Rozhodnutí 13) se čtou při každém `mapOf` ze souhrnů vsí na
 * 8 sousedních políčkách (`trailExits` – jeden dotaz), LRU drží dál jen krajinu a překážky. Ves,
 * jejíž souhrn výstupy nenese (uložený dřív), se načte celá (`find` + `trailExitsOf`) jednou na
 * verzi – výstupy v paměti podle `id@verze`. Bez zdroje výstupů žádné vstupy.
 *
 * Mapa vsi v místní mřížce rodu (`villageMapOf` – lov odříznutého nováčka, hunting.md): sídlo se
 * hledá podle vsi (otisk vsi → sídlo), nikdy podle políčka – místní políčko se stejnými čísly jako
 * políčko světa by dalo cizí mapu. Krajina z uloženého seedu sídla (sdílená mezipaměť krajin), vsi
 * sídla, bez vstupů stezek (místní mřížka sousedy ve světě nemá).
 */
export function createCampaignCells(deps: {
  settlements: Pick<SettlementRepository, 'holderAt' | 'listActive' | 'find' | 'coSettlementsOf'>;
  /**
   * Otisky – id vsí sídla bez načtení jejich stavu (`stampsOf`), sídlo vsi (`stampsOfVillages`);
   * celá ves jen pro výstupy bez souhrnu.
   */
  villages: Pick<VillageRepository, 'stampsOf' | 'stampsOfVillages' | 'find'>;
  landscapes: LandscapeSource;
  worldSeed: number;
  capacity?: number;
  /** Strop velikosti LRU prázdných map při `reserve` (výchozí `CAMPAIGN_CELL_CACHE_MAX`). */
  maxCapacity?: number;
  /** Výstupy stezek vsí sousedních políček ze souhrnů (`createTrailExitSource`). */
  trailExits?: TrailExitSource;
  /** Trvalá mezipaměť krajin na disku – prázdná mapa, která z LRU vypadla, se z ní načte. */
  disk?: LandscapeDisk | null;
}): WorkerCampaignCells {
  const base = deps.capacity ?? CAMPAIGN_CELL_CACHE_SIZE;
  const max = Math.max(base, deps.maxCapacity ?? CAMPAIGN_CELL_CACHE_MAX);
  const disk = deps.disk ?? null;
  const empty = new LruCache<string, CampaignMap>(base);
  const skeleton = createSkeletonCache(deps.worldSeed);
  // výstupy vsí načtených celé (souhrn bez `trailExits`) podle `id@verze`
  const loaded = new LruCache<string, TrailExit[]>(base);

  /** Vstupy stezek sousedních vsí na mapu políčka – čtené pokaždé (stezku mohli mezitím dostavět). */
  async function entriesOf(source: TrailExitSource, cell: GridCell): Promise<TrailEntry[]> {
    const neighbours: { cell: GridCell; exits: readonly TrailExit[] }[] = [];
    for (const n of await source.trailExitsAround(cell)) {
      let exits = n.exits;
      if (exits === null) {
        const key = `${n.villageId}@${n.version}`;
        exits = loaded.get(key) ?? null;
        if (exits === null) {
          const record = await deps.villages.find(n.villageId);
          exits = record ? trailExitsOf(record.state) : [];
          loaded.set(key, exits);
        }
      }
      neighbours.push({ cell: n.cell, exits });
    }
    return trailEntriesOf(cell, neighbours);
  }

  /**
   * Mapa sídla – krajina z uloženého seedu a vsi sídla, bez vstupů stezek. Sídlo s odkazem
   * (`mapSettlementId` – druhá ves na jedné mapě, plán Dobytí vsi, fáze 2) vezme mapu sídla mapy:
   * krajinu a `villageIds` obou vsí, host první, druhá ves v pořadí založení.
   */
  async function settlementMap(settlement: Settlement): Promise<CampaignMap> {
    let host = settlement;
    if (settlement.mapSettlementId != null) {
      const found = await deps.settlements.find(settlement.mapSettlementId);
      if (!found) {
        throw new Error(
          `Sídlo mapy ${settlement.mapSettlementId} není aktivní – mapu nelze načíst.`,
        );
      }
      host = found;
    }
    const landscape = settlementLandscape(host, deps.landscapes);
    const co = await deps.settlements.coSettlementsOf(host.id);
    const order = [host.id, ...co.map((c) => c.id)];
    const stamps = await deps.villages.stampsOf(order);
    // vsi seřazené podle sídel (host první); uvnitř sídla zůstává pořadí otisků
    const villageIds = order.flatMap((id) =>
      stamps.filter((v) => v.settlementId === id).map((v) => v.id),
    );
    return {
      landscape,
      obstacles: obstaclesOf(landscape),
      villageIds,
      trailEntries: [],
    };
  }

  /** Mapa políčka bez vstupů stezek (prázdné políčko z LRU). */
  async function landOf(cell: GridCell): Promise<CampaignMap> {
    const same = (c: { x: number; y: number }): boolean => c.x === cell.x && c.y === cell.y;
    // držitel jen tohoto políčka (index políčka) – worker se ptá každé kolo na každou mapu
    // tažení a výjezdů, čtení všech sídel světa by rostlo s jeho velikostí
    const holder = await deps.settlements.holderAt(cell);
    if (holder !== null) {
      const settlement = (await deps.settlements.listActive(holder)).find((s) =>
        same(s.worldCell ?? SEAT_CELL),
      );
      if (settlement) return settlementMap(settlement);
    }
    const key = `${cell.x},${cell.y}`;
    const cached = empty.get(key);
    if (cached) return cached;
    const { landscape, obstacles } = emptyCell(cell);
    // povodeň prázdné mapy (zavřené brody pochodu – plán mostů, Úloha 17) ze seedu světa a políčka;
    // mapa sídla bere počasí své vsi (`mapFordsClosed`)
    const map: CampaignMap = {
      landscape,
      obstacles,
      villageIds: [],
      trailEntries: [],
      weatherSeed: cellWeatherSeed(deps.worldSeed, cell),
    };
    empty.set(key, map);
    return map;
  }

  /**
   * Krajina prázdného políčka s vrstvou překážek – z disku, jinak vygenerovat a uložit (klíč:
   * seed světa, políčko a verze vrstev; kód generátoru hlídá otisk podsložky disku).
   */
  function emptyCell(cell: GridCell): { landscape: Landscape; obstacles: ObstacleLayer } {
    const { terrain, vegetation, fertility, obstacles = 1 } = CURRENT_LAYER_VERSIONS;
    const key = `cell|${deps.worldSeed}|${cell.x},${cell.y}|${terrain}.${vegetation}.${fertility}.${obstacles}`;
    const stored = disk?.load(key) ?? null;
    if (stored !== null && stored.obstacles !== null) {
      rememberObstacles(stored.landscape, stored.obstacles);
      return { landscape: stored.landscape, obstacles: stored.obstacles };
    }
    const fresh = emptyCellLandscape(deps.worldSeed, cell, CURRENT_LAYER_VERSIONS, skeleton);
    disk?.save(key, { landscape: fresh.landscape, obstacles: fresh.obstacles });
    return fresh;
  }

  return {
    reserve(cells) {
      // krajina prázdného políčka je čistá funkce seedu světa a políčka – víc místa výsledek nemění,
      // méně jen zpomalí kolo (mapa se načte znovu); strop drží paměť workeru
      const size = Math.min(max, Math.max(base, cells + base));
      empty.resize(size);
      // výstupy vsí bez souhrnu: každá mapa má až 8 sousedů – s menší pamětí by se souhrny bez
      // výstupů (vsi uložené dřív) dočítaly celé každé kolo
      loaded.resize(Math.min(NEIGHBOURS * max, Math.max(base, NEIGHBOURS * cells + base)));
      return size;
    },
    async mapOf(cell) {
      const map = await landOf(cell);
      if (!deps.trailExits) return map;
      return { ...map, trailEntries: await entriesOf(deps.trailExits, cell) };
    },
    async villageMapOf(villageId) {
      const [stamp] = await deps.villages.stampsOfVillages([villageId]);
      if (!stamp) throw new Error(`Ves ${villageId} neexistuje – mapu vsi nelze načíst.`);
      const settlement = await deps.settlements.find(stamp.settlementId);
      if (!settlement) {
        throw new Error(`Sídlo vsi ${villageId} není aktivní – mapu vsi nelze načíst.`);
      }
      return settlementMap(settlement);
    },
  };
}

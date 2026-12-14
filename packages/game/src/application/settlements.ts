import type { Landscape, LayerVersions, PremiumType, SkeletonSlice } from '../domain/landscape';
import type { OccupiedCell } from '../domain/world';

/** Políčko mřížky světa – sloupec x a řádek y (war.md – Svět, sousední mapy). */
export interface WorldCell {
  x: number;
  y: number;
}

/**
 * Sídlo (aglomerace) hráče – mapa s vlastní krajinou ze seedu. Na jedné mapě může stát víc vsí
 * hráče (migration.md – Víc vsí jednoho hráče).
 */
export interface Settlement {
  id: string;
  ownerId: string;
  /** Sídelní sídlo hráče – první sídlo, kde hráč začíná. */
  isSeat: boolean;
  landscapeSeed: number;
  layerVersions: LayerVersions;
  /**
   * Poloha mapy v mřížce světa (odchod na novou mapu vedle staré – migration.md, fáze 4);
   * sídelní sídla z doby před mřížkou ji nemají (null).
   */
  worldCell: WorldCell | null;
  /**
   * Poloha v místní mřížce odříznutého rodu (newcomers.md – Odříznutá krajina): sídelní (0, 0),
   * vsi synů vedle. Odříznuté sídlo nemá `worldCell`; umístění na mapu světa místní polohu smaže.
   * Chybí nebo null – sídlo není odříznuté.
   */
  localCell?: WorldCell | null;
  /**
   * Prémiový typ krajiny (premium-landscapes.md – Kdo dostane jakou krajinu): má ho jen sídelní
   * sídlo lidského hráče založené při vstupu do hry; chybí nebo null – průměrná krajina (vsi synů,
   * nové mapy, sídla z doby před prémiovými krajinami). Krajina se generuje s ním.
   */
  premiumType?: PremiumType | null;
  /**
   * Výřez kostry světa, ze kterého mapa vznikla (world-skeleton.md – Uložení): krajina se generuje
   * z uloženého výřezu, ne z políčka – nezmění ji přesun odříznutého shluku ani úprava kostry.
   * Chybí nebo null – suchá mapa (i odříznutá sídla a sídla z doby před kostrou). Ves syna ho má jen
   * se stezkou, bez řeky (world.md – Ves syna na suché mapě nebo na stezce).
   */
  skeleton?: SkeletonSlice | null;
  /**
   * Druhé sídlo na téže mapě (dobytí vsi – village-conquest.md): id sídla mapy (hostitele).
   * Chybí nebo null = sídlo mapy. Druhé sídlo má krajinu, mřížku a prémiový typ sídla mapy.
   */
  mapSettlementId?: string | null;
  createdAt: Date;
}

/** Druhé sídlo na mapě `mapSettlementId` pro nového držitele `ownerId`. */
export interface NewCoSettlement {
  ownerId: string;
  mapSettlementId: string;
}

/**
 * Nové sídlo – seed přijatého pokusu, verze vrstev, poloha, prémiový typ (jen sídelní) a výřez
 * kostry (s verzí vrstvy `skeleton`).
 */
export type NewSettlement = {
  ownerId: string;
  landscapeSeed: number;
  layerVersions: LayerVersions;
  /** Prémiový typ krajiny; chybí nebo null = průměrná krajina. */
  premiumType?: PremiumType | null;
  /** Výřez kostry mapy; chybí nebo null = suchá mapa. */
  skeleton?: SkeletonSlice | null;
} & SettlementPlace;

/**
 * Kde nové sídlo leží: na políčku mapy světa, nebo (odříznutý nováček) v místní mřížce rodu.
 */
export type SettlementPlace = { worldCell: WorldCell } | { localCell: WorldCell };

/** Odříznuté sídlo – leží jen v místní mřížce rodu, mimo mapu světa. */
export function isIsolated(settlement: Settlement): boolean {
  return settlement.worldCell === null && (settlement.localCell ?? null) !== null;
}

/**
 * Port: úložiště sídel. Sídla hráče jsou aktivní, dokud je restart hry neodloží do archivu
 * (population.md – Hlad a vymření); archivovaná sídla repozitář nevrací.
 */
export interface SettlementRepository {
  findSeat(ownerId: string): Promise<Settlement | null>;
  /** Aktivní sídlo podle id (zásilky a další akce mezi hráči); archivované nebo neznámé null. */
  find(settlementId: string): Promise<Settlement | null>;
  /** Aktivní sídla hráče – sídelní první, pak podle založení. */
  listActive(ownerId: string): Promise<Settlement[]>;
  /**
   * Držitelé s aspoň dvěma aktivními sídly bez čekajícího převodu (sídla jako `listActive`) –
   * jedno sídlo = jedna ves; seřazení podle id (krok světa jídla domény, hillfort.md).
   */
  ownersWithManyActive(): Promise<string[]>;
  /**
   * Odloží sídlo do archivu (restart hry): přestane být aktivní i sídelní, data zůstanou.
   * True, když ho archivovalo tohle volání; už archivované nebo neznámé → false.
   */
  archive(settlementId: string): Promise<boolean>;
  /**
   * Atomicky založí sídelní sídlo hráče na políčku `worldCell` (nebo odříznuté v místní mřížce);
   * když už hráč sídelní sídlo má, vrátí ho beze změny. Políčko obsazené mapou jiného hráče → null
   * (nováček zkusí jiné).
   */
  createSeat(input: NewSettlement): Promise<Settlement | null>;
  /**
   * Založí další (nesídelní) sídlo hráče – novou mapu na políčku mřížky světa (odchod na novou
   * mapu, migration.md). Mřížka je společná všem hráčům: políčko je nejvýš jedno aktivní
   * sídlo kohokoli – obsazené → null. Odříznutý rod zakládá v místní mřížce (`localCell`), tam je
   * políčko nejvýš jedno aktivní sídlo hráče.
   */
  create(input: NewSettlement): Promise<Settlement | null>;
  /** Aktivní mapy všech hráčů s polohou v mřížce světa – vstup umístění nového hráče. */
  occupiedCells(): Promise<OccupiedCell[]>;
  /**
   * Držitel (hráč) aktivní mapy na políčku mřížky světa `cell` (jen sídlo mapy, ne druhé sídlo
   * na ní – to je `coSettlementsOf`); prázdné políčko null. Jedno
   * políčko – na rozdíl od `occupiedCells` nečte celý svět (výjezdy a válka – `houseAtWarOn`).
   */
  holderAt(cell: WorldCell): Promise<string | null>;
  /**
   * Druhé sídlo na téže mapě: kopie `landscape_seed`, `layer_versions`, `skeleton`, `weather_seed`,
   * `grid_*` a `local_*` sídla mapy; `premium_type` zůstane null, ale `Settlement.premiumType`
   * dostane typ sídla mapy (krajina je táž). Null = mapa už druhou ves má, nebo sídlo mapy není
   * aktivní (nebo samo je druhé sídlo).
   */
  createCoSettlement(input: NewCoSettlement): Promise<Settlement | null>;
  /** Aktivní druhá sídla sídla mapy `mapSettlementId` – v pořadí založení. */
  coSettlementsOf(mapSettlementId: string): Promise<Settlement[]>;
  /**
   * Dá sídlu bez polohy políčko mřížky (sídelní sídlo z doby před mřížkou – (0, 0)); sídlo,
   * které polohu už má, nemění. Vrátí sídlo s polohou, neznámé nebo archivované null.
   */
  assignWorldCell(settlementId: string, cell: WorldCell): Promise<Settlement | null>;
  /**
   * 1. krok převodu držitele (odúmrť – vassalage.md): pod zámkem **starého** držitele `fromOwnerId`
   * sídlo dostane čekajícího držitele `toOwnerId` – od té chvíle ho nemá nikdo (`listActive` ho
   * nevrátí starému ani novému, worker ho počítá až u nového). Podmíněně: jen když sídlo drží
   * `fromOwnerId` a nic nečeká; true při změně.
   */
  transferHolder(settlementId: string, fromOwnerId: string, toOwnerId: string): Promise<boolean>;
  /**
   * 2. krok převodu: pod zámkem **nového** držitele převezme všechna sídla, která na něj čekají
   * (`owner_id` = on, sídelní nejsou). Idempotentní; vrací převzatá sídla.
   */
  acceptTransfers(ownerId: string): Promise<Settlement[]>;
  /**
   * Kolik hráčů má který prémiový typ (premium-landscapes.md – Jak hra vybírá) – každý hráč
   * jednou, i s archivovanými sídly; chybějící typ = 0.
   */
  premiumTypeCounts(): Promise<Partial<Record<PremiumType, number>>>;
  /**
   * Prémiový typ, který hráč dostal (Typ patří hráči – Začít znovu ho nepřelosuje): z jeho
   * nejnovějšího prémiového sídelního sídla, i archivovaného nebo převedeného na jiného
   * držitele (odúmrť, postoupení); hráč bez typu null. Jen sídla s vsí nebo archivovaná – typ
   * sídla, na kterém hráč ještě nezaložil ves (odříznutý nováček před přesídlením), mu nepatří.
   */
  lastPremiumType(playerId: string): Promise<PremiumType | null>;
}

/** Port: zdroj nových seedů krajiny – náhoda přichází zvenku, doména je deterministická. */
export interface SeedSource {
  /** Celé číslo 0 … 2^31 − 1. */
  nextSeed(): number;
}

/**
 * Port: krajina uloženého sídla ze seedu přijatého pokusu. Generování trvá desítky až stovky
 * ms – vstupní bod ji může držet v mezipaměti (krajina se pro daný seed, verze, typ a výřez
 * nemění).
 */
export interface LandscapeSource {
  /**
   * `premium` – prémiový typ sídla (`Settlement.premiumType`); bez něj průměrná krajina.
   * `skeleton` – uložený výřez kostry (`Settlement.skeleton`); bez něj suchá mapa.
   */
  landscapeOf(
    attemptSeed: number,
    versions: LayerVersions,
    premium?: PremiumType,
    skeleton?: SkeletonSlice | null,
  ): Landscape;
}

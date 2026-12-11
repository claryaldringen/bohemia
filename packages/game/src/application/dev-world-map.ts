import {
  CARAVAN_MAP_MILLI_DAYS,
  caravanPointCell,
  caravanPreviousCell,
  mapEnterBefore,
  mapMilliDaysAt,
  type CellReport,
  type ReportVillage,
} from '../domain/world';
import type { GridCell } from '../domain/village';
import type { CaravanRepository } from './caravans';
import { caravanMapMilliDays } from './step-caravans';
import type { HouseRepository } from './houses';
import { snapshotsOn, type WorldReportRepository } from './world-reports';
import type { WorldDirectory } from './world-directory';
import type { HouseRelation } from '../domain/world';
import { relationsOf, type HouseRelationDeps } from './house-relations';

// Grafická mapa světa jen pro vývojový režim (world-description.md – Rozhodnutí plánu 14; Martin
// 4. 12. 2026: celý svět graficky vidí jen dev, hráči slovní popis): sídla, karavany a zprávy
// jednoho rodu. Kostru (řeky, stezky, brány) kreslí web ze stejných čistých funkcí seedu.

export const WORLD_MAP_DEV_ONLY = 'Mapa světa je jen pro vývojový režim.';

/** Vztah sídla k vybranému rodu: vztah rodu, jinak ostatní hráči (`player`) nebo NPC. */
export type SettlementRelation = HouseRelation | 'player' | 'npc';

export interface DevWorldMapDeps extends HouseRelationDeps {
  caravans: Pick<CaravanRepository, 'maps' | 'active' | 'knownTolls'>;
  houses: Pick<HouseRepository, 'activeOf' | 'byId'>;
  worldReports: WorldReportRepository;
  worldDirectory: Pick<WorldDirectory, 'entriesOf'>;
}

export interface DevWorldMap {
  readonly settlements: readonly {
    readonly cell: GridCell;
    readonly houseId: string | null;
    /** Rod NPC (`House.kind`). */
    readonly npc: boolean;
    /** Vztah k vybranému rodu (`knowledge.houseId`); bez sídla s rodem null. */
    readonly relation: SettlementRelation | null;
    readonly villages: readonly ReportVillage[];
    readonly lordName: string | null;
    /**
     * Mýto mapy, jak ho znají kupci (`knownTolls` – součet poplatků hlídek naposled; plán
     * 2026-12-05-patrols, Úloha 4); 0 neznámé.
     */
    readonly tollCoins: number;
  }[];
  /**
   * Karavany s krokem pro plynulý pohyb: z středu mapy `from` (null – stojí, např. čeká u brodu
   * nebo právě vjela branou) do středu `cell` – odjezd `departMilliDay`, příjezd `arriveMilliDay`
   * (herní den × 1000 + tisíciny). Web polohu v čase interpoluje (`caravanPosition`).
   */
  readonly caravans: readonly {
    readonly key: string;
    readonly cell: GridCell | null;
    readonly from: GridCell | null;
    readonly departMilliDay: number;
    readonly arriveMilliDay: number;
  }[];
  /** Zprávy vybraného rodu (`houseId`, výchozí vlastní rod hráče); null – hráč rod nemá. */
  readonly knowledge: { readonly houseId: string; readonly reports: readonly CellReport[] } | null;
}

/**
 * Data mapy světa pro vývojový režim. Bez `devMode` odmítne (stránka pak 404). `today` je den
 * snímků sídel (jméno pána), `worldSeed` určí polohu karavan.
 */
export async function devWorldMap(
  deps: DevWorldMapDeps,
  input: {
    devMode: boolean;
    playerId: string;
    houseId?: string;
    worldSeed: number;
    today: number;
  },
): Promise<{ ok: true; map: DevWorldMap } | { ok: false; reason: string }> {
  if (!input.devMode) return { ok: false, reason: WORLD_MAP_DEV_ONLY };
  const [rows, caravans, tolls] = await Promise.all([
    deps.caravans.maps(),
    deps.caravans.active(),
    deps.caravans.knownTolls(),
  ]);
  const snapshots = await snapshotsOn(
    { reports: deps.worldReports, worldDirectory: deps.worldDirectory },
    rows.map((r) => r.cell),
    input.today,
  );
  const houseIds = new Set<string>();
  for (const snap of snapshots.values()) if (snap?.houseId) houseIds.add(snap.houseId);
  const npcs = new Set<string>();
  await Promise.all(
    [...houseIds].map(async (id) => {
      if ((await deps.houses.byId(id))?.kind === 'npc') npcs.add(id);
    }),
  );
  const knowledgeHouse = input.houseId ?? (await deps.houses.activeOf(input.playerId))?.id ?? null;
  const relations =
    knowledgeHouse === null
      ? new Map<string, HouseRelation>()
      : await relationsOf(deps, knowledgeHouse);
  const mapBase = new Map(rows.map((r) => [`${r.cell.x},${r.cell.y}`, caravanMapMilliDays(r)]));
  const settlements = rows.map((row) => {
    const snap = snapshots.get(`${row.cell.x},${row.cell.y}`) ?? null;
    const houseId = snap?.houseId ?? null;
    const npc = houseId !== null && npcs.has(houseId);
    const relation: SettlementRelation | null =
      houseId === null ? null : (relations.get(houseId) ?? (npc ? 'npc' : 'player'));
    return {
      cell: row.cell,
      houseId,
      npc,
      relation,
      villages: snap?.villages ?? [],
      lordName: snap?.lordName ?? null,
      tollCoins: tolls.get(`${row.cell.x},${row.cell.y}`) ?? 0,
    };
  });
  const knowledge =
    knowledgeHouse === null
      ? null
      : { houseId: knowledgeHouse, reports: await deps.worldReports.ofHouse(knowledgeHouse) };
  return {
    ok: true,
    map: {
      settlements,
      caravans: caravans.map((c) => {
        const cell = caravanPointCell(input.worldSeed, c.at);
        const prev = caravanPreviousCell(input.worldSeed, c.at);
        // čeká u brodu: stojí před mapou s brodem
        if (cell === null || c.waitUntil !== undefined) {
          return {
            key: c.key,
            cell: c.waitUntil !== undefined ? (prev ?? cell) : cell,
            from: null,
            departMilliDay: c.milliDay,
            arriveMilliDay: c.milliDay,
          };
        }
        if (prev === null) {
          return {
            key: c.key,
            cell,
            from: null,
            departMilliDay: c.milliDay,
            arriveMilliDay: c.milliDay,
          };
        }
        // `milliDay` je vjezd na `cell` = odchod z `prev`; pohyb jde od středu `prev` (půlka pobytu
        // před odchodem) do středu `cell` (půlka pobytu po vjezdu). Pobyt na mapě podle sídla mapy
        // (`caravanMapMilliDays`), bez faktů typický (`CARAVAN_MAP_MILLI_DAYS`) – zimní sníh
        // (`mapMilliDaysAt`) a den ve vsi se zanedbají jen u příjezdu a odjezdu se zahrne.
        const stay = (m: GridCell): number =>
          mapBase.get(`${m.x},${m.y}`) ?? CARAVAN_MAP_MILLI_DAYS;
        const exit = c.milliDay;
        const enterPrev = mapEnterBefore(stay(prev), exit);
        return {
          key: c.key,
          cell,
          from: prev,
          departMilliDay: Math.round((enterPrev + exit) / 2),
          arriveMilliDay: Math.round(exit + mapMilliDaysAt(stay(cell), exit) / 2),
        };
      }),
      knowledge,
    },
  };
}

import { caravanPointCell, type CellReport, type ReportVillage } from '../domain/world';
import type { GridCell } from '../domain/village';
import type { CaravanRepository } from './caravans';
import type { HouseRepository } from './houses';
import { snapshotsOn, type WorldReportRepository } from './world-reports';
import type { WorldDirectory } from './world-directory';

// Grafická mapa světa jen pro vývojový režim (world-description.md – Rozhodnutí plánu 14; Martin
// 4. 12. 2026: celý svět graficky vidí jen dev, hráči slovní popis): sídla, karavany a zprávy
// jednoho rodu. Kostru (řeky, stezky, brány) kreslí web ze stejných čistých funkcí seedu.

export const WORLD_MAP_DEV_ONLY = 'Mapa světa je jen pro vývojový režim.';

export interface DevWorldMapDeps {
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
    readonly villages: readonly ReportVillage[];
    readonly lordName: string | null;
    /**
     * Mýto mapy, jak ho znají kupci (`knownTolls` – součet poplatků hlídek naposled; plán
     * 2026-12-05-patrols, Úloha 4); 0 neznámé.
     */
    readonly tollCoins: number;
  }[];
  readonly caravans: readonly { readonly key: string; readonly cell: GridCell | null }[];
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
  const settlements = rows.map((row) => {
    const snap = snapshots.get(`${row.cell.x},${row.cell.y}`) ?? null;
    return {
      cell: row.cell,
      houseId: snap?.houseId ?? null,
      npc: snap?.houseId != null && npcs.has(snap.houseId),
      villages: snap?.villages ?? [],
      lordName: snap?.lordName ?? null,
      tollCoins: tolls.get(`${row.cell.x},${row.cell.y}`) ?? 0,
    };
  });
  const knowledgeHouse = input.houseId ?? (await deps.houses.activeOf(input.playerId))?.id ?? null;
  const knowledge =
    knowledgeHouse === null
      ? null
      : { houseId: knowledgeHouse, reports: await deps.worldReports.ofHouse(knowledgeHouse) };
  return {
    ok: true,
    map: {
      settlements,
      caravans: caravans.map((c) => ({
        key: c.key,
        cell: caravanPointCell(input.worldSeed, c.at),
      })),
      knowledge,
    },
  };
}

import 'server-only';
import {
  foreignMapTrails,
  foreignMapVillage,
  type CampaignMap,
  type GridCell,
  type RoadPoint,
  type SeenCell,
} from '@bohemia/game';
import { createAlarmOwners } from '@bohemia/db';
import { campaignCells } from './campaign';
import { getDatabase } from './db';
import { gameDeps, playerToday } from './game';
import { encodeLandscape, type LandscapeTransfer } from './landscape-transfer';

// Cizí mapa výjezdu (journey.md – Scéna cizí mapy): krajina políčka je veřejná – prázdné políčko
// z `cellLandscapeSeed`, políčko se vsí z uloženého seedu sídla (tatáž, po které jdou lidé na
// serveru). Do prohlížeče jde jen krajina se seedem vrstvy překážek (stromy si prohlížeč vygeneruje
// sám, `decodeLandscape` + vrstva překážek). Co z pokračování stezek sousedů prohlížeč dostane,
// rozhoduje use-case `foreignMapTrails`.

/** Pokračování stezek sousedů na cizí mapě pro prohlížeč (`foreignMapTrails`). */
export interface ForeignMapTrails {
  /**
   * Osy pokračování zemských stezek sousedních vsí (trade.md – Pokračování na sousední mapě);
   * na mapě, která není `friendly`, jen části, které rod objevil. Chybí = žádné.
   */
  trailContinuations?: RoadPoint[][];
  /**
   * Mapa vsi vlastního rodu nebo vazala (Martin 16. 11. 2026): pokračování stezek je v mlze cizí
   * mapy vidět celé jako na vlastní; mapa nepřítele a neutrála (i bez vsi) zůstává pod mlhou.
   * Chybí = ne.
   */
  friendly?: true;
  /**
   * Ves na mapě a válka s jejím rodem (plán 2026-12-06-groups – Úloha B4b): klik na její stavbu,
   * člověka nebo dobytek je Útok na ves – pravé tlačítko jen za války. Chybí – mapa bez vsi.
   */
  village?: { villageId: string; atWar: boolean };
}

/** Krajina mapy tažení pro prohlížeč – políčko a krajina bez staveb. */
export interface ForeignMap extends ForeignMapTrails {
  cell: GridCell;
  landscape: LandscapeTransfer;
}

/**
 * Pokračování stezek na mapě `map` v dnešní den hráče (vývojový posun času počítá); `seen` – co
 * o mapě vědí jeho muži teď (pohled na výjezd či tažení na serveru).
 */
async function trailsOnMap(
  playerId: string,
  cell: GridCell,
  map: CampaignMap,
  seen: readonly SeenCell[],
): Promise<ForeignMapTrails> {
  const today = await playerToday(playerId);
  if (!today.ok) return {};
  const deps = gameDeps();
  const { axes, friendly } = await foreignMapTrails(
    {
      villages: deps.villages,
      alarmOwners: createAlarmOwners(getDatabase()),
      houses: deps.houses,
      vassalages: deps.vassalages,
      knowledge: deps.knowledge,
    },
    { playerId, cell, map, day: today.day, seen },
  );
  return {
    ...(axes.length > 0 ? { trailContinuations: axes.map((a) => a.map((p) => ({ ...p }))) } : {}),
    ...(friendly ? { friendly: true as const } : {}),
  };
}

/**
 * Mapa políčka s pokračováním stezek sousedů pro výjezd (`lib/journey.ts`); `trailsOnly`
 * – jen pokračování stezek bez krajiny (prohlížeč je dočte, když muži objeví víc).
 */
export async function foreignMapOf(
  playerId: string,
  cell: GridCell,
  seen: readonly SeenCell[],
  trailsOnly: boolean,
): Promise<ForeignMap | ForeignMapTrails> {
  const map = await campaignCells().mapOf(cell);
  const deps = gameDeps();
  const village = await foreignMapVillage(
    { alarmOwners: createAlarmOwners(getDatabase()), houses: deps.houses, wars: deps.wars },
    { playerId, map },
  );
  const trails = {
    ...(await trailsOnMap(playerId, cell, map, seen)),
    ...(village ? { village } : {}),
  };
  if (trailsOnly) return trails;
  return { cell: { x: cell.x, y: cell.y }, landscape: encodeLandscape(map.landscape), ...trails };
}

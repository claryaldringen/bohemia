// Umístění vinice po čtvercích (wine.md – Vinice jako stavba, Co hráč vidí).

import { type OrchardSquareInput } from '../core/actions';
import { FIELD_LIMITS } from '../rules';
import { VINEYARD } from '../rules/rules-wine';
import { type Position, type SquareGrid, type TileCell } from '../types';
import { browserPrecision, type Landscape, type ObstacleLayer, obstaclesOf } from '../../landscape';
import { NO_SPARED, sparedWarning } from '../people/sacred';
import { M2_PER_HA, type OrchardPreview, type PlacementVillage, fail } from './placement-types';
import { joinWarnings, takenLandWarning, takenSquareLand } from './placement-land';
import { VINEYARD_KIND, buildSquares, isConnected, normalizeCells } from './placement-squares';
import { normalizeGrid } from './square-grid';
import { unreservedTrees } from './placement-dwellings';
import { withTrees, withWarning } from './placement-fields';
import { vineyardGround } from './vineyard-slope';

/** Čtverec vysazované vinice: jako čtverec sadu, a zda leží na svahu ke slunci. */
export interface VineyardSquareInput extends OrchardSquareInput {
  sunny: boolean;
}

/** Náhled vinice ze čtverců – čtverce pro `foundVineyard`, výměra a cena výsadby. */
export interface VineyardPreview extends Omit<OrchardPreview, 'squares'> {
  squares: VineyardSquareInput[];
  /** Čtverce svahu ke slunci – zeleně (wine.md – Co hráč vidí). */
  sunCells: TileCell[];
}

/** Důvod u kurzoru – čtverec nad `CLIMB_SLOPE`. */
export const VINEYARD_STEEP = 'Vinice nejde na neprůchodný svah.';

/** Cena výsadby čtverce: `VINEYARD.plantingPerHa` člověkodní na hektar + překážky. */
function vineyardPlantingCost(areaM2: number, obstacleCost: number): number {
  return VINEYARD.plantingPerHa * (areaM2 / M2_PER_HA) + obstacleCost;
}

/**
 * Vinice ze čtverců – políček krajiny (wine.md – Vinice jako stavba): staví se jako sad (louka
 * i les, na pole smí, do 800 m od obydlí, souvislé, ne na obydlí, hřbitov, sad ani jinou vinici)
 * a navíc čtverec s bodem nad `CLIMB_SLOPE` je zakázaný (`blockedCells`, vesničané tam nevylezou
 * – Martin 2. 12. 2026). Čtverce svahu ke slunci jdou do `sunCells` (zeleně, dvojnásobná úroda),
 * ostatní povolené jsou žluté. Náhled se počítá i při neúspěchu – kromě neplatných čtverců.
 */
export function vineyardPartsFromCells(
  landscape: Landscape,
  village: PlacementVillage | null,
  cells: readonly TileCell[],
  dwellingPositions: Position[],
  obstacles: ObstacleLayer = obstaclesOf(landscape),
  gridInput?: SquareGrid,
): VineyardPreview {
  const grid = gridInput ? normalizeGrid(gridInput) : undefined;
  const shape =
    grid === null
      ? ({ ok: false, reason: 'Neplatné natočení vinice.' } as const)
      : normalizeCells(landscape, cells, VINEYARD_KIND, grid);
  if (!shape.ok) {
    return {
      cells: [],
      squares: [],
      sunCells: [],
      areaM2: 0,
      plantingCost: 0,
      obstacleCost: 0,
      obstacleCounts: {},
      blockedCells: [],
      sacredCells: [],
      spared: NO_SPARED,
      takenLand: [],
      check: fail(shape.reason),
    };
  }
  const gridOrNone = grid ?? undefined;
  const meadow = buildSquares(
    landscape,
    village,
    shape.cells,
    dwellingPositions,
    obstacles,
    false,
    gridOrNone,
  );
  const takenLand = meadow.squares.flatMap((square) =>
    square.onField ? takenSquareLand(landscape, village, square.square, ['field']) : [],
  );
  const { problems, obstacleCounts, sacred } = meadow;
  const blockedCells = [...meadow.blockedCells];
  const sunCells: TileCell[] = [];
  let steep = false;
  // svah s přesností prohlížeče (`browserPrecision` – výšky na cm): barva čtverce u kurzoru
  // a `sunny` uložený serverem vyjdou stejně
  const slopes = browserPrecision(landscape);
  const squares: VineyardSquareInput[] = meadow.squares.map((square) => {
    const ground = vineyardGround(slopes, gridOrNone, square.square.cell);
    if (ground === 'steep') {
      steep = true;
      if (!blockedCells.some((c) => c.x === square.square.cell.x && c.y === square.square.cell.y)) {
        blockedCells.push(square.square.cell);
      }
    } else if (ground === 'sun') {
      sunCells.push(square.square.cell);
    }
    return {
      cell: square.square.cell,
      areaM2: square.areaM2,
      distanceM: square.distanceM,
      obstacleCost: square.obstacleCost,
      ...(square.tally.ids.length > 0 ? { obstacleIds: square.tally.ids } : {}),
      ...withTrees(unreservedTrees(village, square.tally.treeIds)),
      sunny: ground === 'sun',
    };
  });
  const checks: [boolean, string][] = [
    [problems.water, 'Vinice nesmí zasahovat do vody.'],
    [steep, VINEYARD_STEEP],
    [problems.dwelling, 'Vinice se překrývá s obydlím.'],
    [problems.cemetery, 'Vinice se překrývá s hřbitovem.'],
    [problems.orchard, 'Vinice se překrývá se sadem.'],
    [problems.vineyard, 'Vinice se překrývá s jinou vinicí.'],
    [problems.pen, 'Vinice se překrývá s ohradou.'],
    [problems.sacred, 'Vinice se překrývá s posvátným místem.'],
    [problems.threshing, 'Vinice se překrývá s humnem.'],
    [problems.church, 'Vinice se překrývá s kostelem.'],
    [problems.far, `Vinice je dál než ${FIELD_LIMITS.maxDistanceM} m od nejbližšího obydlí.`],
    [sacred.squares.length === 0, 'Roste tu posvátný dubový háj – ten vesničané nevykácejí.'],
    [!isConnected(shape.cells), 'Čtverce vinice musí tvořit jeden celek – sousedit stranou.'],
  ];
  const failed = checks.find(([broken]) => broken);
  return {
    cells: shape.cells,
    ...(gridOrNone ? { grid: gridOrNone } : {}),
    squares,
    sunCells,
    areaM2: squares.reduce((sum, s) => sum + s.areaM2, 0),
    plantingCost: squares.reduce(
      (sum, s) => sum + vineyardPlantingCost(s.areaM2, s.obstacleCost),
      0,
    ),
    obstacleCost: squares.reduce((sum, s) => sum + s.obstacleCost, 0),
    obstacleCounts,
    blockedCells,
    sacredCells: sacred.sacredCells,
    spared: sacred.spared,
    takenLand,
    check: failed
      ? fail(failed[1])
      : withWarning(
          joinWarnings(
            sparedWarning(sacred.spared),
            takenLandWarning(landscape, village, takenLand),
          ),
        ),
  };
}

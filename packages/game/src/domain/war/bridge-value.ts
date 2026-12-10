import { WOODEN_BRIDGE } from '../village/rules/rules-bridges';
import type { Bridge, Direction8 } from '../village/types';
import { directionBetween, type GridCell } from '../village/people/world-grid';
import type { ReinforcementOrigin } from './campaign-types';
import { nearestReachableForest } from './forest-doors';
import { marchPath, marchPathToEdge, type MarchPath } from './march';
import { marchCellAt, type MarchGrid, type Pos } from './march-grid';
import { supercover } from './march-terrain';
import { refugeRoute } from './refuge-choice';

// Hodnota mostu v boji (groups.md, řádek 37 – Martin 8. 12. 2026: „No v boji má most hodnotu podle
// toho, jestli se očekává, že po něm přijdou posily nebo je důležitý pro útěk“; obchodní cesta ani
// mýto se nepočítají). Vede přes most cesta útěku vsi do hradiště či lesa, nebo cesta, po které
// přijdou posily? (plán 2026-12-10-bridge-defence – Rozhodnutí plánu 2 a 3). Jen det-math.

/**
 * Řez mostem: buňky úsečky kolmé k ose mostu `ends` v jejím středu (supercover), přes celou šířku
 * mostovky (`WOODEN_BRIDGE.widthM` – kamenný stejně široký) a buňku navíc na každou stranu. Střed
 * osy leží nad vodou – kdo jde z břehu na břeh po pásu mostovky, řezem projde; konce mostu leží na
 * suchém břehu, cesta podél břehu kolem konce řez mine.
 */
function bridgeCut(grid: MarchGrid, ends: Bridge['ends']): Set<number> {
  const [[ax, az], [bx, bz]] = ends;
  const mid: Pos = { x: (ax + bx) / 2, z: (az + bz) / 2 };
  const cut = new Set<number>();
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.sqrt(dx * dx + dz * dz);
  if (len === 0) {
    cut.add(marchCellAt(grid, mid));
    return cut;
  }
  const half = WOODEN_BRIDGE.widthM / 2 + grid.cellM;
  const nx = (-dz / len) * half;
  const nz = (dx / len) * half;
  supercover(grid, { x: mid.x - nx, z: mid.z - nz }, { x: mid.x + nx, z: mid.z + nz }, (c) =>
    cut.add(c),
  );
  return cut;
}

/**
 * Vede trasa `path` přes most `ends` – z břehu na břeh po jeho pásu (`bridgeCells` – osa a pás do
 * půl šířky)? Úseky trasy se projdou po buňkách (supercover jako `bridgeCells`, přesně rohem obě
 * buňky u rohu) a hledá se buňka řezu uprostřed mostu (`bridgeCut`): souvislá trasa po buňkách
 * nemůže přejít z jednoho konce mostu na druhý, aniž by řezem prošla. Buňky pásu na suchém břehu
 * u konců mostu se nepočítají – cesta podél břehu přes most nevede (doslova „vede přes něj“).
 */
export function routeCrossesBridge(
  grid: MarchGrid,
  path: Pick<MarchPath, 'points'>,
  ends: Bridge['ends'],
): boolean {
  const cut = bridgeCut(grid, ends);
  const points = path.points;
  if (points.length === 1) return cut.has(marchCellAt(grid, points[0]!));
  for (let k = 1; k < points.length; k++) {
    let hit = false;
    supercover(grid, points[k - 1]!, points[k]!, (c) => {
      if (cut.has(c)) hit = true;
    });
    if (hit) return true;
  }
  return false;
}

export interface BridgeValueInput {
  /** Mřížka pochodu mapy vsi v den rozhodnutí – most v ní stojí (`gridOf`). */
  grid: MarchGrid;
  ends: Bridge['ends'];
  /** Políčko vsi a branka dvorce (`villageGate`); null – ves bez dvorce, most bez hodnoty. */
  cell: GridCell;
  gate: Pos | null;
  /** Další políčko trasy do hradiště (`RefugeOptions.route[1]`); null – hradiště není. */
  hillfortToward: GridCell | null;
  /** Ves má vlastní útočiště (`refugeHostOf` ≠ null) – nikdo neutíká. */
  ownRefuge: boolean;
  /** Odkud přijdou posily (Rozhodnutí plánu 3); prázdné – žádné se nečekají. */
  reinforcements: readonly ReinforcementOrigin[];
}

export interface BridgeValue {
  /** Útěk vsi do hradiště nebo do nejbližšího hustého lesa vede přes most. */
  escape: boolean;
  /** Aspoň jedny posily přijdou po mostě. */
  reinforcements: boolean;
}

/**
 * Hodnota mostu (Rozhodnutí plánu 2 a 3). **Útěk** – nejkratší trasa pochodu od branky dvorce
 * k okraji mapy ve směru hradiště (`marchPathToEdge`; směr ze znamének `hillfortToward − cell`
 * jako `leaveMapTicks`), nebo k nejbližšímu dosažitelnému hustému lesu (`nearestReachableForest`)
 * vede přes most; ves s vlastním útočištěm neutíká. **Posily** – posily bez místa na mapě vsi
 * přijdou přes okraj ve směru prvního kroku trasy po světě k jejich políčku (`refugeRoute`), trasa
 * od branky k tomu okraji vede přes most; skupina už na mapě vsi – trasa od jejího místa k brance.
 * Políčko vsi bez místa – odkud přijdou, nevíme (bez hodnoty). Nedosažitelný cíl (trasa null) přes
 * most nevede. Ves bez dvorce (bez branky) – obojí false.
 */
export function bridgeValue(input: BridgeValueInput): BridgeValue {
  const { grid, ends, cell, gate } = input;
  if (gate === null) return { escape: false, reinforcements: false };
  const crosses = (path: MarchPath | null): boolean =>
    path !== null && routeCrossesBridge(grid, path, ends);
  // trasa k okraji podle směru – posily i hradiště ze stejné strany se hledají jednou
  const edges = new Map<Direction8, boolean>();
  const towardEdge = (toward: GridCell): boolean => {
    const direction = directionBetween(
      { x: 0, y: 0 },
      { x: Math.sign(toward.x - cell.x), y: Math.sign(toward.y - cell.y) },
    );
    if (direction === null) return false;
    let over = edges.get(direction);
    if (over === undefined) {
      over = crosses(marchPathToEdge(grid, gate, direction));
      edges.set(direction, over);
    }
    return over;
  };
  const toForest = (): boolean => {
    const door = nearestReachableForest(grid, gate);
    return door !== null && crosses(marchPath(grid, gate, door));
  };
  const escape =
    !input.ownRefuge &&
    ((input.hillfortToward !== null && towardEdge(input.hillfortToward)) || toForest());
  const reinforcements = input.reinforcements.some((origin) => {
    if (origin.pos !== undefined) return crosses(marchPath(grid, origin.pos, gate));
    const next = refugeRoute(cell, origin.cell)[1];
    return next !== undefined && towardEdge(next);
  });
  return { escape, reinforcements };
}

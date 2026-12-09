import { nearestForestOf } from './ladders';
import { nearestPassable } from './march';
import { MARCH_BUILDING, MARCH_WALL, marchCellAt, type MarchGrid, type Pos } from './march-grid';
import { marchAreaOf, marchAreas } from './march-search';

// Dveře hustého lesa (war.md – Obránci – postoje a útěk; plán 2026-11-16-dense-forest – Rozhodnutí
// 10; Martin 16. 11. 2026: vesničané utečou do hustého lesa a zmizí jako do budovy, vojsko je
// nenajde ani nepronásleduje). Hustý les je neprůchodný, lidé tedy mizí u jeho okraje.

/**
 * Dveře lesa: střed nejbližší průchodné buňky, která v 8 směrech sousedí s buňkou hustého lesa
 * (`MARCH_FOREST` bez průseku, `pace` 0); při shodě nižší index. Index po přihrádkách je jeden na
 * mřížku (`nearestForestOf`). Bez lesa null.
 */
export function nearestForestDoor(grid: MarchGrid, from: Pos): Pos | null {
  return nearestForestOf(grid, from);
}

/**
 * Totéž jen mezi dveřmi dosažitelnými z buňky pod `from` – les jen za řekou bez brodu se
 * nepočítá. Bez dosažitelných dveří null. Dosažitelnost je číslo souvislé oblasti (`marchAreas`,
 * jednou na mřížku, dotaz O(1)) – žádné zaplavení mřížky na volání. Start v neprůchodné buňce
 * (útěk z hradby, muž ve vodě) se bere jako průchodný, jako ve `reachableCells`: dosažitelné jsou
 * oblasti jeho průchodných sousedů (úhlopříčně jen kolem průchodných rohů). Ze stavby nebo stěny
 * opevnění bez průchodného souseda (lidé ve středu domu – dům s pozemkem zabere v mřížce 2,5 m
 * mnoho buněk) oblast nejbližší průchodné buňky – tam ze stavby vyjdou i na pochodu
 * (`departureOf` v `march.ts`, Rozhodnutí 7).
 */
export function nearestReachableForest(grid: MarchGrid, from: Pos): Pos | null {
  const reach = reachableFrom(grid, from);
  return reach === null ? null : nearestForestOf(grid, from, reach);
}

/**
 * Které buňky jsou dosažitelné z buňky pod `from` (číslo souvislé oblasti – `marchAreas`, dotaz
 * O(1)); start v neprůchodné buňce jako v `nearestReachableForest`. Nic dosažitelného – null.
 */
export function reachableFrom(grid: MarchGrid, from: Pos): ((cell: number) => boolean) | null {
  const start = marchCellAt(grid, from);
  const areas = marchAreas(grid);
  const w = grid.width;
  const own = marchAreaOf(areas, w, start);
  if (own !== 0) return (c) => marchAreaOf(areas, w, c) === own;
  const i = start % w;
  const j = (start - i) / w;
  const passable = (ii: number, jj: number): boolean =>
    ii >= 0 && jj >= 0 && ii < w && jj < grid.height && grid.pace[jj * w + ii]! > 0;
  const open = new Set<number>();
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      if ((di === 0 && dj === 0) || !passable(i + di, j + dj)) continue;
      if (di !== 0 && dj !== 0 && (!passable(i + di, j) || !passable(i, j + dj))) continue;
      open.add(marchAreaOf(areas, w, (j + dj) * w + i + di));
    }
  }
  if (open.size === 0 && (grid.flags[start]! & (MARCH_BUILDING | MARCH_WALL)) !== 0) {
    const plain = nearestPassable(grid, start, Infinity);
    if (plain >= 0) open.add(marchAreaOf(areas, w, plain));
  }
  if (open.size === 0) return null;
  return (c) => open.has(marchAreaOf(areas, w, c));
}

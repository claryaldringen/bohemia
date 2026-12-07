import type { Landscape } from '../landscape';
import { CELL_SIZE_M, LANDSCAPE_SIZE } from '../landscape/types';
import type { GridCell } from '../village/people/world-grid';
import { landscapeTrailLines } from '../village/trade/premium-route';
import type { Pos } from './march-grid';
import { fordedSegment } from './travel-fords';

// Cesta výpravy bez chůze po jedné mapě (trh, zásilka – docs/design/patrols.md, Rozhodnutí plánu
// 7; plán 2026-12-05-patrols – Úloha 3): úsečka mezi body obvodu k předchozí a další mapě, doma od
// branky dvorce, u hostitele k jeho brance. Mapa má střed { x: 0, z: 0 } a strany na ±960 m,
// sever mřížky světa (+y) je +z (`edgeCrossing`). Karavana jede po ose stezky (`caravanMapPath`,
// Rozhodnutí plánu 6 – Úloha 4), cesty mezi vsemi ve scéně také – od branky vsi (`travelMapPath`);
// kus cesty mimo stezku přejde vodu brodem (`fordedSegment`). Jen det-math (`domain/war/**`).

/** Polovina strany mapy (m). */
const HALF_M = (LANDSCAPE_SIZE * CELL_SIZE_M) / 2;

/**
 * Bod okraje mapy `cell` ve směru k políčku `toward` (krok k cíli jako `cellsToward` – znaménko
 * rozdílu): střed strany pro krok rovně, roh pro krok šikmo (jako brody `routeRiverSteps`). Táž
 * mapa – střed mapy.
 */
export function mapEdgePoint(cell: GridCell, toward: GridCell): Pos {
  return {
    x: Math.sign(toward.x - cell.x) * HALF_M,
    z: Math.sign(toward.y - cell.y) * HALF_M,
  };
}

/**
 * Úsečka cesty po mapě `cell` z `from` do `to`: bod mapy (`Pos` – branka dvorce) zůstane, políčko
 * (`GridCell` – předchozí či další mapa) je bod okraje k němu (`mapEdgePoint`).
 */
export function straightMapPath(cell: GridCell, from: Pos | GridCell, to: Pos | GridCell): Pos[] {
  return [endOf(cell, from), endOf(cell, to)];
}

function endOf(cell: GridCell, end: Pos | GridCell): Pos {
  return 'z' in end ? { x: end.x, z: end.z } : mapEdgePoint(cell, end);
}

/** Strana mapy. */
type Side = 'N' | 'E' | 'S' | 'W';

/** Bod osy dál od strany mapy než tolik metrů na ní neleží (konce os jsou přesně na okraji). */
const EDGE_TOLERANCE_M = 0.5;

/** Strana mapy ke vedlejšímu políčku `other` (krok rovně); šikmo nebo táž mapa null. */
function sideToward(cell: GridCell, other: GridCell): Side | null {
  const dx = Math.sign(other.x - cell.x);
  const dy = Math.sign(other.y - cell.y);
  if (dx !== 0 && dy !== 0) return null;
  if (dy > 0) return 'N';
  if (dy < 0) return 'S';
  if (dx > 0) return 'E';
  if (dx < 0) return 'W';
  return null;
}

/** Strana mapy (polovina strany `half`), na které bod leží; uvnitř mapy null. */
function sideAt(p: Pos, half: number): Side | null {
  if (Math.abs(p.z - half) <= EDGE_TOLERANCE_M) return 'N';
  if (Math.abs(p.x - half) <= EDGE_TOLERANCE_M) return 'E';
  if (Math.abs(p.z + half) <= EDGE_TOLERANCE_M) return 'S';
  if (Math.abs(p.x + half) <= EDGE_TOLERANCE_M) return 'W';
  return null;
}

/**
 * Osa stezky krajiny od strany `from` ke straně `to`: osa od kraje ke kraji (prémiová krajina)
 * otočená podle stran, nebo úsek stezky kostry od strany `from` k bodu obejití vsi a úsek od něj ke
 * straně `to`; nejde-li to, null.
 */
function trailBetween(l: Landscape, from: Side | null, to: Side | null): Pos[] | null {
  if (from === null || to === null || from === to) return null;
  const half = (l.size * l.cellSizeM) / 2;
  const lines = landscapeTrailLines(l).filter((line) => line.length >= 2);
  const ends = lines.map((line) => [sideAt(line[0]!, half), sideAt(line[line.length - 1]!, half)]);
  const copy = (line: readonly Pos[]): Pos[] => line.map((p) => ({ x: p.x, z: p.z }));
  for (let i = 0; i < lines.length; i++) {
    const [a, b] = ends[i]!;
    if (a === from && b === to) return copy(lines[i]!);
    if (a === to && b === from) return copy(lines[i]!).reverse();
  }
  const leg = (side: Side): Pos[] | null => {
    const i = ends.findIndex(([a, b]) => a === side && b === null);
    return i < 0 ? null : copy(lines[i]!);
  };
  const inbound = leg(from);
  const outbound = leg(to);
  return inbound && outbound ? [...inbound, ...outbound.reverse()] : null;
}

/**
 * Osa stezky krajiny od strany `side` k bodu `gate` na mapě: osa, která na té straně začíná (úsek
 * stezky kostry od kraje k místu vsi, prémiová osa od kraje ke kraji), do svého vrcholu nejblíž
 * `gate` a odtud rovně k `gate` – přes vodu brodem (`fordedSegment`); nejde-li to, null.
 */
function trailToPoint(l: Landscape, side: Side | null, gate: Pos): Pos[] | null {
  if (side === null) return null;
  const half = (l.size * l.cellSizeM) / 2;
  for (const line of landscapeTrailLines(l)) {
    if (line.length < 2) continue;
    const from = sideAt(line[0]!, half) === side;
    if (!from && sideAt(line[line.length - 1]!, half) !== side) continue;
    const axis = (from ? line : [...line].reverse()).map((p) => ({ x: p.x, z: p.z }));
    let best = 0;
    let bestD = Infinity;
    axis.forEach((p, i) => {
      const dx = p.x - gate.x;
      const dz = p.z - gate.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return [...axis.slice(0, best), ...fordedSegment(l, axis[best]!, gate)];
  }
  return null;
}

/**
 * Cesta mezi vsemi po mapě `cell` (travel.md – Pravidla 4 Scéna; plán 2026-12-05-travel-tempo –
 * Úloha 10): mezi dvěma mapami jako karavana (`caravanMapPath`); od branky vsi na mapě (`Pos`) ke
 * straně k mapě (`GridCell`) a opačně osa stezky od té strany k vrcholu nejblíž branky a odtud
 * rovně k brance. Bez stezky k té straně, s krokem šikmo nebo mezi dvěma body mapy úsečka
 * `straightMapPath`, která vodu přejde brodem (`fordedSegment` – objížďka po krajině; bez krajiny
 * úsečka).
 */
export function travelMapPath(
  landscape: Landscape | null,
  cell: GridCell,
  from: Pos | GridCell,
  to: Pos | GridCell,
): Pos[] {
  const fromPos = 'z' in from;
  const toPos = 'z' in to;
  let path: Pos[] | null = null;
  if (landscape && !fromPos && !toPos) {
    path = trailBetween(landscape, sideToward(cell, from), sideToward(cell, to));
  } else if (landscape && fromPos && !toPos) {
    path = trailToPoint(landscape, sideToward(cell, to), from)?.reverse() ?? null;
  } else if (landscape && !fromPos && toPos) {
    path = trailToPoint(landscape, sideToward(cell, from), to);
  }
  if (path) return path;
  const [a, b] = straightMapPath(cell, from, to);
  return landscape ? fordedSegment(landscape, a!, b!) : [a!, b!];
}

/**
 * Cesta karavany po mapě `cell` (docs/design/patrols.md – Rozhodnutí plánu 6): osa stezky
 * (`landscapeTrailLines`) od strany k předchozí mapě `prev` ke straně k další mapě `next`. Bez
 * krajiny, bez stezky k některé z obou stran nebo s krokem šikmo úsečka `straightMapPath` (s krajinou
 * přes vodu brodem – `travelMapPath`).
 */
export function caravanMapPath(
  landscape: Landscape | null,
  cell: GridCell,
  prev: GridCell,
  next: GridCell,
): Pos[] {
  return travelMapPath(landscape, cell, prev, next);
}

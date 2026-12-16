import type { GridCell } from '../village/people/world-grid';
import { SEAT_CELL } from '../village/people/world-grid';
import { WORLD } from './rules-world';
import { isBorderGate } from './skeleton/border';
import { cellHash } from './skeleton/hash';
import { type CellRect, mountainSides, type WorldShape, worldMask } from './skeleton/world-mask';

/**
 * Tvar světa pro sídla a vsi hráčů: vnitřek a políčka, která dostane hráč jen tehdy, když jinde
 * (podle pravidel hledání – prstence, odstupy, „co nejdál“) volné místo není.
 */
export interface SeatWorld extends WorldShape {
  /** Políčko vnitřku až nakonec – okrajová mapa pod horami (`seatWorld`); bez funkce žádné. */
  readonly lastResort?: (cell: GridCell) => boolean;
}

/**
 * Tvar světa, ve kterém dostávají místo sídla a vsi hráčů (nováček, svobodný, pozvaný, odříznutý
 * shluk, ves syna, stěhování): vnitřek masky světa; okrajová mapa pod horami (strana k horám –
 * `mountainSides`) až nakonec – Martin 9. 12. 2026: „Přeskočit, dokud jsou jinde volné“
 * (world-skeleton.md – Otevřené otázky 5). Brána světa (průsmyk) se nepřeskakuje – průsmyk
 * dostane, kdo ho dostával dřív.
 */
export function seatWorld(worldSeed: number): SeatWorld {
  const mask = worldMask(worldSeed);
  return {
    bounds: mask.bounds,
    inside: mask.inside,
    lastResort: (cell) =>
      mountainSides(worldSeed, cell).length > 0 && !isBorderGate(worldSeed, cell),
  };
}

/**
 * Tvary hledání v pořadí: napřed vnitřek bez políček až nakonec (`lastResort`), pak celý vnitřek
 * – v něm hledání jako dřív. Bez `lastResort` jen celý vnitřek.
 */
export function seatPasses(world: SeatWorld): readonly WorldShape[] {
  const later = world.lastResort;
  if (!later) return [world];
  const first: WorldShape = {
    bounds: world.bounds,
    inside: (cell) => world.inside(cell) && !later(cell),
  };
  return [first, world];
}

/** Obsazené políčko mřížky světa a hráč, jemuž patří. */
/**
 * Ve světě není volné místo pro sídlo ani shluk vsí (uvnitř hranice světa je všechno obsazené).
 * Vstupní bod ji hráči ukáže srozumitelně, úlohy světa nechají nováčka čekat.
 */
export class WorldFullError extends RangeError {
  constructor(message = 'Ve světě není volné místo.') {
    super(message);
    this.name = 'WorldFullError';
  }
}

export interface OccupiedCell {
  cell: GridCell;
  ownerId: string;
}

/**
 * Žádost o místo: svobodný (co nejdál od všech vsí ve světě – `farthestOffsets`; v prázdném světě
 * střed; shodu políček stejně daleko rozhodne `seed`, výchozí 0) nebo pozvaný (nejblíž sídlu pána).
 * Martin 4. 12. 2026: „Každý nový svobodný hráč se umístí co nejdál od ostatních“ (newcomers.md –
 * Svobodný nováček).
 */
export type PlacementRequest =
  { kind: 'independent'; seed?: number } | { kind: 'invited'; lordSeat: GridCell };

/** Vzdálenost v krocích mřížkou v 8 směrech (Čebyševova). */
export function cellDistance(a: GridCell, b: GridCell): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

/**
 * Políčka přesně `radius` kroků od středu; pevné pořadí od severu (+y) po směru hodinových
 * ručiček. Poloměr 0 = jen střed.
 */
export function ringCells(center: GridCell, radius: number): GridCell[] {
  if (radius <= 0) return [{ x: center.x, y: center.y }];
  const offsets: GridCell[] = [];
  for (let dx = 0; dx <= radius; dx++) offsets.push({ x: dx, y: radius }); // sever -> severovýchod
  for (let dy = radius - 1; dy >= -radius; dy--) offsets.push({ x: radius, y: dy }); // východ
  for (let dx = radius - 1; dx >= -radius; dx--) offsets.push({ x: dx, y: -radius }); // jih
  for (let dy = -radius + 1; dy <= radius; dy++) offsets.push({ x: -radius, y: dy }); // západ
  for (let dx = -radius + 1; dx < 0; dx++) offsets.push({ x: dx, y: radius }); // severozápad
  return offsets.map((o) => ({ x: center.x + o.x, y: center.y + o.y }));
}

/**
 * Cílová políčka, od nichž se hledá po prstencích: sídlo pána, svobodný v prázdném světě střed
 * (newcomers.md – Svobodný nováček).
 */
function placementTargets(request: PlacementRequest): readonly GridCell[] {
  return request.kind === 'invited' ? [request.lordSeat] : [SEAT_CELL];
}

/** Hledá se co nejdál od ostatních – svobodný ve světě, kde už někdo je. */
function searchesFarthest(request: PlacementRequest, occupied: readonly OccupiedCell[]): boolean {
  return request.kind === 'independent' && occupied.length > 0;
}

/** Odstup od cizích map podle žádosti (vassalage.md – Místo na mapě světa). */
function placementGap(request: PlacementRequest): number {
  return request.kind === 'invited' ? WORLD.invitedGap : WORLD.independentGap;
}

/** Strop hledání: prstenec, který vždy přesáhne všechna obsazená políčka + odstup. */
function searchLimit(
  occupied: readonly OccupiedCell[],
  targets: readonly GridCell[],
  gap: number,
): number {
  let limit = gap;
  for (const t of targets)
    for (const o of occupied) limit = Math.max(limit, cellDistance(t, o.cell) + gap);
  return limit;
}

/**
 * Prstenec, od kterého už je kolem každého cíle jen svět za hranicí (nebo všechno, co je uvnitř,
 * už prošlo) – strop hledání, aby cíl u hranice (i za ní) našel políčka na druhé straně světa:
 * Čebyševova vzdálenost cíle k nejvzdálenějšímu rohu obdélníku vnitřku (`bounds`).
 */
function coveringRadius(targets: readonly GridCell[], bounds: CellRect): number {
  let radius = 0;
  for (const t of targets)
    radius = Math.max(
      radius,
      t.x - bounds.minX,
      bounds.maxX - t.x,
      t.y - bounds.minY,
      bounds.maxY - t.y,
    );
  return radius;
}

/** Podmínka políčka s pamětí – každé políčko se ověří nejvýš jednou. */
function memoized(cellOk: (cell: GridCell) => boolean): (x: number, y: number) => boolean {
  const known = new Map<number, boolean>();
  return (x, y) => {
    const key = cellKey(x, y);
    let ok = known.get(key);
    if (ok === undefined) {
      ok = cellOk({ x, y });
      known.set(key, ok);
    }
    return ok;
  };
}

/** Číselný klíč políčka (souřadnice do ±2^25). */
function cellKey(x: number, y: number): number {
  return (x + 33554432) * 67108864 + (y + 33554432);
}

/** Množina obsazených políček pro test odstupu v O(gap²) místo O(počet obsazených). */
function occupiedKeys(occupied: readonly OccupiedCell[]): Set<number> {
  const keys = new Set<number>();
  for (const o of occupied) keys.add(cellKey(o.cell.x, o.cell.y));
  return keys;
}

/** Je políčko obsazené nebo blíž než `gap` kroků k obsazenému? */
function isBlocked(keys: ReadonlySet<number>, x: number, y: number, gap: number): boolean {
  const r = Math.max(gap - 1, 0);
  for (let dx = -r; dx <= r; dx++)
    for (let dy = -r; dy <= r; dy++) if (keys.has(cellKey(x + dx, y + dy))) return true;
  return false;
}

/**
 * Nejbližší posun shluku vsí (místní souřadnice, první = sídlo), kde mají všechny buňky shluku
 * odstup aspoň `gap` od cizích políček. Hledá po prstencích kolem cílů (víc cílů = nejblíž
 * kterémukoli) a zachovává vzájemnou polohu buněk (newcomers.md – Odříznutá krajina). S `cellOk`
 * musí podmínku splnit každá buňka shluku (odříznutý shluk jen na suchá políčka kostry). Všechny
 * buňky shluku musí být uvnitř světa (`world` – ve hře `seatWorld`, world-skeleton.md – Hranice
 * po horách); políčka až nakonec (`lastResort`) jen, když bez nich místo není (`seatPasses`).
 * Plný svět = chyba.
 */
export function placeCluster(
  occupied: readonly OccupiedCell[],
  cluster: readonly GridCell[],
  request: PlacementRequest,
  cellOk: ((cell: GridCell) => boolean) | undefined,
  world: SeatWorld,
): { offset: GridCell; cells: GridCell[] } {
  const first = cluster[0];
  if (!first) throw new Error('Prázdný shluk vsí');
  const local = cluster.map((c) => ({ x: c.x - first.x, y: c.y - first.y }));
  // podmínka políčka s pamětí společnou pro oba průchody
  const ok = cellOk ? memoized(cellOk) : null;
  for (const shape of seatPasses(world)) {
    const seat = clusterOffset(occupied, local, request, ok, shape);
    if (seat)
      return { offset: seat, cells: local.map((l) => ({ x: seat.x + l.x, y: seat.y + l.y })) };
  }
  // Bez hranice by na prstenci `limit` bylo vždy volno; uvnitř hranice může být svět plný.
  throw new WorldFullError('Nenalezeno volné políčko mřížky světa');
}

/** Posun shluku `placeCluster` v jednom tvaru světa; null – v něm místo není. */
function clusterOffset(
  occupied: readonly OccupiedCell[],
  local: readonly GridCell[],
  request: PlacementRequest,
  ok: ((x: number, y: number) => boolean) | null,
  world: WorldShape,
): GridCell | null {
  const gap = placementGap(request);
  if (request.kind === 'independent' && searchesFarthest(request, occupied)) {
    // Svobodný: posun s největší vzdáleností shluku k ostatním, podmínka políčka až v tomto pořadí.
    for (const { cell: seat } of farthestOffsets(occupied, local, gap, world, request.seed)) {
      if (ok && !local.every((l) => ok(seat.x + l.x, seat.y + l.y))) continue;
      return seat;
    }
    return null;
  }
  const targets = placementTargets(request);
  const extent = local.reduce((m, l) => Math.max(m, cellDistance(l, { x: 0, y: 0 })), 0);
  const limit = searchLimit(occupied, targets, gap) + extent;
  // S podmínkou políčka (jen suchá políčka kostry – world-skeleton.md – Hustota a stejné podmínky)
  // může být vhodné až za obsazenými políčky: hledá se dál, nejvýš `WORLD.searchRings` prstenců.
  const maxRadius = Math.max(
    ok ? limit + WORLD.searchRings : limit,
    coveringRadius(targets, world.bounds) + extent,
  );
  // Obsazená políčka v množině; zakázané je to do `gap - 1` kroků od obsazeného.
  const keys = occupiedKeys(occupied);
  for (let radius = 0; radius <= maxRadius; radius++) {
    for (const target of targets) {
      for (const seat of ringCells(target, radius)) {
        let fits = true;
        for (const l of local) {
          if (!world.inside({ x: seat.x + l.x, y: seat.y + l.y })) {
            fits = false;
            break;
          }
          if (isBlocked(keys, seat.x + l.x, seat.y + l.y, gap)) {
            fits = false;
            break;
          }
        }
        // Podmínka políčka (drahá – výřez kostry) až po odstupu všech buněk.
        if (fits && ok)
          for (const l of local) {
            if (!ok(seat.x + l.x, seat.y + l.y)) {
              fits = false;
              break;
            }
          }
        if (fits) return seat;
      }
    }
  }
  return null;
}

/**
 * Volná políčka (odstup podle žádosti) v pořadí `placeCluster`, každé jednou, s poloměrem =
 * o kolik je políčko horší než nejlepší: pozvaný (a svobodný v prázdném světě) po prstencích kolem
 * cílů – poloměr = vzdálenost k nejbližšímu cíli, za prstencem, na kterém je vždy volno, ještě
 * `extraRings` prstenců (`placeSeat` – políčko musí mít i místo kostry); svobodný od nejvzdálenějších
 * (`farthestOffsets`) – poloměr = o kolik map je políčko blíž ostatním než nejvzdálenější volné.
 * Jeden tvar světa – políčka až nakonec (`SeatWorld.lastResort`) řeší volající průchody `seatPasses`.
 */
export function* freeCellsByRing(
  occupied: readonly OccupiedCell[],
  request: PlacementRequest,
  extraRings: number,
  world: WorldShape,
): Generator<{ cell: GridCell; radius: number }> {
  if (request.kind === 'independent' && searchesFarthest(request, occupied)) {
    const origin = [{ x: 0, y: 0 }];
    yield* farthestOffsets(occupied, origin, WORLD.independentGap, world, request.seed);
    return;
  }
  const targets = placementTargets(request);
  const gap = placementGap(request);
  const maxRadius = Math.max(
    searchLimit(occupied, targets, gap) + extraRings,
    coveringRadius(targets, world.bounds),
  );
  const keys = occupiedKeys(occupied);
  const seen = new Set<number>();
  for (let radius = 0; radius <= maxRadius; radius++) {
    for (const target of targets) {
      for (const cell of ringCells(target, radius)) {
        if (!world.inside(cell)) continue;
        if (isBlocked(keys, cell.x, cell.y, gap)) continue;
        const key = cellKey(cell.x, cell.y);
        // Políčko blíž jinému cíli už prošlo na menším prstenci.
        if (seen.has(key)) continue;
        seen.add(key);
        yield { cell, radius };
      }
    }
  }
}

/** Nejbližší volné políčko od cíle, které je od všech obsazených aspoň `gap` daleko. */
export function placeNewPlayer(
  occupied: readonly OccupiedCell[],
  request: PlacementRequest,
  world: SeatWorld,
): GridCell {
  return placeCluster(occupied, [{ x: 0, y: 0 }], request, undefined, world).offset;
}

/** Sůl hashe, který mezi políčky stejně daleko od ostatních rozhodne podle seedu hráče. */
const FAR_TIE_SALT = 0x66617231;

/** Pořadí shody políček stejně daleko od ostatních (svobodný nováček) – menší dřív. */
export function farTieKey(seed: number, cell: GridCell): number {
  return cellHash(seed | 0, FAR_TIE_SALT, cell.x, cell.y);
}

/** Vzdálenost ke vsím po políčkách obdélníku (obdélník vnitřku světa). */
interface DistanceField {
  /** Vzdálenost políčka k nejbližšímu obsazenému (u čtverce vzdálenosti jeho čtverec). */
  at(x: number, y: number): number;
}

/** Je políčko v obdélníku? */
function inRect(rect: CellRect, cell: GridCell): boolean {
  return cell.x >= rect.minX && cell.x <= rect.maxX && cell.y >= rect.minY && cell.y <= rect.maxY;
}

/**
 * Vzdálenost po prstencích (Čebyševova – v krocích mřížkou v 8 směrech) každého políčka obdélníku
 * k nejbližší vsi – jen pro odstup (`gap`). Dva průchody (Rosenfeld–Pfaltz) – pro šachovnicovou
 * vzdálenost přesné; vsi za obdélníkem vstoupí hodnotami na jeho okraji (každá nejkratší cesta
 * zvenku okrajem projde). ≈ 50 000 políček obdélníku vnitřku světa – pár milisekund.
 */
function ringDistanceField(occupied: readonly OccupiedCell[], rect: CellRect): DistanceField {
  const width = rect.maxX - rect.minX + 1;
  const height = rect.maxY - rect.minY + 1;
  const far = 2 ** 30;
  const dist = new Int32Array(width * height).fill(far);
  const outside: GridCell[] = [];
  for (const { cell } of occupied) {
    if (inRect(rect, cell)) dist[(cell.y - rect.minY) * width + cell.x - rect.minX] = 0;
    else outside.push(cell);
  }
  if (outside.length > 0)
    for (let j = 0; j < height; j++)
      for (let i = 0; i < width; i++) {
        if (j !== 0 && j !== height - 1 && i !== 0 && i !== width - 1) continue;
        const here = { x: i + rect.minX, y: j + rect.minY };
        let d = dist[j * width + i] as number;
        for (const o of outside) d = Math.min(d, cellDistance(here, o));
        dist[j * width + i] = d;
      }
  const relax = (k: number, i: number, j: number): void => {
    if (i < 0 || i >= width || j < 0 || j >= height) return;
    const d = (dist[j * width + i] as number) + 1;
    if (d < (dist[k] as number)) dist[k] = d;
  };
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const k = j * width + i;
      relax(k, i - 1, j);
      relax(k, i - 1, j - 1);
      relax(k, i, j - 1);
      relax(k, i + 1, j - 1);
    }
  for (let j = height - 1; j >= 0; j--)
    for (let i = width - 1; i >= 0; i--) {
      const k = j * width + i;
      relax(k, i + 1, j);
      relax(k, i + 1, j + 1);
      relax(k, i, j + 1);
      relax(k, i - 1, j + 1);
    }
  return { at: (x, y) => dist[(y - rect.minY) * width + x - rect.minX] as number };
}

/**
 * Čtverec skutečné (eukleidovské) vzdálenosti každého políčka obdélníku k nejbližší vsi – jen celá
 * čísla, bez odmocniny (Meijster, Roerdink, Hesselink 2000: sloupce, pak řádky s dolní obálkou
 * parabol; dělení jen celočíselné). Vsi za obdélníkem se dopočtou přímo (bývá jich nula).
 */
function squaredDistanceField(occupied: readonly OccupiedCell[], rect: CellRect): DistanceField {
  const width = rect.maxX - rect.minX + 1;
  const height = rect.maxY - rect.minY + 1;
  const none = 2 * Math.max(width, height); // víc než jakákoli vzdálenost ve sloupci
  const g = new Float64Array(width * height).fill(none);
  const outside: GridCell[] = [];
  let inside = 0;
  for (const { cell } of occupied) {
    if (inRect(rect, cell)) {
      g[(cell.x - rect.minX) * height + cell.y - rect.minY] = 0;
      inside++;
    } else outside.push(cell);
  }
  const d2 = new Float64Array(width * height).fill(Infinity);
  if (inside > 0) {
    // sloupce: vzdálenost k nejbližší vsi ve stejném sloupci (g[i * height + j], i = x, j = y)
    for (let i = 0; i < width; i++) {
      const c = i * height;
      for (let j = 1; j < height; j++)
        if ((g[c + j] as number) > (g[c + j - 1] as number) + 1)
          g[c + j] = (g[c + j - 1] as number) + 1;
      for (let j = height - 2; j >= 0; j--)
        if ((g[c + j] as number) > (g[c + j + 1] as number) + 1)
          g[c + j] = (g[c + j + 1] as number) + 1;
    }
    // řádky: min přes sloupce i z (x − i)² + g(i)²
    const s = new Int32Array(width);
    const t = new Int32Array(width);
    for (let j = 0; j < height; j++) {
      const gi = (i: number): number => g[i * height + j] as number;
      const f = (x: number, i: number): number => (x - i) * (x - i) + gi(i) * gi(i);
      const sep = (i: number, u: number): number =>
        Math.floor((u * u - i * i + gi(u) * gi(u) - gi(i) * gi(i)) / (2 * (u - i)));
      let q = 0;
      s[0] = 0;
      t[0] = 0;
      for (let u = 1; u < width; u++) {
        while (q >= 0 && f(t[q] as number, s[q] as number) > f(t[q] as number, u)) q--;
        if (q < 0) {
          q = 0;
          s[0] = u;
        } else {
          const w = 1 + sep(s[q] as number, u);
          if (w < width) {
            q++;
            s[q] = u;
            t[q] = w;
          }
        }
      }
      for (let u = width - 1; u >= 0; u--) {
        d2[j * width + u] = f(u, s[q] as number);
        if (u === t[q]) q--;
      }
    }
  }
  if (outside.length > 0)
    for (let j = 0; j < height; j++)
      for (let u = 0; u < width; u++) {
        let best = d2[j * width + u] as number;
        for (const o of outside) {
          const dx = u + rect.minX - o.x;
          const dy = j + rect.minY - o.y;
          best = Math.min(best, dx * dx + dy * dy);
        }
        d2[j * width + u] = best;
      }
  return { at: (x, y) => d2[(y - rect.minY) * width + x - rect.minX] as number };
}

/**
 * O kolik celých map je políčko se čtvercem vzdálenosti `d2` blíž ostatním než nejvzdálenější
 * (`best2`): nejmenší k ≥ 0, pro které √d2 + k ≥ √best2 – zaokrouhleno nahoru, jen celými čísly
 * ((√d2 + k)² ≥ best2 ⇔ 2k√d2 ≥ best2 − d2 − k², a to umocněné). Okno `placeSeat` „nejvýš o 1 mapu
 * blíž“ = k ≤ 1.
 */
export function mapsCloser(best2: number, d2: number): number {
  const reaches = (k: number): boolean => {
    const rest = best2 - d2 - k * k;
    return rest <= 0 || 4 * k * k * d2 >= rest * rest;
  };
  let k = Math.max(0, Math.floor(Math.sqrt(best2) - Math.sqrt(d2)) - 1);
  while (!reaches(k)) k++;
  while (k > 0 && reaches(k - 1)) k--;
  return k;
}

/**
 * Posuny shluku (místní souřadnice, první = (0, 0)) od nejvzdálenějšího od ostatních: vzdálenost
 * posunu = nejmenší skutečná vzdálenost jeho buněk k nejbližší vsi (čtverec v celých číslech –
 * `squaredDistanceField`). Jen posuny, kde jsou všechny buňky uvnitř světa (`world`, pole
 * vzdáleností nad jeho obdélníkem `bounds`) a aspoň `gap` od cizích políček po prstencích (odstup jako u hledání po prstencích –
 * `ringDistanceField`). Shodu rozhodne `farTieKey` (seed hráče), pak souřadnice. `radius` =
 * o kolik celých map je posun blíž ostatním než nejvzdálenější (`mapsCloser`, 0 = nejdál) – jako
 * prstenec u `freeCellsByRing`. Svět bez vsí nemá „nejdál“ – volající hledá od středu.
 */
export function* farthestOffsets(
  occupied: readonly OccupiedCell[],
  local: readonly GridCell[],
  gap: number,
  world: WorldShape,
  seed = 0,
): Generator<{ cell: GridCell; radius: number }> {
  const { bounds } = world;
  const rings = ringDistanceField(occupied, bounds);
  const squares = squaredDistanceField(occupied, bounds);
  const buckets = new Map<number, GridCell[]>();
  for (let y = bounds.minY; y <= bounds.maxY; y++)
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      let d2 = Infinity;
      let free = true;
      for (const l of local) {
        const c = { x: x + l.x, y: y + l.y };
        // vnitřek leží v obdélníku `bounds` – pole vzdáleností se čtou jen v něm
        if (!world.inside(c) || rings.at(c.x, c.y) < gap) {
          free = false;
          break;
        }
        d2 = Math.min(d2, squares.at(c.x, c.y));
      }
      if (!free) continue;
      const bucket = buckets.get(d2);
      if (bucket) bucket.push({ x, y });
      else buckets.set(d2, [{ x, y }]);
    }
  const order = [...buckets.keys()].sort((a, b) => b - a);
  const best2 = order[0];
  if (best2 === undefined) return;
  for (const d2 of order) {
    const keyed = (buckets.get(d2) ?? []).map((cell) => ({ cell, key: farTieKey(seed, cell) }));
    keyed.sort((a, b) => a.key - b.key || a.cell.x - b.cell.x || a.cell.y - b.cell.y);
    const radius = mapsCloser(best2, d2);
    for (const { cell } of keyed) yield { cell, radius };
  }
}

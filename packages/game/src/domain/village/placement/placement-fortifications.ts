import {
  cellSlopeAtWorld,
  CLIMB_SLOPE,
  type Landscape,
  type ObstacleLayer,
  surfaceAt,
} from '../../landscape';
import { steepGapAt } from '../../war/march-terrain';
import { WAR } from '../../war/rules-war';
import { squareCorners } from './square-grid';
import {
  bandPieces,
  spanPieces,
  fortBandPolygons,
  fortificationOutline,
  fortOutlineOf,
  fortShapeError,
  outlineBend,
  reservedBand,
  type FortOutline,
  type FortPieceRange,
} from '../fortification';
import { type TakenLand } from '../buildings/land-taken';
import { obstacleStatus, outcropUnder, squareObstacles } from '../core/obstacles';
import { ownedAt, freeShape } from './placement-geometry';
import { sacredInShape, unreservedTrees } from './placement-dwellings';
import {
  checkFootprintFree,
  DWELLING_LAND,
  OVERLAPS_DWELLING,
  OVERLAPS_DWELLING_SITE,
  takenLandUnder,
  takenLandWarning,
} from './placement-land';
import { withWarning } from './placement-fields';
import { type PlacementCheck, type PlacementVillage, fail } from './placement-types';
import { type Point, pointInPolygon, polygonsOverlap } from './polygon';
import { FORTIFICATIONS } from '../rules/rules-fortifications';
import { sacredSitesFor } from '../people/desecration';
import { tilesUnder } from './squares';
import type { FortKind } from '../types';

/** Důvody u kurzoru (fortifications.md – Obvod). */
export const FORT_OVER_BUILDING = 'Opevnění nevede přes obydlí.';
export const FORT_OVER_WATER = 'Opevnění nevede přes vodu.';
/**
 * Hradba nevede přes neprůchodný sráz (fortifications.md – Obvod, Sráz; Martin 21. 12. 2026) –
 * tentýž sráz, který nepřejde vojsko (`BASE_STEEP` mřížky pochodu) včetně úzkých mezer mezi srázy
 * (`BASE_GAP`; Martin 22. 12. 2026); konec čáry se o něj opírá.
 */
export const FORT_TOO_STEEP = 'Na srázu hradba stát nemůže.';
export const FORT_OVER_OUTCROP = 'Stojí tu skalní výchoz – ten osadníci neodstraní.';
export const FORT_TOUCHES = 'Opevnění se nesmí dotknout jiného.';
export const FORT_TOO_SMALL = 'Opevnění chce plochu aspoň 900 m².';
export const FORT_OUTSIDE = 'Opevnění musí ležet uvnitř krajiny sídla.';
export const FORT_BAD_POINTS = 'Neplatné body opevnění.';
export const FORT_TOO_FEW = 'Obvod chce aspoň 4 body.';
/** Otevřená čára (Opevnění opřené o terén) – nejméně 2 body. */
export const FORT_LINE_TOO_FEW = 'Hradba chce aspoň 2 body.';
export const FORT_SHARP = 'Tady je ohyb moc ostrý.';
export const FORT_CROSSING = 'Obvod se nesmí křížit.';
/** Vylepšení úseku – ohyb úseku je na cílový druh ostřejší než jeho nejmenší ohyb. */
export const FORT_BEND_KIND = 'Ohyb je na tento druh příliš ostrý.';

/** Kontrola opevnění – tvar a co se v pásu stane (prošlá kontrola; neprošlá s prázdnými údaji). */
export interface FortPlacementCheck extends PlacementCheck {
  /** Obvod (u neplatných bodů null). */
  outline: FortOutline | null;
  /** Překážky v pásu – osadníci je odstraní hned, dospělé stromy dají klády (forest.md). */
  obstacleIds: number[];
  /** Dospělé stromy v pásu, které nevyhradila jiná stavba – klády na hromadu. */
  clearedTrees: number;
  /** Kusy polí a sadů pod valem – z nich zmizí (fields.md – Pole jako krajina); plot a palisáda nic. */
  takenLand: TakenLand[];
}

const NONE = {
  outline: null,
  obstacleIds: [],
  clearedTrees: 0,
  takenLand: [],
};

/** Do jaké vzdálenosti se obvody dotýkají (m) – dotyk se počítá. */
const TOUCH_MARGIN_M = 0.05;

/**
 * Buňky mřížky pochodu (`WAR.march.cellM`, středy jako `marchTerrain`) se středem v některém
 * z mnohoúhelníků `polygons`, které jsou neprůchodný sráz – sklon buňky nad `CLIMB_SLOPE` měřený
 * stejně jako v mřížce pochodu (`cellSlopeAtWorld`), nebo úzká mezera mezi srázy (`steepGapAt`).
 * Vrací čtverce buněk vzestupně podle buňky.
 */
function steepCellsUnder(landscape: Landscape, polygons: readonly (readonly Point[])[]): Point[][] {
  const cellM = WAR.march.cellM;
  const extent = landscape.size * landscape.cellSizeM;
  const width = Math.round(extent / cellM);
  const origin = -extent / 2 + cellM / 2;
  const cells = new Set<number>();
  for (const polygon of polygons) {
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const p of polygon) {
      x0 = Math.min(x0, p[0]);
      x1 = Math.max(x1, p[0]);
      z0 = Math.min(z0, p[1]);
      z1 = Math.max(z1, p[1]);
    }
    const i0 = Math.max(0, Math.ceil((x0 - origin) / cellM));
    const i1 = Math.min(width - 1, Math.floor((x1 - origin) / cellM));
    const j0 = Math.max(0, Math.ceil((z0 - origin) / cellM));
    const j1 = Math.min(width - 1, Math.floor((z1 - origin) / cellM));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const c = j * width + i;
        if (cells.has(c)) continue;
        const x = origin + i * cellM;
        const z = origin + j * cellM;
        if (!pointInPolygon([x, z], polygon)) continue;
        if (cellSlopeAtWorld(landscape, x, z, cellM) > CLIMB_SLOPE || steepGapAt(landscape, c))
          cells.add(c);
      }
    }
  }
  const h = cellM / 2;
  return [...cells]
    .sort((a, b) => a - b)
    .map((c) => {
      const x = origin + (c % width) * cellM;
      const z = origin + Math.floor(c / width) * cellM;
      return [
        [x - h, z - h],
        [x + h, z - h],
        [x + h, z + h],
        [x - h, z + h],
      ];
    });
}

/**
 * Pás dílu přes křivku – val doplněný vně hradby (fortifications.md – Hradby a obrana, Druhy):
 * `outM` vně křivky a `inM` dovnitř (m).
 */
export interface FortBandSpan {
  outM: number;
  inM: number;
}

/** Lomená čára opevnění – uzavřený obvod (bez opakovaného prvního bodu), nebo otevřená čára. */
interface FortLine {
  line: readonly Point[];
  open: boolean;
}

/** Úsečky lomené čáry – uzavřená i s úsečkou z posledního bodu do prvního. */
function edgeCount(l: FortLine): number {
  return l.open ? Math.max(0, l.line.length - 1) : l.line.length;
}

/** Kříží se úsečky `a`–`b` a `c`–`d` (vlastním průsečíkem; dotyk hlídá vzdálenost)? */
function crosses(a: Point, b: Point, c: Point, d: Point): boolean {
  const side = (o: Point, p: Point, q: Point): number =>
    (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const d1 = side(c, d, a);
  const d2 = side(c, d, b);
  const d3 = side(a, b, c);
  const d4 = side(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** Nejmenší vzdálenost dvou lomených čar (m) – stačí vědět, jestli je pod `limit`. */
function closerThan(a: FortLine, b: FortLine, limit: number): boolean {
  const near = (p: Point, q0: Point, q1: Point): number => {
    const ex = q1[0] - q0[0];
    const ez = q1[1] - q0[1];
    const len2 = ex * ex + ez * ez;
    const t =
      len2 > 0 ? Math.min(1, Math.max(0, ((p[0] - q0[0]) * ex + (p[1] - q0[1]) * ez) / len2)) : 0;
    const dx = q0[0] + ex * t - p[0];
    const dz = q0[1] + ez * t - p[1];
    return dx * dx + dz * dz;
  };
  const l2 = limit * limit;
  const test = (from: FortLine, to: FortLine): boolean => {
    const edges = edgeCount(to);
    return from.line.some((p) => {
      for (let k = 0; k < edges; k++) {
        if (near(p, to.line[k]!, to.line[(k + 1) % to.line.length]!) <= l2) return true;
      }
      return false;
    });
  };
  return test(a, b) || test(b, a);
}

/**
 * Dotýkají se dvě opevnění? Dva uzavřené obvody jako dřív (překryv ploch – i jeden v druhém –
 * nebo blízkost čar). S otevřenou čárou (fortifications.md – Opevnění opřené o terén): čáry se
 * kříží, jsou si blíž než `limit`, nebo otevřená čára leží uvnitř uzavřeného obvodu – čára se
 * přes konec neobaluje a plochu nemá (návrh Clauda – nejpřímější obdoba obvodu).
 */
function linesTouch(a: FortLine, b: FortLine, limit: number): boolean {
  if (!a.open && !b.open) {
    return polygonsOverlap(a.line, b.line) || closerThan(a, b, limit);
  }
  if (closerThan(a, b, limit)) return true;
  const ea = edgeCount(a);
  const eb = edgeCount(b);
  for (let i = 0; i < ea; i++) {
    for (let j = 0; j < eb; j++) {
      if (
        crosses(
          a.line[i]!,
          a.line[(i + 1) % a.line.length]!,
          b.line[j]!,
          b.line[(j + 1) % b.line.length]!,
        )
      ) {
        return true;
      }
    }
  }
  // bez křížení leží čára celá uvnitř uzavřeného obvodu, nebo celá venku – stačí jeden bod
  if (!b.open && b.line.length >= 3 && a.line.length > 0 && pointInPolygon(a.line[0]!, b.line)) {
    return true;
  }
  return !a.open && a.line.length >= 3 && b.line.length > 0 && pointInPolygon(b.line[0]!, a.line);
}

/**
 * Obvody jiných opevnění vsi, kterých se obvod `outline` dotkne (nebo leží uvnitř, či kolem) –
 * prázdné, když se nedotkne ničeho. `outM` – pás přes křivku ven po celém obvodu, `pieces` – kusy
 * vyhrazeného pásu jen části obvodu (mezera stavěná znovu). Otevřené čáry (kandidát i jiná
 * opevnění) se přes konec neobalují (`linesTouch`).
 */
function touchedOther(
  landscape: Landscape,
  village: PlacementVillage | null,
  outline: FortOutline,
  outM = 0,
  pieces: readonly Point[][] = [],
): Point[][] {
  const others = village?.fortifications ?? [];
  const mine: FortLine = { line: outline.polyline, open: outline.open };
  return others.flatMap((f) => {
    const other = fortOutlineOf(landscape, f);
    if (!other) return [];
    const theirs: FortLine = { line: other.polyline, open: other.open };
    const touches =
      linesTouch(mine, theirs, TOUCH_MARGIN_M + outM) ||
      pieces.some((p) => linesTouch({ line: p, open: false }, theirs, TOUCH_MARGIN_M));
    return touches ? [other.polyline] : [];
  });
}

/** Leží pás uvnitř krajiny sídla? */
function bandInside(landscape: Landscape, band: readonly Point[][]): boolean {
  const half = (landscape.size * landscape.cellSizeM) / 2;
  const eps = 1e-6;
  return band.every((polygon) =>
    polygon.every(([x, z]) => Math.abs(x) <= half + eps && Math.abs(z) <= half + eps),
  );
}

/** Políčka vody pod mnohoúhelníky pásu. */
function waterTilesUnder(landscape: Landscape, polygons: readonly Point[][]): Set<number> {
  const waterTiles = new Set<number>();
  for (const polygon of polygons) {
    for (const t of tilesUnder(landscape, polygon)) {
      if (surfaceAt(landscape, t % landscape.size, Math.floor(t / landscape.size)) === 'water') {
        waterTiles.add(t);
      }
    }
  }
  return waterTiles;
}

/** Vyhrazený pás druhu `kind` po celé křivce `outline` (nové opevnění). */
function wholeReservedBand(outline: FortOutline, kind: FortKind): Point[][] {
  const reserved = reservedBand(kind);
  return outline.segmentStarts
    .slice(1)
    .flatMap((_, index) =>
      spanPieces(outline, -reserved.outM, reserved.inM, index).map((p) => p.corners),
    );
}

/**
 * Důvod, proč nová otevřená čára druhu `kind` přes `points` nemůže stát jen kvůli terénu – pás
 * mimo krajinu, na vodě nebo na srázu (stejné kontroly a pořadí jako `checkFortificationPlacement`
 * s vyhrazeným pásem); jinak null (i čára bez tvaru – tu odmítne celá kontrola). Čistá funkce
 * krajiny – návrh správce si ji pamatuje (`stewardOpenFortProposal`).
 */
export function openFortTerrainReason(
  landscape: Landscape,
  points: readonly Point[],
  kind: FortKind,
): string | null {
  const outline = fortificationOutline(points, kind, true);
  if (!outline) return null;
  const checked = wholeReservedBand(outline, kind);
  if (!bandInside(landscape, checked)) return FORT_OUTSIDE;
  if (waterTilesUnder(landscape, checked).size > 0) return FORT_OVER_WATER;
  return steepCellsUnder(landscape, checked).length > 0 ? FORT_TOO_STEEP : null;
}

/**
 * Překážela by si nová otevřená čára druhu `kind` přes `points` s některou z otevřených čar
 * `others` téhož druhu, až se založí? Dotyk křivek jako v `checkFortificationPlacement`
 * (`touchedOther` s vyhrazeným pásem ven), nebo překryv vyhrazených pásů – strana vnitřku se určí
 * až při založení, pás se proto bere na obě strany křivky. Návrh správce tím hlídá čáry téhož
 * návrhu (`stewardOpenFortProposal`) – založená čára pásem brání další („Stojí tu opevnění.“).
 */
export function openFortsClash(
  landscape: Landscape,
  points: readonly Point[],
  kind: FortKind,
  others: readonly (readonly Point[])[],
): boolean {
  const outline = fortificationOutline(points, kind, true);
  if (!outline) return false;
  const reserved = reservedBand(kind);
  const half = Math.max(reserved.inM, reserved.outM);
  const bandOf = (line: FortOutline): Point[][] =>
    line.segmentStarts
      .slice(1)
      .flatMap((_, index) => spanPieces(line, -half, half, index).map((p) => p.corners));
  const village = {
    fortifications: others.map((line, k) => ({ id: -1 - k, points: line, open: true, kind })),
  } as unknown as PlacementVillage;
  if (touchedOther(landscape, village, outline, reserved.outM).length > 0) return true;
  const mine = bandOf(outline);
  return others.some((line) => {
    const other = fortificationOutline(line, kind, true);
    return other !== null && bandOf(other).some((b) => mine.some((m) => polygonsOverlap(m, b)));
  });
}

/** Jsou body ze vstupu platné – konečná čísla, nejvýš `FORTIFICATIONS.outline.maxPoints`? */
export function validFortPoints(points: readonly Point[]): boolean {
  return (
    Array.isArray(points) &&
    points.length <= FORTIFICATIONS.outline.maxPoints &&
    points.every(
      (p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]),
    )
  );
}

/**
 * Smí obvod přes body `points` nést opevnění druhu `kind`? Tvar (nejméně 4 body, ohyb ne ostřejší
 * než nejmenší poloměr druhu, nekříží se, plocha aspoň 900 m²), nedotýká se jiného opevnění; pás
 * uvnitř krajiny, ne přes vodu, stavby (`checkFootprintFree` – pole, sad a les vsi smí), skalní
 * výchoz ani posvátný dub a háj. Překážky v pásu osadníci odstraní (díly polí a sadu pod plotem
 * a palisádou nechají poli), val a široké hradby vezmou kusy polí a sadů pod pásem (`takenLand`,
 * varování „Pole se zmenší“). `only` – stojící obvod, kontrola jen dílů (vylepšení, doplnění valu):
 * šířka pásu dovnitř, nebo pás přes křivku (`FortBandSpan` – val vně hradby); ohyb jen v dílech
 * `only`, s `bendRanges` jen v těchto kusech obvodu (kus dílu s branou). `reserve` (výchozí bez
 * `only` – nové opevnění): krajina, voda, stavby, skalní výchoz, posvátné místo a dotyk s jiným
 * opevněním v celém vyhrazeném pásu druhu (`reservedBand`, i ven přes křivku – Martin 12. 12.
 * 2026: „stavba opevnění ať je rovnou tak široká, aby se tam vešly všechna pozdější vylepšení“);
 * kusy obvodu (`FortPieceRange` – mezera stavěná znovu, úsek vedený jinudy) totéž jen v těchto
 * kusech, jinde pás `only`. Překážky a díly polí bere jen pás, jak se postaví. Vyhrazený pás
 * (nové opevnění, kusy obvodu) nesmí vést přes neprůchodný sráz (`FORT_TOO_STEEP` –
 * `steepCellsUnder`, stejné měření jako mřížka pochodu); pás `only` stojícího úseku sráz nehlídá.
 * `open` – otevřená čára (`Fortification.open`, fortifications.md – Opevnění opřené o terén): body
 * v zadaném pořadí (pás vpravo), nejméně 2 body, plocha se nehlídá; ostatní kontroly stejné jako u obvodu. Stav
 * nemění.
 */
export function checkFortificationPlacement(
  landscape: Landscape,
  village: PlacementVillage | null,
  obstacles: ObstacleLayer,
  points: readonly Point[],
  kind: FortKind,
  only?: ReadonlyMap<number, number | FortBandSpan>,
  bendRanges?: readonly (readonly [number, number])[],
  reserve: boolean | readonly FortPieceRange[] = only === undefined,
  open = false,
): FortPlacementCheck {
  if (!validFortPoints(points)) return { ...fail(FORT_BAD_POINTS), ...NONE };
  const outline = fortificationOutline(points, kind, open);
  const tooFew = open ? FORT_LINE_TOO_FEW : FORT_TOO_FEW;
  const shaped = { ...NONE, outline };
  if (outline && only) {
    // vylepšení úseku: obvod už stojí – ohyb cílového druhu jen v dílech úseku
    const minBend = FORTIFICATIONS.minBendM[kind];
    const bend = outlineBend(outline, minBend, new Set(only.keys()), bendRanges);
    if (bend.radiusM < minBend - 1e-6) {
      return { ...fail(FORT_BEND_KIND, { points: [{ x: bend.at[0], z: bend.at[1] }] }), ...shaped };
    }
  }
  const shape = only ? null : fortShapeError(outline);
  if (shape) {
    const where = shape.at ? { points: [{ x: shape.at[0], z: shape.at[1] }] } : undefined;
    const reason =
      shape.error === 'too-few'
        ? tooFew
        : shape.error === 'sharp'
          ? FORT_SHARP
          : shape.error === 'crossing'
            ? FORT_CROSSING
            : FORT_TOO_SMALL;
    return { ...fail(reason, where), ...shaped };
  }
  if (!outline) return { ...fail(tooFew), ...NONE };
  const band = only
    ? [...only].flatMap(([index, width]) =>
        (typeof width === 'number'
          ? bandPieces(outline, width, index)
          : spanPieces(outline, -width.outM, width.inM, index)
        ).map((p) => p.corners),
      )
    : fortBandPolygons(outline);
  // vyhrazený pás druhu – kontroluje se celý (u kusů obvodu jen v nich), staví se jen `band`
  const reserved = reservedBand(kind);
  const ranges: readonly FortPieceRange[] =
    reserve === true
      ? outline.segmentStarts
          .slice(1)
          .map((_, index) => ({ index, fromM: -Infinity, toM: Infinity }))
      : reserve === false
        ? []
        : reserve;
  const reservedPieces = ranges.flatMap((r) =>
    spanPieces(outline, -reserved.outM, reserved.inM, r.index, r.fromM, r.toM).map(
      (p) => p.corners,
    ),
  );
  const checked = reserve === true ? reservedPieces : [...band, ...reservedPieces];
  if (!bandInside(landscape, checked)) return { ...fail(FORT_OUTSIDE), ...shaped };
  // val vně hradby (i vyhrazený) se nesmí dotknout jiného opevnění ani vnějším okrajem
  const outM = Math.max(
    0,
    reserve === true ? reserved.outM : 0,
    ...[...(only?.values() ?? [])].map((w) => (typeof w === 'number' ? 0 : w.outM)),
  );
  const touched = touchedOther(
    landscape,
    village,
    outline,
    outM,
    reserve === true ? [] : reservedPieces,
  );
  if (touched.length > 0) {
    return { ...fail(FORT_TOUCHES, { footprints: touched }), ...shaped };
  }
  const waterTiles = waterTilesUnder(landscape, checked);
  if (waterTiles.size > 0) {
    const footprints = [...waterTiles]
      .sort((a, b) => a - b)
      .map((t) =>
        squareCorners(landscape, undefined, {
          x: t % landscape.size,
          y: Math.floor(t / landscape.size),
        }),
      );
    return { ...fail(FORT_OVER_WATER, { footprints }), ...shaped };
  }
  // sráz, který nepřejde vojsko, neunese ani hradbu – čára se o něj jen opře koncem; hlídá se
  // nová zem (vyhrazený pás nového opevnění a kusů vedených znovu), stojící úsek při vylepšení ne
  const steep = steepCellsUnder(landscape, reserve === true ? checked : reservedPieces);
  if (steep.length > 0) return { ...fail(FORT_TOO_STEEP, { footprints: steep }), ...shaped };
  const shapes = checked.map(freeShape);
  const free = checkFootprintFree(landscape, village, shapes, DWELLING_LAND);
  if (!free.ok) {
    const overDwelling =
      free.reason === OVERLAPS_DWELLING || free.reason === OVERLAPS_DWELLING_SITE;
    return {
      ...(overDwelling ? fail(FORT_OVER_BUILDING, free.where) : free),
      ...shaped,
    };
  }
  const status = obstacleStatus(village?.obstacleChanges);
  if (checked.some((polygon) => outcropUnder(obstacles, status, polygon))) {
    return { ...fail(FORT_OVER_OUTCROP), ...shaped };
  }
  const sites = sacredSitesFor(village, obstacles);
  for (const shape of shapes) {
    const sacred = sacredInShape(landscape, obstacles, sites, shape);
    if (sacred.groveTiles.length > 0) {
      return { ...fail('Roste tu posvátný dubový háj – ten vesničané nevykácejí.'), ...shaped };
    }
    if (sacred.oaks.length > 0) {
      return { ...fail('Stojí tu posvátný dub – ten vesničané nepokácí.'), ...shaped };
    }
  }
  // val a široké hradby (s ochozem, roštová, komorová – pás 5,5–8 m; návrh Clauda) vezmou kusy
  // polí a sadů pod pásem; plot a palisáda stojí na mezi – díl zůstane i se svými překážkami
  // (patří poli a sadu)
  const takes = kind !== 'fence' && kind !== 'palisade';
  const takenLand = takes ? takenLandUnder(landscape, village, band) : [];
  const onCrops = takes ? null : ownedAt(landscape, village, ['field', 'orchard']);
  const ids = new Set<number>();
  const treeIds = new Set<number>();
  // obdélníky pásu se v rozích překrývají – překážka se počítá jednou
  for (const polygon of band) {
    const tally = squareObstacles(obstacles, status, polygon, sites.protectedTrees, {
      ...(onCrops ? { layerOwned: onCrops } : {}),
    });
    for (const id of tally.ids) ids.add(id);
    for (const id of tally.treeIds) treeIds.add(id);
  }
  return {
    ...withWarning(takenLandWarning(landscape, village, takenLand)),
    outline,
    obstacleIds: [...ids].sort((a, b) => a - b),
    clearedTrees: unreservedTrees(village, [...treeIds]),
    takenLand,
  };
}

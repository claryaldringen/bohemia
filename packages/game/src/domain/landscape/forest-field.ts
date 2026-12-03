import { createNoise2D } from 'simplex-noise';
import { SLOPE_GRID_PER_TILE, slopeGrid, STEEP_SLOPE } from './steep';
import { SURFACE_CODES, type Landscape } from './types';

/** Bodů sítě na stranu políčka (≈ 3,75 m) – stejně jako splat mapa terénu. */
const POINTS_PER_TILE = 4;
/** Poloměr krabicového rozmazání masky lesa (body sítě); dva průchody ≈ Gaussovo σ 7,5 m. */
const BLUR_RADIUS = 2;
/** Zvlnění hranice: šum ve dvou měřítkách (m) a jeho síla vůči rozmazané masce 0–1. */
const WAVE_LARGE_M = 32;
const WAVE_SMALL_M = 11;
const WAVE_LARGE = 0.16;
const WAVE_SMALL = 0.07;
/**
 * Sráz je pro pole lesa „mimo les“ (landscape.md – Sráz je skála; Martin 1. 12. 2026: „pravidlo
 * pro okraj lesa by mělo platit i na hrnách té stěny“): hranice lesa vede tolik metrů (m) před
 * hranou srázu – k hraně řidší lem okraje, za hranicí 2–3 řady 3D stromů, pak vnitřek lesa.
 */
const STEEP_EDGE_M = 4;

/**
 * Hladká hranice lesa – podle ní stojí stromy vrstvy překážek (okraj lesa, impostory, lem)
 * a kreslí se les ve scéně. Herní data políček se nemění. Změna tohoto pole po ostrém spuštění
 * = nová verze vrstvy překážek (stromy by se posunuly).
 */
export interface ForestField {
  /** Bodů na stranu; bod (i, j) leží ve středu buňky sítě přes celou krajinu. */
  resolution: number;
  /** Znaménková vzdálenost od hranice lesa (m): kladná v lese, záporná mimo něj. */
  distance: Float32Array;
  /** Vzdálenost od hranice (m) kdekoli – bilineárně mezi body sítě. */
  distanceAt(worldX: number, worldZ: number): number;
}

/** Volby pole lesa. */
export interface ForestFieldOptions {
  /** Zapamatovat pole (výchozí true) – scéna ano, vrstva překážek ne (viz `fieldCache`). */
  remember?: boolean;
  /**
   * Sráz nad `STEEP_SLOPE` (`steep.ts`) je mimo les – okraj lesa i na hranách srázu (vrstva
   * překážek 2, `STEEP_EDGE_M`). Výchozí false: pole jen z lesních políček (vrstva 1, pěšiny,
   * válka).
   */
  steepEdge?: boolean;
}

/**
 * Pole lesa: maska lesních políček se rozmaže (zaoblí rohy a schody), zvlní šumem a z hranice
 * na úrovni 0,5 se spočítá znaménková vzdálenost. Hranice zůstává do zhruba třetiny políčka
 * od hran políček – herní plocha lesa a vykreslený les se tak téměř kryjí. S `steepEdge` je
 * navíc sráz mimo les (`withSteepEdge`); políčka lesa se tím nemění.
 */
export function buildForestField(l: Landscape, options: ForestFieldOptions = {}): ForestField {
  const remember = options.remember ?? true;
  let plain = fieldCache.get(l.surface);
  if (!plain) {
    plain = computeForestField(l);
    if (remember) fieldCache.set(l.surface, plain);
  }
  if (!options.steepEdge) return plain;
  // sráz závisí i na výškách – shoda obsahu (scéna a vrstva překážek mají různá pole výšek
  // se stejnými hodnotami, `transferPrecision`)
  const known = steepFieldCache.get(l.surface);
  if (known && sameValues(known.heights, l.heights)) return known.field;
  const field = withSteepEdge(l, plain);
  if (remember) steepFieldCache.set(l.surface, { heights: l.heights, field });
  return field;
}

/**
 * Mezipaměť podle pole povrchu: pole lesa závisí jen na povrchu políček (a mřížce). Scéna si ho
 * zapamatuje (`remember`, výchozí) a vrstva překážek ho pak jen převezme – i když dostane jiný
 * objekt krajiny se stejným povrchem (`transferPrecision`). Vrstva překážek sama si ho
 * nepamatuje: na serveru by jinak ≈ 1 MB pole lesa žilo s každou krajinou v mezipaměti.
 */
const fieldCache = new WeakMap<Uint8Array, ForestField>();
/** Mezipaměť pole se srázem (`steepEdge`) – podle povrchu, platí jen pro stejné výšky. */
const steepFieldCache = new WeakMap<Uint8Array, { heights: Float32Array; field: ForestField }>();

function sameValues(a: Float32Array, b: Float32Array): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function computeForestField(l: Landscape): ForestField {
  const n = l.size * POINTS_PER_TILE;
  const extent = l.size * l.cellSizeM;
  const step = extent / n;
  const half = extent / 2;

  let mask: Float32Array = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const tile = Math.floor(j / POINTS_PER_TILE) * l.size + Math.floor(i / POINTS_PER_TILE);
      mask[j * n + i] = l.surface[tile] === SURFACE_CODES.forest ? 1 : 0;
    }
  }
  for (let pass = 0; pass < 2; pass++) mask = boxBlur(boxBlur(mask, n, 1, 0), n, 0, 1);

  const wave = createNoise2D(seededRandom(0x5eed));
  const value = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -half + (i + 0.5) * step;
      const z = -half + (j + 0.5) * step;
      value[j * n + i] =
        mask[j * n + i]! -
        0.5 +
        WAVE_LARGE * wave(x / WAVE_LARGE_M, z / WAVE_LARGE_M) +
        WAVE_SMALL * wave(x / WAVE_SMALL_M + 40, z / WAVE_SMALL_M - 17);
    }
  }

  return fieldOf(signedDistance(value, n, step), n, extent);
}

/** Pole ze vzdáleností v bodech sítě – mezi nimi bilineárně. */
function fieldOf(distance: Float32Array, n: number, extent: number): ForestField {
  const step = extent / n;
  const half = extent / 2;
  const distanceAt = (worldX: number, worldZ: number): number => {
    const fi = Math.min(n - 1, Math.max(0, (worldX + half) / step - 0.5));
    const fj = Math.min(n - 1, Math.max(0, (worldZ + half) / step - 0.5));
    const i0 = Math.min(n - 2, Math.floor(fi));
    const j0 = Math.min(n - 2, Math.floor(fj));
    const ti = fi - i0;
    const tj = fj - j0;
    const d = (i: number, j: number): number => distance[j * n + i]!;
    const top = d(i0, j0) + (d(i0 + 1, j0) - d(i0, j0)) * ti;
    const bottom = d(i0, j0 + 1) + (d(i0 + 1, j0 + 1) - d(i0, j0 + 1)) * ti;
    return top + (bottom - top) * tj;
  };
  return { resolution: n, distance, distanceAt };
}

/**
 * Pole lesa se srázem mimo les (landscape.md – Sráz je skála): vzdálenost bodu = menší ze
 * vzdálenosti k hranici lesa a ke srázu zmenšené o `STEEP_EDGE_M`. Sráz je sklon nad
 * `STEEP_SLOPE` stejným měřením jako `isSteepAt` (`slopeGrid` v bodech mřížky sklonu,
 * do bodu pole bilineárně – hranice srázu je hladká, ne po buňkách mřížky). Bez srázu pole beze
 * změny.
 */
function withSteepEdge(l: Landscape, plain: ForestField): ForestField {
  const per = SLOPE_GRID_PER_TILE;
  const gridN = (l.size - 1) * per + 1;
  const slope = slopeGrid(l);
  if (!slope.some((s) => s > STEEP_SLOPE)) return plain;

  const n = plain.resolution;
  const extent = l.size * l.cellSizeM;
  // bod pole (i, j) leží v mřížce sklonu na (i + 0,5) · per / POINTS_PER_TILE − per / 2
  const toGrid = (k: number): number =>
    Math.min(gridN - 1, Math.max(0, ((k + 0.5) * per) / POINTS_PER_TILE - per / 2));
  const s = (a: number, b: number): number => slope[b * gridN + a]!;
  const value = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    const gj = toGrid(j);
    const j0 = Math.min(gridN - 2, Math.floor(gj));
    const tj = gj - j0;
    for (let i = 0; i < n; i++) {
      const gi = toGrid(i);
      const i0 = Math.min(gridN - 2, Math.floor(gi));
      const ti = gi - i0;
      const top = s(i0, j0) + (s(i0 + 1, j0) - s(i0, j0)) * ti;
      const bottom = s(i0, j0 + 1) + (s(i0 + 1, j0 + 1) - s(i0, j0 + 1)) * ti;
      value[j * n + i] = STEEP_SLOPE - (top + (bottom - top) * tj);
    }
  }
  const fromSteep = signedDistance(value, n, extent / n);
  const distance = new Float32Array(n * n);
  for (let k = 0; k < distance.length; k++) {
    distance[k] = Math.min(plain.distance[k]!, fromSteep[k]! - STEEP_EDGE_M);
  }
  return fieldOf(distance, n, extent);
}

/** Krabicové rozmazání v jednom směru (dx, dy), okraje se opakují. */
function boxBlur(src: Float32Array, n: number, dx: number, dy: number): Float32Array {
  const out = new Float32Array(n * n);
  const width = 2 * BLUR_RADIUS + 1;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let k = -BLUR_RADIUS; k <= BLUR_RADIUS; k++) {
        const ii = Math.min(n - 1, Math.max(0, i + k * dx));
        const jj = Math.min(n - 1, Math.max(0, j + k * dy));
        sum += src[jj * n + ii]!;
      }
      out[j * n + i] = sum / width;
    }
  }
  return out;
}

/**
 * Znaménková vzdálenost (m) od nulové hladiny pole: body u hranice dostanou vzdálenost
 * k průsečíku hladiny se spojnicí k sousedovi (hranice tak není schodovitá po buňkách sítě),
 * dál se šíří chamfer vzdáleností.
 */
function signedDistance(value: Float32Array, n: number, step: number): Float32Array {
  const unsigned = new Float32Array(n * n).fill(Infinity);
  const at = (i: number, j: number): number =>
    value[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))]!;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const v = at(i, j);
      for (const w of [at(i + 1, j), at(i - 1, j), at(i, j + 1), at(i, j - 1)]) {
        if (w > 0 === v > 0) continue;
        // Lineárně mezi body: dvojice na opačných stranách hranice má součet vzdáleností = krok.
        const toCrossing = (Math.abs(v) / (Math.abs(v) + Math.abs(w))) * step;
        unsigned[j * n + i] = Math.min(unsigned[j * n + i]!, toCrossing);
      }
    }
  }

  const diagonal = step * Math.SQRT2;
  const relax = (k: number, i: number, j: number, di: number, dj: number, cost: number): void => {
    const ni = i + di;
    const nj = j + dj;
    if (ni < 0 || nj < 0 || ni >= n || nj >= n) return;
    unsigned[k] = Math.min(unsigned[k]!, unsigned[nj * n + ni]! + cost);
  };
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      relax(k, i, j, -1, 0, step);
      relax(k, i, j, 0, -1, step);
      relax(k, i, j, -1, -1, diagonal);
      relax(k, i, j, 1, -1, diagonal);
    }
  }
  for (let j = n - 1; j >= 0; j--) {
    for (let i = n - 1; i >= 0; i--) {
      const k = j * n + i;
      relax(k, i, j, 1, 0, step);
      relax(k, i, j, 0, 1, step);
      relax(k, i, j, 1, 1, diagonal);
      relax(k, i, j, -1, 1, diagonal);
    }
  }

  const signed = new Float32Array(n * n);
  for (let k = 0; k < signed.length; k++) {
    // Krajina úplně bez lesa (nebo jen z lesa) nemá hranici – vzdálenost je „nekonečná“.
    const d = Number.isFinite(unsigned[k]!) ? unsigned[k]! : n * step;
    signed[k] = value[k]! > 0 ? d : -d;
  }
  return signed;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0;
    return state / 4294967296;
  };
}

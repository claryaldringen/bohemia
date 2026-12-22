import { length2 } from './det-math';
import type { Landscape } from './types';
import { heightAtWorld } from './world';

// Sráz a neprůchodný svah (landscape.md – Sráz je skála; paths.md – Cena chůze): dvě meze sklonu
// pro celou hru. Svah prudší než `STEEP_SLOPE` je holá skála – neroste na něm strom ani keř
// (vrstva překážek) a scéna ho kreslí skalní texturou. Už svah prudší než `CLIMB_SLOPE` je
// neprůchodný – pěšina, vůz, vesničan, vojsko ani výprava tudy neprojdou (les tam roste).
// Jen deterministická matematika (det-math) – počítá server i prohlížeč.

/**
 * Mez srázu (m/m, herní výšky): prudší svah je skála (Martin 1. 12. 2026: „pokud je tam
 * takovýhle sráz, měly by tam být skály“). 0,45 m/m ≈ 24° ≈ 6,75 m na políčko 15 m; scéna kreslí
 * výšky převýšené ×3 (`HEIGHT_SCALE`), tam je to ≈ 53,5°. Neprůchodná je skála i mírnější svah
 * nad `CLIMB_SLOPE`.
 */
export const STEEP_SLOPE = 0.45;

/**
 * Mez neprůchodného svahu (m/m, herní výšky): prudší svah ještě není skála, ale nevyleze se na
 * něj – nevede tudy pěšina ani pevná cesta, neprojde vesničan, vojsko na pochodu ani výprava
 * vojvody (Martin 2. 12. 2026: „tenhle svah ještě není dost prudký, aby to byla skála, ale je
 * dostatečně prudký aby se na něj nedalo vylézt“, „Pěšina by na takovém svahu neměla jít
 * postavit. Takže ani vesničané ne“). Návrh Clauda 0,30 m/m ≈ 17° ≈ 4,5 m na políčko 15 m, ve
 * scéně s převýšením ×3 ≈ 42°; les tam roste. Měří se stejně jako sráz (`slopeAtGrid`).
 */
export const CLIMB_SLOPE = 0.3;

/** Bodů mřížky sklonu na políčko – mřížka pěšin, body sítě vykreslení scény (≈ 3,75 m). */
export const SLOPE_GRID_PER_TILE = 4;

/** Výšky krajiny, ze kterých se počítá sklon – i terén před hotovou krajinou (nájezd k brodu). */
export type SlopeGround = Pick<Landscape, 'size' | 'cellSizeM' | 'heights'>;

/** Index políčka krajiny (souřadnice oříznuté na krajinu). */
function tileIndex(l: SlopeGround, tx: number, ty: number): number {
  return Math.min(l.size - 1, Math.max(0, ty)) * l.size + Math.min(l.size - 1, Math.max(0, tx));
}

function tileHeight(l: SlopeGround, x: number, y: number): number {
  return l.heights[tileIndex(l, x, y)]!;
}

/**
 * Výška bodu mřížky sklonu (= mřížky pěšin) – bilineárně mezi středy políček (zlomky po
 * čtvrtinách – přesně). Bod (0, 0) je střed políčka (0, 0), mimo krajinu se ořízne.
 */
export function slopeGridHeight(l: SlopeGround, gi: number, gj: number): number {
  const per = SLOPE_GRID_PER_TILE;
  const ci = Math.min((l.size - 1) * per, Math.max(0, gi));
  const cj = Math.min((l.size - 1) * per, Math.max(0, gj));
  const tx = Math.min(l.size - 2, Math.floor(ci / per));
  const ty = Math.min(l.size - 2, Math.floor(cj / per));
  const fx = (ci - tx * per) / per;
  const fy = (cj - ty * per) / per;
  const top = tileHeight(l, tx, ty) + (tileHeight(l, tx + 1, ty) - tileHeight(l, tx, ty)) * fx;
  const bottom =
    tileHeight(l, tx, ty + 1) + (tileHeight(l, tx + 1, ty + 1) - tileHeight(l, tx, ty + 1)) * fx;
  return top + (bottom - top) * fy;
}

/**
 * Sklon (m/m) v bodě mřížky sklonu – středové rozdíly přes sousední body (jako cena chůze
 * pěšin, `buildPathTerrain`).
 */
export function slopeAtGrid(l: SlopeGround, gi: number, gj: number): number {
  const step = l.cellSizeM / SLOPE_GRID_PER_TILE;
  const gx = (slopeGridHeight(l, gi + 1, gj) - slopeGridHeight(l, gi - 1, gj)) / (2 * step);
  const gz = (slopeGridHeight(l, gi, gj + 1) - slopeGridHeight(l, gi, gj - 1)) / (2 * step);
  return length2(gx, gz);
}

/**
 * Sklon (m/m) ve všech bodech mřížky sklonu – bod (gi, gj) na indexu gj · n + gi, kde
 * n = (size − 1) · `SLOPE_GRID_PER_TILE` + 1. Stejné hodnoty jako `slopeAtGrid` (výšky bodů se
 * jen spočtou jednou – pole lesa se srázem, `forest-field.ts`).
 */
export function slopeGrid(l: SlopeGround): Float64Array {
  const n = (l.size - 1) * SLOPE_GRID_PER_TILE + 1;
  const heights = new Float64Array(n * n);
  for (let gj = 0; gj < n; gj++) {
    for (let gi = 0; gi < n; gi++) heights[gj * n + gi] = slopeGridHeight(l, gi, gj);
  }
  // mimo mřížku oříznout – jako `slopeGridHeight`
  const h = (gi: number, gj: number): number =>
    heights[Math.min(n - 1, Math.max(0, gj)) * n + Math.min(n - 1, Math.max(0, gi))]!;
  const step = l.cellSizeM / SLOPE_GRID_PER_TILE;
  const slope = new Float64Array(n * n);
  for (let gj = 0; gj < n; gj++) {
    for (let gi = 0; gi < n; gi++) {
      const gx = (h(gi + 1, gj) - h(gi - 1, gj)) / (2 * step);
      const gz = (h(gi, gj + 1) - h(gi, gj - 1)) / (2 * step);
      slope[gj * n + gi] = length2(gx, gz);
    }
  }
  return slope;
}

/**
 * Sklon (m/m) v bodě světa – v nejbližším bodě mřížky sklonu, tedy v buňce mřížky pěšin, kam
 * bod patří: strom nestojí tam, kudy pěšina neprojde kvůli srázu.
 */
export function slopeAtWorld(l: Landscape, x: number, z: number): number {
  const step = l.cellSizeM / SLOPE_GRID_PER_TILE;
  const origin = (-l.size * l.cellSizeM) / 2 + l.cellSizeM / 2;
  const n = (l.size - 1) * SLOPE_GRID_PER_TILE;
  const gi = Math.min(n, Math.max(0, Math.round((x - origin) / step)));
  const gj = Math.min(n, Math.max(0, Math.round((z - origin) / step)));
  return slopeAtGrid(l, gi, gj);
}

/**
 * Sklon (m/m) buňky o straně `cellM` se středem v bodě světa – středové rozdíly výšky přes buňku.
 * Tak sráz měří mřížka pochodu (`marchTerrain` – buňka nad `CLIMB_SLOPE` je neprůchodná) a stejně
 * ho hlídá umístění hradby (`checkFortificationPlacement`).
 */
export function cellSlopeAtWorld(l: Landscape, x: number, z: number, cellM: number): number {
  const d = cellM / 2;
  const gx = (heightAtWorld(l, x + d, z) - heightAtWorld(l, x - d, z)) / cellM;
  const gz = (heightAtWorld(l, x, z + d) - heightAtWorld(l, x, z - d)) / cellM;
  return length2(gx, gz);
}

/** Bod světa leží na srázu – sklon nad `STEEP_SLOPE` (holá skála). */
export function isSteepAt(l: Landscape, x: number, z: number): boolean {
  return slopeAtWorld(l, x, z) > STEEP_SLOPE;
}

import { length2, scatterHash } from '../det-math';
import { distanceToMask } from '../grid';
import { deriveSeed } from '../random';
import { SURFACE_CODES, type Landscape } from '../types';
import { tileCenterWorld } from '../world';
import { premiumAssetSize } from './assets';
import { tileDistance } from './geometry';
import { passAssetInputOf, passHighland } from './relief';
import type { PremiumSite } from './types';

// Úpravy vrstvy překážek assetu brtí (premium-landscapes.md – Brtě a lesní včely). Vrstvu
// generuje server i prohlížeč, proto ji čtou rozmisťovače překážek podle seznamu assetů krajiny
// (`Landscape.assets` jde přenosem) – ne prémiový průchod při generování krajiny. Krajina bez brtí
// se nemění.

/**
 * Brtě (návrh Clauda): staré duby s dutinou v lese do 900 m od vsi – 30–90 m od okraje lesa,
 * kam včely létají z luk, rozptýlené aspoň 45 m od sebe. Lípa zatím nemá model, brtě jsou duby.
 */
export const BEE_TREES = {
  count: 16,
  radiusM: 900,
  /** Hloubka v lese – vzdálenost políčka od nejbližšího políčka bez lesa (políčka). */
  depthCells: [2, 6],
  spacingM: 45,
  /** Posun kmene ze středu políčka (m, na každou stranu). */
  jitterM: 4,
} as const;

/** Místo brtě – políčko (pro id překážky) a pata kmene ve světě. */
export interface BeeTreeSpot {
  readonly cell: number;
  readonly x: number;
  readonly z: number;
}

/**
 * Asset brtí se vejde, když je ve vrstvě překážek aspoň tento podíl jeho velikosti (rozmisťovač jich
 * dá nejvýš velikost assetu – dřív 12 z `BEE_TREES.count`).
 */
const MIN_BEE_SHARE = 0.75;

/** Kolik brtí musí asset velikosti `count` mít, aby se vešel. */
export function minBeeTrees(count: number): number {
  return Math.ceil(count * MIN_BEE_SHARE);
}

/** Brtí musí být ve vrstvě překážek aspoň tolik (asset s velikostí `BEE_TREES.count`). */
export const MIN_BEE_TREES = minBeeTrees(BEE_TREES.count);

/**
 * Brtě krajiny s assetem brtí (`hasPremiumAsset`) – čistá funkce povrchu, místa pro vesnici
 * a seedu vrstvy překážek, takže rozmisťovač (strom ve vrstvě) i prvky typu (`premiumFeaturesOf`)
 * vyjdou stejně na serveru i v prohlížeči. Brtě typu Brtě v jakémkoli lese, průsmyku jen v lesích
 * jeho kopců (`passHighland` – i u vsi a za potokem). Seřazené podle políčka (id rostou). Krajina bez brtí = žádné.
 */
export function beeTreeSpots(landscape: Landscape): readonly BeeTreeSpot[] {
  const count = premiumAssetSize(landscape, 'bee-trees');
  if (count === null || landscape.obstacleLayer === null) return [];
  const { size, surface, villageSite, cellSizeM } = landscape;
  const area =
    landscape.premium === 'mountain-pass'
      ? passHighland(passAssetInputOf(landscape), { anySide: true, woods: true })
      : null;
  const open = surface.map((v) => (v === SURFACE_CODES.forest ? 0 : 1));
  const depth = distanceToMask(open, size);
  const hash = scatterHash(deriveSeed(landscape.obstacleLayer.seed, 'bee-trees'));
  // Políčko musí mít kmen i s posunem do 900 m.
  const reachCells = (BEE_TREES.radiusM - BEE_TREES.jitterM * Math.SQRT2) / cellSizeM;
  const candidates: { cell: number; score: number }[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const d = depth[i]!;
      if (d < BEE_TREES.depthCells[0] || d > BEE_TREES.depthCells[1]) continue;
      if (area && !area[i]) continue;
      if (tileDistance(x, y, villageSite) > reachCells) continue;
      candidates.push({ cell: i, score: hash(x, y, 1) });
    }
  }
  candidates.sort((a, b) => a.score - b.score || a.cell - b.cell);
  const spots: BeeTreeSpot[] = [];
  for (const { cell } of candidates) {
    if (spots.length >= count) break;
    const x = cell % size;
    const y = Math.floor(cell / size);
    const center = tileCenterWorld(landscape, x, y);
    const spot = {
      cell,
      x: center.x + (hash(x, y, 2) - 0.5) * 2 * BEE_TREES.jitterM,
      z: center.z + (hash(x, y, 3) - 0.5) * 2 * BEE_TREES.jitterM,
    };
    if (spots.some((s) => length2(s.x - spot.x, s.z - spot.z) < BEE_TREES.spacingM)) continue;
    spots.push(spot);
  }
  return spots.sort((a, b) => a.cell - b.cell);
}

/** Prvky assetu brtí; null = nevešel se (méně než `minBeeTrees` velikosti assetu). */
export function beeTreeSites(landscape: Landscape): PremiumSite[] | null {
  const spots = beeTreeSpots(landscape);
  const count = premiumAssetSize(landscape, 'bee-trees') ?? 0;
  if (count === 0 || spots.length < minBeeTrees(count)) return null;
  return spots.map((spot): PremiumSite => ({ kind: 'bee-trees', x: spot.x, z: spot.z }));
}

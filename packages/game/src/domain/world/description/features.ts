import type { MapSide } from '../../landscape/skeleton/types';
import type { GridCell } from '../../village/people/world-grid';
import { isBorderGate } from '../skeleton/border';
import { drainTargetOf, type SkeletonCache, skeletonContext } from '../skeleton/drainage';
import { riverCrossings } from '../skeleton/sites';
import { skeletonSlice } from '../skeleton/slice';
import { worldMask } from '../skeleton/world-mask';

// Rysy kostry jednoho políčka pro popis světa (world-description.md – Rozhodnutí plánu 9): co se
// na mapě dá jmenovat – stezka a kudy mapu opouští, řeka, brod, rozcestí, průsmyk na hranici,
// soutok. Kostra se jen čte (výřez, odvodnění, brány) – čistá funkce seedu světa a políčka,
// mezipaměť jen zrychluje.

/** Rysy kostry políčka světa. */
export interface CellFeatures {
  /** Políčko leží uvnitř hranice světa (`insideWorld` – vnitřek masky, hory ne). */
  readonly inside: boolean;
  /** Strany, kudy stezka mapu opouští (N, E, S, W – `trailSides`); [] = mapou stezka nevede. */
  readonly trailSides: readonly MapSide[];
  /**
   * Řeka kostry, která mapou teče – šířka a políčko, kam odtéká (`drainTarget`); `downstream`
   * null = řeka odtud odtéká z vnitřku světa (do hor k průlomu). Null = mapou řeka neteče.
   */
  readonly river: { readonly widthM: number; readonly downstream: GridCell | null } | null;
  /** Stezka přechází řeku kostry (`riverCrossings` výřezu ≥ 1). */
  readonly ford: boolean;
  /** Rozcestí – stezka mapu opouští aspoň třemi stranami. */
  readonly junction: boolean;
  /** Průsmyk na hranici – brána světa (`isBorderGate`). */
  readonly gate: boolean;
  /** Soutok – do mapy přitékají aspoň dvě řeky. */
  readonly confluence: boolean;
}

/** Rysy kostry políčka `cell`. Mezipaměť smí patřit jen stejnému seedu světa (jinak `RangeError`). */
export function cellFeatures(
  worldSeed: number,
  cell: GridCell,
  cache: SkeletonCache,
): CellFeatures {
  const ctx = skeletonContext(worldSeed, cache);
  const mask = worldMask(worldSeed);
  const slice = skeletonSlice(worldSeed, cell, ctx);
  const rivers = slice?.rivers ?? [];
  // body stezky jsou ve výřezu po jednom na stranu, seřazené N, E, S, W (`trailSides`)
  const trailSides = Object.freeze((slice?.trails ?? []).map((p) => p.side));
  const outflow = rivers.find((p) => p.flow === 'out');
  let river: CellFeatures['river'] = null;
  if (outflow !== undefined) {
    // řeka teče dál jen uvnitř kotliny – do hor (k průlomu) a ven už ne (Hranice po horách)
    const target = drainTargetOf(ctx, cell.x, cell.y);
    river = Object.freeze({
      widthM: outflow.widthM,
      downstream: target !== null && mask.inside(target) ? Object.freeze(target) : null,
    });
  }
  return Object.freeze({
    inside: mask.inside(cell),
    trailSides,
    river,
    ford: slice !== null && riverCrossings(slice) >= 1,
    junction: trailSides.length >= 3,
    gate: isBorderGate(worldSeed, cell),
    confluence: rivers.filter((p) => p.flow === 'in').length >= 2,
  });
}

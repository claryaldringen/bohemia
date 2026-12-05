import { SURFACE_CODES, type Landscape } from '../../landscape';
import type { CellGist } from './report';
import { WORLD_DESCRIPTION } from './rules-description';

// Ráz krajiny mapy pro popis světa (world-description.md – Příklad „Les a kopce“; plán 2026-12-04
// – Úloha 12): podíl lesa a rozpětí výšek suchých políček. Čistá funkce krajiny, meze jsou
// `WORLD_DESCRIPTION.gist`.

/** Podíl lesa (0–1) a rozpětí výšek (m) suchých políček mapy – surová čísla ráz krajiny. */
export function landscapeMeasures(landscape: Landscape): { forestShare: number; reliefM: number } {
  const { surface, heights } = landscape;
  let forest = 0;
  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i < surface.length; i++) {
    const code = surface[i];
    if (code === SURFACE_CODES.water) continue;
    if (code === SURFACE_CODES.forest) forest++;
    const h = heights[i] ?? 0;
    if (h < low) low = h;
    if (h > high) high = h;
  }
  return {
    forestShare: surface.length === 0 ? 0 : forest / surface.length,
    reliefM: high > low ? high - low : 0,
  };
}

/** Ráz krajiny mapy – les (husté, háje, louky) a výšky (rovina, kopce, hory). */
export function landscapeGist(landscape: Landscape): CellGist {
  const { forestShare, reliefM } = landscapeMeasures(landscape);
  const { forestShare: f, reliefM: r } = WORLD_DESCRIPTION.gist;
  return {
    forest: forestShare >= f.dense ? 'dense' : forestShare >= f.groves ? 'groves' : 'open',
    relief: reliefM >= r.mountains ? 'mountains' : reliefM >= r.hills ? 'hills' : 'flat',
  };
}

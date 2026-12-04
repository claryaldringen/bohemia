import { fordsOpenFrom } from '../../village/disasters/ford-closure';
import type { GridCell } from '../../village/people/world-grid';
import {
  CARAVAN_COST_EPSILON,
  caravanGatePoint,
  caravanPointCell,
  planCaravanRoute,
} from './route';
import type { CaravanPlan, CaravanPoint, CaravanWorldView } from './types';

// Rozhodnutí karavany na mapě (plán mostů – Rozhodnutí plánu 5 a 6; markets.md – Mýto a cesty
// karavan): zaplatit mýto, nebo se otočit a objet; u zatopeného brodu počkat, nebo objet. Při
// shodě vždy dnešní volba – zaplatí a počká (plán mostů – Pasti).

/** Bod před branou jako vjezd na přechod hranice – „projet“ pak vede právě touto mapou. */
function throughPoint(view: CaravanWorldView, at: CaravanPoint): CaravanPoint | null {
  return at.kind === 'gate' ? caravanGatePoint(view.worldSeed, at.gate) : at;
}

/** Pohled, ve kterém kupci znají na mapě `cell` mýto `toll` (to, které tam právě chtějí). */
function withToll(view: CaravanWorldView, cell: GridCell, toll: number): CaravanWorldView {
  return {
    worldSeed: view.worldSeed,
    dayCoins: view.dayCoins,
    facts: (c) => view.facts(c),
    knownToll: (c) => (c.x === cell.x && c.y === cell.y ? toll : view.knownToll(c)),
  };
}

/**
 * Karavana vjíždí na mapu bodu `at`, kde ves chce mýto `toll` (Rozhodnutí plánu 5; Martin
 * 2. 12. 2026: „Pokud ho karavana nebude chtí zaplatit, tak se otočí“): zaplatí, když mýto + cena
 * zbytku cesty odsud ≤ cena nejlepší jiné cesty – otočit se (i cesta zpět) a objet, na bráně
 * sousední branou; při shodě zaplatí. Bez mýta a bez jiné cesty projede. Na kusu brány může být
 * cesta sousední branou levnější i bez mýta (za hranicí karavana jede jen kvůli mýtu) – tam se
 * otočí před každým mýtem (návrh Clauda).
 */
export function decideAtToll(
  view: CaravanWorldView,
  at: CaravanPoint,
  toGate: number,
  toll: number,
): 'pay' | 'turn' {
  if (toll <= 0) return 'pay';
  const point = throughPoint(view, at);
  const cell = point && caravanPointCell(view.worldSeed, point);
  if (!point || !cell) return 'pay';
  const tolled = withToll(view, cell, toll);
  const pay = planCaravanRoute(tolled, point, toGate);
  const turn = planCaravanRoute(tolled, point, toGate, { cell, turnBack: true });
  if (turn === null || pay === null) return turn === null ? 'pay' : 'turn';
  return pay.cost <= turn.cost + CARAVAN_COST_EPSILON ? 'pay' : 'turn';
}

/**
 * Karavana vjíždí na mapu bodu `at` se zatopeným brodem (Rozhodnutí plánu 6; Martin 2. 12. 2026:
 * „Přes jiný brod, případně časem přes most“): počká do dne `openFrom` (voda opadne), nebo se
 * otočí a objede – co je levnější (dny čekání × cena dne proti objížďce); při shodě počká.
 * Bez objížďky počká.
 */
export function decideAtFord(
  view: CaravanWorldView,
  at: CaravanPoint,
  toGate: number,
  openFrom: number,
  day: number,
): { wait: true } | { wait: false; plan: CaravanPlan } {
  const point = throughPoint(view, at);
  const cell = point && caravanPointCell(view.worldSeed, point);
  if (!point || !cell) return { wait: true };
  const detour = planCaravanRoute(view, point, toGate, { cell, turnBack: true });
  if (detour === null) return { wait: true };
  const through = planCaravanRoute(view, point, toGate);
  if (through === null) return { wait: false, plan: detour };
  const waiting = Math.max(0, openFrom - day) * view.dayCoins + through.cost;
  return waiting <= detour.cost + CARAVAN_COST_EPSILON
    ? { wait: true }
    : { wait: false, plan: detour };
}

/**
 * První den, kdy karavana projede mapu `cell` (Rozhodnutí plánu 6): brod na její cestě mapou
 * (`hasFord` – řeka kostry z `trailFords`, potok z `trailStreamFords`) je zavřený, dokud stojí
 * voda povodně (`fordsOpenFrom` – seed počasí mapy se sídlem, nebo `cellWeatherSeed`); most přes
 * všechny brody stezky na mapě (`facts.fordBridges`) ji převede i za povodně. `day`, když projede.
 */
export function caravanFordOpenFrom(
  view: CaravanWorldView,
  cell: GridCell,
  hasFord: boolean,
  weatherSeed: number | null,
  day: number,
): number {
  if (!hasFord || view.facts(cell)?.fordBridges === true) return day;
  return fordsOpenFrom(weatherSeed, day);
}

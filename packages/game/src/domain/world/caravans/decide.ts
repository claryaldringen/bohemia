import { fordsOpenFrom } from '../../village/disasters/ford-closure';
import type { GridCell } from '../../village/people/world-grid';
import { caravanGraph } from './graph';
import {
  CARAVAN_COST_EPSILON,
  caravanGatePoint,
  caravanPlanNet,
  caravanPointCell,
  planCaravanRoute,
} from './route';
import type { CaravanPlan, CaravanPoint, CaravanWorldView } from './types';

// Rozhodnutí karavany na mapě (plán mostů – Rozhodnutí plánu 5 a 6; markets.md – Mýto a cesty
// karavan): zaplatit mýto, nebo se otočit a objet; u zatopeného brodu počkat, nebo objet. Při
// shodě vždy dnešní volba – zaplatí a počká (plán mostů – Pasti). Cesty se porovnávají čistou
// cenou – náklady bez zisku zastávek na nich (`caravanPlanNet`; markets.md – Zisk karavany,
// Martin 7. 12. 2026): objížďka, která vynechá ves, kde karavany nakupují, ten zisk ztratí.

/** Bod před branou jako vjezd na přechod hranice – „projet“ pak vede právě touto mapou. */
function throughPoint(view: CaravanWorldView, at: CaravanPoint): CaravanPoint | null {
  return at.kind === 'gate' ? caravanGatePoint(view.worldSeed, at.gate) : at;
}

/** Pohled, ve kterém kupci znají na mapě `cell` mýto `toll` (to, které tam právě chtějí). */
function withToll(view: CaravanWorldView, cell: GridCell, toll: number): CaravanWorldView {
  const gain = view.gain?.bind(view);
  return {
    worldSeed: view.worldSeed,
    dayCoins: view.dayCoins,
    facts: (c) => view.facts(c),
    knownToll: (c) => (c.x === cell.x && c.y === cell.y ? toll : view.knownToll(c)),
    ...(gain ? { gain } : {}),
  };
}

/** Rozhodnutí u mýta (`decideAtToll`): zaplatí, nebo se otočí – plán od otočení a cílová brána. */
export type CaravanTollChoice =
  | { readonly pay: true }
  | { readonly pay: false; readonly toGate: number; readonly plan: CaravanPlan };

const PAY: CaravanTollChoice = Object.freeze({ pay: true });

/**
 * Nejlevnější cesta otočené karavany z bodu `at` bez mapy `cell` k jiné bráně než `toGate` –
 * kterékoli, i té, kterou vjela (otočit se zpět jde vždy); při shodě brána s menším indexem.
 * Karavana, která se vyhýbá mapě přepadení, se otočí stejně (news.md – Přepadení karavany, bod 4).
 */
export function turnAway(
  view: CaravanWorldView,
  at: CaravanPoint,
  toGate: number,
  cell: GridCell,
): { readonly toGate: number; readonly plan: CaravanPlan } | null {
  const gates = caravanGraph(view.worldSeed).gates.length;
  let best: { readonly toGate: number; readonly plan: CaravanPlan } | null = null;
  for (let gate = 0; gate < gates; gate++) {
    if (gate === toGate) continue;
    const plan = planCaravanRoute(view, at, gate, { cell, turnBack: true });
    if (plan === null) continue;
    if (best === null || caravanPlanNet(plan) < caravanPlanNet(best.plan) - CARAVAN_COST_EPSILON) {
      best = { toGate: gate, plan };
    }
  }
  return best;
}

/**
 * Karavana vjíždí na mapu bodu `at`, kde ves chce mýto `toll` (Rozhodnutí plánu 5; Martin
 * 2. 12. 2026: „Pokud ho karavana nebude chtí zaplatit, tak se otočí“): zaplatí, když mýto + cena
 * zbytku cesty odsud ≤ cena nejlepší jiné cesty – otočit se (i cesta zpět) a objet, na bráně
 * sousední branou; při shodě zaplatí. Na kusu brány může být cesta sousední branou levnější i bez
 * mýta (za hranicí karavana jede jen kvůli mýtu) – tam se otočí před každým mýtem (návrh Clauda).
 * Bez objížďky k cílové bráně (markets.md – Mýto a cesty karavan; Martin 5. 12. 2026: „Ano, ať se
 * otočí a vyjede jinou branou“) zaplatí nejvýš cenu cesty zpět k jiné bráně – nejlevnější bez
 * mapy s mýtem; za dražší mýto se otočí a vyjede tou branou (nový cíl). Bez mýta a bez jakékoli
 * jiné cesty projede. Zisk zastávek (markets.md – Zisk karavany; Martin 7. 12. 2026): cesty se
 * porovnají čistou cenou (`caravanPlanNet`); bez objížďky zaplatí, když mýto bez zisku cesty dál
 * (od mapy s mýtem) ≤ čistá cena cesty zpět k jiné bráně.
 */
export function decideAtToll(
  view: CaravanWorldView,
  at: CaravanPoint,
  toGate: number,
  toll: number,
): CaravanTollChoice {
  if (toll <= 0) return PAY;
  const point = throughPoint(view, at);
  const cell = point && caravanPointCell(view.worldSeed, point);
  if (!point || !cell) return PAY;
  const tolled = withToll(view, cell, toll);
  const turn = planCaravanRoute(tolled, point, toGate, { cell, turnBack: true });
  if (turn !== null) {
    const pay = planCaravanRoute(tolled, point, toGate);
    if (pay !== null && caravanPlanNet(pay) <= caravanPlanNet(turn) + CARAVAN_COST_EPSILON) {
      return PAY;
    }
    return { pay: false, toGate, plan: turn };
  }
  const away = turnAway(tolled, point, toGate, cell);
  if (away === null) return PAY;
  // zisk zastávek na cestě dál (mapa s mýtem a za ní) – jen s pohledem, který zisk zná
  const ahead = view.gain ? (planCaravanRoute(tolled, point, toGate)?.gainCoins ?? 0) : 0;
  if (toll - ahead <= caravanPlanNet(away.plan) + CARAVAN_COST_EPSILON) return PAY;
  return { pay: false, toGate: away.toGate, plan: away.plan };
}

/**
 * Karavana vjíždí na mapu bodu `at` se zatopeným brodem (Rozhodnutí plánu 6; Martin 2. 12. 2026:
 * „Přes jiný brod, případně časem přes most“): počká do dne `openFrom` (voda opadne), nebo se
 * otočí a objede – co je levnější (dny čekání × cena dne + cesta dál proti objížďce, obojí čistou
 * cenou bez zisku zastávek – `caravanPlanNet`); při shodě počká. Bez objížďky počká.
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
  const waiting = Math.max(0, openFrom - day) * view.dayCoins + caravanPlanNet(through);
  return waiting <= caravanPlanNet(detour) + CARAVAN_COST_EPSILON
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

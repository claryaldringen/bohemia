import { drawGrainPits, looseGrainKg } from '../village/fields/grain-pits';
import { HOUSE_FOODS, type HouseStock } from '../village/core/house-stores';
import { takeVillageMeatKg } from '../village/core/meat-stocks';
import type { ChronicleEvent, VillageState } from '../village/types';

// Vyplenění domu a hromada zpět ve vsi (groups.md – řádky 59, 61 a 64; Útok na dům – rozhodnutí
// plánu 7 a 8; plán 2026-12-09-house-plunder – Úloha 3). Výprava vynáší zásoby domu (`houseStock`)
// před dům – ves o vynesené přijde hned (`house-plunder`). Hromadu, kterou útočníci neodnesli, si
// ves po jejich odchodu vezme zpět (`pile-back`). Ves vidí jen tyto události; hromada sama je ve
// stavu výpravy.

/** Dům `dwellingId` vyplenila výprava `journeyId`: vynesla `food` (kg, víno l) před dům. */
export interface HousePlunder {
  journeyId: string;
  dwellingId: number;
  food: HouseStock;
  /** Jméno velitele výpravy (kronika útočníka); chybí – neznámé. */
  leader?: string;
}

/** Ves si vzala zpět hromadu výpravy `journeyId` před domem `dwellingId` (`food` kg, víno l). */
export interface PileBack {
  journeyId: string;
  dwellingId: number;
  food: HouseStock;
}

const EPS = 1e-9;

/**
 * Výprava vynesla z domu `body.food` – ubude ze zásob vsi, nejvýš co ves má: zrno jen mimo jámy
 * (`looseGrainKg` – zapečetěné jámy útočník při plenění domu nebere), maso poměrně i ze zásoby
 * z porážky (`takeVillageMeatKg`). Vrací zápis do kroniky s tím, co opravdu ubylo (nic – žádný).
 * Mutuje stav.
 */
export function applyHousePlunder(
  state: VillageState,
  day: number,
  body: HousePlunder,
): ChronicleEvent[] {
  const want = body.food;
  const taken: HouseStock = { grainKg: 0, legumesKg: 0, meatKg: 0, cheeseKg: 0, wineL: 0 };
  taken.grainKg = clampTake(want.grainKg, looseGrainKg(state));
  if (taken.grainKg > 0) {
    state.storesKg = Math.max(0, state.storesKg - taken.grainKg);
    // jen srovná rozdělané ukládání do jam se zbylým zrnem (jámy plenění nesáhne)
    drawGrainPits(state);
  }
  taken.legumesKg = clampTake(want.legumesKg, state.legumesKg ?? 0);
  if (taken.legumesKg > 0) state.legumesKg = (state.legumesKg ?? 0) - taken.legumesKg;
  taken.meatKg = clampTake(want.meatKg, state.meatKg ?? 0);
  if (taken.meatKg > 0) takeVillageMeatKg(state, taken.meatKg);
  taken.cheeseKg = clampTake(want.cheeseKg, state.cheeseKg ?? 0);
  if (taken.cheeseKg > 0) state.cheeseKg = (state.cheeseKg ?? 0) - taken.cheeseKg;
  taken.wineL = clampTake(want.wineL, state.wineL ?? 0);
  if (taken.wineL > 0) state.wineL = (state.wineL ?? 0) - taken.wineL;
  if (!HOUSE_FOODS.some((f) => taken[f] > EPS)) return [];
  return [{ day, kind: 'house-plundered', dwellingId: body.dwellingId, food: taken }];
}

/** Hromada před domem zpět do zásob vsi (zrno mimo jámy, luštěniny, maso, sýr, víno). Mutuje. */
export function applyPileBack(state: VillageState, _day: number, body: PileBack): ChronicleEvent[] {
  const add = (kg: number): number => Math.max(0, kg);
  state.storesKg += add(body.food.grainKg);
  if (add(body.food.legumesKg) > 0) state.legumesKg = (state.legumesKg ?? 0) + body.food.legumesKg;
  if (add(body.food.meatKg) > 0) state.meatKg = (state.meatKg ?? 0) + body.food.meatKg;
  if (add(body.food.cheeseKg) > 0) state.cheeseKg = (state.cheeseKg ?? 0) + body.food.cheeseKg;
  if (add(body.food.wineL) > 0) state.wineL = (state.wineL ?? 0) + body.food.wineL;
  return [];
}

/**
 * Zápisy vyplenění téhož dne a domu sečte do jednoho (první na svém místě) – výprava posílá
 * událost po každém taktu plenění, kronika má za den a dům jeden řádek. Ostatní zápisy beze změny.
 */
export function mergeHousePlunders(events: readonly ChronicleEvent[]): ChronicleEvent[] {
  const out: ChronicleEvent[] = [];
  const first = new Map<string, Extract<ChronicleEvent, { kind: 'house-plundered' }>>();
  for (const e of events) {
    if (e.kind !== 'house-plundered') {
      out.push(e);
      continue;
    }
    const key = `${e.day}:${e.dwellingId}`;
    const same = first.get(key);
    if (same) {
      for (const f of HOUSE_FOODS) same.food[f] += e.food[f];
      continue;
    }
    const copy = { ...e, food: { ...e.food } };
    first.set(key, copy);
    out.push(copy);
  }
  return out;
}

/** Kolik ubude: chtěné, nejvýš co ves má, nikdy záporně. */
function clampTake(want: number, have: number): number {
  return Math.min(Math.max(0, want), Math.max(0, have));
}

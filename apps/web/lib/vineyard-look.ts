// Vzhled vinice, který počítá server do pohledu na ves (wine.md – Co hráč vidí): stáří keřů
// a hrozny v září a říjnu. Čistý modul bez scény – smí ho importovat `village-view-scene*.ts`
// i scéna (vineyard-layout.ts).

/** Do tohoto roku vinice jsou keře mladé (rok 1 = rok výsadby, 1. a 2. rok bez úrody). */
export const YOUNG_VINE_YEARS = 2;
/** Hrozny na keřích: od 1. září (vinobraní) do sklizně, nejdéle do konce října. */
export const GRAPES_FIRST_MONTH = 9;
export const GRAPES_LAST_MONTH = 10;

export type VineStage = 'young' | 'adult' | 'grapes';

/**
 * Vzhled vysazeného čtverce: v 1. a 2. roce mladé keře, dál dospělé, a hrozny od 1. 9. do
 * sklizně (`vintageDone` – vinobraní dokončené), když čtverec už plodí (`bearing`: 3. rok a dál).
 * Rok vinice 1 = rok výsadby (`vineyardYear` z jádra).
 */
export function vineStage(input: {
  year: number;
  month: number;
  bearing: boolean;
  vintageDone: boolean;
}): VineStage {
  if (input.year <= YOUNG_VINE_YEARS) return 'young';
  const ripe = input.month >= GRAPES_FIRST_MONTH && input.month <= GRAPES_LAST_MONTH;
  return input.bearing && ripe && !input.vintageDone ? 'grapes' : 'adult';
}

import { LANDSCAPE_SIZE } from '../landscape/types';
import { fordsOpenFrom } from '../village/disasters/ford-closure';
import type { GridCell } from '../village/people/world-grid';
import { createSkeletonCache, type SkeletonCache } from './skeleton/drainage';
import { perimeterPosition } from './skeleton/sites';
import { skeletonSlice } from './skeleton/slice';
import { stageOnMapMilliDays, type TravelLeg } from './travel-tempo';

// Výpravy a zásilky mezi mapami za povodně (plán mostů, mýta a karavan – Úloha 18; Martin
// 2. 12. 2026: „v průběhu jakýchkoliv povodní jsou brody na mapě neprůchodzí“; Martin 4. 12. 2026
// na „výprava na trh (i zásilka) u zatopené řeky počká, až voda opadne (nejvýš 3 dny), jinou cestu
// nehledá, přes most projde“: „Ano“). Výprava jde z mapy na mapu krokem k cíli (`cellsToward`);
// na mapě, kterou celou přejde a cestou překročí řeku kostry, je brod. Za povodně té mapy
// (`fordsClosedOn`) výprava u brodu počká do opadnutí vody (`fordsOpenFrom`). Most přes řeku na té
// mapě brod nahradí – takový brod use-case do seznamu nedá (`routeFloodFords`). Domovská mapa
// a mapa cíle se nepočítají – brody uvnitř vsi zavírá ves sama (`villageFordsClosed`), výprava
// mezi sousedními mapami tak nečeká nikdy (návrh Clauda). Člun pluje po řece a brod nepřechází.

/** Brod řeky kostry na cestě výpravy nebo zásilky – mapa, kde může stát voda. */
export interface RouteFord {
  /** Kolikátá mapa cesty od domova (1 = první mapa za domovskou; jen mapy mezi domovem a cílem). */
  step: number;
  /**
   * Seed počasí té mapy (povodeň – `fordsClosedOn`): políčko bez sídla `cellWeatherSeed`, mapa
   * sídla počasí jeho vsi.
   */
  weatherSeed: number;
}

/** Mapa cesty, kde trasa přechází řeku kostry. */
export interface RouteRiverStep {
  step: number;
  cell: GridCell;
}

/** Půlka strany mapy v polohách obvodu – mezi body řek (celá čísla) nikdy nepadne. */
const MID = LANDSCAPE_SIZE / 2 - 0.5;

/**
 * Bod obvodu mapy (`perimeterPosition`, s půlkou navíc) ve směru (dx, dy) mřížky světa (sever =
 * +y): střed strany pro krok rovně, roh pro krok šikmo.
 */
function facing(dx: number, dy: number): number {
  const L = LANDSCAPE_SIZE;
  if (dx === 0) return dy > 0 ? 2 * L + MID : MID;
  if (dy === 0) return dx > 0 ? L + MID : 3 * L + MID;
  if (dx > 0) return dy > 0 ? 2 * L - 0.5 : L - 0.5;
  return dy > 0 ? 3 * L - 0.5 : -0.5;
}

/** Oblouk obvodu mezi body řek, na kterém leží poloha `pos` (jako `riverCrossings`). */
function arcOf(rivers: readonly number[], pos: number): number {
  return rivers.filter((r) => r < pos).length % rivers.length;
}

/**
 * Mapy cesty z `from` do `to` (krok k cíli jako `cellsToward` – znaménko rozdílu), které výprava
 * celé přejde a cestou překročí řeku kostry: vstup od předchozí mapy a odchod k další leží na
 * různých obloucích obvodu mezi body řek výřezu (jako `riverCrossings` u stezky). Domovská mapa
 * a cíl se nepočítají; sousední mapa (1 krok) nemá žádnou. Deterministické, jen seed světa.
 */
export function routeRiverSteps(
  worldSeed: number,
  from: GridCell,
  to: GridCell,
  cache: SkeletonCache = createSkeletonCache(worldSeed),
): RouteRiverStep[] {
  const path: GridCell[] = [{ x: from.x, y: from.y }];
  let at = path[0]!;
  while (at.x !== to.x || at.y !== to.y) {
    at = { x: at.x + Math.sign(to.x - at.x), y: at.y + Math.sign(to.y - at.y) };
    path.push(at);
  }
  const steps: RouteRiverStep[] = [];
  for (let step = 1; step < path.length - 1; step++) {
    const prev = path[step - 1]!;
    const cell = path[step]!;
    const next = path[step + 1]!;
    const slice = skeletonSlice(worldSeed, cell, cache);
    if (slice === null || slice.rivers.length < 2) continue;
    const rivers = slice.rivers.map((p) => perimeterPosition(p.side, p.at));
    const enter = facing(prev.x - cell.x, prev.y - cell.y);
    const leave = facing(next.x - cell.x, next.y - cell.y);
    if (arcOf(rivers, enter) !== arcOf(rivers, leave)) steps.push({ step, cell });
  }
  return steps;
}

/**
 * Dny čekání u zatopených brodů na jedné cestě přes `cells` map trvající `days` dní od `startDay`
 * (tam; `back` – zpět od cíle, brody v obráceném pořadí). Brod k-té mapy od výchozí je na cestě
 * v den `startDay + ⌊(2k − 1) · days / (2 · cells)⌋` (uprostřed mapy, dny cesty rovnoměrně)
 * posunutý o dosavadní čekání; stojí-li ten den voda, výprava čeká do `fordsOpenFrom`. Bez brodů
 * a na sousední mapu 0 – výprava jde jako dřív.
 */
export function floodWaitDays(
  fords: readonly RouteFord[],
  cells: number,
  startDay: number,
  days: number,
  back = false,
): number {
  if (fords.length === 0 || cells < 2) return 0;
  const order = fords
    .map((f) => ({ k: back ? cells - f.step : f.step, weatherSeed: f.weatherSeed }))
    .sort((a, b) => a.k - b.k);
  let waited = 0;
  for (const { k, weatherSeed } of order) {
    const day = startDay + Math.floor(((2 * k - 1) * days) / (2 * cells)) + waited;
    waited += fordsOpenFrom(weatherSeed, day) - day;
  }
  return waited;
}

/**
 * Čekání výpravy tam a zpět (`floodWaitDays`): tam od `departDay` po `thereDays` dní cesty, zpět
 * od dne po pobytu (`departDay + thereDays + čekání tam + stayDays`) po `backDays` dní.
 */
export function tripFloodWaits(
  fords: readonly RouteFord[] | undefined,
  cells: number,
  trip: { departDay: number; thereDays: number; stayDays: number; backDays: number },
): { there: number; back: number } {
  if (!fords || fords.length === 0) return { there: 0, back: 0 };
  const there = floodWaitDays(fords, cells, trip.departDay, trip.thereDays);
  const backStart = trip.departDay + trip.thereDays + there + trip.stayDays;
  return { there, back: floodWaitDays(fords, cells, backStart, trip.backDays, true) };
}

/**
 * Dny čekání u zatopených brodů před každým úsekem jedné cesty (plán 2026-12-05-travel-tempo –
 * Návrh Clauda 5; délka = `leg.stages.length`, v pořadí cesty). Brod mapy `step` (index `routeMaps`)
 * je tam na úseku `step`, zpět (`back`) na úseku `stages.length − 1 − step`. Den průchodu = den, kdy
 * výprava dojde doprostřed té mapy: `startDay + ⌊(úseky před ní + objížďky + čekání + půlka pobytu
 * na mapě) ÷ 1000⌋` – pobyt na objeté mapě je úsek + `TRAVEL_MAP_MILLI_DAYS` (návrh Clauda). Stojí-li
 * ten den voda (`fordsOpenFrom`), výprava čeká na kraji mapy, než na ni vstoupí – čekání posune
 * další mapy. Bez brodů samé nuly.
 */
export function legFloodWaits(
  fords: readonly RouteFord[] | undefined,
  leg: Pick<TravelLeg, 'stages' | 'detours'>,
  startDay: number,
  back = false,
): number[] {
  const n = leg.stages.length;
  if (!fords || fords.length === 0) return new Array<number>(n).fill(0);
  const waits: number[] = [];
  let elapsed = 0;
  for (let i = 0; i < n; i++) {
    const onMap = stageOnMapMilliDays(leg, i);
    let wait = 0;
    for (const ford of fords) {
      if ((back ? n - 1 - ford.step : ford.step) !== i) continue;
      const day = startDay + Math.floor((elapsed + 1000 * wait + onMap / 2) / 1000);
      wait += fordsOpenFrom(ford.weatherSeed, day) - day;
    }
    waits.push(wait);
    elapsed += 1000 * wait + onMap;
  }
  return waits;
}

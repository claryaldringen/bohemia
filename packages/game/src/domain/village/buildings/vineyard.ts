import { dateOfDayIndex, dayIndexOf } from '../../calendar';
import type { CalendarDate } from '../../calendar';
import { distanceFactor } from '../fields/fields';
import {
  firstOrchardSeason,
  monthInWindow,
  orchardSeason,
  orchardSquareCenter,
  seasonBounds,
  squareWalkDistance,
} from './orchard';
import { recordClearedObstacles } from '../core/obstacles';
import { addLogs, logsFromClearedTrees } from '../forest/wood';
import { fruitAfterLocusts } from '../disasters/locust-effects';
import { ORCHARD_SEASON, VINEYARD, VINEYARD_WINDOWS } from '../rules';
import type {
  ChronicleEvent,
  Construction,
  Vineyard,
  VineyardSquare,
  VineyardTaskName,
  VineyardWork,
  VillageState,
} from '../types';

// Vinice (wine.md – Vinice jako stavba): výsadba jako stavba ze společné práce v oknech
// `VINEYARD_WINDOWS.planting` (duben–květen), čtverce od nejbližšího k obydlím, jako u sadu
// (orchard.ts). Překážky ze čtverce zmizí s první prací, dospělé stromy dají klády. Čisté funkce
// a kroky simulace (mutují stav, volat na klonu).

const M2_PER_HA = 10_000;
const DAYS_PER_YEAR = 365.25;

/** Vinice vsi – vsi uložené před zavedením vína je nemají (= žádné). */
export function villageVineyards(state: Pick<VillageState, 'vineyards'>): Vineyard[] {
  return state.vineyards ?? [];
}

/** Zásoba vína vsi (litry) – u vsí bez vína 0. */
export function villageWineL(state: Pick<VillageState, 'wineL'>): number {
  return state.wineL ?? 0;
}

/** Plocha vinice (m²). */
export function vineyardAreaM2(vineyard: Vineyard): number {
  return vineyard.squares.reduce((sum, s) => sum + s.areaM2, 0);
}

/** Cena výsadby čtverce: `VINEYARD.plantingPerHa` člověkodní na hektar + překážky. */
export function vineyardPlantingCost(areaM2: number, obstacleCost: number): number {
  return VINEYARD.plantingPerHa * (areaM2 / M2_PER_HA) + obstacleCost;
}

function vineyardOf(state: VillageState, c: Construction): Vineyard | undefined {
  return villageVineyards(state).find((v) => v.id === c.vineyardId);
}

/** Nevysazené čtverce, od nejbližšího k obydlím (při shodě po řádcích). */
function plantingSquares(vineyard: Vineyard): VineyardSquare[] {
  return vineyard.squares
    .filter((s) => s.plantedDay === null)
    .sort((a, b) => a.distanceM - b.distanceM || a.cell.y - b.cell.y || a.cell.x - b.cell.x);
}

/** Je výsadba vinice hotová (všechny čtverce vysazené, nebo vinice zanikla)? */
export function isVineyardPlanted(state: VillageState, c: Construction): boolean {
  const vineyard = vineyardOf(state, c);
  return !vineyard || plantingSquares(vineyard).length === 0;
}

/**
 * Kolik práce výsadbě dnes chybí – jen v `VINEYARD_WINDOWS.planting` (duben–květen); mimo ně
 * stavba společnou práci nebere a čeká.
 */
export function vineyardPlantingNeed(state: VillageState, c: Construction, day: number): number {
  const vineyard = vineyardOf(state, c);
  if (!vineyard || !monthInWindow(VINEYARD_WINDOWS.planting, dateOfDayIndex(day).month)) return 0;
  return plantingSquares(vineyard).reduce((sum, s) => sum + (s.plantingCost - s.plantingDone), 0);
}

/**
 * Vloží společnou práci do výsadby (mutuje stav): čtverce od nejbližšího, přebytek dne teče do
 * dalšího. Překážky z čtverce zmizí natrvalo, jakmile na něm práce začne, dospělé stromy dají
 * klády; vysazený čtverec dostane den výsadby. `completes` = výsadba dostala vše, co jí dnes
 * chybělo. Vinice nemá obnovu (stáří 50+ let svět nedosáhne – návrh Clauda).
 */
export function plantVineyard(
  state: VillageState,
  day: number,
  c: Construction,
  amount: number,
  completes: boolean,
): void {
  const vineyard = vineyardOf(state, c);
  if (!vineyard) return;
  let left = amount;
  for (const square of plantingSquares(vineyard)) {
    if (!completes && left <= 0) break;
    if (square.obstacles) {
      recordClearedObstacles(state, square.obstacles, day);
      delete square.obstacles;
    }
    if (square.trees) {
      addLogs(state, logsFromClearedTrees(square.trees), orchardSquareCenter(vineyard, square));
      delete square.trees;
    }
    const need = square.plantingCost - square.plantingDone;
    if (completes || left >= need) {
      left -= need;
      square.plantingDone = square.plantingCost;
      square.plantedDay = day;
    } else {
      square.plantingDone += left;
      break;
    }
  }
  c.done = vineyard.squares.reduce((sum, s) => sum + s.plantingDone, 0);
}

// --- rok vinice a úroda (wine.md – Vinice jako stavba – Růst; Práce a úroda) -------------------

/**
 * Rok vinice v den `day` – 1 = rok výsadby (rok vinice od 1. 3. jako u sadu – `orchardSeason`;
 * vinice se sází jen v dubnu a květnu, takže první rok je rok výsadby); před ním 0 a méně.
 */
export function vineyardYear(plantedDay: number, day: number): number {
  return orchardSeason(day) - firstOrchardSeason(plantedDay) + 1;
}

/**
 * Podíl plné úrody v roce vinice `year` (wine.md – Růst): 1. a 2. rok nic, 3. rok třetina, 4. rok
 * dvě třetiny, od 5. roku plná úroda (`VINEYARD.yieldByYear`). Vinice nestárne.
 */
export function vineyardYieldShare(year: number): number {
  if (year < 1) return 0;
  return VINEYARD.yieldByYear[year - 1] ?? 1;
}

/** Podíl plné úrody čtverce v hospodářském roce `season` (0, dokud se sází). */
function squareShareInSeason(square: VineyardSquare, season: number): number {
  if (square.plantedDay === null) return 0;
  return vineyardYieldShare(season - firstOrchardSeason(square.plantedDay) + 1);
}

/** Násobek úrody čtverce – na svahu ke slunci `VINEYARD.sunFactor` (wine.md – Jižní svah). */
function sunFactorOf(square: Pick<VineyardSquare, 'sunny'>): number {
  return square.sunny ? VINEYARD.sunFactor : 1;
}

/** Úroda čtverce při plném vinobraní (litry vína) v hospodářském roce `season`. */
function squareWineLInSeason(square: VineyardSquare, season: number): number {
  return (
    VINEYARD.fullYieldLPerHa *
    (square.areaM2 / M2_PER_HA) *
    squareShareInSeason(square, season) *
    sunFactorOf(square)
  );
}

/**
 * Úroda čtverce při plném vinobraní (litry vína) v hospodářském roce dne `day`: 6 hl/ha při
 * plné úrodě podle roku vinice, na svahu ke slunci dvojnásobek (wine.md – Práce a úroda).
 */
export function squareWineL(square: VineyardSquare, day: number): number {
  return squareWineLInSeason(square, orchardSeason(day));
}

/**
 * Péče o vysazený čtverec za rok (člověkodny): řez, kůly a okopávka `VINEYARD.carePerHa` na
 * hektar, dražší se vzdáleností od obydlí jako polní práce (fields.md – Vzdálenost); chůze po
 * pěšinách (`walkDistanceM`), bez ní vzdálenost při založení – jako sad.
 */
export function squareVineCareWork(square: VineyardSquare): number {
  if (square.plantedDay === null) return 0;
  return (
    VINEYARD.carePerHa * (square.areaM2 / M2_PER_HA) * distanceFactor(squareWalkDistance(square))
  );
}

/**
 * Vinobraní čtverce s lisováním (člověkodny): `VINEYARD.vintagePerHa` na hektar při plné úrodě,
 * při menší poměrně méně, na svahu ke slunci dvojnásob (úroda je dvojnásobná); dražší se
 * vzdáleností jako péče.
 */
export function squareVintageWork(square: VineyardSquare, day: number): number {
  const share = squareShareInSeason(square, orchardSeason(day));
  if (share <= 0) return 0;
  return (
    VINEYARD.vintagePerHa *
    (square.areaM2 / M2_PER_HA) *
    share *
    sunFactorOf(square) *
    distanceFactor(squareWalkDistance(square))
  );
}

/**
 * Roční práce čtverce při plné úrodě (člověkodny): péče a vinobraní s lisováním (na svahu ke slunci
 * dvojnásob), dražší se vzdáleností jako péče – i nevysazeného čtverce; výhled správce, zda volná
 * práce po polích vinici unese (plán vína – Rozhodnutí plánu, bod 12).
 */
export function squareFullYearWork(
  square: Pick<VineyardSquare, 'areaM2' | 'distanceM' | 'walkDistanceM' | 'sunny'>,
): number {
  return (
    (VINEYARD.carePerHa + VINEYARD.vintagePerHa * sunFactorOf(square)) *
    (square.areaM2 / M2_PER_HA) *
    distanceFactor(squareWalkDistance(square))
  );
}

const VINTAGE_SEASON = seasonBounds(VINEYARD_WINDOWS.vintage);
/** Poslední měsíc vinobraní (říjen). */
const VINTAGE_LAST_MONTH = VINEYARD_WINDOWS.vintage[VINEYARD_WINDOWS.vintage.length - 1]![1];

/**
 * Hospodářský rok nejbližšího vinobraní: během něj a před ním letošní, po něm až příští (panel
 * vinice – odhad úrody).
 */
function nextVintageSeason(day: number): number {
  const { year, month } = dateOfDayIndex(day);
  return month > VINTAGE_LAST_MONTH ? year + 1 : year;
}

/** Očekávaná úroda čtverce při plném vinobraní (l) nejbližšího vinobraní – panel vinice. */
export function squareExpectedWineL(square: VineyardSquare, day: number): number {
  return squareWineLInSeason(square, nextVintageSeason(day));
}

/**
 * Očekávaná úroda vinice při plném vinobraní (l) nejbližšího vinobraní; opuštěná vinice se
 * nesklízí – 0 (Rozhodnutí plánu, bod 11).
 */
export function vineyardExpectedWineL(vineyard: Vineyard, day: number): number {
  if (vineyard.disusedDay !== undefined) return 0;
  return vineyard.squares.reduce((sum, s) => sum + squareExpectedWineL(s, day), 0);
}

/**
 * Stáří vinice v celých letech od výsadby (průměr vysazených čtverců vážený plochou); dokud není
 * nic vysazeno, null – jako sad.
 */
export function vineyardAgeYears(vineyard: Vineyard, day: number): number | null {
  const planted = vineyard.squares.filter((s) => s.plantedDay !== null);
  const area = planted.reduce((sum, s) => sum + s.areaM2, 0);
  if (planted.length === 0 || area <= 0) return null;
  const days = planted.reduce((sum, s) => sum + (day - (s.plantedDay ?? day)) * s.areaM2, 0);
  return Math.max(0, Math.floor(days / area / DAYS_PER_YEAR));
}

// --- sezónní práce (wine.md – Práce a úroda; Rozhodnutí plánu, bod 2) ---------------------------

const CARE_SEASON = seasonBounds(VINEYARD_WINDOWS.care);

type DayOfYear = Readonly<Pick<CalendarDate, 'month' | 'day'>>;

function isOn(date: CalendarDate, target: DayOfYear): boolean {
  return date.month === target.month && date.day === target.day;
}

/** Úloha sezónní práce vinic pro rozdělení práce vsi. */
export const VINEYARD_TASK_NAMES: Record<VineyardWork['task'], VineyardTaskName> = {
  care: 'vine-care',
  vintage: 'vintage',
};

/** Kolik sezónní práce ve vinicích zbývá (0, když žádná neběží). */
export function vineyardWorkRemaining(work: VineyardWork | null | undefined): number {
  return work ? Math.max(0, work.required - work.done) : 0;
}

/** Víno z rozběhnutého vinobraní (l) – úroda × hotový podíl práce. */
export function pressedWineL(work: VineyardWork): number {
  if (work.task !== 'vintage' || work.required <= 0) return 0;
  return work.yieldL * Math.min(1, work.done / work.required);
}

/** Čtverce vinic, které se ošetřují a sklízejí – opuštěná vinice ne (Rozhodnutí plánu, bod 11). */
function tendedSquares(state: VillageState): VineyardSquare[] {
  return villageVineyards(state)
    .filter((v) => v.disusedDay === undefined)
    .flatMap((v) => v.squares);
}

/**
 * Podíl čtverce na rozběhnuté sezónní práci vinic v den `day` (člověkodny a litry při plném
 * vinobraní) – zábor obydlím zmenší práci a úrodu o díl čtverce (`land-taken.ts`). Péče nese jen
 * čtverce vysazené před 1. 3. (rok výsadby péči nemá – je ve výsadbě).
 */
export function squareSeasonWork(
  work: VineyardWork,
  square: VineyardSquare,
  day: number,
): { required: number; yieldL: number } {
  if (work.task === 'vintage') {
    return { required: squareVintageWork(square, day), yieldL: squareWineL(square, day) };
  }
  const seasonStart = dayIndexOf({
    year: orchardSeason(day),
    month: ORCHARD_SEASON.startMonth,
    day: 1,
  });
  const cared = square.plantedDay !== null && square.plantedDay < seasonStart;
  return { required: cared ? squareVineCareWork(square) : 0, yieldL: 0 };
}

/**
 * Rozběhne sezónní práci ve vinicích (mutuje stav): péče z vysazených čtverců, vinobraní poměrně
 * k letošní úrodě (`squareVintageWork`, `squareWineL`). Bez potřebné práce žádnou – ves bez
 * vinice (i uložená před vínem) stav nemění.
 */
function startVineyardWork(state: VillageState, day: number, task: VineyardWork['task']): void {
  const squares = tendedSquares(state);
  const required = squares.reduce(
    (sum, s) => sum + (task === 'vintage' ? squareVintageWork(s, day) : squareVineCareWork(s)),
    0,
  );
  // sarančata sežrala letošní hrozny (disasters.md – Sarančata); bez náletu × 1
  const yieldL =
    task === 'vintage'
      ? squares.reduce((sum, s) => sum + squareWineL(s, day), 0) * fruitAfterLocusts(state, day)
      : 0;
  if (required > 0) state.vineyardWork = { task, required, done: 0, yieldL };
  else if (state.vineyardWork !== undefined) state.vineyardWork = null;
}

/**
 * Začátek dne ve vinicích (mutuje stav, před prací a jídlem dne – hned za sady). 1. 3.: péče
 * o vysazené čtverce (řez, kůly, okopávka – do konce srpna). 1. 9.: péče končí, vinobraní podle
 * letošní úrody (do konce října). 1. 11.: konec vinobraní – co se nesklidilo, zůstane na keřích;
 * zbytek práce zmizí, víno v zásobách zůstane (nekazí se) a kronika zapíše, kolik ho přibylo.
 * Opuštěná vinice se neošetřuje ani nesklízí.
 */
export function vineyardSeasonDay(state: VillageState, day: number): ChronicleEvent[] {
  const date = dateOfDayIndex(day);
  const events: ChronicleEvent[] = [];
  if (isOn(date, CARE_SEASON.end) && state.vineyardWork?.task === 'care') {
    state.vineyardWork = null;
  }
  if (isOn(date, VINTAGE_SEASON.end) && state.vineyardWork?.task === 'vintage') {
    const wineL = Math.round(pressedWineL(state.vineyardWork));
    if (wineL > 0) events.push({ day, kind: 'vintage', wineL });
    state.vineyardWork = null;
  }
  if (isOn(date, VINTAGE_SEASON.start)) startVineyardWork(state, day, 'vintage');
  if (isOn(date, CARE_SEASON.start)) startVineyardWork(state, day, 'care');
  return events;
}

/**
 * Sarančata během vinobraní (disasters.md – Sarančata; plán nákaz, Úloha 5): z hroznů, které ještě
 * visí na keřích, zbude díl `keep` – zbytek úrody i práce se zkrátí stejným dílem, vylisované víno
 * zůstane (mutuje stav; jako `capHarvest` u sadu). Mimo vinobraní nic – hrozny před ním ubere
 * `fruitAfterLocusts` při jeho začátku.
 */
export function locustsOnGrapes(state: VillageState, keep: number): void {
  const work = state.vineyardWork;
  if (work?.task !== 'vintage' || work.required <= 0 || work.done >= work.required) return;
  const required = work.done + (work.required - work.done) * keep;
  work.yieldL *= required / work.required;
  work.required = required;
}

/**
 * Práce dne ve vinicích (mutuje stav): vinobraní přidá víno do zásob poměrně k hotové práci –
 * hrozny se hned šlapou a lisují, kvašení se nepočítá (wine.md – Zpracování); péče je jen práce.
 */
export function workVineyards(state: VillageState, amount: number): void {
  const work = state.vineyardWork;
  if (!work || amount <= 0) return;
  const before = pressedWineL(work);
  work.done = Math.min(work.required, work.done + amount);
  const gained = pressedWineL(work) - before;
  if (gained > 0) state.wineL = villageWineL(state) + gained;
}

// Dílny zlata (plán 6, issue #13; gold.md – Pravidla 1–4): rýžovník, šperkař a mincíř.
import { dateOfDayIndex } from '../../calendar';
import { length2, type Landscape, type ObstacleLayer } from '../../landscape';
import { knowsDiscovery, NOT_YET_KNOWN } from '../core/discoveries';
import { goldPlacers } from '../core/premium-effects';
import { distanceFactor } from '../fields/fields';
import { villageNetWalk } from '../paths/village';
import type { Walk } from '../paths/walking';
import { GOLD, JEWELLER, MINT, PANNING } from '../rules/rules-gold';
import { addGood } from '../trade/trade';
import { jewelleryMaterialG } from '../trade/jewellery';
import { roundGold } from '../trade/market-prices';
import type { Craft, Workshop, WorkshopActivity } from '../types/types-crafts';
import type { Dwelling, VillageState } from '../types';
import type { WorkshopLabor } from './crafts';

/**
 * Zbytek pod touto mezí je jen šum desetinných čísel – zbytek náplavu (g) se dobere týž den,
 * zlato `n − ε` se ještě razí jako `n`.
 */
const EPSILON = 1e-9;

/** Dílny zlata – správce je nestaví a nepočítá s nimi (Rozhodnutí plánu 6, bod 10). */
export const GOLD_CRAFTS: readonly Craft[] = ['panner', 'jeweller', 'minter'];

/** Rýžovník nejde postavit na krajině bez zlatonosného náplavu (gold.md – Pravidla 1). */
export const PANNER_NO_PLACER = 'Bez zlatonosného náplavu';
/** Žádný náplav krajiny se už nevyplatí rýžovat (gold.md – Pravidla 1 a Rozhodnutí 4). */
export const PANNER_PLACERS_EMPTY = 'Náplavy jsou vyrýžované';

/** Zbývá na náplavu `index` (g) – `PANNING.placerG` − `goldPanned[index]`, nejméně 0. */
export function placerLeftG(state: Pick<VillageState, 'goldPanned'>, index: number): number {
  return Math.max(0, PANNING.placerG - (state.goldPanned?.[index] ?? 0));
}

/**
 * Výnos náplavu `index` na člověkoden vyučeného bez chůze (g; gold.md – Rozhodnutí 4): plný
 * `PANNING.gPerManDay` × zbytek ÷ `PANNING.placerG` – plný náplav 1 g, poloviční 0,5 g.
 */
export function placerYieldG(state: Pick<VillageState, 'goldPanned'>, index: number): number {
  return (PANNING.gPerManDay * placerLeftG(state, index)) / PANNING.placerG;
}

/**
 * Náplav `index` se ještě vyplatí rýžovat – výnos vyučeného (`placerYieldG`) aspoň
 * `PANNING.minYieldG` (gold.md – Rozhodnutí 4); pod prahem v něm zbytek zlata zůstane.
 */
export function placerWorthPanning(
  state: Pick<VillageState, 'goldPanned'>,
  index: number,
): boolean {
  return placerYieldG(state, index) >= PANNING.minYieldG - EPSILON;
}

/** Důvod, proč dílnu nejde postavit (gold.md – Pravidla 1 a 3), jinak null; ostatní řemesla null. */
export function workshopBlocked(
  state: VillageState,
  day: number,
  landscape: Landscape | null,
  craft: Craft,
): string | null {
  if (craft === 'panner') {
    const placers = goldPlacers(landscape);
    if (placers.length === 0) return PANNER_NO_PLACER;
    return placers.every((_, index) => !placerWorthPanning(state, index))
      ? PANNER_PLACERS_EMPTY
      : null;
  }
  // mincovna, až ji ves zná (gold.md – Pravidla 3; discoveries.md)
  if (craft === 'minter') return knowsDiscovery(state, 'mint', day) ? null : NOT_YET_KNOWN;
  return null;
}

// --- rýžování (gold.md – Pravidla 1 a 2) -------------------------------------------------------

/** Rýžuje se v měsících `PANNING.months` (teče voda bez ledu – duben až říjen). */
export function inPanningSeason(day: number): boolean {
  const { month } = dateOfDayIndex(day);
  return month >= PANNING.months.from && month <= PANNING.months.to;
}

/**
 * První den sezóny rýžování (1. 4.) – uložený náplav (i `null`) se zahodí a rýžovník si vybere
 * znovu nejbohatší (gold.md – Rozhodnutí 4).
 */
function panningSeasonStart(day: number): boolean {
  const date = dateOfDayIndex(day);
  return date.month === PANNING.months.from && date.day === 1;
}

/**
 * Chůze rýžovníka k náplavům po síti cest vsi (`villageNetWalk` – building-paths.md, pravidlo 6);
 * síť chůze se staví až při výběru náplavu. Bez krajiny undefined – vzdušně.
 */
export function pannerWalk(
  state: VillageState,
  day: number,
  landscape: Landscape | null,
  obstacles: ObstacleLayer | null,
): Walk | undefined {
  return landscape ? villageNetWalk(state, day, landscape, obstacles) : undefined;
}

/**
 * Nejbohatší náplav, který se vyplatí rýžovat (`placerWorthPanning`; nejvíc zbývajících gramů –
 * nejvyšší výnos, gold.md – Rozhodnutí 4), ke kterému se z dílny dojde: chůze `walk` (bez ní
 * vzdušně) na cm, jen konečná – přes potok bez brodu je `Infinity` a ta by se v JSON uložila jako
 * `null` (dopočet po kouscích by se rozešel s dopočtem vcelku). Při shodě bližší, pak nižší index;
 * žádný – null.
 */
export function choosePlacer(
  state: VillageState,
  dwelling: Dwelling,
  placers: readonly { x: number; z: number }[],
  walk?: Walk,
): { index: number; walkM: number } | null {
  const open = placers.flatMap((p, index) =>
    placerWorthPanning(state, index) ? [{ p, index, leftG: placerLeftG(state, index) }] : [],
  );
  if (open.length === 0) return null;
  const from = dwelling.position;
  const lengths = walk
    ? walk(
        from,
        open.map((o) => o.p),
      )
    : open.map((o) => length2(o.p.x - from.x, o.p.z - from.z));
  let best: { index: number; walkM: number } | null = null;
  let bestLeftG = 0;
  for (let k = 0; k < open.length; k++) {
    const walkM = Math.round(lengths[k]! * 100) / 100;
    if (!Number.isFinite(walkM)) continue;
    const { index, leftG } = open[k]!;
    if (best === null || leftG > bestLeftG || (leftG === bestLeftG && walkM < best.walkM)) {
      best = { index, walkM };
      bestLeftG = leftG;
    }
  }
  return best;
}

/** Uložený náplav rýžovníka platí – je mezi `placers` a ještě se vyplatí rýžovat. */
function keptPlacer(
  state: VillageState,
  kept: Workshop['placer'],
  placers: readonly { x: number; z: number }[],
): kept is { index: number; walkM: number } {
  return !!kept && kept.index < placers.length && placerWorthPanning(state, kept.index);
}

/**
 * Náplav rýžovníka `dwelling` na den `day` (mutuje jen `Workshop.placer`; gold.md – Rozhodnutí 4):
 * 1. 4. si vybere znovu nejbohatší (`choosePlacer`); v sezóně zůstane u uloženého, dokud je mezi
 * `placers` a vyplatí se; `null` platí do 1. 4.; chybí-li (nebo se náplav přestal vyplácet),
 * vybere ho `choosePlacer` a uloží. Null – žádný dosažitelný náplav, který se vyplatí.
 */
export function pannerPlacer(
  state: VillageState,
  dwelling: Dwelling,
  day: number,
  placers: readonly { x: number; z: number }[],
  walk?: Walk,
): { index: number; walkM: number } | null {
  const workshop: Workshop = dwelling.workshop!;
  const kept = workshop.placer;
  const seasonStart = panningSeasonStart(day);
  if (kept === null && !seasonStart) return null;
  if (!seasonStart && keptPlacer(state, kept, placers)) return kept;
  workshop.placer = choosePlacer(state, dwelling, placers, walk);
  return workshop.placer;
}

/**
 * Den rýžovníka: činnost, vyrýžované gramy, kde rýžoval a – přestal-li se náplav vyplácet – kolik
 * jich zbývá.
 */
export interface PannerOutput {
  activity: WorkshopActivity;
  pannedG: number;
  /** Náplav, kde dnes rýžoval (m) – scéna; nerýžoval – null. */
  site: { x: number; z: number } | null;
  /** Náplav se dnes přestal vyplácet – kolik náplavů krajiny se ještě vyplatí; jinak chybí. */
  exhaustedLeft?: number;
}

/**
 * Rýžovník rýžuje na náplavu (gold.md – Pravidla 1 a 2, Rozhodnutí 4): muži domácnosti z práce
 * dílny (`labor.craft`) × praxe (`labor.skill`) × výnos náplavu podle zbytku (`placerYieldG`)
 * ÷ přirážka za chůzi k náplavu (`distanceFactor`). Klesne-li výnos náplavu pod práh
 * (`placerWorthPanning`), další den jde k dalšímu (`Workshop.placer` se smaže) a zbytek v náplavu
 * zůstane. Zlato přibude do `VillageState.gold` a `goldPanned[index]`. Mimo sezónu `resting`, bez
 * náplavu `no-placer`. Náplav ze `Workshop.placer`; neplatí-li (volání bez `restingCrafters`),
 * vybere ho `pannerPlacer`.
 */
export function workPanner(
  state: VillageState,
  dwelling: Dwelling,
  labor: Pick<WorkshopLabor, 'craft' | 'skill'>,
  day: number,
  placers: readonly { x: number; z: number }[],
  walk?: Walk,
): PannerOutput {
  if (!inPanningSeason(day)) return { activity: 'resting', pannedG: 0, site: null };
  const kept = dwelling.workshop!.placer;
  const placer = keptPlacer(state, kept, placers)
    ? kept
    : pannerPlacer(state, dwelling, day, placers, walk);
  if (!placer) return { activity: 'no-placer', pannedG: 0, site: null };
  const yieldG = placerYieldG(state, placer.index);
  const output = (labor.craft * labor.skill * yieldG) / distanceFactor(placer.walkM);
  if (output <= 0) return { activity: 'producing', pannedG: 0, site: null };
  // gramy na setiny (`roundGold` – gold.md, Mince 2,4 g, bod 4): zlato vsi i náplav bez šumu
  const pannedG = roundGold(Math.min(output, placerLeftG(state, placer.index)));
  state.gold = roundGold((state.gold ?? 0) + pannedG);
  const panned = (state.goldPanned ??= []);
  while (panned.length <= placer.index) panned.push(0);
  panned[placer.index] = roundGold(panned[placer.index]! + pannedG);
  const site = placers[placer.index]!;
  if (placerWorthPanning(state, placer.index)) return { activity: 'producing', pannedG, site };
  // náplav se přestal vyplácet a neobnovuje se – další den rýžovník jde k dalšímu
  delete dwelling.workshop!.placer;
  const exhaustedLeft = placers.filter((_, index) => placerWorthPanning(state, index)).length;
  return { activity: 'producing', pannedG, site, exhaustedLeft };
}

// --- šperkař a mincovna (gold.md – Pravidla 3 a 4) ---------------------------------------------

/**
 * Šperkař zpracovává kov vsi (gold.md – Pravidla 4): práce dílny × praxe × `JEWELLER.gPerManDay`,
 * nejvýš co do kovu vsi (`jewelleryMaterialG`) ještě chybí. Zlato ani mince se nemění – roste
 * jen `jewelleryG`. Bez kovu `no-gold`, kapacita na kovu `resting`.
 */
export function workJeweller(
  state: VillageState,
  labor: Pick<WorkshopLabor, 'craft' | 'skill'>,
): { activity: WorkshopActivity; wroughtG: number } {
  const material = jewelleryMaterialG(state);
  if (material <= 0) return { activity: 'no-gold', wroughtG: 0 };
  const stored = state.jewelleryG ?? 0;
  const room = material - stored;
  if (room <= EPSILON) return { activity: 'resting', wroughtG: 0 };
  const wroughtG = Math.min(labor.craft * labor.skill * JEWELLER.gPerManDay, room);
  if (wroughtG <= 0) return { activity: 'producing', wroughtG: 0 };
  state.jewelleryG = stored + wroughtG;
  return { activity: 'producing', wroughtG };
}

/**
 * Mincíř razí zlato na mince (gold.md – Pravidla 3; Mince 2,4 g zlata za 90 kg obilí, bod 5): práce
 * dílny × praxe × `MINT.gPerManDay` gramů, nejvýš zlato ve vsi; mince váží `GOLD.coinGrams` (2,4 g),
 * razí se jen celé – 200 g je 83 mincí, zbytek zlata počká. Zlato se odečte a mince přičtou přes
 * `addGood` (gramy na setiny), součet zlato + mince × `coinGrams` se nemění. Méně zlata než na
 * minci – `no-gold`.
 */
export function workMinter(
  state: VillageState,
  labor: Pick<WorkshopLabor, 'craft' | 'skill'>,
  day: number,
): { activity: WorkshopActivity; mintedCoins: number } {
  const coins = Math.floor(
    Math.min((state.gold ?? 0) + EPSILON, labor.craft * labor.skill * MINT.gPerManDay) /
      GOLD.coinGrams,
  );
  if (!((state.gold ?? 0) + EPSILON >= GOLD.coinGrams))
    return { activity: 'no-gold', mintedCoins: 0 };
  if (coins <= 0) return { activity: 'producing', mintedCoins: 0 };
  addGood(state, 'gold', -coins * GOLD.coinGrams, day);
  addGood(state, 'coins', coins, day);
  return { activity: 'producing', mintedCoins: coins };
}

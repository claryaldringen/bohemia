// Pole a jejich díly pro panel a scénu.

import {
  VillageFieldPart,
  VillageOrchardSquare,
  VillageVineyardSquare,
  PartClearingView,
  VillageView,
  DAYS_PER_YEAR,
  type FieldOutlookView,
  type PartOutlookView,
  type WorkShortfallView,
} from './village-view-types';
import { fieldDamageViews, type FieldDamageView } from './wildlife-view';
import {
  partLossesView,
  partProtectionView,
  type PartLossesView,
  type PartProtectionView,
} from './disasters-view';
import { SceneFieldPart } from './village-view-scene-types';
import {
  CELL_SIZE_M,
  effectiveFertility,
  fallowYears,
  partRotation,
  partYearWork,
  partWalkDistance,
  squareExpectedYieldKg,
  squareWalkDistance,
  villageHoldings,
  forestBonus,
  clearingStage,
  burnFromDay,
  type ClearingStage,
  partStage,
  partOvergrowthYears,
  isOvergrown,
  squareCenter,
  fieldOutlook,
  type CraftCoverage,
  type Crop,
  type OutlookStep,
  type PartOutlook,
  type WorkShortfall,
  type FieldPart,
  type FieldSurface,
  type Landscape,
  type OrchardSquare,
  type VineyardSquare,
  type VineyardSquareSummary,
  type PartStage,
  type PartRotation,
  type PartYearWork,
  type SquareGrid,
  type TileCell,
  type VillageState,
} from '@bohemia/game';

/** Krok průběhu zakládání dílu pro scénu – obtisk se nepřestavuje při každém dotazu. */
const FOUNDING_WORK_STEP = 20;

/**
 * Díl pole pro scénu. Zakládaný díl nese průběh (`work`): 0 = jen vytyčený (kolíky a provázek),
 * pak se drn rozrývá po řádcích – zakládá se po dílech od nejbližšího k obydlí, rozpracovaný je
 * vždy jen jeden. Vzhled ostatních dílů zatím odhadne scéna (field-look.ts).
 */
export function scenePart(
  landscape: Landscape,
  part: { id: number; foundingDone: number; foundingCost: number },
  cell: TileCell,
  stage: PartStage,
  grid?: SquareGrid,
): SceneFieldPart {
  // natočené pole (fields.md – Natočené stavby): střed čtverce v mřížce pole a natočení
  const center = squareCenter(landscape, grid, cell);
  const scene: SceneFieldPart = {
    id: part.id,
    cell: { x: cell.x, y: cell.y },
    x: center.x,
    z: center.z,
    size: landscape.cellSizeM,
    ...(grid ? { rotation: grid.rotation } : {}),
    stage,
  };
  if (stage === 'founding') {
    const done = part.foundingCost > 0 ? part.foundingDone / part.foundingCost : 0;
    const step = Math.round(done * FOUNDING_WORK_STEP) / FOUNDING_WORK_STEP;
    scene.work = done > 0 ? Math.min(1, Math.max(1 / FOUNDING_WORK_STEP, step)) : 0;
  }
  return scene;
}

/**
 * Hromada osiva pro rozhraní (`VillageView.sowingSeed`) – osivo okna, které běží, nebo zimní osivo
 * na jař; pod 1 kg chybí.
 */
export function sowingSeedView(state: VillageState): Pick<VillageView, 'sowingSeed'> {
  const pile = state.sowingSeed;
  if (!pile || Math.round(pile.kg) < 1) return {};
  return {
    sowingSeed: { crop: pile.crop, kg: pile.kg, winter: pile.beforeWindow === true },
  };
}

/** Měsíc, kdy zelený len kvete – pole zmodrá (fields.md – Len, Co hráč vidí). */
export const FLAX_BLOOM_MONTH = 6;

/**
 * Pole pro panel výběru – výměra, úrodnost vážená plochou, díly podle stadia, povrchu a plodiny
 * a díly s popelem z vymýceného lesa.
 */
export function fieldViews(
  state: VillageState,
  day: number,
  coverage: CraftCoverage,
  landscape: Landscape | null,
): VillageView['fields'] {
  const holdings = villageHoldings(state);
  const work = partYearWork(state, day);
  const rotation = partRotation(state, day, work);
  const outlooks = new Map(
    [...fieldOutlook(state, day, coverage, landscape, work)].map(([id, o]) => [
      id,
      partOutlookView(o),
    ]),
  );
  const damage = fieldDamageViews(state, day);
  const holdingOf = (id: number): number | null => {
    const at = holdings.byPart.get(id);
    return at ? (holdings.sectors[at.sector]?.dwellingId ?? null) : null;
  };
  return state.fields.map((f) => {
    const parts = state.parts.filter((p) => p.fieldId === f.id);
    const areaM2 = parts.reduce((sum, p) => sum + p.areaM2, 0);
    const fertility =
      areaM2 > 0
        ? parts.reduce((sum, p) => sum + effectiveFertility(p, day) * p.areaM2, 0) / areaM2
        : 0;
    const stages: Partial<Record<PartStage, number>> = {};
    const surfaces: Partial<Record<FieldSurface, number>> = {};
    const crops: Partial<Record<Crop, number>> = {};
    const turn = { winter: 0, spring: 0, resting: 0 };
    let ashParts = 0;
    const clearing: Record<ClearingStage, number> = { fell: 0, dry: 0, burn: 0 };
    let ashBonus = 0;
    let overgrowingM2 = 0;
    for (const p of parts) {
      if (p.state === 'fallow' && (partOvergrowthYears(p) > 0 || isOvergrown(p))) {
        overgrowingM2 += p.areaM2;
      }
      const clearingNow = clearingStage(p, day);
      if (clearingNow !== null) clearing[clearingNow]++;
      const stage = partStage(p, day);
      stages[stage] = (stages[stage] ?? 0) + 1;
      surfaces[p.surface] = (surfaces[p.surface] ?? 0) + 1;
      if (p.state === 'sown') {
        const crop = p.crop ?? 'spring';
        crops[crop] = (crops[crop] ?? 0) + 1;
      }
      const r = rotation.get(p.id);
      if (r?.onTurn && (r.next === 'winter' || r.next === 'spring')) turn[r.next]++;
      else if (r?.next === 'fallow' && p.state === 'fallow') turn.resting++;
      if (p.bonusUntilDay !== null && p.bonusUntilDay >= day) ashParts++;
      ashBonus = Math.max(ashBonus, forestBonus(p, day));
    }
    return {
      id: f.id,
      areaM2,
      fertility,
      stages,
      surfaces,
      crops,
      turn,
      ashParts,
      ...(clearing.fell + clearing.dry + clearing.burn > 0 ? { clearing } : {}),
      ashBonus,
      overgrowingM2,
      ...fieldOutlookOf(parts.flatMap((p) => outlooks.get(p.id) ?? [])),
      parts: parts.map((p) =>
        fieldPartView(
          p,
          day,
          holdingOf(p.id),
          work.get(p.id),
          rotation.get(p.id),
          damage.get(p.id),
          {
            protection: partProtectionView(state, p.id),
            losses: partLossesView(state, day, p.id, work.get(p.id)?.crop?.crop),
            outlook: outlooks.get(p.id),
          },
        ),
      ),
    };
  });
}

/** Pořadí plodin ve výhledu pole a kroků v chybějící práci. */
const OUTLOOK_CROPS: readonly Crop[] = ['winter', 'spring', 'legume', 'flax'];
const OUTLOOK_STEPS: readonly OutlookStep[] = ['prep', 'sow', 'harvest'];

/** Chybějící práce okna pro panel – celé člověkodny; pod půl dne (zaokrouhlení) chybí celá. */
function shortfallView(s: WorkShortfall): WorkShortfallView | null {
  const manDays = Math.round(s.manDays);
  const ploughManDays = Math.round(s.ploughManDays);
  if (manDays <= 0 && ploughManDays <= 0) return null;
  return {
    steps: [...s.steps],
    endMonth: s.endMonth,
    ...(manDays > 0 ? { manDays } : {}),
    ...(ploughManDays > 0 ? { ploughManDays } : {}),
  };
}

/** Výhled dílu pro panel (`PartOutlookView`) – kg celé, vlivy v celých procentech. */
function partOutlookView(o: PartOutlook): PartOutlookView {
  const pct = (share: number): number => Math.round(share * 100);
  const short = o.short.flatMap((s) => shortfallView(s) ?? []);
  const effects = (['weather', 'wildlife', 'disasters', 'work'] as const).flatMap((key) => {
    const value = pct(o[key]);
    return value !== 0 ? [[key, value] as const] : [];
  });
  return {
    crop: o.crop,
    kg: Math.round(o.kg),
    fullKg: Math.round(o.fullKg),
    ...Object.fromEntries(effects),
    ...(short.length > 0 ? { short } : {}),
  };
}

/**
 * Výhled pole ze součtu dílů: úroda podle plodiny a okna, na která práce nestačí – jedno okno
 * (měsíc konce) jednou, kroky sjednocené (chybějící práce okna je za celou ves, u dílů stejná).
 */
function fieldOutlookOf(parts: readonly PartOutlookView[]): { outlook?: FieldOutlookView } {
  if (parts.length === 0) return {};
  const kg = new Map<Crop, number>();
  const windows = new Map<number, WorkShortfallView>();
  for (const p of parts) {
    kg.set(p.crop, (kg.get(p.crop) ?? 0) + p.kg);
    for (const s of p.short ?? []) {
      const seen = windows.get(s.endMonth);
      const steps = new Set([...(seen?.steps ?? []), ...s.steps]);
      windows.set(s.endMonth, { ...s, steps: OUTLOOK_STEPS.filter((x) => steps.has(x)) });
    }
  }
  const short = [...windows.values()].sort((a, b) => windowOrder(a) - windowOrder(b));
  return {
    outlook: {
      crops: OUTLOOK_CROPS.flatMap((crop) => (kg.has(crop) ? [{ crop, kg: kg.get(crop)! }] : [])),
      ...(short.length > 0 ? { short } : {}),
    },
  };
}

/** Pořadí oken od 1. 9. (hospodářský rok) – podzim napřed. */
const windowOrder = (s: WorkShortfallView): number => (s.endMonth + 3) % 12;

/** Podíl na setiny – v pohledu stačí, panel ukazuje celá procenta. */
const hundredths = (share: number): number => Math.round(share * 100) / 100;

/** Díl pole pro panel vybraného dílu – úsporně (výchozí údaje chybí). */
function fieldPartView(
  part: FieldPart,
  day: number,
  holding: number | null,
  work: PartYearWork | undefined,
  rotation: PartRotation | undefined,
  damage?: FieldDamageView,
  disasters: {
    protection?: PartProtectionView;
    losses?: PartLossesView;
    outlook?: PartOutlookView | undefined;
  } = {},
): VillageFieldPart {
  const ash = forestBonus(part, day);
  const crop = work?.crop;
  const areaM2 = Math.round(part.areaM2);
  const fertility = Math.round(effectiveFertility(part, day));
  const naturalFertility = Math.round(part.naturalFertility);
  return {
    id: part.id,
    ...(areaM2 !== CELL_SIZE_M * CELL_SIZE_M ? { areaM2 } : {}),
    fertility,
    ...(naturalFertility !== fertility ? { naturalFertility } : {}),
    ...(ash > 0 ? { ashBonus: ash } : {}),
    ...(part.surface !== 'meadow' ? { surface: part.surface } : {}),
    walkM: Math.round(partWalkDistance(part)),
    ...(damage ? { damage } : {}),
    ...(disasters.protection ? { protection: disasters.protection } : {}),
    ...(disasters.losses ? { losses: disasters.losses } : {}),
    ...(disasters.outlook ? { outlook: disasters.outlook } : {}),
    ...(holding !== null ? { holding } : {}),
    ...(part.state === 'sown' ? { sownYears: part.sownYears } : {}),
    ...(part.state === 'fallow' ? { fallowYears: fallowYears(part, day) } : {}),
    ...(work
      ? {
          work: {
            ...(crop
              ? {
                  crop: {
                    crop: crop.crop,
                    prep: crop.prep && { task: crop.prep.task, share: hundredths(crop.prep.share) },
                    sow: hundredths(crop.sow),
                    harvest: hundredths(crop.harvest),
                  },
                }
              : {}),
            ...(work.mow !== undefined ? { mow: hundredths(work.mow) } : {}),
          },
        }
      : {}),
    ...(rotation ? { next: rotation.next } : {}),
    ...(rotation?.rest ? { rest: rotation.rest } : {}),
    ...(part.abandoned ? { abandoned: true as const } : {}),
    ...(part.state === 'founding'
      ? {
          founding: {
            progress: hundredths(part.foundingCost > 0 ? part.foundingDone / part.foundingCost : 0),
            laborLeft: Math.round(Math.max(0, part.foundingCost - part.foundingDone) * 10) / 10,
            trees: part.trees ?? 0,
            ...(part.clearing ? { clearing: partClearingView(part, day) } : {}),
          },
        }
      : {}),
  };
}

/** Klučení dílu pro panel – fáze, zbývající stromy a první den pálení (jen po pádu posledního). */
function partClearingView(part: FieldPart, day: number): PartClearingView {
  const clearing = part.clearing;
  const stage = clearingStage(part, day) ?? 'fell';
  const burnFrom = burnFromDay(part);
  return {
    stage,
    treesLeft: clearing ? Math.max(0, clearing.fell.length - clearing.felled) : 0,
    ...(stage !== 'fell' && burnFrom !== null ? { burnFrom } : {}),
  };
}

/** Čtverec sadu pro panel vybraného čtverce. */
export function orchardSquareView(
  square: OrchardSquare,
  day: number,
  waits: boolean,
): VillageOrchardSquare {
  const planted = square.plantedDay;
  const planting =
    planted !== null
      ? null
      : hundredths(square.plantingCost > 0 ? square.plantingDone / square.plantingCost : 0);
  return {
    cell: { x: square.cell.x, y: square.cell.y },
    areaM2: Math.round(square.areaM2),
    ageYears: planted === null ? null : Math.max(0, Math.floor((day - planted) / DAYS_PER_YEAR)),
    expectedYieldKg: Math.round(squareExpectedYieldKg(square, day)),
    planting,
    plantingWaits: planting !== null && waits,
    renewal: square.renewal !== undefined,
    walkM: Math.round(squareWalkDistance(square)),
  };
}

/**
 * Čtverec vinice pro panel (wine.md – Co hráč vidí): rok, odhad úrody, svah ke slunci, výsadba.
 * Rok a úrodu dává `VillageSummary.vineyards` (`summary`), výsadbu a chůzi čtverec ve stavu.
 */
export function vineyardSquareView(
  square: VineyardSquare,
  summary: Pick<VineyardSquareSummary, 'year' | 'expectedYieldL' | 'sunny'>,
  waits: boolean,
): VillageVineyardSquare {
  const planting =
    square.plantedDay !== null
      ? null
      : hundredths(square.plantingCost > 0 ? square.plantingDone / square.plantingCost : 0);
  return {
    cell: { x: square.cell.x, y: square.cell.y },
    areaM2: Math.round(square.areaM2),
    year: summary.year,
    expectedYieldL: Math.round(summary.expectedYieldL),
    sunny: summary.sunny,
    planting,
    plantingWaits: planting !== null && waits,
    walkM: Math.round(square.walkDistanceM ?? square.distanceM),
  };
}

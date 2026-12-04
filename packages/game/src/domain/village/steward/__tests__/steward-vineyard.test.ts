import { beforeAll, describe, expect, it } from 'vitest';
import { dateOfDayIndex, dayIndexOf } from '../../../calendar';
import {
  CURRENT_LAYER_VERSIONS,
  generateLandscape,
  obstaclesOf,
  tileCenterWorld,
  type Landscape,
} from '../../../landscape';
import { foundVillage } from '../../core/actions';
import { NO_CRAFTS } from '../../core/productivity';
import { applyBuildIntent } from '../../buildings/build-intent';
import { cancelConstruction } from '../../buildings/cancel-construction';
import { squareFullYearWork, villageVineyards } from '../../buildings/vineyard';
import { vineyardGround } from '../../placement/vineyard-slope';
import { STEWARD } from '../../rules/rules-steward';
import { farmCells, planSettlement } from '../steward-plan';
import { newSteward } from '../steward-state';
import { fieldTiles } from '../steward-land';
import { extraSteps, vineyardSpareWork, vineyardStep } from '../steward-extras';
import type { StewardContext, StewardMode } from '../steward';
import type { StewardOutlook } from '../steward-outlook';
import type { VillageState } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';

// Krok 8b dne správce – vinice (wine.md – Vinice jako stavba; Martin 3. 12. 2026: „ano“ – jen na
// svahu ke slunci a s prací, která zbude po polích; plán vína – Rozhodnutí plánu, bod 12).

const landscape = generateLandscape(1, CURRENT_LAYER_VERSIONS);
const obstacles = obstaclesOf(landscape);

/** Den správce v kalendářním dni (nejbližší dělitelný `everyDays` po `y. m. d.`). */
function dayOn(year: number, month: number, d: number): number {
  return Math.ceil(dayIndexOf({ year, month, day: d }) / STEWARD.everyDays) * STEWARD.everyDays;
}

/** Výhled s trvalým hrdlem půda: volná práce po polích (laborHa − landHa) × workPerHa. */
function outlookWith(spare: number, lasting: 'land' | 'labor' = 'land'): StewardOutlook {
  return {
    laborHa: 2 + spare / 40,
    workableHa: 2 + spare / 40,
    sowHa: Infinity,
    harvestHa: Infinity,
    threshHa: Infinity,
    seedHa: Infinity,
    landHa: 2,
    bottleneck: lasting,
    lasting,
    workPerHa: 40,
    landPeople: 20,
    sustainablePeople: 20,
  };
}

const PLENTY = 200;

function ctxOf(
  day: number,
  outlook: StewardOutlook = outlookWith(PLENTY),
  mode: StewardMode = 'growth',
  ground: Landscape = landscape,
): StewardContext {
  return {
    day,
    date: dateOfDayIndex(day),
    landscape: ground,
    obstacles,
    coverage: NO_CRAFTS,
    mode,
    outlook,
  };
}

/** Ves se správcem a hotovým plánem sídla založená v den `day`; volná práce štědrá. */
function village(day: number): VillageState {
  const site = landscape.villageSite;
  const c = tileCenterWorld(landscape, site.x, site.y);
  const founded = foundVillage({
    seed: 4242,
    day,
    dwellingPosition: { x: c.x, z: c.z, rotation: 0 },
  });
  let s = withBuiltFirstDwelling({ ...founded, steward: newSteward(day, true) });
  for (let k = 0; k < 12 && s.steward?.plan?.stage !== 'done'; k++) {
    s = planSettlement(s, s.lastDay, landscape, obstacles);
  }
  s.commonLaborHistory = Array.from({ length: 30 }, () => 60);
  return s;
}

const vineyardBuilds = (s: VillageState): number =>
  s.constructions.filter((c) => c.kind === 'vineyard').length;

/** Políčko jediného čtverce posledně založené vinice. */
function lastCell(s: VillageState): { x: number; y: number } {
  const vineyards = villageVineyards(s);
  return vineyards[vineyards.length - 1]!.squares[0]!.cell;
}

const APRIL_850 = dayOn(850, 4, 5);

describe('správce – vinice (krok 8b)', () => {
  let base: VillageState;
  let first: VillageState;
  beforeAll(() => {
    base = village(dayOn(849, 3, 1));
    first = structuredClone(base);
    vineyardStep(first, ctxOf(APRIL_850));
  }, 120_000);

  it('volná práce po polích: (laborHa − landHa) × workPerHa; hrdlo práce a ves bez polí 0', () => {
    expect(vineyardSpareWork(ctxOf(APRIL_850, outlookWith(120)))).toBeCloseTo(120, 6);
    expect(vineyardSpareWork(ctxOf(APRIL_850, outlookWith(120, 'labor')))).toBe(0);
    const bare = { ...outlookWith(120), landHa: 0 };
    expect(vineyardSpareWork(ctxOf(APRIL_850, bare))).toBe(0);
    const unknown = { ...outlookWith(120), laborHa: Infinity, workPerHa: 0 };
    expect(vineyardSpareWork(ctxOf(APRIL_850, unknown))).toBe(0);
  });

  it('v dubnu 850 založí jeden čtverec svahu ke slunci se značkou správce', () => {
    expect(vineyardBuilds(first)).toBe(1);
    const vineyards = villageVineyards(first);
    expect(vineyards).toHaveLength(1);
    const square = vineyards[0]!.squares[0]!;
    expect(vineyards[0]!.squares).toHaveLength(1);
    expect(square.sunny).toBe(true);
    expect(vineyardGround(landscape, undefined, square.cell)).toBe('sun');
    const c = first.constructions.find((x) => x.kind === 'vineyard')!;
    expect(first.steward?.built).toContain(c.id);
    // volné políčko má přednost před blokem polí plánu sídla
    const size = landscape.size;
    const blocks = new Set(base.steward!.plan!.farms.flatMap((f) => farmCells(f, size)));
    expect(blocks.size).toBeGreaterThan(0);
    expect(blocks.has(square.cell.y * size + square.cell.x)).toBe(false);
  });

  it('v březnu ani v roce 849 ne; v Nouzi ne', () => {
    for (const day of [dayOn(850, 3, 5), dayOn(849, 4, 5), dayOn(849, 5, 20), dayOn(850, 6, 5)]) {
      const s = structuredClone(base);
      vineyardStep(s, ctxOf(day));
      expect(vineyardBuilds(s)).toBe(0);
    }
    const s = structuredClone(base);
    extraSteps(s, ctxOf(APRIL_850, outlookWith(PLENTY), 'emergency'));
    expect(vineyardBuilds(s)).toBe(0);
  });

  it('ves s trvalým hrdlem práce nic', () => {
    const s = structuredClone(base);
    vineyardStep(s, ctxOf(APRIL_850, outlookWith(PLENTY, 'labor')));
    expect(vineyardBuilds(s)).toBe(0);
  });

  it('s rozestavěnou vinicí čeká; po výsadbě další čtverec vedle stávající vinice', () => {
    // bez plánu sídla (bloky polí by sousedy odsunuly za volná políčka)
    const waiting = structuredClone(first);
    vineyardStep(waiting, ctxOf(APRIL_850 + STEWARD.everyDays));
    expect(vineyardBuilds(waiting)).toBe(1);
    expect(villageVineyards(waiting)).toHaveLength(1);
    const planted = structuredClone(first);
    planted.constructions = planted.constructions.filter((c) => c.kind !== 'vineyard');
    delete planted.steward!.plan;
    const old = lastCell(planted);
    vineyardStep(planted, ctxOf(APRIL_850 + STEWARD.everyDays));
    expect(villageVineyards(planted)).toHaveLength(2);
    const next = lastCell(planted);
    expect(Math.abs(next.x - old.x) + Math.abs(next.y - old.y)).toBe(1);
  });

  it('volná práce, která neunese roční práci vinic i s novým čtvercem – nic', () => {
    const s = structuredClone(base);
    vineyardStep(s, ctxOf(APRIL_850, outlookWith(1)));
    expect(vineyardBuilds(s)).toBe(0);
    // stávající vinice: volná práce pokryje ji, ale ne další čtverec
    const planted = structuredClone(first);
    planted.constructions = planted.constructions.filter((c) => c.kind !== 'vineyard');
    const used = squareFullYearWork(villageVineyards(planted)[0]!.squares[0]!);
    const tight = structuredClone(planted);
    vineyardStep(tight, ctxOf(APRIL_850 + STEWARD.everyDays, outlookWith(used * 1.5)));
    expect(villageVineyards(tight)).toHaveLength(1);
    vineyardStep(planted, ctxOf(APRIL_850 + STEWARD.everyDays, outlookWith(used * 2.5)));
    expect(villageVineyards(planted)).toHaveLength(2);
  });

  it('nikdy na poli: políčko pod polem přeskočí', () => {
    const cell = lastCell(first);
    // pole 3 × 2 políčka přes políčko, které by správce jinak vzal (první, které jde – voda kolem)
    const fields = [-2, -1, 0].flatMap((ox) =>
      [-1, 0].map((oy) => {
        const cells = [0, 1].flatMap((dy) =>
          [0, 1, 2].map((dx) => ({ x: cell.x + ox + dx, y: cell.y + oy + dy })),
        );
        return applyBuildIntent(base, APRIL_850, landscape, obstacles, { kind: 'field', cells });
      }),
    );
    const field = fields.find((f) => f.ok);
    if (!field?.ok) throw new Error('Pole přes políčko vinice nejde založit.');
    const s = field.state;
    expect(fieldTiles(s, APRIL_850, landscape)).toContain(cell.y * landscape.size + cell.x);
    const onField = new Set(fieldTiles(s, APRIL_850, landscape));
    vineyardStep(s, ctxOf(APRIL_850));
    expect(vineyardBuilds(s)).toBe(1);
    const chosen = lastCell(s);
    expect(onField.has(chosen.y * landscape.size + chosen.x)).toBe(false);
    expect(vineyardGround(landscape, undefined, chosen)).toBe('sun');
  });

  it('veto hráče: zrušenou vinici správce na tom políčku znovu nezaloží', () => {
    const cell = lastCell(first);
    const c = first.constructions.find((x) => x.kind === 'vineyard')!;
    const cancelled = cancelConstruction(first, APRIL_850, c.id, landscape);
    expect(cancelled.steward?.vetoes).toContainEqual(
      expect.objectContaining({ kind: 'vineyard', cell }),
    );
    expect(villageVineyards(cancelled)).toHaveLength(0);
    vineyardStep(cancelled, ctxOf(APRIL_850 + STEWARD.everyDays));
    expect(vineyardBuilds(cancelled)).toBe(1);
    expect(lastCell(cancelled)).not.toEqual(cell);
  });

  it('ves bez svahu ke slunci nic', () => {
    const flat: Landscape = { ...landscape, heights: new Float32Array(landscape.heights.length) };
    const s = structuredClone(base);
    vineyardStep(s, ctxOf(APRIL_850, outlookWith(PLENTY), 'growth', flat));
    expect(vineyardBuilds(s)).toBe(0);
  });
});

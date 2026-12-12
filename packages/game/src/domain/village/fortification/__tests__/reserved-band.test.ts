import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { packObstacles } from '../../../landscape';
import { foundVillage } from '../../core/actions';
import { makeLandscape } from '../../__tests__/placement-fixtures';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import {
  checkFortificationPlacement,
  FORT_OVER_BUILDING,
} from '../../placement/placement-fortifications';
import { freeShape } from '../../placement/placement-geometry';
import { checkFootprintFree } from '../../placement/placement-land';
import { placementVillageOf } from '../../placement/placement-village';
import { polygonsOverlap, type Point } from '../../placement/polygon';
import { FORTIFICATIONS } from '../../rules/rules-fortifications';
import type { VillageState } from '../../types';
import { bandLine, fortificationBand, reservedBand } from '../band';
import { hullOffsetPoints } from '../proposal';
import { fortificationCore, proposeFortification } from '../state/fortification-proposal';
import { startSectionUpgrade } from '../state/fortification-upgrade';
import { outlineOf, startFortification, villageFortifications } from '../state/fortifications';

// Vyhrazený pás opevnění (fortifications.md – Obvod, Vyhrazený pás; Martin 12. 12. 2026: „stavba
// opevnění ať je rovnou tak široká, aby se tam vešly všechna pozdější vylepšení i když polský plot
// nebo palisáda jsou na začátku tenké“). Krajina 16 × 16 políček po 15 m.

const DAY = dayIndexOf({ year: 600, month: 3, day: 15 });
const EMPTY = packObstacles([], 16, 15);
const landscape = makeLandscape();

/** Ves s dvorcem – dům uprostřed políčka (8, 8), dvůr na políčku (9, 8) za polským plotem. */
function manorVillage(): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 5, day: DAY, dwellingPosition: { x: 7.5, z: 7.5, rotation: 0 } }),
  );
  s.dwellings[0]!.plot = { cell: { x: 8, y: 8 }, variant: 'center', yard: { x: 9, y: 8 } };
  s.woodLogs = 20000;
  s.lastDay = DAY;
  return s;
}

/** Ves s hotovou palisádou na bodech `points` (stavba dostavěná). */
function withPalisade(s: VillageState, points: Point[]): VillageState {
  const r = startFortification(s, DAY, landscape, EMPTY, { points, kind: 'palisade' });
  if (!r.ok) throw new Error(r.reason);
  const next = r.state;
  next.constructions = next.constructions.filter((c) => c.kind !== 'fortification');
  for (const seg of villageFortifications(next)[0]!.segments) {
    seg.builtDay = DAY;
    seg.state = 1;
  }
  next.woodLogs = 20000;
  return next;
}

/** Čtverec 1 × 1 m kolem bodu `p`. */
function squareAt(p: Point): Point[] {
  return [
    [p[0] - 0.5, p[1] - 0.5],
    [p[0] + 0.5, p[1] - 0.5],
    [p[0] + 0.5, p[1] + 0.5],
    [p[0] - 0.5, p[1] + 0.5],
  ];
}

describe('vyhrazený pás opevnění', () => {
  it('šířky z čísel druhů – hradba 8 m dovnitř a val vně 7 m ven, val na křivce 15 m', () => {
    const wall = {
      inM: FORTIFICATIONS.bandM.chamber,
      outM: FORTIFICATIONS.rampartOutside.outM,
    };
    for (const kind of ['fence', 'palisade', 'walkway', 'crib', 'chamber'] as const) {
      expect(reservedBand(kind)).toEqual(wall);
    }
    expect(wall).toEqual({ inM: 8, outM: 7 });
    expect(reservedBand('rampart')).toEqual({
      inM: FORTIFICATIONS.wallOnRampartBandM.chamber,
      outM: 0,
    });
    expect(reservedBand('rampart').inM).toBe(15);
    // val doplněný vně hradby – dál jen hradby bez valu
    expect(reservedBand('rampart', true)).toEqual(wall);
  });

  it('palisáda navržená kolem vsi s dvorcem – ochoz na úseku u dvora projde', () => {
    const s = manorVillage();
    const proposal = proposeFortification(s, DAY, landscape, EMPTY, 'palisade', { x: 0, z: 0 });
    expect(proposal.check.ok).toBe(true);
    expect(proposal.offsetM).toBe(
      reservedBand('palisade').inM + FORTIFICATIONS.proposal.clearanceM,
    );
    const built = withPalisade(s, proposal.points);
    const fort = villageFortifications(built)[0]!;
    const upgrade = startSectionUpgrade(built, DAY, landscape, EMPTY, {
      fortificationId: fort.id,
      segment: null,
      target: 'walkway',
    });
    expect(upgrade.ok ? null : upgrade.reason).toBeNull();
  });

  it('dřívější odstup (pás palisády + 3 m) – ochoz u dvorce neprojde, novou palisádu vyhrazení nepustí', () => {
    const s = manorVillage();
    const village = placementVillageOf(s, DAY);
    const core = fortificationCore(s, landscape);
    const tight = hullOffsetPoints(
      core,
      FORTIFICATIONS.bandM.palisade + FORTIFICATIONS.proposal.clearanceM,
    );
    // jen pás palisády (bez vyhrazení) by prošel – ochoz by se pak k dvorci nevešel
    const bare = checkFortificationPlacement(
      landscape,
      village,
      EMPTY,
      tight,
      'palisade',
      undefined,
      undefined,
      false,
    );
    expect(bare.ok).toBe(true);
    const segments = bare.outline!.segmentStarts.length - 1;
    const walkway = checkFortificationPlacement(
      landscape,
      village,
      EMPTY,
      tight,
      'walkway',
      new Map(Array.from({ length: segments }, (_, i) => [i, FORTIFICATIONS.bandM.walkway])),
    );
    expect(walkway.reason).toBe(FORT_OVER_BUILDING);
    // nová palisáda kontroluje celý vyhrazený pás
    const reserved = checkFortificationPlacement(landscape, village, EMPTY, tight, 'palisade');
    expect(reserved.reason).toBe(FORT_OVER_BUILDING);
  });

  it('vyhrazený pás stojící palisády zabírá místo jiným stavbám, paseka zůstane v šířce palisády', () => {
    const s = manorVillage();
    const proposal = proposeFortification(s, DAY, landscape, EMPTY, 'palisade', { x: 0, z: 0 });
    const built = withPalisade(s, proposal.points);
    const fort = villageFortifications(built)[0]!;
    const outline = outlineOf(landscape, fort)!;
    const village = placementVillageOf(built, DAY);
    const mid = (offsetM: number): Point => {
      const line = bandLine(outline, 0, offsetM);
      return line[Math.floor(line.length / 2)]!;
    };
    const free = (p: Point): string | null =>
      checkFootprintFree(landscape, village, [freeShape(squareAt(p))]).reason;
    // 5 m uvnitř (pás palisády 1,5 m, vyhrazeno 8 m) i 5 m vně (val vně 7 m) – opevnění
    expect(free(mid(5))).toBe('Stojí tu opevnění.');
    expect(free(mid(-5))).toBe('Stojí tu opevnění.');
    // za vyhrazeným pásem volno
    expect(free(mid(9.5))).toBeNull();
    expect(free(mid(-8.5))).toBeNull();
    // paseka v lese a pás bez vyhrazení – jen šířka palisády
    const bare = fortificationBand(landscape, fort, null, false);
    expect(bare.some((b) => polygonsOverlap(squareAt(mid(5)), b))).toBe(false);
    expect(bare.some((b) => polygonsOverlap(squareAt(mid(1)), b))).toBe(true);
  });

  it('mezera ve valu stavěná znovu vyhradí pás hradby bez valu – i ven přes křivku', () => {
    const s = manorVillage();
    const proposal = proposeFortification(s, DAY, landscape, EMPTY, 'rampart', { x: 0, z: 0 });
    const r = startFortification(s, DAY, landscape, EMPTY, {
      points: proposal.points,
      kind: 'rampart',
    });
    if (!r.ok) throw new Error(r.reason);
    const fort = structuredClone(villageFortifications(r.state)[0]!);
    for (const seg of fort.segments) seg.builtDay = DAY;
    fort.segments[0]!.demolishedDay = DAY + 1;
    const outline = outlineOf(landscape, fort)!;
    const line = bandLine(outline, 0, -5);
    const outside = squareAt(line[Math.floor(line.length / 2)]!);
    const covers = (band: Point[][]): boolean => band.some((b) => polygonsOverlap(outside, b));
    // zbořená mezera bez stavby nic, val na křivce ven nic
    expect(covers(fortificationBand(landscape, fort, null))).toBe(false);
    // stavba mezery znovu (hradba bez valu – `completeUpgrade`): val vně 7 m ven
    const runs = {
      byIndex: new Map([[0, { work: 'upgrade' as const, target: 'palisade' as const }]]),
      byPart: new Map(),
      all: null,
    };
    expect(reservedBand('palisade').outM).toBeGreaterThan(5);
    expect(covers(fortificationBand(landscape, fort, runs))).toBe(true);
  });
});

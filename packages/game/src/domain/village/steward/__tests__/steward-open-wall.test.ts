// Správce a hradba přes šíji (fortifications.md – Opevnění opřené o terén, Správce): při hrozbě
// porovná obvod kolem vsi s otevřenými hradbami od srázu k srázu a postaví, co je kratší.
import { describe, expect, it } from 'vitest';
import { dateOfDayIndex, dayIndexOf } from '../../../calendar';
import { obstaclesOf, packObstacles, promontoriesOf, type Landscape } from '../../../landscape';
import { generateAcceptedLandscape } from '../../../landscape/generate';
import { SKELETON_PREMIUM_VERSIONS } from '../../../landscape/premium/__tests__/skeleton-type-band';
import { SKELETON_BAND_CASES } from '../../../landscape/skeleton/__tests__/skeleton-band';
import { tileCenterWorld } from '../../../landscape/world';
import { fortEnclosed, leakPath, villageEnclosure } from '../../../war/fort-enclosure';
import { marchTerrain } from '../../../war/march-terrain';
import { foundVillage } from '../../core/actions';
import { finishFortification, startFortification } from '../../fortification/state/fortifications';
import { NO_CRAFTS } from '../../core/productivity';
import {
  fortificationCore,
  stewardFortificationProposal,
} from '../../fortification/state/fortification-proposal';
import {
  coreRingLengthM,
  openFortLines,
  stewardOpenFortProposal,
} from '../../fortification/state/fortification-open-proposal';
import type { Point } from '../../placement/polygon';
import { STEWARD } from '../../rules/rules-steward';
import type { VillageState } from '../../types';
import { makeLandscape } from '../../__tests__/placement-fixtures';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import { fortificationStep } from '../steward-extras';
import {
  fortLengthAs,
  fortPlanOf,
  refugeNeedM2,
  stewardFortificationFor,
  stewardMoatSection,
} from '../steward-fortification';
import { newSteward } from '../steward-state';
import type { StewardContext } from '../steward';
import type { StewardOutlook } from '../steward-outlook';

const DAY =
  Math.ceil(dayIndexOf({ year: 600, month: 10, day: 5 }) / STEWARD.everyDays) * STEWARD.everyDays;
const EMPTY = packObstacles([], 16, 15);
/** Dvorec na plošině – políčko (7, 7), svět ≈ (−7,5; −7,5). */
const HOME = { x: -7.5, z: -7.5, rotation: 0 };

// Srázy leží mezi středy políček (výška je bilineární) – plošina je o políčko širší, než kam
// dosáhne obvod kolem dvorce (hradba na srázu stát nesmí).
const inBlock = (x: number, y: number): boolean => x >= 4 && x <= 11 && y >= 4 && y <= 10;
/** Šíje 3 políčka (x = 7–9) od plošiny k okraji mapy – na sever (y ≥ 11) a na jih (y ≤ 3). */
const north = (x: number, y: number): boolean => x >= 7 && x <= 9 && y >= 11;
const south = (x: number, y: number): boolean => x >= 7 && x <= 9 && y <= 3;
const up = (on: (x: number, y: number) => boolean): Landscape =>
  makeLandscape({ height: (x, y) => (on(x, y) ? 30 : 0) });

const meadow = makeLandscape();
/** Ostroh: plošina 30 m nad okolím se srázy, ven jen šíjí na sever. */
const spur = up((x, y) => inBlock(x, y) || north(x, y));
/** Plošina se dvěma šíjemi. */
const saddle = up((x, y) => inBlock(x, y) || north(x, y) || south(x, y));
/** Široký hřbet: plošina přes 14 políček až k okraji – příčka je delší než obvod. */
const ridge = up((x, y) => x >= 1 && x <= 14 && y >= 4);

const OUTLOOK: StewardOutlook = {
  laborHa: Infinity,
  workableHa: Infinity,
  sowHa: Infinity,
  harvestHa: Infinity,
  threshHa: Infinity,
  seedHa: Infinity,
  landHa: 0,
  bottleneck: 'land',
  lasting: 'land',
  workPerHa: 0,
  landPeople: 0,
  sustainablePeople: 0,
};

function ctxOf(landscape: Landscape, day = DAY): StewardContext {
  return {
    day,
    date: dateOfDayIndex(day),
    landscape,
    obstacles: EMPTY,
    coverage: NO_CRAFTS,
    mode: 'growth',
    outlook: OUTLOOK,
  };
}

/** Ves se správcem, hrozbou nájezdu, stádem a dost klád i práce na opevnění. */
function village(): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 5, day: DAY - 400, dwellingPosition: HOME }),
  );
  s.steward = newSteward(DAY - 400, true);
  s.lastDay = DAY - 1;
  s.woodLogs = 5000;
  s.storesKg = 20000;
  s.commonLaborHistory = Array.from({ length: 30 }, () => 60);
  const herds = s.livestock!.herds;
  s.livestock = { ...s.livestock!, herds: { ...herds, cow: herds.cow + 60 } };
  s.threats = [{ kind: 'raid-here', day: DAY }];
  return s;
}

const closed = (s: VillageState, landscape: Landscape, day = DAY): boolean => {
  const enc = villageEnclosure(landscape, s, day);
  return enc !== null && leakPath(enc, HOME) === null;
};

/** Dostaví rozestavěná opevnění (stavby pryč, díly hotové). */
function finish(s: VillageState): void {
  s.constructions = s.constructions.filter((c) => c.kind !== 'fortification');
  for (const f of s.fortifications ?? []) for (const seg of f.segments) seg.builtDay ??= DAY;
}

const ringOf = (s: VillageState, l: Landscape, kind: 'fence' | 'palisade' | 'rampart') =>
  stewardFortificationProposal(s, DAY, l, EMPTY, kind, refugeNeedM2(s), STEWARD.fortMaxRings);

describe('správce – hradba přes šíji proti obvodu', () => {
  it('ves na ostrohu: postaví jednu čáru přes šíji, ves je uzavřená a hradba kratší než obvod', () => {
    const s = village();
    fortificationStep(s, ctxOf(spur));
    expect(s.fortifications).toHaveLength(1);
    const fort = s.fortifications![0]!;
    expect(fort.open).toBe(true);
    expect(s.steward!.built).toContain(fort.id);
    expect(closed(s, spur)).toBe(true);
    expect(fortEnclosed(villageEnclosure(spur, s, DAY)!, 0)).toBe(true);
    const ring = ringOf(village(), spur, fort.kind as 'palisade')!;
    const length = fortLengthAs(spur, fort, fort.kind)!;
    expect(length).toBeLessThan(ring.lengthM / 4);
    // rozestavěnou čáru nechá dostavět, nic dalšího nezakládá
    fortificationStep(s, ctxOf(spur, DAY + STEWARD.everyDays));
    expect(s.fortifications).toHaveLength(1);
  });

  it('vedle hotové čáry nestaví obvod ani další čáru – jen ji vylepšuje', () => {
    const s = village();
    fortificationStep(s, ctxOf(spur));
    finish(s);
    const before = s.fortifications![0]!.points;
    for (let k = 1; k <= 3; k++) {
      fortificationStep(s, ctxOf(spur, DAY + k * STEWARD.everyDays));
      for (const c of s.constructions.filter((x) => x.kind === 'fortification')) {
        expect(c.fortificationId).toBe(s.fortifications![0]!.id);
        expect(c.fortWork).not.toBe('build');
      }
      finish(s);
    }
    expect(s.fortifications).toHaveLength(1);
    expect(s.fortifications![0]!.points).toEqual(before);
  });

  it('dvě šíje: dvě čáry, každá jedno opevnění správce', () => {
    const s = village();
    fortificationStep(s, ctxOf(saddle));
    expect(s.fortifications).toHaveLength(2);
    expect(s.fortifications!.every((f) => f.open === true)).toBe(true);
    for (const f of s.fortifications!) expect(s.steward!.built).toContain(f.id);
    expect(closed(s, saddle)).toBe(true);
  });

  it('chybějící čáru doplní, když první už stojí', () => {
    const s = village();
    fortificationStep(s, ctxOf(saddle));
    const second = s.fortifications![1]!;
    s.fortifications = [s.fortifications![0]!];
    finish(s);
    expect(closed(s, saddle)).toBe(false);
    fortificationStep(s, ctxOf(saddle, DAY + STEWARD.everyDays));
    expect(s.fortifications).toHaveLength(2);
    expect(s.fortifications![1]!.open).toBe(true);
    expect(s.fortifications![1]!.points).toEqual(second.points);
    expect(closed(s, saddle, DAY + STEWARD.everyDays)).toBe(true);
  });

  it('ves v rovině: obvod jako dosud', () => {
    const s = village();
    for (const kind of ['fence', 'palisade', 'rampart'] as const) {
      expect(stewardFortificationFor(s, meadow, EMPTY, DAY, kind)).toEqual(ringOf(s, meadow, kind));
    }
    fortificationStep(s, ctxOf(meadow));
    expect(s.fortifications).toHaveLength(1);
    expect(s.fortifications![0]!.open).toBeUndefined();
  });

  it('čára delší než obvod: obvod', () => {
    const s = village();
    const ring = ringOf(s, ridge, 'palisade')!;
    // příčka přes hřbet měří 195 m, obvod palisády ≈ 172 m
    expect(ring.lengthM).toBeLessThan(195);
    expect(stewardFortificationFor(s, ridge, EMPTY, DAY, 'palisade')).toEqual(ring);
    expect(
      stewardOpenFortProposal(s, DAY, ridge, EMPTY, 'palisade', 0, STEWARD.fortMaxRings, 250),
    ).not.toBeNull();
  });

  it('útočiště za čárou malé: obvod', () => {
    const s = village();
    const ring = ringOf(s, spur, 'palisade')!;
    const open = stewardOpenFortProposal(
      s,
      DAY,
      spur,
      EMPTY,
      'palisade',
      refugeNeedM2(s),
      STEWARD.fortMaxRings,
      ring.lengthM,
    )!;
    expect(open.areaM2).toBeGreaterThanOrEqual(refugeNeedM2(s));
    // plošina nepojme víc, než má – s větší potřebou čáry nevyhoví
    expect(
      stewardOpenFortProposal(
        s,
        DAY,
        spur,
        EMPTY,
        'palisade',
        open.areaM2 + 3000,
        STEWARD.fortMaxRings,
        ring.lengthM,
      ),
    ).toBeNull();
  });

  it('příčky se zkoušejí všechny – projde až devátá nejkratší', () => {
    const s = village();
    const core = fortificationCore(s, spur);
    let asked = 0;
    const found = openFortLines(marchTerrain(spur), {
      core,
      existing: [],
      passages: { bridges: [], roads: [] },
      minDistM: 10,
      maxLengthM: 200,
      place: (a, b) => {
        if (asked++ < 8) return null;
        const points: Point[] = [
          [a.x, a.z],
          [b.x, b.z],
        ];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        return { points, lengthM: Math.sqrt(dx * dx + dz * dz) };
      },
    });
    expect(asked).toBeGreaterThan(8);
    expect(found?.lines).toHaveLength(1);
  });

  it('vodní příkop: hotový val přes šíji u vody správce napustí', () => {
    // rybníček na plošině hned u šíje – hladina ve výšce plošiny, dno příkopu pod ní
    const pond = makeLandscape({
      height: (x, y) => (inBlock(x, y) || north(x, y) ? 30 : 0),
      surface: (x, y) => (x === 6 && y === 10 ? 'water' : 'meadow'),
    });
    const line = stewardOpenFortProposal(
      village(),
      DAY,
      pond,
      EMPTY,
      'rampart',
      0,
      STEWARD.fortMaxRings,
      200,
    )!.lines[0]!;
    const started = startFortification(village(), DAY, pond, EMPTY, {
      points: line,
      kind: 'rampart',
      open: true,
    });
    if (!started.ok) throw new Error(started.reason);
    const s = started.state;
    finish(s);
    const fort = s.fortifications![0]!;
    s.steward!.built = [...(s.steward!.built ?? []), fort.id];
    expect(fortPlanOf(fort)).toMatchObject({ rampart: true, water: false });
    expect(stewardMoatSection(pond, fort)).not.toBeNull();
    // správce vylepšuje dál – napřed hradba na val, pak napustí příkop (úsek po úseku)
    const works: string[] = [];
    for (let k = 1; k <= 8 && !fortPlanOf(s.fortifications![0]!).water; k++) {
      const day = DAY + k * STEWARD.everyDays;
      fortificationStep(s, ctxOf(pond, day));
      for (const c of s.constructions.filter((x) => x.kind === 'fortification')) {
        works.push(c.fortWork ?? 'build');
        c.done = c.cost;
        finishFortification(s, c, day);
      }
      s.constructions = s.constructions.filter((c) => c.kind !== 'fortification');
    }
    expect(works).toContain('moat');
    expect(fortPlanOf(s.fortifications![0]!).water).toBe(true);
    expect(s.fortifications).toHaveLength(1);
  });

  it('Skalní meandr (seed 139): ves o dvou domech uzavřou čáry kratší než obvod', () => {
    const { landscape: l } = generateAcceptedLandscape(
      139,
      SKELETON_PREMIUM_VERSIONS,
      'meander-spur',
      SKELETON_BAND_CASES.brod,
    );
    const obstacles = obstaclesOf(l);
    const spot = promontoriesOf(l)[0]!.center;
    const c = tileCenterWorld(l, Math.round(spot.x), Math.round(spot.y));
    const home = { x: c.x, z: c.z, rotation: 0 };
    let s = withBuiltFirstDwelling(
      foundVillage({ seed: 5, day: DAY - 400, dwellingPosition: home }),
    );
    s.woodLogs = 50000;
    // druhý dům 80 m na západ – obvod těsně kolem obou měří ≈ 269 m
    const first = s.dwellings[0]!;
    s.dwellings = [
      first,
      { ...first, id: first.id + 1, position: { ...first.position, x: first.position.x - 80 } },
    ];
    // obvod kolem domů postavit nejde (posvátný háj, skalní výchozy) – mezí čar je obvod těsně
    // kolem jádra
    const need = refugeNeedM2(s);
    expect(
      stewardFortificationProposal(s, DAY, l, obstacles, 'palisade', need, STEWARD.fortMaxRings),
    ).toBeNull();
    const limit = coreRingLengthM(s, l, 'palisade')!;
    const open = stewardFortificationFor(s, l, obstacles, DAY, 'palisade')!;
    // jedna čára přes šíji (≈ 232,5 m) – zátky ≈ 0,6 m v koutech srázu, které únik jen
    // odklonily, správce vypustí
    expect(open.lines).toHaveLength(1);
    expect(open.lengthM).toBeGreaterThan(200);
    expect(open.lengthM).toBeLessThan(limit);
    for (const points of open.lines!) {
      const started = startFortification(s, DAY, l, obstacles, {
        points,
        kind: 'palisade',
        open: true,
      });
      if (!started.ok) throw new Error(started.reason);
      s = started.state;
    }
    // uzávěra celé mapy: od obou domů se ven nedojde
    const enc = villageEnclosure(l, s, DAY)!;
    for (const d of s.dwellings) expect(leakPath(enc, d.position)).toBeNull();
  }, 120_000);

  it('Skalní meandr (seed 1235): čáry plošinu neuzavřou – správce staví obvod', () => {
    const { landscape: l } = generateAcceptedLandscape(
      1235,
      SKELETON_PREMIUM_VERSIONS,
      'meander-spur',
      SKELETON_BAND_CASES.brod,
    );
    const obstacles = obstaclesOf(l);
    const spot = promontoriesOf(l)[0]!.center;
    const c = tileCenterWorld(l, Math.round(spot.x), Math.round(spot.y));
    const home = { x: c.x, z: c.z, rotation: 0 };
    const s = withBuiltFirstDwelling(
      foundVillage({ seed: 5, day: DAY - 400, dwellingPosition: home }),
    );
    s.woodLogs = 50000;
    const need = refugeNeedM2(s);
    const ring = stewardFortificationProposal(
      s,
      DAY,
      l,
      obstacles,
      'palisade',
      need,
      STEWARD.fortMaxRings,
    )!;
    // správce: čáry jsou delší než obvod – staví obvod jako dosud
    expect(stewardFortificationFor(s, l, obstacles, DAY, 'palisade')).toEqual(ring);
    // ani s mezí 300 m (hledá se po celé mapě) plošinu čáry neuzavřou – mezery mezi srázy leží
    // moc blízko u sebe a hradba na srázu stát nesmí
    expect(
      stewardOpenFortProposal(s, DAY, l, obstacles, 'palisade', need, STEWARD.fortMaxRings, 300),
    ).toBeNull();
  }, 120_000);
});

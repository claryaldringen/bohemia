import { describe, expect, it } from 'vitest';
import { dateOfDayIndex, dayIndexOf } from '../../../calendar';
import { foundVillage } from '../../core/actions';
import { advanceVillage } from '../../core/simulate';
import { harvestKg } from '../../core/year-plan';
import { harvestedApplesKg, orchardSeasonDay } from '../../buildings/orchard';
import { pressedWineL, vineyardSeasonDay } from '../../buildings/vineyard';
import { PLAN_HAY_KEEP, planAftermath, planMowing } from '../../livestock/hay';
import { pastureHa } from '../../livestock/livestock';
import { HAY_CUTS, HAY_WORK_PER_HA } from '../../rules';
import { LOCUSTS } from '../../rules/rules-contagion';
import type {
  ChronicleEvent,
  FarmSeason,
  FieldPart,
  HayMowing,
  SeasonCrop,
  VillageState,
} from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import { found } from '../../core/__tests__/simulate-fixtures';
import { dayPartLosses } from '../disasters';
import { contagionSeed, locustLanding, locustSwarm } from '../contagion-waves';
import { locustPartLoss, locustsDay } from '../locusts';
import { fruitAfterLocusts, meadowAfterLocusts, pastureAfterLocusts } from '../locust-effects';

// Sarančata – nálet (disasters.md – Sarančata; plán 2026-12-04-plagues.md – Rozhodnutí plánu,
// bod 13, Úloha 5): roj sedne a za 2 dny sežere nesklizené díly, louky a otavu, pastvu do konce
// října a polovinu jablek a hroznů; sklizené zůstává. Ves bez nákaz a bez vynucení beze změny.

const at = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });
const LAND = at(510, 8, 7);
const EAT = LAND + LOCUSTS.eatDays;
const cellAtZ = (y: number): { x: number; y: number } => ({ x: 64, y });

function part(id: number, y: number, areaM2 = 10_000): FieldPart {
  return {
    id,
    fieldId: id,
    areaM2,
    distanceM: 100,
    naturalFertility: 50,
    fertilityShare: 1,
    bonusUntilDay: null,
    state: 'sown',
    sownYears: 1,
    fallowSinceDay: null,
    foundingCost: 0,
    foundingDone: 0,
    surface: 'meadow',
    cell: cellAtZ(y),
  };
}

/** Plodina dílů: žeň `required` čd, hotovo `done`; setí bez práce (zasetá celá). */
function crop(
  name: SeasonCrop['crop'],
  partIds: number[],
  harvestedKg: number | null,
  done = 0,
  sheaved?: number,
): SeasonCrop {
  const tasks = { reclaim: 0, dig: 0, sow: 0, weed: 0, harvest: 10, thresh: 0 };
  return {
    crop: name,
    partIds,
    required: tasks,
    done: { ...tasks, harvest: done },
    harvestedKg,
    ...(sheaved !== undefined ? { sheaved: { harvest: sheaved, kg: 0 } } : {}),
  };
}

/** Ves: díly 1–3 jař (nesklizená), 4 ozim (sklizený ve stohu). Bez počasí kraje a bez nákaz. */
function village(seed = 7, founded = at(500, 9, 2)): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed, day: founded, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
  s.parts = [part(1, 64), part(2, 72), part(3, 75), part(4, 64)];
  s.season = {
    startDay: at(509, 9, 1),
    crops: [crop('spring', [1, 2, 3], null), crop('winter', [4], 1000)],
  } as FarmSeason;
  return s;
}

/** Vynutí sednutí roje v den `day` (dev mód – i bez `contagion`). */
function forceLocusts(s: VillageState, day: number): void {
  s.disasters = {
    ...s.disasters,
    override: { ...s.disasters?.override, locusts: { [day]: true } },
  };
}

/** Krok sarančat den po dni (bez zbytku simulace) – vrátí zápisy kroniky. */
function run(s: VillageState, from: number, to: number): ChronicleEvent[] {
  const events: ChronicleEvent[] = [];
  for (let day = from; day <= to; day++) events.push(...locustsDay(s, day));
  return events;
}

describe('nálet – sednutí a žraní', () => {
  it('roj 7. 8. sedne, za 2 dny sežere nesklizenou jař −80 %, sklizený ozim zůstane', () => {
    const s = village();
    forceLocusts(s, LAND);
    expect(run(s, LAND - 5, LAND)).toEqual([]);
    expect(s.locusts).toEqual({ firstYear: 510, landedDay: LAND, share: 1 });
    expect(run(s, LAND + 1, EAT - 1)).toEqual([]);
    expect(s.disasters?.losses).toBeUndefined();
    const events = run(s, EAT, EAT);
    expect(events).toEqual([{ day: EAT, kind: 'locusts', partIds: [1, 2, 3] }]);
    expect(s.disasters?.losses?.year).toBe(510);
    expect(s.disasters?.losses?.locusts?.['1']).toBeCloseTo(0.8, 12);
    expect(s.disasters?.losses?.locusts?.['4']).toBeUndefined();
    expect(locustPartLoss(s, 2, 510)).toBeCloseTo(0.8, 12);
    expect(locustPartLoss(s, 4, 510)).toBe(0);
    expect(locustPartLoss(s, 2, 511)).toBe(0);
    // žeň 31. 8.: sarančata se sloučí se škodou zvěře; jiný rok sklizně nic
    const losses = dayPartLosses(s, at(510, 8, 31), 'spring', [1, 4], { '1': { share: 0.5 } });
    expect(losses?.['1']?.share).toBeCloseTo(1 - 0.5 * 0.2, 12);
    expect(losses?.['4']?.share).toBeCloseTo(0, 12);
    expect(dayPartLosses(s, at(511, 8, 31), 'spring', [1], undefined)).toBeUndefined();
    // další dny nic; 1. 1. příštího roku po létě bez deště zůstanou v zemi vajíčka (líhně –
    // locust-hatch.test.ts)
    expect(run(s, EAT + 1, at(510, 12, 31))).toEqual([]);
    expect(s.locusts).toBeDefined();
    run(s, at(511, 1, 1), at(511, 1, 1));
    expect(s.locusts).toEqual({ firstYear: 510, landedDay: null, share: 1 });
  });

  it('co se sklidilo před náletem, zůstane celé – i to, co už je ve snopech', () => {
    const s = village();
    // jař: sklizeno 5 z 10 čd; ozim: 3 čd ve snopech z 31. 7., sklizeno 6
    s.season = {
      startDay: at(509, 9, 1),
      crops: [crop('spring', [1], null, 5), crop('winter', [2], null, 6, 3)],
    } as FarmSeason;
    forceLocusts(s, LAND);
    run(s, LAND, EAT);
    const spring = s.season.crops[0]!;
    const winter = s.season.crops[1]!;
    // dožnou se a jdou do snopů 31. 8.
    spring.done.harvest = 10;
    winter.done.harvest = 10;
    const day = at(510, 8, 31);
    const kg = (work: SeasonCrop, crop: 'spring' | 'winter', from = 0, eaten = true): number =>
      harvestKg(
        work,
        s.parts,
        day,
        'spring',
        eaten ? dayPartLosses(s, day, crop, work.partIds, undefined) : undefined,
        from,
      );
    // jař: polovina celá, polovina × 0,2
    expect(kg(spring, 'spring') / kg(spring, 'spring', 0, false)).toBeCloseTo(0.5 + 0.5 * 0.2, 10);
    // ozim od snopů (0,3): 0,3 sklizeno před náletem celé, 0,4 na poli × 0,2 → 0,38 ze 0,7
    expect(kg(winter, 'winter', 3) / kg(winter, 'winter', 3, false)).toBeCloseTo(0.38 / 0.7, 10);
  });

  it('od 1. 9. (nový hospodářský rok) díly nežere – ozim ještě nevzešel', () => {
    const s = village();
    const land = at(510, 9, 3);
    forceLocusts(s, land);
    const events = run(s, land, land + LOCUSTS.eatDays);
    expect(events).toEqual([{ day: land + LOCUSTS.eatDays, kind: 'locusts', partIds: [] }]);
    expect(s.disasters?.losses).toBeUndefined();
  });

  it('letos už sedl – podruhé nesedne ani nežere', () => {
    const s = village();
    s.disasters = { override: { locusts: { [LAND]: true, [LAND + 10]: true } } };
    run(s, LAND, LAND + 20);
    expect(s.locusts?.landedDay).toBe(LAND);
    expect(s.disasters?.losses?.locusts?.['1']).toBeCloseTo(0.8, 12);
  });
});

describe('louky, pastva, jablka a hrozny', () => {
  it('rozběhnutá otava: neposečená tráva −80 %, ves poseče víc luk', () => {
    const s = village();
    s.hay = {
      kg: 0,
      mowing: {
        partIds: [],
        squares: [{ cell: cellAtZ(64), areaM2: 10_000, distanceM: 50 }],
        required: 10,
        done: 2,
        yieldKg: 400,
        cut: 2,
        wanted: 4,
        needed: 3,
      } as unknown as HayMowing,
    } as VillageState['hay'];
    forceLocusts(s, LAND);
    const [event] = run(s, LAND, EAT);
    expect(event?.kind === 'locusts' && event.meadowShare).toBeCloseTo(0.8, 12);
    const mowing = s.hay!.mowing!;
    expect(mowing.hailFactor).toBeCloseTo(0.2, 12);
    // zbylá práce do stropu × 5 (nejvýš celá otava): 2 + 2 / 0,2 = 12 → 10; 2 + 1 / 0,2 = 7
    expect(mowing.wanted).toBeCloseTo(10, 12);
    expect(mowing.needed).toBeCloseTo(7, 12);
  });

  it('nálet před otavou: otava má jen 20 % trávy a ves na ni poseče víc luk', () => {
    const day = at(600, 5, 25);
    const s = village(3, at(595, 9, 1));
    s.lastDay = day;
    s.storesKg = 50_000;
    s.fields = [{ id: 1 }];
    s.season = null;
    s.parts = [1, 2, 3].map((id) => ({
      ...part(id, 60 + id),
      fieldId: 1,
      distanceM: id * 100,
      naturalFertility: 70,
      fertilityShare: 0.8,
      state: 'fallow' as const,
      sownYears: 0,
      fallowSinceDay: at(595, 9, 1),
    }));
    delete s.hay;
    const fed = (kg: number): number => kg * PLAN_HAY_KEEP;
    const need = { necessaryKg: fed(1000), capKg: fed(4500) };
    const first = planMowing(s, day, need)!;
    expect(first.partIds).toEqual([1, 2, 3]);
    first.done = first.required;
    s.hay = { kg: 4200, mowing: first };
    const aftermathDay = at(600, 8, 1);
    // bez náletu: chybí 0,3 t – stačí louka 1 (0,4 t otavy)
    const plain = planAftermath(s, need, undefined, aftermathDay)!;
    expect(plain.hailFactor).toBeUndefined();
    expect(plain.wanted).toBeCloseTo(HAY_WORK_PER_HA.worst * HAY_CUTS.aftermathWorkShare, 9);
    // roj sedl 18. 7., žral 20. 7. – otava 20 %: na 0,3 t je potřeba 1,5 t plné otavy → všechny louky
    s.locusts = { firstYear: 600, landedDay: at(600, 7, 18), share: 1 };
    expect(meadowAfterLocusts(s, aftermathDay)).toBeCloseTo(0.2, 12);
    const eaten = planAftermath(s, need, undefined, aftermathDay)!;
    expect(eaten.hailFactor).toBeCloseTo(0.2, 12);
    expect(eaten.wanted).toBeCloseTo(eaten.required, 9);
    expect(eaten.yieldKg).toBeCloseTo(plain.yieldKg, 9);
  });

  it('pastva × 0,2 do 31. 10., od 1. 11. a další rok celá', () => {
    const s = village();
    const base = pastureHa(s, at(510, 8, 20));
    expect(base).toBeGreaterThan(0);
    s.locusts = { firstYear: 510, landedDay: LAND, share: 1 };
    expect(pastureAfterLocusts(s, EAT - 1)).toBe(1);
    expect(pastureHa(s, at(510, 8, 20)) / base).toBeCloseTo(0.2, 12);
    expect(
      pastureHa(s, at(510, 10, 31)) / pastureHa({ ...s, locusts: undefined }, at(510, 10, 31)),
    ).toBeCloseTo(0.2, 12);
    expect(pastureAfterLocusts(s, at(510, 11, 1))).toBe(1);
    expect(pastureAfterLocusts(s, at(511, 8, 20))).toBe(1);
  });

  it('jablka sadu i jabloní u cest a hrozny vinic −50 % při začátku sklizně', () => {
    const s = village();
    s.orchards = [
      {
        id: 1,
        squares: [{ cell: cellAtZ(64), areaM2: 225, distanceM: 50, plantedDay: at(500, 3, 1) }],
      },
    ] as unknown as VillageState['orchards'];
    s.vineyards = [
      {
        id: 2,
        squares: [
          {
            cell: cellAtZ(70),
            areaM2: 225,
            distanceM: 50,
            plantingCost: 0,
            plantingDone: 0,
            plantedDay: at(500, 4, 1),
          },
        ],
      },
    ];
    s.roads = {
      ...s.roads,
      apples: [{ id: 3, roadId: 1, x: 30, z: 0, distanceM: 30, plantedDay: at(500, 3, 1) }],
    } as VillageState['roads'];
    const sept = at(510, 9, 1);
    const plain = structuredClone(s);
    const treesOnly = structuredClone(s);
    delete treesOnly.orchards;
    orchardSeasonDay(treesOnly, sept);
    // jabloně u cest plodí – bez nich by sad nesl celou úrodu sklizně
    expect(treesOnly.orchardWork!.yieldKg).toBeGreaterThan(0);
    orchardSeasonDay(plain, sept);
    vineyardSeasonDay(plain, sept);
    s.locusts = { firstYear: 510, landedDay: LAND, share: 1 };
    expect(fruitAfterLocusts(s, sept)).toBeCloseTo(0.5, 12);
    orchardSeasonDay(s, sept);
    vineyardSeasonDay(s, sept);
    expect(plain.orchardWork!.yieldKg).toBeGreaterThan(0);
    expect(plain.vineyardWork!.yieldL).toBeGreaterThan(0);
    expect(s.orchardWork!.yieldKg / plain.orchardWork!.yieldKg).toBeCloseTo(0.5, 12);
    expect(s.vineyardWork!.yieldL / plain.vineyardWork!.yieldL).toBeCloseTo(0.5, 12);
    // práce sklizně se nemění (jako u krup)
    expect(s.orchardWork!.required).toBeCloseTo(plain.orchardWork!.required, 12);
  });

  it('nálet během sklizně a vinobraní: nasbírané zůstane, ze zbytku polovina', () => {
    const s = village();
    s.orchards = [
      {
        id: 1,
        squares: [{ cell: cellAtZ(64), areaM2: 225, distanceM: 50, plantedDay: at(500, 3, 1) }],
      },
    ] as unknown as VillageState['orchards'];
    s.vineyards = [
      {
        id: 2,
        squares: [
          {
            cell: cellAtZ(70),
            areaM2: 225,
            distanceM: 50,
            plantingCost: 0,
            plantingDone: 0,
            plantedDay: at(500, 4, 1),
          },
        ],
      },
    ];
    orchardSeasonDay(s, at(510, 9, 1));
    vineyardSeasonDay(s, at(510, 9, 1));
    const apples = s.orchardWork!;
    const grapes = s.vineyardWork!;
    apples.done = apples.required / 4;
    grapes.done = grapes.required / 4;
    const picked = harvestedApplesKg(apples);
    const pressed = pressedWineL(grapes);
    const applesLeft = apples.yieldKg - picked;
    const grapesLeft = grapes.yieldL - pressed;
    const land = at(510, 9, 4);
    forceLocusts(s, land);
    const [event] = run(s, land, land + LOCUSTS.eatDays);
    expect(event).toMatchObject({ kind: 'locusts', fruitShare: 0.5 });
    expect(harvestedApplesKg(apples)).toBeCloseTo(picked, 9);
    expect(pressedWineL(grapes)).toBeCloseTo(pressed, 9);
    expect(apples.yieldKg - picked).toBeCloseTo(applesLeft / 2, 9);
    expect(grapes.yieldL - pressed).toBeCloseTo(grapesLeft / 2, 9);
  });
});

describe('roj ze seedu nákaz', () => {
  /** Rok a políčko, kde roj sedne (seed světa `worldSeed`). */
  function landingYear(seed: number, cell: { x: number; y: number }): number {
    for (let year = 500; year < 1500; year++) {
      if (locustLanding(seed, cell, year) !== null) return year;
    }
    throw new Error('Roj nikde nesedl.');
  }

  it('přílet vždy v okně 15. 7. – 15. 9. (20 seedů × 1000 let, 5 políček)', () => {
    let landings = 0;
    for (let w = 1; w <= 20; w++) {
      const seed = contagionSeed(w);
      for (const cell of [
        { x: 0, y: 0 },
        { x: 40, y: -30 },
        { x: -60, y: 55 },
        { x: 90, y: 0 },
        { x: -5, y: -95 },
      ]) {
        for (let year = 500; year < 1500; year++) {
          const day = locustLanding(seed, cell, year);
          if (day === null) continue;
          landings++;
          const date = dateOfDayIndex(day);
          expect(date.year).toBe(year);
          const md = date.month * 100 + date.day;
          expect(md).toBeGreaterThanOrEqual(715);
          expect(md).toBeLessThanOrEqual(915);
        }
      }
    }
    // ≈ 100 000 let map ÷ 150 ≈ 670
    expect(landings).toBeGreaterThan(450);
    expect(landings).toBeLessThan(900);
  });

  it('dvě vsi téže mapy – roj sedne týž den a sežere obě', () => {
    const seed = contagionSeed(5);
    const cell = { x: 3, y: -4 };
    const year = landingYear(seed, cell);
    const day = locustLanding(seed, cell, year)!;
    expect(locustSwarm(seed, year)).not.toBeNull();
    const a = village(11);
    const b = village(12);
    for (const s of [a, b]) {
      s.contagion = { seed, ...cell };
      s.season = { ...s.season!, startDay: at(year - 1, 9, 1) };
    }
    const from = at(year, 7, 1);
    const to = at(year, 9, 30);
    const ea = run(a, from, to);
    const eb = run(b, from, to);
    expect(a.locusts?.landedDay).toBe(day);
    expect(b.locusts?.landedDay).toBe(day);
    expect(ea.map((e) => e.day)).toEqual([day + LOCUSTS.eatDays]);
    expect(eb.map((e) => e.day)).toEqual([day + LOCUSTS.eatDays]);
    // sousední mapa (jiný los) – roj tam sedne jindy nebo vůbec, ne nutně týž den
    const neighbour = village(13);
    neighbour.contagion = { seed: contagionSeed(6), ...cell };
    run(neighbour, from, to);
    expect(neighbour.locusts?.landedDay ?? null).toBe(locustLanding(contagionSeed(6), cell, year));
  });
});

describe('simulace', () => {
  const FOUNDED = at(509, 3, 1);
  const START = at(510, 3, 1);
  const END = at(511, 3, 1);

  /** Ves se startovním polem (≈ 1,7 ha – simulate-fixtures) po roce. */
  function grown(seed: number): VillageState {
    return advanceVillage(found(FOUNDED, seed), START, null, null);
  }

  /** Stav bez klíče `contagion` (jen ten se smí lišit). */
  const without = (s: VillageState): VillageState => {
    const copy = structuredClone(s);
    delete copy.contagion;
    return copy;
  };

  it('ves s mapou bez náletu = ves bez nákaz bit po bitu (rok)', () => {
    const start = grown(21);
    // mapa, kam letos roj nesedne
    const seed = contagionSeed(8);
    const cell = { x: 10, y: 10 };
    expect(locustLanding(seed, cell, 510)).toBeNull();
    const plain = advanceVillage(start, END, null, null);
    const mapped = advanceVillage({ ...start, contagion: { seed, ...cell } }, END, null, null);
    expect(mapped.locusts).toBeUndefined();
    expect(JSON.stringify(without(mapped))).toBe(JSON.stringify(plain));
  });

  it('vynucený nálet v simulaci: kronika, ztráty dílů, po kouscích = vcelku', () => {
    const start = grown(22);
    const land = at(510, 7, 25);
    forceLocusts(start, land);
    const whole = advanceVillage(start, END, null, null);
    let chunked = start;
    while (chunked.lastDay < END) {
      chunked = advanceVillage(chunked, Math.min(END, chunked.lastDay + 9), null, null);
    }
    expect(JSON.stringify(chunked)).toBe(JSON.stringify(whole));
    const event = whole.chronicle.find((e) => e.kind === 'locusts');
    expect(event?.day).toBe(land + LOCUSTS.eatDays);
    // 1. 3. příštího roku čekají v zemi vajíčka (ves bez počasí kraje – léto bez deště)
    expect(whole.locusts).toEqual({ firstYear: 510, landedDay: null, share: 1 });
    expect(event?.kind === 'locusts' && event.partIds.length).toBeGreaterThan(0);
    // táž ves bez náletu sklidí víc jaře
    const plain = advanceVillage(
      { ...start, disasters: { ...start.disasters, override: {} } },
      END,
      null,
      null,
    );
    expect(plain.chronicle.some((e) => e.kind === 'locusts')).toBe(false);
    const springKg = (s: VillageState): number =>
      s.chronicle
        .filter((e) => e.kind === 'harvest' && e.day > land && e.crop !== 'winter')
        .reduce((sum, e) => sum + (e.kind === 'harvest' ? e.kg : 0), 0);
    expect(springKg(whole)).toBeLessThan(springKg(plain));
  });
});

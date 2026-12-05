import { describe, expect, it } from 'vitest';
import { dateOfDayIndex, dayIndexOf } from '../../../calendar';
import { foundVillage } from '../../core/actions';
import { allocateDay } from '../../core/labor';
import { advanceVillage } from '../../core/simulate';
import { partCenter } from '../../forest/forest-clearing';
import { LOCUSTS } from '../../rules/rules-contagion';
import type { ChronicleEvent, FarmSeason, FieldPart, SeasonCrop, VillageState } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import { found } from '../../core/__tests__/simulate-fixtures';
import { locustsDay } from '../locusts';
import {
  locustHatchWanted,
  meadowAfterLocusts,
  pastureAfterLocusts,
  workLocustHatch,
} from '../locust-effects';

// Líhně sarančat (disasters.md – Sarančata, Líhně a Kolik let – návrh Clauda, čeká na Martina,
// Otázka 6; plán 2026-12-04-plagues.md – Rozhodnutí plánu, bod 14, Úloha 12): po létě bez deště se
// další rok 1. 5. – 30. 6. líhnou, vesničané je vybíjejí napřed (1 čd na ha polí a luk), co
// nevybijí, sežere 1. 7. −60 % zeleného obilí (u slepic polovinu), luk a pastvy a v červenci sedne
// znovu – nejvýš 3 roky; deštivé léto nebo vybití všech líhní je konec.

const at = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });
const LAND = at(510, 8, 7);
const HATCH = at(511, 5, 1);
const AFTER = at(511, 7, 1);

function part(id: number, y: number): FieldPart {
  return {
    id,
    fieldId: id,
    areaM2: 10_000,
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
    cell: { x: 64, y },
  };
}

function crop(name: SeasonCrop['crop'], partIds: number[]): SeasonCrop {
  const tasks = { reclaim: 0, dig: 0, sow: 0, weed: 0, harvest: 10, thresh: 0 };
  return {
    crop: name,
    partIds,
    required: tasks,
    done: { ...tasks, harvest: 0 },
    harvestedKg: null,
  };
}

/**
 * Ves po náletu 7. 8. 510: díly 1–4 po 1 ha (1–3 jař, 4 ozim) na rok sklizně 511, obydlí se
 * slepicemi u dílu 1 (ostatní díly daleko). Bez počasí kraje (léto bez deště) a bez nákaz.
 */
function village(seed = 7): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed, day: at(500, 9, 2), dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
  s.parts = [part(1, 64), part(2, 104), part(3, 110), part(4, 116)];
  s.season = {
    startDay: at(510, 9, 1),
    crops: [crop('spring', [1, 2, 3]), crop('winter', [4])],
  } as FarmSeason;
  const home = partCenter(s, s.parts[0]!)!;
  s.dwellings[0]!.position = { ...s.dwellings[0]!.position, x: home.x, z: home.z };
  s.locusts = { firstYear: 510, landedDay: LAND, share: 1 };
  return s;
}

/** Vzdálenost středu dílu od obydlí vsi (m). */
function fromHome(s: VillageState, id: number): number {
  const c = partCenter(
    s,
    s.parts.find((p) => p.id === id)!,
  )!;
  const h = s.dwellings[0]!.position;
  return Math.sqrt((c.x - h.x) * (c.x - h.x) + (c.z - h.z) * (c.z - h.z));
}

/** Krok sarančat den po dni – vrátí zápisy kroniky. */
function run(s: VillageState, from: number, to: number): ChronicleEvent[] {
  const events: ChronicleEvent[] = [];
  for (let day = from; day <= to; day++) events.push(...locustsDay(s, day));
  return events;
}

describe('líhně – vajíčka a potřeba práce', () => {
  it('po náletu a suchém létě 1. 1. vajíčka, 1. 5. potřeba 1 čd × ha polí a luk', () => {
    const s = village();
    run(s, at(511, 1, 1), HATCH - 1);
    expect(s.locusts).toEqual({ firstYear: 510, landedDay: null, share: 1 });
    expect(locustHatchWanted(s, HATCH - 1)).toBe(0);
    // díl 3 leží ladem jako louka – počítá se taky; mladý les ne
    s.parts[2]!.state = 'fallow';
    s.parts[2]!.fallowSinceDay = at(507, 9, 1);
    s.parts.push({ ...part(5, 130), state: 'founding' });
    run(s, HATCH, HATCH);
    expect(s.locusts?.hatch).toEqual({ year: 511, need: 4 * LOCUSTS.hatch.workPerHa, done: 0 });
    expect(locustHatchWanted(s, HATCH)).toBe(4);
    expect(locustHatchWanted(s, at(511, 6, 30))).toBe(4);
    expect(locustHatchWanted(s, AFTER)).toBe(0);
  });

  it('po deštivém létě vajíčka nejsou – konec', () => {
    const s = village();
    s.disasters = { override: { weather: { 510: { summer: 'wet' } } } };
    run(s, at(511, 1, 1), at(511, 1, 1));
    expect(s.locusts).toBeUndefined();
    const harvest = village();
    harvest.disasters = { override: { weather: { 510: { summer: 'wetHarvest' } } } };
    run(harvest, at(511, 1, 1), at(511, 1, 1));
    expect(harvest.locusts).toBeUndefined();
  });

  it('nejvýš 3 roky od prvního náletu', () => {
    const s = village();
    const hatch = { need: 4, done: 2, left: 0.5 };
    s.locusts = {
      firstYear: 510,
      landedDay: at(511, 7, 10),
      share: 0.5,
      hatch: { year: 511, ...hatch },
    };
    run(s, at(512, 1, 1), at(512, 1, 1));
    expect(s.locusts).toEqual({ firstYear: 510, landedDay: null, share: 0.5 });
    s.locusts = {
      firstYear: 510,
      landedDay: at(512, 7, 10),
      share: 0.25,
      hatch: { year: 512, ...hatch },
    };
    run(s, at(513, 1, 1), at(513, 1, 1));
    expect(s.locusts).toBeUndefined();
  });
});

describe('líhně – vybíjení a škoda', () => {
  it('ves vybije všechno – ráno po poslední práci zápis a konec', () => {
    const s = village();
    run(s, at(511, 1, 1), HATCH);
    workLocustHatch(s, 3);
    expect(run(s, HATCH + 1, HATCH + 1)).toEqual([]);
    workLocustHatch(s, 1);
    expect(run(s, HATCH + 2, HATCH + 2)).toEqual([
      { day: HATCH + 2, kind: 'locust-hatch', done: 1, loss: 0 },
    ]);
    expect(s.locusts).toBeUndefined();
    expect(run(s, HATCH + 3, at(511, 12, 31))).toEqual([]);
    expect(s.disasters?.losses).toBeUndefined();
  });

  it('1. 7. škoda −60 % × nevybitý podíl, u obydlí se slepicemi poloviční; pastva a otava', () => {
    const s = village();
    expect(fromHome(s, 1)).toBeLessThanOrEqual(LOCUSTS.hatch.chickenM);
    for (const id of [2, 3, 4]) expect(fromHome(s, id)).toBeGreaterThan(LOCUSTS.hatch.chickenM);
    run(s, at(511, 1, 1), HATCH);
    workLocustHatch(s, 1);
    expect(run(s, HATCH + 1, AFTER - 1)).toEqual([]);
    expect(s.disasters?.losses).toBeUndefined();
    const events = run(s, AFTER, AFTER);
    expect(events).toHaveLength(1);
    const event = events[0]!;
    expect(event.kind === 'locust-hatch' && event.done).toBeCloseTo(0.25, 12);
    expect(event.kind === 'locust-hatch' && event.loss).toBeCloseTo(0.45, 12);
    expect(s.locusts?.hatch?.left).toBeCloseTo(0.75, 12);
    const losses = s.disasters?.losses;
    expect(losses?.year).toBe(511);
    expect(losses?.locusts?.['1']).toBeCloseTo(0.45 * LOCUSTS.hatch.chickenFactor, 12);
    expect(losses?.locusts?.['2']).toBeCloseTo(0.45, 12);
    expect(losses?.locusts?.['4']).toBeCloseTo(0.45, 12);
    // pastva a otava od 1. 7. do konce října × (1 − 0,6 × 0,75)
    expect(pastureAfterLocusts(s, AFTER - 1)).toBe(1);
    expect(pastureAfterLocusts(s, AFTER)).toBeCloseTo(0.55, 12);
    expect(pastureAfterLocusts(s, at(511, 11, 1))).toBe(1);
    expect(meadowAfterLocusts(s, at(511, 8, 1))).toBeCloseTo(0.55, 12);
  });

  it('zbytek v červenci sedne znovu – škoda × zbylý podíl, každá ves mapy svým dnem', () => {
    const days = new Set<number>();
    for (const seed of [7, 8, 9, 10, 11]) {
      const s = village(seed);
      run(s, at(511, 1, 1), HATCH);
      workLocustHatch(s, 2);
      run(s, AFTER, at(511, 7, 31));
      const landed = s.locusts?.landedDay ?? null;
      expect(landed).not.toBeNull();
      expect(dateOfDayIndex(landed!).month).toBe(7);
      expect(s.locusts?.share).toBeCloseTo(0.5, 12);
      days.add(landed!);
      // nálet zbytku: −80 % × 0,5 na nesklizené díly navíc ke škodě líhní (díl 2: 1 − 0,7 × 0,6)
      run(s, at(511, 8, 1), at(511, 8, 5));
      expect(s.disasters?.losses?.locusts?.['2']).toBeCloseTo(1 - 0.7 * 0.6, 12);
    }
    expect(days.size).toBeGreaterThan(1);
  });
});

describe('líhně – rozdělení práce a simulace', () => {
  const input = (capacity: number): Parameters<typeof allocateDay>[0] => ({
    capacity,
    householdElders: [0],
    potteryCoverage: 1,
    womenLabor: capacity / 2,
    tasks: [
      { name: 'weed', remaining: 10 },
      { name: 'harvest', remaining: 10 },
      { name: 'locust-hatch', remaining: 3 },
    ],
  });

  it('dospělí vybíjejí napřed – před pletím žen i ostatními úlohami', () => {
    const plenty = allocateDay(input(20));
    expect(plenty.taskAmounts[2]).toBeCloseTo(3, 12);
    expect(plenty.tasks['locust-hatch']).toBeCloseTo(3, 12);
    const short = allocateDay(input(3));
    const left = short.taskAmounts[2]!;
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThan(3);
    expect(short.taskAmounts[0]).toBe(0);
    expect(short.taskAmounts[1]).toBe(0);
    expect(short.common).toBeCloseTo(0, 12);
  });

  it('ves v simulaci líhně v květnu vybije, po kouscích = vcelku', () => {
    const start = advanceVillage(found(at(509, 3, 1), 22), at(510, 3, 1), null, null);
    start.disasters = { ...start.disasters, override: { locusts: { [at(510, 7, 25)]: true } } };
    const end = at(511, 8, 1);
    const whole = advanceVillage(start, end, null, null);
    let chunked = start;
    while (chunked.lastDay < end) {
      chunked = advanceVillage(chunked, Math.min(end, chunked.lastDay + 11), null, null);
    }
    expect(JSON.stringify(chunked)).toBe(JSON.stringify(whole));
    const hatch = whole.chronicle.filter((e) => e.kind === 'locust-hatch');
    expect(hatch).toHaveLength(1);
    expect(hatch[0]).toMatchObject({ kind: 'locust-hatch', done: 1, loss: 0 });
    const cleared = dateOfDayIndex(hatch[0]!.day);
    expect(cleared.year).toBe(511);
    expect(cleared.month).toBe(5);
    expect(whole.locusts).toBeUndefined();
  });
});

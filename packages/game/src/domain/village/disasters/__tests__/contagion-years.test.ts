import { describe, expect, it } from 'vitest';
import { dateOfDayIndex, dayIndexOf } from '../../../calendar';
import { advanceVillage } from '../../core/simulate';
import { goldenWorld, type GoldenWorld } from '../../core/__tests__/village-golden-fixture';
import { villageOxen } from '../../livestock/oxen';
import type { ChronicleEvent, VillageState } from '../../types';
import { cattlePlagueNear, contagionMapAt, locustLanding } from '../contagion-waves';
import { inLuckyYears } from '../../people/population';
import { keptCattlePens } from '../cattle-plague';
import { plagueHostDwelling } from '../plague';

// Ověření nákaz na vsi jako Vlkov (plán 2026-12-04-plagues.md, Úloha 19; disasters.md – Nákazy
// a sarančata – Ověření): ves zlatého otisku (20 let pod správcem – pole, stáda, rod, pojistka
// zásob) dostane vynucený mor, dobytčí mor v květnu (bez sena) a v červenci (po seči, se senem)
// a nálet sarančat s líhněmi v dalších letech. Ves žije dál bez úmrtí hladem, zásoby ani stáda
// nejsou záporné ani `null` a dopočet po kouscích (náhodné dělení dnů přes příchod vlny, nákazy,
// dny úmrtí, nálet, 1. 5., 30. 6. a 1. 7.) dá stav bit po bitu jako vcelku. Ves s mapou nákaz,
// kterou žádná vlna nezasáhne, simuluje bit po bitu jako ves bez nákaz (zlatý stav). Skutečný
// Vlkov z DB se přepočítává mimo repo – výsledky v disasters.md.

const at = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });
const dayYear = (day: number): number => dateOfDayIndex(day).year;

/** Dopočet po kouscích náhodné délky 1–`maxStep` dní (seed), každý klíčový den samostatně. */
function chunked(
  state: VillageState,
  to: number,
  world: GoldenWorld,
  seed: number,
  keyDays: readonly number[],
  maxStep = 20,
): VillageState {
  let a = seed >>> 0;
  // mulberry32 – vlastní náhoda testu (bez Math.random)
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const stops = [...new Set(keyDays.flatMap((d) => [d - 1, d, d + 1]))].sort((x, y) => x - y);
  let s = state;
  while (s.lastDay < to) {
    let end = Math.min(to, s.lastDay + 1 + Math.floor(next() * maxStep));
    const stop = stops.find((d) => d > s.lastDay && d < end);
    if (stop !== undefined) end = stop;
    s = advanceVillage(s, end, world.obstacles, world.landscape);
  }
  return s;
}

function withOverride(
  state: VillageState,
  override: NonNullable<NonNullable<VillageState['disasters']>['override']>,
): VillageState {
  return {
    ...state,
    disasters: {
      ...state.disasters,
      override: { ...state.disasters?.override, ...override },
    },
  };
}

const cows = (s: VillageState): number =>
  (s.livestock?.herds.cow ?? 0) + (s.livestock?.young?.cow ?? 0);

const deathsOf = (s: VillageState, cause: string, from: number): ChronicleEvent[] =>
  s.chronicle.filter((e) => e.kind === 'death' && e.day >= from && (e.cause ?? '') === cause);

/** Zásoby a stáda: žádné `null`, `NaN` ani záporné číslo. */
function badNumbers(s: VillageState): string[] {
  const bad: string[] = [];
  const check = (name: string, v: unknown): void => {
    if (v === null || (typeof v === 'number' && (!Number.isFinite(v) || v < 0))) bad.push(name);
  };
  check('storesKg', s.storesKg);
  check('legumesKg', s.legumesKg);
  check('meatKg', s.meatKg);
  check('cheeseKg', s.cheeseKg);
  check('applesKg', s.applesKg);
  check('hay.kg', s.hay?.kg);
  for (const part of ['herds', 'young'] as const) {
    for (const [k, v] of Object.entries(s.livestock?.[part] ?? {})) check(`${part}.${k}`, v);
  }
  for (const pen of s.pens ?? []) if ((pen.oxen ?? []).some((o) => o === null)) bad.push('oxen');
  const walk = (v: unknown, path: string): void => {
    if (v === null || (typeof v === 'number' && !Number.isFinite(v))) bad.push(path);
    else if (typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  walk(s.plague, 'plague');
  walk(s.cattlePlague, 'cattlePlague');
  walk(s.locusts, 'locusts');
  return bad;
}

describe('nákazy na vsi jako Vlkov', () => {
  const world = goldenWorld();
  const run = (start: VillageState, to: number): VillageState =>
    advanceVillage(start, to, world.obstacles, world.landscape);
  const END = at(524, 8, 31);
  const plain = run(world.start, END);

  it('mor – nemocní umírají (v hájení jen děti), mor skončí, ves žije dál bez hladu; po kouscích = vcelku', () => {
    // Ves zlatého otisku je v hájení (20 let od založení, `LUCKY_YEARS` 30): dospělí morem
    // neumírají, děti s šancí `deathChance` × `LUCKY_CHILD_DEATH_FACTOR` (0,175) – mor jednoho dne
    // tak nemusí zabít nikoho (los podle id domácnosti a dne). Den moru je proto první po týdnech
    // od 15. 6. 523, kdy los v den onemocnění někoho odsoudí (`plagueDeathDay`), ne pevné datum.
    // 5. 12. 2026: cesty ke stavbám změnily 20 let vsi – mor 15. 6. 523 dostal domácnost 472
    // místo 466 (5 dětí) a nikoho nezabil, dřív jedno dítě (building-paths.md – Pravidlo 1).
    let day = -1;
    let host: number | null = null;
    let before = run(world.start, at(523, 6, 14));
    for (let d = at(523, 6, 15); d <= at(523, 9, 30) && host === null; d += 7) {
      if (before.lastDay < d - 1) before = run(before, d - 1);
      const h = plagueHostDwelling(before, d);
      if (h === null) continue;
      const sick = run(withOverride(before, { plague: { [d]: h } }), d);
      if (sick.people.some((p) => p.plagueDeathDay !== undefined)) {
        day = d;
        host = h;
      }
    }
    expect(host).not.toBeNull();
    expect(inLuckyYears(world.start.foundedDay, day)).toBe(true);
    const forced = withOverride(world.start, { plague: { [day]: host! } });
    const whole = run(forced, END);
    const dead = deathsOf(whole, 'plague', day);
    const ended = whole.chronicle.find((e) => e.kind === 'plague-ended');
    expect(dead.length).toBeGreaterThan(0);
    // hájení: morem umírají jen děti
    expect(dead.every((e) => e.kind === 'death' && e.group === 'child')).toBe(true);
    expect(ended?.kind === 'plague-ended' && ended.dead).toBe(dead.length);
    expect(whole.plague).toBeUndefined();
    expect(deathsOf(whole, 'hunger', day)).toEqual([]);
    expect(badNumbers(whole)).toEqual([]);
    const parts = chunked(forced, END, world, 19, [day, ...dead.map((e) => e.day), ended!.day]);
    expect(JSON.stringify(parts)).toBe(JSON.stringify(whole));
  });

  it('dobytčí mor v květnu bez sena a v červenci se senem; po kouscích = vcelku', () => {
    for (const [name, day] of [
      ['květen', at(523, 5, 10)],
      ['červenec', at(523, 7, 15)],
    ] as const) {
      // 14. 12. 2026: první pár volů i bez rádla – ves má v květnu 523 ještě 2,7 t sena a skot na
      // seně se nenakazí; květnový případ je „bez sena“, proto se začíná dnem před nákazou
      // s vyprázdněným senem (červenec dál z celého běhu)
      const dayBefore = run(world.start, day - 1);
      const base =
        name === 'květen'
          ? { ...dayBefore, hay: { ...(dayBefore.hay ?? { mowing: null }), kg: 0 } }
          : world.start;
      const forced = withOverride(base, { cattlePlague: { [day]: true } });
      const before = name === 'květen' ? base : dayBefore;
      // den nákazy spřežení z pastvy (los vlny) a jestli ho ves ten den drží na seně – seno dostane
      // napřed spřežení (`keptCattlePens`), držené se z pastvy nenakazí
      const team = (before.pens ?? []).find((p) => (p.oxen?.length ?? 0) > 0)!;
      const arrived = run(forced, day);
      const teamDay = arrived.cattlePlague!.infectDay[team.id]!;
      const onHay =
        teamDay > day && keptCattlePens(run(arrived, teamDay - 1), teamDay).includes(team.id);
      const after = run(forced, day + 60);
      const event = after.chronicle.find((e) => e.kind === 'cattle-plague');
      // 5. 12. 2026: květen (seno 1,9 t) – krávy s mláďaty 7,8 → 1,2, voli 4 → 2 (za uhynulé ves
      // cvičí telata); červenec (seno 4,8 t) – skot na seně, nic neuhyne
      // 5. 12. 2026 (bez vyšlapanosti – building-paths.md, Pravidlo 2): ves má v květnu víc sena,
      // spřežení drží v den své nákazy na seně a voli neuhynou (dřív 4 → 2) – úhyn volů se proto
      // posuzuje podle držení na seně, ne pevně
      if (name === 'květen') {
        expect(event).toBeDefined();
        expect(cows(after)).toBeLessThan(cows(before) * 0.3);
        expect(cows(after)).toBeGreaterThan(0);
        if (onHay) {
          // 6. 12. 2026 (vzdálenosti práce po síti cest – building-paths.md, pravidla 6, 7): seno
          // může dojít po dni nákazy spřežení – voli pak uhynou i tak, nikdy jich nepřibude
          expect(villageOxen(after)).toBeLessThanOrEqual(villageOxen(before));
        } else {
          expect(villageOxen(after)).toBeLessThan(villageOxen(before));
        }
      } else {
        expect(event).toBeUndefined();
        expect(cows(after)).toBeGreaterThan(cows(before) * 0.95);
        expect(villageOxen(after)).toBe(villageOxen(before));
      }
      expect(after.cattlePlague).toBeUndefined();
      expect(deathsOf(after, 'hunger', day)).toEqual([]);
      expect(badNumbers(after)).toEqual([]);
      const parts = chunked(forced, day + 60, world, 29, [day, day + 1, day + 30]);
      expect(JSON.stringify(parts)).toBe(JSON.stringify(after));
    }
  });

  it('sarančata – nálet a líhně v dalších letech; ves bez úmrtí hladem; po kouscích = vcelku', () => {
    const day = at(523, 7, 15);
    const end = at(525, 8, 31);
    const forced = withOverride(world.start, {
      locusts: { [day]: true },
      weather: { 523: { summer: 'normal' }, 524: { summer: 'normal' } },
    });
    const whole = run(forced, end);
    const events = whole.chronicle.filter((e) => e.kind === 'locusts' || e.kind === 'locust-hatch');
    // 5. 12. 2026: roj sežere 358 dílů, líhně 524 ves 1. 5. vybije celé – další rok už nejsou
    const landed = events.find((e) => e.kind === 'locusts');
    expect(landed?.kind === 'locusts' && landed.partIds.length).toBeGreaterThan(0);
    expect(events.filter((e) => e.kind === 'locust-hatch').map((e) => dayYear(e.day))).toEqual([
      524,
    ]);
    expect(whole.locusts).toBeUndefined();
    expect(deathsOf(whole, 'hunger', day)).toEqual([]);
    expect(badNumbers(whole)).toEqual([]);
    const keyDays = [
      day,
      day + 2,
      ...[524, 525].flatMap((y) => [at(y, 5, 1), at(y, 6, 30), at(y, 7, 1)]),
      ...events.map((e) => e.day),
    ];
    const parts = chunked(forced, end, world, 37, keyDays, 25);
    expect(JSON.stringify(parts)).toBe(JSON.stringify(whole));
  });

  it('ves s mapou nákaz bez vlny = zlatý stav (bez nákaz) bit po bitu', () => {
    const map = contagionMapAt(500_001, { x: 48, y: 0 })!;
    for (let d = world.start.lastDay; d <= END; d += 7) {
      expect(cattlePlagueNear(map.seed, map, d)).toBeNull();
    }
    expect(locustLanding(map.seed, map, 523)).toBeNull();
    expect(locustLanding(map.seed, map, 524)).toBeNull();
    const withMap = run({ ...world.start, contagion: map }, END);
    const { contagion, ...rest } = withMap;
    expect(contagion).toEqual(map);
    expect(JSON.stringify(rest)).toBe(JSON.stringify(plain));
  });
});

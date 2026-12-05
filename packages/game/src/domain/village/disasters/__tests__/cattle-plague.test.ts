import { describe, expect, it } from 'vitest';
import { dateOfDayIndex, dayIndexOf } from '../../../calendar';
import { foundVillage } from '../../core/actions';
import { advanceVillage } from '../../core/simulate';
import { HAY } from '../../livestock/hay';
import { CATTLE_PLAGUE } from '../../rules/rules-contagion';
import { marketStance } from '../../trade/market-stance';
import type { ChronicleEvent, Pen, VillageState } from '../../types';
import { withBuiltFirstDwelling } from '../../__tests__/village-fixtures';
import {
  cattlePlagueDay,
  cattlePlagueNearby,
  keptCattlePens,
  LOOSE_OXEN_PEN,
} from '../cattle-plague';
import { cattlePlagueNear, cattlePlagueWaves, contagionSeed } from '../contagion-waves';

// Dobytčí mor ve vsi (disasters.md – Dobytčí mor; plán 2026-12-04-plagues.md – Rozhodnutí plánu,
// body 5 a 6): nákaza z pastvy a od ohrad do 50 m, úhyn 80 % po 3 týdny, skot na seně.

const at = (year: number, month: number, day: number): number => dayIndexOf({ year, month, day });

const TEAM = 10;
const CATTLE = 11;

/** Ohrada (druh, id, střed prvního čtverce), hotová dávno; voli po kusech (vycvičení). */
function pen(id: number, species: 'team' | 'cattle', x: number, oxen = 0, squares = 1): Pen {
  return {
    id,
    species,
    cell: { x: Math.round(x / 15), y: 20 },
    x,
    z: 300,
    extraSquares: Array.from({ length: squares - 1 }, (_, k) => ({
      cell: { x: Math.round(x / 15) + 1 + k, y: 20 },
      x: x + 15 * (k + 1),
      z: 300,
    })),
    builtDay: at(590, 1, 1),
    ...(species === 'team'
      ? { oxen: Array.from({ length: oxen }, () => ({ trainedDay: at(597, 4, 1) })) }
      : {}),
  };
}

/** Ves jako Vlkov – 40 krav v ohradě skotu, 8 volů v ohradě spřežení (100 m od sebe). */
function village(
  day: number,
  opts: { cows?: number; pens?: Pen[]; hayKg?: number } = {},
): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 11, day, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
  s.lastDay = day;
  s.storesKg = 50_000;
  s.livestock!.herds.cow = opts.cows ?? 40;
  s.livestock!.young.cow = 0;
  s.pens = opts.pens ?? [pen(TEAM, 'team', 100, 8, 2), pen(CATTLE, 'cattle', 200)];
  s.hay = { kg: opts.hayKg ?? 0, mowing: null };
  return s;
}

/** Vynutí vlnu na mapě vsi v den `day` (dev mód – i bez `contagion`). */
function forceWave(s: VillageState, day: number): void {
  s.disasters = {
    ...s.disasters,
    override: { cattlePlague: { [day]: true } },
  } as VillageState['disasters'];
}

interface Run {
  events: ChronicleEvent[];
  cows: number[];
  sick: Map<number, number>;
  lastPlagueDay: number | null;
}

/** Den po dni jen krok dobytčího moru (bez zbytku simulace) – kronika do stavu jako v simulaci. */
function run(s: VillageState, from: number, to: number): Run {
  const out: Run = { events: [], cows: [], sick: new Map(), lastPlagueDay: null };
  for (let d = from; d <= to; d++) {
    const events = cattlePlagueDay(s, d);
    s.chronicle.push(...events);
    out.events.push(...events);
    out.cows.push(s.livestock!.herds.cow);
    for (const sick of s.cattlePlague?.sick ?? []) out.sick.set(sick.penId, sick.since);
    if (s.cattlePlague) out.lastPlagueDay = d;
  }
  return out;
}

const oxenIn = (s: VillageState, id: number): number =>
  s.pens!.find((p) => p.id === id)!.oxen!.length;

describe('dobytčí mor ve vsi', () => {
  it('v květnu bez sena se všechny ohrady pasou, nakazí se do 30 dní a uhyne 80 % kusů', () => {
    const k = at(600, 5, 1);
    const s = village(k - 1);
    forceWave(s, k);
    const r = run(s, k - 1, k + 90);
    expect([...r.sick.keys()].sort()).toEqual([TEAM, CATTLE]);
    for (const since of r.sick.values()) {
      expect(since).toBeGreaterThanOrEqual(k);
      expect(since).toBeLessThanOrEqual(k + CATTLE_PLAGUE.infectWithinDays);
    }
    // Vlkov: 40 krav a 8 volů → 8 krav a 2 voli
    expect(s.livestock!.herds.cow).toBeCloseTo(8, 9);
    expect(oxenIn(s, TEAM)).toBe(2);
    // kronika: jeden zápis za vlnu, kusy sečtené
    const entries = s.chronicle.filter((e) => e.kind === 'cattle-plague');
    expect(entries).toEqual([
      expect.objectContaining({ kind: 'cattle-plague', from: k, cows: 32, oxen: 6 }),
    ]);
    expect(r.events).toHaveLength(1);
    // konec – úhyn doběhl dřív, takže klíč zmizí na konci posledního dne zamoření (until − 1)
    expect(s.cattlePlague).toBeUndefined();
    expect(r.lastPlagueDay).toBe(k + CATTLE_PLAGUE.infestedDays - 2);
  });

  it('úhyn krav rovnoměrně po 21 dní od dne po nákaze', () => {
    const k = at(600, 5, 1);
    const s = village(k - 1);
    forceWave(s, k);
    const r = run(s, k - 1, k + 90);
    const since = r.sick.get(CATTLE)!;
    const drops = r.cows.slice(1).map((c, i) => r.cows[i]! - c);
    const deathDays = drops.flatMap((d, i) => (d > 1e-9 ? [k - 1 + i + 1] : []));
    expect(deathDays).toHaveLength(CATTLE_PLAGUE.deathDays);
    expect(deathDays[0]).toBe(since + 1);
    expect(deathDays.at(-1)).toBe(since + CATTLE_PLAGUE.deathDays);
    for (const d of drops.filter((x) => x > 1e-9)) expect(d).toBeCloseTo(32 / 21, 9);
  });

  it('úhyn je podíl stáda – co ze stáda ubude jinak (výcvik volů, porážka), už neuhyne', () => {
    // Vlkov 10. 5. 924 (Úloha 19): ves za uhynulé voly cvičí telata ze stáda krav – s úhynem
    // počítaným z kusů na začátku vymřelo celé stádo i s mláďaty (10,9 → 0), kronika psala 5 krav
    const k = at(600, 5, 1);
    const s = village(k - 1);
    s.livestock!.young.cow = 10;
    forceWave(s, k);
    let since: number | null = null;
    for (let d = k - 1; d <= k + 90; d++) {
      s.chronicle.push(...cattlePlagueDay(s, d));
      since ??= s.cattlePlague?.sick.find((x) => x.penId === CATTLE)?.since ?? null;
      // po 5. dni úhynu odejde 20 krav (telata do výcviku)
      if (since !== null && d === since + 5) s.livestock!.herds.cow -= 20;
    }
    const alive = 1 - (CATTLE_PLAGUE.deathShare * 5) / CATTLE_PLAGUE.deathDays;
    const left = ((40 * alive - 20) * (1 - CATTLE_PLAGUE.deathShare)) / alive;
    expect(s.livestock!.herds.cow).toBeCloseTo(left, 9);
    // mláďata uhynou stejným podílem jako krávy (z odchodu telat do výcviku nic)
    expect(s.livestock!.young.cow).toBeCloseTo(10 * (1 - CATTLE_PLAGUE.deathShare), 9);
    // kronika: uhynulé krávy = 40 − 20 do výcviku − zbylé
    const entry = s.chronicle.find((e) => e.kind === 'cattle-plague');
    expect(entry?.kind === 'cattle-plague' && entry.cows).toBe(Math.round(20 - left));
  });

  it('po seči se senem stojí voli i krávy v ohradách na seně a z pastvy se nenakazí', () => {
    const k = at(600, 7, 1);
    const s = village(k - 1, { hayKg: 30_000 });
    forceWave(s, k);
    expect(keptCattlePens(s, k)).toEqual([TEAM, CATTLE]);
    const r = run(s, k - 1, k + 90);
    expect(r.sick.size).toBe(0);
    expect(s.livestock!.herds.cow).toBe(40);
    expect(oxenIn(s, TEAM)).toBe(8);
    expect(s.chronicle.some((e) => e.kind === 'cattle-plague')).toBe(false);
    expect(s.cattlePlague).toBeUndefined();
  });

  it('na seno, které nevydrží, napřed voli – krávy se pasou dál', () => {
    const k = at(600, 7, 1);
    const days = CATTLE_PLAGUE.infestedDays;
    // seno jen na voly na celé zamoření
    const s = village(k - 1, { hayKg: 8 * HAY.dailyKg.ox * days + 10 });
    forceWave(s, k);
    expect(keptCattlePens(s, k)).toEqual([TEAM]);
  });

  it('ohrada do 50 m od nakažené se nakazí i na seně, ve 120 m ne', () => {
    const k = at(600, 7, 1);
    const far = 12;
    const near = TEAM;
    const sick = 13;
    // skot: ohrada `far` (120 m) dostane 45 krav, `sick` zbylých 15; voli 40 m od `sick`
    const s = village(k - 1, {
      cows: 60,
      pens: [pen(near, 'team', 240, 8), pen(far, 'cattle', 320), pen(sick, 'cattle', 200)],
      hayKg: 17_000,
    });
    forceWave(s, k);
    // vlna už přišla – všechny ohrady se z pastvy nakazí zítra (jen ta, která se pase)
    s.cattlePlague = {
      from: k,
      until: k + CATTLE_PLAGUE.infestedDays,
      infectDay: { [near]: k + 1, [far]: k + 1, [sick]: k + 1 },
      sick: [],
      dead: { cows: 0, oxen: 0 },
    };
    expect(keptCattlePens(s, k + 1)).toEqual([near, far]);
    const r = run(s, k + 1, k + 90);
    expect(r.sick.get(sick)).toBe(k + 1);
    expect(r.sick.get(near)).toBe(k + 2);
    expect(r.sick.has(far)).toBe(false);
  });

  it('den před příchodem vlny (je na sousední mapě) už ves skot drží', () => {
    const k = at(600, 7, 1);
    const s = village(k - 3, { hayKg: 30_000 });
    forceWave(s, k);
    expect(keptCattlePens(s, k - 2)).toEqual([]);
    expect(keptCattlePens(s, k - 1)).toEqual([TEAM, CATTLE]);
    expect(cattlePlagueNearby(s, k - 1)).toEqual({ from: k - 1, until: k + 60 });
  });

  it('voli bez ohrady se pasou vždy a nakazí se', () => {
    const k = at(600, 5, 1);
    const s = village(k - 1, { cows: 0, pens: [], hayKg: 30_000 });
    s.looseOxen = Array.from({ length: 4 }, () => ({ trainedDay: at(597, 4, 1) }));
    forceWave(s, k);
    const r = run(s, k - 1, k + 90);
    expect(r.sick.has(LOOSE_OXEN_PEN)).toBe(true);
    expect(s.looseOxen).toHaveLength(1);
  });

  it('vlna ze seedu nákaz: příchod na mapu, den předem drží, mimo vlnu nic', () => {
    const seed = contagionSeed(424_242);
    let wave = null;
    for (let year = 520; !wave && year < 1400; year++) {
      wave = cattlePlagueWaves(seed, year).find((w) => {
        const month = dateOfDayIndex(w.start).month;
        return month >= 5 && month <= 9;
      });
    }
    expect(wave).toBeTruthy();
    const start = wave!.start;
    const s = village(start - 3, { hayKg: 30_000 });
    s.contagion = { seed, ...wave!.entry };
    expect(keptCattlePens(s, start - 2)).toEqual([]);
    expect(keptCattlePens(s, start - 1)).toEqual([TEAM, CATTLE]);
    run(s, start - 2, start - 1);
    expect(s.cattlePlague).toBeUndefined();
    run(s, start, start);
    expect(s.cattlePlague).toMatchObject({ from: start, until: start + 60 });
  });

  it('trh – s dobytčím morem nablízku ves skot nenabízí ani neshání', () => {
    const k = at(600, 7, 1);
    const none = village(k, { cows: 0 });
    const plague = village(k, { cows: 0 });
    forceWave(plague, k);
    const without = marketStance(none, k);
    expect(without.wants.cows).toBeGreaterThan(0);
    const withPlague = marketStance(plague, k);
    expect(withPlague.wants.cows).toBeUndefined();
    expect(withPlague.wants.trainedOxen).toBeUndefined();
    const many = village(k, { cows: 200, pens: [pen(CATTLE, 'cattle', 200, 0, 6)] });
    expect(marketStance(many, k).offer.cows).toBeGreaterThan(0);
    forceWave(many, k);
    expect(marketStance(many, k).offer.cows).toBeUndefined();
  });
});

describe('dobytčí mor v simulaci dne', () => {
  it('seno ubývá i v létě – držené kusy sní svou dávku', () => {
    const k = at(600, 7, 1);
    const days = 10;
    const base = village(k - 1, { hayKg: 30_000 });
    const plague = structuredClone(base);
    forceWave(plague, k);
    const a = advanceVillage(base, k - 1 + days, null);
    const b = advanceVillage(plague, k - 1 + days, null);
    const perDay = 8 * HAY.dailyKg.ox + 40 * HAY.dailyKg.cow;
    const eaten = a.hay!.kg - b.hay!.kg;
    expect(eaten).toBeGreaterThan(perDay * days * 0.97);
    expect(eaten).toBeLessThan(perDay * days * 1.03);
  });

  it('bez sena vlna v simulaci zabije skot; dopočet po kouscích = vcelku', () => {
    const k = at(600, 5, 1);
    const s = village(k - 1);
    forceWave(s, k);
    const whole = advanceVillage(s, k + 60, null);
    const first = advanceVillage(s, k + 17, null);
    const pieces = advanceVillage(first, k + 60, null);
    expect(JSON.stringify(pieces)).toBe(JSON.stringify(whole));
    const entry = whole.chronicle.find((e) => e.kind === 'cattle-plague');
    expect(entry).toMatchObject({ kind: 'cattle-plague', from: k });
    if (entry?.kind !== 'cattle-plague') throw new Error('chybí zápis');
    expect(entry.cows).toBeGreaterThan(20);
    expect(entry.oxen).toBeGreaterThan(3);
  });

  it('ves s mapou bez vlny simuluje rok bit po bitu jako ves bez nákaz', () => {
    const seed = contagionSeed(31_337);
    const from = at(600, 1, 1);
    const to = at(600, 12, 31);
    let cell: { x: number; y: number } | null = null;
    for (let x = 0; !cell && x < 50; x++) {
      const c = { x, y: 0 };
      let quiet = true;
      for (let d = from; quiet && d <= to + 1; d++) quiet = cattlePlagueNear(seed, c, d) === null;
      if (quiet) cell = c;
    }
    expect(cell).not.toBeNull();
    const plain = village(from - 1, { hayKg: 30_000 });
    const mapped = structuredClone(plain);
    mapped.contagion = { seed, ...cell! };
    const a = advanceVillage(plain, to, null);
    const b = advanceVillage(mapped, to, null);
    expect(b.cattlePlague).toBeUndefined();
    delete b.contagion;
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });
});

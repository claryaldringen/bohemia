// Rýžování zlata (plán 6, úloha 4; gold.md – Pravidla 1 a 2): sezóna, výběr náplavu, výkon
// rýžovníka, vyčerpání náplavu, náplav bez cesty a dopočet po kouscích.
import { beforeAll, describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { defaultAsset, generateAcceptedLandscape, type Landscape } from '../../../landscape';
import { foundVillage } from '../../core/actions';
import { goldPlacers } from '../../core/premium-effects';
import { NO_CRAFTS } from '../../core/productivity';
import { advanceVillage } from '../../core/simulate';
import { distanceFactor } from '../../fields/fields';
import { villageNetWalk } from '../../paths/village';
import type { Walk } from '../../paths/walking';
import { CRAFT_BASE } from '../../rules/rules-crafts';
import { PANNING } from '../../rules/rules-gold';
import type { Dwelling, Person, VillageState } from '../../types';
import { withBuiltFirstDwelling, withoutSmallGame } from '../../__tests__/village-fixtures';
import { newWorkshop, restingCrafters, workCrafts } from '../crafts';
import {
  choosePlacer,
  inPanningSeason,
  pannerPlacer,
  placerLeftG,
  placerWorthPanning,
  placerYieldG,
  workPanner,
} from '../gold-crafts';

const YEAR = 365.25;
const at = (month: number, day: number): number => dayIndexOf({ year: 601, month, day });
const PANNER = 50;
const PLACERS = [
  { x: 100, z: 0 },
  { x: 300, z: 0 },
];
const MASTER = { craft: 1, skill: 1 };
/** Vyrýžováno tolik, že v náplavu zbývá 84,01 g – výnos vyučeného těsně nad prahem 0,056 g. */
const EDGE_PANNED = 1_415.99;

const person = (id: number, years: number, dwellingId: number, day: number): Person => ({
  id,
  bornDay: day - Math.ceil(years * YEAR),
  dwellingId,
});

/** Ves s dílnou rýžovníka v `workshopAt` – vyučený muž a jeho žena; vesnice v (0, 0). */
function pannerVillage(day: number, workshopAt = { x: 0, z: 0 }): VillageState {
  const s = withBuiltFirstDwelling(
    foundVillage({ seed: 5, day, dwellingPosition: { x: 0, z: 0, rotation: 0 } }),
  );
  s.people = [person(2, 25, 1, day), person(3, 25, 1, day), person(4, 20, 1, day)];
  s.constructions = [];
  s.storesKg = 50_000;
  s.lastDay = day;
  s.nextId = 100;
  s.dwellings.push({
    id: PANNER,
    type: CRAFT_BASE.panner,
    builtDay: day,
    condition: 1,
    position: { ...workshopAt, rotation: 0 },
    workshop: newWorkshop('panner'),
  });
  s.people.push(person(60, 24, PANNER, day), { ...person(61, 22, PANNER, day), sex: 'female' });
  return withoutSmallGame(s);
}
const panner = (s: VillageState): Dwelling => s.dwellings.find((d) => d.id === PANNER)!;
const exhausted = (s: VillageState): { day: number; left: number }[] =>
  s.chronicle.flatMap((e) => (e.kind === 'placer-exhausted' ? [{ day: e.day, left: e.left }] : []));

describe('rýžování – náplavy předané přímo (bez krajiny – chůze vzdušně)', () => {
  it('výnos klesá se zbytkem náplavu: plný 1 g, poloviční 0,5 g, čtvrtinový 0,25 g; učeň půl', () => {
    for (const [before, gram] of [
      [0, 1],
      [750, 0.5],
      [1_125, 0.25],
    ] as const) {
      const s = pannerVillage(at(5, 1));
      s.goldPanned = [before, before];
      expect(placerYieldG(s, 0)).toBe(gram);
      expect(workPanner(s, panner(s), MASTER, at(5, 2), PLACERS)).toEqual({
        activity: 'producing',
        pannedG: gram,
        site: { x: 100, z: 0 },
      });
      expect(s.gold).toBe(gram);
      expect(s.goldPanned).toEqual([before + gram, before]);
      const young = pannerVillage(at(5, 1));
      young.goldPanned = [before, before];
      const out = workPanner(young, panner(young), { craft: 1, skill: 0.5 }, at(5, 2), PLACERS);
      // učeň polovinu, gramy na setiny (0,125 → 0,13)
      expect(out.pannedG).toBe(Math.round((gram / 2) * 100) / 100);
    }
  });

  it('30 květnových dní u náplavu 100 m: každý den výnos ze zbytku (gramy na setiny), méně než 30 g', () => {
    const s = pannerVillage(at(4, 30));
    let panned = 0;
    for (let d = 1; d <= 30; d++) {
      const expected = Math.round(((PANNING.placerG - panned) / PANNING.placerG) * 100) / 100;
      const out = workPanner(s, panner(s), MASTER, at(5, d), PLACERS);
      expect(out).toEqual({ activity: 'producing', pannedG: expected, site: { x: 100, z: 0 } });
      panned = Math.round((panned + expected) * 100) / 100;
    }
    expect(panned).toBeLessThan(30);
    expect(panned).toBeGreaterThan(29);
    expect(s.gold).toBe(panned);
    expect(s.goldPanned).toEqual([panned]);
    expect(panner(s).workshop!.placer).toEqual({ index: 0, walkM: 100 });
  });

  it('rýžovník jde na nejbohatší náplav, ne na nejbližší; při shodě bližší, pak nižší index', () => {
    const s = pannerVillage(at(5, 1));
    s.goldPanned = [750, 0];
    expect(choosePlacer(s, panner(s), PLACERS)).toEqual({ index: 1, walkM: 300 });
    const out = workPanner(s, panner(s), MASTER, at(5, 2), PLACERS);
    // plný náplav 300 m: 1 g ÷ 1,2 = 0,83 g
    expect(out).toEqual({ activity: 'producing', pannedG: 0.83, site: { x: 300, z: 0 } });
    s.goldPanned = [0, 0];
    expect(choosePlacer(s, panner(s), PLACERS)).toEqual({ index: 0, walkM: 100 });
  });

  it('pod prahem PANNING.minYieldG se nerýžuje – v náplavu zůstane zbytek', () => {
    const floorG = (PANNING.placerG * PANNING.minYieldG) / PANNING.gPerManDay;
    expect(floorG).toBeGreaterThan(0);
    expect(floorG).toBeLessThan(PANNING.placerG / 5);
    const s = pannerVillage(at(5, 1));
    s.goldPanned = [PANNING.placerG - floorG + 0.01, PANNING.placerG];
    expect(placerWorthPanning(s, 0)).toBe(false);
    expect(placerWorthPanning(s, 1)).toBe(false);
    expect(placerLeftG(s, 0)).toBeGreaterThan(0);
    expect(choosePlacer(s, panner(s), PLACERS)).toBeNull();
    const out = workPanner(s, panner(s), MASTER, at(5, 2), PLACERS);
    expect(out).toEqual({ activity: 'no-placer', pannedG: 0, site: null });
    expect(s.gold).toBeUndefined();
    s.goldPanned = [PANNING.placerG - floorG, PANNING.placerG];
    expect(placerWorthPanning(s, 0)).toBe(true);
  });

  it('1. 4. si rýžovník vybere znovu nejbohatší náplav; v sezóně zůstane u svého, dokud se vyplácí', () => {
    const s = pannerVillage(at(3, 30));
    s.goldPanned = [500, 0];
    panner(s).workshop!.placer = { index: 0, walkM: 100 };
    expect(pannerPlacer(s, panner(s), at(5, 2), PLACERS)).toEqual({ index: 0, walkM: 100 });
    expect(pannerPlacer(s, panner(s), at(4, 1), PLACERS)).toEqual({ index: 1, walkM: 300 });
    expect(panner(s).workshop!.placer).toEqual({ index: 1, walkM: 300 });
    // null platí do 1. 4., pak se hledá znovu
    panner(s).workshop!.placer = null;
    expect(pannerPlacer(s, panner(s), at(4, 2), PLACERS)).toBeNull();
    expect(
      pannerPlacer(s, panner(s), dayIndexOf({ year: 602, month: 4, day: 1 }), PLACERS),
    ).toEqual({
      index: 1,
      walkM: 300,
    });
  });

  it('sezóna: 31. 3. a 1. 11. se nerýžuje (resting), 1. 4. a 31. 10. ano', () => {
    const days = [at(3, 31), at(4, 1), at(10, 31), at(11, 1)];
    expect(days.map(inPanningSeason)).toEqual([false, true, true, false]);
    for (const [day, pans] of [
      [at(3, 31), false],
      [at(4, 1), true],
      [at(10, 31), true],
      [at(11, 1), false],
    ] as const) {
      const s = pannerVillage(day - 1);
      // mimo sezónu odpočívá a náplav nevybírá (bez chůze)
      if (!pans) {
        expect(restingCrafters(s, day, NO_CRAFTS).get(PANNER)).toBe('resting');
        expect(panner(s).workshop!.placer).toBeUndefined();
      }
      const out = workPanner(s, panner(s), MASTER, day, PLACERS);
      expect(out.activity).toBe(pans ? 'producing' : 'resting');
      expect(s.gold ?? 0).toBe(pans ? 1 : 0);
      expect(s.goldPanned).toEqual(pans ? [1] : undefined);
    }
  });

  it('okraj náplavu: výnos klesne pod práh, náplav se přestane vyplácet, další den náplav 1 (300 m)', () => {
    const s = pannerVillage(at(5, 1));
    // náplav 0: 84,01 g (výnos 0,056 g), náplav 1: 500 g; rýžovník je u náplavu 0 od začátku sezóny
    s.goldPanned = [1_415.99, 1_000];
    panner(s).workshop!.placer = { index: 0, walkM: 100 };
    const first = workPanner(s, panner(s), MASTER, at(5, 2), PLACERS);
    expect(first).toEqual({
      activity: 'producing',
      pannedG: 0.06,
      site: { x: 100, z: 0 },
      exhaustedLeft: 1,
    });
    expect(s.goldPanned).toEqual([1_416.05, 1_000]);
    expect(placerWorthPanning(s, 0)).toBe(false);
    expect(placerLeftG(s, 0)).toBeCloseTo(83.95, 9);
    expect(panner(s).workshop!.placer).toBeUndefined();
    const next = workPanner(s, panner(s), MASTER, at(5, 3), PLACERS);
    expect(next.exhaustedLeft).toBeUndefined();
    expect(next.site).toEqual({ x: 300, z: 0 });
    expect(panner(s).workshop!.placer).toEqual({ index: 1, walkM: 300 });
    expect(distanceFactor(300)).toBeCloseTo(1.2, 12);
    // 500 g z 1 500 g: 1 g × 1/3 ÷ 1,2 = 0,277… → 0,28 g (gold.md – Mince 2,4 g, bod 4)
    expect(next.pannedG).toBe(0.28);
    expect(s.goldPanned).toEqual([1_416.05, 1_000.28]);
    expect(s.gold).toBe(0.34);
  });

  it('oba náplavy pod prahem: napřed bohatší, pak no-placer; součet goldPanned = přírůstek zlata', () => {
    const s = pannerVillage(at(5, 1));
    s.goldPanned = [1_415.99, 1_415.98];
    s.gold = 7;
    const a = workPanner(s, panner(s), MASTER, at(5, 2), PLACERS);
    const b = workPanner(s, panner(s), MASTER, at(5, 3), PLACERS);
    const c = workPanner(s, panner(s), MASTER, at(5, 4), PLACERS);
    expect([a.site, b.site]).toEqual([
      { x: 300, z: 0 },
      { x: 100, z: 0 },
    ]);
    expect([a.exhaustedLeft, b.exhaustedLeft, c.exhaustedLeft]).toEqual([1, 0, undefined]);
    // 84,02 ÷ 1 500 ÷ 1,2 = 0,0467 → 0,05 g; 84,01 ÷ 1 500 = 0,056 → 0,06 g
    expect([a.pannedG, b.pannedG]).toEqual([0.05, 0.06]);
    expect(c).toEqual({ activity: 'no-placer', pannedG: 0, site: null });
    expect(panner(s).workshop!.placer).toBeNull();
    expect(s.goldPanned).toEqual([1_416.05, 1_416.03]);
    expect(s.gold).toBeCloseTo(7 + 0.05 + 0.06, 9);
  });

  it('při shodě vzdálenosti vyhraje nižší index', () => {
    const s = pannerVillage(at(5, 1));
    const tie = [
      { x: 0, z: 200 },
      { x: 200, z: 0 },
    ];
    expect(choosePlacer(s, panner(s), tie)).toEqual({ index: 0, walkM: 200 });
    expect(choosePlacer(s, panner(s), [...tie].reverse())).toEqual({ index: 0, walkM: 200 });
  });

  it('náplav bez cesty (Infinity) se nevybere a JSON nedostane null; vyrýžovaný také ne', () => {
    const s = pannerVillage(at(5, 1));
    const across: Walk = (_from, targets) => targets.map((t) => (t.x === 100 ? Infinity : 300));
    const placer = choosePlacer(s, panner(s), PLACERS, across);
    expect(placer).toEqual({ index: 1, walkM: 300 });
    expect(JSON.parse(JSON.stringify(placer))).toEqual({ index: 1, walkM: 300 });
    expect(choosePlacer(s, panner(s), PLACERS, (_f, t) => t.map(() => Infinity))).toBeNull();
    s.goldPanned = [0, 1_500];
    expect(choosePlacer(s, panner(s), PLACERS, across)).toBeNull();
    // uložený výběr je vždy konečné číslo – i po JSON
    const out = workPanner(s, panner(s), MASTER, at(5, 2), PLACERS, across);
    expect(out).toEqual({ activity: 'no-placer', pannedG: 0, site: null });
    expect(JSON.parse(JSON.stringify(panner(s).workshop))).toMatchObject({ placer: null });
  });

  it('placer: null v sezóně → no-placer (domácnost pracuje se vsí), ne práce naprázdno', () => {
    const s = pannerVillage(at(5, 1));
    panner(s).workshop!.placer = null;
    expect(restingCrafters(s, at(5, 2), NO_CRAFTS).get(PANNER)).toBe('no-placer');
    expect(workCrafts(s, at(5, 2), null, NO_CRAFTS)).toEqual([]);
    expect(panner(s).workshop!.activity).toBe('no-placer');
    expect(s.gold).toBeUndefined();
  });
});

describe('rýžování – krajina se zlatonosným potokem (seed 11)', () => {
  let gold: Landscape;
  let placers: readonly { x: number; z: number }[];
  const FROM = { x: 40, z: 0 };
  beforeAll(() => {
    gold = generateAcceptedLandscape(11, undefined, undefined, null, [
      defaultAsset('gold-placers'),
    ]).landscape;
    placers = goldPlacers(gold);
  });
  /** Chůze z dílny k náplavům po pevných cestách s půdou (na cm). */
  const walks = (s: VillageState): number[] =>
    villageNetWalk(s, s.lastDay, gold, null)(FROM, placers).map((m) => Math.round(m * 100) / 100);

  it('restingCrafters vybere nejbližší náplav po cestách v sezóně; 1. 4. zahodí placer: null', () => {
    const s = pannerVillage(at(3, 30), FROM);
    const w = walks(s);
    expect(w.every(Number.isFinite)).toBe(true);
    const nearest = w.indexOf(Math.min(...w));
    // mimo sezónu nic nevybírá
    expect(restingCrafters(s, at(3, 31), NO_CRAFTS, 1, null, undefined, gold).get(PANNER)).toBe(
      'resting',
    );
    expect(panner(s).workshop!.placer).toBeUndefined();
    // uprostřed sezóny null zůstává (no-placer), 1. 4. se hledá znovu
    panner(s).workshop!.placer = null;
    expect(restingCrafters(s, at(4, 2), NO_CRAFTS, 1, null, undefined, gold).get(PANNER)).toBe(
      'no-placer',
    );
    expect(panner(s).workshop!.placer).toBeNull();
    expect(restingCrafters(s, at(4, 1), NO_CRAFTS, 1, null, undefined, gold).has(PANNER)).toBe(
      false,
    );
    expect(panner(s).workshop!.placer).toEqual({ index: nearest, walkM: w[nearest] });
  });

  it('workCrafts: pan a placerExhausted v práci dne, zlato do stavu', () => {
    const s = pannerVillage(at(5, 1), FROM);
    const w = walks(s);
    const nearest = w.indexOf(Math.min(...w));
    // všechny náplavy 84,01 g (těsně nad prahem) – při shodě nejbližší
    s.goldPanned = placers.map(() => EDGE_PANNED);
    const resting = restingCrafters(s, at(5, 2), NO_CRAFTS, 1, null, undefined, gold);
    const [day] = workCrafts(s, at(5, 2), null, NO_CRAFTS, 1, resting, gold);
    expect(day).toMatchObject({
      dwellingId: PANNER,
      craft: 'panner',
      producedKg: 0,
      pan: placers[nearest],
      placerExhausted: placers.length - 1,
    });
    expect(panner(s).workshop!.activity).toBe('producing');
    expect(placerWorthPanning(s, nearest)).toBe(false);
    expect(s.gold).toBeGreaterThan(0);
    expect(s.gold).toBeCloseTo(s.goldPanned![nearest]! - EDGE_PANNED, 9);
  });

  it('rozdělení práce dne: rýžovník jde k náplavu jako podíl „ore“, ne do dílny (scéna)', () => {
    const start = pannerVillage(at(4, 30), FROM);
    const after = advanceVillage(start, at(5, 2), null, gold);
    const shares = after.labor?.shares ?? [];
    const pan = shares.find((x) => x.activity === 'ore');
    const place = placers.find((p) => pan?.target.kind === 'ore' && pan.target.x === p.x);
    expect(pan?.target).toEqual({ kind: 'ore', id: PANNER, x: place!.x, z: place!.z });
    expect(pan!.manDays).toBeGreaterThan(0);
    // výroba rýžovníka není práce v dílně
    expect(
      shares.some(
        (x) => x.activity === 'craft' && x.target.kind === 'dwelling' && x.target.id === PANNER,
      ),
    ).toBe(false);
  });

  it('ves po dnech: každý náplav vyčerpaný jednou, kronika left n−1…0, pak no-placer; po kouscích = vcelku', () => {
    const start = pannerVillage(at(3, 30), FROM);
    start.goldPanned = placers.map(() => EDGE_PANNED);
    const end = at(4, 1) + placers.length + 1;
    const whole = advanceVillage(start, end, null, gold);
    let pieces = start;
    for (let d = at(3, 31); d <= end; d++) {
      pieces = JSON.parse(JSON.stringify(advanceVillage(pieces, d, null, gold))) as VillageState;
    }
    expect(pieces).toEqual(whole);
    // každý den od 1. 4. jeden náplav (nejbližší z těch, které se vyplácejí), poslední zápis left 0
    expect(exhausted(whole)).toEqual(
      placers.map((_, k) => ({ day: at(4, 1) + k, left: placers.length - 1 - k })),
    );
    // v každém náplavu zůstal zbytek pod prahem
    for (let i = 0; i < placers.length; i++) {
      expect(placerWorthPanning(whole, i)).toBe(false);
      expect(placerLeftG(whole, i)).toBeGreaterThan(80);
    }
    const panned = whole.goldPanned!.reduce((sum, g) => sum + g, 0) - placers.length * EDGE_PANNED;
    expect(whole.gold).toBeCloseTo(panned, 9);
    expect(panner(whole).workshop!.activity).toBe('no-placer');
    expect(panner(whole).workshop!.placer).toBeNull();
  }, 60_000);
  it('1. 4. přejde od ochuzeného náplavu k nejbohatšímu (při shodě nejbližšímu); po kouscích = vcelku', () => {
    const start = pannerVillage(at(3, 30), FROM);
    const w = walks(start);
    const nearest = w.indexOf(Math.min(...w));
    // nejbližší náplav loni ochuzený na 800 g, rýžovník u něj zůstal z loňské sezóny
    start.goldPanned = placers.map((_, i) => (i === nearest ? 700 : 0));
    panner(start).workshop!.placer = { index: nearest, walkM: w[nearest]! };
    const end = at(4, 3);
    const whole = advanceVillage(start, end, null, gold);
    let pieces = start;
    for (let d = at(3, 31); d <= end; d++) {
      pieces = JSON.parse(JSON.stringify(advanceVillage(pieces, d, null, gold))) as VillageState;
    }
    expect(pieces).toEqual(whole);
    const fresh = w.map((m, i) => (i === nearest ? Infinity : m));
    const richest = fresh.indexOf(Math.min(...fresh));
    // chůze po síti cest vsi v den výběru – do 1. 4. ves vyšlape cesty k místům (building-paths.md)
    const eve = advanceVillage(start, at(3, 31), null, gold);
    const atChoice = villageNetWalk(eve, at(4, 1), gold, null)(FROM, placers);
    expect(panner(whole).workshop!.placer).toEqual({
      index: richest,
      walkM: Math.round(atChoice[richest]! * 100) / 100,
    });
    expect(whole.goldPanned![nearest]).toBe(700);
    expect(whole.goldPanned![richest]).toBeGreaterThan(0);
    expect(whole.gold).toBeCloseTo(whole.goldPanned![richest]!, 9);
  }, 60_000);
});

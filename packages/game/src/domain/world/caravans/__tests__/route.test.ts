import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { CARAVAN_DAY_KG } from '../../../landscape/premium/value';
import { MARKET } from '../../../village/rules/rules-market';
import { borderGates } from '../../skeleton/border';
import { trailPath } from '../../skeleton/trail-stops';
import { caravanDepartures } from '../departures';
import { caravanGraph } from '../graph';
import {
  caravanOutsideMilliDays,
  caravanOutsideStart,
  CARAVAN_MAP_MILLI_DAYS,
  caravanPlanCells,
  caravanPointCell,
  planCaravanRoute,
} from '../route';
import type { CaravanPlan } from '../types';
import { caravanView, facts, key, middleStops, planKeys, type MiddleStop } from './fixtures';

// Trasa karavany (plán mostů – Rozhodnutí plánu 1, 2, 4, 21): nejlevnější cesta po spojeních
// stezek kostry uvnitř hranice z brány do brány.

const SEEDS = [1, 2, 3];
const YEAR = 600;

function route(seed: number, i: number): { plan: CaravanPlan; fromGate: number; toGate: number } {
  const d = caravanDepartures(seed, YEAR)[i]!;
  const plan = planCaravanRoute(caravanView(seed), { kind: 'gate', gate: d.fromGate }, d.toGate);
  expect(plan).not.toBeNull();
  return { plan: plan!, fromGate: d.fromGate, toGate: d.toGate };
}

describe('planCaravanRoute – bez faktů', () => {
  it.each(SEEDS)('seed %i: z brány do brány uvnitř, den na mapu', (seed) => {
    const gates = borderGates(seed);
    for (const d of caravanDepartures(seed, YEAR).slice(0, 30)) {
      const plan = planCaravanRoute(
        caravanView(seed),
        { kind: 'gate', gate: d.fromGate },
        d.toGate,
      );
      expect(plan).not.toBeNull();
      expect(plan!.legs.every((leg) => leg.kind === 'trail')).toBe(true);
      const cells = caravanPlanCells(seed, plan!);
      expect(key(cells[0]!)).toBe(key(gates[d.fromGate]!.crossing));
      expect(key(cells.at(-1)!)).toBe(key(gates[d.toGate]!.crossing));
      // souvislá cesta – každá další mapa sousedí s předchozí
      for (let k = 1; k < cells.length; k++) {
        const dx = Math.abs(cells[k]!.x - cells[k - 1]!.x);
        const dy = Math.abs(cells[k]!.y - cells[k - 1]!.y);
        expect(Math.max(dx, dy)).toBe(1);
      }
      // mapa bez faktů tempem výprav – CARAVAN_MAP_MILLI_DAYS, ne den
      expect(plan!.milliDays).toBe(CARAVAN_MAP_MILLI_DAYS * cells.length);
      expect(plan!.tollCoins).toBe(0);
      // cena dne 1 v mincích = dny cesty (mapa tempem výprav, ne den)
      expect(plan!.cost).toBeCloseTo((CARAVAN_MAP_MILLI_DAYS * cells.length) / 1000, 9);
    }
  });

  it('nejlevnější – objet kteroukoli vnitřní mapu cesty není levnější', () => {
    const { plan, fromGate, toGate } = route(1, 0);
    // mapy mezi kusy bran bez vnitřního uzlu výstupní – zakázaná mapa na kusu brány (i jejím
    // vnitřním uzlu) by otevřela objížďku sousední branou
    const inner = { ...plan, legs: plan.legs.slice(1, -1) };
    const cells = caravanPlanCells(1, inner).slice(0, -1);
    expect(cells.length).toBeGreaterThan(10);
    for (const cell of cells) {
      const other = planCaravanRoute(caravanView(1), { kind: 'gate', gate: fromGate }, toGate, {
        cell,
        turnBack: false,
      });
      if (other !== null) expect(other.cost).toBeGreaterThanOrEqual(plan.cost);
    }
  });

  it('výsledek nezávisí na pořadí dotazů', () => {
    const forward = [0, 1, 2, 3].map((i) => route(2, i).plan);
    const backward = [3, 2, 1, 0].map((i) => route(2, i).plan).reverse();
    expect(backward).toEqual(forward);
  });

  it('cíl mimo brány a bod mimo graf nemají cestu', () => {
    const n = caravanGraph(1).gates.length;
    expect(planCaravanRoute(caravanView(1), { kind: 'gate', gate: 0 }, n)).toBeNull();
    expect(planCaravanRoute(caravanView(1), { kind: 'gate', gate: n }, 0)).toBeNull();
    const far = {
      kind: 'trail',
      block: { x: 40, y: 40 },
      dir: 'E',
      index: 1,
      forward: true,
    } as const;
    expect(planCaravanRoute(caravanView(1), far, 0)).toBeNull();
  });
});

describe('planCaravanRoute – mapy přepadení (`avoidCells`; news.md – Přepadení karavany, bod 4)', () => {
  it('objede mapu přepadení; prázdná množina = plán beze změny', () => {
    const { plan, fromGate, toGate } = route(1, 0);
    const gate = { kind: 'gate' as const, gate: fromGate };
    const same = planCaravanRoute({ ...caravanView(1), avoidCells: new Set() }, gate, toGate);
    expect(same).toEqual(plan);
    const inner = { ...plan, legs: plan.legs.slice(1, -1) };
    const cells = caravanPlanCells(1, inner).slice(0, -1);
    const raided = cells[Math.floor(cells.length / 2)]!;
    const view = { ...caravanView(1), avoidCells: new Set([key(raided)]) };
    const other = planCaravanRoute(view, gate, toGate);
    expect(other).not.toBeNull();
    expect(caravanPlanCells(1, other!).map(key)).not.toContain(key(raided));
    expect(other!.cost).toBeGreaterThan(plan.cost);
  });
});

describe('planCaravanRoute – vozová cesta (milliDays)', () => {
  it('rychlejší mapy (590) zkrátí cestu a volba trasy je použije', () => {
    const { plan, fromGate, toGate } = route(1, 1);
    const base = planKeys(1, plan);
    let checked = 0;
    for (const stop of middleStops(1, plan)) {
      const other = planCaravanRoute(caravanView(1), { kind: 'gate', gate: fromGate }, toGate, {
        cell: stop.cell,
        turnBack: false,
      });
      if (other === null) continue;
      const otherCells = caravanPlanCells(1, other);
      const fresh = otherCells.filter((c) => !base.has(key(c)));
      // vozovou cestu dostane jen jiná cesta; má-li být levnější, musí ušetřit dost dní
      if (
        0.59 * fresh.length + (otherCells.length - fresh.length) >=
        plan.milliDays / CARAVAN_MAP_MILLI_DAYS
      )
        continue;
      const fast = new Map(fresh.map((c) => [key(c), facts(590)]));
      const view = caravanView(1, { facts: fast });
      const best = planCaravanRoute(view, { kind: 'gate', gate: fromGate }, toGate)!;
      const bestCells = caravanPlanCells(1, best);
      expect(bestCells.some((c) => fast.has(key(c)))).toBe(true);
      // mapa bez faktů tempem výprav, mapa s fakty si nese vlastní milliDays
      expect(best.milliDays).toBe(
        bestCells.reduce((sum, c) => sum + (fast.has(key(c)) ? 590 : CARAVAN_MAP_MILLI_DAYS), 0),
      );
      expect(best.milliDays).toBeLessThan(plan.milliDays);
      checked++;
      break;
    }
    expect(checked).toBe(1);
  });
});

/** Stojí na mapě brány `index` i jiná brána? */
function sharesCell(gates: ReturnType<typeof borderGates>, index: number): boolean {
  const at = key(gates[index]!.cell);
  return gates.some((g) => g.index !== index && key(g.cell) === at);
}

describe('planCaravanRoute – mýto na bráně', () => {
  it('drahé mýto vstupní brány – sousední branou, cesta za hranicí mapsToNext dní', () => {
    let checked = 0;
    for (const seed of SEEDS) {
      const gates = borderGates(seed);
      const n = gates.length;
      for (const d of caravanDepartures(seed, YEAR).slice(0, 10)) {
        // brána na mapě jiné brány (dvě stezky přejdou hranici týmž průsmykem – seed 3, brány
        // 3 a 4) – mýto platí i ta druhá
        if (sharesCell(gates, d.fromGate)) continue;
        const tolls = new Map([[key(gates[d.fromGate]!.cell), 1_000_000]]);
        const view = caravanView(seed, { tolls });
        const plan = planCaravanRoute(view, { kind: 'gate', gate: d.fromGate }, d.toGate);
        if (plan === null) continue;
        const first = plan.legs[0]!;
        expect(first.kind).toBe('outside');
        if (first.kind !== 'outside') continue;
        expect(first.fromGate).toBe(d.fromGate);
        const step = (first.toGate - first.fromGate + n) % n;
        expect([1, n - 1]).toContain(step);
        const outside =
          step === 1 ? gates[d.fromGate]!.mapsToNext : gates[first.toGate]!.mapsToNext;
        // za hranicí mapsToNext × CARAVAN_MAP_MILLI_DAYS
        expect(plan.milliDays).toBe(
          CARAVAN_MAP_MILLI_DAYS * (caravanPlanCells(seed, plan).length + outside),
        );
        expect(plan.tollCoins).toBe(0);
        // za hranicí jen na začátku (a nejvýš na konci), vždy k sousední bráně
        expect(plan.legs.slice(1, -1).every((leg) => leg.kind === 'trail')).toBe(true);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('drahé mýto výstupní brány – vyjede sousední a za hranicí dojede k ní', () => {
    let checked = 0;
    for (const seed of SEEDS) {
      const gates = borderGates(seed);
      const n = gates.length;
      for (const d of caravanDepartures(seed, YEAR).slice(0, 10)) {
        if (sharesCell(gates, d.toGate)) continue;
        const tolls = new Map([[key(gates[d.toGate]!.cell), 1_000_000]]);
        const plan = planCaravanRoute(
          caravanView(seed, { tolls }),
          { kind: 'gate', gate: d.fromGate },
          d.toGate,
        );
        if (plan === null) continue;
        const last = plan.legs.at(-1)!;
        expect(last.kind).toBe('outside');
        if (last.kind !== 'outside') continue;
        expect(last.toGate).toBe(d.toGate);
        expect([1, n - 1]).toContain((last.toGate - last.fromGate + n) % n);
        expect(plan.legs.slice(0, -1).every((leg) => leg.kind === 'trail')).toBe(true);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('mýto na bráně i obou sousedních – nikdy dál za hranicí', () => {
    const seed = 1;
    const gates = borderGates(seed);
    const n = gates.length;
    for (const d of caravanDepartures(seed, YEAR).slice(0, 10)) {
      const near = [d.fromGate, (d.fromGate + 1) % n, (d.fromGate - 1 + n) % n];
      const tolls = new Map(near.map((g) => [key(gates[g]!.cell), 1_000_000]));
      const plan = planCaravanRoute(
        caravanView(seed, { tolls }),
        { kind: 'gate', gate: d.fromGate },
        d.toGate,
      );
      expect(plan).not.toBeNull();
      const outside = plan!.legs.filter((leg) => leg.kind === 'outside');
      expect(outside.length).toBeLessThanOrEqual(2);
      for (const leg of outside) {
        if (leg.kind !== 'outside') continue;
        expect([1, n - 1]).toContain((leg.toGate - leg.fromGate + n) % n);
      }
      expect(plan!.tollCoins).toBe(1_000_000);
    }
  });

  it('bez mýta za hranicí nejede, i když by sousední branou bylo blíž', () => {
    for (const seed of SEEDS) {
      for (const d of caravanDepartures(seed, YEAR)) {
        const plan = planCaravanRoute(
          caravanView(seed),
          { kind: 'gate', gate: d.fromGate },
          d.toGate,
        );
        expect(plan!.legs.some((leg) => leg.kind === 'outside')).toBe(false);
      }
    }
  });
});

describe('planCaravanRoute – otočení uprostřed spojení', () => {
  it('cesta zpět k uzlu je v ceně a zakázaná mapa se objede', () => {
    const { plan, toGate } = route(3, 0);
    const stop = middleStops(3, plan)[0]!;
    const back = planCaravanRoute(caravanView(3), stop.at, toGate, {
      cell: stop.cell,
      turnBack: true,
    })!;
    expect(back).not.toBeNull();
    const path = trailPath(3, { block: stop.at.block, dir: stop.at.dir })!;
    // zpět přes mapu, na které stojí, až k uzlu, odkud přijela
    expect(back.legs[0]).toEqual({
      kind: 'trail',
      block: stop.at.block,
      dir: stop.at.dir,
      from: stop.at.index,
      to: stop.at.forward ? 0 : path.length - 1,
    });
    expect(key(caravanPointCell(3, stop.at)!)).toBe(key(stop.cell));
    const cells = caravanPlanCells(3, back);
    expect(key(cells[0]!)).toBe(key(path[stop.at.index + (stop.at.forward ? -1 : 1)]!));
    expect(cells.some((c) => key(c) === key(stop.cell))).toBe(false);
    expect(cells.some((c) => key(c) === key(stop.backNode))).toBe(true);
    // mapa bez faktů tempem výprav – CARAVAN_MAP_MILLI_DAYS, ne den
    expect(back.milliDays).toBe(CARAVAN_MAP_MILLI_DAYS * cells.length);
  });
});

describe('planCaravanRoute – zisk zastávek (markets.md – Zisk karavany; Martin 7. 12. 2026)', () => {
  // cena dne jako ve hře – mýto 15 mincí je ≈ 170 dní cesty, plán ho objede, kudy může
  const dayCoins = CARAVAN_DAY_KG / MARKET.grainKgPerCoin;

  interface TolledCase {
    readonly from: number;
    readonly toGate: number;
    readonly stop: MiddleStop;
    readonly tolls: ReadonlyMap<string, number>;
    readonly around: CaravanPlan;
  }

  /** Mapa uprostřed vnitřního spojení cesty, kterou plán s mýtem 15 objede. */
  function tolledCase(seed: number): TolledCase {
    for (const d of caravanDepartures(seed, YEAR).slice(0, 30)) {
      const at = { kind: 'gate', gate: d.fromGate } as const;
      const plan = planCaravanRoute(caravanView(seed, { dayCoins }), at, d.toGate)!;
      for (const stop of middleStops(seed, plan)) {
        const tolls = new Map([[key(stop.cell), 15]]);
        const around = planCaravanRoute(caravanView(seed, { dayCoins, tolls }), at, d.toGate);
        if (around === null || planKeys(seed, around).has(key(stop.cell))) continue;
        return { from: d.fromGate, toGate: d.toGate, stop, tolls, around };
      }
    }
    throw new Error('Žádná mapa s objížďkou.');
  }

  const plan = (seed: number, c: TolledCase, gains?: Map<string, number>): CaravanPlan =>
    planCaravanRoute(
      caravanView(seed, { dayCoins, tolls: c.tolls, ...(gains ? { gains } : {}) }),
      { kind: 'gate', gate: c.from },
      c.toGate,
    )!;

  it.each(SEEDS)(
    'seed %i: ves s mýtem 15, kde karavany nakoupily za 300 mincí – plán jede přes ni',
    (seed) => {
      const c = tolledCase(seed);
      const through = plan(seed, c, new Map([[key(c.stop.cell), 300]]));
      expect(planKeys(seed, through).has(key(c.stop.cell))).toBe(true);
      // náklady plánu jsou dál dny × cena dne + mýta; zisk zvlášť
      expect(through.tollCoins).toBe(15);
      expect(through.gainCoins).toBe(300);
      expect(through.cost).toBeGreaterThan(c.around.cost);
      expect(through.cost - through.gainCoins!).toBeLessThan(c.around.cost);
    },
  );

  it.each(SEEDS)('seed %i: ves na témže spojení za mapou s mýtem – sleva celého úseku', (seed) => {
    const c = tolledCase(seed);
    const path = trailPath(seed, { block: c.stop.at.block, dir: c.stop.at.dir })!;
    const step = c.stop.at.forward ? 1 : -1;
    // mapa před mýtem na témže spojení (middleStops – aspoň dvě mapy od uzlu) – uzel to není
    const before = path[c.stop.at.index - step]!;
    const through = plan(seed, c, new Map([[key(before), 300]]));
    expect(planKeys(seed, through).has(key(c.stop.cell))).toBe(true);
    expect(through.gainCoins).toBe(300);
  });

  it('bez vyúčtování (zisk 0) plán jako dnes – objede mýto', () => {
    const c = tolledCase(1);
    const zero = plan(1, c, new Map([[key(c.stop.cell), 0]]));
    expect(zero).toEqual(c.around);
    expect(zero.gainCoins).toBeUndefined();
  });

  it('zisk nesníží cenu úseku pod 0 – větší zisk už plán nezmění, náklady zůstanou', () => {
    const c = tolledCase(2);
    const big = plan(2, c, new Map([[key(c.stop.cell), 300]]));
    const huge = plan(2, c, new Map([[key(c.stop.cell), 1e9]]));
    expect(huge.legs).toEqual(big.legs);
    expect(huge.cost).toBe(big.cost);
    expect(huge.cost).toBeGreaterThan(0);
    expect(huge.gainCoins).toBe(1e9);
  });

  // Obrat po stejném spojení: karavana uprostřed spojení dojede k uzlu a vrátí se tudy, kudy
  // přijela – ve vsi na tom spojení už nakoupila, druhá návštěva zisk nemá (markets.md – Zisk
  // karavany: ves, kde karavana na této cestě už nakoupila, se znovu nepočítá).
  /** Body uprostřed spojení cest prvních odjezdů a všechny cílové brány. */
  function turnCases(seed: number): { stop: MiddleStop; toGate: number }[] {
    const gates = caravanGraph(seed).gates.length;
    const out: { stop: MiddleStop; toGate: number }[] = [];
    for (const d of caravanDepartures(seed, YEAR).slice(0, 4)) {
      const at = { kind: 'gate', gate: d.fromGate } as const;
      const plan = planCaravanRoute(caravanView(seed, { dayCoins }), at, d.toGate)!;
      for (const stop of middleStops(seed, plan).slice(0, 3)) {
        for (let toGate = 0; toGate < gates; toGate++) out.push({ stop, toGate });
      }
    }
    return out;
  }

  it.each(SEEDS)(
    'seed %i: ves na spojení, kudy se karavana vrací – zisk jednou, trasa jako bez zisku',
    (seed) => {
      let turned = 0;
      for (const { stop, toGate } of turnCases(seed)) {
        const plain = planCaravanRoute(caravanView(seed, { dayCoins }), stop.at, toGate);
        if (plain === null) continue;
        const cells = caravanPlanCells(seed, plain).map(key);
        // mapu bodu projede karavana tak jako tak (k uzlu, ke kterému jede)
        expect(cells[0]).toBe(key(stop.cell));
        if (cells.filter((k) => k === key(stop.cell)).length > 1) turned++;
        const gains = new Map([[key(stop.cell), 300]]);
        const gained = planCaravanRoute(caravanView(seed, { dayCoins, gains }), stop.at, toGate)!;
        // zisk mapy, kterou projede tak jako tak, trasu za uzlem nezmění a počítá se jednou
        expect(gained.legs).toEqual(plain.legs);
        expect(gained.cost).toBe(plain.cost);
        expect(gained.gainCoins).toBe(300);
      }
      // aspoň jedna cesta se po stejném spojení vrací
      expect(turned).toBeGreaterThan(0);
    },
  );

  it.each(SEEDS)('seed %i: zisk plánu = Σ zisk různých map cesty (každá nejvýš jednou)', (seed) => {
    // zisk na každé mapě cest prvních odjezdů – i na mapách, kudy se karavana vrací
    const gains = new Map<string, number>();
    for (const d of caravanDepartures(seed, YEAR).slice(0, 4)) {
      const at = { kind: 'gate', gate: d.fromGate } as const;
      const plan = planCaravanRoute(caravanView(seed, { dayCoins }), at, d.toGate)!;
      for (const cell of caravanPlanCells(seed, plan)) {
        gains.set(key(cell), 1 + (Math.abs(cell.x * 7 + cell.y * 13) % 5));
      }
    }
    const view = caravanView(seed, { dayCoins, gains });
    for (const { stop, toGate } of turnCases(seed)) {
      const plan = planCaravanRoute(view, stop.at, toGate);
      if (plan === null) continue;
      const distinct = new Set(caravanPlanCells(seed, plan).map(key));
      let sum = 0;
      for (const k of distinct) sum += gains.get(k) ?? 0;
      expect(plan.gainCoins ?? 0).toBe(sum);
    }
  });
});

// Sníh (travel.md – Pravidla 1, sníh; Martin 7. 12. 2026: „Ano“): karavana za hranicí jde mapu po
// mapě – mapa vstoupená v zimě ÷ 0,75; od konce týž výpočet pozpátku.
describe('cesta za hranicí sněhem', () => {
  const NOV_28 = dayIndexOf({ year: 500, month: 11, day: 28 }) * 1000;
  const JUL = dayIndexOf({ year: 501, month: 7, day: 1 }) * 1000;

  it('v létě mapy × přejezd, v zimě ÷ 0,75 od mapy vstoupené v prosinci', () => {
    expect(caravanOutsideMilliDays(3, JUL)).toBe(3 * CARAVAN_MAP_MILLI_DAYS);
    const snowy = Math.round(CARAVAN_MAP_MILLI_DAYS / 0.75);
    // 28. 11. první mapa bez sněhu, druhá vstoupená v prosinci a třetí sněhem
    expect(caravanOutsideMilliDays(3, NOV_28)).toBe(CARAVAN_MAP_MILLI_DAYS + 2 * snowy);
  });

  it('začátek od konce – opak cesty dopředu', () => {
    for (const start of [NOV_28, JUL]) {
      const end = start + caravanOutsideMilliDays(3, start);
      expect(caravanOutsideStart(3, end)).toBe(start);
    }
  });
});

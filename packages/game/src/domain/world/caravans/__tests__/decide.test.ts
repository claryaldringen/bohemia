import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { fordsClosedOn } from '../../../village/disasters/ford-closure';
import { CARAVAN_DAY_KG } from '../../../landscape/premium/value';
import { FLOOD } from '../../../village/rules/rules-disasters';
import { MARKET } from '../../../village/rules/rules-market';
import { borderGates } from '../../skeleton/border';
import { trailFords } from '../../skeleton/trail-fords';
import { trailPath } from '../../skeleton/trail-stops';
import { caravanFordOpenFrom, decideAtFord, decideAtToll as decideAtTollChoice } from '../decide';
import { caravanGraph } from '../graph';
import { caravanDepartures } from '../departures';
import { CARAVAN_MAP_MILLI_DAYS, caravanPlanCells, planCaravanRoute } from '../route';
import type { CaravanPlan, CaravanPoint, CaravanWorldView } from '../types';
import { caravanView, facts, key, middleStops, planKeys, type MiddleStop } from './fixtures';

// Rozhodnutí karavany (plán mostů – Rozhodnutí plánu 5 a 6): mýto zaplatí nejvýš za cenu
// objížďky, u zatopeného brodu počká, nebo objede; při shodě zaplatí a počká.

const YEAR = 600;
const DAY = dayIndexOf({ year: YEAR, month: 5, day: 1 });

interface Case {
  readonly seed: number;
  readonly toGate: number;
  readonly stop: MiddleStop;
  /** Cena cesty dál přes mapu a cena otočení s objížďkou (bez mýta mapy). */
  readonly through: CaravanPlan;
  readonly detour: CaravanPlan;
}

/** Místa uprostřed spojení cest karavan roku s cenou průjezdu a objížďky. */
function cases(seed: number, view: CaravanWorldView = caravanView(seed)): Case[] {
  const out: Case[] = [];
  for (const d of caravanDepartures(seed, YEAR).slice(0, 5)) {
    const plan = planCaravanRoute(view, { kind: 'gate', gate: d.fromGate }, d.toGate)!;
    for (const stop of middleStops(seed, plan)) {
      const through = planCaravanRoute(view, stop.at, d.toGate)!;
      const detour = planCaravanRoute(view, stop.at, d.toGate, { cell: stop.cell, turnBack: true });
      if (detour !== null) out.push({ seed, toGate: d.toGate, stop, through, detour });
    }
  }
  return out;
}

/** Rozhodnutí u mýta jako slovo – k cílové bráně (otočení k jiné bráně testy níž). */
function decideAtToll(
  view: CaravanWorldView,
  at: CaravanPoint,
  toGate: number,
  toll: number,
): 'pay' | 'turn' | 'away' {
  const choice = decideAtTollChoice(view, at, toGate, toll);
  return choice.pay ? 'pay' : choice.toGate === toGate ? 'turn' : 'away';
}

describe('decideAtToll', () => {
  it.each([1, 2, 3])('seed %i: mýto rovné ceně objížďky zaplatí, o minci víc se otočí', (seed) => {
    const list = cases(seed);
    expect(list.length).toBeGreaterThan(10);
    for (const c of list.slice(0, 12)) {
      const price = c.detour.cost - c.through.cost;
      expect(price).toBeGreaterThan(0);
      // mapa tempem výprav – cena objížďky už není celé číslo mincí (milliDays × dayCoins ÷ 1000)
      expect(Number.isFinite(price)).toBe(true);
      const view = caravanView(seed);
      expect(decideAtToll(view, c.stop.at, c.toGate, price)).toBe('pay');
      expect(decideAtToll(view, c.stop.at, c.toGate, price + 1)).toBe('turn');
      expect(decideAtToll(view, c.stop.at, c.toGate, 0)).toBe('pay');
    }
  });

  it('cena otočení je i s cestou zpět přes mapu, na které karavana stojí', () => {
    const c = cases(1)[0]!;
    const back = c.detour.legs[0]!;
    expect(back.kind).toBe('trail');
    if (back.kind !== 'trail') return;
    expect(back.from).toBe(c.stop.at.index);
    expect(Math.abs(back.to - back.from)).toBeGreaterThanOrEqual(2);
    // mapa bez faktů tempem výprav – CARAVAN_MAP_MILLI_DAYS, ne den
    expect(c.detour.milliDays).toBe(CARAVAN_MAP_MILLI_DAYS * caravanPlanCells(1, c.detour).length);
  });

  it('mýto jiného hráče na objížďce se započte', () => {
    const c = cases(2)[0]!;
    const price = c.detour.cost - c.through.cost;
    // uzel, ke kterému se karavana vrátí – přes něj vede každá objížďka
    const node = key(c.stop.backNode);
    expect(planKeys(2, c.through).has(node)).toBe(false);
    const view = caravanView(2, { tolls: new Map([[node, 5]]) });
    expect(decideAtToll(caravanView(2), c.stop.at, c.toGate, price + 5)).toBe('turn');
    expect(decideAtToll(view, c.stop.at, c.toGate, price + 5)).toBe('pay');
    expect(decideAtToll(view, c.stop.at, c.toGate, price + 6)).toBe('turn');
  });

  it('mýto na vstupní bráně – drahé objede sousední branou, levné zaplatí', () => {
    const seed = 1;
    const gates = borderGates(seed);
    let checked = 0;
    for (const d of caravanDepartures(seed, YEAR).slice(0, 10)) {
      if (key(gates[d.fromGate]!.cell) !== key(gates[d.fromGate]!.crossing)) continue;
      const at = { kind: 'gate', gate: d.fromGate } as const;
      expect(decideAtToll(caravanView(seed), at, d.toGate, 0)).toBe('pay');
      expect(decideAtToll(caravanView(seed), at, d.toGate, 1_000_000)).toBe('turn');
      checked++;
    }
    expect(checked).toBeGreaterThan(3);
  });

  it('se skutečnou cenou dne rozhoduje stejně podle dní objížďky', () => {
    const dayCoins = CARAVAN_DAY_KG / MARKET.grainKgPerCoin;
    const view = caravanView(3, { dayCoins });
    const c = cases(3, view)[0]!;
    const price = c.detour.cost - c.through.cost;
    expect(decideAtToll(view, c.stop.at, c.toGate, Math.floor(price))).toBe('pay');
    expect(decideAtToll(view, c.stop.at, c.toGate, Math.floor(price) + 1)).toBe('turn');
  });
});

interface AwayCase {
  readonly seed: number;
  readonly fromGate: number;
  readonly toGate: number;
  readonly stop: MiddleStop;
  /** Nejlevnější cesta zpět bez mapy k jiné bráně a ta brána. */
  readonly away: CaravanPlan;
  readonly gate: number;
}

/** Místa uprostřed spojení cest karavan roku, která karavana k cílové bráně neobjede. */
function awayCases(seed: number): AwayCase[] {
  const view = caravanView(seed);
  const gates = caravanGraph(seed).gates.length;
  const out: AwayCase[] = [];
  for (const d of caravanDepartures(seed, YEAR)) {
    const plan = planCaravanRoute(view, { kind: 'gate', gate: d.fromGate }, d.toGate)!;
    for (const stop of middleStops(seed, plan)) {
      const avoid = { cell: stop.cell, turnBack: true };
      if (planCaravanRoute(view, stop.at, d.toGate, avoid) !== null) continue;
      let best: { plan: CaravanPlan; gate: number } | null = null;
      for (let gate = 0; gate < gates; gate++) {
        if (gate === d.toGate) continue;
        const p = planCaravanRoute(view, stop.at, gate, avoid);
        if (p !== null && (best === null || p.cost < best.plan.cost)) best = { plan: p, gate };
      }
      if (best === null) continue;
      out.push({
        seed,
        fromGate: d.fromGate,
        toGate: d.toGate,
        stop,
        away: best.plan,
        gate: best.gate,
      });
    }
    if (out.length >= 12) break;
  }
  return out;
}

describe('decideAtToll – úsek bez objížďky (Martin 5. 12. 2026: „Ano, ať se otočí a vyjede jinou branou“)', () => {
  it.each([1, 2, 3])(
    'seed %i: mýto do ceny cesty zpět k jiné bráně zaplatí, dražší – otočí se a vyjede tou branou',
    (seed) => {
      const list = awayCases(seed);
      expect(list.length).toBeGreaterThan(0);
      for (const c of list) {
        const view = caravanView(seed);
        // cena = milliDays × dayCoins ÷ 1000 (mapa tempem výprav, ne celé mince)
        const price = c.away.cost;
        expect(Number.isFinite(price)).toBe(true);
        expect(price).toBeGreaterThan(0);
        expect(decideAtTollChoice(view, c.stop.at, c.toGate, price)).toEqual({ pay: true });
        const turn = decideAtTollChoice(view, c.stop.at, c.toGate, price + 1);
        expect(turn).toEqual({ pay: false, toGate: c.gate, plan: c.away });
        expect(c.gate).not.toBe(c.toGate);
        // cesta zpět vede přes mapu, ze které karavana přijela, a mapě s mýtem se vyhne
        expect(planKeys(seed, c.away).has(key(c.stop.cell))).toBe(false);
        expect(planKeys(seed, c.away).has(key(c.stop.backNode))).toBe(true);
      }
    },
  );

  it('otočit se zpět ke vstupní bráně jde vždy – i na kusu brány, kterou karavana vjela', () => {
    const seed = 1;
    const view = caravanView(seed);
    let checked = 0;
    for (const d of caravanDepartures(seed, YEAR).slice(0, 30)) {
      const plan = planCaravanRoute(view, { kind: 'gate', gate: d.fromGate }, d.toGate)!;
      for (const stop of middleStops(seed, plan).slice(0, 3)) {
        const back = planCaravanRoute(view, stop.at, d.fromGate, {
          cell: stop.cell,
          turnBack: true,
        });
        expect(back).not.toBeNull();
      }
      const g = caravanGraph(seed).gates[d.fromGate]!;
      const step = g.innerIndex > g.crossingIndex ? 1 : -1;
      if (Math.abs(g.innerIndex - g.crossingIndex) < 2) continue;
      // vjíždí na druhou mapu za přechodem: zpět jen přes přechod a ven toutéž branou
      const index = g.crossingIndex + step;
      const at: CaravanPoint = {
        kind: 'trail',
        block: g.edge.connection.block,
        dir: g.edge.connection.dir,
        index,
        forward: step > 0,
      };
      const out = planCaravanRoute(view, at, d.fromGate, {
        cell: g.edge.path[index]!,
        turnBack: true,
      })!;
      // jedna mapa bez faktů tempem výprav – CARAVAN_MAP_MILLI_DAYS, ne den
      expect(out.milliDays).toBe(CARAVAN_MAP_MILLI_DAYS);
      expect(out.legs.every((l) => l.kind === 'trail')).toBe(true);
      expect(caravanPlanCells(seed, out).map(key)).toEqual([key(g.edge.path[g.crossingIndex]!)]);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('decideAtFord', () => {
  it('krátká voda počká, dlouhá objede, při shodě počká', () => {
    for (const seed of [1, 2, 3]) {
      for (const c of cases(seed).slice(0, 8)) {
        const days = c.detour.cost - c.through.cost; // objížďka navíc ve dnech (cena dne 1)
        const view = caravanView(seed);
        expect(decideAtFord(view, c.stop.at, c.toGate, DAY + 1, DAY)).toEqual({ wait: true });
        expect(decideAtFord(view, c.stop.at, c.toGate, DAY + days, DAY)).toEqual({ wait: true });
        expect(decideAtFord(view, c.stop.at, c.toGate, DAY + days + 1, DAY)).toEqual({
          wait: false,
          plan: c.detour,
        });
      }
    }
  });

  it('dlouhá objížďka počká i na celou povodeň', () => {
    const list = [1, 2, 3].flatMap((seed) => cases(seed));
    const long = list.filter((c) => c.detour.cost - c.through.cost >= FLOOD.standDays);
    expect(long.length).toBeGreaterThan(0);
    for (const c of long.slice(0, 5)) {
      const decision = decideAtFord(
        caravanView(c.seed),
        c.stop.at,
        c.toGate,
        DAY + FLOOD.standDays,
        DAY,
      );
      expect(decision).toEqual({ wait: true });
    }
  });

  it('brod řeky kostry na cestě – stejné rozhodnutí', () => {
    let checked = 0;
    for (const seed of [1, 2, 3]) {
      for (const c of cases(seed)) {
        const path = trailPath(seed, { block: c.stop.at.block, dir: c.stop.at.dir })!;
        if (
          !trailFords(seed, { block: c.stop.at.block, dir: c.stop.at.dir }).includes(
            c.stop.at.index,
          )
        ) {
          continue;
        }
        expect(key(path[c.stop.at.index]!)).toBe(key(c.stop.cell));
        const days = c.detour.cost - c.through.cost;
        const view = caravanView(seed);
        expect(decideAtFord(view, c.stop.at, c.toGate, DAY + days, DAY)).toEqual({ wait: true });
        expect(decideAtFord(view, c.stop.at, c.toGate, DAY + days + 1, DAY).wait).toBe(false);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('caravanFordOpenFrom', () => {
  /** Seed počasí a den, kdy na mapě stojí voda povodně. */
  function flooded(): { weatherSeed: number; day: number } {
    const start = dayIndexOf({ year: YEAR, month: 1, day: 1 });
    for (let weatherSeed = 1; weatherSeed < 500; weatherSeed++) {
      for (let day = start; day < start + 365; day++) {
        if (fordsClosedOn(weatherSeed, day)) return { weatherSeed, day };
      }
    }
    throw new Error('Žádná povodeň.');
  }

  it('zatopený brod zavře mapu, most přes brody ji otevře, mapa bez brodu otevřená', () => {
    const { weatherSeed, day } = flooded();
    const cell = { x: 3, y: 4 };
    const open = caravanFordOpenFrom(caravanView(1), cell, true, weatherSeed, day);
    expect(open).toBeGreaterThan(day);
    expect(fordsClosedOn(weatherSeed, open)).toBe(false);
    const bridged = caravanView(1, { facts: new Map([[key(cell), facts(1000, true)]]) });
    expect(caravanFordOpenFrom(bridged, cell, true, weatherSeed, day)).toBe(day);
    expect(caravanFordOpenFrom(caravanView(1), cell, false, weatherSeed, day)).toBe(day);
    expect(caravanFordOpenFrom(caravanView(1), cell, true, null, day)).toBe(day);
  });
});

describe('rozhodnutí se ziskem zastávek (markets.md – Zisk karavany; Martin 7. 12. 2026: „karavana by měla počítat svoje náklady a zisky“)', () => {
  const dayCoins = CARAVAN_DAY_KG / MARKET.grainKgPerCoin;

  /**
   * Mapa na cestě dál za mapou `stop` na témže spojení (ne uzel) – objížďka ji nemá jak projet:
   * celé spojení vede přes mapu s mýtem.
   */
  function aheadOf(seed: number, stop: MiddleStop): string | null {
    const path = trailPath(seed, { block: stop.at.block, dir: stop.at.dir })!;
    const index = stop.at.index + (stop.at.forward ? 1 : -1);
    return index > 0 && index < path.length - 1 ? key(path[index]!) : null;
  }

  /** Místo s mýtem 15 nad cenou objížďky (cena dne ze hry) a mapa za ním na témže spojení. */
  function gainCase(seed: number): { c: Case; ahead: string; price: number } {
    const view = caravanView(seed, { dayCoins });
    for (const c of cases(seed, view)) {
      const price = c.detour.cost - c.through.cost;
      const ahead = aheadOf(seed, c.stop);
      if (price >= 15 || ahead === null || planKeys(seed, c.detour).has(ahead)) continue;
      return { c, ahead, price };
    }
    throw new Error('Žádné místo s objížďkou.');
  }

  it.each([1, 2, 3])(
    'seed %i: mýto 15 – bez vyúčtování objede, s vsí za 300 mincí na cestě dál zaplatí',
    (seed) => {
      const { c, ahead, price } = gainCase(seed);
      const bare = caravanView(seed, { dayCoins });
      expect(decideAtToll(bare, c.stop.at, c.toGate, 15)).toBe('turn');
      const view = caravanView(seed, { dayCoins, gains: new Map([[ahead, 300]]) });
      expect(decideAtToll(view, c.stop.at, c.toGate, 15)).toBe('pay');
      // objížďka ves vynechá – zisk 300 zaplatí mýto do 300 + ceny objížďky
      expect(decideAtToll(view, c.stop.at, c.toGate, Math.floor(300 + price))).toBe('pay');
      expect(decideAtToll(view, c.stop.at, c.toGate, Math.floor(300 + price) + 1)).toBe('turn');
    },
  );

  it('ves jen na objížďce – mýto pod cenou objížďky objede, ves na obou cestách nic nemění', () => {
    const c = cases(2)[0]!;
    const price = c.detour.cost - c.through.cost;
    expect(price).toBeGreaterThan(1);
    const back = key(c.stop.backNode);
    expect(planKeys(2, c.through).has(back)).toBe(false);
    expect(decideAtToll(caravanView(2), c.stop.at, c.toGate, 1)).toBe('pay');
    const detourOnly = caravanView(2, { gains: new Map([[back, 300]]) });
    expect(decideAtToll(detourOnly, c.stop.at, c.toGate, 1)).toBe('turn');
    // výstupní mapa je na obou cestách – zisk se odečte z obou
    const exit = caravanPlanCells(2, c.through).at(-1)!;
    expect(planKeys(2, c.detour).has(key(exit))).toBe(true);
    const both = caravanView(2, { gains: new Map([[key(exit), 300]]) });
    expect(decideAtToll(both, c.stop.at, c.toGate, price)).toBe('pay');
    expect(decideAtToll(both, c.stop.at, c.toGate, price + 1)).toBe('turn');
  });

  it('úsek bez objížďky – zisk na cestě dál zaplatí mýto nad cestou zpět k jiné bráně', () => {
    const c = awayCases(1)[0]!;
    const ahead = aheadOf(1, c.stop);
    expect(ahead).not.toBeNull();
    expect(planKeys(1, c.away).has(ahead!)).toBe(false);
    const toll = Math.floor(c.away.cost) + 1;
    expect(decideAtToll(caravanView(1), c.stop.at, c.toGate, toll)).toBe('away');
    const view = caravanView(1, { gains: new Map([[ahead!, 300]]) });
    expect(decideAtToll(view, c.stop.at, c.toGate, toll)).toBe('pay');
    expect(decideAtToll(view, c.stop.at, c.toGate, Math.floor(c.away.cost + 300) + 1)).toBe('away');
  });

  it('zatopený brod – dlouhá voda s vsí za brodem počká, bez ní objede', () => {
    const { c, ahead } = gainCase(1);
    const days = Math.ceil((c.detour.cost - c.through.cost) / dayCoins) + 30;
    const bare = caravanView(1, { dayCoins });
    expect(decideAtFord(bare, c.stop.at, c.toGate, DAY + days, DAY).wait).toBe(false);
    const view = caravanView(1, { dayCoins, gains: new Map([[ahead, 300]]) });
    expect(decideAtFord(view, c.stop.at, c.toGate, DAY + days, DAY)).toEqual({ wait: true });
  });
});

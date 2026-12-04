import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { fordsClosedOn } from '../../../village/disasters/ford-closure';
import { CARAVAN_DAY_KG } from '../../../landscape/premium/value';
import { FLOOD } from '../../../village/rules/rules-disasters';
import { MARKET } from '../../../village/rules/rules-market';
import { borderGates } from '../../skeleton/border';
import { trailFords } from '../../skeleton/trail-fords';
import { trailPath } from '../../skeleton/trail-stops';
import { caravanFordOpenFrom, decideAtFord, decideAtToll } from '../decide';
import { caravanDepartures } from '../departures';
import { caravanPlanCells, planCaravanRoute } from '../route';
import type { CaravanPlan, CaravanWorldView } from '../types';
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

describe('decideAtToll', () => {
  it.each([1, 2, 3])('seed %i: mýto rovné ceně objížďky zaplatí, o minci víc se otočí', (seed) => {
    const list = cases(seed);
    expect(list.length).toBeGreaterThan(10);
    for (const c of list.slice(0, 12)) {
      const price = c.detour.cost - c.through.cost;
      expect(price).toBeGreaterThan(0);
      expect(Number.isInteger(price)).toBe(true);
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
    expect(c.detour.milliDays).toBe(1000 * caravanPlanCells(1, c.detour).length);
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

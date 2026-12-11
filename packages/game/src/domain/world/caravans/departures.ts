import { dayIndexOf, isLeapYear } from '../../calendar';
import { createRandom, deriveSeed } from '../../landscape/random';
import { CARAVANS } from '../../village/rules/rules-merchants';
import { caravanGraph } from './graph';
import type { CaravanDeparture } from './types';

// Odjezdy karavan (plán mostů – Rozhodnutí plánu 1; markets.md – Dálkové karavany, Martin
// 4. 12. 2026: „≈ 100 karavan ročně vjede náhodným průsmykem a vyjede jiným“: „Ano“): kolik
// karavan kdy vjede kterou branou a kterou vyjede – los ze seedu světa a roku.

/**
 * Karavany roku `year` (`CARAVANS.perYear`) seřazené podle dne vjezdu: dny rovnoměrně po roce
 * (karavana `i` v náhodný den své `1 / perYear` roku), vstupní a jiná výstupní brána náhodně
 * (`deriveSeed(worldSeed, 'caravans:' + rok)`) – každá dvojice bran, mezi kterými vede cesta
 * uvnitř hranice (`CaravanGraph.gatePairs`), stejně často. Brána do odříznuté kapsy sítě dvojici
 * nemá – karavana jí nevjede (návrh Clauda). Svět bez takové dvojice nemá nic.
 */
export function caravanDepartures(worldSeed: number, year: number): readonly CaravanDeparture[] {
  const pairs = caravanGraph(worldSeed).gatePairs;
  if (pairs.length === 0) return [];
  const start = dayIndexOf({ year, month: 1, day: 1 });
  const days = isLeapYear(year) ? 366 : 365;
  const random = createRandom(deriveSeed(worldSeed, 'caravans:' + year));
  const out: CaravanDeparture[] = [];
  for (let i = 0; i < CARAVANS.perYear; i++) {
    const day = start + Math.floor(((i + random.next()) * days) / CARAVANS.perYear);
    const [fromGate, toGate] = pairs[Math.floor(random.next() * pairs.length)]!;
    out.push({ key: `caravan:${year}:${i}`, day, fromGate, toGate });
  }
  return out;
}

/**
 * Odjezd s ohledem na obydlené průsmyky (markets.md – Vjezd jen obydleným průsmykem, Martin
 * 11. 12. 2026): `settledGates` jsou brány (index `borderGates`), na jejichž mapě stojí sídlo.
 * Žádné – nebo vstupní brána odjezdu je mezi nimi – odjezd zůstane, jak vylosován (vyjet smí
 * kteroukoli branou). Jinak se vstup přesune na bránu se sídlem: deterministicky
 * (`deriveSeed(worldSeed, key)`) z dvojic `gatePairs` se vstupem se sídlem, přednostně se stejnou
 * výstupní branou. Žádná brána se sídlem dvojici nemá (odříznutá kapsa) – odjezd beze změny
 * (návrh Clauda).
 */
export function entryGateOf(
  worldSeed: number,
  departure: CaravanDeparture,
  settledGates: ReadonlySet<number>,
): CaravanDeparture {
  if (settledGates.size === 0 || settledGates.has(departure.fromGate)) return departure;
  const pairs = caravanGraph(worldSeed).gatePairs.filter(([from]) => settledGates.has(from));
  if (pairs.length === 0) return departure;
  const sameExit = pairs.filter(([, to]) => to === departure.toGate);
  const pool = sameExit.length > 0 ? sameExit : pairs;
  const random = createRandom(deriveSeed(worldSeed, 'caravan-entry:' + departure.key));
  const [fromGate, toGate] = pool[Math.floor(random.next() * pool.length)]!;
  return { ...departure, fromGate, toGate };
}

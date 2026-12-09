// Novinky se šíří po mapách (docs/design/discoveries.md) – čisté funkce bez stavu světa.
// Vznik (políčko a rok) je pevný ze seedu světa a jména novinky; mapa ve vzdálenosti d políček
// (8 směrů) ji zná od roku vzniku + d. Jen deterministická matematika (`detExp`).

import { detExp } from '../landscape/det-math';
import type { SkeletonSlice } from '../landscape/skeleton/types';
import { createRandom, deriveSeed } from '../landscape/random';
import type { GridCell } from '../village/people/world-grid';
import { SEAT_CELL } from '../village/people/world-grid';
import { cellDistance } from './placement';
import {
  DISCOVERIES,
  DISCOVERY,
  DISCOVERY_PREREQUISITE,
  DISCOVERY_YEARS,
  type Discovery,
} from './rules-discoveries';
import { isDry } from './skeleton/sites';

/** Rok, od kterého ves novinku zná – pro každou novinku (`VillageState.discoveries`). */
export type DiscoveryYears = Readonly<Record<Discovery, number>>;

/** Místo a rok vzniku novinky ve světě. */
export interface DiscoveryOrigin {
  readonly cell: GridCell;
  readonly year: number;
}

/** Roční šance vzniku t let od začátku křivky (discoveries.md – Vznik); t ≤ 0 nulová. */
export function discoveryChance(t: number): number {
  if (t <= 0) return 0;
  return Math.min(1, DISCOVERY.a * (detExp(DISCOVERY.k * t) - 1));
}

/** Seed novinky ze seedu světa a jejího jména (discoveries.md – Vznik). */
function discoverySeed(worldSeed: number, discovery: Discovery): number {
  return deriveSeed(worldSeed, 'discovery:' + discovery);
}

/**
 * Místo a rok vzniku novinky (discoveries.md – Vznik, Kde novinka vznikne): rok po roku los
 * `'year:' + t` s rostoucí šancí (`discoveryChance`), první padlý los dá rok
 * `DISCOVERY_YEARS` − `medianT` + t; políčko rovnoměrně ve čtverci `originRadius` kolem `SEAT_CELL`.
 * Křivka dosáhne jistoty (šance 1) do 600 let, smyčka tedy vždy skončí.
 */
export function discoveryOrigin(worldSeed: number, discovery: Discovery): DiscoveryOrigin {
  const seed = discoverySeed(worldSeed, discovery);
  let t = 1;
  while (createRandom(deriveSeed(seed, 'year:' + t)).next() >= discoveryChance(t)) t++;
  const place = createRandom(deriveSeed(seed, 'cell'));
  const side = 2 * DISCOVERY.originRadius + 1;
  const cell = {
    x: SEAT_CELL.x - DISCOVERY.originRadius + Math.floor(place.next() * side),
    y: SEAT_CELL.y - DISCOVERY.originRadius + Math.floor(place.next() * side),
  };
  return { cell, year: DISCOVERY_YEARS[discovery] - DISCOVERY.medianT + t };
}

/**
 * Rok, od kterého mapa na políčku `cell` novinku zná (discoveries.md – Šíření): rok vzniku + jeden
 * rok za každé políčko vzdálenosti (8 směrů). Odříznutý nováček (`cell` null – mimo mapu světa) ji
 * zná od roku vzniku (Martin 4. 12. 2026: „Nováček … nebude mimo svět tak dlouho, aby nějaká
 * novinka měla výrazné zpoždění“).
 */
export function discoveryYearAt(origin: DiscoveryOrigin, cell: GridCell | null): number {
  if (cell === null) return origin.year;
  return origin.year + cellDistance(origin.cell, cell) * DISCOVERY.yearsPerCell;
}

/**
 * Roky poznání všech novinek pro mapu na políčku `cell` (null = odříznutý nováček). Návaznost
 * (discoveries.md – Návaznost): rok novinky je nejméně rok její předchůdkyně na téže mapě, na
 * každé mapě tedy pokročilejší novinka nepřijde dřív než ta, na kterou navazuje.
 */
export function discoveryYearsAt(worldSeed: number, cell: GridCell | null): DiscoveryYears {
  const years = {} as Record<Discovery, number>;
  for (const discovery of DISCOVERIES) {
    const own = discoveryYearAt(discoveryOrigin(worldSeed, discovery), cell);
    const before = DISCOVERY_PREREQUISITE[discovery];
    years[discovery] = before === undefined ? own : Math.max(own, years[before]);
  }
  return years;
}

/**
 * Výřez sídla s roky novinek, které mění hodnotu assetů (`SkeletonSlice.discoveryYears` –
 * discoveries.md, Kalibrace krajiny): hlubinné zlato a roštová hradba na políčku `cell`. Ukládá se
 * s výřezem sídla, takže krajina uloženého sídla vyjde stejně. Suchá mapa (null i jen se stranami
 * k horám) beze změny.
 */
export function withSeatDiscoveries(
  slice: SkeletonSlice | null,
  worldSeed: number,
  cell: GridCell,
): SkeletonSlice | null {
  // suchá mapa – i u hor (výřez jen se stranami k horám) – beze změny
  if (slice === null || isDry(slice)) return slice;
  const years = discoveryYearsAt(worldSeed, cell);
  return {
    ...slice,
    discoveryYears: { deepGold: years.deepGold, cribWall: years.cribWall },
  };
}

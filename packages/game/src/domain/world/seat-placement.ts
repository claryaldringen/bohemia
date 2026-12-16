import { choosePremiumType } from '../landscape/premium/assign';
import { PREMIUM_TYPES } from '../landscape/premium/catalog';
import { SKELETON_PREMIUM_SLOTS, type PremiumType } from '../landscape/premium/types';
import type { GridCell } from '../village/people/world-grid';
import {
  freeCellsByRing,
  type OccupiedCell,
  type PlacementRequest,
  seatPasses,
  type SeatWorld,
  WorldFullError,
} from './placement';
import { WORLD } from './rules-world';
import { isBorderGate } from './skeleton/border';
import { SKELETON } from './skeleton/rules-skeleton';
import type { SeatSlot } from './skeleton/sites';
import type { WorldShape } from './skeleton/world-mask';

// Místo a typ sídla hráče podle kostry světa (world-skeleton.md – Hustota a stejné podmínky).

/** Typy prémie místa – každý typ jen na svých místech kostry (`SKELETON_PREMIUM_SLOTS`). */
function typesOf(slot: SeatSlot): readonly PremiumType[] {
  return PREMIUM_TYPES.filter((type) => SKELETON_PREMIUM_SLOTS[type].includes(slot));
}

/**
 * Typy prémie, které místo sídla nabízí, v pořadí katalogu – suchá mapa žádný (prémiové jsou jen
 * čtyři typy kostry – premium-landscapes.md, Kalibrace), brod nivu a Skalní meandr, řeka nivu,
 * Skalní meandr i soutok, řeka v ohybu jen soutok, stezka průsmyk.
 */
export const SLOT_TYPES: Readonly<Record<SeatSlot, readonly PremiumType[]>> = {
  dry: typesOf('dry'),
  river: typesOf('river'),
  bend: typesOf('bend'),
  ford: typesOf('ford'),
  trail: typesOf('trail'),
};

export interface SeatPlacementInput {
  readonly occupied: readonly OccupiedCell[];
  readonly request: PlacementRequest;
  /** Místo sídla na políčku (`seatSlot` výřezu kostry); null = sídlo hráče sem nejde. */
  readonly slotOf: (cell: GridCell) => SeatSlot | null;
  /** Kolik hráčů má který typ (chybějící = 0). */
  readonly counts: Partial<Record<PremiumType, number>>;
  /** Seed krajiny sídla – rozhodne shodu typů. */
  readonly seed: number;
  /** Typ, který hráč měl (Začít znovu) – dostane ho, když ho některý kandidát nabízí. */
  readonly owned?: PremiumType | null;
  /** Políčka vyřazená předem (typ na nich neprošel pásmem). */
  readonly exclude?: readonly GridCell[];
  /**
   * Tvar světa – sídlo jen uvnitř (ve hře `seatWorld` – okrajové mapy pod horami až nakonec; testy
   * malého plného světa `circleShape`).
   */
  readonly world: SeatWorld;
  /**
   * Typy, které políčko může nabídnout nejvýš – levný odhad bez výřezu kostry (`possibleSeatTypes`).
   * Políčko, jehož všechny možné typy už kandidáti nabízejí, se přeskočí bez `slotOf`: typ ani
   * políčko by nezměnilo (s typem už je dřívější kandidát) – výsledek stejný, jen rychleji.
   * Výchozí: kterýkoli typ.
   */
  readonly possibleTypes?: (cell: GridCell) => readonly PremiumType[];
}

/** Typy kostry mimo stezku – políčko mimo bránu světa jiné nenabídne (`worldSeatSlot`). */
const OFF_TRAIL_TYPES: readonly PremiumType[] = PREMIUM_TYPES.filter((type) =>
  (['dry', 'river', 'bend', 'ford'] as const).some((slot) => SLOT_TYPES[slot].includes(type)),
);

/** Všechny typy kostry. */
const ALL_SLOT_TYPES: readonly PremiumType[] = PREMIUM_TYPES.filter((type) =>
  Object.values(SLOT_TYPES).some((types) => types.includes(type)),
);

/**
 * Typy, které místo sídla na políčku může nabídnout nejvýš – bez výřezu kostry: stezku (průsmyk)
 * dostane jen brána světa (`worldSeatSlot`), jinde jen typy řeky a brodu.
 */
export function possibleSeatTypes(worldSeed: number, cell: GridCell): readonly PremiumType[] {
  return isBorderGate(worldSeed, cell) ? ALL_SLOT_TYPES : OFF_TRAIL_TYPES;
}

/**
 * Místo a typ sídla najednou. Volná políčka (odstup podle žádosti, jen uvnitř hranice světa) jdou
 * v pořadí `freeCellsByRing`: pozvaný po prstencích od pána, svobodný od nejvzdálenějšího od všech
 * vsí (Martin 4. 12. 2026: „Každý nový svobodný hráč se umístí co nejdál od ostatních“; v prázdném
 * světě od středu). R0 = poloměr prvního volného políčka (prstenec, u svobodného 0 = nejdál);
 * kandidáti = volná políčka s poloměrem R0 … R0 + `SKELETON.seat.slackRings` mimo `exclude`, jejichž
 * místo kostry sídlo hráče připouští a nabízí aspoň jeden typ (suchá mapa ne; žádný → okno až po
 * poloměr prvního kandidáta). Typ = `owned`, když ho kandidáti nabízejí, jinak nejméně zastoupený
 * z nabízených (`choosePremiumType`); políčko = první kandidát s tímto typem v pořadí
 * `freeCellsByRing` (svobodný: nejdál od ostatních, shoda podle seedu žádosti). Napřed bez políček
 * až nakonec (okrajové mapy pod horami – `seatPasses`); teprve když tam kandidát není, znovu celý
 * vnitřek jako dřív.
 */
export function placeSeat(input: SeatPlacementInput): { cell: GridCell; type: PremiumType } {
  for (const world of seatPasses(input.world)) {
    const seat = seatIn(input, world);
    if (seat) return seat;
  }
  throw new WorldFullError('Nenalezeno místo pro sídlo v mřížce světa');
}

/** Místo a typ sídla `placeSeat` v jednom tvaru světa; null – žádný kandidát. */
function seatIn(
  input: SeatPlacementInput,
  world: WorldShape,
): { cell: GridCell; type: PremiumType } | null {
  const excluded = new Set((input.exclude ?? []).map((c) => `${c.x},${c.y}`));
  const candidates: { cell: GridCell; slot: SeatSlot }[] = [];
  const offered = new Set<PremiumType>();
  let first: number | null = null;
  // Poslední prstenec okna: R0 + rezerva, nebo prstenec prvního kandidáta, je-li dál.
  let last = Infinity;
  for (const { cell, radius } of freeCellsByRing(
    input.occupied,
    input.request,
    WORLD.searchRings,
    world,
  )) {
    first ??= radius;
    if (radius > last) break;
    if (excluded.has(`${cell.x},${cell.y}`)) continue;
    // nic nového nabídnout nemůže – výřez kostry (drahý) se nepočítá
    if (offered.size > 0 && input.possibleTypes?.(cell).every((t) => offered.has(t))) continue;
    const slot = input.slotOf(cell);
    if (slot === null || SLOT_TYPES[slot].length === 0) continue;
    if (candidates.length === 0) last = Math.max(first + SKELETON.seat.slackRings, radius);
    candidates.push({ cell, slot });
    for (const type of SLOT_TYPES[slot]) offered.add(type);
  }
  if (candidates.length === 0) return null;
  const type =
    input.owned && offered.has(input.owned)
      ? input.owned
      : choosePremiumType(input.seed, input.counts, [...offered]);
  const chosen = candidates.find((c) => SLOT_TYPES[c.slot].includes(type));
  // Nedosažitelné: typ je z nabídky kandidátů.
  if (!chosen) throw new RangeError(`Typ ${type} nemá kandidáta`);
  return { cell: chosen.cell, type };
}

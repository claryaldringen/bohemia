import { segmentIsGap } from '../village/fortification/defense';
import { gateClosed } from '../village/fortification/gates';
import { villagePens } from '../village/livestock/oxen';
import type { AttackedStructureRef, VillageState } from '../village/types';
import { sectionSegments, structureStands } from '../village/disasters/structure-fire';
import type { BattleFort } from './battle';
import { dist2 } from './dist';
import { outward } from './ladders';
import type { Pos } from './march-grid';
import { withinWalls } from './wall-defense';

// Kam skupina jde za dřevěnou stavbou a proč nejde (plán 2026-12-10-wooden-fire – Úloha 4;
// groups.md – Útok na dřevěné stavby, Rozhodnutí plánu 1, 3 a 8 – návrh Clauda 10. 12. 2026). Jen
// čistá matematika nad stavem vsi a tvarem opevnění; jen det-math.

/** Úsek a brána se obléhají zvenku – tolik metrů před čárou hradby stojí muži (jako `opening.out`). */
const OUTSIDE_M = 3;

/** Střed dílu `segment` opevnění `fortificationId` na čáře hradby posunutý o `outM` ven; null – díl neznámý. */
function wallPoint(
  forts: readonly BattleFort[],
  fortificationId: number,
  segment: number,
  alongM: number | null,
): Pos | null {
  const bf = forts.find((f) => f.fort.id === fortificationId);
  const shape = bf?.shapes.find((s) => s.index === segment);
  if (!bf || !shape) return null;
  const l = shape.line;
  const t = alongM === null ? l.length / 2 : Math.min(l.length, Math.max(0, alongM));
  const n = outward(bf, l);
  return { x: l.x + l.dx * t + n.x * OUTSIDE_M, z: l.z + l.dz * t + n.z * OUTSIDE_M };
}

/**
 * Kam jít: úsek – venku u místa zdi stojícího dílu nejblíž `from` (shoda – nižší díl), brána –
 * před vraty, ohrada – přístřešek (první čtverec `penSquares`), modla a svatyně – `position`;
 * null – stavba nestojí (a u úseku a brány tvar opevnění chybí). `forts` – tvar opevnění vsi
 * na mapě (`battleForts`).
 */
export function structureSpotOf(
  village: VillageState,
  day: number,
  ref: AttackedStructureRef,
  from: Pos,
  forts: readonly BattleFort[],
): Pos | null {
  switch (ref.structure) {
    case 'section': {
      let best: Pos | null = null;
      let bestD = Infinity;
      for (const seg of sectionSegments(village, day, ref)) {
        const p = wallPoint(forts, ref.fortificationId, seg, null);
        if (!p) continue;
        const d = dist2(from, p);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      return best;
    }
    case 'gate': {
      if (structureStands(village, day, ref) !== 'ok') return null;
      const bf = forts.find((f) => f.fort.id === ref.fortificationId);
      const gate = bf?.fort.gates.find((g) => g.segment === ref.segment);
      return gate ? wallPoint(forts, ref.fortificationId, ref.segment, gate.offsetM) : null;
    }
    case 'pen': {
      const pen = villagePens(village).find((p) => p.id === ref.id && p.builtDay !== null);
      return pen ? { x: pen.x, z: pen.z } : null;
    }
    case 'idol':
    case 'shrine': {
      const b = (village.sacredBuildings ?? []).find(
        (s) => s.id === ref.id && s.kind === ref.structure,
      );
      return b ? { x: b.position.x, z: b.position.z } : null;
    }
  }
}

/**
 * Leží `pos` uvnitř hradby, která nemá žádný otvor (zbořený či prolomený díl, otevřená nebo
 * zbořená brána)? Bránu zavírá hráč nebo správce (fortifications.md – Kdo zavírá bránu), sama se
 * nezavře – stěnou je jen zavřená (`gateClosed`); kudy jde otevřenou, řeší mřížka pochodu. Za
 * takovou hradbou ohrada, modla ani svatyně nejdou zapálit či podetnout – napřed úsek nebo brána.
 */
export function shutInWalls(forts: readonly BattleFort[], day: number, pos: Pos): boolean {
  return forts.some(
    (bf) =>
      bf.shapes.length > 0 &&
      withinWalls(bf, pos) &&
      !bf.fort.segments.some((s) => segmentIsGap(bf.fort, s, day)) &&
      bf.fort.gates.every(gateClosed),
  );
}

/**
 * Důvod u kurzoru, proč na stavbu nejde zaútočit, nebo null. `stands` – `structureStands`,
 * `reachable` – dojde vůdce výběru po mapě k místu (`structureSpotOf`), `shutIn` – stavba je za
 * zavřenou hradbou (`shutInWalls`, jen ohrada, modla a svatyně).
 */
export function structureRefusal(input: {
  structure: AttackedStructureRef['structure'];
  stands: ReturnType<typeof structureStands>;
  reachable: boolean;
  shutIn: boolean;
}): string | null {
  const { structure, stands } = input;
  if (stands === 'rampart') return 'Val se prolomit nedá.';
  if (stands === 'gone') return 'Stavba nestojí.';
  if (stands === 'breached') {
    return structure === 'gate' ? 'Brána už je prolomená.' : 'Úsek už je prolomený.';
  }
  if (input.shutIn) {
    const what = structure === 'pen' ? 'Ohrada' : structure === 'idol' ? 'Modla' : 'Svatyně';
    return `${what} je za hradbou.`;
  }
  if (!input.reachable) return 'Ke stavbě se nedá dojít.';
  return null;
}

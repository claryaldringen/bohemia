import { cloneState } from '../../core/clone';
import {
  busySegments,
  fortificationFullCost,
  gateStands,
  pincerArmKind,
  segmentBuilt,
  segmentKind,
  segmentRampart,
  segmentWall,
  type FortGate,
} from '..';
import { NOTHING_TO_DISMANTLE } from '../../buildings/demolition';
import { currentLord } from '../../people/dynasty';
import { crossingLayers } from '../assault';
import { DEMOLITION } from '../../rules/rules-buildings';
import { FORTIFICATIONS } from '../../rules/rules-fortifications';
import type { Fortification, FortSegment, VillageState } from '../../types';
import {
  addFortificationWork,
  destroyCost,
  FORT_BUSY,
  FORT_UNKNOWN,
  villageFortifications,
  type FortificationResult,
} from './fortifications';

// Opustit a zbořit bránu (demolition.md – Rozhodnutí, Martin 14. 11. 2026; návrh Clauda):
// zbořená brána nechá mezeru šířky brány, opuštěná se přestane udržovat a po shnití zbyde mezera.
// Hradba dílu kolem brány stojí dál („Hradba je hradba, brána je brána.“ se mění jen tím, že brána
// má vlastní Opustit a Zbořit). Mezeru hráč zastaví běžnou stavbou opevnění od brány k bráně,
// otvor po bráně mezi stojící hradbou taky (`fortification-gate-gap.ts`).

/** Brána zmizela (zbořená nebo shnilá) – v rozhraní důvod u Zbořit a Opustit. */
export const FORT_GATE_GONE = 'Brána už je zbořená.';
/** Díl brány ještě nestojí (rozestavěný) nebo je celý zbořený. */
const FORT_GATE_NOT_BUILT = 'Brána ještě nestojí.';
/** Opustit bránu, která už opuštěná je. */
const FORT_GATE_ABANDONED = 'Brána už je opuštěná.';
/** Vrátit bránu, která opuštěná není. */
const FORT_GATE_IN_USE = 'Brána není opuštěná.';
/** Zavřít bránu, která už zavřená je. */
const FORT_GATE_CLOSED = 'Brána už je zavřená.';
/** Otevřít bránu, která už otevřená je. */
const FORT_GATE_OPEN = 'Brána už je otevřená.';
/**
 * Brána ve valu bez hradby nechátrá – opuštěná by nikdy nezmizela (D45, návrh Clauda): Opustit
 * nejde, jen Rozebrat.
 */
export const FORT_GATE_NO_DECAY = 'Brána v holém valu nechátrá – opustit ji nejde.';

/** Vstup Opustit / Vrátit / Zbořit bránu – brána dílu `segment`. */
export interface GateUseInput {
  fortificationId: number;
  segment: number;
  /**
   * Zapálit (demolition.md – Rozebrat a Zapálit): brána zmizí jako po Rozebrat, klády žádné, práce
   * nejrychlejším způsobem zevnitř (`destroyCost`). Chybí = Rozebrat.
   */
  destroy?: true;
}

/** Co zboření brány udělá: práce (čd) a klády zpět na hromadu. */
export interface GateDemolition {
  laborManDays: number;
  logs: number;
}

/** Opevnění, brána a její díl ze stavu, nebo důvod (brána zmizela, díl nestojí). */
export function fortGateOf(
  state: VillageState,
  input: GateUseInput,
): { fort: Fortification; gate: FortGate; seg: FortSegment } | { reason: string } {
  const fort = villageFortifications(state).find((f) => f.id === input.fortificationId);
  const gate = fort?.gates.find((g) => g.segment === input.segment);
  const seg = fort?.segments.find((s) => s.index === input.segment);
  if (!fort || !gate || !seg) return { reason: FORT_UNKNOWN };
  if (!gateStands(gate)) return { reason: FORT_GATE_GONE };
  if (!segmentBuilt(seg) || seg.demolishedDay !== undefined) return { reason: FORT_GATE_NOT_BUILT };
  return { fort, gate, seg };
}

/**
 * Práce a klády zboření brány (demolition.md – Čísla, jako kus úseku): brána je kus hradby dílu
 * šířky brány (`FORTIFICATIONS.gate.widthM`) – `laborShare` práce komplet, `logShare` klád × stav
 * dílu (holý val `rampartLaborShare` práce valu, klády žádné); klešťová brána a věž padnou s ní
 * – jejich práce a klády stejně (návrh Clauda). Klády necelé.
 */
function gateDemolitionCost(
  fort: Fortification,
  gate: FortGate,
  seg: FortSegment,
  destroy: { day: number } | null,
): GateDemolition {
  const width = FORTIFICATIONS.gate.widthM;
  const wall = segmentWall(fort, seg);
  const kind = fort.kind === 'rampart' ? (wall?.kind ?? null) : segmentKind(fort, seg);
  let labor = 0;
  let logs = 0;
  if (kind === null || kind === 'rampart') {
    labor += DEMOLITION.rampartLaborShare * fortificationFullCost('rampart', width).laborManDays;
  } else {
    const cost = fortificationFullCost(kind, width);
    labor += DEMOLITION.laborShare * cost.laborManDays;
    logs += DEMOLITION.logShare * cost.logs * seg.state;
  }
  if (typeof gate.pincerDay === 'number' && wall) {
    const arms = fortificationFullCost(pincerArmKind(wall.kind), FORTIFICATIONS.pincerGate.wallM);
    labor += DEMOLITION.laborShare * arms.laborManDays;
    logs += DEMOLITION.logShare * arms.logs;
  }
  if (typeof gate.towerDay === 'number') {
    labor += DEMOLITION.laborShare * FORTIFICATIONS.tower.laborManDays;
    logs += DEMOLITION.logShare * FORTIFICATIONS.tower.wood;
  }
  // Zapálit: nejrychlejší způsob zevnitř (bránu přesekat či vypálit), klády žádné
  if (destroy) {
    return {
      laborManDays: destroyCost(labor, crossingLayers(fort, seg, destroy.day, true)),
      logs: 0,
    };
  }
  return { laborManDays: labor, logs };
}

/**
 * Co by Rozebrat (či Zapálit – `input.destroy`) brány stálo a vrátilo (popisek tlačítka) ke dni
 * `day` (chybí – `state.lastDay`), nebo důvod, proč nejde (`FORT_GATE_GONE`, `FORT_BUSY` – na dílu
 * brány běží stavba, `NOTHING_TO_DISMANTLE` – Rozebrat, které nic nevrátí: brána v holém valu).
 * Klády dolů na celé. Stav nemění.
 */
export function gateDemolition(
  state: VillageState,
  input: GateUseInput,
  day: number = state.lastDay,
): GateDemolition | { reason: string } {
  const found = fortGateOf(state, input);
  if ('reason' in found) return found;
  const { fort, gate, seg } = found;
  const busy = busySegments(
    state.constructions,
    fort.id,
    fort.segments.map((s) => s.index),
  );
  if (busy.has(seg.index)) return { reason: FORT_BUSY };
  const cost = gateDemolitionCost(fort, gate, seg, input.destroy ? { day } : null);
  const logs = Math.floor(cost.logs + 1e-9);
  // Rozebrat jen tam, kde se něco vrátí (demolition.md – Rozebrat a Zapálit; návrh Clauda)
  if (!input.destroy && logs <= 0) return { reason: NOTHING_TO_DISMANTLE };
  return { laborManDays: cost.laborManDays, logs };
}

/**
 * Hráč zboří bránu (demolition.md – Rozhodnutí): stavba opevnění `demolish` na dílu brány
 * (`fortGate.level` `demolish`) ze společné práce vsi jako zboření úseku, bez ceny předem; po
 * dokončení brána zmizí (`removeGate`) a klády přijdou na hromadu u brány. Vstupní stav nemění.
 */
export function startGateDemolition(
  state: VillageState,
  day: number,
  input: GateUseInput,
): FortificationResult {
  const check = gateDemolition(state, input, day);
  if ('reason' in check) return { ok: false, reason: check.reason };
  const found = fortGateOf(state, input) as {
    fort: Fortification;
    gate: FortGate;
    seg: FortSegment;
  };
  const cost = gateDemolitionCost(
    found.fort,
    found.gate,
    found.seg,
    input.destroy ? { day } : null,
  );
  const lord = currentLord(state)?.name;
  const next = cloneState(state);
  addFortificationWork(
    next,
    {
      id: next.nextId++,
      kind: 'fortification',
      startedDay: day,
      cost: cost.laborManDays,
      done: 0,
      dwellingType: null,
      position: null,
      dwellingId: null,
      fieldId: null,
      fortificationId: input.fortificationId,
      fortWork: 'demolish',
      fortSegments: [{ index: input.segment, cost: cost.laborManDays, logs: cost.logs }],
      fortGate: { segment: input.segment, level: 'demolish' },
      ...(input.destroy
        ? { fortDestroy: true as const }
        : { fortLogsAt: { x: found.gate.x, z: found.gate.z } }),
      // kronika: vojvoda v den rozkazu, zbořená brána
      fortNote: {
        ...(lord === undefined ? {} : { lord }),
        lengthM: FORTIFICATIONS.gate.widthM,
        gate: true,
      },
    },
    day,
  );
  return { ok: true, state: next };
}

/**
 * Proč bránu nejde opustit, i když stojí (D45, návrh Clauda): brána v holém valu (val bez hradby
 * na dílu) nechátrá – val nehnije, opuštěná by stála navždy; Zbořit jde. Jinak null.
 */
export function gateAbandonBlock(
  fort: Pick<Fortification, 'kind' | 'top' | 'rampartHeight'>,
  seg: FortSegment,
): string | null {
  return segmentRampart(fort, seg) !== null && segmentWall(fort, seg) === null
    ? FORT_GATE_NO_DECAY
    : null;
}

/**
 * Hráč bránu opustí (`abandoned` true), nebo vrátí (demolition.md – Rozhodnutí): opuštěnou bránu
 * obyvatelé nepřestaví (díl brány ani věž – `decideFortRebuilds`, `decideTowerRebuilds`), shnije
 * a zbyde mezera (`settleAbandonedGates` v `decay.ts`). Vrácená se zase udržuje. Vstupní stav nemění.
 */
export function setGateAbandoned(
  state: VillageState,
  day: number,
  input: GateUseInput,
  abandoned: boolean,
): FortificationResult {
  const found = fortGateOf(state, input);
  if ('reason' in found) return { ok: false, reason: found.reason };
  if (abandoned === (found.gate.abandonedDay !== undefined)) {
    return { ok: false, reason: abandoned ? FORT_GATE_ABANDONED : FORT_GATE_IN_USE };
  }
  const block = abandoned ? gateAbandonBlock(found.fort, found.seg) : null;
  if (block) return { ok: false, reason: block };
  const next = cloneState(state);
  const gate = villageFortifications(next)
    .find((f) => f.id === input.fortificationId)!
    .gates.find((g) => g.segment === input.segment)!;
  if (abandoned) gate.abandonedDay = day;
  else delete gate.abandonedDay;
  return { ok: true, state: next };
}

/**
 * Proč bránu nejde zavřít ani otevřít (rozhraní – panel brány): zbořená `FORT_GATE_GONE`, díl
 * brány nestojí „Brána ještě nestojí.“; jinak null. Totéž ověří `setGateClosed`.
 */
export function gateCloseBlock(
  fort: Pick<Fortification, 'segments'>,
  gate: Pick<FortGate, 'segment' | 'demolishedDay'>,
): string | null {
  const seg = fort.segments.find((s) => s.index === gate.segment);
  if (!gateStands(gate)) return FORT_GATE_GONE;
  if (!seg || !segmentBuilt(seg) || seg.demolishedDay !== undefined) return FORT_GATE_NOT_BUILT;
  return null;
}

/**
 * Hráč bránu zavře (`closed` true) nebo otevře (fortifications.md – Kdo zavírá bránu, Martin
 * 12. 12. 2026: „Bránu zavírá hráč nebo správce ve chvíli, kdy usoudí, že příchozí mají nepřátelské
 * úmysly“): zavřená brána nikoho nepropustí. Zavření nic nestojí a netrvá; otevřít jde i bránu
 * zavřenou správcem. Zbořená (`FORT_GATE_GONE`) ani rozestavěná brána stav nemá, opuštěná stojí,
 * dokud nespadne – zavřít jde. Vstupní stav nemění.
 */
export function setGateClosed(
  state: VillageState,
  input: GateUseInput,
  closed: boolean,
): FortificationResult {
  const found = fortGateOf(state, input);
  if ('reason' in found) return { ok: false, reason: found.reason };
  if (closed === (found.gate.closed !== undefined)) {
    return { ok: false, reason: closed ? FORT_GATE_CLOSED : FORT_GATE_OPEN };
  }
  const next = cloneState(state);
  const gate = villageFortifications(next)
    .find((f) => f.id === input.fortificationId)!
    .gates.find((g) => g.segment === input.segment)!;
  if (closed) gate.closed = 'player';
  else delete gate.closed;
  return { ok: true, state: next };
}

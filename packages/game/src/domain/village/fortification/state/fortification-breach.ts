import type { Landscape } from '../../../landscape';
import { cloneState } from '../../core/clone';
import { sectionSegments, structureStands } from '../../disasters/structure-fire';
import { currentLord } from '../../people/dynasty';
import { DEMOLITION } from '../../rules/rules-buildings';
import { FORTIFICATIONS } from '../../rules/rules-fortifications';
import type { VillageState } from '../../types';
import {
  assaultHours,
  assaultSteps,
  crossingLayers,
  type AssaultMethod,
  type CrossingLayers,
} from '../assault';
import { busySegments, pieceBusy } from '../runs';
import { fortSegments } from '../segments';
import { sectionOf } from '../sections';
import type { FortSegmentWork } from '../types';
import { fortGateOf, type GateUseInput } from './fortification-gate-use';
import {
  FORT_BUSY,
  FORT_SECTION_GONE,
  FORT_UNKNOWN,
  fortGateNotes,
  outlineOf,
  villageFortifications,
  type FortificationResult,
  type SectionDemolitionInput,
} from './fortifications';

// Zapálit úsek a bránu opevnění (demolition.md – Rozebrat a Zapálit, Martin 12. 12. 2026: „u budov
// které zapálit nejdou (např. mosty, hradby atd.) zničí stavbu nejrychlejším způsobem a materiál
// se nevrací“; plán 2026-12-12-dismantle-burn, Úloha 5 – návrh Clauda): vesničané díly prolomí
// nejrychlejším postupem útočníka (`assaultSteps` – sekat, vypálit, odkopat, podkopat) se 4 muži
// na místo (`FORTIFICATIONS.assault.maxMen`); hodiny × 4 muži na člověkodny
// (`DEMOLITION.hoursPerManDay`). Výsledek je průlom jako z boje (`breachFortification`) – obyvatelé
// ho přestaví jako každý průlom. Val prolomit nejde (jako u útoku).

/** Val bez hradby (úsek či brána v holém valu) – prolomit nejde, jako u útoku. */
export const FORT_RAMPART_NO_BREACH = 'Val se prolomit nedá.';
/** Úsek bez stojícího dílu – všechny díly prolomené. */
export const FORT_SECTION_BREACHED = 'Úsek už je prolomený.';
/** Díl brány je prolomený. */
export const FORT_GATE_BREACHED = 'Brána už je prolomená.';

/** Co Zapálit úseku či brány stojí: práce (čd); klády se nevracejí. */
export interface FortBreach {
  laborManDays: number;
}

/** Postupy, které hradbu prolomí (žebřík a přelézt ji jen přejdou). */
const BREACH_METHODS: ReadonlySet<AssaultMethod> = new Set(['cut', 'burn', 'dig', 'mine']);

/**
 * Nejrychlejší postup prolomení místa se 4 muži (otepi z dříví vsi – do 100 m): práce v čd a zda
 * je to oheň; null – místo prolomit nejde (mezera, holý val).
 */
function fastestBreach(layers: CrossingLayers): { cost: number; burned: boolean } | null {
  const men = FORTIFICATIONS.assault.maxMen;
  let best: { hours: number; burned: boolean } | null = null;
  for (const step of assaultSteps(layers)) {
    if (!BREACH_METHODS.has(step.method)) continue;
    const hours = assaultHours(step, men, 0);
    if (!best || hours < best.hours) best = { hours, burned: step.method === 'burn' };
  }
  if (!best) return null;
  return { cost: (best.hours * men) / DEMOLITION.hoursPerManDay, burned: best.burned };
}

/** Díly k prolomení s prací, nebo důvod. */
function sectionPlan(
  state: VillageState,
  day: number,
  input: SectionDemolitionInput,
): FortSegmentWork[] | { reason: string } {
  const fort = villageFortifications(state).find((f) => f.id === input.fortificationId);
  if (!fort || !sectionOf(fort, input.segment)) return { reason: FORT_UNKNOWN };
  const ref = { structure: 'section' as const, ...input };
  const stands = structureStands(state, day, ref);
  if (stands === 'rampart') return { reason: FORT_RAMPART_NO_BREACH };
  if (stands === 'breached') return { reason: FORT_SECTION_BREACHED };
  if (stands === 'gone') return { reason: FORT_SECTION_GONE };
  const busy = pieceBusy(state.constructions, fort.id);
  const works: FortSegmentWork[] = [];
  for (const index of sectionSegments(state, day, ref)) {
    if (busy(index)) return { reason: FORT_BUSY };
    const seg = fort.segments.find((s) => s.index === index)!;
    const best = fastestBreach(crossingLayers(fort, seg, day, false));
    if (best) works.push({ index, cost: best.cost, ...(best.burned ? { burned: true } : {}) });
  }
  if (works.length === 0) return { reason: FORT_RAMPART_NO_BREACH };
  return works;
}

/**
 * Co by Zapálit úsek s dílem `input.segment` stálo (popisek tlačítka), nebo důvod, proč nejde
 * (`FORT_RAMPART_NO_BREACH`, `FORT_SECTION_BREACHED`, `FORT_SECTION_GONE`, `FORT_BUSY`). Díly úseku
 * bez dílu s branou (brána je vlastní cíl), jen stojící hradba. Stav nemění.
 */
export function sectionBreach(
  state: VillageState,
  day: number,
  input: SectionDemolitionInput,
): FortBreach | { reason: string } {
  const plan = sectionPlan(state, day, input);
  if ('reason' in plan) return plan;
  let labor = 0;
  for (const w of plan) labor += w.cost;
  return { laborManDays: labor };
}

/**
 * Hráč úsek zapálí: stavba opevnění `demolish` s `fortBreach` ze společné práce vsi jako
 * Rozebrat, bez ceny předem; díl, na který práce dojde, je prolomený (`workFortification`).
 * Kronika z rozkazu jako u Rozebrat (vojvoda, délka, brány na koncích). Vstupní stav nemění.
 */
export function startSectionBreach(
  state: VillageState,
  day: number,
  geo: Pick<Landscape, 'size' | 'cellSizeM'>,
  input: SectionDemolitionInput,
): FortificationResult {
  const plan = sectionPlan(state, day, input);
  if ('reason' in plan) return { ok: false, reason: plan.reason };
  const fort = villageFortifications(state).find((f) => f.id === input.fortificationId)!;
  const outline = outlineOf(geo, fort);
  if (!outline) return { ok: false, reason: FORT_UNKNOWN };
  const shapes = fortSegments(outline);
  let lengthM = 0;
  let labor = 0;
  for (const w of plan) {
    lengthM += shapes[w.index]?.lengthM ?? 0;
    labor += w.cost;
  }
  const lord = currentLord(state)?.name;
  const next = cloneState(state);
  next.constructions.push({
    id: next.nextId++,
    kind: 'fortification',
    startedDay: day,
    cost: labor,
    done: 0,
    dwellingType: null,
    position: null,
    dwellingId: null,
    fieldId: null,
    fortificationId: input.fortificationId,
    fortWork: 'demolish',
    fortBreach: true,
    fortSegments: plan,
    fortNote: {
      ...(lord === undefined ? {} : { lord }),
      lengthM: Math.round(lengthM * 100) / 100,
      ...fortGateNotes(fort, shapes, sectionOf(fort, input.segment)!),
    },
  });
  return { ok: true, state: next };
}

/** Práce prolomení brány, nebo důvod. */
function gatePlan(
  state: VillageState,
  day: number,
  input: GateUseInput,
): FortSegmentWork | { reason: string } {
  const found = fortGateOf(state, input);
  if ('reason' in found) return found;
  const { fort, seg } = found;
  if (seg.breachedDay !== undefined) return { reason: FORT_GATE_BREACHED };
  const busy = busySegments(
    state.constructions,
    fort.id,
    fort.segments.map((s) => s.index),
  );
  if (busy.has(seg.index)) return { reason: FORT_BUSY };
  const best = fastestBreach(crossingLayers(fort, seg, day, true));
  if (!best) return { reason: FORT_RAMPART_NO_BREACH };
  return { index: seg.index, cost: best.cost, ...(best.burned ? { burned: true } : {}) };
}

/**
 * Co by Zapálit bránu stálo (popisek tlačítka), nebo důvod (`FORT_GATE_BREACHED`, `FORT_BUSY`,
 * `FORT_RAMPART_NO_BREACH` – brána v holém valu, důvody `fortGateOf`). Stav nemění.
 */
export function gateBreach(
  state: VillageState,
  day: number,
  input: GateUseInput,
): FortBreach | { reason: string } {
  const plan = gatePlan(state, day, input);
  return 'reason' in plan ? plan : { laborManDays: plan.cost };
}

/**
 * Hráč bránu zapálí: stavba opevnění `demolish` na dílu brány (`fortGate.level` `demolish`)
 * s `fortBreach` – díl brány je po dokončení prolomený (brána nezmizí, je v průlomu jako po
 * útoku; vypálená shoří i s věží). Vstupní stav nemění.
 */
export function startGateBreach(
  state: VillageState,
  day: number,
  input: GateUseInput,
): FortificationResult {
  const plan = gatePlan(state, day, input);
  if ('reason' in plan) return { ok: false, reason: plan.reason };
  const lord = currentLord(state)?.name;
  const next = cloneState(state);
  next.constructions.push({
    id: next.nextId++,
    kind: 'fortification',
    startedDay: day,
    cost: plan.cost,
    done: 0,
    dwellingType: null,
    position: null,
    dwellingId: null,
    fieldId: null,
    fortificationId: input.fortificationId,
    fortWork: 'demolish',
    fortBreach: true,
    fortSegments: [plan],
    fortGate: { segment: input.segment, level: 'demolish' },
    fortNote: {
      ...(lord === undefined ? {} : { lord }),
      lengthM: FORTIFICATIONS.gate.widthM,
      gate: true,
    },
  });
  return { ok: true, state: next };
}

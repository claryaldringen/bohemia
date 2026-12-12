import { deriveSeed } from '../../landscape/random';
import type { BuildResult } from './build-intent';
import { cloneState } from '../core/clone';
import { demolitionOf } from './disused';
import { removePen } from './abandonment';
import { demolitionCost, startDemolition } from './demolition';
import {
  DEMOLISHING,
  MANOR_STAYS,
  STONE_BRIDGE_STAYS,
  STRUCTURE_BUSY,
  STRUCTURE_MISSING,
  STRUCTURE_UNFINISHED,
  isManorTarget,
  releaseAnimals,
  targetOf,
  type Target,
  type UsableRef,
} from './structure-use';
import { igniteDwelling, spreadFrom } from '../disasters/fire';
import { penOutline } from '../disasters/structure-fire';
import { CEMETERY_IN_USE, cemeteryMayGo } from '../people/desecration';
import type { Pen, VillageState } from '../types';

// Zapálit stavbu (demolition.md – Rozebrat a Zapálit; Martin 12. 12. 2026: „Zapálit se bude chovat
// různě – u budov které zapálit jdou budovu zapálí (ale může z toho vzniknout požár celé vsi), u budov
// které zapálit nejdou (např. mosty, hradby atd.) zničí stavbu nejrychlejším způsobem a materiál se
// nevrací“). Hořlavá stavba (obydlí i dílna, ohrada – co hoří při útoku, groups.md 31–35) nic
// nestojí: jeden vesničan ji zapálí hned. Obydlí hoří následující den jako dům zapálený nepřítelem
// (`igniteDwelling` → `fireDay`: přeskok, hašení, zásoby – akce jde nad vsí dopočtenou do dneška),
// ohrada shoří hned a oheň z ní přeskočí na domy. Nehořlavou stavbu vesničané zničí ze společné
// práce (`startDemolition` s `destroy`) – most přesekají, modlu a svatyni podetnou, ostatní jako
// Rozebrat; nic se nevrací (plán 2026-12-12-dismantle-burn – Rozhodnutí plánu 1–6, návrh Clauda).

/** Jak stavba zanikne po Zapálit: shoří (`fire`), nebo ji vesničané zničí prací (`destroy`). */
export type BurnMode = 'fire' | 'destroy';

/** Cena Zapálit: hořlavá stavba nic (`fire`), nehořlavá práce vsi v člověkodnech. */
export type BurnCost = { fire: true } | { fire: false; laborManDays: number };

export const ALREADY_BURNING = 'Obydlí už hoří.';

/** Jak stavbu `target` zapálit; dvorec a kamenný most nijak (null). */
export function burnMode(state: VillageState, target: Target): BurnMode | null {
  if (isManorTarget(state, target)) return null;
  if (target.structure === 'bridge') return target.item.kind === 'stone' ? null : 'destroy';
  return target.structure === 'dwelling' || target.structure === 'pen' ? 'fire' : 'destroy';
}

/** Cena Zapálit stavby `ref` v den `day`; stavba, která není nebo zapálit nejde, null. */
export function burnCost(state: VillageState, ref: UsableRef, day: number): BurnCost | null {
  const target = targetOf(state, ref);
  const mode = target ? burnMode(state, target) : null;
  if (mode === null) return null;
  if (mode === 'fire') return { fire: true };
  const cost = demolitionCost(state, ref, day, true);
  return cost ? { fire: false, laborManDays: cost.laborManDays } : null;
}

/** Hoří obydlí `id` následující den (zapálené dnes – `disasters.arson` na den `day + 1`)? */
function burningTomorrow(state: VillageState, day: number, id: number): boolean {
  const arson = state.disasters?.arson;
  return arson?.day === day + 1 && arson.dwellingIds.includes(id);
}

/** Důvod, proč stavbu nejde zapálit (česky pro hráče); null = jde. */
export function burnBlock(
  state: VillageState,
  ref: UsableRef,
  day: number = state.lastDay,
): string | null {
  const target = targetOf(state, ref);
  if (!target) return STRUCTURE_MISSING;
  if (isManorTarget(state, target)) return MANOR_STAYS;
  if (target.structure === 'bridge' && target.item.kind === 'stone') return STONE_BRIDGE_STAYS;
  if (demolitionOf(state, ref)) return DEMOLISHING;
  switch (target.structure) {
    case 'dwelling':
      return burningTomorrow(state, day, ref.id) ? ALREADY_BURNING : null;
    case 'cemetery':
      // zaorat smí jen pokřtěný rod plný nebo nepoužívaný hřbitov (christianity.md – jako dřív)
      return cemeteryMayGo(state, target.item, day) ? null : CEMETERY_IN_USE;
    case 'pen':
    case 'threshing-floor':
    case 'pier':
      return target.item.builtDay === null ? STRUCTURE_UNFINISHED : null;
    case 'orchard': {
      const orchardId = target.item.id;
      return state.constructions.some((c) => c.kind === 'orchard' && c.orchardId === orchardId)
        ? STRUCTURE_BUSY
        : null;
    }
    case 'vineyard': {
      const vineyardId = target.item.id;
      return state.constructions.some((c) => c.kind === 'vineyard' && c.vineyardId === vineyardId)
        ? STRUCTURE_BUSY
        : null;
    }
    default:
      return null;
  }
}

/**
 * Ohrada shoří hned (mutuje stav): zvířata zůstanou bez ohrady (`releaseAnimals`), ohrada zmizí
 * i s rozestavěným rozšířením (`removePen`) a oheň z jejího obrysu přeskočí na obydlí jako z hořícího
 * domu (`spreadFrom`) – zasažené domy hoří následující den jako zapálené vlastními lidmi. Kronika
 * „Vesničané zapálili ohradu.“.
 */
function burnPen(next: VillageState, day: number, pen: Pen): void {
  const outline = penOutline(pen);
  releaseAnimals(next, pen);
  removePen(next, pen);
  const seed = deriveSeed(next.seed, `own-pen-fire:${pen.id}`);
  for (const id of spreadFrom(next, day + 1, outline, seed)) {
    igniteDwelling(next, day + 1, id, undefined, true);
  }
  next.chronicle.push({
    day,
    kind: 'structure-demolished',
    structure: 'pen',
    id: pen.id,
    logs: 0,
    how: 'burned',
  });
}

/** Hráč stavbu zapálí (Rozhodnutí plánu 1–6); vstupní stav nemění. */
export function burnStructure(state: VillageState, day: number, ref: UsableRef): BuildResult {
  const reason = burnBlock(state, ref, day);
  if (reason) return { ok: false, reason };
  const next = cloneState(state);
  const target = targetOf(next, ref);
  const mode = target ? burnMode(next, target) : null;
  if (!target || mode === null) return { ok: false, reason: STRUCTURE_MISSING };
  if (mode === 'destroy') startDemolition(next, day, ref, true);
  else if (target.structure === 'pen') burnPen(next, day, target.item);
  else igniteDwelling(next, day + 1, ref.id, undefined, true);
  return { ok: true, state: next };
}

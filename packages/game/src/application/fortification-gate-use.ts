import type { Landscape } from '../domain/landscape';
import {
  setGateAbandoned,
  setGateClosed,
  startGateBreach,
  startGateDemolition,
} from '../domain/village';
import { updateLivingVillage } from './update-village';
import type { VillageRepository, VillageResult } from './villages';

export interface FortificationGateInput {
  /** Ves (id), ve které hráč jedná – její sídlo dává krajinu `landscape`. */
  villageId: string;
  landscape: Landscape;
  /** Dnešní herní den (index dne). */
  today: number;
  fortificationId: number;
  /** Díl (`FortSegment.index`) s branou. */
  segment: number;
}

/**
 * Hráč rozebere bránu opevnění (demolition.md – Rozhodnutí, Martin 14. 11. 2026): zbyde mezera
 * šířky brány, hradba kolem stojí, klády zpět na hromadu. Zapálit (`destroy` – demolition.md,
 * Rozebrat a Zapálit) díl brány prolomí, klády žádné.
 */
export function demolishFortificationGate(
  deps: { villages: VillageRepository },
  input: FortificationGateInput & { destroy?: boolean },
): Promise<VillageResult> {
  return updateLivingVillage(
    deps.villages,
    input.villageId,
    input.today,
    input.landscape,
    (state) => {
      const target = { fortificationId: input.fortificationId, segment: input.segment };
      return input.destroy
        ? startGateBreach(state, state.lastDay, target)
        : startGateDemolition(state, state.lastDay, target);
    },
  );
}

/**
 * Hráč bránu opustí (`abandoned` true) nebo vrátí (demolition.md – Rozhodnutí): opuštěná se
 * přestane udržovat a po shnití zbyde mezera.
 */
export function abandonFortificationGate(
  deps: { villages: VillageRepository },
  input: FortificationGateInput & { abandoned: boolean },
): Promise<VillageResult> {
  return updateLivingVillage(
    deps.villages,
    input.villageId,
    input.today,
    input.landscape,
    (state) =>
      setGateAbandoned(
        state,
        state.lastDay,
        { fortificationId: input.fortificationId, segment: input.segment },
        input.abandoned,
      ),
  );
}

/**
 * Hráč bránu zavře (`closed` true) nebo otevře (fortifications.md – Kdo zavírá bránu, Martin
 * 12. 12. 2026): zavřená brána nikoho nepropustí. Pod zámkem vsi; právo `war` hlídá vstupní bod
 * (`ACTION_RIGHTS.setFortificationGateClosed`, jako volby při varování).
 */
export function setFortificationGateClosed(
  deps: { villages: VillageRepository },
  input: FortificationGateInput & { closed: boolean },
): Promise<VillageResult> {
  return updateLivingVillage(
    deps.villages,
    input.villageId,
    input.today,
    input.landscape,
    (state) =>
      setGateClosed(
        state,
        { fortificationId: input.fortificationId, segment: input.segment },
        input.closed,
      ),
  );
}

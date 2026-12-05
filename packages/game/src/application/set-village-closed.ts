import type { Landscape } from '../domain/landscape';
import { cloneState } from '../domain/village/core/clone';
import { closeVillage, openVillage } from '../domain/village/disasters/village-closed';
import { updateLivingVillage } from './update-village';
import type { VillageRepository, VillageResult } from './villages';

// Zavřená ves (disasters.md – Mor, Zavřená ves; plán 2026-12-04-plagues.md – Rozhodnutí plánu,
// bod 11; Martin 4. 12. 2026 – Otázka 2: „ok“): hráč ves zavře nebo otevře tlačítkem na dvorci.
// Právo (jen držitel – jako postoj vsi) ověřuje vstupní bod přes `ACTION_RIGHTS`.

export interface SetVillageClosedInput {
  villageId: string;
  /** Zavřít (true), nebo otevřít (false). */
  closed: boolean;
  /** Dnešní herní den (index dne) – ves se nejdřív dopočítá do dneška. */
  today: number;
  landscape: Landscape;
}

/**
 * Zavře nebo otevře ves (`closeVillage` / `openVillage` s `by: 'lord'`, kronika `village-closed` /
 * `village-opened`); ves už zavřená (i správcem) nebo otevřená se nezmění.
 */
export function setVillageClosedInVillage(
  deps: { villages: VillageRepository },
  input: SetVillageClosedInput,
): Promise<VillageResult> {
  return updateLivingVillage(
    deps.villages,
    input.villageId,
    input.today,
    input.landscape,
    (state) => {
      const next = cloneState(state);
      const events = input.closed
        ? closeVillage(next, input.today, 'lord')
        : openVillage(next, input.today, 'lord');
      next.chronicle.push(...events);
      return { ok: true, state: next };
    },
  );
}

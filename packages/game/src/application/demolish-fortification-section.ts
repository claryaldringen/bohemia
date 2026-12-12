import type { Landscape } from '../domain/landscape';
import { startSectionBreach, startSectionDemolition } from '../domain/village';
import { updateLivingVillage } from './update-village';
import type { VillageRepository, VillageResult } from './villages';

export interface DemolishFortificationSectionInput {
  /** Ves (id), ve které hráč jedná – její sídlo dává krajinu `landscape`. */
  villageId: string;
  landscape: Landscape;
  /** Dnešní herní den (index dne). */
  today: number;
  fortificationId: number;
  /** Díl (`FortSegment.index`), na který hráč klikl – úsek mezi branami dohledá server. */
  segment: number;
  /**
   * Zapálit (demolition.md – Rozebrat a Zapálit): vesničané úsek prolomí nejrychlejším postupem
   * útočníka, klády žádné (`startSectionBreach`); chybí = Rozebrat.
   */
  destroy?: boolean;
}

/**
 * Hráč rozebere úsek opevnění mezi branami (demolition.md – Opevnění): plot a palisáda se
 * rozeberou, na valu napřed nástavba, pak val srovnat; brány zůstávají, klády zpět na hromadu.
 * Zapálit (`destroy`) úsek prolomí (demolition.md – Rozebrat a Zapálit).
 */
export function demolishFortificationSection(
  deps: { villages: VillageRepository },
  input: DemolishFortificationSectionInput,
): Promise<VillageResult> {
  return updateLivingVillage(
    deps.villages,
    input.villageId,
    input.today,
    input.landscape,
    (state) => {
      const target = { fortificationId: input.fortificationId, segment: input.segment };
      return input.destroy
        ? startSectionBreach(state, state.lastDay, input.landscape, target)
        : startSectionDemolition(state, state.lastDay, input.landscape, target);
    },
  );
}

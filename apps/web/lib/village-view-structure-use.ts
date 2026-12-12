import {
  DISMANTLED,
  burnBlock,
  burnCost,
  demolitionCost,
  demolitionOf,
  disuseBlock,
  isDisused,
  isManorTarget,
  lodgersIn,
  targetOf,
  type UsableRef,
  type VillageState,
  type VillageSummary,
} from '@bohemia/game';
import type { StructureUseView } from './village-view-types';

// Opustit, rozebrat, zapálit a vrátit stavbu v panelu výběru (demolition.md – Rozhraní, Rozebrat
// a Zapálit): server spočítá stav stavby, důvody, proč nejde, cenu rozebrání a zapálení a průběh
// bourání – klient jen ukáže ikony.

/**
 * Údaje pro tlačítka stavby `ref` v den `day`; dvorec, rozestavěná ohrada a chybějící stavba null
 * (návrh Clauda: dvorec tlačítka nemá vůbec – opustit ani zbourat ho nejde nikdy).
 * `progressOf` dává průběh rozestavěné stavby 0–1 (souhrn vsi).
 */
export function structureUseView(
  state: VillageState,
  ref: UsableRef,
  day: number,
  progressOf: (constructionId: number) => number,
): StructureUseView | null {
  const target = targetOf(state, ref);
  if (!target || isManorTarget(state, target)) return null;
  if (target.structure === 'pen' && target.item.builtDay === null) return null;
  const lodgers = ref.structure === 'dwelling' ? lodgersIn(state, ref.id) : 0;
  const base = { structure: ref.structure, id: ref.id, ...(lodgers > 0 ? { lodgers } : {}) };
  const demolition = demolitionOf(state, ref);
  if (demolition) {
    return {
      ...base,
      state: 'demolishing',
      block: null,
      demolition: null,
      burn: null,
      burnBlock: null,
      demolishing: {
        constructionId: demolition.id,
        progress: progressOf(demolition.id),
        ...(demolition.demolition?.destroy ? { destroy: true as const } : {}),
      },
    };
  }
  const abandoned = isDisused(target.item);
  // Rozebrat jen tam, kde se vrací materiál (demolition.md – Rozebrat a Zapálit); hřbitov a most se
  // neopouští – důvod tlačítka je důvod Zapálit
  const dismantle = DISMANTLED.has(ref.structure);
  const block =
    target.structure === 'cemetery' || target.structure === 'bridge'
      ? burnBlock(state, ref, day)
      : abandoned
        ? null
        : disuseBlock(state, ref, day);
  return {
    ...base,
    state: abandoned ? 'abandoned' : 'in-use',
    block,
    demolition: dismantle ? demolitionCost(state, ref, day) : null,
    burn: burnCost(state, ref, day),
    burnBlock: burnBlock(state, ref, day),
    demolishing: null,
  };
}

/** Opustit, zbourat, vrátit jako volitelná část pohledu na stavbu (`{ use }`, nebo nic). */
export function structureUseOf(
  state: VillageState,
  summary: Pick<VillageSummary, 'constructions'>,
  ref: UsableRef,
  day: number,
): { use?: StructureUseView } {
  const use = structureUseView(
    state,
    ref,
    day,
    (id) => summary.constructions.find((c) => c.id === id)?.progress ?? 0,
  );
  return use ? { use } : {};
}

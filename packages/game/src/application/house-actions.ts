import type { HouseRepository } from './houses';
import { panelActionsOf, type PanelActionsDeps, type PanelPlayerActions } from './house-panel';
import type { VassalageRepository } from './vassalages';

// Akce nad rodem stromu vazalů na klik (family-tree.md – Vazalové): tytéž akce a důvody
// zašednutí jako v řádku Hráči panelu. Strom je bez meze, proto se akce nepočítají pro všechny
// rody stromu při každém obnovení panelu, ale jen pro rod, na který hráč klikl.

export interface HouseActionsDeps extends PanelActionsDeps {
  houses: Pick<HouseRepository, 'activeOf' | 'byId'>;
  vassalages: Pick<VassalageRepository, 'activeOf'>;
  now: () => Date;
}

/**
 * Akce hráče vůči rodu `houseId`; null pro vlastní rod, rod s přímou dohodou (ten má tlačítka
 * dohody) a hráče bez rodu.
 */
export async function houseActions(
  deps: HouseActionsDeps,
  input: { playerId: string; houseId: string },
): Promise<PanelPlayerActions | null> {
  const own = await deps.houses.activeOf(input.playerId);
  if (!own || own.id === input.houseId) return null;
  const direct = (await deps.vassalages.activeOf(own.id)).some(
    (v) => v.lordHouseId === input.houseId || v.vassalHouseId === input.houseId,
  );
  if (direct) return null;
  const actions = await panelActionsOf(deps, own, [input.houseId], deps.now());
  return actions[input.houseId] ?? null;
}

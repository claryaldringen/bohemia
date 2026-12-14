import type { Dwelling, VillageState } from '../types';

/**
 * Vlastník věcí na sdílené mapě (docs/code/village-core.md – Dvě vsi na jedné mapě). Věc na mapě
 * (obydlí, stavba, ohrada, hromada) nese `villageId` vsi, která ji vlastní; chybí = patří vsi, která
 * drží mapu (host). Ves bez `mapShare` (jediná na mapě) vlastní vše.
 */
export function ownsOnMap(
  state: Pick<VillageState, 'mapShare'>,
  thing: { villageId?: string },
): boolean {
  const share = state.mapShare;
  if (share === undefined) return true;
  if (share.host) return thing.villageId === undefined || thing.villageId === share.villageId;
  return thing.villageId === share.villageId;
}

/**
 * Značka vlastníka pro věc, kterou ves zakládá právě teď (hromada klád a kamene, které se dnes
 * používají dřív, než je na konci dne označí `stampNewOnMap`). Host a jediná ves: nic (bez klíče).
 */
export function ownerStamp(state: Pick<VillageState, 'mapShare'>): { villageId?: string } {
  const share = state.mapShare;
  return share === undefined || share.host ? {} : { villageId: share.villageId };
}

/** Čítače id na mapě (lidé a stavby: `nextId`, hromady kamene: `nextStoneStackId`). */
export interface MapIds {
  nextId: number;
  nextStoneStackId: number;
}

export function mapIdsOf(state: Pick<VillageState, 'nextId' | 'nextStoneStackId'>): MapIds {
  return { nextId: state.nextId, nextStoneStackId: state.nextStoneStackId ?? 0 };
}

/**
 * Druhá ves (`mapShare.host === false`): neoznačeným věcem, které vznikly po `before` (id z čítačů
 * mapy), dá `villageId` (mutuje). Zakládání věcí je na desítkách míst, proto se značka nedává u
 * zdroje, ale hromadně na konci dne. Jinak nic.
 */
export function stampNewOnMap(state: VillageState, before: MapIds): void {
  const share = state.mapShare;
  if (share === undefined || share.host) return;
  const stamp = (things: readonly { id: number; villageId?: string }[], from: number): void => {
    for (const t of things)
      if (t.villageId === undefined && t.id >= from) t.villageId = share.villageId;
  };
  stamp(state.dwellings, before.nextId);
  stamp(state.constructions, before.nextId);
  stamp(state.pens ?? [], before.nextId);
  stamp(state.logStacks ?? [], before.nextId);
  stamp(state.stoneStacks ?? [], before.nextStoneStackId);
}

/** Obydlí, která ves vlastní (na sdílené mapě bez obydlí druhé vsi; u jediné vsi všechna – týž seznam). */
export function ownDwellings(state: Pick<VillageState, 'dwellings' | 'mapShare'>): Dwelling[] {
  return state.mapShare === undefined
    ? state.dwellings
    : state.dwellings.filter((d) => ownsOnMap(state, d));
}

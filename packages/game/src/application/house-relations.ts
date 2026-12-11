import type { HouseRelation } from '../domain/world';
import type { VassalageRepository } from './vassalages';
import type { WarRepository } from './wars';

// Vztah rodu k rodu hráče dnes (world-description.md – Vztah k rodu, Martin 11. 12. 2026): vlastní,
// vazal kdekoli pod rodem ve stromu živých vazalství, pán kdekoli nad rodem („Pán mého pána je i můj
// pán“), nepřítel ve válce. Počítá se z živých vazalství a válek teď, ne ze staré zprávy. Používá
// ho popis světa i vývojová mapa světa.

export type { HouseRelation };

export interface HouseRelationDeps {
  readonly vassalages: Pick<VassalageRepository, 'activeOf'>;
  readonly wars: Pick<WarRepository, 'activeOf'>;
}

/** Strom vazalství od rodu `houseId` nahoru (`up`, páni) nebo dolů (`down`, vazalové), bez něj. */
async function treeOf(
  vassalages: Pick<VassalageRepository, 'activeOf'>,
  houseId: string,
  dir: 'up' | 'down',
): Promise<Set<string>> {
  const seen = new Set([houseId]);
  let frontier = [houseId];
  while (frontier.length > 0) {
    const next: string[] = [];
    for (const h of frontier) {
      for (const v of await vassalages.activeOf(h)) {
        const [self, other] =
          dir === 'up' ? [v.vassalHouseId, v.lordHouseId] : [v.lordHouseId, v.vassalHouseId];
        if (self !== h || seen.has(other)) continue;
        seen.add(other);
        next.push(other);
      }
    }
    frontier = next;
  }
  seen.delete(houseId);
  return seen;
}

/**
 * Vztahy všech rodů, které k rodu `houseId` nějaký mají (id rodu → vztah); neutrální v mapě nejsou.
 * Rod s víc významy má přednost: nepřítel, pak vlastní, pán, vazal (návrh Clauda – nepřítel napřed,
 * ať hráče nic neuspí; vlastní rod je jen on sám).
 */
export async function relationsOf(
  deps: HouseRelationDeps,
  houseId: string,
): Promise<ReadonlyMap<string, HouseRelation>> {
  const relations = new Map<string, HouseRelation>();
  for (const h of await treeOf(deps.vassalages, houseId, 'down')) relations.set(h, 'vassal');
  for (const h of await treeOf(deps.vassalages, houseId, 'up')) relations.set(h, 'lord');
  for (const war of await deps.wars.activeOf(houseId)) {
    relations.set(war.houses[0] === houseId ? war.houses[1] : war.houses[0], 'enemy');
  }
  relations.set(houseId, 'own');
  return relations;
}

/** Vztah rodu `other` k rodu `houseId` dnes; neutrální null. */
export async function relationOf(
  deps: HouseRelationDeps,
  houseId: string,
  other: string,
): Promise<HouseRelation | null> {
  return (await relationsOf(deps, houseId)).get(other) ?? null;
}

import type { Landscape } from '../domain/landscape';
import { carveCoVillage } from '../domain/village/people/co-village';
import type { SettlementRepository } from './settlements';
import { loadVillage } from './load-village';
import type { VillageRepository } from './villages';

/** Vstup `addCoVillage`. */
export interface AddCoVillageInput {
  hostVillageId: string;
  /** Hráč, kterému druhá ves patří. */
  ownerId: string;
  name: string;
  /** Člen domácnosti hostu, která odejde i s obydlím (ne muž rodu ani šlechtic). */
  personId: number;
  /** Seed druhé vsi. */
  seed: number;
  today: number;
  landscape: Landscape;
}

/**
 * Jen vývoj (docs/code/accounts.md – Testovací svět; Rozhodnutí 8 plánu fáze 2): druhá ves hráče
 * `ownerId` na mapě vsi `hostVillageId`, vzniklá z domácnosti `personId` hostu (nikdo nový nevznikne).
 * Hra druhou ves jinak nezakládá. Mapa už druhou ves má, nebo host není aktivní – `ok: false`.
 */
export async function addCoVillage(
  deps: { settlements: SettlementRepository; villages: VillageRepository },
  input: AddCoVillageInput,
): Promise<{ ok: true; guestVillageId: string } | { ok: false; reason: string }> {
  const host = await loadVillage(deps, {
    villageId: input.hostVillageId,
    today: input.today,
    landscape: input.landscape,
  });
  if (host === null) return { ok: false, reason: 'Ves hostu neexistuje.' };
  if (host.state.mapShare !== undefined) return { ok: false, reason: 'Mapa už druhou ves má.' };
  const coSettlement = await deps.settlements.createCoSettlement({
    ownerId: input.ownerId,
    mapSettlementId: host.settlementId,
  });
  if (coSettlement === null) return { ok: false, reason: 'Mapa už druhou ves má.' };
  // zástupný stav jen kvůli id vsi – hned ho přepíše `saveMap`
  const placeholder = await deps.villages.create(coSettlement.id, input.name, host.state);
  if (placeholder === null) return { ok: false, reason: 'Druhé sídlo už ves má.' };
  const pair = carveCoVillage(host.state, {
    hostVillageId: host.id,
    guestVillageId: placeholder.id,
    personId: input.personId,
    seed: input.seed,
  });
  const saved = await deps.villages.saveMap(
    { id: host.id, state: pair.host, expectedVersion: host.version },
    { id: placeholder.id, state: pair.guest, expectedVersion: placeholder.version },
  );
  if (saved === null) return { ok: false, reason: 'Ves se mezitím změnila.' };
  return { ok: true, guestVillageId: placeholder.id };
}

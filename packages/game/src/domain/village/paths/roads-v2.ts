import { cloneState } from '../core/clone';
import type { LegacyRoadFields, VillageRoads, VillageState } from '../types';

/**
 * Pole cest, která nový systém nepotřebuje (`LegacyRoadFields`), pryč a příznak `roads.v2`
 * (mutuje; paths.md – Převod starých vsí).
 */
export function dropLegacyRoadFields(roads: VillageRoads): void {
  const legacy: VillageRoads & LegacyRoadFields = roads;
  delete legacy.candidates;
  delete legacy.endsChecked;
  delete legacy.parallelsChecked;
  roads.v2 = true;
}

/**
 * Starší ves přejde na nový formát cest (paths.md – Převod starých vsí; Martin 23. 10. 2026:
 * jednou a idempotentně): smažou se pole, která nový systém nepotřebuje (`dropLegacyRoadFields`),
 * a ves dostane příznak `roads.v2`. Síť se už neuklízí (building-paths.md – Pravidlo 2; dřív
 * jednorázový úklid jako měsíční – do 5. 12. 2026). Ves bez cest vrátí týž objekt; s příznakem
 * také.
 */
export function withRoadsV2(state: VillageState): VillageState {
  const roads = state.roads;
  if (!roads || roads.v2) return state;
  const next = cloneState(state);
  dropLegacyRoadFields(next.roads!);
  return next;
}

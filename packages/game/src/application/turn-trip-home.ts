import type { Landscape } from '../domain/landscape';
import { turnMarketTripHome } from '../domain/village';
import { updateLivingVillage } from './update-village';
import { deliverVillageMailSafely, type VillageMailDeps } from './village-mail';

// Návrat výpravy na rozkaz – tlačítko Domů v panelu karavany (trade.md – Jak je postavené, Návrat
// výpravy; Martin 6. 12. 2026: „U výpravy tvé vsi bude navíc tlačítko Domů.“ – „Ano“): výprava na trh,
// která jde ven, se otočí a vrátí se stejnou cestou se vším, co nese – nic neprodá ani nekoupí.

export interface TurnTripHomeInput {
  villageId: string;
  /** Výprava vsi (`TradeExpedition.id`). */
  expeditionId: number;
  /** Dnešní herní den – ves se nejdřív dopočítá do dneška, výprava se otočí ráno zítřka. */
  today: number;
  landscape: Landscape;
}

/**
 * Hráč otočí výpravu vsi domů: záměr do stavu vsi (`turnMarketTripHome` – nový den návratu
 * a `market-turn` v odchozí schránce) a hned pošta (`deliverVillageMailSafely`) – vezme příjezd ze
 * schránky hostitele, domů zapíše výsledek `turned` na den návratu a otočí nohy v registru cest.
 * Odmítnutí s důvodem (`TURN_*`).
 */
export async function turnTripHome(
  deps: VillageMailDeps,
  input: TurnTripHomeInput,
): Promise<{ ok: true; returnDay: number } | { ok: false; reason: string }> {
  let returnDay = 0;
  const result = await updateLivingVillage(
    deps.villages,
    input.villageId,
    input.today,
    input.landscape,
    (state) => {
      const turned = turnMarketTripHome(state, input.today, input.expeditionId);
      if (!turned.ok) return turned;
      returnDay = turned.returnDay;
      return { ok: true, state: turned.state };
    },
  );
  if (!result.ok) return result;
  await deliverVillageMailSafely(deps, input.villageId);
  return { ok: true, returnDay };
}

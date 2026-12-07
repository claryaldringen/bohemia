import type { Landscape } from '../domain/landscape';
import { TURN_NOT_TRIP, turnExpeditionHome } from '../domain/village';
import type { DialogRepository } from './dialogs';
import { turnShipment, type ShipmentRepository } from './shipments';
import { updateLivingVillage } from './update-village';
import type { VassalageRepository } from './vassalages';
import { deliverVillageMailSafely, type VillageMailDeps } from './village-mail';

// Návrat výpravy na rozkaz – tlačítko Domů v panelu karavany (trade.md – Jak je postavené, Návrat
// výpravy; Martin 6. 12. 2026: „U výpravy tvé vsi bude navíc tlačítko Domů.“ – „Ano“): výprava na trh,
// která jde ven, se otočí a vrátí se stejnou cestou se vším, co nese – nic neprodá ani nekoupí.
// Martin 7. 12. 2026 („Ano, mají“): i kovář, partner a zásilka dávek pánovi.

/**
 * Závislosti: pošta vsí, pro zásilku dávek zásilky (`ShipmentRepository`), dialogy a vazalství
 * (neplnění). Bez zásilek (testy jádra) se zásilka otočit nedá.
 */
export type TurnTripHomeDeps = VillageMailDeps & {
  shipments?: Pick<ShipmentRepository, 'byId' | 'settle'>;
  now?: () => Date;
  dialogs?: Pick<DialogRepository, 'byId'>;
  vassalages?: Pick<VassalageRepository, 'addBreach'>;
};

export interface TurnTripHomeInput {
  villageId: string;
  /** Výprava vsi (`TradeExpedition.id`). */
  expeditionId: number;
  /** Dnešní herní den – ves se nejdřív dopočítá do dneška, výprava se otočí ráno zítřka. */
  today: number;
  landscape: Landscape;
}

/**
 * Hráč otočí výpravu vsi domů: záměr do stavu vsi (`turnExpeditionHome`). Výprava na trh (i kovář
 * a partner) – nový den návratu a `market-turn` v odchozí schránce, hned pošta
 * (`deliverVillageMailSafely`) – vezme příjezd ze schránky hostitele, domů zapíše výsledek `turned`
 * na den návratu, ves, která o kováře či partnera žádala, dostane zprávu (`trip-turned`) a nohy
 * v registru cest se otočí. Zásilka dávek pánovi (`turnShipment`) – příchod do cíle se zruší, domů
 * se vrátí zpáteční událostí v den návratu; dávka pánovi nedorazí – jako by ji vazal neposlal:
 * neplnění (`addBreach` – vassalage.md, Neplnění; jako odpověď na Odvody s méně, než bylo
 * domluveno). Odmítnutí s důvodem (`TURN_*`).
 */
export async function turnTripHome(
  deps: TurnTripHomeDeps,
  input: TurnTripHomeInput,
): Promise<{ ok: true; returnDay: number } | { ok: false; reason: string }> {
  let returnDay = 0;
  // zásilka otočená v úpravě vsi (`updateLivingVillage` ji může zopakovat – platí poslední)
  const turned: { shipment?: { id: string; turnedDay: number } } = {};
  const result = await updateLivingVillage(
    deps.villages,
    input.villageId,
    input.today,
    input.landscape,
    (state) => {
      const found = state.trade?.expeditions.find((e) => e.id === input.expeditionId);
      if (found?.kind === 'shipment' && !deps.shipments) {
        return { ok: false, reason: TURN_NOT_TRIP };
      }
      const done = turnExpeditionHome(state, input.today, input.expeditionId);
      if (!done.ok) return done;
      returnDay = done.returnDay;
      delete turned.shipment;
      if (done.shipmentId !== undefined && done.turnedDay !== undefined) {
        turned.shipment = { id: done.shipmentId, turnedDay: done.turnedDay };
      }
      return { ok: true, state: done.state };
    },
  );
  if (!result.ok) return result;
  if (turned.shipment) await turnLevy(deps, turned.shipment, returnDay, input.today);
  else await deliverVillageMailSafely(deps, input.villageId);
  return { ok: true, returnDay };
}

/**
 * Zásilka dávek otočená domů: zrušit příchod a vrátit zboží (`turnShipment`), pak neplnění
 * vazalství, ke kterému dávka patří (klíč odeslání `levy:<dialog>:<ves>` – dialog Odvody nese
 * vazalství). Zásilka, kterou cíl už použil, se neplnění netýká.
 */
async function turnLevy(
  deps: TurnTripHomeDeps,
  shipment: { id: string; turnedDay: number },
  returnDay: number,
  today: number,
): Promise<void> {
  const { shipments, now } = deps;
  if (!shipments || !now) return;
  const record = await shipments.byId(shipment.id);
  if (!record) return;
  const back = await turnShipment({ ...deps, shipments, now }, record, {
    turnedDay: shipment.turnedDay,
    returnDay,
  });
  if (!back || record.purpose !== 'levy') return;
  const dialogId = record.refId.split(':')[1];
  const dialog = dialogId ? await deps.dialogs?.byId(dialogId) : null;
  if (dialog?.kind === 'levy') await deps.vassalages?.addBreach(dialog.refId, 'levy', today);
}

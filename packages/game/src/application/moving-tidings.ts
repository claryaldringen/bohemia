import { tidingsToCarry } from '../domain/village/core/tidings';
import { resolveTidings, type TidingFact } from '../domain/world/tidings';
import type { SettlementRepository } from './settlements';
import type { VillageRecord } from './villages';

/**
 * Zprávy, které nese vojvoda nebo povýšený s rodinou, když se stěhuje do jiné vsi rodu (news.md –
 * Pravidla 2: stěhování; plán zpráv – Úloha 7; `lord-arrives`, `noble-arrives`): co ves `from` zná
 * v den odchodu `day` (`tidingsToCarry`), mor odesílatele o sobě se jménem a vzdálenost zpráv
 * o moru od cílové vsi `to` (`resolveTidings`; sídlo mimo mapu světa – bez vzdálenosti). Ves mimo
 * zprávy (bez `tidings` – testy, kalibrace) nic – příjezd je jako před změnou.
 */
export async function movingTidings(
  deps: { settlements: Pick<SettlementRepository, 'find'> },
  from: Pick<VillageRecord, 'id' | 'settlementId' | 'name' | 'state'>,
  to: Pick<VillageRecord, 'id' | 'settlementId'>,
  day: number,
): Promise<{ tidings?: TidingFact[] }> {
  if (from.state.tidings === undefined) return {};
  const cellOf = async (settlementId: string): Promise<{ x: number; y: number } | null> =>
    (await deps.settlements.find(settlementId))?.worldCell ?? null;
  const tidings = resolveTidings(
    tidingsToCarry(from.state, day),
    { villageId: from.id, name: from.name, cell: await cellOf(from.settlementId) },
    { villageId: to.id, cell: await cellOf(to.settlementId) },
  );
  return { tidings };
}

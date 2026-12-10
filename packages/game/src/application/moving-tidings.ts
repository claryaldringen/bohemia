import { tidingsToCarry } from '../domain/village/core/tidings';
import { TIDINGS } from '../domain/world';
import { resolveTidings, type TidingFact } from '../domain/world/tidings';
import { withRouteRaids } from './caravan-raids';
import type { CaravanRepository } from './caravans';
import type { SettlementRepository } from './settlements';
import type { VillageRecord } from './villages';

/** Úložiště stop přepadení karavan (`caravan_raid`) – chybí (testy), stěhování nese jen zprávy vsi. */
export type MovingRaids = Partial<Pick<CaravanRepository, 'raids'>>;

/**
 * Zprávy, které nese vojvoda nebo povýšený s rodinou, když se stěhuje do jiné vsi rodu (news.md –
 * Pravidla 2: stěhování; plán zpráv – Úloha 7; `lord-arrives`, `noble-arrives`): co ves `from` zná
 * v den odchodu `day` (`tidingsToCarry`), mor odesílatele o sobě se jménem a vzdálenost zpráv
 * o moru od cílové vsi `to` (`resolveTidings`; sídlo mimo mapu světa – bez vzdálenosti)
 * a přepadení ze stop na mapách cesty platná v den odchodu (news.md – Přepadení karavany, bod 2;
 * `withRouteRaids` – družina jde mezi vsemi bez cesty po mapě, stopy vidí na celé mapě; odříznuté
 * sídlo nebo bez úložiště stop – bez stop). Ves mimo zprávy (bez `tidings` – testy, kalibrace) nic
 * – příjezd je jako před změnou.
 */
export async function movingTidings(
  deps: { settlements: Pick<SettlementRepository, 'find'>; caravans?: MovingRaids },
  from: Pick<VillageRecord, 'id' | 'settlementId' | 'name' | 'state'>,
  to: Pick<VillageRecord, 'id' | 'settlementId'>,
  day: number,
): Promise<{ tidings?: TidingFact[] }> {
  if (from.state.tidings === undefined) return {};
  const cellOf = async (settlementId: string): Promise<{ x: number; y: number } | null> =>
    (await deps.settlements.find(settlementId))?.worldCell ?? null;
  const fromCell = await cellOf(from.settlementId);
  const toCell = await cellOf(to.settlementId);
  const tidings = resolveTidings(
    tidingsToCarry(from.state, day),
    { villageId: from.id, name: from.name, cell: fromCell },
    { villageId: to.id, cell: toCell },
  );
  const raids = deps.caravans?.raids;
  if (!raids || !fromCell || !toCell) return { tidings };
  const traces = await raids.call(deps.caravans, day - TIDINGS.raidDays);
  return { tidings: withRouteRaids(tidings, traces, fromCell, toCell, day) };
}

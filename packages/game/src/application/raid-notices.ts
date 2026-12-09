import type { VillageState } from '../domain/village';
import { SEAT_CELL } from '../domain/village/people/world-grid';
import { tidingKey, type Tiding, type TidingFact } from '../domain/world/tidings';
import type { NoticeRepository } from './notices';
import type { Settlement, SettlementRepository } from './settlements';

// Upozornění o přepadení karavany (news.md – Co hráč vidí; Martin 8. 12. 2026: „Chci upozornění -
// to že někdo přepadl karavanu je důležitá věc, která se musí řešit“): trvalé v Upozorněních
// hráče, jednou za přepadení na hráče (`ref`), z vsi, která o něm uslyšela první. Píše ho dopočet
// vsi (`updateVillage`) – web i worker, takže čeká i na hráče, který nebyl ve hře.

/** Port: komu ves patří a kam upozornění zapsat (úložiště vsí – `VillageRepository.raidNotices`). */
export interface RaidNotices {
  settlements: Pick<SettlementRepository, 'find'>;
  notices: Pick<NoticeRepository, 'post'>;
}

type RaidTiding = Tiding & { fact: Extract<TidingFact, { kind: 'raid' }> };

/** Přepadení, o kterých ves ve stavu `after` ví a ve stavu `before` ještě nevěděla. */
export function newlyHeardRaids(
  before: Pick<VillageState, 'tidings'>,
  after: Pick<VillageState, 'tidings'>,
): RaidTiding[] {
  const known = new Set((before.tidings ?? []).map((t) => tidingKey(t.fact)));
  return (after.tidings ?? []).filter(
    (t): t is RaidTiding => t.fact.kind === 'raid' && !known.has(tidingKey(t.fact)),
  );
}

/** Políčko sídla ve světě – odříznuté sídlo v místní mřížce ho nemá (sídlo bez mřížky je střed). */
function homeCell(settlement: Settlement): { x: number; y: number } | null {
  const cell =
    settlement.worldCell ?? (settlement.isSeat && !settlement.localCell ? SEAT_CELL : null);
  return cell === null ? null : { x: cell.x, y: cell.y };
}

/**
 * Upozornění o přepadeních, o kterých ves `village` při dopočtu (`before` → `after`) poprvé
 * uslyšela: držiteli sídla (`ownerId`) druh `caravan-raid` s payloadem `{ villageId, name, cell,
 * day, home }` (políčko přepadení, den přepadení, políčko vsi – odříznutá ves bez něj), herní den =
 * den, kdy zprávu ves poznala. `ref` podle přepadení – další ves téhož hráče ani opakovaný dopočet
 * (pokus po konfliktu verze) nic nezdvojí.
 */
export async function announceHeardRaids(
  deps: RaidNotices,
  village: { id: string; settlementId: string; name: string },
  before: Pick<VillageState, 'tidings'>,
  after: Pick<VillageState, 'tidings'>,
): Promise<void> {
  const heard = newlyHeardRaids(before, after);
  if (heard.length === 0) return;
  const settlement = await deps.settlements.find(village.settlementId);
  if (settlement === null) return;
  const home = homeCell(settlement);
  for (const { fact, since } of heard) {
    await deps.notices.post({
      playerId: settlement.ownerId,
      kind: 'caravan-raid',
      payload: {
        villageId: village.id,
        name: village.name,
        cell: { x: fact.cell.x, y: fact.cell.y },
        day: fact.day,
        ...(home === null ? {} : { home }),
      },
      gameDay: since,
      ref: `caravan-raid:${fact.cell.x},${fact.cell.y}:${fact.day}`,
    });
  }
}

import type { SettlementRepository, TimeOffsetRepository, WorldClock } from '@bohemia/game';
import { playerTodayOf } from './player-today';

export interface OwnerTodayDeps {
  settlements: Pick<SettlementRepository, 'find'>;
  offsets: TimeOffsetRepository;
  now: () => Date;
  /** Hodiny světa při každém použití (`currentWorld`). */
  world: () => WorldClock;
}

/** Den, který nikoho nebrzdí – `min(den volajícího, …)` pak platí den volajícího. */
const NO_LIMIT = Number.MAX_SAFE_INTEGER;

/**
 * `VillageRepository.ownerTodayOf`: dnešní herní den držitele sídla – den světa + jeho posun času
 * (`playerTodayOf`, tentýž výpočet jako dnešek hráče ve workeru i na webu). Dvojice vsí na mapě se
 * dopočítá nejvýš do dne druhého pána, aby jeho ves nepředběhla jeho čas. Svět neběží nebo sídlo
 * neexistuje – nic neomezuje (platí den volajícího).
 */
export function ownerTodayOf(deps: OwnerTodayDeps): (settlementId: string) => Promise<number> {
  return async (settlementId) => {
    const found = await deps.settlements.find(settlementId);
    // chybějící sídlo (smazané za běhu) není stav světa – stejné bezpečné „nic neomezuje“, ale jiný důvod
    if (!found) return NO_LIMIT;
    const today = await playerTodayOf(
      deps.offsets,
      found.ownerId,
      deps.now().getTime(),
      deps.world(),
    );
    return today.ok ? today.day : NO_LIMIT;
  };
}

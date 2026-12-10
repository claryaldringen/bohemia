import type { VillageState } from '@bohemia/game';

/**
 * Postup plotu dvora dvorce `dwellingId` 0–1 ze stavby `manor-fence` (trade.md – Dvůr od prvního
 * dne): hotová práce ku ceně. Bez stavby je plot hotový – údaj chybí.
 */
export function manorFenceProgress(
  state: Pick<VillageState, 'constructions'>,
  dwellingId: number,
): number | undefined {
  const build = state.constructions.find(
    (c) => c.kind === 'manor-fence' && c.dwellingId === dwellingId,
  );
  if (!build) return undefined;
  return build.cost > 0 ? Math.min(1, Math.max(0, build.done / build.cost)) : 1;
}

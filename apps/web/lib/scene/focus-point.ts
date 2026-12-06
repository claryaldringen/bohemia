import type { SceneVillage } from '../village-view';
import type { DraftSelection } from './draft-pick';
import { targetOutline } from './selection-highlight';
import type { VillageTarget } from './village-picking';

type Pos = { x: number; z: number };

/** Odkud scéna ví, kde je cíl: ves (stavby) a kde právě jsou postavy, spřežení a vozy. */
export interface FocusSources {
  village: SceneVillage | null;
  logPiles: readonly { id: number; corners: readonly (readonly [number, number])[] }[];
  /** Kde je teď postava člověka `id` (vsi `villageId`, chybí – ves scény); není-li ve scéně, null. */
  personAt: (id: number, villageId?: string) => Pos | null;
  /** Kde je teď spřežení nebo vůz; není-li ve scéně, null. */
  draftAt: (draft: DraftSelection) => Pos | null;
}

/**
 * Kam se podívat na cíl vybraný tlačítkem v panelu (web-ui.md – Výběr z panelu): člověk, skupina,
 * spřežení a vůz tam, kde právě jsou (skupina – první člen, jehož postava je ve scéně), obydlí jeho
 * střed, ostatní stavby, pole, cesty a křižovatky střed obdélníku kolem jejich obrysu výběru.
 * Cíl, který ve scéně není, null.
 */
export function targetFocusPoint(target: VillageTarget, sources: FocusSources): Pos | null {
  if (target.kind === 'person') return sources.personAt(target.id, target.villageId);
  if (target.kind === 'people') {
    for (const id of target.ids) {
      const at = sources.personAt(id, target.villageId);
      if (at) return at;
    }
    return null;
  }
  if (target.kind === 'plough-team') {
    return sources.draftAt({ kind: 'team', team: target.team, figure: 'team' });
  }
  if (target.kind === 'cart') {
    return sources.draftAt({ kind: 'cart', cart: target.id, figure: 'cart' });
  }
  const village = sources.village;
  if (!village) return null;
  if (target.kind === 'dwelling') {
    const dwelling = village.dwellings.find((d) => d.id === target.id);
    return dwelling ? { x: dwelling.position.x, z: dwelling.position.z } : null;
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const line of targetOutline(village, target, sources.logPiles)) {
    for (const [x, z] of line) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
  }
  return minX <= maxX ? { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 } : null;
}

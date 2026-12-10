// Stavba přeseknutého mostu znovu (groups.md – Rozhodnutí Martina, řádek 38: „jinak ho nechá padnout
// a postaví znovu“; Rozhodnutí plánu 10 – návrh Clauda; bridges.md – Zničení ve válce): zapnutý
// správce postaví dřevěný most, který přesekal útočník, znovu na témže místě jako každou svou stavbu
// – cena předem a kontrola místa jako u hráče (`startStewardBuild`), až ves není na útěku, a jednou
// za most (`Bridge.rebuilt`). Most stržený povodní nebo hráčem ne.

import { bridgeFootprint, bridgeFootprintsOf } from '../bridges/bridge-footprint';
import { bridgeClickOf } from '../placement/placement-bridge';
import { polygonsOverlap } from '../placement/polygon';
import type { VillageState } from '../types';
import { startStewardBuild, type StewardContext } from './steward';

/**
 * Den správce (mutuje stav): první přeseknutý dřevěný most (`gone: 'cut'`, bez `rebuilt`), který
 * jde postavit, začne stavět znovu na témže místě – `startStewardBuild` s `BridgeIntent`, jehož
 * `bridgeSpanAt` dá tytéž konce (`bridgeClickOf`); starý most dostane `rebuilt`. Stojí-li na jeho
 * místě nebo staví-li se tam jiný most, není co stavět – jen `rebuilt`. Neprojde-li cena předem
 * nebo místo, `rebuilt` se nezapíše a správce to zkusí znovu za `STEWARD.everyDays`. Ves na útěku
 * (`refuge`) nestaví. Nejvýš jedna stavba za den.
 */
export function bridgeRebuildStep(
  state: VillageState,
  ctx: Pick<StewardContext, 'day' | 'landscape' | 'obstacles'>,
): void {
  if (state.refuge) return;
  for (const bridge of state.bridges ?? []) {
    if (bridge.gone !== 'cut' || bridge.kind !== 'wood' || bridge.rebuilt) continue;
    const land = bridgeFootprint(bridge.ends);
    if (bridgeFootprintsOf(state).some((shape) => polygonsOverlap(land, shape))) {
      bridge.rebuilt = true;
      continue;
    }
    const click = bridgeClickOf(ctx.landscape, bridge.ends);
    if (!click) continue;
    const id = bridge.id;
    if (!startStewardBuild(state, ctx, { kind: 'bridge', bridge: 'wood', ...click }).ok) continue;
    // stavba nahradila obsah stavu – starý most hledat znovu
    const old = state.bridges?.find((b) => b.id === id);
    if (old) old.rebuilt = true;
    return;
  }
}

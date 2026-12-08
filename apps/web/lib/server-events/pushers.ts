import 'server-only';
import { expeditionViewsForPlayer, expeditionVisitorsOnVillage } from '@/lib/journey';
import { warSceneForPlayer } from '@/lib/war-scene';
import type { Computers } from './hub';
import { createJourneyComputers } from './push-journeys';
import { createWarComputers } from './push-war';

// Počítadla stavu pro události ze serveru (docs/code/server-events.md – Rozbočovač): stav počítají
// tytéž funkce jako routes (`lib/journey.ts`, `lib/war-scene.ts`). Výpravy jsou v `push-journeys.ts`,
// válka ve scéně v `push-war.ts`.

/** Počítadla rozbočovače procesu webu. */
export function serverComputers(): Computers {
  return {
    ...createJourneyComputers({
      views: expeditionViewsForPlayer,
      visitors: expeditionVisitorsOnVillage,
    }),
    ...createWarComputers({ home: warSceneForPlayer }),
  };
}

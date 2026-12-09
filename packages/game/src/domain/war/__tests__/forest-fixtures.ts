import { expect } from 'vitest';
import { SURFACE_CODES } from '../../landscape';
import type { NewVillageEvent } from '../../village/core/inbox';
import { kin, village } from '../../village/__tests__/kin-fixtures';
import type { CampaignMap, CampaignWorld } from '../campaign-types';
import { newJourney, stepJourney } from '../journey';
import type { JourneyCommand, JourneyIntent, JourneyState } from '../journey-types';
import { MarchGridMemo, type Pos } from '../march-grid';
import { msOfTick } from '../ticks';
import { LAUNCH, SUMMER, flat, world as clock } from './campaign-fixtures';

// Hustý les jako budova (plán 2026-12-08-captives-forest-herds – Úloha 10): rovná louka domovské
// mapy s hustým lesem západně od vsi a výprava, která do něj vejde.

/** Domov výpravy – ves Lhota uprostřed mapy (0, 0). */
export const WOODS_HOME = {
  villageId: 'lhota',
  name: 'Lhota',
  cell: { x: 0, y: 0 },
  pos: { x: 5, z: 5 },
};

/** Klik do hustého lesa (les: buňky krajiny x 40–55, y 60–67 – svět x −360 až −120, z −60 až 60). */
export const WOODS_CLICK: Pos = { x: -240, z: 0 };

/** Louka s hustým lesem západně od vsi (bez vrstvy překážek – celý vnitřek lesa je hustý). */
export function woodsMap(): CampaignMap {
  const landscape = flat();
  for (let y = 60; y < 68; y++) {
    for (let x = 40; x < 56; x++) landscape.surface[y * landscape.size + x] = SURFACE_CODES.forest;
  }
  return { landscape, obstacles: null, villageIds: [] };
}

const WOODS = woodsMap();
const VILLAGES = {
  lhota: village([1, 2, 3].map((id) => kin({ id, age: 30, sex: 'male' }, SUMMER))),
  brod: village([2, 3].map((id) => kin({ id, age: 30, sex: 'female' }, SUMMER))),
};

/**
 * Svět s mapou `map()` (výchozí les), vsí Lhota (domov) a Brod (odkud jsou zajatci) a mřížkami
 * napříč voláními jako worker.
 */
export function woodsWorld(map: () => CampaignMap = () => WOODS): CampaignWorld {
  return {
    clock,
    landscapeOf: () => map(),
    villageAt: (id) => (id === 'lhota' || id === 'brod' ? VILLAGES[id] : null),
    villageGone: (id) => id !== 'lhota' && id !== 'brod',
    grids: new MarchGridMemo(),
  };
}

/** Výprava j1 s `n` muži Lhoty (1 je vojvoda) doma, každý nese `foodKg` jídla. */
export function woodsJourney(n = 3, foodKg = 15): JourneyState {
  return newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: WOODS_HOME,
      recruits: Array.from({ length: n }, (_, i) => ({
        ref: { villageId: 'lhota', personId: i + 1 },
        lord: i === 0,
        strength: 1,
        fight: 50,
        bornDay: SUMMER - 30 * 365,
        foodKg,
      })),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
}

export const woodsIntent = (tick: number, seq: number, body: JourneyCommand): JourneyIntent => ({
  tick,
  seq,
  byPlayer: 'p1',
  body,
});

/** Příkaz Vejít do lesa pod kliknutím `pos` (bez výběru – všichni). */
export const enterWoods = (pos: Pos = WOODS_CLICK): JourneyCommand => ({
  kind: 'enter',
  target: { kind: 'forest', cell: { ...WOODS_HOME.cell }, pos },
});

/** Po taktu, dokud platí `going` (nejvýš `max`); vrátí stav a události vsí. */
export function runWoods(
  state: JourneyState,
  intents: readonly JourneyIntent[],
  world: CampaignWorld,
  going: (s: JourneyState) => boolean,
  max = 4000,
): { state: JourneyState; events: NewVillageEvent[] } {
  let current = state;
  const events: NewVillageEvent[] = [];
  for (let i = 0; i < max && going(current); i++) {
    const step = stepJourney(current, current.tick + 1, intents, world);
    expect(step.waiting).toBeNull();
    events.push(...step.villageEvents);
    current = step.state;
  }
  return { state: current, events };
}

/** Všichni lidé výpravy vešli do lesa (`n` mužů); vrátí stav a svět. */
export function hiddenJourney(n = 3): { state: JourneyState; world: CampaignWorld } {
  const world = woodsWorld();
  const enter = woodsIntent(LAUNCH + 1, 1, enterWoods());
  const { state } = runWoods(woodsJourney(n), [enter], world, (s) =>
    s.groups.some((g) => g.inside === undefined),
  );
  return { state, world };
}

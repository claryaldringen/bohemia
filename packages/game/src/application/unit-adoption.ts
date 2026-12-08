import type { WorldClock } from '../domain/calendar';
import {
  msOfTick,
  newJourney,
  upgradeJourney,
  type AdoptBody,
  type JourneyState,
  type UnitAdoption,
} from '../domain/war';
import type { JourneyRepository } from './journeys';
import type { MessengerDeps } from './messengers';
import { journeyPlaceOf } from './summons-muster';

// Předání jednotek výpravě jiného hráče (plán 2026-12-08-captives-forest-herds – Úloha 2; groups.md –
// Zajetí, les a dobytek – rozhodnutí plánu 3): schránka bodu výpravy nese předání (`adoptions`),
// doručení je zařadí výpravě hráče, který lidi dostává, záměrem `adopt` – nemá-li hráč výpravu,
// založí mu novou jen s předanými lidmi. Volá se s doručením konce boje (`deliverFightOutbox`), před
// smazáním schránky; pád mezi tím doručí totéž znovu – stejné `adoptId` se nezdvojí.

/** Porty doručení předání (`FightDeliveryDeps.adoption`). */
export interface UnitAdoptionDeps {
  journeys: Pick<
    JourneyRepository,
    'activeIn' | 'checkpoint' | 'intentsAfter' | 'addIntent' | 'create'
  >;
  world: WorldClock;
  /**
   * Nová výprava hráče `playerId` s domovem ve vsi `villageId` jen s předáním `adopt` od taktu
   * `tick` (`newJourney` s `adopt`); null – rod zanikl nebo ves nemá místo na mapě světa.
   */
  journeyStart(
    playerId: string,
    villageId: string,
    adopt: AdoptBody,
    tick: number,
  ): Promise<JourneyState | null>;
}

/** Kolikrát se zkusí předání zapsat, když se výprava hráče mezitím změnila (konec, souběh). */
const TRIES = 3;

/**
 * Předání v pořadí pole: běží-li výprava hráče ve vsi (`activeIn`), záměr `adopt` v taktu
 * `max(tick, bod + 1)` za jejího hráče; jinak nová výprava (`journeyStart`). Předání, které výprava
 * už přijala (`JourneyState.adopted`) nebo má v záměrech, se nezapíše znovu. Výprava, která mezitím
 * skončila, a souběžné založení výpravy hráče (jedna běžící na hráče) – zkusí se znovu; po `TRIES`
 * pokusech chyba – schránka zůstane a doručí se v dalším kole. Rod zanikl – předání se zahodí.
 */
export async function deliverAdoptions(
  deps: UnitAdoptionDeps,
  adoptions: readonly UnitAdoption[],
): Promise<void> {
  for (const adoption of adoptions) await deliverAdoption(deps, adoption);
}

async function deliverAdoption(deps: UnitAdoptionDeps, a: UnitAdoption): Promise<void> {
  let failure: unknown = null;
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const runningId = await deps.journeys.activeIn(a.playerId, a.villageId);
    if (runningId !== null) {
      if (await queueAdoption(deps.journeys, runningId, a)) return;
      continue;
    }
    const state = await deps.journeyStart(a.playerId, a.villageId, a.body, a.tick);
    if (state === null) return;
    try {
      await deps.journeys.create(state, new Date(msOfTick(state.tick, deps.world)));
      return;
    } catch (error) {
      // souběh – výpravu hráče mezitím založil jiný zápis; předání půjde do ní
      failure = error;
    }
  }
  throw failure ?? new Error(`předání ${a.body.adoptId} se nezapsalo`);
}

/** Záměr `adopt` výpravě `journeyId` – zapsaný (i dřív) true; výprava skončila či bod se posunul false. */
async function queueAdoption(
  journeys: UnitAdoptionDeps['journeys'],
  journeyId: string,
  a: UnitAdoption,
): Promise<boolean> {
  const point = await journeys.checkpoint(journeyId);
  if (!point) return false;
  const state = upgradeJourney(point.state);
  if (state.adopted?.includes(a.body.adoptId) === true) return true;
  const earlier = await journeys.intentsAfter(journeyId, a.tick - 1);
  if (earlier.some((i) => i.body.kind === 'adopt' && i.body.adoptId === a.body.adoptId)) {
    return true;
  }
  if (state.phase === 'done') return false;
  const queued = await journeys.addIntent(journeyId, {
    tick: Math.max(a.tick, state.tick + 1),
    byPlayer: a.playerId,
    body: a.body,
  });
  return queued !== null;
}

/**
 * Port `journeyStart` z dvorce vsi (`journeyPlaceOf`) a rodu hráče: nová výprava s předáním.
 */
export function adoptionJourneyStart(deps: MessengerDeps): UnitAdoptionDeps['journeyStart'] {
  return async (playerId, villageId, adopt, tick) => {
    const house = await deps.houses.activeOf(playerId);
    const record = await deps.villages.find(villageId);
    const home = record ? await journeyPlaceOf(deps, record) : null;
    if (!house || !home) return null;
    return newJourney(
      {
        id: deps.newId(),
        seed: deps.seeds.nextSeed(),
        playerId,
        houseId: house.id,
        home,
        startMs: msOfTick(tick, deps.world),
        recruits: [],
        adopt,
      },
      deps.world,
    );
  };
}

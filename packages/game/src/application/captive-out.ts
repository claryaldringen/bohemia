import { realTimeOfMilliDay, type WorldClock } from '../domain/calendar';
import { tickOfMs, upgradeJourney, type CaptiveOutWhy } from '../domain/war';
import type { JourneyRepository } from './journeys';

// Zajatec z výpravy věznitele pryč (plán 2026-12-08-captives-forest-herds – oprava Úlohy 8): výprava
// stav vsí nečte, o zajatci, který zemřel ve své vsi, se dozví záměrem `captive-out` – zapíše ho
// pošta (`deliverVillageMail`) pod jménem hráče výpravy, jako doručení záměrů z bojů
// (`queueFightCommand`).

/** Opakování zápisu záměru při souběhu s workerem (bod se mezitím posunul) – jako `queueFightCommand`. */
const TRIES = 3;

export interface CaptiveOutDeps {
  journeys: Pick<JourneyRepository, 'checkpoint' | 'addIntent'>;
  world: WorldClock;
}

/**
 * Záměr `captive-out` do výpravy `journeyId` – v taktu rána dne `day`, nejdřív za jejím bodem. Jen
 * když výprava běží a zajatce `prisonerId` vede (podle bodu – utekl, smířil se, zmizel: nic). Vrací
 * true, když záměr zapsal.
 */
export async function queueCaptiveOut(
  deps: CaptiveOutDeps,
  journeyId: string,
  input: { prisonerId: string; why: CaptiveOutWhy; day: number },
): Promise<boolean> {
  const dayTick = tickOfMs(realTimeOfMilliDay(input.day * 1000, deps.world), deps.world);
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const point = await deps.journeys.checkpoint(journeyId);
    if (!point || point.state.phase === 'done') return false;
    const state = upgradeJourney(point.state);
    const held = state.members.some(
      (m) => m.status === 'active' && m.captive?.prisonerId === input.prisonerId,
    );
    if (!held) return false;
    const queued = await deps.journeys.addIntent(journeyId, {
      tick: Math.max(dayTick, state.tick + 1),
      byPlayer: state.playerId,
      body: { kind: 'captive-out', prisonerId: input.prisonerId, why: input.why },
    });
    if (queued) return true;
  }
  return false;
}

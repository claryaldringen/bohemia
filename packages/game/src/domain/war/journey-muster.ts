import type { WorldClock } from '../calendar';
import type { TickOut } from './campaign-tick';
import { newJourney, type NewJourney } from './journey';
import { musterParty } from './journey-parties';
import type { JourneyCommand, JourneyState } from './journey-types';

// Svolaní muži (groups.md – body 12, 12d a 12e; plán 2026-12-06-groups – Úloha B8): vazal, který
// muže vede sám, a NPC vojvoda se svými muži jdou do vsi srazu jako nová skupina výpravy – hráč-vazal
// ve své výpravě, NPC vojvoda ve výpravě pána, který mu dává rozkazy. Běží-li výprava, přijdou do ní
// příkazem `muster` (`musterParty`); jinak vznikne nová výprava jen s nimi.

/**
 * Nová výprava jen se svolanými muži: domov `home` (ves pána u NPC vojvody, jinak ves vazala), lidé
 * podle příkazu `muster` (`musterParty`) – jiná skupina ani hlouček v ní není.
 */
export function newMusterJourney(
  input: Omit<NewJourney, 'recruits' | 'order' | 'hunt' | 'carts' | 'localGrid'>,
  command: Extract<JourneyCommand, { kind: 'muster' }>,
  clock: WorldClock,
): JourneyState {
  const state = newJourney({ ...input, recruits: [] }, clock);
  // `newJourney` bez lidí založí prázdnou skupinu 0 – svolaní muži dostanou vlastní
  state.parties = [];
  state.groups = [];
  const out: TickOut = { events: [], notices: [] };
  musterParty(state, command, out);
  return state;
}

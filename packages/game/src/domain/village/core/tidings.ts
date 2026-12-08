// Zprávy ve vsi (docs/design/news.md – Pravidla; plán zpráv 2026-12-08 – Úloha 1) – stav
// `VillageState.tidings`, příjem a kronika. Ves se zprávu dozví jen událostí schránky `tidings`
// na den příchodu nositele – dopočet po kouscích dává totéž. Sloučení a zastarání jsou čisté
// funkce světa (`world/tidings.ts`).

import {
  carriedTidings,
  mergeTidings,
  type TidingFact,
  type TidingSource,
} from '../../world/tidings';
import { DISCOVERIES } from '../../world/rules-discoveries';
import type { VillageState } from '../types';
import { knowsDiscovery } from './discoveries';

/**
 * Ves v den `day` slyší zprávy `heard` od `source` (mutuje stav – volá se na kopii): sloučí je se
 * známými (`mergeTidings`) a zapíše do kroniky novinku, kterou ještě neznala (ani z roku mapy),
 * a nové přepadení karavany – novinky v pořadí `DISCOVERIES`, pak přepadení. Zpráva o moru do
 * kroniky nejde (jako dosud – plague-news). Ves se zprávami je drží i prázdné (plán zpráv –
 * Úloha 3).
 */
export function hearTidings(
  state: VillageState,
  heard: readonly TidingFact[],
  day: number,
  source: TidingSource,
): void {
  if (heard.length === 0) return;
  const { next, learned } = mergeTidings(state.tidings, heard, day);
  // znalost novinky před zprávou – `state.tidings` je ještě původní
  const discoveries = learned
    .filter((f): f is Extract<TidingFact, { kind: 'discovery' }> => f.kind === 'discovery')
    .filter((f) => !knowsDiscovery(state, f.discovery, day))
    .sort((a, b) => DISCOVERIES.indexOf(a.discovery) - DISCOVERIES.indexOf(b.discovery));
  const raids = learned.filter((f) => f.kind === 'raid');
  for (const fact of [...discoveries, ...raids]) {
    state.chronicle.push({ day, kind: 'tiding', fact, source });
  }
  // ves ve světě drží zprávy i prázdné – bez nich by znala novinky od prostředního roku
  // (`knowsFromTidingsOnly`); ves bez zpráv, které všechny zastaraly, zůstane bez nich
  if (next.length > 0 || state.tidings !== undefined) state.tidings = next;
}

/**
 * Zprávy, které nositel (kupci, výprava, posel…) od vsi v den odchodu `day` dostane (news.md –
 * Pravidla): známé do toho dne, nezastaralé, bez vzdálenosti (`carriedTidings`).
 */
export function tidingsToCarry(state: Pick<VillageState, 'tidings'>, day: number): TidingFact[] {
  return carriedTidings(state.tidings, day);
}

// Konce cesty pro kroniku (roads.md – kronika; Martin 14. 11. 2026: „Podél cesty mezi dvorcem
// a kovárnou byly vysazeny jabloně.“). Co leží na koncích cesty hráče (`roadChainEnds` – jako panel
// cesty), se uloží do zápisu, ať popis sedí i po pozdější přestavbě sítě. Jen čtení stavu. (Roky
// chůze u vzniklé cesty – do 5. 12. 2026, cesty dnes vznikají se stavbami.)

import type { ChronicleLandmark, ChronicleRoadEnd, VillageState } from '../types';
import { roadChain } from './road-chains';
import { chainEnds, roadChainEnds, type RoadEnd, type RoadEndsNetwork } from './road-ends';
import { roadEndLandmarks } from './road-landmarks';

function placeParts(place: string): { prefix: string; id: number } {
  const [prefix = '', rest] = place.split(':');
  return { prefix, id: Number(rest) };
}

/** Místo na konci cesty pro kroniku: obydlí (druh, dílna), jinak předpona klíče trasy. */
function placeNote(state: VillageState, place: string): ChronicleRoadEnd {
  const { prefix, id } = placeParts(place);
  if (prefix === 'd' || prefix === 'dwelling' || prefix === 'site') {
    const dwelling = state.dwellings.find((d) => d.id === id);
    if (dwelling) {
      return {
        kind: 'dwelling',
        type: dwelling.type,
        ...(dwelling.workshop ? { craft: dwelling.workshop.craft } : {}),
      };
    }
    // staveniště, které není obydlí, je humno (network-targets – `site:<id humna>`)
    if (prefix === 'site') return { kind: 'place', place: 'threshing-floor' };
  }
  if (prefix === 'sacred') {
    const building = state.sacredBuildings?.find((b) => b.id === id);
    return { kind: 'place', place: building?.kind ?? 'idol' };
  }
  // voda u řeky nese `water:river` (road-anchors – `waterKindAt`), potok jen `water`
  if (prefix === 'water' && place === 'water:river') return { kind: 'place', place };
  return { kind: 'place', place: prefix };
}

/**
 * Konec cesty pro kroniku; konec nikam (porušení pravidla 11) null. Křižovatka s významným místem
 * u ní (`near` – D66, `roadEndLandmarks`).
 */
function endNote(
  state: VillageState,
  end: RoadEnd,
  near: ChronicleLandmark | null,
): ChronicleRoadEnd | null {
  switch (end.kind) {
    case 'place':
      return placeNote(state, end.place);
    case 'junction': {
      const junction = (state.roads?.junctions ?? []).find((j) => j.id === end.id);
      return { kind: 'junction', shape: junction?.shape ?? 'cross', ...(near ? { near } : {}) };
    }
    case 'edge':
      return { kind: 'edge', direction: end.direction };
    case 'road':
      return { kind: 'road' };
    case 'none':
      return null;
  }
}

/** Oba konce cesty pro kroniku; s koncem nikam null. */
function endNotes(
  state: VillageState,
  net: RoadEndsNetwork,
  ends: readonly [RoadEnd, RoadEnd],
): [ChronicleRoadEnd, ChronicleRoadEnd] | null {
  if (ends[0].kind === 'none' || ends[1].kind === 'none') return null;
  const near = roadEndLandmarks(state, net, ends);
  const a = endNote(state, ends[0], near[0]);
  const b = endNote(state, ends[1], near[1]);
  return a && b ? [a, b] : null;
}

/** Konce cesty hráče s úsekem `roadId` pro kroniku; bez úseku nebo s koncem nikam null. */
export function chronicleRoadEnds(
  state: VillageState,
  net: RoadEndsNetwork,
  roadId: number,
): [ChronicleRoadEnd, ChronicleRoadEnd] | null {
  const ends = roadChainEnds(net, roadId);
  return ends ? endNotes(state, net, ends) : null;
}

/**
 * Zarůstající úsek `roadId` pro kroniku (D67; Martin 15. 11. 2026: „Nepoužívaná cesta zarostla. –
 * tohle také neříká nic o tom, která to byla cesta.“): konce cesty hráče, do které patří, ještě
 * před zánikem (`cutDeadRoads` je bere napřed) a id úseků té cesty – zarostla-li jen část.
 * Opuštěný kus (pod stavbou) do cesty hráče nepatří – nese konce cesty z řezu (`Road.formerEnds`).
 */
export function overgrownRoadNote(
  state: VillageState,
  net: RoadEndsNetwork,
  roadId: number,
): { ends?: [ChronicleRoadEnd, ChronicleRoadEnd]; chain: number[]; part?: true } {
  const chain = roadChain(net.roads, roadId);
  if (chain.length === 0) {
    // opuštěný kus pod stavbou – konce cesty, ze které se vyřízl (`Road.formerEnds`)
    const former = net.roads.find((r) => r.id === roadId)?.formerEnds;
    return former ? { chain: [], ends: former, part: true } : { chain: [] };
  }
  const found = chainEnds(net, chain);
  const ends = found ? endNotes(state, net, found) : null;
  return { chain: chain.map((link) => link.road.id), ...(ends ? { ends } : {}) };
}

import type { Landscape, ObstacleLayer } from '../../landscape';
import type { VillageState } from '../types';
import type { VillageEvent } from './inbox';
import { mapPart, withMapPart } from './map-share';
import { advanceVillageSteps } from './simulate';

/** Dvě vsi na jedné mapě: host (drží mapu) a druhá ves. */
export interface MapPair {
  host: VillageState;
  guest: VillageState;
}

/** Schránky obou vsí (události dne se použijí na začátku dne, jako u `advanceVillage`). */
export interface MapInboxes {
  host: readonly VillageEvent[];
  guest: readonly VillageEvent[];
}

/**
 * Dopočet dvou vsí na jedné mapě po dnech (docs/code/village-core.md – Dopočet ve dvojici): každý
 * den nejdřív host (`mapRole: 'host'` – kroky mapy), jeho mapa se přenese na druhou ves, ta se
 * dopočte (`mapRole: 'guest'`) a její mapa se přenese zpátky na hosta. Po dni mají obě vsi stejnou
 * mapu a stejný `lastDay`; co je na mapě sdílené (dozrálé pole), bere ten, kdo je dnes na řadě
 * první – host. Výsledek nezávisí na kouscích dopočtu. Vstup se nemění. Mezikroky (`void`) pouští
 * dál jako `advanceVillageSteps`, po dni dvojice vrací jeho index.
 * RangeError: `lastDay` vsí se liší, chybí `mapShare` nebo role nesedí (host.host, guest bez host).
 */
export function* advanceMapSteps(
  pair: MapPair,
  toDay: number,
  obstacles: ObstacleLayer | null,
  landscape: Landscape | null,
  inboxes: MapInboxes,
): Generator<number | void, MapPair, void> {
  if (pair.host.lastDay !== pair.guest.lastDay) {
    throw new RangeError(
      `Vsi na jedné mapě se dopočítávají společně: host je ve dni ${pair.host.lastDay}, druhá ves ve dni ${pair.guest.lastDay}.`,
    );
  }
  if (pair.host.mapShare?.host !== true || pair.guest.mapShare?.host !== false) {
    throw new RangeError('Dvojice vsí na mapě potřebuje hosta (mapShare.host) a druhou ves.');
  }
  if (toDay < pair.host.lastDay) {
    throw new RangeError(
      `Vsi jsou dopočítané do dne ${pair.host.lastDay}, nelze zpět na ${toDay}.`,
    );
  }
  let { host, guest } = pair;
  for (let day = host.lastDay + 1; day <= toDay; day++) {
    host = yield* runVillage(host, day, obstacles, landscape, inboxes.host, 'host');
    guest = withMapPart(guest, mapPart(host));
    guest = yield* runVillage(guest, day, obstacles, landscape, inboxes.guest, 'guest');
    host = withMapPart(host, mapPart(guest));
    yield day;
  }
  return { host, guest };
}

/** Jeden den jedné vsi; hodnotu „den hotov“ nepouští dál (tu po obou vsích vydá dvojice). */
function* runVillage(
  state: VillageState,
  day: number,
  obstacles: ObstacleLayer | null,
  landscape: Landscape | null,
  inbox: readonly VillageEvent[],
  mapRole: 'host' | 'guest',
): Generator<void, VillageState, void> {
  const steps = advanceVillageSteps(state, day, obstacles, landscape, inbox, { mapRole });
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
    if (step.value === undefined) yield;
  }
}

export function advanceMap(
  pair: MapPair,
  toDay: number,
  obstacles: ObstacleLayer | null,
  landscape: Landscape | null,
  inboxes: MapInboxes,
): MapPair {
  const steps = advanceMapSteps(pair, toDay, obstacles, landscape, inboxes);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

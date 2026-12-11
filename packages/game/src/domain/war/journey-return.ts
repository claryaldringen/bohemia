import type { RaidLoot } from '../village/types';
import { isCaptive } from './journey-homes';
import type {
  ErrandKind,
  JourneyAnimal,
  JourneyGroup,
  JourneyMember,
  JourneyState,
} from './journey-types';

// Co řekne upozornění `journey-returned` (Martin 11. 12. 2026: „upozornění jsou úplně debilní,
// neříkají vůbec nic“): odkud se skupina vrátila, s kolika lidmi, s čím a co se jí stalo. Jádro to
// při návratu ví (nebo si to cestou zapíše do `JourneyState.errands`) – tady se to jen sebere
// do payloadu upozornění. Payload upozornění není stav vsi, determinismus se nemění.

/** Nejvýš tolik záznamů o činech skupin na výpravu (stav zůstane malý). */
export const ERRANDS_KEPT = 12;

/**
 * Zapíše, co skupina `party` na cestě dělá (nájezd na ves, obchod, hlídka, přepadení karavany).
 * Stejný záznam dvakrát nezapisuje.
 */
export function noteErrand(s: JourneyState, party: number, kind: ErrandKind, name?: string): void {
  const list = (s.errands ??= []);
  if (list.some((e) => e.party === party && e.kind === kind && e.name === name)) return;
  list.push({ party, kind, ...(name === undefined || name === '' ? {} : { name }) });
  if (list.length > ERRANDS_KEPT) list.shift();
}

/** Co skupina nese domů (jen plná čísla; prázdné se nepíše). */
export interface ReturnHaul {
  loot: RaidLoot | null;
  /** Kusy dobytka, které hlouček vede (`JourneyAnimal`) – po druzích. */
  animals: readonly JourneyAnimal[];
  /** Zajatci z nájezdů, které hlouček vede (`herd.prisoners`) a lidé odvedení do otroctví. */
  prisoners: number;
  /** Odvedené cizí vozy. */
  carts: number;
}

/** Počet zajatců, které hlouček vede (živí členové zajatci – `isCaptive`). */
export function captivesOf(s: JourneyState, g: JourneyGroup): number {
  return s.members.filter((m) => m.group === g.id && m.status === 'active' && isCaptive(m)).length;
}

/**
 * Payload upozornění `journey-returned` (všechna pole kromě `journeyId` jsou volitelná – starší
 * upozornění je nemají): `sent` kolik lidí hloučku vyšlo, `back` kolik jich došlo (bez zajatců),
 * `fallen` padlí, `wounded` ranění, `captives` kolik zajatců vedou, `days` délka cesty ve dnech,
 * `errands` co dělali (druh a jméno vsi), `loot` kořist a koupené zboží (`RaidLoot`), `animals`
 * kusy dobytka po druzích, `carts` odvedené vozy.
 */
export function returnPayload(
  s: JourneyState,
  g: JourneyGroup,
  living: readonly JourneyMember[],
  leader: JourneyMember,
  haul: ReturnHaul,
  captives: number,
): Record<string, unknown> {
  const own = s.members.filter((m) => m.group === g.id && !isCaptive(m));
  const back = living.filter((m) => !isCaptive(m));
  const fallen = own.filter((m) => m.status === 'fallen').length;
  const wounded = back.filter((m) => m.wounded).length;
  const errands = (s.errands ?? [])
    .filter((e) => e.party === g.party)
    .map((e) => ({ kind: e.kind, ...(e.name === undefined ? {} : { name: e.name }) }));
  const animals: Record<string, number> = {};
  for (const a of haul.animals) animals[a.species] = (animals[a.species] ?? 0) + 1;
  const prisoners = captives + haul.prisoners;
  return {
    journeyId: s.id,
    ...(leader.name === undefined ? {} : { leader: leader.name }),
    ...(leader.female ? { female: true } : {}),
    sent: own.length,
    back: back.length,
    ...(fallen > 0 ? { fallen } : {}),
    ...(wounded > 0 ? { wounded } : {}),
    ...(prisoners > 0 ? { captives: prisoners } : {}),
    ...(s.startDay === undefined ? {} : { days: Math.max(0, s.day - s.startDay) }),
    ...(errands.length > 0 ? { errands } : {}),
    ...(haul.loot === null ? {} : { loot: structuredClone(haul.loot) }),
    ...(Object.keys(animals).length > 0 ? { animals } : {}),
    ...(haul.carts > 0 ? { carts: haul.carts } : {}),
  };
}

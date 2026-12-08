// Novinky ve vsi (docs/design/discoveries.md – Kdo novinku zná) – čisté funkce. Rok, od kterého ves
// novinku zná, nese stav vsi (`VillageState.discoveries`); spočítá ho use-case z políčka mapy
// (`discoveryYearsAt`) – ves sama svět nezná.

import { dateOfDayIndex, dayIndexOf, TOTAL_GAME_DAYS } from '../../calendar';
import type { DiscoveryYears } from '../../world/discoveries';
import { DISCOVERIES, DISCOVERY_YEARS, type Discovery } from '../../world/rules-discoveries';
import type { VillageState } from '../types';

/** Důvod u kurzoru, proč novinka ještě nejde (discoveries.md – Rozhraní; návrh Clauda). */
export const NOT_YET_KNOWN = 'Zatím neznámé';

/** Co o novinkách ví ves – roky z mapy a zprávy (news.md – Objevy z ciziny). */
export type KnownDiscoveries = Pick<VillageState, 'discoveries' | 'tidings'>;

/** Rok, od kterého ves novinku zná; bez údaje prostřední rok vzniku (`DISCOVERY_YEARS`). */
export function discoveryYearOf(known: KnownDiscoveries, discovery: Discovery): number {
  return known.discoveries?.[discovery] ?? DISCOVERY_YEARS[discovery];
}

/** 1. 1. roku `year` jako herní den; roky mimo svět na jeho okraj (0, 1. 1. 1500). */
function firstDayOfYear(year: number): number {
  if (year >= 1500) return TOTAL_GAME_DAYS;
  return dayIndexOf({ year: Math.max(500, year), month: 1, day: 1 });
}

/**
 * Den, od kterého ves novinku zná (news.md – Objevy z ciziny; plán zpráv – Úloha 1): dřívější
 * z 1. 1. roku poznání (`discoveryYearOf`) a dne, kdy se o ní dozvěděla zprávou (`tidings`).
 */
export function discoveryDayOf(known: KnownDiscoveries, discovery: Discovery): number {
  const fromYear = firstDayOfYear(discoveryYearOf(known, discovery));
  const heard = known.tidings?.find(
    (t) => t.fact.kind === 'discovery' && t.fact.discovery === discovery,
  );
  return heard === undefined ? fromYear : Math.min(fromYear, heard.since);
}

/** Zná ves novinku v den `day` (od 1. 1. roku poznání, nebo ode dne zprávy)? */
export function knowsDiscovery(
  known: KnownDiscoveries,
  discovery: Discovery,
  day: number,
): boolean {
  return day >= discoveryDayOf(known, discovery);
}

/** Chybí vsi rok některé novinky – má se zeptat úložiště (`VillageRepository.discoveriesOf`)? */
export function needsDiscoveries(state: KnownDiscoveries): boolean {
  return DISCOVERIES.some((d) => state.discoveries?.[d] === undefined);
}

/**
 * Nová ves (založení) – roky novinek její mapy (`discoveryYearsAt`); null (bez světa) týž stav.
 * Osadníci si znalost odnesou (Martin 4. 12. 2026: „Ano“): ves, která už roky nese (`discoveries`
 * z osadníků), zná u každé novinky dřívější z obou roků.
 */
export function foundedWithDiscoveries(
  state: VillageState,
  years: DiscoveryYears | null,
): VillageState {
  if (years === null) return state;
  const brought = state.discoveries;
  const known: Partial<Record<Discovery, number>> = { ...years };
  for (const d of DISCOVERIES) {
    const own = brought?.[d];
    if (own !== undefined && own < years[d]) known[d] = own;
  }
  return { ...state, discoveries: known };
}

/**
 * Převod při načtení (discoveries.md – Kdo novinku zná, Převod uložených vsí): ves doplní roky
 * novinek, které ještě nemá, z roků své mapy `years`; uložený rok zůstane, je-li dřívější – jednou
 * známou novinku ves neztratí (ani odříznutý nováček po umístění do světa). Ves uložená před
 * novinkami (bez `discoveries`) znala novinku od pevného roku (`DISCOVERY_YEARS`), pokud ho už
 * prožila (rok `lastDay`) – ten rok si ponechá, je-li dřívější. Na kopii; nic nového nebo
 * `years` null (neznámé sídlo, úložiště bez světa) – týž stav.
 */
export function withDiscoveries(state: VillageState, years: DiscoveryYears | null): VillageState {
  if (years === null) return state;
  const stored = state.discoveries;
  const lived = dateOfDayIndex(Math.max(0, state.lastDay)).year;
  const next: Partial<Record<Discovery, number>> = { ...stored };
  let changed = stored === undefined;
  for (const d of DISCOVERIES) {
    let year = years[d];
    if (stored === undefined && DISCOVERY_YEARS[d] <= lived)
      year = Math.min(year, DISCOVERY_YEARS[d]);
    const old = stored?.[d];
    if (old !== undefined && old <= year) continue;
    next[d] = year;
    changed = true;
  }
  return changed ? { ...state, discoveries: next } : state;
}

/**
 * 1. 1. roku, kdy ves novinku pozná (discoveries.md – Rozhraní): zápis do kroniky „Ves poznala …“
 * (mutuje stav). Jen ves s roky novinek – ves bez nich (testy, kalibrace) kroniku nepíše. Novinku,
 * kterou ves zná dřív ze zprávy (`discoveryDayOf` – zápis `tiding` v kronice), znovu nezapíše.
 */
export function discoveriesDay(state: VillageState, day: number): void {
  const known = state.discoveries;
  if (known === undefined) return;
  const date = dateOfDayIndex(day);
  if (date.month !== 1 || date.day !== 1) return;
  for (const discovery of DISCOVERIES) {
    if (known[discovery] === date.year && discoveryDayOf(state, discovery) === day) {
      state.chronicle.push({ day, kind: 'discovery', discovery });
    }
  }
}

// Novinky ve vsi (docs/design/discoveries.md – Kdo novinku zná; news.md – Objevy z ciziny) – čisté
// funkce. Ves ve světě zná novinku jen ze zprávy (`VillageState.tidings` – přinesli ji lidé);
// odříznutý nováček zná novinky od roku ciziny (`VillageState.discoveries` – spočítá je use-case,
// ves sama svět nezná); ves bez obou (testy, kalibrace) od prostředního roku.

import { dateOfDayIndex, dayIndexOf, TOTAL_GAME_DAYS } from '../../calendar';
import type { DiscoveryYears } from '../../world/discoveries';
import {
  DISCOVERIES,
  DISCOVERY_PREREQUISITE,
  DISCOVERY_YEARS,
  type Discovery,
} from '../../world/rules-discoveries';
import { tidingKey, type Tiding } from '../../world/tidings';
import type { VillageState } from '../types';

/** Důvod u kurzoru, proč novinka ještě nejde (discoveries.md – Rozhraní; návrh Clauda). */
export const NOT_YET_KNOWN = 'Zatím neznámé';

/** Co o novinkách ví ves – roky z mapy a zprávy (news.md – Objevy z ciziny). */
export type KnownDiscoveries = Pick<VillageState, 'discoveries' | 'tidings'>;

/**
 * Ves zná novinky jen ze zpráv (news.md – Objevy z ciziny; plán zpráv – Úloha 3): ves ve světě
 * převedená při načtení (`tidingsFromDiscoveries`) nebo založená po změně – má zprávy a nemá roky.
 */
export function knowsFromTidingsOnly(known: KnownDiscoveries): boolean {
  return known.tidings !== undefined && known.discoveries === undefined;
}

/**
 * Rok, od kterého ves novinku zná: rok z `discoveries` (odříznutý nováček), bez údaje prostřední
 * rok vzniku (`DISCOVERY_YEARS`); ves ve světě rok nemá (`knowsFromTidingsOnly`) – null, zná jen
 * ze zprávy.
 */
export function discoveryYearOf(known: KnownDiscoveries, discovery: Discovery): number | null {
  if (knowsFromTidingsOnly(known)) return null;
  return known.discoveries?.[discovery] ?? DISCOVERY_YEARS[discovery];
}

/** 1. 1. roku `year` jako herní den; roky mimo svět na jeho okraj (0, 1. 1. 1500). */
function firstDayOfYear(year: number): number {
  if (year >= 1500) return TOTAL_GAME_DAYS;
  return dayIndexOf({ year: Math.max(500, year), month: 1, day: 1 });
}

/**
 * Den, od kterého ves novinku zná (news.md – Objevy z ciziny; plán zpráv – Úlohy 1 a 3): dřívější
 * z 1. 1. roku poznání (`discoveryYearOf`) a dne, kdy se o ní dozvěděla zprávou (`tidings`). Ves
 * ve světě, ke které zpráva ještě nedošla, ji nezná nikdy (`Infinity`).
 */
export function discoveryDayOf(known: KnownDiscoveries, discovery: Discovery): number {
  const year = discoveryYearOf(known, discovery);
  const fromYear = year === null ? Number.POSITIVE_INFINITY : firstDayOfYear(year);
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

/**
 * Má se ves zeptat úložiště (`VillageRepository.discoveriesOf`)? Každá ještě nepřevedená na zprávy
 * (plán zpráv – Úloha 3) – i odříznutý nováček s roky ciziny, ať pozná, že už stojí ve světě. Ves
 * se zprávami bez roků se neptá.
 */
export function needsDiscoveries(state: KnownDiscoveries): boolean {
  return !knowsFromTidingsOnly(state);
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
  if (years === null || knowsFromTidingsOnly(state)) return state;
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
 * Převod vsi ve světě na zprávy (news.md – Objevy z ciziny, bod 6; plán zpráv – Úloha 3): co ves
 * zná z roků (`discoveryYearOf` – rok mapy, bez údaje prostřední rok), pokud ten rok už prožila
 * (rok `lastDay`), zná dál – zpráva ode dne 1. 1. toho roku, nebo dřívější, kterou už slyšela;
 * předchůdkyni nejpozději od téhož dne (návaznost). Budoucí roky zmizí – novinky přinesou lidé.
 * Klíč `discoveries` pryč, `tidings` aspoň `[]`; bez kroniky. Ves už převedená (zprávy bez roků) –
 * týž objekt. Na kopii.
 */
export function tidingsFromDiscoveries(state: VillageState): VillageState {
  if (knowsFromTidingsOnly(state)) return state;
  const lived = dateOfDayIndex(Math.max(0, state.lastDay)).year;
  const byKey = new Map<string, Tiding>();
  for (const t of state.tidings ?? []) byKey.set(tidingKey(t.fact), t);
  const since = new Map<Discovery, number>();
  for (const d of DISCOVERIES) {
    const year = discoveryYearOf(state, d);
    if (year !== null && year <= lived) since.set(d, firstDayOfYear(year));
  }
  // návaznost: předchůdkyni zná nejpozději od dne pokročilé novinky (řetěz projde odzadu)
  for (const d of [...DISCOVERIES].reverse()) {
    const before = DISCOVERY_PREREQUISITE[d];
    const day = since.get(d);
    if (before === undefined || day === undefined) continue;
    since.set(before, Math.min(since.get(before) ?? day, day));
  }
  for (const [d, day] of since) {
    const fact = { kind: 'discovery' as const, discovery: d };
    const key = tidingKey(fact);
    const heard = byKey.get(key);
    byKey.set(key, { fact, since: heard === undefined ? day : Math.min(heard.since, day) });
  }
  const tidings = [...byKey.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, t]) => t);
  const next: VillageState = { ...state, tidings };
  delete next.discoveries;
  return next;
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

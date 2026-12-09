import type { ChronicleEvent, Person, PersonRef, VillageState } from '../village/types';
import { removePeople } from '../village/people/kinship';
import { setStewardOn } from '../village/steward/steward-state';
import { hostGuests } from '../vassalage/guests';
import { bringPlagueHome } from '../village/disasters/plague-carriers';
import { isVillageClosed, quarantineReturn } from '../village/disasters/village-closed';
import { coinPriceOf } from '../village/trade/market-prices';
import { addGood } from '../village/trade/trade';
import { CAPTIVITY_OPEN_END, markCaptive, settleCaptive } from './raid-apply';

// Konec zajetí (war.md – Vzdaní, zajetí a výkupné): propuštěný zajatec jde domů mapu po mapě
// (příchod domů za 2 × vzdálenost dní), popravený umírá (`line-man-fell`). Tělo schránky
// `captive-returns` jde do obou vsí – každá použije svou stranu; opakování je neškodné.

/** Která strana zajetí událost dostává. */
export type CaptiveRole = 'home' | 'captor';

/** Tělo schránky `captive-returns`. */
export interface CaptiveReturns {
  role: CaptiveRole;
  /** Klíč zajetí (`<tažení>:<osoba>`). */
  prisonerId: string;
  personId: number;
  /**
   * Propuštěný jde z vsi věznitele, kde je mor, a nese ho domů (plán nákaz – Úloha 11; jen strana
   * `home`). Chybí = nenese.
   */
  plague?: true;
}

/**
 * Zajatec se vrací (mutuje stav). Domovská ves: `away` zajetí zmizí (osoba je zase doma), zapnutého
 * správce kvůli zajetí vypne a zapíše návrat do kroniky. Ves věznitele: zajatec i jeho host zmizí.
 * Do zavřené domovské vsi čeká za vsí (`quarantineReturn` – kronika až po karanténě), jinak s morem
 * (`plague`) nakazí svou domácnost.
 */
export function applyCaptiveReturns(
  state: VillageState,
  day: number,
  body: CaptiveReturns,
): ChronicleEvent[] {
  if (body.role === 'captor') {
    releasePrisoner(state, body.prisonerId);
    return [];
  }
  const p = state.people.find((x) => x.id === body.personId);
  if (p?.away?.kind !== 'captive' || p.away.refId !== body.prisonerId) return [];
  delete p.away;
  if (state.steward?.byCaptivity === true) {
    setStewardOn(state, day, false);
    delete state.steward.byCaptivity;
  }
  if (isVillageClosed(state)) {
    quarantineReturn(state, day, [p.id]);
    return [];
  }
  return [
    { day, kind: 'people-back', away: 'captive', people: 1 },
    ...(body.plague ? bringPlagueHome(state, day, [p.id], 'captives') : []),
  ];
}

/**
 * Tělo schránky `captives-taken` (plán 2026-12-08-captives-forest-herds – Úloha 4): lidé vsi `taken`
 * se vzdali lidem výpravy a jsou zajatci jednotky věznitele (ves skupiny `captorVillageId`).
 */
export interface CaptivesTaken {
  captorVillageId: string;
  taken: { prisonerId: string; personId: number }[];
}

/**
 * Lidé vsi jsou v zajetí jednotky věznitele (mutuje stav; groups.md – Zajetí, les a dobytek –
 * rozhodnutí plánu 1): osoba zůstává ve vsi s `away` zajetí s klíčem `prisonerId` – dřívější
 * nepřítomnost (výprava, dřívější zajetí) nahradí; zajatý vojvoda – ves řídí správce
 * (`markCaptive`). Kdo ve vsi není, se přeskočí; opakování je neškodné.
 */
export function applyCaptivesTaken(state: VillageState, day: number, body: CaptivesTaken): void {
  for (const t of body.taken) {
    const p = state.people.find((x) => x.id === t.personId);
    if (!p || (p.away?.kind === 'captive' && p.away.refId === t.prisonerId)) continue;
    if (p.away?.kind === 'captive') delete p.away;
    markCaptive(state, day, p, body.captorVillageId, t.prisonerId);
  }
}

/** Zajatec z vsi věznitele pryč (zapsaný i jako host); neznámý se přeskočí. */
export function releasePrisoner(state: VillageState, prisonerId: string): void {
  const prisoner = state.prisoners?.find((x) => x.id === prisonerId);
  if (!prisoner) return;
  const rest = (state.prisoners ?? []).filter((x) => x.id !== prisonerId);
  if (rest.length === 0) delete state.prisoners;
  else state.prisoners = rest;
  if (state.guests === undefined) return;
  const guests = state.guests.filter(
    (g) =>
      !(
        g.kind === 'captive' &&
        g.ref.villageId === prisoner.ref.villageId &&
        g.ref.personId === prisoner.ref.personId
      ),
  );
  if (guests.length === 0) delete state.guests;
  else state.guests = guests;
}

/**
 * Tělo schránky `captive-housed` (plán 2026-12-08-captives-forest-herds – Úloha 7; groups.md,
 * řádky 40 a 42): zajatec jednotky výpravy `journeyId` vešel do domu `dwellingId` vsi věznitele.
 */
export interface CaptiveHoused {
  prisonerId: string;
  journeyId: string;
  dwellingId: number;
  ref: PersonRef;
  name?: string;
  noble?: true;
  pagan?: true;
  bornDay: number;
  sinceDay: number;
}

/**
 * Zajatec vešel do domu vsi věznitele (mutuje stav): zapíše se do `prisoners` s domem, ve kterém
 * zabírá místo (`dwellingId`), a je hostem `captive` bez data odchodu – jí ze zásob vsi a jeho práce
 * se připočte k práci vsi (`guestLaborToday`; groups.md, řádek 42); ve scéně nechodí (není
 * v `people`). Známý zajatec jen změní dům – opakování je neškodné.
 */
export function applyCaptiveHoused(state: VillageState, day: number, body: CaptiveHoused): void {
  const list = (state.prisoners ??= []);
  const known = list.find((x) => x.id === body.prisonerId);
  if (known) {
    known.dwellingId = body.dwellingId;
    return;
  }
  list.push({
    id: body.prisonerId,
    ref: { ...body.ref },
    ...(body.name === undefined ? {} : { name: body.name }),
    ...(body.noble ? { noble: true as const } : {}),
    sinceDay: body.sinceDay,
    dwellingId: body.dwellingId,
    journeyId: body.journeyId,
    ...(body.pagan ? { pagan: true as const } : {}),
  });
  hostGuests(state, day, [
    {
      ref: { ...body.ref },
      kind: 'captive',
      untilDay: CAPTIVITY_OPEN_END,
      adult: true,
      bornDay: body.bornDay,
    },
  ]);
}

/**
 * Tělo schránky `captive-reconciled` (plán 2026-12-08-captives-forest-herds – Úloha 8; groups.md,
 * řádek 41): zajatec `personId` (klíč zajetí `prisonerId`) se po roce v domě věznitele smířil.
 */
export interface CaptiveReconciled {
  prisonerId: string;
  personId: number;
}

/**
 * Zajatec se smířil – jeho ves ho ztratí (mutuje stav): odejde jako prodaný (`removePeople` – manžel
 * ovdoví, rodiče zůstanou v rodokmenu); muž rodu – nástupnictví jako po smrti (`dynastyDay`), správce
 * zapnutý kvůli zajetí vypne jako při návratu. Jen osoba pryč v tomto zajetí – opakování je neškodné.
 */
export function applyCaptiveReconciled(
  state: VillageState,
  day: number,
  body: CaptiveReconciled,
): void {
  const p = state.people.find((x) => x.id === body.personId);
  if (p?.away?.kind !== 'captive' || p.away.refId !== body.prisonerId) return;
  removePeople(state, new Set([p.id]));
  if (state.steward?.byCaptivity === true) {
    setStewardOn(state, day, false);
    delete state.steward.byCaptivity;
  }
}

/**
 * Tělo schránky `captive-settled` (Úloha 8): smířený zajatec (snímek osoby z výpravy) se usadí ve vsi
 * věznitele v domě `dwellingId`, kde jako zajatec bydlel.
 */
export interface CaptiveSettled {
  prisonerId: string;
  person: Person;
  dwellingId: number;
}

/**
 * Smířený zajatec se usadí ve vsi věznitele (mutuje stav; groups.md, řádek 41): zajatec i host zmizí
 * (`releasePrisoner`) a je z něj vesničan s novým id v domě, kde bydlel (`settleCaptive` – pohan
 * otrok, křesťan svobodný); kronika jako usazení odvedených (`led-settled`). Jen známý zajatec –
 * opakování je neškodné.
 */
export function applyCaptiveSettled(
  state: VillageState,
  day: number,
  body: CaptiveSettled,
): ChronicleEvent[] {
  if (!state.prisoners?.some((x) => x.id === body.prisonerId)) return [];
  releasePrisoner(state, body.prisonerId);
  const p = settleCaptive(state, body.person, body.dwellingId);
  if (p === null) return [];
  return [{ day, kind: 'led-settled', slaves: p.slave ? 1 : 0, free: p.slave ? 0 : 1 }];
}

/**
 * Tělo schránky `captive-sold` (plán 2026-12-08-captives-forest-herds – Úloha 9; groups.md, řádek 41):
 * pohana `prisonerId` věznitel prodal kupcům jako otroka za `coins` mincí.
 */
export interface CaptiveSold {
  prisonerId: string;
  coins: number;
}

/**
 * Kolik mincí ves věznitele dostane za prodaného zajatce (groups.md, řádek 41; Zajetí, les a dobytek –
 * rozhodnutí plánu 9 – „za cenu otroka“): cena otroka na trhu vsi v mincích jako trh (`coinPriceOf`
 * s cenou a hladinou trhu vsi; bez trhu výchozí cena), celé mince dolů.
 */
export function captiveSaleCoins(state: Pick<VillageState, 'market'>): number {
  const market = state.market;
  return Math.floor(coinPriceOf(market?.prices, market?.level ?? 1, 'slaves'));
}

/**
 * Zajatec prodán kupcům (mutuje stav): ves ho přestane vést a živit (`releasePrisoner`) a dostane
 * `coins` mincí. Jednou za prodej – schránka zápis téhož `ref` zahodí.
 */
export function applyCaptiveSold(state: VillageState, day: number, body: CaptiveSold): void {
  releasePrisoner(state, body.prisonerId);
  if (body.coins > 0) addGood(state, 'coins', body.coins, day);
}

import type { ChronicleEvent, PersonRef, VillageState } from '../village/types';
import { setStewardOn } from '../village/steward/steward-state';
import { hostGuests } from '../vassalage/guests';
import { bringPlagueHome } from '../village/disasters/plague-carriers';
import { isVillageClosed, quarantineReturn } from '../village/disasters/village-closed';
import { CAPTIVITY_OPEN_END, markCaptive } from './raid-apply';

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

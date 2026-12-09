import { dayIndexOf } from '../domain/calendar';
import {
  abroadTidings,
  carriedTidings,
  mergeTidings,
  resolveTidings,
  type Tiding,
  type TidingFact,
  type TidingPlace,
} from '../domain/world';
import type { CaravanMapVillage, MerchantCaravan } from './caravans';

// Karavana nese zprávy (docs/design/news.md – Pravidla, Objevy z ciziny, Mor; plán zpráv 2026-12-08 –
// Úlohy 2 a 6): vjede s novinkami ciziny roku vjezdu, na zastávce dá vsi, co zná, a vezme, co ves zná
// do dne zastávky. Krok světa karavan (`stepCaravans`) zprávy předá vsi zápisem `merchants-arrive`.
// O moru ví každá karavana jen sama (news.md – Mor, bod 4): ze zastávek a z vsí, kterými projela
// (`caravanSeesPlague`) – společná paměť kupců skončila.

/**
 * Zprávy na zastávce ve vsi `place` v den `day`: karavana dá vsi, co zná do toho dne
 * (`carriedTidings` před výměnou – vsi její zprávy nevrací; bez zpráv o moru vsi samotné a se
 * vzdáleností vsí s morem od ní – `resolveTidings`), a vezme zprávy, které ves zná do dne zastávky
 * (`since ≤ day` – ves napřed proti kroku karavan nedá, co se dozví až později; mor vsi o sobě
 * dostane ves jako odesílatele; spící ves a ves bez souhrnu platné verze nejsou zastávka). Nová
 * zpráva karavany platí ode dne zastávky. `give` jen to, co by ves podle souhrnu slyšela poprvé
 * nebo novější (`mergeTidings(...).learned` – návrh Clauda): zprávy ze souhrnu ves zná i v den
 * zápisu (novinky nezapomíná, zastarání je dané faktem), jejich opakování by ves nezměnilo a jen by
 * zvětšilo zápis. Bez `place` (testy úlohy 2) se mor vsi o sobě zahodí. Vstup nemění.
 */
export function caravanAtStop(
  c: MerchantCaravan,
  village: Pick<CaravanMapVillage, 'tidings'>,
  day: number,
  place: TidingPlace | null = null,
): { give: TidingFact[]; caravan: MerchantCaravan } {
  const carried = resolveTidings(carriedTidings(c.tidings, day), null, place);
  const give = mergeTidings(village.tidings, carried, day).learned;
  const taken = resolveTidings(carriedTidings(village.tidings, day), place, null);
  const { next } = mergeTidings(c.tidings, taken, day);
  return { give, caravan: { ...c, tidings: next } };
}

/** Vsi, o jejichž moru karavana ví (poslední zpráva o vsi říká „mor je“) – podle pole zpráv. */
const sickByTidings = new WeakMap<readonly Tiding[], ReadonlySet<string>>();

/**
 * Vsi, o jejichž moru karavana `c` ví (news.md – Mor, bod 4) – každá karavana jen ze svých zpráv.
 * Jednou na pole zpráv (karavana dostane nové pole s každou změnou).
 */
export function caravanKnownSick(c: Pick<MerchantCaravan, 'tidings'>): ReadonlySet<string> {
  const tidings = c.tidings;
  if (tidings === undefined || tidings.length === 0) return NO_SICK;
  let known = sickByTidings.get(tidings);
  if (known === undefined) {
    const ids = new Set<string>();
    for (const t of tidings) {
      if (t.fact.kind === 'plague' && t.fact.sick && t.fact.villageId !== '')
        ids.add(t.fact.villageId);
    }
    known = ids.size > 0 ? ids : NO_SICK;
    sickByTidings.set(tidings, known);
  }
  return known;
}

const NO_SICK: ReadonlySet<string> = new Set();

/**
 * Karavana vidí ve vsi `place` v den `day`, zda je v ní mor (`sick` – souhrn vsi; news.md – Mor,
 * bod 4 – i když v ní nezastaví): mor si zapíše (pozorování k dnešku), mor, o kterém věděla
 * a který přešel, taky; o zdravé vsi, o jejímž moru nevěděla, nic. Vstup nemění; beze změny vrátí
 * tutéž karavanu.
 */
export function caravanSeesPlague(
  c: MerchantCaravan,
  place: TidingPlace,
  sick: boolean,
  day: number,
): MerchantCaravan {
  if (!sick && !caravanKnownSick(c).has(place.villageId)) return c;
  const fact: TidingFact = {
    kind: 'plague',
    villageId: place.villageId,
    name: place.name,
    cell: place.cell === null ? null : { ...place.cell },
    seen: day,
    sick,
  };
  return { ...c, tidings: mergeTidings(c.tidings, [fact], day).next };
}

/** Zprávy karavany, která v den `day` vjíždí do světa – novinky ciziny toho roku ode dne vjezdu. */
export function caravanEntryTidings(worldSeed: number, day: number): Tiding[] {
  return mergeTidings(undefined, abroadTidings(worldSeed, day), day).next;
}

/** Rok vjezdu z klíče `caravan:<rok vjezdu>:<i>`; jiný tvar null. */
function entryYear(key: string): number | null {
  const year = Number(key.split(':')[1]);
  return Number.isInteger(year) ? year : null;
}

/**
 * Karavana, která vjela před zprávami (bez `tidings`), dostane novinky ciziny roku vjezdu z klíče
 * (`abroadTidings`) se dnem poznání 1. 1. toho roku – dřív, než udělala první zastávku. Idempotentní
 * (karavana se zprávami, i prázdnými, se nemění); vstup nemění.
 */
export function withCaravanTidings(c: MerchantCaravan, worldSeed: number): MerchantCaravan {
  if (c.tidings !== undefined) return c;
  const year = entryYear(c.key);
  if (year === null) return { ...c, tidings: [] };
  const first = dayIndexOf({ year: Math.min(1499, Math.max(500, year)), month: 1, day: 1 });
  return { ...c, tidings: caravanEntryTidings(worldSeed, first) };
}

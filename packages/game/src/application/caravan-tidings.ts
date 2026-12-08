import { dayIndexOf } from '../domain/calendar';
import {
  abroadTidings,
  carriedTidings,
  mergeTidings,
  type Tiding,
  type TidingFact,
} from '../domain/world';
import type { CaravanMapVillage, MerchantCaravan } from './caravans';

// Karavana nese zprávy (docs/design/news.md – Pravidla, Objevy z ciziny; plán zpráv 2026-12-08 –
// Úloha 2): vjede s novinkami ciziny roku vjezdu, na zastávce dá vsi, co zná, a vezme, co ves zná
// do dne zastávky. Krok světa karavan (`stepCaravans`) zprávy předá vsi zápisem `merchants-arrive`.

/**
 * Zprávy na zastávce ve vsi v den `day`: karavana dá vsi, co zná do toho dne (`carriedTidings` před
 * výměnou – vsi její zprávy nevrací), a vezme zprávy, které ves zná do dne zastávky (`since ≤ day`
 * – ves napřed proti kroku karavan nedá, co se dozví až později; spící ves a ves bez souhrnu
 * platné verze nejsou zastávka). Nová zpráva karavany platí ode dne zastávky. `give` jen to, co by
 * ves podle souhrnu slyšela poprvé nebo novější (`mergeTidings(...).learned` – návrh Clauda):
 * zprávy ze souhrnu ves zná i v den zápisu (novinky nezapomíná, zastarání je dané faktem), jejich
 * opakování by ves nezměnilo a jen by zvětšilo zápis. Vstup nemění.
 */
export function caravanAtStop(
  c: MerchantCaravan,
  village: Pick<CaravanMapVillage, 'tidings'>,
  day: number,
): { give: TidingFact[]; caravan: MerchantCaravan } {
  const give = mergeTidings(village.tidings, carriedTidings(c.tidings, day), day).learned;
  const { next } = mergeTidings(c.tidings, carriedTidings(village.tidings, day), day);
  return { give, caravan: { ...c, tidings: next } };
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

// Nadzemní domy a dvorec (docs/design/log-house.md – Dům, Dům s vypletenými stěnami, Dvorec).
// Vypletený dům (`vypleteny`) jde stavět, jakmile ves zná novinku `wattleHouse`, roubený srub
// (`srub`) s novinkou `logHouse` a dvorec postavený nebo přestavěný od té doby je nadzemní srub
// (`dvorec-srub`) – rok poznání podle mapy (discoveries.md). Čisté funkce bez I/O.
import { DWELLING_QUALITY } from '../rules';
import type { DwellingType, ManorDwellingType } from '../types';
import { knowsDiscovery, NOT_YET_KNOWN, type KnownDiscoveries } from '../core/discoveries';

/** Nadzemní dům, který staví hráč a správce – vypletený nebo roubený (srub). */
export type HouseType = 'vypleteny' | 'srub';
/** Nadzemní domy od nejlepšího (`DWELLING_QUALITY`) – v tomto pořadí se osídlují. */
export const HOUSE_TYPES_BEST_FIRST: readonly HouseType[] = (
  ['vypleteny', 'srub'] as HouseType[]
).sort((a, b) => DWELLING_QUALITY[b] - DWELLING_QUALITY[a]);

/** Je typ obydlí nadzemním domem (vypletený nebo srub)? Dvorec ne – to je dvorec. */
export function isHouseType(type: DwellingType): type is HouseType {
  return type === 'vypleteny' || type === 'srub';
}

/**
 * Důvod, proč obydlí `type` v den `day` ještě nejde stavět – vypletený dům ani srub, dokud je ves
 * nezná (`NOT_YET_KNOWN` – discoveries.md, Rozhraní), jinak null. Ostatní obydlí kdykoli.
 */
export function dwellingYearReason(
  type: DwellingType,
  day: number,
  known: KnownDiscoveries,
): string | null {
  if (type === 'vypleteny') return knowsDiscovery(known, 'wattleHouse', day) ? null : NOT_YET_KNOWN;
  if (type !== 'srub') return null;
  return knowsDiscovery(known, 'logHouse', day) ? null : NOT_YET_KNOWN;
}

/**
 * Nejlepší nadzemní dům, který jde v den `day` stavět (správce – log-house.md – Správce): srub, když
 * ho ves zná, jinak vypletený dům, dřív žádný (null).
 */
export function bestHouseTypeOn(day: number, known: KnownDiscoveries): HouseType | null {
  return HOUSE_TYPES_BEST_FIRST.find((t) => dwellingYearReason(t, day, known) === null) ?? null;
}

/** Je typ obydlí dvorcem vojvody – `dvorec`, nebo nadzemní `dvorec-srub`? */
export function isManorType(type: DwellingType): type is ManorDwellingType {
  return type === 'dvorec' || type === 'dvorec-srub';
}

/**
 * Typ dvorce postaveného nebo přestavěného v den `day` (log-house.md – Dvorec): nadzemní srub,
 * když ves zná roubení (`logHouse`), dřív `dvorec`.
 */
export function manorTypeOn(day: number, known: KnownDiscoveries): ManorDwellingType {
  return knowsDiscovery(known, 'logHouse', day) ? 'dvorec-srub' : 'dvorec';
}

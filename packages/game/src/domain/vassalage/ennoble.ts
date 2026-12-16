// Povýšení vesničana (vassalage.md – Povýšení vesničana; Martin: „Ano“): vesničan s rodinou se
// přestěhuje do vsi bez vojvody a založí NPC šlechtický rod. Čisté funkce bez I/O; stěhování
// rodiny používá stejné kroky jako dosazení vojvody (`departAppointee`, `settleAppointee`).
import { currentLord, isLineMan } from '../village/people/dynasty';
import {
  departAppointee,
  isHolderArrival,
  settleAppointee,
  type AppointeeParty,
} from '../village/people/appoint-lord';
import { familyAway, familyOf } from '../village/people/appoint-lord';
import { ageYears } from '../village/people/people';
import type { ChronicleEvent, Person, VillageState } from '../village/types';
import { VASSALAGE } from './rules-vassalage';

/** Důvody odmítnutí povýšení (hráči se ukazují u kurzoru). */
export const ENNOBLE_REASONS = {
  noPerson: 'Tenhle člověk ve vsi není.',
  notMale: 'Povýšit jde jen muže.',
  tooYoung: 'Povýšit jde muže od 16 let.',
  lineMan: 'Muže tvého rodu povýšit nejde.',
  alreadyNoble: 'Tenhle muž už je šlechtic.',
  perYear: 'Letos už jsi povýšil.',
  targetTaken: 'Tahle ves vojvodu nepotřebuje.',
  noTarget: 'Cílová ves neexistuje.',
  familyAway: 'On nebo někdo z jeho rodiny je pryč.',
} as const;

/**
 * Smí být vesničan `personId` ke dni `day` povýšen? Muž od `VASSALAGE.ennoble.fromAge` let, ne muž
 * rodu vojvody (`line`) ani už povýšený; on ani jeho rodina nesmí být pryč (`familyAway` – výprava,
 * tažení…). Vrací důvod odmítnutí, nebo null.
 */
export function checkEnnoble(
  state: Pick<VillageState, 'people'>,
  personId: number,
  day: number,
): string | null {
  const person = state.people.find((p) => p.id === personId);
  if (!person) return ENNOBLE_REASONS.noPerson;
  const block = ennobleBlock(person, day);
  if (block) return block;
  return familyAway(state, personId, day) ? ENNOBLE_REASONS.familyAway : null;
}

/** Důvod, proč člověka povýšit nejde (muž od 16 let, ne z rodu vojvody, ne šlechtic), nebo null. */
export function ennobleBlock(person: Person, day: number): string | null {
  if (person.sex !== 'male') return ENNOBLE_REASONS.notMale;
  if (isLineMan(person)) return ENNOBLE_REASONS.lineMan;
  if (person.noble) return ENNOBLE_REASONS.alreadyNoble;
  if (ageYears(person.bornDay, day) < VASSALAGE.ennoble.fromAge) return ENNOBLE_REASONS.tooYoung;
  return null;
}

/** Herní rok rodu ke dni (pro „nejvýš jeden za herní rok“). */
export function ennobleYear(day: number): number {
  return Math.floor(day / 365.25);
}

/**
 * Muž odejde se ženami a svobodnými dětmi (stejně jako dosazený vojvoda) – vrací novou starou ves
 * a družinu pro schránku cílové vsi.
 */
export function departNoble(
  state: VillageState,
  day: number,
  personId: number,
  toVillageName: string,
): { state: VillageState; party: AppointeeParty } {
  return departAppointee(state, day, personId, toVillageName);
}

/**
 * Družina povýšeného dorazila (mutuje stav): všichni dostanou `noble`, muž a jeho synové `line`
 * (cvičí jako synové vojvody), muž se usadí ve dvorci jako vojvoda vsi bez vojvody. Do vsi se
 * zapíše `nobles`. Družina rodu, který ves už nedrží (`isHolderArrival`), přijde jako obyčejní
 * lidé. Vrací zápisy do kroniky.
 */
export function settleNoble(
  state: VillageState,
  day: number,
  party: AppointeeParty,
  houseId: string,
  holderEpoch?: number,
): ChronicleEvent[] {
  // povýšený rodu, který ves už nedrží – přijde jako obyčejný člověk (`settleAppointee`)
  if (!isHolderArrival(state, holderEpoch))
    return settleAppointee(state, day, party, undefined, holderEpoch);
  for (const p of party.people) {
    p.noble = { houseId };
    if (p.sex === 'male' && (p.id === party.manId || p.fatherId === party.manId)) p.line = true;
  }
  const order = party.people.map((p) => p.id).sort((a, b) => a - b);
  const headId = state.nextId + order.indexOf(party.manId);
  const chronicle = settleAppointee(state, day, party);
  state.nobles = { houseId, headId };
  return chronicle;
}

/**
 * Odtržená ves (groups.md – Rozhodnutí 19; `breakAway`): ves řídí nový NPC rod `houseId` s vojvodou
 * vsi jako hlavou (`nobles`). Jeho šlechtici (`noble`, jako družina povýšeného – `settleNoble`) jsou
 * vojvoda a muži rodu žijící ve vsi s rodinami (manželky a svobodné děti – `familyOf`): rod tak
 * nevymře, dokud ve vsi žije jeho muž (`extinctNobleHouse`), svolává je a křtí se podle NPC rodu
 * a do rodu hráče se nepočítají. Kdo už `noble` má, zůstává. Vrací nový stav, nebo null – ves
 * vojvodu nemá, nebo už je celá označená.
 */
export function markBreakawayNobles(state: VillageState, houseId: string): VillageState | null {
  const lord = currentLord(state);
  if (!lord) return null;
  const heads = state.people.filter((p) => p.id === lord.id || (isLineMan(p) && !p.noble));
  const marked = new Set(
    heads.flatMap((man) =>
      familyOf(state, man)
        .filter((p) => !p.noble)
        .map((p) => p.id),
    ),
  );
  if (state.nobles?.houseId === houseId && marked.size === 0) return null;
  return {
    ...state,
    people: state.people.map((p) => (marked.has(p.id) ? { ...p, noble: { houseId } } : p)),
    nobles: { houseId, headId: state.nobles?.houseId === houseId ? state.nobles.headId : lord.id },
  };
}

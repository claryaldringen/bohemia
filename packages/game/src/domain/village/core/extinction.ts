import { dateOfDayIndex } from '../../calendar';
import { isDynastyTracked, isLineMan } from '../people/dynasty';
import { merchantsLeave } from '../trade/merchants';
import type { VillageState } from '../types';
import type { VillageEventBody } from './inbox';

// Vymření vsi a konec hry (population.md – Hlad a vymření): ves bez lidí vymře natrvalo; hráč,
// kterému vymřou všechny vsi, končí a začíná znovu (Martin, 18. 10. 2026). Dřív končí, vymře-li
// rod po meči (lord.md – Konec rodu; Martin 24. 10. 2026: „Pokud rod po meči zcela vymře, hra
// končí.“).

/** Ves pro konec rodu – lidé a rod (starší volající je nemusí znát). */
type LineVillage = Partial<
  Pick<VillageState, 'people' | 'dynasty' | 'extinctDay' | 'abandonedDay' | 'outbox'>
>;

const DAYS_PER_YEAR = 365.25;

/** Ves vymřela – zemřel poslední člověk a simulace se zastavila. */
export function isVillageExtinct(state: Pick<VillageState, 'extinctDay'>): boolean {
  return state.extinctDay !== undefined;
}

/**
 * Ves zanikla dnem `day` – vymřela (`extinctDay`), nebo je opuštěná (`abandonedDay` – odešli
 * všichni, vymřel rod). Jediné místo, kde ves končí (mění jen horní úroveň stavu): cizí kupci,
 * kteří na jejím trhu stojí, odjedou se vším (`merchantsLeave`). Konec moru zaniklé vsi nikdo
 * neroznese – sousedé zprávu o něm po roce zapomenou (news.md – Mor, bod 2).
 */
export function endVillage(
  state: VillageState,
  how: 'extinctDay' | 'abandonedDay',
  day: number,
): void {
  state[how] = day;
  merchantsLeave(state);
}

/**
 * Rod po meči vymřel (lord.md – Konec rodu): některá ves hráče rod sleduje a v žádné nežije muž
 * rodu – ani chlapec. Ženy rodu rod nedrží, muži NPC rodu (`noble`) také ne. Vsi bez rodu (i před
 * převodem) ho nemají – samy hru neukončí. Muž na cestě do jiné vsi rodu žije: v odchozí poště
 * vsi (`lineFacts`) i ve schránce cílové vsi (`travelling` – `arrivingLineMen` nepoužitých událostí,
 * spočte volající).
 */
export function isLineExtinct(villages: readonly LineVillage[], travelling = 0): boolean {
  return isLineExtinctOf(villages.map(lineFacts), travelling);
}

/**
 * Muži rodu hráče (`isLineMan` bez `noble`), kteří jsou ve zprávě na cestě do vsi rodu – dosazený
 * vojvoda a muži z postoupené vsi (`lord-arrives`), rodina nastěhovaného (`household-arrives`);
 * jiná zpráva 0. Muž na cestě žije (lord.md – Konec rodu; war.md – postoupení: rod postoupením
 * nezaniká).
 */
export function arrivingLineMen(body: VillageEventBody): number {
  const people =
    body.kind === 'lord-arrives'
      ? body.party.people
      : body.kind === 'household-arrives'
        ? body.household.people
        : [];
  return people.filter((p) => isLineMan(p) && !p.noble).length;
}

/**
 * Co o vsi potřebuje konec hry bez celého stavu (souhrn vsi – `VillageDigest`): rod ves sleduje,
 * kolik v ní žije mužů rodu a den vymření / opuštění.
 */
export interface LineFacts {
  /** Ves sleduje rod (`isDynastyTracked`). */
  tracked: boolean;
  /**
   * Žijící muži rodu hráče po meči, i chlapci (`isLineMan`) – bez mužů NPC rodu (`noble` – povýšený
   * šlechtic a jeho rod, odtržená ves), i ti, kdo z vsi odešli a čekají v její odchozí poště
   * (`arrivingLineMen`).
   */
  lineMen: number;
  extinctDay?: number;
  abandonedDay?: number;
}

/** Fakta konce rodu ze stavu vsi. */
export function lineFacts(state: LineVillage): LineFacts {
  return {
    tracked: isDynastyTracked(state),
    lineMen:
      (state.people ?? []).filter((p) => isLineMan(p) && !p.noble).length +
      (state.outbox ?? []).reduce((sum, mail) => sum + arrivingLineMen(mail.body), 0),
    ...(state.extinctDay !== undefined ? { extinctDay: state.extinctDay } : {}),
    ...(state.abandonedDay !== undefined ? { abandonedDay: state.abandonedDay } : {}),
  };
}

/**
 * `isLineExtinct` nad fakty vsí (ze stavů i souhrnů – jedno pravidlo); `travelling` – muži rodu na
 * cestě ve schránkách vsí rodu.
 */
export function isLineExtinctOf(villages: readonly LineFacts[], travelling = 0): boolean {
  return (
    travelling === 0 && villages.some((v) => v.tracked) && !villages.some((v) => v.lineMen > 0)
  );
}

/** `isGameOver` nad fakty vsí (ze stavů i souhrnů – jedno pravidlo). */
export function isGameOverOf(villages: readonly LineFacts[], travelling = 0): boolean {
  if (villages.length === 0) return false;
  return (
    villages.every((v) => v.extinctDay !== undefined || v.abandonedDay !== undefined) ||
    isLineExtinctOf(villages, travelling)
  );
}

/**
 * Ves a den konce rodu – nejpozdější `dynasty.endedDay`. Stará vymřelá ves, která `endedDay` nenese
 * (uložená před konce rodu), dá den z `extinctDay` / `abandonedDay` (nejpozdější). Rod žije, nebo
 * žádná ves žádný den nenese – undefined.
 */
export function lineEndWhere(
  villages: readonly LineVillage[],
): { index: number; day: number } | undefined {
  let last: { index: number; day: number } | undefined;
  const pick = (day: number | undefined, index: number): void => {
    if (day !== undefined && (last === undefined || day > last.day)) last = { index, day };
  };
  villages.forEach((v, i) => pick(v.dynasty?.endedDay, i));
  if (last === undefined) {
    villages.forEach((v, i) => pick(v.extinctDay ?? v.abandonedDay, i));
  }
  return last;
}

/** Den konce rodu (`lineEndWhere`); rod žije – undefined. */
export function lineEndDay(villages: readonly LineVillage[]): number | undefined {
  return lineEndWhere(villages)?.day;
}

/**
 * Konec hry: hráč má aspoň jednu ves a žádná z nich nežije – všechny vymřely, nebo je lidé
 * opustili (migration.md) –, nebo vymřel rod po meči (`isLineExtinct`). Ves na cestě žije. Bez vsí
 * (ještě nezaložil) hra nekončí – zakládá.
 */
export function isGameOver(
  villages: readonly (Pick<VillageState, 'extinctDay' | 'abandonedDay'> & LineVillage)[],
  travelling = 0,
): boolean {
  return isGameOverOf(villages.map(lineFacts), travelling);
}

/** Jak dlouho vymřelá ves žila – herní rok založení a vymření a celé roky mezi nimi. */
export interface VillageLifespan {
  foundedYear: number;
  extinctYear: number;
  years: number;
}

/** Délka života vymřelé vsi; žijící ves null. */
export function villageLifespan(
  state: Pick<VillageState, 'foundedDay' | 'extinctDay'>,
): VillageLifespan | null {
  if (state.extinctDay === undefined) return null;
  return {
    foundedYear: dateOfDayIndex(state.foundedDay).year,
    extinctYear: dateOfDayIndex(state.extinctDay).year,
    years: Math.floor((state.extinctDay - state.foundedDay) / DAYS_PER_YEAR),
  };
}

// Dvorec vojvody (docs/design/trade.md – Dvorec vojvody). Jedno obydlí vsi je dvorcem – v nové
// vsi první zemnice zakladatelů na dvoře (`foundVillage`, `foundedState`), ve starší vsi nejstarší
// obydlí (dvůr dostane až přestavbou – `relocationPlot`). Dvorec je
// budova (id obydlí = id domácnosti, která v ní bydlí); když dožije, obyvatelé ho přestaví na
// typ `dvorec` (od roku 800 srubový) – zemnice na dvoře na místě uvnitř téhož plotu, dokud plot
// dvora běží, se nepřestavuje (simulate-build.ts – `decideRebuilds`). Odtud jdou vylepšení vsi (zemská stezka,
// obchod). Čisté funkce bez I/O.
import { ownsOnMap } from '../core/map-owner';
import { FORTIFICATIONS } from '../rules/rules-fortifications';
import { MANOR } from '../rules/rules-people';
import type { Dwelling, VillageState } from '../types';

/**
 * Nejstarší obydlí vsi (den dostavění, při shodě nižší id) – řemeslné dílny až nakonec (dvorec
 * je obydlí vojvodovy rodiny, ne dílna). Bez obydlí null.
 */
function oldestDwelling(state: Pick<VillageState, 'dwellings' | 'mapShare'>): Dwelling | null {
  let best: Dwelling | null = null;
  const rank = (d: Dwelling): number => (d.workshop ? 1 : 0);
  for (const d of state.dwellings) {
    // na sdílené mapě jen vlastní obydlí (cizí patří druhé vsi)
    if (!ownsOnMap(state, d)) continue;
    if (
      best === null ||
      rank(d) < rank(best) ||
      (rank(d) === rank(best) &&
        (d.builtDay < best.builtDay || (d.builtDay === best.builtDay && d.id < best.id)))
    ) {
      best = d;
    }
  }
  return best;
}

/**
 * Domácnost zakladatelů, jejichž první zemnice se teprve staví (stavba `dwelling` s `dwellingId`)
 * – dvorcem bude ona. Jinak null.
 */
function foundersSite(state: Pick<VillageState, 'constructions' | 'mapShare'>): number | null {
  const site = state.constructions.find(
    (c) =>
      c.kind === 'dwelling' &&
      c.dwellingId !== null &&
      c.relocates === undefined &&
      ownsOnMap(state, c),
  );
  return site?.dwellingId ?? null;
}

/**
 * Id dvorce vsi (id obydlí = domácnosti): uložený `manorId`, když to obydlí stojí (nebo se staví
 * první zemnice zakladatelů s tím id); uložený dvorec, který nestojí, ani `null` role nepřeskočí
 * (null – ves bez dvorce, manor.md – Jeden dvorec). Ves bez údaje (`manorId` chybí) nejstarší
 * obydlí (`oldestDwelling`), bez obydlí domácnost zakladatelů na staveništi, jinak null.
 * Deterministicky ze stavu.
 */
export function villageManorId(
  state: Pick<VillageState, 'manorId' | 'dwellings' | 'constructions' | 'mapShare'>,
): number | null {
  const stored = state.manorId;
  if (stored === null) return null;
  if (stored !== undefined) {
    // kamenný dvorec s vyhořelou střechou neslouží – role čeká (`manorId` zůstává), sídlem je dům
    // vojvody (manor.md – Druhy dvorce, Požár)
    const dwelling = state.dwellings.find((d) => d.id === stored);
    if (dwelling) return dwelling.roofBurnedDay === undefined ? stored : null;
    if (foundersSite(state) === stored) return stored;
    return null;
  }
  return oldestDwelling(state)?.id ?? foundersSite(state);
}

/**
 * Kamenný dvorec s vyhořelou střechou, který drží roli (uložený `manorId`): zdi stojí, nikdo v něm
 * nebydlí a role čeká na novou střechu (manor.md – Druhy dvorce, Požár). Jinak undefined. Jediné
 * místo, které tohle ví – stavba dvorce, střecha, správce i pohled se ptají tady.
 */
export function burntManor(
  state: Pick<VillageState, 'manorId' | 'dwellings'>,
): Dwelling | undefined {
  return state.dwellings.find((d) => d.id === state.manorId && d.roofBurnedDay !== undefined);
}

/** Je v obydlí možné bydlet? Vyhořelému (bez střechy) ne – příchozí se do něj nestěhují. */
export function isHabitable(d: Pick<Dwelling, 'roofBurnedDay'>): boolean {
  return d.roofBurnedDay === undefined;
}

/** Hotové obydlí, které je dvorcem vsi; dokud zakladatelé první zemnici staví, null. */
export function villageManor(
  state: Pick<VillageState, 'manorId' | 'dwellings' | 'constructions'>,
): Dwelling | null {
  const id = villageManorId(state);
  return id === null ? null : (state.dwellings.find((d) => d.id === id) ?? null);
}

/** Je obydlí `dwellingId` dvorcem vsi? */
export function isManor(
  state: Pick<VillageState, 'manorId' | 'dwellings' | 'constructions'>,
  dwellingId: number,
): boolean {
  return villageManorId(state) === dwellingId;
}

/**
 * Starší ves bez dvorce (bez `manorId`): dvorcem se stane nejstarší obydlí (`villageManorId`).
 * Ves s platným dvorcem, nebo bez obydlí, se vrací beze změny (stejný objekt).
 */
export function withManor(state: VillageState): VillageState {
  const id = villageManorId(state);
  if (id === null || state.manorId === id) return state;
  return { ...state, manorId: id };
}

/**
 * Krok dne (mutuje stav): starší ves bez `manorId` dostane dnešní dvorec (nejstarší obydlí, bez
 * obydlí nic); uložený dvorec, který nestojí a nestaví se, se nahradí `null` – role nepřeskakuje
 * na jiné obydlí (manor.md – Jeden dvorec, pevná budova).
 */
export function keepManor(state: VillageState): void {
  const id = villageManorId(state);
  if (state.manorId === undefined) {
    if (id !== null) state.manorId = id;
    return;
  }
  // vyhořelý kamenný dvorec stojí dál a roli drží (čeká na novou střechu)
  if (id === null && burntManor(state) === undefined) state.manorId = null;
}

/**
 * Převod `manor-building`: neplatné číselné `manorId` (dvorec už nestojí) → `null`, ves bez dvorce.
 * Ves se stojícím dvorcem, s `null` i bez údaje se vrací beze změny (stejný objekt).
 */
export function withManorBuilding(state: VillageState): VillageState {
  if (typeof state.manorId !== 'number') return state;
  if (villageManorId(state) !== null || burntManor(state) !== undefined) return state;
  return { ...state, manorId: null };
}

/**
 * Mužohodiny vyražení dveří obydlí `dwellingId` (manor.md – Druhy dvorce, Dveře): dvorec vsi
 * dřevěný `MANOR.doorManHours`, kamenný (`stone`) jako brána palisády (`cutGate.palisade`); jiné
 * obydlí 0 – nemá co vyrážet, boj u dveří začne hned (building-capture.md – Lidé uvnitř).
 */
export function manorDoorManHours(
  village: Pick<VillageState, 'manorId' | 'dwellings' | 'constructions'>,
  dwellingId: number,
): number {
  if (!isManor(village, dwellingId)) return 0;
  const dwelling = village.dwellings.find((d) => d.id === dwellingId);
  return dwelling?.stone ? FORTIFICATIONS.assault.manHours.cutGate.palisade : MANOR.doorManHours;
}

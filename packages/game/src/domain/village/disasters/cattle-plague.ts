// Dobytčí mor ve vsi (disasters.md – Dobytčí mor; plán 2026-12-04-plagues.md – Rozhodnutí plánu,
// body 5 a 6): vlna na mapě vsi (`cattlePlagueAt` ze seedu nákaz nebo vynucená v dev módu), nákaza
// ohrad z pastvy a od sousedních ohrad, úhyn 80 % kusů nakažené ohrady po 3 týdny. Vesničané sami
// drží skot v ohradách na seně, dokud seno vydrží (`keptCattlePens`). Ves bez `contagion` a bez
// vynucení nic z toho nemá – stav se nemění.

import { createRandom, deriveSeed } from '../../landscape/random';
import { isDisused } from '../buildings/disused';
import { HAY, herdsOnSnow, isHayWinter, villageHayKg } from '../livestock/hay';
import { oxenToEdit, villagePens } from '../livestock/oxen';
import { oxenOf, penOccupancy, penSpecies } from '../livestock/pens';
import { CATTLE_PLAGUE } from '../rules/rules-contagion';
import type { ChronicleEvent } from '../types/types-chronicle';
import type { CattlePlagueState } from '../types/types-contagion';
import type { Pen, VillageState } from '../types';
import { cattlePlagueAt, cattlePlagueNear, type InfestedWindow } from './contagion-waves';
import { isLongWinter } from './weather-effects';

const EPSILON = 1e-9;

/**
 * Skot bez ohrady má ve stavu vlny vlastní „ohradu“ – voli bez ohrady (`looseOxen`) a krávy, které
 * se do ohrad nevejdou (zůstanou u domů – `penOccupancy`). Pasou se vždy (Rozhodnutí plánu, bod 5)
 * a nemají místo, takže nenakazí ohrady ani se od nich nenakazí – návrh Clauda.
 */
export const LOOSE_OXEN_PEN = -1;
export const HOMESTEAD_COWS_PEN = -2;

const NO_PENS: readonly number[] = Object.freeze([]);

/** Ohrada skotu nebo spřežení, která se používá (opuštěná stádo nedrží). */
function isCattlePen(pen: Pen): boolean {
  const species = penSpecies(pen);
  return (species === 'cattle' || species === 'team') && !isDisused(pen);
}

/**
 * Vynucená vlna (dev mód, `disasters.override.cattlePlague` – den příchodu na mapu vsi), která
 * zasahuje den `day`: zamoření od příchodu (`warnDays` = 0), reakce vesničanů o `warnDays` dřív
 * (`from` = příchod − `warnDays`).
 */
function forcedWindow(state: VillageState, day: number, warnDays: number): InfestedWindow | null {
  const forced = state.disasters?.override?.cattlePlague;
  if (!forced) return null;
  let found: InfestedWindow | null = null;
  for (const key of Object.keys(forced)) {
    const from = Number(key) - warnDays;
    const until = Number(key) + CATTLE_PLAGUE.infestedDays;
    if (day < from || day >= until) continue;
    if (!found || from < found.from) found = { from, until };
  }
  return found;
}

/** Zamoření mapy vsi v den `day` – vynucené, jinak ze seedu nákaz; ves bez obojího null. */
function ownWindow(state: VillageState, day: number): InfestedWindow | null {
  const forced = forcedWindow(state, day, 0);
  if (forced) return forced;
  const map = state.contagion;
  return map ? cattlePlagueAt(map.seed, map, day) : null;
}

/**
 * Je dobytčí mor na mapě vsi nebo sousední mapě (Rozhodnutí plánu, bod 6)? Okno reakce
 * vesničanů – od `warnDays` před příchodem na vlastní mapu do konce jejího zamoření (jen sousední
 * mapa – po dobu jejího zamoření), jinak null. Ves bez `contagion` a bez vynucení null.
 */
export function cattlePlagueNearby(state: VillageState, day: number): InfestedWindow | null {
  const forced = forcedWindow(state, day, CATTLE_PLAGUE.warnDays);
  const map = state.contagion;
  const near = map ? cattlePlagueNear(map.seed, map, day) : null;
  if (!forced) return near;
  if (!near) return forced;
  return { from: Math.min(forced.from, near.from), until: Math.max(forced.until, near.until) };
}

/** Kusy ohrady dnes – krávy podílem stáda (`penOccupancy`), voli po kusech. */
interface PenHeads {
  cows: number;
  oxen: number;
}

/** Kusy v ohradách skotu a spřežení a ve „vlastních ohradách“ skotu bez ohrady. */
function cattleHeads(state: VillageState): Map<number, PenHeads> {
  const occupancy = penOccupancy(state);
  const out = new Map<number, PenHeads>();
  let penned = 0;
  for (const pen of villagePens(state)) {
    if (!isCattlePen(pen)) continue;
    if (penSpecies(pen) === 'team') {
      out.set(pen.id, { cows: 0, oxen: oxenOf(pen).length });
    } else {
      const cows = occupancy.get(pen.id) ?? 0;
      penned += cows;
      out.set(pen.id, { cows, oxen: 0 });
    }
  }
  const herd = Math.round(state.livestock?.herds.cow ?? 0);
  out.set(HOMESTEAD_COWS_PEN, { cows: Math.max(0, herd - penned), oxen: 0 });
  out.set(LOOSE_OXEN_PEN, { cows: 0, oxen: state.looseOxen?.length ?? 0 });
  return out;
}

/**
 * Ohrady držené dnes na seně (Rozhodnutí plánu, bod 6): od dne, kdy je vlna na vlastní nebo
 * sousední mapě (`warnDays` dřív), do konce zamoření – napřed ohrady spřežení, pak ohrady krav
 * (obojí podle id), dokud seno vsi pokryje držené kusy na zbývající dny (`HAY.dailyKg`); první
 * ohrada, na kterou seno nestačí, a všechny za ní se pasou dál. Zimu seno neodkládá (Martin
 * 10. 11. 2026 – zima bez sena řeší porážka). Ves bez dobytčího moru nablízku nic.
 */
export function keptCattlePens(state: VillageState, day: number): readonly number[] {
  if (!state.contagion && !state.disasters?.override?.cattlePlague) return NO_PENS;
  const near = cattlePlagueNearby(state, day);
  if (!near || !state.pens || state.pens.length === 0) return NO_PENS;
  const daysLeft = near.until - day;
  const heads = cattleHeads(state);
  const order = villagePens(state)
    .filter((pen) => isCattlePen(pen))
    .sort(
      (a, b) => Number(penSpecies(b) === 'team') - Number(penSpecies(a) === 'team') || a.id - b.id,
    );
  let hay = villageHayKg(state);
  const kept: number[] = [];
  for (const pen of order) {
    const n = heads.get(pen.id)!;
    if (n.cows + n.oxen <= 0) continue;
    const need = (n.cows * HAY.dailyKg.cow + n.oxen * HAY.dailyKg.ox) * daysLeft;
    if (need > hay + EPSILON) break;
    hay -= need;
    kept.push(pen.id);
  }
  return kept;
}

/** Kusy držených ohrad – kolik volů a krav dnes žere seno navíc k pastvě (`feedKeptCattle`). */
export function keptCattleHeads(state: VillageState, penIds: readonly number[]): PenHeads {
  if (penIds.length === 0) return { cows: 0, oxen: 0 };
  const heads = cattleHeads(state);
  let cows = 0;
  let oxen = 0;
  for (const id of penIds) {
    const n = heads.get(id);
    cows += n?.cows ?? 0;
    oxen += n?.oxen ?? 0;
  }
  return { cows, oxen };
}

/**
 * Pase se ohrada dnes? Držená na seně ne; voli v zimě žerou seno (oxen.md), krávy jen ve sněhu
 * (diet.md – Zima bez sena) – jinak se pasou v lese a na úhorech.
 */
function grazes(
  state: VillageState,
  day: number,
  penId: number,
  kept: ReadonlySet<number>,
): boolean {
  if (kept.has(penId)) return false;
  if (!isHayWinter(day, isLongWinter(state, day))) return true;
  if (penId === LOOSE_OXEN_PEN) return false;
  const pen = penId === HOMESTEAD_COWS_PEN ? null : state.pens?.find((p) => p.id === penId);
  if (pen && penSpecies(pen) === 'team') return false;
  return !herdsOnSnow(state, day);
}

/**
 * Příchod vlny (Rozhodnutí plánu, bod 5): každá ohrada skotu a spřežení (i skot bez ohrady) dostane
 * den nákazy z pastvy `příchod + ⌊los × infectWithinDays⌋` – jeden los na ohradu a vlnu ze seedu
 * vsi. Ohrada postavená až za vlny se z pastvy nenakazí.
 */
function arrive(state: VillageState, window: InfestedWindow): CattlePlagueState {
  const infectDay: Record<number, number> = {};
  const ids = [
    ...villagePens(state)
      .filter((pen) => isCattlePen(pen))
      .map((pen) => pen.id),
    LOOSE_OXEN_PEN,
    HOMESTEAD_COWS_PEN,
  ];
  for (const id of ids) {
    const u = createRandom(deriveSeed(state.seed, `cattle-plague:${window.from}:${id}`)).next();
    infectDay[id] = window.from + Math.floor(u * CATTLE_PLAGUE.infectWithinDays);
  }
  return {
    from: window.from,
    until: window.until,
    infectDay,
    sick: [],
    dead: { cows: 0, oxen: 0 },
  };
}

/** Nakazí ohradu `penId` v den `day` – kusy na začátku (bez kusů se nic nestane). */
function infect(
  plague: CattlePlagueState,
  heads: ReadonlyMap<number, PenHeads>,
  penId: number,
  day: number,
): void {
  if (plague.sick.some((s) => s.penId === penId)) return;
  const n = heads.get(penId);
  if (!n || n.cows + n.oxen <= 0) return;
  plague.sick.push({ penId, since: day, cows: n.cows, oxen: n.oxen });
}

/** Ohrady skotu a spřežení do `penSpreadM` od ohrady `from` (středy prvních čtverců). */
function pensNear(state: VillageState, from: Pen): Pen[] {
  const r2 = CATTLE_PLAGUE.penSpreadM * CATTLE_PLAGUE.penSpreadM;
  return villagePens(state).filter((pen) => {
    if (pen.id === from.id || !isCattlePen(pen)) return false;
    const dx = pen.x - from.x;
    const dz = pen.z - from.z;
    return dx * dx + dz * dz <= r2 + EPSILON;
  });
}

/**
 * Stádo krav se od včerejšího kroku moru změnilo jinak než úhynem (telata do výcviku volů,
 * porážka, dospělá mláďata) – nakažené krávy ohrad se změní stejným podílem, takže uhyne
 * `deathShare` toho, co ze stáda zbylo, ne kusů na začátku (Vlkov 10. 5. 924: ves cvičila za
 * uhynulé voly telata ze stáda a úhyn počítaný z kusů na začátku vybral stádo i s mláďaty celé).
 * Bez jiné změny stáda (`herd` sedí) se nic nepřepočítává.
 */
function followHerd(state: VillageState, plague: CattlePlagueState): void {
  const before = plague.herd;
  const now = state.livestock?.herds.cow ?? 0;
  if (before === undefined || now === before) return;
  const ratio = before > EPSILON ? now / before : 0;
  for (const sick of plague.sick) sick.cows *= ratio;
}

/** Kolik volů ohrady uhyne k `k`. dni úhynu (1…deathDays) – celkem ⌊podíl × kusy⌉ rovnoměrně. */
function oxenDeadBy(oxen: number, k: number): number {
  const total = Math.round(oxen * CATTLE_PLAGUE.deathShare);
  return Math.round((total * Math.min(k, CATTLE_PLAGUE.deathDays)) / CATTLE_PLAGUE.deathDays);
}

/** Uhynou krávy (podíl stáda; s nimi mláďata a kusy na porážku poměrně) – vrací kolik. */
function cowsDie(state: VillageState, cows: number): number {
  const livestock = state.livestock;
  const herd = livestock?.herds.cow ?? 0;
  if (!livestock || herd <= EPSILON || cows <= 0) return 0;
  const dead = Math.min(herd, cows);
  const keep = (herd - dead) / herd;
  livestock.herds.cow *= keep;
  livestock.young.cow *= keep;
  if (livestock.culling) livestock.culling.cow *= keep;
  return dead;
}

/** Uhynou voli ohrady `penId` – které ze seedu vsi a dne; kus se zahrabe. Vrací kolik. */
function oxenDie(state: VillageState, day: number, penId: number, count: number): number {
  if (count <= 0) return 0;
  const random = createRandom(deriveSeed(state.seed, `cattle-plague-ox:${day}:${penId}`));
  const pen = penId === LOOSE_OXEN_PEN ? null : state.pens?.find((p) => p.id === penId);
  // stržená ohrada – voli v ní už nejsou
  if (penId !== LOOSE_OXEN_PEN && !pen) return 0;
  const list = pen ? [...oxenToEdit(pen)] : [...(state.looseOxen ?? [])];
  let dead = 0;
  while (dead < count && list.length > 0) {
    list.splice(Math.floor(random.next() * list.length), 1);
    dead++;
  }
  if (pen) pen.oxen = list;
  else if (list.length > 0) state.looseOxen = list;
  else delete state.looseOxen;
  return dead;
}

/**
 * Kronika (Rozhodnutí plánu, bod 16): jeden zápis za vlnu, kusy se do něj sčítají – první, až
 * uhyne první kus; další dny se zápis vymění za nový s novými počty (záznamy kroniky sdílí kopie
 * stavu). Vrací nový zápis, nebo nic.
 */
function chronicleDeaths(
  state: VillageState,
  plague: CattlePlagueState,
  day: number,
): ChronicleEvent[] {
  const cows = Math.round(plague.dead.cows);
  const oxen = plague.dead.oxen;
  if (cows + oxen <= 0) return [];
  const chronicle = state.chronicle;
  for (let k = chronicle.length - 1; k >= 0; k--) {
    const event = chronicle[k]!;
    if (event.kind !== 'cattle-plague' || event.from !== plague.from) continue;
    if (event.cows !== cows || event.oxen !== oxen) chronicle[k] = { ...event, cows, oxen };
    return [];
  }
  return [{ day, kind: 'cattle-plague', from: plague.from, cows, oxen }];
}

/**
 * Krok dne (Rozhodnutí plánu, bod 5): příchod vlny na mapu, nákaza od ohrad nakažených včera (do
 * `penSpreadM`, i na seně), nákaza z pastvy v den ze seedu (jen ohrada, která se dnes pase), úhyn
 * `deathShare` kusů nakažené ohrady rovnoměrně po `deathDays` dní od dalšího dne (krávy podílem,
 * voli po kusech losem) a konec – po zamoření, až dohyne poslední nakažená ohrada. `kept` – ohrady
 * držené dnes na seně (`keptCattlePens` téhož dne, před krmením). Vrací kroniku. Ves bez vlny
 * (bez `contagion` i vynucení) hned vrátí `[]` a stav nemění.
 */
export function cattlePlagueDay(
  state: VillageState,
  day: number,
  kept: readonly number[] = keptCattlePens(state, day),
): ChronicleEvent[] {
  let plague = state.cattlePlague;
  if (!plague) {
    if (!state.contagion && !state.disasters?.override?.cattlePlague) return [];
    const window = ownWindow(state, day);
    if (!window) return [];
    plague = state.cattlePlague = arrive(state, window);
  }
  followHerd(state, plague);
  const heads = cattleHeads(state);
  // nakažená ohrada nakazí sousední ohrady druhý den – kusy se dotýkají přes plot
  for (const sick of plague.sick.filter((s) => s.since === day - 1)) {
    const pen = state.pens?.find((p) => p.id === sick.penId);
    if (!pen) continue;
    for (const near of pensNear(state, pen)) infect(plague, heads, near.id, day);
  }
  // nákaza z pastvy – jen ohrada, která se dnes pase
  const keptSet = new Set(kept);
  for (const [key, infectDay] of Object.entries(plague.infectDay)) {
    const penId = Number(key);
    if (infectDay !== day || !grazes(state, day, penId, keptSet)) continue;
    infect(plague, heads, penId, day);
  }
  // úhyn rovnoměrně po dnech od dne po nákaze
  for (const sick of plague.sick) {
    const k = day - sick.since;
    if (k < 1 || k > CATTLE_PLAGUE.deathDays) continue;
    plague.dead.cows += cowsDie(
      state,
      (sick.cows * CATTLE_PLAGUE.deathShare) / CATTLE_PLAGUE.deathDays,
    );
    const oxen = oxenDeadBy(sick.oxen, k) - oxenDeadBy(sick.oxen, k - 1);
    plague.dead.oxen += oxenDie(state, day, sick.penId, oxen);
  }
  plague.herd = state.livestock?.herds.cow ?? 0;
  const events = chronicleDeaths(state, plague, day);
  // konec: mapa už není zamořená a poslední nakažená ohrada dohynula
  if (
    day + 1 >= plague.until &&
    plague.sick.every((s) => s.since + CATTLE_PLAGUE.deathDays <= day)
  ) {
    delete state.cattlePlague;
  }
  return events;
}

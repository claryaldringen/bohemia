import { dateOfDayIndex } from '../../calendar';
import { storageLossPerYear } from '../core/productivity';
import { ABANDONMENT, GRAIN_PITS } from '../rules';
import type { GrainPit, VillageState } from '../types';

// Obilné jámy (production-chains.md – Obilné jámy; Martin 20. 10. 2026: „Obilné jámy by asi neměl
// řešit hráč, ale vesničané sami. Takže na příhodném místě obilné jámy po sklizni vykopou, naplní
// obilím a utěsní/zamaskují. … Po zbytek roku budou jámy průběžně otvírat a zrno z nich
// spotřebovávat. Označit půjde jen otevřená jáma – zavřená nebude vidět – a v označení se ukáže
// kolik v ní je zrní. Jámy lze používat opakovaně.“).
//
// Zásoba obilí vsi zůstává `VillageState.storesKg` – jídlo, osev, obchod i platby s ní počítají
// jako dřív a o jamách nevědí. Jámy říkají, kde zrno leží: v zapečetěných jamách (ubývá jen
// o slupku u stěn – GRAIN_PITS.sealedLossPerYear), v otevřené jámě a mimo jámy (na humně a doma –
// ztráty jako dřív podle nádob). Zrno mimo jámy = zásoby bez zrna v jamách; co zásoby ubude
// (jídlo, prodej, platby), jde napřed z něj, pak z otevřené jámy a po ní se otevře další
// (`drawGrainPits`). Vymlácené zrno jde z humna rovnou do jam (fields.md – Obilné jámy, Změna
// 8. 12. 2026; Martin: „Snad není rozdíl mezi tím donést zrno domů a donést ho do jámy“) – po práci
// dne napřed do jámy, kterou plní, pak do prázdných, v kterémkoli měsíci a bez práce navíc
// (`storeThreshedGrain`); zbytek, na který jáma nezbyla, zůstane doma. Jámy se kopou dopředu
// (Martin: „Jámy můžou vykopat už dřív než na podzim. Musí tušit, že jim ty stávající nebudou
// stačit“) – práce dne `grain-pit` po polních pracích (`grainPitTask`, `workGrainPits`), když země
// není zamrzlá a prázdné jámy nestačí na zrno, které ves čeká (místo – grain-pit-site.ts). Prázdná
// jáma po GRAIN_PITS.lifeYears od vykopání se zasype.

const DAYS_PER_YEAR = 365;
/** Méně zrna (kg) se nepočítá – zaokrouhlení. */
const EPSILON_KG = 1e-6;
/** Méně práce (člověkodny) je hotová. */
const EPSILON = 1e-9;
/** Denní podíl zrna, který v zapečetěné jámě zbude (GRAIN_PITS.sealedLossPerYear spojitě). */
const SEALED_KEEP = (1 - GRAIN_PITS.sealedLossPerYear) ** (1 / DAYS_PER_YEAR);
/** Jak dlouho jáma slouží (dny) – prázdná starší se zasype. */
const LIFE_DAYS = GRAIN_PITS.lifeYears * DAYS_PER_YEAR;

/** Co z vsi jámy potřebují – zásoby, jámy a ukládání zrna. */
type PitsState = Pick<VillageState, 'storesKg' | 'grainPits' | 'grainPitWork' | 'reservedSeedKg'>;

/** Obilné jámy vsi (vsi bez jam prázdné). */
export function villageGrainPits(state: Pick<VillageState, 'grainPits'>): GrainPit[] {
  return state.grainPits ?? [];
}

/** Zrno ve všech jamách (kg). */
export function grainInPitsKg(pits: readonly GrainPit[] | undefined): number {
  let sum = 0;
  for (const p of pits ?? []) sum += p.grainKg;
  return sum;
}

/** Zrno mimo jámy (kg) – na humně a doma: zásoby obilí bez zrna v jamách. */
export function looseGrainKg(state: Pick<VillageState, 'storesKg' | 'grainPits'>): number {
  return Math.max(0, state.storesKg - grainInPitsKg(state.grainPits));
}

/** Denní podíl zrna mimo zapečetěné jámy, který zbude – jako jídlo dne bez jam (`eatDiet`). */
function openKeep(potteryCoverage: number): number {
  return (1 - storageLossPerYear(potteryCoverage)) ** (1 / DAYS_PER_YEAR);
}

/**
 * Denní podíl zásob obilí, který zbude po ztrátách skladováním (production-chains.md – Obilné
 * jámy): zrno v zapečetěných jamách ztrácí GRAIN_PITS.sealedLossPerYear, ostatní (otevřená jáma,
 * humno, doma) jako dosud podle pokrytí nádobami. Bez zapečetěného zrna undefined – jídlo počítá
 * ztrátu jako dřív (bit po bitu).
 */
export function grainStoresKeep(
  state: Pick<VillageState, 'storesKg' | 'grainPits'>,
  potteryCoverage: number,
): number | undefined {
  const total = state.storesKg;
  if (total <= EPSILON_KG) return undefined;
  let sealed = 0;
  for (const p of state.grainPits ?? []) if (p.state === 'sealed') sealed += p.grainKg;
  if (sealed <= EPSILON_KG) return undefined;
  const inSealed = Math.min(sealed, total);
  return (inSealed * SEALED_KEEP + (total - inSealed) * openKeep(potteryCoverage)) / total;
}

/** Vstup jídla dne se ztrátou zásob podle jam (`DietInput.grainKeepPerDay`); bez jam nic. */
export function grainKeepInput(
  state: Pick<VillageState, 'storesKg' | 'grainPits'>,
  potteryCoverage: number,
): { grainKeepPerDay?: number } {
  const keep = grainStoresKeep(state, potteryCoverage);
  return keep === undefined ? {} : { grainKeepPerDay: keep };
}

/** Zapečetěná jáma, která se otevře jako další – zapečetěná nejdéle (pak nejnižší id). */
function nextToOpen(pits: readonly GrainPit[]): GrainPit | null {
  let best: GrainPit | null = null;
  for (const p of pits) {
    if (p.state !== 'sealed' || p.grainKg <= EPSILON_KG) continue;
    const day = p.filledDay ?? p.dugDay;
    const bestDay = best ? (best.filledDay ?? best.dugDay) : Infinity;
    if (best === null || day < bestDay || (day === bestDay && p.id < best.id)) best = p;
  }
  return best;
}

/**
 * Odběr ze zásob (mutuje jámy – production-chains.md, Obilné jámy): co ze zásob ubylo víc, než
 * bylo zrna mimo jámy, vesničané vzali z otevřené jámy; když se vyprázdní, otevřou další –
 * zapečetěnou nejdéle. Jedna otevřená jáma najednou. Vymlácené zrno čekající na jámy
 * (`GrainPitWork.queueKg`) je nejvýš zrno mimo jámy.
 */
export function drawGrainPits(state: PitsState): void {
  const pits = state.grainPits;
  if (!pits) return;
  const stores = Math.max(0, state.storesKg);
  let deficit = grainInPitsKg(pits) - stores;
  while (deficit > EPSILON_KG) {
    let open = pits.find((p) => p.state === 'open') ?? null;
    if (!open) {
      open = nextToOpen(pits);
      if (!open) break;
      open.state = 'open';
    }
    const take = Math.min(open.grainKg, deficit);
    open.grainKg -= take;
    deficit -= take;
    if (open.grainKg <= EPSILON_KG) {
      open.grainKg = 0;
      open.state = 'empty';
      delete open.filledDay;
    }
  }
  const work = state.grainPitWork;
  if (work) {
    const loose = Math.max(0, stores - grainInPitsKg(pits));
    if (work.queueKg > loose) work.queueKg = loose;
  }
}

/**
 * Jámy po ztrátách a jídle dne (mutuje stav – krok jídla simulace, production-chains.md – Obilné
 * jámy): zapečetěné ztratí denní díl GRAIN_PITS.sealedLossPerYear, otevřená jako zrno mimo jámy
 * (stejné ztráty jako `grainStoresKeep` v jídle dne), co se snědlo, ubude z otevřené jámy
 * (`drawGrainPits`), a prázdné jámy starší GRAIN_PITS.lifeYears se zasypou.
 */
export function settleGrainPits(state: VillageState, day: number, potteryCoverage: number): void {
  const pits = state.grainPits;
  if (!pits) return;
  if (pits.length > 0) {
    const open = openKeep(potteryCoverage);
    for (const p of pits) {
      if (p.state === 'sealed') p.grainKg *= SEALED_KEEP;
      else if (p.state === 'open') p.grainKg *= open;
    }
  }
  drawGrainPits(state);
  const kept = pits.filter(
    (p) => !(p.state === 'empty' && (pitWornOut(p, day) || pitOvergrown(p, day))),
  );
  if (kept.length !== pits.length) {
    for (const p of pits) {
      if (!kept.includes(p) && pitOvergrown(p, day)) {
        state.chronicle.push({
          day,
          kind: 'structure-overgrown',
          structure: 'grain-pit',
          id: p.id,
        });
      }
    }
    state.grainPits = kept;
  }
}

/**
 * Do zatopených jam zateče (disasters.md – Povodeň potoka): zrno jam, pro které `flooded` platí,
 * ubude o podíl `loss` (zásoby obilí s ním). Mutuje stav, vrátí ztracené zrno (kg).
 */
export function soakGrainPits(
  state: PitsState,
  flooded: (pit: GrainPit) => boolean,
  loss: number,
): number {
  let lost = 0;
  for (const p of state.grainPits ?? []) {
    if (p.grainKg <= EPSILON_KG || !flooded(p)) continue;
    const kg = p.grainKg * loss;
    p.grainKg -= kg;
    lost += kg;
  }
  state.storesKg = Math.max(0, state.storesKg - lost);
  return lost;
}

/** Slouží jáma už GRAIN_PITS.lifeYears – prázdná se zasype a kope se nová? */
function pitWornOut(pit: GrainPit, day: number): boolean {
  return day - pit.dugDay >= LIFE_DAYS;
}

/** Je opuštěná jáma už ABANDONMENT.overgrowYears let bez použití – zasype se a zarovná? */
export function pitOvergrown(pit: GrainPit, day: number): boolean {
  return (
    pit.disusedDay !== undefined &&
    day - pit.disusedDay >= ABANDONMENT.overgrowYears['grain-pit'] * DAYS_PER_YEAR
  );
}

/**
 * Vymlácené obilí přibylo do zásob (mutuje stav – výmlat, production-chains.md – Obilné jámy):
 * ve vsi s jamami ho vesničané po práci dne odnesou rovnou do jam (`storeThreshedGrain`). Ves bez
 * jam (uložená před jamami – převod v use-case) nic.
 */
export function addThreshedGrain(state: VillageState, kg: number): void {
  if (!state.grainPits || kg <= 0) return;
  const work = (state.grainPitWork ??= { queueKg: 0, manDays: 0 });
  work.queueKg += kg;
}

/** Je den `day` v době, kdy země není zamrzlá a jámy se kopou (GRAIN_PITS.digFrom–digTo)? */
function isPitDiggingDay(day: number): boolean {
  const month = dateOfDayIndex(day).month;
  return month >= GRAIN_PITS.digFrom && month <= GRAIN_PITS.digTo;
}

/** Prázdné jámy, do kterých jde zrno – ne opuštěné ani dosloužilé, v pořadí jam vsi. */
function usableEmptyPits(pits: readonly GrainPit[], day: number): GrainPit[] {
  return pits.filter(
    (p) => p.state === 'empty' && p.disusedDay === undefined && !pitWornOut(p, day),
  );
}

/** Jáma, kterou vesničané plní (`GrainPitWork.fillingId`) – zapečetěná a ještě se do ní vejde. */
function fillingPit(state: PitsState): GrainPit | null {
  const id = state.grainPitWork?.fillingId;
  if (id === undefined) return null;
  const pit = (state.grainPits ?? []).find((p) => p.id === id);
  return pit && pit.state === 'sealed' && pit.grainKg < pit.capacityKg - EPSILON_KG ? pit : null;
}

/**
 * Vymlácené zrno dne do jam (mutuje stav – fields.md, Obilné jámy, Změna 8. 12. 2026): napřed do
 * jámy, kterou vesničané plní, pak do prázdných (ne opuštěných ani dosloužilých) – jáma se
 * zapečetí, jakmile do ní přijde zrno. V kterémkoli měsíci a bez práce. Osivo, které ves drží
 * (`reservedSeedKg`), a zbytek, na který jáma nezbyla, zůstanou doma (do později vykopané jámy se
 * nenosí). Ves bez jam nic.
 */
export function storeThreshedGrain(state: PitsState, day: number): void {
  const pits = state.grainPits;
  const work = state.grainPitWork;
  if (!pits || !work || work.queueKg <= EPSILON_KG) return;
  const seed = Math.min(Math.max(0, state.reservedSeedKg ?? 0), state.storesKg);
  let left = Math.min(work.queueKg, Math.max(0, looseGrainKg(state) - seed));
  work.queueKg = 0;
  const filling = fillingPit(state);
  const targets = [...(filling ? [filling] : []), ...usableEmptyPits(pits, day)];
  for (const pit of targets) {
    if (left <= EPSILON_KG) break;
    const kg = Math.min(left, pit.capacityKg - pit.grainKg);
    if (pit.state === 'empty') {
      pit.state = 'sealed';
      pit.filledDay = day;
    }
    pit.grainKg += kg;
    left -= kg;
    if (pit.grainKg < pit.capacityKg - EPSILON_KG) work.fillingId = pit.id;
    else delete work.fillingId;
  }
}

/**
 * Kolik nových jam ves potřebuje (fields.md – Obilné jámy, Změna 8. 12. 2026): kolik zrna, které
 * čeká (`awaitedKg` – ve snopech a na osetých polích), se nevejde do jámy, kterou plní, a do
 * prázdných jam – po celých jamách, na zbytek aspoň GRAIN_PITS.minFillKg ještě jedna. V zamrzlé
 * zemi (mimo GRAIN_PITS.digFrom–digTo) a v roce bez místa pro jámu (`noSiteYear`) 0.
 */
function pitsToDig(state: PitsState, day: number, awaitedKg: number): number {
  const pits = state.grainPits;
  if (!pits || !isPitDiggingDay(day)) return 0;
  if (state.grainPitWork?.noSiteYear === dateOfDayIndex(day).year) return 0;
  const filling = fillingPit(state);
  let room = filling ? filling.capacityKg - filling.grainKg : 0;
  for (const p of usableEmptyPits(pits, day)) room += p.capacityKg;
  const short = awaitedKg - room;
  if (short < GRAIN_PITS.minFillKg) return 0;
  const full = Math.floor(short / GRAIN_PITS.capacityKg);
  return full + (short - full * GRAIN_PITS.capacityKg >= GRAIN_PITS.minFillKg ? 1 : 0);
}

/** Místo nové jámy (grain-pit-site.ts – `chooseGrainPitSite`); null = vhodné místo není. */
export type GrainPitSiteFn = () => { x: number; z: number } | null;

/**
 * Místo nové jámy (mutuje stav): drží se místo, které vesničané už kopou; jinak se vybere (`site`)
 * a dostane id z `nextId`. Když vhodné místo není, letos se nové jámy nekopou (`noSiteYear`)
 * a vrátí null.
 */
function reserveSite(
  state: VillageState,
  day: number,
  site: GrainPitSiteFn,
): { id: number; x: number; z: number } | null {
  const work = (state.grainPitWork ??= { queueKg: 0, manDays: 0 });
  if (work.site) return work.site;
  const spot = site();
  if (!spot) {
    work.noSiteYear = dateOfDayIndex(day).year;
    return null;
  }
  work.site = { id: state.nextId++, x: spot.x, z: spot.z };
  return work.site;
}

/**
 * Práce dne na obilných jamách (člověkodny – úloha `grain-pit`, fields.md – Obilné jámy, Změna
 * 8. 12. 2026): kopání jam, které ves potřebuje (`pitsToDig` – zrno, které čeká, `awaitedKg`), po
 * GRAIN_PITS.digManDays bez práce, kterou do jámy už vložili. Potřebuje-li ves jámu, vybere se
 * hned místo (`site` – mutuje stav); bez vhodného místa se letos nekope (0).
 */
export function grainPitTask(
  state: VillageState,
  day: number,
  awaitedKg: number,
  site?: GrainPitSiteFn,
): number {
  const count = pitsToDig(state, day, awaitedKg);
  if (count === 0 || (site && !reserveSite(state, day, site))) return 0;
  return Math.max(0, count * GRAIN_PITS.digManDays - (state.grainPitWork?.manDays ?? 0));
}

/** Práce dne na obilných jamách – kolik a u které jámy (rozdělení práce – labor-report.ts). */
export interface GrainPitDay {
  manDays: number;
  /** Jáma, kterou kopou – id a střed (m). */
  pit: { id: number; x: number; z: number };
}

/**
 * Kopání obilných jam dne (mutuje stav – fields.md, Obilné jámy, Změna 8. 12. 2026): `labor`
 * člověkodnů přibude k práci vložené do jámy, kterou kopou; za každých GRAIN_PITS.digManDays je
 * jedna prázdná jáma hotová – na místě `site()` (vybere se, když se na jámě začne pracovat, a drží
 * se, dokud není vykopaná). Vrátí, kde se dnes kopalo (první jáma dne), bez práce null.
 */
export function workGrainPits(
  state: VillageState,
  day: number,
  labor: number,
  site: GrainPitSiteFn,
): GrainPitDay | null {
  const pits = state.grainPits;
  if (!pits || labor <= EPSILON) return null;
  const work = (state.grainPitWork ??= { queueKg: 0, manDays: 0 });
  work.manDays += labor;
  let place: GrainPitDay['pit'] | null = null;
  while (work.manDays >= EPSILON) {
    const where = reserveSite(state, day, site);
    if (!where) break;
    place ??= { id: where.id, x: where.x, z: where.z };
    if (work.manDays + EPSILON < GRAIN_PITS.digManDays) break;
    work.manDays -= GRAIN_PITS.digManDays;
    pits.push({
      id: where.id,
      x: where.x,
      z: where.z,
      capacityKg: GRAIN_PITS.capacityKg,
      grainKg: 0,
      state: 'empty',
      dugDay: day,
    });
    delete work.site;
  }
  if (work.manDays < EPSILON) work.manDays = 0;
  return place ? { manDays: labor, pit: place } : null;
}

/**
 * Jámy po odběru zásob (kopie – production-chains.md, Obilné jámy): co zásoby ubyly od posledního
 * dne (akce hráče – prodej, platba), jde už z otevřené jámy jako v simulaci. Pro pohled na ves.
 */
export function currentGrainPits(state: PitsState): GrainPit[] {
  const pits = state.grainPits;
  if (!pits || pits.length === 0) return [];
  const copy: PitsState = { storesKg: state.storesKg, grainPits: pits.map((p) => ({ ...p })) };
  drawGrainPits(copy);
  return copy.grainPits!;
}

/** Otevřené jámy (po odběru – `currentGrainPits`) – jediné vidět ve scéně a jdou označit. */
export function openGrainPits(state: PitsState): GrainPit[] {
  return currentGrainPits(state).filter((p) => p.state === 'open');
}

/**
 * Jámy `ids` zmizí pod stavbou (mutuje stav – production-chains.md, Obilné jámy; návrh Clauda):
 * hráč zavřenou jámu nevidí, stavbu proto nezakazuje – vesničané zrno přendají bez ztráty.
 * Zrno zapečetěné jámy jde do prázdných jam (ne dosloužilých, ne těch pod stavbou), zbytek
 * a zrno otevřené jámy domů (mimo jámy – sní se napřed). Zásoby se nemění. Místo nové jámy pod
 * stavbou se zahodí (vybere se jiné).
 */
export function moveGrainFromPits(
  state: VillageState,
  day: number,
  ids: ReadonlySet<number>,
): void {
  const work = state.grainPitWork;
  if (work?.site && ids.has(work.site.id)) delete work.site;
  const pits = state.grainPits;
  if (!pits || !pits.some((p) => ids.has(p.id))) return;
  const kept = pits.filter((p) => !ids.has(p.id));
  for (const from of pits) {
    if (!ids.has(from.id) || from.state !== 'sealed') continue;
    let left = from.grainKg;
    for (const to of kept) {
      if (left <= EPSILON_KG) break;
      if (to.state !== 'empty' || pitWornOut(to, day)) continue;
      const kg = Math.min(left, to.capacityKg);
      to.grainKg = kg;
      to.state = 'sealed';
      to.filledDay = from.filledDay ?? day;
      left -= kg;
    }
  }
  state.grainPits = kept;
}

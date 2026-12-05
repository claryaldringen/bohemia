// Sarančata – nálet a líhně (disasters.md – Sarančata; plán 2026-12-04-plagues.md – Rozhodnutí
// plánu, body 13 a 14): roj sedne na mapu vsi v den ze seedu nákaz (`locustLanding` – stejně pro
// všechny vsi mapy), nebo vynucený v dev módu, a za `eatDays` sežere nesklizenou úrodu dílů, trávu
// neposečených luk a otavy, pastvu do konce sezóny a letošní jablka a hrozny. Co je sklizené
// (snopy, zrno, seno ve stohu), zůstává. Po létě bez deště se další rok 1. 5. – 30. 6. líhnou:
// vesničané je vybíjejí (úloha dne `locust-hatch` před všemi ostatními), co nevybijí, sežere 1. 7.
// zelené obilí, louky a pastvu a v červenci sedne znovu – nejvýš `maxYears` let od prvního náletu
// (návrh Clauda – čeká na Martina, Otázka 6). Ves bez `contagion` a bez vynucení nic – stav se
// nemění.

import { dateOfDayIndex, dayIndexOf } from '../../calendar';
import { createRandom, deriveSeed } from '../../landscape/random';
import { locustsOnApples } from '../buildings/orchard';
import { locustsOnGrapes } from '../buildings/vineyard';
import { sheavedShare, workedShare } from '../core/year-plan';
import { partCenter } from '../forest/forest-clearing';
import { AFTERMATH_DAY, eatUnmownMeadows, isHayMeadow, mowingCut } from '../livestock/hay';
import { LOCUSTS } from '../rules/rules-contagion';
import type { ChronicleEvent } from '../types/types-chronicle';
import type { LocustState } from '../types/types-contagion';
import type { VillageState } from '../types';
import { locustLanding } from './contagion-waves';
import { locustEatDay, locustEatenShare, pastHatchWindow } from './locust-effects';
import { weatherOf } from './weather';
import { harvestYearOf } from './weather-effects';

const EPSILON = 1e-9;
const M2_PER_HA = 10_000;

/**
 * Sedne dnes roj na mapu vsi? Vynucený (dev mód, `disasters.override.locusts` – i bez
 * `contagion`), jinak den ze seedu nákaz a políčka mapy; mimo měsíce okna příletu se los nepočítá.
 */
function landsToday(state: VillageState, day: number): boolean {
  if (state.disasters?.override?.locusts?.[day]) return true;
  const map = state.contagion;
  if (!map) return false;
  const date = dateOfDayIndex(day);
  const { from, to } = LOCUSTS.arrival;
  if (date.month < from.month || date.month > to.month) return false;
  return locustLanding(map.seed, map, date.year) === day;
}

/** Nechá roj roku `year` v zemi vajíčka? Jen po létě bez deště (ne deštivé léto ani mokré žně). */
function eggsLaid(state: VillageState, year: number): boolean {
  const summer = weatherOf(state, year).summer;
  return summer !== 'wet' && summer !== 'wetHarvest';
}

/** Poslední rok, kdy roj ve vsi sedl nebo se líhl; vajíčka v zemi (bez obojího) null. */
function lastLocustYear(locusts: LocustState): number | null {
  const landed = locusts.landedDay === null ? null : dateOfDayIndex(locusts.landedDay).year;
  const hatched = locusts.hatch?.year ?? null;
  if (landed === null) return hatched;
  return hatched === null ? landed : Math.max(landed, hatched);
}

/**
 * Nový rok: roj, který loni sedl a léto nebylo deštivé, nechal v zemi vajíčka – letos se líhnou
 * (`landedDay` null, bez `hatch`; `share` roje, který je nakladl), nejvýš `maxYears` let od
 * prvního náletu. Jinak sarančata končí – klíč `delete`.
 */
function locustNewYear(state: VillageState, year: number): void {
  const locusts = state.locusts;
  if (!locusts) return;
  const last = lastLocustYear(locusts);
  if (last === null || last >= year) return;
  const landed = locusts.landedDay === null ? null : dateOfDayIndex(locusts.landedDay).year;
  if (
    landed === year - 1 &&
    year - locusts.firstYear < LOCUSTS.maxYears &&
    eggsLaid(state, year - 1)
  ) {
    state.locusts = { firstYear: locusts.firstYear, landedDay: null, share: locusts.share };
  } else delete state.locusts;
}

/**
 * Hektary, na kterých se líhně hledají: osetá a připravená pole a louky přílohu (`isHayMeadow` –
 * i pastviny); přirozené louky mimo pole ne (návrh Clauda).
 */
function hatchHa(state: VillageState, day: number): number {
  let m2 = 0;
  for (const part of state.parts) {
    if (part.state === 'sown' || part.state === 'ready' || isHayMeadow(part, day)) {
      m2 += part.areaM2;
    }
  }
  return m2 / M2_PER_HA;
}

/** 1. 5.: z vajíček se líhnou – potřeba práce `workPerHa` × ha polí a luk vsi. */
function hatchStarts(state: VillageState, day: number): void {
  const locusts = state.locusts;
  if (!locusts || locusts.hatch || locusts.landedDay !== null) return;
  const date = dateOfDayIndex(day);
  const { from } = LOCUSTS.hatch.window;
  if (date.month < from.month || (date.month === from.month && date.day < from.day)) return;
  locusts.hatch = {
    year: date.year,
    need: LOCUSTS.hatch.workPerHa * hatchHa(state, day),
    done: 0,
  };
}

/** Ves vybila všechny líhně (ráno po dni, kdy práce došla potřebu) – sarančata končí. */
function hatchCleared(state: VillageState, day: number): ChronicleEvent[] {
  const hatch = state.locusts?.hatch;
  if (!hatch || hatch.left !== undefined || hatch.done < hatch.need - EPSILON) return [];
  delete state.locusts;
  return hatch.need > EPSILON ? [{ day, kind: 'locust-hatch', done: 1, loss: 0 }] : [];
}

/**
 * Díly do `chickenM` od obydlí se slepicemi (každá domácnost – `villageChickens`): střed čtverce
 * dílu od polohy obydlí; díly bez políčka (kalibrace bez krajiny) ne.
 */
function chickenPartIds(state: VillageState): Set<number> {
  const households = new Set(state.people.map((p) => p.dwellingId));
  const homes = state.dwellings.filter((d) => households.has(d.id)).map((d) => d.position);
  const reach = LOCUSTS.hatch.chickenM * LOCUSTS.hatch.chickenM;
  const ids = new Set<number>();
  for (const part of state.parts) {
    const at = partCenter(state, part);
    if (!at) continue;
    const near = homes.some(
      (h) => (h.x - at.x) * (h.x - at.x) + (h.z - at.z) * (h.z - at.z) <= reach,
    );
    if (near) ids.add(part.id);
  }
  return ids;
}

/**
 * Po okně líhní (1. 7. ráno – po práci 30. 6.): nevybitý podíl `left` = roj × (1 − hotovo ÷
 * potřeba); zelené obilí dílů −`hatch.loss` × `left` (u slepic × `chickenFactor`), neposečené louky
 * dnešní seče taky; pastvu a otavu ubírají `pastureAfterLocusts` a `meadowAfterLocusts`. Vrátí
 * zápis `locust-hatch` (vybitý podíl a škoda).
 */
function hatchDamage(state: VillageState, day: number): ChronicleEvent[] {
  const locusts = state.locusts;
  const hatch = locusts?.hatch;
  if (!locusts || !hatch || hatch.left !== undefined) return [];
  if (!pastHatchWindow(dateOfDayIndex(day))) return [];
  const killed = hatch.need > EPSILON ? Math.min(1, hatch.done / hatch.need) : 1;
  const left = locusts.share * (1 - killed);
  hatch.left = left;
  const loss = LOCUSTS.hatch.loss * left;
  const chickens = chickenPartIds(state);
  eatCrops(state, day, (id) => (chickens.has(id) ? loss * LOCUSTS.hatch.chickenFactor : loss));
  if (state.hay?.mowing) eatUnmownMeadows(state, day, loss);
  return [{ day, kind: 'locust-hatch', done: killed, loss }];
}

/**
 * Krok roku sarančat (Rozhodnutí plánu, bod 14): nový rok (vajíčka nebo konec), 1. 5. líhně,
 * vybití všech líhní (konec) a 1. 7. škoda nevybitých. Mutuje stav, vrátí zápisy kroniky.
 */
export function locustYearDay(state: VillageState, day: number): ChronicleEvent[] {
  if (!state.locusts) return [];
  locustNewYear(state, dateOfDayIndex(day).year);
  hatchStarts(state, day);
  const cleared = hatchCleared(state, day);
  return cleared.length > 0 ? cleared : hatchDamage(state, day);
}

/**
 * Den, kdy v červenci sedne znovu, co z líhní zbylo (`hatch.left`) – ze seedu vsi a roku, každá
 * ves mapy svou cestou; bez zbytku null.
 */
function relaunchDay(state: VillageState, year: number): number | null {
  const left = state.locusts?.hatch?.left;
  if (left === undefined || left <= EPSILON || state.locusts?.hatch?.year !== year) return null;
  const { from, to } = LOCUSTS.hatch.relaunch;
  const first = dayIndexOf({ year, ...from });
  const days = dayIndexOf({ year, ...to }) - first + 1;
  const roll = createRandom(deriveSeed(state.seed, 'locust-relaunch:' + year)).next();
  return first + Math.min(days - 1, Math.floor(roll * days));
}

/**
 * Roj sedl – podílem `share` (nálet světa 1, zbytek líhní méně); letos už sedl, podruhé nežere.
 * Letošní líhně (`hatch`) zůstanou – pastva a otava je čtou dál.
 */
function land(state: VillageState, day: number, share: number): void {
  const year = dateOfDayIndex(day).year;
  const landed = state.locusts?.landedDay;
  if (landed !== null && landed !== undefined && dateOfDayIndex(landed).year === year) return;
  const hatch = state.locusts?.hatch;
  state.locusts = {
    firstYear: state.locusts?.firstYear ?? year,
    landedDay: day,
    share,
    ...(hatch && hatch.year === year ? { hatch } : {}),
  };
}

/**
 * Nesklizená úroda dílů: ztráta dílu do `disasters.losses.locusts` za rok sklizně (sloučí ji
 * `dayPartLosses` při žni). Žeň jde po dílech rovnoměrně (`harvestKg`) a škoda se násobí až při
 * svázání do snopů – proto ztráta na úrodu, která ještě není ve snopech (`sheavedShare`), je
 * `grain × roj × (1 − sklizeno) ÷ (1 − ve snopech)`: co se sklidilo před náletem, zůstane celé.
 * Od 1. 9. (nový hospodářský rok) nic – ozim ještě nevzešel a jař dožínaná v září se nepočítá
 * (návrh Clauda). Vrátí id sežraných dílů.
 */
function eatCrops(state: VillageState, day: number, lossOf: (partId: number) => number): number[] {
  const year = harvestYearOf(day);
  if (year !== dateOfDayIndex(day).year) return [];
  const previous = state.disasters?.losses;
  const current = previous?.year === year ? previous : undefined;
  const locusts: Record<string, number> = { ...current?.locusts };
  const hit = new Set<number>();
  for (const crop of state.season?.crops ?? []) {
    if (crop.harvestedKg !== null) continue;
    const standing = 1 - workedShare(crop, 'harvest');
    const unsheaved = 1 - sheavedShare(crop);
    if (standing <= EPSILON || unsheaved <= EPSILON) continue;
    for (const id of crop.partIds) {
      const loss = Math.min(1, (lossOf(id) * standing) / unsheaved);
      if (loss <= 0) continue;
      const key = String(id);
      locusts[key] = 1 - (1 - (locusts[key] ?? 0)) * (1 - loss);
      hit.add(id);
    }
  }
  if (hit.size > 0) (state.disasters ??= {}).losses = { ...current, year, locusts };
  return [...hit].sort((a, b) => a - b);
}

/**
 * Tráva luk: rozběhnutá otava přijde o díl neposečené trávy (`eatUnmownMeadows` – ves poseče víc
 * luk); před otavou (1. seč hotová, do 31. 7.) ubere otavu plán otavy (`planAftermath` přes
 * `meadowAfterLocusts`). Vrátí podíl sena neposečených luk, který ubyl.
 */
function eatMeadows(state: VillageState, day: number, share: number): number {
  const loss = LOCUSTS.loss.meadow * share;
  const mowing = state.hay?.mowing;
  if (!mowing) return 0;
  if (mowingCut(mowing) === 2) return eatUnmownMeadows(state, day, loss);
  const date = dateOfDayIndex(day);
  const beforeAftermath =
    date.month < AFTERMATH_DAY.month ||
    (date.month === AFTERMATH_DAY.month && date.day < AFTERMATH_DAY.day);
  return beforeAftermath && mowing.done > 0 ? loss : 0;
}

/**
 * Letošní jablka a hrozny: rozběhnutou sklizeň sadu a vinobraní zkrátí hned (`locustsOnApples`,
 * `locustsOnGrapes`), dřív ubere úrodu při začátku sklizně `fruitAfterLocusts`. Vrátí sežraný podíl
 * (bez sadů, jabloní u cest a vinic 0).
 */
function eatFruit(state: VillageState, share: number): number {
  const loss = LOCUSTS.loss.fruit * share;
  locustsOnApples(state, 1 - loss);
  locustsOnGrapes(state, 1 - loss);
  const trees =
    (state.orchards ?? []).some((o) => o.squares.length > 0) ||
    (state.roads?.apples?.length ?? 0) > 0 ||
    (state.vineyards ?? []).some((v) => v.squares.length > 0);
  return trees ? loss : 0;
}

/**
 * Krok dne sarančat (ráno hned za počasím kraje – village-core.md, Pořadí práce dne): rok
 * sarančat (`locustYearDay` – vajíčka, líhně, škoda líhní), sednutí roje (los mapy, vynucení, nebo
 * v červenci zbytek líhní) a za `eatDays` škody – nesklizené díly (`disasters.losses.locusts`),
 * louky a otava, jablka a hrozny; pastvu ubírá `pastureHa` sám (`pastureAfterLocusts`). Mutuje
 * stav, vrátí zápisy kroniky (`locust-hatch`, `locusts` v den žraní).
 */
export function locustsDay(state: VillageState, day: number): ChronicleEvent[] {
  const events = locustYearDay(state, day);
  if (landsToday(state, day)) land(state, day, 1);
  else if (relaunchDay(state, dateOfDayIndex(day).year) === day) {
    land(state, day, state.locusts!.hatch!.left!);
  }
  if (locustEatDay(state) !== day) return events;
  const share = locustEatenShare(state, day);
  const grain = LOCUSTS.loss.grain * share;
  const partIds = eatCrops(state, day, () => grain);
  const meadowShare = eatMeadows(state, day, share);
  const fruitShare = eatFruit(state, share);
  return [
    ...events,
    {
      day,
      kind: 'locusts',
      partIds,
      ...(meadowShare > 0 ? { meadowShare } : {}),
      ...(fruitShare > 0 ? { fruitShare } : {}),
    },
  ];
}

/**
 * Podíl škody dílu od sarančat v roce sklizně `harvestYear` (0–1, bez náletu 0) – pro panel dílu
 * a odhady; při žni ho sloučí `dayPartLosses`.
 */
export function locustPartLoss(state: VillageState, partId: number, harvestYear: number): number {
  const losses = state.disasters?.losses;
  if (!losses || losses.year !== harvestYear) return 0;
  return losses.locusts?.[String(partId)] ?? 0;
}

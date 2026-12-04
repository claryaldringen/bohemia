// Sarančata – nálet (disasters.md – Sarančata; plán 2026-12-04-plagues.md – Rozhodnutí plánu,
// bod 13): roj sedne na mapu vsi v den ze seedu nákaz (`locustLanding` – stejně pro všechny vsi
// mapy), nebo vynucený v dev módu, a za `eatDays` sežere nesklizenou úrodu dílů, trávu
// neposečených luk a otavy, pastvu do konce sezóny a letošní jablka a hrozny. Co je sklizené
// (snopy, zrno, seno ve stohu), zůstává. Ves bez `contagion` a bez vynucení nic – stav se nemění.

import { dateOfDayIndex } from '../../calendar';
import { locustsOnApples } from '../buildings/orchard';
import { locustsOnGrapes } from '../buildings/vineyard';
import { sheavedShare, workedShare } from '../core/year-plan';
import { AFTERMATH_DAY, eatUnmownMeadows, mowingCut } from '../livestock/hay';
import { LOCUSTS } from '../rules/rules-contagion';
import type { ChronicleEvent } from '../types/types-chronicle';
import type { VillageState } from '../types';
import { locustLanding } from './contagion-waves';
import { locustEatDay, locustEatenShare } from './locust-effects';
import { harvestYearOf } from './weather-effects';

const EPSILON = 1e-9;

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

/**
 * Konec roku náletu: od 1. 1. dalšího roku roj na mapě vsi není – klíč `delete`. Líhně v dalších
 * letech (Otázka 6) přidá Úloha 12.
 */
function endLocustYear(state: VillageState, day: number): void {
  const landed = state.locusts?.landedDay;
  if (landed === null || landed === undefined) return;
  if (dateOfDayIndex(landed).year < dateOfDayIndex(day).year) delete state.locusts;
}

/** Roj sedl – celý (`share` 1); letos už sedl, podruhé nežere. */
function land(state: VillageState, day: number): void {
  const year = dateOfDayIndex(day).year;
  const landed = state.locusts?.landedDay;
  if (landed !== null && landed !== undefined && dateOfDayIndex(landed).year === year) return;
  state.locusts = { firstYear: state.locusts?.firstYear ?? year, landedDay: day, share: 1 };
}

/**
 * Nesklizená úroda dílů: ztráta dílu do `disasters.losses.locusts` za rok sklizně (sloučí ji
 * `dayPartLosses` při žni). Žeň jde po dílech rovnoměrně (`harvestKg`) a škoda se násobí až při
 * svázání do snopů – proto ztráta na úrodu, která ještě není ve snopech (`sheavedShare`), je
 * `grain × roj × (1 − sklizeno) ÷ (1 − ve snopech)`: co se sklidilo před náletem, zůstane celé.
 * Od 1. 9. (nový hospodářský rok) nic – ozim ještě nevzešel a jař dožínaná v září se nepočítá
 * (návrh Clauda). Vrátí id sežraných dílů.
 */
function eatCrops(state: VillageState, day: number, share: number): number[] {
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
    const loss = Math.min(1, (LOCUSTS.loss.grain * share * standing) / unsheaved);
    for (const id of crop.partIds) {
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
 * Krok dne sarančat (ráno hned za počasím kraje – village-core.md, Pořadí práce dne): konec roku
 * náletu, sednutí roje (los mapy nebo vynucení) a za `eatDays` škody – nesklizené díly
 * (`disasters.losses.locusts`), louky a otava, jablka a hrozny; pastvu ubírá `pastureHa` sám
 * (`pastureAfterLocusts`). Mutuje stav, vrátí zápis `locusts` do kroniky v den žraní.
 */
export function locustsDay(state: VillageState, day: number): ChronicleEvent[] {
  endLocustYear(state, day);
  if (landsToday(state, day)) land(state, day);
  if (locustEatDay(state) !== day) return [];
  const share = locustEatenShare(state, day);
  const partIds = eatCrops(state, day, share);
  const meadowShare = eatMeadows(state, day, share);
  const fruitShare = eatFruit(state, share);
  return [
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

import { dateOfDayIndex, monthLength } from '../calendar';
import { tradeCarts } from '../village/crafts/carts';
import { BOATS } from '../village/rules/rules-boats';
import { tradeHomeBoats } from '../village/trade/market-trip';
import type { RiverPath } from '../world/skeleton';
import { travelLegDays } from '../world/travel-tempo';
import { yearlyCommonLabor } from '../village/buildings/dwellings';
import type { TradePeople, VillageState } from '../village/types';
import { boatLegDays } from '../village/trade/travel-stages';
import {
  addMacro,
  combineMacro,
  macroGoodsOf,
  minMacro,
  noMacroGoods,
  subtractMacro,
  type MacroGoods,
  type MacroSpare,
} from './macro';
import { coinsOf, goldOf, ironBarsOf, wineOf } from './macro';
import { VASSALAGE } from './rules-vassalage';
import { villageBalance, villageSpare } from './spare';

// Doprava dávek (vassalage.md – Doprava a cílová ves; Martin 2. 11. 2026: „U každé komodity uvažuj
// i náklady na dopravu…“; výpočet návrh Clauda): kolik ves zvládne dovézt do cílové vsi volnou
// prací, vozy a voly v listopadu. Každý řádek je nejvýš pro dané zboží samotné (celá doprava jen
// na něj) – řádky se nesčítají.

/** Tolerance proti chybám desetinných čísel. */
const EPSILON = 1e-9;

/**
 * Dny cesty po zemi po úsecích `stages` tam (`arrive`) a tam i zpět (`roundTrip`) tempem výprav
 * (travel.md – Pravidla 1; plán 2026-12-05-travel-tempo – Úloha 4; uvnitř mapy jeden úsek –
 * polovina jejího přejezdu). S dnem odchodu `startDay` (na začátku dne) se sněhem – úsek vstoupený
 * v zimě ÷ `TRAVEL.snowPace`, zpět od dne příchodu (travel.md – Pravidla 1, sníh); bez něj dvakrát
 * cesta tam bez sněhu – mez dopravy počítá práci listopadu (`VASSALAGE.transportMonth`, návrh Clauda).
 */
export function landShipmentDays(
  stages: readonly number[],
  startDay?: number,
): { arrive: number; roundTrip: number } {
  if (startDay === undefined) {
    const arrive = travelLegDays({ stages });
    return { arrive, roundTrip: 2 * arrive };
  }
  const arrive = travelLegDays({ stages }, startDay * 1000);
  return { arrive, roundTrip: arrive + returnLegDays(stages, startDay + arrive) };
}

/**
 * Dny cesty zpět po úsecích `stages` cesty tam (zpět pozpátku) s odchodem na začátku dne `startDay`
 * – se sněhem (travel.md – Pravidla 1, sníh): robota, služba a ochrana domů od konce u pána.
 */
export function returnLegDays(stages: readonly number[], startDay: number): number {
  return travelLegDays({ stages: [...stages].reverse() }, startDay * 1000);
}

/** Dny cesty tam a zpět bez sněhu (mez dopravy – práce listopadu, `landShipmentDays`). */
function roundTripDays(stages: readonly number[]): number {
  return landShipmentDays(stages).roundTrip;
}

/**
 * Dny cesty zásilky člunem po řece `river` (boats.md – Vozí všechno, co vůz; návrh Clauda): dny
 * člunem ve směru jízdy (`boatLegDays` – `BOATS.downMps` po proudu, `BOATS.upMps` proti; tytéž
 * jako výprava na trh) proti dnům po zemi z úseků `stages` (`landShipmentDays` – s dnem odchodu
 * `startDay` se sněhem). null – člun se nevyplatí: dorazil by později než nosiči, nebo by se vrátil
 * později než nosiči pěšky; uvnitř mapy člun nejede.
 */
export function boatShipmentDays(
  stages: readonly number[],
  river: RiverPath,
  startDay?: number,
): { arrive: number; roundTrip: number } | null {
  if (stages.length < 2 || !(river.cells > 0)) return null;
  const down = boatLegDays(river.cells, BOATS.downMps);
  const up = boatLegDays(river.cells, BOATS.upMps);
  const there = river.direction === 'down' ? down : up;
  const back = river.direction === 'down' ? up : down;
  const land = landShipmentDays(stages, startDay);
  if (there > land.arrive + EPSILON || there + back > land.roundTrip + EPSILON) return null;
  return { arrive: there, roundTrip: there + back };
}

/**
 * Mez dopravy mincí a zlata (Martin 5. 12. 2026: mince a zlato unese jeden nosič, váha se
 * nepočítá – návrh Clauda): kdo něco doveze (`kg` > 0), doveze všechno, co podmínky připustí.
 */
function purseLimit(kg: number): number {
  return kg > 0 ? VASSALAGE.termLimits.maxKg : 0;
}

/** Kolik člunů unese zásilka o `kg` (každý `BOATS.loadKg`). */
export function boatsFor(kg: number): number {
  return Math.max(1, Math.ceil(kg / BOATS.loadKg - EPSILON));
}

/**
 * Nejvíc, co ves doveze po úsecích `stages` člunem po řece `river` jednou cestou (boats.md – Vozí
 * všechno, co vůz): člunů doma (`tradeHomeBoats` – molo v provozu) nejvýš tolik, na kolik stačí
 * práce vsi (veslař na člun po dobu cesty tam a zpět). Dobytek, koně a lidé člunem nejdou (nuly).
 * Bez řeky, bez člunů nebo s cestou, kterou by člun neušetřil (`boatShipmentDays`), nuly.
 */
export function boatTransportLimit(
  state: VillageState,
  day: number,
  stages: readonly number[],
  river: RiverPath | null | undefined,
): MacroGoods {
  const none = { ...noMacroGoods() };
  if (!river) return none;
  const days = boatShipmentDays(stages, river);
  const homeBoats = tradeHomeBoats(state).length;
  if (!days || homeBoats === 0) return none;
  const monthDays = monthLength(dateOfDayIndex(day).year, VASSALAGE.transportMonth);
  const labor = Math.max(0, yearlyCommonLabor(state)) * monthDays;
  const boats = Math.min(homeBoats, Math.floor(labor / (BOATS.crew * days.roundTrip) + EPSILON));
  const kg = boats * BOATS.loadKg;
  const t = VASSALAGE.transport;
  return {
    ...none,
    grainKg: kg,
    hayKg: kg,
    logs: Math.floor(kg / t.logKg + EPSILON),
    stoneM3: Math.floor(kg / t.stoneKgPerM3 + EPSILON),
    wineL: kg,
    ironBarsKg: kg,
    coins: purseLimit(kg),
    goldG: purseLimit(kg),
  };
}

/** Větší z obou mezí u každého zboží (zboží se nesčítá – celá doprava jen na ně). */
function maxLimit(a: MacroGoods, b: MacroGoods): MacroGoods {
  return {
    grainKg: Math.max(a.grainKg, b.grainKg),
    hayKg: Math.max(a.hayKg, b.hayKg),
    cattle: {
      cows: Math.max(a.cattle.cows, b.cattle.cows),
      youngOxen: Math.max(a.cattle.youngOxen, b.cattle.youngOxen),
      trainedOxen: Math.max(a.cattle.trainedOxen, b.cattle.trainedOxen),
    },
    horses: Math.max(a.horses, b.horses),
    logs: Math.max(a.logs, b.logs),
    stoneM3: Math.max(a.stoneM3, b.stoneM3),
    wineL: Math.max(wineOf(a), wineOf(b)),
    ironBarsKg: Math.max(ironBarsOf(a), ironBarsOf(b)),
    coins: Math.max(coinsOf(a), coinsOf(b)),
    goldG: Math.max(goldOf(a), goldOf(b)),
  };
}

/**
 * Nejvíc, co ves v den `day` doveze po úsecích cesty `stages` (vassalage.md – Doprava a cílová ves;
 * dny tam a zpět tempem výprav – `roundTripDays`): práce = společná práce vsi
 * (`yearlyCommonLabor`, roční průměr na den) × dny listopadu. Napřed
 * vozy, které mohou na cestu i s voly (`tradeCarts` – čtyřkoláky napřed), každý tolikrát, kolikrát
 * se za listopad otočí (aspoň jednou), dokud na vozky (VASSALAGE.transport.cartCrew na vůz) stačí
 * práce; zbytek práce nese po 25 kg (kláda 100 kg = dva nosiči). Dobytek a koně žene honák
 * (VASSALAGE.transport.headsPerDrover / horsesPerDrover) – vozy na to nejsou. Lidé a robota jdou
 * po svých (bez meze dopravy). S řekou `river` (cesta člunem – `boatTransportLimit`) větší z obou
 * mezí u každého zboží; bez ní bit po bitu jako dosud.
 */
export function transportLimit(
  state: VillageState,
  day: number,
  stages: readonly number[],
  river?: RiverPath | null,
): MacroGoods {
  const land = landTransportLimit(state, day, stages);
  return river ? maxLimit(land, boatTransportLimit(state, day, stages, river)) : land;
}

/** Mez dopravy po zemi (vozy a nosiči) – `transportLimit` bez řeky. */
export function landTransportLimit(
  state: VillageState,
  day: number,
  stages: readonly number[],
): MacroGoods {
  const t = VASSALAGE.transport;
  const tripDays = roundTripDays(stages);
  const monthDays = monthLength(dateOfDayIndex(day).year, VASSALAGE.transportMonth);
  const labor = Math.max(0, yearlyCommonLabor(state)) * monthDays;
  const cartTrips = Math.max(1, Math.floor(monthDays / tripDays + EPSILON));
  const crewDays = t.cartCrew * tripDays;
  let left = labor;
  let cartKg = 0;
  let cartLogs = 0;
  for (const cart of tradeCarts(state, day)) {
    const trips = Math.min(cartTrips, Math.floor(left / crewDays + EPSILON));
    if (trips <= 0) break;
    left -= trips * crewDays;
    cartKg += trips * t.cartKg[cart.kind];
    cartLogs += trips * Math.floor(t.cartKg[cart.kind] / t.logKg + EPSILON);
  }
  // cesty pěšky (člověk tam a zpět) – nosiči po vozkách, honáci z celé práce
  const porters = Math.floor(left / tripDays + EPSILON);
  const drovers = Math.floor(labor / tripDays + EPSILON);
  const kg = cartKg + porters * t.porterKg;
  const heads = drovers * t.headsPerDrover;
  return {
    grainKg: kg,
    hayKg: kg,
    cattle: { cows: heads, youngOxen: heads, trainedOxen: heads },
    horses: drovers * t.horsesPerDrover,
    logs: cartLogs + Math.floor(porters / t.logCarriers + EPSILON),
    // kámen jen vozem – celé m³ z nákladu všech cest vozů
    stoneM3: Math.floor(cartKg / t.stoneKgPerM3 + EPSILON),
    // víno jako obilí – po litrech (1 l = 1 kg)
    wineL: kg,
    ironBarsKg: kg,
    // mince a zlato unese jeden nosič, váha se nepočítá – kdo něco veze, veze všechno
    coins: purseLimit(kg),
    goldG: purseLimit(kg),
  };
}

/**
 * Ves rodu pro výhled: stav, úseky cesty do cílové vsi (`routeStages` – travel.md, Pravidla 1)
 * a den (bez něj poslední odsimulovaný).
 */
export interface HouseVillage {
  state: VillageState;
  stages: readonly number[];
  day?: number;
  /** Řeka kostry k cílové vsi (`riverBetween`) – ves s molem a čluny doveze po ní víc. */
  river?: RiverPath | null;
}

/** Co rod už odvádí jiným pánům a na splátkách (makrokomodity, volitelně lidé a robota). */
export type MacroCommitments = MacroGoods & Partial<Pick<MacroSpare, 'people' | 'laborDays'>>;

/**
 * Výhled rodu do cílové vsi (vassalage.md – Výhled; součet vsí): u každé vsi menší z přebytku
 * (`villageSpare`) a z dopravy (`transportLimit` po úsecích její cesty `HouseVillage.stages`),
 * sečtené přes vsi, bez závazků `commitments` (Víc pánů – návrh Clauda: závazky berou přebytek
 * i dopravu, proto se odečtou až od dovezitelného). Lidé a robota bez dopravy, také bez závazků.
 * Vymřelé a opuštěné vsi nic nedají. Vstupní stavy nemění.
 */
export function houseSpare(
  villages: readonly HouseVillage[],
  commitments: MacroCommitments,
): MacroSpare {
  return spareOf(villages, commitments, (v, day) =>
    transportLimit(v.state, day, v.stages, v.river),
  );
}

/**
 * Přebytek domény (hráčovy vsi) bez dopravy – záložka Doména (Martin 13. 12. 2026): součet
 * `villageSpare` živých vsí bez závazků `commitments`. Stejné počty jako `houseSpare` s neomezenou
 * dopravou. Vstupní stavy nemění.
 */
export function domainSpare(
  villages: readonly Pick<HouseVillage, 'state' | 'day'>[],
  commitments: MacroCommitments,
): MacroSpare {
  return spareOf(villages, commitments, null);
}

/**
 * Bilance domény (záložka Doména): součet `villageBalance` živých vsí po odečtení dávek pánům,
 * bez ořezu na nulu – schodek jedné vsi se odečte od přebytku jiné. Vstupní stavy nemění.
 */
export function domainBalance(
  villages: readonly Pick<HouseVillage, 'state' | 'day'>[],
  commitments: MacroCommitments,
): MacroSpare {
  let total = noMacroGoods();
  const people: TradePeople = { families: 0, men: 0, women: 0 };
  let laborDays = 0;
  for (const v of villages) {
    if (v.state.extinctDay !== undefined || v.state.abandonedDay !== undefined) continue;
    const balance = villageBalance(v.state, v.day ?? v.state.lastDay);
    total = combineMacro(total, balance, (x, y) => x + y);
    people.families += balance.people.families;
    people.men += balance.people.men;
    people.women += balance.people.women;
    laborDays += balance.laborDays;
  }
  const owed = commitments.people;
  return {
    ...combineMacro(total, commitments, (x, y) => x - y),
    people: {
      families: Math.max(0, people.families - (owed?.families ?? 0)),
      men: Math.max(0, people.men - (owed?.men ?? 0)),
      women: Math.max(0, people.women - (owed?.women ?? 0)),
    },
    laborDays: laborDays - (commitments.laborDays ?? 0),
  };
}

function spareOf<V extends Pick<HouseVillage, 'state' | 'day'>>(
  villages: readonly V[],
  commitments: MacroCommitments,
  carryOf: ((v: V, day: number) => MacroGoods) | null,
): MacroSpare {
  let goods = noMacroGoods();
  const people: TradePeople = { families: 0, men: 0, women: 0 };
  let laborDays = 0;
  for (const v of villages) {
    if (v.state.extinctDay !== undefined || v.state.abandonedDay !== undefined) continue;
    const day = v.day ?? v.state.lastDay;
    const spare = villageSpare(v.state, day);
    const own = macroGoodsOf(spare);
    goods = addMacro(goods, carryOf ? minMacro(own, carryOf(v, day)) : own);
    people.families += spare.people.families;
    people.men += spare.people.men;
    people.women += spare.people.women;
    laborDays += spare.laborDays;
  }
  const owed = commitments.people;
  return {
    ...subtractMacro(goods, commitments),
    people: {
      families: Math.max(0, people.families - (owed?.families ?? 0)),
      men: Math.max(0, people.men - (owed?.men ?? 0)),
      women: Math.max(0, people.women - (owed?.women ?? 0)),
    },
    laborDays: Math.max(0, laborDays - (commitments.laborDays ?? 0)),
  };
}

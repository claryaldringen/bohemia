import { yearlyCommonLabor } from '../village/buildings/dwellings';
import { woodLogs } from '../village/forest/wood';
import { ironBarsKg } from '../village/crafts/iron';
import { stoneOnHand } from '../village/fortification/state/stone';
import { villageHayKg } from '../village/livestock/hay';
import { villageHorses } from '../village/livestock/horses';
import { isTrained, oxPens } from '../village/livestock/oxen';
import { oxenOf } from '../village/livestock/pens';
import { ageGroup } from '../village/people/people';
import { roundGold } from '../village/trade/market-prices';
import type { VillageState } from '../village/types';
import { addMacro, combineMacro, noMacroGoods, type MacroSpare } from './macro';
import { grainOnHandKg } from './spare';

// Skutečné zásoby vsi a jejich roční přírůstek (záložka Doména – Martin 13. 12. 2026: „prostě
// spočítej přírůstek obce za rok – to nejlíp značí ekonomickou výkonnost“; vassalage.md – Přehled
// domény). Zásoby se ukládají do deníku vsí na konci každého roku (`villageYearRow`), přírůstek je
// rozdíl zásob – odvody, obchod ani zásilky se nepřičítají.

const DAYS_PER_YEAR = 365;
/** Tolerance proti chybám desetinných čísel. */
const EPSILON = 1e-9;

/** Celé kusy nebo kg (nejméně 0). */
function whole(n: number): number {
  return Math.max(0, Math.floor(n + EPSILON));
}

/**
 * Skutečné zásoby vsi v den `day` ve všech 16 položkách tabulky Domény (ne „nad pojistku“ – tu
 * počítá `villageSpare`): obilí i zrno nevymlácených snopů, seno, krávy (stádo), voli v ohradách
 * (mladí – ještě nevycvičení, vycvičení), koně, klády, kámen na hromadách, víno, mince, zlato,
 * železné hřivny; lidé – dospělí muži a ženy (i starci; děti ne) a rodiny = ženatí muži, jejichž
 * žena žije ve vsi; robota = společná práce vsi za rok (`yearlyCommonLabor` × 365, bez odečtu
 * rozestavěných staveb – návrh Clauda). Celá čísla dolů. Vstupní stav nemění.
 */
export function villageInventory(state: VillageState, day: number): MacroSpare {
  let youngOxen = 0;
  let trainedOxen = 0;
  for (const pen of oxPens(state)) {
    for (const ox of oxenOf(pen)) {
      if (isTrained(ox, day)) trainedOxen++;
      else youngOxen++;
    }
  }
  let men = 0;
  let women = 0;
  const husbands = new Set<number>();
  const present = new Set(state.people.map((p) => p.id));
  for (const person of state.people) {
    if (person.sex === 'female' && person.spouseId !== undefined && present.has(person.spouseId)) {
      husbands.add(person.spouseId);
    }
    if (ageGroup(person, day) === 'child') continue;
    if (person.sex === 'male') men++;
    else if (person.sex === 'female') women++;
  }
  return {
    grainKg: whole(grainOnHandKg(state)),
    hayKg: whole(villageHayKg(state)),
    cattle: { cows: whole(state.livestock?.herds.cow ?? 0), youngOxen, trainedOxen },
    horses: villageHorses(state).length,
    logs: whole(woodLogs(state)),
    stoneM3: whole(stoneOnHand(state)),
    wineL: whole(state.wineL ?? 0),
    coins: whole(state.coins ?? 0),
    goldG: whole(roundGold(state.gold ?? 0)),
    ironBarsKg: whole(ironBarsKg(state)),
    people: { families: husbands.size, men, women },
    laborDays: whole(yearlyCommonLabor(state) * DAYS_PER_YEAR),
  };
}

/** Přírůstek zásob `now` proti `before` po položkách (úbytek je záporný). */
export function stockGrowth(now: MacroSpare, before: MacroSpare): MacroSpare {
  return {
    ...combineMacro(now, before, (x, y) => x - y),
    people: {
      families: now.people.families - before.people.families,
      men: now.people.men - before.people.men,
      women: now.people.women - before.people.women,
    },
    laborDays: now.laborDays - before.laborDays,
  };
}

/** Součet po položkách (i záporných); prázdný seznam = nuly. */
export function sumSpare(items: readonly MacroSpare[]): MacroSpare {
  let goods = noMacroGoods();
  const people = { families: 0, men: 0, women: 0 };
  let laborDays = 0;
  for (const item of items) {
    goods = addMacro(goods, item);
    people.families += item.people.families;
    people.men += item.people.men;
    people.women += item.people.women;
    laborDays += item.laborDays;
  }
  return { ...goods, people, laborDays };
}

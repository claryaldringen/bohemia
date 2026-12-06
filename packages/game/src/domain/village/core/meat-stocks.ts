// Dvě zásoby uzeného (diet.md – Pořadí jídla, Uzené z porážky 1. 11. rovným dílem; Martin
// 18. 11. 2026 na otázku „Má se uzené z porážky 1. 11. sníst hned, nebo pomaleji, rozložené přes
// zimu a jaro?“: „Uzené rozlož“): `meatKg` je uzené celé, `slaughterMeatKg` jeho část – zásoba
// z porážky 1. 11., která se jí rovným dílem do konce masa; ostatní uzené se jí hned. Součet drží
// `meatKg` – kdo maso ubírá mimo jídlo (oheň, prodej, kořist, odchod), bere `takeVillageMeatKg`.
// Bez dalších importů, ať ho smějí číst i moduly, které diet.ts sám importuje.
import type { MeatOrigin, VillageState } from '../types';

/**
 * Zásoba uzeného z porážky 1. 11. ve vsi (kg – část zásoby masa, nejvýš celá): jí se rovným dílem
 * do konce masa, zbytek uzeného hned. Ves před převodem 0.
 */
export function villageSlaughterMeatKg(
  state: Pick<VillageState, 'meatKg' | 'slaughterMeatKg'>,
): number {
  return Math.min(Math.max(0, state.slaughterMeatKg ?? 0), Math.max(0, state.meatKg ?? 0));
}

/**
 * Ubere ze zásoby masa vsi `kg` (mutuje – oheň, prodej, kořist, odchod, dvorec nového vojvody):
 * součet zůstane přesný a zásoba z porážky 1. 11. ubude poměrně jako ostatní uzené. Přidává se
 * přímo do `meatKg` (ostatní uzené).
 */
export function takeVillageMeatKg(
  state: Pick<VillageState, 'meatKg' | 'slaughterMeatKg' | 'meatOrigin'>,
  kg: number,
): void {
  const total = Math.max(0, state.meatKg ?? 0);
  if (kg <= 0 || total <= 0) return;
  const left = Math.max(0, total - kg);
  // ryby a zvěřina v ostatním uzeném ubudou poměrně jako ostatní (jen evidence původu)
  if (state.meatOrigin) {
    const origin = villageMeatOrigin(state);
    setMeatOrigin(state, {
      fishKg: origin.fishKg * (left / total),
      gameKg: origin.gameKg * (left / total),
    });
  }
  if (state.slaughterMeatKg !== undefined) {
    state.slaughterMeatKg = villageSlaughterMeatKg(state) * (left / total);
  }
  state.meatKg = left;
}

// Původ masa pro rozpis nasycení (diet.md – Co hráč vidí; Martin 6. 12. 2026: „co luštěniny, ryby,
// zvěřina, ovoce, med, čerstvé maso atd.?“): ryby a zvěřina v čerstvém mase dne (`freshMeatOrigin`)
// a v ostatním uzeném (`meatOrigin`) – jen evidence, jídlo ji nečte; zbytek je maso z porážky
// a ostatní. Snědené, vyuzené i ubrané se dělí poměrně (`mealMeatOrigin`, `takeVillageMeatKg`).

/** Původ masa – ryby, nebo zvěřina (drobná zvěř z ok, lov, hlídky polí). */
export type MeatSource = 'fish' | 'game';

/** Méně ryb či zvěřiny (kg) se nevede – zbytky zaokrouhlení po poměrném dělení. */
const ORIGIN_EPSILON = 1e-9;

/** Původ nejvýš do `kg` zásoby – kdyby ho bylo víc, zmenší se poměrně; chybí = nic. */
export function originWithin(origin: MeatOrigin | undefined, kg: number): MeatOrigin {
  const fishKg = Math.max(0, origin?.fishKg ?? 0);
  const gameKg = Math.max(0, origin?.gameKg ?? 0);
  const total = fishKg + gameKg;
  const scale = total > Math.max(0, kg) ? Math.max(0, kg) / total : 1;
  return { fishKg: fishKg * scale, gameKg: gameKg * scale };
}

/** Ryby a zvěřina v ostatním uzeném vsi (kg – nejvýš uzené bez zásoby z porážky 1. 11.). */
export function villageMeatOrigin(
  state: Pick<VillageState, 'meatKg' | 'slaughterMeatKg' | 'meatOrigin'>,
): MeatOrigin {
  const other = Math.max(0, state.meatKg ?? 0) - villageSlaughterMeatKg(state);
  return originWithin(state.meatOrigin, other);
}

/** Zapíše ryby a zvěřinu ostatního uzeného (mutuje); bez nich klíč zmizí (vsi bez nich ho nemají). */
export function setMeatOrigin(state: Pick<VillageState, 'meatOrigin'>, origin: MeatOrigin): void {
  const fishKg = origin.fishKg > ORIGIN_EPSILON ? origin.fishKg : 0;
  const gameKg = origin.gameKg > ORIGIN_EPSILON ? origin.gameKg : 0;
  if (fishKg + gameKg > 0) state.meatOrigin = { fishKg, gameKg };
  else delete state.meatOrigin;
}

/**
 * Přidá k původu masa `kg` ryb nebo zvěřiny (mutuje – maso samo přidal volající): do čerstvého masa
 * dne (`fresh` – ryby a oka), nebo do ostatního uzeného (`smoked` – lov a hlídky polí).
 */
export function addMeatOrigin(
  state: Pick<VillageState, 'meatOrigin' | 'freshMeatOrigin'>,
  stock: 'fresh' | 'smoked',
  source: MeatSource,
  kg: number,
): void {
  if (kg <= 0) return;
  const key = stock === 'fresh' ? 'freshMeatOrigin' : 'meatOrigin';
  const origin = state[key] ?? { fishKg: 0, gameKg: 0 };
  state[key] =
    source === 'fish'
      ? { ...origin, fishKg: origin.fishKg + kg }
      : { ...origin, gameKg: origin.gameKg + kg };
}

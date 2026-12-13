import { churchRoofed } from '../buildings/church-roof';
import { isDisused } from '../buildings/disused';
import { kilnCharcoalKg, workshopKilns } from '../crafts/charcoal';
import { villageManorId } from '../people/manor';
import { CAPTURE } from '../rules';
import { villageGoodStock } from '../trade/trade';
import type {
  BuildingGoods,
  CaptureRef,
  Craft,
  CraftRaw,
  Dwelling,
  TradeGood,
  TradeGoods,
  VillageState,
  Workshop,
} from '../types';
import { churchStock } from './church-stores';
import { houseStock, type HouseFood } from './house-stores';

// Zásoby budovy (plán Dobývání budov, Rozhodnutí plánu 4; building-capture.md – Co se vyplení):
// co budova drží ke dni. Obydlí – jídlo domu jako dnes (`houseStock`). Dílna navíc výrobky svého
// řemesla (`CAPTURE.craftGoods`): sdílená zásoba vsi (hrnce, hřivny, uhlí kováře, nástroje, zlato,
// luky) se dělí stejným dílem mezi stojící dílny, které s ní zacházejí a nejsou opuštěné
// (`isDisused`); uhlí uhlíře drží jeho vlastní milíře. Dvorec jídlo, mince a zbroj
// (`CAPTURE.manorGoods`) a zboží řemesel, jejichž stojící dílnu ves nemá (kupované luky, nástroje).
// Kostel svíčky a víno (`churchStock`). Suroviny dílny, které nejsou zboží (`CAPTURE.craftRaw`),
// jsou zvlášť v `raw`.

export const FOOD_GOODS: Readonly<Record<HouseFood, TradeGood>> = {
  grainKg: 'grain',
  legumesKg: 'legumes',
  meatKg: 'meat',
  cheeseKg: 'cheese',
  wineL: 'wine',
};

/** Přičte kladné množství (nulu a zápor vynechá). */
function add<K extends string>(into: Partial<Record<K, number>>, key: K, amount: number): void {
  if (amount > 0) into[key] = (into[key] ?? 0) + amount;
}

/** Dílna obydlí, která se podílí na sdílených zásobách vsi: stojí a nikdo ji neopustil. */
function activeCrafts(state: VillageState): { dwelling: Dwelling; craft: Craft }[] {
  const out: { dwelling: Dwelling; craft: Craft }[] = [];
  for (const dwelling of state.dwellings) {
    if (dwelling.workshop && !isDisused(dwelling))
      out.push({ dwelling, craft: dwelling.workshop.craft });
  }
  return out;
}

/** Řemesla, jejichž dílny se dělí o jednu sdílenou zásobu zboží `good` vsi. */
function sharingCrafts(craft: Craft, good: TradeGood): readonly Craft[] {
  if (good === 'charcoal') return [craft];
  return (Object.keys(CAPTURE.craftGoods) as Craft[]).filter((c) =>
    CAPTURE.craftGoods[c].includes(good),
  );
}

/** Sdílená zásoba vsi, kterou dílny `craft` dělí (kg nebo kusy); uhlí uhlíře sdílené není (milíře). */
function sharedAmount(state: VillageState, day: number, craft: Craft, good: TradeGood): number {
  if (good === 'charcoal')
    return craft === 'smith' ? Math.max(0, state.crafts?.charcoalKg ?? 0) : 0;
  return villageGoodStock(state, good, day);
}

/** Suroviny, které ves drží jednou pro všechny dílny řemesla (ostatní má každá dílna svou). */
const SHARED_RAW: Readonly<Partial<Record<keyof CraftRaw, (state: VillageState) => number>>> = {
  bloomKg: (state) => state.crafts?.bloomKg ?? 0,
  arrowheads: (state) => state.crafts?.arrowheads ?? 0,
};

/** Zásoby dílny a dvorce navíc k jídlu (zboží a suroviny řemesel). */
function craftStock(
  state: VillageState,
  day: number,
  dwelling: Dwelling,
  isManor: boolean,
): BuildingGoods {
  const goods: TradeGoods = {};
  const raw: CraftRaw = {};
  const active = activeCrafts(state);
  // sdílená zásoba (zlato dělí tři řemesla) se dvorci přičte jednou, ne za každé řemeslo
  const heldByManor = new Set<string>();
  const own = dwelling.workshop && !isDisused(dwelling) ? dwelling.workshop : undefined;
  for (const craft of Object.keys(CAPTURE.craftGoods) as Craft[]) {
    for (const good of CAPTURE.craftGoods[craft]) {
      const sharers = sharingCrafts(craft, good);
      const holders = active.filter((a) => sharers.includes(a.craft));
      // uhlí uhlíře: každý uhlíř drží uhlí svých milířů, dvorec po nich nic nedědí
      if (good === 'charcoal' && craft === 'burner') {
        if (own?.craft === 'burner') {
          let kg = 0;
          for (const kiln of workshopKilns(own)) kg += kilnCharcoalKg(kiln);
          add(goods, good, kg);
        }
        continue;
      }
      const total = sharedAmount(state, day, craft, good);
      // zboží řemesla, které ves nemá (kupované), leží ve dvorci
      if (own && own.craft === craft) add(goods, good, total / holders.length);
      else if (isManor && holders.length === 0) {
        const key = good === 'charcoal' ? `${good}:${craft}` : good;
        if (!heldByManor.has(key)) add(goods, good, total);
        heldByManor.add(key);
      }
    }
  }
  for (const craft of Object.keys(CAPTURE.craftRaw) as Craft[]) {
    for (const key of CAPTURE.craftRaw[craft] ?? []) {
      const shared = SHARED_RAW[key];
      if (shared === undefined) {
        // vlastní zásoba dílny (hlína, ruda, klády)
        if (own && own.craft === craft)
          add(raw, key, Math.max(0, own[key as keyof Workshop & keyof CraftRaw] ?? 0));
        continue;
      }
      const holders = active.filter((a) => a.craft === craft);
      const total = Math.max(0, shared(state));
      if (own && own.craft === craft) add(raw, key, total / holders.length);
      else if (isManor && holders.length === 0) add(raw, key, total);
    }
  }
  if (isManor) {
    for (const good of CAPTURE.manorGoods) add(goods, good, villageGoodStock(state, good, day));
  }
  return { goods, ...(Object.keys(raw).length > 0 ? { raw } : {}) };
}

/** Druh budovy pro pořadí a kroniku (`CAPTURE.npcOrder`). */
export type BuildingKind = 'church' | 'manor' | 'workshop' | 'dwelling';

/** Druh budovy `ref`: kostel, dvorec vsi, dílna (obydlí s dílnou), jinak obydlí. */
export function buildingKind(state: VillageState, ref: CaptureRef): BuildingKind {
  if (ref.kind === 'church') return 'church';
  if (villageManorId(state) === ref.dwellingId) return 'manor';
  const dwelling = state.dwellings.find((d) => d.id === ref.dwellingId);
  return dwelling?.workshop ? 'workshop' : 'dwelling';
}

/**
 * Stojící budovy, do kterých se dá vejít (obydlí, dílny, dvorec; kostel se střechou), v pořadí
 * `CAPTURE.npcOrder`, v každém druhu podle id.
 */
export function enterableBuildings(state: VillageState): CaptureRef[] {
  const all: CaptureRef[] = [
    ...(state.churches ?? [])
      .filter((c) => churchRoofed(c))
      .map((c): CaptureRef => ({ kind: 'church', churchId: c.id })),
    ...state.dwellings.map((d): CaptureRef => ({ kind: 'dwelling', dwellingId: d.id })),
  ];
  const rank = (ref: CaptureRef): number => CAPTURE.npcOrder.indexOf(buildingKind(state, ref));
  const id = (ref: CaptureRef): number => (ref.kind === 'church' ? ref.churchId : ref.dwellingId);
  return all.sort((a, b) => rank(a) - rank(b) || id(a) - id(b));
}

/**
 * Zásoby budovy `ref` ke dni `day`; budova, která nestojí, nedrží nic. `opts.keptGrainKg` – zrno,
 * které lidé odnesli při útěku (`JourneyState.keptGrain`), se z obilí obydlí odečte (`houseStock`);
 * `opts.withoutSeed` – bez osiva (jako plenění domu).
 */
export function buildingStock(
  state: VillageState,
  day: number,
  ref: CaptureRef,
  opts: { keptGrainKg?: number; withoutSeed?: true } = {},
): BuildingGoods {
  if (ref.kind === 'church') {
    const church = state.churches?.find((c) => c.id === ref.churchId);
    if (!church) return { goods: {} };
    const stock = churchStock(state, day, ref.churchId);
    const goods: TradeGoods = {};
    add(goods, 'wax', stock.waxKg);
    add(goods, 'wine', stock.wineL);
    return { goods };
  }
  const dwelling = state.dwellings.find((d) => d.id === ref.dwellingId);
  if (!dwelling) return { goods: {} };
  const food = houseStock(state, day, dwelling.id, opts);
  const goods: TradeGoods = {};
  for (const key of Object.keys(FOOD_GOODS) as HouseFood[]) add(goods, FOOD_GOODS[key], food[key]);
  const crafts = craftStock(state, day, dwelling, villageManorId(state) === dwelling.id);
  for (const good of Object.keys(crafts.goods) as TradeGood[]) {
    add(goods, good, crafts.goods[good] ?? 0);
  }
  return { goods, ...(crafts.raw ? { raw: crafts.raw } : {}) };
}

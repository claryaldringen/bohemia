import { outOfUse } from '../buildings/disused';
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
// luky) se dělí stejným dílem mezi stojící dílny, které s ní zacházejí a nejsou obsazené ani
// opuštěné (`outOfUse`); uhlí uhlíře drží jeho vlastní milíře. Dvorec jídlo, mince a zbroj
// (`CAPTURE.manorGoods`) a zboží řemesel, jejichž stojící dílnu ves nemá (kupované luky, nástroje).
// Kostel svíčky a víno (`churchStock`). Suroviny dílny, které nejsou zboží (`CAPTURE.craftRaw`),
// jsou zvlášť v `raw`. Obsazená budova drží, co v ní zůstalo (`captured.held`).

const FOOD_GOODS: Readonly<Record<HouseFood, TradeGood>> = {
  grainKg: 'grain',
  legumesKg: 'legumes',
  meatKg: 'meat',
  cheeseKg: 'cheese',
  wineL: 'wine',
};

/** Kopie zásob budovy (výsledek nesmí sdílet objekty se stavem vsi). */
function copyGoods(src: BuildingGoods): BuildingGoods {
  return { goods: { ...src.goods }, ...(src.raw ? { raw: { ...src.raw } } : {}) };
}

/** Přičte kladné množství (nulu a zápor vynechá). */
function add<K extends string>(into: Partial<Record<K, number>>, key: K, amount: number): void {
  if (amount > 0) into[key] = (into[key] ?? 0) + amount;
}

/** Dílna obydlí, která se podílí na sdílených zásobách vsi: stojí a nikdo ji neobsadil ani neopustil. */
function activeCrafts(state: VillageState): { dwelling: Dwelling; craft: Craft }[] {
  const out: { dwelling: Dwelling; craft: Craft }[] = [];
  for (const dwelling of state.dwellings) {
    if (dwelling.workshop && !outOfUse(dwelling))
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
  const own = dwelling.workshop && !outOfUse(dwelling) ? dwelling.workshop : undefined;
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

/**
 * Zásoby budovy `ref` ke dni `day`. Obsazená budova – kopie `captured.held`; budova, která nestojí,
 * nedrží nic. `opts.keptGrainKg` – zrno, které lidé odnesli při útěku (`BuildingCaptured.keptGrainKg`),
 * se z obilí obydlí odečte (`houseStock`).
 */
export function buildingStock(
  state: VillageState,
  day: number,
  ref: CaptureRef,
  opts: { keptGrainKg?: number } = {},
): BuildingGoods {
  if (ref.kind === 'church') {
    const church = state.churches?.find((c) => c.id === ref.churchId);
    if (!church) return { goods: {} };
    if (church.captured) return copyGoods(church.captured.held);
    const stock = churchStock(state, day, ref.churchId);
    const goods: TradeGoods = {};
    add(goods, 'wax', stock.waxKg);
    add(goods, 'wine', stock.wineL);
    return { goods };
  }
  const dwelling = state.dwellings.find((d) => d.id === ref.dwellingId);
  if (!dwelling) return { goods: {} };
  if (dwelling.captured) return copyGoods(dwelling.captured.held);
  const food = houseStock(state, day, dwelling.id, opts);
  const goods: TradeGoods = {};
  for (const key of Object.keys(FOOD_GOODS) as HouseFood[]) add(goods, FOOD_GOODS[key], food[key]);
  const crafts = craftStock(state, day, dwelling, villageManorId(state) === dwelling.id);
  for (const good of Object.keys(crafts.goods) as TradeGood[]) {
    add(goods, good, crafts.goods[good] ?? 0);
  }
  return { goods, ...(crafts.raw ? { raw: crafts.raw } : {}) };
}

import { CAPTURE } from '../rules';
import type { Craft, CraftRaw, CraftStocks, VillageState, Workshop } from '../types';

// Suroviny dílny, které nejsou zboží (plán Dobývání budov, Rozhodnutí plánu 5): hlína, ruda a klády
// má každá dílna u sebe, houbu a hroty drží ves jednou v zásobách řemesel (`crafts`).

/** Suroviny, které leží v dílně (ostatní jsou ve `VillageState.crafts`). */
const WORKSHOP_RAW = ['clayKg', 'oreKg', 'timber'] as const;
type WorkshopRawKey = (typeof WORKSHOP_RAW)[number];

/** Suroviny zásob řemesel (houba a hroty). */
const CRAFT_STOCK_RAW = ['bloomKg', 'arrowheads'] as const;
type StockRawKey = (typeof CRAFT_STOCK_RAW)[number];

/** Prázdné zásoby řemesel pro ves, která je ještě nemá. */
function ensureCrafts(state: VillageState): CraftStocks {
  return (state.crafts ??= { charcoalKg: 0, potteryKg: 0 });
}

/**
 * Ubere suroviny dílny budovy `dwellingId` (hlína, ruda, klády z dílny; houba a hroty z `crafts`),
 * nejvýš co je; vrátí ubrané. Mutuje stav.
 */
export function takeCraftRaw(state: VillageState, dwellingId: number, raw: CraftRaw): CraftRaw {
  const taken: CraftRaw = {};
  const workshop = state.dwellings.find((d) => d.id === dwellingId)?.workshop;
  for (const key of WORKSHOP_RAW) {
    const want = raw[key] ?? 0;
    if (!(want > 0) || !workshop) continue;
    const have = Math.max(0, workshop[key as keyof Workshop & WorkshopRawKey] ?? 0);
    const kg = Math.min(want, have);
    if (kg <= 0) continue;
    (workshop as Record<WorkshopRawKey, number | undefined>)[key] = have - kg;
    taken[key] = kg;
  }
  for (const key of CRAFT_STOCK_RAW) {
    const want = raw[key] ?? 0;
    const have = Math.max(0, state.crafts?.[key as StockRawKey] ?? 0);
    const amount = Math.min(want, have);
    if (!(amount > 0)) continue;
    state.crafts![key] = have - amount;
    taken[key] = amount;
  }
  return taken;
}

/** Řemeslo, které drží surovinu `key` dílny (první v `CAPTURE.craftRaw`). */
function craftOf(key: WorkshopRawKey): Craft | undefined {
  return (Object.keys(CAPTURE.craftRaw) as Craft[]).find((c) => CAPTURE.craftRaw[c]?.includes(key));
}

/**
 * Kořist doma: houba a hroty do `crafts`, hlína, ruda a klády do první stojící dílny řemesla
 * z `CAPTURE.craftRaw` (podle id); ves bez takové dílny je uloží do `rawStore` – počkají na dílnu
 * (Předletové rozhodnutí F1). Vrátí přidané. Mutuje stav.
 */
export function addCraftRaw(state: VillageState, raw: CraftRaw): CraftRaw {
  const added: CraftRaw = {};
  for (const key of CRAFT_STOCK_RAW) {
    const amount = raw[key] ?? 0;
    if (!(amount > 0)) continue;
    const crafts = ensureCrafts(state);
    crafts[key] = (crafts[key] ?? 0) + amount;
    added[key] = amount;
  }
  for (const key of WORKSHOP_RAW) {
    const amount = raw[key] ?? 0;
    if (!(amount > 0)) continue;
    const craft = craftOf(key);
    const target = [...state.dwellings]
      .sort((a, b) => a.id - b.id)
      .find((d) => d.workshop?.craft === craft)?.workshop;
    if (target) target[key] = (target[key] ?? 0) + amount;
    else {
      const store = (state.rawStore ??= {});
      store[key] = (store[key] ?? 0) + amount;
    }
    added[key] = amount;
  }
  return added;
}

/**
 * Nově postavená dílna `workshop` si vezme z `rawStore` suroviny svého řemesla (hlína, ruda,
 * klády). Mutuje stav i dílnu.
 */
export function claimStoredRaw(state: VillageState, workshop: Workshop): void {
  const store = state.rawStore;
  if (!store) return;
  for (const key of WORKSHOP_RAW) {
    const amount = store[key] ?? 0;
    if (!(amount > 0) || craftOf(key) !== workshop.craft) continue;
    workshop[key] = (workshop[key] ?? 0) + amount;
    delete store[key];
  }
  if (Object.keys(store).length === 0) delete state.rawStore;
}

import type { ObstacleLayer } from '../../landscape';
import { affordability, BUILD_COSTS, villageStock, type Affordability } from '../buildings/costs';
import { occupants } from './people';
import type { BuildableDwellingType, Construction, VillageState } from '../types';
import { addLogs } from '../forest/wood';

// Nový dům domácnosti (migration.md – Přestěhování domácnosti, demolition.md – Správce): domácnost
// si postaví nový dům jinde ve vsi a po dostavění se do něj přestěhuje. Stavba je běžná stavba
// obydlí (`kind: 'dwelling'`) s `relocates` = id domácnosti – ze společné práce vsi, bez lidí
// k osídlení. Dnes ji zakládá jen správce (`startReplacement` s `replaces`) a starý dům po
// přestěhování zbourá; rozestavěné přestěhování ze starší vsi (bez `replaces`) nechá starý dům
// stát prázdný (dál ho řeší běžná pravidla – osídlení, chátrání, rozpad).

/** Domácnosti, které si právě staví nový dům (id jejich obydlí). */
export function relocatingHouseholds(state: Pick<VillageState, 'constructions'>): Set<number> {
  const households = new Set<number>();
  for (const c of state.constructions) if (c.relocates !== undefined) households.add(c.relocates);
  return households;
}

/** Rozestavěné přestěhování domácnosti `householdId`, nebo undefined. */
export function relocationOf(
  state: Pick<VillageState, 'constructions'>,
  householdId: number,
): Construction | undefined {
  return state.constructions.find((c) => c.relocates === householdId);
}

/**
 * Proč se domácnost obydlí `householdId` teď přestěhovat nemůže: obydlí neexistuje nebo v něm
 * nikdo nebydlí (`no-household`), domácnost si nový dům už staví (`relocating`), nebo svůj dům
 * právě přestavuje (`rebuilding` – přestavba jde ze stejné práce vsi). Null = přestěhovat se může.
 */
export type RelocationBlock = 'no-household' | 'relocating' | 'rebuilding';

export function relocationBlock(state: VillageState, householdId: number): RelocationBlock | null {
  if (!state.dwellings.some((d) => d.id === householdId)) return 'no-household';
  if (occupants(state, householdId).length === 0) return 'no-household';
  if (relocationOf(state, householdId)) return 'relocating';
  if (state.constructions.some((c) => c.kind === 'rebuild' && c.dwellingId === householdId)) {
    return 'rebuilding';
  }
  return null;
}

/**
 * Má ves na nový dům domácnosti suroviny předem? Stejná cena jako u obydlí (`BUILD_COSTS` – jen dřevo; lidi k osídlení
 * nechce nic, demolition.md); domácnost už existuje, jen si staví nový dům (migration.md, návrh Clauda).
 */
export function replacementAffordability(
  state: VillageState,
  type: BuildableDwellingType,
  obstacles?: ObstacleLayer | null,
): Affordability {
  return affordability(villageStock(state, obstacles), BUILD_COSTS[type].upfront);
}

/**
 * Dostavěné přestěhování (krok simulace – dokončené stavby): obyvatelé domácnosti `c.relocates`
 * se přestěhují do nového obydlí `dwellingId` (mutuje stav). Když domácnost mezitím zanikla
 * (vymřela, sloučila se se sousedy), nikdo se nestěhuje – nové obydlí je prázdné a osídlí ho
 * ještě týž den rodina ženatého syna nebo svobodný syn jako každé prázdné obydlí (kinship.md).
 * Stěhuje se celá domácnost – manželé i rodiče s dětmi zůstanou spolu.
 */
export function moveRelocatedHousehold(
  state: VillageState,
  day: number,
  c: Construction,
  dwellingId: number,
): void {
  const from = c.relocates;
  if (from === undefined) return;
  const movers = occupants(state, from);
  if (movers.length === 0) return;
  for (const p of movers) p.dwellingId = dwellingId;
  state.chronicle.push({
    day,
    kind: 'household-relocated',
    fromDwellingId: from,
    toDwellingId: dwellingId,
  });
}

/**
 * Dřevo zrušené stavby se vrátí na hromadu (mutuje stav): klády, které vzala z hromady, a stromy,
 * které pro ni už skáceli – bez té části dřeva, která se podle odvedené práce už zabudovala
 * (`trees × done / cost`, zaokrouhleno dolů; Martin 23. 10. 2026: „nespotřebované suroviny se
 * vrátí“). Neskácené vyhrazené stromy se zrušením stavby uvolní samy.
 */
export function returnConstructionWood(state: VillageState, c: Construction): void {
  // plot dvora nového dvorce se do zrušení nestavěl – jeho dřevo se vrací celé
  if (c.manorFence)
    addLogs(state, c.manorFence.wood.fromPile + c.manorFence.wood.felled, c.position);
  if (!c.wood) return;
  const progress = c.cost > 0 ? Math.min(1, c.done / c.cost) : 0;
  const builtIn = Math.floor(c.wood.trees * progress);
  addLogs(state, Math.max(0, c.wood.fromPile + c.wood.felled - builtIn), c.position);
}

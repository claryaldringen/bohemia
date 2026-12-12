import { gateClosed, gateUsable } from '../village/fortification';
import type { VillageState } from '../village/types';

// Brány jinak, než jak je ves nechala (fortifications.md – Kdo zavírá bránu; plán
// 2026-12-12-gate-control – Rozhodnutí plánu 4 a 5): lidé rodu, kterému ves patří, projdou
// zavřenou branou vlastní vsi (`withGatesOpen`), správce zavře brány ve výpravě útočníka dřív, než
// ves jeho rozhodnutí použije (`withGatesShut`). Kopie jen pro čtení (mřížka pochodu, boj) – sdílí
// se stavem vsi vše kromě opevnění; paměť podle identity stavu, takže paměť mřížek (`MarchGridMemo`,
// klíč podle identity vsi) dál funguje.

const opened = new WeakMap<VillageState, VillageState>();
const shut = new WeakMap<VillageState, VillageState>();

/** Má ves aspoň jednu stojící zavřenou bránu? */
export function hasClosedGate(state: Pick<VillageState, 'fortifications'>): boolean {
  return (state.fortifications ?? []).some((f) => f.gates.some(gateClosed));
}

/** Ves se všemi branami otevřenými – bez zavřené brány tentýž stav. Vstup nemění. */
export function withGatesOpen(state: VillageState): VillageState {
  if (!hasClosedGate(state)) return state;
  const known = opened.get(state);
  if (known) return known;
  const copy: VillageState = {
    ...state,
    fortifications: state.fortifications!.map((f) => ({
      ...f,
      gates: f.gates.map((g) => {
        if (g.closed === undefined) return g;
        const open = { ...g };
        delete open.closed;
        return open;
      }),
    })),
  };
  opened.set(state, copy);
  return copy;
}

/**
 * Ves se všemi použitelnými branami zavřenými (otevřené zavřel správce – `closed: 'steward'`, jako
 * událost `steward-gates` – `stewardGates`) – bez otevřené použitelné brány tentýž stav. Vstup
 * nemění.
 */
export function withGatesShut(state: VillageState): VillageState {
  const forts = state.fortifications ?? [];
  if (!forts.some((f) => f.gates.some((g) => g.closed === undefined && gateUsable(f, g)))) {
    return state;
  }
  const known = shut.get(state);
  if (known) return known;
  const copy: VillageState = {
    ...state,
    fortifications: forts.map((f) => ({
      ...f,
      gates: f.gates.map((g) =>
        g.closed === undefined && gateUsable(f, g) ? { ...g, closed: 'steward' as const } : g,
      ),
    })),
  };
  shut.set(state, copy);
  return copy;
}

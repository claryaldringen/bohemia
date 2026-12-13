import { applyChurchPlunder } from '../disasters/church-fire';
import { applyHousePlunder } from '../../war/plunder-apply';
import { kilnCharcoalKg, workshopKilns } from '../crafts/charcoal';
import { takeCraftRaw } from '../crafts/craft-raw';
import { addGood, villageGoodStock } from '../trade/trade';
import { TRADE_GOODS } from '../trade/goods';
import type {
  CaptureRef,
  ChronicleEvent,
  CraftRaw,
  TradeGood,
  TradeGoods,
  VillageState,
} from '../types';
import { buildingKind } from './building-stores';
import type { HouseStock } from './house-stores';

// Schránka vzatého vybavení budovy (plán Dobývání budov – Úloha 1; building-capture.md – Vybavení
// budovy): výprava napsala vsi, co z budovy odvezla nebo snědla – ves o to přijde a zapíše to do
// kroniky. Ubere jen ze zdrojů, ze kterých `buildingStock` budovu počítá, nejvýš co tam je.

/** Z budovy `building` vzala výprava `journeyId` zboží `goods` a suroviny `raw`; `eaten` – snědli to. */
export interface BuildingTaken {
  journeyId: string;
  building: CaptureRef;
  goods: TradeGoods;
  raw?: CraftRaw;
  eaten?: true;
  /** Jméno velitele výpravy (kronika útočníka); chybí – neznámé. */
  leader?: string;
}

type TakenEvent = Extract<ChronicleEvent, { kind: 'building-taken' }>;

/** Technická mez, ne pravidlo: šum plovoucí čárky. */
const EPS = 1e-9;

/** Jídlo obydlí (zboží → pole `HouseStock`). */
const HOUSE_GOOD: Readonly<Partial<Record<TradeGood, keyof HouseStock>>> = {
  grain: 'grainKg',
  legumes: 'legumesKg',
  meat: 'meatKg',
  cheese: 'cheeseKg',
  wine: 'wineL',
};

/** Uhlí z milířů dílny uhlíře: ubere nejvýš `kg` (po milířích), vrátí ubrané. Mutuje stav. */
function takeKilnCharcoal(state: VillageState, dwellingId: number, kg: number): number {
  const workshop = state.dwellings.find((d) => d.id === dwellingId)?.workshop;
  if (workshop?.craft !== 'burner') return 0;
  let left = kg;
  for (const kiln of workshopKilns(workshop)) {
    if (left <= 0) break;
    const have = kilnCharcoalKg(kiln);
    const part = Math.min(left, have);
    if (part <= 0) continue;
    kiln.charcoalKg = have - part;
    left -= part;
  }
  return kg - left;
}

/**
 * Ves se dozvěděla, co z budovy odvezli nebo snědli (`building-taken`): ubude ze zásob vsi a z dílny
 * budovy, nejvýš co tam je. Vrací zápis do kroniky s tím, co opravdu ubylo (nic, nebo budova
 * nestojí – žádný). Zrno jen mimo zapečetěné jámy. Mutuje stav.
 */
export function applyBuildingTaken(
  state: VillageState,
  day: number,
  body: BuildingTaken,
): ChronicleEvent[] {
  const ref = body.building;
  const stands =
    ref.kind === 'church'
      ? (state.churches ?? []).some((c) => c.id === ref.churchId)
      : state.dwellings.some((d) => d.id === ref.dwellingId);
  if (!stands) return [];
  const what = buildingKind(state, ref);
  const goods: TradeGoods = {};
  const food: HouseStock = { grainKg: 0, legumesKg: 0, meatKg: 0, cheeseKg: 0, wineL: 0 };
  let wax = 0;
  for (const good of TRADE_GOODS) {
    const want = body.goods[good] ?? 0;
    if (!(want > 0)) continue;
    if (ref.kind === 'church') {
      if (good === 'wax') wax = want;
      else if (good === 'wine') food.wineL = want;
      continue;
    }
    const key = HOUSE_GOOD[good];
    if (key) {
      food[key] = want;
    } else if (
      good === 'charcoal' &&
      what === 'workshop' &&
      dwellingCraft(state, ref) === 'burner'
    ) {
      const kg = takeKilnCharcoal(state, ref.dwellingId, want);
      if (kg > EPS) goods[good] = kg;
    } else if (good === 'charcoal') {
      const kg = Math.min(want, Math.max(0, state.crafts?.charcoalKg ?? 0));
      if (kg > EPS) {
        state.crafts!.charcoalKg -= kg;
        goods[good] = kg;
      }
    } else {
      const amount = Math.min(want, villageGoodStock(state, good, day));
      if (amount > EPS) {
        addGood(state, good, -amount, day);
        goods[good] = amount;
      }
    }
  }
  if (ref.kind === 'church') {
    const event = applyChurchPlunder(state, day, {
      journeyId: body.journeyId,
      churchId: ref.churchId,
      waxKg: wax,
      wineL: food.wineL,
    })[0];
    if (event?.kind === 'church-plundered') {
      if (event.waxKg > EPS) goods.wax = event.waxKg;
      if (event.wineL > EPS) goods.wine = event.wineL;
    }
  } else {
    // zápis kroniky domu se zahodí – kronika má vlastní řádek `building-taken`
    const event = applyHousePlunder(state, day, {
      journeyId: body.journeyId,
      dwellingId: ref.dwellingId,
      food,
    })[0];
    if (event?.kind === 'house-plundered') {
      for (const good of Object.keys(HOUSE_GOOD) as TradeGood[]) {
        const amount = event.food[HOUSE_GOOD[good]!];
        if (amount > EPS) goods[good] = amount;
      }
    }
  }
  const raw =
    ref.kind === 'dwelling' && body.raw ? takeCraftRaw(state, ref.dwellingId, body.raw) : {};
  const rawTaken = Object.fromEntries(
    Object.entries(raw).filter(([, v]) => (v ?? 0) > EPS),
  ) as CraftRaw;
  const hasRaw = Object.keys(rawTaken).length > 0;
  if (Object.keys(goods).length === 0 && !hasRaw) return [];
  return [
    {
      day,
      kind: 'building-taken',
      building: { ...ref },
      what,
      goods,
      ...(hasRaw ? { raw: rawTaken } : {}),
      ...(body.eaten ? { eaten: true as const } : {}),
    },
  ];
}

/** Řemeslo dílny budovy (jen pro obydlí). */
function dwellingCraft(state: VillageState, ref: CaptureRef): string | undefined {
  return ref.kind === 'dwelling'
    ? state.dwellings.find((d) => d.id === ref.dwellingId)?.workshop?.craft
    : undefined;
}

/**
 * Zápisy téhož dne, budovy a druhu (odvezeno / snědeno) sečte do jednoho (první na svém místě) –
 * kronika má za den a budovu jeden řádek. Ostatní zápisy beze změny.
 */
export function mergeBuildingTaken(events: readonly ChronicleEvent[]): ChronicleEvent[] {
  const out: ChronicleEvent[] = [];
  const first = new Map<string, TakenEvent>();
  for (const e of events) {
    if (e.kind !== 'building-taken') {
      out.push(e);
      continue;
    }
    const id = e.building.kind === 'church' ? e.building.churchId : e.building.dwellingId;
    const key = `${e.day}:${e.building.kind}:${id}:${e.eaten ? 'e' : 't'}`;
    const same = first.get(key);
    if (same) {
      for (const good of Object.keys(e.goods) as TradeGood[]) {
        same.goods[good] = (same.goods[good] ?? 0) + (e.goods[good] ?? 0);
      }
      for (const k of Object.keys(e.raw ?? {}) as (keyof CraftRaw)[]) {
        same.raw ??= {};
        same.raw[k] = (same.raw[k] ?? 0) + (e.raw?.[k] ?? 0);
      }
      continue;
    }
    const copy: TakenEvent = {
      ...e,
      building: { ...e.building },
      goods: { ...e.goods },
      ...(e.raw ? { raw: { ...e.raw } } : {}),
    };
    first.set(key, copy);
    out.push(copy);
  }
  return out;
}

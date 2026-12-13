import { addMacro, noMacroGoods, type MacroGoods } from '../domain/vassalage/macro';
import type { MacroSpare } from '../domain/vassalage/macro';
import type { HouseVillage } from '../domain/vassalage/transport';
import { domainBalance, houseSpare } from '../domain/vassalage/transport';
import { villageBalance } from '../domain/vassalage/spare';
import { stockGrowth, sumSpare, villageInventory } from '../domain/vassalage/stock';
import { dateOfDayIndex } from '../domain/calendar';
import type { VillageState } from '../domain/village/types';
import type { HouseRepository } from './houses';
import type { SettlementRepository } from './settlements';
import type { VassalageRepository } from './vassalages';
import { routeStages, type RouteMapDeps } from './nearby';
import { shipmentRiver } from './shipments';
import type { VillageRepository, VillageYearLog } from './villages';
import type { WorldDirectory } from './world-directory';

// Výhled „kolik můžu postrádat“ pro formulář podmínek (vassalage.md – Výhled): počítá se jen na
// vyžádání (načítá stavy všech vsí rodu), ne v každém pohledu na panel.

/** `caravans` – fakta map cesty do cílové vsi (`routeStages`); chybí – typické mapy. */
export interface HouseSpareDeps extends RouteMapDeps {
  houses: Pick<HouseRepository, 'activeOf' | 'byId'>;
  settlements: Pick<SettlementRepository, 'listActive'>;
  villages: Pick<VillageRepository, 'listBySettlement' | 'find'>;
  worldDirectory: Pick<WorldDirectory, 'entriesOf'>;
  vassalages: Pick<VassalageRepository, 'activeOf'>;
  /** Seed světa – řeka kostry k cíli (člun doveze víc); chybí = po zemi. */
  worldSeed?: number;
}

export type HouseSpareResult = { ok: true; spare: MacroSpare } | { ok: false; reason: string };

const NO_HOUSE = 'Nemáš živý rod.';
const NO_TARGET = 'Cíl dávky nenalezen.';

/**
 * Výhled hráčova rodu pro dávku rodu `toHouseId` (pána): součet přebytků vsí rodu omezený dopravou
 * do cílové vsi pána (`targetVillageId`, jinak jeho sídelní ves), bez toho, co rod už odvádí jiným
 * pánům. Dohodu s `toHouseId` samotným do závazků nepatří – právě se sjednává.
 */
export async function houseSpareOutlook(
  deps: HouseSpareDeps,
  input: { playerId: string; toHouseId: string; targetVillageId?: string },
): Promise<HouseSpareResult> {
  const own = await deps.houses.activeOf(input.playerId);
  if (!own) return { ok: false, reason: NO_HOUSE };
  const lord = await deps.houses.byId(input.toHouseId);
  const [entry] = await deps.worldDirectory.entriesOf([input.toHouseId]);
  if (!lord || !entry) return { ok: false, reason: NO_TARGET };

  // cílové políčko: mapa cílové vsi, jinak sídelní sídlo pána (ves k ní neznámá – mapa typická)
  let cell = { x: entry.seat.x, y: entry.seat.y };
  let targetVillageId: string | undefined;
  if (input.targetVillageId !== undefined && lord.playerId !== null) {
    const village = await deps.villages.find(input.targetVillageId);
    const settlement = (await deps.settlements.listActive(lord.playerId)).find(
      (s) => s.id === village?.settlementId,
    );
    if (!settlement?.worldCell) return { ok: false, reason: NO_TARGET };
    cell = { x: settlement.worldCell.x, y: settlement.worldCell.y };
    targetVillageId = input.targetVillageId;
  }

  const villages: HouseVillage[] = [];
  for (const settlement of await deps.settlements.listActive(input.playerId)) {
    if (!settlement.worldCell) continue;
    for (const village of await deps.villages.listBySettlement(settlement.id)) {
      const from = { x: settlement.worldCell.x, y: settlement.worldCell.y };
      const stages = await routeStages(deps, {
        from,
        to: cell,
        ...(targetVillageId === undefined ? {} : { targetVillageId }),
        home: village.state,
      });
      villages.push({ state: village.state, stages, river: shipmentRiver(deps, from, cell) });
    }
  }

  const commitments = await tributeOwed(deps, own.id, input.toHouseId);
  return { ok: true, spare: houseSpare(villages, commitments) };
}

/** Roční dávky, které rod `houseId` odvádí jiným pánům než `exceptLord` (makrokomodity, lidé, robota). */
async function tributeOwed(
  deps: Pick<HouseSpareDeps, 'vassalages'>,
  houseId: string,
  exceptLord: string | null,
): Promise<MacroGoods & Pick<MacroSpare, 'people' | 'laborDays'>> {
  let goods: MacroGoods = noMacroGoods();
  const people = { families: 0, men: 0, women: 0 };
  let laborDays = 0;
  for (const v of await deps.vassalages.activeOf(houseId)) {
    if (v.vassalHouseId !== houseId || v.lordHouseId === exceptLord) continue;
    const tribute = v.terms.tribute;
    if (!tribute) continue;
    goods = addMacro(goods, tribute);
    people.families += tribute.people.families;
    people.men += tribute.people.men;
    people.women += tribute.people.women;
    laborDays += tribute.laborDays;
  }
  return { ...goods, people, laborDays };
}

/**
 * Režim záložky Doména: `stock` – zásoba nad pojistku (dnes, i se schodkem), `yearly` – roční
 * přírůstek vsí za vybraný rok (rozdíl skutečných zásob – `villageInventory`, `stockGrowth`).
 */
export type DomainSpareMode = 'stock' | 'yearly';

/** Bilance jedné vsi domény (řádek záložky Doména); `null` = za vybraný rok nejsou záznamy. */
export interface DomainVillageSpare {
  villageId: string;
  name: string;
  spare: MacroSpare | null;
}

/**
 * Výsledek záložky Doména; v režimu `yearly` navíc vybraný rok `year` a letošní rok `currentYear`
 * (výběr roku – letošek a roky před ním).
 */
export type DomainSpareResult =
  | {
      ok: true;
      mode: DomainSpareMode;
      spare: MacroSpare | null;
      villages: DomainVillageSpare[];
      year?: number;
      currentYear?: number;
    }
  | { ok: false; reason: string };

/** Porty záložky Doména – k vsím rodu i deník vsí (roční přírůstek). */
export interface DomainSpareDeps extends Pick<
  HouseSpareDeps,
  'houses' | 'settlements' | 'villages' | 'vassalages'
> {
  villageYears: Pick<VillageYearLog, 'stocksOf'>;
}

/**
 * Bilance domény hráčova rodu (záložka Doména – Martin 13. 12. 2026): řádek každé živé vsi rodu
 * (seřazené podle jména a id, vymřelé a opuštěné vsi chybí) a součet. Počítá se jen na vyžádání.
 *
 * - `stock` – bilance vsí (`villageBalance` – jako `villageSpare`, ale se schodkem místo nuly)
 *   a součet bilancí po odečtení dávek, které rod odvádí pánům (dávky se odečítají jen ze součtu,
 *   řádky vsí jsou hrubé). Vazalové se nepřičítají.
 * - `yearly` – roční přírůstek vsí za rok `year` (Martin 13. 12. 2026: „spočítej přírůstek obce za
 *   rok – to nejlíp značí ekonomickou výkonnost“): zásoby na konci roku − na konci předchozího roku
 *   z deníku vsí; letošek (`year` chybí nebo není v minulosti) = dnešní zásoby − konec loňska
 *   („letos zatím“). Ves bez obou záznamů má `null`, součet je přírůstek vsí s údaji (`null`, když
 *   žádná nemá). Dávky se neodečítají – už odešly ze zásob. Letošní rok je rok dne `today`, chybí –
 *   rok nejpozději dopočtené vsi.
 */
export async function domainSpareOutlook(
  deps: DomainSpareDeps,
  input: { playerId: string; mode?: DomainSpareMode; year?: number; today?: number },
): Promise<DomainSpareResult> {
  const mode = input.mode ?? 'stock';
  const own = await deps.houses.activeOf(input.playerId);
  if (!own) return { ok: false, reason: NO_HOUSE };
  const all: { id: string; name: string; state: VillageState }[] = [];
  for (const settlement of await deps.settlements.listActive(input.playerId)) {
    for (const village of await deps.villages.listBySettlement(settlement.id)) {
      all.push({ id: village.id, name: village.name, state: village.state });
    }
  }
  const live = all
    .filter((v) => v.state.extinctDay === undefined && v.state.abandonedDay === undefined)
    .sort((a, b) => a.name.localeCompare(b.name, 'cs') || a.id.localeCompare(b.id));
  if (mode === 'yearly') return { ok: true, ...(await yearlyGrowth(deps, live, input)) };
  const total = domainBalance(
    all.map((v) => ({ state: v.state })),
    await tributeOwed(deps, own.id, null),
  );
  return {
    ok: true,
    mode,
    spare: total,
    villages: live.map((v) => ({
      villageId: v.id,
      name: v.name,
      spare: villageBalance(v.state, v.state.lastDay),
    })),
  };
}

/** Roční přírůstek živých vsí `live` za vybraný rok (režim `yearly` – `domainSpareOutlook`). */
async function yearlyGrowth(
  deps: Pick<DomainSpareDeps, 'villageYears'>,
  live: readonly { id: string; name: string; state: VillageState }[],
  input: { year?: number; today?: number },
): Promise<Omit<Extract<DomainSpareResult, { ok: true }>, 'ok'>> {
  const lastDay = input.today ?? live.reduce((max, v) => Math.max(max, v.state.lastDay), 0);
  const currentYear = dateOfDayIndex(lastDay).year;
  const year =
    input.year !== undefined && Number.isInteger(input.year) && input.year < currentYear
      ? input.year
      : currentYear;
  const rows =
    live.length > 0
      ? await deps.villageYears.stocksOf(
          live.map((v) => v.id),
          year - 1,
          year,
        )
      : [];
  const stockAt = new Map(rows.map((r) => [`${r.villageId}:${r.year}`, r.stock]));
  const villages = live.map((v): DomainVillageSpare => {
    const before = stockAt.get(`${v.id}:${year - 1}`);
    // letos zatím: dnešní zásoby vsi; minulý rok: uložené zásoby z konce roku
    const now =
      year === currentYear
        ? villageInventory(v.state, v.state.lastDay)
        : stockAt.get(`${v.id}:${year}`);
    return {
      villageId: v.id,
      name: v.name,
      spare: before && now ? stockGrowth(now, before) : null,
    };
  });
  const known = villages.flatMap((v) => (v.spare ? [v.spare] : []));
  return {
    mode: 'yearly',
    spare: known.length > 0 ? sumSpare(known) : null,
    villages,
    year,
    currentYear,
  };
}

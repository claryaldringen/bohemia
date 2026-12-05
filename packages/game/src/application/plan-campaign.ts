import { TOTAL_GAME_DAYS, type WorldClock } from '../domain/calendar';
import { insideWorld } from '../domain/world/skeleton/border';
import type { Landscape } from '../domain/landscape';
import {
  armyStrength,
  campaignSupplies,
  foodDays,
  houseProtectedUntil,
  lineCandidates,
  lineManStrength,
  musterOf,
  protectedReason,
  protectionDaysLeft,
  villageProtected,
  villagerStrength,
  WAR,
  type CampaignPlace,
  type CampaignTarget,
  type CampaignVillage,
  type SupplyPlan,
  type SurrenderOrder,
} from '../domain/war';
import { cellKey, MissingData, tickContext, type TickContext } from '../domain/war/campaign-tick';
import type { CampaignMap, CampaignWorld } from '../domain/war/campaign-types';
import type { MarchGridMemo } from '../domain/war/march-grid';
import { routeLeg } from '../domain/war/movement';
import { worldRoute } from '../domain/war/world-route';
import { craftCoverage } from '../domain/village/crafts/crafts';
import { villageGate } from '../domain/village/people/departure';
import { isLineMan } from '../domain/village/people/dynasty';
import { villageHorses } from '../domain/village/livestock/horses';
import { villageHappiness } from '../domain/village/people/happiness';
import { ageYears } from '../domain/village/people/people';
import { deriveSeed } from '../domain/landscape/random';
import { isVillageAbandoned, isVillageExtinct } from '../domain/village';
import type { Person, PersonRef, VillageState } from '../domain/village/types';
import { directionBetween, type GridCell } from '../domain/village/people/world-grid';
import type { CampaignCells } from './campaigns';
import type { House, HouseRepository } from './houses';
import { NO_HOUSE } from './negotiate';
import { NEWCOMER_REASONS } from './newcomers';
import type { PatrolRepository } from './patrols';
import { houseName } from './negotiation-chronicle';
import { findPlayerVillage, NOT_PLAYER_VILLAGE, type PlayerVillage } from './player-villages';
import { settlementLandscape } from './enter-game';
import type { LandscapeSource, SettlementRepository } from './settlements';
import type { VillageRepository } from './villages';
import type { WarRepository } from './wars';

// Příprava tažení (war.md – Velení a příprava tažení; plán 2026-11-03 – Úloha 6.6): hráč v panelu
// Vojsko vybere velitele, zástupce, vsi rodu s muži a vesničany, shromaždiště, cíl a jídlo.
// `planCampaign` jen ověří a odhadne sílu a cestu; `launchCampaign` (launch-campaign.ts) tažení
// vyšle. Obojí používá jedno ověření (`prepareCampaign`), takže odhad a vyslání se neliší.

/** Plán tažení, jak ho posílá panel Vojsko. */
export interface CampaignPlan {
  commander: PersonRef;
  deputy: PersonRef | null;
  /** Vsi rodu a kdo z nich jde: muži rodu, přihlášení vesničané (dobrovolníci) a nucení. */
  villages: { villageId: string; lineMen: number[]; villagers: number[]; forced: number[] }[];
  assemblyVillageId: string;
  /** Cílová ves; s `targetPatrolKey` domovská ves napadené hlídky. */
  targetVillageId: string;
  /**
   * Cíl hlídka (patrols.md – Vojsko proti hlídce; plán 2026-12-05-patrols, Úloha 12b): klíč bodu
   * registru (`patrolKey`) cizí hlídky na mapě vsi hráče; bez něj je cílem ves.
   */
  targetPatrolKey?: string;
  /** Jedna skupina, nebo skupina na ves. */
  groups: 'together' | 'by-village';
  surrendered: SurrenderOrder;
  /** Jídlo (kg obilí) ze zásob shromaždiště. */
  food: number;
}

/** Odhad tažení pro panel (war.md – Co hráč vidí, panel Vojsko). */
export interface CampaignEstimate {
  /** Síla vojska (meč s číslem) – `armyStrength`. */
  strength: number;
  men: { line: number; volunteers: number; forced: number; total: number };
  /** Cesta ke cíli v herních dnech (vzdušnou čarou, ≈ 3,5 m/s). */
  travelDays: number;
  /** Na kolik dní vystačí jídlo. */
  foodDays: number;
  supplies: SupplyPlan;
  /** Velí hráčův muž – hráč vede živě. */
  liveCommand: boolean;
  /** Mezi rody neběží válka – útok je přepadení a válka začne jím. */
  ambush: boolean;
}

/** Dohoda, co se k tažení vybírá z vsi. */
export interface PreparedMan {
  person: Person;
  line: boolean;
  forced: boolean;
  mounted: boolean;
  kin: boolean;
  strength: number;
}

export interface PreparedVillage {
  player: PlayerVillage;
  /** Mapa světa vsi (ověřená – odříznutá ves do tažení nejde). */
  cell: GridCell;
  landscape: Landscape;
  day: number;
  men: PreparedMan[];
}

/** Ověřený plán: vše, co k vyslání potřebuje `launchCampaign`. */
export interface PreparedCampaign {
  house: House;
  target: { record: PlayerVillage['village']; house: House; cell: GridCell };
  ambush: boolean;
  villages: PreparedVillage[];
  assembly: CampaignVillage;
  /** Cíl tažení – ves, nebo místo hlídky s `patrol`. */
  targetPlace: CampaignTarget;
  liveCommand: boolean;
  estimate: CampaignEstimate;
}

export interface PlanDeps {
  houses: Pick<HouseRepository, 'activeOf' | 'byId'>;
  wars: Pick<WarRepository, 'activeBetween' | 'ownAttackAt'>;
  villages: VillageRepository;
  settlements: SettlementRepository;
  landscapes: LandscapeSource;
  world: WorldClock;
  /** Mapy políček (krajina, vsi na mapě) – cesta ke shromaždišti a k cíli (`routeLeads`). */
  cells: CampaignCells;
  /** Mřížky pochodu napříč dotazy (panel se ptá při každé změně plánu); chybí – v každém znovu. */
  grids?: MarchGridMemo;
  /** Registr hlídek – cíl hlídka (`targetPatrolKey`); bez něj hlídka cílem není. */
  patrols?: Pick<PatrolRepository, 'byKey'>;
}

const fail = (reason: string): string => reason;

export const CAMPAIGN_REASONS = {
  noMen: 'Do tažení musí jít aspoň jeden muž.',
  noCommander: 'Velitelem může být jen muž rodu od 16 let ze zvolených vsí.',
  noDeputy: 'Zástupcem může být jen jiný muž rodu od 16 let ze zvolených vsí.',
  badMan: 'Někdo z vybraných mužů už na tažení jít nemůže.',
  twice: 'Ves je v rozkazu dvakrát.',
  asleep: 'Ta ves zanikla.',
  sameHouse: 'Vlastní ves napadnout nejde.',
  noTargetHouse: 'Ta ves nemá rod, který by šel napadnout.',
  noFood: 'Ve shromaždišti není tolik obilí.',
  tooHeavy: 'Tolik jídla vojsko neunese.',
  badFood: 'Jídlo musí být nezáporné číslo.',
  // odříznutá ves (Martin 17. 11. 2026 – „Nesmí do tažení“; text návrh Clauda)
  noRoute: 'Ze vsi ke shromaždišti cesta nevede – otevře ji až zemská stezka.',
  // odříznuté shromaždiště nebo cíl (návrh Clauda – plyne z „Nesmí do tažení“ a „Cestu otevře
  // až stezka“; jinak by vojsko stálo u okraje navždy)
  noTargetRoute: 'K cíli cesta nevede – otevře ji až zemská stezka.',
  // cíl hlídka (patrols.md – Vojsko proti hlídce, bod 1; texty návrh Clauda)
  noPatrol: 'Ta hlídka už tam nestojí.',
  patrolOffMap: 'Napadnout jde jen hlídku na mapě vlastní vsi.',
  ownPatrol: 'Vlastní hlídku napadnout nejde.',
} as const;

/** Kolikrát se nejvýš načítají chybějící mapy a vsi, než ověření cesty vzdá (jako pohled varování). */
const MAX_LOADS = 8;

/**
 * Svět tažení pro ověření plánu: mapy a vsi se načtou, když na ně výpočet čeká (`MissingData`), jako
 * v pohledu varování – uložený stav vsi. Jeden na plán, mapy trasy se tak načtou jednou.
 */
class PlanWorld {
  private readonly maps = new Map<string, CampaignMap>();
  private readonly states = new Map<string, VillageState>();
  readonly ctx: TickContext;

  constructor(private readonly deps: Pick<PlanDeps, 'cells' | 'villages' | 'world' | 'grids'>) {
    const world: CampaignWorld = {
      clock: deps.world,
      landscapeOf: (cell) => this.maps.get(cellKey(cell)) ?? null,
      villageAt: (villageId) => this.states.get(villageId) ?? null,
      ...(deps.grids ? { grids: deps.grids } : {}),
    };
    this.ctx = tickContext(world);
  }

  /** Stav vsi, který plán už načetl – výpočet ho znovu nečte. */
  know(villageId: string, state: VillageState): void {
    this.states.set(villageId, state);
  }

  /** Spočte `run`; chybí-li data, načte je a zkusí znovu. Nedají-li se načíst, null. */
  async compute<T>(run: (ctx: TickContext) => T): Promise<T | null> {
    for (let round = 0; round < MAX_LOADS; round++) {
      try {
        return run(this.ctx);
      } catch (error) {
        if (!(error instanceof MissingData)) throw error;
        let loaded = false;
        for (const cell of error.cells) {
          if (this.maps.has(cellKey(cell))) continue;
          this.maps.set(cellKey(cell), await this.deps.cells.mapOf(cell));
          loaded = true;
        }
        for (const villageId of error.villageIds) {
          if (this.states.has(villageId)) continue;
          const record = await this.deps.villages.find(villageId);
          if (record) {
            this.states.set(villageId, record.state);
            loaded = true;
          }
        }
        if (!loaded) return null;
      }
    }
    return null;
  }
}

/**
 * Vede cesta z místa `from` do místa `to`? (war.md – Pohyb, Odříznutá ves do tažení nejde;
 * Martin 17. 11. 2026 – „Nesmí do tažení“): úseky všech map trasy `worldRoute` po mřížkách dne
 * `day` (`routeLeg` – týž test jako průvod do hradiště, `refugeLeg`). Plán ji zkouší z branky
 * dvorce shromaždiště k cíli tažení a z branky každé další vsi ke shromaždišti: ves, odkud cesta
 * nevede (hustý les bez paseky ke kraji, dokud ji neotevře zemská stezka), do tažení nejde – její
 * muži by se po rozpadu domů nevrátili; k odříznutému cíli by vojsko stálo u okraje navždy. Data,
 * která nejdou načíst = nevede.
 */
async function routeLeads(
  world: PlanWorld,
  from: CampaignPlace,
  to: CampaignPlace,
  day: number,
): Promise<boolean> {
  const route = worldRoute(from.cell, to.cell, () => false).slice(1);
  const leg = await world.compute((ctx) =>
    routeLeg({ cell: from.cell, pos: from.pos, route }, to.pos, day, ctx),
  );
  return leg !== null;
}

/** Místa domovských vsí mužů tažení – po rozpadu jdou hloučky domů (war.md – Velení: Rozpad). */
export function homePlaces(prepared: PreparedCampaign): Record<string, CampaignPlace> {
  const homes: Record<string, CampaignPlace> = {};
  for (const v of prepared.villages) {
    const place = villageStandingPlace(v.cell, v.landscape, v.player.village.state);
    homes[v.player.village.id] = { cell: place.cell, pos: place.pos };
  }
  return homes;
}

/** Poloha vsi na mapě (m): střed políčka místa pro ves na mapě světa `cell`. */
export function villagePlace(
  cell: GridCell,
  l: Landscape,
): CampaignVillage & {
  extent: number;
} {
  const half = (l.size * l.cellSizeM) / 2;
  return {
    villageId: '',
    cell,
    pos: {
      x: -half + (l.villageSite.x + 0.5) * l.cellSizeM,
      z: -half + (l.villageSite.y + 0.5) * l.cellSizeM,
    },
    extent: l.size * l.cellSizeM,
  };
}

/**
 * Poloha vsi podle jejího stavu (war.md – Plán tažení): branka dvorce (`villageGate`) – odtud
 * tažení vyráží, sem se muži vracejí a k ní míří vojsko na cílovou ves, stejně jako výprava
 * (plán 2026-11-16-dense-forest – oprava Úlohy 5; dřív střed dvorce v buňce stavby – únik z ní);
 * ves bez obydlí má dnešní střed místa pro ves (`villagePlace`).
 */
export function villageStandingPlace(
  cell: GridCell,
  l: Landscape,
  state: VillageState,
): ReturnType<typeof villagePlace> {
  const site = villagePlace(cell, l);
  if (state.dwellings.length === 0) return site;
  return { ...site, pos: villageGate(state, l) };
}

/** Má muž blízké příbuzné v cílové vsi (příchozí ze sousední mapy v cíli: on, žena nebo rodiče). */
export function kinInTarget(
  state: Pick<VillageState, 'people'>,
  from: GridCell,
  to: GridCell,
): (p: Person) => boolean {
  const direction = directionBetween(from, to);
  if (direction === null) return () => false;
  const byId = new Map(state.people.map((q) => [q.id, q]));
  const there = (id: number | undefined): boolean =>
    id !== undefined && byId.get(id)?.origin === direction;
  return (p) =>
    p.origin === direction || there(p.spouseId) || there(p.motherId) || there(p.fatherId);
}

/** Seed náboru vsi: ze seedu vsi a cíle (los se mezi dotazy nemění). */
export function musterSeed(state: Pick<VillageState, 'seed'>, targetVillageId: string): number {
  return deriveSeed(state.seed, `muster:${targetVillageId}`);
}

/** Obilí ve shromaždišti, které smí vojsko vzít (bez osiva). */
function stockOf(state: VillageState): number {
  return Math.max(0, state.storesKg - (state.reservedSeedKg ?? 0));
}

const alive = (state: VillageState): boolean =>
  !isVillageExtinct(state) && !isVillageAbandoned(state);

/** Ověří plán a spočte odhad; text = důvod odmítnutí česky. */
export async function prepareCampaign(
  deps: PlanDeps,
  input: { playerId: string; plan: CampaignPlan; today: number; now: Date },
): Promise<PreparedCampaign | string> {
  const { plan } = input;
  const house = await deps.houses.activeOf(input.playerId);
  if (!house) return fail(NO_HOUSE);
  // odříznutý rod (newcomers.md) na mapě světa není – nikoho nenapadne
  if (house.placedAt === null) return fail(NEWCOMER_REASONS.notPlaced);
  if (plan.villages.length === 0) return fail(CAMPAIGN_REASONS.noMen);
  if (!Number.isFinite(plan.food) || plan.food < 0) return fail(CAMPAIGN_REASONS.badFood);

  const target =
    plan.targetPatrolKey === undefined
      ? await loadTarget(deps, house, plan.targetVillageId, input)
      : await loadPatrolTarget(deps, house, plan, plan.targetPatrolKey, input);
  if (typeof target === 'string') return target;

  const assemblyVillage = await findPlayerVillage(deps, {
    playerId: input.playerId,
    villageId: plan.assemblyVillageId,
  });
  if (!assemblyVillage) return fail(NOT_PLAYER_VILLAGE);
  if (!alive(assemblyVillage.village.state)) return fail(CAMPAIGN_REASONS.asleep);
  const assemblyCell = assemblyVillage.settlement.worldCell;
  if (!assemblyCell) return fail(NEWCOMER_REASONS.notPlaced);
  const assemblyLandscape = settlementLandscape(assemblyVillage.settlement, deps.landscapes);
  const assemblyPlace = villageStandingPlace(
    assemblyCell,
    assemblyLandscape,
    assemblyVillage.village.state,
  );
  const routes = new PlanWorld(deps);
  routes.know(assemblyVillage.village.id, assemblyVillage.village.state);
  routes.know(target.record.id, target.record.state);
  // ze shromaždiště k cíli – odříznuté shromaždiště i odříznutý cíl (návrh Clauda k „Nesmí do
  // tažení“); napřed, ať odříznuté shromaždiště neohlásí každá ves plánu jako svou cestu
  const targetPlace =
    target.patrol?.spot ?? villageStandingPlace(target.cell, target.landscape, target.record.state);
  if (!(await routeLeads(routes, assemblyPlace, targetPlace, input.today))) {
    return fail(CAMPAIGN_REASONS.noTargetRoute);
  }

  const seen = new Set<string>();
  const villages: PreparedVillage[] = [];
  for (const entry of plan.villages) {
    if (seen.has(entry.villageId)) return fail(CAMPAIGN_REASONS.twice);
    seen.add(entry.villageId);
    // jen vlastní vsi rodu – ves spravovaná cizí do `listActive` hráče nepatří
    const own = await findPlayerVillage(deps, {
      playerId: input.playerId,
      villageId: entry.villageId,
    });
    if (!own) return fail(NOT_PLAYER_VILLAGE);
    if (!alive(own.village.state)) return fail(CAMPAIGN_REASONS.asleep);
    const cell = own.settlement.worldCell;
    if (!cell) return fail(NEWCOMER_REASONS.notPlaced);
    const landscape = settlementLandscape(own.settlement, deps.landscapes);
    const men = chooseMen(own.village.state, cell, target.cell, entry, plan);
    if (typeof men === 'string') return men;
    // odříznutá ves do tažení nejde (Martin 17. 11. 2026 – „Nesmí do tažení“); shromaždiště samo ano
    if (own.village.id !== assemblyVillage.village.id) {
      routes.know(own.village.id, own.village.state);
      const home = villageStandingPlace(cell, landscape, own.village.state);
      if (!(await routeLeads(routes, home, assemblyPlace, input.today))) {
        return fail(CAMPAIGN_REASONS.noRoute);
      }
    }
    villages.push({ player: own, cell, landscape, day: own.village.state.lastDay, men });
  }

  const commander = findMan(villages, plan.commander);
  if (!commander || !commander.line) return fail(CAMPAIGN_REASONS.noCommander);
  if (plan.deputy) {
    const deputy = findMan(villages, plan.deputy);
    const same =
      plan.deputy.villageId === plan.commander.villageId &&
      plan.deputy.personId === plan.commander.personId;
    if (!deputy || !deputy.line || same) return fail(CAMPAIGN_REASONS.noDeputy);
  }
  const total = villages.reduce((n, v) => n + v.men.length, 0);
  if (total === 0) return fail(CAMPAIGN_REASONS.noMen);

  const assembly: CampaignVillage = {
    villageId: assemblyVillage.village.id,
    name: assemblyVillage.village.name,
    cell: assemblyPlace.cell,
    pos: assemblyPlace.pos,
  };
  const targetVillage: CampaignTarget = {
    villageId: target.record.id,
    name: target.record.name,
    cell: targetPlace.cell,
    pos: targetPlace.pos,
    ...(target.patrol ? { patrol: target.patrol.target } : {}),
  };

  if (plan.food > stockOf(assemblyVillage.village.state)) return fail(CAMPAIGN_REASONS.noFood);
  const supplies = campaignSupplies(total, 0, 0, 0);
  if (plan.food > supplies.carryKg) return fail(CAMPAIGN_REASONS.tooHeavy);

  const travelDays = travelDaysOf(assembly, targetVillage, assemblyPlace.extent, deps.world);
  const lord = house.lord;
  const liveCommand =
    lord !== null &&
    lord.villageId === plan.commander.villageId &&
    lord.personId === plan.commander.personId;
  const strength = villages.reduce((sum, v) => {
    const coverage = craftCoverage(v.player.village.state, v.day).tools;
    return (
      sum +
      armyStrength(
        v.men.map((m) => m.strength),
        coverage,
      )
    );
  }, 0);
  const estimate: CampaignEstimate = {
    strength,
    men: {
      line: villages.reduce((n, v) => n + v.men.filter((m) => m.line).length, 0),
      volunteers: villages.reduce(
        (n, v) => n + v.men.filter((m) => !m.line && !m.forced).length,
        0,
      ),
      forced: villages.reduce((n, v) => n + v.men.filter((m) => m.forced).length, 0),
      total,
    },
    travelDays,
    foodDays: foodDays(plan.food, total),
    supplies: campaignSupplies(total, 0, 0, Math.ceil(travelDays * 2)),
    liveCommand,
    ambush: target.ambush,
  };
  return {
    house,
    target: { record: target.record, house: target.house, cell: target.cell },
    ambush: target.ambush,
    villages,
    assembly,
    targetPlace: targetVillage,
    liveCommand,
    estimate,
  };
}

/** Cesta vzdušnou čarou v herních dnech: metry ÷ tempo vojska ÷ sekundy herního dne. */
function travelDaysOf(
  from: CampaignVillage,
  to: CampaignVillage,
  extent: number,
  world: WorldClock,
): number {
  const dx = (to.cell.x - from.cell.x) * extent + (to.pos.x - from.pos.x);
  const dz = (to.cell.y - from.cell.y) * extent + (to.pos.z - from.pos.z);
  const meters = Math.sqrt(dx * dx + dz * dz);
  const secondsPerDay = (world.endMs - world.startMs) / 1000 / TOTAL_GAME_DAYS;
  return meters / WAR.pace.metersPerSecond / secondsPerDay;
}

/** Ověřený cíl: ves (u hlídky její domovská – síla, příbuzní) a u hlídky místo a bod registru. */
interface LoadedTarget {
  record: PlayerVillage['village'];
  settlement: PlayerVillage['settlement'];
  house: House;
  /** Mapa vsi (u hlídky domovské) – příbuzní v cíli (`kinInTarget`). */
  cell: GridCell;
  landscape: Landscape;
  ambush: boolean;
  /** Cíl hlídka: místo, kde stojí napadený hlouček, a napadená hlídka. */
  patrol?: { spot: CampaignPlace; target: NonNullable<CampaignTarget['patrol']> };
}

/** Cílová ves: existuje, žije, patří cizímu rodu a rod ani ves nejsou v ochraně. */
async function loadTarget(
  deps: PlanDeps,
  own: House,
  villageId: string,
  input: { today: number; now: Date },
): Promise<string | LoadedTarget> {
  const record = await deps.villages.find(villageId);
  if (!record) return fail(CAMPAIGN_REASONS.asleep);
  const settlement = await deps.settlements.find(record.settlementId);
  if (!settlement || !alive(record.state)) return fail(CAMPAIGN_REASONS.asleep);
  const house = await deps.houses.activeOf(settlement.ownerId);
  if (!house) return fail(CAMPAIGN_REASONS.noTargetHouse);
  if (house.id === own.id) return fail(CAMPAIGN_REASONS.sameHouse);
  // odříznutý rod (newcomers.md) na mapě světa není – nikdo ho nenapadne ani po týdnu ochrany
  const cell = settlement.worldCell;
  if (house.placedAt === null || !cell) return fail(NEWCOMER_REASONS.isolatedTarget);
  if (!insideWorld(cell)) return fail(NEWCOMER_REASONS.beyondBorder);
  const name = await houseName({ villages: deps.villages }, house);
  if (villageProtected(record.state, input.today)) {
    return fail(`${name} má novou ves pod ochranou.`);
  }
  const war = await deps.wars.activeBetween(own.id, house.id);
  if (!war) {
    const left = protectionDaysLeft(
      houseProtectedUntil(house, await deps.wars.ownAttackAt(house.id)),
      input.now,
    );
    if (left > 0) return fail(protectedReason(name, left));
  }
  return {
    record,
    settlement,
    house,
    cell,
    landscape: settlementLandscape(settlement, deps.landscapes),
    ambush: war === null,
  };
}

/**
 * Cílová hlídka (patrols.md – Vojsko proti hlídce, bod 1): bod registru `key` stojí, patří domovské
 * vsi plánu (`targetVillageId`) a mapě, kterou drží hráč; domovská ves a rod hlídky projdou týmž
 * ověřením jako cílová ves (`loadTarget` – cizí živý rod mimo ochranu). Místo cíle = místo hlídky.
 */
async function loadPatrolTarget(
  deps: PlanDeps,
  own: House,
  plan: CampaignPlan,
  key: string,
  input: { playerId: string; today: number; now: Date },
): Promise<string | LoadedTarget> {
  const point = (await deps.patrols?.byKey(key)) ?? null;
  if (!point || point.homeVillageId !== plan.targetVillageId) {
    return fail(CAMPAIGN_REASONS.noPatrol);
  }
  if ((await deps.settlements.holderAt(point.cell)) !== input.playerId) {
    return fail(CAMPAIGN_REASONS.patrolOffMap);
  }
  if (point.houseId === own.id) return fail(CAMPAIGN_REASONS.ownPatrol);
  const home = await loadTarget(deps, own, point.homeVillageId, input);
  if (typeof home === 'string') return home;
  // hlídka rodu, který ves už nedrží (výprava správce, předaná ves) – cíl je jen hlídka rodu vsi
  if (home.house.id !== point.houseId) return fail(CAMPAIGN_REASONS.noPatrol);
  return {
    ...home,
    patrol: {
      spot: { cell: { x: point.cell.x, y: point.cell.y }, pos: { x: point.pos.x, z: point.pos.z } },
      target: {
        key: point.key,
        journeyId: point.journeyId,
        partyId: point.partyId,
        houseId: point.houseId,
        homeVillageId: point.homeVillageId,
      },
    },
  };
}

function findMan(villages: readonly PreparedVillage[], ref: PersonRef): PreparedMan | null {
  const village = villages.find((v) => v.player.village.id === ref.villageId);
  return village?.men.find((m) => m.person.id === ref.personId) ?? null;
}

/**
 * Vybrané muže jedné vsi: muži rodu (od 16 let), přihlášení vesničané (dobrovolníci z `musterOf`)
 * a nucení (ostatní způsobilí). Kdo není způsobilý, plán se odmítne.
 */
function chooseMen(
  state: VillageState,
  from: GridCell,
  to: GridCell,
  entry: CampaignPlan['villages'][number],
  plan: CampaignPlan,
): PreparedMan[] | string {
  const day = state.lastDay;
  const kin = kinInTarget(state, from, to);
  const muster = musterOf(state, day, kin, musterSeed(state, plan.targetVillageId));
  const fitLine = new Map(lineCandidates(state, day).map((p) => [p.id, p]));
  const fitVillagers = new Map(
    state.people
      .filter((p) => muster.volunteers.includes(p.id) || muster.others.includes(p.id))
      .map((p) => [p.id, p]),
  );
  const horses = new Map(
    villageHorses(state).flatMap((h) => (h.riderId === undefined ? [] : [[h.riderId, h] as const])),
  );
  const happiness = villageHappiness(state);
  const out: PreparedMan[] = [];
  const taken = new Set<number>();
  const take = (id: number): boolean => {
    if (taken.has(id)) return false;
    taken.add(id);
    return true;
  };
  for (const id of entry.lineMen) {
    const person = fitLine.get(id);
    if (
      !person ||
      !isLineMan(person) ||
      ageYears(person.bornDay, day) < WAR.army.minAge ||
      !take(id)
    ) {
      return fail(CAMPAIGN_REASONS.badMan);
    }
    const horse = horses.get(id) ?? null;
    out.push({
      person,
      line: true,
      forced: false,
      mounted: horse !== null,
      kin: kin(person),
      strength: lineManStrength(person, horse),
    });
  }
  for (const id of entry.villagers) {
    const person = fitVillagers.get(id);
    if (!person || !muster.volunteers.includes(id) || !take(id))
      return fail(CAMPAIGN_REASONS.badMan);
    out.push({
      person,
      line: false,
      forced: false,
      mounted: false,
      kin: false,
      strength: villagerStrength(false, happiness),
    });
  }
  for (const id of entry.forced) {
    const person = fitVillagers.get(id);
    if (!person || !muster.others.includes(id) || !take(id)) return fail(CAMPAIGN_REASONS.badMan);
    const withKin = kin(person);
    const base = villagerStrength(true, happiness);
    out.push({
      person,
      line: false,
      forced: true,
      mounted: false,
      kin: withKin,
      strength: withKin
        ? (base * WAR.strength.forcedWithKinFactor) / WAR.strength.forcedFactor
        : base,
    });
  }
  return out;
}

/**
 * Odhad tažení pro panel: ověří plán (velitel, vsi jen vlastního rodu, cíl mimo ochranu, jídlo)
 * a spočte sílu (`armyStrength`), cestu a zásoby; jinak důvod odmítnutí česky.
 */
export async function planCampaign(
  deps: PlanDeps,
  input: { playerId: string; plan: CampaignPlan; today: number; now: Date },
): Promise<CampaignEstimate | string> {
  const prepared = await prepareCampaign(deps, input);
  return typeof prepared === 'string' ? prepared : prepared.estimate;
}

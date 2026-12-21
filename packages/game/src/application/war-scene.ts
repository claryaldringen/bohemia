import {
  alarmVillage,
  villageBattleForts,
  sceneFolkOf,
  shownBattle,
  warSceneView,
  type BattleFort,
  type BattleSide,
  type Pos,
  type WarSceneBuilding,
  type WarSceneFolk,
  type WarSceneView,
} from '../domain/war';
import type { WorldClock } from '../domain/calendar';
import { alarmTaken } from '../domain/war/evacuation';
import { journeyAlarmHost } from '../domain/war/journey-alarm';
import { upgradeJourney } from '../domain/war/journey-upgrade';
import { lordAtHome } from '../domain/war/lord-home';
import type { RaidHost } from '../domain/war/raid-host';
import type { VillageState } from '../domain/village/types';
import { sameCell, type GridCell } from '../domain/village/people/world-grid';
import { sightGrid, type KnowledgeOfTargetDeps, type SightGridCache } from './map-sight';
import type { CampaignCells } from './campaigns';
import { raidRoster, type FightRoster } from './fight-roster';
import type { JourneyRepository } from './journeys';
import type { SettlementRepository } from './settlements';
import type { VillageRepository } from './villages';

// Válka ve scéně vlastní mapy (war.md – Ve scéně; scene.md – Vojsko, boj a mlha války): scéna hry
// ukazuje mapu sídla hráče – tam může stát jeho vojsko (shromaždiště, návrat, průchod) a tam ho
// může napadnout cizí. Obránce tažení nevede ani v něm nemá muže, vidí ho tedy jen očima své vsi
// (domy a obránci na nohou) – stejná mlha války jako campaignView (zrušené tažení).

/**
 * Napadená ves v jednom herním dni: oči obránce (domy), domy pro útočníka (scéna z nich ukáže jen
 * objevené), opevnění bojiště a lidé vsi pro útěk do lesa (jen obránci – `sceneFolkOf`).
 */
export interface WarSceneDefender {
  eyes: Pos[];
  forts: BattleFort[];
  buildings: WarSceneBuilding[];
  folk: WarSceneFolk[];
  /** Lidé vsi v den mezipaměti – z nich se pozná vojvoda doma (`lordAtHome`). */
  people: VillageState['people'];
}

/**
 * Mezipaměť obránce po herních dnech (klíč `ves@den`) – scéna se ptá 2× za sekundu a stav vsi
 * (u velké vsi přes 1 MB JSON) se tak čte jednou za herní den, ne při každém dotazu.
 */
export interface WarSceneDefenderCache {
  get(key: string): WarSceneDefender | undefined;
  set(key: string, defender: WarSceneDefender): void;
}

/**
 * `knowledge`, `houses` – co rod útočníka ví o mapě, kde vojsko stojí (`warSceneOnMap`, Úlohy 11
 * a 12b).
 */
export interface WarSceneDeps extends KnowledgeOfTargetDeps {
  /** `listActive` – vazal ve službě vidí tažení jen s muži ze vsi, kterou drží (`mayHandleCampaign`). */
  settlements: Pick<SettlementRepository, 'find'> &
    Partial<Pick<SettlementRepository, 'listActive'>>;
  /**
   * `stampsOf` – id vsi sídla bez stavu; `find` – stav vsi jen při novém dni (a mřížka dohledu);
   * `stampsOfVillages` – sídla vsí mužů vazala (`mayHandleCampaign`).
   */
  villages: Pick<VillageRepository, 'stampsOf' | 'find'> &
    Partial<Pick<VillageRepository, 'stampsOfVillages'>>;
  /** Výpravy, které ves varovaly (boj nájezdu skupiny, útěk před ní – Úloha B5); chybí – žádné. */
  journeys?: Pick<JourneyRepository, 'activeAlarming' | 'checkpoint'>;
  cells: CampaignCells;
  /** Hodiny světa – dny odchodu poslů a skupin uprchlíků (`alarmTaken` – vojvoda doma). */
  world: WorldClock;
  grids?: SightGridCache;
  defenders?: WarSceneDefenderCache;
}

/**
 * Válka na mapě sídla `settlementId`, kterou hráč vidí ve scéně: napadená ves z pohledu obránce
 * (i tažení, které ves jen varovalo – průvod uprchlíků a posel na mapě, Ú14), jinak vlastní vojsko
 * na mapě (pochod). Boj má přednost před pochodem, napadení před vlastním vojskem. null – sídlo
 * není hráče, nebo na mapě žádná válka vidět není.
 */
export async function warSceneFor(
  deps: WarSceneDeps,
  input: { playerId: string; settlementId: string },
): Promise<WarSceneView | null> {
  const settlement = await deps.settlements.find(input.settlementId);
  if (!settlement || settlement.ownerId !== input.playerId || !settlement.worldCell) return null;
  const cell: GridCell = { x: settlement.worldCell.x, y: settlement.worldCell.y };
  const [village] = await deps.villages.stampsOf([settlement.id]);
  const views: WarSceneView[] = [];
  if (village) {
    // napadená ves z pohledu obránce – tažení i výprava (`host`), jejíž vojsko na mapě stojí, nebo
    // na ní běží útěk či posel
    const defend = async (host: RaidHost, roster?: FightRoster): Promise<void> => {
      // vlastní vojsko proti vlastní vsi nejde – útočník je jiný hráč (nebo NPC)
      if (host.playerId === input.playerId || !(present(host, cell) || alarmOn(host, cell))) return;
      const defender = await defenderOf(deps, village.id, cell, host.day);
      if (!defender) return;
      // vojvoda doma ve varované vsi vidí vojsko na své mapě celé (war.md – Hráč ve vsi a mimo ni);
      // doma není ani ten, koho tažení dnes odvedlo (posel, uprchlíci, zajetí – jako `lordHomeAt`)
      const alarm = alarmVillage(host, village.id);
      const seesAll =
        alarm !== null &&
        alarm.warnTick <= host.tick &&
        lordAtHome(
          defender,
          alarm.owner.lordId,
          host.day,
          alarmTaken(host, village.id, host.day, deps.world).people,
        );
      const view = await viewOn(deps, host, cell, 'defend', defender, input.playerId, seesAll);
      if (view) {
        if (roster && view.battle !== null) view.roster = roster;
        views.push(view);
        if (host.target.villageId === village.id) targets.add(view.campaignId);
      }
    };
    const targets = new Set<string>();
    // výpravy, které ves varovaly – boj nájezdu skupiny ve vsi, útěk a posel (plán
    // 2026-12-06-groups – Úloha B5); napadená ves je ve varování vždy
    for (const id of (await deps.journeys?.activeAlarming(village.id)) ?? []) {
      const point = await deps.journeys?.checkpoint(id);
      if (!point) continue;
      const s = upgradeJourney(point.state);
      // boj nájezdu na ves – obránce řídí své vesničany (groups.md, bod 7): kdo je kdo v boji
      const raid = s.raids?.find((r) => r.target.villageId === village.id && r.battle);
      const roster = raid ? raidRoster(s, raid, input.playerId, input.playerId) : undefined;
      await defend(journeyAlarmHost(s, village.id), roster);
    }
    // boj > cíl > ostatní
    const ranked = [
      ...views.filter((v) => v.battle !== null),
      ...views.filter((v) => v.battle === null && targets.has(v.campaignId)),
      ...views.filter((v) => v.battle === null && !targets.has(v.campaignId)),
    ];
    views.splice(0, views.length, ...ranked);
  }
  return views.find((v) => v.battle !== null) ?? views[0] ?? null;
}

/**
 * Je vojsko tažení na mapě – skupina na ní stojí, nebo tu běží boj (či dnes skončil – padlí leží
 * do konce dne, `shownBattle`).
 */
function present(state: RaidHost, cell: GridCell): boolean {
  const onTarget = state.target.cell.x === cell.x && state.target.cell.y === cell.y;
  return (
    state.groups.some((g) => g.cell.x === cell.x && g.cell.y === cell.y) ||
    (onTarget && shownBattle(state) !== null)
  );
}

/**
 * Je na mapě průvod uprchlíků na cestě nebo ukrytý u lesa, nebo běžící posel (Ú14)? Kdo z nich je
 * vidět (vlastní vždy, cizí v dohledu), rozhodne `warSceneView`.
 */
function alarmOn(state: RaidHost, cell: GridCell): boolean {
  const alarm = state.alarm;
  if (!alarm) return false;
  return (
    alarm.flights.some(
      (f) => sameCell(f.cell, cell) && (f.status === 'marching' || f.status === 'hidden'),
    ) || alarm.messengers.some((m) => sameCell(m.cell, cell) && m.status === 'running')
  );
}

async function viewOn(
  deps: WarSceneDeps,
  state: RaidHost,
  cell: GridCell,
  side: BattleSide,
  defender: WarSceneDefender,
  playerId: string,
  seesAll = false,
): Promise<WarSceneView | null> {
  // dohled v lese jen pro obránce na mapě cíle (útočník vidí celé vlastní vojsko); z mřížky i les,
  // kam ves utekla
  const onTarget = state.target.cell.x === cell.x && state.target.cell.y === cell.y;
  const grid = side === 'defend' && onTarget ? await sightGrid(deps, state) : null;
  return warSceneView(state, {
    cell,
    side,
    grid,
    eyes: defender.eyes,
    forts: defender.forts,
    ...(side === 'defend' ? { folk: defender.folk } : {}),
    ...(seesAll ? { seesAll } : {}),
    playerId,
  });
}

/** Domy a opevnění napadené vsi v den `day` – z mezipaměti, jinak jednou ze stavu vsi. */
async function defenderOf(
  deps: WarSceneDeps,
  villageId: string,
  cell: GridCell,
  day: number,
): Promise<WarSceneDefender | null> {
  const key = `${villageId}@${day}`;
  const cached = deps.defenders?.get(key);
  if (cached) return cached;
  const village = await deps.villages.find(villageId);
  if (!village) return null;
  const fortifications = village.state.fortifications ?? [];
  const defender: WarSceneDefender = {
    eyes: village.state.dwellings.map((d) => ({ x: d.position.x, z: d.position.z })),
    buildings: village.state.dwellings.map((d) => ({
      id: d.id,
      type: d.type,
      position: { x: d.position.x, z: d.position.z, rotation: d.position.rotation },
    })),
    forts:
      fortifications.length > 0
        ? villageBattleForts((await deps.cells.mapOf(cell)).landscape, village.state, day)
        : [],
    folk: sceneFolkOf(village.state, day),
    people: village.state.people,
  };
  deps.defenders?.set(key, defender);
  return defender;
}

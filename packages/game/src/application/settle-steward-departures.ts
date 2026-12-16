import {
  failStewardDeparture,
  migrationLeg,
  migrationLegDays,
  pendingStewardDepartures,
  returnStrandedStewardDepartures,
  settleStewardDeparture,
  stewardDepartureOrigin,
  travellingVillage,
  type StewardDeparture,
  type VillageState,
} from '../domain/village';
import { plagueCarriedUntil } from '../domain/village/disasters/plague-carriers';
import type { HouseRepository } from './houses';
import { followPlayerLord } from './player-lord';
import {
  FOREIGN_MAP_THERE,
  NO_DRY_MAP_THERE,
  OWN_MAP_THERE,
  targetSettlement,
} from './new-village';
import { withFoundingKnowledge } from './found-village';
import { migrationRoute, recordMigrationLeg } from './migration-leg';
import type { RouteMapDeps } from './nearby';
import type { TravelRepository } from './travel-legs';
import { findPlayerVillage } from './player-villages';
import type { Settlement, SettlementRepository } from './settlements';
import type { VillageRecord, VillageRepository } from './villages';
import { saveVillage } from './save-village';

// Vybavení odchozí schránky správce (steward.md – Kde správce běží): syn vojvody odešel v simulaci
// (osadníci jsou v `steward.departures` mateřské vsi) a tady vznikne nová ves na nové mapě, na cestě
// – jedna ves, jedna mapa (Martin 1. 11. 2026). Idempotentně podle id záznamu: nová ves nese klíč založení
// (`VillageState.origin`) a úložiště ji podruhé nezaloží; záznam pak dostane id nové vsi.

export interface SettleStewardDeparturesDeps {
  settlements: SettlementRepository;
  villages: VillageRepository;
  /** Seed světa – krajina nového sídla (nová mapa) se odvodí z jeho políčka, jen při vzniku. */
  worldSeed: number;
  /** Rody – odejde-li hráčův muž, jeho ves se přepíše na novou (`followPlayerLord`). */
  houses?: Pick<HouseRepository, 'activeOf' | 'setLord'>;
  /** Registr cest – noha syna pro scénu (`recordMigrationLeg`); bez něj nic. */
  travel?: Pick<TravelRepository, 'record'>;
  /** Přejezdy map mezi starou mapou a vsí syna (`migrationRoute`); bez nich typické mapy. */
  caravans?: RouteMapDeps['caravans'];
}

export interface SettleStewardDeparturesInput {
  playerId: string;
  /** Mateřská ves – její schránka. */
  villageId: string;
}

/** Kolikrát se zkusí uložit značku vybavení do mateřské vsi při souběžném zápisu. */
const MARK_ATTEMPTS = 5;

/**
 * Vybaví schránku mateřské vsi `villageId` hráče: pro každý záznam bez vsi založí ves (nebo najde
 * tu, kterou založilo dřívější či souběžné volání – podle klíče založení) a záznam označí jejím id.
 * Na nové mapě vznikne (nebo se použije prázdné vlastní) sídlo v prvním směru bez vlastní vsi a bez cizí mapy
 * a lidé jsou na cestě – po příjezdu správce umístí první zemnici sám. Starší záznam s místem na
 * téže mapě (`dwelling`, z doby před pravidlem jedna ves, jedna mapa) jde taky na novou mapu. Nová ves se dopočítá při příštím načtení. Vrací vsi ze
 * záznamů, které se teď vybavily (i nalezené); ves, která hráči nepatří – nic.
 */
export async function settleStewardDepartures(
  deps: SettleStewardDeparturesDeps,
  input: SettleStewardDeparturesInput,
): Promise<VillageRecord[]> {
  const found = await findPlayerVillage(deps, input);
  if (!found) return [];
  const settled: VillageRecord[] = [];
  // záznamy vyčerpané dřív (před návratem domů) – osadníci se vrátí teď
  const before = found.village.state;
  if (returnStrandedStewardDepartures(before, before.lastDay) !== before) {
    await updateRecord(deps.villages, found.village.id, (s) =>
      returnStrandedStewardDepartures(s, s.lastDay),
    );
  }
  for (const record of pendingStewardDepartures(found.village.state)) {
    const origin = stewardDepartureOrigin(found.village.id, record.id);
    const village =
      (await deps.villages.findByOrigin(origin)) ??
      (await createVillage(deps, input.playerId, found, record, origin));
    if (!village) {
      // nikam nejde – započítat pokus; po posledním se osadníci vrátí domů se vším, co nesli
      await updateRecord(deps.villages, found.village.id, (s) =>
        failStewardDeparture(s, record.id, s.lastDay),
      );
      continue;
    }
    if (deps.houses) {
      await followPlayerLord(
        { houses: deps.houses },
        {
          playerId: input.playerId,
          fromVillageId: found.village.id,
          toVillageId: village.id,
          personIds: record.settlers?.people.map((p) => p.id) ?? [],
        },
      );
    }
    await markSettled(deps.villages, found.village.id, record.id, village.id);
    settled.push(village);
  }
  return settled;
}

/**
 * Totéž, ale chyba (výpadek DB, nová mapa) se zaloguje a nic nevybaví – načtení hry kvůli ní
 * nespadne; schránka je idempotentní, vybaví se při příštím načtení.
 */
export async function settleStewardDeparturesSafely(
  deps: SettleStewardDeparturesDeps,
  input: SettleStewardDeparturesInput,
  log: (message: string, error: unknown) => void = console.error,
): Promise<VillageRecord[]> {
  try {
    return await settleStewardDepartures(deps, input);
  } catch (error) {
    log(`Ves ${input.villageId}: vybavení odchozí schránky správce selhalo.`, error);
    return [];
  }
}

/**
 * Založí ves záznamu na nové mapě v prvním směru bez vlastní vsi a bez cizí mapy – lidé jsou na cestě
 * a noha syna jde do registru cest (`recordMigrationLeg`; záznam bez `milli` z doby před tempem
 * výprav ne). Cesta, dny a směr podle skutečné mapy vsi (`migrationRoute`): uhne-li se ves z řeky
 * na jiného souseda, platí čas toho směru ze záznamu; o políčko dál se přidají mapy mezi. Null –
 * nikam (všechny směry mají vlastní ves nebo cizí mapu, mapa bez místa ve světě; záznam čeká na
 * další volání).
 */
async function createVillage(
  deps: SettleStewardDeparturesDeps,
  playerId: string,
  mother: { village: VillageRecord; settlement: Settlement },
  record: StewardDeparture,
  origin: string,
): Promise<VillageRecord | null> {
  const settlers = record.settlers;
  if (!settlers) return null;
  const { settlement } = mother;
  for (const tried of record.directions) {
    const target = await targetSettlement(deps, settlement, playerId, tried.direction);
    if (!target.ok) {
      // souběžné vybavení mezitím ves tím směrem založilo – je to ona
      if (target.reason === OWN_MAP_THERE) {
        const again = await deps.villages.findByOrigin(origin);
        if (again) return again;
        continue;
      }
      // cizí mapa tím směrem, nebo řeka kostry a v dosahu nic bez ní – zkusit další směr ze záznamu
      if (target.reason === FOREIGN_MAP_THERE || target.reason === NO_DRY_MAP_THERE) continue;
      break;
    }
    const route = await migrationRoute(deps, target.route);
    // čas směru, kterým lidé opravdu jdou – záznam nese všech 8 (`stewardDirections`), bez něj
    // zkoušený; záznam bez `milli` z doby před tempem výprav dojede podle uložených dnů
    const { travelDays, milli } =
      record.directions.find((d) => d.direction === route.direction) ?? tried;
    const days =
      milli === undefined
        ? travelDays
        : migrationLegDays(migrationLeg(milli, route.between), record.id);
    const state = travellingVillage(
      settlers,
      record.seed,
      record.id,
      {
        direction: route.direction,
        departedDay: record.id,
        arrivalDay: record.id + days,
        // syn odešel z vsi s morem (plán nákaz – Úloha 11)
        ...(record.plague ? { plagueUntil: plagueCarriedUntil(undefined, record.id) } : {}),
      },
      undefined,
      mother.village.id,
    );
    const known = await withFoundingKnowledge(deps, target.settlement.id, state, record.id);
    const village = await deps.villages.addOnce(target.settlement.id, record.name, {
      ...known,
      origin,
    });
    if (!village) continue;
    if (milli !== undefined) {
      await recordMigrationLeg(deps, {
        homeVillageId: mother.village.id,
        homeSettlementId: settlement.id,
        toVillageId: village.id,
        route,
        departedDay: record.id,
        milli,
        settlers,
      });
    }
    return village;
  }
  return null;
}

/**
 * Záznam `id` schránky mateřské vsi dostane id nové vsi (`settleStewardDeparture`) – při souběžném
 * zápisu znovu načíst a zkusit znovu; už vybavený záznam nic nemění.
 */
function markSettled(
  villages: VillageRepository,
  villageId: string,
  id: number,
  newVillageId: string,
): Promise<void> {
  return updateRecord(villages, villageId, (state) =>
    settleStewardDeparture(state, id, newVillageId),
  );
}

/** Změna stavu mateřské vsi s opakováním při souběžném zápisu; beze změny (týž objekt) nic neukládá. */
async function updateRecord(
  villages: VillageRepository,
  villageId: string,
  change: (state: VillageState) => VillageState,
): Promise<void> {
  for (let attempt = 0; attempt < MARK_ATTEMPTS; attempt++) {
    const current = await villages.find(villageId);
    if (!current) return;
    const next = change(current.state);
    if (next === current.state) return;
    if (await saveVillage(villages, current, next)) return;
  }
}

'use server';

import { restartGameForPlayer } from '@/lib/game';
import { withVillageCache } from '@bohemia/server';
import {
  buildTrailForPlayer,
  buildWagonRoadForPlayer,
  abandonFieldPartsForPlayer,
  abandonStructureForPlayer,
  burnStructureForPlayer,
  demolishStructureForPlayer,
  restoreStructureForPlayer,
  cancelConstructionForPlayer,
  foundVillageForPlayer,
  placeCemeteryForPlayer,
  placeDwellingForPlayer,
  placeFieldForPlayer,
  placeOrchardForPlayer,
  placeVineyardForPlayer,
  placePenForPlayer,
  placeSacredForPlayer,
  placeBridgeForPlayer,
  placePierForPlayer,
  placeThreshingFloorForPlayer,
  placeQuarryForPlayer,
  placeChurchForPlayer,
  placeManorForPlayer,
  roofChurchForPlayer,
  stoneManorForPlayer,
  stoneManorRoofForPlayer,
  burnChurchForPlayer,
  inviteLodgeForPlayer,
  inviteMasterForPlayer,
  orderStoneQuarryingForPlayer,
  placeWorkshopForPlayer,
  leaveVillageForPlayer,
  choosePlayerDepartureForPlayer,
  settleJourneyForPlayer,
  plantRoadApplesForPlayer,
  declareHuntForPlayer,
  nameLineManForPlayer,
  baptizeLordForPlayer,
  ennobleVillagerForPlayer,
  setStewardForPlayer,
  renameVillageForPlayer,
  upgradeRoadForPlayer,
  type DeclareHuntRefusal,
  type VillageActionResult,
} from '@/lib/village';
import { expeditionReason } from '@/lib/journey-view';
import { HUNT_DENIED_TEXT, NOT_PLAYER_VILLAGE } from '@bohemia/game';
import {
  parseBuildTrailInput,
  parseAbandonFieldPartsInput,
  parseStructureUseInput,
  parseCancelConstructionInput,
  parseFoundVillageInput,
  parsePlaceCemeteryInput,
  parsePlaceDwellingInput,
  parsePlaceFieldInput,
  parsePlaceOrchardInput,
  parsePlaceVineyardInput,
  parsePlacePenInput,
  parsePlaceSacredInput,
  parsePlaceBridgeInput,
  parsePlaceThreshingFloorInput,
  parsePlaceChurchInput,
  parsePlaceManorInput,
  parseRoofChurchInput,
  parseVillageOnlyInput,
  parseOrderQuarryingInput,
  parsePlaceWorkshopInput,
  parseLeaveVillageInput,
  parseChoosePlayerDepartureInput,
  parseSettleJourneyInput,
  parsePlantRoadApplesInput,
  parseDeclareHuntInput,
  parseNameLineManInput,
  parseBaptizeInput,
  parseInviteLodgeInput,
  parseInviteMasterInput,
  parseEnnobleInput,
  parseSetStewardInput,
  parseRenameVillageInput,
  parseRestartGameInput,
  parseUpgradeRoadInput,
} from '@/lib/village-input';
import { NOT_SIGNED_IN, INVALID_INPUT, playerId, villageAction } from './_shared';

/** Založení první vsi: `{ name, dwelling: { x, z, rotation }, yard?: { x, y }, fieldCells?: { x, y }[] }` (`yard` = dvůr dvorce, bez něj první volná strana). */
export async function foundVillage(input: unknown): Promise<VillageActionResult> {
  const id = await playerId();
  if (id === null) return { error: NOT_SIGNED_IN };
  const parsed = parseFoundVillageInput(input);
  if (parsed === null) return { error: INVALID_INPUT };
  return withVillageCache(() => foundVillageForPlayer(id, parsed));
}

/**
 * Stavba nového obydlí: `{ villageId, type: 'zemnice' | 'polozemnice' | 'vypleteny' | 'srub',
 * position: { x, z, rotation }, plot?: { cell: { x, y }, variant } }` – polozemnice a nadzemní domy
 * na pozemku (poloha domu podle něj); vypletený dům před rokem 750 a nadzemní dům (srub) před rokem
 * 800 server odmítne (`dwellingYearReason`).
 */
export async function placeDwelling(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parsePlaceDwellingInput, placeDwellingForPlayer);
}

/** Zrušení rozestavěné stavby: `{ villageId, constructionId }` – nespotřebované dřevo zpět na hromadu. */
export async function cancelConstruction(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseCancelConstructionInput, cancelConstructionForPlayer);
}

/**
 * Opuštění dílů pole, nebo vrácení do osevu (fields.md – Opuštěný díl): `{ villageId, partIds,
 * abandon }`. Server díly ověří znovu.
 */
export async function abandonFieldParts(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseAbandonFieldPartsInput, abandonFieldPartsForPlayer);
}

/**
 * Opuštění stavby (demolition.md – Opustit a zbourat): `{ villageId, structure, id }` – obydlí,
 * ohrada, modla nebo svatyně přestane sloužit a chátrá. Server stavbu ověří znovu.
 */
export async function abandonStructure(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseStructureUseInput, abandonStructureForPlayer);
}

/** Zbourání stavby: `{ villageId, structure, id }` – vesničané ji rozeberou ze společné práce. */
export async function demolishStructure(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseStructureUseInput, demolishStructureForPlayer);
}

/**
 * Zapálení stavby (demolition.md – Rozebrat a Zapálit): `{ villageId, structure, id }` – hořlavá
 * shoří, nehořlavou vesničané zničí bez materiálu. Server stavbu ověří znovu.
 */
export async function burnStructure(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseStructureUseInput, burnStructureForPlayer);
}

/** Vrácení opuštěné stavby do užívání: `{ villageId, structure, id }`. */
export async function restoreStructure(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseStructureUseInput, restoreStructureForPlayer);
}

/**
 * Odchod do nové vsi (migration.md – fáze 3 a 4): `{ villageId, dwellingIds, destination }` – na
 * novou mapu (`{ kind: 'map', direction }`, vrátí starou ves; jedna ves, jedna mapa – jiný cíl
 * server odmítne). Server domácnosti ověří znovu.
 */
export async function leaveVillage(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseLeaveVillageInput, leaveVillageForPlayer);
}

/**
 * Odchod mladšího syna po pohřbu (seniorate.md, bod 4): `{ villageId, direction, sonName? }` –
 * výprava vyrazí hned, první zemnici umístí hráč. Server lhůtu i jméno ověří znovu.
 */
export async function choosePlayerDeparture(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseChoosePlayerDepartureInput, choosePlayerDepartureForPlayer);
}

/**
 * Lidé dorazili na novou mapu – první zemnice nové vsi: `{ villageId, dwelling }` (migration.md
 * – fáze 4). Server místo ověří znovu.
 */
export async function settleJourney(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseSettleJourneyInput, settleJourneyForPlayer);
}

/** Založení pole po čtvercích (políčkách krajiny): `{ villageId, cells: { x, y }[] }`. */
export async function placeField(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parsePlaceFieldInput, placeFieldForPlayer);
}

/**
 * Založení pohřebiště po čtvercích (políčkách krajiny): `{ villageId, cells }`. Server umístění
 * ověří znovu (`cemeteryPartsFromCells`); blízkost obydlí a vody jen varuje v náhledu.
 */
export async function placeCemetery(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parsePlaceCemeteryInput, placeCemeteryForPlayer);
}

/**
 * Založení jabloňového sadu po čtvercích (políčkách krajiny): `{ villageId, cells }`. Server
 * umístění ověří znovu (`orchardPartsFromCells`).
 */
export async function placeOrchard(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parsePlaceOrchardInput, placeOrchardForPlayer);
}

/**
 * Založení vinice po čtvercích (políčkách krajiny): `{ villageId, cells }`. Server umístění ověří
 * znovu (`vineyardPartsFromCells`) i rok (od 850).
 */
export async function placeVineyard(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parsePlaceVineyardInput, placeVineyardForPlayer);
}

/**
 * Stavba dřevěné modly nebo svatyně (happiness.md): `{ villageId, kind: 'idol' | 'shrine',
 * position }`. Server umístění ověří znovu (`checkSacredBuildingPlacement`).
 */
export async function placeSacred(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parsePlaceSacredInput, placeSacredForPlayer);
}

/**
 * Stavba humna (production-chains.md – Humno): `{ villageId, position }`. Server umístění ověří
 * znovu (`checkThreshingFloorPlacement`).
 */
export async function placeThreshingFloor(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parsePlaceThreshingFloorInput, placeThreshingFloorForPlayer);
}

/**
 * Stavba mola (boats.md – Molo): `{ villageId, position }` – pevný konec na břehu řeky, natočení
 * k vodě dopočítá server. Umístění ověří znovu (`checkPierPlacement`).
 */
export async function placePier(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parsePlaceThreshingFloorInput, placePierForPlayer);
}

/**
 * Stavba mostu (bridges.md): `{ villageId, bridge, x, z, turnDeg }` – klik na vodu a natočení;
 * osu a konce dopočítá server a umístění ověří (`checkBridgePlacement`).
 */
export async function placeBridge(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parsePlaceBridgeInput, placeBridgeForPlayer);
}

/** Hráč zahájí stavbu lomu na skalním výchozu (fortifications.md – Kámen); server místo ověří. */
export async function placeQuarry(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parsePlaceThreshingFloorInput, placeQuarryForPlayer);
}

/**
 * Stavba kostela (churches.md – Stavba): `{ villageId, type, dims, position }` – rozměry
 * `{ kind: 'round', diameter, height }` nebo `{ kind: 'long', width, length, height }`.
 */
export async function placeChurch(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parsePlaceChurchInput, placeChurchForPlayer);
}

/** Stavba dvorce ve vsi bez dvorce (manor.md – Ves bez dvorce): `{ villageId, position, plot }`. */
export async function placeManor(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parsePlaceManorInput, placeManorForPlayer);
}

/** Přestavba dvorce na kámen (manor.md – Druhy dvorce): `{ villageId }`. */
export async function rebuildManorInStone(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseVillageOnlyInput, stoneManorForPlayer);
}

/** Nová střecha shořelého kamenného dvorce (manor.md – Požár): `{ villageId }`. */
export async function roofManor(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseVillageOnlyInput, stoneManorRoofForPlayer);
}

/**
 * Nová střecha vyhořelého kostela (plán 2026-12-10-church-attack, Otázka 5): `{ villageId, churchId }`.
 */
export async function roofChurch(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseRoofChurchInput, roofChurchForPlayer);
}

/** Zapálit střechu kostela (demolition.md – Rozebrat a Zapálit): `{ villageId, churchId }`. */
export async function burnChurch(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseRoofChurchInput, burnChurchForPlayer);
}

/** Hráč zadá v lomu „nalámat do zásoby“ (fortifications.md – Kámen). */
export async function orderStoneQuarrying(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseOrderQuarryingInput, orderStoneQuarryingForPlayer);
}

/** Pozvání stavební huti (stone-masonry.md): `{ villageId, circle: 'adriatic' | 'carolingian' }`. */
export async function inviteLodge(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseInviteLodgeInput, inviteLodgeForPlayer);
}

/** Pozvání chybějícího mistra (stone-masonry.md): `{ villageId, craft }`. */
export async function inviteMaster(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseInviteMasterInput, inviteMasterForPlayer);
}

/**
 * Stavba ohrady s přístřeškem, nebo její rozšíření (oxen.md – Ohrady podle druhu): `{ villageId,
 * cells: [{ x, y }], species, grid? }` – nejvýš 4 čtverce louky, druh zvířat.
 * Server umístění ověří znovu (`penSquaresFromCells`).
 */
export async function placePen(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parsePlacePenInput, placePenForPlayer);
}

export async function upgradeRoad(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseUpgradeRoadInput, upgradeRoadForPlayer);
}

/**
 * Zemská stezka z dvorce vojvody ke kraji mapy (trade.md): `{ villageId, direction }` – server ji
 * naplánuje znovu (`planTrail` – trasa, úseky, dřevo).
 */
export async function buildTrail(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseBuildTrailInput, buildTrailForPlayer);
}

/**
 * Vozová cesta (roads.md – Vozová cesta): `{ villageId, roadId }` – kterýkoli úsek cesty hráče;
 * server trasu najde znovu (`planWagonRoad` – stejně jako náhled) a zahájí stavbu.
 */
export async function buildWagonRoad(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parsePlantRoadApplesInput, buildWagonRoadForPlayer);
}

/**
 * Výsadba jabloní podél pevné cesty (roads.md – Vysazení jabloní): `{ villageId, roadId }` –
 * server ji ověří znovu (`roadApplesOption`).
 */
export async function plantRoadApples(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parsePlantRoadApplesInput, plantRoadApplesForPlayer);
}

/**
 * Stavba řemeslné dílny (crafts.md, tesař – wagons.md): `{ villageId, craft: 'potter' | 'smith' |
 * 'burner' | 'carpenter', position, type? }`; `type` 'vypleteny' | 'srub' je nadzemní dílna
 * (workshops.md), server ověří rok, cenu i místo (`checkWorkshopPlacement`).
 */
export async function placeWorkshop(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parsePlaceWorkshopInput, placeWorkshopForPlayer);
}

/**
 * Jméno vojvody nebo jeho syna (lord.md – Jména): `{ villageId, personId, name }`. Jestli jméno
 * smí být, ověří use-case.
 */
/** Povýšení vesničana do šlechtického stavu pro ves bez vojvody (vassalage.md). */
export async function ennobleVillager(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseEnnobleInput, ennobleVillagerForPlayer);
}

/**
 * Křest vojvody (christianity.md – Křest rodu): `{ villageId }`. Rod, který křesťanství nezná, je
 * už pokřtěný nebo jehož vojvoda žije jinde, odmítne use-case s důvodem česky.
 */
export async function baptizeLord(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseBaptizeInput, (id, villageId) =>
    baptizeLordForPlayer(id, villageId),
  );
}

export async function nameLineMan(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseNameLineManInput, nameLineManForPlayer);
}

/** Zapnutí / vypnutí správce vsi (steward.md): `{ villageId, on }`. */
export async function setSteward(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseSetStewardInput, setStewardForPlayer);
}

/**
 * Lov (hunting.md – Pravidla 2; plán 2026-11-22-hunting – Úloha 9): `{ villageId }`. Lov běží ve
 * výpravě vsi a honci chybí v práci vsi zítra – vrátí pohled na ves; důvod odepření use-case
 * (`DeclareHuntRefusal`) jde jako chyba česky.
 */
export async function declareHunt(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseDeclareHuntInput, async (id, villageId) => {
    const result = await declareHuntForPlayer(id, villageId);
    return 'refused' in result ? { error: huntRefusalText(result.refused) } : result;
  });
}

/** Důvod odepření lovu česky – důvody vsi `HUNT_DENIED_TEXT`. */
function huntRefusalText(reason: DeclareHuntRefusal): string {
  switch (reason) {
    case 'no-village':
      return NOT_PLAYER_VILLAGE;
    case 'unreachable':
      // odříznutý nováček – výprava s lovem nemá odkud vyjet; text jako u výprav
      return expeditionReason('unreachable');
    case 'busy':
      return 'Zkus to znovu.';
    case 'closed-season':
    case 'no-beaters':
    case 'already':
    case 'no-game':
      return HUNT_DENIED_TEXT[reason];
    default:
      // ves nežije – use-case vrací rovnou text (jako ostatní akce vsi)
      return reason;
  }
}

/** Přejmenování vsi: `{ villageId, name }`. */
export async function renameVillage(input: unknown): Promise<VillageActionResult> {
  return villageAction(input, parseRenameVillageInput, renameVillageForPlayer);
}

/**
 * Začít znovu – nové sídlo s novou krajinou. Bez vstupu (obrazovka porážky) jen po konci hry
 * (vymřely všechny vsi – ověří use-case); `{ abandon: true }` (potvrzení v nabídce hry) i se
 * živými vsemi – rod převezme NPC. Po úspěchu klient načte stránku znovu.
 */
export async function restartGame(input?: unknown): Promise<{ ok: true } | { error: string }> {
  const id = await playerId();
  if (id === null) return { error: NOT_SIGNED_IN };
  const parsed = parseRestartGameInput(input);
  if (parsed === null) return { error: INVALID_INPUT };
  const result = await restartGameForPlayer(id, parsed);
  return result.ok ? { ok: true } : { error: result.error };
}

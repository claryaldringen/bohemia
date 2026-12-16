import {
  corveeGuests,
  dispatchCorvee,
  sendAway,
  dispatchShipment,
  peopleLegPlans,
  returnLegDays,
  shipmentDays,
  type CorveeInput,
  type MacroBundle,
} from '../domain/vassalage';
import { outboundLegPlan, returnLegPlan, type TravelLegPlan } from '../domain/world/travel-legs';
import { travelLegDays } from '../domain/world/travel-tempo';
import { NEWCOMER_REASONS } from './newcomers';
import {
  isVillageAbandoned,
  isVillageExtinct,
  isVillageTravelling,
  type Guest,
  type ShipmentBody,
  type VillageState,
} from '../domain/village';
import { cloneState } from '../domain/village/core/clone';
import { isAway } from '../domain/village/people/people';
import { departsWithPlague } from '../domain/village/disasters/plague-trips';
import type { Direction8 } from '../domain/village';
import { GRID_STEPS, OPPOSITE } from '../domain/village/people/world-grid';
import { TOTAL_GAME_DAYS } from '../domain/calendar';
import { cellDistance } from '../domain/world/placement';
import { insideWorldOrFrame } from '../domain/world/skeleton/world-mask';
import type { GridCell } from '../domain/village/people/world-grid';
import type { RiverPath } from '../domain/world/skeleton';
import type { RouteFord } from '../domain/world/route-floods';
import type { RoutePatrols } from '../domain/war/patrol-route';
import {
  riverBetween,
  routeFloodFords,
  routePatrolsOf,
  routeStages,
  villageGateOf,
  type RouteMapDeps,
} from './nearby';
import type { PatrolRepository } from './patrols';
import { deliverVillageMailSafely } from './village-mail';
import { TIDINGS } from '../domain/world/rules-tidings';
import { resolveTidings, type TidingFact } from '../domain/world/tidings';
import { tidingsToCarry } from '../domain/village/core/tidings';
import { withRouteRaids } from './caravan-raids';
import type { CaravanRepository } from './caravans';
import type { PlayerLock } from './locks';
import type { HouseRepository } from './houses';
import { recordTripReports, type TravelReportDeps } from './world-reports';
import { playerDays, type PlayerTimeDeps } from './player-time';
import { recordTravelLegs, type TravelRepository } from './travel-legs';
import {
  isIsolated,
  type LandscapeSource,
  type Settlement,
  type SettlementRepository,
  type WorldCell,
} from './settlements';
import type { VillageRecord, VillageRepository } from './villages';
import { saveVillage } from './save-village';
import { eachIsolated, Failures } from './world-task-failures';

// Zásilky mezi vsemi různých hráčů (vassalage.md – Doprava a cílová ves; plán 2026-11-03 –
// rozhodnutí 10). Postup `sendShipment` je pod zámkem držitele odesílající vsi a snese pád mezi
// kroky: 1. řádek `shipment` (rezervace, jedinečný `refId`), 2. odesílající ves se uloží se
// zásilkou na cestě (zboží a lidé zmizí, výprava nese `shipmentId`), 3. událost `shipment` do
// schránky cílové vsi (`ref` = `ship:<id>`, druhý zápis se zahodí) a `posted_at`. Co se po pádu
// zastavilo, dokončí `reconcileShipments`: řádek bez uložené vsi se zruší, řádek s uloženou vsí
// bez události se dopíše – právě jednou.
//
// Příjezd do vsi, která zatím zanikla (vymřela, opuštěná) nebo zmizela: zboží i lidé se VRÁTÍ
// odesílateli (zpáteční událost schránky, stejná doba cesty). Schránka spící vsi se nikdy
// nepoužije (docs/code/village-core.md), takže bez vrácení by zboží zmizelo a porušila by se
// bilance; stejné pravidlo platí, když cíl zanikne ještě před odesláním události.

/** Kolikrát se zkusí verzovaný zápis vsi při souběžné změně. */
const SAVE_ATTEMPTS = 5;
/** Dostatečně vzdálený den pro „všechny nespotřebované události“ – konec světa (vejde se do DB). */
const FAR_DAY = TOTAL_GAME_DAYS;

/** Souběh se zápisem vsi (verze řádku) – přechodná chyba, zkusit znovu (absence.md – správce). */
export const SHIPMENT_RACE = 'Ves se mezitím změnila, zkus to znovu.';

/** Cílová ves se stěhuje (ves na cestě se nesimuluje – zásilku ani lidi by nepřijala). */
export const SHIPMENT_TARGET_TRAVELLING = 'Cílová ves je na cestě, pošli to, až dorazí.';

/** Řádek zásilky (tabulka `shipment`). */
export interface ShipmentRecord {
  id: string;
  fromVillageId: string;
  toVillageId: string;
  /** Co zásilka veze – přesně to, co dojde do schránky cílové vsi. */
  body: ShipmentBody;
  purpose: string;
  /** Jedinečný klíč odeslání (volající: dialog, dohoda…) – opakované odeslání nic nezdvojí. */
  refId: string;
  sentDay: number;
  arrivesDay: number;
  /** Událost je zapsaná ve schránce (null – ještě ne, obnoví `reconcileShipments`). */
  postedAt: Date | null;
  /** Zásilka je vyřízená (doručená, nebo vrácená) – už nic neřeší. */
  settledAt: Date | null;
}

/** Port: zásilky na cestě mezi vsemi hráčů (docs/code/vassalage.md – Zásilky). */
export interface ShipmentRepository {
  /** Nový řádek; jedinečný `refId` – existuje-li, vrátí `created: false` a stávající řádek. */
  reserve(
    input: Omit<ShipmentRecord, 'id' | 'postedAt' | 'settledAt'>,
  ): Promise<{ record: ShipmentRecord; created: boolean }>;
  findByRef(refId: string): Promise<ShipmentRecord | null>;
  /** Řádek podle id (`TradeExpedition.shipmentId` – tlačítko Domů). */
  byId(id: string): Promise<ShipmentRecord | null>;
  /** Řádky bez zapsané události (po pádu), nejstarší napřed. */
  unposted(): Promise<ShipmentRecord[]>;
  /** Zapsané a nevyřízené zásilky (na cestě). */
  open(): Promise<ShipmentRecord[]>;
  /** Zásilky na cestě do vsi `toVillageId` (zapsané, nevyřízené) – seznam „na cestě“. */
  onTheWay(toVillageId: string): Promise<ShipmentRecord[]>;
  markPosted(id: string, at: Date): Promise<void>;
  settle(id: string, at: Date): Promise<void>;
  /** Zruší rezervaci, jejíž odeslání se nedokončilo (ves se neuložila). */
  remove(id: string): Promise<void>;
}

export interface ShipmentDeps extends TravelReportDeps, RouteMapDeps {
  shipments: ShipmentRepository;
  /**
   * Fakta map cesty (`RouteMapDeps`) a stopy přepadení karavan (`raids` – nosiči zásilky vidí stopy
   * na mapách cesty a nesou zprávu dál; news.md – Přepadení karavany, bod 2). Bez stop – zprávy
   * odesílatele bez nich.
   */
  caravans?: Pick<CaravanRepository, 'mapsOn'> & Partial<Pick<CaravanRepository, 'raids'>>;
  /**
   * Rod odesílatele pro zprávy o mapách cesty (plán 2026-12-04 – Úloha 6); bez něj (a bez
   * `worldReports` a `worldDirectory`) se zprávy nepíšou.
   */
  houses?: Pick<HouseRepository, 'activeOf'>;
  /**
   * Seed světa – řeka kostry k cílové vsi (`shipmentRiver`), po které ves s čluny pošle zásilku
   * člunem, a hranice světa (maska – do hor zásilka nedojde). Chybí (testy jádra) – zásilky jdou
   * po zemi jako dosud a hranice je kruh rámce (`insideWorldOrFrame`).
   */
  worldSeed?: number;
  /**
   * Registr hlídek – zásilka u hlídek na cestě (`routePatrolsOf`; docs/design/patrols.md,
   * Rozhodnutí plánu 7) – a krajiny sídel pro branky dvorců (chybí – generovaná krajina). Bez
   * registru (testy jádra) cesta bez hlídek.
   */
  patrols?: Pick<PatrolRepository, 'onCells'>;
  landscapes?: LandscapeSource;
  /**
   * Registr cest – nohy zásilek a lidí po zemi pro scénu mapy (plán 2026-12-05-travel-tempo –
   * Úloha 6). Chybí (testy jádra) – nic se nezapisuje.
   */
  travel?: Pick<TravelRepository, 'record'> & Partial<Pick<TravelRepository, 'turn'>>;
  villages: VillageRepository;
  settlements: SettlementRepository;
  locks: PlayerLock;
  now: () => Date;
}

/**
 * Řeka kostry z mapy `from` do mapy `to` (boats.md – Vozí všechno, co vůz): po proudu nebo proti
 * proudu téže řeky; null – bez seedu světa (`ShipmentDeps.worldSeed`), v téže mapě nebo bez řeky.
 */
export function shipmentRiver(
  deps: Pick<ShipmentDeps, 'worldSeed'>,
  from: GridCell,
  to: GridCell,
): RiverPath | null {
  const cells = cellDistance(from, to);
  if (deps.worldSeed === undefined || cells === 0) return null;
  return riverBetween(deps.worldSeed, from, to, cells);
}

/**
 * Brody řek kostry na cestě zásilky (`routeFloodFords` – plán mostů, Úloha 18): za povodně zásilka
 * po zemi počká, až voda opadne. Bez seedu světa a v místní mřížce odříznutého rodu žádné.
 */
async function shipmentFords(
  deps: Pick<ShipmentDeps, 'worldSeed' | 'villages' | 'settlements'>,
  from: ShipmentPlace,
  to: ShipmentPlace,
): Promise<RouteFord[]> {
  if (deps.worldSeed === undefined || from.isolated || to.isolated) return [];
  return routeFloodFords(deps, deps.worldSeed, from.cell, to.cell);
}

/**
 * Úseky cesty zásilky a lidí z vsi `home` (na `from`) k vsi `targetVillageId` (na `to`) tempem
 * výprav (`routeStages` – travel.md, Pravidla 1; plán 2026-12-05-travel-tempo – Úloha 4): fakta map
 * cesty z úložiště karavan (`ShipmentDeps.caravans`); v místní mřížce odříznutého rodu bez dotazu
 * (typické mapy).
 */
export function shipmentStages(
  deps: RouteMapDeps,
  from: ShipmentPlace,
  to: ShipmentPlace,
  home: Pick<VillageState, 'trails' | 'roads'>,
  targetVillageId: string,
): Promise<number[]> {
  return routeStages(from.isolated || to.isolated ? {} : deps, {
    from: from.cell,
    to: to.cell,
    targetVillageId,
    home,
  });
}

/**
 * Hlídky na cestě zásilky z `from` do `to` tam i zpět (`routePatrolsOf`): konce úseček u branek
 * dvorců odesílatele a příjemce. V místní mřížce odříznutého rodu žádné.
 */
async function shipmentPatrols(
  deps: ShipmentDeps,
  from: { place: ShipmentPlace; village: VillageRecord },
  to: { place: ShipmentPlace; village: VillageRecord },
): Promise<RoutePatrols | undefined> {
  if (from.place.isolated || to.place.isolated) return undefined;
  return routePatrolsOf(
    deps,
    { from: from.place.cell, to: to.place.cell, travellerVillageId: from.village.id },
    (end) => villageGateOf(deps, end === 'from' ? from.village : to.village),
  );
}

/** `boats` – zásilka jede člunem (kolik člunů; chybí = po zemi). */
export type SendShipmentResult =
  | { ok: true; shipmentId: string; arrivesDay: number; boats?: number }
  | { ok: false; reason: string };

/**
 * Ves se nesimuluje – nic neposílá ani nepřijímá (záznam chybí, vymřela, opuštěná). Sdílí ho
 * pošta mezi vsemi (`village-mail.ts`).
 */
export function sleeps(record: VillageRecord | null): boolean {
  return record === null || isVillageExtinct(record.state) || isVillageAbandoned(record.state);
}

/**
 * Stěhuje se ves (ves na cestě – migration.md)? Nesimuluje se, události schránky z dní cesty
 * nepoužije – zásilky, robotu ani muže nepřijme (markets.md – Rozhodnutí plánu 4, bod 11: ves na
 * cestě není cílem výprav; co by do ní dorazilo, vrací se domů).
 */
function travelling(record: VillageRecord | null): boolean {
  return record !== null && isVillageTravelling(record.state);
}

/** Smí ves `villageId` přijímat zásilky a lidi – existuje, nezanikla, nestěhuje se a má sídlo? */
export async function canReceive(
  deps: Pick<ShipmentDeps, 'villages' | 'settlements'>,
  villageId: string,
): Promise<boolean> {
  const to = await deps.villages.find(villageId);
  return !sleeps(to) && !travelling(to) && (await placeOf(deps, to!)) !== null;
}

/** Směr prvního kroku z políčka `from` k `to` (stejné políčko – sever). */
export function stepToward(
  from: { x: number; y: number },
  to: { x: number; y: number },
): Direction8 {
  const sx = Math.sign(to.x - from.x);
  const sy = Math.sign(to.y - from.y);
  for (const [direction, step] of Object.entries(GRID_STEPS) as [
    Direction8,
    { x: number; y: number },
  ][]) {
    if (step.x === sx && step.y === sy) return direction;
  }
  return 'N';
}

/** Kde ves leží: políčko a držitel; `isolated` – v místní mřížce odříznutého rodu. */
export interface ShipmentPlace {
  cell: { x: number; y: number };
  ownerId: string;
  isolated: boolean;
}

/**
 * Políčko vsi sídla pro vzdálenost zásilky: mapa světa (sídlo z doby před mřížkou – počátek),
 * odříznutý rod (newcomers.md) místní mřížka. Sdílí ho krok jídla domény (`domain-food.ts`).
 */
export function settlementCell(settlement: Settlement): WorldCell {
  return settlement.worldCell ?? settlement.localCell ?? { x: 0, y: 0 };
}

/** Poloha vsi (`settlementCell`) a držitel; sídlo v archivu nebo neznámé – null. */
export async function placeOf(
  deps: { settlements: Pick<SettlementRepository, 'find'> },
  village: VillageRecord,
): Promise<ShipmentPlace | null> {
  const settlement = await deps.settlements.find(village.settlementId);
  if (!settlement) return null;
  return {
    cell: settlementCell(settlement),
    ownerId: settlement.ownerId,
    isolated: isIsolated(settlement),
  };
}

/** Odříznutý rod posílá jen mezi vlastními vsemi – cizí ho nevidí a on je (newcomers.md). */
export function crossesIsolation(a: ShipmentPlace, b: ShipmentPlace): boolean {
  return (a.isolated || b.isolated) && a.ownerId !== b.ownerId;
}

/**
 * Nohy `plans` cesty vsi `homeVillageId` z `from` do `to` do registru cest (`recordTravelLegs`).
 * Odříznutý rod (místní mřížka – newcomers.md) ne – scéna mapy světa ho nemá kde ukázat.
 */
async function recordPlaceLegs(
  deps: Pick<ShipmentDeps, 'travel'>,
  homeVillageId: string,
  from: ShipmentPlace,
  to: ShipmentPlace,
  plans: readonly TravelLegPlan[],
): Promise<void> {
  if (from.isolated || to.isolated || plans.length === 0) return;
  await recordTravelLegs(deps, { homeVillageId, from: from.cell, to: to.cell, plans });
}

/**
 * Pošle zásilku z vsi `fromVillageId` do vsi `toVillageId` (jiného hráče, může být i téhož rodu):
 * zboží a lidé ze svazku `bundle` odejdou hned, dojdou za dny cesty tempem výprav
 * (`shipmentStages`) od `today`.
 * Ves odesílatele se napřed dopočítá volající (stav v den `today`); mez dopravy (`transportLimit`)
 * hlídá dialog. Opakované volání se stejným `refId` nic nezdvojí. Nedostatek nebo zaniklý cíl
 * → `{ ok: false, reason }`. Po zemi zapíše do registru cest (`ShipmentDeps.travel`) nohu tam
 * a nosičů zpět (`ship:<refId>:there|back`); člun ne.
 */
export async function sendShipment(
  deps: ShipmentDeps,
  input: {
    fromVillageId: string;
    toVillageId: string;
    bundle: MacroBundle;
    purpose: string;
    refId: string;
    today: number;
    /** Jídlo domény – dobytek se v cíli porazí (hillfort.md – Jídlo domény). */
    domain?: true;
    /**
     * Jen nanečisto – ověří cíl, cestu i zboží jako ostré odeslání, ale nic neuloží (Odvody z víc
     * vsí ověří všechny vsi dřív, než první zásilka odejde). Už odeslaná zásilka s `refId` projde.
     */
    dryRun?: true;
  },
): Promise<SendShipmentResult> {
  const from = await deps.villages.find(input.fromVillageId);
  if (!from) return { ok: false, reason: 'Odesílající ves neexistuje.' };
  const fromPlace = await placeOf(deps, from);
  if (!fromPlace) return { ok: false, reason: 'Odesílající ves nemá sídlo.' };
  return deps.locks.run(fromPlace.ownerId, () => sendShipmentLocked(deps, input));
}

/**
 * Hráč, pod jehož zámkem ves `villageId` odesílá (držitel jejího sídla); null, když ves nebo sídlo
 * chybí.
 */
export async function shipmentLockOwner(
  deps: Pick<ShipmentDeps, 'villages' | 'settlements'>,
  villageId: string,
): Promise<string | null> {
  const village = await deps.villages.find(villageId);
  return village ? ((await placeOf(deps, village))?.ownerId ?? null) : null;
}

/**
 * `sendShipment` pro volajícího, který zámek držitele odesílající vsi (`shipmentLockOwner`) už
 * drží – výkupné ho drží spolu se zámkem věznitele kolem platby i propuštění (`prisoners.ts`)
 * a zámek není reentrantní.
 */
export async function sendShipmentLocked(
  deps: ShipmentDeps,
  input: Parameters<typeof sendShipment>[1],
): Promise<SendShipmentResult> {
  const existing = await deps.shipments.findByRef(input.refId);
  if (existing && input.dryRun) return doneResult(existing);
  if (existing) {
    // opakované odeslání (po pádu, dvojklik): dokončit rozdělané, nebo – řádek bez uložené vsi – začít znovu
    if (existing.postedAt !== null) return doneResult(existing);
    if ((await finishUnposted(deps, existing, input.today)) !== 'cancelled') {
      return doneResult(existing);
    }
  }
  if (input.fromVillageId === input.toVillageId) {
    return { ok: false, reason: 'Zásilka nemůže jít do téže vsi.' };
  }
  const to = await deps.villages.find(input.toVillageId);
  if (sleeps(to)) return { ok: false, reason: 'Cílová ves zanikla.' };
  if (travelling(to)) return { ok: false, reason: SHIPMENT_TARGET_TRAVELLING };
  const toPlace = await placeOf(deps, to!);
  if (!toPlace) return { ok: false, reason: 'Cílová ves nemá sídlo.' };
  if (!insideWorldOrFrame(deps.worldSeed, toPlace.cell)) {
    return { ok: false, reason: NEWCOMER_REASONS.beyondBorder };
  }
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
    const from = await deps.villages.find(input.fromVillageId);
    if (sleeps(from)) return { ok: false, reason: 'Odesílající ves nevysílá.' };
    const fromPlace = await placeOf(deps, from!);
    if (!fromPlace) return { ok: false, reason: 'Odesílající ves nemá sídlo.' };
    if (crossesIsolation(fromPlace, toPlace)) {
      return { ok: false, reason: NEWCOMER_REASONS.isolatedTarget };
    }
    const cells = cellDistance(fromPlace.cell, toPlace.cell);
    const river = shipmentRiver(deps, fromPlace.cell, toPlace.cell);
    const fords = await shipmentFords(deps, fromPlace, toPlace);
    const patrols = await shipmentPatrols(
      deps,
      { place: fromPlace, village: from! },
      { place: toPlace, village: to! },
    );
    const stages = await shipmentStages(deps, fromPlace, toPlace, from!.state, to!.id);
    const sent = dispatchShipment(from!.state, input.today, {
      bundle: input.bundle,
      cells,
      stages,
      ...(river ? { river } : {}),
      ...(fords.length > 0 ? { fords } : {}),
      ...(patrols ? { patrols } : {}),
      firstStep: stepToward(fromPlace.cell, toPlace.cell),
      toName: to!.name,
      fromName: from!.name,
      fromVillageId: from!.id,
      purpose: input.purpose,
      ...(input.domain ? { domain: true as const } : {}),
    });
    if (!sent.ok) return sent;
    if (input.dryRun) return { ok: true, shipmentId: '', arrivesDay: sent.arrivesDay };
    const { record } = await deps.shipments.reserve({
      fromVillageId: from!.id,
      toVillageId: to!.id,
      body: await withShipmentTidings(
        deps,
        sent.body,
        { village: from!, place: fromPlace },
        { village: to!, place: toPlace },
        input.today,
      ),
      purpose: input.purpose,
      refId: input.refId,
      sentDay: input.today,
      arrivesDay: sent.arrivesDay,
    });
    const expedition = sent.state.trade?.expeditions.find(
      (e) => e.kind === 'shipment' && e.shipmentId === undefined,
    );
    if (expedition) expedition.shipmentId = record.id;
    const saved = await saveVillage(deps.villages, from!, sent.state);
    if (!saved) {
      await deps.shipments.remove(record.id);
      continue;
    }
    await post(deps, record);
    // nohy nosičů po zemi do registru cest – tam od dneška, zpět do dne návratu (člun ne)
    if (sent.legs && sent.party) {
      const legs = sent.legs;
      const common = { kind: 'shipment' as const };
      await recordPlaceLegs(deps, from!.id, fromPlace, toPlace, [
        outboundLegPlan({
          ...common,
          key: `ship:${input.refId}:there`,
          departDay: input.today,
          leg: legs.there,
          party: sent.party.there,
        }),
        returnLegPlan({
          ...common,
          key: `ship:${input.refId}:back`,
          homeDay: sent.arrivesDay + travelLegDays(legs.back),
          leg: legs.back,
          party: sent.party.back,
        }),
      ]);
    }
    // mýto hlídkám (`toll-paid`) z odchozí schránky hned; po pádu ho doručí worker
    if (sent.state.outbox?.some((m) => m.body.kind === 'toll-paid')) {
      await deliverVillageMailSafely(deps, from!.id);
    }
    const boats = expedition?.boats?.length ?? 0;
    // rod ví, kudy zásilka šla (člunem po řece, jinak po zemi)
    await recordTripReports(deps, (await deps.houses?.activeOf(fromPlace.ownerId))?.id, {
      from: fromPlace.cell,
      to: toPlace.cell,
      day: input.today,
      river: boats > 0 ? river : null,
    });
    return {
      ok: true,
      shipmentId: record.id,
      arrivesDay: record.arrivesDay,
      ...(boats > 0 ? { boats } : {}),
    };
  }
  return { ok: false, reason: SHIPMENT_RACE };
}

/**
 * Zprávy nosičů zásilky tam (news.md – Pravidla 2, Mor; plán zpráv – Úlohy 5 a 6): mor odesílatele
 * o sobě dostane odesílatele a zprávy o moru vzdálenost od příjemce (`resolveTidings`; odříznutý rod
 * políčka mapy světa nemá); přepadení ze stop na mapách cesty platná v den odeslání `day`
 * (`withRouteRaids`). Zásilka bez zpráv (odesílatel mimo zprávy) beze změny; odříznutý rod nebo bez
 * stop – bez stop.
 */
async function withShipmentTidings(
  deps: Pick<ShipmentDeps, 'caravans'>,
  body: ShipmentBody,
  from: { village: VillageRecord; place: ShipmentPlace },
  to: { village: VillageRecord; place: ShipmentPlace },
  day: number,
): Promise<ShipmentBody> {
  if (body.tidings === undefined) return body;
  return { ...body, tidings: await routeTidings(deps, body.tidings, from, to, day) };
}

/**
 * Zprávy nositelů z `from` do `to` (zásilka, hosté – plán zpráv, Úlohy 5–7): mor odesílatele o sobě
 * dostane odesílatele, zprávy o moru vzdálenost od příjemce (`resolveTidings`), přepadení ze stop
 * na mapách cesty platná v den odchodu `day` (`withRouteRaids`; odříznutý rod nebo bez stop – bez
 * stop).
 */
async function routeTidings(
  deps: Pick<ShipmentDeps, 'caravans'>,
  facts: readonly TidingFact[],
  from: { village: VillageRecord; place: ShipmentPlace },
  to: { village: VillageRecord; place: ShipmentPlace },
  day: number,
): Promise<TidingFact[]> {
  const cellOf = (p: ShipmentPlace): GridCell | null =>
    p.isolated ? null : { x: p.cell.x, y: p.cell.y };
  const tidings = resolveTidings(
    facts,
    { villageId: from.village.id, name: from.village.name, cell: cellOf(from.place) },
    { villageId: to.village.id, cell: cellOf(to.place) },
  );
  const raids = deps.caravans?.raids;
  if (!raids || from.place.isolated || to.place.isolated) return tidings;
  const traces = await raids.call(deps.caravans, day - TIDINGS.raidDays);
  return withRouteRaids(tidings, traces, from.place.cell, to.place.cell, day);
}

function doneResult(record: ShipmentRecord): SendShipmentResult {
  return { ok: true, shipmentId: record.id, arrivesDay: record.arrivesDay };
}

/** Zapíše událost do schránky cílové vsi a řádek označí (druhý zápis téhož `ref` se zahodí). */
async function post(deps: ShipmentDeps, record: ShipmentRecord): Promise<void> {
  await deps.villages.inbox.post({
    villageId: record.toVillageId,
    day: record.arrivesDay,
    ref: `ship:${record.id}`,
    body: { kind: 'shipment', shipment: record.body },
  });
  await deps.shipments.markPosted(record.id, deps.now());
}

/** Vrátí zásilku odesílateli (cíl zanikl): zpáteční událost, stejná doba cesty; řádek se vyřídí. */
async function returnToSender(
  deps: ShipmentDeps,
  record: ShipmentRecord,
  target: VillageRecord | null,
  today: number,
): Promise<void> {
  const sender = await deps.villages.find(record.fromVillageId);
  if (!sender || sleeps(sender)) {
    // vymřeli oba – není komu vracet
    await deps.shipments.settle(record.id, deps.now());
    return;
  }
  await deps.villages.inbox.post({
    villageId: record.fromVillageId,
    day: today + (record.arrivesDay - record.sentDay),
    ref: `ship-back:${record.id}`,
    body: {
      kind: 'shipment',
      shipment: {
        ...withoutDomain(record.body),
        key: `${record.body.key}:back`,
        fromVillageId: record.toVillageId,
        fromName: target?.name ?? '',
        direction: OPPOSITE[record.body.direction],
        returned: true,
      },
    },
  });
  if (record.postedAt === null) await deps.shipments.markPosted(record.id, deps.now());
  await deps.shipments.settle(record.id, deps.now());
}

/**
 * Zásilka dávek otočená domů (tlačítko Domů – trade.md, Návrat výpravy; Martin 7. 12. 2026: „Ano,
 * mají“; stav vsi už nese `TradeExpedition.turnedDay` – `turnShipmentHome`): nepoužitý příchod ze
 * schránky cíle (den po jeho `lastDay`) se vrátí odesílateli zpáteční událostí `ship-back:<id>`
 * (`returned` + `turned`) v den návratu nosičů `returnDay`, teprve pak zmizí ze schránky cíle
 * (`withdraw`) – pád mezi tím příště zapíše týž `ref` a smaže. Noha tam v registru cest končí ráno
 * dne otočení, zpět je zrcadlo (`TravelRepository.turn`). Řádek se vyřídí (seznam „na cestě“ pána
 * ho nemá). Příchod, který cíl už použil, zůstane doručený. true = zásilka se vrací.
 */
export async function turnShipment(
  deps: Pick<ShipmentDeps, 'villages' | 'travel' | 'now'> & {
    shipments: Pick<ShipmentRepository, 'settle'>;
  },
  record: ShipmentRecord,
  turn: { turnedDay: number; returnDay: number },
): Promise<boolean> {
  if (record.settledAt !== null) return false;
  await deps.travel?.turn?.({
    there: `ship:${record.refId}:there`,
    back: `ship:${record.refId}:back`,
    atMilli: turn.turnedDay * 1000,
  });
  const target = await deps.villages.find(record.toVillageId);
  const back = await unconsumed(deps, record, target);
  if (back) {
    await deps.villages.inbox.post({
      villageId: record.fromVillageId,
      day: turn.returnDay,
      ref: `ship-back:${record.id}`,
      body: {
        kind: 'shipment',
        shipment: {
          ...withoutDomain(record.body),
          key: `${record.body.key}:back`,
          fromVillageId: record.toVillageId,
          fromName: target?.name ?? '',
          direction: OPPOSITE[record.body.direction],
          returned: true,
          turned: true,
        },
      },
    });
    await deps.villages.inbox.withdraw(record.toVillageId, `ship:${record.id}`);
  }
  await deps.shipments.settle(record.id, deps.now());
  return back;
}

/** Odesílatel zásilku `record` otočil domů (`turnShipmentHome`) – den otočení a návratu; jinak null. */
function turnedOf(
  sender: VillageRecord | null,
  record: ShipmentRecord,
): { turnedDay: number; returnDay: number } | null {
  const e = sender?.state.trade?.expeditions.find((x) => x.shipmentId === record.id);
  if (e?.turnedDay === undefined) return null;
  return { turnedDay: e.turnedDay, returnDay: e.startedDay + e.days };
}

/**
 * Dokončí řádek bez zapsané události: odesílající ves už zásilku nese (`shipmentId` ve výpravě)
 * → událost do schránky cíle (nebo zpět odesílateli, zanikl-li cíl); jinak se ves neuložila
 * a rezervace se zruší (zboží ve vsi zůstalo). Volající drží zámek držitele odesílatele.
 */
async function finishUnposted(
  deps: ShipmentDeps,
  record: ShipmentRecord,
  today: number,
): Promise<'posted' | 'returned' | 'cancelled'> {
  const sender = await deps.villages.find(record.fromVillageId);
  const carried = sender?.state.trade?.expeditions.some((e) => e.shipmentId === record.id) ?? false;
  if (!carried) {
    await deps.shipments.remove(record.id);
    return 'cancelled';
  }
  const target = await deps.villages.find(record.toVillageId);
  if (sleeps(target) || skipsArrival(target, record)) {
    await returnToSender(deps, record, target, today);
    return 'returned';
  }
  await post(deps, record);
  return 'posted';
}

/**
 * Přejde cíl příjezd zásilky na cestě? Ves, která se vydala na cestu dřív, než zásilka dorazila,
 * se nesimuluje a událost dne příjezdu nepoužije (`advanceVillage` jen posune den) – zásilka se
 * vrátí odesílateli jako do zaniklé vsi, nic se neztratí.
 */
function skipsArrival(target: VillageRecord | null, record: ShipmentRecord): boolean {
  const journey = target?.state.journey;
  return journey !== undefined && record.arrivesDay > journey.departedDay;
}

/** Zapsala schránka cíle událost téhle zásilky a ještě ji nepoužila? */
async function unconsumed(
  deps: Pick<ShipmentDeps, 'villages'>,
  record: ShipmentRecord,
  target: VillageRecord | null,
): Promise<boolean> {
  if (!target || skipsArrival(target, record)) return true;
  const pending = await deps.villages.inbox.pending(
    record.toVillageId,
    target.state.lastDay,
    FAR_DAY,
  );
  return pending.some((e) => e.body.kind === 'shipment' && e.body.shipment.key === record.body.key);
}

/**
 * Obnova zásilek (worker 1× za minutu v úlohách světa): dopíše události řádkům, které se po pádu
 * nedostaly do schránky (`finishUnposted`), a vrátí odesílateli zásilky, jejichž cíl mezitím zanikl
 * dřív, než událost použil; doručené zásilky vyřídí. Každý řádek pod zámkem držitele odesílatele
 * (zaneprázdněného přeskočí – příště). Vrací, kolik zásilek dopsala nebo vrátila. Zpáteční cesta
 * vrácené zásilky začíná dnes ve dni držitele odesílatele (`offsets` – posun času hráče, ves jede
 * v jeho dni; bez sídla den světa `today`).
 */
export async function reconcileShipments(
  deps: ShipmentDeps & PlayerTimeDeps,
  today: number,
): Promise<number> {
  const dayOf = playerDays(deps, today);
  let fixed = 0;
  // nedopsané a otevřené řádky jsou různé řádky – chyba jedné skupiny druhou nezastaví
  const failures = new Failures();
  await failures.run(() =>
    eachIsolated(deps.shipments.unposted(), async (record) => {
      fixed += await underLock(deps, record, async (ownerId) => {
        const outcome = await finishUnposted(deps, record, await dayOf(ownerId));
        return outcome === 'cancelled' ? 0 : 1;
      });
    }),
  );
  await failures.run(() =>
    eachIsolated(deps.shipments.open(), async (record) => {
      fixed += await underLock(deps, record, async (ownerId) => {
        const target = await deps.villages.find(record.toVillageId);
        // cíl se načte jednou – stejný stav posoudí spánek i nepoužitou událost
        if (await unconsumed(deps, record, target)) {
          // otočená domů, ale use-case spadl po uložení vsi – dokončit (`turnShipment`)
          const turned = turnedOf(await deps.villages.find(record.fromVillageId), record);
          if (turned) return (await turnShipment(deps, record, turned)) ? 1 : 0;
          if (!sleeps(target) && !skipsArrival(target, record)) return 0;
          await returnToSender(deps, record, target, await dayOf(ownerId));
          return 1;
        }
        await deps.shipments.settle(record.id, deps.now());
        return 0;
      });
    }),
  );
  failures.throwIfAny();
  return fixed;
}

/**
 * Spustí `run` pod zámkem držitele odesílající vsi (dostane jeho id; ztracený – null);
 * zaneprázdněného přeskočí.
 */
async function underLock(
  deps: ShipmentDeps,
  record: ShipmentRecord,
  run: (ownerId: string | null) => Promise<number>,
): Promise<number> {
  const from = await deps.villages.find(record.fromVillageId);
  const place = from ? await placeOf(deps, from) : null;
  if (!place) {
    // odesílatel zanikl i s řádkem v obnově – nemá komu patřit zámek, dokončí se bez něj
    return run(null);
  }
  const owner = place.ownerId;
  const result = await deps.locks.tryRun(owner, () => run(owner));
  return result.ran ? result.value : 0;
}

/**
 * Pošle lidi z vsi `fromVillageId` na robotu do vsi `toVillageId` (vassalage.md – Lidé a robota;
 * plán 2026-11-03 – rozhodnutí 11): `laborDays` člověkodní v pánově vsi, cesta se nepočítá – jde
 * tempem výprav (`shipmentStages`; Martin 5. 12. 2026: „ano, zpomal i je“). Lidé
 * zůstanou ve stavu domovské vsi s `away` (`dispatchCorvee`), hostitel dostane událost schránky
 * `guests-arrive` v den příchodu (`ref` = `guests:<refId>:<domovská ves>` – ochrana jedné vsi
 * sdílí `refId` mezi vsemi pána; druhý zápis se zahodí). Ves odesílatele
 * se napřed dopočítá volající (stav v den `today`). Pod zámkem držitele odesílatele; opakování se
 * stejným `refId` (po pádu mezi uložením vsi a zápisem do schránky, dvojklik) lidi znovu nepošle,
 * jen dopíše událost (a nohy do registru cest – `peopleLegPlans`: tam a zpět po dnech návratu).
 * Vrací den příchodu do pánovy vsi.
 */
export async function sendCorvee(
  deps: ShipmentDeps,
  input: {
    fromVillageId: string;
    toVillageId: string;
    laborDays: number;
    refId: string;
    today: number;
    /** Jen nanečisto – ověří cíl a lidi, nic neuloží (`sendShipment` – `dryRun`). */
    dryRun?: true;
  },
): Promise<SendCorveeResult> {
  const from = await deps.villages.find(input.fromVillageId);
  if (!from) return { ok: false, reason: 'Odesílající ves neexistuje.' };
  const fromPlace = await placeOf(deps, from);
  if (!fromPlace) return { ok: false, reason: 'Odesílající ves nemá sídlo.' };
  return deps.locks.run(fromPlace.ownerId, () => sendCorveeLocked(deps, input));
}

export type SendCorveeResult = { ok: true; arrivesDay: number } | { ok: false; reason: string };

async function sendCorveeLocked(
  deps: ShipmentDeps,
  input: Parameters<typeof sendCorvee>[1],
): Promise<SendCorveeResult> {
  if (input.fromVillageId === input.toVillageId) {
    return { ok: false, reason: 'Robota nemůže jít do téže vsi.' };
  }
  const to = await deps.villages.find(input.toVillageId);
  if (sleeps(to)) return { ok: false, reason: 'Cílová ves zanikla.' };
  if (travelling(to)) return { ok: false, reason: SHIPMENT_TARGET_TRAVELLING };
  const toPlace = await placeOf(deps, to!);
  if (!toPlace) return { ok: false, reason: 'Cílová ves nemá sídlo.' };
  if (!insideWorldOrFrame(deps.worldSeed, toPlace.cell)) {
    return { ok: false, reason: NEWCOMER_REASONS.beyondBorder };
  }
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
    const from = await deps.villages.find(input.fromVillageId);
    if (sleeps(from)) return { ok: false, reason: 'Odesílající ves nevysílá.' };
    const fromPlace = await placeOf(deps, from!);
    if (!fromPlace) return { ok: false, reason: 'Odesílající ves nemá sídlo.' };
    if (crossesIsolation(fromPlace, toPlace)) {
      return { ok: false, reason: NEWCOMER_REASONS.isolatedTarget };
    }
    const stages = await shipmentStages(deps, fromPlace, toPlace, from!.state, to!.id);
    const travelDays = shipmentDays(stages, input.today).arrive;
    const corvee: CorveeInput = {
      laborDays: input.laborDays,
      travelDays,
      // zpět od konce roboty – v zimě sněhem (travel.md – Pravidla 1, sníh)
      returnDays: (fromDay) => returnLegDays(stages, fromDay),
      homeVillageId: from!.id,
      hostVillageId: to!.id,
      hostName: to!.name,
      refId: input.refId,
    };
    const arrivesDay = input.today + travelDays;
    // už odeslaná robota (opakování) – jen dopsat událost hostiteli
    const legs = (state: VillageState): Promise<void> =>
      recordPlaceLegs(
        deps,
        from!.id,
        fromPlace,
        toPlace,
        peopleLegPlans(state, {
          refId: input.refId,
          homeVillageId: from!.id,
          departDay: input.today,
          stages,
        }),
      );
    const already = corveeGuests(from!.state, corvee);
    if (already.length > 0 && input.dryRun) return { ok: true, arrivesDay };
    if (already.length > 0) {
      await postGuests(
        deps,
        { village: to!, place: toPlace },
        arrivesDay,
        { village: from!, place: fromPlace },
        input.refId,
        already,
        input.today,
      );
      await legs(from!.state);
      return { ok: true, arrivesDay };
    }
    const sent = dispatchCorvee(from!.state, input.today, corvee);
    if (!sent.ok) return sent;
    if (sent.guests.length === 0 || input.dryRun) return { ok: true, arrivesDay };
    if (!(await saveVillage(deps.villages, from!, sent.state))) continue;
    await postGuests(
      deps,
      { village: to!, place: toPlace },
      arrivesDay,
      { village: from!, place: fromPlace },
      input.refId,
      sent.guests,
      input.today,
    );
    await legs(sent.state);
    return { ok: true, arrivesDay };
  }
  return { ok: false, reason: SHIPMENT_RACE };
}

/**
 * Pošle muže `personIds` z vsi `fromVillageId` na čas do vsi `toVillageId` – služba na svolání
 * (`days` dní u hostitele, cesta se nepočítá – jde tempem výprav, `shipmentStages`) nebo ochrana
 * (`days` null – vrátí je odvolání) (vassalage.md – Svolání, Ochrana vojskem). Zůstanou ve stavu domovské vsi s `away`, hostitel
 * dostane `guests-arrive` v den příchodu. Pod zámkem držitele odesílatele, ves napřed dopočítá
 * volající; opakování se stejným `refId` muže znovu nepošle, jen dopíše událost. Kdo už je pryč
 * nebo ve vsi není, se odmítne. Do registru cest noha tam, služba i zpět (`peopleLegPlans`);
 * ochrana zpět až s propuštěním (`sendGuardsHome`).
 */
export async function sendMen(
  deps: ShipmentDeps,
  input: {
    fromVillageId: string;
    toVillageId: string;
    personIds: readonly number[];
    kind: 'service' | 'protection';
    days: number | null;
    refId: string;
    today: number;
  },
): Promise<SendCorveeResult> {
  const from = await deps.villages.find(input.fromVillageId);
  if (!from) return { ok: false, reason: 'Odesílající ves neexistuje.' };
  const fromPlace = await placeOf(deps, from);
  if (!fromPlace) return { ok: false, reason: 'Odesílající ves nemá sídlo.' };
  return deps.locks.run(fromPlace.ownerId, () => sendMenLocked(deps, input));
}

/** Hosté, které muži odeslaní s `refId` (ve stavu domovské vsi) dávají hostiteli. */
function menGuests(
  state: VillageState,
  homeVillageId: string,
  refId: string,
  guestUntil: number,
): Guest[] {
  return state.people
    .filter((p) => p.away?.refId === refId)
    .map((p) => ({
      ref: { villageId: homeVillageId, personId: p.id },
      kind: p.away!.kind,
      untilDay: guestUntil,
      adult: true as const,
      // služba – dny cesty domů (zprávy hostitele domů – `guestsLeaveTidings`); ochrana do odvolání ne
      ...(p.away!.untilDay === undefined ? {} : { returnDays: p.away!.untilDay - guestUntil }),
    }));
}

async function sendMenLocked(
  deps: ShipmentDeps,
  input: Parameters<typeof sendMen>[1],
): Promise<SendCorveeResult> {
  if (input.fromVillageId === input.toVillageId) {
    return { ok: false, reason: 'Muži nemohou jít do téže vsi.' };
  }
  const to = await deps.villages.find(input.toVillageId);
  if (sleeps(to)) return { ok: false, reason: 'Cílová ves zanikla.' };
  if (travelling(to)) return { ok: false, reason: SHIPMENT_TARGET_TRAVELLING };
  const toPlace = await placeOf(deps, to!);
  if (!toPlace) return { ok: false, reason: 'Cílová ves nemá sídlo.' };
  if (!insideWorldOrFrame(deps.worldSeed, toPlace.cell)) {
    return { ok: false, reason: NEWCOMER_REASONS.beyondBorder };
  }
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
    const from = await deps.villages.find(input.fromVillageId);
    if (sleeps(from)) return { ok: false, reason: 'Odesílající ves nevysílá.' };
    const fromPlace = await placeOf(deps, from!);
    if (!fromPlace) return { ok: false, reason: 'Odesílající ves nemá sídlo.' };
    if (crossesIsolation(fromPlace, toPlace)) {
      return { ok: false, reason: NEWCOMER_REASONS.isolatedTarget };
    }
    const stages = await shipmentStages(deps, fromPlace, toPlace, from!.state, to!.id);
    const travelDays = shipmentDays(stages, input.today).arrive;
    const arrivesDay = input.today + travelDays;
    // ochrana trvá do odvolání – host do konce světa, doma bez dne návratu
    const guestUntil = input.days === null ? FAR_DAY : arrivesDay + input.days;
    // nohy mužů do registru cest – tam, ve službě i zpět (ochrana zpět až s propuštěním)
    const legs = (state: VillageState): Promise<void> =>
      recordPlaceLegs(
        deps,
        from!.id,
        fromPlace,
        toPlace,
        peopleLegPlans(state, {
          refId: input.refId,
          homeVillageId: from!.id,
          departDay: input.today,
          stages,
        }),
      );
    const already = menGuests(from!.state, from!.id, input.refId, guestUntil);
    if (already.length > 0) {
      await postGuests(
        deps,
        { village: to!, place: toPlace },
        arrivesDay,
        { village: from!, place: fromPlace },
        input.refId,
        already,
        input.today,
      );
      await legs(from!.state);
      return { ok: true, arrivesDay };
    }
    const people = input.personIds.map((id) => from!.state.people.find((p) => p.id === id));
    if (people.some((p) => p === undefined || isAway(p, input.today))) {
      return { ok: false, reason: 'Někdo z mužů už ve vsi není.' };
    }
    if (people.length === 0) return { ok: true, arrivesDay };
    const next = cloneState(from!.state);
    sendAway(next, input.today, input.personIds, {
      kind: input.kind,
      // zpět od konce služby – v zimě sněhem (travel.md – Pravidla 1, sníh)
      ...(input.days === null ? {} : { untilDay: guestUntil + returnLegDays(stages, guestUntil) }),
      hostVillageId: to!.id,
      refId: input.refId,
      // na cestě jedí ze zásob domova (Otázka 3 plánu cest); ochrana u pána do propuštění
      atHostFrom: arrivesDay,
      ...(input.days === null ? {} : { atHostUntil: guestUntil }),
    });
    if (input.days !== null) {
      next.chronicle.push({
        day: input.today,
        kind: 'people-away',
        away: input.kind,
        people: people.length,
        villageName: to!.name,
        untilDay: guestUntil + travelDays,
      });
    }
    if (!(await saveVillage(deps.villages, from!, next))) continue;
    const guests = menGuests(next, from!.id, input.refId, guestUntil);
    await postGuests(
      deps,
      { village: to!, place: toPlace },
      arrivesDay,
      { village: from!, place: fromPlace },
      input.refId,
      guests,
      input.today,
    );
    await legs(next);
    return { ok: true, arrivesDay };
  }
  return { ok: false, reason: SHIPMENT_RACE };
}

/**
 * Událost `guests-arrive` do schránky hostitele (druhý zápis téhož `ref` se zahodí). Hosté z vsi
 * s morem v den odeslání `today`, kteří dojdou dřív, než ho přestanou nést, mají `plague`
 * (`departsWithPlague` – plán nákaz 2026-12-04, Úloha 9). Hosté nesou zprávy domova z dne odeslání
 * se stopami na cestě (`routeTidings` – news.md, Pravidla 2; plán zpráv – Úloha 7); ves mimo zprávy
 * nic.
 */
async function postGuests(
  deps: ShipmentDeps,
  to: { village: VillageRecord; place: ShipmentPlace },
  day: number,
  from: { village: VillageRecord; place: ShipmentPlace },
  refId: string,
  guests: CorveeGuests,
  today: number,
): Promise<void> {
  const home = from.village;
  const tidings =
    home.state.tidings === undefined
      ? undefined
      : await routeTidings(deps, tidingsToCarry(home.state, today), from, to, today);
  await deps.villages.inbox.post({
    villageId: to.village.id,
    day,
    // s domovskou vsí – muži ochrany z druhé vsi pána nesou týž `refId` (jinak by se zahodili)
    ref: `guests:${refId}:${home.id}`,
    body: {
      kind: 'guests-arrive',
      fromVillageId: home.id,
      fromName: home.name,
      guests: [...guests],
      ...(departsWithPlague(home.state, today, day) ? { plague: true as const } : {}),
      ...(tidings === undefined ? {} : { tidings }),
    },
  });
}

type CorveeGuests = readonly Guest[];

/** Vracená zásilka už není jídlo domény – dobytek se odesílateli vrátí živý. */
function withoutDomain(body: ShipmentBody): ShipmentBody {
  const rest = { ...body };
  delete rest.domain;
  return rest;
}

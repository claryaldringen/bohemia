import type { WorldClock } from '../domain/calendar';
import { isVillageAsleep, type VillageState, type VillageSurrender } from '../domain/village';
import { surrenderVillage } from '../domain/vassalage/escheat';
import {
  INTENT_LEAD_TICKS,
  isRaidRunning,
  tickOfMs,
  upgradeJourney,
  type JourneyCommand,
} from '../domain/war';
import { settlementLandscape } from './enter-game';
import type { HouseRepository } from './houses';
import type { JourneyRepository } from './journeys';
import { routeStages, type RouteMapDeps } from './nearby';
import type { NoticeRepository } from './notices';
import { sendGuardsHome } from './protection';
import type { TravelRepository } from './travel-legs';
import { departFromHost } from './refuge-return';
import type { LandscapeSource, Settlement, SettlementRepository } from './settlements';
import { updateVillage } from './update-village';
import type { Pause, VillageRecord, VillageRepository } from './villages';

// Začít znovu obránce (war.md – Začít znovu během nájezdu; Martin 14. 11. 2026: „Pokud to udělá
// hráč obránce, tak se vesnice automaticky vzdá a je považována za dobytou“, „Pokud se ves vzdá,
// připadne mu celá“). Ves pod běžícím nájezdem se před archivem vzdá: celá mapa přejde na vůdce
// nájezdu se vším, co na ní je, rod obránce ji už nevede (lidé zůstanou jako obyčejní obyvatelé)
// a řídí ji správce nového držitele – jako ves z odúmrti (`escheatVillage`). Nájezdy se obrátí
// domů a vůdce dostane upozornění. Útočí se skupinami výprav – nájezd je nájezd skupiny na ves
// (`JourneyState.raids`, `journey-raid.ts`; staré tažení zrušil plán 2026-12-06-groups, Úloha B12).

/**
 * `caravans` – fakta map cesty stráže domů (`routeStages`); chybí – typické mapy. `travel` – registr
 * cest pro nohu stráže domů (`sendGuardsHome`); chybí – nic se nezapisuje.
 */
export interface SurrenderDeps extends RouteMapDeps {
  travel?: Pick<TravelRepository, 'record'>;
  settlements: Pick<SettlementRepository, 'find' | 'transferHolder'>;
  villages: VillageRepository;
  landscapes?: LandscapeSource;
  pause?: Pause;
  /** Živý rod vůdce – nájezd starého vojska (vůdce dal Začít znovu) ves nedostane. */
  houses: Pick<HouseRepository, 'activeOf'>;
  /**
   * Výpravy, které ves varovaly (`activeAlarming` – napadená ves je ve varování vždy), jejich body
   * (nájezdy skupin) a záměr obratu domů (`raid-yielded` – čekající se nezdvojí).
   */
  journeys: Pick<JourneyRepository, 'activeAlarming' | 'checkpoint' | 'intentsAfter' | 'addIntent'>;
  /** Upozornění vůdci; bez něj se nepošle (testy bez upozornění). */
  notices?: Pick<NoticeRepository, 'post'>;
  /** Hodiny světa – takt záměru obratu, cesty stráží a hostů domů. */
  world: WorldClock;
}

/** Mapa, která se vzdala: komu připadla a její vsi (2. krok převodu – `finishCeded`). */
export interface SurrenderedMap {
  settlementId: string;
  toPlayerId: string;
  villageIds: string[];
}

/**
 * Klíč upozornění „ves se vzdala“ – výprava vítězného nájezdu a ves (opakování ho nezdvojí; starší
 * upozornění nesou id tažení).
 */
export function surrenderNoticeRef(journeyId: string, villageId: string): string {
  return `restart-surrender:${journeyId}:${villageId}`;
}

/** Kolikrát zkusit takt záměru obratu, když ho úložiště odmítne (bod se mezitím posunul). */
const TURN_BACK_ATTEMPTS = 3;

/** Běžící nájezd skupiny na ves mapy (`isRaidRunning`) – výprava, ves, začátek a vůdce. */
interface RunningRaid {
  journeyId: string;
  raidId: number;
  villageId: string;
  openedTick: number;
  /** Hráč výpravy – vůdce nájezdu. */
  playerId: string;
  /** Rod, kterým hráč výpravu vede. */
  houseId: string;
}

/** Komu mapa připadne: vůdce vítězného nájezdu, rod, kterým ho vede, a jeho výprava. */
interface Winner {
  journeyId: string;
  playerId: string;
  houseId?: string;
}

/** Mapa obránce pod nájezdem: nájezdy na její vsi a ten, jehož vůdce ji dostane. */
interface SurrenderPlan {
  settlement: Settlement;
  /** Vsi mapy, které nespí (i putující) – vzdají se. */
  living: VillageRecord[];
  villageIds: string[];
  /** Běžící nájezdy na vsi mapy – obrátí se domů. */
  raids: RunningRaid[];
  winner: Winner;
}

/**
 * Vsi hráče `playerId` pod běžícím nájezdem se vzdají – volá `restartGame` před archivem, pod
 * zámkem hráče (`settlements`, `villages` – jeho aktivní sídla a vsi dopočítané do dneška).
 *
 * - Nájezd na ves je běžící nájezd skupiny cizí výpravy (`JourneyState.raids` s cílem ve vsi mapy,
 *   `isRaidRunning` – vede ho skupina a boj není rozhodnutý; výpravy z `activeAlarming` – napadená
 *   ves je ve varování vždy) a jen s živým rodem vůdce, kterým výpravu vede (výprava vůdce, který
 *   dal Začít znovu, skončila – `restartGame`).
 * - Mapu dostane vůdce nejstaršího nájezdu (začátek `openedTick`, při shodě menší id výpravy
 *   a nájezdu). Nese-li ves značku vzdání téhož hráče (`VillageState.surrender` – opakovaný restart
 *   po pádu), dostane ji vítěz ze značky, i když nájezd mezitím skončil; vítěz bez živého rodu ji
 *   nedostane (archiv). Mapa bez živé vsi se nevzdává (archiv).
 * - Kroky: značka vzdání ve vsích mapy → záměr `raid-yielded` (pod jménem hráče výpravy) výpravám
 *   všech nájezdů na vsi mapy – skupiny jdou domů (`raidYielded`) → hosté vázaní na obránce
 *   odejdou (`guestsLeave`) a uprchlíci vsi z hradiště
 *   jiné vsi obránce, která jde do archivu, domů (`refugeesHome`) → 1. krok převodu
 *   (`transferHolder`; neuspěje-li, mapa se nevzdala) → rod obránce ves nevede (`surrenderVillage`
 *   – lidé rodu zůstanou jako obyčejní, vojvoda není, správce zapnutý) → upozornění vůdci
 *   `village-surrendered` (klíč `surrenderNoticeRef`).
 * - Převezme ho vůdce pod svým zámkem (`finishCeded` po zámku obránce, jinak worker –
 *   `acceptHolderTransfers`); převzetí dokončí vzdání i po pádu po převodu a vsi pro rod, který
 *   mezitím skončil, archivuje.
 *
 * Opakování po pádu nic nezdvojí (značka; čekající záměr `raid-yielded` téže vsi se nepíše znovu
 * a nájezd, jehož skupiny už jdou domů, neběží; události a upozornění mají klíč). Vrací vzdané mapy.
 */
export async function surrenderRaidedVillages(
  deps: SurrenderDeps,
  input: {
    playerId: string;
    today: number;
    nowMs: number;
    settlements: readonly Settlement[];
    villages: readonly VillageRecord[];
  },
): Promise<SurrenderedMap[]> {
  const plans: SurrenderPlan[] = [];
  for (const settlement of input.settlements) {
    const villages = input.villages.filter((v) => v.settlementId === settlement.id);
    // mapa bez živé vsi se nevzdává – jde do archivu jako dřív (návrh Clauda)
    const living = villages.filter((v) => !isVillageAsleep(v.state));
    if (living.length === 0) continue;
    const raids = await runningRaids(deps, input.playerId, villages);
    const winner = await winnerOf(deps, input.playerId, living, raids);
    if (winner) {
      plans.push({ settlement, living, villageIds: villages.map((v) => v.id), raids, winner });
    }
  }
  const leaving = new Set(plans.map((p) => p.settlement.id));
  const out: SurrenderedMap[] = [];
  for (const plan of plans) {
    if (!(await surrenderMap(deps, input, plan, leaving))) continue;
    out.push({
      settlementId: plan.settlement.id,
      toPlayerId: plan.winner.playerId,
      villageIds: plan.villageIds,
    });
  }
  return out;
}

/**
 * Běžící nájezdy skupin cizích výprav na vsi `villages` (`isRaidRunning`) – od nejstaršího
 * (`openedTick`, při shodě menší id výpravy a nájezdu). Výpravy najde `activeAlarming` (napadená
 * ves je ve varování vždy); vlastní výprava hráče (útok na vlastní ves) a skončená výprava ne.
 */
async function runningRaids(
  deps: Pick<SurrenderDeps, 'journeys'>,
  playerId: string,
  villages: readonly VillageRecord[],
): Promise<RunningRaid[]> {
  const raids: RunningRaid[] = [];
  for (const village of villages) {
    for (const journeyId of await deps.journeys.activeAlarming(village.id)) {
      const point = await deps.journeys.checkpoint(journeyId);
      if (!point) continue;
      const s = upgradeJourney(point.state);
      if (s.phase === 'done' || s.playerId === playerId) continue;
      for (const raid of s.raids ?? []) {
        if (raid.target.villageId !== village.id || !isRaidRunning(raid)) continue;
        raids.push({
          journeyId,
          raidId: raid.id,
          villageId: village.id,
          openedTick: raid.openedTick,
          playerId: s.playerId,
          houseId: s.houseId,
        });
      }
    }
  }
  return raids.sort(
    (a, b) =>
      a.openedTick - b.openedTick ||
      (a.journeyId < b.journeyId ? -1 : a.journeyId > b.journeyId ? 1 : 0) ||
      a.raidId - b.raidId,
  );
}

/**
 * Komu mapa připadne: vítěz ze značky vzdání téhož hráče (opakovaný restart), jinak nejstarší
 * nájezd, jehož vůdce má živý rod, kterým výpravu vede. Vůdce bez něj (dal Začít znovu) mapu
 * nedostane.
 */
async function winnerOf(
  deps: Pick<SurrenderDeps, 'houses'>,
  playerId: string,
  living: readonly VillageRecord[],
  raids: readonly RunningRaid[],
): Promise<Winner | null> {
  const mark = living.map((v) => v.state.surrender).find((m) => m?.byPlayer === playerId);
  // značka nese id výpravy v poli `campaignId` (jméno z doby tažení – uložené vsi ho tak mají)
  const candidates: Winner[] = mark
    ? [{ journeyId: mark.campaignId, playerId: mark.toPlayerId, houseId: mark.houseId }]
    : raids.map((r) => ({ journeyId: r.journeyId, playerId: r.playerId, houseId: r.houseId }));
  for (const candidate of candidates) {
    const house = await deps.houses.activeOf(candidate.playerId);
    if (house && (candidate.houseId === undefined || candidate.houseId === house.id)) {
      return candidate;
    }
  }
  return null;
}

/** Značka vzdání ve vsi – stejná (týž hráč a nájezd) se nepřepíše. */
function withMark(state: VillageState, mark: VillageSurrender): VillageState {
  const had = state.surrender;
  if (had?.byPlayer === mark.byPlayer && had.campaignId === mark.campaignId) return state;
  return { ...state, surrender: mark };
}

/** Jedna mapa se vzdá – kroky v pořadí (viz `surrenderRaidedVillages`); true – převod proběhl. */
async function surrenderMap(
  deps: SurrenderDeps,
  input: {
    playerId: string;
    today: number;
    nowMs: number;
    settlements: readonly Settlement[];
    villages: readonly VillageRecord[];
  },
  plan: SurrenderPlan,
  leaving: ReadonlySet<string>,
): Promise<boolean> {
  const { settlement, winner } = plan;
  const landscape = settlementLandscape(settlement, deps.landscapes);
  const mark: VillageSurrender = {
    byPlayer: input.playerId,
    toPlayerId: winner.playerId,
    ...(winner.houseId === undefined ? {} : { houseId: winner.houseId }),
    campaignId: winner.journeyId,
    day: input.today,
  };
  const marked: VillageRecord[] = [];
  for (const village of plan.living) {
    const result = await updateVillage(
      deps.villages,
      village.id,
      input.today,
      landscape,
      (state) => ({ ok: true, state: withMark(state, mark) }),
      deps.pause,
    );
    marked.push(result.ok ? result.village : village);
  }
  // nájezdy na vsi mapy se obrátí domů – každá výprava jednou pro každou ves
  const turned = new Set<string>();
  for (const raid of plan.raids) {
    const key = `${raid.journeyId}:${raid.villageId}`;
    if (turned.has(key)) continue;
    turned.add(key);
    await turnRaidHome(deps, raid, input.nowMs);
  }
  for (const village of marked) {
    await guestsLeave(deps, village, settlement, input, leaving);
    await refugeesHome(deps, village, input, leaving);
  }
  // převod před vzdáním a upozorněním – ves nesmí zůstat obránci bez rodu
  if (!(await deps.settlements.transferHolder(settlement.id, input.playerId, winner.playerId))) {
    return false;
  }
  for (const village of marked) {
    await updateVillage(
      deps.villages,
      village.id,
      input.today,
      landscape,
      (state) => ({ ok: true, state: surrenderVillage(state, input.today) }),
      deps.pause,
    );
    await deps.notices?.post({
      playerId: winner.playerId,
      kind: 'village-surrendered',
      payload: { villageId: village.id, name: village.name, journeyId: winner.journeyId },
      gameDay: input.today,
      ref: surrenderNoticeRef(winner.journeyId, village.id),
    });
  }
  return true;
}

/**
 * Záměr `raid-yielded` výpravě nájezdu `raid` (skupiny na vzdanou ves jdou domů – `raidYielded`)
 * pod jménem hráče výpravy na takt teď + `INTENT_LEAD_TICKS`, nejdřív za kontrolním bodem.
 * Odmítne-li ho úložiště (bod se mezitím posunul), zkusí první takt za bodem, nejvýš
 * `TURN_BACK_ATTEMPTS`×; skončenou nebo zmizelou výpravu nechá být. Čeká-li už záměr téže vsi
 * (opakovaný restart po pádu), nepíše nic.
 */
async function turnRaidHome(
  deps: Pick<SurrenderDeps, 'journeys' | 'world'>,
  raid: RunningRaid,
  nowMs: number,
): Promise<void> {
  const body: JourneyCommand = { kind: 'raid-yielded', villageId: raid.villageId };
  let tick = tickOfMs(nowMs, deps.world) + INTENT_LEAD_TICKS;
  for (let attempt = 0; attempt < TURN_BACK_ATTEMPTS; attempt++) {
    const point = await deps.journeys.checkpoint(raid.journeyId);
    if (!point || point.state.phase === 'done') return;
    const pending = await deps.journeys.intentsAfter(raid.journeyId, point.state.tick);
    if (
      pending.some((i) => i.body.kind === 'raid-yielded' && i.body.villageId === raid.villageId)
    ) {
      return;
    }
    tick = Math.max(tick, point.state.tick + 1);
    const added = await deps.journeys.addIntent(raid.journeyId, {
      tick,
      byPlayer: point.state.playerId,
      body,
    });
    if (added) return;
  }
}

/**
 * Hosté vzdané vsi `host` vázaní na obránce odejdou (návrh Clauda): uprchlíci jeho vsí, které jdou
 * do archivu, skončí s ukončenou hrou – pobyt a hosté zmizí a ves je dál nekrmí (`departFromHost`;
 * `refuge-back` do archivované vsi se už nepoužije); muži pána z ochrany jdou domů, dohoda vzdáním
 * skončila (`sendGuardsHome` jako odvolání pánem). Každé jednou – klíče `refuge-back:<ref>`
 * a `restart-guard:<ves>:<domov>`.
 */
async function guestsLeave(
  deps: SurrenderDeps,
  host: VillageRecord,
  hostSettlement: Settlement,
  input: { today: number; villages: readonly VillageRecord[] },
  leaving: ReadonlySet<string>,
): Promise<void> {
  for (const home of input.villages) {
    if (home.state.refuge?.hostVillageId !== host.id || leaving.has(home.settlementId)) continue;
    const fresh = await deps.villages.find(host.id);
    if (!fresh) break;
    await departFromHost(deps, {
      home,
      host: fresh,
      hostSettlement,
      today: input.today,
      steward: true,
    });
  }
  const guards = new Map<string, number[]>();
  for (const guest of host.state.guests ?? []) {
    if (guest.kind !== 'protection') continue;
    guards.set(guest.ref.villageId, [
      ...(guards.get(guest.ref.villageId) ?? []),
      guest.ref.personId,
    ]);
  }
  for (const [homeId, personIds] of guards) {
    const home = await deps.villages.find(homeId);
    const refId = home?.state.people.find((p) => personIds.includes(p.id) && p.away)?.away?.refId;
    if (!home || refId === undefined) continue;
    const place = await deps.settlements.find(home.settlementId);
    // stráž jde domů tempem výprav – tytéž úseky jako cesta k chráněné vsi (`routeStages`)
    const route =
      place?.worldCell && hostSettlement.worldCell
        ? {
            home: place.worldCell,
            host: hostSettlement.worldCell,
            stages: await routeStages(deps, {
              from: place.worldCell,
              to: hostSettlement.worldCell,
              targetVillageId: host.id,
              home: home.state,
            }),
          }
        : null;
    await sendGuardsHome(deps, {
      hostId: host.id,
      homeId,
      personIds,
      refId,
      route,
      today: input.today,
      refs: {
        leave: `restart-guard:${host.id}:${homeId}`,
        home: `restart-guard-home:${host.id}:${homeId}`,
      },
    });
  }
}

/**
 * Uprchlíci vsi `home` v hradišti jiné vsi obránce, která jde do archivu, odejdou domů i se
 * zásobami a stádem (zámek držitele hradiště – obránce – drží volající). Hradiště vzdané mapy nebo
 * cizí a les ne – ty vrátí správce (`returnStewardRefugees`), až vojsko odtáhne.
 */
async function refugeesHome(
  deps: SurrenderDeps,
  home: VillageRecord,
  input: { today: number; settlements: readonly Settlement[] },
  leaving: ReadonlySet<string>,
): Promise<void> {
  const hostId = home.state.refuge?.hostVillageId;
  if (hostId === undefined) return;
  const host = await deps.villages.find(hostId);
  const hostSettlement = input.settlements.find((s) => s.id === host?.settlementId);
  if (!host || !hostSettlement || leaving.has(hostSettlement.id)) return;
  await departFromHost(deps, { home, host, hostSettlement, today: input.today, steward: true });
}

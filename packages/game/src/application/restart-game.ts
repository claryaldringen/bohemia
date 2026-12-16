import type { WorldClock } from '../domain/calendar';
import { INTENT_LEAD_TICKS, tickOfMs, type JourneyCommand } from '../domain/war';
import { journeyAlarmLeft } from '../domain/war/journey-alarm';
import { homeVillageIds } from '../domain/war/journey-homes';
import type { Landscape } from '../domain/landscape';
import { TOTAL_GAME_DAYS } from '../domain/calendar';
import {
  abandonForLineEnd,
  arrivingLineMen,
  isGameOver,
  isLineExtinct,
  isStewardOn,
  isVillageAsleep,
  isVillageDormant,
  lineEndDay,
  setStewardOn,
  withSteward,
} from '../domain/village';
import {
  endExtinctNobles,
  endHouse,
  endNegotiationsOf,
  livingLords,
  type EndHouseDeps,
} from './escheat';
import { npcAccountId, type HouseHandOverRepository } from './hand-over';
import type { House, HouseRepository } from './houses';
import type { JourneyRepository } from './journeys';
import type { MovingRaids } from './moving-tidings';
import type { RouteMapDeps } from './nearby';
import type { NegotiationRepository } from './negotiations';
import type { NoticeRepository } from './notices';
import type { SuccessionCreditRepository } from './succession-credits';
import { enterGame, settlementLandscape, type EnterGameDeps } from './enter-game';
import { loadVillage } from './load-village';
import { updateVillage } from './update-village';
import type { LandscapeSource, Settlement, SettlementRepository } from './settlements';
import type {
  Pause,
  ProgressReport,
  VillageRecord,
  VillageRepository,
  VillageStamp,
} from './villages';

// Konec hry a nový začátek (population.md – Hlad a vymření; Martin, 18. 10. 2026: „když hráči
// vymřou všechny vesnice, tak pro něj hra končí – musí začínat znovu“).

export interface DynastyDeps {
  settlements: SettlementRepository;
  villages: VillageRepository;
  /** Krajina uloženého sídla – bez ní se pokaždé vygeneruje znovu. */
  landscapes?: LandscapeSource;
  /** Přestávky v dlouhém dopočtu vsí (server) – bez nich se dopočítá vcelku. */
  pause?: Pause;
  /** Hlášení průběhu dopočtu vsí rodu (přeskok času) – na výsledek nemá vliv. */
  onProgress?: ProgressReport;
  /** Rody – hráčův muž odejde-li na novou mapu, jeho ves se přepíše (`followPlayerLord`). */
  houses?: Pick<
    HouseRepository,
    | 'activeOf'
    | 'setLord'
    | 'setSenior'
    | 'commitSuccession'
    | 'clearPendingDeparture'
    | 'lordHistory'
    | 'fillLordHistory'
  >;
  /** Upozornění mezi hráči a kredity – s rody dovolují nástupnictví hráče po smrti jeho muže. */
  notices?: NoticeRepository;
  successionCredits?: Pick<SuccessionCreditRepository, 'unused' | 'consumeOne'>;
  /** Jednání mezi rody – konec rodu ukončí jeho otevřená jednání (stav `ended`). */
  negotiations?: NegotiationRepository;
  /**
   * Svět karavan: fakta map cesty (`mapsOn` – vsi synů, stráže domů) a stopy přepadení – vojvoda
   * dosazený z jiné vsi rodu je nese z map cesty (`appointLords` – news.md, Přepadení karavany,
   * bod 2). Chybí – typické mapy a vojvoda nese jen zprávy vsi.
   */
  caravans?: NonNullable<RouteMapDeps['caravans']> & MovingRaids;
  /**
   * Konec rodu přes `endHouse` (vassalage.md – Vymření rodu – odúmrť): rod s pánem nechá vsi pánovi
   * (nezaniknou), vazalové a dluhy podle pravidel, konec NPC rodů ve vsích. Bez něj jako dřív – vsi
   * zaniknou a rod skončí až restartem.
   */
  ending?: Omit<
    EndHouseDeps,
    'settlements' | 'villages' | 'landscapes' | 'negotiations' | 'houses'
  > & {
    houses: EndHouseDeps['houses'] & Pick<HouseRepository, 'activeOf'>;
    negotiations: NegotiationRepository;
    now: () => Date;
  };
}

export interface DynastyInput {
  playerId: string;
  /** Dnešní herní den (index dne). */
  today: number;
}

/** Vsi hráče dopočítané do dneška a jestli pro něj hra skončila. */
export interface DynastyStatus {
  /** Aktivní sídla hráče. */
  settlements: Settlement[];
  /** Všechny vsi aktivních sídel (sídelní první, pak podle založení), dopočítané do dneška. */
  villages: VillageRecord[];
  /** Hráč má vsi a žádná nežije. */
  gameOver: boolean;
}

/**
 * Stav rodu hráče: všechny vsi jeho aktivních sídel (sídelní první, na každém sídle v pořadí
 * založení – migration.md, Víc vsí jednoho hráče) dopočítané do dneška (dopočet se uloží – ves
 * mohla mezitím vymřít). Hra končí, až vymřou všechny, nebo vymře rod po meči (lord.md – Konec
 * rodu) – pak každá ves, která ještě žije, zanikne ode dne konce rodu (`abandonForLineEnd`)
 * a uloží se; dál se nedopočítává.
 */
export async function dynastyStatus(
  deps: DynastyDeps,
  input: DynastyInput,
): Promise<DynastyStatus> {
  const settlements = await deps.settlements.listActive(input.playerId);
  const villages: VillageRecord[] = [];
  // jen id vsí (levný dotaz bez stavu) – stav načte a dopočítá až `loadVillage`, jednou
  const stamps = await deps.villages.stampsOf(settlements.map((s) => s.id));
  const progress = deps.onProgress && progressOf(stamps, input.today, deps.onProgress);
  for (const settlement of settlements) {
    const landscape = settlementLandscape(settlement, deps.landscapes);
    for (const stored of stamps.filter((v) => v.settlementId === settlement.id)) {
      const village = await loadVillage(
        progress ? { ...deps, pause: progress.pauseFor(stored, deps.pause) } : deps,
        { villageId: stored.id, today: input.today, landscape },
      );
      progress?.finished(stored);
      if (village) villages.push(village);
    }
  }
  return closeDynastyDay(deps, { settlements, villages, today: input.today });
}

/**
 * Průběh dopočtu vsí rodu (`onProgress` – accounts.md, Průběh přeskoku): celkem jsou dny, které
 * vsím do dneška chybí (spící ves se nedopočítává – 0), hotovo = dny dopočítaných vsí + den, kam
 * došla počítaná ves. Den počítané vsi se dozví z přestávek (`Pause` dostane odsimulovaný den),
 * proto má počítaná ves přestávky vždy (bez `pause` jen hlášení) – výsledek je týž jako bez nich.
 * Hlášené hotovo jen roste a nepřeleze celek (opakovaný pokus `updateVillage` po souběhu začne
 * od čerstvé verze), po každém dni nejvýš jedno hlášení.
 */
function progressOf(
  stamps: readonly VillageStamp[],
  today: number,
  report: ProgressReport,
): {
  pauseFor: (stamp: VillageStamp, pause: Pause | undefined) => Pause;
  finished: (stamp: VillageStamp) => void;
} {
  const missing = (stamp: VillageStamp): number =>
    stamp.asleep ? 0 : Math.max(0, today - stamp.lastDay);
  const totalDays = stamps.reduce((sum, stamp) => sum + missing(stamp), 0);
  // dny vsí, které už jsou dopočítané
  let finishedDays = 0;
  let doneDays = 0;
  const advance = (days: number): void => {
    if (days <= doneDays) return;
    doneDays = Math.min(days, totalDays);
    report({ doneDays, totalDays });
  };
  report({ doneDays, totalDays });
  return {
    pauseFor: (stamp, pause) => (day) => {
      if (day !== undefined) {
        advance(finishedDays + Math.min(missing(stamp), Math.max(0, day - stamp.lastDay)));
      }
      return pause?.(day) ?? null;
    },
    finished: (stamp) => {
      finishedDays += missing(stamp);
      advance(finishedDays);
    },
  };
}

/**
 * Konec rodu (lord.md – Konec rodu) nad vsemi hráče, které už jsou dopočítané do dneška `today`:
 * když vymřel rod po meči (`isLineExtinct`), každá ves, která ještě žije, zanikne ode dne konce
 * rodu (`abandonForLineEnd`) a uloží se. Vrací stav rodu jako `dynastyStatus`; `villages` jsou
 * výsledné záznamy. Samostatně ho volá i worker po dopočtu všech vsí hráče.
 */
export async function closeDynastyDay(
  deps: DynastyDeps,
  input: { settlements: Settlement[]; villages: VillageRecord[]; today: number },
): Promise<DynastyStatus> {
  const { settlements, today } = input;
  const villages = [...input.villages];
  const ending = endingOf(deps);
  if (ending) {
    // povýšený vesničan bez mužů – jeho NPC rod skončí a ves se vrátí pod rod hráče
    const changed = await endExtinctNobles(ending, {
      villages,
      settlements,
      day: today,
      now: ending.now(),
    });
    for (const record of changed) {
      const i = villages.findIndex((v) => v.id === record.id);
      if (i >= 0) villages[i] = record;
    }
  }
  const states = villages.map((v) => v.state);
  // muži rodu na cestě do jiné vsi rodu (postoupení, dosazení, nastěhování) žijí – schránky se čtou
  // jen, když stavy vsí žádného muže rodu nemají
  const travelling = isLineExtinct(states) ? await lineMenOnTheWay(deps.villages, villages) : 0;
  const endDay = isLineExtinct(states, travelling) ? lineEndDay(states) : undefined;
  // rod a jeho pány se ptá jen při konci hry (ne v každém dopočtu)
  const over = isGameOver(states, travelling);
  const playerId = settlements[0]?.ownerId;
  const house = over && ending && playerId ? await ending.houses.activeOf(playerId) : null;
  // rod s pánem: vsi nezaniknou – připadnou pánovi jako odúmrť (`endHouse`)
  const hasLord =
    house !== null &&
    ending !== null &&
    (
      await livingLords(
        ending,
        (await ending.vassalages.activeOf(house.id)).filter((v) => v.vassalHouseId === house.id),
      )
    ).length > 0;
  if (endDay !== undefined && !hasLord) {
    const landscapes = new Map<string, Landscape>();
    for (const settlement of settlements) {
      landscapes.set(settlement.id, settlementLandscape(settlement, deps.landscapes));
    }
    for (const [i, village] of villages.entries()) {
      const landscape = landscapes.get(village.settlementId);
      if (isVillageDormant(village.state) || !landscape) continue;
      const result = await updateVillage(
        deps.villages,
        village.id,
        today,
        landscape,
        (state) => ({ ok: true, state: abandonForLineEnd(state, endDay) }),
        deps.pause,
      );
      if (result.ok) villages[i] = result.village;
    }
  }
  const gameOver = isGameOver(
    villages.map((v) => v.state),
    travelling,
  );
  if (house && ending) {
    await endHouse(ending, { houseId: house.id, day: endDay ?? today, now: ending.now() });
  }
  return { settlements, villages, gameOver };
}

/**
 * Muži rodu hráče na cestě do jeho vsí (`arrivingLineMen`): v nepoužitých událostech schránek
 * (den po `lastDay` vsi) vsí, které žijí – do zaniklé vsi nikdo nedorazí. Vzor `followLineMoves`.
 */
async function lineMenOnTheWay(
  villages: Pick<VillageRepository, 'inbox'>,
  records: readonly VillageRecord[],
): Promise<number> {
  let men = 0;
  for (const record of records) {
    if (isVillageAsleep(record.state)) continue;
    const pending = await villages.inbox.pending(record.id, record.state.lastDay, TOTAL_GAME_DAYS);
    for (const event of pending) men += arrivingLineMen(event.body);
  }
  return men;
}

/** Závislosti `endHouse` z rodu, jsou-li (jinak null – konec rodu jako dřív). */
function endingOf(deps: DynastyDeps): (EndHouseDeps & NonNullable<DynastyDeps['ending']>) | null {
  if (!deps.ending) return null;
  return {
    ...deps.ending,
    settlements: deps.settlements,
    villages: deps.villages,
    ...(deps.landscapes ? { landscapes: deps.landscapes } : {}),
  };
}

/** Rod ještě žije – hráč má živou ves, hra nekončí. */
export const DYNASTY_ALIVE = 'Rod ještě žije – hra pokračuje.';

export interface RestartGameInput extends DynastyInput {
  /**
   * Začít znovu i se živým rodem (nabídka hry – Martin, 12. 12. 2026: „hráč může hru kdykoliv
   * opustit, tj. začít znovu. Jeho roli pak převezme nějaký NPC hráč.“): rod převezme NPC.
   * Bez něj jen po konci hry (obrazovka porážky).
   */
  abandon?: boolean;
  /**
   * Jen skripty (testovací svět `--reset`), web ho nepřijme: živé vsi jdou do archivu a rod skončí
   * jako po konci hry – po skriptu nezůstanou rody pod NPC.
   */
  discard?: boolean;
}

export type RestartGameResult =
  { ok: true; settlement: Settlement; landscape: Landscape } | { ok: false; reason: string };

export type RestartGameDeps = DynastyDeps &
  EnterGameDeps & {
    /**
     * Výjezdy vojvody – po konci hry je restart ukončí (`JourneyRepository.end`); rodu, který
     * převezme NPC, dostanou záměr `all-home` (Domů).
     */
    journeys: Pick<
      JourneyRepository,
      'activeOfPlayer' | 'end' | 'checkpoint' | 'intentsAfter' | 'addIntent'
    >;
    /** Hodiny světa – takt záměru `all-home`. */
    world: WorldClock;
    /** Předání živého rodu NPC účtu (population.md – Rod převezme NPC). */
    handOver: HouseHandOverRepository;
  };

/** Kolikrát se zkusí zapsat záměr `all-home`, když se kontrolní bod výpravy mezitím posunul. */
const ALL_HOME_ATTEMPTS = 3;

/**
 * Domovská ves výjezdu po konci hry: výjezd skončí doma, ves dostane `away-ends` jednou (`ref`
 * výjezdu) a členové jsou doma jako ostatní lidé vsi (návrh Clauda; bez upozornění). U domova
 * v archivu se nic neposílá – ves se už nedopočítá. Cizím vsím pošle, co by jinak poslal konec
 * výpravy (`journeyAlarmLeft` – jako `journeyAlarmEnd`): posli, kteří ještě běží, jsou doma,
 * uprchlíci na cestě dojdou do lesa či hradiště a brány, které kvůli výpravě zavřel správce, se
 * otevřou – jinak by lidé zůstali pryč a brány zavřené napořád. Pošle se před `end`, takže pád mezi
 * nimi opakovaný restart dopíše (stejný `ref` událost nezdvojí).
 */
async function endJourneyAtHome(
  deps: Pick<RestartGameDeps, 'journeys' | 'villages'>,
  journeyId: string,
  today: number,
): Promise<void> {
  const point = await deps.journeys.checkpoint(journeyId);
  if (!point) return;
  // každá domovská ves lidí výpravy (lidé z víc vsí – Úloha B9 plánu 2026-12-06-groups)
  for (const homeId of homeVillageIds(point.state)) {
    const [home] = await deps.villages.stampsOfVillages([homeId]);
    if (!home || (await deps.villages.archivedOf([homeId])).includes(homeId)) continue;
    const day = today + 1;
    await deps.villages.inbox.post({
      villageId: homeId,
      day,
      ref:
        homeId === point.state.home.villageId
          ? `journey:${journeyId}:restart`
          : `journey:${journeyId}:restart:${homeId}`,
      body: { kind: 'away-ends', refId: journeyId, untilDay: day },
    });
  }
  // jména vsí uprchlíků (`refuge-arrive` – kronika hradiště)
  const fled = [...new Set((point.state.alarm?.flights ?? []).map((f) => f.villageId))];
  const names = new Map(
    (fled.length > 0 ? await deps.villages.stampsOfVillages(fled) : []).map((v) => [v.id, v.name]),
  );
  const left = journeyAlarmLeft(point.state, today + 1, (id) => names.get(id) ?? null);
  for (const { key, villageId, day, body } of left) {
    const [village] = await deps.villages.stampsOfVillages([villageId]);
    if (!village || (await deps.villages.archivedOf([villageId])).includes(villageId)) continue;
    await deps.villages.inbox.post({ villageId, day, ref: `journey:${journeyId}:${key}`, body });
  }
}

/**
 * Rod hráče převezme NPC (population.md – Rod převezme NPC; plán 2026-12-12-restart-npc): ve všech
 * živých vsích se zapne správce (zapnutý se nepřepisuje), každá výprava hráče dostane záměr
 * `all-home` (Domů – `allHome`) a rod se vším předá NPC účtu v jedné transakci
 * (`handOverToNpc`). Rod zůstane ve světě celý – vsi, lidé, vazalové, dohody, války, zajatci; ves
 * pod nájezdem se nevzdává. Každý krok jde zopakovat (pád mezi kroky – opakovaný restart).
 */
async function handOverHouse(
  deps: RestartGameDeps,
  house: House,
  input: RestartGameInput,
  status: DynastyStatus,
): Promise<void> {
  const npcPlayerId = npcAccountId(house.id);
  for (const village of status.villages) {
    if (isVillageAsleep(village.state) || isStewardOn(village.state)) continue;
    const settlement = status.settlements.find((s) => s.id === village.settlementId);
    if (!settlement) continue;
    await updateVillage(
      deps.villages,
      village.id,
      input.today,
      settlementLandscape(settlement, deps.landscapes),
      (state) => {
        const next = structuredClone(withSteward(state));
        setStewardOn(next, input.today, true);
        return { ok: true, state: next };
      },
      deps.pause,
    );
  }
  for (const journeyId of await deps.journeys.activeOfPlayer(input.playerId)) {
    await sendJourneyHome(deps, journeyId, npcPlayerId);
  }
  await deps.handOver.handOverToNpc({
    houseId: house.id,
    fromPlayerId: input.playerId,
    now: deps.now(),
  });
}

/**
 * Záměr `all-home` výpravě `journeyId` pod jménem hráče výpravy na takt teď + `INTENT_LEAD_TICKS`,
 * nejdřív za kontrolním bodem. Odmítne-li ho úložiště (bod se mezitím posunul), zkusí první takt
 * za bodem, nejvýš `ALL_HOME_ATTEMPTS`×. Skončenou výpravu, výpravu, která už NPC účtu patří, nebo
 * s čekajícím `all-home` (opakovaný restart po pádu) nechá být.
 */
async function sendJourneyHome(
  deps: Pick<RestartGameDeps, 'journeys' | 'world' | 'now'>,
  journeyId: string,
  npcPlayerId: string,
): Promise<void> {
  const body: JourneyCommand = { kind: 'all-home', playerId: npcPlayerId };
  let tick = tickOfMs(deps.now().getTime(), deps.world) + INTENT_LEAD_TICKS;
  for (let attempt = 0; attempt < ALL_HOME_ATTEMPTS; attempt++) {
    const point = await deps.journeys.checkpoint(journeyId);
    if (!point || point.state.phase === 'done' || point.state.playerId === npcPlayerId) return;
    const pending = await deps.journeys.intentsAfter(journeyId, point.state.tick);
    if (pending.some((i) => i.body.kind === 'all-home')) return;
    tick = Math.max(tick, point.state.tick + 1);
    const added = await deps.journeys.addIntent(journeyId, {
      tick,
      byPlayer: point.state.playerId,
      body,
    });
    if (added) return;
  }
}

/**
 * Začít znovu. Se živým rodem (`abandon` – hráč to potvrdil v nabídce) rod převezme NPC
 * (`handOverHouse`) a hráč začne nový rod jako nováček (`enterGame` – nové sídelní sídlo s novým
 * seedem krajiny, zakládá ves od první zemnice). Bez `abandon` jen po konci hry (vymřely všechny
 * vsi nebo rod po meči) – živý rod restart odmítne. Po konci hry (a se `discard` ze skriptů
 * i živé) jdou všechna aktivní sídla hráče do archivu, běžící výjezdy skončí a rod skončí přes
 * `endHouse` (odúmrť). Hráč bez rodu (starší data) jde do archivu i se živou vsí – není koho předat
 * (návrh Clauda). Když hráč ještě žádnou ves nemá (druhý souběžný nebo opakovaný restart už
 * proběhl), vrátí jeho sídlo beze změny. Volající drží zámek hráče.
 *
 * Běžící výjezd po konci hry restart ukončí (`JourneyRepository.end` – bez událostí do vsí a bez
 * znalosti): jeho domovská ves je v archivu a dál se nedopočítá, takže by na ni výjezd čekal
 * navždy, držel bariéru a nová hra by nesměla vyslat (návrh Clauda). Konec moru archivované vsi
 * sousedům nikdo neroznese – zprávu o něm po roce zapomenou (news.md – Mor, bod 2).
 */
export async function restartGame(
  deps: RestartGameDeps,
  input: RestartGameInput,
): Promise<RestartGameResult> {
  const status = await dynastyStatus(deps, input);
  const alive = status.villages.length > 0 && !status.gameOver;
  if (alive && !input.abandon && !input.discard) {
    return { ok: false, reason: DYNASTY_ALIVE };
  }
  const house = alive && !input.discard ? await deps.houses.activeOf(input.playerId) : null;
  if (house) {
    await handOverHouse(deps, house, input, status);
    const { settlement, landscape } = await enterGame(deps, input.playerId);
    return { ok: true, settlement, landscape };
  }
  // sem dojde hráč, pro kterého hra skončila (vsi vymřely nebo rod vymřel), `discard`, hráč bez
  // rodu, nebo hráč bez vsi
  if (status.villages.length > 0) {
    // jen sídla, která hráč ještě drží – vsi odúmrti už patří pánovi
    for (const settlement of await deps.settlements.listActive(input.playerId)) {
      await deps.settlements.archive(settlement.id);
    }
  }
  // i bez vsí – opakovaný restart po pádu mezi archivem a koncem výjezdu ho ukončí; nová hra
  // výjezd mít nemůže (bez vsi není koho vyslat)
  for (const journeyId of await deps.journeys.activeOfPlayer(input.playerId)) {
    await endJourneyAtHome(deps, journeyId, input.today);
    await deps.journeys.end(journeyId);
  }
  if (status.villages.length > 0) {
    // rod skončil – `enterGame` níže založí nový (staré dohody zanikly vymřením)
    const ended = await deps.houses.activeOf(input.playerId);
    if (ended) {
      const at = deps.now();
      const ending = endingOf(deps);
      if (ending) await endHouse(ending, { houseId: ended.id, day: input.today, now: at });
      else if (await deps.houses.end(ended.id, at, input.today)) {
        await endNegotiationsOf(deps.negotiations, ended.id, at);
      }
    }
  }
  const { settlement, landscape } = await enterGame(deps, input.playerId);
  return { ok: true, settlement, landscape };
}

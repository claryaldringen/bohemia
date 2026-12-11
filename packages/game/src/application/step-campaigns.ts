import type { WorldClock } from '../domain/calendar';
import { landscapeGist, type CellGist } from '../domain/world';
import { isVillageExtinct } from '../domain/village/core/extinction';
import { sameCell } from '../domain/village/people/world-grid';
import { isVillageAbandoned } from '../domain/village/people/departure';
import type { VillageState } from '../domain/village/types';
import type { GridCell } from '../domain/village/people/world-grid';
import {
  campaignFinished,
  CHECKPOINT_TICKS,
  dayOfTick,
  isHarmlessArmy,
  MarchGridMemo,
  stepCampaign,
  tickOfMs,
  UNKNOWN_ALARM_OWNER,
  type AlarmOwner,
  type CampaignIntent,
  type CampaignJourneyCommand,
  type UnitAdoption,
  type CampaignMap,
  type CampaignOutbox,
  type CampaignState,
  type CampaignStep,
  type CampaignWorld,
  type KnowledgeOut,
  type CaravanPresence,
  type PartyPresence,
  type RaidTraceSpot,
  type ReinforcementOrigin,
  type StrayHerd,
} from '../domain/war';
import type {
  AlarmOwnerPort,
  CampaignCells,
  CampaignCheckpoint,
  CampaignLock,
  CampaignRepository,
  VillageCell,
} from './campaigns';
import { ledByEndedHouse } from './campaigns';
import { deliverFightOutbox, type FightDeliveryDeps } from './fight-delivery';
import { answerPresence } from './defender-presence';
import type { HouseRepository } from './houses';
import type { KnowledgeRepository } from './knowledge';
import { gistOf, recordTravelReports, type TravelReportDeps } from './world-reports';
import type { NoticeRepository } from './notices';
import { passageCovers, type PassageRepository } from './passages';
import type { PatrolPoint, PatrolRepository } from './patrols';
import type { PresenceRepository } from './presence';
import type { SettlementRepository } from './settlements';
import type { VassalageRepository } from './vassalages';
import type { VillageRecord, VillageRepository } from './villages';

// Takt workeru pro tažení (plán 2026-11-03 – Úloha 6.5, rozhodnutí 12): každé aktivní tažení
// pod zámkem dopočte z kontrolního bodu do teď, nejvýš po 40 taktech (nebo s událostmi) uloží nový
// bod a pak doručí události do schránek vsí (opakování téhož `ref` se zahodí) a upozornění.
// Restart workeru nebo webu tak pokračuje z bodu se stejným výsledkem (Review bod 5).

/** Kolikrát nejvýš se v jednom kole načítají chybějící mapy a vsi (každé kolo posune takty). */
const MAX_LOADS = 8;

/** Jak dlouho platí vlastník vsi v paměti workeru (`CampaignMemory.owners`) – ¼ herního dne ≈ 22 s. */
export const OWNER_KEEP_TICKS = 86;

export interface StepCampaignsDeps {
  campaigns: CampaignRepository;
  campaignLock: CampaignLock;
  cells: CampaignCells;
  /** Vsi tažení – s pamětí workeru se celý stav načte jen u vsí, jejichž otisk se změnil. */
  villages: Pick<VillageRepository, 'find' | 'stampsOfVillages' | 'archivedOf' | 'inbox'>;
  notices: Pick<NoticeRepository, 'post'>;
  world: WorldClock;
  /**
   * Kdo ves vlastní a čí vojsko je jí neškodné (war.md – Obránci). Bez toho nikdo není varován
   * a každé vojsko škodí; composition root doplní vlastníka vsi a vztahy pána a vazalů
   * (`isHarmlessArmy`).
   */
  watchers?: VillageWatchers;
  /**
   * Kdo za varovanou ves rozhoduje, kandidáti hradišť a doména hradiště (war.md – Varování, poslové
   * a útěk do hradiště; plán 2026-11-09 – Úloha 6). Bez toho rod vsi neznámý (rozhoduje pravidlo),
   * hradiště ani doména žádné.
   */
  alarmOwners?: AlarmOwnerPort;
  /**
   * Přítomnost hráčů u hry (war.md – Hráč ve vsi a mimo ni; plán 2026-11-14 – Úloha 6): po výpočtu
   * kola dostanou varované vsi, které se ptají nebo potřebují obnovit přítomnost, záměr
   * `alarm-presence` (`answerPresence`). Bez portu odpověď „hráč u hry nebyl“ (rozhodne správce).
   */
  presence?: Pick<PresenceRepository, 'lastSeen'>;
  /** Skončené tažení ukončí svá ohlášení průchodu (war.md – Pohyb). */
  passages?: Pick<PassageRepository, 'voidOfCampaign'>;
  /**
   * Úložiště znalosti rodu (plán 2026-11-13 – Úloha 11): stopa a objevená obydlí z tažení jdou rodu
   * vůdce. Bez něj se znalost z tažení zahodí (a kvůli ní se bod neukládá dřív).
   */
  knowledge?: Pick<KnowledgeRepository, 'merge'>;
  /**
   * Zprávy rodu o mapách světa (plán 2026-12-04 – Úloha 6): každá doručená znalost mapy je i zpráva
   * `travel`. Bez úložiště zpráv nebo adresáře rodů se nezapíšou.
   */
  worldReports?: TravelReportDeps['worldReports'];
  worldDirectory?: TravelReportDeps['worldDirectory'];
  /** Rod vůdce u kontrolních bodů bez `houseId` (starších než Úloha 11) – podle hráče. */
  houses?: Pick<HouseRepository, 'activeOf'>;
  /**
   * Paměť workeru napříč koly (`newCampaignMemory`) – jen zrychlení: bez ní se každé kolo
   * počítá od kontrolního bodu, s ní od posledního spočteného stavu se stejným výsledkem.
   */
  memory?: CampaignMemory;
  /**
   * Registr hlídek – jen tažení s cílem hlídka a jen mapa cíle (patrols.md – Vojsko proti hlídce;
   * plán 2026-12-05-patrols, Úloha 12b). Bez něj takt tažení na hlídku čeká na registr.
   */
  patrols?: Pick<PatrolRepository, 'onCells'>;
  /**
   * Doručení konce boje s hlídkou (Úloha 12b; `deliverFightOutbox`): ztráty jako záměr výpravy
   * a útok, kterým vzniká válka (`startWarByAttack`). Bez něj se ze schránky zahodí.
   */
  patrolFight?: FightDeliveryDeps;
}

/**
 * Poslední spočtený, ještě neuložený stav tažení (docs/code/worker.md – Výkon – Tažení) nebo výjezdu
 * (`S` = `JourneyState`). Platí, dokud stojí týž kontrolní bod (jeho verze z úložiště) a záměry do
 * `state.tick` jsou tytéž – pak je pokračování od něj tentýž výpočet jako od bodu (stav po taktech
 * nezávisí na kouscích).
 */
export interface CampaignMemo<S = CampaignState> {
  /** Verze kontrolního bodu, od kterého se počítalo (`CampaignCheckpoint.version`). */
  checkpoint: string;
  /** Záměry s taktem do `state.tick`, se kterými se počítalo (`seq@takt`). */
  intents: string;
  state: S;
}

/**
 * Paměť smyčky tažení napříč koly – drží ji vstupní bod (worker), jeden proces. Výjezdy mají vlastní
 * instanci (`S` = `JourneyState`, `stepJourneys`): konec kola zapomene vše, co mezi aktivními id
 * kola není (`forgetEnded`), sdílená paměť by tak zahodila záznamy druhé smyčky.
 */
export interface CampaignMemory<S = CampaignState> {
  /**
   * Kontrolní body načtené v minulých kolech: dokud úložiště hlásí tutéž verzi, kolo stav bodu
   * znovu nečte (`readCheckpoint` – JSON jen při změně). Bod se nemění na místě (takty kopírují).
   * Jen tažení – úložiště výjezdů verzi zvlášť nehlásí.
   */
  points: Map<string, CampaignCheckpoint>;
  states: Map<string, CampaignMemo<S>>;
  /** Mřížky pochodu napříč koly (klíč = identita krajiny, překážek a stavu vsi a den). */
  grids: MarchGridMemo;
  /**
   * Vsi načtené v posledním kole: ves téže verze (a jména) dostane tentýž objekt stavu, takže
   * její mřížky pochodu v `grids` platí dál (verze roste s každým uložením – stav je tentýž),
   * a znovu se nenačítá – stačí otisk (`stampsOfVillages`, `loadVillages`).
   */
  villages: Map<string, VillageRecord>;
  /** Vsi načtené v tomto kole – ostatní se na konci kola zapomenou. */
  seen: Set<string>;
  /**
   * Co tažení (výjezd) v posledním kole četlo (mapy políček a vsi) – další kolo to načte předem
   * (`computeWithLoads`), ať první krok nečeká zbytečně. Jen seznam: data se načtou znovu stejně
   * jako na vyžádání (mapa z `CampaignCells`, ves podle otisku, vlastník a vztahy). Dotazy
   * varování ne – takt je potřebuje jen občas (ves vstupuje do varování), předem by byly navíc.
   */
  needs: Map<string, CampaignNeeds>;
  /**
   * Vlastníci vsí z portu varování (`AlarmOwnerPort.ownerOf`) s taktem kola, kdy se načetli: takt
   * se na vlastníka ptá u každé nevarované vsi na mapě vojska, takže bez paměti by každé kolo četlo
   * DB znovu (závěrečná recenze D1). Platí `OWNER_KEEP_TICKS` (vlastník se mění zřídka – nový
   * vojvoda, převod vsi); starší se na konci kola zapomenou. Jen tažení.
   */
  owners: Map<string, KeptOwner>;
}

/** Vlastník vsi v paměti workeru a takt kola (`toTick`), kdy se načetl. */
export interface KeptOwner {
  owner: AlarmOwner;
  tick: number;
}

/** Co tažení v kole četlo – políčka map a vsi (i neexistující). */
export interface CampaignNeeds {
  cells: readonly GridCell[];
  villageIds: readonly string[];
}

/** Prázdná paměť smyčky tažení (výjezdů: `newCampaignMemory<JourneyState>()`). */
export function newCampaignMemory<S = CampaignState>(): CampaignMemory<S> {
  return {
    points: new Map(),
    states: new Map(),
    grids: new MarchGridMemo(),
    villages: new Map(),
    seen: new Set(),
    needs: new Map(),
    owners: new Map(),
  };
}

/** Ves z úložiště – téže verze a jména jako v paměti = záznam z paměti (tentýž objekt stavu). */
function recallVillage(
  memory: CampaignMemory<unknown> | undefined,
  record: VillageRecord | null,
): VillageRecord | null {
  if (!memory || !record) return record;
  memory.seen.add(record.id);
  const known = memory.villages.get(record.id);
  if (known && known.version === record.version && known.name === record.name) return known;
  memory.villages.set(record.id, record);
  return record;
}

/**
 * Vsi `villageIds` z úložiště (neznámá – null): s pamětí workeru se nejdřív zeptá jen na otisky
 * (verze a jméno bez stavu) a celý stav (u velké vsi přes 2 MB JSON) načte jen u vsí, které paměť
 * nemá nebo jejichž verze či jméno se liší. Každý zápis stavu verzi zvedá (uložení, post do
 * schránky), přejmenování mění jméno – výsledek je tedy tentýž jako `find` u každé vsi.
 */
async function loadVillages(
  deps: Pick<StepCampaignsDeps, 'villages'> & { memory?: CampaignMemory<unknown> },
  villageIds: readonly string[],
): Promise<Map<string, VillageRecord | null>> {
  const memory = deps.memory;
  const known = memory ? villageIds.filter((id) => memory.villages.has(id)) : [];
  const stamps =
    known.length > 0
      ? new Map((await deps.villages.stampsOfVillages(known)).map((s) => [s.id, s]))
      : null;
  const records = new Map<string, VillageRecord | null>();
  for (const villageId of villageIds) {
    if (records.has(villageId)) continue;
    const record = memory?.villages.get(villageId);
    const stamp = stamps?.get(villageId);
    if (memory && record && stamp?.version === record.version && stamp.name === record.name) {
      memory.seen.add(villageId);
      records.set(villageId, record);
      continue;
    }
    records.set(villageId, recallVillage(memory, await deps.villages.find(villageId)));
  }
  return records;
}

/**
 * Kolik různých map políček čtou tažení a výjezdy v paměti workeru (`CampaignNeeds.cells` –
 * načtou se předem v dalším kole): podle toho worker zvětší mezipaměť map (`reserve`), aby se
 * krajina mapy, na které skupina stojí, mezi koly negenerovala znovu (worker.md – Výkon).
 */
export function cellsInNeed(...memories: CampaignMemory<unknown>[]): number {
  const cells = new Set<string>();
  for (const memory of memories) {
    for (const needs of memory.needs.values()) {
      for (const c of needs.cells) cells.add(`${c.x},${c.y}`);
    }
  }
  return cells.size;
}

/** Konec kola: zapomene skončená tažení (výjezdy) a vsi, které kolo nenačetlo. */
export function forgetEnded(memory: CampaignMemory<unknown>, active: readonly string[]): void {
  const running = new Set(active);
  for (const id of [...memory.states.keys()]) if (!running.has(id)) memory.states.delete(id);
  for (const id of [...memory.points.keys()]) if (!running.has(id)) memory.points.delete(id);
  for (const id of [...memory.needs.keys()]) if (!running.has(id)) memory.needs.delete(id);
  for (const id of [...memory.villages.keys()]) {
    if (!memory.seen.has(id)) memory.villages.delete(id);
  }
  memory.seen.clear();
}

/** Záměry, se kterými se počítalo do taktu `tick` – jiný seznam = paměť neplatí. */
export function memoIntentsKey(
  intents: readonly Pick<CampaignIntent, 'seq' | 'tick'>[],
  tick: number,
): string {
  return intents
    .filter((i) => i.tick <= tick)
    .map((i) => `${i.seq}@${i.tick}`)
    .join(',');
}

/**
 * Stav, od kterého kolo počítá: zapamatovaný, když platí pro bod `from` a záměry a není za
 * `toTick` (hodiny se nevracejí, ale bod nesmí předběhnout teď); jinak bod sám. Tažení i výjezd.
 */
export function roundStart<S extends { tick: number }>(
  memo: CampaignMemo<S> | undefined,
  from: { state: S; version: string },
  intents: readonly Pick<CampaignIntent, 'seq' | 'tick'>[],
  toTick: number,
): S {
  const state = from.state;
  if (!memo || memo.checkpoint !== from.version) return state;
  if (memo.state.tick > toTick || memo.state.tick <= state.tick) return state;
  return memo.intents === memoIntentsKey(intents, memo.state.tick) ? memo.state : state;
}

/**
 * Kontrolní bod tažení: s pamětí workeru se nejdřív zeptá jen na verzi a stav (JSON) čte jen,
 * když se bod od minulého kola změnil (uložení, doručení událostí, jiný proces) – jinak vrátí
 * tentýž objekt jako minule. Výsledek je tentýž jako čtení v každém kole: táž verze = týž bod
 * a bod se nemění na místě (`stepCampaign` vstup nemění; bod s doručenými událostmi i uložený bod
 * paměť zahodí).
 */
async function readCheckpoint(
  deps: Pick<StepCampaignsDeps, 'campaigns' | 'memory'>,
  campaignId: string,
): Promise<CampaignCheckpoint | null> {
  const points = deps.memory?.points;
  const known = points?.get(campaignId);
  if (known && (await deps.campaigns.checkpointVersion(campaignId)) === known.version) {
    return known;
  }
  const checkpoint = await deps.campaigns.checkpoint(campaignId);
  if (checkpoint) points?.set(campaignId, checkpoint);
  else points?.delete(campaignId);
  return checkpoint;
}

/** Vlastník vsi a vztahy rodů pro obranu vsi. */
export interface VillageWatchers {
  /** Hráč, kterému ves patří, a jméno vsi; ves bez hráče null. */
  watcherOf(villageId: string): Promise<{ playerId: string; name: string } | null>;
  /**
   * Je vojsko hráče `armyPlayerId` pro ves `villageId` hráče `ownerPlayerId` neškodné (vlastní,
   * pán, vazalové, platný ohlášený průchod její mapou bez „Nevěřit“)?
   */
  harmless(
    armyPlayerId: string,
    ownerPlayerId: string,
    villageId: string,
    campaignId: string,
  ): Promise<boolean>;
}

/** Jak dopadlo jedno tažení v kole. */
export type CampaignOutcome =
  /** Dopočteno a uložen kontrolní bod. */
  | 'saved'
  /** Dopočteno, bod se ještě neukládal (méně než 40 taktů bez událostí). */
  | 'computed'
  /** Nic nového (takt už spočtený, tažení skončilo). */
  | 'idle'
  /** Mezitím přibyl záměr – spočte se znovu v dalším kole. */
  | 'stale'
  /** Počítá jiný proces. */
  | 'busy'
  /** Chybí data (ves bez potřebného dne – bariéra Ú6.7). */
  | 'waiting'
  | 'failed';

export interface CampaignResult {
  campaignId: string;
  outcome: CampaignOutcome;
  error?: unknown;
}

/**
 * Jedno kolo smyčky tažení: všechna aktivní tažení do taktu `tickOfMs(nowMs)`. Chyba jednoho
 * tažení ostatní nezastaví (`failed` ve výsledku).
 */
export async function stepCampaigns(
  deps: StepCampaignsDeps,
  input: { nowMs: number },
): Promise<CampaignResult[]> {
  const toTick = tickOfMs(input.nowMs, deps.world);
  const results: CampaignResult[] = [];
  const active = await deps.campaigns.active();
  for (const campaignId of active) {
    try {
      const held = await deps.campaignLock.tryRun(campaignId, () =>
        stepOne(deps, campaignId, toTick, input.nowMs),
      );
      results.push({ campaignId, outcome: held.ran ? held.value : 'busy' });
    } catch (error) {
      results.push({ campaignId, outcome: 'failed', error });
    }
  }
  if (deps.memory) {
    forgetEnded(deps.memory, active);
    for (const [id, kept] of deps.memory.owners) {
      if (toTick - kept.tick >= OWNER_KEEP_TICKS) deps.memory.owners.delete(id);
    }
  }
  return results;
}

/** Rozpadlé nebo skončené tažení: jeho ohlášení průchodu přestanou platit (idempotentně). */
async function endPassages(
  deps: StepCampaignsDeps,
  state: CampaignState,
  nowMs: number,
): Promise<void> {
  if (state.phase !== 'done' && state.phase !== 'disbanded') return;
  await deps.passages?.voidOfCampaign(state.id, new Date(nowMs));
}

async function stepOne(
  deps: StepCampaignsDeps,
  campaignId: string,
  toTick: number,
  nowMs: number,
): Promise<CampaignOutcome> {
  const checkpoint = await readCheckpoint(deps, campaignId);
  if (!checkpoint) return 'idle';
  const from = checkpoint.state;
  if (checkpoint.outbox) {
    await deliverOutbox(deps, checkpoint.outbox, from);
    await deliverPatrolFight(deps, checkpoint.outbox, from, nowMs);
    await deps.campaigns.clearOutbox(campaignId, from.tick);
    // zápis bodu mění jeho verzi – další kolo ho přečte celý
    deps.memory?.points.delete(campaignId);
  }
  if (campaignFinished(from)) {
    await endPassages(deps, from, nowMs);
    return 'idle';
  }
  if (toTick <= from.tick) return 'idle';

  const intents = await deps.campaigns.intentsAfter(campaignId, from.tick);
  // paměť workeru: pokračovat od posledního spočteného stavu (bez událostí – jinak by se uložil)
  const states = deps.memory?.states;
  const start = roundStart(states?.get(campaignId), checkpoint, intents, toTick);
  states?.delete(campaignId);
  const step = await computeCampaign(deps, start, toTick, intents);
  if (step.state.tick === from.tick) return 'waiting';

  const knowledge = await leaderKnowledge(deps, step.state, step.knowledge);
  const journeyCommands = step.journeyCommands ?? [];
  const attacks = step.attacks ?? [];
  const outbox: CampaignOutbox | null =
    step.villageEvents.length > 0 ||
    step.notices.length > 0 ||
    knowledge.length > 0 ||
    journeyCommands.length > 0 ||
    attacks.length > 0
      ? {
          villageEvents: step.villageEvents,
          notices: step.notices,
          ...(knowledge.length > 0 ? { knowledge } : {}),
          ...(journeyCommands.length > 0 ? { journeyCommands } : {}),
          ...(attacks.length > 0 ? { attacks } : {}),
        }
      : null;
  // tažení čeká na ves (bariéra Ú6.7) – bod se uloží hned, ať mez vsi povyroste a ves smí
  // spočítat den, na který tažení čeká (jinak by obě strany čekaly navzájem); ves se zeptala na
  // přítomnost (`pauseOnAsk`) – bod v taktu dotazu, ať další kolo navazuje i bez paměti workeru
  const due =
    outbox !== null ||
    campaignFinished(step.state) ||
    (step.waiting?.villageIds.length ?? 0) > 0 ||
    step.waiting?.presence === true ||
    step.state.tick - from.tick >= CHECKPOINT_TICKS;
  if (!due) {
    states?.set(campaignId, {
      checkpoint: checkpoint.version,
      intents: memoIntentsKey(intents, step.state.tick),
      state: step.state,
    });
    // záměr na takt za spočteným stavem paměť nezneplatní (`memoIntentsKey` bere jen do něj)
    await answerPresence(deps, { campaignId, state: step.state, intents });
    return step.waiting ? 'waiting' : 'computed';
  }

  deps.memory?.points.delete(campaignId);
  const saved = await deps.campaigns.saveCheckpoint(campaignId, {
    fromTick: from.tick,
    seenIntents: intents.filter((i) => i.tick <= step.state.tick).length,
    state: step.state,
    outbox,
  });
  if (saved === 'stale') return 'stale';
  await endPassages(deps, step.state, nowMs);
  if (outbox) {
    await deliverOutbox(deps, outbox, step.state);
    await deliverPatrolFight(deps, outbox, step.state, nowMs);
    await deps.campaigns.clearOutbox(campaignId, step.state.tick);
  }
  await answerPresence(deps, { campaignId, state: step.state, intents });
  return 'saved';
}

/**
 * Znalost z tažení do schránky bodu (Úloha 11) – patří jen rodu vůdce (muži vazalů ve službě ji
 * svému rodu nedoplní): rod ze stavu tažení, u bodů bez něj (starších) aktivní rod hráče vůdce.
 * Bez úložiště znalosti nebo bez rodu nic.
 */
async function leaderKnowledge(
  deps: Pick<StepCampaignsDeps, 'knowledge' | 'houses' | 'world' | 'cells'> & TravelReportDeps,
  state: CampaignState,
  out: readonly KnowledgeOut[] | undefined,
): Promise<NonNullable<CampaignOutbox['knowledge']>> {
  if (!deps.knowledge || !out || out.length === 0) return [];
  const houseId = state.houseId ?? (await deps.houses?.activeOf(state.playerId))?.id;
  if (houseId === undefined) return [];
  const day = dayOfTick(state.tick, deps.world);
  const gists = await gistsOfKnown(deps, out);
  return out.map((k) => ({ houseId, cell: k.cell, seen: k.seen, day, ...gistOf(gists, k.cell) }));
}

/**
 * Ráz krajiny map z `out` (plán 2026-12-04 – Úloha 12): z krajiny, kterou bod už načetl
 * (`CampaignCells.mapOf` – mezipaměť krajin, nic se negeneruje navíc). Bez úložiště zpráv nic.
 */
export async function gistsOfKnown(
  deps: Pick<StepCampaignsDeps, 'cells'> & TravelReportDeps,
  out: readonly KnowledgeOut[],
): Promise<Map<string, CellGist>> {
  const gists = new Map<string, CellGist>();
  if (!deps.worldReports || !deps.worldDirectory) return gists;
  for (const k of out) {
    const key = `${k.cell.x},${k.cell.y}`;
    if (gists.has(key)) continue;
    gists.set(key, landscapeGist((await deps.cells.mapOf(k.cell)).landscape));
  }
  return gists;
}

/**
 * Dopočet tažení s načítáním dat (`computeWithLoads` nad `stepCampaign`): když takt chybí mapa nebo
 * ves, načtou se a výpočet pokračuje od zastaveného taktu (výsledek je tentýž jako s daty předem).
 * Ves, která se v taktu zeptá na přítomnost hráče, kolo ukončí (`pauseOnAsk` – závěrečná recenze,
 * drobný 1): worker odpoví na takt dotazu + 2 (`answerPresence`), ne až na konec kola.
 */
export async function computeCampaign(
  deps: Pick<
    StepCampaignsDeps,
    'cells' | 'villages' | 'world' | 'watchers' | 'alarmOwners' | 'memory' | 'patrols'
  >,
  state: CampaignState,
  toTick: number,
  intents: readonly CampaignIntent[],
): Promise<CampaignStep> {
  // registr hlídek jen tažení na hlídku a jen mapa cíle (Rozhodnutí plánu 9 – jiná vojska hlídky
  // nevidí); domovskou ves hlídky si takt vyžádá sám (`partyDefenders` – `MissingData`)
  const target = state.target;
  const { patrols: port, ...rest } = deps;
  const patrols: Pick<PatrolRepository, 'onCells'> | null =
    target.patrol && port
      ? { onCells: (cells) => port.onCells(cells.filter((c) => sameCell(c, target.cell))) }
      : null;
  return computeWithLoads(
    patrols ? { ...rest, patrols } : rest,
    state,
    (current, world) => stepCampaign(current, toTick, intents, world, { pauseOnAsk: true }),
    { archivedFinal: true, toTick },
  );
}

/**
 * Výsledek kroku po taktech – tvar `CampaignStep` pro stav `S` (tažení, výjezd – `JourneyStep`);
 * záměry jiným výpravám `C` – tažení ztráty hlídky, výprava i napadení a propuštění (`FightCommand`).
 */
export type LoadedStep<S, C = CampaignJourneyCommand> = Omit<
  CampaignStep,
  'state' | 'journeyCommands'
> & {
  state: S;
  journeyCommands?: C[];
  /** Znalost map pro rod (`JourneyStep.knowledge`, `CampaignStep.knowledge`). */
  knowledge?: KnowledgeOut[];
  /** Předání jednotek výpravám jiných hráčů (`JourneyStep.adoptions`); tažení je nemá. */
  adoptions?: UnitAdoption[];
};

/** Porty dopočtu s načítáním; paměť workeru kteréhokoli druhu stavu (čte jen mapy, vsi a mřížky). */
export type LoadingDeps = Pick<
  StepCampaignsDeps,
  'cells' | 'villages' | 'world' | 'watchers' | 'alarmOwners'
> & {
  memory?: CampaignMemory<unknown>;
  /**
   * Registr hlídek – svět výjezdu dá hlídky map, na které se takt ptá (`patrolsOn`; plán
   * 2026-12-05-patrols, Úloha 11). Tažení jen s cílem hlídka a jen mapu cíle (`computeCampaign`,
   * Úloha 12b) – jiná vojska hlídky nevidí (Rozhodnutí plánu 9).
   */
  patrols?: Pick<PatrolRepository, 'onCells'>;
  /**
   * Skupiny jiných výprav na mapě – svět výjezdu (`CampaignWorld.partiesOn`; groups.md – Rozhodnutí
   * plánu 4): `partiesOnCell` bez výpravy, která se počítá. Bez něj žádné skupiny.
   */
  parties?: (cell: GridCell) => Promise<PartyPresence[]>;
  /**
   * Stáda bez pasáka jiných výprav na mapě – svět výjezdu (`CampaignWorld.herdsOn`; plán
   * 2026-12-08-captives-forest-herds – Úloha 14): `herdsOnCell` bez výpravy, která se počítá. Bez
   * něj žádná.
   */
  herds?: (cell: GridCell) => Promise<StrayHerd[]>;
  /** Mapy, jejichž stáda (`herds`) se načtou předem – první takt kola na ně nečeká. */
  herdCells?: readonly GridCell[];
  /**
   * Karavany kupců na mapě – svět výjezdu (`CampaignWorld.caravansOn`; plán 2026-12-06-groups –
   * Úloha B14): `caravanPresencesOn` v okamžiku kroku. Bez něj žádné karavany.
   */
  caravans?: (cell: GridCell) => Promise<CaravanPresence[]>;
  /**
   * Stopy přepadení karavan na mapě – svět výjezdu (`CampaignWorld.raidTracesOn`; plán zpráv –
   * Úloha 7): kdo z výpravy projde kolem místa, zprávu zná. Bez něj žádné stopy.
   */
  raidTraces?: (cell: GridCell) => Promise<RaidTraceSpot[]>;
  /** Rody ve válce s rodem výpravy (`CampaignWorld.enemyHouses`); bez něj žádné. */
  enemyHouses?: ReadonlySet<string>;
  /**
   * Rody, v jejichž vsích si skupiny výpravy doplní jídlo (`CampaignWorld.foodHouses` – groups.md,
   * bod 22); bez něj jen domovská ves.
   */
  foodHouses?: ReadonlySet<string>;
  /**
   * Vsi rodu hráče výpravy podle id domovské vsi hloučku (`CampaignWorld.houseVillagesOf` – mince
   * rodu pro Obchod skupiny; groups.md – Obchod skupiny ve vsi, bod 3). Ves, kterou mapa nezná,
   * zná rod jen sebe. Bez něj rod zná jen domovskou ves.
   */
  houseVillages?: ReadonlyMap<string, readonly string[]>;
};

/**
 * Dopočet s načítáním dat pro tažení i výjezd: `step` posune stav do cíle (`stepCampaign`,
 * `stepJourney` se zavřeným `toTick` a záměry); když takt chybí mapa nebo ves, načtou se a výpočet
 * pokračuje od zastaveného taktu (výsledek je tentýž jako s daty předem). Ves pro den `d` je její
 * uložený stav, má-li už spočtený den `d − 1` (bariéra Ú6.7 – `VillageHolds` ji dál nepustí); jinak
 * takt čeká, ves se v dalším kole načte znovu. S `archivedFinal` (tažení) je ves archivovaného
 * sídla (Začít znovu) konečný stav pro kterýkoli den jako spící ves – výjezd ji dál bere jako
 * zaniklou (`villageGone`, `villageAt` null). `toTick` = takt kola: s ním a s pamětí workeru se
 * vlastníci vsí berou z paměti (`CampaignMemory.owners`, `OWNER_KEEP_TICKS`).
 */
export async function computeWithLoads<
  S extends { id: string; playerId: string },
  C = CampaignJourneyCommand,
>(
  deps: LoadingDeps,
  state: S,
  step: (state: S, world: CampaignWorld) => LoadedStep<S, C>,
  options: { archivedFinal?: boolean; toTick?: number } = {},
): Promise<LoadedStep<S, C>> {
  /** Mapy políček; `read` = takt se na mapu ptal (paměť workeru – `CampaignNeeds`). */
  const maps = new Map<string, { map: CampaignMap; cell: GridCell; read: boolean }>();
  const villages = new Map<string, { state: VillageState; read: boolean }>();
  /** Vsi, které se už zkusily načíst (i neexistující). */
  const tried = new Set<string>();
  /** Neexistující vsi, na které se takt ptal. */
  const missing = new Set<string>();
  /**
   * Archiv sídel (Začít znovu) jen pro vsi, na jejichž zánik se takt ptal (`villageGone`), nebo na
   * jejichž den by čekal (`villageAt`): zjištěné vsi archivovaných sídel, už prověřené vsi a vsi,
   * které se prověřit mají.
   */
  const archive = {
    found: new Set<string>(),
    checked: new Set<string>(),
    wanted: new Set<string>(),
  };
  const watchers = new Map<string, { playerId: string; name: string }>();
  /** Jména načtených vsí (kronika a upozornění uprchlíků – Úloha 8 plánu 2026-11-09). */
  const names = new Map<string, string>();
  const harmlessTo = new Map<string, boolean>();
  const kept =
    deps.memory && options.toTick !== undefined
      ? { owners: deps.memory.owners, tick: options.toTick }
      : null;
  const alarms = deps.alarmOwners ? alarmWorld(deps.alarmOwners, kept) : null;
  const patrols = deps.patrols ? patrolWorld(deps.patrols) : null;
  const parties = deps.parties ? partyWorld(deps.parties) : null;
  const herds = deps.herds ? partyWorld(deps.herds) : null;
  const caravans = deps.caravans ? partyWorld(deps.caravans) : null;
  const raidTraces = deps.raidTraces ? partyWorld(deps.raidTraces) : null;
  const key = (c: GridCell): string => `${c.x},${c.y}`;
  const world: CampaignWorld = {
    clock: deps.world,
    landscapeOf: (cell: GridCell): CampaignMap | null => {
      const known = maps.get(key(cell));
      if (!known) return null;
      known.read = true;
      return known.map;
    },
    // bariéra (Ú6.7): stav ke konci dne `day − 1` – ves bez toho dne ještě není
    villageAt: (villageId: string, day: number): VillageState | null => {
      const known = villages.get(villageId);
      if (!known) {
        missing.add(villageId);
        return null;
      }
      known.read = true;
      // vymřelá nebo opuštěná ves se už nesimuluje (spí) – její uložený stav je stavem ke
      // kterémukoli pozdějšímu dni, skupina na ni nečeká (Ruling 40)
      if (isVillageExtinct(known.state) || isVillageAbandoned(known.state)) return known.state;
      if (known.state.lastDay >= day - 1) return known.state;
      if (!options.archivedFinal) return null;
      // tažení: sídlo v archivu (Začít znovu) se už nedopočítá – uložený stav je konečný jako
      // u spící vsi (domovy hostů, posli, uprchlíci mimo mapu skupiny); archiv se zjistí až u vsi,
      // na kterou by takt čekal, a jen jednou (`load` ho dočte)
      if (archive.found.has(villageId)) return known.state;
      if (!archive.checked.has(villageId)) archive.wanted.add(villageId);
      return null;
    },
    // ves se zkusila načíst a není (zanikla), nebo je její sídlo v archivu (Začít znovu – záznam
    // zůstal, ale den stojí) – výjezd s takovým domovem skončí (tažení se neptá). Archiv se zjistí
    // až na dotaz u načtené vsi: do té doby false a takt čeká (`MissingData`), `load` ho dočte.
    villageGone: (villageId: string): boolean => {
      if (!tried.has(villageId)) return false;
      if (!villages.has(villageId) || archive.found.has(villageId)) return true;
      if (!archive.checked.has(villageId)) archive.wanted.add(villageId);
      return false;
    },
    watcherOf: (villageId: string): { playerId: string; name: string } | null =>
      watchers.get(villageId) ?? null,
    harmless: (villageId: string): boolean => harmlessTo.get(villageId) ?? false,
    villageNameOf: (villageId: string): string | null => names.get(villageId) ?? null,
    ...(alarms ? alarms.world : {}),
    ...(patrols ? { patrolsOn: patrols.on } : {}),
    ...(parties ? { partiesOn: parties.on } : {}),
    ...(herds ? { herdsOn: herds.on } : {}),
    ...(caravans ? { caravansOn: caravans.on } : {}),
    ...(raidTraces ? { raidTracesOn: raidTraces.on } : {}),
    ...(deps.enemyHouses ? { enemyHouses: deps.enemyHouses } : {}),
    ...(deps.foodHouses ? { foodHouses: deps.foodHouses } : {}),
    ...(deps.houseVillages
      ? {
          houseVillagesOf: (villageId: string): readonly string[] =>
            deps.houseVillages!.get(villageId) ?? [villageId],
        }
      : {}),
    ...(deps.memory ? { grids: deps.memory.grids } : {}),
  };

  /** Načte mapy a vsi; true, když přibylo něco nového (takt to má zkusit znovu). */
  const load = async (
    cells: readonly GridCell[],
    villageIds: readonly string[],
  ): Promise<boolean> => {
    let loaded = false;
    for (const cell of cells) {
      if (maps.has(key(cell))) continue;
      maps.set(key(cell), { map: await deps.cells.mapOf(cell), cell: { ...cell }, read: false });
      loaded = true;
    }
    // ves bez potřebného dne se načte znovu – mezitím ji mohl worker posunout (s pamětí jen otisk)
    const records = await loadVillages(deps, villageIds);
    for (const villageId of villageIds) {
      const firstTry = !tried.has(villageId);
      tried.add(villageId);
      const record = records.get(villageId) ?? null;
      if (!record) {
        if (firstTry) loaded = true;
        continue;
      }
      const cached = villages.get(villageId);
      if (cached && record.state.lastDay <= cached.state.lastDay) continue;
      villages.set(villageId, { state: record.state, read: cached?.read ?? false });
      names.set(villageId, record.name);
      loaded = true;
      if (cached) continue;
      const watcher = (await deps.watchers?.watcherOf(villageId)) ?? null;
      if (watcher) {
        watchers.set(villageId, { playerId: watcher.playerId, name: record.name });
        if (await deps.watchers?.harmless(state.playerId, watcher.playerId, villageId, state.id)) {
          harmlessTo.set(villageId, true);
        }
      }
    }
    // archiv jen u vsí, na jejichž zánik se takt ptal (výjezd čeká na domovskou ves), nebo na které
    // by takt čekal (`villageAt`) – každá jednou
    const wanted = [...archive.wanted].filter((id) => !archive.checked.has(id));
    archive.wanted.clear();
    if (wanted.length > 0) {
      for (const id of wanted) archive.checked.add(id);
      for (const id of await deps.villages.archivedOf(wanted)) {
        archive.found.add(id);
        loaded = true;
      }
    }
    return loaded;
  };

  // paměť workeru: co tažení četlo minulé kolo, se načte předem – stejně jako na vyžádání, jen
  // dřív (výsledek je tentýž jako s daty předem), takže první krok nečeká na mapy a vsi
  const needs = deps.memory?.needs.get(state.id);
  if (needs) await load(needs.cells, needs.villageIds);
  if (herds && deps.herdCells) for (const cell of deps.herdCells) herds.on(cell);
  if (herds) await herds.load();
  const result: LoadedStep<S, C> = { state, villageEvents: [], notices: [], waiting: null };
  for (let round = 0; round <= MAX_LOADS; round++) {
    const next = step(result.state, world);
    result.state = next.state;
    result.villageEvents.push(...next.villageEvents);
    result.notices.push(...next.notices);
    if (next.knowledge) (result.knowledge ??= []).push(...next.knowledge);
    if (next.journeyCommands) (result.journeyCommands ??= []).push(...next.journeyCommands);
    if (next.attacks) (result.attacks ??= []).push(...next.attacks);
    if (next.adoptions) (result.adoptions ??= []).push(...next.adoptions);
    result.waiting = next.waiting;
    // dotaz na přítomnost (`waiting.presence`) nic nenačítá – kolo končí
    if (!next.waiting || next.waiting.presence || round === MAX_LOADS) break;
    let loaded = await load(next.waiting.cells, next.waiting.villageIds);
    if (alarms && (await alarms.load())) loaded = true;
    if (patrols && (await patrols.load())) loaded = true;
    if (parties && (await parties.load())) loaded = true;
    if (herds && (await herds.load())) loaded = true;
    if (caravans && (await caravans.load())) loaded = true;
    if (raidTraces && (await raidTraces.load())) loaded = true;
    if (!loaded) break;
  }
  // co takty četly (i ves, která neexistuje) – mapa nebo ves, na kterou se už neptají, vypadne
  deps.memory?.needs.set(state.id, {
    cells: [...maps.values()].filter((m) => m.read).map((m) => m.cell),
    villageIds: [
      ...[...villages].filter(([, v]) => v.read).map(([id]) => id),
      ...[...missing].filter((id) => !villages.has(id)),
    ],
  });
  return result;
}

/**
 * Hlídky map pro synchronní svět výjezdu (`CampaignWorld.patrolsOn`; plán 2026-12-05-patrols,
 * Úloha 11): mapa, na kterou se takt ptal poprvé, vrátí null a zapamatuje se (takt čeká); `load` pak
 * načte všechny takové mapy jedním dotazem `onCells`. Načtené hlídky platí do konce dopočtu – registr
 * se v kole čte jednou na mapu, jen pro mapy, kde jde některý hlouček.
 */
function patrolWorld(port: Pick<PatrolRepository, 'onCells'>): {
  on: (cell: GridCell) => readonly PatrolPoint[] | null;
  load: () => Promise<boolean>;
} {
  const known = new Map<string, PatrolPoint[]>();
  const asked = new Map<string, GridCell>();
  const key = (c: GridCell): string => `${c.x},${c.y}`;
  return {
    on: (cell) => {
      const points = known.get(key(cell));
      if (points) return points;
      asked.set(key(cell), { x: cell.x, y: cell.y });
      return null;
    },
    load: async () => {
      if (asked.size === 0) return false;
      const cells = [...asked.values()];
      asked.clear();
      for (const cell of cells) known.set(key(cell), []);
      for (const point of await port.onCells(cells)) known.get(key(point.cell))?.push(point);
      return true;
    },
  };
}

/**
 * Skupiny výprav na mapách pro synchronní svět výjezdu (`CampaignWorld.partiesOn` – vzor
 * `patrolWorld`): mapa, na kterou se takt ptal poprvé, vrátí null a zapamatuje se (takt čeká);
 * `load` ji dočte z kontrolních bodů. Načtené skupiny platí do konce dopočtu – fakta kroku, ne
 * takt po taktu (bod cizí výpravy se v kole nemění).
 */
function partyWorld<T>(read: (cell: GridCell) => Promise<T[]>): {
  on: (cell: GridCell) => readonly T[] | null;
  load: () => Promise<boolean>;
} {
  const known = new Map<string, T[]>();
  const asked = new Map<string, GridCell>();
  const key = (c: GridCell): string => `${c.x},${c.y}`;
  return {
    on: (cell) => {
      const found = known.get(key(cell));
      if (found) return found;
      asked.set(key(cell), { x: cell.x, y: cell.y });
      return null;
    },
    load: async () => {
      if (asked.size === 0) return false;
      const cells = [...asked.values()];
      asked.clear();
      for (const cell of cells) known.set(key(cell), await read(cell));
      return true;
    },
  };
}

/** Odpovědi portu varování pro synchronní svět tažení a jejich dočtení, když na ně takt čeká. */
interface AlarmWorld {
  world: Required<
    Pick<CampaignWorld, 'alarmOf' | 'refugeHostsOf' | 'domainOf' | 'reinforcementsOf'>
  >;
  /** Načte, na co se takt ptal a svět ještě neznal; true, když něco načetl. */
  load(): Promise<boolean>;
}

/**
 * Svět varování nad portem `AlarmOwnerPort` (vzor `watcherOf` / `harmless`): synchronní dotaz vrátí,
 * co je načtené, jinak si dotaz zapamatuje a vrátí null (takt čeká – `MissingData`); `load` pak
 * dotazy načte. Neznámá ves = neznámý rod (`UNKNOWN_ALARM_OWNER` – rozhoduje pravidlo). S pamětí
 * workeru (`kept`) se vlastník mladší než `OWNER_KEEP_TICKS` vezme z ní a načtený se do ní zapíše
 * s taktem kola – vlastníci nevarovaných vsí na mapách vojska se tak nečtou každé kolo.
 */
function alarmWorld(
  port: AlarmOwnerPort,
  kept: { owners: Map<string, KeptOwner>; tick: number } | null,
): AlarmWorld {
  const owners = new Map<string, AlarmOwner>();
  const hosts = new Map<string, VillageCell[]>();
  const domains = new Map<string, VillageCell[]>();
  /** Odkud vsi čekají posily (`reinforcementsOf` – plán 2026-12-10-bridge-defence, Úloha 3). */
  const reinforcements = new Map<string, ReinforcementOrigin[]>();
  const asked = {
    owners: new Set<string>(),
    hosts: new Set<string>(),
    domains: new Set<string>(),
    reinforcements: new Set<string>(),
  };
  const lookup =
    <T>(known: Map<string, T>, want: Set<string>) =>
    (villageId: string): T | null => {
      const value = known.get(villageId);
      if (value !== undefined) return value;
      want.add(villageId);
      return null;
    };
  const askOwner = lookup(owners, asked.owners);
  const ownerOf = (villageId: string): AlarmOwner | null => {
    const memo = kept?.owners.get(villageId);
    if (!owners.has(villageId) && memo && kept && kept.tick - memo.tick < OWNER_KEEP_TICKS) {
      owners.set(villageId, memo.owner);
    }
    return askOwner(villageId);
  };
  const fill = async <T>(
    known: Map<string, T>,
    want: Set<string>,
    read: (villageId: string) => Promise<T>,
  ): Promise<boolean> => {
    const ids = [...want].filter((id) => !known.has(id));
    want.clear();
    for (const id of ids) known.set(id, await read(id));
    return ids.length > 0;
  };
  return {
    world: {
      alarmOf: ownerOf,
      refugeHostsOf: lookup(hosts, asked.hosts),
      domainOf: lookup(domains, asked.domains),
      // port bez posil – svět bez posil (nic nečeká)
      reinforcementsOf: port.reinforcementsOf
        ? lookup(reinforcements, asked.reinforcements)
        : () => [],
    },
    load: async () => {
      // vlastník a kandidáti hradišť každý zvlášť: vlastníka se takt ptá u každé nevarované vsi
      // na mapě vojska, kandidátů jen u vsi, která do varování vstupuje (a při útěku, poslu)
      const a = await fill(owners, asked.owners, async (id) => {
        const owner = (await port.ownerOf(id)) ?? { ...UNKNOWN_ALARM_OWNER };
        kept?.owners.set(id, { owner, tick: kept.tick });
        return owner;
      });
      const b = await fill(hosts, asked.hosts, (id) => port.refugeHostsOf(id));
      const c = await fill(domains, asked.domains, (id) => port.domainOf(id));
      const read = port.reinforcementsOf?.bind(port);
      const d = read ? await fill(reinforcements, asked.reinforcements, read) : false;
      return a || b || c || d;
    },
  };
}

/**
 * Doručí události do schránek vsí (stejný `ref` podruhé zahozen) a upozornění hráčům – schránka
 * bodu tažení i výjezdu. Ves, která mezitím zanikla, se přeskočí – jinak by nedoručitelná událost
 * zastavila tažení navždy. S vůdcem tažení `leader` (a `houses`) se upozornění vůdci ze starého
 * vojska nedoručí (`ledByEndedHouse` – vůdce dal Začít znovu, nová hra ho nevede); rod se hledá,
 * jen když nějaké upozornění jde vůdci.
 */
export async function deliverOutbox(
  deps: Pick<StepCampaignsDeps, 'villages' | 'notices' | 'houses'> &
    TravelReportDeps & {
      /** Úložiště znalosti rodu – výjezdy i tažení (Úloha 11); bez něj se znalost nedoručí. */
      knowledge?: Pick<KnowledgeRepository, 'merge'>;
    },
  outbox: CampaignOutbox,
  leader?: { playerId: string; houseId?: string },
): Promise<void> {
  for (const event of outbox.villageEvents) {
    const [exists] = await deps.villages.stampsOfVillages([event.villageId]);
    if (exists) await deps.villages.inbox.post(event);
  }
  const toLeader = leader && outbox.notices.some((n) => n.playerId === leader.playerId);
  const stale =
    toLeader && deps.houses
      ? ledByEndedHouse(leader.houseId, await deps.houses.activeOf(leader.playerId))
      : false;
  for (const notice of outbox.notices) {
    if (stale && notice.playerId === leader?.playerId) continue;
    await deps.notices.post(notice);
  }
  for (const k of outbox.knowledge ?? []) await deps.knowledge?.merge(k.houseId, k.cell, k.seen);
  await deliverTravelReports(deps, outbox.knowledge ?? []);
}

/**
 * Konec boje s hlídkou ze schránky bodu tažení (patrols.md – Vojsko proti hlídce, body 3 a 4; plán
 * 2026-12-05-patrols, Úloha 12b) – ztráty výpravě a přepadení (`deliverFightOutbox`) rodem tažení
 * (u bodu bez `houseId` aktivní rod hráče; ten se hledá, jen když je co doručit).
 */
async function deliverPatrolFight(
  deps: Pick<StepCampaignsDeps, 'patrolFight' | 'houses'>,
  outbox: CampaignOutbox,
  state: CampaignState,
  nowMs: number,
): Promise<void> {
  const fight = deps.patrolFight;
  if (!fight) return;
  const attackerId =
    (outbox.attacks ?? []).length === 0
      ? null
      : (state.houseId ?? (await deps.houses?.activeOf(state.playerId))?.id ?? null);
  await deliverFightOutbox(fight, outbox, attackerId, nowMs);
}

/**
 * Zprávy rodu o mapách z doručené znalosti (Rozhodnutí plánu 3): po rodu a dni bodu jedna dávka.
 * Schránka bez dne (z doby před zprávami) se přeskočí; doručení po pádu zapíše totéž znovu.
 */
async function deliverTravelReports(
  deps: TravelReportDeps,
  knowledge: NonNullable<CampaignOutbox['knowledge']>,
): Promise<void> {
  if (!deps.worldReports || !deps.worldDirectory) return;
  const groups = new Map<
    string,
    { houseId: string; day: number; cells: GridCell[]; gists: Map<string, CellGist> }
  >();
  for (const k of knowledge) {
    if (k.day === undefined) continue;
    const key = `${k.houseId}:${k.day}`;
    const group = groups.get(key) ?? {
      houseId: k.houseId,
      day: k.day,
      cells: [] as GridCell[],
      gists: new Map<string, CellGist>(),
    };
    group.cells.push(k.cell);
    if (k.gist !== undefined) group.gists.set(`${k.cell.x},${k.cell.y}`, k.gist);
    groups.set(key, group);
  }
  for (const g of groups.values())
    await recordTravelReports(deps, g.houseId, g.cells, g.day, g.gists);
}

/**
 * Vlastník vsi a neškodná vojska z portů (composition root): vlastník = majitel sídla vsi; vojsko
 * je neškodné pro vlastního, pána i vazaly (`isHarmlessArmy` nad sítí vazalství do 8 kroků).
 */
export function villageWatchers(deps: {
  /** Jen otisky – sídlo a jméno vsi bez načtení stavu. */
  villages: Pick<VillageRepository, 'stampsOfVillages'>;
  settlements: Pick<SettlementRepository, 'find'>;
  houses: Pick<HouseRepository, 'activeOf'>;
  vassalages: Pick<VassalageRepository, 'edgesNear'>;
  /** Ohlášené průchody (war.md – Pohyb); bez nich ohlášené vojsko škodí jako každé cizí. */
  passages?: Pick<PassageRepository, 'validBetween'>;
}): VillageWatchers {
  return {
    watcherOf: async (villageId) => {
      const [village] = await deps.villages.stampsOfVillages([villageId]);
      const settlement = village ? await deps.settlements.find(village.settlementId) : null;
      return village && settlement ? { playerId: settlement.ownerId, name: village.name } : null;
    },
    harmless: async (armyPlayerId, ownerPlayerId, villageId, campaignId) => {
      if (armyPlayerId === ownerPlayerId) return true;
      const [army, owner] = await Promise.all([
        deps.houses.activeOf(armyPlayerId),
        deps.houses.activeOf(ownerPlayerId),
      ]);
      if (!army || !owner) return false;
      if (isHarmlessArmy(army.id, owner.id, await deps.vassalages.edgesNear(army.id, 8))) {
        return true;
      }
      // ohlášený průchod mapou vsi – ves vojsko bere za neškodné, „Nevěřit“ = podle postoje
      if (!deps.passages) return false;
      const passages = await deps.passages.validBetween(army.id, owner.id);
      if (passages.length === 0) return false;
      const [village] = await deps.villages.stampsOfVillages([villageId]);
      const settlement = village ? await deps.settlements.find(village.settlementId) : null;
      const cell = settlement?.worldCell;
      return cell !== null && cell !== undefined && passageCovers(passages, cell, campaignId);
    },
  };
}

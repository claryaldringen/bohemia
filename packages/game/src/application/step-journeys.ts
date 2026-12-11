import type { WorldClock } from '../domain/calendar';
import {
  CHECKPOINT_TICKS,
  commandOf,
  dayOfTick,
  fullClosure,
  journeyFinished,
  msOfTick,
  patrolPoints,
  stepJourney,
  tickOfMs,
  herdClaimCells,
  upgradeJourney,
  type CampaignOutbox,
  type JourneyHunt,
  type JourneyIntent,
  type JourneyPatrolSpot,
  type JourneyState,
  villageClosure,
  type CampaignNotice,
} from '../domain/war';
import {
  journeyCells,
  type AlarmOwnerPort,
  type CampaignLock,
  type JourneyCells,
} from './campaigns';
import { answerJourneyPresence } from './defender-presence';
import { deliverFightOutbox, type FightDeliveryDeps } from './fight-delivery';
import type { HouseRepository } from './houses';
import type { JourneyRepository } from './journeys';
import type { KnowledgeRepository } from './knowledge';
import { houseName } from './negotiation-chronicle';
import type { NoticeRepository } from './notices';
import { herdsOnCell, partiesOnCell } from './party-presence';
import { caravanPresencesOn, type CaravanPresenceDeps } from './caravan-presence';
import type { CaravanRaidTrace } from './caravan-raids';
import { sameCell } from '../domain/village/people/world-grid';
import { TIDINGS } from '../domain/world/rules-tidings';
import type { PassageRepository } from './passages';
import type { PatrolRepository } from './patrols';
import type { PresenceRepository } from './presence';
import { gistOf, type TravelReportDeps } from './world-reports';
import {
  computeWithLoads,
  deliverOutbox,
  gistsOfKnown,
  forgetEnded,
  memoIntentsKey,
  roundStart,
  type CampaignMemory,
  type CampaignOutcome,
  type VillageWatchers,
  type LoadingDeps,
} from './step-shared';
import { helpArrived, helpByPost } from './help';
import { summonsArrived, summonsByPost, type SummonsArrivalDeps } from './summons';
import type { VassalageRepository } from './vassalages';
import type { SettlementRepository } from './settlements';
import type { VillageRepository } from './villages';
import type { WarRepository } from './wars';

// Takt workeru pro výjezdy vojvody (lord-control.md; plán 2026-11-13 – Úloha 4): každý aktivní
// výjezd pod zámkem dopočte z kontrolního bodu do teď stejným cyklem jako tažení (`stepCampaigns`)
// – bod → doručit schránku → záměry → dopočet s načítáním map a vsí (`computeWithLoads`) → uložit
// → doručit. Restart workeru pokračuje z bodu se stejným výsledkem; návrat do vsi (`away-ends`)
// i upozornění se po pádu mezi uložením a doručením doručí z bodu v dalším kole. Útok a boj skupin
// (groups.md – Rozhodnutí plánu 4, 7, 11; plán 2026-12-06-groups – Úloha A3): svět dopočtu dá
// skupiny jiných výprav na mapách, kam se takt ptá (`partiesOnCell` z jejich bodů), a rody ve válce
// s rodem výpravy (`enemyHouses`); záměry z boje cílovým výpravám a válka prvním útokem jdou
// schránkou bodu (`deliverFightOutbox`). Válka skupinu z mapy nevrací – skupina smí na mapu rodu ve
// válce (groups.md, bod 8). Starší kontrolní bod (jedna skupina) převede `upgradeJourney`. Výprava
// místní mřížky rodu (`localGrid` – lov odříznutého nováčka; hunting.md – Lov odříznutého nováčka)
// čte jen mapu domovské vsi (`journeyCells`), cizí skupiny ani válku nevidí a znalost rodu se z ní
// nezapisuje – její políčko není políčkem světa. Hloučky ve světě platí hlídkám na cestě (`patrolStep`) – svět dopočtu
// jim dá hlídky map z registru (`patrolsOn` – Úloha 11). Ves reaguje a Stráž za války (plán
// 2026-12-06-groups – Úloha A5): rody ve válce čte kolo i výpravě s hlouček mimo domovskou mapu (vsi
// rodů ve válce, které ji spatří, se ozvou – `foreign-army`, rod vsi z portu varování `alarmOwners`)
// a výpravě s hlídkou (Stráž sama zaútočí); upozornění `party-attacked` dostane jméno hlavy rodu
// útočníka (`houses`) před uložením bodu. Po každém uložení bodu kolo srovná registr
// hlídek (`syncJourney` – plán 2026-12-05-patrols, Úloha 2): hlídka, která se pohnula nebo skončila,
// z registru hned zmizí. Změní-li se tím úplné uzavření domovské vsi hlídkami, kolo to zapíše do
// její schránky (`patrol-closure` – Úloha 6, patrols.md – Rozhodnutí plánu 10).
// Jídlo po cestě (groups.md – bod 22; Úloha B1b): výpravě, jejíž lidé nesou jídlo, kolo dá rody,
// v jejichž vsích si ho doplní – vlastní, pány a vazaly po stromu s živou dohodou (`foodHouses` z
// `vassalages.activeOf`); rod vsi na mapě je z portu varování (`alarmOwners`).

export interface StepJourneysDeps {
  journeys: JourneyRepository;
  /**
   * Svět karavan kupců – cíl Útoku karavana a kořist (plán 2026-12-06-groups – Úloha B14;
   * `caravanPresencesOn`). Chybí – skupiny karavany nevidí (útok na ni skončí).
   */
  caravanWorld?: Pick<CaravanPresenceDeps, 'caravans' | 'worldSeed'>;
  campaignLock: CampaignLock;
  cells: JourneyCells;
  /** Vsi výjezdu – s pamětí workeru se celý stav načte jen u vsí, jejichž otisk se změnil. */
  villages: Pick<
    VillageRepository,
    'find' | 'stampsOfVillages' | 'archivedOf' | 'inbox' | 'listBySettlement'
  >;
  /**
   * Sídla hráče (`listActive`) – vsi rodu pro mince Obchodu skupiny (`houseVillages`, groups.md –
   * Obchod skupiny ve vsi, bod 3); čte se jen výpravě se záměrem Obchod. Bez něj rod zná jen
   * domovskou ves skupiny.
   */
  settlements?: Pick<SettlementRepository, 'listActive'>;
  notices: Pick<NoticeRepository, 'post'>;
  /** Znalost rodu – co muži viděli, se z bodu schránkou sloučí do úložiště. */
  knowledge: Pick<KnowledgeRepository, 'merge'>;
  /**
   * Registr hlídek – body stojících hlídek výjezdu po každém uložení bodu; body vsi (`ofVillage`)
   * pro úplné uzavření domovské vsi; hlídky map, kudy jdou hloučky (`onCells` – svět dopočtu,
   * Úloha 11).
   */
  patrols: Pick<PatrolRepository, 'syncJourney' | 'ofVillage' | 'onCells'>;
  /** Zprávy rodu o mapách – znalost z výjezdu je i zpráva `travel` (plán 2026-12-04 – Úloha 6). */
  worldReports?: TravelReportDeps['worldReports'];
  worldDirectory?: TravelReportDeps['worldDirectory'];
  world: WorldClock;
  /**
   * Války rodu výpravy (`activeOf`) – fakta kroku `enemyHouses` (po vyhraném boji další skupina rodu
   * ve válce v dohledu – groups.md, Rozhodnutí plánu 7); čte se jednou za kolo. Bez něj žádné.
   */
  wars?: Pick<WarRepository, 'activeOf'>;
  /**
   * Vazalství rodu výpravy (`activeOf`) – fakt kroku `foodHouses` (jídlo ve vsích pána a vazalů
   * s živou dohodou – groups.md, bod 22); čte se jednou za kolo a jen výpravě, jejíž lidé nesou
   * jídlo. Bez něj jídlo jen doma.
   */
  vassalages?: Pick<VassalageRepository, 'activeOf'>;
  /**
   * Doručení záměrů z boje jiným výpravám a války prvním útokem (`deliverFightOutbox`); bez něj se
   * ze schránky zahodí.
   */
  fightDelivery?: FightDeliveryDeps;
  /**
   * Svolání, které nesl posel (plán 2026-12-06-groups – Úloha B9; `summonsArrived`): událost
   * `summons` ze schránky bodu otevře dialog vazalovi (nebo ho zavře, posla-li chytili); do schránky
   * vsi nejde. Bez něj se zahodí.
   */
  summons?: SummonsArrivalDeps;
  /**
   * Rod vsi na mapě skupiny (`CampaignWorld.alarmOf` – `foreign-army` za války; groups.md, bod 9).
   * Bez něj se vsi neozývají.
   */
  alarmOwners?: AlarmOwnerPort;
  /**
   * Vlastník a jméno vsi pro upozornění „Vesničan spatřil cizí vojsko …!“ (`army-warned` –
   * varování vsi před skupinou, Úloha B5 plánu 2026-12-06-groups). Bez něj se varuje bez upozornění.
   */
  watchers?: VillageWatchers;
  /**
   * Přítomnost hráčů u hry – odpověď varované vsi s vojvodou doma (`answerJourneyPresence`, Úloha B5);
   * bez něj odpověď „hráč u hry nebyl“ (rozhodne správce).
   */
  presence?: Pick<PresenceRepository, 'lastSeen'>;
  /**
   * Rody – jméno hlavy rodu útočníka v upozornění `party-attacked` (`byId`); bez něj upozornění bez
   * jména. Schránka výjezdu (`deliverOutbox` bez vůdce) `activeOf` nečte – tvar sdílí s tažením.
   */
  houses?: Pick<HouseRepository, 'byId' | 'activeOf'>;
  /**
   * Paměť workeru napříč koly – vlastní instance (`newCampaignMemory<JourneyState>()`), ne paměť
   * tažení: konec kola zapomene, co mezi aktivními výjezdy není. Jen zrychlení – výsledek je tentýž.
   */
  memory?: CampaignMemory<JourneyState>;
  /**
   * Ohlášení průchodu (war.md – Pohyb: Platnost ohlášení) – skončená výprava ukončí ta, která na ni
   * byla navázaná (`voidOfJourney`). Bez něj ohlášení platí do války.
   */
  passages?: Pick<PassageRepository, 'voidOfJourney'>;
}

/** Jak dopadl jeden výjezd v kole – tvar `CampaignResult` (id a výsledek kola). */
export interface JourneyResult {
  journeyId: string;
  outcome: CampaignOutcome;
  error?: unknown;
}

/**
 * Jedno kolo smyčky výjezdů: všechny aktivní výjezdy (běžící, nebo s nedoručenými událostmi) do
 * taktu `tickOfMs(nowMs)`. Chyba jednoho výjezdu ostatní nezastaví (`failed` ve výsledku).
 */
export async function stepJourneys(
  deps: StepJourneysDeps,
  input: { nowMs: number },
): Promise<JourneyResult[]> {
  const toTick = tickOfMs(input.nowMs, deps.world);
  const results: JourneyResult[] = [];
  const active = await deps.journeys.active();
  for (const journeyId of active) {
    try {
      const held = await deps.campaignLock.tryRun(journeyId, () =>
        stepOne(deps, journeyId, toTick, input.nowMs),
      );
      results.push({ journeyId, outcome: held.ran ? held.value : 'busy' });
    } catch (error) {
      results.push({ journeyId, outcome: 'failed', error });
    }
  }
  if (deps.memory) forgetEnded(deps.memory, active);
  return results;
}

/**
 * Skončená výprava: ohlášení průchodu navázaná na ni přestanou platit (idempotentně – i u výpravy,
 * která skončila v dřívějším kole a čeká jen na doručení schránky).
 */
async function endPassages(
  deps: StepJourneysDeps,
  journeyId: string,
  state: JourneyState,
  nowMs: number,
): Promise<void> {
  if (journeyFinished(state)) await deps.passages?.voidOfJourney(journeyId, new Date(nowMs));
}

async function stepOne(
  deps: StepJourneysDeps,
  journeyId: string,
  toTick: number,
  nowMs: number,
): Promise<CampaignOutcome> {
  const checkpoint = await deps.journeys.checkpoint(journeyId);
  if (!checkpoint) return 'idle';
  const from = upgradeJourney(checkpoint.state);
  // pád mezi uložením bodu a doručením – události bodu se doručí teď (`ref` podruhé zahozen)
  if (checkpoint.outbox) {
    await deliverAll(deps, checkpoint.outbox, from);
    await deps.journeys.clearOutbox(journeyId, from.tick);
  }
  if (journeyFinished(from)) {
    await endPassages(deps, journeyId, from, nowMs);
    return 'idle';
  }
  if (toTick <= from.tick) return 'idle';

  const intents = await deps.journeys.intentsAfter(journeyId, from.tick);
  // paměť workeru: pokračovat od posledního spočteného stavu (bez událostí – jinak by se uložil)
  const states = deps.memory?.states;
  const start = roundStart(states?.get(journeyId), checkpoint, intents, toTick);
  states?.delete(journeyId);
  // výprava místní mřížky rodu: jen mapa domovské vsi, bez války a bez znalosti rodu
  const local = from.localGrid === true;
  const cells = journeyCells(deps.cells, from);
  // body hlídek jen z posledního kroku dopočtu (stav, který se uloží)
  const last: { patrols: JourneyPatrolSpot[] | null } = { patrols: null };
  // hlídky map (`patrolsOn`) jen ve světě – políčko místní mřížky není políčkem registru
  const loading: LoadingDeps = { ...deps, cells };
  if (local) delete loading.patrols;
  else {
    loading.parties = (cell) => partiesOnCell(deps, cell, journeyId);
    // stáda bez pasáka jiných výprav – nárok, kdo u nich stojí (Úloha 14); mapy stojících hloučků
    // předem, jinak by první takt kola čekal a počítal se dvakrát
    loading.herds = (cell) => herdsOnCell(deps, cell, journeyId);
    // karavany kupců na mapách (přepadení – plán 2026-12-06-groups, Úloha B14) v okamžiku kroku
    const caravanWorld = deps.caravanWorld;
    if (caravanWorld) {
      const nowMs = msOfTick(toTick, deps.world);
      loading.caravans = (cell) =>
        caravanPresencesOn(
          { ...caravanWorld, world: deps.world, journeys: deps.journeys },
          cell,
          nowMs,
          journeyId,
        );
    }
    // stopy přepadení karavan (news.md – Přepadení karavany, bod 2; plán zpráv – Úloha 7) – jednou
    // za kolo, jen výprava se zprávami
    const raids = caravanWorld?.caravans.raids;
    if (raids && upgradeJourney(start).tidings !== undefined) {
      let traces: Promise<CaravanRaidTrace[]> | null = null;
      loading.raidTraces = async (cell) => {
        traces ??= raids.call(caravanWorld.caravans, from.day - TIDINGS.raidDays);
        return (await traces).filter((t) => sameCell(t.cell, cell));
      };
    }
    // starší bod (bez skupin) převede `upgradeJourney` – stav z paměti workeru je už nový
    const current = upgradeJourney(start);
    loading.herdCells = herdClaimCells(current);
    if (needsWars(current, intents)) loading.enemyHouses = await enemiesOf(deps, from.houseId);
    if (needsTrade(intents) && deps.settlements) {
      loading.houseVillages = await houseVillagesOf(deps, from.playerId);
    }
    if (deps.vassalages && carriesFood(current)) {
      loading.foodHouses = await foodHousesOf(deps.vassalages, from.houseId);
    }
  }
  // `toTick` – vlastníci vsí (`alarmOf`, cizí vojsko u vsi) se berou z paměti workeru
  const step = await computeWithLoads(
    loading,
    start,
    (state, world) => {
      const next = stepJourney(state, toTick, intents, world);
      last.patrols = next.patrols;
      return next;
    },
    { toTick },
  );
  if (step.state.tick === from.tick) return 'waiting';

  const gists = local ? new Map() : await gistsOfKnown(deps, step.knowledge ?? []);
  const knowledge = local
    ? []
    : (step.knowledge ?? []).map((k) => ({
        houseId: step.state.houseId,
        ...k,
        day: dayOfTick(step.state.tick, deps.world),
        ...gistOf(gists, k.cell),
      }));
  const journeyCommands = step.journeyCommands ?? [];
  const attacks = step.attacks ?? [];
  const adoptions = step.adoptions ?? [];
  const notices = await namedNotices(deps, step.notices);
  const outbox: CampaignOutbox | null =
    step.villageEvents.length > 0 ||
    notices.length > 0 ||
    knowledge.length > 0 ||
    journeyCommands.length > 0 ||
    attacks.length > 0 ||
    adoptions.length > 0
      ? {
          villageEvents: step.villageEvents,
          notices,
          ...(knowledge.length > 0 ? { knowledge } : {}),
          ...(journeyCommands.length > 0 ? { journeyCommands } : {}),
          ...(attacks.length > 0 ? { attacks } : {}),
          ...(adoptions.length > 0 ? { adoptions } : {}),
        }
      : null;
  // výjezd čeká na ves (bariéra Ú6.7) – bod se uloží hned, ať mez vsi povyroste (jako u tažení)
  const due =
    outbox !== null ||
    journeyFinished(step.state) ||
    (step.waiting?.villageIds.length ?? 0) > 0 ||
    playerSeesChange(from, step.state, intents) ||
    step.state.tick - from.tick >= CHECKPOINT_TICKS;
  if (!due) {
    states?.set(journeyId, {
      checkpoint: checkpoint.version,
      intents: memoIntentsKey(intents, step.state.tick),
      state: step.state,
    });
    // varovaná ves se ptá na přítomnost hráče (Úloha B5) – záměr za spočteným stavem paměť nezneplatní
    await answerJourneyPresence(deps, { journeyId, state: step.state, intents });
    return step.waiting ? 'waiting' : 'computed';
  }

  const saved = await deps.journeys.saveCheckpoint(journeyId, {
    fromTick: from.tick,
    // konec výpravy vidí všechny záměry – i posla a svolané muže za koncem (`strandedIntents`)
    seenIntents: journeyFinished(step.state)
      ? intents.length
      : intents.filter((i) => i.tick <= step.state.tick).length,
    state: step.state,
    outbox,
  });
  if (saved === 'stale') return 'stale';
  await endPassages(deps, journeyId, step.state, nowMs);
  // registr hlídek podle uloženého stavu (i prázdný – hlídka odešla, výjezd skončil); null = body
  // nezjištěné (chybí mapa nebo ves u hlídky) – registr zůstane do dalšího uložení. Chyba registru
  // = `failed`; nedoručená schránka bodu se doručí v dalším kole.
  if (last.patrols !== null) await syncPatrols(deps, from, step.state, last.patrols);
  if (outbox) {
    await deliverAll(deps, outbox, step.state);
    await deps.journeys.clearOutbox(journeyId, step.state.tick);
  }
  await answerJourneyPresence(deps, { journeyId, state: step.state, intents });
  return 'saved';
}

/**
 * Schránka bodu: události do vsí, upozornění a znalost (`deliverOutbox`), svolání, které donesl
 * posel (`summonsArrived`), pak záměry z boje a válka prvním útokem rodem výpravy
 * (`deliverFightOutbox`) v den boje. Svolání se dnem za dnem bodu nesl posel, který nevyšel –
 * výprava skončila dřív (`strandedIntents`): donese ho pošta v ten den (`summonsByPost`).
 */
async function deliverAll(
  deps: StepJourneysDeps,
  outbox: CampaignOutbox,
  state: JourneyState,
): Promise<void> {
  const byPost = (kind: string): boolean => kind === 'summons' || kind === 'help';
  const toVillages = outbox.villageEvents.filter((e) => !byPost(e.body.kind));
  await deliverOutbox(
    deps,
    toVillages.length === outbox.villageEvents.length
      ? outbox
      : { ...outbox, villageEvents: toVillages },
  );
  for (const event of outbox.villageEvents) {
    const body = event.body;
    if ((body.kind !== 'summons' && body.kind !== 'help') || !deps.summons) continue;
    const late = event.day > state.day;
    if (body.kind === 'help') {
      const { vassalageId, key } = body;
      if (late) await helpByPost(deps.summons, { vassalageId, key, arrivesDay: event.day });
      else
        await helpArrived(deps.summons, {
          vassalageId,
          key,
          day: event.day,
          caught: body.caught === true,
        });
      continue;
    }
    if (late) {
      const { vassalageId, key } = body;
      await summonsByPost(deps.summons, { vassalageId, key, arrivesDay: event.day });
      continue;
    }
    await summonsArrived(deps.summons, {
      vassalageId: body.vassalageId,
      key: body.key,
      day: event.day,
      caught: body.caught === true,
    });
  }
  if (deps.fightDelivery) {
    const nowMs = msOfTick(state.tick, deps.world);
    await deliverFightOutbox(deps.fightDelivery, outbox, state.houseId, nowMs);
  }
}

/**
 * Potřebuje kolo rody ve válce (`enemyHouses`)? Výprava s bojem nebo útokem, nebo se záměrem Útok
 * v kole (další cíl po vyhraném boji), s hlídkou (Stráž za války útočí sama – groups.md, bod 20),
 * nebo s hloučkem mimo domovskou mapu (ves rodu ve válce ji může spatřit – bod 9). Výprava, která
 * stojí doma, války nečte (kolo každou sekundu u každé výpravy).
 */
function needsWars(s: JourneyState, intents: readonly JourneyIntent[]): boolean {
  if ((s.fights?.length ?? 0) > 0) return true;
  if (s.parties.some((p) => p.attack !== undefined || p.patrol !== undefined)) return true;
  if (s.groups.some((g) => g.cell.x !== s.home.cell.x || g.cell.y !== s.home.cell.y)) return true;
  return intents.some((i) => commandOf(i.body).kind === 'attack');
}

/**
 * Upozornění `party-attacked` dostanou jméno hlavy rodu útočníka (`houseName` – jako opověď války);
 * rod se čte jednou za kolo. Bez `houses`, bez rodu nebo už se jménem beze změny.
 */
async function namedNotices(
  deps: Pick<StepJourneysDeps, 'houses' | 'villages'>,
  notices: readonly CampaignNotice[],
): Promise<CampaignNotice[]> {
  const names = new Map<string, string | null>();
  const out: CampaignNotice[] = [];
  for (const n of notices) {
    const houseId = n.payload.houseId;
    if (n.kind !== 'party-attacked' || typeof houseId !== 'string' || !deps.houses) {
      out.push(n);
      continue;
    }
    if (!names.has(houseId)) {
      const house = await deps.houses.byId(houseId);
      names.set(houseId, house ? await houseName(deps, house) : null);
    }
    const name = names.get(houseId) ?? null;
    out.push(name === null ? n : { ...n, payload: { ...n.payload, name } });
  }
  return out;
}

/** Je mezi záměry kola Obchod skupiny? Jen pak kolo čte vsi rodu (mince – bod 3). */
function needsTrade(intents: readonly JourneyIntent[]): boolean {
  return intents.some((i) => commandOf(i.body).kind === 'trade');
}

/**
 * Vsi hráče výpravy (aktivní sídla, jedna ves na sídlo) – každá ves je klíčem k celému rodu, aby
 * Obchod skupiny našel mince podle domovské vsi hloučku (`memberHomeId`).
 */
async function houseVillagesOf(
  deps: Pick<StepJourneysDeps, 'settlements' | 'villages'>,
  playerId: string,
): Promise<ReadonlyMap<string, readonly string[]>> {
  const ids: string[] = [];
  for (const settlement of (await deps.settlements?.listActive(playerId)) ?? []) {
    for (const v of await deps.villages.listBySettlement(settlement.id)) ids.push(v.id);
  }
  return new Map(ids.map((id) => [id, ids]));
}

/** Nese někdo z výpravy jídlo na cestu (`foodKg`)? Jen pak kolo čte rody pro doplnění. */
function carriesFood(s: JourneyState): boolean {
  return s.members.some((m) => m.status === 'active' && m.foodKg !== undefined);
}

/**
 * Rody, v jejichž vsích si skupiny výpravy rodu `houseId` doplní jídlo (groups.md – bod 22): vlastní
 * rod, všichni páni nahoru po stromu (pán pána…) a všichni vazalové dolů (vazal vazala…) – po živých
 * vazalstvích (Martin 11. 12. 2026: „Pán mého pána je i můj pán. Vazalství je strom.“).
 */
async function foodHousesOf(
  vassalages: Pick<VassalageRepository, 'activeOf'>,
  houseId: string,
): Promise<ReadonlySet<string>> {
  const houses = new Set([houseId]);
  for (const dir of ['up', 'down'] as const) {
    const seen = new Set([houseId]);
    let frontier = [houseId];
    while (frontier.length > 0) {
      const next: string[] = [];
      for (const h of frontier) {
        for (const v of await vassalages.activeOf(h)) {
          const other = dir === 'up' ? v.lordHouseId : v.vassalHouseId;
          if ((dir === 'up' ? v.vassalHouseId : v.lordHouseId) !== h || seen.has(other)) continue;
          seen.add(other);
          houses.add(other);
          next.push(other);
        }
      }
      frontier = next;
    }
  }
  return houses;
}

/** Rody ve válce s rodem `houseId` v okamžiku kola (bez portu válek žádné). */
async function enemiesOf(
  deps: Pick<StepJourneysDeps, 'wars'>,
  houseId: string,
): Promise<ReadonlySet<string>> {
  const wars = (await deps.wars?.activeOf(houseId)) ?? [];
  return new Set(wars.map((w) => (w.houses[0] === houseId ? w.houses[1] : w.houses[0])));
}

/**
 * Srovná registr hlídek s body uloženého stavu `state` (`syncJourney`) a změnu úplného uzavření
 * domovské vsi (`villageClosure` jejích bodů na její mapě před srovnáním a po něm, i s hlídkami
 * jiných výprav vsi) zapíše do její schránky (`patrol-closure`, `ref` s taktem bodu). Ptá se jen
 * výprava, jejíž skupina v bodě `from` nebo `state` úplně uzavírá (`fullClosure`) – jinak se uzavření
 * jejím uložením změnit nemůže. Zápis jde před srovnání: pád mezi nimi zápis v dalším uložení
 * zopakuje (stejný stav ves nezmění), po srovnání by se změna ztratila. Zaniklé vsi se nepíše.
 */
async function syncPatrols(
  deps: Pick<StepJourneysDeps, 'patrols' | 'villages' | 'world'>,
  from: JourneyState,
  state: JourneyState,
  spots: readonly JourneyPatrolSpot[],
): Promise<void> {
  const points = patrolPoints(state, spots);
  if (closes(from) || closes(state)) {
    const { villageId, cell } = state.home;
    const before = await deps.patrols.ofVillage(villageId);
    const was = villageClosure(before, cell);
    const now = villageClosure(
      [...before.filter((p) => p.journeyId !== state.id), ...points],
      cell,
    );
    const [exists] = was === now ? [] : await deps.villages.stampsOfVillages([villageId]);
    if (exists) {
      await deps.villages.inbox.post({
        villageId,
        day: dayOfTick(state.tick, deps.world),
        ref: `patrol-closure:${villageId}:${state.tick}`,
        body: { kind: 'patrol-closure', closed: now !== null, by: now ?? was ?? 'lord' },
      });
    }
  }
  await deps.patrols.syncJourney(state.id, points);
}

/** Úplně uzavírá některá skupina výpravy (`fullClosure`; výprava místní mřížky nikdy)? */
function closes(s: JourneyState): boolean {
  return !s.localGrid && s.parties.some((p) => p.patrol !== undefined && fullClosure(p.patrol));
}

/**
 * Změnilo se od uloženého bodu, co hráč vidí (poloha, cíl nebo dojetí hloučku, fáze výpravy
 * i skupin, lov – `huntSeesChange`), nebo se v kole uplatnil jeho záměr? Hloučky a skupiny se
 * porovnávají podle id. Web čte pohled z kontrolního bodu – jedoucí hlouček i utíkající zvíře se
 * proto ukládají každé kolo (≈ 1 s), ať lidé na klik reagují do vteřiny; stojící zůstávají na
 * `CHECKPOINT_TICKS`.
 */
export function playerSeesChange(
  from: JourneyState,
  to: JourneyState,
  intents: readonly JourneyIntent[],
): boolean {
  if (from.phase !== to.phase || from.groups.length !== to.groups.length) return true;
  if (from.parties.length !== to.parties.length) return true;
  if (intents.some((i) => i.tick <= to.tick)) return true;
  if (huntSeesChange(from.hunt, to.hunt)) return true;
  const parties = new Map(from.parties.map((p) => [p.id, p]));
  if (
    to.parties.some((p) => {
      const was = parties.get(p.id);
      return (
        was?.phase !== p.phase ||
        was.arrivedTick !== p.arrivedTick ||
        was.hunting !== p.hunting ||
        JSON.stringify(was.horseWork) !== JSON.stringify(p.horseWork)
      );
    })
  ) {
    return true;
  }
  // kůň pod jezdcem (nasedl, sesedl, vede ho) – scéna ukazuje jezdce a koně
  if (from.members.length !== to.members.length) return true;
  if (
    to.members.some((m, i) => {
      const was = from.members[i]!;
      return was.mounted !== m.mounted || was.horse !== m.horse || was.group !== m.group;
    })
  ) {
    return true;
  }
  const groups = new Map(from.groups.map((g) => [g.id, g]));
  return to.groups.some((g) => {
    const was = groups.get(g.id);
    if (!was || was.party !== g.party) return true;
    return (
      was.cell.x !== g.cell.x ||
      was.cell.y !== g.cell.y ||
      was.pos.x !== g.pos.x ||
      was.pos.z !== g.pos.z ||
      was.arrived !== g.arrived ||
      was.goal?.cell.x !== g.goal?.cell.x ||
      was.goal?.cell.y !== g.goal?.cell.y ||
      was.goal?.pos.x !== g.goal?.pos.x ||
      was.goal?.pos.z !== g.goal?.pos.z
    );
  });
}

/**
 * Změnil se lov tak, že to hráč vidí (plán 2026-11-22-hunting – Úloha 9)? Lov začal nebo zmizel,
 * poloha, stav a rány zvířete, konec souboje, odnos (`beaters.end`), stav a rány útočníků. Cesta
 * honců je funkce taktu (`beatersAt`) – kvůli ní se bod neukládá.
 */
function huntSeesChange(from: JourneyHunt | undefined, to: JourneyHunt | undefined): boolean {
  if (from === undefined || to === undefined) return from !== to;
  if (from.id !== to.id) return true;
  const [a, b] = [from.fight, to.fight];
  if (a.outcome !== b.outcome || a.hunters.length !== b.hunters.length) return true;
  const [qa, qb] = [a.quarry, b.quarry];
  if (qa.state !== qb.state || qa.hits !== qb.hits) return true;
  if (qa.pos.x !== qb.pos.x || qa.pos.z !== qb.pos.z) return true;
  if (JSON.stringify(from.beaters.end) !== JSON.stringify(to.beaters.end)) return true;
  return b.hunters.some((h, i) => {
    const was = a.hunters[i]!;
    return (
      was.personId !== h.personId ||
      was.state !== h.state ||
      was.hits !== h.hits ||
      was.left !== h.left
    );
  });
}

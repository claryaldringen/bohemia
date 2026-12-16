// Worker: samostatný proces, který průběžně dopočítává svět (vsi hráčů), i když nikdo není online.
// Composition root jako web – spojí adaptéry s use-casem `advanceWorldStep`; žádná herní logika.
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  createAlarmOwners,
  createCampaignLock,
  createDatabase,
  createLockPool,
  createPresenceRepository,
  createStewardGuardVillages,
  createTimeOffsetRepository,
  createTrailExitSource,
  createVillageRepository,
} from '@bohemia/db';
import {
  advanceWorldStep,
  journeyCaravanHolds,
  newCampaignMemory,
  cellsInNeed,
  loadVillage,
  reinforcementOrigins,
  runWorldTasks,
  settlementLandscape,
  type ChristianityMemory,
  type JourneyState,
  type VillageRecord,
  stepJourneys,
  villageWatchers,
} from '@bohemia/game';
import {
  WORKER_LOCK_POOL_SIZE,
  acceptanceDeps,
  cachedLandscapes,
  checkWorldIdentity,
  computePause,
  createCampaignCells,
  createCaravanLandscapes,
  createGameDeps,
  createPlayerLocks,
  currentWorld,
  fightDeliveryDeps,
  landscapeDiskFrom,
  worldDayOf,
} from '@bohemia/server';
import { readConfig, redactedUrl } from './config';
import { createLogger } from './log';
import { runJourneyLoop, type JourneyLoopDeps } from './journey-loop';
import { abortableSleep, runLoop, type LoopDeps } from './loop';
import { signalHandler } from './signals';

/** Spojení v poolu zámků výprav – smyčka výprav počítá výpravy po jedné. */
const CAMPAIGN_LOCK_POOL_SIZE = 2;

/** Svět a databáze musí být stejné jako ve webu – proměnné z prostředí mají přednost. */
function loadWebEnv(): void {
  const file = fileURLToPath(new URL('../../web/.env.local', import.meta.url));
  if (existsSync(file)) process.loadEnvFile(file);
}

async function main(): Promise<void> {
  loadWebEnv();
  const config = readConfig(process.env);
  const log = createLogger(config.logLevel);

  const db = createDatabase(config.databaseUrl);
  // restart Postgresu zahodí nečinná spojení – worker se nesmí shodit, pool se připojí znovu
  db.$client.on('error', (error: Error) => {
    log.warn(`spojení s databází spadlo, zkusí se znovu: ${error.message}`);
  });
  // první ostrý start zapíše identitu světa, každý další ji porovná s prostředím a při rozdílu
  // worker nepustí (docs/code/world.md – Identita světa); chybu vypíše a proces ukončí `main().catch`
  await checkWorldIdentity(db, process.env, (message) => log.warn(message));
  const { locks, close: closeLocks } = createPlayerLocks(config.databaseUrl, WORKER_LOCK_POOL_SIZE);
  // krajiny sídel: LRU v paměti (počet a MB) a pod ní trvalá mezipaměť na disku
  // (docs/code/worker.md – Mezipaměť krajin na disku); nedostupný disk worker neshodí
  const landscapeDisk = landscapeDiskFrom(config.landscapeDisk, (message) => log.warn(message));
  const gameDeps = createGameDeps(db, {
    landscapes: cachedLandscapes(config.landscapes, undefined, {
      maxBytes: config.landscapeMb * 1024 * 1024,
      disk: landscapeDisk,
    }),
    pause: computePause(),
    locks,
  });
  const stepDeps = { ...gameDeps, now: () => performance.now() };

  // jídlo domény: dopočet vsi do dneška (uloží ji) a pokusy dárců, které nevyšly (1× za herní den)
  const domainFoodAttempts = new Map<string, number>();
  const loadDomainVillage = async (
    villageId: string,
    today: number,
  ): Promise<VillageRecord | null> => {
    const village = await gameDeps.villages.find(villageId);
    const settlement = village ? await gameDeps.settlements.find(village.settlementId) : null;
    if (!village || !settlement) return null;
    return loadVillage(
      { villages: gameDeps.villages, pause: gameDeps.pause },
      { villageId, today, landscape: settlementLandscape(settlement, gameDeps.landscapes) },
    );
  };

  // los křesťanství padá 1. 1. – po rodech rok jejich dne, za který už úloha proběhla (christianity.md – Objev)
  const christianityMemory: ChristianityMemory = { houseYears: new Map(), npcYear: null };
  // herní den okamžiku (tribut z míru, kola jednání)
  const dayOfAt = (at: Date): number => {
    const day = worldDayOf(at.getTime(), currentWorld());
    return day.ok ? day.day : 0;
  };
  // posun času hráčů: co patří hráči (ves, dialog, lhůta), jde v úlohách světa v jeho dni (accounts.md)
  const offsets = createTimeOffsetRepository(db);
  const worldShipments = {
    shipments: gameDeps.shipments,
    worldSeed: gameDeps.worldSeed,
    // fakta map cesty – dny zásilek a lidí tempem výprav (travel.md – Pravidla 1)
    caravans: gameDeps.caravans,
    // hlídky na cestě zásilky (patrols.md – Rozhodnutí plánu 7)
    patrols: gameDeps.patrols,
    landscapes: gameDeps.landscapes,
    // nohy zásilek a lidí do registru cest (docs/code/world.md – Registr cest)
    travel: gameDeps.travel,
    villages: gameDeps.villages,
    settlements: gameDeps.settlements,
    locks,
    now: () => new Date(),
  };
  // správce za nepřítomného hráče (absence.md): Odvody a Svolání po lhůtě, vsi dopočítá do dneška
  const stewards = {
    levies: {
      dialogs: gameDeps.dialogs,
      vassalages: gameDeps.vassalages,
      houses: gameDeps.houses,
      notices: gameDeps.notices,
      villages: gameDeps.villages,
      loans: gameDeps.loans,
      shipments: worldShipments,
      prepareVillage: loadDomainVillage,
      offsets,
    },
    summons: {
      dialogs: gameDeps.dialogs,
      vassalages: gameDeps.vassalages,
      houses: gameDeps.houses,
      wars: gameDeps.wars,
      notices: gameDeps.notices,
      villages: gameDeps.villages,
      settlements: gameDeps.settlements,
      shipments: worldShipments,
      stewardships: gameDeps.stewardships,
      prepareVillage: loadDomainVillage,
      offsets,
      // svolání nese posel (docs/code/war.md – Svolání)
      messengers: gameDeps.messengers,
    },
  };

  // doručení konce boje: válka útokem, slib míru a posli vazalům napadeného (svolání jako správce)
  const fightDelivery = (): ReturnType<typeof fightDeliveryDeps> => ({
    ...fightDeliveryDeps(gameDeps),
    help: stewards.summons,
  });

  // účinky přijatých jednání po pádu webu (audit A2): závislosti skládá `acceptanceDeps` stejně
  // jako přijetí ve webu; schránku, která vyčerpala pokusy, zapíše do logu
  const acceptances = { ...acceptanceDeps(gameDeps), log: (message: string) => log.warn(message) };

  // svět dálkových karavan kupců (docs/code/village-trade.md – Karavany kupců – svět): brody přes
  // potok si pamatuje mezi koly – krajina mapy se kvůli nim zjišťuje jednou; mýto vybírají hlídky
  // z registru (docs/code/village-trade.md – Mýto); zastávky zapíší rodům vsí vyprávění kupců
  // (docs/code/world.md – Popis světa, Vyprávění kupců)
  const caravans = {
    caravans: gameDeps.caravans,
    inbox: gameDeps.villages.inbox,
    patrols: gameDeps.patrols,
    worldSeed: gameDeps.worldSeed,
    cellLandscape: createCaravanLandscapes({
      settlements: gameDeps.settlements,
      landscapes: gameDeps.landscapes,
      worldSeed: gameDeps.worldSeed,
    }),
    streamFords: new Map<string, boolean>(),
    worldReports: gameDeps.worldReports,
    worldDirectory: gameDeps.worldDirectory,
    // karavana v boji skupiny stojí, přepadená zmizí (docs/code/journey.md – Přepadení karavany)
    holds: () => journeyCaravanHolds(gameDeps.journeys),
  };

  // hlídky správce při moru (docs/code/village-steward.md – Hlídky při moru): výprava držitele vsi
  // jako z webu – mapy políček s osami pokračování stezek sousedních vsí, souhrny vsí se správcem
  const stewardGuardDeps = {
    settlements: gameDeps.settlements,
    villages: gameDeps.villages,
    journeys: gameDeps.journeys,
    houses: gameDeps.houses,
    cells: createCampaignCells({
      settlements: gameDeps.settlements,
      villages: gameDeps.villages,
      landscapes: gameDeps.landscapes,
      worldSeed: gameDeps.worldSeed,
      trailExits: createTrailExitSource(db),
    }),
    seeds: gameDeps.seeds,
    // hranice světa pro rozkaz přejít – za hory nikdo nedojde (docs/code/journey.md – Rozkazy)
    worldSeed: gameDeps.worldSeed,
    newId: randomUUID,
    wars: gameDeps.wars,
    guardVillages: createStewardGuardVillages(db),
    locks,
  };

  const loop: LoopDeps = {
    world: currentWorld,
    worldDay: (nowMs, world) => {
      const day = worldDayOf(nowMs, world);
      return day.ok ? day.day : null;
    },
    step: (input) => advanceWorldStep(stepDeps, input),
    worldTasks: (input) =>
      runWorldTasks(
        {
          invites: gameDeps.invites,
          activity: gameDeps.activity,
          credits: gameDeps.successionCredits,
          notices: gameDeps.notices,
          houses: gameDeps.houses,
          villages: gameDeps.villages,
          offsets,
          wars: {
            wars: gameDeps.wars,
            houses: gameDeps.houses,
            villages: gameDeps.villages,
            notices: gameDeps.notices,
          },
          summons: { dialogs: gameDeps.dialogs, wars: gameDeps.wars },
          // zděděný slib míru rodu pod NPC (docs/code/vassalage.md – Rod pod NPC)
          pledges: {
            houses: gameDeps.houses,
            vassalages: gameDeps.vassalages,
            notices: gameDeps.notices,
            villages: gameDeps.villages,
            dialogs: gameDeps.dialogs,
            stewardships: gameDeps.stewardships,
            wars: gameDeps.wars,
            passages: gameDeps.passages,
            guards: gameDeps,
          },
          newcomers: {
            houses: gameDeps.houses,
            negotiations: gameDeps.negotiations,
            villages: gameDeps.villages,
            worldDirectory: gameDeps.worldDirectory,
            worldSeed: gameDeps.worldSeed,
            locks,
          },
          levies: {
            dialogs: gameDeps.dialogs,
            vassalages: gameDeps.vassalages,
            houses: gameDeps.houses,
            notices: gameDeps.notices,
            villages: gameDeps.villages,
            loans: gameDeps.loans,
            tributes: {
              peaceTributes: () => gameDeps.negotiations.peaceTributes(),
              dayOf: dayOfAt,
            },
            offsets,
          },
          stewards,
          negotiationExpiry: {
            negotiations: gameDeps.negotiations,
            houses: gameDeps.houses,
            villages: gameDeps.villages,
            dayOf: dayOfAt,
            offsets,
          },
          shipments: { ...worldShipments, offsets },
          // lidé z výsledků trhu pro zaniklé vsi zpět k hostiteli (markets.md – Rozhodnutí plánu 3)
          villageMail: { villages: gameDeps.villages, settlements: gameDeps.settlements },
          // návrat uprchlíků za správce a NPC rody, obnova návratu po pádu (war.md – Varování)
          refugees: {
            refugees: gameDeps.refugees,
            settlements: gameDeps.settlements,
            villages: gameDeps.villages,
            houses: gameDeps.houses,
            stewardships: gameDeps.stewardships,
            journeys: gameDeps.journeys,
            locks,
            landscapes: gameDeps.landscapes,
            world: currentWorld(),
            pause: gameDeps.pause,
            offsets,
          },
          domainFood: {
            settlements: gameDeps.settlements,
            villages: gameDeps.villages,
            loadVillage: loadDomainVillage,
            shipments: {
              shipments: gameDeps.shipments,
              worldSeed: gameDeps.worldSeed,
              patrols: gameDeps.patrols,
              landscapes: gameDeps.landscapes,
              travel: gameDeps.travel,
              caravans: gameDeps.caravans,
              villages: gameDeps.villages,
              settlements: gameDeps.settlements,
              locks,
              now: () => new Date(),
            },
            rounds: gameDeps.domainFood,
            attempts: domainFoodAttempts,
            log: (message) => log.warn(message),
            offsets,
          },
          christianity: {
            houses: gameDeps.houses,
            vassalages: gameDeps.vassalages,
            notices: gameDeps.notices,
            settlements: gameDeps.settlements,
            villages: gameDeps.villages,
            stewardships: gameDeps.stewardships,
            worldSeed: gameDeps.worldSeed,
            dayOf: dayOfAt,
            offsets,
            done: christianityMemory,
          },
          acceptances,
          caravans,
          // úklid registru cest – nohy skončené před včerejškem (docs/code/world.md – Registr cest)
          travel: gameDeps.travel,
          stewardGuards: { ...stewardGuardDeps, world: currentWorld() },
        },
        input,
      ),
    now: () => Date.now(),
    sleep: abortableSleep,
    log,
  };

  // výpravy: vlastní zámek (dva workery – výpravu počítá jen jeden) a vsi bez paměti dávky
  const campaignLockPool = createLockPool(config.databaseUrl, CAMPAIGN_LOCK_POOL_SIZE);
  const campaignVillages = createVillageRepository(db, gameDeps.worldSeed);
  // odkud do vsi míří svolaní a Ochrana od pána (docs/code/vassalage.md – Svolání)
  const reinforcementDeps = {
    dialogs: gameDeps.dialogs,
    vassalages: gameDeps.vassalages,
    houses: gameDeps.houses,
    villages: gameDeps.villages,
    settlements: gameDeps.settlements,
    stewardships: gameDeps.stewardships,
    journeys: gameDeps.journeys,
  };
  const campaignDeps = {
    campaignLock: createCampaignLock(campaignLockPool),
    cells: createCampaignCells({
      settlements: gameDeps.settlements,
      villages: campaignVillages,
      landscapes: gameDeps.landscapes,
      worldSeed: gameDeps.worldSeed,
      // vstupy zemských stezek sousedních vsí ze souhrnů (trade.md – Pokračování na sousední mapě)
      trailExits: createTrailExitSource(db),
      // strop paměti prázdných map; mapa, která vypadla, se načte z disku
      maxCapacity: config.campaignMaps,
      disk: landscapeDisk,
    }),
    // upozornění „Cizí vojsko u …“ a neškodná vojska pána a vazalů (war.md – Obránci)
    watchers: villageWatchers({
      villages: campaignVillages,
      settlements: gameDeps.settlements,
      houses: gameDeps.houses,
      vassalages: gameDeps.vassalages,
    }),
    // kdo za varovanou ves rozhoduje, kandidáti hradišť a doména hradiště (war.md – Varování) a odkud
    // ves čeká posily – hodnota mostu (docs/code/journey.md – Varování vsí před skupinou)
    alarmOwners: {
      ...createAlarmOwners(db),
      reinforcementsOf: (villageId: string) =>
        reinforcementOrigins(reinforcementDeps, { villageId, today: dayOfAt(new Date()) }),
    },
    // přítomnost hráčů u hry – odpověď varované vsi s vojvodou doma (war.md – Hráč ve vsi a mimo ni)
    presence: createPresenceRepository(db),
  };
  // výjezdy vojvody: zámek, mapy políček a vsi jako tažení, ale vlastní paměť – konec kola zapomene,
  // co mezi jeho id není, sdílená paměť by zahodila záznamy druhé smyčky (docs/code/journey.md)
  const journeyDeps = {
    journeys: gameDeps.journeys,
    campaignLock: campaignDeps.campaignLock,
    cells: campaignDeps.cells,
    villages: campaignVillages,
    notices: gameDeps.notices,
    knowledge: gameDeps.knowledge,
    patrols: gameDeps.patrols,
    worldReports: gameDeps.worldReports,
    worldDirectory: gameDeps.worldDirectory,
    // útok a boj skupin: rody ve válce, záměry z boje cizím výpravám a válka prvním útokem
    // (docs/code/journey.md – Útok a boj skupin)
    wars: gameDeps.wars,
    fightDelivery: fightDelivery(),
    // svolání, které donesl posel, se otevře vazalovi (docs/code/war.md – Svolání)
    summons: stewards.summons,
    // přepadení karavany kupců – karavany na mapách skupin (docs/code/journey.md – Přepadení karavany)
    caravanWorld: { caravans: gameDeps.caravans, worldSeed: gameDeps.worldSeed },
    // ves reaguje na skupinu za války (rod vsi – `foreign-army`) a jméno rodu útočníka v upozornění
    // napadené skupině (docs/code/journey.md – Útok a boj skupin, Ves reaguje)
    alarmOwners: campaignDeps.alarmOwners,
    // varování vsi před skupinou – upozornění majiteli a přítomnost hráče u hry
    // (docs/code/war.md – Varování před skupinou výpravy)
    watchers: campaignDeps.watchers,
    presence: campaignDeps.presence,
    houses: gameDeps.houses,
    // jídlo po cestě ve vsích pána a vazalů s dohodou (docs/code/journey.md – Jídlo skupiny)
    vassalages: gameDeps.vassalages,
    // mince rodu pro Obchod skupiny – vsi hráče (docs/code/journey.md – Obchod skupiny ve vsi)
    settlements: gameDeps.settlements,
    // skončená výprava ukončí ohlášení průchodu svého rodu (docs/code/war.md – Průchod)
    passages: gameDeps.passages,
    memory: newCampaignMemory<JourneyState>(),
  };
  let campaignCapped = false;
  const journeyLoop: JourneyLoopDeps = {
    journeys: (input) => {
      // mezipaměť prázdných map pojme všechny mapy, které výpravy čtou (docs/code/worker.md – Výkon)
      // – krajina mapy se skupinou se mezi koly negeneruje znovu; nad stropem (`WORKER_CAMPAIGN_MAPS`)
      // se mapy střídají – jednou za překročení varování
      const needed = cellsInNeed(journeyDeps.memory);
      const capped = campaignDeps.cells.reserve(needed) < needed;
      if (capped && !campaignCapped) {
        log.warn(
          `výpravy stojí na ${needed} mapách, v paměti nejvýš ${config.campaignMaps} ` +
            '(WORKER_CAMPAIGN_MAPS) – mapy se mezi koly načítají znovu',
        );
      }
      campaignCapped = capped;
      return stepJourneys({ ...journeyDeps, world: currentWorld() }, input);
    },
    now: () => Date.now(),
    sleep: abortableSleep,
    log,
  };

  const stop = new AbortController();
  const onSignal = signalHandler({
    now: () => Date.now(),
    log,
    stop: () => stop.abort(),
    exitNow: () => process.exit(1),
  });
  process.on('SIGINT', () => onSignal('SIGINT'));
  process.on('SIGTERM', () => onSignal('SIGTERM'));

  const world = currentWorld();
  const today = worldDayOf(Date.now(), world);
  log.info(
    `start – databáze ${redactedUrl(config.databaseUrl)}, ` +
      `svět ${today.ok ? `den ${today.day}` : today.state.status}, ` +
      `dávka ${config.stepDays} dní, ${config.limit} hráčů na kolo, ` +
      `krajiny ${config.landscapes} / ${config.landscapeMb} MB v paměti, ` +
      (landscapeDisk
        ? `na disku ${landscapeDisk.dir} (nejvýš ${config.landscapeDisk.maxBytes / 1048576} MB)`
        : 'bez mezipaměti na disku'),
  );

  try {
    await Promise.all([
      runLoop(loop, config, stop.signal),
      runJourneyLoop(journeyLoop, config, stop.signal),
    ]);
  } finally {
    await closeLocks();
    await campaignLockPool.end();
    await db.$client.end();
    log.info('worker skončil');
  }
}

main().catch((error: unknown) => {
  console.error(`[worker] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});

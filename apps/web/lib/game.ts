import 'server-only';
import {
  createAccountLanguages,
  createAccountProviders,
  createActivityRepository,
  createPresenceRepository,
  createHouseRepository,
  createInviteRepository,
  createNoticeRepository,
  createVassalageRepository,
  createSettlementRepository,
  createStewardshipRepository,
  createTimeOffsetRepository,
  createVillageRepository,
  notifyChange,
  type DbChange,
} from '@bohemia/db';
import {
  LANDSCAPE_CACHE_MB,
  LANDSCAPE_CACHE_SIZE,
  lazyServerLandscapes,
  cachedVillages,
  computePause,
  createGameDeps,
  currentWorld,
  playerTodayOf,
  worldDayOf,
  worldSeed,
  type GameDeps,
} from '@bohemia/server';
import {
  chooseLanguage,
  currentStewardViewStamp,
  currentVillageViewStamp,
  dynastyForVillage,
  enterGame,
  findPlayerVillage,
  firstPlayerVillage,
  lockOwnerOf as lockOwnerOfVillage,
  pragueDateOf,
  PRESENCE_NOTE_MS,
  recordActiveDay,
  requireRight,
  restartGame,
  settlementLandscape,
  skipTime,
  type ChooseLanguageResult,
  type DynastyView,
  type EnterGameResult,
  type Landscape,
  type PlayerVillage,
  type Settlement,
  type TimeOffsetRepository,
  type TimeSkip,
  type VillageAccess,
  type VillageRecord,
  type RightsDeps,
  type VillageRight,
  villageAccess,
} from '@bohemia/game';
import { getDatabase, getPlayerLock } from './db';
import { exclusivePlayers, exclusivePlayerShared } from './exclusive';
import { formatWorldState } from './game-date';
import { clearSkipProgress, reportSkipProgress } from './skip-progress';

// krajiny sídel: LRU v paměti (počet a MB) a trvalá mezipaměť na disku sdílená s workerem
// (docs/code/worker.md – Mezipaměť krajin na disku)
const landscapes = lazyServerLandscapes(
  LANDSCAPE_CACHE_SIZE,
  LANDSCAPE_CACHE_MB * 1024 * 1024,
  process.env,
  (message) => console.warn(`[web] ${message}`),
);

/**
 * Composition root: use-case vstupu do hry s Drizzle repozitářem, kryptografickými seedy
 * a mezipamětí krajin (každá akce vsi i celý dotaz na ves potřebuje krajinu sídla).
 */
export function enterGameForPlayer(playerId: string): Promise<EnterGameResult> {
  const db = getDatabase();
  const accounts = createAccountLanguages(db);
  return enterGame(
    {
      settlements: createSettlementRepository(db),
      houses: createHouseRepository(db),
      invitation: {
        invites: createInviteRepository(db),
        vassalages: createVassalageRepository(db),
        notices: createNoticeRepository(db),
        villages: createVillageRepository(db, worldSeed()),
        gameDay: () => {
          const day = worldDayOf(Date.now(), currentWorld());
          return day.ok ? day.day : 0;
        },
      },
      accountLanguage: (id) => accounts.languageOf(id),
      now: () => new Date(),
      worldSeed: worldSeed(),
      landscapes,
    },
    playerId,
  );
}

/** Volba jazyka skupiny (Google účty při prvním vstupu); chyba česky pro hráče. */
export function chooseLanguageForPlayer(
  playerId: string,
  language: unknown,
): Promise<ChooseLanguageResult> {
  const db = getDatabase();
  return chooseLanguage(
    {
      accounts: createAccountLanguages(db),
      houses: createHouseRepository(db),
      settlements: createSettlementRepository(db),
      villages: createVillageRepository(db, worldSeed()),
    },
    { playerId, language },
  );
}

/**
 * Nabídnout hráči volbu jazyka v úvodu hry: účet přes Google (registrace jazyk nevolila) a ještě
 * nezaložená ves (newcomers.md – Jazyková skupina).
 */
export async function languageChoiceForPlayer(
  playerId: string,
  founded: boolean,
): Promise<boolean> {
  if (founded) return false;
  return createAccountProviders(getDatabase()).hasProvider(playerId, 'google');
}

/** Krajina sídla (mapy) z mezipaměti serveru. */
export function landscapeOfSettlement(settlement: Settlement): Landscape {
  return settlementLandscape(settlement, landscapes);
}

/** Hráči, kterým tento proces dnes (datum v Europe/Prague) už aktivní den zapsal. */
const activeToday = new Map<string, string>();

/** Okamžik (ms), kdy tento proces naposled zapsal přítomnost hráče. */
const presenceNoted = new Map<string, number>();

/**
 * Hráč je právě u hry (war.md – Hráč ve vsi a mimo ni): zapíše `player_presence.seen_at`, nejvýš
 * jednou za `PRESENCE_NOTE_MS` a proces. Volá ho `notePlayerActive` (akce, tep spojení událostí
 * ze serveru, pohled na varování).
 */
export async function notePlayerPresent(playerId: string, now: Date = new Date()): Promise<void> {
  const last = presenceNoted.get(playerId);
  if (last !== undefined && now.getTime() - last < PRESENCE_NOTE_MS) return;
  presenceNoted.set(playerId, now.getTime());
  try {
    await createPresenceRepository(getDatabase()).note(playerId, now);
  } catch (error) {
    // zápis se nepovedl – příští volání to zkusí znovu
    presenceNoted.delete(playerId);
    throw error;
  }
}

/**
 * Aktivní den hráče (datum v Europe/Prague) – podle nich se pozvaný počítá jako „začal hrát“
 * a worker uspí vsi hráče, který nehraje déle než 3 dny (absence.md – Zátěž serveru). Zapisuje se
 * při vstupu do hry i při každé akci a dotazu na ves (hráč s otevřenou hrou), do databáze nejvýš
 * jednou za den a proces.
 */
export async function notePlayerActive(playerId: string): Promise<void> {
  const now = new Date();
  await notePlayerPresent(playerId, now);
  const today = pragueDateOf(now);
  if (activeToday.get(playerId) === today) return;
  await recordActiveDay({ activity: createActivityRepository(getDatabase()) }, playerId, now);
  activeToday.set(playerId, today);
}

/** Hra, jak ji hráč uvidí: sídlo (mapa) s krajinou a vybraná ves (null = zakládá ves). */
export interface GameEntry {
  settlement: Settlement;
  landscape: Landscape;
  villageId: string | null;
}

/**
 * Kam hráč vstoupí do hry (stránka /game): vybraná ves `preferredVillageId` (zapamatovaná
 * v cookie), když patří hráči; jinak jeho první ves (sídelní sídlo první – `firstPlayerVillage`);
 * bez vsí sídelní sídlo k založení vsi (hráči bez sídla ho `enterGame` založí).
 */
export async function gameEntryForPlayer(
  playerId: string,
  preferredVillageId: string | null,
): Promise<GameEntry> {
  const seat = await enterGameForPlayer(playerId);
  await notePlayerActive(playerId);
  const deps = playerVillagesDeps();
  const preferred =
    preferredVillageId === null
      ? null
      : ((await findPlayerVillage(deps, { playerId, villageId: preferredVillageId })) ??
        // ves cizího držitele, kterou hráč spravuje (vassalage.md – Hráč jako správce cizí vsi)
        (await stewardedVillage(playerId, preferredVillageId)));
  const chosen = preferred ?? (await firstPlayerVillage(deps, playerId));
  if (chosen === null) return { ...seat, villageId: null };
  return {
    settlement: chosen.settlement,
    landscape:
      chosen.settlement.id === seat.settlement.id
        ? seat.landscape
        : landscapeOfSettlement(chosen.settlement),
    villageId: chosen.village.id,
  };
}

function playerVillagesDeps(): Parameters<typeof findPlayerVillage>[0] {
  const db = getDatabase();
  return {
    settlements: createSettlementRepository(db),
    villages: cachedVillages(createVillageRepository(db, worldSeed())),
  };
}

/**
 * Ves `villageId`, když patří hráči (její sídlo je mezi jeho aktivními sídly), nebo ji spravuje
 * (živá správa jeho rodu); jinak null – i pro odvolaného správce, nic se neprozradí.
 */
export async function playerVillage(
  playerId: string,
  villageId: string,
): Promise<PlayerVillage | null> {
  return (
    (await findPlayerVillage(playerVillagesDeps(), { playerId, villageId })) ??
    (await stewardedVillage(playerId, villageId))
  );
}

/** Ves cizího držitele, kterou hráč spravuje (živá správa jeho rodu); jinak null. */
export async function stewardedVillage(
  playerId: string,
  villageId: string,
): Promise<PlayerVillage | null> {
  const access = await villageAccessForPlayer(playerId, villageId, 0);
  return access && access.found.settlement.ownerId !== playerId ? access.found : null;
}

/**
 * Hráč, jehož zámek platí pro akci hráče `actorId` ve vsi `villageId` (use-case `lockOwnerOf`):
 * u vlastní vsi on sám, u spravované cizí vsi její držitel.
 */
export function lockOwnerOf(actorId: string, villageId: string): Promise<string> {
  return lockOwnerOfVillage(
    {
      ...playerVillagesDeps(),
      houses: createHouseRepository(getDatabase()),
      stewardships: stewardships(),
    },
    { playerId: actorId, villageId },
  );
}

/**
 * Hráči, jejichž zámky platí pro akci hráče `actorId` ve vsi `villageId`: držitel vsi (`lockOwnerOf`)
 * a vlastník druhé vsi na téže mapě, je-li (dvojice vsí – zámek není reentrantní, proto se berou
 * oba hned na začátku). Ves bez druhé vsi: jen držitel jako dnes, bez dalšího dotazu – vlastní ves
 * se čte jednou (`findPlayerVillage`, tentýž dotaz jako dřív v `lockOwnerOf`) a druhá ves se hledá
 * jen u vsi se `state.mapShare`. Dvojice, která vznikne mezi čtením a zámkem, se ošetří kontrolou
 * verzí obou vsí v `saveMap` (nový pokus, nic se neztratí).
 */
export async function lockOwnersOf(actorId: string, villageId: string): Promise<string[]> {
  const own = await findPlayerVillage(playerVillagesDeps(), { playerId: actorId, villageId });
  const holderId = own ? actorId : await lockOwnerOf(actorId, villageId);
  const record = own?.village ?? (await playerVillagesDeps().villages.find(villageId));
  const partner =
    record?.state.mapShare === undefined ? null : await mapPartnerOwnerOf(record.settlementId);
  return partner === null || partner === holderId ? [holderId] : [holderId, partner];
}

/** Držitel druhé vsi na mapě sídla `settlementId`; null = jediná ves na mapě (nebo bez portu). */
async function mapPartnerOwnerOf(settlementId: string): Promise<string | null> {
  const { villages } = playerVillagesDeps();
  if (!villages.mapPartnerOwnersOf) return null;
  return (await villages.mapPartnerOwnersOf([settlementId])).get(settlementId) ?? null;
}

/**
 * Zámky pro operaci nad všemi vsemi hráče (skok v čase, začít znovu): hráč a držitelé druhých vsí
 * na mapách jeho sídel – jeden dotaz po sídlech hráče. Bez dvojic jen hráč sám.
 */
export async function lockOwnersOfPlayer(playerId: string): Promise<string[]> {
  const deps = playerVillagesDeps();
  if (!deps.villages.mapPartnerOwnersOf) return [playerId];
  const sites = await deps.settlements.listActive(playerId);
  const partners = await deps.villages.mapPartnerOwnersOf(sites.map((x) => x.id));
  return [...new Set([playerId, ...partners.values()])];
}

/** Správy cizích vsí (repozitář nad databází). */
export function stewardships(): ReturnType<typeof createStewardshipRepository> {
  return createStewardshipRepository(getDatabase());
}

/** Vsi cizích držitelů, které hráč právě spravuje (do přepínače vsí); bez rodu nic. */
export async function stewardedVillagesOf(playerId: string): Promise<VillageRecord[]> {
  const house = await createHouseRepository(getDatabase()).activeOf(playerId);
  if (!house) return [];
  const records: VillageRecord[] = [];
  for (const s of await stewardships().listByStewardHouse(house.id)) {
    if (s.kind !== 'player') continue;
    const record = await playerVillagesDeps().villages.find(s.villageId);
    if (record) records.push(record);
  }
  return records;
}

/**
 * Ves `villageId` hráče, když v ní smí vykonat `right` v den `today` (seniorát a práva –
 * rights.ts); jinak důvod česky.
 */
export function requireVillageRight(
  playerId: string,
  villageId: string,
  right: VillageRight,
  today: number,
): Promise<PlayerVillage | string> {
  return requireRight(villageRightsDeps(), { playerId, villageId, right, today });
}

/** Repozitáře práv hráče ve vsi (`requireRight`, `villageAccess`) – i pro use-casy, které je ověří samy. */
export function villageRightsDeps(): RightsDeps {
  return {
    ...playerVillagesDeps(),
    houses: createHouseRepository(getDatabase()),
    stewardships: stewardships(),
  };
}

/** Práva hráče ve vsi `villageId` a senior rodu (rights.ts); null, když ves hráči nepatří. */
export function villageAccessForPlayer(
  playerId: string,
  villageId: string,
  today: number,
): Promise<VillageAccess | null> {
  return villageAccess(villageRightsDeps(), { playerId, villageId, today });
}

/**
 * Otisk pohledu na ves `villageId` hráče v den `today` bez načtení stavů vsí (levné dotazy na
 * sídla a verze vsí); null, když by dotaz na ves musel některou ves dopočítat (zobrazenou, nebo
 * jinou víc než `WORKER_LAG_DAYS` pozadu) nebo ves hráči nepatří.
 */
export function currentViewStampOfPlayer(
  playerId: string,
  villageId: string,
  today: number,
): Promise<string | null> {
  return currentVillageViewStamp(playerVillagesDeps(), { playerId, villageId, today });
}

/**
 * Otisk pohledu správce na spravovanou cizí ves (`currentStewardViewStamp`); null, když ves
 * správce nespravuje nebo by dotaz musel počítat.
 */
export async function currentStewardViewStampOfPlayer(
  actorId: string,
  villageId: string,
): Promise<string | null> {
  const house = await createHouseRepository(getDatabase()).activeOf(actorId);
  if (!house) return null;
  const stewarded = (await stewardships().listByStewardHouse(house.id))
    .filter((s) => s.kind === 'player')
    .map((s) => s.villageId);
  if (!stewarded.includes(villageId)) return null;
  const holderId = await lockOwnerOf(actorId, villageId);
  if (holderId === actorId) return null;
  const [holderToday, actorToday] = await Promise.all([
    playerToday(holderId),
    playerToday(actorId),
  ]);
  if (!holderToday.ok || !actorToday.ok) return null;
  return currentStewardViewStamp(playerVillagesDeps(), {
    actorId,
    holderId,
    villageId,
    holderToday: holderToday.day,
    actorToday: actorToday.day,
    stewardedVillageIds: stewarded,
  });
}

/** První ves hráče (sídelní sídlo první); bez vsí null. */
export function firstVillageOfPlayer(playerId: string): Promise<PlayerVillage | null> {
  return firstPlayerVillage(playerVillagesDeps(), playerId);
}

function timeOffsets(): TimeOffsetRepository {
  return createTimeOffsetRepository(getDatabase());
}

/** Dnešní herní den hráče s jeho posunem času, nebo chyba pro hráče (svět neběží). */
export type PlayerToday =
  { ok: true; day: number; offsetDays: number } | { ok: false; error: string };

/**
 * Dnešní herní den hráče – den světa + posun času hráče (vývojový režim, jinak 0). Podle něj se
 * dopočítávají vsi hráče a provádějí jeho akce.
 */
export async function playerToday(playerId: string): Promise<PlayerToday> {
  const world = currentWorld();
  const today = await playerTodayOf(timeOffsets(), playerId, Date.now(), world);
  return today.ok ? today : { ok: false, error: `${formatWorldState(today.state, world)}.` };
}

function dynastyDeps(): GameDeps {
  // dlouhý dopočet vsí (přeskok času, restart po dlouhé době) neblokuje ostatní požadavky
  return createGameDeps(getDatabase(), {
    landscapes,
    pause: computePause(),
    locks: getPlayerLock(),
  });
}

/**
 * Vsi hráče pro pohled nebo akci na ves `villageId` (přepínač vsí) a jestli mu vymřely všechny –
 * konec hry. Ves `villageId` se dopočte do dneška `today`, ostatní vsi drží worker – web je
 * dopočte, jen když jsou víc než `WORKER_LAG_DAYS` pozadu (use-case `dynastyForVillage`).
 */
export function dynastyOfPlayer(
  playerId: string,
  today: number,
  villageId: string,
): Promise<DynastyView> {
  // dotazy se stejným dnem a vsí sdílejí jeden dopočet; uvnitř fronty zámek hráče v DB
  // (exclusive.ts)
  return dynastyLockOwners(playerId, villageId).then((owners) =>
    owners.length === 1
      ? exclusivePlayerShared(getPlayerLock(), playerId, `${today}:${villageId}`, () =>
          dynastyOfPlayerLocked(playerId, today, villageId),
        )
      : // dvojice vsí na mapě: zámky obou pánů (bez sdílení volání – dvojice je vzácná)
        exclusivePlayers(getPlayerLock(), owners, () =>
          dynastyOfPlayerLocked(playerId, today, villageId),
        ),
  );
}

/** Zámky pohledu: hráč a držitel druhé vsi na mapě (jen u vsi se `state.mapShare`). */
async function dynastyLockOwners(playerId: string, villageId: string): Promise<string[]> {
  const record = await playerVillagesDeps().villages.find(villageId);
  const partner =
    record?.state.mapShare === undefined ? null : await mapPartnerOwnerOf(record.settlementId);
  return partner === null || partner === playerId ? [playerId] : [playerId, partner];
}

/**
 * Totéž bez zámku – jen pro volající, kteří už zámek hráče drží (frontu v procesu i zámek v DB –
 * `exclusivePlayer` se nevnořuje). Za dopočtem se vybaví odchozí schránky správce dopočtených vsí
 * (steward.md – Kde správce běží) – nové vsi synů se v přepínači objeví hned. Plný dopočet všech
 * vsí (`dynastyStatus` / `advanceDynasty`) zůstává skoku v čase, restartu a ověření konce rodu.
 */
export async function dynastyOfPlayerLocked(
  playerId: string,
  today: number,
  villageId: string,
): Promise<DynastyView> {
  return dynastyForVillage(dynastyDeps(), { playerId, today, villageId });
}

/** Závislosti use-casů nad vsemi hráče (sídla, vsi, mezipaměť krajin, seedy). */
export function gameDeps(): GameDeps {
  return dynastyDeps();
}

/**
 * Začít znovu (use-case `restartGame`): hráč dostane nové sídlo s novou krajinou a zakládá ves od
 * první zemnice. Bez `abandon` jen po konci hry (obrazovka porážky – staré sídlo jde do archivu),
 * s `abandon` i se živou vsí (potvrzení v nabídce hry) – rod převezme NPC (population.md – Rod
 * převezme NPC). Chyba česky pro hráče.
 */
export async function restartGameForPlayer(
  playerId: string,
  options: { abandon: boolean } = { abandon: false },
): Promise<{ ok: true } | { ok: false; error: string }> {
  // sídla hráče mohou sdílet mapu s cizí vsí – zámky obou pánů (kontrola verzí v `saveMap` kryje
  // dvojici, která vznikne mezi čtením a zámkem)
  const owners = await lockOwnersOfPlayer(playerId);
  // den se načte až uvnitř zámku – akce za skokem v čase dostane den po skoku
  return exclusivePlayers(getPlayerLock(), owners, async () => {
    const today = await playerToday(playerId);
    if (!today.ok) return today;
    // hodiny světa – výpravy rodu dostanou Domů (záměr na takt teď + 2)
    const restarted = await restartGame(
      { ...dynastyDeps(), world: currentWorld() },
      {
        playerId,
        today: today.day,
        abandon: options.abandon,
      },
    );
    return restarted.ok ? { ok: true as const } : { ok: false as const, error: restarted.reason };
  });
}

/** Oznámí průběh přeskoku času prohlížeči hráče (server-events.md – Přeskok času). */
const announceSkip = (change: DbChange): Promise<void> => notifyChange(getDatabase(), change);

/**
 * Vývojový režim: přeskočí čas hráče o měsíc, nebo rok (use-case `skipTime` – bez `devMode`
 * odmítne) a dopočítá jeho vsi do nového dneška. Vrátí nový posun času, nebo chybu česky.
 * Průběh dopočtu je mezitím k přečtení přes `skipProgressOf` (po konci zmizí).
 */
export async function skipTimeForPlayer(
  playerId: string,
  devMode: boolean,
  skip: TimeSkip,
): Promise<{ ok: true; offsetDays: number } | { ok: false; error: string }> {
  const clock = currentWorld();
  const world = worldDayOf(Date.now(), clock);
  if (!world.ok) return { ok: false, error: `${formatWorldState(world.state, clock)}.` };
  // průběh se zapisuje a maže uvnitř fronty hráče – druhý přeskok (jiný panel) čeká za prvním
  // a jeho průběh nesmaže
  // dopočet vsí dvojice sahá i na druhou ves – zámky obou pánů
  const owners = await lockOwnersOfPlayer(playerId);
  const result = await exclusivePlayers(getPlayerLock(), owners, async () => {
    try {
      return await skipTime(
        {
          ...dynastyDeps(),
          offsets: timeOffsets(),
          onProgress: (progress) => reportSkipProgress(playerId, progress, announceSkip),
        },
        { playerId, devMode, worldDay: world.day, skip },
      );
    } finally {
      clearSkipProgress(playerId, announceSkip);
    }
  });
  return result.ok
    ? { ok: true, offsetDays: result.offsetDays }
    : { ok: false, error: result.reason };
}

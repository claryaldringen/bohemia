import { obstaclesOf, type Landscape, type ObstacleLayer } from '../domain/landscape';
import {
  advanceMapSteps,
  advanceVillage,
  advanceVillageSteps,
  isVillageAbandoned,
  isVillageAsleep,
  isVillageExtinct,
  isVillageTravelling,
  mapPart,
  migrateVillage,
  withoutBuiltOverGrainPits,
  withoutBuiltOverRuins,
  withMapPart,
  withRoadsV2,
  nextYearEnd,
  villageYearRow,
  type ContagionMap,
  type MerchantStop,
  type VillageEvent,
  type VillageState,
  type VillageYearRow,
} from '../domain/village';
import type { DiscoveryYears } from '../domain/world/discoveries';
import { needsDiscoveries } from '../domain/village/core/discoveries';
import { mapIdsOf, stampNewOnMap } from '../domain/village/core/map-owner';
import { heldDay } from './village-holds';
import { announceHeardRaids } from './raid-notices';
import type {
  Pause,
  VillageMapRecords,
  VillageRecord,
  VillageRepository,
  VillageResult,
} from './villages';

/**
 * Kolikrát se akce zkusí znovu, když ves mezitím uložil jiný požadavek – u dlouhého dopočtu po
 * letech pro každý rok zvlášť (uložený rok pokusy vynuluje).
 */
const MAX_ATTEMPTS = 5;
/** Pokus dvojice vsí uložil dopočítaný rok – dopočet pokračuje dalším kouskem. */
const YEAR_SAVED = 'year-saved';

export const NO_VILLAGE = 'Ves ještě není založená.';

/** Pole selhání převodů (village-core.md – Převody starších vsí) a co se do logu napíše. */
const MIGRATION_FAILURES: readonly (readonly [keyof VillageState, string])[] = [
  ['sowingRotationFailed', 'převod na osevní postup'],
  ['wildlifeFailed', 'převod zvěře'],
  ['horsePenStockFailed', 'převod ohrad koní'],
  ['forestClearingFailed', 'převod klučení lesa'],
];
/** Ves vymřela – žádná akce v ní nejde (population.md – Hlad a vymření). */
export const VILLAGE_EXTINCT = 'Ves vymřela – nikdo v ní nežije.';

/** Změna stavu vsi – nový stav, nebo důvod odmítnutí. */
export type VillageChange = { ok: true; state: VillageState } | { ok: false; reason: string };

/**
 * Ves dopočítaná do dneška (už dopočítanou ani „budoucí“ nevrací zpět). `obstacles` = vrstva
 * překážek krajiny sídla – přestavby podle ní kácí stromy (forest.md); `landscape` = krajina
 * sídla – přestavba polozemnice bez pozemku ji postaví na volném políčku; `inbox` = události
 * schránky vsi z dopočítávaných dnů (`advanceVillage`).
 */
export function advancedToToday(
  state: VillageState,
  today: number,
  obstacles: ObstacleLayer,
  landscape: Landscape | null = null,
  inbox: readonly VillageEvent[] = [],
): VillageState {
  if (state.lastDay >= today) return state;
  if (isVillageAsleep(state)) return asleepStay(state, obstacles, landscape);
  return advanceVillage(state, today, obstacles, landscape, inbox);
}

/**
 * Spící (vymřelá, opuštěná) ves se nesimuluje a jen den by se posunul – nestojí za uložení. Vrací
 * týž objekt, pokud jí převody při dopočtu (`advanceVillage`) nic nezmění; jinak ji převede
 * (bez posunu dne), ať se starší spící ves jednou převede a uloží.
 */
function asleepStay(
  state: VillageState,
  obstacles: ObstacleLayer,
  landscape: Landscape | null,
): VillageState {
  const converted = advanceVillage(state, state.lastDay, obstacles, landscape);
  return JSON.stringify(converted) === JSON.stringify(state) ? state : converted;
}

/**
 * Jako `advancedToToday`, ale s přestávkami (`pause`) mezi dny – dlouhý dopočet (hráč dlouho
 * nehrál, přeskok času) neblokuje server. Stejný výsledek jako bez přestávek.
 */
async function advancedToTodayWithPauses(
  state: VillageState,
  today: number,
  obstacles: ObstacleLayer,
  landscape: Landscape,
  pause: Pause | undefined,
  inbox: readonly VillageEvent[],
): Promise<VillageState> {
  if (!pause || state.lastDay >= today || isVillageAsleep(state)) {
    return advancedToToday(state, today, obstacles, landscape, inbox);
  }
  return driveWithPauses(advanceVillageSteps(state, today, obstacles, landscape, inbox), pause);
}

/** Dokončí kroky dopočtu (`pause` mezi dny a uvnitř dne) a vrátí jejich výsledek. */
async function driveWithPauses<T>(
  steps: Generator<number | void, T, void>,
  pause: Pause,
): Promise<T> {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
    // zastavení uvnitř dne (drahé kroky) nese `undefined`, konec dne jeho index
    const wait = pause(typeof step.value === 'number' ? step.value : undefined);
    if (wait) await wait;
  }
}

/**
 * Dopočet do dneška po kouscích končících na přelomu roku; z každého dokončeného roku řádek
 * deníku vsí (year-log.ts). Výsledek stavu je týž jako bez dělení (determinismus nezávisí na
 * kouscích), řádky jsou idempotentní (unikátní ves a rok). Každý kousek dostane celé `inbox` –
 * použije jen události svých dnů.
 */
async function advancedWithYearLog(
  state: VillageState,
  today: number,
  obstacles: ObstacleLayer,
  landscape: Landscape,
  pause: Pause | undefined,
  inbox: readonly VillageEvent[],
): Promise<{ state: VillageState; rows: VillageYearRow[] }> {
  const rows: VillageYearRow[] = [];
  let current = state;
  while (current.lastDay < today && !isVillageAsleep(current)) {
    const yearEnd = nextYearEnd(current.lastDay);
    const to = Math.min(today, yearEnd);
    const next = await advancedToTodayWithPauses(current, to, obstacles, landscape, pause, inbox);
    if (next.lastDay === yearEnd) rows.push(villageYearRow(next));
    if (next.lastDay <= current.lastDay) return { state: next, rows };
    current = next;
  }
  return { state: current, rows };
}

/** Co se o sídle vsi zjistilo z úložiště – sídlo se mezi pokusy nemění, ptá se jednou. */
interface LoadCache {
  weatherSeed?: number | null;
  merchantStops?: readonly MerchantStop[] | null;
  discoveries?: DiscoveryYears | 'in-world' | null;
  caravanStartDay?: number | null;
  contagion?: ContagionMap | null;
}

/**
 * Převody načtení jedné vsi (village-core.md – Převody starších vsí): dotazy na sídlo (seed počasí,
 * zastávky stezek, novinky, den karavan, nákazy) a `migrateVillage` s převody jen pro načtení.
 */
async function migratedRecord(
  villages: VillageRepository,
  record: VillageRecord,
  day: number,
  obstacles: ObstacleLayer,
  landscape: Landscape,
  cache: LoadCache,
): Promise<VillageState> {
  const villageId = record.id;
  // seed počasí mapy se nemění – stačí se zeptat jednou
  cache.weatherSeed ??= await villages.weatherSeedOf(record.settlementId);
  // zastávky stezek mapy (markets.md – Rozhodnutí plánu 4, bod 5) se nemění a ves si je uloží –
  // ptá se jen ves, která je nemá, a jednou (i neznámé sídlo při dalším pokusu)
  if (
    villages.merchantStopsOf &&
    cache.merchantStops === undefined &&
    record.state.merchantStops === undefined
  ) {
    cache.merchantStops = await villages.merchantStopsOf(record.settlementId);
  }
  // novinky sídla (news.md – Objevy z ciziny) – ptá se jen ves ještě nepřevedená na zprávy, jednou
  if (villages.discoveriesOf && cache.discoveries === undefined && needsDiscoveries(record.state)) {
    cache.discoveries = await villages.discoveriesOf(record.settlementId);
  }
  // den prvního kroku světa karavan (plán mostů – Rozhodnutí plánu 11) – ptá se jen ves se
  // zastávkami stezky, která kupce ještě nemá ze schránky, a jednou za načtení
  if (
    villages.caravanStartDay &&
    cache.caravanStartDay === undefined &&
    record.state.merchantsFromInbox === undefined &&
    (record.state.merchantStops ?? cache.merchantStops)?.length
  ) {
    cache.caravanStartDay = await villages.caravanStartDay();
  }
  // seed nákaz a políčko mapy (plán 2026-12-04-plagues.md – Rozhodnutí plánu, bod 2) – ves se
  // řídí mapou, takže se ptá každé načtení, ale jen jednou (sídlo se mezi pokusy nemění)
  if (villages.contagionOf && cache.contagion === undefined) {
    cache.contagion = await villages.contagionOf(record.settlementId);
  }
  // převody starších vsí (village-core.md – Převody starších vsí) – před dopočtem, ať se s nimi
  // už počítá; dopočet je projde znovu bez převodů jen pro načtení (už nic nezmění)
  const migrated = migrateVillage(record.state, {
    obstacles,
    landscape,
    load: {
      today: day,
      weatherSeed: cache.weatherSeed,
      merchantStops: cache.merchantStops,
      discoveries: cache.discoveries,
      caravanStartDay: cache.caravanStartDay,
      contagion: cache.contagion,
      landscape,
      obstacles,
    },
  });
  // převod selhal při tomto načtení – ves jde dál, chyba se zapíše do logu
  for (const [key, what] of MIGRATION_FAILURES) {
    if (migrated[key] !== undefined && record.state[key] === undefined) {
      console.error(`Ves ${villageId}: ${what} selhal: ${String(migrated[key])}`);
    }
  }
  return migrated;
}

/**
 * Načte ves, dopočítá ji do dneška, provede změnu a uloží s kontrolou verze. Při souběhu
 * (verze nesouhlasí) to zkusí znovu nad čerstvým stavem. Nezměněný stav se neukládá.
 * Starší ves před dopočtem projde převody (`migrateVillage` – seznam `VILLAGE_MIGRATIONS`,
 * village-core.md – Převody starších vsí) i s převody jen pro načtení (den načtení; seed počasí
 * mapy – úložiště bez počasí (null) ji nechá bez něj; zastávky stezek mapy, jen když je ještě
 * nemá; roky novinek mapy, když ves některou ještě nemá – discoveries.md; seed nákaz a políčko
 * mapy – plán 2026-12-04-plagues.md, bod 2), aby se s nimi už počítalo; pak se uloží.
 * Ves se dopočítává s vrstvou překážek a krajinou sídla (přestavby kácí stromy, polozemnice bez
 * pozemku se přestaví na volném políčku). Zbytky jam po zaniklých obydlích pod novou stavbou po
 * změně zmizí (`withoutBuiltOverRuins`), obilné jámy taky – zrno se přendá
 * (`withoutBuiltOverGrainPits`). Starší ves bez příznaku `roads.v2` smaže stará pole cest
 * (`withRoadsV2` – převod po dopočtu, mimo seznam).
 * S `pause` dělá dopočet mezi dny přestávky. Dlouhý dopočet jde po letech s průběžným uložením
 * (village-core.md – Dlouhý dopočet po letech) – konflikt verze zopakuje jen rozpočítaný rok.
 * Před dopočtem si vyžádá události schránky vsi z dopočítávaných dnů (`villages.inbox` –
 * village-core.md, Schránka vsi) a dopočet je použije na začátku jejich dne. Zápis do schránky
 * zvedá verzi vsi, takže událost zapsaná během dopočtu se projeví konfliktem verze při uložení
 * a další pokus ji načte znovu s čerstvým stavem – použije se právě jednou. Ves, u které stojí
 * tažení, se dopočítá nejvýš do meze bariéry (`villages.holds` – village-holds.ts; ves dál už
 * spočítaná počká) a akce `change` dostane ves k tomu dni. Před dopočtem přes den obnovy okolí
 * zapíše do schránky snímek sousedních vsí (`villages.nearby` – nearby.ts) a pokus zopakuje.
 * Přepadení karavany, o kterém ves při dopočtu poprvé uslyšela, zapíše před uložením držiteli do
 * Upozornění (`villages.raidNotices` – raid-notices.ts).
 */
export async function updateVillage(
  villages: VillageRepository,
  villageId: string,
  today: number,
  landscape: Landscape,
  change: (state: VillageState) => VillageChange,
  pause?: Pause,
): Promise<VillageResult> {
  const obstacles = obstaclesOf(landscape);
  const cache: LoadCache = {};
  const caches = new Map<string, LoadCache>();
  // pokusy se počítají po kouscích dopočtu – uložený rok je hotový, konflikt stojí jen další kus
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const record = await villages.find(villageId);
    if (record === null) return { ok: false, reason: NO_VILLAGE };
    // ves se sdílenou mapou se dopočítává a ukládá vždy s druhou vsí (village-core.md – Dopočet ve
    // dvojici – aplikace); null = nový pokus (konflikt verze, zapsaný snímek okolí)
    if (record.state.mapShare !== undefined) {
      const done = await updateMapVillage(
        villages,
        record,
        today,
        landscape,
        obstacles,
        change,
        pause,
        caches,
      );
      if (done === YEAR_SAVED) attempt = -1;
      else if (done !== null) return done;
      continue;
    }
    // bariéra ves × tažení (village-holds.ts): s tažením u vsi nejvýš do jeho meze – při každém
    // pokusu znovu, mez mezitím mohla povyrůst
    const limits = await villages.holds?.limitOf([villageId]);
    const day = heldDay(today, record.state.lastDay, limits?.get(villageId));
    const migrated = await migratedRecord(villages, record, day, obstacles, landscape, cache);
    // dlouhý dopočet po letech (village-core.md – Dlouhý dopočet po letech): tento pokus jen do
    // konce roku, ve kterém ves stojí – dny se počítají stejně jako najednou
    const stop = Math.min(day, nextYearEnd(migrated.lastDay));
    // události schránky z dnů, které se budou dopočítávat (village-core.md – Schránka vsi); po
    // načtení vsi – zápis mezi načtením a uložením zvedne verzi a pokus se zopakuje
    const inbox =
      migrated.lastDay < stop
        ? await villages.inbox.pending(villageId, migrated.lastDay, stop)
        : [];
    // okolí vsi v pevné dny (nearby.ts – markets.md, Rozhodnutí plánu 3, bod 1): chybí-li ve
    // schránce snímek dne obnovy, přes který se bude počítat, zapíše se před dopočtem – zápis zvedl
    // verzi vsi, pokus se zopakuje nad čerstvou schránkou (den snímku nezávisí na kouscích dopočtu)
    if (
      villages.nearby &&
      migrated.lastDay < stop &&
      (await villages.nearby.post(record, migrated.lastDay, stop, inbox))
    ) {
      continue;
    }
    const logged = await advancedWithYearLog(migrated, stop, obstacles, landscape, pause, inbox);
    if (stop < day && logged.state.lastDay === stop) {
      // dopočítaný rok se uloží, jak ho spočítala simulace (převod cest, úklid jam a změna až po
      // posledním kousku – jako najednou); konflikt verze zopakuje jen tento rok
      if (villages.raidNotices) {
        await announceHeardRaids(villages.raidNotices, record, record.state, logged.state);
      }
      const saved = await villages.save(villageId, logged.state, record.version, logged.rows);
      if (saved !== null) attempt = -1;
      continue;
    }
    const advanced = logged.state;
    // starší ves přejde na nový formát cest – stará pole pryč (paths.md – Převod starých vsí)
    const current = withRoadsV2(advanced);
    const changed = change(current);
    if (!changed.ok) return changed;
    // na místo zříceniny jde stavět – stavba zbytek jámy odstraní (ruins.ts); stavba na obilné
    // jámě taky – vesničané zrno přendají (production-chains.md – Obilné jámy)
    const next = withoutBuiltOverGrainPits(
      withoutBuiltOverRuins(changed.state, landscape),
      landscape,
    );
    const untouched =
      changed.state === migrated && migrated === record.state && next === changed.state;
    if (next === record.state || untouched) return { ok: true, village: record };
    // ves poprvé uslyšela o přepadení karavany – trvalé upozornění držiteli (raid-notices.ts);
    // před uložením: pokus po konfliktu verze ho zopakuje a `ref` nic nezdvojí, upozornění se
    // neztratí ani při pádu mezi uložením a zápisem
    if (villages.raidNotices) {
      await announceHeardRaids(villages.raidNotices, record, record.state, next);
    }
    const saved: VillageRecord | null = await villages.save(
      villageId,
      next,
      record.version,
      logged.rows,
    );
    if (saved !== null) return { ok: true, village: saved };
  }
  throw new Error(`Ves ${villageId} se nepodařilo uložit – příliš mnoho souběžných změn.`);
}

/**
 * Dopočet dvojice vsí na jedné mapě po kouscích končících na přelomu roku; z každého dokončeného
 * roku řádek deníku za každou ves. Stav jako bez dělení (`advanceMapSteps` nezávisí na kouscích).
 */
async function advancedPairWithYearLog(
  start: { host: VillageState; guest: VillageState },
  day: number,
  obstacles: ObstacleLayer,
  landscape: Landscape,
  pause: Pause | undefined,
  inboxes: { host: readonly VillageEvent[]; guest: readonly VillageEvent[] },
): Promise<{
  pair: { host: VillageState; guest: VillageState };
  hostRows: VillageYearRow[];
  guestRows: VillageYearRow[];
}> {
  const hostRows: VillageYearRow[] = [];
  const guestRows: VillageYearRow[] = [];
  let pair = start;
  while (pair.host.lastDay < day && !(isVillageAsleep(pair.host) && isVillageAsleep(pair.guest))) {
    const yearEnd = nextYearEnd(pair.host.lastDay);
    const steps = advanceMapSteps(pair, Math.min(day, yearEnd), obstacles, landscape, inboxes);
    const next = pause ? await driveWithPauses(steps, pause) : drain(steps);
    if (next.host.lastDay === yearEnd) {
      hostRows.push(villageYearRow(next.host));
      guestRows.push(villageYearRow(next.guest));
    }
    if (next.host.lastDay <= pair.host.lastDay) return { pair: next, hostRows, guestRows };
    pair = next;
  }
  return { pair, hostRows, guestRows };
}

/** Dokončí kroky bez přestávek. */
function drain<T>(steps: Generator<number | void, T, void>): T {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/**
 * Jeden pokus `updateVillage` pro ves se sdílenou mapou (village-core.md – Dopočet ve dvojici –
 * aplikace): obě vsi se dopočítají společně (`advanceMapSteps`) do dne = nejdřív z dnů obou pánů
 * (`ownerTodayOf`) a z mezí bariéry obou vsí, `change` dostane volající ves, nové věci druhé vsi
 * dostanou značku (`stampNewOnMap`), mapa jde do druhé vsi a obě se zapíšou jednou transakcí
 * (`saveMap`). null = nový pokus (konflikt verze, zapsaný snímek okolí).
 */
async function updateMapVillage(
  villages: VillageRepository,
  record: VillageRecord,
  today: number,
  landscape: Landscape,
  obstacles: ObstacleLayer,
  change: (state: VillageState) => VillageChange,
  pause: Pause | undefined,
  caches: Map<string, LoadCache>,
): Promise<VillageResult | typeof YEAR_SAVED | null> {
  const map: VillageMapRecords | null = await villages.findMap(record.id);
  if (map === null) {
    throw new Error(`Ves ${record.id} sdílí mapu, ale druhá ves na ní chybí.`);
  }
  const callerIsHost = map.host.id === record.id;
  const own = callerIsHost ? map.host : map.guest;
  const other = callerIsHost ? map.guest : map.host;
  // den dvojice: dřívější z dnů obou pánů a mez bariéry obou vsí (při každém pokusu znovu)
  const ownerToday = (await villages.ownerTodayOf?.(other.settlementId)) ?? today;
  const base = Math.min(today, ownerToday);
  const limits = await villages.holds?.limitOf([map.host.id, map.guest.id]);
  const day = Math.min(
    heldDay(base, map.host.state.lastDay, limits?.get(map.host.id)),
    heldDay(base, map.guest.state.lastDay, limits?.get(map.guest.id)),
  );
  const migrate = (rec: VillageRecord): Promise<VillageState> => {
    let cache = caches.get(rec.id);
    if (cache === undefined) caches.set(rec.id, (cache = {}));
    return migratedRecord(villages, rec, day, obstacles, landscape, cache);
  };
  const migrated = { host: await migrate(map.host), guest: await migrate(map.guest) };
  // dlouhý dopočet po letech jako u jedné vsi – tento pokus jen do konce roku hostitele
  const stop = Math.min(day, nextYearEnd(migrated.host.lastDay));
  const advancing = migrated.host.lastDay < stop;
  const inboxes = advancing
    ? {
        host: await villages.inbox.pending(map.host.id, migrated.host.lastDay, stop),
        guest: await villages.inbox.pending(map.guest.id, migrated.guest.lastDay, stop),
      }
    : { host: [], guest: [] };
  if (villages.nearby && advancing) {
    // snímky okolí obou vsí; zápis zvedl verzi, pokus se zopakuje
    const postedHost = await villages.nearby.post(
      map.host,
      migrated.host.lastDay,
      stop,
      inboxes.host,
    );
    const postedGuest = await villages.nearby.post(
      map.guest,
      migrated.guest.lastDay,
      stop,
      inboxes.guest,
    );
    if (postedHost || postedGuest) return null;
  }
  const logged = await advancedPairWithYearLog(
    migrated,
    stop,
    obstacles,
    landscape,
    pause,
    inboxes,
  );
  if (stop < day && logged.pair.host.lastDay === stop) {
    // dopočítaný rok obou vsí se uloží, jak ho spočítala simulace (změna až po posledním kousku)
    if (villages.raidNotices) {
      await announceHeardRaids(villages.raidNotices, map.host, map.host.state, logged.pair.host);
      await announceHeardRaids(villages.raidNotices, map.guest, map.guest.state, logged.pair.guest);
    }
    const saved = await villages.saveMap(
      {
        id: map.host.id,
        state: logged.pair.host,
        expectedVersion: map.host.version,
        yearRows: logged.hostRows,
      },
      {
        id: map.guest.id,
        state: logged.pair.guest,
        expectedVersion: map.guest.version,
        yearRows: logged.guestRows,
      },
    );
    return saved === null ? null : YEAR_SAVED;
  }
  const current = {
    host: withRoadsV2(logged.pair.host),
    guest: withRoadsV2(logged.pair.guest),
  };
  const target = callerIsHost ? current.host : current.guest;
  const before = mapIdsOf(target);
  const changed = change(target);
  if (!changed.ok) return changed;
  // věci, které akce ve druhé vsi založila, dostanou její značku (Rozhodnutí plánu, bod 5)
  stampNewOnMap(changed.state, before);
  const cleaned = (state: VillageState): VillageState =>
    withoutBuiltOverGrainPits(withoutBuiltOverRuins(state, landscape), landscape);
  const nextTarget = cleaned(changed.state);
  const touched =
    current.host !== map.host.state ||
    current.guest !== map.guest.state ||
    changed.state !== target ||
    nextTarget !== changed.state;
  if (!touched) return { ok: true, village: own };
  const nextOther = cleaned(
    withMapPart(callerIsHost ? current.guest : current.host, mapPart(nextTarget)),
  );
  const next = callerIsHost
    ? { host: nextTarget, guest: nextOther }
    : { host: nextOther, guest: nextTarget };
  // přepadení karavany, o kterém ves poprvé uslyšela, ohlásí držiteli (raid-notices.ts)
  if (villages.raidNotices) {
    await announceHeardRaids(villages.raidNotices, map.host, map.host.state, next.host);
    await announceHeardRaids(villages.raidNotices, map.guest, map.guest.state, next.guest);
  }
  const saved = await villages.saveMap(
    {
      id: map.host.id,
      state: next.host,
      expectedVersion: map.host.version,
      yearRows: logged.hostRows,
    },
    {
      id: map.guest.id,
      state: next.guest,
      expectedVersion: map.guest.version,
      yearRows: logged.guestRows,
    },
  );
  if (saved === null) return null;
  return { ok: true, village: callerIsHost ? saved.host : saved.guest };
}

/** Ves je opuštěná – odešli z ní všichni (migration.md). */
export const VILLAGE_ABANDONED = 'Ves je opuštěná – nikdo v ní nežije.';
/** Lidé jsou na cestě na novou mapu – ves ještě nestojí (migration.md – fáze 4). */
export const VILLAGE_TRAVELLING = 'Lidé jsou ještě na cestě – ves zatím nestojí.';

/**
 * Jako `updateVillage`, ale jen pro žijící ves – akce hráče ve vymřelé vsi (dopočítané do dneška)
 * odmítne s `VILLAGE_EXTINCT`.
 */
export function updateLivingVillage(
  villages: VillageRepository,
  villageId: string,
  today: number,
  landscape: Landscape,
  change: (state: VillageState) => VillageChange,
): Promise<VillageResult> {
  return updateVillage(villages, villageId, today, landscape, (state) => {
    if (isVillageExtinct(state)) return { ok: false, reason: VILLAGE_EXTINCT };
    if (isVillageAbandoned(state)) return { ok: false, reason: VILLAGE_ABANDONED };
    if (isVillageTravelling(state)) return { ok: false, reason: VILLAGE_TRAVELLING };
    return change(state);
  });
}

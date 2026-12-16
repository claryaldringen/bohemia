import type {
  ComputeProgress,
  ExpeditionView,
  ExpeditionVisitor,
  WarSceneView,
} from '@bohemia/game';

// Protokol událostí ze serveru (docs/code/server-events.md; plán 2026-11-15 – Rozhodnutí 3): jedno
// spojení SSE na panel, adresa nese rozsah (zobrazená ves).
// Čistý modul – sdílí ho server (`/api/events`) i prohlížeč.

/**
 * Id buildu v `sync` (`BOHEMIA_BUILD_ID` z next.config.ts, při buildu vložené do kódu serveru
 * i prohlížeče); jiné id = v prohlížeči běží kód starého nasazení – stránka se šetrně načte znovu
 * (`lib/build-reload.ts`). Ve vývoji a v testech „dev“.
 */
export const SERVER_BUILD_ID: string = process.env.BOHEMIA_BUILD_ID ?? 'dev';

/** Adresa spojení událostí. */
export const EVENTS_PATH = '/api/events';

/** Rozsah, o který si prohlížeč říká – server ho ověří (cizí ves 403). */
export interface EventScope {
  villageId: string | null;
}

/** Události SSE a jejich náklad (Rozhodnutí 3) – signál (prohlížeč si dočte), nebo rovnou stav. */
export interface ServerEvents {
  /** Po připojení a po obnově LISTEN – prohlížeč dočte vše, co ukazuje. */
  sync: { build: string };
  /**
   * Ves `villageId` má verzi `version` (`getVillageView` s `known` / `pieces`). Změna sídla hráče
   * (nový nebo starý vlastník, archiv) nese null – dočíst vždy.
   */
  village: { villageId: string | null; version: number | null };
  /** Hráči přibylo upozornění (`getVillageView` s `withNotices`). */
  notices: Record<string, never>;
  /** Varování zobrazené vsi se změnilo (`getAlarmView`). */
  alarm: { villageId: string };
  /** Pohledy na výpravy hráče – stav rovnou (jako `GET /api/journey`). */
  journeys: { views: ExpeditionView[] };
  /** Skupiny výprav na mapě zobrazené vsi – stav rovnou (`GET /api/journey?visitors=`). */
  visitors: { villageId: string; visitors: ExpeditionVisitor[] };
  /** Válka ve scéně – `key` z `warKeyOfSettlement`; null = nic k vidění. */
  war: { key: string; war: WarSceneView | null };
  /** Průběh přeskoku času (vývojový režim); null = žádný neběží. */
  skip: { progress: ComputeProgress | null };
  /**
   * Spojení vyhodil novější panel téhož hráče (nad `MAX_CONNECTIONS_PER_PLAYER`) a hned ho zavře –
   * prohlížeč se znovu nepřipojí sám (vyhodil by další panel a tak dokola), přejde na pojistku.
   */
  evicted: Record<string, never>;
}

export type ServerEventName = keyof ServerEvents;

/** Id je UUID z databáze (jako `parseVillageId`) – jiný řetězec do dotazu vůbec nepustíme. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Adresa spojení pro rozsah – bez vsi holá adresa. */
export function eventsUrl(scope: EventScope): string {
  if (scope.villageId === null) return EVENTS_PATH;
  return `${EVENTS_PATH}?village=${encodeURIComponent(scope.villageId)}`;
}

/** Jediná hodnota parametru: chybí = undefined, víc hodnot nebo vadná = null. */
function single(params: URLSearchParams, name: string): string | null | undefined {
  const values = params.getAll(name);
  if (values.length === 0) return undefined;
  return values.length === 1 ? (values[0] ?? null) : null;
}

/** Id (UUID, malými písmeny jako z databáze); chybí = undefined, vadné = null. */
function idOf(params: URLSearchParams, name: string): string | null | undefined {
  const value = single(params, name);
  if (value === undefined || value === null) return value;
  return UUID.test(value) ? value.toLowerCase() : null;
}

/**
 * Rozsah z dotazu `?village=<id>`; id jen UUID. Cokoli jiného (i dvojí hodnota) = null – route
 * odpoví 400. Jiné parametry nevadí.
 */
export function parseEventScope(params: URLSearchParams): EventScope | null {
  const villageId = idOf(params, 'village');
  if (villageId === null) return null;
  return { villageId: villageId ?? null };
}

/** Jedna událost SSE: `event: <jméno>\ndata: <json>\n\n` (JSON je vždy na jednom řádku). */
export function formatServerEvent<K extends ServerEventName>(
  name: K,
  data: ServerEvents[K],
): string {
  return `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
}

/** Klíč války na vlastní mapě sídla (`ServerEvents['war'].key`). */
export function warKeyOfSettlement(settlementId: string): string {
  return `settlement:${settlementId}`;
}

/**
 * Klíč stavu války ve scéně – `none`, jinak `<tažení>@<takt>`. Stejný klíč = stejný snímek: server
 * ho spojení znovu nepošle (počítadla `push-war.ts`), scéna se nepřekreslí (`useWarScene`). Tady,
 * ne v `lib/war-scene-view.ts` (ten ho re-exportuje): rozbočovač by jinak do serveru natáhl
 * převody pro scénu.
 */
export function warSceneKey(war: WarSceneView | null): string {
  return war === null ? 'none' : `${war.campaignId}@${war.tick}`;
}

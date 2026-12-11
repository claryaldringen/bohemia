import 'server-only';
import { randomUUID } from 'node:crypto';
import {
  commandParty,
  expeditionViewsFor,
  expeditionVisitorsOn,
  expeditionVisitorsOnCell,
  groupTradeQuote,
  knownMapFor,
  knownVillagesOf,
  musterExpedition,
  seenOnCell,
  type ExpeditionCommand,
  type ExpeditionDeps,
  type ExpeditionResult,
  type ExpeditionView,
  type ExpeditionVisitor,
  type GridCell,
  type GroupTradeView,
  type TradeSpotDeps,
  type TradeSpotRefusal,
  type MarchGrid,
  type HerdSpecies,
  type PersonRef,
  type SeenCell,
  type VisitorsDeps,
} from '@bohemia/game';
import { currentWorld, LruCache } from '@bohemia/server';
import { campaignCells } from './campaign';
import { gameDeps } from './game';
import { foreignMapOf, type ForeignMap, type ForeignMapTrails } from './foreign-map';
import { partyNearCell } from './journey-view';
import { encodeLandscape } from './landscape-transfer';
import { journeyActionForPlayer } from './village';

// Výpravy (expeditions.md; plán 2026-11-14 – Úloha 7): composition root – use-casy `commandParty`,
// `musterExpedition`, `expeditionViewsFor` a `expeditionVisitorsOn` nad skutečnými repozitáři.
// Herní logika je v `packages/game/src/application/{expedition,expedition-view,journey-view}.ts`.

/** Mřížky mapy skupiny pro ověření rozkazu – pohled se počítá při každé změně výpravy, mřížka se mění po dnech. */
const GRIDS = new LruCache<string, MarchGrid>(4);

function launchDeps(): ExpeditionDeps {
  const deps = gameDeps();
  return {
    settlements: deps.settlements,
    villages: deps.villages,
    campaigns: deps.campaigns,
    journeys: deps.journeys,
    houses: deps.houses,
    cells: campaignCells(),
    world: currentWorld(),
    seeds: deps.seeds,
    // hranice světa pro rozkaz přejít – za hory nikdo nedojde (docs/code/journey.md – Rozkazy)
    worldSeed: deps.worldSeed,
    newId: randomUUID,
    wars: deps.wars,
    // Útok na karavanu kupců (docs/code/journey.md – Přepadení karavany)
    caravanWorld: { caravans: deps.caravans, worldSeed: deps.worldSeed },
  };
}

/** Porty ověření místa Obchodu skupiny (`tradeSpot`) – pohled skupiny `PartyView.trade`. */
function tradeDeps(): TradeSpotDeps {
  const { villages, settlements, houses, cells, wars } = launchDeps();
  return { villages, settlements, houses, cells, wars };
}

function visitorsDeps(): VisitorsDeps {
  const deps = gameDeps();
  return {
    settlements: deps.settlements,
    villages: deps.villages,
    journeys: deps.journeys,
    houses: deps.houses,
    cells: campaignCells(),
    grids: GRIDS,
    // závora u stojící hlídky na mapě (scene-village.md – Hlídka ve scéně)
    patrols: deps.patrols,
    // válka s rodem skupiny – pravé tlačítko na ni je Útok (groups.md – Rozhodnutí Martina, bod 2)
    wars: deps.wars,
  };
}

/**
 * Příkaz hráče vybraným lidem vsi `villageId` (expeditions.md – Výběr a skupina): napřed rozkaz
 * lidem, kteří už ve výpravě jsou (`commandParty`, jen záměr, bez zámku vsi); jsou-li ve výběru
 * lidé ze vsi, pod zámkem hráče a úpravou vsi je přidá `musterExpedition`.
 */
export async function commandExpeditionForPlayer(
  playerId: string,
  input: {
    villageId: string;
    people: number[];
    carts?: number[];
    captives?: PersonRef[];
    /** Kusy dobytka výpravy a vsi (Úloha 15 plánu 2026-12-08-captives-forest-herds). */
    animals?: number[];
    villageAnimals?: Partial<Record<HerdSpecies, number>>;
    command: ExpeditionCommand;
  },
): Promise<ExpeditionResult | { error: string }> {
  const full = { ...input, playerId, now: new Date() };
  const first = await commandParty(launchDeps(), full);
  if (first.ok || first.reason !== 'recruits') return first;
  return journeyActionForPlayer(playerId, input.villageId, () =>
    musterExpedition(launchDeps(), { ...full, now: new Date() }),
  );
}

/** Pohledy hráče na všechny jeho běžící výpravy (jedna za domovskou ves). */
export function expeditionViewsForPlayer(playerId: string): Promise<ExpeditionView[]> {
  const deps = gameDeps();
  return expeditionViewsFor(
    {
      journeys: deps.journeys,
      world: currentWorld(),
      knowledge: deps.knowledge,
      patrols: deps.patrols,
      villages: deps.villages,
      cells: campaignCells(),
      // tlačítko Obchod ve skupině u vsi (groups.md – Obchod skupiny ve vsi)
      trade: tradeDeps(),
    },
    { playerId },
  );
}

/**
 * Náhled Obchodu stojící skupiny `people` výpravy vsi `villageId` u vsi `hostId` (ceny dne, nabídka,
 * co skupina nese, mince rodu, nosnost) – jen čtení, herní logika je v `groupTradeQuote`.
 */
export function groupTradeQuoteForPlayer(
  playerId: string,
  input: { villageId: string; people: number[]; hostId: string },
): Promise<GroupTradeView | { refused: TradeSpotRefusal }> {
  const deps = gameDeps();
  return groupTradeQuote(
    {
      ...tradeDeps(),
      settlements: deps.settlements,
      villages: deps.villages,
      journeys: deps.journeys,
    },
    { playerId, ...input },
  );
}

/** Skupiny výprav na mapě vsi hráče (vlastní vždy, cizí jen v dohledu); cizí ves = prázdno. */
export function expeditionVisitorsOnVillage(
  playerId: string,
  villageId: string,
): Promise<ExpeditionVisitor[]> {
  return expeditionVisitorsOn(visitorsDeps(), { playerId, villageId });
}

/**
 * Skupiny výprav na cizí mapě `cell`, na které stojí hloučky hráče (vlastní vždy, cizí v jejich
 * dohledu – plán 2026-12-06-groups, Úloha A4); hráč bez skupiny na mapě = prázdno.
 */
export function expeditionVisitorsOnMap(
  playerId: string,
  cell: GridCell,
): Promise<ExpeditionVisitor[]> {
  return expeditionVisitorsOnCell(visitorsDeps(), { playerId, cell });
}

/**
 * Krajina políčka `cell` pro hráče s výpravou: jen políčka, na kterých stojí některý z jeho
 * hloučků, a jejich sousedé (8 směrů – kam mohou přejít). Jinak null, ať se nic neprozradí.
 * Výprava místní mřížky rodu (`localGrid` – lov odříznutého nováčka) se nepočítá: její políčka
 * nejsou políčky světa a mapu vsi neopustí.
 * Pokračování stezek objevené podle toho, co o mapě ví rod a skupiny (`ExpeditionView.seen`);
 * `trailsOnly` – jen ono, bez krajiny.
 */
export async function journeyMapForPlayer(
  playerId: string,
  cell: GridCell,
  trailsOnly = false,
): Promise<ForeignMap | ForeignMapTrails | null> {
  const views = await expeditionViewsForPlayer(playerId);
  const near = partyNearCell(views, cell);
  if (!near) return null;
  return foreignMapOf(playerId, cell, seenOnCell(views, cell), trailsOnly);
}

/**
 * Mapa, jak ji zná rod hráče (known-map.ts): krajina políčka a jeho znalost. Rod mapu nezná
 * (nebo je to znalost cizího rodu) → null. Krajina se generuje ze seedu políčka, žádná cizí data.
 */
export async function knownMapForPlayer(
  playerId: string,
  cell: GridCell,
): Promise<{ map: ForeignMap; seen: SeenCell } | null> {
  const known = await knownMapFor(gameDeps(), { playerId, cell });
  if (known === null) return null;
  const map = await campaignCells().mapOf(cell);
  return {
    map: { cell: { x: cell.x, y: cell.y }, landscape: encodeLandscape(map.landscape) },
    seen: known.seen,
  };
}

/** Mapy, které rod hráče zná, a rod, který na nich sídlí. */
export function knownVillagesForPlayer(
  playerId: string,
): Promise<{ cell: GridCell; houseId: string | null }[]> {
  return knownVillagesOf(gameDeps(), { playerId });
}

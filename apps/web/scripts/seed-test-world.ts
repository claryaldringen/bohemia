// Testovací svět pro ruční zkoušení (jen vývoj): rod účtu Krok drží všechny čtyři prémiové krajiny
// (premium-landscapes.md – Prémiové typy), každou na jiné mapě, mezi nimi průměrné mapy různého
// druhu (suchá, s řekou bez typu, se stezkou) – i na nich má ves, takže panství je souvislé (návrh
// Clauda). Poblíž tři cizí rody vývojových účtů na zkoušku jednání, vazalství a války: Lumír hned
// vedle panství, Záboj a Slavoj o 2–4 mapy dál. Za cizí rody se hraje přihlášením jejich jménem
// v jiném okně (lib/dev-login.ts), heslo v scripts/dev-account.ts.
//
// Spuštění z kořene repa: npm run db:seed-test-world
//   -- --reset    rody a vsi testovacích účtů zruší (restartGame s discard – archiv) a založí znovu
//   -- --dry-run  jen vybere políčka a vypíše je, nic nezapíše
//   -- --co-village  navíc druhá ves prvního cizího rodu (Lumír) na mapě sídelní vsi Kroka
//                 (`addCoVillage` – domácnost bez muže rodu z vsi Kroka; plán Dobytí vsi, fáze 2)
// Databáze z DATABASE_URL (výchozí bohemia), svět (WORLD_START, WORLD_END, WORLD_SEED) jako worker
// z apps/web/.env.local – proměnné z prostředí mají přednost.
//
// Rody, sídla a vsi zakládají porty a use-casy hry (sídelní sídlo `createSeat`, další mapy rodu
// `create`, ves `foundVillageForSettlement`, hráčův muž `ensurePlayerLord`, správce `setSteward`);
// vlastní je jen výběr políček. Odchylky od pravidel hry (vývojový svět, ne hra):
// - prémiový typ má ve hře jen sídelní sídlo – další tři prémiové mapy drží rod, jako by je získal
//   postoupením nebo odúmrtí (premiumOwnerId = Krok);
// - mapa s řekou bez typu (krajina prázdného políčka – `emptyCellTerrain`) by ve hře vznikla jen
//   výbojem, ves syna jde jen na suchou mapu nebo stezku;
// - každá ves rodu má vlastního vojvodu s rodinou (jako po odchodu syna), ne syny téhož otce.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import {
  createDatabase,
  createTimeOffsetRepository,
  databaseUrl,
  schema,
  type Database,
} from '@bohemia/db';
import {
  BandFailureError,
  addCoVillage,
  carvablePersonOf,
  CURRENT_LAYER_VERSIONS,
  PREMIUM_CATALOG,
  SLOT_TYPES,
  borderGates,
  cellDistance,
  cellLandscapeSeed,
  cellSkeletonVersions,
  choosePremiumType,
  emptyCellTerrain,
  endHouse,
  ensurePlayerLord,
  foundVillageForSettlement,
  freeManorSite,
  generateAcceptedLandscape,
  insideWorld,
  isDry,
  isolatedLandscapeSeed,
  LAST_WORLD_DAY,
  loadVillage,
  recordActiveDay,
  restartGame,
  seatAt,
  seatSkeleton,
  setSteward,
  settlementLandscape,
  tileCenterWorld,
  type GridCell,
  type LayerVersions,
  type OccupiedCell,
  type PremiumType,
  type SeatSkeleton,
  type TimeOffsetRepository,
  type Settlement,
  type SkeletonSlice,
} from '@bohemia/game';
import {
  cachedLandscapes,
  createGameDeps,
  createPlayerLocks,
  currentWorld,
  playerTodayOf,
  worldSeed,
  type GameDeps,
} from '@bohemia/server';
import { DEV_EMAIL_DOMAIN } from '../lib/dev-login';
import { ensureDevAccount, refuseInProduction, type DevAccount } from './dev-account';

// --- Účty a jména --------------------------------------------------------------------------------

const KROK: DevAccount = { name: 'Krok', email: `krok@${DEV_EMAIL_DOMAIN}` };

/** Cizí rod: účet, jméno vsi a jak daleko od panství Kroka leží (v mapách). */
interface Rival {
  account: DevAccount;
  village: string;
  /** Vzdálenost od nejbližší mapy panství: nejmenší a nejvyšší přípustná, cílová. */
  distance: { min: number; max: number; target: number };
}

const RIVALS: readonly Rival[] = [
  {
    account: { name: 'Lumír', email: `lumir@${DEV_EMAIL_DOMAIN}` },
    village: 'Lumírov',
    distance: { min: 1, max: 1, target: 1 },
  },
  {
    account: { name: 'Záboj', email: `zaboj@${DEV_EMAIL_DOMAIN}` },
    village: 'Zábojov',
    distance: { min: 2, max: 4, target: 2 },
  },
  {
    account: { name: 'Slavoj', email: `slavoj@${DEV_EMAIL_DOMAIN}` },
    village: 'Slavojov',
    distance: { min: 2, max: 4, target: 4 },
  },
];

const ACCOUNTS: readonly DevAccount[] = [KROK, ...RIVALS.map((r) => r.account)];

/** Jména vsí Kroka podle krajiny – hráč v přepínači vsí hned vidí, co je co. */
const PREMIUM_VILLAGE: Readonly<Record<PremiumType, string>> = {
  'mountain-pass': 'Průsmyk',
  'river-floodplain': 'Niva',
  'meander-spur': 'Meandr',
  confluence: 'Soutok',
};

/** Druh průměrné mapy podle výřezu kostry. */
type MapKind = 'dry' | 'river' | 'trail' | 'river-trail';

const KIND_VILLAGES: Readonly<Record<MapKind, readonly string[]>> = {
  dry: ['Suchdol', 'Suchomasty', 'Suchohrdly', 'Suchá'],
  river: ['Poříčí', 'Podolí', 'Pobřeží', 'Zátoka'],
  trail: ['Cestice', 'Rozcestí', 'Hostinec', 'Stezky'],
  'river-trail': ['Brod', 'Přívoz', 'Lávka', 'Převoz'],
};

const KIND_LABEL: Readonly<Record<MapKind, string>> = {
  dry: 'průměrná – suchá mapa',
  river: 'průměrná – mapa s řekou bez typu',
  trail: 'průměrná – mapa se stezkou',
  'river-trail': 'průměrná – mapa s řekou a stezkou',
};

/** Vojvodové dalších vsí Kroka (sídelní ves vede Krok sám); chybí-li jméno, vojvoda na něj čeká. */
const LINE_NAMES: readonly string[] = [
  'Přemysl',
  'Nezamysl',
  'Mnata',
  'Vojen',
  'Vnislav',
  'Křesomysl',
  'Neklan',
  'Hostivít',
  'Bořivoj',
  'Spytihněv',
  'Vratislav',
  'Oldřich',
];

// --- Výběr políček -------------------------------------------------------------------------------

/** Poloměr oblasti panství kolem brány světa (v mapách) – průsmyk stojí jen na bráně. */
const DOMAIN_RADIUS = 5;
/** Kolik nejslibnějších trojic (niva, meandr, soutok) se u brány spojí cestou doopravdy. */
const TRIPLE_TRIES = 40;
/** Odstup testovacích map od map jiných hráčů (v mapách) – testovací svět je stranou. */
const CLEARANCE = 3;
/** Kolikrát se výběr zopakuje bez políček, na kterých typ neprošel pásmem. */
const BAND_RETRIES = 8;
/** Typy mimo průsmyk – hledají se kolem brány. */
const RIVER_TYPES: readonly PremiumType[] = ['river-floodplain', 'meander-spur', 'confluence'];
const STEPS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
];

const cellKey = (cell: GridCell): string => `${cell.x},${cell.y}`;

function mapKind(slice: SkeletonSlice | null | undefined): MapKind {
  if (!slice || isDry(slice)) return 'dry';
  const river = slice.rivers.length > 0;
  const trail = slice.trails.length > 0;
  if (river) return trail ? 'river-trail' : 'river';
  return 'trail';
}

/**
 * Druhy průměrných map, které panství chce mít mezi prémiovými (Martin: suchá mapa, mapa s řekou
 * bez typu, mapa se stezkou) – řeka se stezkou je druh navíc, žádný z nich nenahradí.
 */
const WANTED_KINDS: readonly MapKind[] = ['dry', 'river', 'trail'];

function kindsCovered(kinds: Iterable<MapKind>): Set<MapKind> {
  const present = new Set(kinds);
  return new Set(WANTED_KINDS.filter((kind) => present.has(kind)));
}

/** Svět pro výběr: kostra, volná políčka a vyřazená políčka (typ neprošel pásmem). */
interface Area {
  readonly skeleton: SeatSkeleton;
  usable(cell: GridCell): boolean;
  kind(cell: GridCell): MapKind;
  /** Prémiové typy, které by na políčku dostalo sídlo hráče (`worldSeatSlot`). */
  types(cell: GridCell): readonly PremiumType[];
}

function createArea(
  skeleton: SeatSkeleton,
  occupied: readonly OccupiedCell[],
  exclude: ReadonlySet<string>,
): Area {
  const taken = new Set(occupied.map((o) => cellKey(o.cell)));
  return {
    skeleton,
    usable: (cell) =>
      insideWorld(skeleton.worldSeed, cell) &&
      !taken.has(cellKey(cell)) &&
      !exclude.has(cellKey(cell)) &&
      occupied.every((o) => cellDistance(o.cell, cell) >= CLEARANCE),
    kind: (cell) => mapKind(skeleton.sliceOf(cell)),
    types: (cell) => {
      const slot = skeleton.slotOf(cell);
      return slot === null ? [] : SLOT_TYPES[slot];
    },
  };
}

/** Panství: políčko každého prémiového typu a průměrné mapy mezi nimi. */
interface DomainPlan {
  premium: ReadonlyMap<PremiumType, GridCell>;
  average: GridCell[];
}

/** Součet mezer (map mezi) kostry nejkratšího spojení bodů – odhad velikosti panství. */
function gapEstimate(cells: readonly GridCell[]): number {
  const inTree = [cells[0]!];
  const rest = cells.slice(1);
  let total = 0;
  while (rest.length > 0) {
    let best = { index: 0, gap: Infinity };
    rest.forEach((cell, index) => {
      for (const other of inTree) {
        const gap = cellDistance(cell, other) - 1;
        if (gap < best.gap) best = { index, gap };
      }
    });
    total += best.gap;
    inTree.push(rest.splice(best.index, 1)[0]!);
  }
  return total;
}

/** Nejkratší cesta (8 směrů) z `from` k panství `component` přes volná políčka – políčka mezi. */
function pathTo(
  area: Area,
  from: GridCell,
  component: ReadonlySet<string>,
  blocked: ReadonlySet<string>,
  bound: (cell: GridCell) => boolean,
): GridCell[] | null {
  const prev = new Map<string, GridCell | null>([[cellKey(from), null]]);
  const queue: GridCell[] = [from];
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i]!;
    for (const [dx, dy] of STEPS) {
      const next = { x: cell.x + dx, y: cell.y + dy };
      const key = cellKey(next);
      if (component.has(key)) {
        const path: GridCell[] = [];
        for (let at: GridCell | null = cell; at && cellKey(at) !== cellKey(from);) {
          path.push(at);
          at = prev.get(cellKey(at)) ?? null;
        }
        return path;
      }
      if (prev.has(key) || blocked.has(key) || !bound(next) || !area.usable(next)) continue;
      prev.set(key, cell);
      queue.push(next);
    }
  }
  return null;
}

/** Spojí prémiové mapy (první je kořen) nejkratšími cestami – vrátí průměrné mapy mezi nimi. */
function connect(
  area: Area,
  premium: readonly GridCell[],
  bound: (cell: GridCell) => boolean,
): GridCell[] | null {
  const blocked = new Set(premium.map(cellKey));
  const component = new Set([cellKey(premium[0]!)]);
  const remaining = premium.slice(1);
  const average: GridCell[] = [];
  while (remaining.length > 0) {
    let best: { index: number; path: GridCell[] } | null = null;
    for (const [index, target] of remaining.entries()) {
      const path = pathTo(area, target, component, blocked, bound);
      if (path && (!best || path.length < best.path.length)) best = { index, path };
    }
    if (!best) return null;
    const [target] = remaining.splice(best.index, 1);
    component.add(cellKey(target!));
    for (const cell of best.path) {
      component.add(cellKey(cell));
      average.push(cell);
    }
  }
  return average;
}

/** Hodnocení panství – menší je lepší: počet map, bonus za každý druh průměrné mapy. */
function domainScore(area: Area, plan: DomainPlan): number {
  return (
    plan.premium.size + plan.average.length - 2 * kindsCovered(plan.average.map(area.kind)).size
  );
}

/**
 * Panství u brány `gate`: průsmyk na bráně, niva, meandr a soutok každý na jiné mapě, prémiové mapy
 * spolu nesousedí (ani úhlopříčně), spojené průměrnými mapami; chybí-li mezi nimi suchá mapa, řeka
 * nebo stezka, přibude sousední mapa toho druhu. Null – u brány to nejde.
 */
function planDomain(area: Area, gate: GridCell): DomainPlan | null {
  if (!area.usable(gate) || !area.types(gate).includes('mountain-pass')) return null;
  const bound = (cell: GridCell): boolean => cellDistance(cell, gate) <= DOMAIN_RADIUS + 1;
  const region: GridCell[] = [];
  for (let dy = -DOMAIN_RADIUS; dy <= DOMAIN_RADIUS; dy++) {
    for (let dx = -DOMAIN_RADIUS; dx <= DOMAIN_RADIUS; dx++) {
      const cell = { x: gate.x + dx, y: gate.y + dy };
      if (cellDistance(cell, gate) >= 2 && area.usable(cell)) region.push(cell);
    }
  }
  const [floodplain, meander, confluence] = RIVER_TYPES.map((type) =>
    region.filter((cell) => area.types(cell).includes(type)),
  );
  if (!floodplain?.length || !meander?.length || !confluence?.length) return null;
  const apart = (a: GridCell, b: GridCell): boolean => cellDistance(a, b) >= 2;
  const triples: { cells: GridCell[]; gap: number }[] = [];
  for (const f of floodplain) {
    for (const m of meander) {
      if (!apart(f, m)) continue;
      for (const c of confluence) {
        if (!apart(c, f) || !apart(c, m)) continue;
        triples.push({ cells: [f, m, c], gap: gapEstimate([gate, f, m, c]) });
      }
    }
  }
  triples.sort((a, b) => a.gap - b.gap);
  let best: { plan: DomainPlan; score: number } | null = null;
  for (const { cells } of triples.slice(0, TRIPLE_TRIES)) {
    const average = connect(area, [gate, ...cells], bound);
    if (!average) continue;
    const plan: DomainPlan = {
      premium: new Map<PremiumType, GridCell>([
        ['mountain-pass', gate],
        ...RIVER_TYPES.map((type, i): [PremiumType, GridCell] => [type, cells[i]!]),
      ]),
      average,
    };
    const score = domainScore(area, plan);
    if (!best || score < best.score) best = { plan, score };
  }
  if (!best) return null;
  return withMissingKinds(area, best.plan, bound);
}

/** Doplní sousední průměrnou mapu každého druhu, který panství mezi prémiovými ještě nemá. */
function withMissingKinds(
  area: Area,
  plan: DomainPlan,
  bound: (cell: GridCell) => boolean,
): DomainPlan {
  const average = [...plan.average];
  const domain = (): GridCell[] => [...plan.premium.values(), ...average];
  for (const wanted of WANTED_KINDS) {
    if (kindsCovered(average.map(area.kind)).has(wanted)) continue;
    const cells = domain();
    const keys = new Set(cells.map(cellKey));
    let best: { cell: GridCell; spread: number } | null = null;
    for (const cell of cells) {
      for (const [dx, dy] of STEPS) {
        const next = { x: cell.x + dx, y: cell.y + dy };
        if (keys.has(cellKey(next)) || !bound(next) || !area.usable(next)) continue;
        if (area.kind(next) !== wanted) continue;
        const spread = cells.reduce((sum, c) => sum + cellDistance(c, next), 0);
        if (!best || spread < best.spread) best = { cell: next, spread };
      }
    }
    if (best) average.push(best.cell);
  }
  return { premium: plan.premium, average };
}

/** Nejlepší panství u některé brány světa. */
function bestDomain(area: Area, worldSeed: number): DomainPlan | null {
  let best: { plan: DomainPlan; score: number } | null = null;
  for (const gate of borderGates(worldSeed)) {
    const plan = planDomain(area, gate.cell);
    if (!plan) continue;
    const score = domainScore(area, plan);
    if (!best || score < best.score) best = { plan, score };
  }
  return best?.plan ?? null;
}

// --- Krajina map ---------------------------------------------------------------------------------

/** Mapa plánu – políčko a krajina sídla tak, jak se uloží. */
interface PlannedMap {
  cell: GridCell;
  /** Prémiový typ; null = průměrná mapa. */
  type: PremiumType | null;
  kind: MapKind;
  landscapeSeed: number;
  layerVersions: LayerVersions;
  skeleton: SkeletonSlice | null;
}

/** Prémiová mapa – jako sídelní sídlo hráče (`seatAt`); neprojde-li pásmem, `BandFailureError`. */
function premiumMap(skeleton: SeatSkeleton, cell: GridCell, type: PremiumType): PlannedMap {
  const seat = seatAt(skeleton, cell, type);
  return {
    cell,
    type,
    kind: mapKind(seat.skeleton),
    landscapeSeed: seat.seed,
    layerVersions: seat.layerVersions,
    skeleton: seat.skeleton,
  };
}

/**
 * Průměrná mapa – suchá jako nová mapa syna (`newMap` v new-village.ts), s řekou nebo stezkou
 * krajina prázdného políčka z výřezu kostry (`emptyCellTerrain` – tatáž, kterou jde vojsko).
 */
function averageMap(skeleton: SeatSkeleton, cell: GridCell): PlannedMap {
  const slice = skeleton.sliceOf(cell);
  if (isDry(slice)) {
    const accepted = generateAcceptedLandscape(cellLandscapeSeed(skeleton.worldSeed, cell));
    return {
      cell,
      type: null,
      kind: 'dry',
      landscapeSeed: accepted.seed,
      layerVersions: CURRENT_LAYER_VERSIONS,
      skeleton: null,
    };
  }
  const empty = emptyCellTerrain(skeleton.worldSeed, cell);
  return {
    cell,
    type: null,
    kind: mapKind(slice),
    landscapeSeed: empty.seed,
    layerVersions: cellSkeletonVersions(slice),
    skeleton: slice,
  };
}

/** Ves plánu: mapa, jméno vsi a jméno vojvody. */
interface PlannedVillage {
  map: PlannedMap;
  name: string;
  lord?: string;
}

/** Rod plánu – sídelní ves první. */
interface PlannedHouse {
  account: DevAccount;
  villages: PlannedVillage[];
}

/**
 * Panství Kroka s ověřenou krajinou: prémiové typy, které na políčku neprojdou pásmem (ani ve všech
 * oknech seedů), políčko vyřadí a výběr se zopakuje – jako `seatOnWorld`.
 */
function planKrok(
  skeleton: SeatSkeleton,
  occupied: readonly OccupiedCell[],
  exclude: Set<string>,
): PlannedHouse {
  for (let attempt = 0; attempt < BAND_RETRIES; attempt++) {
    const area = createArea(skeleton, occupied, exclude);
    const plan = bestDomain(area, skeleton.worldSeed);
    if (!plan) break;
    const premium: PlannedMap[] = [];
    let failed = false;
    for (const [type, cell] of plan.premium) {
      try {
        premium.push(premiumMap(skeleton, cell, type));
      } catch (error) {
        if (!(error instanceof BandFailureError)) throw error;
        console.log(`  ${PREMIUM_CATALOG[type].name} na ${cellKey(cell)} neprošel pásmem – jinam.`);
        exclude.add(cellKey(cell));
        failed = true;
      }
    }
    if (failed) continue;
    const average = plan.average.map((cell) => averageMap(skeleton, cell));
    // sídelní ves (vojvoda Krok) na prémiové mapě uprostřed panství
    const all = [...premium, ...average];
    const spread = (m: PlannedMap): number =>
      all.reduce((sum, other) => sum + cellDistance(m.cell, other.cell), 0);
    const seat = premium.reduce((a, b) => (spread(b) < spread(a) ? b : a));
    const rest = [...premium.filter((m) => m !== seat), ...average];
    const used = new Map<MapKind, number>();
    const villageName = (m: PlannedMap): string => {
      if (m.type) return PREMIUM_VILLAGE[m.type];
      const index = used.get(m.kind) ?? 0;
      used.set(m.kind, index + 1);
      const names = KIND_VILLAGES[m.kind];
      return index < names.length ? names[index]! : `${names[0]} ${index + 1}`;
    };
    return {
      account: KROK,
      villages: [
        { map: seat, name: villageName(seat), lord: KROK.name },
        ...rest.map((map, i) => ({ map, name: villageName(map), lord: LINE_NAMES[i] })),
      ],
    };
  }
  throw new Error('Nenašel jsem bránu světa, u které by šly všechny čtyři prémiové typy.');
}

/**
 * Sídla cizích rodů: políčko v předepsané vzdálenosti od panství, ne vedle jiného cizího rodu;
 * přednost má políčko s nejméně sousedními mapami panství (soused zvenku, ne v mezeře), pak
 * políčko, kde by sídlo hráče dostalo prémiový typ (jako každé sídlo ve hře – typ nejméně
 * zastoupený, `choosePremiumType`), pak blízkost cílové vzdálenosti a sídla Kroka.
 */
function planRivals(
  skeleton: SeatSkeleton,
  occupied: readonly OccupiedCell[],
  exclude: Set<string>,
  krok: PlannedHouse,
  counts: Partial<Record<PremiumType, number>>,
  playerIds: ReadonlyMap<string, string>,
): PlannedHouse[] {
  const domain = krok.villages.map((v) => v.map.cell);
  const seat = domain[0]!;
  const toDomain = (cell: GridCell): number =>
    Math.min(...domain.map((c) => cellDistance(c, cell)));
  const planned: PlannedHouse[] = [];
  for (const rival of RIVALS) {
    const placed = planned.map((p) => p.villages[0]!.map.cell);
    const reach = rival.distance.max + DOMAIN_RADIUS + 2;
    for (let attempt = 0; ; attempt++) {
      const area = createArea(skeleton, occupied, exclude);
      const candidates: { cell: GridCell; rank: number[] }[] = [];
      for (let dy = -reach; dy <= reach; dy++) {
        for (let dx = -reach; dx <= reach; dx++) {
          const cell = { x: seat.x + dx, y: seat.y + dy };
          const distance = toDomain(cell);
          if (distance < rival.distance.min || distance > rival.distance.max) continue;
          if (!area.usable(cell) || placed.some((p) => cellDistance(p, cell) < 2)) continue;
          candidates.push({
            cell,
            rank: [
              // soused panství z vnějšku, ne do mezery mezi vsemi Kroka
              domain.filter((c) => cellDistance(c, cell) === 1).length,
              area.types(cell).length > 0 ? 0 : 1,
              Math.abs(distance - rival.distance.target),
              cellDistance(cell, seat),
            ],
          });
        }
      }
      candidates.sort((a, b) => {
        const i = a.rank.findIndex((value, k) => value !== b.rank[k]);
        return i < 0 ? 0 : a.rank[i]! - b.rank[i]!;
      });
      const chosen = candidates[0]?.cell;
      if (!chosen || attempt >= BAND_RETRIES) {
        throw new Error(`Pro rod ${rival.account.name} není v okolí panství volné políčko.`);
      }
      const offered = area.types(chosen);
      let map: PlannedMap;
      if (offered.length === 0) {
        map = averageMap(skeleton, chosen);
      } else {
        const playerSeed = isolatedLandscapeSeed(
          skeleton.worldSeed,
          playerIds.get(rival.account.email) ?? rival.account.email,
        );
        const type = choosePremiumType(playerSeed, counts, offered);
        try {
          map = premiumMap(skeleton, chosen, type);
        } catch (error) {
          if (!(error instanceof BandFailureError)) throw error;
          exclude.add(cellKey(chosen));
          continue;
        }
        counts[type] = (counts[type] ?? 0) + 1;
      }
      planned.push({
        account: rival.account,
        villages: [{ map, name: rival.village, lord: rival.account.name }],
      });
      break;
    }
  }
  return planned;
}

// --- Zápis do databáze ---------------------------------------------------------------------------

/** Ves založená skriptem – řádek tabulky na konci. */
interface Row {
  account: string;
  house: string;
  village: string;
  cell: string;
  landscape: string;
}

function landscapeLabel(type: PremiumType | null | undefined, kind: MapKind): string {
  return type ? `prémiová – ${PREMIUM_CATALOG[type].name}` : KIND_LABEL[kind];
}

/** Dnešní herní den hráče (s jeho posunem času) – jako když vstoupí do hry. */
async function todayOf(db: Database, playerId: string): Promise<number> {
  const today = await playerTodayOf(
    createTimeOffsetRepository(db),
    playerId,
    Date.now(),
    currentWorld(),
  );
  if (!today.ok) throw new Error(`Svět neběží (${today.state.status}) – vsi nejde založit.`);
  return today.day;
}

/**
 * Začít znovu (`restartGame` s `discard` – jen skripty) – sídla a vsi do archivu, rod skončí (rod
 * nepřevezme NPC), běžící výjezdy skončí. Odříznuté sídlo a rod, které Začít znovu založí, testovací svět nepotřebuje
 * (zakládá rod rovnou na mapě světa) – sídlo jde do archivu a rod skončí (`endHouse`).
 */
async function resetAccount(deps: GameDeps, playerId: string, today: number): Promise<boolean> {
  if (!(await deps.houses.activeOf(playerId)) && !(await deps.settlements.findSeat(playerId))) {
    return false;
  }
  const restarted = await restartGame(
    { ...deps, world: currentWorld() },
    { playerId, today, abandon: true, discard: true },
  );
  if (!restarted.ok) throw new Error(restarted.reason);
  await deps.settlements.archive(restarted.settlement.id);
  const fresh = await deps.houses.activeOf(playerId);
  if (fresh) {
    await endHouse(
      {
        ...deps.ending,
        settlements: deps.settlements,
        villages: deps.villages,
        landscapes: deps.landscapes,
      },
      { houseId: fresh.id, day: today, now: deps.now() },
    );
  }
  return true;
}

/**
 * Rod hráče na mapě světa se sídly a vsemi plánu: rod (umístěný hned – ne odříznutý nováček),
 * sídelní sídlo a další mapy, ves na každé (první zemnice na nejbližším volném místě k místu vsi –
 * `freeManorSite`, jako ves syna), hráčův muž = vojvoda sídelní vsi, ostatním vsím správce
 * (`ensurePlayerLord`). `stewardSeat` zapne správce i v sídelní vsi (cizí rody běží samy).
 */
async function createHouse(
  deps: GameDeps,
  plan: PlannedHouse,
  playerId: string,
  today: number,
  stewardSeat: boolean,
): Promise<Row[]> {
  const now = deps.now();
  if (await deps.houses.activeOf(playerId)) {
    throw new Error(`${plan.account.name} už rod má.`);
  }
  const house = await deps.houses.create({
    playerId,
    kind: 'player',
    createdAt: now,
    language: await deps.accountLanguage(playerId),
    placedAt: now,
  });
  const rows: Row[] = [];
  let seatVillage: { id: string; settlement: Settlement } | null = null;
  for (const [index, planned] of plan.villages.entries()) {
    const values = {
      ownerId: playerId,
      landscapeSeed: planned.map.landscapeSeed,
      layerVersions: planned.map.layerVersions,
      premiumType: planned.map.type,
      skeleton: planned.map.skeleton,
      worldCell: planned.map.cell,
    };
    const settlement =
      index === 0
        ? await deps.settlements.createSeat(values)
        : await deps.settlements.create(values);
    const cell = settlement?.worldCell;
    if (!settlement || !cell || cellKey(cell) !== cellKey(planned.map.cell)) {
      throw new Error(`Políčko ${cellKey(planned.map.cell)} mezitím obsadil jiný hráč.`);
    }
    const landscape = settlementLandscape(settlement, deps.landscapes);
    const site = freeManorSite(landscape);
    if (!site?.yard) throw new Error(`Na mapě ${cellKey(cell)} není místo pro dvorec.`);
    const center = tileCenterWorld(landscape, site.cell.x, site.cell.y);
    const founded = await foundVillageForSettlement(
      { villages: deps.villages, seeds: deps.seeds, worldSeed: deps.worldSeed },
      {
        settlementId: settlement.id,
        landscape,
        today,
        name: planned.name,
        dwelling: { x: center.x, z: center.z, rotation: 0 },
        yard: site.yard,
        ...(planned.lord ? { lordName: planned.lord } : {}),
      },
    );
    if (!founded.ok) throw new Error(`Ves ${planned.name}: ${founded.reason}`);
    if (index === 0) seatVillage = { id: founded.village.id, settlement };
    rows.push({
      account: plan.account.email,
      house: `${plan.account.name} (${house.id.slice(0, 8)})`,
      village: index === 0 ? `${planned.name} (sídlo)` : planned.name,
      cell: `${cell.x}, ${cell.y}`,
      landscape: landscapeLabel(planned.map.type, planned.map.kind),
    });
  }
  await ensurePlayerLord(deps, { playerId, today });
  if (stewardSeat && seatVillage) {
    const stewarded = await setSteward(deps, {
      playerId,
      villageId: seatVillage.id,
      today,
      landscape: settlementLandscape(seatVillage.settlement, deps.landscapes),
      on: true,
    });
    if (!stewarded.ok) throw new Error(`Správce ve vsi ${plan.account.name}: ${stewarded.reason}`);
  }
  // aktivní den – worker vsi hráče, který nehraje déle než 3 dny, počítá až s nejnižší předností
  // (worker.md – Uspání nečinných)
  await recordActiveDay(deps, playerId, now);
  return rows;
}

/** Současný stav testovacích účtů – řádky tabulky; prázdné = žádný nemá rod ani sídlo. */
async function existingRows(
  deps: GameDeps,
  playerIds: ReadonlyMap<string, string>,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (const account of ACCOUNTS) {
    const playerId = playerIds.get(account.email);
    if (!playerId) continue;
    const house = await deps.houses.activeOf(playerId);
    const settlements = await deps.settlements.listActive(playerId);
    if (!house && settlements.length === 0) continue;
    const houseLabel = house ? `${account.name} (${house.id.slice(0, 8)})` : '– (bez rodu)';
    if (settlements.length === 0) {
      rows.push({
        account: account.email,
        house: houseLabel,
        village: '–',
        cell: '–',
        landscape: '–',
      });
    }
    for (const settlement of settlements) {
      const villages = await deps.villages.listBySettlement(settlement.id);
      const cell = settlement.worldCell;
      for (const village of villages.length > 0 ? villages : [null]) {
        rows.push({
          account: account.email,
          house: houseLabel,
          village: (village?.name ?? '– (bez vsi)') + (settlement.isSeat ? ' (sídlo)' : ''),
          cell: cell ? `${cell.x}, ${cell.y}` : 'odříznutá (mimo mapu světa)',
          landscape: landscapeLabel(settlement.premiumType, mapKind(settlement.skeleton)),
        });
      }
    }
  }
  return rows;
}

/** Nejvýš tolik let seed čeká, až ve vsi hosta vznikne domácnost k odchodu (`--co-village`). */
const CO_VILLAGE_MAX_YEARS = 20;

/**
 * Druhá ves hráče `guestId` na mapě sídelní vsi hráče `hostId` (`--co-village`): domácnost bez muže
 * rodu odejde z hostu i s obydlím. Čerstvě založená ves takovou domácnost nemá (zakladatelé jsou muži
 * rodu a jejich ženy), proto se ves hosta dopočítává po ročních krocích, dokud `carvablePersonOf`
 * nějakou nenajde (nejvýš `CO_VILLAGE_MAX_YEARS` let; nikdo nový nevzniká). Oba hráči pak dostanou
 * stejný posun času, aby jejich dny sedaly na dopočítaný den hosta (druhá ves začíná tamtéž).
 * Nenajde-li se domácnost, vrátí se prázdný seznam řádků a důvod; ves Kroka už je dopočtená, proto se
 * posun času prodlouží vždy. Správce se vypíná v `finally`.
 */
async function createCoVillage(
  deps: GameDeps,
  offsets: TimeOffsetRepository,
  hostId: string,
  guest: DevAccount,
  guestId: string,
  today: number,
): Promise<Row[]> {
  const seat = (await deps.settlements.listActive(hostId)).find((s) => s.isSeat);
  const hostVillage = seat ? (await deps.villages.listBySettlement(seat.id))[0] : undefined;
  if (!seat || !hostVillage) throw new Error('Sídelní ves hostu pro druhou ves chybí.');
  const landscape = settlementLandscape(seat, deps.landscapes);
  // bez správce nikdo další obydlí nepostaví a domácnosti bez muže rodu nevzniknou – na dobu
  // dopočtu ho zapne a po nalezení vypne (Krok hraje sám)
  const steward = { playerId: hostId, villageId: hostVillage.id, today, landscape };
  const on = await setSteward(deps, { ...steward, on: true });
  if (!on.ok) throw new Error(`Správce ve vsi Kroka: ${on.reason}`);
  let day = today;
  let years = 0;
  let personId: number | null = null;
  try {
    for (; years <= CO_VILLAGE_MAX_YEARS && day <= LAST_WORLD_DAY; years++, day += 365) {
      const host = await loadVillage(deps, { villageId: hostVillage.id, today: day, landscape });
      if (!host) throw new Error('Ves hostu zmizela.');
      personId = carvablePersonOf(host.state);
      if (personId !== null) break;
    }
  } finally {
    // správce se vypne i při chybě dopočtu (jinak by Krok zůstal se zapnutým správcem)
    const off = await setSteward(deps, { ...steward, today: day, on: false });
    if (!off.ok) console.error(`Správce ve vsi Kroka se nepodařilo vypnout: ${off.reason}`);
  }
  // Ves Kroka je už uložená ke dni `day` – posun času obou hráčů se prodlouží vždy, i když se
  // domácnost nenašla (jinak by Krok stál v budoucnosti a jeho akce by házely „ves je dopočítaná“).
  const shift = day - today;
  for (const playerId of [hostId, guestId]) await offsets.extend(playerId, shift, LAST_WORLD_DAY);
  if (personId === null) {
    console.log(
      `Druhá ves se nezaložila: ve vsi Kroka není ani po ${CO_VILLAGE_MAX_YEARS} letech domácnost bez muže rodu (ves dopočtena o ${shift} dní, posun času obou hráčů prodloužen).`,
    );
    return [];
  }
  console.log(
    `Druhá ves: ves Kroka dopočtena o ${years} let (${shift} dní), posun času obou hráčů.`,
  );
  const name = `${guest.name}ova druhá ves`;
  const added = await addCoVillage(deps, {
    hostVillageId: hostVillage.id,
    ownerId: guestId,
    name,
    personId,
    seed: deps.seeds.nextSeed(),
    today: day,
    landscape,
  });
  if (!added.ok) throw new Error(`Druhá ves: ${added.reason}`);
  const cell = seat.worldCell;
  return [
    {
      account: guest.email,
      house: guest.name,
      village: `${name} (druhá ves)`,
      cell: cell ? `${cell.x}, ${cell.y}` : '–',
      landscape: 'mapa vsi Kroka',
    },
  ];
}

function printTable(rows: readonly Row[]): void {
  const header: Row = {
    account: 'účet',
    house: 'rod',
    village: 'ves',
    cell: 'políčko',
    landscape: 'krajina',
  };
  const columns = Object.keys(header) as (keyof Row)[];
  const width = (column: keyof Row): number =>
    Math.max(...[header, ...rows].map((row) => [...row[column]].length));
  const line = (row: Row): string =>
    columns.map((column) => row[column].padEnd(width(column))).join(' | ');
  console.log(line(header));
  console.log(columns.map((column) => '-'.repeat(width(column))).join('-+-'));
  for (const row of rows) console.log(line(row));
}

// --- Hlavní běh ----------------------------------------------------------------------------------

/** Svět a databáze stejné jako ve webu a workeru – proměnné z prostředí mají přednost. */
function loadWebEnv(): void {
  const file = fileURLToPath(new URL('../.env.local', import.meta.url));
  if (existsSync(file)) process.loadEnvFile(file);
}

async function main(): Promise<void> {
  loadWebEnv();
  refuseInProduction();
  const reset = process.argv.includes('--reset');
  const dryRun = process.argv.includes('--dry-run');
  const coVillage = process.argv.includes('--co-village');
  const url = databaseUrl(process.env);
  const db = createDatabase(url);
  const { locks, close } = createPlayerLocks(url, 2);
  const deps = (): GameDeps =>
    createGameDeps(db, { landscapes: cachedLandscapes(64), pause: () => null, locks });
  try {
    const seed = worldSeed();
    console.log(`Testovací svět – databáze ${new URL(url).pathname.slice(1)}, seed světa ${seed}.`);

    // účty (i opakovaně – obnoví heslo a vývojový režim); v --dry-run jen ty, které už jsou
    const playerIds = new Map<string, string>();
    for (const account of ACCOUNTS) {
      if (dryRun) {
        const [found] = await db
          .select({ id: schema.user.id })
          .from(schema.user)
          .where(eq(schema.user.email, account.email));
        if (found) playerIds.set(account.email, found.id);
      } else {
        playerIds.set(account.email, await ensureDevAccount(db, account));
      }
    }

    const existing = await existingRows(deps(), playerIds);
    if (existing.length > 0 && !reset) {
      console.log('Testovací účty už rod nebo sídlo mají – nic nezakládám (znovu: -- --reset).');
      printTable(existing);
      return;
    }
    if (existing.length > 0 && !dryRun) {
      for (const account of ACCOUNTS) {
        const playerId = playerIds.get(account.email)!;
        const today = await todayOf(db, playerId);
        const done = await locks.run(playerId, () => resetAccount(deps(), playerId, today));
        if (done) console.log(`Rod účtu ${account.email} zrušen (Začít znovu).`);
      }
    }

    const skeleton = seatSkeleton(seed);
    const exclude = new Set<string>();
    const ownIds = new Set(playerIds.values());
    // vlastní mapy testovacích účtů se při --dry-run s existujícím rodem nepočítají jako cizí
    const occupied = (await deps().settlements.occupiedCells()).filter(
      (o) => !(dryRun && ownIds.has(o.ownerId)),
    );
    console.log('Vybírám políčka (brány světa, pásmo prémiových krajin) …');
    const krok = planKrok(skeleton, occupied, exclude);
    const counts = await deps().settlements.premiumTypeCounts();
    const rivals = planRivals(skeleton, occupied, exclude, krok, counts, playerIds);
    const houses = [krok, ...rivals];

    if (dryRun) {
      console.log('Jen výběr (--dry-run) – nic se nezapsalo.');
      printTable(
        houses.flatMap((plan) =>
          plan.villages.map((v, i) => ({
            account: plan.account.email,
            house: plan.account.name,
            village: i === 0 ? `${v.name} (sídlo)` : v.name,
            cell: `${v.map.cell.x}, ${v.map.cell.y}`,
            landscape: landscapeLabel(v.map.type, v.map.kind),
          })),
        ),
      );
      return;
    }

    const rows: Row[] = [];
    for (const plan of houses) {
      const playerId = playerIds.get(plan.account.email)!;
      const today = await todayOf(db, playerId);
      const stewardSeat = plan.account !== KROK;
      rows.push(
        ...(await locks.run(playerId, () =>
          createHouse(deps(), plan, playerId, today, stewardSeat),
        )),
      );
      console.log(`Rod ${plan.account.name}: ${plan.villages.length} vsí.`);
    }
    if (coVillage) {
      const krokId = playerIds.get(KROK.email)!;
      const first = RIVALS[0]!.account;
      const guestId = playerIds.get(first.email)!;
      const today = await todayOf(db, krokId);
      rows.push(
        ...(await locks.run(krokId, () =>
          createCoVillage(deps(), createTimeOffsetRepository(db), krokId, first, guestId, today),
        )),
      );
    }
    console.log(
      `Hotovo. Přihlášení jménem (krok, lumir, zaboj, slavoj), heslo v scripts/dev-account.ts.`,
    );
    printTable(rows);
  } finally {
    await close();
    await db.$client.end();
  }
}

await main();

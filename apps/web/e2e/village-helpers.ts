// Společné kroky e2e vsi (village.spec.ts, worker.spec.ts): hráč, krajina sídla, volná místa
// pro stavby spočítaná ze seedu krajiny stejnými pravidly jako ve hře, přímé čtení a zápis vsi.
import { expect, type Locator, type Page } from '@playwright/test';
import { Client } from 'pg';
import {
  VILLAGE_STATE_SQL_COLUMNS,
  readVillageState,
  updateVillageState,
  writeVillageState as writeStoredVillageState,
} from '@bohemia/db/village-state';
import {
  checkDwellingPlacement,
  dayIndexOf,
  getWorldState,
  checkPlotPlacement,
  manorPlotAt,
  continuationsOf,
  directionBetween,
  edgeCrossing,
  fieldPartsFromCells,
  finishTrail,
  generateLandscapeAttempt,
  transferPrecision,
  marchCellAt,
  marchCellCenter,
  marchGrid,
  marchArea,
  marchPathToEdge,
  marchReachable,
  mergeTidings,
  nearestPassable,
  obstaclesOf,
  planTrail,
  premiumTypeOf,
  startTrail,
  surfaceAt,
  tileCenterWorld,
  trailEntriesOf,
  trailExitsOf,
  villageGate,
  DISCOVERY_PREREQUISITE,
  type Direction8,
  type Discovery,
  type DwellingPlot,
  type RoadPoint,
  type Pos,
  type Landscape,
  type LayerVersions,
  type SkeletonSlice,
  type PlacementVillage,
  type Position,
  type TileCell,
  type VillageState,
} from '@bohemia/game';
import type { PlacementResult } from '../lib/scene/village-types';
import { TEST_DATABASE_URL } from '../playwright.config';
import { registerAndEnterGame } from './helpers';

export interface Seat {
  settlementId: string;
  seed: number;
  landscape: Landscape;
}

/** Mapa sídla pro přechod okrajem (`crossesTo`): políčko, krajina a stav vsi na ní. */
export interface CrossingMap {
  cell: { x: number; y: number };
  landscape: Landscape;
  state: VillageState;
}

/**
 * Dojde skupina z místa `pos` na mapě `from` k okraji a přejde na sousední mapu `to` (war.md –
 * Uvíznutí; plán 2026-11-16-dense-forest – Rozhodnutí 8: okrajem jen tam, kde je protějšek
 * okrajové buňky na sousední mapě průchozí)? Totéž jako náhradní cesta `planMoverLeg` – mřížky
 * pochodu obou map ve dni vsi `from` (bez os pokračování stezek – vsi v testech stezky nestaví).
 * Testy, které sídlo posunou na sousední políčko, si tak vyberou stranu, kde mapy navazují:
 * krajiny vznikly pro jiná políčka a hustý les na okraji je neprůchodný. S cílem `goal` na mapě
 * `to` jen do oblasti, odkud k němu cesta vede (jako `planMoverLeg` na mapě cíle – průvod do
 * hradiště vyrazí, jen když cesta vede až tam: Martin 17. 11. 2026, „Utéct do lesa“). Osy
 * pokračování stezek na mapě `to` (`trailAxes`) dá `continuations`.
 */
export function crossesTo(
  from: CrossingMap,
  pos: Pos,
  to: CrossingMap,
  goal?: Pos,
  continuations?: readonly (readonly RoadPoint[])[],
): boolean {
  const direction = directionBetween(from.cell, to.cell);
  if (direction === null) return false;
  const day = from.state.lastDay;
  const here = marchGrid(from.landscape, obstaclesOf(from.landscape), from.state, { day });
  const there = marchGrid(to.landscape, obstaclesOf(to.landscape), to.state, {
    day,
    ...(continuations ? { trailContinuations: continuations } : {}),
  });
  const near = goal === undefined ? -1 : nearestPassable(there, marchCellAt(there, goal), Infinity);
  const area = near < 0 ? 0 : marchArea(there, near);
  const path = marchPathToEdge(here, pos, direction, (c) => {
    const t = marchCellAt(there, edgeCrossing(from.cell, to.cell, marchCellCenter(here, c)));
    return there.pace[t]! > 0 && (goal === undefined || marchArea(there, t) === area);
  });
  return path !== null;
}

/**
 * Ves `state` s hotovou zemskou stezkou ve směru `direction` – zápis jako po letech práce (jako
 * obchod ve village.spec.ts), dostavěná den před `lastDay`: kusy ke kraji a pokračování na sousední
 * mapě platí až ode dne po dostavění (`edgePieces`, `continuationsOf`). Martin 17. 11. 2026 –
 * „Cestu otevře až stezka“: test, kterému náhodný hustý les cestu zavře, si ji otevře stezkou.
 * Nejde-li stezka postavit (`planTrail`), null.
 */
export function withTrail(
  state: VillageState,
  direction: Direction8,
  landscape: Landscape,
): VillageState | null {
  const obstacles = obstaclesOf(landscape);
  const day = state.lastDay;
  if (!planTrail(state, direction, day, landscape, obstacles).ok) return null;
  const next = startTrail(state, day, direction, landscape, obstacles);
  const trail = next.trails!.find((t) => t.direction === direction)!;
  const site = next.constructions.find((c) => c.trail === trail.id);
  if (site) finishTrail(next, site, day - 1);
  trail.builtDay = day - 1;
  next.constructions = next.constructions.filter((c) => c.trail !== trail.id);
  return next;
}

/** Osy pokračování hotových stezek vsi mapy `from` na mapě `to` – jako server (`continuationsOf`). */
export function trailAxes(from: CrossingMap, to: CrossingMap): readonly (readonly RoadPoint[])[] {
  const trailEntries = trailEntriesOf(to.cell, [
    { cell: from.cell, exits: trailExitsOf(from.state) },
  ]);
  const map = { landscape: to.landscape, obstacles: obstaclesOf(to.landscape), trailEntries };
  return continuationsOf(map, to.state, from.state.lastDay);
}

/**
 * Místo na louce `minR`–`maxR` m od `from` na mapě `map` (nejblíž středu pásma), odkud skupina dojde
 * k brance domova (`villageGate` – kam se vrací výjezd i tažení) po mřížce pochodu jako server.
 * Návrat cíl domů neposouvá a domů se nepřenese (Martin 17. 11. 2026 – „Vrátit se, kudy přišla“),
 * hustý les náhodné krajiny je neprůchodný – testy, které skupinu na návratu postaví zápisem, si tak
 * vyberou místo, odkud cesta domů vede (Martin 17. 11. 2026 – „Cestu otevře až stezka“: náhodně
 * odříznutá ves nesmí e2e rozbít).
 */
export function homeSpot(map: CrossingMap, from: Pos, minR: number, maxR: number): Pos {
  const l = map.landscape;
  const grid = marchGrid(l, obstaclesOf(l), map.state, { day: map.state.lastDay });
  const gate = villageGate(map.state, l);
  const half = (l.size * l.cellSizeM) / 2;
  let best: Pos | null = null;
  let bestScore = Infinity;
  for (let y = 0; y < l.size; y++) {
    for (let x = 0; x < l.size; x++) {
      if (surfaceAt(l, x, y) !== 'meadow') continue;
      const p = tileCenterWorld(l, x, y);
      if (Math.abs(p.x) > half - 120 || Math.abs(p.z) > half - 120) continue;
      const d = Math.hypot(p.x - from.x, p.z - from.z);
      if (d < minR || d > maxR) continue;
      const score = Math.abs(d - (minR + maxR) / 2);
      if (score < bestScore && marchReachable(grid, p, gate)) {
        bestScore = score;
        best = p;
      }
    }
  }
  if (!best) throw new Error('Na mapě není místo v potřebné vzdálenosti, odkud vede cesta domů.');
  return best;
}

export async function query<T extends object>(sql: string, params: unknown[]): Promise<T[]> {
  return withClient(async (client) => (await client.query<T>(sql, params)).rows);
}

/** Jedno spojení na testovací databázi (transakce pomocníků stavu vsi). */
async function withClient<T>(run: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

/**
 * Aktivní sídelní sídlo hráče s krajinou – stejně jako ji generuje server (seed a verze vrstev
 * z databáze, prémiový typ a výřez kostry – `settlementLandscape`). Sídla archivovaná restartem
 * hry se nepočítají.
 */
export async function seat(email: string): Promise<Seat> {
  const [row] = await query<{
    id: string;
    landscape_seed: number;
    layer_versions: LayerVersions;
    premium_type: string | null;
    skeleton: SkeletonSlice | null;
  }>(
    `SELECT s.id, s.landscape_seed, s.layer_versions, s.premium_type, s.skeleton
       FROM settlement s JOIN "user" u ON u.id = s.owner_id
      WHERE u.email = $1 AND s.is_seat AND s.archived_at IS NULL`,
    [email],
  );
  if (!row) throw new Error(`Hráč ${email} nemá sídlo.`);
  return {
    settlementId: row.id,
    seed: row.landscape_seed,
    // s prémiovým typem (sídla ho v testech dostávají – bez něj jiný terén, voda i hustý les, takže
    // `crossesTo` vybíral stranu podle jiné mřížky než server) a s výřezem kostry (pozvaný na řece
    // či stezce – verze `skeleton` bez výřezu by neprošla)
    // s přesností prohlížeče (výšky na cm): kontrola umístění v prohlížeči počítá z ní, takže místo
    // vybrané z plné přesnosti mohlo na hraně (rozdíl výšek 0,5 m) v prohlížeči neprojít
    landscape: transferPrecision(
      generateLandscapeAttempt(
        row.landscape_seed,
        row.layer_versions,
        // zaniklý typ (premium-landscapes.md – Kalibrace) server načte bez prémie (`premiumTypeOf`)
        premiumTypeOf(row.premium_type) ?? undefined,
        row.skeleton,
      ),
    ),
  };
}

/**
 * Druhá ves hráče na mapě vedle – sídlo na políčku o sloupec východně od sídla `settlementId` (nebo
 * na políčku `options.cell`) se stejnou krajinou (seed, verze vrstev i výřez kostry – verze `skeleton`
 * bez výřezu by krajinu nevygenerovala) a stav zkopírovaný z vsi sídla `settlementId` (jedna ves,
 * jedna mapa – migration.md). Pro přepínač vsí bez odchodu.
 */
export async function villageOnNextMap(
  settlementId: string,
  name: string,
  /**
   * Hráčovým mužem se stane vojvoda nové vsi – ta je pak jeho vlastní a v původní vsi (kopie
   * s vojvodou) hráč, který není senior, jen se dívá (seniorate.md – Seniorát). Bez toho je nová
   * ves cizí ves rodu.
   */
  options: { own?: boolean; cell?: { x: number; y: number } } = {},
): Promise<{ id: string; name: string }> {
  const [map] = await query<{ id: string }>(
    `INSERT INTO settlement (owner_id, landscape_seed, layer_versions, skeleton, grid_x, grid_y)
       SELECT owner_id, landscape_seed, layer_versions, skeleton, COALESCE($2::int, grid_x + 1),
              COALESCE($3::int, grid_y)
         FROM settlement WHERE id = $1
     RETURNING id`,
    [settlementId, options.cell?.x ?? null, options.cell?.y ?? null],
  );
  const [village] = await query<{ id: string; name: string }>(
    `INSERT INTO village (settlement_id, name, ${VILLAGE_STATE_SQL_COLUMNS})
       SELECT $2, $3, ${VILLAGE_STATE_SQL_COLUMNS} FROM village WHERE settlement_id = $1
     RETURNING id, name`,
    [settlementId, map!.id, name],
  );
  if (!village) throw new Error('Druhá ves nevznikla.');
  if (options.own) {
    const lordId = (await villageStateById(village.id)).dynasty?.lordId ?? null;
    await query(
      `UPDATE house SET lord_village_id = $1, lord_person_id = $3
       WHERE ended_at IS NULL AND player_id = (SELECT owner_id FROM settlement WHERE id = $2)`,
      [village.id, settlementId, lordId],
    );
  }
  return village;
}

/** Id vsi sídla (jedna ves, jedna mapa – migration.md). */
export async function villageIdOf(settlementId: string): Promise<string> {
  const [row] = await query<{ id: string }>(
    'SELECT id FROM village WHERE settlement_id = $1 ORDER BY created_at, id LIMIT 1',
    [settlementId],
  );
  if (!row) throw new Error('Ves není založená.');
  return row.id;
}

/** Uložený stav vsi podle id (kodek `@bohemia/db/village-state` – stav je v DB komprimovaný). */
export async function villageStateById(villageId: string): Promise<VillageState> {
  const state = await withClient((client) => readVillageState(client, villageId));
  if (!state) throw new Error(`Ves ${villageId} neexistuje.`);
  return state;
}

/** Uložený stav vsi sídla. */
export async function villageState(settlementId: string): Promise<VillageState> {
  return villageStateById(await villageIdOf(settlementId));
}

/** Ves sídla – id, jméno a uložený stav. */
export async function villageOf(
  settlementId: string,
): Promise<{ id: string; name: string; state: VillageState }> {
  const [row] = await query<{ id: string; name: string }>(
    'SELECT id, name FROM village WHERE settlement_id = $1 ORDER BY created_at, id LIMIT 1',
    [settlementId],
  );
  if (!row) throw new Error('Ves není založená.');
  return { ...row, state: await villageStateById(row.id) };
}

/**
 * Zeptá se na ves hned (háček dotazování) – po přímé změně uložené vsi. Dotaz sám jde až na
 * začátku dalšího herního dne (v pomalém světě testů nejpozději za 86 s).
 */
/**
 * Druh obydlí (Zemnice, Polozemnice, Srub) v rozcestníku mřížky staveb – otevře ho
 * tlačítkem Obydlí, je-li zavřený. Rozcestník zavře Escape.
 */
export async function dwellingVariant(page: Page, name: string): Promise<Locator> {
  const grid = page.getByTestId('build-grid');
  if ((await grid.getAttribute('data-group')) !== 'dwelling') {
    await grid.getByRole('button', { name: 'Obydlí', exact: true }).click();
  }
  return grid.getByRole('button', { name, exact: true });
}

/**
 * Druh posvátného místa (Modla, Svatyně, kostel) v rozcestníku Posvátná místa – otevře ho tlačítkem,
 * je-li zavřený. Rozcestník zavře Escape.
 */
export async function sacredVariant(page: Page, name: string): Promise<Locator> {
  const grid = page.getByTestId('build-grid');
  if ((await grid.getAttribute('data-group')) !== 'sacred-hub') {
    await grid.getByRole('button', { name: 'Posvátná místa', exact: true }).click();
  }
  return grid.getByRole('button', { name, exact: true });
}

/**
 * Řemeslo (Hrnčíř, Kovář, Rýžovník…) v rozcestníku Řemesla – otevře ho tlačítkem, je-li zavřený.
 * Rozcestník zavře Escape.
 */
export async function craftVariant(page: Page, name: string): Promise<Locator> {
  const grid = page.getByTestId('build-grid');
  if ((await grid.getAttribute('data-group')) !== 'craft-hub') {
    await grid.getByRole('button', { name: 'Řemesla', exact: true }).click();
  }
  return grid.getByRole('button', { name, exact: true });
}

export async function pollVillage(page: Page): Promise<void> {
  await page.evaluate(() => window.__bohemiaE2E!.pollVillage!());
}

/**
 * Uloží upravený stav vsi sídla (jako by ho zapsal server) – ukáže ho až další dotaz na ves
 * (`pollVillage`; sám by přišel až s dalším herním dnem).
 */
export async function writeVillageState(settlementId: string, state: VillageState): Promise<void> {
  await writeVillageStateById(await villageIdOf(settlementId), state);
}

/** Zapíše stav vsi podle id jako server (kodek, odvozené sloupce, souhrn; verze + 1). */
export async function writeVillageStateById(villageId: string, state: VillageState): Promise<void> {
  await withClient((client) => writeStoredVillageState(client, villageId, state));
}

/**
 * Atomická úprava uloženého stavu vsi podle id (náhrada `jsonb_set` – stav je v DB komprimovaný);
 * verze + 1 jako zápis serveru. Vrátí nový stav.
 */
export async function changeVillageStateById(
  villageId: string,
  change: (state: VillageState) => VillageState,
): Promise<VillageState> {
  return withClient((client) => updateVillageState(client, villageId, change));
}

/** Atomická úprava uloženého stavu vsi sídla. */
export async function changeVillageState(
  settlementId: string,
  change: (state: VillageState) => VillageState,
): Promise<VillageState> {
  return changeVillageStateById(await villageIdOf(settlementId), change);
}

/**
 * Ves ve světě zná novinku jen ze zprávy (docs/design/news.md – Objevy z ciziny): zpráva o novince
 * `discovery` dorazí v den `lastDay` – jako by ji přinesli kupci (s ní i předchůdkyně).
 */
export function withDiscoveryHeard(state: VillageState, discovery: Discovery): VillageState {
  return {
    ...state,
    tidings: mergeTidings(state.tidings, [{ kind: 'discovery', discovery }], state.lastDay).next,
  };
}

/**
 * Ves o novince `discovery` (ani o těch, které na ní stojí) zprávu nemá – nová ves zná, co v roce
 * založení zná cizina (news.md – Objevy z ciziny, bod 8), a ta už novinku znát může.
 */
export function withoutDiscovery(state: VillageState, discovery: Discovery): VillageState {
  const gone = (d: Discovery): boolean =>
    d === discovery || (DISCOVERY_PREREQUISITE[d] !== undefined && gone(DISCOVERY_PREREQUISITE[d]));
  return {
    ...state,
    tidings: (state.tidings ?? []).filter(
      (t) => t.fact.kind !== 'discovery' || !gone(t.fact.discovery),
    ),
  };
}

/**
 * Dostavěná zemnice zakladatelů – stav jako u vsí uložených dřív, než si ji osadníci stavěli
 * sami (obydlí s id domácnosti, stavba zmizí).
 */
export function withBuiltFirstDwelling(state: VillageState): VillageState {
  const site = state.constructions.find((c) => c.kind === 'dwelling' && c.dwellingId !== null);
  if (!site || site.dwellingId === null || site.position === null) return state;
  return {
    ...state,
    constructions: state.constructions.filter((c) => c !== site),
    dwellings: [
      {
        id: site.dwellingId,
        type: 'zemnice',
        builtDay: state.lastDay,
        condition: 1,
        position: site.position,
        // pozemek dvorce s dvorem (plot dvora se stavěl po zemnici – tady je hotový, `manorFence` pryč)
        ...(site.plot ? { plot: site.plot } : {}),
      },
      ...state.dwellings,
    ],
  };
}

/** Obdélník čtverců (políček) s levým horním čtvercem (x, y). */
export function block(x: number, y: number, width: number, height: number): TileCell[] {
  const cells: TileCell[] = [];
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) cells.push({ x: x + i, y: y + j });
  return cells;
}

/**
 * Pozemek dvorce (políčko domu a dvůr) k poloze domu z `villageSpots` – založení vsi ho potřebuje
 * k potvrzení umístění (trade.md – Dvůr od prvního dne).
 */
export const MANOR_PLOTS = new WeakMap<Position, DwellingPlot>();

/** Místa kolem bodu (x, z) po kružnicích – od nejbližšího. */
export function* around(x: number, z: number, maxR: number): Generator<Position> {
  for (let r = 0; r <= maxR; r += 6) {
    for (let a = 0; a < 12; a++) {
      const angle = (a / 12) * 2 * Math.PI;
      yield { x: x + r * Math.cos(angle), z: z + r * Math.sin(angle), rotation: 0 };
    }
  }
}

/**
 * Místo pro první zemnici u místa vsi, pole 3 × 2 čtverce (0,135 ha) vedle ní a pozemek pro
 * polozemnici (celé políčko, dům uprostřed), který nepřekáží ani jednomu (ani poli nic nevezme).
 */
export function villageSpots(l: Landscape): {
  dwelling: Position;
  cells: TileCell[];
  second: { position: Position; plot: DwellingPlot };
} {
  const site = tileCenterWorld(l, l.villageSite.x, l.villageSite.y);
  for (const point of around(site.x, site.z, 240)) {
    // dvorec od prvního dne (trade.md – Dvůr od prvního dne): zemnice stojí na středu políčka domu
    // a dvůr zabírá sousední políčko
    const manor = manorPlotAt(l, null, point);
    if (!manor?.check.position) continue;
    const dwelling = manor.check.position;
    MANOR_PLOTS.set(dwelling, manor.plot);
    const tile = manor.plot.cell;
    for (const [x, y] of [
      [tile.x + 1, tile.y - 1],
      [tile.x - 3, tile.y - 1],
      [tile.x - 1, tile.y + 1],
      [tile.x - 1, tile.y - 2],
    ] as const) {
      const cells = block(x, y, 3, 2);
      const withHouse: PlacementVillage = {
        dwellings: [{ type: 'zemnice', position: dwelling, plot: manor.plot }],
        constructions: [],
        parts: [],
      };
      if (!fieldPartsFromCells(l, withHouse, cells, [dwelling]).check.ok) continue;
      const village: PlacementVillage = { ...withHouse, parts: cells.map((cell) => ({ cell })) };
      for (let r = 1; r <= 8; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const plot: DwellingPlot = {
              cell: { x: tile.x + dx, y: tile.y + dy },
              variant: 'center',
            };
            const check = checkPlotPlacement(l, village, 'polozemnice', plot);
            // pozemek smí i na pole (zmenší ho) – test chce pole celé
            if (check.ok && check.position && check.takenLand.length === 0) {
              return { dwelling, cells, second: { position: check.position, plot } };
            }
          }
        }
      }
    }
  }
  throw new Error('V krajině není volné místo pro ves.');
}

export const readyScene = (page: Page): ReturnType<Page['locator']> =>
  page.locator('canvas[data-scene-ready="true"]');

/** Potvrdí běžící umisťování háčkem – naběhne, až je scéna připravená. */
export async function confirmPlacement(page: Page, result: PlacementResult): Promise<void> {
  await page.waitForFunction(
    () => typeof window.__bohemiaE2E?.confirmPlacement === 'function',
    null,
    {
      // pod zátěží stroje se scéna připravuje i přes minutu
      timeout: 120_000,
    },
  );
  await page.evaluate((r) => window.__bohemiaE2E!.confirmPlacement!(r), result);
}

/** Nový hráč s krajinou a připravenou scénou. */
export async function newPlayer(
  page: Page,
  prefix: string,
): Promise<{ email: string; seat: Seat }> {
  const email = await registerAndEnterGame(page, prefix);
  // Softwarové kreslení + načtení modelů pod zátěží stroje (víc souběžných e2e) přesáhlo 60 s.
  await expect(readyScene(page)).toBeVisible({ timeout: 150_000 });
  return { email, seat: await seat(email) };
}

/** Klik na dvorec ve scéně – panel dvorce s vylepšeními vsi. */
export async function openManor(page: Page, manor: { x: number; z: number }): Promise<Locator> {
  await page.keyboard.press('r');
  const panel = page.getByTestId('selection-panel');
  await expect
    .poll(
      async () => {
        const point = await page.evaluate(
          (p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z),
          manor,
        );
        if (!point) return null;
        await page.mouse.move(point.x - 3, point.y);
        await page.mouse.click(point.x, point.y);
        return panel.getByTestId('manor-upgrades').count();
      },
      { timeout: 60_000 },
    )
    .toBe(1);
  return panel;
}

/** Pojmenuje vojvodu v panelu jména před založením vsi (lord.md – Kde se jméno zadává). */
export async function nameLord(page: Page, name: string): Promise<void> {
  const panel = page.getByTestId('line-name-panel');
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await panel.getByTestId('line-name-input').fill(name);
  await panel.getByTestId('line-name-input').press('Enter');
  await expect(panel).toHaveCount(0);
}

/** Potvrdí umístění dvorce na místě domu `dwelling` (z `villageSpots`) – zakládá ves. */
export async function confirmManor(page: Page, dwelling: Position): Promise<void> {
  const plot = MANOR_PLOTS.get(dwelling);
  if (!plot) throw new Error('Místo dvorce neznám – polohu domu dává villageSpots.');
  await confirmPlacement(page, { kind: 'manor', position: dwelling, plot });
}

/**
 * Založí ves umístěním dvorce z mřížky staveb – nejdřív pojmenuje vojvodu (`lordName`; null
 * – vojvoda už jméno má).
 */
export async function found(
  page: Page,
  dwelling: Position,
  lordName: string | null = 'Bořivoj',
): Promise<void> {
  if (lordName !== null) await nameLord(page, lordName);
  await page.getByTestId('build-grid').getByRole('button', { name: 'Dvorec vojvody' }).click();
  await confirmManor(page, dwelling);
  // ves zakládají 4 lidé – v den založení se ale může narodit dítě, proto aspoň 4
  const people = page.getByTestId('village-people');
  // založení vsi je server action + dopočet – pod zátěží stroje trvá déle než 30 s
  await expect(people).toHaveText(/^\d+( \/ ≈ \d+)?$/, { timeout: 90_000 });
  await expect
    .poll(async () => Number.parseInt((await people.textContent()) ?? '', 10), { timeout: 90_000 })
    .toBeGreaterThanOrEqual(4);
}

/**
 * Jak daleko od sebe nová obydlí v testu stojí (m) – blíž by vyšší dům před staveništěm zakryl
 * kliknutí na staveniště (výběr paprskem bere stavbu nejblíž kameře).
 */
export const FREE_HOME_SPACING_M = 25;

/**
 * Volná místa pro zemnice u bodu (x, z) – každé projde kontrolou s předchozími obydlími a stojí
 * aspoň FREE_HOME_SPACING_M od nich.
 */
export function freeHomes(
  l: Landscape,
  near: Position,
  taken: readonly Position[],
  count: number,
): Position[] {
  const homes: Position[] = [];
  for (const spot of around(near.x, near.z, 240)) {
    const others = [...taken, ...homes];
    if (others.some((o) => Math.hypot(o.x - spot.x, o.z - spot.z) < FREE_HOME_SPACING_M)) continue;
    const village: PlacementVillage = {
      // dvorec s dvorem zabírá celý pozemek (dvě políčka) – `villageSpots` ho pamatuje v MANOR_PLOTS
      dwellings: [...taken, ...homes].map((position) => {
        const plot = MANOR_PLOTS.get(position);
        return { type: 'zemnice', position, ...(plot ? { plot } : {}) };
      }),
      constructions: [],
      parts: [],
    };
    if (!checkDwellingPlacement(l, village, 'zemnice', spot).ok) continue;
    homes.push(spot);
    if (homes.length === count) return homes;
  }
  throw new Error('U vsi není místo pro další zemnice.');
}

/**
 * Ves se dvěma domácnostmi – zakladatelé v dostavěné zemnici a mladý pár ve druhé zemnici vedle –
 * a zásobami; stav jako by ho uložil server.
 */
export async function twoHouseholds(s: Seat, near: Position): Promise<VillageState> {
  const state = withBuiltFirstDwelling(await villageState(s.settlementId));
  const [neighbour] = freeHomes(s.landscape, near, [near], 1);
  const home = state.nextId++;
  state.dwellings.push({
    id: home,
    type: 'zemnice',
    builtDay: state.lastDay,
    condition: 1,
    position: neighbour!,
  });
  const adultBorn = state.lastDay - Math.ceil(20 * 365.25);
  state.people.push(
    { id: state.nextId++, bornDay: adultBorn, dwellingId: home, sex: 'male' },
    { id: state.nextId++, bornDay: adultBorn, dwellingId: home, sex: 'female' },
  );
  state.storesKg = 1500;
  await writeVillageState(s.settlementId, state);
  return state;
}

/** Ctrl + A vybere všechna obydlí (jakmile dotaz na ves přinese obě) – panel víc obydlí. */
export async function selectAllDwellings(page: Page): Promise<ReturnType<Page['getByTestId']>> {
  const panel = page.getByTestId('selection-panel');
  await expect
    .poll(
      async () => {
        await page.mouse.move(10, 300);
        await page.keyboard.press('Control+A');
        return panel.getAttribute('data-kind', { timeout: 1000 }).catch(() => null);
      },
      // Ctrl+A zabere, až je scéna s obydlími nakreslená – pod zátěží stroje to trvá přes 20 s
      { timeout: 90_000 },
    )
    .toBe('dwellings');
  return panel;
}

/** Posune čas hráče tak, aby jeho dnešek byl `month`. `day`. příštího herního roku (accounts.md). */
export async function shiftPlayerTo(email: string, month: number, day: number): Promise<number> {
  const world = {
    startMs: Date.parse('2000-01-01T00:00:00+01:00'),
    endMs: Date.parse('2200-01-01T00:00:00+01:00'),
  };
  const now = getWorldState(Date.now(), world);
  if (now.status !== 'running') throw new Error('Testovací svět neběží.');
  const today = dayIndexOf(now.date);
  const target = dayIndexOf({ year: now.date.year + 1, month, day });
  await query(
    `INSERT INTO player_time_offset (player_id, offset_days)
     SELECT id, $2 FROM "user" WHERE email = $1
     ON CONFLICT (player_id) DO UPDATE SET offset_days = $2, updated_at = now()`,
    [email, target - today],
  );
  return target;
}

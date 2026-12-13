import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type { JourneyState } from '@bohemia/game';
import { E2E_ENV } from '../playwright.config';
import { useUniqueClientIp } from './helpers';
import {
  addVillagers,
  placedJourney,
  selectPeople,
  sendSelected,
  villageWithMen,
} from './journey-helpers';
import {
  changeVillageState,
  found,
  newPlayer,
  pollVillage,
  query,
  readyScene,
  villageSpots,
  villageStateById,
  villageIdOf,
  withBuiltFirstDwelling,
  type Seat,
} from './village-helpers';

// Obchod skupiny ve vsi (groups.md – Obchod skupiny ve vsi; plán 2026-12-11-group-trade – Úloha 8),
// hra s workerem: skupina vojvody A stojí na mapě vsi B (zápisem do bodu výjezdu), vojvoda je
// vybraný ve scéně cizí mapy. Test 1 – tlačítko Obchod (ikona vah) otevře dialog s cenami dne a
// nabídkou vsi B, A koupí obilí: po kroku workeru je jídlo ve skupině, rodu A ubylo mincí, vsi B
// přibylo, upozornění a kronika obou vsí. Test 2 – rod vsi ve válce: tlačítko zašedlé s důvodem;
// ves B není pán ani vazal A, ale vazal téhož pána (jídlo zdarma nedá nic) – Obchod koupí. Test 3 –
// rod nemá mince / nevejde se: Potvrdit zašedlé s důvodem u kurzoru, nic se nezmění. Snímek:
// `E2E_SHOTS_DIR`.

const WORKER_DIR = path.join(import.meta.dirname, '../../worker');
const SHOTS = process.env['E2E_SHOTS_DIR'];
let worker: ChildProcess | null = null;
let output = '';
let exited: Promise<number | null> = Promise.resolve(null);

test.describe.configure({ mode: 'serial', timeout: 900_000 });

test.beforeAll(async () => {
  await query('TRUNCATE "user" CASCADE', []);
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/main.ts'], {
    cwd: WORKER_DIR,
    env: { ...process.env, ...E2E_ENV, WORKER_IDLE_MS: '300', WORKER_LOG: 'info' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  worker = child;
  exited = new Promise((resolve) => child.once('exit', (code) => resolve(code)));
  child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
  await expect.poll(() => output, { timeout: 30_000 }).toContain('start –');
});

test.afterAll(async () => {
  if (!worker) return;
  worker.kill('SIGCONT');
  worker.kill('SIGTERM');
  const code = await Promise.race([
    exited,
    new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 30_000)),
  ]);
  if (code === 'timeout') worker.kill('SIGKILL');
  expect(code, output).toBe(0);
});

/** Stav běžící výpravy hráče ze sídla `settlementId` (kontrolní bod); žádná – null. */
async function journeyOf(settlementId: string): Promise<JourneyState | null> {
  const [row] = await query<{ state: JourneyState }>(
    `SELECT c.state FROM journey j
       JOIN journey_checkpoint c ON c.journey_id = j.id
       JOIN settlement s ON s.owner_id = j.player_id
     WHERE s.id = $1 AND j.status = 'active'`,
    [settlementId],
  );
  return row?.state ?? null;
}

/** Jídlo na cestu (kg), které nesou lidé výpravy. */
async function carriedFoodKg(settlementId: string): Promise<number> {
  const s = await journeyOf(settlementId);
  return (s?.members ?? []).reduce((sum, m) => sum + (m.foodKg ?? 0), 0);
}

/** Políčko sídla na mapě světa. */
async function cellOf(settlementId: string): Promise<{ x: number; y: number }> {
  const [cell] = await query<{ x: number; y: number }>(
    'SELECT grid_x AS x, grid_y AS y FROM settlement WHERE id = $1',
    [settlementId],
  );
  return cell!;
}

/** Počet záměrů Obchodu ve výpravě hráče ze sídla `settlementId`. */
async function tradeIntents(settlementId: string): Promise<number> {
  const [row] = await query<{ n: number }>(
    `SELECT count(*)::int AS n FROM journey_intent i
       JOIN journey j ON j.id = i.journey_id
       JOIN settlement s ON s.owner_id = j.player_id
     WHERE s.id = $1 AND i.body->>'kind' = 'trade'`,
    [settlementId],
  );
  return row?.n ?? 0;
}

/** Těla schránky vsi `villageId` druhu `kind`. */
async function inboxOf(
  villageId: string,
  kind: string,
): Promise<{ coins?: number; take?: unknown }[]> {
  const rows = await query<{ body: Record<string, unknown> }>(
    `SELECT body FROM village_inbox WHERE village_id = $1 AND body->>'kind' = $2 ORDER BY seq`,
    [villageId, kind],
  );
  return rows.map((r) => r.body as { coins?: number; take?: unknown });
}

/** Živý rod hráče ze sídla `settlementId`. */
async function houseOf(settlementId: string): Promise<string> {
  const [row] = await query<{ id: string }>(
    `SELECT id FROM house WHERE ended_at IS NULL
       AND player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
    [settlementId],
  );
  return row!.id;
}

interface Scene {
  ctxs: BrowserContext[];
  a: Page;
  b: Page;
  A: Awaited<ReturnType<typeof villageWithMen>>;
  seatB: Seat;
  villageA: string;
  villageB: string;
}

/**
 * Hráč A (vojvoda, dva muži a dva vesničané, `coinsA` mincí) a hráč B (ves s obilím na prodej);
 * skupina A (zápisem do bodu výjezdu) stojí na mapě B a scéna A ukazuje cizí mapu s vybraným vojvodou.
 */
async function groupAtNeighbour(browser: Browser, prefix: string, coinsA: number): Promise<Scene> {
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.route('**/models/**', (route) => route.abort());
  // hráči po sobě – souběžné umístění dvou sídel na mapu světa může zvolit totéž políčko
  const A = await villageWithMen(a, `${prefix}a`, 'Bořivoj');
  const { seat: seatB } = await newPlayer(b, `${prefix}b`);
  const dwellingB = villageSpots(seatB.landscape).dwelling;
  await found(b, dwellingB, 'Vratislav');
  // ves B má obilí nad pojistku (nabízí ho na trhu), A mince a dva vesničané do výpravy
  await changeVillageState(seatB.settlementId, (st) => ({
    ...withBuiltFirstDwelling(st),
    storesKg: 5000,
    coins: 100,
  }));
  await changeVillageState(A.seat.settlementId, (st) => ({ ...st, coins: coinsA }));
  const villagersA = await addVillagers(A.seat.settlementId, 2);
  const cellB = await cellOf(seatB.settlementId);

  await pollVillage(a);
  await selectPeople(a, [A.lordId, ...A.menIds, ...villagersA]);
  await sendSelected(a, { x: A.dwelling.x + 45, z: A.dwelling.z });
  // skupina na mapě B 40 m od domu B; čeká se, až worker zápis převezme (`placedJourney`)
  const start = { x: dwellingB.x + 40, z: dwellingB.z };
  const placed = { tick: null as number | null };
  await expect
    .poll(() => placedJourney(A.seat.settlementId, cellB, start, placed), {
      timeout: 180_000,
      intervals: [2000],
    })
    .toBe(true);

  // portrét v liště přepne scénu na mapu vojvody (vojvoda vybraný)
  const foreign = a.getByTestId('foreign-scene');
  await expect
    .poll(
      async () => {
        if ((await foreign.count()) === 0) await a.getByTestId('lord-away-badge').click();
        return foreign.getAttribute('data-cell', { timeout: 5000 }).catch(() => null);
      },
      { timeout: 90_000, intervals: [3000] },
    )
    .toBe(`${cellB.x},${cellB.y}`);
  await expect(readyScene(a)).toBeVisible({ timeout: 150_000 });
  return {
    ctxs,
    a,
    b,
    A,
    seatB,
    villageA: await villageIdOf(A.seat.settlementId),
    villageB: await villageIdOf(seatB.settlementId),
  };
}

/** Otevře dialog Obchod a počká na ceny dne a nabídku vsi. */
async function openTrade(a: Page): Promise<ReturnType<Page['getByTestId']>> {
  const button = a.getByTestId('expedition-trade');
  await expect(button).toBeEnabled({ timeout: 90_000 });
  await button.click();
  const dialog = a.getByTestId('group-trade');
  await expect(dialog.getByTestId('group-trade-prices')).toBeVisible({ timeout: 60_000 });
  await expect(dialog.getByTestId('group-trade-want-grain')).toBeVisible();
  return dialog;
}

/** Text popisku (důvodu) u prvku – popisek je v obalu `tooltip-host`. */
const tipOf = (page: Page, testId: string): ReturnType<Page['locator']> =>
  page.getByTestId(testId).locator('xpath=ancestor::span[contains(@class,"tooltip-host")][1]');

test('Obchod skupiny: nákup obilí od cizí vsi, mince rodu, upozornění a kronika', async ({
  browser,
}) => {
  const { ctxs, a, A, villageA, villageB } = await groupAtNeighbour(browser, 'obchoda', 500);
  const foodBefore = await carriedFoodKg(A.seat.settlementId);

  const dialog = await openTrade(a);
  // 30 kg obilí (krok 10 kg) – rod platí, rozdíl v mincích je vidět
  const plus = dialog.getByTestId('group-trade-want-grain-plus');
  for (let i = 0; i < 3; i++) await plus.click();
  await expect(dialog.getByTestId('group-trade-want-grain-count')).toHaveText('30');
  await expect(dialog.getByTestId('group-trade-diff')).toHaveAttribute('data-payer', 'house');
  if (SHOTS) {
    await a.screenshot({ path: `${SHOTS}/obchod-skupiny.png`, scale: 'css' });
  }
  await dialog.getByTestId('group-trade-confirm').click();
  await expect(dialog).toHaveCount(0);

  // krok workeru provede záměr: jídlo je ve skupině, upozornění
  await expect
    .poll(() => carriedFoodKg(A.seat.settlementId), { timeout: 240_000, intervals: [2000] })
    .toBeGreaterThanOrEqual(foodBefore + 30);
  await expect(a.getByText(/^Skupina obchodovala – koupila .*rod zaplatil .*\.$/)).toBeVisible({
    timeout: 60_000,
  });

  // schránky vsí: rodu A ubyla mince (`group-trade-paid`, domovská ves), vsi B zboží a mince
  // (`group-trade` – mince přibudou, kronika se zapíše při dopočtu dne; v testu trvá herní den ≈ 4,8 h,
  // takže zpracování schránky hlídají testy jádra)
  const [paid] = await inboxOf(villageA, 'group-trade-paid');
  expect(paid?.coins).toBeGreaterThan(0);
  const [hosted] = await inboxOf(villageB, 'group-trade');
  expect(hosted).toMatchObject({ take: { grain: 30 } });
  expect(hosted?.coins).toBe(paid?.coins);
  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

test('Obchod skupiny: ves ve válce – Odvoz; vazal téhož pána – jídlo zdarma nic, Obchod koupí', async ({
  browser,
}) => {
  const { ctxs, a, A, seatB } = await groupAtNeighbour(browser, 'obchodv', 500);
  // A i B jsou vazalové téhož pána C (zápisem dohod) – navzájem pán ani vazal nejsou
  const ctxC = await browser.newContext();
  await useUniqueClientIp(ctxC);
  ctxs.push(ctxC);
  const { seat: seatC } = await newPlayer(await ctxC.newPage(), 'obchodvc');
  const [houseA, houseB, houseC] = await Promise.all([
    houseOf(A.seat.settlementId),
    houseOf(seatB.settlementId),
    houseOf(seatC.settlementId),
  ]);
  for (const vassal of [houseA, houseB]) {
    await query(
      `INSERT INTO vassalage (lord_house_id, vassal_house_id, origin, since_at, since_day)
       VALUES ($1, $2, 'negotiation', now(), 1)`,
      [houseC, vassal],
    );
  }
  const foodBefore = await carriedFoodKg(A.seat.settlementId);
  // válka rodů A a B (zápisem): Obchod je Odvoz – Dáš prázdná (building-capture.md – Rozhodnutí
  // plánu 12; dřív zašedlé tlačítko)
  const today = (await journeyOf(A.seat.settlementId))!.day;
  await query(
    `INSERT INTO war (house_low, house_high, how, started_at, started_day, last_clash_day)
     VALUES (LEAST($1::uuid, $2::uuid), GREATEST($1::uuid, $2::uuid), 'ambush', now(), $3, $3)`,
    [houseA, houseB, today],
  );
  const button = a.getByTestId('expedition-trade');
  const dialogs = a.getByTestId('group-trade');
  const odvoz = dialogs.getByTestId('group-take');
  // Esc zavře dialog (a zruší výběr) – vojvodu vybere znovu odznak
  const closeDialog = async (): Promise<void> => {
    await a.keyboard.press('Escape');
    await expect(dialogs).toHaveCount(0);
    await a.getByTestId('lord-away-badge').click();
  };
  await expect
    .poll(
      async () => {
        if ((await odvoz.count()) > 0) return true;
        // obchod otevřený, než výprava o válce věděla – zavřít a zkusit znovu
        if ((await dialogs.count()) > 0) await closeDialog();
        else if (await button.isEnabled().catch(() => false)) await button.click();
        return false;
      },
      { timeout: 120_000, intervals: [2000] },
    )
    .toBe(true);
  await expect(
    dialogs.locator('[data-testid^="group-trade-give-"][data-testid$="-count"]'),
  ).toHaveCount(0);
  await closeDialog();

  // mír (válka skončí) – Obchod se odemkne a koupí; jídlo zdarma od vazala téhož pána nepřišlo
  await query(`UPDATE war SET status = 'peace', ended_at = now() WHERE status = 'active'`, []);
  // tlačítko je aktivní v obou režimech – Odvoz otevřený, než výprava o míru věděla, zavřít a znovu
  await expect
    .poll(
      async () => {
        if ((await dialogs.getByTestId('group-trade-prices').count()) > 0) return true;
        if ((await dialogs.count()) > 0) await closeDialog();
        else if (await button.isEnabled().catch(() => false)) await button.click();
        return false;
      },
      { timeout: 120_000, intervals: [2000] },
    )
    .toBe(true);
  const dialog = dialogs;
  await expect(dialog.getByTestId('group-trade-want-grain')).toBeVisible();
  expect(await carriedFoodKg(A.seat.settlementId)).toBe(foodBefore);
  const plus = dialog.getByTestId('group-trade-want-grain-plus');
  await plus.click();
  await expect(dialog.getByTestId('group-trade-confirm')).toBeEnabled();
  await dialog.getByTestId('group-trade-confirm').click();
  await expect
    .poll(() => carriedFoodKg(A.seat.settlementId), { timeout: 240_000, intervals: [2000] })
    .toBeGreaterThanOrEqual(foodBefore + 10);
  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

test('Obchod skupiny: rod nemá mince a nevejde se – Potvrdit zašedlé s důvodem, nic se nezmění', async ({
  browser,
}) => {
  const { ctxs, a, A, villageA } = await groupAtNeighbour(browser, 'obchodm', 0);
  const foodBefore = await carriedFoodKg(A.seat.settlementId);

  // bez mincí: koupě obilí nejde
  let dialog = await openTrade(a);
  await dialog.getByTestId('group-trade-want-grain-plus').click();
  const confirm = dialog.getByTestId('group-trade-confirm');
  await expect(confirm).toBeDisabled();
  await expect(tipOf(a, 'group-trade-confirm')).toContainText('Rod na to nemá mince.');
  await a.keyboard.press('Escape');

  // s mincemi, ale víc, než skupina unese: Skupina to neunese.
  await changeVillageState(A.seat.settlementId, (st) => ({ ...st, coins: 100_000 }));
  await expect
    .poll(async () => (await villageStateById(villageA)).coins ?? 0, { timeout: 30_000 })
    .toBe(100_000);
  await expect(a.getByTestId('group-trade')).toHaveCount(0);
  dialog = await openTrade(a);
  const plus = dialog.getByTestId('group-trade-want-grain-plus');
  for (let i = 0; i < 40 && (await plus.isEnabled()); i++) await plus.click();
  await expect(dialog.getByTestId('group-trade-confirm')).toBeDisabled();
  await expect(tipOf(a, 'group-trade-confirm')).toContainText('Skupina to neunese.');

  // nic se nezměnilo: žádný záměr, jídlo skupiny stejné
  expect(await tradeIntents(A.seat.settlementId)).toBe(0);
  expect(await carriedFoodKg(A.seat.settlementId)).toBe(foodBefore);
  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

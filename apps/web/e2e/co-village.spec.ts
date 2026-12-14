import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { carvablePersonOf, carveCoVillage, mapPart, type Position } from '@bohemia/game';
import { VILLAGE_STATE_SQL_COLUMNS } from '@bohemia/db/village-state';
import { E2E_ENV } from '../playwright.config';
import { registerAndEnterGame, useUniqueClientIp } from './helpers';
import { screenOfVisible } from './journey-helpers';
import {
  found,
  newPlayer,
  query,
  readyScene,
  twoHouseholds,
  villageOf,
  villageSpots,
  villageStateById,
  writeVillageStateById,
} from './village-helpers';

// Dvě vsi dvou hráčů na jedné mapě (plán Dobytí vsi, fáze 2 – Úloha 15b), hra s workerem. Druhá ves
// vznikne jen vývojově: domácnost hostu odejde do druhého sídla na jeho mapě (`carveCoVillage`).
// Worker obě vsi dopočítá společně, druhý hráč vidí svou ves v přepínači a obydlí hostu ve scéně.

const WORKER_DIR = path.join(import.meta.dirname, '../../worker');
let worker: ChildProcess | null = null;
let output = '';
let exited: Promise<number | null> = Promise.resolve(null);

test.describe.configure({ mode: 'serial', timeout: 600_000 });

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
  worker.kill('SIGTERM');
  const code = await Promise.race([
    exited,
    new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 30_000)),
  ]);
  if (code === 'timeout') worker.kill('SIGKILL');
  expect(code, output).toBe(0);
});

test.beforeEach(async ({ context, page }) => {
  await useUniqueClientIp(context);
  await page.route('**/models/**', (route) => route.abort());
});

/** Posune herní čas hráče `email` o `days` dní (dev skok v čase). */
async function shiftDays(email: string, days: number): Promise<void> {
  await query(
    `INSERT INTO player_time_offset (player_id, offset_days)
     SELECT id, $2 FROM "user" WHERE email = $1
     ON CONFLICT (player_id) DO UPDATE
       SET offset_days = player_time_offset.offset_days + $2, updated_at = now()`,
    [email, days],
  );
}

test('obě vsi se dopočítávají a zobrazí', async ({ page, browser }) => {
  // hostitel: ves se dvěma domácnostmi (mladý pár ve druhém obydlí smí odejít)
  const host = await newPlayer(page, 'hostitel');
  const spots = villageSpots(host.seat.landscape);
  await found(page, spots.dwelling, 'Bořivoj');
  const hostState = await twoHouseholds(host.seat, spots.dwelling);
  const hostVillage = await villageOf(host.seat.settlementId);
  const firstDwelling = hostState.dwellings[0]!.position as Position;

  // druhý hráč (vlastní okno) – jeho druhé sídlo leží na mapě hostitele
  const context = await browser.newContext();
  await useUniqueClientIp(context);
  const guestPage = await context.newPage();
  await guestPage.route('**/models/**', (route) => route.abort());
  const guestEmail = await registerAndEnterGame(guestPage, 'host-druhy');
  // Surové SQL zrcadlí `createCoSettlement` a `villages.create`: e2e jede proti už běžícímu serveru
  // a workeru, takže portům nesáhne – sídlo kopíruje krajinu mapy hostitele, ves vznikne ze stavu hostitele.
  const [coSettlement] = await query<{ id: string }>(
    `INSERT INTO settlement (owner_id, landscape_seed, weather_seed, layer_versions, skeleton,
                             grid_x, grid_y, local_x, local_y, map_settlement_id)
       SELECT (SELECT id FROM "user" WHERE email = $2), landscape_seed, weather_seed,
              layer_versions, skeleton, grid_x, grid_y, local_x, local_y, id
         FROM settlement WHERE id = $1
     RETURNING id`,
    [host.seat.settlementId, guestEmail],
  );
  const [coRow] = await query<{ id: string }>(
    `INSERT INTO village (settlement_id, name, ${VILLAGE_STATE_SQL_COLUMNS})
       SELECT $2, 'Druhá ves', ${VILLAGE_STATE_SQL_COLUMNS} FROM village WHERE id = $1
     RETURNING id`,
    [hostVillage.id, coSettlement!.id],
  );
  const guestVillageId = coRow!.id;
  const personId = carvablePersonOf(hostVillage.state);
  expect(personId).not.toBeNull();
  const pair = carveCoVillage(hostVillage.state, {
    hostVillageId: hostVillage.id,
    guestVillageId,
    personId: personId!,
    seed: 4242,
  });
  await writeVillageStateById(hostVillage.id, pair.host);
  await writeVillageStateById(guestVillageId, pair.guest);
  const startDay = pair.host.lastDay;

  // oba hráči skočí o 3 dny – worker dopočte dvojici pod zámky obou pánů
  await shiftDays(host.email, 3);
  await shiftDays(guestEmail, 3);
  await expect
    .poll(
      async () => {
        const a = await villageStateById(hostVillage.id);
        const b = await villageStateById(guestVillageId);
        return a.lastDay === b.lastDay && a.lastDay >= startDay + 3;
      },
      { timeout: 300_000, intervals: [2000], message: output },
    )
    .toBe(true);
  const a = await villageStateById(hostVillage.id);
  const b = await villageStateById(guestVillageId);
  expect(mapPart(b)).toEqual(mapPart(a));
  expect(a.mapShare).toEqual({ villageId: hostVillage.id, host: true });
  expect(b.mapShare).toEqual({ villageId: guestVillageId, host: false });

  // druhý hráč vidí svou ves v přepínači a obydlí hostitele ve scéně (klik = panel cizí budovy)
  await guestPage.reload();
  await expect(readyScene(guestPage)).toBeVisible({ timeout: 150_000 });
  await guestPage.getByTestId('village-name').click();
  const list = guestPage.getByTestId('village-list');
  await expect(list.locator(`[data-village="${guestVillageId}"]`)).toContainText('Druhá ves');
  await list.locator(`[data-village="${guestVillageId}"] [data-testid="village-select"]`).click();
  await expect(readyScene(guestPage)).toBeVisible({ timeout: 150_000 });
  await expect
    .poll(
      async () => {
        const point = await screenOfVisible(guestPage, firstDwelling);
        await guestPage.mouse.click(point.x, point.y);
        return guestPage.getByTestId('neighbour-dwelling-panel').count();
      },
      { timeout: 120_000, intervals: [2000] },
    )
    .toBe(1);
  await context.close();
});

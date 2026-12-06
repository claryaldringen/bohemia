import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import type { JourneyState } from '@bohemia/game';
import { E2E_ENV } from '../playwright.config';
import { useUniqueClientIp } from './helpers';
import { addVillagers, placeJourney, selectPeople, sendSelected } from './journey-helpers';
import {
  changeVillageState,
  found,
  newPlayer,
  pollVillage,
  query,
  villageSpots,
  withBuiltFirstDwelling,
} from './village-helpers';

// Panel hlídky (patrols.md – Co hráč vidí, Rozhraní hlídky; plán 2026-12-05-patrols – Úloha 8), hra
// s workerem: jedoucí skupina rozcestník Stráž nemá, stojící (postavená zápisem bodu výpravy) ho má
// vedle Domů a teprve klik na něj ukáže řádky dovnitř a ven (bez lidí hlídky a mýta);
// závora dovnitř a šipka poplatku pošlou příkaz `patrol`, který worker zapíše do bodu výpravy.
// Snímek panelu: `E2E_SHOTS_DIR` (jinak se nepořizuje).

const WORKER_DIR = path.join(import.meta.dirname, '../../worker');
let worker: ChildProcess | null = null;
let output = '';
let exited: Promise<number | null> = Promise.resolve(null);

test.describe.configure({ mode: 'serial', timeout: 300_000 });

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

/** Bod běžící výpravy hráče ze sídla `settlementId` (kontrolní bod). */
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

test('hlídka: jedoucí skupina panel nemá, stojící nastaví závoru dovnitř a poplatek do bodu výpravy', async ({
  page,
}) => {
  const { seat: s } = await newPlayer(page, 'hlidka');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling, 'Bořivoj');
  await changeVillageState(s.settlementId, (st) => withBuiltFirstDwelling(st));
  const [id] = await addVillagers(s.settlementId, 1);
  await pollVillage(page);

  // výprava jednoho člověka – jde, panel hlídky nemá
  const to = { x: spots.dwelling.x + 45, z: spots.dwelling.z };
  await selectPeople(page, [id!]);
  await sendSelected(page, to);
  const guide = page.getByTestId('expedition-patrol');
  const panel = page.getByTestId('patrol-panel');
  await expect(guide).toHaveCount(0);

  // podvržený bod: skupina stojí u cíle (worker mezitím ukládá svůj stav – zápis se opakuje);
  // rozcestník Stráž stojí hned vedle Domů, nastavení hlídky až po kliknutí (Martin 6. 12. 2026)
  await expect
    .poll(
      async () => {
        const cell = (await journeyOf(s.settlementId))?.groups[0]?.cell;
        if (cell) await placeJourney(s.settlementId, cell, to);
        return guide.isVisible();
      },
      { timeout: 120_000, intervals: [2000] },
    )
    .toBe(true);
  await expect(page.getByTestId('expedition-home')).toBeVisible();
  await expect(panel).toHaveCount(0);
  await guide.click();
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId('patrol-inward')).toBeVisible();
  await expect(panel.getByTestId('patrol-outward')).toBeVisible();
  await expect(page.getByTestId('patrol-people')).toHaveCount(0);
  await expect(page.locator('[data-testid^="patrol-toll"]')).toHaveCount(0);
  await expect(panel.getByTestId('patrol-inward-up')).toBeDisabled();

  // závora dovnitř, pak šipka poplatku (+1)
  const guard = panel.getByTestId('patrol-inward-blocked');
  await guard.click();
  await expect(guard).toHaveAttribute('aria-pressed', 'true');
  const up = panel.getByTestId('patrol-inward-up');
  await expect(up).toBeEnabled({ timeout: 30_000 });
  await up.click();
  await expect(panel.getByTestId('patrol-inward-fee')).toHaveText('1');

  // worker zapíše nastavení do bodu výpravy; panel ho pak ukazuje ze serveru
  await expect
    .poll(async () => (await journeyOf(s.settlementId))?.parties[0]?.patrol ?? null, {
      timeout: 120_000,
      intervals: [1000],
    })
    .toEqual({
      inward: { blocked: true, feeCoins: 1, ownPass: true },
      outward: { blocked: false, feeCoins: 0, ownPass: true },
    });
  await expect(panel.getByTestId('patrol-inward-fee')).toHaveText('1');
  await expect(guard).toHaveAttribute('aria-pressed', 'true');

  const dir = process.env['E2E_SHOTS_DIR'];
  if (dir) {
    await page.mouse.move(0, 0);
    await page
      .getByTestId('selection-panel')
      .screenshot({ path: path.join(dir, 'patrol-panel.png'), scale: 'css' });
  }
});

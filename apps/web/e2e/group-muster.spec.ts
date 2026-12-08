import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import type { JourneyState } from '@bohemia/game';
import { E2E_ENV } from '../playwright.config';
import { useUniqueClientIp } from './helpers';
import { addVillagers, journeyScene, selectPeople, sendSelected } from './journey-helpers';
import {
  changeVillageState,
  found,
  newPlayer,
  pollVillage,
  query,
  readyScene,
  villageIdOf,
  villageOnNextMap,
  villageSpots,
  withBuiltFirstDwelling,
} from './village-helpers';

// Lidé z víc vsí ve skupině (groups.md – bod 12b; plán 2026-12-06-groups – Úloha B9), hra
// s workerem: hráč pošle lidi první vsi, přepne ves, pošle lidi druhé – jsou v jedné výpravě hráče;
// Domů dovede lidi druhé vsi do jejich vsi a ostatní jdou dál.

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

test('lidé dvou vsí v jedné výpravě hráče: druhá ves přidá své lidi, Domů je vrátí do jejich vsi', async ({
  page,
}) => {
  const { seat: s } = await newPlayer(page, 'sraz');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling, 'Bořivoj');
  await changeVillageState(s.settlementId, (st) => withBuiltFirstDwelling(st));
  const fromA = await addVillagers(s.settlementId, 2);
  const lhota = await villageIdOf(s.settlementId);
  await pollVillage(page);
  await selectPeople(page, fromA);
  await sendSelected(page, { x: spots.dwelling.x + 45, z: spots.dwelling.z });

  // druhá ves hráče na mapě vedle (kopie první – stejná krajina, nová čísla vesničanů)
  const brod = await villageOnNextMap(s.settlementId, 'Brod', { own: true });
  const [row] = await query<{ settlement_id: string }>(
    'SELECT settlement_id FROM village WHERE id = $1',
    [brod.id],
  );
  const fromB = await addVillagers(row!.settlement_id, 2);
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('village-name').click();
  const list = page.getByTestId('village-list');
  await list.locator(`[data-village="${brod.id}"] [data-testid="village-select"]`).click();
  await expect(page.getByTestId('village-name')).toHaveText('Brod', { timeout: 30_000 });
  await expect(readyScene(page)).toBeVisible({ timeout: 60_000 });
  await selectPeople(page, fromB);
  await sendSelected(page, { x: spots.dwelling.x + 45, z: spots.dwelling.z });

  // jedna běžící výprava hráče s lidmi obou vsí a domovem Brodu
  const running = (): Promise<{ state: JourneyState }[]> =>
    query<{ state: JourneyState }>(
      `SELECT c.state FROM journey j JOIN journey_checkpoint c ON c.journey_id = j.id
       WHERE j.status = 'active' AND j.player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
      [s.settlementId],
    );
  const villagesOf = (state: JourneyState | undefined): string[] =>
    [...new Set((state?.members ?? []).map((m) => m.ref.villageId))].sort();
  await expect
    .poll(
      async () => {
        const rows = await running();
        return rows.length === 1 && rows[0]!.state.homes?.[brod.id] !== undefined
          ? villagesOf(rows[0]!.state)
          : [];
      },
      { timeout: 120_000, intervals: [2000] },
    )
    .toEqual([lhota, brod.id].sort());
  // ve scéně Brodu je skupina Brodu (výprava hráče patří i Brodu)
  await expect
    .poll(async () => (await journeyScene(page)).riders.filter((r) => r.own).length, {
      timeout: 60_000,
    })
    .toBeGreaterThanOrEqual(2);

  // Domů lidem Brodu – dojdou do Brodu, lidé Lhoty jsou ve výpravě dál
  await page.getByTestId('expedition-home').click();
  await expect
    .poll(async () => villagesOf((await running())[0]?.state), {
      timeout: 240_000,
      intervals: [3000],
    })
    .toEqual([lhota]);
});

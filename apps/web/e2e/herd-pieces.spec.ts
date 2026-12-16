import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { tileCenterWorld, type JourneyState } from '@bohemia/game';
import { E2E_ENV } from '../playwright.config';
import { openDevTime, useUniqueClientIp } from './helpers';
import { addVillagers, screenOf, selectPeople } from './journey-helpers';
import {
  changeVillageState,
  found,
  newPlayer,
  pollVillage,
  query,
  readyScene,
  villageIdOf,
  villageSpots,
  villageState,
  withBuiltFirstDwelling,
} from './village-helpers';

// Dobytek po kusech ve scéně (groups.md, řádky 47–49; plán 2026-12-08-captives-forest-herds –
// Úloha 15), hra s workerem: vesničan a dvojklikem s Shiftem ovce vsi v záběru, pravé tlačítko na
// louku – ovce jdou za ním po kusech; vesničan sám Domů – ovce stojí bez pasáka; po 3 dnech (lhůta
// stáda bez pasáka zapsaná do bodu výpravy – skok v čase dev módu výpravy neposouvá) jdou ovce domů
// a po skoku v čase (ves dopočítá další den) jsou zpět ve stádech vsi.

const WORKER_DIR = path.join(import.meta.dirname, '../../worker');
let worker: ChildProcess | null = null;
let output = '';
let exited: Promise<number | null> = Promise.resolve(null);

test.describe.configure({ mode: 'serial', timeout: 480_000 });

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
  // modely dobytka a jejich sdílené textury ano (stáda vsi se rozmístí až s nimi), ostatní ne
  await page.route('**/models/**', (route) =>
    /\/models\/(fauna|shared)\//.test(route.request().url()) ? route.continue() : route.abort(),
  );
});

type Herd = NonNullable<NonNullable<Window['__bohemiaE2E']>['herdPieces']>;

async function herd(page: Page): Promise<ReturnType<Herd>> {
  return page.evaluate(() => window.__bohemiaE2E?.herdPieces?.() ?? { journey: [], village: [] });
}

/** Stav běžící výpravy hráče ze sídla (kontrolní bod) a jeho takt; žádná – null. */
async function journeyOf(
  settlementId: string,
): Promise<{ id: string; tick: string; state: JourneyState } | null> {
  const [row] = await query<{ id: string; tick: string; state: JourneyState }>(
    `SELECT j.id, c.tick, c.state FROM journey j
       JOIN journey_checkpoint c ON c.journey_id = j.id
       JOIN settlement s ON s.owner_id = j.player_id
     WHERE s.id = $1 AND j.status = 'active'`,
    [settlementId],
  );
  return row ?? null;
}

test('ovce po kusech za vesničanem; bez pasáka stojí a po 3 dnech jdou domů', async ({ page }) => {
  const { email, seat: s } = await newPlayer(page, 'stado');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling, 'Bořivoj');
  await changeVillageState(s.settlementId, (st) => {
    const built = withBuiltFirstDwelling(st);
    const livestock = built.livestock!;
    return {
      ...built,
      livestock: {
        ...livestock,
        herds: { ...livestock.herds, sheep: 3 },
        young: { ...livestock.young, sheep: 0 },
      },
    };
  });
  const [id] = await addVillagers(s.settlementId, 1);
  await pollVillage(page);
  await expect(readyScene(page)).toBeVisible({ timeout: 150_000 });

  // ovce vsi ve scéně (stáda se rozmístí s modely)
  await expect
    .poll(async () => (await herd(page)).village.filter((a) => a.species === 'sheep').length, {
      timeout: 120_000,
    })
    .toBeGreaterThan(0);

  // vesničan vybraný; Shift + dvojklik na ovci přidá všechny ovce v záběru
  await selectPeople(page, [id!]);
  const panel = page.getByTestId('selection-panel');
  const first = (await herd(page)).village.find((a) => a.species === 'sheep')!;
  await page.evaluate((p) => window.__bohemiaE2E!.moveCameraTo!(p.x, p.z, 60), first);
  await expect
    .poll(
      async () => {
        const sheep = (await herd(page)).village.find((a) => a.species === 'sheep');
        if (!sheep) return null;
        const at = await screenOf(page, sheep.x, sheep.z);
        await page.keyboard.down('Shift');
        await page.mouse.click(at.x, at.y - 4, { clickCount: 2 });
        await page.keyboard.up('Shift');
        return panel.getByTestId('selection-herd-sheep').textContent({ timeout: 1000 });
      },
      { timeout: 60_000 },
    )
    .toMatch(/^[1-3]$/);
  await expect(panel).toHaveAttribute('data-kind', 'people');
  const chosen = Number(await panel.getByTestId('selection-herd-sheep').textContent());

  // pravé tlačítko na louku – vesničan jde, ves ovce vydá a jdou za ním po kusech
  const cell = spots.cells[0]!;
  const meadow = tileCenterWorld(s.landscape, cell.x, cell.y);
  await page.evaluate((p) => window.__bohemiaE2E!.moveCameraTo!(p.x, p.z, 120), meadow);
  const to = await screenOf(page, meadow.x, meadow.z);
  await page.mouse.click(to.x, to.y, { button: 'right' });
  await expect
    .poll(async () => (await villageState(s.settlementId)).livestock!.herds.sheep, {
      timeout: 60_000,
    })
    .toBe(3 - chosen);
  await expect
    .poll(async () => {
      const j = await journeyOf(s.settlementId);
      const member = j?.state.members.find((m) => m.ref.personId === id);
      const animals = j?.state.animals ?? [];
      return animals.length === chosen && animals.every((a) => a.group === member?.group);
    })
    .toBe(true);
  await expect
    .poll(async () => (await herd(page)).journey.filter((p) => p.id !== null).length, {
      timeout: 60_000,
    })
    .toBe(chosen);

  // dojde na louku; pak sám Domů – ovce zůstanou stát bez pasáka
  await expect
    .poll(
      async () => {
        const j = await journeyOf(s.settlementId);
        const member = j?.state.members.find((m) => m.ref.personId === id);
        return j?.state.groups.find((g) => g.id === member?.group)?.arrived ?? false;
      },
      { timeout: 180_000, intervals: [2000] },
    )
    .toBe(true);
  await selectPeople(page, [id!]);
  await panel.getByTestId('expedition-home').click();
  await expect
    .poll(
      async () => {
        const j = await journeyOf(s.settlementId);
        const people = new Set(j?.state.members.map((m) => m.group));
        const animals = j?.state.animals ?? [];
        return animals.length === chosen && animals.every((a) => !people.has(a.group));
      },
      { timeout: 60_000 },
    )
    .toBe(true);
  expect((await villageState(s.settlementId)).livestock!.herds.sheep).toBe(3 - chosen);

  // 3 dny bez pasáka (lhůta zapsaná do bodu) – stádo jde domů, ves má zase všechny ovce
  await expect
    .poll(
      async () => {
        const j = await journeyOf(s.settlementId);
        if (!j) return true;
        const stray = j.state.groups.filter((g) => g.strayTick !== undefined);
        if (stray.length === 0) return (j.state.animals ?? []).length === 0;
        for (const g of stray) g.strayTick = j.state.tick - 1_000_000;
        await query(
          'UPDATE journey_checkpoint SET state = $2 WHERE journey_id = $1 AND tick = $3',
          [j.id, j.state, j.tick],
        );
        return false;
      },
      { timeout: 120_000, intervals: [3000] },
    )
    .toBe(true);
  // stádo došlo domů – ves dostane ovce zpět dalším dnem (schránka vsi); den světa e2e trvá hodiny,
  // proto skok v čase dev módu, který ves dopočítá
  const villageId = await villageIdOf(s.settlementId);
  const herdIn = async (): Promise<number | null> => {
    const [row] = await query<{ body: { livestock: { sheep: number } } }>(
      `SELECT body FROM village_inbox WHERE village_id = $1 AND body->>'kind' = 'herd-in'`,
      [villageId],
    );
    return row ? row.body.livestock.sheep : null;
  };
  await expect.poll(herdIn, { timeout: 60_000 }).toBe(chosen);
  expect((await villageState(s.settlementId)).livestock!.herds.sheep).toBe(3 - chosen);
  await query('UPDATE "user" SET dev_mode = true WHERE email = $1', [email]);
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 150_000 });
  await openDevTime(page);
  const skip = page.getByTestId('dev-skip-month');
  await skip.click();
  await expect(skip).toBeEnabled({ timeout: 120_000 });
  // ovce jsou zpět ve stádech vsi – počet sedí (stáda vsi jsou počty, měsíc hospodaření ho jen
  // nepatrně pohne)
  await expect
    .poll(
      async () => {
        const v = await villageState(s.settlementId);
        return v.livestock!.herds.sheep + v.livestock!.young.sheep;
      },
      { timeout: 60_000 },
    )
    .toBeCloseTo(3, 0);
});

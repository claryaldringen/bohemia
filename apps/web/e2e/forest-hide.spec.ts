import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import {
  forestDoorFor,
  forestRegionAt,
  journeyHome,
  marchCellAt,
  marchCellCenter,
  marchGrid,
  obstaclesOf,
  surfaceAt,
  tileCenterWorld,
  type Landscape,
  type Pos,
  type VillageState,
} from '@bohemia/game';
import { E2E_ENV } from '../playwright.config';
import { useUniqueClientIp } from './helpers';
import { addVillagers, journeyScene, screenOf, selectPeople } from './journey-helpers';
import {
  changeVillageState,
  found,
  newPlayer,
  pollVillage,
  query,
  readyScene,
  villageSpots,
  villageState,
  withBuiltFirstDwelling,
} from './village-helpers';

// Hustý les jako budova ve scéně (groups.md, řádky 44–46 – garrison v 0 A.D.; plán
// 2026-12-08-captives-forest-herds – Úloha 11), hra s workerem: tři vybraní vesničané a pravé
// tlačítko na hustý les – dojdou k okraji a zmizí, u lesa je odznak s číslem 3; klik na odznak je
// vybere a Vyjít je postaví u okraje, kudy vešli.

const WORKER_DIR = path.join(import.meta.dirname, '../../worker');
let worker: ChildProcess | null = null;
let output = '';
let exited: Promise<number | null> = Promise.resolve(null);

test.describe.configure({ mode: 'serial', timeout: 420_000 });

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

/** Čtyři úhlopříčné směry – buňky mřížky pochodu kolem středu políčka a posuny kliknutí. */
const DIAGONALS = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
] as const;

/** O kolik smí kliknutí minout střed buňky, aby les i dveře zůstaly tytéž (m). */
const CLICK_SLACK_M = 0.5;

/**
 * Místo v hustém lese co nejblíž vsi (60–500 m od domu), jehož dveře jsou dosažitelné od domova
 * výpravy – po mřížce pochodu jako server (`verifyForest`); dveře nejblíž kliknutí. Kliká se do
 * středu buňky mřížky pochodu: střed políčka krajiny leží na rohu čtyř buněk a na okraji lesa bývá
 * některá z nich průchodná (dveře) – bod terénu pod kurzorem vyjde o milimetry vedle, takže by
 * o lese i o dveřích rozhodla náhoda. Místo, kde by posun o `CLICK_SLACK_M` dal jiný les nebo
 * jiné dveře (dvoje stejně daleko), se nebere.
 */
function forestSpot(l: Landscape, state: VillageState, dwelling: Pos): { click: Pos; door: Pos } {
  const grid = marchGrid(l, obstaclesOf(l), state, { day: state.lastDay });
  const home = journeyHome(state, { x: 0, y: 0 }, l);
  const half = (l.size * l.cellSizeM) / 2;
  const doorOf = (p: Pos): Pos | null => {
    const id = forestRegionAt(grid, p);
    return id === null ? null : forestDoorFor(grid, id, home, p);
  };
  let best: { click: Pos; door: Pos; d: number } | null = null;
  for (let y = 0; y < l.size; y++) {
    for (let x = 0; x < l.size; x++) {
      if (surfaceAt(l, x, y) !== 'forest') continue;
      const p = tileCenterWorld(l, x, y);
      if (Math.abs(p.x) > half - 120 || Math.abs(p.z) > half - 120) continue;
      const d = Math.hypot(p.x - dwelling.x, p.z - dwelling.z);
      if (d < 60 || d > 500 || (best && d >= best.d)) continue;
      for (const [sx, sz] of DIAGONALS) {
        const corner = { x: p.x + (sx * grid.cellM) / 2, z: p.z + (sz * grid.cellM) / 2 };
        const click = marchCellCenter(grid, marchCellAt(grid, corner));
        const door = doorOf(click);
        // klik kousek za okrajem – dveře blízko, cesta krátká
        if (!door || Math.hypot(door.x - click.x, door.z - click.z) > 25) continue;
        const steady = DIAGONALS.every(([nx, nz]) => {
          const near = doorOf({
            x: click.x + nx * CLICK_SLACK_M,
            z: click.z + nz * CLICK_SLACK_M,
          });
          return near !== null && near.x === door.x && near.z === door.z;
        });
        if (!steady) continue;
        best = { click, door, d };
        break;
      }
    }
  }
  if (!best) throw new Error('U vsi není hustý les s dosažitelnými dveřmi.');
  return best;
}

type Badges = NonNullable<NonNullable<Window['__bohemiaE2E']>['forestBadges']>;

async function badges(page: Page): Promise<ReturnType<Badges>> {
  return page.evaluate(() => window.__bohemiaE2E?.forestBadges?.() ?? []);
}

test('tři vesničané vejdou do hustého lesa – odznak 3, klik a Vyjít je postaví u okraje', async ({
  page,
}) => {
  const { seat: s } = await newPlayer(page, 'les');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling, 'Bořivoj');
  await changeVillageState(s.settlementId, (st) => withBuiltFirstDwelling(st));
  const ids = await addVillagers(s.settlementId, 3);
  await pollVillage(page);
  await expect(readyScene(page)).toBeVisible({ timeout: 150_000 });
  const forest = forestSpot(s.landscape, await villageState(s.settlementId), spots.dwelling);

  // tři vesničané vybraní, kamera nad lesem; pravé tlačítko na hustý les = Vejít
  await selectPeople(page, ids);
  await page.evaluate((p) => window.__bohemiaE2E!.moveCameraTo!(p.x, p.z), forest.click);
  const at = await screenOf(page, forest.click.x, forest.click.z);
  // nad lesem kurzor Vejít (smrky s lidmi)
  let nudge = 0;
  await expect
    .poll(async () => {
      nudge = 1 - nudge;
      await page.mouse.move(at.x + nudge, at.y);
      return readyScene(page).evaluate((c) => (c as HTMLCanvasElement).style.cursor);
    })
    .toContain('forest-cursor');
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await expect
    .poll(async () => {
      const people = (await villageState(s.settlementId)).people;
      return ids.every((id) => people.find((p) => p.id === id)?.away?.kind === 'journey');
    })
    .toBe(true);

  // dojdou k okraji a zmizí; u dveří lesa odznak s číslem 3
  await expect
    .poll(async () => (await badges(page)).map((b) => b.people), {
      timeout: 240_000,
      intervals: [2000],
      message: output,
    })
    .toEqual([3]);
  expect((await journeyScene(page)).riders.filter((r) => r.own)).toHaveLength(0);
  const [badge] = await badges(page);
  expect(Math.hypot(badge!.x - forest.door.x, badge!.z - forest.door.z)).toBeLessThan(5);

  // klik na odznak vybere lidi uvnitř; Vyjít je postaví u okraje, kudy vešli. Výběr se napřed
  // zruší klávesou – po kliknutí do rohu okna by kurzor zůstal u okraje a krajina by pod odznakem
  // ujížděla (posun okrajem okna jako v 0 A.D.)
  await page.keyboard.press('Escape');
  const panel = page.getByTestId('selection-panel');
  await expect
    .poll(() => panel.getAttribute('data-kind', { timeout: 1000 }).catch(() => null))
    .not.toBe('people');
  await expect
    .poll(
      async () => {
        const [b] = await badges(page);
        if (!b?.screen) return null;
        await page.mouse.click(b.screen.x, b.screen.y);
        return panel.getAttribute('data-kind', { timeout: 1000 }).catch(() => null);
      },
      { timeout: 30_000 },
    )
    .toBe('people');
  await expect(panel.getByTestId('expedition-home')).toHaveCount(0);
  await page.getByTestId('expedition-exit').click();
  await expect
    .poll(async () => (await badges(page)).length, { timeout: 120_000, intervals: [2000] })
    .toBe(0);
  await expect
    .poll(async () => (await journeyScene(page)).riders.filter((r) => r.own).length, {
      timeout: 60_000,
    })
    .toBe(3);
  for (const rider of (await journeyScene(page)).riders.filter((r) => r.own)) {
    expect(Math.hypot(rider.x - badge!.x, rider.z - badge!.z)).toBeLessThan(15);
  }
});

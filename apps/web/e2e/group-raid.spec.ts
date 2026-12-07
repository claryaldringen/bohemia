import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import type { ExpeditionView, JourneyState, SeenCell } from '@bohemia/game';
import { E2E_ENV } from '../playwright.config';
import { useUniqueClientIp } from './helpers';
import {
  placeJourney,
  placeReturning,
  screenOf,
  sendLord,
  villageWithMen,
} from './journey-helpers';
import {
  changeVillageState,
  found,
  newPlayer,
  query,
  readyScene,
  villageSpots,
  withBuiltFirstDwelling,
} from './village-helpers';

// Útok skupiny na ves (groups.md – body 1, 2, 10 a 15; plán 2026-12-06-groups – Úloha B4b), hra
// s workerem: skupina vojvody A stojí na mapě vsi B (B před vojskem utíká – výchozí postoj). A přejde
// na cizí mapu (portrét v liště), tlačítko Útok a klik na dům B – nájezd, válka prvním útokem.
// Pobít / Odvést / Nechat v panelu skupiny (Nechat, pak Odvést), po boji kořist v panelu, Domů
// a návrat.

const WORKER_DIR = path.join(import.meta.dirname, '../../worker');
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

/** Pohled prohlížeče na výpravu hráče (`/api/journey`): políčko skupiny a co o něm ví. */
async function journeyView(
  page: Page,
): Promise<{ cell: { x: number; y: number }; seen: SeenCell | null } | null> {
  const body = await page.evaluate(async () => {
    const response = await fetch('/api/journey', { cache: 'no-store' });
    return (await response.json()) as { views?: unknown };
  });
  const view = ((body.views ?? []) as ExpeditionView[])[0];
  const cell = view?.parties[0]?.groups[0]?.cell;
  return view && cell ? { cell, seen: view.seen[`${cell.x},${cell.y}`] ?? null } : null;
}

/** Políčko sídla na mapě světa. */
async function cellOf(settlementId: string): Promise<{ x: number; y: number }> {
  const [cell] = await query<{ x: number; y: number }>(
    'SELECT grid_x AS x, grid_y AS y FROM settlement WHERE id = $1',
    [settlementId],
  );
  return cell!;
}

/** Stisknutá volba ke vzdaným v panelu skupiny (`aria-pressed`). */
const pressed = (page: Page, order: string): Promise<string | null> =>
  page.getByTestId(`expedition-surrender-${order}`).getAttribute('aria-pressed');

test('Útok skupiny na cizí ves: boj, kořist v panelu, Odvést, návrat', async ({ browser }) => {
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.route('**/models/**', (route) => route.abort());
  // hráči po sobě – souběžné umístění dvou sídel na mapu světa může zvolit totéž políčko
  const A = await villageWithMen(a, 'najezda', 'Bořivoj');
  const { seat: seatB } = await newPlayer(b, 'najezdb');
  const dwellingB = villageSpots(seatB.landscape).dwelling;
  await found(b, dwellingB, 'Vratislav');
  // ves B před vojskem utíká (výchozí postoj – evakuace) – nájezd vyhraje skupina jednoho muže
  await changeVillageState(seatB.settlementId, (st) => withBuiltFirstDwelling(st));
  // ochrana nového rodu B skončila (war.md – Ochrana nového hráče) – jinak by Útok odmítla
  await query(
    `UPDATE house SET created_at = now() - interval '60 days', placed_at = now() - interval '60 days'
     WHERE ended_at IS NULL AND player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
    [seatB.settlementId],
  );
  const cellA = await cellOf(A.seat.settlementId);
  const cellB = await cellOf(seatB.settlementId);

  // vojvoda A vyrazí; skupina se (zápisem do bodu výjezdu) ocitne na mapě B 40 m od domu B
  await sendLord(a, A, { x: A.dwelling.x + 45, z: A.dwelling.z });
  const start = { x: dwellingB.x + 40, z: dwellingB.z };
  await expect
    .poll(
      async () => {
        await placeJourney(A.seat.settlementId, cellB, start);
        const view = await journeyView(a);
        return (
          view !== null &&
          view.cell.x === cellB.x &&
          view.cell.y === cellB.y &&
          (view.seen?.parts.some((p) => p.key.startsWith('dwelling:')) ?? false)
        );
      },
      { timeout: 180_000, intervals: [2000] },
    )
    .toBe(true);

  // klik na portrét v liště přepne scénu na mapu vojvody (vojvoda vybraný)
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
  await a.evaluate(
    ([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!),
    [dwellingB.x, dwellingB.z],
  );

  // tlačítko Útok a klik na dům B (stavba vsi) – nájezd na ves
  const attack = a.getByTestId('expedition-attack');
  await expect(attack).toBeEnabled({ timeout: 60_000 });
  await expect
    .poll(
      async () => {
        const s = await journeyOf(A.seat.settlementId);
        if (s && (s.parties.some((p) => p.attack?.kind === 'village') || s.raids?.length)) {
          return true;
        }
        if ((await attack.getAttribute('aria-pressed')) !== 'true') await attack.click();
        const at = await screenOf(a, dwellingB.x, dwellingB.z);
        await a.mouse.click(at.x, at.y - 10);
        return false;
      },
      { timeout: 180_000, intervals: [3000] },
    )
    .toBe(true);

  // Pobít / Odvést / Nechat v panelu skupiny – výchozí Odvést; Nechat, pak zpět Odvést
  await expect.poll(() => pressed(a, 'lead'), { timeout: 60_000 }).toBe('true');
  await a.getByTestId('expedition-surrender-leave').click();
  await expect.poll(() => pressed(a, 'leave'), { timeout: 60_000 }).toBe('true');
  await a.getByTestId('expedition-surrender-lead').click();
  await expect.poll(() => pressed(a, 'lead'), { timeout: 60_000 }).toBe('true');

  // válka prvním útokem a po boji kořist v panelu (ikona s číslem)
  await expect
    .poll(
      async () => {
        const [row] = await query<{ n: number }>(
          `SELECT count(*)::int AS n FROM war w
             JOIN house h ON h.id IN (w.house_low, w.house_high)
           WHERE w.status = 'active' AND h.player_id =
             (SELECT owner_id FROM settlement WHERE id = $1)`,
          [seatB.settlementId],
        );
        return row?.n ?? 0;
      },
      { timeout: 180_000, intervals: [2000] },
    )
    .toBe(1);
  const loot = a.getByTestId('expedition-loot-food');
  await expect
    .poll(async () => Number((await loot.textContent({ timeout: 1000 }).catch(() => '0')) ?? 0), {
      timeout: 300_000,
      intervals: [2000],
    })
    .toBeGreaterThan(0);

  // Domů: skupina (zápisem do bodu) na domovské mapě u místa, kam vojvoda vyrazil – scéna se vrátí
  // na ves, po dojetí upozornění o návratu
  await a.getByTestId('expedition-home').click();
  const back = { x: A.dwelling.x + 45, z: A.dwelling.z };
  await expect
    .poll(
      async () => {
        await placeReturning(A.seat.settlementId, cellA, back);
        return a.getByText('Bořivoj se vrátil.').isVisible();
      },
      { timeout: 300_000, intervals: [1000] },
    )
    .toBe(true);

  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

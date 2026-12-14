import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import type { Position } from '@bohemia/game';
import { E2E_ENV } from '../playwright.config';
import { useUniqueClientIp } from './helpers';
import { screenOf, selectPeople, sendSelected } from './journey-helpers';
import {
  changeVillageState,
  found,
  freeHomes,
  newPlayer,
  openManor,
  pollVillage,
  readyScene,
  query,
  villageSpots,
  villageState,
  withBuiltFirstDwelling,
} from './village-helpers';

// Odzbrojit a nastěhovat se (village-conquest.md – Odzbrojit a nastěhovat se; plán 2026-12-13-village-conquest –
// Úloha 7), hra s workerem. Žena z výpravy vejde pravým tlačítkem do prázdného obydlí vsi a bydlí v něm
// i s dítětem. Vesničan s lukem: Odzbrojit (tlačítko zmizí, luk má dál u sebe), pak vejde do obydlí –
// luk přibude do zásob vsi (panel dvorce) a bydlí v něm.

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

/** Nastěhování se do vsi zapíše den po vstupu – hráči se posune herní čas o den (dev skok v čase). */
async function skipDay(settlementId: string): Promise<void> {
  await query(
    `INSERT INTO player_time_offset (player_id, offset_days)
     SELECT owner_id, 1 FROM settlement WHERE id = $1
     ON CONFLICT (player_id) DO UPDATE
       SET offset_days = player_time_offset.offset_days + 1, updated_at = now()`,
    [settlementId],
  );
}

/** Schránka vsi už má zprávu o nastěhování člověka `personId` (vešel do obydlí). */
async function movedInPosted(settlementId: string, personId: number): Promise<boolean> {
  const rows = await query(
    `SELECT 1 FROM village_inbox i JOIN village v ON v.id = i.village_id
     WHERE v.settlement_id = $1 AND i.body->>'kind' = 'moved-in' AND (i.body->>'personId')::int = $2`,
    [settlementId, personId],
  );
  return rows.length > 0;
}

/** Pravým tlačítkem pošle vybrané lidi do domu na bodu `at`, dokud `done` neplatí. */
async function enterUntil(
  page: Page,
  at: { x: number; z: number },
  done: () => Promise<boolean>,
): Promise<void> {
  await page.evaluate(([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!, 60), [at.x, at.z]);
  await expect
    .poll(
      async () => {
        if (await done()) return true;
        const point = await screenOf(page, at.x, at.z);
        await page.mouse.click(point.x, point.y, { button: 'right' });
        return false;
      },
      { timeout: 300_000, intervals: [3000], message: output },
    )
    .toBe(true);
}

test('žena s rodinou vejde do prázdného obydlí; vesničan s lukem se odzbrojí, vejde a luk přibude do zásob', async ({
  page,
}) => {
  const { seat: s } = await newPlayer(page, 'nastehovani');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling, 'Bořivoj');
  // dům rodiny (žena a dítě), prázdné obydlí k nastěhování a vesničan s lukem ve vlastním domě
  const [homePos, targetPos, archerPos] = freeHomes(
    s.landscape,
    spots.dwelling,
    [spots.dwelling],
    3,
  ) as [Position, Position, Position];
  const ids = { home: 0, archerHome: 0, target: 0, woman: 0, child: 0, archer: 0 };
  await changeVillageState(s.settlementId, (st) => {
    const built = withBuiltFirstDwelling({ ...st, storesKg: 3000 });
    ids.home = built.nextId++;
    ids.target = built.nextId++;
    ids.archerHome = built.nextId++;
    built.dwellings.push(
      {
        id: ids.archerHome,
        type: 'zemnice',
        builtDay: built.lastDay,
        condition: 1,
        position: archerPos,
      },
      { id: ids.home, type: 'zemnice', builtDay: built.lastDay, condition: 1, position: homePos },
      {
        id: ids.target,
        type: 'zemnice',
        builtDay: built.lastDay,
        condition: 1,
        position: targetPos,
      },
    );
    ids.woman = built.nextId++;
    ids.child = built.nextId++;
    ids.archer = built.nextId++;
    built.people.push(
      {
        id: ids.woman,
        bornDay: built.lastDay - Math.ceil(25 * 365.25),
        dwellingId: ids.home,
        sex: 'female',
      },
      {
        id: ids.child,
        bornDay: built.lastDay - Math.ceil(3 * 365.25),
        dwellingId: ids.home,
        sex: 'male',
      },
      {
        id: ids.archer,
        bornDay: built.lastDay - Math.ceil(24 * 365.25),
        dwellingId: ids.archerHome,
        sex: 'male',
        hasBow: true,
        quiver: 24,
      },
    );
    built.arms = { ...built.arms, bows: 0, arrows: 0 };
    return built;
  });
  await pollVillage(page);

  // výprava se ženou a lukostřelcem stojí 45 m od dvorce, na mapě své vsi
  await selectPeople(page, [ids.woman, ids.archer]);
  await sendSelected(page, { x: spots.dwelling.x + 45, z: spots.dwelling.z });
  const dwellingOf = async (personId: number): Promise<number | null> =>
    (await villageState(s.settlementId)).people.find((p) => p.id === personId)?.dwellingId ?? null;

  // 1) žena (bez zbraně) – pravé tlačítko na prázdné obydlí: vejde dovnitř (ve výpravě už není)
  await selectPeople(page, [ids.woman]);
  await expect(page.getByTestId('expedition-disarm')).toHaveCount(0);
  await enterUntil(page, targetPos, () => movedInPosted(s.settlementId, ids.woman));

  // 2) vesničan s lukem – Odzbrojit; tlačítko zmizí (luk a toulec má dál u sebe, zásoby se nemění)
  await selectPeople(page, [ids.archer]);
  const disarm = page.getByTestId('expedition-disarm');
  await expect(disarm).toBeVisible({ timeout: 30_000 });
  await disarm.click();
  await expect(disarm).toHaveCount(0, { timeout: 30_000 });
  expect((await villageState(s.settlementId)).arms?.bows ?? 0).toBe(0);

  // 3) neozbrojený vejde do obydlí; výprava je prázdná, ves drží jen zprávy do dalšího dne
  await enterUntil(page, targetPos, () => movedInPosted(s.settlementId, ids.archer));

  // další herní den (posun času hráče): ves zprávy použije – obě domácnosti bydlí v obydlí a luk je v zásobách
  await skipDay(s.settlementId);
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 90_000 });
  await expect
    .poll(() => dwellingOf(ids.woman), { timeout: 180_000, intervals: [2000], message: output })
    .toBe(ids.target);
  expect(await dwellingOf(ids.child)).toBe(ids.target);
  expect(await dwellingOf(ids.archer)).toBe(ids.target);
  expect((await villageState(s.settlementId)).arms?.bows ?? 0).toBe(1);
  const archer = (await villageState(s.settlementId)).people.find((p) => p.id === ids.archer)!;
  expect(archer.hasBow).toBeUndefined();

  // pohled vsi: obyvatelé obydlí v panelu domu a luk mezi zbožím dvorce
  await page.evaluate(
    ([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!, 60),
    [targetPos.x, targetPos.z],
  );
  const panel = page.getByTestId('selection-panel');
  await expect
    .poll(
      async () => {
        const point = await screenOf(page, targetPos.x, targetPos.z);
        await page.mouse.move(point.x - 3, point.y);
        await page.mouse.click(point.x, point.y);
        return panel.getByTestId('selection-residents').locator('li').count();
      },
      { timeout: 90_000, intervals: [2000] },
    )
    .toBe(3);
  for (const id of [ids.woman, ids.child, ids.archer]) {
    await expect(panel.getByTestId(`resident-${id}`)).toHaveCount(1);
  }
  const manor = await openManor(page, spots.dwelling);
  await expect(manor.getByTestId('wares-bows')).toHaveText('1', { timeout: 60_000 });
});

import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import type { ExpeditionView, JourneyState } from '@bohemia/game';
import { E2E_ENV } from '../playwright.config';
import { useUniqueClientIp } from './helpers';
import { placeJourney, screenOf, sendLord, villageWithMen } from './journey-helpers';
import {
  changeVillageStateById,
  found,
  newPlayer,
  pollVillage,
  query,
  readyScene,
  seat,
  villageIdOf,
  villageSpots,
  villageState,
  villageStateById,
  withBuiltFirstDwelling,
} from './village-helpers';

// Útok skupiny na dřevěnou stavbu (groups.md – Rozhodnutí Martina 31–35), hra s workerem: skupina
// vojvody A stojí na mapě vsi B u její zemnice. A přejde na cizí mapu (portrét v liště), tlačítko
// Útok a klik na zemnici – muži dojdou ke stavbě a doškovou střechu zapálí. Výprava A vidí zemnici
// hořet hned (ves se to dozví až další herní den); ves B pak má požár podle pravidel náhodného
// požáru (poslední obydlí vsi zůstane poničené) a v kronice „Nepřítel zapálil dům“. Rody jsou ve
// válce (zápisem) – v míru je Útok na obydlí nájezd (návrh Clauda – groups.md, Doplnění při 31–35).
// Událost se jako u mostu přesune na poslední den, do kterého ves smí.
// Snímek hořící stavby: `E2E_SHOTS_DIR`.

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
  // test zastavený uprostřed (worker stojí – SIGSTOP) – jinak by SIGTERM nedošel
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

/** Co výprava hráče ví o mapě, kde stojí její první hlouček (`/api/journey`) – části znalosti. */
async function seenParts(page: Page): Promise<ExpeditionView['seen'][string]['parts']> {
  const body = await page.evaluate(async () => {
    const response = await fetch('/api/journey', { cache: 'no-store' });
    return (await response.json()) as { views?: unknown };
  });
  const view = ((body.views ?? []) as ExpeditionView[])[0];
  const cell = view?.parties[0]?.groups[0]?.cell;
  const seen = view && cell ? view.seen[`${cell.x},${cell.y}`] : undefined;
  return seen?.parts ?? [];
}

/** Políčko sídla na mapě světa. */
async function cellOf(settlementId: string): Promise<{ x: number; y: number }> {
  const [cell] = await query<{ x: number; y: number }>(
    'SELECT grid_x AS x, grid_y AS y FROM settlement WHERE id = $1',
    [settlementId],
  );
  return cell!;
}

/**
 * Zastaví worker (SIGSTOP) mimo uložení kontrolního bodu výpravy (jako group-raid.spec.ts), s `villageId`
 * i mimo zápis té vsi – test pak bod i ves zapíše bez souběhu.
 */
async function pauseWorker(settlementId: string, villageId?: string): Promise<void> {
  for (;;) {
    worker?.kill('SIGSTOP');
    const free = await query(
      `SELECT 1 FROM journey_checkpoint c
         JOIN journey j ON j.id = c.journey_id
         JOIN settlement s ON s.owner_id = j.player_id
       WHERE s.id = $1 FOR SHARE OF c NOWAIT`,
      [settlementId],
    )
      .then(() =>
        villageId === undefined
          ? undefined
          : query('SELECT 1 FROM village WHERE id = $1 FOR SHARE NOWAIT', [villageId]),
      )
      .then(
        () => true,
        () => false,
      );
    if (free) return;
    worker?.kill('SIGCONT');
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

/**
 * Postaví skupinu výjezdu (`placeJourney`) při zastaveném workeru a posune takt stavu i řádku bodu
 * o jeden za uložený: krok rozběhnutý před zastavením pak uložení vzdá (`stale`) a další kolo
 * počítá od zápisu. Zápis za běhu by mohl přepsat bod uložený mezi čtením a zápisem – takt stavu by
 * nesouhlasil s taktem řádku a worker by bod už nikdy neuložil.
 */
async function placeStopped(
  settlementId: string,
  cell: { x: number; y: number },
  pos: { x: number; z: number },
): Promise<void> {
  await pauseWorker(settlementId);
  try {
    if ((await placeJourney(settlementId, cell, pos)) === null) return;
    await query(
      `UPDATE journey_checkpoint c
         SET tick = GREATEST(c.tick, (c.state->>'tick')::bigint) + 1,
             state = jsonb_set(c.state, '{tick}',
               to_jsonb(GREATEST(c.tick, (c.state->>'tick')::bigint) + 1))
       FROM journey j JOIN settlement s ON s.owner_id = j.player_id
       WHERE c.journey_id = j.id AND s.id = $1 AND j.status = 'active'`,
      [settlementId],
    );
  } finally {
    worker?.kill('SIGCONT');
  }
}

test('Útok na zemnici cizí vsi: muži ji zapálí, výprava ji vidí hořet, ves má požár v kronice', async ({
  browser,
}) => {
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.route('**/models/**', (route) => route.abort());
  const A = await villageWithMen(a, 'hora', 'Bořivoj');
  const { email: emailB } = await newPlayer(b, 'horb');
  await expect(readyScene(b)).toBeVisible({ timeout: 150_000 });
  const seatB = await seat(emailB);
  const dwellingB = villageSpots(seatB.landscape).dwelling;
  await found(b, dwellingB, 'Vratislav');
  // ochrana nového rodu B skončila (war.md – Ochrana nového hráče) – jinak by Útok odmítla
  await query(
    `UPDATE house SET created_at = now() - interval '60 days', placed_at = now() - interval '60 days'
     WHERE ended_at IS NULL AND player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
    [seatB.settlementId],
  );
  // zemnice B stojí (hned po založení je to staveniště)
  await changeVillageStateById(await villageIdOf(seatB.settlementId), withBuiltFirstDwelling);
  const stateB = await villageState(seatB.settlementId);
  const house = stateB.dwellings[0]!;
  // válka rodů A a B (zápisem – dnešní střet, jinak by válka bez střetu utichla)
  const houseOf = async (settlementId: string): Promise<string> =>
    (
      await query<{ id: string }>(
        `SELECT id FROM house WHERE ended_at IS NULL
           AND player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
        [settlementId],
      )
    )[0]!.id;
  await query(
    `INSERT INTO war (house_low, house_high, how, started_at, started_day, last_clash_day)
     VALUES (LEAST($1::uuid, $2::uuid), GREATEST($1::uuid, $2::uuid), 'ambush', now(), $3, $3)`,
    [await houseOf(A.seat.settlementId), await houseOf(seatB.settlementId), stateB.lastDay],
  );
  const cellB = await cellOf(seatB.settlementId);

  await sendLord(a, A, { x: A.dwelling.x + 45, z: A.dwelling.z });
  const start = { x: dwellingB.x + 40, z: dwellingB.z };
  await expect
    .poll(
      async () => {
        const groups = (await journeyOf(A.seat.settlementId))?.groups ?? [];
        if (!groups.some((g) => g.cell.x === cellB.x && g.cell.y === cellB.y)) {
          await placeStopped(A.seat.settlementId, cellB, start);
          return false;
        }
        return (await seenParts(a)).some((p) => p.key === `dwelling:${house.id}`);
      },
      { timeout: 180_000, intervals: [2000] },
    )
    .toBe(true);

  if (SHOTS) await a.unroute('**/models/**');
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
    ([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!, 60),
    [dwellingB.x, dwellingB.z],
  );

  // tlačítko Útok a klik na zemnici B – zapálit
  const attack = a.getByTestId('expedition-attack');
  await expect(attack).toBeEnabled({ timeout: 60_000 });
  await expect
    .poll(
      async () => {
        const s = await journeyOf(A.seat.settlementId);
        if (s?.parties.some((p) => p.attack?.kind === 'building') || s?.burns?.length) return true;
        if ((await attack.getAttribute('aria-pressed')) !== 'true') await attack.click();
        const at = await screenOf(a, dwellingB.x, dwellingB.z);
        await a.mouse.click(at.x, at.y - 10);
        return false;
      },
      { timeout: 180_000, intervals: [3000] },
    )
    .toBe(true);

  // muži zapalují: práce na střeše začala. V e2e je práce v boji ≈ 200× pomalejší než v ostrém
  // světě (web-ui.md – e2e) – vojvoda sám by došky zapaloval 12 minut. Zrychlení jako u mostu
  // (bridge-attack.spec.ts): práce nad celou do bodu výpravy jen při zastaveném workeru, takt bodu
  // i stavu o jeden dál (krok rozběhnutý před zastavením uložení vzdá); krok ji srovná na celou.
  await expect
    .poll(async () => ((await journeyOf(A.seat.settlementId))?.burns?.[0]?.done ?? 0) > 0, {
      timeout: 180_000,
      intervals: [1000],
    })
    .toBe(true);
  await pauseWorker(A.seat.settlementId);
  const lighting = (await journeyOf(A.seat.settlementId))!;
  lighting.burns![0]!.done = 1e6;
  lighting.tick += 1;
  await query(
    `UPDATE journey_checkpoint SET state = $2, tick = $3 WHERE journey_id = (SELECT j.id
       FROM journey j JOIN settlement st ON st.owner_id = j.player_id
       WHERE st.id = $1 AND j.status = 'active')`,
    [A.seat.settlementId, lighting, lighting.tick],
  );
  worker?.kill('SIGCONT');

  // doškovou střechu zapálí hned: ves B má událost `building-fire`, výprava stavbu zapálila
  const villageB = await villageIdOf(seatB.settlementId);
  const fireEvents = (): Promise<{ day: number }[]> =>
    query<{ day: number }>(
      `SELECT day FROM village_inbox WHERE village_id = $1 AND body->>'kind' = 'building-fire'`,
      [villageB],
    );
  await expect
    .poll(async () => (await fireEvents()).length, { timeout: 180_000, intervals: [1000] })
    .toBe(1);
  expect((await journeyOf(A.seat.settlementId))?.burns?.[0]).toMatchObject({
    dwellingId: house.id,
    litDay: expect.any(Number),
  });

  // výprava A vidí zemnici hořet hned – ves B o požáru ještě neví (událost až další den)
  await expect
    .poll(
      async () => {
        const part = (await seenParts(a)).find((p) => p.key === `dwelling:${house.id}`);
        return part?.data.kind === 'dwelling' ? (part.data.burning ?? false) : null;
      },
      { timeout: 60_000, intervals: [2000] },
    )
    .toBe(true);
  if (SHOTS) {
    await a.evaluate(
      ([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!, 28),
      [dwellingB.x, dwellingB.z],
    );
    await a.waitForTimeout(5000);
    await a.screenshot({
      path: `${SHOTS}/stavba-hori.png`,
      clip: { x: 320, y: 160, width: 640, height: 400 },
    });
  }

  // událost na poslední den, do kterého ves smí, a ten den ves dopočte znovu (jako u mostu)
  await pauseWorker(A.seat.settlementId, villageB);
  const held = (await journeyOf(A.seat.settlementId))!;
  const lastHeld = held.throughDay ?? held.day - 1;
  expect((await fireEvents())[0]!.day).toBeGreaterThan(lastHeld);
  await query(
    `UPDATE village_inbox SET day = $2 WHERE village_id = $1 AND body->>'kind' = 'building-fire'`,
    [villageB, lastHeld],
  );
  await changeVillageStateById(villageB, (st) => ({
    ...st,
    lastDay: Math.min(st.lastDay, lastHeld - 1),
  }));
  worker?.kill('SIGCONT');

  // ves B: požár od nepřítele v kronice; poslední obydlí vsi zůstane poničené; válka trvá
  await expect
    .poll(
      async () => {
        await pollVillage(b);
        const st = await villageStateById(villageB);
        return (st.chronicle ?? []).some((e) => e.kind === 'fire' && e.arson === true);
      },
      { timeout: 180_000, intervals: [2000] },
    )
    .toBe(true);
  const after = await villageStateById(villageB);
  expect(after.dwellings.find((d) => d.id === house.id)?.condition ?? 0).toBeLessThan(0.2);
  const [war] = await query<{ n: number }>(
    `SELECT count(*)::int AS n FROM war w
       JOIN house h ON h.id IN (w.house_low, w.house_high)
     WHERE w.status = 'active' AND h.player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
    [seatB.settlementId],
  );
  expect(war?.n).toBe(1);

  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

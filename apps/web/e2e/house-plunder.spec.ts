import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import type { ExpeditionView, JourneyState } from '@bohemia/game';
import { E2E_ENV } from '../playwright.config';
import { useUniqueClientIp } from './helpers';
import {
  addVillagers,
  placeJourney,
  screenOf,
  selectPeople,
  sendSelected,
  villageWithMen,
} from './journey-helpers';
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

// Útok na dům – plenění a zapálení (groups.md – řádky 58–64; plán 2026-12-09-house-plunder – Úlohy
// 10–11), hra s workerem: skupina vojvody A stojí na mapě vsi B u jejího domu. A přejde na cizí mapu
// (portrét v liště), tlačítko Útok a klik na dům – Útok na dům je nájezd na ves: po vyhraném boji muž,
// který dojde k domu, ho naráz vyplení (lidé si nechají po 25 kg, zbytek vozy) a hned zapálí. Ve scéně
// A pak pár mužů chodí ke dveřím a zpět s nákladem (jen animace – hra cesty nepočítá), dokud dům
// nevzplane. Ves B přijde o odnesené (kronika „Nepřítel vyplenil dům.“) a dům jí shoří. Rody jsou ve
// válce (zápisem) jako v building-burn.spec.ts; události se jako u mostu přesunou na poslední den, do
// kterého ves smí. Zápalné šípy (dům za vodou) hlídají unit testy – krajina e2e řeku nemá.
// Snímek mužů u dveří: `E2E_SHOTS_DIR`.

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

test('Útok na dům cizí vsi: po boji ho muži vyplení a zapálí, nesou kořist, ves přijde o zásoby', async ({
  browser,
}) => {
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.route('**/models/**', (route) => route.abort());
  const A = await villageWithMen(a, 'plua', 'Bořivoj');
  const { email: emailB } = await newPlayer(b, 'plub');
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
  // dům B stojí a je v něm co brát: zrno mimo jámy nad osivo (osivo plenění nebere a nová ves ho má
  // na pole přes tunu – war.md, Kořist)
  const villageB = await villageIdOf(seatB.settlementId);
  await changeVillageStateById(villageB, (st) => ({
    ...withBuiltFirstDwelling(st),
    storesKg: 6000,
    grainPits: [],
  }));
  const stateB = await villageState(seatB.settlementId);
  const house = stateB.dwellings[0]!;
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

  // Útok na dům je nájezd na ves (plán 2026-12-09-house-plunder – Úloha 4): vojvoda, jeho muži
  // a dva vesničané – ves B (vojvoda a čtyři synové) před takovou skupinou uteče jako v
  // group-raid.spec.ts, nájezd skončí vyhraný a dům se plení a zapaluje
  const villagersA = await addVillagers(A.seat.settlementId, 2);
  await pollVillage(a);
  await selectPeople(a, [A.lordId, ...A.menIds, ...villagersA]);
  await sendSelected(a, { x: A.dwelling.x + 45, z: A.dwelling.z });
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

  // tlačítko Útok a klik na dům B – nájezd na ves, po vyhraném boji plenění a zapálení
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

  // dům vypleněn a zapálen v jednom taktu: ves B má `house-plunder` i `building-fire`
  const inbox = (kind: string): Promise<{ day: number }[]> =>
    query<{ day: number }>(
      `SELECT day FROM village_inbox WHERE village_id = $1 AND body->>'kind' = $2`,
      [villageB, kind],
    );
  await expect
    .poll(async () => (await inbox('building-fire')).length, {
      timeout: 600_000,
      intervals: [1000],
    })
    .toBe(1);
  expect(await inbox('house-plunder')).toHaveLength(1);
  // worker stojí – výprava zůstane v den zapálení (scéna ukazuje plenění, dokud dům nevzplane)
  await pauseWorker(A.seat.settlementId, villageB);
  const held = (await journeyOf(A.seat.settlementId))!;
  // útočníci nesou kořist (lidé po 25 kg, zbytek vozy) – ve výpravě
  const loot = held.members.reduce((kg, m) => kg + (m.lootKg ?? 0), 0);
  expect(loot).toBeGreaterThan(0);
  expect(held.lootFood?.grainKg ?? 0).toBeGreaterThan(0);
  const burn = held.burns?.find((x) => x.dwellingId === house.id);
  expect(burn).toMatchObject({ litDay: held.day, at: { house: { x: house.position.x } } });
  expect(burn?.at?.door).toBeDefined();

  // scéna A: pár mužů chodí ke dveřím a zpět s nákladem, než dům vzplane (e2e běží s omezeným
  // pohybem – nosiči stojí ve dveřích a s nákladem v půli cesty)
  const door = burn!.at!.door!;
  const carrying = async (): Promise<boolean> => {
    const riders = (await a.evaluate(() => window.__bohemiaE2E?.journeyScene?.()))?.riders ?? [];
    return riders.some((r) => r.work === 'carry' || Math.hypot(r.x - door.x, r.z - door.z) < 0.5);
  };
  await expect.poll(carrying, { timeout: 90_000, intervals: [500] }).toBe(true);
  if (SHOTS) {
    await a.evaluate(([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!, 28), [door.x, door.z]);
    await expect.poll(carrying, { timeout: 30_000, intervals: [250] }).toBe(true);
    await a.waitForTimeout(1500);
    await a.screenshot({
      path: `${SHOTS}/pleneni-domu.png`,
      clip: { x: 400, y: 200, width: 480, height: 300 },
    });
  }

  // události na poslední den, do kterého ves smí, a ten den ves dopočte znovu (jako u mostu)
  const lastHeld = held.throughDay ?? held.day - 1;
  await query(
    `UPDATE village_inbox SET day = $2 WHERE village_id = $1
       AND body->>'kind' IN ('building-fire', 'house-plunder')`,
    [villageB, lastHeld],
  );
  await changeVillageStateById(villageB, (st) => ({
    ...st,
    lastDay: Math.min(st.lastDay, lastHeld - 1),
  }));
  worker?.kill('SIGCONT');

  // ves B: vyplenění a požár od nepřítele v kronice, dům poničený
  await expect
    .poll(
      async () => {
        await pollVillage(b);
        const st = await villageStateById(villageB);
        const kinds = (st.chronicle ?? []).map((e) =>
          e.kind === 'fire' && e.arson === true ? 'arson' : e.kind,
        );
        return kinds.includes('house-plundered') && kinds.includes('arson');
      },
      { timeout: 180_000, intervals: [2000] },
    )
    .toBe(true);
  const after = await villageStateById(villageB);
  const plundered = (after.chronicle ?? []).find((e) => e.kind === 'house-plundered');
  expect(plundered?.kind === 'house-plundered' && plundered.food.grainKg).toBeGreaterThan(0);
  expect(after.dwellings.find((d) => d.id === house.id)?.condition ?? 0).toBeLessThan(0.2);

  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

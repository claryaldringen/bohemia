import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import {
  caravanDepartures,
  caravanGraph,
  caravanPlanCells,
  milliDayAt,
  planCaravanRoute,
  trailPath,
  type GridCell,
  type JourneyState,
  type MerchantCaravan,
} from '@bohemia/game';
import { E2E_ENV } from '../playwright.config';
import { useUniqueClientIp } from './helpers';
import {
  placedJourney,
  placeJourney,
  placeReturning,
  screenOf,
  sendLord,
  villageWithMen,
} from './journey-helpers';
import {
  changeVillageStateById,
  pollVillage,
  query,
  readyScene,
  villageIdOf,
  villageState,
} from './village-helpers';

// Přepadení karavany kupců ve scéně (groups.md – bod 24; plán 2026-12-06-groups – Úloha B14, web),
// hra s workerem: karavana kupců stojí na cizí mapě (pomalý svět e2e – mapu přejede za den), skupina
// vojvody A se na ni postaví. A přejde na cizí mapu (portrét v liště), karavanu vidí, tlačítko Útok
// a klik na ni – boj s kupci ve scéně, po vítězství kořist (vozy, voli, mince) ve stádu výpravy,
// karavana zmizí z pohledu a ze scény, sražení kupci jsou zajatci skupiny; Domů a kořist je ve vsi.

const WORKER_DIR = path.join(import.meta.dirname, '../../worker');
/** Seed světa e2e (`DEFAULT_WORLD_SEED` – E2E_ENV nenastavuje `WORLD_SEED`). */
const WORLD_SEED = 500_001;
const WORLD = {
  startMs: Date.parse(E2E_ENV.WORLD_START),
  endMs: Date.parse(E2E_ENV.WORLD_END),
};
/** Klíč karavany testu – rok, kdy svět e2e neodjíždí (krok karavan ji nepřepíše odjezdem). */
const KEY = 'caravan:1499:0';
let worker: ChildProcess | null = null;
let output = '';
let exited: Promise<number | null> = Promise.resolve(null);

test.describe.configure({ mode: 'serial', timeout: 900_000 });

test.beforeAll(async () => {
  await query('TRUNCATE "user" CASCADE', []);
  await query('DELETE FROM merchant_caravan', []);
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

const cellKey = (c: GridCell): string => `${c.x},${c.y}`;

/**
 * Karavana kupců světa e2e na mapě uprostřed vnitřního spojení své cesty (jako `caravanOnMiddleMap`
 * v testech jádra) – vjela na ni před půl přejezdem, stojí tedy v půli mapy; s měšcem.
 */
function caravanOnMap(nowMs: number): { caravan: MerchantCaravan; cell: GridCell } {
  const graph = caravanGraph(WORLD_SEED);
  const view = { worldSeed: WORLD_SEED, facts: () => null, knownToll: () => 0, dayCoins: 1 };
  for (const d of caravanDepartures(WORLD_SEED, 600)) {
    const plan = planCaravanRoute(view, { kind: 'gate', gate: d.fromGate }, d.toGate);
    if (plan === null) continue;
    const cells = caravanPlanCells(WORLD_SEED, plan);
    for (const [leg, l] of plan.legs.entries()) {
      if (l.kind !== 'trail' || graph.gateByEdge.has(`${l.block.x},${l.block.y},${l.dir}`))
        continue;
      const trail = trailPath(WORLD_SEED, { block: l.block, dir: l.dir })!;
      const forward = l.to > l.from;
      const last = trail.length - 1;
      if (l.from !== (forward ? 0 : last) || l.to !== (forward ? last : 0) || last < 4) continue;
      const index = forward ? 2 : last - 2;
      const cell = trail[index]!;
      const k = cells.findIndex((c) => cellKey(c) === cellKey(cell));
      if (k < 2 || k + 2 >= cells.length) continue;
      const milliDay = milliDayAt(nowMs, WORLD) - 2600;
      return {
        caravan: {
          key: KEY,
          fromGate: d.fromGate,
          toGate: d.toGate,
          plan,
          leg,
          at: { kind: 'trail', block: l.block, dir: l.dir, index, forward },
          milliDay,
          purse: 900,
        },
        cell,
      };
    }
  }
  throw new Error('Svět e2e bez karavany s mapou uprostřed spojení.');
}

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

/** Zastaví worker (SIGSTOP) mimo uložení kontrolního bodu výpravy (jako group-raid.spec.ts). */
async function pauseWorker(settlementId: string): Promise<void> {
  for (;;) {
    worker?.kill('SIGSTOP');
    const free = await query(
      `SELECT 1 FROM journey_checkpoint c
         JOIN journey j ON j.id = c.journey_id
         JOIN settlement s ON s.owner_id = j.player_id
       WHERE s.id = $1 FOR SHARE OF c NOWAIT`,
      [settlementId],
    ).then(
      () => true,
      () => false,
    );
    if (free) return;
    worker?.kill('SIGCONT');
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

/** Lidé karavan ve scéně – klíč a bod (e2e háček `travellerSpots`). */
function spotsOf(page: Page): Promise<{ key: string; x: number; z: number }[]> {
  return page.evaluate(() => window.__bohemiaE2E?.travellerSpots?.() ?? []);
}

test('Přepadení karavany kupců: Útok ve scéně, boj, kořist domů, karavana zmizí', async ({
  browser,
}) => {
  const ctx = await browser.newContext();
  await useUniqueClientIp(ctx);
  const a = await ctx.newPage();
  await a.route('**/models/**', (route) => route.abort());
  const A = await villageWithMen(a, 'prepad', 'Bořivoj');
  const before = await villageState(A.seat.settlementId);
  const { caravan, cell } = caravanOnMap(Date.now());
  await query('INSERT INTO merchant_caravan (key, body) VALUES ($1, $2)', [caravan.key, caravan]);

  // vojvoda A vyrazí; skupina se (zápisem do bodu výjezdu) ocitne na mapě karavany
  await sendLord(a, A, { x: A.dwelling.x + 45, z: A.dwelling.z });
  const placed = { tick: null as number | null };
  await expect
    .poll(() => placedJourney(A.seat.settlementId, cell, { x: 0, z: 0 }, placed), {
      timeout: 180_000,
      intervals: [2000],
    })
    .toBe(true);

  // portrét v liště přepne scénu na mapu vojvody – karavana je ve scéně (`/api/travellers?map=`)
  const foreign = a.getByTestId('foreign-scene');
  await expect
    .poll(
      async () => {
        if ((await foreign.count()) === 0) await a.getByTestId('lord-away-badge').click();
        return foreign.getAttribute('data-cell', { timeout: 5000 }).catch(() => null);
      },
      { timeout: 90_000, intervals: [3000] },
    )
    .toBe(cellKey(cell));
  await expect(readyScene(a)).toBeVisible({ timeout: 150_000 });
  await expect
    .poll(async () => (await spotsOf(a)).filter((s) => s.key === KEY).length, { timeout: 60_000 })
    .toBeGreaterThan(0);
  const spot = (await spotsOf(a)).find((s) => s.key === KEY)!;
  // skupina stojí u karavany (dohled) – kus vedle ní; až worker zápis převezme (krok rozběhnutý
  // před zápisem by ji vrátil, kde stála)
  const near = { x: spot.x + 30, z: spot.z };
  let wrote: number | null = null;
  await expect
    .poll(
      async () => {
        const s = await journeyOf(A.seat.settlementId);
        const g = s?.groups[0];
        const there = g !== undefined && Math.hypot(g.pos.x - near.x, g.pos.z - near.z) < 1;
        if (there && wrote !== null && s!.tick > wrote) return true;
        if (!there || wrote === null) wrote = await placeJourney(A.seat.settlementId, cell, near);
        return false;
      },
      { timeout: 120_000, intervals: [2000] },
    )
    .toBe(true);
  await a.evaluate(([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!, 70), [spot.x, spot.z]);

  // tlačítko Útok a klik na karavanu – Útok na karavanu; jakmile boj stojí v bodu, worker stojí
  const attack = a.getByTestId('expedition-attack');
  await expect(attack).toBeEnabled({ timeout: 60_000 });
  await expect
    .poll(
      async () => {
        const s = await journeyOf(A.seat.settlementId);
        if (s?.caravanRaids?.some((r) => r.battle !== undefined)) {
          await pauseWorker(A.seat.settlementId);
          return true;
        }
        if (!s?.parties.some((p) => p.attack?.kind === 'caravan')) {
          const now = (await spotsOf(a)).find((x) => x.key === KEY);
          if (now) {
            if ((await attack.getAttribute('aria-pressed')) !== 'true') await attack.click();
            const at = await screenOf(a, now.x, now.z);
            await a.mouse.click(at.x, at.y - 10);
          }
        }
        return false;
      },
      { timeout: 240_000, intervals: [3000] },
    )
    .toBe(true);

  // boj ve scéně: kupci v šiku u stojící karavany (pohled výpravy `caravanRaids`)
  await expect
    .poll(
      async () =>
        a.evaluate(() =>
          (window.__bohemiaE2E?.armyStats?.() ?? []).reduce((n, s) => n + s.count, 0),
        ),
      { timeout: 90_000, intervals: [2000] },
    )
    .toBeGreaterThan(1);
  await a.screenshot({ path: test.info().outputPath('caravan-raid.png'), scale: 'css' });

  // vítězství: kupce zápis do bodu srazí k zemi (zranění, ne mrtví) – o výsledku boje hrstky mužů
  // s kupci by jinak rozhodla náhoda (i kupci s kouskem zdraví je zlomí); zápis jen, když worker
  // stojí (`pauseWorker`), takt bodu i stavu o jeden dál – krok rozběhnutý před zastavením tak
  // uložení vzdá (`stale`) a načte stav se sraženými kupci
  const standing = (fighters: { id: string; state: string }[]): boolean =>
    fighters.some((f) => f.id.startsWith('d:') && f.state !== 'down');
  const weaken = async (): Promise<void> => {
    const st = await journeyOf(A.seat.settlementId);
    const fighters = st?.caravanRaids?.[0]?.battle?.fighters ?? [];
    if (!st || !standing(fighters)) return;
    for (const f of fighters) {
      if (!f.id.startsWith('d:') || f.state === 'down') continue;
      Object.assign(f, { health: 0, state: 'down', killed: false, aim: null, breachAt: null });
      f.route = [];
    }
    st.tick += 1;
    await query(
      `UPDATE journey_checkpoint SET state = $2, tick = $3 WHERE journey_id = (SELECT j.id
         FROM journey j JOIN settlement st ON st.owner_id = j.player_id
         WHERE st.id = $1 AND j.status = 'active')`,
      [A.seat.settlementId, st, st.tick],
    );
  };
  await weaken();
  worker?.kill('SIGCONT');
  await expect
    .poll(
      async () => {
        const st = await journeyOf(A.seat.settlementId);
        if (st?.caravanRaids?.[0]?.robbed === true) return (st.herd?.goods?.coins ?? 0) > 0;
        const fighters = st?.caravanRaids?.[0]?.battle?.fighters ?? [];
        if (standing(fighters)) {
          await pauseWorker(A.seat.settlementId);
          await weaken();
          worker?.kill('SIGCONT');
        }
        return false;
      },
      { timeout: 300_000, intervals: [1000] },
    )
    .toBe(true);
  // přepadená karavana zmizí z pohledu i ze scény (záznam světa smaže až další krok karavan – den)
  await expect
    .poll(
      () =>
        a.evaluate(async (c) => {
          const r = await fetch(`/api/travellers?map=${c}`, { cache: 'no-store' });
          return ((await r.json()) as { travellers: { key: string }[] }).travellers.map(
            (t) => t.key,
          );
        }, cellKey(cell)),
      { timeout: 60_000 },
    )
    .not.toContain(KEY);
  await expect
    .poll(async () => (await spotsOf(a)).filter((x) => x.key === KEY).length, { timeout: 90_000 })
    .toBe(0);

  // Domů: kořist (vozy, voli, mince) ve vsi
  await a.getByTestId('expedition-home').click();
  const back = { x: A.dwelling.x + 45, z: A.dwelling.z };
  const cellA = (await journeyOf(A.seat.settlementId))!.home.cell;
  await expect
    .poll(
      async () => {
        await placeReturning(A.seat.settlementId, cellA, back);
        // upozornění říká, odkud se vrátil (Martin 11. 12. 2026: „upozornění … neříkají vůbec nic“)
        return a
          .getByText(/^Bořivoj se vrátil z přepadení karavany/)
          .first()
          .isVisible();
      },
      { timeout: 300_000, intervals: [1000] },
    )
    .toBe(true);
  // kořist jde do vsi schránkou (`campaign-return`) na další herní den – ve zpomaleném světě e2e
  // za hodiny
  const villageId = await villageIdOf(A.seat.settlementId);
  type Goods = { coins?: number; fourWheelCarts?: number };
  await expect
    .poll(
      async () => {
        const rows = await query<{ goods: Goods | null }>(
          `SELECT body->'result'->'loot'->'goods' AS goods FROM village_inbox
           WHERE village_id = $1 AND body->>'kind' = 'campaign-return'`,
          [villageId],
        );
        return rows.some((r) => (r.goods?.coins ?? 0) > 0 && (r.goods?.fourWheelCarts ?? 0) > 0);
      },
      { timeout: 60_000 },
    )
    .toBe(true);
  // Výprava po návratu vojvody běží dál: sražení kupci jsou zajatci skupiny a stojí na místě boje
  // (groups.md, řádek 40 – bez rozkazu po 3 dnech odejdou; kupec nemá domov, odejde ze světa), takže
  // ves A drží mez výpravy (`throughDay`) a dál, než ji worker spočte, nedopočte. Při zastaveném
  // workeru se události schránky přesunou na poslední den, do kterého ves smí, a ves ten den
  // dopočte znovu (napřed schránka, pak stav – jako bridge-attack.spec.ts); dopočte ji worker nebo
  // dotaz otevřené hry
  await pauseWorker(A.seat.settlementId);
  const held = (await journeyOf(A.seat.settlementId))!;
  expect(held.members.some((m) => m.captive !== undefined)).toBe(true);
  const lastHeld = held.throughDay ?? held.day - 1;
  await query(`UPDATE village_inbox SET day = $2 WHERE village_id = $1 AND day > $2`, [
    villageId,
    lastHeld,
  ]);
  await changeVillageStateById(villageId, (st) => ({
    ...st,
    lastDay: Math.min(st.lastDay, lastHeld - 1),
  }));
  worker?.kill('SIGCONT');
  await expect
    .poll(
      async () => {
        await pollVillage(a);
        const s = await villageState(A.seat.settlementId);
        return (
          (s.coins ?? 0) > (before.coins ?? 0) &&
          (s.carts?.length ?? 0) > (before.carts?.length ?? 0)
        );
      },
      { timeout: 120_000, intervals: [2000] },
    )
    .toBe(true);

  await ctx.close();
});

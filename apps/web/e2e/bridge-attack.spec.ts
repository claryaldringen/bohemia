import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import {
  placementVillageOf,
  type ExpeditionView,
  type JourneyState,
  type Person,
} from '@bohemia/game';
import { E2E_ENV } from '../playwright.config';
import { bridgeSite, riverMap } from './bridge-helpers';
import { useUniqueClientIp } from './helpers';
import { placeJourney, screenOf, sendLord, villageWithMen } from './journey-helpers';
import {
  changeVillageState,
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

// Útok skupiny na most (bridges.md – Zničení ve válce; Martin 8. 12. 2026: „U mostu ať přesekají
// pilíře“), hra s workerem: skupina vojvody A stojí na mapě vsi B u jejího dřevěného mostu přes
// řeku. A přejde na cizí mapu (portrét v liště), tlačítko Útok a klik na most – muži dojdou
// k pilíři a sekají (klip sekery). Sekání zrychlí zápis práce do bodu výpravy jen při zastaveném
// workeru; most padne, ves B ho má přeseknutý (kronika), A ho vidí jako zbytky pilot.
// Ves B se o pádu dozví schránkou až další herní den (ve zpomaleném světě e2e za hodiny) – test
// událost přesune na poslední den, do kterého ves smí, a ten den ves dopočte znovu.
// Snímek sekání: `E2E_SHOTS_DIR` (cizí scéna pak načte modely; jinak se snímek nepořizuje).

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

/** Klíče staveb, které výprava hráče ví o mapě, kde stojí její první hlouček (`/api/journey`). */
async function seenKeys(page: Page): Promise<string[]> {
  const body = await page.evaluate(async () => {
    const response = await fetch('/api/journey', { cache: 'no-store' });
    return (await response.json()) as { views?: unknown };
  });
  const view = ((body.views ?? []) as ExpeditionView[])[0];
  const cell = view?.parties[0]?.groups[0]?.cell;
  const seen = view && cell ? view.seen[`${cell.x},${cell.y}`] : undefined;
  return seen?.parts.map((p) => p.key) ?? [];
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

test('Útok na dřevěný most cizí vsi: muži sekají pilíř, most padne, ves ho má v kronice', async ({
  browser,
}) => {
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.route('**/models/**', (route) => route.abort());
  // hráči po sobě – souběžné umístění dvou sídel na mapu světa může zvolit totéž políčko
  const A = await villageWithMen(a, 'mosta', 'Bořivoj');
  const { email: emailB } = await newPlayer(b, 'mostb');
  await riverMap(emailB);
  await b.reload();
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
  // dřevěný most přes řeku u vsi B (zapsaný hotový – stavbu pokrývá bridges.spec.ts)
  const before = await villageState(seatB.settlementId);
  const site = bridgeSite(seatB.landscape, placementVillageOf(before, before.lastDay), dwellingB);
  let bridgeId = -1;
  await changeVillageState(seatB.settlementId, (st) => {
    bridgeId = st.nextId;
    return {
      ...st,
      nextId: bridgeId + 1,
      bridges: [
        {
          id: bridgeId,
          kind: 'wood',
          ends: site.span.ends,
          ...(site.span.over ? { over: site.span.over } : {}),
          builtDay: st.lastDay - 5,
        },
      ],
    };
  });
  const [e0, e1] = site.span.ends;
  const d = (e: readonly [number, number]): number =>
    Math.hypot(e[0] - dwellingB.x, e[1] - dwellingB.z);
  const end = d(e0) <= d(e1) ? e0 : e1;
  const mid = { x: (e0[0] + e1[0]) / 2, z: (e0[1] + e1[1]) / 2 };
  const cellB = await cellOf(seatB.settlementId);

  // vojvoda A vyrazí; skupina se (zápisem do bodu výjezdu při zastaveném workeru) ocitne na mapě B
  // na břehu 15 m od konce mostu směrem ke vsi a most vidí
  await sendLord(a, A, { x: A.dwelling.x + 45, z: A.dwelling.z });
  const toVillage = Math.hypot(dwellingB.x - end[0], dwellingB.z - end[1]);
  const start = {
    x: end[0] + ((dwellingB.x - end[0]) / toVillage) * 15,
    z: end[1] + ((dwellingB.z - end[1]) / toVillage) * 15,
  };
  await expect
    .poll(
      async () => {
        const groups = (await journeyOf(A.seat.settlementId))?.groups ?? [];
        if (!groups.some((g) => g.cell.x === cellB.x && g.cell.y === cellB.y)) {
          await placeStopped(A.seat.settlementId, cellB, start);
          return false;
        }
        return (await seenKeys(a)).includes(`bridge:${bridgeId}`);
      },
      { timeout: 180_000, intervals: [2000] },
    )
    .toBe(true);

  // klik na portrét v liště přepne scénu na mapu vojvody (vojvoda vybraný); pro snímek s modely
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
  await a.evaluate(([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!, 60), [mid.x, mid.z]);
  await expect
    .poll(() => a.evaluate(() => window.__bohemiaE2E!.foreignVillage!().bridges), {
      timeout: 60_000,
    })
    .toEqual([{ id: bridgeId, gone: null }]);

  // tlačítko Útok a klik na mostovku – skupina dostane cíl most a jde sekat
  const attack = a.getByTestId('expedition-attack');
  await expect(attack).toBeEnabled({ timeout: 60_000 });
  await expect
    .poll(
      async () => {
        const s = await journeyOf(A.seat.settlementId);
        if (s?.parties.some((p) => p.attack?.kind === 'bridge')) return true;
        if ((await attack.getAttribute('aria-pressed')) !== 'true') await attack.click();
        const at = await screenOf(a, mid.x, mid.z);
        await a.mouse.click(at.x, at.y);
        return false;
      },
      { timeout: 180_000, intervals: [3000] },
    )
    .toBe(true);
  const target = (await journeyOf(A.seat.settlementId))!.parties[0]!.attack!;
  expect(target).toMatchObject({ kind: 'bridge', villageId: expect.any(String), bridgeId });

  // muži sekají: práce na pilíři začala a ve scéně je sekáč s klipem sekery
  await expect
    .poll(async () => ((await journeyOf(A.seat.settlementId))?.bridgeCuts?.[0]?.done ?? 0) > 0, {
      timeout: 180_000,
      intervals: [1000],
    })
    .toBe(true);
  await expect
    .poll(
      () =>
        a.evaluate(() =>
          window.__bohemiaE2E!.journeyScene!().riders.some((r) => r.own && r.work === 'fell'),
        ),
      { timeout: 60_000 },
    )
    .toBe(true);
  await pauseWorker(A.seat.settlementId);
  if (SHOTS) {
    // kamera nad vodou šikmo ke středu mostu – stromy na břehu za sekáči pilíř nezakryjí
    const pier = target.kind === 'bridge' ? target.pos : mid;
    const alpha = Math.atan2(mid.z - pier.z, mid.x - pier.x) + 0.5;
    await a.evaluate(
      ([x, z, al]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!, 22, al),
      [pier.x, pier.z, alpha],
    );
    await a.waitForTimeout(4000);
    await a.screenshot({
      path: `${SHOTS}/most-sekani.png`,
      clip: { x: 320, y: 160, width: 640, height: 400 },
    });
  }

  // zrychlení: práce nad celou do bodu výpravy jen při zastaveném workeru, takt bodu i stavu o jeden
  // dál (krok rozběhnutý před zastavením uložení vzdá); krok ji srovná na celou a most padne
  const s = (await journeyOf(A.seat.settlementId))!;
  s.bridgeCuts![0]!.done = 1e6;
  s.tick += 1;
  await query(
    `UPDATE journey_checkpoint SET state = $2, tick = $3 WHERE journey_id = (SELECT j.id
       FROM journey j JOIN settlement st ON st.owner_id = j.player_id
       WHERE st.id = $1 AND j.status = 'active')`,
    [A.seat.settlementId, s, s.tick],
  );
  worker?.kill('SIGCONT');

  // most padl: ves B má událost `bridge-cut` ve schránce (výprava ji zapíše s uloženým bodem,
  // kde je práce hotová) a muži u pilíře přestali sekat
  const villageB = await villageIdOf(seatB.settlementId);
  const cutEvents = (): Promise<{ day: number }[]> =>
    query<{ day: number }>(
      `SELECT day FROM village_inbox WHERE village_id = $1 AND body->>'kind' = 'bridge-cut'`,
      [villageB],
    );
  await expect
    .poll(async () => (await cutEvents()).length, { timeout: 180_000, intervals: [1000] })
    .toBe(1);
  expect((await journeyOf(A.seat.settlementId))?.bridgeCuts?.[0]?.fell).toBe(true);
  await expect
    .poll(
      () =>
        a.evaluate(() =>
          window.__bohemiaE2E!.journeyScene!().riders.some((r) => r.work === 'fell'),
        ),
      { timeout: 60_000 },
    )
    .toBe(false);

  // událost je na další herní den vsi – ve zpomaleném světě e2e za hodiny. Při zastaveném
  // workeru se přesune na poslední den, do kterého ves smí (mez výpravy `throughDay` – skupina
  // stojí na mapě vsi), a ves ten den dopočte znovu (napřed schránka, pak stav – jako
  // multiplayer-war.spec.ts); dopočte ji worker nebo dotaz otevřené hry
  await pauseWorker(A.seat.settlementId, villageB);
  const held = (await journeyOf(A.seat.settlementId))!;
  const lastHeld = held.throughDay ?? held.day - 1;
  expect((await cutEvents())[0]!.day).toBeGreaterThan(lastHeld);
  await query(
    `UPDATE village_inbox SET day = $2 WHERE village_id = $1 AND body->>'kind' = 'bridge-cut'`,
    [villageB, lastHeld],
  );
  await changeVillageStateById(villageB, (st) => ({
    ...st,
    lastDay: Math.min(st.lastDay, lastHeld - 1),
  }));
  worker?.kill('SIGCONT');

  // ves B: most přeseknutý (zbytky) a zápis v kronice; válka prvním útokem
  await expect
    .poll(
      async () => {
        await pollVillage(b);
        const bridge = (await villageStateById(villageB)).bridges?.[0];
        return bridge?.goneDay !== undefined ? (bridge.gone ?? null) : null;
      },
      { timeout: 180_000, intervals: [2000] },
    )
    .toBe('cut');
  // kronika vsi B (text „Nepřítel přesekal pilíře…“ a upozornění pokrývají unit testy – den události
  // je po přesunu týž jako předchozí pohled hry, upozornění na nový den se proto neukáže)
  const chronicle = (await villageStateById(villageB)).chronicle ?? [];
  expect(
    chronicle.some((e) => e.kind === 'bridge-lost' && e.bridgeId === bridgeId && e.cause === 'cut'),
  ).toBe(true);
  const [war] = await query<{ n: number }>(
    `SELECT count(*)::int AS n FROM war w
       JOIN house h ON h.id IN (w.house_low, w.house_high)
     WHERE w.status = 'active' AND h.player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
    [seatB.settlementId],
  );
  expect(war?.n).toBe(1);

  // A: výprava vidí ves B s padlým mostem – ve scéně jen zbytky pilot
  await expect
    .poll(() => a.evaluate(() => window.__bohemiaE2E!.foreignVillage!().bridges), {
      timeout: 180_000,
      intervals: [2000],
    })
    .toEqual([{ id: bridgeId, gone: 'cut' }]);

  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

// Vlastní most (Martin 11. 12. 2026: „Obránce může zadat útok na most kdykoli, stejně jako
// útočník“; bridges.md – Rozhodnutí 16): hráč pošle vojvodu k dřevěnému mostu vlastní vsi, tlačítko
// Útok a klik na most – muži sekají a most padne i bez války; ves dostane `bridge-cut`.
test('obránce přesekne vlastní most rozkazem Útok', async ({ browser }) => {
  const ctx = await browser.newContext();
  await useUniqueClientIp(ctx);
  const a = await ctx.newPage();
  await a.route('**/models/**', (route) => route.abort());
  const { email } = await newPlayer(a, 'mostv');
  await riverMap(email);
  await a.reload();
  await expect(readyScene(a)).toBeVisible({ timeout: 150_000 });
  const seatA = await seat(email);
  const dwelling = villageSpots(seatA.landscape).dwelling;
  await found(a, dwelling, 'Bořivoj');
  const state = await changeVillageState(seatA.settlementId, (st) => {
    const lord = st.people.find((p) => p.id === st.dynasty?.lordId)!;
    const base = Math.max(...st.people.map((p) => p.id)) + 1;
    const man = (id: number, name: string): Person => ({
      id,
      bornDay: st.lastDay - 22 * 366,
      dwellingId: lord.dwellingId,
      sex: 'male',
      line: true,
      name,
    });
    return withBuiltFirstDwelling({
      ...st,
      people: [...st.people, man(base, 'Ctibor'), man(base + 1, 'Neklan')],
    });
  });
  await pollVillage(a);
  const lordId = state.dynasty!.lordId!;
  const before = await villageState(seatA.settlementId);
  const site = bridgeSite(seatA.landscape, placementVillageOf(before, before.lastDay), dwelling);
  let bridgeId = -1;
  await changeVillageState(seatA.settlementId, (st) => {
    bridgeId = st.nextId;
    return {
      ...st,
      nextId: bridgeId + 1,
      bridges: [
        {
          id: bridgeId,
          kind: 'wood',
          ends: site.span.ends,
          ...(site.span.over ? { over: site.span.over } : {}),
          builtDay: st.lastDay - 5,
        },
      ],
    };
  });
  const [e0, e1] = site.span.ends;
  const mid = { x: (e0[0] + e1[0]) / 2, z: (e0[1] + e1[1]) / 2 };
  await pollVillage(a);
  // vojvoda vyrazí; skupina se (zápisem do bodu výjezdu při zastaveném workeru) ocitne na vlastní
  // mapě na břehu 15 m od konce mostu směrem ke dvorci a most vidí
  await sendLord(a, { dwelling, lordId }, { x: dwelling.x + 45, z: dwelling.z });
  const d = (e: readonly [number, number]): number =>
    Math.hypot(e[0] - dwelling.x, e[1] - dwelling.z);
  const end = d(e0) <= d(e1) ? e0 : e1;
  const toVillage = Math.hypot(dwelling.x - end[0], dwelling.z - end[1]);
  const start = {
    x: end[0] + ((dwelling.x - end[0]) / toVillage) * 15,
    z: end[1] + ((dwelling.z - end[1]) / toVillage) * 15,
  };
  const cellA = await cellOf(seatA.settlementId);
  await expect
    .poll(
      async () => {
        const groups = (await journeyOf(seatA.settlementId))?.groups ?? [];
        const near = groups.some((g) => Math.hypot(g.pos.x - start.x, g.pos.z - start.z) < 3);
        if (!near) await placeStopped(seatA.settlementId, cellA, start);
        return near;
      },
      { timeout: 180_000, intervals: [2000] },
    )
    .toBe(true);
  await a.evaluate(([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!, 60), [mid.x, mid.z]);
  const attack = a.getByTestId('expedition-attack');
  await expect(attack).toBeEnabled({ timeout: 60_000 });
  await expect
    .poll(
      async () => {
        const j = await journeyOf(seatA.settlementId);
        if (j?.parties.some((p) => p.attack?.kind === 'bridge')) return true;
        if ((await attack.getAttribute('aria-pressed')) !== 'true') await attack.click();
        const at = await screenOf(a, mid.x, mid.z);
        await a.mouse.click(at.x, at.y);
        return false;
      },
      { timeout: 180_000, intervals: [3000] },
    )
    .toBe(true);
  expect((await journeyOf(seatA.settlementId))!.parties[0]!.attack).toMatchObject({
    kind: 'bridge',
    bridgeId,
  });
  // práce na pilíři začala; zrychlení jako v testu útoku na cizí most
  await expect
    .poll(async () => ((await journeyOf(seatA.settlementId))?.bridgeCuts?.[0]?.done ?? 0) > 0, {
      timeout: 180_000,
      intervals: [1000],
    })
    .toBe(true);
  await pauseWorker(seatA.settlementId);
  const s = (await journeyOf(seatA.settlementId))!;
  s.bridgeCuts![0]!.done = 1e6;
  s.tick += 1;
  await query(
    `UPDATE journey_checkpoint SET state = $2, tick = $3 WHERE journey_id = (SELECT j.id
       FROM journey j JOIN settlement st ON st.owner_id = j.player_id
       WHERE st.id = $1 AND j.status = 'active')`,
    [seatA.settlementId, s, s.tick],
  );
  worker?.kill('SIGCONT');
  const villageA = await villageIdOf(seatA.settlementId);
  await expect
    .poll(
      async () =>
        (
          await query(
            `SELECT 1 FROM village_inbox WHERE village_id = $1 AND body->>'kind' = 'bridge-cut'`,
            [villageA],
          )
        ).length,
      { timeout: 180_000, intervals: [1000] },
    )
    .toBe(1);
  // vlastní most válku nezaloží
  const [war] = await query<{ n: number }>(
    `SELECT count(*)::int AS n FROM war w
       JOIN house h ON h.id IN (w.house_low, w.house_high)
     WHERE w.status = 'active' AND h.player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
    [seatA.settlementId],
  );
  expect(war?.n).toBe(0);
  await ctx.close();
});

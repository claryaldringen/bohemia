import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { E2E_ENV } from '../playwright.config';
import { useUniqueClientIp } from './helpers';
import {
  journeyScene,
  placeJourney,
  screenOf,
  screenOfVisible,
  selectPeople,
  sendSelected,
  villageWithMen,
} from './journey-helpers';
import { pollVillage, query } from './village-helpers';

// Útok skupiny výpravy a ves reaguje (groups.md – body 8, 9; plán 2026-12-06-groups – Úloha A5),
// hra s workerem: skupina rodu B stojí u vsi A; A vybere vojvodu, tlačítko Útok a klik na jezdce B
// – přepadení bez války. Válka začne prvním bojem (počet válek 1), hráč B dostane
// upozornění „Bořivoj napadl naše lidi!“ (vidí ho i na cizí mapě, kde sleduje skupinu – web-ui.md –
// Řádky upozornění) a ves A za války skupinu B spatří –
// „Vesničan spatřil cizí vojsko u vsi …!“ (řetěz varování – Úloha B5). Obránce řídí své lidi
// v boji (Úloha B6): B vybere svého muže v boji klikem ve scéně, pravým tlačítkem ho pošle na
// útočníka a pak skupinu pošle Domů. Obě skupiny jdou ve třech (vojvoda a dva muži rodu); worker
// po otevření boje stojí (SIGSTOP), dokud B neklikne – boj v bodu výpravy A pak běží.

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

/** Je skupina výpravy hráče ze sídla `settlementId` v uloženém bodu napadená (`engaged`)? */
async function engaged(settlementId: string): Promise<boolean> {
  const rows = await query<{ engaged: boolean }>(
    `SELECT c.state->'parties'->0 ? 'engaged' AS engaged FROM journey j
       JOIN journey_checkpoint c ON c.journey_id = j.id
       JOIN settlement s ON s.owner_id = j.player_id
     WHERE s.id = $1 AND j.status = 'active'`,
    [settlementId],
  );
  return rows[0]?.engaged === true;
}

/**
 * Zapisuje texty všech řádků upozornění, které se kdy objevily (řádek žije jen `NOTICE_MS` a server
 * ho po vyzvednutí označí za přečtený – test by ho při pomalém stroji minul; dotaz na ves vyzvedne
 * i upozornění, které test teprve hledá). Přidat před prvním načtením stránky.
 */
async function recordNotices(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen = new Set<string>();
    (window as unknown as { __noticesSeen: Set<string> }).__noticesSeen = seen;
    const scan = (): void => {
      for (const el of document.querySelectorAll('[data-testid="village-notice"]')) {
        seen.add(el.textContent ?? '');
      }
    };
    new MutationObserver(scan).observe(document, { childList: true, subtree: true });
  });
}

/** Upozornění s textem `text` se v řádcích upozornění objevilo (dotaz na ves je vyzvedne). */
async function notice(page: Page, text: RegExp): Promise<void> {
  await expect
    .poll(
      async () => {
        await pollVillage(page);
        return page.evaluate(
          (source) =>
            [...(window as unknown as { __noticesSeen: Set<string> }).__noticesSeen].some((t) =>
              new RegExp(source).test(t),
            ),
          text.source,
        );
      },
      { timeout: 120_000, intervals: [1000] },
    )
    .toBe(true);
}

/**
 * Pravým tlačítkem pošle vybrané lidi na bod `to` a čeká na Domů; klik se opakuje, dokud výprava
 * nevyjede (první klik pod zátěží stroje občas padne, než se scéna po výběru ustálí).
 */
async function sendUntilAway(page: Page, to: { x: number; z: number }): Promise<void> {
  await expect
    .poll(
      async () => {
        // cíl mimo záběr – kamera se k němu posune (`screenOfVisible`)
        const target = await screenOfVisible(page, to).catch(() => null);
        if (target) await page.mouse.click(target.x, target.y, { button: 'right' });
        return page
          .getByTestId('expedition-home')
          .isVisible({ timeout: 4000 })
          .catch(() => false);
      },
      { timeout: 90_000, intervals: [500] },
    )
    .toBe(true);
}

test('Útok na skupinu jiného rodu: boj ve scéně, válka, napadení, cizí vojsko u vsi a obránce Domů', async ({
  browser,
}) => {
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.route('**/models/**', (route) => route.abort());
  for (const page of [a, b]) await recordNotices(page);
  // hráči po sobě – souběžné umístění dvou sídel na mapu světa může zvolit totéž políčko
  const A = await villageWithMen(a, 'utoka', 'Bořivoj');
  const B = await villageWithMen(b, 'utokb', 'Vratislav');
  // ochrana nového rodu B skončila (war.md – Ochrana nového hráče) – jinak by Útok odmítla
  await query(
    `UPDATE house SET created_at = now() - interval '60 days', placed_at = now() - interval '60 days'
     WHERE ended_at IS NULL AND player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
    [B.seat.settlementId],
  );

  // výprava B (vojvoda a dva muži) stojí u vsi A – A ji vidí
  await selectPeople(b, [B.lordId, ...B.menIds]);
  await sendSelected(b, { x: B.dwelling.x + 45, z: B.dwelling.z });
  const [cellA] = await query<{ x: number; y: number }>(
    'SELECT grid_x AS x, grid_y AS y FROM settlement WHERE id = $1',
    [A.seat.settlementId],
  );
  const near = { x: A.dwelling.x + 20, z: A.dwelling.z - 25 };
  await expect
    .poll(
      async () => {
        await placeJourney(B.seat.settlementId, cellA!, near);
        return (await journeyScene(a)).riders.some((r) => !r.own);
      },
      { timeout: 120_000, intervals: [2000] },
    )
    .toBe(true);

  // B sleduje svou skupinu na mapě vsi A (odznak výjezdu) – boj uvidí hned. Přesun v DB takt bodu
  // nemění, prohlížeč B se o něm dozví až s dalším uloženým bodem workeru – do té doby odznak ukáže
  // skupinu doma; zápis polohy a klik se opakují, dokud scéna cizí mapu neukáže (jako expeditions.spec)
  await expect
    .poll(
      async () => {
        await placeJourney(B.seat.settlementId, cellA!, near);
        await b.getByTestId('lord-away-badge').click();
        return b
          .getByTestId('foreign-scene')
          .getAttribute('data-cell', { timeout: 1000 })
          .catch(() => null);
      },
      { timeout: 120_000, intervals: [2000] },
    )
    .toBe(`${cellA!.x},${cellA!.y}`);
  // B upozornění napadení uvidí i na cizí mapě (řádek žije `NOTICE_MS`, proto se hlídá souběžně
  // s útokem A); dřív se tam řádky nekreslily a upozornění, které server už označil za přečtené,
  // se ztratilo
  const attackedSeen = expect
    .poll(
      async () => {
        await pollVillage(b);
        const onForeign = await b.getByTestId('foreign-scene').count();
        const lines = await b
          .getByTestId('village-notice')
          .filter({ hasText: 'Bořivoj napadl naše lidi!' })
          .count();
        return onForeign > 0 && lines > 0;
      },
      { timeout: 240_000, intervals: [1000] },
    )
    .toBe(true);
  // chyba se ohlásí až u `await` níž, ne jako neobsloužené odmítnutí
  attackedSeen.catch(() => undefined);
  // A pošle vojvodu a dva muže kousek od vsi; vybraní – tlačítko Útok a klik na jezdce B
  await selectPeople(a, [A.lordId, ...A.menIds]);
  await sendUntilAway(a, { x: A.dwelling.x - 15, z: A.dwelling.z - 25 });
  await a.evaluate(([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!), [near.x, near.z]);
  const attack = a.getByTestId('expedition-attack');
  await expect(attack).toBeEnabled({ timeout: 60_000 });
  await expect
    .poll(
      async () => {
        await pollVillage(a);
        const wars = Number(await a.getByTestId('war-count').getAttribute('data-wars'));
        // boj se otevřel – worker se zastaví, ať boj v posledním bodu výpravy A trvá, než B klikne;
        // napřed ale uloží napadení do bodu výpravy B: prohlížeč B dočte skupiny na cizí mapě (a s nimi
        // boj) jen s novým bodem vlastní výpravy
        if (wars > 0) {
          for (let i = 0; i < 50 && !(await engaged(B.seat.settlementId)); i++) {
            await a.waitForTimeout(200);
          }
          worker?.kill('SIGSTOP');
          return wars;
        }
        const rider = (await journeyScene(a)).riders.find((r) => !r.own);
        if (!rider) return 0;
        await attack.click();
        const at = await screenOf(a, rider.x, rider.z);
        await a.mouse.click(at.x, at.y - 10);
        return 0;
      },
      { timeout: 180_000, intervals: [3000] },
    )
    .toBe(1);

  // obránce řídí své lidi v boji (groups.md, bod 7; Úloha B6): B klikne na svého muže v boji ve
  // scéně (vybere jen jeho – kroužek) a pravým tlačítkem ho pošle na útočníka – záměr `defend`
  // s Útokem do výpravy A
  await expect
    .poll(
      async () => {
        const fighters = (await journeyScene(b)).fighters ?? [];
        const mine = fighters.find((f) => f.own);
        const foe = fighters.find((f) => !f.own);
        if (!mine || !foe) return 'no-fight';
        const at = await screenOf(b, mine.x, mine.z);
        await b.mouse.click(at.x, at.y - 10);
        const chosen = ((await journeyScene(b)).fighters ?? []).filter((f) => f.selected);
        // obránci jednoho hloučku stojí v boji na jednom místě (`partyDefenders`) – klik vybere
        // jednoho z nich, kteréhokoli
        if (chosen.length !== 1 || !chosen[0]!.own) return 'not-selected';
        const to = await screenOf(b, foe.x, foe.z);
        await b.mouse.click(to.x, to.y - 10, { button: 'right' });
        return 'sent';
      },
      { timeout: 120_000, intervals: [500] },
    )
    .toBe('sent');
  await expect
    .poll(
      async () => {
        const rows = await query<{ order: string | null }>(
          `SELECT i.body->'order'->>'kind' AS order FROM journey_intent i
             JOIN journey j ON j.id = i.journey_id
             JOIN settlement s ON s.owner_id = j.player_id
           WHERE s.id = $1 AND i.body->>'kind' = 'defend'`,
          [A.seat.settlementId],
        );
        return rows.map((r) => r.order);
      },
      { timeout: 30_000 },
    )
    .toContain('assault');
  worker?.kill('SIGCONT');

  // boj se otevřel (upozornění jde jen s novým bojem) – hráč napadené skupiny se to dozvěděl řádkem
  // na cizí mapě; ze sledování skupiny se vrátí domů (⌂); ves A za války skupinu B spatří
  await attackedSeen;
  await b.getByTestId('foreign-back').click();
  // řetěz varování (Úloha B5): vesničan nebo vojvoda doma skupinu spatří
  await notice(a, /Vesničan spatřil cizí vojsko u vsi/);

  // a pak skupinu pošle Domů – rozkaz projde (dřív „V boji.“): běží-li boj, dostane ho výprava A
  // (`defend` – z boje hned domů), jinak jeho výprava; skupina B na místě nezůstane
  await b.getByTestId('lord-away-badge').click();
  const home = b.getByTestId('expedition-home');
  await expect(home).toBeVisible({ timeout: 60_000 });
  await home.click();
  await expect
    .poll(
      async () => {
        const [row] = await query<{ phase: string | null }>(
          `SELECT c.state->'parties'->0->>'phase' AS phase FROM journey j
             JOIN journey_checkpoint c ON c.journey_id = j.id
             JOIN settlement s ON s.owner_id = j.player_id
           WHERE s.id = $1 AND j.status = 'active'`,
          [B.seat.settlementId],
        );
        return row?.phase ?? 'done';
      },
      { timeout: 180_000, intervals: [3000] },
    )
    .not.toBe('out')
    .catch(async (error: unknown) => {
      // stav výprav a konec výstupu workeru k rozboru, proč skupina B nevyrazila domů
      const rows = await query(
        `SELECT s.id, c.state->'parties' AS parties, c.state->'fights' AS fights FROM journey j
           JOIN journey_checkpoint c ON c.journey_id = j.id
           JOIN settlement s ON s.owner_id = j.player_id WHERE j.status = 'active'`,
        [],
      );
      console.log('DIAG', JSON.stringify(rows).slice(0, 3000), '\nWORKER', output.slice(-1500));
      throw error;
    });

  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

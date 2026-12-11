import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import {
  fortSections,
  fortSegments,
  marchGrid,
  marchPath,
  marchReachable,
  structureSpotOf,
  battleForts,
  obstaclesOf,
  outlineOf,
  proposeFortification,
  segmentState,
  startFortification,
  tileCenterWorld,
  tileOfWorldPoint,
  villageFortifications,
  type JourneyState,
  type Landscape,
  type Pos,
  type Position,
  type VillageState,
} from '@bohemia/game';
import { E2E_ENV } from '../playwright.config';
import { structureDestroyedText } from '../lib/village-view-chronicle';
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
  around,
  changeVillageState,
  changeVillageStateById,
  found,
  newPlayer,
  pollVillage,
  query,
  readyScene,
  seat,
  villageIdOf,
  villageState,
  villageStateById,
  villageSpots,
  withBuiltFirstDwelling,
  writeVillageState,
  type Seat,
} from './village-helpers';

// Útok na dřevěné stavby – úsek palisády, ohrada a modla (plán 2026-12-10-wooden-fire – Úlohy 9
// a 10; groups.md – Útok na dřevěné stavby), hra s workerem. Ves A (vojvoda, dva muži rodu a dva
// vesničané) je ve válce s vsí B (zápisem jako house-plunder.spec.ts); ves B před takovou skupinou
// uteče. Skupina A stojí zápisem u stavby B, hráč přejde na cizí mapu, zapne tlačítko Útok a klikne
// na stavbu – Útok míří na stavbu, ne na ves (záměr `attack` nese `structure`).
// Test 1 – úsek palisády (hotová palisáda zápisem, obvod z návrhu pro 'walkway', ať nevede přes
// dvůr dvorce – fortification.spec.ts; jeden úsek má zápisem stát dva díly): muži podetnou oba díly,
// skupina stojí a čeká; ves B další herní den: kronika a upozornění „Nepřítel prolomil palisádu.“,
// oba díly s průlomem. Test 2 – ohrada s volem: muž ji zapálí hned (plameny ve scéně A), ves B:
// „Nepřítel zapálil ohradu.“, vůl bez ohrady. Test 3 – modla: muži ji podetnou (ne vypálí) – zbytek
// ve scéně A hned, ves B: „Nepřítel podťal modlu.“, štěstí z modly zmizí. Snímky:
// `E2E_SHOTS_DIR`.

const WORKER_DIR = path.join(import.meta.dirname, '../../worker');
const SHOTS = process.env['E2E_SHOTS_DIR'];
let worker: ChildProcess | null = null;
let output = '';
let exited: Promise<number | null> = Promise.resolve(null);

test.describe.configure({ mode: 'serial', timeout: 1_200_000 });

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

/** Těla záměrů druhu `kind` ve výpravách hráče ze sídla `settlementId` (i skončených) v pořadí. */
async function intentsOf(settlementId: string, kind: string): Promise<Record<string, unknown>[]> {
  const rows = await query<{ body: Record<string, unknown> }>(
    `SELECT i.body FROM journey_intent i
       JOIN journey j ON j.id = i.journey_id
       JOIN settlement s ON s.owner_id = j.player_id
     WHERE s.id = $1 AND i.body->>'kind' = $2
     ORDER BY i.tick, i.seq`,
    [settlementId, kind],
  );
  return rows.map((r) => r.body);
}

/** Klíče staveb, které výprava hráče zná na mapě, kde stojí její první hlouček (`/api/journey`). */
async function seenKeys(page: Page): Promise<string[]> {
  const body = await page.evaluate(async () => {
    const response = await fetch('/api/journey', { cache: 'no-store' });
    return (await response.json()) as {
      views?: {
        parties: { groups: { cell?: { x: number; y: number } }[] }[];
        seen: Record<string, { parts: { key: string }[] }>;
      }[];
    };
  });
  const view = body.views?.[0];
  const cell = view?.parties[0]?.groups[0]?.cell;
  const seen = view && cell ? view.seen[`${cell.x},${cell.y}`] : undefined;
  return (seen?.parts ?? []).map((p) => p.key);
}

/** Políčko sídla na mapě světa. */
async function cellOf(settlementId: string): Promise<{ x: number; y: number }> {
  const [cell] = await query<{ x: number; y: number }>(
    'SELECT grid_x AS x, grid_y AS y FROM settlement WHERE id = $1',
    [settlementId],
  );
  return cell!;
}

/** Id živého rodu hráče ze sídla `settlementId`. */
async function houseOf(settlementId: string): Promise<string> {
  const [row] = await query<{ id: string }>(
    `SELECT id FROM house WHERE ended_at IS NULL
       AND player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
    [settlementId],
  );
  return row!.id;
}

/**
 * Zastaví worker (SIGSTOP) mimo uložení kontrolního bodu výpravy a s `villageId` i mimo zápis té
 * vsi (jako church-attack.spec.ts) – test pak bod i ves zapíše bez souběhu.
 */
async function pauseWorker(settlementId: string, villageId?: string): Promise<void> {
  for (;;) {
    worker?.kill('SIGSTOP');
    await new Promise((resolve) => setTimeout(resolve, 300));
    const free = await query(
      `SELECT 1 FROM journey_checkpoint c
         JOIN journey j ON j.id = c.journey_id
         JOIN settlement s ON s.owner_id = j.player_id
       WHERE s.id = $1 FOR SHARE OF c, j NOWAIT`,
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
 * o jeden za uložený (jako church-attack.spec.ts): krok rozběhnutý před zastavením pak uložení
 * vzdá (`stale`) a další kolo počítá od zápisu.
 */
async function placeStopped(
  settlementId: string,
  cell: { x: number; y: number },
  pos: Pos,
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

/** Co test potřebuje vědět o stavbě vsi B, na kterou skupina A zaútočí. */
interface Target {
  /** Klíč stavby v poznatcích výpravy (`fortification:3`, `pen:7`, `sacred:9`). */
  key: string;
  /** Kde skupina A stojí, než na stavbu klikne (dojde odtud k stavbě po mřížce pochodu). */
  start: Pos;
  /** Kam se otočí kamera. */
  focus: Pos;
  /** Bod krajiny, na který hráč klikne (stavba pod kurzorem). */
  click: Pos;
  /** Druh cíle (`VillageTarget.kind`), který klik na `click` ve scéně vybere. */
  hitKind: string;
  /** Je to cíl Útoku na tuto stavbu? (`structure` z těla záměru `attack`.) */
  aimedAt: (structure: Record<string, unknown>) => boolean;
}

interface Duel {
  a: Page;
  b: Page;
  ctxs: BrowserContext[];
  A: Awaited<ReturnType<typeof villageWithMen>>;
  seatB: Seat;
  villageB: string;
  cellB: { x: number; y: number };
  target: Target;
}

/**
 * Dva hráči ve válce: A má vojvodu a muže rodu, B ves založenou a připravenou `prepareB` (ta vrátí
 * stavbu, na kterou se zaútočí). Hráči po sobě – souběžné umístění dvou sídel na mapu světa může
 * zvolit totéž políčko.
 */
async function duel(
  browser: Browser,
  prefix: string,
  prepareB: (b: Page, seatB: Seat, dwellingB: Position) => Promise<Target>,
): Promise<Duel> {
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.route('**/models/**', (route) => route.abort());
  const A = await villageWithMen(a, `${prefix}a`, 'Bořivoj');
  const { email: emailB } = await newPlayer(b, `${prefix}b`);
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
  const target = await prepareB(b, seatB, dwellingB);
  const stateB = await villageState(seatB.settlementId);
  await query(
    `INSERT INTO war (house_low, house_high, how, started_at, started_day, last_clash_day)
     VALUES (LEAST($1::uuid, $2::uuid), GREATEST($1::uuid, $2::uuid), 'ambush', now(), $3, $3)`,
    [await houseOf(A.seat.settlementId), await houseOf(seatB.settlementId), stateB.lastDay],
  );
  return {
    a,
    b,
    ctxs,
    A,
    seatB,
    villageB: await villageIdOf(seatB.settlementId),
    cellB: await cellOf(seatB.settlementId),
    target,
  };
}

/**
 * Skupina A (vojvoda, muži rodu a dva vesničané – ves B před ní uteče) přejde zápisem k `start`
 * před stavbou B, dokud ji nezná; hráč přepne na cizí mapu a tlačítkem Útok klikne na stavbu, dokud
 * záměr Útoku na ni neodejde. Vrátí obrazovku A přepnutou na cizí mapu.
 */
async function aimAtStructure(d: Duel): Promise<void> {
  const { a, A, cellB, target } = d;
  const villagersA = await addVillagers(A.seat.settlementId, 2);
  await pollVillage(a);
  await selectPeople(a, [A.lordId, ...A.menIds, ...villagersA]);
  await sendSelected(a, { x: A.dwelling.x + 45, z: A.dwelling.z });
  await expect
    .poll(
      async () => {
        const groups = (await journeyOf(A.seat.settlementId))?.groups ?? [];
        if (!groups.some((g) => g.cell.x === cellB.x && g.cell.y === cellB.y)) {
          await placeStopped(A.seat.settlementId, cellB, target.start);
          return false;
        }
        return (await seenKeys(a)).includes(target.key);
      },
      { timeout: 180_000, intervals: [2000], message: output },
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
    ([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!, 45),
    [target.focus.x, target.focus.z],
  );

  // tlačítko Útok a klik na stavbu; kliká se jen, dokud záměr Útoku na ni neodešel
  const attack = a.getByTestId('expedition-attack');
  await expect(attack).toBeEnabled({ timeout: 60_000 });
  const hits: string[] = [];
  await expect
    .poll(
      async () => {
        const last = (await intentsOf(A.seat.settlementId, 'attack')).at(-1);
        const aimed = (last?.['target'] as { ref?: Record<string, unknown> } | undefined)?.ref;
        if (aimed && target.aimedAt(aimed)) return true;
        if ((await attack.getAttribute('aria-pressed')) !== 'true') await attack.click();
        const at = await screenOf(a, target.click.x, target.click.z);
        // klik jen na stavbu – jiný zásah (postava, dům) by dal jiný Útok
        const hit = await a.evaluate(
          ([x, y]) => window.__bohemiaE2E!.targetAt!(x!, y!),
          [at.x, at.y],
        );
        hits.push(JSON.stringify(hit));
        if (hit?.kind !== target.hitKind) return false;
        await a.mouse.click(at.x, at.y);
        return false;
      },
      { timeout: 240_000, intervals: [3000], message: output },
    )
    .toBe(true)
    .catch(async (error: unknown) => {
      const last = (await intentsOf(A.seat.settlementId, 'attack')).at(-1);
      const at = await screenOf(a, target.click.x, target.click.z);
      // zásahy kliku, poslední záměr Útoku a snímek k rozboru, proč Útok neodešel
      console.log(
        'DIAG',
        JSON.stringify({
          last,
          hits: hits.slice(-6),
          at,
          target,
          notice: await a.locator('[data-testid="village-notice"]').allTextContents(),
        }),
      );
      await a.screenshot({ path: test.info().outputPath('aim.png') });
      throw error;
    });
}

/** Čeká, až ves B dostane `structure-destroyed` od výpravy A, a zastaví worker (výprava stojí). */
async function destroyedAndHeld(d: Duel): Promise<JourneyState> {
  await expect
    .poll(
      async () =>
        (
          await query(
            `SELECT 1 FROM village_inbox WHERE village_id = $1 AND body->>'kind' = 'structure-destroyed'`,
            [d.villageB],
          )
        ).length,
      { timeout: 900_000, intervals: [1000], message: output },
    )
    .toBe(1);
  await pauseWorker(d.A.seat.settlementId, d.villageB);
  const held = (await journeyOf(d.A.seat.settlementId))!;
  // skupina po zničení stavby stojí a čeká na další rozkaz – žádný Útok, žádný cíl hloučku
  expect(held.parties.every((p) => p.attack === undefined)).toBe(true);
  expect(held.groups.every((g) => g.objective === undefined)).toBe(true);
  return held;
}

/**
 * Ves B dostane událost na poslední den, do kterého ves smí, a ten den ves dopočte znovu (jako
 * u domu v house-plunder.spec.ts – den výpravy v pomalém světě e2e trvá hodiny); worker znovu běží.
 */
async function deliver(d: Duel, held: JourneyState): Promise<void> {
  const lastHeld = held.throughDay ?? held.day - 1;
  const moved = await query(
    `UPDATE village_inbox SET day = $2 WHERE village_id = $1 AND body->>'kind' IN ('structure-destroyed', 'fortification-breach')
     RETURNING 1`,
    [d.villageB, lastHeld],
  );
  // u úseku s ním jde i `fortification-breach` (průlomy dílů zapisuje zpráva o nájezdu)
  expect(moved.length).toBeGreaterThanOrEqual(1);
  await changeVillageStateById(d.villageB, (st) => ({
    ...st,
    lastDay: Math.min(st.lastDay, lastHeld - 1),
  }));
  worker?.kill('SIGCONT');
}

/** Cizí ves ve scéně A (hák `foreignVillage`). */
type ForeignView = ReturnType<
  NonNullable<NonNullable<NonNullable<Window['__bohemiaE2E']>['foreignVillage']>>
>;

async function foreignView(a: Page): Promise<ForeignView> {
  return a.evaluate(() => window.__bohemiaE2E!.foreignVillage!());
}

/** Bod volné krajiny `spot` u vsi, kam po mřížce pochodu dojde skupina z bodu `start` 25 m dál. */
function openSpot(
  landscape: Landscape,
  state: VillageState,
  dwelling: Position,
  minR: number,
  snap: (p: Position) => Pos,
): { at: Pos; start: Pos } {
  const grid = marchGrid(landscape, obstaclesOf(landscape), state, { day: state.lastDay });
  for (const p of around(dwelling.x, dwelling.z, 160)) {
    if (Math.hypot(p.x - dwelling.x, p.z - dwelling.z) < minR) continue;
    const at = snap(p);
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * 2 * Math.PI;
      const start = { x: at.x + 25 * Math.cos(angle), z: at.z + 25 * Math.sin(angle) };
      if (marchPath(grid, start, at) && marchPath(grid, at, start)) return { at, start };
    }
  }
  throw new Error('U vsi není místo, ke kterému se dojde.');
}

test('Útok na úsek palisády: muži prolomí oba díly, skupina stojí, ves B zná průlom', async ({
  browser,
}) => {
  let fortId = -1;
  let breachedSegments: number[] = [];
  const d = await duel(browser, 'palisa', async (b, seatB) => {
    const landscape = seatB.landscape;
    const state = withBuiltFirstDwelling(await villageState(seatB.settlementId));
    state.woodLogs = 2000;
    // bez mužů doma: za hradbou by synové a vojvoda stáli na hradbě a bránili ji (war.md – obránci
    // na hradbě), Útok na úsek se zkouší na vsi, kde se nebrání žádný muž
    state.people = state.people.filter(
      (p) =>
        p.sex === 'female' ||
        state.lastDay - p.bornDay < 15 * 366 ||
        p.id === state.dynasty?.lordId,
    );
    // vojvoda B je raněný (`isInjured`) – muž rodu by jinak bránil v každém věku a jeho boj s vojvodou
    // A je los: v jednom běhu vojvodu A zajal a skupina bez něj odešla domů
    const lordB = state.people.find((p) => p.id === state.dynasty?.lordId);
    if (lordB) lordB.woundedUntil = state.lastDay + 3650;
    const dwelling = state.dwellings[0]!;
    const sq = dwelling.plot?.square;
    const home = sq ? { x: sq.x, z: sq.z } : { x: dwelling.position.x, z: dwelling.position.z };
    // hotová palisáda zápisem. Obvod je návrh pro hradbu s ochozem (odstup 8,5 m): první obydlí má
    // od dvorce pozemek na celá políčka a návrh pro palisádu (odstup 4,5 m) by vedl přes dvůr
    // dvorce – „Opevnění nevede přes obydlí“ (jako fortification.spec.ts, oprava d0f8cab7a)
    const proposal = proposeFortification(
      state,
      state.lastDay,
      landscape,
      obstaclesOf(landscape),
      'walkway',
      home,
    );
    const started = startFortification(state, state.lastDay, landscape, obstaclesOf(landscape), {
      points: proposal.points,
      kind: 'palisade',
    });
    if (!started.ok) throw new Error(started.reason);
    const built = started.state;
    built.constructions = built.constructions.filter((c) => c.kind !== 'fortification');
    const fort = villageFortifications(built)[0]!;
    for (const seg of fort.segments) {
      seg.builtDay = built.lastDay - 30;
      seg.state = 1;
    }
    fortId = fort.id;
    // úsek o dvou dílech: ostatní díly prvního úseku jsou zbořené (mezera), Útok míří na dva stojící
    const section = fortSections(fort).find((x) => x.segments.some((i) => i !== x.gateSegment))!;
    const inner = section.segments.filter((i) => i !== section.gateSegment);
    expect(inner.length).toBeGreaterThanOrEqual(2);
    const keep = inner.slice(
      Math.floor((inner.length - 2) / 2),
      Math.floor((inner.length - 2) / 2) + 2,
    );
    for (const i of inner) {
      if (!keep.includes(i)) fort.segments[i]!.demolishedDay = built.lastDay - 1;
    }
    breachedSegments = keep;
    // práce v boji je v e2e ≈ 200× pomalejší (web-ui.md – e2e): palisáda na dožití (stav ≈ 0,03,
    // práce úměrná stavu) padne za minuty, ne za hodiny; pořád stojí a dá se prolomit
    for (const i of keep) {
      const seg = fort.segments[i]!;
      for (let age = 0; age < 200 * 365; age++) {
        seg.builtDay = built.lastDay - age;
        if (segmentState(fort, seg, built.lastDay) <= 0.03) break;
      }
      expect(segmentState(fort, seg, built.lastDay)).toBeGreaterThan(0);
    }
    await writeVillageState(seatB.settlementId, built);
    await pollVillage(b);
    const shapes = fortSegments(outlineOf(landscape, fort)!);
    const mids = shapes.map((x) => ({ x: x.mid[0], z: x.mid[1] }));
    const cx = mids.reduce((sum, m) => sum + m.x, 0) / mids.length;
    const cz = mids.reduce((sum, m) => sum + m.z, 0) / mids.length;
    const m = mids[keep[0]!]!;
    const len = Math.hypot(m.x - cx, m.z - cz);
    const out = { x: (m.x - cx) / len, z: (m.z - cz) / len };
    // skupina stojí venku před úsekem a dojde k místu u zdi, které server určí (`structureSpotOf` –
    // venku u stojícího dílu nejblíž skupině; krajina každé registrace je jiná)
    const grid = marchGrid(landscape, obstaclesOf(landscape), built, { day: built.lastDay });
    const forts = battleForts(landscape, villageFortifications(built));
    const ref = { structure: 'section' as const, fortificationId: fort.id, segment: 0 };
    let start: Pos | null = null;
    for (const dist of [30, 25, 35, 20, 40, 15]) {
      for (let i = 0; i < 12 && !start; i++) {
        const angle =
          Math.atan2(out.z, out.x) + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 8;
        const p = { x: m.x + dist * Math.cos(angle), z: m.z + dist * Math.sin(angle) };
        const at = structureSpotOf(built, built.lastDay, ref, p, forts);
        if (at && marchReachable(grid, p, at)) start = p;
      }
      if (start) break;
    }
    if (!start) throw new Error('K úseku palisády se z venku nedojde.');
    return {
      key: `fortification:${fort.id}`,
      hitKind: 'fortification-section',
      start,
      focus: m,
      click: m,
      aimedAt: (s) => s['structure'] === 'section' && s['fortificationId'] === fort.id,
    };
  });
  await aimAtStructure(d);

  // muži prolamují úsek, po průlomu obou dílů skupina stojí; ves B dostane `structure-destroyed`
  const held = await destroyedAndHeld(d);
  // scéna A: oba díly prolomené hned (ves se to dozví až další den)
  await expect
    .poll(async () => (await foreignView(d.a)).forts.find((f) => f.id === fortId)?.breached ?? [], {
      timeout: 90_000,
      intervals: [1000],
    })
    .toEqual(breachedSegments);
  if (SHOTS) {
    await d.a.waitForTimeout(1500);
    await d.a.screenshot({
      path: `${SHOTS}/prolomena-palisada.png`,
      clip: { x: 300, y: 150, width: 680, height: 400 },
    });
  }
  await deliver(d, held);

  // ves B: kronika a upozornění „Nepřítel prolomil palisádu.“, oba díly s průlomem
  await expect
    .poll(
      async () => {
        await pollVillage(d.b);
        const st = await villageStateById(d.villageB);
        return (st.chronicle ?? []).some(
          (e) =>
            e.kind === 'structure-destroyed' &&
            e.structure === 'palisade' &&
            e.fortificationId === fortId,
        );
      },
      { timeout: 180_000, intervals: [2000] },
    )
    .toBe(true);
  const after = await villageStateById(d.villageB);
  expect(
    structureDestroyedText({ day: 0, kind: 'structure-destroyed', structure: 'palisade', id: 0 }),
  ).toBe('Nepřítel prolomil palisádu.');
  const fort = villageFortifications(after).find((f) => f.id === fortId)!;
  expect(fort.segments.filter((s) => s.breachedDay !== undefined).map((s) => s.index)).toEqual(
    breachedSegments,
  );

  await Promise.all(d.ctxs.map((ctx) => ctx.close()));
});

test('Útok na ohradu: muž ji zapálí hned, plameny ve scéně A, ves B přijde o ohradu a vůl zůstane bez ní', async ({
  browser,
}) => {
  let penId = -1;
  const d = await duel(browser, 'ohrada', async (b, seatB, dwellingB) => {
    const landscape = seatB.landscape;
    const state = withBuiltFirstDwelling(await villageState(seatB.settlementId));
    const spot = openSpot(landscape, state, dwellingB, 40, (p) => {
      const tile = tileOfWorldPoint(landscape, p.x, p.z)!;
      return tileCenterWorld(landscape, tile.x, tile.y);
    });
    const tile = tileOfWorldPoint(landscape, spot.at.x, spot.at.z)!;
    penId = 91;
    await changeVillageState(seatB.settlementId, (st) => ({
      ...withBuiltFirstDwelling(st),
      pens: [
        ...(st.pens ?? []),
        {
          id: 91,
          species: 'team',
          cell: { x: tile.x, y: tile.y },
          x: spot.at.x,
          z: spot.at.z,
          builtDay: 0,
          // vycvičený nedávno – starý vůl by po ztrátě ohrady hned odešel na maso (`looseOxenDay`)
          oxen: [{ trainedDay: st.lastDay - 30 }],
        },
      ],
    }));
    await pollVillage(b);
    return {
      key: 'pen:91',
      hitKind: 'pen',
      start: spot.start,
      focus: spot.at,
      click: spot.at,
      aimedAt: (s) => s['structure'] === 'pen' && s['id'] === 91,
    };
  });
  await aimAtStructure(d);

  // muž ohradu zapálí hned po boji
  const held = await destroyedAndHeld(d);
  expect(held.structureFires).toEqual([
    expect.objectContaining({ ref: { structure: 'pen', id: penId } }),
  ]);
  // scéna A: ohrada hoří hned (ves se to dozví až další den)
  await expect
    .poll(async () => (await foreignView(d.a)).pens.find((p) => p.id === penId)?.fire ?? false, {
      timeout: 90_000,
      intervals: [1000],
    })
    .toBe(true);
  if (SHOTS) {
    await d.a.waitForTimeout(1500);
    await d.a.screenshot({
      path: `${SHOTS}/horici-ohrada.png`,
      clip: { x: 400, y: 200, width: 480, height: 300 },
    });
  }
  await deliver(d, held);

  // ves B: „Nepřítel zapálil ohradu.“, ohrada pryč a vůl bez ohrady
  await expect
    .poll(
      async () => {
        await pollVillage(d.b);
        return ((await villageStateById(d.villageB)).chronicle ?? []).some(
          (e) => e.kind === 'structure-destroyed' && e.structure === 'pen' && e.id === penId,
        );
      },
      { timeout: 180_000, intervals: [2000] },
    )
    .toBe(true);
  const after = await villageStateById(d.villageB);
  expect(
    structureDestroyedText({ day: 0, kind: 'structure-destroyed', structure: 'pen', id: 0 }),
  ).toBe('Nepřítel zapálil ohradu.');
  expect((after.pens ?? []).some((p) => p.id === penId)).toBe(false);
  expect(after.looseOxen?.length ?? 0).toBe(1);

  await Promise.all(d.ctxs.map((ctx) => ctx.close()));
});

test('Útok na modlu: muži ji podetnou (ne vypálí), zbytek ve scéně A hned, ves B – kronika „podťal“', async ({
  browser,
}) => {
  let idolId = -1;
  const d = await duel(browser, 'modla', async (b, seatB, dwellingB) => {
    const state = withBuiltFirstDwelling(await villageState(seatB.settlementId));
    const spot = openSpot(seatB.landscape, state, dwellingB, 40, (p) => ({ x: p.x, z: p.z }));
    await changeVillageState(seatB.settlementId, (st) => {
      idolId = st.nextId;
      return {
        ...withBuiltFirstDwelling(st),
        sacredBuildings: [
          ...(st.sacredBuildings ?? []),
          {
            id: idolId,
            kind: 'idol' as const,
            position: { x: spot.at.x, z: spot.at.z, rotation: 0 },
            builtDay: st.lastDay - 700,
          },
        ],
        nextId: st.nextId + 1,
      };
    });
    await pollVillage(b);
    return {
      key: `sacred:${idolId}`,
      hitKind: 'sacred',
      start: spot.start,
      focus: spot.at,
      click: spot.at,
      aimedAt: (s) => s['structure'] === 'idol' && s['id'] === idolId,
    };
  });
  await aimAtStructure(d);

  // muži modlu podetnou sekerou: žádné zapálení, ve výpravě `felled`
  const held = await destroyedAndHeld(d);
  expect(held.felled).toEqual([
    expect.objectContaining({ ref: { structure: 'idol', id: idolId } }),
  ]);
  expect(held.structureFires ?? []).toEqual([]);
  // scéna A: modla zmizela a leží po ní zbytek hned
  await expect
    .poll(
      async () => {
        const v = await foreignView(d.a);
        return { standing: v.sacred.filter((s) => s.id === idolId).length, ruins: v.sacredRuins };
      },
      { timeout: 90_000, intervals: [1000] },
    )
    .toEqual({ standing: 0, ruins: 1 });
  if (SHOTS) {
    await d.a.waitForTimeout(1500);
    await d.a.screenshot({
      path: `${SHOTS}/podetnuta-modla.png`,
      clip: { x: 400, y: 200, width: 480, height: 300 },
    });
  }
  await deliver(d, held);

  // ves B: „Nepřítel podťal modlu.“ (ne „vypálil“), modla pryč, zbytek, bez zneuctění
  await expect
    .poll(
      async () => {
        await pollVillage(d.b);
        return ((await villageStateById(d.villageB)).chronicle ?? []).some(
          (e) => e.kind === 'structure-destroyed' && e.structure === 'idol' && e.id === idolId,
        );
      },
      { timeout: 180_000, intervals: [2000] },
    )
    .toBe(true);
  const after = await villageStateById(d.villageB);
  expect(
    structureDestroyedText({ day: 0, kind: 'structure-destroyed', structure: 'idol', id: 0 }),
  ).toBe('Nepřítel podťal modlu.');
  expect((after.sacredBuildings ?? []).some((s) => s.id === idolId)).toBe(false);
  expect(after.sacredRuins?.some((r) => r.id === idolId)).toBe(true);
  expect(after.chronicle?.some((e) => e.kind === 'structure-destroyed' && e.burned)).toBeFalsy();

  await Promise.all(d.ctxs.map((ctx) => ctx.close()));
});

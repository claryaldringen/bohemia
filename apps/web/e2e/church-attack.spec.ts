import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import {
  checkChurchPlacement,
  churchDoor,
  defaultChurchDims,
  journeyHome,
  marchGrid,
  marchPath,
  obstaclesOf,
  placementVillageOf,
  type Church,
  type ExpeditionView,
  type JourneyState,
  type Person,
  type Pos,
  type Position,
} from '@bohemia/game';
import { E2E_ENV } from '../playwright.config';
import { useUniqueClientIp } from './helpers';
import {
  addVillagers,
  journeyScene,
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
  villageIdOf,
  villageSpots,
  villageState,
  villageStateById,
  withBuiltFirstDwelling,
  type Seat,
} from './village-helpers';

// Útok na kostel a lidé v kostele (groups.md – řádky 55–56; plán 2026-12-10-church-attack – Úloha 14),
// hra s workerem. Ves má zápisem dostavěnou rotundu a tři ženy navíc (neozbrojené – yield.ts).
// Test 1 – hráč B: vybrané ženy a pravé tlačítko na vlastní kostel – dojdou ke dveřím a vejdou,
// panel kostela ukáže jejich počet a Vyjít je vyvede; pak kostel zápisem vyhoří a panel nabídne
// Postavit střechu – zašedlé bez stavbyvedoucího huti, s ním aktivní a staveniště nové střechy.
// Test 2 – ženy B v kostele (jako v testu 1), skupina vojvody A (muži rodu mají luk) stojí zápisem
// před kostelem, rody jsou ve válce (zápisem jako house-plunder.spec.ts). A přejde na cizí mapu,
// tlačítko Útok a klik na střechu kostela s Ctrl (bez Ctrl by se jen probili ke dveřím, building-capture.md) –
// nájezd na ves, po vyhraném boji šípy zapálí střechu;
// ženy dostanou kouř (`smoke-out`), vyjdou dveřmi a po dostižení se vzdají. Ves B: kronika
// „Nepřítel zapálil kostel.“, kostel bez střechy. Scéna A ukáže hořící střechu hned po zapálení
// (háček `foreignVillage`; vyhořelý kostel by A uviděl až další herní den – záznam stavby se týž den
// nepřepisuje, `refreshParts` – hlídá seen.test.ts). Dveře a boj u dveří hlídají unit testy (Úlohy
// 8 a 9). Snímek žen u dveří hořícího kostela: `E2E_SHOTS_DIR`.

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

/** Co výprava hráče ví o mapě, kde stojí její první hlouček (`/api/journey`) – klíče částí. */
async function seenKeys(page: Page): Promise<string[]> {
  const body = await page.evaluate(async () => {
    const response = await fetch('/api/journey', { cache: 'no-store' });
    return (await response.json()) as { views?: unknown };
  });
  const view = ((body.views ?? []) as ExpeditionView[])[0];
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
 * Zastaví worker (SIGSTOP) mimo uložení kontrolního bodu výpravy (jako house-plunder.spec.ts), s
 * `villageId` i mimo zápis té vsi – test pak bod i ves zapíše bez souběhu. Dotaz odeslaný těsně před
 * zastavením databáze ještě dokončí – zkouší se proto až po chvíli.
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
 * o jeden za uložený (jako house-plunder.spec.ts): krok rozběhnutý před zastavením pak uložení vzdá
 * (`stale`) a další kolo počítá od zápisu.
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

/** Ves s dostavěnou rotundou (zápisem) a třemi ženami navíc, které do ní půjdou. */
interface ChurchVillage {
  seat: Seat;
  villageId: string;
  dwelling: Position;
  church: {
    id: number;
    position: Position;
    /** Kousek před dveřmi – kde lidé z kostela vyjdou. */
    door: Pos;
    /** 30 m před dveřmi – na dostřel luku od středu lodi; sem test postaví skupinu útočníka. */
    front: Pos;
  };
  women: number[];
}

/**
 * Hráč založí ves; zápisem dostavěný první dům, tři dospělé ženy mimo rod (neozbrojené – v boji se
 * vzdají, yield.ts) a dostavěná rotunda 50–200 m od domu na místě, které schválí kontrola umístění
 * jako server (`checkChurchPlacement`) a kam se po mřížce pochodu dojde od branky vsi i od místa
 * útočníka před dveřmi (`marchPath` – krajina každé registrace je jiná).
 */
async function villageWithChurch(page: Page, prefix: string, lord: string): Promise<ChurchVillage> {
  const { seat: s } = await newPlayer(page, prefix);
  const dwelling = villageSpots(s.landscape).dwelling;
  await found(page, dwelling, lord);
  const women: number[] = [];
  await changeVillageState(s.settlementId, (st) => {
    const head = st.people.find((p) => p.id === st.dynasty?.lordId)!;
    const base = Math.max(...st.people.map((p) => p.id)) + 1;
    const added: Person[] = [0, 1, 2].map((i) => ({
      id: base + i,
      bornDay: st.lastDay - (24 + i) * 366,
      dwellingId: head.dwellingId,
      sex: 'female',
    }));
    women.splice(0, women.length, ...added.map((p) => p.id));
    return withBuiltFirstDwelling({ ...st, people: [...st.people, ...added] });
  });

  const state = await villageState(s.settlementId);
  const dims = defaultChurchDims('rotunda');
  const village = placementVillageOf(state, state.lastDay);
  const obstacles = obstaclesOf(s.landscape);
  const home = journeyHome(state, { x: 0, y: 0 }, s.landscape);
  let spot: { position: Position; door: Pos; front: Pos } | null = null;
  for (const p of around(dwelling.x, dwelling.z, 200)) {
    if (Math.hypot(p.x - dwelling.x, p.z - dwelling.z) < 50) continue;
    if (!checkChurchPlacement(s.landscape, village, 'rotunda', dims, p).ok) continue;
    const church: Church = {
      id: state.nextId,
      type: 'rotunda',
      dims,
      position: p,
      finishedDay: state.lastDay,
    };
    const grid = marchGrid(
      s.landscape,
      obstacles,
      { ...state, churches: [church] },
      {
        day: state.lastDay,
      },
    );
    const d = churchDoor('rotunda', dims, p);
    const door = { x: d.x + d.outX * 3, z: d.z + d.outZ * 3 };
    const front = { x: d.x + d.outX * 30, z: d.z + d.outZ * 30 };
    if (marchPath(grid, home, door) && marchPath(grid, front, door)) {
      spot = { position: p, door, front };
      break;
    }
  }
  if (!spot) throw new Error('U vsi není místo pro kostel, ke kterému se dojde.');
  const position = spot.position;
  let id = -1;
  await changeVillageState(s.settlementId, (st) => {
    id = st.nextId;
    const church: Church = {
      id,
      type: 'rotunda',
      dims,
      position,
      finishedDay: st.lastDay - 30,
    };
    return { ...st, churches: [...(st.churches ?? []), church], nextId: st.nextId + 1 };
  });
  await pollVillage(page);
  return {
    seat: s,
    villageId: await villageIdOf(s.settlementId),
    dwelling,
    church: { id, position, door: spot.door, front: spot.front },
    women,
  };
}

/** Kdo z `ids` je podle bodu výpravy hráče ze sídla `settlementId` v kostele `churchId` (vzestupně). */
async function insideChurch(
  settlementId: string,
  churchId: number,
  ids: readonly number[],
): Promise<number[]> {
  const s = await journeyOf(settlementId);
  if (!s) return [];
  const groups = new Set(
    s.groups
      .filter((g) => g.inside?.kind === 'church' && g.inside.churchId === churchId)
      .map((g) => g.id),
  );
  return s.members
    .filter((m) => m.status === 'active' && !m.captive && groups.has(m.group))
    .map((m) => m.ref.personId)
    .filter((id) => ids.includes(id))
    .sort((x, y) => x - y);
}

/**
 * Vybrané ženy vsi a pravé tlačítko na vlastní kostel (kurzor kostela) = Vejít; čeká, až všechny
 * dojdou ke dveřím a vejdou.
 */
async function enterChurch(page: Page, v: ChurchVillage): Promise<void> {
  // umisťování zemnice ze založení vsi běží dál (masonry.spec.ts) – levý klik by stavěl a pravé
  // tlačítko jen umisťování zrušilo
  await page.mouse.move(640, 360);
  await page.keyboard.press('Escape');
  await selectPeople(page, v.women);
  const { x, z } = v.church.position;
  await page.evaluate(([px, pz]) => window.__bohemiaE2E!.moveCameraTo!(px!, pz!, 60), [x, z]);
  let at = await screenOf(page, x, z);
  let nudge = 0;
  // kostel ze zápisu dorazí do scény až dotazem na ves (`pollVillage`) – pod zátěží za chvíli
  await expect
    .poll(
      async () => {
        nudge = 1 - nudge;
        at = await screenOf(page, x, z);
        await page.mouse.move(at.x + nudge, at.y);
        return readyScene(page).evaluate((c) => (c as HTMLCanvasElement).style.cursor);
      },
      { timeout: 60_000, intervals: [1000] },
    )
    .toContain('church-cursor');
  await page.mouse.click(at.x + nudge, at.y, { button: 'right' });
  await expect
    .poll(async () => {
      const people = (await villageState(v.seat.settlementId)).people;
      return v.women.every((id) => people.find((p) => p.id === id)?.away?.kind === 'journey');
    })
    .toBe(true);
  await expect
    .poll(() => insideChurch(v.seat.settlementId, v.church.id, v.women), {
      timeout: 240_000,
      intervals: [2000],
      message: output,
    })
    .toEqual([...v.women].sort((a, b) => a - b));
}

/** Klik na střed lodi vybere kostel – panel kostela. */
async function openChurch(page: Page, v: ChurchVillage): Promise<ReturnType<Page['getByTestId']>> {
  const panel = page.getByTestId('selection-panel');
  await expect
    .poll(
      async () => {
        const at = await screenOf(page, v.church.position.x, v.church.position.z);
        await page.mouse.click(at.x, at.y);
        return panel.getAttribute('data-kind', { timeout: 500 }).catch(() => null);
      },
      { timeout: 60_000, intervals: [1000] },
    )
    .toBe('church');
  return panel;
}

test('lidé vejdou do vlastního kostela a Vyjít je vyvede; vyhořelý kostel – Postavit střechu', async ({
  page,
  context,
}) => {
  await useUniqueClientIp(context);
  await page.route('**/models/**', (route) => route.abort());
  const B = await villageWithChurch(page, 'kostel', 'Vratislav');

  // ženy vybrané, pravé tlačítko na kostel – dojdou ke dveřím a vejdou; ve scéně nejsou
  await enterChurch(page, B);
  await expect
    .poll(async () => (await journeyScene(page)).riders.filter((r) => r.own).length, {
      timeout: 60_000,
    })
    .toBe(0);

  // klik na kostel: v panelu ikona lidí s počtem 3 a Vyjít
  const panel = await openChurch(page, B).catch(async (error: unknown) => {
    await page.screenshot({ path: test.info().outputPath('kostel-panel.png') });
    throw error;
  });
  await expect(panel.getByTestId('selection-church-inside')).toHaveText('3', { timeout: 30_000 });
  await panel.getByTestId('church-exit').click();
  await expect
    .poll(() => insideChurch(B.seat.settlementId, B.church.id, B.women), {
      timeout: 120_000,
      intervals: [2000],
    })
    .toEqual([]);
  await expect
    .poll(async () => (await journeyScene(page)).riders.filter((r) => r.own).length, {
      timeout: 60_000,
    })
    .toBe(3);
  for (const rider of (await journeyScene(page)).riders.filter((r) => r.own)) {
    expect(Math.hypot(rider.x - B.church.door.x, rider.z - B.church.door.z)).toBeLessThan(15);
  }
  await expect(panel.getByTestId('selection-church-inside')).toHaveCount(0);

  // kostel vyhořel (zápisem): Postavit střechu je zašedlé – ves nemá stavbyvedoucího huti
  await changeVillageState(B.seat.settlementId, (st) => ({
    ...st,
    churches: (st.churches ?? []).map((c) =>
      c.id === B.church.id ? { ...c, roofBurnedDay: st.lastDay } : c,
    ),
  }));
  await pollVillage(page);
  const roof = panel.getByTestId('church-new-roof');
  await expect(roof).toBeDisabled({ timeout: 30_000 });
  // huť se stavbyvedoucím ve vsi – tlačítko aktivní; klik založí staveniště nové střechy (id kostela)
  await changeVillageState(B.seat.settlementId, (st) => {
    const head = st.people.find((p) => p.id === st.dynasty?.lordId)!;
    const builder: Person = {
      id: Math.max(...st.people.map((p) => p.id)) + 1,
      bornDay: st.lastDay - 40 * 366,
      dwellingId: head.dwellingId,
      sex: 'male',
      mason: 'builder',
    };
    return {
      ...st,
      lodge: { circle: 'carolingian', invitedDay: st.lastDay - 60 },
      people: [...st.people, builder],
    };
  });
  await pollVillage(page);
  await expect(roof).toBeEnabled({ timeout: 30_000 });
  await roof.click();
  await expect
    .poll(
      async () =>
        (await villageState(B.seat.settlementId)).constructions.find((c) => c.id === B.church.id)
          ?.church?.roofOnly ?? false,
      { timeout: 60_000 },
    )
    .toBe(true);
});

test('Útok na střechu kostela: nájezd, střecha chytne, lidé z kostela vyjdou a vzdají se', async ({
  browser,
}) => {
  test.setTimeout(1_200_000);
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.route('**/models/**', (route) => route.abort());
  // hráči po sobě – souběžné umístění dvou sídel na mapu světa může zvolit totéž políčko
  const A = await villageWithMen(a, 'kosa', 'Bořivoj');
  const B = await villageWithChurch(b, 'kosb', 'Vratislav');
  // ochrana nového rodu B skončila (war.md – Ochrana nového hráče) – jinak by Útok odmítla
  await query(
    `UPDATE house SET created_at = now() - interval '60 days', placed_at = now() - interval '60 days'
     WHERE ended_at IS NULL AND player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
    [B.seat.settlementId],
  );
  const stateB = await villageState(B.seat.settlementId);
  await query(
    `INSERT INTO war (house_low, house_high, how, started_at, started_day, last_clash_day)
     VALUES (LEAST($1::uuid, $2::uuid), GREATEST($1::uuid, $2::uuid), 'ambush', now(), $3, $3)`,
    [await houseOf(A.seat.settlementId), await houseOf(B.seat.settlementId), stateB.lastDay],
  );
  const cellB = await cellOf(B.seat.settlementId);

  // ženy B v kostele (jako v testu 1)
  await enterChurch(b, B);

  // skupina A: vojvoda a muži rodu (luky – střelci jsou muži rodu, journey-arrows.ts) a dva
  // vesničané – ves B (vojvoda a synové) před ní uteče jako v house-plunder.spec.ts; stojí zápisem
  // před dveřmi kostela B, dokud kostel nevidí
  const villagersA = await addVillagers(A.seat.settlementId, 2);
  await pollVillage(a);
  await selectPeople(a, [A.lordId, ...A.menIds, ...villagersA]);
  await sendSelected(a, { x: A.dwelling.x + 45, z: A.dwelling.z });
  await expect
    .poll(
      async () => {
        const groups = (await journeyOf(A.seat.settlementId))?.groups ?? [];
        if (!groups.some((g) => g.cell.x === cellB.x && g.cell.y === cellB.y)) {
          await placeStopped(A.seat.settlementId, cellB, B.church.front);
          return false;
        }
        return (await seenKeys(a)).includes(`church:${B.church.id}`);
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
  const { x: cx, z: cz } = B.church.position;
  await a.evaluate(([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!, 60), [cx, cz]);

  // tlačítko Útok a klik s Ctrl na střechu kostela B (nad korunou zdi – klik na střed lodi při náklonu
  // kamery vejde zdí); kliká se jen, dokud záměr Útoku na střechu neodešel
  const attack = a.getByTestId('expedition-attack');
  await expect(attack).toBeEnabled({ timeout: 60_000 });
  // záměr nese `mode: 'burn'` (vstup `burn: true` – plán Dobývání budov, Rozhodnutí plánu 6)
  const toRoof = (body: Record<string, unknown>): boolean => {
    const target = body['target'] as
      { kind?: string; churchId?: number; mode?: string } | undefined;
    return target?.kind === 'church' && target.churchId === B.church.id && target.mode === 'burn';
  };
  await expect
    .poll(
      async () => {
        const last = (await intentsOf(A.seat.settlementId, 'attack')).at(-1);
        if (last && toRoof(last)) return true;
        const center = await screenOf(a, cx, cz);
        const roof = await a.evaluate(
          ([px, py]) => {
            const at = window.__bohemiaE2E?.churchAt;
            if (!at) return null;
            const hits: number[] = [];
            for (let dy = 0; dy < 300; dy += 2) {
              if (at(px!, py! - dy) !== null) hits.push(dy);
            }
            if (hits.length === 0) return null;
            return { x: px!, y: py! - hits[Math.floor(hits.length / 2)]! };
          },
          [center.x, center.y],
        );
        if (!roof) return false;
        if ((await attack.getAttribute('aria-pressed')) !== 'true') await attack.click();
        // Ctrl + klik na kostel = Útok rovnou zapálí (plán Dobývání budov – Úloha 10)
        await a.keyboard.down('Control');
        await a.mouse.click(roof.x, roof.y);
        await a.keyboard.up('Control');
        return false;
      },
      { timeout: 180_000, intervals: [3000], message: output },
    )
    .toBe(true);

  // nájezd na ves, po vyhraném boji šípy zapálí střechu (muži rodu mají luk)
  const job = async (): Promise<NonNullable<JourneyState['churches']>[number] | null> =>
    (await journeyOf(A.seat.settlementId))?.churches?.find((c) => c.churchId === B.church.id) ??
    null;
  await expect
    .poll(async () => (await job())?.litDay ?? null, {
      timeout: 600_000,
      intervals: [1000],
      message: output,
    })
    .not.toBeNull();
  const lit = (await job())!;
  expect(lit.arrows).toBe(true);
  // střecha na střechu: kostel se neplení, svíčky a víno shoří
  expect(lit.plundered).toBeUndefined();

  // kouř: ženy dostanou `smoke-out` a vyjdou dveřmi – nikdo neuhoří
  const captives = async (): Promise<number[]> =>
    ((await journeyOf(A.seat.settlementId))?.members ?? [])
      .filter(
        (m) => m.captive && m.ref.villageId === B.villageId && B.women.includes(m.ref.personId),
      )
      .map((m) => m.ref.personId)
      .sort((x, y) => x - y);
  await expect
    .poll(() => insideChurch(B.seat.settlementId, B.church.id, B.women), {
      timeout: 120_000,
      intervals: [250],
      message: output,
    })
    .toEqual([]);
  expect(await intentsOf(B.seat.settlementId, 'smoke-out')).toEqual([
    expect.objectContaining({ villageId: B.villageId, churchId: B.church.id }),
  ]);
  // scéna A: střecha hoří hned – ves se to dozví až další den (znalost s `roofFire`)
  const churchesShown = (): Promise<{ id: number; fire: boolean; burned: boolean }[]> =>
    a.evaluate(() => window.__bohemiaE2E!.foreignVillage!().churches);
  if (SHOTS) {
    // ženy u dveří hořícího kostela (worker stojí, ať se nevzdají dřív než snímek)
    await pauseWorker(A.seat.settlementId);
    const { x: dx, z: dz } = B.church.door;
    await a.evaluate(([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!, 30), [dx, dz]);
    await expect
      .poll(churchesShown, { timeout: 60_000 })
      .toEqual([{ id: B.church.id, fire: true, burned: false }]);
    await expect
      .poll(
        async () =>
          (await journeyScene(a)).riders.filter((r) => !r.own && Math.hypot(r.x - dx, r.z - dz) < 8)
            .length,
        { timeout: 60_000, intervals: [500] },
      )
      .toBeGreaterThan(0)
      .catch(() => undefined);
    await a.waitForTimeout(1500);
    await a.screenshot({
      path: `${SHOTS}/kostel-v-plamenech.png`,
      clip: { x: 400, y: 200, width: 480, height: 300 },
    });
    worker?.kill('SIGCONT');
  }
  await expect
    .poll(churchesShown, { timeout: 60_000 })
    .toEqual([{ id: B.church.id, fire: true, burned: false }]);

  // Útok přejde na ty, kdo vyšli: neozbrojené ženy se po dostižení vzdají – jsou zajatkyně A
  // (která na útěku nikomu nepadne do rány, může uniknout – boj skupin, yield.ts)
  await expect
    .poll(async () => (await captives()).length, {
      timeout: 300_000,
      intervals: [2000],
      message: output,
    })
    .toBeGreaterThan(0);
  expect(await insideChurch(B.seat.settlementId, B.church.id, B.women)).toEqual([]);

  // ves B: požár kostela na poslední den, do kterého ves smí, a ten den ves dopočte znovu (jako
  // u domu v house-plunder.spec.ts – den výpravy v pomalém světě e2e trvá hodiny)
  await pauseWorker(A.seat.settlementId, B.villageId);
  const held = (await journeyOf(A.seat.settlementId))!;
  const lastHeld = held.throughDay ?? held.day - 1;
  const moved = await query(
    `UPDATE village_inbox SET day = $2 WHERE village_id = $1 AND body->>'kind' = 'church-fire'
     RETURNING 1`,
    [B.villageId, lastHeld],
  );
  expect(moved).toHaveLength(1);
  await changeVillageStateById(B.villageId, (st) => ({
    ...st,
    lastDay: Math.min(st.lastDay, lastHeld - 1),
  }));
  worker?.kill('SIGCONT');

  // kronika „Nepřítel zapálil kostel.“, kostel bez střechy
  await expect
    .poll(
      async () => {
        await pollVillage(b);
        const st = await villageStateById(B.villageId);
        return (st.chronicle ?? []).some(
          (e) => e.kind === 'church-burned' && e.churchId === B.church.id,
        );
      },
      { timeout: 180_000, intervals: [2000] },
    )
    .toBe(true);
  const after = await villageStateById(B.villageId);
  expect(after.churches?.find((c) => c.id === B.church.id)?.roofBurnedDay).toBeDefined();

  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

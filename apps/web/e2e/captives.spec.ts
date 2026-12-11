import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { dwellingGatePoint, type JourneyMember, type JourneyState, type Pos } from '@bohemia/game';
import { E2E_ENV } from '../playwright.config';
import { useUniqueClientIp } from './helpers';
import {
  journeyScene,
  screenOf,
  selectPeople,
  sendSelected,
  villageWithMen,
} from './journey-helpers';
import { query, villageIdOf, villageState } from './village-helpers';

// Zajatci jako jednotky věznitele ve scéně (groups.md, řádky 39–40; plán
// 2026-12-08-captives-forest-herds – Úloha 6), hra s workerem: skupina vojvody A stojí u vsi a vedle
// ní dvě zajaté ženy cizí vsi (zajetí po boji počítá jádro – journey-captives.test.ts; test je do
// bodu výpravy zapíše při zastaveném workeru). Ženy stojí ve scéně jako lidé A s pouty nad hlavou,
// klik na jednu vybere obě (panel zajatců bez Osedlat, Stráže a Útoku), pravé tlačítko je pošle
// („Jdi sem“ – záměr se zajatci vsí a číslem) a Domů je dovede ke dvorci vsi A, kde zůstanou stát.
// Jako v 0 A.D. jdou vybrat vlastní lidé i zajatci dohromady: klik na muže A a Shift + klik na
// zajatou ženu – panel lidí s pouty a počtem, pravé tlačítko je pošle jedním záměrem (lidé i zajatci)
// a skupina se nerozdělí – lidé A i ženy jdou v jedné skupině. Jako garrison v 0 A.D. (groups.md,
// řádky 41–45): vybrané ženy pravým tlačítkem na dvorec A vejdou do domu a ze scény zmizí, panel
// domu ukáže pouta s počtem a Vyjít je vrátí ke dveřím.
// Snímek zajatců: `E2E_SHOTS_DIR` (scéna pak načte modely; jinak se snímek nepořizuje).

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

/** Zastaví worker (SIGSTOP) mimo uložení kontrolního bodu výpravy (jako bridge-attack.spec.ts). */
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

/** Cizí ves zajatých žen (ves a číslo – čísla 1 a 2 má i ves A). */
const FOREIGN = 'cizi-ves';

/**
 * Při zastaveném workeru přidá do výpravy A novou skupinu se dvěma zajatými ženami cizí vsi v bodu
 * `pos` (jako po boji – `takeCaptives`) a posune takt bodu o jeden (krok rozběhnutý před zastavením
 * uložení vzdá – jako `placeStopped` v bridge-attack.spec.ts).
 */
async function addCaptives(settlementId: string, villageId: string, pos: Pos): Promise<void> {
  const village = await villageState(settlementId);
  await pauseWorker(settlementId);
  try {
    const [row] = await query<{ id: string; tick: string; state: JourneyState }>(
      `SELECT j.id, c.tick, c.state FROM journey j
         JOIN journey_checkpoint c ON c.journey_id = j.id
         JOIN settlement s ON s.owner_id = j.player_id
       WHERE s.id = $1 AND j.status = 'active'`,
      [settlementId],
    );
    const state = row!.state;
    const tick = Math.max(Number(row!.tick), state.tick) + 1;
    const partyId = Math.max(...state.parties.map((p) => p.id)) + 1;
    const groupId = Math.max(...state.groups.map((g) => g.id)) + 1;
    const first = state.groups[0]!;
    state.groups.push({
      ...structuredClone(first),
      id: groupId,
      party: partyId,
      pos: { ...pos },
      goal: { cell: { ...first.cell }, pos: { ...pos } },
      leg: null,
      arrived: true,
    });
    state.parties.push({ id: partyId, phase: 'out', arrivedTick: tick });
    const model = state.members[0]!;
    for (const personId of [1, 2]) {
      const member: JourneyMember = {
        ...structuredClone(model),
        ref: { villageId: FOREIGN, personId },
        group: groupId,
        lord: false,
        female: true,
        mounted: false,
        wounded: false,
        strength: 0,
        foodKg: 0,
        captive: {
          prisonerId: `journey:${state.id}:${FOREIGN}:${personId}`,
          home: null,
          captorVillageId: villageId,
          sinceDay: state.day,
          person: { ...structuredClone(village.people[0]!), id: personId, sex: 'female' },
        },
      };
      for (const key of ['name', 'horse', 'horseId', 'strengthMounted', 'lootKg'] as const) {
        delete member[key];
      }
      state.members.push(member);
    }
    state.tick = tick;
    await query('UPDATE journey_checkpoint SET tick = $2, state = $3 WHERE journey_id = $1', [
      row!.id,
      tick,
      state,
    ]);
  } finally {
    worker?.kill('SIGCONT');
  }
}

/** Hlouček zajatých žen ve výpravě A: místo a jestli stojí; nejsou – null. */
async function captivesAt(settlementId: string): Promise<{ pos: Pos; count: number } | null> {
  const s = await journeyOf(settlementId);
  const held = s?.members.filter((m) => m.captive && m.status === 'active') ?? [];
  const group = s?.groups.find((g) => g.id === held[0]?.group);
  return group ? { pos: group.pos, count: held.length } : null;
}

const far = (a: Pos, b: Pos): number => Math.hypot(a.x - b.x, a.z - b.z);

test('Zajatci jako jednotky: pouta, výběr, Jdi sem, s vlastními lidmi a Domů ke dvorci', async ({
  browser,
}) => {
  const ctx = await browser.newContext();
  await useUniqueClientIp(ctx);
  const a: Page = await ctx.newPage();
  if (!SHOTS) await a.route('**/models/**', (route) => route.abort());
  const A = await villageWithMen(a, 'zajatci', 'Bořivoj');
  const villageId = await villageIdOf(A.seat.settlementId);

  // skupina vojvody vyjde kousek od vsi – výprava A běží
  await selectPeople(a, [A.lordId, ...A.menIds]);
  await sendSelected(a, { x: A.dwelling.x + 30, z: A.dwelling.z - 20 });
  await expect
    .poll(async () => (await journeyOf(A.seat.settlementId))?.parties.length ?? 0, {
      timeout: 60_000,
    })
    .toBeGreaterThan(0);

  // dvě zajaté ženy stojí vedle skupiny – ve scéně jako lidé A s pouty
  const stand = { x: A.dwelling.x + 35, z: A.dwelling.z - 30 };
  await addCaptives(A.seat.settlementId, villageId, stand);
  await a.evaluate(([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!), [stand.x, stand.z]);
  await expect
    .poll(async () => (await journeyScene(a)).riders.filter((r) => r.captive && r.own).length, {
      timeout: 120_000,
      intervals: [1000],
    })
    .toBe(2);

  // klik na jednu vybere zajatce celé skupiny: panel bez Osedlat a Útoku, s Domů
  await expect
    .poll(
      async () => {
        const rider = (await journeyScene(a)).riders.find((r) => r.captive);
        if (!rider) return null;
        const at = await screenOf(a, rider.x, rider.z);
        await a.mouse.click(at.x, at.y - 10);
        return a.getByTestId('selection-panel').getAttribute('data-kind', { timeout: 1000 });
      },
      { timeout: 60_000, intervals: [1000] },
    )
    .toBe('captives');
  await expect(a.getByTestId('selection-captives-count')).toHaveText('2');
  await expect(a.getByTestId('expedition-home')).toBeVisible();
  await expect(a.getByTestId('expedition-attack')).toHaveCount(0);
  await expect(a.getByTestId('expedition-saddle')).toHaveCount(0);

  // pravé tlačítko – „Jdi sem“: záměr se zajatci (ves a číslo) a ženy dojdou
  const to = { x: A.dwelling.x + 50, z: A.dwelling.z - 10 };
  const target = await screenOf(a, to.x, to.z);
  await a.mouse.click(target.x, target.y, { button: 'right' });
  await expect
    .poll(
      async () => {
        const rows = await query<{ body: { captives?: unknown; people?: unknown } }>(
          `SELECT i.body FROM journey_intent i
             JOIN journey j ON j.id = i.journey_id
             JOIN settlement s ON s.owner_id = j.player_id
           WHERE s.id = $1 AND i.body->>'kind' = 'order' AND i.body ? 'captives'`,
          [A.seat.settlementId],
        );
        return rows.map((r) => [r.body.people, r.body.captives]);
      },
      { timeout: 30_000 },
    )
    .toContainEqual([
      [],
      [
        { villageId: FOREIGN, personId: 1 },
        { villageId: FOREIGN, personId: 2 },
      ],
    ]);
  await expect
    .poll(async () => far((await captivesAt(A.seat.settlementId))?.pos ?? stand, to), {
      timeout: 240_000,
      intervals: [2000],
    })
    .toBeLessThan(8);

  if (SHOTS) {
    await a.evaluate(([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!), [to.x, to.z]);
    await a.waitForTimeout(1500);
    await a.screenshot({ path: path.join(SHOTS, 'captives.png'), scale: 'css' });
  }

  // vlastní lidé a zajatci v jednom výběru: klik na muže A vybere jeho skupinu, Shift + klik na
  // zajatou ženu přidá zajatce – panel lidí s pouty a počtem
  const own = async (): Promise<{ x: number; z: number } | undefined> =>
    (await journeyScene(a)).riders.find((r) => r.own && !r.captive);
  await expect
    .poll(
      async () => {
        const rider = await own();
        if (!rider) return null;
        const at = await screenOf(a, rider.x, rider.z);
        await a.mouse.click(at.x, at.y - 10);
        return a
          .getByTestId('selection-panel')
          .getAttribute('data-kind', { timeout: 1000 })
          .catch(() => null);
      },
      { timeout: 60_000, intervals: [1000] },
    )
    .toBe('people');
  const chained = a.getByTestId('selection-people-captives');
  await expect
    .poll(
      async () => {
        // Shift + klik zajatce přidá i ubere – kliká se jen, dokud pouta v panelu nejsou
        if (await chained.isVisible()) return chained.textContent();
        const rider = (await journeyScene(a)).riders.find((r) => r.captive);
        if (!rider) return null;
        const at = await screenOf(a, rider.x, rider.z);
        await a.keyboard.down('Shift');
        await a.mouse.click(at.x, at.y - 10);
        await a.keyboard.up('Shift');
        return null;
      },
      { timeout: 60_000, intervals: [1000] },
    )
    .toBe('2');
  await expect(a.getByTestId('selection-panel')).toHaveAttribute('data-kind', 'people');

  // pravé tlačítko – „Jdi sem“ jedním záměrem: vlastní lidé i zajatci; jedna skupina
  const meet = { x: A.dwelling.x + 40, z: A.dwelling.z - 25 };
  const meetAt = await screenOf(a, meet.x, meet.z);
  await a.mouse.click(meetAt.x, meetAt.y, { button: 'right' });
  await expect
    .poll(
      async () => {
        const rows = await query<{ body: { captives: unknown[]; people: number[] } }>(
          `SELECT i.body FROM journey_intent i
             JOIN journey j ON j.id = i.journey_id
             JOIN settlement s ON s.owner_id = j.player_id
           WHERE s.id = $1 AND i.body->>'kind' = 'order' AND i.body ? 'captives'
             AND jsonb_array_length(i.body->'people') > 0`,
          [A.seat.settlementId],
        );
        return rows.map((r) => [[...r.body.people].sort(), r.body.captives.length]);
      },
      { timeout: 30_000 },
    )
    .toContainEqual([[A.lordId, ...A.menIds].sort(), 2]);
  await expect
    .poll(
      async () => {
        const s = await journeyOf(A.seat.settlementId);
        const active = s?.members.filter((m) => m.status === 'active') ?? [];
        const party = (m: JourneyMember): number | undefined =>
          s?.groups.find((g) => g.id === m.group)?.party;
        return new Set(active.map(party)).size;
      },
      { timeout: 120_000, intervals: [2000] },
    )
    .toBe(1);

  // Domů – do vsi věznitele: klik na ženu vybere jen zajatce, ženy dojdou ke dvorci A a zůstanou
  // stát jako jeho lidé
  await expect
    .poll(
      async () => {
        const rider = (await journeyScene(a)).riders.find((r) => r.captive);
        if (!rider) return null;
        const at = await screenOf(a, rider.x, rider.z);
        await a.mouse.click(at.x, at.y - 10);
        return a
          .getByTestId('selection-panel')
          .getAttribute('data-kind', { timeout: 1000 })
          .catch(() => null);
      },
      { timeout: 60_000, intervals: [1000] },
    )
    .toBe('captives');
  await a.getByTestId('expedition-home').click();
  const home = (await journeyOf(A.seat.settlementId))!.home.pos;
  await expect
    .poll(
      async () => {
        const at = await captivesAt(A.seat.settlementId);
        return at === null ? 'none' : `${at.count}:${far(at.pos, home) < 12}`;
      },
      { timeout: 300_000, intervals: [2000] },
    )
    .toBe('2:true');

  // Vejít: ženy jsou vybrané, pravé tlačítko na dvorec A – záměr enter a ženy vejdou do domu
  const captivesInside = async (): Promise<boolean | null> => {
    const s = await journeyOf(A.seat.settlementId);
    const held = s?.members.filter((m) => m.captive && m.status === 'active') ?? [];
    const group = s?.groups.find((g) => g.id === held[0]?.group);
    return group ? group.inside !== undefined : null;
  };
  await a.evaluate(
    ([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!),
    [A.dwelling.x, A.dwelling.z],
  );
  const house = await screenOf(a, A.dwelling.x, A.dwelling.z);
  await a.mouse.click(house.x, house.y, { button: 'right' });
  await expect
    .poll(
      async () => {
        const rows = await query<{ body: { captives?: unknown[]; target?: { kind: string } } }>(
          `SELECT i.body FROM journey_intent i
             JOIN journey j ON j.id = i.journey_id
             JOIN settlement s ON s.owner_id = j.player_id
           WHERE s.id = $1 AND i.body->>'kind' = 'enter'`,
          [A.seat.settlementId],
        );
        return rows.map((r) => [r.body.target?.kind, r.body.captives?.length]);
      },
      { timeout: 30_000 },
    )
    .toContainEqual(['house', 2]);
  await expect.poll(captivesInside, { timeout: 120_000, intervals: [2000] }).toBe(true);
  // ve scéně ženy nejsou
  await expect
    .poll(async () => (await journeyScene(a)).riders.filter((r) => r.captive).length, {
      timeout: 60_000,
      intervals: [1000],
    })
    .toBe(0);

  // klik na dům: panel domu s pouty a počtem
  const housed = a.getByTestId('selection-house-captives');
  await expect
    .poll(
      async () => {
        if (await housed.isVisible()) return housed.textContent();
        await a.mouse.click(house.x, house.y);
        return null;
      },
      { timeout: 60_000, intervals: [1000] },
    )
    .toBe('2');
  await expect(a.getByTestId('selection-panel')).toHaveAttribute('data-kind', 'dwelling');

  // Vyjít: ženy stojí zase venku u dveří (u branky pozemku dvorce, ne u domu) a scéna je ukáže
  const first = (await villageState(A.seat.settlementId)).dwellings[0]!;
  const door = dwellingGatePoint(A.seat.landscape, {
    type: first.type,
    position: first.position,
    ...(first.plot ? { plot: first.plot } : {}),
  });
  await a.getByTestId('house-exit').click();
  await expect.poll(captivesInside, { timeout: 120_000, intervals: [2000] }).toBe(false);
  await expect
    .poll(async () => far((await captivesAt(A.seat.settlementId))?.pos ?? stand, door), {
      timeout: 30_000,
    })
    .toBeLessThan(12);
  await expect
    .poll(async () => (await journeyScene(a)).riders.filter((r) => r.captive).length, {
      timeout: 60_000,
      intervals: [1000],
    })
    .toBe(2);
  await expect(housed).toHaveCount(0);

  if (SHOTS) {
    await a.evaluate(
      ([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!),
      [A.dwelling.x, A.dwelling.z],
    );
    await a.waitForTimeout(1500);
    await a.screenshot({ path: path.join(SHOTS, 'captives-house.png'), scale: 'css' });
  }

  await ctx.close();
});

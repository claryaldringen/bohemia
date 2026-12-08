import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import {
  dayOfTick,
  newCampaign,
  obstaclesOf,
  proposeFortification,
  resolveWorldClock,
  startFortification,
  tickOfMs,
  villageFortifications,
  villageGate,
  GRID_STEPS,
  type CampaignState,
  type Direction8,
  type JourneyState,
} from '@bohemia/game';
import { E2E_ENV } from '../playwright.config';
import { useUniqueClientIp } from './helpers';
import { placeJourney, sendLord, villageWithMen } from './journey-helpers';
import {
  crossesTo,
  found,
  newPlayer,
  pollVillage,
  query,
  readyScene,
  trailAxes,
  villageSpots,
  villageState,
  withBuiltFirstDwelling,
  withTrail,
  writeVillageState,
  type CrossingMap,
} from './village-helpers';

// Válka dvou hráčů (plán 2026-11-03 – Úloha 6.17; plán 2026-12-06-groups): převod běžícího tažení
// na výpravu ve workeru, mír s ročním tributem a průvod uprchlíků s poslem ve scéně obránce před
// skupinou výpravy. Útok skupiny na ves (nájezd, kořist, válka prvním útokem) a útěk vsi do lesa
// před skupinou ověřuje group-raid.spec.ts. Čas se zkracuje zápisem do bohemia_test (herní den
// trvá v testech ≈ 4,8 h).

async function houseIdOf(email: string): Promise<string> {
  const [row] = await query<{ id: string }>(
    `SELECT h.id FROM house h JOIN "user" u ON u.id = h.player_id
      WHERE u.email = $1 AND h.ended_at IS NULL`,
    [email],
  );
  if (!row) throw new Error(`Hráč ${email} nemá rod.`);
  return row.id;
}

async function placeOf(
  settlementId: string,
): Promise<{ villageId: string; cell: { x: number; y: number } }> {
  const [row] = await query<{ id: string; grid_x: number | null; grid_y: number | null }>(
    `SELECT v.id, s.grid_x, s.grid_y FROM village v JOIN settlement s ON s.id = v.settlement_id
      WHERE s.id = $1`,
    [settlementId],
  );
  return { villageId: row!.id, cell: { x: row!.grid_x ?? 0, y: row!.grid_y ?? 0 } };
}

interface Worker {
  output: () => string;
  stop: () => Promise<void>;
}

/**
 * Worker se smyčkou tažení po taktech (smyčka vsí utlumená). Běžící
 * tažení převádí na výpravy jako ve hře (převod je ve workeru zapnutý výchozí hodnotou – war.md,
 * Převod tažení na výpravu).
 */
async function startWorker(): Promise<Worker> {
  const worker = spawn(process.execPath, ['--import', 'tsx', 'src/main.ts'], {
    cwd: path.join(import.meta.dirname, '../../worker'),
    env: {
      ...process.env,
      ...E2E_ENV,
      WORKER_LIMIT: '1',
      WORKER_STEP_DAYS: '1',
      WORKER_PAUSE_MS: '600000',
      WORKER_IDLE_MS: '600000',
      WORKER_CAMPAIGN_MS: '250',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const exited = new Promise<void>((resolve) => worker.once('exit', () => resolve()));
  worker.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
  worker.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
  const stop = async (): Promise<void> => {
    worker.kill('SIGTERM');
    const quit = await Promise.race([
      exited.then(() => true),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 30_000)),
    ]);
    if (!quit) worker.kill('SIGKILL');
  };
  try {
    await expect.poll(() => output, { timeout: 30_000 }).toContain('start –');
  } catch (error) {
    await stop();
    throw error;
  }
  return { output: () => output, stop };
}

async function checkpointOf(campaignId: string): Promise<{
  state: CampaignState;
  outbox: unknown;
  status: string;
}> {
  const [row] = await query<{ state: CampaignState; outbox: unknown; status: string }>(
    `SELECT p.state, p.outbox, c.status FROM campaign_checkpoint p
       JOIN campaign c ON c.id = p.campaign_id WHERE c.id = $1`,
    [campaignId],
  );
  return row!;
}

// Převod tažení (plán 2026-12-06-groups – Úloha B10): tažení A na pochodu po kole workeru zmizí
// a jeho lidé jdou dál jako výprava se stejným id.
test('worker převede tažení na pochodu na výpravu se stejným id', async ({ browser }) => {
  test.setTimeout(180_000);
  await query(`UPDATE house SET ended_at = now() WHERE ended_at IS NULL`, []);
  const ctx = await browser.newContext();
  await useUniqueClientIp(ctx);
  const a = await ctx.newPage();
  const { email, seat } = await newPlayer(a, 'prevod');
  const spots = villageSpots(seat.landscape);
  await found(a, spots.dwelling, 'Bořivoj');
  const houseId = await houseIdOf(email);
  const place = await placeOf(seat.settlementId);
  const [player] = await query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [email]);
  const state = await villageState(seat.settlementId);
  const lord = state.people[0]!;
  const world = resolveWorldClock(E2E_ENV);
  const tick = tickOfMs(Date.now(), world);
  const home = { x: spots.dwelling.x, z: spots.dwelling.z };
  const campaignId = randomUUID();
  const base = newCampaign(
    {
      id: campaignId,
      warId: null,
      seed: 7,
      tick,
      playerId: player!.id,
      leaderName: 'Bořivoj',
      commander: { villageId: place.villageId, personId: lord.id },
      deputy: null,
      assembly: { villageId: place.villageId, cell: place.cell, pos: home, name: 'Lhota' },
      target: { villageId: place.villageId, cell: place.cell, pos: home, name: 'Lhota' },
      members: [
        {
          ref: { villageId: place.villageId, personId: lord.id },
          playerId: player!.id,
          line: true,
          mounted: false,
          forced: false,
          strength: 2,
          health: 100,
          vigor: 1,
          wounded: false,
          group: 0,
          status: 'active',
        },
      ],
      foodKg: 12,
      liveCommand: true,
      houseId,
    },
    world,
  );
  const campaign: CampaignState = { ...base, phase: 'marching', presenceTick: tick };
  await query(`UPDATE campaign SET status = 'done' WHERE status = 'active'`, []);
  await query(
    `INSERT INTO campaign (id, war_id, player_id, status, created_at)
     VALUES ($1, NULL, $2, 'active', now())`,
    [campaignId, player!.id],
  );
  await query(
    `INSERT INTO campaign_checkpoint (campaign_id, tick, state) VALUES ($1, $2, $3::jsonb)`,
    [campaignId, tick, JSON.stringify(campaign)],
  );
  const worker = await startWorker();
  try {
    await expect
      .poll(async () => (await checkpointOf(campaignId)).status, {
        timeout: 60_000,
        message: worker.output(),
      })
      .toBe('done');
    const [journey] = await query<{ status: string; state: { members: { ref: unknown }[] } }>(
      `SELECT j.status, p.state FROM journey j JOIN journey_checkpoint p ON p.journey_id = j.id
        WHERE j.id = $1`,
      [campaignId],
    );
    expect(journey?.status).toBe('active');
    expect(journey!.state.members.map((m) => m.ref)).toEqual([
      { villageId: place.villageId, personId: lord.id },
    ]);
    expect((await checkpointOf(campaignId)).state.phase).toBe('done');
  } finally {
    await worker.stop();
    await query(`UPDATE journey SET status = 'done' WHERE id = $1`, [campaignId]);
    await ctx.close();
  }
});

// Mír s ročním tributem (plán 2026-11-03 – Úloha 6.17): rody A a B jsou ve válce (zápisem – dnešní
// střet, jinak by válka bez střetu utichla), A nabídne mír s ročním tributem, který platí B, B přijme;
// kronika míru do vsí obou rodů a obě lišty bez války. Nájezd a útěk vsi do lesa dřív ověřoval tento
// test tažením vloženým do DB – teď je pokrývá group-raid.spec.ts (útok skupiny na ves, varování
// před skupinou rodu ve válce).
test('válka dvou hráčů: A nabídne mír s ročním tributem, B přijme, kronika míru obou', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  await query(`UPDATE house SET ended_at = now() WHERE ended_at IS NULL`, []);
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.setViewportSize({ width: 1280, height: 720 });
  const { email: emailA, seat: seatA } = await newPlayer(a, 'valkaa');
  await found(a, villageSpots(seatA.landscape).dwelling, 'Bořivoj');
  const { email: emailB, seat: seatB } = await newPlayer(b, 'valkab');
  await found(b, villageSpots(seatB.landscape).dwelling, 'Dalibor');
  const [idA, idB] = [await houseIdOf(emailA), await houseIdOf(emailB)];
  const [placeA, placeB] = [await placeOf(seatA.settlementId), await placeOf(seatB.settlementId)];
  const today = Math.max(
    (await villageState(seatA.settlementId)).lastDay,
    (await villageState(seatB.settlementId)).lastDay,
  );
  const [war] = await query<{ id: string }>(
    `INSERT INTO war (house_low, house_high, how, started_at, started_day, last_clash_day)
     VALUES (LEAST($1::uuid, $2::uuid), GREATEST($1::uuid, $2::uuid), 'ambush', now(), $3, $3)
     RETURNING id`,
    [idA, idB, today],
  );
  // válka vznikla zápisem bez upozornění – rod (lištu s válkami) dočte hra po znovunačtení
  for (const page of [a, b]) await page.reload();

  // A nabídne mír s ročním tributem 40 kg obilí, který platí B
  await expect
    .poll(
      async () => {
        await pollVillage(a);
        return a.getByTestId('war-count').getAttribute('data-wars', { timeout: 5_000 });
      },
      { timeout: 90_000 },
    )
    .toBe('1');
  await a.getByTestId('war-toggle').click();
  await a.getByTestId('war-offer-peace').click();
  await a.getByTestId('peace-payer').selectOption('other');
  await a.getByTestId('peace-tribute').fill('40');
  await a.getByTestId('peace-send').click();

  // B vidí mírové jednání a přijme
  await pollVillage(b);
  const panelB = b.getByRole('dialog', { name: 'Rod a vazalové' });
  await expect
    .poll(
      async () => {
        if (!(await panelB.isVisible())) {
          await b.getByRole('button', { name: 'Rod a vazalové' }).click();
        } else {
          await b.getByRole('button', { name: 'Rod a vazalové' }).click();
          await b.getByRole('button', { name: 'Rod a vazalové' }).click();
        }
        return panelB.getByTestId('house-negotiation').getAttribute('data-my-turn');
      },
      { timeout: 30_000 },
    )
    .toBe('true');
  const card = panelB.getByTestId('house-negotiation');
  await expect(card.getByTestId('term-row-peace')).toBeVisible();
  await panelB.getByTestId('negotiation-accept').click();
  await expect(panelB.getByTestId('house-negotiation')).toHaveCount(0);

  // válka skončila mírem s tributem, který platí B
  const wars = await query<{ status: string }>(`SELECT status FROM war WHERE id = $1`, [war!.id]);
  expect(wars).toEqual([{ status: 'peace' }]);
  const [peace] = await query<{ items: { kind: string; tribute?: unknown }[] }>(
    `SELECT r.items FROM negotiation n JOIN negotiation_round r ON r.negotiation_id = n.id
      WHERE n.status = 'accepted' AND n.party_low = LEAST($1::uuid, $2::uuid)
        AND n.party_high = GREATEST($1::uuid, $2::uuid)
      ORDER BY r.seq DESC LIMIT 1`,
    [idA, idB],
  );
  const tribute = peace!.items.find((i) => i.kind === 'peace')?.tribute;
  expect(tribute).toMatchObject({ goods: { grainKg: 40 }, payer: idB });
  // kronika míru do vsí obou rodů (schránka) a obě lišty bez války
  const chronicled = await query<{ village_id: string }>(
    `SELECT village_id FROM village_inbox WHERE ref LIKE 'war-peace:%' AND village_id = ANY($1)`,
    [[placeA.villageId, placeB.villageId]],
  );
  expect(new Set(chronicled.map((r) => r.village_id))).toEqual(
    new Set([placeA.villageId, placeB.villageId]),
  );
  for (const page of [a, b]) {
    await pollVillage(page);
    await expect(page.getByTestId('war-count')).toHaveAttribute('data-wars', '0', {
      timeout: 30_000,
    });
  }
  await Promise.all(ctxs.map((ctx) => ctx.close()));
});

// Průvod uprchlíků a posel ve scéně (war.md – Varování, poslové a útěk do hradiště; Varování před
// skupinou výpravy): vojvoda A vyrazil a jeho skupina stojí ještě doma na mapě A; ves B je varovaná
// a její lidé jdou se stádem přes svou mapu k hradišti, posel běží napřed (varování zapsané do bodu
// výpravy A, bez workeru). B vidí ve scéně průvod i posla, i když skupina na mapě B není.
test('varovaná ves – průvod uprchlíků se stádem a posel ve scéně obránce', async ({ browser }) => {
  test.setTimeout(420_000);
  await query(`UPDATE house SET ended_at = now() WHERE ended_at IS NULL`, []);
  const ctxs = await Promise.all([browser.newContext(), browser.newContext()]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page];
  for (const page of [a, b]) await page.setViewportSize({ width: 1280, height: 720 });
  // modely A nepotřebuje – jen vyšle vojvodu
  await a.route('**/models/**', (route) => route.abort());
  const A = await villageWithMen(a, 'uprchlicia', 'Soběslav');
  const { email: emailB, seat: seatB } = await newPlayer(b, 'uprchlicib');
  await found(b, villageSpots(seatB.landscape).dwelling, 'Vratislav');
  // vojvoda A vyrazí – výprava vznikne; bez workeru stojí, kde je
  await sendLord(a, A, { x: A.dwelling.x + 45, z: A.dwelling.z });
  await ctxs[0]!.close();
  const [journey] = await query<{ id: string; state: JourneyState }>(
    `SELECT j.id, c.state FROM journey j
       JOIN journey_checkpoint c ON c.journey_id = j.id
       JOIN settlement s ON s.owner_id = j.player_id
     WHERE s.id = $1 AND j.status = 'active'`,
    [A.seat.settlementId],
  );
  if (!journey) throw new Error('Vojvoda A nevyrazil.');
  const [houseA] = await query<{ id: string }>(
    `SELECT id FROM house WHERE ended_at IS NULL
       AND player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
    [A.seat.settlementId],
  );
  const idA = houseA!.id;
  const idB = await houseIdOf(emailB);
  const [placeA, placeB] = [await placeOf(A.seat.settlementId), await placeOf(seatB.settlementId)];
  const [playerB] = await query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [emailB]);
  // ves B s hotovou zemnicí (průvod vychází od domu)
  const stateB = withBuiltFirstDwelling(await villageState(seatB.settlementId));
  await writeVillageState(seatB.settlementId, stateB);
  await pollVillage(b);
  const d = stateB.dwellings[0]!;
  const home = { x: d.position.x, z: d.position.z };
  await query(
    `INSERT INTO war (house_low, house_high, how, started_at, started_day, last_clash_day)
     VALUES (LEAST($1::uuid, $2::uuid), GREATEST($1::uuid, $2::uuid), 'ambush', now(), $3, $3)`,
    [idA, idB, stateB.lastDay],
  );
  const { tick, day } = journey.state;
  // lidé průvodu (jen vzhled – muži, ženy, děti) jdou od domu na východ k okraji mapy
  const YEAR = 365;
  const ages = [34, 31, 52, 29, 45, 12, 9, 5, 3, 17];
  const people = ages.map((age, i) => ({
    id: 900 + i,
    bornDay: day - age * YEAR - 30,
    man: age >= 16 && i % 2 === 0,
    line: i === 0,
  }));
  const at = { x: home.x + 28, z: home.z + 14 };
  const edge = { x: home.x + 1500, z: home.z + 14 };
  const cellOf = (c: { x: number; y: number }): { x: number; y: number } => ({ x: c.x, y: c.y });
  const host = { cell: { x: placeB.cell.x + 1, y: placeB.cell.y }, pos: { x: 0, z: 0 } };
  const alarm: NonNullable<JourneyState['alarm']> = {
    villages: [
      {
        villageId: placeB.villageId,
        owner: { playerId: playerB!.id, npc: false, houseId: idB },
        seenTick: tick - 40,
        seenAt: { cell: cellOf(placeB.cell), pos: { x: home.x - 300, z: home.z } },
        warnTick: tick - 30,
        by: 'villager',
        messenger: `${journey.id}:a0`,
        flight: `${journey.id}:a1`,
        decided: 'player',
      },
    ],
    messengers: [
      {
        refId: `${journey.id}:a0`,
        fromVillageId: placeB.villageId,
        personId: 950,
        toVillageId: placeA.villageId,
        mounted: false,
        status: 'running',
        departTick: tick - 20,
        cell: cellOf(placeB.cell),
        pos: { x: home.x + 70, z: home.z - 6 },
        route: [host.cell],
        leg: {
          points: [home, { x: edge.x, z: home.z - 6 }],
          meadowM: [0, 1500],
          walkedM: 70,
        },
        target: host,
      },
    ],
    flights: [
      {
        refId: `${journey.id}:a1`,
        villageId: placeB.villageId,
        mode: 'all',
        hostVillageId: placeA.villageId,
        cell: cellOf(placeB.cell),
        pos: at,
        route: [host.cell],
        leg: { points: [{ x: home.x, z: at.z }, edge], meadowM: [0, 1500], walkedM: 28 },
        target: host,
        people,
        foodKg: 400,
        herd: { sheep: 6, goat: 2, pig: 0, cow: 4 },
        carts: 0,
        status: 'marching',
        departTick: tick - 10,
      },
    ],
    nextRef: 2,
  };
  // varování do bodu výpravy – průvod a posla na mapě B přinese scéně B událost výpravy (`j`
  // s políčkem vsi B – war-home, server-events.md – Válka)
  await query('UPDATE journey_checkpoint SET state = $2 WHERE journey_id = $1', [
    journey.id,
    { ...journey.state, alarm },
  ]);

  try {
    // B vidí ve scéně deset uprchlíků a posla – vojsko na mapě není
    const canvas = b.locator('canvas[data-scene]');
    await expect(canvas).toHaveAttribute('data-war-refugees', '11', { timeout: 30_000 });
    await expect(canvas).not.toHaveAttribute('data-war-men', /.*/);
    // stádo za lidmi (12 kusů – scéna vojska kreslí krávy) a postavy průvodu
    await expect
      .poll(
        () =>
          b.evaluate(() =>
            window.__bohemiaE2E!.armyStats!()
              .filter((m) => m.name.startsWith('army-cow'))
              .reduce((n, m) => n + m.count, 0),
          ),
        { timeout: 30_000 },
      )
      .toBe(12);
    await b.waitForTimeout(1_500);
    await b.screenshot({ path: test.info().outputPath('uprchlici.png'), scale: 'css' });
    // přiblížení k průvodu (vpravo nad domem)
    await b.mouse.move(950, 240);
    for (let i = 0; i < 6; i++) await b.mouse.wheel(0, -300);
    await b.waitForTimeout(1_000);
    await b.screenshot({ path: test.info().outputPath('uprchlici-blizko.png'), scale: 'css' });
  } finally {
    await query(`UPDATE journey SET status = 'done' WHERE id = $1`, [journey.id]);
  }
  await ctxs[1]!.close();
});

/** Stav běžící výpravy (kontrolní bod). */
async function journeyPoint(journeyId: string): Promise<JourneyState> {
  const [row] = await query<{ state: JourneyState }>(
    'SELECT state FROM journey_checkpoint WHERE journey_id = $1',
    [journeyId],
  );
  return row!.state;
}

/** Uloží do kontrolního bodu výpravy změnu `edit` (worker stojí). */
async function editJourney(
  journeyId: string,
  edit: (s: JourneyState) => JourneyState,
): Promise<void> {
  await query('UPDATE journey_checkpoint SET state = $2 WHERE journey_id = $1', [
    journeyId,
    edit(await journeyPoint(journeyId)),
  ]);
}

async function notices(page: Page, text: string | RegExp): Promise<void> {
  await pollVillage(page);
  await expect(page.getByTestId('village-notice').filter({ hasText: text })).toBeVisible({
    timeout: 60_000,
  });
}

/**
 * Vrátí ves na den před `fromDay`: dny od něj dopočítá znovu i s událostmi schránky (ty, které
 * výprava zapsala za dnešek, přesune na dnešek). Napřed schránka, pak stav: zápis stavu ohlásí ves
 * otevřené hře a její dotaz ves hned dopočítá – události ještě na zítřku by den minul.
 */
async function replayFrom(
  settlementId: string,
  villageId: string,
  fromDay: number,
  today: number,
): Promise<void> {
  await query(`UPDATE village_inbox SET day = $2 WHERE village_id = $1 AND day > $2`, [
    villageId,
    today,
  ]);
  const state = await villageState(settlementId);
  state.lastDay = Math.min(fromDay, today) - 1;
  await writeVillageState(settlementId, state);
}

/** Vrátí ves o den: dnešek dopočítá znovu i s událostmi schránky, které výprava zapsala na zítřek. */
async function replayToday(settlementId: string, villageId: string, today: number): Promise<void> {
  await replayFrom(settlementId, villageId, today, today);
}

// Útěk do hradiště pána a návrat (war.md – Varování, poslové a útěk do hradiště; groups.md – bod 9):
// rod B je vazalem C a C má hradiště – ves s hotovou palisádou na políčku vedle B (zápis do DB).
// Skupina vojvody A stojí tři políčka za B na druhé straně než hradiště; varování vsi B je zapsané
// do bodu výpravy A (vesničan ji spatřil – „se vším“ to stihnou), worker ho počítá. B v panelu dvorce
// zvolí „Do hradiště – se vším“ = záměr výpravy; průvod se přenese rovnou do středu hradiště (pochod
// přes mapu by trval minuty), po příchodu má C hosty `refuge` a B lidi pryč (výprava drží obě vsi
// bariérou – test ji na to ukončí). Po konci výpravy klik Vrátit se → lidé doma.
test('ves B varovaná před skupinou utíká do hradiště pána a po odchodu skupiny se vrátí', async ({
  browser,
}) => {
  test.setTimeout(600_000);
  await query(`UPDATE house SET ended_at = now() WHERE ended_at IS NULL`, []);
  const ctxs = await Promise.all([
    browser.newContext(),
    browser.newContext(),
    browser.newContext(),
  ]);
  for (const ctx of ctxs) await useUniqueClientIp(ctx);
  const [a, b, c] = (await Promise.all(ctxs.map((ctx) => ctx.newPage()))) as [Page, Page, Page];
  for (const page of [a, b, c]) await page.setViewportSize({ width: 1280, height: 720 });
  await a.route('**/models/**', (route) => route.abort());
  const A = await villageWithMen(a, 'hradistea', 'Soběslav');
  // vojvoda A vyrazí – výprava vznikne; bez workeru stojí, kde je
  await sendLord(a, A, { x: A.dwelling.x + 45, z: A.dwelling.z });
  await ctxs[0]!.close();
  const { email: emailB, seat: seatB } = await newPlayer(b, 'hradisteb');
  const spotsB = villageSpots(seatB.landscape);
  await found(b, spotsB.dwelling, 'Vratislav');
  const { email: emailC, seat: seatC } = await newPlayer(c, 'hradistec');
  const spotsC = villageSpots(seatC.landscape);
  await found(c, spotsC.dwelling, 'Spytihněv');
  const [journey] = await query<{ id: string }>(
    `SELECT j.id FROM journey j JOIN settlement s ON s.owner_id = j.player_id
     WHERE s.id = $1 AND j.status = 'active'`,
    [A.seat.settlementId],
  );
  if (!journey) throw new Error('Vojvoda A nevyrazil.');
  const journeyId = journey.id;
  const [idHouseA] = await query<{ id: string }>(
    `SELECT id FROM house WHERE ended_at IS NULL
       AND player_id = (SELECT owner_id FROM settlement WHERE id = $1)`,
    [A.seat.settlementId],
  );
  const [idA, idB, idC] = [idHouseA!.id, await houseIdOf(emailB), await houseIdOf(emailC)];
  const placeB = await placeOf(seatB.settlementId);
  const [playerB] = await query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [emailB]);
  // hradiště C na volném políčku vedle B; skupinu viděli tři políčka za B na opačné straně
  const occupied = await query<{ grid_x: number; grid_y: number }>(
    `SELECT grid_x, grid_y FROM settlement WHERE archived_at IS NULL AND grid_x IS NOT NULL`,
    [],
  );
  const free = (x: number, y: number): boolean =>
    !occupied.some((r) => r.grid_x === x && r.grid_y === y);
  // jen strana, kde průvod od branky B přejde okrajem na mapu C a dojde až ke dvorci C: krajina C
  // vznikla pro jiné políčko a hustý les je neprůchodný – kam cesta nevede, průvod nevyrazí
  const builtC = withBuiltFirstDwelling(await villageState(seatC.settlementId));
  const dc = builtC.dwellings[0]!;
  const homeC = dc.plot?.square
    ? { x: dc.plot.square.x, z: dc.plot.square.z }
    : { x: dc.position.x, z: dc.position.z };
  const stateB0 = withBuiltFirstDwelling(await villageState(seatB.settlementId));
  const mapB = { cell: placeB.cell, landscape: seatB.landscape, state: stateB0 };
  const mapCAt = (cell: { x: number; y: number }): CrossingMap => ({
    cell,
    landscape: seatC.landscape,
    state: builtC,
  });
  const sides = (Object.keys(GRID_STEPS) as Direction8[])
    .filter((d) => d.length === 1)
    .map((d) => ({
      d,
      cell: { x: placeB.cell.x + GRID_STEPS[d].x, y: placeB.cell.y + GRID_STEPS[d].y },
    }))
    .filter(({ cell }) => free(cell.x, cell.y));
  let side = sides.find(({ cell }) =>
    crossesTo(mapB, villageGate(stateB0, seatB.landscape), mapCAt(cell), homeC),
  );
  // kam náhodný hustý les cestu zavře, otevře ji zemská stezka B (průsek ke kraji mapy B)
  let trail: Direction8 | null = null;
  for (const s of side ? [] : sides) {
    const withB = withTrail(stateB0, s.d, seatB.landscape);
    if (!withB) continue;
    const from = { ...mapB, state: withB };
    const axes = trailAxes(from, mapCAt(s.cell));
    if (crossesTo(from, villageGate(withB, seatB.landscape), mapCAt(s.cell), homeC, axes)) {
      side = s;
      trail = s.d;
      break;
    }
  }
  if (!side) throw new Error('Mapa C nenavazuje na mapu B z žádné volné strany ani se stezkou.');
  const cellC = side.cell;
  await query(`UPDATE settlement SET grid_x = $2, grid_y = $3 WHERE id = $1`, [
    seatC.settlementId,
    cellC.x,
    cellC.y,
  ]);
  const placeC = await placeOf(seatC.settlementId);
  await query(
    `INSERT INTO vassalage (lord_house_id, vassal_house_id, terms, origin, since_at, since_day)
     VALUES ($1, $2, '{}', 'negotiation', now(), 1)`,
    [idC, idB],
  );
  // hradiště: hotová palisáda kolem dvorce C (bez stavby – rovnou postavená)
  const obstaclesC = obstaclesOf(seatC.landscape);
  const proposal = proposeFortification(
    builtC,
    builtC.lastDay,
    seatC.landscape,
    obstaclesC,
    'palisade',
    homeC,
  );
  expect(proposal.check.reason).toBeNull();
  const started = startFortification(builtC, builtC.lastDay, seatC.landscape, obstaclesC, {
    points: proposal.points,
    kind: 'palisade',
  });
  if (!started.ok) throw new Error(started.reason);
  const stateC = started.state;
  stateC.constructions = stateC.constructions.filter((x) => x.kind !== 'fortification');
  for (const seg of villageFortifications(stateC)[0]!.segments) {
    seg.builtDay = Math.max(0, stateC.lastDay - 2);
    seg.state = 1;
  }
  await writeVillageState(seatC.settlementId, stateC);
  const builtB = withBuiltFirstDwelling(await villageState(seatB.settlementId));
  const stateB = (trail && withTrail(builtB, trail, seatB.landscape)) || builtB;
  await writeVillageState(seatB.settlementId, stateB);
  await pollVillage(b);
  await pollVillage(c);
  const today = Math.max(stateB.lastDay, stateC.lastDay);
  await query(
    `INSERT INTO war (house_low, house_high, how, started_at, started_day, last_clash_day)
     VALUES (LEAST($1::uuid, $2::uuid), GREATEST($1::uuid, $2::uuid), 'ambush', now(), $3, $3)`,
    [idA, idB, today],
  );
  // vojvoda B doma – hráčův muž ze záznamu rodu jako v adaptéru vlastníků (`createAlarmOwners`);
  // bez něj by ves byla bez hráče a hned by rozhodlo nastavení (war.md – Hráč ve vsi a mimo ni)
  const [lordB] = await query<{ id: number | null }>(
    `SELECT lord_person_id AS id FROM house WHERE id = $1 AND lord_village_id = $2`,
    [idB, placeB.villageId],
  );
  if (typeof lordB?.id !== 'number') throw new Error('Rod B nemá vojvodu ve vsi Vratislav.');
  const dir = GRID_STEPS[side.d];
  const seenCell = { x: placeB.cell.x - 3 * dir.x, y: placeB.cell.y - 3 * dir.y };
  // skupina A stojí tři políčka za B; varování vsi B do bodu výpravy – vesničan doběhne za 2 s
  // a upozornění pošle výprava (worker)
  await placeJourney(A.seat.settlementId, seenCell, { x: 0, z: 0 });
  const world = resolveWorldClock(E2E_ENV);
  const tick = tickOfMs(Date.now(), world);
  const warnTick = tick + 8;
  await editJourney(journeyId, (s) => ({
    ...s,
    alarm: {
      villages: [
        {
          villageId: placeB.villageId,
          owner: { playerId: playerB!.id, npc: false, houseId: idB, lordId: lordB.id ?? undefined },
          // políčko vsi zvlášť – skupinu viděli jinde (bez něj by ves byla na políčku spatření)
          cell: { ...placeB.cell },
          seenTick: tick,
          seenAt: { cell: seenCell, pos: { x: 0, z: 0 } },
          warnTick,
          by: 'villager',
          hosts: [placeC.villageId],
        },
      ],
      messengers: [],
      flights: [],
      nextRef: 0,
    },
  }));
  let worker = await startWorker();
  try {
    // B dostane upozornění; vojvoda B je doma a B má hru otevřenou – ves se zeptá, zda je hráč
    // u hry, a po odpovědi (`alarm-presence`) rozhoduje B sám: ves sama neutíká ani neposílá posla
    await expect
      .poll(
        async () => {
          const v = (await journeyPoint(journeyId)).alarm?.villages[0];
          if (typeof v?.presenceTick !== 'number') return 'bez odpovědi';
          return {
            decided: v.decided ?? null,
            messenger: v.messenger ?? null,
            flight: v.flight ?? null,
          };
        },
        { timeout: 60_000, message: worker.output() },
      )
      .toEqual({ decided: null, messenger: null, flight: null });
    await notices(b, 'Vesničan spatřil cizí vojsko');
    await expect(readyScene(b)).toBeVisible({ timeout: 150_000 });
    await b.keyboard.press('r');
    const panel = b.getByTestId('selection-panel');
    await expect
      .poll(
        async () => {
          const point = await b.evaluate(
            (p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z),
            spotsB.dwelling,
          );
          if (!point) return null;
          await b.mouse.move(point.x - 3, point.y);
          await b.mouse.click(point.x, point.y);
          return panel.getByTestId('alarm-buttons').count();
        },
        { timeout: 60_000 },
      )
      .toBe(1);
    for (const choice of ['messenger', 'forest', 'people', 'all']) {
      await expect(panel.getByTestId(`alarm-${choice}`)).toBeVisible();
    }
    const all = panel.getByTestId('alarm-all');
    // zašedlá volba – důvod z popisku do zprávy testu
    await expect
      .poll(
        async () => {
          if (await all.isEnabled()) return 'ok';
          await all.hover({ force: true });
          const tip = b.getByTestId('alarm-denied-all');
          return (await tip.count()) > 0 ? await tip.innerText() : 'zašedlé';
        },
        { timeout: 15_000 },
      )
      .toBe('ok');
    await expect(all).toHaveAttribute('aria-label', 'Do hradiště – se vším');
    await all.click();
    // záměr hráče B došel do výpravy A a průvod „se vším“ vyšel – výprava ho vede
    await expect
      .poll(
        async () => {
          const f = (await journeyPoint(journeyId)).alarm?.flights[0];
          return f ? { mode: f.mode, status: f.status } : null;
        },
        { timeout: 60_000, message: worker.output() },
      )
      .toEqual({ mode: 'all', status: 'marching' });
    // pochod přes mapu by trval minuty – průvod přeneseme rovnou do středu hradiště (cíl skupiny),
    // dojde hned v prvním taktu
    await worker.stop();
    await editJourney(journeyId, (s) => ({
      ...s,
      alarm: {
        ...s.alarm!,
        flights: s.alarm!.flights.map((f) => ({
          ...f,
          cell: { ...f.target.cell },
          pos: { ...f.target.pos },
          route: [],
          leg: null,
        })),
      },
    }));
    worker = await startWorker();
    await expect
      .poll(async () => (await journeyPoint(journeyId)).alarm?.flights[0]?.status, {
        timeout: 60_000,
        message: worker.output(),
      })
      .toBe('arrived');
    await worker.stop();
    const inbox = await query<{ kind: string }>(
      `SELECT body->>'kind' AS kind FROM village_inbox WHERE village_id = $1`,
      [placeC.villageId],
    );
    expect(inbox.map((r) => r.kind)).toContain('refuge-arrive');
    // výprava drží hradiště i ves B (bariéra – dnešek se dopočte až za výpravou): skupina odtáhla
    // a výprava skončila – vsi dopočtou dnešek s událostmi schránky
    await query(`UPDATE journey SET status = 'done' WHERE id = $1`, [journeyId]);
    const dayNow = dayOfTick(tickOfMs(Date.now(), world), world);
    await replayToday(seatC.settlementId, placeC.villageId, dayNow);
    await replayToday(seatB.settlementId, placeB.villageId, dayNow);
    await expect
      .poll(
        async () => {
          await pollVillage(c);
          const s = await villageState(seatC.settlementId);
          return (s.guests ?? []).filter((g) => g.kind === 'refuge').length;
        },
        { timeout: 60_000 },
      )
      .toBeGreaterThan(0);
    await expect
      .poll(
        async () => {
          await pollVillage(b);
          const s = await villageState(seatB.settlementId);
          return s.people.filter((p) => p.away?.kind === 'refuge').length;
        },
        { timeout: 60_000 },
      )
      .toBeGreaterThan(0);
    // skupina odtáhla – Vrátit se → lidé doma
    const back = panel.getByTestId('alarm-return');
    await expect(back).toBeEnabled({ timeout: 30_000 });
    await b.screenshot({ path: test.info().outputPath('utek-do-hradiste.png'), scale: 'css' });
    await back.click();
    await expect
      .poll(async () => {
        const rows = await query<{ kind: string }>(
          `SELECT body->>'kind' AS kind FROM village_inbox WHERE village_id = $1`,
          [placeB.villageId],
        );
        return rows.map((r) => r.kind);
      })
      .toContain('refuge-back');
    await replayToday(seatB.settlementId, placeB.villageId, dayNow);
    await expect
      .poll(
        async () => {
          await pollVillage(b);
          const s = await villageState(seatB.settlementId);
          return s.people.filter((p) => p.away?.kind === 'refuge').length;
        },
        { timeout: 60_000 },
      )
      .toBe(0);
  } finally {
    writeFileSync(test.info().outputPath('worker.log'), worker.output());
    await worker.stop();
    await query(`UPDATE journey SET status = 'done' WHERE id = $1`, [journeyId]);
  }
  await ctxs[1]!.close();
  await ctxs[2]!.close();
});

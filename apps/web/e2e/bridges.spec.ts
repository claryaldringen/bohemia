import { test, expect, type Page } from '@playwright/test';
import { dayIndexOf, finishBridge, placementVillageOf, type VillageState } from '@bohemia/game';
import { bridgeSite, riverMap } from './bridge-helpers';
import { useUniqueClientIp } from './helpers';
import {
  changeVillageState,
  confirmPlacement,
  found,
  newPlayer,
  pollVillage,
  query,
  readyScene,
  seat,
  villageSpots,
  villageState,
} from './village-helpers';

// Most (bridges.md; plán Mosty, mýto a karavany – Úlohy 16 a 19): dokud ves novinku `woodenBridge`
// nezná, Dřevěný most v nabídce vůbec není; po poznání jde klávesou 8 postavit přes řeku
// (klik na vodu – server osu a konce dopočítá znovu), hotový most má panel s délkou a stavem. Kamenný
// most (klávesa 9) pokrývají unit testy – tady se jen zapíše hotový a ukáže se jeho panel a snímek.
// Snímky: `E2E_SHOTS_DIR` (jinak se nepořizují).

test.beforeEach(async ({ context }) => {
  await useUniqueClientIp(context);
});

test.describe.configure({ timeout: 420_000 });

/** Snímek scény kolem bodu (jen s `E2E_SHOTS_DIR`). */
async function shot(page: Page, name: string, at: { x: number; z: number }): Promise<void> {
  const dir = process.env['E2E_SHOTS_DIR'];
  if (!dir) return;
  await page.evaluate(([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!, 90), [at.x, at.z]);
  await page.waitForTimeout(3000);
  await page.screenshot({
    path: `${dir}/${name}.png`,
    clip: { x: 320, y: 140, width: 640, height: 400 },
  });
}

/** Posun času hráče na rok `year` (jako vinice); ves se posune s ním. */
async function shiftTo(
  page: Page,
  email: string,
  settlementId: string,
  year: number,
): Promise<void> {
  const state = await villageState(settlementId);
  const shift = dayIndexOf({ year, month: 4, day: 15 }) - state.lastDay;
  const [row] = await query<{ offset_days: number }>(
    `SELECT COALESCE((SELECT offset_days FROM player_time_offset t JOIN "user" u ON u.id = t.player_id
                       WHERE u.email = $1), 0) AS offset_days`,
    [email],
  );
  await query(
    `INSERT INTO player_time_offset (player_id, offset_days)
       SELECT id, $2 FROM "user" WHERE email = $1
     ON CONFLICT (player_id) DO UPDATE SET offset_days = $2, updated_at = now()`,
    [email, shift + Number(row?.offset_days ?? 0)],
  );
  await changeVillageState(settlementId, (st) => ({
    ...st,
    lastDay: st.lastDay + shift,
    people: st.people.map((p) => ({ ...p, bornDay: p.bornDay + shift })),
  }));
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 120_000 });
}

test('dřevěný most – před novinkou zašedlý, pak klávesa 8, stavba přes řeku, hotový most a panel', async ({
  page,
}) => {
  const { email } = await newPlayer(page, 'most');
  await riverMap(email);
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 150_000 });
  const s = await seat(email);
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  await changeVillageState(s.settlementId, (st) => ({ ...st, woodLogs: 200 }));

  const known = (await villageState(s.settlementId)).discoveries?.woodenBridge;
  expect(known).toBeDefined();
  const grid = page.getByTestId('build-grid');
  const bridge = grid.getByRole('button', { name: 'Dřevěný most', exact: true });

  // kamenný most ves nezná – nikde není a dřevěný most je tlačítko sám, bez rozcestníku Mosty
  await expect(grid.getByRole('button', { name: 'Kamenný most' })).toHaveCount(0);
  await expect(grid.getByRole('button', { name: 'Mosty' })).toHaveCount(0);

  // rok před novinkou: tlačítko v nabídce vůbec není (Martin 5. 12. 2026)
  await shiftTo(page, email, s.settlementId, known! - 1);
  await expect(bridge).toHaveCount(0, { timeout: 60_000 });

  // rok novinky: klávesa 8 vybere most, klik na vodu zahájí stavbu
  await shiftTo(page, email, s.settlementId, known!);
  await changeVillageState(s.settlementId, (st) => ({ ...st, woodLogs: 200 }));
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 120_000 });
  await expect(bridge).toBeEnabled({ timeout: 60_000 });
  await page.keyboard.press('Digit8');
  await expect(bridge).toHaveAttribute('aria-pressed', 'true');

  const state = await villageState(s.settlementId);
  const village = placementVillageOf(state, state.lastDay);
  const site = bridgeSite(s.landscape, village, spots.dwelling);
  await confirmPlacement(page, {
    kind: 'bridge',
    bridge: 'wood',
    x: site.x,
    z: site.z,
    turnDeg: 0,
    ends: site.span.ends,
  });
  await expect
    .poll(
      async () => (await villageState(s.settlementId)).constructions.filter((c) => c.bridge).length,
      { timeout: 60_000 },
    )
    .toBe(1);
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);
  const site0 = (await villageState(s.settlementId)).constructions.find((c) => c.bridge)!;
  expect(site0.bridge!.kind).toBe('wood');
  // server konce spočítal znovu ze stejného kliku
  expect(site0.bridge!.ends).toEqual(site.span.ends);

  // hotový most (zápis jako po týdnech práce) – panel s délkou, snímek
  await changeVillageState(s.settlementId, (st: VillageState) => {
    const c = st.constructions.find((x) => x.bridge)!;
    finishBridge(st, c, st.lastDay - 1);
    return { ...st, constructions: st.constructions.filter((x) => x.id !== c.id) };
  });
  await pollVillage(page);
  const built = (await villageState(s.settlementId)).bridges![0]!;
  await page.evaluate((id) => window.__bohemiaE2E!.selectBridge!(id), built.id);
  const panel = page.getByTestId('selection-panel');
  await expect(panel).toHaveAttribute('data-kind', 'bridge');
  await expect(panel.getByTestId('selection-bridge-length')).toBeVisible();
  await expect(panel.getByTestId('selection-bridge-progress')).toHaveCount(0);
  await shot(page, 'most-drevo', {
    x: (built.ends[0][0] + built.ends[1][0]) / 2,
    z: (built.ends[0][1] + built.ends[1][1]) / 2,
  });
});

test('kamenný most – zapsaný hotový se vybere, panel ukáže druh a délku', async ({ page }) => {
  const { email } = await newPlayer(page, 'most-kamen');
  await riverMap(email);
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 150_000 });
  const s = await seat(email);
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  const state = await villageState(s.settlementId);
  const village = placementVillageOf(state, state.lastDay);
  const site = bridgeSite(s.landscape, village, spots.dwelling);
  await changeVillageState(s.settlementId, (st) => {
    const id = st.nextId;
    return {
      ...st,
      nextId: id + 1,
      bridges: [
        {
          id,
          kind: 'stone',
          ends: site.span.ends,
          ...(site.span.over ? { over: site.span.over } : {}),
          builtDay: st.lastDay - 1,
        },
      ],
    };
  });
  await pollVillage(page);
  const id = (await villageState(s.settlementId)).bridges![0]!.id;
  await page.evaluate((i) => window.__bohemiaE2E!.selectBridge!(i), id);
  const panel = page.getByTestId('selection-panel');
  await expect(panel).toHaveAttribute('data-kind', 'bridge');
  await expect(panel).toContainText('Kamenný most');
  await expect(panel.getByTestId('selection-bridge-length')).toBeVisible();
  await shot(page, 'most-kamen', {
    x: (site.span.ends[0][0] + site.span.ends[1][0]) / 2,
    z: (site.span.ends[0][1] + site.span.ends[1][1]) / 2,
  });
});

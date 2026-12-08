import { test, expect, type Page } from '@playwright/test';
import { finishBridge, placementVillageOf, type VillageState } from '@bohemia/game';
import { bridgeSite, riverMap } from './bridge-helpers';
import { useUniqueClientIp } from './helpers';
import {
  changeVillageState,
  confirmPlacement,
  found,
  newPlayer,
  pollVillage,
  readyScene,
  seat,
  villageSpots,
  villageState,
  withDiscoveryHeard,
  withoutDiscovery,
} from './village-helpers';

// Most (bridges.md; plán Mosty, mýto a karavany – Úlohy 16 a 19): dokud ves novinku `woodenBridge`
// nezná (zprávu přinesou lidé – news.md – Objevy z ciziny), Dřevěný most v nabídce vůbec není; po
// zprávě jde klávesou 8 postavit přes řeku (klik na vodu – server osu a konce dopočítá znovu),
// hotový most má panel s délkou a stavem. Kamenný most (klávesa 9) pokrývají unit testy – tady se
// jen zapíše hotový a ukáže se jeho panel a snímek.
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
  // ves o mostu zprávu nemá (cizina ho v roce založení znát může – news.md – Objevy z ciziny)
  await changeVillageState(s.settlementId, (st) => ({
    ...withoutDiscovery(st, 'woodenBridge'),
    woodLogs: 200,
  }));
  await pollVillage(page);
  const grid = page.getByTestId('build-grid');
  const bridge = grid.getByRole('button', { name: 'Dřevěný most', exact: true });
  await expect(grid.getByRole('button', { name: 'Obydlí', exact: true })).toBeVisible({
    timeout: 60_000,
  });

  // kamenný most ves nezná – nikde není a dřevěný most je tlačítko sám, bez rozcestníku Mosty
  await expect(grid.getByRole('button', { name: 'Kamenný most' })).toHaveCount(0);
  await expect(grid.getByRole('button', { name: 'Mosty' })).toHaveCount(0);

  // dokud zpráva o mostu nedorazí, tlačítko v nabídce vůbec není (Martin 5. 12. 2026)
  await expect(bridge).toHaveCount(0);

  // zprávu přinesli lidé: klávesa 8 vybere most, klik na vodu zahájí stavbu
  await changeVillageState(s.settlementId, (st) => withDiscoveryHeard(st, 'woodenBridge'));
  await pollVillage(page);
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

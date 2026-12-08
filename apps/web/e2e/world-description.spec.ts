import { test, expect, type Page } from '@playwright/test';
import { openBook, useUniqueClientIp } from './helpers';
import { found, newPlayer, query, readyScene, villageSpots } from './village-helpers';

// Popis světa a mapa světa (world-description.md; plán 2026-12-04 – Úloha 13): ikona Svět v liště
// otevře panel s větami po stranách světa, Esc a Kronika ho zavřou, otevření zapíše okolí vsi
// do zpráv rodu a `/game/world-map` ukáže mapu jen účtu s vývojovým režimem (jinak 404).

test.beforeEach(async ({ context, page }) => {
  await useUniqueClientIp(context);
  await page.route('**/models/**', (route) => route.abort());
});

test.describe.configure({ timeout: 300_000 });

const SNAPSHOT_DIR = process.env.WORLD_SNAPSHOT_DIR;

async function snap(page: Page, name: string): Promise<void> {
  if (SNAPSHOT_DIR) await page.screenshot({ path: `${SNAPSHOT_DIR}/${name}.png` });
}

test('panel Svět: otevření, okolí ve větách, zavření Esc a Kronikou', async ({ page }) => {
  const { email, seat: s } = await newPlayer(page, 'svet');
  await found(page, villageSpots(s.landscape).dwelling);

  // záložka Svět knihy (web-ui.md – Kniha) je vpravo od Kroniky a jde otevřít
  await page.getByTestId('book-toggle').click();
  const tab = page.getByTestId('book-tab-world');
  const chronicle = page.getByTestId('book-tab-chronicle');
  await expect(tab).toBeVisible();
  await expect(tab).toBeEnabled();
  const [c, w] = await Promise.all([chronicle.boundingBox(), tab.boundingBox()]);
  expect(w!.x).toBeGreaterThan(c!.x);

  const panel = page.getByTestId('world-panel');
  await openBook(page, 'world');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('world-sections')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('world-error')).toHaveCount(0);
  const headings = await page.getByTestId('world-heading').allTextContents();
  expect(headings.length).toBeGreaterThan(0);
  expect(
    headings.every((h) => /^(Na (sever|východ|jih|západ)|(Proti|Po) proudu řeky):$/.test(h)),
  ).toBe(true);
  const text = (await page.getByTestId('world-text').allTextContents()).join(' ');
  expect(text).toMatch(
    /Nikdo z nás tam nebyl|Hned za námi|kraj (lesů|hájů|luk)|Dál jsme nebyli|ves /,
  );
  await snap(page, 'panel-svet');

  // otevření zapsalo okolí vsi do zpráv rodu
  await expect
    .poll(
      async () =>
        (
          await query<{ n: string }>(
            `SELECT count(*)::text AS n FROM house_world_report r
               JOIN house h ON h.id = r.house_id
               JOIN "user" u ON u.id = h.player_id
              WHERE u.email = $1`,
            [email],
          )
        )[0]!.n,
      { timeout: 30_000 },
    )
    .not.toBe('0');

  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);

  // klik na knihu otevře naposledy otevřenou záložku – Svět
  await page.getByTestId('book-toggle').click();
  await expect(panel).toBeVisible();
  // kniha je modální (závoj blokuje klik) – Kronika se otevře klávesou J nebo záložkou
  await page.keyboard.press('j');
  await expect(panel).toHaveCount(0);
  await expect(page.getByTestId('chronicle-panel')).toBeVisible();
  await page.keyboard.press('Escape');

  // znovu otevřený popis se načte znovu a zná okolí (bez chyby)
  await openBook(page, 'world');
  await expect(page.getByTestId('world-sections')).toBeVisible({ timeout: 60_000 });
  await expect(readyScene(page)).toBeVisible();
});

test('mapa světa: bez vývojového režimu 404, s ním SVG', async ({ page }) => {
  const { email } = await newPlayer(page, 'svetmapa');
  const denied = await page.request.get('/game/world-map');
  expect(denied.status()).toBe(404);

  await query('UPDATE "user" SET dev_mode = true WHERE email = $1', [email]);
  await page.goto('/game/world-map');
  await expect(page.getByTestId('world-map')).toBeVisible({ timeout: 120_000 });
  await expect(
    page.getByTestId('world-map').locator('line, path, polyline').first(),
  ).toBeAttached();
  await snap(page, 'mapa-sveta');
});

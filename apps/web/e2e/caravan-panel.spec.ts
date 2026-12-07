import { test, expect } from '@playwright/test';
import { useUniqueClientIp } from './helpers';
import { screenOf } from './journey-helpers';
import { found, newPlayer, query, villageSpots } from './village-helpers';

// Klik na karavanu otevře její panel (markets.md – Dálkové karavany, Panel karavany; Martin
// 6. 12. 2026: „Nejde mi kliknot na karavanu“). Karavanu kupců na mapě vsi podstrčí odpověď
// `/api/travellers` – svět karavan v e2e neběží; panel ukáže kupce, lidi, vozy, zvířata, náklad
// a ves se zastávkou.

test('klik na karavanu kupců – panel karavany', async ({ browser }) => {
  test.setTimeout(300_000);
  const ctx = await browser.newContext();
  await useUniqueClientIp(ctx);
  const page = await ctx.newPage();
  await page.route('**/models/**', (route) => route.abort());
  const { seat } = await newPlayer(page, 'karavana');
  const [cell] = await query<{ x: number; y: number }>(
    'SELECT grid_x AS x, grid_y AS y FROM settlement WHERE id = $1',
    [seat.settlementId],
  );
  expect(cell?.x).not.toBeNull();
  // karavana jede od západu na východ a je právě uprostřed mapy (pomalu – okno 20 min)
  await page.route('**/api/travellers?**', (route) => {
    const now = Date.now();
    return route.fulfill({
      json: {
        travellers: [
          {
            key: 'caravan:600:0',
            kind: 'caravan',
            prev: { x: cell!.x - 1, y: cell!.y },
            next: { x: cell!.x + 1, y: cell!.y },
            enterMs: now - 600_000,
            exitMs: now + 600_000,
            waiting: false,
            toVillageId: 'v-lhota',
            toName: 'Lhota',
            cargo: { honey: 120, furs: 3 },
          },
        ],
      },
    });
  });
  await found(page, villageSpots(seat.landscape).dwelling, 'Lid');

  await expect
    .poll(() => page.evaluate(() => window.__bohemiaE2E?.travellerSpots?.().length ?? 0), {
      timeout: 60_000,
    })
    .toBeGreaterThan(0);
  const spot = await page.evaluate(() => window.__bohemiaE2E!.travellerSpots!()[0]!);
  await page.evaluate(([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!, 40), [spot.x, spot.z]);
  await page.waitForTimeout(500);
  const now = await page.evaluate(() => window.__bohemiaE2E!.travellerSpots!()[0]!);
  const at = await screenOf(page, now.x, now.z);
  await page.mouse.click(at.x, at.y - 8);

  const panel = page.getByTestId('caravan-panel');
  await expect(panel).toBeVisible({ timeout: 10_000 });
  await expect(panel.getByTestId('caravan-to')).toContainText('Lhota');
  await expect(panel.getByTestId('caravan-carts')).not.toHaveText('0');
  // co vezou – ikony zboží s čísly (náklad karavany, plán kupecké ekonomiky – Úloha 3b)
  const goods = panel.getByTestId('caravan-goods');
  await expect(goods).toContainText('120');
  await expect(goods.locator('img')).toHaveCount(2);
  // kupci nemají v panelu žádná tlačítka (cizí karavana je jen přehled)
  await expect(panel.getByRole('button')).toHaveCount(0);
  await ctx.close();
});

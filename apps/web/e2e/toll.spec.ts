import { test, expect } from '@playwright/test';
import { dateOfDayIndex, villageTrails, type Direction8 } from '@bohemia/game';
import { useUniqueClientIp } from './helpers';
import {
  found,
  newPlayer,
  pollVillage,
  query,
  villageSpots,
  villageState,
  withBuiltFirstDwelling,
  withTrail,
  writeVillageState,
} from './village-helpers';

// Mýto na zemské stezce (markets.md – Mýto a cesty karavan; plán Mosty, mýto a karavany – Úlohy 7
// a 19): panel úseku stezky má řádek mýta – šipky ▲▼ (Shift ±10) mění mýto sídla v mincích, čísla
// roku (zaplatily, otočily se, vybráno) čte z uložené vsi; úsek bez stezky mýto nemá.
// Snímek panelu: `E2E_SHOTS_DIR` (jinak se nepořizuje).

test.beforeEach(async ({ context }) => {
  await useUniqueClientIp(context);
});

test.describe.configure({ timeout: 300_000 });

const DIRECTIONS: readonly Direction8[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

test('panel úseku stezky – mýto šipkami, čísla roku a úsek mimo stezku bez mýta', async ({
  page,
}) => {
  const { email, seat: s } = await newPlayer(page, 'myto');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);

  // ves s hotovou stezkou – první směr, kudy jde postavit
  // dostavěná zemnice zakladatelů je dvorec (planTrail chce dvorec)
  const base = withBuiltFirstDwelling(await villageState(s.settlementId));
  let withTr = null;
  for (const d of DIRECTIONS) {
    withTr = withTrail(base, d, s.landscape);
    if (withTr) break;
  }
  expect(withTr).not.toBeNull();
  const year = dateOfDayIndex(withTr!.lastDay).year;
  withTr!.toll = { year, coins: 6, paid: 3, turned: 1 };
  await writeVillageState(s.settlementId, withTr!);
  await pollVillage(page);

  const piece = villageTrails(withTr!)[0]!.pieces[0]!;
  await page.evaluate((id) => window.__bohemiaE2E!.selectRoad!(id), piece.roadId);
  const panel = page.getByTestId('selection-panel');
  await expect(panel).toHaveAttribute('data-kind', 'road');
  await expect(panel.getByTestId('toll-coins')).toHaveText('0');
  await expect(panel.getByTestId('toll-blocked')).toHaveCount(0);
  // čísla roku z uložené vsi
  await expect(panel.getByTestId('toll-paid')).toHaveText('3');
  await expect(panel.getByTestId('toll-turned')).toHaveText('1');
  await expect(panel.getByTestId('toll-collected')).toHaveText('6');

  const tollOf = async (): Promise<number> =>
    (
      await query<{ toll_coins: number }>(
        `SELECT s.toll_coins FROM settlement s JOIN "user" u ON u.id = s.owner_id
          WHERE u.email = $1 AND s.is_seat AND s.archived_at IS NULL`,
        [email],
      )
    )[0]!.toll_coins;

  // ▼ při 0 je zašedlé; ▲ přidá 1, Shift + ▲ 10, ▼ ubere 1
  await expect(panel.getByTestId('toll-down')).toBeDisabled();
  await panel.getByTestId('toll-up').click();
  await expect(panel.getByTestId('toll-coins')).toHaveText('1', { timeout: 30_000 });
  await panel.getByTestId('toll-up').click({ modifiers: ['Shift'] });
  await expect(panel.getByTestId('toll-coins')).toHaveText('11', { timeout: 30_000 });
  await panel.getByTestId('toll-down').click();
  await expect(panel.getByTestId('toll-coins')).toHaveText('10', { timeout: 30_000 });
  await expect.poll(tollOf, { timeout: 30_000 }).toBe(10);
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);

  const dir = process.env['E2E_SHOTS_DIR'];
  if (dir) await panel.screenshot({ path: `${dir}/myto-panel.png` });

  // táž cesta bez stezky (stezka zrušena v uložené vsi) mýto nemá
  const after = await villageState(s.settlementId);
  after.trails = [];
  await writeVillageState(s.settlementId, after);
  await pollVillage(page);
  await page.evaluate((id) => window.__bohemiaE2E!.selectRoad!(id), piece.roadId);
  await expect(panel).toHaveAttribute('data-kind', 'road');
  await expect(panel.getByTestId('toll-coins')).toHaveCount(0);
});

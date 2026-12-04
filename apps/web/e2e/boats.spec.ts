import { test, expect } from '@playwright/test';
import {
  CURRENT_LAYER_VERSIONS,
  checkPierPlacement,
  placementVillageOf,
  tileCenterWorld,
  type Position,
  type SkeletonSlice,
} from '@bohemia/game';
import { useUniqueClientIp } from './helpers';
import {
  changeVillageState,
  confirmPlacement,
  found,
  newPlayer,
  query,
  readyScene,
  seat,
  villageSpots,
  villageState,
} from './village-helpers';

// Molo a monoxyl (boats.md – Molo jen u vsi; plán Monoxyly a molo – Úloha 13): na suché mapě je
// tlačítko Molo zašedlé s důvodem, na mapě s řekou kostry jde molo postavit na břehu (zkratka 6).

test.beforeEach(async ({ context, page }) => {
  await useUniqueClientIp(context);
  await page.route('**/models/**', (route) => route.abort());
});

test.describe.configure({ timeout: 240_000 });

/** Rovná řeka kostry shora dolů (výřez jako v testech umístění mola). */
const RIVER_SLICE: SkeletonSlice = {
  world: 1,
  rivers: [
    { side: 'N', at: 60, widthM: 35, flow: 'in' },
    { side: 'S', at: 70, widthM: 35, flow: 'out' },
  ],
  trails: [],
};

/** Přepíše krajinu sídla hráče (před založením vsi) – seed 1, s řekou, nebo bez výřezu kostry. */
async function setMap(email: string, river: boolean): Promise<void> {
  await query(
    `UPDATE settlement s SET landscape_seed = 1, premium_type = NULL, layer_versions = $2::jsonb,
            skeleton = $3::jsonb
       FROM "user" u WHERE u.id = s.owner_id AND u.email = $1 AND s.is_seat AND s.archived_at IS NULL`,
    [
      email,
      JSON.stringify(river ? { ...CURRENT_LAYER_VERSIONS, skeleton: 1 } : CURRENT_LAYER_VERSIONS),
      river ? JSON.stringify(RIVER_SLICE) : null,
    ],
  );
}

test('suchá mapa – Molo je zašedlé s důvodem', async ({ page }) => {
  const { email } = await newPlayer(page, 'molo-sucho');
  await setMap(email, false);
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 150_000 });
  const s = await seat(email);
  await found(page, villageSpots(s.landscape).dwelling);

  const molo = page.getByTestId('build-grid').getByRole('button', { name: 'Molo', exact: true });
  await expect(molo).toBeDisabled();
  await molo.hover({ force: true });
  await expect(
    page.getByTestId('build-blocked').filter({ hasText: /^Molo jen na břehu řeky\.$/ }),
  ).toBeVisible();
});

test('mapa s řekou – molo na břehu klávesou 6, stavba se zahájí', async ({ page }) => {
  const { email } = await newPlayer(page, 'molo-reka');
  await setMap(email, true);
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 150_000 });
  const s = await seat(email);
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  await changeVillageState(s.settlementId, (st) => ({ ...st, woodLogs: 200 }));
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 150_000 });

  const molo = page.getByTestId('build-grid').getByRole('button', { name: 'Molo', exact: true });
  await expect(molo).toBeEnabled();

  // nejbližší bod na břehu k zemnici, který server přijme
  const state = await villageState(s.settlementId);
  const village = placementVillageOf(state, state.lastDay);
  const site = tileCenterWorld(s.landscape, s.landscape.villageSite.x, s.landscape.villageSite.y);
  let spot: Position | null = null;
  let bestD = Infinity;
  for (let dx = -400; dx <= 400; dx += 8) {
    for (let dz = -400; dz <= 400; dz += 8) {
      const p = { x: site.x + dx, z: site.z + dz, rotation: 0 };
      const d = Math.hypot(p.x - spots.dwelling.x, p.z - spots.dwelling.z);
      if (d >= bestD) continue;
      const check = checkPierPlacement(s.landscape, village, p);
      if (check.ok && check.position) {
        spot = check.position;
        bestD = d;
      }
    }
  }
  if (!spot) throw new Error('U řeky není přijatelné místo pro molo.');

  await page.keyboard.press('Digit6');
  await expect(molo).toHaveAttribute('aria-pressed', 'true');
  await confirmPlacement(page, { kind: 'pier', position: spot });
  await expect
    .poll(async () => (await villageState(s.settlementId)).piers?.length ?? 0, {
      timeout: 60_000,
    })
    .toBe(1);
  const pier = (await villageState(s.settlementId)).piers![0]!;
  expect(pier.builtDay).toBeNull();
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);
});

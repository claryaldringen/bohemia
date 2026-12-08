import { test, expect } from '@playwright/test';
import {
  checkPlotPlacement,
  placementVillageOf,
  tileOfWorldPoint,
  type DwellingPlot,
  type Position,
} from '@bohemia/game';
import {
  changeVillageState,
  confirmPlacement,
  found,
  newPlayer,
  pollVillage,
  dwellingVariant,
  villageSpots,
  villageState,
  withDiscoveryHeard,
  withoutDiscovery,
} from './village-helpers';

// Srub (log-house.md – Dům; plán 2026-11-12-log-house – Úloha 5): dokud ho ves nezná, tlačítko
// v rozcestníku obydlí vůbec není; když zprávu o něm přinesou lidé (news.md – Objevy z ciziny),
// jde umístit klávesou 1.
test('nadzemní dům – dokud ho ves nezná zašedlý, pak klávesa 1 a umístění na pozemku', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const { seat: s } = await newPlayer(page, 'srub');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  // ves o srubu zprávu nemá (cizina ho v roce založení znát může – news.md – Objevy z ciziny)
  await changeVillageState(s.settlementId, (st) => withoutDiscovery(st, 'logHouse'));
  await pollVillage(page);

  const grid = page.getByTestId('build-grid');
  await expect(grid.getByRole('button', { name: 'Obydlí', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  const srub = await dwellingVariant(page, 'Srub');
  // neznámý druh v rozcestníku obydlí vůbec není (Martin 5. 12. 2026)
  await expect(srub).toHaveCount(0);

  // zprávu o srubu přinesli lidé – ves ho od toho dne zná
  await changeVillageState(s.settlementId, (st) => withDiscoveryHeard(st, 'logHouse'));
  await pollVillage(page);
  await expect(await dwellingVariant(page, 'Srub')).toBeEnabled({ timeout: 60_000 });

  // pozemek pro srub u první zemnice (stejná kontrola jako server)
  const state = await villageState(s.settlementId);
  const village = placementVillageOf(state, state.lastDay);
  const spot = srubPlot(s.landscape, village, spots.dwelling);
  await page.keyboard.press('Digit1');
  await expect(grid.getByRole('button', { name: 'Obydlí', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await confirmPlacement(page, {
    kind: 'dwelling',
    type: 'srub',
    position: spot.position,
    plot: spot.plot,
  });
  await expect
    .poll(
      async () =>
        (await villageState(s.settlementId)).constructions.some(
          (c) => c.kind === 'dwelling' && c.dwellingType === 'srub',
        ),
      { timeout: 60_000 },
    )
    .toBe(true);
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);
});

/** Nejbližší pozemek kolem zemnice, kam projde nadzemní dům (bez zabrání pole). */
function srubPlot(
  landscape: Parameters<typeof checkPlotPlacement>[0],
  village: Parameters<typeof checkPlotPlacement>[1],
  near: Position,
): { position: Position; plot: DwellingPlot } {
  const tile = tileOfWorldPoint(landscape, near.x, near.z);
  if (!tile) throw new Error('Zemnice je mimo krajinu.');
  for (let r = 1; r <= 8; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const plot: DwellingPlot = { cell: { x: tile.x + dx, y: tile.y + dy }, variant: 'center' };
        const check = checkPlotPlacement(landscape, village, 'srub', plot);
        if (check.ok && check.position && check.takenLand.length === 0) {
          return { position: check.position, plot };
        }
      }
    }
  }
  throw new Error('U zemnice není volný pozemek pro nadzemní dům.');
}

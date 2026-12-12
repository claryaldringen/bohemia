import { test, expect } from '@playwright/test';
import { dateOfDayIndex } from '@bohemia/game';
import { openFamilyPanel, openVassalsPanel, useUniqueClientIp } from './helpers';
import { found, newPlayer, villageSpots, villageState } from './village-helpers';

// Rodokmen v záložce Rod (family-tree.md – Rod – rodokmen): nový rod má v kmeni jen zakladatele –
// vojvodu s praporcem a rokem založení vsi, vedle něj manželky (hlavní první), pod ním synové od
// nejstaršího (lord.md – Zakladatelé); hlava, kterou strom nezná, žádná. Bez pána je ve Vazalech
// praporec „Nezávislý“.

test('rodokmen: zakladatel s rokem založení a praporcem, manželky vedle, synové pod ním', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const ctx = await browser.newContext();
  await useUniqueClientIp(ctx);
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 1280, height: 720 });

  const { seat } = await newPlayer(page, 'rodokmen');
  await found(page, villageSpots(seat.landscape).dwelling, 'Bořivoj');
  const { foundedDay } = await villageState(seat.settlementId);
  const year = dateOfDayIndex(foundedDay).year;

  const family = await openFamilyPanel(page);
  const tree = family.getByTestId('family-tree');
  await expect(tree).not.toHaveAttribute('aria-busy');
  await expect(tree.getByTestId('family-unknown-head')).toHaveCount(0);

  // hlava rodu: zakladatel s rokem založení („531–“) a praporcem, popisek se jménem
  const head = tree.locator('[data-testid="family-member"][data-depth="0"]');
  await expect(head).toHaveCount(1);
  await expect(head.getByTestId('family-reign')).toHaveText(`${year}–`);
  await expect(head).toHaveAttribute('aria-label', `Bořivoj, vládne od ${year}`);
  await expect(head.getByTestId('family-lord-mark')).toHaveCount(1);
  await expect(tree.getByTestId('family-lord-mark')).toHaveCount(1);
  // manželky vedle vojvody, hlavní (nejstarší) první
  const wives = head.getByTestId('family-wife');
  await expect(wives).toHaveCount(4);
  await expect(wives.getByTestId('family-age')).toHaveText(['38', '35', '25', '20']);

  // pod ním synové od nejstaršího – bez roků vlády
  const sons = tree.locator('[data-testid="family-member"][data-depth="1"]');
  await expect(sons).toHaveCount(4);
  await expect(sons.getByTestId('family-age')).toHaveText(['20', '18', '17', '16']);
  await expect(sons.getByTestId('family-reign')).toHaveCount(0);
  await expect(tree.getByTestId('family-head')).toHaveCount(0);
  await expect(tree.getByTestId('family-connector')).toHaveCount(0);

  // bez pána: praporec „Nezávislý“
  const vassals = await openVassalsPanel(page);
  await expect(vassals.getByTestId('house-independent')).toBeVisible();

  await ctx.close();
});

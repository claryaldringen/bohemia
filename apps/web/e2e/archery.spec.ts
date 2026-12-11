import { test, expect } from '@playwright/test';
import type { Dwelling, Position, VillageState } from '@bohemia/game';
import {
  changeVillageState,
  craftVariant,
  found,
  freeHomes,
  newPlayer,
  openManor,
  pollVillage,
  villageSpots,
  villageState,
  withBuiltFirstDwelling,
} from './village-helpers';

// Luk, toulec a dílna lukaře (archery.md – Co hráč vidí; plán 2026-12-10-archery – Úloha 15):
// rozcestník Řemesla nabízí Lukaře na klávese 0; panel dílny lukaře ukáže luky, šípy a hroty
// a bez hrotů „Čeká na hroty“; dvorec ukáže zásobu luků a svazků šípů; panel muže rodu ukáže luk
// a toulec 24 šípů (po vyprázdnění zašedlý). Dílnu a zásoby zapisuje test do stavu vsi (stavba
// dílny trvá dny, v e2e pomalý svět); ostatní e2e boje luk berou ze zakladatelů (Otázka 3 plánu).

/** Ves s dostavěnou zemnicí a druhým obydlím s dílnou lukaře (muž s ženou) a zásobou luků a šípů. */
function withBowyer(
  state: VillageState,
  at: Position,
  workshop: Dwelling['workshop'],
): VillageState {
  const built = withBuiltFirstDwelling(state);
  const home = built.nextId++;
  built.dwellings.push({
    id: home,
    type: 'polozemnice',
    builtDay: built.lastDay,
    condition: 1,
    position: at,
    workshop,
  });
  const adultBorn = built.lastDay - Math.ceil(25 * 365.25);
  built.people.push(
    { id: built.nextId++, bornDay: adultBorn, dwellingId: home, sex: 'male' },
    { id: built.nextId++, bornDay: adultBorn, dwellingId: home, sex: 'female' },
  );
  // 3 luky a 2 svazky šípů (48 šípů) v zásobě vsi, kovář hroty nedodal
  built.arms = { ...built.arms, bows: 3, arrows: 48 };
  built.crafts = { charcoalKg: 0, potteryKg: 0, ...built.crafts, arrowheads: 0 };
  return built;
}

test('lukař – rozcestník Řemesla [0], dílna čeká na hroty, dvorec ukáže zásobu luků a šípů', async ({
  page,
}) => {
  test.setTimeout(420_000);
  const { seat: s } = await newPlayer(page, 'lukar');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);

  // 1) rozcestník Řemesla: Lukař je v nabídce a klávesa 0 ho vybere
  const grid = page.getByTestId('build-grid');
  const bowyerButton = await craftVariant(page, 'Lukař');
  await expect(bowyerButton).toBeVisible();
  await page.keyboard.press('Digit0');
  // rozcestník se zavře a Řemesla zůstanou vybraná (umisťuje se Lukař)
  await expect(grid).not.toHaveAttribute('data-group', /.+/);
  await expect(grid.getByRole('button', { name: 'Řemesla', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press('Escape');

  // 2) hotová dílna lukaře bez hrotů (zápis stavu) – panel dílny: luky, šípy, hroty a čekání
  const [home] = freeHomes(s.landscape, spots.dwelling, [spots.dwelling], 1);
  await changeVillageState(s.settlementId, (st) =>
    withBowyer(st, home!, {
      craft: 'bowyer',
      felling: null,
      fuelKg: 0,
      activity: 'no-heads',
    }),
  );
  await pollVillage(page);
  await page.keyboard.press('r');
  const panel = page.getByTestId('selection-panel');
  await expect
    .poll(
      async () => {
        const point = await page.evaluate(
          (p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z),
          home!,
        );
        if (!point) return 0;
        await page.mouse.move(point.x - 3, point.y);
        await page.mouse.click(point.x, point.y);
        return panel.getByTestId('selection-workshop').count();
      },
      { timeout: 90_000 },
    )
    .toBe(1);
  const workshop = panel.getByTestId('selection-workshop');
  await expect(workshop).toHaveAttribute('data-activity', 'no-heads');
  await expect(workshop.getByTestId('selection-workshop-bows')).toHaveText('3');
  await expect(workshop.getByTestId('selection-workshop-arrows')).toHaveText('48');
  await expect(workshop.getByTestId('selection-workshop-arrowheads')).toHaveText('0');
  // popisek čekání na hroty je v tooltipu aktivity
  await workshop.getByTestId('selection-workshop-activity').hover();
  await expect(
    page.locator('[role="tooltip"]').filter({ hasText: 'Čeká na hroty' }).first(),
  ).toBeVisible();

  // 3) dvorec: zásoba 3 luků a 2 svazků šípů (48 šípů) mezi zbožím vsi
  const manor = await openManor(page, spots.dwelling);
  await expect(manor.getByTestId('wares-bows')).toHaveText('3', { timeout: 60_000 });
  await expect(manor.getByTestId('wares-arrowBundles')).toHaveText('2');
  expect((await villageState(s.settlementId)).arms?.bows).toBe(3);
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);
});

test('muž rodu – luk a toulec 24 šípů, po vyprázdnění toulce ikona zašedne', async ({ page }) => {
  test.setTimeout(420_000);
  const { seat: s } = await newPlayer(page, 'toulec');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);

  // zakladatelé mají luk a plný toulec (Otázka 3 plánu) – vojvoda nese 24 šípů
  const founded = await villageState(s.settlementId);
  const lordId = founded.dynasty!.lordId!;
  await page.evaluate((id) => window.__bohemiaE2E!.selectPerson!(id), lordId);
  const selection = page.getByTestId('selection-panel');
  // ikona luku nese jen popisek (číslo nemá) – stačí, že je v panelu
  await expect(selection.getByTestId('selection-person-bow')).toHaveCount(1, { timeout: 60_000 });
  const quiver = selection.getByTestId('selection-person-quiver');
  await expect(quiver).toHaveText('24');
  const icon = quiver.locator('xpath=preceding-sibling::img');
  await expect(icon).not.toHaveClass(/grayscale/);
  // 24 šípů: vystřelí, trefí-li aspoň 1 ze 6 (mez 4 ÷ 24)
  await quiver.hover();
  await expect(
    page
      .locator('[role="tooltip"]')
      .filter({ hasText: 'Šípy: 24 z 24. Vystřelí, trefí-li aspoň 1 ze 6.' })
      .first(),
  ).toBeVisible();

  // prázdný toulec: ikona zašedne a popisek řekne, že nestřílí
  await changeVillageState(s.settlementId, (st) => ({
    ...st,
    people: st.people.map((p) => (p.id === lordId ? { ...p, quiver: 0 } : p)),
  }));
  await pollVillage(page);
  await expect(quiver).toHaveText('0', { timeout: 60_000 });
  await expect(icon).toHaveClass(/grayscale/);
  await quiver.hover();
  await expect(
    page.locator('[role="tooltip"]').filter({ hasText: 'Bez šípů nestřílí.' }).first(),
  ).toBeVisible();
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);
});

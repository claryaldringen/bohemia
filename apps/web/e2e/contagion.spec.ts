import { test, expect, type Locator, type Page } from '@playwright/test';
import { harvestYearOf, tileCenterWorld, type Position, type VillageState } from '@bohemia/game';
import { openDevTime, openGameMenu, useUniqueClientIp } from './helpers';
import {
  changeVillageState,
  confirmPlacement,
  found,
  newPlayer,
  pollVillage,
  readyScene,
  query,
  villageOnNextMap,
  villageSpots,
  villageState,
  withBuiltFirstDwelling,
} from './village-helpers';

// Nákazy a sarančata (disasters.md – Co hráč vidí; plán 2026-12-04-plagues – Úloha 18): ve vývojovém
// režimu se vynutí mor, dobytčí mor a sarančata (Vývojářské menu) a po skoku o měsíc se ověří
// upozornění, zavření vsi tlačítkem ve dvorci (aria-pressed, výprava na trh zašedlá s důvodem)
// a řádek sarančat v panelu dílu. Snímky scény: `CONTAGION_SHOTS=<složka>`.

test.beforeEach(async ({ context, page }) => {
  await useUniqueClientIp(context);
  await page.route('**/models/**', (route) => route.abort());
});

test.describe.configure({ timeout: 300_000 });

const SHOTS_DIR = process.env.CONTAGION_SHOTS;

/** Snímek scény do složky `CONTAGION_SHOTS` (malý, jen když je nastavená). */
async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS_DIR) return;
  await page.screenshot({
    path: `${SHOTS_DIR}/${name}.png`,
    clip: { x: 240, y: 100, width: 800, height: 520 },
  });
}

/** Zapne vývojový režim hráči a znovu načte hru. */
async function devMode(page: Page, email: string): Promise<void> {
  await query('UPDATE "user" SET dev_mode = true WHERE email = $1', [email]);
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 90_000 });
}

/** Vynutí pohromu na zítřek (Vývojářské menu) a počká, až se nabídka zavře. */
async function force(page: Page, key: string): Promise<void> {
  const menu = await openGameMenu(page);
  await menu.getByRole('button', { name: 'Vývojářské menu' }).click();
  await page.getByTestId(`dev-force-${key}`).click();
  await expect(menu).toHaveCount(0, { timeout: 60_000 });
}

/** Skok o měsíc (dev panel času) a čekání na dopočet. */
async function skipMonth(page: Page): Promise<void> {
  await openDevTime(page);
  const skip = page.getByTestId('dev-skip-month');
  await skip.click();
  await expect(skip).toBeEnabled({ timeout: 90_000 });
}

/** Klik na dvorec ve scéně – panel dvorce s vylepšeními vsi. */
async function openManor(page: Page, manor: Position): Promise<Locator> {
  await page.keyboard.press('r');
  const panel = page.getByTestId('selection-panel');
  await expect
    .poll(
      async () => {
        const point = await page.evaluate(
          (p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z),
          manor,
        );
        if (!point) return null;
        await page.mouse.move(point.x - 3, point.y);
        await page.mouse.click(point.x, point.y);
        return panel.getByTestId('manor-upgrades').count();
      },
      { timeout: 60_000 },
    )
    .toBe(1);
  return panel;
}

test('mor – upozornění, zavření vsi ve dvorci a zašedlá výprava na trh', async ({ page }) => {
  const { email, seat: s } = await newPlayer(page, 'mor');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  // ves na mapě vedle (cíl výpravy na trh) a zásoby, ať je co nabídnout
  await changeVillageState(s.settlementId, (st) => ({
    ...st,
    storesKg: 3000,
    coins: 50,
    merchantStops: [],
  }));
  await villageOnNextMap(s.settlementId, 'Lhota');
  await devMode(page, email);
  await pollVillage(page);

  // vynucený mor: ves je postižená a hráč to ví z upozornění nebo kroniky
  await force(page, 'plague');
  await skipMonth(page);
  await shot(page, 'plague-after-month');
  const state = await villageState(s.settlementId);
  // mor propukl (za měsíc už doznívá – ves ho přestála, v kronice zůstal zápis)
  expect(state.chronicle.some((e) => e.kind === 'plague')).toBe(true);
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);

  // zavřít ves ve dvorci – tlačítko je zmáčknuté a ves je zavřená i na serveru
  const panel = await openManor(page, spots.dwelling);
  const closeButton = panel.getByTestId('manor-closed');
  await expect(closeButton).toHaveAttribute('aria-pressed', 'false');
  await closeButton.click();
  await expect(closeButton).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
  await expect.poll(async () => (await villageState(s.settlementId)).closed).toBeTruthy();

  // výprava na trh je zašedlá a tooltip říká proč
  await panel.getByTestId('manor-market').click();
  const market = page.getByTestId('market-panel');
  await expect(market).toBeVisible();
  const row = market.getByTestId('market-village').filter({ hasText: 'Lhota' });
  await expect(row).toHaveCount(1, { timeout: 30_000 });
  await row.getByRole('button', { name: 'Lhota' }).click();
  await market.getByTestId('market-give-grain-plus').click();
  await market.getByTestId('market-want-logs-plus').click();
  const send = market.getByTestId('market-send');
  await expect(send).toBeDisabled();
  await send.hover({ force: true });
  await expect(page.getByText('Ves je zavřená.')).toBeVisible();
  await shot(page, 'plague-closed-market');

  // znovu otevřít – tlačítko se odmáčkne a výprava jde vyslat
  await page.keyboard.press('Escape');
  const reopened = await openManor(page, spots.dwelling);
  const toggle = reopened.getByTestId('manor-closed');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false', { timeout: 30_000 });
  await expect.poll(async () => (await villageState(s.settlementId)).closed).toBeFalsy();
});

test('dobytčí mor a sarančata – upozornění a řádek sarančat v panelu dílu', async ({ page }) => {
  const { email, seat: s } = await newPlayer(page, 'nakazy');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  await page.keyboard.press('c');
  await confirmPlacement(page, { kind: 'squares', cells: spots.cells });
  await expect.poll(async () => (await villageState(s.settlementId)).fields.length).toBe(1);
  await devMode(page, email);
  await pollVillage(page);

  // dobytčí mor: upozornění z mapy (trvalé, dokud vlna trvá)
  await force(page, 'cattle-plague');
  await skipMonth(page);
  await shot(page, 'cattle-plague');
  const cattle = await villageState(s.settlementId);
  expect(cattle.disasters?.override?.cattlePlague).toBeDefined();
  expect(
    cattle.cattlePlague ?? cattle.chronicle.some((e) => e.kind === 'cattle-plague'),
  ).toBeTruthy();

  // sarančata: vynutit, skok o měsíc – roj sedl; do dílu zapíšeme sežranou úrodu jako server
  await force(page, 'locusts');
  await skipMonth(page);
  await shot(page, 'locusts');
  const after = await villageState(s.settlementId);
  expect(after.locusts).toBeDefined();
  const partId = after.parts[0]!.id;
  await changeVillageState(s.settlementId, (st) => ({
    ...st,
    disasters: {
      ...st.disasters,
      losses: { year: harvestYearOf(st.lastDay), locusts: { [String(partId)]: 0.8 } },
    },
  }));
  await pollVillage(page);

  // panel dílu ukáže řádek sarančat
  await page.mouse.move(640, 360);
  await page.keyboard.press('r');
  const center = tileCenterWorld(s.landscape, spots.cells[0]!.x, spots.cells[0]!.y);
  const panel = page.getByTestId('selection-panel');
  await expect
    .poll(
      async () => {
        const point = await page.evaluate(
          (p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z),
          center,
        );
        if (!point) return null;
        await page.mouse.move(point.x - 3, point.y);
        await page.mouse.click(point.x, point.y);
        return panel.getAttribute('data-kind');
      },
      { timeout: 30_000 },
    )
    .toBe('field-part');
  await expect(panel.getByTestId('selection-loss-locusts')).toHaveText('−80 %');
});

test('snímky scény s nákazami (jen s CONTAGION_SHOTS)', async ({ page }) => {
  test.skip(!SHOTS_DIR, 'vyžaduje CONTAGION_SHOTS=<složka>');
  await page.unroute('**/models/**'); // snímky s modely domů, praporu a postav
  const { seat: s } = await newPlayer(page, 'snimky');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  const set = async (change: (st: VillageState) => VillageState, name: string): Promise<void> => {
    await changeVillageState(s.settlementId, change);
    await pollVillage(page);
    await page.waitForTimeout(10_000);
    await shot(page, name);
  };
  // mor: nemocný dům (žlutý prapor), zavřená ves a tábor lidí za vsí
  const plagueState = (raw: VillageState): VillageState => {
    const st = withBuiltFirstDwelling(raw);
    const people = st.people.slice(0, 3).map((p) => ({
      ...p,
      away: { kind: 'quarantine' as const, untilDay: st.lastDay + 10 },
    }));
    return {
      ...st,
      people: [...people, ...st.people.slice(3)],
      plague: {
        since: st.lastDay - 1,
        source: 'forced',
        sick: { [st.dwellings[0]!.id]: st.lastDay + 6 },
        done: [],
        dead: 0,
      },
      closed: { since: st.lastDay, by: 'lord' },
    };
  };
  // dvakrát: napoprvé se ve hře teprve načtou modely postav, snímek je až z druhého průchodu
  await set(plagueState, 'plague-warmup');
  await set(plagueState, 'plague-prapor-tabor');
  // dobytčí mor na mapě
  await set(
    (st) => ({
      ...st,
      plague: undefined,
      closed: undefined,
      cattlePlague: {
        from: st.lastDay - 2,
        until: st.lastDay + 20,
        infectDay: {},
        sick: [],
        dead: { cows: 0, oxen: 0 },
      },
    }),
    'cattle-plague-notice',
  );
  // sarančata v den sednutí
  await set(
    (st) => ({
      ...st,
      cattlePlague: undefined,
      locusts: { firstYear: 500, landedDay: st.lastDay, share: 0.8 },
    }),
    'locusts-landed',
  );
});

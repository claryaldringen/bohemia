import { randomUUID } from 'node:crypto';
import { test, expect, type Page } from '@playwright/test';
import { useUniqueClientIp } from './helpers';
import { screenOf } from './journey-helpers';
import {
  changeVillageState,
  found,
  newPlayer,
  openManor,
  pollVillage,
  query,
  readyScene,
  twoHouseholds,
  villageOnNextMap,
  villageSpots,
  villageState,
} from './village-helpers';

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

/** Posune čas hráče o `days` dní dopředu (accounts.md – posun hráče); ves se dopočítá po obnovení. */
async function laterDays(page: Page, email: string, days: number): Promise<void> {
  await query(
    `INSERT INTO player_time_offset (player_id, offset_days)
       SELECT id, $2 FROM "user" WHERE email = $1
     ON CONFLICT (player_id) DO UPDATE
       SET offset_days = player_time_offset.offset_days + $2, updated_at = now()`,
    [email, days],
  );
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 120_000 });
  await pollVillage(page);
}

// Tlačítko Domů (trade.md – Jak je postavené, Návrat výpravy): hráč vybere svou výpravu na trh na
// cestě (karavanu vsi kreslí scéna vsi – klíč `own:<id>` v háčku `travellerSpots`), klikne Domů,
// výprava se ráno otočí a v den návratu je doma se vším, co nesla.
test('Domů – vlastní výprava na cestě se otočí a vrátí se vším, co nesla', async ({ browser }) => {
  test.setTimeout(480_000);
  const ctx = await browser.newContext();
  await useUniqueClientIp(ctx);
  const page = await ctx.newPage();
  // modely lidí ano – bez nich ves postavy karavany nekreslí a klik je nenajde
  await page.route(/\/models\/(?!people\/)/, (route) => route.abort());
  const { email, seat: s } = await newPlayer(page, 'domu');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  await twoHouseholds(s, spots.dwelling);
  // mapa bez stezky (sídlo testu může mít prémiovou krajinu se stezkou) – kupci nepřijedou
  await changeVillageState(s.settlementId, (st) => ({ ...st, storesKg: 3000, merchantStops: [] }));
  await villageOnNextMap(s.settlementId, 'Lhota');
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 90_000 });
  await pollVillage(page);

  // výprava na trh do Lhoty: Dáš obilí, Dostaneš klády (jako market.spec.ts)
  const manor = await openManor(page, spots.dwelling);
  await manor.getByTestId('manor-market').click();
  const market = page.getByTestId('market-panel');
  const row = market.getByTestId('market-village').filter({ hasText: 'Lhota' });
  await expect(row).toHaveCount(1, { timeout: 30_000 });
  await row.getByRole('button', { name: 'Lhota' }).click();
  await market.getByTestId('market-give-grain-plus').click();
  await market.getByTestId('market-want-logs-plus').click();
  await expect(market.getByTestId('market-send')).toBeEnabled();
  await market.getByTestId('market-send').click();
  await expect(market.getByTestId('market-trip')).toHaveCount(1, { timeout: 60_000 });
  await page.keyboard.press('Escape');
  const sent = await villageState(s.settlementId);
  const trip = sent.trade?.expeditions.find((e) => e.kind === 'market');
  // Domů jde jen, dokud výprava k hostiteli nedojde (otočí se ráno dne po kliknutí)
  expect(trip!.market!.arriveDay - trip!.startedDay).toBeGreaterThan(1);
  // pomalý přechod domovské mapy (jen scéna – `homeMilli`): karavana je na mapě celý den odchodu,
  // ať test nezávisí na denní době
  await changeVillageState(s.settlementId, (st) => ({
    ...st,
    trade: {
      ...st.trade!,
      expeditions: st.trade!.expeditions.map((e) =>
        e.id === trip!.id ? { ...e, homeMilli: 5000 } : e,
      ),
    },
  }));

  // den odchodu: karavana jde po domovské mapě ven
  await laterDays(page, email, trip!.startedDay - sent.lastDay);
  const key = `own:${trip!.id}`;
  const ownSpot = async (): Promise<{ x: number; z: number } | undefined> =>
    page.evaluate((k) => window.__bohemiaE2E?.travellerSpots?.().find((t) => t.key === k), key);
  await expect.poll(async () => (await ownSpot()) !== undefined, { timeout: 90_000 }).toBe(true);
  const first = (await ownSpot())!;
  await page.evaluate(
    ([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!, 40),
    [first.x, first.z],
  );
  const panel = page.getByTestId('caravan-panel');
  await expect
    .poll(
      async () => {
        const now = await ownSpot();
        if (!now) return false;
        const at = await screenOf(page, now.x, now.z);
        await page.mouse.click(at.x, at.y - 8);
        return panel.isVisible();
      },
      { timeout: 60_000 },
    )
    .toBe(true);

  // výprava vsi jde ven – Domů; po kliknutí jde domů a tlačítko zmizí
  const home = panel.getByTestId('caravan-home-order');
  await expect(home).toBeVisible();
  await home.click();
  await expect(home).toHaveCount(0, { timeout: 30_000 });
  const turned = await villageState(s.settlementId);
  const market2 = turned.trade?.expeditions.find((e) => e.id === trip!.id)?.market;
  expect(market2?.turnedDay).toBeGreaterThan(trip!.startedDay);

  // den návratu: výprava je doma, kronika „… se na rozkaz vrátila se vším, co nesla.“
  await laterDays(page, email, market2!.returnDay - turned.lastDay);
  const back = await villageState(s.settlementId);
  expect(back.trade?.expeditions.some((e) => e.id === trip!.id) ?? false).toBe(false);
  await page.getByTestId('chronicle-toggle').click();
  const entry = page
    .getByTestId('chronicle-panel')
    .locator('[data-testid="chronicle-entry"][data-kind="market-returned"]');
  await expect(entry).toContainText('se na rozkaz vrátila se vším, co nesla', { timeout: 30_000 });
  await ctx.close();
});

// Domů i pro zásilku dávek pánovi (trade.md – Návrat výpravy; Martin 7. 12. 2026: „Ano, mají“):
// zásilku na cestě (podvrženou do stavu vsi – vazalství a Odvody e2e nestaví) hráč vybere klikem
// ve scéně, klikne Domů a zásilka se otočí. Řádek zásilky v databázi není – vrácení zboží
// a neplnění hlídají testy use-casu (turn-shipment-home.test.ts).
test('Domů – zásilka dávek na cestě se otočí', async ({ browser }) => {
  test.setTimeout(300_000);
  const ctx = await browser.newContext();
  await useUniqueClientIp(ctx);
  const page = await ctx.newPage();
  await page.route(/\/models\/(?!people\/)/, (route) => route.abort());
  const { seat: s } = await newPlayer(page, 'domu-davky');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  await twoHouseholds(s, spots.dwelling);
  const before = await villageState(s.settlementId);
  const id = before.trade?.nextId ?? 1;
  const day = before.lastDay;
  // zásilka 100 kg obilí ven z mapy: na domovské mapě 30 dní (`homeMilli` – den hry je ≈ 86 s, test
  // nesmí záviset na tom, kolik dní mezitím uteče), v cíli za 30 dní
  await changeVillageState(s.settlementId, (st) => ({
    ...st,
    storesKg: 3000,
    merchantStops: [],
    trade: {
      ...(st.trade ?? { expeditions: [] }),
      nextId: id + 1,
      expeditions: [
        ...(st.trade?.expeditions ?? []),
        {
          id,
          kind: 'shipment',
          purpose: 'levy',
          arriveDay: day + 30,
          shipmentId: randomUUID(),
          destination: { cells: 1, firstStep: 'E' },
          direction: 'E',
          trailId: -1,
          startedDay: day,
          give: { grain: 100 },
          get: {},
          porters: 2,
          days: 60,
          cost: 120,
          done: 0,
          homeMilli: 30_000,
        },
      ],
    },
  }));
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 90_000 });
  await pollVillage(page);

  const key = `own:${id}`;
  const ownSpot = async (): Promise<{ x: number; z: number } | undefined> =>
    page.evaluate((k) => window.__bohemiaE2E?.travellerSpots?.().find((t) => t.key === k), key);
  await expect.poll(async () => (await ownSpot()) !== undefined, { timeout: 90_000 }).toBe(true);
  const first = (await ownSpot())!;
  await page.evaluate(
    ([x, z]) => window.__bohemiaE2E!.moveCameraTo!(x!, z!, 40),
    [first.x, first.z],
  );
  const panel = page.getByTestId('caravan-panel');
  await expect
    .poll(
      async () => {
        const now = await ownSpot();
        if (!now) return false;
        const at = await screenOf(page, now.x, now.z);
        await page.mouse.click(at.x, at.y - 8);
        return panel.isVisible();
      },
      { timeout: 60_000 },
    )
    .toBe(true);

  const home = panel.getByTestId('caravan-home-order');
  await expect(home).toBeVisible();
  await home.click();
  await expect(home).toHaveCount(0, { timeout: 30_000 });
  const turned = await villageState(s.settlementId);
  const e = turned.trade?.expeditions.find((x) => x.id === id);
  expect(e?.turnedDay).toBeGreaterThan(day);
  expect(e?.days).toBe(2 * (e!.turnedDay! - day));
  await ctx.close();
});

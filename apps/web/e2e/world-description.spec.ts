import { test, expect, type Page } from '@playwright/test';
import { openBook, useUniqueClientIp } from './helpers';
import {
  changeVillageStateById,
  found,
  newPlayer,
  query,
  readyScene,
  villageIdOf,
  villageSpots,
} from './village-helpers';

// Popis světa a mapa světa (world-description.md; plán 2026-12-04 – Úloha 13): ikona Svět v liště
// otevře panel s větami po stranách světa, Esc a Kronika ho zavřou, otevření zapíše okolí vsi
// do zpráv rodu a `/game/world-map` ukáže mapu jen účtu s vývojovým režimem (jinak 404). Zpráva
// o přepadení karavany (news.md – Co hráč vidí): kronika se směrem od vsi a ikona na mapě světa.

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
  expect(w!.y).toBeGreaterThan(c!.y); // záložky leží pod sebou na pravém okraji knihy

  const panel = page.getByTestId('world-panel');
  await openBook(page, 'world');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('world-sections')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('world-error')).toHaveCount(0);
  const headings = await page.getByTestId('world-heading').allTextContents();
  expect(headings.length).toBeGreaterThan(0);
  expect(
    headings.every((h) =>
      /^(Na (sever|východ|jih|západ)|(Proti|Po) proudu řeky \p{Lu}\p{Ll}+):$/u.test(h),
    ),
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
  // legenda barev sídel podle vztahu k rodu (world-description.md – Vztah k rodu)
  const legend = page.getByTestId('world-map-legend');
  for (const relation of ['own', 'vassal', 'lord', 'enemy', 'player', 'npc']) {
    await expect(legend.locator(`[data-relation="${relation}"] img`)).toBeVisible();
  }
  await expect(legend).not.toContainText(/\S/); // jen ikony, slova v popisku
  // řeky nesou jména (world-skeleton.md – Jména řek)
  expect(await page.getByTestId('world-map-river-name').count()).toBeGreaterThan(0);
  // reliéf – výšková barva a stínování jedním obrázkem pod ostatními vrstvami, zapnutý od začátku
  await expect(page.getByTestId('world-map-layer-relief')).toBeChecked();
  const relief = page.getByTestId('world-map').locator(':scope > image[data-layer="relief"]');
  await expect(relief).toHaveCount(1);
  expect(await relief.getAttribute('href')).toMatch(/^data:image\/png;base64,/);
  await expect(page.getByTestId('world-map').locator(':scope > *').first()).toHaveAttribute(
    'data-layer',
    'relief',
  );
  // hranice po horách (world-skeleton.md): obrys kotliny místo kruhu, pás hor a průlomy řek
  await expect(page.getByTestId('world-map-border')).toHaveCount(1);
  await expect(page.locator('[data-layer="border"] circle')).toHaveCount(0);
  expect(await page.locator('[data-layer="mountains"] rect').count()).toBeGreaterThan(100);
  const outlets = page.getByTestId('world-map-outlet');
  expect(await outlets.count()).toBeGreaterThanOrEqual(1);
  await expect(outlets.first().locator('title')).toHaveText(/^Průlom – řeka \p{Lu}/u);
  // snímek celé mapy (výchozí výřez = celý svět i s horami), ne jen horní části okna
  if (SNAPSHOT_DIR) {
    await page.getByTestId('world-map').screenshot({ path: `${SNAPSHOT_DIR}/mapa-sveta.png` });
  }
  await page.getByTestId('world-map-layer-relief').uncheck();
  await expect(relief).toHaveCount(0);
});

test('přepadení karavany: kronika se směrem a ikona na mapě světa', async ({ page }) => {
  const { email, seat: s } = await newPlayer(page, 'prepad');
  await found(page, villageSpots(s.landscape).dwelling);
  const villageId = await villageIdOf(s.settlementId);
  const [row] = await query<{ x: number | null; y: number | null; local: number | null }>(
    'SELECT grid_x AS x, grid_y AS y, local_x AS local FROM settlement WHERE id = $1',
    [s.settlementId],
  );
  // poloha vsi ve světě jako v pohledu (sídlo bez mřížky je střed světa)
  expect(row?.local ?? null).toBeNull();
  const home = { x: row?.x ?? 0, y: row?.y ?? 0 };
  const cell = { x: home.x - 3, y: home.y };
  // kupci přinesli zprávu o přepadení 3 mapy na západ (stav vsi jako po příjmu zprávy)
  await changeVillageStateById(villageId, (state) => {
    const fact = { kind: 'raid' as const, cell, day: Math.max(0, state.lastDay - 10) };
    return {
      ...state,
      tidings: [...(state.tidings ?? []), { fact, since: state.lastDay }],
      chronicle: [
        ...state.chronicle,
        { day: state.lastDay, kind: 'tiding', fact, source: 'merchants' },
      ],
    };
  });

  await openBook(page, 'chronicle');
  await expect(
    page
      .getByTestId('chronicle-entry')
      .filter({ hasText: 'Kupci vyprávějí o přepadení karavany – 3 mapy na západ.' }),
  ).toHaveCount(1, { timeout: 60_000 });
  await page.keyboard.press('Escape');

  await query('UPDATE "user" SET dev_mode = true WHERE email = $1', [email]);
  await page.goto('/game/world-map');
  await expect(page.getByTestId('world-map')).toBeVisible({ timeout: 120_000 });
  // čtverce herních map jsou zapnuté od začátku
  await expect(page.locator('[data-layer="grid"]')).toHaveCount(1);
  // kolečko přiblíží (menší výřez), tažení posune
  const viewBox = async (): Promise<number[]> =>
    ((await page.getByTestId('world-map').getAttribute('viewBox')) ?? '').split(' ').map(Number);
  const [, , size0] = await viewBox();
  const mapBox = (await page.getByTestId('world-map-box').boundingBox())!;
  // bod v horní části mapy – mapa (1100 px) je vyšší než okno a střed leží pod spodním okrajem,
  // kam se kolečko ani tažení nedoručí
  const at = { x: mapBox.x + mapBox.width / 2, y: mapBox.y + 150 };
  await page.mouse.move(at.x, at.y);
  // kolečko v pollu – posluchač přibude až po hydrataci, SVG je vidět dřív
  await expect
    .poll(async () => {
      await page.mouse.wheel(0, -300);
      return (await viewBox())[2];
    })
    .toBeLessThan(size0!);
  const [x1] = await viewBox();
  await page.mouse.down();
  await page.mouse.move(at.x + 100, at.y);
  await page.mouse.up();
  await expect.poll(async () => (await viewBox())[0]).toBeLessThan(x1!);
  // zpět na celý svět, ať je ikona přepadení v záběru
  await page.reload();
  await expect(page.getByTestId('world-map')).toBeVisible({ timeout: 120_000 });
  const raid = page.getByTestId('world-map-raid');
  await expect(raid).toHaveCount(1);
  await expect(raid).toHaveAttribute('data-cell', `${cell.x},${cell.y}`);
  await raid.hover();
  await expect(raid.getByRole('tooltip')).toBeVisible();
  await expect(raid.getByRole('tooltip')).toHaveText(/^Přepadení karavany – \d+\. \S+ \d+$/);
  if (SNAPSHOT_DIR) {
    const box = (await raid.boundingBox())!;
    await page.screenshot({
      path: `${SNAPSHOT_DIR}/mapa-prepadeni.png`,
      clip: { x: Math.max(0, box.x - 90), y: Math.max(0, box.y - 60), width: 220, height: 110 },
    });
  }
  // vrstva jde vypnout
  await page.getByTestId('world-map-layer-raids').uncheck();
  await expect(raid).toHaveCount(0);
});

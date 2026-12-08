import { test, expect } from '@playwright/test';
import {
  dateOfDayIndex,
  dayIndexOf,
  placementVillageOf,
  tileCenterWorld,
  tileOfWorldPoint,
  vineyardPartsFromCells,
  type Landscape,
  type PlacementVillage,
  type Position,
  type TileCell,
} from '@bohemia/game';
import {
  block,
  changeVillageState,
  confirmPlacement,
  found,
  newPlayer,
  pollVillage,
  query,
  readyScene,
  villageSpots,
  villageState,
  withDiscoveryHeard,
  withoutDiscovery,
} from './village-helpers';

// Vinice a víno (wine.md; plán 2026-12-03-wine – Úloha 17): dokud ves novinku `vineyard` nezná,
// vinice v mřížce staveb chybí úplně; po poznání ji jde klávesou 7 vymalovat ze dvou čtverců –
// jeden na svahu ke slunci (zeleně, dvojnásobná úroda), druhý jinde (žlutě); panel čtverce svah ke
// slunci ukáže; po skoku v čase přes vinobraní kronika zapíše úrodu a lišta ukáže víno. Barvu náhledu
// (canvas) test nečte – čtverce vybírá stejnou funkcí jako náhled (`vineyardPartsFromCells`,
// `sunCells`) a ověřuje, že je server uložil se stejným svahem ke slunci.

/** Dva sousední čtverce u zemnice: první ke slunci, druhý jinde (obojí smí vinice). */
function sunAndPlain(
  l: Landscape,
  village: PlacementVillage,
  dwelling: Position,
): { sun: TileCell; plain: TileCell } {
  const tile = tileOfWorldPoint(l, dwelling.x, dwelling.z);
  if (!tile) throw new Error('Zemnice leží mimo krajinu.');
  for (let r = 2; r <= 30; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const cells = block(tile.x + dx, tile.y + dy, 2, 1);
        const preview = vineyardPartsFromCells(l, village, cells, [dwelling]);
        if (!preview.check.ok || preview.sunCells.length !== 1) continue;
        const sunCell = preview.sunCells[0]!;
        const plain = cells.find((c) => c.x !== sunCell.x || c.y !== sunCell.y)!;
        return { sun: sunCell, plain };
      }
    }
  }
  throw new Error('U zemnice nejsou vedle sebe čtverce ke slunci a jinde pro vinici.');
}

test('vinice – před poznáním v nabídce chybí, pak klávesa 7, svah ke slunci a víno po vinobraní', async ({
  page,
}) => {
  test.setTimeout(420_000);
  const { email, seat: s } = await newPlayer(page, 'vinice');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  const grid = page.getByTestId('build-grid');

  // posun času hráče (player_time_offset jako šipky vývojového režimu); ves se posune s ním
  const shiftTo = async (year: number, month: number, day: number): Promise<void> => {
    const state = await villageState(s.settlementId);
    const shift = dayIndexOf({ year, month, day }) - state.lastDay;
    await query(
      `INSERT INTO player_time_offset (player_id, offset_days)
         SELECT id, $2 FROM "user" WHERE email = $1
       ON CONFLICT (player_id) DO UPDATE SET offset_days = $2, updated_at = now()`,
      [email, shift + (await offsetOf(email))],
    );
    await changeVillageState(s.settlementId, (st) => ({
      ...st,
      lastDay: st.lastDay + shift,
      people: st.people.map((p) => ({ ...p, bornDay: p.bornDay + shift })),
    }));
    await page.reload();
    await expect(readyScene(page)).toBeVisible({ timeout: 120_000 });
  };

  // jaro příštího roku – vinobraní pak proběhne v témže roce
  const year = dateOfDayIndex((await villageState(s.settlementId)).lastDay).year + 1;
  // ves o vinici zprávu nemá (cizina ji v roce založení znát může – news.md – Objevy z ciziny)
  await changeVillageState(s.settlementId, (st) => withoutDiscovery(st, 'vineyard'));

  // bez zprávy: vinice v mřížce staveb není (ani zašedlá)
  await shiftTo(year, 4, 15);
  await expect(grid.getByRole('button', { name: 'Obydlí', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(grid.getByRole('button', { name: 'Vinice' })).toHaveCount(0);

  // zprávu o vinici přinesli lidé: vinice v nabídce, klávesa 7 ji vybere
  await changeVillageState(s.settlementId, (st) => withDiscoveryHeard(st, 'vineyard'));
  await pollVillage(page);
  await expect(grid.getByRole('button', { name: 'Vinice' })).toBeEnabled({ timeout: 60_000 });
  await page.keyboard.press('Digit7');
  await expect(grid.getByRole('button', { name: 'Vinice' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // dva čtverce: ke slunci a jinde – server je uloží s vlastním svahem ke slunci
  const state = await villageState(s.settlementId);
  const village = placementVillageOf(state, state.lastDay);
  const { sun, plain } = sunAndPlain(s.landscape, village, spots.dwelling);
  await confirmPlacement(page, { kind: 'squares', cells: [sun, plain] });
  await expect
    .poll(async () => (await villageState(s.settlementId)).vineyards?.length ?? 0, {
      timeout: 60_000,
    })
    .toBe(1);
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);
  const placed = (await villageState(s.settlementId)).vineyards![0]!;
  const sunny = (c: TileCell): boolean | undefined =>
    placed.squares.find((q) => q.cell.x === c.x && q.cell.y === c.y)?.sunny;
  expect(sunny(sun)).toBe(true);
  expect(sunny(plain)).toBeUndefined();

  // panel čtverce: svah ke slunci jen u prvního
  await page.keyboard.press('r');
  const panel = page.getByTestId('selection-panel');
  const select = async (cell: TileCell): Promise<void> => {
    const center = tileCenterWorld(s.landscape, cell.x, cell.y);
    // vinice bývá mimo výchozí záběr – kamera nad čtverec, pak bod na obrazovce
    await page.evaluate((p) => window.__bohemiaE2E!.moveCameraTo!(p.x, p.z), center);
    await expect
      .poll(() => page.evaluate((p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z), center), {
        timeout: 20_000,
      })
      .not.toBeNull();
    const point = await page.evaluate(
      (p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z),
      center,
    );
    await page.mouse.move(point!.x - 3, point!.y);
    await page.mouse.click(point!.x, point!.y);
    await expect(panel).toHaveAttribute('data-kind', 'vineyard-square', { timeout: 20_000 });
  };
  await select(sun);
  await expect(panel.getByTestId('selection-sunny')).toBeVisible();
  await select(plain);
  await expect(panel.getByTestId('selection-sunny')).toHaveCount(0);

  // vinice vysazená před 6 lety a skok v čase přes vinobraní (1. 9. – 31. 10.): víno v zásobách
  await changeVillageState(s.settlementId, (st) => ({
    ...st,
    constructions: st.constructions.filter((c) => c.kind !== 'vineyard'),
    vineyards: (st.vineyards ?? []).map((v) => ({
      ...v,
      squares: v.squares.map((q) => {
        const planted = { ...q };
        delete planted.obstacles;
        delete planted.trees;
        return {
          ...planted,
          plantedDay: st.lastDay - Math.ceil(6 * 365.25),
          plantingDone: q.plantingCost,
        };
      }),
    })),
  }));
  expect((await villageState(s.settlementId)).wineL ?? 0).toBe(0);
  await query(
    `UPDATE player_time_offset SET offset_days = offset_days + $2
       WHERE player_id = (SELECT id FROM "user" WHERE email = $1)`,
    [email, dayIndexOf({ year, month: 11, day: 1 }) - (await villageState(s.settlementId)).lastDay],
  );
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 120_000 });
  await pollVillage(page);
  const end = dayIndexOf({ year, month: 11, day: 1 });
  await expect
    .poll(async () => (await villageState(s.settlementId)).lastDay, { timeout: 180_000 })
    .toBeGreaterThanOrEqual(end);
  // vinobraní skončilo: kronika ho zapsala a víno (lidé ho hned pijí – 6letá vinice dá desítky
  // litrů) je v liště vsi s ikonou vína
  const after = await villageState(s.settlementId);
  const vintage = (after.chronicle ?? []).filter((e) => e.kind === 'vintage');
  expect(vintage.length).toBe(1);
  expect(vintage[0]).toMatchObject({ kind: 'vintage', wineL: expect.any(Number) });
  expect((vintage[0] as { wineL: number }).wineL).toBeGreaterThan(0);
  await expect(page.getByTestId('village-wine')).toBeVisible({ timeout: 60_000 });
});

/** Dnešní posun času hráče (dny) – 0, když ho nemá. */
async function offsetOf(email: string): Promise<number> {
  const rows = await query<{ offset_days: number }>(
    `SELECT offset_days FROM player_time_offset
      WHERE player_id = (SELECT id FROM "user" WHERE email = $1)`,
    [email],
  );
  return rows[0]?.offset_days ?? 0;
}

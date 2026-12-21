import { test, expect, type Locator } from '@playwright/test';
import {
  dateOfDayIndex,
  dayIndexOf,
  cemeteryPartsFromCells,
  clearingFellCost,
  fellDueTrees,
  foundField,
  fieldPartsFromCells,
  generateLandscapeAttempt,
  hasOutcrop,
  obstaclesOf,
  orchardPartsFromCells,
  penSquaresFromCells,
  placementVillageOf,
  skeletonSlice,
  suggestVillageName,
  surfaceAt,
  tileCenterWorld,
  tileOfWorldPoint,
  type Landscape,
  type LayerVersions,
  type PlacementVillage,
  type Position,
  type Road,
  type SkeletonSlice,
  type TileCell,
  startDemolition,
  type VillageState,
  WORLD,
} from '@bohemia/game';
import { worldSeed } from '@bohemia/server';
import { huntOfSettlement } from './journey-helpers';
import { openBook, openDevTime, openGameMenu, useUniqueClientIp } from './helpers';
import {
  block,
  changeVillageState,
  changeVillageStateById,
  confirmManor,
  confirmPlacement,
  craftVariant,
  dwellingVariant,
  sacredVariant,
  found,
  freeHomes,
  newPlayer,
  pollVillage,
  query,
  readyScene,
  seat,
  selectAllDwellings,
  shiftPlayerTo,
  twoHouseholds,
  villageSpots,
  villageOnNextMap,
  villageOf,
  villageState,
  villageStateById,
  withBuiltFirstDwelling,
  writeVillageState,
  writeVillageStateById,
} from './village-helpers';

// Ves projde celou cestou hráče (rozhraní jako v 0 A.D., server actions, scéna) – jen kliknutí
// do 3D scény při umisťování nahrazuje testovací háček `window.__bohemiaE2E.confirmPlacement`
// (lib/e2e-hooks.ts, jen v buildu s NEXT_PUBLIC_E2E_HOOKS=1). Krajina nového hráče je náhodná
// a bezhlavý prohlížeč kreslí softwarově – volná místa pro stavby proto test spočítá předem ze
// seedu krajiny v databázi stejnými pravidly, jaká používá hra.

test.beforeEach(async ({ context, page }) => {
  await useUniqueClientIp(context);
  // Bez modelů stromů naběhne softwarově kreslená scéna rychleji (viz landscape.spec.ts).
  await page.route('**/models/**', (route) => route.abort());
});

test.describe.configure({ timeout: 120_000 });

/** Nejbližší čtverec ke zemnici, kam smí hřbitov (blízkost obydlí jen varuje). */
function cemeterySpot(l: Landscape, dwelling: Position): TileCell {
  const tile = tileOfWorldPoint(l, dwelling.x, dwelling.z);
  if (!tile) throw new Error('Zemnice leží mimo krajinu.');
  const village: PlacementVillage = {
    dwellings: [{ type: 'zemnice', position: dwelling }],
    constructions: [],
    parts: [],
  };
  for (let r = 2; r <= 8; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const cell = { x: tile.x + dx, y: tile.y + dy };
        if (cemeteryPartsFromCells(l, village, [cell], [dwelling]).check.ok) return cell;
      }
    }
  }
  throw new Error('U zemnice není místo pro hřbitov.');
}

/** Nejbližší dva čtverce ke zemnici (vedle sebe), kam smí sad – staví se jako pole. */
function orchardSpot(l: Landscape, dwelling: Position): TileCell[] {
  const tile = tileOfWorldPoint(l, dwelling.x, dwelling.z);
  if (!tile) throw new Error('Zemnice leží mimo krajinu.');
  const village: PlacementVillage = {
    dwellings: [{ type: 'zemnice', position: dwelling }],
    constructions: [],
    parts: [],
  };
  for (let r = 2; r <= 8; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const cells = block(tile.x + dx, tile.y + dy, 2, 1);
        if (orchardPartsFromCells(l, village, cells, [dwelling]).check.ok) return cells;
      }
    }
  }
  throw new Error('U zemnice není místo pro sad.');
}

/**
 * Pole 3 × 2 čtverce co nejblíž zemnici aspoň s jedním čtvercem v lese, na kterém stojí stromy –
 * `forest` je ten čtverec.
 */
function forestFieldSpot(
  l: Landscape,
  state: VillageState,
  dwelling: Position,
): { forest: TileCell; parts: ReturnType<typeof fieldPartsFromCells>['parts'] } {
  const tile = tileOfWorldPoint(l, dwelling.x, dwelling.z);
  if (!tile) throw new Error('Zemnice leží mimo krajinu.');
  const village = placementVillageOf(state, state.lastDay);
  for (let r = 2; r <= 20; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const cells = block(tile.x + dx, tile.y + dy, 3, 2);
        if (!cells.some((c) => surfaceAt(l, c.x, c.y) === 'forest')) continue;
        const preview = fieldPartsFromCells(l, village, cells, [dwelling]);
        const forest = preview.parts.find((part) => (part.standing?.length ?? 0) > 0)?.cell;
        if (forest && preview.blockedCells.length === 0 && preview.parts.length === cells.length) {
          return { forest, parts: preview.parts };
        }
      }
    }
  }
  throw new Error('U zemnice není les pro pole.');
}

test('nový hráč založí ves umístěním zemnice, přejmenuje ji a vybere zemnici', async ({ page }) => {
  const { seat: s } = await newPlayer(page, 'ves');
  const grid = page.getByTestId('build-grid');
  // Bez průvodce: dokud ves není, nabídka má jen zemnici a žádný popis kroků.
  await expect(grid.getByRole('button')).toHaveCount(1);
  await expect(page.getByText(/Založ ves|Vyznač první pole/)).toHaveCount(0);
  const spots = villageSpots(s.landscape);

  await found(page, spots.dwelling);
  const name = page.getByTestId('village-name');
  await expect(name).toHaveText(suggestVillageName(s.seed));
  // 11 tlačítek (šest řemesel včetně dvou dílen zlata je jedno – Řemesla, Martin 10. 12. 2026;
  // modla a svatyně jsou jedno – Posvátná místa; Molo –
  // boats.md, bez řeky zašedlé; mincovna, dřevěný i kamenný most se neukazují vůbec, dokud je ves
  // nezná, a rozcestník Mosty je, až ho ves zná – Martin 5. 12. 2026): nový rod ještě není pokřtěný, takže oba kostely okruhu huti
  // v nabídce vůbec nejsou (Martin 14. 11. 2026 – kostel až po křtu rodu) a vinice chybí, dokud ji
  // ves nezná (wine.md)
  await expect(grid.getByRole('button')).toHaveCount(11);
  // Obydlí ani dílny lidi k osídlení nechtějí (demolition.md) – stavba stojí jen dřevo a stromy
  // krajina má. Hřbitov, sad, modla, svatyně ani ohrada lidi nechtějí taky. Lom je v nabídce
  // vždy (fortifications.md – Kámen; bez dřeva předem) – jde jen u skal, a když krajina skalní
  // výchoz nemá, je zašedlý (Lom jako plocha u skal); kam přesně, řekne kurzor.
  // obydlí jsou jedno políčko – rozcestník druhů; vypletený dům a srub v něm nejsou, dokud je ves
  // nezná – svět e2e začíná v roce 500, novinky vzniknou nejdřív kolem roku 450 + 300 let
  // (discoveries.md; Martin 5. 12. 2026)
  await expect(await dwellingVariant(page, 'Zemnice')).toBeEnabled();
  await expect(await dwellingVariant(page, 'Polozemnice')).toBeEnabled();
  await expect(await dwellingVariant(page, 'Vypletený dům')).toHaveCount(0);
  await expect(await dwellingVariant(page, 'Srub')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(grid).not.toHaveAttribute('data-group', /.+/);
  // řemeslné dílny jsou jedno políčko – rozcestník Řemesla (Martin 10. 12. 2026)
  for (const craft of ['Hrnčíř', 'Kovář', 'Uhlíř', 'Tesař']) {
    await expect(await craftVariant(page, craft)).toBeEnabled();
  }
  await page.keyboard.press('Escape');
  await expect(grid).not.toHaveAttribute('data-group', /.+/);
  await expect(grid.getByRole('button', { name: 'Hřbitov' })).toBeEnabled();
  await expect(grid.getByRole('button', { name: 'Sad' })).toBeEnabled();
  // modla a svatyně jsou jedno políčko – rozcestník posvátných míst (kostely až po křtu rodu)
  await expect(await sacredVariant(page, 'Modla')).toBeEnabled();
  await expect(await sacredVariant(page, 'Svatyně')).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(grid).not.toHaveAttribute('data-group', /.+/);
  await expect(grid.getByRole('button', { name: 'Ohrada' })).toBeEnabled();
  const quarryButton = grid.getByRole('button', { name: 'Lom' });
  if (hasOutcrop(obstaclesOf(s.landscape))) await expect(quarryButton).toBeEnabled();
  else await expect(quarryButton).toBeDisabled();
  // kostely nepokřtěný rod v nabídce nemá vůbec – ani zašedlé (kostel až po křtu rodu)
  await sacredVariant(page, 'Modla');
  await expect(grid.getByRole('button', { name: 'Kostel s pravoúhlým kněžištěm' })).toHaveCount(0);
  await expect(grid.getByRole('button', { name: 'Trojlodní bazilika' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  // štěstí obyvatel v horní liště (happiness.md) – výchozí kolem 50
  await expect(page.getByTestId('village-happiness')).toHaveText(/^\d+$/);
  // klik rozpis – co štěstí přidává a ubírá, cíl a dnešní štěstí (happiness.md – Co hráč vidí)
  const happinessToggle = page.getByTestId('village-happiness-toggle');
  await happinessToggle.click();
  await expect(page.getByTestId('village-happiness-base')).toHaveText('50');
  await expect(page.getByTestId('village-happiness-target')).toHaveText(/^= \d+$/);
  await expect(page.getByTestId('village-happiness-today')).toHaveText(/^\d+( [▲▼])?$/);
  await happinessToggle.click();
  await expect(page.getByTestId('village-happiness-panel')).toHaveCount(0);
  // nasycení v procentech vedle mističky, klik rozpis po složkách stravy (diet.md – Co hráč vidí)
  await expect(page.getByTestId('village-satiation-value')).toHaveText(/^\d+ %$/);
  const satiationToggle = page.getByTestId('village-satiation-value-toggle');
  await satiationToggle.click();
  await expect(page.getByTestId('village-satiation-value-grain')).toHaveText(/^\d+ %$/);
  await satiationToggle.click();
  await expect(page.getByTestId('village-satiation-value-panel')).toHaveCount(0);
  expect((await villageState(s.settlementId)).fields).toEqual([]);

  // Jméno se přepíše přímo v horní liště (tužka vedle jména – klik na jméno přepíná vsi).
  await page.getByRole('button', { name: 'Přejmenovat ves' }).click();
  await page.getByRole('textbox', { name: 'Jméno vsi' }).fill('Testovice');
  await page.keyboard.press('Enter');
  await expect(name).toHaveText('Testovice');

  // Zemnici si osadníci teprve staví – v uložené vsi je to stavba, obydlí zatím žádné.
  const founded = await villageState(s.settlementId);
  expect(founded.dwellings).toEqual([]);
  expect(founded.constructions).toEqual([
    expect.objectContaining({
      kind: 'dwelling',
      dwellingType: 'zemnice',
      position: spots.dwelling,
    }),
  ]);

  // R vrátí pohled na ves, kliknutí na zemnici ji vybere – panel ukáže průběh stavby.
  await page.keyboard.press('r');
  const point = await page.evaluate(
    (p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z),
    spots.dwelling,
  );
  expect(point).not.toBeNull();
  const clickZemnice = async (): Promise<void> => {
    await page.mouse.move(point!.x - 3, point!.y);
    await page.mouse.click(point!.x, point!.y);
  };
  await clickZemnice();
  const panel = page.getByTestId('selection-panel');
  await expect(panel).toHaveAttribute('data-kind', 'site');
  const progress = Number(
    await panel.getByTestId('selection-progress').getAttribute('aria-valuenow'),
  );
  expect(progress).toBeLessThan(100);
  // Pravé tlačítko výběr zruší (jako v 0 A.D.).
  await page.mouse.click(point!.x, point!.y, { button: 'right' });
  await expect(panel).toHaveCount(0);

  // Dostavěná zemnice (i ves uložená dřív se zemnicí od založení): osadníci v ní bydlí. Vybrané
  // staveniště (id stavby) po dostavění přejde na hotovou zemnici (id obydlí) – jako v 0 A.D.
  // výběr ze základů na budovu (web-ui.md – Výběr); klik po vteřině, dva rychlé by byly dvojklik.
  await page.waitForTimeout(1_000);
  await clickZemnice();
  await expect(panel).toHaveAttribute('data-kind', 'site');
  await writeVillageState(s.settlementId, withBuiltFirstDwelling(founded));
  await pollVillage(page);
  await expect(panel).toHaveAttribute('data-kind', 'dwelling', { timeout: 20_000 });
  // ves zakládá vojvoda s hlavní a třemi vedlejšími manželkami a čtyřmi syny (lord.md –
  // Zakladatelé) – 9 lidí v zemnici o 6 místech, dvorec je přeplněný
  await expect(panel.getByTestId('selection-occupants')).toHaveText('9/6');
  // zemnice zakladatelů je dvorec – obyvatelé jako rodina; dovednosti jen v panelu osoby (lord.md)
  await expect(panel.getByTestId('selection-residents').getByRole('listitem')).toHaveCount(9);
  await expect(
    panel.getByTestId('selection-residents').locator('[data-testid^="manor-arms-"]'),
  ).toHaveCount(0);
  // klik na portrét vojvody vybere osobu a otevře panel osoby
  await panel
    .getByTestId('selection-residents')
    .getByRole('button', { name: /Vojvoda/ })
    .first()
    .click();
  await expect(panel).toHaveAttribute('data-kind', 'person');

  // Ves je uložená na serveru – po novém načtení stránky je tu dál i s novým jménem.
  await page.reload();
  await expect(page.getByTestId('village-name')).toHaveText('Testovice', { timeout: 30_000 });
});

test('jména rodu – vojvoda před první zemnicí, syn bez jména čeká upozorněním', async ({
  page,
}) => {
  const { seat: s } = await newPlayer(page, 'jmena');
  const spots = villageSpots(s.landscape);
  // Bez vsi se nejdřív pojmenuje vojvoda – zemnice počká (lord.md – Kde se jméno zadává).
  const panel = page.getByTestId('line-name-panel');
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await expect(panel).toHaveAttribute('data-lord', 'true');
  await expect(
    page.getByTestId('build-grid').getByRole('button', { name: 'Dvorec vojvody' }),
  ).toBeDisabled();
  const input = panel.getByTestId('line-name-input');
  const confirm = panel.getByTestId('line-name-confirm');
  // Jen písmena – důvod u kurzoru (popisek fajfky), fajfka zašedlá.
  await input.fill('Bořivoj1');
  await expect(confirm).toBeDisabled();
  await confirm.hover({ force: true });
  await expect(
    panel.getByRole('tooltip').filter({ hasText: 'Jen písmena.' }).first(),
  ).toBeVisible();
  // Kostka navrhne jméno ze seznamu rodu.
  await panel.getByTestId('line-name-dice').click();
  await expect(input).toHaveValue(/^\p{L}+$/u);
  await expect(confirm).toBeEnabled();
  await page.screenshot({ path: test.info().outputPath('line-name-panel.png'), scale: 'css' });
  await input.fill('Mrdomír');
  await input.press('Enter');
  await expect(panel).toHaveCount(0);

  await found(page, spots.dwelling, null);
  const founded = await villageState(s.settlementId);
  const lordId = founded.dynasty!.lordId!;
  expect(founded.people.find((p) => p.id === lordId)?.name).toBe('Mrdomír');
  // Jméno v panelu vojvody – první řádek nad rolí, popisek portrétu „Mrdomír – Vojvoda“.
  await page.evaluate((id) => window.__bohemiaE2E!.selectPerson!(id), lordId);
  const selection = page.getByTestId('selection-panel');
  await expect(selection.getByTestId('selection-person-name')).toHaveText('Mrdomír');
  await expect(selection).toContainText('Mrdomír – Vojvoda');

  // Syn vojvody bez jména (narodil se hlavní manželce) – trvalé upozornění, klik otevře panel.
  const lord = founded.people.find((p) => p.id === lordId)!;
  const sonId = Math.max(...founded.people.map((p) => p.id)) + 1;
  const son: VillageState['people'][number] = {
    ...lord,
    id: sonId,
    bornDay: founded.lastDay - 8 * 365,
    fatherId: lordId,
    motherId: lord.spouseId!,
    mainWifeSon: true,
  };
  delete son.name;
  delete son.spouseId;
  delete son.arms;
  founded.people.push(son);
  await writeVillageState(s.settlementId, founded);
  await pollVillage(page);
  const notice = page.getByTestId('pinned-notice');
  await expect(notice).toHaveText('Syn vojvody čeká na jméno', { timeout: 20_000 });
  // stav k reakci je i v záložce Upozornění knihy a číslo u knihy ho počítá (absence.md –
  // Upozornění jen to, na co je potřeba reagovat); klik zavře knihu a otevře panel jména
  await expect(page.getByTestId('notices-unread')).toBeVisible();
  await openBook(page, 'notices');
  const action = page.getByTestId('notice-action').filter({ hasText: 'Syn vojvody čeká na jméno' });
  await expect(action).toHaveAttribute('data-kind', 'line-name');
  await action.getByTestId('notice-action-open').click();
  await expect(page.getByTestId('book-panel')).toHaveCount(0);
  await expect(panel).toHaveAttribute('data-lord', 'false');
  await input.fill('Ctibor');
  await input.press('Enter');
  await expect(panel).toHaveCount(0);
  await expect(notice).toHaveCount(0, { timeout: 20_000 });
  const named = await villageState(s.settlementId);
  expect(named.people.find((p) => p.id === sonId)?.name).toBe('Ctibor');
  expect(named.chronicle.at(-1)).toMatchObject({ kind: 'line-named', name: 'Ctibor', who: 'son' });
  await page.evaluate((id) => window.__bohemiaE2E!.selectPerson!(id), sonId);
  await expect(selection.getByTestId('selection-person-name')).toHaveText('Ctibor');
  await expect(selection).toContainText('Ctibor – Syn vojvody');
});

test('psaní jména vojvody nespouští zkratky hry a mimo pole nejde založit ves', async ({
  page,
}) => {
  await newPlayer(page, 'psani');
  const panel = page.getByTestId('line-name-panel');
  await expect(panel).toBeVisible({ timeout: 30_000 });
  const input = panel.getByTestId('line-name-input');
  const zemnice = page.getByTestId('build-grid').getByRole('button', { name: 'Dvorec vojvody' });
  // Písmeno zkratky (Z = dvorec při zakládání vsi), mezera, šipky i Ctrl + A zůstanou v poli.
  await input.fill('');
  await input.press('KeyZ');
  await input.press('Space');
  await input.press('KeyB');
  await input.press('ArrowLeft');
  await input.press('ArrowRight');
  await input.press('Control+A');
  await input.press('End');
  await expect(input).toHaveValue('z b');
  await expect(zemnice).toHaveAttribute('aria-pressed', 'false');
  // Zkratka stavby po kliku mimo pole nezačne umisťovat dvorec, dokud vojvoda nemá jméno.
  await page.mouse.click(10, 300);
  await page.keyboard.press('z');
  await expect(zemnice).toHaveAttribute('aria-pressed', 'false');
  await expect(panel).toBeVisible();
});

test('obydlí jde stavět i bez lidí k osídlení – pole kdykoli', async ({ page }) => {
  const { seat: s } = await newPlayer(page, 'stavby');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  const grid = page.getByTestId('build-grid');
  const polozemnice = await dwellingVariant(page, 'Polozemnice');

  // Lidé k osídlení nejsou, ale obydlí je dostupné (cena předem je jen dřevo, demolition.md);
  // v popisku nejsou lidé k osídlení vůbec.
  await expect(polozemnice).toBeEnabled();
  await expect(await dwellingVariant(page, 'Zemnice')).toBeEnabled();
  await polozemnice.hover();
  await expect(
    grid
      .getByRole('listitem')
      .filter({ has: page.getByRole('button', { name: 'Polozemnice' }) })
      .locator('[data-resource="settlers"]'),
  ).toHaveCount(0);
  await page.mouse.move(10, 300);
  await page.keyboard.press('Escape');

  // Pole klávesovou zkratkou C, kdykoli po založení.
  await page.keyboard.press('c');
  await expect(grid.getByRole('button', { name: 'Pole' })).toHaveAttribute('aria-pressed', 'true');
  await confirmPlacement(page, { kind: 'squares', cells: spots.cells });
  await expect.poll(async () => (await villageState(s.settlementId)).fields.length).toBe(1);

  // Zemnice dostavěná (R pak vrací pohled na první obydlí, ne na místo vsi); zakladatelé zůstanou
  // děti, takže nikdo k osídlení nevznikne.
  const full = withBuiltFirstDwelling(await villageState(s.settlementId));
  await writeVillageState(s.settlementId, full);
  await pollVillage(page);
  // Pohled vsi už vidí dostavěné obydlí – R teprve pak vrací pohled na něj.
  await expect(await dwellingVariant(page, 'Polozemnice')).toBeEnabled({ timeout: 20_000 });
  await page.keyboard.press('Escape');

  // Klik na čtverec pole vybere jen díl, dvojklik celé pole (fields.md – Co hráč vidí); čtverec
  // nejdál od zemnice, ať klik nezachytí střecha.
  // Myš u okraje obrazovky posouvá kameru (okrajové rolování) – po klávese X zůstala vlevo.
  await page.mouse.move(640, 360);
  await page.keyboard.press('r');
  const fieldCenter = spots.cells
    .map((cell) => tileCenterWorld(s.landscape, cell.x, cell.y))
    .sort(
      (a, b) =>
        Math.hypot(b.x - spots.dwelling.x, b.z - spots.dwelling.z) -
        Math.hypot(a.x - spots.dwelling.x, a.z - spots.dwelling.z),
    )[0]!;
  // Kamera po R plynule přejíždí na ves – počkat, až se bod na obrazovce ustálí.
  let lastPoint = '';
  await expect
    .poll(
      async () => {
        const now = JSON.stringify(
          await page.evaluate((p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z), fieldCenter),
        );
        const settled = now !== 'null' && now === lastPoint;
        lastPoint = now;
        return settled;
      },
      { timeout: 10_000 },
    )
    .toBe(true);
  const fieldPoint = JSON.parse(lastPoint) as { x: number; y: number };
  const panel = page.getByTestId('selection-panel');
  await page.mouse.move(fieldPoint.x - 3, fieldPoint.y);
  await page.mouse.click(fieldPoint.x, fieldPoint.y);
  await expect(panel).toHaveAttribute('data-kind', 'field-part');
  await expect(panel.getByTestId('selection-area')).toHaveText(/ m²$/);
  await expect(panel.getByTestId('selection-progress')).toBeVisible();
  await page.mouse.dblclick(fieldPoint.x, fieldPoint.y);
  await expect(panel).toHaveAttribute('data-kind', 'field');
  await expect(panel.getByTestId('selection-area')).toHaveText(/ ha$/);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);

  await (await dwellingVariant(page, 'Polozemnice')).click();
  await expect(grid.getByRole('button', { name: 'Obydlí', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await confirmPlacement(page, {
    kind: 'dwelling',
    type: 'polozemnice',
    position: spots.second.position,
    plot: spots.second.plot,
  });
  await expect
    .poll(async () => {
      const state = await villageState(s.settlementId);
      return state.constructions.filter((c) => c.kind === 'dwelling').map((c) => c.dwellingType);
    })
    .toEqual(['polozemnice']);
  // Lidí k osídlení je dál nula, a přesto obydlí nezašedne – prázdné se dostaví a počká.
  await expect(await dwellingVariant(page, 'Polozemnice')).toBeEnabled();
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);
});

test('upozornění vsi se ukáže krátkým řádkem nahoře a samo zmizí', async ({ page }) => {
  const { seat: s } = await newPlayer(page, 'upozorneni');
  await found(page, villageSpots(s.landscape).dwelling);
  // Hlad nastavený přímo v uložené vsi – další dotaz na ves ho ohlásí. „Ves hladoví“ je stupeň
  // s příděl pod 90 % (population.md – Co hráč vidí); samotný příznak `hungry` je jen šetření.
  await changeVillageState(s.settlementId, (v) => ({ ...v, hungry: true, ration: 0.5 }));
  await pollVillage(page);
  const notice = page.locator('[data-testid="village-notice"][data-kind="hungry"]');
  await expect(notice).toHaveText('Ves hladoví', { timeout: 20_000 });
  await expect(notice).toHaveCount(0, { timeout: 15_000 });
});

test('hráč založí hřbitov po čtvercích a vybere ho – panel ukáže hroby', async ({ page }) => {
  const { seat: s } = await newPlayer(page, 'hrbitov');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  const grid = page.getByTestId('build-grid');
  const cell = cemeterySpot(s.landscape, spots.dwelling);

  // Hřbitov klávesovou zkratkou V, malování po čtvercích jako pole.
  await page.keyboard.press('v');
  await expect(grid.getByRole('button', { name: 'Hřbitov' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await confirmPlacement(page, { kind: 'squares', cells: [cell] });
  await expect
    .poll(async () => (await villageState(s.settlementId)).cemeteries?.length ?? 0)
    .toBe(1);
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);

  // Kliknutí na čtverec hřbitova ho vybere – nehotový ukáže jen průběh založení.
  await page.keyboard.press('r');
  const center = tileCenterWorld(s.landscape, cell.x, cell.y);
  const point = await page.evaluate((p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z), center);
  expect(point).not.toBeNull();
  await page.mouse.move(point!.x - 3, point!.y);
  await page.mouse.click(point!.x, point!.y);
  const panel = page.getByTestId('selection-panel');
  await expect(panel).toHaveAttribute('data-kind', 'cemetery');
  await expect(panel.getByTestId('selection-progress')).toBeVisible();

  // Ohrazený hřbitov se třemi hroby přímo v uložené vsi – další dotaz ho ukáže.
  const state = await villageState(s.settlementId);
  const cemetery = state.cemeteries![0]!;
  cemetery.builtDay = state.lastDay;
  cemetery.graves = 3;
  state.constructions = state.constructions.filter((c) => c.kind !== 'cemetery');
  await writeVillageState(s.settlementId, state);
  await pollVillage(page);
  await expect(panel.getByTestId('selection-graves')).toHaveText('3/56', { timeout: 20_000 });
  await expect(panel.getByTestId('selection-years')).toBeVisible();
});

test('panel cesty ukáže oba konce – klik na napojenou cestu ji vybere, konec nikam varuje', async ({
  page,
}) => {
  const { seat: s } = await newPlayer(page, 'konce-cesty');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  // Dvě upravené cesty u vsi (úklid je nesmaže): A končí na B bez křižovatky, jinak nikam.
  const state = withBuiltFirstDwelling(await villageState(s.settlementId));
  const { x, z } = spots.dwelling;
  const roadOf = (id: number, points: Road['points']): Road => ({
    id,
    points,
    bornDay: state.lastDay,
    grade: 'improved',
    traffic: [],
    spots: [],
  });
  const a = state.nextId++;
  const b = state.nextId++;
  state.roads = {
    ...(state.roads ?? { roads: [] }),
    roads: [
      roadOf(a, [
        { x: x + 20, z: z + 20 },
        { x: x + 20, z: z + 60 },
      ]),
      roadOf(b, [
        { x: x, z: z + 62 },
        { x: x + 40, z: z + 62 },
      ]),
    ],
  } as VillageState['roads'];
  await writeVillageState(s.settlementId, state);
  await pollVillage(page);
  await page.evaluate((id) => window.__bohemiaE2E!.selectRoad!(id), a);
  const panel = page.getByTestId('selection-panel');
  await expect(panel).toHaveAttribute('data-kind', 'road');
  const start = panel.getByTestId('selection-road-end-0');
  const end = panel.getByTestId('selection-road-end-1');
  await expect(start).toHaveAttribute('data-end-kind', 'none');
  await expect(start).toHaveAttribute('aria-label', 'Cesta tu nikam nevede.');
  await expect(end).toHaveAttribute('aria-label', 'Cesta končí na jiné cestě bez křižovatky.');
  await expect(page.locator('[data-end-kind="road"][data-alert]')).toHaveCount(1);
  // Klik na konec vybere napojenou cestu B – ta nikam nevede na žádném konci.
  await end.click();
  await expect(panel.getByTestId('selection-road-end-1')).toHaveAttribute('data-end-kind', 'none');
});

test('hráč postaví ohradu koní z rozcestníku ohrad – panel ukáže koně, místa a obilí', async ({
  page,
}) => {
  const { seat: s } = await newPlayer(page, 'kone');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  const grid = page.getByTestId('build-grid');
  const village: PlacementVillage = {
    dwellings: [{ type: 'zemnice', position: spots.dwelling }],
    constructions: [],
    parts: [],
  };
  const tile = tileOfWorldPoint(s.landscape, spots.dwelling.x, spots.dwelling.z)!;
  const cell = [3, 4, 5, 6]
    .flatMap((r) => [
      { x: tile.x + r, y: tile.y },
      { x: tile.x - r, y: tile.y },
      { x: tile.x, y: tile.y + r },
      { x: tile.x, y: tile.y - r },
    ])
    .find((c) => penSquaresFromCells(s.landscape, village, [c], 'horse').check.ok);
  expect(cell).toBeDefined();

  // Koně nové ohrady se platí z přebytku vsi (horses.md – Koně se stavbou ohrady) – nová ves
  // přebytek nemá, dostane hřivny (≈ 130 kg na hodnotu koní).
  const founded = await villageState(s.settlementId);
  founded.crafts = { charcoalKg: 0, potteryKg: 0, ...founded.crafts, ironBarsKg: 200 };
  await writeVillageState(s.settlementId, founded);
  await pollVillage(page);

  // Rozcestník ohrad (O) nabízí i Ohradu koní – druh z mřížky staveb.
  await page.keyboard.press('o');
  const horsePen = grid.getByRole('button', { name: 'Ohrada koní' });
  await expect(horsePen).toBeVisible();
  await horsePen.click();
  await confirmPlacement(page, { kind: 'squares', cells: [cell!], variant: 'horse' });
  await expect
    .poll(async () => (await villageState(s.settlementId)).pens?.[0]?.species)
    .toBe('horse');

  // Hotová ohrada se dvěma koněm v uložené vsi – panel: koně / místa, obilí a seno na zimu.
  const state = await villageState(s.settlementId);
  const pen = state.pens![0]!;
  pen.builtDay = state.lastDay;
  pen.horses = [
    { id: 1, bornDay: state.lastDay - 3000, sex: 'male', training: 50 },
    { id: 2, bornDay: state.lastDay - 2300, sex: 'female', training: 0 },
  ];
  state.constructions = state.constructions.filter((c) => c.kind !== 'pen');
  await writeVillageState(s.settlementId, state);
  await pollVillage(page);
  await page.keyboard.press('r');
  const point = await page.evaluate((p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z), pen);
  expect(point).not.toBeNull();
  const panel = page.getByTestId('selection-panel');
  await expect
    .poll(
      async () => {
        await page.mouse.move(point!.x - 3, point!.y);
        await page.mouse.click(point!.x, point!.y);
        // klik před příchodem stavu vsi nic nevybere a panel chybí – čekání na něj by
        // zablokovalo další kolo s novým klikem (jako výběr obydlí v testu bourání)
        return panel.getAttribute('data-kind', { timeout: 1_000 }).catch(() => null);
      },
      { timeout: 20_000 },
    )
    .toBe('pen');
  await expect(panel.getByTestId('selection-pen-animals')).toHaveText('2/4', { timeout: 20_000 });
  await expect(panel.getByTestId('selection-horses-grain')).toHaveText('1,5');
  await expect(panel.getByTestId('selection-horses-hay')).toBeVisible();
  await expect(panel.getByTestId('selection-horse-1')).toHaveText('8');
});

test('hráč vysadí sad po čtvercích a vybere ho – panel ukáže výsadbu, stáří a úrodu', async ({
  page,
}) => {
  const { seat: s } = await newPlayer(page, 'sad');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  const grid = page.getByTestId('build-grid');
  const cells = orchardSpot(s.landscape, spots.dwelling);

  // Sad klávesovou zkratkou B, malování po čtvercích jako pole.
  await page.keyboard.press('b');
  await expect(grid.getByRole('button', { name: 'Sad' })).toHaveAttribute('aria-pressed', 'true');
  await confirmPlacement(page, { kind: 'squares', cells });
  await expect.poll(async () => (await villageState(s.settlementId)).orchards?.length ?? 0).toBe(1);
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);

  // Kliknutí na čtverec sadu vybere jen ten čtverec (fields.md – Co hráč vidí) – sází se, úroda 0.
  await page.keyboard.press('r');
  const center = tileCenterWorld(s.landscape, cells[0]!.x, cells[0]!.y);
  const point = await page.evaluate((p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z), center);
  expect(point).not.toBeNull();
  await page.mouse.move(point!.x - 3, point!.y);
  await page.mouse.click(point!.x, point!.y);
  const panel = page.getByTestId('selection-panel');
  await expect(panel).toHaveAttribute('data-kind', 'orchard-square');
  await expect(panel.getByTestId('selection-progress')).toBeVisible();
  await expect(panel.getByTestId('selection-yield')).toHaveText('0');
  // Dvojklik vybere celý sad – sázející se sad ukáže průběh výsadby a odhad úrody.
  await page.mouse.dblclick(point!.x, point!.y);
  await expect(panel).toHaveAttribute('data-kind', 'orchard');
  await expect(panel.getByTestId('selection-progress')).toBeVisible();
  await expect(panel.getByTestId('selection-yield')).toHaveText('0');

  // Sad vysazený před 30 lety přímo v uložené vsi – další dotaz ho ukáže v plné
  // úrodě: 2 čtverce = 0,045 ha × 3 t = 135 kg jablek.
  const state = await villageState(s.settlementId);
  const orchard = state.orchards![0]!;
  for (const square of orchard.squares) {
    square.plantedDay = state.lastDay - Math.ceil(30 * 365.25);
    square.plantingDone = square.plantingCost;
    delete square.obstacles;
    delete square.trees;
  }
  state.constructions = state.constructions.filter((c) => c.kind !== 'orchard');
  await writeVillageState(s.settlementId, state);
  await pollVillage(page);
  await expect(panel.getByTestId('selection-age')).toHaveText(/^(29|30)$/, { timeout: 20_000 });
  await expect(panel.getByTestId('selection-progress')).toHaveCount(0);
  await expect(panel.getByTestId('selection-yield')).not.toHaveText('0');
});

test('pole v lese ve fázi pálení – panel dílu ukáže oheň', async ({ page }) => {
  const { email, seat: s } = await newPlayer(page, 'paseka');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);

  // Paseka se pálí jen březen–říjen (forest.md – Klučení lesa pro pole) – mimo okno posun času
  // hráče na 15. 4. (player_time_offset jako šipky vývojového režimu).
  let state = await villageState(s.settlementId);
  const today = dateOfDayIndex(state.lastDay);
  if (today.month < 3 || today.month > 10) {
    const april = dayIndexOf({ year: today.year + (today.month > 10 ? 1 : 0), month: 4, day: 15 });
    await query(
      `INSERT INTO player_time_offset (player_id, offset_days)
         SELECT id, $2 FROM "user" WHERE email = $1`,
      [email, april - state.lastDay],
    );
    await page.reload();
    await expect(readyScene(page)).toBeVisible({ timeout: 60_000 });
    await expect
      .poll(async () => (await villageState(s.settlementId)).lastDay, { timeout: 30_000 })
      .toBeGreaterThanOrEqual(april);
    state = await villageState(s.settlementId);
  }

  // Pole v lese přímo v uložené vsi: stromy padly, větve schnou 40 dní – dnes se pálí.
  const { forest, parts } = forestFieldSpot(s.landscape, state, spots.dwelling);
  const day = state.lastDay;
  const next = foundField(state, day, { parts });
  for (const part of next.parts) {
    if (!part.clearing) continue;
    part.foundingDone = clearingFellCost(part);
    fellDueTrees(next, part, day);
    part.clearing.felledDay = day - 40;
  }
  await writeVillageState(s.settlementId, next);
  await page.waitForFunction(() => typeof window.__bohemiaE2E?.pollVillage === 'function');
  await pollVillage(page);

  // Klik na čtverec pole vybere díl – fáze pálení: ikona ohně s popiskem v panelu.
  await page.keyboard.press('r');
  const panel = page.getByTestId('selection-panel');
  const center = tileCenterWorld(s.landscape, forest.x, forest.y);
  // les bývá mimo záběr – kamera k němu klikem do minimapy (sever nahoře)
  const minimap = (await page.getByTestId('minimap').boundingBox())!;
  const extent = s.landscape.size * s.landscape.cellSizeM;
  await page.mouse.click(
    minimap.x + ((center.x + extent / 2) / extent) * minimap.width,
    minimap.y + (1 - (center.z + extent / 2) / extent) * minimap.height,
  );
  await expect
    .poll(
      async () => {
        const point = await page.evaluate(
          (p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z),
          center,
        );
        if (point) await page.mouse.click(point.x, point.y);
        // bez výběru panel chybí – nečekat na něj, kliknout znovu (ves se načítá dotazem)
        return panel.getAttribute('data-kind', { timeout: 500 }).catch(() => null);
      },
      // klik po vteřině – dva rychlé kliky by vybraly celé pole
      { timeout: 20_000, intervals: [1_000] },
    )
    .toBe('field-part');
  const flag = panel.getByTestId('selection-clearing');
  await expect(flag).toHaveAttribute('src', '/icons/resources/fire.png');
  await expect(flag).toHaveAttribute('alt', 'Pálí se paseka');
});

test('bouraná a opuštěná stavba ve scéně – lešení rozebírání se nakreslí bez chyby', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const { seat: s } = await newPlayer(page, 'bourani');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);

  // Prázdná zemnice a opuštěná modla; zemnice se ze společné práce bourá z poloviny.
  const state = withBuiltFirstDwelling(await villageState(s.settlementId));
  const [empty, shrine] = freeHomes(s.landscape, spots.dwelling, [spots.dwelling], 2);
  const emptyId = state.nextId++;
  state.dwellings.push({
    id: emptyId,
    type: 'zemnice',
    builtDay: state.lastDay - 3000,
    condition: 0.6,
    position: empty!,
  });
  state.sacredBuildings = [
    {
      id: state.nextId++,
      kind: 'idol',
      position: shrine!,
      builtDay: state.lastDay - 700,
      disusedDay: state.lastDay - 20,
      wear: { condition: 0.5, abandonedDay: state.lastDay - 20 },
    },
  ];
  startDemolition(state, state.lastDay, { structure: 'dwelling', id: emptyId });
  const demolition = state.constructions.find((c) => c.kind === 'demolition')!;
  demolition.done = demolition.cost * 0.5;
  await writeVillageState(s.settlementId, state);
  await pollVillage(page);
  await expect(readyScene(page)).toBeVisible({ timeout: 150_000 });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: test.info().outputPath('demolition-scene.png'), scale: 'css' });
  expect(errors).toEqual([]);
});

test('porážka ve scéně – mršina a kozlina se nakreslí a jsou připravené ke kreslení', async ({
  page,
}) => {
  // registrace + scéna + založení vsi + načtení modelů – pod zátěží stroje 120 s nestačí
  test.setTimeout(300_000);
  const { seat: s } = await newPlayer(page, 'porazka');
  await found(page, villageSpots(s.landscape).dwelling);

  // Dnešní rozvrh práce s porážkou a prase ve stádě (jako by ho tak dopočítal server).
  const state = withBuiltFirstDwelling(await villageState(s.settlementId));
  state.livestock = {
    young: { sheep: 0, goat: 0, pig: 0, cow: 0 },
    ...state.livestock,
    herds: { sheep: 0, goat: 0, pig: 1, cow: 0 },
  };
  state.labor = {
    day: state.lastDay,
    shares: [{ activity: 'slaughter', target: { kind: 'village' }, manDays: 2 }],
    slaughterHeads: { pig: 1 },
  };
  await writeVillageState(s.settlementId, state);
  // modely jinak testy přerušují (newPlayer) – porážka se bez nich nenakreslí
  await page.unroute('**/models/**');
  // Porážka se ve scéně kreslí podle hodin dne (okno herního dne z hodin světa): na začátku
  // a na konci dne se ještě / už nekreslí, takže test dřív procházel jen v části dne. Hodiny
  // stránky proto nastavíme doprostřed herního dne vsi (jinak by test závisel na denní době).
  const realStart = Date.parse('2000-01-01T00:00:00+01:00');
  const realEnd = Date.parse('2200-01-01T00:00:00+01:00');
  const dayMs = (realEnd - realStart) / (1000 * 365);
  await page.clock.install({ time: new Date(realStart + (state.lastDay + 0.5) * dayMs) });
  await page.reload();
  await expect
    .poll(
      async () => {
        const meshes = await page.evaluate(() => window.__bohemiaE2E?.slaughterMeshes?.() ?? []);
        const ready = (name: string): boolean => meshes.some((m) => m.name === name && m.ready);
        return ready('slaughter-carcass-pig') && ready('slaughter-trestle-small');
      },
      // po reloadu se načítají modely a vytváří meshe – pod zátěží to přesáhne 30 s
      { timeout: 90_000 },
    )
    .toBe(true);
});

test('když ves vymře, hra skončí obrazovkou porážky – Začít znovu dá nové sídlo', async ({
  page,
}) => {
  const { email, seat: s } = await newPlayer(page, 'vymreni');
  await found(page, villageSpots(s.landscape).dwelling);
  await expect(page.getByTestId('defeat-screen')).toHaveCount(0);

  // Všichni zemřeli – ves vymřelá přímo v uložené vsi (jako by ji tak dopočítal server).
  const dead = await villageState(s.settlementId);
  dead.people = [];
  dead.extinctDay = dead.lastDay;
  dead.chronicle.push({ day: dead.lastDay, kind: 'village-extinct' });
  await writeVillageState(s.settlementId, dead);
  await page.reload();

  const defeat = page.getByTestId('defeat-screen');
  await expect(defeat).toBeVisible({ timeout: 30_000 });
  await expect(defeat.getByRole('heading', { name: 'Rod vymřel' })).toBeVisible();
  await expect(defeat.getByTestId('defeat-village')).toHaveText(suggestVillageName(s.seed));
  await expect(defeat.getByTestId('defeat-years')).toHaveText('0 let');
  // vymřelá ves nic nestaví – nabídka staveb je prázdná
  await expect(page.getByTestId('build-grid').getByRole('button')).toHaveCount(0);

  // Po úspěchu se stránka načte znovu (nová krajina) – čeká se na novou navigaci.
  const reloaded = page.waitForEvent('framenavigated', { timeout: 30_000 });
  await defeat.getByRole('button', { name: 'Začít znovu' }).click();
  await reloaded;
  // Nové sídlo s novou krajinou: zase jen zemnice k založení vsi, bez jména a porážky.
  await expect(page.getByTestId('defeat-screen')).toHaveCount(0, { timeout: 30_000 });
  await expect(readyScene(page)).toBeVisible({ timeout: 60_000 });
  const grid = page.getByTestId('build-grid');
  await expect(grid.getByRole('button')).toHaveCount(1);
  await expect(grid.getByRole('button', { name: 'Dvorec vojvody' })).toBeVisible();
  await expect(page.getByTestId('village-name')).toHaveCount(0);

  const fresh = await seat(email);
  expect(fresh.settlementId).not.toBe(s.settlementId);
  const [old] = await query<{ archived: boolean; is_seat: boolean }>(
    'SELECT archived_at IS NOT NULL AS archived, is_seat FROM settlement WHERE id = $1',
    [s.settlementId],
  );
  expect(old).toEqual({ archived: true, is_seat: false });
  // vymřelá ves zůstala v archivu u starého sídla
  expect((await villageState(s.settlementId)).extinctDay).toBe(dead.extinctDay);
  expect(
    await query('SELECT 1 FROM village WHERE settlement_id = $1', [fresh.settlementId]),
  ).toEqual([]);
});

test('když vymře rod po meči, hra skončí kronikou rodu – Začít znovu předvyplní jméno', async ({
  page,
}) => {
  const { seat: s } = await newPlayer(page, 'konec-rodu');
  await found(page, villageSpots(s.landscape).dwelling, 'Ctibor');
  await expect(page.getByTestId('defeat-screen')).toHaveCount(0);

  // Zemřeli všichni muži rodu, ženy zůstaly – rod skončil přímo v uložené vsi (jako by ho tak
  // dopočítal server; lord.md – Konec rodu).
  const state = await villageState(s.settlementId);
  const men = new Set(state.people.filter((p) => p.line === true).map((p) => p.id));
  state.people = state.people.filter((p) => !men.has(p.id));
  for (const p of state.people)
    if (p.spouseId !== undefined && men.has(p.spouseId)) delete p.spouseId;
  const dynasty = state.dynasty!;
  dynasty.lords.at(-1)!.toDay = state.lastDay;
  dynasty.lordId = null;
  dynasty.endedDay = state.lastDay;
  state.chronicle.push({ day: state.lastDay, kind: 'line-ended', name: 'Ctibor' });
  expect(state.people.length).toBeGreaterThan(0);
  await writeVillageState(s.settlementId, state);
  await page.reload();

  const defeat = page.getByTestId('defeat-screen');
  await expect(defeat).toBeVisible({ timeout: 30_000 });
  await expect(defeat.getByRole('heading', { name: 'Rod vymřel' })).toBeVisible();
  await expect(defeat.getByTestId('defeat-lords')).toHaveText(/^Ctibor \d+–\d+$/);
  await expect(defeat.getByTestId('defeat-last')).toHaveText('Zemřel Ctibor – poslední muž rodu');
  await expect(defeat.getByTestId('defeat-village')).toHaveText(suggestVillageName(s.seed));
  await expect(defeat.getByTestId('defeat-years')).toHaveText('0 let');
  // ves zanikla – opuštěná ode dne konce rodu, lidé zůstali jako záznam
  const abandoned = await villageState(s.settlementId);
  expect(abandoned.abandonedDay).toBe(state.lastDay);
  expect(abandoned.extinctDay).toBeUndefined();
  expect(abandoned.people.length).toBe(state.people.length);
  expect(abandoned.chronicle.at(-1)).toEqual({
    day: state.lastDay,
    kind: 'village-abandoned',
    reason: 'line-ended',
  });
  await page.screenshot({ path: test.info().outputPath('line-ended.png'), scale: 'css' });

  // Začít znovu – nové sídlo, panel „Jméno vojvody“ předvyplněný jménem zakladatele.
  const reloaded = page.waitForEvent('framenavigated', { timeout: 30_000 });
  await defeat.getByRole('button', { name: 'Začít znovu' }).click();
  await reloaded;
  await expect(page.getByTestId('defeat-screen')).toHaveCount(0, { timeout: 30_000 });
  // Nový rod je odříznutý nováček (newcomers.md – Tři cesty do světa): nejdřív volba cesty.
  await page.getByTestId('newcomer-free').click({ timeout: 30_000 });
  const panel = page.getByTestId('line-name-panel');
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await expect(panel.getByTestId('line-name-input')).toHaveValue('Ctibor');
});

test('nabídka hry (F10) zruší umisťování a Začít znovu se živou vsí předá rod NPC a dá nové sídlo', async ({
  page,
}) => {
  const { email, seat: s } = await newPlayer(page, 'nabidka');
  await found(page, villageSpots(s.landscape).dwelling);
  const grid = page.getByTestId('build-grid');
  const field = grid.getByRole('button', { name: 'Pole' });
  const menu = page.getByRole('dialog', { name: 'Nabídka' });
  const [player] = await query<{ id: string }>('SELECT id FROM "user" WHERE email = $1', [email]);
  const [house] = await query<{ id: string }>(
    'SELECT id FROM house WHERE player_id = $1 AND ended_at IS NULL',
    [player!.id],
  );

  // F10 otevře nabídku jako v 0 A.D. – rozběhnuté umisťování skončí, zkratky staveb neběží.
  await field.click();
  await expect(field).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('F10');
  await expect(menu).toBeVisible();
  await expect(field).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('c');
  await expect(field).toHaveAttribute('aria-pressed', 'false');
  // Esc nabídku zavře, tlačítko v liště ji otevře znovu.
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await openGameMenu(page);

  // Se živou vsí jen po potvrzení v panelu – Zrušit vrátí k položkám a nic se nestane.
  await menu.getByRole('button', { name: 'Začít znovu' }).click();
  await expect(menu.getByText('Rod převezme NPC, začneš v nové krajině.')).toBeVisible();
  await menu.getByRole('button', { name: 'Zrušit' }).click();
  await expect(menu.getByRole('button', { name: 'Odhlásit' })).toBeVisible();
  expect((await seat(email)).settlementId).toBe(s.settlementId);

  await menu.getByRole('button', { name: 'Začít znovu' }).click();
  const reloaded = page.waitForEvent('framenavigated', { timeout: 30_000 });
  await menu.getByRole('button', { name: 'Začít znovu' }).click();
  await reloaded;
  // Nové sídlo s novou krajinou: zase jen zemnice k založení vsi, bez jména a bez nabídky.
  await expect(readyScene(page)).toBeVisible({ timeout: 60_000 });
  await expect(menu).toHaveCount(0);
  await expect(grid.getByRole('button')).toHaveCount(1);
  await expect(grid.getByRole('button', { name: 'Dvorec vojvody' })).toBeVisible();
  await expect(page.getByTestId('village-name')).toHaveCount(0);
  // nový rod je odříznutý nováček: nejdřív volba cesty, pak panel jména
  await page.getByTestId('newcomer-free').click({ timeout: 30_000 });
  // Svobodný bez vsi dostane krajinu z políčka světa (world-skeleton.md – Svobodný nováček bez
  // vsi) – stránka se načte znovu, panel jména vojvody až s novou scénou, předvyplněný posledním
  // jménem (lord.md – Kde se jméno zadává)
  const namePanel = page.getByTestId('line-name-panel');
  await expect(namePanel).toBeVisible({ timeout: 60_000 });
  await expect(namePanel.getByTestId('line-name-input')).toHaveValue('Bořivoj');

  const fresh = await seat(email);
  expect(fresh.settlementId).not.toBe(s.settlementId);
  // Starý rod zůstal ve světě a vede ho NPC (population.md – Rod převezme NPC): sídlo není
  // v archivu, drží ho NPC účet rodu, rod je NPC a ves má zapnutého správce.
  const npc = `npc-${house!.id}`;
  const [old] = await query<{ archived: boolean; is_seat: boolean; owner_id: string }>(
    'SELECT archived_at IS NOT NULL AS archived, is_seat, owner_id FROM settlement WHERE id = $1',
    [s.settlementId],
  );
  expect(old).toEqual({ archived: false, is_seat: true, owner_id: npc });
  expect(
    await query('SELECT kind, player_id, ended_at FROM house WHERE id = $1', [house!.id]),
  ).toEqual([{ kind: 'npc', player_id: npc, ended_at: null }]);
  // NPC účet se přihlásit nedá – nemá přihlašovací účet
  expect(await query('SELECT 1 FROM account WHERE user_id = $1', [npc])).toEqual([]);
  const handedOver = await villageState(s.settlementId);
  expect(handedOver.extinctDay).toBeUndefined();
  expect(handedOver.people.length).toBeGreaterThan(0);
  expect(handedOver.steward?.on).toBe(true);
  // hráč má nový rod (nováček), starý mu nepatří
  const newHouse = await query<{ id: string; kind: string }>(
    'SELECT id, kind FROM house WHERE player_id = $1 AND ended_at IS NULL',
    [player!.id],
  );
  expect(newHouse).toHaveLength(1);
  expect(newHouse[0]!.kind).toBe('player');
  expect(newHouse[0]!.id).not.toBe(house!.id);
  expect(
    await query('SELECT 1 FROM village WHERE settlement_id = $1', [fresh.settlementId]),
  ).toEqual([]);

  // Bez vsi není co začínat znovu – položka je zamčená.
  await page.keyboard.press('F10');
  await expect(menu.getByRole('button', { name: 'Začít znovu' })).toBeDisabled();
});

test('druhá ves na jiné mapě – jméno vsi v liště přepíná mezi vsemi', async ({ page }) => {
  const { seat: s } = await newPlayer(page, 'vsi');
  await found(page, villageSpots(s.landscape).dwelling);
  const name = page.getByTestId('village-name');
  const first = suggestVillageName(s.seed);
  await expect(name).toHaveText(first);
  // jedna ves, jedna mapa – vývojové tlačítko druhé vsi na téže mapě už není; druhá ves leží na
  // mapě vedle
  await expect(page.getByTestId('dev-second-village')).toHaveCount(0);
  const [one] = await query<{ id: string }>('SELECT id FROM village WHERE settlement_id = $1', [
    s.settlementId,
  ]);
  const two = await villageOnNextMap(s.settlementId, 'Budeč', { own: true });
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 60_000 });
  await expect(name).toHaveText(first, { timeout: 30_000 });

  // Klik na jméno otevře seznam vsí (jméno a lidé), klik na ves ji přepne.
  await name.click();
  const list = page.getByTestId('village-list');
  await expect(list.getByRole('option')).toHaveCount(2);
  await expect(list.locator(`[data-village="${one!.id}"]`)).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(list.locator(`[data-village="${two.id}"]`)).toContainText('Budeč');
  await list.locator(`[data-village="${two.id}"] [data-testid="village-select"]`).click();
  await expect(list).toHaveCount(0);
  await expect(readyScene(page)).toBeVisible({ timeout: 60_000 });
  await expect(name).toHaveText('Budeč', { timeout: 30_000 });

  // Přejmenování platí jen pro vybranou ves.
  await page.getByRole('button', { name: 'Přejmenovat ves' }).click();
  await page.getByRole('textbox', { name: 'Jméno vsi' }).fill('Druhovice');
  await page.keyboard.press('Enter');
  await expect(name).toHaveText('Druhovice');
  const names = async (): Promise<string[]> =>
    (
      await query<{ name: string }>('SELECT name FROM village WHERE id = ANY($1) ORDER BY name', [
        [one!.id, two.id],
      ])
    ).map((v) => v.name);
  await expect.poll(names, { timeout: 30_000 }).toEqual(['Druhovice', first].sort());

  // Výběr se pamatuje – po novém načtení stránky je vybraná zase druhá ves, pak první.
  await page.reload();
  await expect(name).toHaveText('Druhovice', { timeout: 30_000 });
  await name.click();
  await list.locator(`[data-village="${one!.id}"] [data-testid="village-select"]`).click();
  await expect(name).toHaveText(first, { timeout: 30_000 });
  await page.reload();
  await expect(name).toHaveText(first, { timeout: 30_000 });
});

test('seniorát – v cizí vsi rodu stavební lišta zašedne s důvodem, senior ji smí použít', async ({
  page,
}) => {
  const { seat: s } = await newPlayer(page, 'senior');
  await found(page, villageSpots(s.landscape).dwelling);
  const [one] = await query<{ id: string }>('SELECT id FROM village WHERE settlement_id = $1', [
    s.settlementId,
  ]);
  // Hráčovým mužem je vojvoda Budče; v původní vsi (cizí ves rodu) vede ves jiný muž a ten je
  // starší – senior rodu, takže hráč jen sleduje.
  const two = await villageOnNextMap(s.settlementId, 'Budeč', { own: true });
  const older = async (villageId: string, years: number): Promise<void> => {
    await changeVillageStateById(villageId, (v) => ({
      ...v,
      people: v.people.map((p) =>
        p.id === v.dynasty?.lordId ? { ...p, bornDay: p.bornDay - years * 365 } : p,
      ),
    }));
  };
  await older(one!.id, 20);
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 60_000 });
  const grid = page.getByTestId('build-grid');
  // pole jde stavět kdykoli (jen právo rozhoduje)
  const first = grid.getByRole('button', { name: 'Pole' });
  await expect(first).toBeDisabled({ timeout: 30_000 });
  await first.hover({ force: true });
  await expect(grid.getByTestId('rights-reason').first()).toHaveText(/^Rozhoduje .+\.$/);

  // Stolec u seniora v přepínači vsí a v panelu rodu.
  await page.getByTestId('village-name').click();
  const list = page.getByTestId('village-list');
  await expect(
    list.locator(`[data-village="${one!.id}"] [data-testid="senior-throne"]`),
  ).toBeVisible();
  await expect(
    list.locator(`[data-village="${two.id}"] [data-testid="player-lord-banner"]`),
  ).toBeVisible();
  await page.keyboard.press('Escape');

  // Hráčův muž zestárne – je nejstarší, takže smí v cizí vsi rodu stavět (ves vede jiný muž).
  await older(two.id, 40);
  await pollVillage(page);
  await expect(first).toBeEnabled({ timeout: 30_000 });
});

test('ves postaví ve dvorci zemskou stezku – obchod se sousedy není', async ({ page }) => {
  const { seat: s } = await newPlayer(page, 'obchod');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);

  // Dostavěná zemnice zakladatelů je dvorec vojvody (trade.md); zásoby na obchod.
  const state = withBuiltFirstDwelling(await villageState(s.settlementId));
  Object.assign(state, {
    storesKg: 4000,
    meatKg: 300,
    cheeseKg: 300,
    legumesKg: 300,
    woodLogs: 40,
    crafts: { charcoalKg: 400, potteryKg: 60, ironBarsKg: 20 },
  });
  await writeVillageState(s.settlementId, state);
  await pollVillage(page);

  // Klik na dvorec – panel dvorce s vylepšeními vsi
  await page.keyboard.press('r');
  const panel = page.getByTestId('selection-panel');
  await expect
    .poll(
      async () => {
        const point = await page.evaluate(
          (p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z),
          spots.dwelling,
        );
        if (!point) return null;
        await page.mouse.move(point.x - 3, point.y);
        await page.mouse.click(point.x, point.y);
        return panel.getByTestId('manor-upgrades').count();
      },
      { timeout: 30_000 },
    )
    .toBe(1);
  await expect(panel.getByTestId('manor-trade')).toHaveCount(0);

  // Zemská stezka: růžice 8 směrů – první směr, kudy stezka vede
  await panel.getByTestId('manor-trail').click();
  const compass = page.getByTestId('trail-compass');
  await expect(compass).toBeVisible();
  const open = compass.locator('button[data-status="none"]:not([disabled])').first();
  const direction = (await open.getAttribute('data-testid'))!.replace('trail-', '');
  await open.click();
  await expect
    .poll(async () => (await villageState(s.settlementId)).trails?.length ?? 0, {
      timeout: 30_000,
    })
    .toBe(1);
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);

  // Stezka je dostavěná (jako po letech práce) – tlačítko Obchod přesto nepřibude
  const built = await villageState(s.settlementId);
  const trail = built.trails![0]!;
  expect(trail.direction).toBe(direction);
  trail.builtDay = built.lastDay;
  built.constructions = built.constructions.filter((c) => c.trail === undefined);
  for (const road of built.roads?.roads ?? []) {
    if (trail.pieces.some((p) => p.roadId === road.id)) road.grade = 'improved';
  }
  await writeVillageState(s.settlementId, built);
  await pollVillage(page);
  await expect(panel.getByTestId('manor-trail')).toBeEnabled({ timeout: 20_000 });
  await expect(panel.getByTestId('manor-trade')).toHaveCount(0);
  await expect(page.getByTestId('trade-panel')).toHaveCount(0);
});

test('lidé odejdou na novou mapu – po cestě umístí první zemnici', async ({ page }) => {
  const { email, seat: s } = await newPlayer(page, 'novamapa');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  const before = await twoHouseholds(s, spots.dwelling);
  await pollVillage(page);

  // Všechna obydlí → Odejít → na východ: nová mapa vedle, lidé jsou na cestě. Odcházejí všichni –
  // popisek řekne, že si vezmou úplně vše (migration.md – Co si vezmou).
  const panel = await selectAllDwellings(page);
  await panel.getByTestId('leave-village').click();
  await expect(panel.getByTestId('leave-all').first()).toHaveText('Celá ves – berou si úplně vše');
  await panel.getByTestId('leave-E').hover();
  // dny v okně odchodu = dny cesty, i když se ves uhne z řeky (`leaveRoutes`)
  const tip = page.getByRole('tooltip').filter({ hasText: /\d+ (den|dny|dní)/ });
  await expect(tip.first()).toBeVisible();
  const previewDays = Number(/(\d+) (?:den|dny|dní)/.exec(await tip.first().innerText())![1]);
  await page.screenshot({ path: test.info().outputPath('leave-all.png'), scale: 'css' });
  await panel.getByTestId('leave-E').click();
  const maps = (): Promise<
    {
      id: string;
      grid_x: number | null;
      grid_y: number | null;
      landscape_seed: number;
      layer_versions: LayerVersions;
      skeleton: SkeletonSlice | null;
    }[]
  > =>
    query(
      `SELECT s.id, s.grid_x, s.grid_y, s.landscape_seed, s.layer_versions, s.skeleton
         FROM settlement s JOIN "user" u ON u.id = s.owner_id
        WHERE u.email = $1 AND s.archived_at IS NULL ORDER BY s.created_at`,
      [email],
    );
  await expect.poll(async () => (await maps()).length, { timeout: 30_000 }).toBe(2);
  const [home, east] = await maps();
  // mřížka je společná všem hráčům – poloha domova závisí na pořadí hráčů. Nová ves je na suché mapě,
  // nebo na stezce bez řeky (markets.md – Rozhodnutí plánu 4, bod 11): políčko o sloupec východně,
  // vede-li jím řeka kostry, nejbližší bez ní nejvýš `WORLD.sonDryRings` prstenců od něj. Se stezkou
  // má výřez kostry políčka, suchá mapa je bez výřezu.
  expect(home).toMatchObject({ id: s.settlementId });
  expect(home!.grid_x).not.toBeNull();
  expect(east!.grid_x).not.toBeNull();
  expect([east!.grid_x, east!.grid_y]).not.toEqual([home!.grid_x, home!.grid_y]);
  const eastward = { x: home!.grid_x! + 1, y: home!.grid_y! };
  expect(
    Math.max(Math.abs(east!.grid_x! - eastward.x), Math.abs(east!.grid_y! - eastward.y)),
  ).toBeLessThanOrEqual(WORLD.sonDryRings);
  const slice = skeletonSlice(worldSeed(), { x: east!.grid_x!, y: east!.grid_y! });
  expect(slice?.rivers ?? []).toEqual([]);
  expect(east!.skeleton).toEqual(slice);
  expect(east!.layer_versions.skeleton).toBe(slice === null ? undefined : 1);
  const travelling = await villageOf(east!.id);
  // uhne-li ves z řeky, jdou lidé směrem cesty k ní (první krok trasy), ne nutně na východ
  if (east!.grid_x === eastward.x && east!.grid_y === eastward.y) {
    expect(travelling.state.journey?.direction).toBe('E');
  } else {
    expect(['N', 'NE', 'E', 'SE', 'S']).toContain(travelling.state.journey?.direction);
  }
  const { departedDay, arrivalDay } = travelling.state.journey!;
  expect(arrivalDay - departedDay).toBe(previewDays);
  expect(travelling.state.people).toHaveLength(before.people.length);
  // celá ves nese úplně vše (1 500 kg obilí, ne 25 kg na člověka), ve staré vsi nic nezbylo
  expect(travelling.state.journey?.whole).toBe(true);
  expect(travelling.state.storesKg).toBeGreaterThan(1000);
  expect((await villageState(s.settlementId)).storesKg).toBe(0);
  await expect(
    page.locator('[data-testid="village-notice"][data-kind="households-left"]'),
  ).toBeVisible();

  // Odešli všichni – stará ves zůstala opuštěná na své mapě (jedna ves, jedna mapa); přepnutí na
  // ves na cestě načte novou mapu – řádek „na cestě“, stavět se zatím nedá.
  const [old] = await query<{ id: string }>('SELECT id FROM village WHERE settlement_id = $1', [
    s.settlementId,
  ]);
  await page.getByTestId('village-name').click();
  await expect(
    page.getByTestId('village-list').locator(`[data-village="${old!.id}"]`),
  ).toHaveAttribute('data-state', 'abandoned');
  await page
    .getByTestId('village-list')
    .locator(`[data-village="${travelling.id}"] [data-testid="village-select"]`)
    .click();
  await expect(readyScene(page)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('village-name')).toHaveText(travelling.name, { timeout: 30_000 });
  await expect(page.getByTestId('journey-banner')).toHaveAttribute('data-arrived', 'false');
  await expect(page.getByTestId('build-grid').getByRole('button')).toHaveCount(0);

  // Lidé dorazili (příjezd posunutý na den odchodu) – jediná stavba je první zemnice.
  const arrived = structuredClone(travelling.state);
  arrived.journey!.arrivalDay = arrived.journey!.departedDay;
  await writeVillageStateById(travelling.id, arrived);
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('journey-banner')).toHaveAttribute('data-arrived', 'true');
  const grid = page.getByTestId('build-grid');
  await expect(grid.getByRole('button')).toHaveCount(1);
  const land = generateLandscapeAttempt(
    east!.landscape_seed,
    east!.layer_versions,
    undefined,
    east!.skeleton,
  );
  const first = villageSpots(land).dwelling;
  await grid.getByRole('button', { name: 'Dvorec vojvody' }).click();
  await confirmManor(page, first);
  await expect
    .poll(async () => (await villageStateById(travelling.id)).journey, { timeout: 30_000 })
    .toBeUndefined();
  await expect(page.getByTestId('journey-banner')).toHaveCount(0);
});

test('mladší syn po pohřbu zvolí směr – výprava vyrazí hned, mateřská ves zůstane správci', async ({
  page,
}) => {
  const { email, seat: s } = await newPlayer(page, 'pohreb');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  // Stav po smrti otce přímým zápisem: vojvodou je nástupce, hráč hraje za mladšího syna Ctibora.
  const state = withBuiltFirstDwelling(await villageState(s.settlementId));
  const father = state.people.find((p) => p.id === state.dynasty!.lordId)!;
  const mother = state.people.find((p) => p.id === father.spouseId)!;
  const home = father.dwellingId;
  const born = state.lastDay - Math.ceil(20 * 365.25);
  const heirId = state.nextId++;
  const sonId = state.nextId++;
  const base = { dwellingId: home, sex: 'male' as const, fatherId: father.id, motherId: mother.id };
  state.people = state.people.filter((p) => p.id !== father.id);
  delete mother.spouseId;
  state.people.push(
    { ...base, id: heirId, bornDay: born, line: true, mainWifeSon: true, name: 'Bořek' },
    { ...base, id: sonId, bornDay: born + 200, line: true, name: 'Ctibor' },
  );
  state.dynasty = {
    lordId: heirId,
    lords: [
      { id: father.id, name: 'Bořivoj', fromDay: state.foundedDay, toDay: state.lastDay },
      { id: heirId, name: 'Bořek', fromDay: state.lastDay },
    ],
  };
  state.storesKg = 1500;
  await writeVillageState(s.settlementId, state);
  const [mother0] = await query<{ id: string }>('SELECT id FROM village WHERE settlement_id = $1', [
    s.settlementId,
  ]);
  const pending = {
    villageId: mother0!.id,
    sonId,
    deathDay: state.lastDay,
    deadlineDay: state.lastDay + 25,
  };
  await query(
    `UPDATE house SET lord_village_id = $1, lord_person_id = $2, succession_day = $3,
            pending_departure = $4::jsonb
      WHERE ended_at IS NULL AND player_id = (SELECT id FROM "user" WHERE email = $5)`,
    [mother0!.id, sonId, state.lastDay, JSON.stringify(pending), email],
  );
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 60_000 });

  const panel = page.getByTestId('player-departure');
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await expect(panel.getByTestId('player-departure-days')).toHaveText(/^\d+$/);
  await panel.getByTestId('leave-E').click();

  const maps = (): Promise<{ id: string }[]> =>
    query(
      `SELECT s.id FROM settlement s JOIN "user" u ON u.id = s.owner_id
        WHERE u.email = $1 AND s.archived_at IS NULL ORDER BY s.created_at`,
      [email],
    );
  await expect.poll(async () => (await maps()).length, { timeout: 30_000 }).toBe(2);
  const [, east] = await maps();
  const travelling = await villageOf(east!.id);
  // Na východním políčku může téct řeka kostry – ves syna pak vznikne na nejbližším suchém
  // a lidé jdou směrem cesty k němu (new-village.ts – targetSettlement); kam test hráče usadí,
  // záleží na ostatních testech.
  const grid = async (id: string): Promise<{ x: number; y: number }> =>
    (
      await query<{ x: number; y: number }>(
        'SELECT grid_x AS x, grid_y AS y FROM settlement WHERE id = $1',
        [id],
      )
    )[0]!;
  const [from, to] = [await grid(s.settlementId), await grid(east!.id)];
  const eastNeighbour = to.x === from.x + 1 && to.y === from.y;
  expect(travelling.state.journey).toMatchObject({ lordId: sonId });
  if (eastNeighbour) expect(travelling.state.journey?.direction).toBe('E');
  else
    expect(Math.max(Math.abs(to.x - from.x - 1), Math.abs(to.y - from.y))).toBeLessThanOrEqual(2);
  // výprava vyrazila hned, správce na cestě vypnutý; hráčův muž přešel na novou ves
  expect(travelling.state.steward?.on).toBe(false);
  const [house] = await query<{ lord_village_id: string; pending: unknown }>(
    `SELECT lord_village_id, pending_departure AS pending FROM house
      WHERE ended_at IS NULL AND player_id = (SELECT id FROM "user" WHERE email = $1)`,
    [email],
  );
  expect(house).toMatchObject({ lord_village_id: travelling.id, pending: null });
  // mateřská ves dál s nástupcem Bořkem a zapnutým správcem
  const left = await villageState(s.settlementId);
  expect(left.dynasty?.lordId).toBe(heirId);
  expect(left.steward?.on).toBe(true);
  expect(left.people.some((p) => p.id === sonId)).toBe(false);
  await expect(page.getByTestId('player-departure')).toHaveCount(0);
});

test('dvorec: lov – v dubnu je hájení, v létě honci na zítřek', async ({ page }) => {
  const { email, seat: s } = await newPlayer(page, 'lov');
  const spots = villageSpots(s.landscape);

  // Hráčův dnešek je 10. 4. – ves se založí v době hájení
  await shiftPlayerTo(email, 4, 10);
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 60_000 });
  await found(page, spots.dwelling);

  // Dvorec, vedle dospělí – dost mužů, aby ves zítra uvolnila 6 honců z dílu na stavby
  // (hunting.md – Pravidla 2; rodina cvičí a loví) – a zvěř ve stavu, jaký ukládá server
  const state = withBuiltFirstDwelling(await villageState(s.settlementId));
  const [neighbour] = freeHomes(s.landscape, spots.dwelling, [spots.dwelling], 1);
  const home = state.nextId++;
  state.dwellings.push({
    id: home,
    type: 'zemnice',
    builtDay: state.lastDay,
    condition: 1,
    position: neighbour!,
  });
  const adultBorn = state.lastDay - Math.ceil(20 * 365.25);
  const sexes: ('male' | 'female')[] = [...Array<'male'>(12).fill('male'), 'female', 'female'];
  for (const sex of sexes) {
    state.people.push({ id: state.nextId++, bornDay: adultBorn, dwellingId: home, sex });
  }
  state.storesKg = 4000;
  state.lord = { trains: true };
  await writeVillageState(s.settlementId, state);
  await pollVillage(page);

  await page.keyboard.press('r');
  const panel = page.getByTestId('selection-panel');
  await expect
    .poll(
      async () => {
        const point = await page.evaluate(
          (p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z),
          spots.dwelling,
        );
        if (!point) return null;
        await page.mouse.move(point.x - 3, point.y);
        await page.mouse.click(point.x, point.y);
        return panel.getByTestId('manor-upgrades').count();
      },
      { timeout: 30_000 },
    )
    .toBe(1);

  // Duben: tlačítko je zašedlé a popisek dává důvod
  const hunt = panel.getByTestId('manor-hunt');
  await expect(hunt).toBeDisabled();
  await expect(panel.getByTestId('hunt-blocked')).toContainText('hájení');
  // smečka dvorce „psi / kolik jich dvorec chce“ (wildlife.md – Co hráč vidí)
  await expect(panel.getByTestId('manor-dogs')).toHaveText(/^\d+ \/ \d+$/);

  // Léto: čas hráče na 10. 7., stav vsi o den před ním
  const july = await shiftPlayerTo(email, 7, 10);
  const summer = await villageState(s.settlementId);
  summer.lastDay = july - 1;
  await writeVillageState(s.settlementId, summer);
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 60_000 });
  await page.keyboard.press('r');
  await expect
    .poll(
      async () => {
        const point = await page.evaluate(
          (p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z),
          spots.dwelling,
        );
        if (!point) return null;
        await page.mouse.move(point.x - 3, point.y);
        await page.mouse.click(point.x, point.y);
        return panel.getByTestId('manor-upgrades').count();
      },
      { timeout: 30_000 },
    )
    .toBe(1);
  await expect(hunt).toBeEnabled({ timeout: 20_000 });
  await hunt.click();
  // lov běží ve výpravě vsi: tlačítko zašedne s důvodem „Lov už běží“ a výprava nese `hunt`
  await expect(hunt).toBeDisabled({ timeout: 30_000 });
  await expect(panel.getByTestId('hunt-blocked')).toContainText('Lov už běží');
  await expect.poll(() => huntOfSettlement(s.settlementId), { timeout: 30_000 }).not.toBeNull();
  // honci chybí v práci vsi zítra (hunting.md – Pravidla 2)
  await expect
    .poll(async () => (await villageState(s.settlementId)).wildlife?.hunt?.beaters?.day, {
      timeout: 30_000,
    })
    .toBe(july + 1);
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);
  expect(dateOfDayIndex(july).month).toBe(7);
});

test('divoká zvěř ve scéně: modely se načtou a klik na zvíře otevře panel druhu', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const { seat: s } = await newPlayer(page, 'divoka');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  // ves dostane zvěř při načtení (převod stavu) – scéna ji vykreslí po dalším dotazu
  await expect
    .poll(async () => (await villageState(s.settlementId)).wildlife !== undefined)
    .toBe(true);
  // zvěř chodí jen kolem postavené vsi – obydlí hotové (jako ho uloží server)
  await writeVillageState(
    s.settlementId,
    withBuiltFirstDwelling(await villageState(s.settlementId)),
  );
  // modely testy jinak přerušují (beforeEach) – modely zvěře pustit, ostatní dál ne
  await page.unroute('**/models/**');
  await page.route('**/models/**', (route) =>
    route.request().url().includes('/models/fauna/wild-') ? route.continue() : route.abort(),
  );
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 60_000 });
  await pollVillage(page);
  // zvěř se naplánuje hned, modely se načtou až se zvěří v záběru – kamera k první skupině
  // (bývá u lesa mimo výchozí záběr) – jelení nebo prasata, vzácní (vlci, medvěd) nemusí být vidět
  await expect
    .poll(() => page.evaluate(() => window.__bohemiaE2E?.wildAnimals?.().groups.length ?? 0), {
      timeout: 60_000,
    })
    .toBeGreaterThan(0);
  await page.evaluate(() => {
    const groups = window.__bohemiaE2E!.wildAnimals!().groups;
    const first = groups.find((g) => g.species === 'deer' || g.species === 'boar') ?? groups[0]!;
    window.__bohemiaE2E!.moveCameraTo!(first.x, first.z);
  });
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          // meshe : všechny připravené : kusy vidět
          const wild = window.__bohemiaE2E!.wildAnimals!();
          const ready = wild.meshes.every((m) => m.ready);
          return `${wild.meshes.length}:${ready}:${wild.animals.length}`;
        }),
      { timeout: 60_000 },
    )
    .toMatch(/^[1-9]\d*:true:[1-9]/);
  const panel = page.getByTestId('selection-panel');
  await expect
    .poll(
      async () => {
        // zvíře chodí – poloha těsně před kliknutím
        const point = await page.evaluate(() => {
          const hooks = window.__bohemiaE2E!;
          for (const a of hooks.wildAnimals!().animals) {
            const p = hooks.projectToScreen!(a.x, a.z);
            if (p && p.x > 20 && p.y > 20 && p.x < innerWidth - 20 && p.y < innerHeight - 160) {
              return p;
            }
          }
          return null;
        });
        if (!point) return null;
        await page.mouse.move(point.x - 3, point.y - 6);
        await page.mouse.click(point.x, point.y - 6);
        // klik před příchodem stavu vsi nic nevybere a panel chybí – čekání na něj by
        // zablokovalo další kolo s novým klikem (jako výběr obydlí v testu bourání)
        return panel.getAttribute('data-kind', { timeout: 1_000 }).catch(() => null);
      },
      { timeout: 30_000 },
    )
    .toBe('wildlife');
  await expect(panel.getByTestId('wildlife-level')).toBeVisible();
  expect(errors).toEqual([]);
});

test('díl pole ukáže škodu zvěře letos', async ({ page }) => {
  const { seat: s } = await newPlayer(page, 'zver');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  await page.keyboard.press('c');
  await confirmPlacement(page, { kind: 'squares', cells: spots.cells });
  await expect.poll(async () => (await villageState(s.settlementId)).fields.length).toBe(1);

  // Ves se zvěří (převod při načtení) a škoda letos na všech dílech pole
  const withParts = withBuiltFirstDwelling(await villageState(s.settlementId));
  await expect
    .poll(async () => (await villageState(s.settlementId)).wildlife !== undefined)
    .toBe(true);
  const state = withParts;
  state.wildlife = (await villageState(s.settlementId)).wildlife!;
  const ids = state.parts.map((p) => p.id);
  state.wildlife.damage = {
    fromDay: state.lastDay - 20,
    risk: ids.map((partId) => ({ partId, weightHa: 0.01, edgeM: 80 })),
    parts: Object.fromEntries(ids.map((id) => [String(id), { share: 0.12, kg: 30 }])),
    topPartId: ids[0] ?? null,
    totalKg: 30 * ids.length,
  };
  await writeVillageState(s.settlementId, state);
  await pollVillage(page);

  await page.mouse.move(640, 360);
  await page.keyboard.press('r');
  const fieldCenter = tileCenterWorld(s.landscape, spots.cells[0]!.x, spots.cells[0]!.y);
  const panel = page.getByTestId('selection-panel');
  await expect
    .poll(
      async () => {
        const point = await page.evaluate(
          (p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z),
          fieldCenter,
        );
        if (!point) return null;
        await page.mouse.move(point.x - 3, point.y);
        await page.mouse.click(point.x, point.y);
        // klik před příchodem stavu vsi nic nevybere a panel chybí – čekání na něj by
        // zablokovalo další kolo s novým klikem (jako výběr obydlí v testu bourání)
        return panel.getAttribute('data-kind', { timeout: 1_000 }).catch(() => null);
      },
      { timeout: 30_000 },
    )
    .toBe('field-part');
  await expect(panel.getByTestId('selection-damage')).toHaveText('12 %');
  await expect(panel.getByTestId('selection-damage')).toHaveAttribute('data-alert', 'true');
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);

  // Opustit díl a vrátit ho do osevu (fields.md – Opuštěný díl): nezaložený díl opustit nejde,
  // založený přepínač opustí (svítí) a vrátí.
  const abandon = panel.getByTestId('abandon-part');
  await expect(abandon).toBeDisabled();
  const founded = await villageState(s.settlementId);
  for (const p of founded.parts) {
    p.foundingDone = p.foundingCost;
    p.state = 'ready';
  }
  founded.constructions = founded.constructions.filter((c) => c.kind !== 'field');
  await writeVillageState(s.settlementId, founded);
  await pollVillage(page);
  await expect(abandon).toBeEnabled({ timeout: 20_000 });
  await expect(abandon).toHaveAttribute('aria-pressed', 'false');
  await abandon.click();
  await expect(abandon).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });
  await expect
    .poll(async () => (await villageState(s.settlementId)).parts.filter((p) => p.abandoned).length)
    .toBe(1);
  await expect(abandon).toBeEnabled();
  await abandon.click();
  await expect(abandon).toHaveAttribute('aria-pressed', 'false', { timeout: 20_000 });
  await expect
    .poll(async () => (await villageState(s.settlementId)).parts.some((p) => p.abandoned))
    .toBe(false);
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);
});

test('vývojový režim: vynucené sucho – ikona na liště, upozornění a ochrana dílu', async ({
  page,
}) => {
  const { email, seat: s } = await newPlayer(page, 'pohromy');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  await page.keyboard.press('c');
  await confirmPlacement(page, { kind: 'squares', cells: spots.cells });
  await expect.poll(async () => (await villageState(s.settlementId)).fields.length).toBe(1);
  // bez vývojového režimu není v nabídce Vývojářské menu a průběh přeskoku se nedá číst
  const plainMenu = await openGameMenu(page);
  await expect(plainMenu.getByRole('button', { name: 'Vývojářské menu' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(plainMenu).toHaveCount(0);
  expect((await page.request.get('/api/dev/skip-progress')).status()).toBe(403);
  await query('UPDATE "user" SET dev_mode = true WHERE email = $1', [email]);
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 60_000 });
  // s ním ano – žádný přeskok neběží (Route Handler, ne server action – nečeká za přeskokem)
  const idle = await page.request.get('/api/dev/skip-progress');
  expect(idle.status()).toBe(200);
  expect(await idle.json()).toEqual({ progress: null });

  // Kruté sucho letos – upozornění je vidět až od 1. 5., proto se v e2e světě skáče po měsících; vynutí se
  // znovu po každém skoku (skok přes Nový rok by ho jinak nechal v loňsku).
  const notice = page.locator('[data-testid="village-notice"][data-kind="drought"]');
  await openDevTime(page);
  const skip = page.getByTestId('dev-skip-month');
  for (let i = 0; i < 14; i++) {
    const menu = await openGameMenu(page);
    await menu.getByRole('button', { name: 'Vývojářské menu' }).click();
    await page.getByTestId('dev-force-drought').click();
    // nabídka se po vynucení sama zavře, až server doběhne
    await expect(menu).toHaveCount(0, { timeout: 60_000 });
    if ((await notice.count()) > 0) break;
    await openDevTime(page);
    await skip.click();
    await expect(skip).toBeEnabled({ timeout: 60_000 });
    if ((await notice.count()) > 0) break;
  }
  await expect(notice).toHaveText('Sucho – nejvíc trpí pole bez stromů');
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);
  const state = await villageState(s.settlementId);
  expect(Object.values(state.disasters?.override?.weather ?? {})).toContainEqual({
    summer: 'drought',
  });

  // Panel dílu ukáže ochranu dílu (lístky 0–4).
  await page.mouse.move(640, 360);
  await page.keyboard.press('r');
  const fieldCenter = tileCenterWorld(s.landscape, spots.cells[0]!.x, spots.cells[0]!.y);
  const panel = page.getByTestId('selection-panel');
  await expect
    .poll(
      async () => {
        const point = await page.evaluate(
          (p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z),
          fieldCenter,
        );
        if (!point) return null;
        await page.mouse.move(point.x - 3, point.y);
        await page.mouse.click(point.x, point.y);
        // klik před příchodem stavu vsi nic nevybere a panel chybí – čekání na něj by
        // zablokovalo další kolo s novým klikem (jako výběr obydlí v testu bourání)
        return panel.getAttribute('data-kind', { timeout: 1_000 }).catch(() => null);
      },
      { timeout: 30_000 },
    )
    .toBe('field-part');
  await expect(panel.getByTestId('selection-protection')).toHaveText(/^[0-4]$/);
});

test('správce vsi – zapnutí a vypnutí přepínačem v seznamu vsí, ikona u jména', async ({
  page,
}) => {
  const { seat: s } = await newPlayer(page, 'spravce');
  await found(page, villageSpots(s.landscape).dwelling);
  const badge = page.getByTestId('steward-badge');
  // správce je ve vsi založené hráčem vypnutý – u jména ikona není
  await expect(badge).toHaveCount(0);

  await page.getByTestId('village-name').click();
  const toggle = page.getByTestId('village-steward-toggle').first();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(badge).toBeVisible();
  expect((await villageState(s.settlementId)).steward?.on).toBe(true);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(badge).toHaveCount(0);
  expect((await villageState(s.settlementId)).steward?.on).toBe(false);
});

test('správce jiné vsi ze seznamu – pohled zůstane na zobrazené vsi', async ({ page }) => {
  const { seat: s } = await newPlayer(page, 'spravce2');
  await found(page, villageSpots(s.landscape).dwelling);
  const two = await villageOnNextMap(s.settlementId, 'Budeč', { own: true });
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 60_000 });
  const name = page.getByTestId('village-name');
  const first = suggestVillageName(s.seed);
  await expect(name).toHaveText(first, { timeout: 30_000 });

  // zapnutí správce u druhé vsi (zobrazená je první) nepřepne pohled
  await name.click();
  const toggle = page
    .getByTestId('village-list')
    .locator(`[data-village="${two.id}"]`)
    .getByTestId('village-steward-toggle');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(name).toHaveText(first);
  await expect(page.getByTestId('steward-badge')).toHaveCount(0);
});

test('hráč zboří obydlí – lidé bydlí dočasně jinde – a opustí a vrátí ohradu', async ({ page }) => {
  const { seat: s } = await newPlayer(page, 'bourani');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);
  // obydlí A s mladým párem a prázdné obydlí B vedle dvorce zakladatelů (demolition.md – Obydlí)
  const [homeA, homeB] = freeHomes(s.landscape, spots.dwelling, [spots.dwelling], 2);
  const village: PlacementVillage = {
    dwellings: [spots.dwelling, homeA!, homeB!].map((position) => ({ type: 'zemnice', position })),
    constructions: [],
    parts: [],
  };
  const tile = tileOfWorldPoint(s.landscape, spots.dwelling.x, spots.dwelling.z)!;
  const cell = [3, 4, 5, 6, 7]
    .flatMap((r) => [
      { x: tile.x + r, y: tile.y },
      { x: tile.x - r, y: tile.y },
      { x: tile.x, y: tile.y + r },
      { x: tile.x, y: tile.y - r },
    ])
    .find((c) => penSquaresFromCells(s.landscape, village, [c], 'sheep').check.ok);
  expect(cell).toBeDefined();
  await page.keyboard.press('o');
  await page.getByTestId('build-grid').getByRole('button', { name: 'Ohrada ovcí' }).click();
  await confirmPlacement(page, { kind: 'squares', cells: [cell!], variant: 'sheep' });
  await expect.poll(async () => (await villageState(s.settlementId)).pens?.length ?? 0).toBe(1);

  const state = withBuiltFirstDwelling(await villageState(s.settlementId));
  const ids = [homeA!, homeB!].map((position) => {
    const id = state.nextId++;
    state.dwellings.push({ id, type: 'zemnice', builtDay: state.lastDay, condition: 1, position });
    return id;
  });
  // dvorec bez druhé manželky vojvody a jejích synů (6 ze 6 míst) – přeplněný dvorec (9 zakladatelů
  // v zemnici o 6 místech – lord.md, Zakladatelé) by ji se syny nastěhoval do prázdného B a její
  // dům by pak hostil lidi z B (B by šlo zbourat)
  const secondWifeId = state.people.find((p) => p.line && p.motherId && !p.mainWifeSon)!.motherId;
  state.people = state.people.filter((p) => p.id !== secondWifeId && p.motherId !== secondWifeId);
  const adultBorn = state.lastDay - Math.ceil(20 * 365.25);
  // manželé – svobodná žena by si mohla vzít svobodného syna vojvody a odejít z páru
  const husband = state.nextId++;
  const wife = state.nextId++;
  state.people.push(
    { id: husband, bornDay: adultBorn, dwellingId: ids[0]!, sex: 'male', spouseId: wife },
    { id: wife, bornDay: adultBorn, dwellingId: ids[0]!, sex: 'female', spouseId: husband },
  );
  const pen = state.pens![0]!;
  pen.builtDay = state.lastDay;
  state.constructions = state.constructions.filter((c) => c.kind !== 'pen');
  state.storesKg = 1500;
  await writeVillageState(s.settlementId, state);
  await pollVillage(page);
  await page.keyboard.press('r');

  const panel = page.getByTestId('selection-panel');
  const select = async (at: Position, kind: string): Promise<void> => {
    await expect
      .poll(
        async () => {
          const point = await page.evaluate(
            (p) => window.__bohemiaE2E!.projectToScreen!(p.x, p.z),
            at,
          );
          if (!point) return null;
          await page.mouse.move(point.x - 3, point.y);
          await page.mouse.click(point.x, point.y);
          // pollVillage na odpověď nečeká – klik před příchodem zapsaného stavu nic nevybere
          // a panel chybí; čekání na něj by zablokovalo další kolo s novým klikem
          return panel.getAttribute('data-kind', { timeout: 1_000 }).catch(() => null);
        },
        { timeout: 30_000 },
      )
      .toBe(kind);
  };

  // Zbourat obydlí A: pár se nastěhuje do prázdného B, z A je staveniště bourání (jen Zrušit)
  await select(homeA!, 'dwelling');
  await expect(panel.getByTestId('selection-occupants')).toHaveText('2/6', { timeout: 20_000 });
  // obydlí se neopouští (Martin 12. 12. 2026) – Rozebrat a Zapálit (demolition.md – Rozebrat
  // a Zapálit)
  await expect(panel.getByTestId('structure-abandon')).toHaveCount(0);
  await expect(panel.getByTestId('structure-burn')).toBeEnabled();
  await panel.getByTestId('structure-demolish').click();
  await expect
    .poll(async () => {
      const saved = await villageState(s.settlementId);
      return {
        inB: saved.people.filter((p) => p.dwellingId === ids[1]).length,
        demolitions: saved.constructions.filter((c) => c.kind === 'demolition').length,
      };
    })
    .toEqual({ inB: 2, demolitions: 1 });
  await expect(panel.getByTestId('cancel-construction')).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByTestId('structure-demolish')).toHaveCount(0);
  await expect(panel.getByTestId('selection-demolition')).toBeVisible();

  // Pár z A se nastěhoval do prázdného B (demolition.md – Obydlí) – B pak opustit ani zbourat
  // nejde (dvorec nehostí, A se bourá), důvod u kurzoru
  await select(homeB!, 'dwelling');
  await expect(panel.getByTestId('selection-occupants')).toHaveText('2/6', { timeout: 20_000 });
  const demolish = panel.getByTestId('structure-demolish');
  await expect(demolish).toBeDisabled();
  await demolish.hover({ force: true });
  await expect(
    panel
      .locator('span.tooltip-host', { has: page.getByTestId('structure-demolish') })
      .getByTestId('rights-reason'),
  ).toHaveText(/Obyvatelé nemají kam jít/);

  // Ohrada: Opustit → Vrátit
  await select({ x: pen.x, z: pen.z, rotation: 0 }, 'pen');
  await panel.getByTestId('structure-abandon').click();
  await expect
    .poll(async () => (await villageState(s.settlementId)).pens![0]!.disusedDay !== undefined)
    .toBe(true);
  const restore = panel.getByTestId('structure-restore');
  await expect(restore).toBeEnabled({ timeout: 20_000 });
  await restore.click();
  await expect
    .poll(async () => (await villageState(s.settlementId)).pens![0]!.disusedDay)
    .toBeUndefined();
  await expect(panel.getByTestId('structure-abandon')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);
});

test('panel Kronika – ikona v liště otevře kroniku vsi se zápisem o založení', async ({ page }) => {
  const { seat: s } = await newPlayer(page, 'kronika');
  await found(page, villageSpots(s.landscape).dwelling);
  const name = suggestVillageName(s.seed);

  // kniha v liště (web-ui.md – Kniha) – bez nepřečtených upozornění a čekajících věcí rodu otevře
  // první záložku zleva, Upozornění; Kronika je hned za ní
  const toggle = page.getByTestId('book-toggle');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('book-tab-notices')).toHaveAttribute('aria-selected', 'true');
  await openBook(page, 'chronicle');
  const book = page.getByTestId('book-panel');
  const panel = page.getByTestId('chronicle-panel');
  const founded = panel.locator('[data-testid="chronicle-entry"][data-kind="village-founded"]');
  await expect(founded).toHaveText(new RegExp(`Osadníci založili ves ${name}\\.`));
  // nejnovější rok nahoře, ves stojí první rok – starší stránka není
  await expect(panel.getByTestId('chronicle-year').first()).toHaveAttribute('data-year', /^\d+$/);
  await expect(panel.getByTestId('chronicle-older')).toHaveCount(0);

  // snímek knihy (jen s E2E_SHOTS_DIR)
  if (process.env['E2E_SHOTS_DIR']) {
    await page.screenshot({ path: `${process.env['E2E_SHOTS_DIR']}/book-shot.png` });
  }
  // kniha je samostatná obrazovka: krajina pod ní stojí; kliknutí na stůl mimo ni knihu zavře, Esc zavře znovu otevřenou kroniku
  const box = (await book.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThan(2);
  await page.getByTestId('book-backdrop').click({ position: { x: 4, y: 100 } });
  await expect(book).toHaveCount(0);
  await toggle.click();
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(book).toHaveCount(0);
  // záložky: Svět a Upozornění vystřídají Kroniku, znovu otevřená kniha ukáže naposledy otevřenou
  await openBook(page, 'world');
  await expect(page.getByTestId('world-panel')).toBeVisible();
  await expect(panel).toHaveCount(0);
  await page.keyboard.press('Escape');
  await toggle.click();
  await expect(page.getByTestId('book-tab-world')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  // zkratka J (popisek záložky „Kronika [J]“) otevře knihu na Kronice a druhým stiskem ji zavře;
  // U přepne na Upozornění
  await page.keyboard.press('j');
  await expect(panel).toBeVisible();
  await page.keyboard.press('j');
  await expect(book).toHaveCount(0);
  await page.keyboard.press('j');
  await page.keyboard.press('u');
  await expect(page.getByTestId('notices-panel')).toBeVisible();
  await expect(panel).toHaveCount(0);
  await page.keyboard.press('u');
  await expect(book).toHaveCount(0);
  // s vybraným pánem ve scéně Esc napřed zavře knihu (i na záložce Vazalové) a výběr
  // zůstane; druhé Esc výběr zruší
  const lordId = (await villageState(s.settlementId)).dynasty!.lordId!;
  await page.waitForFunction(() => typeof window.__bohemiaE2E?.selectPerson === 'function');
  await page.evaluate((id) => window.__bohemiaE2E!.selectPerson!(id), lordId);
  const selection = page.getByTestId('selection-panel');
  await expect(selection).toHaveAttribute('data-kind', 'person', { timeout: 30_000 });
  await openBook(page, 'vassals');
  await expect(page.getByTestId('house-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(book).toHaveCount(0);
  await expect(selection).toHaveAttribute('data-kind', 'person');
  await page.keyboard.press('Escape');
  await expect(selection).toHaveCount(0);

  // trvalý stav vsi z upozornění v kronice s dnem začátku (absence.md – Upozornění vsi do kroniky)
  await changeVillageState(s.settlementId, (v) => ({
    ...v,
    chronicle: [...v.chronicle, { day: v.lastDay, kind: 'notice-began', notice: 'no-charcoal' }],
  }));
  await page.waitForFunction(() => typeof window.__bohemiaE2E?.pollVillage === 'function');
  await openBook(page, 'chronicle');
  const began = panel.locator('[data-testid="chronicle-entry"][data-kind="notice-began"]');
  // Jeden dotaz nestačí: dotaz během běžícího dopočtu téže vsi a dne (dotaz po založení, panel
  // rodu) dostane jeho výsledek sestavený před zápisem (`exclusivePlayerShared`) a během akce se
  // dotaz vynechá – ptát se znovu, dokud záznam nepřijde.
  await expect
    .poll(
      async () => {
        await pollVillage(page);
        return began.count();
      },
      { timeout: 60_000, intervals: [1_000] },
    )
    .toBeGreaterThan(0);
  await expect(began).toHaveText(/Kovář nemá uhlí\./);
});

test('záložka Kontakt – hráč napíše zprávu provozovateli, vidí potvrzení a zpráva je v databázi', async ({
  page,
}) => {
  const { email, seat: s } = await newPlayer(page, 'kontakt');
  await found(page, villageSpots(s.landscape).dwelling);
  await openBook(page, 'contact');
  const field = page.getByTestId('contact-message');
  // psaní do pole nespouští zkratky knihy (J Kronika, U Upozornění, šipky listují) ani ji nezavře
  await field.click();
  await field.press('KeyJ');
  await field.press('KeyU');
  await field.press('ArrowLeft');
  await field.press('ArrowRight');
  await expect(field).toHaveValue('ju');
  await expect(page.getByTestId('book-tab-contact')).toHaveAttribute('aria-selected', 'true');
  // prázdná zpráva se neodešle
  await field.fill('   ');
  await page.getByTestId('contact-send').click();
  await expect(page.getByTestId('contact-error')).toHaveText('Napiš zprávu.');
  await field.fill('  Dobrý den, u potoka mi zmizel most.  ');
  await page.getByTestId('contact-send').click();
  await expect(page.getByTestId('contact-sent')).toHaveText('Zpráva odeslána.');
  await expect(field).toHaveCount(0);
  expect(
    await query(
      `SELECT m.body FROM contact_message m JOIN "user" u ON u.id = m.player_id WHERE u.email = $1`,
      [email],
    ),
  ).toEqual([{ body: 'Dobrý den, u potoka mi zmizel most.' }]);
});

/** Počká, až se načtou všechny ikony v `scope` (chybějící soubor má `naturalWidth` 0 – test spadne). */
async function iconsLoaded(scope: Locator): Promise<void> {
  await expect
    .poll(() =>
      scope
        .locator('img')
        .evaluateAll((imgs) =>
          (imgs as HTMLImageElement[]).every((img) => img.complete && img.naturalWidth > 0),
        ),
    )
    .toBe(true);
}

test('křest rodu – tlačítko u vojvody, potvrzení, zápis v kronice a kříž „Křesťan“ v panelu', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email, seat: s } = await newPlayer(page, 'krest');
  await found(page, villageSpots(s.landscape).dwelling);
  const houseOf = (): Promise<{ known: number | null; baptized: number | null }[]> =>
    query(
      `SELECT h.christianity_known_year AS known, h.baptized_day AS baptized
         FROM house h JOIN "user" u ON u.id = h.player_id
        WHERE u.email = $1 AND h.ended_at IS NULL`,
      [email],
    );
  expect((await houseOf())[0]?.baptized ?? null).toBeNull();

  // rod se o křesťanství dozvěděl – bez toho tlačítko není
  await query(
    `UPDATE house SET christianity_known_year = 520
      WHERE ended_at IS NULL AND player_id = (SELECT id FROM "user" WHERE email = $1)`,
    [email],
  );
  // Otisk pohledu rod nezahrnuje (village-stamp.ts): pohled sestavený před změnou rodu (běžný
  // dotaz do 5 s po založení) by další dotazy vracely „beze změny“ a tlačítko by nepřišlo.
  // Zápis vsi zvedne verzi – další dotaz sestaví pohled znovu, už se změněným rodem.
  await changeVillageState(s.settlementId, (v) => v);
  const lordId = (await villageState(s.settlementId)).dynasty!.lordId!;
  await page.waitForFunction(() => typeof window.__bohemiaE2E?.pollVillage === 'function', null, {
    timeout: 120_000,
  });
  const selection = page.getByTestId('selection-panel');
  const button = selection.getByTestId('selection-person-baptize');
  // dotaz na ves a znovu výběr vojvody, dokud se v panelu nezobrazí tlačítko (pohled vsi se
  // po přímé změně rodu v DB obnoví až dotazem)
  await expect
    .poll(
      async () => {
        await pollVillage(page);
        await page.evaluate((id) => window.__bohemiaE2E!.selectPerson!(id), lordId);
        return button.isVisible();
      },
      { timeout: 90_000, intervals: [1_500] },
    )
    .toBe(true);
  await expect(button).toHaveAttribute('aria-label', 'Nechat se pokřtít');
  await expect(selection.getByTestId('selection-person-christian')).toHaveCount(0);

  await button.click();
  const dialog = page.getByTestId('baptize-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('baptize-warning')).toHaveText(
    'Křest nejde vzít zpět. Vedlejší manželky budou propuštěny.',
  );
  // ikony okna se načtou, než se udělá snímek – server mezitím dopočítává ves a obrázky přijdou
  // později (snímek hned po otevření měl obě tlačítka prázdná); chybějící soubor = naturalWidth 0
  await iconsLoaded(dialog);
  await page.screenshot({ path: test.info().outputPath('krest-dialog.png'), scale: 'css' });
  await dialog.getByTestId('baptize-confirm').click();
  await expect(dialog).toHaveCount(0);

  // křest se zapíše hned, tlačítko zmizí
  await expect.poll(async () => (await houseOf())[0]?.baptized ?? null).not.toBeNull();
  await expect(button).toHaveCount(0);

  // ves vojvody je pokřtěná hned (D76), kronika nese jméno vojvody (D77)
  const entry = page
    .getByTestId('chronicle-panel')
    .locator('[data-testid="chronicle-entry"][data-kind="lord-baptized"]');
  await openBook(page, 'chronicle');
  await expect
    .poll(
      async () => {
        await pollVillage(page);
        return entry.count();
      },
      { timeout: 120_000, intervals: [2_000] },
    )
    .toBeGreaterThan(0);
  await expect(entry).toHaveText(/^Vojvoda( \S+)? se dal pokřtít\.$/);
  // kniha se zavře křížkem – Esc ji tady (po křtu, s vybraným vojvodou) nezavřel, viz web-ui.md – Kniha
  await page.getByTestId('book-close').click();
  await expect(page.getByTestId('book-panel')).toHaveCount(0);
  await page.evaluate((id) => window.__bohemiaE2E!.selectPerson!(id), lordId);
  const christian = selection.getByTestId('selection-person-christian');
  await expect(christian).toBeVisible();
  await christian.hover();
  await expect(page.getByRole('tooltip').filter({ hasText: 'Křesťan' }).first()).toBeVisible();
  await iconsLoaded(christian);
  await page.screenshot({ path: test.info().outputPath('krest-panel.png'), scale: 'css' });
});

import { test, expect, type Page } from '@playwright/test';
import {
  FORT_GATE_LOW,
  checkFortificationPlacement,
  finishFortification,
  fortSections,
  fortSegments,
  fortificationOutline,
  obstacleStatus,
  obstaclesOf,
  outlineOf,
  outlinePointAt,
  placementVillageOf,
  proposeFortification,
  removeGate,
  startFortification,
  startSectionDemolition,
  villageFortifications,
  type Landscape,
  type Road,
  type VillageState,
} from '@bohemia/game';
import { useUniqueClientIp } from './helpers';
import { fortLineBend } from '../lib/fort-bend';
import { fortSectionSpans } from '../lib/fort-sections';
import {
  found,
  newPlayer,
  pollVillage,
  readyScene,
  villageSpots,
  villageState,
  withBuiltFirstDwelling,
  writeVillageState,
} from './village-helpers';

// Opevnění v rozhraní (fortifications.md – Obvod, Rozhraní): hráč v mřížce staveb otevře
// rozcestník a vybere palisádu – hra navrhne obvod s body kolem jádra vsi. Hráč bod táhne (cena
// u kurzoru se mění), klik na obvod přidá bod, Ctrl + klik ho ubere, ikona kladiva položí; brány
// vzniknou na cestě a dvojklik na obvod ukáže panel celého opevnění s délkou a branami. Posun
// bodu přes zemnici ukáže důvod a červené místo problému, Esc návrh zahodí. Výběr a zboření úseku
// (fortifications.md – Rozhraní, Úseky; demolition.md – Opevnění): klik na bránu vybere bránu,
// klik na obvod zvýrazní úsek mezi okraji bran a ukáže jeho délku, dvojklik celé opevnění, Rozebrat a Zapálit
// založí bourání, po dokončení je úsek mezera.

test.beforeEach(async ({ context, page }) => {
  await useUniqueClientIp(context);
  // snímky zboření (FORT_DEMOLISH_SHOT) s modely plotu, jinak bez nich (rychlejší kreslení)
  if (!process.env.FORT_DEMOLISH_SHOT) await page.route('**/models/**', (route) => route.abort());
});

test.describe.configure({ timeout: 180_000 });

type Pt = readonly [number, number];

/** Bod krajiny na obrazovce (CSS px). */
async function screenOf(page: Page, p: Pt): Promise<{ x: number; y: number }> {
  const point = await page.evaluate(
    (q) => window.__bohemiaE2E!.projectToScreen!(q[0], q[1]),
    p as [number, number],
  );
  expect(point).not.toBeNull();
  return point!;
}

/** Body návrhu, který hráč upravuje (prázdné – návrh ještě není). */
async function fortPoints(page: Page): Promise<Pt[]> {
  return page.evaluate(() => window.__bohemiaE2E!.fortPoints?.() ?? []);
}

/** Táhne bod `from` do `to` (stisk, tah, puštění – jako trackpad). */
async function drag(page: Page, from: Pt, to: Pt): Promise<void> {
  const a = await screenOf(page, from);
  const b = await screenOf(page, to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 5 });
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
}

/** Do kolika m od zemnice ves v testu nemá skalní výchozy (návrh obvodu i kreslené čáry). */
const NO_OUTCROP_M = 200;

/**
 * Hráč se zemnicí, pevnou cestou přes její střed (z západu na východ) a kládami; pohled na ves
 * oddálený, ať je obvod celý v záběru. Vrátí stav a střed zemnice. Krajina sídla má při každém
 * běhu jiný seed (`seeds()` serveru je náhoda), takže navržený obvod občas trefil skalní výchoz
 * („Stojí tu skalní výchoz“) – výchozy kolem zemnice jsou proto ve stavu vsi odstraněné
 * (`clearedObstacles`; platí pro server i prohlížeč).
 */
async function villageWithRoad(
  page: Page,
  name: string,
): Promise<{
  settlementId: string;
  state: VillageState;
  home: Pt;
  landscape: Landscape;
  showVillage: () => Promise<void>;
}> {
  const { seat: s } = await newPlayer(page, name);
  await found(page, villageSpots(s.landscape).dwelling);
  const state = withBuiltFirstDwelling(await villageState(s.settlementId));
  state.woodLogs = 600;
  const d = state.dwellings[0]!;
  const sq = d.plot?.square;
  const home: Pt = sq ? [sq.x, sq.z] : [d.position.x, d.position.z];
  const road: Road = {
    id: state.nextId++,
    points: [
      { x: home[0] - 60, z: home[1] },
      { x: home[0] + 60, z: home[1] },
    ],
    bornDay: state.lastDay,
    grade: 'improved',
    traffic: [],
    spots: [],
  };
  state.roads = { ...(state.roads ?? { roads: [] }), roads: [road] } as VillageState['roads'];
  const layer = obstaclesOf(s.landscape);
  const kinds = obstacleStatus(undefined);
  const cleared = new Set((state.clearedObstacles ?? []).map((c) => c.id));
  for (let i = 0; i < layer.count; i++) {
    if (kinds.kindOf(layer, i) !== 'outcrop' || cleared.has(layer.id[i]!)) continue;
    if (Math.hypot(layer.x[i]! - home[0], layer.z[i]! - home[1]) > NO_OUTCROP_M) continue;
    (state.clearedObstacles ??= []).push({ id: layer.id[i]!, day: state.lastDay });
  }
  await writeVillageState(s.settlementId, state);
  await pollVillage(page);
  // kolečkem se oddálí (u okraje okna by se kamera posouvala) – kamera po zoomu ještě dojíždí
  const showVillage = async (): Promise<void> => {
    await page.keyboard.press('r');
    await page.mouse.move(640, 360);
    for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 400);
    await page.waitForTimeout(800);
  };
  await showVillage();
  // stejný návrh spočte i server (jádro) – v uložené vsi musí projít
  const proposal = proposeFortification(
    state,
    state.lastDay,
    s.landscape,
    obstaclesOf(s.landscape),
    'palisade',
    { x: home[0], z: home[1] },
  );
  expect(proposal.check.reason).toBeNull();
  return { settlementId: s.settlementId, state, home, landscape: s.landscape, showVillage };
}

/** P otevře rozcestník, palisáda spustí návrh; kurzor nad scénou ho ukáže. */
async function startPalisade(page: Page): Promise<Pt[]> {
  const grid = page.getByTestId('build-grid');
  await page.keyboard.press('p');
  await expect(grid).toHaveAttribute('data-group', 'fortification');
  await grid.getByRole('button', { name: 'Palisáda' }).click();
  await page.mouse.move(640, 360);
  await page.mouse.move(650, 365);
  // návrh vznikne až v dalším snímku s kurzorem nad krajinou – na vytíženém stroji trvá snímek
  // softwarového kreslení i několik sekund, výchozích 5 s nestačí
  await expect
    .poll(async () => (await fortPoints(page)).length, { timeout: 20_000 })
    .toBeGreaterThanOrEqual(4);
  return fortPoints(page);
}

/** Přiblíží ves – body obvodu jdou chytit a klik na obvod netrefí bod (kamera ještě dojíždí). */
async function closeUp(page: Page, home: Pt): Promise<void> {
  await page.evaluate(
    (p) => window.__bohemiaE2E!.moveCameraTo!(p[0], p[1]),
    home as [number, number],
  );
  await page.mouse.move(640, 300);
  for (let i = 0; i < 10; i++) {
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(1500);
}

/** Těžiště bodů. */
function centroid(points: readonly Pt[]): Pt {
  const n = points.length;
  return [points.reduce((s, p) => s + p[0], 0) / n, points.reduce((s, p) => s + p[1], 0) / n];
}

test('návrh palisády kolem vsi – tah bodu mění cenu, klik přidá a Ctrl + klik ubere bod, kladivo položí, brány na cestě, panel', async ({
  page,
}) => {
  // nejdelší test souboru – na vytíženém stroji (souběžné běhy z víc stromů) přes 180 s
  test.setTimeout(300_000);
  const { settlementId, state, home, landscape, showVillage } = await villageWithRoad(
    page,
    'opevneni',
  );
  const points = await startPalisade(page);
  await closeUp(page, home);
  const cost = page.getByTestId('placement-cost');
  await expect(cost.locator('[data-cost="labor"]')).toBeVisible({ timeout: 20_000 });
  await expect(cost.locator('[data-cost="refuge"]')).toBeVisible();
  const logsNow = async (): Promise<number> =>
    Number.parseInt((await cost.locator('[data-cost="logs"]').textContent()) ?? '', 10);
  const before = await logsNow();
  expect(before).toBeGreaterThan(30);

  // snímek obvodu s body (jen na požádání, menší výřez)
  const editShot = process.env.FORT_EDIT_SHOT;
  if (editShot) {
    await page.waitForTimeout(500);
    await page.screenshot({ path: editShot, clip: { x: 240, y: 110, width: 800, height: 500 } });
  }

  // klik doprostřed nejdelšího kusu obvodu přidá bod, Ctrl + klik ho zase ubere
  let longest = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length]!;
    const r = points[(longest + 1) % points.length]!;
    const l = points[longest]!;
    if (Math.hypot(q[0] - p[0], q[1] - p[1]) > Math.hypot(r[0] - l[0], r[1] - l[1])) longest = i;
  });
  const a = points[longest]!;
  const b = points[(longest + 1) % points.length]!;
  const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const at = await screenOf(page, mid);
  await page.mouse.click(at.x, at.y);
  await expect.poll(async () => (await fortPoints(page)).length).toBe(points.length + 1);
  const added = (await fortPoints(page))[longest + 1]!;
  const there = await screenOf(page, added);
  await page.keyboard.down('Control');
  await page.mouse.click(there.x, there.y);
  await page.keyboard.up('Control');
  await expect.poll(async () => (await fortPoints(page)).length).toBe(points.length);

  // tah bodu o 4 m ven – obvod i cena porostou. Návrh má u rohů oblouky s body po ≈ 4,5 m a tah
  // bodu uprostřed oblouku ohne obvod ostřeji než nejmenší poloměr palisády (fortifications.md –
  // Obvod) – cena zmizí a ukáže se důvod. Bod proto vybere kontrola jádra: po tahu projde a obvod
  // se prodlouží; z takových bod s nejdelšími kusy k sousedům.
  const laborNow = async (): Promise<number> =>
    Number.parseInt((await cost.locator('[data-cost="labor"]').textContent()) ?? '', 10);
  const laborBefore = await laborNow();
  const c = centroid(points);
  const outward = (p: Pt): Pt => {
    const len = Math.hypot(p[0] - c[0], p[1] - c[1]);
    return [p[0] + ((p[0] - c[0]) / len) * 4, p[1] + ((p[1] - c[1]) / len) * 4];
  };
  const village = placementVillageOf(state, state.lastDay);
  const obstacles = obstaclesOf(landscape);
  const lengthBefore = fortificationOutline(points, 'palisade')!.lengthM;
  const fits = (i: number): boolean => {
    const moved = points.map((p, k) => (k === i ? outward(p) : p));
    if ((fortificationOutline(moved, 'palisade')?.lengthM ?? 0) <= lengthBefore) return false;
    return checkFortificationPlacement(landscape, village, obstacles, moved, 'palisade').ok;
  };
  const piecesOf = (i: number): number =>
    [points[(i + points.length - 1) % points.length]!, points[(i + 1) % points.length]!].reduce(
      (sum, q) => sum + Math.hypot(q[0] - points[i]![0], q[1] - points[i]![1]),
      0,
    );
  const fitting = points.map((_, i) => i).filter(fits);
  expect(fitting.length).toBeGreaterThan(0);
  const pick = fitting.reduce((best, i) => (piecesOf(i) > piecesOf(best) ? i : best));
  const from = points[pick]!;
  const out = outward(from);
  await drag(page, from, out);
  await expect.poll(laborNow, { timeout: 10_000 }).toBeGreaterThan(laborBefore);
  expect(await logsNow()).toBeGreaterThanOrEqual(before);
  const moved = (await fortPoints(page))[pick]!;
  expect(Math.hypot(moved[0] - out[0], moved[1] - out[1])).toBeLessThan(2);

  // ikona kladiva položí – brány samy na obou průsečících cesty s obvodem
  await page.getByTestId('fort-confirm').click();
  await expect
    .poll(async () => (await villageState(settlementId)).fortifications?.length ?? 0, {
      timeout: 20_000,
    })
    .toBe(1);
  const fort = (await villageState(settlementId)).fortifications![0]!;
  expect(fort.kind).toBe('palisade');
  expect(fort.points).toHaveLength(points.length);
  expect(fort.gates).toHaveLength(2);
  await expect(page.getByTestId('fort-confirm')).toHaveCount(0);
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);

  // dvojklik na obvod vybere celé opevnění – panel ukáže délku a brány; bod pásu na západě
  // (0,75 m uvnitř)
  const outline = fortificationOutline(fort.points!, 'palisade')!;
  const west = outline.polyline.reduce((w, p) => (p[0] < w[0] ? p : w));
  await pollVillage(page);
  await showVillage();
  const panel = page.getByTestId('selection-panel');
  await expect
    .poll(
      async () => {
        const edge = await page.evaluate((p) => window.__bohemiaE2E!.projectToScreen!(p[0], p[1]), [
          west[0] + 0.75,
          west[1],
        ] as [number, number]);
        if (!edge) return null;
        await page.mouse.move(edge.x + 2, edge.y);
        await page.mouse.dblclick(edge.x, edge.y);
        // panel na vytíženém stroji naskočí i za několik sekund – další dvojklik až po nich
        return expect(panel)
          .toHaveAttribute('data-kind', 'fortification', { timeout: 5_000 })
          .then(
            () => 'fortification',
            () => null,
          );
      },
      { timeout: 60_000 },
    )
    .toBe('fortification');
  const length = Number.parseInt(
    (await panel.getByTestId('selection-fort-length').textContent()) ?? '',
    10,
  );
  expect(Math.abs(length - outline.lengthM)).toBeLessThan(2);
  await expect(panel.getByTestId('selection-fort-gates')).toHaveText('2');
  await expect(panel.getByTestId('selection-fort-progress')).toBeVisible();

  // snímek dev vsi s vybraným obvodem a otevřeným panelem (jen na požádání)
  const shot = process.env.FORT_UI_SHOT;
  if (shot) {
    await page.evaluate(
      (p) => window.__bohemiaE2E!.moveCameraTo!(p[0], p[1]),
      home as [number, number],
    );
    await page.mouse.move(640, 300);
    for (let i = 0; i < 6; i++) {
      await page.mouse.wheel(0, -300);
      await page.waitForTimeout(150);
    }
    await page.waitForTimeout(1500);
    await page.screenshot({ path: shot });
  }
});

// Hradba přes šíji (fortifications.md – Opevnění opřené o terén, Návrh hradby přes šíji; Martin
// 21. 12. 2026): Ctrl + klik na obvod mezi body ho rozpojí v otevřenou čáru; na louce nic
// neuzavírá – varování u kurzoru a cesta ven, postavit ale jde.
test('hráč postaví hradbu přes šíji – ikona Čára, kliky bodů, spojená čára svítí jako Obvod, tah za spojnici, varování „neuzavírá“ a cesta ven, kladivo položí otevřenou hradbu, panel', async ({
  page,
}) => {
  // nejdelší test souboru (dvojí kreslení čáry) – na vytíženém stroji trvala jen příprava vsi
  // a scény přes 200 s
  test.setTimeout(480_000);
  const { settlementId, home, showVillage } = await villageWithRoad(page, 'hradba-sije');
  const points = await startPalisade(page);
  await closeUp(page, home);
  const cost = page.getByTestId('placement-cost');
  await expect(cost.locator('[data-cost="labor"]')).toBeVisible({ timeout: 20_000 });
  const laborNow = async (): Promise<number> =>
    Number.parseInt((await cost.locator('[data-cost="labor"]').textContent()) ?? '', 10);
  const closedLabor = await laborNow();
  expect(await page.evaluate(() => window.__bohemiaE2E!.fortOpen?.())).toBe(false);
  // dvě ikony způsobu kreslení u kladiva – napřed svítí Obvod (hra ho navrhla)
  const loopMode = page.getByTestId('fort-mode-loop');
  const lineMode = page.getByTestId('fort-mode-line');
  await expect(loopMode).toHaveAttribute('aria-pressed', 'true');
  await expect(lineMode).toHaveAttribute('aria-pressed', 'false');
  await expect(lineMode).toHaveAttribute('aria-label', 'Čára od srázu k srázu');

  // ikona Čára: návrh zmizí, hra nic nenavrhuje – kladivo je zašedlé, dokud čára nemá 2 body
  await lineMode.click();
  await expect(lineMode).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(() => window.__bohemiaE2E!.fortOpen?.())).toBe(true);
  expect(await fortPoints(page)).toHaveLength(0);
  const confirm = page.getByTestId('fort-confirm');
  await expect(confirm).toHaveAttribute('aria-disabled', 'true');

  // hráč kliká jednotlivé body (místa tří sousedních bodů dřívějšího návrhu – louka u vsi);
  // každý klik přidá bod na konec čáry
  const targets = [points[0]!, points[1]!, points[2]!];
  const clickTargets = async (): Promise<Pt[]> => {
    for (const [i, target] of targets.entries()) {
      const at = await screenOf(page, target);
      await page.mouse.move(at.x - 3, at.y - 2);
      await page.mouse.click(at.x, at.y);
      await expect.poll(async () => (await fortPoints(page)).length).toBe(i + 1);
      if (i === 0) await expect(confirm).toHaveAttribute('aria-disabled', 'true');
    }
    const line = await fortPoints(page);
    line.forEach((p, i) => {
      expect(Math.hypot(p[0] - targets[i]![0], p[1] - targets[i]![1])).toBeLessThan(2);
    });
    expect(await page.evaluate(() => window.__bohemiaE2E!.fortOpen?.())).toBe(true);
    return line;
  };
  const closedLine = await clickTargets();

  // klik na první bod čáru spojí v obvod – svítí ikona Obvod (ikony ukazují, co editor drží)
  const first = await screenOf(page, closedLine[0]!);
  await page.mouse.move(first.x - 3, first.y - 2);
  await page.mouse.click(first.x, first.y);
  await expect.poll(() => page.evaluate(() => window.__bohemiaE2E!.fortOpen?.())).toBe(false);
  await expect(loopMode).toHaveAttribute('aria-pressed', 'true');
  await expect(lineMode).toHaveAttribute('aria-pressed', 'false');
  expect(await fortPoints(page)).toEqual(closedLine);
  // ikona Čára u obvodu začne novou prázdnou čáru
  await lineMode.click();
  await expect(lineMode).toHaveAttribute('aria-pressed', 'true');
  await expect(loopMode).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => page.evaluate(() => window.__bohemiaE2E!.fortOpen?.())).toBe(true);
  expect(await fortPoints(page)).toHaveLength(0);
  const drawn = await clickTargets();

  // čáru jde uchopit a ohnout: stisk a tažení na spojnici vloží bod a rovnou ho táhne
  const [p0, p1] = [drawn[0]!, drawn[1]!];
  const middle: Pt = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
  const c = centroid(points);
  const away = Math.hypot(middle[0] - c[0], middle[1] - c[1]) || 1;
  const pulled: Pt = [
    middle[0] + ((middle[0] - c[0]) / away) * 4,
    middle[1] + ((middle[1] - c[1]) / away) * 4,
  ];
  await drag(page, middle, pulled);
  await expect.poll(async () => (await fortPoints(page)).length).toBe(4);
  const bent = await fortPoints(page);
  expect(bent[0]).toEqual(drawn[0]);
  expect(bent[2]).toEqual(drawn[1]);
  expect(Math.hypot(bent[1]![0] - pulled[0], bent[1]![1] - pulled[1])).toBeLessThan(2);
  // Ctrl + klik vložený bod zase ubere
  const there = await screenOf(page, bent[1]!);
  await page.keyboard.down('Control');
  await page.mouse.click(there.x, there.y);
  await page.keyboard.up('Control');
  await expect.poll(async () => (await fortPoints(page)).length).toBe(3);
  expect(await fortPoints(page)).toEqual(drawn);

  // čára na louce nic neuzavírá: varování u kurzoru (ne chyba), cesta ven ve scéně, cena menší
  await page.mouse.move(640, 330);
  await page.mouse.move(646, 334);
  const reason = page.getByTestId('placement-reason');
  await expect(reason).toHaveText('Hradba ves neuzavírá – dá se obejít.', { timeout: 20_000 });
  await expect(reason).toHaveAttribute('data-tone', 'warning');
  await expect.poll(() => page.evaluate(() => window.__bohemiaE2E!.fortLeak?.() ?? 0)).toBe(1);
  expect(await page.evaluate(() => window.__bohemiaE2E!.paintProblems?.() ?? 0)).toBe(0);
  expect(await laborNow()).toBeLessThan(closedLabor);
  await expect(cost.locator('[data-cost="refuge"]')).toHaveCount(0);
  await expect(confirm).toHaveAttribute('aria-disabled', 'false');

  // snímek nakreslené čáry (jen na požádání, menší výřez)
  const lineShot = process.env.FORT_LINE_SHOT;
  if (lineShot) {
    await page.waitForTimeout(500);
    await page.screenshot({ path: lineShot, clip: { x: 240, y: 110, width: 800, height: 500 } });
  }

  // kladivo položí otevřenou hradbu – server body nechá (nebo obrátí, vnitřek vpravo ke dvorci)
  await confirm.click();
  await expect
    .poll(async () => (await villageState(settlementId)).fortifications?.length ?? 0, {
      timeout: 20_000,
    })
    .toBe(1);
  const fort = (await villageState(settlementId)).fortifications![0]!;
  expect(fort.open).toBe(true);
  expect(fort.kind).toBe('palisade');
  expect(fort.points).toHaveLength(3);
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);

  // dvojklik na čáru vybere celou hradbu – délka čáry a útočiště 0 (neuzavírá)
  const outline = fortificationOutline(fort.points!, 'palisade', true)!;
  const mid = outline.polyline[Math.floor(outline.polyline.length / 2)]!;
  await pollVillage(page);
  await showVillage();
  const panel = page.getByTestId('selection-panel');
  await expect
    .poll(
      async () => {
        const edge = await page.evaluate((p) => window.__bohemiaE2E!.projectToScreen!(p[0], p[1]), [
          mid[0],
          mid[1],
        ] as [number, number]);
        if (!edge) return null;
        await page.mouse.move(edge.x + 2, edge.y);
        await page.mouse.dblclick(edge.x, edge.y);
        return expect(panel)
          .toHaveAttribute('data-kind', 'fortification', { timeout: 5_000 })
          .then(
            () => 'fortification',
            () => null,
          );
      },
      { timeout: 60_000 },
    )
    .toBe('fortification');
  const length = Number.parseInt(
    (await panel.getByTestId('selection-fort-length').textContent()) ?? '',
    10,
  );
  expect(Math.abs(length - outline.lengthM)).toBeLessThan(2);
  await expect(panel.getByTestId('selection-fort-refuge-people')).toHaveText('0');
});

test('čára přes vodu se sama ohne – hra mezi dva body vloží body po stavitelném terénu', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const { state, home, landscape } = await villageWithRoad(page, 'hradba-ohyb');
  // místo na mapě: dva body na louce, mezi nimi voda, kolem které jde hradbu vést (jádro i web
  // počítají ze stejných funkcí)
  const village = placementVillageOf(state, state.lastDay);
  const half = (landscape.size * landscape.cellSizeM) / 2;
  const water: Pt[] = [];
  for (let y = 0; y < landscape.size; y++) {
    for (let x = 0; x < landscape.size; x++) {
      if (landscape.surface[y * landscape.size + x] !== 0) continue;
      water.push([(x + 0.5) * landscape.cellSizeM - half, (y + 0.5) * landscape.cellSizeM - half]);
    }
  }
  const far = (p: Pt): number => Math.hypot(p[0] - home[0], p[1] - home[1]);
  water.sort((p, q) => far(p) - far(q));
  let spot: { a: Pt; b: Pt; bent: Pt[] } | null = null;
  search: for (const w of water.slice(0, 400)) {
    for (const [dx, dz] of [
      [1, 0],
      [0, 1],
      [0.7071, 0.7071],
      [0.7071, -0.7071],
    ] as const) {
      const a: Pt = [w[0] - dx * 45, w[1] - dz * 45];
      const b: Pt = [w[0] + dx * 45, w[1] + dz * 45];
      const bent = fortLineBend(landscape, village, [a, b], 0, 'palisade');
      if (!bent || bent.length > 8) continue;
      const check = checkFortificationPlacement(
        landscape,
        village,
        obstaclesOf(landscape),
        bent.map(([x, z]): [number, number] => [x, z]),
        'palisade',
        undefined,
        undefined,
        undefined,
        true,
      );
      if (!check.ok) continue;
      spot = { a, b, bent: bent.map(([x, z]): Pt => [x, z]) };
      break search;
    }
  }
  test.skip(spot === null, 'Mapa testu nemá vodu, kterou jde hradbou obejít.');
  const { a, b, bent } = spot!;

  await startPalisade(page);
  await page.getByTestId('fort-mode-line').click();
  await expect.poll(() => page.evaluate(() => window.__bohemiaE2E!.fortOpen?.())).toBe(true);
  await page.evaluate((p) => window.__bohemiaE2E!.moveCameraTo!(p[0], p[1], 170), [
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
  ] as [number, number]);
  await page.waitForTimeout(1500);
  for (const [i, target] of [a, b].entries()) {
    const at = await screenOf(page, target);
    await page.mouse.move(at.x - 3, at.y - 2);
    await page.mouse.click(at.x, at.y);
    await expect
      .poll(async () => (await fortPoints(page)).length, { timeout: 20_000 })
      .toBeGreaterThan(i);
  }
  // mezi dva kliknuté body hra vložila body ohybu – čára vede kolem vody a kontrolou projde
  const line = await fortPoints(page);
  expect(line.length).toBeGreaterThan(2);
  expect(line.length).toBeLessThanOrEqual(bent.length + 3);
  expect(Math.hypot(line[0]![0] - a[0], line[0]![1] - a[1])).toBeLessThan(2);
  const end = line[line.length - 1]!;
  expect(Math.hypot(end[0] - b[0], end[1] - b[1])).toBeLessThan(2);
  await page.mouse.move(640, 200);
  await page.mouse.move(646, 204);
  const cost = page.getByTestId('placement-cost');
  await expect(cost.locator('[data-cost="labor"]')).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => window.__bohemiaE2E!.paintProblems?.() ?? 0)).toBe(0);
  await expect(page.getByTestId('fort-confirm')).toHaveAttribute('aria-disabled', 'false');

  // snímek čáry ohnuté kolem vody (jen na požádání, menší výřez)
  const bendShot = process.env.FORT_BEND_SHOT;
  if (bendShot) {
    await page.mouse.move(640, 330);
    for (let i = 0; i < 6; i++) {
      await page.mouse.wheel(0, -300);
      await page.waitForTimeout(150);
    }
    await page.waitForTimeout(1500);
    const tip = await screenOf(page, line[line.length - 1]!);
    await page.mouse.move(tip.x + 40, tip.y - 30);
    await page.mouse.move(tip.x + 44, tip.y - 32);
    await page.waitForTimeout(800);
    await page.screenshot({ path: bendShot, clip: { x: 240, y: 200, width: 800, height: 520 } });
  }
});

test('bod tažený přes zemnici – důvod u kurzoru, červené místo problému, kladivo zašedlé, Esc návrh zahodí', async ({
  page,
}) => {
  const { home } = await villageWithRoad(page, 'opevneni-problem');
  const points = await startPalisade(page);
  await closeUp(page, home);
  await expect(page.getByTestId('placement-cost').locator('[data-cost="labor"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByTestId('fort-confirm')).toHaveAttribute('aria-disabled', 'false');
  // nejsevernější bod do středu zemnice – obvod vede přes obydlí (nebo se ostře ohne či kříží)
  await drag(page, points[0]!, home);
  await expect(page.getByRole('status').filter({ hasText: /obydlí|ohyb|křížit/ })).toBeVisible({
    timeout: 20_000,
  });
  await expect
    .poll(() => page.evaluate(() => window.__bohemiaE2E!.paintProblems?.() ?? 0))
    .toBeGreaterThan(0);
  await expect(page.getByTestId('fort-confirm')).toHaveAttribute('aria-disabled', 'true');

  const shot = process.env.FORT_HINT_SHOT;
  if (shot) {
    await page.waitForTimeout(500);
    await page.screenshot({ path: shot, clip: { x: 240, y: 110, width: 800, height: 500 } });
  }

  // Esc návrh zahodí – žádné body ani kladivo
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('fort-confirm')).toHaveCount(0);
  await expect.poll(async () => (await fortPoints(page)).length).toBe(0);
});

test('brána, úsek a celé opevnění – klik na bránu, klik zvýrazní úsek mezi branami, dvojklik celé; Rozebrat (Zapálit vedle), po dokončení mezera', async ({
  page,
}) => {
  // celý průběh od založení vsi po mezeru – delší než ostatní testy opevnění
  test.setTimeout(300_000);
  const { settlementId, state, home, landscape } = await villageWithRoad(page, 'zboreni');
  // hotový polský plot z návrhu kolem vsi – brány samy na obou průsečících cesty
  const proposal = proposeFortification(
    state,
    state.lastDay,
    landscape,
    obstaclesOf(landscape),
    'fence',
    { x: home[0], z: home[1] },
  );
  const started = startFortification(state, state.lastDay, landscape, obstaclesOf(landscape), {
    points: proposal.points,
    kind: 'fence',
  });
  if (!started.ok) throw new Error(started.reason);
  const built = started.state;
  built.constructions = built.constructions.filter((c) => c.kind !== 'fortification');
  const fort = villageFortifications(built)[0]!;
  for (const seg of fort.segments) {
    seg.builtDay = built.lastDay;
    seg.state = 1;
  }
  expect(fort.gates).toHaveLength(2);
  await writeVillageState(settlementId, built);
  const sections = fortSections(fort);
  expect(sections).toHaveLength(2);
  // delší úsek, díl uprostřed něj; středy dílů na vnějším okraji
  const section = sections.reduce((a, b) => (b.segments.length > a.segments.length ? b : a));
  const inner = section.segments.filter((i) => i !== section.gateSegment);
  const target = inner[Math.floor(inner.length / 2)]!;
  const shapes = fortSegments(outlineOf(landscape, fort)!);
  const mids = shapes.map((x): Pt => [x.mid[0], x.mid[1]]);
  const c = centroid(mids);
  const m = mids[target]!;
  const len = Math.hypot(c[0] - m[0], c[1] - m[1]);
  const spot: Pt = [m[0] + ((c[0] - m[0]) / len) * 0.3, m[1] + ((c[1] - m[1]) / len) * 0.3];

  // úseky hradby mezi okraji bran (jako je hráč vidí) – brána leží uvnitř svého dílu
  const spans = fortSectionSpans(
    shapes.map((x) => x.lengthM),
    fort.gates,
  );
  const span = spans.find((x) => x.gateSegment === section.gateSegment)!;
  const otherSpan = spans.find((x) => x !== span)!;
  const shot = process.env.FORT_DEMOLISH_SHOT;
  const clip = { x: 300, y: 240, width: 680, height: 480 };
  const panel = page.getByTestId('selection-panel');
  /** Klik (dvojklik) na bod krajiny, dokud panel neukáže výběr druhu `kind`. */
  const select = async (
    at: Pt,
    kind: string,
    double = false,
  ): Promise<{ x: number; y: number }> => {
    let screen = { x: 0, y: 0 };
    await expect
      .poll(
        async () => {
          screen = await screenOf(page, at);
          await page.mouse.move(screen.x + 2, screen.y);
          if (double) await page.mouse.dblclick(screen.x, screen.y);
          else await page.mouse.click(screen.x, screen.y);
          return panel.getAttribute('data-kind', { timeout: 500 }).catch(() => null);
        },
        { timeout: 30_000 },
      )
      .toBe(kind);
    return screen;
  };
  const outlineLines = (): Promise<(readonly [number, number])[][]> =>
    page.evaluate(() => window.__bohemiaE2E!.selectionOutline?.() ?? []);

  // klik na bránu (kousek uvnitř pásu) vybere bránu jako křižovatku – cesta branou, obrys brány
  await pollVillage(page);
  const gate = fort.gates[0]!;
  const toC = Math.hypot(c[0] - gate.x, c[1] - gate.z);
  const gateSpot: Pt = [
    gate.x + ((c[0] - gate.x) / toC) * 0.4,
    gate.z + ((c[1] - gate.z) / toC) * 0.4,
  ];
  await closeUp(page, gateSpot);
  await select(gateSpot, 'fortification-gate');
  await expect(panel.getByText('Brána plotu')).toBeVisible();
  await expect(panel.getByTestId('selection-fort-gate-road')).toBeVisible();
  await expect(panel.getByTestId('selection-fort-gate-state')).toHaveText('100 %');
  // klešťová brána jen u hradby s ochozem – u plotu zašedlá (fortifications.md – Hradby a obrana, Brány)
  await expect(panel.getByTestId('fort-gate-pincer')).toBeDisabled();
  const gateLines = await outlineLines();
  expect(gateLines.length).toBe(1);
  for (const [x, z] of gateLines.flat()) {
    expect(Math.hypot(x - gate.x, z - gate.z)).toBeLessThan(4);
  }
  if (shot) await page.screenshot({ path: `${shot}-gate.png`, clip });

  // klik na obvod vybere úsek mezi branami – panel ukáže délku úseku, ne celé hradby
  await closeUp(page, spot);
  let clickAt = await select(spot, 'fortification-section');
  const sectionLength = Number.parseInt(
    (await panel.getByTestId('selection-fort-section-length').textContent()) ?? '',
    10,
  );
  expect(Math.abs(sectionLength - span.lengthM)).toBeLessThan(1.5);
  await expect(panel.getByTestId('selection-fort-gates')).toHaveCount(0);
  await expect(panel.getByTestId('selection-fort-length')).toHaveCount(0);

  // zvýrazněný je jen pás úseku – u středů jeho dílů, daleko od dílů jen druhého úseku i od bran
  const lines = await outlineLines();
  expect(lines.length).toBeGreaterThan(0);
  const nearest = (p: Pt): number =>
    Math.min(...lines.flat().map(([x, z]) => Math.hypot(x - p[0], z - p[1])));
  for (const i of inner) expect(nearest(mids[i]!)).toBeLessThan(3);
  for (const i of otherSpan.segments.filter((x) => !span.segments.includes(x))) {
    expect(nearest(mids[i]!)).toBeGreaterThan(3);
  }
  for (const g of fort.gates) expect(nearest([g.x, g.z])).toBeGreaterThan(1.5);
  if (shot) await page.screenshot({ path: `${shot}-selected.png`, clip });

  // dvojklik vybere celé opevnění včetně bran – délka obvodu, brány, obrys celého pásu
  await select(spot, 'fortification', true);
  const whole = Number.parseInt(
    (await panel.getByTestId('selection-fort-length').textContent()) ?? '',
    10,
  );
  expect(Math.abs(whole - shapes.reduce((m, x) => m + x.lengthM, 0))).toBeLessThan(2);
  await expect(panel.getByTestId('selection-fort-gates')).toHaveText('2');
  await expect(panel.getByTestId('fort-demolish')).toHaveCount(0);
  const all = await outlineLines();
  for (const g of fort.gates) {
    expect(Math.min(...all.flat().map(([x, z]) => Math.hypot(x - g.x, z - g.z)))).toBeLessThan(1);
  }
  if (shot) {
    // celý obvod v záběru – střed vsi, kamera blíž než přehled vsi
    await page.evaluate(
      (p) => window.__bohemiaE2E!.moveCameraTo!(p[0], p[1]),
      c as [number, number],
    );
    await page.mouse.move(640, 300);
    for (let i = 0; i < 7; i++) {
      await page.mouse.wheel(0, -300);
      await page.waitForTimeout(150);
    }
    await page.waitForTimeout(1500);
    await page.screenshot({
      path: `${shot}-whole.png`,
      clip: { x: 240, y: 60, width: 800, height: 640 },
    });
    await closeUp(page, spot);
  }

  // znovu úsek – Rozebrat, vedle Zapálit (demolition.md – Rozebrat a Zapálit)
  clickAt = await select(spot, 'fortification-section');
  await expect(panel.getByTestId('fort-burn')).toBeEnabled();
  const demolish = panel.getByTestId('fort-demolish');
  await expect(demolish).toBeEnabled();
  await demolish.hover();
  await expect(page.getByTestId('fort-demolish-logs')).toBeVisible();
  await demolish.click();
  await expect
    .poll(
      async () =>
        (await villageState(settlementId)).constructions.find((x) => x.kind === 'fortification')
          ?.fortWork ?? null,
      { timeout: 20_000 },
    )
    .toBe('demolish');
  await expect(panel.getByRole('progressbar', { name: 'Bourání' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);

  // bourání doběhne (jádro – jako po dnech práce vsi): díly úseku bez brány jsou zbořené
  const now = await villageState(settlementId);
  const work = now.constructions.find((x) => x.kind === 'fortification')!;
  // celé díly mezi branami a kusy dílů bran od okraje brány (přesně zvýrazněná hradba)
  expect(work.fortSegments!.filter((w) => w.part === undefined).map((w) => w.index)).toEqual(inner);
  expect(work.fortSegments!.some((w) => w.part !== undefined)).toBe(true);
  work.done = work.cost;
  finishFortification(now, work, now.lastDay);
  now.constructions = now.constructions.filter((x) => x.id !== work.id);
  await writeVillageState(settlementId, now);
  await pollVillage(page);
  const gone = villageFortifications(await villageState(settlementId))[0]!;
  for (const i of inner) {
    expect(gone.segments.find((x) => x.index === i)?.demolishedDay).toBeDefined();
  }
  expect(gone.gates).toHaveLength(2);
  // díl brány drží bránu, zbořený je jen kus hradby úseku
  const partial = gone.segments.filter(
    (x) => x.demolishedBeforeGate !== undefined || x.demolishedAfterGate !== undefined,
  );
  expect(partial.length).toBeGreaterThan(0);
  for (const x of partial) expect(x.demolishedDay).toBeUndefined();

  // zbořený díl je mezera – klik na stejné místo opevnění nevybere
  await expect
    .poll(
      async () => {
        await page.mouse.click(clickAt.x, clickAt.y);
        const kind = await panel.getAttribute('data-kind', { timeout: 500 }).catch(() => null);
        return kind?.startsWith('fortification') ?? false;
      },
      { timeout: 20_000 },
    )
    .toBe(false);
  if (shot) {
    await page.mouse.move(20, 20);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${shot}-gap.png`, clip });
  }
});

test('úsek od brány k bráně – brána plotu má Opustit a Zapálit bez Postavit jinudy, běžná stavba plotu u mezery, tah bodu ven, kladivo založí staveniště', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const { settlementId, state, home, landscape } = await villageWithRoad(page, 'jinudy');
  // hotový polský plot z návrhu kolem vsi (brány na cestě), delší úsek zbořený – jádro jako po
  // dnech práce vsi
  const proposal = proposeFortification(
    state,
    state.lastDay,
    landscape,
    obstaclesOf(landscape),
    'fence',
    { x: home[0], z: home[1] },
  );
  const started = startFortification(state, state.lastDay, landscape, obstaclesOf(landscape), {
    points: proposal.points,
    kind: 'fence',
  });
  if (!started.ok) throw new Error(started.reason);
  const built = started.state;
  built.constructions = built.constructions.filter((c) => c.kind !== 'fortification');
  const fort = villageFortifications(built)[0]!;
  for (const seg of fort.segments) {
    seg.builtDay = built.lastDay;
    seg.state = 1;
  }
  const section = fortSections(fort).reduce((a, b) =>
    b.segments.length > a.segments.length ? b : a,
  );
  const demolished = startSectionDemolition(built, built.lastDay, landscape, {
    fortificationId: fort.id,
    segment: section.segments[1]!,
  });
  if (!demolished.ok) throw new Error(demolished.reason);
  const now = demolished.state;
  const work = now.constructions.find((x) => x.kind === 'fortification')!;
  work.done = work.cost;
  finishFortification(now, work, now.lastDay);
  now.constructions = now.constructions.filter((x) => x.id !== work.id);
  await writeVillageState(settlementId, now);
  await pollVillage(page);

  // panel brány u zbořeného úseku: Opustit a Zapálit, Postavit jinudy ne (Martin 14. 11. 2026);
  // brána plotu by rozebraná nevrátila ani kládu – Rozebrat zašedlé (Martin 12. 12. 2026)
  const panel = page.getByTestId('selection-panel');
  const mids = fortSegments(outlineOf(landscape, fort)!).map((x): Pt => [x.mid[0], x.mid[1]]);
  const c = centroid(mids);
  const gate = fort.gates.find((g) => g.segment === section.gateSegment)!;
  const toC = Math.hypot(c[0] - gate.x, c[1] - gate.z);
  const gateSpot: Pt = [
    gate.x + ((c[0] - gate.x) / toC) * 0.4,
    gate.z + ((c[1] - gate.z) / toC) * 0.4,
  ];
  await closeUp(page, gateSpot);
  await expect
    .poll(
      async () => {
        const screen = await screenOf(page, gateSpot);
        await page.mouse.move(screen.x + 2, screen.y);
        await page.mouse.click(screen.x, screen.y);
        return panel.getAttribute('data-kind', { timeout: 500 }).catch(() => null);
      },
      { timeout: 30_000 },
    )
    .toBe('fortification-gate');
  await expect(panel.getByTestId('fort-gate-abandon')).toBeEnabled();
  await expect(panel.getByTestId('fort-gate-demolish')).toBeDisabled();
  await expect(panel.getByTestId('fort-gate-burn')).toBeEnabled();
  await expect(panel.getByTestId('fort-reroute')).toHaveCount(0);
  await page.keyboard.press('Escape');

  // běžná stavba plotu s kurzorem u mezery: návrh je nový úsek s konci v okrajích bran
  const gapMid = fortSegments(outlineOf(landscape, fort)!)[section.segments[1]!]!.mid;
  await closeUp(page, [gapMid[0], gapMid[1]]);
  const grid = page.getByTestId('build-grid');
  await page.keyboard.press('p');
  await expect(grid).toHaveAttribute('data-group', 'fortification');
  await grid.getByRole('button', { name: 'Polský plot' }).click();
  await page.mouse.move(640, 360);
  await page.mouse.move(650, 365);
  await expect
    .poll(async () => (await fortPoints(page)).length, { timeout: 20_000 })
    .toBeGreaterThanOrEqual(3);
  const route = await fortPoints(page);
  const span = fortSectionSpans(
    fortSegments(outlineOf(landscape, fort)!).map((x) => x.lengthM),
    fort.gates,
  ).find((x) => x.gateSegment === section.gateSegment)!;
  const startEdge = outlinePointAt(outlineOf(landscape, fort)!, span.fromM);
  expect(Math.hypot(route[0]![0] - startEdge[0], route[0]![1] - startEdge[1])).toBeLessThan(1e-6);
  const pick = Math.floor(route.length / 2);
  const from = route[pick]!;
  const len = Math.hypot(from[0] - c[0], from[1] - c[1]);
  const out: Pt = [from[0] + ((from[0] - c[0]) / len) * 6, from[1] + ((from[1] - c[1]) / len) * 6];
  await closeUp(page, from);
  await drag(page, from, out);
  await expect
    .poll(async () => {
      const moved = (await fortPoints(page))[pick];
      return moved ? Math.hypot(moved[0] - out[0], moved[1] - out[1]) : Infinity;
    })
    .toBeLessThan(2);
  // konce zůstaly v branách
  const after = await fortPoints(page);
  expect(after[0]).toEqual(route[0]);
  expect(after.at(-1)).toEqual(route.at(-1));
  await expect(page.getByTestId('fort-confirm')).toHaveAttribute('aria-disabled', 'false');
  await page.getByTestId('fort-confirm').click();

  // nové staveniště: stavba úseku na plot po nové trase, brány na místě
  await expect
    .poll(
      async () =>
        (await villageState(settlementId)).constructions.find((x) => x.kind === 'fortification')
          ?.fortWork ?? null,
      { timeout: 20_000 },
    )
    .toBe('upgrade');
  const saved = await villageState(settlementId);
  const c2 = saved.constructions.find((x) => x.kind === 'fortification')!;
  expect(c2.fortTarget).toBe('fence');
  const next = villageFortifications(saved)[0]!;
  expect(next.points).not.toEqual(fort.points);
  expect(next.gates).toHaveLength(2);
  const whole = c2.fortSegments!.filter((w) => w.part === undefined);
  expect(whole.length).toBeGreaterThan(0);
  for (const w of whole) expect(next.segments[w.index]!.demolishedDay).toBeDefined();
  await expect(page.getByTestId('fort-confirm')).toHaveCount(0);
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);
});

test('otvor po zbořené bráně – běžná stavba plotu u otvoru navrhne jen jeho konce, kladivo založí stavbu otvoru (D45)', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const { settlementId, state, home, landscape } = await villageWithRoad(page, 'otvor');
  // hotový polský plot z návrhu kolem vsi (brány na cestě), jedna brána zbořená – otvor mezi
  // stojící hradbou
  const proposal = proposeFortification(
    state,
    state.lastDay,
    landscape,
    obstaclesOf(landscape),
    'fence',
    { x: home[0], z: home[1] },
  );
  const started = startFortification(state, state.lastDay, landscape, obstaclesOf(landscape), {
    points: proposal.points,
    kind: 'fence',
  });
  if (!started.ok) throw new Error(started.reason);
  const built = started.state;
  built.constructions = built.constructions.filter((c) => c.kind !== 'fortification');
  const fort = villageFortifications(built)[0]!;
  for (const seg of fort.segments) {
    seg.builtDay = built.lastDay;
    seg.state = 1;
  }
  const gate = fort.gates[0]!;
  removeGate(gate, built.lastDay);
  await writeVillageState(settlementId, built);
  await pollVillage(page);

  // běžná stavba plotu s kurzorem u otvoru: návrh jsou jen konce otvoru (šířka brány)
  await closeUp(page, [gate.x, gate.z]);
  const grid = page.getByTestId('build-grid');
  await page.keyboard.press('p');
  await expect(grid).toHaveAttribute('data-group', 'fortification');
  await grid.getByRole('button', { name: 'Polský plot' }).click();
  await page.mouse.move(640, 360);
  await page.mouse.move(650, 365);
  await expect.poll(async () => (await fortPoints(page)).length, { timeout: 20_000 }).toBe(2);
  const [a, b] = await fortPoints(page);
  expect(Math.hypot(a![0] - b![0], a![1] - b![1])).toBeCloseTo(4, 0);
  await expect(page.getByTestId('fort-confirm')).toHaveAttribute('aria-disabled', 'false');
  await page.getByTestId('fort-confirm').click();

  // stavba otvoru na dílu brány – tvar obvodu stejný, brána zmizí až s koncem stavby
  await expect
    .poll(
      async () =>
        (await villageState(settlementId)).constructions.find((x) => x.kind === 'fortification')
          ?.fortGate ?? null,
      { timeout: 20_000 },
    )
    .toEqual({ segment: gate.segment, level: 'fill' });
  const saved = villageFortifications(await villageState(settlementId))[0]!;
  expect(saved.points).toEqual(fort.points);
  expect(saved.gates.find((g) => g.segment === gate.segment)?.demolishedDay).toBeDefined();
  await expect(page.getByTestId('fort-confirm')).toHaveCount(0);
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);
});

test('panel úseku palisády – ochoz jen v úseku, Doplnit val u druhého úseku, brána s klešťovou bránou a věží', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const { settlementId, state, home, landscape } = await villageWithRoad(page, 'usek');
  // hotová palisáda kolem vsi – brány samy na obou průsečících cesty, klád dost. Obvod je návrh
  // pro hradbu s ochozem (odstup 8,5 m): první obydlí má od dvorce pozemek na celá políčka a pás
  // ochozu (5,5 m) by z návrhu pro palisádu (odstup 4,5 m) zasáhl do pozemku – „Opevnění nevede
  // přes obydlí“ (vylepšení úseku u obydlí s pozemkem bez rozšíření obvodu nejde)
  const proposal = proposeFortification(
    state,
    state.lastDay,
    landscape,
    obstaclesOf(landscape),
    'walkway',
    { x: home[0], z: home[1] },
  );
  const started = startFortification(state, state.lastDay, landscape, obstaclesOf(landscape), {
    points: proposal.points,
    kind: 'palisade',
  });
  if (!started.ok) throw new Error(started.reason);
  const built = started.state;
  built.constructions = built.constructions.filter((c) => c.kind !== 'fortification');
  built.woodLogs = 2000;
  const fort = villageFortifications(built)[0]!;
  for (const seg of fort.segments) {
    seg.builtDay = built.lastDay;
    seg.state = 1;
  }
  expect(fort.gates).toHaveLength(2);
  await writeVillageState(settlementId, built);
  const sections = fortSections(fort);
  const shapes = fortSegments(outlineOf(landscape, fort)!);
  const mids = shapes.map((x): Pt => [x.mid[0], x.mid[1]]);
  const c = centroid(mids);
  /** Bod kousek uvnitř od středu dílu uprostřed úseku. */
  const spotOf = (section: (typeof sections)[number]): Pt => {
    const inner = section.segments.filter((i) => i !== section.gateSegment);
    const m = mids[inner[Math.floor(inner.length / 2)]!]!;
    const len = Math.hypot(c[0] - m[0], c[1] - m[1]);
    return [m[0] + ((c[0] - m[0]) / len) * 0.3, m[1] + ((c[1] - m[1]) / len) * 0.3];
  };
  const panel = page.getByTestId('selection-panel');
  const select = async (at: Pt, kind: string): Promise<void> => {
    await expect
      .poll(
        async () => {
          const screen = await screenOf(page, at);
          await page.mouse.move(screen.x + 2, screen.y);
          await page.mouse.click(screen.x, screen.y);
          return panel.getAttribute('data-kind', { timeout: 500 }).catch(() => null);
        },
        { timeout: 30_000 },
      )
      .toBe(kind);
  };
  /** Stavby opevnění vsi podle serveru. */
  const works = async (): Promise<VillageState['constructions']> =>
    (await villageState(settlementId)).constructions.filter((x) => x.kind === 'fortification');

  // brána palisády bez ochozu: klešťová brána i věž zašedlé s důvodem u kurzoru (Martin 9. 11. 2026:
  // „Pokud budeme mít obyčejnou palisádu bez ochozu, nemůže tam stát klešťová brána, ale jen obyč“)
  await pollVillage(page);
  const gate = fort.gates[0]!;
  const toC = Math.hypot(c[0] - gate.x, c[1] - gate.z);
  const gateSpot: Pt = [
    gate.x + ((c[0] - gate.x) / toC) * 0.4,
    gate.z + ((c[1] - gate.z) / toC) * 0.4,
  ];
  await closeUp(page, gateSpot);
  await select(gateSpot, 'fortification-gate');
  const pincer = panel.getByTestId('fort-gate-pincer');
  const pincerTip = panel
    .locator('span.tooltip-host', { has: page.getByTestId('fort-gate-pincer') })
    .getByRole('tooltip')
    .first();
  await expect(pincer).toBeDisabled();
  await expect(panel.getByTestId('fort-gate-tower')).toBeDisabled();
  await pincer.hover({ force: true });
  await expect(pincerTip).toContainText(FORT_GATE_LOW);
  await expect(panel.getByTestId('selection-fort-assault-cut')).toBeVisible();
  // díl brány s ochozem (obě strany brány vylepšené): klešťová brána už důvod hradby nemá, věž
  // až na klešťové bráně
  const walkwayGate = structuredClone(built);
  villageFortifications(walkwayGate)[0]!.segments.find((x) => x.index === gate.segment)!.kind =
    'walkway';
  await writeVillageState(settlementId, walkwayGate);
  await pollVillage(page);
  await select(gateSpot, 'fortification-gate');
  await pincer.hover({ force: true });
  await expect(pincerTip).toBeVisible();
  await expect(pincerTip).not.toContainText(FORT_GATE_LOW);
  await expect(panel.getByTestId('fort-gate-tower')).toBeDisabled();
  await writeVillageState(settlementId, built);
  await pollVillage(page);

  // úsek: postupy útočníka a obsazení, nabídka Vylepšit; ochoz založí staveniště jen v úseku
  const [first, second] = sections;
  await closeUp(page, spotOf(first!));
  await select(spotOf(first!), 'fortification-section');
  await expect(panel.getByTestId('selection-fort-assault-ladder')).toBeVisible();
  await expect(panel.getByTestId('selection-fort-assault-burn')).not.toHaveAttribute(
    'data-blocked',
    'true',
  );
  await expect(panel.getByTestId('selection-fort-occupancy')).toBeVisible();
  const walkway = panel.getByTestId('fort-upgrade-walkway');
  await expect(walkway).toBeEnabled();
  await expect(panel.getByTestId('fort-upgrade-fence')).toHaveCount(0);
  const shot = process.env.FORT_SECTION_SHOT;
  if (shot) {
    await walkway.hover();
    await page.waitForTimeout(300);
    const box = (await panel.boundingBox())!;
    await page.screenshot({
      path: shot,
      clip: {
        x: Math.max(0, box.x - 10),
        y: Math.max(0, box.y - 140),
        width: Math.min(700, box.width + 20),
        height: box.height + 150,
      },
    });
  }
  await walkway.click();
  await expect.poll(async () => (await works()).map((w) => w.fortTarget)).toEqual(['walkway']);
  const [upgrade] = await works();
  const whole = (upgrade!.fortSegments ?? []).filter((w) => w.part === undefined);
  expect(whole.length).toBeGreaterThan(0);
  for (const w of whole) expect(first!.segments).toContain(w.index);

  // druhý úsek: Doplnit val s příkopem – vlastní stavba vedle ochozu
  await closeUp(page, spotOf(second!));
  await select(spotOf(second!), 'fortification-section');
  const rampart = panel.getByTestId('fort-rampart-add');
  if (await rampart.isDisabled()) {
    await rampart.hover({ force: true });
    const why = await panel
      .locator('span.tooltip-host', { has: rampart })
      .getByRole('tooltip')
      .first()
      .textContent();
    throw new Error(`Doplnit val je zakázané – důvod u tlačítka: ${why}`);
  }
  await expect(rampart).toBeEnabled();
  await rampart.click();
  await expect
    .poll(async () => (await works()).map((w) => w.fortWork).sort())
    .toEqual(['rampart', 'upgrade']);
});

// Kdo zavírá bránu (fortifications.md – Martin 12. 12. 2026: „Bránu zavírá hráč nebo správce ve
// chvíli, kdy usoudí, že příchozí mají nepřátelské úmysly“; plán 2026-12-12-gate-control – Úloha 7):
// hráč v panelu brány klikne Zavřít bránu – brána je zavřená ve stavu vsi i ve scéně a zůstane tak
// i po obnovení stránky; Otevřít bránu ji zase otevře. Vlastní lidé zavřenou branou vlastní vsi
// projdou (Rozhodnutí plánu 5 – hlídá unit test mřížky `gridOf`), proto tu skupina nechodí.
test('hráč zavře bránu – Zavřít bránu v panelu brány, zavřená ve stavu i scéně i po obnovení, Otevřít bránu', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const { settlementId, state, home, landscape } = await villageWithRoad(page, 'zavrit');
  // hotová palisáda z návrhu kolem vsi – brány samy na obou průsečících cesty
  const proposal = proposeFortification(
    state,
    state.lastDay,
    landscape,
    obstaclesOf(landscape),
    'palisade',
    { x: home[0], z: home[1] },
  );
  const started = startFortification(state, state.lastDay, landscape, obstaclesOf(landscape), {
    points: proposal.points,
    kind: 'palisade',
  });
  if (!started.ok) throw new Error(started.reason);
  const built = started.state;
  built.constructions = built.constructions.filter((c) => c.kind !== 'fortification');
  const fort = villageFortifications(built)[0]!;
  for (const seg of fort.segments) {
    seg.builtDay = built.lastDay;
    seg.state = 1;
  }
  expect(fort.gates).toHaveLength(2);
  await writeVillageState(settlementId, built);
  await pollVillage(page);

  const shapes = fortSegments(outlineOf(landscape, fort)!);
  const c = centroid(shapes.map((x): Pt => [x.mid[0], x.mid[1]]));
  const gate = fort.gates[0]!;
  const toC = Math.hypot(c[0] - gate.x, c[1] - gate.z);
  const gateSpot: Pt = [
    gate.x + ((c[0] - gate.x) / toC) * 0.4,
    gate.z + ((c[1] - gate.z) / toC) * 0.4,
  ];
  const panel = page.getByTestId('selection-panel');
  /** Přiblíží bránu a klikne na ni, dokud panel neukáže bránu. */
  const selectGate = async (): Promise<void> => {
    await closeUp(page, gateSpot);
    await expect
      .poll(
        async () => {
          const at = await screenOf(page, gateSpot);
          await page.mouse.move(at.x + 2, at.y);
          await page.mouse.click(at.x, at.y);
          return panel.getAttribute('data-kind', { timeout: 500 }).catch(() => null);
        },
        { timeout: 30_000 },
      )
      .toBe('fortification-gate');
  };
  /** Úseky zavřených bran opevnění ve scéně vsi (háček rendereru opevnění). */
  const sceneClosed = (): Promise<number[]> =>
    page.evaluate(
      (id) => window.__bohemiaE2E!.fortGates?.().find((f) => f.id === id)?.closedGates ?? [],
      fort.id,
    );
  /** Brána v uloženém stavu vsi. */
  const savedGate = async (): Promise<{ closed?: string } | undefined> =>
    villageFortifications(await villageState(settlementId))[0]?.gates.find(
      (g) => g.segment === gate.segment,
    );

  // otevřená brána: Zavřít bránu s ikonou a popiskem, scéna bránu kreslí otevřenou
  await selectGate();
  const close = panel.getByTestId('fort-gate-close');
  await expect(close).toBeEnabled();
  await close.hover({ force: true });
  await expect(
    panel
      .locator('span.tooltip-host', { has: page.getByTestId('fort-gate-close') })
      .getByRole('tooltip')
      .first(),
  ).toContainText('Zavřít bránu');
  expect(await sceneClosed()).toEqual([]);
  await close.click();

  // zavřená hráčem – stav vsi, tlačítko Otevřít bránu a zavřená křídla ve scéně (jen u této brány)
  const open = panel.getByTestId('fort-gate-open');
  await expect(open).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => (await savedGate())?.closed).toBe('player');
  await expect.poll(sceneClosed, { timeout: 30_000 }).toEqual([gate.segment]);

  // po obnovení stránky zůstane zavřená
  await page.reload();
  await expect(readyScene(page)).toBeVisible({ timeout: 150_000 });
  await expect.poll(sceneClosed, { timeout: 60_000 }).toEqual([gate.segment]);
  await selectGate();
  await expect(open).toBeEnabled();
  await open.hover({ force: true });
  await expect(
    panel
      .locator('span.tooltip-host', { has: page.getByTestId('fort-gate-open') })
      .getByRole('tooltip')
      .first(),
  ).toContainText('Otevřít bránu');

  // Otevřít bránu – zase otevřená ve stavu i scéně
  await open.click();
  await expect(close).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => (await savedGate())?.closed).toBeUndefined();
  await expect.poll(sceneClosed, { timeout: 30_000 }).toEqual([]);
});

import { test, expect } from '@playwright/test';
import {
  manorPlotAt,
  placementVillageOf,
  STONE_MANOR_NO_LODGE,
  type Person,
  type VillageState,
} from '@bohemia/game';
import {
  around,
  changeVillageState,
  confirmPlacement,
  found,
  newPlayer,
  openManor,
  pollVillage,
  villageSpots,
  villageState,
  withBuiltFirstDwelling,
  withDiscoveryHeard,
} from './village-helpers';

// Dvorec jako samostatná budova (manor.md): ves bez dvorce ho postaví z nabídky staveb, na kámen
// se přestavuje s huťí a dvorec se od roku 1200 jmenuje Rychta.

/** Ves bez dvorce: zakladatelé bydlí v obyčejném domě, `manorId` je null (manor.md – Ves bez dvorce). */
function withoutManor(state: VillageState): VillageState {
  const built = withBuiltFirstDwelling(state);
  return { ...built, manorId: null };
}

test('dvorec ve vsi bez dvorce – panel na domě vojvody, stavba z nabídky, nabídka zmizí', async ({
  page,
}) => {
  test.setTimeout(420_000);
  const { seat: s } = await newPlayer(page, 'dvorec-stavba');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);

  await changeVillageState(s.settlementId, (st) => ({ ...withoutManor(st), woodLogs: 200 }));
  await pollVillage(page);

  // panel vsi stojí na domě vojvody
  const panel = await openManor(page, spots.dwelling);
  await expect(panel.getByRole('heading', { name: 'Dům vojvody' })).toBeVisible();

  // v nabídce staveb je Dvorec vojvody
  const grid = page.getByTestId('build-grid');
  const offer = grid.getByRole('button', { name: 'Dvorec vojvody' });
  await expect(offer).toBeEnabled({ timeout: 60_000 });
  await offer.click();

  // pozemek dvorce vedle domu – stejná kontrola jako server
  const state = await villageState(s.settlementId);
  const village = placementVillageOf(state, state.lastDay);
  let spot: ReturnType<typeof manorPlotAt> = null;
  for (const p of around(spots.dwelling.x, spots.dwelling.z, 240)) {
    if (Math.hypot(p.x - spots.dwelling.x, p.z - spots.dwelling.z) < 40) continue;
    const candidate = manorPlotAt(s.landscape, village, p);
    if (candidate?.check.ok && candidate.check.position) {
      spot = candidate;
      break;
    }
  }
  expect(spot, 'volný pozemek pro dvorec').not.toBeNull();
  await confirmPlacement(page, {
    kind: 'manor',
    position: spot!.check.position!,
    plot: spot!.plot,
  });

  // stavba obydlí druhu dvorec (podle doby i srubový) a nabídka Dvorec zmizí
  await expect
    .poll(
      async () =>
        (await villageState(s.settlementId)).constructions.some(
          (c) =>
            c.kind === 'dwelling' &&
            (c.dwellingType === 'dvorec' || c.dwellingType === 'dvorec-srub'),
        ),
      { timeout: 60_000 },
    )
    .toBe(true);
  await pollVillage(page);
  await expect(grid.getByRole('button', { name: 'Dvorec vojvody' })).toHaveCount(0, {
    timeout: 60_000,
  });
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);
});

/** Srubový dvorec ve vsi (bez huti), ves zná novinku `discovery`. */
function withLogManor(state: VillageState, heard: 'stoneManor' | 'rychta'): VillageState {
  const built = withBuiltFirstDwelling(state);
  const manorId = built.dwellings[0]!.id;
  const dwellings = built.dwellings.map((d) =>
    d.id === manorId ? { ...d, type: 'dvorec-srub' as const } : d,
  );
  return withDiscoveryHeard({ ...built, dwellings, manorId }, heard);
}

test('kamenný dvorec – bez huti zašedlé s důvodem, s huťí a lomem se přestavba zahájí', async ({
  page,
}) => {
  test.setTimeout(420_000);
  const { seat: s } = await newPlayer(page, 'dvorec-kamen');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);

  await changeVillageState(s.settlementId, (st) => withLogManor(st, 'stoneManor'));
  await pollVillage(page);
  const panel = await openManor(page, spots.dwelling);
  const stone = panel.getByTestId('manor-stone');
  await expect(stone).toBeVisible({ timeout: 60_000 });
  await expect(stone).toBeDisabled();
  // důvod u kurzoru
  await stone.hover({ force: true });
  await expect(
    page.locator('[role="tooltip"]').filter({ hasText: STONE_MANOR_NO_LODGE }),
  ).toHaveCount(1);

  // huť se stavbyvedoucím a lom – přestavba jde zahájit
  await changeVillageState(s.settlementId, (st) => {
    const head = st.people.find((p) => p.id === st.dynasty?.lordId)!;
    const builder: Person = {
      id: Math.max(...st.people.map((p) => p.id)) + 1,
      bornDay: st.lastDay - 40 * 366,
      dwellingId: head.dwellingId,
      sex: 'male',
      mason: 'builder',
    };
    return {
      ...st,
      lodge: { circle: 'carolingian', invitedDay: st.lastDay - 60 },
      people: [...st.people, builder],
      quarries: [
        {
          outcropId: 999_999,
          x: spots.dwelling.x + 150,
          z: spots.dwelling.z,
          rotation: 0,
          builtDay: st.lastDay - 10,
        },
      ],
    };
  });
  await pollVillage(page);
  await expect(stone).toBeEnabled({ timeout: 60_000 });
  await stone.click();
  await expect
    .poll(
      async () =>
        (await villageState(s.settlementId)).constructions.some((c) => c.kind === 'stone-manor'),
      { timeout: 60_000 },
    )
    .toBe(true);
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);
});

test('rychta – od novinky se srubový dvorec jmenuje Rychta', async ({ page }) => {
  test.setTimeout(420_000);
  const { seat: s } = await newPlayer(page, 'dvorec-rychta');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);

  await changeVillageState(s.settlementId, (st) => withLogManor(st, 'rychta'));
  await pollVillage(page);
  const panel = await openManor(page, spots.dwelling);
  await expect(panel.getByRole('heading', { name: 'Rychta' })).toBeVisible({ timeout: 60_000 });
  const shot = process.env['MANOR_SHOT'];
  if (shot) await page.screenshot({ path: shot });
});

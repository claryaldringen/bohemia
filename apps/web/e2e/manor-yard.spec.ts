import { test, expect } from '@playwright/test';
import type { Construction, VillageState } from '@bohemia/game';
import {
  changeVillageState,
  found,
  newPlayer,
  openManor,
  pollVillage,
  villageSpots,
  villageState,
  withBuiltFirstDwelling,
} from './village-helpers';
import { journeyScene } from './journey-helpers';

// Dvorec s dvorem od založení vsi (trade.md – Dvůr od prvního dne): ves se zakládá umístěním
// dvorce, zemnice stojí ve dvoře a plot dvora se platí předem a staví po ní; brána a cvičiště
// přibudou až s hotovým plotem.

/** Zemnice dostavěná, plot dvora ve stavbě s hotovou `share` práce (jako po dni dopočtu serveru). */
function withFenceUnderWay(state: VillageState, share: number): VillageState {
  const site = state.constructions.find((c) => c.kind === 'dwelling' && c.manorFence);
  if (!site?.manorFence) throw new Error('Stavba zemnice nenese plot dvora.');
  const { manorFence } = site;
  const built = withBuiltFirstDwelling(state);
  const fence: Construction = {
    id: built.nextId++,
    kind: 'manor-fence',
    startedDay: built.lastDay,
    cost: manorFence.cost,
    done: manorFence.cost * share,
    dwellingType: null,
    position: null,
    dwellingId: site.dwellingId,
    fieldId: null,
    wood: manorFence.wood,
  };
  return { ...built, constructions: [...built.constructions, fence] };
}

test('dvorec s dvorem – založení, plot po zemnici, brána a cvičiště až s hotovým plotem', async ({
  page,
}) => {
  test.setTimeout(420_000);
  const { seat: s } = await newPlayer(page, 'dvorec-dvur');
  const spots = villageSpots(s.landscape);
  await found(page, spots.dwelling);

  // 1) založení: v mřížce je při zakládání jen Dvorec vojvody a stav nese stavbu zemnice ve dvoře
  //    s vyhrazeným dřevem a prací na plot
  const founded = await villageState(s.settlementId);
  const site = founded.constructions.find((c) => c.kind === 'dwelling' && c.manorFence);
  expect(site, 'stavba zemnice nese plot dvora').toBeDefined();
  expect(site?.plot?.yard, 'pozemek dvorce má dvůr').toBeDefined();
  expect(site?.manorFence?.cost ?? 0).toBeGreaterThan(0);
  expect(site?.manorFence?.wood).toBeDefined();
  // dokud stojí jen staveniště, cvičiště ve scéně není
  expect((await journeyScene(page)).gate).toBeNull();

  // 2) zemnice dostavěná, plot z poloviny: panel dvorce ukáže postup plotu, brána ještě není
  await changeVillageState(s.settlementId, (st) => withFenceUnderWay(st, 0.5));
  await pollVillage(page);
  const panel = await openManor(page, spots.dwelling);
  await expect(panel.getByTestId('manor-fence')).toHaveText(/50\s*%/, { timeout: 60_000 });
  expect((await journeyScene(page)).gate).toBeNull();

  // 3) plot dostavěn: ukazatel zmizí, přibude brána a cvičiště
  await changeVillageState(s.settlementId, (st) => ({
    ...st,
    constructions: st.constructions.filter((c) => c.kind !== 'manor-fence'),
  }));
  await pollVillage(page);
  await expect(panel.getByTestId('manor-fence')).toHaveCount(0, { timeout: 60_000 });
  await expect
    .poll(async () => (await journeyScene(page)).gate, { timeout: 60_000 })
    .not.toBeNull();
  await expect(page.locator('[data-testid="village-notice"][data-kind="error"]')).toHaveCount(0);
});

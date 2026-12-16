import { isValidElement, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PIECE_ITEMS, knownViewPieces, packViewPieces } from '@/lib/view-pieces';
import type { VillageView } from '@/lib/village-view-types';

// Pohled ze stránky a z akcí musí nést otisky kusů (view-pieces.ts) – jinak první denní obnova po
// otevření hry a obnova po každé akci pošlou celý pohled znovu (CR 2. kola – r2-client-measured
// nález 6, perf-client nález 1; Vlkov 2,5 MB místo ≈ 0,23 MB).

/** Id vsi v platném tvaru (`villageIdOf`). */
const VILLAGE_ID = '3af7269a-5efd-4755-bb08-2dc45aa21ea5';

const fixture = vi.hoisted(() => ({ view: null as unknown }));

vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('@/lib/session', () => ({
  getSession: async () => ({ user: { id: 'p1', email: 'a@b' } }),
}));
vi.mock('@/lib/game', () => ({
  gameEntryForPlayer: async () => ({
    villageId: 'v1',
    landscape: {},
    settlement: { id: 's1', landscapeSeed: 1, worldCell: { x: 0, y: 0 }, ownerId: 'p1' },
  }),
  playerToday: async () => ({ ok: true, offsetDays: 0, day: 10 }),
  languageChoiceForPlayer: async () => null,
  notePlayerActive: async () => undefined,
}));
vi.mock('@/lib/village', () => ({ villageViewForEntry: async () => fixture.view }));
vi.mock('@/lib/village-cookie', () => ({ selectedVillageId: async () => null }));
vi.mock('@/lib/landscape-transfer', () => ({ encodeLandscape: () => 'landscape' }));
vi.mock('@/lib/journey-view', () => ({ homeCellOf: () => null }));
vi.mock('@/lib/world', () => ({ currentWorld: () => ({}) }));
vi.mock('@bohemia/server', () => ({ withVillageCache: <T,>(run: () => T): T => run() }));
vi.mock('@/components/game/ServerEventsProvider', () => ({ ServerEventsProvider: () => null }));
vi.mock('@/components/game/VillageGame', () => ({ VillageGame: () => null }));

/** Pohled jen s částmi, které jdou po kusech (ostatní view-pieces nečte). */
function view(): VillageView {
  const parts = [...Array(PIECE_ITEMS * 2 + 3).keys()].map((id) => ({ id, work: 0 }));
  return {
    id: 'v1',
    dayIndex: 10,
    fields: [{ id: 1, parts }],
    scene: {
      fields: [{ id: 1, parts: parts.map((p) => ({ id: p.id, x: p.id, z: 0, size: 15 })) }],
      obstacles: { removed: [1, 2, 3], stumps: [], saplings: [] },
      earthworks: [],
    },
  } as unknown as VillageView;
}

/** Prop `initialVillage` hry ve stránce /game. */
function initialVillageOf(page: ReactElement): unknown {
  const find = (node: unknown): unknown => {
    if (!isValidElement(node)) return undefined;
    const props = node.props as { initialVillage?: unknown; children?: unknown };
    if ('initialVillage' in props) return props.initialVillage;
    const children = Array.isArray(props.children) ? props.children : [props.children];
    for (const child of children) {
      const found = find(child);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  return find(page);
}

describe('otisky kusů v pohledu ze stránky a z akcí', () => {
  beforeEach(() => {
    fixture.view = view();
  });

  it('stránka /game přiloží k pohledu otisky kusů – první obnova pak pošle jen změny', async () => {
    const { default: GamePage } = await import('../page');
    const initial = initialVillageOf(await GamePage()) as VillageView;
    expect(knownViewPieces(initial)).toEqual(packViewPieces(view(), null).pieces?.keys);
    // obsah pohledu se nemění, jen přibydou otisky
    expect({ ...initial, pieces: undefined }).toEqual({ ...view(), pieces: undefined });
  });

  it('stránka bez vsi nebo s chybou pohled nemění', async () => {
    const { default: GamePage } = await import('../page');
    fixture.view = null;
    expect(initialVillageOf(await GamePage())).toBeNull();
    fixture.view = { error: 'chyba' };
    expect(initialVillageOf(await GamePage())).toEqual({ error: 'chyba' });
  });

  it('akce vsi vrátí pohled s otisky kusů – další obnova pak pošle jen změny', async () => {
    const { villageAction } = await import('../actions/_shared');
    const result = await villageAction(
      { villageId: VILLAGE_ID },
      () => ({}),
      async () => view(),
    );
    expect(knownViewPieces(result as VillageView)).toEqual(
      packViewPieces(view(), null).pieces?.keys,
    );
    const failed = await villageAction(
      { villageId: VILLAGE_ID },
      () => ({}),
      async () => ({ error: 'nejde' }),
    );
    expect(failed).toEqual({ error: 'nejde' });
  });
});

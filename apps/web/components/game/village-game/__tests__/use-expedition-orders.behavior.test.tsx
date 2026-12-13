// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExpeditionView, MarchGrid } from '@bohemia/game';
import type { ScenePerson } from '@/lib/person-view';
import type { LandscapeScene } from '@/lib/scene/landscape-scene';
import { parseExpeditionInput } from '@/lib/expedition-input';
import { FORBIDDEN_CURSOR } from '@/lib/scene/march-cursor';
import type { OrderMode } from '@/lib/scene/scene-pointer';
import type { JourneyHit } from '@/lib/scene/scene-war';
import type { VillageTarget } from '@/lib/scene/village-picking';
import type { ChurchAim } from '@/lib/scene/church-aim';

const commandExpedition = vi.fn();
vi.mock('@/app/game/actions/journey', () => ({
  commandExpedition: (input: unknown): unknown => commandExpedition(input),
}));

import {
  ATTACK_CURSOR,
  BURN_CURSOR,
  CHURCH_CURSOR,
  ENTER_CURSOR,
  FOREST_CURSOR,
  HOME_CURSOR,
  inputOf,
  useExpeditionOrders,
  type ExpeditionOrders,
  type ForeignLordScene,
  type LordAway,
} from '../use-expedition-orders';

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  commandExpedition.mockReset();
  quarryUnderCursor = false;
  hitUnderCursor = null;
  caravanUnderCursor = null;
  villageUnderCursor = null;
  churchUnderCursor = null;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const person = (id: number, age: number, refusal?: 'young'): ScenePerson => ({
  id,
  age,
  sex: 'male',
  home: 1,
  role: 'smith',
  expedition: { strength: 1, ...(refusal ? { refusal } : {}) },
});

/** Scéna jen s tím, co hook používá: režim rozkazu a výběr. */
/** Dvorec scény 10 × 10 m kolem (100, 100) – kurzor „Domů“. */
const MANOR = {
  position: { x: 100, z: 100, rotation: 0 },
  box: { minX: -5, maxX: 5, minZ: -5, maxZ: 5 },
};

/** Je pod kurzorem vyhnané zvíře? (zkušební scéna) */
let quarryUnderCursor = false;
/** Člověk výpravy pod kurzorem (zkušební scéna). */
let hitUnderCursor: JourneyHit | null = null;
/** Karavana kupců pod kurzorem – klíč (zkušební scéna). */
let caravanUnderCursor: string | null = null;
/** Cíl vsi scény pod kurzorem – obydlí, pole… (zkušební scéna). */
let villageUnderCursor: VillageTarget | null = null;
/** Kostel pod kurzorem – id a kudy (zkušební scéna; `LandscapeScene.churchAt`). */
let churchUnderCursor: ChurchAim | null = null;

function fakeScene(grid: MarchGrid | null = null): {
  scene: LandscapeScene;
  mode: () => OrderMode | null;
  modeSets: () => number;
  select: (target: VillageTarget | null) => void;
} {
  let mode: OrderMode | null = null;
  let selectListener: ((t: VillageTarget | null, add: boolean, dbl: boolean) => void) | null = null;
  // kolikrát se režim rozkazu zapnul – skutečná scéna při každém zapnutí vrátí kurzor na výchozí
  let sets = 0;
  const scene = {
    marchGrid: (): MarchGrid | null => grid,
    quarryAt: (): boolean => quarryUnderCursor,
    journeyAt: (): JourneyHit | null => hitUnderCursor,
    caravanAt: (): string | null => caravanUnderCursor,
    villageTargetAt: (): VillageTarget | null => villageUnderCursor,
    churchAt: (): ChurchAim | null => churchUnderCursor,
    manorArea: () => MANOR,
    dwellingPoint: (): { x: number; z: number } => ({ x: -50, z: 0 }),
    setOrderMode: (m: OrderMode | null): void => {
      mode = m;
      if (m) sets++;
    },
    onSelect: (listener: (t: VillageTarget | null, add: boolean, dbl: boolean) => void) => {
      selectListener = listener;
      return () => undefined;
    },
    setSelection: () => undefined,
  } as unknown as LandscapeScene;
  return {
    scene,
    mode: () => mode,
    modeSets: () => sets,
    select: (target) => selectListener?.(target, false, false),
  };
}

let latest: ExpeditionOrders | null = null;
const NO_VIEWS: readonly ExpeditionView[] = [];
/** Obydlí vsi scény: dům 4 stojí, 7 je staveniště. */
const DWELLINGS = [
  { id: 4, built: true },
  { id: 7, built: false },
];
/** Kostely vsi scény: 2 stojí, 3 vyhořel. */
const CHURCHES = [
  { id: 2, built: true },
  { id: 3, built: true, roofBurned: true as const },
];
function Probe(props: {
  selection: VillageTarget | null;
  persons: readonly ScenePerson[];
  scene: LandscapeScene;
  setSelected: (t: VillageTarget | null) => void;
  views?: readonly ExpeditionView[];
  lord?: LordAway | null;
  raidFighters?: ReadonlySet<number>;
  foreign?: ForeignLordScene;
}): null {
  latest = useExpeditionOrders({
    villageId: 'v1',
    selection: props.selection,
    setSelected: props.setSelected,
    views: props.views ?? NO_VIEWS,
    persons: props.persons,
    scene: props.scene,
    lord: props.lord ?? null,
    homeCell: { x: 2, y: 3 },
    mapSizeM: 1920,
    dwellings: DWELLINGS,
    churches: CHURCHES,
    refresh: () => undefined,
    // jako VillageGame – nová funkce při každém vykreslení
    onCommanded: () => undefined,
    ...(props.raidFighters ? { raidFighters: props.raidFighters } : {}),
    ...(props.foreign ? { foreign: props.foreign } : {}),
  });
  return null;
}

const flush = (): Promise<void> => act(async () => void (await Promise.resolve()));

function mount(
  selection: VillageTarget | null,
  persons: ScenePerson[],
  extra: {
    views?: readonly ExpeditionView[];
    lord?: LordAway | null;
    raidFighters?: ReadonlySet<number>;
  } = {},
  grid: MarchGrid | null = null,
) {
  const { scene, mode, modeSets } = fakeScene(grid);
  const setSelected = vi.fn();
  const render = (more: typeof extra): void =>
    act(() => root.render(<Probe {...{ selection, persons, scene, setSelected, ...more }} />));
  render(extra);
  return { mode, modeSets, setSelected, render };
}

/** Výprava vsi `villageId` s jednou skupinou lidí `ids` na mapě vsi scény. */
function expedition(villageId: string, journeyId: string, ids: number[]): ExpeditionView {
  return {
    journeyId,
    villageId,
    tick: 1,
    day: 1,
    home: { x: 2, y: 3 },
    homePos: { x: 0, z: 0 },
    hunt: null,
    fights: [],
    parties: [
      {
        id: 0,
        phase: 'out',
        controllable: true,
        leaderId: ids[0] ?? null,
        waitDaysLeft: null,
        horseWork: null,
        groups: [{ id: 0, cell: { x: 2, y: 3 }, pos: { x: 1, z: 1 }, goal: null, arrived: true }],
        people: ids.map((personId) => ({
          personId,
          group: 0,
          lord: false,
          rider: false,
          mounted: false,
          horse: null,
          horseId: null,
          wounded: false,
          strength: 1,
          female: false,
          child: false,
        })),
      },
    ],
    seen: {},
  };
}

describe('useExpeditionOrders – pravé tlačítko pro vybrané lidi', () => {
  it('se dvěma vybranými pošle jedno volání s oběma lidmi a mapou scény', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    const { mode } = mount({ kind: 'people', ids: [5, 6] }, [person(5, 30), person(6, 20)]);
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).toHaveBeenCalledTimes(1);
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [5, 6],
      animals: [],
      command: { kind: 'go', pos: { x: 10, z: 20 }, cell: { x: 2, y: 3 } },
    });
  });

  it('vybraný vůz (Úloha B2) jede s rozkazem – volání nese id vozů', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    const { mode } = mount({ kind: 'people', ids: [5], carts: [7] }, [person(5, 30)]);
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [5],
      carts: [7],
      animals: [],
      command: { kind: 'go', pos: { x: 10, z: 20 }, cell: { x: 2, y: 3 } },
    });
  });

  it('lidé s kusy dobytka (Úloha 15) – jedno volání s kusy výpravy a kusy vsi po druzích', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    const { mode } = mount(
      { kind: 'people', ids: [5], herd: { journeyId: 'j1', ids: [3], village: { sheep: [0, 1] } } },
      [person(5, 30)],
    );
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [5],
      animals: [3],
      villageAnimals: { sheep: 2 },
      command: { kind: 'go', pos: { x: 10, z: 20 }, cell: { x: 2, y: 3 } },
    });
  });

  it('dvojité pravé kliknutí nevyšle dvakrát', async () => {
    let finish: (v: unknown) => void = () => undefined;
    commandExpedition.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { mode } = mount({ kind: 'person', id: 5 }, [person(5, 30)]);
    act(() => {
      mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false });
      mode()?.order({ x: 11, z: 21 }, { x: 1, y: 1 }, { ctrl: false });
    });
    expect(commandExpedition).toHaveBeenCalledTimes(1);
    await act(async () => finish({ ok: true }));
  });

  it('dítě do 12 let: důvod u kurzoru a žádné volání', async () => {
    const { mode } = mount({ kind: 'person', id: 8 }, [person(8, 8, 'young')]);
    act(() => mode()?.order({ x: 10, z: 20 }, { x: 5, y: 6 }, { ctrl: false }));
    expect(commandExpedition).not.toHaveBeenCalled();
    expect(latest?.note).toMatchObject({
      text: 'Od 12 let.',
      tone: 'error',
      screen: { x: 5, y: 6 },
    });
  });

  it('dítě v boji nájezdu na ves (řízení mužů v nájezdu): klient neodmítne, Jdi jde na server', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    const { mode } = mount({ kind: 'person', id: 8 }, [person(8, 8, 'young')], {
      raidFighters: new Set([8]),
    });
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 5, y: 6 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [8],
      animals: [],
      command: { kind: 'go', pos: { x: 10, z: 20 }, cell: { x: 2, y: 3 } },
    });
    expect(latest?.note).toBeNull();
  });

  it('odpověď s chybou ukáže důvod u kurzoru a výběr zůstane', async () => {
    commandExpedition.mockResolvedValue({ error: 'Tam nedojde.' });
    const { mode, setSelected } = mount({ kind: 'people', ids: [5, 6] }, [
      person(5, 30),
      person(6, 20),
    ]);
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 7, y: 8 }, { ctrl: false }));
    await flush();
    expect(latest?.note).toMatchObject({ text: 'Tam nedojde.', tone: 'error' });
    expect(setSelected).not.toHaveBeenCalled();
  });

  it('u okraje mapy kurzor nebliká: popisek „Na sousední mapu“ režim rozkazu znovu nezapne', () => {
    // Martin 6. 12. 2026: „Kurzor "Na sousední mapu" problikává s normálním kurzorem“ – každé
    // vykreslení hooku zapínalo režim znovu a scéna tím vrátila kurzor na výchozí
    const { mode, modeSets } = mount({ kind: 'person', id: 5 }, [person(5, 30)]);
    const first = mode();
    // snímek po snímku nad okrajovým pásem: šipka přechodu a popisek u kurzoru
    for (let i = 0; i < 3; i++) {
      act(
        () =>
          void expect(mode()?.hover({ x: -950, z: i }, { x: 10 + i, y: 10 }, { ctrl: false })).toBe(
            'w-resize',
          ),
      );
    }
    expect(latest?.note).toMatchObject({ text: 'Na sousední mapu', tone: 'info' });
    expect(modeSets()).toBe(1);
    expect(mode()).toBe(first);
  });

  it('klik do okrajového pásu po najetí pošle Přes okraj; důvod odmítnutí zůstane u kurzoru', async () => {
    commandExpedition.mockResolvedValue({ error: 'Tam nedojde.' });
    const { mode } = mount({ kind: 'person', id: 5 }, [person(5, 30)]);
    act(() => void mode()?.hover({ x: 0, z: -950 }, { x: 4, y: 4 }, { ctrl: false }));
    await act(async () => mode()?.order({ x: 0, z: -950 }, { x: 4, y: 4 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [5],
      animals: [],
      command: { kind: 'cross', cell: { x: 2, y: 2 } },
    });
    expect(latest?.note).toMatchObject({ text: 'Tam nedojde.', tone: 'error' });
  });

  it('bez vybraných lidí režim rozkazu není (pravé tlačítko ruší výběr)', () => {
    const { mode } = mount({ kind: 'dwelling', id: 1 }, [person(5, 30)]);
    expect(mode()).toBeNull();
  });
});

describe('useExpeditionOrders – zajatci (Úloha 6 plánu 2026-12-08-captives-forest-herds)', () => {
  /** Výprava Lhoty (v1) s vlastním člověkem 5 a zajatou ženou Kněžic s týmž číslem 5. */
  function withCaptive(): ExpeditionView {
    const view = expedition('v1', 'j1', [5]);
    view.parties[0]!.captives = [
      {
        villageId: 'vk',
        personId: 5,
        group: 0,
        female: true,
        child: false,
        wounded: false,
        homeVillageId: 'vk',
        sinceDay: 1,
      },
    ];
    return view;
  }
  const captives: VillageTarget = {
    kind: 'captives',
    journeyId: 'j1',
    refs: [{ villageId: 'vk', personId: 5 }],
  };

  it('pravé tlačítko pošle rozkaz zajatcům – ves výpravy, lidé prázdní, zajatci vsí a číslem', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    const { mode } = mount(captives, [person(5, 30)], { views: [withCaptive()] });
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [],
      captives: [{ villageId: 'vk', personId: 5 }],
      command: { kind: 'go', pos: { x: 10, z: 20 }, cell: { x: 2, y: 3 } },
    });
  });

  it('tlačítka zajatce – Domů ano; klik na zajatce vybere zajatce jeho skupiny', () => {
    mount(captives, [person(5, 30)], { views: [withCaptive()] });
    expect(latest!.buttons).toEqual([
      expect.objectContaining({ personId: 5, captive: true, inParty: true, rider: false }),
    ]);
    expect(latest!.captivesOf('j1', { villageId: 'vk', personId: 5 })).toEqual([
      { villageId: 'vk', personId: 5 },
    ]);
    expect(latest!.captivesOf('j1', { villageId: 'v1', personId: 5 })).toBeNull();
  });

  // vlastní lidé a zajatci v jednom výběru (jako v 0 A.D.)
  const mixed: VillageTarget = {
    kind: 'people',
    ids: [5],
    captives: { journeyId: 'j1', refs: [{ villageId: 'vk', personId: 5 }] },
  };

  it('lidé se zajatci – Jdi sem jedním rozkazem: ves lidí, lidé i zajatci', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    const { mode } = mount(mixed, [person(5, 30)], { views: [withCaptive()] });
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [5],
      captives: [{ villageId: 'vk', personId: 5 }],
      animals: [],
      command: { kind: 'go', pos: { x: 10, z: 20 }, cell: { x: 2, y: 3 } },
    });
    // tlačítka: vlastní člověk i zajatec (Útok jen s vlastními lidmi – `expeditionButtons`)
    expect(latest!.buttons.map((b) => b.captive === true)).toEqual([false, true]);
  });

  it('lidé se zajatci – pravé tlačítko na nepřítele: Útok jen vlastním lidem, zajatci stojí', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    hitUnderCursor = { journeyId: 'jb', partyId: 2, own: false, personId: null, atWar: true };
    const { mode } = mount(mixed, [person(5, 30)], { views: [withCaptive()] });
    expect(mode()?.hover({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false })).toBe('crosshair');
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [5],
      command: { kind: 'attack', target: { journeyId: 'jb', partyId: 2 }, force: false },
    });
  });

  // Vejít a Vyjít (groups.md, řádky 41–45 – garrison v 0 A.D.)
  const enter = { kind: 'enter', target: { villageId: 'v1', dwellingId: 4 } };

  it('pravé tlačítko na vlastní stojící dům – Vejít (kurzor vejití); s lidmi jedním záměrem', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    villageUnderCursor = { kind: 'dwelling', id: 4 };
    const { mode } = mount(captives, [person(5, 30)], { views: [withCaptive()] });
    expect(mode()?.hover({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false })).toBe(ENTER_CURSOR);
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).toHaveBeenLastCalledWith({
      villageId: 'v1',
      people: [],
      captives: [{ villageId: 'vk', personId: 5 }],
      command: enter,
    });
    const both = mount(mixed, [person(5, 30)], { views: [withCaptive()] });
    await act(async () => both.mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).toHaveBeenLastCalledWith({
      villageId: 'v1',
      people: [5],
      captives: [{ villageId: 'vk', personId: 5 }],
      animals: [],
      command: enter,
    });
  });

  it('staveniště – důvod u kurzoru a nic se nepošle', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    villageUnderCursor = { kind: 'dwelling', id: 7 };
    const { mode } = mount(captives, [person(5, 30)], { views: [withCaptive()] });
    expect(mode()?.hover({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false })).toBe(FORBIDDEN_CURSOR);
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).not.toHaveBeenCalled();
    expect(latest!.note?.text).toBe('Dům nestojí.');
  });

  // vlastní lidé bez zajatců (building-capture.md – Rozhodnutí plánu 8): Vejít do domu vsi scény;
  // kdo vejde (lidé ze vsi jen ozbrojení), rozhodne server
  it('vybraní lidé bez zajatců – pravé tlačítko na vlastní stojící dům je Vejít', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    villageUnderCursor = { kind: 'dwelling', id: 4 };
    const { mode } = mount({ kind: 'people', ids: [5, 6] }, [person(5, 30), person(6, 40)]);
    expect(mode()?.hover({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false })).toBe(ENTER_CURSOR);
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [5, 6],
      animals: [],
      command: enter,
    });
    villageUnderCursor = { kind: 'dwelling', id: 7 };
    commandExpedition.mockClear();
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).not.toHaveBeenCalled();
    expect(latest!.note?.text).toBe('Dům nestojí.');
  });

  it('Vyjít z panelu domu pošle exit se zajatci domu; zajatci v domě už nejsou ve výběru', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    const view = withCaptive();
    view.parties[0]!.captives![0]!.inside = { villageId: 'v1', dwellingId: 4 };
    mount(captives, [person(5, 30)], { views: [view] });
    expect(latest!.buttons).toEqual([]);
    await act(async () => latest!.exitHouse(4, { x: 1, y: 1 }));
    await flush();
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [],
      captives: [{ villageId: 'vk', personId: 5 }],
      command: { kind: 'exit' },
    });
  });
});

describe('useExpeditionOrders – útok na zvíře lovu', () => {
  it('pravé tlačítko na zvíře pošle útok, ne rozkaz Jdi sem', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    quarryUnderCursor = true;
    const { mode } = mount({ kind: 'person', id: 5 }, [person(5, 30)]);
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).toHaveBeenCalledTimes(1);
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [5],
      command: { kind: 'strike' },
    });
  });

  it('odmítnutí serverem (žena) je důvod u kurzoru', async () => {
    commandExpedition.mockResolvedValue({ error: 'Na lov chodí jen muži.' });
    quarryUnderCursor = true;
    const { mode } = mount({ kind: 'person', id: 5 }, [person(5, 30)]);
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 4, y: 5 }, { ctrl: false }));
    await flush();
    expect(latest?.note).toMatchObject({
      text: 'Na lov chodí jen muži.',
      tone: 'error',
      screen: { x: 4, y: 5 },
    });
  });

  it('dítě do 12 let: důvod lovu bez volání serveru', () => {
    quarryUnderCursor = true;
    const { mode } = mount({ kind: 'person', id: 8 }, [person(8, 8, 'young')]);
    act(() => mode()?.order({ x: 10, z: 20 }, { x: 5, y: 6 }, { ctrl: false }));
    expect(commandExpedition).not.toHaveBeenCalled();
    expect(latest?.note).toMatchObject({ text: 'Na lov až od 14 let.' });
  });

  it('smíšený výběr (žena, dívka do 12 let a muž): klient neodmítne, útok jde na server', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    quarryUnderCursor = true;
    const woman: ScenePerson = { ...person(6, 25), sex: 'female' };
    const girl: ScenePerson = { ...person(7, 9, 'young'), sex: 'female' };
    const { mode } = mount({ kind: 'people', ids: [6, 7, 5] }, [woman, girl, person(5, 30)]);
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    // kdo z výběru smí, rozhodne server – klient odmítá, jen když nemůže nikdo
    expect(commandExpedition).toHaveBeenCalledTimes(1);
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [6, 7, 5],
      command: { kind: 'strike' },
    });
    expect(latest?.note ?? null).toBeNull();
  });
});

describe('useExpeditionOrders – dvě vsi hráče, stejné id osoby (id je jedinečné jen ve vsi)', () => {
  const views = [expedition('v1', 'j1', [7, 8]), expedition('v2', 'j2', [7, 9])];

  it('skupina člověka jen ve výpravě jeho vsi', () => {
    mount(null, [person(7, 30)], { views });
    expect(latest?.partyOf(7, undefined)).toEqual([7, 8]);
    expect(latest?.partyOf(7, 'v2')).toEqual([7, 9]);
    expect(latest?.partyOf(8, 'v2')).toBeNull();
  });

  it('rozkaz člověku jiné vsi jde do jeho vsi, člověku vsi scény do vsi scény', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    const far = mount({ kind: 'person', id: 7, villageId: 'v2' }, [person(7, 30)], { views });
    await act(async () => far.mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).toHaveBeenLastCalledWith(
      expect.objectContaining({ villageId: 'v2', people: [7] }),
    );
    expect(latest?.followed?.journeyId).toBe('j2');
    const near = mount({ kind: 'person', id: 7 }, [person(7, 30)], { views });
    await act(async () => near.mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).toHaveBeenLastCalledWith(
      expect.objectContaining({ villageId: 'v1', people: [7] }),
    );
    expect(latest?.followed?.journeyId).toBe('j1');
  });

  it('odznak vojvody zhasne, když jeho skupina z pohledů zmizí (doma), a vrátí se s další výpravou', () => {
    const lord: LordAway = { id: 7, name: 'Bořivoj', away: true };
    const { render } = mount(null, [person(7, 30)], { views, lord });
    expect(latest?.away).not.toBeNull();
    // skupina vojvody došla domů – ves to potvrdí až další den (`untilDay`)
    render({ views: [expedition('v2', 'j2', [7, 9])], lord });
    expect(latest?.away).toBeNull();
    // ves návrat potvrdila, pak vojvoda vyjel znovu
    render({ views: [], lord: { ...lord, away: false } });
    render({ views: [], lord });
    expect(latest?.away).not.toBeNull();
    render({ views, lord });
    expect(latest?.away).not.toBeNull();
    // ves potvrdí dřív, než dotazy skončí (pohledy ho ještě mají) – nová výprava odznak hned ukáže
    render({ views, lord: { ...lord, away: false } });
    render({ views: [], lord: { ...lord, away: false } });
    render({ views: [], lord });
    expect(latest?.away).not.toBeNull();
  });
});

describe('useExpeditionOrders – kurzor nad místem, kam se nedá dojít', () => {
  /** Mapa 200 × 200 m: levá půlka louka, od x = 0 pás hustého lesa (pace 0) široký 20 m, pak louka. */
  const grid = (): MarchGrid => {
    const width = 80;
    const pace = new Float32Array(width * width).fill(1);
    const flags = new Uint16Array(width * width);
    for (let j = 0; j < width; j++) {
      for (let i = 40; i < 48; i++) {
        pace[j * width + i] = 0;
        flags[j * width + i] = 1;
      }
    }
    return { width, height: width, originX: -100, originZ: -100, cellM: 2.5, pace, flags };
  };

  it('louka za hustým lesem (bez spojení) má kurzor zákazu, průchozí místo ne', () => {
    const { mode } = mount({ kind: 'people', ids: [5] }, [person(5, 30)], {}, grid());
    // les x = 0 .. 20; start (-50, 0) u domu
    expect(mode()?.hover({ x: 40, z: 0 }, { x: 1, y: 1 }, { ctrl: false })).toBe('not-allowed');
    expect(mode()?.hover({ x: -20, z: 30 }, { x: 1, y: 1 }, { ctrl: false })).toBe('');
    // okraj mapy: západní okraj je dosažitelný (šipka přechodu), východní za lesem ne
    expect(mode()?.hover({ x: -950, z: 0 }, { x: 1, y: 1 }, { ctrl: false })).toBe('w-resize');
    expect(mode()?.hover({ x: 950, z: 0 }, { x: 1, y: 1 }, { ctrl: false })).toBe('not-allowed');
  });

  it('hustý les s vybranými lidmi – kurzor Vejít, pravé tlačítko pošle enter s lesem (Úloha 11)', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    const { mode } = mount({ kind: 'people', ids: [5] }, [person(5, 30)], {}, grid());
    expect(mode()?.hover({ x: 10, z: 0 }, { x: 1, y: 1 }, { ctrl: false })).toBe(FOREST_CURSOR);
    await act(async () => mode()?.order({ x: 10, z: 0 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [5],
      animals: [],
      command: {
        kind: 'enter',
        target: { kind: 'forest', cell: { x: 2, y: 3 }, pos: { x: 10, z: 0 } },
      },
    });
  });

  it('nad dvorcem je s člověkem výpravy kurzor Domů, s lidmi doma ne (Martin 18. 11. 2026)', () => {
    const views = [expedition('v1', 'j1', [5])];
    const { mode } = mount({ kind: 'person', id: 5 }, [person(5, 30)], { views });
    expect(mode()?.hover({ x: 102, z: 97 }, { x: 1, y: 1 }, { ctrl: false })).toBe(HOME_CURSOR);
    expect(mode()?.hover({ x: 120, z: 100 }, { x: 1, y: 1 }, { ctrl: false })).toBe('');
    const home = mount({ kind: 'person', id: 6 }, [person(6, 30)], { views });
    expect(home.mode()?.hover({ x: 102, z: 97 }, { x: 1, y: 1 }, { ctrl: false })).toBe('');
  });
});

describe('useExpeditionOrders – panel hlídky (patrols.md – Co hráč vidí)', () => {
  const blocked = { blocked: true, feeCoins: 2, ownPass: true };
  const open = { blocked: false, feeCoins: 0, ownPass: true };

  it('stojící skupina: nastavení s volnými směry – bez lidí hlídky a mýta (Martin 6. 12. 2026)', () => {
    mount({ kind: 'person', id: 7 }, [person(7, 30)], { views: [expedition('v1', 'j1', [7, 8])] });
    expect(latest?.patrol?.settings).toEqual({ inward: open, outward: open });
    expect(latest?.patrol).not.toHaveProperty('people');
    expect(latest?.patrol).not.toHaveProperty('toll');
  });

  it('jedoucí skupina, skupina bez vojvody a člověk doma panel nemají', () => {
    const view = expedition('v1', 'j1', [7]);
    const party = view.parties[0]!;
    const moving = {
      ...view,
      parties: [{ ...party, groups: [{ ...party.groups[0]!, arrived: false }] }],
    };
    mount({ kind: 'person', id: 7 }, [person(7, 30)], { views: [moving] });
    expect(latest?.patrol).toBeNull();
    const lost = { ...view, parties: [{ ...party, controllable: false }] };
    mount({ kind: 'person', id: 7 }, [person(7, 30)], { views: [lost] });
    expect(latest?.patrol).toBeNull();
    mount({ kind: 'people', ids: [7, 9] }, [person(7, 30), person(9, 30)], { views: [view] });
    expect(latest?.patrol).toBeNull();
  });

  it('změna pošle příkaz patrol a panel ji ukáže hned; bez blokování pošle null', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    mount({ kind: 'person', id: 7 }, [person(7, 30)], { views: [expedition('v1', 'j1', [7])] });
    const next = { inward: blocked, outward: open };
    await act(async () => latest?.patrol?.set(next, { x: 1, y: 1 }));
    await flush();
    expect(commandExpedition).toHaveBeenLastCalledWith({
      villageId: 'v1',
      people: [7],
      command: { kind: 'patrol', settings: next },
    });
    expect(latest?.patrol?.settings).toEqual(next);
    await act(async () => latest?.patrol?.set({ inward: open, outward: open }, { x: 1, y: 1 }));
    await flush();
    expect(commandExpedition).toHaveBeenLastCalledWith(
      expect.objectContaining({ command: { kind: 'patrol', settings: null } }),
    );
  });

  it('odmítnutí serverem vrátí panel na nastavení ze serveru', async () => {
    commandExpedition.mockResolvedValue({ error: 'Je pryč.' });
    mount({ kind: 'person', id: 7 }, [person(7, 30)], { views: [expedition('v1', 'j1', [7])] });
    await act(async () => latest?.patrol?.set({ inward: blocked, outward: open }, { x: 5, y: 6 }));
    await flush();
    expect(latest?.patrol?.settings.inward).toEqual(open);
    expect(latest?.patrol?.busy).toBe(false);
    expect(latest?.note).toEqual({ text: 'Je pryč.', tone: 'error', screen: { x: 5, y: 6 } });
  });

  it('nastavení ze serveru (PartyView.patrol) i u lidí jiné vsi', () => {
    const view = expedition('v2', 'j2', [7]);
    const party = { ...view.parties[0]!, patrol: { inward: blocked, outward: open } };
    mount({ kind: 'person', id: 7, villageId: 'v2' }, [person(7, 30)], {
      views: [{ ...view, parties: [party] }],
    });
    expect(latest?.patrol?.settings.inward).toEqual(blocked);
  });
});

describe('useExpeditionOrders – Útok na skupinu (plán 2026-12-06-groups – Úloha A4)', () => {
  const ENEMY: JourneyHit = {
    journeyId: 'jb',
    partyId: 2,
    own: false,
    personId: null,
    atWar: true,
  };

  it('pravé tlačítko na člověka cizí skupiny ve válce pošle Útok bez síly (force false)', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    hitUnderCursor = ENEMY;
    const { mode } = mount({ kind: 'person', id: 5 }, [person(5, 30)]);
    expect(mode()?.hover({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false })).toBe('crosshair');
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [5],
      command: { kind: 'attack', target: { journeyId: 'jb', partyId: 2 }, force: false },
    });
  });

  it('pravé tlačítko na skupinu rodu mimo válku je rozkaz Jdi sem', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    hitUnderCursor = { ...ENEMY, atWar: false };
    const { mode } = mount({ kind: 'person', id: 5 }, [person(5, 30)]);
    expect(mode()?.hover({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false })).not.toBe('crosshair');
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).toHaveBeenCalledTimes(1);
    const sent = commandExpedition.mock.calls[0]![0] as { command: { kind: string } };
    expect(sent.command.kind).toBe('go');
  });

  it('tlačítko Útok + klik na člověka pošle Útok silou (force true) i bez války; režim skončí', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    hitUnderCursor = {
      journeyId: 'jc',
      partyId: 0,
      own: true,
      villageId: 'v2',
      personId: 4,
      atWar: false,
    };
    const { mode } = mount({ kind: 'person', id: 5 }, [person(5, 30)]);
    expect(mode()?.primary?.({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false })).toBe(false);
    act(() => latest!.attack.toggle());
    expect(latest!.attack.active).toBe(true);
    expect(mode()?.hover({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false })).toBe('crosshair');
    await act(
      async () => void mode()?.primary?.({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }),
    );
    await flush();
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [5],
      command: {
        kind: 'attack',
        target: { journeyId: 'jc', partyId: 0, personId: 4 },
        force: true,
      },
    });
    expect(latest!.attack.active).toBe(false);
  });

  it('tlačítko Útok + klik na zvíře lovu pošle útok na zvíře', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    quarryUnderCursor = true;
    const { mode } = mount({ kind: 'person', id: 5 }, [person(5, 30)]);
    act(() => latest!.attack.toggle());
    await act(
      async () => void mode()?.primary?.({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }),
    );
    await flush();
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [5],
      command: { kind: 'strike' },
    });
  });

  it('klik do prázdna i pravé tlačítko zaměřování zruší a nic nepošlou', async () => {
    const { mode } = mount({ kind: 'person', id: 5 }, [person(5, 30)]);
    act(() => latest!.attack.toggle());
    let consumed: boolean | undefined;
    act(() => {
      consumed = mode()?.primary?.({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false });
    });
    expect(consumed).toBe(true);
    expect(latest!.attack.active).toBe(false);
    act(() => latest!.attack.toggle());
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    expect(latest!.attack.active).toBe(false);
    expect(commandExpedition).not.toHaveBeenCalled();
  });

  it('tlačítko Útok + klik na karavanu kupců pošle Útok na karavanu (Úloha B14)', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    caravanUnderCursor = 'caravan:501:3';
    const { mode } = mount({ kind: 'person', id: 5 }, [person(5, 30)]);
    act(() => latest!.attack.toggle());
    expect(mode()?.hover({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false })).toBe('crosshair');
    await act(
      async () => void mode()?.primary?.({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }),
    );
    await flush();
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [5],
      command: { kind: 'attack', target: { caravanKey: 'caravan:501:3' }, force: true },
    });
  });

  it('pravé tlačítko na karavanu kupců je rozkaz Jdi sem – karavana není rod (Úloha B14)', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    caravanUnderCursor = 'caravan:501:3';
    const { mode } = mount({ kind: 'person', id: 5 }, [person(5, 30)]);
    expect(mode()?.hover({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false })).not.toBe('crosshair');
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    const sent = commandExpedition.mock.calls[0]![0] as { command: { kind: string } };
    expect(sent.command.kind).toBe('go');
  });

  it('vlastní výprava vybraných není cíl – klik zaměřování zruší', async () => {
    const views = [expedition('v1', 'j1', [5])];
    hitUnderCursor = { journeyId: 'j1', partyId: 0, own: true, personId: 5, atWar: false };
    const { mode } = mount({ kind: 'person', id: 5 }, [person(5, 30)], { views });
    act(() => latest!.attack.toggle());
    act(() => void mode()?.primary?.({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    expect(commandExpedition).not.toHaveBeenCalled();
    expect(latest!.attack.active).toBe(false);
  });
});

describe('useExpeditionOrders – kostel (plán 2026-12-10-church-attack – Úloha 11)', () => {
  const enter = { kind: 'enter', target: { kind: 'church', villageId: 'v1', churchId: 2 } };

  it('pravé tlačítko na vlastní kostel – Vejít (kurzor kostela); střecha i zeď', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    villageUnderCursor = { kind: 'church', id: 2 };
    churchUnderCursor = { id: 2 };
    const { mode } = mount({ kind: 'people', ids: [5] }, [person(5, 30)]);
    expect(mode()?.hover({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false })).toBe(CHURCH_CURSOR);
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [5],
      animals: [],
      command: enter,
    });
  });

  it('vyhořelý kostel – kurzor zákazu a „Kostel nestojí.“ bez volání; dítě – důvod člověka', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    churchUnderCursor = { id: 3 };
    const { mode } = mount({ kind: 'people', ids: [5] }, [person(5, 30)]);
    expect(mode()?.hover({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false })).toBe(FORBIDDEN_CURSOR);
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).not.toHaveBeenCalled();
    expect(latest!.note?.text).toBe('Kostel nestojí.');
    churchUnderCursor = { id: 2 };
    const child = mount({ kind: 'person', id: 6 }, [person(6, 8, 'young')]);
    await act(async () => child.mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    expect(commandExpedition).not.toHaveBeenCalled();
    expect(latest!.note?.text).not.toBe('Kostel nestojí.');
  });

  it('samotní zajatci jdou ke kostelu jako dosud (Jdi sem) – do kostela nevejdou', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    churchUnderCursor = { id: 2 };
    const captive = { kind: 'captives', journeyId: 'j1', refs: [{ villageId: 'vk', personId: 5 }] };
    const view = expedition('v1', 'j1', []);
    view.parties[0]!.captives = [
      {
        villageId: 'vk',
        personId: 5,
        group: 0,
        female: false,
        child: false,
        wounded: false,
        homeVillageId: 'vk',
        sinceDay: 1,
      },
    ];
    const { mode } = mount(captive as VillageTarget, [], { views: [view] });
    await act(async () => mode()?.order({ x: 10, z: 20 }, { x: 1, y: 1 }, { ctrl: false }));
    await flush();
    const sent = commandExpedition.mock.calls[0]![0] as { command: { kind: string } };
    expect(sent.command.kind).toBe('go');
  });

  it('Vyjít z panelu kostela pošle exit lidem hloučků v kostele (ves výpravy)', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    const view = expedition('v1', 'j1', [5, 6]);
    view.parties[0]!.groups[0]!.church = { villageId: 'v1', churchId: 2 };
    mount(null, [], { views: [view] });
    await act(async () => latest!.exitChurch(2, { x: 1, y: 1 }));
    await flush();
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [5, 6],
      command: { kind: 'exit' },
    });
    commandExpedition.mockClear();
    await act(async () => latest!.exitChurch(9, { x: 1, y: 1 }));
    await flush();
    expect(commandExpedition).not.toHaveBeenCalled();
  });

  it('Obchod skupiny jde na server celý (hostId, Dáš, Dostaneš, maxCoins)', () => {
    const command = {
      kind: 'trade' as const,
      hostId: 'v2',
      give: {},
      wants: { grain: 30 },
      maxCoins: 3,
    };
    const parsed = parseExpeditionInput({
      villageId: '8c1f0a52-5f6e-4a46-8f4b-0b5a6a3c9d11',
      people: [5],
      command: inputOf(command),
    });
    expect(parsed?.command).toEqual(command);
  });
});

describe('useExpeditionOrders – cizí budova (plán Dobývání budov – Úloha 10)', () => {
  const at = { x: 10, z: 20 };
  const px = { x: 1, y: 1 };
  const NO = { ctrl: false };
  const CTRL = { ctrl: true };

  /** Vojvoda 5 na cizí mapě vsi `vw` (ve válce); scéna ji ukazuje po `away.onSelect`. */
  function mountForeign(atHand: boolean, building = { kind: 'dwelling' as const, dwellingId: 4 }) {
    const home = fakeScene();
    const abroad = fakeScene();
    const view = expedition('v1', 'j1', [5]);
    view.parties[0]!.people[0]!.lord = true;
    view.parties[0]!.groups[0]!.cell = { x: 3, y: 3 };
    if (atHand) view.atHand = [{ villageId: 'vw', buildings: [building] }];
    const foreign = {
      scene: abroad.scene,
      mapSizeM: 1920,
      village: { villageId: 'vw', atWar: true },
    };
    const props = {
      selection: { kind: 'people', ids: [5] } as VillageTarget,
      persons: [person(5, 30)],
      scene: home.scene,
      setSelected: vi.fn(),
      views: [view],
      lord: { id: 5, name: 'Vojvoda', away: true },
      foreign,
    };
    act(() => root.render(<Probe {...props} />));
    act(() => latest!.away!.onSelect());
    return abroad.mode;
  }

  it('kurzor nad cizí budovou – Útok, s Ctrl zapálení; nad mostem s Ctrl beze změny', () => {
    villageUnderCursor = { kind: 'dwelling', id: 4 };
    const mode = mountForeign(false);
    expect(latest!.watching).not.toBeNull();
    expect(mode()?.hover(at, px, NO)).toBe(ATTACK_CURSOR);
    expect(mode()?.hover(at, px, CTRL)).toBe(BURN_CURSOR);
    villageUnderCursor = { kind: 'bridge', id: 1 };
    expect(mode()?.hover(at, px, CTRL)).not.toBe(BURN_CURSOR);
  });

  it('pravé tlačítko na budovu se zavřenými cizími lidmi – Útok, s Ctrl Útok s burn', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    villageUnderCursor = { kind: 'dwelling', id: 4 };
    const mode = mountForeign(false);
    await act(async () => mode()?.order(at, px, NO));
    await flush();
    expect(commandExpedition).toHaveBeenLastCalledWith(
      expect.objectContaining({
        command: { kind: 'attack', target: { villageId: 'vw', dwellingId: 4 }, force: false },
      }),
    );
    await act(async () => mode()?.order(at, px, CTRL));
    await flush();
    expect(commandExpedition).toHaveBeenLastCalledWith(
      expect.objectContaining({
        command: {
          kind: 'attack',
          target: { villageId: 'vw', dwellingId: 4, burn: true },
          force: false,
        },
      }),
    );
  });

  it('pravé tlačítko na cizí budovu k dispozici – Vejít (kurzor vejití)', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    villageUnderCursor = { kind: 'dwelling', id: 4 };
    const mode = mountForeign(true);
    expect(mode()?.hover(at, px, NO)).toBe(ENTER_CURSOR);
    await act(async () => mode()?.order(at, px, NO));
    await flush();
    expect(commandExpedition).toHaveBeenLastCalledWith(
      expect.objectContaining({
        command: { kind: 'enter', target: { villageId: 'vw', dwellingId: 4 } },
      }),
    );
  });

  it('nepřítel ve válce před budovou k dispozici – pravé tlačítko je Útok na něj, ne Vejít', async () => {
    // obránce v boji u cizí vsi klikne na útočníka, za kterým stojí dům té vsi (e2e group-attack):
    // postava pod kurzorem má přednost před stavbou za ní jako u výběru (`pickTarget`)
    commandExpedition.mockResolvedValue({ ok: true });
    villageUnderCursor = { kind: 'dwelling', id: 4 };
    hitUnderCursor = { journeyId: 'jb', partyId: 2, own: false, personId: null, atWar: true };
    const mode = mountForeign(true);
    expect(mode()?.hover(at, px, NO)).toBe(ATTACK_CURSOR);
    await act(async () => mode()?.order(at, px, NO));
    await flush();
    expect(commandExpedition).toHaveBeenLastCalledWith(
      expect.objectContaining({
        command: { kind: 'attack', target: { journeyId: 'jb', partyId: 2 }, force: false },
      }),
    );
  });

  it('Ctrl + pravé tlačítko na budovu k dispozici – Útok s burn, ne Vejít; kurzor zapálení', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    villageUnderCursor = { kind: 'dwelling', id: 4 };
    const mode = mountForeign(true);
    expect(mode()?.hover(at, px, CTRL)).toBe(BURN_CURSOR);
    await act(async () => mode()?.order(at, px, CTRL));
    await flush();
    expect(commandExpedition).toHaveBeenLastCalledWith(
      expect.objectContaining({
        command: {
          kind: 'attack',
          target: { villageId: 'vw', dwellingId: 4, burn: true },
          force: false,
        },
      }),
    );
  });

  it('zaměřování Útoku nad budovou k dispozici – kurzor Útoku, s Ctrl zapálení (ne vejití)', () => {
    villageUnderCursor = { kind: 'dwelling', id: 4 };
    const mode = mountForeign(true);
    act(() => latest!.attack.toggle());
    expect(mode()?.hover(at, px, NO)).toBe(ATTACK_CURSOR);
    expect(mode()?.hover(at, px, CTRL)).toBe(BURN_CURSOR);
  });

  it('Útok na kostel s Ctrl – burn bez way', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    churchUnderCursor = { id: 2 };
    const mode = mountForeign(false);
    await act(async () => mode()?.order(at, px, CTRL));
    await flush();
    expect(commandExpedition).toHaveBeenLastCalledWith(
      expect.objectContaining({
        command: {
          kind: 'attack',
          target: { villageId: 'vw', churchId: 2, burn: true },
          force: false,
        },
      }),
    );
  });
});

describe('useExpeditionOrders – výběr cizí budovy (plán Dobývání budov – Úloha 11)', () => {
  /** Vojvoda na cizí mapě vsi `vw`; obydlí 4 je k dispozici jen s `atHand`. */
  function mountPick(atHand: boolean, selection: VillageTarget) {
    const home = fakeScene();
    const abroad = fakeScene();
    const view = expedition('v1', 'j1', [5]);
    view.parties[0]!.people[0]!.lord = true;
    view.parties[0]!.groups[0]!.cell = { x: 3, y: 3 };
    if (atHand) {
      view.atHand = [{ villageId: 'vw', buildings: [{ kind: 'dwelling', dwellingId: 4 }] }];
    }
    const setSelected = vi.fn();
    const props = {
      selection,
      persons: [person(5, 30)],
      scene: home.scene,
      setSelected,
      views: [view],
      lord: { id: 5, name: 'Vojvoda', away: true },
      foreign: {
        scene: abroad.scene,
        mapSizeM: 1920,
        village: { villageId: 'vw', atWar: true },
      },
    };
    act(() => root.render(<Probe {...props} />));
    act(() => latest!.away!.onSelect());
    return { abroad, setSelected, props };
  }

  it('klik na obydlí k dispozici ho vybere a panel dostane ves, budovu a lidi uvnitř', () => {
    const house: VillageTarget = { kind: 'dwelling', id: 4 };
    const { abroad, setSelected, props } = mountPick(true, { kind: 'people', ids: [5] });
    act(() => abroad.select(house));
    expect(setSelected).toHaveBeenLastCalledWith(house);
    act(() => root.render(<Probe {...props} selection={house} />));
    expect(latest!.foreignBuilding).toEqual({
      villageId: 'vw',
      building: { kind: 'dwelling', dwellingId: 4 },
      inside: 0,
    });
  });

  it('Zapálit z panelu cizí budovy pošle set-fire bez vybraných lidí – muže vybere výprava', async () => {
    commandExpedition.mockResolvedValue({ ok: true });
    const house: VillageTarget = { kind: 'dwelling', id: 4 };
    const { abroad, props } = mountPick(true, { kind: 'people', ids: [5] });
    act(() => abroad.select(house));
    act(() => root.render(<Probe {...props} selection={house} />));
    const building = { kind: 'dwelling', dwellingId: 4 } as const;
    await act(async () =>
      latest!.command({ kind: 'set-fire', villageId: 'vw', building }, { x: 1, y: 1 }),
    );
    await flush();
    expect(commandExpedition).toHaveBeenCalledWith({
      villageId: 'v1',
      people: [],
      command: { kind: 'set-fire', villageId: 'vw', building },
    });
  });

  it('budova mimo atHand se nevybere a panel cizí budovy není', () => {
    const house: VillageTarget = { kind: 'dwelling', id: 4 };
    const { abroad, setSelected, props } = mountPick(false, { kind: 'people', ids: [5] });
    act(() => abroad.select(house));
    expect(setSelected).toHaveBeenLastCalledWith(null);
    act(() => root.render(<Probe {...props} selection={house} />));
    expect(latest!.foreignBuilding).toBeNull();
  });
});

// @vitest-environment jsdom
import { act, useState, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExpeditionView } from '@bohemia/game';
import type { LandscapeScene } from '@/lib/scene/landscape-scene';
import type { VillageTarget } from '@/lib/scene/village-picking';

vi.mock('@/app/game/actions/journey', () => ({ commandExpedition: vi.fn() }));

import { LordAwayBadge } from '../../hud/LordAwayBadge';
import { TargetButton } from '../../hud/selection/parts';
import { useExpeditionOrders, type ExpeditionOrders } from '../use-expedition-orders';
import { usePanelFocus, useSceneFocus, type FocusRequest } from '../use-panel-focus';

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

/** Scéna jen s tím, co výběr z panelu a výprava potřebují; `focusTarget` zaznamenává cíle. */
function fakeScene(): { scene: LandscapeScene; focused: VillageTarget[] } {
  const focused: VillageTarget[] = [];
  const scene = {
    focusTarget: (target: VillageTarget): void => {
      focused.push(target);
    },
    marchGrid: () => null,
    quarryAt: () => false,
    manorArea: () => null,
    dwellingPoint: () => null,
    setOrderMode: () => undefined,
    onSelect: () => () => undefined,
    setSelection: () => undefined,
  } as unknown as LandscapeScene;
  return { scene, focused };
}

const click = (testId: string): void =>
  act(() => {
    host
      .querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });

describe('výběr tlačítkem v panelu přesune pohled na objekt (Martin 6. 12. 2026)', () => {
  const HOUSE: VillageTarget = { kind: 'dwelling', id: 4 };

  function Panel(props: {
    scene: LandscapeScene | null;
    setSelected: (t: VillageTarget | null) => void;
  }): ReactElement {
    const panel = usePanelFocus(props.setSelected);
    useSceneFocus(props.scene, panel.request);
    return (
      <TargetButton
        src="/icons/house.png"
        name="Dům"
        testId="go-house"
        target={HOUSE}
        onSelectTarget={panel.select}
      />
    );
  }

  it('klik vybere cíl a scéna dostane požadavek vycentrovat na něj – i opakovaný', () => {
    const { scene, focused } = fakeScene();
    const setSelected = vi.fn();
    act(() => root.render(<Panel scene={scene} setSelected={setSelected} />));
    expect(focused).toEqual([]);
    click('go-house');
    expect(setSelected).toHaveBeenCalledWith(HOUSE);
    expect(focused).toEqual([HOUSE]);
    click('go-house');
    expect(focused).toEqual([HOUSE, HOUSE]);
  });

  it('scéna, která vznikne až po kliknutí (návrat z cizí mapy), starý požadavek nedostane', () => {
    const first = fakeScene();
    const setSelected = vi.fn();
    act(() => root.render(<Panel scene={null} setSelected={setSelected} />));
    click('go-house');
    act(() => root.render(<Panel scene={first.scene} setSelected={setSelected} />));
    expect(first.focused).toEqual([]);
    click('go-house');
    expect(first.focused).toEqual([HOUSE]);
    // jiná scéna (ves po návratu) – pohled na začátku nastaví sama
    const second = fakeScene();
    act(() => root.render(<Panel scene={second.scene} setSelected={setSelected} />));
    expect(second.focused).toEqual([]);
  });
});

describe('odznak vojvody: pohled na vojvodu, na cizí mapě přepnutí na ni', () => {
  const LORD = 7;
  const HOME = { x: 2, y: 3 };

  /** Výprava vsi v1 se skupinou vojvody (a druhého muže) na políčku `cell`. */
  const lordOut = (cell: { x: number; y: number }): ExpeditionView => ({
    journeyId: 'j1',
    villageId: 'v1',
    tick: 1,
    day: 1,
    home: HOME,
    homePos: { x: 0, z: 0 },
    hunt: null,
    fights: [],
    parties: [
      {
        id: 0,
        phase: 'out',
        controllable: true,
        leaderId: LORD,
        waitDaysLeft: null,
        horseWork: null,
        groups: [{ id: 0, cell, pos: { x: 40, z: 50 }, goal: null, arrived: false }],
        people: [LORD, 8].map((personId) => ({
          personId,
          group: 0,
          lord: personId === LORD,
          rider: true,
          mounted: true,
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
  });

  let orders: ExpeditionOrders | null = null;
  let request: FocusRequest | null = null;

  /**
   * Jako `VillageGame`: výběr ve stavu, odznak z `useExpeditionOrders`; scéna vsi, nebo – sleduje-li
   * hráč skupinu na cizí mapě – scéna té mapy (jen lidé).
   */
  function Game(props: {
    views: readonly ExpeditionView[];
    home: LandscapeScene | null;
    foreign: LandscapeScene | null;
  }): ReactElement | null {
    const [selected, setSelected] = useState<VillageTarget | null>(null);
    const panel = usePanelFocus(setSelected);
    request = panel.request;
    useSceneFocus(props.home, panel.request);
    orders = useExpeditionOrders({
      villageId: 'v1',
      selection: selected,
      setSelected,
      selectFromPanel: panel.select,
      views: props.views,
      persons: [],
      scene: props.home,
      lord: { id: LORD, name: 'Bořivoj', away: true },
      homeCell: HOME,
      mapSizeM: 1920,
      refresh: () => undefined,
    });
    if (orders.watching) return <ForeignView scene={props.foreign} request={panel.request} />;
    return orders.away ? <LordAwayBadge {...orders.away} /> : null;
  }

  function ForeignView(props: {
    scene: LandscapeScene | null;
    request: FocusRequest | null;
  }): ReactElement | null {
    useSceneFocus(props.scene, props.request, 'people');
    return orders?.away ? <LordAwayBadge {...orders.away} /> : null;
  }

  it('vojvoda na mapě vsi: pohled scény vsi jde na jeho skupinu', () => {
    const home = fakeScene();
    const views = [lordOut(HOME)];
    act(() => root.render(<Game views={views} home={home.scene} foreign={null} />));
    click('lord-away-badge');
    expect(orders?.watching).toBeNull();
    expect(home.focused).toEqual([{ kind: 'people', ids: [LORD, 8] }]);
  });

  it('vojvoda na cizí mapě: scéna přepne na jeho mapu, tam už další klik jen vycentruje', () => {
    const home = fakeScene();
    const foreign = fakeScene();
    const views = [lordOut({ x: 3, y: 3 })];
    act(() => root.render(<Game views={views} home={home.scene} foreign={null} />));
    click('lord-away-badge');
    // přepnutí na cizí mapu – pohled na skupinu nastaví scéna mapy při vzniku (journey.md)
    expect(orders?.watching).toEqual({ x: 3, y: 3 });
    expect(request?.target).toEqual({ kind: 'people', ids: [LORD, 8] });
    // scéna cizí mapy je hotová; scéna vsi se odpojila
    act(() => root.render(<Game views={views} home={null} foreign={foreign.scene} />));
    expect(foreign.focused).toEqual([]);
    click('lord-away-badge');
    expect(orders?.watching).toEqual({ x: 3, y: 3 });
    expect(foreign.focused).toEqual([{ kind: 'people', ids: [LORD, 8] }]);
  });
});

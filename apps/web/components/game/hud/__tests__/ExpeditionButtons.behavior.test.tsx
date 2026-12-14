// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExpeditionCommand } from '@bohemia/game';
import {
  expeditionButtons,
  expeditionPersonState,
  OPEN_PATROL,
  type ExpeditionPersonState,
  type PatrolPanel,
} from '@/lib/expedition-buttons';
import type { PartyView } from '@/lib/journey-view';
import type { ScenePerson } from '@/lib/person-view';
import { ExpeditionButtons } from '../ExpeditionButtons';

// Osedlat, Sesednout a Domů v panelu vybraných (expeditions.md – Co hráč vidí): kdy se ukážou,
// kdy zašednou a s jakým důvodem, klik pošle příkaz.

const person = (o: Partial<ExpeditionPersonState> = {}): ExpeditionPersonState => ({
  personId: 1,
  rider: true,
  mounted: false,
  horse: null,
  inParty: false,
  atHomeMap: true,
  horseWork: false,
  striking: false,
  ...o,
});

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

async function mount(
  people: ExpeditionPersonState[],
  command: (c: ExpeditionCommand) => void = vi.fn(),
): Promise<void> {
  await act(async () => {
    root.render(<ExpeditionButtons people={people} command={command} />);
  });
}

const q = (id: string): HTMLButtonElement | null => host.querySelector(`[data-testid="${id}"]`);
const tip = (id: string): string =>
  q(id)?.parentElement?.querySelector('[role="tooltip"]')?.textContent ?? '';

describe('expeditionButtons', () => {
  it('vojvoda doma bez koně u sebe – Osedlat povolené', () => {
    expect(expeditionButtons([person()]).saddle).toBe('enabled');
  });

  it('vojvoda na cizí mapě s koněm v ohradě – Osedlat zašedlé „Kůň je doma.“', () => {
    const away = person({ inParty: true, atHomeMap: false });
    expect(expeditionButtons([away]).saddle).toEqual({ disabled: 'Kůň je doma.' });
    // kůň vedle něj (vedený) – osedlat jde
    expect(expeditionButtons([{ ...away, horse: 'led' }]).saddle).toBe('enabled');
  });

  it('skupina právě sedlá – Osedlat zašedlé', () => {
    expect(expeditionButtons([person({ inParty: true, horseWork: true })]).saddle).toEqual({
      disabled: 'Skupina právě sedlá.',
    });
  });

  it('útočník v souboji se zvěří – Osedlat i Sesednout zašedlé s důvodem', () => {
    const reason = { disabled: 'Je v souboji se zvěří.' };
    expect(expeditionButtons([person({ inParty: true, striking: true })]).saddle).toEqual(reason);
    expect(
      expeditionButtons([person({ inParty: true, mounted: true, striking: true })]).dismount,
    ).toEqual(reason);
  });

  it('vesničan – Osedlat i Sesednout skryté; Útok má každý', () => {
    const villager = person({ rider: false });
    expect(expeditionButtons([villager])).toEqual({
      saddle: 'hidden',
      dismount: 'hidden',
      disarm: 'hidden',
      home: 'hidden',
      attack: 'enabled',
      exit: 'hidden',
      trade: 'hidden',
      tradeTarget: null,
      loot: null,
    });
  });

  it('jezdec na koni – Sesednout, Osedlat skryté; ve skupině Domů', () => {
    const states = expeditionButtons([person({ mounted: true, horse: 'ridden', inParty: true })]);
    expect(states).toEqual({
      saddle: 'hidden',
      dismount: 'enabled',
      disarm: 'hidden',
      home: 'enabled',
      attack: 'enabled',
      exit: 'hidden',
      trade: 'hidden',
      tradeTarget: null,
      loot: null,
    });
  });
});

describe('ExpeditionButtons', () => {
  it('ikony bez slov, název a důvod v popisku, klik pošle příkaz', async () => {
    const command = vi.fn();
    await mount([person()], command);
    expect(q('expedition-saddle')?.textContent).toBe('');
    expect(q('expedition-saddle')?.getAttribute('aria-label')).toBe('Osedlat');
    expect(q('expedition-dismount')).toBeNull();
    expect(q('expedition-home')).toBeNull();
    act(() => q('expedition-saddle')?.click());
    expect(command).toHaveBeenCalledWith(
      { kind: 'saddle' },
      expect.objectContaining({ x: 0, y: 0 }),
    );
  });

  it('ve skupině Domů pošle rozkaz domů, Sesednout dismount', async () => {
    const command = vi.fn();
    await mount([person({ mounted: true, horse: 'ridden', inParty: true })], command);
    act(() => q('expedition-home')?.click());
    expect(command).toHaveBeenLastCalledWith(
      { kind: 'order', order: { kind: 'home' } },
      expect.anything(),
    );
    act(() => q('expedition-dismount')?.click());
    expect(command).toHaveBeenLastCalledWith({ kind: 'dismount' }, expect.anything());
  });

  it('klik na Odzbrojit pošle { kind: "disarm" }; popisek jen v Tooltip', async () => {
    const command = vi.fn();
    await mount([person({ inParty: true, disarmable: true })], command);
    expect(q('expedition-disarm')?.textContent).toBe('');
    expect(q('expedition-disarm')?.getAttribute('aria-label')).toBe('Odzbrojit');
    act(() => q('expedition-disarm')?.click());
    expect(command).toHaveBeenLastCalledWith({ kind: 'disarm' }, expect.anything());
  });

  it('zašedlé Osedlat nese důvod a klik nic neposílá', async () => {
    const command = vi.fn();
    await mount([person({ inParty: true, atHomeMap: false })], command);
    expect(q('expedition-saddle')?.disabled).toBe(true);
    expect(tip('expedition-saddle')).toContain('Kůň je doma.');
    act(() => q('expedition-saddle')?.click());
    expect(command).not.toHaveBeenCalled();
  });

  it('nikdo nic nemůže – nic se nevykreslí', async () => {
    await mount([person({ rider: false })]);
    expect(q('expedition-buttons')).toBeNull();
  });
});

describe('ExpeditionButtons – stráž jako rozcestník (patrols.md – Rozhraní hlídky)', () => {
  // Martin 6. 12. 2026: „tlačítko pro stráž bude vedle tlačítka pro návrat domů a bude fungovat
  // jako rozcestník. Až po kliknutí na něj se vybírají parametry.“
  const standing = person({ inParty: true, atHomeMap: false });
  const panel = (o: Partial<PatrolPanel> = {}): PatrolPanel => ({
    settings: OPEN_PATROL,
    busy: false,
    set: vi.fn(),
    ...o,
  });
  const mountPatrol = async (patrol: PatrolPanel | null): Promise<void> => {
    await act(async () => {
      root.render(<ExpeditionButtons people={[standing]} command={vi.fn()} patrol={patrol} />);
    });
  };
  const rows = (): Element | null => host.querySelector('[data-testid="patrol-panel"]');

  it('tlačítko stráže stojí hned vedle Domů; parametry hlídky až po kliknutí', async () => {
    await mountPatrol(panel());
    const items = [...q('expedition-buttons')!.children];
    const at = (id: string): number => items.findIndex((el) => el.contains(q(id)));
    expect(at('expedition-patrol')).toBe(at('expedition-home') + 1);
    expect(tip('expedition-patrol')).toBe('Stráž');
    expect(q('expedition-patrol')?.getAttribute('aria-expanded')).toBe('false');
    expect(rows()).toBeNull();
    act(() => q('expedition-patrol')?.click());
    expect(q('expedition-patrol')?.getAttribute('aria-expanded')).toBe('true');
    expect(rows()?.querySelector('[data-testid="patrol-inward"]')).not.toBeNull();
    expect(rows()?.querySelector('[data-testid="patrol-outward"]')).not.toBeNull();
  });

  it('druhý klik, Esc i klik jinam nastavení zavřou; klik do nastavení ne', async () => {
    await mountPatrol(panel());
    act(() => q('expedition-patrol')?.click());
    act(() => q('expedition-patrol')?.click());
    expect(rows()).toBeNull();

    act(() => q('expedition-patrol')?.click());
    const esc = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true });
    act(() => {
      document.body.dispatchEvent(esc);
    });
    expect(rows()).toBeNull();

    act(() => q('expedition-patrol')?.click());
    act(() => {
      q('patrol-inward-blocked')?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    expect(rows()).not.toBeNull();
    act(() => {
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    expect(rows()).toBeNull();
  });

  it('Esc zavře jen nastavení – výběr (klávesy vsi) ho nedostane', async () => {
    const seen = vi.fn();
    window.addEventListener('keydown', seen);
    try {
      await mountPatrol(panel());
      act(() => q('expedition-patrol')?.click());
      act(() => {
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }),
        );
      });
      expect(seen).not.toHaveBeenCalled();
      act(() => {
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }),
        );
      });
      expect(seen).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('keydown', seen);
    }
  });

  it('změna v nastavení pošle celé nastavení hlídky; lidé hlídky ani mýto v panelu nejsou', async () => {
    const set = vi.fn();
    await mountPatrol(panel({ set }));
    act(() => q('expedition-patrol')?.click());
    act(() => q('patrol-inward-blocked')?.click());
    expect(set).toHaveBeenCalledWith(
      { ...OPEN_PATROL, inward: { ...OPEN_PATROL.inward, blocked: true } },
      expect.anything(),
    );
    expect(host.querySelector('[data-testid="patrol-people"]')).toBeNull();
    expect(host.querySelector('[data-testid^="patrol-toll"]')).toBeNull();
  });

  it('ikona stráže ukáže, jestli hlídka některý směr hlídá', async () => {
    const icon = (): string =>
      q('expedition-patrol')?.querySelector('img')?.getAttribute('src') ?? '';
    await mountPatrol(panel());
    expect(icon()).toContain('village-open');
    await mountPatrol(
      panel({
        settings: { ...OPEN_PATROL, outward: { blocked: true, feeCoins: 2, ownPass: true } },
      }),
    );
    expect(icon()).toContain('village-closed');
  });

  it('skupina nestojí (bez panelu hlídky) – tlačítko stráže není', async () => {
    await mountPatrol(panel());
    act(() => q('expedition-patrol')?.click());
    await mountPatrol(null);
    expect(q('expedition-patrol')).toBeNull();
    expect(rows()).toBeNull();
  });
});

describe('expeditionPersonState', () => {
  const villager: ScenePerson = {
    id: 7,
    age: 30,
    sex: 'male',
    home: 1,
    role: 'smith',
    expedition: { strength: 1, rider: true },
  };

  it('doma: jezdec bez skupiny – Osedlat ano, Domů ne', () => {
    expect(expeditionPersonState(villager, 7, [], null)).toMatchObject({
      rider: true,
      inParty: false,
    });
  });

  it('ves ho má ještě pryč, ale ve skupině není (hlouček došel domů) – tlačítka nemá', () => {
    const back: ScenePerson = {
      ...villager,
      expedition: { strength: 1, rider: true, inParty: true },
    };
    expect(expeditionPersonState(back, 7, [], null)).toBeNull();
  });
});

describe('Útok (plán 2026-12-06-groups – Úloha A4)', () => {
  it('Útok u člena skupiny, člověka doma i v cizím boji (obránce řídí své lidi – Úloha B6)', () => {
    expect(expeditionButtons([person({ rider: false })]).attack).toBe('enabled');
    expect(expeditionButtons([person({ inParty: true })]).attack).toBe('enabled');
    const engaged = person({ inParty: true, engaged: true });
    expect(expeditionButtons([engaged]).attack).toBe('enabled');
    expect(expeditionButtons([engaged, person({ personId: 2 })]).attack).toBe('enabled');
    expect(expeditionButtons([]).attack).toBe('hidden');
  });

  it('ikona meče bez slov, název v popisku; klik přepne zaměřování', async () => {
    const toggle = vi.fn();
    await act(async () => {
      root.render(
        <ExpeditionButtons
          people={[person({ rider: false })]}
          command={vi.fn()}
          attack={{ active: false, toggle }}
        />,
      );
    });
    const button = q('expedition-attack')!;
    expect(button.querySelector('img')?.getAttribute('src')).toBe('/icons/house/sword.png');
    expect(button.textContent).toBe('');
    expect(tip('expedition-attack')).toBe('Útok');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    act(() => button.click());
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it('zaměřování běží – tlačítko stisknuté; obránce v boji – Útok jde jako útočníkovi', async () => {
    const toggle = vi.fn();
    await act(async () => {
      root.render(
        <ExpeditionButtons
          people={[person({ rider: false })]}
          command={vi.fn()}
          attack={{ active: true, toggle }}
        />,
      );
    });
    expect(q('expedition-attack')?.getAttribute('aria-pressed')).toBe('true');
    await act(async () => {
      root.render(
        <ExpeditionButtons
          people={[person({ inParty: true, engaged: true })]}
          command={vi.fn()}
          attack={{ active: false, toggle }}
        />,
      );
    });
    // obránce v boji – Útok jde jako útočníkovi (Úloha B6)
    expect(q('expedition-attack')?.disabled).toBe(false);
    act(() => q('expedition-attack')!.click());
    expect(toggle).toHaveBeenCalled();
  });

  it('bez zaměřování (attack chybí) – Útok se neukáže', async () => {
    await mount([person({ inParty: true })]);
    expect(q('expedition-attack')).toBeNull();
  });

  it('člen napadené skupiny – engaged', () => {
    const party = {
      id: 0,
      phase: 'out' as const,
      controllable: false,
      leaderId: 3,
      waitDaysLeft: null,
      horseWork: null,
      engaged: { journeyId: 'jb', fightId: 4 },
      groups: [{ id: 0, cell: { x: 1, y: 0 }, pos: { x: 0, z: 0 }, goal: null, arrived: true }],
      people: [
        {
          personId: 3,
          group: 0,
          lord: true,
          rider: false,
          mounted: false,
          horse: null,
          horseId: null,
          wounded: false,
          strength: 2,
          female: false,
          child: false,
        },
      ],
    };
    expect(expeditionPersonState(undefined, 3, [party], null)).toMatchObject({
      inParty: true,
      engaged: true,
    });
  });
});

describe('Útok na ves – kořist (plán 2026-12-06-groups – Úloha B4b; Pobít / Odvést / Nechat zrušeno)', () => {
  const raid = (o: Partial<NonNullable<ExpeditionPersonState['raid']>> = {}) => ({
    party: 0,
    target: 'knezice' as string | null,
    surrendered: 'lead' as const,
    foodKg: 0,
    livestock: 0,
    led: 0,
    ...o,
  });

  it('kořist součtem za skupiny (bez zdvojení); bez kořisti nic', () => {
    const states = expeditionButtons([
      person({ personId: 1, inParty: true, raid: raid({ foodKg: 40, livestock: 6, led: 2 }) }),
      person({ personId: 2, inParty: true, raid: raid({ foodKg: 40, livestock: 6, led: 2 }) }),
      person({ personId: 3, inParty: true, raid: raid({ party: 1, target: null, foodKg: 5 }) }),
    ]);
    expect(states.loot).toEqual({ foodKg: 45, livestock: 6, led: 2 });
    expect(expeditionButtons([person({ inParty: true })]).loot).toBeNull();
  });

  it('tlačítka Pobít / Odvést / Nechat nejsou (groups.md, řádek 39), kořist ano', async () => {
    await mount(
      [person({ inParty: true, raid: raid({ surrendered: 'kill', foodKg: 20, livestock: 3 }) })],
      vi.fn(),
    );
    expect(host.querySelector('[data-testid^="expedition-surrender-"]')).toBeNull();
    expect(host.querySelector('[data-testid="expedition-loot-food"]')?.textContent).toBe('20');
    expect(host.querySelector('[data-testid="expedition-loot-livestock"]')?.textContent).toBe('3');
    expect(host.querySelector('[data-testid="expedition-loot-led"]')).toBeNull();
  });

  it('zajatec (Úloha 6 plánu 2026-12-08-captives-forest-herds) – Domů ano, Osedlat, Sesednout a Útok ne', () => {
    const captive = person({ inParty: true, rider: false, captive: true });
    expect(expeditionButtons([captive])).toMatchObject({
      saddle: 'hidden',
      dismount: 'hidden',
      disarm: 'hidden',
      home: 'enabled',
      attack: 'hidden',
    });
    // s vlastním člověkem Útok ano (zajatce server z útoku vynechá)
    expect(expeditionButtons([captive, person({ inParty: true })]).attack).toBe('enabled');
  });

  it('člen skupiny, která vede nájezd – raid ze skupiny', () => {
    const party = {
      id: 2,
      phase: 'out' as const,
      controllable: true,
      leaderId: 3,
      waitDaysLeft: null,
      horseWork: null,
      raid: { target: 'knezice', surrendered: 'leave' as const, foodKg: 9, livestock: 0, led: 1 },
      groups: [{ id: 0, cell: { x: 1, y: 0 }, pos: { x: 0, z: 0 }, goal: null, arrived: true }],
      people: [
        {
          personId: 3,
          group: 0,
          lord: true,
          rider: false,
          mounted: false,
          horse: null,
          horseId: null,
          wounded: false,
          strength: 2,
          female: false,
          child: false,
        },
      ],
    };
    expect(expeditionPersonState(undefined, 3, [party], null)?.raid).toEqual({
      party: 2,
      target: 'knezice',
      surrendered: 'leave',
      foodKg: 9,
      livestock: 0,
      led: 1,
    });
  });
});

describe('Vyjít z hustého lesa (groups.md, řádky 44–46; Úloha 11 plánu 2026-12-08-captives-forest-herds)', () => {
  it('lidé v lese – jen Vyjít (rozkazy uvnitř neplatí); venku Vyjít není', () => {
    const inside = person({ rider: false, inParty: true, inForest: true });
    expect(expeditionButtons([inside])).toMatchObject({
      saddle: 'hidden',
      home: 'hidden',
      attack: 'hidden',
      exit: 'enabled',
    });
    expect(expeditionButtons([person({ inParty: true })]).exit).toBe('hidden');
  });

  it('ikona brány bez slov, název v popisku; klik pošle exit', async () => {
    const command = vi.fn();
    await mount([person({ rider: false, inParty: true, inForest: true })], command);
    expect(q('expedition-home')).toBeNull();
    expect(q('expedition-exit')?.textContent).toBe('');
    expect(q('expedition-exit')?.getAttribute('aria-label')).toBe('Vyjít');
    act(() => q('expedition-exit')?.click());
    expect(command).toHaveBeenCalledWith({ kind: 'exit' }, expect.objectContaining({ x: 0 }));
  });

  it('člen hloučku v lese (`PartyView.groups[].forest`) – inForest', () => {
    const party = {
      id: 0,
      phase: 'out',
      controllable: true,
      leaderId: 7,
      waitDaysLeft: null,
      horseWork: null,
      groups: [
        { id: 3, cell: { x: 0, y: 0 }, pos: { x: 1, z: 1 }, goal: null, arrived: true, forest: 5 },
      ],
      people: [
        {
          personId: 7,
          group: 3,
          lord: false,
          rider: false,
          mounted: false,
          horse: null,
          horseId: null,
          wounded: false,
          strength: 1,
          female: false,
          child: false,
        },
      ],
    } as Parameters<typeof expeditionPersonState>[2][number];
    expect(expeditionPersonState(undefined, 7, [party], null)).toMatchObject({ inForest: true });
    // v kostele jako v lese – jen Vyjít (plán 2026-12-10-church-attack – Úloha 11)
    const inChurch = {
      ...party,
      groups: party.groups.map((g) => ({
        id: g.id,
        cell: g.cell,
        pos: g.pos,
        goal: g.goal,
        arrived: g.arrived,
        church: { villageId: 'v1', churchId: 2 },
      })),
    };
    expect(expeditionPersonState(undefined, 7, [inChurch], null)).toMatchObject({
      inForest: true,
    });
  });
});

describe('Obchod skupiny (plán 2026-12-11-group-trade – Úloha 7)', () => {
  const trade = (party: number): NonNullable<ExpeditionPersonState['trade']> => ({
    party,
    home: 'v-1',
    villageId: 'v-2',
    name: 'Lhota',
    houseId: null,
    carried: { meat: 10 },
    room: 100,
  });

  it('tlačítko jen u skupiny se vsí; lidé téže skupiny jsou v cíli', () => {
    const states = expeditionButtons([
      person({ personId: 1, inParty: true, trade: trade(5) }),
      person({ personId: 2, inParty: true, trade: trade(5) }),
      person({ personId: 3, inParty: true, trade: trade(6) }),
    ]);
    expect(states.trade).toBe('enabled');
    expect(states.tradeTarget).toEqual({
      home: 'v-1',
      hostId: 'v-2',
      name: 'Lhota',
      people: [1, 2],
    });
    expect(expeditionButtons([person({ inParty: true })]).trade).toBe('hidden');
  });

  it('rod vsi ve válce – zašedlé s důvodem', () => {
    const states = expeditionButtons([person({ inParty: true, tradeWhy: 'at-war' })]);
    expect(states.trade).toEqual({ disabled: 'Rod vsi je s vámi ve válce.' });
    expect(states.tradeTarget).toBeNull();
  });

  it('člen skupiny se `trade` v pohledu má stav s obchodem', () => {
    const view = {
      id: 5,
      people: [{ personId: 3, group: 1, rider: false, mounted: false, horse: null }],
      groups: [{ id: 1, cell: { x: 0, y: 0 } }],
      horseWork: null,
      trade: { villageId: 'v-2', name: 'Lhota', houseId: null, home: 'v-1', carried: {}, room: 5 },
    } as unknown as PartyView;
    expect(expeditionPersonState(undefined, 3, [view], null)?.trade).toMatchObject({
      party: 5,
      villageId: 'v-2',
    });
  });

  it('tlačítko Obchod otevře dialog a potvrzení pošle příkaz', async () => {
    const command = vi.fn();
    const quote = vi.fn(() =>
      Promise.resolve({
        prices: { grain: 0.1 },
        sells: { grain: 500 },
        buys: {},
        carried: {},
        coins: 100,
        hostCoins: 0,
        room: 200,
      }),
    );
    await act(async () => {
      root.render(
        <ExpeditionButtons
          people={[person({ personId: 1, inParty: true, trade: trade(5) })]}
          command={command}
          tradeQuote={quote}
        />,
      );
    });
    expect(q('expedition-trade')).not.toBeNull();
    await act(async () => q('expedition-trade')?.click());
    expect(quote).toHaveBeenCalledWith({
      home: 'v-1',
      hostId: 'v-2',
      name: 'Lhota',
      people: [1],
    });
    const plus = document.body.querySelector<HTMLElement>(
      '[data-testid="group-trade-want-grain-plus"]',
    );
    await act(async () => plus?.click());
    await act(async () =>
      document.body.querySelector<HTMLElement>('[data-testid="group-trade-confirm"]')?.click(),
    );
    expect(command).toHaveBeenCalledWith(
      { kind: 'trade', hostId: 'v-2', give: {}, wants: { grain: 10 }, maxCoins: 1 },
      expect.anything(),
    );
  });
});

describe('Odvoz – Obchod skupiny ve vsi ve válce (plán Dobývání budov – Úloha 11)', () => {
  const take = {
    home: 'lhota',
    villageId: 'knezice',
    name: 'Kněžice',
    atHand: { goods: { coins: 12, ironBars: 40 }, raw: { oreKg: 30 } },
    carried: {},
    room: 75,
    party: 4,
  };

  it('za války je Obchod aktivní s režimem odvozu; bez vybavení k odvozu zašedlý důvod války', () => {
    expect(expeditionButtons([person({ take, tradeWhy: 'at-war' })]).trade).toBe('enabled');
    expect(expeditionButtons([person({ take, tradeWhy: 'at-war' })]).tradeTarget).toEqual({
      home: 'lhota',
      hostId: 'knezice',
      name: 'Kněžice',
      people: [1],
      take: { ...take, party: undefined },
    });
    expect(expeditionButtons([person({ tradeWhy: 'at-war' })]).trade).toEqual({
      disabled: 'Rod vsi je s vámi ve válce.',
    });
  });

  it('dialog pošle take-goods se zbožím i surovinami a nic z toho neposílá jako trade', async () => {
    const command = vi.fn();
    await act(async () => {
      root.render(
        <ExpeditionButtons
          people={[person({ take, tradeWhy: 'at-war' })]}
          command={command}
          tradeQuote={() => Promise.reject(new Error('Odvoz se na cenu neptá'))}
        />,
      );
    });
    expect(q('expedition-trade')?.disabled).toBe(false);
    await act(async () => {
      q('expedition-trade')?.click();
    });
    const click = async (id: string, times = 1): Promise<void> => {
      for (let i = 0; i < times; i++) {
        await act(async () => {
          document.body.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)?.click();
        });
      }
    };
    await click('group-trade-want-coins-plus', 12);
    await click('group-trade-want-oreKg-plus', 3);
    // Dáš je prázdná
    expect(
      document.body.querySelectorAll('[data-testid^="group-trade-give-"][data-testid$="-plus"]'),
    ).toHaveLength(0);
    await click('group-trade-confirm');
    expect(command).toHaveBeenCalledWith(
      { kind: 'take-goods', villageId: 'knezice', wants: { coins: 12 }, raw: { oreKg: 30 } },
      expect.anything(),
    );
  });
});

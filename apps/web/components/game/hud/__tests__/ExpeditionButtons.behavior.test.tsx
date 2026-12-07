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
      home: 'hidden',
      attack: 'enabled',
      surrender: null,
      loot: null,
    });
  });

  it('jezdec na koni – Sesednout, Osedlat skryté; ve skupině Domů', () => {
    const states = expeditionButtons([person({ mounted: true, horse: 'ridden', inParty: true })]);
    expect(states).toEqual({
      saddle: 'hidden',
      dismount: 'enabled',
      home: 'enabled',
      attack: 'enabled',
      surrender: null,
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
  it('Útok u člena skupiny i člověka doma; zašedlý „V boji.“, jsou-li všichni v napadené skupině', () => {
    expect(expeditionButtons([person({ rider: false })]).attack).toBe('enabled');
    expect(expeditionButtons([person({ inParty: true })]).attack).toBe('enabled');
    const engaged = person({ inParty: true, engaged: true });
    expect(expeditionButtons([engaged]).attack).toEqual({ disabled: 'V boji.' });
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

  it('zaměřování běží – tlačítko stisknuté; obránce v boji – zašedlé s důvodem, klik nic', async () => {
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
    expect(q('expedition-attack')?.disabled).toBe(true);
    expect(tip('expedition-attack')).toBe('Útok – V boji.');
    act(() => q('expedition-attack')!.click());
    expect(toggle).not.toHaveBeenCalled();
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

describe('Útok na ves – Pobít / Odvést / Nechat a kořist (plán 2026-12-06-groups – Úloha B4b)', () => {
  const raid = (o: Partial<NonNullable<ExpeditionPersonState['raid']>> = {}) => ({
    party: 0,
    target: 'knezice' as string | null,
    surrendered: 'lead' as const,
    foodKg: 0,
    livestock: 0,
    led: 0,
    ...o,
  });

  it('skupina útočí na ves – volba ke vzdaným; kořist součtem za skupiny (bez zdvojení)', () => {
    const states = expeditionButtons([
      person({ personId: 1, inParty: true, raid: raid({ foodKg: 40, livestock: 6, led: 2 }) }),
      person({ personId: 2, inParty: true, raid: raid({ foodKg: 40, livestock: 6, led: 2 }) }),
      person({ personId: 3, inParty: true, raid: raid({ party: 1, target: null, foodKg: 5 }) }),
    ]);
    expect(states.surrender).toBe('lead');
    expect(states.loot).toEqual({ foodKg: 45, livestock: 6, led: 2 });
  });

  it('bez útoku na ves a bez kořisti nic; jen kořist – číslo bez volby', () => {
    expect(expeditionButtons([person({ inParty: true })])).toMatchObject({
      surrender: null,
      loot: null,
    });
    const home = expeditionButtons([
      person({ inParty: true, raid: raid({ target: null, foodKg: 12 }) }),
    ]);
    expect(home.loot).toEqual({ foodKg: 12, livestock: 0, led: 0 });
    expect(home.surrender).toBeNull();
  });

  it('tlačítka bez slov s názvem v popisku, stisknutá volba skupiny, klik pošle surrender', async () => {
    const command = vi.fn();
    await mount(
      [person({ inParty: true, raid: raid({ surrendered: 'kill', foodKg: 20, livestock: 3 }) })],
      command,
    );
    expect(q('expedition-surrender-kill')?.getAttribute('aria-pressed')).toBe('true');
    expect(q('expedition-surrender-lead')?.getAttribute('aria-pressed')).toBe('false');
    expect(tip('expedition-surrender-leave')).toBe('Nechat');
    expect(q('expedition-surrender-lead')?.textContent).toBe('');
    await act(async () => q('expedition-surrender-lead')!.click());
    expect(command).toHaveBeenCalledWith(
      { kind: 'surrender', order: 'lead' },
      expect.objectContaining({ x: expect.any(Number) }),
    );
    expect(host.querySelector('[data-testid="expedition-loot-food"]')?.textContent).toBe('20');
    expect(host.querySelector('[data-testid="expedition-loot-livestock"]')?.textContent).toBe('3');
    expect(host.querySelector('[data-testid="expedition-loot-led"]')).toBeNull();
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

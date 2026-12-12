import { describe, expect, it } from 'vitest';
import type { HousePanelData, PanelAboveNode, PanelTreeNode, PublicHouse } from '@bohemia/game';
import { parseRevokeInviteInput } from '../house-input';
import { houseView, orderTree, orderTreeAbove, playerActionsView } from '../house-view';

const NOW = Date.parse('2026-11-05T12:00:00Z');
const house = (houseId: string, lordName: string | null, ages: number[]): PublicHouse => ({
  houseId,
  lordName,
  seat: { x: 1, y: 2 },
  distance: 3,
  men: ages.map((age, i) => ({
    name: i === 0 ? 'Boleslav' : null,
    age,
    villageName: 'Libice',
    villageId: 'v',
    personId: i,
  })),
  villages: 1,
  language: 'cs',
});

describe('houseView – jídlo domény', () => {
  const base = (
    domainFood: HousePanelData['domainFood'],
    vassals: PublicHouse[],
  ): HousePanelData => ({
    hasHouse: true,
    isolated: false,
    inviteReason: null,
    negotiations: [],
    actions: {},
    stewardships: [],
    wars: [],
    protectedUntil: null,
    disputes: [],
    fellows: [],
    domainFood,
    agreements: [],
    tree: [],
    treeAbove: [],
    status: {},
    own: null,
    lords: [],
    vassals,
    others: [],
    invites: [],
    freeInviteSlots: 0,
  });

  it('mapuje sídla s rozdílem a vazala s rodem', () => {
    const view = houseView(
      base(
        {
          villages: [{ villageId: 'v', name: 'Libice', growsKg: 100, needsKg: 130 }],
          vassals: [
            { houseId: 'h1', grainKg: 50, cattle: 1 },
            { houseId: 'cizi', grainKg: 5, cattle: 0 },
          ],
          totalKg: 25,
        },
        [house('h1', 'Boleslav', [30])],
      ),
      NOW,
    );
    expect(view.domainFood?.villages[0]?.balanceKg).toBe(-30);
    expect(view.domainFood?.vassals[0]?.house?.houseId).toBe('h1');
    expect(view.domainFood?.vassals[1]?.house).toBeNull();
    expect(view.domainFood?.totalKg).toBe(25);
  });

  it('bez domainFood je null', () => {
    expect(houseView(base(null, []), NOW).domainFood).toBeNull();
  });
});

describe('houseView', () => {
  it('převede data panelu na portréty, štíty a dny', () => {
    const data: HousePanelData = {
      hasHouse: true,
      isolated: false,
      inviteReason: null,
      negotiations: [],
      actions: {},
      stewardships: [],
      wars: [],
      protectedUntil: null,
      disputes: [],
      fellows: [],
      domainFood: null,
      agreements: [],
      tree: [],
      treeAbove: [],
      status: {},
      own: {
        houseId: 'h0',
        men: [
          { name: 'Jan', age: 34, villageName: 'Ves', villageId: 'v-1', personId: 1 },
          { name: null, age: 62, villageName: 'Ves', villageId: 'v-2', personId: 2 },
        ],
        senior: { villageId: 'v-2', personId: 2 },
        lord: { villageId: 'v-1', personId: 1 },
        successionCredits: 3,
        hunger: null,
        shield: 2,
      },
      lords: [house('h1', 'Boleslav', [40, 17])],
      vassals: [],
      others: [house('h2', null, [])],
      invites: [
        { state: 'open', code: 'BH7KM2QX', validUntil: new Date(NOW + 4.2 * 86_400_000) },
        { state: 'used', code: 'AAAAAAAA', house: house('h3', 'Boleslav', [25]), played: true },
      ],
      freeInviteSlots: 2,
    };
    const view = houseView(data, NOW);
    // nejstarší první, stolec u seniora, praporec u hráčova muže, pečeť s počtem
    expect(view.own.map((m) => [m.icon, m.label])).toEqual([
      ['elder', '62 let – Ves'],
      ['man', 'Jan, 34 let – Ves'],
    ]);
    expect(view.own.map((m) => [m.villageId, m.senior, m.lord])).toEqual([
      ['v-2', true, false],
      ['v-1', false, true],
    ]);
    expect(view.successionCredits).toBe(3);
    expect(view.lords[0]).toMatchObject({ men: 2, label: 'Boleslav – 2 muži', icon: 'man' });
    expect(view.others[0]).toMatchObject({ men: 0, label: 'Rod bez jména – 0 mužů' });
    expect(view.invites[0]).toMatchObject({
      display: 'BH7K-M2QX',
      daysLeft: 5,
      label: 'Platí ještě 5 dní',
    });
    expect(view.invites[1]).toMatchObject({ played: true, invitee: { houseId: 'h3' } });
    expect(view.freeInviteSlots).toBe(2);
    expect(view.waiting).toBe(0);
  });

  it('platnost končící za chvíli ukáže jako 1 den', () => {
    const view = houseView(
      {
        hasHouse: true,
        isolated: false,
        inviteReason: null,
        negotiations: [],
        actions: {},
        stewardships: [],
        wars: [],
        protectedUntil: null,
        disputes: [],
        fellows: [],
        domainFood: null,
        agreements: [],
        tree: [],
        treeAbove: [],
        status: {},
        own: null,
        lords: [],
        vassals: [],
        others: [],
        invites: [{ state: 'open', code: 'BH7KM2QX', validUntil: new Date(NOW + 1000) }],
        freeInviteSlots: 2,
      },
      NOW,
    );
    expect(view.invites[0]?.label).toBe('Platí ještě 1 den');
  });
});

describe('strom vazalů (family-tree.md – Vazalové)', () => {
  const below = (h: string, parent: string, depth: number, repeat = false): PanelTreeNode => ({
    house: house(h, h, [30]),
    depth,
    parentHouseId: parent,
    vassalageId: `${parent}>${h}`,
    terms: {},
    breaches: 0,
    hunger: null,
    shield: { low: 1, high: 1 },
    ...(repeat ? { repeat: true as const } : {}),
  });
  const above = (h: string, child: string, depth: number, repeat = false): PanelAboveNode => ({
    house: house(h, h, [30]),
    depth,
    childHouseId: child,
    ...(repeat ? { repeat: true as const } : {}),
  });

  it('každý rod hned pod svým pánem; do opakovaného výskytu se nesestupuje', () => {
    // X je přímý vazal (rozvinutý) i vazal A (opakovaný); procházení narazí na opakovaný dřív
    const tree = [
      below('A', 'R', 1),
      below('X', 'R', 1),
      below('X', 'A', 2, true),
      below('Y', 'X', 2),
    ];
    expect(orderTree(tree, 'R').map((n) => [n.house.houseId, n.parentHouseId])).toEqual([
      ['A', 'R'],
      ['X', 'A'],
      ['X', 'R'],
      ['Y', 'X'],
    ]);
  });

  it('kruh: kořen jako opakovaný rod strom neopakuje', () => {
    const tree = [below('A', 'R', 1), below('R', 'A', 2, true)];
    expect(orderTree(tree, 'R').map((n) => n.house.houseId)).toEqual(['A', 'R']);
  });

  it('páni nahoru: pán pána hned pod svým vazalem, opakovaný bez pánů', () => {
    const tree = [
      above('L1', 'R', 1),
      above('L2', 'R', 1),
      above('L2', 'L1', 2, true),
      above('T', 'L2', 2),
    ];
    expect(orderTreeAbove(tree, 'R').map((n) => [n.house.houseId, n.childHouseId])).toEqual([
      ['L1', 'R'],
      ['L2', 'L1'],
      ['L2', 'R'],
      ['T', 'L2'],
    ]);
  });

  it('pohled nese strom pánů; akce rodu jako v řádku Hráči', () => {
    const treeAbove = [above('L1', 'R', 1)];
    const view = houseView(
      {
        hasHouse: true,
        isolated: false,
        inviteReason: null,
        negotiations: [],
        actions: {},
        stewardships: [],
        wars: [],
        protectedUntil: null,
        disputes: [],
        fellows: [],
        domainFood: null,
        agreements: [],
        tree: [],
        treeAbove,
        status: {},
        own: null,
        lords: [],
        vassals: [],
        others: [],
        invites: [],
        freeInviteSlots: 0,
      },
      NOW,
    );
    expect(view.treeAbove).toEqual(treeAbove);
    expect(
      playerActionsView({ offer: null, request: 'Už má pána.', blockedByMe: true, war: null }),
    ).toEqual({ offer: null, request: 'Už má pána.', blocked: true, war: null });
  });
});

describe('parseRevokeInviteInput', () => {
  it('chce text kódu', () => {
    expect(parseRevokeInviteInput({ code: 'BH7K-M2QX' })).toEqual({ code: 'BH7K-M2QX' });
    expect(parseRevokeInviteInput({ code: 5 })).toBeNull();
    expect(parseRevokeInviteInput(null)).toBeNull();
    expect(parseRevokeInviteInput({ code: 'x'.repeat(40) })).toBeNull();
  });
});

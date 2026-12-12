import { describe, expect, it } from 'vitest';
import type { VillageDigest } from '../../domain/village';
import { INVITES } from '../../domain/world';
import type { VassalTerms } from '../../domain/vassalage/terms';
import { housePanel, type HousePanelDeps } from '../house-panel';
import type { VillageDigestRecord } from '../villages';
import { InMemoryDialogs } from './in-memory-dialogs';
import { InMemoryCredits } from './in-memory-credits';
import { InMemoryActivity } from './in-memory-activity';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryInvites } from './in-memory-invites';
import { InMemoryNegotiations } from './in-memory-negotiations';
import { InMemoryNotices } from './in-memory-notices';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryWorldDirectory } from './in-memory-world-directory';

// Panel Rod a vazalové: vlastní rod, páni, vazalové, cizí hráči a pozvánky – jen veřejné údaje.

const TODAY = 100_000;
const NOW = new Date('2026-11-05T12:00:00Z');
const YEAR = 365.25;
const bornAgo = (years: number): number => TODAY - Math.floor(years * YEAR) - 1;
const worldDirectory = (deps: HousePanelDeps): InMemoryWorldDirectory =>
  deps.worldDirectory as InMemoryWorldDirectory;

function digest(
  id: string,
  men: { id: number; name?: string; bornDay: number }[],
): VillageDigestRecord {
  const d = {
    v: 2,
    lastDay: TODAY,
    people: 40,
    publicLineMen: men,
    stores: { grain: 900 },
  } as unknown as VillageDigest;
  return { id, settlementId: `s-${id}`, name: `Ves ${id}`, version: 1, digest: d };
}

/** Skutečný počet je v odhadu, nebo o jednoho mimo (`serviceEstimate`). */
const near = (e: { low: number; high: number }, actual: number): boolean =>
  e.low - 1 <= actual && actual <= e.high + 1 && e.low <= e.high;

async function setup() {
  const houses = new InMemoryHouses();
  const settlements = new InMemorySettlements();
  const worldDirectory = new InMemoryWorldDirectory();
  const vassalages = new InMemoryVassalages();
  const invites = new InMemoryInvites();
  const activity = new InMemoryActivity();
  const dialogs = new InMemoryDialogs();
  const negotiations = new InMemoryNegotiations(vassalages, new InMemoryNotices(), () => NOW);
  const deps: HousePanelDeps = {
    negotiations,
    houses,
    settlements,
    worldDirectory,
    vassalages,
    invites,
    successionCredits: new InMemoryCredits(),
    activity,
    dialogs,
    now: () => NOW,
  };
  const make = async (playerId: string, x: number, y: number, men: number[]) => {
    const house = await houses.create({ playerId, kind: 'player', createdAt: NOW });
    await settlements.createSeat({
      ownerId: playerId,
      landscapeSeed: 1,
      layerVersions: {} as never,
      worldCell: { x, y },
    });
    worldDirectory.entries.push({
      house,
      seat: { x, y },
      digests: [
        digest(
          `v-${playerId}`,
          men.map((age, i) => ({ id: i + 1, name: `Muž ${playerId}${i}`, bornDay: bornAgo(age) })),
        ),
      ],
    });
    return house;
  };
  return { deps, make, vassalages, invites, activity, negotiations, dialogs };
}

describe('housePanel', () => {
  it('hráč bez rodu dostane prázdný panel', async () => {
    const { deps } = await setup();
    const data = await housePanel(deps, { playerId: 'nikdo', today: TODAY });
    expect(data.hasHouse).toBe(false);
    expect(data.freeInviteSlots).toBe(0);
  });

  it('odříznutý nováček vidí vlastní rod, pozvánku nevydá; pán vidí jeho žádost', async () => {
    const { deps, make, negotiations } = await setup();
    const lord = await make('lord', 0, 0, [40]);
    const newcomer = await deps.houses.create({
      playerId: 'new',
      kind: 'player',
      createdAt: NOW,
      placedAt: null,
    });
    await deps.settlements.createSeat({
      ownerId: 'new',
      landscapeSeed: 1,
      layerVersions: {} as never,
      localCell: { x: 0, y: 0 },
    });
    worldDirectory(deps).entries.push({
      house: newcomer,
      seat: { x: 0, y: 0 },
      digests: [digest('v-new', [{ id: 1, name: 'Nováček', bornDay: bornAgo(30) }])],
    });
    await negotiations.transaction((tx) =>
      tx.open({
        initiatorHouseId: newcomer.id,
        recipientHouseId: lord.id,
        round: {
          authorHouseId: newcomer.id,
          items: [{ kind: 'oath', lord: lord.id, vassal: newcomer.id }],
          message: null,
          at: NOW,
        },
        newcomer: true,
      }),
    );
    const own = await housePanel(deps, { playerId: 'new', today: TODAY });
    expect(own.isolated).toBe(true);
    expect(own.inviteReason).toBe('Nejdřív musíš být na mapě světa.');
    expect(own.own?.men.map((m) => m.name)).toEqual(['Nováček']);
    expect(own.others).toEqual([]);
    const lords = await housePanel(deps, { playerId: 'lord', today: TODAY });
    expect(lords.isolated).toBe(false);
    expect(lords.inviteReason).toBeNull();
    expect(lords.negotiations[0]).toMatchObject({ newcomer: true, myTurn: true });
    expect(lords.negotiations[0]?.other.men.map((m) => m.name)).toEqual(['Nováček']);
    expect(lords.others.map((h) => h.houseId)).not.toContain(newcomer.id);
  });

  it('páni, vazalové a ostatní se nepřekrývají, muži jsou od 16 let', async () => {
    const { deps, make, vassalages } = await setup();
    const me = await make('me', 0, 0, [30, 12, 50]);
    const lord = await make('lord', 5, 0, [40]);
    const vassal = await make('vassal', 2, 0, [20]);
    const other = await make('other', 1, 0, [33]);
    for (const [l, v] of [
      [lord.id, me.id],
      [me.id, vassal.id],
    ] as const) {
      await vassalages.create({
        lordHouseId: l,
        vassalHouseId: v,
        terms: {},
        origin: 'invite',
        sinceAt: NOW,
        sinceDay: TODAY,
      });
    }
    const data = await housePanel(deps, { playerId: 'me', today: TODAY });
    expect(data.own?.men.map((m) => m.age)).toEqual([30, 50]);
    expect(data.lords.map((h) => h.houseId)).toEqual([lord.id]);
    expect(data.vassals.map((h) => h.houseId)).toEqual([vassal.id]);
    expect(data.others.map((h) => h.houseId)).toEqual([other.id]);
    expect(JSON.stringify(data)).not.toContain('grain');
    expect(JSON.stringify(data)).not.toContain('"playerId"');
  });

  it('NPC rod z povýšení nese jméno své hlavy ze souhrnu vsi, kterou spravuje', async () => {
    const { deps, make, vassalages } = await setup();
    const me = await make('me', 0, 0, [30]);
    const npc = await deps.houses.create({ playerId: null, kind: 'npc', createdAt: NOW });
    await vassalages.create({
      lordHouseId: me.id,
      vassalHouseId: npc.id,
      terms: {},
      origin: 'invite',
      sinceAt: NOW,
      sinceDay: TODAY,
    });
    const record = digest('v-npc', []);
    record.digest.nobleHead = { houseId: npc.id, name: 'Radim' };
    const withNpc: HousePanelDeps = {
      ...deps,
      stewardships: {
        listByHolderHouse: async () => [],
        listByStewardHouse: async (houseId) =>
          houseId === npc.id ? ([{ villageId: 'v-npc' }] as never) : [],
      },
      villages: {
        find: async () => null,
        stampsOf: async () => [],
        digestsOf: async () => [record],
      },
    };
    const named = await housePanel(withNpc, { playerId: 'me', today: TODAY });
    expect(named.vassals.map((h) => h.lordName)).toEqual(['Radim']);
    // bez souhrnu zůstane rod bez jména
    const unnamed = await housePanel(deps, { playerId: 'me', today: TODAY });
    expect(unnamed.vassals.map((h) => h.lordName)).toEqual([null]);
  });

  it('odhad u přímého vazala ze stavu jeho vsí – muži pryč nebo ranění se nepočítají (12j)', async () => {
    const { deps, make, vassalages } = await setup();
    const me = await make('me', 0, 0, [30]);
    // dvanáct mužů v rodokmenu, ale ve vsích nikdo schopný služby
    const child = await make(
      'child',
      2,
      0,
      Array.from({ length: 12 }, () => 30),
    );
    await vassalages.create({
      lordHouseId: me.id,
      vassalHouseId: child.id,
      terms: {},
      origin: 'negotiation',
      sinceAt: NOW,
      sinceDay: TODAY,
    });
    const publicView = await housePanel(deps, { playerId: 'me', today: TODAY });
    expect(publicView.status[child.id]!.shield.low).toBeGreaterThan(5);
    deps.serviceMen = {
      settlements: deps.settlements,
      villages: { listBySettlement: () => Promise.resolve([]), find: () => Promise.resolve(null) },
      stewardships: { listByStewardHouse: () => Promise.resolve([]) },
    };
    const fitView = await housePanel(deps, { playerId: 'me', today: TODAY });
    expect(near(fitView.status[child.id]!.shield, 0)).toBe(true);
  });

  it('strom pod hráčem s hloubkou, podmínky, neplnění, hlad a štít', async () => {
    const { deps, make, vassalages, dialogs } = await setup();
    const me = await make('me', 0, 0, [30, 20, 12]);
    const child = await make('child', 2, 0, [40]);
    const grandchild = await make('grandchild', 3, 0, [18, 50]);
    const terms = { service: { men: 2, days: 30 } };
    const link = async (l: string, v: string, t: object): Promise<string> =>
      (
        await vassalages.create({
          lordHouseId: l,
          vassalHouseId: v,
          terms: t,
          origin: 'negotiation',
          sinceAt: NOW,
          sinceDay: TODAY,
        })
      ).id;
    const first = await link(me.id, child.id, terms);
    await link(child.id, grandchild.id, {});
    await vassalages.addBreach(first, 'levy', TODAY);
    const hungry = deps.worldDirectory as unknown as InMemoryWorldDirectory;
    for (const e of hungry.entries) {
      if (e.house.id === grandchild.id) {
        (e.digests[0]!.digest as { hunger: string }).hunger = 'starving';
      }
    }

    const data = await housePanel(deps, { playerId: 'me', today: TODAY });
    expect(data.tree.map((n) => [n.house.houseId, n.depth, n.parentHouseId])).toEqual([
      [child.id, 1, me.id],
      [grandchild.id, 2, child.id],
    ]);
    expect(data.tree[0]).toMatchObject({ terms, breaches: 1 });
    expect(data.tree[1]).toMatchObject({ hunger: 'starving' });
    // cizí rod jen odhadem (groups.md – 12j): rozpětí, skutečnost uvnitř nebo o jednoho mimo
    expect(near(data.tree[0]!.shield, 1)).toBe(true);
    expect(near(data.tree[1]!.shield, 2)).toBe(true);
    expect(data.agreements).toEqual([
      expect.objectContaining({
        vassalageId: first,
        other: 'vassal',
        terms,
        breaches: 1,
        levyYears: null,
      }),
    ]);
    // čekající dialog Odvody vazala (přesýpací hodiny u pána)
    await dialogs.openOnce(`levy:${first}:500`, {
      playerId: 'child',
      kind: 'levy',
      refId: first,
      year: 500,
      body: {},
    });
    const waiting = await housePanel(deps, { playerId: 'me', today: TODAY });
    expect(waiting.agreements[0]?.levyYears).toBe(1);
    // štít vlastního rodu: muži od 16 let
    expect(data.own?.shield).toBe(2);
    expect(data.status[child.id]!.shield).toEqual(data.tree[0]!.shield);

    // vazal nevidí hlad svého pána – jen štít
    for (const e of hungry.entries) {
      if (e.house.id === me.id) (e.digests[0]!.digest as { hunger: string }).hunger = 'starving';
    }
    const childView = await housePanel(deps, { playerId: 'child', today: TODAY });
    expect(childView.status[me.id]?.hunger).toBeNull();
    expect(near(childView.status[me.id]!.shield, 2)).toBe(true);
    // odhad je stálý – další načtení ukáže totéž
    const again = await housePanel(deps, { playerId: 'child', today: TODAY });
    expect(again.status[me.id]!.shield).toEqual(childView.status[me.id]!.shield);
  });

  it('strom nahoru až k rodům bez pána – jen veřejné údaje, bez podmínek cizích dohod', async () => {
    const { deps, make, vassalages } = await setup();
    const me = await make('me', 0, 0, [30]);
    const mid = await make('mid', 1, 0, [40]);
    const other = await make('other', 2, 0, [35]);
    const top = await make('top', 3, 0, [50, 20]);
    const link = (l: string, v: string, terms: VassalTerms) =>
      vassalages.create({
        lordHouseId: l,
        vassalHouseId: v,
        terms,
        origin: 'negotiation',
        sinceAt: NOW,
        sinceDay: TODAY,
      });
    await link(mid.id, me.id, { service: { men: 2, days: 30 } });
    await link(other.id, me.id, {});
    await link(top.id, mid.id, { service: { men: 5, days: 60 } });
    await link(top.id, other.id, {});

    const data = await housePanel(deps, { playerId: 'me', today: TODAY });
    expect(
      data.treeAbove.map((n) => [n.house.houseId, n.depth, n.childHouseId, !!n.repeat]),
    ).toEqual([
      [mid.id, 1, me.id, false],
      [other.id, 1, me.id, false],
      [top.id, 2, mid.id, false],
      [top.id, 2, other.id, true],
    ]);
    // pán pána nese veřejný pohled (hlava, muži od 16 let) – žádné podmínky ani id dohod
    expect(data.treeAbove[2]?.house).toMatchObject({ houseId: top.id, villages: 1 });
    expect(data.treeAbove[2]?.house.men).toHaveLength(2);
    for (const node of data.treeAbove) {
      expect(
        Object.keys(node).every((k) => ['house', 'depth', 'childHouseId', 'repeat'].includes(k)),
      ).toBe(true);
    }
    expect(data.lords.map((h) => h.houseId)).toEqual([mid.id, other.id]);
    expect(data.tree).toEqual([]);
  });

  it('strom dolů bez meze pater; kruh se vrátí k hráči jako opakovaný rod s dohodou', async () => {
    const { deps, make, vassalages } = await setup();
    const me = await make('me', 0, 0, [30]);
    const chain = [me];
    for (let i = 1; i <= 8; i++) chain.push(await make(`v${i}`, i, 0, [30]));
    for (let i = 0; i < 8; i++) {
      await vassalages.create({
        lordHouseId: chain[i]!.id,
        vassalHouseId: chain[i + 1]!.id,
        terms: {},
        origin: 'negotiation',
        sinceAt: NOW,
        sinceDay: TODAY,
      });
    }
    const ring = await vassalages.create({
      lordHouseId: chain[8]!.id,
      vassalHouseId: me.id,
      terms: { service: { men: 1, days: 10 } },
      origin: 'negotiation',
      sinceAt: NOW,
      sinceDay: TODAY,
    });

    const data = await housePanel(deps, { playerId: 'me', today: TODAY });
    expect(data.tree.map((n) => [n.house.houseId, n.depth, !!n.repeat])).toEqual([
      ...chain.slice(1).map((h, i) => [h.id, i + 1, false]),
      [me.id, 9, true],
    ]);
    expect(data.tree[8]).toMatchObject({
      parentHouseId: chain[8]!.id,
      vassalageId: ring.id,
      terms: { service: { men: 1, days: 10 } },
    });
    expect(data.treeAbove.map((n) => [n.house.houseId, n.depth, !!n.repeat])).toEqual([
      ...chain
        .slice(1)
        .reverse()
        .map((h, i) => [h.id, i + 1, false]),
      [me.id, 9, true],
    ]);
  });

  it('rod pod dvěma pány stromu má u každého výskytu podmínky své dohody', async () => {
    const { deps, make, vassalages } = await setup();
    const me = await make('me', 0, 0, [30]);
    const a = await make('a', 1, 0, [30]);
    const b = await make('b', 2, 0, [30]);
    const x = await make('x', 3, 0, [30]);
    const swear = (lord: { id: string }, vassal: { id: string }, men: number) =>
      vassalages.create({
        lordHouseId: lord.id,
        vassalHouseId: vassal.id,
        terms: men > 0 ? { service: { men, days: 10 } } : {},
        origin: 'negotiation',
        sinceAt: NOW,
        sinceDay: TODAY,
      });
    await swear(me, a, 0);
    await swear(me, b, 0);
    const ax = await swear(a, x, 1);
    const bx = await swear(b, x, 2);

    const data = await housePanel(deps, { playerId: 'me', today: TODAY });
    const xs = data.tree.filter((n) => n.house.houseId === x.id);
    expect(xs.map((n) => [n.parentHouseId, n.vassalageId, n.terms, !!n.repeat])).toEqual([
      [a.id, ax.id, { service: { men: 1, days: 10 } }, false],
      [b.id, bx.id, { service: { men: 2, days: 10 } }, true],
    ]);
  });

  it('pozvánky: volná místa, využitá s rozehraným pozvaným', async () => {
    const { deps, make, invites, activity } = await setup();
    await make('me', 0, 0, [30]);
    const guest = await make('guest', 1, 0, [25]);
    await invites.issue({
      code: 'AAAAAAAA',
      issuerId: 'me',
      createdAt: NOW,
      validUntil: new Date(NOW.getTime() + 5 * 86_400_000),
    });
    await invites.issue({
      code: 'BBBBBBBB',
      issuerId: 'me',
      createdAt: NOW,
      validUntil: new Date(NOW.getTime() + 5 * 86_400_000),
    });
    await invites.reserve('BBBBBBBB', 'guest', NOW);
    await invites.consumeReservation('guest', NOW);
    let data = await housePanel(deps, { playerId: 'me', today: TODAY });
    expect(data.freeInviteSlots).toBe(INVITES.maxUnused - 1);
    expect(data.invites).toEqual([
      { state: 'open', code: 'AAAAAAAA', validUntil: expect.any(Date) },
      {
        state: 'used',
        code: 'BBBBBBBB',
        house: expect.objectContaining({ houseId: guest.id }),
        played: false,
      },
    ]);
    for (let d = 0; d < INVITES.playedDays; d++)
      await activity.record('guest', `2026-11-0${d + 1}`);
    data = await housePanel(deps, { playerId: 'me', today: TODAY });
    expect(data.invites[1]).toMatchObject({ played: true });
  });
  it('jednání: kdo je na tahu a důvody zašednutí tlačítek u cizích hráčů', async () => {
    const { deps, make, negotiations } = await setup();
    const me = await make('me', 0, 0, [30]);
    const a = await make('a', 1, 0, [33]);
    const b = await make('b', 2, 0, [33]);
    const c = await make('c', 3, 0, [33]);
    const oath = { kind: 'oath' as const, lord: me.id, vassal: a.id };
    await negotiations.transaction((tx) =>
      tx.open({
        initiatorHouseId: me.id,
        recipientHouseId: a.id,
        round: { authorHouseId: me.id, items: [oath], message: 'Pojď', at: NOW },
      }),
    );
    await negotiations.transaction(async (tx) => {
      await tx.setBlock(b.id, me.id, true, NOW);
      await tx.recordReject(me.id, c.id, NOW);
    });
    const data = await housePanel(deps, { playerId: 'me', today: TODAY });
    expect(data.negotiations).toHaveLength(1);
    expect(data.negotiations[0]).toMatchObject({ myTurn: false, message: 'Pojď', rounds: 1 });
    expect(data.negotiations[0]?.other.houseId).toBe(a.id);
    expect(data.actions[a.id]?.offer).toBe('Jednáte už.');
    expect(data.actions[b.id]).toMatchObject({
      offer: 'Zablokoval tě.',
      request: 'Zablokoval tě.',
    });
    expect(data.actions[c.id]).toMatchObject({ offer: 'Odmítl – zkus zítra.' });
    const theirs = await housePanel(deps, { playerId: 'a', today: TODAY });
    expect(theirs.negotiations[0]?.myTurn).toBe(true);
  });

  describe('jídlo domény', () => {
    const foodDigest = (
      id: string,
      food: { growsKg: number; needsKg: number } | null,
    ): VillageDigestRecord => {
      const record = digest(id, []);
      (record.digest as { food: unknown }).food = food;
      return record;
    };
    const stamp = (id: string, settlementId: string, asleep = false) => ({
      id,
      settlementId,
      name: `Ves ${id}`,
      version: 1,
      lastDay: TODAY,
      asleep,
    });
    const withVillages = (
      deps: HousePanelDeps,
      stamps: ReturnType<typeof stamp>[],
      digests: VillageDigestRecord[],
    ): HousePanelDeps => ({
      ...deps,
      villages: {
        find: async () => null,
        stampsOf: async () => stamps,
        digestsOf: async (ids) => digests.filter((d) => ids.includes(d.id)),
      },
    });
    const tribute = (grainKg: number, cows: number): VassalTerms => ({
      tribute: {
        grainKg,
        hayKg: 0,
        cattle: { cows, youngOxen: 0, trainedOxen: 0 },
        horses: 0,
        people: {} as never,
        laborDays: 0,
        logs: 0,
        stoneM3: 0,
        wineL: 0,
        coins: 0,
        goldG: 0,
        ironBarsKg: 0,
      },
    });

    it('dvě vsi a vazal s dávkou: řádky a součet', async () => {
      const { deps, make, vassalages } = await setup();
      const me = await make('me', 0, 0, [30]);
      const vassal = await make('vassal', 2, 0, [20]);
      const lord = await make('lord', 5, 0, [40]);
      await vassalages.create({
        lordHouseId: me.id,
        vassalHouseId: vassal.id,
        terms: tribute(150, 1),
        origin: 'invite',
        sinceAt: NOW,
        sinceDay: TODAY,
      });
      // dohoda, kde je hráč vazalem, se nepočítá
      await vassalages.create({
        lordHouseId: lord.id,
        vassalHouseId: me.id,
        terms: tribute(999, 3),
        origin: 'invite',
        sinceAt: NOW,
        sinceDay: TODAY,
      });
      const full = withVillages(
        deps,
        [stamp('a', 's-a'), stamp('b', 's-b'), stamp('c', 's-c')],
        [
          foodDigest('a', { growsKg: 1200, needsKg: 900 }),
          foodDigest('b', { growsKg: 400, needsKg: 700 }),
        ],
      );
      const data = await housePanel(full, { playerId: 'me', today: TODAY });
      expect(data.domainFood).toEqual({
        villages: [
          { villageId: 'a', name: 'Ves a', growsKg: 1200, needsKg: 900 },
          { villageId: 'b', name: 'Ves b', growsKg: 400, needsKg: 700 },
        ],
        vassals: [{ houseId: vassal.id, grainKg: 150, cattle: 1 }],
        totalKg: 300 - 300 + 150 + 78,
      });
    });

    it('spící ves a ves bez souhrnu v panelu chybí, bez vsi je null', async () => {
      const { deps, make } = await setup();
      await make('me', 0, 0, [30]);
      const some = withVillages(
        deps,
        [stamp('a', 's-a'), stamp('z', 's-z', true)],
        [foodDigest('a', null), foodDigest('z', { growsKg: 5, needsKg: 1 })],
      );
      const data = await housePanel(some, { playerId: 'me', today: TODAY });
      expect(data.domainFood).toEqual({ villages: [], vassals: [], totalKg: 0 });
      const none = withVillages(deps, [], []);
      expect((await housePanel(none, { playerId: 'me', today: TODAY })).domainFood).toBeNull();
    });

    it('hráč bez rodu: null', async () => {
      const { deps } = await setup();
      const data = await housePanel(withVillages(deps, [], []), {
        playerId: 'nikdo',
        today: TODAY,
      });
      expect(data.domainFood).toBeNull();
    });
  });
});

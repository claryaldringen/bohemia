import { describe, expect, it } from 'vitest';
import type { VillageDigest } from '../../domain/village';
import { houseActions } from '../house-actions';
import { housePanel, type HousePanelDeps } from '../house-panel';
import { InMemoryActivity } from './in-memory-activity';
import { InMemoryCredits } from './in-memory-credits';
import { InMemoryDialogs } from './in-memory-dialogs';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryInvites } from './in-memory-invites';
import { InMemoryNegotiations } from './in-memory-negotiations';
import { InMemoryNotices } from './in-memory-notices';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryWars } from './in-memory-wars';
import { InMemoryWorldDirectory } from './in-memory-world-directory';

// Akce nad rodem stromu vazalů na klik (family-tree.md – Vazalové): tytéž důvody zašednutí jako
// v řádku Hráči panelu Rod a vazalové.

const TODAY = 100_000;
const NOW = new Date('2026-11-05T12:00:00Z');
const LONG_AGO = new Date('2026-01-01T12:00:00Z');

async function setup() {
  const houses = new InMemoryHouses();
  const settlements = new InMemorySettlements();
  const worldDirectory = new InMemoryWorldDirectory();
  const vassalages = new InMemoryVassalages();
  const wars = new InMemoryWars();
  const negotiations = new InMemoryNegotiations(vassalages, new InMemoryNotices(), () => NOW);
  const deps: HousePanelDeps = {
    negotiations,
    houses,
    settlements,
    worldDirectory,
    vassalages,
    wars,
    invites: new InMemoryInvites(),
    successionCredits: new InMemoryCredits(),
    activity: new InMemoryActivity(),
    dialogs: new InMemoryDialogs(),
    now: () => NOW,
  };
  const make = async (playerId: string, x: number, createdAt = LONG_AGO) => {
    const house = await houses.create({ playerId, kind: 'player', createdAt });
    await settlements.createSeat({
      ownerId: playerId,
      landscapeSeed: 1,
      layerVersions: {} as never,
      worldCell: { x, y: 0 },
    });
    const digest = { v: 2, lastDay: TODAY, people: 10, publicLineMen: [] };
    worldDirectory.entries.push({
      house,
      seat: { x, y: 0 },
      digests: [
        {
          id: `v-${playerId}`,
          settlementId: `s-${playerId}`,
          name: `Ves ${playerId}`,
          version: 1,
          digest: digest as unknown as VillageDigest,
        },
      ],
    });
    return house;
  };
  const link = (lordHouseId: string, vassalHouseId: string) =>
    vassalages.create({
      lordHouseId,
      vassalHouseId,
      terms: {},
      origin: 'negotiation',
      sinceAt: NOW,
      sinceDay: TODAY,
    });
  return { deps, make, link, negotiations, wars };
}

describe('houseActions', () => {
  it('dává totéž co akce řádku Hráči pro týž rod', async () => {
    const { deps, make, negotiations, wars } = await setup();
    const me = await make('me', 0);
    const a = await make('a', 1);
    const b = await make('b', 2);
    const c = await make('c', 3);
    const fresh = await make('fresh', 4, NOW);
    const foe = await make('foe', 5);
    await negotiations.transaction(async (tx) => {
      await tx.open({
        initiatorHouseId: me.id,
        recipientHouseId: a.id,
        round: {
          authorHouseId: me.id,
          items: [{ kind: 'oath', lord: me.id, vassal: a.id }],
          message: null,
          at: NOW,
        },
      });
      await tx.setBlock(b.id, me.id, true, NOW);
      await tx.setBlock(me.id, c.id, true, NOW);
      await tx.recordReject(me.id, c.id, NOW);
    });
    await wars.start({
      houses: [me.id, foe.id],
      startedAt: NOW,
      startedDay: TODAY,
      how: 'declared',
    });

    const panel = await housePanel(deps, { playerId: 'me', today: TODAY });
    for (const house of [a, b, c, fresh, foe]) {
      const expected = panel.actions[house.id];
      expect(expected).toBeDefined();
      expect(await houseActions(deps, { playerId: 'me', houseId: house.id })).toEqual(expected);
    }
    // ať srovnání něco ověřuje: rody mají různé důvody
    expect(panel.actions[a.id]?.offer).toBe('Jednáte už.');
    expect(panel.actions[b.id]?.request).toBe('Zablokoval tě.');
    expect(panel.actions[c.id]?.blockedByMe).toBe(true);
    expect(panel.actions[fresh.id]?.war).not.toBeNull();
    expect(panel.actions[foe.id]?.war).not.toBeNull();
  });

  it('rod daleko ve stromu (mimo nejbližší hráče) dostane akce', async () => {
    const { deps, make, link } = await setup();
    const me = await make('me', 0);
    const lord = await make('lord', 1);
    const top = await make('top', 90);
    await link(lord.id, me.id);
    await link(top.id, lord.id);
    expect(await houseActions(deps, { playerId: 'me', houseId: top.id })).toEqual({
      offer: null,
      request: null,
      blockedByMe: false,
      war: null,
    });
  });

  it('vlastní rod, rod s přímou dohodou a hráč bez rodu → null', async () => {
    const { deps, make, link } = await setup();
    const me = await make('me', 0);
    const lord = await make('lord', 1);
    const vassal = await make('vassal', 2);
    await link(lord.id, me.id);
    await link(me.id, vassal.id);
    expect(await houseActions(deps, { playerId: 'me', houseId: me.id })).toBeNull();
    expect(await houseActions(deps, { playerId: 'me', houseId: lord.id })).toBeNull();
    expect(await houseActions(deps, { playerId: 'me', houseId: vassal.id })).toBeNull();
    expect(await houseActions(deps, { playerId: 'nikdo', houseId: lord.id })).toBeNull();
  });
});

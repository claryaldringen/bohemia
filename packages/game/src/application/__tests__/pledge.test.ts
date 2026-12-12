import { describe, expect, it } from 'vitest';
import { kin, village } from '../../domain/village/__tests__/kin-fixtures';
import { msOfTick, newJourney, type CampaignOutbox } from '../../domain/war';
import { LAUNCH, world } from '../../domain/war/__tests__/war-fixtures';
import { deliverFightOutbox, type FightDeliveryDeps } from '../fight-delivery';
import type { House } from '../houses';
import { answerPledge, lapsePledges, stepPledges, type PledgeBody } from '../pledge';
import { InMemoryDialogs } from './in-memory-dialogs';
import { InMemoryDisputes } from './in-memory-disputes';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryHandOver } from './in-memory-hand-over';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryNotices } from './in-memory-notices';
import { InMemoryStewardships } from './in-memory-stewardships';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Slib míru mezi vazaly téhož pána (plán 2026-12-11-peace-pledge – Úloha 2; groups.md – Doplnění při
// Úloze B13, body 3 a 4): dialog pánovi hráči (váhání bez lhůty), výpověď, NPC pán a opověď NPC vazalů.

const DAY_MS = 86_400_000;
const NOW = msOfTick(LAUNCH + 100, world);
const DAY = 400;

interface Fixture {
  deps: FightDeliveryDeps;
  houses: InMemoryHouses;
  vassalages: InMemoryVassalages;
  dialogs: InMemoryDialogs;
  notices: InMemoryNotices;
  wars: InMemoryWars;
  villages: InMemoryVillages;
  mk: (name: string, kind: 'player' | 'npc', vassalOf?: House) => Promise<House>;
  hit: (attacker: House, defender: House, day?: number) => Promise<void>;
}

async function setup(): Promise<Fixture> {
  const houses = new InMemoryHouses();
  const villages = new InMemoryVillages();
  const vassalages = new InMemoryVassalages();
  const dialogs = new InMemoryDialogs();
  const notices = new InMemoryNotices();
  const wars = new InMemoryWars();
  const old = new Date(NOW - 60 * DAY_MS);
  let seq = 0;
  const mk: Fixture['mk'] = async (name, kind, vassalOf) => {
    seq++;
    const house = await houses.create({
      playerId: kind === 'player' ? `p${seq}` : null,
      kind,
      createdAt: old,
    });
    const record = await villages.add(
      `s${seq}`,
      `Ves ${name}`,
      village([{ ...kin({ id: 1, age: 30, sex: 'male' }), name }], undefined, {
        dynasty: { lordId: 1, lords: [] },
      }),
    );
    await houses.setLord(house.id, { villageId: record.id, personId: 1 });
    if (vassalOf) {
      await vassalages.create({
        lordHouseId: vassalOf.id,
        vassalHouseId: house.id,
        terms: {},
        origin: 'negotiation',
        sinceAt: old,
        sinceDay: 1,
      });
    }
    return (await houses.byId(house.id))!;
  };
  const journeys = new InMemoryJourneys();
  await journeys.create(
    newJourney(
      {
        id: 'j2',
        seed: 1,
        playerId: 'p2',
        houseId: 'x',
        home: { villageId: 'brod', name: 'Brod', cell: { x: 0, y: 0 }, pos: { x: 85, z: 5 } },
        recruits: [],
        startMs: NOW,
      },
      world,
    ),
  );
  const deps: FightDeliveryDeps = {
    journeys,
    war: {
      houses,
      wars,
      notices,
      villages,
      disputes: new InMemoryDisputes(),
      vassalages,
    },
    pledge: {
      houses,
      vassalages,
      notices,
      villages,
      dialogs,
      stewardships: new InMemoryStewardships(),
      wars,
    },
  };
  const hit: Fixture['hit'] = async (attacker, defender, day = DAY) => {
    const box: CampaignOutbox = {
      villageEvents: [],
      notices: [],
      journeyCommands: [],
      attacks: [{ defenderHouseId: defender.id, day }],
    };
    await deliverFightOutbox(deps, box, attacker.id, NOW);
  };
  return { deps, houses, vassalages, dialogs, notices, wars, villages, mk, hit };
}

const kinds = async (s: Fixture, playerId: string | null): Promise<string[]> =>
  playerId === null ? [] : (await s.notices.page(playerId, null, 50)).map((n) => n.kind);

async function openDialog(s: Fixture, playerId: string): Promise<{ id: string; body: PledgeBody }> {
  const open = (await s.dialogs.listOpen(playerId)).filter((d) => d.kind === 'pledge');
  expect(open).toHaveLength(1);
  return { id: open[0]!.id, body: open[0]!.body as unknown as PledgeBody };
}

const livingVassals = async (s: Fixture, lord: House): Promise<string[]> =>
  (await s.vassalages.activeOf(lord.id))
    .filter((v) => v.lordHouseId === lord.id)
    .map((v) => v.vassalHouseId)
    .sort();

describe('slib míru', () => {
  it('(a) útok vazala na vazala téhož pána hráče: válka, pán má dialog, útočník a napadený nic', async () => {
    const s = await setup();
    const lord = await s.mk('Svatoslav', 'player');
    const a = await s.mk('Bořivoj', 'player', lord);
    const b = await s.mk('Ctibor', 'player', lord);
    await s.hit(a, b);
    expect(await s.wars.activeBetween(a.id, b.id)).not.toBeNull();
    const dialog = await openDialog(s, lord.playerId!);
    expect(dialog.body.attackerName).toBe('Bořivoj');
    expect(dialog.body.defenderName).toBe('Ctibor');
    expect(await kinds(s, lord.playerId)).toContain('pledge-broken');
    expect(await kinds(s, a.playerId)).not.toContain('pledge-broken');
    expect(await s.dialogs.listOpen(b.playerId!)).toEqual([]);
    expect(await livingVassals(s, lord)).toEqual([a.id, b.id].sort());
  });

  it('(b) odpověď pána: výpověď útočníkovi, napadenému, nebo nic; ostatní dohody trvají', async () => {
    for (const verdict of ['attacker', 'defender', 'none'] as const) {
      const s = await setup();
      const lord = await s.mk('Svatoslav', 'player');
      const a = await s.mk('Bořivoj', 'player', lord);
      const b = await s.mk('Ctibor', 'player', lord);
      const other = await s.mk('Dalibor', 'player', a);
      await s.hit(a, b);
      const dialog = await openDialog(s, lord.playerId!);
      const r = await answerPledge(s.deps.pledge!, {
        playerId: lord.playerId!,
        dialogId: dialog.id,
        verdict,
        now: new Date(NOW),
        today: DAY + 1,
      });
      expect(r).toEqual({ ok: true });
      const expected =
        verdict === 'attacker' ? [b.id] : verdict === 'defender' ? [a.id] : [a.id, b.id].sort();
      expect(await livingVassals(s, lord)).toEqual(expected);
      // dohody vazalů útočníka (Dalibor) se nedotkly
      expect((await s.vassalages.activeOf(a.id)).some((v) => v.vassalHouseId === other.id)).toBe(
        true,
      );
      expect(await kinds(s, a.playerId)).toContain('pledge-decided');
      expect(await kinds(s, b.playerId)).toContain('pledge-decided');
      // rozhodnutí pána je zpráva do kronik útočníka i napadeného (absence.md)
      const decided = s.villages.inbox.events.filter(
        (e) => e.body.kind === 'chronicle' && e.body.event.kind === 'pledge-decided',
      );
      expect(decided.map((e) => e.villageId).sort()).toEqual(
        [a.lord!.villageId, b.lord!.villageId].sort(),
      );
      expect(decided[0]!.body).toMatchObject({
        event: { lord: 'Svatoslav', attacker: 'Bořivoj', defender: 'Ctibor', verdict },
      });
      // válka běží dál
      expect(await s.wars.activeBetween(a.id, b.id)).not.toBeNull();
      // podruhé už nejde
      const again = await answerPledge(s.deps.pledge!, {
        playerId: lord.playerId!,
        dialogId: dialog.id,
        verdict: 'none',
        now: new Date(NOW),
        today: DAY + 2,
      });
      expect(again.ok).toBe(false);
    }
  });

  it('(c) pán hráč neodpoví: dialog zůstane otevřený, hra za něj nikomu nevypoví', async () => {
    const s = await setup();
    const lord = await s.mk('Svatoslav', 'player');
    const a = await s.mk('Bořivoj', 'player', lord);
    const b = await s.mk('Ctibor', 'player', lord);
    await s.hit(a, b);
    for (let day = DAY + 1; day < DAY + 400; day += 40) await s.hit(a, b, day);
    expect(await s.dialogs.listOpen(lord.playerId!)).toHaveLength(1);
    expect(await livingVassals(s, lord)).toEqual([a.id, b.id].sort());
  });

  it('(d) NPC vazalové téhož pána opovědí útočníkovi, hráčovi vazalové ne', async () => {
    const s = await setup();
    const lord = await s.mk('Svatoslav', 'player');
    const a = await s.mk('Bořivoj', 'player', lord);
    const b = await s.mk('Ctibor', 'player', lord);
    const npc1 = await s.mk('Drahomír', 'npc', lord);
    const npc2 = await s.mk('Radim', 'npc', lord);
    const mate = await s.mk('Vilém', 'player', lord);
    const foreignNpc = await s.mk('Cizí', 'npc');
    // NPC, který už s útočníkem válčí, nic nového nezakládá
    await s.wars.start({
      houses: [npc2.id, a.id],
      startedAt: new Date(NOW),
      startedDay: 1,
      how: 'declared',
    });
    await s.hit(a, b);
    await s.hit(a, b);
    expect(await s.wars.activeBetween(npc1.id, a.id)).not.toBeNull();
    expect((await s.wars.activeOf(a.id)).length).toBe(3); // b, npc1, npc2
    expect(await s.wars.activeBetween(mate.id, a.id)).toBeNull();
    expect(await s.wars.activeBetween(foreignNpc.id, a.id)).toBeNull();
    expect(await s.wars.activeBetween(npc1.id, b.id)).toBeNull();
    expect(await kinds(s, a.playerId)).toContain('war-declared');
    expect(await kinds(s, lord.playerId)).toContain('pledge-defied');
    expect(await kinds(s, b.playerId)).toContain('pledge-defied');
    // pán hráč dál váhá
    expect(await s.dialogs.listOpen(lord.playerId!)).toHaveLength(1);
    expect(await livingVassals(s, lord)).toContain(a.id);
  });

  it('(e) NPC pán: výpověď útočníkovi hned bez dialogu a opověď NPC vazalů', async () => {
    const s = await setup();
    const lord = await s.mk('Svatoslav', 'npc');
    const a = await s.mk('Bořivoj', 'player', lord);
    const b = await s.mk('Ctibor', 'player', lord);
    const npc = await s.mk('Drahomír', 'npc', lord);
    await s.hit(a, b);
    await s.hit(a, b, DAY + 1);
    expect(await livingVassals(s, lord)).toEqual([b.id, npc.id].sort());
    expect(await s.wars.activeBetween(npc.id, a.id)).not.toBeNull();
    expect(await s.dialogs.openOfKind('pledge')).toEqual([]);
    const noticesA = await kinds(s, a.playerId);
    expect(noticesA.filter((k) => k === 'pledge-decided')).toHaveLength(1);
    expect(noticesA).toContain('vassalage-renounced');
    expect(await kinds(s, b.playerId)).toContain('pledge-decided');
  });

  it('(f) doručení dvakrát dá jeden dialog a jedno upozornění; po výpovědi smí pán válkou podrobit', async () => {
    const s = await setup();
    const lord = await s.mk('Svatoslav', 'player');
    const a = await s.mk('Bořivoj', 'player', lord);
    const b = await s.mk('Ctibor', 'player', lord);
    await s.hit(a, b);
    await s.hit(a, b);
    expect(await s.dialogs.listOpen(lord.playerId!)).toHaveLength(1);
    expect((await kinds(s, lord.playerId)).filter((k) => k === 'pledge-broken')).toHaveLength(1);
    const dialog = await openDialog(s, lord.playerId!);
    await answerPledge(s.deps.pledge!, {
      playerId: lord.playerId!,
      dialogId: dialog.id,
      verdict: 'attacker',
      now: new Date(NOW),
      today: DAY + 1,
    });
    // hrana pán–útočník neexistuje; pán není ve válce s nikým (válečná výzva je dnešní mechanika)
    expect((await s.vassalages.activeOf(a.id)).some((v) => v.lordHouseId === lord.id)).toBe(false);
  });

  it('(g) cizí hráč ani dohoda po skončení: odpověď nejde; dialog propadne s koncem války', async () => {
    const s = await setup();
    const lord = await s.mk('Svatoslav', 'player');
    const a = await s.mk('Bořivoj', 'player', lord);
    const b = await s.mk('Ctibor', 'player', lord);
    await s.hit(a, b);
    const dialog = await openDialog(s, lord.playerId!);
    const stranger = await answerPledge(s.deps.pledge!, {
      playerId: b.playerId!,
      dialogId: dialog.id,
      verdict: 'none',
      now: new Date(NOW),
      today: DAY,
    });
    expect(stranger.ok).toBe(false);
    // pán dohodu s útočníkem skončil jinak (jen přes výpověď napadeného) – útočníkova volba už neplatí
    const agreement = (await s.vassalages.activeOf(a.id)).find((v) => v.lordHouseId === lord.id)!;
    await s.vassalages.end(agreement.id, 'renounced', new Date(NOW));
    const late = await answerPledge(s.deps.pledge!, {
      playerId: lord.playerId!,
      dialogId: dialog.id,
      verdict: 'attacker',
      now: new Date(NOW),
      today: DAY,
    });
    expect(late).toEqual({ ok: false, reason: 'Dohoda už neplatí.' });
    // válka skončila – otázka propadne
    const war = (await s.wars.activeBetween(a.id, b.id))!;
    expect(await lapsePledges({ dialogs: s.dialogs, wars: s.wars })).toBe(0);
    await s.wars.end(war.id, 'peace', new Date(NOW));
    expect(await lapsePledges({ dialogs: s.dialogs, wars: s.wars })).toBe(1);
    expect(await s.dialogs.listOpen(lord.playerId!)).toEqual([]);
  });
});

describe('slib míru – rod pod NPC (plán 2026-12-12-restart-npc – Úloha 2)', () => {
  it('zděděnou otázku rozhodne úloha světa výpovědí útočníkovi, jednou', async () => {
    const s = await setup();
    const lord = await s.mk('Svatoslav', 'player');
    const a = await s.mk('Bořivoj', 'player', lord);
    const b = await s.mk('Ctibor', 'player', lord);
    await s.hit(a, b);
    const handed = await new InMemoryHandOver({
      houses: s.houses,
      settlements: new InMemorySettlements(),
      dialogs: s.dialogs,
    }).handOverToNpc({ houseId: lord.id, fromPlayerId: lord.playerId!, now: new Date(NOW) });
    const { id } = await openDialog(s, handed!.npcPlayerId);
    const deps = { ...s.deps.pledge!, dialogs: s.dialogs };
    const input = { now: new Date(NOW), today: DAY + 1 };
    expect(await stepPledges(deps, input)).toBe(1);
    expect(await livingVassals(s, lord)).toEqual([b.id]);
    expect((await s.dialogs.byId(id))?.status).toBe('answered');
    expect(await stepPledges(deps, input)).toBe(0);
  });
});

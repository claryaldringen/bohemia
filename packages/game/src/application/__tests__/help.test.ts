import { describe, expect, it } from 'vitest';
import { dayIndexOf, OFFICIAL_WORLD } from '../../domain/calendar';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { DAY, receiver, sender } from '../../domain/vassalage/__tests__/shipment-fixtures';
import type { Person, VillageState } from '../../domain/village';
import { horse } from '../../domain/village/__tests__/horse-fixtures';
import { horsePens, penHorses } from '../../domain/village/livestock/horses';
import { msOfTick, newJourney, type CampaignMap, type CampaignOutbox } from '../../domain/war';
import { LAUNCH, world as warWorld } from '../../domain/war/__tests__/war-fixtures';
import { land } from '../../domain/war/__tests__/battle-fixtures';
import type { JourneyMail, JourneyState } from '../../domain/war';
import { deliverFightOutbox, type FightDeliveryDeps } from '../fight-delivery';
import {
  answerHelp,
  askLordForHelp,
  declineHelp,
  HELP_REASONS,
  helpArrived,
  helpByPost,
  lapseHelps,
  stepHelp,
} from '../help';
import { summonsBody, SUMMONS_REASONS, type SummonsDeps } from '../summons';
import { InMemoryDialogs } from './in-memory-dialogs';
import { InMemoryHandOver } from './in-memory-hand-over';
import { InMemoryDisputes } from './in-memory-disputes';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryPlayerLock } from './in-memory-locks';
import { InMemoryNotices } from './in-memory-notices';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryShipments } from './in-memory-shipments';
import { InMemoryStewardships } from './in-memory-stewardships';
import { InMemoryTimeOffsets } from './in-memory-time-offsets';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Napadený zvenku pošle žádost o pomoc pánovi (plán 2026-12-11-peace-pledge – Úloha 4; groups.md –
// bod 18): pán hráč rozhodne sám, NPC pán přijde vždy, posel nese zprávu jako člověk na mapě.

const LORD = 'hrac-pan';
const VASSAL = 'hrac-vazal';
const ENEMY = 'hrac-nepritel';
const NOW = new Date('2026-11-05T12:00:00Z');
const MAP: CampaignMap = { landscape: land(), obstacles: null, villageIds: [] };
const YEAR = 365.25;

function lineMan(id: number, age: number, noble?: string): Person {
  return {
    id,
    bornDay: DAY - Math.ceil((age + 0.5) * YEAR),
    dwellingId: 500,
    sex: 'male',
    line: true,
    name: `Muž ${id}`,
    arms: { bow: 0, combat: 20, riding: 0 },
    ...(noble ? { noble: { houseId: noble } } : {}),
  };
}

function withMen(state: VillageState, head: string, ids: number[], noble?: string): VillageState {
  state.people.push({ ...lineMan(900, 40), name: head });
  ids.forEach((id, i) => state.people.push(lineMan(id, 20 + i, noble)));
  const pen = horsePens(state)[0]!;
  pen.horses = [
    ...penHorses(pen),
    ...[900, ...ids].map((id) => ({ ...horse(5000 + id, 6, 'male', 500, DAY), riderId: id })),
  ];
  return state;
}

interface Options {
  /** Pán je NPC rod (povýšený šlechtic) spravující ves, kde žijí jeho muži. */
  npcLord?: boolean;
  /** Žádost nese posel (výpravy v paměti a mapy políček). */
  messengers?: boolean;
  /** Pán nemá muže. */
  noMen?: boolean;
  /** Napadený nemá pána. */
  noLord?: boolean;
}

async function setup(opts: Options = {}) {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const dialogs = new InMemoryDialogs();
  const houses = new InMemoryHouses();
  const vassalages = new InMemoryVassalages();
  const notices = new InMemoryNotices();
  const wars = new InMemoryWars();
  const stewardships = new InMemoryStewardships();
  const journeys = new InMemoryJourneys();
  const seat = async (ownerId: string, x: number, seed: number): Promise<string> =>
    (await settlements.create({
      ownerId,
      landscapeSeed: seed,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: { x, y: 0 },
    }))!.id;
  const player = async (playerId: string, name: string, x: number, men: number[]) => {
    const h = await houses.create({ playerId, kind: 'player', createdAt: NOW });
    const v = await villages.add(
      await seat(playerId, x, x + 1),
      `Ves ${name}`,
      withMen(x === 0 ? receiver() : sender(), name, men),
    );
    await houses.setLord(h.id, { villageId: v.id, personId: 900 });
    return { h, v };
  };
  const vassal = await player(VASSAL, 'Ctibor', 2, [901, 902]);
  const enemy = await player(ENEMY, 'Vok', 8, []);
  let lord = await player(LORD, 'Bořivoj', 0, opts.noMen ? [] : [931, 932, 933]);
  if (opts.npcLord) {
    const npc = await houses.create({ playerId: null, kind: 'npc', createdAt: NOW });
    const v = await villages.add(
      await seat(VASSAL, 6, 7),
      'Vrbno',
      withMen(sender(), 'Lupráč', [921, 922, 923], npc.id),
    );
    await stewardships.start({
      villageId: v.id,
      stewardHouseId: npc.id,
      holderHouseId: vassal.h.id,
      kind: 'npc',
      vassalageId: 'x',
      since: NOW,
    });
    lord = { h: npc, v };
  }
  const edge = opts.noLord
    ? null
    : await vassalages.create({
        lordHouseId: lord.h.id,
        vassalHouseId: vassal.h.id,
        terms: { service: { men: 2, days: 30 } },
        origin: 'negotiation',
        sinceAt: NOW,
        sinceDay: DAY - 400,
      });
  const { war } = await wars.start({
    houses: [vassal.h.id, enemy.h.id],
    startedAt: NOW,
    startedDay: DAY,
    how: 'declared',
  });
  const deps: SummonsDeps = {
    dialogs,
    vassalages,
    houses,
    wars,
    notices,
    villages,
    settlements,
    shipments: {
      shipments: new InMemoryShipments(),
      villages,
      settlements,
      locks: new InMemoryPlayerLock(),
      now: () => NOW,
    },
    stewardships,
    prepareVillage: () => Promise.resolve(null),
    timeOffsets: new InMemoryTimeOffsets(),
  } as SummonsDeps;
  if (opts.messengers) {
    let n = 0;
    deps.messengers = {
      villages,
      settlements,
      houses,
      journeys,
      cells: { mapOf: () => Promise.resolve(MAP), villageMapOf: () => Promise.resolve(MAP) },
      world: OFFICIAL_WORLD,
      seeds: { nextSeed: () => 77 },
      newId: () => `jny-${++n}`,
    };
  }
  const ask = () =>
    askLordForHelp(deps, {
      defenderId: vassal.h.id,
      villageId: vassal.v.id,
      warId: war.id,
      today: DAY,
    });
  return {
    deps,
    dialogs,
    notices,
    journeys,
    wars,
    houses,
    vassalages,
    villages,
    lord,
    vassal,
    enemy,
    edge,
    war,
    ask,
  };
}

type Setup = Awaited<ReturnType<typeof setup>>;

/** Zprávy, které nesou posli ve výpravách. */
function carried(w: Setup): JourneyMail[] {
  const out: JourneyMail[] = [];
  for (const row of w.journeys.rows.values()) {
    const s = JSON.parse(row.state) as JourneyState;
    for (const p of s.parties) if (p.messenger) out.push(p.messenger.mail);
  }
  for (const i of w.journeys.intents) {
    if (i.body.kind === 'messenger') out.push(i.body.mail);
  }
  return out;
}

describe('žádost o pomoc pánovi', () => {
  it('pán hráč dostane dialog a upozornění s napadeným a napadenou vsí; opakování nic nezdvojí', async () => {
    const w = await setup();
    const [dialog] = await w.ask();
    expect(dialog?.kind).toBe('help');
    expect(summonsBody(dialog!)).toMatchObject({
      lordHouseId: w.vassal.h.id,
      vassalHouseId: w.lord.h.id,
      targetVillageId: w.vassal.v.id,
      days: 30,
    });
    expect((await w.dialogs.listOpen(LORD)).map((d) => d.kind)).toEqual(['help']);
    expect(w.notices.notices.filter((n) => n.kind === 'help-asked')).toHaveLength(1);
    const asked = w.notices.notices.find((n) => n.kind === 'help-asked');
    expect(asked?.payload.attackerHouseId).toEqual(expect.any(String));
    expect(asked?.payload.attackerName).toEqual(expect.any(String));
    expect(await w.ask()).toEqual([]);
    expect(await w.dialogs.listFor(w.edge!.id, 'help')).toHaveLength(1);
  });

  it('napadený bez pána nebo ve válce, kterou nevede, nic nepošle', async () => {
    const w = await setup({ noLord: true });
    expect(await w.ask()).toEqual([]);
    const v = await setup();
    expect(
      await askLordForHelp(v.deps, {
        defenderId: v.vassal.h.id,
        villageId: v.vassal.v.id,
        warId: 'jina',
        today: DAY,
      }),
    ).toEqual([]);
  });

  it('„pošlu“ pošle muže do napadené vsi a napadený to ví; „nepošlu“ nic nezapíše', async () => {
    const w = await setup();
    const [dialog] = await w.ask();
    const men = [931, 932].map((personId) => ({ villageId: w.lord.v.id, personId }));
    const stranger = await answerHelp(w.deps, {
      playerId: VASSAL,
      dialogId: dialog!.id,
      men,
      today: DAY,
    });
    expect(stranger).toEqual({ ok: false, reason: HELP_REASONS.notFound });
    const result = await answerHelp(w.deps, {
      playerId: LORD,
      dialogId: dialog!.id,
      men,
      today: DAY,
    });
    expect(result).toMatchObject({ ok: true, sent: 2 });
    expect((await w.dialogs.byId(dialog!.id))!.status).toBe('answered');
    const told = w.notices.notices.find((n) => n.kind === 'summons-sent');
    expect(told).toMatchObject({ playerId: VASSAL, payload: { men: 2 } });
    const away = (await w.villages.find(w.lord.v.id))!.state.people.filter((p) => p.away);
    expect(away.map((p) => p.id).sort()).toEqual([931, 932]);
    // podruhé už ne
    expect(
      await answerHelp(w.deps, { playerId: LORD, dialogId: dialog!.id, men, today: DAY }),
    ).toEqual({
      ok: false,
      reason: SUMMONS_REASONS.answered,
    });

    const d = await setup();
    const [again] = await d.ask();
    expect(await declineHelp(d.deps, { playerId: LORD, dialogId: again!.id })).toEqual({
      ok: true,
    });
    expect((await d.dialogs.byId(again!.id))!.status).toBe('answered');
    expect(d.notices.notices.filter((n) => n.kind === 'summons-sent')).toEqual([]);
  });

  it('pán bez mužů: „Nemáš koho poslat.“', async () => {
    const w = await setup({ noMen: true });
    const [dialog] = await w.ask();
    expect(
      await answerHelp(w.deps, { playerId: LORD, dialogId: dialog!.id, men: [], today: DAY }),
    ).toEqual({
      ok: false,
      reason: HELP_REASONS.nobody,
    });
  });

  it('NPC pán přijde vždy: po doručení pošle všechny, kdo můžou, bez dialogu pro hráče', async () => {
    const w = await setup({ npcLord: true });
    const [dialog] = await w.ask();
    expect(dialog?.playerId).toBe(VASSAL);
    await stepHelp(w.deps, { today: DAY });
    expect((await w.dialogs.byId(dialog!.id))!.status).toBe('answered');
    expect(w.notices.notices.find((n) => n.kind === 'summons-sent')).toMatchObject({
      playerId: VASSAL,
    });
    // znovu nic nezdvojí
    await stepHelp(w.deps, { today: DAY });
    expect(w.notices.notices.filter((n) => n.kind === 'summons-sent')).toHaveLength(1);
  });

  it('s koncem války nezodpovězená žádost propadne', async () => {
    const w = await setup();
    const [dialog] = await w.ask();
    await w.wars.end(w.war.id, 'peace', NOW);
    expect(await lapseHelps(w.deps)).toBe(1);
    expect((await w.dialogs.byId(dialog!.id))!.status).toBe('dropped');
  });
});

describe('žádost nese posel (groups.md – bod 27; Úloha B15)', () => {
  it('pán žádost uvidí, až posel dojde; dřív dialog čeká nesený', async () => {
    const w = await setup({ messengers: true });
    const [dialog] = await w.ask();
    expect(dialog?.status).toBe('carried');
    expect(await w.dialogs.listOpen(LORD)).toEqual([]);
    expect(w.notices.notices.filter((n) => n.kind === 'help-asked')).toEqual([]);
    const [mail, ...rest] = carried(w);
    expect(rest).toEqual([]);
    expect(mail!.body).toMatchObject({ kind: 'help', vassalageId: w.edge!.id });
    const body = mail!.body as { vassalageId: string; key: string };
    await helpArrived(w.deps, { vassalageId: body.vassalageId, key: body.key, day: DAY + 3 });
    const [open] = await w.dialogs.listOpen(LORD);
    expect(summonsBody(open!)).toMatchObject({ openedDay: DAY + 3 });
    expect(w.notices.notices.filter((n) => n.kind === 'help-asked')).toHaveLength(1);
    // opakované doručení nic nezdvojí
    await helpArrived(w.deps, { vassalageId: body.vassalageId, key: body.key, day: DAY + 3 });
    expect(w.notices.notices.filter((n) => n.kind === 'help-asked')).toHaveLength(1);
  });

  it('posla chytili: dialog nevznikne a napadený se to dozví', async () => {
    const w = await setup({ messengers: true });
    await w.ask();
    const body = carried(w)[0]!.body as { vassalageId: string; key: string };
    await helpArrived(w.deps, {
      vassalageId: body.vassalageId,
      key: body.key,
      day: DAY + 2,
      caught: true,
    });
    expect(await w.dialogs.listOpen(LORD)).toEqual([]);
    expect(w.notices.notices.find((n) => n.kind === 'messenger-caught')).toMatchObject({
      playerId: VASSAL,
    });
  });

  it('posel nevyšel: žádost donese pošta v den arrivesDay (stepHelp)', async () => {
    const w = await setup({ messengers: true });
    const [dialog] = await w.ask();
    const body = carried(w)[0]!.body as { vassalageId: string; key: string };
    await helpByPost(w.deps, { ...body, arrivesDay: DAY + 5 });
    await helpByPost(w.deps, { ...body, arrivesDay: DAY + 9 });
    expect(summonsBody((await w.dialogs.byId(dialog!.id))!).arrivesDay).toBe(DAY + 5);
    await stepHelp(w.deps, { today: DAY + 4 });
    expect((await w.dialogs.byId(dialog!.id))!.status).toBe('carried');
    await stepHelp(w.deps, { today: DAY + 5 });
    expect((await w.dialogs.byId(dialog!.id))!.status).toBe('open');
  });
});

describe('doručení boje pošle žádost pánovi', () => {
  it('cizí rod napadne vazala: pán dostane žádost; zápis bez vsi nic', async () => {
    const w = await setup();
    const now = msOfTick(LAUNCH + 100, warWorld);
    const today = dayIndexOf({ year: 600, month: 3, day: 1 });
    const journeys = new InMemoryJourneys();
    await journeys.create(
      newJourney(
        {
          id: 'j2',
          seed: 1,
          playerId: VASSAL,
          houseId: w.vassal.h.id,
          home: { villageId: 'brod', name: 'Brod', cell: { x: 0, y: 0 }, pos: { x: 85, z: 5 } },
          recruits: [],
          startMs: now,
        },
        warWorld,
      ),
    );
    const deps: FightDeliveryDeps = {
      journeys,
      war: {
        houses: w.houses,
        wars: w.wars,
        notices: w.notices,
        villages: w.villages,
        disputes: new InMemoryDisputes(),
        vassalages: w.vassalages,
      },
      help: w.deps,
    };
    const hit = async (villageId?: string): Promise<void> => {
      const box: CampaignOutbox = {
        villageEvents: [],
        notices: [],
        journeyCommands: [],
        attacks: [
          {
            defenderHouseId: w.vassal.h.id,
            day: today,
            ...(villageId !== undefined ? { defenderVillageId: villageId } : {}),
          },
        ],
      };
      await deliverFightOutbox(deps, box, w.enemy.h.id, now);
    };
    await hit(undefined);
    expect(await w.dialogs.listOpen(LORD)).toEqual([]);
    await hit(w.vassal.v.id);
    await hit(w.vassal.v.id);
    expect((await w.dialogs.listOpen(LORD)).map((d) => d.kind)).toEqual(['help']);
  });
});

describe('rod pod NPC jako pán (plán 2026-12-12-restart-npc – Úloha 2)', () => {
  it('žádost vazala splní pod NPC účtem: všichni, kdo můžou, z vlastních vsí rodu', async () => {
    const w = await setup();
    const handed = await new InMemoryHandOver({
      houses: w.houses,
      settlements: w.deps.settlements as InMemorySettlements,
      dialogs: w.dialogs,
    }).handOverToNpc({ houseId: w.lord.h.id, fromPlayerId: LORD, now: NOW });
    const [dialog] = await w.ask();
    expect(dialog?.playerId).toBe(handed!.npcPlayerId);
    await stepHelp(w.deps, { today: DAY });
    expect((await w.dialogs.byId(dialog!.id))!.status).toBe('answered');
    const served = (await w.villages.find(w.lord.v.id))!.state.people.filter(
      (p) => p.away?.kind === 'service' && p.line,
    );
    // vojvoda první, pak jezdci s doprovodem – na čtvrtého doprovod ve vsi nezbyl (groups.md – 12l)
    expect(served.map((p) => p.id).sort()).toEqual([900, 931, 932]);
  });
});

import { describe, expect, it } from 'vitest';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { DAY, receiver, sender } from '../../domain/vassalage/__tests__/shipment-fixtures';
import type { Person, PersonRef, VillageState } from '../../domain/village';
import { ABSENT_VASSAL } from '../../domain/vassalage';
import {
  answerAbsentSummons,
  answerNpcSummons,
  answerSummons,
  lapseSummons,
  serviceMenOf,
  houseServiceMen,
  stepSummons,
  summonsArrived,
  summonsByPost,
  summonVassals,
  SUMMONS_REASONS,
  summonsBody,
  summonsOffer,
  summonsStewardDay,
  type SummonsDeps,
} from '../summons';
import { summonsWaits, type SummonsWait } from '../summons-waits';
import { dayIndexOf, OFFICIAL_WORLD } from '../../domain/calendar';
import type { CampaignMap, JourneyMail, JourneyState } from '../../domain/war';
import { land } from '../../domain/war/__tests__/battle-fixtures';
import { InMemoryDialogs } from './in-memory-dialogs';
import { InMemoryHandOver } from './in-memory-hand-over';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryPlayerLock } from './in-memory-locks';
import { InMemoryNotices } from './in-memory-notices';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryShipments } from './in-memory-shipments';
import { InMemoryStewardships } from './in-memory-stewardships';
import { InMemoryTimeOffsets } from './in-memory-time-offsets';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';
import { hostGuests } from '../../domain/vassalage';
import type { Guest } from '../../domain/village/types';
import { leadServiceMen } from '../summons-muster';
import { horse } from '../../domain/village/__tests__/horse-fixtures';
import { horsePens, penHorses } from '../../domain/village/livestock/horses';

// Svolání vazalů do války (vassalage.md – Svolání; plán 2026-11-03 – Úloha 6.13).

const LORD = 'hrac-pan';
const VASSAL = 'hrac-vazal';
const SUB = 'hrac-podvazal';
const ENEMY = 'hrac-nepritel';
const NOW = new Date('2026-11-05T12:00:00Z');
const MAP: CampaignMap = { landscape: land(), obstacles: null, villageIds: [] };
const YEAR = 365.25;

/** Muž rodu ve věku `age` s výcvikem boje `combat`. */
function lineMan(id: number, age: number, combat: number): Person {
  return {
    id,
    bornDay: DAY - Math.ceil((age + 0.5) * YEAR),
    dwellingId: 500,
    sex: 'male',
    line: true,
    name: `Muž ${id}`,
    arms: { bow: 0, combat, riding: 0 },
  };
}

/**
 * Jezdečtí koně mužů `ids` (groups.md – 12l: do roku 1350 se svolávají jezdci – muži rodu se svým
 * koněm); kůň `5000 + id`.
 */
function mount(state: VillageState, ids: readonly number[]): VillageState {
  const pen = horsePens(state)[0]!;
  pen.horses = [
    ...penHorses(pen),
    ...ids.map((id) => ({ ...horse(5000 + id, 6, 'male', 500, DAY), riderId: id })),
  ];
  return state;
}

function withMen(state: VillageState, head: string, ids: number[]): VillageState {
  state.people.push({ ...lineMan(900, 40, 0), name: head });
  ids.forEach((id, i) => state.people.push(lineMan(id, 20 + i, 10 + 10 * i)));
  // vesničan – do počtu se nepočítá, jde jen v doprovodu (groups.md – 12g, 12l)
  state.people.push({ id: 960, bornDay: DAY - 9_000, dwellingId: 500, sex: 'male' });
  // všichni muži rodu jsou jezdci (12l)
  return mount(state, [900, ...ids]);
}

interface WorldOptions {
  /** Svolání nese posel (Úloha B9) – výpravy v paměti a mapy políček. */
  messengers?: boolean;
  /** Sídlo vazala bez místa na mapě světa – posel jít nemůže, svolání dorazí po dnech cesty. */
  vassalOffMap?: boolean;
  /** NPC rod má vlastního vazala – hráče `SUB` (služba 1 muž, 20 dní). */
  npcSub?: boolean;
}

async function world(
  service = { men: 2, days: 30 },
  opts: WorldOptions = {},
): Promise<{
  deps: SummonsDeps;
  dialogs: InMemoryDialogs;
  notices: InMemoryNotices;
  journeys: InMemoryJourneys;
  settlements: InMemorySettlements;
  npcSubVassalageId: string | null;
  vassalages: InMemoryVassalages;
  villages: InMemoryVillages;
  wars: InMemoryWars;
  warId: string;
  lordVillage: string;
  vassalVillage: string;
  subVillage: string;
  vassalageId: string;
  subVassalageId: string;
  npcVillage: string;
  npcVassalageId: string;
}> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const dialogs = new InMemoryDialogs();
  const houses = new InMemoryHouses();
  const vassalages = new InMemoryVassalages();
  const notices = new InMemoryNotices();
  const wars = new InMemoryWars();
  const seat = async (ownerId: string, x: number, seed: number): Promise<string> =>
    (await settlements.create({
      ownerId,
      landscapeSeed: seed,
      layerVersions: CURRENT_LAYER_VERSIONS,
      // odříznutý vazal – sídlo jen na místní mřížce, bez místa na mapě světa
      ...(opts.vassalOffMap && ownerId === VASSAL
        ? { localCell: { x, y: 0 } }
        : { worldCell: { x, y: 0 } }),
    }))!.id;
  const lordVillage = await villages.add(
    await seat(LORD, 0, 1),
    'Lhota',
    withMen(receiver(), 'Bořivoj', []),
  );
  const vassalVillage = await villages.add(
    await seat(VASSAL, 2, 2),
    'Dub',
    withMen(sender(), 'Ctibor', [901, 902, 903]),
  );
  const subVillage = await villages.add(
    await seat(SUB, 4, 3),
    'Bor',
    withMen(sender(), 'Radim', [911, 912]),
  );
  const enemyVillage = await villages.add(
    await seat(ENEMY, 8, 4),
    'Kněžice',
    withMen(sender(), 'Vok', []),
  );
  const house = async (playerId: string, villageId: string): Promise<string> => {
    const h = await houses.create({ playerId, kind: 'player', createdAt: NOW });
    await houses.setLord(h.id, { villageId, personId: 900 });
    return h.id;
  };
  const lord = await house(LORD, lordVillage.id);
  const vassal = await house(VASSAL, vassalVillage.id);
  const sub = await house(SUB, subVillage.id);
  const enemy = await house(ENEMY, enemyVillage.id);
  const since = { origin: 'negotiation' as const, sinceAt: NOW, sinceDay: DAY - 400 };
  const v = await vassalages.create({
    lordHouseId: lord,
    vassalHouseId: vassal,
    terms: { service },
    ...since,
  });
  const sv = await vassalages.create({
    lordHouseId: vassal,
    vassalHouseId: sub,
    terms: { service: { men: 1, days: 20 } },
    ...since,
  });
  // povýšený šlechtic (NPC rod) spravuje pánovu ves Vrbno – jeho muži jsou v ní
  const npc = await houses.create({ playerId: null, kind: 'npc', createdAt: NOW });
  const npcState = withMen(sender(), 'Lupráč', []);
  [921, 922, 923].forEach((id, i) =>
    npcState.people.push({ ...lineMan(id, 20 + i, 10 + 10 * i), noble: { houseId: npc.id } }),
  );
  mount(npcState, [921, 922, 923]);
  const npcVillage = await villages.add(await seat(LORD, 6, 5), 'Vrbno', npcState);
  const nv = await vassalages.create({
    lordHouseId: lord,
    vassalHouseId: npc.id,
    terms: { service: { men: 2, days: 30 } },
    origin: 'ennoble',
    sinceAt: NOW,
    sinceDay: DAY - 400,
  });
  const nsv = opts.npcSub
    ? await vassalages.create({
        lordHouseId: npc.id,
        vassalHouseId: sub,
        terms: { service: { men: 1, days: 20 } },
        ...since,
      })
    : null;
  const stewardships = new InMemoryStewardships();
  await stewardships.start({
    villageId: npcVillage.id,
    stewardHouseId: npc.id,
    holderHouseId: lord,
    kind: 'npc',
    vassalageId: nv.id,
    since: NOW,
  });
  const { war } = await wars.start({
    houses: [lord, enemy],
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
  };
  const journeys = new InMemoryJourneys();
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
  return {
    deps,
    dialogs,
    notices,
    journeys,
    settlements,
    npcSubVassalageId: nsv?.id ?? null,
    vassalages,
    villages,
    wars,
    warId: war.id,
    lordVillage: lordVillage.id,
    vassalVillage: vassalVillage.id,
    subVillage: subVillage.id,
    vassalageId: v.id,
    subVassalageId: sv.id,
    npcVillage: npcVillage.id,
    npcVassalageId: nv.id,
  };
}

describe('svolání vazalů', () => {
  it('dialog Svolání s domluvenými muži a dny; mimo válku svolat nejde', async () => {
    const w = await world();
    const summoned = await summonVassals(w.deps, {
      playerId: LORD,
      warId: w.warId,
      vassalageIds: [w.vassalageId],
      targetVillageId: w.lordVillage,
      today: DAY,
    });
    expect(summoned.ok).toBe(true);
    const [dialog] = await w.dialogs.listOpen(VASSAL);
    expect(dialog?.kind).toBe('summons');
    expect(summonsBody(dialog!)).toMatchObject({
      men: 2,
      days: 30,
      targetVillageId: w.lordVillage,
    });
    const otherWar = await summonVassals(w.deps, {
      playerId: LORD,
      warId: 'jina-valka',
      vassalageIds: [w.vassalageId],
      targetVillageId: w.lordVillage,
      today: DAY,
    });
    expect(otherWar).toEqual({ ok: false, reason: SUMMONS_REASONS.notAtWar });
  });

  it('do služby muži rodu, vesničan jen v doprovodu (12g, 12l); nejzdatnější první; muži odejdou do cílové vsi jako hosté', async () => {
    const w = await world();
    await summonVassals(w.deps, {
      playerId: LORD,
      warId: w.warId,
      vassalageIds: [w.vassalageId],
      targetVillageId: w.lordVillage,
      today: DAY,
    });
    const [dialog] = await w.dialogs.listOpen(VASSAL);
    const men = await serviceMenOf(w.deps, { playerId: VASSAL, today: DAY });
    expect(men.map((m) => m.ref.personId).slice(0, 3)).toEqual([903, 902, 901]);
    // žena ani chlapec (8 let) do služby nesmí
    for (const personId of [39, 32]) {
      const refused = await answerSummons(w.deps, {
        playerId: VASSAL,
        dialogId: dialog!.id,
        men: [{ villageId: w.vassalVillage, personId }],
        message: null,
        today: DAY,
      });
      expect(refused).toEqual({ ok: false, reason: SUMMONS_REASONS.notLineMan });
    }
    const answered = await answerSummons(w.deps, {
      playerId: VASSAL,
      dialogId: dialog!.id,
      men: [
        { villageId: w.vassalVillage, personId: 903 },
        { villageId: w.vassalVillage, personId: 902 },
        { villageId: w.vassalVillage, personId: 960 },
      ],
      message: 'Jdeme.',
      today: DAY,
    });
    // vesničan jde v doprovodu – do počtu jezdců se nepočítá
    expect(answered).toMatchObject({ ok: true, sent: 2, short: false });
    expect(summonsBody((await w.dialogs.byId(dialog!.id))!)).toMatchObject({ sent: 2, escort: 1 });
    expect(w.notices.notices.find((n) => n.kind === 'summons-sent')?.payload).toMatchObject({
      men: 2,
      escort: 1,
      riders: true,
    });
    const home = (await w.villages.find(w.vassalVillage))!.state;
    const away = home.people.filter((p) => p.away?.kind === 'service');
    expect(away.map((p) => p.id)).toEqual([902, 903, 960]);
    const arrive = w.villages.inbox.events.find((e) => e.villageId === w.lordVillage);
    expect(arrive?.body).toMatchObject({ kind: 'guests-arrive' });
    expect(w.vassalages.breachLog).toEqual([]);
    const again = await answerSummons(w.deps, {
      playerId: VASSAL,
      dialogId: dialog!.id,
      men: [{ villageId: w.vassalVillage, personId: 901 }],
      message: null,
      today: DAY,
    });
    expect(again).toEqual({ ok: false, reason: SUMMONS_REASONS.answered });
  });

  /** Druhá ves vazala (Javor, muž rodu 904) a svolání; vrátí id Javoru a dialogu. */
  async function secondVillage(
    w: Awaited<ReturnType<typeof world>>,
  ): Promise<{ javor: string; dialogId: string }> {
    const place = (await w.settlements.create({
      ownerId: VASSAL,
      landscapeSeed: 6,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: { x: 3, y: 0 },
    }))!;
    const javor = await w.villages.add(place.id, 'Javor', withMen(sender(), 'Ctirad', [904]));
    await summonVassals(w.deps, {
      playerId: LORD,
      warId: w.warId,
      vassalageIds: [w.vassalageId],
      targetVillageId: w.lordVillage,
      today: DAY,
    });
    const [dialog] = await w.dialogs.listOpen(VASSAL);
    return { javor: javor.id, dialogId: dialog!.id };
  }

  /** Muži vsi `villageId` ve službě svolání `dialogId`. */
  async function servingFor(
    w: Awaited<ReturnType<typeof world>>,
    villageId: string,
    dialogId: string,
  ): Promise<number[]> {
    const state = (await w.villages.find(villageId))!.state;
    return state.people.filter((p) => p.away?.refId === `summons:${dialogId}`).map((p) => p.id);
  }

  it('dvě vsi, ve druhé je muž už pryč: odejdou muži první, odpověď řekne skutečný počet (r2-war-rest 5)', async () => {
    const w = await world();
    const { javor, dialogId } = await secondVillage(w);
    // mezi výběrem a odchodem muž 904 z Javoru odejde jinam (souběh)
    w.deps.prepareVillage = (villageId) => {
      if (villageId === javor) {
        w.villages.edit(javor, (s) => {
          s.people.find((p) => p.id === 904)!.away = { kind: 'labor', untilDay: DAY + 50 };
        });
      }
      return Promise.resolve(null);
    };
    // jen muž, který už ve vsi není – nikdo neodešel, dialog zůstane otevřený
    const nobody = await answerSummons(w.deps, {
      playerId: VASSAL,
      dialogId,
      men: [{ villageId: javor, personId: 904 }],
      message: null,
      today: DAY,
    });
    expect(nobody).toEqual({ ok: false, reason: 'Někdo z mužů už ve vsi není.' });
    expect((await w.dialogs.byId(dialogId))!.status).toBe('open');
    // Javor napřed – chyba jedné vsi nezastaví ostatní
    w.villages.edit(javor, (s) => {
      delete s.people.find((p) => p.id === 904)!.away;
    });
    const answered = await answerSummons(w.deps, {
      playerId: VASSAL,
      dialogId,
      men: [
        { villageId: javor, personId: 904 },
        { villageId: w.vassalVillage, personId: 903 },
        { villageId: w.vassalVillage, personId: 960 },
      ],
      message: null,
      today: DAY,
    });
    expect(answered).toMatchObject({ ok: true, sent: 1, short: true });
    expect(await servingFor(w, w.vassalVillage, dialogId)).toEqual([903, 960]);
    expect(await servingFor(w, javor, dialogId)).toEqual([]);
    const dialog = (await w.dialogs.byId(dialogId))!;
    expect(dialog.status).toBe('answered');
    expect(summonsBody(dialog)).toMatchObject({ sent: 1, escort: 1 });
    expect(w.notices.notices.find((n) => n.kind === 'summons-sent')?.payload).toMatchObject({
      men: 1,
      escort: 1,
    });
    const chronicle = w.villages.inbox.events.find(
      (e) => e.body.kind === 'chronicle' && e.body.event.kind === 'summons-sent',
    );
    expect(chronicle?.body).toMatchObject({ event: { men: 1, escort: 1 } });
  });

  it('dvě odpovědi naráz: muže pošle jen jedna, druhá se dozví, že je zodpovězeno', async () => {
    const w = await world();
    const { javor, dialogId } = await secondVillage(w);
    const answer = (men: PersonRef[]): ReturnType<typeof answerSummons> =>
      answerSummons(w.deps, { playerId: VASSAL, dialogId, men, message: null, today: DAY });
    const results = await Promise.all([
      answer([{ villageId: w.vassalVillage, personId: 903 }]),
      answer([{ villageId: javor, personId: 904 }]),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, reason: SUMMONS_REASONS.answered }]);
    const serving = [
      ...(await servingFor(w, w.vassalVillage, dialogId)),
      ...(await servingFor(w, javor, dialogId)),
    ];
    expect(serving).toHaveLength(1);
    expect(summonsBody((await w.dialogs.byId(dialogId))!)).toMatchObject({ sent: 1 });
  });

  it('přerušení mezi odchodem mužů a odpovědí: opakování muže nezdvojí a odpověď je spočte', async () => {
    const w = await world();
    const { dialogId } = await secondVillage(w);
    const men = [
      { villageId: w.vassalVillage, personId: 903 },
      { villageId: w.vassalVillage, personId: 902 },
    ];
    const answer = w.dialogs.answer.bind(w.dialogs);
    w.dialogs.answer = () => Promise.reject(new Error('přerušeno'));
    await expect(
      answerSummons(w.deps, { playerId: VASSAL, dialogId, men, message: null, today: DAY }),
    ).rejects.toThrow('přerušeno');
    w.dialogs.answer = answer;
    expect((await w.dialogs.byId(dialogId))!.status).toBe('open');
    // správce po lhůtě vybere muže znovu – ti první už odešli
    expect(await answerAbsentSummons(w.deps, { today: DAY + 40 })).toBe(1);
    expect(await servingFor(w, w.vassalVillage, dialogId)).toEqual(
      expect.arrayContaining([902, 903]),
    );
    const arrivals = w.villages.inbox.events.filter(
      (e) => e.body.kind === 'guests-arrive' && e.villageId === w.lordVillage,
    );
    const guests = arrivals.flatMap((e) =>
      e.body.kind === 'guests-arrive' ? e.body.guests.map((g) => g.ref.personId) : [],
    );
    expect(guests.filter((id) => id === 903)).toHaveLength(1);
    expect(summonsBody((await w.dialogs.byId(dialogId))!).sent).toBeGreaterThanOrEqual(2);
  });

  it('NPC vazal pošle přesně domluvené muže – nejzdatnější muže rodu, bez dialogu', async () => {
    const w = await world();
    const summoned = await summonVassals(w.deps, {
      playerId: LORD,
      warId: w.warId,
      vassalageIds: [w.npcVassalageId],
      targetVillageId: w.lordVillage,
      today: DAY,
    });
    if (!summoned.ok) throw new Error(summoned.reason);
    expect(summoned.npcDialogIds).toHaveLength(1);
    const dialogId = summoned.npcDialogIds[0]!;
    const answered = await answerNpcSummons(w.deps, { dialogId, today: DAY });
    expect(answered).toMatchObject({ ok: true, sent: 2, short: false });
    // dva nejzdatnější šlechtičtí jezdci (ne hlava vsi z jiného rodu), třetí zůstal; s nimi
    // doprovod – všech 7 mužů vsi od 16 let (12l: po kole, nejvýš 6 na jezdce)
    const home = (await w.villages.find(w.npcVillage))!.state;
    const served = home.people.filter((p) => p.away?.kind === 'service');
    expect(served.filter((p) => p.line).map((p) => p.id)).toEqual([922, 923]);
    expect(served.filter((p) => !p.line).map((p) => p.id)).toEqual([10, 12, 38, 36, 30, 34, 960]);
    expect(w.vassalages.breachLog).toEqual([]);
    expect((await w.dialogs.listOpen(LORD)).filter((d) => d.kind === 'summons')).toEqual([]);
    expect(summonsBody((await w.dialogs.byId(dialogId))!)).toMatchObject({ sent: 2, escort: 7 });
    // opakování nic nezdvojí; dny služby se počítají jako u hráče
    expect(await answerNpcSummons(w.deps, { dialogId, today: DAY })).toEqual({
      ok: false,
      reason: SUMMONS_REASONS.answered,
    });
  });

  it('víc svolání do vyčerpání dnů služby za herní rok', async () => {
    const w = await world({ men: 1, days: 30 });
    const summon = (days?: number): ReturnType<typeof summonVassals> =>
      summonVassals(w.deps, {
        playerId: LORD,
        warId: w.warId,
        vassalageIds: [w.vassalageId],
        targetVillageId: w.lordVillage,
        today: DAY,
        ...(days === undefined ? {} : { days }),
      });
    const first = await summon(20);
    expect(first.ok && summonsBody(first.opened[0]!).days).toBe(20);
    expect(await summon()).toEqual({ ok: false, reason: SUMMONS_REASONS.waiting });
    await answerSummons(w.deps, {
      playerId: VASSAL,
      dialogId: first.ok ? first.opened[0]!.id : '',
      men: [{ villageId: w.vassalVillage, personId: 901 }],
      message: null,
      today: DAY,
    });
    const second = await summon();
    expect(second.ok && summonsBody(second.opened[0]!).days).toBe(10);
    await answerSummons(w.deps, {
      playerId: VASSAL,
      dialogId: second.ok ? second.opened[0]!.id : '',
      men: [{ villageId: w.vassalVillage, personId: 902 }],
      message: null,
      today: DAY,
    });
    expect(await summon()).toEqual({ ok: false, reason: SUMMONS_REASONS.exhausted });
  });

  it('vazal vazala svolaný na svolání pána přijde k pánovi a počítá se do služby vazala', async () => {
    const w = await world({ men: 3, days: 30 });
    await summonVassals(w.deps, {
      playerId: LORD,
      warId: w.warId,
      vassalageIds: [w.vassalageId],
      targetVillageId: w.lordVillage,
      today: DAY,
    });
    const [fromLord] = await w.dialogs.listOpen(VASSAL);
    const relayed = await summonVassals(w.deps, {
      playerId: VASSAL,
      warId: w.warId,
      vassalageIds: [w.subVassalageId],
      targetVillageId: w.vassalVillage,
      today: DAY,
    });
    expect(relayed.ok).toBe(true);
    const [toSub] = await w.dialogs.listOpen(SUB);
    expect(summonsBody(toSub!)).toMatchObject({
      targetVillageId: w.lordVillage,
      forDialogId: fromLord!.id,
    });
    await answerSummons(w.deps, {
      playerId: SUB,
      dialogId: toSub!.id,
      men: [
        { villageId: w.subVillage, personId: 911 },
        { villageId: w.subVillage, personId: 912 },
      ],
      message: null,
      today: DAY,
    });
    expect(
      w.villages.inbox.events.filter(
        (e) => e.villageId === w.lordVillage && e.body.kind === 'guests-arrive',
      ),
    ).toHaveLength(1);
    const answered = await answerSummons(w.deps, {
      playerId: VASSAL,
      dialogId: fromLord!.id,
      men: [{ villageId: w.vassalVillage, personId: 901 }],
      message: null,
      today: DAY,
    });
    // 1 vlastní + 2 od vazala = domluvení 3 muži, žádné neplnění
    expect(answered).toMatchObject({ ok: true, sent: 1, short: false });
    expect(w.vassalages.breachLog).toEqual([]);
  });

  it('splnění hra neposuzuje (bod 29): míň mužů ani propadlé svolání nejsou neplnění, propadlé se po válce jen zavře', async () => {
    const w = await world({ men: 2, days: 30 });
    const summon = (): ReturnType<typeof summonVassals> =>
      summonVassals(w.deps, {
        playerId: LORD,
        warId: w.warId,
        vassalageIds: [w.vassalageId],
        targetVillageId: w.lordVillage,
        today: DAY,
        days: 5,
      });
    const first = await summon();
    const short = await answerSummons(w.deps, {
      playerId: VASSAL,
      dialogId: first.ok ? first.opened[0]!.id : '',
      men: [],
      message: 'Nemáme koho.',
      today: DAY,
    });
    expect(short).toMatchObject({ ok: true, sent: 0 });
    expect(w.vassalages.breachLog).toEqual([]);
    await summon();
    expect(await lapseSummons(w.deps)).toBe(0);
    await w.wars.end(w.warId, 'peace', NOW);
    expect(await lapseSummons(w.deps)).toBe(1);
    expect(await lapseSummons(w.deps)).toBe(0);
    expect(w.vassalages.breachLog).toEqual([]);
    const noShow = w.villages.inbox.events.filter(
      (e) => e.body.kind === 'chronicle' && e.body.event.kind === 'no-show',
    );
    expect(noShow).toEqual([]);
    expect(w.notices.notices.filter((n) => n.kind === 'summons-lapsed')).toEqual([]);
  });
});

describe('správce za nepřítomného vazala (absence.md)', () => {
  const summon = async (w: Awaited<ReturnType<typeof world>>): Promise<string> => {
    const summoned = await summonVassals(w.deps, {
      playerId: LORD,
      warId: w.warId,
      vassalageIds: [w.vassalageId],
      targetVillageId: w.lordVillage,
      today: DAY,
    });
    return summoned.ok ? summoned.opened[0]!.id : '';
  };

  it('vsi vazala (i uspané – worker.md, Uspání nečinných) se dopočtou dřív, než správce vybere muže', async () => {
    const w = await world();
    await summon(w);
    const due = DAY + ABSENT_VASSAL.summonsAnswerDays;
    const prepared: [string, number, number][] = [];
    w.deps.prepareVillage = async (villageId, today) => {
      const state = (await w.villages.find(villageId))!.state;
      prepared.push([villageId, today, state.people.filter((p) => p.away).length]);
      return null;
    };
    expect(await answerAbsentSummons(w.deps, { today: due })).toBe(1);
    // každá ves rodu do dneška lhůty, dřív než muži odešli
    expect(prepared.find(([id]) => id === w.vassalVillage)).toEqual([w.vassalVillage, due, 0]);
    expect(prepared.every(([, day]) => day === due)).toBe(true);
    const home = (await w.villages.find(w.vassalVillage))!.state;
    // 2 jezdci a doprovod (12l)
    expect(home.people.filter((p) => p.away?.kind === 'service' && p.line)).toHaveLength(2);
  });

  it('po lhůtě pošle správce domluvené nejzdatnější muže rodu; pán i vazal to vidí', async () => {
    const w = await world();
    const dialogId = await summon(w);
    expect(summonsStewardDay((await w.dialogs.byId(dialogId))!)).toBe(
      DAY + ABSENT_VASSAL.summonsAnswerDays,
    );
    const due = DAY + ABSENT_VASSAL.summonsAnswerDays;
    expect(await answerAbsentSummons(w.deps, { today: due - 1 })).toBe(0);
    expect(await answerAbsentSummons(w.deps, { today: due })).toBe(1);
    expect(await answerAbsentSummons(w.deps, { today: due + 1 })).toBe(0);
    const home = (await w.villages.find(w.vassalVillage))!.state;
    // jezdci s doprovodem jako NPC rod (12l)
    const served = home.people.filter((p) => p.away?.kind === 'service');
    expect(served.filter((p) => p.line).map((p) => p.id)).toEqual([902, 903]);
    expect(served.filter((p) => !p.line).length).toBeGreaterThan(1);
    const dialog = (await w.dialogs.byId(dialogId))!;
    expect(dialog.status).toBe('answered');
    expect(summonsBody(dialog)).toMatchObject({ sent: 2, steward: true });
    expect(w.vassalages.breachLog).toEqual([]);
    const notices = w.deps.notices as InMemoryNotices;
    expect(notices.notices.find((n) => n.kind === 'summons-steward')).toMatchObject({
      playerId: VASSAL,
      payload: { name: 'Bořivoj', men: 2 },
    });
    expect(notices.notices.find((n) => n.kind === 'summons-sent')).toMatchObject({
      playerId: LORD,
      payload: { men: 2, steward: true },
    });
    // zpráva do kronik pána i vazala (absence.md – Upozornění jen to, na co je potřeba reagovat)
    const chronicle = w.villages.inbox.events.filter(
      (e) => e.body.kind === 'chronicle' && e.body.event.kind === 'summons-sent',
    );
    expect(chronicle.map((e) => e.villageId).sort()).toEqual(
      [w.lordVillage, w.vassalVillage].sort(),
    );
    expect(chronicle[0]!.body).toMatchObject({
      event: { vassal: 'Ctibor', men: 2, riders: true, steward: true },
    });
  });

  it('nemá-li dost mužů doma a zdravých, pošle všechny – neplnění to není (bod 29)', async () => {
    const w = await world({ men: 6, days: 30 });
    await summon(w);
    expect(await answerAbsentSummons(w.deps, { today: DAY + 40 })).toBe(1);
    const home = (await w.villages.find(w.vassalVillage))!.state;
    // hlava rodu a tři synové – jezdci; vesničané jdou v doprovodu (12l)
    expect(home.people.filter((p) => p.away?.kind === 'service' && p.line)).toHaveLength(4);
    expect(w.vassalages.breachLog).toEqual([]);
  });

  it('odpověď hráče do lhůty má přednost; po konci války správce nejedná – svolání propadne', async () => {
    const w = await world();
    const dialogId = await summon(w);
    await answerSummons(w.deps, {
      playerId: VASSAL,
      dialogId,
      men: [{ villageId: w.vassalVillage, personId: 901 }],
      message: null,
      today: DAY + 1,
    });
    expect(await answerAbsentSummons(w.deps, { today: DAY + 100 })).toBe(0);

    const v = await world();
    await summon(v);
    await v.wars.end(v.warId, 'peace', NOW);
    expect(await answerAbsentSummons(v.deps, { today: DAY + 100 })).toBe(0);
    expect(await lapseSummons(v.deps)).toBe(1);
  });

  it('cílová ves zanikla: svolání se uzavře (bez neplnění – bod 29), druhé kolo nic', async () => {
    const w = await world();
    const dialogId = await summon(w);
    const row = w.dialogs.rows.find((d) => d.id === dialogId)!;
    row.body = { ...row.body, targetVillageId: 'zanikla-ves' };
    expect(await answerAbsentSummons(w.deps, { today: DAY + 40 })).toBe(1);
    expect((await w.dialogs.byId(dialogId))!.status).toBe('answered');
    const home = (await w.villages.find(w.vassalVillage))!.state;
    expect(home.people.filter((p) => p.away?.kind === 'service')).toHaveLength(0);
    expect(w.vassalages.breachLog).toEqual([]);
    expect(await answerAbsentSummons(w.deps, { today: DAY + 41 })).toBe(0);
    expect(w.vassalages.breachLog).toEqual([]);
  });
});

describe('správce za nepřítomného s posunem času hráče', () => {
  it('lhůta běží ve dni pána, který svolal; muže pošle správce ve dni vazala', async () => {
    const w = await world();
    const summoned = await summonVassals(w.deps, {
      playerId: LORD,
      warId: w.warId,
      vassalageIds: [w.vassalageId],
      targetVillageId: w.lordVillage,
      today: DAY,
    });
    const dialogId = summoned.ok ? summoned.opened[0]!.id : '';
    const notices = w.deps.notices as InMemoryNotices;
    const offsets = new InMemoryTimeOffsets();
    offsets.offsets.set(VASSAL, 3);
    const prepared: number[] = [];
    w.deps.prepareVillage = (_villageId, today) => {
      prepared.push(today);
      return Promise.resolve(null);
    };
    const deps = { ...w.deps, offsets };
    const due = DAY + ABSENT_VASSAL.summonsAnswerDays;
    // vazal je napřed, ale lhůta pána ještě neuběhla
    expect(await answerAbsentSummons(deps, { today: due - 1 })).toBe(0);
    expect(await answerAbsentSummons(deps, { today: due })).toBe(1);
    expect(prepared.length).toBeGreaterThan(0);
    expect(prepared.every((day) => day === due + 3)).toBe(true);
    expect(notices.notices.find((n) => n.kind === 'summons-steward')?.gameDay).toBe(due + 3);
    expect((await w.dialogs.byId(dialogId))!.status).toBe('answered');
  });
});

type World = Awaited<ReturnType<typeof world>>;

/** Zprávy, které nesou posli (skupiny výprav i záměry `messenger` do běžících výprav). */
function carried(w: World): { playerId: string; from: string; to: string; mail: JourneyMail }[] {
  const out: { playerId: string; from: string; to: string; mail: JourneyMail }[] = [];
  const homes = new Map<string, string>();
  for (const [id, row] of w.journeys.rows) {
    const s = JSON.parse(row.state) as JourneyState;
    homes.set(id, s.home.villageId);
    for (const p of s.parties) {
      if (!p.messenger) continue;
      out.push({
        playerId: s.playerId,
        from: s.home.villageId,
        to: p.messenger.to.villageId,
        mail: p.messenger.mail,
      });
    }
  }
  for (const i of w.journeys.intents) {
    const body = i.body as {
      kind: string;
      to?: { villageId: string };
      mail?: JourneyMail;
      home?: { villageId: string };
    };
    if (body.kind !== 'messenger') continue;
    out.push({
      playerId: i.byPlayer,
      from: body.home?.villageId ?? homes.get(i.journeyId)!,
      to: body.to!.villageId,
      mail: body.mail!,
    });
  }
  return out;
}

/** Posel se svoláním dojde (krok výpravy – `summonsArrived`). */
async function arrive(w: World, mail: JourneyMail, day: number, caught = false): Promise<void> {
  const body = mail.body as { kind: 'summons'; vassalageId: string; key: string };
  expect(body.kind).toBe('summons');
  await summonsArrived(w.deps, { vassalageId: body.vassalageId, key: body.key, day, caught });
}

describe('svolání nese posel (groups.md – 12h, 12i, 28, 29; Úloha B9)', () => {
  const summon = (w: World, input: Partial<Parameters<typeof summonVassals>[1]> = {}) =>
    summonVassals(w.deps, {
      playerId: LORD,
      warId: w.warId,
      vassalageIds: [w.vassalageId],
      targetVillageId: w.lordVillage,
      today: DAY,
      ...input,
    });

  it('posel vyjde z cílové vsi k vsi vazala; vazal svolání uvidí, až posel dojde – upozornění, kolik mužů a kam', async () => {
    const w = await world(undefined, { messengers: true });
    expect((await summon(w)).ok).toBe(true);
    expect(await w.dialogs.listOpen(VASSAL)).toEqual([]);
    expect(w.notices.notices.filter((n) => n.kind === 'summons-open')).toEqual([]);
    const [m, ...rest] = carried(w);
    expect(rest).toEqual([]);
    expect(m).toMatchObject({ playerId: LORD, from: w.lordVillage, to: w.vassalVillage });
    expect(m!.mail.body).toMatchObject({ kind: 'summons', vassalageId: w.vassalageId });
    // dokud posel jde, svolání čeká – druhé nejde a správce za vazala nejedná
    expect(await summon(w)).toEqual({ ok: false, reason: SUMMONS_REASONS.waiting });
    expect(await answerAbsentSummons(w.deps, { today: DAY + 100 })).toBe(0);

    await arrive(w, m!.mail, DAY + 3);
    const [open] = await w.dialogs.listOpen(VASSAL);
    expect(summonsBody(open!)).toMatchObject({ men: 2, openedDay: DAY + 3 });
    const told = w.notices.notices.filter((n) => n.kind === 'summons-open');
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({
      playerId: VASSAL,
      gameDay: DAY + 3,
      payload: { dialogId: open!.id, name: 'Bořivoj', men: 2, targetName: 'Lhota' },
    });
    // opakované doručení nic nezdvojí
    await arrive(w, m!.mail, DAY + 4);
    expect(w.notices.notices.filter((n) => n.kind === 'summons-open')).toHaveLength(1);
    expect(summonsBody((await w.dialogs.listOpen(VASSAL))[0]!).openedDay).toBe(DAY + 3);
  });

  it('pán zvolí, kolik mužů chce po vazalovi (12i); bez volby domluvený počet', async () => {
    const w = await world(undefined, { messengers: true });
    const r = await summon(w, { men: { [w.vassalageId]: 3 } });
    expect(r.ok && summonsBody(r.opened[0]!).men).toBe(3);
  });

  it('chycený posel: svolání nedorazí, pán se to dozví a smí svolat znovu', async () => {
    const w = await world(undefined, { messengers: true });
    await summon(w);
    const [m] = carried(w);
    await arrive(w, m!.mail, DAY + 2, true);
    expect(await w.dialogs.listOpen(VASSAL)).toEqual([]);
    expect(w.dialogs.rows.map((d) => d.status)).toEqual(['dropped']);
    expect(w.notices.notices.filter((n) => n.kind === 'messenger-caught')).toMatchObject([
      { playerId: LORD, payload: { villageId: w.lordVillage } },
    ]);
    await arrive(w, m!.mail, DAY + 2, true);
    expect(w.notices.notices.filter((n) => n.kind === 'messenger-caught')).toHaveLength(1);
    expect((await summon(w, { today: DAY + 3 })).ok).toBe(true);
  });

  it('posel dojde po konci války – svolání se jen zavře; propadne i svolání, které posel ještě nese', async () => {
    const w = await world(undefined, { messengers: true });
    await summon(w);
    const [m] = carried(w);
    await w.wars.end(w.warId, 'peace', NOW);
    await arrive(w, m!.mail, DAY + 3);
    expect(await w.dialogs.listOpen(VASSAL)).toEqual([]);
    expect(w.notices.notices.filter((n) => n.kind === 'summons-open')).toEqual([]);

    const v = await world(undefined, { messengers: true });
    await summon(v);
    await v.wars.end(v.warId, 'peace', NOW);
    expect(await lapseSummons(v.deps)).toBe(1);
    expect(v.dialogs.rows.map((d) => d.status)).toEqual(['dropped']);
    expect(v.vassalages.breachLog).toEqual([]);
  });

  it('výprava posla skončila dřív, než vyšel – svolání dorazí po dnech cesty (`summonsByPost`)', async () => {
    const w = await world(undefined, { messengers: true });
    await summon(w);
    const [m] = carried(w);
    const body = m!.mail.body as { kind: 'summons'; vassalageId: string; key: string };
    const input = { vassalageId: body.vassalageId, key: body.key, arrivesDay: DAY + 5 };
    await summonsByPost(w.deps, input);
    // opakované doručení den nezmění
    await summonsByPost(w.deps, { ...input, arrivesDay: DAY + 9 });
    expect(w.dialogs.rows.map((d) => d.status)).toEqual(['carried']);
    await stepSummons(w.deps, { today: DAY + 4 });
    expect(await w.dialogs.listOpen(VASSAL)).toEqual([]);
    await stepSummons(w.deps, { today: DAY + 5 });
    const [open] = await w.dialogs.listOpen(VASSAL);
    expect(summonsBody(open!).openedDay).toBe(DAY + 5);
  });

  it('ves vazala bez místa na mapě světa – posel jít nemůže, svolání dorazí po dnech cesty', async () => {
    const w = await world(undefined, { messengers: true, vassalOffMap: true });
    expect((await summon(w)).ok).toBe(true);
    expect(carried(w)).toEqual([]);
    const due = summonsBody(w.dialogs.rows[0]!).arrivesDay!;
    expect(due).toBeGreaterThan(DAY);
    await stepSummons(w.deps, { today: due - 1 });
    expect(await w.dialogs.listOpen(VASSAL)).toEqual([]);
    await stepSummons(w.deps, { today: due });
    const [open] = await w.dialogs.listOpen(VASSAL);
    expect(summonsBody(open!).openedDay).toBe(due);
    expect(w.notices.notices.filter((n) => n.kind === 'summons-open')).toHaveLength(1);
  });

  it('NPC vojvoda po doručení pošle muže a obešle své vazaly poslem – chce maximum', async () => {
    const w = await world(undefined, { messengers: true, npcSub: true });
    expect((await summon(w, { vassalageIds: [w.npcVassalageId] })).ok).toBe(true);
    const [m] = carried(w);
    expect(m).toMatchObject({ from: w.lordVillage, to: w.npcVillage });
    // NPC nic nepošle, dokud posel nedojde
    await stepSummons(w.deps, { today: DAY + 1 });
    expect((await w.villages.find(w.npcVillage))!.state.people.some((p) => p.away)).toBe(false);

    await arrive(w, m!.mail, DAY + 2);
    await stepSummons(w.deps, { today: DAY + 2 });
    const npcDialog = w.dialogs.rows.find((d) => d.refId === w.npcVassalageId)!;
    expect(npcDialog.status).toBe('answered');
    expect(summonsBody(npcDialog).sent).toBe(2);
    // posel NPC rodu ke svému vazalovi – tatáž cílová ves; přesný počet NPC nezná, chce maximum
    // (12j) – vazal má muže schopné služby (Radim a dva synové)
    const relay = w.dialogs.rows.find((d) => d.refId === w.npcSubVassalageId)!;
    expect(relay.status).toBe('carried');
    expect(relay.playerId).toBe(SUB);
    expect(summonsBody(relay)).toMatchObject({
      targetVillageId: w.lordVillage,
      forDialogId: npcDialog.id,
      max: true,
    });
    const out = carried(w).filter((c) => c.to === w.subVillage);
    expect(out).toMatchObject([{ from: w.npcVillage }]);
    // další kolo nic nezdvojí
    await stepSummons(w.deps, { today: DAY + 3 });
    expect(w.dialogs.rows.filter((d) => d.refId === w.npcSubVassalageId)).toHaveLength(1);
    expect(carried(w).filter((c) => c.to === w.subVillage)).toHaveLength(1);

    await arrive(w, out[0]!.mail, DAY + 5);
    expect(await w.dialogs.listOpen(SUB)).toHaveLength(1);
  });

  it('hráč-vazal po doručení svolá své vazaly – posel jde z jeho vsi, sraz u pána', async () => {
    const w = await world(undefined, { messengers: true });
    await summon(w);
    await arrive(w, carried(w)[0]!.mail, DAY + 2);
    const relay = await summonVassals(w.deps, {
      playerId: VASSAL,
      warId: w.warId,
      vassalageIds: [w.subVassalageId],
      targetVillageId: w.vassalVillage,
      today: DAY + 2,
    });
    expect(relay.ok && summonsBody(relay.opened[0]!).targetVillageId).toBe(w.lordVillage);
    expect(relay.ok && relay.opened[0]!.status).toBe('carried');
    expect(carried(w).filter((c) => c.to === w.subVillage)).toMatchObject([
      { playerId: VASSAL, from: w.vassalVillage },
    ]);
  });
});

describe('vazal pošle muže, nebo je vede sám (groups.md – 12, 12d, 12e; Úloha B8)', () => {
  const summon = (w: World, vassalageId: string) =>
    summonVassals(w.deps, {
      playerId: LORD,
      warId: w.warId,
      vassalageIds: [vassalageId],
      targetVillageId: w.lordVillage,
      today: DAY,
    });

  /** Stavy výprav (založené) a záměry `muster` do běžících. */
  function journeysOf(w: World): JourneyState[] {
    return [...w.journeys.rows.values()].map((row) => JSON.parse(row.state) as JourneyState);
  }

  function musters(w: World): { journeyId: string; body: Record<string, unknown> }[] {
    return w.journeys.intents
      .filter((i) => (i.body as { kind: string }).kind === 'muster')
      .map((i) => ({ journeyId: i.journeyId, body: i.body as unknown as Record<string, unknown> }));
  }

  it('vede je sám: vazal vyrazí se svými muži ve své výpravě k dvorci vsi srazu, ne jako hosté', async () => {
    const w = await world(undefined, { messengers: true });
    await summon(w, w.vassalageId);
    await arrive(w, carried(w)[0]!.mail, DAY + 2);
    const [dialog] = await w.dialogs.listOpen(VASSAL);
    const answered = await answerSummons(w.deps, {
      playerId: VASSAL,
      dialogId: dialog!.id,
      men: [
        { villageId: w.vassalVillage, personId: 903 },
        { villageId: w.vassalVillage, personId: 902 },
      ],
      message: null,
      mode: 'lead',
      today: DAY + 2,
    });
    expect(answered).toMatchObject({ ok: true, sent: 2 });
    const home = (await w.villages.find(w.vassalVillage))!.state;
    const away = home.people.filter((p) => p.away);
    expect(away.map((p) => p.away!.kind)).toEqual(['journey', 'journey']);
    // žádní hosté u pána – muži jdou ve výpravě vazala
    expect(w.villages.inbox.events.some((e) => e.body.kind === 'guests-arrive')).toBe(false);
    const own = journeysOf(w).find((j) => j.playerId === VASSAL)!;
    expect(own.members.map((m) => m.ref)).toEqual([
      { villageId: w.vassalVillage, personId: 903 },
      { villageId: w.vassalVillage, personId: 902 },
    ]);
    expect(own.parties).toHaveLength(1);
    expect(own.parties[0]!.npcLead).toBeUndefined();
    expect(own.home.villageId).toBe(w.vassalVillage);
    // jdou k dvorci vsi srazu (Lhota na políčku 0,0)
    expect(own.groups.map((g) => g.goal?.cell)).toEqual([{ x: 0, y: 0 }]);
    // slouží dny svolání od srazu (groups.md – 12k): čekají na rozkazy pána, pak jdou domů sami
    expect(own.members.map((m) => m.serviceDays)).toEqual([30, 30]);
    expect(away.every((p) => p.away!.refId === own.id)).toBe(true);
    expect(summonsBody((await w.dialogs.byId(dialog!.id))!)).toMatchObject({ sent: 2, lead: true });
    const notice = w.notices.notices.find((n) => n.kind === 'summons-sent');
    expect(notice?.playerId).toBe(LORD);
    expect(notice?.payload).toMatchObject({ men: 2, lead: true });
  });

  it('NPC vojvoda přijde sám s muži svého rodu a vede je – skupina s NPC velitelem ve výpravě pána', async () => {
    const w = await world(undefined, { messengers: true });
    const npc = (await w.vassalages.byId(w.npcVassalageId))!.vassalHouseId;
    // hlava NPC rodu – nejslabší z mužů rodu, přesto jde a vede (12e)
    await (w.deps.houses as InMemoryHouses).setLord(npc, {
      villageId: w.npcVillage,
      personId: 921,
    });
    await summon(w, w.npcVassalageId);
    await arrive(w, carried(w).find((c) => c.to === w.npcVillage)!.mail, DAY + 2);
    await stepSummons(w.deps, { today: DAY + 2 });
    const npcDialog = w.dialogs.rows.find((d) => d.refId === w.npcVassalageId)!;
    expect(summonsBody(npcDialog)).toMatchObject({ sent: 2, lead: true });
    const state = (await w.villages.find(w.npcVillage))!.state;
    const gone = state.people.filter((p) => p.away?.kind === 'journey');
    expect(gone.filter((p) => p.line).map((p) => p.id)).toEqual([921, 923]);
    // doprovod (12l) jde s nimi; volný jezdecký kůň vsi (70) dostal první muž doprovodu hlavy rodu
    // (12 nejde – číslo už má ve výpravě pána posel z Lhoty; čísla jsou ve výpravě jedinečná)
    expect(gone.filter((p) => !p.line).map((p) => p.id)).toEqual([10, 38, 36, 30, 34, 960]);
    expect(penHorses(horsePens(state)[0]!).find((h) => h.id === 70)?.riderId).toBe(10);
    expect(state.people.some((p) => p.away?.kind === 'service')).toBe(false);
    // výprava pána (posel svolání ji založil) dostane skupinu s NPC velitelem
    const lordJourney = journeysOf(w).find((j) => j.playerId === LORD)!;
    const [m] = musters(w);
    expect(m?.journeyId).toBe(lordJourney.id);
    expect(m?.body).toMatchObject({
      npcLead: 921,
      homes: [{ villageId: w.npcVillage }],
      order: { kind: 'go', cell: { x: 0, y: 0 } },
      serviceDays: 30,
    });
    const recruits = m!.body.recruits as { ref: { personId: number }; horseId?: number }[];
    expect(recruits.map((r) => r.ref.personId).filter((id) => id > 900 && id < 950)).toEqual([
      921, 923,
    ]);
    expect(recruits.find((r) => r.ref.personId === 10)?.horseId).toBe(70);
    expect(recruits.find((r) => r.ref.personId === 12)?.horseId).toBeUndefined();
  });

  it('pošle muže: přijdou jako hosté a pán je vezme do své výpravy jako své lidi; Domů jdou do vsi vazala', async () => {
    const w = await world(undefined, { messengers: true });
    await summon(w, w.vassalageId);
    await arrive(w, carried(w)[0]!.mail, DAY + 2);
    const [dialog] = await w.dialogs.listOpen(VASSAL);
    await answerSummons(w.deps, {
      playerId: VASSAL,
      dialogId: dialog!.id,
      men: [
        { villageId: w.vassalVillage, personId: 903 },
        { villageId: w.vassalVillage, personId: 902 },
      ],
      message: null,
      today: DAY + 2,
    });
    const arrival = w.villages.inbox.events.find((e) => e.body.kind === 'guests-arrive')!;
    const guests = (arrival.body as { guests: Guest[] }).guests;
    w.villages.edit(w.lordVillage, (s) => hostGuests(s, DAY + 4, guests));
    const order = { kind: 'go', cell: { x: 0, y: 0 }, pos: { x: 100, z: 100 } } as const;
    // cizí hráč hosty pána nevezme
    expect(
      await leadServiceMen(w.deps.messengers!, {
        playerId: VASSAL,
        villageId: w.lordVillage,
        men: [{ villageId: w.vassalVillage, personId: 903 }],
        order,
      }),
    ).toEqual([]);
    const led = await leadServiceMen(w.deps.messengers!, {
      playerId: LORD,
      villageId: w.lordVillage,
      men: [
        { villageId: w.vassalVillage, personId: 903 },
        // vesničan vsi pána se stejným číslem hostem není
        { villageId: w.lordVillage, personId: 960 },
      ],
      order,
    });
    expect(led).toEqual([{ villageId: w.vassalVillage, personId: 903 }]);
    const vassalState = (await w.villages.find(w.vassalVillage))!.state;
    const man = vassalState.people.find((p) => p.id === 903)!;
    const lordJourney = journeysOf(w).find((j) => j.playerId === LORD)!;
    expect(man.away).toEqual({ kind: 'journey', refId: lordJourney.id });
    // 902 je dál hostem pána, 903 už pán neživí
    const hostState = (await w.villages.find(w.lordVillage))!.state;
    expect(hostState.guests?.map((g) => g.ref.personId)).toEqual([902]);
    const [m] = musters(w);
    expect(m?.body).toMatchObject({
      homes: [{ villageId: w.vassalVillage }],
      at: { cell: { x: 0, y: 0 } },
      order,
    });
    expect(m?.body.npcLead).toBeUndefined();
    // služba muže skončí, kdy by skončila u hosta (12k) – i ve skupině pána se pak vrátí domů
    const until = guests.find((g) => g.ref.personId === 903)!.untilDay;
    expect(
      (m!.body.recruits as { ref: { personId: number }; serviceUntil?: number }[]).map((r) => [
        r.ref.personId,
        r.serviceUntil,
      ]),
    ).toEqual([[903, until]]);
  });
});

describe('svolání – počet nebo maximum (groups.md – 12j)', () => {
  it('NPC vazal: počet přivede právě tolik, maximum všechny, kdo můžou', async () => {
    const one = await world();
    const a = await summonVassals(one.deps, {
      playerId: LORD,
      warId: one.warId,
      vassalageIds: [one.npcVassalageId],
      targetVillageId: one.lordVillage,
      men: { [one.npcVassalageId]: 1 },
      today: DAY,
    });
    if (!a.ok) throw new Error(a.reason);
    expect(
      await answerNpcSummons(one.deps, { dialogId: a.npcDialogIds[0]!, today: DAY }),
    ).toMatchObject({
      ok: true,
      sent: 1,
    });
    const all = await world();
    const b = await summonVassals(all.deps, {
      playerId: LORD,
      warId: all.warId,
      vassalageIds: [all.npcVassalageId],
      targetVillageId: all.lordVillage,
      men: { [all.npcVassalageId]: 'max' },
      today: DAY,
    });
    if (!b.ok) throw new Error(b.reason);
    expect(summonsBody(b.opened[0]!)).toMatchObject({ max: true });
    expect(
      await answerNpcSummons(all.deps, { dialogId: b.npcDialogIds[0]!, today: DAY }),
    ).toMatchObject({
      ok: true,
      sent: 3,
      short: false,
    });
  });

  it('hráč-vazal dostane ve svolání maximum a rozhodne sám; upozornění řekne „všechny muže“', async () => {
    const w = await world();
    await summonVassals(w.deps, {
      playerId: LORD,
      warId: w.warId,
      vassalageIds: [w.vassalageId],
      targetVillageId: w.lordVillage,
      men: { [w.vassalageId]: 'max' },
      today: DAY,
    });
    const [dialog] = await w.dialogs.listOpen(VASSAL);
    expect(summonsBody(dialog!)).toMatchObject({ max: true, men: 2 });
    const open = w.notices.notices.find((n) => n.kind === 'summons-open');
    expect(open?.payload).toMatchObject({ max: true });
    const answered = await answerSummons(w.deps, {
      playerId: VASSAL,
      dialogId: dialog!.id,
      men: [{ villageId: w.vassalVillage, personId: 903 }],
      message: null,
      today: DAY,
    });
    // jeden muž ze tří – rozhodl sám, neplnění ani „míň“ to není
    expect(answered).toMatchObject({ ok: true, sent: 1, short: false });
  });

  it('muži schopní služby rodu – hráč i NPC rod (základ odhadu pána a maxima)', async () => {
    const w = await world();
    const npc = (await w.vassalages.byId(w.npcVassalageId))!.vassalHouseId;
    const house = (await w.deps.houses.byId(npc))!;
    const fit = (await houseServiceMen(w.deps, house, DAY)).length;
    expect(fit).toBe(3);
    const vassal = (await w.deps.houses.activeOf(VASSAL))!;
    expect((await houseServiceMen(w.deps, vassal, DAY)).map((m) => m.ref.personId)).toEqual(
      (await serviceMenOf(w.deps, { playerId: VASSAL, today: DAY })).map((m) => m.ref.personId),
    );
  });
});

describe('svolání – do roku 1350 jezdci s doprovodem (groups.md – 12l)', () => {
  const AFTER_1350 = dayIndexOf({ year: 1350, month: 1, day: 1 });
  /** Kůň muže `personId` ve vsi `villageId` uteče – muž už jezdec není. */
  const unmount = async (
    w: Awaited<ReturnType<typeof world>>,
    villageId: string,
    personId: number,
  ): Promise<void> => {
    w.villages.edit(villageId, (state) => {
      const pen = horsePens(state)[0]!;
      pen.horses = penHorses(pen).filter((h) => h.riderId !== personId);
    });
    return Promise.resolve();
  };

  it('odhad i maximum v jezdcích; po roce 1350 zase muži rodu', async () => {
    const w = await world();
    await unmount(w, w.vassalVillage, 901);
    const vassal = (await w.deps.houses.activeOf(VASSAL))!;
    const ids = async (day: number): Promise<number[]> =>
      (await houseServiceMen(w.deps, vassal, day)).map((m) => m.ref.personId).sort();
    expect(await ids(DAY)).toEqual([900, 902, 903]);
    expect(await ids(AFTER_1350)).toEqual([900, 901, 902, 903]);
    const men = await serviceMenOf(w.deps, { playerId: VASSAL, today: DAY });
    expect(men.find((m) => m.ref.personId === 901)?.rider).toBeUndefined();
    expect(men.find((m) => m.ref.personId === 903)?.rider).toBe(true);
  });

  it('NPC vazal: jezdec bez jediného muže doprovodu nejede; upozornění pánovi v jezdcích', async () => {
    const w = await world();
    // ve Vrbně zbyl jediný muž mimo rod (vesničan 960)
    w.villages.edit(w.npcVillage, (state) => {
      state.people = state.people.filter(
        (p) => p.line === true || p.sex === 'female' || p.id === 960,
      );
    });
    const summoned = await summonVassals(w.deps, {
      playerId: LORD,
      warId: w.warId,
      vassalageIds: [w.npcVassalageId],
      targetVillageId: w.lordVillage,
      today: DAY,
    });
    if (!summoned.ok) throw new Error(summoned.reason);
    const answered = await answerNpcSummons(w.deps, {
      dialogId: summoned.npcDialogIds[0]!,
      today: DAY,
    });
    // pán chtěl 2 jezdce – druhý nemá doprovod a zůstal doma; „míň“ je jen údaj
    expect(answered).toMatchObject({ ok: true, sent: 1, short: true });
    const home = (await w.villages.find(w.npcVillage))!.state;
    expect(home.people.filter((p) => p.away?.kind === 'service').map((p) => p.id)).toEqual([
      960, 923,
    ]);
    expect(w.notices.notices.find((n) => n.kind === 'summons-sent')?.payload).toMatchObject({
      men: 1,
      escort: 1,
      riders: true,
    });
  });

  it('NPC vazal po roce 1350 přivede muže rodu bez doprovodu jako dřív', async () => {
    const w = await world();
    await unmount(w, w.npcVillage, 923);
    const summoned = await summonVassals(w.deps, {
      playerId: LORD,
      warId: w.warId,
      vassalageIds: [w.npcVassalageId],
      targetVillageId: w.lordVillage,
      today: DAY,
    });
    if (!summoned.ok) throw new Error(summoned.reason);
    const answered = await answerNpcSummons(w.deps, {
      dialogId: summoned.npcDialogIds[0]!,
      today: AFTER_1350,
    });
    expect(answered).toMatchObject({ ok: true, sent: 2 });
    const home = (await w.villages.find(w.npcVillage))!.state;
    // 923 bez koně jde taky – po roce 1350 se počítají muži
    expect(home.people.filter((p) => p.away?.kind === 'service').map((p) => p.id)).toEqual([
      922, 923,
    ]);
  });

  it('svolání do roku 1350 svolává jezdce (upozornění vazalovi)', async () => {
    const w = await world();
    await summonVassals(w.deps, {
      playerId: LORD,
      warId: w.warId,
      vassalageIds: [w.vassalageId],
      targetVillageId: w.lordVillage,
      today: DAY,
    });
    expect(w.notices.notices.find((n) => n.kind === 'summons-open')?.payload).toMatchObject({
      men: 2,
      riders: true,
    });
  });

  it('dialog hráče-vazala: jezdci s doprovodem předvybraní, chybí-li jezdci, doplní je muži rodu (12g)', async () => {
    const w = await world();
    const ref = (personId: number): { villageId: string; personId: number } => ({
      villageId: w.vassalVillage,
      personId,
    });
    const offer = await summonsOffer(w.deps, { playerId: VASSAL, today: DAY, men: 2 });
    expect(offer.riders).toBe(true);
    // jezdci 903 a 902, každý s doprovodem po kole (vesničané 10, 12, 30, 34, 38, 960, 36)
    expect(offer.picked.slice(0, 2)).toEqual([ref(903), ref(902)]);
    expect(offer.picked.slice(2).map((r) => r.personId)).toEqual([10, 12, 30, 34, 38, 960, 36]);
    expect(offer.candidates.filter((c) => c.escort).map((c) => c.ref.personId)).toEqual([
      10, 12, 30, 34, 38, 960, 36,
    ]);
    // bez koní: muži rodu pěšky (nejzdatnější), doprovod nepředvybraný
    for (const id of [900, 901, 902, 903]) await unmount(w, w.vassalVillage, id);
    const onFoot = await summonsOffer(w.deps, { playerId: VASSAL, today: DAY, men: 2 });
    expect(onFoot.picked).toEqual([ref(903), ref(902)]);
    // po roce 1350 muži rodu jako dřív, bez vesničanů
    const later = await summonsOffer(w.deps, { playerId: VASSAL, today: AFTER_1350, men: 'max' });
    expect(later.riders).toBe(false);
    expect(later.candidates.some((c) => c.escort)).toBe(false);
    expect(later.picked).toHaveLength(4);
  });

  it('hráč vede jezdce sám: doprovod dostane volné jezdecké koně vsi', async () => {
    const w = await world(undefined, { messengers: true });
    await summonVassals(w.deps, {
      playerId: LORD,
      warId: w.warId,
      vassalageIds: [w.vassalageId],
      targetVillageId: w.lordVillage,
      today: DAY,
    });
    await arrive(w, carried(w)[0]!.mail, DAY + 2);
    const [dialog] = await w.dialogs.listOpen(VASSAL);
    const answered = await answerSummons(w.deps, {
      playerId: VASSAL,
      dialogId: dialog!.id,
      men: [
        { villageId: w.vassalVillage, personId: 903 },
        { villageId: w.vassalVillage, personId: 34 },
        { villageId: w.vassalVillage, personId: 30 },
      ],
      message: null,
      mode: 'lead',
      today: DAY + 2,
    });
    expect(answered).toMatchObject({ ok: true, sent: 1 });
    // jediný volný jezdecký kůň (70) – první muž doprovodu
    const state = (await w.villages.find(w.vassalVillage))!.state;
    expect(penHorses(horsePens(state)[0]!).find((h) => h.id === 70)?.riderId).toBe(34);
    expect(state.people.filter((p) => p.away?.kind === 'journey').map((p) => p.id)).toEqual([
      30, 34, 903,
    ]);
  });
});

describe('na koho se čeká (groups.md – bod 29)', () => {
  const waitsOf = async (w: World, today = DAY): Promise<SummonsWait[] | undefined> =>
    (
      await summonsWaits(
        { ...w.deps, journeys: w.journeys },
        { playerId: LORD, warId: w.warId, today },
      )
    ).find((v) => v.vassalageId === w.vassalageId)?.waits;

  it('posel nese svolání → vazal neodpověděl → muži jdou → dorazili; nesvolaný vazal v přehledu není', async () => {
    const w = await world(undefined, { messengers: true });
    expect(await waitsOf(w)).toBeUndefined();
    const summoned = await summonVassals(w.deps, {
      playerId: LORD,
      warId: w.warId,
      vassalageIds: [w.vassalageId],
      targetVillageId: w.lordVillage,
      men: { [w.vassalageId]: 'max' },
      today: DAY,
    });
    expect(summoned.ok).toBe(true);
    expect(await waitsOf(w)).toEqual([
      { villageId: w.vassalVillage, name: 'Dub', stage: 'messenger' },
    ]);
    // NPC vazal nesvolaný – v přehledu není
    const all = await summonsWaits(
      { ...w.deps, journeys: w.journeys },
      { playerId: LORD, warId: w.warId, today: DAY },
    );
    expect(all.map((v) => v.vassalageId)).toEqual([w.vassalageId]);

    const [mail] = carried(w);
    await arrive(w, mail!.mail, DAY + 1);
    expect(await waitsOf(w, DAY + 1)).toEqual([
      { villageId: w.vassalVillage, name: 'Dub', stage: 'answer' },
    ]);

    const [dialog] = await w.dialogs.listOpen(VASSAL);
    const answered = await answerSummons(w.deps, {
      playerId: VASSAL,
      dialogId: dialog!.id,
      men: [
        { villageId: w.vassalVillage, personId: 902 },
        { villageId: w.vassalVillage, personId: 903 },
      ],
      message: null,
      today: DAY + 1,
    });
    expect(answered.ok).toBe(true);
    const arrivesDay = answered.ok ? answered.arrivesDay! : 0;
    expect(arrivesDay).toBeGreaterThan(DAY + 1);
    expect(await waitsOf(w, DAY + 1)).toEqual([
      { villageId: w.vassalVillage, name: 'Dub', stage: 'road', men: 2, arrivesDay },
    ]);
    // muži došli – nečeká se na nikoho
    expect(await waitsOf(w, arrivesDay)).toEqual([]);
    // jiná válka – nic
    expect(
      await summonsWaits(
        { ...w.deps, journeys: w.journeys },
        { playerId: LORD, warId: 'jina-valka', today: DAY },
      ),
    ).toEqual([]);
  });

  it('muži vazala vazala svolaní na jeho svolání se čekají u vazala', async () => {
    const w = await world();
    await summonVassals(w.deps, {
      playerId: LORD,
      warId: w.warId,
      vassalageIds: [w.vassalageId],
      targetVillageId: w.lordVillage,
      today: DAY,
    });
    // vazal svolá svého vazala na svolání pána (cíl se převezme od pána)
    const relayed = await summonVassals(w.deps, {
      playerId: VASSAL,
      warId: w.warId,
      vassalageIds: [w.subVassalageId],
      targetVillageId: w.vassalVillage,
      today: DAY,
    });
    expect(relayed.ok).toBe(true);
    expect(await waitsOf(w)).toEqual([
      { villageId: w.vassalVillage, name: 'Dub', stage: 'answer' },
      { villageId: w.subVillage, name: 'Bor', stage: 'answer' },
    ]);
  });
});

describe('rod pod NPC jako vazal (plán 2026-12-12-restart-npc – Úloha 2)', () => {
  it('svolání pána splní hned muži z vlastních vsí rodu, bez dialogu', async () => {
    const w = await world();
    const houses = w.deps.houses as InMemoryHouses;
    const vassal = (await houses.activeOf(VASSAL))!;
    const record = (await w.villages.find(w.vassalVillage))!;
    await w.villages.save(w.vassalVillage, mount(record.state, [901, 902, 903]), record.version);
    const handed = await new InMemoryHandOver({
      houses,
      settlements: w.settlements,
      dialogs: w.dialogs,
    }).handOverToNpc({ houseId: vassal.id, fromPlayerId: VASSAL, now: NOW });
    const summoned = await summonVassals(w.deps, {
      playerId: LORD,
      warId: w.warId,
      vassalageIds: [w.vassalageId],
      targetVillageId: w.lordVillage,
      today: DAY,
    });
    if (!summoned.ok) throw new Error(summoned.reason);
    expect(summoned.npcDialogIds).toHaveLength(1);
    const dialogId = summoned.npcDialogIds[0]!;
    expect((await w.dialogs.byId(dialogId))?.playerId).toBe(handed!.npcPlayerId);
    expect(await answerNpcSummons(w.deps, { dialogId, today: DAY })).toMatchObject({
      ok: true,
      sent: 2,
    });
    const served = (await w.villages.find(w.vassalVillage))!.state.people.filter(
      (p) => p.away?.kind === 'service' && p.line,
    );
    expect(served).toHaveLength(2);
  });
});

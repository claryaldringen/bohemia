import { describe, expect, it } from 'vitest';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { dayIndexOf } from '../../domain/calendar';
import {
  DAY,
  bundle,
  receiver,
  sender,
  stagesOf,
} from '../../domain/vassalage/__tests__/shipment-fixtures';
import { travelLegDays } from '../../domain/world/travel-tempo';
import type { VillageState } from '../../domain/village';
import {
  answerAbsentLevies,
  answerLevy,
  DIALOG_CLOSED,
  LEVY_BAD_ANSWER,
  LEVY_NOT_YOUR_VILLAGE,
  levyDialogs,
  openAnnualDialogs,
  type LevyDeps,
} from '../annual-levies';
import { renounceVassalage } from '../renounce';
import { sendCorvee, sendShipment } from '../shipments';
import { ABSENT_VASSAL, dispatchCorvee, type MacroBundle } from '../../domain/vassalage';
import { InMemoryDialogs } from './in-memory-dialogs';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryHandOver } from './in-memory-hand-over';
import { InMemoryPlayerLock } from './in-memory-locks';
import { InMemoryNotices } from './in-memory-notices';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryShipments } from './in-memory-shipments';
import { InMemoryTimeOffsets } from './in-memory-time-offsets';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryVillages } from './in-memory-villages';

// Roční Odvody 1. 11. (vassalage.md – Roční dialog; plán – Úloha 4.4).

const VASSAL = 'hrac-vazal';
const LORD = 'hrac-pan';
const OTHER = 'hrac-cizi';
const NOV_1 = dayIndexOf({ year: 503, month: 11, day: 1 });
const NOV_1_NEXT = dayIndexOf({ year: 504, month: 11, day: 1 });
const NOW = new Date('2026-11-05T12:00:00Z');

/** Vesnici s jmenovanou hlavou rodu (jméno se bere ze stavu vsi). */
function named(state: VillageState, name: string): VillageState {
  state.people.push({ id: 900, name, bornDay: DAY - 15_000, dwellingId: 500, sex: 'male' });
  return state;
}

/**
 * Dny cesty vazal (0,0) → pán (3,1) přes typické mapy tempem výprav (travel.md – Pravidla 1). Sníh
 * – travel.md, Martin 7. 12. 2026: odpověď v DAY (10. 1.) – všechny mapy sněhem, 21 dní místo 16.
 */
const ARRIVE = travelLegDays({ stages: stagesOf(3) }, DAY * 1000);
/** Robotníci zpět od konce 30 dní roboty (2. 3.) – už bez sněhu (sníh – travel.md, 7. 12. 2026). */
const CORVEE_BACK = travelLegDays({ stages: stagesOf(3) });

async function world(): Promise<{
  deps: LevyDeps;
  dialogs: InMemoryDialogs;
  vassalages: InMemoryVassalages;
  notices: InMemoryNotices;
  villages: InMemoryVillages;
  shipments: InMemoryShipments;
  houses: InMemoryHouses;
  vassalageId: string;
  vassalVillage: string;
  strangerVillage: string;
  lordVillage: string;
}> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const shipments = new InMemoryShipments();
  const dialogs = new InMemoryDialogs();
  const houses = new InMemoryHouses();
  const vassalages = new InMemoryVassalages();
  const notices = new InMemoryNotices();
  const a = await settlements.seatAtOrigin({
    ownerId: VASSAL,
    landscapeSeed: 11,
    layerVersions: CURRENT_LAYER_VERSIONS,
  });
  const b = (await settlements.create({
    ownerId: LORD,
    landscapeSeed: 12,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x: 3, y: 1 },
  }))!;
  const c = (await settlements.create({
    ownerId: OTHER,
    landscapeSeed: 13,
    layerVersions: CURRENT_LAYER_VERSIONS,
    worldCell: { x: 0, y: 3 },
  }))!;
  const from = await villages.add(a.id, 'Dub', named(sender(), 'Ctibor'));
  const to = await villages.add(b.id, 'Lhota', named(receiver(), 'Bořivoj'));
  const stranger = await villages.add(c.id, 'Cizí', named(sender(), 'Cizinec'));
  const vassalHouse = await houses.create({ playerId: VASSAL, kind: 'player', createdAt: NOW });
  await houses.setLord(vassalHouse.id, { villageId: from.id, personId: 900 });
  const lordHouse = await houses.create({ playerId: LORD, kind: 'player', createdAt: NOW });
  await houses.setLord(lordHouse.id, { villageId: to.id, personId: 900 });
  const v = await vassalages.create({
    lordHouseId: lordHouse.id,
    vassalHouseId: vassalHouse.id,
    terms: { tribute: bundle({ grainKg: 150 }) },
    origin: 'negotiation',
    sinceAt: NOW,
    sinceDay: dayIndexOf({ year: 503, month: 10, day: 1 }),
  });
  const deps: LevyDeps = {
    dialogs,
    vassalages,
    houses,
    notices,
    villages,
    shipments: {
      shipments,
      villages,
      settlements,
      locks: new InMemoryPlayerLock(),
      now: () => new Date(0),
    },
    prepareVillage: () => Promise.resolve(null),
  };
  return {
    deps,
    dialogs,
    vassalages,
    notices,
    villages,
    shipments,
    houses,
    vassalageId: v.id,
    vassalVillage: from.id,
    strangerVillage: stranger.id,
    lordVillage: to.id,
  };
}

const answerOf = (
  dialogId: string,
  villageId: string,
  grainKg: number,
  message: string | null = null,
): Parameters<typeof answerLevy>[1] => ({
  playerId: VASSAL,
  dialogId,
  lines: [{ good: 'grainKg', amount: grainKg }],
  split: { [villageId]: bundle({ grainKg }) as MacroBundle },
  message,
  today: DAY,
});

describe('roční dialog Odvody', () => {
  it('otevře se 1. 11. jednou, vazal dostane upozornění; opakování nic nezdvojí', async () => {
    const w = await world();
    expect(await openAnnualDialogs(w.deps, { today: NOV_1 - 1 })).toBe(0);
    expect(await openAnnualDialogs(w.deps, { today: NOV_1 })).toBe(1);
    expect(await openAnnualDialogs(w.deps, { today: NOV_1 })).toBe(0);
    expect(await openAnnualDialogs(w.deps, { today: NOV_1 + 3 })).toBe(0);
    expect(w.dialogs.rows).toHaveLength(1);
    expect(w.dialogs.rows[0]).toMatchObject({ playerId: VASSAL, kind: 'levy', years: 1 });
    expect(w.notices.notices.filter((n) => n.kind === 'levy-pending')).toHaveLength(1);
    expect(w.vassalages.breachLog).toHaveLength(0);
  });

  it('doběhne po výpadku workeru (den po 1. 11., dialog roku chybí)', async () => {
    const w = await world();
    expect(await openAnnualDialogs(w.deps, { today: NOV_1 + 20 })).toBe(1);
    expect(w.dialogs.rows[0]!.year).toBe(503);
  });

  it('vazalství vzniklé až po 1. 11. se ptá příště', async () => {
    const w = await world();
    w.vassalages.vassalages[0]!.sinceDay = NOV_1 + 5;
    expect(await openAnnualDialogs(w.deps, { today: NOV_1 + 10 })).toBe(0);
  });

  it('žádná odpověď do dalšího 1. 11.: jeden dialog, years = 2, neplnění zapsané jednou', async () => {
    const w = await world();
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    await openAnnualDialogs(w.deps, { today: NOV_1_NEXT });
    await openAnnualDialogs(w.deps, { today: NOV_1_NEXT + 1 });
    expect(w.dialogs.rows).toHaveLength(1);
    expect(w.dialogs.rows[0]).toMatchObject({ years: 2, year: 504, status: 'open' });
    expect(w.vassalages.breachLog).toEqual([{ id: w.vassalageId, kind: 'levy', day: NOV_1_NEXT }]);
    expect(w.vassalages.vassalages[0]!.breaches).toBe(1);
    // dialog žádá dávku za oba roky
    const [view] = await levyDialogs(w.deps, { playerId: VASSAL });
    expect(view).toMatchObject({ years: 2, lordName: 'Bořivoj' });
    expect(view!.agreed.grainKg).toBe(300);
  });

  it('míň než domluveno: zásilka, kronika obou rodů, upozornění pánovi, neplnění', async () => {
    const w = await world();
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    const dialog = w.dialogs.rows[0]!;
    const result = await answerLevy(
      w.deps,
      answerOf(dialog.id, w.vassalVillage, 100, 'Špatný rok.'),
    );
    expect(result).toMatchObject({ ok: true });
    expect(w.shipments.rows).toHaveLength(1);
    expect(w.shipments.rows[0]!.toVillageId).toBe(w.lordVillage);
    expect(w.dialogs.rows[0]!.status).toBe('answered');
    expect(w.vassalages.breachLog).toEqual([{ id: w.vassalageId, kind: 'levy', day: DAY }]);

    const chronicle = w.villages.inbox.events.filter((e) => e.body.kind === 'chronicle');
    expect(chronicle.map((e) => e.villageId).sort()).toEqual(
      [w.lordVillage, w.vassalVillage].sort(),
    );
    expect(chronicle[0]!.body).toMatchObject({
      event: {
        kind: 'levy',
        vassal: 'Ctibor',
        lord: 'Bořivoj',
        parts: [{ good: 'grainKg', sent: 100, agreed: 150 }],
      },
    });

    const sent = w.notices.notices.filter((n) => n.kind === 'levy-sent');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ playerId: LORD });
    expect(sent[0]!.payload).toMatchObject({
      vassalName: 'Ctibor',
      message: 'Špatný rok.',
      arrivesDay: DAY + ARRIVE,
      parts: [{ good: 'grainKg', sent: 100, agreed: 150 }],
    });
    expect(JSON.stringify(sent[0]!.payload)).not.toContain('hrac-');
  });

  it('víc než domluveno: bez neplnění; druhá odpověď (dvojklik) nic nezdvojí', async () => {
    const w = await world();
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    const dialog = w.dialogs.rows[0]!;
    expect(await answerLevy(w.deps, answerOf(dialog.id, w.vassalVillage, 200))).toMatchObject({
      ok: true,
    });
    expect(w.vassalages.breachLog).toHaveLength(0);
    expect(await answerLevy(w.deps, answerOf(dialog.id, w.vassalVillage, 200))).toEqual({
      ok: false,
      reason: DIALOG_CLOSED,
    });
    expect(w.shipments.rows).toHaveLength(1);
    expect(w.notices.notices.filter((n) => n.kind === 'levy-sent')).toHaveLength(1);
  });

  it('robota: lidé odejdou na čas (bez zásilky), pán dostane hosty; dvojklik nic nezdvojí', async () => {
    const w = await world();
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    const dialog = w.dialogs.rows[0]!;
    const input: Parameters<typeof answerLevy>[1] = {
      playerId: VASSAL,
      dialogId: dialog.id,
      lines: [{ good: 'laborDays', amount: 30 }],
      split: { [w.vassalVillage]: bundle({ laborDays: 30 }) as MacroBundle },
      message: null,
      today: DAY,
    };
    expect(ARRIVE).toBe(21);
    expect(CORVEE_BACK).toBe(16);
    expect(await answerLevy(w.deps, input)).toMatchObject({ ok: true, arrivesDay: DAY + ARRIVE });
    expect(w.shipments.rows).toHaveLength(0);
    const home = (await w.villages.find(w.vassalVillage))!.state;
    const away = home.people.filter((p) => p.away);
    expect(away).toHaveLength(1);
    expect(away[0]!.away).toMatchObject({
      kind: 'labor',
      untilDay: DAY + ARRIVE + 30 + CORVEE_BACK,
      hostVillageId: w.lordVillage,
    });
    const arrive = w.villages.inbox.events.filter((e) => e.body.kind === 'guests-arrive');
    expect(arrive).toHaveLength(1);
    expect(arrive[0]).toMatchObject({ villageId: w.lordVillage, day: DAY + ARRIVE });
    expect(arrive[0]!.body).toMatchObject({
      fromVillageId: w.vassalVillage,
      guests: [{ kind: 'labor', untilDay: DAY + ARRIVE + 30, adult: true }],
    });
    expect(await answerLevy(w.deps, input)).toEqual({ ok: false, reason: DIALOG_CLOSED });
    const again = (await w.villages.find(w.vassalVillage))!.state;
    expect(again.people.filter((p) => p.away)).toHaveLength(1);
    expect(w.villages.inbox.events.filter((e) => e.body.kind === 'guests-arrive')).toHaveLength(1);
  });

  it('sendCorvee se stejným refId (po pádu před zápisem do schránky) lidi znovu nepošle', async () => {
    const w = await world();
    const input = {
      fromVillageId: w.vassalVillage,
      toVillageId: w.lordVillage,
      laborDays: 45,
      refId: 'levy:x:corvee',
      today: DAY,
    };
    // pád mezi uložením vsi a zápisem do schránky: lidé jsou pryč, hostitel o nich neví
    const record = (await w.villages.find(w.vassalVillage))!;
    const crashed = dispatchCorvee(record.state, DAY, {
      laborDays: 45,
      travelDays: ARRIVE,
      homeVillageId: w.vassalVillage,
      hostVillageId: w.lordVillage,
      hostName: 'Lhota',
      refId: input.refId,
    });
    if (!crashed.ok) throw new Error(crashed.reason);
    await w.villages.save(w.vassalVillage, crashed.state, record.version);
    expect(await sendCorvee(w.deps.shipments, input)).toEqual({
      ok: true,
      arrivesDay: DAY + ARRIVE,
    });
    expect(await sendCorvee(w.deps.shipments, input)).toEqual({
      ok: true,
      arrivesDay: DAY + ARRIVE,
    });
    const home = (await w.villages.find(w.vassalVillage))!.state;
    expect(home.people.filter((p) => p.away)).toHaveLength(2);
    const arrive = w.villages.inbox.events.filter((e) => e.body.kind === 'guests-arrive');
    expect(arrive).toHaveLength(1);
    expect(arrive[0]!.body.kind === 'guests-arrive' && arrive[0]!.body.guests).toHaveLength(2);
  });

  it('odvádějí jen vsi rodu vazala, ne cizí; součet musí sedět', async () => {
    const w = await world();
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    const dialog = w.dialogs.rows[0]!;
    expect(await answerLevy(w.deps, answerOf(dialog.id, w.strangerVillage, 100))).toEqual({
      ok: false,
      reason: LEVY_NOT_YOUR_VILLAGE,
    });
    const wrong = answerOf(dialog.id, w.vassalVillage, 100);
    wrong.lines = [{ good: 'grainKg', amount: 90 }];
    expect(await answerLevy(w.deps, wrong)).toEqual({ ok: false, reason: LEVY_BAD_ANSWER });
    expect(w.shipments.rows).toHaveLength(0);
    expect(w.dialogs.rows[0]!.status).toBe('open');
  });

  it('po vypovězení dialog zmizí', async () => {
    const w = await world();
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    const result = await renounceVassalage(
      {
        houses: w.houses,
        vassalages: w.vassalages,
        notices: w.notices,
        villages: w.villages,
        dialogs: w.dialogs,
      },
      { playerId: VASSAL, vassalageId: w.vassalageId, message: null, now: NOW, today: NOV_1 },
    );
    expect(result).toEqual({ ok: true });
    expect(await w.dialogs.listOpen(VASSAL)).toHaveLength(0);
    expect(w.dialogs.rows[0]!.status).toBe('dropped');
    // a znovu se neotevře
    expect(await openAnnualDialogs(w.deps, { today: NOV_1 + 1 })).toBe(0);
  });

  it('levyDialogs předvyplní rozdělení po vsích rodu', async () => {
    const w = await world();
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    const [view] = await levyDialogs(w.deps, { playerId: VASSAL });
    expect(view!.villages).toHaveLength(1);
    expect(view!.villages[0]).toMatchObject({ villageId: w.vassalVillage, name: 'Dub' });
    expect(view!.villages[0]!.suggested.grainKg).toBe(150);
  });
});

/** Ves vazala s mincemi na trhu s hladinou 30 – obilí za ⅓ mince (vassalage.md – Napřed mince). */
function withCoins(w: Awaited<ReturnType<typeof world>>, coins: number, level = 30): void {
  const state = w.villages.records.get(w.vassalVillage)!.state;
  state.coins = coins;
  state.market = { prices: {}, level, visitors: [], nextOrder: 0, arrivals: [] };
}

describe('odpověď z víc vsí (CR 15. 12. 2026 – r2-people-files 2)', () => {
  /** Druhá ves vazala ve stejném sídle. */
  async function secondVillage(w: Awaited<ReturnType<typeof world>>): Promise<string> {
    const seat = (await (w.deps.shipments.settlements as InMemorySettlements).create({
      ownerId: VASSAL,
      landscapeSeed: 14,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: { x: 1, y: 0 },
    }))!;
    return (await w.villages.add(seat.id, 'Buk', sender())).id;
  }

  const split = (
    dialogId: string,
    parts: Record<string, number>,
  ): Parameters<typeof answerLevy>[1] => {
    const total = Object.values(parts).reduce((a, b) => a + b, 0);
    return {
      playerId: VASSAL,
      dialogId,
      lines: [{ good: 'grainKg', amount: total }],
      split: Object.fromEntries(
        Object.entries(parts).map(([id, grainKg]) => [id, bundle({ grainKg }) as MacroBundle]),
      ),
      message: null,
      today: DAY,
    };
  };

  it('nemá-li druhá ves dost, neodejde nic ani z první', async () => {
    const w = await world();
    const second = await secondVillage(w);
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    const dialog = w.dialogs.rows[0]!;
    const result = await answerLevy(
      w.deps,
      split(dialog.id, { [w.vassalVillage]: 100, [second]: 900_000 }),
    );
    expect(result.ok).toBe(false);
    expect(w.shipments.rows).toHaveLength(0);
    expect(w.dialogs.rows[0]!.status).toBe('open');
  });

  it('po přerušeném odeslání se zapíše, co opravdu odešlo, a nic se nepošle dvakrát', async () => {
    const w = await world();
    const second = await secondVillage(w);
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    const dialog = w.dialogs.rows[0]!;
    // dřívější odpověď stihla poslat 100 kg z první vsi, pak spadla
    const early = await sendShipment(w.deps.shipments, {
      fromVillageId: w.vassalVillage,
      toVillageId: w.lordVillage,
      bundle: bundle({ grainKg: 100 }) as MacroBundle,
      purpose: 'levy',
      refId: `levy:${dialog.id}:${w.vassalVillage}`,
      today: DAY,
    });
    expect(early.ok).toBe(true);
    // hráč odpoví znovu jinak – z první vsi 150, z druhé nic
    const result = await answerLevy(w.deps, split(dialog.id, { [w.vassalVillage]: 150 }));
    expect(result).toMatchObject({
      ok: true,
      parts: [{ good: 'grainKg', sent: 100, agreed: 150 }],
      short: true,
    });
    expect(w.shipments.rows).toHaveLength(1);
    expect(w.vassalages.breachLog).toEqual([{ id: w.vassalageId, kind: 'levy', day: DAY }]);
    void second;
  });
});

describe('napřed mince (vassalage.md – Makrokomodity, Napřed mince)', () => {
  it('dávka 150 kg obilí, ves 40 mincí: předvyplní 40 mincí a 30 kg; odeslání je splněné', async () => {
    const w = await world();
    withCoins(w, 40);
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    const [view] = await levyDialogs(w.deps, { playerId: VASSAL, today: DAY });
    const suggested = view!.villages[0]!.suggested;
    expect(suggested).toMatchObject({ coins: 40, grainKg: 30 });
    expect(view!.villages[0]!.coinPrices?.grainKg).toBeCloseTo(1 / 3);

    const result = await answerLevy(w.deps, {
      playerId: VASSAL,
      dialogId: view!.dialogId,
      lines: [
        { good: 'grainKg', amount: 30 },
        { good: 'coins', amount: 40 },
      ],
      split: { [w.vassalVillage]: suggested },
      message: null,
      today: DAY,
    });
    expect(result).toMatchObject({ ok: true, short: false });
    expect(w.vassalages.breachLog).toEqual([]);
    const chronicle = w.villages.inbox.events.find((e) => e.body.kind === 'chronicle')!;
    expect(chronicle.body).toMatchObject({
      event: {
        kind: 'levy',
        parts: [
          { good: 'grainKg', sent: 30, agreed: 150, coins: 40, byCoins: 120 },
          { good: 'coins', sent: 40, agreed: 0 },
        ],
      },
    });
  });

  it('vazal smí rozdělení změnit: víc obilí a míň mincí je také splněné, míň obojího neplnění', async () => {
    const w = await world();
    withCoins(w, 40);
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    const dialog = w.dialogs.rows[0]!;
    const split = (grainKg: number, coins: number) => ({
      playerId: VASSAL,
      dialogId: dialog.id,
      lines: [
        { good: 'grainKg' as const, amount: grainKg },
        { good: 'coins' as const, amount: coins },
      ],
      split: { [w.vassalVillage]: bundle({ grainKg, coins }) },
      message: null,
      today: DAY,
    });
    expect(await answerLevy(w.deps, split(90, 20))).toMatchObject({ ok: true, short: false });
    expect(w.vassalages.breachLog).toEqual([]);

    const w2 = await world();
    withCoins(w2, 40);
    await openAnnualDialogs(w2.deps, { today: NOV_1 });
    const short = { ...split(20, 30), dialogId: w2.dialogs.rows[0]!.id };
    short.split = { [w2.vassalVillage]: bundle({ grainKg: 20, coins: 30 }) };
    expect(await answerLevy(w2.deps, short)).toMatchObject({ ok: true, short: true });
    expect(w2.vassalages.breachLog).toHaveLength(1);
  });
});

describe('správce za nepřítomného vazala (absence.md)', () => {
  const due = NOV_1 + ABSENT_VASSAL.levyAnswerDays;

  it('do konce roku bez odpovědi: správce odvede domluvené, pán i vazal to vidí; dialog nenaroste', async () => {
    const w = await world();
    // klády ves postrádat může (obilí ne – pojistka jídla na 2 roky)
    w.vassalages.vassalages[0]!.terms = { tribute: bundle({ logs: 10 }) };
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    const [view] = await levyDialogs(w.deps, { playerId: VASSAL });
    expect(view!.stewardDay).toBe(due);
    expect(await answerAbsentLevies(w.deps, { today: due - 1 })).toBe(0);
    expect(await answerAbsentLevies(w.deps, { today: due })).toBe(1);
    expect(await answerAbsentLevies(w.deps, { today: due + 1 })).toBe(0);
    expect(w.dialogs.rows[0]!.status).toBe('answered');
    expect(w.shipments.rows).toHaveLength(1);
    expect(w.shipments.rows[0]).toMatchObject({ toVillageId: w.lordVillage });
    expect(w.vassalages.breachLog).toEqual([]);
    expect(w.notices.notices.find((n) => n.kind === 'levy-steward')).toMatchObject({
      playerId: VASSAL,
      payload: {
        lordName: 'Bořivoj',
        kind: 'levy',
        parts: [{ good: 'logs', sent: 10, agreed: 10 }],
      },
    });
    expect(w.notices.notices.find((n) => n.kind === 'levy-sent')).toMatchObject({
      playerId: LORD,
      payload: { steward: true },
    });
    // další 1. 11. vznikne nový dialog za jeden rok, bez zmeškaného roku
    expect(await openAnnualDialogs(w.deps, { today: NOV_1_NEXT })).toBe(1);
    expect(w.dialogs.rows[1]).toMatchObject({ year: 504, years: 1, status: 'open' });
    expect(w.vassalages.breachLog).toEqual([]);
  });

  it('správce odvede napřed mincemi: 10 klád za 1 minci, bez neplnění', async () => {
    const w = await world();
    w.vassalages.vassalages[0]!.terms = { tribute: bundle({ logs: 10 }) };
    // výchozí ceny: kláda 8 ÷ 90 mince, 10 klád = 0,89 → 1 mince
    withCoins(w, 100, 1);
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    expect(await answerAbsentLevies(w.deps, { today: due })).toBe(1);
    expect(w.vassalages.breachLog).toEqual([]);
    expect(w.notices.notices.find((n) => n.kind === 'levy-steward')!.payload).toMatchObject({
      short: false,
      parts: [
        { good: 'logs', sent: 0, agreed: 10, coins: 1, byCoins: 10 },
        { good: 'coins', sent: 1, agreed: 0 },
      ],
    });
  });

  it('nemá-li na to ves, odvede, co může – míň než domluveno je neplnění', async () => {
    const w = await world();
    w.vassalages.vassalages[0]!.terms = { tribute: bundle({ grainKg: 1_000, logs: 1_000 }) };
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    expect(await answerAbsentLevies(w.deps, { today: due })).toBe(1);
    const sent = w.notices.notices.find((n) => n.kind === 'levy-steward')!.payload;
    const parts = sent.parts as { good: string; sent: number; agreed: number }[];
    // obilí ves nepostrádá (pojistka jídla), klád pošle, kolik může – nic nad přebytek
    expect(parts.find((p) => p.good === 'grainKg')).toMatchObject({ sent: 0, agreed: 1_000 });
    const logs = parts.find((p) => p.good === 'logs')!;
    expect(logs.sent).toBeGreaterThan(0);
    expect(logs.sent).toBeLessThan(1_000);
    expect(w.shipments.rows).toHaveLength(1);
    expect(w.vassalages.breachLog).toEqual([{ id: w.vassalageId, kind: 'levy', day: due }]);
  });

  it('ves vazala (i uspaná – worker.md, Uspání nečinných) se dopočte dřív, než správce odvede', async () => {
    const w = await world();
    w.vassalages.vassalages[0]!.terms = { tribute: bundle({ logs: 10 }) };
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    const prepared: [string, number, number][] = [];
    w.deps.prepareVillage = (villageId, today) => {
      prepared.push([villageId, today, w.shipments.rows.length]);
      return Promise.resolve(null);
    };
    expect(await answerAbsentLevies(w.deps, { today: due })).toBe(1);
    // do dneška lhůty, dřív než zásilka odešla (výhled i odeslání čtou dopočtený stav)
    expect(prepared[0]).toEqual([w.vassalVillage, due, 0]);
    expect(prepared.every(([id, day]) => id === w.vassalVillage && day === due)).toBe(true);
    expect(w.shipments.rows).toHaveLength(1);
  });

  it('odpověď hráče do lhůty má přednost', async () => {
    const w = await world();
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    await answerLevy(w.deps, answerOf(w.dialogs.rows[0]!.id, w.vassalVillage, 100));
    expect(await answerAbsentLevies(w.deps, { today: due })).toBe(0);
    expect(w.shipments.rows).toHaveLength(1);
    expect(w.notices.notices.filter((n) => n.kind === 'levy-steward')).toHaveLength(0);
  });

  it('chyba, která se sama nespraví (cílová ves zanikla): uzavře se jako neplnění, druhé kolo nic', async () => {
    const w = await world();
    w.vassalages.vassalages[0]!.terms = {
      tribute: bundle({ logs: 10 }),
      targetVillageId: 'zanikla-ves',
    };
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    expect(await answerAbsentLevies(w.deps, { today: due })).toBe(1);
    expect(w.dialogs.rows[0]!.status).toBe('answered');
    expect(w.shipments.rows).toHaveLength(0);
    expect(w.vassalages.breachLog).toEqual([{ id: w.vassalageId, kind: 'levy', day: due }]);
    expect(w.notices.notices.find((n) => n.kind === 'levy-steward')!.payload).toMatchObject({
      parts: [{ good: 'logs', sent: 0, agreed: 10 }],
    });
    expect(await answerAbsentLevies(w.deps, { today: due + 1 })).toBe(0);
    expect(w.vassalages.breachLog).toHaveLength(1);
  });
});

describe('správce po kouscích (CR 15. 12. 2026 – r2-inbox-events 5)', () => {
  const due = NOV_1 + ABSENT_VASSAL.levyAnswerDays;
  const SECOND = 'hrac-vazal-2';

  /** Druhý vazal téhož pána se svou vsí. */
  async function secondVassal(w: Awaited<ReturnType<typeof world>>): Promise<void> {
    const seat = (await (w.deps.shipments.settlements as InMemorySettlements).create({
      ownerId: SECOND,
      landscapeSeed: 15,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: { x: 1, y: 2 },
    }))!;
    const village = await w.villages.add(seat.id, 'Jilm', named(sender(), 'Dobroslav'));
    const house = await w.houses.create({ playerId: SECOND, kind: 'player', createdAt: NOW });
    await w.houses.setLord(house.id, { villageId: village.id, personId: 900 });
    const lord = (await w.houses.activeOf(LORD))!;
    await w.vassalages.create({
      lordHouseId: lord.id,
      vassalHouseId: house.id,
      terms: { tribute: bundle({ logs: 10 }) },
      origin: 'negotiation',
      sinceAt: NOW,
      sinceDay: dayIndexOf({ year: 503, month: 10, day: 1 }),
    });
  }

  it('jedno volání obslouží nejvýš `limit` vazalů, zbytek další – výsledek stejný', async () => {
    const w = await world();
    w.vassalages.vassalages[0]!.terms = { tribute: bundle({ logs: 10 }) };
    await secondVassal(w);
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    expect(w.dialogs.rows).toHaveLength(2);
    const prepared: string[] = [];
    w.deps.prepareVillage = (id) => {
      prepared.push(id);
      return Promise.resolve(null);
    };
    expect(await answerAbsentLevies(w.deps, { today: due, limit: 1 })).toBe(1);
    // dopočet jen vsí obslouženého vazala
    expect(new Set(prepared).size).toBe(1);
    expect(await answerAbsentLevies(w.deps, { today: due, limit: 1 })).toBe(1);
    expect(await answerAbsentLevies(w.deps, { today: due, limit: 1 })).toBe(0);
    expect(w.dialogs.rows.map((d) => d.status)).toEqual(['answered', 'answered']);
    expect(w.shipments.rows).toHaveLength(2);
    expect(w.notices.notices.filter((n) => n.kind === 'levy-steward')).toHaveLength(2);
  });

  it('vazal, jehož vsi nejdou dopočítat, mez nevyčerpá – ostatní přijdou na řadu', async () => {
    const w = await world();
    w.vassalages.vassalages[0]!.terms = { tribute: bundle({ logs: 10 }) };
    await secondVassal(w);
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    w.deps.prepareVillage = (id) =>
      id === w.vassalVillage ? Promise.reject(new Error('vadná ves')) : Promise.resolve(null);
    await expect(answerAbsentLevies(w.deps, { today: due, limit: 1 })).rejects.toThrow('vadná ves');
    expect(w.dialogs.rows.map((d) => d.status)).toEqual(['open', 'answered']);
  });

  it('po výpadku přes rok: dialog, na který správce ještě nedošel, nenaroste ani není neplnění', async () => {
    const w = await world();
    w.vassalages.vassalages[0]!.terms = { tribute: bundle({ logs: 10 }) };
    await secondVassal(w);
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    const later = NOV_1 + 365;
    expect(await answerAbsentLevies(w.deps, { today: later, limit: 1 })).toBe(1);
    await openAnnualDialogs(w.deps, { today: later, stewards: true });
    expect(w.vassalages.breachLog).toEqual([]);
    expect(w.dialogs.rows[1]).toMatchObject({ status: 'open', years: 1 });
  });
});

describe('pán se stěhuje (CR 15. 12. 2026 – r2-inbox-events 2)', () => {
  const due = NOV_1 + ABSENT_VASSAL.levyAnswerDays;

  it('správce počká, až pánova ves dorazí – nic neodejde do vsi na cestě, bez neplnění', async () => {
    const w = await world();
    w.vassalages.vassalages[0]!.terms = { tribute: bundle({ logs: 10 }) };
    await openAnnualDialogs(w.deps, { today: NOV_1 });
    const lord = (await w.villages.find(w.lordVillage))!;
    const journey = { direction: 'N' as const, departedDay: due - 3, arrivalDay: due + 5 };
    await w.villages.save(w.lordVillage, { ...lord.state, journey }, lord.version);
    expect(await answerAbsentLevies(w.deps, { today: due })).toBe(0);
    expect(w.dialogs.rows[0]!.status).toBe('open');
    expect(w.shipments.rows).toHaveLength(0);
    expect(w.vassalages.breachLog).toEqual([]);
    // dorazila – správce odvede
    const moved = (await w.villages.find(w.lordVillage))!;
    const settled = { ...moved.state };
    delete settled.journey;
    await w.villages.save(w.lordVillage, settled, moved.version);
    expect(await answerAbsentLevies(w.deps, { today: due + 6 })).toBe(1);
    expect(w.shipments.rows).toHaveLength(1);
  });
});

describe('posun času hráče (accounts.md – Posun času v úlohách světa)', () => {
  const ahead = (w: Awaited<ReturnType<typeof world>>, days: number): LevyDeps => {
    const offsets = new InMemoryTimeOffsets();
    offsets.offsets.set(VASSAL, days);
    return { ...w.deps, offsets };
  };

  it('dialog Odvody se otevře 1. 11. dne vazala, upozornění nese jeho den', async () => {
    const w = await world();
    const deps = ahead(w, 3);
    expect(await openAnnualDialogs(deps, { today: NOV_1 - 4 })).toBe(0);
    expect(await openAnnualDialogs(deps, { today: NOV_1 - 3 })).toBe(1);
    expect(w.dialogs.rows[0]).toMatchObject({ playerId: VASSAL, kind: 'levy', year: 503 });
    expect(w.notices.notices.find((n) => n.kind === 'levy-pending')?.gameDay).toBe(NOV_1);
    // bez posunu týž den světa nic
    const plain = await world();
    expect(await openAnnualDialogs(plain.deps, { today: NOV_1 - 3 })).toBe(0);
  });

  it('vazalství vzniklé po 1. 11. dne vazala se ptá příště', async () => {
    const w = await world();
    w.vassalages.vassalages[0]!.sinceDay = NOV_1 + 1;
    expect(await openAnnualDialogs(ahead(w, 3), { today: NOV_1 - 1 })).toBe(0);
  });

  it('správce odvede po lhůtě ve dni vazala – dopočet vsí, odpověď i upozornění v jeho dni', async () => {
    const w = await world();
    w.vassalages.vassalages[0]!.terms = { tribute: bundle({ logs: 10 }) };
    const deps = ahead(w, 3);
    const prepared: number[] = [];
    deps.prepareVillage = (_villageId, today) => {
      prepared.push(today);
      return Promise.resolve(null);
    };
    await openAnnualDialogs(deps, { today: NOV_1 - 3 });
    const due = NOV_1 + ABSENT_VASSAL.levyAnswerDays;
    expect(await answerAbsentLevies(deps, { today: due - 4 })).toBe(0);
    expect(await answerAbsentLevies(deps, { today: due - 3 })).toBe(1);
    expect(prepared.length).toBeGreaterThan(0);
    expect(prepared.every((day) => day === due)).toBe(true);
    expect(w.notices.notices.find((n) => n.kind === 'levy-steward')?.gameDay).toBe(due);
    expect(w.shipments.rows[0]).toMatchObject({ sentDay: due });
  });
});

describe('rod pod NPC jako vazal (plán 2026-12-12-restart-npc – Úloha 2)', () => {
  it('Odvody se otevřou NPC účtu a po lhůtě je odvede správce jako za hráče, který nehraje', async () => {
    const w = await world();
    w.vassalages.vassalages[0]!.terms = { tribute: bundle({ logs: 10 }) };
    const vassal = (await w.houses.activeOf(VASSAL))!;
    const handed = await new InMemoryHandOver({
      houses: w.houses,
      settlements: w.deps.shipments.settlements as InMemorySettlements,
      dialogs: w.dialogs,
    }).handOverToNpc({ houseId: vassal.id, fromPlayerId: VASSAL, now: new Date(0) });
    expect(await openAnnualDialogs(w.deps, { today: NOV_1 })).toBe(1);
    expect(w.dialogs.rows[0]).toMatchObject({ playerId: handed!.npcPlayerId, kind: 'levy' });
    const due = NOV_1 + ABSENT_VASSAL.levyAnswerDays;
    expect(await answerAbsentLevies(w.deps, { today: due })).toBe(1);
    expect(w.dialogs.rows[0]!.status).toBe('answered');
    expect(w.shipments.rows[0]).toMatchObject({ toVillageId: w.lordVillage });
  });
});

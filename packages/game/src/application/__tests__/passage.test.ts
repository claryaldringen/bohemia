import { describe, expect, it } from 'vitest';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { DAY, sender } from '../../domain/vassalage/__tests__/shipment-fixtures';
import { msOfTick, newJourney, type JourneyState } from '../../domain/war';
import { LAUNCH, world as warWorld } from '../../domain/war/__tests__/war-fixtures';
import { startWarByAttack } from '../declare-war';
import type { JourneyRepository } from '../journeys';
import { NEWCOMER_REASONS } from '../newcomers';
import {
  announcePassage,
  answerPassage,
  journeysBindingPassages,
  PASSAGE_REASONS,
  type PassageDeps,
} from '../passage';
import { villageWatchers } from '../step-shared';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemoryNotices } from './in-memory-notices';
import { InMemoryPassages } from './in-memory-passages';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryDisputes } from './in-memory-disputes';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryVillages } from './in-memory-villages';
import { InMemoryWars } from './in-memory-wars';

// Ohlášený průchod (war.md – Pohyb: Průchod územím neutrálního rodu; plán – Úloha 6.13).

const ARMY = 'hrac-borivoj';
const NEUTRAL = 'hrac-ctibor';
const NOW = new Date('2026-11-05T12:00:00Z');
/** Rody starší než ochrana nováčka (7 dní). */
const OLD = new Date('2026-10-01T12:00:00Z');

async function world(): Promise<{
  deps: PassageDeps;
  passages: InMemoryPassages;
  notices: InMemoryNotices;
  villages: InMemoryVillages;
  wars: InMemoryWars;
  houses: InMemoryHouses;
  /** Výpravy obalené `journeysBindingPassages` (jako v composition root). */
  journeys: JourneyRepository;
  watchers: ReturnType<typeof villageWatchers>;
  home: string;
  armyHouse: string;
  neutralHouse: string;
  onRoute: string;
  offRoute: string;
}> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const houses = new InMemoryHouses();
  const notices = new InMemoryNotices();
  const passages = new InMemoryPassages();
  const wars = new InMemoryWars();
  const vassalages = new InMemoryVassalages();
  const journeys = journeysBindingPassages(new InMemoryJourneys(), passages);
  const village = async (ownerId: string, x: number, name: string): Promise<string> => {
    const s = (await settlements.create({
      ownerId,
      landscapeSeed: x + 1,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: { x, y: 0 },
    }))!;
    const state = sender();
    state.people.push({ id: 900, name, bornDay: DAY - 15_000, dwellingId: 500, sex: 'male' });
    return (await villages.add(s.id, name, state)).id;
  };
  const home = await village(ARMY, 0, 'Bořivoj');
  const onRoute = await village(NEUTRAL, 1, 'Ctibor');
  const offRoute = await village(NEUTRAL, 5, 'Kněžice');
  const army = await houses.create({ playerId: ARMY, kind: 'player', createdAt: OLD });
  await houses.setLord(army.id, { villageId: home, personId: 900 });
  const neutral = await houses.create({ playerId: NEUTRAL, kind: 'player', createdAt: OLD });
  await houses.setLord(neutral.id, { villageId: onRoute, personId: 900 });
  return {
    deps: { passages, journeys, houses, wars, notices, villages, now: () => NOW },
    passages,
    notices,
    villages,
    wars,
    houses,
    journeys,
    watchers: villageWatchers({ villages, settlements, houses, vassalages }),
    home,
    armyHouse: army.id,
    neutralHouse: neutral.id,
    onRoute,
    offRoute,
  };
}

const announce = (w: Awaited<ReturnType<typeof world>>): ReturnType<typeof announcePassage> =>
  announcePassage(w.deps, {
    playerId: ARMY,
    house: w.neutralHouse,
    cells: [{ x: 1, y: 0 }],
    eta: DAY + 10,
    message: 'Jdeme jen kolem.',
    today: DAY,
  });

/** Vyslání výpravy rodu Bořivoje (`create` přes obalené úložiště – jako expedice, lov, posel…). */
async function sendJourney(w: Awaited<ReturnType<typeof world>>, id: string): Promise<void> {
  const state: JourneyState = newJourney(
    {
      id,
      seed: 1,
      playerId: ARMY,
      houseId: w.armyHouse,
      home: { villageId: w.home, name: 'Bořivoj', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } },
      recruits: [],
      startMs: msOfTick(LAUNCH, warWorld),
    },
    warWorld,
  );
  await w.journeys.create(state, NOW);
}

describe('ohlášený průchod', () => {
  it('odříznutý rod (newcomers.md) průchod neohlásí ani nedostane – ani po týdnu ochrany', async () => {
    const w = await world();
    const [army, neutral] = [await w.houses.byId(w.armyHouse), await w.houses.byId(w.neutralHouse)];
    neutral!.placedAt = null;
    expect(await announce(w)).toEqual({ ok: false, reason: NEWCOMER_REASONS.isolatedTarget });
    neutral!.placedAt = OLD;
    army!.placedAt = null;
    expect(await announce(w)).toEqual({ ok: false, reason: NEWCOMER_REASONS.notPlaced });
    expect(w.notices.notices).toHaveLength(0);
  });

  it('ohlášení: upozornění a kronika obou rodů; vlastnímu rodu ani bez map ohlásit nejde', async () => {
    const w = await world();
    const done = await announce(w);
    expect(done.ok).toBe(true);
    expect(w.notices.notices.map((n) => n.kind)).toEqual(['passage-announced']);
    const chronicle = w.villages.inbox.events.filter((e) => e.body.kind === 'chronicle');
    expect(chronicle).toHaveLength(2);
    const own = await announcePassage(w.deps, {
      playerId: ARMY,
      house: w.armyHouse,
      cells: [{ x: 1, y: 0 }],
      eta: DAY,
      message: '',
      today: DAY,
    });
    expect(own).toEqual({ ok: false, reason: PASSAGE_REASONS.own });
    const empty = await announcePassage(w.deps, {
      playerId: ARMY,
      house: w.neutralHouse,
      cells: [],
      eta: DAY,
      message: '',
      today: DAY,
    });
    expect(empty).toEqual({ ok: false, reason: PASSAGE_REASONS.noCells });
  });

  it('ohlášení skupinu pro ves na ohlášené mapě neškodnou nedělá – útok po ohlášení hra nezakazuje', async () => {
    const w = await world();
    await announce(w);
    await sendJourney(w, 'j1');
    expect(w.passages.rows[0]?.journeyId).toBe('j1');
    // nájezd na ves s `harmless` by se obrátil (`raidTick`); vsi v míru skupinu nehlásí i bez
    // ohlášení (`threatContext` – groups.md, bod 9)
    expect(await w.watchers.harmless(ARMY, NEUTRAL, w.onRoute)).toBe(false);
    expect(await w.watchers.harmless(ARMY, ARMY, w.home)).toBe(true);
  });

  it('„Nevěřit“ – ves se zachová podle postoje; odpovědět jde jen jednou a jen oslovený rod', async () => {
    const w = await world();
    const done = await announce(w);
    const passageId = done.ok ? done.passage.id : '';
    const stranger = await answerPassage(w.deps, {
      playerId: ARMY,
      passageId,
      trust: false,
      message: '',
      today: DAY,
    });
    expect(stranger).toEqual({ ok: false, reason: PASSAGE_REASONS.notYours });
    const answered = await answerPassage(w.deps, {
      playerId: NEUTRAL,
      passageId,
      trust: false,
      message: 'Nevěřím.',
      today: DAY,
    });
    expect(answered.ok).toBe(true);
    expect(w.passages.rows[0]?.trust).toBe(false);
    const again = await answerPassage(w.deps, {
      playerId: NEUTRAL,
      passageId,
      trust: true,
      message: '',
      today: DAY,
    });
    expect(again).toEqual({ ok: false, reason: PASSAGE_REASONS.answered });
    expect(w.notices.notices.at(-1)).toMatchObject({
      playerId: ARMY,
      kind: 'passage-answered',
      payload: { trust: false, message: 'Nevěřím.' },
    });
    // odpověď je zpráva do kroniky obou rodů (absence.md), jednou
    const chronicle = w.villages.inbox.events.filter(
      (e) => e.body.kind === 'chronicle' && e.body.event.kind === 'passage-answered',
    );
    expect(chronicle).toHaveLength(2);
    expect(chronicle[0]!.body).toMatchObject({ event: { trust: false } });
  });

  it('útok po ohlášení = přepadení a ohlášení přestane platit dřív než výprava skončí', async () => {
    const w = await world();
    await announce(w);
    await sendJourney(w, 'j1');
    const warDeps = {
      ...w.deps,
      wars: w.wars,
      notices: w.notices,
      disputes: new InMemoryDisputes(),
      vassalages: new InMemoryVassalages(),
    };
    const war = await startWarByAttack(warDeps, {
      attackerId: w.armyHouse,
      defenderId: w.neutralHouse,
      now: NOW,
      today: DAY,
    });
    expect(war.ok).toBe(true);
    expect((await w.wars.activeOf(w.armyHouse))[0]?.how).toBe('ambush');
    expect(w.passages.rows[0]).toMatchObject({ journeyId: 'j1', voidedAt: NOW });
    expect(await w.journeys.activeOfPlayer(ARMY)).toEqual(['j1']);
    // ve válce průchod ohlásit nejde
    expect(await announce(w)).toEqual({ ok: false, reason: PASSAGE_REASONS.atWar });
  });

  it('ohlášení čeká na výpravu rodu a naváže se na první novou – i na lov nebo posla', async () => {
    const w = await world();
    const done = await announce(w);
    expect(done.ok && done.passage.journeyId).toBeNull();
    // výprava jiného rodu ohlášení nepřevezme
    expect(await w.passages.bindToJourney(w.neutralHouse, 'cizi')).toBe(0);
    await sendJourney(w, 'j1');
    expect(w.passages.rows[0]?.journeyId).toBe('j1');
    // ohlášení jiné výpravy se nepřenáší
    expect(await w.passages.bindToJourney(w.armyHouse, 'j2')).toBe(0);
  });

  it('ohlášení při běžící výpravě platí pro ni – nové skupiny jdou do ní', async () => {
    const w = await world();
    await sendJourney(w, 'j1');
    const done = await announce(w);
    expect(done.ok && done.passage.journeyId).toBe('j1');
    expect(w.passages.rows[0]?.journeyId).toBe('j1');
  });

  it('výprava skončila – ohlášení přestalo platit, další se naváže na další výpravu', async () => {
    const w = await world();
    await sendJourney(w, 'j1');
    await announce(w);
    expect(await w.passages.voidOfJourney('j1', NOW)).toBe(1);
    await w.journeys.end('j1');
    expect(await w.passages.openTo(w.neutralHouse)).toEqual([]);
    // na další průchod se musí ohlásit znovu – bez běžící výpravy čeká
    const again = await announce(w);
    expect(again.ok && again.passage.journeyId).toBeNull();
    await sendJourney(w, 'j2');
    expect(w.passages.rows.map((p) => [p.journeyId, p.voidedAt])).toEqual([
      ['j1', NOW],
      ['j2', null],
    ]);
  });
});

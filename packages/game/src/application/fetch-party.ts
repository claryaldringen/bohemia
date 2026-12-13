import { realTimeOfMilliDay } from '../domain/calendar';
import { marketCrew, tradeCarts } from '../domain/village';
import type { CraftRaw, TradeGoods } from '../domain/village/types';
import { sendAway } from '../domain/vassalage';
import {
  INTENT_LEAD_TICKS,
  tickOfMs,
  upgradeJourney,
  type CampaignVillage,
  type JourneyCartLoad,
  type JourneyRecruit,
} from '../domain/war';
import { RAW_UNIT_KG } from '../domain/war/journey-trade-load';
import { takeTravelCarts } from '../domain/war/journey-carts';
import { newFetchJourney, pickFetchCrew } from '../domain/war/journey-fetch';
import { takeTravelFood } from '../domain/war/journey-food';
import { cleanTake } from './building-take';
import { journeyHome, release } from './expedition';
import { marketOverview, type MarketDeps } from './market';
import type { MessengerDeps } from './messengers';
import { editVillage } from './player-villages';
import { isIsolated } from './settlements';
import type { WarRepository } from './wars';

// Výprava pro věci z vlastní vsi (plán Dobývání budov – Úloha 8; building-capture.md – Vybavení
// budovy, cesta 2; Rozhodnutí plánu 11): hráč z vlastní vsi vyšle lidi a vozy do blízké vsi ve válce
// s rodem pro vybavení jejích budov – co vzít, vybere doma předem. Výprava je skupina na mapě (jako
// posel – `JourneyParty.fetch`), dojde k dvorci, naloží (`fetchTick`) a vrátí se. Lidé a vozy jsou
// pryč s výpravou vsi (`away` `journey`, `Cart.journeyId`) jako při výpravě na trh.

/** Suroviny objednávky pro posádku: kg bez klád, klády kusově. */
function rawLoad(raw: CraftRaw | undefined): { kg: number; logs: number } {
  let kg = 0;
  for (const key of Object.keys(RAW_UNIT_KG) as (keyof CraftRaw)[]) {
    if (key !== 'timber') kg += (raw?.[key] ?? 0) * RAW_UNIT_KG[key];
  }
  return { kg, logs: raw?.timber ?? 0 };
}

/** Co potřebuje odeslání: přehled trhu (cíl, válka s vsí), výpravy a registr válek. */
export type FetchDeps = MarketDeps & MessengerDeps & { wars: Pick<WarRepository, 'activeBetween'> };

/**
 * `sent` – výprava vyrazila; `nobody` – ves nemá dost volných lidí; `not-at-war` – rod cíle není ve
 * válce s rodem hráče; `bad` – objednávka není z `TRADE_GOODS` a surovin dílen; `unreachable` – cíl
 * není v přehledu trhu (nebo je zablokovaný, nebo vlastní), sídlo bez místa na mapě světa či souběh
 * výpravy.
 */
export type FetchSent = 'sent' | 'nobody' | 'not-at-war' | 'bad' | 'unreachable';

/**
 * Ze vsi `villageId` hráče do vsi `targetId` z přehledu trhu ve válce s rodem: posádka
 * `marketCrew({}, wants, vozy doma)` – lidé v pořadí `pickMessenger` (`pickFetchCrew`), vozy se
 * spřežením napřed; vyrazí ráno dne po posledním spočteném dni vsi od dvorce vsi k dvorci cíle.
 * Běžící výprava vsi – záměr `fetch` (nejdřív za jejím bodem), jinak nová výprava. Lidé a vozy jsou
 * pryč s výpravou, domů s jejím `away-ends`; nevyjde-li zápis, jsou doma hned.
 */
export async function sendFetchParty(
  deps: FetchDeps,
  input: {
    playerId: string;
    villageId: string;
    targetId: string;
    wants: TradeGoods;
    raw?: CraftRaw;
  },
): Promise<FetchSent> {
  const order = cleanTake({ wants: input.wants, ...(input.raw ? { raw: input.raw } : {}) });
  if (order === null) return 'bad';
  const target = (await marketOverview(deps, input))?.find((v) => v.villageId === input.targetId);
  if (!target || target.own || target.blocked !== null) return 'unreachable';
  const sender = await deps.villages.find(input.villageId);
  const host = await deps.villages.find(input.targetId);
  const from = sender ? await deps.settlements.find(sender.settlementId) : null;
  const at = host ? await deps.settlements.find(host.settlementId) : null;
  if (!sender || !host || !from || !at || isIsolated(from) || isIsolated(at)) return 'unreachable';
  if (!from.worldCell || !at.worldCell || from.ownerId !== input.playerId) return 'unreachable';
  const mine = await deps.houses.activeOf(input.playerId);
  const theirs = await deps.houses.activeOf(at.ownerId);
  if (!mine || !theirs || mine.id === theirs.id) return 'unreachable';
  if ((await deps.wars.activeBetween(mine.id, theirs.id)) === null) return 'not-at-war';

  const playerId = input.playerId;
  const runningId = await deps.journeys.activeIn(playerId, sender.id);
  const point = runningId === null ? null : await deps.journeys.checkpoint(runningId);
  const running = point ? upgradeJourney(point.state) : null;
  const houseId = running?.houseId ?? mine.id;
  const fromCell = { x: from.worldCell.x, y: from.worldCell.y };
  const toCell = { x: at.worldCell.x, y: at.worldCell.y };
  const own: CampaignVillage = {
    villageId: sender.id,
    name: sender.name,
    cell: fromCell,
    pos: journeyHome(sender.state, fromCell, (await deps.cells.mapOf(fromCell)).landscape),
  };
  const home = running?.home ?? own;
  const to: CampaignVillage = {
    villageId: host.id,
    name: host.name,
    cell: toCell,
    pos: journeyHome(host.state, toCell, (await deps.cells.mapOf(toCell)).landscape),
  };
  // čísla lidí jiných vsí výpravy hráče (Úloha B9)
  const taken = new Set(
    (running?.members ?? [])
      .filter((m) => m.ref.villageId !== sender.id)
      .map((m) => m.ref.personId),
  );
  const journeyId = running && runningId !== null ? runningId : deps.newId();
  const sent: {
    day?: number;
    crew?: JourneyRecruit[];
    carts?: JourneyCartLoad[];
    foodKg?: number;
  } = {};
  const failed = await editVillage<'nobody'>(
    deps.villages,
    sender.id,
    (state) => {
      const day = state.lastDay;
      const wagons = tradeCarts(state, day);
      // suroviny se počítají do nákladu zpět (návrh Clauda) – ruda a klády musí jít unést
      const crew = marketCrew(
        {},
        order.wants,
        wagons.map((c) => c.kind),
        rawLoad(order.raw),
      );
      const people = pickFetchCrew(state, day, sender.id, crew.porters, taken);
      if (people === null) return 'nobody';
      const ids = people.map((r) => r.ref.personId);
      // jídlo na cestu ze zásob vsi jako u výpravy hráče (groups.md – body 21–23)
      const food = takeTravelFood(state, ids, day);
      for (const r of people) r.foodKg = food.get(r.ref.personId) ?? 0;
      sendAway(state, day, ids, { kind: 'journey', refId: journeyId, fed: true });
      const loads = takeTravelCarts(
        state,
        wagons.slice(0, crew.carts).map((c) => c.id),
        journeyId,
        day,
      );
      sent.day = day;
      sent.crew = people;
      sent.carts = loads;
      sent.foodKg =
        people.reduce((sum, r) => sum + (r.foodKg ?? 0), 0) +
        loads.reduce((sum, c) => sum + c.foodKg, 0);
      return null;
    },
    'nobody',
  );
  if (failed !== null) return failed;
  const crew = sent.crew!;
  const carts = sent.carts!;
  const startMs = realTimeOfMilliDay((sent.day! + 1) * 1000, deps.world);
  const start = {
    recruits: crew,
    carts,
    to,
    wants: order.wants,
    ...(order.raw ? { raw: order.raw } : {}),
  };
  const back = {
    ids: crew.map((r) => r.ref.personId),
    carts: carts.map((c) => c.cartId),
    foodKg: sent.foodKg!,
  };
  if (running && runningId !== null) {
    const tick = Math.max(tickOfMs(startMs, deps.world), running.tick) + INTENT_LEAD_TICKS;
    const body = {
      kind: 'fetch',
      ...start,
      ...(home.villageId === sender.id ? {} : { home: own }),
    } as const;
    if ((await deps.journeys.addIntent(runningId, { tick, byPlayer: playerId, body })) !== null) {
      return 'sent';
    }
  } else {
    try {
      await deps.journeys.create(
        newFetchJourney(
          { id: journeyId, seed: deps.seeds.nextSeed(), playerId, houseId, home, startMs },
          start,
          deps.world,
        ),
        new Date(startMs),
      );
      return 'sent';
    } catch {
      // souběh – výpravu vsi mezitím založil hráč (jedna běžící z vsi); lidé zůstanou doma
    }
  }
  await release(deps.villages, sender.id, journeyId, back);
  return 'unreachable';
}

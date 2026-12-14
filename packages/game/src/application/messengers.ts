import { realTimeOfMilliDay, type WorldClock } from '../domain/calendar';
import { sendAway } from '../domain/vassalage';
import { isVillageAsleep } from '../domain/village';
import type { VillageMail } from '../domain/village/types';
import type { TidingFact } from '../domain/world/tidings';
import {
  INTENT_LEAD_TICKS,
  tickOfMs,
  upgradeJourney,
  type CampaignVillage,
  type JourneyMail,
} from '../domain/war';
import { newMessengerJourney, pickMessenger } from '../domain/war/journey-messenger';
import type { JourneyCells } from './campaigns';
import { journeyHome } from './expedition';
import type { HouseRepository } from './houses';
import type { JourneyRepository } from './journeys';
import { editVillage } from './player-villages';
import {
  isIsolated,
  type SeedSource,
  type Settlement,
  type SettlementRepository,
} from './settlements';
import type { VillageRecord, VillageRepository } from './villages';

// Posel pošty je skutečný člověk na mapě (groups.md, bod 27; Martin 6. 12. 2026: „Posel je vždy
// skutečný člověk se zprávou“; plán 2026-12-06-groups – Úloha B15): dotaz na kováře, dotaz na
// partnera a ohlášení hotové zakázky z odchozí schránky vsi nese posel ve skupině výpravy vsi
// (výprava držitele vsi – `JourneyState.playerId` = majitel sídla). Do schránky cílové vsi přijde
// zpráva, až posel dojde (`deliverMessages` v kroku výpravy). Obecné – svolání a žádost o pomoc se
// napojí stejně (zpráva = událost schránky cílové vsi).

export interface MessengerDeps {
  villages: Pick<VillageRepository, 'find' | 'save' | 'findMap' | 'saveMap'>;
  settlements: Pick<SettlementRepository, 'find'>;
  houses: Pick<HouseRepository, 'activeOf'>;
  journeys: Pick<JourneyRepository, 'activeIn' | 'checkpoint' | 'addIntent' | 'create'>;
  cells: JourneyCells;
  world: WorldClock;
  seeds: SeedSource;
  newId: () => string;
}

/**
 * `sent` – posel vyběhl (nebo už běží s touž zprávou); `nobody` – ves nemá koho poslat, zpráva
 * nejde (návrh Clauda); `unreachable` – posel jít nemůže (ves nebo cíl bez místa na mapě světa,
 * odříznutá či spící ves, rod bez místa, souběh výpravy) – pošta zprávu doručí jako dřív po dnech
 * cesty (`VillageMail.day`).
 */
export type MessengerSent = 'sent' | 'nobody' | 'unreachable';

/**
 * Posel ze vsi `sender` se zprávou `mail` (návrh Clauda): kdo jde – `pickMessenger`; vyrazí ráno
 * dne po posledním spočteném dni vsi (`lastDay + 1` – ne hodiny workeru, výsledek závisí jen na
 * stavu), od dvorce vsi (`journeyHome`) k dvorci cílové vsi. Běží-li výprava vsi, přijde do ní
 * záměrem `messenger` (nejdřív za jejím bodem), jinak vznikne nová výprava jen s poslem. Člověk je
 * pryč s výpravou (`away` `journey`), domů se vrátí s jejím `away-ends`. Nevyjde-li zápis výpravy,
 * vrátí se domů a zpráva jde po dnech cesty; skončí-li výprava dřív, než posel vyjde, je doma hned
 * a zprávu donese pošta v den `mail.day` (`strandedIntents`). Posel nese i zprávy vsi `tidings`
 * (news.md – Pravidla 2; plán zpráv – Úloha 5) a doručí je se zprávou (`deliverMessages`).
 */
export async function sendMessenger(
  deps: MessengerDeps,
  sender: VillageRecord,
  mail: VillageMail,
  tidings: readonly TidingFact[] = [],
): Promise<MessengerSent> {
  const from = await placeOf(deps, sender);
  const target = await deps.villages.find(mail.villageId);
  const to = target ? await placeOf(deps, target) : null;
  if (!from || !target || !to || isVillageAsleep(sender.state)) return 'unreachable';
  const playerId = from.settlement.ownerId;
  const runningId = await deps.journeys.activeIn(playerId, sender.id);
  const point = runningId === null ? null : await deps.journeys.checkpoint(runningId);
  const running = point ? upgradeJourney(point.state) : null;
  if (running?.parties.some((p) => p.messenger?.mail.ref === mail.ref)) return 'sent';
  const houseId = running?.houseId ?? (await deps.houses.activeOf(playerId))?.id;
  if (houseId === undefined) return 'unreachable';
  const own: CampaignVillage = {
    villageId: sender.id,
    name: sender.name,
    cell: from.cell,
    pos: journeyHome(sender.state, from.cell, (await deps.cells.mapOf(from.cell)).landscape),
  };
  const home = running?.home ?? own;
  // čísla lidí jiných vsí výpravy hráče (Úloha B9)
  const taken = new Set(
    (running?.members ?? [])
      .filter((m) => m.ref.villageId !== sender.id)
      .map((m) => m.ref.personId),
  );
  const toVillage: CampaignVillage = {
    villageId: target.id,
    name: target.name,
    cell: to.cell,
    pos: journeyHome(target.state, to.cell, (await deps.cells.mapOf(to.cell)).landscape),
  };
  const journeyId = running && runningId !== null ? runningId : deps.newId();
  const picked: { day?: number; recruit?: ReturnType<typeof pickMessenger> } = {};
  const failed = await editVillage<'nobody'>(
    deps.villages,
    sender.id,
    (state) => {
      const day = state.lastDay;
      const recruit = pickMessenger(state, day, sender.id, taken);
      if (recruit === null) return 'nobody';
      sendAway(state, day, [recruit.ref.personId], { kind: 'journey', refId: journeyId });
      picked.day = day;
      picked.recruit = recruit;
      return null;
    },
    'nobody',
  );
  if (failed !== null) return failed;
  const recruit = picked.recruit!;
  const message: JourneyMail = { villageId: mail.villageId, ref: mail.ref, body: mail.body };
  const carried = tidings.length > 0 ? { tidings: [...tidings] } : {};
  const startMs = realTimeOfMilliDay((picked.day! + 1) * 1000, deps.world);
  if (running && runningId !== null) {
    const tick = Math.max(tickOfMs(startMs, deps.world), running.tick) + INTENT_LEAD_TICKS;
    const body = {
      kind: 'messenger',
      recruit,
      to: toVillage,
      mail: message,
      ...carried,
      // výprava skončí dřív, než posel vyjde – zprávu donese pošta (`strandedIntents`)
      postDay: mail.day,
      // posel jiné vsi než domov výpravy hráče (Úloha B9)
      ...(home.villageId === sender.id ? {} : { home: own }),
    } as const;
    if ((await deps.journeys.addIntent(runningId, { tick, byPlayer: playerId, body })) !== null) {
      return 'sent';
    }
  } else {
    try {
      await deps.journeys.create(
        newMessengerJourney(
          { id: journeyId, seed: deps.seeds.nextSeed(), playerId, houseId, home, startMs },
          { recruit, to: toVillage, mail: message, ...carried },
          deps.world,
        ),
        new Date(startMs),
      );
      return 'sent';
    } catch {
      // souběh – výpravu vsi mezitím založil hráč (jedna běžící z vsi); posel zůstane doma
    }
  }
  await comeBack(deps, sender.id, recruit.ref.personId, journeyId);
  return 'unreachable';
}

/** Posel, jehož výprava se nezapsala, je zase doma. */
async function comeBack(
  deps: MessengerDeps,
  villageId: string,
  personId: number,
  journeyId: string,
): Promise<void> {
  await editVillage<'gone'>(
    deps.villages,
    villageId,
    (state) => {
      const p = state.people.find((x) => x.id === personId);
      if (p?.away?.kind === 'journey' && p.away.refId === journeyId) delete p.away;
      return null;
    },
    'gone',
  );
}

/** Sídlo vsi s místem na mapě světa; odříznutý nováček a sídlo bez místa – null. */
async function placeOf(
  deps: MessengerDeps,
  village: VillageRecord,
): Promise<{ settlement: Settlement; cell: { x: number; y: number } } | null> {
  const settlement = await deps.settlements.find(village.settlementId);
  if (!settlement || isIsolated(settlement) || !settlement.worldCell) return null;
  return { settlement, cell: { x: settlement.worldCell.x, y: settlement.worldCell.y } };
}

import type { WorldClock } from '../calendar';
import { stewardGatesShut } from './alarm-gates';
import { cloneData } from '../village/core/clone';
import {
  carriesPlague,
  plagueCarriedUntil,
  villageHasPlague,
} from '../village/disasters/plague-carriers';
import type { NewVillageEvent } from '../village/core/inbox';
import type { CaptureRef, HerdSpecies, VillageState } from '../village/types';
import { sameCell, type GridCell } from '../village/people/world-grid';
import {
  cellKey,
  gatherMissing,
  gridOf,
  MissingData,
  tickContext,
  type TickContext,
  type TickOut,
  stampNotices,
} from './tick-context';
import type {
  AdoptBody,
  CampaignAttack,
  FightCommand,
  CampaignNotice,
  CampaignVillage,
  CampaignWorld,
  UnitAdoption,
} from './war-types';
import type { HuntStart } from './hunt-beaters';
import { adoptUnits } from './journey-adopt';
import { claimStrayHerds, giveHerd } from './journey-herd-claim';
import {
  journeyAlarmDay,
  journeyAlarmEnd,
  journeyAlarmIntent,
  journeyAlarmStep,
} from './journey-alarm';
import { abandonFights, fightTick } from './journey-fight';
import {
  cartOxen,
  cartsHome,
  dropLostCarts,
  gridForGroup,
  joinCarts,
  journeyCarts,
} from './journey-carts';
import { addFetch, fetchTick } from './journey-fetch';
import {
  addMessenger,
  deliverMessages,
  messengerPace,
  messengersGone,
  messengerTick,
} from './journey-messenger';
import { npcCommands, npcStep, npcSuccession } from './journey-npc';
import { npcPlunderStep, stopPlundering } from './journey-npc-plunder';
import { journeyTidings, tidingsHome } from './journey-tidings';
import { serviceStep, waitsForService } from './journey-service';
import { defendRaid, keepHerd, lootHome } from './journey-raid';
import { captivesOf, returnPayload } from './journey-return';
import {
  addAnimals,
  animalsHome,
  herdOf,
  animalsTick,
  headsIn,
  herdOnly,
  herdParty,
} from './journey-animals';
import { claimStandingCarts, loadStep, loadingAtDoor } from './journey-cart-stand';
import { forgetTaken } from './building-access';
import { forgetTraded } from './journey-trade';
import { forgetMovedIn } from './journey-settle';
import { bringFoodHome, roadFoodDay } from './journey-food';
import { huntHome, huntTick, startHunt } from './journey-hunt';
import { captiveOut, leaveHouse, reconcileHouseCaptives } from './journey-house';
import { alarmForestStep } from './journey-hide';
import { bridgeDefenceStep } from './journey-defence';
import { leaveWhenSent, partyHidden, partyInside, settleInside, smokeOut } from './journey-inside';
import {
  personVillageId,
  releaseCaptives,
  releaseIdleCaptives,
  standingGroup,
} from './journey-captives';
import { groupAtHome, groupHome, homeVillageIds, isCaptive, memberHomeId } from './journey-homes';
import { quiversHome } from './journey-quiver';
import { finishHorseWork, loseHorses } from './journey-horses';
import {
  allHome,
  applyCommand,
  mergeGroups,
  musterParty,
  orderParty,
  partyLeader,
  recruitMember,
  samePlace,
  shareKnowledge,
  turnHome,
} from './journey-parties';
import type {
  JourneyCartLoad,
  JourneyGroup,
  JourneyIntent,
  JourneyMember,
  JourneyOrder,
  JourneyParty,
  JourneyRecruit,
  JourneyState,
  JourneyStep,
  LegacyJourneyState,
} from './journey-types';
import { commandOf, upgradeJourney } from './journey-upgrade';
import { journeyPatrolSpots } from './journey-patrol';
import { strandedIntents } from './journey-stranded';
import { patrolStep, stepStart } from './journey-patrol-pass';
import { predatorDay, wildlifeOfMap } from './journey-predators';
import { marchProgress, marchSpeed, type GroupPace } from './march';
import { MARCH_FOREST, MARCH_GRID_VERSION, marchCellAt, type Pos } from './march-grid';
import { missingMaps, retraceCrossings, settleGoal, stepMover } from './movement';
import { patrolBlocks } from './patrol-types';
import { JOURNEY } from './rules-war';
import { lookOnMap, type KnowledgeOut } from './seen';
import { dayOfTick, hoursPerTick, TICKS_PER_SECOND, tickOfMs } from './ticks';
import { mapHostId } from './map-host';

// Výprava po taktech (expeditions.md; lord-control.md – Rozkazy, Na místě a návrat, Pohyb, Zásoby
// a zima; plán 2026-11-14 – Úloha 1): čistá funkce výchozího stavu a záznamu příkazů s číslem taktu
// jako tažení (campaign.ts (zrušené tažení)), se kterým sdílí takty, pohyb po mapách (`movement.ts`), tempo
// (`marchSpeed`) a svět (`CampaignWorld`). Takt po taktu: kontrola lidí a koní doma a šelmy na
// začátku nového dne, konec práce s koňmi (`finishHorseWork`), příkazy taktu podle `seq`
// (`applyCommand` – dělení a spojení skupin, Osedlat, Sesednout, lov, Útok), konec čekání, lov vsi
// (`huntTick` – plán 2026-11-22-hunting, Úloha 6), útoky a boje skupin (`fightTick` – plán
// 2026-12-06-groups, Úloha A1), pohyb hloučků. Výprava skončí, až nemá
// skupiny ani lov (`settleDone`).
// Proti tažení výprava neveze zásoby, nemrzne, bez hráče se nerozpadá a vsím na cestě
// nic neohlašuje – lidé jedí dál ze zásob své vsi. Výsledek nezávisí na tom, po jakých kouscích
// taktů se počítá – stav je JSON a takt čte jen stav, příkazy a svět. Jen det-math
// (`domain/war/**`): výpravu počítá worker i web.

/** Vstup nové výpravy (vyslání): skupina 0 stojí doma a případně dostane první rozkaz. */
export interface NewJourney {
  id: string;
  seed: number;
  playerId: string;
  houseId: string;
  home: CampaignVillage;
  /** Skutečný okamžik vyslání – výprava se počítá od taktu po tom, ve kterém leží. */
  startMs: number;
  /** Lidé výpravy – všichni ve skupině 0 a hloučku 0 doma. */
  recruits: JourneyRecruit[];
  /** Vozy s jídlem ze vsi (Úloha B2) – jedou s hloučkem 0; chybí – žádné. */
  carts?: JourneyCartLoad[];
  /**
   * Kusy dobytka ze vsi `home` po druzích (Úloha 13 plánu 2026-12-08-captives-forest-herds) – jdou
   * s hloučkem 0 (jen s lidmi); chybí – žádné.
   */
  animals?: Partial<Record<HerdSpecies, number>>;
  /** První rozkaz (lord-control.md – Rozkazy); chybí – skupina stojí doma a čeká. */
  order?: JourneyOrder;
  /**
   * Lov vsi (plán 2026-11-22-hunting – Rozhodnutí 1): vyhlášení bez běžící výpravy založí výpravu
   * bez lidí jen s lovem – bez skupiny (`recruits` prázdné).
   */
  hunt?: HuntStart;
  /** Výprava v místní mřížce rodu – lov odříznutého nováčka (`JourneyState.localGrid`). */
  localGrid?: true;
  /**
   * Předání od jiné výpravy (`deliverAdoptions` – hráč výpravu nemá): jediná skupina výpravy jsou
   * předaní lidé (`adoptUnits`), `recruits` se nečtou.
   */
  adopt?: AdoptBody;
}

/**
 * Výchozí stav výpravy: skupina 0 s hloučkem 0 doma (`nextId` 1) a první rozkaz `order`. Rozkaz,
 * který neplatí (přes okraj na nesousední políčko), se zahodí – skupina stojí doma jako bez rozkazu
 * a po čekání výprava skončí. Úseky vzniknou po současné mřížce pochodu (`marchGridVersion`).
 * S lovem (`hunt`) začne lov v taktu vyslání; výprava jen s lovem (bez lidí) skupinu nemá.
 */
export function newJourney(input: NewJourney, clock: WorldClock): JourneyState {
  const tick = tickOfMs(input.startMs, clock);
  const people =
    input.adopt === undefined && (input.recruits.length > 0 || input.hunt === undefined);
  const state: JourneyState = {
    kind: 'journey',
    id: input.id,
    seed: input.seed,
    tick,
    day: dayOfTick(tick, clock),
    throughDay: dayOfTick(tick + 1, clock) - 1,
    phase: 'out',
    startDay: dayOfTick(tick, clock),
    playerId: input.playerId,
    houseId: input.houseId,
    home: structuredClone(input.home),
    ...(input.localGrid ? { localGrid: true as const } : {}),
    members: input.adopt === undefined ? input.recruits.map((r) => recruitMember(r, 0)) : [],
    groups: people
      ? [
          {
            id: 0,
            party: 0,
            order: 'follow-leader',
            cell: { ...input.home.cell },
            pos: { ...input.home.pos },
            goal: null,
            route: [],
            leg: null,
            arrived: true,
            crossings: [],
          },
        ]
      : [],
    marchGridVersion: MARCH_GRID_VERSION,
    parties: people ? [{ id: 0, phase: 'out', arrivedTick: tick }] : [],
    nextId: 1,
    // zprávy výprava vezme v prvním taktu doma (`journeyTidings` – plán zpráv, Úloha 7)
    tidings: [],
  };
  if (people) joinCarts(state, input.carts ?? [], 0);
  if (people && input.recruits.length > 0 && input.animals) {
    addAnimals(state, input.home.villageId, input.animals, 0);
  }
  if (input.order && people) orderParty(state, state.parties[0]!, input.order, state.groups[0]!);
  if (input.hunt) startHunt(state, input.hunt, tick);
  if (input.adopt) adoptUnits(state, input.adopt, tick);
  return state;
}

/** Skončená výprava se už nepočítá (i starší bod). */
export function journeyFinished(state: JourneyState | LegacyJourneyState): boolean {
  return state.phase === 'done';
}

/**
 * Dopočte výpravu ze `state` do taktu `toTick` (včetně). Starší bod převede `upgradeJourney`.
 * Záměry s taktem nejvýš `state.tick` (v minulosti) a cizí záměry (podle hráče výpravy v jejich
 * taktu – záměr `all-home` ho změní) se zahodí – kromě rozkazu
 * hráče jeho lidem v boji výpravy (`defend` – Úloha B6; platí jen jeho lidem, `defendPeople`);
 * ostatní platí přesně ve svém taktu v pořadí `seq` (`commandOf`, `applyCommand`). Chybí-li mapa nebo ves (`waiting`),
 * výsledek je stav na konci posledního celého taktu. Vstupní stav ani záměry nemění.
 */
export function stepJourney(
  state: JourneyState | LegacyJourneyState,
  toTick: number,
  intents: readonly JourneyIntent[],
  world: CampaignWorld,
): JourneyStep {
  const start = upgradeJourney(state);
  const pending = intents
    .filter((i) => i.tick > start.tick && i.tick <= toTick)
    .sort((a, b) => a.tick - b.tick || a.seq - b.seq);
  const ctx = tickContext(world);
  const villageEvents: NewVillageEvent[] = [];
  const notices: CampaignNotice[] = [];
  const knowledge: KnowledgeOut[] = [];
  const journeyCommands: FightCommand[] = [];
  const attacks: CampaignAttack[] = [];
  const adoptions: UnitAdoption[] = [];
  const withOutbox = (): Pick<
    JourneyStep,
    'knowledge' | 'journeyCommands' | 'attacks' | 'adoptions'
  > => ({
    ...(knowledge.length > 0 ? { knowledge } : {}),
    ...(journeyCommands.length > 0 ? { journeyCommands } : {}),
    ...(attacks.length > 0 ? { attacks } : {}),
    ...(adoptions.length > 0 ? { adoptions } : {}),
  });
  let current = start;
  let next = 0;
  const upfront = missingMaps(start, world);
  // lov běží na domovské mapě své vsi, i když na ní žádný hlouček nestojí
  const home = huntHome(start).cell;
  if (start.hunt && !upfront.some((c) => sameCell(c, home)) && world.landscapeOf(home) === null) {
    upfront.push({ ...home });
  }
  if (upfront.length > 0) {
    const waiting = { cells: upfront, villageIds: [] };
    return withPatrols({ state: start, villageEvents, notices, waiting }, ctx);
  }
  while (current.tick < toTick && !journeyFinished(current)) {
    const tick = current.tick + 1;
    let end = next;
    while (end < pending.length && pending[end]!.tick === tick) end++;
    const out: TickOut = { events: [], notices: [], knowledge: [] };
    try {
      // hráč výpravy podle taktu – po záměru `all-home` platí jen záměry NPC účtu
      const owner = current.playerId;
      const now = pending.slice(next, end).filter((i) => accepted(i, owner));
      const after = journeyTick(current, tick, now, ctx, out);
      // výprava skončila – posli domů, uprchlíci dojdou (jako `finish` tažení – Úloha B5); posel
      // a svolaní muži, na jejichž záměr už nedojde, jsou doma hned
      if (journeyFinished(after)) {
        journeyAlarmEnd(after, ctx, out);
        strandedIntents(after, intents, tick, out);
      }
      // takt platí, až doběhne i konec výpravy – čeká-li konec na data (`MissingData`, např.
      // `partiesOn` v `stewardGatesEnd`), takt se po dočtení spočte znovu; jinak by skončená výprava
      // zůstala bez událostí taktu (otevření bran, `away-ends`) a konec by se už nedopočetl
      current = after;
    } catch (error) {
      if (!(error instanceof MissingData)) throw error;
      const waiting = { cells: error.cells, villageIds: error.villageIds };
      return withPatrols({ state: current, villageEvents, notices, ...withOutbox(), waiting }, ctx);
    }
    next = end;
    villageEvents.push(...out.events);
    notices.push(...stampNotices(out.notices, `journey:${current.id}:${tick}`));
    knowledge.push(...(out.knowledge ?? []));
    journeyCommands.push(...(out.fightCommands ?? []));
    attacks.push(...(out.attacks ?? []));
    adoptions.push(...(out.adoptions ?? []));
  }
  return withPatrols(
    { state: current, villageEvents, notices, ...withOutbox(), waiting: null },
    ctx,
  );
}

/**
 * Přijme výprava záměr? Od hráče výpravy každý, od cizího hráče jen rozkaz obránce v boji výpravy
 * (`defend` – Úloha B6), rozkaz hráče napadené vsi vesničanům v boji nájezdu (`defend-raid` – zda ho
 * dal majitel vsi, ověří `defendRaid`) a záměr obránce varované vsi (`alarm` – groups.md, Rozhodnutí
 * plánu 14; zda ho dal majitel vsi, ověří `applyDefenderAlarm`).
 */
function accepted(i: JourneyIntent, playerId: string): boolean {
  const kind = i.body.kind;
  return i.byPlayer === playerId || kind === 'defend' || kind === 'defend-raid' || kind === 'alarm';
}

/**
 * Krok s body hlídek svého stavu (`journeyPatrolSpots` – plán 2026-12-05-patrols, Úloha 2). Chybí-li
 * k nim mapa nebo ves (hlídka stojí na mapě, o kterou se takt neptal), krok na ně čeká – body jsou
 * null a `waiting` dostane, co chybí; dopočet je načte a krok bez taktů je spočte znovu.
 */
function withPatrols(step: Omit<JourneyStep, 'patrols'>, ctx: TickContext): JourneyStep {
  try {
    return { ...step, patrols: journeyPatrolSpots(step.state, ctx) };
  } catch (error) {
    if (!(error instanceof MissingData)) throw error;
    const cells = step.waiting?.cells ?? [];
    const villageIds = step.waiting?.villageIds ?? [];
    const waiting = {
      cells: [...cells, ...error.cells.filter((c) => !cells.some((w) => sameCell(w, c)))],
      villageIds: [...new Set([...villageIds, ...error.villageIds])],
    };
    return { ...step, patrols: null, waiting };
  }
}

/**
 * Jeden takt – na kopii stavu (když chybí data, kopie se zahodí; `cloneData` jako u tažení). Po
 * pohybu se vsím na mapě nic neohlašuje – výprava není vojsko (lord-control.md – Soused) –, jen se
 * lidé rozhlédnou (`discover`). Znalost map (`seen`) se nekopíruje: `lookOnMap` ji na místě
 * nemění a co se změní, vrátí jako nový objekt – kopie by s délkou cesty rostla každý takt.
 */
function journeyTick(
  state: JourneyState,
  tick: number,
  intents: readonly JourneyIntent[],
  ctx: TickContext,
  out: TickOut,
): JourneyState {
  const { seen, ...rest } = state;
  const s: JourneyState = cloneData(rest);
  if (seen) s.seen = seen;
  // zavření bran správcem platí v mřížce a boji výpravy hned (`stewardGatesShut` – překryv)
  ctx.gatesShut = (villageId, day): boolean => stewardGatesShut(s.alarm, villageId, day);
  s.tick = tick;
  const day = dayOfTick(tick, ctx.world.clock);
  s.throughDay = dayOfTick(tick + 1, ctx.world.clock) - 1;
  while (s.day < day) {
    s.day++;
    homeDay(s, ctx, out);
    journeyAlarmDay(s);
    if (!journeyFinished(s)) predators(s, ctx, out);
    if (journeyFinished(s)) return s;
  }
  finishHorseWork(s, out);
  let losses = false;
  let given = false;
  for (const intent of intents) {
    const command = commandOf(intent.body);
    if (command.kind === 'alarm') {
      journeyAlarmIntent(s, intent.byPlayer, command.alarm, intent.tick, ctx, out);
      continue;
    }
    if (command.kind === 'defend-raid') {
      defendRaid(s, command, intent.byPlayer, ctx);
      continue;
    }
    // posel ze vsi – jen od pošty vsi, hráč ho poslat nemůže (Úloha B15)
    if (command.kind === 'messenger') {
      if (intent.byPlayer === s.playerId) addMessenger(s, command);
      continue;
    }
    // výprava pro věci z vlastní vsi – jen od pošty vsi pod jménem hráče výpravy (Úloha 8)
    if (command.kind === 'fetch') {
      if (intent.byPlayer === s.playerId) addFetch(s, command, out);
      continue;
    }
    // svolaní muži – jen ze svolání pod jménem hráče výpravy, z webu takový příkaz nejde (Úloha B8)
    if (command.kind === 'muster') {
      if (intent.byPlayer === s.playerId) musterParty(s, command, out);
      continue;
    }
    // předání lidí od jiné výpravy – jen z doručení pod jménem hráče výpravy, z webu nejde
    if (command.kind === 'adopt') {
      if (intent.byPlayer === s.playerId) adoptUnits(s, command, tick);
      continue;
    }
    // zajatec z výpravy pryč – jen z pošty pod jménem hráče výpravy, z webu nejde
    if (command.kind === 'captive-out') {
      if (intent.byPlayer === s.playerId) captiveOut(s, command, out);
      continue;
    }
    // hořící střecha kostela – jen z doručení záměru útočníka pod jménem hráče výpravy (plán
    // 2026-12-10-church-attack, Úloha 7)
    if (command.kind === 'smoke-out') {
      if (intent.byPlayer === s.playerId) {
        const building: CaptureRef =
          'churchId' in command
            ? { kind: 'church', churchId: command.churchId }
            : { kind: 'dwelling', dwellingId: command.dwellingId };
        smokeOut(s, command.villageId, building, ctx, out);
      }
      continue;
    }
    // nárok cizího člověka na stádo bez pasáka – jen z doručení pod jménem hráče výpravy (Úloha 14)
    if (command.kind === 'herd-claim') {
      if (intent.byPlayer === s.playerId && giveHerd(s, command, tick, out)) given = true;
      continue;
    }
    // rod převzalo NPC (Začít znovu) – jen ze Začít znovu pod jménem hráče výpravy, z webu nejde;
    // obrat platí, ať skupinu vede hráč, nebo NPC velitel
    if (command.kind === 'all-home') {
      if (intent.byPlayer === s.playerId) allHome(s, command.playerId);
      continue;
    }
    // skupina s NPC velitelem – rozkaz jen celé skupině, NPC skupina zvlášť (Úloha B7)
    const commands = intent.byPlayer === s.playerId ? npcCommands(s, command) : [command];
    for (const c of commands) {
      // Jdi a Stráž NPC skupině po nájezdu ukončí odvoz (Úloha 9)
      if (c.kind === 'order' || c.kind === 'patrol') stopPlundering(s, c.people);
      applyCommand(s, c, ctx, out, intent.byPlayer);
    }
    if (command.kind === 'army-losses') losses = true;
  }
  // ztráty skupiny v boji s vojskem či jinou výpravou (Úloha 12, groups Úloha A2): hloučky bez
  // živých zmizí
  if (losses) afterLosses(s, out);
  // výprava, které po předání stáda nic nezbylo, končí (Úloha 14)
  if (given) settleDone(s, out);
  if (journeyFinished(s)) return s;
  // svolaní: začátek služby na srazu, s jejím koncem domů (groups.md – 12k)
  serviceStep(s);
  // padlého NPC velitele nahradí dědic, jinak skupina stojí bez velitele (groups.md)
  npcSuccession(s, ctx.world);
  const wait = waitTicks(ctx.world.clock);
  for (const p of [...s.parties]) {
    // při práci s koňmi lhůta neběží – po ní začne znovu (`finishHorseWork`); při útoku na zvíře
    // taky – po lovu jde skupina domů s honci (`huntStep`); hlídka s blokováním stojí, dokud ji hráč
    // neodvolá (patrols.md – Pravidla 3); útočící skupina, skupina v boji ani napadená skupina
    // nečeká (groups.md – Rozhodnutí plánu 8 a 9)
    if (
      p.horseWork !== undefined ||
      p.hunting ||
      p.attack !== undefined ||
      p.engaged !== undefined ||
      patrolBlocks(p.patrol)
    ) {
      continue;
    }
    // svolaní čekají na rozkazy pána do konce služby (groups.md – 12k); skupina ukrytá v lese stojí,
    // dokud ji hráč nevyvede (Úloha 10 plánu 2026-12-08-captives-forest-herds – vejít je rozkaz)
    if (waitsForService(s, p) || partyHidden(s, p)) continue;
    // stádo bez pasáka řídí `animalsTick` (groups.md, řádek 49 – Úloha 13)
    if (herdParty(s, p)) continue;
    if (p.phase !== 'out' || p.arrivedTick === null || tick - p.arrivedTick <= wait) continue;
    // zajatec v domě je ponechaný člověk – po 3 dnech zkusí odejít domů (groups.md, řádky 40 a 51 –
    // Úloha 8 plánu 2026-12-08-captives-forest-herds); hlídka je obyčejná Stráž (řádek 50)
    if (partyInside(s, p)) {
      leaveHouse(s, p, tick, ctx, out);
      continue;
    }
    // zajatci ponechaní 3 dny jdou domů sami (groups.md, řádek 40 – Úloha 4 plánu
    // 2026-12-08-captives-forest-herds); skupina jen ze zajatců tím zmizí
    releaseIdleCaptives(s, p, tick, out);
    if (s.parties.includes(p)) turnHome(s, p);
  }
  // NPC velitelé mimo nájezd – obrat domů (Úloha B7)
  npcStep(s, ctx.world);
  // NPC velitel po vyhraném nájezdu bere budovy vsi a odváží (Úloha 9 plánu Dobývání budov)
  npcPlunderStep(s, tick, ctx, out);
  huntStep(s, tick, ctx, out);
  // útoky a boje skupin (plán 2026-12-06-groups – Úloha A1): ztráty jako u lovu
  if (!journeyFinished(s) && fightTick(s, tick, ctx, out)) afterLosses(s, out);
  const atHome = s.groups.filter((g) => groupAtHome(s, g)).map((g) => g.id);
  // posel nasedne, napadený zprávu ztratí; po pohybu ten, kdo došel, zprávu doručí (Úloha B15)
  messengerTick(s, out);
  // výprava pro věci došlá k cíli naloží a jde domů, napadená jde po boji domů (Úloha 8)
  fetchTick(s, ctx, out);
  // hlouček v budově, který dostal cíl (návrat, dezerce), napřed vyjde (Úloha 10)
  leaveWhenSent(s, ctx, out);
  // lidé po výstupu z lesa nosí náklad nad nosnost zpět na vůz (groups.md, doplnění 10. 12. 2026)
  loadStep(s, tick);
  moveGroups(s, ctx, out);
  // došlí ke dveřím vejdou, z domu, který zanikl, a z vykáceného lesa vyjdou (Úlohy 7 a 10)
  settleInside(s, tick, ctx, out);
  // poslední hlouček se nastěhoval (`settleMembers`) – výprava bez skupin končí, neběží-li lov
  if (s.groups.length === 0) settleDone(s, out);
  // stáda bez pasáka stojí, kdo k nim přijde, toho následují, po 3 dnech domů (Úloha 13)
  animalsTick(s, tick, ctx);
  // kdo stojí u cizího stáda bez pasáka, pošle jeho výpravě nárok (Úloha 14)
  claimStrayHerds(s, tick, ctx, out);
  // vlastní lidé, kteří stojí u vozu bez vozky, ho vezmou (doplnění 10. 12. 2026)
  claimStandingCarts(s);
  // uprchlíci převzatí od varování ves ohlásí, ukrytí varováním jdou domů po odchodu nepřítele (Úloha 12)
  alarmForestStep(s, tick, ctx, out);
  // obránce mostu od správce ves ohlásí, den po odchodu nepřítele jdou domů (bridge-defence, Úloha 4)
  bridgeDefenceStep(s, ctx, out);
  deliverMessages(s, out);
  leaveHome(s, atHome, ctx);
  // po pohybu: ves rodu ve válce či napadená ves skupinu spatří, posli, útěk (Úloha B5)
  journeyAlarmStep(s, tick, ctx, out);
  return s;
}

/**
 * Hlouček odešel z domovské mapy (`atHome` – hloučky, které na ní stály před pohybem) a domovská ves
 * má mor (`villageHasPlague`): výjezd ho vynese (`plagueUntil` od dneška – plán nákaz 2026-12-04,
 * Dluhy; jako vojsko při vyslání). Lov na domovské mapě ani návrat domů nic. Ves bez spočteného dne
 * krok zastaví (`MissingData`), zaniklou domovskou ves řeší `homeDay`.
 */
function leaveHome(s: JourneyState, atHome: readonly number[], ctx: TickContext): void {
  if (journeyFinished(s)) return;
  // každý hlouček ze své domovské mapy (Úloha B9) – vsi, z jejichž map někdo odešel
  const homes = new Set<string>();
  for (const g of s.groups) {
    const own = groupHome(s, g);
    if (atHome.includes(g.id) && !sameCell(g.cell, own.cell)) homes.add(own.villageId);
  }
  for (const home of homes) {
    const village = ctx.world.villageAt(home, s.day);
    if (village === null) {
      if (ctx.world.villageGone?.(home)) continue;
      throw new MissingData([], [home]);
    }
    if (villageHasPlague(village)) s.plagueUntil = plagueCarriedUntil(s.plagueUntil, s.day);
  }
}

/**
 * Lov vsi v taktu (`huntTick`): výsledek do vsi; padl-li někdo z výpravy, `afterLosses`; v taktu
 * konce souboje jdou útočníci (skupiny s `hunting`) domů s honci (`turnHome` – cíl `home.pos` je
 * dvorec, odkud honci vyšli; plán – Otázky vyřešeno 2), pozdější rozkaz hráče návrat nahradí; lov,
 * který skončil (honci doma), ukončí výpravu bez skupin (`settleDone`).
 */
function huntStep(s: JourneyState, tick: number, ctx: TickContext, out: TickOut): void {
  if (s.hunt === undefined) return;
  const hunt = huntTick(s, tick, ctx);
  out.events.push(...hunt.events);
  if (hunt.losses) afterLosses(s, out);
  if (hunt.ended) for (const p of s.parties) if (p.hunting) turnHome(s, p);
  settleDone(s, out);
}

/** Čekání na místě v taktech (`JOURNEY.waitDays` herních dní) – jako `absentTicks` u tažení. */
function waitTicks(clock: WorldClock): number {
  return Math.round((JOURNEY.waitDays * 24) / hoursPerTick(clock));
}

/**
 * Denní krok na začátku herního dne `s.day` – kontrola lidí doma a jídlo na cestě (lord-control.md –
 * Zásoby a zima: mráz ani dezerce z mrazu ne). Lidé zůstávají ve stavu domovské vsi a mohou tam
 * zemřít (stáří, hlad): kdo ve stavu vsi není, je `fallen` (`afterLosses`). Kdo si vzal jídlo na
 * cestu (`foodKg`), jí ze svého, doma a ve vsích rodu, pána a vazalů s dohodou si ho doplní a po
 * vyjedení může dezertovat (`roadFoodDay` – groups.md, body 4, 21–23); člověk výpravy vyslané dřív
 * jí ze zásob vsi. Jezdec,
 * jehož kůň ve vsi už není, ho ztratí (`loseHorses`). Domovská ves, která zanikla (`villageGone`),
 * výpravu ukončí bez událostí i s lovem – není, komu je poslat; co lidé věděli o mapách, kde stojí,
 * jde rodu; boje skupin skončí a napadené výpravy dostanou propuštění (`abandonFights`); další
 * domovské vsi (`homes` – Úloha B9) dostanou `away-ends`, zaniklá další ves jen ztratí své lidi
 * (`goneHome`). Lidé, jídlo a koně se kontrolují ve vsi každého člověka. Ves, která
 * den ještě nemá spočtený, krok zastaví jako u tažení (`MissingData`).
 */
function homeDay(s: JourneyState, ctx: TickContext, out: TickOut): void {
  const villages = new Map<string, VillageState>();
  const missing: string[] = [];
  for (const home of homeVillageIds(s)) {
    const village = ctx.world.villageAt(home, s.day);
    if (village !== null) villages.set(home, village);
    else if (!ctx.world.villageGone?.(home)) missing.push(home);
    else if (home === s.home.villageId) {
      const cells = new Map(s.groups.map((g) => [cellKey(g.cell), g.cell]));
      for (const cell of cells.values()) shareKnowledge(s, cell, out);
      // hloučky ve stavu zůstávají (konec přímo, ne `settleDone`); ostatní domovské vsi dostanou
      // své lidi zpět (Úloha B9)
      delete s.hunt;
      abandonFights(s, out);
      // zajatci jdou domů sami – nikdo je nedrží (Úloha 4, návrh Clauda)
      releaseCaptives(
        s,
        s.members.filter((m) => m.status === 'active' && isCaptive(m)),
        s.tick,
        out,
      );
      s.phase = 'done';
      everyoneHome(s, out, true);
      return;
    } else goneHome(s, home);
  }
  if (missing.length > 0) throw new MissingData([], missing);
  for (const m of s.members) {
    const village = villages.get(memberHomeId(s, m));
    // zajatec žije ve stavu své vsi, ne vsi věznitele (Úloha 4)
    if (m.status !== 'active' || village === undefined || isCaptive(m)) continue;
    if (!village.people.some((p) => p.id === m.ref.personId)) m.status = 'fallen';
  }
  // vzaté vybavení budov, které ves už zapsala nebo má zapsat dnes, výprava dál nepočítá
  forgetTaken(s);
  forgetTraded(s);
  forgetMovedIn(s, ctx);
  roadFoodDay(s, villages, ctx.world, out);
  // zajatci v domě rok ode dne zajetí se smíří (groups.md, řádek 41 – Úloha 8)
  reconcileHouseCaptives(s, ctx, out);
  afterLosses(s, out);
  for (const [villageId, village] of villages) {
    if (!journeyFinished(s)) loseHorses(s, village, out, villageId);
  }
}

/**
 * Další domovská ves `villageId` zanikla (Úloha B9, návrh Clauda): její lidé výpravu opustí bez
 * událostí (není, komu je poslat – jako zánik `home`), ves zmizí z `homes`.
 */
function goneHome(s: JourneyState, villageId: string): void {
  for (const m of s.members) if (memberHomeId(s, m) === villageId) m.status = 'fallen';
  const rest = { ...s.homes };
  delete rest[villageId];
  if (Object.keys(rest).length > 0) s.homes = rest;
  else delete s.homes;
}

/**
 * Po ztrátách (Úloha 1 – Ztráty): hlouček bez živých zmizí i s padlými – nikdo se nevrací, události
 * nejsou; co o jeho mapě výprava věděla, jde rodu (tam jeho cesta skončila). Skupina bez hloučků
 * zmizí. Skupina, ve které padl vojvoda, stojí či jde dál a hráč ji řídí (groups.md – bod 7,
 * Rozhodnutí plánu 12). Výprava bez skupin končí, neběží-li lov (`settleDone`).
 */
function afterLosses(s: JourneyState, out: TickOut): void {
  const alive = new Set(s.members.filter((m) => m.status === 'active').map((m) => m.group));
  // hlouček se stádem nezmizí – stojí bez pasáka (Úloha 13 plánu 2026-12-08-captives-forest-herds)
  for (const a of s.animals ?? []) alive.add(a.group);
  // vůz bez vozky stojí, kde zůstal (groups.md – doplnění 10. 12. 2026)
  for (const c of s.carts ?? []) alive.add(c.group);
  const dead = s.groups.filter((g) => !alive.has(g.id));
  if (dead.length > 0) {
    const shared = new Set<string>();
    for (const g of dead) {
      if (shared.has(cellKey(g.cell))) continue;
      shared.add(cellKey(g.cell));
      shareKnowledge(s, g.cell, out);
    }
    const gone = new Set(dead.map((g) => g.id));
    s.groups = s.groups.filter((g) => !gone.has(g.id));
    s.members = s.members.filter((m) => !gone.has(m.group));
    const kept = s.parties.filter((p) => s.groups.some((g) => g.party === p.id));
    // skupina posla zmizela – svolání a žádost o pomoc se vrátí nedoručené
    messengersGone(
      s,
      s.parties.filter((p) => !kept.includes(p)),
      out,
    );
    s.parties = kept;
    dropLostCarts(s);
    keepHerd(s);
  }
  settleDone(s, out);
}

/**
 * Konec výpravy (plán 2026-11-22-hunting – Rozhodnutí 1): `done`, až nemá skupiny ani lov – lov
 * výpravu drží, dokud honci nedojdou domů, i když lidé jsou doma nebo padli; výprava jen s lovem
 * (bez lidí) skončí s ním. Konec ohlásí `everyoneHome`; boje skupin, které ještě běží, skončí
 * a napadené výpravy dostanou propuštění (`abandonFights`). Skončenou výpravu nic nezmění. `back` –
 * lidé posledního hloučku, který došel domů (toulce do `away-ends` – `finishGroup`).
 */
function settleDone(s: JourneyState, out: TickOut, back: readonly JourneyMember[] = []): void {
  if (journeyFinished(s) || s.parties.length > 0 || s.hunt !== undefined) return;
  abandonFights(s, out);
  s.phase = 'done';
  everyoneHome(s, out, false, back);
}

/**
 * Výprava končí (poslední hlouček doma, nebo už nikdo nežije, a lov neběží) – každá domovská ves
 * (`homeVillageIds` – Úloha B9) dostane
 * `away-ends` bez `personIds`: od začátku dalšího dne je doma každý, kdo je pryč s touto výpravou
 * (plán 2026-11-14 – Review Focus 2; návrh Clauda). Kryje i lidi, které hráč přidal záměrem
 * přijatým těsně před koncem výpravy, na který už krok nedojde (`musterExpedition` je ve vsi
 * poslal pryč dřív, než výprava skončila) – nikdo tak nezůstane `away: journey` bez běžící výpravy.
 */
function everyoneHome(
  s: JourneyState,
  out: TickOut,
  othersOnly = false,
  back: readonly JourneyMember[] = [],
): void {
  const day = s.day + 1;
  // každá domovská ves (Úloha B9); po zániku `home` jen ostatní
  for (const villageId of homeVillageIds(s)) {
    if (othersOnly && villageId === s.home.villageId) continue;
    // toulce lidí posledního hloučku (archery.md – Pravidla 6.19; plán luku – Úloha 5a)
    const quivers = quiversHome(back.filter((m) => memberHomeId(s, m) === villageId));
    out.events.push({
      villageId,
      day,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body: {
        kind: 'away-ends',
        refId: s.id,
        untilDay: day,
        ...(carriesPlague(s.plagueUntil, day) ? { plague: true as const } : {}),
        ...(quivers ? { quivers } : {}),
      },
    });
  }
}

/**
 * Zajatci hloučku `g`, který došel domů (do vsi věznitele – `finishGroup`), z výpravy neodejdou:
 * stojí na jeho místě v nové skupině (id z `nextId`, `arrivedTick` = takt) – hráč je může vést dál,
 * jinak po `JOURNEY.waitDays` jdou domů sami (`releaseIdleCaptives`; Úloha 4 plánu
 * 2026-12-08-captives-forest-herds – do Úlohy 7, dům pro zajatce, jiná možnost není).
 */
function standCaptives(s: JourneyState, g: JourneyGroup): void {
  const captives = s.members.filter((m) => m.group === g.id && isCaptive(m));
  if (captives.length === 0) return;
  const party: JourneyParty = { id: s.nextId++, phase: 'out', arrivedTick: s.tick };
  const group = standingGroup(s.nextId++, party.id, g.cell, g.pos);
  s.parties.push(party);
  s.groups.push(group);
  for (const m of captives) m.group = group.id;
}

/**
 * Šelmy (lord-control.md – Nebezpečí, bod 3; expeditions.md – Co platí dál; Rozhodnutí 9): stojí-li
 * hlouček na začátku dne v hustém lese (`MARCH_FOREST` pod jeho místem), losuje se (`predatorDay`
 * – jen hlouček s nejvýš `predatorGroupMax` živými, proud podle id hloučku) podle zvěře mapy
 * (`wildlifeOfMap` – stav vsi na mapě; ves čte jako `discover`, žádnou další). Zraněný dostane
 * `wounded` a `woundedDay`, zabitý je `fallen` (`afterLosses`); ves dostane `journey-casualty`.
 */
function predators(s: JourneyState, ctx: TickContext, out: TickOut): void {
  let hit = false;
  // ukryté v budově šelmy nenapadnou (groups.md, řádek 45 – „nikdo je neuvidí ani nenapadne“)
  gatherMissing(
    s.groups.filter((g) => g.inside === undefined),
    (g) => {
      const grid = gridOf(g.cell, s.day, ctx);
      if ((grid.flags[marchCellAt(grid, g.pos)]! & MARCH_FOREST) === 0) return;
      const map = ctx.world.landscapeOf(g.cell);
      if (map === null) throw new MissingData([{ ...g.cell }], []);
      const villageId = mapHostId(map);
      const village = villageId === undefined ? null : ctx.world.villageAt(villageId, s.day);
      if (villageId !== undefined && village === null) throw new MissingData([], [villageId]);
      const members = s.members.filter((m) => m.group === g.id);
      const hits = predatorDay({
        members,
        inForest: true,
        wildlife: wildlifeOfMap(map, village),
        seed: s.seed,
        day: s.day,
        group: g.id,
      });
      for (const h of hits) {
        const m = members[h.index]!;
        if (h.outcome === 'dead') m.status = 'fallen';
        else {
          m.wounded = true;
          m.woundedDay = s.day;
        }
        // zajatec – jeho ves (kupec bez domova nic; Úloha 4)
        const villageId = personVillageId(s, m);
        if (villageId === null) continue;
        out.events.push({
          villageId,
          day: s.day,
          ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
          body: {
            kind: 'journey-casualty',
            journeyId: s.id,
            personId: m.ref.personId,
            outcome: h.outcome,
            by: h.by,
          },
        });
      }
      if (hits.length > 0) hit = true;
    },
  );
  if (hit) afterLosses(s, out);
}

/**
 * Složení skupiny `party` pro tempo (`marchSpeed`) – živí ze všech jejích hloučků; stádo nevede.
 * Voli vozů skupiny jdou jako stádo (tempo spřežení – groups.md, bod 26; Úloha B2, návrh Clauda).
 */
function paceOf(s: JourneyState, party: number): GroupPace {
  const groups = new Set(s.groups.filter((g) => g.party === party).map((g) => g.id));
  const pace: GroupPace = {
    onFoot: 0,
    riders: 0,
    woundedOnFoot: 0,
    herd: cartOxen(s, groups) + headsIn(s, groups),
  };
  for (const m of s.members) {
    if (m.status !== 'active' || !groups.has(m.group)) continue;
    if (m.mounted) pace.riders++;
    else if (m.wounded) pace.woundedOnFoot++;
    else pace.onFoot++;
  }
  return pace;
}

/** Metry louky, které skupina `party` ujde za takt (`marchSpeed` jejích živých – `moveGroups`). */
function partyStepM(s: JourneyState, party: number): number {
  const run = messengerPace(s.parties.find((p) => p.id === party));
  return (marchSpeed(paceOf(s, party), s.day) * run) / TICKS_PER_SECOND;
}

/**
 * Kde a kdy hlouček vyrazil po současném úseku mapy – pro scénu, která stavy dostává po kolech
 * workeru a jinak neví, kdy se stojící hlouček rozjel (journey.md – Scéna vsi; Martin 18. 11. 2026:
 * „zezačátku jde hrozně pomalu“): začátek úseku (`leg.points[0]`) a poslední takt, kdy tam ještě
 * stál – takt stavu bez taktů chůze po úseku (ušlé metry louky ÷ krok skupiny `partyStepM`). Null –
 * stojí, úsek ještě nemá, nebo po něm ještě nešel.
 */
export function groupSetOut(s: JourneyState, g: JourneyGroup): { tick: number; pos: Pos } | null {
  const leg = g.leg;
  if (g.arrived || leg === null || !(leg.walkedM > 0)) return null;
  const stepM = partyStepM(s, g.party);
  if (!(stepM > 0)) return null;
  const start = leg.points[0]!;
  return { tick: s.tick - Math.round(leg.walkedM / stepM), pos: { x: start.x, z: start.z } };
}

/**
 * Kde hlouček `g` byl na konci taktu `at`, když jeho poloha `pos` je z konce taktu `now` ≥ `at` –
 * stejně jako `groupSetOut`: zpět po současném úseku mapy o kroky skupiny (`partyStepM`). Stojí,
 * úsek nemá, nebo `at` není dřív – kde je; v taktu `at` ještě před současným úsekem (přešel okraj,
 * úsek se spočetl znovu) – začátek úseku. Nárok na cizí stádo bez pasáka podle polohy z fakt
 * (`giveHerd` – plán 2026-12-08-captives-forest-herds, Úloha 14).
 */
export function groupPosAt(s: JourneyState, g: JourneyGroup, now: number, at: number): Pos {
  const leg = g.leg;
  const stepM = partyStepM(s, g.party);
  if (g.arrived || leg === null || !(now > at) || !(stepM > 0)) return { x: g.pos.x, z: g.pos.z };
  return marchProgress(leg, leg.walkedM - (now - at) * stepM);
}

/**
 * Pohyb hloučků o jeden takt jako u vojska (`moveGroups` – lord-control.md, Pohyb): metry louky
 * tempem nejpomalejšího ze skupiny (`marchSpeed` ze všech živých skupiny na začátku pohybu – jen
 * jezdci × 1,5, sníh × 0,75) po úseku mapy, brány jsou v míru otevřené (mřížka pochodu je zavírá
 * jen v boji). Hlouček stojí, když dojde do cíle nebo dál nemá kudy; „Přes okraj“ (`crossing`)
 * končí vstupem na mapu cíle – hlouček stojí, kde na ni vstoupil. Hlouček skupiny, která se vrací,
 * po dojetí domů skončí (`finishGroup`); domů se cíl neposouvá (`settleGoal` – kdo domů nedojde,
 * nedošel). Nemá-li kudy domů, vrátí se, kudy přišel (Martin 17. 11. 2026 – „Vrátit se, kudy
 * přišla“, `retraceCrossings`); nejde-li ani to, stojí a výprava běží – nový rozkaz, nebo další den
 * znovu (`stuckDay`; návrh Clauda) –, domů se nikdy nepřenese. Po pohybu splynou hloučky téže
 * skupiny, které stojí na stejném místě se shodným cílem; skupina, jejíž hloučky všechny stojí,
 * začne čekat (`arrivedTick`). Znalost map jde rodu při přechodu okrajem (mapa, kterou hlouček opouští) a po dojetí (mapa, na
 * které stojí – po rozhlédnutí). Hloučky skupiny, která pracuje s koňmi (`horseWork`), stojí –
 * rozkaz má cíl zapsaný a vyrazí po ní. Krok, který vede do dohledu hlídky (`patrolStep` –
 * patrols.md, Rozhodnutí plánu 8), hlouček zaplatí, nebo se vrátí: venku bez mincí stojí jako po
 * dojetí, jinak (vlastní lidé, návrat) stojí do dalšího dne (`patrolHeld`) a čekání skupiny venku
 * běží i s ním.
 */
function moveGroups(s: JourneyState, ctx: TickContext, out: TickOut): void {
  const speeds = new Map<number, number>();
  for (const p of s.parties) speeds.set(p.id, partyStepM(s, p.id));
  const parties = new Map(s.parties.map((p) => [p.id, p]));
  const left: GridCell[] = [];
  const stopped: JourneyGroup[] = [];
  for (const g of [...s.groups]) {
    if (g.arrived || g.goal === null) continue;
    // kdo nakládá vůz u dveří lesa, stojí (`loadStep`)
    if (loadingAtDoor(s, g)) continue;
    const party = parties.get(g.party)!;
    if (party.horseWork !== undefined) continue;
    // hlouček zastavený hlídkou to zkusí znovu až další den (`patrolStep`)
    if (g.patrolHeld === s.day) continue;
    const returning = party.phase === 'returning';
    // hlouček s vozem jde jen tudy, kudy vůz smí (groups.md – bod 26)
    const grids = gridForGroup(s, g.id);
    if (!returning) settleGoal(g, s.day, ctx, grids);
    const before = g.cell;
    const start = stepStart(g);
    const speed = speeds.get(party.id)!;
    let step = stepMover(g, g.goal.pos, speed, s.day, ctx, grids);
    if (step === 'stuck' && returning && retraceCrossings(g, g.goal)) {
      step = stepMover(g, g.goal.pos, speed, s.day, ctx, grids);
    }
    // uvízlý návrat stojí, ale nedošel – výprava běží dál
    if (step === 'stuck' && returning) continue;
    // hlídky na cestě kroku: zaplatí, nebo zůstane, kde stál (patrols.md – Rozhodnutí plánu 8)
    const patrol = step === 'stuck' ? 'pass' : patrolStep(s, g, party, start, ctx, out);
    if (patrol === 'held') continue;
    if (patrol === 'stopped') {
      g.arrived = true;
      stopped.push(g);
      continue;
    }
    if (step === 'crossed') left.push(before);
    // ven vede přes okraj jen „Přes okraj“ – hlouček zastaví na mapě cíle; jinak se jde dál
    const across =
      step === 'crossed' &&
      party.phase === 'out' &&
      party.crossing === true &&
      sameCell(g.cell, g.goal.cell);
    if (step === 'moved' || (step === 'crossed' && !across)) continue;
    g.arrived = true;
    if (across) g.goal = { cell: { ...g.cell }, pos: { ...g.pos } };
    if (party.phase === 'returning') finishGroup(s, g, party, out);
    else stopped.push(g);
  }
  for (const cell of left) shareKnowledge(s, cell, out);
  for (const p of s.parties) {
    mergeGroups(s, p.id, (a, b) => a.arrived && b.arrived && samePlace(a, b) && sameGoal(a, b));
  }
  for (const p of s.parties) {
    // hlouček venku zastavený hlídkou stojí – čekání běží i s ním (`patrolHeld`)
    const stands = (g: JourneyGroup): boolean =>
      g.arrived || (p.phase === 'out' && g.patrolHeld !== undefined);
    if (p.arrivedTick === null && s.groups.every((g) => g.party !== p.id || stands(g))) {
      p.arrivedTick = s.tick;
    }
  }
  discover(s, ctx, out);
  journeyTidings(s, ctx, out);
  const shared = new Set<string>();
  // i hlouček, který při dojetí splynul s jiným – stojí na téže mapě
  for (const g of stopped) {
    if (shared.has(cellKey(g.cell))) continue;
    shared.add(cellKey(g.cell));
    shareKnowledge(s, g.cell, out);
  }
}

/** Shodný cíl (políčko i poloha) – hloučky, které tam oba stojí, splynou. */
function sameGoal(a: JourneyGroup, b: JourneyGroup): boolean {
  if (a.goal === null || b.goal === null) return false;
  const [p, q] = [a.goal.pos, b.goal.pos];
  return sameCell(a.goal.cell, b.goal.cell) && p.x === q.x && p.z === q.z;
}

/**
 * Objevování po pohybu (lord-control.md – Co vojvoda vidí; expeditions.md – Co platí dál): na každé
 * cizí mapě si výprava pamatuje stopu a naposled viděné stavby a opevnění (`lookOnMap`) – oči jsou
 * polohy všech hloučků na té mapě; vlastní mapu hráč zná celou – domovská mapa se neukládá. Ves na
 * mapě se čte jako při pohybu (`gridOf`, `villageAt` pro den taktu) – ves bez spočteného dne krok
 * zastaví (`MissingData`). Jiná ves na mapě (stará zanikla, novou založil nováček) – stavby staré
 * vsi k ní nepatří, zůstane jen stopa. Stojí-li na mapě vsi s morem hlouček skupiny, která je venku
 * (pobyt), výjezd mor nese (`plagueUntil`); nese-li ho výjezd a ves na mapě mor nemá, přinese jí ho
 * – událost `journey-plague` jednou za výjezd (`plagueTo`; plán nákaz 2026-12-04, Dluhy). Ves rodu
 * ve válce, která skupinu spatří, varuje (`journeyAlarmStep` – Úloha B5).
 */
function discover(s: JourneyState, ctx: TickContext, out: TickOut): void {
  if (journeyFinished(s)) return;
  const parties = new Map(s.parties.map((p) => [p.id, p]));
  const maps = new Map<string, { cell: GridCell; eyes: Pos[]; stays: boolean }>();
  for (const g of s.groups) {
    // z budovy (dům, hustý les) ven nevidí a ves na mapě nenavštěvuje (Úloha 10 plánu
    // 2026-12-08-captives-forest-herds – návrh Clauda)
    if (sameCell(g.cell, s.home.cell) || groupAtHome(s, g) || g.inside !== undefined) continue;
    // stádo bez lidí nevidí ani nepobývá (Úloha 13 plánu 2026-12-08-captives-forest-herds)
    if (herdOnly(s, g)) continue;
    const key = cellKey(g.cell);
    const map = maps.get(key) ?? { cell: g.cell, eyes: [], stays: false };
    map.eyes.push(g.pos);
    map.stays ||= g.arrived && parties.get(g.party)?.phase === 'out';
    maps.set(key, map);
  }
  gatherMissing(maps.entries(), ([key, { cell, eyes, stays }]) => {
    const grid = gridOf(cell, s.day, ctx);
    const land = ctx.world.landscapeOf(cell);
    const villageId = land === null ? undefined : mapHostId(land);
    const village = villageId === undefined ? null : ctx.world.villageAt(villageId, s.day);
    if (villageId !== undefined && village === null) throw new MissingData([], [villageId]);
    // pobyt na mapě vsi s morem – výjezd ho nese domů (disasters.md – Mor; plán nákaz – Úloha 11)
    if (stays && village !== null && villageHasPlague(village)) {
      s.plagueUntil = plagueCarriedUntil(s.plagueUntil, s.day);
    } else if (stays && villageId !== undefined && carriesPlague(s.plagueUntil, s.day)) {
      bringPlague(s, villageId, out);
    }
    const prev = s.seen?.[key];
    const next = lookOnMap(prev, { villageId, village, eyes, grid, day: s.day });
    if (next !== prev) s.seen = { ...s.seen, [key]: next };
  });
}

/**
 * Výjezd s morem stojí na mapě cizí vsi `villageId` (pobyt): ves dostane `journey-plague` s domovskou
 * vsí výjezdu (`journeyBringsPlague` – domácnost ze seedu vsi a dne, zavřená ves nic). Každá ves
 * nejvýš jednou za výjezd (`plagueTo`; `ref` `journey:<id>:plague:<ves>` – opakování po pádu
 * schránka zahodí).
 */
function bringPlague(s: JourneyState, villageId: string, out: TickOut): void {
  if (s.plagueTo?.includes(villageId)) return;
  s.plagueTo = [...(s.plagueTo ?? []), villageId];
  out.events.push({
    villageId,
    day: s.day,
    ref: `journey:${s.id}:plague:${villageId}`,
    body: {
      kind: 'journey-plague',
      journeyId: s.id,
      ...(s.home.name === undefined ? {} : { fromName: s.home.name }),
    },
  });
}

/**
 * Hlouček skupiny, která se vrací, došel domů (lord-control.md – Na místě a návrat; Úloha 1 –
 * Návrat): zbytek jídla jeho živých jde do zásob vsi (`bringFoodHome` – plán 2026-12-06-groups,
 * Úloha B1); domovská ves dostane `away-ends` s jeho živými (`personIds`) – jsou od začátku dalšího
 * dne zase doma (schránka na následující den jako výsledky tažení; `ref` je jedinečný: takt
 * a pořadí v něm), poslední hlouček výpravy bez lovu bez `personIds` (`everyoneHome`) – a hráč
 * upozornění „Bořivoj se vrátil.“ s vůdcem živých lidí hloučku (`partyLeader`; padlý vojvoda mezi
 * nimi není – groups.md, Rozhodnutí plánu 12). Hlouček i jeho lidé ze stavu
 * zmizí, skupina bez hloučků taky; výprava bez skupin končí, neběží-li lov (`settleDone` – jinak
 * skončí s ním). Jen po dojetí domů – uvízlý návrat stojí (`moveGroups`).
 */
function finishGroup(s: JourneyState, g: JourneyGroup, party: JourneyParty, out: TickOut): void {
  // zajatci došli do vsi věznitele – stojí tu dál jako jeho jednotka (Úloha 4, Rozhodnutí plánu 2)
  const captiveCount = captivesOf(s, g);
  standCaptives(s, g);
  const living = s.members.filter((m) => m.group === g.id && m.status === 'active');
  shareKnowledge(s, g.cell, out);
  const cartLoot = journeyCarts(s)
    .filter((c) => c.group === g.id)
    .reduce((sum, c) => sum + (c.lootKg ?? 0), 0);
  const carts = cartsHome(s, g.id);
  // do vsi lidí hloučku (Úloha B9 – po `splitByVillage` jedné)
  const place = groupHome(s, g);
  const home = place.villageId;
  bringFoodHome(s, living, out, carts.foodKg, home);
  const day = s.day + 1;
  // odvedené cizí vozy jsou kořist vsi, kam došly (groups.md, Doplnění 10. 12. 2026)
  if (carts.won.length > 0) {
    out.events.push({
      villageId: home,
      day,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body: { kind: 'cart-won', kinds: carts.won, builtDays: carts.wonBuiltDays },
    });
  }
  // zprávy výpravy domů s lidmi (news.md – Pravidla 1: i návrat je cesta ze vsi do vsi)
  if (living.length > 0) tidingsHome(s, place, day, out);
  // kořist z nájezdů (Úloha B4) – jídlo lidí a vozů hloučku, stádo, odvedení a zajatci
  const prisoners = s.herd?.group === g.id ? (s.herd.prisoners?.length ?? 0) : 0;
  const loot = lootHome(s, g, living, cartLoot, carriesPlague(s.plagueUntil, day), out, home);
  const animals = herdOf(s, g.id);
  // kusy dobytka do stád vsi, kam došly – i cizí (groups.md, řádek 47; Úloha 13)
  animalsHome(s, g, home, out);
  // poslední hlouček bez lovu ohlásí konec výpravy (`settleDone` níž)
  const last = s.hunt === undefined && s.groups.every((x) => x === g);
  // uprchlý zajatec (předání – Úloha 2 plánu 2026-12-08) je doma v zajetí, ne s výpravou
  for (const m of living) {
    if (m.escapee === undefined) continue;
    out.events.push({
      villageId: memberHomeId(s, m),
      day,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body: {
        kind: 'captive-returns',
        role: 'home',
        prisonerId: m.escapee,
        personId: m.ref.personId,
      },
    });
  }
  const back = living.filter((m) => m.escapee === undefined);
  // toulce domů (archery.md – Pravidla 6.19): ves je po dobu pryč neměnila
  const quivers = quiversHome(back);
  if (!last && back.length > 0) {
    out.events.push({
      villageId: home,
      day,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body: {
        kind: 'away-ends',
        refId: s.id,
        untilDay: day,
        personIds: back.map((m) => m.ref.personId),
        ...(carts.cartIds.length > 0 ? { cartIds: carts.cartIds } : {}),
        ...(carriesPlague(s.plagueUntil, day) ? { plague: true as const } : {}),
        ...(quivers ? { quivers } : {}),
      },
    });
  }
  const leader = partyLeader(living);
  if (leader) {
    out.notices.push({
      playerId: s.playerId,
      kind: 'journey-returned',
      payload: returnPayload(
        s,
        g,
        living,
        leader,
        { loot, animals, prisoners, carts: carts.won.length },
        captiveCount,
      ),
      gameDay: s.day,
    });
  }
  s.members = s.members.filter((m) => m.group !== g.id);
  s.groups = s.groups.filter((x) => x !== g);
  if (!s.groups.some((x) => x.party === party.id)) s.parties = s.parties.filter((p) => p !== party);
  settleDone(s, out, last ? back : []);
}

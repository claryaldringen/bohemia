import type { WorldClock } from '../calendar';
import type { NewVillageEvent } from '../village/core/inbox';
import { cloneData } from '../village/core/clone';
import type { PersonRef } from '../village/types';
import type { GridCell } from '../village/people/world-grid';
import type {
  CampaignAttack,
  CampaignGroup,
  CampaignIntent,
  CampaignJourneyCommand,
  CampaignMember,
  CampaignNotice,
  CampaignPlace,
  CampaignReturnReason,
  IntentBody,
  CampaignState,
  CampaignStep,
  CampaignTarget,
  CampaignVillage,
  CampaignWorld,
} from './campaign-types';
import { meetsPatrol } from './patrol-fight';
import { deserterHomeDay, deserters, starving } from './desertion';
import { commandFighter, settleFighters } from './battle';
import {
  carriesPlague,
  plagueCarriedUntil,
  villageHasPlague,
} from '../village/disasters/plague-carriers';
import { slipAway } from './rout';
import { noLoot, raidChronicle, type CampaignReturn, type RaidResult } from './raid-apply';
import { MARCH_GRID_VERSION } from './march-grid';
import { marchSpeed, type GroupPace } from './march';
import {
  missingMaps,
  replanLegs,
  retraceCrossings,
  sendGroup,
  settleGoal,
  stepMover,
} from './movement';
import { WAR } from './rules-war';
import type { KnowledgeOut, SeenCell } from './seen';
import {
  discoveredSeen,
  lookAtTarget,
  lookOut,
  recordsKnowledge,
  seenKnowledge,
  targetSeenOf,
} from './campaign-knowledge';
import { frostDay } from './season';
import { npcIntents, npcLeader } from './npc-commander';
import { setGroupOrder } from './orders';
import { absentTicks, dayOfTick, TICKS_PER_SECOND } from './ticks';
import {
  alarmEnded,
  alarmVillage,
  armyEyes,
  isAlarmIntent,
  isDefenderIntent,
  isSurrenderIntent,
  isWarned,
  sightAlarms,
  type AlarmIntentBody,
} from './alarm';
import type { AlarmVillage } from './alarm-types';
import { applyDefenderAlarm, decideAlarms, notePresence } from './alarm-steward';
import { lordHomeAt } from './lord-home';
import { catchMessengers, moveMessengers, recallMessengers } from './messenger';
import { catchFlights, flightFoodDay, moveFlights, settleFlights } from './evacuation';
import {
  cellKey,
  MissingData,
  sameCell,
  tickContext,
  villageEvent,
  type TickContext,
  type TickOut,
  stampNotices,
} from './campaign-tick';
import {
  battleFieldOf,
  capturedPrisoners,
  leaveBattle,
  post,
  raidHeader,
  raidTick,
  reportRaid,
  sameRef,
  targetOnMap,
} from './raid';

// Tažení po taktech (plán 2026-11-03 – rozhodnutí 12, Úloha 6.5): čistá funkce výchozího stavu,
// seedu a záznamu záměrů s číslem taktu. Takt po taktu: denní krok (jídlo, mráz) na začátku
// nového dne, záměry taktu podle `seq`, pak fáze (pochod, nájezd, návrat). Výsledek nezávisí na
// tom, po jakých kouscích taktů se počítá – stav je JSON a takt čte jen stav, záměry a svět.
// Jen det-math (`domain/war/**`): tažení počítá worker i web.

/** Vstup nového tažení (vyslání – Ú6.6): muži stojí ve shromaždišti, skupiny podle `member.group`. */
export interface NewCampaign {
  id: string;
  /** Válka tažení; na hlídku bez běžící války null (`CampaignState.warId`). */
  warId: string | null;
  seed: number;
  /** Takt vyslání – tažení se počítá od dalšího. */
  tick: number;
  playerId: string;
  leaderName: string;
  commander: PersonRef;
  deputy: PersonRef | null;
  assembly: CampaignVillage;
  /** Ves, nebo hlídka (`patrol` – plán 2026-12-05-patrols, Úloha 12). */
  target: CampaignTarget;
  members: CampaignMember[];
  foodKg: number;
  liveCommand: boolean;
  /** Přepadení bez opovědi (kronika nájezdu). */
  ambush?: boolean;
  /** Domovské vsi mužů – kam jdou hloučky po rozpadu (`CampaignState.homes`). */
  homes?: Record<string, CampaignPlace>;
  /** Rod vůdce – komu patří znalost z tažení (`CampaignState.houseId`). */
  houseId?: string;
}

/**
 * Výchozí stav tažení ve shromaždišti (fáze `assembling`); úseky vzniknou po současné mřížce
 * pochodu (`marchGridVersion`).
 */
export function newCampaign(input: NewCampaign, clock: WorldClock): CampaignState {
  const groupIds = [...new Set(input.members.map((m) => m.group))].sort((a, b) => a - b);
  const groups: CampaignGroup[] = groupIds.map((id) => ({
    id,
    order: 'follow-leader',
    cell: { ...input.assembly.cell },
    pos: { ...input.assembly.pos },
    goal: null,
    route: [],
    leg: null,
    arrived: true,
    crossings: [],
  }));
  return {
    id: input.id,
    warId: input.warId,
    seed: input.seed,
    tick: input.tick,
    day: dayOfTick(input.tick, clock),
    throughDay: dayOfTick(input.tick + 1, clock) - 1,
    phase: 'assembling',
    playerId: input.playerId,
    leaderName: input.leaderName,
    commander: { ...input.commander },
    deputy: input.deputy ? { ...input.deputy } : null,
    assembly: structuredClone(input.assembly),
    target: structuredClone(input.target),
    members: structuredClone(input.members),
    groups,
    marchGridVersion: MARCH_GRID_VERSION,
    supplies: { foodKg: input.foodKg },
    loot: { foodKg: 0, herd: 0 },
    captives: [],
    liveCommand: input.liveCommand,
    ...(input.ambush ? { ambush: true as const } : {}),
    ...(input.homes ? { homes: structuredClone(input.homes) } : {}),
    discovered: [],
    ...(input.houseId === undefined ? {} : { houseId: input.houseId }),
    returnReason: null,
  };
}

/** Skončené tažení se už nepočítá. */
export function campaignFinished(state: CampaignState): boolean {
  return state.phase === 'done';
}

/**
 * Dopočte tažení z `state` do taktu `toTick` (včetně). Záměry s taktem nejvýš `state.tick`
 * (v minulosti) a cizí záměry se zahodí – kromě záměrů obránce (`isDefenderIntent`): `alarm-*` dává
 * majitel varované vsi – nikdy vůdce tažení; ostatní platí přesně ve svém taktu v pořadí `seq`.
 * Chybí-li mapa nebo ves (`waiting`), výsledek je stav na konci posledního celého taktu.
 * S `pauseOnAsk` (worker) skončí i po taktu, ve kterém se varovaná ves zeptala na přítomnost hráče
 * (`askedTick` = takt; `waiting.presence`) – odpověď pak jde na takt dotazu + 2, ne na konec kola
 * (závěrečná recenze, drobný 1). Výsledek pro tytéž záměry je tentýž, jen se počítá po kouscích.
 * Vstupní stav ani záměry nemění.
 */
export function stepCampaign(
  state: CampaignState,
  toTick: number,
  intents: readonly CampaignIntent[],
  world: CampaignWorld,
  options: { pauseOnAsk?: boolean } = {},
): CampaignStep {
  const pending = intents
    .filter(
      (i) =>
        i.tick > state.tick &&
        i.tick <= toTick &&
        isDefenderIntent(i.body) !== (i.byPlayer === state.playerId),
    )
    .sort((a, b) => a.tick - b.tick || a.seq - b.seq);
  const ctx = tickContext(world);
  const villageEvents: NewVillageEvent[] = [];
  const notices: CampaignNotice[] = [];
  const knowledge: KnowledgeOut[] = [];
  const journeyCommands: CampaignJourneyCommand[] = [];
  const attacks: CampaignAttack[] = [];
  const withKnowledge = (): Pick<CampaignStep, 'knowledge' | 'journeyCommands' | 'attacks'> => ({
    ...(knowledge.length > 0 ? { knowledge } : {}),
    ...(journeyCommands.length > 0 ? { journeyCommands } : {}),
    ...(attacks.length > 0 ? { attacks } : {}),
  });
  let current = state;
  let next = 0;
  const upfront = missingMaps(state, world);
  if (upfront.length > 0) {
    return { state, villageEvents, notices, waiting: { cells: upfront, villageIds: [] } };
  }
  while (current.tick < toTick && !campaignFinished(current)) {
    const tick = current.tick + 1;
    let end = next;
    while (end < pending.length && pending[end]!.tick === tick) end++;
    const out: TickOut = { events: [], notices: [] };
    try {
      current = campaignTick(current, tick, pending.slice(next, end), ctx, out);
    } catch (error) {
      if (!(error instanceof MissingData)) throw error;
      return {
        state: current,
        villageEvents,
        notices,
        ...withKnowledge(),
        waiting: { cells: error.cells, villageIds: error.villageIds },
      };
    }
    next = end;
    villageEvents.push(...out.events);
    notices.push(...stampNotices(out.notices, `camp:${current.id}:${tick}`));
    knowledge.push(...(out.knowledge ?? []));
    journeyCommands.push(...(out.journeyCommands ?? []));
    attacks.push(...(out.attacks ?? []));
    if (options.pauseOnAsk && tick < toTick && asksIn(current, tick)) {
      return {
        state: current,
        villageEvents,
        notices,
        ...withKnowledge(),
        waiting: { cells: [], villageIds: [], presence: true },
      };
    }
  }
  return { state: current, villageEvents, notices, ...withKnowledge(), waiting: null };
}

/** Zeptala se v taktu `tick` některá varovaná ves na přítomnost hráče (`askedTick`)? */
function asksIn(s: CampaignState, tick: number): boolean {
  return s.alarm?.villages.some((v) => v.askedTick === tick) ?? false;
}

/**
 * Jeden takt – na kopii stavu (když chybí data, kopie se zahodí). Kopie chrání i stav předchozího
 * taktu a vše, co do něj takt vložil (události a upozornění ven, data ze světa a záměrů). Ruční
 * kopie čistých dat (`cloneData`) je ≈ 5× rychlejší než `structuredClone` (u pochodu 20 tažení byla
 * kopie polovina času smyčky); sdílené odkazy uvnitř stavu rozdělí jako kontrolní bod v JSON – stav
 * sdílí jen záznamy, které se nemění na místě (prázdná `route` bojovníků z `openBattle`, `seenAt`
 * varovaných vsí, `PersonRef` zajatců). Znalost map (`seen`, Úloha 11) se nekopíruje – mění se jen
 * novým objektem (`lookOut`), kopie by s délkou cesty rostla každý takt. Bod bez současné verze
 * mřížky pochodu zahodí na kopii rozjeté úseky skupin, uprchlíků a poslů (`replanLegs` – plán
 * 2026-11-16-dense-forest, Rozhodnutí 9); verze se zapíše, takže jen v prvním taktu.
 */
function campaignTick(
  state: CampaignState,
  tick: number,
  intents: readonly CampaignIntent[],
  ctx: TickContext,
  out: TickOut,
): CampaignState {
  const { seen, ...rest } = state;
  const s: CampaignState = cloneData(rest);
  if (seen) s.seen = seen;
  if (s.marchGridVersion !== MARCH_GRID_VERSION) {
    replanLegs(s, [...(s.alarm?.flights ?? []), ...(s.alarm?.messengers ?? [])]);
    // rozjetý boj: kdo dnes stojí v hustém lese, přejde jednou na nejbližší průchodné místo
    if (s.phase === 'raiding' && s.battle?.outcome === 'ongoing') {
      const groups = new Map(s.groups.map((g) => [g.id, g.pos]));
      settleFighters(s.battle, battleFieldOf(s, ctx).grid, (id) => groups.get(id));
    }
  }
  s.tick = tick;
  const day = dayOfTick(tick, ctx.world.clock);
  s.throughDay = dayOfTick(tick + 1, ctx.world.clock) - 1;
  while (s.day < day) {
    s.day++;
    dailyStep(s, ctx, out);
  }
  for (const intent of intents) applyIntent(s, intent, ctx, out);
  command(s, tick, ctx, out);
  if (npcLeads(s)) {
    // NPC velitel rozhoduje ze stavu na začátku taktu; opevnění cíle musí být načtené
    const field = s.phase === 'raiding' && s.battle ? battleFieldOf(s, ctx) : null;
    syncControl(s);
    for (const body of npcIntents(s, ctx.world, field)) applyBody(s, body, out, true);
  }
  switch (s.phase) {
    case 'assembling':
    case 'done':
      break;
    case 'marching':
      moveGroups(s, ctx);
      if (s.target.patrol) patrolMarch(s, ctx);
      else if (allArrived(s) && s.groups.some((g) => sameCell(g.cell, s.target.cell))) {
        s.phase = 'raiding';
      }
      break;
    case 'raiding':
      raidTick(s, tick, ctx, out, {
        turnBack: (reason) => turnBack(s, reason),
        syncControl: () => syncControl(s),
        lookAtTarget: (eyes) => lookAtTarget(s, eyes, ctx),
      });
      break;
    case 'returning':
    case 'disbanded':
      moveGroups(s, ctx);
      if (allArrived(s)) finish(s, ctx, out);
      break;
  }
  // po pohybu: spatření vesničany (varování – Úloha 2 plánu 2026-11-09), posli (pohyb, chycení –
  // Úloha 5), rozhodnutí správce a NPC (Úloha 11), skupiny uprchlíků (pohyb, dostižení – Úloha 8),
  // pak dny nájezdu a nakonec pohled mužů pro znalost rodu (plán 2026-11-13 – Úloha 11) – vsi na
  // mapách vojska už takt přečetl
  if (s.phase !== 'assembling' && s.phase !== 'done') {
    sightAlarms(s, tick, ctx, out);
    moveMessengers(s, ctx, out);
    catchMessengers(s, ctx, out);
    decideAlarms(s, tick, ctx, out);
    moveFlights(s, ctx, out);
    catchFlights(s, ctx, out);
    watchVillages(s, ctx, out);
    lookOut(s, ctx);
  }
  // boj skončil (výhra, porážka, ústup) – výsledek nájezdu do vsí jednou (Ú6.10)
  reportRaid(s, ctx, out);
  // nájezd skončil (i obratem, rozpadem) – co muži o mapě cíle vědí, jde rodu vůdce (Úloha 11)
  if (state.phase === 'raiding' && s.phase !== 'raiding') shareTarget(s, ctx, out);
  return s;
}

/**
 * Konec nájezdu (Úloha 11): rodu vůdce jde, co muži o mapě cíle vědí – stopa a stavby, jak je viděli
 * (`seen`). Bod bez znalosti map (`recordsKnowledge`) vydá objevená obydlí ze stavu cílové vsi v den
 * taktu (`discoveredSeen` – ves čtená jako v boji); ves, která na mapě už není, ani nic objeveného
 * se nevydá.
 */
function shareTarget(s: CampaignState, ctx: TickContext, out: TickOut): void {
  const seen = recordsKnowledge(s) ? targetSeenOf(s) : discoveredOnTarget(s, ctx);
  if (!seen || (seen.trail.length === 0 && seen.parts.length === 0)) return;
  (out.knowledge ??= []).push({ cell: { ...s.target.cell }, seen });
}

/** Objevená obydlí cílové vsi v den taktu (bod bez znalosti map – `shareTarget`). */
function discoveredOnTarget(s: CampaignState, ctx: TickContext): SeenCell {
  const map = ctx.world.landscapeOf(s.target.cell);
  if (map === null) throw new MissingData([{ ...s.target.cell }], []);
  const here = targetOnMap(s, map) && s.discovered.length > 0;
  const village = here ? ctx.world.villageAt(s.target.villageId, s.day) : null;
  if (here && village === null) throw new MissingData([], [s.target.villageId]);
  return discoveredSeen(s, village);
}

/**
 * Vsi, na jejichž mapě vojsko po taktu stojí (Ú6.7 – war.md, Ves během nájezdu nepracuje). Ves,
 * které vojsko škodí, dostane na každý den, kdy na její mapě stojí, `raid-day` na týž den (bariéra
 * drží ves před tím dnem – ještě ho nespočítala) – až od chvíle, kdy o vojsku ví (`isWarned` –
 * war.md, Varování: „Do té doby lidé pracují dál“), nebo když se na její mapě bojuje (cíl
 * v nájezdu). Signál hrozby `army-seen` jde s varováním (`sightAlarms`). Automatický posel z prošlé
 * vsi (Ú6.7) zmizel – posla posílá hráč nebo správce (plán 2026-11-09 – Úloha 5).
 */
function watchVillages(s: CampaignState, ctx: TickContext, out: TickOut): void {
  const cells = new Map<string, GridCell>();
  for (const g of s.groups) {
    if (!s.members.some((m) => m.group === g.id && m.status === 'active')) continue;
    cells.set(cellKey(g.cell), g.cell);
  }
  for (const cell of cells.values()) {
    const map = ctx.world.landscapeOf(cell);
    if (map === null) throw new MissingData([{ ...cell }], []);
    for (const villageId of map.villageIds) {
      if (ctx.world.villageAt(villageId, s.day) === null) throw new MissingData([], [villageId]);
      if (ctx.world.harmless?.(villageId, s.playerId)) continue;
      const fighting =
        s.phase === 'raiding' && !s.target.patrol && villageId === s.target.villageId;
      if (!fighting && !isWarned(s, villageId, s.tick)) continue;
      const days = (s.raidDays ??= {});
      if (days[villageId] !== s.day) {
        days[villageId] = s.day;
        villageEvent(s, out, villageId, s.day, { kind: 'raid-day', campaignId: s.id });
      }
    }
  }
}

/**
 * Denní krok na začátku herního dne `s.day` (war.md – Pohyb – Zásoby, Zima): mráz venku (ve
 * shromaždišti se muži zotaví), dezerce a jídlo – 1 kg na muže a den. Když jídlo dojde na pochodu,
 * vojsko se obrátí domů (Martin 2. 11. 2026). Živě vedené tažení se samo neobrátí: s jídlem pod
 * cestou domů muži dezertují, a zůstane-li jen vůdce, výprava se rozpadne (war.md – Zásoby tažení:
 * Živé vedení bez rozkazu; Martin 14. 11. 2026). Skupiny uprchlíků na cestě do hradiště jedí ze
 * svých zásob (Úloha 8 plánu 2026-11-09).
 */
function dailyStep(s: CampaignState, ctx: TickContext, out: TickOut): void {
  flightFoodDay(s);
  const outside = s.phase !== 'assembling' && s.phase !== 'done';
  const active = s.members.filter((m) => m.status === 'active');
  for (const m of active) {
    const delta = frostDay(m, outside, s.day);
    m.health += delta.health;
    m.vigor += delta.vigor;
  }
  if (!outside) return;
  const hungry = starving(s, ctx.world);
  desert(s, hungry, ctx.world.clock, out);
  if (hungry && !s.members.some((m) => m.status === 'active' && !sameRef(m.ref, s.commander))) {
    disband(s, out);
  }
  const need = active.length * WAR.foodKgPerManDay;
  const eaten = Math.min(need, s.supplies.foodKg);
  s.supplies.foodKg -= eaten;
  if (eaten < need && s.phase === 'marching') turnBack(s, 'supplies');
}

/**
 * Dezerce nucených a z hladu (war.md – Vojsko; Zásoby tažení: Živé vedení bez rozkazu – `hungry`):
 * dezertér z boje odejde hned (`slipAway`) a jde rovnou domů (Martin 15. 11. 2026 – `sendHome`).
 * Raněný, který na bojišti leží (`down`), neuteče – los ho mine, zůstane, kde padl (závěrečná
 * recenze, drobný 4). Dezertér s příbuznými v cíli cíl varuje – ves dostane signál `army-seen` dřív,
 * než vojsko dorazí (jeden za den, ať se nezdvojí).
 */
function desert(s: CampaignState, hungry: boolean, clock: WorldClock, out: TickOut): void {
  let warns = false;
  const battle = s.battle?.outcome === 'ongoing' ? s.battle : null;
  const gone: CampaignMember[] = [];
  for (const m of deserters(s, hungry)) {
    const f = battle?.fighters.find((x) => x.side === 'attack' && s.members[x.ref] === m);
    if (f?.state === 'down') continue;
    m.status = 'deserted';
    gone.push(m);
    warns ||= m.kin === true;
    if (f && f.state !== 'fled') slipAway(f);
  }
  if (warns) {
    const day = s.day + 1;
    out.events.push({
      villageId: s.target.villageId,
      day,
      ref: `camp:${s.id}:${s.tick}:${out.events.length}`,
      body: { kind: 'threat-signal', signal: { kind: 'army-seen', day: s.day } },
    });
  }
  sendHome(s, gone, clock, out);
}

/**
 * Dezertéři jdou domů hned, ne s koncem tažení (Martin 15. 11. 2026: „Dezertér jde domů hned… k čemu
 * by mu dezerce byla, když by čekal na konec tažení?“): domovská ves dostane den nato `away-ends` –
 * kdo je pryč s tímto tažením, je doma od dne `homeDay` (den dezerce + cesta – `deserterHomeDay`;
 * `endAway` ve vsi). Konec tažení ho už nevrací (`returnOf`). Dezertéři téže vsi se stejným dnem
 * návratu jdou jednou událostí, v pořadí mužů tažení.
 */
function sendHome(
  s: CampaignState,
  gone: readonly CampaignMember[],
  clock: WorldClock,
  out: TickOut,
): void {
  const parties = new Map<
    string,
    { villageId: string; untilDay: number; personIds: number[]; quivers?: Record<string, number> }
  >();
  for (const m of gone) {
    const untilDay = deserterHomeDay(s, m, clock);
    m.homeDay = untilDay;
    const key = `${m.ref.villageId}:${untilDay}`;
    const party =
      parties.get(key) ??
      parties.set(key, { villageId: m.ref.villageId, untilDay, personIds: [] }).get(key)!;
    party.personIds.push(m.ref.personId);
    const q = campaignQuiver(m);
    if (q !== null) (party.quivers ??= {})[String(m.ref.personId)] = q;
  }
  for (const p of parties.values()) {
    post(s, out, p.villageId, {
      kind: 'away-ends',
      refId: s.id,
      untilDay: p.untilDay,
      personIds: p.personIds,
      deserted: true,
      ...(p.quivers ? { quivers: p.quivers } : {}),
    });
  }
}

/**
 * Záměr hráče v taktu – každý jeho záměr je i přítomnost u tažení (war.md – Velení: Hráč odejde
 * od tažení); vrátí-li se, převezme velení od zástupce.
 */
function applyIntent(
  s: CampaignState,
  intent: CampaignIntent,
  ctx: TickContext,
  out: TickOut,
): void {
  // záměr obránce varované vsi – hráč obránce u tažení není
  if (isAlarmIntent(intent.body)) {
    applyAlarm(s, intent.byPlayer, intent.body, intent.tick, ctx, out);
    return;
  }
  // ves cíle se vzdala (Začít znovu obránce) – obránce u tažení není, přítomnost vůdce se nemění
  if (isSurrenderIntent(intent.body)) {
    applyBody(s, intent.body, out, false, intent.byPlayer);
    return;
  }
  if (s.liveCommand) {
    s.presenceTick = intent.tick;
    delete s.absent;
  }
  applyBody(s, intent.body, out, false);
}

/**
 * Záměr obránce varované vsi (plán 2026-11-09 – Rozhodnutí plánu): posel, útěk, doména a přítomnost
 * jdou společnou cestou s výpravou (`applyDefenderAlarm` – plán 2026-12-06-groups, Úloha B5). Vzdání
 * vojvody (`lord-surrender`) platí jako ostatní jen od hráče, kterému ves patří, a jen když ves
 * o vojsku ví; je přítomnost hráče u hry (`notePresence`) a po vzdání (`alarmEnded` – Úloha 5b)
 * už nic nevzdá.
 */
function applyAlarm(
  s: CampaignState,
  byPlayer: string,
  body: AlarmIntentBody,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  if (body.kind !== 'lord-surrender') {
    applyDefenderAlarm(s, byPlayer, body, tick, ctx, out);
    return;
  }
  const v = alarmVillage(s, body.village);
  if (!v || v.owner.playerId !== byPlayer || !isWarned(s, v.villageId, s.tick)) return;
  notePresence(v, tick);
  if (alarmEnded(s, v.villageId)) return;
  // vzdání vojvody (plán 2026-11-14 – Rozhodnutí plánu 5); druhé vzdání téhož taktu neprojde –
  // vojsko už jde domů
  const lordId = yieldingLord(s, v, ctx);
  if (lordId !== null) yieldLord(s, lordId, ctx, out);
}

/**
 * Smí hráč vzdát vojvodu vsi `v` (plán 2026-11-14 – Rozhodnutí plánu 5)? Jen v cíli tažení, dokud
 * nájezd není rozhodnutý (`raidDay`; vojsko ještě nejde domů), se skupinou s aktivním mužem na mapě
 * cíle (`armyEyes`) a s vojvodou doma (`lordHomeAt` – ne posel, uprchlík ani zajatec tažení), který
 * v boji nepadl (padlý je ve stavu vsi až do výsledku nájezdu). Vrací číslo vojvody, jinak null.
 * Vlastníka varované vsi a „ves ví“ hlídá `applyAlarm`; pohled obránce (Úloha 8 – zda jde vzdát)
 * je ověří sám. Chybí-li data, takt čeká (`MissingData`).
 */
export function yieldingLord(s: CampaignState, v: AlarmVillage, ctx: TickContext): number | null {
  const lordId = v.owner.lordId;
  if (lordId === undefined || v.villageId !== s.target.villageId) return null;
  if (s.raidDay !== undefined || (s.phase !== 'marching' && s.phase !== 'raiding')) return null;
  if (!armyEyes(s).some((e) => sameCell(e.cell, s.target.cell))) return null;
  const fell = s.battle?.fighters.some((f) => f.side === 'defend' && f.ref === lordId && f.killed);
  if (fell === true) return null;
  return lordHomeAt(s, v.villageId, v.owner, ctx) ? lordId : null;
}

/**
 * Vzdání vojvody (war.md – Hráč ve vsi a mimo ni; plán 2026-11-14 – Rozhodnutí plánu 5): nájezd
 * končí – vojvoda je zajat vždy (volba ke vzdaným `surrendered` se ho netýká), vojsko se obrátí domů
 * (`'yielded'`) a odnese jen to, co už vzalo (`s.loot`). V boji ho zajme výsledek boje téhož taktu
 * (`BattleState.lordYielded` → `raidResultOf` v `reportRaid`). Bez boje (vojsko na mapě cíle ještě
 * pochoduje) dostane ves výsledek nájezdu jen se zajatým vojvodou a ves shromaždiště zápis do
 * kroniky jako po boji. Ve vsi dál cesta zajetí: `away captive`, formální správce, výkupné.
 */
function yieldLord(s: CampaignState, lordId: number, ctx: TickContext, out: TickOut): void {
  if (s.battle) {
    s.battle.lordYielded = lordId;
    turnBack(s, 'yielded');
    return;
  }
  const village = ctx.world.villageAt(s.target.villageId, s.day);
  if (village === null) throw new MissingData([], [s.target.villageId]);
  const result: RaidResult = {
    ...raidHeader(s),
    fallen: [],
    wounded: [],
    led: [],
    captured: [lordId],
    captorVillageId: s.assembly.villageId,
    loot: noLoot(),
    pitsFound: [],
  };
  s.raidDay = s.day;
  // zajatý vojvoda z vsi s morem – vojsko mor nese (bez boje ves nevyplenilo – nákaza jen k nim)
  if (villageHasPlague(village)) s.plagueUntil = plagueCarriedUntil(s.plagueUntil, s.day);
  post(s, out, s.target.villageId, { kind: 'raid-result', result });
  post(s, out, s.assembly.villageId, {
    kind: 'chronicle',
    event: raidChronicle(s.day + 1, result, { fallen: 0, wounded: 0, led: 0, loot: result.loot }),
  });
  s.loot = {
    ...s.loot,
    prisoners: [...(s.loot.prisoners ?? []), ...capturedPrisoners(s, village, [lordId])],
  };
  s.captives.push({ villageId: s.target.villageId, personId: lordId });
  // `shareTarget` se tu nevolá (fáze byla `marching`, ne `raiding`) a nechybí: co muži na mapě cíle
  // za pochodu viděli (`lookOut` → `s.seen`), jde rodu s návratem (`seenKnowledge` ve `finish`),
  // a objevená obydlí bez boje nejsou (`discover` jen v boji) – bod bez znalosti map nemá co vydat
  turnBack(s, 'yielded');
}

/** Úkon tažení od hráče, nebo od NPC velitele (`npc`) – co ve fázi nedává smysl, se zahodí. */
function applyBody(
  s: CampaignState,
  body: IntentBody,
  out: TickOut,
  npc: boolean,
  byPlayer?: string,
): void {
  const leads = npc || s.liveCommand;
  switch (body.kind) {
    case 'set-out':
      if (s.phase !== 'assembling') return;
      s.phase = 'marching';
      for (const g of s.groups) sendGroup(g, s.target);
      chronicle(s, out, s.assembly.villageId, 'set-out');
      return;
    case 'march':
      if (!leads) return;
      if (s.phase === 'raiding' && s.battle && sameCell(body.to.cell, s.target.cell)) {
        commandFighter(s.battle, leaderFighter(s, npc), { goal: body.to.pos });
        return;
      }
      if (s.phase !== 'marching') return;
      for (const g of s.groups) sendGroup(g, body.to);
      return;
    case 'turn-back': {
      // vede-li jiný muž, hráč na tažení vliv nemá (war.md – Velení) – kromě Začít znovu: vůdce
      // odešel ze hry a jeho nájezd končí, ať vede kdokoli; vojsko ve shromaždišti se rozejde domů
      // (pozdější vyražení se zahodí); na zpáteční cestě není co obracet
      const restart = body.restart === true;
      if (!leads && !restart) return;
      const afield = s.phase === 'marching' || s.phase === 'raiding';
      if (afield || (restart && s.phase === 'assembling')) {
        turnBack(s, npc ? (body.reason ?? 'order') : 'order');
        // ves cíle se vzdala (Začít znovu obránce) – připadla vůdci, nájezd končí; kdo ji vzdal
        if (isSurrenderIntent(body) && byPlayer !== undefined) {
          s.yielded = { byPlayer, villageId: s.target.villageId };
        }
      }
      return;
    }
    case 'set-order':
      if (s.phase === 'done' || s.phase === 'disbanded') return;
      setGroupOrder(s, body.group, body.order, body.at ?? null);
      return;
    case 'strike':
      if (s.phase === 'raiding' && s.battle && leads) {
        commandFighter(s.battle, leaderFighter(s, npc), { strike: body.target });
      }
      return;
    case 'choose-surrendered':
      // jen živé vedení, jen existující skupina a jen než boj skončí
      if (!s.liveCommand || !s.groups.some((g) => g.id === body.group)) return;
      if (s.phase === 'done' || s.phase === 'disbanded' || s.raidDay !== undefined) return;
      s.surrendered = body.choice;
      return;
    case 'presence':
      return;
    case 'plunder':
      // jen NPC velitel: silné opevnění nenapadne a drží ves mimo útočiště (war.md – Velení)
      if (!npc || s.phase !== 'raiding' || s.battle?.outcome !== 'ongoing') return;
      s.battle.outcome = 'attackers';
      s.battle.plundered = true;
      return;
  }
}

/** Vede tažení NPC velitel? Velí jiný muž, velitel padl, nebo je hráč pryč a vede zástupce. */
function npcLeads(s: CampaignState): boolean {
  return (s.phase === 'marching' || s.phase === 'raiding') && (!s.liveCommand || s.absent === true);
}

/**
 * Velení (war.md – Velení a příprava tažení; Ú6.12): padne-li nebo je-li zajat velitel, velí zástupce
 * a vede NPC (hráč už vliv nemá); bez zástupce, nebo padne-li i on, se výprava rozpadne. Hráč, který
 * je u živého vedení pryč déle než 1 herní den, předá velení zástupci (po návratu ho převezme);
 * bez zástupce se výprava rozpadne.
 */
function command(s: CampaignState, tick: number, ctx: TickContext, out: TickOut): void {
  if (s.phase === 'assembling' || s.phase === 'done' || s.phase === 'disbanded') return;
  const commander = s.members.find((m) => sameRef(m.ref, s.commander));
  const deputyRef = s.deputy;
  const deputy = deputyRef ? s.members.find((m) => sameRef(m.ref, deputyRef)) : undefined;
  const hasDeputy = deputy?.status === 'active';
  if (commander && (commander.status === 'fallen' || commander.status === 'captive')) {
    if (!hasDeputy) {
      disband(s, out);
      return;
    }
    s.liveCommand = false;
    delete s.absent;
    return;
  }
  if (!s.liveCommand || s.absent) return;
  const since = (s.presenceTick ??= tick);
  if (tick - since <= absentTicks(ctx.world.clock)) return;
  if (hasDeputy) s.absent = true;
  else disband(s, out);
}

/**
 * Rozpad výpravy (war.md – Velení: Rozpad; návrh Clauda): boj končí, lidé jdou domů po hloučcích
 * podle vsí nejkratší cestou, nesou, co mají, a nebojují – jen se brání; ranění jdou s nimi.
 * Hlouček se sejde u skupiny svého prvního muže. Kořist a odvedení dojdou do vsi shromaždiště
 * jako při návratu. Kronika vsí: „Výprava Bořivoje se rozpadla.“, hráčům upozornění.
 */
function disband(s: CampaignState, out: TickOut): void {
  if (s.phase === 'raiding') leaveBattle(s);
  s.phase = 'disbanded';
  delete s.absent;
  const byHome = new Map<string, CampaignMember[]>();
  for (const m of s.members) {
    if (m.status !== 'active') continue;
    byHome.set(m.ref.villageId, [...(byHome.get(m.ref.villageId) ?? []), m]);
  }
  const old = new Map(s.groups.map((g) => [g.id, g]));
  let id = s.groups.reduce((max, g) => Math.max(max, g.id), -1) + 1;
  const groups: CampaignGroup[] = [];
  for (const [villageId, men] of byHome) {
    const from = old.get(men[0]!.group) ?? s.groups[0];
    if (!from) continue;
    const g: CampaignGroup = {
      id: id++,
      order: 'follow-leader',
      cell: { ...from.cell },
      pos: { ...from.pos },
      goal: null,
      route: [],
      leg: null,
      arrived: true,
      // stojí, kde stála skupina jeho prvního muže – její paměť cesty vede sem
      ...(from.crossings ? { crossings: from.crossings.map((c) => structuredClone(c)) } : {}),
    };
    for (const m of men) m.group = g.id;
    sendGroup(g, s.homes?.[villageId] ?? s.assembly);
    groups.push(g);
  }
  s.groups = groups;
  const villages = new Set([...s.members.map((m) => m.ref.villageId), s.assembly.villageId]);
  for (const villageId of villages) chronicle(s, out, villageId, 'disbanded');
  for (const playerId of new Set([s.playerId, ...s.members.map((m) => m.playerId)])) {
    out.notices.push({
      playerId,
      kind: 'campaign-disbanded',
      payload: { campaignId: s.id, leader: s.leaderName },
      gameDay: s.day,
    });
  }
}

/**
 * Kdo v boji poslouchá pokyny: NPC velitel řídí velitele, dokud bojuje, jinak zástupce
 * (`npcLeader`); živé vedení jen hráčova muže. Ostatní útočníci jdou podle rozkazu skupiny.
 */
function syncControl(s: CampaignState): void {
  const b = s.battle;
  if (!b || b.outcome !== 'ongoing') return;
  const id = npcLeads(s) ? (npcLeader(b)?.id ?? null) : s.liveCommand ? b.commander : null;
  for (const f of b.fighters) {
    if (f.side !== 'attack') continue;
    const controlled = f.id === id;
    if (f.controlled === controlled) continue;
    f.controlled = controlled;
    if (!controlled) {
      f.chosen = null;
      f.goal = null;
    }
  }
}

/** Id bojovníka, kterému jde pokyn: u NPC ten, koho řídí (`npcLeader`), jinak velitel tažení. */
function leaderFighter(s: CampaignState, npc: boolean): string {
  if (npc && s.battle) return npcLeader(s.battle)?.id ?? commanderFighter(s);
  return commanderFighter(s);
}

/** Obrat domů ke shromaždišti (rozpad po hloučcích do domovských vsí – `disband`). */
function turnBack(s: CampaignState, reason: CampaignReturnReason): void {
  if (s.phase === 'raiding') leaveBattle(s);
  s.phase = 'returning';
  s.returnReason = reason;
  for (const g of s.groups) sendGroup(g, s.assembly);
}

/**
 * Pochod na hlídku (patrols.md – Vojsko proti hlídce, bod 2): boj začne, jakmile kterýkoli muž
 * vojska stojí v dohledu některého hloučku napadené hlídky (`meetsPatrol`) – i před dojitím všech
 * skupin; došlo-li vojsko na místo a hlídku nevidí (odešla), vrátí se domů.
 */
function patrolMarch(s: CampaignState, ctx: TickContext): void {
  if (meetsPatrol(s, ctx)) s.phase = 'raiding';
  else if (allArrived(s) && s.groups.some((g) => sameCell(g.cell, s.target.cell))) {
    turnBack(s, 'arrived');
  }
}

/** Id bojovníka velitele tažení (pokyny hráče v boji). */
function commanderFighter(s: CampaignState): string {
  const i = s.members.findIndex((m) => sameRef(m.ref, s.commander));
  return `a:${i}`;
}

/**
 * Konec tažení: muži doma (`campaign-return` – kořist a odvedení do vsi shromaždiště), zápis do
 * kronik domovských vsí a upozornění vůdci.
 */
function finish(s: CampaignState, ctx: TickContext, out: TickOut): void {
  reportRaid(s, ctx, out);
  // posli, kteří ještě běží, se vrátí domů, skupiny uprchlíků dojdou – další takty nebudou
  // (Úloha 5, 8)
  recallMessengers(s, ctx, out);
  settleFlights(s, ctx, out);
  // po rozpadu jen muži domů – kronika a upozornění šly už při rozpadu
  const disbanded = s.phase === 'disbanded';
  s.phase = 'done';
  const homes = [...new Set(s.members.map((m) => m.ref.villageId))];
  const spoils =
    s.loot.detail !== undefined ||
    s.loot.arms !== undefined ||
    (s.loot.people?.length ?? 0) > 0 ||
    (s.loot.prisoners?.length ?? 0) > 0;
  if (spoils && !homes.includes(s.assembly.villageId)) homes.push(s.assembly.villageId);
  for (const villageId of homes) {
    post(s, out, villageId, { kind: 'campaign-return', result: returnOf(s, villageId) });
    if (!disbanded) chronicle(s, out, villageId, 'returned');
  }
  // co muži na cizích mapách viděli, jde rodu vůdce (Úloha 11)
  const seen = seenKnowledge(s);
  if (seen.length > 0) (out.knowledge ??= []).push(...seen);
  if (disbanded) return;
  out.notices.push({
    playerId: s.playerId,
    kind: 'campaign-returned',
    payload: { campaignId: s.id, reason: s.returnReason, ...campaignReturnDetail(s) },
    gameDay: s.day,
  });
}

/**
 * Co řekne upozornění `campaign-returned` kromě důvodu: na koho vojsko šlo (`target` – jméno vsi),
 * kolik mužů vyšlo (`sent`), kolik se vrátilo (`back`), padlí (`fallen`), ranění (`wounded`),
 * zajatí nepřítelem a odvedení lidé (`captives`) a kořist (`loot` – `RaidLoot`). Volitelná pole,
 * starší upozornění je nemají; stav tažení se nemění.
 */
function campaignReturnDetail(s: CampaignState): Record<string, unknown> {
  const back = s.members.filter(
    (m) => m.status === 'active' || (m.status === 'deserted' && m.homeDay === undefined),
  );
  const fallen = s.members.filter((m) => m.status === 'fallen').length;
  const wounded = back.filter((m) => m.status === 'active' && m.wounded).length;
  const captives = (s.loot.people?.length ?? 0) + (s.loot.prisoners?.length ?? 0);
  const loot =
    s.loot.detail || s.loot.arms
      ? { ...structuredClone(s.loot.detail ?? noLoot()), ...s.loot.arms }
      : null;
  return {
    ...(s.target.name === undefined ? {} : { target: s.target.name }),
    sent: s.members.length,
    back: back.length,
    ...(fallen > 0 ? { fallen } : {}),
    ...(wounded > 0 ? { wounded } : {}),
    ...(captives > 0 ? { captives } : {}),
    ...(loot === null ? {} : { loot }),
  };
}

/**
 * Zápis do kroniky vsi přes schránku – na následující den (ves může mít dnešek spočítaný; výsledky
 * tažení jdou do vsi vždy den nato – rozhodnutí 13). `ref` je jedinečný: takt a pořadí v něm.
 */
function chronicle(
  s: CampaignState,
  out: TickOut,
  villageId: string,
  step: 'set-out' | 'returned' | 'disbanded',
): void {
  const day = s.day + 1;
  villageEvent(s, out, villageId, day, {
    kind: 'chronicle',
    event: { day, kind: 'campaign', step, leader: s.leaderName },
  });
}

/**
 * Návrat do vsi `villageId`: její muži zpět (ne zajatí; ne dezertéři, kteří šli domů hned –
 * `homeDay`, `sendHome`), ranění, padlí vesničané, kořist; nese-li vojsko mor, i příznak `plague`.
 */
function returnOf(s: CampaignState, villageId: string): CampaignReturn {
  const mine = s.members.filter((m) => m.ref.villageId === villageId);
  const home = villageId === s.assembly.villageId;
  return {
    campaignId: s.id,
    back: mine
      .filter((m) => m.status === 'active' || (m.status === 'deserted' && m.homeDay === undefined))
      .map((m) => m.ref.personId),
    wounded: mine
      .filter((m) => m.status === 'active' && m.wounded)
      .map((m) => ({ personId: m.ref.personId, day: m.woundedDay ?? s.day })),
    fallen: mine.filter((m) => m.status === 'fallen' && !m.line).map((m) => m.ref.personId),
    ...(home && (s.loot.detail || s.loot.arms)
      ? { loot: { ...structuredClone(s.loot.detail ?? noLoot()), ...s.loot.arms } }
      : {}),
    ...quiversOfCampaign(mine),
    ...(home && s.loot.people?.length ? { people: structuredClone(s.loot.people) } : {}),
    ...(home && s.loot.prisoners?.length ? { prisoners: structuredClone(s.loot.prisoners) } : {}),
    // vojsko s morem ho přinese domů v den návratu (`post` – následující den)
    ...(carriesPlague(s.plagueUntil, s.day + 1) ? { plague: true as const } : {}),
  };
}

/** Šípy v toulci muže tažení s lukem a neplným toulcem; jinak null (bez luku, nebo plný). */
function campaignQuiver(m: CampaignMember): number | null {
  const bow = m.hasBow ?? m.line;
  if (!bow || m.quiver === undefined || m.quiver >= WAR.archery.quiver) return null;
  return m.quiver;
}

/** Toulce vracejících se mužů `mine` (`CampaignReturn.quivers`) – jen neplné, chybí = plný. */
function quiversOfCampaign(mine: readonly CampaignMember[]): Pick<CampaignReturn, 'quivers'> {
  const out: Record<string, number> = {};
  for (const m of mine) {
    const q = campaignQuiver(m);
    if (
      q !== null &&
      (m.status === 'active' || (m.status === 'deserted' && m.homeDay === undefined))
    )
      out[String(m.ref.personId)] = q;
  }
  return Object.keys(out).length > 0 ? { quivers: out } : {};
}

function allArrived(s: CampaignState): boolean {
  return s.groups.every((g) => g.arrived);
}

/** Složení skupiny pro tempo; stádo kořisti jde se skupinou velitele (návrh Clauda). */
function paceOf(s: CampaignState, g: CampaignGroup): GroupPace {
  const pace: GroupPace = { onFoot: 0, riders: 0, woundedOnFoot: 0, herd: 0 };
  for (const m of s.members) {
    if (m.group !== g.id || m.status !== 'active') continue;
    if (m.mounted) pace.riders++;
    else if (m.wounded) pace.woundedOnFoot++;
    else pace.onFoot++;
  }
  // po rozpadu jde stádo s hloučkem do vsi shromaždiště (tam patří kořist)
  const herdMan =
    s.phase === 'disbanded'
      ? s.members.find((m) => m.status === 'active' && m.ref.villageId === s.assembly.villageId)
      : s.members.find((m) => sameRef(m.ref, s.commander));
  const herdGroup = herdMan?.group ?? s.groups[0]?.id;
  if (g.id === herdGroup) pace.herd = s.loot.herd;
  return pace;
}

/**
 * Pohyb skupin o jeden takt: metry louky tempem skupiny (`marchSpeed` ÷ takty za sekundu) po
 * úseku mapy. Konec úseku na okraji = přechod na sousední mapu (zbytek taktu se nevyužije), konec
 * úseku v cíli = skupina stojí. Skupina bez mužů, nebo která nemá kudy, stojí. Před úsekem k cíli
 * se cíl v neprůchodné buňce posune na nejbližší dosažitelné místo (`settleGoal`) – domů ne (návrat
 * a rozpad: kdo domů nedojde, nedošel). Nemá-li skupina kudy domů, vrátí se, kudy přišla (Martin
 * 17. 11. 2026 – „Vrátit se, kudy přišla“, `retraceCrossings`); nejde-li ani to, stojí, ale doma
 * není (`arrived` zůstane – tažení neskončí) a další den to zkusí znovu (`stuckDay`; návrh Clauda –
 * na zpáteční cestě rozkaz není) – domů se nikdy nepřenese.
 */
function moveGroups(s: CampaignState, ctx: TickContext): void {
  const home = s.phase === 'returning' || s.phase === 'disbanded';
  for (const g of s.groups) {
    if (g.arrived || g.goal === null) continue;
    const pace = paceOf(s, g);
    if (pace.onFoot + pace.riders + pace.woundedOnFoot === 0) {
      g.arrived = true;
      continue;
    }
    if (!home) settleGoal(g, s.day, ctx);
    const speed = marchSpeed(pace, s.day) / TICKS_PER_SECOND;
    let step = stepMover(g, g.goal.pos, speed, s.day, ctx);
    if (step === 'stuck' && home && retraceCrossings(g, g.goal)) {
      step = stepMover(g, g.goal.pos, speed, s.day, ctx);
    }
    if (step === 'arrived' || (step === 'stuck' && !home)) g.arrived = true;
  }
}

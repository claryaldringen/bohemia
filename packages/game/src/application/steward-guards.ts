import type { GridCell } from '../domain/village/people/world-grid';
import { isAdult } from '../domain/village/people/people';
import type { VillageState } from '../domain/village/types';
import {
  cleanPatrolSettings,
  expeditionRecruit,
  INTENT_LEAD_TICKS,
  STEWARD_CLOSURE,
  stewardGuardSpots,
  tickOfMs,
  upgradeJourney,
  type JourneyCommand,
  type JourneyRecruit,
} from '../domain/war';
import {
  commandParty,
  journeyHome,
  musterExpedition,
  type ExpeditionDeps,
  type ExpeditionRefusal,
} from './expedition';
import type { JourneyRepository } from './journeys';
import type { PlayerLock } from './locks';
import { eachIsolated } from './world-task-failures';

// Správce zavírá ves hlídkami (patrols.md – Pravidla 10, Rozhodnutí plánu 11; plán
// 2026-12-05-patrols – Úloha 7). Simulace vsi jen rozhodne, že správce hlídky chce, nebo je odvolává
// (`VillageState.stewardGuards` – `plagueGateStep`); úloha světa ve workeru (`runWorldTasks`) je pošle
// jako výpravu držitele vsi (`musterExpedition` – rozkaz Jdi sem, pak záměr `patrol` s úplným
// uzavřením a `bySteward`) a pošle domů (`commandParty` – Domů). Ves pak zavře a otevře hlídka
// (`patrol-closure` – step-journeys.ts).

/** Port: vsi, jejichž správce chce hlídky nebo je odvolává (souhrn `stewardGuards`), podle id. */
export interface StewardGuardVillages {
  list(): Promise<string[]>;
}

export interface StewardGuardsDeps extends ExpeditionDeps {
  journeys: Pick<
    JourneyRepository,
    'activeIn' | 'checkpoint' | 'create' | 'addIntent' | 'intentsAfter' | 'onCell'
  >;
  guardVillages: StewardGuardVillages;
  /** Zámek držitele vsi – jako akce hráče ve webu; worker nečeká (zamčený hráč – příští kolo). */
  locks: Pick<PlayerLock, 'tryRun'>;
}

/**
 * Co úloha ve vsi udělala: vyslala `sent` hlídačů, nebo poslala domů `recalled` hlídačů správce;
 * `refused` – proč první hlídač nevyšel (návrat z `musterExpedition`, `commandParty`).
 */
export interface StewardGuardsResult {
  villageId: string;
  sent: number;
  recalled: number;
  refused?: ExpeditionRefusal | 'recruits';
}

/**
 * Úloha světa (worker 1× za minutu – `runWorldTasks`): u vsí se `stewardGuards` (`guardVillages`) –
 * chce-li zapnutý správce hlídky a žádného hlídače venku nemá (ani na cestě,
 * ani v záměru), pošle po jednom dospělém na každý výstup vsi k okraji mapy (`stewardGuardSpots`)
 * jako výpravu držitele vsi (správce cizí vsi jen řídí – výprava je držitelova, jako každá akce ve
 * vsi; návrh Clauda); nechce-li je, pošle jeho hlídače, kteří jsou venku, domů. Vrací vsi, ve kterých
 * něco poslala nebo zkusila.
 */
export async function stepStewardGuards(
  deps: StewardGuardsDeps,
  input: { nowMs: number },
): Promise<StewardGuardsResult[]> {
  const now = new Date(input.nowMs);
  const results: StewardGuardsResult[] = [];
  await eachIsolated(deps.guardVillages.list(), async (villageId) => {
    const result = await guardVillage(deps, villageId, now);
    if (result) results.push(result);
  });
  return results;
}

/** Jedna ves úlohy pod zámkem držitele; null – není co dělat, nebo je držitel zamčený. */
async function guardVillage(
  deps: StewardGuardsDeps,
  villageId: string,
  now: Date,
): Promise<StewardGuardsResult | null> {
  const found = await deps.villages.find(villageId);
  if (!found) return null;
  const settlement = await deps.settlements.find(found.settlementId);
  const cell = settlement?.worldCell;
  // odříznutý nováček výpravu nevyšle (`homeOf` – `unreachable`)
  if (!settlement || !cell) return null;
  const playerId = settlement.ownerId;
  const done = await deps.locks.tryRun(playerId, () =>
    guardLocked(deps, { playerId, villageId, cell, now }),
  );
  return done.ran ? done.value : null;
}

/** Ves pod zámkem držitele: čerstvý stav, hlídači venku, vyslání nebo odvolání. */
async function guardLocked(
  deps: StewardGuardsDeps,
  v: { playerId: string; villageId: string; cell: GridCell; now: Date },
): Promise<StewardGuardsResult | null> {
  const { playerId, villageId, cell, now } = v;
  const record = await deps.villages.find(villageId);
  const guards = record?.state.stewardGuards;
  if (!record || !guards) return null;
  // vypnutý správce nové hlídky neposílá, ale ty své odvolá (`plagueGateStep`)
  if (guards.wanted && record.state.steward?.on !== true) return null;
  const posted = await stewardPosted(deps, playerId, villageId);
  if (guards.wanted) {
    if (posted.people.length > 0 || posted.pending) return null;
    return postGuards(deps, { playerId, villageId, state: record.state, cell, now });
  }
  if (posted.people.length === 0) return null;
  const home = await commandParty(deps, {
    playerId,
    villageId,
    people: posted.people,
    command: { kind: 'order', order: { kind: 'home' } },
    now,
  });
  return {
    villageId,
    sent: 0,
    recalled: home.ok ? posted.people.length : 0,
    ...(home.ok ? {} : { refused: home.reason }),
  };
}

/**
 * Hlídači správce venku: živí lidé skupin se značkou `bySteward`, které jsou venku (jdou na místo
 * nebo stojí), a jestli záměr `patrol` správce ještě čeká na krok výpravy (`pending`).
 */
async function stewardPosted(
  deps: StewardGuardsDeps,
  playerId: string,
  villageId: string,
): Promise<{ people: number[]; pending: boolean }> {
  const id = await deps.journeys.activeIn(playerId, villageId);
  const point = id === null ? null : await deps.journeys.checkpoint(id);
  if (id === null || !point) return { people: [], pending: false };
  const s = upgradeJourney(point.state);
  const parties = new Set(
    s.parties.filter((p) => p.bySteward === true && p.phase === 'out').map((p) => p.id),
  );
  const groups = new Set(s.groups.filter((g) => parties.has(g.party)).map((g) => g.id));
  const people = s.members
    .filter((m) => m.status === 'active' && groups.has(m.group))
    .map((m) => m.ref.personId);
  const pending = (await deps.journeys.intentsAfter(id, s.tick)).some(
    (i) => i.body.kind === 'patrol' && i.body.bySteward === true,
  );
  return { people, pending };
}

/**
 * Vyslání hlídačů: místa ke všem výstupům (`stewardGuardSpots` od branky dvorce – `journeyHome`),
 * na každé další člověk z `guardCandidates` rozkazem Jdi sem a hned záměr `patrol` s úplným
 * uzavřením (`STEWARD_CLOSURE`) a `bySteward` – platí, až hlídač stojí. Místo, kam nikdo nedojde,
 * zůstane bez hlídače (návrh Clauda).
 */
async function postGuards(
  deps: StewardGuardsDeps,
  v: { playerId: string; villageId: string; state: VillageState; cell: GridCell; now: Date },
): Promise<StewardGuardsResult> {
  const map = await deps.cells.mapOf(v.cell);
  const gate = journeyHome(v.state, v.cell, map.landscape);
  const spots = stewardGuardSpots(v.state, map.landscape, gate);
  const people = guardCandidates(v.state, v.villageId);
  const result: StewardGuardsResult = { villageId: v.villageId, sent: 0, recalled: 0 };
  for (const [i, pos] of spots.entries()) {
    const personId = people[i];
    if (personId === undefined) break;
    const sent = await musterExpedition(deps, {
      playerId: v.playerId,
      villageId: v.villageId,
      people: [personId],
      command: { kind: 'order', order: { kind: 'go', pos } },
      now: v.now,
    });
    if (!sent.ok) {
      result.refused ??= sent.reason;
      continue;
    }
    if (await queuePatrol(deps, sent.journeyId, v.playerId, personId, v.now)) result.sent++;
  }
  return result;
}

/**
 * Kdo z vsi drží hlídku (návrh Clauda): dospělí, kteří smějí na výpravu (`expeditionRecruit`),
 * bez vojvody; muži napřed, vesničané před muži rodu, pak podle id.
 */
function guardCandidates(state: VillageState, villageId: string): number[] {
  const day = state.lastDay;
  const ready: JourneyRecruit[] = [];
  for (const person of state.people) {
    if (!isAdult(person, day)) continue;
    const recruit = expeditionRecruit(state, person, day, villageId);
    if (typeof recruit !== 'string' && !recruit.lord) ready.push(recruit);
  }
  const rank = (r: JourneyRecruit): number => (r.female ? 2 : 0) + (r.line ? 1 : 0);
  return ready
    .sort((a, b) => rank(a) - rank(b) || a.ref.personId - b.ref.personId)
    .map((r) => r.ref.personId);
}

/**
 * Záměr `patrol` správce hlídači `personId` – takt jako rozkaz `musterExpedition` (teď +
 * `INTENT_LEAD_TICKS`, nejdřív za kontrolním bodem), takže jde po něm. Výprava mezitím skončila –
 * false (hlídač bez nastavení se po `waitDays` vrátí sám).
 */
async function queuePatrol(
  deps: StewardGuardsDeps,
  journeyId: string,
  playerId: string,
  personId: number,
  now: Date,
): Promise<boolean> {
  const point = await deps.journeys.checkpoint(journeyId);
  if (!point) return false;
  const tick = Math.max(tickOfMs(now.getTime(), deps.world), point.state.tick) + INTENT_LEAD_TICKS;
  const body: JourneyCommand = {
    kind: 'patrol',
    people: [personId],
    settings: cleanPatrolSettings(STEWARD_CLOSURE),
    bySteward: true,
  };
  return (await deps.journeys.addIntent(journeyId, { tick, byPlayer: playerId, body })) !== null;
}

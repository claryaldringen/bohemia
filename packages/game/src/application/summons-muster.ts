import { realTimeOfMilliDay } from '../domain/calendar';
import { dismissGuests } from '../domain/vassalage';
import type { PersonRef } from '../domain/village';
import { isInjured } from '../domain/village/people/people';
import type { PersonAway, VillageState } from '../domain/village/types';
import {
  INTENT_LEAD_TICKS,
  tickOfMs,
  upgradeJourney,
  type CampaignVillage,
  type JourneyCommand,
  type JourneyOrder,
  type JourneyRecruit,
} from '../domain/war';
import { recruitOf } from '../domain/war/expedition-people';
import { mountEscort } from '../domain/war/muster';
import { newMusterJourney } from '../domain/war/journey-muster';
import { journeyHome } from './expedition';
import type { MessengerDeps } from './messengers';
import { editVillage } from './player-villages';
import { isIsolated } from './settlements';
import type { VillageRecord } from './villages';

// Svolaní muži jako skupina výpravy (groups.md – body 12, 12d a 12e; plán 2026-12-06-groups –
// Úloha B8). Vazal, který muže vede sám, s nimi vyrazí ve své výpravě k dvorci vsi srazu; NPC
// vojvoda vede muže svého rodu ve výpravě pána, který mu dává rozkazy jen pro celou skupinu
// (`npcLead`). Muži ze služby (vazal je jen poslal) stojí v pánově vsi jako hosté – pán je vezme
// do své výpravy jako své lidi (`leadServiceMen`); ztráty, smrt i návrat jdou do vsi vazala.
// S koncem služby jdou svolaní domů sami (groups.md – 12k; `journey-service.ts`).

/** Hráč, do jehož výpravy svolaní muži přijdou (nová výprava – jeho rod). */
interface MusterJourney {
  playerId: string;
}

type Muster = Extract<JourneyCommand, { kind: 'muster' }>;

/** Místo vsi na mapě světa (dvorec) – odříznutý nováček a sídlo bez místa: null. */
export async function journeyPlaceOf(
  deps: MessengerDeps,
  v: VillageRecord,
): Promise<CampaignVillage | null> {
  const settlement = await deps.settlements.find(v.settlementId);
  if (!settlement || isIsolated(settlement) || !settlement.worldCell) return null;
  const cell = { x: settlement.worldCell.x, y: settlement.worldCell.y };
  const map = await deps.cells.mapOf(cell);
  return { villageId: v.id, name: v.name, cell, pos: journeyHome(v.state, cell, map.landscape) };
}

/**
 * Muži `men` (po vsích) vyrazí jako nová skupina výpravy hráče `to.playerId` k dvorci vsi srazu
 * `targetVillageId`; `npcLead` – člověk, který skupinu vede jako NPC velitel. Kdo doma není nebo je
 * raněný, nejde; číslo, které ve výpravě už má člověk jiné vsi, taky ne (čísla jsou ve výpravě
 * jedinečná – Úloha B9). Lidé jsou pryč s výpravou (`away` `journey`) a vyrazí ráno dne po
 * posledním spočteném dni svých vsí. Běží-li výprava hráče, přijdou do ní záměrem `muster`, jinak
 * vznikne nová s domovem `home` (chybí – ves prvního muže). Doprovod jezdců `escort` (groups.md –
 * 12l) dostane při odchodu volné jezdecké koně své vsi (`mountEscort`, v pořadí `escort`); koně jdou
 * s nimi a po návratu jsou zase volní. Vrací, kdo vyrazil; null –
 * skupina jít nemůže (ves nebo sraz bez místa na mapě světa, souběh výpravy) a nikdo nevyrazil.
 */
export async function musterMen(
  deps: MessengerDeps,
  input: MusterJourney & {
    men: readonly PersonRef[];
    targetVillageId: string;
    npcLead?: PersonRef | null;
    home?: string;
    /** Dny služby svolání – běží od srazu, pak jdou muži domů sami (groups.md – 12k). */
    serviceDays?: number;
    /** Doprovod jezdců z `men` – volní koně vsi v tomto pořadí (groups.md – 12l). */
    escort?: readonly PersonRef[];
  },
): Promise<PersonRef[] | null> {
  const target = await deps.villages.find(input.targetVillageId);
  const to = target ? await journeyPlaceOf(deps, target) : null;
  if (!to) return null;
  const order: JourneyOrder = { kind: 'go', cell: { ...to.cell }, pos: { ...to.pos } };
  const homeId = input.home ?? input.men[0]?.villageId;
  const homeRecord = homeId === undefined ? null : await deps.villages.find(homeId);
  const journeyHomePlace = homeRecord ? await journeyPlaceOf(deps, homeRecord) : null;
  if (!journeyHomePlace) return null;
  const homes: CampaignVillage[] = [];
  const byVillage = new Map<string, number[]>();
  for (const ref of input.men) {
    byVillage.set(ref.villageId, [...(byVillage.get(ref.villageId) ?? []), ref.personId]);
  }
  for (const villageId of byVillage.keys()) {
    const record = await deps.villages.find(villageId);
    const place = record ? await journeyPlaceOf(deps, record) : null;
    if (!place) return null;
    homes.push(place);
  }
  const lead = input.npcLead ?? null;
  const escort = input.escort ?? [];
  return join(deps, input, journeyHomePlace, homes, 0, (villageId) => ({
    pick: (state, day, taken) => {
      const going = (byVillage.get(villageId) ?? []).flatMap((id) => {
        const p = state.people.find((x) => x.id === id);
        if (!p || taken.has(id) || p.away !== undefined || isInjured(p, day)) return [];
        return [p];
      });
      const ids = new Set(going.map((p) => p.id));
      const mount = escort.filter((r) => r.villageId === villageId && ids.has(r.personId));
      mountEscort(
        state,
        day,
        mount.map((r) => r.personId),
      );
      return going.map((p) => recruitOf(state, p, day, villageId));
    },
    command: (recruits) => ({
      kind: 'muster',
      recruits,
      homes,
      order,
      ...(lead && recruits.some((r) => sameRef(r.ref, lead)) ? { npcLead: lead.personId } : {}),
      ...(input.serviceDays !== undefined ? { serviceDays: input.serviceDays } : {}),
    }),
  }));
}

/**
 * Pán vezme muže ze služby `men` – hosty své vsi `villageId` druhu `service` – do své výpravy jako
 * své lidi (groups.md, bod 12: „přijdou do pánovy vsi a vede je pán jako své lidi“): stojí u dvorce
 * jeho vsi a jdou podle rozkazu `order`; ves vazala je má pryč s výpravou (ztráty, smrt i návrat
 * Domů jdou do ní), pánova ves je přestane živit. Kdo hostem té vsi není, se přeskočí. Vrací, kdo
 * šel; null – výprava jít nemůže (ves bez místa na mapě světa, souběh výpravy).
 */
export async function leadServiceMen(
  deps: MessengerDeps,
  input: MusterJourney & { villageId: string; men: readonly PersonRef[]; order: JourneyOrder },
): Promise<PersonRef[] | null> {
  const host = await deps.villages.find(input.villageId);
  // jen pán sám ve své vsi
  if ((await deps.settlements.find(host?.settlementId ?? ''))?.ownerId !== input.playerId) {
    return [];
  }
  const at = host ? await journeyPlaceOf(deps, host) : null;
  if (!host || !at) return null;
  const guests = (host.state.guests ?? []).filter(
    (g) => g.kind === 'service' && input.men.some((r) => sameRef(r, g.ref)),
  );
  const homes: CampaignVillage[] = [];
  for (const villageId of new Set(guests.map((g) => g.ref.villageId))) {
    const record = await deps.villages.find(villageId);
    const place = record ? await journeyPlaceOf(deps, record) : null;
    if (place) homes.push(place);
  }
  const ok = new Set(homes.map((h) => h.villageId));
  const men = guests.filter((g) => ok.has(g.ref.villageId)).map((g) => g.ref);
  if (men.length === 0) return [];
  const joined = await join(deps, input, at, homes, host.state.lastDay, (villageId) => ({
    pick: (state, day, taken) =>
      men.flatMap((ref) => {
        if (ref.villageId !== villageId || taken.has(ref.personId)) return [];
        const p = state.people.find((x) => x.id === ref.personId);
        // jen muž, který je u pána ve službě
        if (p?.away?.kind !== 'service' || p.away.hostVillageId !== input.villageId) return [];
        // služba skončí, kdy by skončila u hosta – pak jde domů sám (groups.md – 12k)
        const until = guests.find((g) => sameRef(g.ref, ref))?.untilDay;
        return [
          {
            ...recruitOf(state, p, day, villageId),
            ...(until !== undefined ? { serviceUntil: until } : {}),
          },
        ];
      }),
    command: (recruits) => ({
      kind: 'muster',
      recruits,
      homes,
      at: { cell: { ...at.cell }, pos: { ...at.pos } },
      order: input.order,
    }),
  }));
  if (joined === null || joined.length === 0) return joined;
  // pánova ves hosty přestane živit – jsou s výpravou
  await editVillage<'gone'>(
    deps.villages,
    input.villageId,
    (state) => {
      dismissGuests(state, 'service', joined, state.lastDay);
      return null;
    },
    'gone',
  );
  return joined;
}

function sameRef(a: PersonRef, b: PersonRef): boolean {
  return a.villageId === b.villageId && a.personId === b.personId;
}

/** Jak se z jedné vsi vybírají lidé a jaký příkaz výpravě dostanou. */
interface JoinPlan {
  pick: (state: VillageState, day: number, taken: ReadonlySet<number>) => JourneyRecruit[];
  command: (recruits: JourneyRecruit[]) => Muster;
}

/**
 * Společné jádro: lidé vybraní po vsích (`plan(villageId).pick`) odejdou s výpravou (`away`
 * `journey` – i muž ze služby), pak jeden záměr `muster` do běžící výpravy hráče, nebo nová výprava
 * s domovem `home`; vyrazí ráno dne po posledním spočteném dni jejich vsí (nejdřív po `fromDay`).
 * Nevyjde-li zápis výpravy, mají zase svou dřívější nepřítomnost (null).
 */
async function join(
  deps: MessengerDeps,
  who: MusterJourney,
  home: CampaignVillage,
  homes: readonly CampaignVillage[],
  fromDay: number,
  plan: (villageId: string) => JoinPlan,
): Promise<PersonRef[] | null> {
  const runningId = await deps.journeys.activeIn(who.playerId, home.villageId);
  const point = runningId === null ? null : await deps.journeys.checkpoint(runningId);
  const running = point ? upgradeJourney(point.state) : null;
  const houseId = running?.houseId ?? (await deps.houses.activeOf(who.playerId))?.id;
  if (houseId === undefined) return null;
  const journeyId = running && runningId !== null ? runningId : deps.newId();
  const recruits: JourneyRecruit[] = [];
  const before = new Map<string, PersonAway | undefined>();
  let lastDay = fromDay;
  for (const village of homes) {
    // čísla lidí jiných vsí výpravy hráče (Úloha B9) i svolaných z dřívějších vsí
    const taken = new Set(
      [...(running?.members ?? []).map((m) => m.ref), ...recruits.map((r) => r.ref)]
        .filter((r) => r.villageId !== village.villageId)
        .map((r) => r.personId),
    );
    // zápis vsi se při souběhu opakuje – výsledek pokusu se převezme až po uložení
    let attempt: {
      day: number;
      picked: JourneyRecruit[];
      away: Map<string, PersonAway | undefined>;
    } = { day: 0, picked: [], away: new Map() };
    const failed = await editVillage<'none'>(
      deps.villages,
      village.villageId,
      (state) => {
        const day = state.lastDay;
        const picked = plan(village.villageId).pick(state, day, taken);
        if (picked.length === 0) return 'none';
        const ids = new Set(picked.map((r) => r.ref.personId));
        const away = new Map<string, PersonAway | undefined>();
        for (const p of state.people) {
          if (!ids.has(p.id)) continue;
          away.set(`${village.villageId}:${p.id}`, p.away);
          p.away = { kind: 'journey', refId: journeyId };
        }
        attempt = { day, picked, away };
        return null;
      },
      'none',
    );
    if (failed !== null) continue;
    recruits.push(...attempt.picked);
    for (const [key, away] of attempt.away) before.set(key, away);
    lastDay = Math.max(lastDay, attempt.day);
  }
  if (recruits.length === 0) return [];
  const command = plan(homes[0]!.villageId).command(recruits);
  const startMs = realTimeOfMilliDay((lastDay + 1) * 1000, deps.world);
  if (running && runningId !== null) {
    const tick = Math.max(tickOfMs(startMs, deps.world), running.tick) + INTENT_LEAD_TICKS;
    const added = await deps.journeys.addIntent(runningId, {
      tick,
      byPlayer: who.playerId,
      body: command,
    });
    if (added !== null) return recruits.map((r) => r.ref);
  } else {
    try {
      const state = newMusterJourney(
        {
          id: journeyId,
          seed: deps.seeds.nextSeed(),
          playerId: who.playerId,
          houseId,
          home,
          startMs,
        },
        command,
        deps.world,
      );
      await deps.journeys.create(state, new Date(startMs));
      return recruits.map((r) => r.ref);
    } catch {
      // souběh – výpravu hráče mezitím založil někdo jiný; lidé zůstanou doma
    }
  }
  await comeBack(deps, before, journeyId);
  return null;
}

/** Lidé, jejichž výprava se nezapsala, mají zase nepřítomnost z doby před ní (`before`). */
async function comeBack(
  deps: MessengerDeps,
  before: ReadonlyMap<string, PersonAway | undefined>,
  journeyId: string,
): Promise<void> {
  const villageIds = new Set([...before.keys()].map((k) => k.slice(0, k.lastIndexOf(':'))));
  for (const villageId of villageIds) {
    await editVillage<'gone'>(
      deps.villages,
      villageId,
      (state) => {
        for (const p of state.people) {
          const key = `${villageId}:${p.id}`;
          if (!before.has(key) || p.away?.kind !== 'journey' || p.away.refId !== journeyId)
            continue;
          const away = before.get(key);
          if (away === undefined) delete p.away;
          else p.away = away;
        }
        return null;
      },
      'gone',
    );
  }
}

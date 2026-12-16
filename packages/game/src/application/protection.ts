import { guardsLegPlan, returnLegDays } from '../domain/vassalage';
import type { PersonRef, VillageState } from '../domain/village';
import { lineCandidates } from '../domain/war';
import { NEGOTIATION } from '../domain/negotiation';
import type { HouseRepository } from './houses';
import { NO_HOUSE } from './negotiate';
import { chronicleHouses, houseName } from './negotiation-chronicle';
import type { NoticeRepository } from './notices';
import { routeStages, type RouteMapDeps } from './nearby';
import { findPlayerVillage } from './player-villages';
import type { SettlementRepository } from './settlements';
import { sendMen, type ShipmentDeps } from './shipments';
import { recordTravelLegs, type TravelRepository } from './travel-legs';
import type { Settlement, WorldCell } from './settlements';
import type { VassalageRepository } from './vassalages';
import type { VillageRecord, VillageRepository } from './villages';

// Ochrana vojskem (vassalage.md – Povinnosti pána: Ochrana vojskem; Martin: „Ano“ – na žádost
// vazala). Vazal požádá o ochranu vsi se vzkazem, pán rozhodne, jestli a koho pošle – muže svého
// rodu. Poslaní muži jsou hosty chráněné vsi (`away` druhu `protection` doma, `VillageState.guests`
// u vazala), živí je chráněná ves a vrátí se, když je pán odvolá (`recallProtection`) nebo dohoda
// skončí (`releaseProtection`, pojistka při dopočtu vsi `releaseEndedProtection`). Nic se
// nevynucuje – žádost pána k ničemu nezavazuje.

export const PROTECTION_REASONS = {
  notVassal: 'Taková dohoda není.',
  notYourVillage: 'Tahle ves vazalovi nepatří.',
  noMen: 'Vyber muže rodu schopné služby.',
  notLineMan: 'Na ochranu smí jen muži rodu schopní služby.',
  messageTooLong: 'Vzkaz je příliš dlouhý.',
  nobody: 'V té vsi nikoho na ochraně nemáš.',
} as const;

export interface ProtectionDeps {
  vassalages: Pick<VassalageRepository, 'byId'>;
  houses: Pick<HouseRepository, 'activeOf' | 'byId'>;
  notices: Pick<NoticeRepository, 'post'>;
  villages: VillageRepository;
  settlements: SettlementRepository;
  shipments: ShipmentDeps;
  /** Dopočítá ves k dnešku před odesláním mužů. */
  prepareVillage: (villageId: string, today: number) => Promise<unknown>;
}

type Result<T> = ({ ok: true } & T) | { ok: false; reason: string };

const fail = (reason: string): { ok: false; reason: string } => ({ ok: false, reason });

/**
 * Odkaz ochrany vsi `villageId` podle dohody `vassalageId` (`away.refId` u mužů); `send` – jedno
 * poslání (`sendTag`): každé poslání z téže vsi má vlastní odkaz, jinak by `sendMen` vzal druhé
 * za opakování prvního a nikoho neposlal. Starší muži mají odkaz bez `send`.
 */
export const protectionRef = (vassalageId: string, villageId: string, send?: string): string =>
  `protection:${vassalageId}:${villageId}${send === undefined ? '' : `:${send}`}`;

/**
 * Poslání mužů `personIds` dne `today` (`protectionRef`): opakování téhož požadavku má týž odkaz
 * (`sendMen` ho nezdvojí), jiné poslání z téže vsi jiný – jeho muži jsou jiní (ti první jsou pryč).
 */
const sendTag = (today: number, personIds: readonly number[]): string =>
  `${today}.${Math.min(...personIds)}`;

/** Dohoda a chráněná ves z odkazu ochrany (`protectionRef`, i s posláním); jiný odkaz – null. */
export function parseProtectionRef(
  refId: string,
): { vassalageId: string; villageId: string } | null {
  const [prefix, vassalageId, villageId, send, ...rest] = refId.split(':');
  if (prefix !== 'protection' || !vassalageId || !villageId || rest.length > 0) return null;
  if (send === '') return null;
  return { vassalageId, villageId };
}

/** Muži vsi na ochraně (doma `away` bez dne návratu) po odkazech ochrany, které splní `match`. */
function guardsByRef(
  state: VillageState,
  match: (refId: string) => boolean,
): Map<string, number[]> {
  const groups = new Map<string, number[]>();
  for (const p of state.people) {
    const ref = p.away?.refId;
    if (p.away?.kind !== 'protection' || p.away.untilDay !== undefined || ref === undefined)
      continue;
    if (!match(ref)) continue;
    groups.set(ref, [...(groups.get(ref) ?? []), p.id]);
  }
  return groups;
}

/** Co potřebuje návrat mužů z ochrany domů (`sendGroupsHome`). */
interface GuardsHomeDeps {
  villages: Pick<VillageRepository, 'find' | 'inbox'>;
  settlements: Pick<SettlementRepository, 'find'>;
  /** Fakta map cesty (dny návratu tempem výprav); chybí – typické mapy. */
  caravans?: RouteMapDeps['caravans'];
  travel?: Pick<TravelRepository, 'record'>;
}

/**
 * Muži vsi `home` (sídlo `place`) z ochran `groups` (odkaz → id lidí) odejdou domů
 * (`sendGuardsHome`): chráněnou ves a trasu k ní určí odkaz. Chráněná ves, která už není, je
 * nepropouští – muži jsou doma hned. `refs` – klíče událostí ochrany (s domovskou vsí: odkaz
 * ochrany sdílejí všechny vsi pána a `ref` schránky je jedinečný napříč vsemi). Vrací počet mužů.
 */
async function sendGroupsHome(
  deps: GuardsHomeDeps,
  input: {
    home: VillageRecord;
    place: Settlement;
    groups: ReadonlyMap<string, readonly number[]>;
    today: number;
    refs: (refId: string) => { leave: string; home: string };
  },
): Promise<number> {
  let men = 0;
  for (const [refId, personIds] of input.groups) {
    const hostId = parseProtectionRef(refId)?.villageId;
    const host = hostId ? await deps.villages.find(hostId) : null;
    const hostPlace = host ? await deps.settlements.find(host.settlementId) : null;
    const refs = input.refs(refId);
    men += personIds.length;
    if (!host) {
      await deps.villages.inbox.post({
        villageId: input.home.id,
        day: input.today,
        ref: refs.home,
        body: { kind: 'away-ends', refId, untilDay: input.today },
      });
      continue;
    }
    const homeCell = input.place.worldCell;
    const hostCell = hostPlace?.worldCell;
    // muži, kteří k chráněné vsi ještě nedošli, ji opustí, až dojdou – jinak by `guests-arrive`
    // přišlo po `guests-leave` a ves by je živila jako hosty navždy
    const ids = new Set(personIds);
    const reached = input.home.state.people
      .filter((p) => ids.has(p.id))
      .reduce((day, p) => Math.max(day, p.away?.atHostFrom ?? day), input.today);
    await sendGuardsHome(deps, {
      hostId: host.id,
      homeId: input.home.id,
      personIds,
      refId,
      leaveDay: reached,
      route:
        homeCell && hostCell
          ? {
              home: homeCell,
              host: hostCell,
              stages: await routeStages(deps, {
                from: homeCell,
                to: hostCell,
                targetVillageId: host.id,
                home: input.home.state,
              }),
            }
          : null,
      today: input.today,
      refs,
    });
  }
  return men;
}

/** Co potřebuje návrat mužů z ochrany s koncem dohody (`releaseProtection`). */
export interface ProtectionReleaseDeps extends GuardsHomeDeps {
  houses: Pick<HouseRepository, 'byId'>;
  settlements: Pick<SettlementRepository, 'find' | 'listActive'>;
  villages: Pick<VillageRepository, 'find' | 'inbox' | 'listBySettlement'>;
}

/** Klíče událostí návratu ochrany `refId` vsi `homeId` s koncem dohody – jednou za dohodu. */
const endedRefs = (refId: string, homeId: string): { leave: string; home: string } => ({
  leave: `protection-ended:${refId}:${homeId}`,
  home: `protection-ended-home:${refId}:${homeId}`,
});

/**
 * Dohoda `vassalageId` skončila (vassalage.md – Formální vypovězení: „muži ve službě se vrátí
 * domů“): muži rodu pána `lordHouseId` ze všech jeho vsí odejdou z ochrany vsí vazala domů jako
 * při odvolání. Opakování nic nezdvojí (klíče událostí jednou za dohodu a ves); co přerušení
 * nestihne, dožene pojistka při dopočtu vsi (`releaseEndedProtection`). Vrací počet mužů.
 */
export async function releaseProtection(
  deps: ProtectionReleaseDeps,
  input: { vassalageId: string; lordHouseId: string; today: number },
): Promise<number> {
  const lord = await deps.houses.byId(input.lordHouseId);
  if (!lord?.playerId) return 0;
  const prefix = `protection:${input.vassalageId}:`;
  let men = 0;
  for (const place of await deps.settlements.listActive(lord.playerId)) {
    for (const home of await deps.villages.listBySettlement(place.id)) {
      const groups = guardsByRef(home.state, (ref) => ref.startsWith(prefix));
      if (groups.size === 0) continue;
      men += await sendGroupsHome(deps, {
        home,
        place,
        groups,
        today: input.today,
        refs: (ref) => endedRefs(ref, home.id),
      });
    }
  }
  return men;
}

/** Co potřebuje pojistka při dopočtu vsi (`releaseEndedProtection`). */
export interface EndedProtectionDeps extends GuardsHomeDeps {
  vassalages: Pick<VassalageRepository, 'byId'>;
}

/**
 * Pojistka při dopočtu vsi `village` (sídlo `settlement`): muži na ochraně podle dohody, která už
 * neběží, odejdou domů jako s koncem dohody (`releaseProtection` – tytéž klíče, nic se nezdvojí).
 * Dožene konec dohody bez návratu – přímé ukončení (odúmrť, konec rodu), přerušení mezi koncem
 * dohody a návratem i muže uvízlé dřív. Bez mužů na ochraně ani dotaz. Vrací počet mužů.
 */
export async function releaseEndedProtection(
  deps: EndedProtectionDeps,
  input: { village: VillageRecord; settlement: Settlement; today: number },
): Promise<number> {
  const all = guardsByRef(input.village.state, (ref) => parseProtectionRef(ref) !== null);
  if (all.size === 0) return 0;
  const ended = new Map<string, number[]>();
  const live = new Map<string, boolean>();
  for (const [refId, personIds] of all) {
    const vassalageId = parseProtectionRef(refId)!.vassalageId;
    if (!live.has(vassalageId)) {
      const v = await deps.vassalages.byId(vassalageId);
      live.set(vassalageId, v !== null && v.endedAt === null);
    }
    if (!live.get(vassalageId)) ended.set(refId, personIds);
  }
  if (ended.size === 0) return 0;
  return sendGroupsHome(deps, {
    home: input.village,
    place: input.settlement,
    groups: ended,
    today: input.today,
    refs: (ref) => endedRefs(ref, input.village.id),
  });
}

/** Živá dohoda, v níž je rod hráče `side`, a druhý rod. */
async function agreementOf(
  deps: Pick<ProtectionDeps, 'vassalages' | 'houses'>,
  input: { playerId: string; vassalageId: string; side: 'lord' | 'vassal' },
): Promise<{ lordId: string; vassalId: string; ownId: string } | null> {
  const own = await deps.houses.activeOf(input.playerId);
  const v = await deps.vassalages.byId(input.vassalageId);
  if (!own || !v || v.endedAt !== null) return null;
  const mine = input.side === 'lord' ? v.lordHouseId : v.vassalHouseId;
  return mine === own.id
    ? { lordId: v.lordHouseId, vassalId: v.vassalHouseId, ownId: own.id }
    : null;
}

/** Je ves `villageId` vsí hráče rodu `houseId`? */
async function villageOfHouse(
  deps: Pick<ProtectionDeps, 'houses' | 'villages' | 'settlements'>,
  houseId: string,
  villageId: string,
): Promise<boolean> {
  const house = await deps.houses.byId(houseId);
  if (!house?.playerId) return false;
  return (await findPlayerVillage(deps, { playerId: house.playerId, villageId })) !== null;
}

/** Vazal požádá pána o ochranu své vsi (upozornění se vzkazem). */
export async function requestProtection(
  deps: ProtectionDeps,
  input: {
    playerId: string;
    vassalageId: string;
    villageId: string;
    message: string;
    today: number;
  },
): Promise<Result<object>> {
  const deal = await agreementOf(deps, { ...input, side: 'vassal' });
  if (!deal) return fail(input.playerId ? PROTECTION_REASONS.notVassal : NO_HOUSE);
  const own = await findPlayerVillage(deps, input);
  if (!own) return fail(PROTECTION_REASONS.notYourVillage);
  const message = input.message.trim();
  if (message.length > NEGOTIATION.messageMaxChars) return fail(PROTECTION_REASONS.messageTooLong);
  const lord = await deps.houses.byId(deal.lordId);
  const vassal = await deps.houses.byId(deal.vassalId);
  if (lord?.playerId && vassal) {
    await deps.notices.post({
      playerId: lord.playerId,
      kind: 'protection-requested',
      payload: {
        vassalageId: input.vassalageId,
        name: await houseName(deps, vassal),
        villageId: own.village.id,
        villageName: own.village.name,
        message: message === '' ? null : message,
      },
      gameDay: input.today,
    });
  }
  return { ok: true };
}

/**
 * Pán pošle muže svého rodu `men` (schopné služby, z vlastních vsí) na ochranu vsi vazala
 * `villageId` – do odvolání. Vazal dostane upozornění.
 */
export async function sendProtection(
  deps: ProtectionDeps,
  input: {
    playerId: string;
    vassalageId: string;
    villageId: string;
    men: readonly PersonRef[];
    today: number;
  },
): Promise<Result<{ sent: number; arrivesDay: number | null }>> {
  const deal = await agreementOf(deps, { ...input, side: 'lord' });
  if (!deal) return fail(PROTECTION_REASONS.notVassal);
  if (!(await villageOfHouse(deps, deal.vassalId, input.villageId))) {
    return fail(PROTECTION_REASONS.notYourVillage);
  }
  const byVillage = new Map<string, number[]>();
  for (const ref of input.men) {
    const list = byVillage.get(ref.villageId) ?? [];
    if (!list.includes(ref.personId)) list.push(ref.personId);
    byVillage.set(ref.villageId, list);
  }
  if (byVillage.size === 0) return fail(PROTECTION_REASONS.noMen);
  for (const [villageId, ids] of byVillage) {
    const own = await findPlayerVillage(deps, { playerId: input.playerId, villageId });
    if (!own) return fail(PROTECTION_REASONS.notLineMan);
    const fit = new Set(lineCandidates(own.village.state, input.today).map((p) => p.id));
    if (ids.some((id) => !fit.has(id))) return fail(PROTECTION_REASONS.notLineMan);
  }
  let sent = 0;
  let arrivesDay: number | null = null;
  for (const [villageId, ids] of byVillage) {
    await deps.prepareVillage(villageId, input.today);
    const result = await sendMen(deps.shipments, {
      fromVillageId: villageId,
      toVillageId: input.villageId,
      personIds: ids,
      kind: 'protection',
      days: null,
      refId: protectionRef(input.vassalageId, input.villageId, sendTag(input.today, ids)),
      today: input.today,
    });
    if (!result.ok) return fail(result.reason);
    sent += ids.length;
    arrivesDay = Math.max(arrivesDay ?? 0, result.arrivesDay);
  }
  const lord = await deps.houses.byId(deal.lordId);
  const vassal = await deps.houses.byId(deal.vassalId);
  const lordName = lord ? await houseName(deps, lord) : null;
  if (vassal?.playerId && lordName !== null) {
    await deps.notices.post({
      playerId: vassal.playerId,
      kind: 'protection-sent',
      payload: { name: lordName, men: sent, villageId: input.villageId },
      gameDay: input.today,
    });
  }
  // zpráva do kroniky vazala (absence.md – Upozornění jen to, na co je potřeba reagovat)
  // `ref` z prvního poslaného muže – každé poslání jiní muži (poslaní jsou pryč)
  const first = input.men[0];
  if (vassal && lordName !== null && first) {
    const ref = `${protectionRef(input.vassalageId, input.villageId)}:sent:${first.villageId}:${first.personId}`;
    await chronicleHouses(deps, [vassal], ref, {
      day: input.today,
      kind: 'protection',
      step: 'sent',
      lord: lordName,
      men: sent,
    });
  }
  return { ok: true, sent, arrivesDay };
}

/**
 * Muži pána z ochrany `refId` ze vsi `homeId` odejdou z chráněné vsi `hostId` domů: ta je dnes
 * propustí (`guests-leave`) a doma jsou za dny cesty tempem výprav (`away-ends` – `returnLegDays`
 * úseků `route.stages` od domova k chráněné vsi; bez trasy – sídlo bez mapy světa – hned). Cesta
 * odvolání pánem (`recallProtection`); `refs` – klíče obou událostí (opakování nic nezdvojí). Noha zpět jde do
 * registru cest (`guardsLegPlan`; plán 2026-12-05-travel-tempo – Úloha 6), končí v den `away-ends`.
 */
export async function sendGuardsHome(
  deps: {
    villages: Pick<VillageRepository, 'inbox'>;
    travel?: Pick<TravelRepository, 'record'>;
  },
  input: {
    hostId: string;
    homeId: string;
    personIds: readonly number[];
    refId: string;
    route: { home: WorldCell; host: WorldCell; stages: readonly number[] } | null;
    today: number;
    /**
     * Den propuštění (chybí – dnes): muži na cestě k chráněné vsi (`away.atHostFrom` po dnešku)
     * dojdou a hned jdou domů – ves je propustí v den příchodu (`guests-arrive` téhož dne je dřív).
     */
    leaveDay?: number;
    refs: { leave: string; home: string };
  },
): Promise<void> {
  const leaveDay = Math.max(input.today, input.leaveDay ?? input.today);
  // domů od propuštění – v zimě sněhem (travel.md – Pravidla 1, sníh); `away-ends` jde dnes, ať
  // muže druhé odvolání nenajde – u hostitele nejedli (`atHostUntil` dnes, před `atHostFrom`)
  const untilDay = leaveDay + (input.route ? returnLegDays(input.route.stages, leaveDay) : 0);
  await deps.villages.inbox.post({
    villageId: input.hostId,
    day: leaveDay,
    ref: input.refs.leave,
    body: {
      kind: 'guests-leave',
      away: 'protection',
      guests: input.personIds.map((personId) => ({ villageId: input.homeId, personId })),
    },
  });
  await deps.villages.inbox.post({
    villageId: input.homeId,
    day: input.today,
    ref: input.refs.home,
    body: { kind: 'away-ends', refId: input.refId, untilDay },
  });
  if (!input.route) return;
  await recordTravelLegs(deps, {
    homeVillageId: input.homeId,
    from: input.route.home,
    to: input.route.host,
    plans: [
      guardsLegPlan({
        refId: input.refId,
        homeVillageId: input.homeId,
        homeDay: untilDay,
        stages: input.route.stages,
        people: input.personIds.length,
      }),
    ],
  });
}

/**
 * Pán odvolá muže z ochrany vsi `villageId`: chráněná ves je dnes propustí (`guests-leave`) a doma
 * jsou za dny cesty tempem výprav (`away-ends` – tytéž úseky jako cesta k chráněné vsi, pozpátku
 * a v zimě sněhem – `returnLegDays`). Vrací, kolik mužů se vrací.
 */
export async function recallProtection(
  deps: ProtectionDeps,
  input: { playerId: string; vassalageId: string; villageId: string; today: number },
): Promise<Result<{ men: number }>> {
  const deal = await agreementOf(deps, { ...input, side: 'lord' });
  if (!deal) return fail(PROTECTION_REASONS.notVassal);
  const host = await deps.villages.find(input.villageId);
  const hostPlace = host ? await deps.settlements.find(host.settlementId) : null;
  if (!host || !hostPlace?.worldCell) return fail(PROTECTION_REASONS.notYourVillage);
  const refId = protectionRef(input.vassalageId, input.villageId);
  // všechna poslání na ochranu té vsi (každé má vlastní odkaz – `protectionRef`)
  const guarding = (ref: string): boolean => {
    const parsed = parseProtectionRef(ref);
    return parsed?.vassalageId === input.vassalageId && parsed.villageId === input.villageId;
  };
  let men = 0;
  for (const place of await deps.settlements.listActive(input.playerId)) {
    for (const home of await deps.villages.listBySettlement(place.id)) {
      const groups = guardsByRef(home.state, guarding);
      if (groups.size === 0) continue;
      men += await sendGroupsHome(
        {
          villages: deps.villages,
          settlements: deps.settlements,
          ...(deps.shipments.caravans ? { caravans: deps.shipments.caravans } : {}),
          ...(deps.shipments.travel ? { travel: deps.shipments.travel } : {}),
        },
        {
          home,
          place,
          groups,
          today: input.today,
          // s posláním a domovskou vsí – `ref` schránky je jedinečný napříč vsemi (druhá ves pána
          // ani druhé poslání by se zahodily)
          refs: (ref) => ({
            leave: `recall:${ref}:${home.id}:${input.today}`,
            home: `recall-home:${ref}:${home.id}:${input.today}`,
          }),
        },
      );
    }
  }
  if (men === 0) return fail(PROTECTION_REASONS.nobody);
  const lord = await deps.houses.byId(deal.lordId);
  const vassal = await deps.houses.byId(deal.vassalId);
  const lordName = lord ? await houseName(deps, lord) : null;
  if (vassal?.playerId && lordName !== null) {
    await deps.notices.post({
      playerId: vassal.playerId,
      kind: 'protection-recalled',
      payload: { name: lordName, villageId: input.villageId },
      gameDay: input.today,
    });
  }
  if (vassal && lordName !== null) {
    await chronicleHouses(deps, [vassal], `${refId}:recalled:${input.today}`, {
      day: input.today,
      kind: 'protection',
      step: 'recalled',
      lord: lordName,
    });
  }
  return { ok: true, men };
}

import { dateOfDayIndex, dayIndexOf } from '../domain/calendar';
import { NEGOTIATION } from '../domain/negotiation';
import { ABSENT_VASSAL } from '../domain/vassalage/rules-absence';
import { messengerDays, type PersonRef } from '../domain/village';
import { tidingsToCarry } from '../domain/village/core/tidings';
import type { GridCell } from '../domain/village/people/world-grid';
import { resolveTidings } from '../domain/world/tidings';
import type { Person, VillageMail } from '../domain/village/types';
import {
  countsRiders,
  escortCandidates,
  lineCandidates,
  lineManStrength,
  nobleLineCandidates,
  recruitOf,
  riderEscorts,
  serviceRiders,
  WAR,
} from '../domain/war';
import { cellDistance } from '../domain/world/placement';
import type { Dialog, DialogRepository } from './dialogs';
import { holdsVillages, type House, type HouseRepository } from './houses';
import { sendMessenger, type MessengerDeps } from './messengers';
import { NO_HOUSE } from './negotiate';
import { chronicleHouses, houseName, type NegotiationVillages } from './negotiation-chronicle';
import type { NoticeRepository } from './notices';
import { findPlayerVillage, firstPlayerVillage } from './player-villages';
import { playerDays, type PlayerTimeDeps } from './player-time';
import type { SettlementRepository } from './settlements';
import { canReceive, sendMen, type ShipmentDeps } from './shipments';
import { musterMen } from './summons-muster';
import type { StewardshipRepository } from './stewardships';
import type { VassalageRepository } from './vassalages';
import type { VillageRecord, VillageRepository } from './villages';
import type { WarRepository } from './wars';
import { eachIsolated, Failures } from './world-task-failures';

// Svolání vazalů do války (vassalage.md – Svolání; Martin 2. 11. 2026: „Stejně jako u dávek, ale
// vazal musí poslat muže schopné vojenské služby, tj. příslušníky svého rodu“). Pán ve válce
// svolá vazaly – svolání (dialog `summons` s počtem mužů, který pán chce, a dny služby) nese ke
// každému vazalovi posel (groups.md – 12h, 28; Úloha B9 – `summonsArrived`); vazal pošle
// domluvené, míň nebo víc mužů rodu (se vzkazem). Splnění hra neposuzuje (groups.md – bod 29;
// Martin 6. 12. 2026: „Jestli tu povinnost považuje hráč za splněnou je přece jen jeho subjektivní
// volba“) – žádné neplnění. Dny služby za herní rok jsou strop, pán smí svolat víckrát, dokud je
// nevyčerpá. Bez odpovědi dialog s koncem války jen propadne. Vazal B smí na svolání pána A svolat
// své vazaly s cílem rovnou u A; jejich muži se počítají do služby B. NPC vazal (povýšený) po
// doručení pošle muže bez dialogu a obešle své vazaly (`answerNpcSummons` – 12h, 12i). Neodpoví-li
// hráč do lhůty, pošle za něj domluvené muže formální správce (absence.md – Povinnosti vazala) –
// `answerAbsentSummons`.

export const SUMMONS_REASONS = {
  notAtWar: 'Svolávat smíš jen ve válce.',
  noVassals: 'Vyber vazaly ke svolání.',
  notYourVassal: 'To není tvůj vazal.',
  noService: 'Vazal službu nedomluvil.',
  exhausted: 'Dny služby na letošek jsou vyčerpané.',
  waiting: 'Svolání už čeká na odpověď.',
  noTarget: 'Muži nemají kam přijít.',
  notFound: 'Takové svolání není.',
  answered: 'Na svolání už jsi odpověděl.',
  warOver: 'Válka už skončila.',
  notLineMan: 'Do služby smí jen muži schopní služby.',
  messageTooLong: 'Vzkaz je příliš dlouhý.',
  ended: 'Vazalství už skončilo.',
  noMessenger: 'Ve vsi není koho poslat jako posla.',
  nobodyHome: 'Nikdo z vybraných mužů už ve vsi není.',
} as const;

/** Tělo dialogu Svolání. */
export interface SummonsBody {
  warId: string;
  /** Strany války – podle nich se pozná její konec. */
  warHouses: [string, string];
  vassalageId: string;
  lordHouseId: string;
  vassalHouseId: string;
  targetVillageId: string;
  /** Kolik mužů pán chce (domluvený počet, nebo co pán zvolil); u `max` domluvený počet. */
  men: number;
  /**
   * Pán chce všechny muže, kdo můžou (groups.md – 12j): NPC vazal přivede všechny schopné služby,
   * hráč-vazal rozhodne sám. Chybí – chce `men`.
   */
  max?: true;
  /** Dny služby tohoto svolání (nejvýš zbytek dní roku). */
  days: number;
  /**
   * Herní den svolání (u svolání, které nese posel, den doručení) – od něj běží lhůta, po které
   * za hráče odpoví správce (absence.md). Starší svolání ho nemají – lhůta běží od 1. 1. roku
   * dialogu.
   */
  openedDay?: number;
  /** Svolání vazala vazala: dialog svolání pána, do jehož služby se muži počítají. */
  forDialogId?: string;
  /** Ves, odkud vyšel posel se svoláním (Úloha B9); chybí – svolání se otevřelo hned. */
  fromVillageId?: string;
  /**
   * Posel jít nemohl (ves bez místa na mapě světa, spící ves) – svolání dorazí po dnech cesty
   * v tento den (`stepSummons`), jako pošta.
   */
  arrivesDay?: number;
  /**
   * Odpověď: kolik mužů vazal poslal (do roku 1350 jezdců – groups.md, 12l) a vzkaz; `steward` – za
   * nepřítomného poslal správce.
   */
  sent?: number;
  /** Doprovod jezdců (do roku 1350) a muži, kteří se nepočítají – do `sent` nepatří (12l). */
  escort?: number;
  /** Vazal zvolil, že muže vede sám (groups.md – 12, 12e; Úloha B8); chybí – muže jen poslal. */
  lead?: true;
  message?: string | null;
  steward?: boolean;
}

/** Den, kdy za hráče odpoví na Svolání správce (absence.md – Povinnosti vazala). */
export function summonsStewardDay(dialog: Pick<Dialog, 'body' | 'year'>): number {
  const opened =
    summonsBody(dialog).openedDay ?? dayIndexOf({ year: dialog.year, month: 1, day: 1 });
  return opened + ABSENT_VASSAL.summonsAnswerDays;
}

/**
 * `offsets` (úloha světa `answerAbsentSummons`): lhůta správce ve dni svolávajícího pána, odpověď
 * ve dni vazala (accounts.md – Posun času v úlohách světa).
 */
export interface SummonsDeps extends NegotiationVillages, PlayerTimeDeps {
  dialogs: Pick<
    DialogRepository,
    | 'openOnce'
    | 'listFor'
    | 'listOpen'
    | 'byId'
    | 'answer'
    | 'openOfKind'
    | 'carriedOfKind'
    | 'reveal'
    | 'patchCarried'
    | 'lapse'
  >;
  vassalages: Pick<VassalageRepository, 'activeOf' | 'byId'>;
  houses: Pick<HouseRepository, 'activeOf' | 'byId'>;
  wars: Pick<WarRepository, 'activeOf' | 'activeBetween'>;
  notices: Pick<NoticeRepository, 'post'>;
  villages: VillageRepository;
  settlements: SettlementRepository;
  shipments: ShipmentDeps;
  /** Vsi, které NPC rod spravuje – v nich žijí jeho muži. */
  stewardships: Pick<StewardshipRepository, 'listByStewardHouse'>;
  /** Dopočítá ves k dnešku před odesláním mužů (jako u Odvodů). */
  prepareVillage: (villageId: string, today: number) => Promise<unknown>;
  /**
   * Posel se svoláním (groups.md – bod 27; Úloha B9 – `sendMessenger`). Bez něj svolání dorazí
   * hned (testy, starší složení).
   */
  messengers?: MessengerDeps;
}

const fail = (reason: string): { ok: false; reason: string } => ({ ok: false, reason });

export function summonsBody(dialog: Pick<Dialog, 'body'>): SummonsBody {
  return dialog.body as unknown as SummonsBody;
}

/** Svolání ještě bez odpovědi – otevřené, nebo ho nese posel. */
const waiting = (d: Pick<Dialog, 'status'>): boolean =>
  d.status === 'open' || d.status === 'carried';

/** Dny služby, které už svolání vazalství `vassalageId` v herním roce `year` vzala. */
function usedDays(all: readonly Dialog[], year: number): number {
  return all
    .filter((d) => d.status !== 'dropped' && d.year === year)
    .reduce((sum, d) => sum + summonsBody(d).days, 0);
}

/** Válka, kterou svolání slouží: vlastní válka rodu, nebo svolání od pána (vazal vazalů). */
async function warFor(
  deps: Pick<SummonsDeps, 'wars' | 'dialogs'>,
  input: { playerId: string; houseId: string; warId: string },
): Promise<SummonsWar | null> {
  const own = (await deps.wars.activeOf(input.houseId)).find((w) => w.id === input.warId);
  if (own) return { warHouses: [...own.houses], forDialog: null };
  const relay = (await deps.dialogs.listOpen(input.playerId)).find(
    (d) =>
      d.kind === 'summons' &&
      summonsBody(d).warId === input.warId &&
      summonsBody(d).vassalHouseId === input.houseId,
  );
  if (!relay) return null;
  const body = summonsBody(relay);
  const war = await deps.wars.activeBetween(body.warHouses[0], body.warHouses[1]);
  return war?.id === input.warId ? { warHouses: body.warHouses, forDialog: relay } : null;
}

/** Strany války svolání a dialog pána, na jehož svolání vazal svolává své vazaly. */
export interface SummonsWar {
  warHouses: [string, string];
  forDialog: Dialog | null;
}

export type SummonResult =
  | {
      ok: true;
      opened: Dialog[];
      skipped: { vassalageId: string; reason: string }[];
      /**
       * Svolání NPC vazalů, která dorazila hned (bez posla) – vstupní bod je splní
       * `answerNpcSummons` (mimo zámek vsi); ostatní splní po doručení úloha světa `stepSummons`.
       */
      npcDialogIds: string[];
    }
  | { ok: false; reason: string };

/**
 * Pán ve válce `warId` svolá vazaly `vassalageIds` do vsi `targetVillageId` (u vazala vazalů cíl
 * u pána, který svolává jeho – `forDialogId`). Každému vazalovi nese svolání posel (`carry`):
 * dialog vznikne na cestě (`carried`) a vazal ho uvidí, až posel dojde (`summonsArrived`). Počet
 * mužů volí pán po každém vazalovi (`men` – groups.md, 12f a 12i), jinak domluvený; dny služby
 * nejvýš zbytek roku, `days` je volitelný menší počet. Vazal s čekajícím svoláním (otevřeným
 * i neseným) nebo vyčerpanými dny se přeskočí; neotevře-li se nic, vrátí důvod prvního.
 */
export async function summonVassals(
  deps: SummonsDeps,
  input: {
    playerId: string;
    warId: string;
    vassalageIds: readonly string[];
    targetVillageId: string;
    days?: number;
    /**
     * Kolik mužů pán chce po vazalství (id → počet, nebo `'max'` – všechny, kdo můžou; groups.md –
     * 12j); chybí – domluvený počet.
     */
    men?: Readonly<Record<string, SummonsMen>>;
    today: number;
  },
): Promise<SummonResult> {
  const lord = await deps.houses.activeOf(input.playerId);
  if (!lord) return fail(NO_HOUSE);
  if (input.vassalageIds.length === 0) return fail(SUMMONS_REASONS.noVassals);
  const war = await warFor(deps, {
    playerId: input.playerId,
    houseId: lord.id,
    warId: input.warId,
  });
  if (!war) return fail(SUMMONS_REASONS.notAtWar);
  let targetVillageId = input.targetVillageId;
  // posli vyjdou ze vsi, kde se muži sejdou; vazal vazalů je posílá ze své vsi (návrh Clauda)
  let fromVillageId: string | null = targetVillageId;
  if (war.forDialog) {
    targetVillageId = summonsBody(war.forDialog).targetVillageId;
    fromVillageId = await seatOf(deps, lord);
  } else if (
    !(await findPlayerVillage(deps, { playerId: input.playerId, villageId: targetVillageId }))
  ) {
    return fail(SUMMONS_REASONS.noTarget);
  }
  if (fromVillageId === null) return fail(SUMMONS_REASONS.noTarget);
  return summonFrom(deps, {
    lord,
    holderPlayerId: input.playerId,
    warId: input.warId,
    war,
    targetVillageId,
    fromVillageId,
    vassalageIds: input.vassalageIds,
    ...(input.days !== undefined ? { days: input.days } : {}),
    ...(input.men ? { men: input.men } : {}),
    today: input.today,
  });
}

/** Kolik mužů pán chce po vazalovi: počet, nebo `'max'` – všechny, kdo můžou (groups.md – 12j). */
export type SummonsMen = number | 'max';

/** Svolání vazalů rodu `lord` – hráče (`summonVassals`) i NPC rodu (`relayNpcSummons`). */
export interface SummonsCall {
  lord: House;
  /** Hráč, který drží dialog NPC vazala (NPC rod hráče nemá) – svolávající nebo jeho svolání. */
  holderPlayerId: string;
  warId: string;
  war: SummonsWar;
  targetVillageId: string;
  /** Ves, odkud vyjdou poslové. */
  fromVillageId: string;
  vassalageIds: readonly string[];
  days?: number;
  men?: Readonly<Record<string, SummonsMen>>;
  today: number;
}

export async function summonFrom(deps: SummonsDeps, call: SummonsCall): Promise<SummonResult> {
  const { lord, war, today } = call;
  const year = dateOfDayIndex(today).year;
  const opened: Dialog[] = [];
  const npcDialogIds: string[] = [];
  const skipped: { vassalageId: string; reason: string }[] = [];
  for (const vassalageId of new Set(call.vassalageIds)) {
    const skip = (reason: string): void => {
      skipped.push({ vassalageId, reason });
    };
    const v = await deps.vassalages.byId(vassalageId);
    if (!v || v.endedAt !== null || v.lordHouseId !== lord.id) {
      skip(SUMMONS_REASONS.notYourVassal);
      continue;
    }
    const service = v.terms.service;
    if (!service || service.men <= 0 || service.days <= 0) {
      skip(SUMMONS_REASONS.noService);
      continue;
    }
    const vassal = await deps.houses.byId(v.vassalHouseId);
    const npc = vassal?.kind === 'npc';
    const seat = vassal ? await seatOf(deps, vassal) : null;
    if (!vassal || vassal.endedAt !== null || (vassal.playerId === null && !npc) || !seat) {
      skip(SUMMONS_REASONS.ended);
      continue;
    }
    const all = await deps.dialogs.listFor(v.id, 'summons');
    if (all.some(waiting)) {
      skip(SUMMONS_REASONS.waiting);
      continue;
    }
    const left = service.days - usedDays(all, year);
    const days = Math.min(left, Math.floor(call.days ?? left));
    if (days <= 0) {
      skip(SUMMONS_REASONS.exhausted);
      continue;
    }
    // klíč podle pořadí svolání vazalství – ze dvou souběžných svolání projde jedno
    const key = `summons:${v.id}:${all.length}`;
    const route = await carry(deps, {
      key,
      vassalageId: v.id,
      fromVillageId: call.fromVillageId,
      toVillageId: seat,
      today,
    });
    if (route.kind === 'nobody') {
      skip(SUMMONS_REASONS.noMessenger);
      continue;
    }
    const asked = call.men?.[v.id];
    const body: SummonsBody = {
      warId: call.warId,
      warHouses: war.warHouses,
      vassalageId: v.id,
      lordHouseId: lord.id,
      vassalHouseId: vassal.id,
      targetVillageId: call.targetVillageId,
      men:
        typeof asked === 'number' && Number.isFinite(asked) && asked >= 1
          ? Math.floor(asked)
          : service.men,
      ...(asked === 'max' ? { max: true as const } : {}),
      days,
      openedDay: today,
      ...(war.forDialog ? { forDialogId: war.forDialog.id } : {}),
      ...(route.kind === 'now' ? {} : { fromVillageId: call.fromVillageId }),
      ...(route.kind === 'days' ? { arrivesDay: route.arrivesDay } : {}),
    };
    // NPC rod hráče nemá – dialog drží svolávající (hned se splní, nikdo ho neuvidí otevřený)
    const dialog = await deps.dialogs.openOnce(key, {
      playerId: vassal.playerId ?? call.holderPlayerId,
      kind: 'summons',
      refId: v.id,
      year,
      body: { ...body },
      ...(route.kind === 'now' ? {} : { status: 'carried' as const }),
    });
    if (!dialog) {
      skip(SUMMONS_REASONS.waiting);
      continue;
    }
    opened.push(dialog);
    if (route.kind !== 'now') continue;
    // NPC vazal (povýšený vesničan i rod pod NPC – hand-over.ts) plní hned
    if (vassal.kind === 'npc') npcDialogIds.push(dialog.id);
    else await announceSummons(deps, dialog, today);
  }
  if (opened.length === 0) return fail(skipped[0]?.reason ?? SUMMONS_REASONS.noVassals);
  return { ok: true, opened, skipped, npcDialogIds };
}

/**
 * Ves rodu, kam dojde posel se svoláním (dvorec vojvody – `House.lord`); rod bez hlavy první ves
 * hráče, NPC rod první ves, kterou spravuje. Žádná – null.
 */
export async function seatOf(
  deps: Pick<SummonsDeps, 'settlements' | 'villages' | 'stewardships'>,
  house: House,
): Promise<string | null> {
  if (house.lord) return house.lord.villageId;
  if (house.playerId !== null) {
    return (await firstPlayerVillage(deps, house.playerId))?.village.id ?? null;
  }
  return (await deps.stewardships.listByStewardHouse(house.id))[0]?.villageId ?? null;
}

/**
 * Jak svolání dorazí: `messenger` – nese ho posel ze vsi `fromVillageId` (dialog na cestě),
 * `days` – posel jít nemůže (`unreachable`), dorazí po dnech cesty jako pošta, `nobody` – ve vsi
 * není koho poslat, `now` – hned (bez portu posla, nebo táž ves).
 */
export type SummonsRoute =
  | { kind: 'now' }
  | { kind: 'messenger' }
  | { kind: 'days'; arrivesDay: number }
  | { kind: 'nobody' };

export async function carry(
  deps: SummonsDeps,
  a: {
    /** Druh zprávy posla: `summons` (výchozí) nebo `help` (žádost o pomoc pánovi). */
    mail?: 'summons' | 'help';
    key: string;
    vassalageId: string;
    fromVillageId: string;
    toVillageId: string;
    today: number;
  },
): Promise<SummonsRoute> {
  const from = await deps.villages.find(a.fromVillageId);
  if (!deps.messengers || !from || a.fromVillageId === a.toVillageId) return { kind: 'now' };
  // den zprávy = den, kdy svolání donese pošta (`VillageMail.day`) – i když posel do výpravy, která
  // skončí dřív, než vyjde (`strandedIntents` → `summonsByPost`)
  const { arrivesDay, fromCell, toCell } = await postDay(deps, from, a.toVillageId, a.today);
  const mail: VillageMail = {
    villageId: a.toVillageId,
    day: arrivesDay,
    ref: a.key,
    body: { kind: a.mail ?? 'summons', vassalageId: a.vassalageId, key: a.key },
  };
  // posel nese zprávy vsi pána (news.md – Pravidla 2; plán zpráv – Úloha 5) i s morem vsi pána
  // a vzdáleností vsí s morem od vazala (news.md – Mor; Úloha 6)
  const tidings = resolveTidings(
    tidingsToCarry(from.state, a.today),
    { villageId: from.id, name: from.name, cell: fromCell },
    { villageId: a.toVillageId, cell: toCell },
  );
  const sent = await sendMessenger(deps.messengers, from, mail, tidings);
  if (sent === 'sent') return { kind: 'messenger' };
  if (sent === 'nobody') return { kind: 'nobody' };
  if (tidings.length > 0) {
    await deps.villages.inbox.post({
      villageId: a.toVillageId,
      day: arrivesDay,
      ref: `${a.key}:tidings`,
      body: { kind: 'tidings', tidings, source: 'messenger' },
    });
  }
  return { kind: 'days', arrivesDay };
}

/**
 * Den, kdy svolání dorazí po dnech cesty (posel jít nemohl): dnes + 1 + dny posla
 * (`messengerDays` – jako pošta) přes políčka mapy světa mezi vsemi; ves bez místa – 1 políčko.
 */
async function postDay(
  deps: Pick<SummonsDeps, 'settlements' | 'villages'>,
  from: VillageRecord,
  toVillageId: string,
  today: number,
): Promise<{ arrivesDay: number; fromCell: GridCell | null; toCell: GridCell | null }> {
  const cellOf = async (village: VillageRecord | null): Promise<GridCell | null> => {
    const cell = village ? (await deps.settlements.find(village.settlementId))?.worldCell : null;
    return cell ? { x: cell.x, y: cell.y } : null;
  };
  const a = await cellOf(from);
  const b = await cellOf(await deps.villages.find(toVillageId));
  const cells = a && b ? Math.max(1, cellDistance(a, b)) : 1;
  return {
    arrivesDay: today + 1 + messengerDays(from.state, { cells }, today + 1),
    fromCell: a,
    toCell: b,
  };
}

/**
 * Svolání došlo vazalovi – hráč dostane upozornění, kolik mužů pán chce a kam (groups.md – 12h);
 * NPC vazal nic (splní ho `stepSummons`). Opakování nic nezdvojí (`ref`).
 */
async function announceSummons(
  deps: Pick<SummonsDeps, 'houses' | 'villages' | 'notices'>,
  dialog: Dialog,
  day: number,
): Promise<void> {
  const body = summonsBody(dialog);
  const vassal = await deps.houses.byId(body.vassalHouseId);
  if (!vassal?.playerId) return;
  const lord = await deps.houses.byId(body.lordHouseId);
  const target = await deps.villages.find(body.targetVillageId);
  await deps.notices.post({
    playerId: vassal.playerId,
    kind: 'summons-open',
    payload: {
      dialogId: dialog.id,
      name: lord ? await houseName(deps, lord) : '',
      men: body.men,
      ...(body.max ? { max: true } : {}),
      // do roku 1350 pán svolává jezdce (groups.md – 12l)
      ...(countsRiders(day) ? { riders: true } : {}),
      targetName: target?.name ?? '',
    },
    gameDay: day,
    ref: `summons-open:${dialog.id}`,
  });
}

/** Porty doručení svolání (`summonsArrived` – krok výpravy). */
export type SummonsArrivalDeps = Pick<
  SummonsDeps,
  'dialogs' | 'houses' | 'wars' | 'vassalages' | 'notices' | 'villages'
>;

/**
 * Posel se svoláním `key` vazalství `vassalageId` došel v den `day` (krok výpravy – událost
 * `summons`; groups.md – 12h): svolání se vazalovi otevře (lhůta správce běží ode dne doručení)
 * a hráč dostane upozornění. Skončila-li mezitím válka nebo dohoda, svolání se jen zavře.
 * `caught` – posla chytili: svolání nedorazí a pán dostane `messenger-caught` (návrh Clauda); smí
 * svolat znovu. Opakované doručení nic nezdvojí (podmíněné `reveal` a `lapse`).
 */
export async function summonsArrived(
  deps: SummonsArrivalDeps,
  input: { vassalageId: string; key: string; day: number; caught?: boolean },
): Promise<void> {
  const dialog = (await deps.dialogs.listFor(input.vassalageId, 'summons')).find(
    (d) => d.key === input.key,
  );
  if (dialog?.status !== 'carried') return;
  const body = summonsBody(dialog);
  if (input.caught) {
    if (!(await deps.dialogs.lapse(dialog.id))) return;
    const lord = await deps.houses.byId(body.lordHouseId);
    if (!lord?.playerId) return;
    const from = body.fromVillageId ? await deps.villages.find(body.fromVillageId) : null;
    await deps.notices.post({
      playerId: lord.playerId,
      kind: 'messenger-caught',
      payload: { villageId: body.fromVillageId ?? '', name: from?.name ?? '', dialogId: dialog.id },
      gameDay: input.day,
      ref: `summons-caught:${dialog.id}`,
    });
    return;
  }
  const war = await deps.wars.activeBetween(body.warHouses[0], body.warHouses[1]);
  const v = await deps.vassalages.byId(body.vassalageId);
  if (war?.id !== body.warId || !v || v.endedAt !== null) {
    await deps.dialogs.lapse(dialog.id);
    return;
  }
  if (!(await deps.dialogs.reveal(dialog.id, { openedDay: input.day }))) return;
  await announceSummons(deps, dialog, input.day);
}

/**
 * Posel se svoláním `key` nevyšel – výprava, do které přišel záměrem, skončila dřív
 * (`strandedIntents`; návrh Clauda): svolání donese pošta v den `arrivesDay` (`stepSummons`), jako
 * když posel jít nemohl. Svolání, které už má den pošty nebo došlo, se nezmění.
 */
export async function summonsByPost(
  deps: Pick<SummonsDeps, 'dialogs'>,
  input: { vassalageId: string; key: string; arrivesDay: number },
): Promise<void> {
  const dialog = (await deps.dialogs.listFor(input.vassalageId, 'summons')).find(
    (d) => d.key === input.key,
  );
  if (dialog?.status !== 'carried' || summonsBody(dialog).arrivesDay !== undefined) return;
  await deps.dialogs.patchCarried(dialog.id, { arrivesDay: input.arrivesDay });
}

/**
 * Úloha světa svolání: svolání, které posel nesl po dnech cesty (`arrivesDay`), dorazí v ten den
 * (ve dni hráče, který dialog drží); otevřená svolání NPC vazalů splní `answerNpcSummons` (pošle
 * muže a obešle své vazaly). Opakování nic nezdvojí.
 */
export async function stepSummons(deps: SummonsDeps, input: { today: number }): Promise<void> {
  const dayOf = playerDays(deps, input.today);
  const failures = new Failures();
  await failures.run(() =>
    eachIsolated(deps.dialogs.carriedOfKind('summons'), async (dialog) => {
      const body = summonsBody(dialog);
      if (body.arrivesDay === undefined || (await dayOf(dialog.playerId)) < body.arrivesDay) {
        return;
      }
      await summonsArrived(deps, {
        vassalageId: body.vassalageId,
        key: dialog.key,
        day: body.arrivesDay,
      });
    }),
  );
  await failures.run(() =>
    eachIsolated(deps.dialogs.openOfKind('summons'), async (dialog) => {
      const vassal = await deps.houses.byId(summonsBody(dialog).vassalHouseId);
      if (vassal?.kind !== 'npc') return;
      const today = await dayOf(dialog.playerId);
      const result = await answerNpcSummons(deps, { dialogId: dialog.id, today });
      // dohoda nebo rod NPC skončily – svolání zmizí, ať se nezkouší každé kolo (konec války zavře
      // svolání `lapseSummons`)
      if (!result.ok && result.reason !== SUMMONS_REASONS.warOver) {
        await deps.dialogs.lapse(dialog.id);
      }
    }),
  );
  failures.throwIfAny();
}

/** Porty, ze kterých se počítají muži rodu schopní služby (jen čtení uložených vsí). */
export interface ServiceMenDeps {
  settlements: Pick<SettlementRepository, 'listActive'>;
  villages: Pick<VillageRepository, 'listBySettlement' | 'find'>;
  stewardships: Pick<StewardshipRepository, 'listByStewardHouse'>;
}

/** Muž rodu schopný služby – do dialogu Svolání (předvyplnění podle výcviku). */
export interface ServiceMan {
  ref: PersonRef;
  name: string | null;
  bornDay: number;
  /** Síla pěšího muže rodu (výcvik) – podle ní se předvyplňuje. */
  strength: number;
  /** Má svého jezdeckého koně – jezdec (groups.md – 12l). */
  rider?: true;
}

/** Muž rodu `p` vsi `village` schopný služby (`ServiceMan`). */
function serviceMan(
  village: Pick<VillageRecord, 'id' | 'state'>,
  p: Person,
  rider: boolean,
): ServiceMan {
  return {
    ref: { villageId: village.id, personId: p.id },
    name: p.name ?? null,
    bornDay: p.bornDay,
    strength: lineManStrength(p, null),
    ...(rider ? { rider: true as const } : {}),
  };
}

/** Vsi hráče (stav uložený). */
export async function playerVillageRecords(
  deps: Pick<ServiceMenDeps, 'settlements' | 'villages'>,
  playerId: string,
): Promise<VillageRecord[]> {
  const out: VillageRecord[] = [];
  for (const settlement of await deps.settlements.listActive(playerId)) {
    out.push(...(await deps.villages.listBySettlement(settlement.id)));
  }
  return out;
}

/** Muži rodu schopní služby ve vsi `village` s příznakem jezdce, `houseId` – NPC rod. */
function villageServiceMen(
  village: Pick<VillageRecord, 'id' | 'state'>,
  today: number,
  houseId: string | null,
): ServiceMan[] {
  const line =
    houseId === null
      ? lineCandidates(village.state, today)
      : nobleLineCandidates(village.state, today, houseId);
  const riders = new Set(serviceRiders(village.state, line, today).map((p) => p.id));
  return line.map((p) => serviceMan(village, p, riders.has(p.id)));
}

/**
 * Muži rodu hráče schopní služby ve všech jeho vsích, nejzdatnější první (při shodě starší ves
 * a nižší id). Stav vsí uložený (nedopočítaný).
 */
export async function serviceMenOf(
  deps: Pick<ServiceMenDeps, 'settlements' | 'villages'>,
  input: { playerId: string; today: number },
): Promise<ServiceMan[]> {
  const out: ServiceMan[] = [];
  for (const village of await playerVillageRecords(deps, input.playerId)) {
    out.push(...villageServiceMen(village, input.today, null));
  }
  return out.sort((a, b) => b.strength - a.strength);
}

/**
 * Muži rodu `house` schopní služby (stav vsí uložený): hráč ze všech svých vsí (`serviceMenOf`),
 * NPC rod ze vsí, které spravuje (`npcServiceMen`); do roku 1350 jen jezdci (groups.md – 12l). Z toho
 * je odhad pána (`serviceEstimate` – groups.md, 12j) a to přivede NPC vazal na maximum.
 */
export async function houseServiceMen(
  deps: ServiceMenDeps,
  house: House,
  today: number,
): Promise<ServiceMan[]> {
  const men =
    house.playerId !== null
      ? await serviceMenOf(deps, { playerId: house.playerId, today })
      : house.kind === 'npc'
        ? await npcServiceMen(deps, house, today, false)
        : [];
  return countsRiders(today) ? men.filter((m) => m.rider) : men;
}

/** Svolaní jedné odpovědi: muži, kteří se počítají (do roku 1350 jezdci), a jejich doprovod. */
interface RidersPick {
  men: PersonRef[];
  /** Doprovod v pořadí koní (napřed první muž každého jezdce, pak druzí… – `mountEscort`). */
  escort: PersonRef[];
}

/**
 * Jezdci s doprovodem ze vsí `villages` (groups.md – 12l; návrh Clauda): jezdci rodu `houseId`
 * (null – rod vsi, jinak NPC rod) – hlava rodu `head` první, pak nejzdatnější; nejvýš `limit`.
 * Každý dostane doprovod ze své vsi (`escortCandidates`, `riderEscorts`): aspoň jednoho muže, jinak
 * nejede, nejvýš 6. Jen čte stav vsí.
 */
function ridersWithEscort(
  villages: readonly Pick<VillageRecord, 'id' | 'state'>[],
  a: { houseId: string | null; head: PersonRef | null; limit: number; today: number },
): RidersPick {
  const riders: ServiceMan[] = [];
  const pools = new Map<string, PersonRef[]>();
  for (const village of villages) {
    const mounted = villageServiceMen(village, a.today, a.houseId).filter((m) => m.rider);
    riders.push(...mounted);
    const skip = new Set(mounted.map((m) => m.ref.personId));
    pools.set(
      village.id,
      escortCandidates(village.state, a.today, a.houseId, skip).map((p) => ({
        villageId: village.id,
        personId: p.id,
      })),
    );
  }
  const isHead = (m: ServiceMan): number => Number(a.head !== null && sameRef(m.ref, a.head));
  riders.sort((x, y) => isHead(y) - isHead(x) || y.strength - x.strength);
  const plan = riderEscorts(riders, pools, (m) => m.ref.villageId, a.limit);
  const escort: PersonRef[] = [];
  for (let i = 0; i < WAR.summons.escort.max; i++) {
    for (const entry of plan) {
      const man = entry.escort[i];
      if (man) escort.push(man);
    }
  }
  return { men: plan.map((e) => e.rider.ref), escort };
}

function sameRef(a: PersonRef, b: PersonRef): boolean {
  return a.villageId === b.villageId && a.personId === b.personId;
}

/** Kdo v dialogu Svolání smí jít (`summonsOffer`): muž rodu, nebo doprovod (`escort`). */
export interface SummonsCandidate extends ServiceMan {
  /** Vesničan – jde jen v doprovodu, do počtu se nepočítá (groups.md – 12g, 12l). */
  escort?: true;
}

/** Nabídka dialogu Svolání hráče-vazala (`summonsOffer`). */
export interface SummonsOffer {
  /** Počítají se jezdci (do roku 1350 – groups.md, 12l). */
  riders: boolean;
  /** Muži rodu (jezdci první, pak nejzdatnější), do roku 1350 i vesničané do doprovodu. */
  candidates: SummonsCandidate[];
  /** Předvybraní (jezdci s doprovodem jako u NPC vazala, chybějící jezdce doplní muži rodu). */
  picked: PersonRef[];
}

/**
 * Co hráč-vazal ve svolání uvidí a co je předvybrané (groups.md – 12g: rozhodne sám; 12l): do roku
 * 1350 muži rodu s příznakem jezdce a vesničané od 16 let do doprovodu; předvybraní jsou jezdci
 * s doprovodem jako u NPC vazala (`ridersWithEscort`) do počtu `men` (`max` – všichni) a chybí-li
 * jezdci, doplní je nejzdatnější muži rodu bez koně (pěšky – návrh Clauda). Po roce 1350 muži rodu,
 * předvybraných nejzdatnějších `men`. Stav vsí uložený.
 */
export async function summonsOffer(
  deps: Pick<ServiceMenDeps, 'settlements' | 'villages'>,
  input: { playerId: string; today: number; men: SummonsMen },
): Promise<SummonsOffer> {
  const line = await serviceMenOf(deps, input);
  const limit = input.men === 'max' ? Infinity : input.men;
  if (!countsRiders(input.today)) {
    return { riders: false, candidates: line, picked: line.slice(0, limit).map((m) => m.ref) };
  }
  const villages = await playerVillageRecords(deps, input.playerId);
  const pick = ridersWithEscort(villages, { houseId: null, head: null, limit, today: input.today });
  const key = (r: PersonRef): string => `${r.villageId}:${r.personId}`;
  const picked = new Set([...pick.men, ...pick.escort].map(key));
  const out = [...pick.men, ...pick.escort];
  let missing = limit - pick.men.length;
  for (const m of line) {
    if (missing <= 0) break;
    if (m.rider || picked.has(key(m.ref))) continue;
    out.push(m.ref);
    picked.add(key(m.ref));
    missing--;
  }
  const escort: SummonsCandidate[] = [];
  for (const village of villages) {
    const skip = new Set(lineCandidates(village.state, input.today).map((p) => p.id));
    for (const p of escortCandidates(village.state, input.today, null, skip)) {
      escort.push({
        ref: { villageId: village.id, personId: p.id },
        name: p.name ?? null,
        bornDay: p.bornDay,
        strength: recruitOf(village.state, p, input.today, village.id).strength,
        escort: true,
      });
    }
  }
  const riders = line.filter((m) => m.rider);
  return {
    riders: true,
    candidates: [...riders, ...line.filter((m) => !m.rider), ...escort],
    picked: out,
  };
}

/** Kolik mužů poslali do služby vazala `houseId` jeho vazalové na svolání `dialogId`. */
async function relayedMen(
  deps: Pick<SummonsDeps, 'vassalages' | 'dialogs'>,
  houseId: string,
  dialogId: string,
): Promise<number> {
  let men = 0;
  for (const v of await deps.vassalages.activeOf(houseId)) {
    if (v.lordHouseId !== houseId) continue;
    for (const d of await deps.dialogs.listFor(v.id, 'summons')) {
      const body = summonsBody(d);
      if (d.status === 'answered' && body.forDialogId === dialogId) men += body.sent ?? 0;
    }
  }
  return men;
}

export type AnswerSummonsResult =
  | { ok: true; sent: number; arrivesDay: number | null; short: boolean }
  | { ok: false; reason: string };

/**
 * Jak vazal na Svolání odpoví (groups.md, bod 12; Martin 6. 12. 2026: „Tam záleží, jestl ivazal jen
 * pošle muže a nebo je sám vede“): `send` – muži přijdou do vsi srazu jako hosté na dny služby a vede
 * je pán jako své lidi (`leadServiceMen`); `lead` – vazal s nimi vyrazí jako vlastní skupina své
 * výpravy k dvorci vsi srazu a řídí ji sám (`musterMen`).
 */
export type SummonsMode = 'send' | 'lead';

/**
 * Vazal odpoví na Svolání: pošle muže `men` (z kterékoli své vsi, jen schopné služby – muže rodu
 * a vesničany od 16 let do doprovodu, 12g) do cílové vsi na dny služby, nebo je vede sám (`mode` –
 * `SummonsMode`, chybí = `send`), a připojí vzkaz. Počítají se muži rodu, do roku 1350 jen jezdci;
 * ostatní jsou doprovod (groups.md – 12l). Míň i víc smí – splnění hra neposuzuje (groups.md, bod 29).
 * Pán dostane upozornění „Ctibor poslal 2 jezdce s 5 muži.“ (`lead` – vede je sám).
 */
export async function answerSummons(
  deps: SummonsDeps,
  input: {
    playerId: string;
    dialogId: string;
    men: readonly PersonRef[];
    message: string | null;
    mode?: SummonsMode;
    today: number;
  },
): Promise<AnswerSummonsResult> {
  const dialog = await deps.dialogs.byId(input.dialogId);
  if (!dialog || dialog.kind !== 'summons' || dialog.playerId !== input.playerId) {
    return fail(SUMMONS_REASONS.notFound);
  }
  if (dialog.status !== 'open') return fail(SUMMONS_REASONS.answered);
  const body = summonsBody(dialog);
  const war = await deps.wars.activeBetween(body.warHouses[0], body.warHouses[1]);
  if (war?.id !== body.warId) return fail(SUMMONS_REASONS.warOver);
  const vassal = await deps.houses.activeOf(input.playerId);
  if (!vassal || vassal.id !== body.vassalHouseId) return fail(SUMMONS_REASONS.notFound);
  const v = await deps.vassalages.byId(body.vassalageId);
  if (!v || v.endedAt !== null) return fail(SUMMONS_REASONS.ended);
  const message = input.message?.trim() ?? '';
  if (message.length > NEGOTIATION.messageMaxChars) return fail(SUMMONS_REASONS.messageTooLong);

  const checked = await classifyMen(deps, input);
  if (!checked.ok) return fail(checked.reason);
  const { byVillage, escort } = checked;
  const lead = input.mode === 'lead' ? { playerId: input.playerId } : undefined;
  return dispatchSummons(
    deps,
    { dialog, body, vassal, byVillage, escort, message, lead },
    input.today,
  );
}

/**
 * Muži, které hráč posílá (Svolání, žádost o pomoc), roztříděni po vsích a na doprovod: muži rodu
 * schopní služby z vlastních vsí; hráč smí poslat i nevycvičené rolníky (12g) – ti jdou v doprovodu
 * a do počtu se nepočítají, stejně jako do roku 1350 muži rodu bez koně (12l).
 */
export async function classifyMen(
  deps: Pick<SummonsDeps, 'settlements' | 'villages'>,
  input: { playerId: string; men: readonly PersonRef[]; today: number },
): Promise<
  | { ok: true; byVillage: Map<string, number[]>; escort: PersonRef[] }
  | { ok: false; reason: string }
> {
  const byVillage = refsByVillage(input.men);
  const riders = countsRiders(input.today);
  const escort: PersonRef[] = [];
  for (const [villageId, ids] of byVillage) {
    const own = await findPlayerVillage(deps, { playerId: input.playerId, villageId });
    if (!own) return fail(SUMMONS_REASONS.notLineMan);
    const state = own.village.state;
    const line = lineCandidates(state, input.today);
    const lineIds = new Set(line.map((p) => p.id));
    const counted = new Set(
      (riders ? serviceRiders(state, line, input.today) : line).map((p) => p.id),
    );
    const villagers = new Set(escortCandidates(state, input.today, null, lineIds).map((p) => p.id));
    for (const id of ids) {
      if (counted.has(id)) continue;
      if (!lineIds.has(id) && !villagers.has(id)) return fail(SUMMONS_REASONS.notLineMan);
      escort.push({ villageId, personId: id });
    }
  }
  return { ok: true, byVillage, escort };
}

/** Odkazy na muže po vsích (každý muž jednou). */
export function refsByVillage(refs: readonly PersonRef[]): Map<string, number[]> {
  const byVillage = new Map<string, number[]>();
  const seen = new Set<string>();
  for (const ref of refs) {
    const key = `${ref.villageId}:${ref.personId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const list = byVillage.get(ref.villageId) ?? [];
    list.push(ref.personId);
    byVillage.set(ref.villageId, list);
  }
  return byVillage;
}

/**
 * Vazal vede muže sám (`SummonsMode` `lead`): výprava hráče `playerId`, `npcLead` – NPC velitel
 * skupiny (NPC vojvoda ve výpravě pána – groups.md, 12d), `home` – domov nové výpravy (chybí – ves
 * prvního muže).
 */
export interface SummonsLead {
  playerId: string;
  npcLead?: PersonRef;
  home?: string;
}

/** Co dostane odpověď na Svolání (`dispatchSummons`). */
interface SummonsDispatch {
  dialog: Dialog;
  body: SummonsBody;
  vassal: House;
  byVillage: Map<string, number[]>;
  /**
   * Kdo z `byVillage` jde v doprovodu (groups.md – 12l) – do počtu se nepočítá a vede-li je
   * vazal, dostane volného jezdeckého koně (`mountEscort`); v pořadí koní.
   */
  escort?: readonly PersonRef[];
  message: string;
  /** Za nepřítomného hráče posílá správce (absence.md) – pán to vidí v upozornění. */
  steward?: boolean;
  /** Vazal muže vede sám (`SummonsMode` `lead`); chybí – posílá je. */
  lead?: SummonsLead;
}

/**
 * Odpověď na Svolání: napřed muži odejdou do cílové vsi (`sendMen` – služba na dny svolání, po
 * vsích; chyba jedné vsi ostatní nezastaví), nebo s vazalem jako skupina výpravy k dvorci vsi srazu
 * (`lead` – `musterMen`), teprve pak podmíněné `answer` s tím, kdo skutečně odešel, a vzkazem
 * (r2-war-rest – nález 5). Nemůže-li skupina jít (ves bez místa na mapě světa, bez výprav ve
 * složení), přijdou jako hosté – pán je vede jako své lidi (návrh Clauda). Neodešel-li nikdo
 * z vybraných, dialog zůstane otevřený a vrátí se důvod. Dvě odpovědi na týž dialog se nepotkají
 * (zámek svolání – druhá uvidí zodpovězený dialog); po přerušení mezi odchodem a odpovědí opakování
 * muže nezdvojí (`sendMen` podle odkazu `summons:<dialog>` a vsi) a odpověď započte i ty, kdo už
 * odešli. `short` – míň než pán chtěl (i se svými vazaly) – jen údaj, neplnění to není (groups.md,
 * bod 29); pán dostane „Ctibor poslal 3 muže.“ (`lead` – vede je sám).
 */
export async function dispatchSummons(
  deps: SummonsDeps,
  a: SummonsDispatch,
  today: number,
): Promise<AnswerSummonsResult> {
  return deps.shipments.locks.run(`summons:${a.dialog.id}`, () => dispatchLocked(deps, a, today));
}

/** Kdo odešel na svolání: odkaz a jestli jde v doprovodu (do počtu se nepočítá – 12l). */
interface SummonsGone {
  ref: PersonRef;
  escort: boolean;
}

async function dispatchLocked(
  deps: SummonsDeps,
  a: SummonsDispatch,
  today: number,
): Promise<AnswerSummonsResult> {
  // čerstvý stav – odpověď mohla přijít mezi načtením dialogu a zámkem
  if ((await deps.dialogs.byId(a.dialog.id))?.status !== 'open') {
    return fail(SUMMONS_REASONS.answered);
  }
  const refs = [...a.byVillage].flatMap(([villageId, ids]) =>
    ids.map((personId) => ({ villageId, personId })),
  );
  const escortRefs = a.escort ?? [];
  const escortKeys = new Set(escortRefs.map(refKey));
  const riders = countsRiders(today);
  const lead =
    a.lead !== undefined && refs.length > 0 && deps.messengers !== undefined ? a.lead : null;
  for (const villageId of lead ? a.byVillage.keys() : [])
    await deps.prepareVillage(villageId, today);
  const led =
    lead && deps.messengers
      ? await musterMen(deps.messengers, {
          playerId: lead.playerId,
          men: refs,
          targetVillageId: a.body.targetVillageId,
          npcLead: lead.npcLead ?? null,
          ...(lead.home !== undefined ? { home: lead.home } : {}),
          escort: escortRefs,
          // slouží dny svolání od srazu, pak jdou domů sami (groups.md – 12k)
          serviceDays: a.body.days,
        })
      : null;
  let arrivesDay: number | null = null;
  let failure: string | null = null;
  for (const [villageId, ids] of led === null ? a.byVillage : []) {
    await deps.prepareVillage(villageId, today);
    const result = await sendMen(deps.shipments, {
      fromVillageId: villageId,
      toVillageId: a.body.targetVillageId,
      personIds: ids,
      kind: 'service',
      days: a.body.days,
      refId: `summons:${a.dialog.id}`,
      today,
    });
    if (!result.ok) {
      failure ??= result.reason;
      continue;
    }
    arrivesDay = Math.max(arrivesDay ?? 0, result.arrivesDay);
  }
  const gone: SummonsGone[] =
    led !== null
      ? led.map((ref) => ({ ref, escort: escortKeys.has(refKey(ref)) }))
      : await servingOn(deps, a, escortKeys, today);
  if (refs.length > 0 && gone.length === 0) {
    return fail(failure ?? SUMMONS_REASONS.nobodyHome);
  }
  const escort = gone.filter((g) => g.escort).length;
  const sent = gone.length - escort;
  const reply = {
    sent,
    ...(escort > 0 ? { escort } : {}),
    message: a.message || null,
    ...(a.steward ? { steward: true } : {}),
    ...(led !== null ? { lead: true } : {}),
  };
  if (!(await deps.dialogs.answer(a.dialog.id, 'open', reply))) {
    return fail(SUMMONS_REASONS.answered);
  }
  const relayed = await relayedMen(deps, a.vassal.id, a.dialog.id);
  // u maxima rozhoduje vazal sám, kolik pošle – „míň“ není (groups.md – 12j)
  const short = !a.body.max && sent + relayed < a.body.men;
  const lord = await deps.houses.byId(a.body.lordHouseId);
  const vassalName = await houseName(deps, a.vassal);
  if (lord?.playerId) {
    await deps.notices.post({
      playerId: lord.playerId,
      kind: 'summons-sent',
      payload: {
        dialogId: a.dialog.id,
        name: vassalName,
        men: sent,
        ...(escort > 0 ? { escort } : {}),
        // do roku 1350 jezdci (groups.md – 12l): „Ctibor poslal 2 jezdce s 5 muži.“
        ...(riders ? { riders: true } : {}),
        message: a.message || null,
        ...(a.steward ? { steward: true } : {}),
        ...(led !== null ? { lead: true } : {}),
      },
      gameDay: today,
    });
  }
  // zpráva do kronik pána i vazala (absence.md – Upozornění jen to, na co je potřeba reagovat);
  // u odpovědi správce (`steward`) i místo upozornění `summons-steward` vazalovi
  await chronicleHouses(deps, lord ? [lord, a.vassal] : [a.vassal], `summons-sent:${a.dialog.id}`, {
    day: today,
    kind: 'summons-sent',
    vassal: vassalName,
    men: sent,
    ...(escort > 0 ? { escort } : {}),
    ...(riders ? { riders: true as const } : {}),
    ...(led !== null ? { lead: true as const } : {}),
    ...(a.steward ? { steward: true as const } : {}),
  });
  return { ok: true, sent, arrivesDay, short };
}

const refKey = (ref: PersonRef): string => `${ref.villageId}:${ref.personId}`;

/**
 * Kdo je skutečně pryč na svolání `a.dialog` (`away.refId` `summons:<dialog>`) ve vsích, odkud
 * posílal, i ve všech ostatních vsích rodu – po přerušení mezi odchodem a odpovědí započte i ty,
 * které poslal dřívější pokus. Doprovod (12l): vybraný do doprovodu, a z dřívějšího pokusu kdo není
 * muž rodu (návrh Clauda – jezdce bez koně dřívějšího pokusu nerozliší).
 */
async function servingOn(
  deps: SummonsDeps,
  a: SummonsDispatch,
  escortKeys: ReadonlySet<string>,
  today: number,
): Promise<SummonsGone[]> {
  const refId = `summons:${a.dialog.id}`;
  const asked = new Set(
    [...a.byVillage].flatMap(([villageId, ids]) =>
      ids.map((personId) => `${villageId}:${personId}`),
    ),
  );
  const villages =
    a.vassal.playerId !== null
      ? await playerVillageRecords(deps, a.vassal.playerId)
      : await npcVillages(deps, a.vassal, today, false);
  const known = new Set(villages.map((v) => v.id));
  for (const villageId of a.byVillage.keys()) {
    if (known.has(villageId)) continue;
    const village = await deps.villages.find(villageId);
    if (village) villages.push(village);
  }
  const gone: SummonsGone[] = [];
  for (const village of villages) {
    for (const p of village.state.people) {
      if (p.away?.refId !== refId) continue;
      const ref = { villageId: village.id, personId: p.id };
      const key = refKey(ref);
      gone.push({ ref, escort: asked.has(key) ? escortKeys.has(key) : p.line !== true });
    }
  }
  return gone;
}

/**
 * NPC vazal splní Svolání bez dialogu (vassalage.md – Povýšení vesničana: „NPC rod vždy přijme
 * a plní přesně – neposílá míň ani víc“): napřed obešle své vazaly (`relayNpcSummons` – 12h),
 * pak přijde sám se žádaným počtem mužů rodu ze vsí, které spravuje, a vede je (groups.md, 12d
 * a 12e; Martin 6. 12. 2026: „Já budu chtít samozřejmě co nejlépe vyzbrojené a vycvičené muže, což
 * bude typicky vojvoda a jeho rodina.“) – skupina s NPC velitelem ve výpravě hráče, který svolání
 * drží (dává jí rozkazy). Vojvoda (hlava rodu) jde první, je-li schopný služby, ostatní
 * nejzdatnější; velí vojvoda, jinak nejzdatnější z nich (návrh Clauda). Nemá-li jich tolik, pošle
 * všechny. Do roku 1350 jen jezdci, každý s doprovodem 1–6 mužů své vsi (`ridersWithEscort` –
 * groups.md, 12l); jezdec bez doprovodu nejede. Bez výprav ve složení (`SummonsDeps.messengers`) muže jen pošle jako dřív. Volá úloha světa `stepSummons` po doručení
 * (a vstupní bod u svolání, které dorazilo hned) mimo zámek vsi (`sendMen` bere zámek sám);
 * opakování nic nezdvojí.
 */
export async function answerNpcSummons(
  deps: SummonsDeps,
  input: { dialogId: string; today: number },
): Promise<AnswerSummonsResult> {
  const dialog = await deps.dialogs.byId(input.dialogId);
  if (!dialog || dialog.kind !== 'summons') return fail(SUMMONS_REASONS.notFound);
  if (dialog.status !== 'open') return fail(SUMMONS_REASONS.answered);
  const body = summonsBody(dialog);
  const npc = await deps.houses.byId(body.vassalHouseId);
  if (!npc || npc.kind !== 'npc' || npc.endedAt !== null) return fail(SUMMONS_REASONS.notFound);
  const war = await deps.wars.activeBetween(body.warHouses[0], body.warHouses[1]);
  if (war?.id !== body.warId) return fail(SUMMONS_REASONS.warOver);
  const v = await deps.vassalages.byId(body.vassalageId);
  if (!v || v.endedAt !== null) return fail(SUMMONS_REASONS.ended);
  await relayNpcSummons(deps, { npc, dialog, body, today: input.today });
  const { men, escort } = await npcMen(deps, npc, body, input.today);
  const byVillage = refsByVillage([...men, ...escort]);
  const lead: SummonsLead | undefined = men[0]
    ? {
        playerId: await npcLeadPlayer(deps, body, dialog),
        npcLead: men[0],
        home: body.targetVillageId,
      }
    : undefined;
  return dispatchSummons(
    deps,
    { dialog, body, vassal: npc, byVillage, escort, message: '', lead },
    input.today,
  );
}

/**
 * Muži NPC rodu `npc` na svolání nebo žádost o pomoc `body`: všichni, kdo můžou (`max`), jinak nejvýš
 * žádaný počet; vojvoda první, do roku 1350 jezdci s doprovodem (viz `answerNpcSummons`).
 */
export async function npcMen(
  deps: SummonsDeps,
  npc: House,
  body: Pick<SummonsBody, 'max' | 'men'>,
  today: number,
): Promise<{ men: PersonRef[]; escort: PersonRef[] }> {
  // maximum – všichni, kdo můžou (groups.md – 12j), jinak nejvýš žádaný počet
  const limit = body.max ? Infinity : body.men;
  let men: PersonRef[];
  let escort: PersonRef[] = [];
  if (countsRiders(today)) {
    const villages = await npcVillages(deps, npc, today, true);
    const head = npc.lord ? { villageId: npc.lord.villageId, personId: npc.lord.personId } : null;
    ({ men, escort } = ridersWithEscort(villages, {
      houseId: npcLine(npc),
      head,
      limit,
      today,
    }));
  } else {
    const pool = await npcServiceMen(deps, npc, today, true);
    const head = pool.find(
      (m) => m.ref.villageId === npc.lord?.villageId && m.ref.personId === npc.lord.personId,
    );
    const ordered = head ? [head, ...pool.filter((m) => m !== head)] : pool;
    men = ordered.slice(0, limit).map((m) => m.ref);
  }
  return { men, escort };
}

/**
 * Do čí výpravy přijde NPC vojvoda se svými muži (groups.md – 12d: „ve výpravě pána“): hráč rodu,
 * který svolal nebo prosí (`lordHouseId`); NPC rod bez účtu (předávané svolání) – držitel dialogu.
 * Svolání drží rod pod NPC sám (hand-over.ts), výprava ale patří tomu, kdo muže dostane – jako dřív.
 */
export async function npcLeadPlayer(
  deps: Pick<SummonsDeps, 'houses'>,
  body: Pick<SummonsBody, 'lordHouseId'>,
  dialog: Pick<Dialog, 'playerId'>,
): Promise<string> {
  return (await deps.houses.byId(body.lordHouseId))?.playerId ?? dialog.playerId;
}

/**
 * Čí muži jdou ze vsí NPC rodu: rod pod NPC (`holdsVillages` – hand-over.ts) muži rodu vsi jako
 * hráč (null), povýšený vesničan muži svého rodu.
 */
function npcLine(npc: House): string | null {
  return holdsVillages(npc) ? null : npc.id;
}

/**
 * Vsi NPC rodu: rod pod NPC své vsi (jako hráč), povýšený vesničan ty, které spravuje; `prepare` –
 * napřed dopočítané k dnešku.
 */
export async function npcVillages(
  deps: Pick<ServiceMenDeps, 'settlements' | 'stewardships' | 'villages'> &
    Partial<Pick<SummonsDeps, 'prepareVillage'>>,
  npc: House,
  today: number,
  prepare: boolean,
): Promise<VillageRecord[]> {
  const ids = holdsVillages(npc)
    ? (await playerVillageRecords(deps, npc.playerId)).map((v) => v.id)
    : (await deps.stewardships.listByStewardHouse(npc.id)).map((s) => s.villageId);
  const out: VillageRecord[] = [];
  for (const id of ids) {
    if (prepare) await deps.prepareVillage?.(id, today);
    const village = await deps.villages.find(id);
    if (village) out.push(village);
  }
  return out;
}

/**
 * Muži NPC rodu schopní služby ve vsích, které spravuje, nejzdatnější první; `prepare` – vsi
 * napřed dopočítá k dnešku (před odesláním), jinak stav uložený (odhad jako přehled vazalů).
 */
export async function npcServiceMen(
  deps: Pick<ServiceMenDeps, 'settlements' | 'stewardships' | 'villages'> &
    Partial<Pick<SummonsDeps, 'prepareVillage'>>,
  npc: House,
  today: number,
  prepare: boolean,
): Promise<ServiceMan[]> {
  const pool: ServiceMan[] = [];
  for (const village of await npcVillages(deps, npc, today, prepare)) {
    pool.push(...villageServiceMen(village, today, npcLine(npc)));
  }
  return pool.sort((x, y) => y.strength - x.strength);
}

/**
 * NPC vojvoda, ke kterému došlo svolání, vyšle vlastní posly ke svým vazalům se stejným místem
 * shromáždění (groups.md – 12h; Martin 7. 12. 2026: „Přemysl pak vyšle vlastní posly ke svým
 * vazalům s požadavkem na počet mužů a místo shromáždění“). Počet po každém vazalovi = jeho muži
 * rodu schopní služby (12i – „zhruba ví, kolik můžů jsou jeho vazalové schopní dodat“; stav vsí
 * uložený); vazal bez nich se nesvolá, dny služby jako jeho vlastní svolání (návrh Clauda).
 * Posli vyjdou z jeho vsi. Opakování nic nezdvojí (svolání na cestě čeká).
 */
async function relayNpcSummons(
  deps: SummonsDeps,
  a: { npc: House; dialog: Dialog; body: SummonsBody; today: number },
): Promise<void> {
  const fromVillageId = await seatOf(deps, a.npc);
  if (fromVillageId === null) return;
  const men: Record<string, SummonsMen> = {};
  for (const v of await deps.vassalages.activeOf(a.npc.id)) {
    if (v.lordHouseId !== a.npc.id) continue;
    const vassal = await deps.houses.byId(v.vassalHouseId);
    if (!vassal || vassal.endedAt !== null) continue;
    // NPC vojvoda přesné číslo nezná – chce všechny, kdo můžou (12j; návrh Clauda)
    if ((await houseServiceMen(deps, vassal, a.today)).length > 0) men[v.id] = 'max';
  }
  const vassalageIds = Object.keys(men);
  if (vassalageIds.length === 0) return;
  await summonFrom(deps, {
    lord: a.npc,
    holderPlayerId: a.dialog.playerId,
    warId: a.body.warId,
    war: { warHouses: a.body.warHouses, forDialog: a.dialog },
    targetVillageId: a.body.targetVillageId,
    fromVillageId,
    vassalageIds,
    days: a.body.days,
    men,
    today: a.today,
  });
}

/**
 * Úloha světa (absence.md – Povinnosti vazala, když hráč nehraje): na Svolání, na které hráč
 * neodpověděl do lhůty (`ABSENT_VASSAL.summonsAnswerDays` od doručení), pošle formální správce rodu
 * žádaný počet nejzdatnějších mužů rodu, kteří jsou doma a zdraví (`lineCandidates` ve vsích
 * rodu dopočítaných do dneška – předvyplnění dialogu, jako NPC rod); do roku 1350 žádaný počet
 * jezdců s doprovodem jako NPC rod (`ridersWithEscort` – groups.md, 12l; návrh Clauda). Nemá-li jich
 * tolik, pošle všechny; své vazaly správce nesvolává. Po konci války nic – svolání propadne
 * (`lapseSummons`); skončilá dohoda svolání zahodí. Zanikla-li cílová ves (chyba, která se sama
 * nespraví), uzavře se svolání jako „nikoho neposlal“. Neplnění žádné (groups.md, bod 29). NPC
 * svolání splní `stepSummons` (`answerNpcSummons`); svolání, které nese posel, čeká. Odpověď hráče do lhůty
 * má přednost (podmíněné `answer`). Vazal dostane `summons-steward`. Vrací počet odpovědí správce.
 * Lhůta běží ve dni pána, který svolal (den svolání je v jeho čase), odpověď správce ve dni vazala
 * (posun času hráče – návrh Clauda).
 */
export async function answerAbsentSummons(
  deps: SummonsDeps,
  input: { today: number },
): Promise<number> {
  const dayOf = playerDays(deps, input.today);
  let answered = 0;
  await eachIsolated(deps.dialogs.openOfKind('summons'), async (dialog) => {
    const body = summonsBody(dialog);
    const lordPlayer = (await deps.houses.byId(body.lordHouseId))?.playerId ?? null;
    if ((await dayOf(lordPlayer)) < summonsStewardDay(dialog)) return;
    const vassal = await deps.houses.byId(body.vassalHouseId);
    if (!vassal || vassal.playerId === null || vassal.endedAt !== null) return;
    const today = await dayOf(vassal.playerId);
    const war = await deps.wars.activeBetween(body.warHouses[0], body.warHouses[1]);
    if (war?.id !== body.warId) return;
    const v = await deps.vassalages.byId(body.vassalageId);
    if (!v || v.endedAt !== null) {
      // dohoda skončila – svolání zmizí, ať se nezkouší každou minutu
      await deps.dialogs.lapse(dialog.id);
      return;
    }
    for (const settlement of await deps.settlements.listActive(vassal.playerId)) {
      for (const village of await deps.villages.listBySettlement(settlement.id)) {
        await deps.prepareVillage(village.id, today);
      }
    }
    // cílová ves zanikla (nebo nemá sídlo) – chyba, která se sama nespraví: uzavřít jako
    // „nikoho neposlal“
    const reachable = await canReceive(deps.shipments, body.targetVillageId);
    let men: PersonRef[] = [];
    let escort: PersonRef[] = [];
    if (reachable && countsRiders(today)) {
      const villages = await playerVillageRecords(deps, vassal.playerId);
      ({ men, escort } = ridersWithEscort(villages, {
        houseId: null,
        head: null,
        limit: body.men,
        today,
      }));
    } else if (reachable) {
      const line = await serviceMenOf(deps, { playerId: vassal.playerId, today: today });
      men = line.slice(0, body.men).map((m) => m.ref);
    }
    const byVillage = refsByVillage([...men, ...escort]);
    const result = await dispatchSummons(
      deps,
      { dialog, body, vassal, byVillage, escort, message: '', steward: true },
      today,
    );
    // nikdo z vybraných neodešel (mezitím odešli jinam) – dialog zůstal otevřený, správce to zkusí
    // znovu v dalším kole; kdo už odešel, se nezdvojí a v odpovědi se započte (`dispatchSummons`)
    if (!result.ok) return;
    answered++;
    const lord = await deps.houses.byId(body.lordHouseId);
    await deps.notices.post({
      playerId: vassal.playerId,
      kind: 'summons-steward',
      payload: {
        name: lord ? await houseName(deps, lord) : '',
        men: result.sent,
        ...(escort.length > 0 ? { escort: escort.length } : {}),
        ...(countsRiders(today) ? { riders: true } : {}),
      },
      gameDay: today,
    });
  });
  return answered;
}

/**
 * Úloha světa: Svolání bez odpovědi (otevřené i to, které ještě nese posel) se s koncem války jen
 * zavře – splnění hra neposuzuje, kronika ani neplnění nejsou (groups.md, bod 29; Martin 6. 12. 2026:
 * „Tohle bych neřešil.“). Opakování nic nezdvojí (podmíněné `lapse`). Vrací počet propadlých.
 */
export async function lapseSummons(deps: Pick<SummonsDeps, 'dialogs' | 'wars'>): Promise<number> {
  let lapsed = 0;
  const waitingDialogs = [
    ...(await deps.dialogs.openOfKind('summons')),
    ...(await deps.dialogs.carriedOfKind('summons')),
  ];
  await eachIsolated(waitingDialogs, async (dialog) => {
    const body = summonsBody(dialog);
    const war = await deps.wars.activeBetween(body.warHouses[0], body.warHouses[1]);
    if (war?.id === body.warId) return;
    if (await deps.dialogs.lapse(dialog.id)) lapsed++;
  });
  return lapsed;
}

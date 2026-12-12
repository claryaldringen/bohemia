import { canOpen, respondingHouse, type TermItem } from '../domain/negotiation';
import { vassalTree } from '../domain/vassalage/tree';
import { serviceEstimate, type ServiceEstimate } from '../domain/vassalage/service-estimate';
import { dateOfDayIndex } from '../domain/calendar';
import { cattleFoodKg } from '../domain/vassalage/domain-food';
import type { VassalTerms } from '../domain/vassalage/terms';
import type { HungerLevel } from '../domain/village';
import { INVITES, isInviteUnused } from '../domain/world';
import type { ActivityRepository } from './activity';
import type { DialogRepository } from './dialogs';
import type { HouseRepository, PersonRef } from './houses';
import { INVITE_NEEDS_PLACEMENT, type InviteRepository } from './invites';
import type { NegotiationRepository } from './negotiations';
import type { SuccessionCreditRepository } from './succession-credits';
import type { SettlementRepository } from './settlements';
import type { StewardshipRepository } from './stewardships';
import type { VassalageRepository } from './vassalages';
import { houseProtectedUntil, protectedReason, protectionDaysLeft } from '../domain/war';
import { WAR_REASONS } from './declare-war';
import type { Dispute, DisputeRepository, Verdict } from './disputes';
import { canJudgeNow } from './judgment';
import { houseName, UNNAMED_HOUSE } from './negotiation-chronicle';
import { NEWCOMER_REASONS } from './newcomers';
import { warOpponent, type War, type WarHow, type WarRepository } from './wars';
import type { VillageRepository } from './villages';
import { houseServiceMen, type ServiceMenDeps } from './summons';
import {
  publicHouseOf,
  type DirectoryEntry,
  type PublicHouse,
  type WorldDirectory,
} from './world-directory';

// Panel „Rod a vazalové“ – první verze (vassalage.md – Co hráč vidí): data pro rozhraní. Nese jen
// to, co je o cizím rodu veřejné (jako adresář rodů) – žádná id účtů, zásoby ani výzbroj.

/** Kolik sporů a spoluvazalů panel ukáže (návrh Clauda). */
const PANEL_DISPUTES_LIMIT = 20;
const PANEL_FELLOWS_LIMIT = 20;

/** Kolik nejbližších cizích rodů panel ukáže v seznamu hráčů. */
const PANEL_OTHERS_LIMIT = 12;

/** Kolik využitých pozvánek panel ukáže (nejnovější první). */
const PANEL_USED_INVITES = 6;

/** Muž vlastního rodu v panelu (od 16 let). */
export interface PanelMan {
  name: string | null;
  age: number;
  villageName: string;
  villageId: string;
  personId: number;
}

/** Vydaná pozvánka: nevyužitá (platí do `validUntil`), nebo využitá pozvaným rodem. */
export type PanelInvite =
  | { state: 'open'; code: string; validUntil: Date }
  | {
      state: 'used';
      code: string;
      /** Veřejný pohled na rod pozvaného, nebo null, když už žádný živý nemá. */
      house: PublicHouse | null;
      /** Pozvaný se rozehrál (kredit nástupnictví). */
      played: boolean;
    };

/** Otevřené jednání hráčova rodu (vassalage.md – Vznik a jednání): poslední kolo a kdo je na tahu. */
export interface PanelNegotiation {
  id: string;
  /** Druhá strana jednání (veřejný pohled na rod). */
  other: PublicHouse;
  /** Hráčův rod má odpovědět (přijmout, odmítnout, protinávrh); jinak smí kolo stáhnout. */
  myTurn: boolean;
  /** Podmínky posledního kola; strany jsou id rodů. */
  items: TermItem[];
  /** Vzkaz posledního kola (text hráče). */
  message: string | null;
  /** Počet kol. */
  rounds: number;
  /** Žádost odříznutého nováčka o pána (newcomers.md) – jen přijmout / odmítnout. */
  newcomer: boolean;
}

/** Dohoda hráčova rodu s pánem nebo vazalem: podmínky a počet neplnění (zlomená pečeť). */
export interface PanelAgreement {
  vassalageId: string;
  lordHouseId: string;
  vassalHouseId: string;
  /** Druhá strana dohody (ne hráčův rod). */
  otherHouseId: string;
  /** Kým je druhá strana pro hráče. */
  other: 'lord' | 'vassal';
  terms: VassalTerms;
  /** Zapsaná neplnění vazala (`addBreach`); pán je vidí u vazala. */
  breaches: number;
  sinceDay: number;
  /** Čeká dialog Odvody k téhle dohodě (vazal ještě neodpověděl): za kolik let; jinak null. */
  levyYears: number | null;
}

/**
 * Rod ve stromu pod hráčem: kdo je vazalem koho, podmínky té dohody a ikony stavu. Rod pod dvěma
 * rody stromu je tu u každé dohody; jeho vazalové jen u prvního výskytu (family-tree.md – Vazalové).
 */
export interface PanelTreeNode {
  house: PublicHouse;
  /** 1 = přímý vazal hráče, 2 = vazal vazala… */
  depth: number;
  /** Pán, od kterého k rodu vede dohoda. */
  parentHouseId: string;
  /** Vazalové rodu jsou výš ve stromu (nebo je to hráčův rod přes kruh) – tady se nerozvine. */
  repeat?: true;
  vassalageId: string;
  terms: VassalTerms;
  breaches: number;
  /** Nejhorší hlad ve vsích rodu (souhrn vsi), null = rod nemá aktivní ves. */
  hunger: HungerLevel | null;
  /** Odhad mužů rodu schopných služby („6–8“ – groups.md, 12j); přesně je hráč vidí jen u sebe. */
  shield: ServiceEstimate;
}

/**
 * Rod ve stromu nad hráčem (páni, páni pánů… až k rodům bez pána): jen veřejný pohled – podmínky
 * cizích dohod hráč nevidí (family-tree.md – Vazalové).
 */
export interface PanelAboveNode {
  house: PublicHouse;
  /** 1 = přímý pán hráče, 2 = pán pána… */
  depth: number;
  /** Vazal o patro níž, jehož pánem rod je (u přímého pána hráčův rod). */
  childHouseId: string;
  /** Páni rodu jsou výš ve stromu (nebo je to hráčův rod přes kruh) – tady se nerozvine. */
  repeat?: true;
}

/** Co smí hráč vůči cizímu rodu: důvod zašednutí (null = smí) u obou druhů nabídky a blokování. */
export interface PanelPlayerActions {
  /** Nabídnout vazalství (hráč pánem). */
  offer: string | null;
  /** Požádat o přijetí (hráč vazalem). */
  request: string | null;
  /** Hráč tento rod už zablokoval. */
  blockedByMe: boolean;
  /** Opovědět válku (war.md – Co hráč vidí): důvod zašednutí „Ctibor je pod ochranou ještě 3 dny.“. */
  war: string | null;
}

/** Spor hráčova rodu (vassalage.md – Mír a spory): žaloba, vyjádření a rozsudek pána. */
export interface PanelDispute {
  id: string;
  /** Hráčova role ve sporu. */
  role: 'lord' | 'plaintiff' | 'defendant';
  lord: PublicHouse;
  plaintiff: PublicHouse;
  defendant: PublicHouse;
  message: string;
  statement: string | null;
  status: Dispute['status'];
  /** Rozsudek (jen u rozsouzeného sporu). */
  verdict: Verdict | null;
  filedAt: Date;
  /** Pán smí soudit už teď (vyjádření, nebo uplynul 1 skutečný den). */
  canJudge: boolean;
  /** Obžalovaný se smí vyjádřit. */
  canAnswer: boolean;
}

/** Spoluvazal hráče: rod, který má s hráčem společného pána (smí ho žalovat). */
export interface PanelFellow {
  house: PublicHouse;
  lordHouseId: string;
}

/** Aktivní válka hráčova rodu (panel války): s kým, od kdy a jak začala. */
export interface PanelWar {
  warId: string;
  /** Druhá strana války (veřejný pohled na rod). */
  other: PublicHouse;
  startedAt: Date;
  startedDay: number;
  how: WarHow;
  lastClashDay: number;
}

/** Ves hráčova rodu, kterou spravuje jiný rod (tlačítko Odvolat; vassalage.md – Odvolání). */
export interface PanelStewardship {
  villageId: string;
  villageName: string;
  /** Rod správce (odkaz do pánů / vazalů panelu). */
  stewardHouseId: string;
}

/** Jídlo domény hráče (hillfort.md – Přehled jídla domény). */
export interface PanelDomainFood {
  /** Sídla domény se souhrnem současné verze (bez souhrnu řádek chybí). */
  villages: { villageId: string; name: string; growsKg: number; needsKg: number }[];
  /** Vazalové hráče s domluvenou dávkou jídla – „Domluveno – nemusí přijít“. */
  vassals: { houseId: string; grainKg: number; cattle: number }[];
  /** Σ (growsKg − needsKg) + Σ obilí vazalů + cattleFoodKg(dobytek vazalů); kg obilí. */
  totalKg: number;
}

/** Data panelu; web z nich složí `HouseView`. */
export interface HousePanelData {
  /** Hráč má živý rod (bez něj je panel prázdný). */
  hasHouse: boolean;
  /** Vlastní rod: id a muži od 16 let. */
  own: {
    houseId: string;
    men: PanelMan[];
    /** Senior rodu (stolec) a hráčův muž (praporec) – naposledy zapsaní, viz seniorate.md. */
    senior: PersonRef | null;
    lord: PersonRef | null;
    /** Nevyužitá nástupnictví bez losu (pečeť s počtem). */
    successionCredits: number;
    /** Nejhorší hlad ve vsích rodu (souhrn vsi), null = žádná aktivní ves. */
    hunger: HungerLevel | null;
    /** Štít: muži rodu schopní služby (viz `serviceMen`). */
    shield: number;
  } | null;
  /** Dohody hráčova rodu s pány a vazaly, i s podmínkami a neplněním. */
  agreements: PanelAgreement[];
  /** Celý strom vazalů pod hráčem (až k rodům bez vazalů), po patrech. */
  tree: PanelTreeNode[];
  /** Celý strom pánů nad hráčem (až k rodům bez pána), po patrech. */
  treeAbove: PanelAboveNode[];
  /** Ikony stavu přímých pánů a vazalů podle id rodu (hlad, odhad štítu). */
  status: Record<string, { hunger: HungerLevel | null; shield: ServiceEstimate }>;
  lords: PublicHouse[];
  vassals: PublicHouse[];
  /** Cizí hráči podle vzdálenosti; pány a vazaly neopakují. */
  others: PublicHouse[];
  invites: PanelInvite[];
  freeInviteSlots: number;
  /** Otevřená jednání hráčova rodu, nejstarší první. */
  negotiations: PanelNegotiation[];
  /** Akce vůči rodům v `others` podle id rodu. */
  actions: Record<string, PanelPlayerActions>;
  /** Vsi hráčova rodu ve správě jiných rodů. */
  stewardships: PanelStewardship[];
  /** Aktivní války hráčova rodu, nejstarší první. */
  wars: PanelWar[];
  /** Spory hráčova rodu (jako pán, žalobce, obžalovaný), nejnovější první. */
  disputes: PanelDispute[];
  /** Spoluvazalové hráče (společný pán) – tlačítko žaloby. */
  fellows: PanelFellow[];
  /** Jídlo domény; null bez rodu nebo bez aktivní vsi. */
  domainFood: PanelDomainFood | null;
  /** Do kdy trvá ochrana nového rodu (štít s hodinami); null – rod chráněn není. */
  protectedUntil: Date | null;
  /** Rod je odříznutý nováček – ještě není na mapě světa (newcomers.md). */
  isolated: boolean;
  /** Důvod, proč teď nejde vydat pozvánku (odříznutý rod); null – smí. */
  inviteReason: string | null;
}

export interface HousePanelDeps {
  houses: HouseRepository;
  settlements: SettlementRepository;
  worldDirectory: WorldDirectory;
  vassalages: VassalageRepository;
  invites: InviteRepository;
  negotiations: NegotiationRepository;
  successionCredits: SuccessionCreditRepository;
  activity: ActivityRepository;
  dialogs: DialogRepository;
  /** Správy cizích vsí a jména vsí k nim; bez nich panel správy nenese. */
  stewardships?: Pick<StewardshipRepository, 'listByHolderHouse' | 'listByStewardHouse'>;
  villages?: Pick<VillageRepository, 'find' | 'digestsOf' | 'stampsOf'>;
  /** Války a ochrana nováčka; bez nich panel válku nenese. */
  wars?: Pick<WarRepository, 'activeOf' | 'activeBetween' | 'ownAttackAt'>;
  /** Spory a rozsudky pána (bez nich panel spory neukazuje). */
  disputes?: Pick<DisputeRepository, 'listOf'>;
  /**
   * Muži schopní služby přímých vazalů ze stavu jejich vsí – základ odhadu pána (groups.md, 12j);
   * bez něj (a u ostatních rodů) odhad z veřejného rodokmenu (muži od 16 let).
   */
  serviceMen?: ServiceMenDeps;
  now: () => Date;
}

const EMPTY: HousePanelData = {
  hasHouse: false,
  own: null,
  lords: [],
  vassals: [],
  others: [],
  agreements: [],
  tree: [],
  treeAbove: [],
  status: {},
  invites: [],
  freeInviteSlots: 0,
  negotiations: [],
  actions: {},
  stewardships: [],
  wars: [],
  disputes: [],
  fellows: [],
  domainFood: null,
  protectedUntil: null,
  isolated: false,
  inviteReason: null,
};

/** Rod, kterého adresář nezná (bez sídelního sídla) – jen id. */
const unknownHouse = (houseId: string): PublicHouse => ({
  houseId,
  lordName: null,
  seat: { x: 0, y: 0 },
  distance: 0,
  men: [],
  villages: 0,
  language: 'cs',
});

/** Jména hlav NPC rodů (`VillageDigest.nobleHead`) ze souhrnů vsí, které rody spravují. */
export async function npcHeadNames(
  deps: Pick<HousePanelDeps, 'stewardships' | 'villages'>,
  houseIds: readonly string[],
): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (!deps.stewardships || !deps.villages || houseIds.length === 0) return names;
  for (const houseId of houseIds) {
    const ids = (await deps.stewardships.listByStewardHouse(houseId)).map((s) => s.villageId);
    if (ids.length === 0) continue;
    for (const d of await deps.villages.digestsOf(ids)) {
      const head = d.digest.nobleHead;
      if (head?.houseId === houseId && head.name !== undefined) names.set(houseId, head.name);
    }
  }
  return names;
}

const HUNGER_ORDER: readonly HungerLevel[] = ['fed', 'rationing', 'hungry', 'starving'];

/** Nejhorší hlad ve vsích rodu; rod bez aktivní vsi nemá žádný. */
function worstHunger(entry: DirectoryEntry | undefined): HungerLevel | null {
  let worst: HungerLevel | null = null;
  for (const d of entry?.digests ?? []) {
    if (d.digest.extinctDay !== undefined || d.digest.abandonedDay !== undefined) continue;
    const level = d.digest.hunger;
    if (worst === null || HUNGER_ORDER.indexOf(level) > HUNGER_ORDER.indexOf(worst)) worst = level;
  }
  return worst;
}

/**
 * Muži rodu schopní služby: veřejný rodokmen od 16 let (`PublicHouse.men`). Raněné a muže, kteří
 * už slouží ve válce, z počtu odečte F6 (válka) – rodokmen je zatím nezná.
 */
export const serviceMen = (house: PublicHouse): number => house.men.length;

/**
 * Jídlo domény: sídla hráče se souhrnem současné verze a vazalové s domluvenou dávkou jídla
 * (to, co se domluvilo, ne co vazal ten rok skutečně dá). Dobytek se počítá masem (návrh Clauda –
 * stejně jako při rozdělení). Bez aktivní vsi null.
 */
async function domainFoodOf(
  deps: HousePanelDeps,
  playerId: string,
  agreements: readonly PanelAgreement[],
): Promise<PanelDomainFood | null> {
  if (!deps.villages) return null;
  const settlements = await deps.settlements.listActive(playerId);
  const stamps = (await deps.villages.stampsOf(settlements.map((s) => s.id))).filter(
    (s) => !s.asleep,
  );
  if (stamps.length === 0) return null;
  const digests = new Map(
    (await deps.villages.digestsOf(stamps.map((s) => s.id))).map((d) => [d.id, d]),
  );
  const villages = stamps.flatMap((stamp) => {
    const food = digests.get(stamp.id)?.digest.food;
    return food ? [{ villageId: stamp.id, name: stamp.name, ...food }] : [];
  });
  const vassals = agreements.flatMap((a) => {
    const tribute = a.other === 'vassal' ? a.terms.tribute : undefined;
    if (!tribute) return [];
    const cattle = tribute.cattle.cows + tribute.cattle.youngOxen + tribute.cattle.trainedOxen;
    return tribute.grainKg > 0 || cattle > 0
      ? [{ houseId: a.otherHouseId, grainKg: tribute.grainKg, cattle }]
      : [];
  });
  const cattleKg = cattleFoodKg(
    vassals.reduce((sum, v) => ({ ...sum, cows: sum.cows + v.cattle }), {
      cows: 0,
      youngOxen: 0,
      trainedOxen: 0,
    }),
  );
  const totalKg =
    villages.reduce((sum, v) => sum + v.growsKg - v.needsKg, 0) +
    vassals.reduce((sum, v) => sum + v.grainKg, 0) +
    cattleKg;
  return { villages, vassals, totalKg };
}

/** Data panelu hráče ke dni `today`. */
export async function housePanel(
  deps: HousePanelDeps,
  input: { playerId: string; today: number },
): Promise<HousePanelData> {
  const own = await deps.houses.activeOf(input.playerId);
  if (!own) return EMPTY;
  const seat = (await deps.settlements.findSeat(input.playerId))?.worldCell ?? null;
  const now = deps.now();

  const vassalages = await deps.vassalages.activeOf(own.id);
  const lordIds = vassalages.filter((v) => v.vassalHouseId === own.id).map((v) => v.lordHouseId);
  const vassalIds = vassalages.filter((v) => v.lordHouseId === own.id).map((v) => v.vassalHouseId);

  const open = await deps.negotiations.transaction((tx) => tx.openOf(own.id));

  // strom pod hráčem: struktura z hran sítě, podmínky z dohod pánů v něm; nad hráčem jen rody
  const treeNodes = vassalTree(await deps.vassalages.edgesBelow(own.id), own.id, 'below');
  const aboveNodes = vassalTree(await deps.vassalages.edgesAbove(own.id), own.id, 'above');
  const recordsOf = new Map<string, Awaited<ReturnType<VassalageRepository['activeOf']>>>();
  recordsOf.set(own.id, vassalages);
  // podmínky podle hrany (pán > vazal): rod pod dvěma pány stromu má u každého výskytu svou dohodu
  const edgeKey = (node: { parentHouseId: string; houseId: string }): string =>
    `${node.parentHouseId}>${node.houseId}`;
  const treeRecords = new Map<string, (typeof vassalages)[number]>();
  for (const node of treeNodes) {
    let list = recordsOf.get(node.parentHouseId);
    if (!list) {
      list = await deps.vassalages.activeOf(node.parentHouseId);
      recordsOf.set(node.parentHouseId, list);
    }
    const record = list.find(
      (v) => v.lordHouseId === node.parentHouseId && v.vassalHouseId === node.houseId,
    );
    if (record) treeRecords.set(edgeKey(node), record);
  }

  const allInvites = await deps.invites.listOf(input.playerId);
  const usedHouseIds = new Map<string, string | null>();
  const used = allInvites
    .filter((i) => i.usedBy !== null && i.revokedAt === null)
    .slice(0, PANEL_USED_INVITES);
  for (const invite of used) {
    usedHouseIds.set(invite.code, (await deps.houses.activeOf(invite.usedBy!))?.id ?? null);
  }

  const activeWars: War[] = deps.wars ? await deps.wars.activeOf(own.id) : [];
  const disputeRows = deps.disputes ? await deps.disputes.listOf(own.id, PANEL_DISPUTES_LIMIT) : [];
  // spoluvazalové: ostatní vazalové pánů hráče (nejvýš PANEL_FELLOWS_LIMIT)
  const fellowRows: { houseId: string; lordHouseId: string }[] = [];
  if (deps.disputes) {
    for (const lordId of lordIds) {
      for (const v of await deps.vassalages.activeOf(lordId)) {
        if (v.lordHouseId === lordId && v.vassalHouseId !== own.id) {
          fellowRows.push({ houseId: v.vassalHouseId, lordHouseId: lordId });
        }
      }
    }
  }
  const fellowsShown = fellowRows.slice(0, PANEL_FELLOWS_LIMIT);
  const wanted = [
    ...new Set([
      own.id,
      ...lordIds,
      ...vassalIds,
      ...treeNodes.map((n) => n.houseId),
      ...aboveNodes.map((n) => n.houseId),
      ...open.map((n) => (n.initiatorHouseId === own.id ? n.recipientHouseId : n.initiatorHouseId)),
      ...[...usedHouseIds.values()].flatMap((id) => (id ? [id] : [])),
      ...activeWars.map((w) => warOpponent(w, own.id)),
      ...disputeRows.flatMap((d) => [d.lordHouseId, d.plaintiffHouseId, d.defendantHouseId]),
      ...fellowsShown.map((f) => f.houseId),
    ]),
  ];
  // odříznutý rod adresář nezná – vlastní panel a žádost nováčka u pána ho přesto ukážou
  const newcomerIds = open
    .filter((n) => n.newcomer)
    .map((n) => (n.initiatorHouseId === own.id ? n.recipientHouseId : n.initiatorHouseId));
  const isolatedIds = [...(own.placedAt === null ? [own.id] : []), ...newcomerIds];
  const entries = [
    ...(await deps.worldDirectory.entriesOf(wanted)),
    ...(await deps.worldDirectory.isolatedEntriesOf(isolatedIds)),
  ];
  const center = seat ?? { x: 0, y: 0 };
  // NPC rody (povýšení) adresář nezná – jméno hlavy je ve souhrnu vsi, kterou NPC rod spravuje
  const npcNames = await npcHeadNames(
    deps,
    wanted.filter((id) => !entries.some((e) => e.house.id === id)),
  );
  const publicOf = (houseId: string): PublicHouse => {
    const entry = entries.find((e) => e.house.id === houseId);
    if (entry) return publicHouseOf(entry, center, input.today);
    return { ...unknownHouse(houseId), lordName: npcNames.get(houseId) ?? null };
  };

  const usedHouseOf = (houseId: string | null): PublicHouse | null =>
    houseId !== null && entries.some((e) => e.house.id === houseId) ? publicOf(houseId) : null;

  const ownEntry = entries.find((e) => e.house.id === own.id);
  const ownView = ownEntry ? publicHouseOf(ownEntry, center, input.today) : null;

  const linked = new Set([...lordIds, ...vassalIds]);
  const nearby = seat
    ? (await deps.worldDirectory.nearestHouses(seat, PANEL_OTHERS_LIMIT + linked.size, own.id))
        .map((entry) => publicHouseOf(entry, seat, input.today))
        .filter((h) => !linked.has(h.houseId))
        .slice(0, PANEL_OTHERS_LIMIT)
    : [];

  // odhad mužů schopných služby (groups.md – 12j): u přímých vazalů ze stavu vsí, jinak
  // z veřejného rodokmenu; stálý pro hráče, rod a herní rok
  const fitOf = new Map<string, number>();
  if (deps.serviceMen) {
    for (const id of vassalIds) {
      const house = await deps.houses.byId(id);
      if (house) fitOf.set(id, (await houseServiceMen(deps.serviceMen, house, input.today)).length);
    }
  }
  const year = dateOfDayIndex(input.today).year;
  const shieldOf = (houseId: string): ServiceEstimate =>
    serviceEstimate(fitOf.get(houseId) ?? serviceMen(publicOf(houseId)), {
      viewerHouseId: own.id,
      houseId,
      year,
    });
  const statusOf = (houseId: string): { hunger: HungerLevel | null; shield: ServiceEstimate } => ({
    hunger: worstHunger(entries.find((e) => e.house.id === houseId)),
    shield: shieldOf(houseId),
  });
  const status: HousePanelData['status'] = {};
  // hlad vidí jen pán u svých vazalů (vassalage.md – Co hráč vidí); u pánů jen štít
  for (const id of lordIds) status[id] = { ...statusOf(id), hunger: null };
  for (const id of vassalIds) status[id] = statusOf(id);

  const levyYearsOf = new Map<string, number>();
  for (const v of vassalages) {
    const dialog = await deps.dialogs.openFor(v.id, 'levy');
    if (dialog) levyYearsOf.set(v.id, dialog.years);
  }
  const agreements = vassalages.map((v): PanelAgreement => {
    const mine = v.lordHouseId === own.id;
    return {
      vassalageId: v.id,
      lordHouseId: v.lordHouseId,
      vassalHouseId: v.vassalHouseId,
      otherHouseId: mine ? v.vassalHouseId : v.lordHouseId,
      other: mine ? 'vassal' : 'lord',
      terms: v.terms,
      breaches: v.breaches,
      sinceDay: v.sinceDay,
      levyYears: levyYearsOf.get(v.id) ?? null,
    };
  });

  const tree = treeNodes.flatMap((node): PanelTreeNode[] => {
    const record = treeRecords.get(edgeKey(node));
    if (!record) return [];
    return [
      {
        house: publicOf(node.houseId),
        depth: node.depth,
        parentHouseId: node.parentHouseId,
        vassalageId: record.id,
        terms: record.terms,
        breaches: record.breaches,
        ...statusOf(node.houseId),
        ...(node.repeat ? { repeat: true as const } : {}),
      },
    ];
  });
  const treeAbove = aboveNodes.map((node): PanelAboveNode => ({
    house: publicOf(node.houseId),
    depth: node.depth,
    childHouseId: node.parentHouseId,
    ...(node.repeat ? { repeat: true as const } : {}),
  }));

  const negotiations = open.map((n): PanelNegotiation => {
    const otherId = n.initiatorHouseId === own.id ? n.recipientHouseId : n.initiatorHouseId;
    const last = n.rounds[n.rounds.length - 1];
    return {
      id: n.id,
      other: publicOf(otherId),
      myTurn: n.status === 'open' && respondingHouse({ ...n, status: 'open' }) === own.id,
      items: last?.items ?? [],
      message: last?.message ?? null,
      rounds: n.rounds.length,
      newcomer: n.newcomer,
    };
  });

  const actions = await panelActionsOf(
    deps,
    own,
    nearby.map((h) => h.houseId),
    now,
  );

  const invites: PanelInvite[] = [];
  for (const invite of allInvites) {
    if (isInviteUnused(invite, now)) {
      invites.push({ state: 'open', code: invite.code, validUntil: invite.validUntil });
    }
  }
  const openCount = invites.length;
  for (const invite of used) {
    invites.push({
      state: 'used',
      code: invite.code,
      house: usedHouseOf(usedHouseIds.get(invite.code) ?? null),
      played: (await deps.activity.distinctDays(invite.usedBy!)) >= INVITES.playedDays,
    });
  }

  return {
    hasHouse: true,
    own: {
      houseId: own.id,
      men: ownView?.men ?? [],
      senior: own.senior,
      lord: own.lord,
      successionCredits: await deps.successionCredits.unused(input.playerId),
      // vlastní rod hráč vidí přesně
      hunger: worstHunger(entries.find((e) => e.house.id === own.id)),
      shield: serviceMen(publicOf(own.id)),
    },
    agreements,
    tree,
    treeAbove,
    status,
    lords: lordIds.map(publicOf),
    vassals: vassalIds.map(publicOf),
    others: nearby,
    invites,
    freeInviteSlots: Math.max(0, INVITES.maxUnused - openCount),
    negotiations,
    actions,
    stewardships: await stewardshipsOf(deps, own.id),
    domainFood: await domainFoodOf(deps, input.playerId, agreements),
    wars: activeWars.map((w): PanelWar => ({
      warId: w.id,
      other: publicOf(warOpponent(w, own.id)),
      startedAt: w.startedAt,
      startedDay: w.startedDay,
      how: w.how,
      lastClashDay: w.lastClashDay,
    })),
    disputes: disputeRows.map((d): PanelDispute => ({
      id: d.id,
      role:
        d.lordHouseId === own.id
          ? 'lord'
          : d.plaintiffHouseId === own.id
            ? 'plaintiff'
            : 'defendant',
      lord: publicOf(d.lordHouseId),
      plaintiff: publicOf(d.plaintiffHouseId),
      defendant: publicOf(d.defendantHouseId),
      message: d.message,
      statement: d.statement,
      status: d.status,
      verdict: d.verdict,
      filedAt: d.filedAt,
      canJudge: d.lordHouseId === own.id && canJudgeNow(d, now),
      canAnswer: d.defendantHouseId === own.id && d.status === 'filed' && d.statement === null,
    })),
    fellows: fellowsShown.map((f) => ({ house: publicOf(f.houseId), lordHouseId: f.lordHouseId })),
    protectedUntil: deps.wars ? protectionEnd(own, await deps.wars.ownAttackAt(own.id), now) : null,
    isolated: own.placedAt === null,
    inviteReason: own.placedAt === null ? INVITE_NEEDS_PLACEMENT : null,
  };
}

/** Konec ochrany nového rodu, pokud ještě trvá; jinak null. */
function protectionEnd(
  house: { kind: 'player' | 'npc'; createdAt: Date; placedAt: Date | null },
  ownAttackAt: Date | null,
  now: Date,
): Date | null {
  // odříznutý rod je chráněn vždy – štít s počtem dní ukáže až umístění (newcomers.md)
  if (house.placedAt === null) return null;
  const until = houseProtectedUntil(house, ownAttackAt);
  return until !== null && until.getTime() > now.getTime() ? until : null;
}

/** Co potřebují akce vůči cizím rodům (`panelActionsOf`). */
export interface PanelActionsDeps {
  negotiations: NegotiationRepository;
  houses: Pick<HouseRepository, 'byId'>;
  /** Bez válek tlačítko opovědi nezašedne (`war: null`). */
  wars?: Pick<WarRepository, 'activeBetween' | 'ownAttackAt'>;
  villages?: Pick<VillageRepository, 'find'>;
}

/**
 * Akce hráče vůči cizím rodům – důvody zašednutí tlačítek podle pravidel `canOpen` a opovědi
 * války; web je jen zobrazí. Řádek Hráči panelu i klik na rod stromu (`houseActions`).
 */
export async function panelActionsOf(
  deps: PanelActionsDeps,
  own: { id: string },
  houseIds: readonly string[],
  now: Date,
): Promise<Record<string, PanelPlayerActions>> {
  const actions: Record<string, PanelPlayerActions> = {};
  await deps.negotiations.transaction(async (tx): Promise<void> => {
    const nearEdges = await tx.vassalages.edgesNear(own.id, 1);
    for (const houseId of houseIds) {
      const base = {
        now,
        fromAlive: true,
        toAlive: true,
        blockedByTarget: await tx.blocks(houseId, own.id),
        negotiationOpen: (await tx.openBetween(own.id, houseId)) !== null,
        rejectedByTargetAt: await tx.lastReject(own.id, houseId),
        edges: nearEdges,
      };
      actions[houseId] = {
        offer: canOpen({
          ...base,
          from: own.id,
          to: houseId,
          oath: { lord: own.id, vassal: houseId },
        }),
        request: canOpen({
          ...base,
          from: own.id,
          to: houseId,
          oath: { lord: houseId, vassal: own.id },
        }),
        blockedByMe: await tx.blocks(own.id, houseId),
        war: null,
      };
    }
  });
  // opověď války: ochrana nováčka, běžící válka a jednání (war.md – Co hráč vidí)
  if (deps.wars) {
    for (const houseId of houseIds) {
      const action = actions[houseId];
      if (!action) continue;
      action.war = await warReason(deps, deps.wars, houseId, own.id, now);
    }
  }
  return actions;
}

/** Důvod zašednutí tlačítka opovědi u rodu `targetId`; null – smí. */
async function warReason(
  deps: PanelActionsDeps,
  wars: Pick<WarRepository, 'activeBetween' | 'ownAttackAt'>,
  targetId: string,
  ownId: string,
  now: Date,
): Promise<string | null> {
  if (await wars.activeBetween(ownId, targetId)) return WAR_REASONS.atWar;
  const target = await deps.houses.byId(targetId);
  if (!target || target.endedAt !== null) return WAR_REASONS.extinct;
  if (target.placedAt === null) return NEWCOMER_REASONS.isolatedTarget;
  const left = protectionDaysLeft(
    houseProtectedUntil(target, await wars.ownAttackAt(targetId)),
    now,
  );
  if (left > 0)
    return protectedReason(
      deps.villages ? await houseName({ villages: deps.villages }, target) : UNNAMED_HOUSE,
      left,
    );
  const negotiating = await deps.negotiations.transaction((tx) => tx.openBetween(ownId, targetId));
  return negotiating ? 'Jednáte už.' : null;
}

/** Vsi rodu, které právě spravuje jiný rod, se jmény vsí. */
async function stewardshipsOf(deps: HousePanelDeps, houseId: string): Promise<PanelStewardship[]> {
  if (!deps.stewardships || !deps.villages) return [];
  const out: PanelStewardship[] = [];
  for (const s of await deps.stewardships.listByHolderHouse(houseId)) {
    const village = await deps.villages.find(s.villageId);
    out.push({
      villageId: s.villageId,
      villageName: village?.name ?? '',
      stewardHouseId: s.stewardHouseId,
    });
  }
  return out;
}

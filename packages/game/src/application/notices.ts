import type { CampaignNoticeKind } from '../domain/war';

/**
 * Druhy upozornění mezi hráči. Další úlohy plánu (nástupnictví, jednání, kampaně…) přidávají své
 * druhy do této unie; web k nim doplní text v `playerNoticeLine`.
 */
export type PlayerNoticeKind =
  /** Pozvaný hráč přijal pozvánku a je vazalem pána (úloha 1.8). */
  | 'invite-accepted'
  /**
   * Nováček (newcomers.md): pánovi došla žádost o přijetí za vazala – `{ negotiationId, houseId,
   * name }`; nováčka pán přijal – `{ houseId, name }`; všichni vybraní odmítli – `{ deadline }`;
   * po týdnu ho los přidělil pánovi (oběma `{ houseId, name }`, pánovi navíc `asLord: true`,
   * svobodnému `{ houseId: null }`);
   * pánovi, jehož žádost zanikla, protože nováčka vzal jiný – `{ houseId, name }`.
   */
  | 'newcomer-request'
  | 'newcomer-accepted'
  | 'newcomer-rejected-all'
  | 'newcomer-assigned'
  | 'newcomer-taken'
  /** Pozvaný hráč se rozehrál – pán se dozví, že pozvánka nepřišla vniveč (úloha 1.9). */
  | 'invitee-played'
  /** Hráčův muž zemřel – hráč hraje za jiného (nástupnictví hráče, úloha 2.4). */
  | 'player-succession'
  /** Jednání mezi rody (úloha 3.3) – payload `{ negotiationId, houseId, name }`, jen veřejné údaje. */
  | 'negotiation-offer'
  | 'negotiation-counter'
  | 'negotiation-accepted'
  | 'negotiation-rejected'
  | 'negotiation-withdrawn'
  /** Návrh bez odpovědi vypršel po lhůtě (absence.md) – oběma stranám, `name` = druhá strana. */
  | 'negotiation-expired'
  /**
   * Vazalství vypovězeno (úloha 4.2) – dostane ho celý strom kolem obou stran. Payload jen veřejné:
   * `{ lordHouseId, vassalHouseId, lordName, vassalName, byHouseId }`; druhá strana má navíc
   * `message` (vzkaz vypovídajícího).
   */
  | 'vassalage-renounced'
  /**
   * Roční Odvody (úloha 4.4): pánovi dorazí odvod – payload `{ vassalName, parts, arrivesDay,
   * years, message?, steward? }` (`parts` = `LevyPart[]`, jen odeslané řádky; `steward` – za
   * nepřítomného vazala odvedl správce, absence.md).
   */
  | 'levy-sent'
  /** Vazalovi se otevřel dialog Odvody – payload `{ lordName, years }`. */
  | 'levy-pending'
  /**
   * Za nepřítomného hráče odvedl Odvody po lhůtě správce (absence.md) – payload `{ lordName, kind,
   * parts, arrivesDay }` (`kind` = `levy` / `repay` / `tribute-send`).
   */
  | 'levy-steward'
  /** Spor (vassalage.md – Mír a spory): pánovi dorazila žaloba – payload `{ disputeId, name, otherName }`. */
  | 'complaint-filed'
  /** Obžalovaný se vyjádřil – payload `{ disputeId, name }`. */
  | 'complaint-answered'
  /**
   * Pán vynesl rozsudek – payload `{ disputeId, lordName, otherName, verdict, asDefendant }`
   * (`verdict` = `Verdict['kind']`).
   */
  | 'judgment-given'
  /**
   * Slib míru (vassalage.md – Slib míru mezi vazaly téhož pána): `pledge-broken` – pánovi, že jeho
   * vazal napadl jeho jiného vazala, `{ attackerName, defenderName, attackerHouseId,
   * defenderHouseId }`; `pledge-decided` – útočníkovi a napadenému, jak pán rozhodl, `{ lordName,
   * attackerName, defenderName, verdict }` (`verdict` = `attacker` / `defender` / `none`);
   * `pledge-defied` – NPC vazal téhož pána opověděl útočníkovi (pánovi, napadenému), `{ name,
   * attackerName }`.
   */
  | 'pledge-broken'
  | 'pledge-decided'
  | 'pledge-defied'
  /**
   * Žádost o pomoc (groups.md – Doplnění při Úloze B13, bod 7): `help-asked` – pánovi, že napadený
   * vazal prosí o muže, `{ dialogId, name, targetName, attackerName?, attackerHouseId? }` (útočník
   * chybí u starších upozornění); odpověď pánovi shodně `summons-sent`
   * napadenému.
   */
  | 'help-asked'
  /**
   * Odtržení (groups.md – Rozhodnutí 19): hlava rodu napadla vojvodu jiné vsi rodu, ten se s vsí
   * odtrhl – hlavě rodu `{ name, villageId, houseId }` (jméno vojvody, ves a nový rod).
   */
  | 'breakaway'
  /** Druhý rod tě zablokoval – payload `{ houseId, name }`. */
  | 'blocked'
  /** Rod ti opověděl válku (war.md – Začátek války) – payload `{ houseId, name }`. */
  | 'war-declared'
  /** Ochrana nového rodu brzy skončí (war.md – Ochrana nového hráče) – payload `{ daysLeft }`. */
  | 'protection-ending'
  /**
   * Průchod (war.md – Pohyb): `passage-announced` – rod ohlásil průchod tvým územím, payload
   * `{ passageId, houseId, name, etaDay }`; `passage-answered` – odpověď, `{ name, trust, message }`.
   */
  | 'passage-announced'
  | 'passage-answered'
  /**
   * Svolání (vassalage.md – Svolání): `summons-open` – pán svolává, `{ name }`; `summons-sent` –
   * vazal poslal muže, `{ name, men, message, steward?, lead? }` (`lead` – vede je sám, Úloha B8); `summons-lapsed` – nepřišel, `{ name }`;
   * `summons-steward` – za nepřítomného hráče poslal muže po lhůtě správce (absence.md),
   * `{ name, men }` (`name` = pán).
   */
  | 'summons-open'
  | 'summons-sent'
  | 'summons-lapsed'
  | 'summons-steward'
  /**
   * Ochrana pánem (vassalage.md – Ochrana vojskem): `protection-requested` – vazal žádá,
   * `{ name, villageId, villageName, message }`; `protection-sent` – pán poslal muže, `{ name, men }`;
   * `protection-recalled` – pán muže odvolal, `{ name }`.
   */
  | 'protection-requested'
  | 'protection-sent'
  | 'protection-recalled'
  /**
   * Ves se vzdala a připadla ti – jen starší záznamy (Začít znovu obránce ves vzdávalo do 12. 12.
   * 2026, teď rod převezme NPC – population.md); nový nevznikne. Payload `{ villageId, name,
   * journeyId }`.
   */
  | 'village-surrendered'
  /**
   * Rod se dozvěděl o křesťanství (christianity.md – Objev křesťanství; `advanceChristianity`) –
   * payload `{ year }` (herní rok objevu).
   */
  | 'christianity-known'
  /**
   * Ves hráče poprvé uslyšela o přepadení karavany (news.md – Co hráč vidí; Martin 8. 12. 2026:
   * „Chci upozornění“; `announceHeardRaids`) – jednou za přepadení na hráče, payload `{ villageId,
   * name, cell, day, home? }` (ves, kam zpráva došla první, políčko a den přepadení, políčko vsi).
   */
  | 'caravan-raid'
  /**
   * Tažení (`stepCampaigns`): `campaign-returned` – vojsko se vrátilo domů, payload
   * `{ campaignId, reason }` (`CampaignReturnReason`). Výjezd vojvody (`stepJourney`):
   * `journey-returned` – vojvoda se vrátil domů, payload `{ journeyId, leader }` (jméno vojvody);
   * `patrol-stopped` – hlídka na cestě nepustila hlouček výpravy dál, payload `{ journeyId, leader?,
   * female? }` (vůdce hloučku; plán 2026-12-05-patrols, Úloha 11).
   */
  | CampaignNoticeKind;

/** Upozornění pro hráče – řádek ve frontě; `id` roste, na něm stojí `after`. */
export interface PlayerNotice {
  id: number;
  playerId: string;
  kind: PlayerNoticeKind;
  /** Data podle druhu (jména, čísla); jen JSON. */
  payload: Record<string, unknown>;
  /** Herní den, ve kterém upozornění vzniklo. */
  gameDay: number;
  createdAt: Date;
  /** Kdy je hráč označil za přečtená, jinak null. */
  readAt: Date | null;
}

/** Nové upozornění – `id`, `createdAt` a `readAt` doplní úložiště. */
export type NewPlayerNotice = Omit<PlayerNotice, 'id' | 'createdAt' | 'readAt'> & {
  /**
   * Volitelný klíč: `post` s `ref`, který u téhož hráče už existuje, nic nezapíše (doručení po
   * pádu workeru). Bez `ref` se upozornění zapíše vždy.
   */
  ref?: string;
};

/** Port repozitáře upozornění mezi hráči. */
export interface NoticeRepository {
  /** Zapíše upozornění; viz `NewPlayerNotice.ref` (opakovaný klíč se zahodí). */
  post(notice: NewPlayerNotice): Promise<void>;
  /** Upozornění hráče s `id` větším než `afterId`, rostoucí podle `id`, nejvýš `limit`. */
  after(playerId: string, afterId: number, limit: number): Promise<PlayerNotice[]>;
  /**
   * Nepřečtená upozornění hráče od nejstaršího, nejvýš `limit`, a zároveň je označí za přečtená
   * (doručí se jen jednou, ani souběžné volání je nevrátí dvakrát).
   */
  takeUnread(playerId: string, limit: number): Promise<PlayerNotice[]>;
  /** Označí za přečtená upozornění hráče s `id` do `upToId` (včetně). */
  markRead(playerId: string, upToId: number): Promise<void>;
  /**
   * Stránka historie (panel Upozornění): přečtená i nepřečtená upozornění hráče od nejnovějšího,
   * jen s `id` menším než `beforeId` (null = od nejnovějšího), nejvýš `limit`. Nic neoznačuje.
   */
  page(
    playerId: string,
    beforeId: number | null,
    limit: number,
    /** Jen upozornění těchto druhů (záložka knihy – `ACTION_NOTICE_KINDS`); chybí – všechny. */
    kinds?: readonly PlayerNoticeKind[],
  ): Promise<PlayerNotice[]>;
}

/**
 * Kolik upozornění si hráč uchovává (návrh Clauda): `post` smaže starší než posledních tolik.
 * Přečtená se nemažou – jen se označí; hranice jen brání neomezenému růstu tabulky.
 */
export const NOTICES_KEPT_PER_PLAYER = 500;

/**
 * Je upozornění k reakci (absence.md – Upozornění jen to, na co je potřeba reagovat; Martin 12. 12.
 * 2026: „V upozorněních by měly být věci, na které je potřeba reagovat“)? K reakci jsou nebezpečí,
 * věci, které čekají na odpověď hráče, a nástupnictví; ostatní zprávy patří do kroniky a záložka
 * Upozornění v knize je nezobrazí (mizející řádek nahoře zůstává). Zařazení druhů, které návrh
 * nejmenuje, je návrh Clauda (plán 2026-12-12-actionable-notices – Rozhodnutí 1). Bez `default` –
 * nový druh musí autor zařadit.
 */
export function noticeNeedsAction(kind: PlayerNoticeKind): boolean {
  switch (kind) {
    // nebezpečí
    case 'war-declared':
    case 'foreign-army':
    case 'army-warned':
    case 'party-attacked':
    // přepadení karavany – Martin 8. 12. 2026: „Chci upozornění“ (nebezpečí na stezkách)
    case 'caravan-raid':
    // hlouček stojí u hlídky a čeká na rozkaz
    case 'patrol-stopped':
    // někdo čeká na odpověď
    case 'negotiation-offer':
    case 'negotiation-counter':
    case 'newcomer-request':
    // nováčka všichni odmítli – volí znovu
    case 'newcomer-rejected-all':
    case 'complaint-filed':
    case 'complaint-answered':
    case 'help-asked':
    case 'protection-requested':
    case 'summons-open':
    case 'levy-pending':
    case 'pledge-broken':
    case 'passage-announced':
    case 'protection-ending':
    // rod – hráč hraje za jiného muže
    case 'player-succession':
      return true;
    // do kroniky – návraty, útěk, výsledky jednání, nováčci, soud, odvody, vazalství, svolání…
    case 'campaign-returned':
    case 'campaign-disbanded':
    case 'journey-returned':
    case 'refuge-arrived':
    case 'refuge-caught':
    case 'messenger-caught':
    case 'negotiation-accepted':
    case 'negotiation-rejected':
    case 'negotiation-withdrawn':
    case 'negotiation-expired':
    case 'invite-accepted':
    case 'newcomer-accepted':
    case 'newcomer-assigned':
    case 'newcomer-taken':
    case 'invitee-played':
    case 'judgment-given':
    case 'pledge-decided':
    case 'pledge-defied':
    case 'levy-sent':
    case 'levy-steward':
    case 'vassalage-renounced':
    case 'breakaway':
    case 'blocked':
    case 'summons-sent':
    case 'summons-lapsed':
    case 'summons-steward':
    case 'protection-sent':
    case 'protection-recalled':
    case 'passage-answered':
    case 'group-traded':
    case 'group-trade-refused':
    case 'group-took':
    case 'group-take-refused':
    case 'christianity-known':
    case 'village-surrendered':
      return false;
  }
}

/** Všechny druhy upozornění – pořadí jen pro výčet (`ACTION_NOTICE_KINDS`). */
const ALL_NOTICE_KINDS: Readonly<Record<PlayerNoticeKind, true>> = {
  'invite-accepted': true,
  'newcomer-request': true,
  'newcomer-accepted': true,
  'newcomer-rejected-all': true,
  'newcomer-assigned': true,
  'newcomer-taken': true,
  'invitee-played': true,
  'player-succession': true,
  'negotiation-offer': true,
  'negotiation-counter': true,
  'negotiation-accepted': true,
  'negotiation-rejected': true,
  'negotiation-withdrawn': true,
  'negotiation-expired': true,
  'vassalage-renounced': true,
  'levy-sent': true,
  'levy-pending': true,
  'levy-steward': true,
  'complaint-filed': true,
  'complaint-answered': true,
  'judgment-given': true,
  'pledge-broken': true,
  'pledge-decided': true,
  'pledge-defied': true,
  'help-asked': true,
  breakaway: true,
  blocked: true,
  'war-declared': true,
  'protection-ending': true,
  'passage-announced': true,
  'passage-answered': true,
  'summons-open': true,
  'summons-sent': true,
  'summons-lapsed': true,
  'summons-steward': true,
  'protection-requested': true,
  'protection-sent': true,
  'protection-recalled': true,
  'village-surrendered': true,
  'christianity-known': true,
  'caravan-raid': true,
  'campaign-returned': true,
  'foreign-army': true,
  'campaign-disbanded': true,
  'army-warned': true,
  'refuge-arrived': true,
  'refuge-caught': true,
  'messenger-caught': true,
  'journey-returned': true,
  'patrol-stopped': true,
  'party-attacked': true,
  'group-traded': true,
  'group-trade-refused': true,
  'group-took': true,
  'group-take-refused': true,
};

/** Druhy upozornění k reakci – filtr stránky záložky Upozornění (`NoticeRepository.page`). */
export const ACTION_NOTICE_KINDS: readonly PlayerNoticeKind[] = (
  Object.keys(ALL_NOTICE_KINDS) as PlayerNoticeKind[]
).filter(noticeNeedsAction);

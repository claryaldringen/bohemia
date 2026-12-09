import type { Person, PersonRef } from '../village/types';
import type { GridCell } from '../village/people/world-grid';
import type { CampaignMember, CampaignState } from './campaign-types';
import type { Pos } from './march-grid';

// Hostitel nájezdu (plán 2026-12-06-groups – Úloha B3): část stavu, nad kterou běží nájezd (`raid.ts`),
// varování, posli a útěk (`alarm.ts`, `alarm-steward.ts`, `messenger.ts`, `evacuation.ts`). Dnes je
// hostitelem tažení (`CampaignState` ho splní beze změny), skupina výpravy ho dostane v Úloze B4
// (`raidHostOf`). Seznam polí = pole, která tyto funkce čtou nebo mění.

/** Stav, nad kterým běží nájezd, varování, posli a útěk. */
export type RaidHost = RaidUnits &
  Pick<
    CampaignState,
    | 'id'
    | 'seed'
    | 'tick'
    | 'day'
    | 'playerId'
    | 'leaderName'
    | 'commander'
    | 'deputy'
    | 'assembly'
    | 'target'
    | 'members'
    | 'groups'
    | 'supplies'
    | 'loot'
    | 'captives'
    | 'surrendered'
    | 'liveCommand'
    | 'ambush'
    | 'raidDay'
    | 'plagueUntil'
    | 'discovered'
    | 'battle'
    | 'guards'
    | 'alarm'
    | 'phase'
    | 'returnReason'
  >;

/**
 * Zajetí jednotkami (plán 2026-12-08-captives-forest-herds – Úloha 5; groups.md, řádek 39): hostitel
 * z výpravy (`captivesAsUnits`) vzdané neodvádí ani nebere do zajetí ve vsi – zapíše je do `taken`
 * a výprava je zajme jako jednotky (`takeCaptives`). Tažení a starší body výprav (volba Pobít /
 * Odvést / Nechat – `surrendered`) je nemají a jdou po staru.
 */
export interface RaidUnits {
  captivesAsUnits?: true;
  /**
   * Útěk do lesa jednotkami (Úloha 12 téhož plánu; groups.md, řádek 44): ves s hráčem jde do lesa
   * jako skupina výpravy svého hráče (`departFlight` – předání), ne skupinou uprchlíků. Rod hostitele
   * (`houseId`) – nepřítel, před kterým se lidé ukryli. Tažení nemá – po staru.
   */
  forestUnits?: { houseId: string };
  /** Vzdaní k zajetí jednotkou výpravy (jen s `captivesAsUnits`). */
  taken?: RaidTaken[];
  /**
   * Jídlo jen z domů (plán 2026-12-09-house-plunder – Úloha 4; groups.md – řádky 58–64): kořist
   * jídla ze vsi jen ze zapečetěných jam, které útočník našel (`raidLoot` – `housesOnly`), zbytek
   * výprava vyplení z domů. Tažení a starší nájezdy výprav ho nemají – po staru.
   */
  housesOnly?: true;
  /** Zrno odnesené při útěku (kg) – zapíše `reportRaid` na konci vyhraného boje `housesOnly`. */
  keptGrainKg?: number;
}

/** Vzdaný v nájezdu, chycený posel či dostižený uprchlík – snímek osoby ke dni zajetí. */
export interface RaidTaken {
  /** Jeho ves. */
  villageId: string;
  person: Person;
  cell: GridCell;
  pos: Pos;
  /** Zdraví z boje; chybí – plné. */
  health?: number;
  /** Ves věznitele (ves skupiny, která ho chytila); chybí – určí výprava. */
  captorVillageId?: string;
  /**
   * Zajetí už ves zapíše jiná událost (`messenger-caught`, `refuge-caught` s klíčem
   * `captivePrisonerKey`) – bez `captives-taken` (ta by zrušila nepřítomnost posla či uprchlíka).
   */
  reported?: true;
}

/** Klíč zajetí jednotkou výpravy `journeyId` – `journey:<výprava>:<ves>:<osoba>`. */
/** Síla muže hostitele v boji: síla při vyslání × čilost (mráz) – útočník v boji i pro správce vsi. */
export function memberStrength(m: Pick<CampaignMember, 'strength' | 'vigor'>): number {
  return m.strength * m.vigor;
}

export function captivePrisonerKey(journeyId: string, ref: PersonRef): string {
  return `journey:${journeyId}:${ref.villageId}:${ref.personId}`;
}

/** Co nájezd (`raidTick`) nechá na hostiteli – tažení (`campaign.ts`), později skupina výpravy. */
export interface RaidHooks {
  /**
   * Nájezd končí, skupiny jdou domů: `arrived` – nikdo nebrání (neškodné vojsko, hlídka odešla)
   * nebo útočníci drží bojiště, `routed` – útočníci poraženi.
   */
  turnBack(reason: 'arrived' | 'routed'): void;
  /** Kdo z útočníků v boji poslouchá pokyny (hráč, NPC velitel) – před každým taktem boje. */
  syncControl(): void;
  /** Pohled bojujících útočníků `eyes` na mapu cíle (znalost rodu) – po objevení staveb. */
  lookAtTarget(eyes: readonly Pos[]): void;
}

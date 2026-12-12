import type { Person, PersonRef } from '../village/types';
import type { GridCell } from '../village/people/world-grid';
import type { CampaignAlarm } from './alarm-types';
import type { BattleState } from './battle';
import type {
  CampaignGroup,
  CampaignGuard,
  CampaignLoot,
  CampaignMember,
  CampaignPhase,
  CampaignReturnReason,
  CampaignSupplies,
  CampaignTarget,
  CampaignVillage,
  SurrenderOrder,
} from './war-types';
import type { Pos } from './march-grid';

// Hostitel nájezdu (plán 2026-12-06-groups – Úloha B3): část stavu, nad kterou běží nájezd (`raid.ts`),
// varování, posli a útěk (`alarm.ts`, `alarm-steward.ts`, `messenger.ts`, `evacuation.ts`). Dřív jím
// bylo tažení, dnes ho skládá skupina výpravy (`raidHostOf`). Seznam polí = pole, která tyto funkce
// čtou nebo mění.

/** Stav, nad kterým běží nájezd, varování, posli a útěk. */
export type RaidHost = RaidUnits & RaidHostState;

/**
 * Pole hostitele nájezdu – dřív část stavu tažení, dnes je skládá skupina výpravy (`raidHostOf`).
 */
export interface RaidHostState {
  id: string;
  /** Seed tažení – náhoda taktu jen z něj a čísla taktu (`tickRandom`). */
  seed: number;
  /** Poslední spočtený takt (stav na jeho konci). */
  tick: number;
  /** Herní den posledního spočteného taktu – denní krok (jídlo, mráz) jednou za den. */
  day: number;
  phase: CampaignPhase;
  /** Vůdce tažení (hráč) a jméno hlavy rodu do kroniky. */
  playerId: string;
  leaderName: string;
  commander: PersonRef;
  deputy: PersonRef | null;
  assembly: CampaignVillage;
  target: CampaignTarget;
  members: CampaignMember[];
  groups: CampaignGroup[];
  supplies: CampaignSupplies;
  loot: CampaignLoot;
  /** Odvedení a zajatí (Ú6.10, Ú6.11). */
  captives: PersonRef[];
  /** Co se vzdanými (u tažení vedeného NPC rozkaz, u živého vedení výchozí volba). */
  surrendered?: SurrenderOrder;
  /** Velí hráčův muž – hráč vede živě (war.md – Velení). */
  liveCommand: boolean;
  /** Přepadení bez opovědi (kronika nájezdu); chybí – s opovědí, nebo neznámo (starší stav). */
  ambush?: true;
  /** Den, kdy tažení poslalo výsledek nájezdu do vsí (`raid-result`) – jen jednou; chybí – ještě ne. */
  raidDay?: number;
  /**
   * Vojsko nese mor (disasters.md – Mor; plán nákaz 2026-12-04 – Úloha 11): první den bez moru –
   * nakazilo se ve vsi s morem (shromáždění mužů, nájezd), nese ho `PLAGUE.carryDays`. Chybí –
   * nenese.
   */
  plagueUntil?: number;
  /** Objevené stavby cílové vsi (Ú6.14 – mlha války). */
  discovered: number[];
  /** Proč se vrací (od fáze `returning`). */
  returnReason: CampaignReturnReason | null;
  /** Boj na mapě cíle (war.md – Boj; Ú6.8) – od prvního taktu nájezdu; chybí – zatím nebojovali. */
  battle?: BattleState;
  /**
   * Hosté z ochrany pánem, kteří se v boji bránili se vsí (vassalage.md – Ochrana vojskem): číslo
   * v boji (záporné) → osoba v domovské vsi. Chybí – žádní hosté nebo boj ještě nezačal.
   */
  guards?: CampaignGuard[];
  /**
   * Varování, poslové a útěk do hradiště (war.md; plán 2026-11-09): vsi, které vojsko spatřily,
   * jejich poslové a skupiny uprchlíků. Chybí – nikdo vojsko zatím nespatřil (i starší bod).
   */
  alarm?: CampaignAlarm;
}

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

/** Co nájezd (`raidTick`) nechá na hostiteli – tažení (campaign.ts (zrušené tažení)), později skupina výpravy. */
export interface RaidHooks {
  /**
   * Nájezd končí, skupiny jdou domů: `arrived` – nikdo nebrání (neškodné vojsko, hlídka odešla)
   * nebo útočníci drží bojiště, `routed` – útočníci poraženi.
   */
  turnBack(reason: 'arrived' | 'routed'): void;
  /** Kdo z útočníků v boji poslouchá pokyny (hráč, NPC velitel) – před každým taktem boje. */
  syncControl(): void;
  /**
   * Před každým taktem boje, po `syncControl` – boj už stojí, i v prvním taktu (výprava: střelci
   * dostanou cíl dům za hradbou dřív, než vystřelí – `fireInBattle`).
   */
  beforeTick(): void;
  /** Pohled bojujících útočníků `eyes` na mapu cíle (znalost rodu) – po objevení staveb. */
  lookAtTarget(eyes: readonly Pos[]): void;
}

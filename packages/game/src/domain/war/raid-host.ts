import type { CampaignState } from './campaign-types';
import type { Pos } from './march-grid';

// Hostitel nájezdu (plán 2026-12-06-groups – Úloha B3): část stavu, nad kterou běží nájezd (`raid.ts`),
// varování, posli a útěk (`alarm.ts`, `alarm-steward.ts`, `messenger.ts`, `evacuation.ts`). Dnes je
// hostitelem tažení (`CampaignState` ho splní beze změny), skupina výpravy ho dostane v Úloze B4
// (`raidHostOf`). Seznam polí = pole, která tyto funkce čtou nebo mění.

/** Stav, nad kterým běží nájezd, varování, posli a útěk. */
export type RaidHost = Pick<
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

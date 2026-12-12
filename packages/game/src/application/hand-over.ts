/**
 * Předání rodu NPC (population.md – Rod převezme NPC; Martin 12. 12. 2026: „hráč může hru kdykoliv
 * opustit, tj. začít znovu. Jeho roli pak převezme nějaký NPC hráč.“). Rod zůstane ve světě celý
 * a vede ho NPC: sídla, výpravy a dialogy přejdou na **NPC účet** rodu – řádek uživatele bez
 * přihlašovacího účtu, id `npc-<houseId>` (přihlásit se za něj nejde). Rod dostane `kind 'npc'`
 * s tímto účtem (`holdsVillages` – houses.ts), takže pro něj platí NPC pravidla a vše, co jde po
 * hráči (worker, fronta vsí, zámek hráče), jde dál po NPC účtu.
 */

/** Id NPC účtu rodu `houseId` – čistá funkce, opakované předání dá týž účet. */
export function npcAccountId(houseId: string): string {
  return `npc-${houseId}`;
}

/** Výsledek předání: NPC účet a kolik řádků přešlo. */
export interface HandOverResult {
  /** Id NPC účtu, který rod teď drží (`npcAccountId`). */
  npcPlayerId: string;
  /** Sídla, která držel nebo čekal hráč (`owner_id`, `pending_owner_id`). */
  settlements: number;
  /** Živé výpravy hráče. */
  journeys: number;
  /** Otevřené a nesené dialogy hráče. */
  dialogs: number;
  /** Živé správy cizích vsí, kde rod je správcem hráče (`kind 'player'` → `'npc'`). */
  stewardships: number;
}

/** Port předání rodu NPC účtu – jedna transakce, adaptér jen přepisuje řádky. */
export interface HouseHandOverRepository {
  /**
   * Předá živý rod `houseId`, který patří hráči `fromPlayerId`, jeho NPC účtu v jedné transakci:
   * založí NPC účet (opakování ho nezdvojí), rod → `kind 'npc'` s NPC účtem, nearchivovaná sídla
   * hráče (i sídelní) a sídla čekající na hráče, živé výpravy, otevřené a nesené dialogy a živé
   * správy cizích vsí (`kind 'player'` → `'npc'`). Typ prémiové krajiny, upozornění, pozvánky,
   * nástupnictví bez losu a posun času zůstávají hráči. Rod hráči nepatří (už předaný, skončený,
   * neexistuje) → null a nic se nezmění; ze souběžných volání předá jedno.
   */
  handOverToNpc(input: {
    houseId: string;
    fromPlayerId: string;
    now: Date;
  }): Promise<HandOverResult | null>;
}

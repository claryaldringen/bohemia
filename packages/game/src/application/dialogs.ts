// Dialogy hráče (vassalage.md – Roční dialog 1. 11.): otázky, na které hráč odpovídá, když se mu
// to hodí – roční Odvody a jejich řádek splátek půjčky (`repay`), poplatky, odúmrť, svolání (`summons`) a rozsudek. Dialog drží server, ne
// prohlížeč; odpověď je podmíněná (`answer`), takže ze souběžných odpovědí uspěje jedna.

export type DialogKind =
  | 'levy'
  | 'repay'
  | 'trade-send'
  | 'fee-send'
  | 'tribute-send'
  | 'escheat'
  | 'summons'
  | 'judgment'
  /** Slib míru (vassalage.md – Slib míru mezi vazaly téhož pána): pán volí výpověď. */
  | 'pledge'
  /** Žádost o pomoc (plán 2026-12-11-peace-pledge – Úloha 4): napadený vazal prosí pána o muže. */
  | 'help';

/**
 * `open` – čeká na odpověď, `answered` – hráč odpověděl, `dropped` – zmizel (dohoda skončila),
 * `carried` – zprávu ještě nese posel (svolání – plán 2026-12-06-groups, Úloha B9): hráč dialog
 * nevidí, dokud posel nedojde (`reveal`).
 */
export type DialogStatus = 'open' | 'answered' | 'dropped' | 'carried';

export interface Dialog {
  id: string;
  playerId: string;
  kind: DialogKind;
  /** Jedinečný klíč dialogu (u Odvodů `levy:<vazalství>:<rok>`) – dvakrát se neotevře. */
  key: string;
  /** Na co se dialog vztahuje (u Odvodů id vazalství); s koncem vztahu dialog zmizí (`dropFor`). */
  refId: string;
  /** Herní rok, ke kterému dialog patří (u Odvodů rok 1. 11., kdy vznikl, nebo naposledy narostl). */
  year: number;
  /** Za kolik let dialog čeká (Odvody bez odpovědi: každý další 1. 11. o rok víc). */
  years: number;
  body: Record<string, unknown>;
  status: DialogStatus;
  createdAt: Date;
}

export interface NewDialog {
  playerId: string;
  kind: DialogKind;
  refId: string;
  year: number;
  body: Record<string, unknown>;
  /** `carried` – dialog vznikne na cestě (nese ho posel); chybí – hned otevřený. */
  status?: 'carried';
}

/** Port repozitáře dialogů. */
export interface DialogRepository {
  /** Otevře dialog s klíčem `key`; existuje-li už (jakýkoli stav), vrátí null a nic nezdvojí. */
  openOnce(key: string, input: NewDialog): Promise<Dialog | null>;
  /** Otevřený dialog druhu `kind` k `refId`, nebo null. */
  openFor(refId: string, kind: DialogKind): Promise<Dialog | null>;
  /**
   * Čekajícímu dialogu `key` posune rok na `toYear` a přičte rozdíl k `years`; podmíněně (jen
   * otevřený a `year < toYear`), takže opakování nic nezdvojí. Vrací přičtený počet let (0 – nic).
   */
  bumpYears(key: string, toYear: number): Promise<number>;
  /** Otevřené dialogy hráče, nejstarší první. */
  listOpen(playerId: string): Promise<Dialog[]>;
  byId(id: string): Promise<Dialog | null>;
  /**
   * Podmíněně označí dialog za zodpovězený: jen když má stav `expectedStatus`; true při změně.
   * `reply` (odpověď – u Svolání počet poslaných mužů a vzkaz) se přidá do `body`.
   */
  answer(
    id: string,
    expectedStatus: DialogStatus,
    reply?: Record<string, unknown>,
  ): Promise<boolean>;
  /** Všechny dialogy druhu `kind` k `refId` (v jakémkoli stavu), nejstarší první. */
  listFor(refId: string, kind: DialogKind): Promise<Dialog[]>;
  /** Všechny otevřené dialogy druhu `kind` (úloha světa – propadnutí Svolání s koncem války). */
  openOfKind(kind: DialogKind): Promise<Dialog[]>;
  /** Všechny dialogy druhu `kind`, které nese posel (`carried` – úloha světa svolání). */
  carriedOfKind(kind: DialogKind): Promise<Dialog[]>;
  /**
   * Posel došel: podmíněně (jen `carried`) otevře dialog a přidá `patch` do `body`; true při změně
   * – opakované doručení nic nezdvojí.
   */
  reveal(id: string, patch?: Record<string, unknown>): Promise<boolean>;
  /**
   * Podmíněně (jen `carried`) přidá `patch` do `body` – dialog zůstane nesený (posel nevyšel,
   * svolání nese pošta – `summonsByPost`); true při změně.
   */
  patchCarried(id: string, patch: Record<string, unknown>): Promise<boolean>;
  /** Podmíněně nechá otevřený nebo nesený dialog propadnout (stav `dropped`); true při změně. */
  lapse(id: string): Promise<boolean>;
  /** Otevřené a nesené dialogy k `refId` zmizí (stav `dropped`). */
  dropFor(refId: string): Promise<void>;
  /** Všechny otevřené a nesené dialogy hráče zmizí (jeho rod skončil). */
  dropOpenOf(playerId: string): Promise<void>;
}

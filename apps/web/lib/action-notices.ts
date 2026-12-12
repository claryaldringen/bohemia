// Stavy vsi k reakci v záložce Upozornění knihy (absence.md – Upozornění jen to, na co je potřeba
// reagovat; plán 2026-12-12-actionable-notices – Úloha 2). Nejsou to uložené zprávy: odvozují se
// z pohledu vsi a ukazují se, dokud trvají; číslo u knihy je počítá. Čistý modul – smí do
// prohlížeče.

import { plural } from './village-format';
import { lineNameNotice, villageNotices, type NoticeKind } from './village-notices';
import type { VillageView } from './village-view';

/**
 * Trvalé problémy vsi, na které má hráč reagovat (výčet z návrhu): jídlo, stavby, dílny bez
 * vstupu, humno, hřbitov, ohrady a rodina čeká na dům. Ostatní řádky `villageNotices` (zprávy,
 * počasí, zvěř…) do záložky nejdou. „Chybí osivo“ je jen jednorázová událost kroniky – trvalý
 * stav pohled nemá (plán – Rozhodnutí 4).
 */
export const ACTION_VILLAGE_NOTICES: ReadonlySet<NoticeKind> = new Set<NoticeKind>([
  'rationing',
  'hungry',
  'starving',
  'stalled',
  'no-charcoal',
  'no-ore',
  'no-clay',
  'no-wood',
  'carpenter-no-wood',
  'emergency-threshing',
  'threshing-floor-short',
  'cemetery-full',
  'pen-short',
  'oxen-short',
  'horses-short',
  'full-household',
]);

/** Stav vsi k reakci – řádek nad uloženými upozorněními. */
export interface ActionNotice {
  /** Klíč řádku (React) – druh stavu. */
  key: string;
  kind: 'line-name' | 'departure' | 'alarm' | NoticeKind;
  tone: 'info' | 'warn';
  text: string;
  /** Kolik mužů rodu čeká na jméno (jen `line-name` s víc než jedním). */
  count?: number;
  /** Co klik otevře: panel jména, panel odchodu, dvorec s varováním; null – nic (problém vsi). */
  open: 'line-name' | 'departure' | 'alarm' | null;
  /** Muž rodu pro panel jména (`line-name`). */
  personId?: number;
}

/**
 * Stavy vsi `view`, které čekají na hráče: muž rodu bez jména, mladší syn volí, kam odejde,
 * varovaná ves čeká na rozhodnutí a trvalé problémy vsi (`ACTION_VILLAGE_NOTICES`). Bez vsi, u vymřelé vsi a po konci hry nic.
 */
export function villageActionNotices(view: VillageView | null, gameOver = false): ActionNotice[] {
  if (!view || view.extinct || gameOver) return [];
  const out: ActionNotice[] = [];
  const line = lineNameNotice(view);
  if (line) {
    out.push({
      key: 'line-name',
      kind: 'line-name',
      tone: 'warn',
      text: line.text,
      ...(line.count > 1 ? { count: line.count } : {}),
      open: 'line-name',
      personId: line.personId,
    });
  }
  // panel odchodu je ve vsi vidět, dokud odchod čeká a výjezd ještě nevyrazil (VillageGame)
  const departure = view.pendingDeparture;
  if (departure && !view.journey) {
    const days = departure.daysLeft;
    out.push({
      key: 'departure',
      kind: 'departure',
      tone: 'warn',
      text: `Mladší syn volí, kam odejde – zbývá ${days} ${plural(days, 'den', 'dny', 'dní')}`,
      open: 'departure',
    });
  }
  // varovaná ves čeká, co hráč rozhodne (Úloha 6) – klik otevře dvorec s varováním
  if (view.alarmPending) {
    out.push({
      key: 'alarm',
      kind: 'alarm',
      tone: 'warn',
      text: 'Cizí vojsko – ves čeká na rozhodnutí',
      open: 'alarm',
    });
  }
  for (const notice of villageNotices(view)) {
    if (!ACTION_VILLAGE_NOTICES.has(notice.kind)) continue;
    out.push({
      key: notice.kind,
      kind: notice.kind,
      tone: notice.tone,
      text: notice.text,
      open: null,
    });
  }
  return out;
}

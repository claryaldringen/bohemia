// Zprávy (docs/design/news.md – Co je zpráva, Pravidla) – čisté funkce. Zpráva je fakt a den, od
// kterého ho ves (nebo nositel) zná: novinka světa, přepadení karavany, mor v cizí vsi. Zprávy
// nesou lidé ze vsi do vsi; o téže věci platí novější, novinky se nezapomínají, přepadení a mor
// po čase zastarají (`TIDINGS`).

import type { GridCell } from '../village/people/world-grid';
import { DISCOVERY_PREREQUISITE, type Discovery } from './rules-discoveries';
import { TIDINGS } from './rules-tidings';

/**
 * Co zpráva říká (news.md – Co je zpráva): novinka světa; přepadení karavany na políčku `cell`
 * dne `day` (jen místo a den – Martin 8. 12. 2026); mor ve vsi `villageId` (`name`, políčko `cell`,
 * null – neznámé) k dni `seen` je (`sick`), nebo není. `cells` – vzdálenost vsi s morem od
 * příjemce v políčkách mapy; doplní ji doručovatel, dál se nenese (`carriedTidings`). Ves sama
 * o sobě zapisuje mor s prázdným `villageId` – doplní ho doručovatel (plán zpráv – Rozhodnutí 2).
 */
export type TidingFact =
  | { kind: 'discovery'; discovery: Discovery }
  | { kind: 'raid'; cell: GridCell; day: number }
  | {
      kind: 'plague';
      villageId: string;
      name: string;
      cell: GridCell | null;
      seen: number;
      sick: boolean;
      cells?: number;
    };

/** Zpráva, kterou ves (nebo nositel) zná od dne `since`. */
export interface Tiding {
  fact: TidingFact;
  since: number;
}

/**
 * Kdo zprávu přinesl (news.md – Pravidla, Co hráč vidí) – jen slovo v kronice: kupci karavany,
 * výprava na trh, posel, zásilka, skupina výpravy, osadníci, hosté, uprchlý kupec, stopy
 * přepadení, cizina (nový rod), ves sama (přepadení na její mapě), přistěhovalí (vojvoda nebo
 * povýšený s rodinou z jiné vsi rodu – `lord-arrives`, `noble-arrives`).
 */
export type TidingSource =
  | 'merchants'
  | 'trip'
  | 'messenger'
  | 'shipment'
  | 'group'
  | 'settlers'
  | 'movers'
  | 'guests'
  | 'refugee'
  | 'traces'
  | 'abroad'
  | 'self';

/** Klíč zprávy – o téže věci (stejný klíč) platí jedna zpráva. */
export function tidingKey(fact: TidingFact): string {
  switch (fact.kind) {
    case 'discovery':
      return `discovery:${fact.discovery}`;
    case 'raid':
      return `raid:${fact.cell.x},${fact.cell.y}:${fact.day}`;
    case 'plague':
      return `plague:${fact.villageId}`;
  }
}

/** Zastaralá zpráva v den `day` (news.md – Rozhodnutí: zapomínání) – novinka nikdy. */
function isStale(fact: TidingFact, day: number): boolean {
  if (fact.kind === 'raid') return fact.day + TIDINGS.raidDays < day;
  if (fact.kind === 'plague') return fact.seen + TIDINGS.plagueDays < day;
  return false;
}

/** Přinese zpráva `heard` o téže věci víc než známá `known`? U moru novější pozorování, při shodě nemoc. */
function isNewer(heard: TidingFact, known: TidingFact): boolean {
  if (heard.kind !== 'plague' || known.kind !== 'plague') return false;
  if (heard.seen !== known.seen) return heard.seen > known.seen;
  return heard.sick && !known.sick;
}

/** Slyšené zprávy s předchůdkyněmi novinek (news.md – Objevy z ciziny; discoveries.md – Návaznost). */
function withPrerequisites(heard: readonly TidingFact[]): TidingFact[] {
  const out = [...heard];
  for (let i = 0; i < out.length; i++) {
    const fact = out[i]!;
    if (fact.kind !== 'discovery') continue;
    const before = DISCOVERY_PREREQUISITE[fact.discovery];
    if (before !== undefined) out.push({ kind: 'discovery', discovery: before });
  }
  return out;
}

/** Pevné pořadí slyšených zpráv – výsledek nezávisí na pořadí vstupu. */
function canonical(facts: readonly TidingFact[]): TidingFact[] {
  return facts
    .map((fact) => ({ fact, key: tidingKey(fact), json: JSON.stringify(fact) }))
    .sort((a, b) => compare(a.key, b.key) || compare(a.json, b.json))
    .map((e) => e.fact);
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Sloučí zprávy, které ves (nositel) zná, se slyšenými v den `day` (news.md – Pravidla): nová
 * zpráva platí od `day`; novinka přinese i předchůdkyně (`DISCOVERY_PREREQUISITE`); o moru
 * vyhraje novější pozorování (při shodě dne nemoc); zastaralé zprávy zmizí (`TIDINGS.raidDays`,
 * `plagueDays`); přepadení nejvýš `TIDINGS.maxRaids` nejnovějších. `next` seřazené podle klíče,
 * `learned` – fakta, která ves v `day` poznala (také podle klíče). Nezávisí na pořadí `heard`;
 * vstup nemění.
 */
export function mergeTidings(
  known: readonly Tiding[] | undefined,
  heard: readonly TidingFact[],
  day: number,
): { next: Tiding[]; learned: TidingFact[] } {
  const byKey = new Map<string, Tiding>();
  for (const t of known ?? []) {
    if (!isStale(t.fact, day)) byKey.set(tidingKey(t.fact), t);
  }
  const learned = new Set<string>();
  for (const fact of canonical(withPrerequisites(heard))) {
    if (isStale(fact, day)) continue;
    const key = tidingKey(fact);
    const old = byKey.get(key);
    if (old !== undefined && !isNewer(fact, old.fact)) continue;
    byKey.set(key, { fact: cloneFact(fact), since: day });
    learned.add(key);
  }
  const keep = newestRaids(byKey);
  const next = [...byKey.entries()]
    .filter(([key, t]) => t.fact.kind !== 'raid' || keep.has(key))
    .sort(([a], [b]) => compare(a, b));
  return {
    next: next.map(([, t]) => t),
    learned: next.filter(([key]) => learned.has(key)).map(([, t]) => t.fact),
  };
}

/** Klíče nejvýš `TIDINGS.maxRaids` nejnovějších přepadení (podle dne, pak klíče). */
function newestRaids(byKey: ReadonlyMap<string, Tiding>): Set<string> {
  const raids = [...byKey.entries()]
    .filter(([, t]) => t.fact.kind === 'raid')
    .map(([key, t]) => ({ key, day: t.fact.kind === 'raid' ? t.fact.day : 0 }))
    .sort((a, b) => b.day - a.day || compare(a.key, b.key));
  return new Set(raids.slice(0, TIDINGS.maxRaids).map((r) => r.key));
}

/**
 * Co nositel od vsi v den `day` dostane (news.md – Pravidla): zprávy známé do toho dne
 * (`since ≤ day`), nezastaralé, bez vzdálenosti `cells` (platí jen pro vlastníka) – podle klíče.
 */
export function carriedTidings(known: readonly Tiding[] | undefined, day: number): TidingFact[] {
  return (known ?? [])
    .filter((t) => t.since <= day && !isStale(t.fact, day))
    .map((t) => ({ key: tidingKey(t.fact), fact: cloneFact(t.fact, false) }))
    .sort((a, b) => compare(a.key, b.key))
    .map((e) => e.fact);
}

/** Kopie faktu; `cells: false` – bez vzdálenosti vsi s morem. */
function cloneFact(fact: TidingFact, cells = true): TidingFact {
  switch (fact.kind) {
    case 'discovery':
      return { kind: 'discovery', discovery: fact.discovery };
    case 'raid':
      return { kind: 'raid', cell: { ...fact.cell }, day: fact.day };
    case 'plague':
      return {
        kind: 'plague',
        villageId: fact.villageId,
        name: fact.name,
        cell: fact.cell === null ? null : { ...fact.cell },
        seen: fact.seen,
        sick: fact.sick,
        ...(cells && fact.cells !== undefined ? { cells: fact.cells } : {}),
      };
  }
}

/** Ves jako odesílatel nebo příjemce zpráv – id, jméno a políčko mapy světa (null – neznámé). */
export interface TidingPlace {
  villageId: string;
  name: string;
  cell: GridCell | null;
}

/**
 * Zprávy nositele pro příjemce `here` (news.md – Mor, body 1–2; plán zpráv – Rozhodnutí 2, Úloha 6):
 * mor, který ves zapsala sama o sobě (prázdné `villageId`), dostane odesílatele `sender` (bez
 * odesílatele zmizí – nikdo neví, o které vsi je); zpráva o moru příjemce samotného zmizí (ves ví
 * o sobě nejlíp – jinak by se „mor u nás“ od cizích držel rok); každá zpráva o moru dostane
 * vzdálenost `cells` – Čebyševova vzdálenost políčka příjemce od vsi s morem (chybí, je-li jedno
 * neznámé nebo příjemce chybí – nositel). Pořadí zůstává, vstup nemění.
 */
export function resolveTidings(
  facts: readonly TidingFact[],
  sender: TidingPlace | null,
  here: Pick<TidingPlace, 'villageId' | 'cell'> | null,
): TidingFact[] {
  const out: TidingFact[] = [];
  for (const fact of facts) {
    if (fact.kind !== 'plague') {
      out.push(cloneFact(fact));
      continue;
    }
    const own = fact.villageId === '';
    if (own && sender === null) continue;
    const villageId = own ? sender!.villageId : fact.villageId;
    if (here !== null && villageId === here.villageId) continue;
    const cell = own ? sender!.cell : fact.cell;
    const cells =
      here?.cell && cell
        ? Math.max(Math.abs(here.cell.x - cell.x), Math.abs(here.cell.y - cell.y))
        : undefined;
    out.push({
      kind: 'plague',
      villageId,
      name: own ? sender!.name : fact.name,
      cell: cell === null ? null : { x: cell.x, y: cell.y },
      seen: fact.seen,
      sick: fact.sick,
      ...(cells !== undefined ? { cells } : {}),
    });
  }
  return out;
}

/** Mor, který ves zapíše sama o sobě k dni `seen` (`sick` – je, nebo přešel); odesílatele doplní doručovatel. */
export function ownPlague(seen: number, sick: boolean): TidingFact {
  return { kind: 'plague', villageId: '', name: '', cell: null, seen, sick };
}

/** Přepadení karavany, o kterém hráč ví (`heardRaids`): fakt, den poznání a ves, kam zpráva došla první. */
export interface HeardRaid {
  /** `tidingKey` přepadení. */
  key: string;
  cell: GridCell;
  /** Den přepadení. */
  day: number;
  /** Den, kdy zprávu poznala ves `villageId` – nejdřív ze všech vsí hráče. */
  since: number;
  villageId: string;
}

/**
 * Přepadení, o kterých v den `day` vědí vsi hráče (news.md – Co hráč vidí – upozornění a značka na
 * mapě): každé jednou, s vsí, kam zpráva došla první (nejmenší `since`, při shodě dřívější ves
 * v pořadí `villages` – návrh Clauda); jen platná (`TIDINGS.raidDays`) a známá do toho dne
 * (`since ≤ day`). Seřazené podle klíče.
 */
export function heardRaids(
  villages: readonly { id: string; tidings?: readonly Tiding[] }[],
  day: number,
): HeardRaid[] {
  const first = new Map<string, HeardRaid>();
  for (const village of villages) {
    for (const t of village.tidings ?? []) {
      const fact = t.fact;
      if (fact.kind !== 'raid' || t.since > day || isStale(fact, day)) continue;
      const key = tidingKey(fact);
      const known = first.get(key);
      if (known !== undefined && known.since <= t.since) continue;
      first.set(key, {
        key,
        cell: { ...fact.cell },
        day: fact.day,
        since: t.since,
        villageId: village.id,
      });
    }
  }
  return [...first.values()].sort((a, b) => compare(a.key, b.key));
}

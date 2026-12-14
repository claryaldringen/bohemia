import { tidingsToCarry } from '../village/core/tidings';
import type { GridCell } from '../village/people/world-grid';
import { TIDINGS } from '../world/rules-tidings';
import { carriedTidings, mergeTidings, resolveTidings, type TidingFact } from '../world/tidings';
import { cellKey, MissingData, type TickContext, type TickOut } from './tick-context';
import type { CampaignVillage, RaidTraceSpot } from './war-types';
import { herdOnly } from './journey-animals';
import type { JourneyGroup, JourneyState } from './journey-types';
import { mapHostId } from './map-host';

// Zprávy výpravy (docs/design/news.md – Pravidla 1–2: skupiny; plán zpráv 2026-12-08 – Úloha 7,
// Rozhodnutí plánu 3): zprávy drží celá výprava (`JourneyState.tidings`). Stojí-li některý její
// hlouček na mapě vsi, výprava s ní zprávy vymění – nejvýš jednou za den a ves: vezme, co ves zná,
// a vsi řekne, co ves nezná (událost schránky `tidings`, zdroj `group`). Domovská ves není výjimka –
// výprava tak při vzniku vezme zprávy domova (i dalších domovů – lidé jiné vsi stojí u svého
// dvorce). Kdo z výpravy projde do 150 m od místa přepadení karavany, zprávu zná (stopy – news.md,
// Přepadení karavany, bod 2). Hlouček, který došel domů, přinese zprávy výpravy své vsi
// (`tidingsHome`). Výprava bez `tidings` (z doby před zprávami) nic nenese.

/**
 * Zprávy výpravy po pohybu taktu (mutuje): stopy přepadení u hloučků a výměna s vsemi na mapách
 * hloučků. Hlouček v budově (dům, hustý les) ani stádo bez lidí nikoho nepotká. Ves, která den ještě
 * nemá spočtený, krok zastaví (`MissingData`); zaniklá ves se přeskočí.
 */
export function journeyTidings(s: JourneyState, ctx: TickContext, out: TickOut): void {
  if (s.tidings === undefined || s.phase === 'done') return;
  const groups = s.groups.filter((g) => g.inside === undefined && !herdOnly(s, g));
  if (groups.length === 0) return;
  learnTraces(s, groups, ctx);
  if (s.talked !== undefined && s.talked.day !== s.day) delete s.talked;
  const maps = new Map<string, GridCell>();
  for (const g of groups) maps.set(cellKey(g.cell), g.cell);
  for (const cell of maps.values()) {
    const land = ctx.world.landscapeOf(cell);
    const villageId = land === null ? undefined : mapHostId(land);
    if (villageId === undefined || s.talked?.villageIds.includes(villageId)) continue;
    const village = ctx.world.villageAt(villageId, s.day);
    if (village === null) {
      if (ctx.world.villageGone?.(villageId)) continue;
      throw new MissingData([], [villageId]);
    }
    // ves mimo zprávy (testy, kalibrace) nic neví a nic neslyší
    if (village.tidings === undefined) continue;
    s.talked = { day: s.day, villageIds: [...(s.talked?.villageIds ?? []), villageId] };
    const place = {
      villageId,
      name: placeName(s, villageId, ctx),
      cell: s.localGrid ? null : { x: cell.x, y: cell.y },
    };
    // výprava vezme, co ves v ten den zná (i mor vsi o sobě – `tidingsToCarry`)
    hear(s, resolveTidings(tidingsToCarry(village, s.day), place, null));
    // ves slyší jen to, co nezná (nebo zná starší) – jako karavana (plán zpráv – Úloha 2)
    const known = village.tidings.filter((t) => t.since <= s.day);
    const give = resolveTidings(carriedTidings(s.tidings, s.day), null, place);
    const { learned } = mergeTidings(known, give, s.day);
    if (learned.length === 0) continue;
    out.events.push({
      villageId,
      day: s.day,
      ref: `journey:${s.id}:${villageId}:${s.day}`,
      body: { kind: 'tidings', tidings: learned, source: 'group' },
    });
  }
}

/**
 * Hlouček došel domů do vsi `home` (`finishGroup`): ves dostane zprávy výpravy (zdroj `group`)
 * na den `day` – jako návrat lidí; zprávu o moru vsi samotné ne (`resolveTidings`). Výprava bez
 * zpráv nic.
 */
export function tidingsHome(
  s: JourneyState,
  home: CampaignVillage,
  day: number,
  out: TickOut,
): void {
  if (s.tidings === undefined) return;
  const here = { villageId: home.villageId, cell: s.localGrid ? null : home.cell };
  const tidings = resolveTidings(carriedTidings(s.tidings, s.day), null, here);
  if (tidings.length === 0) return;
  out.events.push({
    villageId: home.villageId,
    day,
    ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
    body: { kind: 'tidings', tidings, source: 'group' },
  });
}

/** Výprava slyší `facts` v den taktu (mutuje) – stav se mění, jen když se něco dozvěděla. */
function hear(s: JourneyState, facts: readonly TidingFact[]): void {
  const { next, learned } = mergeTidings(s.tidings, facts, s.day);
  if (learned.length > 0 || next.length !== s.tidings!.length) s.tidings = next;
}

/**
 * Stopy přepadení u hloučků (news.md – Přepadení karavany, bod 2): hlouček do `traceReachM` od
 * místa boje (stopa bez místa – kdekoli na mapě) v den, kdy zpráva platí, přepadení zná. Svět bez
 * stop – nic; nenačtené – `MissingData`.
 */
function learnTraces(s: JourneyState, groups: readonly JourneyGroup[], ctx: TickContext): void {
  const on = ctx.world.raidTracesOn;
  if (on === undefined || s.localGrid) return;
  const facts: TidingFact[] = [];
  const traces = new Map<string, readonly RaidTraceSpot[]>();
  for (const g of groups) {
    const key = cellKey(g.cell);
    let here = traces.get(key);
    if (here === undefined) {
      const found = on(g.cell);
      if (found === null) throw new MissingData([{ ...g.cell }], []);
      here = found;
      traces.set(key, here);
    }
    for (const t of here) {
      if (t.day > s.day || s.day > t.day + TIDINGS.raidDays) continue;
      if (t.at !== undefined && distance(g.pos, t.at) > TIDINGS.traceReachM) continue;
      facts.push({ kind: 'raid', cell: { x: t.cell.x, y: t.cell.y }, day: t.day });
    }
  }
  if (facts.length > 0) hear(s, facts);
}

function distance(a: { x: number; z: number }, b: { x: number; z: number }): number {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dz * dz);
}

/** Jméno vsi do zprávy o jejím moru – domov výpravy, jinak ze světa (neznámé – prázdné). */
function placeName(s: JourneyState, villageId: string, ctx: TickContext): string {
  if (villageId === s.home.villageId) return s.home.name ?? '';
  return s.homes?.[villageId]?.name ?? ctx.world.villageNameOf?.(villageId) ?? '';
}

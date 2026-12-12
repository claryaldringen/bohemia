import { stewardHasGate } from '../village/fortification';
import type { GridCell } from '../village/people/world-grid';
import type { VillageState } from '../village/types';
import { alarmCellOf } from './alarm';
import type { AlarmVillage, CampaignAlarm } from './alarm-types';
import { returnDayAfter } from './flight';
import { outsidePresences } from './journey-inside';
import type { JourneyState } from './journey-types';
import type { RaidHost } from './raid-host';
import {
  MissingData,
  sameCell,
  villageEvent,
  type TickContext,
  type TickOut,
} from './tick-context';

// Brány správcem (fortifications.md – Kdo zavírá bránu, Martin 12. 12. 2026: „Bránu zavírá hráč
// nebo správce ve chvíli, kdy usoudí, že příchozí mají nepřátelské úmysly“; plán
// 2026-12-12-gate-control – Rozhodnutí plánu 4, 10 a 11): správce zavře brány vsi, když za ni
// při varování rozhoduje (`decideVillage`), a den po odchodu posledního nepřítele z mapy vsi je
// otevře (`returnDayAfter` – tentýž den, kdy vyvede lidi z útočiště). Stav vsi mění jen ves (událost
// `steward-gates`); do dne po rozhodnutí platí zavření ve výpravě útočníka hned jako překryv
// (`stewardGatesShut` → `withGatesShut` v `gridOf` a `battleFieldOf`). Jen det-math.

/**
 * Správce zavře brány vsi `v` (po poslovi a útěku v `decideVillage`): ves s bránou, o které
 * rozhoduje (`stewardHasGate` – použitelná, nezavřená hráčem), dostane událost
 * `steward-gates { closed: true }` na dnešek a varování záznam `gates`. Rozhoduje jednou – záznam
 * už je, nebo ves bránu nemá → nic.
 */
export function stewardShutGates(
  s: RaidHost,
  v: AlarmVillage,
  tick: number,
  village: Pick<VillageState, 'fortifications'>,
  out: TickOut,
): void {
  if (v.gates || !stewardHasGate(village)) return;
  v.gates = { day: s.day, tick, threatDay: s.day };
  villageEvent(s, out, v.villageId, s.day, { kind: 'steward-gates', closed: true });
}

/**
 * Platí ve výpravě s varováním `alarm` zavření bran vsi `villageId` správcem v den `day`, které
 * ves ještě nemusí znát (událost na den rozhodnutí – ves ji použije nejpozději další den; vzor
 * `journeyWrecks`)? Po otevření správcem už ne.
 */
export function stewardGatesShut(
  alarm: CampaignAlarm | undefined,
  villageId: string,
  day: number,
): boolean {
  const g = alarm?.villages.find((v) => v.villageId === villageId)?.gates;
  return g !== undefined && g.opened === undefined && day <= g.day + 1;
}

/**
 * Po rozhodnutích správce v taktu (`journeyAlarmStep`): dokud na mapě vsi stojí nepřítel
 * (`enemyStays` – i jiná výprava, kvůli které správce brány zavřel), posouvá se `threatDay`; v den
 * `returnDayAfter(threatDay)` správce brány otevře (`steward-gates { closed: false }`, jednou –
 * `opened`).
 */
export function stewardGatesStep(
  s: JourneyState,
  host: RaidHost,
  ctx: TickContext,
  out: TickOut,
): void {
  for (const v of host.alarm?.villages ?? []) {
    const g = v.gates;
    if (!g || g.opened) continue;
    if (enemyStays(s, v.villageId, alarmCellOf(v), ctx)) {
      g.threatDay = s.day;
      continue;
    }
    if (s.day < returnDayAfter(g.threatDay)) continue;
    villageEvent(host, out, v.villageId, s.day, { kind: 'steward-gates', closed: false });
    g.opened = true;
  }
}

/**
 * Výprava skončila (`journeyAlarmEnd`) a správce brány ještě neotevřel: otevře je v den
 * `returnDayAfter(threatDay)` (nejdřív dnes), nestojí-li na mapě vsi jiná výprava téhož rodu nebo
 * výprava, kvůli které správce brány také zavřel (`othersStay`) – tu nechá rozhodnout její vlastní
 * varování (vlastní záznam `gates`).
 */
export function stewardGatesEnd(
  s: JourneyState,
  host: RaidHost,
  ctx: TickContext,
  out: TickOut,
): void {
  for (const v of host.alarm?.villages ?? []) {
    const g = v.gates;
    if (!g || g.opened || othersStay(s, v.villageId, alarmCellOf(v), ctx)) continue;
    villageEvent(host, out, v.villageId, openDay(g, s.day), {
      kind: 'steward-gates',
      closed: false,
    });
    g.opened = true;
  }
}

/**
 * Výprava `s` končí bez dopočtu (Začít znovu po konci hry ji ukončí přímo – `restartGame`): brány,
 * které kvůli ní správce zavřel a ještě neotevřel – ves `villageId` je otevře v den `day` (jako
 * `stewardGatesEnd`; skupiny příbuzných se neřeší – končí všechny výpravy hráče).
 */
export function gatesLeftShut(
  s: Pick<JourneyState, 'alarm'>,
  today: number,
): { villageId: string; day: number }[] {
  return (s.alarm?.villages ?? []).flatMap((v) =>
    v.gates && !v.gates.opened ? [{ villageId: v.villageId, day: openDay(v.gates, today) }] : [],
  );
}

/** Den otevření bran po konci výpravy: den po odchodu nepřítele (`returnDayAfter`), nejdřív `today`. */
function openDay(g: NonNullable<AlarmVillage['gates']>, today: number): number {
  return Math.max(today, returnDayAfter(g.threatDay));
}

/**
 * Stojí na mapě `cell` vsi `villageId` nepřítel vsi – hlouček výpravy s živým mužem, nebo skupina
 * jiné výpravy, která vsi brání otevřít (`othersStay`)?
 */
function enemyStays(s: JourneyState, villageId: string, cell: GridCell, ctx: TickContext): boolean {
  const live = new Set(
    s.members.filter((m) => m.status === 'active' && m.captive === undefined).map((m) => m.group),
  );
  return (
    s.groups.some((g) => sameCell(g.cell, cell) && live.has(g.id)) ||
    othersStay(s, villageId, cell, ctx)
  );
}

/**
 * Stojí na mapě `cell` vsi `villageId` skupina jiné výpravy téhož rodu, nebo jiné výpravy, kvůli
 * které správce brány vsi zavřel a ještě neotevřel (`PartyPresence.shutGates` – každý nepřítel, o
 * kterém ves ví: skupina rodu ve válce s rodem vsi i útočník, kvůli kterému ves vyhlásila varování;
 * návrh Clauda)? Skupina, o které ves neví, otevření nezdrží. Nenačtené (`partiesOn`) – takt čeká.
 */
function othersStay(s: JourneyState, villageId: string, cell: GridCell, ctx: TickContext): boolean {
  const on = ctx.world.partiesOn;
  if (on === undefined) return false;
  const found = on(cell);
  if (found === null) throw new MissingData([{ ...cell }], []);
  return outsidePresences(found).some(
    (p) =>
      p.journeyId !== s.id &&
      (p.houseId === s.houseId || p.shutGates?.includes(villageId) === true) &&
      p.groups.some((g) => sameCell(g.cell, cell) && g.members.length > 0),
  );
}

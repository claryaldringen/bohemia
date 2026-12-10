import type { GridCell } from '../village/people/world-grid';
import { MissingData, sameCell, type TickContext, type TickOut } from './campaign-tick';
import { returnDayAfter } from './flight';
import { leaveBuilding, outsidePresences } from './journey-inside';
import { orderParty } from './journey-parties';
import type { JourneyState, PartyPresence } from './journey-types';

// Útěk do lesa při varování ve výpravě hráče napadené vsi (groups.md, řádky 44 a 53; plán
// 2026-12-08-captives-forest-herds – Úloha 12, Odpovědi Martina 8. 12. 2026 – otázka 4): lidé, které
// výprava převzala předáním (`adoptUnits` s `then` „Vejít do lesa“), ohlásí vsi (`refuge-joined` –
// od té chvíle jsou pryč s výpravou a jedí, co nesou). Skupina ukrytá v lese varováním (`byAlarm`)
// vyjde a jde domů sama den po odchodu nepřítele z mapy (`returnDayAfter` – jako návrat uprchlíků);
// nepřítel = skupina rodu, před kterým utekli, nebo rodu ve válce s rodem výpravy. Hráč ji smí
// vyvést dřív (Vyjít). Jen det-math.

/**
 * Po `settleInside`: převzetí uprchlíků vsi (`refuge-joined` den nato – `refuge-depart` přistál
 * nejpozději dnes) a návrat ukrytých varováním, když nepřítel mapu opustil.
 */
export function alarmForestStep(
  s: JourneyState,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  reportJoined(s, out);
  for (const g of [...s.groups]) {
    const inside = g.inside;
    if (inside?.kind !== 'forest' || inside.byAlarm === undefined) continue;
    if (enemyOn(s, inside.cell, inside.byAlarm.threat, ctx)) {
      inside.byAlarm.threatDay = s.day;
      continue;
    }
    if (s.day < returnDayAfter(inside.byAlarm.threatDay)) continue;
    leaveBuilding(s, g, tick, ctx, out);
    const party = s.parties.find((p) => p.id === g.party);
    if (party) orderParty(s, party, { kind: 'home' }, { cell: { ...g.cell }, pos: { ...g.pos } });
  }
}

/**
 * Uprchlíci s klíčem útěku (`JourneyMember.refuge`): ves dostane `refuge-joined` (lidé jedné vsi
 * a jednoho útěku v jedné události) a značka zmizí.
 */
function reportJoined(s: JourneyState, out: TickOut): void {
  const byRefuge = new Map<string, { villageId: string; refId: string; personIds: number[] }>();
  for (const m of s.members) {
    if (m.refuge === undefined) continue;
    const key = `${m.ref.villageId}|${m.refuge}`;
    let entry = byRefuge.get(key);
    if (!entry) {
      entry = { villageId: m.ref.villageId, refId: m.refuge, personIds: [] };
      byRefuge.set(key, entry);
    }
    entry.personIds.push(m.ref.personId);
    delete m.refuge;
  }
  for (const e of byRefuge.values()) {
    out.events.push({
      villageId: e.villageId,
      day: s.day + 1,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body: { kind: 'refuge-joined', refId: e.refId, journeyId: s.id, personIds: e.personIds },
    });
  }
}

/**
 * Stojí na mapě `cell` skupina nepřítele s živými lidmi – rodu `threat`, nebo rodu ve válce s rodem
 * výpravy (`enemyHouses`)? Fakta jiných výprav (`partiesOn`); nenačtená – takt čeká. Sdílí ho návrat
 * obránců mostu (`journey-defence.ts`).
 */
export function enemyOn(
  s: JourneyState,
  cell: GridCell,
  threat: string,
  ctx: TickContext,
): boolean {
  const on = ctx.world.partiesOn;
  if (on === undefined) return false;
  const found: readonly PartyPresence[] | null = on(cell);
  if (found === null) throw new MissingData([{ ...cell }], []);
  const enemies = ctx.world.enemyHouses;
  // lidé zavření v kostele nejsou vidět (Úloha 6 plánu 2026-12-10-church-attack)
  return outsidePresences(found).some(
    (p) =>
      p.houseId !== s.houseId &&
      (p.houseId === threat || enemies?.has(p.houseId) === true) &&
      p.groups.some((g) => sameCell(g.cell, cell) && g.members.length > 0),
  );
}

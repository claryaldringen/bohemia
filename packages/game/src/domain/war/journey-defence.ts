import { sameCell, type GridCell } from '../village/people/world-grid';
import type { TickContext, TickOut } from './campaign-tick';
import { returnDayAfter } from './flight';
import { enemyOn } from './journey-hide';
import { turnHome } from './journey-parties';
import type { JourneyParty, JourneyState } from './journey-types';

// Obránci mostu jako skupina hráče vsi (plán 2026-12-10-bridge-defence – Úloha 4; groups.md, řádky
// 38 a 53): správce předá ozbrojené muže vsi výpravě hráče vsi (`adoptUnits` s `then` Útok na
// sekáče). Výprava je ohlásí vsi (`defence-joined` – od té chvíle jsou pryč s výpravou, ves je živí
// doma). Bojují jako při ruční obraně (`journey-fight.ts` – za okraj mapy nepronásledují, cíl mimo
// jejich mapu útok ukončí); den po odchodu nepřítele z mapy jdou domů sami (`returnDayAfter` – jako
// návrat uprchlíků); dřív jen po zlomu v boji nebo po čekání bez rozkazu jako každá skupina.
// Nepřítel = skupina rodu útočníka (`threat`) nebo rodu ve válce s rodem výpravy. Rozkaz hráče
// obranu převezme (`defends` zmizí). Jen det-math.

/**
 * Po `alarmForestStep`: převzetí obránců vsi (`defence-joined`) a návrat obránců domů, když nepřítel
 * mapu opustil.
 */
export function bridgeDefenceStep(s: JourneyState, ctx: TickContext, out: TickOut): void {
  reportJoined(s, out);
  for (const p of [...s.parties]) {
    const defends = p.defends;
    if (defends === undefined) continue;
    if (partyCells(s, p).some((cell) => enemyOn(s, cell, defends.threat, ctx))) {
      defends.threatDay = s.day;
      continue;
    }
    if (s.day < returnDayAfter(defends.threatDay)) continue;
    // napadenou skupinu drží boj jiné výpravy – domů až po propuštění (`released`)
    if (p.engaged !== undefined) continue;
    turnHome(s, p);
  }
}

/** Mapy hloučků skupiny `p` (bez opakování, v pořadí hloučků). */
function partyCells(s: JourneyState, p: JourneyParty): GridCell[] {
  const cells: GridCell[] = [];
  for (const g of s.groups) {
    if (g.party === p.id && !cells.some((c) => sameCell(c, g.cell))) cells.push(g.cell);
  }
  return cells;
}

/**
 * Obránci s klíčem předání (`JourneyMember.defence`): ves dostane `defence-joined` (lidé jedné vsi
 * v jedné události, den předání) a značka zmizí.
 */
function reportJoined(s: JourneyState, out: TickOut): void {
  const byVillage = new Map<string, number[]>();
  for (const m of s.members) {
    if (m.defence === undefined) continue;
    const ids = byVillage.get(m.ref.villageId) ?? [];
    ids.push(m.ref.personId);
    byVillage.set(m.ref.villageId, ids);
    delete m.defence;
  }
  for (const [villageId, personIds] of byVillage) {
    out.events.push({
      villageId,
      day: s.day,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body: { kind: 'defence-joined', journeyId: s.id, personIds },
    });
  }
}

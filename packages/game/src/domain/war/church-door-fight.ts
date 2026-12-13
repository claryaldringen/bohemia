import { sameCell } from '../village/people/world-grid';
import { FORTIFICATIONS } from '../village/rules/rules-fortifications';
import type { BattleState, Fighter } from './battle';
import type {
  DoorSeat,
  JourneyFight,
  JourneyState,
  PartyPresence,
  PartyTarget,
} from './journey-types';
import { inFight } from './orders';
import { WAR } from './rules-war';

// Boj u dveří kostela a obydlí (groups.md – řádek 56; plán 2026-12-10-church-attack – Rozhodnutí plánu 6,
// Úloha 9): po vyražení dveří (`journey-church-door.ts`) se bojuje jako v boji skupin s lidmi
// v kostele (`openDoorFight` v `journey-fight.ts`), ale u dveří bojuje naráz jen
// `WAR.churchDoor.attackers` útočníků (Otázka 3 – do odpovědi doporučení) proti
// `FORTIFICATIONS.defense.gateMen` obráncům (jako brána palisády). Ostatní čekají ve frontě
// (`Fighter.waiting`) – nikdo na ně neútočí a oni nikoho. Padne-li, vzdá-li se či uteče muž
// u dveří, nastoupí v dalším taktu další v pořadí – útočníci podle pořadí v boji (pořadí lidí
// skupiny), obránci napřed muži rodu (jako na věž nad branou). Výhoda úzkého vchodu je jen fronta –
// obránce u dveří nemá žádný bonus síly. Vyjdou-li obránci z kostela (hořící střecha – `smoke-out`),
// fronta zmizí a boj jde dál venku. U obydlí (dům, dílna, dvorec) se dveře nevyrážejí – boj u dveří
// začne, jakmile útočníci dojdou ke dveřím (plán Dobývání budov – Úloha 5). Pevné pořadí, bez losu –
// vcelku = po kouscích.

/**
 * Fronta u dveří před taktem boje `b`: z bojovníků na nohou (`inFight`) stojí u dveří nejvýš
 * `WAR.churchDoor.attackers` prvních útočníků a `FORTIFICATIONS.defense.gateMen` prvních obránců
 * (napřed muži rodu – `line`, pak ostatní, obojí v pořadí bojovníků), ostatní čekají (`waiting`).
 * Kdo leží, utekl, utíká či se vzdal, nečeká. Mutuje `b`.
 */
export function doorQueue(b: BattleState): void {
  const standing = b.fighters.filter(inFight);
  const attackers = standing.filter((f) => f.side === 'attack');
  const defenders = standing.filter((f) => f.side === 'defend');
  const order = [...defenders.filter((f) => f.line), ...defenders.filter((f) => !f.line)];
  const atDoor = new Set<Fighter>([
    ...attackers.slice(0, WAR.churchDoor.attackers),
    ...order.slice(0, FORTIFICATIONS.defense.gateMen),
  ]);
  for (const f of b.fighters) {
    if (inFight(f) && !atDoor.has(f)) f.waiting = true;
    else delete f.waiting;
  }
}

/** Fronta u dveří zmizí – obránci vyšli z kostela, boj jde dál venku (nikdo nečeká). Mutuje boj. */
export function leaveDoor(fight: JourneyFight): void {
  delete fight.door;
  for (const f of fight.battle.fighters) delete f.waiting;
}

/** Hlouček z faktů `x` stojí uvnitř budovy, u jejíchž dveří se bojuje (`door`)? */
function insideSeat(x: PartyPresence, door: DoorSeat): boolean {
  if ('churchId' in door) {
    return x.church?.villageId === door.villageId && x.church.churchId === door.churchId;
  }
  return x.house?.villageId === door.villageId && x.house.dwellingId === door.dwellingId;
}

/**
 * Jsou lidé cíle boje u dveří `fight` podle faktů mapy `facts` (všechny, i v budově) pořád v jeho
 * budově (kostele či obydlí) – hlouček s lidmi na mapě boje? Boj bez dveří – false.
 */
export function doorHeld(fight: JourneyFight, facts: readonly PartyPresence[]): boolean {
  const door = fight.door;
  if (door === undefined) return false;
  const t = fight.target;
  return facts.some(
    (x) =>
      x.journeyId === t.journeyId &&
      x.partyId === t.partyId &&
      insideSeat(x, door) &&
      x.groups.some((g) => sameCell(g.cell, fight.cell) && g.members.length > 0),
  );
}

/**
 * Skupina `d` je poražená u dveří `door`: u kostela v záznamu `JourneyChurch.beaten` (kostel se pak
 * plení a zapálí – `approachChurch`), u obydlí v `JourneyState.doors` (budova je k dispozici –
 * `buildingsAtHand`). Záznam chybí – založí ho. Mutuje stav.
 */
export function markBeaten(s: JourneyState, door: DoorSeat, d: PartyTarget): void {
  const { journeyId, partyId, playerId, houseId, villageId } = d;
  const beaten = { kind: 'party' as const, journeyId, partyId, playerId, houseId, villageId };
  if ('churchId' in door) {
    const job = (s.churches ?? []).find(
      (c) => c.villageId === door.villageId && c.churchId === door.churchId,
    );
    if (job) (job.beaten ??= []).push(beaten);
    else {
      (s.churches ??= []).push({
        villageId: door.villageId,
        churchId: door.churchId,
        beaten: [beaten],
      });
    }
    return;
  }
  const job = (s.doors ?? []).find(
    (x) => x.villageId === door.villageId && x.dwellingId === door.dwellingId,
  );
  if (job) job.beaten.push(beaten);
  else {
    (s.doors ??= []).push({
      villageId: door.villageId,
      dwellingId: door.dwellingId,
      beaten: [beaten],
    });
  }
}

/** Boj u dveří `fight` útočníci vyhráli: skupina cíle je poražená (`markBeaten`). Mutuje stav. */
export function beatAtDoor(s: JourneyState, fight: JourneyFight): void {
  if (fight.door !== undefined) markBeaten(s, fight.door, fight.target);
}

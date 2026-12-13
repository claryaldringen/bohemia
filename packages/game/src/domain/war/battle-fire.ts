import {
  battleWalls,
  type BattleField,
  type BattleFort,
  type BattleState,
  type Fighter,
} from './battle';
import { canShoot, quiverOf } from './arrows';
import type { TickContext, TickOut } from './tick-context';
import { arrowSpot, inBowRange } from './journey-arrows';
import { burnedEquipment, burnLeft, lightBuilding } from './journey-burn';
import { onLadder } from './ladders';
import type { BuildingTarget, JourneyRaid, JourneyState } from './journey-types';
import type { Pos } from './march-grid';
import { inFight } from './orders';
import { battleFieldOf } from './raid';
import type { RaidHost } from './raid-host';
import { withinWalls } from './wall-defense';

// Zápalné šípy v boji nájezdu – dům za hradbou (groups.md – řádky 59, 60, 62; Útok na dům –
// rozhodnutí plánu 1 a 9; plán 2026-12-09-house-plunder – Úloha 8). Dům uvnitř opevnění, které
// v boji nemá otvor (zavřené brány, žádná mezera ani průlom), muži nevyplení – střelci skupiny
// (útočníci s lukem a aspoň jedním šípem – `canShoot`) střílí na dům už během boje: dostanou cíl `Fighter.fireAt` a místo
// střelby venku před hradbou (`arrowSpot`), jdou tam a na lidi mezitím nestřílí (`battle.ts` –
// `fightStep`). Doškový dům chytne hned, jak první z nich stojí v dostřelu – bez doby a bez nového
// čísla; zapálení stojí jeden šíp prvního z nich v dostřelu (archery.md – Pravidla 1.2); shoří se
// vším, co v něm je (`building-fire.left`). Opevnění se otevře (průlom, brána) –
// `fireAt` zmizí, dům se plení po boji. Jen det-math.

/** Leží `pos` uvnitř obvodu opevnění bojiště, které v boji nemá otvor (`battleWalls` – `openings`)? */
export function shutInFort(field: BattleField, b: BattleState, pos: Pos): boolean {
  if (field.forts.length === 0) return false;
  const walls = battleWalls(field, b);
  return field.forts.some(
    (bf, fi) => withinWalls(bf, pos) && (walls.openings[fi]?.length ?? 0) === 0,
  );
}

/**
 * Takt šípů v boji nájezdu `raid` (po taktu boje – `raidStep`): skupiny nájezdu s cílem dům vsi
 * nájezdu, který výprava ještě nezapálila a který leží za hradbou bez otvoru (`shutInFort`). Stojí-li
 * střelec skupiny (útočník s lukem a šípem v boji – i prolamující či jdoucí pro žebřík, ne lezec na
 * žebříku) v dostřelu domu (`inBowRange`), dům chytne (`lightBuilding` s `arrows`, `left` = zásoby
 * domu – `houseFood`) a `fireAt` zmizí; jinak střelci, kteří bojují (stav `fight`), dostanou
 * `fireAt` s místem střelby venku před hradbou (`arrowSpot` – nejblíž střelci, kam po mřížce
 * dojde). Boj skončil, nebo dům už není za hradbou – `fireAt` zmizí. Mění stav na místě.
 */
export function fireInBattle(
  s: JourneyState,
  raid: JourneyRaid,
  host: RaidHost,
  ctx: TickContext,
  out: TickOut,
): void {
  const b = host.battle;
  if (!b) return;
  const targets = s.parties.filter(
    (p) =>
      raid.parties.includes(p.id) &&
      p.attack?.kind === 'building' &&
      p.attack.mode !== 'enter' &&
      p.attack.villageId === raid.target.villageId,
  );
  if (b.outcome !== 'ongoing' || targets.length === 0) {
    for (const f of b.fighters) delete f.fireAt;
    return;
  }
  const field = battleFieldOf(host, ctx);
  const outside = (q: Pos): boolean => !field.forts.some((bf) => withinWalls(bf, q));
  for (const p of targets) {
    const t = p.attack as BuildingTarget;
    const groups = new Set(s.groups.filter((g) => g.party === p.id).map((g) => g.id));
    // střelec skupiny v boji, který nestojí na žebříku – dům zapálí, stojí-li v dostřelu, i když
    // zrovna prolamuje nebo jde pro žebřík (u hradby bez průchodu do toho jde hned v prvním taktu)
    const shooters = b.fighters.filter(
      (f) =>
        f.side === 'attack' && canShoot(f) && inFight(f) && !onLadder(f, b) && groups.has(f.group),
    );
    // na místo střelby jdou jen ti, kdo bojují – prolamující a nosič žebříku práci nenechají
    const archers = shooters.filter((f) => f.state === 'fight');
    const lit = (s.burns ?? []).some(
      (x) => x.villageId === t.villageId && x.dwellingId === t.dwellingId,
    );
    if (lit || shooters.length === 0 || !shutInFort(field, b, t.pos)) {
      clearFire(b.fighters, t.dwellingId);
      continue;
    }
    const shooter = shooters.find((f) => inBowRange(f.pos, t.pos));
    if (shooter) {
      shooter.quiver = quiverOf(shooter) - 1;
      lightBuilding(s, t, ctx, out, burnLeft(s, t, ctx), true, burnedEquipment(s, t, ctx));
      clearFire(b.fighters, t.dwellingId);
      continue;
    }
    for (const f of archers) {
      if (f.fireAt?.dwellingId === t.dwellingId) continue;
      const spot = arrowSpot(field.grid, f.pos, t.pos, outside);
      if (spot !== null) f.fireAt = { dwellingId: t.dwellingId, pos: spot };
    }
  }
}

function clearFire(fighters: readonly Fighter[], dwellingId: number): void {
  for (const f of fighters) if (f.fireAt?.dwellingId === dwellingId) delete f.fireAt;
}

/**
 * Důvod u kurzoru, když k domu `house` vůdce výběru z `from` nedojde a nikdo z výběru nemá luk
 * (groups.md – řádky 60 a 62; plán 2026-12-09-house-plunder – Rozhodnutí plánu 9, Úloha 11): dům leží
 * uvnitř opevnění vsi `forts` a vůdce venku – za hradbou; jinak za vodou. `what` – co se zapaluje
 * (dům, nebo kostel – plán 2026-12-10-church-attack, Úloha 5). `lack` – luky ve výběru jsou, ale
 * nikdo nemá šíp: „… a nikdo nemá šípy.“ (archery.md – Rozhodnutí plánu 16).
 */
export function arrowRefusal(
  forts: readonly BattleFort[],
  from: Pos,
  house: Pos,
  what: 'Dům' | 'Kostel' = 'Dům',
  lack: ArrowLack = 'luk',
): string {
  const walled = forts.some((bf) => withinWalls(bf, house) && !withinWalls(bf, from));
  return `${what} je za ${walled ? 'hradbou' : 'vodou'} a nikdo nemá ${lack}.`;
}

/** Co výběru chybí k zápalným šípům: luk, šípy (luky má, toulce prázdné), nebo pěší střelec (luky mají jen jezdci). */
export type ArrowLack = 'luk' | 'šípy' | 'pěšího s lukem';

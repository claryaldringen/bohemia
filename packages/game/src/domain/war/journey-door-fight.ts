import { sameCell, type GridCell } from '../village/people/world-grid';
import { markBeaten } from './church-door-fight';
import { approach, endAttack, openDoorFight } from './journey-fight';
import { factsOn, outsidePresences } from './journey-inside';
import { sameTarget } from './journey-parties';
import { menAtSite } from './journey-site';
import type {
  DoorSeat,
  JourneyGroup,
  JourneyParty,
  JourneyState,
  PartyPresence,
  PartyTarget,
} from './journey-types';
import type { Pos } from './march-grid';
import { WAR } from './rules-war';
import type { TickContext, TickOut } from './tick-context';

// Boj u dveří a konec po zapálení společné pro kostel (`journey-church.ts`) a obydlí
// (`journey-burn.ts`; plán Dobývání budov – Úloha 5): útočníci jdou ke dveřím, bijí se s lidmi
// z faktů mapy podle `church-door-fight.ts` a po zapálení jdou za těmi, kdo z budovy vyšli.

/** Cíl Útoku na budovu: mapa a bod u dveří (`ChurchTarget`, `BuildingTarget`). */
interface SiteTarget {
  cell: GridCell;
  pos: Pos;
}

/** Skupina z faktů `x` jako cíl Útoku na skupinu. */
export function partyTargetOf(x: PartyPresence): PartyTarget {
  const { journeyId, partyId, playerId, houseId, villageId } = x;
  return { kind: 'party', journeyId, partyId, playerId, houseId, villageId };
}

/**
 * Skupiny jiných výprav z faktů `presences` (hloučky v budově) jako cíle Útoku na skupinu, každá
 * jednou (pořadí z fakt). Vlastní výprava `journeyId` se nepočítá – budova cizí vsi.
 */
export function defendersOf(presences: readonly PartyPresence[], journeyId: string): PartyTarget[] {
  const found: PartyTarget[] = [];
  for (const x of presences) {
    if (x.journeyId === journeyId || found.some((d) => sameTarget(d, x))) continue;
    found.push(partyTargetOf(x));
  }
  return found;
}

/**
 * Boj u dveří budovy `t` (`door`) se skupinou `d` z budovy: hloučky `own` jdou ke dveřím
 * (`menAtSite`); stojí-li tam někdo, otevře se boj u dveří (`openDoorFight` – lidé skupiny z faktů
 * mapy `inside`, fronta `doorQueue`). Bojuje-li skupina v boji jiné výpravy, útočníci počkají
 * u dveří. Nikdo z lidí v budově nemůže bojovat (ranění) – skupina je poražená (`markBeaten`);
 * útočníci nemají nikoho k boji – útok skončí. Mění stav na místě.
 */
export function fightAtDoor(
  s: JourneyState,
  p: JourneyParty,
  own: readonly JourneyGroup[],
  t: SiteTarget,
  inside: readonly PartyPresence[],
  door: DoorSeat,
  d: PartyTarget,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  if (menAtSite(s, p, own, t, WAR.burn.reachM, out) === 0) return;
  const x = inside.find((y) => sameTarget(y, d));
  if (x === undefined || (x.fight !== null && x.fight.journeyId !== s.id)) return;
  const start = openDoorFight(s, p, d, t.cell, x, door, tick, ctx, out);
  if (start === 'no-defenders') markBeaten(s, door, d);
  else if (start === 'no-attackers') endAttack(s, p, out);
}

/**
 * Po zapálení (Rozhodnutí plánu 8 útoku na kostel): první skupina z `defenders` (zapsaných při
 * zapálení), která podle faktů mapy stojí venku s lidmi na mapě budovy, je nový cíl – Útok na
 * skupinu (`approach` v tomto taktu: v dohledu boj, jinak k ní jdou); ozbrojení se brání, neozbrojení
 * se po dostižení vzdají (groups.md, řádek 43 – `yield.ts`). Je-li některá ještě v budově
 * (`smoke-out` k ní nedošel; `insideNow` – hloučky v budově z faktů), útok počká; nikdo uvnitř ani
 * venku (výprava skončila, odešli z mapy) – útok skončí. Bez `defenders` – útok skončí.
 */
export function afterFire(
  s: JourneyState,
  p: JourneyParty,
  cell: GridCell,
  defenders: readonly PartyTarget[] | undefined,
  insideNow: (facts: readonly PartyPresence[]) => PartyPresence[],
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const wanted = defenders ?? [];
  const facts = wanted.length > 0 ? factsOn(cell, ctx) : [];
  const outside = outsidePresences(facts).filter((x) =>
    x.groups.some((g) => sameCell(g.cell, cell) && g.members.length > 0),
  );
  const next = wanted.find((d) => outside.some((x) => sameTarget(x, d)));
  if (next !== undefined) {
    p.attack = { ...next };
    approach(s, p, tick, ctx, out);
    return;
  }
  const inside = insideNow(facts);
  if (!wanted.some((d) => inside.some((x) => sameTarget(x, d)))) endAttack(s, p, out);
}

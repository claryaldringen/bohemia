import { FOOD_GOODS } from '../village/core/building-stores';
import { HOUSE_FOODS, type HouseStock } from '../village/core/house-stores';
import { sameCell } from '../village/people/world-grid';
import { manorDoorManHours } from '../village/people/manor';
import { equipmentAtHand, goneFromBuilding } from './building-access';
import { gridOf, MissingData, type TickContext, type TickOut } from './tick-context';
import { arrowStep } from './journey-arrows';
import { afterFire, defendersOf, fightAtDoor } from './journey-door-fight';
import { doorWork } from './journey-church-door';
import { endAttack, mannedGroups } from './journey-fight';
import { factsOn, houseDoor, houseGroupsIn, smokeOut } from './journey-inside';
import { houseFood, houseReachable, plunderersIn, plunderHouse } from './journey-plunder';
import { sameTarget } from './journey-parties';
import { approachVillage, villageTargetOf } from './journey-raid';
import { atSite, menAtSite } from './journey-site';
import type {
  BuildingTarget,
  JourneyBurn,
  JourneyGroup,
  JourneyParty,
  JourneyState,
  PartyPresence,
  PartyTarget,
} from './journey-types';
import type { BuildingGoods } from '../village/types';
import type { Pos } from './march-grid';
import { WAR } from './rules-war';
import { hoursPerTick } from './ticks';

// Útok skupiny na dům (groups.md – Rozhodnutí Martina 31–35, Doplnění – Došky, Kdy se zapálí;
// řádek 58 – nájezd na ves a útok na dům je totéž): skupina s cílem obydlí (`BuildingTarget` – i dílna
// a dvorec) napřed jede nájezd na ves domu (`approachVillage` nad `villageTargetOf` – válku začne
// nájezd), po vyhraném boji (`BuildingTarget.raided`) muž, který dojde k domu, ho vyplení a hned
// zapálí (`journey-plunder.ts` – lidé a vozy u domu naloží ze zásob domu, kolik unesou; plán
// 2026-12-09-house-plunder, Úloha 5). Všechna obydlí mají zatím doškovou střechu, i srub (Martin
// 9. 12. 2026) – muž ji zapálí hned, jak k ní dojde: stačí jeden muž hloučku do `WAR.burn.reachM` od
// středu stavby, živý a nezraněný (po nájezdu ne zajatec); žádná doba práce. Kdo je v boji, neplení
// ani nezapaluje (`fightTick` volá jen skupiny mimo boj, napadená skupina – `engaged` – stojí). Ves
// dostane `building-fire` na následující den: požár podle pravidel náhodného požáru (`fire.ts` –
// přeskok, zásoby, lidé neumírají; vypleněný dům shoří s tím, co v něm zůstalo – `left`), útok
// skončí. Dům, ke kterému muži po nájezdu nedojdou (za vodou – `houseReachable`), zapálí střelci
// zápalnými šípy (`journey-arrows.ts`; Úloha 7) – shoří se vším, co v něm je. Zapálené stavby si
// výprava pamatuje (`JourneyState.burns`).

/**
 * Útok na dům (`fightTick` – skupina s cílem stavba mimo boj): ves z mapy zmizela, stavba nestojí,
 * nebo ji výprava už zapálila – útok skončí. Útočníci ves ještě nedrží – nájezd na ves domu
 * (`approachVillage`: přiblížení, nový nájezd, nebo přidání k běžícímu); rozdělané zapalování ze
 * staršího bodu (`JourneyBurn` bez `litDay`) jde po staru bez nájezdu a bez plenění: hloučky mimo
 * dosah jdou ke stavbě (`menAtSite`), je-li u ní aspoň jeden muž schopný boje, stavbu hned zapálí.
 * Po vyhraném boji (`raided`) totéž přiblížení; je-li u stavby muž, který není zajatec, a skupina
 * nebojuje (`engaged`), v tom taktu dům vyplení (`plunderHouse` – hloučky u stavby naloží, kolik
 * unesou) a zapálí – shoří s tím, co v něm zůstalo (`left`). Nedojdou-li k domu (`reachable`),
 * střílí zápalné šípy (`arrowStep`; skupina nebojuje): první střelec v dostřelu dům zapálí
 * (`arrows`, `left` = celé zásoby domu), bez střelce útok skončí. Po zapálení útok skončí. Mění
 * stav na místě.
 */
export function approachBuilding(
  s: JourneyState,
  p: JourneyParty,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const own = mannedGroups(s, p);
  if (own.length === 0) return;
  const t = p.attack as BuildingTarget;
  const job = burnOf(s, t);
  if (job?.litDay !== undefined) {
    // zapálený dům s lidmi uvnitř: útok jde za těmi, kdo vyšli (`afterFire`)
    const inside = (facts: readonly PartyPresence[]): PartyPresence[] =>
      houseGroupsIn(facts, t.villageId, t.dwellingId);
    afterFire(s, p, t.cell, job.defenders, inside, tick, ctx, out);
    return;
  }
  if (!buildingStands(s, t, ctx)) {
    endAttack(s, p, out);
    return;
  }
  if (job === undefined && !t.raided) {
    approachVillage(s, p, tick, ctx, out, villageTargetOf(t, t.name));
    return;
  }
  const enter = t.mode === 'enter';
  if (job === undefined && !reachable(s, own, t, ctx)) {
    // dům za vodou: bez Ctrl útok skončí; jinak zápalné šípy (Úloha 7) – dům shoří se vším, co v něm je
    if (enter) {
      endAttack(s, p, out);
      return;
    }
    if (p.engaged !== undefined) return;
    const shot = arrowStep(s, own, t, gridOf(t.cell, s.day, ctx));
    if (shot === 'going') return;
    if (shot === 'lit')
      lightBuilding(s, t, ctx, out, burnLeft(s, t, ctx), true, burnedEquipment(s, t, ctx));
    endAttack(s, p, out);
    return;
  }
  const inside = unbeatenInside(s, t, ctx);
  if (enter && inside.length > 0) {
    // lidé v domě: bez vyrážení dveří rovnou boj u dveří (`fightAtDoor`); dvorec má dveře zavřené –
    // napřed je muži vyrazí (`breakManorDoor`; manor.md – Druhy dvorce, Dveře)
    if (p.engaged !== undefined) return;
    if (!manorDoorOpen(s, own, t, ctx, out, p)) return;
    const at = houseDoor(s, t.villageId, t.dwellingId, ctx, t.cell) ?? t.pos;
    const door = { villageId: t.villageId, dwellingId: t.dwellingId, at: { x: at.x, z: at.z } };
    const present = houseGroupsIn(factsOn(t.cell, ctx), t.villageId, t.dwellingId);
    fightAtDoor(s, p, own, t, present, door, inside[0]!, tick, ctx, out);
    return;
  }
  if (menAtSite(s, p, own, t, WAR.burn.reachM, out) === 0) return;
  let left: HouseStock | undefined;
  if (enter) {
    // Útok bez Ctrl: muži stojí u dveří – nic nenaloží ani nezapálí
    if (p.engaged !== undefined) return;
    endAttack(s, p, out);
    return;
  }
  if (t.mode === 'burn') {
    // Útok s Ctrl: bez plenění, dům shoří se vším, co v něm je (bez už vzatého); lidé uvnitř
    // vyjdou střechou a útok jde za nimi (`afterFire`)
    if (p.engaged !== undefined) return;
    const at = own.filter((g) => atSite(g, t, WAR.burn.reachM)).map((g) => g.id);
    if (plunderersIn(s, at).length === 0) return;
    light(
      s,
      t,
      job,
      ctx,
      out,
      burnLeft(s, t, ctx),
      false,
      undefined,
      burnedEquipment(s, t, ctx),
      inside,
    );
    if (inside.length === 0) endAttack(s, p, out);
    return;
  }
  if (job === undefined) {
    // po nájezdu: muž u domu – naložit, kolik unesou, zbytek shoří s domem
    if (p.engaged !== undefined) return;
    const at = own.filter((g) => atSite(g, t, WAR.burn.reachM)).map((g) => g.id);
    if (plunderersIn(s, at).length === 0) return;
    left = plunderHouse(s, t, at, ctx, out).left;
  }
  light(s, t, job, ctx, out, left, false, houseDoor(s, t.villageId, t.dwellingId, ctx, t.cell));
  endAttack(s, p, out);
}

/**
 * Stavba, kterou muži hloučku `g` zapalují (pohled pro scénu – muži v pozici práce, pochodeň):
 * skupina hloučku má za cíl Útoku stavbu, nájezd na její ves vyhrála (`raided`; nebo rozdělané
 * zapalování staršího bodu), hlouček stojí u ní a výprava ji ještě nezapálila (došel v tomto taktu,
 * zapálí v příštím; nebo bojuje); jinak null. Zda ves a stavba stojí, ověří krok
 * (`approachBuilding`) – pohled jen kreslí.
 */
export function buildingBurnAt(s: JourneyState, g: JourneyGroup): Pos | null {
  const t = s.parties.find((p) => p.id === g.party)?.attack;
  if (t?.kind !== 'building' || t.mode === 'enter' || !atSite(g, t, WAR.burn.reachM)) return null;
  const job = burnOf(s, t);
  if (job?.litDay !== undefined || (job === undefined && !t.raided)) return null;
  return { x: t.pos.x, z: t.pos.z };
}

/**
 * Dojdou muži skupiny k domu cíle `t` (`houseReachable` z místa některého hloučku `own` na mapě
 * cíle)? Žádný hlouček na mapě cíle – ano (napřed k ní dojdou, `menAtSite`).
 */
function reachable(
  s: JourneyState,
  own: readonly JourneyGroup[],
  t: BuildingTarget,
  ctx: TickContext,
): boolean {
  const here = own.filter((g) => sameCell(g.cell, t.cell));
  if (here.length === 0) return true;
  const grid = gridOf(t.cell, s.day, ctx);
  return here.some((g) => houseReachable(grid, g.pos, t.pos));
}

/**
 * Dům cíle `t` chytl od zápalných šípů (dům za vodou – `arrowStep`, za hradbou v boji –
 * `fireInBattle`): nový záznam `burns` s `arrows` a `building-fire` vsi na následující den s `left` –
 * dům shoří se vším, co v něm je.
 */
export function lightBuilding(
  s: JourneyState,
  t: BuildingTarget,
  ctx: TickContext,
  out: TickOut,
  left: HouseStock,
  arrows: true,
  burned?: BuildingGoods,
): void {
  light(s, t, undefined, ctx, out, left, arrows, undefined, burned);
}

/**
 * Vybavení domu cíle `t` kromě jídla (výrobky a suroviny dílny, mince a zbroj dvorce; bez už
 * vzatého), které shoří s ním při Útoku s Ctrl (`building-fire.burned`); nic – undefined.
 */
export function burnedEquipment(
  s: JourneyState,
  t: BuildingTarget,
  ctx: TickContext,
): BuildingGoods | undefined {
  const village = ctx.world.villageAt(t.villageId, s.day);
  if (village === null) throw new MissingData([], [t.villageId]);
  return equipmentAtHand(s, t.villageId, village, { kind: 'dwelling', dwellingId: t.dwellingId });
}

/**
 * Co z jídla shoří s domem cíle `t`, který nikdo nevyplenil (Útok s Ctrl, zápalné šípy): zásoby domu
 * s osivem (`houseFood`) minus to, co výprava z domu už vzala a ves o tom ještě neví
 * (`goneFromBuilding`).
 */
export function burnLeft(s: JourneyState, t: BuildingTarget, ctx: TickContext): HouseStock {
  const left: HouseStock = { ...houseFood(s, t, ctx) };
  const village = ctx.world.villageAt(t.villageId, s.day);
  if (village === null) throw new MissingData([], [t.villageId]);
  const gone = goneFromBuilding(s, t.villageId, village, {
    kind: 'dwelling',
    dwellingId: t.dwellingId,
  });
  for (const key of HOUSE_FOODS) left[key] = Math.max(0, left[key] - (gone[FOOD_GOODS[key]] ?? 0));
  return left;
}

/**
 * Skupiny jiných výprav v obydlí cíle `t` podle faktů mapy (`houseGroupsIn`) jako cíle Útoku na
 * skupinu, bez poražených u dveří (`JourneyState.doors`) – ty budovu neblokují. Vlastní výprava se
 * nepočítá.
 */
function unbeatenInside(s: JourneyState, t: BuildingTarget, ctx: TickContext): PartyTarget[] {
  const beaten =
    s.doors?.find((d) => d.villageId === t.villageId && d.dwellingId === t.dwellingId)?.beaten ??
    [];
  return defendersOf(houseGroupsIn(factsOn(t.cell, ctx), t.villageId, t.dwellingId), s.id).filter(
    (d) => !beaten.some((x) => sameTarget(x, d)),
  );
}

/**
 * Dveře dvorce cíle `t` s lidmi uvnitř (manor.md – Druhy dvorce, Dveře; Martin 13. 12. 2026): dokud
 * nejsou vyražené, muži hloučků `own` jdou ke dveřím (`menAtSite`) a pracují (`doorWork` –
 * `manorDoorManHours`, nejvýš `FORTIFICATIONS.assault.maxMen`); rozdělaná práce zůstává
 * v `JourneyDoor`, takže krok po 1 / 7 / 40 taktech dá týž výsledek. Vrátí, zda je boj u dveří
 * na řadě – obyčejné obydlí a dílna (0 mužohodin) i vyražené dveře ano. Mění stav na místě.
 */
function manorDoorOpen(
  s: JourneyState,
  own: readonly JourneyGroup[],
  t: BuildingTarget,
  ctx: TickContext,
  out: TickOut,
  p: JourneyParty,
): boolean {
  const village = ctx.world.villageAt(t.villageId, s.day);
  if (village === null) throw new MissingData([], [t.villageId]);
  const need = manorDoorManHours(village, t.dwellingId);
  if (need === 0) return true;
  const known = s.doors?.find((d) => d.villageId === t.villageId && d.dwellingId === t.dwellingId);
  if (known?.doorBroken) return true;
  if (menAtSite(s, p, own, t, WAR.burn.reachM, out) === 0) return false;
  let job = known;
  if (job === undefined) {
    job = { villageId: t.villageId, dwellingId: t.dwellingId, beaten: [] };
    (s.doors ??= []).push(job);
  }
  return doorWork(s, own, t, job, need, hoursPerTick(ctx.world.clock));
}

function burnOf(s: JourneyState, t: BuildingTarget): JourneyBurn | undefined {
  return (s.burns ?? []).find((b) => b.villageId === t.villageId && b.dwellingId === t.dwellingId);
}

/** Stojí ves i obydlí cíle `t` v den výpravy na mapě cíle? */
function buildingStands(s: JourneyState, t: BuildingTarget, ctx: TickContext): boolean {
  const map = ctx.world.landscapeOf(t.cell);
  if (map === null) throw new MissingData([{ ...t.cell }], []);
  if (!map.villageIds.includes(t.villageId)) return false;
  const village = ctx.world.villageAt(t.villageId, s.day);
  if (village === null) throw new MissingData([], [t.villageId]);
  return village.dwellings.some((d) => d.id === t.dwellingId);
}

/**
 * Zapálení stavby cíle `t` v den výpravy: `litDay` (rozdělaná práce ze staršího bodu `job` se jen
 * označí), jinak nový záznam; útok na rod vsi tu není – válku začal nájezd (`openRaidAt`) nebo
 * začátek staré práce. Ves dostane `building-fire` na následující den; `left` – dům je vypleněný,
 * shoří s tím, co v něm zůstalo, ne s podílem podle obyvatel (`igniteDwelling`). Záznam si pamatuje,
 * kde dům stojí (`at` – střed a dveře `door`; pohled do vzplanutí – Úloha 9).
 */
function light(
  s: JourneyState,
  t: BuildingTarget,
  job: JourneyBurn | undefined,
  ctx: TickContext,
  out: TickOut,
  left?: HouseStock,
  arrows = false,
  door?: Pos | null,
  burned?: BuildingGoods,
  defenders: readonly PartyTarget[] = [],
): void {
  const at = {
    cell: { ...t.cell },
    house: { x: t.pos.x, z: t.pos.z },
    ...(door ? { door: { x: door.x, z: door.z } } : {}),
  };
  if (job) {
    job.litDay = s.day;
    job.at = at;
    if (defenders.length > 0) job.defenders = defenders.map((d) => ({ ...d }));
  } else {
    (s.burns ??= []).push({
      villageId: t.villageId,
      dwellingId: t.dwellingId,
      litDay: s.day,
      ...(arrows ? { arrows: true as const } : {}),
      at,
      ...(defenders.length > 0 ? { defenders: defenders.map((d) => ({ ...d })) } : {}),
    });
  }
  out.events.push({
    villageId: t.villageId,
    day: s.day + 1,
    ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
    body: {
      kind: 'building-fire',
      journeyId: s.id,
      dwellingId: t.dwellingId,
      ...(left ? { left: { ...left } } : {}),
      ...(burned ? { burned: structuredClone(burned) } : {}),
    },
  });
  smokeOutHouse(s, t, ctx, out);
}

/**
 * Střecha obydlí cíle `t` hoří (plán Dobývání budov – Úloha 4): lidé výpravy v něm vyjdou hned
 * (`smokeOut`), jiným výpravám s hloučky v něm (fakta `houseGroupsIn`) jde záměr `smoke-out`
 * s `dwellingId` – vyjdou dveřmi v taktu doručení, nikdo neuhoří.
 */
function smokeOutHouse(s: JourneyState, t: BuildingTarget, ctx: TickContext, out: TickOut): void {
  const building = { kind: 'dwelling', dwellingId: t.dwellingId } as const;
  smokeOut(s, t.villageId, building, ctx, out);
  const journeys = new Set(
    houseGroupsIn(factsOn(t.cell, ctx), t.villageId, t.dwellingId).map((p) => p.journeyId),
  );
  for (const journeyId of journeys) {
    if (journeyId === s.id) continue;
    (out.fightCommands ??= []).push({
      journeyId,
      tick: s.tick,
      body: { kind: 'smoke-out', villageId: t.villageId, dwellingId: t.dwellingId },
    });
  }
}

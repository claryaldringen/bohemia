import type { Dwelling, DwellingType, VillageState } from '../village/types';
import { gridOf, MissingData, type TickContext, type TickOut } from './campaign-tick';
import { endAttack, mannedGroups } from './journey-fight';
import { atSite, menAtSite } from './journey-site';
import type {
  BuildingTarget,
  JourneyBurn,
  JourneyGroup,
  JourneyParty,
  JourneyState,
} from './journey-types';
import { nearestForestOf } from './ladders';
import type { Pos } from './march-grid';
import { dist2 } from './orders';
import { WAR } from './rules-war';
import { hoursPerTick } from './ticks';

// Útok skupiny na dřevěnou stavbu (groups.md – Rozhodnutí Martina 31–35): skupina s cílem obydlí
// (`BuildingTarget` – i dílna a dvorec) dojde ke stavbě a zapálí ji: muži hloučků do
// `WAR.burn.reachM` od středu stavby, živí a nezranění, odvedou za takt člověkohodiny taktu.
// Doškovou střechu (`thatchedRoof`) zapálí hned za `WAR.burn.thatchManHours` – nic nenosí
// (Martin 8. 12. 2026); srub se šindelem obloží palivem – sláma a seno ze stohu vsi (`stackKg`
// ubude vsi), jinak otepi z nejbližšího hustého lesa – práce `burnNeed` podle vzdálenosti zdroje;
// bez paliva útok skončí. Kdo je v boji, nezapaluje; rozdělaná práce zůstane
// (`JourneyState.burns`). Začátek práce = útok na rod vsi (`attacks` – válka prvním útokem jako
// nájezd). Hotovo – ves dostane `building-fire` na následující den: požár podle pravidel náhodného
// požáru (`fire.ts` – přeskok, zásoby, lidé neumírají), útok skončí. Jen det-math.

/**
 * Má obydlí druhu `type` doškovou střechu? Zemnice, polozemnice, vypletený dům i dílna a dvorec
 * před rokem 800 ano; srub a roubený dvorec mají šindel (groups.md – 32: „srub se šindelem“).
 */
export function thatchedRoof(type: DwellingType): boolean {
  return type !== 'srub' && type !== 'dvorec-srub';
}

/**
 * Práce na zapálení obydlí `d` vsi `village` (člověkohodiny) a sláma se senem ze stohu (kg):
 * došky `thatchManHours`; šindel – stoh vsi (aspoň `stackKg` slámy a sena; stohy stojí u obydlí)
 * `fuelManHours`, jinak otepi z hustého lesa `forest` (null – žádný) `fuelManHours` × vzdálenost
 * nad `fuelM`. Bez paliva null.
 */
export function burnNeed(
  village: VillageState,
  d: Dwelling,
  forest: Pos | null,
): { need: number; stackKg: number } | null {
  const B = WAR.burn;
  if (thatchedRoof(d.type)) return { need: B.thatchManHours, stackKg: 0 };
  const stack = (village.hay?.straw?.kg ?? 0) + (village.hay?.kg ?? 0);
  if (stack >= B.stackKg) return { need: B.fuelManHours, stackKg: B.stackKg };
  if (forest === null) return null;
  const m = Math.sqrt(dist2(forest, { x: d.position.x, z: d.position.z }));
  return { need: B.fuelManHours * Math.max(1, m / B.fuelM), stackKg: 0 };
}

/**
 * Přiblížení ke stavbě a zapalování (`fightTick` – skupina s cílem stavba mimo boj): ves z mapy
 * zmizela, stavba nestojí, výprava ji už zapálila, nebo není čím – útok skončí. Hloučky mimo dosah
 * jdou ke stavbě (`menAtSite`); muži u ní zapalují. Mění stav na místě.
 */
export function approachBuilding(
  s: JourneyState,
  p: JourneyParty,
  ctx: TickContext,
  out: TickOut,
): void {
  const own = mannedGroups(s, p);
  if (own.length === 0) return;
  const t = p.attack as BuildingTarget;
  const job = burnOf(s, t);
  const site = job?.litDay !== undefined ? null : buildingOf(s, t, ctx);
  if (site === null) {
    endAttack(s, p, out);
    return;
  }
  const men = menAtSite(s, p, own, t, WAR.burn.reachM, out);
  if (men === 0) return;
  const work = job ?? startBurn(s, t, site, ctx, out);
  if (work === null || burn(s, t, work, men * hoursPerTick(ctx.world.clock), out)) {
    endAttack(s, p, out);
  }
}

/**
 * Stavba, kterou muži hloučku `g` zapalují (pohled pro scénu – muži v pozici práce, pochodeň):
 * skupina hloučku má za cíl Útoku stavbu, hlouček stojí u ní a výprava ji ještě nezapálila; jinak
 * null. Zda ves a stavba stojí, ověří krok (`approachBuilding`) – pohled jen kreslí.
 */
export function buildingBurnAt(s: JourneyState, g: JourneyGroup): Pos | null {
  const t = s.parties.find((p) => p.id === g.party)?.attack;
  if (t?.kind !== 'building' || !atSite(g, t, WAR.burn.reachM)) return null;
  return burnOf(s, t)?.litDay !== undefined ? null : { x: t.pos.x, z: t.pos.z };
}

function burnOf(s: JourneyState, t: BuildingTarget): JourneyBurn | undefined {
  return (s.burns ?? []).find((b) => b.villageId === t.villageId && b.dwellingId === t.dwellingId);
}

/** Ves a obydlí cíle `t` v den výpravy – na mapě cíle stojí; jinak null. */
function buildingOf(
  s: JourneyState,
  t: BuildingTarget,
  ctx: TickContext,
): { village: VillageState; dwelling: Dwelling } | null {
  const map = ctx.world.landscapeOf(t.cell);
  if (map === null) throw new MissingData([{ ...t.cell }], []);
  if (!map.villageIds.includes(t.villageId)) return null;
  const village = ctx.world.villageAt(t.villageId, s.day);
  if (village === null) throw new MissingData([], [t.villageId]);
  const dwelling = village.dwellings.find((d) => d.id === t.dwellingId);
  return dwelling ? { village, dwelling } : null;
}

/**
 * Začátek zapalování: práce a palivo (`burnNeed`; les z mřížky mapy cíle), první práce = útok na
 * rod vsi (`attacks`). Bez paliva null (nic se nezapíše).
 */
function startBurn(
  s: JourneyState,
  t: BuildingTarget,
  site: { village: VillageState; dwelling: Dwelling },
  ctx: TickContext,
  out: TickOut,
): JourneyBurn | null {
  const { village, dwelling } = site;
  const forest = thatchedRoof(dwelling.type)
    ? null
    : nearestForestOf(gridOf(t.cell, s.day, ctx), t.pos);
  const need = burnNeed(village, dwelling, forest);
  if (need === null) return null;
  const job: JourneyBurn = {
    villageId: t.villageId,
    dwellingId: t.dwellingId,
    need: need.need,
    done: 0,
    ...(need.stackKg > 0 ? { stackKg: need.stackKg } : {}),
  };
  (s.burns ??= []).push(job);
  (out.attacks ??= []).push({ defenderHouseId: t.houseId, day: s.day });
  return job;
}

/**
 * `manHours` práce na zapálení: hotovo – `litDay` a událost `building-fire` vsi na následující
 * den (požár podle pravidel náhodného požáru, ubude sláma a seno `stackKg`). Vrátí, zda stavba chytla.
 */
function burn(
  s: JourneyState,
  t: BuildingTarget,
  job: JourneyBurn,
  manHours: number,
  out: TickOut,
): boolean {
  job.done = Math.min(job.need, job.done + manHours);
  if (job.done < job.need - 1e-9) return false;
  job.litDay = s.day;
  out.events.push({
    villageId: t.villageId,
    day: s.day + 1,
    ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
    body: {
      kind: 'building-fire',
      journeyId: s.id,
      dwellingId: t.dwellingId,
      ...(job.stackKg !== undefined ? { stackKg: job.stackKg } : {}),
    },
  });
  return true;
}

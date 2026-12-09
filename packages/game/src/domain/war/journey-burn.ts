import { MissingData, type TickContext, type TickOut } from './campaign-tick';
import { endAttack, mannedGroups } from './journey-fight';
import { atSite, menAtSite } from './journey-site';
import type {
  BuildingTarget,
  JourneyBurn,
  JourneyGroup,
  JourneyParty,
  JourneyState,
} from './journey-types';
import type { Pos } from './march-grid';
import { WAR } from './rules-war';

// Útok skupiny na dřevěnou stavbu (groups.md – Rozhodnutí Martina 31–35, Doplnění – Došky, Kdy se
// zapálí): skupina s cílem obydlí (`BuildingTarget` – i dílna a dvorec) dojde ke stavbě a zapálí ji.
// Všechna obydlí mají zatím doškovou střechu, i srub (Martin 9. 12. 2026) – muž ji zapálí hned, jak
// k ní dojde: stačí jeden muž hloučku do `WAR.burn.reachM` od středu stavby, živý a nezraněný; nic
// nenosí, žádná doba práce. Kdo je v boji, nezapaluje (`fightTick` volá jen skupiny mimo boj).
// Zapálení = útok na rod vsi (`attacks` – válka prvním útokem jako nájezd); ves dostane
// `building-fire` na následující den: požár podle pravidel náhodného požáru (`fire.ts` – přeskok,
// zásoby, lidé neumírají), útok skončí. Zapálené stavby si výprava pamatuje (`JourneyState.burns`).

/**
 * Přiblížení ke stavbě a zapálení (`fightTick` – skupina s cílem stavba mimo boj): ves z mapy
 * zmizela, stavba nestojí, nebo ji výprava už zapálila – útok skončí. Hloučky mimo dosah jdou ke
 * stavbě (`menAtSite`); je-li u ní aspoň jeden muž schopný boje, stavbu hned zapálí a útok skončí.
 * Mění stav na místě.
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
  if (job?.litDay !== undefined || !buildingStands(s, t, ctx)) {
    endAttack(s, p, out);
    return;
  }
  if (menAtSite(s, p, own, t, WAR.burn.reachM, out) === 0) return;
  light(s, t, job, out);
  endAttack(s, p, out);
}

/**
 * Stavba, kterou muži hloučku `g` zapalují (pohled pro scénu – muži v pozici práce, pochodeň):
 * skupina hloučku má za cíl Útoku stavbu, hlouček stojí u ní a výprava ji ještě nezapálila (došel
 * v tomto taktu, zapálí v příštím; nebo bojuje); jinak null. Zda ves a stavba stojí, ověří krok
 * (`approachBuilding`) – pohled jen kreslí.
 */
export function buildingBurnAt(s: JourneyState, g: JourneyGroup): Pos | null {
  const t = s.parties.find((p) => p.id === g.party)?.attack;
  if (t?.kind !== 'building' || !atSite(g, t, WAR.burn.reachM)) return null;
  return burnOf(s, t)?.litDay !== undefined ? null : { x: t.pos.x, z: t.pos.z };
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
 * označí – útok na rod vsi byl při jejím začátku), jinak nový záznam a útok na rod vsi
 * (`attacks`); ves dostane `building-fire` na následující den.
 */
function light(
  s: JourneyState,
  t: BuildingTarget,
  job: JourneyBurn | undefined,
  out: TickOut,
): void {
  if (job) job.litDay = s.day;
  else {
    (s.burns ??= []).push({ villageId: t.villageId, dwellingId: t.dwellingId, litDay: s.day });
    (out.attacks ??= []).push({ defenderHouseId: t.houseId, day: s.day });
  }
  out.events.push({
    villageId: t.villageId,
    day: s.day + 1,
    ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
    body: { kind: 'building-fire', journeyId: s.id, dwellingId: t.dwellingId },
  });
}

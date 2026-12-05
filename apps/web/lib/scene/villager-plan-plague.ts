// Lidé v táboře karantény (disasters.md – Zavřená ves, Ve scéně): vlastní lidé, kteří se vrátili
// k zavřené vsi, čekají za ní u ohně (`away` druhu `quarantine` – roster je do vsi nebere, doma
// se nekreslí). Postavy tábora jsou anonymní (`STRANGER` – nejsou výběrem postavy ve vsi), sedí
// a stojí kolem ohně čelem k němu a nikam nechodí. Nesení mrtvých na Hřbitov a nemocné domy, u kterých
// nikdo nevychází, nepotřebují vlastní rozvrh: mrtvé nesou nosiči pohřbu bez průvodu
// (funeral-view.ts) a nemocný člověk je „zraněný“ – roster mu postavu nedá (`injured`).
// Místo tábora dává `campSite` (plague-layout.ts) – stejné jako renderer. Čistý modul bez Babylonu.
import { stand } from './villager-motion';
import { campFolk, campSite } from './plague-layout';
import { STRANGER, adultHair, cast, figure, womenChance } from './villager-plan-cast';
import type { Context, PlannedVillager } from './villager-plan-types';

/** Co postava dělá: u ohně zabírá místo jako nečinný (panel výběru postavy ji nenabízí). */
const CAMP_JOB = { kind: 'traffic', traffic: 'kiln' } as const;

/** Lidé tábora (`village.plague.camp`) kolem ohně; bez tábora nebo bez místa nikdo. */
export function campFigures(ctx: Context): PlannedVillager[] {
  const camp = ctx.village.plague?.camp;
  if (!camp) return [];
  const site = campSite(
    ctx.village.dwellings.map((d) => d.position),
    camp.seed,
    (x, z) => ctx.ground.walkable(x, z),
  );
  if (!site) return [];
  return campFolk(site, camp.people).map((p, i) => {
    const c = cast(
      ctx,
      `plague-camp:${i}`,
      { women: womenChance(0.5, ctx.sexes.women), child: false },
      STRANGER,
    )!;
    // část lidí sedí, část stojí – podle pořadí
    const clip = i % 3 === 0 ? 'idle' : 'sit';
    return figure(
      c,
      stand(p.x, p.z, p.hx, p.hz, clip),
      adultHair(c.who, ctx.sexes.married),
      CAMP_JOB,
    );
  });
}

// Vybíjení líhní sarančat (disasters.md – Sarančata, Líhně, Ve scéně): lidé s holemi na dílech
// nejblíž vsi, kde jsou příkopy s ohni (locust-layout.ts – stejné díly jako kreslí renderer).
// Postavy se řídí podílem práce `locust-hatch`, takže jsou jen ve dnech, kdy ji ves dělá. Čistý
// modul bez Babylonu.
import { stand } from './villager-motion';
import { BEATERS_PER_PART, hatchParts } from './locust-layout';
import { hash01 } from './smoke-schedule';
import type { Context, Placer } from './villager-plan-types';

/** Lidé tlučou holemi v řadě kus od příkopu: kolik metrů od středu dílu (násobek strany dílu). */
const SPREAD = 0.3;

/**
 * Lidé s holemi: postava `i` stojí na dílu `i % dílů` (nejblíž vsi napřed), rozestavěni po dílu,
 * čelem do dílu (tlučou po zemi klipem `hoe`). Bez dílů líhní nikdo (jen kdyby jádro práci dalo
 * vsi bez polí – líhně se hledají na polích a loukách, takže se to neděje).
 */
export function locustBeaters(ctx: Context): Placer {
  const parts = hatchParts(ctx.village.fields, ctx.village.dwellings);
  return (i) => {
    if (parts.length === 0 || i >= parts.length * BEATERS_PER_PART) return null;
    const part = parts[i % parts.length]!;
    const k = Math.floor(i / parts.length);
    const angle = hash01(part.id ?? 0, k, 71) * Math.PI * 2;
    const r = part.size * SPREAD * (0.4 + 0.6 * hash01(part.id ?? 0, k, 72));
    const x = part.x + Math.cos(angle) * r;
    const z = part.z + Math.sin(angle) * r;
    return stand(x, z, part.x - x, part.z - z, 'hoe', 1.15);
  };
}

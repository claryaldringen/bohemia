import type { Fighter } from './battle';
import { dist2, inFight } from './orders';
import { CAPTIVES } from './rules-war';

// Kdo se v boji vzdá (groups.md – řádek 43; Martin 8. 12. 2026: „Ano“ k návrhu Clauda; war.md –
// Vzdaní, zajetí a výkupné – Kdo se vzdá sám): kdo nemá zbraň (ženy, děti, staří), vzdá se hned,
// jakmile ho dostihne ozbrojený nepřítel; ozbrojený se brání, dokud neklesne pod
// `CAPTIVES.yieldHealth` zdraví. Ozbrojený je muž rodu a muž v letech obránce, kupci a honáci
// karavany (návrh Clauda – groups.md, Zajetí, les a dobytek – rozhodnutí plánu 4; `Fighter.armed`
// plní ti, kdo bojovníky staví). Jezdec s volnou cestou dál uteče a poslední muž rodu doma se
// nevzdá nikdy (war.md – Ztráty). Los vzdání muže rodu (`surrender.ts`) zůstává jen starým
// tažením. Jen det-math.

/** Je bojovník ozbrojený (Rozhodnutí plánu 4)? Chybí-li značka – neozbrojený. */
export function isArmed(f: Pick<Fighter, 'armed'>): boolean {
  return f.armed === true;
}

/**
 * Vzdá se bojovník `f` teď? Jen kdo stojí na nohou a bojuje či prchá – a jen ozbrojenému nepříteli
 * z `foes` (bojuje, ne prchá), který je od něj nejvýš `reachM` (dosah úderu zblízka). Ozbrojený
 * až pod `CAPTIVES.yieldHealth` zdraví; poslední muž rodu doma nikdy; jezdec na útěku s volnou
 * cestou (`fleeTo`) ne – uteče. Čekající ve frontě u dveří kostela (`waiting`) se nevzdá ani k vzdání
 * nikoho nepřiměje.
 */
export function yieldsNow(f: Fighter, foes: readonly Fighter[], reachM: number): boolean {
  if (f.lastLine || f.waiting) return false;
  if (f.state !== 'fight' && f.state !== 'flee') return false;
  if (isArmed(f) && f.health >= CAPTIVES.yieldHealth) return false;
  if (f.mounted && f.state === 'flee' && f.fleeTo !== null) return false;
  const r2 = reachM * reachM;
  return foes.some(
    (x) => x.side !== f.side && isArmed(x) && inFight(x) && !x.waiting && dist2(x.pos, f.pos) <= r2,
  );
}

import type { Craft, Workshop } from '../../types';
import { newWorkshop } from '../crafts';

/**
 * Dílna ve stavu starší vsi (bez pole `oreKg` / `clayKg`): první den práce dostane zásobu na
 * dávku z převodu (`migrateSmith`, `migratePotter`). Nová dílna (`newWorkshop`) začíná se
 * zásobou 0, takže testy, které berou dílnu jako starou, ji berou odtud.
 */
export function oldWorkshop(craft: Craft): Workshop {
  const workshop = newWorkshop(craft);
  delete workshop.oreKg;
  delete workshop.clayKg;
  return workshop;
}

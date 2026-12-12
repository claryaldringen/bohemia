import { segmentBuilt } from './life';
import type { Fortification } from './types';

/**
 * Průlom na jednom opevnění `fort` (fortifications.md – Prolomení, Životnost a oprava): prolomené
 * díly zůstanou se stavem 0, než je obyvatelé přestaví (`decideFortRebuilds`); díl prolomený ohněm
 * (`burned`) nese `burnedDay` (scéna – ohořelý průlom), vypálená brána (`gatesBurned`) zapálí
 * i věž nad ní. Jádro průlomu z boje (`applyFortificationBreach`), pohledu výpravy na kopii
 * opevnění (`seenWithWrecks`) i Zapálit úsek a bránu (demolition.md – Rozebrat a Zapálit). Vrátí,
 * zda se něco změnilo (díl, který už prolomený je, ne). Mutuje `fort`.
 */
export function breachFortification(
  fort: Pick<Fortification, 'segments' | 'gates'>,
  day: number,
  body: {
    segments: readonly number[];
    burned?: readonly number[];
    gatesBurned?: readonly number[];
  },
): boolean {
  let changed = false;
  const segments = new Set(body.segments);
  const burned = new Set(body.burned ?? []);
  for (const s of fort.segments) {
    // zbořený díl je už mezera – není co prolomit
    if (!segments.has(s.index) || !segmentBuilt(s) || s.demolishedDay !== undefined) continue;
    if (s.breachedDay === undefined) changed = true;
    s.breachedDay ??= day;
    s.state = 0;
    if (burned.has(s.index)) s.burnedDay ??= day;
  }
  for (const index of body.gatesBurned ?? []) {
    const gate = fort.gates.find((g) => g.segment === index);
    if (gate?.towerDay !== undefined) {
      delete gate.towerDay;
      changed = true;
    }
  }
  return changed;
}

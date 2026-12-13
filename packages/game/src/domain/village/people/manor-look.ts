// Vzhled dvorce podle novinek (manor.md – Druhy dvorce): čistý pohled ze stavu, který sám nic
// neukládá. Rychta je jen jiné jméno a vzhled srubového dvorce (Martin 13. 12. 2026).

import { knowsDiscovery } from '../core/discoveries';
import type { DwellingType, VillageState } from '../types';
import { villageManor } from './manor';

/** Jak dvorec vypadá a jak se jmenuje v den pohledu. */
export interface ManorLook {
  /** Druh obydlí dvorce (zemnice, dvorec, srubový dvorec). */
  type: DwellingType;
  /** Kamenný dvorec (zdivo na obrysu srubového). */
  stone: boolean;
  /**
   * Ves zná novinku `rychta` – dvorec se jmenuje „Rychta“ u každého druhu. Model rychty dostane jen
   * srubový dvorec (`type === 'dvorec-srub' && !stone`); kamenný si nechá kámen, zemnice ve dvoře
   * a starý `dvorec` svůj vzhled.
   */
  rychta: boolean;
}

/**
 * Vzhled dvorce vsi v den `day`; ves bez dvorce null. Jméno rychty platí od novinky `rychta`.
 */
export function manorLook(state: VillageState, day: number): ManorLook | null {
  const manor = villageManor(state);
  if (!manor) return null;
  const stone = manor.stone === true;
  return {
    type: manor.type,
    stone,
    rychta: knowsDiscovery(state, 'rychta', day),
  };
}

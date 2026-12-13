import { isCaptive } from './journey-homes';
import { memberArmed } from './fight-strength';
import { memberHasBow } from './journey-quiver';
import type { JourneyMember, JourneyState } from './journey-types';

// Odzbrojit (village-conquest.md – Odzbrojit a nastěhovat se; předletové rozhodnutí N3): vybraní
// kdo má zbraň – ozbrojený muž nebo kdokoli s lukem (ne muži rodu, ne zajatci) odloží zbraně a do konce výpravy bojují jako
// neozbrojení (`memberFightStrength`) – vzdají se, jakmile je dostihne ozbrojený. Jde všude, ves se
// neptá a nic jí nejde. Luk a toulec si člen nechá u sebe; do zásob vsi (`arms`) přejdou až při
// nastěhování (`moved-in`, `household-arrives`). Odzbrojený je po návratu domů obyčejný vesničan.

/**
 * Odzbrojit (mutuje): `chosen` jsou aktivní lidé vybraní příkazem (`chosenMembers`); odzbrojí se
 * každý se zbraní (ozbrojený muž nebo luk), kdo nejsou zajatci ani muži rodu. Kdo už odzbrojený je, zůstane.
 */
export function disarm(s: JourneyState, chosen: readonly JourneyMember[]): void {
  for (const m of chosen) {
    if (isCaptive(m) || m.line === true || !(memberArmed(m, s.day) || memberHasBow(m))) continue;
    m.disarmed = true;
  }
}

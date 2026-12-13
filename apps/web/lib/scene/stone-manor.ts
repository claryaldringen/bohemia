// Kamenný dvorec ve scéně – čisté funkce bez Babylonu (manor.md – Druhy dvorce, Kamenný dvorec):
// zdivo z `stoneManorParts` jádra (jedna loď 7 × 11 m, osa lodi = hřeben) se na obrysu srubového
// dvorce postaví natočením o 90°, aby osa lodi šla podél hřebene a vchod seděl s vchodem
// srubového dvorce. Také klíč modelu obydlí (kámen, rychta, nebo typ).
import { stoneManorParts, type ChurchPart, type DwellingType, type Position } from '@bohemia/game';

/** Model, kterým se obydlí kreslí: typ, model rychty, nebo procedurální kamenný dvorec. */
export type DwellingModelKey = DwellingType | 'rychta' | 'stone';

/** Vzhled obydlí z `manorLook` (jen dvorec vsi): kámen, nebo rychta. */
export type DwellingLook = 'stone' | 'rychta';

/**
 * Klíč modelu obydlí: kamenný dvorec je `stone` (kreslí ho `StoneManorRenderer`), rychta má model
 * jen u srubového dvorce (stejný půdorys 7 × 11 m); jinak typ obydlí.
 */
export function dwellingModelKey(d: { type: DwellingType; look?: DwellingLook }): DwellingModelKey {
  if (d.look === 'stone') return 'stone';
  if (d.look === 'rychta' && d.type === 'dvorec-srub') return 'rychta';
  return d.type;
}

/**
 * Části kamenného dvorce a poloha pro `churchLocalToWorld`: místní +x lodi míří podél hřebene
 * dvorce. Model obydlí má hřeben po místním z (x napříč, z k vchodu), proto se poloha natočí
 * o +90° – západní konec lodi (vchod, −x) padne na vchod modelu (+z).
 */
export function stoneManorWorldParts(position: Position): {
  parts: ChurchPart[];
  position: Position;
} {
  return {
    parts: stoneManorParts(),
    position: { x: position.x, z: position.z, rotation: position.rotation + Math.PI / 2 },
  };
}

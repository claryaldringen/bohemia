/**
 * Krátký plynulý přesun cíle kamery na bod – výběr tlačítkem v panelu přesune pohled na objekt
 * jako skok kamery v 0 A.D. (web-ui.md – Ovládání, Výběr z panelu). Výška a natočení kamery
 * zůstávají, mění se jen bod, na který se dívá.
 */

/** Jak dlouho jede pohled na objekt vybraný z panelu (s) – krátce, ať hráč vidí, kam se posunul. */
export const FOCUS_GLIDE_S = 0.4;

/** Rozjetý přesun pohledu: odkud, kam a jak dlouho (s). */
export interface CameraGlide {
  from: { x: number; z: number };
  to: { x: number; z: number };
  durationS: number;
}

export function startGlide(
  from: { x: number; z: number },
  to: { x: number; z: number },
  durationS: number,
): CameraGlide {
  return { from: { x: from.x, z: from.z }, to: { x: to.x, z: to.z }, durationS };
}

/**
 * Bod pohledu `elapsedS` po začátku přesunu – rychle se rozjede a ke konci zpomalí (kubický
 * dojezd); `done` – je v cíli. Přesun bez délky (omezený pohyb) je hned v cíli.
 */
export function glidePoint(
  glide: CameraGlide,
  elapsedS: number,
): { x: number; z: number; done: boolean } {
  if (glide.durationS <= 0 || elapsedS >= glide.durationS) {
    return { x: glide.to.x, z: glide.to.z, done: true };
  }
  if (elapsedS <= 0) return { x: glide.from.x, z: glide.from.z, done: false };
  const t = elapsedS / glide.durationS;
  const eased = 1 - (1 - t) * (1 - t) * (1 - t);
  return {
    x: glide.from.x + (glide.to.x - glide.from.x) * eased,
    z: glide.from.z + (glide.to.z - glide.from.z) * eased,
    done: false,
  };
}

/**
 * Jak dlouho scéna hledá cíl z panelu, jehož postava ve scéně ještě není (načítá se, objeví se
 * v příštím snímku), ms – pak požadavek zahodí, ať pohled neuskočí později sám od sebe.
 */
export const FOCUS_WAIT_MS = 1500;

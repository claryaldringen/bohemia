// Hlídka na cestě (docs/design/patrols.md – Pravidla 3 a 4; plán 2026-12-05-patrols – Úloha 1):
// stojící skupina výpravy s nastavením hlídání po směrech. Směr dovnitř vede ke dvorci vsi, které
// mapa patří (na mapě bez vsi ke středu mapy), ven opačně. Výchozí stav je „jen stojí“ – nastavení
// bez blokování ve výpravě není (`applyCommand` ho smaže).

/** Hlídání jednoho směru. */
export interface PatrolDirection {
  /** Hlídka v tomto směru nepouští zadarmo. */
  blocked: boolean;
  /** Poplatek v mincích, za který pustí cizí (0 = cizí projdou; jen s `blocked`). */
  feeCoins: number;
  /** Vlastní lidé vsi hlídky projdou zdarma (false = neprojdou vůbec; jen s `blocked`). */
  ownPass: boolean;
}

/** Nastavení hlídky – oba směry. */
export interface PatrolSettings {
  inward: PatrolDirection;
  outward: PatrolDirection;
}

/** Směr poutníka vůči hlídce. */
export type PatrolWay = 'inward' | 'outward';

/** Směr bez hlídání – pouští všechny. */
export const OPEN_DIRECTION: PatrolDirection = Object.freeze({
  blocked: false,
  feeCoins: 0,
  ownPass: true,
});

/** Blokuje hlídka některý směr? Bez nastavení ne – skupina jen stojí a čeká (`JOURNEY.waitDays`). */
export function patrolBlocks(s: PatrolSettings | undefined): boolean {
  return s !== undefined && (s.inward.blocked || s.outward.blocked);
}

/**
 * Platné nastavení (vstup od klienta i ze záměru): oba směry, přepínače boolean, poplatek celé
 * nezáporné bezpečné číslo. Pole navíc nevadí – dál jde kopie `cleanPatrolSettings`.
 */
export function validPatrolSettings(s: unknown): s is PatrolSettings {
  if (typeof s !== 'object' || s === null) return false;
  const { inward, outward } = s as Record<string, unknown>;
  return validDirection(inward) && validDirection(outward);
}

function validDirection(d: unknown): d is PatrolDirection {
  if (typeof d !== 'object' || d === null) return false;
  const { blocked, feeCoins, ownPass } = d as Record<string, unknown>;
  return (
    typeof blocked === 'boolean' &&
    typeof ownPass === 'boolean' &&
    Number.isSafeInteger(feeCoins) &&
    (feeCoins as number) >= 0
  );
}

/** Kopie platného nastavení jen s poli tvaru (do záměru a bodu výpravy nejde nic navíc). */
export function cleanPatrolSettings(s: PatrolSettings): PatrolSettings {
  const dir = (d: PatrolDirection): PatrolDirection => ({
    blocked: d.blocked,
    feeCoins: d.feeCoins,
    ownPass: d.ownPass,
  });
  return { inward: dir(s.inward), outward: dir(s.outward) };
}

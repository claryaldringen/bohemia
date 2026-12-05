import type {
  CampaignEstimate,
  CampaignPlan,
  GridCell,
  PatrolPoint,
  PersonRef,
  SurrenderOrder,
} from '@bohemia/game';

// Panel Vojsko (war.md – Co hráč vidí): tvary dat mezi serverem a rozhraním. Bez I/O – smí je
// importovat i klientský kód.

/** Muž rodu, který může na tažení. */
export interface ArmyManView {
  personId: number;
  /** Jméno muže rodu; bez jména null. */
  name: string | null;
  age: number;
  mounted: boolean;
}

/** Ves rodu v panelu Vojsko. */
export interface ArmyVillageView {
  id: string;
  name: string;
  /** Obilí ve skladu, které smí vojsko vzít (kg). */
  storesKg: number;
  lineMen: ArmyManView[];
  /** Vesničané 16–44 let způsobilí tažení. */
  candidates: number;
  /** Id dobrovolníků a ostatních způsobilých – prázdné, dokud není vybraný cíl. */
  volunteers: number[];
  others: number[];
  willing: number;
  unwilling: number;
}

/**
 * Cíl v panelu Vojsko: ves rodu ve válce, nebo cizí hlídka na mapě vsi hráče (patrols.md – Vojsko
 * proti hlídce).
 */
export interface ArmyTargetView {
  /** Cílová ves; u hlídky její domovská ves (`CampaignPlan.targetVillageId`). */
  villageId: string;
  /** Napadený rod – podle něj oko u cíle otevře mapu, jak ji rod zná. */
  houseId: string;
  /** Jméno vsi; u hlídky „Hlídka rodu X na mapě Y“. */
  name: string;
  /** Jméno hlavy napadeného rodu; bez jména null. */
  lordName: string | null;
  /** Klíč bodu hlídky (`CampaignPlan.targetPatrolKey`); null – cílem je ves. */
  patrolKey: string | null;
}

/** Hodnota cíle ve výběru – klíč hlídky, nebo id vsi (klíč hlídky má dvojtečku, id vsi ne). */
export const targetKeyOf = (target: ArmyTargetView): string => target.patrolKey ?? target.villageId;

/** Text cíle ve výběru: ves s hlavou rodu, hlídka svým popisem. */
export const targetLabelOf = (target: ArmyTargetView): string =>
  target.patrolKey !== null || target.lordName === null
    ? target.name
    : `${target.name} (${target.lordName})`;

/** Políčko mapy jako klíč (`x,y`) – mapy vsí hráče v `patrolTargetViews`. */
export const mapKeyOf = (cell: GridCell): string => `${cell.x},${cell.y}`;

/**
 * Cizí hlídky jako cíle (patrols.md – Vojsko proti hlídce, bod 1): body registru na mapách vsí
 * hráče (`maps` – políčko → jméno vsi), jen cizích živých rodů (`lords` – rod → jméno hlavy; rod,
 * který v ní chybí, skončil). Každé místo hlídání je cíl zvlášť; stejný popis dostane pořadí.
 * Smí-li rod hlídku napadnout (ochrana, pán, cesta), řekne odhad tažení.
 */
export function patrolTargetViews(input: {
  points: readonly Pick<PatrolPoint, 'key' | 'homeVillageId' | 'houseId' | 'cell'>[];
  ownHouseId: string;
  maps: ReadonlyMap<string, string>;
  lords: ReadonlyMap<string, string | null>;
}): ArmyTargetView[] {
  const out: ArmyTargetView[] = [];
  const seen = new Map<string, number>();
  for (const point of input.points) {
    if (point.houseId === input.ownHouseId) continue;
    const map = input.maps.get(mapKeyOf(point.cell));
    const lord = input.lords.get(point.houseId);
    if (map === undefined || lord === undefined) continue;
    const label = `Hlídka rodu ${lord ?? 'bez jména'} na mapě ${map}`;
    const nth = (seen.get(label) ?? 0) + 1;
    seen.set(label, nth);
    out.push({
      villageId: point.homeVillageId,
      houseId: point.houseId,
      name: nth === 1 ? label : `${label} (${nth})`,
      lordName: lord,
      patrolKey: point.key,
    });
  }
  return out;
}

export interface ArmyPanelData {
  villages: ArmyVillageView[];
  targets: ArmyTargetView[];
  /** Hráčův muž (hlava rodu) – velí-li on, hráč vede živě. */
  lord: PersonRef | null;
}

export type { CampaignEstimate, CampaignPlan, SurrenderOrder };

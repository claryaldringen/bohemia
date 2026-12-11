import { classifyAttack, commonLord, type AttackCase } from '../domain/vassalage';
import { currentLord } from '../domain/village';
import type { CampaignAttack } from '../domain/war';
import type { HouseRepository } from './houses';
import type { VassalageRepository } from './vassalages';
import type { VillageRepository } from './villages';

// Druh útoku z doručení boje (plán 2026-12-11-peace-pledge – Úloha 1; groups.md – Doplnění při
// Úloze B13): načte živá vazalství obou rodů a vojvodu napadené vsi a předá je čisté
// `classifyAttack`. Další úlohy z výsledku vyjdou (pán pro slib míru, ves pro odtržení).

export interface AttackCaseDeps {
  houses: Pick<HouseRepository, 'byId'>;
  vassalages: Pick<VassalageRepository, 'activeOf'>;
  villages: Pick<VillageRepository, 'find'>;
}

export interface AttackCaseResult {
  kind: AttackCase;
  /** Nejbližší společný pán rodů (jen u `fellows`, jinak null). */
  commonLordId: string | null;
}

/**
 * Druh útoku rodu `attackerHouseId` podle zápisu `attack`. Vojvoda napadené vsi je hlava rodu
 * (`house.lord` ukazuje do té vsi, nebo vojvoda vsi z uloženého stavu je ten samý člověk), když
 * zápis ves nenese (starší zápis) nebo ves neexistuje – pak se bere jako vlastní ves (dnešní
 * chování: boj bez války).
 */
export async function attackCaseOf(
  deps: AttackCaseDeps,
  attack: CampaignAttack,
  attackerHouseId: string,
): Promise<AttackCaseResult> {
  const defenderHouseId = attack.defenderHouseId;
  let lordIsHead = true;
  if (defenderHouseId === attackerHouseId && attack.defenderVillageId !== undefined) {
    const house = await deps.houses.byId(defenderHouseId);
    const village = await deps.villages.find(attack.defenderVillageId);
    const villageLord = village ? currentLord(village.state) : undefined;
    if (house?.lord && villageLord) {
      lordIsHead =
        house.lord.villageId === attack.defenderVillageId && house.lord.personId === villageLord.id;
    }
  }
  const same = defenderHouseId === attackerHouseId;
  const commonLordId = same
    ? null
    : commonLord(
        await deps.vassalages.activeOf(attackerHouseId),
        await deps.vassalages.activeOf(defenderHouseId),
        attackerHouseId,
        defenderHouseId,
      );
  return {
    kind: classifyAttack({
      attackerHouseId,
      defenderHouseId,
      defenderVillageLordIsHead: lordIsHead,
      commonLordId,
    }),
    commonLordId,
  };
}

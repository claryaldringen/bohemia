import { isLineMan } from '../village/people/dynasty';
import { villageHappiness } from '../village/people/happiness';
import { ageYears, isInjured } from '../village/people/people';
import { AGE } from '../village/rules';
import type { VillageState } from '../village/types';
import type { BattleState } from './battle';
import { MissingData, sameCell, type TickContext } from './campaign-tick';
import type { CampaignAttack, CampaignJourneyCommand, CampaignState } from './campaign-types';
import type { Defender } from './defenders';
import { dist2 } from './orders';
import type { PatrolPoint } from './patrol-types';
import { WAR } from './rules-war';
import { bowSkillOf, lineManStrength, villagerStrength } from './strength';

// Vojsko proti hlídce (patrols.md – Vojsko proti hlídce; plán 2026-12-05-patrols, Úloha 12): cíl
// tažení je hlídka (`CampaignState.target.patrol`). Boj začne, jakmile kterýkoli muž vojska stojí
// v dohledu některého hloučku napadené hlídky (dohled hlídky `sightM` – Pravidla 5); hlídka bojuje
// jako nájezd bez vsi – muži u svých hloučků jako obránci vsi, bez domů, kořisti a útočiště. Konec
// boje vydá výpravě ztráty (`army-losses`) a útok, kterým vznikne válka (`CampaignAttack`).

/**
 * Hloučky napadené hlídky na mapě cíle – body registru (`CampaignWorld.patrolsOn`) téže výpravy
 * a skupiny, v pořadí hloučků. Svět bez registru – žádné; registr mapy nenačtený – `MissingData`.
 */
export function targetPatrolSpots(s: CampaignState, ctx: TickContext): PatrolPoint[] {
  const t = s.target.patrol;
  const on = ctx.world.patrolsOn;
  if (t === undefined || on === undefined) return [];
  const points = on(s.target.cell);
  if (points === null) throw new MissingData([{ ...s.target.cell }], []);
  return points
    .filter(
      (p) =>
        p.journeyId === t.journeyId && p.partyId === t.partyId && sameCell(p.cell, s.target.cell),
    )
    .sort((a, b) => a.groupId - b.groupId);
}

/**
 * Stojí kterýkoli muž vojska (skupina s živými muži na mapě cíle) v dohledu některého z hloučků
 * `spots` (`sightM` hloučku)?
 */
export function patrolInSight(s: CampaignState, spots: readonly PatrolPoint[]): boolean {
  if (spots.length === 0) return false;
  const manned = new Set(s.members.filter((m) => m.status === 'active').map((m) => m.group));
  return s.groups.some(
    (g) =>
      manned.has(g.id) &&
      sameCell(g.cell, s.target.cell) &&
      spots.some((p) => dist2(g.pos, p.pos) <= p.sightM * p.sightM),
  );
}

/**
 * Narazilo vojsko na pochodu na napadenou hlídku (`patrolInSight`)? Registr se čte jen, stojí-li
 * některá skupina s živými muži na mapě cíle.
 */
export function meetsPatrol(s: CampaignState, ctx: TickContext): boolean {
  const manned = new Set(s.members.filter((m) => m.status === 'active').map((m) => m.group));
  if (!s.groups.some((g) => manned.has(g.id) && sameCell(g.cell, s.target.cell))) return false;
  return patrolInSight(s, targetPatrolSpots(s, ctx));
}

/**
 * Muži hlídky do boje (patrols.md – Vojsko proti hlídce, bod 4): lidé hloučků (`members`) ze stavu
 * domovské vsi `home` v den `day`, silou jako obránci vsi (`defenderRoster` – muž rodu s lukem,
 * muž 16–44 let silou vesničana, ostatní `defenderOther`); každý hlouček je skupina domů s jediným
 * „domem“ – místem hloučku, odkud se nevzdálí víc než `houseGroupM`. Zraněný a kdo ve vsi není,
 * nebojuje. Pořadí hloučků a lidí v nich.
 */
export function patrolDefenders(
  home: VillageState,
  spots: readonly PatrolPoint[],
  day: number,
): Defender[] {
  const people = new Map(home.people.map((p) => [p.id, p]));
  const villager = villagerStrength(false, villageHappiness(home));
  const { manFrom } = WAR.defenderAges;
  const taken = new Set<number>();
  const out: Defender[] = [];
  spots.forEach((spot, houseGroup) => {
    for (const id of spot.members ?? []) {
      const p = people.get(id);
      if (!p || taken.has(id) || isInjured(p, day)) continue;
      taken.add(id);
      const line = isLineMan(p);
      const age = ageYears(p.bornDay, day);
      const man = p.sex === 'male' && age >= manFrom && age < AGE.elder;
      out.push({
        personId: id,
        pos: { x: spot.pos.x, z: spot.pos.z },
        houseGroup,
        strength: line ? lineManStrength(p, null) : man ? villager : WAR.strength.defenderOther,
        line,
        bow: line,
        ...(line ? { bowSkill: bowSkillOf(p) } : {}),
        atHouseOnly: false,
        lastLine: false,
      });
    }
  });
  return out;
}

/**
 * Konec boje s hlídkou: výpravě ztráty (`army-losses` – padlí a ranění muži hlídky; pobitá hlídka
 * `turnHome`, jinak stojí dál) a útok na rod hlídky, kterým vznikne válka (bod 3 – až koncem boje,
 * aby odvolání výjezdů při vzniku války hlídku nestáhlo dřív).
 */
export function patrolFightEnd(
  s: CampaignState,
  b: BattleState,
): { command: CampaignJourneyCommand; attack: CampaignAttack } {
  const t = s.target.patrol!;
  const down = b.fighters.filter((f) => f.side === 'defend' && f.state === 'down');
  return {
    command: {
      journeyId: t.journeyId,
      tick: s.tick,
      body: {
        kind: 'army-losses',
        party: t.partyId,
        fallen: down.filter((f) => f.killed).map((f) => f.ref),
        wounded: down.filter((f) => !f.killed).map((f) => f.ref),
        turnHome: b.outcome === 'attackers',
      },
    },
    attack: { defenderHouseId: t.houseId, day: s.day },
  };
}

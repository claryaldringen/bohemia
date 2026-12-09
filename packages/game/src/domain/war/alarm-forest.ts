import { ageYears } from '../village/people/people';
import type { RefugeePerson, VillageState } from '../village/types';
import type { AlarmVillage } from './alarm-types';
import type { AdoptedPerson, CampaignPlace, CampaignVillage, UnitAdoption } from './campaign-types';
import { defenderRoster } from './defenders';
import { recruitOf } from './expedition-people';
import type { Pos } from './march-grid';
import type { RaidHost } from './raid-host';
import { WAR } from './rules-war';

// Útěk do lesa při varování jako jednotky hráče vsi (groups.md, řádky 44 a 53; plán
// 2026-12-08-captives-forest-herds – Úloha 12): ves, která má hráče, nejde do lesa skupinou
// uprchlíků výpravy nepřítele (`AlarmFlight`), ale předáním (`UnitAdoption`) výpravě svého hráče –
// lidé jsou jeho skupina, která jde ke dveřím nejbližšího hustého lesa a vejde (`then` – `enter`
// s `byAlarm`). Před vstupem je nepřítel smí napadnout Útokem jako každou skupinu (samočinné
// dostižení odpadá – návrh Clauda), uvnitř je nikdo nevidí. NPC ves a tažení jdou po staru.

/**
 * Jde ves `v` do lesa jednotkami? Hostitel z výpravy (`forestUnits`) a ves má hráče (ne NPC rod).
 */
export function forestAsUnits(s: RaidHost, v: AlarmVillage): boolean {
  return s.forestUnits !== undefined && v.owner.playerId !== null && !v.owner.npc;
}

/**
 * Neozbrojení přítomní lidé vsi (ženy, děti, staří – `defenderRoster` bez `armed`): správce, který
 * se brání, je pošle do lesa (groups.md, řádek 53).
 */
export function unarmedOf(state: VillageState, day: number): Set<number> {
  const armed = new Set(
    defenderRoster(state, day)
      .filter((d) => d.armed)
      .map((d) => d.personId),
  );
  return new Set(state.people.filter((p) => !armed.has(p.id)).map((p) => p.id));
}

/**
 * Předání lidí `people` vsi `villageId` hráči vsi (`owner.playerId`): nová skupina stojí u branky
 * dvorce `from`, jde ke dveřím lesa `door` a vejde; každý nese díl zásob `foodKg` podle toho, kolik
 * unese (dospělý 25 kg, dítě 7–15 let 10 kg, mladší nic – `fleeParty`). `adoptId` = klíč útěku.
 */
export function forestAdoption(
  s: RaidHost,
  v: AlarmVillage,
  state: VillageState,
  input: {
    refId: string;
    from: CampaignPlace;
    door: Pos;
    people: readonly RefugeePerson[];
    foodKg: number;
    name: string | null;
  },
): UnitAdoption {
  const f = WAR.flight;
  const capacity = (bornDay: number): number => {
    const age = ageYears(bornDay, s.day);
    return age >= f.adultFromYears ? f.adultKg : age >= f.childFromYears ? f.childKg : 0;
  };
  let total = 0;
  for (const p of input.people) total += capacity(p.bornDay);
  const share = total > 0 ? input.foodKg / total : 0;
  const home: CampaignVillage = {
    villageId: v.villageId,
    cell: { ...input.from.cell },
    pos: { ...input.from.pos },
    ...(input.name === null ? {} : { name: input.name }),
  };
  const adopted: AdoptedPerson[] = [];
  for (const p of input.people) {
    const person = state.people.find((x) => x.id === p.id);
    if (!person) continue;
    const recruit = recruitOf(state, person, s.day, v.villageId);
    recruit.foodKg = capacity(p.bornDay) * share;
    adopted.push({ recruit, home: structuredClone(home), refuge: input.refId });
  }
  return {
    playerId: v.owner.playerId!,
    villageId: v.villageId,
    tick: s.tick,
    body: {
      kind: 'adopt',
      adoptId: input.refId,
      cell: { ...input.from.cell },
      pos: { ...input.from.pos },
      people: adopted,
      then: {
        kind: 'enter',
        target: { kind: 'forest', cell: { ...input.from.cell }, pos: { ...input.door } },
        byAlarm: true,
        threat: s.forestUnits!.houseId,
      },
    },
  };
}
